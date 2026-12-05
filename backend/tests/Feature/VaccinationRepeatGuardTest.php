<?php

namespace Tests\Feature;

use App\Models\BiteIncident;
use App\Models\Clinic;
use App\Models\Patient;
use App\Models\Queue;
use App\Models\TreatmentPlan;
use App\Models\TreatmentRecord;
use App\Models\User;
use App\Models\VaccineInventory;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class VaccinationRepeatGuardTest extends TestCase
{
    use RefreshDatabase;

    private function seedEpisode(): array
    {
        $clinic = Clinic::create(['name' => 'Tagoloan RHU']);
        $doctor = User::factory()->create(['clinic_id' => $clinic->id, 'role' => 'triage', 'is_active' => true]);
        $nurse  = User::factory()->create(['clinic_id' => $clinic->id, 'role' => 'treatment', 'is_active' => true]);

        $patient = Patient::create([
            'clinic_id'      => $clinic->id,
            'patient_number' => 'P-2026-9001',
            'first_name'     => 'Jenny',
            'last_name'      => 'Test',
            'gender'         => 'female',
            'age'            => 20,
            'date_of_birth'  => '2006-01-01',
            'address'        => 'Poblacion, Tagoloan',
            'contact_number' => '09171234567',
        ]);

        $incident = BiteIncident::create([
            'clinic_id'         => $clinic->id,
            'patient_id'        => $patient->patient_id,
            'episode_number'    => 1,
            'episode_type'      => 'primary',
            'bite_date'         => Carbon::today()->toDateString(),
            'bite_place'        => 'Poblacion, Tagoloan',
            'exposure_category' => 'II',
            'severity'          => 'moderate',
            'status'            => 'active',
            'created_by'        => $doctor->id,
        ]);

        TreatmentPlan::create([
            'clinic_id'         => $clinic->id,
            'patient_id'        => $patient->patient_id,
            'bite_id'           => $incident->bite_id,
            'plan_type'         => 'full_pep',
            'status'            => 'approved',
            'ordered_dose_days' => [0, 3, 7],
            'decided_by'        => $doctor->id,
            'decided_at'        => now(),
        ]);

        VaccineInventory::create([
            'clinic_id'        => $clinic->id,
            'vaccine_type'     => 'Ok-Ok',
            'batch_number'     => 'BATCH-1232',
            'current_quantity' => 20,
            'expiration_date'  => Carbon::today()->addYear()->toDateString(),
            'status'           => 'active',
            'open_vial_status' => 'unopened',
        ]);

        $queue = Queue::create([
            'clinic_id'    => $clinic->id,
            'patient_id'   => $patient->patient_id,
            'bite_id'      => $incident->bite_id,
            'queue_number' => 2,
            'queue_date'   => Carbon::today()->toDateString(),
            'visit_type'    => 'vaccination',
            'status'        => 'waiting',
            'checked_in_by' => $nurse->id,
        ]);

        return compact('clinic', 'doctor', 'nurse', 'patient', 'incident', 'queue');
    }

    public function test_completed_queue_cannot_be_reused_to_record_another_dose(): void
    {
        extract($this->seedEpisode());
        Sanctum::actingAs($nurse);

        $today = Carbon::today()->toDateString();

        // 1. First save administers Day 0 and marks queue as completed
        $this->postJson('/api/vaccination-records', [
            'patient_id' => $patient->patient_id,
            'bite_id'    => $incident->bite_id,
            'queue_id'   => $queue->queue_id,
            'doses'      => [[
                'period'       => 'Day 0',
                'date'         => $today,
                'route'        => 'IM',
                'vaccine_type' => 'Ok-Ok',
            ]],
        ])->assertCreated();

        $this->assertSame('completed', $queue->fresh()->status);

        // 2. Re-submitting with the same completed queue_id (e.g. via stale notification) must be rejected
        $this->postJson('/api/vaccination-records', [
            'patient_id' => $patient->patient_id,
            'bite_id'    => $incident->bite_id,
            'queue_id'   => $queue->queue_id,
            'doses'      => [[
                'period'       => 'Day 3',
                'date'         => $today,
                'route'        => 'IM',
                'vaccine_type' => 'Ok-Ok',
            ]],
        ])->assertUnprocessable()
          ->assertJsonValidationErrors(['queue_id']);
    }

    public function test_followup_dose_cannot_be_administered_same_day_or_before_minimum_interval(): void
    {
        extract($this->seedEpisode());
        Sanctum::actingAs($nurse);

        $day0 = Carbon::today()->subDay()->toDateString();
        $tooEarlyDay3 = Carbon::today()->toDateString(); // only 1 day after Day 0

        // Administer Day 0
        $this->postJson('/api/vaccination-records', [
            'patient_id' => $patient->patient_id,
            'bite_id'    => $incident->bite_id,
            'doses'      => [[
                'period'       => 'Day 0',
                'date'         => $day0,
                'route'        => 'IM',
                'vaccine_type' => 'Ok-Ok',
            ]],
        ])->assertCreated();

        // Attempt Day 3 on same day as Day 0 -> rejected
        $this->postJson('/api/vaccination-records', [
            'patient_id' => $patient->patient_id,
            'bite_id'    => $incident->bite_id,
            'doses'      => [[
                'period'       => 'Day 3',
                'date'         => $day0,
                'route'        => 'IM',
                'vaccine_type' => 'Ok-Ok',
            ]],
        ])->assertUnprocessable()
          ->assertJsonValidationErrors(['doses']);

        // Attempt Day 3 only 1 day after Day 0 -> rejected
        $this->postJson('/api/vaccination-records', [
            'patient_id' => $patient->patient_id,
            'bite_id'    => $incident->bite_id,
            'doses'      => [[
                'period'       => 'Day 3',
                'date'         => $tooEarlyDay3,
                'route'        => 'IM',
                'vaccine_type' => 'Ok-Ok',
            ]],
        ])->assertUnprocessable()
          ->assertJsonValidationErrors(['doses']);

        // Day 3 on Day 0 + 3 days -> allowed
        $validDay3 = Carbon::parse($day0)->addDays(3)->toDateString();
        $this->postJson('/api/vaccination-records', [
            'patient_id' => $patient->patient_id,
            'bite_id'    => $incident->bite_id,
            'doses'      => [[
                'period'       => 'Day 3',
                'date'         => $validDay3,
                'route'        => 'IM',
                'vaccine_type' => 'Ok-Ok',
            ]],
        ])->assertCreated();

        $this->assertSame(
            2,
            TreatmentRecord::where('bite_id', $incident->bite_id)
                ->whereNotNull('dose_number')
                ->where('status', 'completed')
                ->count()
        );
    }
}
