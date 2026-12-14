# Vaccine Barcode & Scanner Module (`docs/tasks/BARCODE`)

Master planning and technical specification hub for vaccine barcode scanning in the Animal Bite Management System.

> **Status**: Phase 1 + Phase 2 baseline is **implemented**. All upgrades documented below are **planned for future sprints** (not yet implemented).

---

## Documents in This Folder

| File | Purpose |
|---|---|
| **[upgrade_roadmap.md](./upgrade_roadmap.md)** | Full technical specs, API/channel contracts, security rules, affected files, and acceptance criteria for all **8 planned upgrades** (including **Native `BarcodeDetector`** and the **Zero-Cost Phone Companion Scanner**). |
| **[efficiency_and_alternatives.md](./efficiency_and_alternatives.md)** | Performance & workflow comparison (₱0 zero-cost architecture vs. USB handheld scanners, decoding speed, and clinic ergonomics). |

---

## Current Baseline (Already Implemented)

| Layer | Implemented Files | What Works Today |
|---|---|---|
| **Database** | `backend/database/migrations/2026_12_14_223500_add_barcode_to_vaccine_presets_and_inventory.php` | Nullable `barcode` on `vaccine_type_presets` (unique per `clinic_id`) and `vaccine_inventory` (indexed per `clinic_id`). |
| **Backend API** | `VaccineTypePreset`, `VaccineInventory`, `StorePresetRequest`, `UpdatePresetRequest`, `StoreInventoryRequest`, `UpdateInventoryRequest`, `VaccineInventoryService`, `VaccineInventoryController::barcodeLookup` | Saves/validates barcodes; `GET /api/inventory/barcode-lookup` matches clinic presets (with EAN-13 ↔ GTIN-14 normalization), inventory batches, and `vaccine_vials.vial_code`. |
| **Backend Tests** | `backend/tests/Feature/Inventory/InventoryBarcodeTest.php` | 3 feature tests (16 assertions): preset & batch barcode saving, duplicate clinic barcode rejection, EAN-13 ↔ GTIN-14 matching, and clinic scoping. |
| **GS1 & 1D Parser** | `frontend/src/features/inventory/utils/barcodeParser.ts` | Parses 1D barcodes (EAN-13, UPC, Code 128) and 2D **GS1 DataMatrix** (`(01)` GTIN, `(17)` Expiry, `(10)` Batch/Lot, `(21)` Serial). |
| **Camera Modal** | `frontend/src/features/inventory/components/BarcodeScannerDialog/BarcodeScannerDialog.tsx` | Lazy-loaded `@zxing/browser` + `@zxing/library` webcam/camera modal with camera selector and manual/USB fallback. |
| **UI Integration** | `VaccineTypeDialog.tsx`, `VaccineTypesCatalog.tsx`, `AddEditInventoryDialog.tsx`, `InventoryTable.tsx`, `VaccineInventoryPage.tsx` | Optional product barcode on Vaccine Setup, GS1 quick auto-fill on Add/Edit Stock, and barcode-aware search + scan button in both catalogs. |

---

## Recommended Zero-Cost Upgrade Path (₱0 Hardware / ₱0 Software)

1. **Fastest Wins First (Phase 3A)**:
   - **Native `BarcodeDetector` Engine** (hardware-accelerated scanning on Chrome/Edge/Android with ZXing fallback)
   - **Scanner Polish** (audible beep, "Scan from Photo" upload fallback, camera torch toggle)
   - **Duplicate / Restock Detection** on scan in `AddEditInventoryDialog`
2. **Zero-Cost Mobile Scanning Without Redesigning the App (Phase 3B)**:
   - **Phone Companion Scanner** using existing `Laravel Echo` + short-lived pairing QR (staff use their own phone's autofocus rear camera to beam scans straight into the open desktop modal)
   - **Quick Scan → Act** mode on `VaccineInventoryPage`
3. **Clinical Safety & Supply Chain Scale (Phase 4)**:
   - **Printable Open-Vial & Batch Labels** (QR / Code 128 stickers with bold discard-by times)
   - **Form 3 Scan-to-Verify (BCMA)** safety check before injection
   - **Multiple Barcodes / Pack-Size GTIN Aliases** per Vaccine Type
