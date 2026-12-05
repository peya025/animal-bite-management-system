import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// Restricts numeric input to [maxIntegerDigits] digits before an optional
/// decimal point and [maxDecimalDigits] digits after it.
class DecimalNumberInputFormatter extends TextInputFormatter {
  DecimalNumberInputFormatter({
    required this.maxIntegerDigits,
    this.maxDecimalDigits = 1,
  }) : _pattern = RegExp(
         maxDecimalDigits > 0
             ? '^\\d{0,$maxIntegerDigits}(\\.\\d{0,$maxDecimalDigits})?\$'
             : '^\\d{0,$maxIntegerDigits}\$',
       );

  final int maxIntegerDigits;
  final int maxDecimalDigits;
  final RegExp _pattern;

  @override
  TextEditingValue formatEditUpdate(
    TextEditingValue oldValue,
    TextEditingValue newValue,
  ) {
    final text = newValue.text;
    if (text.isEmpty || _pattern.hasMatch(text)) {
      return newValue;
    }
    return oldValue;
  }
}

/// Validates optional referral systolic blood pressure (50–300 mmHg).
String? validateReferralSystolic(String? value, String diastolicText) {
  final sysText = (value ?? '').trim();
  final diaText = diastolicText.trim();
  if (sysText.isEmpty && diaText.isEmpty) return null;
  if (sysText.isEmpty) {
    return 'Systolic is required when diastolic is entered.';
  }
  final sys = int.tryParse(sysText);
  if (sys == null || sys < 50 || sys > 300) {
    return 'Enter systolic between 50 and 300.';
  }
  return null;
}

/// Validates optional referral diastolic blood pressure (30–200 mmHg).
String? validateReferralDiastolic(String? value, String systolicText) {
  final diaText = (value ?? '').trim();
  final sysText = systolicText.trim();
  if (diaText.isEmpty && sysText.isEmpty) return null;
  if (diaText.isEmpty) {
    return 'Diastolic is required when systolic is entered.';
  }
  final dia = int.tryParse(diaText);
  if (dia == null || dia < 30 || dia > 200) {
    return 'Enter diastolic between 30 and 200.';
  }
  return null;
}

/// Validates optional referral temperature (30.0–45.0 °C).
String? validateReferralTemperature(String? value) {
  final text = (value ?? '').trim();
  if (text.isEmpty) return null;
  final temp = double.tryParse(text);
  if (temp == null || temp < 30 || temp > 45) {
    return 'Enter temperature between 30.0 and 45.0 °C.';
  }
  return null;
}

/// Validates optional referral height (20–250 cm).
String? validateReferralHeight(String? value) {
  final text = (value ?? '').trim();
  if (text.isEmpty) return null;
  final val = double.tryParse(text);
  if (val == null || val < 20 || val > 250) {
    return 'Enter height between 20 and 250 cm.';
  }
  return null;
}

/// Validates optional referral weight (0.5–300 kg).
String? validateReferralWeight(String? value) {
  final text = (value ?? '').trim();
  if (text.isEmpty) return null;
  final val = double.tryParse(text);
  if (val == null || val < 0.5 || val > 300) {
    return 'Enter weight between 0.5 and 300 kg.';
  }
  return null;
}

/// Formats systolic and diastolic string inputs into a standardized blood pressure string.
String? formatBloodPressure(String sysInput, String diaInput) {
  final sys = sysInput.trim();
  final dia = diaInput.trim();
  if (sys.isEmpty && dia.isEmpty) return null;
  if (sys.isNotEmpty && dia.isNotEmpty) return '$sys/$dia';
  return sys.isNotEmpty ? sys : dia;
}

/// A status badge widget that displays AHA/DOH clinical category based on systolic and diastolic values.
class BpStatusBadge extends StatelessWidget {
  const BpStatusBadge({
    super.key,
    required this.systolicText,
    required this.diastolicText,
  });

  final String systolicText;
  final String diastolicText;

  @override
  Widget build(BuildContext context) {
    final sys = int.tryParse(systolicText.trim());
    final dia = int.tryParse(diastolicText.trim());
    if (sys == null && dia == null) return const SizedBox.shrink();
    if ((sys != null && (sys < 50 || sys > 300)) ||
        (dia != null && (dia < 30 || dia > 200))) {
      return const SizedBox.shrink();
    }

    final String label;
    final Color bgColor;
    final Color textColor;

    if ((sys != null && sys >= 140) || (dia != null && dia >= 90)) {
      label = 'High BP (Stage 2)';
      bgColor = const Color(0xFFFEE2E2);
      textColor = const Color(0xFF991B1B);
    } else if ((sys != null && sys >= 130) || (dia != null && dia >= 80)) {
      label = 'High BP (Stage 1)';
      bgColor = const Color(0xFFFEF3C7);
      textColor = const Color(0xFF92400E);
    } else if (sys != null && sys >= 120 && (dia == null || dia < 80)) {
      label = 'Elevated BP';
      bgColor = const Color(0xFFFEF9C3);
      textColor = const Color(0xFF854D0E);
    } else if ((sys == null || sys >= 90) && (dia == null || dia >= 60)) {
      label = 'Normal BP';
      bgColor = const Color(0xFFDCFCE7);
      textColor = const Color(0xFF166534);
    } else {
      label = 'Low BP';
      bgColor = const Color(0xFFE0F2FE);
      textColor = const Color(0xFF075985);
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: bgColor,
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: textColor.withValues(alpha: 0.3)),
      ),
      child: Text(
        label,
        style: TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w600,
          color: textColor,
        ),
      ),
    );
  }
}

/// A status badge widget that displays fever and temperature categorization.
class TempStatusBadge extends StatelessWidget {
  const TempStatusBadge({
    super.key,
    required this.temperatureText,
  });

  final String temperatureText;

  @override
  Widget build(BuildContext context) {
    final temp = double.tryParse(temperatureText.trim());
    if (temp == null || temp < 30 || temp > 45) return const SizedBox.shrink();

    final String label;
    final Color bgColor;
    final Color textColor;

    if (temp >= 38.5) {
      label = 'High Fever';
      bgColor = const Color(0xFFFEE2E2);
      textColor = const Color(0xFF991B1B);
    } else if (temp >= 37.6) {
      label = 'Low-grade Fever';
      bgColor = const Color(0xFFFEF3C7);
      textColor = const Color(0xFF92400E);
    } else if (temp >= 36.0 && temp <= 37.5) {
      label = 'Normal (36.0–37.5°C)';
      bgColor = const Color(0xFFDCFCE7);
      textColor = const Color(0xFF166534);
    } else {
      label = 'Low Temperature';
      bgColor = const Color(0xFFE0F2FE);
      textColor = const Color(0xFF075985);
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: bgColor,
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: textColor.withValues(alpha: 0.3)),
      ),
      child: Text(
        label,
        style: TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w600,
          color: textColor,
        ),
      ),
    );
  }
}
