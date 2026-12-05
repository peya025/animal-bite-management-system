import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/models/appointment_summary.dart';
import 'package:mobile/views/booking_view.dart';

void main() {
  group('AppointmentSummary.isActiveConsultation', () {
    final today = DateTime.now();
    final tomorrow = DateTime(today.year, today.month, today.day + 1);
    final yesterday = DateTime(today.year, today.month, today.day - 1);

    test('returns true for upcoming confirmed, pending, scheduled, and checked_in consultations', () {
      for (final status in ['confirmed', 'pending', 'scheduled', 'checked_in']) {
        final appt = AppointmentSummary(
          id: 1,
          patientId: 101,
          patientName: 'Juan Dela Cruz',
          type: 'consultation',
          scheduledDate: tomorrow,
          status: status,
        );
        expect(appt.isActiveConsultation, isTrue, reason: 'status=$status');
      }
    });

    test('returns true for checked_in consultation even if scheduled date was yesterday', () {
      final appt = AppointmentSummary(
        id: 2,
        patientId: 101,
        patientName: 'Juan Dela Cruz',
        type: 'consultation',
        scheduledDate: yesterday,
        status: 'checked_in',
      );
      expect(appt.isActiveConsultation, isTrue);
    });

    test('returns false for completed, cancelled, missed, or non-consultation appointments', () {
      for (final status in ['completed', 'cancelled', 'missed', 'no_show']) {
        final appt = AppointmentSummary(
          id: 3,
          patientId: 101,
          patientName: 'Juan Dela Cruz',
          type: 'consultation',
          scheduledDate: tomorrow,
          status: status,
        );
        expect(appt.isActiveConsultation, isFalse, reason: 'status=$status');
      }

      final vaccination = AppointmentSummary(
        id: 4,
        patientId: 101,
        patientName: 'Juan Dela Cruz',
        type: 'vaccination',
        scheduledDate: tomorrow,
        status: 'confirmed',
      );
      expect(vaccination.isActiveConsultation, isFalse);
    });
  });

  group('BookingView duplicate bite consultation blocking', () {
    testWidgets('blocks bite consultation when selected patient has a confirmed consultation', (tester) async {
      final tomorrow = DateTime.now().add(const Duration(days: 1));
      final confirmedConsultation = AppointmentSummary(
        id: 501,
        patientId: 101, // Juan Dela Cruz (Self) in MockData
        patientName: 'Juan Dela Cruz',
        type: 'consultation',
        scheduledDate: tomorrow,
        status: 'confirmed',
      );

      await tester.pumpWidget(
        MaterialApp(
          home: BookingView(
            initialAppointments: [confirmedConsultation],
          ),
        ),
      );

      // Let MockMobileApi.patients() and scheduleSummary() resolve
      await tester.pumpAndSettle(const Duration(seconds: 2));

      expect(find.text('ACTIVE BITE CONSULTATION BOOKING'), findsOneWidget);
      expect(find.text('Confirmed'), findsOneWidget);

      await tester.scrollUntilVisible(
        find.text('Bite consultation already booked'),
        300,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('Bite consultation already booked'), findsOneWidget);

      final submitButton = tester.widget<ElevatedButton>(
        find.widgetWithText(ElevatedButton, 'Bite consultation already booked'),
      );
      expect(submitButton.onPressed, isNull);
    });

    testWidgets('allows bite consultation when selected patient has no active consultation', (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: BookingView(
            initialAppointments: [],
          ),
        ),
      );

      await tester.pumpAndSettle(const Duration(seconds: 2));

      expect(find.text('ACTIVE BITE CONSULTATION BOOKING'), findsNothing);

      await tester.scrollUntilVisible(
        find.text('Continue to intake'),
        300,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('Continue to intake'), findsOneWidget);

      final submitButton = tester.widget<ElevatedButton>(
        find.widgetWithText(ElevatedButton, 'Continue to intake'),
      );
      expect(submitButton.onPressed, isNotNull);
    });
  });
}
