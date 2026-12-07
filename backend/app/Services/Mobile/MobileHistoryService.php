<?php

namespace App\Services\Mobile;

use App\Models\Appointment;
use App\Models\BiteIncident;
use App\Models\PatientAccount;
use App\Models\TreatmentRecord;
use App\Services\Clinical\PatientReferralSyncService;
use Carbon\Carbon;
use Illuminate\Support\Collection;

class MobileHistoryService
{
    private const DOSE_NAME_MAP = [
        0   => 'Day 0',
        3   => 'Day 3',
        7   => 'Day 7',
        14  => 'Day 14',
        28  => 'Day 28',
        90  => 'Booster 1',
        365 => 'Booster 2',
    ];

    /**
     * Get consolidated real-time history (appointments + vaccinations) for the mobile app
     */
    public function getHistory(PatientAccount $user, ?int $patientId = null): array
    {
        // 1. Linked patient IDs
        $patientQuery = $user->patients();
        if (!empty($patientId)) {
            $patientQuery->where('patients.patient_id', $patientId);
        }
        $patients = $patientQuery->get();
        $patientIds = $patients->pluck('patient_id')->toArray();
        $verifiedPatientIds = $patients
            ->filter(fn ($p) => $p->pivot?->status === 'verified')
            ->pluck('patient_id')
            ->toArray();

        if (empty($patientIds)) {
            return [
                'summary' => [
                    'total_visits' => 0,
                    'total_vaccinations' => 0,
                    'total_referrals' => 0,
                    'active_cases' => 0,
                ],
                'active_case' => null,
                'records' => [],
            ];
        }

        // 2. Fetch Appointments:
        //    - Verified patients: all appointments for those patients.
        //    - Unverified/pending links: strictly appointments booked by this account itself.
        $appointments = Appointment::where(function ($q) use ($verifiedPatientIds, $patientIds, $user, $patientId) {
            if (!empty($verifiedPatientIds)) {
                $q->whereIn('patient_id', $verifiedPatientIds);
            }
            $q->orWhere(function ($own) use ($user, $patientId, $patientIds) {
                $own->where('booked_by_account_id', $user->id);
                if (!empty($patientId)) {
                    $own->whereIn('patient_id', $patientIds);
                }
            });
        })
        ->with(['patient', 'biteIntake', 'biteIncident.treatmentPlan'])
        ->orderByRaw('COALESCE(scheduled_date, appointment_date) desc')
        ->get();

        // 3. Fetch Vaccination Treatment Records (verified linkages only — zero PHI to unverified links)
        $vaccinations = !empty($verifiedPatientIds)
            ? TreatmentRecord::whereIn('patient_id', $verifiedPatientIds)
                ->whereNotNull('dose_number')
                ->whereNull('voided_at')
                ->where(function ($q) {
                    $q->whereIn('status', ['completed', 'administered'])
                      ->orWhereNotNull('treatment_date')
                      ->orWhereDate('scheduled_date', '<', Carbon::today());
                })
                ->with(['patient', 'biteIncident.treatmentPlan'])
                ->orderByRaw('COALESCE(treatment_date, scheduled_date) desc')
                ->get()
            : collect();

        // 3b. Fetch External Referrals / Transfers-Out (verified linkages only, excluding void/cancelled)
        $referredIncidents = !empty($verifiedPatientIds)
            ? BiteIncident::whereIn('patient_id', $verifiedPatientIds)
                ->whereNotIn('status', ['void', 'voided', 'duplicate', 'cancelled'])
                ->where(function ($q) {
                    $q->where('status', 'transferred_out')
                      ->orWhere(function ($sub) {
                          $sub->whereNotNull('transferred_to_facility')
                              ->where('transferred_to_facility', '!=', '');
                      });
                })
                ->with(['patient.details', 'clinic'])
                ->orderByRaw('COALESCE(transferred_at, updated_at, bite_date) desc')
                ->get()
            : collect();

        // 4. Build patient profile map with relationships
        $patientMap = [];
        foreach ($patients as $p) {
            $patientMap[$p->patient_id] = [
                'id' => $p->patient_id,
                'name' => "{$p->first_name} {$p->last_name}",
                'relationship' => $p->pivot->relationship ?? 'self',
            ];
        }

        // 5. Format records
        $formattedAppointments = $this->formatAppointments($appointments, $patientMap);
        $formattedVaccinations = $this->formatVaccinations($vaccinations, $patientMap);
        $formattedReferrals = $this->formatReferrals($referredIncidents, $patientMap);
        $allRecords = $this->mergeAndSortRecords($formattedAppointments, $formattedVaccinations, $formattedReferrals);

        // Reuse already-built referral slips by bite_id in active_case to avoid duplicate queries
        $referralSlipsByBiteId = $formattedReferrals
            ->filter(fn ($r) => !empty($r['bite_id']) && !empty($r['referral_slip']))
            ->mapWithKeys(fn ($r) => [(int) $r['bite_id'] => $r['referral_slip']])
            ->all();

        // 6. Active case banner
        $activeCase = $this->resolveActiveCase($user, $patientIds, $verifiedPatientIds, $referralSlipsByBiteId);

        // 7. Summary metrics
        $completedVisits = $appointments->where('status', 'completed')->count() + $vaccinations->where('status', 'completed')->count();
        $completedVaccinations = $vaccinations->where('status', 'completed')->count();
        $activeCasesCount = ($activeCase && ($activeCase['case_status'] ?? 'active') !== 'transferred_out') ? 1 : 0;

        return [
            'summary' => [
                'total_visits' => $completedVisits > 0 ? $completedVisits : count($allRecords),
                'total_vaccinations' => $completedVaccinations,
                'total_referrals' => $formattedReferrals->count(),
                'active_cases' => $activeCasesCount,
                'patients' => array_values($patientMap),
            ],
            'active_case' => $activeCase,
            'records' => $allRecords,
        ];
    }

    /**
     * Format Appointments as History Records
     */
    private function formatAppointments(Collection $appointments, array $patientMap): Collection
    {
        return $appointments->map(function ($app) use ($patientMap) {
            $rawDate = $app->scheduled_date ?? $app->appointment_date ?? Carbon::today();
            $dateOnly = Carbon::parse($rawDate)->format('Y-m-d');

            $timeSlotText = match ($app->time_slot) {
                'afternoon' => '1:00 PM',
                'morning'   => '9:00 AM',
                default     => ($app->appointment_time ? Carbon::parse($app->appointment_time)->format('g:i A') : '9:30 AM'),
            };

            $timeStr = match ($app->time_slot) {
                'afternoon' => '13:00:00',
                'morning'   => '09:00:00',
                default     => ($app->appointment_time ? Carbon::parse($app->appointment_time)->format('H:i:s') : '09:30:00'),
            };

            $eventDateTime = Carbon::parse("{$dateOnly} {$timeStr}");

            $cancelReason = (string) ($app->cancellation_reason ?? '');
            $isCancelledByReferral = $app->status === 'cancelled'
                && (stripos($cancelReason, 'transfer') !== false || stripos($cancelReason, 'refer') !== false);

            $status = match ($app->status) {
                'completed' => 'completed',
                'cancelled' => $isCancelledByReferral ? 'transferred' : 'missed',
                'missed'    => 'missed',
                default     => 'scheduled',
            };

            $isVaccination = str_contains($app->appointment_type ?? '', 'vaccination') || $app->appointment_type === 'booster';
            $doseName = $this->resolveDoseName(
                $app->dose_number !== null ? (int) $app->dose_number : null,
                $app->biteIncident,
                $app->appointment_type,
                $app->notes
            );

            if ($isVaccination) {
                $title = $doseName
                    ? "Anti-rabies vaccine · {$doseName}"
                    : ($app->appointment_type === 'booster' ? 'Rabies Booster' : 'Vaccination appointment');
            } else {
                $title = 'Bite consultation';
            }

            $pInfo = $patientMap[$app->patient_id] ?? null;
            $pName = $pInfo ? $pInfo['name'] : ($app->patient ? "{$app->patient->first_name} {$app->patient->last_name}" : 'Patient');
            $pRel = $pInfo ? $pInfo['relationship'] : 'self';

            $intake = $app->biteIntake;
            $intakeData = null;
            if ($intake) {
                $intakeData = [
                    'intake_id'                 => $intake->intake_id,
                    'status'                    => $intake->status,
                    'date_of_exposure'          => $intake->date_of_exposure ?? ($intake->bite_date ? Carbon::parse($intake->bite_date)->format('Y-m-d') : null),
                    'time_of_exposure'          => $intake->time_of_exposure ?? $intake->incident_time,
                    'place_of_exposure'         => $intake->place_of_exposure ?? $intake->bite_place,
                    'reported_mode_of_exposure' => $intake->reported_mode_of_exposure ?? $intake->exposure_type,
                    'animal_species'            => $intake->animal_species ?? $intake->animal_type,
                    'animal_species_other'      => $intake->animal_type_others,
                    'animal_ownership'          => $intake->animal_ownership ?? $intake->animal_status,
                    'animal_available'          => $intake->animal_available,
                    'animal_condition_reported' => $intake->animal_condition_reported,
                    'body_part_group'           => $intake->body_part_group ?? $intake->wound_location,
                    'body_part_detail'          => $intake->body_part_detail ?? $intake->body_part_exposed,
                    'laterality'                => $intake->laterality,
                    'site_washed'               => (bool) $intake->site_washed,
                    'wash_method'               => $intake->wash_method,
                    'wash_duration_minutes'     => $intake->wash_duration_minutes,
                    'incident_narrative'        => $intake->incident_narrative ?? $intake->patient_description,
                    'past_bite_history'         => $intake->past_bite_history,
                    'past_bite_dates'           => $intake->past_bite_dates,
                    'prior_pep_status'          => $intake->prior_pep_status,
                    'prior_pep_date'            => $intake->prior_pep_date ? Carbon::parse($intake->prior_pep_date)->format('Y-m-d') : null,
                    'prior_pep_facility'        => $intake->prior_pep_facility,
                    'referral_facility'         => $intake->referral_facility,
                    'referral_provider_name'    => $intake->referral_provider_name,
                    'referral_blood_pressure'   => $intake->referral_blood_pressure,
                    'referral_temperature'      => $intake->referral_temperature,
                ];
            }

            return [
                'id' => 'app-' . $app->appointment_id,
                'appointment_id' => $app->appointment_id,
                'type' => $isVaccination ? 'vaccinations' : 'appointments',
                'title' => $title,
                'date_time' => $eventDateTime->format('F j, Y') . ' · ' . $timeSlotText,
                'raw_date' => $eventDateTime->format('Y-m-d') . ' ' . $timeSlotText,
                'scheduled_date' => $dateOnly,
                'time_slot' => $app->time_slot,
                'case_number' => null,
                'status' => $status,
                'patient_id' => $app->patient_id,
                'patient_name' => $pName,
                'relationship' => $pRel,
                'notes' => $app->notes,
                'cancellation_reason' => $app->cancellation_reason,
                'intake' => $intakeData,
                'sort_timestamp' => $eventDateTime->timestamp,
                'created_timestamp' => $app->created_at ? Carbon::parse($app->created_at)->timestamp : $eventDateTime->timestamp,
            ];
        });
    }

    /**
     * Format Vaccinations as History Records
     */
    private function formatVaccinations(Collection $vaccinations, array $patientMap): Collection
    {
        $episodeStats = [];
        foreach ($vaccinations as $vac) {
            $epKey = $vac->bite_id ? "bite-{$vac->bite_id}" : "patient-{$vac->patient_id}";
            if (!isset($episodeStats[$epKey])) {
                $episodeStats[$epKey] = [
                    'completed' => 0,
                    'has_day28' => false,
                ];
            }
            if ($vac->status === 'completed' || !empty($vac->treatment_date)) {
                $episodeStats[$epKey]['completed']++;
            }
            if ((int) $vac->dose_number === 28) {
                $episodeStats[$epKey]['has_day28'] = true;
            }
        }

        return $vaccinations->map(function ($vac) use ($episodeStats, $patientMap) {
            $rawVacDate = $vac->treatment_date ?: ($vac->scheduled_date ?: Carbon::today());
            $vacDateOnly = Carbon::parse($rawVacDate)->format('Y-m-d');
            $eventDateTime = Carbon::parse("{$vacDateOnly} 10:00:00");
            $doseNum = (int) $vac->dose_number;
            $doseName = $this->resolveDoseName($doseNum, $vac->biteIncident) ?? "Dose {$doseNum}";

            $status = match ($vac->status) {
                'completed' => 'completed',
                'missed'    => 'missed',
                default     => ($eventDateTime->isPast() && !$eventDateTime->isToday()) ? 'missed' : 'scheduled',
            };

            $epKey = $vac->bite_id ? "bite-{$vac->bite_id}" : "patient-{$vac->patient_id}";
            $completedCount = $episodeStats[$epKey]['completed'] ?? 1;
            $hasDay28 = (bool) ($episodeStats[$epKey]['has_day28'] ?? false);
            $totalCount = $this->resolveTotalDoses($vac->biteIncident, $hasDay28);
            $doseIndex = match ($doseNum) {
                0, 90   => 1,
                3, 365  => 2,
                7       => 3,
                28      => 4,
                default => min($totalCount, max(1, $doseNum)),
            };
            if ($totalCount > 0) {
                $doseIndex = min($totalCount, $doseIndex);
            }

            $doseLabel = $status === 'completed'
                ? "{$doseIndex} of {$totalCount} done"
                : "{$doseIndex} of {$totalCount} · upcoming";

            $caseNo = $vac->biteIncident?->case_number ?? null;

            $pInfo = $patientMap[$vac->patient_id] ?? null;
            $pName = $pInfo ? $pInfo['name'] : ($vac->patient ? "{$vac->patient->first_name} {$vac->patient->last_name}" : 'Patient');
            $pRel = $pInfo ? $pInfo['relationship'] : 'self';

            return [
                'id' => 'vac-' . $vac->treatment_id,
                'type' => 'vaccinations',
                'title' => "Anti-rabies vaccine · {$doseName}",
                'date_time' => $eventDateTime->format('F j, Y') . ' · 10:00 AM',
                'raw_date' => $eventDateTime->format('Y-m-d'),
                'case_number' => $caseNo,
                'status' => $status,
                'patient_id' => $vac->patient_id,
                'patient_name' => $pName,
                'relationship' => $pRel,
                'vaccine_brand' => $vac->vaccine_brand ?? 'Anti-Rabies Vaccine',
                'completed_doses' => $completedCount,
                'total_doses' => $totalCount,
                'dose_label' => $doseLabel,
                'sort_timestamp' => $eventDateTime->timestamp,
                'created_timestamp' => $vac->created_at ? $vac->created_at->timestamp : $eventDateTime->timestamp,
            ];
        });
    }

    /**
     * Format External Referrals / Transfers-Out as History Records with digital slip copy
     */
    private function formatReferrals(Collection $referredIncidents, array $patientMap): Collection
    {
        $referralService = app(PatientReferralSyncService::class);

        return $referredIncidents->map(function (BiteIncident $incident) use ($patientMap, $referralService) {
            $patient = $incident->patient;
            $pInfo = $patientMap[$incident->patient_id] ?? null;
            $pName = $pInfo ? $pInfo['name'] : ($patient ? "{$patient->first_name} {$patient->last_name}" : 'Patient');
            $pRel = $pInfo ? $pInfo['relationship'] : 'self';

            $slip = $patient ? $referralService->buildReferralSlip($patient, $incident) : null;
            $facility = $slip['transferred_to_facility']
                ?? ($incident->transferred_to_facility ?: 'External Health Facility');
            $reason = $slip['transfer_reason']
                ?? ($incident->transfer_reason ?: 'Clinical referral / continuity of care');

            $transferCarbon = $incident->transferred_at
                ? Carbon::parse($incident->transferred_at)
                : ($incident->updated_at ? Carbon::parse($incident->updated_at) : Carbon::today());

            return [
                'id' => 'ref-' . $incident->bite_id,
                'bite_id' => $incident->bite_id,
                'type' => 'referrals',
                'title' => "Referred to {$facility}",
                'date_time' => $transferCarbon->format('F j, Y') . ' · Referral Slip',
                'raw_date' => $transferCarbon->format('Y-m-d'),
                'case_number' => $incident->case_number,
                'status' => 'referred',
                'patient_id' => $incident->patient_id,
                'patient_name' => $pName,
                'relationship' => $pRel,
                'referred_to' => $facility,
                'referral_reason' => $reason,
                'referral_slip' => $slip,
                'sort_timestamp' => $transferCarbon->timestamp,
                'created_timestamp' => ($incident->transferred_at ?? $incident->updated_at ?? $transferCarbon)->timestamp,
            ];
        });
    }

    /**
     * Merge & Sort all timeline records descending (Newest to Oldest)
     */
    private function mergeAndSortRecords(Collection $appointments, Collection $vaccinations, Collection $referrals): array
    {
        return $appointments
            ->concat($vaccinations)
            ->concat($referrals)
            ->sort(function ($a, $b) {
                if ($b['sort_timestamp'] !== $a['sort_timestamp']) {
                    return $b['sort_timestamp'] <=> $a['sort_timestamp'];
                }
                $bCreated = $b['created_timestamp'] ?? $b['sort_timestamp'];
                $aCreated = $a['created_timestamp'] ?? $a['sort_timestamp'];
                if ($bCreated !== $aCreated) {
                    return $bCreated <=> $aCreated;
                }
                return strcmp($b['id'], $a['id']);
            })
            ->values()
            ->all();
    }

    /**
     * Resolve Active Case & Next Dose Banner (clinical episodes strictly for verified linkages)
     *
     * @param array<int, array<string, mixed>> $referralSlipsByBiteId
     */
    private function resolveActiveCase(
        PatientAccount $user,
        array $patientIds,
        array $verifiedPatientIds,
        array $referralSlipsByBiteId = []
    ): ?array {
        $latestBite = !empty($verifiedPatientIds)
            ? BiteIncident::whereIn('patient_id', $verifiedPatientIds)
                ->whereNotIn('status', ['void', 'voided', 'duplicate', 'cancelled'])
                ->with(['patient.details', 'clinic', 'treatmentPlan'])
                ->orderByDesc('episode_number')
                ->orderBy('bite_date', 'desc')
                ->orderBy('bite_id', 'desc')
                ->first()
            : null;

        $nextScheduledDose = !empty($verifiedPatientIds)
            ? TreatmentRecord::whereIn('patient_id', $verifiedPatientIds)
                ->whereNotNull('dose_number')
                ->whereNull('voided_at')
                ->where('status', 'scheduled')
                ->when($latestBite, fn ($q) => $q->where(function ($ep) use ($latestBite) {
                    $ep->where('bite_id', $latestBite->bite_id)
                       ->orWhereNull('bite_id');
                }))
                ->whereDate('scheduled_date', '>=', Carbon::today())
                ->with('biteIncident.treatmentPlan')
                ->orderBy('scheduled_date', 'asc')
                ->first()
            : null;

        $nextScheduledApp = Appointment::where(function ($q) use ($verifiedPatientIds, $patientIds, $user) {
            if (!empty($verifiedPatientIds)) {
                $q->whereIn('patient_id', $verifiedPatientIds);
            }
            $q->orWhere(function ($own) use ($user, $patientIds) {
                $own->where('booked_by_account_id', $user->id)
                    ->whereIn('patient_id', $patientIds);
            });
        })
        ->where('status', 'scheduled')
        ->when($latestBite, fn ($q) => $q->where(function ($ep) use ($latestBite) {
            $ep->where('bite_id', $latestBite->bite_id)
               ->orWhereNull('bite_id');
        }))
        ->where(function ($q) {
            $q->whereDate('scheduled_date', '>=', Carbon::today())
              ->orWhereDate('appointment_date', '>=', Carbon::today());
        })
        ->with('biteIncident.treatmentPlan')
        ->orderByRaw('COALESCE(scheduled_date, appointment_date) asc')
        ->first();

        if (!$latestBite && !$nextScheduledDose && !$nextScheduledApp) {
            return null;
        }

        $caseNumber = $latestBite?->case_number
            ?: ($latestBite ? 'BC-' . date('Y') . '-' . str_pad($latestBite->patient_id, 4, '0', STR_PAD_LEFT) : 'Case BC-' . date('Y'));

        if ($latestBite && $latestBite->isTransferredOut()) {
            $slip = $referralSlipsByBiteId[(int) $latestBite->bite_id]
                ?? ($latestBite->patient
                    ? app(PatientReferralSyncService::class)->buildReferralSlip($latestBite->patient, $latestBite)
                    : null);
            $facility = $slip['transferred_to_facility']
                ?? ($latestBite->transferred_to_facility ?: 'External Facility');

            return [
                'case_number' => $caseNumber,
                'case_status' => 'transferred_out',
                'patient_id' => $latestBite->patient_id,
                'transferred_to_facility' => $facility,
                'next_dose_text' => "Referred to {$facility} · Tap for Digital Slip",
                'due_badge_text' => 'Referred',
                'referral_slip' => $slip,
                'schedule_drift_days' => 0,
                'schedule_adjustment_reason' => null,
                'ideal_date' => null,
            ];
        }

        $nextDoseDate = null;
        $nextDoseName = 'Follow-up';

        if ($nextScheduledDose) {
            $nextDoseDate = Carbon::parse($nextScheduledDose->scheduled_date);
            $resolvedName = $this->resolveDoseName(
                (int) $nextScheduledDose->dose_number,
                $nextScheduledDose->biteIncident ?? $latestBite
            );
            $nextDoseName = $resolvedName
                ? (str_contains($resolvedName, 'Booster') ? $resolvedName : "{$resolvedName} dose")
                : 'Dose';
        } elseif ($nextScheduledApp) {
            $rawNext = $nextScheduledApp->scheduled_date ?? $nextScheduledApp->appointment_date;
            $nextDoseDate = Carbon::parse($rawNext);
            $resolvedName = $this->resolveDoseName(
                $nextScheduledApp->dose_number !== null ? (int) $nextScheduledApp->dose_number : null,
                $nextScheduledApp->biteIncident ?? $latestBite,
                $nextScheduledApp->appointment_type,
                $nextScheduledApp->notes
            );
            if ($resolvedName) {
                $nextDoseName = str_contains($resolvedName, 'Booster') ? $resolvedName : "{$resolvedName} dose";
            } elseif (str_contains($nextScheduledApp->appointment_type ?? '', 'vaccination') || $nextScheduledApp->appointment_type === 'booster') {
                $nextDoseName = $nextScheduledApp->appointment_type === 'booster' ? 'Rabies Booster' : 'Vaccination';
            } else {
                $nextDoseName = 'Consultation';
            }
        }

        $dueBadgeText = 'Active';
        $nextDoseText = 'All scheduled doses completed';

        if ($nextDoseDate) {
            $days = (int) Carbon::today()->diffInDays($nextDoseDate, false);
            if ($days === 0) {
                $dueBadgeText = 'Due today';
            } elseif ($days > 0) {
                $dueBadgeText = "Due in {$days} day" . ($days > 1 ? 's' : '');
            } else {
                $dueBadgeText = 'Overdue';
            }
            $nextDoseText = "Next: {$nextDoseName} · {$nextDoseDate->format('F j, Y')}";
        }

        $driftDays = 0;
        $driftReason = null;
        $idealDateStr = null;

        if ($nextScheduledApp) {
            $driftDays = (int) ($nextScheduledApp->schedule_drift_days ?? 0);
            $driftReason = $nextScheduledApp->schedule_adjustment_reason;
            $idealDateStr = $nextScheduledApp->ideal_date ? Carbon::parse($nextScheduledApp->ideal_date)->format('M d, Y') : null;
        }

        return [
            'case_number' => $caseNumber,
            'case_status' => $latestBite?->status ?? 'active',
            'patient_id' => $latestBite?->patient_id,
            'next_dose_text' => $nextDoseText,
            'due_badge_text' => $dueBadgeText,
            'schedule_drift_days' => $driftDays,
            'schedule_adjustment_reason' => $driftReason,
            'ideal_date' => $idealDateStr,
        ];
    }

    private function isBoosterEpisode(?BiteIncident $incident, ?string $appointmentType = null): bool
    {
        if ($appointmentType === 'booster') {
            return true;
        }
        $planType = strtolower(trim((string) ($incident?->treatmentPlan?->plan_type ?? '')));
        if (in_array($planType, ['single_booster', 'two_dose_booster'], true)) {
            return true;
        }
        if (in_array($planType, ['full_pep', 'no_vaccine', 'continue_existing_schedule'], true)) {
            return false;
        }
        return $incident?->episode_type === 're_exposure';
    }

    private function resolveDoseName(
        ?int $doseNumber,
        ?BiteIncident $incident = null,
        ?string $appointmentType = null,
        ?string $notes = null
    ): ?string {
        $isBooster = $this->isBoosterEpisode($incident, $appointmentType);
        if ($doseNumber !== null) {
            if ($isBooster && $doseNumber === 0) {
                return 'Booster 1 (Day 0)';
            }
            if ($isBooster && $doseNumber === 3) {
                return 'Booster 2 (Day 3)';
            }
            if (isset(self::DOSE_NAME_MAP[$doseNumber])) {
                return self::DOSE_NAME_MAP[$doseNumber];
            }
        }
        if ($notes && preg_match('/(Day \d+|Booster \d+)/i', $notes, $matches)) {
            return $matches[1];
        }
        return null;
    }

    private function resolveTotalDoses(?BiteIncident $incident, bool $hasDay28 = false): int
    {
        $planType = strtolower(trim((string) ($incident?->treatmentPlan?->plan_type ?? '')));
        if ($planType === 'single_booster') {
            return 1;
        }
        if ($planType === 'two_dose_booster') {
            return 2;
        }
        if ($planType === 'no_vaccine') {
            return 0;
        }
        if ($planType === '' && $incident?->episode_type === 're_exposure') {
            return 2;
        }
        return $hasDay28 ? 4 : 3;
    }
}
