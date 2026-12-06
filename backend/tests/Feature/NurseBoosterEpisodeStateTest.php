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
}
