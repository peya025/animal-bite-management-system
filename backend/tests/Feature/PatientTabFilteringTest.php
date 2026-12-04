<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\BiteIncident;
use App\Models\BiteIncidentIntake;
use App\Models\Clinic;
use App\Models\Patient;
use App\Models\PatientAccount;
use App\Models\Queue;
use App\Models\Role;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PatientTabFilteringTest extends TestCase
{
    use RefreshDatabase;

    private Clinic $clinic;
    private User $staff;

    protected function setUp(): void
    {
        parent::setUp();

        $this->clinic = Clinic::create(['name' => 'Tagoloan Animal Bite Center']);

        $this->staff = User::create([
            'name' => 'Registration Staff',
            'email' => 'reg-tab-test@example.com',
            'password' => bcrypt('password123'),
            'clinic_id' => $this->clinic->id,
            'role' => 'registration',
            'is_active' => true,
        ]);

        $role = Role::firstOrCreate(['slug' => 'registration'], [
            'name' => 'registration',
            'display_name' => 'Registration Staff',
            'default_route' => '/patients',
        ]);
        $this->staff->roles()->attach($role->id, ['assigned_at' => now()]);

        Sanctum::actingAs($this->staff);
    }

    private function createPatient(array $attrs = []): Patient
    {
        static $seq = 500;
        $seq++;

        return Patient::create(array_merge([
            'clinic_id' => $this->clinic->id,
            'patient_number' => "P-2026-{$seq}",
            'first_name' => 'Hazel',
            'last_name' => 'Nandong',
            'gender' => 'female',
            'date_of_birth' => '2006-01-15',
            'address' => 'Tagoloan, Misamis Oriental',
            'contact_number' => '09876434949',
            'registration_source' => 'staff',
            'registered_by' => $this->staff->id,
        ], $attrs));
    }

    public function test_pre_registered_mobile_patient_is_excluded_from_all_patients_tab(): void
    {
        $account = PatientAccount::create([
            'name' => 'Hazel Nandong',
            'email' => 'hazel@example.com',
            'password' => bcrypt('password123'),
            'phone' => '09876434949',
            'is_active' => true,
        ]);

        $mobilePatient = $this->createPatient([
            'registration_source' => 'mobile',
            'registered_by' => null,
        ]);
        $account->patients()->attach($mobilePatient->patient_id, [
            'relationship' => 'self',
            'is_primary' => true,
            'status' => 'pending',
        ]);

        $allResponse = $this->getJson('/api/patients?tab=all');
        $allResponse->assertOk()
            ->assertJsonPath('total', 0)
            ->assertJsonPath('all_count', 0)
            ->assertJsonPath('pre_registered_count', 1)
            ->assertJsonCount(0, 'data');

        $preRegResponse = $this->getJson('/api/patients?tab=pre_registered');
        $preRegResponse->assertOk()
            ->assertJsonPath('total', 1)
            ->assertJsonPath('all_count', 0)
            ->assertJsonPath('pre_registered_count', 1)
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.patient_id', $mobilePatient->patient_id);
    }

    public function test_mobile_patient_moves_to_all_patients_after_booking_or_submitting_intake(): void
    {
        $mobilePatient = $this->createPatient([
            'registration_source' => 'mobile',
            'registered_by' => null,
        ]);

        Appointment::create([
            'clinic_id' => $this->clinic->id,
            'patient_id' => $mobilePatient->patient_id,
            'appointment_date' => Carbon::now('Asia/Manila')->addDay()->toDateString(),
            'scheduled_date' => Carbon::now('Asia/Manila')->addDay()->toDateString(),
            'appointment_type' => 'initial_consultation',
            'status' => 'scheduled',
        ]);

        $allResponse = $this->getJson('/api/patients?tab=all');
        $allResponse->assertOk()
            ->assertJsonPath('total', 1)
            ->assertJsonPath('all_count', 1)
            ->assertJsonPath('pre_registered_count', 0)
            ->assertJsonPath('data.0.patient_id', $mobilePatient->patient_id);

        $preRegResponse = $this->getJson('/api/patients?tab=pre_registered');
        $preRegResponse->assertOk()
            ->assertJsonPath('total', 0)
            ->assertJsonCount(0, 'data');
    }

    public function test_mobile_patient_with_only_cancelled_appointment_and_intake_stays_pre_registered(): void
    {
        $account = PatientAccount::create([
            'name' => 'Cancelled Mobile',
            'email' => 'cancelled-tab@example.com',
            'password' => bcrypt('password123'),
            'phone' => '09876434949',
            'is_active' => true,
        ]);

        $mobilePatient = $this->createPatient([
            'registration_source' => 'mobile',
            'registered_by' => null,
        ]);

        $cancelledAppt = Appointment::create([
            'clinic_id' => $this->clinic->id,
            'patient_id' => $mobilePatient->patient_id,
            'appointment_date' => Carbon::now('Asia/Manila')->toDateString(),
            'scheduled_date' => Carbon::now('Asia/Manila')->toDateString(),
            'appointment_type' => 'initial_consultation',
            'status' => 'cancelled',
        ]);

        BiteIncidentIntake::create([
            'clinic_id' => $this->clinic->id,
            'patient_id' => $mobilePatient->patient_id,
            'patient_account_id' => $account->id,
            'appointment_id' => $cancelledAppt->appointment_id,
            'bite_date' => Carbon::now('Asia/Manila')->toDateString(),
            'animal_type' => 'dog',
            'bite_location' => 'Hand',
            'status' => 'pending',
        ]);

        $allResponse = $this->getJson('/api/patients?tab=all');
        $allResponse->assertOk()
            ->assertJsonPath('total', 0)
            ->assertJsonPath('all_count', 0)
            ->assertJsonPath('pre_registered_count', 1);

        $preRegResponse = $this->getJson('/api/patients?tab=pre_registered');
        $preRegResponse->assertOk()
            ->assertJsonPath('total', 1)
            ->assertJsonPath('data.0.patient_id', $mobilePatient->patient_id);
    }

    public function test_staff_registered_walk_in_patient_with_linked_account_stays_in_all_patients(): void
    {
        $account = PatientAccount::create([
            'name' => 'Walk-in Patient',
            'email' => 'walkin-linked@example.com',
            'password' => bcrypt('password123'),
            'phone' => '09171234567',
            'is_active' => true,
        ]);

        $walkIn = $this->createPatient([
            'first_name' => 'Juan',
            'last_name' => 'Cruz',
            'registration_source' => 'staff',
            'registered_by' => $this->staff->id,
        ]);

        $account->patients()->attach($walkIn->patient_id, [
            'relationship' => 'self',
            'is_primary' => true,
            'status' => 'verified',
        ]);

        $allResponse = $this->getJson('/api/patients?tab=all');
        $allResponse->assertOk()
            ->assertJsonPath('total', 1)
            ->assertJsonPath('all_count', 1)
            ->assertJsonPath('pre_registered_count', 0)
            ->assertJsonPath('data.0.patient_id', $walkIn->patient_id);
    }

    public function test_mobile_patient_with_queue_or_bite_incident_moves_to_all_patients(): void
    {
        $queuedMobile = $this->createPatient([
            'first_name' => 'Queued',
            'registration_source' => 'mobile',
            'registered_by' => null,
        ]);

        Queue::create([
            'clinic_id' => $this->clinic->id,
            'patient_id' => $queuedMobile->patient_id,
            'checked_in_by' => $this->staff->id,
            'queue_number' => 1,
            'queue_date' => Carbon::now('Asia/Manila')->toDateString(),
            'status' => 'waiting',
            'visit_type' => 'new_case',
        ]);

        $incidentMobile = $this->createPatient([
            'first_name' => 'Incident',
            'registration_source' => 'mobile',
            'registered_by' => null,
        ]);

        BiteIncident::create([
            'clinic_id' => $this->clinic->id,
            'patient_id' => $incidentMobile->patient_id,
            'created_by' => $this->staff->id,
            'bite_date' => Carbon::now('Asia/Manila')->toDateString(),
            'animal_type' => 'dog',
            'bite_location' => 'Leg',
        ]);

        $allResponse = $this->getJson('/api/patients?tab=all');
        $allResponse->assertOk()
            ->assertJsonPath('total', 2)
            ->assertJsonPath('all_count', 2)
            ->assertJsonPath('pre_registered_count', 0);
    }
}
