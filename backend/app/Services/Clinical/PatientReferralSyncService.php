<?php

namespace App\Services\Clinical;

use App\Jobs\SendFcmPushNotification;
use App\Models\Appointment;
use App\Models\BiteIncident;
use App\Models\BiteIncidentIntake;
use App\Models\Clinic;
use App\Models\Notification;
use App\Models\Patient;
use App\Models\TagoloanTreatmentCard;
use App\Models\TreatmentRecord;
use App\Models\User;
use App\Services\Messaging\FcmNotificationPolicy;
use App\Services\Messaging\FcmService;
use App\Services\Mobile\MobileNotificationService;
use Carbon\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/**
 * Coordinates online-patient side effects and digital referral slip assembly
 * whenever a doctor/staff refers or transfers a bite episode to an external facility.
 */
class PatientReferralSyncService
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
     * Sync appointments, auto-verify eligible pending linkage, persist in-app
     * referral notifications, and enqueue zero-PHI FCM push notifications.
     */
    public function handleExternalReferral(
        int $clinicId,
        BiteIncident $incident,
        ?TreatmentRecord $consultationRecord = null,
        ?User $actor = null
    ): void {
        $facility = trim((string) ($incident->transferred_to_facility ?: $consultationRecord?->referred_to ?: 'External Health Facility'));
        $reason = trim((string) ($incident->transfer_reason ?: $consultationRecord?->reason_for_referral ?: ''));
        $transferCarbon = $incident->transferred_at
            ? Carbon::parse($incident->transferred_at)
            : ($consultationRecord?->consultation_date
                ? Carbon::parse($consultationRecord->consultation_date)
                : Carbon::now('Asia/Manila'));

        // 1. Finalize any checked-in consultation appointment for this episode so it does not remain stuck as "Scheduled"
        $checkedInAppointments = Appointment::where('clinic_id', $clinicId)
            ->where('bite_id', $incident->bite_id)
            ->where('status', 'checked_in')
            ->get();

        foreach ($checkedInAppointments as $appt) {
            $referralNote = "Referred/Transferred to {$facility}" . ($reason !== '' ? " ({$reason})" : '');
            $existingNotes = trim((string) ($appt->notes ?? ''));
            $updatedNotes = $existingNotes !== '' && !str_contains($existingNotes, $referralNote)
                ? "{$existingNotes} | {$referralNote}"
                : ($existingNotes !== '' ? $existingNotes : $referralNote);

            $appt->update([
                'status' => 'completed',
                'notes'  => $updatedNotes,
            ]);
        }

        // 2. Cancel any remaining future scheduled/confirmed appointments for this episode
        Appointment::where('clinic_id', $clinicId)
            ->where('bite_id', $incident->bite_id)
            ->whereIn('status', ['scheduled', 'confirmed'])
            ->where(function ($q) use ($transferCarbon) {
                $q->whereDate('appointment_date', '>=', $transferCarbon->toDateString())
                  ->orWhereDate('scheduled_date', '>=', $transferCarbon->toDateString());
            })
            ->update([
                'status'              => 'cancelled',
                'cancellation_reason' => "Patient Transferred/Referred to {$facility}",
            ]);

        // 3. Auto-verify eligible pending account linkage (same ownership guard as VaccinationRecordService)
        $this->autoVerifyEligiblePendingAccount($clinicId, (int) $incident->patient_id, (int) $incident->bite_id, $actor?->id);

        // 4. Notify ONLY verified active linked patient accounts (zero PHI to unverified pending links)
        $patient = Patient::with(['accounts' => fn ($q) => $q->where('is_active', true)])
            ->find($incident->patient_id);

        if (!$patient || $patient->accounts->isEmpty()) {
            return;
        }

        $verifiedAccounts = $patient->accounts->filter(
            fn ($acc) => $acc->pivot?->status === 'verified'
        );

        if ($verifiedAccounts->isEmpty()) {
            return;
        }

        $patientName = trim("{$patient->first_name} {$patient->last_name}") ?: 'Patient';
        $transferDateLabel = $transferCarbon->format('F j, Y');
        $message = "{$patientName} has been referred to {$facility} on {$transferDateLabel}. Open to view your official Digital Referral Slip.";
        if ($reason !== '') {
            $message .= " Reason: {$reason}.";
        }

        $notificationData = [
            'bite_id'                 => $incident->bite_id,
            'case_number'             => $incident->case_number,
            'transferred_to_facility' => $facility,
            'transferred_at'          => $transferCarbon->toDateString(),
            'transfer_reason'         => $reason !== '' ? $reason : null,
            'treatment_id'            => $consultationRecord?->treatment_id,
        ];

        $fcmService = app(FcmService::class);
        $mobileNotificationService = app(MobileNotificationService::class);

        foreach ($verifiedAccounts as $acc) {
            $accId = (int) ($acc->patient_account_id ?? $acc->id);

            // Deduplicate per account + bite episode so re-saving referral details updates instead of spamming
            $existing = Notification::where('patient_account_id', $accId)
                ->where('patient_id', $patient->patient_id)
                ->where('type', 'patient_referred')
                ->where('data->bite_id', $incident->bite_id)
                ->latest('notification_id')
                ->first();

            if ($existing) {
                $existing->update([
                    'title'     => 'Referral Issued',
                    'message'   => $message,
                    'data'      => $notificationData,
                    'status'    => 'pending',
                    'read_at'   => null,
                    'send_time' => now(),
                ]);
            } else {
                Notification::create([
                    'clinic_id'          => $clinicId,
                    'patient_id'         => $patient->patient_id,
                    'patient_account_id' => $accId,
                    'appointment_id'     => null,
                    'type'               => 'patient_referred',
                    'category'           => 'referral',
                    'title'              => 'Referral Issued',
                    'message'            => $message,
                    'data'               => $notificationData,
                    'status'             => 'pending',
                    'send_time'          => now(),
                ]);
            }

            $patientId = (int) $patient->patient_id;
            $biteId = (int) $incident->bite_id;
            $allowFcm = $fcmService->isAccountAllowed($accId)
                && $acc->pivot?->status === 'verified'
                && $acc->allowsNotificationCategory('patient_referred');

            if (!$fcmService->isAccountAllowed($accId)) {
                Log::info("Referral FCM skipped: Patient account #{$accId} is not in the automatic FCM allowlist.");
            } elseif ($acc->pivot?->status !== 'verified') {
                Log::info("Referral FCM skipped: Patient account #{$accId} linkage is not verified.");
            } elseif (!$acc->allowsNotificationCategory('patient_referred')) {
                Log::info("Referral FCM skipped: Category 'patient_referred' is disabled for patient account #{$accId}.");
            }

            DB::afterCommit(function () use ($mobileNotificationService, $accId, $allowFcm, $patientId, $biteId): void {
                $mobileNotificationService->invalidateNotificationCache($accId);

                if (!$allowFcm) {
                    return;
                }

                $snapshot = FcmNotificationPolicy::snapshot($accId, [
                    'category'   => 'patient_referred',
                    'patient_id' => $patientId,
                ]);

                if (!$snapshot) {
                    Log::info("Referral FCM skipped: Policy check failed for patient account #{$accId}.");
                    return;
                }

                SendFcmPushNotification::dispatch(
                    patientAccountId: $accId,
                    title: 'Referral Issued',
                    body: 'Your doctor has issued a referral slip. Open the app to view your digital copy.',
                    data: [
                        'category'   => 'patient_referred',
                        'route'      => '/menu',
                        'patient_id' => (string) $patientId,
                    ],
                    idempotencyKey: hash('sha256', 'patient_referred|' . $accId . '|' . $biteId . '|' . $snapshot)
                );
            });
        }
    }

    /**
     * Build the read-only DOH Digital Referral & Transfer Certificate payload
     * directly from the single clinical source of truth (BiteIncident + Consultation + Doses).
     *
     * @return array<string, mixed>
     */
    public function buildReferralSlip(
        Patient $patient,
        BiteIncident $incident,
        ?TreatmentRecord $consultation = null,
        ?Collection $administeredDoses = null,
        ?TagoloanTreatmentCard $treatmentCard = null
    ): array {
        $clinic = $patient->clinic ?? $incident->clinic ?? Clinic::find($incident->clinic_id ?? $patient->clinic_id);

        if ($consultation === null) {
            $consultation = TreatmentRecord::with('administeredBy')
                ->where('patient_id', $patient->patient_id)
                ->where('bite_id', $incident->bite_id)
                ->whereNull('dose_number')
                ->whereNull('medication_given')
                ->whereNull('voided_at')
                ->latest('treatment_id')
                ->first();
        } else {
            $consultation->loadMissing('administeredBy');
        }

        if ($administeredDoses === null) {
            $administeredDoses = TreatmentRecord::where('patient_id', $patient->patient_id)
                ->where('bite_id', $incident->bite_id)
                ->whereNotNull('dose_number')
                ->whereNull('voided_at')
                ->where(function ($q) {
                    $q->whereIn('status', ['completed', 'administered'])
                      ->orWhereNotNull('treatment_date')
                      ->orWhereNotNull('administered_at');
                })
                ->orderBy('dose_number')
                ->orderBy('treatment_id')
                ->get();
        }

        if ($treatmentCard === null) {
            $treatmentCard = TagoloanTreatmentCard::where('patient_id', $patient->patient_id)
                ->where('bite_id', $incident->bite_id)
                ->latest()
                ->first();
        }

        $facility = trim((string) ($incident->transferred_to_facility ?: $consultation?->referred_to ?: 'Receiving ABTC / Hospital'));
        $reason = trim((string) ($incident->transfer_reason ?: $consultation?->reason_for_referral ?: ''));
        $transferCarbon = $incident->transferred_at
            ? Carbon::parse($incident->transferred_at)
            : ($consultation?->consultation_date
                ? Carbon::parse($consultation->consultation_date)
                : ($incident->updated_at ? Carbon::parse($incident->updated_at) : Carbon::now('Asia/Manila')));

        $exposureCategory = $treatmentCard?->exposure_category
            ?: ($incident->exposure_category ?: ($incident->severity === 'severe' ? 'III' : ($incident->severity === 'minor' ? 'I' : ($incident->severity === 'moderate' ? 'II' : '—'))));
        $animalType = $treatmentCard?->animal_type ?: ($incident->animal_type ?: '—');

        $formattedDoses = $administeredDoses
            ->filter(fn ($d) => $d && $d->dose_number !== null && (int) $d->dose_number < 200)
            ->values()
            ->map(function (TreatmentRecord $d) use ($clinic) {
                $doseNum = (int) $d->dose_number;
                $period = self::DOSE_NAME_MAP[$doseNum] ?? "Day {$doseNum}";
                $dateRaw = $d->treatment_date ?? $d->administered_at ?? $d->updated_at;

                return [
                    'treatment_id'  => $d->treatment_id,
                    'dose_number'   => $doseNum,
                    'period'        => $period,
                    'date_given'    => $dateRaw ? Carbon::parse($dateRaw)->format('M j, Y') : '—',
                    'vaccine_brand' => $d->vaccine_brand ?: ($d->vaccine_generic ?: 'Anti-Rabies Vaccine (PVRV)'),
                    'route'         => $d->route ?: 'ID',
                    'batch_no'      => $d->batch_no ?: '—',
                    'facility'      => $d->is_external
                        ? 'Transferred-in (' . ($d->external_facility_name ?: 'External Facility') . ')'
                        : ($clinic?->name ?? 'Tagoloan ABTC'),
                ];
            })
            ->all();

        $clinicName = $clinic?->name ?? 'TAGOLOAN ANIMAL BITE TREATMENT CENTER';
        $clinicContact = $clinic?->contact_number ?? '—';
        $patientFullName = "{$patient->last_name}, {$patient->first_name}"
            . ($patient->middle_name ? " {$patient->middle_name}" : '');

        $referringDoctor = $consultation?->provider_name
            ?: $consultation?->attending_provider
            ?: $consultation?->administeredBy?->name
            ?: 'Attending Physician';

        if (!$patient->card_token) {
            $patient->card_token = 'vc_' . Str::random(32);
            $patient->saveQuietly();
        }
        $qrPayload = url("/verify/card/{$patient->card_token}");

        return [
            'bite_id'                 => $incident->bite_id,
            'case_number'             => $incident->case_number ?: '—',
            'referral_reference'      => 'REF-' . ($incident->case_number ?: $incident->bite_id),
            'qr_payload'              => $qrPayload,
            'status'                  => 'transferred_out',
            'transferred_to_facility' => $facility,
            'transfer_date'           => $transferCarbon->format('F j, Y'),
            'transfer_date_iso'       => $transferCarbon->toDateString(),
            'transfer_reason'         => $reason !== '' ? $reason : 'Clinical referral / continuity of care',
            'referring_clinic'        => [
                'name'                        => $clinicName,
                'municipality'                => $clinic?->municipality ?? 'Tagoloan',
                'province'                    => $clinic?->province ?? 'Misamis Oriental',
                'address'                     => $clinic?->address ?? 'Poblacion, Tagoloan, Misamis Oriental',
                'contact_number'              => $clinicContact,
                'doh_accreditation_no'        => $clinic?->doh_accreditation_no ?? '—',
                'philhealth_accreditation_no' => $clinic?->philhealth_accreditation_no ?? '—',
            ],
            'patient' => [
                'patient_id'     => $patient->patient_id,
                'patient_number' => $patient->patient_number ?: 'Pending',
                'full_name'      => $patientFullName,
                'age'            => $patient->age,
                'gender'         => $patient->gender ? ucfirst((string) $patient->gender) : '—',
                'date_of_birth'  => $patient->date_of_birth
                    ? Carbon::parse($patient->date_of_birth)->format('M j, Y')
                    : '—',
                'address'        => $patient->address ?: '—',
            ],
            'exposure' => [
                'category'          => $exposureCategory,
                'exposure_type'     => $incident->exposure_type ?: 'Bite',
                'animal_type'       => $animalType,
                'date_of_exposure'  => $incident->bite_date
                    ? Carbon::parse($incident->bite_date)->format('F j, Y')
                    : '—',
                'place_of_exposure' => $incident->bite_place ?: '—',
            ],
            'clinical' => [
                'diagnosis'         => $consultation?->diagnosis ?: null,
                'chief_complaints'  => $consultation?->chief_complaints ?: null,
                'actions_taken'     => $consultation?->actions_taken ?: null,
                'pertinent_history' => $consultation?->pertinent_history ?: null,
                'blood_pressure'    => $consultation?->blood_pressure ?: null,
                'temperature'       => $consultation?->temperature ?: null,
                'weight'            => $consultation?->weight ?: null,
                'referring_doctor'  => $referringDoctor,
            ],
            'administered_doses' => $formattedDoses,
            'instructions'       => [
                "Please inspect the patient's bite wound and verify adherence to the prescribed rabies PEP timeline above.",
                'Complete the remaining scheduled follow-up doses (e.g., Day 0, Day 3, Day 7) or indicated RIG using authorized WHO/DOH pre-qualified biologics.',
                "For queries or electronic record verification, contact {$clinicName}" . ($clinicContact && $clinicContact !== '—' ? " at {$clinicContact}." : '.'),
            ],
        ];
    }

    /**
     * Auto-verify an eligible pending patient-account linkage when the doctor
     * completes an in-person referral for that episode.
     */
    private function autoVerifyEligiblePendingAccount(
        int $clinicId,
        int $patientId,
        int $biteId,
        ?int $userId
    ): void {
        $patient = Patient::with(['accounts' => fn ($q) => $q->where('is_active', true)])
            ->find($patientId);

        if (!$patient || $patient->accounts->isEmpty()) {
            return;
        }

        $pendingAccounts = $patient->accounts->filter(fn ($acc) =>
            $acc->pivot?->status === 'pending'
            && $acc->pivot?->verified_at === null
            && $acc->pivot?->verified_by === null
        )->values();

        if ($pendingAccounts->isEmpty()) {
            return;
        }

        $ownerAccountId = BiteIncidentIntake::where('clinic_id', $clinicId)
            ->where('patient_id', $patientId)
            ->where('bite_id', $biteId)
            ->whereNotNull('patient_account_id')
            ->latest('intake_id')
            ->value('patient_account_id');

        if (!$ownerAccountId) {
            $ownerAccountId = Appointment::where('clinic_id', $clinicId)
                ->where('patient_id', $patientId)
                ->where('bite_id', $biteId)
                ->whereNotNull('booked_by_account_id')
                ->latest('appointment_id')
                ->value('booked_by_account_id');
        }

        if (!$ownerAccountId) {
            return;
        }

        $targetAccount = $pendingAccounts->first(
            fn ($acc) => (int) ($acc->patient_account_id ?? $acc->id) === (int) $ownerAccountId
        );

        if (!$targetAccount) {
            return;
        }

        $targetId = (int) ($targetAccount->patient_account_id ?? $targetAccount->id);
        $patient->accounts()->updateExistingPivot($targetId, [
            'status'      => 'verified',
            'verified_by' => $userId,
            'verified_at' => now(),
        ]);

        DB::afterCommit(function () use ($targetId): void {
            Cache::forget("mobile:patients:account:{$targetId}");
            Cache::forget("mobile:account:me:{$targetId}");
        });
    }
}
