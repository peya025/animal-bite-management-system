<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\BiteIncident;
use App\Models\BiteIncidentIntake;
use App\Models\Clinic;
use App\Models\Notification;
use App\Models\Patient;
use App\Models\PatientAccount;
use App\Models\Queue;
use App\Models\Role;
use App\Models\TreatmentRecord;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class BulkAcceptAndCheckInTest extends TestCase
{
    use RefreshDatabase;

    private function createClinic(string $name = 'Tagoloan Animal Bite Treatment Center'): Clinic
    {
        return Clinic::create(['name' => $name]);
    }

    private function createStaff(Clinic $clinic, string $roleSlug = 'registration'): User
    {
        $user = User::create([
            'name' => ucfirst($roleSlug) . ' Staff',
            'email' => "staff_{$roleSlug}_" . uniqid() . '@example.com',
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

    private function createMobileAccount(string $email): PatientAccount
    {
        return PatientAccount::create([
            'name' => 'Mobile User',
            'email' => $email,
            'phone' => '0917' . random_int(1000000, 9999999),
            'password' => bcrypt('password123'),
            'email_verified_at' => now(),
            'is_active' => true,
        ]);
    }

    public function test_bulk_accept_confirms_multiple_pending_bookings_and_handles_partial_failures(): void
    {
        $clinic = $this->createClinic();
        $otherClinic = $this->createClinic('Other Clinic');
        $staff = $this->createStaff($clinic, 'registration');
        $today = Carbon::now('Asia/Manila')->toDateString();

        $account1 = $this->createMobileAccount('p1@example.com');
        $account2 = $this->createMobileAccount('p2@example.com');

        $patient1 = Patient::create([
            'clinic_id' => $clinic->id,
            'first_name' => 'Maria',
            'last_name' => 'Santos',
            'gender' => 'female',
            'age' => 25,
            'registration_source' => 'mobile',
        ]);
        $patient2 = Patient::create([
            'clinic_id' => $clinic->id,
            'first_name' => 'Jose',
            'last_name' => 'Rizal',
            'gender' => 'male',
            'age' => 30,
            'registration_source' => 'mobile',
        ]);
        $otherPatient = Patient::create([
            'clinic_id' => $otherClinic->id,
            'first_name' => 'Cross',
            'last_name' => 'Tenant',
            'gender' => 'male',
            'age' => 22,
            'registration_source' => 'mobile',
        ]);

        $appt1 = Appointment::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient1->patient_id,
            'booked_by_account_id' => $account1->id,
            'appointment_type' => 'consultation',
            'appointment_date' => $today,
            'scheduled_date' => $today,
            'status' => 'pending',
        ]);
        $appt2 = Appointment::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient2->patient_id,
            'booked_by_account_id' => $account2->id,
            'appointment_type' => 'consultation',
            'appointment_date' => $today,
            'scheduled_date' => $today,
            'status' => 'pending',
        ]);
        $otherClinicAppt = Appointment::create([
            'clinic_id' => $otherClinic->id,
            'patient_id' => $otherPatient->patient_id,
            'appointment_type' => 'consultation',
            'appointment_date' => $today,
            'scheduled_date' => $today,
            'status' => 'pending',
        ]);

        Sanctum::actingAs($staff);

        $response = $this->postJson('/api/appointments/bulk-accept', [
            'appointment_ids' => [
                $appt1->appointment_id,
                $appt2->appointment_id,
                $otherClinicAppt->appointment_id,
            ],
        ]);

        $response->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('accepted_count', 2)
            ->assertJsonPath('already_confirmed_count', 0)
            ->assertJsonPath('failed_count', 1);

        $this->assertSame('confirmed', $appt1->fresh()->status);
        $this->assertSame('confirmed', $appt2->fresh()->status);
        $this->assertSame('pending', $otherClinicAppt->fresh()->status);

        $this->assertSame(2, Notification::where('clinic_id', $clinic->id)
            ->where('type', 'booking_confirmation')
            ->count());
    }

    public function test_bulk_accept_forbids_unauthorized_role(): void
    {
        $clinic = $this->createClinic();
        $nurse = $this->createStaff($clinic, 'treatment');

        Sanctum::actingAs($nurse);

        $this->postJson('/api/appointments/bulk-accept', [
            'appointment_ids' => [1],
        ])->assertForbidden();
    }

    public function test_bulk_check_in_routes_intake_returning_and_followup_patients_and_skips_pre_registered(): void
    {
        $clinic = $this->createClinic();
        $staff = $this->createStaff($clinic, 'registration');
        $today = Carbon::now('Asia/Manila')->toDateString();
        $pastDate = Carbon::now('Asia/Manila')->subDays(3);

        // 1. Mobile bite consultation intake due today -> Doctor Triage
        $mobileAccount = $this->createMobileAccount('intake@example.com');
        $intakePatient = Patient::create([
            'clinic_id' => $clinic->id,
            'first_name' => 'Ginell',
            'last_name' => 'Cabunoc',
            'gender' => 'male',
            'age' => 22,
            'registration_source' => 'mobile',
        ]);
        $intakeAppt = Appointment::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $intakePatient->patient_id,
            'booked_by_account_id' => $mobileAccount->id,
            'appointment_type' => 'consultation',
            'appointment_date' => $today,
            'scheduled_date' => $today,
            'status' => 'confirmed',
        ]);
        BiteIncidentIntake::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $intakePatient->patient_id,
            'appointment_id' => $intakeAppt->appointment_id,
            'patient_account_id' => $mobileAccount->id,
            'bite_date' => $today,
            'bite_place' => 'Poblacion, Tagoloan',
            'animal_type' => 'dog',
            'animal_status' => 'owned',
            'exposure_type' => 'bite',
            'body_part_exposed' => 'leg',
            'status' => 'pending',
        ]);

        // 2. Returning walk-in patient registered on a prior day -> Doctor Triage
        $returningPatient = Patient::create([
            'clinic_id' => $clinic->id,
            'first_name' => 'Juan',
            'last_name' => 'Returning',
            'gender' => 'male',
            'age' => 31,
            'registration_source' => 'staff',
            'registered_by' => $staff->id,
        ]);
        $returningPatient->timestamps = false;
        $returningPatient->created_at = $pastDate;
        $returningPatient->updated_at = $pastDate;
        $returningPatient->save();

        // 3. Follow-up Day 3 patient due today -> Station 2 / Nurse Treatment Queue
        $followUpPatient = Patient::create([
            'clinic_id' => $clinic->id,
            'first_name' => 'Levi',
            'last_name' => 'Ackerman',
            'gender' => 'male',
            'age' => 25,
            'registration_source' => 'staff',
            'registered_by' => $staff->id,
        ]);
        $incident = BiteIncident::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $followUpPatient->patient_id,
            'episode_number' => 1,
            'episode_type' => 'primary',
            'bite_date' => $pastDate->toDateString(),
            'exposure_type' => 'bite',
            'animal_type' => 'dog',
            'animal_status' => 'owned',
            'severity' => 'moderate',
            'status' => 'active',
            'confirmed_at' => $pastDate,
            'created_by' => $staff->id,
        ]);
        TreatmentRecord::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $followUpPatient->patient_id,
            'bite_id' => $incident->bite_id,
            'dose_number' => 0,
            'status' => 'completed',
            'treatment_date' => $pastDate->toDateString(),
            'administered_at' => $pastDate,
            'administered_by' => $staff->id,
        ]);
        Appointment::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $followUpPatient->patient_id,
            'bite_id' => $incident->bite_id,
            'appointment_type' => 'vaccination',
            'dose_number' => 3,
            'appointment_date' => $today,
            'scheduled_date' => $today,
            'status' => 'scheduled',
            'notes' => 'Day 3 follow-up dose',
        ]);

        // 4. Pre-registered only mobile patient (no booking, no intake) -> should fail gracefully
        $preRegPatient = Patient::create([
            'clinic_id' => $clinic->id,
            'first_name' => 'Jane',
            'last_name' => 'PreReg',
            'gender' => 'female',
            'age' => 20,
            'registration_source' => 'mobile',
        ]);

        Sanctum::actingAs($staff);

        $response = $this->postJson('/api/patients/bulk-check-in', [
            'patient_ids' => [
                $intakePatient->patient_id,
                $returningPatient->patient_id,
                $followUpPatient->patient_id,
                $preRegPatient->patient_id,
            ],
        ]);

        $response->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('checked_in_count', 3)
            ->assertJsonPath('already_in_queue_count', 0)
            ->assertJsonPath('failed_count', 1);

        $results = collect($response->json('results'))->keyBy('patient_id');

        $this->assertSame('checked_in', $results[$intakePatient->patient_id]['status']);
        $this->assertSame('Doctor Assessment', $results[$intakePatient->patient_id]['station']);
        $this->assertNotNull($results[$intakePatient->patient_id]['queue_number']);

        $this->assertSame('checked_in', $results[$returningPatient->patient_id]['status']);
        $this->assertSame('Doctor Assessment', $results[$returningPatient->patient_id]['station']);

        $this->assertSame('checked_in', $results[$followUpPatient->patient_id]['status']);
        $this->assertStringContainsString('Station 2', (string) $results[$followUpPatient->patient_id]['station']);

        $this->assertSame('failed', $results[$preRegPatient->patient_id]['status']);

        $this->assertSame(3, Queue::where('clinic_id', $clinic->id)->count());

        // Re-running bulk check-in on already-queued patients is idempotent (no duplicate queue rows)
        $retry = $this->postJson('/api/patients/bulk-check-in', [
            'patient_ids' => [
                $intakePatient->patient_id,
                $returningPatient->patient_id,
                $followUpPatient->patient_id,
            ],
        ]);

        $retry->assertOk()
            ->assertJsonPath('checked_in_count', 0)
            ->assertJsonPath('already_in_queue_count', 3)
            ->assertJsonPath('failed_count', 0);

        $this->assertSame(3, Queue::where('clinic_id', $clinic->id)->count());
    }
}
