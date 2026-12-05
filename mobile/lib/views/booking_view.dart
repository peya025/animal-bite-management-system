import 'package:flutter/material.dart';

import '../app/app_routes.dart';
import '../app/app_theme.dart';
import '../models/appointment_summary.dart';
import '../models/bite_intake_route_args.dart';
import '../models/booking_draft.dart';
import '../models/patient_profile.dart';
import '../models/patient_profile_form_args.dart';
import '../services/api.dart';
import '../services/form_configuration_repository.dart';
import '../utils/configured_field_policy.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../widgets/booking/booking_summary.dart';
import '../widgets/booking/date_selector.dart';
import '../widgets/booking/service_selector.dart';
import '../widgets/common/app_toast.dart';
import '../widgets/menu/menu_navigation.dart';
import '../widgets/menu/patient_action_button.dart';
import '../widgets/vaccination/digital_vaccination_card.dart';
import '../widgets/walkthrough/app_walkthrough_sheet.dart';

class BookingView extends StatefulWidget {
  const BookingView({
    super.key,
    this.initialService,
    this.startWalkthrough = false,
    this.initialAppointments,
  });

  final BookingService? initialService;
  final bool startWalkthrough;
  final List<AppointmentSummary>? initialAppointments;

  @override
  State<BookingView> createState() => _BookingViewState();
}

class _BookingViewState extends State<BookingView> {
  BookingService _service = BookingService.consultation;
  late DateTime _selectedDate;
  final _notesController = TextEditingController();
  List<PatientProfile> _patients = const [];
  PatientProfile? _selectedPatient;
  List<AppointmentSummary> _appointments = const [];
  bool _loadingPatients = true;
  bool _loadingAppointments = true;
  Future<void>? _appointmentsFuture;
  bool _booking = false;
  String? _profileError;
  List<int> _openDaysOfWeek = const [1, 2, 3, 4, 5];
  Map<String, dynamic> _scheduleExceptions = const {};
  Map<String, dynamic>? _urgentPolicy;
  bool _initializedArgs = false;
  bool _walkthroughTriggered = false;

  final GlobalKey _patientSectionKey = GlobalKey();
  final GlobalKey _serviceSectionKey = GlobalKey();
  final GlobalKey _dateAndConfirmKey = GlobalKey();

  Map<int, GlobalKey> get _bookingWalkthroughTargets => {
    0: _patientSectionKey,
    1: _serviceSectionKey,
    2: _dateAndConfirmKey,
  };

  @override
  void initState() {
    super.initState();
    if (widget.initialService != null) {
      _service = widget.initialService!;
    }
    // Always initialise to today when screen opens — avoids stale date if app ran past midnight
    _selectedDate = DateUtils.dateOnly(DateTime.now());
    _loadPatients();
    _loadScheduleSummary();
    if (widget.initialAppointments != null) {
      _appointments = widget.initialAppointments!;
      _loadingAppointments = false;
    } else {
      _appointmentsFuture = _loadAppointments();
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (!_initializedArgs) {
      _initializedArgs = true;
      final args = ModalRoute.of(context)?.settings.arguments;
      if (args is BookingService) {
        _service = args;
      }
      if ((widget.startWalkthrough || args == 'walkthrough') &&
          !_walkthroughTriggered) {
        _walkthroughTriggered = true;
        WidgetsBinding.instance.addPostFrameCallback((_) {
          _startBookingWalkthrough();
        });
      }
    }
  }

  Future<void> _startBookingWalkthrough() async {
    // Wait briefly if patient list is still loading so the Patient Profile card is rendered
    for (var i = 0; i < 8 && _loadingPatients && mounted; i++) {
      await Future<void>.delayed(const Duration(milliseconds: 80));
    }
    if (!mounted) return;
    await WidgetsBinding.instance.endOfFrame;
    if (!mounted) return;
    await showAppWalkthrough(
      context,
      targetKeys: _bookingWalkthroughTargets,
      steps: kBookingWalkthroughSteps,
    );
  }

  DateTime _findNextOpenDate(
    DateTime start,
    List<int> openDays,
    Map<String, dynamic> exceptions,
  ) {
    var current = DateUtils.dateOnly(start);
    for (var i = 0; i < 365; i++) {
      final dow = current.weekday == 7 ? 0 : current.weekday;
      final dateKey =
          "${current.year.toString().padLeft(4, '0')}-${current.month.toString().padLeft(2, '0')}-${current.day.toString().padLeft(2, '0')}";
      if (exceptions.containsKey(dateKey)) {
        final exc = exceptions[dateKey];
        if (exc is Map && exc['is_open'] == true) return current;
        if (exc is bool && exc) return current;
      } else if (openDays.contains(dow)) {
        return current;
      }
      current = current.add(const Duration(days: 1));
    }
    return start;
  }

  Future<void> _loadScheduleSummary() async {
    try {
      final summary = await api.scheduleSummary() as Map<String, dynamic>;
      if (!mounted) return;
      setState(() {
        if (summary['open_days_of_week'] is List) {
          _openDaysOfWeek = (summary['open_days_of_week'] as List).cast<int>();
        }
        if (summary['exceptions'] is Map) {
          _scheduleExceptions = summary['exceptions'] as Map<String, dynamic>;
        }
        if (summary['urgent_policy'] is Map) {
          _urgentPolicy = summary['urgent_policy'] as Map<String, dynamic>;
        }

        // Auto-select the first valid open date if current is closed
        _selectedDate = _findNextOpenDate(
          _selectedDate,
          _openDaysOfWeek,
          _scheduleExceptions,
        );
      });
    } catch (_) {}
  }

  @override
  void dispose() {
    _notesController.dispose();
    super.dispose();
  }

  PatientProfile _findSelfOrFirst(List<PatientProfile> list) {
    return list.firstWhere(
      (patient) => patient.relationship == 'self',
      orElse: () => list.first,
    );
  }

  Future<void> _loadPatients({int? selectPatientId}) async {
    try {
      final rawPatients = await api.patients() as List<PatientProfile>;
      final patients = rawPatients.where((p) => p.isActive).toList();
      if (!mounted) return;
      setState(() {
        _patients = patients;
        if (patients.isEmpty) {
          _selectedPatient = null;
        } else if (selectPatientId != null) {
          _selectedPatient = patients.firstWhere(
            (patient) => patient.id == selectPatientId,
            orElse: () => _findSelfOrFirst(patients),
          );
        } else {
          _selectedPatient = _findSelfOrFirst(patients);
        }
        _profileError = null;
      });
    } catch (error) {
      if (mounted) setState(() => _profileError = error.toString());
    } finally {
      if (mounted) setState(() => _loadingPatients = false);
    }
  }

  Future<void> _loadAppointments() async {
    try {
      final rawAppointments =
          await api.appointments() as List<AppointmentSummary>;
      if (!mounted) return;
      setState(() {
        _appointments = rawAppointments;
      });
    } catch (_) {
      // Non-fatal: backend still enforces duplicate consultation guard on submit
    } finally {
      if (mounted) setState(() => _loadingAppointments = false);
    }
  }

  AppointmentSummary? _activeConsultationFor(PatientProfile? patient) {
    if (patient == null) return null;
    for (final appointment in _appointments) {
      if (appointment.patientId == patient.id &&
          appointment.isActiveConsultation) {
        return appointment;
      }
    }
    return null;
  }

  Future<void> _showDuplicateConsultationDialog(
    PatientProfile patient,
    AppointmentSummary existing,
  ) async {
    final statusWord = existing.consultationStatusLabel.toLowerCase();
    await showDialog<void>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(28),
        ),
        icon: const Icon(
          Icons.block_rounded,
          color: Color(0xFFDC2626),
          size: 36,
        ),
        title: const Text('Bite Consultation Already Booked'),
        content: Text(
          '${patient.name} already has a $statusWord bite consultation scheduled for ${existing.formattedDate}.\n\nDouble booking is not allowed. Please view or manage your existing appointment in History first.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(),
            child: const Text('Close'),
          ),
          FilledButton(
            onPressed: () {
              Navigator.of(dialogContext).pop();
              Navigator.of(context).pushReplacementNamed(AppRoutes.history);
            },
            child: const Text('View History'),
          ),
        ],
      ),
    );
  }

  Future<void> _addDependent() async {
    final hasSelf =
        _patients.any((p) => p.relationship.toLowerCase() == 'self');
    final created = await Navigator.of(
      context,
    ).pushNamed(
      AppRoutes.profileSetup,
      arguments: PatientProfileFormArgs(
        initialRelationship: hasSelf ? 'child' : 'self',
        returnToBooking: true,
      ),
    );
    if (created is PatientProfile && mounted) {
      await _loadPatients(selectPatientId: created.id);
    }
  }

  String _relationshipLabel(String rel) {
    return switch (rel) {
      'self' => 'Self',
      'child' => 'Child',
      _ => 'Dependent',
    };
  }

  String _patientInitials(String name) {
    final parts = name.trim().split(RegExp(r'\s+'));
    if (parts.isEmpty) return 'P';
    if (parts.length == 1) return parts.first.substring(0, 1).toUpperCase();
    return (parts.first.substring(0, 1) + parts.last.substring(0, 1))
        .toUpperCase();
  }

  void _openPatientPickerModal() {
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (context) {
        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 12),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Padding(
                  padding: EdgeInsets.symmetric(horizontal: 20, vertical: 8),
                  child: Text(
                    'Select patient profile',
                    style: TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w600,
                      color: Color(0xFF111827),
                    ),
                  ),
                ),
                const Divider(height: 1, color: Color(0xFFE5E7EB)),
                for (final p in _patients)
                  ListTile(
                    leading: CircleAvatar(
                      radius: 18,
                      backgroundColor: const Color(0xFFE1F5EE),
                      child: Text(
                        _patientInitials(p.name),
                        style: const TextStyle(
                          color: Color(0xFF085041),
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                    title: Text(
                      p.name,
                      style: const TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                    subtitle: Text(
                      _relationshipLabel(p.relationship),
                      style: const TextStyle(
                        fontSize: 11,
                        color: Color(0xFF6B7280),
                      ),
                    ),
                    trailing: p.id == _selectedPatient?.id
                        ? const Icon(
                            Icons.check_circle_rounded,
                            color: AppColors.primary,
                            size: 20,
                          )
                        : null,
                    onTap: () {
                      setState(() => _selectedPatient = p);
                      Navigator.of(context).pop();
                    },
                  ),
                const Divider(height: 1, color: Color(0xFFE5E7EB)),
                ListTile(
                  leading: const CircleAvatar(
                    radius: 18,
                    backgroundColor: Color(0xFFF3F4F6),
                    child: Icon(
                      Icons.person_add_alt_1_outlined,
                      size: 18,
                      color: Color(0xFF374151),
                    ),
                  ),
                  title: const Text(
                    'Add child or dependent',
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w500,
                      color: AppColors.primary,
                    ),
                  ),
                  onTap: () {
                    Navigator.of(context).pop();
                    _addDependent();
                  },
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  void _handleNavigation(int index) {
    final route = switch (index) {
      0 => AppRoutes.menu,
      1 => null,
      2 => AppRoutes.history,
      3 => AppRoutes.settings,
      _ => null,
    };
    if (route != null) Navigator.of(context).pushReplacementNamed(route);
  }

  Future<void> _continueBooking() async {
    if (_booking) return;
    final patient = _selectedPatient;
    if (patient == null) {
      await _addDependent();
      return;
    }

    final today = DateUtils.dateOnly(DateTime.now());
    final safeDate = _selectedDate.isBefore(today) ? today : _selectedDate;

    final booking = BookingDraft(
      service: _service,
      date: safeDate,
      notes: _notesController.text.trim().isEmpty
          ? null
          : _notesController.text.trim(),
    );

    if (_service == BookingService.consultation) {
      if (_loadingAppointments && _appointmentsFuture != null) {
        await _appointmentsFuture;
        if (!mounted) return;
      }
      final existingConsultation = _activeConsultationFor(patient);
      if (existingConsultation != null) {
        await _showDuplicateConsultationDialog(patient, existingConsultation);
        return;
      }

      setState(() => _booking = true);
      try {
        final config = await const FormConfigurationRepository().forPatient(
          patient.id,
          forceRefresh: true,
        );
        if (!mounted) return;
        final policy = ConfiguredFieldPolicy(config);
        final missingFields = policy.missingRequiredProfileFields(patient);
        if (missingFields.isNotEmpty) {
          setState(() => _booking = false);
          final labels = missingFields
              .map(ConfiguredFieldPolicy.labelForProfileField)
              .toList();
          final shouldEdit = await showDialog<bool>(
            context: context,
            builder: (dialogContext) => AlertDialog(
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(24),
              ),
              icon: const Icon(
                Icons.assignment_late_outlined,
                color: AppColors.primary,
                size: 32,
              ),
              title: const Text('Complete patient profile'),
              content: Text(
                'Before booking a consultation, please complete the required profile details for ${patient.name}:\n\n• ${labels.join('\n• ')}',
              ),
              actions: [
                TextButton(
                  onPressed: () => Navigator.of(dialogContext).pop(false),
                  child: const Text('Cancel'),
                ),
                FilledButton(
                  onPressed: () => Navigator.of(dialogContext).pop(true),
                  child: const Text('Update profile'),
                ),
              ],
            ),
          );
          if (shouldEdit == true && mounted) {
            final updated = await Navigator.of(context).pushNamed(
              AppRoutes.profileSetup,
              arguments: PatientProfileFormArgs(
                patient: patient,
                returnToBooking: true,
              ),
            );
            if (updated is PatientProfile && mounted) {
              await _loadPatients(selectPatientId: updated.id);
              if (mounted) {
                setState(() => _selectedPatient = updated);
              }
            }
          }
          return;
        }
      } catch (error) {
        if (mounted) {
          setState(() => _booking = false);
          AppToast.error(context, error.toString());
        }
        return;
      } finally {
        if (mounted && _booking) {
          setState(() => _booking = false);
        }
      }

      if (!mounted) return;
      await Navigator.of(context).pushNamed(
        AppRoutes.biteIntake,
        arguments: BiteIntakeRouteArgs(patient: patient, booking: booking),
      );
      if (mounted && widget.initialAppointments == null) {
        _appointmentsFuture = _loadAppointments();
      }
      return;
    }

    final isBooster = _service == BookingService.booster;

    // DOH NRPCP Rule: If patient has not completed the 3 primary doses, booster cannot be booked
    if (isBooster && !patient.hasCompletedPrimary) {
      await showDialog<void>(
        context: context,
        builder: (context) => AlertDialog(
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(28),
          ),
          icon: const Icon(
            Icons.block_rounded,
            color: Color(0xFFDC2626),
            size: 36,
          ),
          title: const Text('Booster Not Applicable'),
          content: Text(
            '${patient.name} has not completed the primary 3-dose anti-rabies vaccination series (Day 0, Day 3, Day 7).\n\nPer DOH NRPCP protocol, the 2-dose booster regimen is strictly reserved for patients with verified completed primary PEP.\n\nIf bitten again or continuing care, please select "Bite consultation" for medical evaluation.',
          ),
          actions: [
            TextButton(
              onPressed: () {
                Navigator.of(context).pop();
                setState(() => _service = BookingService.consultation);
              },
              child: const Text('Switch to Consultation'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(context).pop(),
              child: const Text('OK'),
            ),
          ],
        ),
      );
      return;
    }

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(28),
        ),
        icon: const Icon(
          Icons.shield_outlined,
          color: AppColors.primary,
        ),
        title: const Text('Confirm rabies booster booking'),
        content: Text(
          'Book a 2-dose rabies booster (Day 0 & Day 3) for ${patient.name} starting on ${DateSelector.formatDate(_selectedDate)}?\n\nPer DOH NRPCP guidelines, booster regimen requires only 2 intradermal doses (Day 0 & Day 3). Rabies Immunoglobulin (RIG) is withheld.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Book booster'),
          ),
        ],
      ),
    );

    if (confirmed != true || !mounted) return;

    setState(() => _booking = true);
    try {
      await api.book(patient: patient, booking: booking);
      if (!mounted) return;
      await showDialog<void>(
        context: context,
        builder: (context) => AlertDialog(
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(28),
          ),
          icon: const Icon(
            Icons.assignment_turned_in_outlined,
            color: AppColors.primary,
          ),
          title: Text(isBooster ? 'Booster booking pending' : 'Vaccination booking pending'),
          content: Text(
            isBooster
                ? '${patient.name}\'s Booster Day 0 booking for ${DateSelector.formatDate(_selectedDate)} (with Day 3 follow-up) is pending confirmation from Registration. You will be notified once accepted.'
                : '${patient.name}\'s vaccination booking for ${DateSelector.formatDate(_selectedDate)} is pending confirmation from Registration. You will be notified once accepted.',
          ),
          actions: [
            FilledButton(
              onPressed: () => Navigator.of(context).pop(),
              child: const Text('Done'),
            ),
          ],
        ),
      );
      if (!mounted) return;
      Navigator.of(
        context,
      ).pushNamedAndRemoveUntil(AppRoutes.menu, (route) => false);
    } catch (error) {
      if (mounted) {
        AppToast.error(context, error.toString());
      }
    } finally {
      if (mounted) setState(() => _booking = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final patient = _selectedPatient;
    final activeConsultation = _activeConsultationFor(patient);
    final isConsultationBlocked =
        _service == BookingService.consultation && activeConsultation != null;

    return Scaffold(
      backgroundColor: const Color(0xFFF5F5F5),
      body: SafeArea(
        bottom: false,
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 520),
            child: CustomScrollView(
              slivers: [
                SliverPadding(
                  padding: const EdgeInsets.fromLTRB(16, 20, 16, 90),
                  sliver: SliverList.list(
                    children: [
                      // ─── 2. PATIENT PROFILE SECTION ───
                      KeyedSubtree(
                        key: _patientSectionKey,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                const Text(
                                  'PATIENT PROFILE',
                                  style: TextStyle(
                                    color: Color(0xFF6B7280),
                                    fontSize: 11,
                                    fontWeight: FontWeight.w600,
                                    letterSpacing: 0.8,
                                  ),
                                ),
                                GestureDetector(
                                  onTap: () => _startBookingWalkthrough(),
                                  behavior: HitTestBehavior.opaque,
                                  child: const Padding(
                                    padding: EdgeInsets.symmetric(
                                      vertical: 4,
                                      horizontal: 2,
                                    ),
                                    child: Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Icon(
                                          LucideIcons.compass,
                                          size: 13,
                                          color: AppColors.primary,
                                        ),
                                        SizedBox(width: 4),
                                        Text(
                                          'How to book',
                                          style: TextStyle(
                                            color: AppColors.primary,
                                            fontSize: 11.5,
                                            fontWeight: FontWeight.w600,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 8),
                                  if (_loadingPatients)
                                    Container(
                                      height: 60,
                                      alignment: Alignment.center,
                                      decoration: BoxDecoration(
                                        color: Colors.white,
                                        borderRadius: BorderRadius.circular(18),
                                        border: Border.all(
                                          color: Colors.grey.shade200,
                                          width: 0.8,
                                        ),
                                      ),
                                      child: const SizedBox.square(
                                        dimension: 20,
                                        child: CircularProgressIndicator(
                                          strokeWidth: 2,
                                        ),
                                      ),
                                    )
                                  else if (_patients.isEmpty)
                                    Container(
                                      padding: const EdgeInsets.all(14),
                                      decoration: BoxDecoration(
                                        color: Colors.white,
                                        borderRadius: BorderRadius.circular(18),
                                        border: Border.all(
                                          color: Colors.grey.shade200,
                                          width: 0.8,
                                        ),
                                      ),
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.stretch,
                                        children: [
                                          Text(
                                            _profileError ??
                                                'Add a patient profile before booking.',
                                            style: const TextStyle(
                                              color: Color(0xFF6B7280),
                                              fontSize: 12,
                                            ),
                                          ),
                                          const SizedBox(height: 10),
                                          OutlinedButton.icon(
                                            onPressed: _addDependent,
                                            icon: const Icon(
                                              Icons.person_add_alt_1_outlined,
                                              size: 16,
                                            ),
                                            label: const Text(
                                              'Add patient profile',
                                            ),
                                            style: OutlinedButton.styleFrom(
                                              foregroundColor:
                                                  AppColors.primary,
                                              side: BorderSide(
                                                color: Colors.grey.shade300,
                                                width: 0.5,
                                              ),
                                              shape: RoundedRectangleBorder(
                                                borderRadius:
                                                    BorderRadius.circular(14),
                                              ),
                                            ),
                                          ),
                                        ],
                                      ),
                                    )
                                  else ...[
                                    // Patient Card
                                    InkWell(
                                      onTap: _openPatientPickerModal,
                                      borderRadius: BorderRadius.circular(18),
                                      child: Container(
                                        padding: const EdgeInsets.all(12),
                                        decoration: BoxDecoration(
                                          color: Colors.white,
                                          borderRadius:
                                              BorderRadius.circular(12),
                                          border: Border.all(
                                            color: Colors.grey.shade200,
                                            width: 0.5,
                                          ),
                                        ),
                                        child: Row(
                                          children: [
                                            Container(
                                              width: 36,
                                              height: 36,
                                              decoration: const BoxDecoration(
                                                color: Color(0xFFE1F5EE),
                                                shape: BoxShape.circle,
                                              ),
                                              alignment: Alignment.center,
                                              child: Text(
                                                patient != null
                                                    ? _patientInitials(
                                                        patient.name,
                                                      )
                                                    : 'P',
                                                style: const TextStyle(
                                                  color: Color(0xFF085041),
                                                  fontSize: 13,
                                                  fontWeight: FontWeight.w600,
                                                ),
                                              ),
                                            ),
                                            const SizedBox(width: 12),
                                            Expanded(
                                              child: Column(
                                                crossAxisAlignment:
                                                    CrossAxisAlignment.start,
                                                children: [
                                                  Text(
                                                    patient?.name ??
                                                        'Select patient',
                                                    style: const TextStyle(
                                                      color: Color(0xFF111827),
                                                      fontSize: 13,
                                                      fontWeight:
                                                          FontWeight.w500,
                                                    ),
                                                  ),
                                                  const SizedBox(height: 2),
                                                  Text(
                                                    patient != null
                                                        ? _relationshipLabel(
                                                            patient
                                                                .relationship,
                                                          )
                                                        : 'No profile selected',
                                                    style: const TextStyle(
                                                      color: Color(0xFF6B7280),
                                                      fontSize: 11,
                                                    ),
                                                  ),
                                                ],
                                              ),
                                            ),
                                            const SizedBox(width: 8),
                                            const Icon(
                                              Icons.keyboard_arrow_down_rounded,
                                              color: Color(0xFF6B7280),
                                              size: 20,
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                    const SizedBox(height: 8),
                                    Row(
                                      mainAxisAlignment:
                                          MainAxisAlignment.start,
                                      children: [
                                        GestureDetector(
                                          onTap: patient == null
                                              ? null
                                              : () async {
                                                  await Navigator.of(
                                                    context,
                                                  ).pushNamed(
                                                    AppRoutes.patientProfile,
                                                    arguments: patient,
                                                  );
                                                  if (mounted) {
                                                    await _loadPatients(
                                                      selectPatientId:
                                                          patient.id,
                                                    );
                                                  }
                                                },
                                          child: const Row(
                                            children: [
                                              Icon(
                                                Icons.badge_outlined,
                                                size: 14,
                                                color: AppColors.primary,
                                              ),
                                              SizedBox(width: 4),
                                              Text(
                                                'View profile',
                                                style: TextStyle(
                                                  fontSize: 12,
                                                  color: AppColors.primary,
                                                  fontWeight: FontWeight.w500,
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                        const Padding(
                                          padding: EdgeInsets.symmetric(
                                            horizontal: 10,
                                          ),
                                          child: SizedBox(
                                            height: 12,
                                            child: VerticalDivider(
                                              width: 1,
                                              thickness: 1,
                                              color: Color(0xFFD1D5DB),
                                            ),
                                          ),
                                        ),
                                        GestureDetector(
                                          onTap: _addDependent,
                                          child: const Row(
                                            children: [
                                              Icon(
                                                Icons.person_add_alt_1_outlined,
                                                size: 14,
                                                color: AppColors.primary,
                                              ),
                                              SizedBox(width: 4),
                                              Text(
                                                'Add dependent',
                                                style: TextStyle(
                                                  fontSize: 12,
                                                  color: AppColors.primary,
                                                  fontWeight: FontWeight.w500,
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                      ],
                                    ),
                                  ],
                                ],
                              ),
                            ),

                            const SizedBox(height: 20),

                            // ─── 3. SERVICE TYPE SECTION ───
                            KeyedSubtree(
                              key: _serviceSectionKey,
                              child: ServiceSelector(
                                selected: _service,
                                blockedBadges: activeConsultation != null
                                    ? {
                                        BookingService.consultation:
                                            activeConsultation
                                                .consultationStatusLabel,
                                      }
                                    : const {},
                                onSelected: (service) {
                                  setState(() => _service = service);
                                },
                              ),
                            ),

                            if (isConsultationBlocked) ...[
                              const SizedBox(height: 12),
                              Container(
                                padding: const EdgeInsets.all(12),
                                decoration: BoxDecoration(
                                  color: const Color(0xFFFEF2F2),
                                  borderRadius: BorderRadius.circular(14),
                                  border: Border.all(
                                    color: const Color(0xFFFCA5A5),
                                    width: 0.8,
                                  ),
                                ),
                                child: Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    const Icon(
                                      Icons.block_rounded,
                                      color: Color(0xFFDC2626),
                                      size: 20,
                                    ),
                                    const SizedBox(width: 8),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          const Text(
                                            'ACTIVE BITE CONSULTATION BOOKING',
                                            style: TextStyle(
                                              color: Color(0xFFB91C1C),
                                              fontWeight: FontWeight.w700,
                                              fontSize: 11,
                                              letterSpacing: 0.5,
                                            ),
                                          ),
                                          const SizedBox(height: 3),
                                          Text(
                                            '${patient!.name} already has a ${activeConsultation.consultationStatusLabel.toLowerCase()} bite consultation on ${activeConsultation.formattedDate}. Double booking is blocked until the current appointment is completed or cancelled.',
                                            style: const TextStyle(
                                              color: Color(0xFF991B1B),
                                              fontSize: 11.5,
                                              height: 1.35,
                                            ),
                                          ),
                                          const SizedBox(height: 6),
                                          InkWell(
                                            onTap: () => Navigator.of(context)
                                                .pushReplacementNamed(
                                              AppRoutes.history,
                                            ),
                                            child: const Text(
                                              'View existing booking in History →',
                                              style: TextStyle(
                                                color: Color(0xFFDC2626),
                                                fontSize: 11.5,
                                                fontWeight: FontWeight.w700,
                                                decoration:
                                                    TextDecoration.underline,
                                              ),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],

                            if (_service == BookingService.consultation &&
                                _urgentPolicy != null) ...[
                              const SizedBox(height: 12),
                              Container(
                                padding: const EdgeInsets.all(12),
                                decoration: BoxDecoration(
                                  color: const Color(0xFFFFFBEB),
                                  borderRadius: BorderRadius.circular(14),
                                  border: Border.all(
                                    color: const Color(0xFFFDE68A),
                                    width: 0.8,
                                  ),
                                ),
                                child: Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    const Text(
                                      '🚨',
                                      style: TextStyle(fontSize: 16),
                                    ),
                                    const SizedBox(width: 8),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          const Text(
                                            'URGENT DAY 0 EXPOSURE ADVISORY',
                                            style: TextStyle(
                                              color: Color(0xFF92400E),
                                              fontWeight: FontWeight.w700,
                                              fontSize: 11,
                                              letterSpacing: 0.5,
                                            ),
                                          ),
                                          const SizedBox(height: 2),
                                          Text(
                                            _urgentPolicy!['urgent_access_policy'] ==
                                                    'refer_to_alternate_facility'
                                                ? 'Animal bite exposure is an emergency. For immediate Day-0 rabies PEP outside operating hours, proceed directly to ${_urgentPolicy!['facility_name'] ?? 'the nearest Emergency Hospital'}${_urgentPolicy!['facility_contact'] != null ? ' (${_urgentPolicy!['facility_contact']})' : ''}.'
                                                : 'Animal bite exposure is an emergency. Emergency walk-ins are accepted 24/7 at the ER Triage counter outside regular clinic hours.',
                                            style: const TextStyle(
                                              color: Color(0xFF78350F),
                                              fontSize: 11.5,
                                              height: 1.35,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],

                            if (_service == BookingService.booster &&
                                _selectedPatient != null &&
                                !_selectedPatient!.hasCompletedPrimary) ...[
                              const SizedBox(height: 12),
                              Container(
                                padding: const EdgeInsets.all(12),
                                decoration: BoxDecoration(
                                  color: const Color(0xFFFEF2F2),
                                  borderRadius: BorderRadius.circular(14),
                                  border: Border.all(
                                    color: const Color(0xFFFCA5A5),
                                    width: 0.8,
                                  ),
                                ),
                                child: Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    const Icon(
                                      Icons.error_outline_rounded,
                                      color: Color(0xFFDC2626),
                                      size: 20,
                                    ),
                                    const SizedBox(width: 8),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          const Text(
                                            'PRIMARY 3-DOSE PEP INCOMPLETE',
                                            style: TextStyle(
                                              color: Color(0xFFB91C1C),
                                              fontWeight: FontWeight.w700,
                                              fontSize: 11,
                                              letterSpacing: 0.5,
                                            ),
                                          ),
                                          const SizedBox(height: 3),
                                          Text(
                                            '${_selectedPatient!.name} has not completed all 3 primary doses (Day 0, Day 3, Day 7). Per DOH guidelines, booster regimen is strictly for fully vaccinated patients. If bitten again, please select "Bite consultation" or complete missing primary doses.',
                                            style: const TextStyle(
                                              color: Color(0xFF991B1B),
                                              fontSize: 11.5,
                                              height: 1.35,
                                            ),
                                          ),
                                          const SizedBox(height: 6),
                                          InkWell(
                                            onTap: () => setState(
                                              () => _service =
                                                  BookingService.consultation,
                                            ),
                                            child: const Text(
                                              'Switch to Bite Consultation →',
                                              style: TextStyle(
                                                color: Color(0xFFDC2626),
                                                fontSize: 11.5,
                                                fontWeight: FontWeight.w700,
                                                decoration:
                                                    TextDecoration.underline,
                                              ),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ] else if (_service == BookingService.booster) ...[
                              const SizedBox(height: 12),
                              Container(
                                padding: const EdgeInsets.all(12),
                                decoration: BoxDecoration(
                                  color: const Color(0xFFEFF6FF),
                                  borderRadius: BorderRadius.circular(14),
                                  border: Border.all(
                                    color: const Color(0xFFBFDBFE),
                                    width: 0.8,
                                  ),
                                ),
                                child: Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    const Icon(
                                      Icons.shield_outlined,
                                      size: 18,
                                      color: Color(0xFF1D4ED8),
                                    ),
                                    const SizedBox(width: 8),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          const Text(
                                            'DOH 2-DOSE BOOSTER PROTOCOL',
                                            style: TextStyle(
                                              color: Color(0xFF1E40AF),
                                              fontWeight: FontWeight.w700,
                                              fontSize: 11,
                                              letterSpacing: 0.5,
                                            ),
                                          ),
                                          const SizedBox(height: 2),
                                          const Text(
                                            'For patients with documented prior complete rabies PEP: only 2 intradermal doses (Day 0 and Day 3) are required. Rabies Immunoglobulin (RIG) is withheld. Day 3 will be automatically scheduled.',
                                            style: TextStyle(
                                              color: Color(0xFF1E3A8A),
                                              fontSize: 11.5,
                                              height: 1.35,
                                            ),
                                          ),
                                          const SizedBox(height: 6),
                                          InkWell(
                                            onTap: () => Navigator.of(
                                              context,
                                            ).pushNamed(
                                              AppRoutes.boosterGuidance,
                                            ),
                                            child: const Text(
                                              'Learn more about the booster protocol →',
                                              style: TextStyle(
                                                color: Color(0xFF2563EB),
                                                fontSize: 11.5,
                                                fontWeight: FontWeight.w600,
                                                decoration:
                                                    TextDecoration.underline,
                                              ),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],

                            const SizedBox(height: 20),

                            // ─── 4. DATE PICKER & 5. BOTTOM CTA ───
                            KeyedSubtree(
                              key: _dateAndConfirmKey,
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  IgnorePointer(
                                    ignoring: isConsultationBlocked,
                                    child: Opacity(
                                      opacity:
                                          isConsultationBlocked ? 0.45 : 1.0,
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.stretch,
                                        children: [
                                          DateSelector(
                                            selectedDate: _selectedDate,
                                            openDaysOfWeek: _openDaysOfWeek,
                                            exceptions: _scheduleExceptions,
                                            onSelected: (date) {
                                              setState(
                                                () => _selectedDate = date,
                                              );
                                            },
                                          ),
                                          const SizedBox(height: 20),
                                          const Text(
                                            'REASON FOR VISIT / NOTES (OPTIONAL)',
                                            style: TextStyle(
                                              color: Color(0xFF6B7280),
                                              fontSize: 11,
                                              fontWeight: FontWeight.w600,
                                              letterSpacing: 0.8,
                                            ),
                                          ),
                                          const SizedBox(height: 8),
                                          TextField(
                                            controller: _notesController,
                                            maxLines: 2,
                                            style: const TextStyle(
                                              fontSize: 13,
                                            ),
                                            decoration: InputDecoration(
                                              hintText:
                                                  'e.g. Follow-up dose, rabies exposure concern, etc.',
                                              hintStyle: const TextStyle(
                                                fontSize: 12,
                                                color: Color(0xFF9CA3AF),
                                              ),
                                              fillColor: Colors.white,
                                              filled: true,
                                              border: OutlineInputBorder(
                                                borderRadius:
                                                    BorderRadius.circular(18),
                                                borderSide: BorderSide(
                                                  color: Colors.grey.shade200,
                                                  width: 0.5,
                                                ),
                                              ),
                                              enabledBorder: OutlineInputBorder(
                                                borderRadius:
                                                    BorderRadius.circular(18),
                                                borderSide: BorderSide(
                                                  color: Colors.grey.shade200,
                                                  width: 0.5,
                                                ),
                                              ),
                                              contentPadding:
                                                  const EdgeInsets.all(12),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                  const SizedBox(height: 24),
                                  BookingSummary(
                                    onConfirm: _continueBooking,
                                    isLoading: _booking,
                                    isDisabled: isConsultationBlocked,
                                    confirmLabel: isConsultationBlocked
                                        ? 'Bite consultation already booked'
                                        : _service ==
                                                BookingService.consultation
                                            ? 'Continue to intake'
                                            : (_selectedPatient != null &&
                                                    !_selectedPatient!
                                                        .hasCompletedPrimary
                                                ? 'Primary PEP incomplete'
                                                : 'Confirm booster booking'),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(height: 16),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
      bottomNavigationBar: MenuNavigation(
        selectedIndex: 1,
        onSelected: _handleNavigation,
        showFabNotch: true,
      ),
      floatingActionButton: PatientActionButton(
        onPressed: () => showDigitalVaccinationCard(context),
      ),
      floatingActionButtonLocation: FloatingActionButtonLocation.centerDocked,
    );
  }
}
