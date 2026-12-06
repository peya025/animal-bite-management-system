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
use Carbon\Carbon;
use Illuminate\Database\Seeder;

/**
 * Demo Vaccination Flow Seeder (17 Patients)
 *
 * Target demo date defaults to 2026-12-07 (override with DEMO_SEED_DATE=YYYY-MM-DD):
 *
 *   Group 1 (5 patients) : PAT-D1-001 .. PAT-D1-005
 *     - Vaccinated TODAY (2026-12-07) for Dose 1 (Day 0)
 *     - Future Day 3 (2026-12-10) & Day 7 (2026-12-14) appointments scheduled
 *
 *   Group 2 (5 patients) : PAT-D2-001 .. PAT-D2-005
 *     - Completed Dose 1 (Day 0) on 2026-12-04
 *     - Ready for Dose 2 (Day 3) check-in & vaccination TODAY (2026-12-07)
 *     - Day 7 scheduled on 2026-12-11
 *
 *   Group 3 (3 patients) : PAT-D3-001 .. PAT-D3-003
 *     - Completed Dose 1 (Day 0) on 2026-11-30 and Dose 2 (Day 3) on 2026-12-03
 *     - Ready for Dose 3 (Day 7) check-in & final vaccination TODAY (2026-12-07)
 *
 *   Group 4 (2 patients) : PAT-OD-001 .. PAT-OD-002
 *     - Overdue follow-up patients as of 2026-12-07 (1 overdue for Day 3, 1 overdue for Day 7)
 *     - Appear in Overdue lists and can still be checked in for catch-up vaccination
 *
 *   Group 5 (2 patients) : PAT-RX-001 .. PAT-RX-002 (Re-Exposure Scenarios)
 *     - PAT-RX-001: Completed Primary PEP -> Ready for new Re-Exposure check-in at Registration
 *     - PAT-RX-002: Re-Exposure 2-Dose Booster Day 0 completed TODAY -> Day 3 scheduled ahead
 *
 * Usage:
 *   php artisan db:seed --class=DemoVaccinationFlowSeeder
 */
class DemoVaccinationFlowSeeder extends Seeder
{
    public function run(): void
    {
        $clinic = Clinic::first();
        if (!$clinic) {
            $this->call([
                DefaultClinicSeeder::class,
                DefaultClinicConfigSeeder::class,
            ]);
            $clinic = Clinic::first();
        }

        $demoDate = Carbon::parse(env('DEMO_SEED_DATE', '2026-12-07'))->startOfDay();

        $registrationUser = User::where('clinic_id', $clinic->id)->where('role', 'registration')->first()
            ?? User::where('clinic_id', $clinic->id)->first();
        $doctorUser = User::where('clinic_id', $clinic->id)->where('role', 'triage')->first()
            ?? $registrationUser;
        $nurseUser = User::where('clinic_id', $clinic->id)->where('role', 'treatment')->first()
            ?? $registrationUser;

        $regId = $registrationUser?->id ?? 1;
        $docId = $doctorUser?->id ?? 1;
        $nurseId = $nurseUser?->id ?? 1;

        // Reuse an active ARV batch from the clinic's inventory if available
        $arvBatch = VaccineInventory::where('clinic_id', $clinic->id)
            ->where('status', 'active')
            ->where(function ($q) {
                $q->where('vaccine_type', 'like', '%vero%')
                  ->orWhere('vaccine_type', 'like', '%speeda%')
                  ->orWhere('vaccine_type', 'like', '%rabies%')
                  ->orWhere('vaccine_type', 'like', '%abhyrab%');
            })
            ->first();

        $vaccineBrand = $arvBatch?->vaccine_type ?? 'Verorab';
        $batchNo      = $arvBatch?->batch_number ?? 'VR-2026-DEMO';
        $inventoryId  = $arvBatch?->inventory_id;

        $nextQueueNumber = ((int) Queue::where('clinic_id', $clinic->id)
            ->whereDate('queue_date', $demoDate->toDateString())
            ->max('queue_number')) + 1;

        // ─────────────────────────────────────────────────────────────────────
        // GROUP 1: 5 Patients — Vaccinated TODAY (2026-12-07) for Dose 1 (Day 0)
        // ─────────────────────────────────────────────────────────────────────
        $dose1TodayPatients = [
            [
                'number' => 'PAT-D1-001', 'first_name' => 'Miguel', 'last_name' => 'Castillo',
                'gender' => 'male', 'age' => 28, 'dob' => '1998-03-14', 'phone' => '09171100001',
                'address' => 'Poblacion, Tagoloan, Misamis Oriental', 'ec_name' => 'Rosa Castillo', 'ec_phone' => '09171100011',
                'animal' => 'dog', 'exposure' => 'bite', 'severity' => 'moderate', 'body_part' => 'Right Calf',
                'hour' => 8, 'minute' => 30,
            ],
            [
                'number' => 'PAT-D1-002', 'first_name' => 'Hannah', 'last_name' => 'Delgado',
                'gender' => 'female', 'age' => 23, 'dob' => '2003-07-19', 'phone' => '09171100002',
                'address' => 'Sta. Ana, Tagoloan, Misamis Oriental', 'ec_name' => 'Arnel Delgado', 'ec_phone' => '09171100012',
                'animal' => 'cat', 'exposure' => 'scratch', 'severity' => 'moderate', 'body_part' => 'Left Hand',
                'hour' => 8, 'minute' => 50,
            ],
            [
                'number' => 'PAT-D1-003', 'first_name' => 'Jeric', 'last_name' => 'Bautista',
                'gender' => 'male', 'age' => 36, 'dob' => '1990-11-02', 'phone' => '09171100003',
                'address' => 'Baluarte, Tagoloan, Misamis Oriental', 'ec_name' => 'Marites Bautista', 'ec_phone' => '09171100013',
                'animal' => 'dog', 'exposure' => 'bite', 'severity' => 'severe', 'body_part' => 'Left Forearm',
                'hour' => 9, 'minute' => 15,
            ],
            [
                'number' => 'PAT-D1-004', 'first_name' => 'Camille', 'last_name' => 'Ocampo',
                'gender' => 'female', 'age' => 31, 'dob' => '1995-05-27', 'phone' => '09171100004',
                'address' => 'Sugbongcogon, Tagoloan, Misamis Oriental', 'ec_name' => 'Dennis Ocampo', 'ec_phone' => '09171100014',
                'animal' => 'cat', 'exposure' => 'bite', 'severity' => 'moderate', 'body_part' => 'Right Index Finger',
                'hour' => 9, 'minute' => 40,
            ],
            [
                'number' => 'PAT-D1-005', 'first_name' => 'Paolo', 'last_name' => 'Aquino',
                'gender' => 'male', 'age' => 19, 'dob' => '2007-09-08', 'phone' => '09171100005',
                'address' => 'Casinglot, Tagoloan, Misamis Oriental', 'ec_name' => 'Liza Aquino', 'ec_phone' => '09171100015',
                'animal' => 'dog', 'exposure' => 'bite', 'severity' => 'severe', 'body_part' => 'Right Shin',
                'hour' => 10, 'minute' => 5,
            ],
        ];

        foreach ($dose1TodayPatients as $spec) {
            $patient = $this->upsertPatient($clinic->id, $spec, $regId, $demoDate->copy()->setTime($spec['hour'], $spec['minute']));
            $bite    = $this->upsertPrimaryEpisode($clinic->id, $patient->patient_id, $spec, $demoDate, $regId, $docId);
            $this->upsertFullPepPlan($clinic->id, $patient->patient_id, $bite->bite_id, $docId, $demoDate);
            $this->upsertConsultation($clinic->id, $patient->patient_id, $bite->bite_id, $docId, $demoDate, $spec['severity']);

            // Dose 1 (Day 0) completed today
            $this->upsertCompletedDose(
                $clinic->id, $patient->patient_id, $bite->bite_id, 0,
                $demoDate, $nurseId, $vaccineBrand, $batchNo, $inventoryId,
                $spec['hour'], $spec['minute'] + 15
            );

            // Completed queue ticket today
            Queue::firstOrCreate(
                [
                    'clinic_id'  => $clinic->id,
                    'patient_id' => $patient->patient_id,
                    'queue_date' => $demoDate->toDateString(),
                ],
                [
                    'bite_id'        => $bite->bite_id,
                    'queue_number'   => $nextQueueNumber++,
                    'visit_type'     => 'vaccination',
                    'queue_category' => 'regular',
                    'priority'       => 'normal',
                    'status'         => 'completed',
                    'checked_in_at'  => $demoDate->copy()->setTime($spec['hour'], $spec['minute']),
                    'completed_at'   => $demoDate->copy()->setTime($spec['hour'], $spec['minute'] + 20),
                    'checked_in_by'  => $regId,
                    'handled_by'     => $nurseId,
                    'check_in_notes' => 'Demo seed: Dose 1 (Day 0) completed today.',
                ]
            );

            // Auto-scheduled future follow-ups: Day 3 (+3 days) & Day 7 (+7 days)
            $day3Date = $demoDate->copy()->addDays(3);
            $day7Date = $demoDate->copy()->addDays(7);

            $this->upsertFollowUpAppointment($clinic->id, $patient->patient_id, $bite->bite_id, 3, $day3Date, 'scheduled', $nurseId, 'Auto-scheduled: Day 3 dose');
            $this->upsertScheduledDoseRecord($clinic->id, $patient->patient_id, $bite->bite_id, 3, $day3Date, $nurseId, 'Scheduled Day 3 (Dose 2)');

            $this->upsertFollowUpAppointment($clinic->id, $patient->patient_id, $bite->bite_id, 7, $day7Date, 'scheduled', $nurseId, 'Auto-scheduled: Day 7 dose');
            $this->upsertScheduledDoseRecord($clinic->id, $patient->patient_id, $bite->bite_id, 7, $day7Date, $nurseId, 'Scheduled Day 7 (Dose 3)');
        }

        // ─────────────────────────────────────────────────────────────────────
        // GROUP 2: 5 Patients — Done Dose 1 (Day 0), Ready for Dose 2 (Day 3) TODAY
        // ─────────────────────────────────────────────────────────────────────
        $day0ForGroup2 = $demoDate->copy()->subDays(3); // 2026-12-04
        $day7ForGroup2 = $demoDate->copy()->addDays(4); // 2026-12-11

        $readyForDose2Patients = [
            [
                'number' => 'PAT-D2-001', 'first_name' => 'Carlo', 'last_name' => 'Mendoza',
                'gender' => 'male', 'age' => 33, 'dob' => '1993-04-11', 'phone' => '09172200001',
                'address' => 'Poblacion, Tagoloan, Misamis Oriental', 'ec_name' => 'Grace Mendoza', 'ec_phone' => '09172200011',
                'animal' => 'dog', 'exposure' => 'bite', 'severity' => 'moderate', 'body_part' => 'Left Ankle',
                'hour' => 9, 'minute' => 0,
            ],
            [
                'number' => 'PAT-D2-002', 'first_name' => 'Angela', 'last_name' => 'Ramos',
                'gender' => 'female', 'age' => 26, 'dob' => '2000-08-15', 'phone' => '09172200002',
                'address' => 'Mohon, Tagoloan, Misamis Oriental', 'ec_name' => 'Victor Ramos', 'ec_phone' => '09172200012',
                'animal' => 'cat', 'exposure' => 'scratch', 'severity' => 'moderate', 'body_part' => 'Right Forearm',
                'hour' => 9, 'minute' => 15,
            ],
            [
                'number' => 'PAT-D2-003', 'first_name' => 'Ramon', 'last_name' => 'Villamor',
                'gender' => 'male', 'age' => 45, 'dob' => '1981-01-23', 'phone' => '09172200003',
                'address' => 'Natumolan, Tagoloan, Misamis Oriental', 'ec_name' => 'Teresita Villamor', 'ec_phone' => '09172200013',
                'animal' => 'dog', 'exposure' => 'bite', 'severity' => 'severe', 'body_part' => 'Right Leg',
                'hour' => 9, 'minute' => 30,
            ],
            [
                'number' => 'PAT-D2-004', 'first_name' => 'Tricia', 'last_name' => 'Salazar',
                'gender' => 'female', 'age' => 21, 'dob' => '2005-06-30', 'phone' => '09172200004',
                'address' => 'Gracia, Tagoloan, Misamis Oriental', 'ec_name' => 'Nora Salazar', 'ec_phone' => '09172200014',
                'animal' => 'cat', 'exposure' => 'bite', 'severity' => 'moderate', 'body_part' => 'Left Thumb',
                'hour' => 9, 'minute' => 45,
            ],
            [
                'number' => 'PAT-D2-005', 'first_name' => 'Noel', 'last_name' => 'Padilla',
                'gender' => 'male', 'age' => 39, 'dob' => '1987-12-03', 'phone' => '09172200005',
                'address' => 'Rosario, Tagoloan, Misamis Oriental', 'ec_name' => 'Evelyn Padilla', 'ec_phone' => '09172200015',
                'animal' => 'dog', 'exposure' => 'bite', 'severity' => 'moderate', 'body_part' => 'Left Calf',
                'hour' => 10, 'minute' => 0,
            ],
        ];

        foreach ($readyForDose2Patients as $spec) {
            $patient = $this->upsertPatient($clinic->id, $spec, $regId, $day0ForGroup2->copy()->setTime(9, 0));
            $bite    = $this->upsertPrimaryEpisode($clinic->id, $patient->patient_id, $spec, $day0ForGroup2, $regId, $docId);
            $this->upsertFullPepPlan($clinic->id, $patient->patient_id, $bite->bite_id, $docId, $day0ForGroup2);
            $this->upsertConsultation($clinic->id, $patient->patient_id, $bite->bite_id, $docId, $day0ForGroup2, $spec['severity']);

            // Dose 1 (Day 0) completed 3 days ago
            $this->upsertCompletedDose(
                $clinic->id, $patient->patient_id, $bite->bite_id, 0,
                $day0ForGroup2, $nurseId, $vaccineBrand, $batchNo, $inventoryId,
                9, 30
            );

            // Dose 2 (Day 3) due TODAY (2026-12-07) — ready for Check-In & Vaccination
            $this->upsertFollowUpAppointment(
                $clinic->id, $patient->patient_id, $bite->bite_id, 3,
                $demoDate, 'scheduled', $nurseId, 'Auto-scheduled: Day 3 dose',
                $spec['hour'], $spec['minute']
            );
            $this->upsertScheduledDoseRecord(
                $clinic->id, $patient->patient_id, $bite->bite_id, 3,
                $demoDate, $nurseId, 'Due today: Day 3 (Dose 2)'
            );

            // Dose 3 (Day 7) scheduled in 4 days
            $this->upsertFollowUpAppointment(
                $clinic->id, $patient->patient_id, $bite->bite_id, 7,
                $day7ForGroup2, 'scheduled', $nurseId, 'Auto-scheduled: Day 7 dose'
            );
            $this->upsertScheduledDoseRecord(
                $clinic->id, $patient->patient_id, $bite->bite_id, 7,
                $day7ForGroup2, $nurseId, 'Scheduled Day 7 (Dose 3)'
            );
        }

        // ─────────────────────────────────────────────────────────────────────
        // GROUP 3: 3 Patients — Done Dose 1 & Dose 2, Ready for Dose 3 (Day 7) TODAY
        // ─────────────────────────────────────────────────────────────────────
        $day0ForGroup3 = $demoDate->copy()->subDays(7); // 2026-11-30
        $day3ForGroup3 = $demoDate->copy()->subDays(4); // 2026-12-03

        $readyForDose3Patients = [
            [
                'number' => 'PAT-D3-001', 'first_name' => 'Kristine', 'last_name' => 'Gomez',
                'gender' => 'female', 'age' => 29, 'dob' => '1997-02-18', 'phone' => '09173300001',
                'address' => 'Poblacion, Tagoloan, Misamis Oriental', 'ec_name' => 'Mario Gomez', 'ec_phone' => '09173300011',
                'animal' => 'dog', 'exposure' => 'bite', 'severity' => 'severe', 'body_part' => 'Right Hand',
                'hour' => 10, 'minute' => 15,
            ],
            [
                'number' => 'PAT-D3-002', 'first_name' => 'Aldrin', 'last_name' => 'Soriano',
                'gender' => 'male', 'age' => 42, 'dob' => '1984-10-09', 'phone' => '09173300002',
                'address' => 'Sta. Cruz, Tagoloan, Misamis Oriental', 'ec_name' => 'Mila Soriano', 'ec_phone' => '09173300012',
                'animal' => 'dog', 'exposure' => 'bite', 'severity' => 'moderate', 'body_part' => 'Left Thigh',
                'hour' => 10, 'minute' => 30,
            ],
            [
                'number' => 'PAT-D3-003', 'first_name' => 'Bea', 'last_name' => 'Navarro',
                'gender' => 'female', 'age' => 24, 'dob' => '2002-05-04', 'phone' => '09173300003',
                'address' => 'Baluarte, Tagoloan, Misamis Oriental', 'ec_name' => 'Danilo Navarro', 'ec_phone' => '09173300013',
                'animal' => 'cat', 'exposure' => 'scratch', 'severity' => 'moderate', 'body_part' => 'Right Wrist',
                'hour' => 10, 'minute' => 45,
            ],
        ];

        foreach ($readyForDose3Patients as $spec) {
            $patient = $this->upsertPatient($clinic->id, $spec, $regId, $day0ForGroup3->copy()->setTime(9, 0));
            $bite    = $this->upsertPrimaryEpisode($clinic->id, $patient->patient_id, $spec, $day0ForGroup3, $regId, $docId);
            $this->upsertFullPepPlan($clinic->id, $patient->patient_id, $bite->bite_id, $docId, $day0ForGroup3);
            $this->upsertConsultation($clinic->id, $patient->patient_id, $bite->bite_id, $docId, $day0ForGroup3, $spec['severity']);

            // Dose 1 (Day 0) completed 7 days ago
            $this->upsertCompletedDose(
                $clinic->id, $patient->patient_id, $bite->bite_id, 0,
                $day0ForGroup3, $nurseId, $vaccineBrand, $batchNo, $inventoryId,
                9, 30
            );

            // Dose 2 (Day 3) completed 4 days ago + completed appointment
            $this->upsertFollowUpAppointment(
                $clinic->id, $patient->patient_id, $bite->bite_id, 3,
                $day3ForGroup3, 'completed', $nurseId, 'Auto-scheduled: Day 3 dose'
            );
            $this->upsertCompletedDose(
                $clinic->id, $patient->patient_id, $bite->bite_id, 3,
                $day3ForGroup3, $nurseId, $vaccineBrand, $batchNo, $inventoryId,
                10, 0
            );

            // Dose 3 (Day 7) due TODAY (2026-12-07) — ready for Check-In & Final Dose
            $this->upsertFollowUpAppointment(
                $clinic->id, $patient->patient_id, $bite->bite_id, 7,
                $demoDate, 'scheduled', $nurseId, 'Auto-scheduled: Day 7 dose',
                $spec['hour'], $spec['minute']
            );
            $this->upsertScheduledDoseRecord(
                $clinic->id, $patient->patient_id, $bite->bite_id, 7,
                $demoDate, $nurseId, 'Due today: Day 7 (Dose 3 - Final)'
            );
        }

        // ─────────────────────────────────────────────────────────────────────
        // GROUP 4: 2 Patients — Overdue Follow-Up Patients (as of 2026-12-07)
        // ─────────────────────────────────────────────────────────────────────

        // Overdue 1: Done Day 0 on 2026-12-01 -> Day 3 was due 2026-12-04 (3 days overdue)
        $od1Day0 = $demoDate->copy()->subDays(6); // 2026-12-01
        $od1Day3 = $demoDate->copy()->subDays(3); // 2026-12-04 (overdue)
        $od1Day7 = $demoDate->copy()->addDay();   // 2026-12-08
        $od1Spec = [
            'number' => 'PAT-OD-001', 'first_name' => 'Dennis', 'last_name' => 'Tolentino',
            'gender' => 'male', 'age' => 37, 'dob' => '1989-07-12', 'phone' => '09174400001',
            'address' => 'Sugbongcogon, Tagoloan, Misamis Oriental', 'ec_name' => 'Alma Tolentino', 'ec_phone' => '09174400011',
            'animal' => 'dog', 'exposure' => 'bite', 'severity' => 'moderate', 'body_part' => 'Left Foot',
        ];
        $od1     = $this->upsertPatient($clinic->id, $od1Spec, $regId, $od1Day0->copy()->setTime(10, 0));
        $od1Bite = $this->upsertPrimaryEpisode($clinic->id, $od1->patient_id, $od1Spec, $od1Day0, $regId, $docId);
        $this->upsertFullPepPlan($clinic->id, $od1->patient_id, $od1Bite->bite_id, $docId, $od1Day0);
        $this->upsertConsultation($clinic->id, $od1->patient_id, $od1Bite->bite_id, $docId, $od1Day0, $od1Spec['severity']);
        $this->upsertCompletedDose($clinic->id, $od1->patient_id, $od1Bite->bite_id, 0, $od1Day0, $nurseId, $vaccineBrand, $batchNo, $inventoryId, 10, 30);
        $this->upsertFollowUpAppointment($clinic->id, $od1->patient_id, $od1Bite->bite_id, 3, $od1Day3, 'scheduled', $nurseId, 'Auto-scheduled: Day 3 dose');
        $this->upsertScheduledDoseRecord($clinic->id, $od1->patient_id, $od1Bite->bite_id, 3, $od1Day3, $nurseId, 'Overdue: Day 3 (Dose 2)');
        $this->upsertFollowUpAppointment($clinic->id, $od1->patient_id, $od1Bite->bite_id, 7, $od1Day7, 'scheduled', $nurseId, 'Auto-scheduled: Day 7 dose');
        $this->upsertScheduledDoseRecord($clinic->id, $od1->patient_id, $od1Bite->bite_id, 7, $od1Day7, $nurseId, 'Scheduled Day 7 (Dose 3)');

        // Overdue 2: Done Day 0 (2026-11-26) & Day 3 (2026-11-29) -> Day 7 was due 2026-12-03 (4 days overdue)
        $od2Day0 = $demoDate->copy()->subDays(11); // 2026-11-26
        $od2Day3 = $demoDate->copy()->subDays(8);  // 2026-11-29
        $od2Day7 = $demoDate->copy()->subDays(4);  // 2026-12-03 (overdue)
        $od2Spec = [
            'number' => 'PAT-OD-002', 'first_name' => 'Maricel', 'last_name' => 'Alvarez',
            'gender' => 'female', 'age' => 30, 'dob' => '1996-11-21', 'phone' => '09174400002',
            'address' => 'Casinglot, Tagoloan, Misamis Oriental', 'ec_name' => 'Joel Alvarez', 'ec_phone' => '09174400012',
            'animal' => 'cat', 'exposure' => 'bite', 'severity' => 'severe', 'body_part' => 'Right Palm',
        ];
        $od2     = $this->upsertPatient($clinic->id, $od2Spec, $regId, $od2Day0->copy()->setTime(11, 0));
        $od2Bite = $this->upsertPrimaryEpisode($clinic->id, $od2->patient_id, $od2Spec, $od2Day0, $regId, $docId);
        $this->upsertFullPepPlan($clinic->id, $od2->patient_id, $od2Bite->bite_id, $docId, $od2Day0);
        $this->upsertConsultation($clinic->id, $od2->patient_id, $od2Bite->bite_id, $docId, $od2Day0, $od2Spec['severity']);
        $this->upsertCompletedDose($clinic->id, $od2->patient_id, $od2Bite->bite_id, 0, $od2Day0, $nurseId, $vaccineBrand, $batchNo, $inventoryId, 11, 30);
        $this->upsertFollowUpAppointment($clinic->id, $od2->patient_id, $od2Bite->bite_id, 3, $od2Day3, 'completed', $nurseId, 'Auto-scheduled: Day 3 dose');
        $this->upsertCompletedDose($clinic->id, $od2->patient_id, $od2Bite->bite_id, 3, $od2Day3, $nurseId, $vaccineBrand, $batchNo, $inventoryId, 10, 15);
        $this->upsertFollowUpAppointment($clinic->id, $od2->patient_id, $od2Bite->bite_id, 7, $od2Day7, 'scheduled', $nurseId, 'Auto-scheduled: Day 7 dose');
        $this->upsertScheduledDoseRecord($clinic->id, $od2->patient_id, $od2Bite->bite_id, 7, $od2Day7, $nurseId, 'Overdue: Day 7 (Dose 3)');

        // ─────────────────────────────────────────────────────────────────────
        // GROUP 5: 2 Patients — Re-Exposure Scenarios (as of 2026-12-07)
        // ─────────────────────────────────────────────────────────────────────

        // Re-Exposure 1: Completed Primary PEP 45 days ago -> Ready for Re-Exposure Registration
        $rx1Spec = [
            'number' => 'PAT-RX-001', 'first_name' => 'Jerome', 'last_name' => 'Villanueva',
            'gender' => 'male', 'age' => 32, 'dob' => '1994-06-15', 'phone' => '09175500001',
            'address' => 'Poblacion, Tagoloan, Misamis Oriental', 'ec_name' => 'Lorna Villanueva', 'ec_phone' => '09175500011',
            'animal' => 'dog', 'exposure' => 'bite', 'severity' => 'severe', 'body_part' => 'Left Leg',
        ];
        $rx1Start = $demoDate->copy()->subDays(45);
        $rx1 = $this->upsertPatient($clinic->id, $rx1Spec, $regId, $rx1Start->copy()->setTime(9, 0));
        $this->seedCompletedPrimarySeries($clinic->id, $rx1->patient_id, $rx1Spec, $rx1Start, $regId, $docId, $nurseId, $vaccineBrand, $batchNo, $inventoryId);

        // Re-Exposure 2: Completed Primary PEP 60 days ago + Episode 2 Booster Day 0 done TODAY
        $rx2Spec = [
            'number' => 'PAT-RX-002', 'first_name' => 'Clarissa', 'last_name' => 'Dizon',
            'gender' => 'female', 'age' => 27, 'dob' => '1999-09-12', 'phone' => '09175500002',
            'address' => 'Sta. Ana, Tagoloan, Misamis Oriental', 'ec_name' => 'Ramon Dizon', 'ec_phone' => '09175500012',
            'animal' => 'cat', 'exposure' => 'scratch', 'severity' => 'moderate', 'body_part' => 'Right Forearm',
        ];
        $rx2Start = $demoDate->copy()->subDays(60);
        $rx2 = $this->upsertPatient($clinic->id, $rx2Spec, $regId, $rx2Start->copy()->setTime(9, 0));
        $this->seedCompletedPrimarySeries($clinic->id, $rx2->patient_id, $rx2Spec, $rx2Start, $regId, $docId, $nurseId, $vaccineBrand, $batchNo, $inventoryId);

        $rx2Episode2 = $this->upsertReExposureEpisode($clinic->id, $rx2->patient_id, $rx2Spec, $demoDate, $regId, $docId, 'Re-exposure episode; 2-dose booster Day 0 administered today.');
        $this->upsertTwoDoseBoosterPlan($clinic->id, $rx2->patient_id, $rx2Episode2->bite_id, $docId, $demoDate);
        $this->upsertConsultation($clinic->id, $rx2->patient_id, $rx2Episode2->bite_id, $docId, $demoDate, $rx2Spec['severity']);
        $this->upsertCompletedDose($clinic->id, $rx2->patient_id, $rx2Episode2->bite_id, 0, $demoDate, $nurseId, $vaccineBrand, $batchNo, $inventoryId, 10, 20, 'booster');

        Queue::firstOrCreate(
            [
                'clinic_id'  => $clinic->id,
                'patient_id' => $rx2->patient_id,
                'queue_date' => $demoDate->toDateString(),
            ],
            [
                'bite_id'        => $rx2Episode2->bite_id,
                'queue_number'   => $nextQueueNumber++,
                'visit_type'     => 'vaccination',
                'queue_category' => 'regular',
                'priority'       => 'normal',
                'status'         => 'completed',
                'checked_in_at'  => $demoDate->copy()->setTime(10, 0),
                'completed_at'   => $demoDate->copy()->setTime(10, 25),
                'checked_in_by'  => $regId,
                'handled_by'     => $nurseId,
                'check_in_notes' => 'Demo seed: Re-exposure Booster Day 0 completed today.',
            ]
        );

        $rx2Day3 = $demoDate->copy()->addDays(3); // 2026-12-10
        $this->upsertFollowUpAppointment($clinic->id, $rx2->patient_id, $rx2Episode2->bite_id, 3, $rx2Day3, 'scheduled', $nurseId, 'Auto-scheduled: Day 3 dose');
        $this->upsertScheduledDoseRecord($clinic->id, $rx2->patient_id, $rx2Episode2->bite_id, 3, $rx2Day3, $nurseId, 'Scheduled Re-Exposure Booster Day 3', 'booster');

        $dateStr = $demoDate->toDateString();
        $this->command->info("✅ Seeded 17 Demo Vaccination Flow patients for {$dateStr} (Clinic: {$clinic->name}):");
        $this->command->info('   • Group 1 (5): PAT-D1-001 .. PAT-D1-005 — Vaccinated TODAY for Dose 1 (Day 0); Day 3 & Day 7 scheduled ahead');
        $this->command->info("   • Group 2 (5): PAT-D2-001 .. PAT-D2-005 — Done Dose 1; READY for Dose 2 (Day 3) check-in on {$dateStr}");
        $this->command->info("   • Group 3 (3): PAT-D3-001 .. PAT-D3-003 — Done Dose 1 & 2; READY for Dose 3 (Day 7) check-in on {$dateStr}");
        $this->command->info("   • Group 4 (2): PAT-OD-001 (Day 3 overdue), PAT-OD-002 (Day 7 overdue) — Overdue as of {$dateStr}");
        $this->command->info('   • Group 5 (2): PAT-RX-001 (new re-exposure check-in), PAT-RX-002 (booster Day 0 done today)');
    }

    private function upsertPatient(int $clinicId, array $spec, int $regId, Carbon $registeredAt): Patient
    {
        $patient = Patient::firstOrCreate(
            ['clinic_id' => $clinicId, 'patient_number' => $spec['number']],
            [
                'first_name'               => $spec['first_name'],
                'last_name'                => $spec['last_name'],
                'gender'                   => $spec['gender'],
                'age'                      => $spec['age'],
                'date_of_birth'            => $spec['dob'],
                'contact_number'           => $spec['phone'],
                'address'                  => $spec['address'],
                'emergency_contact_name'   => $spec['ec_name'],
                'emergency_contact_number' => $spec['ec_phone'],
                'registered_by'            => $regId,
                'registration_source'      => 'staff',
                'registration_date'        => $registeredAt,
            ]
        );

        $patient->timestamps = false;
        $patient->created_at = $registeredAt;
        $patient->updated_at = $registeredAt;
        $patient->save();

        return $patient;
    }

    private function upsertPrimaryEpisode(
        int $clinicId,
        int $patientId,
        array $spec,
        Carbon $biteDate,
        int $regId,
        int $docId
    ): BiteIncident {
        return BiteIncident::firstOrCreate(
            [
                'clinic_id'      => $clinicId,
                'patient_id'     => $patientId,
                'episode_number' => 1,
            ],
            [
                'episode_type'             => 'primary',
                'is_previously_vaccinated' => false,
                'status'                   => 'active',
                'bite_date'                => $biteDate->toDateString(),
                'bite_date_is_provisional' => false,
                'bite_place'               => $spec['address'],
                'site_washed'              => true,
                'exposure_type'            => $spec['exposure'],
                'severity'                 => $spec['severity'],
                'animal_type'              => $spec['animal'],
                'animal_status'            => 'healthy',
                'body_part_exposed'        => $spec['body_part'],
                'wound_description'        => $spec['severity'] === 'severe'
                    ? 'Transdermal bite wound with bleeding'
                    : 'Superficial abrasion/scratch without active bleeding',
                'remarks'                  => 'Demo seed primary PEP episode.',
                'confirmed_by'             => $docId,
                'confirmed_at'             => $biteDate->copy()->setTime(8, 30),
                'created_by'               => $regId,
            ]
        );
    }

    private function upsertFullPepPlan(
        int $clinicId,
        int $patientId,
        int $biteId,
        int $docId,
        Carbon $decidedDate
    ): TreatmentPlan {
        return TreatmentPlan::firstOrCreate(
            [
                'clinic_id' => $clinicId,
                'bite_id'   => $biteId,
            ],
            [
                'patient_id'            => $patientId,
                'plan_type'             => 'full_pep',
                'status'                => 'approved',
                'ordered_dose_days'     => [0, 3, 7],
                'doctor_decision_notes' => 'Primary PEP 3-dose ID series (Day 0, Day 3, Day 7).',
                'decided_by'            => $docId,
                'decided_at'            => $decidedDate->copy()->setTime(8, 45),
            ]
        );
    }

    private function upsertConsultation(
        int $clinicId,
        int $patientId,
        int $biteId,
        int $docId,
        Carbon $consultDate,
        string $severity
    ): TreatmentRecord {
        $category = $severity === 'severe' ? 'Category III' : 'Category II';

        return TreatmentRecord::firstOrCreate(
            [
                'clinic_id'   => $clinicId,
                'patient_id'  => $patientId,
                'bite_id'     => $biteId,
                'dose_number' => null,
            ],
            [
                'status'              => 'completed',
                'consultation_date'   => $consultDate->toDateString(),
                'treatment_date'      => $consultDate->toDateString(),
                'consultation_time'   => '08:30',
                'blood_pressure'      => '120/80',
                'temperature'         => '36.5',
                'weight'              => '62',
                'height'              => '165',
                'mode_of_transaction' => 'walk-in',
                'chief_complaints'    => "Animal bite exposure ({$category})",
                'diagnosis'           => "Animal Bite - {$category}",
                'administered_by'     => $docId,
                'administered_at'     => $consultDate->copy()->setTime(8, 45),
                'remarks'             => 'Doctor triage consultation completed.',
            ]
        );
    }

    private function upsertCompletedDose(
        int $clinicId,
        int $patientId,
        int $biteId,
        int $doseNumber,
        Carbon $doseDate,
        int $nurseId,
        string $vaccineBrand,
        string $batchNo,
        ?int $inventoryId,
        int $hour,
        int $minute,
        string $protocolType = 'standard'
    ): TreatmentRecord {
        $safeMinute = min(59, $minute);

        return TreatmentRecord::firstOrCreate(
            [
                'clinic_id'   => $clinicId,
                'patient_id'  => $patientId,
                'bite_id'     => $biteId,
                'dose_number' => $doseNumber,
            ],
            [
                'inventory_id'         => $inventoryId,
                'inventory_units_used' => 0,
                'protocol_type'        => $protocolType,
                'scheduled_date'       => $doseDate->toDateString(),
                'treatment_date'       => $doseDate->toDateString(),
                'route'                => 'ID',
                'injection_site'       => 'Left & Right Deltoid',
                'dosage_ml'            => 0.1,
                'vaccine_brand'        => $vaccineBrand,
                'vaccine_generic'      => $vaccineBrand,
                'batch_no'             => $batchNo,
                'status'               => 'completed',
                'administered_by'      => $nurseId,
                'administered_at'      => $doseDate->copy()->setTime($hour, $safeMinute),
                'remarks'              => $protocolType === 'booster'
                    ? "Re-exposure Booster Day {$doseNumber} administered."
                    : "Primary PEP Day {$doseNumber} administered.",
            ]
        );
    }

    private function upsertScheduledDoseRecord(
        int $clinicId,
        int $patientId,
        int $biteId,
        int $doseNumber,
        Carbon $scheduledDate,
        int $scheduledById,
        string $remarks,
        string $protocolType = 'standard'
    ): TreatmentRecord {
        return TreatmentRecord::firstOrCreate(
            [
                'clinic_id'   => $clinicId,
                'patient_id'  => $patientId,
                'bite_id'     => $biteId,
                'dose_number' => $doseNumber,
            ],
            [
                'protocol_type'  => $protocolType,
                'scheduled_date' => $scheduledDate->toDateString(),
                'treatment_date' => null,
                'status'         => 'scheduled',
                'scheduled_by'   => $scheduledById,
                'remarks'        => $remarks,
            ]
        );
    }

    private function seedCompletedPrimarySeries(
        int $clinicId,
        int $patientId,
        array $spec,
        Carbon $startDate,
        int $regId,
        int $docId,
        int $nurseId,
        string $vaccineBrand,
        string $batchNo,
        ?int $inventoryId
    ): BiteIncident {
        $episode1 = BiteIncident::firstOrCreate(
            [
                'clinic_id'      => $clinicId,
                'patient_id'     => $patientId,
                'episode_number' => 1,
            ],
            [
                'episode_type'             => 'primary',
                'is_previously_vaccinated' => false,
                'status'                   => 'completed',
                'bite_date'                => $startDate->toDateString(),
                'bite_date_is_provisional' => false,
                'bite_place'               => $spec['address'],
                'site_washed'              => true,
                'exposure_type'            => 'bite',
                'severity'                 => 'moderate',
                'animal_type'              => 'dog',
                'animal_status'            => 'healthy',
                'body_part_exposed'        => 'Left Leg',
                'wound_description'        => 'Completed primary PEP 3-dose series',
                'confirmed_by'             => $docId,
                'confirmed_at'             => $startDate->copy()->setTime(8, 30),
                'created_by'               => $regId,
            ]
        );

        TreatmentPlan::firstOrCreate(
            [
                'clinic_id' => $clinicId,
                'bite_id'   => $episode1->bite_id,
            ],
            [
                'patient_id'            => $patientId,
                'plan_type'             => 'full_pep',
                'status'                => 'completed',
                'ordered_dose_days'     => [0, 3, 7],
                'doctor_decision_notes' => 'Primary PEP 3-dose series completed.',
                'decided_by'            => $docId,
                'decided_at'            => $startDate->copy()->setTime(8, 45),
            ]
        );

        $this->upsertConsultation($clinicId, $patientId, $episode1->bite_id, $docId, $startDate, 'moderate');

        foreach ([0, 3, 7] as $day) {
            $doseDate = $startDate->copy()->addDays($day);
            $this->upsertCompletedDose($clinicId, $patientId, $episode1->bite_id, $day, $doseDate, $nurseId, $vaccineBrand, $batchNo, $inventoryId, 9, 30);
            if ($day > 0) {
                $this->upsertFollowUpAppointment($clinicId, $patientId, $episode1->bite_id, $day, $doseDate, 'completed', $nurseId, "Auto-scheduled: Day {$day} dose");
            }
        }

        return $episode1;
    }

    private function upsertReExposureEpisode(
        int $clinicId,
        int $patientId,
        array $spec,
        Carbon $biteDate,
        int $regId,
        int $docId,
        string $remarks
    ): BiteIncident {
        return BiteIncident::firstOrCreate(
            [
                'clinic_id'      => $clinicId,
                'patient_id'     => $patientId,
                'episode_number' => 2,
            ],
            [
                'episode_type'             => 're_exposure',
                'is_previously_vaccinated' => true,
                'verification_source'      => 'clinic_records',
                'status'                   => 'active',
                'bite_date'                => $biteDate->toDateString(),
                'bite_date_is_provisional' => false,
                'bite_place'               => $spec['address'],
                'site_washed'              => true,
                'exposure_type'            => $spec['exposure'],
                'severity'                 => $spec['severity'],
                'animal_type'              => $spec['animal'],
                'animal_status'            => 'healthy',
                'body_part_exposed'        => $spec['body_part'],
                'wound_description'        => $spec['severity'] === 'severe'
                    ? 'New transdermal bite wound (re-exposure)'
                    : 'New superficial scratch (re-exposure)',
                'remarks'                  => $remarks,
                'confirmed_by'             => $docId,
                'confirmed_at'             => $biteDate->copy()->setTime(9, 0),
                'created_by'               => $regId,
            ]
        );
    }

    private function upsertTwoDoseBoosterPlan(
        int $clinicId,
        int $patientId,
        int $biteId,
        int $docId,
        Carbon $decidedDate
    ): TreatmentPlan {
        return TreatmentPlan::firstOrCreate(
            [
                'clinic_id' => $clinicId,
                'bite_id'   => $biteId,
            ],
            [
                'patient_id'            => $patientId,
                'plan_type'             => 'two_dose_booster',
                'status'                => 'approved',
                'ordered_dose_days'     => [0, 3],
                'doctor_decision_notes' => 'Previously completed primary PEP. Approved for 2-dose booster (Day 0 & Day 3); no RIG required.',
                'decided_by'            => $docId,
                'decided_at'            => $decidedDate->copy()->setTime(9, 10),
            ]
        );
    }

    private function upsertFollowUpAppointment(
        int $clinicId,
        int $patientId,
        int $biteId,
        int $doseNumber,
        Carbon $date,
        string $status,
        int $createdById,
        string $notes,
        int $hour = 9,
        int $minute = 0
    ): Appointment {
        return Appointment::firstOrCreate(
            [
                'clinic_id'   => $clinicId,
                'patient_id'  => $patientId,
                'bite_id'     => $biteId,
                'dose_number' => $doseNumber,
            ],
            [
                'appointment_type' => 'follow_up_vaccination',
                'appointment_date' => $date->toDateString(),
                'ideal_date'       => $date->toDateString(),
                'scheduled_date'   => $date->copy()->setTime($hour, $minute),
                'status'           => $status,
                'booking_channel'  => 'staff_followup',
                'notes'            => $notes,
                'created_by'       => $createdById,
            ]
        );
    }
}
