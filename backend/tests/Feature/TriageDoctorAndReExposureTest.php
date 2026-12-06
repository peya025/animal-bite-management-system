<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\BiteIncident;
use App\Models\Clinic;
use App\Models\Patient;
use App\Models\Queue;
use App\Models\Role;
use App\Models\TreatmentRecord;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class TriageDoctorAndReExposureTest extends TestCase
{
    use RefreshDatabase;

    private function createClinic(): Clinic
    {
        return Clinic::create(['name' => 'Tagoloan Animal Bite Treatment Center']);
    }

    private function createDoctor(Clinic $clinic): User
    {
        $user = User::create([
            'name' => 'Dr. Maria Santos',
            'email' => 'dr.santos@example.com',
            'password' => bcrypt('password123'),
            'clinic_id' => $clinic->id,
            'role' => 'triage',
            'is_active' => true,
            'professional_license_no' => 'MD-123456',
        ]);

        $role = Role::firstOrCreate(['slug' => 'triage'], [
            'name' => 'triage',
            'display_name' => 'Triage Doctor',
            'default_route' => '/doctor/patients',
        ]);

        $user->roles()->attach($role->id, ['assigned_at' => now()]);
        return $user;
    }

    private function createStaff(Clinic $clinic, string $roleSlug = 'registration'): User
    {
        $user = User::create([
            'name' => 'Clerk John',
            'email' => 'clerk@example.com',
            'password' => bcrypt('password123'),
            'clinic_id' => $clinic->id,
            'role' => $roleSlug,
            'is_active' => true,
        ]);

        $role = Role::firstOrCreate(['slug' => $roleSlug], [
            'name' => $roleSlug,
            'display_name' => ucfirst($roleSlug),
            'default_route' => '/patients',
        ]);

        $user->roles()->attach($role->id, ['assigned_at' => now()]);
        return $user;
    }

    public function test_newly_registered_patient_today_appears_in_doctor_patients_list()
    {
        $clinic = $this->createClinic();
        $doctor = $this->createDoctor($clinic);

        $patient = Patient::create([
            'clinic_id' => $clinic->id,
            'patient_number' => 'PAT-1001',
            'first_name' => 'Pedro',
            'last_name' => 'Penduko',
            'birthdate' => '1995-05-15',
            'gender' => 'Male',
            'created_at' => Carbon::today(),
        ]);

        Sanctum::actingAs($doctor);

        $response = $this->getJson('/api/doctor/patients?tab=today');
        $response->assertStatus(200);

        $data = $response->json('data');
        $this->assertNotEmpty($data);
        $this->assertEquals('Pedro', $data[0]['first_name']);
    }

    public function test_re_exposure_awaiting_assessment_is_recognized_in_treatment_record()
    {
        $clinic = $this->createClinic();
        $doctor = $this->createDoctor($clinic);

        $patient = Patient::create([
            'clinic_id' => $clinic->id,
            'patient_number' => 'PAT-2002',
            'first_name' => 'Maria',
            'last_name' => 'Clara',
            'birthdate' => '1992-03-20',
            'gender' => 'Female',
        ]);

        // Prior episode with completed primary series (Day 0, 3, 7)
        $priorIncident = BiteIncident::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'episode_number' => 1,
            'episode_type' => 'primary',
            'bite_date' => Carbon::now()->subMonths(6)->toDateString(),
            'status' => 'completed',
            'created_by' => $doctor->id,
        ]);

        foreach ([0, 3, 7] as $dose) {
            TreatmentRecord::create([
                'clinic_id' => $clinic->id,
                'patient_id' => $patient->patient_id,
                'bite_id' => $priorIncident->bite_id,
                'dose_number' => $dose,
                'status' => 'completed',
                'treatment_date' => Carbon::now()->subMonths(6)->toDateString(),
            ]);
        }

        // New re-exposure registered
        $newIncident = BiteIncident::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'episode_number' => 2,
            'episode_type' => 'pending_assessment',
            'bite_date' => Carbon::today()->toDateString(),
            'status' => 'awaiting_assessment',
            'created_by' => $doctor->id,
        ]);

        Sanctum::actingAs($doctor);

        $response = $this->getJson("/api/treatment-records/patient/{$patient->patient_id}");
        $response->assertStatus(200);

        // Active incident must be the new re-exposure, not the completed prior incident
        $this->assertEquals($newIncident->bite_id, $response->json('active_bite_incident.bite_id'));
        $this->assertTrue($response->json('requires_re_exposure_decision'));
    }

    public function test_form_2_saves_and_transitions_null_bite_id_queue_ticket()
    {
        $clinic = $this->createClinic();
        $doctor = $this->createDoctor($clinic);

        $patient = Patient::create([
            'clinic_id' => $clinic->id,
            'patient_number' => 'PAT-3003',
            'first_name' => 'Andres',
            'last_name' => 'Bonifacio',
            'birthdate' => '1990-11-30',
            'gender' => 'Male',
        ]);

        // Auto-queued from registration with bite_id = null
        $queue = Queue::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => null,
            'queue_number' => 1,
            'queue_date' => Carbon::today()->toDateString(),
            'visit_type' => 'new_case',
            'status' => 'waiting',
            'priority' => 'normal',
            'queue_category' => 'regular',
            'checked_in_by' => $doctor->id,
        ]);

        Sanctum::actingAs($doctor);

        // Doctor owns category; other exposure details remain nurse-owned.
        $response = $this->postJson('/api/treatment-records', [
            'patient_id' => $patient->patient_id,
            'queue_id' => $queue->queue_id,
            'consultation_date' => Carbon::today()->toDateString(),
            'consultation_time' => '09:00:00',
            'mode_of_transaction' => 'walk-in',
            'nature_of_visit' => 'new_consultation',
            'consultation_types' => ['consultation'],
            'chief_complaints' => 'Dog bite on left arm',
            'diagnosis' => 'Category III dog bite',
            'exposure_category' => 'III',
            'place_of_exposure' => 'Poblacion, Tagoloan',
        ]);

        $response->assertStatus(201);

        // Verify that the existing queue ticket was updated (bite_id linked and transferred to vaccination)
        $queue->refresh();
        $this->assertNotNull($queue->bite_id);
        $this->assertEquals('vaccination', $queue->visit_type);
        $this->assertEquals('waiting', $queue->status);

        // Verify there is only 1 queue ticket for this patient today (no duplicate created)
        $queueCount = Queue::where('clinic_id', $clinic->id)
            ->where('patient_id', $patient->patient_id)
            ->where('queue_date', Carbon::today()->toDateString())
            ->count();
        $this->assertEquals(1, $queueCount);

        // Verify that Form 2 approved standard full_pep TreatmentPlan
        $plan = \App\Models\TreatmentPlan::where('clinic_id', $clinic->id)
            ->where('bite_id', $queue->bite_id)
            ->first();
        $this->assertNotNull($plan);
        $this->assertEquals('full_pep', $plan->plan_type);
        $this->assertEquals('approved', $plan->status);

        $incident = BiteIncident::findOrFail($queue->bite_id);
        $this->assertNotNull($incident->confirmed_at);
        $this->assertSame($doctor->id, $incident->confirmed_by);
        $this->assertNull($incident->exposure_mode);
        $this->assertSame('severe', $incident->severity);

        $this->getJson("/api/tagoloan-treatment-cards/patient/{$patient->patient_id}?bite_id={$incident->bite_id}")
            ->assertOk()
            ->assertJsonPath('form3_ready', true)
            ->assertJsonPath('bite_incident.mode_of_exposure', null)
            ->assertJsonPath('bite_incident.exposure_category', 'III');

        // Form 3 updates nurse-verified animal info while preserving doctor's exposure category
        $incident->update(['animal_type' => 'dog']);
        $nurse = $this->createStaff($clinic, 'treatment');
        Sanctum::actingAs($nurse);
        $this->postJson('/api/tagoloan-treatment-cards', [
            'patient_id' => $patient->patient_id,
            'bite_id' => $incident->bite_id,
            'card_date' => Carbon::today()->toDateString(),
            // A stale Form 3 category cannot overwrite the doctor's category.
            'exposure_category' => 'I',
            'date_of_exposure' => Carbon::today()->subDay()->toDateString(),
            'place_of_exposure' => 'Matangad, Gitagum',
            'mode_of_exposure' => 'scratch_abrasion',
            'body_part_exposed' => 'right foot',
            'body_part_detail' => 'Right ankle',
            'animal_type' => 'cat',
            'past_bite_history' => false,
            'past_pep_completed' => false,
        ])->assertOk();

        $this->assertDatabaseHas('tagoloan_treatment_cards', [
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => $incident->bite_id,
            'exposure_category' => 'III',
            'mode_of_exposure' => 'scratch_abrasion',
            'body_part_exposed' => 'right foot',
            'animal_type' => 'dog', // Form 3 reflects Form 2 / incident species (read-only).
        ]);
        $this->assertDatabaseHas('bite_incidents', [
            'bite_id' => $incident->bite_id,
            'severity' => 'severe',
            'exposure_mode' => 'scratch_abrasion',
            'exposure_type' => 'scratch',
            'body_part_exposed' => 'right foot',
            'site_number' => 'Right ankle',
            'bite_place' => 'Poblacion, Tagoloan', // Form 3 cannot overwrite place of exposure (read-only for nurse).
            'animal_type' => 'dog', // Form 3 cannot overwrite animal species (read-only from Form 2).
        ]);
    }

    public function test_incoming_form_1_referral_moves_from_triage_to_treatment_after_form_2(): void
    {
        $clinic = $this->createClinic();
        $staff = $this->createStaff($clinic);
        $doctor = $this->createDoctor($clinic);

        Sanctum::actingAs($staff);
        $registration = $this->postJson('/api/patients', [
            'first_name' => 'Ana',
            'last_name' => 'Reyes',
            'gender' => 'female',
            'date_of_birth' => '1990-01-01',
            'address' => 'Tagoloan, Misamis Oriental',
            'mode_of_transaction' => 'referral',
            'reg_date_of_consultation' => Carbon::today()->toDateString(),
            'reg_referred_by' => 'Barangay Health Station',
            'reg_attending_provider' => 'Dr. Santos',
        ])->assertCreated();

        $patientId = $registration->json('patient.patient_id');
        $incident = BiteIncident::where('patient_id', $patientId)->firstOrFail();
        $queue = Queue::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patientId,
            'bite_id' => $incident->bite_id,
            'queue_number' => 1,
            'queue_date' => Carbon::today()->toDateString(),
            'visit_type' => 'new_case',
            'status' => 'waiting',
            'priority' => 'normal',
            'queue_category' => 'regular',
            'checked_in_by' => $staff->id,
        ]);

        Sanctum::actingAs($doctor);
        $this->postJson('/api/treatment-records', [
            'patient_id' => $patientId,
            'queue_id' => $queue->queue_id,
            'bite_id' => $incident->bite_id,
            'consultation_date' => Carbon::today()->toDateString(),
            'mode_of_transaction' => 'referral',
            'referred_by' => 'Barangay Health Station',
            'referred_to' => 'Tagoloan Rural Health Unit (RHU) / ABTC',
            'nature_of_visit' => 'new_consultation',
            'consultation_types' => ['consultation'],
            'chief_complaints' => 'Dog bite on left arm',
        ])->assertCreated();

        $queue->refresh();
        $this->assertSame('vaccination', $queue->visit_type);
        $this->assertSame('waiting', $queue->status);
        $this->assertDatabaseHas('treatment_plans', [
            'bite_id' => $incident->bite_id,
            'plan_type' => 'full_pep',
        ]);

        $this->getJson('/api/queue/next?station=treatment')
            ->assertOk()
            ->assertJsonPath('next_patient.queue_id', $queue->queue_id);
    }

    public function test_incoming_referral_with_confirmed_rig_weight_and_indication_keeps_treatment_routing(): void
    {
        $clinic = $this->createClinic();
        $staff = $this->createStaff($clinic);
        $doctor = $this->createDoctor($clinic);

        Sanctum::actingAs($staff);
        $registration = $this->postJson('/api/patients', [
            'first_name' => 'Ana',
            'last_name' => 'Reyes',
            'gender' => 'female',
            'date_of_birth' => '1990-01-01',
            'address' => 'Tagoloan, Misamis Oriental',
            'mode_of_transaction' => 'referral',
            'reg_date_of_consultation' => Carbon::today()->toDateString(),
            'reg_referred_by' => 'Barangay Health Station',
            'reg_weight' => '60',
            'reg_attending_provider' => 'Dr. Santos',
        ])->assertCreated();

        $patientId = $registration->json('patient.patient_id');
        $incident = BiteIncident::where('patient_id', $patientId)->firstOrFail();
        $queue = Queue::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patientId,
            'bite_id' => $incident->bite_id,
            'queue_number' => 1,
            'queue_date' => Carbon::today()->toDateString(),
            'visit_type' => 'new_case',
            'status' => 'waiting',
            'priority' => 'normal',
            'queue_category' => 'regular',
            'checked_in_by' => $staff->id,
        ]);

        Sanctum::actingAs($doctor);
        $this->postJson('/api/treatment-records', [
            'patient_id' => $patientId,
            'queue_id' => $queue->queue_id,
            'bite_id' => $incident->bite_id,
            'consultation_date' => Carbon::today()->toDateString(),
            'mode_of_transaction' => 'referral',
            'referred_by' => 'Barangay Health Station',
            'referred_to' => 'Tagoloan Rural Health Unit (RHU) / ABTC',
            'nature_of_visit' => 'new_consultation',
            'consultation_types' => ['consultation'],
            'chief_complaints' => 'Dog bite on left arm',
            'weight' => '60',
            'exposure_category' => 'III',
            'treatment_plan' => 'full_pep',
            'prophylaxis_orders' => [
                'tetanus_category' => 'not_indicated',
                'rig' => 'ERIG',
                'rig_weight_kg' => '60',
                'rig_indication' => 'category_iii',
            ],
        ])->assertCreated()->assertJsonPath('is_referral_completed', false);

        $saved = TreatmentRecord::where('bite_id', $incident->bite_id)->where('status', 'completed')->latest('treatment_id')->firstOrFail();
        $this->assertEquals(60, $saved->prophylaxis_orders['rig_weight_kg']);
        $this->assertSame('category_iii', $saved->prophylaxis_orders['rig_indication']);

        $queue->refresh();
        $this->assertSame('vaccination', $queue->visit_type);
        $this->assertSame('waiting', $queue->status);
        $this->assertDatabaseHas('treatment_plans', [
            'bite_id' => $incident->bite_id,
            'plan_type' => 'full_pep',
        ]);

        $this->getJson('/api/queue/next?station=treatment')
            ->assertOk()
            ->assertJsonPath('next_patient.queue_id', $queue->queue_id);
    }

    public function test_explicit_external_referral_completes_the_triage_queue_ticket(): void
    {
        $clinic = $this->createClinic();
        $doctor = $this->createDoctor($clinic);
        $patient = Patient::create([
            'clinic_id' => $clinic->id,
            'patient_number' => 'PAT-EXT-REF',
            'first_name' => 'Maria',
            'last_name' => 'Santos',
            'birthdate' => '1990-01-01',
            'gender' => 'Female',
        ]);
        $queue = Queue::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => null,
            'queue_number' => 1,
            'queue_date' => Carbon::today()->toDateString(),
            'visit_type' => 'new_case',
            'status' => 'waiting',
            'priority' => 'normal',
            'queue_category' => 'regular',
            'checked_in_by' => $doctor->id,
        ]);

        Sanctum::actingAs($doctor);
        $this->postJson('/api/treatment-records', [
            'patient_id' => $patient->patient_id,
            'queue_id' => $queue->queue_id,
            'consultation_date' => Carbon::today()->toDateString(),
            'mode_of_transaction' => 'referral',
            'referred_to' => 'External Medical Center',
            'nature_of_visit' => 'new_consultation',
            'consultation_types' => ['consultation'],
            'chief_complaints' => 'Needs external care',
        ])->assertCreated();

        $queue->refresh();
        $this->assertSame('new_case', $queue->visit_type);
        $this->assertSame('completed', $queue->status);
        $this->getJson('/api/queue/next?station=treatment')
            ->assertOk()
            ->assertJsonPath('next_patient', null);
    }

    public function test_doctor_can_save_re_exposure_decision_and_refer_to_treatment()
    {
        $clinic = $this->createClinic();
        $doctor = $this->createDoctor($clinic);

        $patient = Patient::create([
            'clinic_id' => $clinic->id,
            'patient_number' => 'PAT-4004',
            'first_name' => 'Jose',
            'last_name' => 'Rizal',
            'birthdate' => '1985-06-19',
            'gender' => 'Male',
        ]);

        // Prior episode completed
        $priorIncident = BiteIncident::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'episode_number' => 1,
            'episode_type' => 'primary',
            'bite_date' => Carbon::now()->subMonths(12)->toDateString(),
            'status' => 'completed',
            'created_by' => $doctor->id,
        ]);

        foreach ([0, 3, 7] as $dose) {
            TreatmentRecord::create([
                'clinic_id' => $clinic->id,
                'patient_id' => $patient->patient_id,
                'bite_id' => $priorIncident->bite_id,
                'dose_number' => $dose,
                'status' => 'completed',
                'treatment_date' => Carbon::now()->subMonths(12)->toDateString(),
            ]);
        }

        // Re-exposure registered
        $newIncident = BiteIncident::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'episode_number' => 2,
            'episode_type' => 'pending_assessment',
            'bite_date' => Carbon::today()->toDateString(),
            'status' => 'awaiting_assessment',
            'created_by' => $doctor->id,
        ]);

        $queue = Queue::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => $newIncident->bite_id,
            'queue_number' => 2,
            'queue_date' => Carbon::today()->toDateString(),
            'visit_type' => 'new_case',
            'status' => 'waiting',
            'priority' => 'normal',
            'queue_category' => 'regular',
            'checked_in_by' => $doctor->id,
        ]);

        Sanctum::actingAs($doctor);

        $response = $this->postJson('/api/treatment-records', [
            'patient_id' => $patient->patient_id,
            'queue_id' => $queue->queue_id,
            'bite_id' => $newIncident->bite_id,
            'treatment_plan' => 'two_dose_booster',
            'consultation_date' => Carbon::today()->toDateString(),
            'consultation_time' => '10:00:00',
            'mode_of_transaction' => 'walk-in',
            'nature_of_visit' => 'new_consultation',
            'consultation_types' => ['consultation'],
            'chief_complaints' => 'Cat scratch on right hand',
            'diagnosis' => 'Category II re-exposure',
            'new_bite_date' => Carbon::today()->toDateString(),
            'new_exposure_type' => 'scratch',
            'new_exposure_mode' => 'scratch_abrasion',
            'new_severity' => 'moderate',
            'new_animal_type' => 'cat',
            'new_animal_status' => 'owned',
            'new_site_washed' => true,
            'new_body_part_group' => 'upper_extremities',
            'new_body_part_detail' => 'Right hand',
            'new_laterality' => 'right',
            'clinical_assessment_confirmed' => true,
        ]);

        $response->assertStatus(201);

        $newIncident->refresh();
        $this->assertEquals('re_exposure', $newIncident->episode_type);
        $this->assertEquals('active', $newIncident->status);

        $queue->refresh();
        $this->assertEquals('vaccination', $queue->visit_type);
        $this->assertEquals('waiting', $queue->status);
    }

    public function test_patient_with_follow_up_beyond_seven_days_appears_in_upcoming_tab(): void
    {
        $clinic = $this->createClinic();
        $nurse = $this->createStaff($clinic, 'treatment');

        $patient = Patient::create([
            'clinic_id' => $clinic->id,
            'patient_number' => 'P-2026-0008',
            'first_name' => 'Pia',
            'last_name' => 'Pia',
            'gender' => 'female',
            'date_of_birth' => '2003-01-01',
            'age' => 23,
            'contact_number' => '09123456789',
            'address' => 'Tagoloan, Misamis Oriental',
            'status' => 'active',
        ]);

        $incident = BiteIncident::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_date' => Carbon::today()->subDays(3)->toDateString(),
            'exposure_date' => Carbon::today()->subDays(3)->toDateString(),
            'animal_type' => 'dog',
            'exposure_type' => 'bite',
            'category' => 'category_3',
            'body_part' => 'right hand',
            'is_re_exposure' => false,
            'episode_type' => 'initial',
            'status' => 'active',
            'created_by' => $nurse->id,
        ]);

        // Day 3 administered today
        TreatmentRecord::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => $incident->bite_id,
            'treatment_date' => Carbon::today()->toDateString(),
            'dose_number' => 3,
            'status' => 'completed',
            'brand_name' => 'Speeda',
            'administered_by' => $nurse->id,
        ]);

        // Day 7 scheduled 9 days in the future (pushed past weekend)
        $futureDate = Carbon::today()->addDays(9)->toDateString();
        Appointment::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => $incident->bite_id,
            'appointment_date' => $futureDate,
            'scheduled_date' => $futureDate,
            'appointment_type' => 'follow_up_vaccination',
            'dose_number' => 7,
            'status' => 'scheduled',
            'created_by' => $nurse->id,
        ]);

        Sanctum::actingAs($nurse);

        $response = $this->getJson('/api/nurse/patients?tab=upcoming');
        $response->assertOk();
        $response->assertJson([
            'upcoming_count' => 1,
        ]);

        $data = $response->json('data');
        $this->assertCount(1, $data);
        $this->assertEquals($patient->patient_id, $data[0]['patient_id']);
        $this->assertCount(1, $data[0]['appointments']);
        $this->assertEquals(7, $data[0]['appointments'][0]['dose_number']);

        // Check general upcoming appointments endpoint as well
        $upcomingResponse = $this->getJson('/api/appointments/upcoming');
        $upcomingResponse->assertOk();
        $upcomingResponse->assertJson([
            'count' => 1,
        ]);
    }

    public function test_re_exposure_registration_records_consultation_vitals_for_doctor()
    {
        $clinic = $this->createClinic();
        $staff = $this->createStaff($clinic, 'registration');
        $doctor = $this->createDoctor($clinic);

        $patient = Patient::create([
            'clinic_id' => $clinic->id,
            'patient_number' => 'PAT-8888',
            'first_name' => 'Jose',
            'last_name' => 'Rizal',
            'birthdate' => '1985-06-19',
            'gender' => 'Male',
        ]);

        // Prior episode completed
        $priorIncident = BiteIncident::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'episode_number' => 1,
            'episode_type' => 'primary',
            'bite_date' => Carbon::now()->subMonths(10)->toDateString(),
            'status' => 'completed',
            'created_by' => $staff->id,
        ]);

        foreach ([0, 3, 7] as $dose) {
            TreatmentRecord::create([
                'clinic_id' => $clinic->id,
                'patient_id' => $patient->patient_id,
                'bite_id' => $priorIncident->bite_id,
                'dose_number' => $dose,
                'status' => 'completed',
                'treatment_date' => Carbon::now()->subMonths(10)->toDateString(),
            ]);
        }

        Sanctum::actingAs($staff);

        // Registration staff registers re-exposure with Section III vitals
        $response = $this->postJson('/api/cases/new-exposure', [
            'patient_id' => $patient->patient_id,
            'bite_date' => Carbon::today()->subDay()->toDateString(),
            'consultation_date' => Carbon::today()->toDateString(),
            'consultation_time' => '10:30',
            'blood_pressure' => '120/80',
            'temperature' => '36.5',
            'height' => '170',
            'weight' => '65',
            'attending_provider' => 'Dr. Jose',
            'referred_by' => 'Tagoloan RHU',
        ]);

        $response->assertStatus(201);
        $incidentId = $response->json('incident.bite_id');
        $this->assertNotNull($incidentId);

        // Verify TreatmentRecord with scheduled status and vitals was created
        $treatmentRecord = TreatmentRecord::where('bite_id', $incidentId)
            ->whereNull('dose_number')
            ->first();
        $this->assertNotNull($treatmentRecord);
        $this->assertEquals('scheduled', $treatmentRecord->status);
        $this->assertEquals('120/80', $treatmentRecord->blood_pressure);
        $this->assertEquals('36.5', $treatmentRecord->temperature);
        $this->assertEquals('170', $treatmentRecord->height);
        $this->assertEquals('65', $treatmentRecord->weight);
        $this->assertEquals('Tagoloan RHU', $treatmentRecord->referred_by);

        // Doctor loads patient treatment record for this episode
        Sanctum::actingAs($doctor);
        $doctorResponse = $this->getJson("/api/treatment-records/patient/{$patient->patient_id}?bite_id={$incidentId}");
        $doctorResponse->assertStatus(200);
        $this->assertEquals('120/80', $doctorResponse->json('latest_treatment.blood_pressure'));
        $this->assertEquals('36.5', $doctorResponse->json('latest_treatment.temperature'));
        $this->assertEquals('170', $doctorResponse->json('latest_treatment.height'));
        $this->assertEquals('65', $doctorResponse->json('latest_treatment.weight'));
        $this->assertEquals('Dr. Jose', $doctorResponse->json('latest_treatment.attending_provider'));

        // Doctor submits Form 2 to finalize assessment
        $form2Response = $this->postJson('/api/treatment-records', [
            'patient_id' => $patient->patient_id,
            'bite_id' => $incidentId,
            'consultation_date' => Carbon::today()->toDateString(),
            'consultation_time' => '10:30',
            'mode_of_transaction' => 'walk-in',
            'nature_of_visit' => 'new_consultation',
            'consultation_types' => ['consultation'],
            'chief_complaints' => 'Patient had a new bite from an unknown dog.',
            'diagnosis' => 'Possible Rabies Exposure Category II',
            'treatment_plan' => 'two_dose_booster',
            'blood_pressure' => '120/80',
            'temperature' => '36.5',
            'height' => '170',
            'weight' => '65',
        ]);
        $form2Response->assertStatus(201);

        // Verify there is only 1 consultation record for this episode and it was updated to completed
        $this->assertEquals(1, TreatmentRecord::where('bite_id', $incidentId)->whereNull('dose_number')->count());
        $this->assertEquals('completed', TreatmentRecord::where('bite_id', $incidentId)->whereNull('dose_number')->first()->status);
    }

    public function test_re_exposure_registration_rejected_if_primary_series_not_completed()
    {
        $clinic = $this->createClinic();
        $staff = $this->createStaff($clinic, 'registration');

        $patient = Patient::create([
            'clinic_id' => $clinic->id,
            'patient_number' => 'PAT-INCOMPLETE-1',
            'first_name' => 'Incomplete',
            'last_name' => 'Patient',
            'birthdate' => '2000-01-01',
            'gender' => 'Male',
        ]);

        // Patient only has Day 0, Day 7 is NOT completed
        $incident = BiteIncident::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'episode_number' => 1,
            'episode_type' => 'primary',
            'bite_date' => Carbon::now()->subMonths(1)->toDateString(),
            'status' => 'active',
            'created_by' => $staff->id,
        ]);

        TreatmentRecord::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => $incident->bite_id,
            'dose_number' => 0,
            'status' => 'completed',
            'treatment_date' => Carbon::now()->subMonths(1)->toDateString(),
        ]);

        Sanctum::actingAs($staff);

        $response = $this->postJson('/api/cases/new-exposure', [
            'patient_id' => $patient->patient_id,
            'bite_date' => Carbon::today()->toDateString(),
        ]);

        $response->assertStatus(422);
        $response->assertJsonFragment([
            'message' => 'Patient is not eligible for re-exposure registration. The primary anti-rabies series (Days 0, 3, 7) must be completed first.',
        ]);
    }

    public function test_re_exposure_registration_rejected_if_treatment_appointment_is_still_scheduled()
    {
        $clinic = $this->createClinic();
        $staff = $this->createStaff($clinic, 'registration');

        $patient = Patient::create([
            'clinic_id' => $clinic->id,
            'patient_number' => 'PAT-SCHEDULED-1',
            'first_name' => 'Scheduled',
            'last_name' => 'Patient',
            'birthdate' => '2000-01-01',
            'gender' => 'Male',
        ]);

        $incident = BiteIncident::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'episode_number' => 1,
            'episode_type' => 'primary',
            'bite_date' => Carbon::now()->subMonths(1)->toDateString(),
            'status' => 'completed',
            'created_by' => $staff->id,
        ]);

        foreach ([0, 3, 7] as $dose) {
            TreatmentRecord::create([
                'clinic_id' => $clinic->id,
                'patient_id' => $patient->patient_id,
                'bite_id' => $incident->bite_id,
                'dose_number' => $dose,
                'status' => 'completed',
                'treatment_date' => Carbon::now()->subMonths(1)->toDateString(),
            ]);
        }

        // Active booster appointment scheduled (in-progress booster regimen)
        Appointment::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'appointment_date' => Carbon::tomorrow()->toDateString(),
            'scheduled_date' => Carbon::tomorrow()->toDateString(),
            'status' => 'scheduled',
            'appointment_type' => 'booster',
            'dose_number' => 3,
        ]);

        Sanctum::actingAs($staff);

        $response = $this->postJson('/api/cases/new-exposure', [
            'patient_id' => $patient->patient_id,
            'bite_date' => Carbon::today()->toDateString(),
        ]);

        $response->assertStatus(422);
        $response->assertJsonFragment([
            'message' => 'Patient cannot register a new exposure while an active treatment appointment is still scheduled.',
        ]);
    }

    public function test_form_2_transfer_out_referral_workflow_completes_visit_without_progressing_to_form_3(): void
    {
        $clinic = $this->createClinic();
        $doctor = $this->createDoctor($clinic);
        $patient = Patient::create([
            'clinic_id' => $clinic->id,
            'patient_number' => 'PAT-REF-2026',
            'first_name' => 'Hazel',
            'last_name' => 'Nandong',
            'birthdate' => '2004-05-10',
            'gender' => 'Female',
        ]);

        $incident = BiteIncident::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'case_number' => 'BC-2026-9999',
            'episode_number' => 1,
            'episode_type' => 'primary',
            'bite_date' => Carbon::today()->toDateString(),
            'exposure_type' => 'bite',
            'severity' => 'severe',
            'status' => 'active',
            'created_by' => $doctor->id,
        ]);

        $queue = Queue::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => $incident->bite_id,
            'queue_number' => 1,
            'queue_date' => Carbon::today()->toDateString(),
            'visit_type' => 'new_case',
            'status' => 'waiting',
            'priority' => 'normal',
            'checked_in_by' => $doctor->id,
        ]);

        Appointment::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => $incident->bite_id,
            'appointment_date' => Carbon::today()->addDays(3)->toDateString(),
            'scheduled_date' => Carbon::today()->addDays(3)->toDateString(),
            'status' => 'scheduled',
            'appointment_type' => 'vaccination',
            'dose_number' => 1,
        ]);

        Sanctum::actingAs($doctor);

        $res = $this->postJson('/api/treatment-records', [
            'patient_id' => $patient->patient_id,
            'queue_id' => $queue->queue_id,
            'bite_id' => $incident->bite_id,
            'exposure_category' => 'III',
            'consultation_date' => Carbon::today()->toDateString(),
            'nature_of_visit' => 'new_consultation',
            'consultation_types' => ['general'],
            'chief_complaints' => 'Severe dog bite on neck with active bleeding',
            'diagnosis' => 'Rabies Exposure (PEP Indicated) - Category III',
            'transferred_to_facility' => 'Northern Mindanao Medical Center (NMMC)',
            'transfer_reason' => 'Patient requires RIG and intensive care beyond clinic capacity',
            'complete_referral' => true,
        ]);

        $res->assertCreated();
        $res->assertJsonPath('is_referral_completed', true);

        // Queue ticket is completed, NOT transferred to Station 1 (treatment)
        $queue->refresh();
        $this->assertSame('completed', $queue->status);
        $this->assertStringContainsString('Transferred/Referred', $queue->consultation_notes);

        // Incident is marked transferred_out with facility details
        $incident->refresh();
        $this->assertSame('transferred_out', $incident->status);
        $this->assertSame('Northern Mindanao Medical Center (NMMC)', $incident->transferred_to_facility);
        $this->assertSame('Patient requires RIG and intensive care beyond clinic capacity', $incident->transfer_reason);

        // Future appointment cancelled
        $this->assertDatabaseHas('appointments', [
            'bite_id' => $incident->bite_id,
            'status' => 'cancelled',
        ]);

        // Station 1 has no next patient waiting
        $this->getJson('/api/queue/next?station=treatment')
            ->assertOk()
            ->assertJsonPath('next_patient', null);

        // Treatment record outcome is Transferred/Referred and no vaccines given
        $this->assertDatabaseHas('treatment_records', [
            'patient_id' => $patient->patient_id,
            'bite_id' => $incident->bite_id,
            'outcome' => 'Transferred/Referred',
            'referred_to' => 'Northern Mindanao Medical Center (NMMC)',
            'dose_number' => null,
            'medication_given' => null,
        ]);
    }

    public function test_unchecked_referral_restores_normal_treatment_and_progresses_to_form3(): void
    {
        $clinic = $this->createClinic();
        $doctor = $this->createDoctor($clinic);
        $patient = Patient::create([
            'clinic_id' => $clinic->id,
            'patient_number' => 'PAT-UNCHECK-REF',
            'first_name' => 'Danny',
            'last_name' => 'Pizana',
            'birthdate' => '2002-01-01',
            'gender' => 'Male',
        ]);
        $incident = BiteIncident::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'case_number' => 'CASE-UNCHECK-01',
            'bite_date' => Carbon::today()->toDateString(),
            'animal_type' => 'dog',
            'severity' => 'moderate',
            'status' => 'active',
            'created_by' => $doctor->id,
        ]);
        $queue = Queue::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => $incident->bite_id,
            'queue_number' => 1,
            'queue_date' => Carbon::today()->toDateString(),
            'visit_type' => 'new_case',
            'status' => 'called',
            'priority' => 'normal',
            'queue_category' => 'regular',
            'checked_in_by' => $doctor->id,
        ]);

        Sanctum::actingAs($doctor);

        $res = $this->postJson('/api/treatment-records', [
            'patient_id' => $patient->patient_id,
            'queue_id' => $queue->queue_id,
            'bite_id' => $incident->bite_id,
            'exposure_category' => 'II',
            'consultation_date' => Carbon::today()->toDateString(),
            'nature_of_visit' => 'new_consultation',
            'consultation_types' => ['injury'],
            'chief_complaints' => 'Dog bite on left leg',
            'diagnosis' => 'Rabies Exposure (PEP Indicated)',
            'prescribed_vaccine_type' => 'PCECV',
            'treatment_plan' => 'full_pep',
            'is_referral' => false,
            'complete_referral' => false,
            // Even if stale referral fields were sent, is_referral=false must ignore them
            'transferred_to_facility' => 'Northern Mindanao Medical Center (NMMC)',
            'transfer_reason' => 'Accidental selection',
            'prophylaxis_orders' => [
                'tetanus_category' => 'not_indicated',
                'tetanus_vaccine' => 'none',
                'tetanus_passive' => 'none',
                'rig' => 'none',
            ],
        ]);

        $res->assertCreated();
        $res->assertJsonPath('is_referral_completed', false);

        $incident->refresh();
        $this->assertSame('active', $incident->status);
        $this->assertNull($incident->transferred_to_facility);

        $queue->refresh();
        $this->assertSame('vaccination', $queue->visit_type);
        $this->assertSame('waiting', $queue->status);

        $this->assertDatabaseHas('treatment_records', [
            'patient_id' => $patient->patient_id,
            'bite_id' => $incident->bite_id,
            'referred_to' => null,
            'outcome' => null,
        ]);
    }

    public function test_latest_treatment_record_returns_current_episode_day_0_instead_of_prior_episode_day_7(): void
    {
        $clinic = $this->createClinic();
        $staff = $this->createStaff($clinic, 'registration');

        $patient = Patient::create([
            'clinic_id' => $clinic->id,
            'patient_number' => 'P-2026-REEXP-TEST',
            'first_name' => 'Maria',
            'last_name' => 'ReExposure',
            'birthdate' => '2001-01-01',
            'gender' => 'Female',
        ]);

        // Episode 1: Completed full series (Day 0, Day 3, Day 7) in the past
        $episode1 = BiteIncident::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'episode_number' => 1,
            'episode_type' => 'primary',
            'bite_date' => '2026-06-01',
            'status' => 'completed',
            'created_by' => $staff->id,
        ]);

        TreatmentRecord::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => $episode1->bite_id,
            'dose_number' => 0,
            'status' => 'completed',
            'treatment_date' => '2026-06-01',
            'administered_at' => '2026-06-01 09:00:00',
        ]);
        TreatmentRecord::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => $episode1->bite_id,
            'dose_number' => 3,
            'status' => 'completed',
            'treatment_date' => '2026-06-04',
            'administered_at' => '2026-06-04 09:00:00',
        ]);
        TreatmentRecord::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => $episode1->bite_id,
            'dose_number' => 7,
            'status' => 'completed',
            'treatment_date' => '2026-06-08',
            'administered_at' => '2026-06-08 09:00:00',
        ]);

        // Episode 2: New re-exposure with only Day 0 completed so far
        $episode2 = BiteIncident::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'episode_number' => 2,
            'episode_type' => 're_exposure',
            'bite_date' => '2026-12-05',
            'status' => 'active',
            'created_by' => $staff->id,
        ]);

        $ep2Day0 = TreatmentRecord::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => $episode2->bite_id,
            'dose_number' => 0,
            'status' => 'completed',
            'treatment_date' => '2026-12-05',
            'administered_at' => '2026-12-06 14:00:00',
        ]);

        // Scheduled future Day 3 and a voided Day 3 must NOT override Day 0
        TreatmentRecord::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => $episode2->bite_id,
            'dose_number' => 3,
            'status' => 'scheduled',
            'scheduled_date' => '2026-12-09',
        ]);
        TreatmentRecord::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => $episode2->bite_id,
            'dose_number' => 3,
            'status' => 'completed',
            'treatment_date' => '2026-12-06',
            'administered_at' => '2026-12-06 15:00:00',
            'voided_at' => '2026-12-06 15:05:00',
        ]);

        // Verify both eager-loaded (used by /api/patients) and lazy-loaded relations
        $loaded = Patient::with('latestTreatmentRecord')->findOrFail($patient->patient_id);
        $this->assertNotNull($loaded->latestTreatmentRecord);
        $this->assertSame($ep2Day0->treatment_id, $loaded->latestTreatmentRecord->treatment_id);
        $this->assertSame(0, (int) $loaded->latestTreatmentRecord->dose_number);
        $this->assertSame($episode2->bite_id, $loaded->latestTreatmentRecord->bite_id);

        // Once Episode 2 Day 3 is completed, latestTreatmentRecord advances to Day 3
        $ep2Day3 = TreatmentRecord::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => $episode2->bite_id,
            'dose_number' => 3,
            'status' => 'completed',
            'treatment_date' => '2026-12-09',
            'administered_at' => '2026-12-09 10:00:00',
        ]);

        $reloaded = Patient::with('latestTreatmentRecord')->findOrFail($patient->patient_id);
        $this->assertSame($ep2Day3->treatment_id, $reloaded->latestTreatmentRecord->treatment_id);
        $this->assertSame(3, (int) $reloaded->latestTreatmentRecord->dose_number);
    }

    public function test_transferred_patient_with_new_mobile_consultation_can_check_in_and_shows_schedule_in_matrix(): void
    {
        $clinic = $this->createClinic();
        $staff = $this->createStaff($clinic, 'registration');

        $patient = Patient::create([
            'clinic_id' => $clinic->id,
            'patient_number' => 'P-2026-TRANS-REBOOK',
            'first_name' => 'Cyrill',
            'last_name' => 'Orong',
            'birthdate' => '2003-01-01',
            'gender' => 'Male',
            'registration_source' => 'mobile',
        ]);

        // Episode 1: Transferred/Referred out with no vaccine administered
        $episode1 = BiteIncident::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'episode_number' => 1,
            'episode_type' => 'primary',
            'bite_date' => Carbon::today()->toDateString(),
            'severity' => 'severe',
            'status' => 'transferred_out',
            'transferred_to_facility' => 'NMMC',
            'created_by' => $staff->id,
        ]);

        TreatmentRecord::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => $episode1->bite_id,
            'dose_number' => null,
            'status' => 'completed',
            'nature_of_visit' => 'new_consultation',
            'diagnosis' => 'Category III Exposure',
            'referred_to' => 'NMMC',
            'outcome' => 'Transferred/Referred',
            'consultation_date' => Carbon::today()->toDateString(),
        ]);

        // New mobile bite consultation booked & confirmed for today (due for check-in)
        $newAppt = Appointment::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => null,
            'appointment_type' => 'consultation',
            'dose_number' => null,
            'scheduled_date' => Carbon::today()->toDateString(),
            'appointment_date' => Carbon::today()->toDateString(),
            'status' => 'confirmed',
        ]);

        // 1. PatientRowActions must NOT block Check-In due to Episode 1's transferred_out status
        $loaded = Patient::with(['appointments', 'biteIncidents', 'biteIntakes', 'treatmentRecords', 'queues', 'accounts', 'invitations'])
            ->findOrFail($patient->patient_id);
        $actions = \App\Services\Clinical\PatientRowActions::resolve($loaded);
        $this->assertSame('checkin', $actions['primary']);

        // 2. VaccinationJourneyService matrix must surface the upcoming consultation schedule and awaiting_triage status
        $matrixResult = app(\App\Services\VaccinationJourneyService::class)->buildMatrix(
            $clinic->id,
            null,
            $patient->patient_id,
            $newAppt->appointment_id,
            'all',
            'all',
            1,
            15
        );

        $row = collect($matrixResult['patients'])->firstWhere('patient_id', $patient->patient_id);
        $this->assertNotNull($row);
        $this->assertSame('awaiting_triage', $row['compliance_status']);
        $this->assertSame('transferred_out', $row['bite_incident']['status']);
        $this->assertNotNull($row['next_appointment']);
        $this->assertSame('consultation', $row['next_appointment']['appointment_type']);
        $this->assertSame('Bite Consultation', $row['next_appointment']['label']);
        $this->assertSame('confirmed', $row['next_appointment']['status']);
    }

    public function test_transferred_patient_can_register_new_exposure_as_episode_2_with_clean_form_2(): void
    {
        $clinic = $this->createClinic();
        $staff = $this->createStaff($clinic, 'registration');

        $patient = Patient::create([
            'clinic_id' => $clinic->id,
            'patient_number' => 'P-2026-TRANS-EP2',
            'first_name' => 'Cyrill',
            'last_name' => 'Transferred',
            'birthdate' => '2003-01-01',
            'gender' => 'Male',
        ]);

        // Episode 1: Transferred/Referred out (0 vaccine doses administered)
        $episode1 = BiteIncident::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'episode_number' => 1,
            'episode_type' => 'primary',
            'bite_date' => Carbon::yesterday()->toDateString(),
            'severity' => 'severe',
            'status' => 'transferred_out',
            'transferred_to_facility' => 'NMMC',
            'created_by' => $staff->id,
        ]);

        TreatmentRecord::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => $episode1->bite_id,
            'dose_number' => null,
            'status' => 'completed',
            'nature_of_visit' => 'new_consultation',
            'diagnosis' => 'Category III Exposure',
            'referred_to' => 'NMMC',
            'outcome' => 'Transferred/Referred',
            'consultation_date' => Carbon::yesterday()->toDateString(),
        ]);

        Sanctum::actingAs($staff);

        $response = $this->postJson('/api/cases/new-exposure', [
            'patient_id' => $patient->patient_id,
            'bite_date' => Carbon::today()->toDateString(),
        ]);

        $response->assertCreated();

        $episode2 = BiteIncident::where('patient_id', $patient->patient_id)
            ->orderByDesc('episode_number')
            ->first();
        $this->assertNotNull($episode2);
        $this->assertSame(2, (int) $episode2->episode_number);
        $this->assertNotSame($episode1->bite_id, $episode2->bite_id);

        // Verify Form 2 for Episode 2 has NO prior Episode 1 referral consultations leaked into it
        $form2Res = $this->getJson("/api/treatment-records/patient/{$patient->patient_id}?bite_id={$episode2->bite_id}");
        $form2Res->assertOk();
        $form2Res->assertJsonCount(0, 'previous_consultations');
        $form2Res->assertJsonPath('active_bite_incident.bite_id', $episode2->bite_id);
    }
}

