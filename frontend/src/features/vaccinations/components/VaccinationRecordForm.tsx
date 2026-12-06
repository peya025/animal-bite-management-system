import { useEffect, useMemo, useRef, useState } from 'react';
import { useSavedForm2Assessment } from '../hooks/useSavedExposureCategory';
import ProphylaxisAdministrationSection from './ProphylaxisAdministrationSection';
import { buildIcd10Options, suggestIcd10FromExposure } from '../../../shared/constants/icd10Codes';
import { SearchableSelect } from '../../../components/forms/SearchableSelect';
import './VaccinationRecordForm.css';
import type { ProphylaxisRecord } from './ProphylaxisAdministrationSection';
import type { ProphylaxisAdministration, ProphylaxisPresetSpec, ProphylaxisStock } from '../../../shared/types/prophylaxis';
import { isProphylaxisInventoryName } from '../../../shared/types/prophylaxis';
import SignatureImage from '../../../shared/components/SignatureImage';
import FormModal from '../../../components/forms/FormModal';
import api from '../../../shared/services/api';
import { useAuth } from '../../../shared/contexts/AuthContext';
import { formatPhilHealthNumber } from '../../../shared/utils';
import { isValidFourDigitYearDate } from '../../../shared/utils/date';
import { useClinicModuleConfig } from '../../../hooks/useClinicModuleConfig';
import {
  getNextFifoBatch,
  getVaccineNames,
  getVaccinePresets,
} from '../../inventory/services/vaccineInventoryService';
import type { VaccineTypePreset } from '../../inventory/types';
import DohTransferSlipModal from './DohTransferSlipModal';
import { useFormDraft } from '../../../shared/hooks/useFormDraft';
import DraftStatusBadge from '../../../shared/components/DraftStatusBadge';
import {
  SegmentedControl,
  SearchableMultiSelect,
  FormSection,
  DoseCard,
  DoseRow,
} from './form3';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  LockIcon,
  AlertCircleIcon,
  CheckmarkCircle02Icon,
} from '@hugeicons/core-free-icons';

const BORDER_RADIUS = 8;

const MODE_OF_EXPOSURE_CHIPS = [
  { key: 'nibbling_uncovered', label: 'Saliva or licking on intact skin' },
  { key: 'nibbling_wounded', label: 'Saliva or licking on broken skin' },
  { key: 'scratch_abrasion', label: 'Scratch or abrasion' },
  { key: 'transdermal_bite', label: 'Transdermal bite' },
  { key: 'handling_ingestion', label: 'Handling or ingestion of raw animal tissue' },
] as const;

const BODY_PART_CHIPS = [
  { key: 'head_neck', label: 'Head and neck' },
  { key: 'upper_extremities', label: 'Upper extremities (arm or hand)' },
  { key: 'lower_extremities', label: 'Lower extremities (leg or foot)' },
  { key: 'trunk_torso', label: 'Trunk or torso' },
  { key: 'multiple_sites', label: 'Multiple sites' },
  { key: 'na_ingestion', label: 'Not applicable for ingestion or handling' },
] as const;

export function cleanPurok(val: string): string {
  if (!val) return '';
  let cleaned = val.trim().replace(/\s+/g, ' ');
  cleaned = cleaned.replace(/\b(purok|zone|sitio|block|blk|street|st|phase|prk)\b/gi, (match) => {
    return match.charAt(0).toUpperCase() + match.slice(1).toLowerCase();
  });
  return cleaned;
}

const FORM3_ANIMAL_SPECIES_OPTIONS = [
  { value: 'dog', label: 'Dog' },
  { value: 'cat', label: 'Cat' },
  { value: 'other', label: 'Other' },
] as const;

type ApiError = {
  response?: {
    data?: {
      message?: string;
      errors?: Record<string, string[]>;
    };
  };
};

interface VaccinationRecordFormProps {
  open: boolean;
  entry: any;
  onClose: () => void;
  onSave: (data?: any) => void;
  readOnly?: boolean;
  inline?: boolean;
}

interface TreatmentFormData {
  date: string;
  registry_no: string;
  hospital_no: string;
  referred_by: string;
  philhealth_pin: string;
  philhealth_type: 'member' | 'dependent' | '';
  patient_name: string;
  age: string;
  date_of_birth: string;
  address: string;
  sex: 'male' | 'female' | '';
  date_of_exposure: string;
  date_treatment_started: string;
  place_of_exposure: string;
  mode_of_exposure: Record<string, boolean>;
  body_part_affected: Record<string, boolean>;
  body_part_affected_text: string;
  animal_type: string;
  animal_type_other: string;
  animal_status: 'owned' | 'stray' | 'unknown' | '';
  animal_available: 'yes' | 'no' | 'unknown' | '';
  animal_condition: 'healthy' | 'sick' | 'died' | 'unknown' | '';
  past_history_bite: 'yes' | 'no' | 'unsure' | '';
  past_bite_dates: string;
  pep_completed: 'completed' | 'incomplete' | 'none' | 'unsure' | 'yes' | 'no' | '';
}

interface VaccinationDose {
  period: string;
  route: 'ID' | 'IM' | '';
  date: string;
  scheduled_date?: string;
  ideal_date?: string;
  schedule_drift_days?: number;
  schedule_adjustment_reason?: string;
  given_by: string;
  license_no?: string;
  signature: string;
  signature_path?: string;
  treatment_id?: number;
  vaccine_type: string;
  inventory_units_used: string;
  batch_number: string;
  expiration_date?: string;
  available_stock?: number;
  is_open_vial?: boolean;
  next_dose_index?: number;
  total_doses?: number;
  inventory_linked: boolean;
  is_completed?: boolean;
  is_external?: boolean;
  external_facility_name?: string;
}

interface ExistingVaccinationRecord {
  treatment_id: number;
  dose_number: number;
  status?: string | null;
  route?: 'ID' | 'IM' | null;
  treatment_date?: string | null;
  scheduled_date?: string | null;
  vaccine_brand?: string | null;
  vaccine_generic?: string | null;
  batch_no?: string | null;
  expiration_date?: string | null;
  inventory_id?: number | null;
  inventory_units_used?: number | null;
  signature?: string | null;
  remarks?: string | null;
  administration_notes?: string | null;
  inventory?: {
    doses_per_vial?: number | null;
  } | null;
  administered_by?: {
    id?: number;
    name?: string | null;
    professional_license_no?: string | null;
    signature_path?: string | null;
  } | number | null;
  administeredBy?: {
    id?: number;
    name?: string | null;
    professional_license_no?: string | null;
    signature_path?: string | null;
  } | null;
  is_external?: boolean;
  external_facility_name?: string | null;
}



const PERIOD_TO_DOSE_NUMBER: Record<string, number> = {
  'Day 0': 0,
  'Day 3': 3,
  'Day 7': 7,
  'Day 28': 28,
  'Booster 1': 90,
  'Booster 2': 365,
};

const DOSE_NUMBER_TO_PERIOD: Record<number, string> = Object.fromEntries(
  Object.entries(PERIOD_TO_DOSE_NUMBER).map(([period, value]) => [value, period]),
) as Record<number, string>;

const DOSE_DAY_OFFSETS: Record<string, number> = {
  'Day 0': 0,
  'Day 3': 3,
  'Day 7': 7,
  'Day 28': 28,
  'Booster 1': 90,
  'Booster 2': 365,
};

const getLocalDateString = (d: Date = new Date()): string => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

function getLoggedInStaffInfo(): { name: string; signature: string } {
  try {
    const raw = localStorage.getItem('userData');
    if (!raw) return { name: '', signature: '' };
    const u = JSON.parse(raw);
    const name = u.name || '';
    const signature = name
      ? name.split(' ').map((w: string) => w[0]).join('').toUpperCase()
      : '';
    return { name, signature };
  } catch {
    return { name: '', signature: '' };
  }
}

const addDaysToDate = (baseDateStr: string, days: number): string => {
  if (!baseDateStr) return '';
  const clean = baseDateStr.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return '';
  const y = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10) - 1;
  const d = parseInt(parts[2], 10);
  const date = new Date(y, m, d + days);
  if (isNaN(date.getTime())) return '';
  const rY = date.getFullYear();
  const rM = String(date.getMonth() + 1).padStart(2, '0');
  const rD = String(date.getDate()).padStart(2, '0');
  return `${rY}-${rM}-${rD}`;
};

/**
 * Shifts a date string forward to the next clinic open day (Mon–Fri).
 * Mirrors backend ClinicScheduleService: Sat → Mon (+2d), Sun → Mon (+1d).
 * Returns the adjusted date string and how many days were drifted.
 */
const shiftToOpenDay = (dateStr: string): { date: string; driftDays: number } => {
  if (!dateStr) return { date: dateStr, driftDays: 0 };
  const clean = dateStr.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return { date: dateStr, driftDays: 0 };
  const y = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10) - 1;
  const d = parseInt(parts[2], 10);
  const date = new Date(y, m, d);
  if (isNaN(date.getTime())) return { date: dateStr, driftDays: 0 };
  let drift = 0;
  // 0 = Sunday → +1 to Monday; 6 = Saturday → +2 to Monday
  while (date.getDay() === 0 || date.getDay() === 6) {
    date.setDate(date.getDate() + 1);
    drift++;
  }
  const rY = date.getFullYear();
  const rM = String(date.getMonth() + 1).padStart(2, '0');
  const rD = String(date.getDate()).padStart(2, '0');
  return { date: `${rY}-${rM}-${rD}`, driftDays: drift };
};

/**
 * Returns the raw ideal date (no schedule adjustment) for a dose offset.
 */
const idealDoseDate = (baseDateStr: string, days: number): string => addDaysToDate(baseDateStr, days);

/**
 * Returns the clinic-schedule-adjusted date for a dose offset, plus drift metadata.
 */
const scheduledDoseDate = (baseDateStr: string, days: number): { date: string; ideal_date: string; schedule_drift_days: number; schedule_adjustment_reason?: string } => {
  const ideal = idealDoseDate(baseDateStr, days);
  const { date, driftDays } = shiftToOpenDay(ideal);
  return {
    date,
    ideal_date: ideal,
    schedule_drift_days: driftDays,
    schedule_adjustment_reason: driftDays > 0 ? `Shifted +${driftDays}d — clinic closed on weekend` : undefined,
  };
};

const calculateDoseDates = (baseDateStr: string, currentDoses: VaccinationDose[]): VaccinationDose[] => {
  if (!baseDateStr) return currentDoses;
  return currentDoses.map((dose) => {
    if (dose.is_completed || dose.inventory_linked) return dose;
    const offset = DOSE_DAY_OFFSETS[dose.period];
    if (offset !== undefined) {
      // Day 0 is today — no shift needed; follow-up doses get schedule drift applied
      if (offset === 0) {
        return { ...dose, date: baseDateStr, ideal_date: baseDateStr, schedule_drift_days: 0 };
      }
      const { date, ideal_date, schedule_drift_days, schedule_adjustment_reason } = scheduledDoseDate(baseDateStr, offset);
      return { ...dose, date, ideal_date, schedule_drift_days, schedule_adjustment_reason };
    }
    return dose;
  });
};

const createInitialDoses = (baseDate: string = getLocalDateString()): VaccinationDose[] => {
  const d3 = scheduledDoseDate(baseDate, 3);
  const d7 = scheduledDoseDate(baseDate, 7);
  const b1 = scheduledDoseDate(baseDate, 90);
  const b2 = scheduledDoseDate(baseDate, 365);
  return [
    { period: 'Day 0', route: 'IM', date: baseDate, ideal_date: baseDate, schedule_drift_days: 0, given_by: '', signature: '', vaccine_type: '', inventory_units_used: '1', batch_number: '', expiration_date: '', available_stock: undefined, inventory_linked: false, is_external: false, external_facility_name: '' },
    { period: 'Day 3', route: 'IM', ...d3, given_by: '', signature: '', vaccine_type: '', inventory_units_used: '1', batch_number: '', expiration_date: '', available_stock: undefined, inventory_linked: false, is_external: false, external_facility_name: '' },
    { period: 'Day 7', route: 'IM', ...d7, given_by: '', signature: '', vaccine_type: '', inventory_units_used: '1', batch_number: '', expiration_date: '', available_stock: undefined, inventory_linked: false, is_external: false, external_facility_name: '' },
    { period: 'Booster 1', route: '', ...b1, given_by: '', signature: '', vaccine_type: '', inventory_units_used: '1', batch_number: '', expiration_date: '', available_stock: undefined, inventory_linked: false, is_external: false, external_facility_name: '' },
    { period: 'Booster 2', route: '', ...b2, given_by: '', signature: '', vaccine_type: '', inventory_units_used: '1', batch_number: '', expiration_date: '', available_stock: undefined, inventory_linked: false, is_external: false, external_facility_name: '' },
  ];
};

const INITIAL_FORM_DATA: TreatmentFormData = {
  date: getLocalDateString(),
  registry_no: '',
  hospital_no: '',
  referred_by: '',
  philhealth_pin: '',
  philhealth_type: '',
  patient_name: '',
  age: '',
  date_of_birth: '',
  address: '',
  sex: '',
  date_of_exposure: getLocalDateString(),
  date_treatment_started: getLocalDateString(),
  place_of_exposure: '',
  mode_of_exposure: {
    nibbling_uncovered: false,
    nibbling_wounded: false,
    scratch_abrasion: false,
    transdermal_bite: false,
    handling_ingestion: false,
  },
  body_part_affected: {
    head_neck: false,
    upper_extremities: false,
    lower_extremities: false,
    trunk_torso: false,
    multiple_sites: false,
    other_parts: false,
    na_ingestion: false,
  },
  body_part_affected_text: '',
  animal_type: '',
  animal_type_other: '',
  animal_status: '',
  animal_available: '',
  animal_condition: '',
  past_history_bite: '',
  past_bite_dates: '',
  pep_completed: '',
};

// Helper function to format date to yyyy-MM-dd in local timezone
const formatDateForInput = (dateString: string | null | undefined): string => {
  if (!dateString) return '';
  const str = String(dateString).trim();
  if (!str) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }
  try {
    const date = new Date(str);
    if (isNaN(date.getTime())) return str.slice(0, 10);
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  } catch {
    return str.slice(0, 10);
  }
};

const hasAnyProphylaxisOrder = (orders: any): boolean => {
  if (!orders) return false;
  if (Array.isArray(orders)) return orders.length > 0;
  if (typeof orders === 'object') {
    return Boolean(
      (orders.tetanus_category && orders.tetanus_category !== 'not_indicated') ||
      (orders.tetanus_vaccine && orders.tetanus_vaccine !== 'none') ||
      (orders.tetanus_passive && orders.tetanus_passive !== 'none') ||
      (orders.rig && orders.rig !== 'none')
    );
  }
  return false;
};

export default function VaccinationRecordForm({ open, entry, onClose, onSave, readOnly = false, inline = false }: VaccinationRecordFormProps) {
  const { isFieldVisible, isFieldRequired, isSectionEnabled, getFieldRule, clinicalOptions } = useClinicModuleConfig();
  const showAnimalStatus = getFieldRule('animal_status') !== 'hidden';
  const showAnimalAvailable = getFieldRule('animal_available') !== 'hidden';
  const showAnimalCondition =
    getFieldRule('animal_condition_reported') !== 'hidden' &&
    getFieldRule('animal_observation_status') !== 'hidden';
  const showPastBiteHistory = getFieldRule('past_bite_history') !== 'hidden';
  const showPriorPepStatus = getFieldRule('prior_pep_status') !== 'hidden';
  const isAnimalStatusRequired = showAnimalStatus && isFieldRequired('animal_status');
  const isAnimalAvailableRequired = showAnimalAvailable && (isFieldRequired('animal_available') || isFieldRequired('animal_captured'));
  const isPastBiteHistoryRequired = showPastBiteHistory && isFieldRequired('past_bite_history');
  const isPriorPepRequired = showPriorPepStatus && isFieldRequired('prior_pep_status');

  const CANONICAL_TO_FORM3_EXPOSURE_KEY: Record<string, string> = {
    nibbling_uncovered_skin: 'nibbling_uncovered',
    nibbling_broken_skin: 'nibbling_wounded',
    scratch_abrasion: 'scratch_abrasion',
    transdermal_bite: 'transdermal_bite',
    handling_ingestion_raw_meat: 'handling_ingestion',
  };

  const configuredExposureOptions = clinicalOptions.exposure_modes
    .map((opt) => ({
      key: CANONICAL_TO_FORM3_EXPOSURE_KEY[opt.key] || opt.key,
      label: opt.label,
      enabled: opt.enabled,
    }))
    .filter((opt) => opt.enabled || Boolean((formData.mode_of_exposure as Record<string, boolean>)[opt.key]));

  const configuredBodyPartOptions = clinicalOptions.body_part_groups
    .filter((opt) => opt.enabled || Boolean((formData.body_part_affected as Record<string, boolean>)[opt.key]))
    .map((opt) => ({ key: opt.key, label: opt.label }));
  const { user: currentUser } = useAuth();

  // Draft key is scoped to patient + bite episode so each case has an isolated draft
  const vacDraftPatientId = entry?.patient?.patient_id ?? entry?.patient?.id ?? null;
  const vacDraftBiteId = entry?.bite_id ?? entry?.incident?.bite_id ?? entry?.bite_incident?.bite_id ?? entry?.biteIncident?.bite_id ?? null;
  const vacDraftQueueId = entry?.queue_id ?? null;
  const vacDraftKey = open && vacDraftPatientId && !readOnly
    ? `vaccination-${vacDraftPatientId}${vacDraftBiteId ? `-b${vacDraftBiteId}` : ''}${vacDraftQueueId ? `-q${vacDraftQueueId}` : ''}`
    : null;
  const draft = useFormDraft(vacDraftKey);
  // Whether to skip restoring the draft (once-per-open flag, flipped after first restore attempt)
  const draftRestored = useState(false);

  const [formData, setFormData] = useState<TreatmentFormData>(INITIAL_FORM_DATA);
  const [doses, setDoses] = useState<VaccinationDose[]>(createInitialDoses());
  
  // ── Immutability Logic: Lock patient info & exposure fields if ANY dose is completed ──────────
  // NOTE: This only locks for CURRENT incident. Re-exposure creates NEW incident with NEW doses.
  // For new incidents, all doses are is_completed=false, so form stays unlocked.
  const hasCompletedDoseInCurrentIncident = doses.some(dose => dose.is_completed || dose.inventory_linked);
  const isFormLocked = readOnly || hasCompletedDoseInCurrentIncident;
  // The nurse owns the remaining exposure and anatomical details; category, place of exposure,
  // animal species, and animal condition are reflected read-only from Form 2 (Doctor).
  // Nurse fields lock only after a dose has been administered or in read-only mode.
  const clinicalAssessmentLocked = isFormLocked;
  const savedForm2Assessment = useSavedForm2Assessment(
    open,
    entry?.patient?.patient_id || entry?.patient?.id,
    entry?.bite_id || entry?.incident?.bite_id || entry?.bite_incident?.bite_id || entry?.biteIncident?.bite_id
  );
  const exposureCategory = savedForm2Assessment.exposureCategory ?? '';
  const reflectedAnimalType =
    savedForm2Assessment.animalType !== undefined ? savedForm2Assessment.animalType : formData.animal_type;
  const reflectedAnimalTypeOther =
    savedForm2Assessment.animalType !== undefined
      ? (savedForm2Assessment.animalTypeOther ?? '')
      : formData.animal_type_other;
  const reflectedAnimalCondition =
    savedForm2Assessment.animalCondition !== undefined
      ? savedForm2Assessment.animalCondition
      : formData.animal_condition;
  const reflectedPlaceOfExposure =
    (savedForm2Assessment.placeOfExposure !== undefined && savedForm2Assessment.placeOfExposure !== ''
      ? savedForm2Assessment.placeOfExposure
      : formData.place_of_exposure) || '';
  
  const [showFullSchedule, setShowFullSchedule] = useState(false); // 8.1: expand to show Day 28 + Boosters
  const [prophylaxisAdministrations, setProphylaxisAdministrations] = useState<ProphylaxisAdministration[]>([]);
  const [prophylaxisRecords, setProphylaxisRecords] = useState<ProphylaxisRecord[]>([]);
  const [prophylaxisStock, setProphylaxisStock] = useState<ProphylaxisStock | null | undefined>(undefined);
  const [prophylaxisPresetSpecs, setProphylaxisPresetSpecs] = useState<Record<string, ProphylaxisPresetSpec>>({});
  const [icdCode, setIcdCode] = useState('');
  const icdManuallyEditedRef = useRef(false);
  const icd10Options = useMemo(() => buildIcd10Options(icdCode), [icdCode]);
  const handleIcdCodeChange = (val: string) => {
    icdManuallyEditedRef.current = true;
    setIcdCode(val);
  };
  useEffect(() => {
    if (icdManuallyEditedRef.current) return;
    const mode = formData.mode_of_exposure.scratch_abrasion ? 'scratch_abrasion' : '';
    const suggested = suggestIcd10FromExposure(reflectedAnimalType, reflectedAnimalTypeOther, mode);
    if (suggested) {
      setIcdCode(suggested);
    }
  }, [reflectedAnimalType, reflectedAnimalTypeOther, formData.mode_of_exposure.scratch_abrasion]);
  const [saving, setSaving] = useState(false);
  const [signatureVersion, setSignatureVersion] = useState<string | null>(null);
  const [signatureReady, setSignatureReady] = useState(false);
  const [applySignature, setApplySignature] = useState(false);
  const [signatureLoadError, setSignatureLoadError] = useState(false);
  const [signatureRefresh, setSignatureRefresh] = useState(0);
  const [form3Ready, setForm3Ready] = useState(true);
  const [form3BlockReason, setForm3BlockReason] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    setApplySignature(false);
    setSignatureReady(false);
    setSignatureVersion(null);
    setSignatureLoadError(false);
    if (open && !readOnly) {
      api.get('/staff-signature').then(response => {
        if (active) {
          const path = response.data?.signature_path;
          setSignatureVersion(path || null);
          if (path) {
            setSignatureReady(true);
            setApplySignature(true);
          }
        }
      }).catch(() => { if (active) setSignatureLoadError(true); });
    }
    return () => { active = false; };
  }, [open, readOnly, currentUser?.id, entry?.queue_id, entry?.patient_id, entry?.bite_id, signatureRefresh]);
  const [error, setError] = useState('');
  const [availableVaccineTypes, setAvailableVaccineTypes] = useState<string[]>([]);
  const [vaccinePresets, setVaccinePresets] = useState<VaccineTypePreset[]>([]);
  const [fifoErrors, setFifoErrors] = useState<Record<string, string>>({});
  const [inventorySetupMessage, setInventorySetupMessage] = useState('');
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [currentIncident, setCurrentIncident] = useState<any>(null);
  const [doctorPlanType, setDoctorPlanType] = useState<string>('');
  const [existingRecordsData, setExistingRecordsData] = useState<ExistingVaccinationRecord[]>([]);
  const [isReturningNewBite, setIsReturningNewBite] = useState(false);
  const [manualReExposure, setManualReExposure] = useState(false); // 8.2: staff-flagged re-bite
  const [pastHistoryRecords, setPastHistoryRecords] = useState<ExistingVaccinationRecord[]>([]);
  // Doctor's prescribed vaccine from Form 2 — hard-locks nurse's vaccine dropdown
  const [prescribedVaccineType, setPrescribedVaccineType] = useState('');
  const [latestConsultation, setLatestConsultation] = useState<any>(null);
  const [previousConsultations, setPreviousConsultations] = useState<any[]>([]);
  const [visitOutcome, setVisitOutcome] = useState<'administered' | 'not_administered'>('administered');
  const [notAdministeredReason, setNotAdministeredReason] = useState('');
  const [patientReportedIntake, setPatientReportedIntake] = useState<any>(null);
  const [showHistoricalPEP, setShowHistoricalPEP] = useState(false);
  const [selectedPeriod, setSelectedPeriod] = useState<string>('');

  const isPhilHealthMember = Boolean(
    entry?.patient?.philhealth_member === 'yes' ||
    entry?.patient?.details?.philhealth_member === 'yes' ||
    entry?.patient?.philhealth_no ||
    entry?.patient?.details?.philhealth_no
  );

  useEffect(() => {
    if (open && entry?.patient) {
      setSelectedPeriod('');
      setVisitOutcome('administered');
      setNotAdministeredReason('');
      setPreviousConsultations([]);
      const pObj = entry.patient;
      const dObj = entry.patient.details || {};
      const isMember = Boolean(
        pObj.philhealth_member === 'yes' ||
        dObj.philhealth_member === 'yes' ||
        pObj.philhealth_no ||
        dObj.philhealth_no
      );
      const rawPin = isMember ? (pObj.philhealth_no || dObj.philhealth_no || '') : '';
      const rawType = isMember ? (pObj.philhealth_status || dObj.philhealth_status || '') : '';

      const fullName = pObj.full_name || pObj.name || [pObj.last_name, pObj.first_name].filter(Boolean).join(', ') || '';

      setFormData(prev => ({
        ...INITIAL_FORM_DATA,
        ...prev,
        patient_name: fullName || `${entry.patient.last_name || ''}, ${entry.patient.first_name || ''} ${entry.patient.middle_name || ''}`.trim(),
        age: String(entry.patient.age || ''),
        date_of_birth: formatDateForInput(entry.patient.date_of_birth),
        address: entry.patient.address || '',
        sex: entry.patient.gender === 'M' || entry.patient.gender === 'male' ? 'male' : entry.patient.gender === 'F' || entry.patient.gender === 'female' ? 'female' : '',
        philhealth_pin: isMember ? formatPhilHealthNumber(rawPin) : '',
        philhealth_type: (rawType === 'member' || rawType === 'dependent') ? rawType : '',
      }));
      setDoses(createInitialDoses());
      setFifoErrors({});
      setError('');
      setDoctorPlanType('');

      void loadInventoryOptions();
      void loadAllFormData();
    }
  }, [open, entry]);

  const loadInventoryOptions = async () => {
    try {
      const [names, presets] = await Promise.all([
        getVaccineNames(),
        getVaccinePresets(),
      ]);
      setAvailableVaccineTypes(Array.isArray(names) ? names.filter(name => !isProphylaxisInventoryName(name)) : []);
      setVaccinePresets(Array.isArray(presets) ? presets : []);
      setInventorySetupMessage('');
    } catch {
      setAvailableVaccineTypes([]);
      setVaccinePresets([]);
      setInventorySetupMessage('Could not load vaccine stock rules. Make sure inventory and vaccine types are set up before recording administered doses.');
    }
  };

  const getAdministeredStaff = (record: ExistingVaccinationRecord) => {
    if (record.administered_by && typeof record.administered_by === 'object') {
      return record.administered_by;
    }
    if (record.administeredBy && typeof record.administeredBy === 'object') {
      return record.administeredBy;
    }
    return null;
  };

  const extractGivenBy = (remarks?: string | null, administeredByName?: string | null) => {
    if (administeredByName && administeredByName.trim()) {
      return administeredByName.trim();
    }
    const match = remarks?.match(/Given by:\s*([^|]+)/i);
    if (match?.[1]) return match[1].trim();
    return '';
  };

  const loadAllFormData = async () => {
    setProphylaxisAdministrations([]);
    setProphylaxisRecords([]);
    setProphylaxisStock(undefined);
    const patientId = entry?.patient?.patient_id || entry?.patient?.id;
    if (!patientId) return;

    try {
      const activeBiteId = entry?.bite_id || entry?.incident?.bite_id || entry?.bite_incident?.bite_id || entry?.biteIncident?.bite_id;
      const biteIdParam = activeBiteId ? `?bite_id=${activeBiteId}` : '';
      const [cardRes, apptRes, vacRes, incidentRes, stockRes] = await Promise.all([
        api.get(`/tagoloan-treatment-cards/patient/${patientId}${biteIdParam}`).catch(() => null),
        api.get(`/appointments?patient_id=${patientId}&status=scheduled`).catch(() => null),
        api.get(`/vaccination-records/patient/${patientId}${biteIdParam}`).catch(() => null),
        activeBiteId ? api.get(`/cases/${activeBiteId}`).catch(() => null) : Promise.resolve(null),
        api.get('/inventory/prophylaxis-stock').catch(() => null),
      ]);

      if (cardRes?.data) {
        if (cardRes.data.form3_ready !== undefined) {
          setForm3Ready(Boolean(cardRes.data.form3_ready));
        }
        if (cardRes.data.form3_block_reason !== undefined) {
          setForm3BlockReason(cardRes.data.form3_block_reason);
        }
      }

      const isReturning = Boolean(vacRes?.data?.is_returning_new_bite);
      setIsReturningNewBite(isReturning);
      setPastHistoryRecords(vacRes?.data?.past_history_records || []);

      const bite = vacRes?.data?.active_bite_incident || cardRes?.data?.bite_incident || entry?.incident;
      const cardBite = cardRes?.data?.bite_incident;
      const card = cardRes?.data?.existing_card;
      const intake = cardRes?.data?.patient_reported_intake || vacRes?.data?.active_bite_incident?.intake;
      setPatientReportedIntake(intake || null);
      const consultation = cardRes?.data?.latest_consultation;
      setLatestConsultation(consultation || null);
      setPreviousConsultations(cardRes?.data?.previous_consultations || []);
      setDoctorPlanType(incidentRes?.data?.incident?.treatment_plan?.plan_type || consultation?.treatment_plan || bite?.treatment_plan?.plan_type || '');
      const appointments = apptRes?.data?.data || [];
      const records: ExistingVaccinationRecord[] = vacRes?.data?.vaccination_records || [];

      setCurrentIncident(bite || null);
      setExistingRecordsData(records);
      setProphylaxisRecords(vacRes?.data?.prophylaxis_records || []);
      setProphylaxisStock(stockRes?.data?.stock || null);
      setProphylaxisPresetSpecs(stockRes?.data?.preset_specs || {});

      // Read doctor's prescribed vaccine from treatment record (Form 2 → hard-locks Form 3)
      const doctorPrescribed = consultation?.prescribed_vaccine_type || '';
      setPrescribedVaccineType(doctorPrescribed);

      // 1. Resolve Day 0 and Exposure dates
      const day0Record = records.find((item) => item.dose_number === 0);
      const day0AdministeredDate = (day0Record && (day0Record.status === 'completed' || day0Record.treatment_date) && day0Record.status !== 'scheduled')
        ? formatDateForInput(day0Record.treatment_date)
        : '';
      const cardDate = formatDateForInput(card?.card_date);
      const biteExposureDate = formatDateForInput(bite?.bite_date || intake?.date_of_exposure || intake?.bite_date);

      // Date of Exposure is from bite incident (or fallback to card if any)
      const resolvedExposureDate = biteExposureDate || cardDate || '';

      // Date Treatment Started is from actual Day 0 administration date, or today when Day 0 is not yet administered
      const treatmentStartDate = day0AdministeredDate || (readOnly ? (cardDate || biteExposureDate || '') : getLocalDateString());

      // 2. Set Form Metadata
      const parseMultiKeys = (raw: unknown): string[] => {
        if (!raw) return [];
        const list = Array.isArray(raw) ? raw : String(raw).split(',');
        return list.map((item) => String(item).trim()).filter(Boolean);
      };
      const modeRaw = card?.mode_of_exposure || bite?.mode_of_exposure || intake?.reported_mode_of_exposure || intake?.exposure_type || '';
      const modeKeys = parseMultiKeys(modeRaw);
      const mode = modeKeys[0] || '';
      const bodyPartRaw = card?.body_part_exposed || bite?.body_part_exposed || intake?.body_part_group || intake?.body_part_exposed || '';
      const bodyPartKeys = parseMultiKeys(bodyPartRaw);
      const bodyPartDetail = bite?.body_part_detail || bite?.site_number || intake?.body_part_detail || intake?.wound_location || '';
      const animal = bite?.animal_type || card?.animal_type || intake?.animal_species || intake?.animal_type || '';
      const animalOther = bite?.animal_type
        ? (String(bite.animal_type).toLowerCase() === 'other' ? (bite?.animal_type_others || '') : '')
        : (card?.animal_type_others || intake?.animal_species_other || intake?.animal_type_others || '');
      const resolvedReferredBy = consultation?.referred_by || consultation?.referred_from || card?.referred_by || bite?.referred_from || '';
      const savedIcd = card?.icd10_code || bite?.icd_code || consultation?.icd_code || '';
      if (savedIcd) {
        icdManuallyEditedRef.current = true;
        setIcdCode(savedIcd);
      } else {
        icdManuallyEditedRef.current = false;
        setIcdCode(suggestIcd10FromExposure(animal, animalOther, mode));
      }

      // Clinic hospital number configured in Clinic Information
      const clinicRaw = localStorage.getItem('clinicData');
      const clinicHospitalNo = cardRes?.data?.clinic?.hospital_no 
        || (clinicRaw ? JSON.parse(clinicRaw)?.hospital_no : '') 
        || '';

      const customModeFlags = Object.fromEntries(
        modeKeys
          .filter((m) => !['nibbling_uncovered_skin', 'nibbling_uncovered', 'nibbling_broken_skin', 'nibbling_wounded', 'scratch_abrasion', 'transdermal_bite', 'handling_ingestion_raw_meat', 'handling_ingestion', 'unsure'].includes(m))
          .map((m) => [m, true]),
      );
      const customBodyPartFlags = Object.fromEntries(
        bodyPartKeys
          .filter((bp) => !['head_neck', 'upper_extremities', 'lower_extremities', 'trunk_torso', 'multiple_sites', 'other_parts', 'na_ingestion'].includes(bp))
          .map((bp) => [bp, true]),
      );

      setFormData(prev => ({
        ...prev,
        registry_no: prev.registry_no || card?.registry_no || bite?.case_number || '',
        hospital_no: card?.hospital_no || clinicHospitalNo || prev.hospital_no || '',
        referred_by: resolvedReferredBy || prev.referred_by || '',
        date_of_exposure: resolvedExposureDate || prev.date_of_exposure || getLocalDateString(),
        date_treatment_started: treatmentStartDate || prev.date_treatment_started || getLocalDateString(),
        place_of_exposure: bite?.bite_place || intake?.place_of_exposure || intake?.bite_place || prev.place_of_exposure,
        date: cardDate || day0AdministeredDate || prev.date || getLocalDateString(),
        mode_of_exposure: {
          nibbling_uncovered: modeKeys.includes('nibbling_uncovered_skin') || modeKeys.includes('nibbling_uncovered'),
          nibbling_wounded: modeKeys.includes('nibbling_broken_skin') || modeKeys.includes('nibbling_wounded'),
          scratch_abrasion: modeKeys.includes('scratch_abrasion'),
          transdermal_bite: modeKeys.includes('transdermal_bite'),
          handling_ingestion: modeKeys.includes('handling_ingestion_raw_meat') || modeKeys.includes('handling_ingestion'),
          ...customModeFlags,
        },
        body_part_affected: {
          head_neck:         bodyPartKeys.includes('head_neck'),
          upper_extremities: bodyPartKeys.includes('upper_extremities'),
          lower_extremities: bodyPartKeys.includes('lower_extremities'),
          trunk_torso:       bodyPartKeys.includes('trunk_torso'),
          multiple_sites:    bodyPartKeys.includes('multiple_sites'),
          other_parts:       bodyPartKeys.includes('other_parts'),
          na_ingestion:      bodyPartKeys.includes('na_ingestion'),
          ...customBodyPartFlags,
        },
        body_part_affected_text: bodyPartDetail || '',
        animal_type: (() => {
          const low = animal.trim().toLowerCase();
          if (!low || low === 'unknown' || low === 'unassessed') return prev.animal_type;
          return FORM3_ANIMAL_SPECIES_OPTIONS.some((option) => option.value === low) ? low : 'other';
        })(),
        animal_type_other: (() => {
          const low = animal.trim().toLowerCase();
          if (!low || low === 'unknown' || low === 'unassessed') return '';
          if (low === 'dog' || low === 'cat') return '';
          return animalOther || (low !== 'other' ? animal : '');
        })(),
        animal_status: (() => {
          const validOwnership = (val: unknown) =>
            typeof val === 'string' && ['owned', 'stray', 'unknown'].includes(val.trim().toLowerCase())
              ? val.trim().toLowerCase()
              : '';
          return (
            validOwnership(bite?.animal_status) ||
            validOwnership(cardBite?.animal_status) ||
            validOwnership(intake?.animal_ownership) ||
            validOwnership(intake?.animal_status) ||
            validOwnership(prev.animal_status) ||
            ''
          );
        })() as any,
        animal_available: (() => {
          if (bite?.animal_available !== null && bite?.animal_available !== undefined) {
            return bite.animal_available ? 'yes' : 'no';
          }
          if (bite?.animal_available_answered) {
            return 'unknown';
          }
          if (cardBite?.animal_available !== null && cardBite?.animal_available !== undefined) {
            return cardBite.animal_available ? 'yes' : 'no';
          }
          if (cardBite?.animal_available_answered) {
            return 'unknown';
          }
          if (intake?.animal_available !== null && intake?.animal_available !== undefined) {
            return intake.animal_available ? 'yes' : 'no';
          }
          if (intake?.animal_available_answered) {
            return 'unknown';
          }
          return prev.animal_available || '';
        })() as any,
        animal_condition: (() => {
          const normalizeCond = (val: unknown) => {
            if (typeof val !== 'string' || !val.trim()) return '';
            const low = val.trim().toLowerCase();
            if (low === 'apparently_healthy' || low === 'healthy') return 'healthy';
            if (low === 'dead' || low === 'died') return 'died';
            if (low === 'sick' || low === 'unknown') return low;
            return '';
          };
          return (
            normalizeCond(bite?.animal_observation_status) ||
            normalizeCond(bite?.animal_condition_reported) ||
            normalizeCond(cardBite?.animal_observation_status) ||
            normalizeCond(cardBite?.animal_condition_reported) ||
            normalizeCond(intake?.animal_condition_reported) ||
            normalizeCond(prev.animal_condition) ||
            ''
          );
        })() as any,
        past_history_bite: card
          ? (card.past_bite_history ? 'yes' : 'no')
          : (['yes', 'no', 'unsure'].includes(intake?.past_bite_history) ? intake.past_bite_history : prev.past_history_bite),
        past_bite_dates: card?.past_bite_dates || intake?.past_bite_dates || prev.past_bite_dates,
        pep_completed: card
          ? (card.past_pep_completed ? 'completed' : (intake?.prior_pep_status || (!card.past_bite_history ? 'none' : '')))
          : (intake?.prior_pep_status || prev.pep_completed || (() => {
              const resolvedBite = ['yes', 'no', 'unsure'].includes(intake?.past_bite_history)
                ? intake.past_bite_history
                : prev.past_history_bite;
              if (resolvedBite === 'no') return 'none';
              if (resolvedBite === 'unsure') return 'unsure';
              return '';
            })()),
      }));

      // 3. Map Doses cleanly
      const todayStr = getLocalDateString();
      const baseDoseDate = treatmentStartDate || resolvedExposureDate || todayStr;
      const initialDoses = createInitialDoses(baseDoseDate);
      const mappedDoses = initialDoses.map(dose => {
        const doseNumber = PERIOD_TO_DOSE_NUMBER[dose.period];
        const record = records.find((item) => DOSE_NUMBER_TO_PERIOD[item.dose_number] === dose.period);
        const appointment = appointments.find((a: any) => a.dose_number === doseNumber);

        const isCompletedRecord = Boolean(
          record &&
          (record.status === 'completed' || Boolean(record.treatment_date)) &&
          record.status !== 'scheduled'
        );

        if (isCompletedRecord && record) {
          const staff = getAdministeredStaff(record);
          const staffName = staff?.name || extractGivenBy(record.remarks, null) || (record.is_external ? (record.external_facility_name ? `External (${record.external_facility_name})` : 'External Clinic') : 'Staff Nurse');
          const staffLicense = staff?.professional_license_no || '';
          const signaturePath = record.signature || '';
          const doseMatch = (record.administration_notes || record.remarks || '').match(/Dose\s+(\d+)\s+of\s+(\d+)/i);
          const unitsUsedNum = (record.inventory_units_used !== null && record.inventory_units_used !== undefined)
            ? Number(record.inventory_units_used)
            : 1;
          const totalDoses = doseMatch
            ? Number(doseMatch[2])
            : (record.inventory?.doses_per_vial ? Number(record.inventory.doses_per_vial) : undefined);
          const doseIndex = doseMatch
            ? Number(doseMatch[1])
            : (!record.is_external && unitsUsedNum === 0 ? 2 : 1);

          return {
            ...dose,
            route: record.route || dose.route,
            date: formatDateForInput(record.treatment_date) || dose.date,
            given_by: staffName,
            license_no: staffLicense,
            signature: record.signature || (signaturePath ? 'On File' : ''),
            signature_path: signaturePath,
            treatment_id: record.treatment_id,
            vaccine_type: record.vaccine_brand || record.vaccine_generic || '',
            inventory_units_used: (record.inventory_units_used !== null && record.inventory_units_used !== undefined) ? String(record.inventory_units_used) : '1',
            batch_number: record.batch_no || '',
            expiration_date: record.expiration_date ? formatDateForInput(record.expiration_date) : '',
            available_stock: undefined,
            is_open_vial: !record.is_external && unitsUsedNum === 0,
            next_dose_index: totalDoses ? doseIndex : undefined,
            total_doses: totalDoses,
            inventory_linked: Boolean(record.inventory_id),
            is_completed: true,
            is_external: Boolean(record.is_external),
            external_facility_name: record.external_facility_name || '',
          };
        }

        if (appointment || (record && record.status === 'scheduled')) {
          const scheduledDate = appointment ? (appointment.appointment_date || appointment.scheduled_date) : record?.scheduled_date;
          const formattedScheduledDate = formatDateForInput(scheduledDate) || undefined;
          return {
            ...dose,
            date: formattedScheduledDate || dose.date,
            scheduled_date: formattedScheduledDate,
            ideal_date: appointment?.ideal_date ? formatDateForInput(appointment.ideal_date) : formattedScheduledDate,
            schedule_drift_days: appointment?.schedule_drift_days,
            schedule_adjustment_reason: appointment?.schedule_adjustment_reason,
            is_completed: false,
            inventory_linked: false,
            batch_number: '',
            vaccine_type: '',
          };
        }

        return dose;
      });

      // 4. Auto-prepare active follow-up dose (either late or on time) ready to update
      const isCat1Case = bite?.exposure_category === 'I' || bite?.severity === 'minor' || consultation?.treatment_plan === 'no_vaccine';
      if (!readOnly && !isCat1Case) {
        const staffInfo = getLoggedInStaffInfo();

        let activeIdx = -1;
        if (entry?.next_appointment?.dose_number !== undefined) {
          activeIdx = mappedDoses.findIndex(d => PERIOD_TO_DOSE_NUMBER[d.period] === entry.next_appointment.dose_number);
        }
        if (activeIdx === -1) {
          activeIdx = mappedDoses.findIndex(d => !d.is_completed && !d.inventory_linked);
        }

        if (activeIdx !== -1) {
          const activeDose = mappedDoses[activeIdx];
          const scheduledDate = activeDose.ideal_date || activeDose.date;
          let driftDays = activeDose.schedule_drift_days ?? 0;

          if (scheduledDate) {
            const schedTime = new Date(scheduledDate.slice(0, 10)).getTime();
            const todayTime = new Date(todayStr).getTime();
            const calcDrift = Math.round((todayTime - schedTime) / (1000 * 60 * 60 * 24));
            if (!isNaN(calcDrift)) driftDays = calcDrift;
          }

          // Prioritize: 1) Doctor's prescription from Form 2, 2) prior dose brand, 3) blank
          const priorWithVaccine = mappedDoses.slice(0, activeIdx).reverse().find(d => Boolean(d.vaccine_type));
          const preferredVaccine = doctorPrescribed || priorWithVaccine?.vaccine_type || '';

          mappedDoses[activeIdx] = {
            ...activeDose,
            date: todayStr, // Administration date is today!
            ideal_date: scheduledDate || activeDose.ideal_date,
            schedule_drift_days: driftDays,
            given_by: currentUser?.name || activeDose.given_by || staffInfo.name || 'Staff Nurse',
            license_no: currentUser?.professional_license_no || '',
            signature: '',
            signature_path: '',
            vaccine_type: activeDose.vaccine_type || preferredVaccine,
          };

          // When Day 0 is being administered today, ensure Day 3, Day 7, and Day 28
          // follow-up dates are calculated from today's actual Day 0 administration date,
          // never from an earlier unadministered consultation date.
          if (activeIdx === 0) {
            const recalculated = calculateDoseDates(todayStr, mappedDoses);
            for (let i = 1; i < mappedDoses.length; i++) {
              if (!mappedDoses[i].is_completed && !mappedDoses[i].inventory_linked) {
                mappedDoses[i] = { ...mappedDoses[i], date: recalculated[i].date };
              }
            }
          }

          // If preferred vaccine is available and batch is not yet set, trigger FIFO batch fetch
          if (preferredVaccine && !activeDose.batch_number) {
            void (async () => {
              try {
                const response = await getNextFifoBatch(preferredVaccine);
                if (response?.fifo_batch) {
                  const fifoBatch = response.fifo_batch;
                  const isOpenVial = Boolean(response.is_open_vial);
                  const unitsToDeduct = response.units_to_deduct !== undefined ? String(response.units_to_deduct) : (isOpenVial ? '0' : '1');
                  setDoses(prev => prev.map((d, idx) => (
                    idx === activeIdx && !d.batch_number
                      ? {
                          ...d,
                          batch_number: fifoBatch.batch_number,
                          expiration_date: fifoBatch.expiration_date ? formatDateForInput(fifoBatch.expiration_date) : '',
                          available_stock: fifoBatch.current_quantity,
                          is_open_vial: isOpenVial,
                          next_dose_index: response.next_dose_index ?? 1,
                          total_doses: response.total_doses ?? 1,
                          inventory_units_used: unitsToDeduct,
                        }
                      : d
                  )));
                }
              } catch {
                // Background fetch failed; user can manually select from dropdown
              }
            })();
          }
        }
      }

      setDoses(mappedDoses);
    } catch (err) {
      console.error('Failed to load form data:', err);
    }
  };

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const scrollToFirstError = (elementId: string) => {
    setTimeout(() => {
      const el = document.getElementById(elementId);
      if (!el) return;

      let scrollParent: HTMLElement | null = el.parentElement;
      while (scrollParent && scrollParent !== document.body) {
        const overflowY = window.getComputedStyle(scrollParent).overflowY;
        if (overflowY === 'auto' || overflowY === 'scroll') {
          break;
        }
        scrollParent = scrollParent.parentElement;
      }

      if (scrollParent && scrollParent !== document.body) {
        const parentRect = scrollParent.getBoundingClientRect();
        const elRect = el.getBoundingClientRect();
        const relativeTop = elRect.top - parentRect.top + scrollParent.scrollTop;
        scrollParent.scrollTo({
          top: Math.max(0, relativeTop - 24),
          behavior: 'smooth',
        });
      } else {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }

      const focusable = el.querySelector<HTMLElement>(
        'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [tabindex="0"]'
      ) || (el.matches('input, select, textarea, button') ? el : null);

      if (focusable) {
        focusable.focus({ preventScroll: true });
      }
    }, 50);
  };

  const handleFieldChange = (key: keyof TreatmentFormData) => (
    ev: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) => {
    let value = ev.target.value;
    if (key === 'philhealth_pin') {
      value = formatPhilHealthNumber(value);
    }

    if (key === 'date_of_exposure') {
      setFormData(prev => {
        const nextTreatmentDate = prev.date_treatment_started || value;
        if (!prev.date_treatment_started && value) {
          setDoses(d => calculateDoseDates(value, d));
        }

        return {
          ...prev,
          date_of_exposure: value,
          date_treatment_started: nextTreatmentDate,
        };
      });
    } else if (key === 'date_treatment_started') {
      setFormData(prev => ({ ...prev, [key]: value }));
      if (value) {
        setDoses(d => calculateDoseDates(value, d));
      }
    } else {
      setFormData(prev => ({ ...prev, [key]: value }));
    }

    setFieldErrors(prev => {
      if (!prev[key] && (key !== 'body_part_affected_text' || !prev.body_part_affected)) return prev;
      const next = { ...prev };
      delete next[key];
      if (key === 'body_part_affected_text' && value.trim()) {
        delete next.body_part_affected;
      }
      return next;
    });
  };

  const handleCheckboxChange = (section: 'mode_of_exposure' | 'body_part_affected', key: string) => (
    ev: React.ChangeEvent<HTMLInputElement>
  ) => {
    setFormData(prev => ({
      ...prev,
      [section]: {
        ...prev[section],
        [key]: ev.target.checked,
      },
    }));
  };

  const findPreset = (vaccineType: string) => vaccinePresets.find((preset) => preset.vaccine_name === vaccineType);

  const getSuggestedWholeUnits = (vaccineType: string) => {
    const rawValue = Number(findPreset(vaccineType)?.regimen_units_per_patient ?? 1);
    if (Number.isInteger(rawValue) && rawValue >= 1) {
      return String(rawValue);
    }
    return '1';
  };

  const handleDoseChange = (index: number, field: keyof VaccinationDose, value: string | boolean) => {
    if (doses[index]?.is_completed || doses[index]?.inventory_linked) return;
    const currentPeriod = doses[index]?.period;

    setFieldErrors(fe => {
      const next = { ...fe };
      if (currentPeriod) {
        delete next[`dose_${currentPeriod}_${String(field)}`];
        delete next[`dose_${currentPeriod}_date`];
        delete next[`dose_${currentPeriod}_route`];
        delete next[`dose_${currentPeriod}_external_facility_name`];
      }
      if (field === 'date') delete next.dose_date;
      if (field === 'route') delete next.route;
      if (field === 'external_facility_name') delete next.external_facility_name;
      return next;
    });

    setDoses(prev => {
      const updated = prev.map((dose, i) => {
        if (i === index) {
          const next = { ...dose, [field]: value };
          if (field === 'is_external') {
            if (value === true) {
              next.inventory_units_used = '0';
              next.batch_number = 'External';
            } else {
              next.inventory_units_used = '1';
              next.batch_number = '';
              next.external_facility_name = '';
            }
          }
          return next;
        }
        return dose;
      });
      if (index === 0 && field === 'date' && typeof value === 'string' && value) {
        setFormData(f => ({ ...f, date_treatment_started: value }));
        return calculateDoseDates(value, updated);
      }
      return updated;
    });
  };

  const handleDoseVaccineTypeChange = async (index: number, vaccineType: string) => {
    const selectedDose = doses[index];
    if (!selectedDose || selectedDose.is_completed || selectedDose.inventory_linked) return;

    setFifoErrors(prev => ({ ...prev, [selectedDose.period]: '' }));
    setFieldErrors(fe => {
      const next = { ...fe };
      delete next[`dose_${selectedDose.period}_vaccine_type`];
      delete next.vaccine_type;
      delete next[`fifo_${selectedDose.period}`];
      delete next.fifo;
      return next;
    });

    const todayStr = getLocalDateString();
    const suggestedUnits = vaccineType ? getSuggestedWholeUnits(vaccineType) : '1';

    if (selectedDose.is_external) {
      setDoses(prev => prev.map((dose, i) => (
        i === index
          ? {
              ...dose,
              date: dose.date || (vaccineType ? todayStr : ''),
              vaccine_type: vaccineType,
              batch_number: 'External',
              inventory_units_used: '0',
            }
          : dose
      )));
      return;
    }

    setDoses(prev => prev.map((dose, i) => (
      i === index
        ? {
            ...dose,
            date: dose.date || (vaccineType ? todayStr : ''),
            vaccine_type: vaccineType,
            batch_number: dose.inventory_linked ? dose.batch_number : '',
            expiration_date: dose.inventory_linked ? dose.expiration_date : '',
            available_stock: dose.inventory_linked ? dose.available_stock : undefined,
            is_open_vial: dose.inventory_linked ? dose.is_open_vial : false,
            next_dose_index: dose.inventory_linked ? dose.next_dose_index : undefined,
            total_doses: dose.inventory_linked ? dose.total_doses : undefined,
            inventory_units_used: dose.inventory_linked ? dose.inventory_units_used : suggestedUnits,
          }
        : dose
    )));

    if (!vaccineType || selectedDose.inventory_linked) {
      return;
    }

    try {
      const response = await getNextFifoBatch(vaccineType);
      const fifoBatch = response.fifo_batch;
      const isOpenVial = Boolean(response.is_open_vial);
      const nextDoseIndex = response.next_dose_index ?? 1;
      const totalDoses = response.total_doses ?? 1;
      const unitsToDeduct = response.units_to_deduct !== undefined ? String(response.units_to_deduct) : (isOpenVial ? '0' : '1');

      setDoses(prev => prev.map((dose, i) => (
        i === index
          ? {
              ...dose,
              date: dose.date || todayStr,
              batch_number: fifoBatch.batch_number,
              expiration_date: fifoBatch.expiration_date ? formatDateForInput(fifoBatch.expiration_date) : '',
              available_stock: fifoBatch.current_quantity,
              is_open_vial: isOpenVial,
              next_dose_index: nextDoseIndex,
              total_doses: totalDoses,
              inventory_units_used: unitsToDeduct,
            }
          : dose
      )));
    } catch (err: unknown) {
      const apiError = err as ApiError;
      setDoses(prev => prev.map((dose, i) => (
        i === index
          ? { ...dose, batch_number: '', expiration_date: '', available_stock: 0, is_open_vial: false, next_dose_index: undefined, total_doses: undefined }
          : dose
      )));
      setFifoErrors(prev => ({
        ...prev,
        [selectedDose.period]: apiError.response?.data?.message || 'No active FIFO stock batch available for this vaccine type.',
      }));
    }
  };

  // ── Auto-save draft whenever formData or non-completed dose fields change ───
  // We only draft when the form is actively being edited (not readOnly, not locked).
  // The dependency on formData / doses triggers a debounced write via useFormDraft.
  useEffect(() => {
    if (!open || readOnly || isFormLocked) return;
    const pendingDoses = doses.filter(d => !d.is_completed && !d.inventory_linked);
    draft.saveDraft({ formData, pendingDoses });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData, doses]);

  const FIELD_ORDER = [
    'mode_of_exposure',
    'body_part_affected',
    'body_part_affected_text',
    'animal_type',
    'animal_type_other',
    'animal_status',
    'animal_available',
    'animal_condition',
    'past_history_bite',
    'past_bite_dates',
    'pep_completed',
    'dose_route',
    'dose_date',
    'vaccine_type',
    'external_facility_name',
    'fifo',
  ];

  const getElementIdForErrorKey = (errorKey: string, period: string): string => {
    if (errorKey === 'mode_of_exposure') return 'field-mode_of_exposure';
    if (errorKey === 'body_part_affected') return 'field-body_part_affected';
    if (errorKey === 'body_part_affected_text') return 'field-body_part_affected_text';
    if (errorKey === 'animal_type') return 'field-animal_type';
    if (errorKey === 'animal_type_other') return 'field-animal_type_other';
    if (errorKey === 'animal_status') return 'field-animal_status';
    if (errorKey === 'animal_available') return 'field-animal_available';
    if (errorKey === 'animal_condition') return 'field-animal_condition';
    if (errorKey === 'past_history_bite') return 'field-past_history_bite';
    if (errorKey === 'past_bite_dates') return 'field-past_bite_dates';
    if (errorKey === 'pep_completed') return 'field-pep_completed';
    if (errorKey.includes('route')) return `field-dose_route-${period}`;
    if (errorKey.includes('date') && errorKey.includes('dose')) return `field-dose_date-${period}`;
    if (errorKey === 'dose_date') return `field-dose_date-${period}`;
    if (errorKey.includes('vaccine_type') || errorKey === 'vaccine_type') return `field-vaccine_type-${period}`;
    if (errorKey.includes('external_facility') || errorKey === 'external_facility_name') return `field-dose_external_facility-${period}`;
    if (errorKey.includes('fifo') || errorKey === 'fifo') return `field-fifo-${period}`;
    return `field-${errorKey}`;
  };

  const handleSubmit = async () => {
    const newFieldErrors: Record<string, string> = {};
    const todayStr = getLocalDateString();

    if (!clinicalAssessmentLocked) {
      if (!Object.values(formData.mode_of_exposure).some(Boolean)) {
        newFieldErrors.mode_of_exposure = 'Please select an option.';
      }
      if (!Object.values(formData.body_part_affected).some(Boolean) && !formData.body_part_affected_text.trim()) {
        newFieldErrors.body_part_affected = 'Please select an option.';
      }
      if (isAnimalStatusRequired && !formData.animal_status) {
        newFieldErrors.animal_status = 'Animal ownership is required.';
      }
      if (isAnimalAvailableRequired && !formData.animal_available) {
        newFieldErrors.animal_available = 'Please indicate if the animal is available for observation.';
      }
      if (isPastBiteHistoryRequired && !formData.past_history_bite) {
        newFieldErrors.past_history_bite = 'Past animal-bite history is required.';
      }
      if (isPriorPepRequired && (!showPastBiteHistory || formData.past_history_bite === 'yes') && !formData.pep_completed) {
        newFieldErrors.pep_completed = 'Previous rabies vaccination status is required.';
      }
    }

    // Auto-fill today's date for candidate doses with vaccine type selected (and lock clinic doses to today)
    const candidateDoses = doses.map(d => {
      if (!d.is_completed && !d.inventory_linked && !d.is_external && !isDosePrerequisiteLocked(d.period) && !isDoseScheduleLocked(d.period)) {
        return { ...d, date: todayStr };
      }
      if (d.vaccine_type && !d.date) {
        return { ...d, date: todayStr };
      }
      return d;
    });

    // Only submit active uncompleted doses being administered today (not prerequisite- or schedule-locked)
    const filledDoses = candidateDoses.filter(d => {
      if (d.is_completed || !d.date || !d.vaccine_type) return false;
      const PREREQ: Record<string, string> = { 'Day 3': 'Day 0', 'Day 7': 'Day 3', 'Day 28': 'Day 7', 'Booster 2': 'Booster 1' };
      const prereqPeriod = PREREQ[d.period];
      if (prereqPeriod) {
        const prereq = doses.find(x => x.period === prereqPeriod);
        if (prereq && !prereq.is_completed && !prereq.inventory_linked) return false;
      }
      if (!d.is_external && isDoseScheduleLocked(d.period)) return false;
      return true;
    });

    const isCat1OrNoVaccine = exposureCategory === 'I'
      || currentIncident?.exposure_category === 'I'
      || currentIncident?.severity === 'minor'
      || doctorPlanType === 'no_vaccine';

    const activeDose = (isCat1OrNoVaccine || visitOutcome === 'not_administered')
      ? undefined
      : candidateDoses.find(d => !d.is_completed && !d.inventory_linked && !isDosePrerequisiteLocked(d.period) && !isDoseScheduleLocked(d.period));
    const targetPeriod = activeDose ? activeDose.period : (activeUnlockedPeriod || 'Day 0');

    if (visitOutcome === 'not_administered' && !notAdministeredReason.trim()) {
      setError('Please provide the reason why no injection was administered during this visit.');
      return;
    }

    if (activeDose && prophylaxisAdministrations.length === 0) {
      if (!activeDose.vaccine_type) {
        newFieldErrors[`dose_${activeDose.period}_vaccine_type`] = 'Please select an option.';
        newFieldErrors.vaccine_type = 'Please select an option.';
      }
      if (isSectionEnabled('treatment_section_enabled') && isFieldRequired('route')) {
        if (!activeDose.route) {
          newFieldErrors[`dose_${activeDose.period}_route`] = 'Route is required.';
          newFieldErrors.route = 'Route is required.';
        }
      }
      if (!activeDose.date) {
        newFieldErrors[`dose_${activeDose.period}_date`] = 'Please enter a valid date.';
        newFieldErrors.dose_date = 'Please enter a valid date.';
      } else if (!isValidFourDigitYearDate(activeDose.date)) {
        newFieldErrors[`dose_${activeDose.period}_date`] = 'Please enter a valid 4-digit year.';
        newFieldErrors.dose_date = 'Please enter a valid 4-digit year.';
      } else if (activeDose.date > todayStr) {
        newFieldErrors[`dose_${activeDose.period}_date`] = 'Date cannot be a future date.';
        newFieldErrors.dose_date = 'Date cannot be a future date.';
      }
      if (activeDose.is_external && !activeDose.external_facility_name?.trim()) {
        newFieldErrors[`dose_${activeDose.period}_external_facility_name`] = 'This field is required.';
        newFieldErrors.external_facility_name = 'This field is required.';
      }
      if (!activeDose.is_external && fifoErrors[activeDose.period]) {
        newFieldErrors[`fifo_${activeDose.period}`] = fifoErrors[activeDose.period];
        newFieldErrors.fifo = fifoErrors[activeDose.period];
      }
    }

    setFieldErrors(newFieldErrors);

    if (Object.keys(newFieldErrors).length > 0) {
      setError('');
      const firstErrorKey = FIELD_ORDER.find(key => (
        newFieldErrors[key] ||
        newFieldErrors[`dose_${targetPeriod}_${key}`] ||
        newFieldErrors[`dose_${targetPeriod}_date`] && key === 'dose_date' ||
        newFieldErrors[`dose_${targetPeriod}_vaccine_type`] && key === 'vaccine_type' ||
        newFieldErrors[`dose_${targetPeriod}_external_facility_name`] && key === 'external_facility_name' ||
        newFieldErrors[`fifo_${targetPeriod}`] && key === 'fifo'
      )) || Object.keys(newFieldErrors)[0];

      if (firstErrorKey) {
        const elementId = getElementIdForErrorKey(firstErrorKey, targetPeriod);
        scrollToFirstError(elementId);
      }
      return;
    }

    const patientId = entry?.patient?.patient_id || entry?.patient?.id;

    if (!form3Ready) {
      setError(form3BlockReason || 'Form 3 administration is locked for this patient.');
      return;
    }

    const isCat1Submit = exposureCategory === 'I'
      || currentIncident?.exposure_category === 'I'
      || currentIncident?.severity === 'minor';

    if ((isCat1Submit || doctorPlanType === 'no_vaccine') && filledDoses.length > 0) {
      setError('Rabies vaccine doses cannot be administered for Category I exposures.');
      return;
    }

    if (currentUser?.role === 'triage') {
      setError('Triage doctors are not permitted to record vaccine doses (Form 3). Dose administration must be recorded by the Treatment Nurse.');
      return;
    }

    if (visitOutcome !== 'not_administered' && filledDoses.length === 0 && prophylaxisAdministrations.length === 0) {
      setError("Select a vaccine dose or record a prescribed prophylaxis administration before saving.");
      return;
    }

    const effectiveFilledDoses = visitOutcome === 'not_administered' ? [] : filledDoses;

    const invalidYearDose = effectiveFilledDoses.find(d => d.date && !isValidFourDigitYearDate(d.date));
    if (invalidYearDose) {
      newFieldErrors[`dose_${invalidYearDose.period}_date`] = 'Please enter a valid 4-digit year.';
      newFieldErrors.dose_date = 'Please enter a valid 4-digit year.';
      setFieldErrors(newFieldErrors);
      scrollToFirstError(`field-dose_date-${invalidYearDose.period}`);
      return;
    }

    const futureDose = effectiveFilledDoses.find(d => d.date && d.date > todayStr);
    if (futureDose) {
      newFieldErrors[`dose_${futureDose.period}_date`] = 'Date cannot be a future date.';
      newFieldErrors.dose_date = 'Date cannot be a future date.';
      setFieldErrors(newFieldErrors);
      scrollToFirstError(`field-dose_date-${futureDose.period}`);
      return;
    }

    const invalidProphDate = prophylaxisAdministrations.find(p => p.date && !isValidFourDigitYearDate(p.date));
    if (invalidProphDate) {
      setError('Please enter a valid 4-digit year for prophylaxis administration date.');
      return;
    }

    const missingNotAdminReason = prophylaxisAdministrations.find(
      p => p.status === 'not_administered' && !p.not_administered_reason?.trim()
    );
    if (missingNotAdminReason) {
      setError(`Please provide a reason why ${missingNotAdminReason.medication} was not administered.`);
      return;
    }

    for (const d of effectiveFilledDoses) {
      const units = parseInt(d.inventory_units_used, 10);
      if (isNaN(units) || units < 0) {
        setError(`Please enter valid Stock Units Used (0 for shared open vial, or 1+ for new vial) for ${d.period}.`);
        return;
      }
      if (!d.inventory_linked && fifoErrors[d.period] && units > 0) {
        newFieldErrors[`fifo_${d.period}`] = fifoErrors[d.period];
        setFieldErrors(newFieldErrors);
        scrollToFirstError(`field-fifo-${d.period}`);
        return;
      }
    }

    setError('');
    setSaving(true);

    const {
      place_of_exposure: _readOnlyPlaceOfExposure,
      animal_type: _readOnlyAnimalType,
      animal_type_other: _readOnlyAnimalTypeOther,
      animal_condition: _readOnlyAnimalCondition,
      ...submittableFormData
    } = formData;

    try {
      await api.post('/vaccination-records', {
        patient_id: patientId,
        queue_id: entry.queue_id,
        apply_signature: Boolean(applySignature && (signatureReady || signatureVersion)),
        signature_version: (applySignature && signatureVersion) ? signatureVersion : null,
        ...submittableFormData,
        mode_of_exposure: Object.keys(formData.mode_of_exposure).filter(
          key => formData.mode_of_exposure[key as keyof typeof formData.mode_of_exposure]
        ),
        body_part_affected: Object.keys(formData.body_part_affected).filter(
          key => formData.body_part_affected[key as keyof typeof formData.body_part_affected]
        ),
        body_part_detail: formData.body_part_affected_text || null,
        animal_status: showAnimalStatus ? (formData.animal_status || null) : null,
        animal_available: showAnimalAvailable ? (formData.animal_available || null) : null,
        past_history_bite: showPastBiteHistory ? (formData.past_history_bite || null) : null,
        past_bite_dates: showPastBiteHistory ? (formData.past_bite_dates || null) : null,
        pep_completed: showPriorPepStatus ? (formData.pep_completed || null) : null,
        doses: effectiveFilledDoses.map(d => ({
          period: d.period,
          route: d.route || null,
          date: d.date || todayStr,
          given_by: currentUser?.name || d.given_by || null,
          vaccine_type: d.vaccine_type,
          inventory_units_used: d.is_external ? 0 : (parseInt(d.inventory_units_used, 10) || 0),
          is_external: Boolean(d.is_external),
          external_facility_name: d.external_facility_name || null,
        })),
        bite_id: currentIncident?.bite_id || entry?.bite_id || entry?.incident?.bite_id || entry?.bite_incident?.bite_id || entry?.biteIncident?.bite_id || null,
        episode_type: manualReExposure ? 're_exposure' : (currentIncident?.episode_type || entry?.incident?.episode_type || 'primary'),
        prophylaxis_administrations: prophylaxisAdministrations,
        visit_outcome: visitOutcome === 'not_administered' ? 'not_administered' : 'administered',
        not_administered_reason: visitOutcome === 'not_administered' ? notAdministeredReason.trim() : null,
        icd_code: icdCode || null,
      });

      onSave();
      draft.clearDraft();
      onClose();
    } catch (err: any) {
      if (err.response?.status === 422 && err.response?.data?.errors) {
        const backendErrors = err.response.data.errors;
        const mappedErrors: Record<string, string> = {};

        for (const [key, msgs] of Object.entries(backendErrors)) {
          const msg = Array.isArray(msgs) ? msgs[0] : String(msgs);
          if (key === 'mode_of_exposure' || key.startsWith('mode_of_exposure.')) {
            mappedErrors.mode_of_exposure = msg;
          } else if (key === 'body_part_affected' || key.startsWith('body_part_affected.')) {
            mappedErrors.body_part_affected = msg;
          } else if (key === 'body_part_detail') {
            mappedErrors.body_part_affected_text = msg;
          } else if (key === 'place_of_exposure') {
            mappedErrors.place_of_exposure = msg;
          } else if (key === 'animal_type') {
            mappedErrors.animal_type = msg;
          } else if (key === 'animal_type_other') {
            mappedErrors.animal_type_other = msg;
          } else if (key === 'animal_status') {
            mappedErrors.animal_status = msg;
          } else if (key === 'animal_available') {
            mappedErrors.animal_available = msg;
          } else if (key === 'animal_condition') {
            mappedErrors.animal_condition = msg;
          } else if (key === 'past_history_bite') {
            mappedErrors.past_history_bite = msg;
          } else if (key === 'past_bite_dates') {
            mappedErrors.past_bite_dates = msg;
          } else if (key === 'pep_completed') {
            mappedErrors.pep_completed = msg;
          } else if (key.startsWith('doses.')) {
            const parts = key.split('.');
            const doseIdx = parseInt(parts[1], 10);
            const doseField = parts[2];
            const dosePeriod = filledDoses[doseIdx]?.period || targetPeriod;
            if (doseField === 'vaccine_type') {
              mappedErrors[`dose_${dosePeriod}_vaccine_type`] = msg;
              mappedErrors.vaccine_type = msg;
            } else if (doseField === 'date') {
              mappedErrors[`dose_${dosePeriod}_date`] = msg;
              mappedErrors.dose_date = msg;
            } else if (doseField === 'route') {
              mappedErrors[`dose_${dosePeriod}_route`] = msg;
              mappedErrors.route = msg;
            } else if (doseField === 'external_facility_name') {
              mappedErrors[`dose_${dosePeriod}_external_facility_name`] = msg;
              mappedErrors.external_facility_name = msg;
            } else {
              mappedErrors[`dose_${dosePeriod}_vaccine_type`] = msg;
            }
          } else if (key === 'doses') {
            mappedErrors[`dose_${targetPeriod}_vaccine_type`] = msg;
            mappedErrors.vaccine_type = msg;
          } else {
            mappedErrors[key] = msg;
          }
        }

        setFieldErrors(mappedErrors);
        const allMsgs = Array.from(new Set(Object.values(mappedErrors)));
        setError(allMsgs.join(' • ') || err.response?.data?.message || 'Failed to save vaccination record');
        const firstErrorKey = FIELD_ORDER.find(key => (
          mappedErrors[key] ||
          mappedErrors[`dose_${targetPeriod}_${key}`] ||
          mappedErrors[`dose_${targetPeriod}_date`] && key === 'dose_date' ||
          mappedErrors[`dose_${targetPeriod}_vaccine_type`] && key === 'vaccine_type' ||
          mappedErrors[`dose_${targetPeriod}_external_facility_name`] && key === 'external_facility_name' ||
          mappedErrors[`fifo_${targetPeriod}`] && key === 'fifo'
        )) || Object.keys(mappedErrors)[0];

        if (firstErrorKey) {
          const elementId = getElementIdForErrorKey(firstErrorKey, targetPeriod);
          scrollToFirstError(elementId);
        }
      } else {
        setError(err.response?.data?.message || 'Failed to save treatment record');
      }
    } finally {
      setSaving(false);
    }
  };

  if (!entry) return null;

  const isCategory1 = exposureCategory === 'I'
    || currentIncident?.exposure_category === 'I'
    || currentIncident?.severity === 'minor'
    || (entry as any)?.exposure_category === 'I'
    || (entry as any)?.incident?.exposure_category === 'I'
    || (entry as any)?.incident?.severity === 'minor';

  const isBoosterPlan = doctorPlanType === 'single_booster'
    || doctorPlanType === 'two_dose_booster'
    || currentIncident?.episode_type === 're_exposure'
    || (currentIncident?.episode_number && Number(currentIncident.episode_number) > 1)
    || manualReExposure;
  const orderedDosePeriods = (isCategory1 || doctorPlanType === 'no_vaccine')
    ? []
    : doctorPlanType === 'single_booster'
    ? ['Day 0']
    : (doctorPlanType === 'two_dose_booster' || isBoosterPlan)
      ? ['Day 0', 'Day 3']
      : doctorPlanType === 'full_pep'
        ? ['Day 0', 'Day 3', 'Day 7']
        : null;

  const candidateDoseList = (isCategory1 || doctorPlanType === 'no_vaccine')
    ? []
    : orderedDosePeriods
    ? doses.filter(d => orderedDosePeriods.includes(d.period))
    : (manualReExposure || currentIncident?.episode_type === 're_exposure' || entry?.episode_type === 're_exposure'
    ? doses.filter(d => ['Day 0', 'Day 3'].includes(d.period))
    : showFullSchedule ? doses : doses.filter(d => ['Day 0', 'Day 3', 'Day 7'].includes(d.period)));

  const PREREQ: Record<string, string> = {
    'Day 3':     'Day 0',
    'Day 7':     'Day 3',
    'Day 28':    'Day 7',
    'Booster 2': 'Booster 1',
  };

  const isDosePrerequisiteLocked = (period: string) => {
    const prereqPeriod = PREREQ[period];
    if (!prereqPeriod) return false;
    const prereqDose = doses.find(d => d.period === prereqPeriod);
    return !prereqDose || (!prereqDose.is_completed && !prereqDose.inventory_linked);
  };

  const todayLocalStr = getLocalDateString();

  const isDoseScheduleLocked = (period: string): boolean => {
    const dose = doses.find(d => d.period === period);
    if (!dose || dose.is_completed || dose.inventory_linked || dose.is_external) return false;

    // 1. Same-day lock: if another rabies dose in this episode was already administered today
    const hasDoseAdministeredToday = doses.some(
      d => d.period !== period && (d.is_completed || d.inventory_linked) && !d.is_external && d.date === todayLocalStr
    );
    if (hasDoseAdministeredToday) return true;

    // 2. Minimum clinical interval lock from Day 0 (or Booster 1 for Booster 2), falling back to scheduled_date
    if (period !== 'Day 0') {
      const intervalAnchor: Record<string, [string, number]> = {
        'Day 3': ['Day 0', 3],
        'Day 7': ['Day 0', 7],
        'Day 28': ['Day 0', 28],
        'Booster 2': ['Booster 1', 3],
      };
      const anchorCfg = intervalAnchor[period];
      let checkedAnchor = false;
      if (anchorCfg) {
        const [anchorPeriod, minDays] = anchorCfg;
        const anchorDose = doses.find(d => d.period === anchorPeriod && (d.is_completed || d.inventory_linked) && d.date);
        if (anchorDose?.date) {
          const anchorDt = new Date(`${anchorDose.date.slice(0, 10)}T00:00:00`);
          if (!isNaN(anchorDt.getTime())) {
            checkedAnchor = true;
            anchorDt.setDate(anchorDt.getDate() + minDays);
            const y = anchorDt.getFullYear();
            const m = String(anchorDt.getMonth() + 1).padStart(2, '0');
            const day = String(anchorDt.getDate()).padStart(2, '0');
            const minEligibleStr = `${y}-${m}-${day}`;
            if (todayLocalStr < minEligibleStr) return true;
          }
        }
      }

      if (!checkedAnchor) {
        const scheduledStr = dose.scheduled_date ? String(dose.scheduled_date).slice(0, 10) : '';
        if (scheduledStr && todayLocalStr < scheduledStr) {
          return true;
        }
      }
    }

    return false;
  };

  const activeCandidate = candidateDoseList.find(
    d => !d.is_completed && !d.inventory_linked && !isDosePrerequisiteLocked(d.period) && !isDoseScheduleLocked(d.period)
  );
  const activeUnlockedPeriod = activeCandidate ? activeCandidate.period : null;
  const currentExpandedPeriod = selectedPeriod || activeUnlockedPeriod || (candidateDoseList[0]?.period || 'Day 0');
  const hasActionableSubmission =
    visitOutcome === 'not_administered' ||
    isCategory1 ||
    doctorPlanType === 'no_vaccine' ||
    Boolean(activeCandidate) ||
    prophylaxisAdministrations.length > 0;

  const handleToggleExposureMode = (key: string) => {
    if (clinicalAssessmentLocked) return;
    setFormData(prev => {
      const nextMode = {
        ...prev.mode_of_exposure,
        [key]: !prev.mode_of_exposure[key as keyof typeof prev.mode_of_exposure],
      };
      if (Object.values(nextMode).some(Boolean)) {
        setFieldErrors(fe => {
          if (!fe.mode_of_exposure) return fe;
          const next = { ...fe };
          delete next.mode_of_exposure;
          return next;
        });
      }
      return {
        ...prev,
        mode_of_exposure: nextMode,
      };
    });
  };

  const handleToggleBodyPart = (key: string) => {
    if (clinicalAssessmentLocked) return;
    setFormData(prev => {
      const nextBodyPart = {
        ...prev.body_part_affected,
        [key]: !prev.body_part_affected[key as keyof typeof prev.body_part_affected],
      };
      if (Object.values(nextBodyPart).some(Boolean)) {
        setFieldErrors(fe => {
          if (!fe.body_part_affected) return fe;
          const next = { ...fe };
          delete next.body_part_affected;
          return next;
        });
      }
      return {
        ...prev,
        body_part_affected: nextBodyPart,
      };
    });
  };

  const formContent = (
    <div className="form3-pill-fields" style={{ padding: inline ? '0' : '24px 32px' }}>
      {/* Returning Consultation vs Previous Consultation Prescription Banner */}
      {previousConsultations.length > 1 && (
        <div style={{
          backgroundColor: 'var(--bg-secondary, #fffbeb)',
          border: '1px solid #f59e0b',
          borderLeft: '4px solid #d97706',
          borderRadius: BORDER_RADIUS,
          padding: '12px 16px',
          marginBottom: 18,
          fontSize: 12.5,
        }}>
          <div style={{ fontWeight: 700, color: '#92400e', marginBottom: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>📋 Returning Patient — Previous vs. Current Reassessment Prescriptions</span>
            <span style={{ fontSize: 11, color: '#78350f', fontWeight: 600 }}>
              Record only what is actually administered today
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10 }}>
            {previousConsultations.map((c: any, idx: number) => {
              const isLatest = idx === previousConsultations.length - 1;
              return (
                <div
                  key={c.treatment_id || idx}
                  style={{
                    backgroundColor: isLatest ? '#fef3c7' : 'var(--card-bg-solid, #ffffff)',
                    border: isLatest ? '1px solid #f59e0b' : '1px solid #cbd5e1',
                    borderRadius: 6,
                    padding: '8px 12px',
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: 12, color: isLatest ? '#92400e' : '#334155', marginBottom: 4 }}>
                    {isLatest ? `Current Reassessment (${c.consultation_date || 'Today'})` : `Previous Consultation #${idx + 1} (${c.consultation_date || '—'})`}
                  </div>
                  <div style={{ fontSize: 11.5, color: '#475569' }}>
                    <strong>Category:</strong> {c.exposure_category || '—'} ·{' '}
                    <strong>Prescribed:</strong>{' '}
                    {[
                      c.prescribed_vaccine_type ? `PEP: ${c.prescribed_vaccine_type}` : (c.exposure_category === 'I' ? 'PEP: Not Indicated' : null),
                      c.prescribed_tt ? `TT: ${c.prescribed_tt}` : null,
                      c.prescribed_ats ? `ATS: ${c.prescribed_ats}` : null,
                      c.prescribed_rig ? `ERIG: ${c.prescribed_rig}` : null,
                    ].filter(Boolean).join(' • ') || 'None'}
                  </div>
                  {c.reassessment_decision && (
                    <div style={{ fontSize: 11, color: '#78350f', marginTop: 3 }}>
                      <strong>Doctor Decision:</strong> {String(c.reassessment_decision).replace(/_/g, ' ')}
                      {c.reassessment_notes ? ` — "${c.reassessment_notes}"` : ''}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Category I Locked Alert - When Doctor confirmed Category I without nurse administration */}
      {!form3Ready && (
        <div style={{
          backgroundColor: '#f0fdf4',
          border: '1px solid #86efac',
          borderRadius: BORDER_RADIUS,
          padding: 14,
          marginBottom: 20,
          display: 'flex',
          alignItems: 'center',
          gap: 12
        }}>
          <HugeiconsIcon icon={CheckmarkCircle02Icon} size={22} color="#16a34a" />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#166534', marginBottom: 2 }}>
              Form 3 Locked · Category I (No Nurse-Administered Treatment Required)
            </div>
            <div style={{ fontSize: 12, color: '#15803d' }}>
              {form3BlockReason || 'Doctor assessment confirmed Category I with no nurse-administered treatment required. Form 3 administration is locked. The completed record is safely preserved in patient history.'}
            </div>
          </div>
        </div>
      )}

      {/* Lock Alert - Show when form has completed doses */}
      {hasCompletedDoseInCurrentIncident && !readOnly && (
        <div style={{
          backgroundColor: '#fffbeb',
          border: '1px solid #fbbf24',
          borderRadius: BORDER_RADIUS,
          padding: 12,
          marginBottom: 20,
          display: 'flex',
          alignItems: 'center',
          gap: 10
        }}>
          <HugeiconsIcon icon={LockIcon} size={20} color="#b45309" />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: '#92400e', marginBottom: 2 }}>
              Patient Information &amp; Exposure Details Locked
            </div>
            <div style={{ fontSize: 12, color: '#78350f' }}>
              These fields cannot be edited because at least one dose has been administered for this incident. Pending vaccine doses and prescribed tetanus / immunoglobulin administrations can still be recorded.
            </div>
          </div>
        </div>
      )}

      {/* 1. EXPOSURE */}
      <FormSection title="Exposure">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16, marginBottom: 12 }}>
          <div id="field-mode_of_exposure">
            <SearchableMultiSelect
              label="Mode of exposure"
              options={configuredExposureOptions.length > 0 ? configuredExposureOptions : MODE_OF_EXPOSURE_CHIPS}
              selectedKeys={formData.mode_of_exposure}
              onToggle={handleToggleExposureMode}
              placeholder="Select mode of exposure..."
              searchPlaceholder="Search mode of exposure..."
              disabled={clinicalAssessmentLocked}
              error={fieldErrors.mode_of_exposure}
            />
          </div>

          <div id="field-body_part_affected">
            <SearchableMultiSelect
              label="Body part"
              options={configuredBodyPartOptions.length > 0 ? configuredBodyPartOptions : BODY_PART_CHIPS}
              selectedKeys={formData.body_part_affected}
              onToggle={handleToggleBodyPart}
              placeholder="Select body part..."
              searchPlaceholder="Search body part..."
              disabled={clinicalAssessmentLocked}
              error={fieldErrors.body_part_affected}
            />
          </div>
        </div>

        <div id="field-body_part_affected_text">
          <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: fieldErrors.body_part_affected_text ? '#dc2626' : 'var(--text-h, #374151)', marginBottom: 6 }}>
            Exact location (optional)
          </label>
          <input
            type="text"
            value={formData.body_part_affected_text}
            onChange={handleFieldChange('body_part_affected_text')}
            placeholder="e.g. left forearm, near the wrist"
            disabled={clinicalAssessmentLocked}
            style={{
              width: '100%',
              padding: '8px 12px',
              border: fieldErrors.body_part_affected_text ? '1.5px solid #ef4444' : '1px solid var(--input-border, #d1d5db)',
              borderRadius: BORDER_RADIUS,
              fontSize: 13,
              backgroundColor: clinicalAssessmentLocked ? 'var(--bg-secondary, #f9fafb)' : 'var(--card-bg-solid, #ffffff)',
              color: clinicalAssessmentLocked ? 'var(--text-secondary, #64748b)' : 'var(--input-text, #111827)',
              cursor: clinicalAssessmentLocked ? 'not-allowed' : undefined,
              boxSizing: 'border-box',
              outline: 'none',
              boxShadow: fieldErrors.body_part_affected_text ? '0 0 0 2px rgba(239, 68, 68, 0.15)' : 'none',
              transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
            }}
            onFocus={(e) => {
              if (fieldErrors.body_part_affected_text) {
                e.currentTarget.style.borderColor = '#ef4444';
                e.currentTarget.style.boxShadow = '0 0 0 3px rgba(239, 68, 68, 0.25)';
              } else {
                e.currentTarget.style.borderColor = '#10b981';
                e.currentTarget.style.boxShadow = '0 0 0 3px rgba(16, 185, 129, 0.2)';
              }
            }}
            onBlur={(e) => {
              if (fieldErrors.body_part_affected_text) {
                e.currentTarget.style.borderColor = '#ef4444';
                e.currentTarget.style.boxShadow = '0 0 0 2px rgba(239, 68, 68, 0.15)';
              } else {
                e.currentTarget.style.borderColor = 'var(--input-border, #d1d5db)';
                e.currentTarget.style.boxShadow = 'none';
              }
            }}
          />
          {fieldErrors.body_part_affected_text && (
            <span style={{ color: '#ef4444', fontSize: 12, fontWeight: 500, marginTop: 4, display: 'block' }}>
              {fieldErrors.body_part_affected_text}
            </span>
          )}
        </div>

        {/* Place of Exposure (Read-Only for Nurse — owned by Registration & Doctor Form 2) */}
        <div id="field-place_of_exposure" style={{ marginTop: 14 }}>
          <label
            htmlFor="nurse-place-of-exposure"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 13,
              fontWeight: 600,
              color: 'var(--text-h, #374151)',
              marginBottom: 6,
            }}
          >
            <span>Place of exposure</span>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 11,
                fontWeight: 600,
                color: '#475569',
                backgroundColor: '#f1f5f9',
                border: '1px solid #cbd5e1',
                borderRadius: 999,
                padding: '1px 8px',
              }}
            >
              <HugeiconsIcon icon={LockIcon} size={11} color="#475569" />
              Read-only
            </span>
          </label>
          <input
            id="nurse-place-of-exposure"
            type="text"
            readOnly
            disabled
            aria-readonly="true"
            value={
              (reflectedPlaceOfExposure ||
                currentIncident?.bite_place ||
                entry?.incident?.bite_place ||
                entry?.bite_incident?.bite_place ||
                entry?.biteIncident?.bite_place ||
                '').trim() || 'Not specified'
            }
            style={{
              width: '100%',
              padding: '8px 12px',
              border: '1px solid var(--input-border, #d1d5db)',
              borderRadius: BORDER_RADIUS,
              fontSize: 13,
              backgroundColor: 'var(--bg-secondary, #f8fafc)',
              color: 'var(--text-secondary, #475569)',
              cursor: 'not-allowed',
              boxSizing: 'border-box',
              outline: 'none',
            }}
          />
          <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text-secondary, #64748b)', marginTop: 4 }}>
            Recorded at Registration / Doctor Assessment and cannot be edited in Form 3.
          </span>
        </div>

        {/* Animal Section */}
        <section style={{ margin: '24px 0 0 0' }} aria-label="Animal">
          <h3
            style={{
              fontSize: 15,
              fontWeight: 700,
              color: 'var(--text, #111827)',
              margin: '0 0 16px 0',
              letterSpacing: '-0.01em',
            }}
          >
            Animal
          </h3>
          <div
            className="fm-grid fm-grid--2"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: '16px 20px',
            }}
          >
            <div id="field-animal_type">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 13,
                  fontWeight: 600,
                  color: 'var(--text-h, #374151)',
                  marginBottom: 6,
                }}
              >
                <span>Species</span>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 11,
                    fontWeight: 600,
                    color: '#475569',
                    backgroundColor: '#f1f5f9',
                    border: '1px solid #cbd5e1',
                    borderRadius: 999,
                    padding: '1px 8px',
                  }}
                >
                  <HugeiconsIcon icon={LockIcon} size={11} color="#475569" />
                  Read-only
                </span>
              </div>
              <SegmentedControl
                ariaLabel="Species (read-only from Form 2)"
                options={[
                  { value: 'dog', label: 'Dog' },
                  { value: 'cat', label: 'Cat' },
                  { value: 'other', label: 'Other' },
                ]}
                value={reflectedAnimalType || ''}
                disabled={true}
                onChange={() => {}}
              />
              {reflectedAnimalType === 'other' && (
                <div id="field-animal_type_other" style={{ marginTop: 8 }}>
                  <label
                    htmlFor="nurse-animal-type-other"
                    style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary, #475569)', marginBottom: 4 }}
                  >
                    Specify other animal
                  </label>
                  <input
                    id="nurse-animal-type-other"
                    type="text"
                    readOnly
                    disabled
                    aria-readonly="true"
                    value={reflectedAnimalTypeOther.trim() || 'Not specified'}
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      font: 'inherit',
                      border: '1px solid var(--border-color, #d1d5db)',
                      borderRadius: BORDER_RADIUS,
                      fontSize: 13,
                      backgroundColor: 'var(--bg-secondary, #f8fafc)',
                      color: 'var(--text-secondary, #475569)',
                      cursor: 'not-allowed',
                      boxSizing: 'border-box',
                      outline: 'none',
                    }}
                  />
                </div>
              )}
              <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text-secondary, #64748b)', marginTop: 4 }}>
                Reflected from Form 2 (Doctor) and cannot be edited in Form 3.
              </span>
            </div>

            <div id="field-icd_code">
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-h, #374151)', marginBottom: 6 }}>
                ICD-10 Code
              </label>
              <SearchableSelect
                size="sm"
                options={icd10Options}
                value={icdCode}
                placeholder="Select ICD-10 code..."
                searchPlaceholder="Search ICD-10 code..."
                disabled={isFormLocked}
                aria-label="ICD-10 Code"
                onChange={handleIcdCodeChange}
              />
              <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text-secondary, #64748b)', marginTop: 4 }}>
                Auto-updates based on species &amp; exposure mode
              </span>
            </div>

            {showAnimalStatus && (
            <div id="field-animal_status">
              <SegmentedControl
                label="Ownership"
                required={isAnimalStatusRequired}
                options={[
                  { value: 'owned', label: 'Owned' },
                  { value: 'stray', label: 'Stray' },
                  { value: 'unknown', label: 'Unknown' },
                ]}
                value={formData.animal_status || ''}
                disabled={clinicalAssessmentLocked}
                error={fieldErrors.animal_status}
                onChange={(val) => {
                  setFormData(prev => ({ ...prev, animal_status: val as any }));
                  setFieldErrors(fe => {
                    const next = { ...fe };
                    delete next.animal_status;
                    return next;
                  });
                }}
              />
            </div>
            )}

            {showAnimalAvailable && (
            <div id="field-animal_available">
              <SegmentedControl
                label="Available for 14-day observation"
                required={isAnimalAvailableRequired}
                options={[
                  { value: 'yes', label: 'Yes' },
                  { value: 'no', label: 'No' },
                  { value: 'unknown', label: 'Unknown' },
                ]}
                value={formData.animal_available || ''}
                disabled={clinicalAssessmentLocked}
                error={fieldErrors.animal_available}
                onChange={(val) => {
                  setFormData(prev => ({ ...prev, animal_available: val as any }));
                  setFieldErrors(fe => {
                    const next = { ...fe };
                    delete next.animal_available;
                    return next;
                  });
                }}
              />
            </div>
            )}

            {showAnimalCondition && (
            <div id="field-animal_condition">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 13,
                  fontWeight: 600,
                  color: 'var(--text-h, #374151)',
                  marginBottom: 6,
                }}
              >
                <span>Condition</span>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 11,
                    fontWeight: 600,
                    color: '#475569',
                    backgroundColor: '#f1f5f9',
                    border: '1px solid #cbd5e1',
                    borderRadius: 999,
                    padding: '1px 8px',
                  }}
                >
                  <HugeiconsIcon icon={LockIcon} size={11} color="#475569" />
                  Read-only
                </span>
              </div>
              <SegmentedControl
                ariaLabel="Condition (read-only from Form 2)"
                options={[
                  { value: 'healthy', label: 'Healthy' },
                  { value: 'sick', label: 'Sick' },
                  { value: 'died', label: 'Dead' },
                  { value: 'unknown', label: 'Unknown' },
                ]}
                value={reflectedAnimalCondition || ''}
                disabled={true}
                onChange={() => {}}
              />
              <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text-secondary, #64748b)', marginTop: 4 }}>
                Reflected from Form 2 (Doctor) and cannot be edited in Form 3.
              </span>
            </div>
            )}
          </div>
        </section>
      </FormSection>

      {/* 3. HISTORY */}
      {(showPastBiteHistory || showPriorPepStatus) && (
      <FormSection title="History">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
          {showPastBiteHistory && (
          <div id="field-past_history_bite">
            <SegmentedControl
              label="Past animal bite"
              required={isPastBiteHistoryRequired}
              options={[
                { value: 'yes', label: 'Yes' },
                { value: 'no', label: 'No' },
                { value: 'unsure', label: 'Unsure' },
              ]}
              value={formData.past_history_bite || ''}
              onChange={(val) => {
                setFormData(prev => ({
                  ...prev,
                  past_history_bite: val,
                  pep_completed:
                    val === 'no'
                      ? 'none'
                      : val === 'unsure'
                        ? 'unsure'
                        : (prev.past_history_bite === 'no' && prev.pep_completed === 'none') ||
                            (prev.past_history_bite === 'unsure' && prev.pep_completed === 'unsure')
                          ? ''
                          : prev.pep_completed,
                }));
                setFieldErrors(fe => {
                  const next = { ...fe };
                  delete next.past_history_bite;
                  if (val !== 'yes') delete next.past_bite_dates;
                  if (val === 'no' || val === 'unsure') delete next.pep_completed;
                  return next;
                });
              }}
              disabled={isFormLocked}
              error={fieldErrors.past_history_bite}
            />
          </div>
          )}

          {showPriorPepStatus && (
          <div id="field-pep_completed">
            <SegmentedControl
              label="Previous rabies vaccination"
              required={isPriorPepRequired && (!showPastBiteHistory || formData.past_history_bite === 'yes')}
              options={[
                { value: 'completed', label: 'Completed' },
                { value: 'incomplete', label: 'Incomplete' },
                { value: 'none', label: 'None' },
                { value: 'unsure', label: 'Unsure' },
              ]}
              value={
                formData.pep_completed === 'yes'
                  ? 'completed'
                  : formData.pep_completed === 'no'
                  ? 'none'
                  : formData.pep_completed || ''
              }
              onChange={(val) => {
                setFormData(prev => ({ ...prev, pep_completed: val }));
                setFieldErrors(fe => {
                  const next = { ...fe };
                  delete next.pep_completed;
                  return next;
                });
              }}
              disabled={isFormLocked}
              error={fieldErrors.pep_completed}
            />
            {patientReportedIntake?.prior_pep_date && (
              <p style={{ margin: '6px 0 0', fontSize: 11.5, color: '#64748b' }}>
                Reported prior date: <strong>{patientReportedIntake.prior_pep_date}</strong>
              </p>
            )}
          </div>
          )}
        </div>

        {showPastBiteHistory && formData.past_history_bite === 'yes' && (
          <div id="field-past_bite_dates" style={{ marginTop: 12 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: fieldErrors.past_bite_dates ? '#dc2626' : 'var(--text-h, #374151)', marginBottom: 6 }}>
              Approximate previous bite date(s)
            </label>
            <input
              type="text"
              value={formData.past_bite_dates || ''}
              onChange={handleFieldChange('past_bite_dates')}
              placeholder="Approximate previous bite date(s)"
              disabled={isFormLocked}
              style={{
                width: '100%',
                padding: '8px 12px',
                border: fieldErrors.past_bite_dates ? '1.5px solid #ef4444' : '1px solid var(--input-border, #d1d5db)',
                borderRadius: BORDER_RADIUS,
                fontSize: 13,
                backgroundColor: isFormLocked ? 'var(--bg-secondary, #f9fafb)' : 'var(--card-bg-solid, #ffffff)',
                color: isFormLocked ? 'var(--text-secondary, #64748b)' : 'var(--input-text, #111827)',
                cursor: isFormLocked ? 'not-allowed' : undefined,
                boxSizing: 'border-box',
                outline: 'none',
                boxShadow: fieldErrors.past_bite_dates ? '0 0 0 2px rgba(239, 68, 68, 0.15)' : 'none',
                transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
              }}
              onFocus={(e) => {
                if (fieldErrors.past_bite_dates) {
                  e.currentTarget.style.borderColor = '#ef4444';
                  e.currentTarget.style.boxShadow = '0 0 0 3px rgba(239, 68, 68, 0.25)';
                } else {
                  e.currentTarget.style.borderColor = '#10b981';
                  e.currentTarget.style.boxShadow = '0 0 0 3px rgba(16, 185, 129, 0.2)';
                }
              }}
              onBlur={(e) => {
                if (fieldErrors.past_bite_dates) {
                  e.currentTarget.style.borderColor = '#ef4444';
                  e.currentTarget.style.boxShadow = '0 0 0 2px rgba(239, 68, 68, 0.15)';
                } else {
                  e.currentTarget.style.borderColor = 'var(--input-border, #d1d5db)';
                  e.currentTarget.style.boxShadow = 'none';
                }
              }}
            />
            {fieldErrors.past_bite_dates && (
              <span style={{ color: '#ef4444', fontSize: 12, fontWeight: 500, marginTop: 4, display: 'block' }}>
                {fieldErrors.past_bite_dates}
              </span>
            )}
          </div>
        )}
      </FormSection>
      )}

      {/* 4. VACCINATION RECORD */}
      <FormSection title="Vaccination record" showDivider={false}>
        {inventorySetupMessage && (
          <div style={{ marginBottom: 16, padding: '10px 14px', backgroundColor: 'rgba(245, 158, 11, 0.12)', border: '1px solid #fde68a', borderRadius: BORDER_RADIUS, color: '#92400e', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
            <HugeiconsIcon icon={AlertCircleIcon} size={14} color="#92400e" />
            <span>{inventorySetupMessage}</span>
          </div>
        )}

        {(isCategory1 || doctorPlanType === 'no_vaccine') ? (
          <div style={{
            padding: '16px 18px',
            backgroundColor: '#f0fdf4',
            border: '1px solid #bbf7d0',
            borderRadius: BORDER_RADIUS,
            color: '#166534',
            fontSize: 13,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            marginBottom: 16,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
              <HugeiconsIcon icon={CheckmarkCircle02Icon} size={18} color="#16a34a" />
              <span>Category I Exposure · No Rabies PEP Vaccine Prescribed</span>
            </div>
            <p style={{ margin: 0, fontSize: 12, color: '#15803d', lineHeight: 1.5 }}>
              Per Philippine clinical guidelines, Rabies Post-Exposure Prophylaxis (PEP) vaccine is not indicated for Category I exposures.
              {hasAnyProphylaxisOrder(latestConsultation?.prophylaxis_orders)
                ? ' Record the doctor-prescribed tetanus prophylaxis administration in the section below.'
                : ' No nurse-administered treatments are indicated for this case.'}
            </p>
          </div>
        ) : (
          <>
            {/* Dose List: active/selected dose as DoseCard, other doses as DoseRow */}
            <div style={{ marginBottom: 12 }}>
              {candidateDoseList.map((dose) => {
                const isCompleted = Boolean(dose.is_completed || dose.inventory_linked);
                const isPrereqLocked = isDosePrerequisiteLocked(dose.period);
                const isScheduleLocked = isDoseScheduleLocked(dose.period);
                const isLocked = readOnly || isCompleted || isPrereqLocked || isScheduleLocked;
                const isExpanded = dose.period === currentExpandedPeriod;

                if (isExpanded) {
                  const doseIndex = doses.findIndex(d => d.period === dose.period);
                  return (
                    <DoseCard
                      key={dose.period}
                      dose={dose}
                      index={doseIndex}
                      isToday={Boolean(activeUnlockedPeriod && dose.period === activeUnlockedPeriod)}
                      isCompleted={isCompleted}
                      isLocked={isLocked}
                      prescribedVaccineType={prescribedVaccineType}
                      availableVaccineTypes={availableVaccineTypes}
                      fifoError={fifoErrors[dose.period]}
                      fieldErrors={fieldErrors}
                      readOnly={readOnly}
                      currentUser={currentUser}
                      applySignature={applySignature}
                      signatureReady={signatureReady}
                      signatureVersion={signatureVersion}
                      signatureLoadError={signatureLoadError}
                      onDoseChange={handleDoseChange}
                      onDoseVaccineTypeChange={handleDoseVaccineTypeChange}
                      onToggleSignature={setApplySignature}
                      onSignatureReady={() => setSignatureReady(true)}
                      onRefreshSignature={() => setSignatureRefresh(v => v + 1)}
                    />
                  );
                }

                return (
                  <DoseRow
                    key={dose.period}
                    dose={dose}
                    isCompleted={isCompleted}
                    isPrerequisiteLocked={isPrereqLocked || isScheduleLocked}
                    prereqPeriod={isPrereqLocked ? PREREQ[dose.period] : (dose.scheduled_date ? `scheduled date (${dose.scheduled_date.slice(0, 10)})` : 'scheduled follow-up date')}
                    onClick={() => setSelectedPeriod(dose.period)}
                  />
                );
              })}
            </div>

            {/* Subtle helper line */}
            <p style={{ fontSize: 12, color: '#64748b', marginTop: 12, marginBottom: 0 }}>Automatic FIFO stock deduction on save · Cross-clinic continuity supported</p>
          </>
        )}
      </FormSection>

      {/* PROPHYLAXIS (ATS / TT / RIG) ADMINISTRATION IF PRESCRIBED */}
      {hasAnyProphylaxisOrder(latestConsultation?.prophylaxis_orders) && (
        <div style={{ marginTop: 24, borderTop: '1px solid var(--border-color, #e5e7eb)', paddingTop: 20 }}>
          <ProphylaxisAdministrationSection
            orders={latestConsultation?.prophylaxis_orders}
            stock={prophylaxisStock}
            presetSpecs={prophylaxisPresetSpecs}
            records={prophylaxisRecords}
            value={prophylaxisAdministrations}
            onChange={setProphylaxisAdministrations}
            disabled={readOnly || saving || !form3Ready}
            today={getLocalDateString()}
            defaultInfiltrationSite={
              formData.body_part_affected_text.trim() ||
              configuredBodyPartOptions
                .filter((opt) => Boolean((formData.body_part_affected as Record<string, boolean>)[opt.key]))
                .map((opt) => opt.label)
                .join(', ')
            }
          />
        </div>
      )}

      {/* Sticky footer for inline mode */}
      {inline && (
        <div
          style={{
            position: 'sticky',
            bottom: 0,
            background: 'var(--card-bg-solid, #ffffff)',
            borderTop: '1px solid var(--border-color, #e5e7eb)',
            padding: '16px 0',
            marginTop: 24,
            display: 'flex',
            justifyContent: 'flex-end',
            alignItems: 'center',
            gap: 12,
            zIndex: 10,
          }}
        >
          <DraftStatusBadge status={draft.status} savedAt={draft.savedAt} style={{ marginRight: 'auto' }} />
          {error && (
            <span style={{ fontSize: 13, color: '#ef4444', marginRight: 12, fontWeight: 500 }}>
              {error}
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            style={{
              padding: '8px 20px',
              fontSize: 13,
              fontWeight: 600,
              borderRadius: BORDER_RADIUS,
              border: '1px solid var(--border-color, #d1d5db)',
              background: 'var(--card-bg-solid, #ffffff)',
              color: 'var(--text-secondary, #475569)',
              cursor: saving ? 'not-allowed' : 'pointer',
              transition: 'all 0.15s ease',
            }}
          >
            {readOnly ? 'Close' : 'Cancel'}
          </button>

          {!readOnly && (
            <button
              type="button"
              onClick={handleSubmit}
              disabled={saving || currentUser?.role === 'triage' || !form3Ready || !hasActionableSubmission}
              style={{
                padding: '8px 20px',
                fontSize: 13,
                fontWeight: 600,
                borderRadius: BORDER_RADIUS,
                border: 'none',
                background: visitOutcome === 'not_administered' ? '#dc2626' : '#047857',
                color: '#ffffff',
                cursor: (saving || currentUser?.role === 'triage' || !form3Ready || !hasActionableSubmission) ? 'not-allowed' : 'pointer',
                opacity: (saving || currentUser?.role === 'triage' || !form3Ready || !hasActionableSubmission) ? 0.6 : 1,
                transition: 'background-color 0.15s ease',
                boxShadow: '0 1px 2px rgba(0, 0, 0, 0.05)',
              }}
            >
              {saving
                ? 'Saving…'
                : visitOutcome === 'not_administered'
                  ? 'Save Unadministered Visit Outcome'
                  : (isCategory1 || doctorPlanType === 'no_vaccine')
                    ? 'Save prophylaxis administration'
                    : activeUnlockedPeriod
                      ? `Save and record ${activeUnlockedPeriod}`
                      : prophylaxisAdministrations.length > 0
                        ? 'Save prophylaxis administration'
                        : 'No Dose Due Today'}
            </button>
          )}
        </div>
      )}

      <DohTransferSlipModal
        open={transferModalOpen}
        onClose={() => setTransferModalOpen(false)}
        patient={entry?.patient}
        incident={currentIncident || entry?.incident}
        treatmentRecords={existingRecordsData}
      />
    </div>
  );

  if (inline) return formContent;

  return (
    <FormModal
      title="New Treatment Record"
      subtitle="TAGOLOAN ANIMAL BITE TREATMENT CENTER — Official Form"
      onClose={onClose}
      maxWidth={1000}
      footer={
        <>
          <DraftStatusBadge status={draft.status} savedAt={draft.savedAt} style={{ marginRight: 'auto' }} />
          {error && <p style={{ flex: 1, fontSize: 13, color: '#ef4444', margin: 0, alignSelf: 'center' }}>{error}</p>}
          <button className="fm-btn fm-btn--cancel" onClick={onClose} disabled={saving}>{readOnly ? 'Close' : 'Cancel'}</button>
          {!readOnly && (
            <button className="fm-btn fm-btn--submit" onClick={handleSubmit} disabled={saving || currentUser?.role === 'triage' || !form3Ready || !hasActionableSubmission}>
              {saving
                ? 'Saving…'
                : visitOutcome === 'not_administered'
                  ? 'Save Unadministered Visit Outcome'
                  : (isCategory1 || doctorPlanType === 'no_vaccine')
                    ? 'Save prophylaxis administration'
                    : activeUnlockedPeriod
                      ? `Save and record ${activeUnlockedPeriod}`
                      : prophylaxisAdministrations.length > 0
                        ? 'Save prophylaxis administration'
                        : 'No Dose Due Today'}
            </button>
          )}
        </>
      }
    >
      {formContent}
    </FormModal>
  );
}
