<?php

namespace App\Services\Messaging;

use App\Jobs\DeliverOutboundMessage;
use App\Models\Appointment;
use App\Models\BiteIncident;
use App\Models\Clinic;
use App\Models\OutboundMessage;
use App\Models\Patient;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

class AppointmentEmailEvents
{
    private static bool $suppressCreatedObserver = false;

    private static bool $suppressUpdatedObserver = false;

    public static function withoutCreatedObserver(callable $callback): mixed
    {
        $previous = self::$suppressCreatedObserver;
        self::$suppressCreatedObserver = true;
        try {
            return $callback();
        } finally {
            self::$suppressCreatedObserver = $previous;
        }
    }

    public static function isCreatedObserverSuppressed(): bool
    {
        return self::$suppressCreatedObserver;
    }

    public static function withoutUpdatedObserver(callable $callback): mixed
    {
        $previous = self::$suppressUpdatedObserver;
        self::$suppressUpdatedObserver = true;
        try {
            return $callback();
        } finally {
            self::$suppressUpdatedObserver = $previous;
        }
    }

    public static function isUpdatedObserverSuppressed(): bool
    {
        return self::$suppressUpdatedObserver;
    }

    public static function snapshot(Appointment $appointment): array
    {
        return [
            'status' => $appointment->status,
            'date' => ($appointment->scheduled_date ?? $appointment->appointment_date)?->toDateString(),
            'time' => $appointment->appointment_time?->format('H:i'),
        ];
    }

    /**
     * Compare two appointment snapshots by field values rather than PHP array key order.
     *
     * MySQL 8 JSON columns canonicalize object keys by key length then lexicographically
     * (e.g. `date`, `time`, `status`), which causes PHP's `===` array comparison against
     * `['status', 'date', 'time']` to fail on Railway MySQL while passing on SQLite/MariaDB.
     */
    public static function snapshotsMatch(array $current, mixed $recorded): bool
    {
        if (! is_array($recorded)) {
            return false;
        }

        return ($current['status'] ?? null) === ($recorded['status'] ?? null)
            && ($current['date'] ?? null) === ($recorded['date'] ?? null)
            && ($current['time'] ?? null) === ($recorded['time'] ?? null);
    }

    public function record(Appointment $appointment, string $event): void
    {
        if (! config('messaging.appointment_events_enabled') || ! config('messaging.email_enabled')) {
            Log::info('Appointment email skipped.', [
                'appointment_id' => (int) $appointment->appointment_id,
                'event' => $event,
                'reason' => ! config('messaging.email_enabled') ? 'email_disabled' : 'appointment_events_disabled',
            ]);

            return;
        }
        $patient = $appointment->patient()->first();
        if (! $patient || $patient->clinic_id != $appointment->clinic_id) {
            return;
        }
        $recipient = PatientEmailResolver::resolve(
            $patient,
            $appointment->booked_by_account_id ? (int) $appointment->booked_by_account_id : null
        );
        if ($recipient === '') {
            Log::info('Appointment email skipped.', [
                'patient_id' => (int) $patient->patient_id,
                'appointment_id' => (int) $appointment->appointment_id,
                'event' => $event,
                'reason' => 'no_email_address',
            ]);

            return;
        }
        if (! CommunicationConsent::allows((int) $patient->patient_id, 'email')) {
            Log::info('Appointment email skipped.', [
                'patient_id' => (int) $patient->patient_id,
                'appointment_id' => (int) $appointment->appointment_id,
                'event' => $event,
                'reason' => 'email_consent_disabled',
            ]);

            return;
        }
        $policyError = app(DeliveryPolicy::class)->error('email', $recipient);
        if ($policyError !== null) {
            Log::warning('Appointment email skipped by delivery policy.', [
                'patient_id' => (int) $patient->patient_id,
                'appointment_id' => (int) $appointment->appointment_id,
                'event' => $event,
                'reason' => $policyError,
            ]);

            return;
        }
        // Include database defaults (for example appointment_time) in the queued snapshot.
        $appointment = $appointment->fresh();
        $snapshot = self::snapshot($appointment);
        if (! $snapshot['date']) {
            return;
        }
        $clinic = $appointment->clinic()->first();
        if (! $clinic) {
            return;
        }
        $body = 'Hello '.$patient->first_name.'. Your clinic appointment has been '.$event.'. Date: '.$snapshot['date'].'.';
        $timeText = $appointment->appointment_time?->format('g:i A');
        if ($timeText) {
            $body .= ' Time: '.$timeText.'.';
        }
        $body .= ' Please open your patient portal for appointment details or contact '.$clinic->name.' for assistance.';
        // Deliberately omit treatment/regimen details and cancellation reasons.
        $message = OutboundMessage::create([
            'clinic_id' => $appointment->clinic_id, 'patient_id' => $patient->patient_id,
            'appointment_id' => $appointment->appointment_id, 'channel' => 'email', 'purpose' => 'appointment_update',
            'provider' => DeliveryPolicy::emailProvider(), 'recipient' => $recipient, 'subject' => 'Clinic appointment update',
            'body' => $body, 'status' => 'queued', 'idempotency_key' => hash('sha256', Str::uuid()->toString()),
            'context' => ['event' => $event, 'snapshot' => $snapshot, 'expires_at' => now()->addDay()->toIso8601String()],
        ]);
        DeliverOutboundMessage::dispatch($message->id);
    }

    /**
     * Queue one consolidated next-dose schedule email when Form 3 records a dose or auto-schedules follow-up doses.
     *
     * @param  list<array{appointment: Appointment, period: string, resolved_date: \Carbon\CarbonInterface, drift_days: int, adjustment_reason: ?string}>  $createdFollowUps
     * @param  list<string>  $administeredDoseLabels
     */
    public function recordFollowUpSchedule(
        ?Patient $patient,
        ?Clinic $clinic,
        array $createdFollowUps,
        array $administeredDoseLabels = [],
        ?string $dedupeKey = null,
    ): ?OutboundMessage {
        if (! $patient || ! $clinic || $createdFollowUps === []) {
            return null;
        }
        if (! config('messaging.appointment_events_enabled') || ! config('messaging.email_enabled')) {
            Log::info('Follow-up schedule email skipped.', [
                'patient_id' => (int) $patient->patient_id,
                'clinic_id' => (int) $clinic->id,
                'reason' => ! config('messaging.email_enabled') ? 'email_disabled' : 'appointment_events_disabled',
            ]);

            return null;
        }

        /** @var Appointment $primaryAppt */
        $primaryAppt = $createdFollowUps[0]['appointment']->fresh();
        if (! $primaryAppt || $patient->clinic_id != $primaryAppt->clinic_id) {
            Log::warning('Follow-up schedule email skipped.', [
                'patient_id' => (int) $patient->patient_id,
                'clinic_id' => (int) $clinic->id,
                'appointment_id' => $primaryAppt?->appointment_id,
                'reason' => 'appointment_missing_or_clinic_mismatch',
            ]);

            return null;
        }

        $recipient = PatientEmailResolver::resolve(
            $patient,
            $primaryAppt->booked_by_account_id ? (int) $primaryAppt->booked_by_account_id : null
        );
        if ($recipient === '') {
            Log::info('Follow-up schedule email skipped.', [
                'patient_id' => (int) $patient->patient_id,
                'appointment_id' => (int) $primaryAppt->appointment_id,
                'bite_id' => $primaryAppt->bite_id,
                'reason' => 'no_email_address',
            ]);

            return null;
        }
        if (! CommunicationConsent::allows((int) $patient->patient_id, 'email')) {
            Log::info('Follow-up schedule email skipped.', [
                'patient_id' => (int) $patient->patient_id,
                'appointment_id' => (int) $primaryAppt->appointment_id,
                'bite_id' => $primaryAppt->bite_id,
                'reason' => 'email_consent_disabled',
            ]);

            return null;
        }
        $policyError = app(DeliveryPolicy::class)->error('email', $recipient);
        if ($policyError !== null) {
            Log::warning('Follow-up schedule email skipped by delivery policy.', [
                'patient_id' => (int) $patient->patient_id,
                'appointment_id' => (int) $primaryAppt->appointment_id,
                'bite_id' => $primaryAppt->bite_id,
                'reason' => $policyError,
            ]);

            return null;
        }

        $snapshot = self::snapshot($primaryAppt);
        if (! $snapshot['date']) {
            Log::warning('Follow-up schedule email skipped.', [
                'patient_id' => (int) $patient->patient_id,
                'appointment_id' => (int) $primaryAppt->appointment_id,
                'bite_id' => $primaryAppt->bite_id,
                'reason' => 'missing_appointment_date',
            ]);

            return null;
        }

        $scheduleParts = array_map(
            fn (array $item) => $item['period'].': '.$item['resolved_date']->format('M j, Y'),
            $createdFollowUps
        );
        $cleanDoseLabels = array_values(array_filter(array_map('trim', $administeredDoseLabels), fn (string $v) => $v !== ''));
        $dosePrefix = $cleanDoseLabels !== []
            ? 'Your '.implode(' & ', $cleanDoseLabels).' vaccination dose has been recorded. '
            : '';

        $body = 'Hello '.$patient->first_name.'. '.$dosePrefix.'Your next vaccination schedule has been set: '.implode('; ', $scheduleParts).'.';
        $timeText = $primaryAppt->appointment_time?->format('g:i A');
        if ($timeText) {
            $body .= ' Clinic arrival time: '.$timeText.'.';
        }
        $body .= ' Please open your patient portal for schedule details or contact '.$clinic->name.' for assistance.';

        $appointmentIds = array_map(fn (array $item) => (int) $item['appointment']->appointment_id, $createdFollowUps);

        $context = [
            'event' => 'follow_up_schedule',
            'bite_id' => $primaryAppt->bite_id ? (int) $primaryAppt->bite_id : null,
            'snapshot' => $snapshot,
            'follow_up_appointment_ids' => $appointmentIds,
            'administered_doses' => $cleanDoseLabels,
            'expires_at' => now()->addDay()->toIso8601String(),
        ];
        if ($dedupeKey !== null && $dedupeKey !== '') {
            $context['dedupe_key'] = $dedupeKey;
        }

        $message = OutboundMessage::create([
            'clinic_id' => $primaryAppt->clinic_id,
            'patient_id' => $patient->patient_id,
            'appointment_id' => $primaryAppt->appointment_id,
            'channel' => 'email',
            'purpose' => 'appointment_update',
            'provider' => DeliveryPolicy::emailProvider(),
            'recipient' => $recipient,
            'subject' => 'Your Next Dose Vaccination Schedule',
            'body' => $body,
            'status' => 'queued',
            'idempotency_key' => hash('sha256', Str::uuid()->toString()),
            'context' => $context,
        ]);

        DeliverOutboundMessage::dispatch($message->id);

        Log::info('Queued consolidated follow-up schedule email.', [
            'outbound_message_id' => (int) $message->id,
            'patient_id' => (int) $patient->patient_id,
            'appointment_id' => (int) $primaryAppt->appointment_id,
            'bite_id' => $primaryAppt->bite_id,
            'provider' => $message->provider,
        ]);

        return $message;
    }

    /**
     * Queue a vaccination completion email when the patient finishes their prescribed vaccine series.
     *
     * @param  list<string>  $administeredDoseLabels
     */
    public function recordVaccinationCompleted(
        ?Patient $patient,
        ?Clinic $clinic,
        ?BiteIncident $incident,
        ?int $bookedByAccountId = null,
        array $administeredDoseLabels = [],
    ): ?OutboundMessage {
        if (! $patient || ! $clinic || ! $incident) {
            return null;
        }
        if (! config('messaging.appointment_events_enabled') || ! config('messaging.email_enabled')) {
            Log::info('Vaccination completion email skipped.', [
                'patient_id' => (int) $patient->patient_id,
                'clinic_id' => (int) $clinic->id,
                'bite_id' => (int) $incident->bite_id,
                'reason' => ! config('messaging.email_enabled') ? 'email_disabled' : 'appointment_events_disabled',
            ]);

            return null;
        }
        if ($patient->clinic_id != $clinic->id || $incident->clinic_id != $clinic->id) {
            Log::warning('Vaccination completion email skipped.', [
                'patient_id' => (int) $patient->patient_id,
                'clinic_id' => (int) $clinic->id,
                'bite_id' => (int) $incident->bite_id,
                'reason' => 'clinic_mismatch',
            ]);

            return null;
        }

        $recipient = PatientEmailResolver::resolve($patient, $bookedByAccountId);
        if ($recipient === '') {
            Log::info('Vaccination completion email skipped.', [
                'patient_id' => (int) $patient->patient_id,
                'bite_id' => (int) $incident->bite_id,
                'reason' => 'no_email_address',
            ]);

            return null;
        }
        if (! CommunicationConsent::allows((int) $patient->patient_id, 'email')) {
            Log::info('Vaccination completion email skipped.', [
                'patient_id' => (int) $patient->patient_id,
                'bite_id' => (int) $incident->bite_id,
                'reason' => 'email_consent_disabled',
            ]);

            return null;
        }
        $policyError = app(DeliveryPolicy::class)->error('email', $recipient);
        if ($policyError !== null) {
            Log::warning('Vaccination completion email skipped by delivery policy.', [
                'patient_id' => (int) $patient->patient_id,
                'bite_id' => (int) $incident->bite_id,
                'reason' => $policyError,
            ]);

            return null;
        }

        $cleanDoseLabels = array_values(array_filter(array_map('trim', $administeredDoseLabels), fn (string $v) => $v !== ''));
        $dosePrefix = $cleanDoseLabels !== []
            ? 'Your '.implode(' & ', $cleanDoseLabels).' vaccination dose has been recorded. '
            : '';

        $body = 'Hello '.$patient->first_name.'. '.$dosePrefix
            .'Congratulations! You have successfully completed your rabies vaccination series at '.$clinic->name.'. '
            .'Please open your patient portal to view your updated digital vaccination card or contact '.$clinic->name.' for assistance.';

        $message = OutboundMessage::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'appointment_id' => null,
            'channel' => 'email',
            'purpose' => 'vaccination_completed',
            'provider' => DeliveryPolicy::emailProvider(),
            'recipient' => $recipient,
            'subject' => 'Vaccination Series Completed',
            'body' => $body,
            'status' => 'queued',
            'idempotency_key' => hash('sha256', Str::uuid()->toString()),
            'context' => [
                'event' => 'vaccination_completed',
                'bite_id' => (int) $incident->bite_id,
                'booked_by_account_id' => $bookedByAccountId,
                'administered_doses' => $cleanDoseLabels,
                'expires_at' => now()->addDay()->toIso8601String(),
            ],
        ]);

        DeliverOutboundMessage::dispatch($message->id);

        Log::info('Queued vaccination completion email.', [
            'outbound_message_id' => (int) $message->id,
            'patient_id' => (int) $patient->patient_id,
            'bite_id' => (int) $incident->bite_id,
            'provider' => $message->provider,
        ]);

        return $message;
    }
}
