# Multi-Card Per Episode — Digital Vaccination Card Update Plan

## Goal
Upgrade the Mobile Digital Vaccination Card (`GET /api/mobile/patients/{id}/vaccination-card` and `DigitalVaccinationCardSheet`) so patients with multiple bite episodes (e.g. Episode 1 Primary PEP + Episode 2 Re-exposure) see **one isolated vaccination card per episode** instead of a single merged card.

---

## 1. Backend Changes — `MobileVaccinationCardService`
**File:** `backend/app/Services/MobileVaccinationCardService.php`

### 1.1 Per-Episode Card Builder
* Fetch all non-voided `BiteIncident` records for the patient ordered newest → oldest (`orderByDesc('episode_number')`, `orderByDesc('bite_date')`, `orderByDesc('bite_id')`), eager-loading `treatmentPlan`.
* Extract a helper `buildEpisodeCard(Patient $patientObj, ?BiteIncident $incident, ?Clinic $clinic)` that scopes all clinical data strictly to `$incident->bite_id`:
  * `treatmentRecords` (`where('bite_id', $incident->bite_id)`)
  * `appointments` (`where('bite_id', $incident->bite_id)`)
  * `TagoloanTreatmentCard` (`where('bite_id', $incident->bite_id)`)
  * `TreatmentPlan` (`$incident->treatmentPlan`)
  * Per-episode referral slip (if `$incident->isTransferredOut()`).
* For legacy single-episode or unlinked records (`bite_id = null`), fall back gracefully to patient-level records when `$incidents->isEmpty()`.

### 1.2 Dose Schedule & Naming by Doctor-Approved `TreatmentPlan`
Drive each episode's dose slots and labels from `$incident->treatmentPlan?->plan_type` (and `$incident->isReExposure()`):

| Plan Type | Dose Numbers | Displayed Dose Labels | Notes |
| --- | --- | --- | --- |
| `full_pep` (default) | `[0, 3, 7]` (+ `28` if recorded) | **Day 0**, **Day 3**, **Day 7** (+ **Day 28**) | Standard primary PEP |
| `two_dose_booster` | `[0, 3]` | **Booster 1** (Day 0), **Booster 2** (Day 3) | Re-exposure 2-dose booster |
| `single_booster` | `[0]` | **Booster 1** (Day 0) | Re-exposure 1-dose booster |
| `no_vaccine` | `[]` | *(none)* | Status `COMPLETED`, label `No vaccine required` |

### 1.3 Response Payload Shape (Backward-Compatible)
Keep all existing top-level keys (`clinic`, `patient`, `card`, `card_token`, `qr_payload`, `status`, `has_booster`, `progress`, `doses`, `referral`, `referrals`) populated from the **latest episode** so older clients and existing tests continue working without breaking.

Add a new top-level `episodes` array:
```json
{
  "episodes": [
    {
      "bite_id": 22,
      "episode_number": 2,
      "episode_type": "re_exposure",
      "episode_label": "Episode 2 · Re-exposure",
      "plan_type": "two_dose_booster",
      "status": "ACTIVE",
      "has_booster": true,
      "card": {
        "registry_no": "...",
        "hospital_no": "...",
        "exposure_category": "II",
        "animal_type": "Dog",
        "date_of_exposure": "December 6, 2026",
        "date_treatment_started": "December 6, 2026",
        "place_of_exposure": "..."
      },
      "progress": {
        "completed_doses": 1,
        "total_doses": 2,
        "dose_label": "1 of 2 doses",
        "next_dose": {
          "name": "Booster 2",
          "scheduled_date": "2026-12-09",
          "due_text": "Due in 3 days"
        },
        "has_booster": true
      },
      "doses": [
        { "period": "Booster 1", "dose_number": 0, "status": "completed", "..." : "..." },
        { "period": "Booster 2", "dose_number": 3, "status": "scheduled", "..." : "..." }
      ],
      "referral": null
    }
  ]
}
```

---

## 2. Mobile Changes — `DigitalVaccinationCardSheet`
**File:** `mobile/lib/widgets/vaccination/digital_vaccination_card.dart`

* Read `widget.cardData['episodes']` (defaulting to a single-item list synthesized from top-level `widget.cardData` if `episodes` is absent/empty).
* Track `_selectedEpisodeIndex` (default `0`, i.e., latest episode).
* When `episodes.length > 1`, render a compact horizontal **Episode Selector** chip/pill bar above the card stack:
  * Example chips: `Ep 2 · Re-exposure` (Active) | `Ep 1 · Primary PEP` (Completed).
  * Selecting an episode switches the active card data fed into the existing swipeable/flippable card stack (**Official Card Front/Back**, **Dose History Front/Back**, and **Referral Slip** if that episode was transferred out) and resets flip/page state cleanly.
* Display the episode badge/label on the card header so patients and clinic staff can distinguish Episode 1 vs. Episode 2 at a glance.

---

## 3. Verification & Tests

1. **Backend (`backend/tests/Feature/MobilePatientWorkflowTest.php`)**
   * Patient with **Episode 1** (completed 3-dose `full_pep`: Day 0, Day 3, Day 7) and **Episode 2** (`two_dose_booster`: Day 0 completed, Day 3 scheduled):
     * `episodes` contains 2 entries ordered newest → oldest.
     * Episode 2 doses are labeled **Booster 1** (completed) and **Booster 2** (scheduled), `progress.total_doses = 2`.
     * Episode 1 doses remain **Day 0**, **Day 3**, **Day 7** (all completed), completely isolated from Episode 2.
   * Patient with `single_booster` plan:
     * Single dose labeled **Booster 1**, `progress.total_doses = 1`.
   * Patient with `no_vaccine` plan:
     * 0 doses, `status = COMPLETED`, `dose_label = No vaccine required`.
2. **Mobile (`mobile/test/digital_vaccination_card_test.dart` or `mobile/test/booster_validation_and_card_test.dart`)**
   * Multi-episode payload renders the Episode Selector chips and switches the displayed card doses (`Booster 1` / `Booster 2` vs `Day 0` / `Day 3` / `Day 7`) when tapped.
   * Single-episode payload hides the Episode Selector and renders unchanged.
