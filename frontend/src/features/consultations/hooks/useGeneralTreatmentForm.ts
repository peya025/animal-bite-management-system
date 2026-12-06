import { useState, useEffect, useCallback, useRef } from 'react';
import { normalizeProphylaxisOrders, getTetanusCategoryFromOrders } from '../../../shared/types/prophylaxis';
import type { ProphylaxisOrders, ProphylaxisStock } from '../../../shared/types/prophylaxis';
import type {
  TreatmentFormData,
  VaccineStockMap,
  GeneralTreatmentFormProps,
  ConsultationTypesMap,
  TreatmentRecordPayload,
  PatientReportedIntake,
} from '../types/consultation.types';
import {
  INITIAL_FORM_DATA,
  ANIMAL_BITE_DIAGNOSES,
  PERTINENT_HISTORY_OPTIONS,
} from '../constants/consultation.constants';
import {
  asText,
  getCurrentUserName,
  getCurrentUserRole,
  resolveAttendingProvider,
  resolveHealthCareProvider,
  syncChecklistWithText,
  scrollToFirstError,
  isValidFourDigitYearDate,
  cleanPurok,
} from '../utils/consultationHelpers';
import { useAddressLocation } from '../../patients/hooks/useAddressLocation';
import {
  fetchVaccineNames,
  fetchInventoryStock,
  fetchProphylaxisStock,
  fetchPatientTreatmentRecord,
  submitTreatmentRecord,
  submitAddendumNote,
} from '../services/consultationService';
import { useFormDraft } from '../../../shared/hooks/useFormDraft';
import { getManilaCurrentDateTime } from '../../../shared/utils';
import { useClinicModuleConfig } from '../../../hooks/useClinicModuleConfig';
import { suggestIcd10FromExposure } from '../../../shared/constants/icd10Codes';

const LOCAL_RECEIVING_FACILITY = 'tagoloan rural health unit (rhu) / abtc';

function isExternalReferralFacility(val?: string | null): boolean {
  const trimmed = (val || '').trim();
  return trimmed !== '' && trimmed.toLowerCase() !== LOCAL_RECEIVING_FACILITY;
}

function normalizeForm2AnimalSpecies(
  rawType?: unknown,
  rawOther?: unknown
): { animal_type: 'dog' | 'cat' | 'other' | ''; animal_type_other: string } {
  const typeStr = typeof rawType === 'string' ? rawType.trim() : '';
  const low = typeStr.toLowerCase();
  const otherStr = typeof rawOther === 'string' ? rawOther.trim() : '';

  if (!typeStr || low === 'unknown' || low === 'unassessed') {
    return { animal_type: '', animal_type_other: '' };
  }
  if (low === 'dog' || low === 'cat') {
    return { animal_type: low, animal_type_other: '' };
  }
  if (low === 'other') {
    return { animal_type: 'other', animal_type_other: otherStr };
  }
  return { animal_type: 'other', animal_type_other: otherStr || typeStr };
}

function normalizeForm2AnimalCondition(
  rawCond?: unknown
): 'healthy' | 'sick' | 'died' | 'unknown' | '' {
  if (typeof rawCond !== 'string' || !rawCond.trim()) return '';
  const low = rawCond.trim().toLowerCase();
  if (low === 'apparently_healthy' || low === 'healthy') return 'healthy';
  if (low === 'dead' || low === 'died') return 'died';
  if (low === 'sick' || low === 'unknown') return low;
  return '';
}

function normalizeForm2AnimalStatus(
  rawStatus?: unknown
): 'owned' | 'stray' | 'unknown' | '' {
  if (typeof rawStatus !== 'string' || !rawStatus.trim()) return '';
  const low = rawStatus.trim().toLowerCase();
  if (low === 'owned' || low === 'stray' || low === 'unknown') return low;
  return '';
}

function normalizeForm2AnimalAvailable(
  rawAvail?: unknown,
  answered?: boolean
): 'yes' | 'no' | 'unknown' | '' {
  if (rawAvail === true || rawAvail === 1 || rawAvail === '1' || rawAvail === 'yes' || rawAvail === 'true') {
    return 'yes';
  }
  if (rawAvail === false || rawAvail === 0 || rawAvail === '0' || rawAvail === 'no' || rawAvail === 'false') {
    return 'no';
  }
  if (rawAvail === 'unknown' || answered) {
    return 'unknown';
  }
  return '';
}

export function useGeneralTreatmentForm({
  open,
  entry,
  onClose,
  onSave,
  readOnly = false,
  inline = false,
  hideConsultationType,
  historicalTreatmentId = null,
}: GeneralTreatmentFormProps) {
  const { isFieldVisible, isFieldRequired, isSectionEnabled, getFieldRule } = useClinicModuleConfig();
  const showAnimalStatus = getFieldRule('animal_status') !== 'hidden';
  const isAnimalStatusRequired = showAnimalStatus && isFieldRequired('animal_status');
  const showAnimalAvailable = getFieldRule('animal_available') !== 'hidden';
  const isAnimalAvailableRequired =
    showAnimalAvailable && (isFieldRequired('animal_available') || isFieldRequired('animal_captured'));
  const showAnimalCondition =
    getFieldRule('animal_condition_reported') !== 'hidden' &&
    getFieldRule('animal_observation_status') !== 'hidden';
  const isAnimalConditionRequired =
    showAnimalCondition &&
    (isFieldRequired('animal_condition_reported') || isFieldRequired('animal_observation_status'));
  const icdManuallyEditedRef = useRef(false);
  const exposureModeHintRef = useRef('');
  const userRole = getCurrentUserRole();
  const shouldHideConsultationType =
    hideConsultationType ?? (userRole === 'triage' || userRole === 'doctor');
  const selectedIncident = entry?.incident || entry?.bite_incident || entry?.biteIncident;

  const entryRef = useRef(entry);
  entryRef.current = entry;

  // Build a stable draft key from patient + bite so each clinical episode
  // has its own isolated draft.
  const patientId = entry?.patient?.patient_id ?? entry?.patient?.id ?? null;
  const biteId =
    entry?.bite_id ??
    entry?.incident?.bite_id ??
    entry?.bite_incident?.bite_id ??
    entry?.biteIncident?.bite_id ??
    null;
  const sessionKey = open && patientId
    ? `${patientId}-${biteId ?? 'active'}-${historicalTreatmentId ?? 'latest'}`
    : null;
  const loadedSessionKeyRef = useRef<string | null>(null);

  const draftKey =
    open && patientId && !readOnly
      ? `treatment-${patientId}${biteId ? `-${biteId}` : ''}`
      : null;
  const draft = useFormDraft(draftKey);

  const [formData, setFormData] = useState<TreatmentFormData>(INITIAL_FORM_DATA);

  // ── Place of Exposure address location (same hook as Add Patient & Form 3) ──
  const expLoc = useAddressLocation();
  const [purok, setPurok] = useState('');

  // Reset the location selector whenever a different patient/episode opens.
  useEffect(() => {
    expLoc.setMunicipality('');
    expLoc.setBarangay('');
    expLoc.setUseManual(false);
    expLoc.setManualMun('');
    expLoc.setManualBrgy('');
    setPurok('');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sessionKey]);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [vaccineNames, setVaccineNames] = useState<string[]>([]);
  const [vaccineStockMap, setVaccineStockMap] = useState<VaccineStockMap>({});
  const [prophylaxisStock, setProphylaxisStock] = useState<ProphylaxisStock | null | undefined>(undefined);
  const [tetanusBrands, setTetanusBrands] = useState<string[]>([]);
  const [atsBrands, setAtsBrands] = useState<string[]>([]);
  const [rigBrands, setRigBrands] = useState<string[]>([]);
  const [currentUserName] = useState<string>(() => getCurrentUserName());

  // Track if a record has already been saved for this patient
  const [hasExistingRecord, setHasExistingRecord] = useState(false);
  // Track whether the form is currently in edit mode
  const [isEditing, setIsEditing] = useState(false);
  const [existingRecord, setExistingRecord] = useState<any>(null);

  // Medical-legal post-treatment lock: true if patient has >= 1 administered vaccine dose
  const [hasAdministeredVaccine, setHasAdministeredVaccine] = useState(false);
  const [isReturningNewBite, setIsReturningNewBite] = useState(false);
  const [requiresReExposureDecision, setRequiresReExposureDecision] = useState(false);
  const [addendumNote, setAddendumNote] = useState('');
  const [savingAddendum, setSavingAddendum] = useState(false);
  const [addendumSuccess, setAddendumSuccess] = useState('');
  const [treatmentPlan, setTreatmentPlan] = useState('');
  const [episodeHistory, setEpisodeHistory] = useState<any[]>([]);
  const [patientReportedIntake, setPatientReportedIntake] = useState<PatientReportedIntake | null>(null);
  const [previousConsultations, setPreviousConsultations] = useState<any[]>([]);
  const [isPendingTreatmentReassessment, setIsPendingTreatmentReassessment] = useState(false);
  const [pendingTreatmentSummary, setPendingTreatmentSummary] = useState<any>(null);

  // Referral Modal & Slip state
  const [transferSlipOpen, setTransferSlipOpen] = useState(false);

  const [checkedDiagnoses, setCheckedDiagnoses] = useState<string[]>([]);
  const [checkedHistory, setCheckedHistory] = useState<string[]>([]);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [touchedFields, setTouchedFields] = useState<Record<string, boolean>>({});

  // Effective read-only status:
  // If global readOnly is true, OR if patient has already received vaccines (strictly locked),
  // OR if an existing record exists and we are not in edit mode.
  const isFormDisabled = readOnly || hasAdministeredVaccine || (hasExistingRecord && !isEditing);
  const isNatureOfVisitAutomatic = requiresReExposureDecision;

  const isReferralCompleted = Boolean(
    existingRecord?.outcome === 'Transferred/Referred' ||
    existingRecord?.status === 'transferred_out' ||
    selectedIncident?.status === 'transferred_out'
  );

  // Fetch available vaccine names and live inventory stock
  useEffect(() => {
    fetchVaccineNames().then(setVaccineNames);
    fetchInventoryStock().then(setVaccineStockMap);
    fetchProphylaxisStock().then(res => {
      setProphylaxisStock(res.stock);
      if (res.tetanus_brands && res.tetanus_brands.length > 0) {
        setTetanusBrands(res.tetanus_brands);
      }
      if (res.ats_brands && res.ats_brands.length > 0) {
        setAtsBrands(res.ats_brands);
      }
      if (res.rig_brands && res.rig_brands.length > 0) {
        setRigBrands(res.rig_brands);
      }
    }).catch(() => setProphylaxisStock(null));
  }, []);

  const populateFormFromRecord = useCallback((record: any, preserveEmptyMeds: boolean = false) => {
    const diagText = asText(record.diagnosis);
    const medText = preserveEmptyMeds ? '' : asText(record.medication_treatment);

    let cTypes: string[] = [];
    if (Array.isArray(record.consultation_types)) {
      cTypes = record.consultation_types;
    } else if (typeof record.consultation_types === 'string') {
      try {
        const parsed = JSON.parse(record.consultation_types);
        if (Array.isArray(parsed)) cTypes = parsed;
      } catch {
        // ignore
      }
    }

    const externalReferredTo = isExternalReferralFacility(record.referred_to) ? record.referred_to : '';
    const externalTransferFacility = record.transferred_to_facility || externalReferredTo || '';

    setFormData((prev) => ({
      ...prev,
      mode_of_transaction: record.mode_of_transaction || '',
      exposure_category: record.exposure_category ?? prev.exposure_category,
      referred_from: record.referred_from || '',
      referred_to: record.referred_to || '',
      referred_by: record.referred_by || '',
      pertinent_history: asText(record.pertinent_history),
      place_of_exposure: record.place_of_exposure || record.bite_incident?.bite_place || record.bite_place || prev.place_of_exposure || '',
      ...(() => {
        const hasRecSpecies =
          'animal_type' in record ||
          Boolean(record.bite_incident && 'animal_type' in record.bite_incident);
        const hasRecStatus =
          'animal_status' in record ||
          Boolean(record.bite_incident && 'animal_status' in record.bite_incident);
        const hasRecAvailable =
          'animal_available' in record ||
          Boolean(record.bite_incident && ('animal_available' in record.bite_incident || 'animal_available_answered' in record.bite_incident));
        const hasRecCondition =
          'animal_condition' in record ||
          Boolean(record.bite_incident && ('animal_observation_status' in record.bite_incident || 'animal_condition_reported' in record.bite_incident));
        const hasRecIcd =
          'icd_code' in record ||
          Boolean(record.prophylaxis_orders && 'icd_code' in record.prophylaxis_orders);
        const recType = record.animal_type ?? record.bite_incident?.animal_type;
        const recOther = record.animal_type_other ?? record.animal_type_others ?? record.bite_incident?.animal_type_others;
        const normalizedSpecies = normalizeForm2AnimalSpecies(recType, recOther);
        const recStatus = normalizeForm2AnimalStatus(record.animal_status ?? record.bite_incident?.animal_status);
        const recAvail = normalizeForm2AnimalAvailable(
          record.animal_available ?? record.bite_incident?.animal_available,
          Boolean(record.animal_available_answered ?? record.bite_incident?.animal_available_answered)
        );
        const recCond = normalizeForm2AnimalCondition(
          record.animal_condition ?? record.bite_incident?.animal_observation_status ?? record.bite_incident?.animal_condition_reported
        );
        const recIcd = String(record.icd_code ?? record.prophylaxis_orders?.icd_code ?? '').trim();
        return {
          animal_type: hasRecSpecies ? normalizedSpecies.animal_type : prev.animal_type,
          animal_type_other: hasRecSpecies ? normalizedSpecies.animal_type_other : prev.animal_type_other,
          animal_status: hasRecStatus ? recStatus : prev.animal_status,
          animal_available: hasRecAvailable ? recAvail : prev.animal_available,
          animal_condition: hasRecCondition ? recCond : prev.animal_condition,
          icd_code: hasRecIcd ? recIcd : prev.icd_code,
        };
      })(),
      reason_for_referral: record.reason_for_referral || 'For further evaluation and management.',
      actions_taken: asText(record.actions_taken),
      date_of_consultation: record.consultation_date || prev.date_of_consultation,
      consultation_time: record.consultation_time || prev.consultation_time,
      blood_pressure: record.blood_pressure || '',
      temperature: record.temperature || '',
      height: record.height || '',
      weight: record.weight || '',
      nature_of_visit: record.nature_of_visit || '',
      consultation_types: {
        general: cTypes.includes('general'),
        prenatal: cTypes.includes('prenatal'),
        dental_care: cTypes.includes('dental_care'),
        child_care: cTypes.includes('child_care'),
        child_nutrition: cTypes.includes('child_nutrition'),
        injury: cTypes.includes('injury'),
        adult_immunization: cTypes.includes('adult_immunization'),
        family_planning: cTypes.includes('family_planning'),
        postpartum: cTypes.includes('postpartum'),
        tuberculosis: cTypes.includes('tuberculosis'),
        child_immunization: cTypes.includes('child_immunization'),
        sick_children: cTypes.includes('sick_children'),
        firecracker_injury: cTypes.includes('firecracker_injury'),
      },
      chief_complaints: record.chief_complaints || '',
      diagnosis: diagText,
      medication_treatment: (record.exposure_category ?? prev.exposure_category) === 'I' ? 'No PEP vaccine prescribed' : (record.prescribed_vaccine_type || medText),
      prescribed_vaccine_type: (record.exposure_category ?? prev.exposure_category) === 'I' ? '' : (record.prescribed_vaccine_type || ''),
      prophylaxis_orders: normalizeProphylaxisOrders(record.prophylaxis_orders),
      name_of_provider: resolveHealthCareProvider(record) || prev.name_of_provider,
      name_of_attending_provider: resolveAttendingProvider(entryRef.current, record) || prev.name_of_attending_provider,
      laboratory_findings: record.laboratory_findings || '',
      performed_lab_test: record.performed_lab_test || '',
      is_referral: Boolean(record.is_referral || externalTransferFacility),
      transferred_to_facility: externalTransferFacility,
      transfer_reason: record.transfer_reason || (externalTransferFacility ? (record.reason_for_referral || '') : ''),
      transfer_date: record.transfer_date || record.transferred_at || (record.consultation_date || prev.transfer_date),
    }));

    const matchedDiag = ANIMAL_BITE_DIAGNOSES.filter((d) => diagText.includes(d));
    setCheckedDiagnoses(matchedDiag);

    const histText = asText(record.pertinent_history);
    setCheckedHistory(PERTINENT_HISTORY_OPTIONS.filter((h) => histText.includes(h)));
  }, []);

  // Load existing treatment record when opening form
  useEffect(() => {
    if (!open || !patientId) {
      loadedSessionKeyRef.current = null;
      return;
    }

    if (loadedSessionKeyRef.current === sessionKey) {
      return;
    }
    loadedSessionKeyRef.current = sessionKey;

    const currentEntry = entryRef.current;
    const initialAttending = resolveAttendingProvider(currentEntry);
    const initialProvider = resolveHealthCareProvider();
    const { date: manilaDate, time: manilaTime } = getManilaCurrentDateTime();

    setFormData(() => ({
      ...INITIAL_FORM_DATA,
      date_of_consultation: manilaDate,
      consultation_time: manilaTime,
      transfer_date: manilaDate,
      last_name: currentEntry?.patient?.last_name || '',
      first_name: currentEntry?.patient?.first_name || '',
      middle_name: currentEntry?.patient?.middle_name || '',
      suffix: currentEntry?.patient?.suffix || '',
      age: String(currentEntry?.patient?.age || ''),
      address: currentEntry?.patient?.address || 'Misamis Oriental',
      name_of_provider: initialProvider,
      name_of_attending_provider: initialAttending,
      medication_treatment: '',
      nature_of_visit: '',
    }));
    setCheckedDiagnoses([]);
    setCheckedHistory([]);
    setError('');
    setTreatmentPlan('');
    setEpisodeHistory([]);
    setFieldErrors({});
    setTouchedFields({});
    setIsReturningNewBite(false);
    setRequiresReExposureDecision(false);
    setPatientReportedIntake(null);
    setPreviousConsultations([]);
    setIsPendingTreatmentReassessment(false);
    setPendingTreatmentSummary(null);
    icdManuallyEditedRef.current = false;
    exposureModeHintRef.current = '';

    const initialIncident = selectedIncident;
    if (initialIncident) {
      const intake = initialIncident.intake || null;
      setPatientReportedIntake(intake);
    }

    const pid = patientId;
    const fetchBiteId = biteId;

    fetchPatientTreatmentRecord(pid, fetchBiteId)
      .then((data) => {
        const category = data?.exposure_category ?? data?.active_bite_incident?.exposure_category ?? '';
        const prevConsults = Array.isArray(data?.previous_consultations) ? data.previous_consultations : [];
        const incidentRecords = Array.isArray(initialIncident?.treatment_records)
          ? initialIncident.treatment_records
          : Array.isArray(initialIncident?.treatmentRecords)
            ? initialIncident.treatmentRecords
            : [];

        const matchedHistorical =
          readOnly && historicalTreatmentId
            ? [...prevConsults, data?.latest_treatment, ...incidentRecords].find(
                (r: any) => r && Number(r.treatment_id) === Number(historicalTreatmentId),
              ) || null
            : null;

        const targetRecord = matchedHistorical || data?.latest_treatment || null;
        const targetOrders = targetRecord?.prophylaxis_orders && typeof targetRecord.prophylaxis_orders === 'object'
          ? targetRecord.prophylaxis_orders
          : {};
        const effectiveRecordCategory = targetOrders.consultation_exposure_category || category;
        const activeInc = data?.active_bite_incident || initialIncident;
        const serverIntake = activeInc?.intake || null;
        const resolvedExposureMode = String(
          activeInc?.exposure_mode || serverIntake?.reported_mode_of_exposure || serverIntake?.exposure_type || ''
        ).toLowerCase();
        exposureModeHintRef.current = resolvedExposureMode.includes('scratch') ? 'scratch_abrasion' : '';

        const resolvedSpecies = normalizeForm2AnimalSpecies(
          data?.animal_type ?? activeInc?.animal_type ?? serverIntake?.animal_species ?? serverIntake?.animal_type ?? initialIncident?.animal_type,
          data?.animal_type_others ?? activeInc?.animal_type_others ?? serverIntake?.animal_species_other ?? serverIntake?.animal_type_others ?? initialIncident?.animal_type_others
        );
        const resolvedStatus = normalizeForm2AnimalStatus(
          data?.animal_status ?? activeInc?.animal_status ?? serverIntake?.animal_ownership ?? serverIntake?.animal_status ?? initialIncident?.animal_status
        );
        const resolvedAvailable = (() => {
          if (data?.animal_available !== null && data?.animal_available !== undefined) {
            return normalizeForm2AnimalAvailable(data.animal_available, Boolean(data?.animal_available_answered));
          }
          if (data?.animal_available_answered) return 'unknown' as const;
          if (activeInc?.animal_available !== null && activeInc?.animal_available !== undefined) {
            return normalizeForm2AnimalAvailable(activeInc.animal_available, Boolean(activeInc?.animal_available_answered));
          }
          if (activeInc?.animal_available_answered) return 'unknown' as const;
          if (serverIntake?.animal_available !== null && serverIntake?.animal_available !== undefined) {
            return normalizeForm2AnimalAvailable(serverIntake.animal_available, false);
          }
          if (initialIncident?.animal_available !== null && initialIncident?.animal_available !== undefined) {
            return normalizeForm2AnimalAvailable(initialIncident.animal_available, Boolean(initialIncident?.animal_available_answered));
          }
          return '' as const;
        })();
        const resolvedCondition = normalizeForm2AnimalCondition(
          data?.animal_condition ?? activeInc?.animal_observation_status ?? activeInc?.animal_condition_reported ?? serverIntake?.animal_condition_reported ?? initialIncident?.animal_observation_status
        );
        const savedIcd = String(
          data?.icd_code || targetOrders?.icd_code || activeInc?.icd_code || ''
        ).trim();
        let resolvedIcd = savedIcd;
        if (savedIcd) {
          icdManuallyEditedRef.current = true;
        } else {
          icdManuallyEditedRef.current = false;
          resolvedIcd = suggestIcd10FromExposure(
            resolvedSpecies.animal_type,
            resolvedSpecies.animal_type_other,
            exposureModeHintRef.current
          );
        }
        const savedPlace = data?.place_of_exposure
          || activeInc?.bite_place
          || serverIntake?.place_of_exposure
          || serverIntake?.bite_place
          || initialIncident?.bite_place
          || entryRef.current?.bite_place
          || '';

        const record = targetRecord
          ? {
              ...targetRecord,
              exposure_category: effectiveRecordCategory,
              place_of_exposure: targetRecord.place_of_exposure || savedPlace,
              animal_type: resolvedSpecies.animal_type,
              animal_type_other: resolvedSpecies.animal_type_other,
              animal_status: resolvedStatus,
              animal_available: resolvedAvailable,
              animal_condition: resolvedCondition,
              icd_code: resolvedIcd,
            }
          : null;
        const isReassessment = matchedHistorical ? false : Boolean(data?.is_pending_treatment_reassessment);
        setPreviousConsultations(prevConsults);
        setIsPendingTreatmentReassessment(isReassessment);
        setPendingTreatmentSummary(data?.pending_treatment_summary || null);

        setFormData(prev => ({
          ...prev,
          exposure_category: effectiveRecordCategory,
          place_of_exposure: prev.place_of_exposure || savedPlace,
          animal_type: prev.animal_type || resolvedSpecies.animal_type,
          animal_type_other: prev.animal_type ? prev.animal_type_other : resolvedSpecies.animal_type_other,
          animal_status: prev.animal_status || resolvedStatus,
          animal_available: prev.animal_available || resolvedAvailable,
          animal_condition: prev.animal_condition || resolvedCondition,
          icd_code: prev.icd_code || resolvedIcd,
          ...(effectiveRecordCategory === 'I' ? { prescribed_vaccine_type: '', medication_treatment: 'No PEP vaccine prescribed' } : {}),
        }));
        const isVaccinated = Boolean(data?.has_administered_vaccine);
        const isReturning = Boolean(data?.is_returning_new_bite);
        const needsReExposureDecision = Boolean(data?.requires_re_exposure_decision);
        setHasAdministeredVaccine(isVaccinated);
        setIsReturningNewBite(isReturning);
        setRequiresReExposureDecision(needsReExposureDecision);
        if (needsReExposureDecision && !record?.nature_of_visit) {
          setFormData((prev) => ({ ...prev, nature_of_visit: 'new_consultation' }));
        } else if (isReassessment && !record?.nature_of_visit) {
          setFormData((prev) => ({ ...prev, nature_of_visit: 'follow_up' }));
        }
        setEpisodeHistory(data?.episode_history || []);

        if (activeInc) {
          const intake = activeInc.intake || null;
          setPatientReportedIntake(intake);
          if (activeInc.transferred_to_facility || activeInc.status === 'transferred_out') {
            setFormData((prev) => ({
              ...prev,
              is_referral: true,
              transferred_to_facility: prev.transferred_to_facility || activeInc.transferred_to_facility || '',
              transfer_reason: prev.transfer_reason || activeInc.transfer_reason || '',
              transfer_date: prev.transfer_date || (activeInc.transferred_at ? String(activeInc.transferred_at).split('T')[0] : getManilaCurrentDateTime().date),
            }));
          }
        }

        const isNewSession =
          entryRef.current?.visit_type === 'new_case' || entryRef.current?.visit_type === 'consultation' || isReturning;

        // A TreatmentRecord created by Registration Staff has status='scheduled'
        // and no chief_complaints. It is NOT a completed Doctor Form 2 entry —
        // the Doctor must still fill in all clinical fields.
        const isRegistrationStaffPrefill =
          record &&
          record.status === 'scheduled' &&
          !record.chief_complaints;

        if (record && !isRegistrationStaffPrefill && !isReassessment && (record.treatment_id || record.chief_complaints || record.consultation_date)) {
          setHasExistingRecord(true);
          setIsEditing(false);
          setExistingRecord(record);
          populateFormFromRecord(record, isNewSession);
          if (isNewSession && !record.nature_of_visit) {
            setFormData((prev) => ({ ...prev, nature_of_visit: 'new_consultation' }));
          }
        } else {
          setHasExistingRecord(false);
          setIsEditing(true);
          setExistingRecord(isRegistrationStaffPrefill ? record : null);
          if ((isRegistrationStaffPrefill || isReassessment) && record) {
            setFormData((prev) => ({
              ...prev,
              mode_of_transaction:  record.mode_of_transaction || prev.mode_of_transaction || 'walk-in',
              date_of_consultation: record.consultation_date || prev.date_of_consultation,
              consultation_time:    record.consultation_time || prev.consultation_time,
              blood_pressure:       record.blood_pressure || prev.blood_pressure,
              temperature:          record.temperature || prev.temperature,
              height:               record.height || prev.height,
              weight:               record.weight || prev.weight,
              nature_of_visit:      record.nature_of_visit || (isReassessment ? 'follow_up' : prev.nature_of_visit),
              name_of_attending_provider: record.attending_provider || prev.name_of_attending_provider,
              referred_by:          record.referred_by || prev.referred_by,
              is_referral:          Boolean(record.transferred_to_facility || record.is_referral || prev.is_referral),
              transferred_to_facility: record.transferred_to_facility || prev.transferred_to_facility || '',
              transfer_reason:      record.transfer_reason || prev.transfer_reason || '',
              transfer_date:        record.transfer_date || prev.transfer_date || getManilaCurrentDateTime().date,
            }));
          }
          const resolvedAttending = resolveAttendingProvider(entryRef.current, null, data?.patient);
          if (resolvedAttending) {
            setFormData((prev) => ({ ...prev, name_of_attending_provider: resolvedAttending }));
          }

          // Restore draft for a new (unsaved) record after server population
          const savedDraft = draft.readDraft<{
            formData: TreatmentFormData;
            checkedDiagnoses: string[];
            checkedHistory: string[];
          }>();
          if (savedDraft) {
            setFormData({
              ...INITIAL_FORM_DATA,
              ...savedDraft.formData,
              exposure_category: savedDraft.formData.exposure_category ?? category,
              animal_type: savedDraft.formData.animal_type || resolvedSpecies.animal_type,
              animal_type_other: savedDraft.formData.animal_type
                ? (savedDraft.formData.animal_type === 'other' ? (savedDraft.formData.animal_type_other || '') : '')
                : resolvedSpecies.animal_type_other,
              animal_status: savedDraft.formData.animal_status || resolvedStatus,
              animal_available: savedDraft.formData.animal_available || resolvedAvailable,
              animal_condition: savedDraft.formData.animal_condition || resolvedCondition,
              icd_code: savedDraft.formData.icd_code || resolvedIcd,
              ...((savedDraft.formData.exposure_category ?? category) === 'I' ? {
                prescribed_vaccine_type: '',
                medication_treatment: 'No PEP vaccine prescribed',
              } : {}),
              ...(isRegistrationStaffPrefill && record ? {
                mode_of_transaction: record.mode_of_transaction || 'walk-in',
                referred_by: record.referred_by || '',
                nature_of_visit: record.nature_of_visit || savedDraft.formData.nature_of_visit || '',
                weight: record.weight || savedDraft.formData.weight || '',
                height: record.height || savedDraft.formData.height || '',
                temperature: record.temperature || savedDraft.formData.temperature || '',
                blood_pressure: record.blood_pressure || savedDraft.formData.blood_pressure || '',
                date_of_consultation: record.consultation_date || savedDraft.formData.date_of_consultation,
                consultation_time: record.consultation_time || savedDraft.formData.consultation_time,
                name_of_attending_provider: record.attending_provider || savedDraft.formData.name_of_attending_provider || '',
              } : {}),
            });
            setCheckedDiagnoses(savedDraft.checkedDiagnoses ?? []);
            setCheckedHistory(savedDraft.checkedHistory ?? []);
          }
        }
      })
      .catch((err) => {
        console.error('Failed to load existing record:', err);
        setHasExistingRecord(false);
        setIsEditing(true);
        setExistingRecord(null);

        const savedDraft = draft.readDraft<{
          formData: TreatmentFormData;
          checkedDiagnoses: string[];
          checkedHistory: string[];
        }>();
        if (savedDraft) {
          setFormData({ ...INITIAL_FORM_DATA, ...savedDraft.formData });
          setCheckedDiagnoses(savedDraft.checkedDiagnoses ?? []);
          setCheckedHistory(savedDraft.checkedHistory ?? []);
        }
      });
  }, [open, sessionKey, patientId, biteId, populateFormFromRecord, selectedIncident, draftKey, readOnly]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveDraftSnapshot = useCallback(
    (
      nextData: TreatmentFormData,
      nextDiagnoses: string[] = checkedDiagnoses,
      nextHistory: string[] = checkedHistory
    ) => {
      draft.saveDraft({
        formData: nextData,
        checkedDiagnoses: nextDiagnoses,
        checkedHistory: nextHistory,
      });
    },
    [checkedDiagnoses, checkedHistory, draft]
  );

  // Sync composed address string → place_of_exposure field
  // Format: [Purok/Zone, ]Barangay, City/Municipality
  useEffect(() => {
    const currentMun = expLoc.useManual ? expLoc.manualMun : expLoc.munName;
    const currentBrgy = expLoc.useManual ? expLoc.manualBrgy : expLoc.brgyName;

    if (currentBrgy && currentMun) {
      const parts: string[] = [];
      const cleanP = cleanPurok(purok);
      if (cleanP) parts.push(cleanP);
      parts.push(currentBrgy);
      parts.push(currentMun);
      const composed = parts.join(', ');
      setFormData(prev => {
        if (prev.place_of_exposure === composed) return prev;
        const next = { ...prev, place_of_exposure: composed };
        saveDraftSnapshot(next);
        return next;
      });
    }
  }, [expLoc.munName, expLoc.brgyName, expLoc.manualMun, expLoc.manualBrgy, expLoc.useManual, purok, saveDraftSnapshot]);

  // Synchronize expLoc with the saved incident/intake place
  useEffect(() => {
    if (!open) {
      expLoc.setMunicipality('');
      expLoc.setBarangay('');
      expLoc.setUseManual(false);
      expLoc.setManualMun('');
      expLoc.setManualBrgy('');
      setPurok('');
      return;
    }

    if (expLoc.loadingMun) return;

    const rawPlace = (formData.place_of_exposure || '').trim();

    if (rawPlace && !expLoc.municipality && !expLoc.manualMun) {
      let parts = rawPlace.split(',').map(s => s.trim()).filter(Boolean);
      // If the last part is a province, strip it for matching
      if (parts.length >= 2) {
        const last = parts[parts.length - 1];
        if (/misamis|oriental|province/i.test(last)) {
          parts = parts.slice(0, -1);
        }
      }

      const matchedMun = expLoc.municipalities.find(m => 
        parts.some(p => p.toLowerCase() === m.name.toLowerCase() || m.name.toLowerCase().includes(p.toLowerCase()))
      );

      if (matchedMun) {
        expLoc.setMunicipality(matchedMun.code);
      } else if (parts.length > 0) {
        expLoc.setUseManual(true);
        if (parts.length >= 2) {
          expLoc.setManualBrgy(parts[parts.length - 2]);
          expLoc.setManualMun(parts[parts.length - 1]);
        } else {
          expLoc.setManualMun(parts[0]);
        }
      }
    }
  }, [open, expLoc.loadingMun, expLoc.municipalities, formData.place_of_exposure]);

  // When barangays finish loading for selected municipality, match the barangay and purok from place_of_exposure
  useEffect(() => {
    if (!open || expLoc.useManual || !expLoc.barangays.length || expLoc.barangay) return;
    const rawPlace = (formData.place_of_exposure || '').trim();
    if (!rawPlace) return;

    let parts = rawPlace.split(',').map(s => s.trim()).filter(Boolean);
    if (parts.length >= 2) {
      const last = parts[parts.length - 1];
      if (/misamis|oriental|province/i.test(last)) {
        parts = parts.slice(0, -1);
      }
    }

    const matchedBrgyIndex = parts.findIndex(p => 
      expLoc.barangays.some(b => b.name.toLowerCase() === p.toLowerCase() || b.name.toLowerCase().includes(p.toLowerCase()))
    );

    if (matchedBrgyIndex !== -1) {
      const matchedBrgyName = parts[matchedBrgyIndex];
      const matchedBrgy = expLoc.barangays.find(b => 
        b.name.toLowerCase() === matchedBrgyName.toLowerCase() || b.name.toLowerCase().includes(matchedBrgyName.toLowerCase())
      );
      if (matchedBrgy) {
        expLoc.setBarangay(matchedBrgy.code);

        const priorParts = parts.slice(0, matchedBrgyIndex);
        if (priorParts.length >= 1) {
          setPurok(priorParts.join(', '));
        }
      }
    }
  }, [open, expLoc.barangays, expLoc.useManual, formData.place_of_exposure]);

  const handleClearPlaceOfExposureError = () => {
    setFieldErrors((prev) => {
      if (!prev.place_of_exposure) return prev;
      const next = { ...prev };
      delete next.place_of_exposure;
      return next;
    });
  };

  const resolveCurrentPlace = (): string => {
    const currentMun = expLoc.useManual ? expLoc.manualMun.trim() : expLoc.munName;
    const currentBrgy = expLoc.useManual ? expLoc.manualBrgy.trim() : expLoc.brgyName;
    if (currentMun && currentBrgy) {
      const parts: string[] = [];
      const cleanP = cleanPurok(purok);
      if (cleanP) parts.push(cleanP);
      parts.push(currentBrgy);
      parts.push(currentMun);
      return parts.join(', ');
    }
    return (formData.place_of_exposure || '').trim();
  };

  const handleFieldBlur = (key: string) => () => {
    setTouchedFields((prev) => ({ ...prev, [key]: true }));
    const newErrors = { ...fieldErrors };
    if (key === 'chief_complaints' && !formData.chief_complaints.trim()) {
      newErrors.chief_complaints = 'Please enter Chief Complaints';
    } else if (key === 'chief_complaints') {
      delete newErrors.chief_complaints;
    }
    setFieldErrors(newErrors);
  };

  const handleFieldChange = (key: keyof TreatmentFormData) => (
    ev: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) => {
    const val = ev.target.value;
    setFormData((prev) => {
      let next: TreatmentFormData = { ...prev, [key]: val };
      if (key === 'exposure_category') {
        if (val === 'I') {
          next = { ...next, prescribed_vaccine_type: '', medication_treatment: 'No PEP vaccine prescribed' };
        } else if (prev.exposure_category === 'I') {
          next = { ...next, prescribed_vaccine_type: '', medication_treatment: '' };
        }
      }
      if (key === 'animal_type' && val !== 'other') {
        next = { ...next, animal_type_other: '' };
      }
      if (key === 'animal_type' || key === 'animal_type_other') {
        icdManuallyEditedRef.current = false;
        const suggested = suggestIcd10FromExposure(
          next.animal_type,
          next.animal_type_other,
          exposureModeHintRef.current
        );
        if (suggested) {
          next = { ...next, icd_code: suggested };
        }
      }
      saveDraftSnapshot(next);
      return next;
    });
    if (fieldErrors[key as string] || (key === 'animal_type' && val !== 'other' && fieldErrors.animal_type_other)) {
      if (typeof val !== 'string' || val.trim() || (key === 'animal_type' && val !== 'other')) {
        setFieldErrors((prev) => {
          const next = { ...prev };
          if (typeof val !== 'string' || val.trim()) {
            delete next[key as string];
          }
          if (key === 'exposure_category' && val === 'I') {
            delete next.prescribed_vaccine_type;
          }
          if (key === 'animal_type' && val !== 'other') {
            delete next.animal_type_other;
          }
          if (Object.keys(next).length === 0) {
            setError('');
          } else {
            setError(`Required: ${Object.values(next).join(' • ')}`);
          }
          return next;
        });
      }
    }
  };

  const handleIcdCodeChange = (val: string) => {
    icdManuallyEditedRef.current = true;
    setFormData((prev) => {
      const next = { ...prev, icd_code: val };
      saveDraftSnapshot(next);
      return next;
    });
  };

  const handleCheckboxChange = (key: keyof ConsultationTypesMap) => (
    ev: React.ChangeEvent<HTMLInputElement>
  ) => {
    setFormData((prev) => {
      const updatedTypes = { ...prev.consultation_types, [key]: ev.target.checked };
      const hasAny = Object.values(updatedTypes).some((v) => v);
      if (hasAny && fieldErrors.consultation_types) {
        setFieldErrors((errs) => {
          const next = { ...errs };
          delete next.consultation_types;
          if (Object.keys(next).length === 0) {
            setError('');
          } else {
            setError(`Required: ${Object.values(next).join(' • ')}`);
          }
          return next;
        });
      }
      const next = { ...prev, consultation_types: updatedTypes };
      saveDraftSnapshot(next);
      return next;
    });
  };

  const toggleDiagnosis = (item: string) => {
    const { nextChecked, nextText } = syncChecklistWithText(
      item,
      checkedDiagnoses,
      formData.diagnosis
    );
    setCheckedDiagnoses(nextChecked);
    setFormData((prev) => {
      const next = { ...prev, diagnosis: nextText };
      saveDraftSnapshot(next, nextChecked, checkedHistory);
      return next;
    });
  };

  const handleClearDiagnoses = () => {
    setCheckedDiagnoses([]);
    setFormData((p) => {
      const next = { ...p, diagnosis: '' };
      saveDraftSnapshot(next, [], checkedHistory);
      return next;
    });
  };

  const toggleHistory = (item: string) => {
    const { nextChecked, nextText } = syncChecklistWithText(
      item,
      checkedHistory,
      formData.pertinent_history
    );
    setCheckedHistory(nextChecked);
    setFormData((prev) => {
      const next = { ...prev, pertinent_history: nextText };
      saveDraftSnapshot(next, checkedDiagnoses, nextChecked);
      return next;
    });
  };

  const handlePrescribedVaccineChange = (vaccineType: string) => {
    if (formData.exposure_category === 'I') return;
    setFormData((prev) => {
      const next = {
        ...prev,
        prescribed_vaccine_type: vaccineType,
        medication_treatment: vaccineType,
      };
      saveDraftSnapshot(next);
      return next;
    });
  };

  const handleProphylaxisChange = (orders: ProphylaxisOrders) => {
    const nextOrders = normalizeProphylaxisOrders(orders);
    setFormData((prev) => ({ ...prev, prophylaxis_orders: nextOrders }));
    saveDraftSnapshot({ ...formData, prophylaxis_orders: nextOrders });

    setFieldErrors((errs) => {
      let changed = false;
      const next = { ...errs };
      const tetanusCat = nextOrders.tetanus_category || getTetanusCategoryFromOrders(nextOrders);
      if (tetanusCat && next.tetanus_category) {
        delete next.tetanus_category;
        changed = true;
      }
      if (nextOrders.tetanus_passive && nextOrders.tetanus_passive !== 'none' && next.tetanus_passive) {
        delete next.tetanus_passive;
        changed = true;
      }
      if (nextOrders.tetanus_vaccine && nextOrders.tetanus_vaccine !== 'none' && next.tetanus_vaccine) {
        delete next.tetanus_vaccine;
        changed = true;
      }
      if (next.rig_weight_kg && (!nextOrders.rig || nextOrders.rig === 'none' || (Number(nextOrders.rig_weight_kg) > 0 && Number(nextOrders.rig_weight_kg) <= 700))) {
        delete next.rig_weight_kg;
        changed = true;
      }
      if (next.tetanus_last_dose) {
        if (!nextOrders.tetanus_last_dose || isValidFourDigitYearDate(nextOrders.tetanus_last_dose)) {
          delete next.tetanus_last_dose;
          changed = true;
        }
      }
      if (changed) {
        if (Object.keys(next).length === 0) {
          setError('');
        } else {
          setError(`Required: ${Object.values(next).join(' • ')}`);
        }
        return next;
      }
      return errs;
    });
  };

  const handleTreatmentPlanChange = (plan: string) => {
    setTreatmentPlan(plan);
    if (plan && fieldErrors.treatment_plan) {
      setFieldErrors((errs) => {
        const next = { ...errs };
        delete next.treatment_plan;
        if (Object.keys(next).length === 0) {
          setError('');
        } else {
          setError(`Required: ${Object.values(next).join(' • ')}`);
        }
        return next;
      });
    }
  };

  const handleReassessmentDecisionChange = (
    decision: 'continue' | 'modify' | 'discontinue' | 'no_injection_required' | ''
  ) => {
    const lastPrev = previousConsultations.length > 0 ? previousConsultations[previousConsultations.length - 1] : null;
    setFormData((prev) => {
      let next: TreatmentFormData = { ...prev, reassessment_decision: decision };

      if ((decision === 'continue' || decision === 'modify') && lastPrev) {
        const prevCat = (lastPrev.exposure_category || prev.exposure_category) as 'I' | 'II' | 'III' | '';
        const prevOrders = normalizeProphylaxisOrders(lastPrev.prophylaxis_orders);
        next = {
          ...next,
          exposure_category: prevCat,
          chief_complaints: prev.chief_complaints || lastPrev.chief_complaints || 'Returned for continuation of pending treatment',
          diagnosis: prev.diagnosis || lastPrev.diagnosis || '',
          prescribed_vaccine_type: prevCat === 'I' ? '' : (lastPrev.prescribed_vaccine_type || ''),
          medication_treatment: prevCat === 'I'
            ? 'No PEP vaccine prescribed'
            : (lastPrev.prescribed_vaccine_type || lastPrev.medication_treatment || ''),
          prophylaxis_orders: prevOrders,
        };
      } else if (decision === 'discontinue' || decision === 'no_injection_required') {
        next = {
          ...next,
          chief_complaints: prev.chief_complaints || 'Returned for reassessment — no injection required',
          prescribed_vaccine_type: '',
          medication_treatment: decision === 'discontinue'
            ? 'Previous prescription discontinued upon reassessment'
            : 'No injection required upon reassessment',
          prophylaxis_orders: {
            ...prev.prophylaxis_orders,
            tetanus_category: 'up_to_date',
            tetanus_vaccine: 'none',
            tetanus_passive: 'none',
            rig: 'none',
          },
        };
      }

      saveDraftSnapshot(next);
      return next;
    });

    if (fieldErrors.reassessment_decision && decision) {
      setFieldErrors((errs) => {
        const next = { ...errs };
        delete next.reassessment_decision;
        if (decision === 'continue') {
          delete next.reassessment_notes;
        }
        if (decision === 'discontinue' || decision === 'no_injection_required') {
          delete next.tetanus_category;
          delete next.tetanus_passive;
          delete next.tetanus_vaccine;
          delete next.rig_weight_kg;
          delete next.rig_indication;
        }
        if (Object.keys(next).length === 0) {
          setError('');
        } else {
          setError(`Required: ${Object.values(next).join(' • ')}`);
        }
        return next;
      });
    }
  };

  const handleSaveAddendum = async () => {
    const patientId = entry?.patient?.patient_id || entry?.patient?.id;
    if (!patientId || !addendumNote.trim()) return;

    setSavingAddendum(true);
    setAddendumSuccess('');
    setError('');

    try {
      const biteId = entry?.bite_id || entry?.incident?.bite_id || entry?.bite_incident?.bite_id || entry?.biteIncident?.bite_id || null;
      if (!biteId) {
        setError('Select a bite episode before adding a clinical note.');
        return;
      }
      const data = await submitAddendumNote(patientId, addendumNote.trim(), biteId);
      setAddendumSuccess('Clinical addendum recorded successfully.');
      setAddendumNote('');
      if (data?.treatment_record) {
        setExistingRecord(data.treatment_record);
        populateFormFromRecord(data.treatment_record);
      }
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to save clinical addendum note');
    } finally {
      setSavingAddendum(false);
    }
  };

  // ─── Referral Handlers ─────────────────────────────────────────────────────
  const handleToggleReferral = (enabled: boolean) => {
    setFormData((prev) => {
      const next: TreatmentFormData = {
        ...prev,
        is_referral: enabled,
        transfer_date: prev.transfer_date || getManilaCurrentDateTime().date,
      };
      saveDraftSnapshot(next);
      return next;
    });

    if (enabled) {
      // Clear stale prescription/prophylaxis errors since treatment orders are hidden while referring out
      setFieldErrors((errs) => {
        const prescriptionKeys = [
          'prescribed_vaccine_type',
          'tetanus_category',
          'tetanus_passive',
          'tetanus_notes',
          'tetanus_vaccine',
          'rig_weight_kg',
          'tetanus_last_dose',
        ];
        const hasAny = prescriptionKeys.some((k) => Boolean(errs[k]));
        if (!hasAny) return errs;
        const next = { ...errs };
        prescriptionKeys.forEach((k) => delete next[k]);
        if (Object.keys(next).length === 0) {
          setError('');
        } else {
          setError(`Required: ${Object.values(next).join(' • ')}`);
        }
        return next;
      });
    } else {
      setFieldErrors((errs) => {
        const hasReferralErrors = Boolean(errs.transferred_to_facility || errs.transfer_reason);
        if (!hasReferralErrors) {
          if (Object.keys(errs).length === 0) {
            setError('');
          }
          return errs;
        }
        const next = { ...errs };
        delete next.transferred_to_facility;
        delete next.transfer_reason;
        if (Object.keys(next).length === 0) {
          setError('');
        } else {
          setError(`Required: ${Object.values(next).join(' • ')}`);
        }
        return next;
      });
    }
  };

  const handleSelectFacility = (facility: string) => {
    setFormData((prev) => {
      const next: TreatmentFormData = {
        ...prev,
        transferred_to_facility: facility,
      };
      saveDraftSnapshot(next);
      return next;
    });
    if (fieldErrors.transferred_to_facility) {
      setFieldErrors((errs) => {
        const next = { ...errs };
        delete next.transferred_to_facility;
        return next;
      });
    }
  };

  const handleSelectReason = (reason: string) => {
    setFormData((prev) => {
      const current = prev.transfer_reason?.trim() || '';
      let nextReason: string;
      if (current.includes(reason)) {
        // Toggle off: remove the selected reason line while preserving other reasons & manual notes
        nextReason = current
          .split('\n')
          .map((line) => {
            const cleaned = line.replace(/^\s*[•\-]\s*/, '').trim();
            if (cleaned === reason) return '';
            if (line.includes(reason)) {
              return line.replace(reason, '').replace(/^\s*[•\-]\s*$/, '').trim();
            }
            return line;
          })
          .filter((line) => line.trim() !== '')
          .join('\n');
      } else {
        nextReason = current ? `${current}\n• ${reason}` : `• ${reason}`;
      }
      const next: TreatmentFormData = {
        ...prev,
        transfer_reason: nextReason,
      };
      saveDraftSnapshot(next);
      return next;
    });
  };

  const handleOpenPrintSlip = () => {
    setTransferSlipOpen(true);
  };

  const handleSaveReferral = async (printAfter: boolean = true) => {
    if (!formData.transferred_to_facility || !formData.transferred_to_facility.trim()) {
      setFieldErrors((prev) => ({
        ...prev,
        transferred_to_facility: 'Please specify the receiving hospital or health facility.',
      }));
      setError('Please specify the receiving hospital or health facility before saving referral slip.');
      scrollToFirstError('field-transferred_to_facility');
      return;
    }

    setError('');
    setFieldErrors((prev) => {
      if (!prev.transferred_to_facility) return prev;
      const next = { ...prev };
      delete next.transferred_to_facility;
      return next;
    });

    // Save referral details to the local draft only — do NOT submit the
    // treatment record or alter patient case / queue status until the doctor
    // explicitly finalizes the referral via "Complete Referral".
    const nextData: TreatmentFormData = {
      ...formData,
      is_referral: true,
      transferred_to_facility: formData.transferred_to_facility.trim(),
      transfer_date: formData.transfer_date || getManilaCurrentDateTime().date,
    };
    setFormData(nextData);
    saveDraftSnapshot(nextData);

    if (printAfter) {
      setTransferSlipOpen(true);
    }
  };

  const handleCompleteReferral = async () => {
    const newFieldErrors: Record<string, string> = {};

    if (!formData.transferred_to_facility || !formData.transferred_to_facility.trim()) {
      newFieldErrors.transferred_to_facility = 'Please specify the receiving hospital or health facility.';
    }

    const currentPlace = resolveCurrentPlace();

    if (isFieldRequired('bite_site')) {
      if (expLoc.useManual) {
        if (!expLoc.manualMun.trim() || !expLoc.manualBrgy.trim()) {
          newFieldErrors.place_of_exposure = 'Please enter both Municipality and Barangay for Place of Exposure.';
        }
      } else {
        if (!expLoc.municipality || !expLoc.barangay) {
          if (!formData.place_of_exposure || !formData.place_of_exposure.trim()) {
            newFieldErrors.place_of_exposure = 'Please select both Municipality and Barangay for Place of Exposure.';
          }
        }
      }
      if (!newFieldErrors.place_of_exposure && !currentPlace) {
        newFieldErrors.place_of_exposure = 'Place of exposure is required.';
      }
    }

    if (!formData.animal_type) {
      newFieldErrors.animal_type = 'Please select Animal Species.';
    } else if (formData.animal_type === 'other' && !formData.animal_type_other.trim()) {
      newFieldErrors.animal_type_other = 'Please specify the other animal.';
    }
    if (showAnimalStatus && isAnimalStatusRequired && !formData.animal_status) {
      newFieldErrors.animal_status = 'Please select Animal Ownership.';
    }
    if (showAnimalAvailable && isAnimalAvailableRequired && !formData.animal_available) {
      newFieldErrors.animal_available = 'Please indicate if the animal is available for observation.';
    }
    if (showAnimalCondition && isAnimalConditionRequired && !formData.animal_condition) {
      newFieldErrors.animal_condition = 'Please select Animal Condition.';
    }

    if (Object.keys(newFieldErrors).length > 0) {
      setFieldErrors((prev) => ({ ...prev, ...newFieldErrors }));
      setError(`Required: ${Object.values(newFieldErrors).join(' • ')}`);
      if (newFieldErrors.animal_type) {
        scrollToFirstError('animal_type');
      } else if (newFieldErrors.animal_type_other) {
        scrollToFirstError('animal_type_other');
      } else if (newFieldErrors.animal_status) {
        scrollToFirstError('animal_status');
      } else if (newFieldErrors.animal_available) {
        scrollToFirstError('animal_available');
      } else if (newFieldErrors.animal_condition) {
        scrollToFirstError('animal_condition');
      } else if (newFieldErrors.place_of_exposure) {
        scrollToFirstError('place_of_exposure');
      } else if (newFieldErrors.transferred_to_facility) {
        scrollToFirstError('transferred_to_facility');
      }
      return;
    }

    setSaving(true);
    setError('');

    try {
      const patientId = entry.patient.patient_id || entry.patient.id;
      const effectiveCategory = formData.exposure_category || selectedIncident?.exposure_category || 'II';
      const facilityName = (formData.transferred_to_facility || '').trim();
      const transferReason = formData.transfer_reason?.trim() || 'For further evaluation and management.';
      const effectiveDate = formData.transfer_date || getManilaCurrentDateTime().date;
      const chiefNotes = formData.chief_complaints?.trim() || formData.diagnosis?.trim() || `Referred to ${facilityName}`;

      const activeConsultationTypes = Object.keys(formData.consultation_types).filter(
        (key) => formData.consultation_types[key as keyof typeof formData.consultation_types]
      );
      if (activeConsultationTypes.length === 0) {
        activeConsultationTypes.push('injury');
      }

      const payload: TreatmentRecordPayload = {
        patient_id: patientId,
        queue_id: entry.queue_id || null,
        bite_id: entry.bite_id || entry.incident?.bite_id || entry.bite_incident?.bite_id || entry.biteIncident?.bite_id || null,
        nature_of_visit: formData.nature_of_visit || 'new_consultation',
        consultation_types: activeConsultationTypes,
        chief_complaints: chiefNotes,
        diagnosis: formData.diagnosis || 'Animal bite exposure - referred out',
        exposure_category: effectiveCategory,
        place_of_exposure: currentPlace || null,
        bite_place: currentPlace || null,
        new_bite_place: currentPlace || null,
        animal_type: formData.animal_type || null,
        animal_type_other: formData.animal_type === 'other' ? (formData.animal_type_other.trim() || null) : null,
        animal_type_others: formData.animal_type === 'other' ? (formData.animal_type_other.trim() || null) : null,
        ...(showAnimalStatus ? { animal_status: formData.animal_status || null } : {}),
        ...(showAnimalAvailable ? { animal_available: formData.animal_available || null } : {}),
        ...(showAnimalCondition ? { animal_condition: formData.animal_condition || null } : {}),
        icd_code: formData.icd_code.trim() || null,
        treatment_plan: 'no_vaccine',
        prescribed_vaccine_type: null,
        medication_treatment: `Transferred/Referred to ${facilityName}`,
        transferred_to_facility: facilityName,
        transfer_reason: transferReason,
        transfer_date: effectiveDate,
        is_referral: true,
        complete_referral: true,
        consultation_date: formData.date_of_consultation || getManilaCurrentDateTime().date,
        consultation_time: formData.consultation_time || getManilaCurrentDateTime().time,
        mode_of_transaction: 'referral',
        referred_from: null,
        referred_to: facilityName,
        reason_for_referral: transferReason,
        actions_taken: `Transferred/Referred to ${facilityName} (${transferReason})`,
        outcome: 'Transferred/Referred',
        laboratory_findings: formData.laboratory_findings || '',
        performed_lab_test: formData.performed_lab_test || '',
        provider_name: formData.name_of_provider || currentUserName || null,
        attending_provider: formData.name_of_attending_provider,
        referred_by: formData.referred_by,
        prophylaxis_orders: {
          ...formData.prophylaxis_orders,
          tetanus_category: 'not_indicated',
          tetanus_vaccine: 'none',
          tetanus_passive: 'none',
          rig: 'none',
        },
      };

      const res = await submitTreatmentRecord(payload);
      window.dispatchEvent(new Event('exposure-category-saved'));

      setHasExistingRecord(true);
      setIsEditing(false);
      if (res?.treatment_record) {
        setExistingRecord({
          ...res.treatment_record,
          outcome: 'Transferred/Referred',
          exposure_category: effectiveCategory,
          animal_type: formData.animal_type,
          animal_type_other: formData.animal_type === 'other' ? formData.animal_type_other.trim() : '',
          animal_status: formData.animal_status,
          animal_available: formData.animal_available,
          animal_condition: formData.animal_condition,
          icd_code: formData.icd_code.trim(),
        });
      }

      draft.clearDraft();
      onSave({ ...(res || {}), is_referral_completed: true });
      if (!inline) {
        onClose();
      }
    } catch (err: any) {
      const serverErrors = err.response?.data?.errors;
      if (serverErrors && typeof serverErrors === 'object') {
        const mappedErrors: Record<string, string> = {};
        for (const [key, msgs] of Object.entries(serverErrors)) {
          const targetKey = key === 'animal_type_others' ? 'animal_type_other' : key;
          if (Array.isArray(msgs) && msgs.length > 0) {
            mappedErrors[targetKey] = String(msgs[0]);
          } else if (typeof msgs === 'string') {
            mappedErrors[targetKey] = msgs;
          }
        }
        setFieldErrors((prev) => ({ ...prev, ...mappedErrors }));
      }
      setError(err.response?.data?.message || 'Failed to complete referral');
      console.error('Complete referral save failed (422):', err.response?.data || err);
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async () => {
    const newFieldErrors: Record<string, string> = {};

    const hasConsultationType = Object.values(formData.consultation_types).some((v) => v);
    if (!hasConsultationType) {
      if (shouldHideConsultationType) {
        formData.consultation_types.injury = true;
      } else {
        newFieldErrors.consultation_types = 'Please select at least one Type of Consultation';
      }
    }

    if (!formData.exposure_category) {
      newFieldErrors.exposure_category = 'Please select Exposure Category';
    } else if (formData.exposure_category === 'I' && formData.prescribed_vaccine_type) {
      newFieldErrors.prescribed_vaccine_type = 'Category I exposures do not require Rabies PEP vaccination.';
    }

    // Validate Place of Exposure (Required: Municipality and Barangay)
    const currentPlace = resolveCurrentPlace();

    if (isFieldRequired('bite_site')) {
      if (expLoc.useManual) {
        if (!expLoc.manualMun.trim() || !expLoc.manualBrgy.trim()) {
          newFieldErrors.place_of_exposure = 'Please enter both Municipality and Barangay for Place of Exposure.';
        }
      } else {
        if (!expLoc.municipality || !expLoc.barangay) {
          if (!formData.place_of_exposure || !formData.place_of_exposure.trim()) {
            newFieldErrors.place_of_exposure = 'Please select both Municipality and Barangay for Place of Exposure.';
          }
        }
      }
      if (!newFieldErrors.place_of_exposure && !currentPlace) {
        newFieldErrors.place_of_exposure = 'Place of exposure is required.';
      }
    }

    if (!formData.animal_type) {
      newFieldErrors.animal_type = 'Please select Animal Species.';
    } else if (formData.animal_type === 'other' && !formData.animal_type_other.trim()) {
      newFieldErrors.animal_type_other = 'Please specify the other animal.';
    }
    if (showAnimalStatus && isAnimalStatusRequired && !formData.animal_status) {
      newFieldErrors.animal_status = 'Please select Animal Ownership.';
    }
    if (showAnimalAvailable && isAnimalAvailableRequired && !formData.animal_available) {
      newFieldErrors.animal_available = 'Please indicate if the animal is available for observation.';
    }
    if (showAnimalCondition && isAnimalConditionRequired && !formData.animal_condition) {
      newFieldErrors.animal_condition = 'Please select Animal Condition.';
    }

    if (!formData.chief_complaints.trim()) {
      newFieldErrors.chief_complaints = 'Please enter Chief Complaints';
    }

    if (formData.is_referral && !isReferralCompleted) {
      if (!formData.transferred_to_facility || !formData.transferred_to_facility.trim()) {
        newFieldErrors.transferred_to_facility = 'Please specify the receiving hospital or health facility.';
      }
    }

    const isReferralOut = Boolean(formData.is_referral || isReferralCompleted);

    if (!isReferralOut && requiresReExposureDecision && !treatmentPlan) {
      newFieldErrors.treatment_plan = 'Please select a Doctor treatment decision.';
    }

    const isNoInjectionReassessment =
      isPendingTreatmentReassessment &&
      (formData.reassessment_decision === 'discontinue' || formData.reassessment_decision === 'no_injection_required');

    const skipPrescriptionOrders = isNoInjectionReassessment || isReferralOut;

    if (isPendingTreatmentReassessment) {
      if (!formData.reassessment_decision) {
        newFieldErrors.reassessment_decision = 'Please select a Doctor Reassessment decision for the returning patient.';
      } else if (
        ['modify', 'discontinue', 'no_injection_required'].includes(formData.reassessment_decision) &&
        !formData.reassessment_notes?.trim()
      ) {
        newFieldErrors.reassessment_notes = 'Please provide the clinical reason for modifying, discontinuing, or determining no injection is required.';
      }
    }

    // Prescribed PEP Vaccine Validation — mandatory for Category II & III exposures (unless referred out or no-injection reassessment)
    if (!skipPrescriptionOrders) {
      const isCat2Or3 = formData.exposure_category === 'II' || formData.exposure_category === 'III';
      if (isCat2Or3) {
        if (!formData.prescribed_vaccine_type || !formData.prescribed_vaccine_type.trim() || formData.prescribed_vaccine_type === 'none') {
          newFieldErrors.prescribed_vaccine_type = `Prescribed PEP Vaccine is required for Category ${formData.exposure_category} exposures.`;
        }
      } else if (
        isSectionEnabled('treatment_section_enabled') &&
        isFieldRequired('treatment_given') &&
        formData.exposure_category !== 'I'
      ) {
        if (!formData.prescribed_vaccine_type && !formData.medication_treatment?.trim()) {
          newFieldErrors.prescribed_vaccine_type = 'Please prescribe a PEP vaccine or medication treatment.';
        }
      }
    }

    // Tetanus Prophylaxis Order Validation
    const pOrders = formData.prophylaxis_orders;
    const tetanusCat = isReferralOut
      ? 'not_indicated'
      : isNoInjectionReassessment
        ? 'up_to_date'
        : (pOrders?.tetanus_category || getTetanusCategoryFromOrders(pOrders));

    if (!skipPrescriptionOrders) {
      if (!tetanusCat) {
        newFieldErrors.tetanus_category = 'Please select the tetanus prophylaxis assessment.';
      } else if (tetanusCat === 'ats') {
        if (!pOrders.tetanus_passive || pOrders.tetanus_passive === 'none') {
          newFieldErrors.tetanus_passive = 'Please select an available ATS product.';
        }
        if (!pOrders.notes?.trim()) {
          newFieldErrors.tetanus_notes = 'ATS requires product-specific dose and precaution instructions from the doctor.';
        }
      } else if (tetanusCat === 'tt') {
        if (!pOrders.tetanus_vaccine || pOrders.tetanus_vaccine === 'none') {
          newFieldErrors.tetanus_vaccine = 'Please select an available TT vaccine product.';
        }
      } else if (tetanusCat === 'ats_tt') {
        if (!pOrders.tetanus_passive || pOrders.tetanus_passive === 'none') {
          newFieldErrors.tetanus_passive = 'Please select an available ATS product.';
        }
        if (!pOrders.tetanus_vaccine || pOrders.tetanus_vaccine === 'none') {
          newFieldErrors.tetanus_vaccine = 'Please select an available TT vaccine product.';
        }
        if (!pOrders.notes?.trim()) {
          newFieldErrors.tetanus_notes = 'ATS requires product-specific dose and precaution instructions from the doctor.';
        }
      }
    }

    if (!skipPrescriptionOrders && pOrders?.rig && pOrders.rig !== 'none') {
      const weight = Number(pOrders.rig_weight_kg);
      if (!Number.isFinite(weight) || weight <= 0 || weight > 700) {
        newFieldErrors.rig_weight_kg = 'Confirm the recorded weight or enter a verified weight for RIG.';
      }

    }

    // Validate Tetanus Last Dose (if entered, must have exactly 4-digit year and be a valid date)
    if (!skipPrescriptionOrders && pOrders?.tetanus_last_dose && pOrders.tetanus_last_dose.trim()) {
      const lastDoseVal = pOrders.tetanus_last_dose.trim();
      const parts = lastDoseVal.split('-');
      const yearStr = parts[0] || '';
      const yearNum = parseInt(yearStr, 10);
      const todayStr = getManilaCurrentDateTime().date;

      if (
        yearStr.length !== 4 ||
        isNaN(yearNum) ||
        yearNum < 1000 ||
        yearNum > 9999 ||
        !isValidFourDigitYearDate(lastDoseVal)
      ) {
        newFieldErrors.tetanus_last_dose = 'Please enter a valid 4-digit year.';
      } else if (lastDoseVal > todayStr) {
        newFieldErrors.tetanus_last_dose = 'Last tetanus dose cannot be a future date.';
      }
    }

    setFieldErrors(newFieldErrors);

    if (Object.keys(newFieldErrors).length > 0) {
      const errorList = Object.values(newFieldErrors);
      setError(`Required: ${errorList.join(' • ')}`);

      const fieldOrder = shouldHideConsultationType
        ? ['animal_type', 'animal_type_other', 'animal_status', 'animal_available', 'animal_condition', 'exposure_category', 'chief_complaints', 'transferred_to_facility', 'reassessment_decision', 'reassessment_notes', 'treatment_plan', 'place_of_exposure', 'prescribed_vaccine_type', 'tetanus_category', 'tetanus_passive', 'tetanus_notes', 'tetanus_vaccine', 'rig_weight_kg', 'tetanus_last_dose']
        : ['consultation_types', 'animal_type', 'animal_type_other', 'animal_status', 'animal_available', 'animal_condition', 'exposure_category', 'chief_complaints', 'transferred_to_facility', 'reassessment_decision', 'reassessment_notes', 'treatment_plan', 'place_of_exposure', 'prescribed_vaccine_type', 'tetanus_category', 'tetanus_passive', 'tetanus_notes', 'tetanus_vaccine', 'rig_weight_kg', 'tetanus_last_dose'];
      const firstErrorKey = fieldOrder.find((key) => newFieldErrors[key]);

      if (firstErrorKey) {
        scrollToFirstError(firstErrorKey);
      }
      return;
    }

    setError('');
    setSaving(true);

    try {
      const patientId = entry.patient.patient_id || entry.patient.id;
      const payload: TreatmentRecordPayload = {
        exposure_category: formData.exposure_category,
        patient_id: patientId,
        queue_id: entry.queue_id || null,
        bite_id: entry.bite_id || entry.incident?.bite_id || entry.bite_incident?.bite_id || entry.biteIncident?.bite_id || null,
        place_of_exposure: currentPlace || null,
        bite_place: currentPlace || null,
        new_bite_place: currentPlace || null,
        animal_type: formData.animal_type || null,
        animal_type_other: formData.animal_type === 'other' ? (formData.animal_type_other.trim() || null) : null,
        animal_type_others: formData.animal_type === 'other' ? (formData.animal_type_other.trim() || null) : null,
        ...(showAnimalStatus ? { animal_status: formData.animal_status || null } : {}),
        ...(showAnimalAvailable ? { animal_available: formData.animal_available || null } : {}),
        ...(showAnimalCondition ? { animal_condition: formData.animal_condition || null } : {}),
        icd_code: formData.icd_code.trim() || null,
        treatment_plan: (formData.exposure_category === 'I' || skipPrescriptionOrders) ? 'no_vaccine' : (treatmentPlan || null),
        reassessment_decision: formData.reassessment_decision || null,
        reassessment_notes: formData.reassessment_notes?.trim() || null,
        consultation_date: formData.date_of_consultation,
        consultation_time: formData.consultation_time,
        mode_of_transaction: formData.mode_of_transaction || 'walk-in',
        referred_from: existingRecord?.referred_from || null,
        referred_to:
          formData.mode_of_transaction === 'referral'
            ? formData.referred_to || 'Tagoloan Rural Health Unit (RHU) / ABTC'
            : null,
        pertinent_history: existingRecord?.pertinent_history ?? null,
        reason_for_referral: existingRecord?.reason_for_referral ?? null,
        actions_taken: existingRecord?.actions_taken ?? null,
        blood_pressure: formData.blood_pressure || null,
        temperature: formData.temperature || null,
        height: formData.height || null,
        weight: formData.weight || null,
        nature_of_visit: formData.nature_of_visit || null,
        consultation_types: Object.keys(formData.consultation_types).filter(
          (key) => formData.consultation_types[key as keyof typeof formData.consultation_types]
        ),
        chief_complaints: formData.chief_complaints,
        diagnosis: formData.diagnosis,
        medication_treatment: isReferralOut
          ? (formData.transferred_to_facility?.trim()
              ? `Transferred/Referred to ${formData.transferred_to_facility.trim()}`
              : 'Transferred/Referred')
          : (formData.exposure_category === 'I' ? 'No PEP vaccine prescribed' : formData.medication_treatment),
        prescribed_vaccine_type: (formData.exposure_category === 'I' || skipPrescriptionOrders) ? null : (formData.prescribed_vaccine_type || null),
        prophylaxis_orders: {
          ...formData.prophylaxis_orders,
          tetanus_category: tetanusCat,
          notes: (!skipPrescriptionOrders && (tetanusCat === 'ats' || tetanusCat === 'ats_tt') && !formData.prophylaxis_orders?.notes?.trim())
            ? 'ATS 1500 IU IM after negative skin test'
            : (skipPrescriptionOrders ? '' : (formData.prophylaxis_orders?.notes || '')),
          ...(skipPrescriptionOrders ? { tetanus_vaccine: 'none', tetanus_passive: 'none', rig: 'none' } : {}),
        },
        laboratory_findings: formData.laboratory_findings,
        performed_lab_test: formData.performed_lab_test,
        provider_name: formData.name_of_provider || currentUserName || null,
        attending_provider: formData.name_of_attending_provider,
        referred_by: formData.referred_by,
        transferred_to_facility: formData.is_referral ? formData.transferred_to_facility : null,
        transfer_reason: formData.is_referral ? formData.transfer_reason : null,
        transfer_date: formData.is_referral ? formData.transfer_date : null,
        is_referral: formData.is_referral,
        complete_referral: false,
        outcome: (formData.is_referral && formData.transferred_to_facility && !formData.transferred_to_facility.toLowerCase().includes('tagoloan rural health unit'))
          ? 'Transferred/Referred'
          : (existingRecord?.outcome || null),
      };

      const res = await submitTreatmentRecord(payload);
      window.dispatchEvent(new Event('exposure-category-saved'));

      setHasExistingRecord(true);
      setIsEditing(false);
      if (res?.treatment_record) {
        setExistingRecord({
          ...res.treatment_record,
          exposure_category: formData.exposure_category,
          animal_type: formData.animal_type,
          animal_type_other: formData.animal_type === 'other' ? formData.animal_type_other.trim() : '',
          animal_status: formData.animal_status,
          animal_available: formData.animal_available,
          animal_condition: formData.animal_condition,
          icd_code: formData.icd_code.trim(),
        });
      }

      draft.clearDraft();
      onSave(res);
      if (!inline) {
        onClose();
      }
    } catch (err: any) {
      const serverErrors = err.response?.data?.errors;
      if (serverErrors && typeof serverErrors === 'object') {
        const mappedErrors: Record<string, string> = {};
        for (const [key, msgs] of Object.entries(serverErrors)) {
          const targetKey = key === 'animal_type_others' ? 'animal_type_other' : key;
          if (Array.isArray(msgs) && msgs.length > 0) {
            mappedErrors[targetKey] = String(msgs[0]);
          } else if (typeof msgs === 'string') {
            mappedErrors[targetKey] = msgs;
          }
        }
        if (serverErrors.prophylaxis && String(serverErrors.prophylaxis).includes('ATS requires')) {
          mappedErrors.tetanus_notes = String(serverErrors.prophylaxis[0] || serverErrors.prophylaxis);
        }
        setFieldErrors((prev) => ({ ...prev, ...mappedErrors }));
      }
      const msg = err.response?.data?.message || 'Failed to save treatment record';
      setError(msg);
      console.error('Treatment record save failed (422):', err.response?.data || err);
    } finally {
      setSaving(false);
    }
  };

  const handleCancelEdit = () => {
    if (existingRecord) {
      populateFormFromRecord(existingRecord);
    }
    setIsEditing(false);
  };

  return {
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
    setTreatmentPlan: handleTreatmentPlanChange,
    episodeHistory,
    patientReportedIntake,
    previousConsultations,
    isPendingTreatmentReassessment,
    pendingTreatmentSummary,
    checkedDiagnoses,
    checkedHistory,
    fieldErrors,
    touchedFields,
    isCategory1: formData.exposure_category === 'I',
    isFormDisabled,
    isNatureOfVisitAutomatic,
    shouldHideConsultationType,
    isVitalsReadOnly: !hasExistingRecord &&
      existingRecord?.status === 'scheduled' &&
      !existingRecord?.chief_complaints,
    handleFieldChange,
    handleIcdCodeChange,
    handleCheckboxChange,
    handleFieldBlur,
    toggleDiagnosis,
    handleClearDiagnoses,
    toggleHistory,
    handlePrescribedVaccineChange,
    handleProphylaxisChange,
    handleReassessmentDecisionChange,
    handleSaveAddendum,
    handleSubmit,
    handleCancelEdit,
    draftStatus: draft.status,
    draftSavedAt: draft.savedAt,
    // Referral fields & actions
    transferSlipOpen,
    setTransferSlipOpen,
    isReferralCompleted,
    handleToggleReferral,
    handleSelectFacility,
    handleSelectReason,
    handleOpenPrintSlip,
    handleSaveReferral,
    handleCompleteReferral,
    // Place of Exposure location state & handlers
    expLoc,
    purok,
    setPurok,
    handleClearPlaceOfExposureError,
    // Dynamic clinic module config
    isFieldVisible,
    isFieldRequired,
    isSectionEnabled,
    showAnimalStatus,
    isAnimalStatusRequired,
    showAnimalAvailable,
    isAnimalAvailableRequired,
    showAnimalCondition,
    isAnimalConditionRequired,
  };
}
