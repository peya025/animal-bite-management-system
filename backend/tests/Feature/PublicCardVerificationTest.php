<?php

namespace Tests\Feature;

use App\Models\BiteIncident;
use App\Models\Clinic;
use App\Models\Patient;
use App\Models\TreatmentRecord;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PublicCardVerificationTest extends TestCase
{
    use RefreshDatabase;

    public function test_public_qr_verification_shows_masked_identity_doses_and_referral_without_leaking_phi(): void
    {
        $clinic = Clinic::create([
            'name' => 'Tagoloan Animal Bite Treatment Center',
            'doh_accreditation_no' => 'DOH-10-2026',
            'philhealth_accreditation_no' => 'PH-10-2026',
            'contact_number' => '(088) 567-1234',
        ]);

        $doctor = User::create([
            'name' => 'Dr. Maria Santos',
            'email' => fake()->unique()->safeEmail(),
            'password' => bcrypt('password123'),
            'clinic_id' => $clinic->id,
            'role' => 'triage',
            'is_active' => true,
        ]);

        $patient = Patient::create([
            'clinic_id' => $clinic->id,
            'first_name' => 'Jonathan',
            'middle_name' => 'Reyes',
            'last_name' => 'Dela Cruz',
            'gender' => 'male',
            'date_of_birth' => '1992-07-21',
            'address' => '123 Secret Street, Poblacion',
            'contact_number' => '09179998888',
        ]);
        $patient->details()->create([
            'philhealth_no' => '12-345678901-2',
        ]);

        $incident = BiteIncident::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'episode_number' => 1,
            'episode_type' => 'primary',
            'bite_date' => now()->toDateString(),
            'bite_place' => 'Secret Backyard',
            'exposure_type' => 'bite',
            'severity' => 'severe',
            'animal_type' => 'dog',
            'animal_status' => 'stray',
            'status' => 'transferred_out',
            'transferred_to_facility' => 'Northern Mindanao Medical Center (NMMC)',
            'transferred_at' => now(),
            'transfer_reason' => 'PRIVATE_CLINICAL_JUSTIFICATION_TEXT',
            'created_by' => $doctor->id,
        ]);

        TreatmentRecord::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => $incident->bite_id,
            'consultation_date' => now()->toDateString(),
            'treatment_date' => now()->toDateString(),
            'chief_complaints' => 'Deep dog bite',
            'diagnosis' => 'PRIVATE_CLINICAL_DIAGNOSIS_TEXT',
            'provider_name' => 'Dr. Maria Santos',
            'referred_to' => 'Northern Mindanao Medical Center (NMMC)',
            'reason_for_referral' => 'PRIVATE_CLINICAL_JUSTIFICATION_TEXT',
            'outcome' => 'Transferred/Referred',
            'status' => 'completed',
            'administered_by' => $doctor->id,
        ]);

        TreatmentRecord::create([
            'clinic_id' => $clinic->id,
            'patient_id' => $patient->patient_id,
            'bite_id' => $incident->bite_id,
            'dose_number' => 0,
            'treatment_date' => now()->toDateString(),
            'vaccine_brand' => 'Speeda',
            'route' => 'ID',
            'batch_no' => 'LOT-2026-99',
            'status' => 'completed',
            'administered_by' => $doctor->id,
        ]);

        $res = $this->get("/verify/card/{$patient->card_token}");

        $res->assertOk()
            ->assertHeader('X-Robots-Tag', 'noindex, nofollow')
            ->assertHeader('Referrer-Policy', 'no-referrer')
            ->assertSee('Verified Official ABTC Record')
            ->assertSee('TRANSFERRED')
            ->assertSee('DELA CRUZ, J***')
            ->assertSee('Northern Mindanao Medical Center (NMMC)')
            ->assertSee('Dr. Maria Santos')
            ->assertSee('Speeda')
            ->assertSee('LOT-2026-99');

        $this->assertStringContainsString('no-store', (string) $res->headers->get('Cache-Control'));

        // Strictly assert sensitive PII/PHI is NOT leaked on public page
        $res->assertDontSee('Jonathan')
            ->assertDontSee('123 Secret Street')
            ->assertDontSee('09179998888')
            ->assertDontSee('12-345678901-2')
            ->assertDontSee('1992-07-21')
            ->assertDontSee('PRIVATE_CLINICAL_DIAGNOSIS_TEXT')
            ->assertDontSee('PRIVATE_CLINICAL_JUSTIFICATION_TEXT');

        $this->assertDatabaseHas('audit_logs', [
            'action' => 'card.qr_verified',
            'model' => 'Patient',
            'model_id' => $patient->patient_id,
        ]);
    }

    public function test_invalid_or_malformed_qr_token_returns_clean_404(): void
    {
        $this->get('/verify/card/nonexistent-token-1234567890')
            ->assertNotFound()
            ->assertHeader('X-Robots-Tag', 'noindex, nofollow')
            ->assertSee('Invalid or Revoked Verification Code');

        $this->get('/verify/card/short')
            ->assertNotFound()
            ->assertSee('Invalid or Revoked Verification Code');
    }
}
