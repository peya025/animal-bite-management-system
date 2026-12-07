<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\BiteIncident;
use App\Models\Clinic;
use App\Models\Patient;
use App\Models\PatientAccount;
use App\Models\TreatmentPlan;
use App\Models\TreatmentRecord;
use App\Models\User;
use App\Services\AppointmentService;
use App\Services\Mobile\MobileAppointmentService;
use App\Services\Mobile\MobileHistoryService;
use App\Services\MobileVaccinationCardService;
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

    public function test_auto_complete_appointments_does_not_cross_complete_booster_2_from_prior_episode_day_3(): void
    {
        $clinic = Clinic::create(['name' => 'Test ABTC Clinic']);
        $nurse = User::create([
            'name'      => 'Station 2 Nurse',
            'email'     => 'booster2.nurse@example.com',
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

        // Ep 1: Completed full PEP whose Day 3 has a later treatment_date (Dec 10)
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
        TreatmentRecord::create([
            'clinic_id'       => $clinic->id,
            'patient_id'      => $patient->patient_id,
            'bite_id'         => $ep1->bite_id,
            'dose_number'     => 3,
            'status'          => 'completed',
            'treatment_date'  => '2026-12-10',
            'administered_at' => '2026-12-10 09:00:00',
        ]);

        // Ep 2: Active two_dose_booster where only Booster 1 (Day 0) was administered
        $ep2 = BiteIncident::create([
            'clinic_id'         => $clinic->id,
            'patient_id'        => $patient->patient_id,
            'created_by'        => $nurse->id,
            'episode_number'    => 2,
            'episode_type'      => 're_exposure',
            'status'            => 'active',
            'exposure_category' => 'III',
            'bite_date'         => '2026-12-06',
            'confirmed_at'      => '2026-12-06 10:00:00',
        ]);
        TreatmentPlan::create([
            'clinic_id'  => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id'    => $ep2->bite_id,
            'plan_type'  => 'two_dose_booster',
            'status'     => 'approved',
        ]);
        TreatmentRecord::create([
            'clinic_id'       => $clinic->id,
            'patient_id'      => $patient->patient_id,
            'bite_id'         => $ep2->bite_id,
            'dose_number'     => 0,
            'status'          => 'completed',
            'treatment_date'  => '2026-12-06',
            'administered_at' => '2026-12-06 10:15:00',
            'vaccine_brand'   => 'speeda',
            'route'           => 'IM',
        ]);

        // Booster 2 (dose_number = 3) scheduled for Dec 9
        $booster2Appt = Appointment::create([
            'clinic_id'        => $clinic->id,
            'patient_id'       => $patient->patient_id,
            'bite_id'          => $ep2->bite_id,
            'appointment_type' => 'follow_up_vaccination',
            'dose_number'      => 3,
            'appointment_date' => '2026-12-09',
            'scheduled_date'   => '2026-12-09',
            'status'           => 'scheduled',
        ]);

        // 1. Running autoCompleteAdministeredAppointments() must NOT complete Ep 2's Booster 2
        app(AppointmentService::class)->autoCompleteAdministeredAppointments();
        $booster2Appt->refresh();
        $this->assertSame('scheduled', $booster2Appt->status);

        // 2. Even if an orphan appointment row had status='completed' with no TreatmentRecord,
        // MobileVaccinationCardService must NOT report Booster 2 or Episode 2 as completed.
        $booster2Appt->update(['status' => 'completed']);
        $card = app(MobileVaccinationCardService::class)->buildCard($patient->fresh());
        $this->assertSame('ACTIVE', $card['status']);
        $this->assertSame(1, $card['progress']['completed_doses']);
        $this->assertSame(2, $card['progress']['total_doses']);

        $booster2Dose = collect($card['doses'])->firstWhere('dose_number', 3);
        $this->assertNotNull($booster2Dose);
        $this->assertSame('scheduled', $booster2Dose['status']);
        $this->assertNull($booster2Dose['administered_date']);
    }

    public function test_mobile_appointments_and_history_use_booster_labels_and_per_episode_dose_counts(): void
    {
        $clinic = Clinic::create(['name' => 'Test ABTC Clinic']);
        $nurse = User::create([
            'name'      => 'Station 2 Nurse',
            'email'     => 'mobile.hist.nurse@example.com',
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

        $account = PatientAccount::create([
            'name'     => 'Cyrill James Orong',
            'email'    => 'cyrill.mobile@example.com',
            'password' => bcrypt('password123'),
        ]);
        $account->patients()->attach($patient->patient_id, [
            'relationship' => 'self',
            'status'       => 'verified',
        ]);

        // Ep 1: single_booster completed (1 of 1)
        $ep1 = BiteIncident::create([
            'clinic_id'         => $clinic->id,
            'patient_id'        => $patient->patient_id,
            'created_by'        => $nurse->id,
            'episode_number'    => 1,
            'episode_type'      => 're_exposure',
            'status'            => 'completed',
            'exposure_category' => 'III',
            'bite_date'         => now()->subDays(10)->toDateString(),
            'confirmed_at'      => now()->subDays(10),
        ]);
        TreatmentPlan::create([
            'clinic_id'  => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id'    => $ep1->bite_id,
            'plan_type'  => 'single_booster',
            'status'     => 'approved',
        ]);
        TreatmentRecord::create([
            'clinic_id'       => $clinic->id,
            'patient_id'      => $patient->patient_id,
            'bite_id'         => $ep1->bite_id,
            'dose_number'     => 0,
            'status'          => 'completed',
            'treatment_date'  => now()->subDays(10)->toDateString(),
            'administered_at' => now()->subDays(10),
            'vaccine_brand'   => 'speeda',
        ]);

        // Ep 2: two_dose_booster (Booster 1 done today, Booster 2 scheduled in 3 days)
        $ep2 = BiteIncident::create([
            'clinic_id'         => $clinic->id,
            'patient_id'        => $patient->patient_id,
            'created_by'        => $nurse->id,
            'episode_number'    => 2,
            'episode_type'      => 're_exposure',
            'status'            => 'active',
            'exposure_category' => 'III',
            'bite_date'         => now()->toDateString(),
            'confirmed_at'      => now(),
        ]);
        TreatmentPlan::create([
            'clinic_id'  => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id'    => $ep2->bite_id,
            'plan_type'  => 'two_dose_booster',
            'status'     => 'approved',
        ]);
        $ep2B1 = TreatmentRecord::create([
            'clinic_id'       => $clinic->id,
            'patient_id'      => $patient->patient_id,
            'bite_id'         => $ep2->bite_id,
            'dose_number'     => 0,
            'status'          => 'completed',
            'treatment_date'  => now()->toDateString(),
            'administered_at' => now(),
            'vaccine_brand'   => 'speeda',
        ]);
        $ep2B2Date = now()->addDays(3)->toDateString();
        $ep2B2Appt = Appointment::create([
            'clinic_id'        => $clinic->id,
            'patient_id'       => $patient->patient_id,
            'bite_id'          => $ep2->bite_id,
            'appointment_type' => 'follow_up_vaccination',
            'dose_number'      => 3,
            'appointment_date' => $ep2B2Date,
            'scheduled_date'   => $ep2B2Date,
            'status'           => 'scheduled',
        ]);

        // 1. MobileAppointmentService (Schedule Calendar source)
        $appts = app(MobileAppointmentService::class)->getAppointmentsForAccount($account);
        $b2ApptRow = collect($appts)->firstWhere('appointment_id', $ep2B2Appt->appointment_id);
        $this->assertNotNull($b2ApptRow);
        $this->assertSame('Booster 2 (Day 3)', $b2ApptRow['dose_name']);
        $this->assertSame('Anti-rabies vaccine · Booster 2 (Day 3)', $b2ApptRow['type_label']);

        // 2. MobileHistoryService (History timeline + active case banner)
        $history = app(MobileHistoryService::class)->getHistory($account, $patient->patient_id);

        $this->assertStringContainsString('Next: Booster 2 (Day 3)', $history['active_case']['next_dose_text']);

        $records = collect($history['records']);
        $b1Rec = $records->firstWhere('id', 'vac-' . $ep2B1->treatment_id);
        $this->assertNotNull($b1Rec);
        $this->assertSame('Anti-rabies vaccine · Booster 1 (Day 0)', $b1Rec['title']);
        $this->assertSame(1, $b1Rec['completed_doses']);
        $this->assertSame(2, $b1Rec['total_doses']);
        $this->assertSame('1 of 2 done', $b1Rec['dose_label']);

        $b2AppHist = $records->firstWhere('id', 'app-' . $ep2B2Appt->appointment_id);
        $this->assertNotNull($b2AppHist);
        $this->assertSame('Anti-rabies vaccine · Booster 2 (Day 3)', $b2AppHist['title']);
    }
}
