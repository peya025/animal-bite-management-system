import 'package:flutter/material.dart';

import '../../app/app_theme.dart';
import '../../models/booking_draft.dart';

extension BookingServiceDetails on BookingService {
  String get description => switch (this) {
    BookingService.consultation => 'Assessment for a new bite or exposure',
    BookingService.reExposure =>
      'New bite or exposure for previously vaccinated patients',
  };

  IconData get icon => switch (this) {
    BookingService.consultation => Icons.medical_information_outlined,
    BookingService.reExposure => Icons.shield_outlined,
  };
}

class ServiceSelector extends StatelessWidget {
  const ServiceSelector({
    super.key,
    required this.selected,
    required this.onSelected,
    this.blockedBadges = const {},
    this.blockedDescriptions = const {},
  });

  final BookingService selected;
  final ValueChanged<BookingService> onSelected;
  final Map<BookingService, String> blockedBadges;
  final Map<BookingService, String> blockedDescriptions;

  @override
  Widget build(BuildContext context) {
    final isSelectedBlocked = blockedBadges.containsKey(selected);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text(
          'SERVICE TYPE',
          style: TextStyle(
            color: Color(0xFF6B7280),
            fontSize: 11,
            fontWeight: FontWeight.w600,
            letterSpacing: 0.8,
          ),
        ),
        const SizedBox(height: 8),
        for (final service in BookingService.values) ...[
          _ServiceCard(
            service: service,
            isSelected: selected == service,
            blockedBadge: blockedBadges[service],
            blockedDescription: blockedDescriptions[service],
            onTap: () => onSelected(service),
          ),
          const SizedBox(height: 8),
        ],
        if (!isSelectedBlocked) ...[
          const SizedBox(height: 4),
          // Teal notice box
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: const Color(0xFFE1F5EE),
              borderRadius: BorderRadius.circular(14),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Icon(
                  Icons.info_outline_rounded,
                  size: 16,
                  color: Color(0xFF085041),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    selected == BookingService.consultation
                        ? 'Consultation bookings require a bite incident intake form before submission.'
                        : 'Re-exposure visits require a bite incident intake form and Doctor assessment. After verifying your completed 3-dose primary series, the Doctor will determine your treatment plan.',
                    style: const TextStyle(
                      color: Color(0xFF085041),
                      fontSize: 11,
                      height: 1.4,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ],
    );
  }
}

class _ServiceCard extends StatelessWidget {
  const _ServiceCard({
    required this.service,
    required this.isSelected,
    required this.onTap,
    this.blockedBadge,
    this.blockedDescription,
  });

  final BookingService service;
  final bool isSelected;
  final VoidCallback onTap;
  final String? blockedBadge;
  final String? blockedDescription;

  @override
  Widget build(BuildContext context) {
    final isBlocked = blockedBadge != null;
    final bgColor = isBlocked
        ? (isSelected ? const Color(0xFFFEF2F2) : const Color(0xFFF9FAFB))
        : (isSelected ? const Color(0xFFE1F5EE) : Colors.white);
    final borderColor = isBlocked
        ? (isSelected ? const Color(0xFFFCA5A5) : Colors.grey.shade300)
        : (isSelected ? AppColors.primary : Colors.grey.shade200);
    final iconBgColor = isBlocked
        ? const Color(0xFFFEE2E2)
        : (isSelected
              ? AppColors.primary.withValues(alpha: 0.15)
              : Colors.grey.shade100);
    final iconColor = isBlocked
        ? const Color(0xFFDC2626)
        : (isSelected ? AppColors.primary : const Color(0xFF9CA3AF));

    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(18),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 150),
        padding: const EdgeInsets.all(13),
        decoration: BoxDecoration(
          color: bgColor,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(
            color: borderColor,
            width: isSelected ? 1.5 : 0.8,
          ),
          boxShadow: isSelected && !isBlocked
              ? const [
                  BoxShadow(
                    color: Color(0x121D9E75),
                    blurRadius: 10,
                    offset: Offset(0, 3),
                  ),
                ]
              : const [
                  BoxShadow(
                    color: Color(0x06111827),
                    blurRadius: 6,
                    offset: Offset(0, 2),
                  ),
                ],
        ),
        child: Row(
          children: [
            // Left 40x40 icon container
            Container(
              width: 40,
              height: 40,
              decoration: BoxDecoration(
                color: iconBgColor,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(
                isBlocked ? Icons.block_rounded : service.icon,
                size: 20,
                color: iconColor,
              ),
            ),
            const SizedBox(width: 12),
            // Center info
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Wrap(
                    spacing: 6,
                    runSpacing: 4,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      Text(
                        service.label,
                        style: TextStyle(
                          color: isBlocked
                              ? const Color(0xFF7F1D1D)
                              : const Color(0xFF111827),
                          fontSize: 13,
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                      if (isBlocked)
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 7,
                            vertical: 2,
                          ),
                          decoration: BoxDecoration(
                            color: const Color(0xFFFEE2E2),
                            borderRadius: BorderRadius.circular(999),
                            border: Border.all(
                              color: const Color(0xFFFCA5A5),
                              width: 0.6,
                            ),
                          ),
                          child: Text(
                            blockedBadge!,
                            style: const TextStyle(
                              color: Color(0xFFB91C1C),
                              fontSize: 10,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                    ],
                  ),
                  const SizedBox(height: 2),
                  Text(
                    isBlocked
                        ? (blockedDescription ??
                              'Blocked — active booking already exists')
                        : service.description,
                    style: TextStyle(
                      color: isBlocked
                          ? const Color(0xFF991B1B)
                          : const Color(0xFF6B7280),
                      fontSize: 11,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 10),
            // Right indicator
            if (isBlocked)
              const Icon(
                Icons.lock_outline_rounded,
                size: 19,
                color: Color(0xFFDC2626),
              )
            else
              Container(
                width: 20,
                height: 20,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  border: Border.all(
                    color: isSelected
                        ? AppColors.primary
                        : const Color(0xFFD1D5DB),
                    width: isSelected ? 2 : 1.5,
                  ),
                ),
                child: isSelected
                    ? Center(
                        child: Container(
                          width: 10,
                          height: 10,
                          decoration: const BoxDecoration(
                            shape: BoxShape.circle,
                            color: AppColors.primary,
                          ),
                        ),
                      )
                    : null,
              ),
          ],
        ),
      ),
    );
  }
}
