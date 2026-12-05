<?php

namespace App\Console\Commands;

use App\Services\Messaging\BrevoEmailService;
use App\Services\Messaging\EmailTransportInterface;
use App\Services\Messaging\SmtpEmailService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Schema;

class DiagnoseEmail extends Command
{
    protected $signature = 'email:diagnose {--connect : Attempt an SMTP TLS handshake without sending (SMTP transport only)}';

    protected $description = 'Report email transport configuration status (never prints secrets)';

    public function handle(): int
    {
        $transport = app(EmailTransportInterface::class);
        $isBrevo   = $transport instanceof BrevoEmailService;
        $isSmtp    = $transport instanceof SmtpEmailService;

        $testMode = (bool) config('messaging.test_mode');
        $allowlistCount = count((array) config('messaging.test_recipients', []));
        $queueConn = (string) config('messaging.queue_connection', 'database');
        $queueName = (string) config('messaging.queue', 'notifications');

        $this->line('Active transport : '.($isBrevo ? 'Brevo HTTP API' : ($isSmtp ? 'SMTP (Symfony Mailer)' : get_class($transport))));
        $this->line('Email channel    : '.(config('messaging.email_enabled') ? 'enabled' : 'disabled'));
        $this->line('Appt events      : '.(config('messaging.appointment_events_enabled') ? 'enabled' : 'disabled'));
        $this->line('Recipient policy : '.($testMode ? "allowlist only ({$allowlistCount} recipient(s))" : 'live'));
        $this->line("Queue target     : {$queueConn} (queue: {$queueName})");

        if ($queueConn === 'database') {
            try {
                if (Schema::hasTable('jobs')) {
                    $pending = DB::table('jobs')->where('queue', $queueName)->count();
                    $this->line("Pending jobs     : {$pending} on '{$queueName}'");
                    if ($pending > 0) {
                        $this->warn("There are {$pending} unprocessed job(s) on queue '{$queueName}'. Verify the queue worker service (run-worker.sh) is running.");
                    }
                }
            } catch (\Throwable) {
                $this->warn('Pending jobs     : unavailable (database check failed)');
            }
        }

        if (! config('messaging.email_enabled')) {
            $this->warn('EMAIL_ENABLED is false — appointment and follow-up emails will be skipped.');
        }
        if ($testMode && $allowlistCount === 0) {
            $this->warn('MESSAGING_TEST_MODE is true with 0 MESSAGING_TEST_RECIPIENTS — all recipient emails will be blocked (recipient_not_allowlisted).');
        }

        // ── Transport-specific configuration check ──────────────────────────
        $error = $transport->configurationError();

        if ($isBrevo) {
            $this->line('Brevo config     : '.($error ?? 'ready'));
            $this->line('Sender email     : '.(empty(config('services.brevo.sender_email')) ? '(not set)' : '(set)'));
            $this->line('API key          : '.(empty(config('services.brevo.key')) ? '(not set)' : '(set)'));

            if ($error) {
                $this->error('Brevo transport is misconfigured: '.$error);

                return self::FAILURE;
            }

            $this->info('Brevo transport is ready. No network test available from the CLI — verify by sending a test invitation.');

            return self::SUCCESS;
        }

        if ($isSmtp) {
            $this->line('SMTP config      : '.($error ?? 'ready'));

            if ($error) {
                $this->error('SMTP transport is misconfigured: '.$error);

                return self::FAILURE;
            }

            if ($this->option('connect')) {
                try {
                    $symfonyTransport = Mail::mailer()->getSymfonyTransport();
                    $symfonyTransport->start();
                    $symfonyTransport->stop();
                    $this->info('TLS/authentication handshake succeeded. No email was sent; mailbox receipt not verified.');
                } catch (\Throwable $e) {
                    $this->error(app(SmtpEmailService::class)->failure($e)->error);

                    return self::FAILURE;
                }
            }

            $this->info('SMTP transport is ready.');

            return self::SUCCESS;
        }

        // Unknown transport — report the configuration error if any.
        $this->line('Config error     : '.($error ?? 'none'));
        $this->warn('Unknown transport class: '.get_class($transport));

        return $error ? self::FAILURE : self::SUCCESS;
    }
}
