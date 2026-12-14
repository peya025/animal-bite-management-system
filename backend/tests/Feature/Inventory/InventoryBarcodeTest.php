<?php

namespace Tests\Feature\Inventory;

use App\Models\Clinic;
use App\Models\User;
use App\Models\VaccineInventory;
use App\Models\VaccineTypePreset;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class InventoryBarcodeTest extends TestCase
{
    use RefreshDatabase;

    private Clinic $clinic;
    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();

        $this->clinic = Clinic::create([
            'name' => 'Tagoloan ABTC',
            'address' => 'Poblacion, Tagoloan',
            'municipality' => 'Tagoloan',
            'province' => 'Misamis Oriental',
            'contact_number' => '09171234567',
            'email' => 'abtc@example.com',
            'status' => 'active',
        ]);

        $this->admin = User::factory()->create([
            'clinic_id' => $this->clinic->id,
            'role' => 'admin',
            'is_active' => true,
        ]);

        Sanctum::actingAs($this->admin);
    }

    public function test_admin_can_save_preset_and_batch_barcodes_and_lookup_by_gtin_or_ean13(): void
    {
        $presetRes = $this->postJson('/api/inventory/presets', [
            'vaccine_name' => 'Verorab',
            'category' => 'Anti-Rabies Vaccines (ARV)',
            'barcode' => '03582910075219',
            'is_multidose' => true,
            'doses_per_vial' => 3,
            'default_open_vial_hours' => 6,
            'vial_volume_ml' => 0.5,
        ]);

        $presetRes->assertCreated()
            ->assertJsonPath('preset.barcode', '03582910075219');

        // Duplicate barcode on another vaccine type in the same clinic should be rejected
        $dupRes = $this->postJson('/api/inventory/presets', [
            'vaccine_name' => 'Speeda',
            'category' => 'Anti-Rabies Vaccines (ARV)',
            'barcode' => '03582910075219',
            'is_multidose' => true,
            'doses_per_vial' => 3,
            'default_open_vial_hours' => 6,
        ]);

        $dupRes->assertStatus(422)->assertJsonValidationErrors(['barcode']);

        // Store inventory batch with barcode
        $batchRes = $this->postJson('/api/inventory', [
            'vaccine_type' => 'Verorab',
            'batch_number' => 'VER-2027-01',
            'barcode' => '03582910075219',
            'quantity' => 20,
            'expiration_date' => now()->addYear()->toDateString(),
            'received_from' => 'DOH Central Supply',
        ]);

        $batchRes->assertCreated()
            ->assertJsonPath('inventory.barcode', '03582910075219');

        // Lookup with 13-digit EAN-13 (without leading 0) should still match 14-digit GTIN preset & batch
        $lookupRes = $this->getJson('/api/inventory/barcode-lookup?code=3582910075219&batch_number=VER-2027-01');

        $lookupRes->assertOk()
            ->assertJsonPath('matched', true)
            ->assertJsonPath('preset.vaccine_name', 'Verorab')
            ->assertJsonPath('batches.0.batch_number', 'VER-2027-01');
    }

    public function test_barcode_lookup_requires_code_or_batch(): void
    {
        $this->getJson('/api/inventory/barcode-lookup')
            ->assertStatus(422);
    }

    public function test_barcode_lookup_is_scoped_to_authenticated_clinic(): void
    {
        $otherClinic = Clinic::create([
            'name' => 'Other Clinic',
            'address' => 'Other City',
            'municipality' => 'Opol',
            'province' => 'Misamis Oriental',
            'contact_number' => '09170000000',
            'email' => 'other@example.com',
            'status' => 'active',
        ]);

        VaccineTypePreset::create([
            'clinic_id' => $otherClinic->id,
            'vaccine_name' => 'OtherVax',
            'category' => 'Anti-Rabies Vaccines (ARV)',
            'barcode' => '9999999999999',
            'default_open_vial_hours' => 6,
            'is_multidose' => false,
            'doses_per_vial' => 1,
        ]);

        VaccineInventory::create([
            'clinic_id' => $otherClinic->id,
            'vaccine_type' => 'OtherVax',
            'batch_number' => 'OTHER-01',
            'barcode' => '9999999999999',
            'current_quantity' => 5,
            'expiration_date' => now()->addMonths(6),
            'status' => 'active',
        ]);

        $this->getJson('/api/inventory/barcode-lookup?code=9999999999999')
            ->assertOk()
            ->assertJsonPath('matched', false)
            ->assertJsonPath('preset', null)
            ->assertJsonCount(0, 'batches');
    }
}
