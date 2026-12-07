import 'package:flutter/material.dart';

import '../app/app_theme.dart';

enum AppNotificationKind { vaccination, appointment, referral, awareness, system }

class AppNotification {
  const AppNotification({
    required this.id,
    required this.type,
    required this.message,
    required this.status,
    required this.createdAt,
    required this.patientName,
    this.patientId,
    this.relationship = 'self',
  });

  final int id;
  final String type;
  final String message;
  final String status;
  final DateTime createdAt;
  final String patientName;
  final int? patientId;
  final String? relationship;

  bool get isRead => status == 'read';

  AppNotificationKind get kind => switch (type) {
    'vaccination_reminder' ||
    'missed_appointment_recall' ||
    'missed_triage_recall' ||
    'missed_treatment_recall' ||
    'upcoming_appointment_reminder' ||
    'digital_card_updated' =>
      AppNotificationKind.vaccination,
    'booking_pending' ||
    'booking_confirmation' ||
    'appointment_checked_in' ||
    'booking_cancelled' ||
    'missed_consultation_recall' =>
      AppNotificationKind.appointment,
    'patient_referred' ||
    'referral_issued' =>
      AppNotificationKind.referral,
    'awareness' => AppNotificationKind.awareness,
    _ => AppNotificationKind.system,
  };

  String get title => switch (type) {
    'booking_pending' => 'Booking pending',
    'booking_confirmation' => 'Appointment confirmed',
    'appointment_checked_in' => 'Checked in',
    'booking_cancelled' => 'Appointment cancelled',
    'vaccination_reminder' => 'Vaccination reminder',
    'missed_triage_recall' => 'Urgent: Missed Doctor Triage & Day 0',
    'missed_treatment_recall' => 'Urgent: Missed Follow-Up Injection',
    'missed_consultation_recall' => 'Missed Doctor Consultation',
    'missed_appointment_recall' => 'Urgent: Missed Appointment Recall',
    'upcoming_appointment_reminder' => 'Upcoming Vaccination Reminder',
    'digital_card_updated' => 'Vaccination card updated',
    'patient_referred' || 'referral_issued' => 'Referral Issued',
    'awareness' => 'Clinic health advisory',
    _ => 'Clinic update',
  };

  String get relativeTime {
    final difference = DateTime.now().difference(createdAt.toLocal());
    if (difference.inMinutes < 1) return 'Just now';
    if (difference.inMinutes < 60) return '${difference.inMinutes}m ago';
    if (difference.inHours < 24) return '${difference.inHours}h ago';
    if (difference.inDays < 7) return '${difference.inDays}d ago';
    final date = createdAt.toLocal();
    return '${date.month}/${date.day}/${date.year}';
  }

  factory AppNotification.fromJson(Map<String, dynamic> json) {
    final patient = json['patient'] as Map<String, dynamic>?;
    final rel = json['relationship'] as String? ?? 'self';
    return AppNotification(
      id: json['notification_id'] as int,
      type: json['type'] as String,
      message: json['message'] as String,
      status: json['status'] as String,
      createdAt: DateTime.parse(json['created_at'] as String),
      patientName: patient?['name'] as String? ?? (patient?['first_name'] != null ? '${patient!['first_name']} ${patient['last_name'] ?? ''}'.trim() : 'Patient'),
      patientId: json['patient_id'] as int? ?? patient?['patient_id'] as int?,
      relationship: rel,
    );
  }

  AppNotification copyWith({String? status}) {
    return AppNotification(
      id: id,
      type: type,
      message: message,
      status: status ?? this.status,
      createdAt: createdAt,
      patientName: patientName,
      patientId: patientId,
      relationship: relationship,
    );
  }
}

extension AppNotificationStyle on AppNotificationKind {
  IconData get icon => switch (this) {
    AppNotificationKind.vaccination => Icons.vaccines_outlined,
    AppNotificationKind.appointment => Icons.event_available_outlined,
    AppNotificationKind.referral => Icons.local_hospital_outlined,
    AppNotificationKind.awareness => Icons.campaign_outlined,
    AppNotificationKind.system => Icons.security_outlined,
  };

  Color get background => switch (this) {
    AppNotificationKind.vaccination => AppColors.primaryLight,
    AppNotificationKind.appointment => const Color(0xFFE8EEFF),
    AppNotificationKind.referral => const Color(0xFFFEF3C7),
    AppNotificationKind.awareness => const Color(0xFFFFF1D6),
    AppNotificationKind.system => const Color(0xFFF0E9FA),
  };

  Color get foreground => switch (this) {
    AppNotificationKind.vaccination => AppColors.primaryDark,
    AppNotificationKind.appointment => const Color(0xFF4867B3),
    AppNotificationKind.referral => const Color(0xFFB45309),
    AppNotificationKind.awareness => const Color(0xFFB86A00),
    AppNotificationKind.system => const Color(0xFF72519A),
  };
}
