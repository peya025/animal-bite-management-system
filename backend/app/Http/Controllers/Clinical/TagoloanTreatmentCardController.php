<?php

namespace App\Http\Controllers\Clinical;

use App\Http\Controllers\Concerns\EnforcesStationCapabilities;
use App\Http\Controllers\Controller;
use App\Services\Clinic\StationCapabilityPolicy;

use App\Http\Requests\Clinical\StoreTagoloanTreatmentCardRequest;
use App\Models\AuditLog;
use App\Services\Clinical\TagoloanTreatmentCardService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class TagoloanTreatmentCardController extends Controller
{
    use EnforcesStationCapabilities;

    public function __construct(
        protected TagoloanTreatmentCardService $cardService
    ) {}

    /**
     * Display a listing of treatment cards
     */
    public function index(Request $request): JsonResponse
    {
        $cards = $this->cardService->getPaginatedCards(
            $request->user()->clinic_id,
            $request->query('search'),
            (int) $request->get('per_page', 20)
        );

        return $this->json($cards);
    }

    /**
     * Smart pre-fill endpoint for Tagoloan Treatment Card
     */
    public function getPatientCardData(Request $request, int $patientId): JsonResponse
    {
        $data = $this->cardService->getPatientCardData(
            $request->user()->clinic_id,
            $patientId,
            $request->query('bite_id') ? (int) $request->query('bite_id') : null,
            $request->query('treatment_id') ? (int) $request->query('treatment_id') : null
        );

        return $this->json($data);
    }

    /**
     * Store or Update a Tagoloan Treatment Card
     */
    public function store(StoreTagoloanTreatmentCardRequest $request): JsonResponse
    {
        if ($denied = $this->guardStation($request->user()->clinic_id, StationCapabilityPolicy::STATION_TREATMENT, 'save Form 3 treatment card')) {
            return $denied;
        }

        $result = $this->cardService->storeCard(
            $request->user()->clinic_id,
            $request->validated(),
            $request->user(),
            $request->all()
        );

        return $this->json($result['data'], $result['status']);
    }

    /**
     * Show a single treatment card
     */
    public function show(Request $request, int $id): JsonResponse
    {
        $card = $this->cardService->getCard($request->user()->clinic_id, $id);

        return $this->json($card);
    }

    /**
     * Record an explicit audit log entry when staff print or download a treatment card.
     */
    public function logPrint(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'copy_type' => 'required|in:clinic,patient',
            'print_mode' => 'nullable|in:filled,blank',
            'output' => 'required|in:print,pdf,batch_print',
            'patient_id' => 'nullable|integer',
            'patient_ids' => 'nullable|array|max:200',
            'patient_ids.*' => 'integer',
            'bite_id' => 'nullable|integer',
            'paper' => 'nullable|string|max:20',
        ]);

        $patientIds = $validated['patient_ids']
            ?? (isset($validated['patient_id']) ? [(int) $validated['patient_id']] : []);
        $cardCount = max(1, count($patientIds));
        $copyLabel = $validated['copy_type'] === 'patient' ? 'Patient Copy' : 'Clinic Copy';
        $modeLabel = ($validated['print_mode'] ?? 'filled') === 'blank' ? 'Blank' : 'Filled';
        $action = $validated['output'] === 'pdf' ? 'downloaded' : 'printed';
        $outputLabel = match ($validated['output']) {
            'pdf' => 'PDF download',
            'batch_print' => "Batch print ({$cardCount} cards)",
            default => 'Print',
        };

        AuditLog::log(
            $action,
            'TagoloanTreatmentCard',
            $cardCount === 1 && isset($patientIds[0]) ? (int) $patientIds[0] : null,
            [
                'description' => "Treatment Card {$outputLabel} ({$copyLabel} · {$modeLabel})",
                'metadata' => [
                    'copy_type' => $validated['copy_type'],
                    'print_mode' => $validated['print_mode'] ?? 'filled',
                    'output' => $validated['output'],
                    'patient_ids' => $patientIds,
                    'bite_id' => $validated['bite_id'] ?? null,
                    'card_count' => $cardCount,
                    'paper' => $validated['paper'] ?? null,
                ],
            ]
        );

        return $this->json(['logged' => true]);
    }
}
