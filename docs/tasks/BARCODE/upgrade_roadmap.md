# Barcode Upgrade Roadmap (Planned Specs — Not Yet Implemented)

All upgrades build directly on the Phase 1 + Phase 2 baseline while preserving 100% manual fallback for unlabeled vials or offline environments.

---

## Phase 3A — Zero-Cost Speed & Usability Quick Wins

### Upgrade 1 — Native `BarcodeDetector` API First (ZXing Fallback)

**Goal**: Cut camera decode latency by 5–10× on Chrome, Edge, and Android while keeping `@zxing/browser` as a seamless fallback on Firefox and iOS Safari.

#### Technical Spec
- **New Helper**: `frontend/src/features/inventory/utils/barcodeDecoder.ts`
- **Detection Strategy**:
  1. Feature-detect `'BarcodeDetector' in window` and verify `BarcodeDetector.getSupportedFormats()` includes `ean_13`, `code_128`, `data_matrix`, `qr_code`.
  2. When supported: open `navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: ... } })` and run `detector.detect(videoEl)` inside a throttled `requestAnimationFrame` loop (~120–150 ms intervals). Zero `@zxing` bundle download required!
  3. When unsupported (Firefox, Safari, older browsers): fall back transparently to the existing lazy-imported `@zxing/browser` `BrowserMultiFormatReader`.
- **Where**: `frontend/src/features/inventory/components/BarcodeScannerDialog/BarcodeScannerDialog.tsx`.

#### Acceptance Criteria
- Chrome/Edge/Android decodes via native `BarcodeDetector` without loading ZXing chunks.
- Firefox/Safari continues working via `@zxing/browser` with identical UI and callback behavior.
- Camera stream tracks always stop cleanly on close/unmount.

---

### Upgrade 2 — Scanner UX Polish (Audio Beep, Photo Upload Fallback, Torch)

**Goal**: Make camera scanning reliable in real clinic rooms (dim fridge lighting, glossy vials, or fixed-focus laptop webcams).

#### Technical Spec
- **Where**: `frontend/src/features/inventory/components/BarcodeScannerDialog/BarcodeScannerDialog.tsx`.
- **Features**:
  1. **Web Audio Beep**: Synthesize a crisp 120 ms `880 Hz` confirmation tone via `AudioContext` on decode, paired with a mute toggle persisted in `localStorage` (`abtc_scanner_muted`). Zero audio files needed.
  2. **Scan from Photo Upload**: Add an **Upload Photo** button (`<input type="file" accept="image/*" capture="environment">`) that decodes static images via `BarcodeDetector.detect(imageBitmap)` (or ZXing `decodeFromImageUrl` fallback). Lets staff snap a sharp close-up if a laptop webcam can't focus.
  3. **Torch / Flashlight Toggle**: Check `track.getCapabilities?.().torch`; if supported, show a Torch toggle button inside the viewfinder calling `track.applyConstraints({ advanced: [{ torch: next }] })`.

#### Acceptance Criteria
- Successful scan plays an audible beep unless muted.
- Uploading a photo of a 1D or GS1 DataMatrix barcode triggers `onDetected(rawCode)` identically to live camera scanning.
- Torch control renders only on hardware that supports it.

---

### Upgrade 3 — Duplicate / Restock Detection on Scan

**Goal**: Stop staff from filling out "Add Stock" for an already-registered lot number, turning a duplicate scan into a 1-click restock.

#### Technical Spec
- **Where**:
  - `frontend/src/features/inventory/components/AddEditInventoryDialog/AddEditInventoryDialog.tsx`
  - `frontend/src/features/inventory/pages/VaccineInventoryPage.tsx` (pass optional `onRestockExistingBatch?: (batch: InventoryItem) => void`)
- **Behavior**:
  1. When `handleApplyBarcode` gets `lookup.batches` from `GET /api/inventory/barcode-lookup`, check for an exact `batch_number` match (when GS1 batch is present) or an active batch with the exact scanned code.
  2. Show an inline amber callout inside the Barcode Quick Fill bar:
     - *"Batch `VER-2027-A1` already exists (`20 vials` remaining, exp `2027-12-31`)."*
     - Primary action button: **Restock Existing Batch** → closes `AddEditInventoryDialog` and opens `AdjustStockDialog` for that batch (`transaction_type = 'received'`).
  3. Staff can ignore the notice if only the shared product GTIN matched and they are entering a different batch number.

#### Acceptance Criteria
- Scanning an existing GS1 batch immediately surfaces the restock banner before clicking Save.
- Clicking **Restock Existing Batch** opens `AdjustStockDialog` targeting that exact batch.

---

## Phase 3B — Zero-Cost Phone Companion Scanner & Quick-Scan Workflow

### Upgrade 4 — Phone Companion Scanner (via Existing Laravel Echo / WebSockets)

**Goal**: Let staff use their own smartphone's sharp autofocus rear camera + flashlight as a wireless barcode scanner for the desktop web app — **₱0 hardware cost** and **no full mobile app redesign**.

#### User Flow
1. On desktop (`AddEditInventoryDialog`, `VaccineTypeDialog`, or `VaccineInventoryPage`), staff click **Scan with Phone**.
2. Desktop calls `POST /api/inventory/scan-sessions` → receives `{ session_token, expires_at, pair_url }` and displays a pairing QR code + 6-character manual fallback code (valid for 15 minutes).
3. Staff scan the QR with their phone browser → opens a minimal, single-screen mobile camera view: `/scan-bridge/:token` (just a full-screen viewfinder, torch toggle, beep, and last-scanned confirmation).
4. Every barcode scanned on the phone posts to `POST /api/inventory/scan-sessions/{token}/emit` with `{ code }`.
5. Backend validates the session token (exists, not expired, rate-limited) and broadcasts `InventoryBarcodeScanned` over the existing private Echo channel `clinic.{clinicId}.user.{userId}.scanner` (and caches the last scan for 30 s as an HTTP polling fallback if WebSockets are temporarily disconnected).
6. Desktop receives the event in < 300 ms and passes `code` straight into `handleApplyBarcode(code)` / search filter!

#### Backend Architecture
- **Storage**: Laravel `Cache` (Redis / database cache — no migration required):
  - Key: `scan_session:{sha256(token)}` → `{ clinic_id, user_id, created_at, expires_at, last_scan: { id, code, scanned_at } | null }`, TTL = 15 minutes.
- **Routes** (`backend/routes/api.php`):
  - Authenticated (`role:admin,treatment,developer`):
    - `POST /api/inventory/scan-sessions` — creates a new 15-minute pairing session for `$request->user()`, returns `{ token, pair_url, expires_at }`.
    - `DELETE /api/inventory/scan-sessions/{token}` — revokes session immediately when desktop modal closes.
    - `GET /api/inventory/scan-sessions/{token}/poll` — lightweight fallback polling endpoint if Echo status !== `'connected'`.
  - Token-authorized (no full staff login needed on phone, strictly scoped to emitting a barcode string only — **cannot read any patient or inventory data**!):
    - `GET /api/scan-sessions/{token}/status` — returns `{ active: true, clinic_name, expires_at }` (no PII/stock exposed).
    - `POST /api/scan-sessions/{token}/emit` — throttled (`throttle:30,1`), accepts `{ code: 'required|string|max:256' }`, dispatches `InventoryBarcodeScanned` event to `PrivateChannel("clinic.{$clinicId}.user.{$userId}.scanner")`.
- **Broadcast Channel** (`backend/routes/channels.php`):
  ```php
  Broadcast::channel('clinic.{clinicId}.user.{userId}.scanner', function ($user, int $clinicId, int $userId) {
      return $user instanceof User
          && (int) $user->clinic_id === (int) $clinicId
          && (int) $user->id === (int) $userId
          && in_array($user->role, ['admin', 'treatment', 'developer'], true);
  }, ['guards' => ['sanctum']]);
  ```
- **Security Controls**:
  - 32-byte cryptographically random token (`bin2hex(random_bytes(32))`), hashed before cache lookup.
  - Strict 15-minute TTL + immediate revocation when the desktop closes the pairing modal.
  - Phone endpoint is **write-only** (can only push a barcode string to the initiating user's active session; never returns clinic inventory, patient records, or staff tokens).
  - Rate-limited to prevent spam.
  - Requires HTTPS in production for phone camera access.

#### Frontend Architecture
- **Desktop**: Add a **"Use Phone"** tab/toggle inside `BarcodeScannerDialog.tsx` that requests a session, renders the pairing QR SVG, subscribes via `useEcho()` to `clinic.{clinicId}.user.{userId}.scanner` (with 2-second polling fallback when Echo is disconnected), and invokes `onDetected(code)`.
- **Phone Page**: `frontend/src/features/inventory/pages/PhoneScanBridgePage.tsx` mounted at `/scan-bridge/:token` (public route outside main sidebar shell, mobile-first full-screen viewfinder using Upgrade 1's `BarcodeDetector` + ZXing fallback + beep + torch + "Keep scanning" mode).

#### Acceptance Criteria
- Scanning a QR on a phone pairs within 2 seconds without logging into the phone.
- Scanning a vaccine carton on the phone populates the open desktop form in < 1 second.
- Closing desktop pairing invalidates the session token immediately; phone shows `"Session ended"`.
- Works even if WebSockets drop via graceful polling fallback.

---

### Upgrade 5 — "Quick Scan → Act" Mode on Vaccine Inventory

**Goal**: Turn routine stock checks, restocks, and vial opening from 5 clicks into 1 scan.

#### Technical Spec
- **Where**: `frontend/src/features/inventory/pages/VaccineInventoryPage.tsx` + new `QuickScanActionDialog.tsx`.
- **Behavior**:
  1. Add a **Quick Scan** button in the Inventory page header.
  2. Scanning (webcam, phone companion, or USB scanner) calls `GET /api/inventory/barcode-lookup` and displays an instant action card:
     - **Open Vial matched (`vial`)**: Shows remaining portions, discard-by countdown, and quick buttons (**View Vial**, **Mark Expired / Dispose**).
     - **Batch(es) matched (`batches`)**: Shows stock count, FIFO priority, expiry, and quick buttons (**Restock / Adjust**, **Open Vial**, **View History**, **Edit Batch**).
     - **Preset matched only (`preset`)**: Shows vaccine specs + 1-click **Add New Stock Batch** pre-filled with that vaccine and any GS1 batch/expiry.
     - **Unregistered**: Offers **Add Stock Batch** or **Link to Vaccine Type**.

#### Acceptance Criteria
- One scan reaches Adjust Stock, Open Vial, or Add Stock directly without manual table filtering.

---

## Phase 4 — Clinical Safety & Supply-Chain Scale

### Upgrade 6 — Printable Open-Vial & Batch Labels (QR / Code 128)

**Goal**: Replace error-prone handwritten marker notes on opened multi-dose vials with crisp, scannable clinic stickers.

#### Technical Spec
- **Where**:
  - `frontend/src/features/inventory/components/NurseVaccineList/NurseVaccineList.tsx` (right after opening a multi-dose vial & on active open-vial cards)
  - `frontend/src/features/inventory/components/InventoryTable/InventoryTable.tsx` (row menu: **Print Batch Label**)
  - New component: `frontend/src/features/inventory/components/VialLabelPrintDialog/VialLabelPrintDialog.tsx`
- **Label Design** (50 mm × 30 mm thermal sticker OR A4 sheet layout via `@media print`):
  - **Open-Vial Sticker**: Vaccine Name, Batch #, **Opened Time**, bold **DISCARD BY** time, and scannable QR/Code 128 encoding `vial.vial_code` (already resolved by `/api/inventory/barcode-lookup`).
  - **Batch Sticker**: Vaccine Name, Batch #, Expiry Date, scannable Code 128 for `batch_number`.
- **Technical Notes**: Client-side SVG rendering (zero backend PDF overhead).

#### Acceptance Criteria
- Opening a multi-dose vial offers an immediate **Print Vial Sticker** action.
- Scanning a printed sticker resolves the exact `VaccineVial` record via `/api/inventory/barcode-lookup`.

---

### Upgrade 7 — Form 3 Scan-to-Verify Before Injection (BCMA Patient Safety)

**Goal**: Prevent wrong-vaccine, wrong-batch, or expired-vial administration before injecting a patient.

#### Technical Spec
- **Where**: `frontend/src/features/vaccinations/components/form3/DoseCard.tsx` and `VaccinationRecordForm.tsx`.
- **Behavior**:
  1. Add an optional **Verify Vial** scan button beside the FIFO batch preview on active dose cards.
  2. Nurse scans the physical vial/carton (or printed open-vial sticker):
     - **Green Verified**: Matches prescribed vaccine + active FIFO batch (or open `vial_code`) + not expired.
     - **Amber FIFO Warning**: Right vaccine, but non-FIFO batch → prompts nurse to review.
     - **Red Safety Block**: Wrong vaccine brand or expired batch/vial → unmistakable alert warning nurse NOT to administer.
  3. Optional non-blocking verification flag stored in treatment audit metadata.

#### Acceptance Criteria
- Wrong vaccine or expired vial triggers a clear red safety alert.
- Remains 100% optional so manual clinical workflow is never blocked.

---

### Upgrade 8 — Multiple Barcodes & Pack-Size GTIN Aliases per Vaccine Type

**Goal**: Support clinics receiving the same vaccine brand in different pack sizes (e.g. 1-vial box vs. 10-vial DOH box) with different manufacturer GTINs.

#### Technical Spec
- **Database**:
  - New table `vaccine_preset_barcodes`:
    - `id`, `clinic_id`, `vaccine_type_preset_id` (FK cascade), `barcode` (`VARCHAR(64)`), `pack_label` (`VARCHAR(100)`, nullable, e.g. `"10-vial DOH carton"`), `units_per_pack` (`UNSIGNED SMALLINT`, nullable, e.g. `10`), timestamps.
    - Unique index: `uniq_preset_barcode_clinic (clinic_id, barcode)`.
  - Keep `vaccine_type_presets.barcode` as primary barcode for full backward compatibility.
- **UI & Auto-Fill**:
  - In `VaccineTypeDialog.tsx`: allow adding secondary barcode chips (`+ Add pack barcode`) with optional `units_per_pack`.
  - In `AddEditInventoryDialog.tsx`: scanning a carton GTIN with `units_per_pack = 10` can auto-suggest or increment `Quantity` by `10 vials`.

#### Acceptance Criteria
- Multiple GTINs resolve cleanly to the same `VaccineTypePreset`.
- Clinic-level uniqueness prevents two different vaccine types from claiming the same GTIN.
- Scanning a pack barcode with `units_per_pack` pre-fills or suggests the matching vial count.

---

## Implementation Priority Matrix

| Order | Upgrade | Hardware Cost | Dev Effort | Clinical / UX Value |
|---|---|---|---|---|
| 1 | **Upgrade 1** — Native `BarcodeDetector` Engine | ₱0 | Low | 5–10× faster camera decoding, 0 KB JS decoder on Chrome/Edge/Android |
| 2 | **Upgrade 2** — Scanner Polish (Beep, Photo Upload, Torch) | ₱0 | Low | Fixes weak laptop webcams & dim storage lighting |
| 3 | **Upgrade 3** — Duplicate / Restock Detection | ₱0 | Low | Eliminates duplicate-batch save errors on deliveries |
| 4 | **Upgrade 4** — Phone Companion Scanner (Echo Bridge) | ₱0 | Medium | **Best zero-cost ergonomic win** — phone rear camera without mobile redesign |
| 5 | **Upgrade 5** — Quick Scan → Act Mode | ₱0 | Medium | 1-scan stock adjustments, vial opening & receiving |
| 6 | **Upgrade 6** — Printable Open-Vial & Batch Stickers | ₱0 (existing printer) | Medium | Replaces handwritten discard times on opened multi-dose vials |
| 7 | **Upgrade 7** — Form 3 Scan-to-Verify (BCMA) | ₱0 | Medium | High patient-safety impact before injection |
| 8 | **Upgrade 8** — Multi-Barcode / Pack-Size Aliases | ₱0 | Medium | Handles multi-pack DOH/LGU supply chains |
