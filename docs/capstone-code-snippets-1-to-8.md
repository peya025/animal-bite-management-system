# Implementation and Core Source Code Snippets (Figures 4.1 – 4.8)

## Overview

The Animal Bite Management System is architected across three primary layers: a **Laravel REST API backend** handling clinical business rules, inventory integrity, surveillance analytics, and security; a **React web portal** for clinic staff (registration, triage/doctor, treatment nurses, and administrators); and a **Flutter mobile application** for patients. Rather than listing routine Create-Read-Update-Delete (CRUD) operations, the following eight source code snippets highlight the system's core clinical safety guardrails, concurrency controls, scheduling and surveillance algorithms, reporting accuracy, and access security.

| Figure | Module / Feature | Source File | Primary Defense Highlight |
| :--- | :--- | :--- | :--- |
| **Figure 4.1** | Weight-Based HRIG/ERIG Dose Guardrail & Wastage Tracking | `ProphylaxisService.php` | Enforces WHO/DOH clinical safety limits & single-patient RIG wastage tracking |
| **Figure 4.2** | Concurrency-Safe Open-Vial & FEFO Vaccine Deduction | `VaccineInventoryUsageService.php` | Prevents race conditions using DB row locks & enforces open-vial reuse |
| **Figure 4.3** | Holiday & Clinic-Closure Aware Follow-Up Scheduling | `ClinicScheduleService.php` | Automatically adjusts PEP Day 3/7/14/28 dates around holidays & closures |
| **Figure 4.4** | Rabies Surveillance & Outbreak Threshold Evaluator | `SurveillanceThresholdEvaluator.php` | Compares weekly bite incidents against a 30-day baseline to flag hotspots |
| **Figure 4.5** | Priority-Aware Multi-Station Queueing & Auto-Expiration | `QueueService.php` | Implements Philippine priority-lane rules & end-of-day ticket cleanup |
| **Figure 4.6** | Automated Reminder Clinical Eligibility Guard | `AppointmentReminderService.php` | Prevents inappropriate SMS/push/email reminders for transferred or ineligible cases |
| **Figure 4.7** | Cutoff-Bounded DOH / Clinic Outcome Verification | `TreatmentOutcomeResolver.php` | Filters out voided, unadministered, and unverified records for accurate reporting |
| **Figure 4.8** | Role-Based Access Control (RBAC) Middleware | `CheckRole.php` | Enforces station-level authorization & protects patient medical records |

---

## Figure 4.1: Weight-Based HRIG/ERIG Clinical Guardrails and Automatic Wastage Tracking

**Source:** `backend/app/Services/ProphylaxisService.php` (Lines 279–306 and 350–418)

### Part A: Clinical Safety Validation (Lines 279–306)

```php
if ($group === 'rig') {
    $category = $incident->severity;
    $immuneException = ($orders['rig_indication'] ?? '') === 'immunocompromised';
    if (!in_array($category, $immuneException ? ['moderate', 'severe'] : ['severe'], true)) {
        $this->fail('RIG requires verified Category III exposure, or Category II/III with a documented immunocompromised indication.');
    }
    if ($incident->is_previously_vaccinated && !$immuneException) {
        $this->fail('RIG is not indicated for previously immunized patients without a documented immunocompromised assessment.');
    }
    $firstVaccine = TreatmentRecord::where('clinic_id', $incident->clinic_id)
        ->where('patient_id', $incident->patient_id)->where('bite_id', $incident->bite_id)
        ->whereIn('dose_number', [0, 3, 7, 14, 21, 28, 90, 365])
        ->where('status', 'completed')->whereNotNull('treatment_date')->live()->min('treatment_date');
    if (!$firstVaccine) {
        $this->fail('Record the first rabies vaccine (including a verified external dose) before or together with RIG.');
    }
    $start = Carbon::parse($firstVaccine)->startOfDay();
    if ($date->lt($start) || $date->gt($start->copy()->addDays(7))) {
        $this->fail('RIG must be administered from day 0 through day 7 after the first rabies vaccine, not after day 7.');
    }
    $iuPerKg = self::isHrigBrand($medication) ? 20 : 40;
    $maximum = (float) $orders['rig_weight_kg'] * $iuPerKg;
    if (empty($item['dose_iu']) || (float) $item['dose_iu'] > $maximum + 0.001) {
        $this->fail("{$medication} requires a dose in IU no greater than the weight-based maximum of {$maximum} IU.");
    }
    if (($item['route'] ?? 'wound_infiltration') !== 'wound_infiltration') {
        $this->fail('RIG must be documented as wound infiltration.');
    }
}
```

### Part B: Dosage Conversion and Automatic Single-Patient Wastage Recording (Lines 350–418)

```php
if ($isRig && $doseIU !== null && (float) $doseIU > 0) {
    $isHrig = self::isHrigBrand($medication) || self::isHrigBrand((string) $batch->vaccine_type);
    $vialVolumeMl = ($preset && $preset->vial_volume_ml !== null && (float) $preset->vial_volume_ml > 0)
        ? (float) $preset->vial_volume_ml
        : ($isHrig ? 2.0 : 5.0);
    $iuPerMl = ($preset && $preset->iu_per_ml !== null && (float) $preset->iu_per_ml > 0)
        ? (float) $preset->iu_per_ml
        : ($isHrig ? 150.0 : 200.0);

    $rigUsedMl = round((float) $doseIU / $iuPerMl, 2);
    $rigOpenedMl = round($unitsUsed * $vialVolumeMl, 2);
    $rigOpenedIu = round($rigOpenedMl * $iuPerMl, 2);
    $rigWastedMl = round(max(0.0, $rigOpenedMl - $rigUsedMl), 2);
    $rigWastedIu = round(max(0.0, $rigOpenedIu - (float) $doseIU), 2);
}

// Deduct whole opened vials from inventory and log unused single-patient remainder
if ($isRig && $rigWastedMl > 0.01) {
    \App\Models\VaccineVialWastage::create([
        'clinic_id'          => $incident->clinic_id,
        'inventory_id'       => $batch->inventory_id,
        'vaccine_type'       => $batch->vaccine_type,
        'batch_number'       => $batch->batch_number,
        'portions_discarded' => 0,
        'wasted_ml'          => $rigWastedMl,
        'wasted_iu'          => $rigWastedIu,
        'reason'             => "Unused RIG remainder after weight-based administration ({$rigUsedMl} mL used / {$rigOpenedMl} mL opened from {$unitsUsed} vial(s); {$rigWastedMl} mL / {$rigWastedIu} IU discarded per single-patient RIG protocol)",
        'disposed_at'        => now(),
        'disposed_by'        => $userId,
    ]);
}
```

### Explanation
This module enforces World Health Organization (WHO) and Department of Health (DOH) clinical protocols for Rabies Immunoglobulin (HRIG/ERIG) administration directly at the server layer. In manual clinic workflows, miscalculating weight-based dosages or administering RIG outside the 7-day window after the Day 0 vaccine poses serious patient safety risks, while unrecorded leftover vial volume leads to inventory discrepancies. The code blocks invalid administrations (non-Category III exposures without immunocompromised exception, previously vaccinated patients, late administration past Day 7, and doses exceeding `20 IU/kg` for HRIG or `40 IU/kg` for ERIG) and automatically separates the actual administered volume from the discarded single-patient remainder in `vaccine_vial_wastages`.

---

## Figure 4.2: Concurrency-Safe Open-Vial Reuse and FEFO Multi-Dose Vaccine Deduction

**Source:** `backend/app/Services/VaccineInventoryUsageService.php` (Lines 105–145)

```php
public function administerDoseAutomated(
    int $clinicId,
    int $staffId,
    int $treatmentId,
    string $vaccineType
): array {
    return DB::transaction(function () use ($clinicId, $staffId, $treatmentId, $vaccineType) {
        // 1. Check for an active usable open physical vial (not expired, portions remaining)
        $openVial = VaccineVial::where('clinic_id', $clinicId)
            ->where('vaccine_type', $vaccineType)
            ->where('status', VaccineVial::STATUS_OPENED)
            ->whereRaw('(administered_portions + discarded_portions) < total_portions')
            ->where(function ($q) {
                $q->whereNull('use_by_at')->orWhere('use_by_at', '>', now());
            })
            ->whereHas('inventory', function ($q) {
                $q->whereNull('deleted_at')
                    ->where('status', '!=', 'expired')
                    ->where(function ($dq) {
                        $dq->whereNull('expiration_date')
                            ->orWhereDate('expiration_date', '>=', now()->toDateString());
                    });
            })
            ->orderByRaw('CASE WHEN use_by_at IS NULL THEN 1 ELSE 0 END ASC')
            ->orderBy('use_by_at', 'asc')
            ->orderBy('opened_at', 'asc')
            ->lockForUpdate()
            ->first();

        if ($openVial) {
            $batch = VaccineInventory::where('inventory_id', $openVial->inventory_id)
                ->lockForUpdate()
                ->firstOrFail();

            $totalPortions = max(1, (int) $openVial->total_portions);
            $newUsed       = (int) $openVial->administered_portions + 1;
            $remaining     = max(0, $totalPortions - $newUsed - (int) $openVial->discarded_portions);
            // Updates open vial state and records portion usage...
```

### Explanation
This service automates multi-dose anti-rabies vaccine (ARV) stock deduction during busy clinic hours when multiple nurses administer doses simultaneously. Without pessimistic locking, concurrent requests can cause race conditions, double-deductions, or premature opening of sealed vials. By wrapping the query in `DB::transaction()` with `lockForUpdate()`, the algorithm safely prioritizes any active, unexpired open vial with remaining portions (ordered by earliest `use_by_at` window) before opening a new sealed vial from the earliest-expiring batch (FEFO/FIFO), guaranteeing stock accuracy and minimizing vaccine wastage.

---

## Figure 4.3: Holiday and Clinic-Closure Aware PEP Follow-Up Date Resolution

**Source:** `backend/app/Services/ClinicScheduleService.php` (Lines 137–186)

```php
public function resolveScheduleDate(int $clinicId, Carbon $idealDate, int $doseNumber = 3): array
{
    $clinic = Clinic::find($clinicId);
    $policy = $clinic?->schedule_drift_policy ?? 'forward_only';
    $maxBackwardDays = $clinic?->backward_max_days ?? 1;

    // 1. If ideal date is already open, zero drift
    if ($this->isDateOpen($clinicId, $idealDate)) {
        return [
            'scheduled_date' => $idealDate->copy(),
            'ideal_date' => $idealDate->copy(),
            'drift_days' => 0,
            'adjustment_reason' => null,
            'is_open' => true,
            'drift_policy' => $policy,
        ];
    }

    // 2. Resolve open date based on configured drift policy
    $resolvedDate = null;
    $closureReason = $this->getClosureReason($clinicId, $idealDate);

    switch ($policy) {
        case 'nearest':
            $resolvedDate = $this->findNearestOpenDate($clinicId, $idealDate);
            break;

        case 'backward_within_N_days':
            $resolvedDate = $this->findBackwardWithinNDays($clinicId, $idealDate, $maxBackwardDays);
            break;

        case 'forward_only':
        default:
            $resolvedDate = $this->findNextOpenDate($clinicId, $idealDate);
            break;
    }

    $driftDays = (int) $idealDate->diffInDays($resolvedDate, false);
    $driftText = $driftDays > 0 ? "+{$driftDays}d" : ($driftDays < 0 ? "{$driftDays}d" : "0d");
    $adjustmentReason = "{$closureReason} (Moved {$driftText} to " . $resolvedDate->format('D, M j, Y') . ")";

    return [
        'scheduled_date' => $resolvedDate,
        'ideal_date' => $idealDate->copy(),
        'drift_days' => $driftDays,
        'adjustment_reason' => $adjustmentReason,
        'is_open' => true,
        'drift_policy' => $policy,
    ];
}
```

### Explanation
Post-Exposure Prophylaxis (PEP) requires strict follow-up visits on Days 3, 7, 14, and 28, which frequently collide with weekends, clinic closures, or Philippine regular holidays. This scheduling algorithm evaluates whether the ideal WHO/DOH follow-up date is open; if closed, it automatically resolves the nearest valid clinic operating day according to the clinic's configured drift policy (`forward_only`, `nearest`, or `backward_within_N_days`). It also preserves both the `ideal_date` and `scheduled_date` alongside the exact `drift_days` and `adjustment_reason`, ensuring transparent clinical documentation and preventing patients from arriving at a closed facility.

---

## Figure 4.4: Rabies Surveillance and Barangay Outbreak Threshold Evaluator

**Source:** `backend/app/Services/Surveillance/SurveillanceThresholdEvaluator.php` (Lines 5–20)

```php
class SurveillanceThresholdEvaluator
{
    public function evaluate(int $current, int $categoryIII, int $baseline, bool $coverage, array $rules): array
    {
        $weekly = $baseline * 7 / 30;
        $ratio = $coverage && $weekly > 0 ? $current / $weekly : null;
        $priority = null;
        if ($current >= $rules['priority_min_incidents'] || $categoryIII >= $rules['priority_min_finalized_category_iii']) {
            $priority = 'priority_review';
        } elseif ($current >= $rules['trend_min_incidents'] && $ratio !== null && $ratio >= $rules['trend_ratio']) {
            $priority = 'trend_for_review';
        }
        return [
            'priority' => $priority,
            'baseline_weekly_average' => $weekly,
            'ratio' => $ratio,
            'baseline_adequate' => $coverage,
            'ratio_unavailable_reason' => !$coverage ? 'coverage_not_confirmed' : ($baseline === 0 ? 'zero_baseline' : null),
        ];
    }
}
```

### Explanation
This pure decision-logic class powers the system's epidemiological surveillance dashboard to detect emerging barangay-level rabies hotspots early. Instead of relying on raw incident counts that can be misleading without historical context, the evaluator normalizes the 30-day historical baseline into a weekly average (`baseline * 7 / 30`) and computes the spike ratio against current weekly incidents. Barangays exceeding absolute incident or finalized Category III thresholds are escalated to `priority_review`, while statistically elevated spikes with adequate baseline coverage are flagged as `trend_for_review`, helping local health authorities prioritize vaccination drives and community advisories.

---

## Figure 4.5: Priority-Aware Multi-Station Queue Ordering and Automatic Expiration

**Source:** `backend/app/Services/QueueService.php` (Lines 21–34 and 98–121)

```php
const MAIN_STATUSES   = ['waiting', 'called', 'in_consultation', 'serving'];
const SECOND_STATUSES = ['second_chance', 'final_recall'];

// Priority order for category-based sorting (lower = higher priority)
const CATEGORY_ORDER = [
    'priority'       => 1,
    'senior_citizen' => 2,
    'pwd'            => 2,
    'pregnant'       => 2,
    'appointment'    => 3,
    'regular'        => 4,
];

public function expireStaleTickets(int $clinicId, string $date): int
{
    $staleStatuses = array_merge(self::MAIN_STATUSES, self::SECOND_STATUSES);

    $staleTickets = Queue::where('clinic_id', $clinicId)
        ->where('queue_date', '<', $date)
        ->whereIn('status', $staleStatuses)
        ->whereNull('deleted_at')
        ->get();

    $count = 0;
    foreach ($staleTickets as $ticket) {
        $ticket->update([
            'status'             => 'no_response',
            'no_response_at'     => now(),
            'consultation_notes' => 'Auto-expired: patient did not complete visit before clinic closed',
        ]);
        $this->logHistory($ticket, 'auto_expired', 'no_response', null,
            'Auto-expired at end of clinic day');
        $count++;
    }

    return $count;
}
```

### Explanation
Public Animal Bite Treatment Centers (ABTCs) handle high daily patient volumes and are legally required under Philippine priority-lane mandates to accommodate senior citizens, persons with disabilities (PWDs), and pregnant patients ahead of regular walk-ins. `QueueService` enforces deterministic category-based priority ordering across clinic stations (`priority` → `senior_citizen`/`pwd`/`pregnant` → `appointment` → `regular`). Additionally, `expireStaleTickets()` automatically transitions unserved tickets from previous clinic days to `no_response` with a recorded audit trail in `queue_histories`, keeping each day's live queue board clean without deleting historical records.

---

## Figure 4.6: Clinical Eligibility Guard for Automated Follow-Up Reminders

**Source:** `backend/app/Services/AppointmentReminderService.php` (Lines 66–112)

```php
public function isEpisodeIneligible(?BiteIncident $incident): bool
{
    if (! $incident) {
        return false;
    }

    if ($incident->isTransferredOut()) {
        return true;
    }

    if (in_array((string) $incident->status, self::INELIGIBLE_EPISODE_STATUSES, true)) {
        return true;
    }

    $incident->loadMissing('treatmentPlan');
    if (! $this->hasApprovedPepPlan($incident->treatmentPlan)) {
        return true;
    }

    $referralRecords = TreatmentRecord::where('clinic_id', $incident->clinic_id)
        ->where('patient_id', $incident->patient_id)
        ->where('bite_id', $incident->bite_id)
        ->whereNull('voided_at')
        ->where(function ($query): void {
            $query->where('outcome', 'Transferred/Referred')
                ->orWhereNotNull('referred_to');
        })
        ->get(['outcome', 'referred_to', 'actions_taken']);

    foreach ($referralRecords as $record) {
        if ($this->isBlockingReferralRecord($record)) {
            return true;
        }
    }

    return false;
}

private function hasApprovedPepPlan(?TreatmentPlan $plan): bool
{
    if (! $plan || in_array((string) $plan->status, self::INELIGIBLE_PLAN_STATUSES, true)) {
        return false;
    }

    return $plan->status === 'approved'
        && in_array((string) $plan->plan_type, self::ELIGIBLE_PEP_PLAN_TYPES, true);
}
```

### Explanation
Automated SMS, email, and push reminders improve PEP completion rates, but naive reminder jobs can send distressing or confusing messages to patients who have already been transferred out, referred externally, archived, or marked deceased. Before dispatching any scheduled notification, `isEpisodeIneligible()` verifies the bite episode's clinical status, confirms the existence of an approved PEP treatment plan, and inspects non-voided treatment records for blocking external referrals. This ensures that automated clinic communications remain clinically appropriate, respectful, and cost-efficient.

---

## Figure 4.7: Cutoff-Bounded Treatment Outcome Verification for DOH Reporting

**Source:** `backend/app/Services/Reporting/TreatmentOutcomeResolver.php` (Lines 38–79)

```php
public function qualifyingVaccineRecords(BiteIncident $incident, CarbonInterface|string|null $cutoff = null): Collection
{
    $cutoffEnd = $this->resolveCutoff($cutoff);
    $records = $this->episodeRecords($incident);

    return $records->filter(function (TreatmentRecord $record) use ($incident, $cutoffEnd) {
        if ($record->voided_at !== null) {
            return false;
        }

        if ($record->dose_number === null || (int) $record->dose_number < 0 || (int) $record->dose_number >= 200) {
            return false;
        }

        $status = strtolower(trim((string) ($record->status ?? '')));
        if (in_array($status, ['scheduled', 'cancelled', 'missed', 'rescheduled'], true)) {
            return false;
        }

        $outcome = strtolower(trim((string) ($record->outcome ?? '')));
        if ($outcome === 'not_administered') {
            return false;
        }

        $hasEvidence = in_array($status, ['completed', 'administered'], true)
            || $record->treatment_date !== null
            || $record->administered_at !== null;
        if (!$hasEvidence) {
            return false;
        }

        if (!$this->isRecordWithinCutoff($record, $cutoffEnd)) {
            return false;
        }

        if ((bool) ($record->is_external ?? false)) {
            return $this->isVerifiedExternalRecord($incident, $record, $cutoffEnd);
        }

        return true;
    })->values();
}
```

### Explanation
Generating reliable monthly and quarterly DOH Animal Bite Reports requires strictly distinguishing between *scheduled* appointments and *actually administered* vaccine doses within a specific reporting period. `TreatmentOutcomeResolver` filters each patient episode's records against a date cutoff, excluding voided entries, non-vaccine prophylaxis markers, missed/cancelled visits, and unverified external doses. This guarantees that reported PEP completion rates, defaulter counts, and cohort metrics are mathematically defensible and audit-ready.

---

## Figure 4.8: Role-Based Access Control (RBAC) Middleware

**Source:** `backend/app/Http/Middleware/CheckRole.php` (Lines 16–74)

```php
public function handle(Request $request, Closure $next, string ...$roles): Response
{
    $user = $request->user();
    if (!$user) {
        return response()->json(['message' => 'Unauthenticated'], 401);
    }

    if (!$user instanceof \App\Models\User) {
        return response()->json([
            'message' => 'Unauthorized. This action requires ' . implode(' or ', $roles) . ' role.',
        ], 403);
    }

    $userDirectRole = $user->role;
    $userAssignedRoles = $user->relationLoaded('roles')
        ? $user->roles->pluck('slug')->toArray()
        : $user->roles()->pluck('slug')->toArray();
    $allUserRoles = array_filter(array_unique(array_merge([$userDirectRole], $userAssignedRoles)));

    // Station-aware role aliases (nursing, admin, registration, triage/doctor)
    if (in_array('nurse', $roles) || in_array('treatment', $roles) || in_array('intake_nurse', $roles) || in_array('follow_up_nurse', $roles)) {
        if ($user->isNursing()) {
            return $next($request);
        }
    }
    if (in_array('admin', $roles) && ($user->isAdmin() || in_array('clinic_admin', $allUserRoles))) {
        return $next($request);
    }
    if (in_array('registration', $roles) || in_array('receptionist', $roles)) {
        if ($user->isRegistration() || in_array('receptionist', $allUserRoles) || in_array('registration', $allUserRoles)) {
            return $next($request);
        }
    }
    if (in_array('triage', $roles) || in_array('doctor', $roles)) {
        if ($user->isTriage() || in_array('doctor', $allUserRoles) || in_array('triage', $allUserRoles)) {
            return $next($request);
        }
    }

    foreach ($roles as $r) {
        if (in_array($r, $allUserRoles)) {
            return $next($request);
        }
    }

    return response()->json([
        'message' => 'Unauthorized. This action requires ' . implode(' or ', $roles) . ' role.',
    ], 403);
}
```

### Explanation
To comply with the Philippine Data Privacy Act of 2012 (RA 10173) and enforce clinical separation of duties, sensitive medical endpoints must never rely solely on frontend menu hiding. The `CheckRole` middleware intercepts every protected API request on the server, verifies that the authenticated actor is an authorized staff `User` (blocking patient tokens from staff routes), and validates their assigned clinic roles against station-specific permissions (`admin`, `registration`, `triage`/`doctor`, and `nurse`/`treatment`). Any unauthorized attempt is immediately rejected with an HTTP `403 Forbidden` response.
