import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Modal } from '@mui/material';
import api from '../../../shared/services/api';
import { isValidFourDigitYearDate, sanitizeDateInput } from '../../../shared/utils/date';
import { formatPhilHealthNumber } from '../../../shared/utils';
import {
  PATIENT_SUFFIX_OPTIONS,
  normalizePatientSuffix,
  type Patient,
  type PsgcItem,
} from '../types';
import {
  MISAMIS_ORIENTAL_MUNICIPALITIES,
  FALLBACK_BARANGAYS,
} from '../hooks/useAddressLocation';
import { getPatientMemberships } from '../utils/memberships';
import FormModal from '../../../components/forms/FormModal';
import { SearchableSelect } from '../../../components/forms/SearchableSelect';
import ButtonSpinner from '../../../components/common/ButtonSpinner';
import { useFormDraft } from '../../../shared/hooks/useFormDraft';
import DraftStatusBadge from '../../../shared/components/DraftStatusBadge';
import { useClinicModuleConfig } from '../../../hooks/useClinicModuleConfig';
import { RegistrationDialog } from './AddPatientModal/RegistrationDialog.styles';
import { PatientFormContent } from '../styles/AddPatientModal.styles';
import { FormField } from './AddPatientModal/sections/FormField';
import {
  RegistrationErrors,
  advanceOnEnter,
  focusFirstError,
} from './AddPatientModal/registrationAccessibility';

const PSGC_API = 'https://psgc.gitlab.io/api';
const MISAMIS_ORIENTAL_CODE = '104300000';
const DEFAULT_PROVINCE = 'Misamis Oriental';

// Module-level caches prevent repeated PSGC network calls across modal opens
let cachedMunicipalities: PsgcItem[] | null = null;
const cachedBarangaysByMun = new Map<string, PsgcItem[]>();

type PatientRecord = Patient & {
  id?: number | string;
  sex?: string;
  phone?: string;
  suffix?: string;
  philhealth_no?: string;
  emergency_contact_name?: string;
  emergency_contact_number?: string;
  emergency_contact_phone?: string;
  details?: Record<string, unknown> | null;
};

interface PatientEditModalProps {
  open: boolean;
  patient: Patient | null;
  onClose: () => void;
  onSave: (updatedPatient: PatientRecord) => void;
}

interface PatientEditFormData {
  // Legal Identity & Record Identifiers (Admin/Reg only)
  first_name: string;
  middle_name: string;
  no_middle_name: boolean;
  last_name: string;
  suffix: string;
  date_of_birth: string;
  gender: string;
  philhealth_no: string;

  // Contact Information (All staff)
  contact_number: string;
  email: string;
  emergency_contact_name: string;
  emergency_contact_number: string;

  // Address Details (All staff)
  address_purok: string;
  address_barangay: string;
  address_municipality: string;
  province: string;
  address: string;
}

type StringFieldKey = Exclude<keyof PatientEditFormData, 'no_middle_name'>;

interface ApiErrorLike {
  response?: {
    data?: {
      message?: string;
      errors?: Record<string, string[] | string>;
    };
  };
}

const EMPTY_FORM: PatientEditFormData = {
  first_name: '',
  middle_name: '',
  no_middle_name: false,
  last_name: '',
  suffix: '',
  date_of_birth: '',
  gender: '',
  philhealth_no: '',
  contact_number: '',
  email: '',
  emergency_contact_name: '',
  emergency_contact_number: '',
  address_purok: '',
  address_barangay: '',
  address_municipality: '',
  province: DEFAULT_PROVINCE,
  address: '',
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PH_MOBILE_REGEX = /^09\d{9}$/;

function asString(value: unknown): string {
  return typeof value === 'string' ? value : value == null ? '' : String(value);
}

function collapseSpaces(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

function normalizePhMobileInput(value: string): string {
  let digits = value.replace(/\D/g, '');
  // Forgiving paste support: convert +639XXXXXXXXX / 639XXXXXXXXX -> 09XXXXXXXXX
  if (digits.startsWith('639') && digits.length >= 12) {
    digits = `0${digits.slice(2)}`;
  }
  return digits.slice(0, 11);
}

function normalizeLocationKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^(?:city of|municipality of|brgy\.?|barangay)\s+/i, '')
    .replace(/\s+/g, ' ');
}

function findMatchingLocation(items: PsgcItem[], rawName: string): PsgcItem | null {
  const target = rawName.trim();
  if (!target) return null;

  const exact = items.find((item) => item.name.toLowerCase() === target.toLowerCase());
  if (exact) return exact;

  const normalizedTarget = normalizeLocationKey(target);
  return items.find((item) => normalizeLocationKey(item.name) === normalizedTarget) ?? null;
}

function composeCompleteAddress(
  purok: string,
  barangay: string,
  municipality: string,
  province: string
): string {
  const parts = [purok.trim(), barangay.trim(), municipality.trim()];
  if (municipality.trim() || barangay.trim()) {
    parts.push((province || DEFAULT_PROVINCE).trim());
  }
  return parts.filter(Boolean).join(', ');
}

function getStoredUserRole(): string {
  try {
    const raw = localStorage.getItem('userData') || localStorage.getItem('user');
    if (!raw) return '';
    const parsed = JSON.parse(raw) as { role?: string; user?: { role?: string } };
    return parsed.role ?? parsed.user?.role ?? '';
  } catch {
    return '';
  }
}

function mapPatientToForm(data: PatientRecord | null | undefined): PatientEditFormData {
  const details = (data?.details as Record<string, unknown> | null | undefined) || {};
  const memberships = getPatientMemberships(data);
  const philhealthMembership = memberships.find((m) => m.membership_type === 'philhealth');
  const rawPhilHealth =
    philhealthMembership?.membership_id_no ||
    asString(details.philhealth_no) ||
    asString(data?.philhealth_no);
  const rawDob = asString(data?.date_of_birth);
  const rawGender = (asString(data?.gender) || asString(data?.sex)).toLowerCase();
  const normalizedGender = rawGender === 'male' || rawGender === 'female' ? rawGender : '';

  const middleName = asString(data?.middle_name);
  const addressPurok = asString(details.address_purok);
  const addressBarangay = asString(details.address_barangay);
  const addressMunicipality = asString(details.address_municipality);
  const province = asString(details.province) || DEFAULT_PROVINCE;
  const savedAddress = asString(data?.address);

  return {
    first_name: asString(data?.first_name),
    middle_name: middleName,
    no_middle_name: middleName.trim() === '',
    last_name: asString(data?.last_name),
    suffix: normalizePatientSuffix(asString(details.suffix) || asString(data?.suffix)),
    date_of_birth: rawDob ? rawDob.split('T')[0] : '',
    gender: normalizedGender,
    philhealth_no: rawPhilHealth ? formatPhilHealthNumber(rawPhilHealth) : '',

    contact_number: normalizePhMobileInput(asString(data?.contact_number) || asString(data?.phone)),
    email: asString(data?.email),
    emergency_contact_name:
      asString(details.emergency_contact_name) || asString(data?.emergency_contact_name),
    emergency_contact_number: normalizePhMobileInput(
      asString(details.emergency_contact_number) ||
        asString(data?.emergency_contact_number) ||
        asString(data?.emergency_contact_phone)
    ),

    address_purok: addressPurok,
    address_barangay: addressBarangay,
    address_municipality: addressMunicipality,
    province,
    address:
      savedAddress ||
      composeCompleteAddress(addressPurok, addressBarangay, addressMunicipality, province),
  };
}

function computeAgeLabel(dob: string): string | null {
  if (!dob || !isValidFourDigitYearDate(dob)) return null;
  const birth = new Date(`${dob}T00:00:00`);
  if (Number.isNaN(birth.getTime())) return null;
  const today = new Date();
  if (birth > today) return null;

  let years = today.getFullYear() - birth.getFullYear();
  const monthDiff = today.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
    years -= 1;
  }
  if (years < 0 || years > 130) return null;
  if (years === 0) {
    const months = Math.max(
      0,
      (today.getFullYear() - birth.getFullYear()) * 12 + (today.getMonth() - birth.getMonth())
    );
    return `Age: ${months} ${months === 1 ? 'month' : 'months'} old`;
  }
  return `Age: ${years} ${years === 1 ? 'year' : 'years'} old`;
}

export default function PatientEditModal({
  open,
  patient,
  onClose,
  onSave,
}: PatientEditModalProps) {
  if (!open || !patient) return null;

  const typedPatient = patient as PatientRecord;
  const patientRecordId = typedPatient.patient_id ?? typedPatient.id;

  return (
    <PatientEditModalContent
      key={String(patientRecordId ?? 'patient')}
      patient={typedPatient}
      patientRecordId={patientRecordId}
      onClose={onClose}
      onSave={onSave}
    />
  );
}

interface PatientEditModalContentProps {
  patient: PatientRecord;
  patientRecordId: number | string | undefined;
  onClose: () => void;
  onSave: (updatedPatient: PatientRecord) => void;
}

function PatientEditModalContent({
  patient,
  patientRecordId,
  onClose,
  onSave,
}: PatientEditModalContentProps) {
  const { isFieldVisible, isFieldRequired, isSectionEnabled } = useClinicModuleConfig();
  const [userRole] = useState<string>(() => getStoredUserRole());
  const isAdminOrReg = ['admin', 'registration', 'developer'].includes(userRole);

  const patientDraftKey = patientRecordId ? `patient-demographics-${patientRecordId}` : null;
  const draft = useFormDraft(patientDraftKey);

  const [initialState] = useState<{
    baseline: PatientEditFormData;
    initialForm: PatientEditFormData;
    hasDraft: boolean;
  }>(() => {
    const baseline = mapPatientToForm(patient);
    const savedDraft = draft.readDraft<PatientEditFormData>();
    if (savedDraft) {
      return {
        baseline,
        initialForm: { ...EMPTY_FORM, ...savedDraft },
        hasDraft: true,
      };
    }
    return {
      baseline,
      initialForm: baseline,
      hasDraft: false,
    };
  });

  const [fullPatient, setFullPatient] = useState<PatientRecord>(patient);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [restoredFromDraft, setRestoredFromDraft] = useState(initialState.hasDraft);
  const [formData, setFormData] = useState<PatientEditFormData>(initialState.initialForm);
  const [baselineData, setBaselineData] = useState<PatientEditFormData>(initialState.baseline);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [editedFields, setEditedFields] = useState<Partial<Record<StringFieldKey, boolean>>>({});

  // PSGC location state for searchable Municipality -> Barangay cascading dropdowns
  const [municipalities, setMunicipalities] = useState<PsgcItem[]>(
    () => cachedMunicipalities ?? MISAMIS_ORIENTAL_MUNICIPALITIES
  );
  const [loadingMun, setLoadingMun] = useState(false);
  const [barangays, setBarangays] = useState<PsgcItem[]>([]);
  const [loadingBrgy, setLoadingBrgy] = useState(false);
  const [brgyFetchError, setBrgyFetchError] = useState(false);
  const [brgyRetryToken, setBrgyRetryToken] = useState(0);

  const formRef = useRef<HTMLFormElement>(null);
  const summaryRef = useRef<HTMLParagraphElement>(null);

  const todayIso = useMemo(() => new Date().toISOString().split('T')[0], []);

  const showPhilHealth =
    isSectionEnabled('gov_programs_section_enabled') && isFieldVisible('philhealth_no');
  const showAddressSection = isSectionEnabled('address_section_enabled');
  const showMunicipality = isFieldVisible('address_municipality');
  const showBarangay = isFieldVisible('address_barangay');
  const showPurok = isFieldVisible('address_purok');
  const showProvince = isFieldVisible('province');

  const municipalityRequired =
    showAddressSection && showMunicipality && isFieldRequired('address_municipality');
  const barangayRequired =
    showAddressSection && showBarangay && isFieldRequired('address_barangay');
  const purokRequired = showAddressSection && showPurok && isFieldRequired('address_purok');

  // Hydrate latest patient details & memberships from API
  useEffect(() => {
    if (!patientRecordId) return;
    let cancelled = false;

    api
      .get(`/patients/${patientRecordId}`)
      .then(({ data }) => {
        if (cancelled || !data) return;
        const record = data as PatientRecord;
        setFullPatient(record);
        const hydrated = mapPatientToForm(record);
        setBaselineData(hydrated);
        if (!initialState.hasDraft) {
          setFormData(hydrated);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [patientRecordId, initialState.hasDraft]);

  // Fetch canonical Misamis Oriental municipalities from PSGC (with instant built-in fallback)
  useEffect(() => {
    if (!showAddressSection || !showMunicipality || cachedMunicipalities) return;
    let cancelled = false;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);

    Promise.resolve().then(() => {
      if (!cancelled) setLoadingMun(true);
    });

    fetch(`${PSGC_API}/provinces/${MISAMIS_ORIENTAL_CODE}/cities-municipalities/`, {
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error('PSGC municipality fetch failed');
        return res.json() as Promise<PsgcItem[]>;
      })
      .then((list) => {
        if (cancelled || !Array.isArray(list) || list.length === 0) return;
        const sorted = [...list].sort((a, b) => a.name.localeCompare(b.name));
        cachedMunicipalities = sorted;
        setMunicipalities(sorted);
      })
      .catch(() => {
        // Built-in MISAMIS_ORIENTAL_MUNICIPALITIES covers all 26 cities/municipalities
      })
      .finally(() => {
        clearTimeout(timer);
        if (!cancelled) setLoadingMun(false);
      });

    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [showAddressSection, showMunicipality]);

  const selectedMunicipality = useMemo(
    () => findMatchingLocation(municipalities, formData.address_municipality),
    [municipalities, formData.address_municipality]
  );
  const selectedMunicipalityCode = selectedMunicipality?.code ?? '';

  // Fetch canonical barangays for the selected municipality (cached per municipality code)
  useEffect(() => {
    if (!showAddressSection || !showBarangay || !selectedMunicipalityCode) return;
    if (cachedBarangaysByMun.has(selectedMunicipalityCode)) return;

    let cancelled = false;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);

    Promise.resolve().then(() => {
      if (!cancelled) {
        setLoadingBrgy(true);
        setBrgyFetchError(false);
      }
    });

    fetch(`${PSGC_API}/cities-municipalities/${selectedMunicipalityCode}/barangays/`, {
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error('PSGC barangay fetch failed');
        return res.json() as Promise<PsgcItem[]>;
      })
      .then((list) => {
        if (cancelled) return;
        if (Array.isArray(list) && list.length > 0) {
          const sorted = [...list].sort((a, b) => a.name.localeCompare(b.name));
          cachedBarangaysByMun.set(selectedMunicipalityCode, sorted);
          setBarangays(sorted);
          setBrgyFetchError(false);
        } else {
          throw new Error('Empty barangay list');
        }
      })
      .catch(() => {
        if (cancelled) return;
        const fallbacks = FALLBACK_BARANGAYS[selectedMunicipalityCode] || [];
        if (fallbacks.length > 0) {
          const sorted = [...fallbacks].sort((a, b) => a.name.localeCompare(b.name));
          setBarangays(sorted);
          setBrgyFetchError(false);
        } else {
          setBarangays([]);
          setBrgyFetchError(true);
        }
      })
      .finally(() => {
        clearTimeout(timer);
        if (!cancelled) setLoadingBrgy(false);
      });

    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [showAddressSection, showBarangay, selectedMunicipalityCode, brgyRetryToken]);

  const activeBarangays = useMemo(() => {
    if (!selectedMunicipalityCode) return [];
    return cachedBarangaysByMun.get(selectedMunicipalityCode) ?? barangays;
  }, [selectedMunicipalityCode, barangays]);

  const selectedBarangay = useMemo(
    () => findMatchingLocation(activeBarangays, formData.address_barangay),
    [activeBarangays, formData.address_barangay]
  );

  const legacyMunicipalityWarning =
    showMunicipality && formData.address_municipality.trim() !== '' && !selectedMunicipality;

  const legacyBarangayWarning =
    showBarangay &&
    Boolean(selectedMunicipality) &&
    !loadingBrgy &&
    activeBarangays.length > 0 &&
    formData.address_barangay.trim() !== '' &&
    !selectedBarangay;

  const resolvedMunName = selectedMunicipality?.name ?? formData.address_municipality.trim();
  const resolvedBrgyName = selectedBarangay?.name ?? formData.address_barangay.trim();

  const composedFullAddress = useMemo(() => {
    const composed = composeCompleteAddress(
      showPurok ? formData.address_purok : '',
      showBarangay ? resolvedBrgyName : '',
      showMunicipality ? resolvedMunName : '',
      formData.province || DEFAULT_PROVINCE
    );
    return composed || formData.address;
  }, [
    showPurok,
    showBarangay,
    showMunicipality,
    formData.address_purok,
    resolvedBrgyName,
    resolvedMunName,
    formData.province,
    formData.address,
  ]);

  const setOrClearFieldError = useCallback((field: string, errMsg: string) => {
    setFieldErrors((prev) => {
      if (!errMsg) {
        if (!prev[field]) return prev;
        const copy = { ...prev };
        delete copy[field];
        return copy;
      }
      return { ...prev, [field]: errMsg };
    });
  }, []);

  const validateField = (
    field: StringFieldKey,
    value: string,
    dataSnapshot: PatientEditFormData = formData
  ): string => {
    const trimmed = value.trim();

    if (field === 'first_name' && isAdminOrReg && !trimmed) {
      return 'First name is required.';
    }
    if (field === 'last_name' && isAdminOrReg && !trimmed) {
      return 'Last name is required.';
    }
    if (field === 'gender' && isAdminOrReg && trimmed !== 'male' && trimmed !== 'female') {
      return 'Please select sex.';
    }
    if (field === 'date_of_birth' && isAdminOrReg) {
      if (!trimmed) return 'Date of birth is required.';
      if (!isValidFourDigitYearDate(trimmed)) {
        return 'Enter a valid date with a 4-digit year.';
      }
      if (trimmed > todayIso) {
        return 'Date of birth cannot be in the future.';
      }
    }
    if (field === 'philhealth_no' && isAdminOrReg && showPhilHealth && trimmed) {
      const digits = trimmed.replace(/\D/g, '');
      if (digits.length !== 12) {
        return 'PhilHealth PIN must be exactly 12 digits (XX-XXXXXXXXX-X).';
      }
    }
    if (field === 'contact_number' && trimmed && !PH_MOBILE_REGEX.test(trimmed)) {
      return 'Mobile number must start with 09 and contain 11 digits.';
    }
    if (field === 'email' && trimmed && !EMAIL_REGEX.test(trimmed)) {
      return 'Enter a valid email address (e.g. patient@example.com).';
    }
    if (field === 'emergency_contact_number' && trimmed && !PH_MOBILE_REGEX.test(trimmed)) {
      return 'Emergency contact phone must start with 09 and contain 11 digits.';
    }
    if (field === 'address_municipality' && showAddressSection && showMunicipality) {
      if (municipalityRequired && !trimmed) {
        return 'Select a city or municipality from the list.';
      }
      if (trimmed && !findMatchingLocation(municipalities, trimmed)) {
        return 'Select a valid Misamis Oriental city or municipality.';
      }
    }
    if (field === 'address_barangay' && showAddressSection && showBarangay) {
      if (barangayRequired && !trimmed) {
        return 'Select a barangay from the list.';
      }
      const munMatch = findMatchingLocation(municipalities, dataSnapshot.address_municipality);
      const list = munMatch ? (cachedBarangaysByMun.get(munMatch.code) ?? barangays) : [];
      if (trimmed && munMatch && list.length > 0 && !findMatchingLocation(list, trimmed)) {
        return `Select an official barangay in ${munMatch.name}.`;
      }
    }
    if (field === 'address_purok' && purokRequired && !trimmed) {
      return 'Purok / Zone / Street is required.';
    }
    return '';
  };

  const validateAll = (data: PatientEditFormData): Record<string, string> => {
    const fieldsToCheck: StringFieldKey[] = [
      'last_name',
      'first_name',
      'gender',
      'date_of_birth',
      'philhealth_no',
      'address_municipality',
      'address_barangay',
      'address_purok',
      'contact_number',
      'email',
      'emergency_contact_number',
    ];
    const errors: Record<string, string> = {};
    for (const f of fieldsToCheck) {
      const msg = validateField(f, data[f], data);
      if (msg) errors[f] = msg;
    }
    return errors;
  };

  const updateFormState = (updater: (prev: PatientEditFormData) => PatientEditFormData) => {
    setFormData((prev) => {
      const next = updater(prev);
      draft.saveDraft(next);
      return next;
    });
    if (error) setError('');
  };

  const handleInputChange =
    (field: StringFieldKey) => (e: React.ChangeEvent<HTMLInputElement>) => {
      let val = e.target.value;
      if (field === 'date_of_birth') {
        val = sanitizeDateInput(val);
      } else if (field === 'contact_number' || field === 'emergency_contact_number') {
        val = normalizePhMobileInput(val);
      } else if (field === 'philhealth_no') {
        val = formatPhilHealthNumber(val);
      }

      setEditedFields((prev) => ({ ...prev, [field]: true }));
      updateFormState((prev) => {
        const next: PatientEditFormData = {
          ...prev,
          [field]: val,
          ...(field === 'middle_name' && val.trim() !== '' ? { no_middle_name: false } : {}),
        };
        if (field === 'address_purok') {
          next.address = composeCompleteAddress(
            val,
            showBarangay
              ? (findMatchingLocation(activeBarangays, prev.address_barangay)?.name ??
                  prev.address_barangay)
              : '',
            showMunicipality
              ? (findMatchingLocation(municipalities, prev.address_municipality)?.name ??
                  prev.address_municipality)
              : '',
            prev.province || DEFAULT_PROVINCE
          );
        }
        return next;
      });

      if (fieldErrors[field]) {
        setOrClearFieldError(field, validateField(field, val));
      }
    };

  const handleBlur = (field: StringFieldKey) => () => {
    if (!editedFields[field]) return;
    setOrClearFieldError(field, validateField(field, formData[field]));
  };

  const handleMunicipalitySelect = (code: string) => {
    const mun = municipalities.find((m) => m.code === code) ?? null;
    const nextMunName = mun?.name ?? '';
    const munChanged =
      normalizeLocationKey(nextMunName) !== normalizeLocationKey(formData.address_municipality);

    setEditedFields((prev) => ({
      ...prev,
      address_municipality: true,
      ...(munChanged ? { address_barangay: true } : {}),
    }));

    updateFormState((prev) => {
      const nextBarangay = munChanged ? '' : prev.address_barangay;
      return {
        ...prev,
        address_municipality: nextMunName,
        address_barangay: nextBarangay,
        address: composeCompleteAddress(
          showPurok ? prev.address_purok : '',
          showBarangay ? nextBarangay : '',
          nextMunName,
          prev.province || DEFAULT_PROVINCE
        ),
      };
    });

    if (fieldErrors.address_municipality) {
      setOrClearFieldError(
        'address_municipality',
        validateField('address_municipality', nextMunName)
      );
    }
    if (munChanged && fieldErrors.address_barangay) {
      setOrClearFieldError('address_barangay', '');
    }
  };

  const handleBarangaySelect = (code: string) => {
    const brgy = activeBarangays.find((b) => b.code === code) ?? null;
    const nextBrgyName = brgy?.name ?? '';

    setEditedFields((prev) => ({ ...prev, address_barangay: true }));
    updateFormState((prev) => {
      const munName =
        findMatchingLocation(municipalities, prev.address_municipality)?.name ??
        prev.address_municipality;
      return {
        ...prev,
        address_barangay: nextBrgyName,
        address: composeCompleteAddress(
          showPurok ? prev.address_purok : '',
          nextBrgyName,
          showMunicipality ? munName : '',
          prev.province || DEFAULT_PROVINCE
        ),
      };
    });

    if (fieldErrors.address_barangay) {
      setOrClearFieldError('address_barangay', validateField('address_barangay', nextBrgyName));
    }
  };

  const handleResetChanges = () => {
    setFormData(baselineData);
    setFieldErrors({});
    setEditedFields({});
    setError('');
    setRestoredFromDraft(false);
    draft.clearDraft();
  };

  const isDirty = useMemo(
    () =>
      (Object.keys(EMPTY_FORM) as Array<keyof PatientEditFormData>).some(
        (k) => formData[k] !== baselineData[k]
      ),
    [formData, baselineData]
  );

  const handleSubmit = async () => {
    if (loading || !patientRecordId) return;

    const validationErrors = validateAll(formData);
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      setError('Please review the highlighted fields below before saving.');
      requestAnimationFrame(() => {
        if (formRef.current) {
          focusFirstError(formRef.current, summaryRef.current);
        }
      });
      return;
    }

    setLoading(true);
    setError('');
    setSuccessMsg('');

    try {
      const payload: Record<string, unknown> = {
        contact_number: formData.contact_number.trim() || null,
        email: formData.email.trim() ? formData.email.trim().toLowerCase() : null,
        emergency_contact_name: collapseSpaces(formData.emergency_contact_name) || null,
        emergency_contact_number: formData.emergency_contact_number.trim() || null,
      };

      if (showAddressSection) {
        const canonicalMunicipality =
          selectedMunicipality?.name ?? collapseSpaces(formData.address_municipality);
        const canonicalBarangay =
          selectedBarangay?.name ?? collapseSpaces(formData.address_barangay);
        const cleanPurok = collapseSpaces(formData.address_purok);
        const cleanProvince = (formData.province || DEFAULT_PROVINCE).trim();

        // Only send the composite address when both municipality and barangay are editable
        if (showMunicipality && showBarangay) {
          payload.address =
            composeCompleteAddress(
              showPurok ? cleanPurok : '',
              canonicalBarangay,
              canonicalMunicipality,
              cleanProvince
            ) || null;
        }
        if (showPurok) {
          payload.address_purok = cleanPurok || null;
        }
        if (showBarangay) {
          payload.address_barangay = canonicalBarangay || null;
        }
        if (showMunicipality) {
          payload.address_municipality = canonicalMunicipality || null;
        }
        if (showProvince) {
          payload.province = cleanProvince || DEFAULT_PROVINCE;
        }
      }

      // Only include legal identity fields if user has permission
      if (isAdminOrReg) {
        payload.first_name = collapseSpaces(formData.first_name);
        payload.middle_name = formData.no_middle_name
          ? null
          : collapseSpaces(formData.middle_name) || null;
        payload.last_name = collapseSpaces(formData.last_name);
        payload.suffix = formData.suffix.trim() || null;
        payload.gender = formData.gender;
        if (formData.date_of_birth) payload.date_of_birth = formData.date_of_birth;

        // Preserve all existing memberships (4Ps, DSWD-NHTS, Senior, PWD, IP, PhilHealth status/category)
        // when philhealth_no changes, since backend syncForPatient() replaces the memberships table.
        const currentPin = formData.philhealth_no.trim();
        const baselinePin = baselineData.philhealth_no.trim();
        if (showPhilHealth && currentPin !== baselinePin) {
          const existingMemberships = getPatientMemberships(fullPatient);
          const otherMemberships = existingMemberships.filter(
            (m) => m.membership_type !== 'philhealth'
          );
          const existingPhilHealth = existingMemberships.find(
            (m) => m.membership_type === 'philhealth'
          );

          if (currentPin) {
            payload.memberships = [
              {
                membership_type: 'philhealth',
                is_active: true,
                status_value: existingPhilHealth?.status_value ?? null,
                category: existingPhilHealth?.category ?? null,
                membership_id_no: currentPin,
              },
              ...otherMemberships,
            ];
            payload.philhealth_no = currentPin;
          } else if (existingPhilHealth) {
            const keepPhilHealthMeta = Boolean(
              existingPhilHealth.status_value || existingPhilHealth.category
            );
            payload.memberships = keepPhilHealthMeta
              ? [{ ...existingPhilHealth, membership_id_no: null }, ...otherMemberships]
              : otherMemberships;
            payload.philhealth_no = null;
          }
        }
      }

      const res = await api.put(`/patients/${patientRecordId}`, payload);
      setSuccessMsg('Patient demographic details updated successfully.');
      draft.clearDraft();
      setRestoredFromDraft(false);
      const updatedRecord: PatientRecord =
        (res.data?.patient as PatientRecord | undefined) ||
        ({ ...fullPatient, ...payload } as PatientRecord);
      setTimeout(() => {
        onSave(updatedRecord);
        onClose();
      }, 500);
    } catch (err: unknown) {
      const apiErr = err as ApiErrorLike;
      const serverErrors = apiErr?.response?.data?.errors;
      if (serverErrors && typeof serverErrors === 'object') {
        const mapped: Record<string, string> = {};
        for (const [key, val] of Object.entries(serverErrors)) {
          const msg = Array.isArray(val) ? val[0] : String(val);
          if (key in EMPTY_FORM) {
            mapped[key] = msg;
          }
        }
        if (Object.keys(mapped).length > 0) {
          setFieldErrors((prev) => ({ ...prev, ...mapped }));
        }
      }
      setError(
        apiErr?.response?.data?.message || 'Failed to update patient information. Please try again.'
      );
      requestAnimationFrame(() => {
        if (formRef.current) {
          focusFirstError(formRef.current, summaryRef.current);
        }
      });
    } finally {
      setLoading(false);
    }
  };

  const suffixValue = normalizePatientSuffix(formData.suffix);
  const hasLegacySuffix =
    suffixValue !== '' && !(PATIENT_SUFFIX_OPTIONS as readonly string[]).includes(suffixValue);
  const suffixOptions = useMemo(
    () => [
      { value: '', label: 'None' },
      ...PATIENT_SUFFIX_OPTIONS.map((opt) => ({ value: opt, label: opt })),
      ...(hasLegacySuffix ? [{ value: suffixValue, label: suffixValue }] : []),
    ],
    [hasLegacySuffix, suffixValue]
  );

  const municipalityOptions = useMemo(
    () => municipalities.map((item) => ({ value: item.code, label: item.name })),
    [municipalities]
  );

  const barangayOptions = useMemo(
    () => activeBarangays.map((item) => ({ value: item.code, label: item.name })),
    [activeBarangays]
  );

  const ageLabel = computeAgeLabel(formData.date_of_birth);
  const displayPatientName = [patient.first_name, patient.last_name].filter(Boolean).join(' ');

  // MUI Modal wrapper suspends any underlying PatientDetailsModal focus trap while letting
  // SearchableSelect portals (z-index 1650) receive focus cleanly via disableEnforceFocus.
  return (
    <Modal
      open
      onClose={loading ? undefined : onClose}
      hideBackdrop
      disableEnforceFocus
      sx={{ zIndex: 1400 }}
    >
      <RegistrationDialog>
        <FormModal
          title="Update Patient Demographics — Form 1"
          subtitle={`Patient #${patient.patient_number || patientRecordId} · ${displayPatientName}`}
          onClose={() => {
            if (!loading) onClose();
          }}
          maxWidth={900}
          footer={
            <>
              <DraftStatusBadge
                status={draft.status}
                savedAt={draft.savedAt}
                style={{ marginRight: 'auto' }}
              />
              {(isDirty || restoredFromDraft) && !loading && (
                <button
                  type="button"
                  className="fm-btn fm-btn--cancel"
                  style={{ fontSize: 12, padding: '6px 14px', minHeight: 38 }}
                  onClick={handleResetChanges}
                >
                  {restoredFromDraft ? 'Discard draft' : 'Reset'}
                </button>
              )}
              <button
                type="button"
                className="fm-btn fm-btn--cancel"
                onClick={onClose}
                disabled={loading}
              >
                Cancel
              </button>
              <button
                type="button"
                className="fm-btn fm-btn--submit"
                onClick={handleSubmit}
                disabled={loading}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
              >
                {loading && <ButtonSpinner size={16} />}
                <span>{loading ? 'Saving Changes…' : 'Save Demographic Changes'}</span>
              </button>
            </>
          }
        >
          <PatientFormContent>
            <RegistrationErrors.Provider value={fieldErrors}>
              <form
                ref={formRef}
                className="registration-form"
                noValidate
                aria-label="Update patient demographics"
                aria-busy={loading}
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSubmit();
                }}
                onKeyDown={(e) => advanceOnEnter(e, () => void handleSubmit())}
              >
                {/* Compact Role Permission Banner (single icon, matches AddPatient emerald palette) */}
                <div
                  role="status"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 10,
                    padding: '10px 16px',
                    marginBottom: 20,
                    borderRadius: 12,
                    fontSize: 13,
                    lineHeight: 1.5,
                    background: isAdminOrReg
                      ? 'var(--nav-item-active-bg, #ecfdf5)'
                      : 'rgba(59, 130, 246, 0.08)',
                    border: isAdminOrReg
                      ? '1px solid rgba(16, 185, 129, 0.28)'
                      : '1px solid rgba(59, 130, 246, 0.28)',
                    color: isAdminOrReg
                      ? 'var(--nav-item-active-color, #065f46)'
                      : '#1e40af',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: '1 1 320px' }}>
                    {isAdminOrReg ? (
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                        style={{ flexShrink: 0 }}
                      >
                        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                        <polyline points="22 4 12 14.01 9 11.01" />
                      </svg>
                    ) : (
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                        style={{ flexShrink: 0 }}
                      >
                        <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                      </svg>
                    )}
                    <span>
                      {isAdminOrReg ? (
                        <>
                          <strong>Full Edit Access:</strong> You can update both official legal identity and
                          contact/address records.
                        </>
                      ) : (
                        <>
                          <strong>Clinical Staff Access:</strong> You can update contact and address details.
                          Official legal identity fields are locked for administrative integrity.
                        </>
                      )}
                    </span>
                  </div>
                  <span
                    style={{
                      padding: '3px 10px',
                      borderRadius: 9999,
                      fontSize: 11.5,
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                      background: isAdminOrReg
                        ? 'rgba(4, 120, 87, 0.12)'
                        : 'rgba(29, 78, 216, 0.12)',
                      color: isAdminOrReg ? '#047857' : '#1d4ed8',
                    }}
                  >
                    {isAdminOrReg ? 'Admin / Registration Mode' : 'Clinical Staff Mode'}
                  </span>
                </div>

                {/* Restored draft banner */}
                {restoredFromDraft && (
                  <div
                    role="status"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      padding: '10px 14px',
                      marginBottom: 18,
                      borderRadius: 10,
                      background: '#fffbeb',
                      border: '1px solid #fcd34d',
                      color: '#92400e',
                      fontSize: 12.5,
                    }}
                  >
                    <span>Restored unsaved local changes for this patient.</span>
                    <button
                      type="button"
                      onClick={handleResetChanges}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#92400e',
                        fontWeight: 700,
                        fontSize: 12.5,
                        cursor: 'pointer',
                        textDecoration: 'underline',
                        padding: '2px 6px',
                        minHeight: 'auto',
                      }}
                    >
                      Discard draft
                    </button>
                  </div>
                )}

                {error && (
                  <p ref={summaryRef} tabIndex={-1} role="alert" className="registration-error">
                    {error}
                  </p>
                )}

                {successMsg && (
                  <div
                    role="status"
                    style={{
                      margin: '0 0 20px',
                      padding: '12px 16px',
                      border: '1px solid #a7f3d0',
                      borderRadius: 10,
                      background: '#ecfdf5',
                      color: '#065f46',
                      fontSize: 13,
                      fontWeight: 600,
                    }}
                  >
                    {successMsg}
                  </div>
                )}

                {/* ── SECTION I: OFFICIAL LEGAL IDENTITY (2-COLUMN LAYOUT MATCHING ADD PATIENT) ── */}
                <section className="fm-section" aria-labelledby="edit-identity-title">
                  <div className="registration-address-header">
                    <h3 id="edit-identity-title" className="fm-section-title">
                      I. Official Legal Identity
                    </h3>
                    <span
                      style={{
                        fontSize: 11.5,
                        fontWeight: 600,
                        color: 'var(--text-secondary, #64748b)',
                      }}
                    >
                      {isAdminOrReg ? 'Admin / Registration only' : 'Locked · Read-only'}
                    </span>
                  </div>

                  <div className="registration-patient-grid">
                    {/* Row 1 & Row 2: Last Name | First Name, Middle Name (+ No Middle Name) | Suffix */}
                    <div className="fm-grid fm-grid--2">
                      <FormField
                        id="field-last_name"
                        label="Last Name"
                        required={isAdminOrReg}
                        error={Boolean(fieldErrors.last_name)}
                        errorText={fieldErrors.last_name}
                      >
                        <input
                          className="fm-input"
                          name="last_name"
                          value={formData.last_name}
                          onChange={handleInputChange('last_name')}
                          onBlur={handleBlur('last_name')}
                          disabled={!isAdminOrReg}
                          placeholder="Dela Cruz"
                          maxLength={255}
                          autoComplete="family-name"
                          spellCheck={false}
                        />
                      </FormField>

                      <FormField
                        id="field-first_name"
                        label="First Name"
                        required={isAdminOrReg}
                        error={Boolean(fieldErrors.first_name)}
                        errorText={fieldErrors.first_name}
                      >
                        <input
                          className="fm-input"
                          name="first_name"
                          value={formData.first_name}
                          onChange={handleInputChange('first_name')}
                          onBlur={handleBlur('first_name')}
                          disabled={!isAdminOrReg}
                          placeholder="Juan"
                          maxLength={255}
                          autoComplete="given-name"
                          spellCheck={false}
                        />
                      </FormField>

                      <div className="registration-field-stack">
                        <FormField
                          id="field-middle_name"
                          label="Middle Name"
                          error={Boolean(fieldErrors.middle_name)}
                          errorText={fieldErrors.middle_name}
                        >
                          <input
                            className="fm-input"
                            name="middle_name"
                            value={formData.no_middle_name ? '' : formData.middle_name}
                            onChange={handleInputChange('middle_name')}
                            disabled={!isAdminOrReg || formData.no_middle_name}
                            placeholder={formData.no_middle_name ? 'No Middle Name' : 'Santos'}
                            maxLength={255}
                            autoComplete="additional-name"
                            spellCheck={false}
                          />
                        </FormField>
                        <label
                          className={`registration-circle-check${
                            formData.no_middle_name ? ' registration-circle-check--checked' : ''
                          }`}
                          style={!isAdminOrReg ? { opacity: 0.6, cursor: 'not-allowed' } : undefined}
                        >
                          <input
                            type="checkbox"
                            name="no_middle_name"
                            checked={formData.no_middle_name}
                            disabled={!isAdminOrReg}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              updateFormState((prev) => ({
                                ...prev,
                                no_middle_name: checked,
                                middle_name: checked ? '' : prev.middle_name,
                              }));
                            }}
                          />
                          <span>No Middle Name</span>
                        </label>
                      </div>

                      <FormField id="field-suffix" label="Suffix">
                        <SearchableSelect
                          name="suffix"
                          value={suffixValue}
                          options={suffixOptions}
                          onChange={(val) => {
                            updateFormState((prev) => ({ ...prev, suffix: val }));
                          }}
                          searchPlaceholder="Search suffix..."
                          disabled={!isAdminOrReg}
                        />
                      </FormField>
                    </div>

                    {/* Row 3: Sex (Kasarian) segmented pill | Date of Birth */}
                    <div className="fm-grid fm-grid--2">
                      <FormField
                        id="field-gender"
                        label="Sex (Kasarian)"
                        required={isAdminOrReg}
                        error={Boolean(fieldErrors.gender)}
                        errorText={fieldErrors.gender}
                      >
                        <div
                          className="fm-segmented-group"
                          style={{
                            ...(fieldErrors.gender
                              ? {
                                  border: '1.5px solid #ef4444',
                                  boxShadow: '0 0 0 2px rgba(239, 68, 68, 0.15)',
                                }
                              : {}),
                            ...(!isAdminOrReg ? { opacity: 0.65, pointerEvents: 'none' } : {}),
                          }}
                        >
                          {(
                            [
                              { value: 'female', label: 'Female' },
                              { value: 'male', label: 'Male' },
                            ] as const
                          ).map((opt) => {
                            const isSelected = formData.gender === opt.value;
                            return (
                              <label
                                key={opt.value}
                                className={`fm-segmented-option ${
                                  isSelected ? 'fm-segmented-option--selected' : ''
                                }`}
                              >
                                <input
                                  type="radio"
                                  name="gender"
                                  value={opt.value}
                                  checked={isSelected}
                                  disabled={!isAdminOrReg}
                                  onChange={handleInputChange('gender')}
                                />
                                <span>{opt.label}</span>
                              </label>
                            );
                          })}
                        </div>
                      </FormField>

                      <FormField
                        id="field-date_of_birth"
                        label="Date of Birth"
                        required={isAdminOrReg}
                        error={Boolean(fieldErrors.date_of_birth)}
                        errorText={fieldErrors.date_of_birth}
                        hint={ageLabel ?? undefined}
                      >
                        <input
                          className="fm-input"
                          type="date"
                          name="date_of_birth"
                          min="1900-01-01"
                          max={todayIso}
                          value={formData.date_of_birth}
                          onChange={handleInputChange('date_of_birth')}
                          onBlur={handleBlur('date_of_birth')}
                          disabled={!isAdminOrReg}
                        />
                      </FormField>
                    </div>

                    {/* Row 4: PhilHealth Number (PIN) */}
                    {showPhilHealth && (
                      <div className="fm-grid fm-grid--2">
                        <FormField
                          id="field-philhealth_no"
                          label="PhilHealth Number (PIN)"
                          error={Boolean(fieldErrors.philhealth_no)}
                          errorText={fieldErrors.philhealth_no}
                          hint="12-digit PhilHealth identification number (optional)"
                        >
                          <input
                            className="fm-input"
                            name="philhealth_no"
                            value={formData.philhealth_no}
                            onChange={handleInputChange('philhealth_no')}
                            onBlur={handleBlur('philhealth_no')}
                            disabled={!isAdminOrReg}
                            placeholder="XX-XXXXXXXXX-X"
                            inputMode="numeric"
                            maxLength={14}
                            spellCheck={false}
                          />
                        </FormField>
                      </div>
                    )}
                  </div>
                </section>

                {/* ── SECTION II: RESIDENTIAL ADDRESS (2-COLUMN PSGC SEARCHABLE DROPDOWNS) ── */}
                {showAddressSection && (
                  <section className="fm-section" aria-labelledby="edit-address-title">
                    <div className="registration-address-header">
                      <h3 id="edit-address-title" className="fm-section-title">
                        II. Residential Address — {formData.province || DEFAULT_PROVINCE} (Tirahan)
                      </h3>
                      <span
                        style={{
                          fontSize: 11.5,
                          fontWeight: 600,
                          color: 'var(--text-secondary, #64748b)',
                        }}
                      >
                        Editable by all staff
                      </span>
                    </div>

                    {(legacyMunicipalityWarning || legacyBarangayWarning) && (
                      <div
                        role="status"
                        style={{
                          padding: '10px 14px',
                          marginBottom: 14,
                          borderRadius: 10,
                          background: '#fffbeb',
                          border: '1px solid #fcd34d',
                          color: '#92400e',
                          fontSize: 12.5,
                          lineHeight: 1.5,
                        }}
                      >
                        {legacyMunicipalityWarning ? (
                          <>
                            Saved municipality <strong>“{formData.address_municipality}”</strong> does
                            not match the official Misamis Oriental PSGC list. Please select a
                            standardized municipality below.
                          </>
                        ) : (
                          <>
                            Saved barangay <strong>“{formData.address_barangay}”</strong> does not
                            match the official PSGC barangays for{' '}
                            <strong>{selectedMunicipality?.name}</strong>. Please select a valid
                            barangay to avoid Bite Map &amp; reporting conflicts.
                          </>
                        )}
                      </div>
                    )}

                    {brgyFetchError && selectedMunicipality && (
                      <div
                        role="status"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 12,
                          padding: '10px 14px',
                          marginBottom: 14,
                          borderRadius: 10,
                          background: '#fffbeb',
                          border: '1px solid #fcd34d',
                          color: '#92400e',
                          fontSize: 12.5,
                        }}
                      >
                        <span>
                          Could not load barangays for {selectedMunicipality.name} from PSGC. Check
                          connection and retry.
                        </span>
                        <button
                          type="button"
                          onClick={() => setBrgyRetryToken((t) => t + 1)}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: '#92400e',
                            fontWeight: 700,
                            fontSize: 12.5,
                            cursor: 'pointer',
                            textDecoration: 'underline',
                            padding: '2px 6px',
                            minHeight: 'auto',
                          }}
                        >
                          Retry
                        </button>
                      </div>
                    )}

                    <div className="fm-grid fm-grid--2">
                      {showMunicipality && (
                        <FormField
                          id="field-address_municipality"
                          label="City / Municipality"
                          required={municipalityRequired}
                          error={Boolean(fieldErrors.address_municipality)}
                          errorText={fieldErrors.address_municipality}
                        >
                          <SearchableSelect
                            name="address_municipality"
                            value={selectedMunicipalityCode}
                            options={municipalityOptions}
                            placeholder={loadingMun ? 'Loading…' : '— Select —'}
                            searchPlaceholder="Search city / municipality..."
                            noResultsText="No matching city or municipality"
                            onChange={handleMunicipalitySelect}
                            disabled={loadingMun}
                          />
                        </FormField>
                      )}

                      {showBarangay && (
                        <FormField
                          id="field-address_barangay"
                          label="Barangay"
                          required={barangayRequired}
                          error={Boolean(fieldErrors.address_barangay)}
                          errorText={fieldErrors.address_barangay}
                          hint={!selectedMunicipality ? 'Select a city or municipality first.' : undefined}
                        >
                          <SearchableSelect
                            name="address_barangay"
                            value={selectedBarangay?.code ?? ''}
                            options={barangayOptions}
                            placeholder={loadingBrgy ? 'Loading…' : '— Select —'}
                            searchPlaceholder="Search barangay..."
                            noResultsText="No matching barangay"
                            onChange={handleBarangaySelect}
                            disabled={!selectedMunicipality || loadingBrgy}
                          />
                        </FormField>
                      )}

                      {showPurok && (
                        <FormField
                          id="field-address_purok"
                          label="Purok / Zone / Street"
                          required={purokRequired}
                          error={Boolean(fieldErrors.address_purok)}
                          errorText={fieldErrors.address_purok}
                        >
                          <input
                            className="fm-input"
                            name="address_purok"
                            value={formData.address_purok}
                            onChange={handleInputChange('address_purok')}
                            onBlur={handleBlur('address_purok')}
                            placeholder="e.g. Purok 3, Zone 1"
                            maxLength={255}
                            disabled={showBarangay && !selectedBarangay && !formData.address_purok}
                            autoComplete="address-line1"
                            spellCheck={false}
                          />
                        </FormField>
                      )}
                    </div>

                    {showMunicipality && showBarangay && (
                      <output className="apm-address-preview" aria-label="Full Address preview">
                        <strong>Full address (read-only)</strong>
                        {composedFullAddress || 'Select municipality and barangay above'}
                      </output>
                    )}
                  </section>
                )}

                {/* ── SECTION III: CONTACT INFORMATION (2-COLUMN LAYOUT MATCHING ADD PATIENT) ── */}
                <section className="fm-section" aria-labelledby="edit-contact-title">
                  <div className="registration-address-header">
                    <h3 id="edit-contact-title" className="fm-section-title">
                      III. Contact Information
                    </h3>
                    <span
                      style={{
                        fontSize: 11.5,
                        fontWeight: 600,
                        color: 'var(--text-secondary, #64748b)',
                      }}
                    >
                      Editable by all staff
                    </span>
                  </div>

                  <div className="fm-grid fm-grid--2" style={{ marginBottom: 16 }}>
                    <FormField
                      id="field-contact_number"
                      label="Contact Number (Mobile)"
                      error={Boolean(fieldErrors.contact_number)}
                      errorText={fieldErrors.contact_number}
                      hint="Used for automatic appointment SMS reminders"
                    >
                      <input
                        className="fm-input"
                        name="contact_number"
                        value={formData.contact_number}
                        onChange={handleInputChange('contact_number')}
                        onBlur={handleBlur('contact_number')}
                        placeholder="09XXXXXXXXX"
                        maxLength={11}
                        type="tel"
                        inputMode="numeric"
                        autoComplete="tel"
                      />
                    </FormField>

                    <FormField
                      id="field-email"
                      label="Email Address (Optional)"
                      error={Boolean(fieldErrors.email)}
                      errorText={fieldErrors.email}
                    >
                      <input
                        className="fm-input"
                        name="email"
                        value={formData.email}
                        onChange={handleInputChange('email')}
                        onBlur={handleBlur('email')}
                        placeholder="patient@example.com"
                        type="email"
                        maxLength={255}
                        autoComplete="email"
                        autoCapitalize="none"
                        spellCheck={false}
                      />
                    </FormField>
                  </div>

                  <div className="fm-grid fm-grid--2">
                    <FormField
                      id="field-emergency_contact_number"
                      label="Emergency Contact Phone"
                      error={Boolean(fieldErrors.emergency_contact_number)}
                      errorText={fieldErrors.emergency_contact_number}
                    >
                      <input
                        className="fm-input"
                        name="emergency_contact_number"
                        value={formData.emergency_contact_number}
                        onChange={handleInputChange('emergency_contact_number')}
                        onBlur={handleBlur('emergency_contact_number')}
                        placeholder="09XXXXXXXXX"
                        maxLength={11}
                        type="tel"
                        inputMode="numeric"
                      />
                    </FormField>

                    <FormField
                      id="field-emergency_contact_name"
                      label="Emergency Contact Name"
                    >
                      <input
                        className="fm-input"
                        name="emergency_contact_name"
                        value={formData.emergency_contact_name}
                        onChange={handleInputChange('emergency_contact_name')}
                        placeholder="Full name of contact person"
                        maxLength={255}
                        spellCheck={false}
                      />
                    </FormField>
                  </div>
                </section>
              </form>
            </RegistrationErrors.Provider>
          </PatientFormContent>
        </FormModal>
      </RegistrationDialog>
    </Modal>
  );
}
