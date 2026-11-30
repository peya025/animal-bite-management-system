<?php

namespace App\Services\Messaging;

use Illuminate\Support\Facades\DB;

class CommunicationConsent
{
    /**
     * Whether clinical SMS/email reminders are enabled by default when no
     * explicit communication_preferences row exists for a patient.
     *
     * 'opt_out' (default): missing row => allowed; explicit false => blocked.
     * 'opt_in':            missing row => blocked; explicit true  => allowed.
     */
    public static function isOptOutByDefault(): bool
    {
        return strtolower(trim((string) config('messaging.default_consent', 'opt_out'))) !== 'opt_in';
    }

    /**
     * Determine whether a patient may receive messages on the given channel.
     */
    public static function allows(int $patientId, string $channel, ?object $preferences = null): bool
    {
        if ($channel === 'in_app') {
            return true;
        }

        if (! in_array($channel, ['sms', 'email'], true)) {
            return false;
        }

        $record = $preferences ?? DB::table('communication_preferences')
            ->where('patient_id', $patientId)
            ->first();

        if ($record === null) {
            return self::isOptOutByDefault();
        }

        return (bool) ($record->{$channel} ?? false);
    }

    /**
     * Return the effective preferences payload for API/UI consumers.
     *
     * @return array{
     *     patient_id: int,
     *     sms: bool,
     *     email: bool,
     *     is_default: bool,
     *     default_consent: string,
     *     recorded_by: ?int,
     *     updated_at: mixed
     * }
     */
    public static function effectivePreferences(int $patientId): array
    {
        $record = DB::table('communication_preferences')
            ->where('patient_id', $patientId)
            ->first();

        $defaultAllowed = self::isOptOutByDefault();
        $defaultConsent = $defaultAllowed ? 'opt_out' : 'opt_in';

        if ($record === null) {
            return [
                'patient_id' => $patientId,
                'sms' => $defaultAllowed,
                'email' => $defaultAllowed,
                'is_default' => true,
                'default_consent' => $defaultConsent,
                'recorded_by' => null,
                'updated_at' => null,
            ];
        }

        return [
            'patient_id' => $patientId,
            'sms' => (bool) $record->sms,
            'email' => (bool) $record->email,
            'is_default' => false,
            'default_consent' => $defaultConsent,
            'recorded_by' => $record->recorded_by !== null ? (int) $record->recorded_by : null,
            'updated_at' => $record->updated_at,
        ];
    }
}
