<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>{{ $title }}</title>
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
            margin: 0;
            padding: 0;
            background: #ffffff;
            color: #000000;
            font-family: Arial, Helvetica, sans-serif;
        }
        .packet-toolbar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            padding: 10px 18px;
            background: #f8fafc;
            border-bottom: 1px solid #e2e8f0;
            font-size: 13px;
            color: #334155;
        }
        .packet-toolbar-btn {
            background: #047857;
            color: #ffffff;
            border: none;
            padding: 7px 16px;
            border-radius: 6px;
            font-size: 13px;
            font-weight: 700;
            cursor: pointer;
        }
        .packet-page {
            width: 100%;
            background: #ffffff;
        }
        .packet-page .no-print,
        .packet-page .no-print-bar {
            display: none !important;
        }
        @media screen {
            body {
                background: #e2e8f0;
            }
            .packet-page {
                max-width: 210mm;
                margin: 16px auto;
                padding: 10mm 12mm;
                box-shadow: 0 4px 18px rgba(15, 23, 42, 0.12);
            }
        }
        @media print {
            .packet-toolbar,
            .no-print,
            .no-print-bar {
                display: none !important;
            }
            html, body {
                width: 100%;
                height: auto !important;
                background: #ffffff !important;
            }
            .packet-page {
                width: 100% !important;
                max-width: 100% !important;
                margin: 0 !important;
                padding: 0 !important;
                box-shadow: none !important;
                break-after: page;
                page-break-after: always;
            }
            .packet-page:last-child {
                break-after: auto;
                page-break-after: auto;
            }
        }
        {!! $scopedStyles !!}
    </style>
</head>
<body>
    <div class="packet-toolbar no-print">
        <span>
            <strong>{{ $title }}</strong> · {{ $patientCount }} patient{{ $patientCount === 1 ? '' : 's' }} · {{ count($pages) }} form{{ count($pages) === 1 ? '' : 's' }}
        </span>
        <button type="button" class="packet-toolbar-btn" onclick="window.print()">Print All</button>
    </div>

    @foreach ($pages as $page)
        <section class="packet-page {{ $page['scopeClass'] }}">
            {!! $page['html'] !!}
        </section>
    @endforeach
</body>
</html>
