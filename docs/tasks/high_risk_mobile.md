# High-Risk Mobile Referral Audit & Remediation Plan

**Date:** 2026-12-05  
**Scope:** Online patient external referral sync, in-app/FCM notifications, Mobile Care History, and Digital Vaccination Card / Digital Referral Slip.

This tracker documents all audit findings ordered by risk level and tracks step-by-step remediation with regression tests for every fix.

---

## 🔴 Phase 1 — High-Risk Findings (Security & Clinical Data Integrity) — ✅ COMPLETED

### [x] HR-1: PHI Leak to Unverified `pending` Linked Accounts on Referral Notifications
- **File:** `backend/app/Services/Clinical/PatientReferralSyncService.php` (`handleExternalReferral`, `autoVerifyEligiblePendingAccount`)
- **Risk:** After `autoVerifyEligiblePendingAccount()` verifies the legitimate booking owner, the notification loop iterated over *all* active `$patient->accounts` — including unowned/unverified `pending` lookalike accounts — and wrote an in-app `Notification` containing PHI (`patientName`, destination `facility`, clinical `reason`, `case_number`). Additionally, walk-in patients with no `$ownerAccountId` could have auto-verified a single unowned pending link.
- **Fix Applied:**
  - Strictly filtered referral notification & FCM recipients to `$acc->pivot?->status === 'verified'`.
  - Required explicit episode ownership (`BiteIncidentIntake.patient_account_id` or `Appointment.booked_by_account_id`) before auto-verifying a pending link (walk-in referrals with no online owner no longer auto-verify pending links).
- **Verification:** `OnlinePatientReferralSyncTest::test_hr1_unverified_lookalike_pending_account_is_not_verified_or_notified_on_referral` — **PASSED**.

### [x] HR-2: Unverified `pending` Accounts Can Read Clinical Referral Slips via Mobile History
- **File:** `backend/app/Services/Mobile/MobileHistoryService.php` (`getHistory`, `resolveActiveCase`)
- **Risk:** `MobileHistoryService` fetched all `$user->patients()` (both `verified` and `pending`), exposing full `referral_slip` data (`diagnosis`, vitals, `actions_taken`, facility) and `active_case.referral_slip` to unverified `pending` accounts.
- **Fix Applied:**
  - Computed `$verifiedPatientIds` (`pivot.status === 'verified'`) and restricted `vaccinations`, `referredIncidents`, `formatReferrals()`, and `resolveActiveCase()` clinical episodes strictly to `$verifiedPatientIds`.
  - Restricted appointments for unverified linkages strictly to `booked_by_account_id = $user->id`.
- **Verification:** `OnlinePatientReferralSyncTest::test_hr2_unverified_pending_account_cannot_see_referral_slip_or_clinical_history` — **PASSED**.

### [x] HR-3: Cross-Episode Dose Mismatch on Digital Card for Re-Exposure Referrals
- **File:** `backend/app/Services/MobileVaccinationCardService.php` (`buildCard`)
- **Risk:** If a patient completed Episode #1 (Day 0, 3, 7) previously and later presented for Episode #2 and was referred out prior to vaccination, `$treatmentCard`, `$treatmentRecords`, and `$appointments` were not scoped to `$incident->bite_id`, causing the PEP card front to show Episode #1's doses/category/animal while the Digital Referral Slip showed Episode #2's 0 doses.
- **Fix Applied:**
  - Resolved the latest non-voided `$incident` first, then scoped `$treatmentCard`, `$treatmentRecords` (excluding `voided_at`), and `$appointments` strictly to `$incident->bite_id` whenever `$isTransferredOut` is true.
- **Verification:** `OnlinePatientReferralSyncTest::test_hr3_reexposure_referral_scopes_digital_card_doses_and_metadata_to_referred_episode` — **PASSED**.

### [x] HR-4: `attemptAutoVerify()` Self-Verification Bypass for Unowned `pending` Accounts
- **File:** `backend/app/Services/MobileVaccinationCardService.php` (`attemptAutoVerify`)
- **Risk:** Calling `GET /api/mobile/patients/{patient}/vaccination-card` triggered `attemptAutoVerify()`, which upgraded *any* `pending` pivot to `verified` whenever the patient had any completed `TreatmentRecord` (including a Form 2 referral consultation) without checking whether that account owned an intake or appointment for the patient. An unowned `pending` lookalike could self-verify and read both the Digital Card/Referral Slip and Mobile History.
- **Fix Applied:**
  - Required explicit ownership proof (`BiteIncidentIntake.patient_account_id` or `Appointment.booked_by_account_id`) and non-voided completed treatment (`whereNull('voided_at')`) before auto-verifying a `pending` pivot.
- **Verification:** `OnlinePatientReferralSyncTest::test_hr4_unowned_pending_account_cannot_self_verify_via_vaccination_card_after_referral` — **PASSED**.

---

## 🟠 Phase 2 — Medium-Risk Findings (Reliability, Data Hygiene & UX) — ✅ COMPLETED

### [x] MR-1: Stale Slide & Flip State When Switching Family Profiles on Digital Card
- **File:** `mobile/lib/widgets/vaccination/digital_vaccination_card.dart`
- **Fix Applied:** Keyed `InteractiveVaccinationCardDeck` by patient/status and added `didUpdateWidget` state reset (`_flippedByIndex.clear()`, `_currentIndex` recomputed for the newly selected patient).
- **Verification:** `digital_referral_slip_test.dart` (`MR-1: InteractiveVaccinationCardDeck resets to slide 0 when switching to a non-referred patient`) — **PASSED**.

### [x] MR-2: QR Code Omitted When Opening Digital Referral Slip from History
- **Files:** `backend/app/Services/Clinical/PatientReferralSyncService.php`, `mobile/lib/widgets/vaccination/digital_referral_slip.dart`
- **Fix Applied:** Embedded `qr_payload` directly in `buildReferralSlip()` (generating `card_token` if absent) and used `referralSlip['qr_payload']` as fallback in `DigitalReferralCardFront` and `formatReferralSlipSummaryText`.
- **Verification:** `OnlinePatientReferralSyncTest` + `digital_referral_slip_test.dart` (`MR-2 & MR-5`) — **PASSED**.

### [x] MR-3: Transaction Safety for FCM Dispatch & Notification Cache Invalidation
- **File:** `backend/app/Services/Clinical/PatientReferralSyncService.php`
- **Fix Applied:** Wrapped notification cache invalidation, linkage cache eviction, snapshot hashing, and `SendFcmPushNotification::dispatch` inside `DB::afterCommit(...)`.
- **Verification:** `OnlinePatientReferralSyncTest::test_mr3_rolled_back_transaction_does_not_dispatch_referral_fcm_push` — **PASSED**.

### [x] MR-4: Voided/Cancelled Incidents Could Leak Into Referral Queries
- **Files:** `backend/app/Services/Mobile/MobileHistoryService.php`, `backend/app/Services/MobileVaccinationCardService.php`
- **Fix Applied:** Added `->whereNotIn('status', ['void', 'voided', 'duplicate', 'cancelled'])` across both `MobileHistoryService` and `MobileVaccinationCardService` referral/incident queries.

### [x] MR-5: Multi-Profile Banner Filtering, Referral Count Summary & Label Formatting
- **Files:** `mobile/lib/views/history_view.dart`, `mobile/lib/widgets/vaccination/digital_referral_slip.dart`
- **Fix Applied:**
  - Filtered `ActiveCaseBanner` in `HistoryView` to match `_selectedPatientId`.
  - Added referral count to the History summary header when `total_referrals > 0`.
  - Humanized exposure category, exposure type, and animal type tokens on `DigitalReferralCardFront` and clipboard summaries (`Unclassified`, `Transdermal Bite`, `Dog`).
- **Verification:** `digital_referral_slip_test.dart` (`MR-2 & MR-5`) + `flutter analyze` — **PASSED**.

### [x] MR-6: Second-Pass Query Hygiene & Active-Slide Share Button Sync
- **Files:** `backend/app/Services/MobileVaccinationCardService.php`, `backend/app/Services/Mobile/MobileHistoryService.php`, `mobile/lib/widgets/vaccination/digital_vaccination_card.dart`
- **Fix Applied:**
  - Eliminated duplicate `buildReferralSlip()` queries by reusing already-built slips by `bite_id` in both `MobileVaccinationCardService` and `MobileHistoryService`.
  - Added `whereNull('voided_at')` to `MobileHistoryService` vaccination and next-dose queries.
  - Wired `onSlideChanged` from `InteractiveVaccinationCardDeck` to `DigitalVaccinationCardSheet` so the bottom Share button always matches the currently visible card slide.
- **Verification:** Backend tests + `flutter analyze` + `digital_referral_slip_test.dart` — **PASSED**.

---

## 🟢 Phase 3 — Public QR Verification (Option A) — ✅ COMPLETED
- **[x] Public QR Verification Route (`/verify/card/{token}`):** Implemented Option A (Tier 1 privacy-minimized public verification page) in `backend/app/Http/Controllers/Public/PublicCardVerificationController.php`, `backend/routes/web.php`, `backend/app/Http/Middleware/SecurityHeaders.php`, and `backend/resources/views/verify/card.blade.php` with rate limiting (`throttle:20,1`), `no-store` / `noindex` / `no-referrer` headers, RA 10173 name masking, referral summary, and `AuditLog` tracking.
- **Verification:** `PublicCardVerificationTest` — **PASSED**.
