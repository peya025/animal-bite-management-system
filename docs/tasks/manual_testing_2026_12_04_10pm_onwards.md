# Manual Testing Checklist — Changes Since Dec 4, 2026 (10:00 PM – 1:05 AM)

**Window Covered:** `2026-12-04 22:00` → `2026-12-05 01:05` (PHT)  
**Commits & Uncommitted Polish Included:**
- `732d9493` — Online patient referral sync (Notifications, History, Digital Card, Digital Referral Slip), Security & Audit fixes (`HR-1`–`HR-4`, `MR-1`–`MR-6`), and Bulk Check-In removal on Patient List
- `89c9299f` — Option A Public QR Verification Page (`/verify/card/{token}`)
- Working-tree polish — Case-sensitive QR token check (`hash_equals`), `tel:` call link + print styles on `/verify/card/{token}`, missing-age/date formatting polish, `mobile_api.dart` analyzer cleanup

---

## Pre-Test Setup Checklist
- [ ] Backend deployed/running with latest code (`php artisan route:clear && php artisan config:clear`)
- [ ] Backend `.env` has the correct live `APP_URL` (so QR URLs point to your real server, not `http://localhost`)
- [ ] Mobile app built against the matching backend `API_BASE_URL` in `mobile/.env`
- [ ] Test accounts ready:
  - **Staff:** 1 Registration Staff + 1 Doctor/Triage user (same clinic)
  - **Mobile Account A (Primary Patient):** Verified (or newly registered `pending`) online patient account
  - **Mobile Account B (Family Profile):** Account linked to 2+ profiles (e.g., Self + Child)
  - **Mobile Account C (Unowned Pending Lookalike — Security Test):** Separate account linked as `pending` to Account A's patient chart without owning any booking

---

## Suite 1 — Doctor Form 2 Referral (Online Patient End-to-End)

### TC-1.1: Complete External Referral on Form 2 (Prior to Day 0 Vaccination)
1. **Mobile (Account A):** Book a bite consultation with bite intake details.
2. **Web (Registration):** Check in the online booking (`status` becomes `checked_in` and enters Doctor queue).
3. **Web (Doctor):** Open Form 2 for the patient → toggle **Transfer / Refer Patient** ON → select a Receiving Hospital (e.g., *Northern Mindanao Medical Center*), enter Reason & Diagnosis → click **Complete referral**.
4. **Expected Results:**
   - [ ] Web queue ticket closes as `completed` (does **not** forward to Treatment Nurse Form 3).
   - [ ] **Mobile → Appointments (Upcoming/Scheduled tab):** The checked-in consultation is no longer stuck in Upcoming/Scheduled.
   - [ ] **Mobile → Notifications:** A new **`Referral Issued`** notification (amber hospital icon) appears with receiving hospital & date.
   - [ ] **Mobile → Push Notification (if FCM enabled):** Device receives a generic, zero-PHI push (*"Referral Issued — Your doctor has issued a referral slip. Open the app to view your digital copy."*). Tapping the push opens directly to the **Digital Referral Slip**.
   - [ ] **Mobile → Notifications tap:** Tapping **`Referral Issued`** opens the Digital Card sheet directly on Slide 3 (**Official Digital Referral Slip**).
   - [ ] **Mobile → History:**
     - [ ] Top summary header shows referral count (e.g., `1 visit · 0 vaccinations · 1 referral · 0 active cases`).
     - [ ] Top case banner is **amber** (`BC-... · Referred / Transferred` / `Referred to <Hospital> · Tap for Digital Slip`) — NOT green `"Active · All scheduled doses completed"`.
     - [ ] Filter chips include **`Referrals`**. Filtering by `Referrals` displays the referral timeline card with destination hospital, reason, and **`View Digital Referral Slip`** button.
     - [ ] Tapping **`View Digital Referral Slip`** (or the amber banner) opens the full Digital Referral Slip modal **with scannable QR code** and administered doses stating *"No doses recorded yet (patient referred prior to vaccine administration)"*.
   - [ ] **Mobile → Digital Card (center FAB):**
     - [ ] Slide 1 (PEP Card) shows amber **`TRANSFERRED`** badge, `Referred prior to vaccination`, in-card amber referral banner (`Tap for Digital Slip`), and dose timeline nodes with amber transfer arrows.
     - [ ] Swiping to Slide 3 shows **Official Digital Referral Slip** (Front: Clinic header, Receiving Hospital box, Patient demographics, humanized Exposure Classification like `Category III (Transdermal Bite) · Dog`, Reason, Diagnosis, Referring Doctor, QR code + *"Tap card to flip"* cue).
     - [ ] Tapping the Referral Slip card flips to Back: Administered Doses table, Vitals (if recorded), and Receiving Facility Instructions.
     - [ ] Tapping **`Copy / Share Referral Details`** copies a formatted official text summary (including Reference #, Case #, Hospital, Diagnosis, Doses, and Verification Link) to clipboard.

---

## Suite 2 — Mid-PEP Transfer-Out (`POST /api/cases/{id}/transfer-out`)

### TC-2.1: Patient Receives Day 0, Then Transfers Out Before Day 3
1. **Web (Nurse/Doctor):** Record Day 0 vaccination for an online patient so Day 3 and Day 7 follow-up appointments are auto-scheduled.
2. **Web (Doctor/Triage):** Transfer the case out to an external ABTC/hospital.
3. **Expected Results:**
   - [ ] Future scheduled Day 3 / Day 7 appointments are cancelled in the backend and disappear from Mobile **Appointments → Upcoming**.
   - [ ] **Mobile → History:** Cancelled Day 3 / Day 7 items show an amber **`Transferred`** badge (with transfer reason) — **NOT** a red **`Missed`** badge.
   - [ ] **Mobile → Notifications:** New **`Referral Issued`** notification appears.
   - [ ] **Mobile → Digital Card & Referral Slip:**
     - [ ] Card status is **`TRANSFERRED`**; Day 0 shows green **`COMPLETED`**, Day 3 & Day 7 show amber **`TRANSFERRED`**.
     - [ ] Back of **Digital Referral Slip** lists **Day 0** with exact date given, vaccine brand, route, and lot/batch #.

---

## Suite 3 — Re-Exposure Episode Scoping (`HR-3`)

### TC-3.1: Previously Completed Episode #1 + New Episode #2 Referred Before Vaccination
1. Use a verified patient who already completed Episode #1 (Day 0, 3, 7 — e.g., Category II, Cat).
2. Register Episode #2 (e.g., Category III, Dog) and refer/transfer out Episode #2 **before** administering any new dose.
3. **Mobile → Digital Card:**
   - [ ] Status is **`TRANSFERRED`**.
   - [ ] Exposure Category & Animal show Episode #2 (**Category III · Dog**), **not** Episode #1 (`Cat`).
   - [ ] Progress shows **`Referred prior to vaccination`** (0 doses for Episode #2), matching the Digital Referral Slip's *"No doses recorded yet"* — **not** `3 of 3 doses` from Episode #1.

---

## Suite 4 — Multi-Profile Family Account UX (`MR-1`, `MR-5`, `MR-6`)

### TC-4.1: Profile Switching on Digital Card
1. **Mobile (Account B):** Open Digital Card on Patient 1 (who has a referral) → swipe to Slide 3 (**Digital Referral Slip**) and flip the card.
2. Tap Patient 2 (who has NO referral) in the top family profile switcher bar.
3. **Expected Results:**
   - [ ] Deck cleanly resets to Slide 1 (**Official Rabies PEP Card**, unflipped) — does **not** get stuck on Past History or flipped.
   - [ ] Bottom Share button text updates cleanly between **`Copy / Share Referral Details`** (when viewing Referral slide or a `TRANSFERRED` card) and **`Export / Share Certificate`** (when viewing an `ACTIVE`/`COMPLETED` PEP card).

### TC-4.2: Profile Filtering on History Banner
1. **Mobile (Account B):** Open **History** when Patient 1 has a `Referred` banner.
2. Tap Patient 2's filter chip in the profile bar.
3. **Expected Results:**
   - [ ] Patient 1's `Referred` banner disappears while Patient 2 is selected (only Patient 2's records appear).
   - [ ] Tapping **All Profiles** restores the banner and combined timeline.

---

## Suite 5 — Security & Privacy Isolation (`HR-1`, `HR-2`, `HR-4`)

### TC-5.1: Unowned `pending` Lookalike Account Cannot Access Referral or Self-Verify
1. Ensure **Account C** has a `pending` link to Patient A (without having booked Patient A's appointment/intake).
2. Doctor completes a Form 2 referral for Patient A (whose real booking belongs to **Account A**).
3. **Check Account A (Legitimate Owner):**
   - [ ] Account A is auto-verified (`verified`), receives the `Referral Issued` notification, and can open History + Digital Card + Digital Referral Slip.
4. **Check Account C (Unowned Pending Lookalike):**
   - [ ] Account C remains **`pending`** (NOT auto-verified).
   - [ ] **Account C → Notifications:** Zero `Referral Issued` notifications.
   - [ ] **Account C → History:** Zero referral records, zero `Referred` banner, zero diagnosis/hospital PHI.
   - [ ] **Account C → Digital Card:** Shows **`Linkage Pending Verification`** notice (backend returns `404`), and pivot remains **`pending`** afterward (cannot self-verify).

---

## Suite 6 — Public QR Verification Page (`/verify/card/{token}` — Option A)

### TC-6.1: Scanning Valid Active / Completed / Transferred QR Code
1. Open **Digital Card** (or **Digital Referral Slip**) on Mobile → enlarge QR code → scan with another phone's camera (or open the copied verification URL in an incognito browser).
2. **Expected Results:**
   - [ ] Page opens without requiring login and displays **`✓ Verified Official ABTC Record`** with Clinic Name, DOH/PhilHealth Accreditation #, and clickable `tel:` Clinic Contact link.
   - [ ] Status badge matches the card (`ACTIVE`, `COMPLETED`, or amber `TRANSFERRED`).
   - [ ] Patient name is **masked** (e.g., `DELA CRUZ, J***`) — full first name, middle name, DOB, address, phone, and PhilHealth # are **NOT** visible anywhere on the page or HTML source.
   - [ ] If referred/transferred, amber referral box displays Receiving Facility, Transfer Date, Reference #, and Referring Physician — clinical diagnosis and free-text transfer justification are **NOT** exposed.
   - [ ] Dose table displays administered doses (date, vaccine brand, route, lot #) and `TRANSFERRED` / `COMPLETED` pills.
   - [ ] Browser Print preview renders cleanly (crisp border, preserved badge colors, no page shadow clutter).
   - [ ] Verify `audit_logs` table records a `card.qr_verified` entry for the patient.

### TC-6.2: Invalid / Tampered / Wrong-Case QR Token
1. Open `/verify/card/invalid-token-1234567890` in a browser.
2. Change the uppercase/lowercase of 1 character in a valid `vc_...` token and open it.
3. **Expected Results:**
   - [ ] Both return HTTP **404** with the clean red **`Invalid or Revoked Verification Code`** page (no Laravel error page or stack trace).
   - [ ] Response headers include `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer`, and `Cache-Control: no-store`.

---

## Suite 7 — Web Patient List Regression (Bulk Check-In Removal from `732d9493`)

### TC-7.1: Registration Staff Patient List & Check-In
1. **Web (Registration):** Open **Patients** (`PatientListPage`).
2. **Expected Results:**
   - [ ] Bulk Check-In button/action is no longer shown on the patient list toolbar (and `POST /api/patients/bulk-check-in` is no longer registered).
   - [ ] Single-patient **Check-In** (returning patient & online intake check-in modal) still opens and checks in patients normally without console/UI errors.
   - [ ] Page layout/styling renders cleanly with no broken buttons or missing styles.

---

## Sign-Off
| Tester | Date | Mobile Build / Version | Backend Env | Result | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| | | | | ☐ Pass / ☐ Fail | |
