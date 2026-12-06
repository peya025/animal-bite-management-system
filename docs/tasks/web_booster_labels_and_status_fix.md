# Web Booster Labeling & Station 2 "All Patients" Status Bug — Investigation & Fix Plan

## Problem Summary
1. **Booster Dose Naming (Form 2, Form 3, Station 2 Table)**:
   * Doctor-ordered boosters (`single_booster`, `two_dose_booster`) are currently labeled as `Day 0` / `Day 3` (`Day 0 (Initial)` / `Day 3 (Dose 1)`) instead of **Booster 1** / **Booster 2**.
2. **Station 2 "All Patients" Status & Last Dose Bug (Example: `#2 Orong, Cyrill James`)**:
   * A patient with a completed Episode 1 (Day 0, 3, 7) who receives a **single booster** (or 2-dose booster) on Episode 2 shows conflicting/wrong `LAST DOSE` and `STATUS` values (e.g., `LAST DOSE: Day 7 (Dose 2)` + `STATUS: Ready for Dose 1 (Day 0) · Triage Completed`, or `In Progress · Awaiting Next Schedule` even after the booster is completed).

---

## Root Causes

### 1. Booster Labels Use Primary Day Naming
* **Form 2 Doctor Dropdown** — `frontend/src/features/consultations/constants/consultation.constants.ts` (lines 210–211):
  * `two_dose_booster`: `'Two boosters — Day 0 & Day 3 (Standard WHO/DOH Re-exposure)'`
  * `single_booster`: `'One booster — Day 0 only (Re-exposure < 3 months)'`
* **Form 3 Vaccination Form** — `frontend/src/features/vaccinations/components/VaccinationRecordForm.tsx` (lines 1632–1635):
  * `single_booster` renders `['Day 0']`; `two_dose_booster` renders `['Day 0', 'Day 3']`.
* **Station 2 `LAST DOSE` Column** — `frontend/src/features/patients/pages/NursePatientListPage.tsx` (lines 330–338):
  * Only maps legacy `90 → Booster 1` and `365 → Booster 2`. Doctor-ordered boosters save `dose_number = 0` and `3`, so they always render as `Day 0 (Initial)` / `Day 3 (Dose 1)`.

### 2. Cross-Episode `latestTreatmentRecord` Ordering Bug
* **Backend** — `backend/app/Models/Patient.php` (`latestTreatmentRecord()`, lines 851–867):
  * Orders by `COALESCE(treatment_date, DATE(administered_at), DATE(created_at)) DESC` across **all** episodes without prioritizing the latest `bite_id` / `episode_number`.
  * If Episode 1 has a later `treatment_date` (e.g., `Dec 13, 2026`) than Episode 2's booster (`Dec 6, 2026`), `latest_treatment_record` returns **Episode 1's Day 7** instead of Episode 2's booster.
* **Frontend mismatch** — `frontend/src/features/patients/pages/NursePatientListPage.tsx` (lines 325, 388–403):
  * `LAST DOSE` column displays raw `patient.latest_treatment_record` (Episode 1's `Day 7`).
  * `STATUS` column uses `getCurrentEpisodeTreatmentRecord(patient)` (`station2FollowUpRouting.ts`, lines 221–235), which filters out Episode 1's record because `record.bite_id !== latestIncident.bite_id` → returns `null` → displays **`Ready for Dose 1 (Day 0) · Triage Completed`**.

### 3. `single_booster` & `two_dose_booster` Never Marked Completed in Station 2 & Other Tables
* **Station 2 Table** — `frontend/src/features/patients/pages/NursePatientListPage.tsx` (lines 405–419):
  ```ts
  const isPrimaryComplete = record.dose_number >= 7 && record.dose_number < 90;
  const isBoosterComplete = record.dose_number >= 365 || (record.dose_number >= 90 && !appt);
  ```
* **Station 2 Actions Column** — `frontend/src/features/patients/utils/station2FollowUpRouting.ts` (`resolveStation2ActionState`, lines 256–277):
  * Uses the exact same legacy `dose_number >= 7` / `>= 90` / `>= 365` check, so completed `single_booster` (`dose_number = 0`) and `two_dose_booster` (`dose_number = 3`) do not resolve to `series_completed`.
* **Patient Registration / All Patients Table** — `frontend/src/features/patients/pages/PatientListPage.tsx` (lines 1338–1348, 1465–1492):
  * Completed queue and administered summary map `0 → Day 0 (Initial) Done` and `3 → Day 3 Completed` (only `90/365` map to Booster 1/2), and read raw `latest_treatment_record` (affected by the cross-episode date bug).
* **Legacy Nurse Patient List** — `frontend/src/features/nurse/pages/NursePatientListPage.tsx` (lines 55–87):
  * Same raw `latest_treatment_record` + `Day 0 / Day 3` labeling instead of episode-aware `Booster 1 / Booster 2`.
* **Reports & Analytics** — `backend/app/Services/Reporting/EpisodeReportingStateResolver.php` (lines 141–156):
  * **Already clean** — evaluates `single_booster`, `two_dose_booster`, `full_pep`, and `no_vaccine` per episode.

---

## Fix Plan

### 1. Backend
* **`backend/app/Models/Patient.php` (`latestTreatmentRecord`) & `backend/app/Http/Controllers/Operations/AppointmentController.php` (`nursePatients`)**:
  * Ensure `biteIncidents` eager-loaded for Station 2 include `treatmentPlan` (`biteIncidents.treatmentPlan`) so the frontend knows `plan_type` (`single_booster`, `two_dose_booster`, `full_pep`, `no_vaccine`) and `status` (`completed`, `active`, etc.).
  * Ensure the latest-episode treatment record is not masked by an older episode with a later `treatment_date` (e.g., prioritize latest `bite_id` / `treatment_id` or expose current-episode latest dose).

### 2. Frontend — Booster Naming Alignment
* **`frontend/src/features/consultations/constants/consultation.constants.ts`**:
  * Update Form 2 options to clearly reference **Booster 1** / **Booster 2**:
    * `two_dose_booster`: `'Two boosters — Booster 1 (Day 0) & Booster 2 (Day 3) (Standard WHO/DOH Re-exposure)'`
    * `single_booster`: `'One booster — Booster 1 (Day 0 only) (Re-exposure < 3 months)'`
* **`frontend/src/features/vaccinations/components/VaccinationRecordForm.tsx`**:
  * Display `Booster 1 (Day 0)` and `Booster 2 (Day 3)` labels when `doctorPlanType` is `single_booster` or `two_dose_booster` (while keeping underlying `dose_number = 0` and `3` intact for backend compatibility).
* **`frontend/src/features/patients/pages/NursePatientListPage.tsx`**:
  * In `getDoseStatus(patient)`, check whether the current episode is a booster plan (`single_booster`, `two_dose_booster`, or `episode_type === 're_exposure'`):
    * `dose_number = 0` → **`Booster 1`**
    * `dose_number = 3` → **`Booster 2`**
  * Use `getCurrentEpisodeTreatmentRecord(patient)` for the `LAST DOSE` column when a newer episode exists (or clearly label prior-episode dose if Episode 2 has no dose yet).

### 3. Frontend — Cross-Table Completion Status & Label Fixes
* **`frontend/src/features/patients/utils/station2FollowUpRouting.ts` (`resolveStation2ActionState`)**:
  * Add `treatment_plan?: { plan_type?: string | null } | null` to `Station2BiteIncident`.
  * Treat `latestIncident.status === 'completed'`, `planType === 'single_booster' && record.dose_number === 0`, and `planType === 'two_dose_booster' && record.dose_number >= 3` (with no active follow-up `appt`) as `series_completed`.
* **`frontend/src/features/patients/pages/NursePatientListPage.tsx` (`getVaccinationStatus`)**:
  * Check `latestIncident = getLatestBiteIncident(patient)` and its `treatment_plan?.plan_type`:
    * If `latestIncident.status === 'completed'` and no active follow-up `appt`:
      * If booster plan (`single_booster`, `two_dose_booster`, or `episode_type === 're_exposure'`) → **`Booster Complete`** (`Booster Series Done`).
      * Otherwise → **`Completed`** (`Primary Series Done`).
    * Also handle `planType === 'single_booster' && record.dose_number === 0 && !appt` → **`Booster Complete`**.
    * Also handle `planType === 'two_dose_booster' && record.dose_number >= 3 && !appt` → **`Booster Complete`**.
  * When `record === null` on a booster episode awaiting its first dose, show **`Ready for Booster 1`** instead of `Ready for Dose 1 (Day 0)`.
* **`frontend/src/features/patients/pages/PatientListPage.tsx` (lines 1338–1348, 1465–1492)**:
  * Check the latest episode's `treatment_plan?.plan_type` / `episode_type === 're_exposure'` so completed booster doses show **`Booster 1 Done` / `Booster 1 Completed`** (`dose_number = 0`) and **`Booster 2 Done` / `Booster 2 Completed`** (`dose_number = 3`) instead of `Day 0 (Initial) Done` / `Day 3 Completed`.
* **`frontend/src/features/nurse/pages/NursePatientListPage.tsx` (lines 55–87)**:
  * Align `doseLabel()` and `StatusBadge` to use the same episode-aware booster labels (`Booster 1` / `Booster 2`).

---

## Verification
* Add/update unit tests in `frontend/tests/registration/station2-followup-routing.spec.ts` covering:
  * Completed `single_booster` (`dose_number = 0`, `incident.status = 'completed'`, no next appt) → `Booster Complete` + `LAST DOSE: Booster 1`.
  * Completed `two_dose_booster` (`dose_number = 3`, `incident.status = 'completed'`, no next appt) → `Booster Complete` + `LAST DOSE: Booster 2`.
  * Episode 2 booster with Episode 1 having a later `treatment_date` → does not leak Episode 1's `Day 7` into Episode 2's status.
