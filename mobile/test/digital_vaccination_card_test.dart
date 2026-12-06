import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/widgets/vaccination/digital_vaccination_card.dart';

void main() {
  Map<String, dynamic> buildMultiEpisodePayload() {
    final ep2 = <String, dynamic>{
      'bite_id': 22,
      'episode_number': 2,
      'episode_type': 're_exposure',
      'episode_label': 'Episode 2 · Re-exposure',
      'plan_type': 'two_dose_booster',
      'status': 'ACTIVE',
      'has_booster': true,
      'card': {
        'registry_no': 'BC-2026-0022',
        'hospital_no': '—',
        'exposure_category': 'II',
        'animal_type': 'Cat',
        'date_of_exposure': 'December 6, 2026',
        'date_treatment_started': 'December 6, 2026',
        'place_of_exposure': 'Natumolan',
      },
      'progress': {
        'completed_doses': 1,
        'total_doses': 2,
        'dose_label': '1 of 2 doses',
        'next_dose': {
          'name': 'Booster 2',
          'scheduled_date': 'December 9, 2026',
          'due_text': 'Due in 3 days',
        },
        'has_booster': true,
      },
      'doses': [
        {
          'period': 'Booster 1',
          'dose_number': 0,
          'administered_date': 'December 6, 2026',
          'vaccine_brand': 'Verorab',
          'batch_no': 'LOT-B1',
          'route': 'ID',
          'status': 'completed',
        },
        {
          'period': 'Booster 2',
          'dose_number': 3,
          'scheduled_date': 'December 9, 2026',
          'vaccine_brand': '—',
          'batch_no': '—',
          'route': 'ID',
          'status': 'scheduled',
        },
      ],
      'referral': null,
    };

    final ep1 = <String, dynamic>{
      'bite_id': 11,
      'episode_number': 1,
      'episode_type': 'primary',
      'episode_label': 'Episode 1 · Primary PEP',
      'plan_type': 'full_pep',
      'status': 'COMPLETED',
      'has_booster': false,
      'card': {
        'registry_no': 'BC-2026-0011',
        'hospital_no': '—',
        'exposure_category': 'II',
        'animal_type': 'Dog',
        'date_of_exposure': 'June 1, 2026',
        'date_treatment_started': 'June 1, 2026',
        'place_of_exposure': 'Poblacion',
      },
      'progress': {
        'completed_doses': 3,
        'total_doses': 3,
        'dose_label': '3 of 3 doses',
        'next_dose': null,
        'has_booster': false,
      },
      'doses': [
        {
          'period': 'Day 0',
          'dose_number': 0,
          'administered_date': 'June 1, 2026',
          'vaccine_brand': 'Speeda',
          'batch_no': 'LOT-P1',
          'route': 'ID',
          'status': 'completed',
        },
        {
          'period': 'Day 3',
          'dose_number': 3,
          'administered_date': 'June 4, 2026',
          'vaccine_brand': 'Speeda',
          'batch_no': 'LOT-P1',
          'route': 'ID',
          'status': 'completed',
        },
        {
          'period': 'Day 7',
          'dose_number': 7,
          'administered_date': 'June 8, 2026',
          'vaccine_brand': 'Speeda',
          'batch_no': 'LOT-P1',
          'route': 'ID',
          'status': 'completed',
        },
      ],
      'referral': null,
    };

    return {
      'clinic': {
        'name': 'Tagoloan Animal Bite Treatment Center',
        'doh_accreditation_no': 'DOH-10-001',
        'philhealth_accreditation_no': 'PH-10-001',
        'address': 'Poblacion, Tagoloan',
        'contact_number': '088-567-1234',
      },
      'patient': {
        'patient_id': 7,
        'patient_number': 'PT-2026-0007',
        'full_name': 'Dela Cruz, Juan',
        'philhealth_no': '—',
      },
      'card_token': 'vc_multi_ep_token',
      'qr_payload': 'https://clinic.test/verify/card/vc_multi_ep_token',
      'card': ep2['card'],
      'status': ep2['status'],
      'has_booster': ep2['has_booster'],
      'progress': ep2['progress'],
      'doses': ep2['doses'],
      'referral': null,
      'referrals': const [],
      'episodes': [ep2, ep1],
    };
  }

  testWidgets(
    'Multi-episode payload renders Episode Selector chips and switches displayed doses on tap',
    (WidgetTester tester) async {
      final payload = buildMultiEpisodePayload();

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: InteractiveVaccinationCardDeck(cardData: payload),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Episode selector bar and both chips are visible
      expect(find.byKey(const Key('episode-selector-bar')), findsOneWidget);
      expect(find.text('Ep 2 · Re-exposure'), findsOneWidget);
      expect(find.text('Ep 1 · Primary PEP'), findsOneWidget);

      // Default view shows Episode 2 (latest): Booster 1 & Booster 2
      expect(find.text('Episode 2 · Re-exposure'), findsOneWidget);
      expect(find.text('Booster 1'), findsOneWidget);
      expect(find.text('Booster 2'), findsOneWidget);
      expect(find.text('1 of 2 doses'), findsOneWidget);
      expect(find.text('Day 0'), findsNothing);
      expect(find.text('Day 7'), findsNothing);

      // Tap Episode 1 chip
      await tester.tap(find.byKey(const Key('episode-chip-11')));
      await tester.pumpAndSettle();

      // View switches to Episode 1: Day 0, Day 3, Day 7
      expect(find.text('Episode 1 · Primary PEP'), findsOneWidget);
      expect(find.text('Day 0'), findsOneWidget);
      expect(find.text('Day 3'), findsOneWidget);
      expect(find.text('Day 7'), findsOneWidget);
      expect(find.text('3 of 3 doses'), findsOneWidget);
      expect(find.text('Booster 1'), findsNothing);
      expect(find.text('Booster 2'), findsNothing);
    },
  );

  testWidgets(
    'Single-episode payload hides Episode Selector and renders unchanged',
    (WidgetTester tester) async {
      final singlePayload = buildMultiEpisodePayload();
      final onlyEpisode = (singlePayload['episodes'] as List).last;
      singlePayload['episodes'] = [onlyEpisode];
      singlePayload['doses'] = (onlyEpisode as Map<String, dynamic>)['doses'];
      singlePayload['status'] = onlyEpisode['status'];
      singlePayload['progress'] = onlyEpisode['progress'];

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: InteractiveVaccinationCardDeck(cardData: singlePayload),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('episode-selector-bar')), findsNothing);
      expect(find.text('Episode 1 · Primary PEP'), findsOneWidget);
      expect(find.text('Day 0'), findsOneWidget);
      expect(find.text('Day 3'), findsOneWidget);
      expect(find.text('Day 7'), findsOneWidget);
    },
  );
}
