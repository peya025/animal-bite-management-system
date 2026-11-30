<?php

namespace Tests\Feature;

use App\Jobs\DeliverOutboundMessage;
use App\Models\Appointment;
use App\Models\BiteIncident;
use App\Models\Clinic;
use App\Models\OutboundMessage;
use App\Models\Patient;
use App\Models\PatientAccount;
use App\Models\TreatmentPlan;
use App\Models\TreatmentRecord;
use App\Models\User;
use App\Services\AppointmentReminderService;
use App\Services\Messaging\OutboundDelivery;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Illuminate\Validation\ValidationException;
use Tests\ConfiguresTestEmail;
use Tests\TestCase;

class SmsReminderTestEndpointTest extends TestCase
{
    use ConfiguresTestEmail;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->configureTestEmail();
        Queue::fake();
        Http::preventStrayRequests();

        config([
            'messaging.sms_enabled' => true,
            'messaging.email_enabled' => true,
            'messaging.test_mode' => true,
            'messaging.test_recipients' => ['+639171234567'],
            'messaging.sms_test_mode' => true,
            'messaging.sms_test_recipients' => ['09171234567'],
            'messaging.sms_provider' => 'unisms',
            'messaging.unisms.api_key' => 'test-unisms-key',
            'messaging.unisms.sender_id' => 'Unisoft',
            'messaging.reminders.timezone' => 'Asia/Manila',
            'messaging.reminders.advance_days' => [1, 2, 3],
        ]);
    }

    private function createTestContext(
        int $dateOffsetDays = -1,
        string $appointmentStatus = 'scheduled',
        bool $smsConsent = true,
        ?string $contactNumber = '09171234567',
        ?string $episodeStatus = null,
        ?string $planStatus = 'approved',
        ?int $doseNumber = 3
    ): array {
        $tz = config('messaging.reminders.timezone', 'Asia/Manila');
        $scheduledDate = today($tz)->addDays($dateOffsetDays);

        $clinic = Clinic::create([
            'name' => 'Tagoloan ABTC',
            'contact_number' => '09170001111',
        ]);

        $staff = User::factory()->create([
            'clinic_id' => $clinic->id,
            'role' => 'admin',
            'is_active' => true,
        ]);

        $patient = Patient::create([
            'clinic_id' => $clinic->id,
            'patient_number' => 'PT-SMSTEST-'.uniqid(),
            'first_name' => 'Test',
            'last_name' => 'Patient',
            'gender' => 'female',
            'contact_number' => $contactNumber ?? '',
            'email' => 'test.patient@example.test',
        ]);

        DB::table('communication_preferences')->insert([
            'patient_id' => $patient->patient_id,
            'sms' => $smsConsent,
            'email' => true,
            'recorded_by' => $staff->id,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $biteId = null;
        if ($episodeStatus !== null) {
            $incident = BiteIncident::create([
                'clinic_id' => $clinic->id,
                'patient_id' => $patient->patient_id,
                'case_number' => 'BC-SMSTEST-'.uniqid(),
                'episode_number' => 1,
                'episode_type' => 'primary',
                'bite_date' => today($tz)->subDays(5)->toDateString(),
                'bite_date_is_provisional' => false,
                'bite_place' => 'Poblacion, Tagoloan',
                'severity' => 'moderate',
                'animal_type' => 'dog',
                'animal_status' => 'owned',
                'status' => $episodeStatus,
                'created_by' => $staff->id,
            ]);

            if ($planStatus !== null) {
                TreatmentPlan::create([
                    'clinic_id' => $clinic->id,
                    'bite_id' => $incident->bite_id,
                    'patient_id' => $patient->patient_id,
                    'plan_type' => 'full_pep',
                    'status' => $planStatus,
                    'approved_by' => $staff->id,
                    'approved_at' => now(),
                ]);
            }

            $biteId = $incident->bite_id;
        }

        $appointment = Appointment::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => $biteId,
            'scheduled_date' => $scheduledDate,
            'appointment_date' => $scheduledDate,
            'appointment_type' => 'vaccination',
            'dose_number' => $doseNumber,
            'status' => $appointmentStatus,
        ]);

        return [$clinic, $staff, $patient, $appointment];
    }

    public function test_patient_without_linked_portal_account_can_queue_sms_test_reminder_for_advance_same_day_and_recall(): void
    {
        $scenarios = [
            ['offset' => 2, 'expected_purpose' => 'advance'],
            ['offset' => 0, 'expected_purpose' => 'same_day'],
            ['offset' => -1, 'expected_purpose' => 'recall'],
        ];

        foreach ($scenarios as $scenario) {
            [, $staff, $patient, $appointment] = $this->createTestContext(dateOffsetDays: $scenario['offset']);
            $this->assertCount(0, $patient->accounts);

            $this->actingAs($staff);

            $response = $this->postJson("/api/appointments/{$appointment->appointment_id}/test-sms-reminder");

            $response->assertOk()
                ->assertJsonPath('delivery_state', 'queued')
                ->assertJsonPath('result.success', true)
                ->assertJsonPath('result.purpose', $scenario['expected_purpose'])
                ->assertJsonPath('result.channels_dispatched', ['sms'])
                ->assertJsonPath('result.channel_results.sms.status', 'queued')
                ->assertJsonPath('result.channel_results.sms.reused', false);

            $this->assertStringContainsString('not yet confirmed', (string) $response->json('message'));

            $messageId = $response->json('result.channel_results.sms.message_id');
            $message = OutboundMessage::findOrFail($messageId);
            $this->assertSame('sms', $message->channel);
            $this->assertSame($scenario['expected_purpose'], $message->purpose);
            $this->assertSame('unisms', $message->provider);
            $this->assertSame('queued', $message->status);
            $this->assertTrue((bool) ($message->context['is_test'] ?? false));

            Queue::assertPushed(DeliverOutboundMessage::class, fn ($job) => $job->messageId === $message->id);
        }

        Http::assertNothingSent();
    }

    public function test_both_test_mode_flags_are_required_and_disabled_sms_test_mode_rejects_request(): void
    {
        [, $staff, , $appointment] = $this->createTestContext(dateOffsetDays: -1);
        $this->actingAs($staff);

        // Case 1: messaging.sms_test_mode is false
        config(['messaging.test_mode' => true, 'messaging.sms_test_mode' => false]);
        $this->postJson("/api/appointments/{$appointment->appointment_id}/test-sms-reminder")
            ->assertForbidden()
            ->assertJsonPath('delivery_state', 'rejected')
            ->assertJsonPath('result.success', false)
            ->assertJsonStructure(['result' => ['errors' => ['test_mode']]]);

        // Case 2: messaging.test_mode is false
        config(['messaging.test_mode' => false, 'messaging.sms_test_mode' => true]);
        $this->postJson("/api/appointments/{$appointment->appointment_id}/test-sms-reminder")
            ->assertForbidden()
            ->assertJsonPath('result.success', false)
            ->assertJsonStructure(['result' => ['errors' => ['test_mode']]]);

        // Case 3: both flags are false
        config(['messaging.test_mode' => false, 'messaging.sms_test_mode' => false]);
        $this->postJson("/api/appointments/{$appointment->appointment_id}/test-sms-reminder")
            ->assertForbidden()
            ->assertJsonPath('result.success', false);

        $this->assertDatabaseCount('outbound_messages', 0);
        Queue::assertNothingPushed();
        Http::assertNothingSent();
    }

    public function test_only_sms_channel_is_permitted(): void
    {
        [, $staff, , $appointment] = $this->createTestContext(dateOffsetDays: 0);
        $this->actingAs($staff);

        foreach (['email', 'in_app', 'all'] as $disallowedChannel) {
            $this->postJson("/api/appointments/{$appointment->appointment_id}/test-sms-reminder", [
                'channel' => $disallowedChannel,
            ])->assertUnprocessable()
                ->assertJsonValidationErrors(['channel']);
        }

        // A fresh admin user tests additional disallowed channels + explicit channel=sms without hitting throttle:3,1
        $staff2 = User::factory()->create([
            'clinic_id' => $staff->clinic_id,
            'role' => 'admin',
            'is_active' => true,
        ]);
        $this->actingAs($staff2);

        foreach (['fcm', 'push'] as $disallowedChannel) {
            $this->postJson("/api/appointments/{$appointment->appointment_id}/test-sms-reminder", [
                'channel' => $disallowedChannel,
            ])->assertUnprocessable()
                ->assertJsonValidationErrors(['channel']);
        }

        $this->assertDatabaseCount('outbound_messages', 0);
        Queue::assertNothingPushed();

        $this->postJson("/api/appointments/{$appointment->appointment_id}/test-sms-reminder", [
            'channel' => 'sms',
        ])->assertOk()
            ->assertJsonPath('result.channels_dispatched', ['sms']);
    }

    public function test_missing_or_invalid_sms_recipient_is_rejected(): void
    {
        [, $staff1, , $missingPhoneAppt] = $this->createTestContext(contactNumber: '');
        $this->actingAs($staff1);

        $this->postJson("/api/appointments/{$missingPhoneAppt->appointment_id}/test-sms-reminder")
            ->assertUnprocessable()
            ->assertJsonPath('result.success', false)
            ->assertJsonPath('result.errors.sms', 'recipient_missing');

        [, $staff2, , $invalidPhoneAppt] = $this->createTestContext(contactNumber: 'not-a-valid-phone');
        $this->actingAs($staff2);

        $this->postJson("/api/appointments/{$invalidPhoneAppt->appointment_id}/test-sms-reminder")
            ->assertUnprocessable()
            ->assertJsonPath('result.success', false)
            ->assertJsonPath('result.errors.sms', 'invalid_mobile_number');

        $this->assertDatabaseCount('outbound_messages', 0);
        Queue::assertNothingPushed();
    }

    public function test_sms_consent_is_enforced(): void
    {
        [, $staff, , $appointment] = $this->createTestContext(smsConsent: false);
        $this->actingAs($staff);

        $this->postJson("/api/appointments/{$appointment->appointment_id}/test-sms-reminder")
            ->assertUnprocessable()
            ->assertJsonPath('result.success', false)
            ->assertJsonPath('result.errors.sms', 'communication_consent_required');

        $this->assertDatabaseCount('outbound_messages', 0);
        Queue::assertNothingPushed();
    }

    public function test_configured_allowlist_is_enforced(): void
    {
        [, $staff, , $appointment] = $this->createTestContext(contactNumber: '09189998888');
        $this->actingAs($staff);

        $this->postJson("/api/appointments/{$appointment->appointment_id}/test-sms-reminder")
            ->assertUnprocessable()
            ->assertJsonPath('result.success', false)
            ->assertJsonPath('result.errors.sms', 'recipient_not_allowlisted');

        // Even if in messaging.test_recipients, missing from messaging.sms_test_recipients still blocks
        config(['messaging.test_recipients' => ['+639189998888'], 'messaging.sms_test_recipients' => ['+639171234567']]);
        $this->postJson("/api/appointments/{$appointment->appointment_id}/test-sms-reminder")
            ->assertUnprocessable()
            ->assertJsonPath('result.success', false)
            ->assertJsonPath('result.errors.sms', 'recipient_not_allowlisted');

        $this->assertDatabaseCount('outbound_messages', 0);
        Queue::assertNothingPushed();
    }

    public function test_appointment_belonging_to_another_clinic_returns_404(): void
    {
        [, $staffClinicA] = $this->createTestContext();
        [, , , $appointmentClinicB] = $this->createTestContext();

        $this->actingAs($staffClinicA);

        $this->postJson("/api/appointments/{$appointmentClinicB->appointment_id}/test-sms-reminder")
            ->assertNotFound();

        $this->assertDatabaseCount('outbound_messages', 0);
        Queue::assertNothingPushed();
    }

    public function test_ineligible_appointments_cannot_receive_test_reminders(): void
    {
        // 1. Cancelled appointment
        [, $staff1, , $cancelled] = $this->createTestContext(dateOffsetDays: 0, appointmentStatus: 'cancelled');
        $this->actingAs($staff1);
        $this->postJson("/api/appointments/{$cancelled->appointment_id}/test-sms-reminder")
            ->assertUnprocessable()
            ->assertJsonPath('result.errors.appointment', 'Appointment is not eligible for this reminder.');

        // 2. Future appointment outside advance-day window (+10 days)
        [, $staff2, , $tooFar] = $this->createTestContext(dateOffsetDays: 10, appointmentStatus: 'scheduled');
        $this->actingAs($staff2);
        $this->postJson("/api/appointments/{$tooFar->appointment_id}/test-sms-reminder")
            ->assertUnprocessable()
            ->assertJsonPath('result.errors.appointment', 'Appointment is not eligible for this reminder.');

        // 3. Episode ineligible (completed episode)
        [, $staff3, , $closedEpisode] = $this->createTestContext(dateOffsetDays: 0, episodeStatus: 'completed');
        $this->actingAs($staff3);
        $this->postJson("/api/appointments/{$closedEpisode->appointment_id}/test-sms-reminder")
            ->assertUnprocessable()
            ->assertJsonPath('result.errors.appointment', 'Appointment is not eligible for this reminder.');

        // 4. Dose already administered
        [$clinic4, $staff4, $patient4, $completedDose] = $this->createTestContext(dateOffsetDays: 0, episodeStatus: 'active');
        TreatmentRecord::create([
            'clinic_id' => $clinic4->id,
            'patient_id' => $patient4->patient_id,
            'bite_id' => $completedDose->bite_id,
            'appointment_id' => $completedDose->appointment_id,
            'dose_number' => $completedDose->dose_number,
            'treatment_date' => today(),
            'status' => 'completed',
        ]);
        $this->actingAs($staff4);
        $this->postJson("/api/appointments/{$completedDose->appointment_id}/test-sms-reminder")
            ->assertUnprocessable()
            ->assertJsonPath('result.errors.appointment', 'Appointment is not eligible for this reminder.');

        $this->assertDatabaseCount('outbound_messages', 0);
        Queue::assertNothingPushed();
    }

    public function test_duplicate_requests_reuse_outbound_message_and_use_separate_test_idempotency_key(): void
    {
        [, $staff, , $appointment] = $this->createTestContext(dateOffsetDays: -1);
        $this->actingAs($staff);

        $first = $this->postJson("/api/appointments/{$appointment->appointment_id}/test-sms-reminder")
            ->assertOk()
            ->assertJsonPath('result.channel_results.sms.reused', false);

        $second = $this->postJson("/api/appointments/{$appointment->appointment_id}/test-sms-reminder")
            ->assertOk()
            ->assertJsonPath('result.channel_results.sms.reused', true);

        $this->assertDatabaseCount('outbound_messages', 1);
        $this->assertSame(
            $first->json('result.channel_results.sms.message_id'),
            $second->json('result.channel_results.sms.message_id')
        );

        $testMessage = OutboundMessage::firstOrFail();
        $date = $appointment->scheduled_date ?? $appointment->appointment_date;
        $baseKeyPayload = implode('|', [
            $appointment->clinic_id,
            $appointment->appointment_id,
            $date->toDateString(),
            'dose:'.$appointment->dose_number,
            'recall',
            'day_1',
            'sms',
        ]);
        $this->assertSame(hash('sha256', 'test|'.$baseKeyPayload), $testMessage->idempotency_key);
        $this->assertNotSame(hash('sha256', $baseKeyPayload), $testMessage->idempotency_key);

        // Normal SMS reminder uses non-test key and does not collide with test message
        $normalResult = app(AppointmentReminderService::class)->sendRecallAlert($appointment, 'sms', $staff->id);
        $this->assertTrue($normalResult['success']);
        $this->assertDatabaseCount('outbound_messages', 2);

        $normalMessage = OutboundMessage::whereKeyNot($testMessage->id)->firstOrFail();
        $this->assertSame(hash('sha256', $baseKeyPayload), $normalMessage->idempotency_key);
        $this->assertFalse((bool) ($normalMessage->context['is_test'] ?? false));
    }

    public function test_sms_test_message_sets_is_test_context_and_does_not_increment_reminder_sent_count(): void
    {
        Http::fake([
            '*unismsapi.com/api/sms' => Http::response([
                'message' => ['reference_id' => 'msg_unisms_test_1', 'status' => 'pending'],
            ], 201),
        ]);

        [, $staff, , $appointment] = $this->createTestContext(dateOffsetDays: 0);
        $this->assertSame(0, (int) $appointment->reminder_sent_count);
        $this->assertNull($appointment->last_reminded_at);

        $this->actingAs($staff);

        $response = $this->postJson("/api/appointments/{$appointment->appointment_id}/test-sms-reminder")
            ->assertOk()
            ->assertJsonPath('delivery_state', 'queued');

        $message = OutboundMessage::findOrFail($response->json('result.channel_results.sms.message_id'));
        $this->assertTrue((bool) ($message->context['is_test'] ?? false));

        // Simulate worker delivery using faked UniSMS response
        app(OutboundDelivery::class)->deliver($message->id);

        $this->assertSame('accepted', $message->fresh()->status);
        $this->assertSame('msg_unisms_test_1', $message->fresh()->provider_message_id);
        Http::assertSentCount(1);

        // Reminder counter and last_reminded_at must NOT be modified for test messages
        $appointment->refresh();
        $this->assertSame(0, (int) $appointment->reminder_sent_count);
        $this->assertNull($appointment->last_reminded_at);
    }

    public function test_existing_fcm_account_id_1_test_restrictions_remain_unchanged(): void
    {
        [, , $patient, $appointment] = $this->createTestContext(dateOffsetDays: -1);

        // 1. Existing $isTest = true still prohibits SMS channel
        try {
            app(AppointmentReminderService::class)->sendRecallAlert($appointment, 'sms', isTest: true);
            $this->fail('Expected ValidationException when calling sendRecallAlert with channel=sms and isTest=true');
        } catch (ValidationException $e) {
            $this->assertArrayHasKey('channel', $e->errors());
        }

        // 2. Existing $isTest = true still requires Patient Account ID 1
        PatientAccount::create([
            'name' => 'Account One Placeholder',
            'email' => 'account.one@example.test',
            'password' => bcrypt('test-password'),
            'is_active' => true,
        ]);
        $nonAccountOne = PatientAccount::create([
            'name' => 'Non-Test Account',
            'email' => 'non.account.one@example.test',
            'password' => bcrypt('test-password'),
            'is_active' => true,
        ]);
        $this->assertNotSame(1, (int) $nonAccountOne->id);
        $patient->accounts()->attach($nonAccountOne->id, [
            'relationship' => 'self',
            'is_primary' => true,
            'status' => 'verified',
        ]);

        $res = app(AppointmentReminderService::class)->sendRecallAlert($appointment, 'in_app', isTest: true);
        $this->assertFalse($res['success']);
        $this->assertStringContainsString('Patient Account ID 1', (string) ($res['errors']['account'] ?? ''));
        $this->assertDatabaseCount('outbound_messages', 0);
    }

    public function test_duplicate_worker_attempt_cannot_send_same_sms_twice_while_processing(): void
    {
        [, $staff, , $appointment] = $this->createTestContext(dateOffsetDays: 0);
        $this->actingAs($staff);

        $response = $this->postJson("/api/appointments/{$appointment->appointment_id}/test-sms-reminder")
            ->assertOk()
            ->assertJsonPath('delivery_state', 'queued')
            ->assertJsonPath('result.success', true)
            ->assertJsonPath('result.channel_results.sms.status', 'queued');

        $messageId = (int) $response->json('result.channel_results.sms.message_id');
        $this->assertGreaterThan(0, $messageId);

        $secondWorkerAttempted = false;

        Http::fake([
            '*unismsapi.com/api/sms' => function () use ($messageId, &$secondWorkerAttempted) {
                $this->assertSame('processing', OutboundMessage::findOrFail($messageId)->status);

                if (! $secondWorkerAttempted) {
                    $secondWorkerAttempted = true;
                    // Simulate a concurrent worker attempting to deliver the same message while in-flight
                    app(OutboundDelivery::class)->deliver($messageId);
                }

                return Http::response([
                    'message' => ['reference_id' => 'msg_unisms_atomic_1', 'status' => 'pending'],
                ], 201);
            },
        ]);

        app(OutboundDelivery::class)->deliver($messageId);

        $this->assertTrue($secondWorkerAttempted);
        $message = OutboundMessage::findOrFail($messageId);
        $this->assertSame('accepted', $message->status);
        $this->assertSame('msg_unisms_atomic_1', $message->provider_message_id);
        Http::assertSentCount(1);
    }

    private function queueSmsTestMessage(int $dateOffsetDays = 0): array
    {
        [$clinic, $staff, $patient, $appointment] = $this->createTestContext(dateOffsetDays: $dateOffsetDays);
        $this->actingAs($staff);

        $response = $this->postJson("/api/appointments/{$appointment->appointment_id}/test-sms-reminder")
            ->assertOk()
            ->assertJsonPath('delivery_state', 'queued')
            ->assertJsonPath('result.success', true);

        $message = OutboundMessage::findOrFail((int) $response->json('result.channel_results.sms.message_id'));

        return [$clinic, $staff, $patient, $appointment, $message];
    }

    public function test_reused_processing_message_reports_processing_delivery_state(): void
    {
        [, $staff, , $appointment, $message] = $this->queueSmsTestMessage();

        $message->update(['status' => 'processing']);

        $this->actingAs($staff);
        $response = $this->postJson("/api/appointments/{$appointment->appointment_id}/test-sms-reminder")
            ->assertOk()
            ->assertJsonPath('delivery_state', 'processing')
            ->assertJsonPath('result.success', true)
            ->assertJsonPath('result.channel_results.sms.status', 'processing')
            ->assertJsonPath('result.channel_results.sms.reused', true);

        $this->assertStringContainsString('not confirmed', (string) $response->json('message'));
        $this->assertDatabaseCount('outbound_messages', 1);
        Http::assertNothingSent();
    }

    public function test_authentication_and_admin_only_authorization_are_enforced(): void
    {
        [$clinic, $admin, , $appointment] = $this->createTestContext(dateOffsetDays: 0);
        [, $otherClinicAdmin] = $this->createTestContext(dateOffsetDays: 0);

        // 1. Unauthenticated request receives HTTP 401
        $this->postJson("/api/appointments/{$appointment->appointment_id}/test-sms-reminder")
            ->assertUnauthorized();

        // 2. Disallowed staff roles receive HTTP 403
        foreach (['treatment', 'registration', 'triage'] as $role) {
            $nonAdmin = User::factory()->create([
                'clinic_id' => $clinic->id,
                'role' => $role,
                'is_active' => true,
            ]);
            $this->actingAs($nonAdmin);

            $this->postJson("/api/appointments/{$appointment->appointment_id}/test-sms-reminder")
                ->assertForbidden();
        }

        // 3. Authenticated patient portal account receives HTTP 403
        $patientAccount = PatientAccount::create([
            'name' => 'Portal Patient',
            'email' => 'portal.patient@example.test',
            'password' => bcrypt('test-password'),
            'is_active' => true,
        ]);
        $this->actingAs($patientAccount);
        $this->postJson("/api/appointments/{$appointment->appointment_id}/test-sms-reminder")
            ->assertForbidden();

        // 4. Administrator from another clinic still receives HTTP 404 (clinic isolation)
        $this->actingAs($otherClinicAdmin);
        $this->postJson("/api/appointments/{$appointment->appointment_id}/test-sms-reminder")
            ->assertNotFound();

        $this->assertDatabaseCount('outbound_messages', 0);

        // 5. Same-clinic administrator succeeds
        $this->actingAs($admin);
        $this->postJson("/api/appointments/{$appointment->appointment_id}/test-sms-reminder")
            ->assertOk()
            ->assertJsonPath('delivery_state', 'queued');
    }

    public function test_rate_limiting_blocks_fourth_request_within_one_minute(): void
    {
        [, $admin, , $appointment] = $this->createTestContext(dateOffsetDays: 0);
        $this->actingAs($admin);

        // First 3 requests within 1 minute are permitted by throttle:3,1
        for ($i = 0; $i < 3; $i++) {
            $this->postJson("/api/appointments/{$appointment->appointment_id}/test-sms-reminder")
                ->assertOk();
        }

        // 4th request within the same minute is rate-limited
        $this->postJson("/api/appointments/{$appointment->appointment_id}/test-sms-reminder")
            ->assertStatus(429);

        $this->assertDatabaseCount('outbound_messages', 1);
        Http::assertNothingSent();
    }

    public function test_missing_provider_configuration_and_disabled_sms_channel_are_rejected(): void
    {
        [, $admin1, , $appt1] = $this->createTestContext(dateOffsetDays: 0);
        $this->actingAs($admin1);

        // Missing UniSMS API key
        config(['messaging.unisms.api_key' => '']);
        $this->postJson("/api/appointments/{$appt1->appointment_id}/test-sms-reminder")
            ->assertUnprocessable()
            ->assertJsonPath('delivery_state', 'rejected')
            ->assertJsonPath('result.success', false)
            ->assertJsonPath('result.errors.sms', 'provider_not_configured');

        // Missing UniSMS sender ID
        config(['messaging.unisms.api_key' => 'test-unisms-key', 'messaging.unisms.sender_id' => '']);
        $this->postJson("/api/appointments/{$appt1->appointment_id}/test-sms-reminder")
            ->assertUnprocessable()
            ->assertJsonPath('delivery_state', 'rejected')
            ->assertJsonPath('result.success', false)
            ->assertJsonPath('result.errors.sms', 'provider_not_configured');

        // Disabled SMS channel
        config(['messaging.unisms.sender_id' => 'Unisoft', 'messaging.sms_enabled' => false]);
        $this->postJson("/api/appointments/{$appt1->appointment_id}/test-sms-reminder")
            ->assertUnprocessable()
            ->assertJsonPath('delivery_state', 'rejected')
            ->assertJsonPath('result.success', false)
            ->assertJsonPath('result.errors.sms', 'channel_disabled');

        $this->assertDatabaseCount('outbound_messages', 0);
        Queue::assertNothingPushed();
        Http::assertNothingSent();
    }

    public function test_delivery_time_revalidation_skips_when_sms_consent_revoked_after_queueing(): void
    {
        Http::fake();
        [, , $patient, , $message] = $this->queueSmsTestMessage();

        DB::table('communication_preferences')
            ->where('patient_id', $patient->patient_id)
            ->update(['sms' => false]);

        app(OutboundDelivery::class)->deliver($message->id);

        $this->assertSame('skipped', $message->fresh()->status);
        $this->assertSame('consent_or_contact_changed', $message->fresh()->error_code);
        Http::assertNothingSent();
    }

    public function test_delivery_time_revalidation_skips_when_patient_contact_changed_after_queueing(): void
    {
        Http::fake();
        [, , $patient, , $message] = $this->queueSmsTestMessage();

        $patient->update(['contact_number' => '09189998888']);

        app(OutboundDelivery::class)->deliver($message->id);

        $this->assertSame('skipped', $message->fresh()->status);
        $this->assertSame('consent_or_contact_changed', $message->fresh()->error_code);
        Http::assertNothingSent();
    }

    public function test_delivery_time_revalidation_skips_when_recipient_removed_from_sms_allowlist_after_queueing(): void
    {
        Http::fake();
        [, , , , $message] = $this->queueSmsTestMessage();

        config(['messaging.sms_test_recipients' => ['+639190000000']]);

        app(OutboundDelivery::class)->deliver($message->id);

        $this->assertSame('skipped', $message->fresh()->status);
        $this->assertSame('recipient_not_allowlisted', $message->fresh()->error_code);
        Http::assertNothingSent();
    }

    public function test_delivery_time_revalidation_skips_when_appointment_cancelled_after_queueing(): void
    {
        Http::fake();
        [, , , $appointment, $message] = $this->queueSmsTestMessage();

        $appointment->update(['status' => 'cancelled']);

        app(OutboundDelivery::class)->deliver($message->id);

        $this->assertSame('skipped', $message->fresh()->status);
        $this->assertSame('appointment_changed_or_message_expired', $message->fresh()->error_code);
        Http::assertNothingSent();
    }

    public function test_messaging_test_recipients_normalizes_local_ph_mobile_numbers_for_sms(): void
    {
        [, $admin, , $appointment] = $this->createTestContext(dateOffsetDays: 0, contactNumber: '09171234567');
        $this->actingAs($admin);

        // Local PH format (0917 123 4567) mixed with an email entry in MESSAGING_TEST_RECIPIENTS
        config([
            'messaging.test_recipients' => ['staff@example.test', '0917 123 4567'],
            'messaging.sms_test_recipients' => ['09171234567'],
        ]);

        $this->postJson("/api/appointments/{$appointment->appointment_id}/test-sms-reminder")
            ->assertOk()
            ->assertJsonPath('delivery_state', 'queued')
            ->assertJsonPath('result.success', true);

        // Non-matching email-only list still blocks SMS
        [, $admin2, , $appointment2] = $this->createTestContext(dateOffsetDays: 0, contactNumber: '09171234567');
        $this->actingAs($admin2);
        config(['messaging.test_recipients' => ['staff@example.test']]);

        $this->postJson("/api/appointments/{$appointment2->appointment_id}/test-sms-reminder")
            ->assertUnprocessable()
            ->assertJsonPath('result.errors.sms', 'recipient_not_allowlisted');

        Http::assertNothingSent();
    }
}
