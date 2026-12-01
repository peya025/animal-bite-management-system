<?php

namespace App\Http\Controllers\Reports;

use App\Http\Controllers\Controller;
use App\Http\Requests\Reports\CohortReportRequest;
use App\Http\Requests\Reports\ExposureRegistryReportRequest;
use App\Http\Requests\Reports\MonthlyReportRequest;
use App\Models\Patient;
use App\Services\Print\PrintDocumentService;
use Illuminate\Contracts\View\View;
use Illuminate\Http\Request;

class PrintController extends Controller
{
    public function __construct(
        protected PrintDocumentService $printDocumentService
    ) {}

    /**
     * Display DOH iCLINICSYS Patient Enrolment Record (Form 1 Printout)
     * GET /print/patient/{patient}/enrolment
     */
    public function enrolment(Request $request, Patient $patient): View
    {
        $data = $this->printDocumentService->getEnrolmentData($request, $patient);

        return view('prints.patient-enrolment', $data);
    }

    /**
     * Display DOH iCLINICSYS Individual Treatment Record (Form 2 — Doctor Consultation Printout)
     * GET /print/patient/{patient}/form2
     */
    public function form2(Request $request, Patient $patient): View
    {
        $data = $this->printDocumentService->getForm2Data($request, $patient);

        return view('prints.patient-form2', $data);
    }

    /**
     * Display DOH iCLINICSYS Animal Bite Treatment & Vaccination Record (Form 3 — Nurse Printout)
     * GET /print/patient/{patient}/form3
     */
    public function form3(Request $request, Patient $patient): View
    {
        $data = $this->printDocumentService->getForm3Data($request, $patient);

        return view('prints.patient-form3', $data);
    }

    /**
     * Combined Single or Bulk Patient Document Packet (Form 1, Form 2, Form 3 in one print job)
     * POST /print/patients/packet
     */
    public function patientPacket(Request $request): View
    {
        $validated = $request->validate([
            'patient_ids'   => ['required', 'array', 'min:1', 'max:50'],
            'patient_ids.*' => ['integer'],
            'forms'         => ['nullable', 'array', 'min:1'],
            'forms.*'       => ['string', 'in:form1,form2,form3'],
            'bite_id'       => ['nullable', 'integer'],
        ]);

        $user = $request->user();
        $clinicId = $user?->clinic_id;
        $orderedIds = array_values(array_unique(array_map('intval', $validated['patient_ids'])));
        $requestedForms = $validated['forms'] ?? ['form1', 'form2', 'form3'];
        $orderedForms = array_values(array_intersect(['form1', 'form2', 'form3'], $requestedForms));
        if (empty($orderedForms)) {
            $orderedForms = ['form1', 'form2', 'form3'];
        }

        $patientsById = Patient::where('clinic_id', $clinicId)
            ->whereIn('patient_id', $orderedIds)
            ->get()
            ->keyBy('patient_id');

        $patients = [];
        foreach ($orderedIds as $pid) {
            $patient = $patientsById->get($pid);
            if (!$patient) {
                continue;
            }
            if (!$user || !$user->can('printEnrolment', $patient)) {
                abort(403, 'Unauthorized to print documents for one or more selected patients.');
            }
            $patients[] = $patient;
        }

        if (empty($patients)) {
            abort(404, 'No matching patients found for this clinic.');
        }

        // Only apply explicit bite_id when printing a single patient's specific episode
        $singleBiteId = count($patients) === 1 && !empty($validated['bite_id'])
            ? (int) $validated['bite_id']
            : null;
        if ($singleBiteId !== null) {
            $request->query->set('bite_id', $singleBiteId);
        } else {
            $request->query->remove('bite_id');
        }

        $scopedStyleMap = [];
        $pages = [];

        foreach ($patients as $patient) {
            foreach ($orderedForms as $formKey) {
                $viewName = match ($formKey) {
                    'form1' => 'prints.patient-enrolment',
                    'form2' => 'prints.patient-form2',
                    'form3' => 'prints.patient-form3',
                };
                $data = match ($formKey) {
                    'form1' => $this->printDocumentService->getEnrolmentData($request, $patient),
                    'form2' => $this->printDocumentService->getForm2Data($request, $patient),
                    'form3' => $this->printDocumentService->getForm3Data($request, $patient),
                };

                $rawHtml = view($viewName, $data)->render();
                $scopeClass = 'packet-' . $formKey;

                if (!isset($scopedStyleMap[$formKey])) {
                    $extractedCss = $this->extractStylesFromHtml($rawHtml);
                    $scopedStyleMap[$formKey] = $this->scopeCssRules($extractedCss, '.' . $scopeClass);
                }

                $pages[] = [
                    'scopeClass' => $scopeClass,
                    'html'       => $this->extractBodyHtml($rawHtml),
                ];
            }
        }

        $title = count($patients) === 1
            ? 'ABTC Patient Chart — ' . ($patients[0]->patient_number ?? 'Patient')
            : 'ABTC Batch Patient Charts (' . count($patients) . ' Patients)';

        return view('prints.patient-packet', [
            'title'        => $title,
            'patientCount' => count($patients),
            'pages'        => $pages,
            'scopedStyles' => implode("\n", $scopedStyleMap),
        ]);
    }

    private function extractStylesFromHtml(string $html): string
    {
        if (!preg_match_all('/<style\b[^>]*>(.*?)<\/style>/is', $html, $matches)) {
            return '';
        }

        return implode("\n", $matches[1]);
    }

    private function extractBodyHtml(string $html): string
    {
        $body = $html;
        if (preg_match('/<body\b[^>]*>(.*?)<\/body>/is', $html, $m)) {
            $body = $m[1];
        }
        // Remove any inline <script> tags so standalone auto-print scripts don't fire per page
        $body = preg_replace('/<script\b[^>]*>.*?<\/script>/is', '', $body) ?? $body;

        return trim($body);
    }

    private function scopeCssRules(string $css, string $scope): string
    {
        // Strip comments & @page blocks (handled once by the unified packet wrapper)
        $css = preg_replace('/\/\*.*?\*\//s', '', $css) ?? $css;
        $css = preg_replace('/@page\s*\{[^}]*\}/is', '', $css) ?? $css;

        $len = strlen($css);
        $i = 0;
        $out = '';

        while ($i < $len) {
            // Skip whitespace
            while ($i < $len && ctype_space($css[$i])) {
                $i++;
            }
            if ($i >= $len) {
                break;
            }

            $bracePos = strpos($css, '{', $i);
            if ($bracePos === false) {
                break;
            }

            $prelude = trim(substr($css, $i, $bracePos - $i));
            // Find matching closing brace
            $depth = 0;
            $j = $bracePos;
            while ($j < $len) {
                if ($css[$j] === '{') {
                    $depth++;
                } elseif ($css[$j] === '}') {
                    $depth--;
                    if ($depth === 0) {
                        break;
                    }
                }
                $j++;
            }

            $inner = substr($css, $bracePos + 1, max(0, $j - $bracePos - 1));
            $i = $j + 1;

            if ($prelude === '') {
                continue;
            }

            if (str_starts_with($prelude, '@')) {
                // Recursively scope rules inside @media blocks; leave @keyframes/@font-face untouched
                if (preg_match('/^@(media|supports)\b/i', $prelude)) {
                    $out .= $prelude . " {\n" . $this->scopeCssRules($inner, $scope) . "\n}\n";
                } else {
                    $out .= $prelude . " {\n" . $inner . "\n}\n";
                }
                continue;
            }

            $selectors = array_filter(array_map('trim', explode(',', $prelude)));
            $scopedSelectors = array_map(function (string $sel) use ($scope): string {
                if (preg_match('/^(html|body)$/i', $sel)) {
                    return $scope;
                }
                if (preg_match('/^(html|body)\s+(.+)$/is', $sel, $m)) {
                    return $scope . ' ' . trim($m[2]);
                }
                if ($sel === '*') {
                    return $scope . ' *';
                }

                return $scope . ' ' . $sel;
            }, $selectors);

            $out .= implode(', ', $scopedSelectors) . ' {' . $inner . "}\n";
        }

        return $out;
    }

    /**
     * REPORT 1 — Rabies Exposure Registry (Weekly)
     * GET /print/reports/exposure-registry
     */
    public function exposureRegistry(ExposureRegistryReportRequest $request): View
    {
        $data = $this->printDocumentService->getExposureRegistryData($request);

        return view('prints.exposure-registry', $data);
    }

    /**
     * REPORT 2 — ABTC Monthly Report
     * GET /print/reports/monthly
     */
    public function monthlyReport(MonthlyReportRequest $request): View
    {
        $data = $this->printDocumentService->getMonthlyReportData($request);

        return view('prints.monthly-report', $data);
    }

    /**
     * REPORT 3 — Cohort Report (Quarterly)
     * GET /print/reports/cohort
     */
    public function cohortReport(CohortReportRequest $request): View
    {
        $data = $this->printDocumentService->getCohortReportData($request);

        return view('prints.cohort-report', $data);
    }

    /**
     * REPORT 4 — Bite Cases Summary A4 Meeting Pack (Executive Summary + Supporting Tables)
     * GET /print/reports/bite-summary
     */
    public function biteSummaryMeetingPack(Request $request): View
    {
        $data = $this->printDocumentService->getBiteSummaryMeetingPackData($request);

        return view('prints.bite-summary-meeting-pack', $data);
    }

    /**
     * PHASE 4 — 1-Page Barangay / MAO Surveillance Advisory Memorandum (Zero PII)
     * GET /print/reports/barangay-advisory-memo
     */
    public function barangayAdvisoryMemo(Request $request): View
    {
        $data = $this->printDocumentService->getBarangayAdvisoryMemoData($request);

        return view('prints.barangay-advisory-memo', $data);
    }

    /**
     * PHASE 4 — 1-Page Daily Shift Turnover & Morning Preparation Print Slip
     * GET /print/reports/daily-turnover
     */
    public function dailyTurnoverSlip(Request $request): View
    {
        $data = $this->printDocumentService->getDailyTurnoverSlipData($request);

        return view('prints.daily-turnover-slip', $data);
    }
}
