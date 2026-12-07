<?php

namespace App\Http\Controllers\Mobile;

use App\Http\Controllers\Controller;
use App\Http\Requests\Mobile\GetBarangaysRequest;
use App\Services\Mobile\MobileLocationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class MobileLocationController extends Controller
{
    public function __construct(
        protected MobileLocationService $locationService
    ) {}

    /**
     * Get clinic geographic context including resolved province and municipality
     */
    public function context(Request $request): JsonResponse
    {
        $clinic = $this->locationService->resolveClinic($request);
        $context = $this->locationService->getClinicContext($clinic);

        return response()->json($context);
    }

    /**
     * Get all PSGC provinces
     */
    public function provinces(): JsonResponse
    {
        return response()->json([
            'data' => $this->locationService->getProvinces(),
        ]);
    }

    /**
     * Get municipalities for an explicit province_code or the current clinic context
     */
    public function municipalities(Request $request): JsonResponse
    {
        $provinceCode = trim((string) $request->query('province_code', ''));
        if ($provinceCode !== '') {
            return response()->json([
                'province_code' => $provinceCode,
                'data'          => $this->locationService->getMunicipalitiesForProvinceCode($provinceCode),
            ]);
        }

        $clinic = $this->locationService->resolveClinic($request);
        $municipalities = $this->locationService->getMunicipalitiesForClinic($clinic);

        return response()->json($municipalities);
    }

    /**
     * Get barangays for a given municipality code
     */
    public function barangays(GetBarangaysRequest $request): JsonResponse
    {
        $barangays = $this->locationService->getBarangaysForMunicipality(
            $request->validated('municipality_code')
        );

        return response()->json([
            'data' => $barangays,
        ]);
    }
}
