<?php

namespace App\Services\Messaging;

use App\Models\Patient;

class PatientEmailResolver
{
    /**
     * Resolve the best deliverable email address for a patient.
     *
     * Prefers the patient chart's direct email, falling back to an active linked
     * mobile PatientAccount email (booking account -> verified primary self ->
     * any verified -> self -> any active linked account) without triggering
     * lazy-loading violations.
     */
    public static function resolve(?Patient $patient, ?int $bookedByAccountId = null): string
    {
        if (! $patient) {
            return '';
        }

        $direct = trim((string) $patient->email);
        if ($direct !== '') {
            return $direct;
        }

        $accounts = $patient->relationLoaded('accounts')
            ? $patient->accounts
            : $patient->accounts()->get();

        $active = $accounts->filter(
            fn ($account) => (bool) $account->is_active
                && ($account->pivot?->status ?? null) !== 'rejected'
                && trim((string) $account->email) !== ''
        );

        if ($active->isEmpty()) {
            return '';
        }

        if ($bookedByAccountId !== null) {
            $booked = $active->first(fn ($account) => (int) $account->id === $bookedByAccountId);
            if ($booked) {
                return trim((string) $booked->email);
            }
        }

        $verified = $active->filter(fn ($account) => ($account->pivot?->status ?? null) === 'verified');

        $chosen = $verified->first(fn ($account) => (bool) ($account->pivot?->is_primary ?? false) && ($account->pivot?->relationship ?? null) === 'self')
            ?? $verified->first()
            ?? $active->first(fn ($account) => ($account->pivot?->relationship ?? null) === 'self')
            ?? $active->first();

        return $chosen ? trim((string) $chosen->email) : '';
    }
}
