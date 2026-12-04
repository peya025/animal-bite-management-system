<?php

use App\Http\Controllers\Admin\AuditLogController;
use App\Http\Controllers\Admin\ClinicModuleConfigController;
use App\Http\Controllers\Admin\ClinicResourceController;
use App\Http\Controllers\Admin\ClinicScheduleController;
use App\Http\Controllers\Admin\ClinicSetupController;
use App\Http\Controllers\Admin\UserController;
use App\Http\Controllers\Auth\AuthController;
use App\Http\Controllers\Auth\PatientAccessController;
use App\Http\Controllers\Auth\PatientInvitationController;
use App\Http\Controllers\Auth\StaffInvitationController;
use App\Http\Controllers\Auth\StaffSignatureController;
use App\Http\Controllers\Clinical\BiteCaseController;
use App\Http\Controllers\Clinical\BiteIncidentIntakeController;
use App\Http\Controllers\Clinical\BiteIntakeSchemaController;
use App\Http\Controllers\Clinical\EpisodeFollowupController;
use App\Http\Controllers\Clinical\PatientController;
use App\Http\Controllers\Clinical\RegistrationFeeController;
use App\Http\Controllers\Clinical\TagoloanTreatmentCardController;
use App\Http\Controllers\Clinical\TreatmentRecordController;
use App\Http\Controllers\Developer\AppointmentDiagnosticController;
use App\Http\Controllers\Inventory\VaccineInventoryController;
use App\Http\Controllers\Mobile\MobileAppointmentController;
use App\Http\Controllers\Mobile\MobileFormConfigurationController;
use App\Http\Controllers\Mobile\MobileClinicResourceController;
use App\Http\Controllers\Mobile\MobileHistoryController;
use App\Http\Controllers\Mobile\MobileLocationController;
use App\Http\Controllers\Mobile\MobileNotificationController;
use App\Http\Controllers\Mobile\MobileVaccinationCardController;
use App\Http\Controllers\Mobile\PatientAccountAuthController;
use App\Http\Controllers\Mobile\PatientDeviceTokenController;
use App\Http\Controllers\Mobile\PatientProfileController;
use App\Http\Controllers\Operations\AppointmentController;
use App\Http\Controllers\Operations\QueueController;
use App\Http\Controllers\Operations\VaccinationController;
use App\Http\Controllers\Operations\VaccinationJourneyController;
use App\Http\Controllers\Operations\VaccinationRecordController;
use App\Http\Controllers\Reports\PrintController;
use App\Http\Controllers\Reports\RegistrationReportController;
use App\Http\Controllers\Reports\ReportController;
use App\Http\Controllers\Settings\AnnouncementController;
use App\Http\Controllers\Settings\LandingPageSettingsController;
use App\Http\Controllers\Settings\NotificationController;
use App\Http\Controllers\Support\DeveloperDatabaseExplorerController;
use App\Http\Controllers\Support\PublicCommunityOverviewController;
use App\Http\Controllers\Support\PublicStorageController;
use App\Http\Middleware\EnsureStaffAccount;
use App\Models\Clinic;
use App\Models\OutboundMessage;
use App\Services\Messaging\DeliveryPolicy;
use App\Services\Messaging\SmtpEmailService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

// Public media / storage fallback route (works without symlink)
Route::get('/storage/{path}', [PublicStorageController::class, 'serve'])->where('path', '.*');

// Health check endpoint for deployment monitoring
Route::get('/health', function () {
    return response()->json([
        'status' => 'ok',
        'timestamp' => now()->toISOString(),
    ]);
});

// Diagnostic route is local/testing-only and requires the explicit developer flag.
if (app()->environment(['local', 'testing']) && config('app.developer_tools_enabled', false)) {
    // Test route - check if API is working
    Route::get('/test', function () {
        return response()->json([
            'message' => '✅ API is working!',
            'timestamp' => now(),
            'laravel_version' => app()->version(),
        ]);
    });
}

// Health check endpoint (Task 4f — used by Render health-check URL)
Route::get('/health', function () {
    return response()->json([
        'status' => 'ok',
        'timestamp' => now()->toISOString(),
    ]);
});

// Public routes
if (config('app.public_registration_enabled', false)) {
    Route::post('/register', [AuthController::class, 'register']);
}
Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:login');
// Tier 9 — Google OAuth SSO for clinical staff (public, token-based)
Route::post('/auth/google', [AuthController::class, 'googleLogin'])
    ->middleware('throttle:20,1');  // 20 attempts per minute
Route::get('/landing-page-settings', [LandingPageSettingsController::class, 'getSettings']);
Route::get('/public/vaccine-availability', [VaccineInventoryController::class, 'publicAvailability']);
Route::get('/public/announcements', [AnnouncementController::class, 'published']);
Route::get('/public/community-bite-overview', PublicCommunityOverviewController::class);
Route::middleware('throttle:60,1')->prefix('public/community-advisories')
    ->controller(\App\Http\Controllers\Support\PublicCommunityAdvisoryController::class)->group(function () {
        Route::get('/', 'index');
        Route::get('/{advisory}', 'show')->whereNumber('advisory');
    });

Route::middleware(['auth:sanctum', EnsureStaffAccount::class, 'active.user', 'role:admin,registration,triage,treatment,doctor,nurse,staff', 'throttle:60,1'])
    ->prefix('reports/surveillance')->controller(\App\Http\Controllers\Reports\SurveillanceSignalController::class)->group(function () {
        Route::get('/signals', 'index');
        Route::post('/evaluate', 'evaluate')->middleware('throttle:5,1');
        Route::post('/signals/{signal}/reviews', 'review')->whereNumber('signal');
        Route::get('/signals/{signal}/history', 'history')->whereNumber('signal');
        Route::get('/signals/{signal}/evidence', 'evidence')->whereNumber('signal');
    });

Route::middleware(['auth:sanctum', EnsureStaffAccount::class, 'active.user', 'throttle:60,1'])
    ->prefix('community-advisories')->controller(\App\Http\Controllers\CommunityAwareness\CommunityAdvisoryController::class)->group(function () {
        Route::get('/', 'index');
        Route::post('/', 'store');
        Route::get('/{advisory}/history', 'history')->whereNumber('advisory');
        Route::post('/{advisory}/{action}', 'transition')->whereNumber('advisory')
            ->where('action', 'edit|submit|approve|return|schedule|publish|withdraw');
    });

Route::middleware(['auth:sanctum', EnsureStaffAccount::class, 'active.user'])->prefix('announcements')->group(function () {
    Route::get('/', [AnnouncementController::class, 'index']);
    Route::post('/', [AnnouncementController::class, 'store']);
    Route::post('/{announcement}', [AnnouncementController::class, 'update']);
    Route::delete('/{announcement}', [AnnouncementController::class, 'destroy']);
});

// Form 1 Printout Route
// Form 1 Printout moved to authenticated group with PatientPolicy

// Public setup endpoints (no authentication required)
Route::post('/setup/initialize', [ClinicSetupController::class, 'initialize'])
    ->middleware(['throttle:5,60', 'public.setup']); // 5 attempts per 60 minutes
Route::get('/setup/check-needed', function () {
    return response()->json([
        'needs_setup' => Clinic::count() === 0,
    ]);
})->middleware('public.setup');

if (
    app()->environment(['local', 'testing']) &&
    config('app.developer_tools_enabled', false)
) {
    Route::middleware(['auth:sanctum', 'active.user', 'role:developer'])->group(function () {
        Route::post('/developer/landing-page-settings', [LandingPageSettingsController::class, 'updateSettings']);
        Route::put('/developer/landing-page-settings', [LandingPageSettingsController::class, 'updateSettings']);

        // Developer Database Explorer Routes (XAMPP / phpMyAdmin Style)
        Route::get('/developer/database/tables', [DeveloperDatabaseExplorerController::class, 'getTables']);
        Route::get('/developer/database/tables/{tableName}', [DeveloperDatabaseExplorerController::class, 'getTableDetails']);

        // Developer Appointment & Scheduling Bug Catcher / Diagnostics
        Route::get('/developer/diagnostics/appointments', [AppointmentDiagnosticController::class, 'scan']);
        Route::post('/developer/diagnostics/appointments/repair-all', [AppointmentDiagnosticController::class, 'repairAll']);
        Route::post('/developer/diagnostics/appointments/repair-single', [AppointmentDiagnosticController::class, 'repairSingle']);
    });
}

Route::prefix('mobile')->group(function () {
    Route::post('/register', [PatientAccountAuthController::class, 'register']);
    Route::post('/login', [PatientAccountAuthController::class, 'login'])->middleware('throttle:login');
    Route::post('/forgot-password', [PatientAccountAuthController::class, 'forgotPassword'])->middleware('throttle:password-reset');
    // Tier 9 — Google OAuth SSO for mobile patients
    Route::post('/auth/google', [PatientAccountAuthController::class, 'googleLogin'])
        ->middleware('throttle:20,1');
    Route::get('/schedule-summary', [ClinicScheduleController::class, 'getScheduleSummary']);
    Route::get('/clinic-resources', [MobileClinicResourceController::class, 'index']);
    Route::get('/clinic-faqs', [MobileClinicResourceController::class, 'faqs']);

    Route::middleware(['auth:sanctum', 'patient.account'])->group(function () {
        Route::get('/me', [PatientAccountAuthController::class, 'me']);
        Route::patch('/me', [PatientAccountAuthController::class, 'update']);
        Route::post('/change-password', [PatientAccountAuthController::class, 'changePassword']);
        Route::post('/logout-other-devices', [PatientAccountAuthController::class, 'logoutOtherDevices']);
        Route::delete('/me', [PatientAccountAuthController::class, 'deleteAccount']);
        Route::post('/logout', [PatientAccountAuthController::class, 'logout']);

        Route::get('/patients', [PatientProfileController::class, 'index']);
        Route::post('/patients/find-existing', [PatientProfileController::class, 'findExisting']);
        Route::post('/patients', [PatientProfileController::class, 'store']);
        Route::patch('/patients/{patient}', [PatientProfileController::class, 'update']);
        Route::get('/patients/{patient}/vaccination-card', [MobileVaccinationCardController::class, 'show']);

        Route::get('/locations/context', [MobileLocationController::class, 'context']);
        Route::get('/locations/provinces', [MobileLocationController::class, 'provinces']);
        Route::get('/locations/municipalities', [MobileLocationController::class, 'municipalities']);
        Route::get('/locations/barangays', [MobileLocationController::class, 'barangays']);
        Route::get('/bite-intake-schema', BiteIntakeSchemaController::class);
        Route::get('/form-configuration', MobileFormConfigurationController::class);

        Route::get('/appointments', [MobileAppointmentController::class, 'index']);
        Route::post('/appointments', [MobileAppointmentController::class, 'store']);
        Route::patch('/appointments/{appointment}/cancel', [MobileAppointmentController::class, 'cancel']);
        Route::put('/appointments/{appointment}/intake', [MobileAppointmentController::class, 'updateIntake']);

        Route::get('/history', [MobileHistoryController::class, 'index']);

        Route::get('/notifications', [MobileNotificationController::class, 'index']);
        Route::patch('/notifications/read-all', [MobileNotificationController::class, 'markAllAsRead']);
        Route::patch('/notifications/{notification}/read', [MobileNotificationController::class, 'markAsRead']);

        // FCM Device Token Registration & Management
        Route::post('/device-token', [PatientDeviceTokenController::class, 'register']);
        Route::delete('/device-token', [PatientDeviceTokenController::class, 'destroy']);
        Route::get('/notification-preferences', [PatientDeviceTokenController::class, 'preferences']);
        Route::put('/notification-preferences', [PatientDeviceTokenController::class, 'updatePreferences']);
    });
});


// Mobile Patient Invitation Activation (public, token-based)
Route::post('/patient-invitations/activate', [PatientInvitationController::class, 'activate'])->middleware('throttle:invite-activation');

// Invitation acceptance (public, token-based)
Route::prefix('staff-invitations')->group(function () {
    Route::get('/validate/{token}', [StaffInvitationController::class, 'validateToken']);
    Route::post('/accept/{token}', [StaffInvitationController::class, 'accept'])->middleware('throttle:invite-activation');
});

// Protected staff routes
Route::middleware(['auth:sanctum', 'staff.account', 'active.user'])->group(function () {
    Route::get('/staff-signature', [StaffSignatureController::class, 'current'])
        ->middleware('role:admin,treatment,nurse,triage,doctor');
    Route::get('/users/{id}/signature', [StaffSignatureController::class, 'profile'])
        ->middleware('role:admin,treatment,nurse,triage,doctor');
    Route::get('/bite-intake-schema', BiteIntakeSchemaController::class);
    Route::get('/reports/registration', [RegistrationReportController::class, 'index'])
        ->middleware('role:registration,admin,developer');

    // DOH Official Reports & Bite Cases Summary
    Route::prefix('reports')->middleware('role:registration,admin,nurse,doctor,triage,treatment,staff,developer')->group(function () {
        Route::get('/exposure-registry', [ReportController::class, 'exposureRegistry']);
        Route::get('/monthly', [ReportController::class, 'monthlyReport']);
        Route::get('/cohort', [ReportController::class, 'cohortReport']);
        Route::get('/bite-summary', [ReportController::class, 'biteSummary']);
        Route::get('/bite-summary/cases', [ReportController::class, 'biteSummaryCases']);
        Route::get('/bite-summary/snapshots', [ReportController::class, 'listSnapshots']);
        Route::post('/bite-summary/snapshots', [ReportController::class, 'storeSnapshot']);
        Route::get('/bite-summary/snapshots/{snapshotId}', [ReportController::class, 'showSnapshot'])->whereNumber('snapshotId');
        Route::post('/bite-summary/snapshots/{snapshotId}/finalize', [ReportController::class, 'finalizeSnapshot'])->whereNumber('snapshotId');
        Route::get('/bite-summary/actions', [ReportController::class, 'listActions']);
        Route::post('/bite-summary/actions', [ReportController::class, 'storeAction']);
        Route::match(['put', 'patch'], '/bite-summary/actions/{actionId}', [ReportController::class, 'updateAction'])->whereNumber('actionId');
        Route::match(['get', 'post'], '/bite-summary/supply-projection', [ReportController::class, 'supplyProjection']);
    });

    // Auth routes
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::get('/me', [AuthController::class, 'me']);
    Route::put('/me', [AuthController::class, 'updateProfile']);
    Route::post('/me/walkthrough-seen', [AuthController::class, 'markWalkthroughSeen']);

    // Staff Invitations (admin only)
    Route::middleware('role:admin')->group(function () {
        Route::post('/staff-invitations', [StaffInvitationController::class, 'invite'])->middleware('throttle:10,1');
        Route::get('/staff-invitations', [StaffInvitationController::class, 'index']);
        Route::delete('/staff-invitations/{id}', [StaffInvitationController::class, 'cancel']);

        Route::get('/email-activity', function (Request $request) {
            return OutboundMessage::where('clinic_id', $request->user()->clinic_id)
                ->where('channel', 'email')->with('attempts')->latest('id')->paginate(25);
        });
        Route::get('/email-configuration-status', function () {
            return ['configuration_error' => app(SmtpEmailService::class)->configurationError(),
                'enabled' => (bool) config('messaging.email_enabled'), 'test_mode' => (bool) config('messaging.test_mode')];
        });
        Route::post('/staff-invitations/{id}/resend', [StaffInvitationController::class, 'resend'])->middleware('throttle:10,1');

        // Audit Logs (staff activity monitoring)
        Route::get('/audit-logs', [AuditLogController::class, 'index']);
        Route::get('/audit-logs/summary', [AuditLogController::class, 'summary']);
        Route::get('/audit-logs/user/{userId}', [AuditLogController::class, 'userActivity']);
    });

    // Web System & Staff Notifications
    Route::prefix('notifications')->group(function () {
        Route::get('/', [NotificationController::class, 'index']);
        Route::get('/unread-count', [NotificationController::class, 'unreadCount']);
        Route::post('/read-all', [NotificationController::class, 'markAllAsRead']);
        Route::post('/{id}/read', [NotificationController::class, 'markAsRead']);
    });

    // Clinic Module Configuration (all authenticated users can view, admin can update)
    Route::get('/clinic-module-config', [ClinicModuleConfigController::class, 'show']);
    Route::put('/clinic-module-config', [ClinicModuleConfigController::class, 'update']);
    Route::get('/clinic-module-config/history', [ClinicModuleConfigController::class, 'history']);

    // Backwards-compatibility aliases for rollout window
    Route::get('/setup/module-config', [ClinicModuleConfigController::class, 'show']);
    Route::put('/setup/module-config', [ClinicModuleConfigController::class, 'update']);
    Route::get('/setup/module-config/history', [ClinicModuleConfigController::class, 'history']);

    // Staff Module Assignment (admin only)
    Route::put('/users/{id}/assigned-module', [UserController::class, 'updateAssignedModule']);

    // Clinic Setup (admin only)
    Route::prefix('setup')->middleware('role:admin')->group(function () {
        Route::get('/status', [ClinicSetupController::class, 'checkSetup']);
        Route::get('/clinic', [ClinicSetupController::class, 'getProfile']);
        Route::match(['put', 'post'], '/clinic', [ClinicSetupController::class, 'updateClinic']);
        Route::post('/complete', [ClinicSetupController::class, 'completeSetup']);

        Route::get('/clinic-resources', [ClinicResourceController::class, 'index']);
        Route::post('/clinic-resources', [ClinicResourceController::class, 'store']);
        Route::match(['put', 'post'], '/clinic-resources/reorder', [ClinicResourceController::class, 'reorder']);
        Route::match(['put', 'patch'], '/clinic-resources/{id}', [ClinicResourceController::class, 'update']);
        Route::delete('/clinic-resources/{id}', [ClinicResourceController::class, 'destroy']);
    });

    // Patient App Resources (admin only alias)
    Route::middleware('role:admin')->prefix('clinic-resources')->group(function () {
        Route::get('/', [ClinicResourceController::class, 'index']);
        Route::post('/', [ClinicResourceController::class, 'store']);
        Route::match(['put', 'post'], '/reorder', [ClinicResourceController::class, 'reorder']);
        Route::match(['put', 'patch'], '/{id}', [ClinicResourceController::class, 'update']);
        Route::delete('/{id}', [ClinicResourceController::class, 'destroy']);
    });

    // Clinic Operating Schedule & Policies (admin only)
    Route::middleware(['role:admin'])->prefix('clinics/schedule')->group(function () {
        Route::get('/', [ClinicScheduleController::class, 'getSchedule']);
        Route::put('/weekly', [ClinicScheduleController::class, 'updateWeeklySchedule']);
        Route::get('/exceptions', [ClinicScheduleController::class, 'getExceptions']);
        Route::post('/exceptions', [ClinicScheduleController::class, 'storeException']);
        Route::delete('/exceptions/{id}', [ClinicScheduleController::class, 'deleteException']);
        Route::put('/policies', [ClinicScheduleController::class, 'updatePolicies']);
        Route::post('/recalculate', [ClinicScheduleController::class, 'recalculate']);
    });

    // Public / Mobile Schedule Availability Summary
    Route::get('/clinics/{id}/schedule-summary', [ClinicScheduleController::class, 'getScheduleSummary']);
    Route::get('/clinics/schedule-summary', [ClinicScheduleController::class, 'getScheduleSummary']);

    // User Management (admin only)
    Route::middleware('role:admin')->group(function () {
        Route::get('/users', [UserController::class, 'index']);
        Route::post('/users', [UserController::class, 'store']);
        Route::get('/users/{id}', [UserController::class, 'show']);
        Route::put('/users/{id}', [UserController::class, 'update']);
        Route::delete('/users/{id}', [UserController::class, 'destroy']);
        // Patient accounts (admin view)
        Route::get('/patient-accounts', [UserController::class, 'patientAccounts']);
        Route::put('/patient-accounts/{id}/toggle', [UserController::class, 'togglePatientAccount']);
    });

    // Staff Invitations (admin only)
    Route::middleware('role:admin')->prefix('invitations')->group(function () {
        Route::post('/', [StaffInvitationController::class, 'invite'])->middleware('throttle:10,1');
        Route::get('/', [StaffInvitationController::class, 'index']);
        Route::post('/{id}/cancel', [StaffInvitationController::class, 'cancel']);
    });

    // Form 1, Form 2 & Form 3 Printouts (Protected and clinic-scoped by PatientPolicy)
    Route::get('/print/patient/{patient}/enrolment', [PrintController::class, 'enrolment'])
        ->middleware('can:printEnrolment,patient');
    Route::get('/print/patient/{patient}/form2', [PrintController::class, 'form2'])
        ->middleware('can:printEnrolment,patient');
    Route::get('/print/patient/{patient}/form3', [PrintController::class, 'form3'])
        ->middleware('can:printEnrolment,patient');
    Route::post('/print/patients/packet', [PrintController::class, 'patientPacket'])
        ->middleware('role:registration,admin,nurse,doctor,triage,treatment,staff,developer');

    // DOH Official Reports & Bite Summary Print Endpoints
    Route::prefix('print/reports')->middleware('role:registration,admin,nurse,doctor,triage,treatment,staff,developer')->group(function () {
        Route::get('/exposure-registry', [PrintController::class, 'exposureRegistry']);
        Route::get('/monthly', [PrintController::class, 'monthlyReport']);
        Route::get('/cohort', [PrintController::class, 'cohortReport']);
        Route::get('/bite-summary', [PrintController::class, 'biteSummaryMeetingPack']);
        Route::get('/barangay-advisory-memo', [PrintController::class, 'barangayAdvisoryMemo'])
            ->middleware('role:admin,triage,doctor,treatment,nurse,developer');
        Route::get('/daily-turnover', [PrintController::class, 'dailyTurnoverSlip'])
            ->middleware('role:admin,triage,doctor,treatment,nurse,developer');
    });

    // Patient Management (admin, registration, triage, treatment can view)
    Route::prefix('patients')->group(function () {
        Route::get('/', [PatientController::class, 'index']); // All roles
        Route::get('/check-duplicates', [PatientController::class, 'checkDuplicates']); // Must precede /{id}
        Route::get('/{id}', [PatientController::class, 'show']); // All roles
        Route::get('/{id}/cases', [PatientController::class, 'biteCases']); // All roles
        Route::get('/{id}/vaccinations', [PatientController::class, 'vaccinations']); // All roles

        // Create (admin, registration only)
        Route::middleware('role:admin,registration')->group(function () {
            Route::post('/', [PatientController::class, 'store']);
            Route::post('/{patient}/accounts/{account}/verify', [PatientAccessController::class, 'verify']);
            Route::post('/{patient}/accounts/{account}/reject', [PatientAccessController::class, 'reject']);
        });

        // Registration Staff bulk check-in for multiple eligible patients (must precede /{id} routes)
        Route::post('/bulk-check-in', [PatientController::class, 'bulkCheckIn'])
            ->middleware('role:admin,registration,developer');

        // Registration Staff check-in for returning patients who missed initial triage
        Route::post('/{id}/check-in', [PatientController::class, 'checkIn'])
            ->middleware('role:admin,registration,developer');

        // Registration Staff merge online booking into existing clinic chart
        Route::post('/{id}/merge-online-booking', [PatientController::class, 'mergeOnlineBooking'])
            ->middleware('role:admin,registration,developer');

        // Registration Staff check-in to Nurse queue for patients not attended to within 1 day
        Route::post('/{id}/check-in-nurse', [PatientController::class, 'checkInNurse'])
            ->middleware('role:admin,registration,developer,treatment,nurse');

        // Update (All clinical roles can update contact/address; legal identity restricted to admin/registration)
        Route::put('/{id}', [PatientController::class, 'update'])
            ->middleware('role:admin,registration,triage,treatment,doctor,nurse,staff');

        // Delete (admin only)
        Route::delete('/{id}', [PatientController::class, 'destroy'])->middleware('role:admin');
    });

    // Registration Fees & Payments (Staff & Admin)
    Route::prefix('registration-fees')->group(function () {
        Route::get('/{encounterId}', [RegistrationFeeController::class, 'show'])
            ->middleware('role:admin,registration,triage,treatment,doctor,nurse,staff,developer');
        Route::post('/{feeId}/payments', [RegistrationFeeController::class, 'recordPayment'])
            ->middleware('role:admin,registration,developer');
        Route::post('/{feeId}/payments/{paymentId}/void', [RegistrationFeeController::class, 'voidPayment'])
            ->middleware('role:admin,developer');
        Route::put('/{feeId}', [RegistrationFeeController::class, 'correctFee'])
            ->middleware('role:admin,developer');
    });

    // Patient Portal Invitations & Account Linking (Staff endpoints)
    Route::middleware('role:admin,registration,triage')->group(function () {
        Route::post('/patient-invitations', [PatientInvitationController::class, 'store'])->middleware('throttle:10,1');
        Route::post('/patient-invitations/bulk', [PatientInvitationController::class, 'bulkStore'])->middleware('throttle:10,1');
        Route::post('/patient-invitations/{id}/resend', [PatientInvitationController::class, 'resend'])->middleware('throttle:10,1');
        Route::post('/patients/{patient_id}/link-account', [PatientInvitationController::class, 'linkAccount']);
        Route::patch('/patient-account-patient/{id}/verify', [PatientInvitationController::class, 'verifyLink']);
    });

    // Bite Case Management (admin, triage can manage; treatment can view)
    Route::prefix('bite-intakes')->middleware('role:admin,registration,triage')->group(function () {
        Route::get('/', [BiteIncidentIntakeController::class, 'index']);
        Route::get('/{intake}', [BiteIncidentIntakeController::class, 'show']);
        Route::post('/{intake}/check-in', [BiteIncidentIntakeController::class, 'checkIn']);
        Route::post('/{intake}/reviewed', [BiteIncidentIntakeController::class, 'markReviewed']);
    });

    Route::prefix('cases')->group(function () {
        Route::get('/', [BiteCaseController::class, 'index']); // All roles
        Route::get('/puroks', [BiteCaseController::class, 'getPuroks']); // All roles
        Route::get('/statistics', [BiteCaseController::class, 'statistics']); // All roles
        Route::get('/dashboard-analytics', [BiteCaseController::class, 'dashboardAnalytics']); // All roles
        Route::get('/clinical-alerts/summary', [BiteCaseController::class, 'clinicalAlertSummary'])
            ->middleware('role:admin,registration,triage,treatment,doctor,nurse,developer');
        Route::get('/location-summary', [BiteCaseController::class, 'locationRiskSummary']); // All roles - descriptive analytics
        Route::get('/map-data', [BiteCaseController::class, 'getMapData']); // All roles - Map visualization
        Route::post('/new-exposure', [BiteCaseController::class, 'registerNewExposure'])
            ->middleware('role:admin,registration,triage,doctor');
        Route::get('/patient/{patientId}/episodes', [BiteCaseController::class, 'patientEpisodes']); // All roles
        Route::patch('/{id}/animal-observation', [BiteCaseController::class, 'updateAnimalObservation'])
            ->whereNumber('id')
            ->middleware('role:admin,triage,treatment,doctor,nurse,developer');
        Route::get('/{id}', [BiteCaseController::class, 'show']); // All roles
        Route::get('/{id}/map-details', [BiteCaseController::class, 'mapDetails'])
            ->whereNumber('id')->middleware('role:admin,registration,triage,treatment,doctor,nurse,staff');
        Route::get('/{id}/vaccinations', [BiteCaseController::class, 'vaccinations']); // All roles

        // Overdue Follow-up Outreach & SMS Reminders
        Route::middleware('role:admin,registration,triage,treatment,doctor,nurse,developer')->group(function () {
            Route::get('/{id}/followup-logs', [EpisodeFollowupController::class, 'index'])->whereNumber('id');
            Route::post('/{id}/followup-logs', [EpisodeFollowupController::class, 'store'])->whereNumber('id');
            Route::post('/{id}/send-reminder', [EpisodeFollowupController::class, 'sendReminder'])->whereNumber('id');
        });

        // Create & Update (admin, triage only)
        Route::middleware('role:admin,triage')->group(function () {
            Route::post('/', [BiteCaseController::class, 'store']);
            Route::put('/{id}', [BiteCaseController::class, 'update']);
            Route::post('/{id}/transfer-out', [BiteCaseController::class, 'transferOut']);
            Route::post('/{id}/review-proof', [BiteCaseController::class, 'reviewExternalProof']);
        });

        // Delete (admin only)
        Route::delete('/{id}', [BiteCaseController::class, 'destroy'])->middleware('role:admin');
    });

    // Vaccination Management
    Route::prefix('vaccinations')->group(function () {
        Route::get('/', [VaccinationController::class, 'index']); // All roles
        Route::get('/today', [VaccinationController::class, 'today']); // All roles
        Route::get('/upcoming', [VaccinationController::class, 'upcoming']); // All roles
        Route::get('/overdue', [VaccinationController::class, 'overdue']); // All roles
        Route::get('/statistics', [VaccinationController::class, 'statistics']); // All roles
        Route::get('/journey-matrix', [VaccinationJourneyController::class, 'journeyMatrix']); // PEP Stepper Matrix
        Route::get('/{id}', [VaccinationController::class, 'show']); // All roles

        // Administration (admin, treatment only)
        Route::middleware('role:admin,treatment')->group(function () {
            Route::post('/{id}/administer', [VaccinationController::class, 'administer']);
            Route::post('/{id}/missed', [VaccinationController::class, 'markAsMissed']);
        });

        // Scheduling (admin, triage only)
        Route::middleware('role:admin,triage')->group(function () {
            Route::put('/{id}', [VaccinationController::class, 'update']);
            Route::post('/{id}/reschedule', [VaccinationController::class, 'reschedule']);
        });
    });

    // Multi-Channel Missed Recall & Reminders
    Route::middleware('role:admin,treatment,registration,triage,doctor,developer')->group(function () {
        Route::get('/appointments/{id}/reminders', [VaccinationJourneyController::class, 'reminderHistory']);
        Route::get('/appointments/{id}/messaging', [VaccinationJourneyController::class, 'messagingSettings']);
        Route::get('/messaging/channels', fn () => response()->json(app(DeliveryPolicy::class)->availability()));
    });

    Route::middleware('role:admin,treatment,registration')->group(function () {
        Route::post('/appointments/{id}/recall', [VaccinationJourneyController::class, 'recallSingle']);
        Route::post('/appointments/bulk-recall', [VaccinationJourneyController::class, 'recallBulk']);
        Route::post('/appointments/trigger-auto-recall', [VaccinationJourneyController::class, 'triggerAutoSweep']);
        Route::post('/appointments/{id}/reminders/{messageId}/retry', [VaccinationJourneyController::class, 'retryMessage'])->middleware('throttle:10,1');
        Route::put('/appointments/{id}/messaging', [VaccinationJourneyController::class, 'updateMessagingSettings']);
    });

    Route::post('/appointments/{id}/test-sms-reminder', [VaccinationJourneyController::class, 'testSmsReminder'])
        ->whereNumber('id')
        ->middleware(['role:admin', 'throttle:3,1']);

    Route::post('/v1/clinical/episodes/{id}/send-reminder', [EpisodeFollowupController::class, 'sendReminder'])
        ->whereNumber('id')
        ->middleware('role:admin,registration,triage,treatment,doctor,nurse,developer');

    // Treatment Records (Form 2 - Individual Treatment)
    Route::prefix('treatment-records')->group(function () {
        Route::middleware('role:admin,registration,triage,treatment,doctor,nurse,staff')->group(function () {
            Route::get('/', [TreatmentRecordController::class, 'index']);
            Route::get('/patient/{patientId}', [TreatmentRecordController::class, 'getByPatient']);
            Route::get('/{id}', [TreatmentRecordController::class, 'show']);
        });

        Route::middleware('role:admin,triage,doctor')->group(function () {
            Route::post('/', [TreatmentRecordController::class, 'store']);
            Route::post('/patient/{patientId}/addendum', [TreatmentRecordController::class, 'saveAddendum']);
        });
    });

    // Tagoloan RHU Official Treatment Cards
    Route::prefix('tagoloan-treatment-cards')->middleware('role:admin,registration,triage,treatment,doctor,nurse,staff')->group(function () {
        Route::get('/', [TagoloanTreatmentCardController::class, 'index']);
        Route::get('/patient/{patientId}', [TagoloanTreatmentCardController::class, 'getPatientCardData']);
        Route::get('/{id}', [TagoloanTreatmentCardController::class, 'show']);
    });
    Route::post('/tagoloan-treatment-cards', [TagoloanTreatmentCardController::class, 'store'])
        ->middleware('role:admin,treatment,nurse');

    // Vaccine names & presets lookup — accessible to all authenticated staff for form dropdowns
    Route::get('/inventory/vaccine-names', [VaccineInventoryController::class, 'vaccineNames']);
    Route::get('/inventory/prophylaxis-stock', [VaccineInventoryController::class, 'prophylaxisStock']);
    Route::get('/inventory/availability', [VaccineInventoryController::class, 'availability'])
        ->middleware('role:admin,registration,triage,treatment,developer');
    Route::get('/inventory/presets', [VaccineInventoryController::class, 'presets']);
    Route::middleware('role:admin')->group(function () {
        Route::post('/inventory/presets', [VaccineInventoryController::class, 'storePreset']);
        Route::put('/inventory/presets/{id}', [VaccineInventoryController::class, 'updatePreset']);
        Route::delete('/inventory/presets/{id}', [VaccineInventoryController::class, 'deletePreset']);
    });
    Route::get('/inventory/fifo-recommendations', [VaccineInventoryController::class, 'fifoRecommendations']);
    Route::get('/inventory/next-fifo-batch', [VaccineInventoryController::class, 'getNextFifoBatch']);
    Route::post('/inventory/validate-fifo', [VaccineInventoryController::class, 'validateFifoBatch']);
    Route::post('/inventory/use-vaccine', [VaccineInventoryController::class, 'useVaccine'])
        ->middleware('role:admin,treatment,developer');

    // Vaccine Inventory (restricted to admin, treatment nurse, and developer — doctors/registration cannot access or mutate stock)
    Route::prefix('inventory')->middleware('role:admin,treatment,developer')->group(function () {
        Route::get('/statistics', [VaccineInventoryController::class, 'statistics']);
        Route::get('/supply-forecast', [VaccineInventoryController::class, 'supplyForecast']);
        Route::get('/vials', [VaccineInventoryController::class, 'listVials']);
        Route::get('/vials/{vialId}', [VaccineInventoryController::class, 'showVial'])->whereNumber('vialId');
        Route::post('/vials/{vialId}/expire', [VaccineInventoryController::class, 'expireVial'])
            ->whereNumber('vialId')
            ->middleware('role:admin,treatment,developer');
        Route::post('/vials/{vialId}/dispose', [VaccineInventoryController::class, 'disposeVialRecord'])
            ->whereNumber('vialId')
            ->middleware('role:admin,treatment,developer');
        Route::get('/wastages', [VaccineInventoryController::class, 'listWastages']);
        Route::get('/', [VaccineInventoryController::class, 'index']);
        Route::post('/', [VaccineInventoryController::class, 'store']);
        Route::get('/{id}', [VaccineInventoryController::class, 'show']);
        Route::put('/{id}', [VaccineInventoryController::class, 'update']);
        Route::delete('/{id}', [VaccineInventoryController::class, 'destroy'])->middleware('role:admin');
        Route::post('/{id}/adjust', [VaccineInventoryController::class, 'adjustStock'])->middleware('role:admin,developer,treatment');
        Route::post('/{id}/open-vial', [VaccineInventoryController::class, 'openVial']);
        Route::post('/{id}/discard-vial', [VaccineInventoryController::class, 'discardVial']);
        Route::get('/{id}/transactions', [VaccineInventoryController::class, 'transactions']);
    });

    // Queue Management
    Route::prefix('queue')->group(function () {
        // View queue (all staff: admin, registration, triage, treatment, developer)
        Route::middleware('role:admin,registration,triage,treatment,developer')->group(function () {
            Route::get('/', [QueueController::class, 'index']);
            Route::get('/waiting', [QueueController::class, 'waiting']);
            Route::get('/next', [QueueController::class, 'next']);
            Route::get('/statistics', [QueueController::class, 'statistics']);
            Route::get('/trashed', [QueueController::class, 'trashed']);
            Route::get('/{id}', [QueueController::class, 'show']);
            Route::get('/{id}/history', [QueueController::class, 'history']);
        });

        // Add / cancel / priority (admin, registration, treatment, nurse, triage, doctor, staff)
        Route::middleware('role:admin,registration,treatment,nurse,triage,doctor,staff')->group(function () {
            Route::post('/', [QueueController::class, 'store']);
            Route::post('/{id}/cancel', [QueueController::class, 'cancel']);
            Route::put('/{id}/priority', [QueueController::class, 'updatePriority']);
        });

        // Call / Serve / Complete / No-Response / Recall / Absent / Skip (admin, triage, treatment)
        Route::middleware('role:admin,triage,treatment')->group(function () {
            Route::post('/call-next', [QueueController::class, 'callNext']);
            Route::post('/{id}/call', [QueueController::class, 'call']);
            Route::post('/{id}/serve', [QueueController::class, 'serve']);
            Route::post('/{id}/complete', [QueueController::class, 'complete']);
            Route::post('/{id}/no-response', [QueueController::class, 'noResponse']);
            Route::post('/{id}/recall', [QueueController::class, 'recall']);
            Route::post('/{id}/return-to-queue', [QueueController::class, 'returnToQueue']);
            Route::post('/{id}/absent', [QueueController::class, 'markAbsent']);
            Route::post('/{id}/skip', [QueueController::class, 'skip']);
        });

        // Trash bin (all staff)
        Route::middleware('role:admin,registration,triage,treatment')->group(function () {
            Route::delete('/{id}', [QueueController::class, 'softDelete']);
            Route::post('/{id}/restore', [QueueController::class, 'restore']);
        });
    });

    // Vaccination Records (Form 3)
    Route::prefix('vaccination-records')->group(function () {
        // View vaccination records (admin, registration, triage, treatment, nurse, doctor, staff)
        Route::middleware('role:admin,registration,triage,treatment,nurse,doctor,staff')->group(function () {
            Route::get('/{id}/signature', [StaffSignatureController::class, 'record']);
            Route::get('/administrations', [VaccinationRecordController::class, 'getAdministrationList']);
            Route::get('/patient/{patientId}', [VaccinationRecordController::class, 'getByPatient']);
            Route::get('/queue/{queueId}', [VaccinationRecordController::class, 'getByQueue']);
            Route::get('/{id}', [VaccinationRecordController::class, 'show']);
        });

        // Create/Update/Void vaccination records (admin, treatment, nurse)
        Route::middleware('role:admin,treatment,nurse')->group(function () {
            Route::post('/', [VaccinationRecordController::class, 'store']);
            Route::post('/{id}/void', [VaccinationRecordController::class, 'voidRecord']);
            Route::delete('/{id}', [VaccinationRecordController::class, 'destroy']);
        });
    });

    // Appointments (auto-scheduled follow-ups)
    Route::prefix('appointments')->group(function () {
        // Bulk accept pending online bookings (must precede /{id} routes)
        Route::post('/bulk-accept', [AppointmentController::class, 'bulkAccept'])
            ->middleware('role:admin,registration,developer');

        // View appointments (admin, registration, triage, treatment, nurse, doctor, staff)
        Route::middleware('role:admin,registration,triage,treatment,nurse,doctor,staff')->group(function () {
            Route::get('/', [AppointmentController::class, 'index']);
            Route::get('/today', [AppointmentController::class, 'today']);
            Route::get('/upcoming', [AppointmentController::class, 'upcoming']);
            Route::get('/overdue', [AppointmentController::class, 'overdue']);
            Route::post('/{id}/accept', [AppointmentController::class, 'accept']);
            Route::post('/{id}/check-in', [AppointmentController::class, 'checkIn']);
            Route::post('/patient/{patientId}/check-in', [AppointmentController::class, 'checkInByPatient']);
            Route::post('/patient/{patientId}/cancel-check-in', [AppointmentController::class, 'cancelCheckInByPatient']);
            Route::post('/{id}/cancel-check-in', [AppointmentController::class, 'cancelCheckIn']);
        });
    });

    // Role-Based Patient Lists
    Route::middleware('role:admin,treatment,developer')->group(function () {
        Route::get('/nurse/patients', [AppointmentController::class, 'nursePatients']);
    });
    Route::middleware('role:admin,developer,doctor,triage')->group(function () {
        Route::get('/doctor/patients', [AppointmentController::class, 'doctorPatients']);
    });

});
