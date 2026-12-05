<?php

namespace App\Services;

use App\Events\AppointmentStatusChanged;
use App\Events\QueueTicketUpdated;
use App\Jobs\SendFcmPushNotification;
use App\Models\Appointment;
use App\Models\BiteIncident;
use App\Models\BiteIncidentIntake;
use App\Models\Clinic;
use App\Models\Notification;
use App\Models\Patient;
use App\Models\Queue;
use App\Models\QueueHistory;
use App\Models\TagoloanTreatmentCard;
use App\Models\TreatmentPlan;
use App\Models\TreatmentRecord;
use Carbon\Carbon;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

/**
 * Domain service for Form 3 (Vaccination Record) save operations.
 * Extracted from VaccinationRecordController::store() — every DB transaction
 * boundary, side-effect, lock, and business rule is preserved exactly.
 */
class VaccinationRecordService
{
    public function __construct(
        private readonly VaccineInventoryUsageService $inventoryUsageService,
        private readonly ClinicScheduleService        $scheduleService,
    ) {}

    // ── Period → dose_number mapping (mirrors original controller exactly) ──
    const PERIOD_MAPPING = [
        'Day 0'    => 0,  'Day 3'    => 3,  'Day 7'    => 7,
        'Day 28'   => 28, 'Booster 1' => 90, 'Booster 2' => 365,
        'day_0'    => 0,  'day_3'    => 3,  'day_7'    => 7,
        'day_28'   => 28, 'booster_1' => 90, 'booster_2' => 365,
    ];

    const DOSE_NUMBER_TO_LABEL = [
        0 => 'Day 0', 3 => 'Day 3', 7 => 'Day 7',
        28 => 'Day 28', 90 => 'Booster 1', 365 => 'Booster 2',
    ];

    const PREREQUISITE_MAP = [
        3   => 0,   // Day 3  requires Day 0
        7   => 3,   // Day 7  requires Day 3
        28  => 7,   // Day 28 requires Day 7
        365 => 90,  // Booster 2 requires Booster 1
    ];

    /**
     * Execute the full Form 3 save transaction.
     *
     * This method contains the complete business logic from VaccinationRecordController::store()
     * starting from the DB::beginTransaction() call. Callers wrap it in try/catch for
     * ValidationException (→ 422) and generic Exception (→ 500).
     *
     * @return JsonResponse
     */
    public function saveVaccinationRecords(
        Authenticatable $actingUser,
        int             $clinicId,
        int             $patientId,
        int             $biteId,
        array           $validated,
        array           $doses,
        ?string         $signaturePath,
    ): JsonResponse {
        DB::beginTransaction();
        try {
            $userId = $actingUser->id;

            $treatmentIncident = BiteIncident::where('clinic_id', $clinicId)
                ->where('patient_id', $patientId)
                ->lockForUpdate()
                ->find($biteId);

            if (!$treatmentIncident || $treatmentIncident->isAwaitingAssessment()) {
                throw ValidationException::withMessages([
                    'bite_id' => 'This exposure is awaiting Doctor assessment and cannot be treated yet.',
                ]);
            }

            // Guard: Prevent re-recording vaccinations on an already completed or cancelled queue ticket
            if (!empty($validated['queue_id'] ?? null)) {
                $submittedQueue = Queue::where('clinic_id', $clinicId)
                    ->where('patient_id', $patientId)
                    ->where('queue_id', $validated['queue_id'])
                    ->whereNull('deleted_at')
                    ->lockForUpdate()
                    ->first();

                if ($submittedQueue && in_array($submittedQueue->status, ['completed', 'cancelled'], true)) {
                    throw ValidationException::withMessages([
                        'queue_id' => 'This queue ticket is already completed and cannot be used to record another vaccination.',
                    ]);
                }
            }

            $planType = TreatmentPlan::where('clinic_id', $clinicId)->where('bite_id', $biteId)->value('plan_type');

            $isCategory1 = ($treatmentIncident->exposure_category === 'I' || $treatmentIncident->severity === 'minor');

            if ($isCategory1) {
                $hasRabiesDose = collect($doses)->contains(fn($d) => !empty($d['date']) && !empty($d['vaccine_type']));
                if ($hasRabiesDose) {
                    throw ValidationException::withMessages([
                        'doses' => 'Rabies vaccine doses cannot be administered for Category I exposures.',
                    ]);
                }

                $latestConsultation = TreatmentRecord::where('clinic_id', $clinicId)
                    ->where('patient_id', $patientId)
                    ->where('bite_id', $biteId)
                    ->whereNull('dose_number')
                    ->where('status', 'completed')
                    ->latest('treatment_id')
                    ->first();
                $pOrders = $latestConsultation?->prophylaxis_orders ?? [];
                $tetCat = $pOrders['tetanus_category'] ?? null;
                $hasTetanusOrder = in_array($tetCat, ['ats', 'tt', 'ats_tt'], true)
                    && (
                        (!empty($pOrders['tetanus_passive']) && $pOrders['tetanus_passive'] !== 'none') ||
                        (!empty($pOrders['tetanus_vaccine']) && $pOrders['tetanus_vaccine'] !== 'none')
                    );

                $isNotAdministeredVisit = ($validated['visit_outcome'] ?? null) === 'not_administered';

                if (!$hasTetanusOrder || (empty($validated['prophylaxis_administrations']) && !$isNotAdministeredVisit)) {
                    throw ValidationException::withMessages([
                        'bite_id' => 'Form 3 administration is not permitted because no treatment was prescribed by the doctor.',
                    ]);
                }

                $doses = []; // Category I never has rabies vaccine doses
                $planType = 'no_vaccine';
            } else {
                // Auto-heal: if plan_type is missing but episode is active + has Doctor consultation
                if (!$planType && $treatmentIncident->status === 'active' && $treatmentIncident->isPrimary()) {
                    $hasConsultation = TreatmentRecord::where('clinic_id', $clinicId)
                        ->where('bite_id', $biteId)->whereNull('dose_number')->exists();
                    if ($hasConsultation) {
                        TreatmentPlan::updateOrCreate(
                            ['bite_id' => $biteId],
                            [
                                'clinic_id' => $clinicId, 'patient_id' => $patientId,
                                'plan_type' => 'full_pep', 'status' => 'approved',
                                'ordered_dose_days' => [0, 3, 7],
                                'doctor_decision_notes' => 'Primary series - approved from Doctor consultation.',
                                'decided_by' => $treatmentIncident->created_by ?? $userId,
                                'decided_at' => now(),
                            ]
                        );
                        $planType = 'full_pep';
                    }
                }

                if (!in_array($planType, ['full_pep', 'single_booster', 'two_dose_booster'], true)) {
                    throw ValidationException::withMessages([
                        'bite_id' => 'This episode has no Doctor-approved vaccine treatment order.',
                    ]);
                }
            }

            // ── Promote nurse-verified exposure details to BiteIncident ──────────
            $modeMap = [
                'nibbling_uncovered' => 'nibbling_uncovered_skin',
                'nibbling_wounded'   => 'nibbling_broken_skin',
                'scratch_abrasion'   => 'scratch_abrasion',
                'transdermal_bite'   => 'transdermal_bite',
                'handling_ingestion' => 'handling_ingestion_raw_meat',
            ];
            $exposureTypeMap = [
                'nibbling_uncovered_skin' => 'lick',
                'nibbling_broken_skin'    => 'lick',
                'scratch_abrasion'        => 'scratch',
                'transdermal_bite'        => 'bite',
                'handling_ingestion_raw_meat' => 'other',
            ];

            $selectedModes = collect($validated['mode_of_exposure'] ?? [])
                ->filter(fn($v) => is_string($v) && trim($v) !== '')
                ->map(fn($v) => $modeMap[$v] ?? trim($v))
                ->unique()
                ->values();
            $verifiedMode = $selectedModes->isNotEmpty() ? $selectedModes->first() : null;

            $selectedBodyParts = collect($validated['body_part_affected'] ?? [])
                ->filter(fn($v) => is_string($v) && trim($v) !== '')
                ->map(fn($v) => trim($v))
                ->unique()
                ->values();
            $verifiedBodyPart = $selectedBodyParts->count() > 1 ? 'multiple_sites' : $selectedBodyParts->first();

            $animalType = isset($validated['animal_type']) ? strtolower(trim((string) $validated['animal_type'])) : null;
            $animalTypeOther = isset($validated['animal_type_other']) ? trim((string) $validated['animal_type_other']) : null;
            if ($animalType !== null && $animalType !== '' && !in_array($animalType, ['dog', 'cat', 'other'], true)) {
                $animalTypeOther = $animalTypeOther ?: $animalType;
                $animalType = 'other';
            }

            $animalStatus = isset($validated['animal_status']) && $validated['animal_status'] !== ''
                ? strtolower(trim((string) $validated['animal_status']))
                : null;
            if ($animalStatus && !in_array($animalStatus, ['owned', 'stray', 'unknown'], true)) {
                $animalStatus = 'unknown';
            }

            $animalAvailable = null;
            $animalAvailableAnswered = false;
            if (isset($validated['animal_available']) && $validated['animal_available'] !== '') {
                $animalAvailableAnswered = true;
                $rawAvail = strtolower(trim((string) $validated['animal_available']));
                $animalAvailable = match ($rawAvail) {
                    'yes', 'true', '1' => true,
                    'no', 'false', '0' => false,
                    default => null,
                };
            }

            $animalObservationStatus = null;
            if (isset($validated['animal_condition']) && $validated['animal_condition'] !== '') {
                $rawCond = strtolower(trim((string) $validated['animal_condition']));
                $animalObservationStatus = match ($rawCond) {
                    'apparently_healthy', 'healthy' => 'healthy',
                    'dead', 'died' => 'died',
                    'sick' => 'sick',
                    default => 'unknown',
                };
            }

            // Place of exposure is owned by Registration & Doctor (Form 1 / Form 2) and is read-only for Nurse Form 3.
            $assessmentUpdates = array_filter([
                'bite_date'                 => $validated['date_of_exposure'] ?? null,
                'exposure_mode'             => $verifiedMode,
                'exposure_type'             => $verifiedMode ? ($exposureTypeMap[$verifiedMode] ?? 'other') : null,
                'body_part_exposed'         => $verifiedBodyPart,
                'site_number'               => $validated['body_part_detail'] ?? null,
                'animal_type'               => $animalType ?: null,
                'animal_type_others'        => $animalType === 'other' ? ($animalTypeOther ?: null) : null,
                'animal_status'             => $animalStatus ?: null,
                'animal_observation_status' => $animalObservationStatus ?: null,
            ], fn($v) => $v !== null && $v !== '');

            if (!empty($assessmentUpdates['bite_date']) && BiteIncident::supportsProvisionalBiteDateColumn()) {
                $assessmentUpdates['bite_date_is_provisional'] = false;
            }

            if ($animalAvailableAnswered) {
                $assessmentUpdates['animal_available'] = $animalAvailable;
                $assessmentUpdates['animal_available_answered'] = true;
            }

            if ($assessmentUpdates) {
                $treatmentIncident->update($assessmentUpdates);
                $treatmentIncident->loadMissing('intake');
                $intakeUpdates = [
                    'clinically_reviewed_by' => $userId,
                    'clinically_reviewed_at' => now(),
                ];
                if (isset($assessmentUpdates['animal_type'])) {
                    $intakeUpdates['animal_type'] = $assessmentUpdates['animal_type'];
                    $intakeUpdates['animal_type_others'] = $assessmentUpdates['animal_type_others'] ?? null;
                }
                if (isset($assessmentUpdates['animal_status'])) {
                    $intakeUpdates['animal_status'] = $assessmentUpdates['animal_status'];
                }
                if ($animalAvailableAnswered) {
                    $intakeUpdates['animal_available'] = $animalAvailable;
                }
                if ($animalObservationStatus) {
                    $intakeUpdates['animal_condition_reported'] = $animalObservationStatus;
                }
                $treatmentIncident->intake?->update($intakeUpdates);
                $treatmentIncident->refresh();
            }

            // ── Plan-type booster guards ─────────────────────────────────────────
            $hasNonDayZeroDose = collect($doses)->contains(fn($d) =>
                !empty($d['date']) && !empty($d['vaccine_type']) && !in_array($d['period'] ?? '', ['Day 0', 'day_0'], true)
            );
            if ($planType === 'single_booster' && $hasNonDayZeroDose) {
                throw ValidationException::withMessages([
                    'doses' => 'The Doctor ordered one booster only. No follow-up dose may be recorded for this incident.',
                ]);
            }
            if ($planType === 'two_dose_booster') {
                $hasInvalidBoosterDose = collect($doses)->contains(fn($d) =>
                    !empty($d['date']) && !empty($d['vaccine_type']) &&
                    !in_array($d['period'] ?? '', ['Day 0', 'Day 3'], true)
                );
                if ($hasInvalidBoosterDose) {
                    throw ValidationException::withMessages([
                        'doses' => 'The Doctor ordered a 2-dose booster regimen (Day 0 and Day 3). Day 7 is not indicated.',
                    ]);
                }
            }

            $isNotAdministeredVisit = ($validated['visit_outcome'] ?? null) === 'not_administered';
            if ($isNotAdministeredVisit) {
                $doses = [];
                $notAdminReason = trim((string) ($validated['not_administered_reason'] ?? 'Patient did not receive prescribed injection on this visit.'));
                $latestConsultationForVisit = TreatmentRecord::where('clinic_id', $clinicId)
                    ->where('patient_id', $patientId)
                    ->where('bite_id', $biteId)
                    ->whereNull('dose_number')
                    ->where('status', 'completed')
                    ->latest('treatment_id')
                    ->first();

                $visitDate = $validated['date_treatment_started'] ?? Carbon::today()->toDateString();
                $medLabel = $latestConsultationForVisit?->prescribed_vaccine_type ?: 'PRESCRIBED_TREATMENT';

                if (empty($validated['prophylaxis_administrations'])) {
                    TreatmentRecord::updateOrCreate(
                        [
                            'clinic_id' => $clinicId,
                            'patient_id' => $patientId,
                            'bite_id' => $biteId,
                            'medication_given' => $medLabel,
                            'status' => 'cancelled',
                            'scheduled_date' => $visitDate,
                        ],
                        [
                            'vaccine_brand' => $latestConsultationForVisit?->prescribed_vaccine_type,
                            'treatment_date' => null,
                            'administered_by' => $userId,
                            'administered_at' => null,
                            'outcome' => 'not_administered',
                            'remarks' => $notAdminReason,
                        ]
                    );
                }
            }

            // ── Per-dose processing loop ─────────────────────────────────────────
            $savedDoseNumbers = [];
            $newlyAdministeredDoseNumbers = [];
            $newlyAdministeredDoseDates = [];

            foreach ($doses as $doseData) {
                if (empty($doseData['vaccine_type']) && empty($doseData['date'])) {
                    continue;
                }

                $doseNumber          = self::PERIOD_MAPPING[$doseData['period']] ?? 0;
                $selectedVaccineType = trim((string) ($doseData['vaccine_type'] ?? ''));
                $inventoryUnitsUsed  = (int) ($doseData['inventory_units_used'] ?? 0);

                if ($selectedVaccineType === '') {
                    throw ValidationException::withMessages([
                        'doses' => "Select a vaccine type for {$doseData['period']} before saving.",
                    ]);
                }

                // Prerequisite sequence validation
                if (isset(self::PREREQUISITE_MAP[$doseNumber])) {
                    $prereqDoseNumber = self::PREREQUISITE_MAP[$doseNumber];
                    $prereqLabel      = self::DOSE_NUMBER_TO_LABEL[$prereqDoseNumber] ?? "Dose {$prereqDoseNumber}";
                    $currentLabel     = self::DOSE_NUMBER_TO_LABEL[$doseNumber] ?? "Dose {$doseNumber}";

                    $prereqCompleted = TreatmentRecord::where('clinic_id', $clinicId)
                        ->where('patient_id', $patientId)->where('bite_id', $biteId)
                        ->where('dose_number', $prereqDoseNumber)->where('status', 'completed')
                        ->whereNotNull('treatment_date')->exists();

                    if (!$prereqCompleted) {
                        $prereqCompleted = collect($doses)->contains(fn($d) =>
                            isset(self::PERIOD_MAPPING[$d['period']]) &&
                            self::PERIOD_MAPPING[$d['period']] === $prereqDoseNumber &&
                            !empty($d['vaccine_type']) && !empty($d['date'])
                        );
                    }

                    if (!$prereqCompleted) {
                        throw ValidationException::withMessages([
                            'doses' => "Prerequisite dose [{$prereqLabel}] missing. {$currentLabel} cannot be recorded until {$prereqLabel} has been administered.",
                        ]);
                    }
                }

                if ($inventoryUnitsUsed < 0) {
                    throw ValidationException::withMessages([
                        'doses' => "Enter valid stock units (0 for shared open vial, or 1+ for new vial) for {$doseData['period']}.",
                    ]);
                }

                $existing = TreatmentRecord::where('clinic_id', $clinicId)
                    ->where('patient_id', $patientId)->where('bite_id', $biteId)
                    ->where('dose_number', $doseNumber)
                    ->where(fn($q) => $q->whereNotNull('treatment_date')
                        ->orWhereNotNull('administered_at')
                        ->orWhereNull('scheduled_by'))
                    ->whereNull('voided_at')
                    ->latest('treatment_id')->lockForUpdate()->first();

                if (!$existing) {
                    $existing = TreatmentRecord::where('clinic_id', $clinicId)
                        ->where('patient_id', $patientId)->where('bite_id', $biteId)
                        ->where('dose_number', $doseNumber)
                        ->where('status', 'scheduled')
                        ->whereNull('treatment_date')
                        ->whereNull('voided_at')
                        ->latest('treatment_id')->lockForUpdate()->first();
                }

                $isExternal       = !empty($doseData['is_external']);
                $externalFacility = trim((string) ($doseData['external_facility_name'] ?? ''));
                $remarks          = $isExternal
                    ? trim($externalFacility ? "External facility: {$externalFacility}" : 'External facility')
                    : ($inventoryUnitsUsed === 0 ? 'Shared Open Vial' : null);

                $treatmentData = [
                    'clinic_id'              => $clinicId,
                    'patient_id'             => $patientId,
                    'bite_id'                => $biteId,
                    'dose_number'            => $doseNumber,
                    'treatment_date'         => $doseData['date'],
                    'scheduled_date'         => $doseData['date'],
                    'route'                  => $doseData['route'] ?? null,
                    'signature'              => $isExternal ? null : $signaturePath,
                    'signed_at'              => (!$isExternal && $signaturePath) ? now() : null,
                    'administered_by'        => $userId,
                    'administered_at'        => now(),
                    'status'                 => 'completed',
                    'is_external'            => $isExternal,
                    'external_facility_name' => $isExternal ? $externalFacility : null,
                    'vaccine_brand'          => $selectedVaccineType,
                    'vaccine_generic'        => $selectedVaccineType,
                    'inventory_units_used'   => $isExternal ? 0 : $inventoryUnitsUsed,
                    'remarks'                => $remarks,
                ];

                // Idempotency: already completed administrations must not be overwritten
                if ($existing && ($existing->status === 'completed' || !empty($existing->treatment_date))) {
                    $savedDoseNumbers[] = $doseNumber;
                    continue;
                } elseif ($existing && $existing->inventory_id) {
                    $selectedVaccineType = $existing->vaccine_brand ?: $existing->vaccine_generic ?: $selectedVaccineType;
                    $inventoryUnitsUsed  = (int) ($existing->inventory_units_used ?? $inventoryUnitsUsed);
                }

                // Clinical schedule & same-day duplicate dose guards for newly administered clinic doses
                if (!$isExternal && !empty($doseData['date'])) {
                    $doseDate = Carbon::parse($doseData['date'])->toDateString();
                    $currentDoseLabel = self::DOSE_NUMBER_TO_LABEL[$doseNumber] ?? "Dose {$doseNumber}";

                    // 1. Prevent administering more than one rabies vaccine dose on the same day for the same episode
                    $sameDayRecord = TreatmentRecord::where('clinic_id', $clinicId)
                        ->where('patient_id', $patientId)
                        ->where('bite_id', $biteId)
                        ->whereNotNull('dose_number')
                        ->where('dose_number', '!=', $doseNumber)
                        ->where('status', 'completed')
                        ->whereNull('voided_at')
                        ->whereDate('treatment_date', $doseDate)
                        ->first();

                    $sameDayInRequest = in_array($doseDate, $newlyAdministeredDoseDates, true);

                    if ($sameDayRecord || $sameDayInRequest) {
                        $prevLabel = $sameDayRecord
                            ? (self::DOSE_NUMBER_TO_LABEL[$sameDayRecord->dose_number] ?? "Dose {$sameDayRecord->dose_number}")
                            : 'another dose';
                        throw ValidationException::withMessages([
                            'doses' => "{$currentDoseLabel} cannot be administered on the same date ({$doseDate}) as {$prevLabel}.",
                        ]);
                    }

                    // 2. Prevent administering follow-up doses before their minimum clinical interval / scheduled date
                    if ($doseNumber > 0) {
                        $intervalFromDose = match ($doseNumber) {
                            3, 7, 28 => [0, $doseNumber],
                            365      => [90, 3],
                            default  => null,
                        };
                        $checkedAnchorInterval = false;
                        if ($intervalFromDose !== null) {
                            [$anchorDoseNumber, $minDays] = $intervalFromDose;
                            $anchorDate = TreatmentRecord::where('clinic_id', $clinicId)
                                ->where('patient_id', $patientId)
                                ->where('bite_id', $biteId)
                                ->where('dose_number', $anchorDoseNumber)
                                ->where('status', 'completed')
                                ->whereNull('voided_at')
                                ->whereNotNull('treatment_date')
                                ->orderBy('treatment_date')
                                ->value('treatment_date');

                            if ($anchorDate) {
                                $checkedAnchorInterval = true;
                                $minEligibleDate = Carbon::parse($anchorDate)->addDays($minDays)->toDateString();
                                if ($doseDate < $minEligibleDate) {
                                    $minFormatted = Carbon::parse($minEligibleDate)->format('M j, Y');
                                    throw ValidationException::withMessages([
                                        'doses' => "{$currentDoseLabel} cannot be administered before {$minFormatted} (minimum schedule interval).",
                                    ]);
                                }
                            }
                        }

                        // For doses without an anchor interval (e.g. Booster 1) or missing anchor date, enforce scheduled_date
                        if (!$checkedAnchorInterval) {
                            $scheduledAppt = Appointment::where('clinic_id', $clinicId)
                                ->where('patient_id', $patientId)
                                ->where('bite_id', $biteId)
                                ->where('dose_number', $doseNumber)
                                ->whereIn('status', ['scheduled', 'confirmed', 'missed'])
                                ->whereNotNull('scheduled_date')
                                ->orderBy('scheduled_date')
                                ->first();

                            if ($scheduledAppt && $scheduledAppt->scheduled_date) {
                                $scheduledDate = Carbon::parse($scheduledAppt->scheduled_date)->toDateString();
                                if ($doseDate < $scheduledDate) {
                                    $scheduledFormatted = Carbon::parse($scheduledDate)->format('M j, Y');
                                    throw ValidationException::withMessages([
                                        'doses' => "{$currentDoseLabel} is scheduled for {$scheduledFormatted} and cannot be administered before its scheduled date.",
                                    ]);
                                }
                            }
                        }
                    }

                    $newlyAdministeredDoseDates[] = $doseDate;
                }

                $record = $existing ? tap($existing, fn($r) => $r->update($treatmentData)) : TreatmentRecord::create($treatmentData);

                if ($record->signed_at) {
                    \App\Models\AuditLog::log('signature.applied', 'TreatmentRecord', $record->treatment_id, [
                        'metadata'    => ['signature_path' => $record->signature, 'signed_at' => $record->signed_at->toIso8601String()],
                        'description' => 'Staff confirmed ownership and applied their electronic signature.',
                    ]);
                }
                $savedDoseNumbers[] = $doseNumber;
                $newlyAdministeredDoseNumbers[] = $doseNumber;

                if (!$record->inventory_id && !$isExternal) {
                    $usage = $this->inventoryUsageService->administerDoseAutomated(
                        $clinicId, $userId, (int) $record->treatment_id, $selectedVaccineType
                    );
                    $batch    = $usage['batch'];
                    $vialCode = $usage['vial_code'] ?? null;
                    $vialTag  = $vialCode ? "Vial {$vialCode} · " : '';
                    $record->update([
                        'inventory_id'         => $batch->inventory_id,
                        'vial_id'              => $usage['vial_id'] ?? null,
                        'vial_portion_number'  => $usage['dose_index'] ?? 1,
                        'batch_no'             => $batch->batch_number,
                        'expiration_date'      => $batch->expiration_date,
                        'inventory_units_used' => $usage['units_deducted'],
                        'administration_notes' => $usage['is_shared']
                            ? "{$vialTag}Shared open vial (Dose {$usage['dose_index']} of {$usage['total_doses']}) from batch {$batch->batch_number}"
                            : "{$vialTag}New vial opened (Dose {$usage['dose_index']} of {$usage['total_doses']}) from FIFO batch {$batch->batch_number}",
                        'remarks' => trim(($remarks ?: '') . " | {$vialTag}Dose {$usage['dose_index']} of {$usage['total_doses']}" . ($usage['is_shared'] ? ' (Shared Open Vial)' : ' (New Vial)')),
                    ]);
                }
            }

            // ── Tagoloan Treatment Card upsert ───────────────────────────────────
            $modeOfExposure  = $treatmentIncident->exposure_mode;
            $bodyPartExposed = $treatmentIncident->body_part_exposed ?: $treatmentIncident->site_number;
            $exposureCategory = $treatmentIncident->exposure_category;

            $card     = TagoloanTreatmentCard::where('clinic_id', $clinicId)->where('patient_id', $patientId)
                ->when($biteId, fn($q) => $q->where('bite_id', $biteId))->latest()->first();
            $cardData = [
                'clinic_id'          => $clinicId,
                'patient_id'         => $patientId,
                'bite_id'            => $biteId,
                'card_date'          => $validated['date_treatment_started'] ?? $validated['date_of_exposure'] ?? now()->toDateString(),
                'registry_no'        => $validated['registry_no'] ?? null,
                'hospital_no'        => $validated['hospital_no'] ?? null,
                'referred_by'        => $validated['referred_by'] ?? null,
                ...($exposureCategory !== null ? ['exposure_category' => $exposureCategory] : []),
                'mode_of_exposure'   => $modeOfExposure,
                'body_part_exposed'  => $bodyPartExposed,
                'animal_type'        => $treatmentIncident->animal_type ?? TagoloanTreatmentCard::where('bite_id', $treatmentIncident->bite_id)->value('animal_type') ?? 'unknown',
                'animal_type_others' => $treatmentIncident->animal_type_others ?? (!$treatmentIncident->animal_type ? TagoloanTreatmentCard::where('bite_id', $treatmentIncident->bite_id)->value('animal_type_others') : null),
                'past_bite_history'  => ($validated['past_history_bite'] ?? null) === 'yes',
                'past_bite_dates'    => $validated['past_bite_dates'] ?? null,
                'past_pep_completed' => in_array($validated['pep_completed'] ?? null, ['yes', 'completed', true, '1', 1], true),
                'icd10_code'         => $validated['icd_code'] ?? null,
                'created_by'         => $userId,
            ];

            $card ? $card->update(array_filter($cardData, fn($v) => !is_null($v)))
                  : ($card = TagoloanTreatmentCard::create($cardData));

            if ($treatmentIncident->intake && isset($validated['pep_completed'])) {
                $normalizedPriorPep = match ($validated['pep_completed']) {
                    'yes', 'completed' => 'completed',
                    'incomplete'       => 'incomplete',
                    'no', 'none'       => 'none',
                    'unsure'           => 'unsure',
                    default            => null,
                };
                if ($normalizedPriorPep) {
                    $treatmentIncident->intake->update(['prior_pep_status' => $normalizedPriorPep]);
                }
            }

            app(\App\Services\ProphylaxisService::class)->administer(
                $treatmentIncident->fresh(), $planType,
                $validated['prophylaxis_administrations'] ?? [], $userId
            );

            // ── Auto-verify eligible pending mobile linkage after clinic dose administration ──
            if (!empty($savedDoseNumbers)) {
                $this->autoVerifyEligiblePendingAccount($clinicId, $patientId, $biteId, $userId);
            }

            // ── Follow-up appointments ───────────────────────────────────────────
            $this->createFollowUpAppointments(
                $clinicId, $patientId, $biteId, $userId, $doses, $validated, $newlyAdministeredDoseNumbers
            );

            // ── BiteIncident card sync ───────────────────────────────────────────
            if ($card) {
                $card->update(['bite_id' => $treatmentIncident->bite_id]);
            }

            // ── Auto-complete today's queue ──────────────────────────────────────
            $todayQueue = null;
            $prophylaxisItems = collect($validated['prophylaxis_administrations'] ?? []);
            $hasConfirmedProphylaxis = $prophylaxisItems->contains(fn ($item) => ($item['status'] ?? 'administered') === 'administered');
            $hasNotAdministeredProphylaxis = $prophylaxisItems->contains(fn ($item) => ($item['status'] ?? 'administered') === 'not_administered');
            $hasProphylaxisAdministered = $hasConfirmedProphylaxis;
            $hasAnyVisitActivity = !empty($savedDoseNumbers) || $hasConfirmedProphylaxis || $hasNotAdministeredProphylaxis || $isNotAdministeredVisit;

            if ($hasAnyVisitActivity) {
                if (!empty($validated['queue_id'] ?? null)) {
                    $todayQueue = Queue::where('clinic_id', $clinicId)
                        ->where('queue_id', $validated['queue_id'])
                        ->whereNull('deleted_at')->first();
                }
                if (!$todayQueue) {
                    $todayQueue = Queue::where('clinic_id', $clinicId)
                        ->where('patient_id', $patientId)->where('bite_id', $biteId)
                        ->where('queue_date', Carbon::today()->toDateString())
                        ->whereIn('status', ['waiting','called','in_consultation','serving','second_chance','final_recall'])
                        ->whereNull('deleted_at')->latest('queue_id')->first();
                }

                if ($todayQueue) {
                    $completionNotes = !empty($savedDoseNumbers)
                        ? 'Vaccination administered (Form 3 completed by Nurse) — Visit Completed.'
                        : ($hasConfirmedProphylaxis
                            ? 'Prescribed prophylaxis administered (Form 3 completed by Nurse) — Visit Completed.'
                            : 'Visit recorded as Not Administered (no injection given) — Pending Reassessment.');
                    QueueHistory::create([
                        'queue_id'     => $todayQueue->queue_id,
                        'clinic_id'    => $todayQueue->clinic_id,
                        'patient_id'   => $todayQueue->patient_id,
                        'action'       => 'completed',
                        'from_status'  => $todayQueue->status,
                        'to_status'    => 'completed',
                        'call_count'   => $todayQueue->call_count ?? 0,
                        'performed_by' => $userId,
                        'notes'        => $completionNotes,
                        'occurred_at'  => now(),
                    ]);
                    $todayQueue->update([
                        'status'             => 'completed',
                        'completed_at'       => now(),
                        'consultation_notes' => $todayQueue->consultation_notes
                            ? $todayQueue->consultation_notes . ' | ' . $completionNotes
                            : $completionNotes,
                        'recall_stage' => null,
                    ]);
                    Cache::forget("web:queue:clinic:{$clinicId}:date:{$todayQueue->queue_date->toDateString()}");
                    QueueTicketUpdated::dispatch(QueueTicketUpdated::fromModel($todayQueue->fresh(), 'completed'));
                }
            }

            if (!empty($savedDoseNumbers) || $hasConfirmedProphylaxis || $hasNotAdministeredProphylaxis) {
                // Mark related appointments completed
                if (!empty($savedDoseNumbers) || $hasConfirmedProphylaxis) {
                    Appointment::where('clinic_id', $clinicId)->where('patient_id', $patientId)->where('bite_id', $biteId)
                        ->whereIn('status', ['scheduled', 'confirmed', 'missed'])
                        ->where(function ($q) use ($savedDoseNumbers) {
                            $q->whereIn('dose_number', $savedDoseNumbers)
                              ->orWhere(function ($sub) use ($savedDoseNumbers) {
                                  $hasBoosterDose = !empty(array_intersect([90, 365, 100, 101], $savedDoseNumbers));
                                  if ($hasBoosterDose) {
                                      $sub->whereDate('scheduled_date', '<=', Carbon::today())
                                          ->where(fn($t) => $t->where('appointment_type', 'booster')->orWhere('notes', 'like', '%booster%'));
                                  } else {
                                      $sub->whereRaw('0 = 1');
                                  }
                              })
                              ->orWhereNull('dose_number');
                        })->update(['status' => 'completed']);
                }

                // Reset incorrectly completed future dose rows
                TreatmentRecord::where('clinic_id', $clinicId)->where('patient_id', $patientId)->where('bite_id', $biteId)
                    ->where('status', 'completed')->whereNotNull('dose_number')
                    ->whereNull('administered_at')->whereNull('treatment_date')
                    ->update(['status' => 'scheduled']);

                TreatmentRecord::where('clinic_id', $clinicId)->where('patient_id', $patientId)->where('bite_id', $biteId)
                    ->where('status', 'completed')->whereNotNull('dose_number')
                    ->whereNotIn('dose_number', $savedDoseNumbers)
                    ->where('scheduled_date', '>', Carbon::today()->toDateString())
                    ->update(['status' => 'scheduled', 'treatment_date' => null, 'administered_at' => null]);

                // Auto-complete appointments for administered doses
                if (!empty($savedDoseNumbers)) {
                    Appointment::where('clinic_id', $clinicId)->where('patient_id', $patientId)->where('bite_id', $biteId)
                        ->whereIn('status', ['scheduled', 'confirmed', 'in_progress'])
                        ->where(function ($q) use ($savedDoseNumbers) {
                            $q->whereIn('dose_number', $savedDoseNumbers);
                            if (in_array(0, $savedDoseNumbers)) {
                                $q->orWhereNull('dose_number')->orWhere('appointment_type', 'consultation');
                            }
                        })->update(['status' => 'completed']);
                }

                // BiteIncident completion
                $incident = BiteIncident::find($biteId);
                $finalPlanType = $incident
                    ? TreatmentPlan::where('clinic_id', $clinicId)->where('bite_id', $incident->bite_id)->value('plan_type')
                    : null;
                if ($incident && $incident->status !== 'completed') {
                    $isTwoDoseBooster = $finalPlanType === 'two_dose_booster'
                        || ($finalPlanType === null && $incident->isReExposure());
                    $isFullPep = $finalPlanType === 'full_pep'
                        || ($finalPlanType === null && !$incident->isReExposure());

                    if ($finalPlanType === 'no_vaccine' && ($hasConfirmedProphylaxis || $hasNotAdministeredProphylaxis)) {
                        $incident->update(['status' => 'completed']);
                        TreatmentPlan::where('clinic_id', $clinicId)->where('bite_id', $incident->bite_id)->update(['status' => 'completed']);
                    } elseif ($finalPlanType === 'single_booster' && in_array(0, $savedDoseNumbers, true)) {
                        $incident->update(['status' => 'completed']);
                    } elseif ($isTwoDoseBooster && in_array(3, $savedDoseNumbers, true)) {
                        $incident->update(['status' => 'completed']);
                    } elseif ($isFullPep && in_array(7, $savedDoseNumbers, true)) {
                        $incident->update(['status' => 'completed']);
                    }
                }

                // Mark checked-in consultation appointment as completed only when the entire series/episode is completed
                if ($incident && $incident->status === 'completed') {
                    Appointment::where('clinic_id', $clinicId)
                        ->where('patient_id', $patientId)
                        ->where('bite_id', $biteId)
                        ->where('appointment_type', 'consultation')
                        ->whereIn('status', ['scheduled', 'confirmed', 'in_progress', 'checked_in'])
                        ->update(['status' => 'completed']);
                }

                // Queue one vaccination-series-completed email when a vaccine regimen finishes
                if ($incident && $incident->status === 'completed' && $finalPlanType !== 'no_vaccine' && !empty($savedDoseNumbers)) {
                    $this->queueVaccinationCompletedEmail(
                        $clinicId,
                        $patientId,
                        $incident,
                        $newlyAdministeredDoseNumbers
                    );
                }
            }

            Cache::forget("web:bite-cases:map-data:clinic:{$clinicId}");

            // Persist in-app digital card notification & dispatch FCM push to linked patient accounts
            $patientObj = Patient::with(['accounts' => fn ($q) => $q->where('is_active', true)])->find($patientId);
            if ($patientObj && $patientObj->accounts->isNotEmpty()) {
                $fcmService = app(\App\Services\Messaging\FcmService::class);
                $mobileNotificationService = app(\App\Services\Mobile\MobileNotificationService::class);
                $cardMessage = "{$patientObj->name}'s digital vaccination card has been updated.";

                foreach ($patientObj->accounts as $acc) {
                    $accId = (int) ($acc->patient_account_id ?? $acc->id);

                    Notification::create([
                        'patient_id'         => $patientId,
                        'patient_account_id' => $accId,
                        'appointment_id'     => null,
                        'type'               => 'digital_card_updated',
                        'message'            => $cardMessage,
                        'status'             => 'pending',
                        'send_time'          => now(),
                    ]);
                    $mobileNotificationService->invalidateNotificationCache($accId);

                    if (!$fcmService->isAccountAllowed($accId)) {
                        Log::info("Digital vaccination card FCM skipped: Patient account #{$accId} is not in the automatic FCM allowlist.");
                    } elseif ($acc->pivot?->status !== 'verified') {
                        Log::info("Digital vaccination card FCM skipped: Patient account #{$accId} linkage is not verified.");
                    } elseif (!$acc->allowsNotificationCategory('digital_card')) {
                        Log::info("Digital vaccination card FCM skipped: Category 'digital_card' is disabled for patient account #{$accId}.");
                    } else {
                        $snapshot = \App\Services\Messaging\FcmNotificationPolicy::snapshot($accId, [
                            'category'   => 'digital_card',
                            'patient_id' => $patientId,
                        ]);
                        if (!$snapshot) {
                            Log::info("Digital vaccination card FCM skipped: Policy check failed for patient account #{$accId}.");
                            continue;
                        }
                        SendFcmPushNotification::dispatch(
                            patientAccountId: $accId,
                            title: 'Vaccination Card Updated',
                            body: 'Your digital vaccination card has been updated. Open the app to view your record.',
                            data: [
                                'category'   => 'digital_card',
                                'route'      => '/menu',
                                'patient_id' => (string) $patientId,
                            ],
                            idempotencyKey: hash('sha256', 'digital_card|'.$accId.'|'.$patientId.'|'.$snapshot)
                        );
                    }
                }
            }

            DB::commit();

            return response()->json([
                'message'       => 'Vaccination records saved successfully',
                'records_count' => count($doses),
                'queue'         => $todayQueue?->fresh(),
            ], 201);

        } catch (ValidationException $e) {
            DB::rollBack();
            return response()->json([
                'message' => $e->validator->errors()->first(),
                'errors'  => $e->errors(),
            ], 422);
        } catch (\Exception $e) {
            DB::rollBack();
            Log::error('Store vaccination records error: ' . $e->getMessage());
            return response()->json([
                'message' => 'Failed to save vaccination records',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    // ── Follow-up appointment creation (extracted private helper) ────────────

    /**
     * Auto-create follow-up appointments (Day 3, 7) after Day 0 is recorded.
     * Exact logic from VaccinationRecordController::createFollowUpAppointments().
     */
    public function createFollowUpAppointments(
        int   $clinicId,
        int   $patientId,
        int   $biteId,
        int   $userId,
        array $doses,
        array $validated,
        array $newlyAdministeredDoseNumbers = [],
    ): void {
        $hasDay0 = false;
        $day0Date = null;
        $isAdministeringDay0Now = false;

        foreach ($doses as $dose) {
            if (!empty($dose['date']) && !empty($dose['vaccine_type']) && in_array($dose['period'], ['Day 0', 'day_0'], true)) {
                $hasDay0  = true;
                $day0Date = Carbon::parse($dose['date']);
                $isAdministeringDay0Now = true;
                break;
            }
        }

        if (!$hasDay0) {
            $pastDay0 = TreatmentRecord::where('clinic_id', $clinicId)
                ->where('patient_id', $patientId)->where('bite_id', $biteId)
                ->where('dose_number', 0)->where('status', 'completed')->whereNotNull('treatment_date')
                ->latest('treatment_date')->first();
            if ($pastDay0) {
                $day0Date = Carbon::parse($pastDay0->treatment_date);
                $hasDay0  = true;
            } else {
                return;
            }
        }

        $clinic         = Clinic::find($clinicId);
        $treatmentPlan  = TreatmentPlan::where('clinic_id', $clinicId)->where('bite_id', $biteId)->first();

        // Single booster → cancel any existing follow-up appointments for the episode
        if ($treatmentPlan?->plan_type === 'single_booster') {
            Appointment::where('clinic_id', $clinicId)->where('patient_id', $patientId)->where('bite_id', $biteId)
                ->where('dose_number', '>', 0)->whereIn('status', ['scheduled', 'confirmed', 'missed'])
                ->update(['status' => 'cancelled', 'notes' => 'Cancelled: Doctor ordered a single-booster plan.']);
            return;
        }

        $isReExposure = false;
        if (!empty($biteId)) {
            $incident     = BiteIncident::find($biteId);
            $isReExposure = $incident && $incident->isReExposure();
        }
        if ($treatmentPlan?->plan_type === 'full_pep') {
            $isReExposure = false;
        }

        if ($isReExposure) {
            $schedule      = [['period' => 'Day 3', 'days_after' => 3, 'dose_number' => 3]];
            $doseIntervals = [3 => 3];
            Appointment::where('clinic_id', $clinicId)->where('patient_id', $patientId)->where('bite_id', $biteId)
                ->whereIn('dose_number', [7, 28, 90, 365])->where('status', 'scheduled')
                ->update(['status' => 'cancelled', 'notes' => 'Cancelled: Re-exposure 2-Dose Booster protocol completed']);
        } else {
            $schedule      = [
                ['period' => 'Day 3', 'days_after' => 3, 'dose_number' => 3],
                ['period' => 'Day 7', 'days_after' => 7, 'dose_number' => 7],
            ];
            $doseIntervals = [3 => 3, 7 => 4];
        }

        $previousResolvedDate = $day0Date->copy();
        $createdFollowUps     = [];
        $activeFollowUps      = [];

        // Propagate the mobile booking/intake account onto auto-created follow-up appointments
        // so PatientEmailResolver consistently prioritizes the booking account (e.g. parent booking for dependent).
        $episodeAccountId = $this->resolveEpisodeAccountId($clinicId, $patientId, $biteId);

        foreach ($schedule as $followUp) {
            $doseNum          = $followUp['dose_number'];
            $daysAfterDay0    = $followUp['days_after'];
            $intervalFromPrev = $doseIntervals[$doseNum] ?? 3;

            $alreadyGiven      = false;
            $formSpecifiedDate = null;

            foreach ($doses as $dose) {
                if ($dose['period'] === $followUp['period']) {
                    if (!empty($dose['date']) && !empty($dose['vaccine_type'])) {
                        $alreadyGiven         = true;
                        $previousResolvedDate = Carbon::parse($dose['date']);
                    } elseif (!empty($dose['date'])) {
                        $formSpecifiedDate = Carbon::parse($dose['date']);
                    }
                    break;
                }
            }

            if (!$alreadyGiven) {
                $completedDose = TreatmentRecord::where('clinic_id', $clinicId)
                    ->where('patient_id', $patientId)->where('bite_id', $biteId)
                    ->where('dose_number', $doseNum)->where('status', 'completed')->whereNotNull('treatment_date')->first();
                if ($completedDose) {
                    $alreadyGiven         = true;
                    $previousResolvedDate = Carbon::parse($completedDose->treatment_date);
                }
            }
            if ($alreadyGiven) continue;

            $standardDay0Ideal  = $day0Date->copy()->addDays($daysAfterDay0);
            $minIntervalIdeal   = $previousResolvedDate->copy()->addDays($intervalFromPrev);
            $calculatedIdeal    = $minIntervalIdeal->greaterThan($standardDay0Ideal) ? $minIntervalIdeal : $standardDay0Ideal;
            $idealDate          = ($formSpecifiedDate && !$isAdministeringDay0Now && $formSpecifiedDate->gte($standardDay0Ideal))
                ? $formSpecifiedDate
                : $calculatedIdeal;
            $resolution         = $this->scheduleService->resolveScheduleDate($clinicId, $idealDate, $doseNum);
            $resolvedDate       = $resolution['scheduled_date'];
            $previousResolvedDate = $resolvedDate->copy();

            $noteText = $resolution['drift_days'] !== 0
                ? "Auto-scheduled: {$followUp['period']} dose ({$resolution['adjustment_reason']})"
                : "Auto-scheduled: {$followUp['period']} dose";

            $existing = Appointment::where('clinic_id', $clinicId)->where('patient_id', $patientId)
                ->where('bite_id', $biteId)->where('dose_number', $doseNum)
                ->where('status', '!=', 'cancelled')->latest('appointment_id')->first();

            if ($existing) {
                $existingUpdates = [
                    'appointment_date'           => $resolvedDate->toDateString(),
                    'scheduled_date'             => $resolvedDate->toDateString(),
                    'ideal_date'                 => $idealDate->toDateString(),
                    'schedule_drift_days'        => $resolution['drift_days'],
                    'schedule_adjustment_reason' => $resolution['adjustment_reason'],
                    'notes'                      => $noteText,
                ];
                if ($existing->booked_by_account_id === null && $episodeAccountId !== null) {
                    $existingUpdates['booked_by_account_id'] = $episodeAccountId;
                }
                $existing->update($existingUpdates);

                if (in_array($existing->status, ['scheduled', 'confirmed'], true)) {
                    $activeFollowUps[] = [
                        'appointment'       => $existing->fresh(),
                        'period'            => $followUp['period'],
                        'resolved_date'     => $resolvedDate,
                        'drift_days'        => $resolution['drift_days'],
                        'adjustment_reason' => $resolution['adjustment_reason'],
                    ];
                }
                continue;
            }

            $appt = \App\Services\Messaging\AppointmentEmailEvents::withoutCreatedObserver(fn () => Appointment::create([
                'clinic_id'                  => $clinicId,
                'patient_id'                 => $patientId,
                'bite_id'                    => $biteId,
                'booked_by_account_id'       => $episodeAccountId,
                'appointment_date'           => $resolvedDate->toDateString(),
                'scheduled_date'             => $resolvedDate->toDateString(),
                'ideal_date'                 => $idealDate->toDateString(),
                'schedule_drift_days'        => $resolution['drift_days'],
                'schedule_adjustment_reason' => $resolution['adjustment_reason'],
                'appointment_time'           => $clinic->opening_time ?? '08:00:00',
                'appointment_type'           => 'follow_up_vaccination',
                'dose_number'                => $followUp['dose_number'],
                'status'                     => 'scheduled',
                'notes'                      => $noteText,
                'created_by'                 => $userId,
            ]));

            app(\App\Services\NotificationService::class)->notifyAppointmentEvent($appt, 'scheduled', request()->user());

            $followUpItem = [
                'appointment'       => $appt,
                'period'            => $followUp['period'],
                'resolved_date'     => $resolvedDate,
                'drift_days'        => $resolution['drift_days'],
                'adjustment_reason' => $resolution['adjustment_reason'],
            ];
            $createdFollowUps[] = $followUpItem;
            $activeFollowUps[]  = $followUpItem;
        }

        $sortedNewDoses = array_values(array_unique(array_map('intval', $newlyAdministeredDoseNumbers)));
        sort($sortedNewDoses);
        $administeredDoseLabels = array_map(
            fn (int $doseNum) => self::DOSE_NUMBER_TO_LABEL[$doseNum] ?? "Day {$doseNum}",
            $sortedNewDoses
        );

        if ($createdFollowUps === []) {
            if ($activeFollowUps === []) {
                return;
            }

            $this->autoVerifyEligiblePendingAccount($clinicId, $patientId, $biteId, $userId);
            $patient = Patient::with(['accounts' => fn ($q) => $q->where('is_active', true)])->find($patientId);
            $activeAppointmentIds = array_map(fn ($item) => (int) $item['appointment']->appointment_id, $activeFollowUps);
            $activeStatuses = ['queued', 'processing', 'accepted', 'delivered', 'sent', 'unknown'];

            $dedupeKey = $sortedNewDoses !== []
                ? 'dose_followup:'.$biteId.':'.implode(',', $sortedNewDoses).':'.implode(',', $activeAppointmentIds)
                : null;

            if ($dedupeKey !== null) {
                $alreadyQueuedOrSent = \App\Models\OutboundMessage::where('clinic_id', $clinicId)
                    ->where('patient_id', $patientId)
                    ->where('channel', 'email')
                    ->where('purpose', 'appointment_update')
                    ->whereIn('status', $activeStatuses)
                    ->get(['id', 'context'])
                    ->contains(fn ($m) => ($m->context['dedupe_key'] ?? null) === $dedupeKey);
            } else {
                $alreadyQueuedOrSent = \App\Models\OutboundMessage::where('clinic_id', $clinicId)
                    ->where('patient_id', $patientId)
                    ->where('channel', 'email')
                    ->where('purpose', 'appointment_update')
                    ->whereIn('appointment_id', $activeAppointmentIds)
                    ->whereIn('status', $activeStatuses)
                    ->exists();
            }

            if ($alreadyQueuedOrSent) {
                Log::info('Follow-up schedule email skipped: already queued or sent for active follow-up appointments.', [
                    'patient_id' => $patientId,
                    'bite_id' => $biteId,
                    'appointment_ids' => $activeAppointmentIds,
                ]);
                return;
            }

            try {
                app(\App\Services\Messaging\AppointmentEmailEvents::class)
                    ->recordFollowUpSchedule($patient, $clinic, $activeFollowUps, $administeredDoseLabels, $dedupeKey);
            } catch (\Throwable $e) {
                Log::error('Follow-up schedule email could not be queued.', [
                    'exception' => get_class($e),
                    'code' => $e->getCode(),
                    'file' => basename($e->getFile()),
                    'line' => $e->getLine(),
                    'patient_id' => $patientId,
                    'bite_id' => $biteId,
                ]);
            }

            return;
        }

        $this->autoVerifyEligiblePendingAccount($clinicId, $patientId, $biteId, $userId);

        $firstAccId = null;
        $patient = Patient::with(['accounts' => fn ($q) => $q->where('is_active', true)])->find($patientId);
        $primaryAppt = $createdFollowUps[0]['appointment'];
        $appointmentIds = array_map(fn ($item) => $item['appointment']->appointment_id, $createdFollowUps);
        $createdDedupeKey = $sortedNewDoses !== []
            ? 'dose_followup:'.$biteId.':'.implode(',', $sortedNewDoses).':'.implode(',', array_map('intval', $appointmentIds))
            : null;

        try {
            app(\App\Services\Messaging\AppointmentEmailEvents::class)
                ->recordFollowUpSchedule($patient, $clinic, $createdFollowUps, $administeredDoseLabels, $createdDedupeKey);
        } catch (\Throwable $e) {
            Log::error('Follow-up schedule email could not be queued.', [
                'exception' => get_class($e),
                'code' => $e->getCode(),
                'file' => basename($e->getFile()),
                'line' => $e->getLine(),
                'patient_id' => $patientId,
                'bite_id' => $biteId,
            ]);
        }

        if ($patient && $patient->accounts->isNotEmpty()) {
            $verifiedAccounts = $patient->accounts->filter(fn ($a) => $a->pivot?->status === 'verified');
            $primaryAcc = $verifiedAccounts->first(fn ($a) => $a->pivot?->is_primary)
                ?? $verifiedAccounts->first()
                ?? $patient->accounts->first();
            $firstAccId = $primaryAcc ? (int) ($primaryAcc->patient_account_id ?? $primaryAcc->id) : null;

            $fcmService = app(\App\Services\Messaging\FcmService::class);
            $mobileNotificationService = app(\App\Services\Mobile\MobileNotificationService::class);
            $msg = $this->buildFollowUpScheduleNotificationMessage($patient->name, $createdFollowUps);
            $batchKey = implode(',', $appointmentIds);

            foreach ($patient->accounts as $account) {
                $accId = (int) ($account->patient_account_id ?? $account->id);

                Notification::create([
                    'patient_id'         => $patientId,
                    'patient_account_id' => $accId,
                    'appointment_id'     => $primaryAppt->appointment_id,
                    'type'               => 'vaccination_reminder',
                    'message'            => $msg,
                    'status'             => 'pending',
                    'send_time'          => now(),
                ]);
                $mobileNotificationService->invalidateNotificationCache($accId);

                if (!$fcmService->isAccountAllowed($accId)) {
                    Log::info("Follow-up appointment FCM skipped: Patient account #{$accId} is not in the automatic FCM allowlist.");
                } elseif ($account->pivot?->status !== 'verified') {
                    Log::info("Follow-up appointment FCM skipped: Patient account #{$accId} linkage is not verified (status: " . ($account->pivot?->status ?? 'none') . ').');
                } elseif (!$account->allowsNotificationCategory('vaccination_schedule')) {
                    Log::info("Follow-up appointment FCM skipped: Category 'vaccination_schedule' is disabled for patient account #{$accId}.");
                } elseif (!\App\Services\Messaging\FcmNotificationPolicy::snapshot($accId, [
                    'category'       => 'vaccination_schedule',
                    'appointment_id' => $primaryAppt->appointment_id,
                ])) {
                    Log::info("Follow-up appointment FCM skipped: Policy check failed for patient account #{$accId} and appointment #{$primaryAppt->appointment_id}.");
                } else {
                    SendFcmPushNotification::dispatch(
                        patientAccountId: $accId,
                        title: 'Vaccination Reminder',
                        body: 'You have an upcoming appointment. Open the app to view your schedule.',
                        data: [
                            'category'       => 'vaccination_schedule',
                            'route'          => '/calendar',
                            'appointment_id' => (string) $primaryAppt->appointment_id,
                        ],
                        idempotencyKey: hash('sha256', 'vaccination_schedule|'.$accId.'|'.$batchKey)
                    );

                    Log::info("Enqueued consolidated FCM push notification for follow-up appointments [{$batchKey}] [Category: vaccination_schedule] to patient account #{$accId}.");
                }
            }
        }

        foreach ($createdFollowUps as $item) {
            $appt = $item['appointment'];
            AppointmentStatusChanged::dispatch(AppointmentStatusChanged::fromModel($appt, 'created', $firstAccId));
            Log::info("Created follow-up appointment for Patient #{$patientId}: {$item['period']} on {$item['resolved_date']->toDateString()} (Drift: {$item['drift_days']})");
        }
    }

    /**
     * Build one consolidated in-app notification message for all newly scheduled follow-up doses.
     *
     * @param  list<array{appointment: Appointment, period: string, resolved_date: Carbon, drift_days: int, adjustment_reason: ?string}>  $createdFollowUps
     */
    private function buildFollowUpScheduleNotificationMessage(string $patientName, array $createdFollowUps): string
    {
        if (count($createdFollowUps) === 1) {
            $item = $createdFollowUps[0];
            $dateStr = $item['resolved_date']->format('M d, Y');

            return $item['drift_days'] !== 0
                ? "{$item['period']} vaccination scheduled for {$patientName} on {$dateStr} ({$item['adjustment_reason']})."
                : "{$item['period']} vaccination scheduled for {$patientName} on {$dateStr}.";
        }

        $parts = array_map(function (array $item): string {
            $dateStr = $item['resolved_date']->format('M d, Y');
            $driftNote = $item['drift_days'] !== 0 ? " - {$item['adjustment_reason']}" : '';

            return "{$item['period']} ({$dateStr}{$driftNote})";
        }, $createdFollowUps);

        $last = array_pop($parts);
        $joined = count($parts) === 1
            ? "{$parts[0]} and {$last}"
            : implode(', ', $parts) . ", and {$last}";

        return "{$joined} vaccinations scheduled for {$patientName}.";
    }

    /**
     * Auto-verify an eligible pending mobile account linkage once the clinic has
     * completed a vaccination dose for the patient (implicit in-person verification).
     * Never overrides an existing verified account or ambiguous pending links.
     */
    private function autoVerifyEligiblePendingAccount(int $clinicId, int $patientId, int $biteId, int $userId): void
    {
        $patient = Patient::with(['accounts' => fn ($q) => $q->where('is_active', true)])->find($patientId);
        if (!$patient || $patient->accounts->isEmpty()) {
            return;
        }

        if ($patient->accounts->contains(fn ($acc) => $acc->pivot?->status === 'verified')) {
            return;
        }

        $hasCompletedDose = TreatmentRecord::where('clinic_id', $clinicId)
            ->where('patient_id', $patientId)
            ->whereNotNull('dose_number')
            ->where(function ($q) {
                $q->where('status', 'completed')
                    ->orWhereNotNull('treatment_date');
            })
            ->exists();

        if (!$hasCompletedDose) {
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

        $targetAccount = null;
        if ($ownerAccountId) {
            $targetAccount = $pendingAccounts->first(fn ($acc) => (int) ($acc->patient_account_id ?? $acc->id) === (int) $ownerAccountId);
        } elseif ($pendingAccounts->count() === 1) {
            $targetAccount = $pendingAccounts->first();
        }

        if (!$targetAccount) {
            return;
        }

        $targetId = (int) ($targetAccount->patient_account_id ?? $targetAccount->id);
        $patient->accounts()->updateExistingPivot($targetId, [
            'status'      => 'verified',
            'verified_by' => $userId,
            'verified_at' => now(),
        ]);

        Cache::forget("mobile:patients:account:{$targetId}");
        Cache::forget("mobile:account:me:{$targetId}");
    }

    /**
     * Resolve the mobile PatientAccount that booked or submitted intake for this episode.
     */
    private function resolveEpisodeAccountId(int $clinicId, int $patientId, int $biteId): ?int
    {
        $accountId = Appointment::where('clinic_id', $clinicId)
            ->where('patient_id', $patientId)
            ->where('bite_id', $biteId)
            ->whereNotNull('booked_by_account_id')
            ->latest('appointment_id')
            ->value('booked_by_account_id');

        if (!$accountId) {
            $accountId = BiteIncidentIntake::where('clinic_id', $clinicId)
                ->where('patient_id', $patientId)
                ->where('bite_id', $biteId)
                ->whereNotNull('patient_account_id')
                ->latest('intake_id')
                ->value('patient_account_id');
        }

        return $accountId ? (int) $accountId : null;
    }

    /**
     * Queue one vaccination-series-completed email for the bite episode (idempotent per bite_id).
     *
     * @param  list<int>  $newlyAdministeredDoseNumbers
     */
    private function queueVaccinationCompletedEmail(
        int          $clinicId,
        int          $patientId,
        BiteIncident $incident,
        array        $newlyAdministeredDoseNumbers = [],
    ): void {
        $biteId = (int) $incident->bite_id;
        $activeStatuses = ['queued', 'processing', 'accepted', 'delivered', 'sent', 'unknown'];

        $alreadyQueuedOrSent = \App\Models\OutboundMessage::where('clinic_id', $clinicId)
            ->where('patient_id', $patientId)
            ->where('channel', 'email')
            ->where('purpose', 'vaccination_completed')
            ->whereIn('status', $activeStatuses)
            ->get(['id', 'context'])
            ->contains(fn ($m) => (int) ($m->context['bite_id'] ?? 0) === $biteId);

        if ($alreadyQueuedOrSent) {
            Log::info('Vaccination completion email skipped: already queued or sent for episode.', [
                'patient_id' => $patientId,
                'bite_id' => $biteId,
            ]);
            return;
        }

        $clinic = Clinic::find($clinicId);
        $patient = Patient::with(['accounts' => fn ($q) => $q->where('is_active', true)])->find($patientId);
        $episodeAccountId = $this->resolveEpisodeAccountId($clinicId, $patientId, $biteId);

        $sortedNewDoses = array_values(array_unique(array_map('intval', $newlyAdministeredDoseNumbers)));
        sort($sortedNewDoses);
        $administeredDoseLabels = array_map(
            fn (int $doseNum) => self::DOSE_NUMBER_TO_LABEL[$doseNum] ?? "Day {$doseNum}",
            $sortedNewDoses
        );

        try {
            app(\App\Services\Messaging\AppointmentEmailEvents::class)
                ->recordVaccinationCompleted($patient, $clinic, $incident, $episodeAccountId, $administeredDoseLabels);
        } catch (\Throwable $e) {
            Log::error('Vaccination completion email could not be queued.', [
                'exception' => get_class($e),
                'code' => $e->getCode(),
                'file' => basename($e->getFile()),
                'line' => $e->getLine(),
                'patient_id' => $patientId,
                'bite_id' => $biteId,
            ]);
        }
    }
}
