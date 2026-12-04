<?php

namespace App\Http\Controllers\Clinical;

use App\Http\Controllers\Concerns\EnforcesStationCapabilities;
use App\Http\Controllers\Controller;
use App\Services\Clinic\StationCapabilityPolicy;

use App\Exceptions\DuplicatePatientException;
use App\Http\Requests\Clinical\CheckDuplicatePatientRequest;
use App\Http\Requests\Clinical\StorePatientRequest;
use App\Http\Requests\Clinical\UpdatePatientRequest;
use App\Services\Clinical\PatientService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PatientController extends Controller
{
    use EnforcesStationCapabilities;

    public function __construct(
        protected PatientService $patientService
    ) {}

    /**
     * Display a listing of patients with tab filtering and summary counts.
     */
    public function index(Request $request): JsonResponse
    {
        $result = $this->patientService->getPaginatedPatients(
            $request->user()->clinic_id,
            $request->all(),
            (int) $request->get('per_page', 15)
        );

        return $this->json($result);
    }

    /**
     * Check for potential duplicate or same-name (homonym) patient records.
     * GET /api/patients/check-duplicates
     */
    public function checkDuplicates(CheckDuplicatePatientRequest $request): JsonResponse
    {
        $result = $this->patientService->checkDuplicatePatients(
            $request->user()->clinic_id,
            $request->validated()
        );

        return $this->json($result);
    }

    /**
     * Register new patient
     * Access: admin, registration
     */
    public function store(StorePatientRequest $request): JsonResponse
    {
        if ($denied = $this->guardStation($request->user()->clinic_id, StationCapabilityPolicy::STATION_REGISTRATION, 'register a new patient')) {
            return $denied;
        }

        try {
            $patient = $this->patientService->storePatient(
                $request->user()->clinic_id,
                $request->validated(),
                $request->user(),
                $request->all()
            );
        } catch (DuplicatePatientException $e) {
            return $this->json([
                'message'    => $e->getMessage(),
                'code'       => 'duplicate_patient_detected',
                'duplicates' => $e->getDuplicates(),
            ], 409);
        }

        $encounter = $patient->relationLoaded('registrationEncounter')
            ? $patient->registrationEncounter
            : $patient->latestRegistrationEncounter;
        $feeData = null;
        if ($encounter) {
            $fee = $encounter->fee()->with(['items', 'payments'])->first();
            $feeData = app(\App\Services\RegistrationFeeService::class)->formatFeeResponse($fee);
        }

        return $this->json([
            'message'      => 'Patient registered successfully',
            'patient'      => $patient->load(['registeredBy', 'details', 'memberships']),
            'encounter_id' => $encounter?->id,
            'fee'          => $feeData,
        ], 201);
    }

    /**
     * Get patient details with related data
     * Access: admin, registration, triage, treatment
     */
    public function show(Request $request, int|string $id): JsonResponse
    {
        $patient = $this->patientService->getPatientDetails(
            $request->user()->clinic_id,
            (int) $id
        );

        return $this->json($patient);
    }

    /**
     * Update patient information
     * Access: admin, registration
     */
    public function update(UpdatePatientRequest $request, int|string $id): JsonResponse
    {
        $patient = $this->patientService->updatePatient(
            $request->user()->clinic_id,
            (int) $id,
            $request->validated(),
            $request->user(),
            $request->all()
        );

        return $this->json([
            'message' => 'Patient updated successfully',
            'patient' => $patient,
        ]);
    }

    /**
     * Delete patient (soft delete)
     * Access: admin only
     */
    public function destroy(Request $request, int|string $id): JsonResponse
    {
        $this->patientService->deletePatient($request->user()->clinic_id, (int) $id);

        return $this->json([
            'message' => 'Patient deleted successfully',
        ]);
    }

    /**
     * Get patient's bite case history
     */
    public function biteCases(Request $request, int|string $id): JsonResponse
    {
        $cases = $this->patientService->getPatientBiteCases($request->user()->clinic_id, (int) $id);

        return $this->json($cases);
    }

    /**
     * Get patient's vaccination history
     */
    public function vaccinations(Request $request, int|string $id): JsonResponse
    {
        $vaccinations = $this->patientService->getPatientVaccinations($request->user()->clinic_id, (int) $id);

        return $this->json($vaccinations);
    }

    /**
     * Bulk check in multiple eligible patients from Patient Management.
     * Routes each patient through their appropriate clinical check-in path:
     *  1. Due mobile bite consultation intake -> BiteIncidentIntakeService::checkIn (Doctor Triage)
     *  2. Post-triage follow-up / treatment patient -> PatientService::checkInPatientToNurse (Treatment Queue)
     *  3. Returning patient awaiting initial triage -> PatientService::checkInReturningPatient (Doctor Triage)
     *
     * POST /api/patients/bulk-check-in
     * Access: admin, registration, developer
     */
    public function bulkCheckIn(Request $request): JsonResponse
    {
        $user = $request->user();
        $clinicId = $user->clinic_id;

        if ($denied = $this->guardStation($clinicId, StationCapabilityPolicy::STATION_REGISTRATION, 'check in selected patients')) {
            return $denied;
        }

        $validated = $request->validate([
            'patient_ids'   => ['required', 'array', 'min:1', 'max:50'],
            'patient_ids.*' => ['required', 'integer', 'distinct'],
        ]);

        $todayStr = \Carbon\Carbon::now('Asia/Manila')->toDateString();
        $nowTime = \Carbon\Carbon::now('Asia/Manila')->format('H:i');
        $intakeService = app(\App\Services\Clinical\BiteIncidentIntakeService::class);

        $results = [];
        $checkedInCount = 0;
        $alreadyInQueueCount = 0;
        $failedCount = 0;

        foreach ($validated['patient_ids'] as $patientId) {
            $patientId = (int) $patientId;

            try {
                $patient = \App\Models\Patient::where('clinic_id', $clinicId)
                    ->with([
                        'biteIntakes',
                        'appointments',
                        'biteIncidents.treatmentPlan',
                        'latestTreatmentRecord',
                        'latestConsultationRecord',
                    ])
                    ->find($patientId);

                if (!$patient) {
                    $failedCount++;
                    $results[] = [
                        'patient_id'     => $patientId,
                        'patient_number' => null,
                        'patient_name'   => null,
                        'status'         => 'failed',
                        'code'           => 'patient_not_found',
                        'message'        => 'This patient is no longer available in your clinic.',
                    ];
                    continue;
                }

                $patientName = trim(implode(' ', array_filter([$patient->first_name, $patient->middle_name, $patient->last_name])));
                $statusSummary = $patient->resolveEpisodeStatusSummary();
                $pendingSummary = $statusSummary['pending_treatment_summary'] ?? null;

                // Never bypass Doctor Reassessment via bulk check-in (reassessment requires updated vitals)
                if (!empty($pendingSummary['has_pending_treatment']) && !empty($pendingSummary['can_check_in_for_reassessment'])) {
                    $failedCount++;
                    $results[] = [
                        'patient_id'     => $patientId,
                        'patient_number' => $patient->patient_number,
                        'patient_name'   => $patientName,
                        'status'         => 'failed',
                        'code'           => 'REASSESSMENT_REQUIRED',
                        'message'        => 'Reassessment required before check-in. Please use the row Reassess action to record updated vitals.',
                    ];
                    continue;
                }

                // 1. Check for a due pending mobile bite consultation intake
                $dueIntake = $patient->biteIntakes->first(function ($intake) use ($patient, $todayStr) {
                    if ($intake->status !== 'pending') {
                        return false;
                    }
                    $appt = $patient->appointments->firstWhere('appointment_id', $intake->appointment_id);
                    if (
                        !$appt
                        || !$appt->booked_by_account_id
                        || $appt->appointment_type !== 'consultation'
                        || !in_array($appt->status, ['pending', 'scheduled', 'confirmed', 'missed'], true)
                    ) {
                        return false;
                    }
                    $scheduledDate = $appt->scheduled_date ?? $appt->appointment_date;
                    return $scheduledDate && \Carbon\Carbon::parse($scheduledDate)->toDateString() <= $todayStr;
                });

                if ($dueIntake) {
                    if ($denied = $this->guardStation($clinicId, StationCapabilityPolicy::STATION_TRIAGE, 'check in mobile bite intake')) {
                        $deniedData = $denied->getData(true);
                        $failedCount++;
                        $results[] = [
                            'patient_id'     => $patientId,
                            'patient_number' => $patient->patient_number,
                            'patient_name'   => $patientName,
                            'status'         => 'failed',
                            'code'           => $deniedData['code'] ?? 'station_disabled',
                            'message'        => $deniedData['message'] ?? 'Triage station is disabled for this clinic.',
                        ];
                        continue;
                    }

                    $intakeRes = $intakeService->checkIn($dueIntake, $user, [
                        'consultation_date'   => $todayStr,
                        'consultation_time'   => $nowTime,
                        'mode_of_transaction' => $dueIntake->referral_facility ? 'referral' : 'online',
                        'bite_place'          => $dueIntake->bite_place,
                    ]);
                    $data = $intakeRes['data'] ?? [];
                    $status = (int) ($intakeRes['status'] ?? 500);
                    $queue = $data['queue'] ?? $data['existing_queue'] ?? null;
                    $queueNumber = $data['queue_number'] ?? ($queue?->queue_number ?? null);

                    if ($status === 409 || !empty($data['already_checked_in'])) {
                        $alreadyInQueueCount++;
                        $results[] = [
                            'patient_id'     => $patientId,
                            'patient_number' => $patient->patient_number,
                            'patient_name'   => $patientName,
                            'status'         => 'already_in_queue',
                            'queue_number'   => $queueNumber,
                            'station'        => 'Doctor Assessment',
                            'message'        => $data['message'] ?? 'Already in today\'s queue.',
                        ];
                    } elseif ($status >= 200 && $status < 300) {
                        $checkedInCount++;
                        $results[] = [
                            'patient_id'     => $patientId,
                            'patient_number' => $patient->patient_number,
                            'patient_name'   => $patientName,
                            'status'         => 'checked_in',
                            'queue_number'   => $queueNumber,
                            'station'        => 'Doctor Assessment',
                            'message'        => $data['message'] ?? 'Checked in to Doctor Assessment.',
                        ];
                    } else {
                        $failedCount++;
                        $results[] = [
                            'patient_id'     => $patientId,
                            'patient_number' => $patient->patient_number,
                            'patient_name'   => $patientName,
                            'status'         => 'failed',
                            'code'           => $data['code'] ?? null,
                            'message'        => $data['message'] ?? 'Unable to check in mobile intake.',
                        ];
                    }
                    continue;
                }

                // 2. Determine whether patient has already passed Doctor Triage (routes to Nurse / Treatment Queue)
                $hasCompletedDoses = $patient->latestTreatmentRecord !== null
                    && $patient->latestTreatmentRecord->dose_number !== null;
                $hasCompletedConsultation = $patient->latestConsultationRecord !== null && (
                    $patient->latestConsultationRecord->status === 'completed'
                    || !empty($patient->latestConsultationRecord->diagnosis)
                    || !empty($patient->latestConsultationRecord->chief_complaints)
                );
                $hasConfirmedEpisode = $patient->biteIncidents->contains(function ($bi) {
                    return !empty($bi->confirmed_at)
                        || in_array($bi->status, ['active', 'completed', 'in_progress'], true)
                        || in_array($bi->episode_type, ['primary', 're_exposure'], true);
                });

                if ($hasCompletedDoses || $hasCompletedConsultation || $hasConfirmedEpisode) {
                    if ($denied = $this->guardStation($clinicId, StationCapabilityPolicy::STATION_TREATMENT, 'check in patient to the Treatment queue')) {
                        $deniedData = $denied->getData(true);
                        $failedCount++;
                        $results[] = [
                            'patient_id'     => $patientId,
                            'patient_number' => $patient->patient_number,
                            'patient_name'   => $patientName,
                            'status'         => 'failed',
                            'code'           => $deniedData['code'] ?? 'station_disabled',
                            'message'        => $deniedData['message'] ?? 'Treatment station is disabled for this clinic.',
                        ];
                        continue;
                    }

                    $nurseSubRequest = Request::create('/api/patients/' . $patientId . '/check-in-nurse', 'POST', [
                        'priority'          => 'normal',
                        'consultation_date' => $todayStr,
                        'consultation_time' => $nowTime,
                    ]);
                    $nurseSubRequest->setUserResolver(fn () => $user);

                    $nurseRes = $this->patientService->checkInPatientToNurse($clinicId, $patientId, $user, $nurseSubRequest);
                    $data = $nurseRes['data'] ?? [];
                    $status = (int) ($nurseRes['status'] ?? 500);
                    $queue = $data['queue'] ?? null;
                    $queueNumber = $data['queue_number'] ?? ($queue?->queue_number ?? null);
                    $stationName = $data['station'] ?? 'Station 2 · Follow-up Doses';

                    if (!empty($data['already_checked_in']) || ($data['code'] ?? null) === 'ALREADY_IN_QUEUE') {
                        $alreadyInQueueCount++;
                        $results[] = [
                            'patient_id'     => $patientId,
                            'patient_number' => $patient->patient_number,
                            'patient_name'   => $patientName,
                            'status'         => 'already_in_queue',
                            'queue_number'   => $queueNumber,
                            'station'        => $stationName,
                            'message'        => $data['message'] ?? 'Already in today\'s queue.',
                        ];
                    } elseif ($status >= 200 && $status < 300) {
                        $checkedInCount++;
                        $results[] = [
                            'patient_id'     => $patientId,
                            'patient_number' => $patient->patient_number,
                            'patient_name'   => $patientName,
                            'status'         => 'checked_in',
                            'queue_number'   => $queueNumber,
                            'station'        => $stationName,
                            'message'        => $data['message'] ?? "Checked in to {$stationName}.",
                        ];
                    } else {
                        $failedCount++;
                        $results[] = [
                            'patient_id'     => $patientId,
                            'patient_number' => $patient->patient_number,
                            'patient_name'   => $patientName,
                            'status'         => 'failed',
                            'code'           => $data['code'] ?? null,
                            'message'        => $data['message'] ?? 'Unable to check in to Treatment queue.',
                        ];
                    }
                    continue;
                }

                // 3. Returning patient awaiting Doctor Triage
                if ($denied = $this->guardStation($clinicId, StationCapabilityPolicy::STATION_TRIAGE, 'check in returning patient for triage')) {
                    $deniedData = $denied->getData(true);
                    $failedCount++;
                    $results[] = [
                        'patient_id'     => $patientId,
                        'patient_number' => $patient->patient_number,
                        'patient_name'   => $patientName,
                        'status'         => 'failed',
                        'code'           => $deniedData['code'] ?? 'station_disabled',
                        'message'        => $deniedData['message'] ?? 'Triage station is disabled for this clinic.',
                    ];
                    continue;
                }

                $triageRes = $this->patientService->checkInReturningPatient($clinicId, $patientId, $user, [
                    'consultation_date'   => $todayStr,
                    'consultation_time'   => $nowTime,
                    'mode_of_transaction' => 'walk-in',
                    'is_reassessment'     => false,
                ]);
                $data = $triageRes['data'] ?? [];
                $status = (int) ($triageRes['status'] ?? 500);
                $queue = $data['queue'] ?? null;
                $queueNumber = $data['queue_number'] ?? ($queue?->queue_number ?? null);

                if (!empty($data['already_checked_in']) || ($data['code'] ?? null) === 'ALREADY_IN_QUEUE') {
                    $alreadyInQueueCount++;
                    $results[] = [
                        'patient_id'     => $patientId,
                        'patient_number' => $patient->patient_number,
                        'patient_name'   => $patientName,
                        'status'         => 'already_in_queue',
                        'queue_number'   => $queueNumber,
                        'station'        => $data['station'] ?? 'Doctor Assessment',
                        'message'        => $data['message'] ?? 'Already in today\'s queue.',
                    ];
                } elseif ($status >= 200 && $status < 300) {
                    $checkedInCount++;
                    $results[] = [
                        'patient_id'     => $patientId,
                        'patient_number' => $patient->patient_number,
                        'patient_name'   => $patientName,
                        'status'         => 'checked_in',
                        'queue_number'   => $queueNumber,
                        'station'        => $data['station'] ?? 'Doctor Assessment',
                        'message'        => $data['message'] ?? 'Checked in to Doctor Assessment.',
                    ];
                } else {
                    $failedCount++;
                    $results[] = [
                        'patient_id'     => $patientId,
                        'patient_number' => $patient->patient_number,
                        'patient_name'   => $patientName,
                        'status'         => 'failed',
                        'code'           => $data['code'] ?? null,
                        'message'        => $data['message'] ?? 'Unable to check in this patient.',
                    ];
                }
            } catch (\Throwable $e) {
                $failedCount++;
                $results[] = [
                    'patient_id'     => $patientId,
                    'patient_number' => null,
                    'patient_name'   => null,
                    'status'         => 'failed',
                    'code'           => 'internal_error',
                    'message'        => 'Unable to check in this patient.',
                ];
            }
        }

        $parts = [];
        if ($checkedInCount > 0) {
            $parts[] = "{$checkedInCount} patient" . ($checkedInCount === 1 ? '' : 's') . ' checked in';
        }
        if ($alreadyInQueueCount > 0) {
            $parts[] = "{$alreadyInQueueCount} already in queue";
        }
        if ($failedCount > 0) {
            $parts[] = "{$failedCount} could not be checked in";
        }

        $succeeded = ($checkedInCount + $alreadyInQueueCount) > 0;
        $summaryMessage = !empty($parts)
            ? implode(', ', $parts) . '.'
            : 'No patients were checked in.';

        return $this->json([
            'success'                => $succeeded,
            'checked_in_count'       => $checkedInCount,
            'already_in_queue_count' => $alreadyInQueueCount,
            'failed_count'           => $failedCount,
            'results'                => $results,
            'message'                => $summaryMessage,
        ], $succeeded ? 200 : 422);
    }

    /**
     * Check in a returning patient who missed their initial triage schedule
     * and place them into today's Triage Doctor queue.
     * POST /api/patients/{id}/check-in
     * Access: admin, registration, developer
     */
    public function checkIn(Request $request, int|string $id): JsonResponse
    {
        if ($denied = $this->guardStations($request->user()->clinic_id, [StationCapabilityPolicy::STATION_REGISTRATION, StationCapabilityPolicy::STATION_TRIAGE], 'check in returning patient for triage')) {
            return $denied;
        }

        $result = $this->patientService->checkInReturningPatient(
            $request->user()->clinic_id,
            (int) $id,
            $request->user(),
            $request->all()
        );

        return $this->json($result['data'], $result['status']);
    }

    /**
     * Check in an unattended patient to the Nurse queue (Station 2 / Treatment Room).
     * For patients who were not attended to within 1 day and are no longer in the active nurse queue.
     * POST /api/patients/{id}/check-in-nurse
     * Access: admin, registration, developer, treatment, nurse
     */
    public function checkInNurse(Request $request, int|string $id): JsonResponse
    {
        $user = $request->user();
        $requiredStations = [StationCapabilityPolicy::STATION_TREATMENT];
        if (! $user->isAdmin() && ! $user->isNursing()) {
            $requiredStations[] = StationCapabilityPolicy::STATION_REGISTRATION;
        }
        if ($denied = $this->guardStations($user->clinic_id, $requiredStations, 'check in patient to the Treatment queue')) {
            return $denied;
        }

        $result = $this->patientService->checkInPatientToNurse(
            $request->user()->clinic_id,
            (int) $id,
            $request->user(),
            $request
        );

        return $this->json($result['data'], $result['status']);
    }

    /**
     * Merge an online-booked mobile patient profile into an existing canonical clinic chart.
     * POST /api/patients/{id}/merge-online-booking
     * Access: admin, registration
     */
    public function mergeOnlineBooking(Request $request, int|string $id): JsonResponse
    {
        if ($denied = $this->guardStation($request->user()->clinic_id, StationCapabilityPolicy::STATION_REGISTRATION, 'merge online patient booking')) {
            return $denied;
        }

        $request->validate([
            'canonical_patient_id' => ['required', 'integer', 'exists:patients,patient_id'],
            'consultation_date'    => ['nullable', 'date_format:Y-m-d'],
            'consultation_time'    => ['nullable', 'date_format:H:i'],
            'blood_pressure'       => ['nullable', 'string', 'regex:/^\d{2,3}\/\d{2,3}$/'],
            'temperature'          => ['nullable', 'numeric', 'between:30.0,45.0'],
            'weight'               => ['nullable', 'numeric', 'between:1.0,300.0'],
            'height'               => ['nullable', 'numeric', 'between:30.0,250.0'],
            'attending_provider'   => ['nullable', 'string', 'max:255'],
            'referred_by'          => ['nullable', 'string', 'max:255'],
            'mode_of_transaction'  => ['nullable', 'string', 'in:walk_in,referral,online,consultation,booster,animal_bite,post_exposure,pre_exposure'],
        ]);

        $result = $this->patientService->mergeMobileBookingIntoExistingChart(
            $request->user()->clinic_id,
            (int) $id,
            (int) $request->input('canonical_patient_id'),
            $request->user(),
            $request->all()
        );

        return $this->json($result);
    }
}
