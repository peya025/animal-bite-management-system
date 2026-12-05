// Mock API service for UI testing without a live backend.
// Import this instead of mobile_api.dart to test the mobile flows locally.

import 'dart:convert';
import '../models/announcement.dart';
import '../models/community_bite_overview.dart';

import '../models/app_notification.dart';
import '../models/appointment_summary.dart';
import '../models/bite_intake_contract.dart';
import '../models/form_configuration.dart';
import '../models/patient_account_profile.dart';
import '../models/patient_profile.dart';
import 'form_configuration_repository.dart';
import 'mock_data.dart';
import 'psgc_service.dart';
import 'fcm_device_registration_service.dart';
import 'push_notification_service.dart';

class MockMobileApi {
  MockMobileApi._();

  static final instance = MockMobileApi._();

  Future<FormConfiguration> Function({
    int? clinicId,
    int? patientId,
    int? appointmentId,
  })? debugFormConfigurationOverride;
  void Function(Map<String, dynamic> payload)? debugOnCreatePatient;
  void Function(int patientId, Map<String, dynamic> payload)?
      debugOnUpdatePatient;
  void Function(
    PatientProfile patient,
    dynamic booking,
    dynamic intake,
  )? debugOnBook;
  void Function(int appointmentId, Map<String, dynamic> intake)?
      debugOnUpdateIntake;

  void resetDebugOverrides() {
    debugFormConfigurationOverride = null;
    debugOnCreatePatient = null;
    debugOnUpdatePatient = null;
    debugOnBook = null;
    debugOnUpdateIntake = null;
    _patients = _deepCopyList(MockData.samplePatients);
  }

  bool _isAuthenticated = false;
  Map<String, dynamic> _account = _deepCopyMap(MockData.sampleAccount);
  List<Map<String, dynamic>> _patients = _deepCopyList(MockData.samplePatients);
  final Set<int> _patientBoosterActive = <int>{};

  bool get isAuthenticated => _isAuthenticated;

  Future<List<Announcement>> fetchAnnouncements() async => const [];

  Future<CommunityBiteOverview> fetchCommunityBiteOverview({
    int? clinicId,
  }) async =>
      const CommunityBiteOverview(
        clinicName: 'Tagoloan Animal Bite Treatment Center',
        municipality: 'Tagoloan',
        status: 'information',
        headline: 'Community Bite Awareness',
        guidance:
            'Keep pets vaccinated and leashed. If bitten or scratched, wash immediately with soap and running water for 15 minutes and visit the clinic.',
        elevatedAreas: [],
        vaccineAvailability: CommunityVaccineAvailability(
          arvAvailable: true,
          rigAvailable: true,
          statusLabel: 'Anti-Rabies Vaccine & RIG Available',
        ),
        disclaimer:
            'Facility-reviewed clinic guidance only. Reports of animal bites do not by themselves confirm rabies infection.',
      );

  Future<CommunityAdvisoryDetailResult> fetchCommunityAdvisoryDetail(
    int advisoryId,
  ) async =>
      const CommunityAdvisoryDetailResult(
        status: 'not_found',
        message: 'This clinic advisory is not available.',
      );

  Future<void> initialize() async {
    await Future.delayed(const Duration(milliseconds: 500));
  }

  Future<void> register({
    required String name,
    required String email,
    required String phone,
    required String password,
    required String passwordConfirmation,
  }) async {
    await Future.delayed(const Duration(seconds: 1));
    _account = {..._account, 'name': name, 'email': email, 'phone': phone};
    _isAuthenticated = true;
    FcmDeviceRegistrationService.instance.syncDeviceToken().catchError((_) => false);
  }

  Future<String> requestPasswordReset({required String email}) async {
    await Future.delayed(const Duration(seconds: 1));
    return 'If an account associated with $email exists, password reset instructions have been sent.';
  }

  Future<void> activateInvitation({
    required String token,
    required String email,
    required String password,
    required String passwordConfirmation,
  }) async {
    await Future.delayed(const Duration(seconds: 1));
    if (token.isEmpty || token == 'expired') {
      throw Exception(
        'Invalid or expired code. Please contact the clinic for a new invite.',
      );
    }
    _isAuthenticated = true;
    FcmDeviceRegistrationService.instance.syncDeviceToken().catchError((_) => false);
  }

  Future<void> login({
    required String email,
    required String password,
    required bool remember,
  }) async {
    await Future.delayed(const Duration(seconds: 1));

    if (email.isEmpty || password.isEmpty) {
      throw Exception('Please fill in all fields');
    }

    _isAuthenticated = true;
    FcmDeviceRegistrationService.instance.syncDeviceToken().catchError((_) => false);
  }

  Future<void> logout() async {
    PushNotificationService.instance.clearNotificationState();
    try {
      await FcmDeviceRegistrationService.instance.unregisterDeviceToken();
    } catch (_) {}
    await Future.delayed(const Duration(milliseconds: 300));
    _isAuthenticated = false;
    FormConfigurationRepository.clearCache();
  }

  Future<PatientAccountProfile> account() async {
    await Future.delayed(const Duration(milliseconds: 500));
    return PatientAccountProfile.fromJson({
      ..._deepCopyMap(_account),
      'patients': _deepCopyList(_patients),
    });
  }

  Future<PatientAccountProfile> updateAccount({
    required String name,
    required String phone,
  }) async {
    await Future.delayed(const Duration(seconds: 1));
    _account = {..._account, 'name': name, 'phone': phone};
    return PatientAccountProfile.fromJson({
      ..._deepCopyMap(_account),
      'patients': _deepCopyList(_patients),
    });
  }

  Future<void> changePassword({
    required String currentPassword,
    required String newPassword,
    required String newPasswordConfirmation,
  }) async {
    await Future.delayed(const Duration(milliseconds: 600));
    if (newPassword.length < 8) {
      throw 'The new password must be at least 8 characters.';
    }
    if (newPassword != newPasswordConfirmation) {
      throw 'The password confirmation does not match.';
    }
  }

  Future<void> logoutOtherDevices() async {
    await Future.delayed(const Duration(milliseconds: 500));
  }

  Future<void> deleteAccount({required String password}) async {
    await Future.delayed(const Duration(milliseconds: 800));
    await logout();
  }

  Future<List<PatientProfile>> patients() async {
    await Future.delayed(const Duration(milliseconds: 500));
    return _patients.map(PatientProfile.fromJson).toList();
  }

  Future<ClinicLocationContext> locationContext({int? clinicId}) async {
    await Future.delayed(const Duration(milliseconds: 300));
    return const ClinicLocationContext(
      clinicId: 1,
      clinicName: 'Animal Bite Treatment Center',
      province: 'Misamis Oriental',
      provinceCode: '104300000',
      municipality: 'Tagoloan',
    );
  }

  Future<List<PsgcLocation>> locationProvinces() async {
    await Future.delayed(const Duration(milliseconds: 200));
    return const [
      PsgcLocation(code: '104300000', name: 'Misamis Oriental'),
      PsgcLocation(code: '101300000', name: 'Bukidnon'),
      PsgcLocation(code: '103500000', name: 'Lanao del Norte'),
    ];
  }

  Future<List<PsgcLocation>> locationMunicipalities({
    int? clinicId,
    String? provinceCode,
  }) async {
    await Future.delayed(const Duration(milliseconds: 300));
    if (provinceCode == '101300000') {
      return const [
        PsgcLocation(code: '101312000', name: 'City of Malaybalay'),
        PsgcLocation(code: '101321000', name: 'City of Valencia'),
      ];
    }
    return const [
      PsgcLocation(code: '104305000', name: 'Tagoloan'),
      PsgcLocation(code: '104303000', name: 'Claveria'),
      PsgcLocation(code: '104307000', name: 'Villanueva'),
      PsgcLocation(code: '104301000', name: 'Balingasag'),
    ];
  }

  Future<List<PsgcLocation>> locationBarangays({
    required String municipalityCode,
  }) async {
    await Future.delayed(const Duration(milliseconds: 300));
    return switch (municipalityCode) {
      '104305000' => const [
        PsgcLocation(code: '104305001', name: 'Poblacion'),
        PsgcLocation(code: '104305002', name: 'Baluarte'),
        PsgcLocation(code: '104305003', name: 'Gracia'),
        PsgcLocation(code: '104305004', name: 'Rosario'),
      ],
      '104303000' => const [
        PsgcLocation(code: '104303001', name: 'Poblacion'),
        PsgcLocation(code: '104303002', name: 'Aposkahoy'),
        PsgcLocation(code: '104303003', name: 'Mat-i'),
      ],
      '104307000' => const [
        PsgcLocation(code: '104307001', name: 'Poblacion 1'),
        PsgcLocation(code: '104307002', name: 'Balacanas'),
        PsgcLocation(code: '104307003', name: 'Kimaya'),
      ],
      _ => const [PsgcLocation(code: '104301001', name: 'Poblacion')],
    };
  }

  Future<BiteIntakeContract> biteIntakeContract() async {
    await Future.delayed(const Duration(milliseconds: 150));
    return BiteIntakeContract.fallback;
  }

  Future<FormConfiguration> formConfiguration({
    int? clinicId,
    int? patientId,
    int? appointmentId,
  }) async {
    if (debugFormConfigurationOverride != null) {
      return debugFormConfigurationOverride!(
        clinicId: clinicId,
        patientId: patientId,
        appointmentId: appointmentId,
      );
    }
    return FormConfiguration.fromJson({
      'schema_version': 1,
      'revision': 1,
      'clinic_id': clinicId ?? 1,
      'profile': {
        'sections': {
          'patient_registration_enabled': true,
          'address_section_enabled': true,
          'socioeconomic_section_enabled': true,
          'gov_programs_section_enabled': true,
        },
        'field_rules': _profileDefaults,
      },
      'intake': {
        'sections': {'bite_intake_section_enabled': true},
        'field_rules': _intakeDefaults,
        'payload_aliases': {
          'bite_date': 'date_of_exposure',
          'bite_place': 'place_of_exposure',
          'exposure_type': 'reported_mode_of_exposure',
          'animal_type': 'animal_species',
          'animal_status': 'animal_ownership',
          'wound_location': 'body_part_detail',
          'patient_description': 'incident_narrative',
        },
      },
    });
  }

  static const _profileDefaults = <String, String>{
    'date_of_birth': 'required',
    'blood_type': 'optional', 'mother_maiden_name': 'optional',
    'civil_status': 'optional', 'spouse_name': 'optional',
    'address_municipality': 'required', 'address_barangay': 'required',
    'address_purok': 'optional', 'province': 'required',
    'educational_attainment': 'optional', 'employment_status': 'optional',
    'family_member': 'optional', 'philhealth_member': 'optional',
    'philhealth_status': 'optional', 'philhealth_no': 'optional',
    'philhealth_category': 'optional', 'fourps_member': 'optional',
    'dswd_nhts': 'optional',
  };

  static const _intakeDefaults = <String, String>{
    'bite_date': 'required', 'bite_place': 'required',
    'site_washed': 'required', 'exposure_type': 'required',
    'animal_type': 'required', 'animal_status': 'required',
    'animal_captured': 'optional', 'animal_available': 'optional',
    'animal_condition_reported': 'optional', 'wound_location': 'required',
    'patient_description': 'optional', 'past_bite_history': 'optional',
    'prior_pep_status': 'optional',
  };

  Future<PatientProfile> createPatient(
    Map<String, dynamic> profile, {
    int? configRevision,
  }) async {
    debugOnCreatePatient?.call(Map<String, dynamic>.from(profile));
    await Future.delayed(const Duration(seconds: 1));

    final nextId =
        _patients.fold<int>(
          100,
          (maxId, item) => ((item['patient_id'] ?? item['id']) as int) > maxId
              ? (item['patient_id'] ?? item['id']) as int
              : maxId,
        ) +
        1;

    final created = _buildPatientJson(
      patientId: nextId,
      patientNumber: _nextPatientNumber(),
      profile: profile,
      existing: null,
    );

    _patients = [..._patients, created];
    return PatientProfile.fromJson(_deepCopyMap(created));
  }

  Future<PatientProfile> updatePatient({
    required int patientId,
    required Map<String, dynamic> profile,
    int? configRevision,
  }) async {
    debugOnUpdatePatient?.call(patientId, Map<String, dynamic>.from(profile));
    await Future.delayed(const Duration(seconds: 1));

    final index = _patients.indexWhere(
      (item) => (item['patient_id'] ?? item['id']) == patientId,
    );
    if (index == -1) {
      throw Exception('Patient profile not found');
    }

    final updated = _buildPatientJson(
      patientId: patientId,
      patientNumber:
          (_patients[index]['patient_number'] as String?) ??
          _nextPatientNumber(),
      profile: profile,
      existing: _patients[index],
    );

    _patients = [
      for (var i = 0; i < _patients.length; i++)
        if (i == index) updated else _patients[i],
    ];

    return PatientProfile.fromJson(_deepCopyMap(updated));
  }

  Future<void> archivePatient(int patientId) async {
    await Future.delayed(const Duration(milliseconds: 300));
    final index = _patients.indexWhere(
      (item) => (item['patient_id'] ?? item['id']) == patientId,
    );
    if (index == -1) {
      throw Exception('Patient profile not found');
    }
    final patient = _patients[index];
    final pivot = Map<String, dynamic>.from(
      (patient['pivot'] as Map<String, dynamic>?) ?? {},
    );
    if (pivot['relationship'] == 'self') {
      throw Exception('Account owner profile cannot be archived.');
    }
    patient['is_active'] = false;
    pivot['is_active'] = false;
    patient['pivot'] = pivot;
  }

  Future<void> book({
    required PatientProfile patient,
    required dynamic booking,
    dynamic intake,
    Map<String, dynamic>? intakePayload,
    int? configRevision,
  }) async {
    debugOnBook?.call(patient, booking, intakePayload ?? intake);
    await Future.delayed(const Duration(seconds: 1));
    final service = booking is Map
        ? booking['service']
        : (booking?.service?.toString() ?? '');
    final apptType = booking is Map ? booking['appointment_type'] : '';
    if (service.toString().toLowerCase().contains('booster') ||
        apptType.toString().toLowerCase().contains('booster')) {
      _patientBoosterActive.add(patient.id);
    }
  }

  Future<List<AppointmentSummary>> appointments() async {
    await Future.delayed(const Duration(milliseconds: 500));
    return MockData.sampleAppointments
        .map((item) => AppointmentSummary.fromJson(item))
        .toList();
  }

  Future<AppointmentSummary> cancelAppointment({
    required int appointmentId,
    String? reason,
  }) async {
    await Future.delayed(const Duration(seconds: 1));
    final cancelled = Map<String, dynamic>.from(MockData.sampleAppointments[0]);
    cancelled['status'] = 'cancelled';
    cancelled['cancellation_reason'] = reason;
    return AppointmentSummary.fromJson(cancelled);
  }

  Future<List<AppNotification>> notifications() async {
    await Future.delayed(const Duration(milliseconds: 500));
    return MockData.sampleNotifications
        .map((item) => AppNotification.fromJson(item))
        .toList();
  }

  Future<void> markNotificationRead(int notificationId) async {
    await Future.delayed(const Duration(milliseconds: 300));
  }

  Future<void> markAllNotificationsRead() async {
    await Future.delayed(const Duration(milliseconds: 500));
  }

  Future<Map<String, dynamic>> clinicResources({int? clinicId}) async {
    await Future.delayed(const Duration(milliseconds: 200));
    return const <String, dynamic>{'data': <dynamic>[]};
  }

  Future<bool> checkConnectivity() async {
    await Future.delayed(const Duration(milliseconds: 200));
    return true;
  }

  Map<String, dynamic> _buildPatientJson({
    required int patientId,
    required String patientNumber,
    required Map<String, dynamic> profile,
    required Map<String, dynamic>? existing,
  }) {
    final existingDetails = Map<String, dynamic>.from(
      existing?['details'] as Map<String, dynamic>? ?? const {},
    );
    final updatedDetails = {...existingDetails};

    for (final key in _detailKeys) {
      if (profile.containsKey(key)) {
        updatedDetails[key] = profile[key];
      }
    }

    final firstName = _resolveString(profile, existing, 'first_name');
    final middleName = _resolveNullableString(profile, existing, 'middle_name');
    final lastName = _resolveString(profile, existing, 'last_name');
    final suffix = _resolveNullableString(profile, existing, 'suffix');

    final memberships = profile['memberships'] is List
        ? _normalizeMemberships(profile['memberships'] as List<dynamic>)
        : _deepCopyList(existing?['memberships'] as List<dynamic>? ?? const []);

    final pivot = Map<String, dynamic>.from(
      existing?['pivot'] as Map<String, dynamic>? ??
          {
            'relationship': profile['relationship'] ?? 'dependent',
            'status': 'pending',
          },
    );

    if (profile.containsKey('relationship')) {
      pivot['relationship'] = profile['relationship'];
    }

    final address = profile.containsKey('address')
        ? profile['address']
        : existing?['address'];

    return {
      'patient_id': patientId,
      'patient_number': patientNumber,
      'name': [
        firstName,
        middleName,
        lastName,
        suffix,
      ].whereType<String>().where((part) => part.trim().isNotEmpty).join(' '),
      'first_name': firstName,
      'middle_name': middleName,
      'last_name': lastName,
      'suffix': suffix,
      'gender': profile.containsKey('gender')
          ? profile['gender']
          : existing?['gender'],
      'date_of_birth': profile.containsKey('date_of_birth')
          ? profile['date_of_birth']
          : existing?['date_of_birth'],
      'address': address,
      'contact_number': profile.containsKey('contact_number')
          ? profile['contact_number']
          : existing?['contact_number'],
      'email': profile.containsKey('email')
          ? profile['email']
          : existing?['email'],
      'emergency_contact_name': profile.containsKey('emergency_contact_name')
          ? profile['emergency_contact_name']
          : existing?['emergency_contact_name'],
      'emergency_contact_number':
          profile.containsKey('emergency_contact_number')
          ? profile['emergency_contact_number']
          : existing?['emergency_contact_number'],
      'details': updatedDetails,
      'memberships': memberships,
      'pivot': pivot,
    };
  }

  List<Map<String, dynamic>> _normalizeMemberships(List<dynamic> memberships) {
    return [
      for (var i = 0; i < memberships.length; i++)
        if (memberships[i] is Map)
          {
            'id': i + 1,
            'is_active': true,
            ...Map<String, dynamic>.from(memberships[i] as Map),
          },
    ];
  }

  Future<Map<String, dynamic>> history({int? patientId}) async {
    await Future.delayed(const Duration(milliseconds: 400));
    return {
      'summary': {
        'total_visits': 3,
        'total_vaccinations': 2,
        'active_cases': 1,
      },
      'active_case': {
        'case_number': 'Case BC-2026-0018',
        'next_dose_text': 'Next: Day 7 dose · March 17, 2026',
        'due_badge_text': 'Due in 4 days',
      },
      'records': [
        {
          'id': 'app-2',
          'appointment_id': 2,
          'type': 'appointments',
          'title': 'Bite consultation',
          'date_time': 'March 18, 2026 · 9:30 AM',
          'status': 'scheduled',
          'patient_name': 'Bird Dodo',
          'relationship': 'self',
          'intake': {
            'intake_id': 1,
            'date_of_exposure': '2026-03-17',
            'time_of_exposure': '02:30 PM',
            'place_of_exposure': 'Barangay Poblacion, Tagoloan',
            'reported_mode_of_exposure': 'bite',
            'animal_species': 'dog',
            'animal_ownership': 'owned',
            'body_part_group': 'lower_extremities',
            'body_part_detail': 'Right calf',
            'site_washed': true,
            'incident_narrative': 'Bitten by neighbor dog while jogging',
          },
        },
        {
          'id': 'app-1',
          'type': 'appointments',
          'title': 'Bite consultation',
          'date_time': 'March 10, 2026 · 9:30 AM',
          'case_number': 'BC-2026-0018',
          'status': 'completed',
        },
        {
          'id': 'vac-1',
          'type': 'vaccinations',
          'title': 'Anti-rabies vaccine · Day 3',
          'date_time': 'March 13, 2026 · 10:00 AM',
          'status': 'completed',
          'completed_doses': 2,
          'total_doses': 4,
          'dose_label': '2 of 4 done',
        },
        {
          'id': 'vac-2',
          'type': 'vaccinations',
          'title': 'Anti-rabies vaccine · Day 7',
          'date_time': 'March 17, 2026 · 10:00 AM',
          'status': 'scheduled',
          'completed_doses': 2,
          'total_doses': 4,
          'dose_label': '3 of 4 · upcoming',
        },
      ],
    };
  }

  Future<Map<String, dynamic>> updateAppointmentIntake({
    required int appointmentId,
    required Map<String, dynamic> intake,
    int? configRevision,
  }) async {
    debugOnUpdateIntake?.call(appointmentId, Map<String, dynamic>.from(intake));
    await Future.delayed(const Duration(milliseconds: 300));
    return {
      'appointment_id': appointmentId,
      'message': 'Bite intake updated successfully.',
      'intake': intake,
    };
  }

  Future<Map<String, dynamic>> vaccinationCard(int patientId) async {
    await Future.delayed(const Duration(milliseconds: 300));
    final patient = _patients.firstWhere(
      (p) => p['id'] == patientId || p['patient_id'] == patientId,
      orElse: () => _patients.isNotEmpty
          ? _patients.first
          : {
              'id': patientId,
              'patient_id': patientId,
              'name': 'Juan Dela Cruz',
              'patient_number': 'P-2026-0042',
            },
    );

    final bool hasCompletedPrimary = patient['has_completed_primary'] == true;
    final bool hasBooster =
        hasCompletedPrimary && _patientBoosterActive.contains(patientId);

    final List<Map<String, dynamic>> doses = [];
    if (hasCompletedPrimary) {
      doses.add({
        'period': 'Day 0',
        'dose_number': 0,
        'scheduled_date': 'March 10, 2026',
        'administered_date': 'March 10, 2026',
        'vaccine_brand': 'Speeda (PVRV)',
        'batch_no': 'SP-2026-08',
        'route': 'ID',
        'status': 'completed',
      });
      doses.add({
        'period': 'Day 3',
        'dose_number': 3,
        'scheduled_date': 'March 13, 2026',
        'administered_date': 'March 13, 2026',
        'vaccine_brand': 'Speeda (PVRV)',
        'batch_no': 'SP-2026-08',
        'route': 'ID',
        'status': 'completed',
      });
      doses.add({
        'period': 'Day 7',
        'dose_number': 7,
        'scheduled_date': 'March 17, 2026',
        'administered_date': 'March 17, 2026',
        'vaccine_brand': 'Speeda (PVRV)',
        'batch_no': 'SP-2026-08',
        'route': 'ID',
        'status': 'completed',
      });

      if (hasBooster) {
        doses.add({
          'period': 'Booster 1',
          'dose_number': 90,
          'scheduled_date': 'March 25, 2026',
          'administered_date': null,
          'vaccine_brand': 'Speeda (PVRV)',
          'batch_no': '—',
          'route': 'ID',
          'status': 'scheduled',
        });
        doses.add({
          'period': 'Booster 2',
          'dose_number': 365,
          'scheduled_date': 'March 28, 2026',
          'administered_date': null,
          'vaccine_brand': 'Speeda (PVRV)',
          'batch_no': '—',
          'route': 'ID',
          'status': 'scheduled',
        });
      }
    } else {
      doses.add({
        'period': 'Day 0',
        'dose_number': 0,
        'scheduled_date': 'March 10, 2026',
        'administered_date': 'March 10, 2026',
        'vaccine_brand': 'Speeda (PVRV)',
        'batch_no': 'SP-2026-08',
        'route': 'ID',
        'status': 'completed',
      });
      doses.add({
        'period': 'Day 3',
        'dose_number': 3,
        'scheduled_date': 'March 13, 2026',
        'administered_date': 'March 13, 2026',
        'vaccine_brand': 'Speeda (PVRV)',
        'batch_no': 'SP-2026-08',
        'route': 'ID',
        'status': 'completed',
      });
      doses.add({
        'period': 'Day 7',
        'dose_number': 7,
        'scheduled_date': 'March 17, 2026',
        'administered_date': null,
        'vaccine_brand': 'Speeda (PVRV)',
        'batch_no': '—',
        'route': 'ID',
        'status': 'scheduled',
      });
    }

    final String cardStatus = (hasCompletedPrimary && !hasBooster)
        ? 'COMPLETED'
        : 'ACTIVE';
    final int completedCount = doses
        .where((d) => d['status'] == 'completed')
        .length;
    final int totalCount = doses.length;

    final String doseLabel = hasBooster
        ? 'Booster: 0 of 2 doses (Primary 3/3 complete)'
        : (hasCompletedPrimary
              ? '3 of 3 doses (Completed)'
              : '$completedCount of $totalCount doses');

    final Map<String, dynamic>? nextDose = hasBooster
        ? {
            'name': 'Booster 1',
            'scheduled_date': 'March 25, 2026',
            'due_text': 'Due in 3 days',
          }
        : (hasCompletedPrimary
              ? null
              : {
                  'name': 'Day 7',
                  'scheduled_date': 'March 17, 2026',
                  'due_text': 'Due in 4 days',
                });

    return {
      'clinic': {
        'name': 'TAGOLOAN ANIMAL BITE TREATMENT CENTER',
        'doh_accreditation_no': '2022-10-037',
        'philhealth_accreditation_no': 'B10034377',
      },
      'patient': {
        'patient_id': patient['id'],
        'patient_number': patient['patient_number'] ?? 'P-2026-0042',
        'full_name': patient['name'] ?? 'Juan Dela Cruz',
        'age': patient['age'] ?? 28,
        'gender': patient['gender'] ?? 'Male',
        'philhealth_no': '12-345678901-2',
      },
      'card': {
        'registry_no': 'REG-2026-0018',
        'hospital_no': 'HOSP-9821',
        'exposure_category': 'III',
        'animal_type': 'Dog',
        'date_of_exposure': 'March 10, 2026',
        'date_treatment_started': 'March 10, 2026',
        'place_of_exposure': 'Poblacion, Tagoloan',
      },
      'card_token': 'vc_demo_token_${patient['id'] ?? 101}',
      'qr_payload':
          'https://clinic.gov.ph/verify/card/vc_demo_token_${patient['id'] ?? 101}',
      'status': cardStatus,
      'has_booster': hasBooster,
      'progress': {
        'completed_doses': completedCount,
        'total_doses': totalCount,
        'dose_label': doseLabel,
        'has_booster': hasBooster,
        'next_dose': nextDose,
      },
      'doses': doses,
    };
  }

  Future<Map<String, dynamic>> scheduleSummary([int? id]) async {
    await Future.delayed(const Duration(milliseconds: 200));
    return {
      'open_days_of_week': [2, 3, 4, 5],
      'schedules': {
        '2': {
          'day_of_week': 2,
          'is_open': true,
          'open_time_label': '8:00 AM',
          'close_time_label': '5:00 PM',
        },
        '3': {
          'day_of_week': 3,
          'is_open': true,
          'open_time_label': '8:00 AM',
          'close_time_label': '5:00 PM',
        },
        '4': {
          'day_of_week': 4,
          'is_open': true,
          'open_time_label': '8:00 AM',
          'close_time_label': '5:00 PM',
        },
        '5': {
          'day_of_week': 5,
          'is_open': true,
          'open_time_label': '8:00 AM',
          'close_time_label': '5:00 PM',
        },
      },
      'exceptions': <String, dynamic>{},
      'urgent_policy': {
        'urgent_access_policy': 'walk_ins_accepted_outside_hours',
        'facility_name': 'Tagoloan Animal Bite Treatment Center',
      },
    };
  }

  final List<Map<String, dynamic>> _mockDeviceTokens = [];

  Future<Map<String, dynamic>> registerDeviceToken({
    required String fcmToken,
    String? deviceId,
    String? deviceType,
    String? deviceName,
  }) async {
    await Future.delayed(const Duration(milliseconds: 100));
    _mockDeviceTokens.removeWhere(
      (t) => t['fcm_token'] == fcmToken || (deviceId != null && t['device_id'] == deviceId),
    );
    final entry = {
      'id': _mockDeviceTokens.length + 1,
      'fcm_token': fcmToken,
      'device_id': deviceId,
      'device_type': deviceType ?? 'android',
      'device_name': deviceName,
      'masked_token': fcmToken.length > 10
          ? '${fcmToken.substring(0, 6)}...${fcmToken.substring(fcmToken.length - 4)}'
          : '***',
      'last_used_at': DateTime.now().toIso8601String(),
    };
    _mockDeviceTokens.add(entry);
    return {'status': 'success', 'device': entry};
  }

  Future<void> deleteDeviceToken({
    String? fcmToken,
    String? deviceId,
  }) async {
    await Future.delayed(const Duration(milliseconds: 100));
    if (fcmToken != null) {
      _mockDeviceTokens.removeWhere((t) => t['fcm_token'] == fcmToken);
    } else if (deviceId != null) {
      _mockDeviceTokens.removeWhere((t) => t['device_id'] == deviceId);
    }
  }

  final Map<String, dynamic> _mockNotificationPreferences = {
    'push_enabled': true,
    'appointment_updates': true,
    'reminders': true,
    'digital_card': true,
    'announcements': true,
  };

  /// Mock get notification preferences
  Future<Map<String, dynamic>> getNotificationPreferences() async {
    await Future.delayed(const Duration(milliseconds: 50));
    return Map<String, dynamic>.from(_mockNotificationPreferences);
  }

  /// Mock update notification preferences
  Future<Map<String, dynamic>> updateNotificationPreferences(
    Map<String, dynamic> preferences,
  ) async {
    await Future.delayed(const Duration(milliseconds: 50));
    _mockNotificationPreferences.addAll(preferences);
    return Map<String, dynamic>.from(_mockNotificationPreferences);
  }

  String _resolveString(
    Map<String, dynamic> profile,
    Map<String, dynamic>? existing,
    String key,
  ) {
    final value = profile.containsKey(key) ? profile[key] : existing?[key];
    return value?.toString() ?? '';
  }

  String? _resolveNullableString(
    Map<String, dynamic> profile,
    Map<String, dynamic>? existing,
    String key,
  ) {
    final value = profile.containsKey(key) ? profile[key] : existing?[key];
    final text = value?.toString();
    if (text == null || text.trim().isEmpty) {
      return null;
    }
    return text;
  }

  String _nextPatientNumber() {
    final suffix = (_patients.length + 1).toString().padLeft(3, '0');
    return 'P-2026-$suffix';
  }

  static Map<String, dynamic> _deepCopyMap(Map<String, dynamic> source) {
    return Map<String, dynamic>.from(jsonDecode(jsonEncode(source)) as Map);
  }

  static List<Map<String, dynamic>> _deepCopyList(List<dynamic> source) {
    final decoded = jsonDecode(jsonEncode(source)) as List<dynamic>;
    return decoded
        .map((item) => Map<String, dynamic>.from(item as Map))
        .toList();
  }

  static const List<String> _detailKeys = [
    'blood_type',
    'mother_maiden_name',
    'civil_status',
    'spouse_name',
    'address_municipality',
    'address_barangay',
    'address_purok',
    'province',
    'educational_attainment',
    'employment_status',
    'family_member',
    'philhealth_member',
    'philhealth_status',
    'philhealth_no',
    'philhealth_category',
    'fourps_member',
    'fourps_category',
    'fourps_relationship',
    'registered_fourps_beneficiary',
    'dswd_nhts',
    'has_membership',
    'other_membership',
    'other_membership_name',
    'other_membership_no',
  ];
}
