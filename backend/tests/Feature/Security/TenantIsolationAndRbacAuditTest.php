<?php

namespace Tests\Feature\Security;

use App\Models\Appointment;
use App\Models\BiteIncident;
use App\Models\Clinic;
use App\Models\Notification;
use App\Models\Patient;
use App\Models\PatientAccount;
use App\Models\Queue;
use App\Models\TreatmentRecord;
use App\Models\User;
use App\Models\VaccineInventory;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class TenantIsolationAndRbacAuditTest extends TestCase
{
    use RefreshDatabase;

    private Clinic $clinicA;
    private Clinic $clinicB;
    private User $adminA;
    private User $doctorA;
    private User $registrationA;
    private User $developerA;
    private Patient $patientB;
    private BiteIncident $biteB;
    private VaccineInventory $inventoryB;
    private Appointment $appointmentB;
    private Notification $notificationB;
    private Queue $queueB;
    private TreatmentRecord $treatmentB;

    protected function setUp(): void
    {
        parent::setUp();

        $this->clinicA = Clinic::create(['name' => 'Clinic Alpha', 'code' => 'ALPHA', 'status' => 'active']);
        $this->clinicB = Clinic::create(['name' => 'Clinic Beta', 'code' => 'BETA', 'status' => 'active']);

        $this->adminA = User::create([
            'clinic_id' => $this->clinicA->id,
            'name' => 'Admin A',
            'email' => 'admin.a@test.local',
            'password' => bcrypt('password123'),
            'role' => 'admin',
            'is_active' => true,
        ]);

        $this->doctorA = User::create([
            'clinic_id' => $this->clinicA->id,
            'name' => 'Doctor A',
            'email' => 'doctor.a@test.local',
            'password' => bcrypt('password123'),
            'role' => 'triage',
            'is_active' => true,
        ]);

        $this->registrationA = User::create([
            'clinic_id' => $this->clinicA->id,
            'name' => 'Reg A',
            'email' => 'reg.a@test.local',
            'password' => bcrypt('password123'),
            'role' => 'registration',
            'is_active' => true,
        ]);

        $this->developerA = User::create([
            'clinic_id' => $this->clinicA->id,
            'name' => 'Dev A',
            'email' => 'dev.a@test.local',
            'password' => bcrypt('password123'),
            'role' => 'developer',
            'is_active' => true,
        ]);

        $adminB = User::create([
            'clinic_id' => $this->clinicB->id,
            'name' => 'Admin B',
            'email' => 'admin.b@test.local',
            'password' => bcrypt('password123'),
            'role' => 'admin',
            'is_active' => true,
        ]);

        $this->patientB = Patient::create([
            'clinic_id' => $this->clinicB->id,
            'first_name' => 'Beta',
            'last_name' => 'Patient',
            'gender' => 'Male',
            'contact_number' => '09170000001',
        ]);

        $this->biteB = BiteIncident::create([
            'clinic_id' => $this->clinicB->id,
            'patient_id' => $this->patientB->patient_id,
            'created_by' => $adminB->id,
            'bite_date' => now()->toDateString(),
            'animal_type' => 'Dog',
            'category' => 'II',
            'status' => 'ongoing',
        ]);

        $this->inventoryB = VaccineInventory::create([
            'clinic_id' => $this->clinicB->id,
            'vaccine_type' => 'PVRV (Verorab)',
            'batch_number' => 'BETA-BATCH-001',
            'initial_quantity' => 10,
            'current_quantity' => 10,
            'expiration_date' => now()->addMonths(6)->toDateString(),
            'status' => 'active',
        ]);

        $this->appointmentB = Appointment::create([
            'clinic_id' => $this->clinicB->id,
            'patient_id' => $this->patientB->patient_id,
            'bite_id' => $this->biteB->bite_id,
            'appointment_date' => now()->toDateString(),
            'scheduled_date' => now()->toDateString(),
            'dose_number' => 1,
            'status' => 'scheduled',
        ]);

        $this->notificationB = Notification::create([
            'clinic_id' => $this->clinicB->id,
            'type' => 'inventory_low_stock',
            'category' => 'inventory',
            'title' => 'Beta Clinic Alert',
            'message' => 'Confidential Clinic B alert',
            'status' => 'sent',
            'send_time' => now(),
        ]);

        $this->queueB = Queue::create([
            'clinic_id' => $this->clinicB->id,
            'patient_id' => $this->patientB->patient_id,
            'checked_in_by' => $adminB->id,
            'queue_number' => 'B-001',
            'queue_date' => now()->toDateString(),
            'visit_type' => 'consultation',
            'status' => 'waiting',
        ]);

        $this->treatmentB = TreatmentRecord::create([
            'clinic_id' => $this->clinicB->id,
            'patient_id' => $this->patientB->patient_id,
            'bite_id' => $this->biteB->bite_id,
            'administered_by' => $adminB->id,
            'dose_number' => 0,
            'treatment_date' => now()->toDateString(),
            'status' => 'completed',
        ]);
    }

    public function test_clinic_a_admin_cannot_access_or_mutate_clinic_b_records(): void
    {
        Sanctum::actingAs($this->adminA);

        // Patient read & update
        $this->assertContains($this->getJson("/api/patients/{$this->patientB->patient_id}")->status(), [403, 404]);
        $this->assertContains($this->putJson("/api/patients/{$this->patientB->patient_id}", ['first_name' => 'Hacked'])->status(), [403, 404]);

        // Bite case read
        $this->assertContains($this->getJson("/api/bite-cases/{$this->biteB->bite_id}")->status(), [403, 404]);

        // Inventory read & adjust
        $this->assertContains($this->getJson("/api/inventory/{$this->inventoryB->inventory_id}")->status(), [403, 404]);
        $this->assertContains($this->postJson("/api/inventory/{$this->inventoryB->inventory_id}/adjust", [
            'transaction_type' => 'expired',
            'quantity' => 1,
            'remarks' => 'IDOR test',
        ])->status(), [403, 404]);

        // Appointment check-in
        $this->assertContains($this->postJson("/api/appointments/{$this->appointmentB->appointment_id}/check-in")->status(), [403, 404]);

        // Notification mark-as-read
        $this->assertContains($this->postJson("/api/notifications/{$this->notificationB->notification_id}/read")->status(), [403, 404]);

        // Queue read & cancel
        $this->assertContains($this->getJson("/api/queue/{$this->queueB->queue_id}")->status(), [403, 404]);
        $this->assertContains($this->postJson("/api/queue/{$this->queueB->queue_id}/cancel")->status(), [403, 404]);

        // Treatment record void
        $this->assertContains($this->postJson("/api/vaccination-records/{$this->treatmentB->treatment_id}/void", [
            'void_reason' => 'Cross-clinic void attempt',
        ])->status(), [403, 404]);
    }

    public function test_doctor_cannot_access_or_mutate_inventory(): void
    {
        Sanctum::actingAs($this->doctorA);

        $this->getJson('/api/inventory')->assertForbidden();
        $this->postJson('/api/inventory', [
            'vaccine_type' => 'PVRV',
            'batch_number' => 'DOC-001',
            'current_quantity' => 5,
        ])->assertForbidden();
    }

    public function test_registration_cannot_void_treatments_mutate_inventory_or_update_module_config(): void
    {
        Sanctum::actingAs($this->registrationA);

        $this->postJson("/api/vaccination-records/{$this->treatmentB->treatment_id}/void", [
            'void_reason' => 'Unauthorized void',
        ])->assertForbidden();

        $this->postJson('/api/inventory', [
            'vaccine_type' => 'PVRV',
            'batch_number' => 'REG-001',
            'current_quantity' => 5,
        ])->assertForbidden();

        $this->putJson('/api/clinic-module-config', [
            'triage_module_enabled' => false,
        ])->assertForbidden();
    }

    public function test_mobile_patient_account_cannot_access_staff_endpoints(): void
    {
        $patientAccount = PatientAccount::create([
            'name' => 'Mobile User',
            'email' => 'patient.mobile@test.local',
            'password' => bcrypt('password123'),
        ]);

        Sanctum::actingAs($patientAccount, ['*']);

        $this->getJson('/api/patients')->assertForbidden();
        $this->getJson('/api/inventory')->assertForbidden();
        $this->getJson('/api/queue')->assertForbidden();
    }

    public function test_developer_db_explorer_rejects_malicious_table_identifiers(): void
    {
        Sanctum::actingAs($this->developerA);

        $this->getJson('/api/developer/database/tables/' . urlencode('users; DROP TABLE users;--'))
            ->assertNotFound();
    }
}
