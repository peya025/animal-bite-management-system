import { useRef, useEffect, useLayoutEffect, useState } from 'react';
import FormModal from '../../../components/forms/FormModal';
import { resolvePrintLogoUrls } from '../../../components/print/printHeaderHelper';
import { waitForPrintImages } from '../../../components/print/printReady';
import type { GeneralTreatmentFormProps } from '../types/consultation.types';
import { useGeneralTreatmentForm } from '../hooks/useGeneralTreatmentForm';
import { ConsultationDialog } from '../styles/ConsultationDialog.styles';
import { FormField } from './FormField';
import {
  ConsultationErrors,
  advanceOnEnter,
  focusFirstError,
} from '../accessibility/consultationAccessibility';
import DraftStatusBadge from '../../../shared/components/DraftStatusBadge';
import {
  ANIMAL_SPECIES_OPTIONS,
  BODY_PART_GROUP_OPTIONS,
  EXPOSURE_MODE_OPTIONS,
} from '../../../shared/constants/biteIntakeContract';

import ConsultationBanners from './sections/ConsultationBanners';
import VitalsConsultationSection from './sections/VitalsConsultationSection';
import ConsultationTypesSection from './sections/ConsultationTypesSection';
import ClinicalNotesSection from './sections/ClinicalNotesSection';
import TransferReferralSection from './sections/TransferReferralSection';
import PrescribedVaccineSection from './sections/PrescribedVaccineSection';
import ProphylaxisOrderSection from './sections/ProphylaxisOrderSection';
import ReExposureAssessmentSection from './sections/ReExposureAssessmentSection';
import ProviderFindingsSection from './sections/ProviderFindingsSection';
import ClinicalAddendumSection from './sections/ClinicalAddendumSection';
import ExposureAssessmentSection from './sections/ExposureAssessmentSection';
import PlaceOfExposureSection from './sections/PlaceOfExposureSection';
import AnimalAssessmentSection from './sections/AnimalAssessmentSection';
import DohTransferSlipModal from '../../vaccinations/components/DohTransferSlipModal';

export default function GeneralTreatmentForm(props: GeneralTreatmentFormProps) {
  const { entry, onClose, readOnly = false, inline = false } = props;

  const formRef = useRef<HTMLFormElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const summaryRef = useRef<HTMLParagraphElement>(null);
  const focusErrorsRef = useRef(false);
  const [printingForm2, setPrintingForm2] = useState(false);

  const {
    formData,
    setFormData,
    saving,
    error,
    vaccineNames,
    vaccineStockMap,
    prophylaxisStock,
    tetanusBrands,
    atsBrands,
    rigBrands,
    hasExistingRecord,
    isEditing,
    setIsEditing,
    existingRecord,
    hasAdministeredVaccine,
    isReturningNewBite,
    requiresReExposureDecision,
    addendumNote,
    setAddendumNote,
    savingAddendum,
    addendumSuccess,
    treatmentPlan,
    setTreatmentPlan,
    patientReportedIntake,
    previousConsultations,
    isPendingTreatmentReassessment,
    pendingTreatmentSummary,
    checkedDiagnoses,
    fieldErrors,
    isCategory1,
    isFormDisabled,
    shouldHideConsultationType,
    handleFieldChange,
    handleIcdCodeChange,
    handleCheckboxChange,
    handleFieldBlur,
    toggleDiagnosis,
    handleClearDiagnoses,
    handlePrescribedVaccineChange,
    handleProphylaxisChange,
    handleReassessmentDecisionChange,
    handleSaveAddendum,
    handleSubmit,
    handleCancelEdit,
    draftStatus,
    draftSavedAt,
    // Referral state and handlers
    transferSlipOpen,
    setTransferSlipOpen,
    isReferralCompleted,
    handleToggleReferral,
    handleSelectFacility,
    handleSelectReason,
    handleOpenPrintSlip,
    handleSaveReferral,
    handleCompleteReferral,
    expLoc,
    purok,
    setPurok,
    handleClearPlaceOfExposureError,
    isFieldVisible,
    isFieldRequired,
    isSectionEnabled,
    showAnimalStatus,
    isAnimalStatusRequired,
    showAnimalAvailable,
    isAnimalAvailableRequired,
    showAnimalCondition,
    isAnimalConditionRequired,
  } = useGeneralTreatmentForm(props);

  const [selectedPrevReferral, setSelectedPrevReferral] = useState<any | null>(null);

  const selectedIncident = entry?.incident || entry?.bite_incident || entry?.biteIncident;

  useLayoutEffect(() => {
    if (formRef.current && focusErrorsRef.current && Object.keys(fieldErrors).length) {
      focusErrorsRef.current = false;
      const fieldOrder = shouldHideConsultationType
        ? ['animal_type', 'animal_type_other', 'animal_status', 'animal_available', 'animal_condition', 'exposure_category', 'chief_complaints', 'transferred_to_facility', 'reassessment_decision', 'reassessment_notes', 'treatment_plan', 'place_of_exposure', 'prescribed_vaccine_type', 'tetanus_category', 'tetanus_passive', 'tetanus_notes', 'tetanus_vaccine', 'rig_weight_kg', 'tetanus_last_dose']
        : ['consultation_types', 'animal_type', 'animal_type_other', 'animal_status', 'animal_available', 'animal_condition', 'exposure_category', 'chief_complaints', 'transferred_to_facility', 'reassessment_decision', 'reassessment_notes', 'treatment_plan', 'place_of_exposure', 'prescribed_vaccine_type', 'tetanus_category', 'tetanus_passive', 'tetanus_notes', 'tetanus_vaccine', 'rig_weight_kg', 'tetanus_last_dose'];
      const firstKey = fieldOrder.find((key) => fieldErrors[key]);
      focusFirstError(formRef.current, firstKey, summaryRef.current);
    }
  }, [fieldErrors, shouldHideConsultationType]);

  if (!entry) return null;

  const handleFormSubmit = () => {
    focusErrorsRef.current = true;
    handleSubmit();
  };

  const handleDialogKeys = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      if (!saving) onClose();
    }
    if (event.key !== 'Tab') return;
    const items = Array.from(
      dialogRef.current?.querySelectorAll<HTMLElement>('button, input, select, textarea, [tabindex="0"]') || []
    ).filter(
      (el) => !el.matches(':disabled') && el.tabIndex >= 0 && el.getClientRects().length > 0
    );
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  };

  const autoFilledIntakeKeyRef = useRef<string | null>(null);

  // Automatically pre-fill Chief Complaints & Place of Exposure from Mobile Intake
  // when starting a new consultation (never overwrites saved records or doctor-typed text).
  useEffect(() => {
    if (!patientReportedIntake || hasExistingRecord || isFormDisabled) return;

    const intake = patientReportedIntake as any;
    const intakeKey = String(
      intake.intake_id ??
      intake.id ??
      `${intake.bite_id ?? ''}-${intake.date_of_exposure ?? intake.bite_date ?? ''}-${intake.reported_mode_of_exposure ?? intake.exposure_type ?? ''}`,
    );
    if (autoFilledIntakeKeyRef.current === intakeKey) return;

    const speciesKey = intake.animal_species || intake.animal_type || '';
    const speciesLabel =
      ANIMAL_SPECIES_OPTIONS.find((o) => o.value === speciesKey)?.label ||
      (speciesKey ? String(speciesKey).replaceAll('_', ' ') : '');
    const ownership = intake.animal_ownership || intake.animal_status || '';
    const animalPart = [speciesLabel, ownership ? `(${String(ownership).replaceAll('_', ' ')})` : '']
      .filter(Boolean)
      .join(' ');

    const modeRaw = intake.reported_mode_of_exposure || intake.exposure_type || '';
    const modeLabel = (Array.isArray(modeRaw) ? modeRaw : String(modeRaw).split(','))
      .map((item) => String(item).trim())
      .filter(Boolean)
      .map((k) => EXPOSURE_MODE_OPTIONS.find((o) => o.value === k)?.label || k.replaceAll('_', ' '))
      .join(', ');

    const bodyRaw = intake.body_part_group || intake.body_part_exposed || '';
    const bodyLabel = (Array.isArray(bodyRaw) ? bodyRaw : String(bodyRaw).split(','))
      .map((item) => String(item).trim())
      .filter(Boolean)
      .map((k) => BODY_PART_GROUP_OPTIONS.find((o) => o.value === k)?.label || k.replaceAll('_', ' '))
      .join(', ');
    const bodyDetail = intake.body_part_detail || intake.wound_location || '';
    const sitePart = [bodyLabel, bodyDetail].filter(Boolean).join(' - ');

    const narrative = (intake.incident_narrative || intake.patient_description || '').trim();
    const summaryLine = [
      animalPart,
      modeLabel,
      sitePart ? `on ${sitePart}` : '',
    ]
      .filter(Boolean)
      .join(' — ');

    const nextComplaint = [summaryLine, narrative].filter(Boolean).join('. ');
    const intakePlace = (intake.place_of_exposure || intake.bite_place || '').trim();

    if (!nextComplaint && !intakePlace) return;
    autoFilledIntakeKeyRef.current = intakeKey;

    setFormData((prev) => {
      const hasComplaint = Boolean((prev.chief_complaints || '').trim());
      const hasPlace = Boolean((prev.place_of_exposure || '').trim());
      if (hasComplaint && hasPlace) return prev;
      return {
        ...prev,
        chief_complaints: hasComplaint ? prev.chief_complaints : nextComplaint,
        place_of_exposure: hasPlace ? prev.place_of_exposure : intakePlace,
      };
    });
  }, [patientReportedIntake, hasExistingRecord, isFormDisabled, setFormData]);

  const formBody = (
    <ConsultationErrors.Provider value={fieldErrors}>
      <form
        ref={formRef}
        className="registration-form"
        noValidate
        aria-label="Doctor consultation and treatment assessment"
        aria-busy={saving}
        onSubmit={(event) => event.preventDefault()}
        onKeyDown={(event) => advanceOnEnter(event, handleFormSubmit)}
      >
        {error && (
          <p ref={summaryRef} tabIndex={-1} role="alert" className="registration-error">
            {error}
          </p>
        )}

        {/* Status & Clinical Lock Banners */}
        <ConsultationBanners
          isReturningNewBite={isReturningNewBite}
          hasAdministeredVaccine={hasAdministeredVaccine}
          hasExistingRecord={hasExistingRecord}
          isEditing={isEditing}
          readOnly={readOnly}
          onStartEdit={() => setIsEditing(true)}
          onCancelEdit={handleCancelEdit}
        />

        {/* PREVIOUS CONSULTATION HISTORY (Read-Only for Returning Patients) */}
        {previousConsultations.length > 0 && (
          <div
            className="fm-section"
            style={{
              backgroundColor: 'var(--bg-secondary, #f8fafc)',
              border: '1px solid #cbd5e1',
              borderLeft: '4px solid #d97706',
              borderRadius: 10,
              padding: '14px 16px',
              marginBottom: 18,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
              <div style={{ fontWeight: 700, fontSize: 13.5, color: '#92400e', display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>📋 Previous Consultation Record (Read-Only)</span>
                {isPendingTreatmentReassessment && (
                  <span style={{
                    fontSize: 11,
                    fontWeight: 700,
                    backgroundColor: '#fef3c7',
                    color: '#b45309',
                    border: '1px solid #fde68a',
                    padding: '2px 8px',
                    borderRadius: 999,
                  }}>
                    Returned for Reassessment — Pending Administration
                  </span>
                )}
              </div>
              <span style={{ fontSize: 11.5, color: '#64748b' }}>
                Preserved Medical History ({previousConsultations.length} consultation{previousConsultations.length > 1 ? 's' : ''})
              </span>
            </div>

            {previousConsultations.map((prev: any, idx: number) => {
              const outcomeStr = String(prev.outcome || '').toLowerCase();
              const medStr = String(prev.medication_treatment || '').toLowerCase();
              const rawReferredTo = String(prev.referred_to || '').trim();
              const isExternalReferredTo = Boolean(
                rawReferredTo &&
                  !rawReferredTo.toLowerCase().includes('tagoloan rural health unit')
              );
              const isPrevReferred = Boolean(
                isExternalReferredTo ||
                  outcomeStr.includes('transferred') ||
                  outcomeStr.includes('referred') ||
                  medStr.includes('transferred/referred')
              );

              const referredFacility =
                (isExternalReferredTo ? rawReferredTo : '') ||
                (medStr.includes('transferred/referred to ')
                  ? String(prev.medication_treatment).replace(/^transferred\/referred to\s*/i, '').trim()
                  : '');
              const referralReason = String(prev.reason_for_referral || '').trim();

              // Cleanly deduplicate remarks so repeated "Transferred/Referred to ..." strings don't stack
              const rawRemark = String(
                prev.reassessment_notes || prev.prophylaxis_orders?.notes || prev.actions_taken || ''
              ).trim();
              const cleanedRemark = (() => {
                if (!rawRemark) return '';
                if (!isPrevReferred) return rawRemark;
                const lowerRemark = rawRemark.toLowerCase();
                const lowerFac = referredFacility.toLowerCase();
                const lowerReason = referralReason.toLowerCase();
                // If the remark is just a repetition of the referral facility/reason, omit it
                if (
                  (lowerFac && lowerRemark.includes(lowerFac) && (lowerRemark.startsWith('transferred/referred') || lowerRemark.startsWith('referred to'))) ||
                  (lowerReason && lowerRemark === lowerReason)
                ) {
                  return '';
                }
                return rawRemark;
              })();

              return (
              <div
                key={prev.treatment_id || idx}
                style={{
                  backgroundColor: 'var(--bg-primary, #ffffff)',
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  padding: '12px 14px',
                  marginBottom: idx < previousConsultations.length - 1 ? 10 : 0,
                  fontSize: 12.5,
                }}
              >
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px 14px', marginBottom: 8 }}>
                  <div>
                    <span style={{ color: '#64748b', fontSize: 11 }}>Previous Consultation Date:</span>
                    <div style={{ fontWeight: 600 }}>{prev.consultation_date || '—'} {prev.consultation_time ? `(${prev.consultation_time})` : ''}</div>
                  </div>
                  <div>
                    <span style={{ color: '#64748b', fontSize: 11 }}>Original Exposure Category:</span>
                    <div style={{ fontWeight: 700, color: '#0f172a' }}>Category {prev.exposure_category || '—'}</div>
                  </div>
                  <div>
                    <span style={{ color: '#64748b', fontSize: 11 }}>Previous Vital Signs:</span>
                    <div style={{ fontWeight: 500 }}>
                      BP: {prev.blood_pressure || '—'} • Temp: {prev.temperature ? `${prev.temperature}°C` : '—'} • Wt: {prev.weight ? `${prev.weight}kg` : '—'} • Ht: {prev.height ? `${prev.height}cm` : '—'}
                    </div>
                  </div>
                  <div>
                    <span style={{ color: '#64748b', fontSize: 11 }}>Attending Physician / Provider:</span>
                    <div style={{ fontWeight: 500 }}>{prev.provider_name || prev.attending_provider || '—'}</div>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '8px 14px', borderTop: '1px dashed #e2e8f0', paddingTop: 8 }}>
                  <div>
                    <span style={{ color: '#64748b', fontSize: 11 }}>Previous Diagnosis &amp; Assessment:</span>
                    <div style={{ fontWeight: 500 }}>{prev.diagnosis || prev.chief_complaints || '—'}</div>
                  </div>
                  <div>
                    <span style={{ color: '#64748b', fontSize: 11 }}>Previous Treatment / Outcome:</span>
                    <div style={{ fontWeight: 600, color: '#1e293b' }}>
                      {[
                        prev.prescribed_vaccine_type ? `PEP: ${prev.prescribed_vaccine_type}` : (prev.exposure_category === 'I' ? 'PEP: Not Indicated' : null),
                        prev.prescribed_tt ? `TT: ${prev.prescribed_tt}` : null,
                        prev.prescribed_ats ? `ATS: ${prev.prescribed_ats}` : null,
                        prev.prescribed_rig ? `ERIG: ${prev.prescribed_rig}` : null,
                      ].filter(Boolean).join(' • ') || prev.medication_treatment || 'No injection prescribed'}
                    </div>
                  </div>
                  <div>
                    <span style={{ color: '#64748b', fontSize: 11 }}>Administration Status:</span>
                    <div
                      style={{
                        fontWeight: 600,
                        color: hasAdministeredVaccine
                          ? '#15803d'
                          : isPrevReferred
                            ? '#1d4ed8'
                            : '#b45309',
                      }}
                    >
                      {hasAdministeredVaccine
                        ? 'Administered'
                        : isPrevReferred
                          ? 'Transferred / Referred Out (Form 3 Skipped)'
                          : (pendingTreatmentSummary?.not_administered_reasons && Object.keys(pendingTreatmentSummary.not_administered_reasons).length > 0
                              ? `Not Administered (${Object.values(pendingTreatmentSummary.not_administered_reasons).join('; ')})`
                              : 'Pending / Not Administered (No doses given on previous visit)')}
                    </div>
                  </div>

                  {(isPrevReferred || cleanedRemark) && (
                    <div style={{ gridColumn: '1 / -1', borderTop: '1px dashed #e2e8f0', paddingTop: 8, marginTop: 2 }}>
                      {isPrevReferred && (
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'flex-start',
                            justifyContent: 'space-between',
                            gap: 12,
                            flexWrap: 'wrap',
                            backgroundColor: '#eff6ff',
                            border: '1px solid #bfdbfe',
                            borderRadius: 6,
                            padding: '8px 12px',
                            marginBottom: cleanedRemark ? 8 : 0,
                          }}
                        >
                          <div style={{ flex: 1, minWidth: 200 }}>
                            <div style={{ fontSize: 11, fontWeight: 700, color: '#1e40af', textTransform: 'uppercase', letterSpacing: '0.3px' }}>
                              Referral / Transfer Details
                            </div>
                            <div style={{ fontWeight: 700, color: '#1e3a8a', marginTop: 2 }}>
                              {referredFacility || 'External Hospital / ABTC'}
                            </div>
                            {referralReason && (
                              <div style={{ fontSize: 12, color: '#1d4ed8', marginTop: 2, lineHeight: 1.45 }}>
                                <strong>Reason:</strong> {referralReason}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedPrevReferral(prev)}
                            style={{
                              padding: '6px 12px',
                              borderRadius: 6,
                              border: '1px solid #2563eb',
                              backgroundColor: '#ffffff',
                              color: '#1d4ed8',
                              fontSize: 12,
                              fontWeight: 600,
                              cursor: 'pointer',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            View / Print Referral Slip
                          </button>
                        </div>
                      )}

                      {cleanedRemark && (
                        <div>
                          <span style={{ color: '#64748b', fontSize: 11 }}>Previous Doctor Remarks:</span>
                          <div style={{ fontWeight: 500, color: '#0f172a', marginTop: 2, lineHeight: 1.45 }}>
                            {cleanedRemark}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
              );
            })}
          </div>
        )}

        {/* Compact Read-Only Context Bars (Registration + Vitals & Mobile Intake) */}
        {isSectionEnabled('triage_section_enabled') && (
        <VitalsConsultationSection
          formData={formData}
          isFormDisabled={isFormDisabled}
          onFieldChange={handleFieldChange}
          onSetReferredBy={(val) => setFormData((prev) => ({ ...prev, referred_by: val }))}
        />
        )}

        <ExposureAssessmentSection
          patientReportedIntake={patientReportedIntake}
        />

        {/* Optional Type of Consultation (Hidden in Doctor/Triage role view) */}
        {!shouldHideConsultationType && (
          <ConsultationTypesSection
            consultationTypes={formData.consultation_types}
            isFormDisabled={isFormDisabled}
            error={fieldErrors.consultation_types}
            onChange={handleCheckboxChange}
          />
        )}

        {/* Animal Assessment (Species, ICD-10, Ownership, Observation & Condition — right before Exposure Category; read-only in Form 3) */}
        <AnimalAssessmentSection
          animalType={formData.animal_type}
          animalTypeOther={formData.animal_type_other}
          animalStatus={formData.animal_status}
          animalAvailable={formData.animal_available}
          animalCondition={formData.animal_condition}
          icdCode={formData.icd_code}
          disabled={isFormDisabled}
          showStatus={showAnimalStatus}
          statusRequired={isAnimalStatusRequired}
          showAvailable={showAnimalAvailable}
          availableRequired={isAnimalAvailableRequired}
          showCondition={showAnimalCondition}
          conditionRequired={isAnimalConditionRequired}
          fieldErrors={fieldErrors}
          onFieldChange={handleFieldChange}
          onIcdCodeChange={handleIcdCodeChange}
        />

        {/* Doctor's Editable Clinical Assessment (Immediately visible at top!) */}
        <ClinicalNotesSection
          formData={formData}
          isFormDisabled={isFormDisabled}
          checkedDiagnoses={checkedDiagnoses}
          fieldErrors={fieldErrors}
          sectionNumber={shouldHideConsultationType ? 'I' : 'II'}
          onFieldChange={handleFieldChange}
          onFieldBlur={handleFieldBlur}
          onToggleDiagnosis={toggleDiagnosis}
          onClearDiagnoses={handleClearDiagnoses}
        />

        {/* SECTION 7: Doctor treatment decision follows the diagnosis */}
        <ReExposureAssessmentSection
          entry={entry}
          requiresReExposureDecision={requiresReExposureDecision}
          isFormDisabled={isFormDisabled}
          treatmentPlan={treatmentPlan}
          error={fieldErrors.treatment_plan}
          onUpdateTreatmentPlan={setTreatmentPlan}
        />

        {/* RETURNING PATIENT PENDING TREATMENT REASSESSMENT DECISION */}
        {(isPendingTreatmentReassessment || Boolean(formData.reassessment_decision)) && (
          <div
            className="fm-section"
            style={{
              backgroundColor: 'var(--bg-secondary, #fffbeb)',
              border: '1px solid #f59e0b',
              borderRadius: 10,
              padding: '14px 16px',
              marginBottom: 16,
            }}
          >
            <FormField
              id="field-reassessment_decision"
              label="Returning Patient Reassessment Decision (Pending Unadministered Treatment)"
              required={isPendingTreatmentReassessment}
              error={!!fieldErrors.reassessment_decision}
              errorText={fieldErrors.reassessment_decision}
            >
              <div
                role="radiogroup"
                aria-label="Returning Patient Reassessment Decision"
                style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, marginTop: 6 }}
              >
                {[
                  {
                    value: 'continue' as const,
                    title: 'Continue Previous Prescription',
                    desc: 'Confirm the previous prescription for nurse administration today.',
                  },
                  {
                    value: 'modify' as const,
                    title: 'Modify Prescription',
                    desc: 'Adjust rabies PEP or tetanus orders below based on re-evaluation.',
                  },
                  {
                    value: 'discontinue' as const,
                    title: 'Discontinue / No Injection Required',
                    desc: 'Cancel pending orders and close without injection (e.g. animal remained healthy, exposure reclassified, or no injection needed).',
                  },
                ].map((opt) => {
                  const isSelected =
                    formData.reassessment_decision === opt.value ||
                    (opt.value === 'discontinue' && formData.reassessment_decision === 'no_injection_required');
                  return (
                  <label
                    key={opt.value}
                    style={{
                      border: isSelected ? '2px solid #d97706' : '1px solid #cbd5e1',
                      borderRadius: 8,
                      padding: 10,
                      backgroundColor: isSelected ? '#fef3c7' : '#ffffff',
                      cursor: isFormDisabled ? 'not-allowed' : 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <input
                        type="radio"
                        name="reassessment_decision"
                        value={opt.value}
                        checked={isSelected}
                        onChange={() => handleReassessmentDecisionChange(opt.value)}
                        disabled={isFormDisabled}
                        style={{ accentColor: '#d97706' }}
                      />
                      <span style={{ fontWeight: 700, fontSize: 13, color: '#92400e' }}>{opt.title}</span>
                    </div>
                    <span style={{ fontSize: 11.5, color: '#64748b', paddingLeft: 22 }}>{opt.desc}</span>
                  </label>
                  );
                })}
              </div>
            </FormField>

            {['modify', 'discontinue', 'no_injection_required'].includes(formData.reassessment_decision || '') && (
              <div style={{ marginTop: 12 }}>
                <FormField
                  id="field-reassessment_notes"
                  label="Clinical Justification for Decision *"
                  required
                  error={!!fieldErrors.reassessment_notes}
                  errorText={fieldErrors.reassessment_notes}
                >
                  <textarea
                    className="fm-textarea"
                    rows={2}
                    value={formData.reassessment_notes || ''}
                    onChange={handleFieldChange('reassessment_notes')}
                    onBlur={handleFieldBlur('reassessment_notes')}
                    disabled={isFormDisabled}
                    placeholder="Document clinical reason (e.g. Biting dog confirmed rabies-free on Day 14; wound healed with no signs of infection; patient completed PEP elsewhere; etc.)"
                  />
                </FormField>
              </div>
            )}
          </div>
        )}

        {/* Place of Exposure Section */}
        {isFieldVisible('bite_site') && (
        <PlaceOfExposureSection
          expLoc={expLoc}
          purok={purok}
          setPurok={setPurok}
          fullAddress={formData.place_of_exposure}
          error={fieldErrors.place_of_exposure}
          onClearError={handleClearPlaceOfExposureError}
          disabled={isFormDisabled}
          required={isFieldRequired('bite_site')}
        />
        )}

        {/* Transfer Out / Referral Slip (placed before prescription orders; hides treatment orders when checked) */}
        <TransferReferralSection
          formData={formData}
          isFormDisabled={isFormDisabled}
          saving={saving}
          fieldErrors={fieldErrors}
          isReferralCompleted={isReferralCompleted}
          onFieldChange={handleFieldChange}
          onToggleReferral={handleToggleReferral}
          onSelectFacility={handleSelectFacility}
          onSelectReason={handleSelectReason}
          onPrintSlip={handleOpenPrintSlip}
          onSaveAndPrint={() => handleSaveReferral(true)}
          onCompleteReferral={handleCompleteReferral}
        />

        {/* Prophylaxis Order (Tetanus & RIG) — hidden when patient is being referred out */}
        {!formData.is_referral && !isReferralCompleted && isSectionEnabled('treatment_section_enabled') && (
        <ProphylaxisOrderSection
          value={formData.prophylaxis_orders}
          recordedWeight={formData.weight}
          stock={prophylaxisStock}
          tetanusBrands={tetanusBrands}
          atsBrands={atsBrands}
          rigBrands={rigBrands}
          disabled={isFormDisabled || formData.reassessment_decision === 'discontinue' || formData.reassessment_decision === 'no_injection_required'}
          errors={fieldErrors}
          onChange={handleProphylaxisChange}
        />
        )}

        {/* Prescribed PEP Vaccine — hidden when patient is being referred out */}
        {!formData.is_referral && !isReferralCompleted && isSectionEnabled('treatment_section_enabled') && isFieldVisible('treatment_given') && (
        <PrescribedVaccineSection
          prescribedVaccineType={formData.prescribed_vaccine_type}
          medicationTreatment={formData.medication_treatment}
          isFormDisabled={isFormDisabled || formData.reassessment_decision === 'discontinue' || formData.reassessment_decision === 'no_injection_required'}
          vaccineNames={vaccineNames}
          vaccineStockMap={vaccineStockMap}
          isCategory1={isCategory1}
          isRequired={
            ((formData.exposure_category === 'II' || formData.exposure_category === 'III') &&
              formData.reassessment_decision !== 'discontinue' &&
              formData.reassessment_decision !== 'no_injection_required') ||
            isFieldRequired('treatment_given')
          }
          error={fieldErrors.prescribed_vaccine_type}
          onChange={handlePrescribedVaccineChange}
        />
        )}

        {/* Optional: Provider & Laboratory Findings (collapsible) */}
        <ProviderFindingsSection
          formData={formData}
          isFormDisabled={isFormDisabled}
          onFieldChange={handleFieldChange}
        />

        {/* SECTION 10: Clinical Addendum & Progress Notes */}
        <ClinicalAddendumSection
          hasExistingRecord={hasExistingRecord}
          hasAdministeredVaccine={hasAdministeredVaccine}
          readOnly={readOnly}
          existingRecord={existingRecord}
          addendumNote={addendumNote}
          savingAddendum={savingAddendum}
          addendumSuccess={addendumSuccess}
          onAddendumNoteChange={setAddendumNote}
          onSaveAddendum={handleSaveAddendum}
        />

        {/* Form action buttons for inline mode */}
        {inline && (
          <div className="fm-footer" style={{ marginTop: 24, paddingTop: 16, borderTop: '1px solid var(--border-color, #e5e7eb)', display: 'flex', alignItems: 'center', gap: 12, justifyContent: 'flex-end' }}>
            <DraftStatusBadge status={draftStatus} savedAt={draftSavedAt} style={{ marginRight: 'auto' }} />
            {hasAdministeredVaccine ? (
              <span style={{ fontSize: 12, color: 'var(--text-secondary, #6b7280)', fontStyle: 'italic' }}>
                Vaccination administered — Form 2 locked. Use Clinical Addendum above for additional notes.
              </span>
            ) : hasExistingRecord && !isEditing ? (
              !readOnly && (
                <button
                  type="button"
                  className="fm-btn fm-btn--submit"
                  onClick={() => setIsEditing(true)}
                >
                  ✏️ Edit Record
                </button>
              )
            ) : (
              <>
                {hasExistingRecord && isEditing && (
                  <button
                    type="button"
                    className="fm-btn fm-btn--cancel"
                    onClick={handleCancelEdit}
                    disabled={saving}
                  >
                    Cancel Edit
                  </button>
                )}
                {!readOnly && (
                  <button
                    type="button"
                    className="fm-btn fm-btn--submit"
                    onClick={handleFormSubmit}
                    disabled={saving}
                  >
                    {saving ? 'Saving…' : hasExistingRecord ? '✓ Save Changes' : '✓ Save Patient Record'}
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </form>
    </ConsultationErrors.Provider>
  );

  const activeSlipSource = selectedPrevReferral;
  const transferModalComponent = (
    <DohTransferSlipModal
      open={transferSlipOpen || Boolean(activeSlipSource)}
      onClose={() => {
        setTransferSlipOpen(false);
        setSelectedPrevReferral(null);
      }}
      patient={entry?.patient}
      incident={
        activeSlipSource
          ? {
              ...(selectedIncident || entry?.incident || entry?.biteIncident || {}),
              case_number:
                activeSlipSource.registry_no ||
                activeSlipSource.case_number ||
                (selectedIncident || entry?.incident || entry?.biteIncident)?.case_number,
              exposure_category:
                activeSlipSource.exposure_category ||
                (selectedIncident || entry?.incident || entry?.biteIncident)?.exposure_category,
            }
          : (selectedIncident || entry?.incident || entry?.biteIncident)
      }
      treatmentRecords={[]}
      transferredToFacility={
        activeSlipSource
          ? (activeSlipSource.referred_to ||
              String(activeSlipSource.medication_treatment || '').replace(/^transferred\/referred to\s*/i, '').trim())
          : formData.transferred_to_facility
      }
      transferReason={activeSlipSource ? activeSlipSource.reason_for_referral : formData.transfer_reason}
      transferDate={activeSlipSource ? activeSlipSource.consultation_date : formData.transfer_date}
      diagnosis={activeSlipSource ? activeSlipSource.diagnosis : formData.diagnosis}
      attendingProvider={
        activeSlipSource
          ? (activeSlipSource.provider_name || activeSlipSource.attending_provider)
          : (formData.name_of_provider || formData.name_of_attending_provider)
      }
    />
  );

  const resolvedPatientId = entry?.patient?.patient_id || entry?.patient?.id || entry?.patient_id;
  const resolvedBiteId = selectedIncident?.bite_id || entry?.bite_id || entry?.incident?.bite_id || entry?.biteIncident?.bite_id || null;

  const handlePrintForm2 = async () => {
    if (!resolvedPatientId || printingForm2) return;
    setPrintingForm2(true);
    try {
      const token = localStorage.getItem('authToken') || '';
      const API_BASE = import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api';
      const biteQuery = resolvedBiteId ? `?bite_id=${resolvedBiteId}` : '';
      const response = await fetch(`${API_BASE}/print/patient/${resolvedPatientId}/form2${biteQuery}`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'text/html',
        },
      });
      if (!response.ok) {
        throw new Error(`Failed to load Form 2 print view (HTTP ${response.status})`);
      }
      const html = resolvePrintLogoUrls(await response.text());
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);
      iframe.srcdoc = html;
      iframe.onload = () => {
        setTimeout(async () => {
          try {
            if (iframe.contentDocument) await waitForPrintImages(iframe.contentDocument);
            iframe.contentWindow?.focus();
            iframe.contentWindow?.print();
          } finally {
            setTimeout(() => {
              if (document.body.contains(iframe)) document.body.removeChild(iframe);
            }, 2000);
            setPrintingForm2(false);
          }
        }, 250);
      };
    } catch (err) {
      console.error('Form 2 print failed:', err);
      setPrintingForm2(false);
    }
  };

  // Inline mode: return content directly inside ConsultationDialog wrapper
  if (inline) {
    return (
      <ConsultationDialog ref={dialogRef}>
        {formBody}
        {transferModalComponent}
      </ConsultationDialog>
    );
  }

  // Modal mode: wrap in FormModal inside ConsultationDialog
  return (
    <ConsultationDialog ref={dialogRef} onKeyDown={handleDialogKeys}>
      <FormModal
        title="Individual Treatment"
        subtitle="Form 2 — General Consultation"
        onClose={onClose}
        maxWidth={920}
        footer={
          <>
            <DraftStatusBadge status={draftStatus} savedAt={draftSavedAt} style={{ marginRight: 'auto' }} />
            {Boolean(resolvedPatientId) && hasExistingRecord && (
              <button
                type="button"
                className="fm-btn fm-btn--cancel"
                onClick={handlePrintForm2}
                disabled={printingForm2 || saving}
                style={{ borderColor: '#059669', color: '#059669' }}
              >
                {printingForm2 ? 'Opening Print…' : '🖨️ Print Form 2'}
              </button>
            )}
            {hasAdministeredVaccine ? (
              <button className="fm-btn fm-btn--cancel" onClick={onClose} disabled={saving}>
                Close (Locked)
              </button>
            ) : hasExistingRecord && !isEditing ? (
              <>
                <button className="fm-btn fm-btn--cancel" onClick={onClose} disabled={saving}>
                  Close
                </button>
                {!readOnly && (
                  <button
                    type="button"
                    className="fm-btn fm-btn--submit"
                    onClick={() => setIsEditing(true)}
                  >
                    ✏️ Edit Record
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="fm-btn fm-btn--cancel"
                  onClick={() => {
                    if (hasExistingRecord && isEditing) {
                      handleCancelEdit();
                    } else {
                      onClose();
                    }
                  }}
                  disabled={saving}
                >
                  {hasExistingRecord && isEditing ? 'Cancel Edit' : 'Cancel'}
                </button>
                <button
                  type="button"
                  className="fm-btn fm-btn--submit"
                  onClick={handleFormSubmit}
                  disabled={saving}
                >
                  {saving ? 'Saving…' : hasExistingRecord ? 'Save Changes' : 'Save Patient Record'}
                </button>
              </>
            )}
          </>
        }
      >
        {formBody}
      </FormModal>
      {transferModalComponent}
    </ConsultationDialog>
  );
}
