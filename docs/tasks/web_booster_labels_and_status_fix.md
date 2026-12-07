# Web Booster Labeling & Station 2 "All Patients" Status Bug — Investigation & Fix Plan

## Problem Summary
1. **Booster Dose Naming (Form 2, Form 3, Station 2 & Patient Tables)**:
   * Doctor-ordered boosters (`single_booster`, `two_dose_booster`) are currently labeled as `Day 0` / `Day 3` (`Day 0 (Initial)` / `Day 3 (Dose 1)`) instead of **Booster 1** / **Booster 2**.
2. **Station 2 "All Patients" Status & Last Dose Bug (Example: `#2 Orong, Cyrill James`)**:
   * A patient with a completed Episode 1 (Day 0, 3, 7) who receives a **single booster** (or 2-dose booster) on Episode 2 shows conflicting/wrong `LAST DOSE` and `STATUS` values (e.g., `LAST DOSE: Day 7 (Dose 2)` + `STATUS: Ready for Dose 1 (Day 0) · Triage Completed`, or `In Progress · Awaiting Next Schedule` even after the booster is completed).

---

## Root Causes

### 1. Booster Labels Use Primary Day Naming
* **Form 2 Doctor Dropdown** — `frontend/src/features/consultations/constants/consultation.constants.ts` (lines 208–215):
  * `two_dose_booster`: `'Two boosters — Day 0 & Day 3 (Standard WHO/DOH Re-exposure)'`
  * `single_booster`: `'One booster — Day 0 only (Re-exposure < 3 months)'`
* **Form 3 Vaccination Form & Child Components**:
  * `frontend/src/features/vaccinations/components/VaccinationRecordForm.tsx` (lines 1630–1638, 2516–2518, 2561–2563): `single_booster` renders `['Day 0']`, `two_dose_booster` renders `['Day 0', 'Day 3']`, and both submit buttons render ``Save and record ${activeUnlockedPeriod}``.
  * `frontend/src/features/vaccinations/components/form3/DoseCard.tsx` (line 99) and `DoseRow.tsx` (lines 70, 87): render `{dose.period}` and `Locked until {prereqPeriod} is recorded` directly.
* **Station 2 `LAST DOSE` & `NEXT APPOINTMENT` Columns** — `frontend/src/features/patients/pages/NursePatientListPage.tsx`:
  * `getDoseStatus` (lines 330–338) and `NEXT APPOINTMENT` (lines 581–607) only map legacy `90 → Booster 1` and `365 → Booster 2`. Doctor-ordered boosters save `dose_number = 0` and `3` (with `two_dose_booster` Day 3 scheduled as a follow-up appointment), so they render as `Day 0 (Initial)` / `Day 3 (Dose 1)`.

### 2. Cross-Episode `latestTreatmentRecord` Ordering Bug
* **Backend** — `backend/app/Models/Patient.php` (`latestTreatmentRecord()`, lines 851–867):
  * Orders by `COALESCE(treatment_date, DATE(administered_at), DATE(created_at)) DESC` across **all** episodes without prioritizing the latest `bite_id`.
  * If Episode 1 has a later `treatment_date` (e.g., `Dec 13, 2026`) than Episode 2's booster (`Dec 6, 2026`), `latest_treatment_record` returns **Episode 1's Day 7** instead of Episode 2's booster.
* **Backend eager-load gap** — `backend/app/Http/Controllers/Operations/AppointmentController.php` (`nursePatients`, lines 194, 223, 252, 277, 300, 316, 326):
  * All 7 tab branches eager-load `biteIncidents` without `treatmentPlan`, so Station 2 never receives `treatment_plan.plan_type`. (Note: `backend/app/Services/Clinical/PatientService.php` line 58 already eager-loads `biteIncidents` with `treatmentPlan` for `PatientListPage.tsx`.)
* **Frontend mismatch** — `frontend/src/features/patients/pages/NursePatientListPage.tsx` (lines 325, 388–403, 520, 597):
  * `LAST DOSE` chip (`getDoseStatus`, line 325), `LAST DOSE` administered date (line 520), and `NEXT APPOINTMENT` fallback (line 597) read raw `patient.latest_treatment_record` (Episode 1's `Day 7`).
  * `STATUS` column uses `getCurrentEpisodeTreatmentRecord(patient)` (`station2FollowUpRouting.ts`, lines 221–239), which filters out Episode 1's record because `record.bite_id !== latestIncident.bite_id` → returns `null` → displays **`Ready for Dose 1 (Day 0) · Triage Completed`**.

### 3. `single_booster` & `two_dose_booster` Never Marked Completed in Station 2 & Other Tables
* **Station 2 Table** — `frontend/src/features/patients/pages/NursePatientListPage.tsx` (lines 405–419):
  ```ts
  const isPrimaryComplete = record.dose_number >= 7 && record.dose_number < 90;
  const isBoosterComplete = record.dose_number >= 365 || (record.dose_number >= 90 && !appt);
  ```
* **Station 2 Actions Column** — `frontend/src/features/patients/utils/station2FollowUpRouting.ts` (`getStation2RowActionState`, lines 241–296):
  * Uses the exact same legacy `dose_number >= 7` / `>= 90` / `>= 365` check, so completed `single_booster` (`dose_number = 0`) and `two_dose_booster` (`dose_number = 3`) do not resolve to `series_completed`.
* **Patient Registration / All Patients Table** — `frontend/src/features/patients/pages/PatientListPage.tsx` (lines 1339–1348, 1377–1387, 1465–1492):
  * Completed queue (`Day 0 Done`), appointment `formatDoseLabel` (`Day 3`), and administered summary (`Day 0 (Initial) Done` / `Day 3 Completed`) only map `90/365` (or explicit `appointment_type === 'booster'`) to Booster 1/2, and read raw `latest_treatment_record`.
* **Legacy Nurse Patient List** — `frontend/src/features/nurse/pages/NursePatientListPage.tsx` (lines 52–87):
  * Same raw `latest_treatment_record` + `Day 0 / Day 3` labeling instead of episode-aware `Booster 1 / Booster 2`.
* **Reports & Analytics** — `backend/app/Services/Reporting/EpisodeReportingStateResolver.php` (lines 141–162):
  * **Already clean** — evaluates `single_booster`, `two_dose_booster`, `full_pep`, and `no_vaccine` per episode.

---

## Clinical Edge Cases to Guard Against
1. **Re-exposure with `full_pep` (or `no_vaccine`)**:
   * Form 2 allows a doctor to prescribe `full_pep` (`Day 0, Day 3, Day 7`) on a `re_exposure` episode (incomplete/uncertain prior history).
   * **Rule**: Resolve booster status from `treatment_plan?.plan_type` first (`single_booster` / `two_dose_booster`). Only fall back to `episode_type === 're_exposure'` when `plan_type` is null/absent — **never** treat `plan_type === 'full_pep'` or `'no_vaccine'` as a booster plan.
2. **Completed `no_vaccine` / Category I episode with `record === null`**:
   * In `NursePatientListPage.tsx` (`getVaccinationStatus`), `if (!record)` currently runs before completion checks. Handle `latestIncident.status === 'completed'` / `plan_type === 'no_vaccine'` before the `!record` branch so completed no-vaccine episodes do not show `Ready for Dose 1 (Day 0)`.

---

## Fix Plan

### 1. Backend
* **`backend/app/Models/Patient.php` (`latestTreatmentRecord()`, lines 851–867)**:
  * Prioritize the latest episode by ordering `COALESCE(bite_id, 0) DESC` before `COALESCE(treatment_date, DATE(administered_at), DATE(created_at)) DESC`, `COALESCE(administered_at, created_at) DESC`, and `treatment_id DESC`.
  * Verified safe for other callers (`Patient.php:528`, `PatientRowActions.php:154`), which only check whether any dose exists.
* **`backend/app/Http/Controllers/Operations/AppointmentController.php` (`nursePatients`)**:
  * Add `->with('treatmentPlan')` to **all 7** `biteIncidents` eager-load closures (lines 194, 223, 252, 277, 300, 316, 326) so every Station 2 tab receives `bite_incidents[].treatment_plan`.

### 2. Frontend — Shared Booster Episode Helper
* **`frontend/src/features/patients/utils/station2FollowUpRouting.ts`**:
  * Add `treatment_plan?: { plan_type?: string | null; status?: string | null } | null` (and camelCase `treatmentPlan` fallback) to `Station2BiteIncident`.
  * Export small pure helpers reused across Station 2 and Patient tables:
    * `getEpisodePlanType(incident)` → normalized `plan_type` string or `null`.
    * `isBoosterEpisode(incident)` → `true` for `single_booster` / `two_dose_booster`, or `episode_type === 're_exposure'` **only when `plan_type` is null/empty**.
  * Update `getStation2RowActionState` (lines 241–296):
    * Treat `latestIncident?.status === 'completed'`, `planType === 'single_booster' && record.dose_number === 0`, and `planType === 'two_dose_booster' && record.dose_number >= 3` (with no active follow-up `appt`) as `series_completed`.

### 3. Frontend — Booster Naming Alignment
* **`frontend/src/features/consultations/constants/consultation.constants.ts`** (lines 210–211):
  * `two_dose_booster`: `'Two boosters — Booster 1 (Day 0) & Booster 2 (Day 3) (Standard WHO/DOH Re-exposure)'`
  * `single_booster`: `'One booster — Booster 1 (Day 0 only) (Re-exposure < 3 months)'`
* **`frontend/src/features/vaccinations/components/VaccinationRecordForm.tsx`** + **`form3/DoseCard.tsx`** + **`form3/DoseRow.tsx`**:
  * Keep internal `dose.period` (`'Day 0'`, `'Day 3'`) unchanged for backend payload, validation error keys, and prerequisite/schedule-lock logic.
  * Add a display-label helper (`'Day 0' → 'Booster 1 (Day 0)'`, `'Day 3' → 'Booster 2 (Day 3)'` when booster plan is active, respecting `doctorPlanType !== 'full_pep'`).
  * Pass `displayLabel` to `DoseCard` (header) and `DoseRow` (row title + formatted `prereqPeriod`), and use the display label on both submit buttons (`Save and record ${displayLabel}`).
* **`frontend/src/features/patients/pages/NursePatientListPage.tsx`**:
  * `getDoseStatus(patient)` (lines 324–346) & `LAST DOSE` column renderer (lines 515–539):
    * Use `getCurrentEpisodeTreatmentRecord(patient)` for **both** the status chip and the `Administered: <date>` subtext so they never disagree.
    * When `isBoosterEpisode(latestIncident)` is true: `dose_number = 0 → 'Booster 1'`, `dose_number = 3 → 'Booster 2'`.
  * `NEXT APPOINTMENT` column (lines 581–607):
    * Map `dose_number = 0 → 'Booster 1 (Day 0)'` and `dose_number = 3 → 'Booster 2 (Day 3)'` when `isBoosterEpisode(latestIncident)` is true (or `isBoosterAppt`), and use `getCurrentEpisodeTreatmentRecord(patient)` in `fallbackTitle`.

### 4. Frontend — Cross-Table Completion Status & Label Fixes
* **`frontend/src/features/patients/pages/NursePatientListPage.tsx` (`getVaccinationStatus`, lines 359–442)**:
  * Resolve `latestIncident = getLatestBiteIncident(patient)`, `planType = getEpisodePlanType(latestIncident)`, and `isBooster = isBoosterEpisode(latestIncident)`.
  * Before the `if (!record)` branch: if `latestIncident?.status === 'completed'` and `!appt`:
    * If `planType === 'no_vaccine'` → **`Completed`** (`No Vaccine Indicated`).
    * If `isBooster` → **`Booster Complete`** (`Booster Series Done`).
    * Otherwise → **`Completed`** (`Primary Series Done`).
  * In the `if (!record)` branch: when `isBooster`, show **`Ready for Booster 1`** (and `Checked In` subtext `'Ready for Booster 1'`) instead of `Ready for Dose 1 (Day 0)`.
  * In the completion check (lines 408–419):
    * `isBoosterComplete`: `record.dose_number >= 365 || (record.dose_number >= 90 && !appt) || (planType === 'single_booster' && record.dose_number === 0 && !appt) || (planType === 'two_dose_booster' && record.dose_number >= 3 && !appt)`.
    * `isPrimaryComplete`: `!isBooster && record.dose_number >= 7 && record.dose_number < 90`.
* **`frontend/src/features/patients/pages/PatientListPage.tsx`** (lines 1339–1348, 1377–1387, 1465–1492):
  * Use `getLatestBiteIncident(p)`, `isBoosterEpisode(latestIncident)`, and `getCurrentEpisodeTreatmentRecord(p)` so:
    * Completed queue (`1339–1348`): booster `0 → 'Booster 1 Done'`, `3 → 'Booster 2 Done'`.
    * `formatDoseLabel` (`1377–1387`): booster episode follow-ups (`dose_number = 0/3`) render `'Booster 1 (Day 0)'` / `'Booster 2 (Day 3)'`.
    * Administered summary (`1465–1492`): booster `0 → 'Booster 1 Completed'`, `3 → 'Booster 2 Completed'`.
* **`frontend/src/features/nurse/pages/NursePatientListPage.tsx`** (lines 52–87):
  * Align `doseLabel()`, `StatusBadge`, and `NextDose` to use episode-aware booster labels (`Booster 1` / `Booster 2`).

### 5. Follow-Up / Secondary Surfaces (Optional Scope Check)
* `frontend/src/features/queue/components/EpisodeHistoryFolderTree.tsx` (`formatDoseDayLabel`, lines 208–212) — still maps only `90/365` to Booster 1/2.
* `frontend/src/features/vaccinations/utils/treatmentCardData.ts` (lines 149–154, 240–244) — maps `0/3` into `d0Rec`/`d3Rec` while `b1Rec`/`b2Rec` only check `90/100/365/101`.

---

## Verification
* **Frontend Playwright tests** — `frontend/tests/registration/station2-followup-routing.spec.ts` (mocked `/api/nurse/patients`):
  * Completed `single_booster` (`dose_number = 0`, `incident.status = 'completed'`, no next appt) → `STATUS: Booster Complete`, `LAST DOSE: Booster 1`, action `Completed · View Card`.
  * Completed `two_dose_booster` (`dose_number = 3`, `incident.status = 'completed'`, no next appt) → `STATUS: Booster Complete`, `LAST DOSE: Booster 2`, action `Completed · View Card`.
  * Active `two_dose_booster` after Booster 1 (`dose_number = 0`, next appt `dose_number = 3`) → `LAST DOSE: Booster 1`, `NEXT APPOINTMENT: Booster 2 (Day 3)`.
  * Re-exposure with `full_pep` (`episode_type = 're_exposure'`, `plan_type = 'full_pep'`, `dose_number = 3`) → stays `Day 3 (Dose 1)` and is **not** marked `Booster Complete`.
  * Episode 2 booster with Episode 1 having a later `treatment_date` → does not leak Episode 1's `Day 7` or administered date into Episode 2's status or `LAST DOSE`.
* **Backend PHPUnit test**:
  * Verify `Patient::latestTreatmentRecord()` prioritizes the newer `bite_id` even when an older episode has a later `treatment_date`, and verify `GET /api/nurse/patients` includes `bite_incidents[].treatment_plan`.
