<?php

namespace App\Services\Mobile;

use App\Events\AppointmentStatusChanged;
use App\Models\Appointment;
use App\Models\BiteIncidentIntake;
use App\Models\Notification;
use App\Models\PatientAccount;
use App\Models\Queue;
use App\Services\NotificationService;
use App\Support\BiteIntakeContract;
use Carbon\Carbon;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

class MobileAppointmentService
{
    public function __construct(
        protected NotificationService $notificationService
    ) {}

    /**
     * Get formatted appointment list for patient account and linked patients
     *
     * @return array<int, array<string, mixed>>
     */
    public function getAppointmentsForAccount(PatientAccount $account): array
    {
        $patientIds = $account->patients()->pluck('patients.patient_id')->toArray();
        $patients = $account->patients()->get()->keyBy('patient_id');

        $doseNameMap = [
            0   => 'Day 0',
            3   => 'Day 3',
            7   => 'Day 7',
            14  => 'Day 14',
            28  => 'Day 28',
            90  => 'Booster 1',
            365 => 'Booster 2',
        ];

        $appointments = Appointment::where(function ($q) use ($patientIds, $account) {
            $q->whereIn('patient_id', $patientIds)
              ->orWhere('booked_by_account_id', $account->id);
        })
        ->with(['patient', 'biteIncident.treatmentPlan'])
        ->orderByRaw('COALESCE(scheduled_date, appointment_date) asc')
        ->get();

        return $appointments->map(function ($app) use ($patients, $doseNameMap) {
            $p = $app->patient;
            $pivot = $patients->get($app->patient_id);
            $rel = $pivot ? ($pivot->pivot->relationship ?? 'self') : 'self';
            $pName = $p ? "{$p->first_name} {$p->last_name}" : 'Patient';

            $date = $app->scheduled_date ?? $app->appointment_date;
            $dateStr = $date ? Carbon::parse($date)->format('Y-m-d') : Carbon::today()->format('Y-m-d');

            $planType = strtolower(trim((string) ($app->biteIncident?->treatmentPlan?->plan_type ?? '')));
            $isBoosterEpisode = in_array($planType, ['single_booster', 'two_dose_booster'], true)
                || ($planType === '' && $app->biteIncident?->episode_type === 're_exposure')
                || $app->appointment_type === 'booster';

            $doseName = null;
            if ($app->dose_number !== null) {
                $dn = (int) $app->dose_number;
                if ($isBoosterEpisode && $dn === 0) {
                    $doseName = 'Booster 1 (Day 0)';
                } elseif ($isBoosterEpisode && $dn === 3) {
                    $doseName = 'Booster 2 (Day 3)';
                } elseif (isset($doseNameMap[$dn])) {
                    $doseName = $doseNameMap[$dn];
                }
            } elseif (preg_match('/(Day \d+|Booster \d+)/i', $app->notes ?? '', $m)) {
                $doseName = $m[1];
            }

            $isVac = str_contains($app->appointment_type ?? '', 'vaccination') || $app->appointment_type === 'booster';
            $idealDate = $app->ideal_date ? Carbon::parse($app->ideal_date)->format('Y-m-d') : $dateStr;

            return [
                'appointment_id'             => $app->appointment_id,
                'patient_id'                 => $app->patient_id,
                'patient_name'               => $pName,
                'relationship'               => $rel,
                'appointment_type'           => $app->appointment_type,
                'type'                       => $isVac ? ($app->appointment_type === 'booster' ? 'booster' : 'vaccination') : 'consultation',
                'type_label'                 => $doseName ? "Anti-rabies vaccine · {$doseName}" : ($app->appointment_type === 'booster' ? 'Rabies Booster' : ($isVac ? 'Vaccination' : 'Bite consultation')),
                'dose_name'                  => $doseName,
                'dose_number'                => $app->dose_number,
                'scheduled_date'             => $dateStr,
                'appointment_date'           => $dateStr,
                'ideal_date'                 => $idealDate,
                'schedule_drift_days'        => (int) ($app->schedule_drift_days ?? 0),
                'schedule_adjustment_reason' => $app->schedule_adjustment_reason,
                'time_slot'                  => $app->time_slot ?? 'morning',
                'status'                     => $app->status,
                'notes'                      => $app->notes,
                'cancellation_reason'        => $app->cancellation_reason,
                'patient'                    => [
                    'patient_id'   => $app->patient_id,
                    'name'         => $pName,
                    'first_name'   => $p?->first_name,
                    'last_name'    => $p?->last_name,
                    'relationship' => $rel,
                ],
            ];
        })->all();
    }

    /**
     * Book appointment with bite intake draft and notifications
     *
     * @param array<string, mixed> $validated
     */
    public function bookAppointment(PatientAccount $account, array $validated): Appointment
    {
        $patient = $account->patients()
            ->whereKey($validated['patient_id'])
            ->wherePivotIn('status', ['pending', 'verified'])
            ->firstOrFail();

        // 1. Queue Lock Guard: Patient currently active in today's clinic queue
        $activeQueue = Queue::where('clinic_id', $patient->clinic_id)
            ->where('patient_id', $patient->patient_id)
            ->whereDate('queue_date', Carbon::today())
            ->whereNull('deleted_at')
            ->whereIn('status', ['waiting', 'called', 'serving', 'in_consultation', 'second_chance', 'final_recall'])
            ->first();

        if ($activeQueue) {
            throw new HttpResponseException(
                response()->json([
                    'message'      => "This patient is currently active in today's clinic queue (Queue #{$activeQueue->queue_number}, Status: {$activeQueue->status}). Please proceed directly to the clinic desk.",
                    'active_queue' => [
                        'queue_id'     => $activeQueue->queue_id,
                        'queue_number' => $activeQueue->queue_number,
                        'status'       => $activeQueue->status,
                    ],
                ], 422)
            );
        }

        // 2. Block legacy self-booked booster appointments — re-exposure requires consultation + intake + Doctor assessment
        if ($validated['appointment_type'] === 'booster') {
            throw new HttpResponseException(
                response()->json([
                    'code'    => 'booster_requires_doctor_assessment',
                    'message' => 'Re-exposure visits must be booked as a bite consultation with an incident intake form so the Doctor can assess the exposure and order the appropriate treatment plan.',
                ], 422)
            );
        }

        // 3. Consultation Checks: Ongoing unfinished course & duplicate active/upcoming consultation
        if ($validated['appointment_type'] === 'consultation') {
            if ($course = $patient->ongoing_course) {
                throw new HttpResponseException(
                    response()->json([
                        'code'           => 'ongoing_treatment_course',
                        'message'        => $course['message'],
                        'ongoing_course' => $course,
                    ], 422)
                );
            }

            $today = Carbon::today()->toDateString();
            $existingConsultation = Appointment::where('patient_id', $patient->patient_id)
                ->where('appointment_type', 'consultation')
                ->where(function ($statusQuery) use ($today) {
                    $statusQuery->where('status', 'checked_in')
                        ->orWhere(function ($upcomingQuery) use ($today) {
                            $upcomingQuery->whereIn('status', ['pending', 'scheduled', 'confirmed'])
                                ->where(function ($dateQuery) use ($today) {
                                    $dateQuery->whereDate('scheduled_date', '>=', $today)
                                        ->orWhereDate('appointment_date', '>=', $today);
                                });
                        });
                })
                ->first();

            if ($existingConsultation) {
                $rawDate = $existingConsultation->scheduled_date ?? $existingConsultation->appointment_date;
                $dateStr = Carbon::parse($rawDate)->format('F j, Y');
                $timeSlot = ucfirst($existingConsultation->time_slot ?? 'morning');
                $statusLabel = match ($existingConsultation->status) {
                    'confirmed'  => 'confirmed',
                    'checked_in' => 'checked-in',
                    'pending'    => 'pending',
                    default      => 'scheduled',
                };
                throw new HttpResponseException(
                    response()->json([
                        'message'              => "This patient profile already has a {$statusLabel} bite consultation for {$dateStr} ({$timeSlot}). Double booking is not allowed — please manage or cancel the existing appointment first.",
                        'existing_appointment' => [
                            'appointment_id' => $existingConsultation->appointment_id,
                            'scheduled_date' => Carbon::parse($rawDate)->format('Y-m-d'),
                            'time_slot'      => $existingConsultation->time_slot ?? 'morning',
                            'status'         => $existingConsultation->status,
                        ],
                    ], 422)
                );
            }
        }

        // 4. Same-Day Conflict Check: No two active appointments on the same calendar day
        $targetDate = Carbon::parse($validated['scheduled_date'])->toDateString();
        $sameDayAppointment = Appointment::where('patient_id', $patient->patient_id)
            ->whereIn('status', ['pending', 'scheduled', 'confirmed'])
            ->where(function ($q) use ($targetDate) {
                $q->whereDate('scheduled_date', $targetDate)
                  ->orWhereDate('appointment_date', $targetDate);
            })
            ->first();

        if ($sameDayAppointment) {
            $rawDate = $sameDayAppointment->scheduled_date ?? $sameDayAppointment->appointment_date;
            $dateStr = Carbon::parse($rawDate)->format('F j, Y');
            throw new HttpResponseException(
                response()->json([
                    'message'              => "This patient already has an appointment scheduled on {$dateStr}. Please select a different date or manage the existing appointment.",
                    'existing_appointment' => [
                        'appointment_id' => $sameDayAppointment->appointment_id,
                        'scheduled_date' => $targetDate,
                        'time_slot'      => $sameDayAppointment->time_slot ?? 'morning',
                    ],
                ], 422)
            );
        }

        DB::beginTransaction();
        try {
            $appointment = Appointment::create([
                'clinic_id'            => $patient->clinic_id,
                'patient_id'           => $validated['patient_id'],
                'appointment_type'     => $validated['appointment_type'],
                'dose_number'          => null,
                'scheduled_date'       => $validated['scheduled_date'],
                'appointment_date'     => $validated['scheduled_date'],
                'ideal_date'           => $validated['scheduled_date'],
                'time_slot'            => $validated['time_slot'] ?? 'morning',
                'notes'                => $validated['notes'] ?? null,
                'booked_by_account_id' => $account->id,
                'status'               => 'pending',
            ]);

            AppointmentStatusChanged::dispatch(AppointmentStatusChanged::fromModel($appointment, 'pending', (int) $account->id));

            if ($appointment->appointment_type === 'consultation') {
                $intakeData = BiteIntakeContract::storagePayload($validated['intake'] ?? []);

                BiteIncidentIntake::create([
                    ...$intakeData,
                    'clinic_id'          => $patient->clinic_id,
                    'patient_id'         => $patient->patient_id,
                    'patient_account_id' => $account->id,
                    'appointment_id'     => $appointment->appointment_id,
                    'status'             => 'pending',
                    'submitted_at'       => now(),
                ]);
            }

            $readableType = match ($appointment->appointment_type) {
                'booster'      => 'rabies booster (2 doses)',
                'vaccination'  => 'vaccination',
                'consultation' => 'bite consultation',
                default        => $appointment->appointment_type,
            };

            Notification::create([
                'patient_id'         => $patient->patient_id,
                'patient_account_id' => $account->id,
                'appointment_id'     => $appointment->appointment_id,
                'type'               => 'booking_pending',
                'title'              => 'Booking Pending',
                'message'            => "{$patient->name}'s {$readableType} booking for {$appointment->scheduled_date->format('F j, Y')} is pending confirmation from Registration.",
                'status'             => 'pending',
                'send_time'          => now(),
            ]);

            $this->notificationService->notifyAppointmentEvent($appointment, 'booked');

            DB::commit();
        } catch (\Throwable $e) {
            DB::rollBack();
            throw $e;
        }

        $this->invalidateAppointmentCaches($account->id);

        return $appointment->load(['patient', 'biteIntake']);
    }

    /**
     * Cancel scheduled appointment
     */
    public function cancelAppointment(PatientAccount $account, int $appointmentId, ?string $reason = null): Appointment
    {
        /** @var Appointment $appointment */
        $appointment = $account->appointments()
            ->whereKey($appointmentId)
            ->with('patient')
            ->firstOrFail();

        abort_unless(
            in_array($appointment->status, ['pending', 'scheduled', 'confirmed'], true),
            422,
            'Only pending or confirmed appointments can be cancelled.'
        );

        // Follow-up vaccination appointments (Day 3 to booster) cannot be cancelled online
        $isFollowUpOrBooster = ($appointment->dose_number !== null && $appointment->dose_number > 0)
            || $appointment->appointment_type === 'booster'
            || preg_match('/(Day [37]|Day 14|Day 28|Booster)/i', $appointment->notes ?? '');

        abort_if(
            $isFollowUpOrBooster,
            422,
            'Follow-up vaccination appointments (Day 3 to booster) cannot be cancelled from mobile to ensure complete rabies protection. Please contact or visit the animal bite clinic directly.'
        );

        $appointment->update([
            'status'              => 'cancelled',
            'cancellation_reason' => $reason,
            'cancelled_at'        => now(),
        ]);

        AppointmentStatusChanged::dispatch(AppointmentStatusChanged::fromModel($appointment->fresh(), 'cancelled', (int) $account->id));

        Notification::create([
            'patient_id'         => $appointment->patient_id,
            'patient_account_id' => $account->id,
            'appointment_id'     => $appointment->appointment_id,
            'type'               => 'booking_cancelled',
            'message'            => "{$appointment->patient->name}'s {$appointment->appointment_type} appointment was cancelled.",
            'status'             => 'pending',
            'send_time'          => now(),
        ]);

        $this->invalidateAppointmentCaches($account->id);

        return $appointment->fresh()->load('patient');
    }

    /**
     * Update bite intake details for an existing scheduled appointment
     */
    public function updateAppointmentIntake(PatientAccount $account, int $appointmentId, array $intakeData): array
    {
        $patientIds = $account->patients()->pluck('patients.patient_id')->toArray();

        $appointment = Appointment::where(function ($q) use ($patientIds, $account) {
            $q->whereIn('patient_id', $patientIds)
              ->orWhere('booked_by_account_id', $account->id);
        })
        ->where('appointment_id', $appointmentId)
        ->firstOrFail();

        if (in_array($appointment->status, ['completed', 'cancelled'])) {
            throw new HttpResponseException(
                response()->json([
                    'message' => 'Intake cannot be modified for a completed or cancelled appointment.',
                ], 422)
            );
        }

        $storagePayload = BiteIntakeContract::storagePayload($intakeData, true);

        $intake = $appointment->biteIntake;
        if ($intake) {
            $intake->update($storagePayload);
        } elseif ($storagePayload !== []) {
            $intake = BiteIncidentIntake::create([
                ...$storagePayload,
                'clinic_id'          => $appointment->clinic_id,
                'patient_id'         => $appointment->patient_id,
                'patient_account_id' => $account->id,
                'appointment_id'     => $appointment->appointment_id,
                'status'             => 'pending',
                'submitted_at'       => now(),
            ]);
        }

        if ($intake === null) {
            throw \Illuminate\Validation\ValidationException::withMessages([
                'intake' => ['Provide at least one intake answer before creating an intake record.'],
            ]);
        }

        $this->invalidateAppointmentCaches($account->id);

        return [
            'appointment_id' => $appointment->appointment_id,
            'message'        => 'Bite intake updated successfully.',
            'intake'         => $intake->fresh(),
        ];
    }

    /**
     * Invalidate appointment and notification caches for account
     */
    public function invalidateAppointmentCaches(int $accountId): void
    {
        Cache::forget("mobile:appointments:account:{$accountId}");
        for ($i = 1; $i <= 10; $i++) {
            Cache::forget("mobile:notifications:account:{$accountId}:page:{$i}");
        }
    }
}
