<?php

namespace Database\Seeders;

use App\Models\Appointment;
use App\Models\BiteIncident;
use App\Models\Clinic;
use App\Models\Patient;
use App\Models\Queue;
use App\Models\TreatmentPlan;
use App\Models\TreatmentRecord;
use App\Models\User;
use App\Models\VaccineInventory;
use App\Services\Messaging\AppointmentEmailEvents;
use Carbon\Carbon;
use Illuminate\Database\Seeder;

/**
 * Seeds end-to-end workflow test patients, including Re-Exposure scenarios:
 *
 *  1. PAT-WF-001 (Completed Primary PEP -> Ready for Re-Exposure Check-In at Registration)
 *  2. PAT-WF-002 (Re-Exposure Checked In -> Awaiting Doctor Triage Assessment)
 *  3. PAT-WF-003 (Re-Exposure Approved 2-Dose Booster -> Ready for Nurse Day 0 Booster)
 *  4. PAT-WF-004 (Re-Exposure Day 0 Done -> Day 3 Booster Follow-Up Due Today)
 *
 * Usage:
 *   php artisan db:seed --class=WorkflowReExposureTestSeeder
 */
class WorkflowReExposureTestSeeder extends Seeder
{
    public function run(): void
    {
        $clinic = Clinic::first();
        if (! $clinic) {
            $this->call([
                DefaultClinicSeeder::class,
                QuickLoginDemoSeeder::class,
                DefaultClinicConfigSeeder::class,
            ]);
            $clinic = Clinic::first();
        }

        // Ensure active vaccine inventory exists for Nurse Treatment testing
        if (! VaccineInventory::where('clinic_id', $clinic->id)->where('status', 'active')->exists()) {
            $this->call(VaccineInventorySeeder::class);
        }

        $registrationUser = User::where('clinic_id', $clinic->id)->where('role', 'registration')->first()
            ?? User::where('clinic_id', $clinic->id)->first();
        $doctorUser = User::where('clinic_id', $clinic->id)->where('role', 'triage')->first()
            ?? $registrationUser;
        $nurseUser = User::where('clinic_id', $clinic->id)->where('role', 'treatment')->first()
            ?? $registrationUser;

        $regId = $registrationUser?->id ?? 1;
        $docId = $doctorUser?->id ?? 1;
        $nurseId = $nurseUser?->id ?? 1;

        $today = Carbon::today();
        $nextQueueNumber = ((int) Queue::where('clinic_id', $clinic->id)
            ->whereDate('queue_date', $today->toDateString())
            ->max('queue_number')) + 1;

        // ─────────────────────────────────────────────────────────────────────
        // 1. PAT-WF-001: Completed Primary PEP (Ready for Re-Exposure Check-In)
        // ─────────────────────────────────────────────────────────────────────
        $p1 = $this->upsertPatient($clinic->id, 'PAT-WF-001', [
            'first_name' => 'Marco',
            'last_name' => 'Villanueva',
            'gender' => 'male',
            'age' => 29,
            'date_of_birth' => '1997-05-14',
            'contact_number' => '09171000001',
            'address' => 'Poblacion, Tagoloan, Misamis Oriental',
            'emergency_contact_name' => 'Lorna Villanueva',
            'emergency_contact_number' => '09171000002',
            'registered_by' => $regId,
            'registration_source' => 'staff',
        ]);

        $this->seedCompletedPrimaryEpisode($clinic->id, $p1->patient_id, $docId, $nurseId, $today->copy()->subDays(45));

        // ─────────────────────────────────────────────────────────────────────
        // 2. PAT-WF-002: Re-Exposure Checked In -> Awaiting Doctor Triage
        // ─────────────────────────────────────────────────────────────────────
        $p2 = $this->upsertPatient($clinic->id, 'PAT-WF-002', [
            'first_name' => 'Clarissa',
            'last_name' => 'Dizon',
            'gender' => 'female',
            'age' => 34,
            'date_of_birth' => '1992-09-22',
            'contact_number' => '09172000001',
            'address' => 'Sta. Ana, Tagoloan, Misamis Oriental',
            'emergency_contact_name' => 'Ramon Dizon',
            'emergency_contact_number' => '09172000002',
            'registered_by' => $regId,
            'registration_source' => 'staff',
        ]);

        $this->seedCompletedPrimaryEpisode($clinic->id, $p2->patient_id, $docId, $nurseId, $today->copy()->subDays(60));

        $p2Episode2 = BiteIncident::firstOrCreate(
            [
                'clinic_id' => $clinic->id,
                'patient_id' => $p2->patient_id,
                'episode_number' => 2,
            ],
            [
                'episode_type' => 'pending_assessment',
                'is_previously_vaccinated' => true,
                'verification_source' => 'system_record',
                'status' => 'awaiting_assessment',
                'exposure_type' => 'unassessed',
                'severity' => 'unassessed',
                'bite_date' => $today->toDateString(),
                'bite_date_is_provisional' => false,
                'remarks' => 'Returning patient with completed primary PEP. New bite awaits Doctor Triage assessment.',
                'created_by' => $regId,
            ]
        );

        Queue::firstOrCreate(
            [
                'clinic_id' => $clinic->id,
                'patient_id' => $p2->patient_id,
                'queue_date' => $today->toDateString(),
            ],
            [
                'bite_id' => $p2Episode2->bite_id,
                'queue_number' => $nextQueueNumber++,
                'visit_type' => 'new_case',
                'queue_category' => 'regular',
                'priority' => 'normal',
                'status' => 'waiting',
                'checked_in_at' => now()->subMinutes(15),
                'checked_in_by' => $regId,
                'check_in_notes' => 'Re-exposure check-in: completed primary PEP 60 days ago.',
            ]
        );

        // ─────────────────────────────────────────────────────────────────────
        // 3. PAT-WF-003: Re-Exposure Approved (2-Dose Booster) -> Nurse Day 0
        // ─────────────────────────────────────────────────────────────────────
        $p3 = $this->upsertPatient($clinic->id, 'PAT-WF-003', [
            'first_name' => 'Rafael',
            'last_name' => 'Soriano',
            'gender' => 'male',
            'age' => 41,
            'date_of_birth' => '1985-02-10',
            'contact_number' => '09173000001',
            'address' => 'Baluarte, Tagoloan, Misamis Oriental',
            'emergency_contact_name' => 'Teresa Soriano',
            'emergency_contact_number' => '09173000002',
            'registered_by' => $regId,
            'registration_source' => 'staff',
        ]);

        $this->seedCompletedPrimaryEpisode($clinic->id, $p3->patient_id, $docId, $nurseId, $today->copy()->subDays(90));

        $p3Episode2 = BiteIncident::firstOrCreate(
            [
                'clinic_id' => $clinic->id,
                'patient_id' => $p3->patient_id,
                'episode_number' => 2,
            ],
            [
                'episode_type' => 're_exposure',
                'is_previously_vaccinated' => true,
                'verification_source' => 'system_record',
                'status' => 'active',
                'bite_date' => $today->toDateString(),
                'bite_place' => 'Baluarte, Tagoloan',
                'site_washed' => true,
                'exposure_type' => 'bite',
                'severity' => 'severe',
                'animal_type' => 'dog',
                'animal_status' => 'owned',
                'animal_observation_status' => 'healthy',
                'body_part_exposed' => 'Right Calf',
                'wound_description' => 'Single superficial puncture wound',
                'remarks' => 'Re-exposure episode assessed by Doctor; approved for 2-dose booster.',
                'confirmed_by' => $docId,
                'confirmed_at' => now()->subMinutes(10),
                'created_by' => $regId,
            ]
        );

        TreatmentPlan::firstOrCreate(
            [
                'clinic_id' => $clinic->id,
                'bite_id' => $p3Episode2->bite_id,
            ],
            [
                'patient_id' => $p3->patient_id,
                'plan_type' => 'two_dose_booster',
                'status' => 'approved',
                'ordered_dose_days' => [0, 3],
                'doctor_decision_notes' => 'Previously completed primary PEP. Approved for 2-dose booster (Day 0 & Day 3); no RIG required.',
                'decided_by' => $docId,
                'decided_at' => now()->subMinutes(10),
            ]
        );

        $p3Appt0 = AppointmentEmailEvents::withoutCreatedObserver(fn () => Appointment::firstOrCreate(
            [
                'clinic_id' => $clinic->id,
                'patient_id' => $p3->patient_id,
                'bite_id' => $p3Episode2->bite_id,
                'dose_number' => 0,
            ],
            [
                'appointment_type' => 'booster',
                'appointment_date' => $today->toDateString(),
                'ideal_date' => $today->toDateString(),
                'scheduled_date' => $today->copy()->setHour(9)->setMinute(0),
                'status' => 'scheduled',
                'booking_channel' => 'walk_in',
                'notes' => 'Re-exposure Booster Day 0',
                'created_by' => $docId,
            ]
        ));

        Queue::firstOrCreate(
            [
                'clinic_id' => $clinic->id,
                'patient_id' => $p3->patient_id,
                'queue_date' => $today->toDateString(),
            ],
            [
                'bite_id' => $p3Episode2->bite_id,
                'appointment_id' => $p3Appt0->appointment_id,
                'queue_number' => $nextQueueNumber++,
                'visit_type' => 'follow_up',
                'queue_category' => 'regular',
                'priority' => 'normal',
                'status' => 'waiting',
                'checked_in_at' => now()->subMinutes(8),
                'checked_in_by' => $regId,
                'handled_by' => $docId,
                'check_in_notes' => 'Doctor approved 2-dose booster. Ready for Nurse Day 0 administration.',
            ]
        );

        // ─────────────────────────────────────────────────────────────────────
        // 4. PAT-WF-004: Re-Exposure Day 3 Booster Follow-Up Due Today
        // ─────────────────────────────────────────────────────────────────────
        $p4 = $this->upsertPatient($clinic->id, 'PAT-WF-004', [
            'first_name' => 'Bianca',
            'last_name' => 'Navarro',
            'gender' => 'female',
            'age' => 26,
            'date_of_birth' => '2000-07-08',
            'contact_number' => '09174000001',
            'address' => 'Sugbongcogon, Tagoloan, Misamis Oriental',
            'emergency_contact_name' => 'Daniel Navarro',
            'emergency_contact_number' => '09174000002',
            'registered_by' => $regId,
            'registration_source' => 'staff',
        ]);

        $this->seedCompletedPrimaryEpisode($clinic->id, $p4->patient_id, $docId, $nurseId, $today->copy()->subDays(120));

        $threeDaysAgo = $today->copy()->subDays(3);
        $p4Episode2 = BiteIncident::firstOrCreate(
            [
                'clinic_id' => $clinic->id,
                'patient_id' => $p4->patient_id,
                'episode_number' => 2,
            ],
            [
                'episode_type' => 're_exposure',
                'is_previously_vaccinated' => true,
                'verification_source' => 'system_record',
                'status' => 'active',
                'bite_date' => $threeDaysAgo->toDateString(),
                'bite_place' => 'Sugbongcogon, Tagoloan',
                'site_washed' => true,
                'exposure_type' => 'scratch',
                'severity' => 'moderate',
                'animal_type' => 'cat',
                'animal_status' => 'owned',
                'animal_observation_status' => 'healthy',
                'body_part_exposed' => 'Left Forearm',
                'wound_description' => 'Minor scratch with slight erythema',
                'remarks' => 'Re-exposure episode; Day 0 booster given 3 days ago, Day 3 due today.',
                'confirmed_by' => $docId,
                'confirmed_at' => $threeDaysAgo->copy()->setHour(10),
                'created_by' => $regId,
            ]
        );

        TreatmentPlan::firstOrCreate(
            [
                'clinic_id' => $clinic->id,
                'bite_id' => $p4Episode2->bite_id,
            ],
            [
                'patient_id' => $p4->patient_id,
                'plan_type' => 'two_dose_booster',
                'status' => 'approved',
                'ordered_dose_days' => [0, 3],
                'doctor_decision_notes' => '2-dose booster regimen for re-exposure.',
                'decided_by' => $docId,
                'decided_at' => $threeDaysAgo->copy()->setHour(10),
            ]
        );

        TreatmentRecord::firstOrCreate(
            [
                'clinic_id' => $clinic->id,
                'patient_id' => $p4->patient_id,
                'bite_id' => $p4Episode2->bite_id,
                'dose_number' => 0,
            ],
            [
                'protocol_type' => 'standard',
                'scheduled_date' => $threeDaysAgo->toDateString(),
                'treatment_date' => $threeDaysAgo->toDateString(),
                'route' => 'ID',
                'injection_site' => 'Left & Right Deltoid',
                'dosage_ml' => 0.1,
                'vaccine_brand' => 'Verorab',
                'batch_no' => 'VR-2026-041',
                'status' => 'completed',
                'administered_by' => $nurseId,
                'administered_at' => $threeDaysAgo->copy()->setHour(10)->setMinute(30),
                'remarks' => 'Booster Day 0 administered.',
            ]
        );

        TreatmentRecord::firstOrCreate(
            [
                'clinic_id' => $clinic->id,
                'patient_id' => $p4->patient_id,
                'bite_id' => $p4Episode2->bite_id,
                'dose_number' => 3,
            ],
            [
                'protocol_type' => 'standard',
                'scheduled_date' => $today->toDateString(),
                'status' => 'scheduled',
                'remarks' => 'Booster Day 3 due today.',
            ]
        );

        AppointmentEmailEvents::withoutCreatedObserver(fn () => Appointment::firstOrCreate(
            [
                'clinic_id' => $clinic->id,
                'patient_id' => $p4->patient_id,
                'bite_id' => $p4Episode2->bite_id,
                'dose_number' => 3,
            ],
            [
                'appointment_type' => 'follow_up_vaccination',
                'appointment_date' => $today->toDateString(),
                'ideal_date' => $today->toDateString(),
                'scheduled_date' => $today->copy()->setHour(9)->setMinute(30),
                'status' => 'scheduled',
                'booking_channel' => 'walk_in',
                'notes' => 'Auto-scheduled: Day 3 dose',
                'created_by' => $nurseId,
            ]
        ));

        $this->command?->info('✅ Seeded Workflow & Re-Exposure test cases:');
        $this->command?->info("   1. {$p1->patient_number} (Marco Villanueva)     -> Completed Primary PEP; ready for Re-Exposure Check-In");
        $this->command?->info("   2. {$p2->patient_number} (Clarissa Dizon)       -> Re-Exposure Checked In; awaiting Doctor Triage (/queue)");
        $this->command?->info("   3. {$p3->patient_number} (Rafael Soriano)       -> Re-Exposure 2-Dose Booster approved; ready for Nurse Day 0 (/queue)");
        $this->command?->info("   4. {$p4->patient_number} (Bianca Navarro)       -> Re-Exposure Day 3 Booster due today (/nurse/patients & /vaccinations)");
    }

    private function upsertPatient(int $clinicId, string $patientNumber, array $attributes): Patient
    {
        return Patient::firstOrCreate(
            ['clinic_id' => $clinicId, 'patient_number' => $patientNumber],
            $attributes
        );
    }

    private function seedCompletedPrimaryEpisode(
        int $clinicId,
        int $patientId,
        int $docId,
        int $nurseId,
        Carbon $startDate
    ): BiteIncident {
        $episode1 = BiteIncident::firstOrCreate(
            [
                'clinic_id' => $clinicId,
                'patient_id' => $patientId,
                'episode_number' => 1,
            ],
            [
                'episode_type' => 'primary',
                'is_previously_vaccinated' => false,
                'status' => 'completed',
                'bite_date' => $startDate->toDateString(),
                'bite_place' => 'Poblacion, Tagoloan',
                'site_washed' => true,
                'exposure_type' => 'bite',
                'severity' => 'severe',
                'animal_type' => 'dog',
                'animal_status' => 'owned',
                'animal_observation_status' => 'healthy',
                'body_part_exposed' => 'Left Leg',
                'wound_description' => 'Completed primary PEP series',
                'confirmed_by' => $docId,
                'confirmed_at' => $startDate->copy()->setHour(9),
                'created_by' => $docId,
            ]
        );

        TreatmentPlan::firstOrCreate(
            [
                'clinic_id' => $clinicId,
                'bite_id' => $episode1->bite_id,
            ],
            [
                'patient_id' => $patientId,
                'plan_type' => 'full_pep',
                'status' => 'completed',
                'ordered_dose_days' => [0, 3, 7, 28],
                'doctor_decision_notes' => 'Primary PEP series completed.',
                'decided_by' => $docId,
                'decided_at' => $startDate->copy()->setHour(9),
            ]
        );

        foreach ([0, 3, 7, 28] as $day) {
            $doseDate = $startDate->copy()->addDays($day);
            TreatmentRecord::firstOrCreate(
                [
                    'clinic_id' => $clinicId,
                    'patient_id' => $patientId,
                    'bite_id' => $episode1->bite_id,
                    'dose_number' => $day,
                ],
                [
                    'protocol_type' => 'standard',
                    'scheduled_date' => $doseDate->toDateString(),
                    'treatment_date' => $doseDate->toDateString(),
                    'route' => 'ID',
                    'injection_site' => 'Left & Right Deltoid',
                    'dosage_ml' => 0.1,
                    'vaccine_brand' => 'Verorab',
                    'batch_no' => 'VR-2026-041',
                    'status' => 'completed',
                    'administered_by' => $nurseId,
                    'administered_at' => $doseDate->copy()->setHour(10),
                    'remarks' => "Primary PEP Day {$day} completed.",
                ]
            );
        }

        return $episode1;
    }
}
