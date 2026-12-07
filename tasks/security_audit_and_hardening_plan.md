# Security Audit & Hardening Plan — Animal Bite Management System (ABCare)

**Date:** 2026-11-30  
**Scope:** Backend API (Laravel / Sanctum), Web Frontend (React / TypeScript), Multi-Tenant Clinic Isolation, Print Templates (Blade), and Production Deployment Configuration.

---

## 1. Executive Summary

An initial codebase security audit confirmed that ABCare already enforces strong foundational security controls—including Sanctum token authentication, staff/patient guard separation, route-level RBAC middleware, fail-closed CORS, strict `$fillable` mass-assignment allowlists, parameterized Eloquent queries, concurrency locking (`lockForUpdate`), and an immutable `audit_logs` trail.

This plan documents the verified baseline, tracks remaining **Medium / Low** hardening items discovered during the scan, and establishes a step-by-step verification and production-readiness checklist.

---

## 2. Verified Baseline Controls (Current Strengths)

| Security Domain | Implemented Control | Key Evidence |
| :--- | :--- | :--- |
| **Authentication** | Laravel Sanctum (`auth:sanctum`), active-account enforcement (`active.user`), separate guards for Staff (`EnsureStaffAccount`) vs. Mobile Patients (`patient.account`) | `backend/routes/api.php` |
| **Brute-Force Protection** | Rate limiting (`throttle`) on login (`throttle:login`), password reset (`throttle:password-reset`), invitation activation (`throttle:invite-activation`), and public clinic setup (`throttle:5,60`) | `backend/routes/api.php` |
| **Authorization (RBAC)** | Role-based middleware (`role:admin`, `role:developer`, `role:triage`, `role:treatment`, `role:registration`) on backend routes + `<ProtectedRoute>` and `canUserAccessRoute()` on frontend | `backend/routes/api.php`, `frontend/src/App.tsx`, `frontend/src/shared/utils/accessControl.ts` |
| **Multi-Tenant Isolation** | Clinic-scoped queries (`where('clinic_id', $user->clinic_id)`) across clinical, inventory, queue, and notification services | `backend/app/Services/**` |
| **CORS Policy** | Fail-closed origin allowlist driven strictly by `FRONTEND_URL` / `FRONTEND_URL_ALT` | `backend/config/cors.php` |
| **Mass Assignment** | Zero models use `$guarded = []`; all models define explicit `$fillable` arrays + Laravel `FormRequest` validation | `backend/app/Models/**`, `backend/app/Http/Requests/**` |
| **Concurrency & Integrity** | `DB::transaction()` + `lockForUpdate()` on vaccine stock deduction, open-vial usage, and re-exposure episode creation | `VaccineInventoryUsageService.php`, `ProphylaxisService.php`, `BiteCaseService.php` |
| **Accountability** | Before/after diff logging in `audit_logs` (logins, voids, stock deductions, payments, config changes, signatures) + `queue_histories` | `AuditLogger.php`, `AuditMiddleware.php` |

---

## 3. Prioritized Hardening Plan

### Phase 1 — XSS Prevention & Print Template Hardening *(Priority: Medium)*
**Why:** Because SPA auth tokens are stored client-side, preventing any Stored or Reflected XSS is critical to protecting staff sessions.

- [x] **1.1 Sanitize `dangerouslySetInnerHTML` in Report Print Modals**
  - **Targets:**
    - `frontend/src/features/reports/pages/ReportsDashboardPage.tsx` (line ~986: `dangerouslySetInnerHTML={{ __html: html }}`)
    - `frontend/src/features/reports/pages/TreatmentNurseReportsPage.tsx` (line ~3259: `dangerouslySetInnerHTML={{ __html: printHtml }}`)
  - **Action:** Install and apply `dompurify` (`DOMPurify.sanitize(html)`) OR enforce a strict `escapeHtml()` helper on every interpolated patient/clinic/vaccine/remarks field before HTML assembly.
  - **Test:** Verify a patient name or remarks containing `<img src=x onerror=alert(1)>` renders as literal text and never executes in print preview.

- [x] **1.2 Audit Unescaped Blade Directives (`{!! ... !!}`)**
  - **Targets:** `backend/resources/views/prints/*.blade.php` (`patient-enrolment.blade.php`, `patient-form2.blade.php`, `patient-form3.blade.php`, treatment card views).
  - **Action:** Confirm every `{!! ... !!}` only outputs static/trusted checkbox SVG/HTML helpers (`$chkBox(...)`) and that **100% of user/patient/clinical data** uses escaped `{{ ... }}` output.

- [x] **1.3 Security Response Headers**
  - **Targets:** `frontend/vercel.json` and backend HTTP security headers middleware.
  - **Action:** Ensure `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` (or `SAMEORIGIN` for print iframes), `Referrer-Policy: strict-origin-when-cross-origin`, and a baseline `Content-Security-Policy` header are configured for production.

---

### Phase 2 — SQL & Input Defense-in-Depth *(Priority: Low)*
- [x] **2.1 Strict Identifier Whitelisting in Developer DB Explorer**
  - **Target:** `backend/app/Services/Developer/DeveloperDatabaseExplorerService.php` (lines ~41, 50, 93, 106).
  - **Action:** In addition to `Schema::hasTable($tableName)` and `role:developer` middleware, add `if (!preg_match('/^[a-zA-Z0-9_]+$/', $tableName)) { return null; }` before `PRAGMA table_info` / `DESCRIBE`.

- [x] **2.2 Audit Raw Query Expressions**
  - **Action:** Review remaining `whereRaw` / `orderByRaw` calls in `backend/app/` to ensure zero direct user-input string interpolation exists (all values passed via `?` bindings or strict allowlist `match`/`in_array`).

---

### Phase 3 — Authorization, RBAC & Multi-Tenant IDOR Audit *(Priority: High for Verification)*
- [x] **3.1 Cross-Clinic Tenant Isolation Test Sweep**
  - Verify Clinic A users **cannot** read, update, print, check in, or void Clinic B records via manipulated IDs (`patient_id`, `bite_id`, `treatment_id`, `inventory_id`, `appointment_id`, `notification_id`, `queue_id`).
  - Confirm consistent `403` / `404` responses without leaking record existence across clinics.

- [x] **3.2 Role Escalation & Clinical Boundary Checks**
  - **Nurse (`treatment`)** cannot submit Form 2 prescriptions or alter doctor-prescribed RIG dose/batch (`ProphylaxisWorkflowTest`).
  - **Doctor (`triage`)** cannot access `/inventory` or mutate vaccine stock.
  - **Registration (`registration`)** cannot void treatment records, modify inventory stock, or update clinic module config.
  - **Mobile Patient (`patient.account`)** cannot access any staff `/api/*` endpoint (`EnsureStaffAccount`).

- [x] **3.3 Notification & Route Permission Consistency**
  - Keep `NotificationService::buildVisibleQueryForUser()`, `accessControl.ts`, and `notificationNavigation.ts` synchronized so no role receives a clickable notification that leads to an unauthorized route.

---

### Phase 4 — File Uploads, PHI Privacy & Dependency Audit *(Priority: Medium)*
- [x] **4.1 File Upload Hardening**
  - Audit staff e-signature uploads (`StaffSignatureService.php`) and referral photo uploads:
    - Enforce strict MIME type + extension allowlist (`image/png`, `image/jpeg`, `image/webp` — block `image/svg+xml` to prevent SVG XSS).
    - Enforce max file size limits (e.g., 2–5 MB).
    - Store sensitive files on private disk and serve only through authenticated, clinic-scoped controller routes.

- [x] **4.2 Dependency Vulnerability Scan**
  - Run `composer audit` in `backend/` and `npm audit --omit=dev` in `frontend/`.
  - Upgrade or patch any High/Critical CVEs and document accepted Low/dev-only advisories.

- [x] **4.3 Sensitive Data Redaction in Logs & API Responses**
  - Confirm `password`, `remember_token`, and secret keys are hidden on models (`$hidden`) and never written into `audit_logs.old_values` / `new_values` or Laravel error logs.

---

### Phase 5 — Production Deployment Checklist *(Priority: Critical Before Go-Live)*
- [ ] Set `APP_ENV=production` and `APP_DEBUG=false` in production `backend/.env` (prevent stack trace & env leaks).
- [ ] Verify unique, high-entropy `APP_KEY` and rotated third-party API keys (Brevo, Semaphore/Twilio, Firebase/Google SSO).
- [ ] Enforce HTTPS (`APP_URL=https://...`, `SESSION_SECURE_COOKIE=true`, HSTS header).
- [ ] Confirm `FRONTEND_URL` in production `.env` matches only the live frontend domain (no `*` wildcards or `localhost` origins).
- [x] Configure Sanctum token expiration (`config/sanctum.php` `'expiration' => ...`) so leaked tokens cannot remain valid indefinitely.
- [ ] Verify automated daily database backups and test restore procedure.
- [x] Confirm `backend/.env`, storage keys, and Firebase service account JSON files are excluded from git (`git status` / `.gitignore`).

---

## 4. Verification Commands & Acceptance Criteria

| Check | Command | Pass Criteria |
| :--- | :--- | :--- |
| **Frontend Type Safety** | `cd frontend && npx tsc --noEmit` | 0 TypeScript errors |
| **Frontend Dependency Audit** | `cd frontend && npm audit --omit=dev` | 0 Critical / High production vulnerabilities |
| **Backend Dependency Audit** | `cd backend && composer audit` | 0 Critical / High advisories |
| **RBAC & Prophylaxis Tests** | `cd backend && php artisan test tests/Feature/ProphylaxisWorkflowTest.php` | All tests pass |
| **Config & Auth Tests** | `cd backend && php artisan test tests/Feature/Clinic/ tests/Feature/Notification/NotificationCharacterizationTest.php` | All tests pass |
| **Manual XSS Smoke Test** | Save test patient/remarks with `<script>`/`<img onerror>` and open Form 1/2/3 & Reports print preview | Literal text rendered; zero script execution |

---

## 5. OWASP Top 10 Mapping (For Capstone Documentation / Defense)

| OWASP Risk | How ABCare Mitigates It |
| :--- | :--- |
| **A01: Broken Access Control** | Route-level `role:...` middleware, `EnsureStaffAccount` vs. `patient.account` guards, strict `clinic_id` tenant scoping, and frontend `<ProtectedRoute>` |
| **A02: Cryptographic Failures** | Bcrypt/Argon2 password hashing (`'password' => 'hashed'`), Sanctum hashed personal access tokens, HTTPS enforcement in production |
| **A03: Injection (SQL / XSS)** | Parameterized Eloquent/PDO queries, React auto-escaping, Blade `{{ }}` escaping + Phase 1 print-modal sanitization |
| **A04: Insecure Design** | Clinical safety guardrails (WHO/DOH RIG 20/40 IU/kg ceilings, 7-day window, single-patient wastage tracking, doctor-only prescribing) |
| **A05: Security Misconfiguration** | Fail-closed CORS (`cors.php`), production `.env` checklist (`APP_DEBUG=false`), explicit `$fillable` allowlists |
| **A07: Auth Failures** | Login/reset/invite rate throttling, active-user deactivation check (`active.user`), Google SSO verification |
| **A09: Logging & Monitoring** | Centralized `audit_logs` (who, what, before/after diff, IP, timestamp) viewable in Admin Staff Activity Monitor |
