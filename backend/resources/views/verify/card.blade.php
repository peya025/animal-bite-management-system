<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="referrer" content="no-referrer">
    <meta name="robots" content="noindex, nofollow">
    <title>{{ $valid ? 'Verified Official ABTC Record' : 'Invalid Verification Code' }}</title>
    <style>
        * { box-sizing: border-box; }
        body {
            margin: 0;
            padding: 16px;
            background: #f3f6f5;
            color: #111827;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
            line-height: 1.45;
        }
        .wrap {
            max-width: 540px;
            margin: 0 auto;
        }
        .card {
            background: #ffffff;
            border-radius: 16px;
            border: 1px solid #dce5e2;
            overflow: hidden;
            box-shadow: 0 8px 24px rgba(15, 23, 42, 0.08);
        }
        .header {
            background: #065f46;
            color: #ffffff;
            padding: 18px 20px;
        }
        .header.transferred {
            background: #92400e;
        }
        .header.invalid {
            background: #991b1b;
        }
        .badge-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            flex-wrap: wrap;
            margin-bottom: 8px;
        }
        .verified-pill {
            display: inline-block;
            font-size: 11px;
            font-weight: 800;
            letter-spacing: 0.05em;
            text-transform: uppercase;
            padding: 4px 10px;
            border-radius: 999px;
            background: rgba(255, 255, 255, 0.18);
            color: #ffffff;
        }
        .status-pill {
            display: inline-block;
            font-size: 11px;
            font-weight: 800;
            letter-spacing: 0.05em;
            text-transform: uppercase;
            padding: 4px 10px;
            border-radius: 6px;
            background: #10b981;
            color: #ffffff;
        }
        .status-pill.transferred { background: #d97706; }
        .status-pill.pending { background: #f59e0b; }
        .clinic-name {
            margin: 0;
            font-size: 16px;
            font-weight: 800;
            letter-spacing: 0.02em;
            text-transform: uppercase;
        }
        .clinic-meta {
            margin: 4px 0 0;
            font-size: 12px;
            color: rgba(255, 255, 255, 0.88);
        }
        .body {
            padding: 18px 20px 20px;
        }
        .referral-box {
            background: #fffbeb;
            border: 1px solid #fcd34d;
            border-radius: 12px;
            padding: 12px 14px;
            margin-bottom: 16px;
        }
        .referral-box .kicker {
            font-size: 10px;
            font-weight: 800;
            letter-spacing: 0.06em;
            text-transform: uppercase;
            color: #92400e;
        }
        .referral-box .facility {
            font-size: 15px;
            font-weight: 800;
            color: #78350f;
            margin: 2px 0 4px;
        }
        .referral-box .sub {
            font-size: 12px;
            color: #92400e;
        }
        .section-title {
            font-size: 11px;
            font-weight: 800;
            letter-spacing: 0.06em;
            text-transform: uppercase;
            color: #6b7280;
            margin: 0 0 10px;
        }
        .grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 10px 14px;
            margin-bottom: 16px;
        }
        .field-label {
            font-size: 10px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            color: #6b7280;
        }
        .field-value {
            font-size: 13px;
            font-weight: 700;
            color: #111827;
            margin-top: 2px;
        }
        .table-wrap {
            border: 1px solid #e5e7eb;
            border-radius: 10px;
            overflow: hidden;
            margin-bottom: 16px;
        }
        table {
            width: 100%;
            border-collapse: collapse;
            font-size: 12px;
        }
        th {
            background: #f9fafb;
            text-align: left;
            padding: 8px 10px;
            font-size: 10px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            color: #4b5563;
            border-bottom: 1px solid #e5e7eb;
        }
        td {
            padding: 8px 10px;
            border-bottom: 1px solid #f3f4f6;
            color: #1f2937;
            vertical-align: top;
        }
        tr:last-child td { border-bottom: 0; }
        .dose-status {
            display: inline-block;
            font-size: 10px;
            font-weight: 800;
            padding: 2px 7px;
            border-radius: 999px;
            text-transform: uppercase;
        }
        .dose-completed { background: #d1fae5; color: #065f46; }
        .dose-transferred { background: #fef3c7; color: #92400e; }
        .dose-scheduled, .dose-pending { background: #eff6ff; color: #1d4ed8; }
        .dose-missed { background: #fee2e2; color: #b91c1c; }
        .episode-block {
            border: 1px solid #dce5e2;
            border-radius: 12px;
            padding: 14px;
            margin-bottom: 16px;
            background: #fcfdfd;
        }
        .episode-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            flex-wrap: wrap;
            padding-bottom: 10px;
            margin-bottom: 12px;
            border-bottom: 1px solid #e5e7eb;
        }
        .episode-title {
            font-size: 13px;
            font-weight: 800;
            color: #065f46;
        }
        .episode-title.booster {
            color: #0369a1;
        }
        .privacy-note {
            background: #f9fafb;
            border: 1px solid #e5e7eb;
            border-radius: 10px;
            padding: 10px 12px;
            font-size: 11.5px;
            color: #4b5563;
        }
        .footer {
            margin-top: 12px;
            text-align: center;
            font-size: 11px;
            color: #6b7280;
        }
        .clinic-link {
            color: #ffffff;
            text-decoration: underline;
            text-underline-offset: 2px;
            font-weight: 600;
        }
        @media print {
            body { background: #ffffff; padding: 0; }
            .card { box-shadow: none; border: 1.5px solid #111827; }
            .header { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            .referral-box, .dose-status, .status-pill {
                -webkit-print-color-adjust: exact;
                print-color-adjust: exact;
            }
        }
    </style>
</head>
<body>
<main class="wrap">
    @if(!$valid)
        <section class="card" role="alert">
            <div class="header invalid">
                <div class="badge-row">
                    <span class="verified-pill">Verification Failed</span>
                </div>
                <h1 class="clinic-name">Invalid or Revoked Verification Code</h1>
                <p class="clinic-meta">Checked {{ $verified_at }}</p>
            </div>
            <div class="body">
                <p style="margin:0 0 12px;font-size:13.5px;color:#374151;">
                    This QR code does not match an active official Animal Bite Treatment Center (ABTC) vaccination or referral record.
                </p>
                <div class="privacy-note">
                    Please ask the patient to refresh their Digital Vaccination Card in the official mobile app or contact the issuing ABTC directly for confirmation.
                </div>
            </div>
        </section>
    @else
        @php
            $isTransferred = $status === 'TRANSFERRED';
            $isPending = $status === 'PENDING';
        @endphp
        <section class="card">
            <div class="header {{ $isTransferred ? 'transferred' : '' }}">
                <div class="badge-row">
                    <span class="verified-pill">✓ Verified Official ABTC Record</span>
                    <span class="status-pill {{ $isTransferred ? 'transferred' : ($isPending ? 'pending' : '') }}">
                        {{ $status }}
                    </span>
                </div>
                <h1 class="clinic-name">{{ $clinic['name'] }}</h1>
                @php
                    $rawContact = (string) ($clinic['contact_number'] ?? '');
                    $telDigits = preg_replace('/[^0-9+]/', '', $rawContact);
                @endphp
                <p class="clinic-meta">
                    DOH Acc: {{ $clinic['doh_accreditation_no'] }} · PhilHealth: {{ $clinic['philhealth_accreditation_no'] }}
                    @if($rawContact !== '' && $rawContact !== '—')
                        <br>Clinic Contact:
                        @if($telDigits !== '')
                            <a class="clinic-link" href="tel:{{ $telDigits }}">{{ $rawContact }}</a>
                        @else
                            {{ $rawContact }}
                        @endif
                    @endif
                </p>
            </div>

            <div class="body">
                @php
                    $episodeList = !empty($episodes) ? $episodes : [[
                        'episode_label' => 'Episode 1 · Primary PEP',
                        'plan_type' => 'full_pep',
                        'status' => $status,
                        'card' => $card,
                        'progress' => $progress,
                        'doses' => $doses,
                        'referral' => $referral,
                    ]];
                    $isMultiEpisode = count($episodeList) > 1;
                @endphp

                <h2 class="section-title">Patient Verification</h2>
                <div class="grid">
                    <div>
                        <div class="field-label">Patient (Masked)</div>
                        <div class="field-value">{{ $patient['masked_name'] }}</div>
                    </div>
                    <div>
                        <div class="field-label">Patient No.</div>
                        <div class="field-value">{{ $patient['patient_number'] }}</div>
                    </div>
                    <div>
                        <div class="field-label">Age / Gender</div>
                        <div class="field-value">{{ is_numeric($patient['age']) ? $patient['age'] . ' yrs' : '—' }} · {{ $patient['gender'] }}</div>
                    </div>
                    @if(!$isMultiEpisode)
                        @php
                            $singleCard = $episodeList[0]['card'];
                            $expCatLabel = ($singleCard['exposure_category'] ?? '—') !== '—'
                                ? 'Category ' . $singleCard['exposure_category']
                                : '—';
                            $expDateLabel = ($singleCard['date_of_exposure'] ?? '—') !== '—'
                                ? ' (' . $singleCard['date_of_exposure'] . ')'
                                : '';
                        @endphp
                        <div>
                            <div class="field-label">Case No. · Exposure</div>
                            <div class="field-value">{{ $singleCard['registry_no'] ?? '—' }} · {{ $expCatLabel }}{{ $expDateLabel }}</div>
                        </div>
                    @else
                        <div>
                            <div class="field-label">Recorded Episodes</div>
                            <div class="field-value">{{ count($episodeList) }} Episodes</div>
                        </div>
                    @endif
                </div>

                @foreach($episodeList as $ep)
                    @php
                        $epStatus = strtoupper((string) ($ep['status'] ?? 'ACTIVE'));
                        $epIsTransferred = $epStatus === 'TRANSFERRED';
                        $epIsPending = $epStatus === 'PENDING';
                        $epIsBooster = in_array($ep['plan_type'] ?? '', ['two_dose_booster', 'single_booster'], true);
                        $epCard = $ep['card'] ?? [];
                        $epProgress = $ep['progress'] ?? [];
                        $epDoses = $ep['doses'] ?? [];
                        $epReferral = $ep['referral'] ?? null;
                        $epCatLabel = ($epCard['exposure_category'] ?? '—') !== '—'
                            ? 'Category ' . $epCard['exposure_category']
                            : '—';
                        $epDateLabel = ($epCard['date_of_exposure'] ?? '—') !== '—'
                            ? ' (' . $epCard['date_of_exposure'] . ')'
                            : '';
                    @endphp

                    <div class="{{ $isMultiEpisode ? 'episode-block' : '' }}">
                        @if($isMultiEpisode)
                            <div class="episode-header">
                                <span class="episode-title {{ $epIsBooster ? 'booster' : '' }}">
                                    {{ $ep['episode_label'] ?? 'Episode' }}
                                </span>
                                <span class="status-pill {{ $epIsTransferred ? 'transferred' : ($epIsPending ? 'pending' : '') }}">
                                    {{ $epStatus }}
                                </span>
                            </div>
                            <div class="grid" style="margin-bottom:12px;">
                                <div>
                                    <div class="field-label">Case / Registry No.</div>
                                    <div class="field-value">{{ $epCard['registry_no'] ?? '—' }}</div>
                                </div>
                                <div>
                                    <div class="field-label">Exposure Category</div>
                                    <div class="field-value">{{ $epCatLabel }}{{ $epDateLabel }}</div>
                                </div>
                            </div>
                        @endif

                        @if($epReferral)
                            <div class="referral-box">
                                <div class="kicker">Official External Referral / Transfer</div>
                                <div class="facility">{{ $epReferral['transferred_to_facility'] }}</div>
                                <div class="sub">
                                    Transfer Date: <strong>{{ $epReferral['transfer_date'] }}</strong>
                                    · Ref: <strong>{{ $epReferral['referral_reference'] }}</strong><br>
                                    Referring Physician: <strong>{{ $epReferral['referring_doctor'] }}</strong>
                                </div>
                            </div>
                        @endif

                        <h2 class="section-title">Rabies PEP Dose Record ({{ $epProgress['dose_label'] ?? '—' }})</h2>
                        <div class="table-wrap" style="{{ $isMultiEpisode ? 'margin-bottom:0;' : '' }}">
                            <table>
                                <thead>
                                <tr>
                                    <th>Dose</th>
                                    <th>Date</th>
                                    <th>Vaccine / Lot</th>
                                    <th>Status</th>
                                </tr>
                                </thead>
                                <tbody>
                                @forelse($epDoses as $dose)
                                    @php
                                        $doseClass = match ($dose['status']) {
                                            'COMPLETED' => 'dose-completed',
                                            'TRANSFERRED' => 'dose-transferred',
                                            'MISSED' => 'dose-missed',
                                            default => 'dose-scheduled',
                                        };
                                    @endphp
                                    <tr>
                                        <td><strong>{{ $dose['period'] }}</strong> ({{ $dose['route'] }})</td>
                                        <td>{{ $dose['date'] }}</td>
                                        <td>
                                            {{ $dose['vaccine_brand'] }}
                                            @if(!empty($dose['batch_no']) && $dose['batch_no'] !== '—')
                                                <div style="font-size:11px;color:#6b7280;">Lot: {{ $dose['batch_no'] }}</div>
                                            @endif
                                        </td>
                                        <td><span class="dose-status {{ $doseClass }}">{{ $dose['status'] }}</span></td>
                                    </tr>
                                @empty
                                    <tr>
                                        <td colspan="4" style="text-align:center;color:#6b7280;font-style:italic;">
                                            {{ ($ep['plan_type'] ?? '') === 'no_vaccine' ? 'No vaccine required for this episode.' : 'No vaccination doses recorded yet.' }}
                                        </td>
                                    </tr>
                                @endforelse
                                </tbody>
                            </table>
                        </div>
                    </div>
                @endforeach

                <div class="privacy-note">
                    <strong>Privacy Notice (RA 10173):</strong> Personal contact details, address, PhilHealth number, and clinical assessment notes are intentionally hidden on this public verification page. For complete clinical endorsement, view the Digital Referral Slip directly on the patient's authenticated mobile app or call the issuing clinic above.
                </div>
            </div>
        </section>
    @endif

    <p class="footer">Verified at {{ $verified_at }} · ABTC Electronic Verification</p>
</main>
</body>
</html>
