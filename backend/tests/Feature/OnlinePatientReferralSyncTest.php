<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\BiteIncident;
use App\Models\Clinic;
use App\Models\Notification;
use App\Models\Patient;
use App\Models\PatientAccount;
use App\Models\Role;
use App\Models\TreatmentRecord;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class OnlinePatientReferralSyncTest extends TestCase
{
    use RefreshDatabase;

    private function createDoctor(Clinic $clinic): User
    {
        $doctor = User::create([
            'name' => 'Dr. Maria Santos',
            'email' => fake()->unique()->safeEmail(),
            'password' => bcrypt('password123'),
            'clinic_id' => $clinic->id,
            'role' => 'triage',
            'is_active' => true,
        ]);

        $role = Role::firstOrCreate(['slug' => 'triage'], [
            'name' => 'triage',
            'display_name' => 'Doctor / Triage',
            'default_route' => '/queue',
        ]);
        $doctor->roles()->attach($role->id, ['assigned_at' => now()]);

        return $doctor;
    }

    public function test_doctor_form2_referral_syncs_mobile_history_notifications_and_digital_card(): void
    {
        $clinic = Clinic::create([
            'name' => 'Tagoloan Animal Bite Treatment Center',
            'municipality' => 'Tagoloan',
            'province' => 'Misamis Oriental',
            'contact_number' => '(088) 567-1234',
        ]);
        $doctor = $this->createDoctor($clinic);

        $account = PatientAccount::create([
            'name' => 'Juan Dela Cruz',
            'email' => fake()->unique()->safeEmail(),
            'password' => 'password123',
            'is_active' => true,
        ]);

        $patient = Patient::create([
            'clinic_id' => $clinic->id,
            'first_name' => 'Juan',
            'last_name' => 'Dela Cruz',
            'gender' => 'male',
            'date_of_birth' => '1995-05-15',
            'address' => 'Poblacion, Tagoloan',
            'contact_number' => '09171234567',
        ]);

        // Link as pending (just like a newly registered mobile user before Day 0)
        $account->patients()->attach($patient->patient_id, [
            'relationship' => 'self',
            'is_primary' => true,
            'status' => 'pending',
        ]);

        $incident = BiteIncident::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'episode_number' => 1,
            'episode_type' => 'pending_assessment',
            'bite_date' => now()->toDateString(),
            'bite_place' => 'Poblacion, Tagoloan',
            'exposure_type' => 'bite',
            'severity' => 'severe',
            'animal_type' => 'dog',
            'animal_status' => 'stray',
            'status' => 'awaiting_assessment',
            'created_by' => $doctor->id,
        ]);

        $checkedInAppt = Appointment::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => $incident->bite_id,
            'booked_by_account_id' => $account->id,
            'appointment_date' => now()->toDateString(),
            'scheduled_date' => now()->toDateString(),
            'appointment_type' => 'consultation',
            'status' => 'checked_in',
        ]);

        // Doctor completes Form 2 with external referral
        Sanctum::actingAs($doctor);

        $this->postJson('/api/treatment-records', [
            'patient_id' => $patient->patient_id,
            'bite_id' => $incident->bite_id,
            'consultation_date' => now()->toDateString(),
            'consultation_time' => '10:30',
            'nature_of_visit' => 'new_consultation',
            'consultation_types' => ['animal_bite'],
            'chief_complaints' => 'Deep dog bite on right hand',
            'diagnosis' => 'Category III dog bite requiring HRIG and wound repair',
            'exposure_category' => 'III',
            'is_referral' => true,
            'complete_referral' => true,
            'transferred_to_facility' => 'Northern Mindanao Medical Center (NMMC)',
            'transfer_reason' => 'Requires HRIG and surgical wound repair',
            'transfer_date' => now()->toDateString(),
            'provider_name' => 'Dr. Maria Santos',
        ])->assertCreated()
          ->assertJsonPath('is_referral_completed', true);

        // 1. Checked-in appointment is finalized as completed (not stuck in checked_in)
        $this->assertEquals('completed', $checkedInAppt->fresh()->status);

        // 2. Pending linkage was auto-verified
        $pivot = $account->patients()->whereKey($patient->patient_id)->first()->pivot;
        $this->assertEquals('verified', $pivot->status);

        // 3. In-app patient_referred notification was created and returned by mobile endpoint
        $this->assertDatabaseHas('notifications', [
            'patient_id' => $patient->patient_id,
            'patient_account_id' => $account->id,
            'type' => 'patient_referred',
        ]);

        Sanctum::actingAs($account);

        $notifRes = $this->getJson('/api/mobile/notifications')->assertOk();
        $notifTypes = collect($notifRes->json('data'))->pluck('type')->all();
        $this->assertContains('patient_referred', $notifTypes);

        // 4. Mobile History includes the referral record + transferred active_case banner + digital slip copy
        $historyRes = $this->getJson('/api/mobile/history')->assertOk();
        $historyRes
            ->assertJsonPath('active_case.case_status', 'transferred_out')
            ->assertJsonPath('active_case.due_badge_text', 'Referred')
            ->assertJsonPath('active_case.transferred_to_facility', 'Northern Mindanao Medical Center (NMMC)')
            ->assertJsonPath('summary.total_referrals', 1)
            ->assertJsonPath('summary.active_cases', 0);

        $referralRecord = collect($historyRes->json('records'))
            ->firstWhere('type', 'referrals');
        $this->assertNotNull($referralRecord);
        $this->assertEquals('referred', $referralRecord['status']);
        $this->assertEquals('Northern Mindanao Medical Center (NMMC)', $referralRecord['referred_to']);
        $this->assertEquals(
            'Category III dog bite requiring HRIG and wound repair',
            $referralRecord['referral_slip']['clinical']['diagnosis']
        );
        $this->assertStringContainsString('/verify/card/', (string) ($referralRecord['referral_slip']['qr_payload'] ?? ''));

        // 5. Digital Vaccination Card shows TRANSFERRED status and full digital referral slip
        $cardRes = $this->getJson("/api/mobile/patients/{$patient->patient_id}/vaccination-card")
            ->assertOk()
            ->assertJsonPath('status', 'TRANSFERRED')
            ->assertJsonPath('referral.transferred_to_facility', 'Northern Mindanao Medical Center (NMMC)')
            ->assertJsonPath('referral.transfer_reason', 'Requires HRIG and surgical wound repair')
            ->assertJsonPath('referral.clinical.referring_doctor', 'Dr. Maria Santos');

        $this->assertCount(1, $cardRes->json('referrals'));
        $this->assertSame('transferred', $cardRes->json('doses.0.status'));
    }

    public function test_case_transfer_out_mid_pep_marks_cancelled_doses_as_transferred_and_lists_given_doses(): void
    {
        $clinic = Clinic::create(['name' => 'Tagoloan ABTC']);
        $doctor = $this->createDoctor($clinic);

        $account = PatientAccount::create([
            'name' => 'Ana Reyes',
            'email' => fake()->unique()->safeEmail(),
            'password' => 'password123',
            'is_active' => true,
        ]);

        $patient = Patient::create([
            'clinic_id' => $clinic->id,
            'first_name' => 'Ana',
            'last_name' => 'Reyes',
            'gender' => 'female',
            'date_of_birth' => '2000-03-10',
        ]);

        $account->patients()->attach($patient->patient_id, [
            'relationship' => 'self',
            'is_primary' => true,
            'status' => 'verified',
            'verified_at' => now(),
        ]);

        $incident = BiteIncident::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'episode_number' => 1,
            'episode_type' => 'primary',
            'bite_date' => now()->subDay()->toDateString(),
            'bite_place' => 'Sta. Ana, Tagoloan',
            'exposure_type' => 'bite',
            'severity' => 'moderate',
            'animal_type' => 'cat',
            'animal_status' => 'owned',
            'status' => 'active',
            'created_by' => $doctor->id,
        ]);

        // Day 0 already administered
        TreatmentRecord::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => $incident->bite_id,
            'dose_number' => 0,
            'treatment_date' => now()->subDay()->toDateString(),
            'vaccine_brand' => 'Speeda',
            'route' => 'ID',
            'batch_no' => 'LOT-2026-01',
            'status' => 'completed',
            'administered_by' => $doctor->id,
        ]);

        // Future Day 3 follow-up scheduled
        $day3Appt = Appointment::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => $incident->bite_id,
            'booked_by_account_id' => $account->id,
            'appointment_date' => now()->addDays(2)->toDateString(),
            'scheduled_date' => now()->addDays(2)->toDateString(),
            'appointment_type' => 'follow_up_vaccination',
            'dose_number' => 3,
            'status' => 'scheduled',
        ]);

        Sanctum::actingAs($doctor);

        $this->postJson("/api/cases/{$incident->bite_id}/transfer-out", [
            'transferred_to_facility' => 'Cagayan de Oro City ABTC',
            'transfer_reason' => 'Patient relocating to CDO',
            'transfer_date' => now()->toDateString(),
        ])->assertOk();

        $this->assertEquals('cancelled', $day3Appt->fresh()->status);

        Sanctum::actingAs($account);

        // Cancelled Day 3 appointment appears as 'transferred', NOT 'missed'
        $historyRes = $this->getJson('/api/mobile/history')->assertOk();
        $day3Record = collect($historyRes->json('records'))
            ->firstWhere('appointment_id', $day3Appt->appointment_id);
        $this->assertNotNull($day3Record);
        $this->assertEquals('transferred', $day3Record['status']);

        // Digital card's referral slip lists the administered Day 0 dose for the receiving clinic
        $cardRes = $this->getJson("/api/mobile/patients/{$patient->patient_id}/vaccination-card")
            ->assertOk()
            ->assertJsonPath('status', 'TRANSFERRED')
            ->assertJsonPath('referral.transferred_to_facility', 'Cagayan de Oro City ABTC')
            ->assertJsonPath('referral.administered_doses.0.period', 'Day 0')
            ->assertJsonPath('referral.administered_doses.0.vaccine_brand', 'Speeda');

        $this->assertEquals('completed', $cardRes->json('doses.0.status'));
        $this->assertEquals('transferred', $cardRes->json('doses.1.status'));
    }

    public function test_hr1_unverified_lookalike_pending_account_is_not_verified_or_notified_on_referral(): void
    {
        $clinic = Clinic::create(['name' => 'Tagoloan ABTC']);
        $doctor = $this->createDoctor($clinic);

        $ownerAccount = PatientAccount::create([
            'name' => 'Real Patient Account',
            'email' => fake()->unique()->safeEmail(),
            'password' => 'password123',
            'is_active' => true,
        ]);

        $lookalikeAccount = PatientAccount::create([
            'name' => 'Lookalike Stranger',
            'email' => fake()->unique()->safeEmail(),
            'password' => 'password123',
            'is_active' => true,
        ]);

        $patient = Patient::create([
            'clinic_id' => $clinic->id,
            'first_name' => 'Pedro',
            'last_name' => 'Cruz',
            'gender' => 'male',
            'date_of_birth' => '1992-08-20',
        ]);

        $ownerAccount->patients()->attach($patient->patient_id, [
            'relationship' => 'self',
            'is_primary' => true,
            'status' => 'pending',
        ]);
        $lookalikeAccount->patients()->attach($patient->patient_id, [
            'relationship' => 'dependent',
            'is_primary' => false,
            'status' => 'pending',
        ]);

        $incident = BiteIncident::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'episode_number' => 1,
            'episode_type' => 'pending_assessment',
            'bite_date' => now()->toDateString(),
            'bite_place' => 'Poblacion',
            'exposure_type' => 'bite',
            'severity' => 'severe',
            'animal_type' => 'dog',
            'animal_status' => 'stray',
            'status' => 'awaiting_assessment',
            'created_by' => $doctor->id,
        ]);

        Appointment::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => $incident->bite_id,
            'booked_by_account_id' => $ownerAccount->id,
            'appointment_date' => now()->toDateString(),
            'scheduled_date' => now()->toDateString(),
            'appointment_type' => 'consultation',
            'status' => 'checked_in',
        ]);

        Sanctum::actingAs($doctor);

        $this->postJson('/api/treatment-records', [
            'patient_id' => $patient->patient_id,
            'bite_id' => $incident->bite_id,
            'consultation_date' => now()->toDateString(),
            'consultation_time' => '11:00',
            'nature_of_visit' => 'new_consultation',
            'consultation_types' => ['animal_bite'],
            'chief_complaints' => 'Deep dog bite',
            'diagnosis' => 'Sensitive clinical diagnosis',
            'exposure_category' => 'III',
            'is_referral' => true,
            'complete_referral' => true,
            'transferred_to_facility' => 'NMMC',
            'transfer_reason' => 'Requires HRIG',
            'transfer_date' => now()->toDateString(),
        ])->assertCreated();

        // Owner is verified and notified
        $this->assertEquals(
            'verified',
            $ownerAccount->patients()->whereKey($patient->patient_id)->first()->pivot->status
        );
        $this->assertDatabaseHas('notifications', [
            'patient_id' => $patient->patient_id,
            'patient_account_id' => $ownerAccount->id,
            'type' => 'patient_referred',
        ]);

        // Lookalike remains pending and receives ZERO referral notifications
        $this->assertEquals(
            'pending',
            $lookalikeAccount->patients()->whereKey($patient->patient_id)->first()->pivot->status
        );
        $this->assertDatabaseMissing('notifications', [
            'patient_id' => $patient->patient_id,
            'patient_account_id' => $lookalikeAccount->id,
            'type' => 'patient_referred',
        ]);

        // Walk-in referral with a single unowned pending account must also stay pending & unnotified
        $walkInPatient = Patient::create([
            'clinic_id' => $clinic->id,
            'first_name' => 'WalkIn',
            'last_name' => 'Patient',
            'gender' => 'female',
            'date_of_birth' => '1990-01-01',
        ]);
        $lookalikeAccount->patients()->attach($walkInPatient->patient_id, [
            'relationship' => 'dependent',
            'is_primary' => false,
            'status' => 'pending',
        ]);
        $walkInIncident = BiteIncident::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $walkInPatient->patient_id,
            'episode_number' => 1,
            'episode_type' => 'primary',
            'bite_date' => now()->toDateString(),
            'exposure_type' => 'bite',
            'severity' => 'severe',
            'animal_type' => 'dog',
            'animal_status' => 'stray',
            'status' => 'active',
            'created_by' => $doctor->id,
        ]);

        $this->postJson("/api/cases/{$walkInIncident->bite_id}/transfer-out", [
            'transferred_to_facility' => 'NMMC',
            'transfer_reason' => 'Hospital management',
            'transfer_date' => now()->toDateString(),
        ])->assertOk();

        $this->assertEquals(
            'pending',
            $lookalikeAccount->patients()->whereKey($walkInPatient->patient_id)->first()->pivot->status
        );
        $this->assertDatabaseMissing('notifications', [
            'patient_id' => $walkInPatient->patient_id,
            'patient_account_id' => $lookalikeAccount->id,
            'type' => 'patient_referred',
        ]);
    }

    public function test_hr2_unverified_pending_account_cannot_see_referral_slip_or_clinical_history(): void
    {
        $clinic = Clinic::create(['name' => 'Tagoloan ABTC']);
        $doctor = $this->createDoctor($clinic);

        $ownerAccount = PatientAccount::create([
            'name' => 'Verified Owner',
            'email' => fake()->unique()->safeEmail(),
            'password' => 'password123',
            'is_active' => true,
        ]);

        $unverifiedAccount = PatientAccount::create([
            'name' => 'Pending Unverified Stranger',
            'email' => fake()->unique()->safeEmail(),
            'password' => 'password123',
            'is_active' => true,
        ]);

        $patient = Patient::create([
            'clinic_id' => $clinic->id,
            'first_name' => 'Elena',
            'last_name' => 'Gomez',
            'gender' => 'female',
            'date_of_birth' => '1988-04-12',
        ]);

        $ownerAccount->patients()->attach($patient->patient_id, [
            'relationship' => 'self',
            'is_primary' => true,
            'status' => 'verified',
            'verified_at' => now(),
        ]);

        $unverifiedAccount->patients()->attach($patient->patient_id, [
            'relationship' => 'dependent',
            'is_primary' => false,
            'status' => 'pending',
        ]);

        $incident = BiteIncident::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'episode_number' => 1,
            'episode_type' => 'primary',
            'bite_date' => now()->toDateString(),
            'bite_place' => 'Poblacion',
            'exposure_type' => 'bite',
            'severity' => 'severe',
            'animal_type' => 'dog',
            'animal_status' => 'stray',
            'status' => 'awaiting_assessment',
            'created_by' => $doctor->id,
        ]);

        Sanctum::actingAs($doctor);

        $this->postJson('/api/treatment-records', [
            'patient_id' => $patient->patient_id,
            'bite_id' => $incident->bite_id,
            'consultation_date' => now()->toDateString(),
            'consultation_time' => '09:15',
            'nature_of_visit' => 'new_consultation',
            'consultation_types' => ['animal_bite'],
            'chief_complaints' => 'Facial bite wound',
            'diagnosis' => 'CONFIDENTIAL_DIAGNOSIS_CAT_III',
            'exposure_category' => 'III',
            'is_referral' => true,
            'complete_referral' => true,
            'transferred_to_facility' => 'NMMC Emergency',
            'transfer_reason' => 'CONFIDENTIAL_REFERRAL_REASON',
            'transfer_date' => now()->toDateString(),
        ])->assertCreated();

        // Unverified pending account must receive ZERO referral records, ZERO referral_slip, ZERO PHI
        Sanctum::actingAs($unverifiedAccount);
        $unverifiedRes = $this->getJson('/api/mobile/history')->assertOk();
        $unverifiedRes
            ->assertJsonPath('summary.total_referrals', 0)
            ->assertJsonPath('active_case', null)
            ->assertJsonCount(0, 'records');
        $this->assertStringNotContainsString('CONFIDENTIAL_DIAGNOSIS_CAT_III', $unverifiedRes->getContent());
        $this->assertStringNotContainsString('CONFIDENTIAL_REFERRAL_REASON', $unverifiedRes->getContent());
        $this->assertStringNotContainsString('NMMC Emergency', $unverifiedRes->getContent());

        // Verified owner receives the full referral record and active_case banner
        Sanctum::actingAs($ownerAccount);
        $ownerRes = $this->getJson('/api/mobile/history')->assertOk();
        $ownerRes
            ->assertJsonPath('summary.total_referrals', 1)
            ->assertJsonPath('active_case.case_status', 'transferred_out')
            ->assertJsonPath('active_case.transferred_to_facility', 'NMMC Emergency');
    }

    public function test_hr3_reexposure_referral_scopes_digital_card_doses_and_metadata_to_referred_episode(): void
    {
        $clinic = Clinic::create(['name' => 'Tagoloan ABTC']);
        $doctor = $this->createDoctor($clinic);

        $account = PatientAccount::create([
            'name' => 'Marco Villanueva',
            'email' => fake()->unique()->safeEmail(),
            'password' => 'password123',
            'is_active' => true,
        ]);

        $patient = Patient::create([
            'clinic_id' => $clinic->id,
            'first_name' => 'Marco',
            'last_name' => 'Villanueva',
            'gender' => 'male',
            'date_of_birth' => '1991-06-01',
        ]);

        $account->patients()->attach($patient->patient_id, [
            'relationship' => 'self',
            'is_primary' => true,
            'status' => 'verified',
            'verified_at' => now(),
        ]);

        // Episode #1: Completed full primary PEP (Day 0, 3, 7) months ago — Cat II, Cat
        $episode1 = BiteIncident::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'episode_number' => 1,
            'episode_type' => 'primary',
            'bite_date' => now()->subMonths(4)->toDateString(),
            'bite_place' => 'Sta. Ana',
            'exposure_type' => 'scratch',
            'severity' => 'moderate',
            'animal_type' => 'cat',
            'animal_status' => 'owned',
            'status' => 'completed',
            'created_by' => $doctor->id,
        ]);

        \App\Models\TagoloanTreatmentCard::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => $episode1->bite_id,
            'card_date' => now()->subMonths(4)->toDateString(),
            'registry_no' => $episode1->case_number,
            'exposure_category' => 'II',
            'animal_type' => 'cat',
            'created_by' => $doctor->id,
        ]);

        foreach ([0, 3, 7] as $doseDay) {
            TreatmentRecord::create([
                'clinic_id' => $clinic->id,
                'patient_id' => $patient->patient_id,
                'bite_id' => $episode1->bite_id,
                'dose_number' => $doseDay,
                'treatment_date' => now()->subMonths(4)->addDays($doseDay)->toDateString(),
                'vaccine_brand' => 'Speeda',
                'route' => 'ID',
                'status' => 'completed',
                'administered_by' => $doctor->id,
            ]);
        }

        // Episode #2: New re-exposure today (Cat III, Dog) transferred out BEFORE any new dose is given
        $episode2 = BiteIncident::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'episode_number' => 2,
            'episode_type' => 're_exposure',
            'is_previously_vaccinated' => true,
            'bite_date' => now()->toDateString(),
            'bite_place' => 'Poblacion',
            'exposure_type' => 'bite',
            'severity' => 'severe',
            'animal_type' => 'dog',
            'animal_status' => 'stray',
            'status' => 'active',
            'created_by' => $doctor->id,
        ]);

        Sanctum::actingAs($doctor);

        $this->postJson("/api/cases/{$episode2->bite_id}/transfer-out", [
            'transferred_to_facility' => 'NMMC Trauma Center',
            'transfer_reason' => 'Severe Category III wound repair',
            'transfer_date' => now()->toDateString(),
        ])->assertOk();

        // Digital card must reflect Episode #2 (0 doses for this episode, Cat III, dog), NOT Episode #1's 3 doses or cat
        Sanctum::actingAs($account);

        $cardRes = $this->getJson("/api/mobile/patients/{$patient->patient_id}/vaccination-card")
            ->assertOk()
            ->assertJsonPath('status', 'TRANSFERRED')
            ->assertJsonPath('card.exposure_category', 'III')
            ->assertJsonPath('card.animal_type', 'dog')
            ->assertJsonPath('progress.completed_doses', 0)
            ->assertJsonPath('progress.dose_label', 'Referred prior to vaccination')
            ->assertJsonPath('doses.0.status', 'transferred')
            ->assertJsonPath('referral.exposure.category', 'III')
            ->assertJsonPath('referral.exposure.animal_type', 'dog')
            ->assertJsonCount(0, 'referral.administered_doses');
    }

    public function test_mr3_rolled_back_transaction_does_not_dispatch_referral_fcm_push(): void
    {
        \Illuminate\Support\Facades\Queue::fake();
        config(['services.firebase.allowed_patient_account_ids' => '*']);

        $clinic = Clinic::create(['name' => 'Tagoloan ABTC']);
        $doctor = $this->createDoctor($clinic);

        $account = PatientAccount::create([
            'name' => 'Rollback Test Patient',
            'email' => fake()->unique()->safeEmail(),
            'password' => 'password123',
            'is_active' => true,
        ]);

        $patient = Patient::create([
            'clinic_id' => $clinic->id,
            'first_name' => 'Rollback',
            'last_name' => 'Patient',
            'gender' => 'male',
            'date_of_birth' => '1993-02-02',
        ]);

        $account->patients()->attach($patient->patient_id, [
            'relationship' => 'self',
            'is_primary' => true,
            'status' => 'verified',
            'verified_at' => now(),
        ]);

        $incident = BiteIncident::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'episode_number' => 1,
            'episode_type' => 'primary',
            'bite_date' => now()->toDateString(),
            'exposure_type' => 'bite',
            'severity' => 'severe',
            'animal_type' => 'dog',
            'animal_status' => 'stray',
            'status' => 'active',
            'created_by' => $doctor->id,
        ]);

        try {
            \Illuminate\Support\Facades\DB::transaction(function () use ($clinic, $incident, $doctor) {
                $incident->update([
                    'status' => 'transferred_out',
                    'transferred_to_facility' => 'NMMC',
                    'transferred_at' => now(),
                ]);

                app(\App\Services\Clinical\PatientReferralSyncService::class)
                    ->handleExternalReferral($clinic->id, $incident->fresh(), null, $doctor);

                throw new \RuntimeException('Simulated failure after referral sync');
            });
        } catch (\RuntimeException $e) {
            // Expected rollback
        }

        \Illuminate\Support\Facades\Queue::assertNotPushed(\App\Jobs\SendFcmPushNotification::class);
    }

    public function test_hr4_unowned_pending_account_cannot_self_verify_via_vaccination_card_after_referral(): void
    {
        $clinic = Clinic::create(['name' => 'Tagoloan ABTC']);
        $doctor = $this->createDoctor($clinic);

        $strangerAccount = PatientAccount::create([
            'name' => 'Unowned Pending Stranger',
            'email' => fake()->unique()->safeEmail(),
            'password' => 'password123',
            'is_active' => true,
        ]);

        $ownerAccount = PatientAccount::create([
            'name' => 'Real Booking Owner',
            'email' => fake()->unique()->safeEmail(),
            'password' => 'password123',
            'is_active' => true,
        ]);

        $patient = Patient::create([
            'clinic_id' => $clinic->id,
            'first_name' => 'Liza',
            'last_name' => 'Mendoza',
            'gender' => 'female',
            'date_of_birth' => '1994-09-10',
        ]);

        $strangerAccount->patients()->attach($patient->patient_id, [
            'relationship' => 'dependent',
            'is_primary' => false,
            'status' => 'pending',
        ]);
        $ownerAccount->patients()->attach($patient->patient_id, [
            'relationship' => 'self',
            'is_primary' => true,
            'status' => 'pending',
        ]);

        $incident = BiteIncident::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'episode_number' => 1,
            'episode_type' => 'primary',
            'bite_date' => now()->toDateString(),
            'exposure_type' => 'bite',
            'severity' => 'severe',
            'animal_type' => 'dog',
            'animal_status' => 'stray',
            'status' => 'awaiting_assessment',
            'created_by' => $doctor->id,
        ]);

        // Only ownerAccount booked an appointment for this patient
        Appointment::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => $incident->bite_id,
            'booked_by_account_id' => $ownerAccount->id,
            'appointment_date' => now()->toDateString(),
            'scheduled_date' => now()->toDateString(),
            'appointment_type' => 'consultation',
            'status' => 'completed',
        ]);

        // Completed clinical consultation/referral record exists on the patient
        TreatmentRecord::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => $incident->bite_id,
            'consultation_date' => now()->toDateString(),
            'treatment_date' => now()->toDateString(),
            'chief_complaints' => 'Dog bite',
            'diagnosis' => 'SECRET_DIAGNOSIS',
            'referred_to' => 'NMMC',
            'outcome' => 'Transferred/Referred',
            'status' => 'completed',
            'administered_by' => $doctor->id,
        ]);
        $incident->update([
            'status' => 'transferred_out',
            'transferred_to_facility' => 'NMMC',
            'transferred_at' => now(),
        ]);

        // Stranger hits vaccination-card endpoint directly: MUST stay 404 & pending (no self-verification!)
        Sanctum::actingAs($strangerAccount);
        $this->getJson("/api/mobile/patients/{$patient->patient_id}/vaccination-card")
            ->assertNotFound()
            ->assertJsonPath('verification_status', 'pending');

        $this->assertEquals(
            'pending',
            $strangerAccount->patients()->whereKey($patient->patient_id)->first()->pivot->status
        );

        // Stranger still cannot read referral slip via history afterward
        $this->getJson('/api/mobile/history')
            ->assertOk()
            ->assertJsonPath('summary.total_referrals', 0)
            ->assertJsonCount(0, 'records');

        // Legitimate booking owner CAN auto-verify on vaccination-card and view their slip
        Sanctum::actingAs($ownerAccount);
        $this->getJson("/api/mobile/patients/{$patient->patient_id}/vaccination-card")
            ->assertOk()
            ->assertJsonPath('status', 'TRANSFERRED')
            ->assertJsonPath('referral.transferred_to_facility', 'NMMC');
    }
}
