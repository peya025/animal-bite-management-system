import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/models/app_notification.dart';
import 'package:mobile/widgets/history/history_filters.dart';
import 'package:mobile/widgets/history/history_record_card.dart';
import 'package:mobile/widgets/vaccination/digital_referral_slip.dart';
import 'package:mobile/widgets/vaccination/digital_vaccination_card.dart';
import 'package:qr_flutter/qr_flutter.dart';

void main() {
  final sampleReferralSlip = <String, dynamic>{
    'bite_id': 42,
    'case_number': 'BC-2026-0042',
    'referral_reference': 'REF-BC-2026-0042',
    'status': 'transferred_out',
    'transferred_to_facility': 'Northern Mindanao Medical Center (NMMC)',
    'transfer_date': 'December 4, 2026',
    'transfer_date_iso': '2026-12-04',
    'transfer_reason': 'Requires HRIG and surgical wound repair',
    'referring_clinic': {
      'name': 'Tagoloan Animal Bite Treatment Center',
      'municipality': 'Tagoloan',
      'province': 'Misamis Oriental',
      'address': 'Poblacion, Tagoloan, Misamis Oriental',
      'contact_number': '(088) 567-1234',
      'doh_accreditation_no': 'DOH-10-001',
      'philhealth_accreditation_no': 'PH-10-001',
    },
    'patient': {
      'patient_id': 7,
      'patient_number': 'PT-2026-0007',
      'full_name': 'Dela Cruz, Juan',
      'age': 31,
      'gender': 'Male',
      'date_of_birth': 'May 15, 1995',
      'address': 'Poblacion, Tagoloan',
    },
    'exposure': {
      'category': 'III',
      'exposure_type': 'bite',
      'animal_type': 'dog',
      'date_of_exposure': 'December 4, 2026',
      'place_of_exposure': 'Poblacion, Tagoloan',
    },
    'clinical': {
      'diagnosis': 'Category III dog bite requiring HRIG',
      'referring_doctor': 'Dr. Maria Santos',
      'blood_pressure': '120/80',
      'temperature': '36.8',
      'weight': '68',
    },
    'administered_doses': [
      {
        'period': 'Day 0',
        'dose_number': 0,
        'date_given': 'Dec 4, 2026',
        'vaccine_brand': 'Speeda',
        'route': 'ID',
        'batch_no': 'LOT-2026-01',
        'facility': 'Tagoloan Animal Bite Treatment Center',
      },
    ],
    'instructions': [
      'Inspect bite wound and verify adherence.',
      'Complete remaining scheduled follow-up doses.',
    ],
  };

  test('AppNotification maps patient_referred to referral kind and title', () {
    final notif = AppNotification.fromJson({
      'notification_id': 99,
      'type': 'patient_referred',
      'message': 'Juan Dela Cruz has been referred to NMMC.',
      'status': 'pending',
      'created_at': '2026-12-04T10:00:00Z',
      'patient_id': 7,
      'patient': {'first_name': 'Juan', 'last_name': 'Dela Cruz'},
    });

    expect(notif.kind, AppNotificationKind.referral);
    expect(notif.title, 'Referral Issued');
  });

  test('HistoryRecord parses referrals and transfer-cancelled statuses', () {
    final refRecord = HistoryRecord.fromJson({
      'id': 'ref-42',
      'type': 'referrals',
      'title': 'Referred to Northern Mindanao Medical Center (NMMC)',
      'date_time': 'December 4, 2026 · Referral Slip',
      'status': 'referred',
      'case_number': 'BC-2026-0042',
      'referred_to': 'Northern Mindanao Medical Center (NMMC)',
      'referral_reason': 'Requires HRIG and surgical wound repair',
      'referral_slip': sampleReferralSlip,
    });

    expect(refRecord.type, HistoryFilter.referrals);
    expect(refRecord.status, HistoryStatus.referred);
    expect(refRecord.referralSlip, isNotNull);

    final transferredAppt = HistoryRecord.fromJson({
      'id': 'app-55',
      'type': 'vaccinations',
      'title': 'Anti-rabies vaccine · Day 3',
      'date_time': 'December 7, 2026 · 9:00 AM',
      'status': 'transferred',
      'cancellation_reason': 'Patient Transferred/Referred to NMMC',
    });

    expect(transferredAppt.status, HistoryStatus.transferred);
    expect(
      transferredAppt.cancellationReason,
      'Patient Transferred/Referred to NMMC',
    );
  });

  testWidgets(
    'InteractiveVaccinationCardDeck opens Digital Referral Slip when initialShowReferral is true',
    (WidgetTester tester) async {
      final cardData = <String, dynamic>{
        'clinic': sampleReferralSlip['referring_clinic'],
        'patient': sampleReferralSlip['patient'],
        'card': {
          'registry_no': 'BC-2026-0042',
          'hospital_no': '—',
          'exposure_category': 'III',
          'animal_type': 'dog',
          'date_of_exposure': 'December 4, 2026',
          'date_treatment_started': 'December 4, 2026',
          'place_of_exposure': 'Poblacion, Tagoloan',
        },
        'card_token': 'vc_test_token',
        'qr_payload': 'https://clinic.test/verify/card/vc_test_token',
        'status': 'TRANSFERRED',
        'has_booster': false,
        'progress': {
          'completed_doses': 1,
          'total_doses': 3,
          'dose_label': '1 of 3 doses · Referred',
          'next_dose': null,
          'has_booster': false,
        },
        'doses': [
          {
            'period': 'Day 0',
            'dose_number': 0,
            'administered_date': 'December 4, 2026',
            'vaccine_brand': 'Speeda',
            'batch_no': 'LOT-2026-01',
            'route': 'ID',
            'status': 'completed',
          },
          {
            'period': 'Day 3',
            'dose_number': 3,
            'scheduled_date': 'December 7, 2026',
            'vaccine_brand': '—',
            'batch_no': '—',
            'route': 'ID',
            'status': 'transferred',
          },
        ],
        'referral': sampleReferralSlip,
        'referrals': [sampleReferralSlip],
      };

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: InteractiveVaccinationCardDeck(
                cardData: cardData,
                initialShowReferral: true,
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('PATIENT TRANSFER & REFERRAL SLIP'), findsOneWidget);
      expect(
        find.text('Northern Mindanao Medical Center (NMMC)'),
        findsOneWidget,
      );
      expect(find.text('Dr. Maria Santos'), findsOneWidget);

      final summary = formatReferralSlipSummaryText(
        sampleReferralSlip,
        qrPayload: 'https://clinic.test/verify/card/vc_test_token',
      );
      expect(summary, contains('Northern Mindanao Medical Center (NMMC)'));
      expect(summary, contains('Speeda'));
      expect(summary, contains('REF-BC-2026-0042'));
    },
  );

  testWidgets(
    'MR-1: InteractiveVaccinationCardDeck resets to slide 0 when switching to a non-referred patient',
    (WidgetTester tester) async {
      final referredCardData = <String, dynamic>{
        'clinic': sampleReferralSlip['referring_clinic'],
        'patient': sampleReferralSlip['patient'],
        'card': {
          'registry_no': 'BC-2026-0042',
          'exposure_category': 'III',
          'animal_type': 'dog',
          'date_of_exposure': 'December 4, 2026',
          'date_treatment_started': 'December 4, 2026',
          'place_of_exposure': 'Poblacion, Tagoloan',
        },
        'qr_payload': 'https://clinic.test/verify/card/vc_patient_a',
        'status': 'TRANSFERRED',
        'progress': {'completed_doses': 0, 'total_doses': 3, 'dose_label': 'Referred prior to vaccination'},
        'doses': const [],
        'referral': sampleReferralSlip,
      };

      final activeCardData = <String, dynamic>{
        'clinic': sampleReferralSlip['referring_clinic'],
        'patient': {
          'patient_id': 8,
          'patient_number': 'PT-2026-0008',
          'full_name': 'Dela Cruz, Maria',
          'philhealth_no': '—',
        },
        'card': {
          'registry_no': 'BC-2026-0043',
          'exposure_category': 'II',
          'animal_type': 'cat',
          'date_of_exposure': 'December 4, 2026',
          'date_treatment_started': 'December 4, 2026',
          'place_of_exposure': 'Poblacion, Tagoloan',
        },
        'qr_payload': 'https://clinic.test/verify/card/vc_patient_b',
        'status': 'ACTIVE',
        'progress': {'completed_doses': 1, 'total_doses': 3, 'dose_label': '1 of 3 doses'},
        'doses': const [],
        'referral': null,
      };

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: InteractiveVaccinationCardDeck(
                cardData: referredCardData,
                initialShowReferral: true,
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('PATIENT TRANSFER & REFERRAL SLIP'), findsOneWidget);

      // Switch to non-referred patient B
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: InteractiveVaccinationCardDeck(
                cardData: activeCardData,
                initialShowReferral: true,
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Must reset cleanly to Slide 0 (Official Rabies PEP Card), NOT slide 1 (Past History)
      expect(find.text('Official Rabies PEP Card'), findsOneWidget);
      expect(find.text('DELA CRUZ, MARIA'), findsOneWidget);
    },
  );

  testWidgets(
    'MR-2 & MR-5: DigitalReferralCardFront falls back to embedded qr_payload and humanizes exposure labels',
    (WidgetTester tester) async {
      final slipWithQrAndSnakeCase = <String, dynamic>{
        ...sampleReferralSlip,
        'qr_payload': 'https://clinic.test/verify/card/vc_embedded_qr',
        'exposure': {
          'category': '—',
          'exposure_type': 'transdermal_bite',
          'animal_type': 'dog',
          'date_of_exposure': 'December 4, 2026',
          'place_of_exposure': 'Poblacion',
        },
      };

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: DigitalReferralCardFront(
                referralSlip: slipWithQrAndSnakeCase,
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(QrImageView), findsOneWidget);
      expect(find.text('Unclassified (Transdermal Bite) · Dog'), findsOneWidget);

      final summary = formatReferralSlipSummaryText(slipWithQrAndSnakeCase);
      expect(summary, contains('https://clinic.test/verify/card/vc_embedded_qr'));
      expect(summary, contains('Unclassified (Transdermal Bite) · Dog'));
    },
  );
}
