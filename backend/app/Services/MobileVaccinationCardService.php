<?php

namespace App\Services;

use App\Models\Appointment;
use App\Models\BiteIncidentIntake;
use App\Models\Clinic;
use App\Models\Patient;
use App\Models\TagoloanTreatmentCard;
use App\Services\Clinical\PatientReferralSyncService;
use Carbon\Carbon;
use Illuminate\Support\Str;

/**
 * Assembles the full DOH-compliant digital vaccination card payload for the
 * Flutter mobile app.  No HTTP concerns — pure domain logic extracted from
 * MobileVaccinationCardController::show().
 */
class MobileVaccinationCardService
{
    /**
     * Build and return the complete vaccination card array for the given patient.
     *
     * Returns null when the patient is not found or the account linkage is not
     * yet verified (callers should map null to a 404 response).
     *
     * @return array{clinic:array,patient:array,card:array,card_token:string,qr_payload:string,status:string,has_booster:bool,progress:array,doses:array}|null
     */
    public function buildCard(Patient $patientObj): ?array
    {
        // Ensure the patient has a secure scannable card token
        if (!$patientObj->card_token) {
            $patientObj->card_token = 'vc_' . Str::random(32);
            $patientObj->saveQuietly();
        }

        $clinic = $patientObj->clinic ?? Clinic::find($patientObj->clinic_id);

        // Fetch the most recent non-voided bite incident (tie-break by bite_id desc for same-day episodes)
        $incident = $patientObj->biteIncidents()
            ->whereNotIn('status', ['void', 'voided', 'duplicate', 'cancelled'])
            ->orderByDesc('bite_date')
            ->orderByDesc('bite_id')
            ->first();

        $isTransferredOut = $incident && $incident->isTransferredOut();

        // Fetch Treatment Card details (Form 3), scoped to the referred episode when transferred out
        $treatmentCard = $isTransferredOut
            ? TagoloanTreatmentCard::where('patient_id', $patientObj->patient_id)
                ->where('bite_id', $incident->bite_id)
                ->latest()
                ->first()
            : TagoloanTreatmentCard::where('patient_id', $patientObj->patient_id)
                ->latest()
                ->first();

        $referralService = app(PatientReferralSyncService::class);
        $activeReferralSlip = $isTransferredOut
            ? $referralService->buildReferralSlip($patientObj, $incident, null, null, $treatmentCard)
            : null;

        // Also include any historical referral slips for this patient (excluding void/cancelled),
        // reusing $activeReferralSlip when matching the latest incident to avoid duplicate queries.
        $allReferrals = $patientObj->biteIncidents()
            ->whereNotIn('status', ['void', 'voided', 'duplicate', 'cancelled'])
            ->where(function ($q) {
                $q->where('status', 'transferred_out')
                  ->orWhere(function ($sub) {
                      $sub->whereNotNull('transferred_to_facility')
                          ->where('transferred_to_facility', '!=', '');
                  });
            })
            ->orderByRaw('COALESCE(transferred_at, updated_at, bite_date) desc')
            ->get()
            ->map(function ($refIncident) use ($patientObj, $incident, $activeReferralSlip, $referralService) {
                if ($activeReferralSlip && $incident && (int) $refIncident->bite_id === (int) $incident->bite_id) {
                    return $activeReferralSlip;
                }

                return $referralService->buildReferralSlip($patientObj, $refIncident);
            })
            ->values()
            ->all();

        // Latest treatment / dose records (one per dose_number).
        // When the latest episode is transferred out, scope strictly to that episode so prior-episode
        // doses do not contradict the current episode's referral slip.
        $treatmentRecordsQuery = $patientObj->treatmentRecords()
            ->whereNotNull('dose_number')
            ->whereNull('voided_at');
        if ($isTransferredOut) {
            $treatmentRecordsQuery->where('bite_id', $incident->bite_id);
        }
        $treatmentRecords = $treatmentRecordsQuery
            ->latest('treatment_id')
            ->get()
            ->unique('dose_number')
            ->keyBy('dose_number');

        // Latest follow-up appointments (one per dose_number)
        $appointmentsQuery = Appointment::where('patient_id', $patientObj->patient_id)
            ->whereNotNull('dose_number')
            ->where('status', '!=', 'cancelled');
        if ($isTransferredOut) {
            $appointmentsQuery->where('bite_id', $incident->bite_id);
        }
        $appointments = $appointmentsQuery
            ->latest('appointment_id')
            ->get()
            ->unique('dose_number')
            ->keyBy('dose_number');

        // Resolve Day 0 / Treatment start date
        $day0Record = $treatmentRecords->get(0);
        $day0Appt   = $appointments->get(0);
        $day0Date   = $day0Record?->treatment_date
            ?? $day0Record?->scheduled_date
            ?? $day0Appt?->scheduled_date
            ?? $day0Appt?->appointment_date
            ?? $treatmentCard?->card_date
            ?? $incident?->bite_date;

        // Detect active booster protocol
        // Legacy auto-scheduled routine placeholders do NOT activate the booster timeline.
        $hasBoosterRecord = $treatmentRecords->has(90) || $treatmentRecords->has(365) ||
            $treatmentRecords->contains(function ($r) {
                return ($r->dose_number >= 90 && ($r->status === 'completed' || !empty($r->treatment_date))) ||
                       (str_contains(strtolower($r->remarks ?? ''), 'booster') &&
                        !str_contains(strtolower($r->remarks ?? ''), 'auto-scheduled'));
            });

        $hasBoosterAppt = $appointments->contains(function ($a) {
            $notes = strtolower($a->notes ?? '');
            $type  = strtolower($a->appointment_type ?? '');
            return $type === 'booster'
                || str_contains($notes, 'booster re-exposure')
                || (in_array($a->dose_number, [90, 365]) && !str_contains($notes, 'auto-scheduled'));
        });

        $isBoosterEpisode = $treatmentCard &&
            ($treatmentCard->is_booster || strtolower($treatmentCard->protocol ?? '') === 'booster');

        $hasBooster = $hasBoosterRecord || $hasBoosterAppt || $isBoosterEpisode;

        // Day 28 only shown when an actual completed record exists for it
        $hasDay28 = $treatmentRecords->has(28) &&
            ($treatmentRecords->get(28)?->status === 'completed' ||
             !empty($treatmentRecords->get(28)?->treatment_date));

        // Build the applicable dose map (DOH 2-site ID primary: Day 0, 3, 7)
        $standardDoses = [
            0 => ['name' => 'Day 0', 'offset' => 0],
            3 => ['name' => 'Day 3', 'offset' => 3],
            7 => ['name' => 'Day 7', 'offset' => 7],
        ];

        if ($hasDay28) {
            $standardDoses[28] = ['name' => 'Day 28', 'offset' => 28];
        }
        if ($hasBooster) {
            $standardDoses[90]  = ['name' => 'Booster 1', 'offset' => 90];
            $standardDoses[365] = ['name' => 'Booster 2', 'offset' => 365];
        }

        $dosesList           = [];
        $completedDosesCount = 0;
        $nextScheduledDose   = null;

        foreach ($standardDoses as $doseNum => $meta) {
            $period = $meta['name'];
            $offset = $meta['offset'];

            $record = $treatmentRecords->get($doseNum);
            $appt   = $appointments->get($doseNum);

            $isCompleted     = false;
            $status          = 'pending';
            $scheduledDate   = null;
            $administeredDate = null;
            $vaccineBrand    = '—';
            $batchNo         = '—';
            $route           = 'ID';
            $remarks         = null;
            $treatmentId     = null;

            if ($record) {
                $treatmentId      = $record->treatment_id;
                $isCompleted      = ($record->status === 'completed' || !empty($record->treatment_date));
                $status           = $isCompleted
                    ? 'completed'
                    : ($record->status === 'missed' ? 'missed' : 'scheduled');
                $administeredDate = $record->treatment_date
                    ? Carbon::parse($record->treatment_date)->format('F j, Y')
                    : ($isCompleted ? Carbon::parse($record->updated_at)->format('F j, Y') : null);
                $scheduledDate    = $record->scheduled_date
                    ? Carbon::parse($record->scheduled_date)->format('F j, Y')
                    : ($day0Date
                        ? Carbon::parse($day0Date)->addDays($offset)->format('F j, Y')
                        : null);
                $vaccineBrand     = $record->vaccine_brand
                    ?: $record->vaccine_generic
                    ?: 'Purified Vero Cell Rabies Vaccine (PVRV)';
                $batchNo          = $record->batch_no ?: '—';
                $route            = $record->route ?: 'ID';
                $remarks          = $record->remarks;
            } elseif ($appt) {
                $isCompleted      = ($appt->status === 'completed');
                $status           = $isCompleted
                    ? 'completed'
                    : ($appt->status === 'missed' ? 'missed' : 'scheduled');
                $administeredDate = $isCompleted
                    ? Carbon::parse($appt->updated_at)->format('F j, Y')
                    : null;
                $scheduledDate    = Carbon::parse(
                    $appt->scheduled_date ?? $appt->appointment_date
                )->format('F j, Y');
                $remarks = $appt->notes;
            } elseif ($day0Date) {
                $scheduledDate = Carbon::parse($day0Date)->addDays($offset)->format('F j, Y');
                $status        = 'pending';
            }

            if ($isTransferredOut && !$isCompleted) {
                $status = 'transferred';
            }

            if ($isCompleted) {
                $completedDosesCount++;
            }

            if (!$isTransferredOut && !$isCompleted && !$nextScheduledDose && $scheduledDate) {
                $schedCarbon = Carbon::parse($scheduledDate);
                if ($schedCarbon->isFuture() || $schedCarbon->isToday()) {
                    $nextScheduledDose = [
                        'name'           => $period,
                        'scheduled_date' => $scheduledDate,
                        'due_text'       => $schedCarbon->isToday()
                            ? 'Due today'
                            : 'Due in ' . Carbon::today()->diffInDays($schedCarbon) . ' days',
                    ];
                }
            }

            $dosesList[] = [
                'treatment_id'      => $treatmentId,
                'period'            => $period,
                'dose_number'       => $doseNum,
                'scheduled_date'    => $scheduledDate,
                'administered_date' => $administeredDate,
                'vaccine_brand'     => $vaccineBrand,
                'batch_no'          => $batchNo,
                'route'             => $route,
                'status'            => $status,
                'remarks'           => $remarks,
            ];
        }

        $totalDoses     = count($standardDoses);
        $isAllCompleted = $completedDosesCount >= $totalDoses && $totalDoses > 0;
        $cardStatus     = $isTransferredOut
            ? 'TRANSFERRED'
            : ($isAllCompleted
                ? 'COMPLETED'
                : (($completedDosesCount > 0 || $nextScheduledDose) ? 'ACTIVE' : 'PENDING'));

        $exposureCategory   = $treatmentCard?->exposure_category ?: ($incident?->exposure_category ?: '—');
        $animalType         = $treatmentCard?->animal_type ?: ($incident?->animal_type ?: '—');
        $exposureDate       = $incident?->bite_date
            ? Carbon::parse($incident->bite_date)->format('F j, Y')
            : ($treatmentCard?->card_date
                ? Carbon::parse($treatmentCard->card_date)->format('F j, Y')
                : '—');
        $treatmentStartDate = $day0Date
            ? Carbon::parse($day0Date)->format('F j, Y')
            : ($treatmentCard?->card_date
                ? Carbon::parse($treatmentCard->card_date)->format('F j, Y')
                : '—');

        $doseLabel = $isTransferredOut
            ? ($completedDosesCount > 0
                ? "{$completedDosesCount} of {$totalDoses} doses · Referred"
                : 'Referred prior to vaccination')
            : ($completedDosesCount > 0
                ? "{$completedDosesCount} of {$totalDoses} doses"
                : ($day0Date ? "0 of {$totalDoses} doses" : 'Pending Day 0'));

        $qrPayload = url("/verify/card/{$patientObj->card_token}");

        return [
            'clinic' => [
                'name'                          => $clinic?->name ?? 'TAGOLOAN ANIMAL BITE TREATMENT CENTER',
                'doh_accreditation_no'          => $clinic?->doh_accreditation_no ?? '—',
                'philhealth_accreditation_no'   => $clinic?->philhealth_accreditation_no ?? '—',
                'address'                       => $clinic?->address ?? 'Poblacion, Tagoloan, Misamis Oriental',
                'contact_number'                => $clinic?->contact_number ?? '—',
            ],
            'patient' => [
                'patient_id'      => $patientObj->patient_id,
                'patient_number'  => $patientObj->patient_number ?: 'Pending',
                'full_name'       => "{$patientObj->last_name}, {$patientObj->first_name}"
                    . ($patientObj->middle_name ? " {$patientObj->middle_name}" : ''),
                'first_name'      => $patientObj->first_name,
                'last_name'       => $patientObj->last_name,
                'age'             => $patientObj->age,
                'gender'          => $patientObj->gender ? ucfirst((string) $patientObj->gender) : '—',
                'date_of_birth'   => $patientObj->date_of_birth
                    ? Carbon::parse($patientObj->date_of_birth)->format('F j, Y')
                    : '—',
                'philhealth_no'     => $patientObj->details?->philhealth_no ?: '—',
                'philhealth_status' => $patientObj->details?->philhealth_status ?: '—',
                'address'           => $patientObj->address ?: '—',
            ],
            'card' => [
                'registry_no'           => $treatmentCard?->registry_no ?? $incident?->case_number ?? '—',
                'hospital_no'           => $treatmentCard?->hospital_no ?? $patientObj->details?->hospital_no ?? '—',
                'exposure_category'     => $exposureCategory,
                'animal_type'           => $animalType,
                'date_of_exposure'      => $exposureDate,
                'date_treatment_started' => $treatmentStartDate,
                'place_of_exposure'     => $incident?->bite_place ?: '—',
            ],
            'card_token' => $patientObj->card_token,
            'qr_payload' => $qrPayload,
            'status'     => $cardStatus,
            'has_booster' => $hasBooster,
            'progress' => [
                'completed_doses' => $completedDosesCount,
                'total_doses'     => $totalDoses,
                'dose_label'      => $doseLabel,
                'next_dose'       => $nextScheduledDose,
                'has_booster'     => $hasBooster,
            ],
            'doses' => $dosesList,
            'referral' => $activeReferralSlip,
            'referrals' => $allReferrals,
        ];
    }

    /**
     * Attempt to auto-verify the patient account linkage when a completed
     * clinical treatment/referral exists AND this account has explicit ownership
     * proof (booked appointment or submitted intake for this patient).
     * Returns the resolved pivot status string after the attempt.
     */
    public function attemptAutoVerify(Patient $patientObj): string
    {
        $pivotStatus = $patientObj->pivot?->status ?? 'pending';

        if ($pivotStatus === 'verified') {
            return $pivotStatus;
        }

        if ($pivotStatus !== 'pending' || !$patientObj->pivot) {
            return $pivotStatus;
        }

        $accountId = (int) ($patientObj->pivot->patient_account_id ?? 0);
        if (
            $accountId <= 0
            || $patientObj->pivot->verified_at !== null
            || $patientObj->pivot->verified_by !== null
        ) {
            return $pivotStatus;
        }

        // Prevent unowned lookalike pending links from self-verifying on another patient's clinical record
        $ownsEpisode = BiteIncidentIntake::where('patient_id', $patientObj->patient_id)
            ->where('patient_account_id', $accountId)
            ->exists()
            || Appointment::where('patient_id', $patientObj->patient_id)
                ->where('booked_by_account_id', $accountId)
                ->exists();

        if (!$ownsEpisode) {
            return $pivotStatus;
        }

        $hasCompletedTreatment = $patientObj->treatmentRecords()
            ->whereNull('voided_at')
            ->where(function ($q) {
                $q->where('status', 'completed')
                  ->orWhereNotNull('treatment_date');
            })
            ->exists();

        if ($hasCompletedTreatment) {
            $patientObj->pivot->update([
                'status'      => 'verified',
                'verified_at' => now(),
            ]);
            return 'verified';
        }

        return $pivotStatus;
    }
}
