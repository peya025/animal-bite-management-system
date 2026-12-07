// ignore_for_file: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../helpers/required_intake_group.dart';

import '../../../app/app_theme.dart';
import '../../../services/psgc_service.dart';
import '../../../utils/configured_field_policy.dart';
import '../../menu/menu_surface.dart';
import '../constants/referral_locations.dart';
import '../helpers/intake_ui_helpers.dart';
import '../helpers/vitals_helper.dart';

/// Step 2: Incident details, location, narrative, and optional facility referral with vitals.
class StepIncident extends StatelessWidget {
  const StepIncident({
    super.key,
    required this.policy,
    required this.biteDateController,
    required this.onChooseBiteDate,
    this.onClearBiteDate,
    required this.incidentTime,
    required this.onChooseIncidentTime,
    required this.purokController,
    this.provinces = const [],
    required this.municipalities,
    required this.barangays,
    this.selectedProvinceCode,
    required this.selectedMunicipalityCode,
    required this.selectedBarangayCode,
    this.loadingProvinces = false,
    required this.loadingMunicipalities,
    required this.loadingBarangays,
    this.onProvinceChanged,
    required this.onMunicipalityChanged,
    required this.onBarangayChanged,
    required this.siteWashed,
    required this.onSiteWashedChanged,
    required this.washMethod,
    required this.onWashMethodChanged,
    required this.washMethods,
    required this.washDurationController,
    required this.selectedExposureTypes,
    required this.onToggleExposureType,
    required this.exposureModes,
    required this.selectedBodyPartGroups,
    required this.onToggleBodyPartGroup,
    required this.bodyPartGroups,
    required this.bodyPartDetailController,
    required this.descriptionController,
    required this.isReferred,
    required this.onReferredChanged,
    required this.referralMunicipalityCode,
    required this.onReferralMunicipalityChanged,
    required this.referralBarangayName,
    required this.onReferralBarangayChanged,
    required this.referralFacilityController,
    required this.referralPhotoName,
    this.referralPhotoData,
    this.pickingPhoto = false,
    required this.onAttachPhoto,
    required this.onRemovePhoto,
    required this.referralSystolicController,
    required this.referralDiastolicController,
    required this.referralTemperatureController,
    required this.referralHeightController,
    required this.referralWeightController,
    required this.referralProviderController,
    required this.isSubmitting,
  });

  final ConfiguredFieldPolicy policy;
  final TextEditingController biteDateController;
  final VoidCallback onChooseBiteDate;
  final VoidCallback? onClearBiteDate;
  final TimeOfDay? incidentTime;
  final VoidCallback onChooseIncidentTime;
  final TextEditingController purokController;
  final List<PsgcLocation> provinces;
  final List<PsgcLocation> municipalities;
  final List<PsgcLocation> barangays;
  final String? selectedProvinceCode;
  final String? selectedMunicipalityCode;
  final String? selectedBarangayCode;
  final bool loadingProvinces;
  final bool loadingMunicipalities;
  final bool loadingBarangays;
  final ValueChanged<String?>? onProvinceChanged;
  final ValueChanged<String?> onMunicipalityChanged;
  final ValueChanged<String?> onBarangayChanged;
  final bool? siteWashed;
  final ValueChanged<bool?> onSiteWashedChanged;
  final String? washMethod;
  final ValueChanged<String?> onWashMethodChanged;
  final Map<String, String> washMethods;
  final TextEditingController washDurationController;
  final List<String> selectedExposureTypes;
  final ValueChanged<String> onToggleExposureType;
  final Map<String, String> exposureModes;
  final List<String> selectedBodyPartGroups;
  final ValueChanged<String> onToggleBodyPartGroup;
  final Map<String, String> bodyPartGroups;
  final TextEditingController bodyPartDetailController;
  final TextEditingController descriptionController;
  final bool isReferred;
  final ValueChanged<bool> onReferredChanged;
  final String? referralMunicipalityCode;
  final ValueChanged<String?> onReferralMunicipalityChanged;
  final String? referralBarangayName;
  final ValueChanged<String?> onReferralBarangayChanged;
  final TextEditingController referralFacilityController;
  final String? referralPhotoName;
  final String? referralPhotoData;
  final bool pickingPhoto;
  final VoidCallback onAttachPhoto;
  final VoidCallback onRemovePhoto;
  final TextEditingController referralSystolicController;
  final TextEditingController referralDiastolicController;
  final TextEditingController referralTemperatureController;
  final TextEditingController referralHeightController;
  final TextEditingController referralWeightController;
  final TextEditingController referralProviderController;
  final bool isSubmitting;

  @override
  Widget build(BuildContext context) {
    final showDate = policy.isIntakeFieldVisible('bite_date');
    final reqDate = policy.isIntakeFieldRequired('bite_date');
    final showPlace = policy.isIntakeFieldVisible('bite_place');
    final reqPlace = policy.isIntakeFieldRequired('bite_place');
    final showWash = policy.isIntakeFieldVisible('site_washed');
    final reqWash = policy.isIntakeFieldRequired('site_washed');
    final showExposure = policy.isIntakeFieldVisible('exposure_type');
    final reqExposure = policy.isIntakeFieldRequired('exposure_type');
    final showWound = policy.isIntakeFieldVisible('wound_location');
    final reqWound = policy.isIntakeFieldRequired('wound_location');
    final showDescription = policy.isIntakeFieldVisible('patient_description');
    final reqDescription = policy.isIntakeFieldRequired('patient_description');

    return MenuSurface(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const IntakeSectionHeader(
            icon: Icons.event_outlined,
            title: 'Incident details',
          ),
          const SizedBox(height: 4),
          const Text(
            'Provide factual information regarding when, where, and how the exposure happened.',
            style: TextStyle(fontSize: 12, color: AppColors.gray600),
          ),
          const SizedBox(height: 14),

          if (showDate) ...[
            IntakeFieldLabel(
              reqDate ? 'Date of incident *' : 'Date of incident',
            ),
            TextFormField(
              controller: biteDateController,
              validator: (value) {
                final text = (value ?? '').trim();
                if (text.isEmpty) {
                  return reqDate ? 'Please select the incident date.' : null;
                }
                final date = DateTime.tryParse(text);
                if (date == null) return 'Please select the incident date.';
                if (date.isAfter(DateUtils.dateOnly(DateTime.now()))) {
                  return 'The incident date must be today or earlier.';
                }
                return null;
              },
              readOnly: true,
              onTap: isSubmitting ? null : onChooseBiteDate,
              decoration: InputDecoration(
                hintText: reqDate ? null : 'Select date (optional)',
                suffixIcon: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (!reqDate &&
                        biteDateController.text.isNotEmpty &&
                        onClearBiteDate != null)
                      IconButton(
                        tooltip: 'Clear incident date',
                        onPressed: isSubmitting ? null : onClearBiteDate,
                        icon: const Icon(Icons.close_rounded, size: 18),
                      ),
                    IconButton(
                      tooltip: 'Choose incident date',
                      onPressed: isSubmitting ? null : onChooseBiteDate,
                      icon: const Icon(Icons.event_outlined),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 16),
          ],

          // Time of incident
          const IntakeFieldLabel('Approximate time of incident'),
          InkWell(
            onTap: isSubmitting ? null : onChooseIncidentTime,
            child: InputDecorator(
              decoration: const InputDecoration(
                suffixIcon: Icon(Icons.schedule_outlined),
              ),
              child: Text(
                incidentTime?.format(context) ?? 'Select time (optional)',
              ),
            ),
          ),
          const SizedBox(height: 16),

          if (showPlace) ...[
            IntakeFieldLabel(
              reqPlace ? 'Place of incident *' : 'Place of incident',
            ),
            const SizedBox(height: 4),

            if (provinces.isNotEmpty && onProvinceChanged != null) ...[
              const IntakeFieldLabel('Province'),
              DropdownButtonFormField<String>(
                isExpanded: true,
                initialValue: provinces.any((p) => p.code == selectedProvinceCode)
                    ? selectedProvinceCode
                    : null,
                hint: Text(
                  loadingProvinces ? 'Loading provinces...' : 'Select province',
                ),
                items: provinces
                    .map(
                      (p) => DropdownMenuItem(
                        value: p.code,
                        child: Text(
                          p.name,
                          style: const TextStyle(fontSize: 13),
                        ),
                      ),
                    )
                    .toList(),
                onChanged: isSubmitting || loadingProvinces
                    ? null
                    : onProvinceChanged,
              ),
              const SizedBox(height: 10),
            ],

            // Municipality
            IntakeFieldLabel(reqPlace ? 'Municipality *' : 'Municipality'),
            municipalities.isEmpty && !loadingMunicipalities
                ? TextFormField(
                    controller: purokController,
                    enabled: !isSubmitting,
                    validator: (value) =>
                        (reqPlace && (value == null || value.trim().isEmpty))
                        ? 'Please enter the place of incident.'
                        : null,
                    decoration: const InputDecoration(
                      hintText: 'e.g. Barangay 5, Tagoloan',
                    ),
                    textCapitalization: TextCapitalization.words,
                  )
                : DropdownButtonFormField<String>(
                    isExpanded: true,
                    initialValue: selectedMunicipalityCode,
                    hint: Text(
                      loadingMunicipalities
                          ? 'Loading municipalities...'
                          : 'Select municipality',
                    ),
                    items: [
                      if (!reqPlace)
                        const DropdownMenuItem<String>(
                          value: null,
                          child: Text(
                            'Not specified',
                            style: TextStyle(fontSize: 13),
                          ),
                        ),
                      ...municipalities.map(
                        (m) => DropdownMenuItem(
                          value: m.code,
                          child: Text(
                            m.name,
                            style: const TextStyle(fontSize: 13),
                          ),
                        ),
                      ),
                    ],
                    validator: (value) {
                      if (!reqPlace) return null;
                      if ((value == null || value.isEmpty) &&
                          purokController.text.trim().isEmpty) {
                        return 'Please select the municipality.';
                      }
                      return null;
                    },
                    onChanged: isSubmitting || loadingMunicipalities
                        ? null
                        : onMunicipalityChanged,
                  ),
            const SizedBox(height: 10),

            if (municipalities.isNotEmpty) ...[
              IntakeFieldLabel(reqPlace ? 'Barangay *' : 'Barangay'),
              DropdownButtonFormField<String>(
                isExpanded: true,
                initialValue: selectedBarangayCode,
                hint: Text(
                  loadingBarangays
                      ? 'Loading barangays...'
                      : selectedMunicipalityCode == null
                      ? 'Select municipality first'
                      : 'Select barangay',
                ),
                items: barangays
                    .map(
                      (b) => DropdownMenuItem(
                        value: b.code,
                        child: Text(
                          b.name,
                          style: const TextStyle(fontSize: 13),
                        ),
                      ),
                    )
                    .toList(),
                validator: (value) {
                  if (!reqPlace) return null;
                  if (selectedMunicipalityCode != null &&
                      !loadingBarangays &&
                      barangays.isNotEmpty &&
                      (value == null || value.isEmpty)) {
                    return 'Please select the barangay.';
                  }
                  return null;
                },
                onChanged:
                    isSubmitting ||
                        loadingBarangays ||
                        selectedMunicipalityCode == null
                    ? null
                    : onBarangayChanged,
              ),
              const SizedBox(height: 10),
            ],

            const IntakeFieldLabel('Purok / Zone / Street'),
            TextFormField(
              controller: purokController,
              enabled: !isSubmitting,
              decoration: const InputDecoration(
                hintText: 'e.g. Purok 3, Rizal St.',
              ),
              textCapitalization: TextCapitalization.words,
            ),
            const SizedBox(height: 16),
          ],

          if (showWash) ...[
            RequiredIntakeGroup(
              key: const ValueKey('site-washed-validation'),
              valid: !reqWash || siteWashed != null,
              message: 'Please indicate whether the wound was washed.',
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  IntakeFieldLabel(
                    reqWash
                        ? 'Was the wound / site washed? *'
                        : 'Was the wound / site washed?',
                  ),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      ChoiceChip(
                        label: const Text('Yes'),
                        selected: siteWashed == true,
                        selectedColor: const Color(0xFFE1F5EE),
                        onSelected: isSubmitting
                            ? null
                            : (selected) => onSiteWashedChanged(
                                selected ? true : (reqWash ? true : null),
                              ),
                      ),
                      ChoiceChip(
                        label: const Text('No'),
                        selected: siteWashed == false,
                        selectedColor: const Color(0xFFE1F5EE),
                        onSelected: isSubmitting
                            ? null
                            : (selected) => onSiteWashedChanged(
                                selected ? false : (reqWash ? false : null),
                              ),
                      ),
                    ],
                  ),
                  if (siteWashed == true) ...[
                    const SizedBox(height: 12),
                    const IntakeFieldLabel('Washing method (optional)'),
                    DropdownButtonFormField<String>(
                      isExpanded: true,
                      initialValue: washMethod,
                      hint: const Text('Select washing method'),
                      items: washMethods.entries
                          .map(
                            (e) => DropdownMenuItem(
                              value: e.key,
                              child: Text(
                                e.value,
                                style: const TextStyle(fontSize: 13),
                              ),
                            ),
                          )
                          .toList(),
                      onChanged: isSubmitting ? null : onWashMethodChanged,
                    ),
                    const SizedBox(height: 10),
                    const IntakeFieldLabel(
                      'Washing duration in minutes (optional)',
                    ),
                    TextFormField(
                      controller: washDurationController,
                      enabled: !isSubmitting,
                      keyboardType: TextInputType.number,
                      validator: (v) {
                        final text = (v ?? '').trim();
                        if (text.isEmpty) return null;
                        final mins = int.tryParse(text);
                        if (mins == null || mins < 0 || mins > 240) {
                          return 'Enter minutes between 0 and 240.';
                        }
                        return null;
                      },
                      decoration: const InputDecoration(hintText: 'e.g. 15'),
                    ),
                  ],
                  const SizedBox(height: 16),
                ],
              ),
            ),
          ],

          if (showExposure)
            RequiredIntakeGroup(
              key: const ValueKey('exposure-validation'),
              valid: !reqExposure || selectedExposureTypes.isNotEmpty,
              message: 'Please select the mode of exposure.',
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  IntakeFieldLabel(
                    reqExposure ? 'Mode of exposure *' : 'Mode of exposure',
                  ),
                  const Text(
                    'Select all that apply',
                    style: TextStyle(fontSize: 11.5, color: AppColors.gray600),
                  ),
                  const SizedBox(height: 4),
                  ...exposureModes.entries.map(
                    (opt) => CheckboxListTile(
                      value: selectedExposureTypes.contains(opt.key),
                      controlAffinity: ListTileControlAffinity.leading,
                      title: Text(
                        opt.value,
                        style: const TextStyle(fontSize: 13),
                      ),
                      contentPadding: EdgeInsets.zero,
                      visualDensity: VisualDensity.compact,
                      activeColor: AppColors.primary,
                      onChanged: isSubmitting
                          ? null
                          : (_) => onToggleExposureType(opt.key),
                    ),
                  ),
                  const SizedBox(height: 16),
                ],
              ),
            ),

          if (showWound) ...[
            RequiredIntakeGroup(
              key: const ValueKey('body-part-validation'),
              valid:
                  !reqWound ||
                  selectedBodyPartGroups.isNotEmpty ||
                  bodyPartDetailController.text.trim().isNotEmpty,
              message: 'Please select the body-part group.',
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  IntakeFieldLabel(
                    reqWound ? 'Body-part group *' : 'Body-part group',
                  ),
                  const Text(
                    'Select all that apply',
                    style: TextStyle(fontSize: 11.5, color: AppColors.gray600),
                  ),
                  const SizedBox(height: 4),
                  ...bodyPartGroups.entries.map(
                    (opt) => CheckboxListTile(
                      value: selectedBodyPartGroups.contains(opt.key),
                      controlAffinity: ListTileControlAffinity.leading,
                      title: Text(
                        opt.value,
                        style: const TextStyle(fontSize: 13),
                      ),
                      contentPadding: EdgeInsets.zero,
                      visualDensity: VisualDensity.compact,
                      activeColor: AppColors.primary,
                      onChanged: isSubmitting
                          ? null
                          : (_) => onToggleBodyPartGroup(opt.key),
                    ),
                  ),
                  const SizedBox(height: 16),
                ],
              ),
            ),
            const IntakeFieldLabel('Specific body part or wound location'),
            TextFormField(
              controller: bodyPartDetailController,
              enabled: !isSubmitting,
              textCapitalization: TextCapitalization.sentences,
              decoration: const InputDecoration(
                hintText: 'e.g. palm, index finger, lower leg',
              ),
            ),
            const SizedBox(height: 18),
          ],

          if (showDescription) ...[
            IntakeFieldLabel(
              reqDescription
                  ? 'Patient description of the incident *'
                  : 'Patient description of the incident',
            ),
            TextFormField(
              controller: descriptionController,
              enabled: !isSubmitting,
              minLines: 3,
              maxLines: 5,
              maxLength: 2000,
              validator: (v) =>
                  (reqDescription && (v == null || v.trim().isEmpty))
                  ? 'Please describe the incident.'
                  : null,
              decoration: const InputDecoration(
                hintText: 'Describe what happened and any visible signs.',
              ),
            ),
            const SizedBox(height: 18),
          ],

          // Referral section
          const IntakeSectionHeader(
            icon: Icons.local_hospital_outlined,
            title: 'Facility referral & pre-arrival vitals',
          ),
          const SizedBox(height: 12),

          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: const Color(0xFFE5E7EB)),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: const [
                      Text(
                        'Referred from another facility?',
                        style: TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                          color: AppColors.textPrimary,
                        ),
                      ),
                      SizedBox(height: 2),
                      Text(
                        'Barangay Health Station (BHS)',
                        style: TextStyle(
                          fontSize: 12,
                          color: AppColors.gray600,
                        ),
                      ),
                    ],
                  ),
                ),
                Switch(
                  value: isReferred,
                  activeColor: AppColors.primary,
                  onChanged: isSubmitting ? null : onReferredChanged,
                ),
              ],
            ),
          ),

          if (isReferred) ...[
            const SizedBox(height: 14),
            // 3-tier Referral Location
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: const Color(0xFFF9FAFB),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: const Color(0xFFE5E7EB)),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text(
                    'Referred by Location',
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      color: AppColors.textPrimary,
                    ),
                  ),
                  const SizedBox(height: 10),

                  // 1. City / Municipality
                  const IntakeFieldLabel('1. City / Municipality *'),
                  DropdownButtonFormField<String>(
                    isExpanded: true,
                    initialValue: referralMunicipalityCode,
                    hint: const Text('— Select Municipality —'),
                    items: referralMunicipalities
                        .map(
                          (m) => DropdownMenuItem(
                            value: m['code'],
                            child: Text(m['name']!),
                          ),
                        )
                        .toList(),
                    onChanged: isSubmitting
                        ? null
                        : onReferralMunicipalityChanged,
                  ),
                  const SizedBox(height: 12),

                  // 2. Barangay
                  const IntakeFieldLabel('2. Barangay'),
                  DropdownButtonFormField<String>(
                    isExpanded: true,
                    initialValue: referralBarangayName,
                    hint: Text(
                      referralMunicipalityCode == null
                          ? '— Select Municipality First —'
                          : (referralMunicipalityCode == 'other'
                                ? 'Outside Misamis Oriental'
                                : '— Select Barangay —'),
                    ),
                    items:
                        (referralMunicipalityCode != null &&
                            referralBarangaysMap.containsKey(
                              referralMunicipalityCode,
                            ))
                        ? referralBarangaysMap[referralMunicipalityCode]!
                              .map(
                                (b) =>
                                    DropdownMenuItem(value: b, child: Text(b)),
                              )
                              .toList()
                        : const [],
                    onChanged:
                        (isSubmitting ||
                            referralMunicipalityCode == null ||
                            referralMunicipalityCode == 'other')
                        ? null
                        : onReferralBarangayChanged,
                  ),
                  const SizedBox(height: 12),

                  // 3. Health Center / Facility Name
                  const IntakeFieldLabel('3. Health Center / Facility Name *'),
                  TextFormField(
                    controller: referralFacilityController,
                    validator: (value) => value == null || value.trim().isEmpty
                        ? 'Please enter or select the referring health facility.'
                        : null,
                    enabled: !isSubmitting,
                    textCapitalization: TextCapitalization.words,
                    decoration: const InputDecoration(
                      hintText: 'e.g. Poblacion Barangay Health Station',
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 14),

            // Referral Slip Photo
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: const Color(0xFFF9FAFB),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: const Color(0xFFE5E7EB)),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text(
                    'Referral Slip Photo (Optional)',
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      color: AppColors.textPrimary,
                    ),
                  ),
                  const SizedBox(height: 4),
                  const Text(
                    'Attach the paper referral form received from the health station. JPG or PNG, maximum 2 MB. The photo is uploaded when you submit your booking.',
                    style: TextStyle(fontSize: 11.5, color: AppColors.gray600),
                  ),
                  const SizedBox(height: 10),

                  if (referralPhotoName != null) ...[
                    if (referralPhotoData != null)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 10),
                        child: Image.memory(
                          Uri.parse(referralPhotoData!).data!.contentAsBytes(),
                          height: 160,
                          fit: BoxFit.contain,
                          cacheWidth: 800,
                          errorBuilder: (_, _, _) =>
                              const Text('Photo preview unavailable'),
                        ),
                      ),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 8,
                      ),
                      decoration: BoxDecoration(
                        color: const Color(0xFFECFDF5),
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: const Color(0xFFA7F3D0)),
                      ),
                      child: Row(
                        children: [
                          const Icon(
                            Icons.check_circle_rounded,
                            color: Color(0xFF059669),
                            size: 20,
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              referralPhotoName!,
                              style: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w600,
                                color: Color(0xFF065F46),
                              ),
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                          IconButton(
                            icon: const Icon(
                              Icons.close_rounded,
                              size: 18,
                              color: Color(0xFF991B1B),
                            ),
                            onPressed: isSubmitting ? null : onRemovePhoto,
                            tooltip: 'Remove photo',
                            visualDensity: VisualDensity.compact,
                          ),
                        ],
                      ),
                    ),
                  ] else ...[
                    OutlinedButton.icon(
                      icon: const Icon(Icons.camera_alt_outlined, size: 18),
                      label: Text(
                        pickingPhoto
                            ? 'Opening photo...'
                            : 'Attach referral paper form photo',
                      ),
                      onPressed: isSubmitting || pickingPhoto
                          ? null
                          : onAttachPhoto,
                      style: OutlinedButton.styleFrom(
                        foregroundColor: AppColors.primary,
                        side: const BorderSide(color: AppColors.primary),
                        padding: const EdgeInsets.symmetric(vertical: 12),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(8),
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 14),

            // Pre-arrival Vitals from Referral Form
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: const Color(0xFFF9FAFB),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: const Color(0xFFE5E7EB)),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      const Icon(
                        Icons.monitor_heart_outlined,
                        color: AppColors.primary,
                        size: 18,
                      ),
                      const SizedBox(width: 6),
                      const Expanded(
                        child: Text(
                          'Pre-Arrival Vitals from Referral Form',
                          style: TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w700,
                            color: AppColors.textPrimary,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  const Text(
                    'Optional — copy these values if available on the referral form. The clinic will record or re-check them onsite.',
                    style: TextStyle(
                      fontSize: 11.5,
                      color: AppColors.gray600,
                      fontStyle: FontStyle.italic,
                    ),
                  ),
                  const SizedBox(height: 12),

                  // Blood Pressure (mmHg)
                  Wrap(
                    alignment: WrapAlignment.spaceBetween,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: 8,
                    runSpacing: 4,
                    children: [
                      const IntakeFieldLabel('Blood Pressure (mmHg)'),
                      ListenableBuilder(
                        listenable: Listenable.merge([
                          referralSystolicController,
                          referralDiastolicController,
                        ]),
                        builder: (context, _) => BpStatusBadge(
                          systolicText: referralSystolicController.text,
                          diastolicText: referralDiastolicController.text,
                        ),
                      ),
                    ],
                  ),
                  Row(
                    children: [
                      Expanded(
                        child: TextFormField(
                          controller: referralSystolicController,
                          validator: (v) => validateReferralSystolic(
                            v,
                            referralDiastolicController.text,
                          ),
                          enabled: !isSubmitting,
                          keyboardType: TextInputType.number,
                          inputFormatters: [
                            FilteringTextInputFormatter.digitsOnly,
                            LengthLimitingTextInputFormatter(3),
                          ],
                          textAlign: TextAlign.center,
                          decoration: const InputDecoration(
                            hintText: '120',
                            labelText: 'Systolic',
                          ),
                        ),
                      ),
                      const Padding(
                        padding: EdgeInsets.symmetric(horizontal: 8),
                        child: Text(
                          '/',
                          style: TextStyle(
                            fontSize: 20,
                            fontWeight: FontWeight.bold,
                            color: Color(0xFF9CA3AF),
                          ),
                        ),
                      ),
                      Expanded(
                        child: TextFormField(
                          controller: referralDiastolicController,
                          validator: (v) => validateReferralDiastolic(
                            v,
                            referralSystolicController.text,
                          ),
                          enabled: !isSubmitting,
                          keyboardType: TextInputType.number,
                          inputFormatters: [
                            FilteringTextInputFormatter.digitsOnly,
                            LengthLimitingTextInputFormatter(3),
                          ],
                          textAlign: TextAlign.center,
                          decoration: const InputDecoration(
                            hintText: '80',
                            labelText: 'Diastolic',
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),

                  // Temperature (°C)
                  Wrap(
                    alignment: WrapAlignment.spaceBetween,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: 8,
                    runSpacing: 4,
                    children: [
                      const IntakeFieldLabel('Temperature (°C)'),
                      ListenableBuilder(
                        listenable: referralTemperatureController,
                        builder: (context, _) => TempStatusBadge(
                          temperatureText: referralTemperatureController.text,
                        ),
                      ),
                    ],
                  ),
                  TextFormField(
                    controller: referralTemperatureController,
                    validator: validateReferralTemperature,
                    enabled: !isSubmitting,
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    inputFormatters: [
                      DecimalNumberInputFormatter(
                        maxIntegerDigits: 2,
                        maxDecimalDigits: 1,
                      ),
                    ],
                    decoration: const InputDecoration(hintText: 'e.g. 36.5'),
                  ),
                  const SizedBox(height: 12),

                  // Height & Weight side by side
                  Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const IntakeFieldLabel('Height (cm)'),
                            TextFormField(
                              controller: referralHeightController,
                              validator: validateReferralHeight,
                              enabled: !isSubmitting,
                              keyboardType: const TextInputType.numberWithOptions(
                                decimal: true,
                              ),
                              inputFormatters: [
                                DecimalNumberInputFormatter(
                                  maxIntegerDigits: 3,
                                  maxDecimalDigits: 1,
                                ),
                              ],
                              decoration: const InputDecoration(
                                hintText: 'e.g. 150',
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const IntakeFieldLabel('Weight (kg)'),
                            TextFormField(
                              controller: referralWeightController,
                              validator: validateReferralWeight,
                              enabled: !isSubmitting,
                              keyboardType: const TextInputType.numberWithOptions(
                                decimal: true,
                              ),
                              inputFormatters: [
                                DecimalNumberInputFormatter(
                                  maxIntegerDigits: 3,
                                  maxDecimalDigits: 1,
                                ),
                              ],
                              decoration: const InputDecoration(
                                hintText: 'e.g. 50',
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),

                  // Attending Provider Name
                  const IntakeFieldLabel('Name of Attending Provider (Optional)'),
                  TextFormField(
                    controller: referralProviderController,
                    validator: (_) => null,
                    enabled: !isSubmitting,
                    textCapitalization: TextCapitalization.words,
                    decoration: const InputDecoration(
                      hintText: 'e.g. Triage Doctor from referral paper form',
                    ),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}
