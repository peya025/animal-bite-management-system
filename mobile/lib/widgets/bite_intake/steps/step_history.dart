import 'package:flutter/material.dart';

import '../../../app/app_theme.dart';
import '../../../utils/configured_field_policy.dart';
import '../../menu/menu_surface.dart';
import '../helpers/intake_ui_helpers.dart';

/// Step 4: Previous animal-bite history and prior rabies vaccinations.
class StepHistory extends StatelessWidget {
  const StepHistory({
    super.key,
    required this.policy,
    required this.pastBiteHistory,
    required this.onPastBiteHistoryChanged,
    required this.pastBiteHistoryOptions,
    required this.pastBiteDatesController,
    required this.onChoosePastBiteDate,
    required this.priorPepStatus,
    required this.onPriorPepStatusChanged,
    required this.priorPepStatusOptions,
    required this.priorVaccinationDate,
    required this.onChoosePriorVaccinationDate,
    required this.priorVaccinationFacilityController,
    required this.isSubmitting,
  });

  final ConfiguredFieldPolicy policy;
  final String? pastBiteHistory;
  final ValueChanged<String?> onPastBiteHistoryChanged;
  final Map<String, String> pastBiteHistoryOptions;
  final TextEditingController pastBiteDatesController;
  final VoidCallback onChoosePastBiteDate;
  final String? priorPepStatus;
  final ValueChanged<String?> onPriorPepStatusChanged;
  final Map<String, String> priorPepStatusOptions;
  final DateTime? priorVaccinationDate;
  final VoidCallback onChoosePriorVaccinationDate;
  final TextEditingController priorVaccinationFacilityController;
  final bool isSubmitting;

  String _formatDate(DateTime date) => date.toIso8601String().split('T').first;

  @override
  Widget build(BuildContext context) {
    final showPastBite = policy.isIntakeFieldVisible('past_bite_history');
    final reqPastBite = policy.isIntakeFieldRequired('past_bite_history');
    final showPriorPep = policy.isPriorPepVisible(
      pastBiteHistory: pastBiteHistory,
    );
    final reqPriorPep = policy.isIntakeFieldRequired(
      'prior_pep_status',
      pastBiteHistory: pastBiteHistory,
    );

    return MenuSurface(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const IntakeSectionHeader(
            icon: Icons.history_rounded,
            title: 'Previous history',
          ),
          const SizedBox(height: 4),
          const Text(
            'Past bite incidents and previous rabies vaccinations. Clinic staff will verify prior records.',
            style: TextStyle(fontSize: 12, color: AppColors.gray600),
          ),
          const SizedBox(height: 16),

          if (showPastBite) ...[
            IntakeFieldLabel(
              reqPastBite
                  ? 'Previous animal-bite history *'
                  : 'Previous animal-bite history',
            ),
            DropdownButtonFormField<String>(
              isExpanded: true,
              initialValue: pastBiteHistory,
              hint: const Text('Select answer'),
              items: [
                if (!reqPastBite && pastBiteHistory != null)
                  const DropdownMenuItem<String>(
                    value: null,
                    child: Text('Not specified'),
                  ),
                ...pastBiteHistoryOptions.entries.map(
                  (entry) => DropdownMenuItem(
                    value: entry.key,
                    child: Text(
                      entry.value,
                      style: const TextStyle(fontSize: 13),
                    ),
                  ),
                ),
              ],
              validator: (v) => (reqPastBite && (v == null || v.isEmpty))
                  ? 'Please select your previous animal-bite history.'
                  : null,
              onChanged: isSubmitting ? null : onPastBiteHistoryChanged,
            ),
            if (pastBiteHistory == 'yes') ...[
              const SizedBox(height: 14),
              const IntakeFieldLabel('Approximate previous bite date or dates'),
              TextFormField(
                controller: pastBiteDatesController,
                enabled: !isSubmitting,
                decoration: InputDecoration(
                  hintText: 'e.g. June 2024',
                  helperText:
                      'Use the calendar, or type an approximate month/year. You can add more than one date.',
                  helperMaxLines: 3,
                  suffixIcon: IconButton(
                    tooltip: 'Choose previous bite date',
                    onPressed: isSubmitting ? null : onChoosePastBiteDate,
                    icon: const Icon(Icons.event_outlined),
                  ),
                ),
              ),
            ],
            if (showPriorPep) const SizedBox(height: 16),
          ],

          if (showPriorPep) ...[
            IntakeFieldLabel(
              reqPriorPep
                  ? 'Previous PEP / rabies vaccination *'
                  : 'Previous PEP / rabies vaccination',
            ),
            DropdownButtonFormField<String>(
              isExpanded: true,
              initialValue: priorPepStatus,
              hint: const Text('Select status'),
              items: [
                if (!reqPriorPep && priorPepStatus != null)
                  const DropdownMenuItem<String>(
                    value: null,
                    child: Text('Not specified'),
                  ),
                ...priorPepStatusOptions.entries.map(
                  (entry) => DropdownMenuItem(
                    value: entry.key,
                    child: Text(
                      entry.value,
                      style: const TextStyle(fontSize: 13),
                    ),
                  ),
                ),
              ],
              validator: (v) => (reqPriorPep && (v == null || v.isEmpty))
                  ? 'Please select your previous rabies vaccination status.'
                  : null,
              onChanged: isSubmitting ? null : onPriorPepStatusChanged,
            ),
            if (priorPepStatus == 'completed' ||
                priorPepStatus == 'incomplete') ...[
              const SizedBox(height: 14),
              const IntakeFieldLabel('Approximate date of previous PEP'),
              InkWell(
                onTap: isSubmitting ? null : onChoosePriorVaccinationDate,
                child: InputDecorator(
                  decoration: const InputDecoration(
                    suffixIcon: Icon(Icons.event_outlined),
                  ),
                  child: Text(
                    priorVaccinationDate == null
                        ? 'Select date (optional)'
                        : _formatDate(priorVaccinationDate!),
                  ),
                ),
              ),
              const SizedBox(height: 14),
              const IntakeFieldLabel('Previous PEP facility'),
              TextFormField(
                controller: priorVaccinationFacilityController,
                enabled: !isSubmitting,
                textCapitalization: TextCapitalization.words,
                decoration: const InputDecoration(
                  hintText: 'e.g. Tagoloan RHU, NMMC, etc.',
                ),
              ),
            ],
          ],
        ],
      ),
    );
  }
}
