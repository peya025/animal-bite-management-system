<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>DOH iCLINICSYS - INDIVIDUAL TREATMENT RECORD (FORM 2) - {{ $patient->patient_number }}</title>
    <style>
        @page {
            size: A4 portrait;
            margin: 10mm 12mm;
        }
        * {
            box-sizing: border-box;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
        }
        html, body {
            width: 100%;
            height: 100%;
            margin: 0;
            padding: 0;
            background-color: #ffffff;
            color: #000000;
            font-family: Arial, Helvetica, sans-serif;
            font-size: 10.5px;
            line-height: 1.25;
        }
        .no-print-bar {
            display: flex;
            justify-content: flex-end;
            align-items: center;
            padding: 8px 15px;
            background-color: #f3f4f6;
            border-bottom: 1px solid #d1d5db;
            margin-bottom: 10px;
        }
        .btn-print {
            background-color: #059669;
            color: #ffffff;
            border: none;
            padding: 6px 16px;
            font-size: 13px;
            font-weight: bold;
            border-radius: 4px;
            cursor: pointer;
        }
        .page-container {
            width: 100%;
            max-width: 100%;
            margin: 0 auto;
            border: 2px solid #000000;
            padding: 8px 10px;
            background-color: #ffffff;
        }
        /* Top Header Grid */
        .header-grid {
            width: 100%;
            border-collapse: collapse;
            table-layout: fixed;
            margin-bottom: 6px;
        }
        .header-grid td {
            border: 1.5px solid #000000;
            padding: 6px 8px;
            vertical-align: middle;
            background-color: #ffffff;
        }
        .doh-brand {
            display: flex;
            align-items: center;
            gap: 10px;
        }
        .doh-logo {
            width: 44px;
            height: 44px;
            object-fit: contain;
            flex-shrink: 0;
        }
        .doh-agency {
            line-height: 1.18;
            color: #000000;
        }
        .doh-agency .rep {
            font-size: 8.5px;
        }
        .doh-agency .dept {
            font-size: 13px;
            font-weight: 700;
            margin: 1px 0;
        }
        .doh-agency .kag {
            font-size: 8px;
        }
        /* Title Banner */
        .title-banner {
            text-align: center;
            padding: 4px 4px 6px;
        }
        .title-sub {
            font-size: 10.5px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.4px;
            margin: 0;
        }
        .title-main {
            font-size: 15.5px;
            font-weight: 900;
            letter-spacing: 1px;
            text-transform: uppercase;
            margin: 2px 0 3px;
        }
        .instructions-text {
            display: flex;
            align-items: flex-start;
            gap: 8px;
            text-align: left;
            font-size: 8.5px;
            font-style: italic;
            line-height: 1.25;
            color: #000000;
            margin-top: 3px;
        }
        .instructions-label {
            font-weight: 700;
            white-space: nowrap;
            flex-shrink: 0;
        }
        /* Section Headings */
        .section-title {
            font-size: 9.5px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.3px;
            color: #000000;
            padding: 3px 2px 3px;
            margin-top: 5px;
            margin-bottom: 2px;
        }
        /* Main Form Tables */
        .form-table {
            width: 100%;
            border-collapse: collapse;
            table-layout: fixed;
            margin-bottom: 6px;
            background-color: #ffffff;
        }
        .form-table td,
        .form-table th {
            border: 1.5px solid #000000;
            padding: 4px 7px;
            vertical-align: middle;
            background-color: #ffffff;
            word-wrap: break-word;
            overflow-wrap: break-word;
        }
        .clinical-wrap {
            flex: 1 1 auto;
            display: flex;
            flex-direction: column;
        }
        .clinical-table {
            flex: 1 1 auto;
            height: 100%;
            margin-bottom: 4px;
        }
        .inner-table {
            width: 100%;
            border-collapse: collapse;
            table-layout: fixed;
        }
        .inner-table td {
            border: none;
            border-right: 1.5px solid #000000;
            padding: 3px 6px;
            vertical-align: middle;
            background-color: #ffffff;
        }
        .inner-table td:last-child {
            border-right: none;
        }
        .p-0 {
            padding: 0 !important;
        }
        .lbl {
            font-weight: 700;
            font-size: 8.5px;
            color: #000000;
            line-height: 1.15;
            display: block;
        }
        .lbl-inline {
            font-weight: 700;
            font-size: 8.5px;
            color: #000000;
            line-height: 1.15;
        }
        .lbl-sub {
            font-weight: 400;
            font-size: 8px;
            font-style: italic;
            color: #000000;
            display: block;
        }
        .val {
            font-size: 9.5px;
            font-weight: 700;
            color: #000000;
            white-space: pre-wrap;
            line-height: 1.25;
        }
        .val-top {
            vertical-align: top !important;
            padding-top: 4px !important;
        }
        .chk-cell {
            width: 20px;
            text-align: center;
            font-weight: 900;
            font-size: 10px;
            padding: 2px 0 !important;
        }
        .opt-cell {
            font-size: 8.5px;
            font-weight: 600;
            padding: 2px 5px !important;
            line-height: 1.15;
        }
        .date-row {
            display: flex;
            justify-content: space-between;
            align-items: center;
            width: 100%;
        }
        .date-hint {
            font-size: 8px;
            font-weight: 700;
            white-space: nowrap;
        }
        .sub-hdr-cell {
            font-weight: 700;
            font-size: 8.5px;
            text-align: center;
            padding: 3px 5px !important;
        }
        .footer-line {
            text-align: right;
            font-size: 8px;
            font-weight: 700;
            padding-top: 2px;
            color: #000000;
        }
        @media print {
            .no-print {
                display: none !important;
            }
            html, body {
                width: 100%;
                height: auto !important;
                margin: 0 !important;
                padding: 0 !important;
                background: #ffffff !important;
            }
            .page-container {
                width: 100% !important;
                max-width: 100% !important;
                margin: 0 !important;
                padding: 8px 10px !important;
                box-shadow: none !important;
                box-decoration-break: clone;
                -webkit-box-decoration-break: clone;
            }
            .print-section,
            .header-grid,
            .title-banner,
            tbody.keep-together {
                break-inside: avoid;
                page-break-inside: avoid;
            }
            .section-title {
                break-inside: avoid;
                page-break-inside: avoid;
                break-after: avoid;
                page-break-after: avoid;
            }
            thead {
                display: table-header-group;
            }
            tfoot {
                display: table-footer-group;
            }
            tr {
                break-inside: avoid;
                page-break-inside: avoid;
            }
        }
    </style>
</head>
<body>

    <div class="no-print-bar no-print">
        <button type="button" class="btn-print" onclick="window.print()">Print Form 2 (Individual Treatment Record)</button>
    </div>

    @php
        $clinic = $patient->clinic ?? \App\Models\Clinic::first();
        $cx = $consultation ?? null;
        $inc = $incident ?? null;
        $plan = $treatmentPlan ?? null;
        $pOrders = is_array($cx?->prophylaxis_orders ?? null) ? $cx->prophylaxis_orders : [];

        // Embed official DOH logo as base64 data URI so iframe.srcdoc & print preview always render crisply
        $dohLogoSrc = null;
        $dohLogoPath = public_path('assets/logo_doh.jpg');
        if (is_string($dohLogoPath) && file_exists($dohLogoPath)) {
            $dohLogoSrc = 'data:image/jpeg;base64,' . base64_encode((string) file_get_contents($dohLogoPath));
        } elseif (!empty($clinic?->left_print_logo_url)) {
            $dohLogoSrc = $clinic->left_print_logo_url;
        }

        $cleanStr = function ($value): string {
            if ($value === null) return '';
            $str = trim((string) $value);
            if ($str === '' || in_array(strtolower($str), ['null', 'undefined', 'n/a', '—'], true)) {
                return '';
            }
            return $str;
        };

        $fmtLabel = function ($v) use ($cleanStr): string {
            $s = $cleanStr($v);
            return $s === '' ? '' : ucwords(str_replace('_', ' ', $s));
        };

        // Header codes
        $familySerialNo = $cleanStr($patient->patient_number ?? '');
        $facilityCode = $cleanStr($clinic?->code ?? ($clinic?->doh_accreditation_no ?? ($clinic?->hospital_no ?? '')));

        // Patient Information (Section I)
        $lastName = strtoupper($cleanStr($patient->last_name ?? ''));
        $firstName = strtoupper($cleanStr($patient->first_name ?? ''));
        $middleName = strtoupper($cleanStr($patient->middle_name ?? ''));
        $suffix = strtoupper($cleanStr($patient->suffix ?? ''));
        $ageVal = ($patient->age !== null && $patient->age !== '') ? (string) $patient->age : '';
        $addressVal = $cleanStr($patient->address ?? '');

        // Mode of Transaction
        $modeTx = strtolower($cleanStr($cx?->mode_of_transaction ?? ''));
        $isWalkIn = in_array($modeTx, ['walk-in', 'walk_in', 'walk in'], true);
        $isVisited = ($modeTx === 'visited');
        $isReferral = ($modeTx === 'referral');

        // Referral fields
        $referredFrom = $cleanStr($cx?->referred_from ?? ($inc?->referred_from ?? ''));
        $referredTo = $cleanStr($cx?->referred_to ?? ($inc?->transferred_to_facility ?? ''));
        $referralReason = $cleanStr($cx?->reason_for_referral ?? ($inc?->transfer_reason ?? ''));
        $referredBy = $cleanStr($cx?->referred_by ?? '');

        // Consultation Date & Time
        $consultDateFormatted = '';
        if (!empty($cx?->consultation_date)) {
            try {
                $consultDateFormatted = \Carbon\Carbon::parse($cx->consultation_date)->format('m / d / Y');
            } catch (\Throwable $e) {
                $consultDateFormatted = $cleanStr($cx->consultation_date);
            }
        }

        $consultTimeFormatted = '';
        if (!empty($cx?->consultation_time)) {
            $rawTime = trim((string) $cx->consultation_time);
            if (preg_match('/(AM|PM)/i', $rawTime)) {
                $consultTimeFormatted = strtoupper($rawTime);
            } else {
                try {
                    $consultTimeFormatted = \Carbon\Carbon::createFromFormat('H:i', substr($rawTime, 0, 5))->format('h:i A');
                } catch (\Throwable $e) {
                    $consultTimeFormatted = $rawTime;
                }
            }
        }

        // Vitals
        $bp = $cleanStr($cx?->blood_pressure ?? '');
        $temperature = $cleanStr($cx?->temperature ?? '');
        $height = $cleanStr($cx?->height ?? '');
        $weight = $cleanStr($cx?->weight ?? '');

        // Providers
        $attendingProvider = $cleanStr($cx?->attending_provider ?: ($cx?->provider_name ?? ''));
        $healthCareProvider = $cleanStr($cx?->provider_name ?: ($cx?->attending_provider ?? ''));

        // Nature of Visit
        $natureVisit = strtolower($cleanStr($cx?->nature_of_visit ?? ''));
        $isNewConsult = in_array($natureVisit, ['new_consultation', 'new consultation', 'new consultation/case'], true);
        $isNewAdmission = in_array($natureVisit, ['new_admission', 'new admission'], true);
        $isFollowUp = in_array($natureVisit, ['follow_up', 'follow-up', 'follow-up visit', 'follow up visit'], true);

        // Type of Consultation / Purpose of Visit
        $rawTypes = $cx?->consultation_types ?? [];
        if (is_string($rawTypes)) {
            $decodedTypes = json_decode($rawTypes, true);
            $rawTypes = is_array($decodedTypes) ? $decodedTypes : [];
        }
        $hasConsultType = function (string $key) use ($rawTypes): bool {
            if (!is_array($rawTypes)) return false;
            if (array_key_exists($key, $rawTypes)) {
                return filter_var($rawTypes[$key], FILTER_VALIDATE_BOOLEAN);
            }
            return in_array($key, $rawTypes, true);
        };

        // Chief Complaints
        $chiefComplaints = $cleanStr($cx?->chief_complaints ?? '');

        // Clinical Information (Diagnosis, Medication/Treatment, Lab)
        $exposureCategory = strtoupper($cleanStr($pOrders['consultation_exposure_category'] ?? ($inc?->exposure_category ?? '')));
        $diagnosisParts = [];
        $baseDiagnosis = $cleanStr($cx?->diagnosis ?? '');
        if ($baseDiagnosis !== '') {
            $diagnosisParts[] = $baseDiagnosis;
        }
        if ($exposureCategory !== '' && stripos($baseDiagnosis, 'category') === false) {
            $diagnosisParts[] = 'WHO Exposure Category: Category ' . $exposureCategory;
        }
        $pertinentHistory = $cleanStr($cx?->pertinent_history ?? '');
        if ($pertinentHistory !== '') {
            $diagnosisParts[] = 'Pertinent History: ' . $pertinentHistory;
        }
        $diagnosisText = implode("\n", $diagnosisParts);

        // Medication / Treatment
        $medParts = [];
        $baseMed = $cleanStr($cx?->medication_treatment ?? '');
        if ($baseMed !== '') {
            $medParts[] = $baseMed;
        }

        $planTypeRaw = strtolower($cleanStr($pOrders['consultation_treatment_plan'] ?? ($plan?->plan_type ?? '')));
        $planLabels = [
            'full_pep'   => 'Full PEP Schedule (Day 0, 3, 7, 28)',
            'booster'    => 'Booster Schedule (Day 0, 3)',
            'no_vaccine' => 'No Rabies Vaccine Indicated (Category I)',
            'continue'   => 'Continue Existing Schedule',
        ];
        $planLabel = $planLabels[$planTypeRaw] ?? $fmtLabel($planTypeRaw);
        if ($planLabel !== '') {
            $medParts[] = 'Treatment Plan: ' . $planLabel;
        }

        $prescribedVaccine = $cleanStr($cx?->prescribed_vaccine_type ?? '');
        if ($prescribedVaccine !== '') {
            $medParts[] = 'Prescribed PEP Vaccine: ' . $prescribedVaccine;
        }

        $tetanusParts = array_filter([
            !empty($pOrders['tetanus_vaccine']) ? 'TT: ' . $pOrders['tetanus_vaccine'] : null,
            !empty($pOrders['tetanus_passive']) && strtolower((string) $pOrders['tetanus_passive']) !== 'none'
                ? 'Passive: ' . $pOrders['tetanus_passive']
                : null,
            !empty($pOrders['tetanus_notes']) ? $pOrders['tetanus_notes'] : null,
        ]);
        if (!empty($tetanusParts)) {
            $medParts[] = 'Tetanus Prophylaxis: ' . implode(' | ', $tetanusParts);
        }

        $rigType = $cleanStr($pOrders['rig_type'] ?? ($pOrders['rig_brand'] ?? ''));
        $rigDose = $cleanStr($cx?->dose_iu ?: ($pOrders['rig_dose_iu'] ?? ''));
        if ($rigType !== '' || $rigDose !== '') {
            $medParts[] = 'RIG Order: ' . trim($rigType . ($rigDose !== '' ? ' ' . $rigDose . ' IU' : ''));
        }

        $actionsTaken = $cleanStr($cx?->actions_taken ?? '');
        if ($actionsTaken !== '') {
            $medParts[] = 'Actions Taken: ' . $actionsTaken;
        }

        $medicationText = implode("\n", $medParts);

        $labFindings = $cleanStr($cx?->laboratory_findings ?? '');
        $performedLabTest = $cleanStr($cx?->performed_lab_test ?? '');

        $markX = fn (bool $checked): string => $checked ? 'X' : '';
    @endphp

    <div class="page-container">

        {{-- TOP HEADER GRID + TITLE BANNER --}}
        <div class="print-section">
        <table class="header-grid">
            <colgroup>
                <col style="width: 52%;">
                <col style="width: 26%;">
                <col style="width: 22%;">
            </colgroup>
            <tr>
                <td>
                    <div class="doh-brand">
                        @if($dohLogoSrc)
                            <img src="{{ $dohLogoSrc }}" alt="Department of Health Seal" class="doh-logo">
                        @endif
                        <div class="doh-agency">
                            <div class="rep">Republic of the Philippines</div>
                            <div class="dept">Department of Health</div>
                            <div class="kag">Kagawaran ng Kalusugan</div>
                        </div>
                    </div>
                </td>
                <td>
                    <span class="lbl" style="text-transform: uppercase; margin-bottom: 2px;">Family Serial Number</span>
                    <span class="val" style="font-family: monospace; font-size: 11.5px;">{{ $familySerialNo }}</span>
                </td>
                <td>
                    <span class="lbl" style="text-transform: uppercase; margin-bottom: 2px;">Facility Code</span>
                    <span class="val" style="font-family: monospace; font-size: 11.5px;">{{ $facilityCode }}</span>
                </td>
            </tr>
        </table>

        {{-- TITLE BANNER --}}
        <div class="title-banner">
            <div class="title-sub">Integrated Clinic Information System (ICLINICSYS)</div>
            <div class="title-main">INDIVIDUAL TREATMENT RECORD</div>
            <div class="instructions-text">
                <span class="instructions-label">Instructions:</span>
                <div>
                    For old, returning and/or referred patient. Please print legibly and mark appropriate boxes with &ldquo;X&rdquo;.<br>
                    Para sa mga pasyente. Mangyaring isulat nang malinaw at markahan ang naangkop na kahon ng &ldquo;X&rdquo;.
                </div>
            </div>
        </div>
        </div>

        {{-- SECTION I: PATIENT INFORMATION --}}
        <div class="print-section">
        <div class="section-title">I. PATIENT INFORMATION (IMPORMASYON NG PASYENTE)</div>
        <table class="form-table">
            <colgroup>
                <col style="width: 17%;">
                <col style="width: 34%;">
                <col style="width: 14%;">
                <col style="width: 16%;">
                <col style="width: 8%;">
                <col style="width: 11%;">
            </colgroup>
            <tr>
                <td>
                    <span class="lbl">Last Name<span class="lbl-sub">(Apelyido)</span></span>
                </td>
                <td>
                    <span class="val">{{ $lastName }}</span>
                </td>
                <td>
                    <span class="lbl">Suffix<span class="lbl-sub">(e.g. Jr., Sr., II, III)</span></span>
                </td>
                <td>
                    <span class="val">{{ $suffix }}</span>
                </td>
                <td>
                    <span class="lbl">Age<span class="lbl-sub">(Edad)</span></span>
                </td>
                <td>
                    <span class="val">{{ $ageVal }}</span>
                </td>
            </tr>
            <tr>
                <td>
                    <span class="lbl">First Name<span class="lbl-sub">(Pangalan)</span></span>
                </td>
                <td>
                    <span class="val">{{ $firstName }}</span>
                </td>
                <td rowspan="2">
                    <span class="lbl">Residential Address<span class="lbl-sub">(Tirahan)</span></span>
                </td>
                <td rowspan="2" colspan="3" class="val-top">
                    <span class="val">{{ $addressVal }}</span>
                </td>
            </tr>
            <tr>
                <td>
                    <span class="lbl">Middle Name<span class="lbl-sub">(Gitnang Pangalan)</span></span>
                </td>
                <td>
                    <span class="val">{{ $middleName }}</span>
                </td>
            </tr>
        </table>
        </div>

        {{-- SECTION II: FOR CHU / RHU PERSONNEL ONLY --}}
        <div class="print-section">
        <div class="section-title">II. FOR CHU / RHU PERSONNEL ONLY (PARA SA KINATAWAN NG CHU / RHU LAMANG)</div>
        <table class="form-table">
            <colgroup>
                {{-- Left side: 51% --}}
                <col style="width: 17%;">
                <col style="width: 4%;">
                <col style="width: 13%;">
                <col style="width: 4%;">
                <col style="width: 13%;">
                {{-- Right side: 49% --}}
                <col style="width: 13%;">
                <col style="width: 36%;">
            </colgroup>

            {{-- Row 1: Mode of Transaction (Walk-in) | For REFERRAL Transaction only. --}}
            <tr>
                <td rowspan="3">
                    <span class="lbl">Mode of<br>Transaction</span>
                </td>
                <td class="chk-cell">{{ $markX($isWalkIn) }}</td>
                <td colspan="3" class="opt-cell">Walk-in</td>
                <td colspan="2" style="font-style: italic; font-weight: 700; font-size: 8.5px;">
                    For REFERRAL Transaction only.
                </td>
            </tr>
            {{-- Row 2: Visited | REFERRED FROM --}}
            <tr>
                <td class="chk-cell">{{ $markX($isVisited) }}</td>
                <td colspan="3" class="opt-cell">Visited</td>
                <td><span class="lbl">REFERRED<br>FROM</span></td>
                <td><span class="val">{{ $referredFrom }}</span></td>
            </tr>
            {{-- Row 3: Referral | REFERRED TO --}}
            <tr>
                <td class="chk-cell">{{ $markX($isReferral) }}</td>
                <td colspan="3" class="opt-cell">Referral</td>
                <td><span class="lbl">REFERRED<br>TO</span></td>
                <td><span class="val">{{ $referredTo }}</span></td>
            </tr>

            {{-- Row 4: Date of Consultation | Reason(s) for Referral --}}
            <tr>
                <td><span class="lbl">Date of<br>Consultation</span></td>
                <td colspan="4">
                    <div class="date-row">
                        <span class="val">{{ $consultDateFormatted }}</span>
                        <span class="date-hint">(mm/dd/yyyy)</span>
                    </div>
                </td>
                <td rowspan="4"><span class="lbl">Reason(s)<br>for Referral</span></td>
                <td rowspan="4" class="val-top"><span class="val">{{ $referralReason }}</span></td>
            </tr>

            {{-- Row 5: Consultation Time --}}
            <tr>
                <td><span class="lbl">Consultation Time</span></td>
                <td colspan="4">
                    <div class="date-row">
                        <span class="val">{{ $consultTimeFormatted }}</span>
                        @if($consultTimeFormatted === '')
                            <span class="date-hint">AM / PM</span>
                        @endif
                    </div>
                </td>
            </tr>

            {{-- Row 6: Blood Pressure | Temperature --}}
            <tr>
                <td><span class="lbl">Blood Pressure</span></td>
                <td colspan="4" class="p-0">
                    <table class="inner-table">
                        <colgroup>
                            <col style="width: 30%;">
                            <col style="width: 38%;">
                            <col style="width: 32%;">
                        </colgroup>
                        <tr>
                            <td><span class="val">{{ $bp }}</span></td>
                            <td><span class="lbl">Temperature</span></td>
                            <td><span class="val">{{ $temperature !== '' ? $temperature . ' °C' : '' }}</span></td>
                        </tr>
                    </table>
                </td>
            </tr>

            {{-- Row 7: Height (cm) | Weight (kg) --}}
            <tr>
                <td><span class="lbl">Height (cm)</span></td>
                <td colspan="4" class="p-0">
                    <table class="inner-table">
                        <colgroup>
                            <col style="width: 30%;">
                            <col style="width: 38%;">
                            <col style="width: 32%;">
                        </colgroup>
                        <tr>
                            <td><span class="val">{{ $height }}</span></td>
                            <td><span class="lbl">Weight (kg)</span></td>
                            <td><span class="val">{{ $weight }}</span></td>
                        </tr>
                    </table>
                </td>
            </tr>

            {{-- Row 8: Name of Attending Provider | Referred by --}}
            <tr>
                <td><span class="lbl">Name of Attending<br>Provider</span></td>
                <td colspan="4"><span class="val">{{ $attendingProvider }}</span></td>
                <td><span class="lbl">Referred by</span></td>
                <td><span class="val">{{ $referredBy }}</span></td>
            </tr>

            {{-- Rows 9-11: Nature of Visit | Chief Complaints --}}
            <tr>
                <td rowspan="3"><span class="lbl">Nature of Visit</span></td>
                <td class="chk-cell">{{ $markX($isNewConsult) }}</td>
                <td colspan="3" class="opt-cell">New Consultation/Case</td>
                <td rowspan="10"><span class="lbl">Chief<br>Complaints:</span></td>
                <td rowspan="10" class="val-top"><span class="val">{{ $chiefComplaints }}</span></td>
            </tr>
            <tr>
                <td class="chk-cell">{{ $markX($isNewAdmission) }}</td>
                <td colspan="3" class="opt-cell">New Admission</td>
            </tr>
            <tr>
                <td class="chk-cell">{{ $markX($isFollowUp) }}</td>
                <td colspan="3" class="opt-cell">Follow-up visit</td>
            </tr>

            {{-- Rows 12-18: Type of Consultation / Purpose of visit --}}
            <tr>
                <td rowspan="7">
                    <span class="lbl">Type of<br>Consultation /<br>Purpose of visit</span>
                </td>
                <td class="chk-cell">{{ $markX($hasConsultType('general')) }}</td>
                <td class="opt-cell">General</td>
                <td class="chk-cell">{{ $markX($hasConsultType('family_planning')) }}</td>
                <td class="opt-cell">Family Planning</td>
            </tr>
            <tr>
                <td class="chk-cell">{{ $markX($hasConsultType('prenatal')) }}</td>
                <td class="opt-cell">Prenatal</td>
                <td class="chk-cell">{{ $markX($hasConsultType('postpartum')) }}</td>
                <td class="opt-cell">Postpartum</td>
            </tr>
            <tr>
                <td class="chk-cell">{{ $markX($hasConsultType('dental_care')) }}</td>
                <td class="opt-cell">Dental Care</td>
                <td class="chk-cell">{{ $markX($hasConsultType('tuberculosis')) }}</td>
                <td class="opt-cell">Tuberculosis</td>
            </tr>
            <tr>
                <td class="chk-cell">{{ $markX($hasConsultType('child_care')) }}</td>
                <td class="opt-cell">Child Care</td>
                <td class="chk-cell">{{ $markX($hasConsultType('child_immunization')) }}</td>
                <td class="opt-cell">Child Immunization</td>
            </tr>
            <tr>
                <td class="chk-cell">{{ $markX($hasConsultType('child_nutrition')) }}</td>
                <td class="opt-cell">Child Nutrition</td>
                <td class="chk-cell">{{ $markX($hasConsultType('sick_children')) }}</td>
                <td class="opt-cell">Sick Children</td>
            </tr>
            <tr>
                <td class="chk-cell">{{ $markX($hasConsultType('injury')) }}</td>
                <td class="opt-cell">Injury</td>
                <td class="chk-cell">{{ $markX($hasConsultType('firecracker_injury')) }}</td>
                <td class="opt-cell">Firecracker Injury</td>
            </tr>
            <tr>
                <td class="chk-cell">{{ $markX($hasConsultType('adult_immunization')) }}</td>
                <td colspan="3" class="opt-cell">Adult Immunization</td>
            </tr>
        </table>
        </div>

        {{-- SECTION III: CLINICAL INFORMATION --}}
        <div class="section-title">III. CLINICAL INFORMATION</div>
        <div class="clinical-wrap">
            <table class="form-table clinical-table">
                <colgroup>
                    <col style="width: 17%;">
                    <col style="width: 55%;">
                    <col style="width: 28%;">
                </colgroup>

                {{-- Diagnosis --}}
                <tbody class="keep-together">
                    <tr style="height: 74px;">
                        <td><span class="lbl">Diagnosis:</span></td>
                        <td colspan="2" class="val-top">
                            <span class="val">{{ $diagnosisText }}</span>
                        </td>
                    </tr>
                </tbody>

                {{-- Medication / Treatment & Name of Health Care Provider --}}
                <tbody class="keep-together">
                    <tr style="height: 22px;">
                        <td rowspan="2"><span class="lbl">Medication /<br>Treatment:</span></td>
                        <td rowspan="2" class="val-top" style="height: 104px;">
                            <span class="val">{{ $medicationText }}</span>
                        </td>
                        <td class="sub-hdr-cell">Name of Health Care Provider:</td>
                    </tr>
                    <tr style="height: 82px;">
                        <td style="text-align: center; vertical-align: middle;">
                            <span class="val">{{ $healthCareProvider }}</span>
                        </td>
                    </tr>
                </tbody>

                {{-- Laboratory Findings / Impression & Performed Laboratory Test --}}
                <tbody class="keep-together">
                    <tr style="height: 22px;">
                        <td rowspan="2"><span class="lbl">Laboratory<br>Findings /<br>Impression:</span></td>
                        <td rowspan="2" class="val-top" style="height: 74px;">
                            <span class="val">{{ $labFindings }}</span>
                        </td>
                        <td class="sub-hdr-cell">Performed Laboratory Test:</td>
                    </tr>
                    <tr style="height: 52px;">
                        <td class="val-top">
                            <span class="val">{{ $performedLabTest }}</span>
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>

        <div class="footer-line">Clinic Information System | FORM 2 | Page 1</div>

    </div>

</body>
</html>
