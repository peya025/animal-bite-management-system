<?php

namespace App\Services;

use App\Models\Patient;
use Carbon\Carbon;
use Illuminate\Support\Collection;

/**
 * Assembles the PEP Vaccination Journey Matrix data and KPI summary.
 * Extracted from VaccinationJourneyController::journeyMatrix() with zero
 * business logic changes.
 */
class VaccinationJourneyService
{
    /**
     * Build the full journey matrix array with KPI totals and manual pagination.
     *
     * @return array{kpi:array, pagination:array, patients:array, target_patient:array|null}
     */
    public function buildMatrix(
        int    $clinicId,
        ?string $search,
        ?int   $patientId,
        ?int   $appointmentId,
        string $channelFilter,
        string $statusFilter,
        int    $page,
        int    $perPage,
    ): array {
        $today = Carbon::today();

        $query = Patient::with([
            'biteIncidents.treatmentPlan',
            'treatmentRecords.administeredBy',
            'appointments' => function ($q) {
                $q->orderBy('scheduled_date', 'asc')->orderBy('appointment_date', 'asc');
            },
            'patientAccounts',
        ])->where('clinic_id', $clinicId);

        if ($search) {
            $query->where(function ($q) use ($search) {
                $q->where('first_name', 'like', "%{$search}%")
                  ->orWhere('last_name',  'like', "%{$search}%")
                  ->orWhere('patient_number', 'like', "%{$search}%");
            });
        }

        $patients = $query->orderBy('created_at', 'desc')->get();

        // Ensure the specific target patient is included even when filtered out
        if ($patientId && !$patients->contains('patient_id', $patientId)) {
            $targetP = Patient::with([
                'biteIncidents.treatmentPlan',
                'treatmentRecords.administeredBy',
                'appointments' => function ($q) {
                    $q->orderBy('scheduled_date', 'asc')->orderBy('appointment_date', 'asc');
                },
                'patientAccounts',
            ])->where('clinic_id', $clinicId)->find($patientId);

            if ($targetP) {
                $patients->push($targetP);
            }
        }

        $matrix = [];
        $kpi    = [
            'total_patients'  => $patients->count(),
            'on_track'        => 0,
            'due_today'       => 0,
            'overdue_missed'  => 0,
            'completed'       => 0,
            'awaiting_triage' => 0,
            'walk_in_count'   => 0,
            'online_count'    => 0,
        ];

        $targetPatientInfo = null;

        foreach ($patients as $p) {
            $isOnline = $p->patientAccounts && $p->patientAccounts->isNotEmpty();
            if (!$isOnline && $p->appointments) {
                $isOnline = $p->appointments->contains(fn($a) => !empty($a->booked_by_account_id));
            }

            if ($isOnline) {
                $kpi['online_count']++;
            } else {
                $kpi['walk_in_count']++;
            }

            if ($channelFilter === 'walk_in' && $isOnline)  continue;
            if ($channelFilter === 'online'   && !$isOnline) continue;

            $allTreatmentRecords = $p->treatmentRecords
                ->whereNotNull('dose_number')
                ->filter(fn($r) => empty($r->voided_at));
            $appointments = $p->appointments;

            // Focus the matrix row on the patient's active / latest episode so re-exposure episodes
            // never concatenate onto previous completed episodes or overflow the card layout.
            $sortedIncidents = $p->biteIncidents
                ->sortBy(fn($b) => [(int) ($b->episode_number ?? 1), (int) $b->bite_id])
                ->values();
            $totalEpisodes  = $sortedIncidents->count();
            $activeIncident = $sortedIncidents->last();
            $activeEpisodeNumber = (int) ($activeIncident->episode_number ?? 1);

            $activePlan = $activeIncident?->treatmentPlan;
            $planType   = $activePlan?->plan_type;

            $isActiveCat1 = $activeIncident && (
                $activeIncident->exposure_category === 'I' ||
                $activeIncident->severity === 'minor' ||
                $planType === 'no_vaccine'
            );
            $isTransferredOut = $activeIncident && (
                $activeIncident->status === 'transferred_out' ||
                !empty($activeIncident->transferred_to_facility)
            );
            $isBoosterPlan = in_array($planType, ['single_booster', 'two_dose_booster'], true);

            // Detect a new un-checked-in bite consultation booking (e.g. mobile booking for a next episode)
            $upcomingConsultationAppt = $appointments->first(function ($a) use ($activeIncident) {
                if ($a->appointment_type !== 'consultation') {
                    return false;
                }
                if (!in_array($a->status, ['pending', 'scheduled', 'confirmed', 'missed'], true)) {
                    return false;
                }
                return empty($a->bite_id) || !$activeIncident || (int) $a->bite_id !== (int) $activeIncident->bite_id;
            });

            if ($isActiveCat1 || $isTransferredOut) {
                $orderedDays = [];
            } elseif ($activePlan && !empty($activePlan->ordered_dose_days)) {
                $orderedDays = array_values(array_unique(array_map('intval', $activePlan->ordered_dose_days)));
            } elseif ($planType === 'single_booster') {
                $orderedDays = [0];
            } elseif ($planType === 'two_dose_booster') {
                $orderedDays = [0, 3];
            } else {
                $orderedDays = [0, 3, 7];
            }

            $activeRecords = $allTreatmentRecords->filter(function ($r) use ($activeIncident, $activeEpisodeNumber) {
                if ($activeIncident && $r->bite_id) {
                    return (int) $r->bite_id === (int) $activeIncident->bite_id;
                }
                // Legacy null bite_id only belongs to Episode 1
                return !$activeIncident || $activeEpisodeNumber === 1;
            })->keyBy('dose_number');

            // Include standalone mobile-booked boosters (90 = Booster 1, 365 = Booster 2)
            // only if they belong to this active episode.
            $activeStandaloneBoosters = [];
            foreach ([90, 365] as $bDose) {
                $hasBoosterRec = $activeRecords->has($bDose);
                $hasBoosterAppt = $appointments->contains(function ($a) use ($bDose, $activeIncident, $activeEpisodeNumber) {
                    if ((int) $a->dose_number !== $bDose) return false;
                    if (!in_array($a->status, ['scheduled', 'confirmed', 'missed', 'completed'], true)) return false;
                    if ($activeIncident && $a->bite_id) {
                        return (int) $a->bite_id === (int) $activeIncident->bite_id;
                    }
                    return !$activeIncident || $activeEpisodeNumber === 1;
                });
                if (($hasBoosterRec || $hasBoosterAppt) && !in_array($bDose, $orderedDays, true)) {
                    $activeStandaloneBoosters[] = $bDose;
                }
            }
            $orderedDays = array_merge($orderedDays, $activeStandaloneBoosters);

            $dosesMatrix          = [];
            $hasAnyDose           = $allTreatmentRecords->isNotEmpty();
            $hasForm2             = (bool) $activeIncident;
            $patientStatus        = 'on_track';
            $nextAppt             = null;
            $maxDoseDone          = -1;
            $completedOrderedCount = 0;

            foreach ($orderedDays as $doseNum) {
                $record = $activeRecords->get($doseNum);
                $appt   = $appointments->first(function ($a) use ($doseNum, $activeIncident, $activeEpisodeNumber) {
                    if ((int) $a->dose_number !== (int) $doseNum) {
                        return false;
                    }
                    if ($activeIncident && $a->bite_id) {
                        return (int) $a->bite_id === (int) $activeIncident->bite_id;
                    }
                    return !$activeIncident || $activeEpisodeNumber === 1;
                });

                $isStandaloneBooster = in_array((int) $doseNum, [90, 365], true);
                $isBoosterPill = $isBoosterPlan || $isStandaloneBooster;

                $doseLabel = $isStandaloneBooster
                    ? ((int) $doseNum === 90 ? 'Booster 1' : 'Booster 2')
                    : ($isBoosterPlan
                        ? ($doseNum === 0 ? 'Booster (Day 0)' : "Booster (Day {$doseNum})")
                        : ($doseNum === 0 ? 'Day 0 (Initial)' : "Day {$doseNum}"));

                if ($record && ($record->status === 'completed' || $record->treatment_date)) {
                    $maxDoseDone = max($maxDoseDone, $doseNum);
                    $completedOrderedCount++;
                    $dosesMatrix[] = [
                        'treatment_id'      => $record->treatment_id,
                        'dose_number'       => $doseNum,
                        'label'             => $doseLabel,
                        'status'            => 'completed',
                        'is_booster'        => $isBoosterPill,
                        'episode_number'    => $activeEpisodeNumber,
                        'administered_date' => $record->treatment_date
                            ? Carbon::parse($record->treatment_date)->format('Y-m-d')
                            : ($record->date_administered
                                ? Carbon::parse($record->date_administered)->format('Y-m-d')
                                : null),
                        'vaccine_brand'    => $record->vaccine_brand,
                        'route'            => $record->route,
                        'site'             => $record->anatomical_site ?? $record->injection_site,
                        'administered_by'  => $record->administeredBy?->name ?? 'Staff Nurse',
                    ];
                } elseif ($appt) {
                    $apptDate = Carbon::parse($appt->scheduled_date ?? $appt->appointment_date);
                    $isActiveAppt = in_array($appt->status, ['scheduled', 'confirmed', 'missed'], true);
                    $isPast   = $apptDate->lt($today) && $isActiveAppt;
                    $isToday  = $apptDate->isSameDay($today) && $isActiveAppt;

                    $doseStatus = 'scheduled';
                    if ($isPast)                             $doseStatus = 'missed';
                    elseif ($isToday)                        $doseStatus = 'due_today';
                    elseif ($appt->status === 'cancelled')   $doseStatus = 'cancelled';

                    if (!$nextAppt && $isActiveAppt) {
                        $lateDays = $isPast ? abs((int) $today->diffInDays($apptDate, false)) : 0;
                        $nextAppt = [
                            'appointment_id'           => $appt->appointment_id,
                            'dose_number'              => $doseNum,
                            'label'                    => $isStandaloneBooster
                                ? ((int) $doseNum === 90 ? 'Booster 1' : 'Booster 2')
                                : ($isBoosterPlan
                                    ? ($doseNum === 0 ? 'Booster Day 0' : "Booster Day {$doseNum}")
                                    : ($doseNum === 0 ? 'Day 0' : "Day {$doseNum}")),
                            'scheduled_date'           => $apptDate->format('Y-m-d'),
                            'scheduled_date_formatted' => $apptDate->format('M j, Y'),
                            'time_slot'                => $appt->time_slot ?? 'regular',
                            'is_today'                 => $isToday,
                            'is_missed'                => $isPast,
                            'late_days'                => $lateDays,
                            'reminder_sent_count'      => $appt->reminder_sent_count ?? 0,
                            'last_reminded_at'         => $appt->last_reminded_at
                                ? Carbon::parse($appt->last_reminded_at)->diffForHumans()
                                : null,
                        ];
                    }

                    $dosesMatrix[] = [
                        'dose_number'         => $doseNum,
                        'label'               => $doseLabel,
                        'status'              => $doseStatus,
                        'is_booster'          => $isBoosterPill,
                        'episode_number'      => $activeEpisodeNumber,
                        'scheduled_date'      => $apptDate->format('Y-m-d'),
                        'appointment_id'      => $appt->appointment_id,
                        'reminder_sent_count' => $appt->reminder_sent_count ?? 0,
                        'last_reminded_at'    => $appt->last_reminded_at,
                    ];
                } else {
                    $dosesMatrix[] = [
                        'dose_number'    => $doseNum,
                        'label'          => $doseLabel,
                        'status'         => 'pending',
                        'is_booster'     => $isBoosterPill,
                        'episode_number' => $activeEpisodeNumber,
                    ];
                }
            }

            if (!$nextAppt && $upcomingConsultationAppt) {
                $rawConsultDate = $upcomingConsultationAppt->scheduled_date ?? $upcomingConsultationAppt->appointment_date;
                $consultDate = $rawConsultDate ? Carbon::parse($rawConsultDate) : null;
                $isConsultPast = $consultDate && $consultDate->lt($today);
                $isConsultToday = $consultDate && $consultDate->isSameDay($today);
                $nextAppt = [
                    'appointment_id'           => $upcomingConsultationAppt->appointment_id,
                    'appointment_type'         => 'consultation',
                    'status'                   => $upcomingConsultationAppt->status,
                    'dose_number'              => null,
                    'label'                    => 'Bite Consultation',
                    'scheduled_date'           => $consultDate ? $consultDate->format('Y-m-d') : null,
                    'scheduled_date_formatted' => $consultDate ? $consultDate->format('M j, Y') : 'TBD',
                    'is_missed'                => $isConsultPast,
                    'is_today'                 => $isConsultToday,
                    'late_days'                => $isConsultPast ? (int) $consultDate->diffInDays($today) : 0,
                    'reminder_sent_count'      => $upcomingConsultationAppt->reminder_sent_count ?? 0,
                    'last_reminded_at'         => $upcomingConsultationAppt->last_reminded_at,
                ];
            }

            // Overall patient compliance status based on the active episode
            $isAwaitingTriage = (!$hasForm2 && !$hasAnyDose)
                || ($activeIncident && $activeIncident->status === 'awaiting_assessment')
                || (bool) $upcomingConsultationAppt;
            $isCompletedCat1 = $isActiveCat1 && $activeIncident && $activeIncident->status === 'completed';
            $isEpisodeCompleted = !$isAwaitingTriage && (
                (!empty($orderedDays) && $completedOrderedCount >= count($orderedDays))
                || ($activeIncident && $activeIncident->status === 'completed' && !$nextAppt)
            );

            if ($isAwaitingTriage) {
                $patientStatus = 'awaiting_triage';
                $kpi['awaiting_triage']++;
            } elseif (($p->is_category1_no_treatment && $totalEpisodes <= 1) || $isCompletedCat1 || $isEpisodeCompleted) {
                $patientStatus = 'completed';
                $kpi['completed']++;
            } elseif ($nextAppt && $nextAppt['is_missed']) {
                $patientStatus = 'overdue_missed';
                $kpi['overdue_missed']++;
            } elseif ($nextAppt && $nextAppt['is_today']) {
                $patientStatus = 'due_today';
                $kpi['due_today']++;
            } else {
                $patientStatus = 'on_track';
                $kpi['on_track']++;
            }

            $isTargetPatient = $patientId && ((int) $p->patient_id === $patientId);

            if ($isTargetPatient) {
                $statusChanged       = $statusFilter !== 'all' && $patientStatus !== $statusFilter;
                $targetPatientInfo   = [
                    'patient_id'     => $p->patient_id,
                    'found'          => true,
                    'current_status' => $patientStatus,
                    'status_changed' => $statusChanged,
                    'message'        => $statusChanged
                        ? ($patientStatus === 'completed'
                            ? 'This overdue appointment has already been completed.'
                            : "Patient schedule status is currently {$patientStatus}.")
                        : null,
                ];
            }

            if ($statusFilter !== 'all' && $patientStatus !== $statusFilter && !$isTargetPatient) {
                continue;
            }

            $activeBite = $activeIncident;

            $matrix[] = [
                'patient_id'     => $p->patient_id,
                'patient_number' => $p->patient_number,
                'full_name'      => "{$p->first_name} {$p->last_name}",
                'age'            => $p->age,
                'gender'         => $p->gender,
                'contact_number' => $p->contact_number,
                'email'          => $p->email,
                'channel'        => $isOnline ? 'online' : 'walk_in',
                'compliance_status' => $patientStatus,
                'max_dose_done'  => $maxDoseDone,
                'bite_incident'  => $activeBite ? [
                    'bite_id'        => $activeBite->bite_id,
                    'status'         => $activeBite->status,
                    'episode_number' => $activeEpisodeNumber,
                    'episode_type'   => $activeBite->episode_type ?? 'primary',
                    'total_episodes' => $totalEpisodes,
                    'plan_type'      => $planType,
                    'bite_date'      => $activeBite->bite_date
                        ? Carbon::parse($activeBite->bite_date)->format('M j, Y')
                        : null,
                    'category'       => $activeBite->severity
                        ? 'Category ' . match ($activeBite->severity) {
                            'severe' => 'III', 'minor' => 'I', default => 'II'
                          }
                        : 'Category II',
                    'animal_type'    => $activeBite->animal_type ?? 'Dog',
                    'body_part'      => $activeBite->site_number ?? 'N/A',
                ] : null,
                'doses'            => $dosesMatrix,
                'next_appointment' => $nextAppt,
            ];
        }

        // Auto-navigate to the page containing the target patient
        if ($patientId && $targetPatientInfo) {
            foreach ($matrix as $idx => $mRow) {
                if ((int) $mRow['patient_id'] === $patientId) {
                    $targetPage                    = (int) floor($idx / $perPage) + 1;
                    $targetPatientInfo['target_page'] = $targetPage;
                    $page = $targetPage;
                    break;
                }
            }
        }

        $totalRows         = count($matrix);
        $offset            = ($page - 1) * $perPage;
        $paginatedPatients = array_slice($matrix, $offset, $perPage);

        return [
            'kpi'            => $kpi,
            'pagination'     => [
                'total'      => $totalRows,
                'page'       => $page,
                'per_page'   => $perPage,
                'last_page'  => max(1, (int) ceil($totalRows / $perPage)),
            ],
            'patients'       => $paginatedPatients,
            'target_patient' => $targetPatientInfo
                ?? ($patientId ? ['found' => false, 'patient_id' => $patientId] : null),
        ];
    }
}
