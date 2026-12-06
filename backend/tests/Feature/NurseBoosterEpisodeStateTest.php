<?php

namespace Tests\Feature;

use App\Models\BiteIncident;
use App\Models\Clinic;
use App\Models\Patient;
use App\Models\TreatmentPlan;
use App\Models\TreatmentRecord;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class NurseBoosterEpisodeStateTest extends TestCase
{
    use RefreshDatabase;

    public function test_latest_treatment_record_prioritizes_latest_episode_and_nurse_patients_includes_treatment_plan(): void
    {
        $clinic = Clinic::create(['name' => 'Test ABTC Clinic']);
        $nurse = User::create([
            'name'      => 'Station 2 Nurse',
            'email'     => 'station2.nurse@example.com',
            'password'  => bcrypt('password123'),
            'clinic_id' => $clinic->id,
            'role'      => 'treatment',
            'is_active' => true,
        ]);

        $patient = Patient::create([
            'clinic_id'     => $clinic->id,
            'first_name'    => 'Cyrill James',
            'last_name'     => 'Orong',
            'date_of_birth' => '2003-01-01',
            'age'           => 23,
            'gender'        => 'male',
            'address'       => 'Tagoloan',
        ]);

        // Episode 1: Completed full PEP with Day 7 having a later treatment_date (Dec 13)
        $ep1 = BiteIncident::create([
            'clinic_id'         => $clinic->id,
            'patient_id'        => $patient->patient_id,
            'created_by'        => $nurse->id,
            'episode_number'    => 1,
            'episode_type'      => 'primary',
            'status'            => 'completed',
            'exposure_category' => 'II',
            'bite_date'         => '2026-12-06',
            'confirmed_at'      => '2026-12-06 08:00:00',
        ]);

        TreatmentPlan::create([
            'clinic_id'  => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id'    => $ep1->bite_id,
            'plan_type'  => 'full_pep',
            'status'     => 'approved',
        ]);

        $ep1Day7 = TreatmentRecord::create([
            'clinic_id'       => $clinic->id,
            'patient_id'      => $patient->patient_id,
            'bite_id'         => $ep1->bite_id,
            'dose_number'     => 7,
            'status'          => 'completed',
            'treatment_date'  => '2026-12-13',
            'administered_at' => '2026-12-13 09:00:00',
        ]);

        // Episode 2: Completed single_booster on an earlier date (Dec 6)
        $ep2 = BiteIncident::create([
            'clinic_id'         => $clinic->id,
            'patient_id'        => $patient->patient_id,
            'created_by'        => $nurse->id,
            'episode_number'    => 2,
            'episode_type'      => 're_exposure',
            'status'            => 'completed',
            'exposure_category' => 'II',
            'bite_date'         => '2026-12-06',
            'confirmed_at'      => '2026-12-06 10:00:00',
        ]);

        TreatmentPlan::create([
            'clinic_id'  => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id'    => $ep2->bite_id,
            'plan_type'  => 'single_booster',
            'status'     => 'approved',
        ]);

        $ep2Booster1 = TreatmentRecord::create([
            'clinic_id'       => $clinic->id,
            'patient_id'      => $patient->patient_id,
            'bite_id'         => $ep2->bite_id,
            'dose_number'     => 0,
            'status'          => 'completed',
            'treatment_date'  => '2026-12-06',
            'administered_at' => '2026-12-06 10:15:00',
        ]);

        // 1. Model relation must return Episode 2's booster, not Episode 1's Day 7
        $patient->refresh();
        $latest = $patient->latestTreatmentRecord;
        $this->assertNotNull($latest);
        $this->assertSame($ep2Booster1->treatment_id, $latest->treatment_id);
        $this->assertSame($ep2->bite_id, $latest->bite_id);
        $this->assertSame(0, (int) $latest->dose_number);
        $this->assertNotSame($ep1Day7->treatment_id, $latest->treatment_id);

        // 2. GET /api/nurse/patients?tab=all must include treatment_plan on bite_incidents
        Sanctum::actingAs($nurse);
        $response = $this->getJson('/api/nurse/patients?tab=all');
        $response->assertOk();

        $row = collect($response->json('data'))->firstWhere('patient_id', $patient->patient_id);
        $this->assertNotNull($row);
        $this->assertSame($ep2->bite_id, $row['latest_treatment_record']['bite_id']);
        $this->assertSame(0, (int) $row['latest_treatment_record']['dose_number']);

        $latestIncident = $row['bite_incidents'][0] ?? null;
        $this->assertNotNull($latestIncident);
        $this->assertSame($ep2->bite_id, $latestIncident['bite_id']);
        $this->assertSame('single_booster', $latestIncident['treatment_plan']['plan_type'] ?? null);
    }

    public function test_treatment_card_exposes_prior_primary_pep_only_for_booster_episodes(): void
    {
        $clinic = Clinic::create(['name' => 'Test ABTC Clinic']);
        $nurse = User::create([
            'name'      => 'Station 2 Nurse',
            'email'     => 'card.nurse@example.com',
            'password'  => bcrypt('password123'),
            'clinic_id' => $clinic->id,
            'role'      => 'treatment',
            'is_active' => true,
        ]);

        $patient = Patient::create([
            'clinic_id'     => $clinic->id,
            'first_name'    => 'Cyrill James',
            'last_name'     => 'Orong',
            'date_of_birth' => '2003-01-01',
            'age'           => 23,
            'gender'        => 'male',
            'address'       => 'Tagoloan',
        ]);

        // Ep 1: Completed full PEP (Day 0, 3, 7)
        $ep1 = BiteIncident::create([
            'clinic_id'         => $clinic->id,
            'patient_id'        => $patient->patient_id,
            'created_by'        => $nurse->id,
            'episode_number'    => 1,
            'episode_type'      => 'primary',
            'status'            => 'completed',
            'exposure_category' => 'II',
            'bite_date'         => '2026-11-01',
            'confirmed_at'      => '2026-11-01 08:00:00',
        ]);
        TreatmentPlan::create([
            'clinic_id'  => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id'    => $ep1->bite_id,
            'plan_type'  => 'full_pep',
            'status'     => 'approved',
        ]);
        foreach ([0 => '2026-11-01', 3 => '2026-11-04', 7 => '2026-11-08'] as $dose => $date) {
            TreatmentRecord::create([
                'clinic_id'       => $clinic->id,
                'patient_id'      => $patient->patient_id,
                'bite_id'         => $ep1->bite_id,
                'dose_number'     => $dose,
                'status'          => 'completed',
                'treatment_date'  => $date,
                'administered_at' => "{$date} 09:00:00",
            ]);
        }

        // Ep 2: Completed single_booster
        $ep2 = BiteIncident::create([
            'clinic_id'         => $clinic->id,
            'patient_id'        => $patient->patient_id,
            'created_by'        => $nurse->id,
            'episode_number'    => 2,
            'episode_type'      => 're_exposure',
            'status'            => 'completed',
            'exposure_category' => 'III',
            'bite_date'         => '2026-12-06',
            'confirmed_at'      => '2026-12-06 08:00:00',
        ]);
        TreatmentPlan::create([
            'clinic_id'  => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id'    => $ep2->bite_id,
            'plan_type'  => 'single_booster',
            'status'     => 'approved',
        ]);
        TreatmentRecord::create([
            'clinic_id'       => $clinic->id,
            'patient_id'      => $patient->patient_id,
            'bite_id'         => $ep2->bite_id,
            'dose_number'     => 0,
            'status'          => 'completed',
            'treatment_date'  => '2026-12-06',
            'administered_at' => '2026-12-06 10:00:00',
        ]);

        // Ep 3: New full_pep a year later
        $ep3 = BiteIncident::create([
            'clinic_id'         => $clinic->id,
            'patient_id'        => $patient->patient_id,
            'created_by'        => $nurse->id,
            'episode_number'    => 3,
            'episode_type'      => 're_exposure',
            'status'            => 'active',
            'exposure_category' => 'III',
            'bite_date'         => '2027-12-10',
            'confirmed_at'      => '2027-12-10 08:00:00',
        ]);
        TreatmentPlan::create([
            'clinic_id'  => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id'    => $ep3->bite_id,
            'plan_type'  => 'full_pep',
            'status'     => 'approved',
        ]);

        Sanctum::actingAs($nurse);

        // Ep 2 (booster): gets prior_primary_pep from Ep 1 + prior_bite_summary
        $ep2Res = $this->getJson("/api/tagoloan-treatment-cards/patient/{$patient->patient_id}?bite_id={$ep2->bite_id}");
        $ep2Res->assertOk();
        $this->assertTrue($ep2Res->json('prior_bite_summary.has_past_bite'));
        $this->assertTrue($ep2Res->json('prior_bite_summary.pep_completed'));
        $this->assertSame($ep1->bite_id, $ep2Res->json('prior_primary_pep.bite_id'));
        $this->assertCount(3, $ep2Res->json('prior_primary_pep.treatment_records'));

        // Ep 3 (new full_pep): prior_bite_summary is true, but prior_primary_pep MUST be null
        $ep3Res = $this->getJson("/api/tagoloan-treatment-cards/patient/{$patient->patient_id}?bite_id={$ep3->bite_id}");
        $ep3Res->assertOk();
        $this->assertTrue($ep3Res->json('prior_bite_summary.has_past_bite'));
        $this->assertTrue($ep3Res->json('prior_bite_summary.pep_completed'));
        $this->assertNull($ep3Res->json('prior_primary_pep'));

        // Ep 1 (first episode): no prior bite and no prior_primary_pep
        $ep1Res = $this->getJson("/api/tagoloan-treatment-cards/patient/{$patient->patient_id}?bite_id={$ep1->bite_id}");
        $ep1Res->assertOk();
        $this->assertFalse($ep1Res->json('prior_bite_summary.has_past_bite'));
        $this->assertNull($ep1Res->json('prior_primary_pep'));
    }
}
