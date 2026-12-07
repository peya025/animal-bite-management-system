<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\BiteIncident;
use App\Models\Clinic;
use App\Models\OutboundMessage;
use App\Models\Patient;
use App\Models\TreatmentPlan;
use App\Models\User;
use App\Models\VaccineInventory;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Laravel\Sanctum\Sanctum;
use Tests\ConfiguresTestEmail;
use Tests\TestCase;

class VaccinationEmailFlowTest extends TestCase
{
    use ConfiguresTestEmail;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->configureTestEmail();
        config([
            'messaging.email_enabled' => true,
            'messaging.appointment_events_enabled' => true,
            'messaging.test_mode' => false,
        ]);
        Queue::fake();
    }

    private function seedEpisode(string $planType, string $episodeType = 'primary'): array
    {
        $clinic = Clinic::create(['name' => 'Tagoloan ABTC']);
        $doctor = User::factory()->create(['clinic_id' => $clinic->id, 'role' => 'triage', 'is_active' => true]);
        $nurse  = User::factory()->create(['clinic_id' => $clinic->id, 'role' => 'treatment', 'is_active' => true]);

        $patient = Patient::create([
            'clinic_id'      => $clinic->id,
            'patient_number' => 'P-2026-' . rand(1000, 9999),
            'first_name'     => 'Maria',
            'last_name'      => 'Santos',
            'gender'         => 'female',
            'age'            => 28,
            'date_of_birth'  => '1998-05-10',
            'address'        => 'Poblacion, Tagoloan',
            'contact_number' => '09171234567',
            'email'          => 'maria.santos@example.com',
        ]);

        $incident = BiteIncident::create([
            'clinic_id'         => $clinic->id,
            'patient_id'        => $patient->patient_id,
            'episode_number'    => 1,
            'episode_type'      => $episodeType,
            'bite_date'         => Carbon::today()->subDays(10)->toDateString(),
            'bite_place'        => 'Poblacion, Tagoloan',
            'exposure_category' => 'II',
            'severity'          => 'moderate',
            'status'            => 'active',
            'created_by'        => $doctor->id,
        ]);

        $orderedDoseDays = match ($planType) {
            'single_booster'   => [0],
            'two_dose_booster' => [0, 3],
            default            => [0, 3, 7],
        };

        TreatmentPlan::create([
            'clinic_id'         => $clinic->id,
            'patient_id'        => $patient->patient_id,
            'bite_id'           => $incident->bite_id,
            'plan_type'         => $planType,
            'status'            => 'approved',
            'ordered_dose_days' => $orderedDoseDays,
            'decided_by'        => $doctor->id,
            'decided_at'        => now(),
        ]);

        VaccineInventory::create([
            'clinic_id'        => $clinic->id,
            'vaccine_type'     => 'Verorab',
            'batch_number'     => 'BATCH-VR-001',
            'current_quantity' => 50,
            'expiration_date'  => Carbon::today()->addYear()->toDateString(),
            'status'           => 'active',
            'open_vial_status' => 'unopened',
        ]);

        return compact('clinic', 'doctor', 'nurse', 'patient', 'incident');
    }

    public function test_full_pep_day0_late_day3_without_duplicate_and_day7_completion(): void
    {
        extract($this->seedEpisode('full_pep', 'primary'));
        Sanctum::actingAs($nurse);

        $day0 = Carbon::today()->subDays(10)->toDateString();
        $lateDay3 = Carbon::today()->subDays(5)->toDateString(); // Day 5 (2 days late -> shifts Day 7)
        $day7 = Carbon::today()->toDateString();

        // 1. Day 0 -> exactly 1 consolidated follow-up schedule email (Day 3 & Day 7)
        $this->postJson('/api/vaccination-records', [
            'patient_id' => $patient->patient_id,
            'bite_id'    => $incident->bite_id,
            'doses'      => [[
                'period'       => 'Day 0',
                'date'         => $day0,
                'route'        => 'ID',
                'vaccine_type' => 'Verorab',
            ]],
        ])->assertCreated();

        $day0Messages = OutboundMessage::where('patient_id', $patient->patient_id)->get();
        $this->assertCount(1, $day0Messages);
        $this->assertSame('Your Next Dose Vaccination Schedule', $day0Messages[0]->subject);
        $this->assertStringContainsString('Day 3:', $day0Messages[0]->body);
        $this->assertStringContainsString('Day 7:', $day0Messages[0]->body);
        $this->assertStringContainsString('Clinic arrival time: 8:00 AM.', $day0Messages[0]->body);

        // 2. Late Day 3 shifts Day 7 -> must queue ONLY 1 consolidated email (no duplicate rescheduled email)
        $this->postJson('/api/vaccination-records', [
            'patient_id' => $patient->patient_id,
            'bite_id'    => $incident->bite_id,
            'doses'      => [[
                'period'       => 'Day 3',
                'date'         => $lateDay3,
                'route'        => 'ID',
                'vaccine_type' => 'Verorab',
            ]],
        ])->assertCreated();

        $afterDay3Messages = OutboundMessage::where('patient_id', $patient->patient_id)->orderBy('id')->get();
        $this->assertCount(2, $afterDay3Messages, 'Late Day 3 must not produce both a rescheduled and a follow-up schedule email.');
        $this->assertSame('Your Next Dose Vaccination Schedule', $afterDay3Messages[1]->subject);
        $this->assertStringContainsString('Your Day 3 vaccination dose has been recorded.', $afterDay3Messages[1]->body);
        $this->assertStringContainsString('Day 7:', $afterDay3Messages[1]->body);

        // 3. Day 7 -> 1 vaccination completion email
        $this->postJson('/api/vaccination-records', [
            'patient_id' => $patient->patient_id,
            'bite_id'    => $incident->bite_id,
            'doses'      => [[
                'period'       => 'Day 7',
                'date'         => $day7,
                'route'        => 'ID',
                'vaccine_type' => 'Verorab',
            ]],
        ])->assertCreated();

        $afterDay7Messages = OutboundMessage::where('patient_id', $patient->patient_id)->orderBy('id')->get();
        $this->assertCount(3, $afterDay7Messages);
        $this->assertSame('Vaccination Series Completed', $afterDay7Messages[2]->subject);
        $this->assertSame('vaccination_completed', $afterDay7Messages[2]->purpose);
        $this->assertStringContainsString('Your Day 7 vaccination dose has been recorded.', $afterDay7Messages[2]->body);
    }

    public function test_two_dose_booster_schedules_and_emails_day3_only_even_if_episode_type_primary(): void
    {
        // Deliberately pass episode_type = 'primary' while plan_type = 'two_dose_booster'
        extract($this->seedEpisode('two_dose_booster', 'primary'));
        Sanctum::actingAs($nurse);

        $day0 = Carbon::today()->subDays(4)->toDateString();
        $day3 = Carbon::today()->toDateString();

        // Day 0 -> schedules Day 3 only (never Day 7)
        $this->postJson('/api/vaccination-records', [
            'patient_id' => $patient->patient_id,
            'bite_id'    => $incident->bite_id,
            'doses'      => [[
                'period'       => 'Day 0',
                'date'         => $day0,
                'route'        => 'ID',
                'vaccine_type' => 'Verorab',
            ]],
        ])->assertCreated();

        $messages = OutboundMessage::where('patient_id', $patient->patient_id)->get();
        $this->assertCount(1, $messages);
        $this->assertSame('Your Next Dose Vaccination Schedule', $messages[0]->subject);
        $this->assertStringContainsString('Day 3:', $messages[0]->body);
        $this->assertStringNotContainsString('Day 7:', $messages[0]->body);

        // Day 3 -> completes series and sends completion email
        $this->postJson('/api/vaccination-records', [
            'patient_id' => $patient->patient_id,
            'bite_id'    => $incident->bite_id,
            'doses'      => [[
                'period'       => 'Day 3',
                'date'         => $day3,
                'route'        => 'ID',
                'vaccine_type' => 'Verorab',
            ]],
        ])->assertCreated();

        $allMessages = OutboundMessage::where('patient_id', $patient->patient_id)->orderBy('id')->get();
        $this->assertCount(2, $allMessages);
        $this->assertSame('Vaccination Series Completed', $allMessages[1]->subject);
        $this->assertSame('completed', $incident->fresh()->status);
    }

    public function test_single_booster_sends_completion_email_on_day0_without_followup(): void
    {
        extract($this->seedEpisode('single_booster', 're_exposure'));
        Sanctum::actingAs($nurse);

        $this->postJson('/api/vaccination-records', [
            'patient_id' => $patient->patient_id,
            'bite_id'    => $incident->bite_id,
            'doses'      => [[
                'period'       => 'Day 0',
                'date'         => Carbon::today()->toDateString(),
                'route'        => 'ID',
                'vaccine_type' => 'Verorab',
            ]],
        ])->assertCreated();

        $messages = OutboundMessage::where('patient_id', $patient->patient_id)->get();
        $this->assertCount(1, $messages);
        $this->assertSame('Vaccination Series Completed', $messages[0]->subject);
        $this->assertSame('vaccination_completed', $messages[0]->purpose);
        $this->assertSame('completed', $incident->fresh()->status);
    }

    public function test_rescheduling_confirmed_appointment_queues_rescheduled_email(): void
    {
        extract($this->seedEpisode('full_pep', 'primary'));

        $appointment = Appointment::create([
            'clinic_id'        => $clinic->id,
            'patient_id'       => $patient->patient_id,
            'bite_id'          => $incident->bite_id,
            'appointment_date' => Carbon::today()->addDays(3)->toDateString(),
            'scheduled_date'   => Carbon::today()->addDays(3)->toDateString(),
            'appointment_time' => '08:00:00',
            'appointment_type' => 'follow_up_vaccination',
            'dose_number'      => 3,
            'status'           => 'confirmed',
        ]);

        // Clear any messages from creation
        OutboundMessage::where('patient_id', $patient->patient_id)->delete();

        $newDate = Carbon::today()->addDays(5)->toDateString();
        $appointment->update([
            'appointment_date' => $newDate,
            'scheduled_date'   => $newDate,
        ]);

        $messages = OutboundMessage::where('patient_id', $patient->patient_id)->get();
        $this->assertCount(1, $messages);
        $this->assertSame('Clinic appointment update', $messages[0]->subject);
        $this->assertSame('rescheduled', $messages[0]->context['event'] ?? null);
        $this->assertStringContainsString('rescheduled', $messages[0]->body);
        $this->assertStringContainsString('Time: 8:00 AM.', $messages[0]->body);
    }

    public function test_clinic_email_renders_dynamic_clinic_name_in_html_and_text(): void
    {
        $mail = new \App\Mail\ClinicEmail(
            heading: 'Clinic appointment update',
            lines: ['Hello Maria.'],
            clinicName: 'Cagayan de Oro ABTC',
        );

        $html = $mail->render();
        $text = view('emails.clinic-text', [
            'heading' => $mail->heading,
            'lines' => $mail->lines,
            'activationCode' => $mail->activationCode,
            'codeLabel' => $mail->codeLabel,
            'actionUrl' => $mail->actionUrl,
            'actionLabel' => $mail->actionLabel,
            'clinicName' => $mail->clinicName,
        ])->render();

        $this->assertStringContainsString('Cagayan de Oro ABTC', $html);
        $this->assertStringNotContainsString('Tagoloan Animal Bite Treatment Center', $html);
        $this->assertStringContainsString('Cagayan de Oro ABTC', $text);
        $this->assertStringNotContainsString('Tagoloan Animal Bite Treatment Center', $text);
    }
}
