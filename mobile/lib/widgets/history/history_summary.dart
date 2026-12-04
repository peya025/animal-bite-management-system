import 'package:flutter/material.dart';

class ActiveCaseBanner extends StatelessWidget {
  const ActiveCaseBanner({
    super.key,
    required this.caseNumber,
    required this.nextDoseText,
    required this.dueBadgeText,
    required this.onTap,
    this.isReferred = false,
  });

  final String caseNumber;
  final String nextDoseText;
  final String dueBadgeText;
  final VoidCallback onTap;
  final bool isReferred;

  @override
  Widget build(BuildContext context) {
    final bgColor = isReferred ? const Color(0xFFFFFBEB) : const Color(0xFFE1F5EE);
    final borderColor = isReferred ? const Color(0xFFFDE68A) : const Color(0xFFBBF7D0);
    final outerDotColor = isReferred ? const Color(0x33D97706) : const Color(0x331D9E75);
    final innerDotColor = isReferred ? const Color(0xFFD97706) : const Color(0xFF1D9E75);
    final titleColor = isReferred ? const Color(0xFF92400E) : const Color(0xFF085041);
    final subColor = isReferred ? const Color(0xFFB45309) : const Color(0xFF1D9E75);
    final statusSuffix = isReferred ? 'Referred / Transferred' : 'Active';

    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(18),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
          decoration: BoxDecoration(
            color: bgColor,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(
              color: borderColor,
              width: 0.8,
            ),
            boxShadow: const [
              BoxShadow(
                color: Color(0x08111827),
                blurRadius: 8,
                offset: Offset(0, 2),
              ),
            ],
          ),
          child: Row(
            children: [
              // Pulsing Dot (Outer ring + Inner dot)
              SizedBox(
                width: 12,
                height: 12,
                child: Stack(
                  alignment: Alignment.center,
                  children: [
                    Container(
                      width: 10,
                      height: 10,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: outerDotColor,
                      ),
                    ),
                    Container(
                      width: 8,
                      height: 8,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: innerDotColor,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 10),

              // Center: Case Title & Next dose / referral subtitle
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      '$caseNumber · $statusSuffix',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: titleColor,
                        height: 1.2,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      nextDoseText,
                      style: TextStyle(
                        fontSize: 11,
                        color: subColor,
                        height: 1.2,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),

              // Right column: Due/Referred badge & chevron
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 7,
                      vertical: 2,
                    ),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(
                        color: borderColor,
                        width: 0.5,
                      ),
                    ),
                    child: Text(
                      dueBadgeText,
                      style: TextStyle(
                        fontSize: 10,
                        color: titleColor,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                  const SizedBox(height: 4),
                  Icon(
                    Icons.chevron_right,
                    size: 16,
                    color: innerDotColor,
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

