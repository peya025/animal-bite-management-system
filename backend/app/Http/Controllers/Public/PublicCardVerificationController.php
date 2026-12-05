<?php

namespace App\Http\Controllers\Public;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Patient;
use App\Services\MobileVaccinationCardService;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Log;

/**
 * Option A (Tier 1) public QR verification page for digital vaccination cards
 * and referral verification. Masks PII/PHI for RA 10173 (Data Privacy Act) compliance.
 */
class PublicCardVerificationController extends Controller
{
    public function __construct(
        private readonly MobileVaccinationCardService $cardService,
    ) {}

    public function show(string $token): Response
    {
        if (!preg_match('/^[A-Za-z0-9_-]{16,64}$/', $token)) {
            return $this->invalidResponse();
        }

        $patient = Patient::with(['clinic', 'details'])
            ->where('card_token', $token)
            ->first();

        if (!$patient || !hash_equals((string) $patient->card_token, $token)) {
            return $this->invalidResponse();
        }

        $cardData = $this->cardService->buildCard($patient);
        if (!$cardData) {
            return $this->invalidResponse();
        }

        try {
            AuditLog::create([
                'clinic_id'   => $patient->clinic_id,
                'action'      => 'card.qr_verified',
                'model'       => 'Patient',
                'model_id'    => $patient->patient_id,
                'url'         => '/verify/card/[REDACTED]',
                'method'      => 'GET',
                'description' => 'Digital vaccination card verified via public QR scan.',
                'metadata'    => [
                    'card_status' => $cardData['status'] ?? 'UNKNOWN',
                    'has_referral' => !empty($cardData['referral']),
                ],
            ]);
        } catch (\Throwable $e) {
            Log::warning('Public card QR verification audit log failed', [
                'patient_id' => $patient->patient_id,
                'error'      => $e->getMessage(),
            ]);
        }

        $referral = is_array($cardData['referral'] ?? null) ? $cardData['referral'] : null;

        // Strictly minimized public payload (zero address, phone, DOB, PhilHealth #, diagnosis, or free-text clinical notes)
        $viewData = [
            'valid'       => true,
            'verified_at' => now('Asia/Manila')->format('F j, Y · g:i A') . ' PHT',
            'status'      => strtoupper((string) ($cardData['status'] ?? 'ACTIVE')),
            'clinic'      => [
                'name'                        => $cardData['clinic']['name'] ?? 'Tagoloan Animal Bite Treatment Center',
                'doh_accreditation_no'        => $cardData['clinic']['doh_accreditation_no'] ?? '—',
                'philhealth_accreditation_no' => $cardData['clinic']['philhealth_accreditation_no'] ?? '—',
                'contact_number'              => $cardData['clinic']['contact_number'] ?? '—',
            ],
            'patient' => [
                'masked_name'    => $this->maskPatientName($patient->last_name, $patient->first_name),
                'patient_number' => $cardData['patient']['patient_number'] ?? 'Pending',
                'age'            => $cardData['patient']['age'] ?? '—',
                'gender'         => $cardData['patient']['gender'] ?? '—',
            ],
            'card' => [
                'registry_no'       => $cardData['card']['registry_no'] ?? '—',
                'exposure_category' => $cardData['card']['exposure_category'] ?? '—',
                'date_of_exposure'  => $cardData['card']['date_of_exposure'] ?? '—',
            ],
            'progress' => [
                'dose_label'      => $cardData['progress']['dose_label'] ?? '—',
                'completed_doses' => $cardData['progress']['completed_doses'] ?? 0,
                'total_doses'     => $cardData['progress']['total_doses'] ?? 3,
            ],
            'doses' => array_map(static function (array $dose): array {
                return [
                    'period'            => $dose['period'] ?? '—',
                    'status'            => strtoupper((string) ($dose['status'] ?? 'pending')),
                    'date'              => $dose['administered_date'] ?? $dose['scheduled_date'] ?? '—',
                    'vaccine_brand'     => $dose['vaccine_brand'] ?? '—',
                    'route'             => $dose['route'] ?? 'ID',
                    'batch_no'          => $dose['batch_no'] ?? '—',
                ];
            }, $cardData['doses'] ?? []),
            'referral' => $referral ? [
                'referral_reference'      => $referral['referral_reference'] ?? '—',
                'transferred_to_facility' => $referral['transferred_to_facility'] ?? 'Receiving Health Facility',
                'transfer_date'           => $referral['transfer_date'] ?? '—',
                'referring_doctor'        => $referral['clinical']['referring_doctor'] ?? 'Attending Physician',
            ] : null,
        ];

        return response()
            ->view('verify.card', $viewData, 200)
            ->header('Cache-Control', 'no-store, no-cache, must-revalidate, private')
            ->header('Pragma', 'no-cache')
            ->header('X-Robots-Tag', 'noindex, nofollow');
    }

    private function invalidResponse(): Response
    {
        return response()
            ->view('verify.card', [
                'valid'       => false,
                'verified_at' => now('Asia/Manila')->format('F j, Y · g:i A') . ' PHT',
            ], 404)
            ->header('Cache-Control', 'no-store, no-cache, must-revalidate, private')
            ->header('Pragma', 'no-cache')
            ->header('X-Robots-Tag', 'noindex, nofollow');
    }

    /**
     * Format masked patient identity (e.g., "DELA CRUZ, J***") so receiving staff
     * can match the patient in person without exposing full PII publicly.
     */
    private function maskPatientName(?string $lastName, ?string $firstName): string
    {
        $last = strtoupper(trim((string) $lastName));
        $first = strtoupper(trim((string) $firstName));

        $maskedFirst = $first !== ''
            ? mb_substr($first, 0, 1) . '***'
            : '***';

        if ($last === '') {
            return $maskedFirst;
        }

        return "{$last}, {$maskedFirst}";
    }
}
