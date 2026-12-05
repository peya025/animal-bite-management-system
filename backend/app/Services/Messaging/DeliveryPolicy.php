<?php

namespace App\Services\Messaging;

use App\Services\Messaging\Sms\SmsManager;

class DeliveryPolicy
{
    public static function emailProvider(?string $configuredProvider = null): string
    {
        if (app(EmailTransportInterface::class) instanceof BrevoEmailService) {
            return 'brevo';
        }

        return $configuredProvider ?: (string) config('mail.default');
    }

    public function mailerReady(?string $mailer = null): bool
    {
        return app(EmailTransportInterface::class)->configurationError($mailer) === null;
    }

    public function error(string $channel, string $recipient, ?string $provider = null): ?string
    {
        if ($channel === 'in_app') {
            return null;
        }
        if (! config("messaging.{$channel}_enabled")) {
            return 'channel_disabled';
        }
        if ($channel === 'email') {
            if (config('messaging.test_mode')) {
                $allowlist = array_map(
                    fn (string $entry) => strtolower(trim($entry)),
                    array_filter((array) config('messaging.test_recipients', []), 'is_string')
                );
                if (! in_array(strtolower(trim($recipient)), $allowlist, true)) {
                    return 'recipient_not_allowlisted';
                }
            }
            if (! filter_var($recipient, FILTER_VALIDATE_EMAIL)) {
                return 'invalid_email';
            }

            return app(EmailTransportInterface::class)->configurationError($provider);
        }
        try {
            $normalizedRecipient = SmsManager::normalize($recipient);
            if (config('messaging.test_mode') && ! $this->isSmsRecipientInList($normalizedRecipient, config('messaging.test_recipients', []))) {
                return 'recipient_not_allowlisted';
            }
            if (config('messaging.sms_test_mode', true) && ! $this->isSmsRecipientInList($normalizedRecipient, config('messaging.sms_test_recipients', []))) {
                return 'recipient_not_allowlisted';
            }
            $adapter = app(SmsManager::class)->provider($provider);
            if (! $adapter->configured()) {
                return 'provider_not_configured';
            }
            if ($adapter->capabilities()['simulated'] && app()->isProduction()) {
                return 'fake_provider_not_allowed';
            }
        } catch (\InvalidArgumentException) {
            return 'invalid_sms_configuration_or_recipient';
        }

        return null;
    }

    private function isSmsRecipientInList(string $normalizedRecipient, mixed $configured): bool
    {
        if (is_string($configured)) {
            $configured = array_filter(array_map('trim', explode(',', $configured)));
        }
        if (! is_array($configured)) {
            return false;
        }

        foreach ($configured as $entry) {
            if (! is_string($entry) || trim($entry) === '') {
                continue;
            }
            try {
                if (SmsManager::normalize($entry) === $normalizedRecipient) {
                    return true;
                }
            } catch (\InvalidArgumentException) {
                // Ignore non-SMS or malformed allowlist entries rather than failing open.
            }
        }

        return false;
    }

    public function availability(): array
    {
        $sms = false;
        try {
            $adapter = app(SmsManager::class)->provider();
            $sms = config('messaging.sms_enabled') && $adapter->configured()
                && ! (app()->isProduction() && $adapter->capabilities()['simulated']);
        } catch (\InvalidArgumentException) {
        }

        return ['sms' => $sms, 'email' => config('messaging.email_enabled') && $this->mailerReady(), 'in_app' => true];
    }
}
