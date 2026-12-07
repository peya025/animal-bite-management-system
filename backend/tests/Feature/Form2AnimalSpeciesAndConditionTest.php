<?php

namespace Tests\Feature;

use App\Models\{BiteIncident, BiteIncidentIntake, Clinic, Patient, PatientAccount, Queue, TagoloanTreatmentCard, User, VaccineInventory};
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class Form2AnimalSpeciesAndConditionTest extends TestCase
{
    use RefreshDatabase;

    private Clinic $clinic;
    private User $doctor;
    private User $nurse;
    private Patient $patient;
    private BiteIncident $incident;
    private Queue $queue;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(Carbon::create(2026, 11, 7, 9, 30));

        $this->clinic = Clinic::create(['name' => 'Tagoloan RHU ABTC']);
        $this->doctor = User::factory()->create([
            'clinic_id' => $this->clinic->id,
            'role' => 'triage',
            'is_active' => true,
        ]);
        $this->nurse = User::factory()->create([
            'clinic_id' => $this->clinic->id,
            'role' => 'treatment',
            'is_active' => true,
        ]);
        $this->patient = Patient::create([
            'clinic_id' => $this->clinic->id,
            'patient_number' => 'PAT-2026-901',
            'first_name' => 'Cyrill',
            'last_name' => 'Orong',
            'gender' => 'male',
        ]);
        $this->incident = BiteIncident::create([
            'clinic_id' => $this->clinic->id,
            'patient_id' => $this->patient->patient_id,
            'bite_date' => '2026-11-06',
            'bite_place' => 'Poblacion, Tagoloan',
            'severity' => 'moderate',
            'animal_type' => 'dog',
            'animal_observation_status' => 'unknown',
            'status' => 'active',
            'episode_type' => 'primary',
            'episode_number' => 1,
            'created_by' => $this->doctor->id,
        ]);
        $this->queue = Queue::create([
            'clinic_id' => $this->clinic->id,
            'patient_id' => $this->patient->patient_id,
            'bite_id' => $this->incident->bite_id,
            'queue_number' => 1,
            'queue_date' => '2026-11-07',
            'visit_type' => 'new_case',
            'status' => 'in_consultation',
            'checked_in_by' => $this->doctor->id,
        ]);

        VaccineInventory::create([
            'clinic_id' => $this->clinic->id,
            'vaccine_type' => 'Purified Chick Embryo Cell Vaccine (PCECV)',
            'brand_name' => 'Rabipur',
            'batch_number' => 'RAB-2026-91',
            'current_quantity' => 50,
            'expiration_date' => '2027-12-31',
            'status' => 'active',
        ]);
    }

    private function baseForm2Payload(array $overrides = []): array
    {
        return array_replace([
            'patient_id' => $this->patient->patient_id,
            'bite_id' => $this->incident->bite_id,
            'queue_id' => $this->queue->queue_id,
            'exposure_category' => 'II',
            'place_of_exposure' => 'Poblacion, Tagoloan',
            'animal_type' => 'cat',
            'animal_condition' => 'sick',
            'nature_of_visit' => 'new_consultation',
            'consultation_types' => ['injury'],
            'chief_complaints' => 'Cat scratch on right forearm',
            'consultation_date' => '2026-11-07',
            'treatment_plan' => 'full_pep',
            'prescribed_vaccine_type' => 'Rabipur',
            'prophylaxis_orders' => [
                'tetanus_category' => 'not_indicated',
                'tetanus_vaccine' => 'none',
                'tetanus_passive' => 'none',
                'rig' => 'none',
            ],
        ], $overrides);
    }

    public function test_form2_saves_species_other_and_condition_and_reflects_readonly_in_form3(): void
    {
        Sanctum::actingAs($this->doctor);

        // Save full Animal section from Form 2 (species + other, ICD-10, ownership, observation availability, condition)
        $this->postJson('/api/treatment-records', $this->baseForm2Payload([
            'animal_type' => 'other',
            'animal_type_other' => 'Monkey',
            'animal_status' => 'stray',
            'animal_available' => 'no',
            'animal_condition' => 'died',
            'icd_code' => 'W55.81',
        ]))->assertCreated();

        $this->incident->refresh();
        $this->assertSame('other', $this->incident->animal_type);
        $this->assertSame('Monkey', $this->incident->animal_type_others);
        $this->assertSame('stray', $this->incident->animal_status);
        $this->assertFalse($this->incident->animal_available);
        $this->assertTrue($this->incident->animal_available_answered);
        $this->assertSame('died', $this->incident->animal_observation_status);

        // Form 2 read endpoint returns the saved Animal section + ICD-10
        $this->getJson("/api/treatment-records/patient/{$this->patient->patient_id}?bite_id={$this->incident->bite_id}")
            ->assertOk()
            ->assertJsonPath('animal_type', 'other')
            ->assertJsonPath('animal_type_others', 'Monkey')
            ->assertJsonPath('animal_status', 'stray')
            ->assertJsonPath('animal_available', false)
            ->assertJsonPath('animal_available_answered', true)
            ->assertJsonPath('animal_condition', 'died')
            ->assertJsonPath('icd_code', 'W55.81');

        // Form 3 read endpoint reflects Form 2's full Animal section + ICD-10
        Sanctum::actingAs($this->nurse);
        $this->getJson("/api/tagoloan-treatment-cards/patient/{$this->patient->patient_id}?bite_id={$this->incident->bite_id}")
            ->assertOk()
            ->assertJsonPath('bite_incident.animal_type', 'other')
            ->assertJsonPath('bite_incident.animal_type_others', 'Monkey')
            ->assertJsonPath('bite_incident.animal_status', 'stray')
            ->assertJsonPath('bite_incident.animal_available', false)
            ->assertJsonPath('bite_incident.animal_observation_status', 'died')
            ->assertJsonPath('bite_incident.icd_code', 'W55.81');

        // Form 3 treatment card save CANNOT overwrite any Animal field or ICD-10, while still saving exposure mode/body part
        $this->postJson('/api/tagoloan-treatment-cards', [
            'patient_id' => $this->patient->patient_id,
            'bite_id' => $this->incident->bite_id,
            'card_date' => '2026-11-07',
            'mode_of_exposure' => 'transdermal_bite',
            'body_part_exposed' => 'upper_extremities',
            'animal_type' => 'dog',
            'animal_condition' => 'healthy',
            'animal_status' => 'owned',
            'animal_available' => 'yes',
            'icd10_code' => 'W54.0',
        ])->assertOk();

        $this->incident->refresh();
        $this->assertSame('other', $this->incident->animal_type);
        $this->assertSame('Monkey', $this->incident->animal_type_others);
        $this->assertSame('stray', $this->incident->animal_status);
        $this->assertFalse($this->incident->animal_available);
        $this->assertSame('died', $this->incident->animal_observation_status);
        $this->assertSame('transdermal_bite', $this->incident->exposure_mode);
        $this->assertDatabaseHas('tagoloan_treatment_cards', [
            'bite_id' => $this->incident->bite_id,
            'icd10_code' => 'W55.81',
        ]);

        // Form 3 vaccination record save ALSO cannot overwrite any Animal field or ICD-10
        $this->postJson('/api/vaccination-records', [
            'patient_id' => $this->patient->patient_id,
            'bite_id' => $this->incident->bite_id,
            'mode_of_exposure' => ['scratch_abrasion'],
            'body_part_affected' => ['upper_extremities'],
            'animal_type' => 'cat',
            'animal_condition' => 'healthy',
            'animal_status' => 'owned',
            'animal_available' => 'yes',
            'icd_code' => 'W55.03',
            'doses' => [[
                'period' => 'Day 0',
                'date' => '2026-11-07',
                'route' => 'ID',
                'vaccine_type' => 'Purified Chick Embryo Cell Vaccine (PCECV)',
            ]],
        ])->assertCreated();

        $this->incident->refresh();
        $this->assertSame('other', $this->incident->animal_type);
        $this->assertSame('Monkey', $this->incident->animal_type_others);
        $this->assertSame('stray', $this->incident->animal_status);
        $this->assertFalse($this->incident->animal_available);
        $this->assertSame('died', $this->incident->animal_observation_status);
        $this->assertSame('scratch_abrasion', $this->incident->exposure_mode);
        $this->assertDatabaseHas('tagoloan_treatment_cards', [
            'bite_id' => $this->incident->bite_id,
            'icd10_code' => 'W55.81',
        ]);
    }

    public function test_form2_switching_from_other_to_dog_clears_other_text_and_overrides_stale_card(): void
    {
        $card = TagoloanTreatmentCard::create([
            'clinic_id' => $this->clinic->id,
            'patient_id' => $this->patient->patient_id,
            'bite_id' => $this->incident->bite_id,
            'card_date' => '2026-11-06',
            'exposure_category' => 'II',
            'animal_type' => 'other',
            'animal_type_others' => 'StaleBat',
            'created_by' => $this->nurse->id,
        ]);

        Sanctum::actingAs($this->doctor);
        $this->postJson('/api/treatment-records', $this->baseForm2Payload([
            'animal_type' => 'other',
            'animal_type_other' => 'Bat',
            'animal_condition' => 'sick',
        ]))->assertCreated();

        $this->postJson('/api/treatment-records', $this->baseForm2Payload([
            'animal_type' => 'dog',
            'animal_condition' => 'healthy',
        ]))->assertCreated();

        $this->incident->refresh();
        $this->assertSame('dog', $this->incident->animal_type);
        $this->assertNull($this->incident->animal_type_others);
        $this->assertSame('healthy', $this->incident->animal_observation_status);

        // Card accessor and Form 3 API must reflect Form 2's updated species, never stale card snapshot
        $this->assertSame('dog', $card->fresh()->animal_type);
        $this->assertNull($card->fresh()->animal_type_others);

        $this->getJson("/api/tagoloan-treatment-cards/patient/{$this->patient->patient_id}?bite_id={$this->incident->bite_id}")
            ->assertOk()
            ->assertJsonPath('bite_incident.animal_type', 'dog')
            ->assertJsonPath('bite_incident.animal_type_others', null)
            ->assertJsonPath('existing_card.animal_type', 'dog')
            ->assertJsonPath('existing_card.animal_type_others', null);
    }

    public function test_form2_updates_linked_intake_and_validates_species_and_condition(): void
    {
        $account = PatientAccount::create([
            'name' => 'Cyrill Orong',
            'email' => 'cyrill@patient.test',
            'phone' => '09171234569',
            'password' => bcrypt('password123'),
        ]);
        $intake = BiteIncidentIntake::create([
            'clinic_id' => $this->clinic->id,
            'patient_id' => $this->patient->patient_id,
            'patient_account_id' => $account->id,
            'bite_id' => $this->incident->bite_id,
            'bite_date' => '2026-11-06',
            'bite_place' => 'Poblacion, Tagoloan',
            'site_washed' => true,
            'exposure_type' => 'bite',
            'animal_type' => 'dog',
            'animal_status' => 'owned',
            'animal_condition_reported' => 'unknown',
            'status' => 'reviewed',
        ]);

        Sanctum::actingAs($this->doctor);

        // Invalid species
        $this->postJson('/api/treatment-records', $this->baseForm2Payload([
            'animal_type' => 'invalid_species',
        ]))->assertUnprocessable()->assertJsonValidationErrors('animal_type');

        // "other" without specify text
        $this->postJson('/api/treatment-records', $this->baseForm2Payload([
            'animal_type' => 'other',
            'animal_type_other' => '',
        ]))->assertUnprocessable()->assertJsonValidationErrors('animal_type_other');

        // Invalid condition
        $this->postJson('/api/treatment-records', $this->baseForm2Payload([
            'animal_condition' => 'invalid_cond',
        ]))->assertUnprocessable()->assertJsonValidationErrors('animal_condition');

        // Invalid ownership & availability
        $this->postJson('/api/treatment-records', $this->baseForm2Payload([
            'animal_status' => 'wild_invalid',
        ]))->assertUnprocessable()->assertJsonValidationErrors('animal_status');
        $this->postJson('/api/treatment-records', $this->baseForm2Payload([
            'animal_available' => 'maybe',
        ]))->assertUnprocessable()->assertJsonValidationErrors('animal_available');

        // Valid update syncs both incident and intake
        $this->postJson('/api/treatment-records', $this->baseForm2Payload([
            'animal_type' => 'cat',
            'animal_status' => 'stray',
            'animal_available' => 'unknown',
            'animal_condition' => 'healthy',
            'icd_code' => 'W55.01',
        ]))->assertCreated();

        $intake->refresh();
        $this->assertSame('cat', $intake->animal_type);
        $this->assertSame('stray', $intake->animal_status);
        $this->assertNull($intake->animal_available);
        $this->assertSame('healthy', $intake->animal_condition_reported);
        $this->incident->refresh();
        $this->assertTrue($this->incident->animal_available_answered);
        $this->assertNull($this->incident->animal_available);
    }

    public function test_category_1_transfer_out_backwards_compat_and_post_vaccination_lock(): void
    {
        Sanctum::actingAs($this->doctor);

        // Category I persists species and condition
        $this->postJson('/api/treatment-records', $this->baseForm2Payload([
            'exposure_category' => 'I',
            'animal_type' => 'other',
            'animal_type_other' => 'Rabbit',
            'animal_condition' => 'healthy',
            'prescribed_vaccine_type' => null,
            'treatment_plan' => 'no_vaccine',
        ]))->assertCreated();

        $this->incident->refresh();
        $this->assertSame('other', $this->incident->animal_type);
        $this->assertSame('Rabbit', $this->incident->animal_type_others);
        $this->assertSame('healthy', $this->incident->animal_observation_status);

        // Omitting animal_type / animal_condition preserves existing incident values
        $payloadWithoutAnimal = $this->baseForm2Payload(['exposure_category' => 'II']);
        unset($payloadWithoutAnimal['animal_type'], $payloadWithoutAnimal['animal_condition']);
        $this->postJson('/api/treatment-records', $payloadWithoutAnimal)->assertCreated();

        $this->incident->refresh();
        $this->assertSame('other', $this->incident->animal_type);
        $this->assertSame('Rabbit', $this->incident->animal_type_others);
        $this->assertSame('healthy', $this->incident->animal_observation_status);

        // Nurse administers Day 0 -> locks Form 2
        Sanctum::actingAs($this->nurse);
        $this->postJson('/api/vaccination-records', [
            'patient_id' => $this->patient->patient_id,
            'bite_id' => $this->incident->bite_id,
            'doses' => [[
                'period' => 'Day 0',
                'date' => '2026-11-07',
                'route' => 'ID',
                'vaccine_type' => 'Purified Chick Embryo Cell Vaccine (PCECV)',
            ]],
        ])->assertCreated();

        // Doctor cannot alter species or condition after vaccination is administered
        Sanctum::actingAs($this->doctor);
        $this->postJson('/api/treatment-records', $this->baseForm2Payload([
            'animal_type' => 'dog',
            'animal_condition' => 'sick',
        ]))->assertUnprocessable()->assertJsonPath('locked', true);

        $this->incident->refresh();
        $this->assertSame('other', $this->incident->animal_type);
        $this->assertSame('Rabbit', $this->incident->animal_type_others);
        $this->assertSame('healthy', $this->incident->animal_observation_status);
    }

    public function test_module_config_condition_required_and_hidden_rules(): void
    {
        $configService = app(\App\Services\Clinic\ClinicModuleConfigService::class);
        $config = $configService->getOrCreateConfigForClinic($this->clinic->id);

        // When required, empty animal_condition is rejected
        $rules = $config->field_rules;
        $rules['animal_condition_reported'] = 'required';
        $config->update(['field_rules' => $rules]);

        Sanctum::actingAs($this->doctor);
        $this->postJson('/api/treatment-records', $this->baseForm2Payload([
            'animal_condition' => '',
        ]))->assertUnprocessable()->assertJsonValidationErrors('animal_condition');

        // When hidden, even if animal_observation_status is required, hidden condition does not block Form 2 save
        $rules['animal_condition_reported'] = 'hidden';
        $rules['animal_observation_status'] = 'required';
        $config->update(['field_rules' => $rules]);

        $this->postJson('/api/treatment-records', $this->baseForm2Payload([
            'animal_condition' => null,
        ]))->assertCreated();
    }
}
