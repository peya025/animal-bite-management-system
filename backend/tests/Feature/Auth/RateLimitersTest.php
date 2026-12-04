<?php

namespace Tests\Feature\Auth;

use App\Models\Clinic;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\RateLimiter;
use Tests\TestCase;

class RateLimitersTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        RateLimiter::clear('login');
    }

    public function test_login_throttled_after_5_failures(): void
    {
        $clinic = Clinic::create(['name' => 'Tagoloan ABTC']);
        User::create([
            'name' => 'Target User',
            'email' => 'target@clinic.com',
            'password' => bcrypt('correct-password'),
            'clinic_id' => $clinic->id,
            'role' => 'treatment',
            'is_active' => true,
        ]);

        for ($i = 0; $i < 5; $i++) {
            $response = $this->postJson('/api/login', [
                'email' => 'target@clinic.com',
                'password' => 'wrong-password',
            ]);
            $response->assertStatus(422); // ValidationException credential failure
        }

        // 6th attempt should be throttled
        $throttled = $this->postJson('/api/login', [
            'email' => 'target@clinic.com',
            'password' => 'wrong-password',
        ]);
        $throttled->assertStatus(429);
    }

    public function test_password_reset_throttled_independently(): void
    {
        for ($i = 0; $i < 3; $i++) {
            $response = $this->postJson('/api/mobile/forgot-password', [
                'email' => 'patient@test.com',
            ]);
            $response->assertStatus(200);
        }

        // 4th attempt should be throttled (including mixed-case email variants)
        $throttled = $this->postJson('/api/mobile/forgot-password', [
            'email' => 'PATIENT@Test.com',
        ]);
        $throttled->assertStatus(429);
    }

    public function test_password_reset_submit_is_throttled_independently_from_request(): void
    {
        // Exhaust the forgot-password request limiter (3/hr)
        for ($i = 0; $i < 3; $i++) {
            $this->postJson('/api/mobile/forgot-password', [
                'email' => 'submit-test@example.com',
            ])->assertStatus(200);
        }
        $this->postJson('/api/mobile/forgot-password', [
            'email' => 'submit-test@example.com',
        ])->assertStatus(429);

        // Submitting the web reset form must still be allowed (separate bucket: 5/min)
        for ($i = 0; $i < 5; $i++) {
            $this->post('/patient-portal/reset-password', [
                'token' => str_repeat('a', 64),
                'email' => 'submit-test@example.com',
                'password' => 'NewPassword123!',
                'password_confirmation' => 'Mismatch123!',
            ])->assertStatus(302);
        }

        // 6th submit attempt within the minute should be throttled
        $this->post('/patient-portal/reset-password', [
            'token' => str_repeat('a', 64),
            'email' => 'SUBMIT-TEST@example.com',
            'password' => 'NewPassword123!',
            'password_confirmation' => 'Mismatch123!',
        ])->assertStatus(429);
    }
}
