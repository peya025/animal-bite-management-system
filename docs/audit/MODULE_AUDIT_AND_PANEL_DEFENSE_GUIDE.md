# ABCare — Module-by-Module System Audit, Gap Breakdown & Panel Defense Guide

**System:** Tagoloan Animal Bite Treatment Center (ABCare / ABTC Management System)  
**Scope:** End-to-end codebase audit across all 10 core modules (Web Staff Portal, Laravel Backend API, and Patient Mobile App)  
**Purpose:** Quick reference for final defense — highlighting verified strengths, honest system gaps/limitations, and concise Taglish answers for panel questions.

---

## Executive Summary Matrix

| # | Module | Core Strength (Verified) | Primary Gap / Limitation |
|---|---|---|---|
| 1 | **Patient Registration (Form 1)** | 3-tier duplicate/homonym detection + lifetime `patient_id` | No fuzzy/phonetic typo matching; no cross-clinic ID federation |
| 2 | **Treatment Queues (Station 1 & 2)** | Advisory-lock (`GET_LOCK`) queue numbers + 2-station split + Recall | No public TV/kiosk audio-display board or SMS "now serving" push |
| 3 | **Doctor Consultation (Form 2)** | Immutable post-Day-0 record + Clinical Addendum + Re-exposure plans | No mid-course order amendment (e.g., Cat II → Cat III RIG upgrade after Day 0) |
| 4 | **Treatment Nurse & Schedule (Form 3)** | Holiday-aware auto-scheduling + late-dose interval auto-adjust (no restart) | No automatic "missed X weeks/months → force back to Doctor" threshold |
| 5 | **Vaccine Stock & Inventory Transaction** | Per-vial (`V-101`) portion tracking, FEFO/FIFO, `lockForUpdate`, wastage logs | `Patient Administrations` lists ARV doses only (TT/ATS/RIG appear in Batch History & Stock Card) |
| 6 | **Bite Cases Summary & Alerts** | Single shared backend logic, per-episode counting, 6-screen de-identified deck | Vial shortfall reads live clinic-wide stock even when viewing a historical month |
| 7 | **Bite Map & Surveillance** | Hybrid barangay geocoding + 7-day cluster/surge detection + `<5` suppression | Unrecorded bite locations are excluded from map pins; Nominatim needs internet for unmapped places |
| 8 | **Reports & Analytics (DOH)** | Weekly Registry, Monthly ABTC, Quarterly Cohort (mature-only) + Stock Card | No direct DOH/PhilHealth eClaims API submission (print/CSV export only) |
| 9 | **Clinic Setup, RBAC & Audit** | Role-based route middleware, configurable schedule/holidays, immutable Audit Logs | Audit monitor is review-only (no automated anomaly/SIEM alerting); no 2FA/MFA yet |
| 10 | **Mobile Patient App & Reminders** | Online booking, Digital Vaccination Card, Portal Invite, SMS/FCM reminders | Requires internet connection (no full offline caching); SMS/FCM rely on external provider credits/config |

---

## Module 1: Patient Registration & Intake (Form 1)

### What Works Well
- **3-tier duplicate & homonym detection** (`exact`, `high`, `homonym`) in `PatientService::checkDuplicatePatients()`, with an audited `create_homonym_override` log when two different patients legitimately share a name.
- **Unified lifetime `patient_id`** supporting multiple bite episodes (`bite_id`) across years.
- Supports both **walk-in registration** and **online mobile booking check-in** with vitals and optional registration fee recording.

### Short Gap Breakdown
1. **No phonetic/fuzzy spelling match:** Exact/structured name matching catches duplicates well, but heavy spelling typos (e.g., *"Dela Cruz"* vs *"Delacruz"* or misspelled first names) can slip through if staff don't verify birthday/phone.
2. **Clinic-scoped registry only:** Patients who previously got vaccinated at another municipality's ABTC aren't auto-fetched — staff must manually record external vaccine history/proof.
3. **No built-in PhilHealth / National ID API verification:** PhilHealth membership details are manually encoded.

### Panel Defense Answer (Taglish)
> *"May 3-tier duplicate at homonym check po kami sa registration na naka-audit log pag nag-override ang staff, at iisang lifetime `patient_id` lang po ang gamit ng pasyente. Ang limitation lang po sa current scope is clinic-scoped lang ang database at wala pang external PhilHealth o inter-LGU API sync — kaya may option po kami for external vaccination proof upload at verification sa clinic."*

---

## Module 2: Treatment Queues (Station 1 & Station 2)

### What Works Well
- **Two-station routing:** **Station 1 (Doctor Triage & Day 0)** is separated from **Station 2 (Follow-up Doses Day 3 & 7)** so routine follow-ups don't clog the doctor queue.
- **Concurrency safety:** Uses MySQL advisory lock (`GET_LOCK`) in `QueueService::addToQueue()` plus same-day duplicate prevention.
- **Graceful missed-call handling:** Includes **Second Chance / Final Recall** before marking `no_response`, and auto-expires stale tickets from prior days.

### Short Gap Breakdown
1. **No dedicated Waiting Room TV / Kiosk audio announcer screen:** Queue updates work in real time on staff dashboards, but there is no standalone public lobby monitor view with voice callout.
2. **Manual priority triage:** Priority (`urgent` / `senior` / `pregnant` / `regular`) is chosen by staff at check-in rather than auto-escalated by clinical wound severity before Form 2.

### Panel Defense Answer (Taglish)
> *"Hiniwalay po namin ang Station 1 (New & Day 0) sa Station 2 (Follow-up) para mabilis yung flow at gumagamit po kami ng MySQL advisory lock (`GET_LOCK`) para walang duplicate queue number kahit sabay mag-check-in ang staff. Sa current scope po, staff-facing pa lang ang queue board — magandang future enhancement po ang public waiting-area TV monitor with audio callout."*

---

## Module 3: Doctor Consultation & Assessment (Form 2)

### What Works Well
- **Strict clinical role lock & immutability:** Only doctors can finalize Form 2, and once Day 0 vaccine is administered, original consultation orders lock to protect medical-legal integrity.
- **Clinical Addendum & Progress Notes:** Allows appending post-treatment doctor notes without altering the original finalized record.
- **Structured Re-Exposure & Reassessment protocols:** Forces Doctor Form 2 review for every re-exposure and every returning patient who hasn't received their prescribed Day 0/prophylaxis yet (`REASSESSMENT_REQUIRED`).

### Short Gap Breakdown
1. **No mid-course prescription amendment after Day 0:** If a Category II patient (no RIG) receives Day 0 and gets bitten again on Day 2 with a Category III wound requiring RIG, Form 2 is already locked and Re-Exposure is blocked until Day 0–3–7 finishes; only a **Clinical Addendum note** can be added.
2. **Category I previous episodes blocked from `/re-exposure`:** Because `createReExposure()` requires `has_completed_primary` (Days 0, 3, 7), a returning patient whose first bite was Category I (no vaccine given) cannot use the Re-Exposure button and needs a standard new-bite intake path.

### Panel Defense Answer (Taglish)
> *"Sinadya po naming i-lock ang Form 2 after Day 0 at i-block ang Re-Exposure habang ongoing pa ang 3 doses para legal-safe ang medical record, iwas duplicate episode, at hindi magkamali ng booster (dahil sa WHO/DOH protocol, tuloy pa rin ang Day 3 at Day 7 pag nakagat ulit mid-course). Pwede pong mag-note sa Clinical Addendum. Ang honest future enhancement po namin dito is **Mid-Course Doctor Order Amendment** para sa rare cases na Cat II dati tapos biglang kailangan ng RIG upgrade mid-course."*

---

## Module 4: Treatment Nurse & Vaccination Schedule (Form 3)

### What Works Well
- **Automated holiday-aware scheduling:** `ClinicScheduleService` automatically avoids closed clinic days and Philippine regular holidays when creating Day 3 and Day 7 appointments.
- **WHO/DOH late-dose continuity (No Restart):** `VaccinationRecordService` enforces minimum dose gaps (at least 4 days from actual Day 3 to Day 7) and auto-shifts the next appointment without restarting Day 0.
- **Early check-in guard:** Blocks premature follow-up check-in before the scheduled date (`appointment_not_yet_due`).

### Short Gap Breakdown
1. **No automatic "missed X weeks/months → return to Doctor" cutoff:** Once Day 0 is given, even a patient who returns months late for Day 3/7 still checks directly into Station 2 (Follow-up) — referring them back to the Doctor for wound/clinical re-evaluation relies on staff judgment.
2. **Primary series defaults to 3-visit ID schedule (Day 0, 3, 7):** Day 28 (4th dose for IM/special cases) is supported in dose mapping, but standard auto-scheduling generates Day 3 and Day 7 by default.

### Panel Defense Answer (Taglish)
> *"Base po sa WHO/DOH guideline, hindi po nire-restart sa Day 0 ang na-late na pasyente — kaya automatic pong ina-adjust ng system ang next dose interval (at least 4 days after actual Day 3) at iniiwasan ang holidays/closed clinic days. Sa current version po, walang hard cutoff kung ilang buwan late bago ibalik sa Doctor once naka-Day 0 na — naka-flag lang sila as Red Overdue (≥3 days) for SMS/call recall, at manual clinical judgment po ng nurse kung ire-refer ulit sa Doctor."*

---

## Module 5: Vaccine Stock Management & Inventory Transaction

### What Works Well
- **Physical multi-dose vial & portion tracking (`VaccineVial`):** Tracks unique Vial IDs (`V-101`), portion index (`Portion 1/5`, `2/5`), pre-opened vs. shared status, and **6–8 hour** open-vial discard timers.
- **Automated FEFO/FIFO & concurrency safety:** Automatically selects active open vials (`0` sealed deducted) before opening the earliest-expiring batch (`1` sealed deducted), wrapped in `DB::transaction` + `lockForUpdate()`, blocking expired batches.
- **Wastage & RIG remainder tracking:** Logs both multi-dose discarded portions and weight-based single-patient **RIG remainder (`mL` / `IU`)** without double-deducting sealed stock.

### Short Gap Breakdown
1. **`Patient Administrations` tab focuses on rabies ARV doses:** Because the administration log queries `whereNotNull('dose_number')`, tetanus (`TT`/`ATS`) and `RIG` administrations appear in **Batch Transaction History** and **Stock Card**, not in the ARV `Patient Administrations` tab.
2. **Manual physical disposal confirmation required:** Expired open vials are automatically blocked from patient administration once past `use_by_at`, but staff still need to click **Dispose** to log the physical wastage reason.
3. **No barcode/QR vial scanner:** Batch numbers and vial entries are typed/selected manually.

### Panel Defense Answer (Taglish)
> *"Per physical vial (`V-101`) at per portion po ang tracking namin, naka-FEFO/FIFO, at naka-`DB::transaction` + `lockForUpdate()` para walang negative stock kahit sabay mag-turok ang nurses. Automatic pong hindi na pinipili ang expired open vial after 6–8 hours, pero sinadya pong manual confirm ang physical disposal para may accountability at wastage reason ang staff. For future enhancement, pwede pong dagdagan ng barcode scanning at unified prophylaxis tab."*

---

## Module 6: Bite Cases Summary & Clinical Risk Alerts

### What Works Well
- **Single source of truth:** Uses one shared backend aggregation pipeline (`BiteCaseService` + `ExposureReportingQuery` + `EpisodeReportingStateResolver`) counting per episode (`bite_id`), excluding voided/cancelled rows, and evaluating PEP completion strictly on **mature cohorts**.
- **2-tier Clinical Risk Alerts:** Separates **Immediate Clinical Action** (RIG Pending, Overdue PEP, Dead/Sick Animal, Vial Shortfall) from **Workflow & Data Watch** (Unassessed >48h, Missing Location) with 1-click drill-down.
- **Conference-ready 6-Screen Presentation Deck:** De-identified, includes a direct **Reporting Month / Weekly / Quarterly** picker in the deck header, and prints an A4 Meeting Pack matching the selected period.

### Short Gap Breakdown
1. **Live inventory alert vs. historical date filter:** The `RIG / ARV Vial Shortfall` alert always reflects **current live 7-day clinic stock**, even if the user filters the page to a past month (e.g., last year).
2. **No automated scheduled PDF email digest:** Meeting packs are generated/printed on demand rather than auto-emailed to CHO/LGU heads at month-end.

### Panel Defense Answer (Taglish)
> *"Isa lang po ang backend logic ng Bite Cases Summary, alerts, at DOH reports, at per episode (`bite_id`) ang bilang para walang double count. Mature cohorts lang din ang nasa completion rate para accurate. Intentional po na live stock ang binabasa ng Vial Shortfall alert kahit historical month ang tinitingnan dahil operational safety check po siya ng clinic ngayon. For future enhancement, pwede po nating i-automate ang monthly PDF email digest sa CHO."*

---

## Module 7: Bite Map & Community Surveillance

### What Works Well
- **Hybrid geocoding:** Resolves barangay coordinates via local lookup table first, then Nominatim fallback, then municipality center — keeping the map fast and resilient.
- **7-day Barangay Cluster & Surge detection:** Automatically flags unusual barangay spikes and links to **Surveillance Insights** / community awareness advisories.
- **Privacy safeguard:** Supports **small-cell suppression (`<5`)** in Conference Mode so individual patients cannot be identified from barangay counts.

### Short Gap Breakdown
1. **Unrecorded exposure locations cannot be pinned:** Cases with missing/blank `bite_place` are excluded from map pins and barangay surge calculations (though surfaced transparently in a **Data Completeness Watch** notice).
2. **Barangay-level precision (not street/GPS pin):** Coordinates map to barangay/purok centroids rather than exact house GPS coordinates, and Nominatim fallback requires internet connectivity.

### Panel Defense Answer (Taglish)
> *"Barangay-level po ang Bite Map namin — intentionally hindi exact house GPS para protektado pa rin ang Data Privacy ng pasyente, at may `<5` small-cell suppression sa Conference Mode. Ang limitation lang po is kung hindi na-encode yung lugar ng kagat, hindi siya ma-pipin sa map — pero automatic po siyang naka-flag sa Data Completeness notice para ma-update agad ng staff."*

---

## Module 8: Reports & Analytics (DOH Official Reports)

### What Works Well
- **Official DOH reporting cadences:** Separates **Weekly** (*Rabies Exposure Registry*), **Monthly** (*ABTC Monthly Report*), and **Quarterly** (*Cohort Report*) plus **Stock Card** and **Registration Reports**.
- **Print-ready templates:** Formats landscape/portrait print layouts with clinic seals, prepared/noted-by signatories, and reconciled totals matching the dashboard.

### Short Gap Breakdown
1. **No direct electronic upload to DOH / FHSIS / PhilHealth portals:** Reports are exported as Print/PDF or CSV for manual submission rather than pushed via a government API.
2. **Provisional exposure dates excluded from strict date-cohort windows:** Cases with unknown/provisional bite dates are flagged separately so they don't distort monthly/quarterly rates.

### Panel Defense Answer (Taglish)
> *"Aligned po yung printable templates namin sa official DOH ABTC forms — Weekly Exposure Registry, Monthly Report, at Quarterly Cohort Report — at tugma ang totals sa Bite Cases Summary dahil iisang query engine ang gamit. Print/PDF at CSV export pa lang po sa current scope dahil wala pang public API access sa DOH/FHSIS portal."*

---

## Module 9: User Management, Clinic Setup & Security/Audit

### What Works Well
- **Strict Role-Based Access Control (RBAC):** Distinct roles (`admin`, `registration`, `triage`, `treatment`, `developer`) enforced on both frontend routes and Laravel `role:` + `active.user` + `auth:sanctum` middleware, with login/endpoint rate throttling.
- **Configurable clinic operations:** Clinic hours, operating days, Philippine holidays, vaccine presets, and module field visibility are all configurable without code edits.
- **Comprehensive Audit Trail:** Logs staff logins/actions, form signatures, homonym overrides, vial openings, deductions, and disposals.

### Short Gap Breakdown
1. **No Two-Factor Authentication (2FA/MFA) for staff:** Protected by hashed passwords, Sanctum tokens, Google SSO option, and login throttling, but no OTP/authenticator-app 2FA yet.
2. **Audit log is review-only:** Staff Activity Monitor lets admins inspect actions, but does not auto-trigger security alerts for suspicious bulk exports or off-hours logins.

### Panel Defense Answer (Taglish)
> *"Enforced po ang RBAC sa parehong frontend at backend middleware, may login rate-limiting, electronic signature logging, at kumpletong Audit Trail sa Staff Activity Monitor. Configurable din po ang clinic schedule at holidays sa Clinic Setup. For future security hardening, magandang idagdag po ang 2FA/MFA para sa admin accounts at automated security anomaly alerts."*

---

## Module 10: Mobile Patient App & Automated Reminders

### What Works Well
- **End-to-end patient engagement:** Patients can book consultations, view their **Digital Vaccination Card**, track upcoming Day 3/7 schedules, view live clinic vaccine availability, and receive **Push (FCM) + SMS** reminders.
- **Seamless walk-in onboarding:** Walk-in patients can link their clinic chart via a secure **Portal Invite** token.

### Short Gap Breakdown
1. **Requires active internet connection (no full offline mode):** Patients need mobile data/Wi-Fi to refresh schedules and submit bookings.
2. **External gateway dependency for SMS & Push:** Carrier SMS (Semaphore/Twilio/UniSMS) and Firebase FCM require active API keys/credits and a running server scheduler (`cron`) for automated daily reminders; without SMS credits, reminders degrade safely to `logged_only`.

### Panel Defense Answer (Taglish)
> *"Malaki po ang tulong ng Mobile App para bumaba ang dropout rate sa Day 3 at Day 7 dahil may Digital Vaccination Card at automated push/SMS reminders. Ang operational dependency lang po niya is internet connection at active SMS gateway credits/cron job sa deployment server — pero kahit walang SMS credit, naka-log pa rin sa system ang recall attempts ng staff para tuloy-tuloy pa rin ang manual follow-up."*

---

## Quick Final Defense Cheat Sheet

### 3-Rule Clinical Flow
1. **Wala pang Day 0** → **Reassessment** *(Automatic balik Doctor)*
2. **May Day 0, hindi pa tapos 3 doses** → **Continue + Clinical Addendum** *(Blocked Re-Exposure; Future: Mid-Course Order Amendment)*
3. **Tapos na 3 doses, nakagat ulit** → **Re-Exposure** *(Bagong Episode → Balik Doctor Form 2 → Booster)*

### 4-Point Technical Guardrails
1. **Shared Vial Safety:** Active open vial first (`0` sealed deducted) → pag ubos/expired (`6–8 hrs`), auto-open **FEFO/FIFO** batch (`1` sealed deducted).
2. **Concurrency:** `DB::transaction` + `lockForUpdate` (stock) & `GET_LOCK` (queue) → zero negative stock & zero duplicate queue #.
3. **Reporting Accuracy:** Single shared backend logic, per-episode (`bite_id`) counting, excludes voided/cancelled, mature-cohort completion rate.
4. **Tamper-Proof & Privacy:** Locked Form 2 + Clinical Addendum + Audit Logs + De-identified Conference Mode (`<5` suppression).

### Defense Closer
> *"Hindi lang po siya digital logbook — may **clinical guardrails** po siya: automated FEFO + shared open-vial portion tracking, holiday-aware PEP dose rescheduling, role-based Form 1–2–3 immutability, real-time clinical risk alerts with 7-day vial forecasting, at de-identified DOH/LGU review reporting."*
