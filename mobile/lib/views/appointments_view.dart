import 'package:flutter/material.dart';

import '../app/app_theme.dart';
import '../models/appointment_summary.dart';
import '../services/api.dart';
import '../widgets/appointments/appointment_card.dart';
import '../widgets/appointments/appointment_filter.dart';
import '../widgets/common/app_page_header.dart';
import '../widgets/common/app_toast.dart';
import '../widgets/common/empty_state.dart';
import '../widgets/forms/app_text_field.dart';

class AppointmentsView extends StatefulWidget {
  const AppointmentsView({super.key});

  @override
  State<AppointmentsView> createState() => _AppointmentsViewState();
}

class _AppointmentsViewState extends State<AppointmentsView> {
  List<AppointmentSummary> _appointments = const [];
  bool _loading = true;
  String? _error;
  bool _scheduledOnly = true;
  int? _cancellingId;

  static const _activeStatuses = {'pending', 'scheduled', 'confirmed', 'checked_in'};

  int get _scheduledCount => _appointments
      .where((appointment) => _activeStatuses.contains(appointment.status))
      .length;

  @override
  void initState() {
    super.initState();
    _load();
  }

  List<AppointmentSummary> get _visible {
    final appointments = _scheduledOnly
        ? _appointments
              .where((appointment) => _activeStatuses.contains(appointment.status))
              .toList()
        : [..._appointments];
    appointments.sort((a, b) => a.scheduledDate.compareTo(b.scheduledDate));
    return appointments;
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final appointments = await api.appointments() as List<AppointmentSummary>;
      if (mounted) setState(() => _appointments = appointments);
    } catch (error) {
      if (mounted) setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _cancel(AppointmentSummary appointment) async {
    final reason = TextEditingController();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        backgroundColor: AppColors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(28)),
        icon: const Icon(Icons.event_busy_outlined, color: AppColors.error),
        title: const Text(
          'Cancel appointment?',
          style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600),
        ),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: AppColors.surfaceMuted,
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Text(
                  '${appointment.patientName}\n${appointment.formattedDate}',
                  style: const TextStyle(
                    color: AppColors.gray700,
                    fontSize: 12,
                    height: 1.5,
                  ),
                ),
              ),
              const SizedBox(height: 16),
              AppTextField(
                label: 'REASON (OPTIONAL)',
                controller: reason,
                hintText: 'Tell the clinic why you need to cancel',
                minLines: 3,
                maxLines: 3,
                maxLength: 1000,
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Keep appointment'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            style: FilledButton.styleFrom(backgroundColor: AppColors.error),
            child: const Text('Cancel appointment'),
          ),
        ],
      ),
    );
    final cancellationReason = reason.text.trim();
    reason.dispose();
    if (confirmed != true || !mounted) return;

    setState(() => _cancellingId = appointment.id);
    try {
      final updated = await api.cancelAppointment(
        appointmentId: appointment.id,
        reason: cancellationReason.isEmpty ? null : cancellationReason,
      ) as AppointmentSummary;
      if (!mounted) return;
      setState(() {
        _appointments = _appointments
            .map((item) => item.id == updated.id ? updated : item)
            .toList();
      });
      AppToast.success(context, 'Appointment cancelled.');
    } catch (error) {
      if (mounted) {
        AppToast.error(context, error.toString());
      }
    } finally {
      if (mounted) setState(() => _cancellingId = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final visible = _visible;
    return Scaffold(
      backgroundColor: AppColors.pageBackground,
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 520),
            child: RefreshIndicator(
              onRefresh: _load,
              child: CustomScrollView(
                physics: const AlwaysScrollableScrollPhysics(),
                slivers: [
                  SliverPadding(
                    padding: const EdgeInsets.fromLTRB(20, 18, 20, 32),
                    sliver: SliverList.list(
                      children: [
                        AppPageHeader(
                          title: 'Appointments',
                          subtitle: 'Family bookings and schedules.',
                          onBack: () => Navigator.of(context).pop(),
                          centered: true,
                        ),
                        const SizedBox(height: 22),
                        AppointmentFilterControl(
                          scheduledOnly: _scheduledOnly,
                          scheduledCount: _scheduledCount,
                          onChanged: (scheduledOnly) => setState(
                            () => _scheduledOnly = scheduledOnly,
                          ),
                        ),
                        const SizedBox(height: 14),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 14,
                            vertical: 12,
                          ),
                          decoration: BoxDecoration(
                            color: const Color(0xFFEFF6FF),
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(color: const Color(0xFFBFDBFE)),
                          ),
                          child: const Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Icon(
                                Icons.shield_outlined,
                                size: 18,
                                color: Color(0xFF1D4ED8),
                              ),
                              SizedBox(width: 10),
                              Expanded(
                                child: Text(
                                  'Important Note: Follow-up doses from Day 3 to booster cannot be cancelled online. Timely vaccination is required to ensure complete rabies protection. Please contact or visit the clinic if you need assistance.',
                                  style: TextStyle(
                                    fontSize: 11.5,
                                    height: 1.45,
                                    color: Color(0xFF1E3A8A),
                                    fontWeight: FontWeight.w500,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 16),
                        if (_loading)
                          Container(
                            height: 160,
                            alignment: Alignment.center,
                            decoration: BoxDecoration(
                              color: AppColors.surfaceMuted,
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: const SizedBox.square(
                              dimension: 26,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            ),
                          )
                        else if (_error case final message?)
                          EmptyState(
                            icon: Icons.sync_problem_rounded,
                            title: 'Could not load appointments',
                            message: message,
                            actionLabel: 'RETRY',
                            onAction: _load,
                          )
                        else if (visible.isEmpty)
                          EmptyState(
                            icon: Icons.event_available_outlined,
                            title: 'No appointments found',
                            message: _scheduledOnly
                                ? 'You have no scheduled visits right now.'
                                : 'Your appointment activity will appear here.',
                          )
                        else
                          for (final appointment in visible) ...[
                            AppointmentCard(
                              appointment: appointment,
                              onCancel: appointment.canCancel
                                  ? () => _cancel(appointment)
                                  : null,
                              isCancelling:
                                  _cancellingId == appointment.id,
                            ),
                            const SizedBox(height: 10),
                          ],
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
