# Mobile QR Code Verification Portal & Digital Vaccination Card Enhancements

## 1. Current State Summary

The mobile app's **Digital Vaccination Card** and QR payload generation are implemented, while the **verification portal** and **clinic-side scanning/export** workflows are still incomplete.

### What Already Exists
- **Patient `card_token`**: Stored on `patients.card_token` (`uuid`, unique, hidden from default JSON serialization) — [Patient.php](../../backend/app/Models/Patient.php) and [2026_06_17_160000_create_patients_table.php](../../backend/database/migrations/2026_06_17_160000_create_patients_table.php).
- **Card API & QR Payload**:
  - `GET /api/mobile/patients/{patient}/vaccination-card` via [`MobileVaccinationCardController::show()`](../../backend/app/Http/Controllers/Mobile/MobileVaccinationCardController.php).
  - Enforces verified account-to-patient linkage (returns `404` if still `pending`; auto-verifies via [`MobileVaccinationCardService::attemptAutoVerify()`](../../backend/app/Services/MobileVaccinationCardService.php) when an administered/completed treatment record exists).
  - [`MobileVaccinationCardService::buildCard()`](../../backend/app/Services/MobileVaccinationCardService.php) generates:
    ```php
    $qrPayload = url("/verify/card/{$patientObj->card_token}");
    ```
- **Mobile UI**:
  - Center floating QR button (`PatientActionButton`) in [menu_view.dart](../../mobile/lib/views/menu_view.dart) and [history_view.dart](../../mobile/lib/views/history_view.dart), plus QR button on [profile_card.dart](../../mobile/lib/widgets/settings/profile_card.dart).
  - Card deck (front, flippable back dose ledger, swipable history card, family profile switcher) and `Enlarge QR` dialog (`showEnlargedQrDialog`) in [digital_vaccination_card.dart](../../mobile/lib/widgets/vaccination/digital_vaccination_card.dart).

### Gaps Identified
1. **Missing Verification Portal (`/verify/card/{card_token}`)**: No route or controller exists in [web.php](../../backend/routes/web.php), [api.php](../../backend/routes/api.php), or [App.tsx](../../frontend/src/App.tsx) to resolve `card_token` when a QR code is scanned.
2. **Missing Clinic-Side QR Scanner / Lookup**: No web scanner or `card_token` lookup exists for reception/triage/nurse workstations (outlined in [DIGITAL_VACCINATION_CARD_SPECS.md](../../docs/DIGITAL_VACCINATION_CARD_SPECS.md)).
3. **Share / Export Button Stub**: `_shareCard()` in [digital_vaccination_card.dart](../../mobile/lib/widgets/vaccination/digital_vaccination_card.dart) currently only shows a toast (`"Vaccination certificate link copied to clipboard."`) without copying `qr_payload` or exporting a shareable summary/PDF.

---

## 2. Planned Additional Features

### Feature A: Public QR Verification Portal (`/verify/card/{card_token}`)
**Purpose**: Allow anyone (clinic staff, schools, employers, or external facilities) scanning the patient's QR code to confirm that the card belongs to a real, verified clinic patient and view authentic vaccination status without exposing sensitive PII unnecessarily.

- **Backend**:
  - Add a public, rate-limited verification endpoint (e.g., `GET /api/public/verify/card/{cardToken}` in [api.php](../../backend/routes/api.php) and/or a public web/SPA route `/verify/card/{card_token}`).
  - Look up `Patient` by `card_token`; return `404` / invalid badge for unknown tokens.
  - Reuse [`MobileVaccinationCardService::buildCard()`](../../backend/app/Services/MobileVaccinationCardService.php) (with a **public-safe projection** that omits sensitive fields such as full street address, PhilHealth PIN, or DOB—showing verified status, masked/display name or patient number, clinic name & accreditation numbers, exposure/protocol status, and dose completion dates).
  - Add audit/verification check logging if required.
- **Frontend (`frontend/src/App.tsx`)**:
  - Add a public `<Route path="/verify/card/:cardToken" ... />` rendering a clean verification badge page:
    - **Verified Patient Card** badge (`ACTIVE` / `COMPLETED`), clinic & DOH/PhilHealth accreditation info, patient number, dose timeline (Day 0, 3, 7, 28, Boosters).
    - **Invalid / Unverified Token** error state when the token is not found or tampered with.

### Feature B: Authenticated Clinic QR Check-In & Form 3 Lookup
**Purpose**: Let clinic reception, triage, and treatment nurses scan a patient's mobile QR code to open their chart immediately instead of searching manually.

- **Backend**:
  - Add staff-authenticated lookup endpoint (e.g., `GET /api/patients/lookup-by-card/{cardToken}` scoped to the staff user's `clinic_id`).
  - Return the patient summary, active queue status, next due dose, and link to Tagoloan Treatment Card (Form 3).
- **Frontend**:
  - Add a **Scan QR / Token Lookup** modal or input (supports USB 2D barcode scanners acting as keyboard input as well as device camera scanning) in the Queue / Nurse / Triage patient workflows.
  - One-click actions from scan result: **Check In to Queue**, **Open Patient Detail / Form 3**, or **Verify Account Linkage**.

### Feature C: Mobile Card Share, Clipboard Copy & Offline Cache
**Purpose**: Make the `Export / Share Certificate` button functional and keep the card readable in clinic waiting areas with weak signal.

- **Clipboard & Share**:
  - Update `_shareCard()` in [digital_vaccination_card.dart](../../mobile/lib/widgets/vaccination/digital_vaccination_card.dart) to copy the real `qr_payload` URL (`Clipboard.setData`) and/or open the native share sheet with formatted vaccination details.
- **Offline Caching**:
  - Persist the last verified `vaccinationCard` JSON payload locally per `patient_id` (e.g., via `shared_preferences` / `flutter_secure_storage`) as specified in [DIGITAL_VACCINATION_CARD_SPECS.md](../../docs/DIGITAL_VACCINATION_CARD_SPECS.md), refreshing whenever online.

---

## 3. Acceptance Checklist
- [ ] Scanning a patient's QR code opens `/verify/card/{card_token}` and displays a verified, clinic-backed status page (or invalid notice for fake tokens).
- [ ] Public verification response hides sensitive PII (no raw address, contact number, or PhilHealth PIN exposed publicly).
- [ ] Clinic staff can scan/paste a `card_token` or QR URL to jump directly to the patient's chart / check-in.
- [ ] Mobile `Export / Share Certificate` copies the actual `qr_payload` verification URL (and/or shares formatted summary).
- [ ] Feature tests cover valid token verification, invalid token `404`, clinic-scoped staff lookup, and PII redaction.
