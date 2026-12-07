<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\Clinic;
use App\Models\Notification;
use App\Models\Patient;
use App\Models\PatientAccount;
use App\Models\Role;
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
}
