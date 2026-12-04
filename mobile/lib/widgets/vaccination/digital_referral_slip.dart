import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../../app/app_theme.dart';
import '../common/app_toast.dart';

String _humanizeToken(String? raw, {String fallback = '—'}) {
  final trimmed = raw?.trim() ?? '';
  if (trimmed.isEmpty || trimmed == '—') return fallback;
  final normalized = trimmed.toLowerCase();
  const known = <String, String>{
    'transdermal_bite': 'Transdermal Bite',
    'bite': 'Bite',
    'scratch': 'Scratch',
    'scratch_abrasion': 'Scratch / Abrasion',
    'lick': 'Lick / Saliva',
    'nibbling_uncovered_skin': 'Nibbling on Intact Skin',
    'nibbling_broken_skin': 'Nibbling on Broken Skin',
    'handling_ingestion_raw_meat': 'Raw Tissue Handling / Ingestion',
    'non_bite': 'Non-Bite Exposure',
    'unassessed': 'Pending Assessment',
    'dog': 'Dog',
    'cat': 'Cat',
    'other': 'Other Animal',
  };
  if (known.containsKey(normalized)) {
    return known[normalized]!;
  }
  return trimmed
      .replaceAll('_', ' ')
      .split(RegExp(r'\s+'))
      .where((w) => w.isNotEmpty)
      .map((w) => '${w[0].toUpperCase()}${w.substring(1).toLowerCase()}')
      .join(' ');
}

String _formatExposureClassification(Map<String, dynamic> exposure) {
  final rawCat = exposure['category']?.toString().trim() ?? '';
  final hasCategory = rawCat.isNotEmpty && rawCat != '—' && rawCat.toLowerCase() != 'unassessed';
  final catLabel = hasCategory ? 'Category ${rawCat.toUpperCase()}' : 'Unclassified';
  final expType = _humanizeToken(exposure['exposure_type']?.toString(), fallback: 'Bite');
  final animal = _humanizeToken(exposure['animal_type']?.toString(), fallback: '');
  return animal.isNotEmpty
      ? '$catLabel ($expType) · $animal'
      : '$catLabel ($expType)';
}

String _formatAgeGender(Map<String, dynamic> patient) {
  final rawAge = patient['age'];
  final ageNum = rawAge is num ? rawAge : num.tryParse('${rawAge ?? ''}');
  final ageText = ageNum != null ? '${ageNum.toInt()} yrs' : '';
  final genderRaw = patient['gender']?.toString().trim() ?? '';
  final genderText =
      (genderRaw.isNotEmpty && genderRaw != '—') ? genderRaw : '';
  return [
    if (ageText.isNotEmpty) ageText,
    if (genderText.isNotEmpty) genderText,
  ].join(' · ');
}

String _formatExposureDateAndPlace(Map<String, dynamic> exposure) {
  final date = exposure['date_of_exposure']?.toString().trim() ?? '';
  final place = exposure['place_of_exposure']?.toString().trim() ?? '';
  final parts = <String>[
    if (date.isNotEmpty && date != '—') date,
    if (place.isNotEmpty && place != '—') place,
  ];
  return parts.isEmpty ? '—' : parts.join(' · ');
}

/// Formats a clean plain-text official copy of the referral slip for clipboard sharing.
String formatReferralSlipSummaryText(
  Map<String, dynamic> referralSlip, {
  String? qrPayload,
}) {
  final clinic =
      (referralSlip['referring_clinic'] as Map<String, dynamic>?) ?? const {};
  final patient =
      (referralSlip['patient'] as Map<String, dynamic>?) ?? const {};
  final exposure =
      (referralSlip['exposure'] as Map<String, dynamic>?) ?? const {};
  final clinical =
      (referralSlip['clinical'] as Map<String, dynamic>?) ?? const {};
  final doses = (referralSlip['administered_doses'] as List<dynamic>?) ?? const [];
  final effectiveQr = (qrPayload != null && qrPayload.isNotEmpty)
      ? qrPayload
      : referralSlip['qr_payload']?.toString();

  final buffer = StringBuffer()
    ..writeln('DOH RABIES PEP DIGITAL REFERRAL & TRANSFER SLIP')
    ..writeln('==============================================')
    ..writeln('Reference: ${referralSlip['referral_reference'] ?? '—'}')
    ..writeln('Case No.: ${referralSlip['case_number'] ?? '—'}')
    ..writeln('Referring Clinic: ${clinic['name'] ?? 'ABTC'}')
    ..writeln('Referred / Transferred To: ${referralSlip['transferred_to_facility'] ?? '—'}')
    ..writeln('Transfer Date: ${referralSlip['transfer_date'] ?? '—'}')
    ..writeln('Reason: ${referralSlip['transfer_reason'] ?? '—'}')
    ..writeln('')
    ..writeln('PATIENT & EXPOSURE SUMMARY')
    ..writeln(
      'Patient: ${patient['full_name'] ?? '—'}${_formatAgeGender(patient).isNotEmpty ? ' (${_formatAgeGender(patient)})' : ''}',
    )
    ..writeln('Exposure Classification: ${_formatExposureClassification(exposure)}')
    ..writeln('Exposure Date: ${exposure['date_of_exposure'] ?? '—'}')
    ..writeln('Referring Physician: ${clinical['referring_doctor'] ?? 'Attending Physician'}');

  final diagnosis = clinical['diagnosis']?.toString().trim();
  if (diagnosis != null && diagnosis.isNotEmpty) {
    buffer.writeln('Diagnosis / Assessment: $diagnosis');
  }

  buffer
    ..writeln('')
    ..writeln('ADMINISTERED RABIES VACCINATION DOSES');

  if (doses.isEmpty) {
    buffer.writeln('• None recorded yet (referred prior to vaccination).');
  } else {
    for (final raw in doses) {
      if (raw is Map<String, dynamic>) {
        buffer.writeln(
          '• ${raw['period'] ?? 'Dose'}: ${raw['date_given'] ?? '—'} · ${raw['vaccine_brand'] ?? 'ARV'} (${raw['route'] ?? 'ID'}, Lot: ${raw['batch_no'] ?? '—'})',
        );
      }
    }
  }

  if (effectiveQr != null && effectiveQr.isNotEmpty) {
    buffer
      ..writeln('')
      ..writeln('Verification Link: $effectiveQr');
  }

  return buffer.toString().trim();
}

/// Opens a standalone scrollable modal sheet displaying the patient's full
/// official DOH Digital Referral & Transfer Certificate.
Future<void> showDigitalReferralSlip(
  BuildContext context, {
  required Map<String, dynamic> referralSlip,
  String? qrPayload,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (sheetContext) => ConstrainedBox(
      constraints: BoxConstraints(
        maxHeight: MediaQuery.of(context).size.height * 0.92,
      ),
      child: _DigitalReferralSlipModal(
        referralSlip: referralSlip,
        qrPayload: qrPayload,
      ),
    ),
  );
}

class _DigitalReferralSlipModal extends StatelessWidget {
  const _DigitalReferralSlipModal({
    required this.referralSlip,
    this.qrPayload,
  });

  final Map<String, dynamic> referralSlip;
  final String? qrPayload;

  Future<void> _copySummary(BuildContext context) async {
    final text = formatReferralSlipSummaryText(
      referralSlip,
      qrPayload: qrPayload,
    );
    await Clipboard.setData(ClipboardData(text: text));
    if (context.mounted) {
      AppToast.success(
        context,
        'Digital referral slip details copied to clipboard.',
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: const BoxDecoration(
        color: Color(0xFFF4F6F5),
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      child: SafeArea(
        top: false,
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              Center(
                child: Container(
                  width: 36,
                  height: 4,
                  decoration: BoxDecoration(
                    color: const Color(0xFFD1D5DB),
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  const Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Digital Referral Slip',
                          style: TextStyle(
                            color: Color(0xFF111827),
                            fontSize: 17,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        SizedBox(height: 2),
                        Text(
                          'Official DOH Rabies PEP Transfer & Referral Copy',
                          style: TextStyle(
                            color: AppColors.gray500,
                            fontSize: 11,
                          ),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    tooltip: 'Close',
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(LucideIcons.x, size: 18),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              DigitalReferralCardFront(
                referralSlip: referralSlip,
                qrPayload: qrPayload,
                showFullDetails: true,
              ),
              const SizedBox(height: 12),
              DigitalReferralCardBack(
                referralSlip: referralSlip,
              ),
              const SizedBox(height: 14),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton.icon(
                  onPressed: () => _copySummary(context),
                  icon: const Icon(LucideIcons.copy, size: 15),
                  label: const Text(
                    'Copy Official Referral Summary',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFFB45309),
                    foregroundColor: Colors.white,
                    elevation: 0,
                    padding: const EdgeInsets.symmetric(vertical: 11),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(10),
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 8),
              const Text(
                'Present this digital copy to the receiving hospital or ABTC if your printed referral slip is unavailable.',
                textAlign: TextAlign.center,
                style: TextStyle(
                  color: AppColors.gray500,
                  fontSize: 10.5,
                  height: 1.35,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Front face of the Official DOH Digital Referral & Transfer Slip Card.
/// Used both in the eGov-style Digital Card Deck and in the standalone Referral Slip modal.
class DigitalReferralCardFront extends StatelessWidget {
  const DigitalReferralCardFront({
    super.key,
    required this.referralSlip,
    this.qrPayload,
    this.showFullDetails = false,
    this.onFlip,
  });

  final Map<String, dynamic> referralSlip;
  final String? qrPayload;
  final bool showFullDetails;
  final VoidCallback? onFlip;

  @override
  Widget build(BuildContext context) {
    final clinic =
        (referralSlip['referring_clinic'] as Map<String, dynamic>?) ?? const {};
    final patient =
        (referralSlip['patient'] as Map<String, dynamic>?) ?? const {};
    final exposure =
        (referralSlip['exposure'] as Map<String, dynamic>?) ?? const {};
    final clinical =
        (referralSlip['clinical'] as Map<String, dynamic>?) ?? const {};

    final clinicName =
        (clinic['name']?.toString() ?? 'TAGOLOAN ANIMAL BITE TREATMENT CENTER')
            .toUpperCase();
    final facility = referralSlip['transferred_to_facility']?.toString() ??
        'Receiving ABTC / Hospital';
    final transferDate = referralSlip['transfer_date']?.toString() ?? '—';
    final reason = referralSlip['transfer_reason']?.toString() ??
        'Clinical referral / continuity of care';
    final caseNumber = referralSlip['case_number']?.toString() ?? '—';
    final refNo = referralSlip['referral_reference']?.toString() ?? '—';
    final exposureClassificationText = _formatExposureClassification(exposure);
    final effectiveQrPayload = (qrPayload != null && qrPayload!.isNotEmpty)
        ? qrPayload!
        : (referralSlip['qr_payload']?.toString() ?? '');
    final diagnosis = clinical['diagnosis']?.toString().trim() ?? '';
    final doctorName =
        clinical['referring_doctor']?.toString() ?? 'Attending Physician';

    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: const Color(0xFFFDE68A), width: 1),
        boxShadow: const [
          BoxShadow(
            color: Color(0x14111827),
            blurRadius: 16,
            offset: Offset(0, 6),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Official Referral Header Banner
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 11),
            color: const Color(0xFF92400E),
            child: Row(
              children: [
                const Icon(
                  LucideIcons.fileOutput,
                  color: Colors.white,
                  size: 19,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'PATIENT TRANSFER & REFERRAL SLIP',
                        style: TextStyle(
                          color: Colors.white,
                          fontSize: 11.5,
                          fontWeight: FontWeight.w800,
                          letterSpacing: 0.4,
                        ),
                      ),
                      Text(
                        clinicName,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          color: Color(0xFFFEF3C7),
                          fontSize: 9,
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                    ],
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 3.5,
                  ),
                  decoration: BoxDecoration(
                    color: const Color(0xFFD97706),
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: const Text(
                    'DIGITAL COPY',
                    style: TextStyle(
                      color: Colors.white,
                      fontSize: 8.5,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 0.4,
                    ),
                  ),
                ),
              ],
            ),
          ),

          // Destination Facility Highlight Box
          Container(
            margin: const EdgeInsets.fromLTRB(14, 12, 14, 0),
            padding: const EdgeInsets.all(11),
            decoration: BoxDecoration(
              color: const Color(0xFFFFFBEB),
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: const Color(0xFFFCD34D), width: 0.9),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  width: 32,
                  height: 32,
                  decoration: BoxDecoration(
                    color: const Color(0xFFFEF3C7),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: const Icon(
                    Icons.local_hospital_rounded,
                    size: 18,
                    color: Color(0xFFB45309),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'REFERRED / TRANSFERRED TO',
                        style: TextStyle(
                          fontSize: 8.5,
                          fontWeight: FontWeight.w800,
                          color: Color(0xFF92400E),
                          letterSpacing: 0.5,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        facility,
                        style: const TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w800,
                          color: Color(0xFF78350F),
                        ),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        'Transfer Date: $transferDate · Ref: $refNo',
                        style: const TextStyle(
                          fontSize: 10,
                          color: Color(0xFFB45309),
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),

          // Patient Demographics + Exposure + QR
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            (patient['full_name']?.toString() ?? 'PATIENT')
                                .toUpperCase(),
                            style: const TextStyle(
                              fontSize: 13.5,
                              fontWeight: FontWeight.w800,
                              color: AppColors.gray900,
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            [
                              'Case: $caseNumber',
                              if (_formatAgeGender(patient).isNotEmpty)
                                _formatAgeGender(patient),
                            ].join(' · '),
                            style: const TextStyle(
                              fontSize: 10,
                              color: AppColors.gray500,
                              fontWeight: FontWeight.w500,
                            ),
                          ),
                          const SizedBox(height: 8),
                          _SlipInfoField(
                            label: 'EXPOSURE CLASSIFICATION',
                            value: exposureClassificationText,
                            emphasize: true,
                          ),
                          const SizedBox(height: 6),
                          _SlipInfoField(
                            label: 'EXPOSURE DATE & PLACE',
                            value: _formatExposureDateAndPlace(exposure),
                          ),
                        ],
                      ),
                    ),
                    if (effectiveQrPayload.isNotEmpty) ...[
                      const SizedBox(width: 10),
                      Container(
                        padding: const EdgeInsets.all(5),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(
                            color: const Color(0xFFD1D5DB),
                            width: 0.8,
                          ),
                        ),
                        child: QrImageView(
                          data: effectiveQrPayload,
                          version: QrVersions.auto,
                          size: 64,
                          backgroundColor: Colors.white,
                          errorCorrectionLevel: QrErrorCorrectLevel.M,
                        ),
                      ),
                    ],
                  ],
                ),
                const SizedBox(height: 8),
                const Divider(height: 1, color: Color(0xFFE5E7EB)),
                const SizedBox(height: 8),
                _SlipInfoField(
                  label: 'REASON FOR REFERRAL / JUSTIFICATION',
                  value: reason,
                ),
                if (diagnosis.isNotEmpty) ...[
                  const SizedBox(height: 6),
                  _SlipInfoField(
                    label: "DOCTOR'S DIAGNOSIS / CLINICAL ASSESSMENT",
                    value: diagnosis,
                  ),
                ],
                const SizedBox(height: 6),
                Row(
                  children: [
                    Expanded(
                      child: _SlipInfoField(
                        label: 'REFERRING PHYSICIAN',
                        value: doctorName,
                      ),
                    ),
                    if (showFullDetails &&
                        (patient['address']?.toString() ?? '—') != '—')
                      Expanded(
                        child: _SlipInfoField(
                          label: 'PATIENT ADDRESS',
                          value: patient['address'].toString(),
                        ),
                      ),
                  ],
                ),
                if (!showFullDetails) ...[
                  const SizedBox(height: 10),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 6,
                    ),
                    decoration: BoxDecoration(
                      color: const Color(0xFFFFFBEB),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: const Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(
                          Icons.flip_rounded,
                          size: 12,
                          color: Color(0xFFB45309),
                        ),
                        SizedBox(width: 5),
                        Text(
                          'Tap card to flip for administered doses & instructions',
                          style: TextStyle(
                            fontSize: 9.5,
                            fontWeight: FontWeight.w600,
                            color: Color(0xFF92400E),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Back face of the Official DOH Digital Referral & Transfer Slip Card:
/// Administered vaccination doses table + clinical vitals + receiving facility instructions.
class DigitalReferralCardBack extends StatelessWidget {
  const DigitalReferralCardBack({
    super.key,
    required this.referralSlip,
    this.onFlip,
  });

  final Map<String, dynamic> referralSlip;
  final VoidCallback? onFlip;

  @override
  Widget build(BuildContext context) {
    final clinic =
        (referralSlip['referring_clinic'] as Map<String, dynamic>?) ?? const {};
    final clinical =
        (referralSlip['clinical'] as Map<String, dynamic>?) ?? const {};
    final doses =
        (referralSlip['administered_doses'] as List<dynamic>?) ?? const [];
    final instructions =
        (referralSlip['instructions'] as List<dynamic>?) ?? const [];

    final bp = clinical['blood_pressure']?.toString().trim();
    final temp = clinical['temperature']?.toString().trim();
    final weight = clinical['weight']?.toString().trim();
    final hasVitals = (bp != null && bp.isNotEmpty) ||
        (temp != null && temp.isNotEmpty) ||
        (weight != null && weight.isNotEmpty);

    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: const Color(0xFFFDE68A), width: 1),
        boxShadow: const [
          BoxShadow(
            color: Color(0x14111827),
            blurRadius: 16,
            offset: Offset(0, 6),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            color: const Color(0xFF92400E),
            child: Row(
              children: [
                const Icon(
                  LucideIcons.clipboardList,
                  color: Colors.white,
                  size: 17,
                ),
                const SizedBox(width: 8),
                const Expanded(
                  child: Text(
                    'VACCINATION HISTORY & RECEIVING INSTRUCTIONS',
                    style: TextStyle(
                      color: Colors.white,
                      fontSize: 10.5,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 0.4,
                    ),
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 7,
                    vertical: 2.5,
                  ),
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.18),
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: const Text(
                    'BACK SIDE',
                    style: TextStyle(
                      color: Colors.white,
                      fontSize: 8,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text(
                  'RABIES VACCINATION ADMINISTERED',
                  style: TextStyle(
                    fontSize: 9,
                    fontWeight: FontWeight.w800,
                    color: Color(0xFF4B5563),
                    letterSpacing: 0.5,
                  ),
                ),
                const SizedBox(height: 6),
                if (doses.isEmpty)
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: const Color(0xFFF9FAFB),
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(
                        color: const Color(0xFFE5E7EB),
                        width: 0.8,
                      ),
                    ),
                    child: const Text(
                      'No doses recorded yet (patient referred prior to vaccine administration).',
                      style: TextStyle(
                        fontSize: 10.5,
                        color: Color(0xFF6B7280),
                        fontStyle: FontStyle.italic,
                      ),
                    ),
                  )
                else
                  Container(
                    decoration: BoxDecoration(
                      border: Border.all(
                        color: const Color(0xFFE5E7EB),
                        width: 0.8,
                      ),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Column(
                      children: [
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 8,
                            vertical: 5,
                          ),
                          decoration: const BoxDecoration(
                            color: Color(0xFFF3F4F6),
                            borderRadius: BorderRadius.vertical(
                              top: Radius.circular(7),
                            ),
                          ),
                          child: const Row(
                            children: [
                              Expanded(
                                flex: 2,
                                child: Text(
                                  'DOSE',
                                  style: TextStyle(
                                    fontSize: 8.5,
                                    fontWeight: FontWeight.w800,
                                    color: Color(0xFF4B5563),
                                  ),
                                ),
                              ),
                              Expanded(
                                flex: 3,
                                child: Text(
                                  'DATE GIVEN',
                                  style: TextStyle(
                                    fontSize: 8.5,
                                    fontWeight: FontWeight.w800,
                                    color: Color(0xFF4B5563),
                                  ),
                                ),
                              ),
                              Expanded(
                                flex: 4,
                                child: Text(
                                  'BRAND / LOT',
                                  style: TextStyle(
                                    fontSize: 8.5,
                                    fontWeight: FontWeight.w800,
                                    color: Color(0xFF4B5563),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                        for (final raw in doses)
                          if (raw is Map<String, dynamic>)
                            Padding(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 8,
                                vertical: 6,
                              ),
                              child: Row(
                                children: [
                                  Expanded(
                                    flex: 2,
                                    child: Text(
                                      '${raw['period'] ?? '—'} (${raw['route'] ?? 'ID'})',
                                      style: const TextStyle(
                                        fontSize: 9.5,
                                        fontWeight: FontWeight.w700,
                                        color: Color(0xFF059669),
                                      ),
                                    ),
                                  ),
                                  Expanded(
                                    flex: 3,
                                    child: Text(
                                      raw['date_given']?.toString() ?? '—',
                                      style: const TextStyle(
                                        fontSize: 9.5,
                                        color: Color(0xFF374151),
                                      ),
                                    ),
                                  ),
                                  Expanded(
                                    flex: 4,
                                    child: Text(
                                      '${raw['vaccine_brand'] ?? 'ARV'}${(raw['batch_no'] != null && raw['batch_no'] != '—') ? ' (${raw['batch_no']})' : ''}',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(
                                        fontSize: 9.5,
                                        color: Color(0xFF4B5563),
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                      ],
                    ),
                  ),
                if (hasVitals) ...[
                  const SizedBox(height: 10),
                  Text(
                    'RECORDED VITALS: ${[
                      if (bp != null && bp.isNotEmpty) 'BP $bp',
                      if (temp != null && temp.isNotEmpty) 'Temp $temp°C',
                      if (weight != null && weight.isNotEmpty) 'Weight ${weight}kg',
                    ].join(' · ')}',
                    style: const TextStyle(
                      fontSize: 9.5,
                      fontWeight: FontWeight.w600,
                      color: Color(0xFF4B5563),
                    ),
                  ),
                ],
                const SizedBox(height: 10),
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: const Color(0xFFF8FAFC),
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(
                      color: const Color(0xFFE2E8F0),
                      width: 0.8,
                    ),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'INSTRUCTIONS TO RECEIVING HEALTH FACILITY',
                        style: TextStyle(
                          fontSize: 8.5,
                          fontWeight: FontWeight.w800,
                          color: Color(0xFF334155),
                          letterSpacing: 0.4,
                        ),
                      ),
                      const SizedBox(height: 5),
                      for (var i = 0; i < instructions.length; i++)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 3),
                          child: Text(
                            '${i + 1}. ${instructions[i]}',
                            style: const TextStyle(
                              fontSize: 9.5,
                              color: Color(0xFF475569),
                              height: 1.35,
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  'Issued by ${clinic['name'] ?? 'ABTC'} · Contact: ${clinic['contact_number'] ?? '—'}',
                  style: const TextStyle(
                    fontSize: 9,
                    color: Color(0xFF6B7280),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _SlipInfoField extends StatelessWidget {
  const _SlipInfoField({
    required this.label,
    required this.value,
    this.emphasize = false,
  });

  final String label;
  final String value;
  final bool emphasize;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          style: const TextStyle(
            fontSize: 8.5,
            fontWeight: FontWeight.w700,
            color: AppColors.gray500,
            letterSpacing: 0.4,
          ),
        ),
        const SizedBox(height: 1.5),
        Text(
          value,
          style: TextStyle(
            fontSize: 11,
            fontWeight: emphasize ? FontWeight.w800 : FontWeight.w600,
            color: emphasize ? const Color(0xFFB91C1C) : AppColors.gray900,
            height: 1.3,
          ),
        ),
      ],
    );
  }
}
