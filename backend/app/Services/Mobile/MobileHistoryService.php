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
        ->with(['patient', 'biteIntake'])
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
                ->with(['patient', 'biteIncident'])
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

            $isVaccination = str_contains($app->appointment_type ?? '', 'vaccination');
            $doseName = null;
            if ($app->dose_number !== null && isset(self::DOSE_NAME_MAP[$app->dose_number])) {
                $doseName = self::DOSE_NAME_MAP[$app->dose_number];
            } elseif (preg_match('/(Day \d+|Booster \d+)/i', $app->notes ?? '', $matches)) {
                $doseName = $matches[1];
            }

            if ($isVaccination) {
                $title = $doseName ? "Anti-rabies vaccine · {$doseName}" : 'Vaccination appointment';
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
        $patientVaccinationCounts = [];
        foreach ($vaccinations as $vac) {
            $pid = $vac->patient_id;
            if (!isset($patientVaccinationCounts[$pid])) {
                $patientVaccinationCounts[$pid] = [
                    'completed' => 0,
                    'total'     => 4,
                ];
            }
            if ($vac->status === 'completed') {
                $patientVaccinationCounts[$pid]['completed']++;
            }
        }

        return $vaccinations->map(function ($vac) use ($patientVaccinationCounts, $patientMap) {
            $rawVacDate = $vac->treatment_date ?: ($vac->scheduled_date ?: Carbon::today());
            $vacDateOnly = Carbon::parse($rawVacDate)->format('Y-m-d');
            $eventDateTime = Carbon::parse("{$vacDateOnly} 10:00:00");
            $doseName = self::DOSE_NAME_MAP[$vac->dose_number] ?? "Dose {$vac->dose_number}";

            $status = match ($vac->status) {
                'completed' => 'completed',
                'missed'    => 'missed',
                default     => ($eventDateTime->isPast() && !$eventDateTime->isToday()) ? 'missed' : 'scheduled',
            };

            $completedCount = $patientVaccinationCounts[$vac->patient_id]['completed'] ?? 1;
            $totalCount = 4;
            $doseIndex = match ($vac->dose_number) {
                0 => 1,
                3 => 2,
                7 => 3,
                28 => 4,
                default => min(4, max(1, (int)$vac->dose_number)),
            };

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
                ->with(['patient.details', 'clinic'])
                ->orderBy('bite_date', 'desc')
                ->orderBy('bite_id', 'desc')
                ->first()
            : null;

        $nextScheduledDose = !empty($verifiedPatientIds)
            ? TreatmentRecord::whereIn('patient_id', $verifiedPatientIds)
                ->whereNotNull('dose_number')
                ->whereNull('voided_at')
                ->where('status', 'scheduled')
                ->whereDate('scheduled_date', '>=', Carbon::today())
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
        ->where(function ($q) {
            $q->whereDate('scheduled_date', '>=', Carbon::today())
              ->orWhereDate('appointment_date', '>=', Carbon::today());
        })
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
            $nextDoseName = (self::DOSE_NAME_MAP[$nextScheduledDose->dose_number] ?? 'Dose') . ' dose';
        } elseif ($nextScheduledApp) {
            $rawNext = $nextScheduledApp->scheduled_date ?? $nextScheduledApp->appointment_date;
            $nextDoseDate = Carbon::parse($rawNext);
            $nextDoseDoseNo = $nextScheduledApp->dose_number;
            if ($nextDoseDoseNo !== null && isset(self::DOSE_NAME_MAP[$nextDoseDoseNo])) {
                $nextDoseName = self::DOSE_NAME_MAP[$nextDoseDoseNo] . ' dose';
            } elseif (str_contains($nextScheduledApp->appointment_type ?? '', 'vaccination')) {
                $nextDoseName = 'Vaccination';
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
}
