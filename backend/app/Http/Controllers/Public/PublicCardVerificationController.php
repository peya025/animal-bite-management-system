<?php

namespace App\Http\Controllers\Public;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Patient;
use App\Services\MobileVaccinationCardService;
use Illuminate\Http\Request;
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

    public function show(Request $request, string $token): Response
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

        $rawEpisodes = is_array($cardData['episodes'] ?? null) && count($cardData['episodes']) > 0
            ? $cardData['episodes']
            : [[
                'bite_id'        => null,
                'episode_number' => 1,
                'episode_type'   => 'primary',
                'episode_label'  => 'Episode 1 · Primary PEP',
                'plan_type'      => 'full_pep',
                'status'         => $cardData['status'] ?? 'ACTIVE',
                'card'           => $cardData['card'] ?? [],
                'progress'       => $cardData['progress'] ?? [],
                'doses'          => $cardData['doses'] ?? [],
                'referral'       => $cardData['referral'] ?? null,
            ]];

        // If a specific ?episode={bite_id} QR code was scanned, bring that episode to the top
        $requestedEpisodeId = $request->query('episode');
        if ($requestedEpisodeId !== null && is_numeric($requestedEpisodeId)) {
            $targetId = (int) $requestedEpisodeId;
            usort($rawEpisodes, static function (array $a, array $b) use ($targetId): int {
                $aMatch = (int) ($a['bite_id'] ?? 0) === $targetId ? 0 : 1;
                $bMatch = (int) ($b['bite_id'] ?? 0) === $targetId ? 0 : 1;
                return $aMatch <=> $bMatch;
            });
        }

        $mapEpisode = static function (array $ep): array {
            $epReferral = is_array($ep['referral'] ?? null) ? $ep['referral'] : null;

            return [
                'bite_id'       => $ep['bite_id'] ?? null,
                'episode_label' => $ep['episode_label'] ?? 'Episode 1 · Primary PEP',
                'plan_type'     => $ep['plan_type'] ?? 'full_pep',
                'status'        => strtoupper((string) ($ep['status'] ?? 'ACTIVE')),
                'card'          => [
                    'registry_no'       => $ep['card']['registry_no'] ?? '—',
                    'exposure_category' => $ep['card']['exposure_category'] ?? '—',
                    'date_of_exposure'  => $ep['card']['date_of_exposure'] ?? '—',
                ],
                'progress'      => [
                    'dose_label'      => $ep['progress']['dose_label'] ?? '—',
                    'completed_doses' => $ep['progress']['completed_doses'] ?? 0,
                    'total_doses'     => $ep['progress']['total_doses'] ?? 0,
                ],
                'doses'         => array_map(static function (array $dose): array {
                    return [
                        'period'        => $dose['period'] ?? '—',
                        'status'        => strtoupper((string) ($dose['status'] ?? 'pending')),
                        'date'          => $dose['administered_date'] ?? $dose['scheduled_date'] ?? '—',
                        'vaccine_brand' => $dose['vaccine_brand'] ?? '—',
                        'route'         => $dose['route'] ?? 'ID',
                        'batch_no'      => $dose['batch_no'] ?? '—',
                    ];
                }, $ep['doses'] ?? []),
                'referral'      => $epReferral ? [
                    'referral_reference'      => $epReferral['referral_reference'] ?? '—',
                    'transferred_to_facility' => $epReferral['transferred_to_facility'] ?? 'Receiving Health Facility',
                    'transfer_date'           => $epReferral['transfer_date'] ?? '—',
                    'referring_doctor'        => $epReferral['clinical']['referring_doctor'] ?? 'Attending Physician',
                ] : null,
            ];
        };

        $episodes = array_map($mapEpisode, $rawEpisodes);
        $primaryEpisode = $episodes[0];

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
                    'card_status'   => $primaryEpisode['status'] ?? 'UNKNOWN',
                    'has_referral'  => !empty($primaryEpisode['referral']),
                    'episode_count' => count($episodes),
                ],
            ]);
        } catch (\Throwable $e) {
            Log::warning('Public card QR verification audit log failed', [
                'patient_id' => $patient->patient_id,
                'error'      => $e->getMessage(),
            ]);
        }

        // Strictly minimized public payload (zero address, phone, DOB, PhilHealth #, diagnosis, or free-text clinical notes)
        $viewData = [
            'valid'       => true,
            'verified_at' => now('Asia/Manila')->format('F j, Y · g:i A') . ' PHT',
            'status'      => $primaryEpisode['status'],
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
            'card'     => $primaryEpisode['card'],
            'progress' => $primaryEpisode['progress'],
            'doses'    => $primaryEpisode['doses'],
            'referral' => $primaryEpisode['referral'],
            'episodes' => $episodes,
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
