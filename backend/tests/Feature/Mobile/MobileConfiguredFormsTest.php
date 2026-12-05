<?php

namespace Tests\Feature\Mobile;

use App\Models\BiteIncidentIntake;
use App\Models\Clinic;
use App\Models\Patient;
use App\Models\PatientAccount;
use App\Models\Role;
use App\Models\User;
use App\Services\Clinic\ClinicModuleConfigService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class MobileConfiguredFormsTest extends TestCase
{
    use RefreshDatabase;

    private Clinic $clinic;
    private Patient $patient;

    protected function setUp(): void
    {
        parent::setUp();
        $this->clinic = Clinic::create(['name' => 'Test ABTC']);
        $account = PatientAccount::create(['name' => 'Parent', 'email' => 'parent@example.test', 'password' => 'password']);
        $this->patient = Patient::create([
            'clinic_id' => $this->clinic->id, 'first_name' => 'Test', 'last_name' => 'Patient',
            'gender' => 'male', 'date_of_birth' => '1995-05-15', 'address' => 'Original full address',
        ]);
        $this->patient->details()->create([
            'address_municipality' => 'Tagoloan', 'address_barangay' => 'Poblacion',
            'address_purok' => 'Zone 1', 'province' => 'Misamis Oriental',
            'blood_type' => 'O+', 'philhealth_member' => 'yes', 'philhealth_no' => '12-345678901-2',
        ]);
        $account->patients()->attach($this->patient->patient_id, [
            'relationship' => 'self', 'is_primary' => true, 'status' => 'verified',
        ]);
        Sanctum::actingAs($account);
    }

    private function configure(array $fieldRules = [], array $flags = []): void
    {
        $config = app(ClinicModuleConfigService::class)->getOrCreateConfigForClinic($this->clinic->id);
        $config->update(['field_rules' => array_replace($config->field_rules, $fieldRules), ...$flags]);
    }

    private function booking(array $intake = []): array
    {
        return [
            'patient_id' => $this->patient->patient_id,
            'appointment_type' => 'consultation',
            'scheduled_date' => now()->addDays(5)->toDateString(),
            'intake' => array_replace([
                'bite_date' => now()->toDateString(), 'bite_place' => 'Market',
                'site_washed' => false, 'exposure_type' => 'transdermal_bite',
                'animal_type' => 'dog', 'animal_status' => 'owned',
                'wound_location' => 'Arm',
            ], $intake),
        ];
    }

    public function test_required_profile_field_and_hidden_edit_preserves_existing_details(): void
    {
        $this->configure(['blood_type' => 'required']);
        $this->postJson('/api/mobile/patients', [
            'clinic_id' => $this->clinic->id, 'relationship' => 'child',
            'first_name' => 'New', 'last_name' => 'Patient', 'gender' => 'female',
            'address_municipality' => 'Tagoloan', 'address_barangay' => 'Poblacion',
            'province' => 'Misamis Oriental',
        ])->assertUnprocessable()->assertJsonValidationErrors('blood_type');

        $this->configure(['blood_type' => 'hidden', 'address_purok' => 'hidden'], ['gov_programs_section_enabled' => false]);
        $this->patient->memberships()->create([
            'membership_type' => 'philhealth', 'membership_id_no' => '12-345678901-2',
        ]);
        $this->patchJson('/api/mobile/patients/'.$this->patient->patient_id, [
            'relationship' => 'self', 'first_name' => 'Updated', 'last_name' => 'Patient',
            'gender' => 'male', 'blood_type' => null, 'address' => 'Incomplete address',
            'address_purok' => null, 'memberships' => [], 'philhealth_member' => 'no',
        ])->assertOk();
        $this->assertSame('O+', $this->patient->details()->first()->blood_type);
        $this->assertSame('Zone 1', $this->patient->details()->first()->address_purok);
        $this->assertSame('Original full address', $this->patient->fresh()->address);
        $this->assertSame('12-345678901-2', $this->patient->memberships()->first()->membership_id_no);
    }

    public function test_hidden_intake_field_is_omitted_and_false_washing_answer_is_preserved(): void
    {
        $this->configure(['bite_date' => 'hidden', 'patient_description' => 'hidden']);
        $response = $this->postJson('/api/mobile/appointments', $this->booking([
            'bite_date' => null, 'patient_description' => 'Untrusted hidden text',
        ]))->assertCreated();
        $intake = BiteIncidentIntake::where('appointment_id', $response->json('appointment_id'))->firstOrFail();
        $this->assertNull($intake->bite_date);
        $this->assertNull($intake->patient_description);
        $this->assertFalse($intake->site_washed);

        $this->putJson('/api/mobile/appointments/'.$response->json('appointment_id').'/intake', [
            'intake' => ['bite_place' => 'Updated place', 'patient_description' => null],
        ])->assertOk();
        $this->assertSame('Updated place', $intake->fresh()->bite_place);
        $this->assertFalse($intake->fresh()->site_washed);
    }

    public function test_disabled_intake_section_keeps_check_in_available_without_inventing_answers(): void
    {
        $this->configure([], ['bite_intake_section_enabled' => false]);
        $payload = $this->booking();
        $payload['intake'] = ['exposure_category' => 'III', 'bite_date' => null];
        $payload['scheduled_date'] = now()->toDateString();
        $response = $this->postJson('/api/mobile/appointments', $payload)->assertCreated();
        $this->assertDatabaseCount('bite_incident_intakes', 1);
        $this->assertNull(BiteIncidentIntake::firstOrFail()->bite_date);
        $this->assertNull(BiteIncidentIntake::firstOrFail()->site_washed);
        $this->assertNull(BiteIncidentIntake::firstOrFail()->exposure_type);
        $this->assertSame($response->json('appointment_id'), BiteIncidentIntake::firstOrFail()->appointment_id);

        $staff = User::create([
            'clinic_id' => $this->clinic->id, 'name' => 'Registration Staff',
            'email' => 'staff@example.test', 'password' => 'password',
            'role' => 'registration', 'is_active' => true,
        ]);
        $role = Role::firstOrCreate(['slug' => 'registration'], [
            'name' => 'registration', 'display_name' => 'Registration', 'default_route' => '/patients',
        ]);
        $staff->roles()->attach($role->id, ['assigned_at' => now()]);
        Sanctum::actingAs($staff);
        $this->postJson('/api/bite-intakes/'.BiteIncidentIntake::firstOrFail()->intake_id.'/check-in')
            ->assertCreated();
        $this->assertDatabaseHas('bite_incidents', [
            'patient_id' => $this->patient->patient_id,
            'bite_date_is_provisional' => true,
            'status' => 'awaiting_assessment',
        ]);
    }

    public function test_patient_cannot_submit_clinical_assessment_in_intake(): void
    {
        $this->postJson('/api/mobile/appointments', $this->booking([
            'exposure_category' => 'III',
        ]))->assertUnprocessable()->assertJsonValidationErrors('intake.exposure_category');
    }

    public function test_body_part_group_satisfies_mobile_site_requirement_without_exact_detail(): void
    {
        $payload = $this->booking();
        unset($payload['intake']['wound_location']);
        $payload['intake']['body_part_group'] = 'upper_extremities';
        $this->postJson('/api/mobile/appointments', $payload)->assertCreated();
        $this->assertSame('upper_extremities', BiteIncidentIntake::firstOrFail()->body_part_exposed);
        $this->assertNull(BiteIncidentIntake::firstOrFail()->wound_location);
    }

    public function test_booking_requires_current_profile_fields_but_unrelated_profile_edit_does_not(): void
    {
        $this->configure(['blood_type' => 'required']);
        $this->patient->details()->update(['blood_type' => null]);

        $this->patchJson('/api/mobile/patients/'.$this->patient->patient_id, [
            'relationship' => 'self', 'first_name' => 'Updated',
            'last_name' => 'Patient', 'gender' => 'male',
        ])->assertOk();

        $this->postJson('/api/mobile/appointments', $this->booking())
            ->assertUnprocessable()->assertJsonValidationErrors('profile.blood_type');
    }

    public function test_hidden_membership_detail_cannot_be_replaced_through_collection(): void
    {
        $this->patient->memberships()->create([
            'membership_type' => 'philhealth', 'membership_id_no' => '12-345678901-2',
        ]);
        $this->configure(['philhealth_no' => 'hidden']);

        $this->patchJson('/api/mobile/patients/'.$this->patient->patient_id, [
            'relationship' => 'self', 'first_name' => 'Test',
            'last_name' => 'Patient', 'gender' => 'male',
            'memberships' => [[
                'membership_type' => 'philhealth',
                'membership_id_no' => 'FORGED',
                'status_value' => 'member',
            ]],
            'philhealth_no' => 'FORGED',
        ])->assertOk();
        $this->assertSame('12-345678901-2', $this->patient->memberships()->first()->membership_id_no);
        $this->assertSame('12-345678901-2', $this->patient->details()->first()->philhealth_no);
    }

    public function test_hidden_parent_prevents_required_child_booking_deadlock(): void
    {
        $this->patient->details()->update([
            'civil_status' => 'married',
            'spouse_name' => null,
            'philhealth_member' => 'yes',
            'philhealth_no' => null,
        ]);
        $this->configure([
            'civil_status' => 'hidden',
            'spouse_name' => 'required',
            'philhealth_member' => 'hidden',
            'philhealth_no' => 'required',
        ]);

        $this->postJson('/api/mobile/appointments', $this->booking())->assertCreated();
    }

    public function test_hidden_wound_location_strips_body_part_group_and_laterality(): void
    {
        $this->configure(['wound_location' => 'hidden']);
        $payload = $this->booking([
            'body_part_group' => 'head_neck',
            'wound_location' => 'Forehead',
            'laterality' => 'left',
        ]);

        $response = $this->postJson('/api/mobile/appointments', $payload)->assertCreated();
        $intake = BiteIncidentIntake::where('appointment_id', $response->json('appointment_id'))->firstOrFail();
        $this->assertNull($intake->wound_location);
        $this->assertNull($intake->body_part_exposed);
        $this->assertNull($intake->laterality);
    }

    public function test_stale_config_revision_returns_conflict_with_latest_configuration(): void
    {
        $this->configure(['blood_type' => 'optional'], ['revision' => 4]);

        $this->patchJson('/api/mobile/patients/'.$this->patient->patient_id, [
            'config_revision' => 3,
            'relationship' => 'self',
            'first_name' => 'Updated',
            'last_name' => 'Patient',
            'gender' => 'male',
        ])->assertStatus(409)
            ->assertJsonPath('code', 'form_configuration_changed')
            ->assertJsonPath('current_revision', 4)
            ->assertJsonPath('configuration.revision', 4);

        $this->patchJson('/api/mobile/patients/'.$this->patient->patient_id, [
            'config_revision' => 4,
            'relationship' => 'self',
            'first_name' => 'Updated',
            'last_name' => 'Patient',
            'gender' => 'male',
        ])->assertOk();

        $staleBooking = $this->booking();
        $staleBooking['config_revision'] = 2;
        $this->postJson('/api/mobile/appointments', $staleBooking)
            ->assertStatus(409)
            ->assertJsonPath('code', 'form_configuration_changed')
            ->assertJsonPath('current_revision', 4);

        $validBooking = $this->booking();
        $validBooking['config_revision'] = 4;
        $created = $this->postJson('/api/mobile/appointments', $validBooking)->assertCreated();

        $this->putJson('/api/mobile/appointments/'.$created->json('appointment_id').'/intake', [
            'config_revision' => 1,
            'intake' => ['bite_place' => 'Stale update'],
        ])->assertStatus(409)
            ->assertJsonPath('code', 'form_configuration_changed')
            ->assertJsonPath('current_revision', 4);
    }

    public function test_date_of_birth_remains_required_even_when_patient_demographics_section_disabled(): void
    {
        $this->configure(['date_of_birth' => 'hidden'], ['patient_registration_enabled' => false]);

        $this->postJson('/api/mobile/patients', [
            'clinic_id' => $this->clinic->id, 'relationship' => 'child',
            'first_name' => 'NoDob', 'last_name' => 'Patient', 'gender' => 'female',
            'address_municipality' => 'Tagoloan', 'address_barangay' => 'Poblacion',
            'province' => 'Misamis Oriental',
        ])->assertUnprocessable()->assertJsonValidationErrors('date_of_birth');

        $this->patient->update(['date_of_birth' => null]);

        $this->postJson('/api/mobile/appointments', $this->booking())
            ->assertUnprocessable()
            ->assertJsonValidationErrors('profile.date_of_birth');
    }

    public function test_mobile_animal_ownership_availability_and_condition_prefill_nurse_form3_while_incident_stays_unassessed(): void
    {
        $payload = $this->booking([
            'animal_type' => 'dog',
            'animal_status' => 'stray',
            'animal_available_for_observation' => false,
            'animal_condition_reported' => 'apparently_healthy',
        ]);
        $payload['scheduled_date'] = now()->toDateString();
        $this->postJson('/api/mobile/appointments', $payload)->assertCreated();

        $intake = BiteIncidentIntake::firstOrFail();
        $this->assertSame('stray', $intake->animal_status);
        $this->assertFalse($intake->animal_available);
        $this->assertSame('apparently_healthy', $intake->animal_condition_reported);

        $regStaff = User::create([
            'clinic_id' => $this->clinic->id, 'name' => 'Registration Staff',
            'email' => 'reg-animal@example.test', 'password' => 'password',
            'role' => 'registration', 'is_active' => true,
        ]);
        $regRole = Role::firstOrCreate(['slug' => 'registration'], [
            'name' => 'registration', 'display_name' => 'Registration', 'default_route' => '/patients',
        ]);
        $regStaff->roles()->attach($regRole->id, ['assigned_at' => now()]);
        Sanctum::actingAs($regStaff);

        $this->postJson("/api/bite-intakes/{$intake->intake_id}/check-in")->assertCreated();

        // Clinical invariant: BiteIncident remains unassessed until a clinician verifies it
        $this->assertDatabaseHas('bite_incidents', [
            'patient_id' => $this->patient->patient_id,
            'animal_status' => 'unassessed',
            'status' => 'awaiting_assessment',
        ]);

        // Nurse Form 3 prefill endpoint falls back cleanly past 'unassessed' to patient-reported intake
        $nurse = User::create([
            'clinic_id' => $this->clinic->id, 'name' => 'Nurse Staff',
            'email' => 'nurse-animal@example.test', 'password' => 'password',
            'role' => 'treatment', 'is_active' => true,
        ]);
        Sanctum::actingAs($nurse);

        $this->getJson("/api/tagoloan-treatment-cards/patient/{$this->patient->patient_id}")
            ->assertOk()
            ->assertJsonPath('bite_incident.animal_type', 'dog')
            ->assertJsonPath('bite_incident.animal_status', 'stray')
            ->assertJsonPath('bite_incident.animal_available', false)
            ->assertJsonPath('bite_incident.animal_observation_status', 'apparently_healthy')
            ->assertJsonPath('bite_incident.animal_condition_reported', 'apparently_healthy')
            ->assertJsonPath('patient_reported_intake.animal_ownership', 'stray')
            ->assertJsonPath('patient_reported_intake.animal_available', false)
            ->assertJsonPath('patient_reported_intake.animal_condition_reported', 'apparently_healthy');
    }

    public function test_mobile_intake_accepts_multiple_exposure_modes_and_body_part_groups(): void
    {
        $payload = $this->booking([
            'reported_mode_of_exposure' => 'scratch_abrasion,transdermal_bite',
            'body_part_group' => 'head_neck,upper_extremities',
        ]);

        $response = $this->postJson('/api/mobile/appointments', $payload)->assertCreated();
        $intake = BiteIncidentIntake::where('appointment_id', $response->json('appointment_id'))->firstOrFail();

        $this->assertSame('scratch_abrasion,transdermal_bite', $intake->exposure_type);
        $this->assertSame('head_neck,upper_extremities', $intake->body_part_exposed);

        // Also supports JSON array payloads and rejects unknown option keys.
        $this->putJson('/api/mobile/appointments/'.$response->json('appointment_id').'/intake', [
            'reported_mode_of_exposure' => ['nibbling_broken_skin', 'transdermal_bite'],
            'body_part_group' => ['lower_extremities', 'trunk_torso'],
        ])->assertOk();

        $intake->refresh();
        $this->assertSame('nibbling_broken_skin,transdermal_bite', $intake->exposure_type);
        $this->assertSame('lower_extremities,trunk_torso', $intake->body_part_exposed);

        $this->putJson('/api/mobile/appointments/'.$response->json('appointment_id').'/intake', [
            'reported_mode_of_exposure' => 'transdermal_bite,not_a_valid_mode',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('intake.exposure_type');

        $this->putJson('/api/mobile/appointments/'.$response->json('appointment_id').'/intake', [
            'body_part_group' => 'head_neck,invalid_body_part',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('intake.body_part_exposed');
    }

    public function test_animal_observation_condition_and_history_rules_are_enforced_without_deadlocks(): void
    {
        // 1. Hidden rules strip values and child fields cleanly.
        $this->configure([
            'animal_available' => 'hidden',
            'animal_condition_reported' => 'hidden',
            'past_bite_history' => 'hidden',
            'prior_pep_status' => 'hidden',
        ]);

        $hiddenRes = $this->postJson('/api/mobile/appointments', $this->booking([
            'animal_available_for_observation' => true,
            'animal_condition_reported' => 'apparently_healthy',
            'past_bite_history' => 'yes',
            'past_bite_dates' => 'June 2024',
            'prior_pep_status' => 'completed',
            'prior_pep_date' => '2024-06-20',
            'prior_pep_facility' => 'Tagoloan RHU',
        ]))->assertCreated();

        $hiddenIntake = BiteIncidentIntake::where('appointment_id', $hiddenRes->json('appointment_id'))->firstOrFail();
        $this->assertNull($hiddenIntake->animal_available);
        $this->assertNull($hiddenIntake->animal_condition_reported);
        $this->assertNull($hiddenIntake->past_bite_history);
        $this->assertNull($hiddenIntake->past_bite_dates);
        $this->assertNull($hiddenIntake->prior_pep_status);
        $this->assertNull($hiddenIntake->prior_pep_date);
        $this->assertNull($hiddenIntake->prior_pep_facility);

        // Cancel that appointment so next bookings don't hit duplicate consultation guard.
        $this->patchJson('/api/mobile/appointments/'.$hiddenRes->json('appointment_id').'/cancel', [
            'reason' => 'Test cleanup',
        ])->assertOk();

        // 2. Required rules enforce presence, and prior_pep_status does NOT deadlock when past_bite_history is 'no'.
        $this->configure([
            'animal_available' => 'required',
            'animal_condition_reported' => 'required',
            'past_bite_history' => 'required',
            'prior_pep_status' => 'required',
        ]);

        $this->postJson('/api/mobile/appointments', $this->booking())
            ->assertUnprocessable()
            ->assertJsonValidationErrors([
                'intake.animal_available',
                'intake.animal_condition_reported',
                'intake.past_bite_history',
            ]);

        $noPastBiteRes = $this->postJson('/api/mobile/appointments', $this->booking([
            'animal_available_for_observation' => false,
            'animal_condition_reported' => 'unknown',
            'past_bite_history' => 'no',
        ]))->assertCreated();

        $this->patchJson('/api/mobile/appointments/'.$noPastBiteRes->json('appointment_id').'/cancel', [
            'reason' => 'Test cleanup',
        ])->assertOk();

        // When past_bite_history is 'yes', prior_pep_status IS required.
        $this->postJson('/api/mobile/appointments', $this->booking([
            'animal_available_for_observation' => true,
            'animal_condition_reported' => 'apparently_healthy',
            'past_bite_history' => 'yes',
        ]))->assertUnprocessable()
            ->assertJsonValidationErrors('intake.prior_pep_status');

        $yesPastBiteRes = $this->postJson('/api/mobile/appointments', $this->booking([
            'animal_available_for_observation' => true,
            'animal_condition_reported' => 'apparently_healthy',
            'past_bite_history' => 'yes',
            'prior_pep_status' => 'completed',
        ]))->assertCreated();

        $yesIntake = BiteIncidentIntake::where('appointment_id', $yesPastBiteRes->json('appointment_id'))->firstOrFail();
        $this->assertTrue($yesIntake->animal_available);
        $this->assertSame('apparently_healthy', $yesIntake->animal_condition_reported);
        $this->assertSame('yes', $yesIntake->past_bite_history);
        $this->assertSame('completed', $yesIntake->prior_pep_status);
    }
}
