import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Modal } from '@mui/material';
import api from '../../../../services/api';
import ButtonSpinner from '../../../../components/common/ButtonSpinner';
import FormModal from '../../../../components/forms/FormModal';
import {
  SearchableSelect,
  type SearchableSelectOption,
} from '../../../../components/forms/SearchableSelect';
import { RegistrationDialog } from '../../../patients/components/AddPatientModal/RegistrationDialog.styles';
import { FormField } from '../../../patients/components/AddPatientModal/sections/FormField';
import {
  RegistrationErrors,
  advanceOnEnter,
  focusFirstError,
} from '../../../patients/components/AddPatientModal/registrationAccessibility';
import {
  getVaccinePresets,
  lookupInventoryBarcode,
} from '../../services/vaccineInventoryService';
import { parseVaccineBarcode, productCodesMatch } from '../../utils/barcodeParser';
import BarcodeScannerDialog from '../BarcodeScannerDialog/BarcodeScannerDialog';
import type { InventoryItem, VaccineTypePreset } from '../../types';
import {
  VACCINE_CATEGORIES,
  addMonthsToDate,
  describeExpiry,
  formatDateInput,
} from '../../utils/inventoryStatus';
import {
  getManilaDateString,
  isValidFourDigitYearDate,
  sanitizeDateInput,
} from '../../../../shared/utils/date';
import { useFormDraft } from '../../../../shared/hooks/useFormDraft';
import DraftStatusBadge from '../../../../shared/components/DraftStatusBadge';

interface AddEditInventoryDialogProps {
  open: boolean;
  editItem?: InventoryItem | null;
  initialVaccineType?: string;
  onClose: () => void;
  onSaved: () => void;
}

/** Official Source of Supply options per DOH/LGU audit standards */
const SOURCE_OF_SUPPLY_OPTIONS = [
  'DOH Central Supply (National Rabies Prevention Program)',
  'PHO - Provincial Health Office',
  'CHO / MHO - City/Municipal Health Office',
  'LGU Local Procurement',
  'Hospital Pharmacy / Direct Purchase',
  'Donation / NGO',
  'Other (Specify)',
] as const;

type SourceOfSupply = (typeof SOURCE_OF_SUPPLY_OPTIONS)[number];
const DEFAULT_SOURCE: SourceOfSupply =
  'DOH Central Supply (National Rabies Prevention Program)';
const OTHER_SPECIFY = 'Other (Specify)' satisfies SourceOfSupply;

/**
 * Curated supplier catalog for consistent DOH audit records.
 * Used as datalist suggestions when "Other (Specify)" is selected.
 */
const SUPPLIER_CATALOG = [
  // DOH / National
  'DOH - National Rabies Prevention and Control Program (NRPCP)',
  'DOH Central Office - Vaccine Depot',
  'DOH Region X - Regional Vaccine Depot',
  'DOH Region VII - Vaccine Depot',
  'DOH Region XI - Vaccine Depot',
  // PHO
  'Misamis Oriental Provincial Health Office',
  'Bukidnon Provincial Health Office',
  'Lanao del Norte Provincial Health Office',
  'Davao del Norte Provincial Health Office',
  // CHO / MHO
  'Cagayan de Oro City Health Office',
  'Iligan City Health Office',
  'Davao City Health Office',
  'Cebu City Health Department',
  'Tagoloan Municipal Health Office',
  'Villanueva Municipal Health Office',
  'Jasaan Municipal Health Office',
  // LGU Procurement
  'LGU Cagayan de Oro - Bids and Awards Committee',
  'LGU Tagoloan - Municipal Bids and Awards',
  // Hospital / Pharmacy
  'Northern Mindanao Medical Center (NMMC) Pharmacy',
  'Cagayan de Oro Medical Center (COMC)',
  'Polymedic General Hospital',
  'Metro Tagoloan Community Hospital',
  'Mercury Drug - Direct Account',
  'Rose Pharmacy - Institutional',
  'Generika Pharmacy',
  // NGO / Donations
  'World Health Organization (WHO) - Philippines',
  'UNICEF Philippines',
  'Philippine Red Cross',
  'Gawad Kalinga Health Program',
  'Rotary Club Health Donation',
];

interface InventoryFormState {
  clinic_id: number;
  vaccine_type: string;
  batch_number: string;
  barcode: string;
  received_from: string;
  quantity: string;
  manufactured_date: string;
  expiration_date: string;
  shelf_life_months: number;
  open_vial_hours: number | null;
  doses_per_vial: number;
  cold_chain_notes: string;
  remarks: string;
}

interface InventoryDraftPayload {
  form: InventoryFormState;
  sourceOfSupply: SourceOfSupply;
  supplierOther: string;
  selectedCategory: string;
}

function addDaysToIsoDate(isoDate: string, days: number): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return '';
  const y = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10) - 1;
  const d = parseInt(parts[2], 10);
  if (Number.isNaN(y) || Number.isNaN(m) || Number.isNaN(d)) return '';
  const next = new Date(y, m, d + days);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(
    next.getDate()
  ).padStart(2, '0')}`;
}

function daysBetweenIsoDates(fromIso: string, toIso: string): number | null {
  if (!isValidFourDigitYearDate(fromIso) || !isValidFourDigitYearDate(toIso)) return null;
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  if ([fy, fm, fd, ty, tm, td].some(Number.isNaN)) return null;
  const startUtc = Date.UTC(fy, fm - 1, fd);
  const endUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((endUtc - startUtc) / 86_400_000);
}

function parsePastedDate(text: string): { iso: string; yearDigits: number } | null {
  const clean = text.trim();
  if (!clean) return null;

  const dmy = clean.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4,})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const month = dmy[2].padStart(2, '0');
    const year = dmy[3];
    return { iso: `${year}-${month}-${day}`, yearDigits: year.length };
  }

  const ymd = clean.match(/^(\d{4,})[./-](\d{1,2})[./-](\d{1,2})$/);
  if (ymd) {
    const year = ymd[1];
    const month = ymd[2].padStart(2, '0');
    const day = ymd[3].padStart(2, '0');
    return { iso: `${year}-${month}-${day}`, yearDigits: year.length };
  }

  const digitsOnly = clean.replace(/\D/g, '');
  if (digitsOnly.length > 4) {
    return { iso: '', yearDigits: digitsOnly.length };
  }

  return null;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : value == null ? '' : String(value);
}

function buildBaselineState(
  editItem?: InventoryItem | null,
  initialVaccineType?: string
): InventoryDraftPayload {
  const baseType = asString(editItem?.vaccine_type || initialVaccineType);
  const shelfLife = editItem?.shelf_life_months ?? 24;
  const manufacturedDate = formatDateInput(editItem?.manufactured_date) || '';
  const expirationDate = formatDateInput(editItem?.expiration_date) || '';
  const incomingSource = asString(editItem?.received_from).trim() || DEFAULT_SOURCE;
  const matchedSource = SOURCE_OF_SUPPLY_OPTIONS.find(
    (opt) => opt !== OTHER_SPECIFY && opt === incomingSource
  );
  const sourceOfSupply: SourceOfSupply = matchedSource ?? OTHER_SPECIFY;
  const supplierOther = sourceOfSupply === OTHER_SPECIFY ? incomingSource : '';

  return {
    selectedCategory: '',
    sourceOfSupply,
    supplierOther,
    form: {
      clinic_id: editItem?.clinic_id || 1,
      vaccine_type: baseType,
      batch_number: asString(editItem?.batch_number),
      barcode: asString(editItem?.barcode),
      received_from: incomingSource,
      quantity: editItem ? String(editItem.current_quantity ?? 0) : '',
      manufactured_date: manufacturedDate,
      expiration_date: expirationDate,
      shelf_life_months: shelfLife,
      open_vial_hours: editItem?.open_vial_hours ?? null,
      doses_per_vial: editItem?.doses_per_vial
        ? Math.max(1, Number(editItem.doses_per_vial))
        : 1,
      cold_chain_notes: asString(editItem?.cold_chain_notes),
      remarks: '',
    },
  };
}

function hasMeaningfulDraft(draftData: Partial<InventoryDraftPayload> | undefined): boolean {
  if (!draftData?.form || typeof draftData.form !== 'object') return false;
  const { form, selectedCategory, sourceOfSupply, supplierOther } = draftData;
  return Boolean(
    asString(selectedCategory).trim() ||
      asString(form.vaccine_type).trim() ||
      asString(form.batch_number).trim() ||
      asString(form.barcode).trim() ||
      asString(form.quantity).trim() ||
      asString(form.manufactured_date).trim() ||
      asString(form.expiration_date).trim() ||
      asString(form.remarks).trim() ||
      (sourceOfSupply && sourceOfSupply !== DEFAULT_SOURCE) ||
      asString(supplierOther).trim()
  );
}

export default function AddEditInventoryDialog({
  open,
  editItem,
  initialVaccineType,
  onClose,
  onSaved,
}: AddEditInventoryDialogProps) {
  if (!open) return null;

  const instanceKey = editItem
    ? `edit-${editItem.inventory_id}`
    : `new-${initialVaccineType || 'blank'}`;

  return (
    <AddEditInventoryDialogBody
      key={instanceKey}
      editItem={editItem}
      initialVaccineType={initialVaccineType}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

interface AddEditInventoryDialogBodyProps {
  editItem?: InventoryItem | null;
  initialVaccineType?: string;
  onClose: () => void;
  onSaved: () => void;
}

function AddEditInventoryDialogBody({
  editItem,
  initialVaccineType,
  onClose,
  onSaved,
}: AddEditInventoryDialogBodyProps) {
  const isEdit = Boolean(editItem);
  const formId = useId();
  const supplierDatalistId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const summaryRef = useRef<HTMLParagraphElement>(null);
  const focusErrorsRef = useRef(false);

  // Draft persistence applies only to new stock batches
  const draft = useFormDraft(!isEdit ? 'new-inventory' : null);

  const [initialSeed] = useState<{
    payload: InventoryDraftPayload;
    restoredFromDraft: boolean;
  }>(() => {
    const baseline = buildBaselineState(editItem, initialVaccineType);
    if (!isEdit && !initialVaccineType) {
      const savedDraft = draft.readDraft<Partial<InventoryDraftPayload>>();
      if (savedDraft && hasMeaningfulDraft(savedDraft)) {
        const rawForm = savedDraft.form;
        const sanitizedForm: InventoryFormState = {
          ...baseline.form,
          clinic_id: Number(rawForm?.clinic_id) || baseline.form.clinic_id,
          vaccine_type: asString(rawForm?.vaccine_type),
          batch_number: asString(rawForm?.batch_number),
          barcode: asString(rawForm?.barcode),
          received_from: asString(rawForm?.received_from) || baseline.form.received_from,
          quantity: asString(rawForm?.quantity),
          manufactured_date: sanitizeDateInput(asString(rawForm?.manufactured_date)),
          expiration_date: sanitizeDateInput(asString(rawForm?.expiration_date)),
          shelf_life_months:
            Number(rawForm?.shelf_life_months) || baseline.form.shelf_life_months,
          open_vial_hours:
            rawForm?.open_vial_hours != null
              ? Number(rawForm.open_vial_hours)
              : baseline.form.open_vial_hours,
          doses_per_vial:
            Number(rawForm?.doses_per_vial) || baseline.form.doses_per_vial,
          cold_chain_notes: asString(rawForm?.cold_chain_notes),
          remarks: asString(rawForm?.remarks),
        };
        const validSource = SOURCE_OF_SUPPLY_OPTIONS.includes(
          savedDraft.sourceOfSupply as SourceOfSupply
        )
          ? (savedDraft.sourceOfSupply as SourceOfSupply)
          : DEFAULT_SOURCE;
        return {
          payload: {
            form: sanitizedForm,
            sourceOfSupply: validSource,
            supplierOther: asString(savedDraft.supplierOther),
            selectedCategory: asString(savedDraft.selectedCategory),
          },
          restoredFromDraft: true,
        };
      }
    }
    return { payload: baseline, restoredFromDraft: false };
  });

  const [form, setForm] = useState<InventoryFormState>(initialSeed.payload.form);
  const [sourceOfSupply, setSourceOfSupply] = useState<SourceOfSupply>(
    initialSeed.payload.sourceOfSupply
  );
  const [supplierOther, setSupplierOther] = useState<string>(initialSeed.payload.supplierOther);
  const [selectedCategory, setSelectedCategory] = useState<string>(
    initialSeed.payload.selectedCategory
  );
  const [restoredFromDraft, setRestoredFromDraft] = useState<boolean>(
    initialSeed.restoredFromDraft
  );
  const [expirationMode, setExpirationMode] = useState<'auto' | 'manual'>(() => {
    const { manufactured_date, expiration_date, shelf_life_months } = initialSeed.payload.form;
    if (!manufactured_date || !expiration_date) return 'auto';
    const autoExp = addMonthsToDate(manufactured_date, shelf_life_months);
    return autoExp && autoExp !== expiration_date ? 'manual' : 'auto';
  });

  const [presets, setPresets] = useState<VaccineTypePreset[]>([]);
  const [loadingPresets, setLoadingPresets] = useState(true);
  const [presetLoadError, setPresetLoadError] = useState('');
  const [presetRetryToken, setPresetRetryToken] = useState(0);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [lookingUpBarcode, setLookingUpBarcode] = useState(false);
  const [barcodeFeedback, setBarcodeFeedback] = useState<{
    severity: 'success' | 'info' | 'warning';
    text: string;
  } | null>(null);

  const persistDraft = useCallback(
    (next: InventoryDraftPayload) => {
      if (isEdit) return;
      draft.saveDraft(next);
    },
    [draft, isEdit]
  );

  const retryLoadPresets = () => {
    setLoadingPresets(true);
    setPresetLoadError('');
    setPresetRetryToken((t) => t + 1);
  };

  useEffect(() => {
    let active = true;

    getVaccinePresets()
      .then((data) => {
        if (!active) return;
        const list = Array.isArray(data) ? data : [];
        setPresets(list);
        setPresetLoadError('');

        // Sync category & specs from matched preset when editing or pre-seeded
        setForm((prevForm) => {
          if (!prevForm.vaccine_type) return prevForm;
          const matched = list.find(
            (p) => p.vaccine_name.toLowerCase() === prevForm.vaccine_type.toLowerCase()
          );
          if (!matched) return prevForm;

          if (matched.category) {
            setSelectedCategory((prevCat) => prevCat || matched.category || '');
          }

          const nextShelfLife =
            matched.default_shelf_life_months ?? prevForm.shelf_life_months ?? 24;
          const nextDpv = matched.is_multidose
            ? Math.max(1, Number(matched.doses_per_vial || 1))
            : 1;

          return {
            ...prevForm,
            vaccine_type: matched.vaccine_name,
            shelf_life_months: nextShelfLife,
            open_vial_hours: matched.default_open_vial_hours ?? prevForm.open_vial_hours,
            doses_per_vial: nextDpv,
            cold_chain_notes: matched.storage_temperature_notes || prevForm.cold_chain_notes,
          };
        });
      })
      .catch(() => {
        if (!active) return;
        setPresets([]);
        setPresetLoadError('Could not load vaccine types. Check your connection and retry.');
      })
      .finally(() => {
        if (active) setLoadingPresets(false);
      });

    return () => {
      active = false;
    };
  }, [presetRetryToken]);

  // Move focus to the first invalid field after a failed submit
  useEffect(() => {
    if (!focusErrorsRef.current) return;
    focusErrorsRef.current = false;
    if (formRef.current) {
      focusFirstError(formRef.current, summaryRef.current);
    }
  }, [errors, submitError]);

  const todayDate = useMemo(() => getManilaDateString(), []);
  const tomorrowDate = useMemo(() => addDaysToIsoDate(todayDate, 1), [todayDate]);

  const minExpirationDate = useMemo(() => {
    if (form.manufactured_date && isValidFourDigitYearDate(form.manufactured_date)) {
      const dayAfterMfg = addDaysToIsoDate(form.manufactured_date, 1);
      if (!isEdit && tomorrowDate && dayAfterMfg < tomorrowDate) {
        return tomorrowDate;
      }
      return dayAfterMfg || tomorrowDate || '1900-01-01';
    }
    return !isEdit ? tomorrowDate || todayDate : '1900-01-01';
  }, [form.manufactured_date, isEdit, todayDate, tomorrowDate]);

  const selectedPreset = useMemo(() => {
    if (!form.vaccine_type) return null;
    return (
      presets.find(
        (preset) => preset.vaccine_name.toLowerCase() === form.vaccine_type.toLowerCase()
      ) || null
    );
  }, [form.vaccine_type, presets]);

  const categoryOptions = useMemo<SearchableSelectOption[]>(() => {
    const list = [...VACCINE_CATEGORIES] as string[];
    presets.forEach((preset) => {
      if (preset.category && !list.includes(preset.category)) {
        list.push(preset.category);
      }
    });
    return list.map((cat) => ({ value: cat, label: cat }));
  }, [presets]);

  const availableVaccines = useMemo(() => {
    if (!selectedCategory) return [];
    return presets.filter(
      (preset) => (preset.category || '').toLowerCase() === selectedCategory.toLowerCase()
    );
  }, [presets, selectedCategory]);

  const vaccineOptions = useMemo<SearchableSelectOption[]>(() => {
    const opts = availableVaccines.map((preset) => ({
      value: preset.vaccine_name,
      label: preset.vaccine_name,
    }));
    // Preserve existing vaccine_type in edit mode if its preset was archived/renamed
    if (
      isEdit &&
      form.vaccine_type &&
      !opts.some((o) => o.value.toLowerCase() === form.vaccine_type.toLowerCase())
    ) {
      opts.unshift({ value: form.vaccine_type, label: form.vaccine_type });
    }
    return opts;
  }, [availableVaccines, form.vaccine_type, isEdit]);

  const sourceOptions = useMemo<SearchableSelectOption[]>(
    () => SOURCE_OF_SUPPLY_OPTIONS.map((opt) => ({ value: opt, label: opt })),
    []
  );

  const expiryDaysFromToday = useMemo(() => {
    if (!form.expiration_date || !isValidFourDigitYearDate(form.expiration_date)) return null;
    return daysBetweenIsoDates(todayDate, form.expiration_date);
  }, [form.expiration_date, todayDate]);

  const clearFieldError = useCallback((...keys: string[]) => {
    setErrors((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const key of keys) {
        if (next[key]) {
          delete next[key];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);

  const handleDiscardDraft = () => {
    const baseline = buildBaselineState(editItem, initialVaccineType);
    setForm(baseline.form);
    setSourceOfSupply(baseline.sourceOfSupply);
    setSupplierOther(baseline.supplierOther);
    setSelectedCategory(baseline.selectedCategory);
    setExpirationMode('auto');
    setErrors({});
    setSubmitError('');
    setRestoredFromDraft(false);
    draft.clearDraft();
  };

  const handleCategoryChange = (category: string) => {
    const nextForm: InventoryFormState = {
      ...form,
      vaccine_type: '',
    };
    setSelectedCategory(category);
    setForm(nextForm);
    clearFieldError('category', 'vaccine_type');
    setSubmitError('');
    persistDraft({
      form: nextForm,
      sourceOfSupply,
      supplierOther,
      selectedCategory: category,
    });
  };

  const handleVaccineTypeSelect = (vaccineType: string) => {
    const matchedPreset =
      presets.find((preset) => preset.vaccine_name === vaccineType) || null;
    const nextShelfLife =
      matchedPreset?.default_shelf_life_months ?? form.shelf_life_months ?? 24;
    const nextDpv = matchedPreset?.is_multidose
      ? Math.max(1, Number(matchedPreset.doses_per_vial || 1))
      : 1;
    const autoExp =
      form.manufactured_date && isValidFourDigitYearDate(form.manufactured_date)
        ? addMonthsToDate(form.manufactured_date, nextShelfLife)
        : '';

    const nextForm: InventoryFormState = {
      ...form,
      vaccine_type: vaccineType,
      shelf_life_months: nextShelfLife,
      open_vial_hours: matchedPreset?.default_open_vial_hours ?? null,
      doses_per_vial: nextDpv,
      cold_chain_notes: matchedPreset?.storage_temperature_notes ?? form.cold_chain_notes,
      expiration_date: autoExp || form.expiration_date,
    };

    if (autoExp) {
      setExpirationMode('auto');
    }
    setForm(nextForm);
    clearFieldError('vaccine_type', 'expiration_date');
    setSubmitError('');
    persistDraft({
      form: nextForm,
      sourceOfSupply,
      supplierOther,
      selectedCategory,
    });
  };

  const handleBatchNumberChange = (rawValue: string) => {
    const nextForm: InventoryFormState = {
      ...form,
      batch_number: rawValue.toUpperCase(),
    };
    setForm(nextForm);
    clearFieldError('batch_number');
    setSubmitError('');
    persistDraft({
      form: nextForm,
      sourceOfSupply,
      supplierOther,
      selectedCategory,
    });
  };

  const handleBarcodeInputChange = (rawValue: string) => {
    const nextForm: InventoryFormState = {
      ...form,
      barcode: rawValue,
    };
    setForm(nextForm);
    setBarcodeFeedback(null);
    clearFieldError('barcode');
    persistDraft({
      form: nextForm,
      sourceOfSupply,
      supplierOther,
      selectedCategory,
    });
  };

  const handleApplyBarcode = async (rawCode: string) => {
    const parsed = parseVaccineBarcode(rawCode);
    const cleanCode = (parsed.productCode || parsed.raw).slice(0, 128);
    if (!cleanCode) return;

    setLookingUpBarcode(true);
    setBarcodeFeedback(null);

    // 1. Instant local preset match by product barcode / GTIN
    let matchedPreset: VaccineTypePreset | null =
      presets.find((p) => productCodesMatch(p.barcode, cleanCode)) ?? null;

    // 2. Backend lookup (covers global presets, existing batches, and EAN-13 <-> GTIN-14 variants)
    try {
      const lookup = await lookupInventoryBarcode({
        code: parsed.raw,
        gtin: parsed.productCode,
        batch_number: parsed.batchNumber,
      });
      if (!matchedPreset && lookup.preset) {
        matchedPreset =
          presets.find((p) => p.vaccine_name === lookup.preset?.vaccine_name) ??
          (lookup.preset as VaccineTypePreset);
      }
    } catch {
      // Fall back gracefully to local parsing + local presets
    } finally {
      setLookingUpBarcode(false);
    }

    let nextCategory = selectedCategory;
    let nextForm: InventoryFormState = {
      ...form,
      barcode: cleanCode,
    };
    const filledSummary: string[] = [];

    if (matchedPreset) {
      const presetCat =
        matchedPreset.category && (VACCINE_CATEGORIES as readonly string[]).includes(matchedPreset.category)
          ? matchedPreset.category
          : 'Other Biologicals';
      nextCategory = presetCat;
      const nextShelfLife = matchedPreset.default_shelf_life_months ?? form.shelf_life_months ?? 24;
      const nextDpv = matchedPreset.is_multidose
        ? Math.max(1, Number(matchedPreset.doses_per_vial || 1))
        : 1;

      nextForm = {
        ...nextForm,
        vaccine_type: matchedPreset.vaccine_name,
        shelf_life_months: nextShelfLife,
        open_vial_hours: matchedPreset.default_open_vial_hours ?? null,
        doses_per_vial: nextDpv,
        cold_chain_notes: matchedPreset.storage_temperature_notes ?? form.cold_chain_notes,
      };
      filledSummary.push(`Vaccine: ${matchedPreset.vaccine_name}`);
    }

    if (parsed.batchNumber) {
      nextForm = { ...nextForm, batch_number: parsed.batchNumber.toUpperCase() };
      filledSummary.push(`Batch: ${parsed.batchNumber.toUpperCase()}`);
    }

    if (parsed.expirationDate) {
      nextForm = { ...nextForm, expiration_date: parsed.expirationDate };
      setExpirationMode('manual');
      filledSummary.push(`Expiry: ${parsed.expirationDate}`);
    }

    setSelectedCategory(nextCategory);
    setForm(nextForm);
    clearFieldError('barcode', 'category', 'vaccine_type', 'batch_number', 'expiration_date');
    setSubmitError('');
    persistDraft({
      form: nextForm,
      sourceOfSupply,
      supplierOther,
      selectedCategory: nextCategory,
    });

    if (filledSummary.length > 0) {
      setBarcodeFeedback({
        severity: 'success',
        text: `Auto-filled from barcode — ${filledSummary.join(' · ')}.`,
      });
    } else {
      setBarcodeFeedback({
        severity: 'info',
        text: `Barcode "${cleanCode}" saved on this batch. No vaccine preset is linked to this barcode yet — select the vaccine type below.`,
      });
    }
  };

  const handleQuantityChange = (rawValue: string) => {
    // Allow only whole non-negative digits (prevents scroll-wheel / scientific notation errors)
    const digitsOnly = rawValue.replace(/\D/g, '').slice(0, 7);
    const nextForm: InventoryFormState = {
      ...form,
      quantity: digitsOnly,
    };
    setForm(nextForm);
    clearFieldError('quantity');
    setSubmitError('');
    persistDraft({
      form: nextForm,
      sourceOfSupply,
      supplierOther,
      selectedCategory,
    });
  };

  const handleSourceChange = (val: string) => {
    const nextSource = (val || DEFAULT_SOURCE) as SourceOfSupply;
    const nextOther = nextSource === OTHER_SPECIFY ? supplierOther : '';
    const nextReceivedFrom = nextSource === OTHER_SPECIFY ? nextOther : nextSource;
    const nextForm: InventoryFormState = {
      ...form,
      received_from: nextReceivedFrom,
    };
    setSourceOfSupply(nextSource);
    setSupplierOther(nextOther);
    setForm(nextForm);
    clearFieldError('received_from', 'supplier_other');
    setSubmitError('');
    persistDraft({
      form: nextForm,
      sourceOfSupply: nextSource,
      supplierOther: nextOther,
      selectedCategory,
    });
  };

  const handleSupplierOtherChange = (val: string) => {
    const nextForm: InventoryFormState = {
      ...form,
      received_from: val,
    };
    setSupplierOther(val);
    setForm(nextForm);
    clearFieldError('supplier_other', 'received_from');
    setSubmitError('');
    persistDraft({
      form: nextForm,
      sourceOfSupply,
      supplierOther: val,
      selectedCategory,
    });
  };

  const handleManufacturedDateChange = (rawVal: string) => {
    const sanitized = sanitizeDateInput(rawVal);
    let nextExp = form.expiration_date;
    let nextMode = expirationMode;

    if (sanitized && isValidFourDigitYearDate(sanitized)) {
      const calculated = addMonthsToDate(sanitized, Number(form.shelf_life_months) || 24);
      if (calculated && isValidFourDigitYearDate(calculated)) {
        nextExp = calculated;
        nextMode = 'auto';
      }
    }

    const nextForm: InventoryFormState = {
      ...form,
      manufactured_date: sanitized,
      expiration_date: nextExp,
    };

    setExpirationMode(nextMode);
    setForm(nextForm);
    clearFieldError('manufactured_date');
    if (errors.expiration_date?.includes('manufactured') || nextExp !== form.expiration_date) {
      clearFieldError('expiration_date');
    }
    setSubmitError('');
    persistDraft({
      form: nextForm,
      sourceOfSupply,
      supplierOther,
      selectedCategory,
    });
  };

  const handleExpirationDateChange = (rawVal: string) => {
    const sanitized = sanitizeDateInput(rawVal);
    const nextForm: InventoryFormState = {
      ...form,
      expiration_date: sanitized,
    };

    setExpirationMode('manual');
    setForm(nextForm);
    clearFieldError('expiration_date');
    setSubmitError('');
    persistDraft({
      form: nextForm,
      sourceOfSupply,
      supplierOther,
      selectedCategory,
    });
  };

  const handleRemarksChange = (val: string) => {
    const nextForm: InventoryFormState = {
      ...form,
      remarks: val,
    };
    setForm(nextForm);
    persistDraft({
      form: nextForm,
      sourceOfSupply,
      supplierOther,
      selectedCategory,
    });
  };

  const handleDatePaste =
    (field: 'manufactured_date' | 'expiration_date') =>
    (e: React.ClipboardEvent<HTMLInputElement>) => {
      const text = e.clipboardData ? e.clipboardData.getData('text') : '';
      if (!text) return;

      const parsed = parsePastedDate(text);
      if (parsed) {
        e.preventDefault();
        if (parsed.yearDigits > 4 || (parsed.iso && !isValidFourDigitYearDate(parsed.iso))) {
          setErrors((prev) => ({
            ...prev,
            [field]:
              field === 'manufactured_date'
                ? 'Manufactured date must have a 4-digit year.'
                : 'Expiration date must have a 4-digit year.',
          }));
          return;
        }
        if (parsed.iso) {
          if (field === 'manufactured_date') {
            handleManufacturedDateChange(parsed.iso);
          } else {
            handleExpirationDateChange(parsed.iso);
          }
        }
      } else if (/\d{5,}/.test(text)) {
        e.preventDefault();
        setErrors((prev) => ({
          ...prev,
          [field]:
            field === 'manufactured_date'
              ? 'Manufactured date must have a 4-digit year.'
              : 'Expiration date must have a 4-digit year.',
        }));
      }
    };

  // Validate a single field on blur (defer errors until user exits field)
  const validateSingleField = (field: string): string | undefined => {
    switch (field) {
      case 'category':
        return !selectedCategory.trim() ? 'Select a vaccine category.' : undefined;
      case 'vaccine_type':
        return !form.vaccine_type.trim() ? 'Select a vaccine name or brand.' : undefined;
      case 'batch_number':
        return !form.batch_number.trim() ? 'Enter the batch or lot number.' : undefined;
      case 'quantity':
        if (isEdit) return undefined;
        if (!form.quantity || Number(form.quantity) < 1) {
          return 'Enter an initial quantity of at least 1 vial.';
        }
        return undefined;
      case 'received_from':
        return !form.received_from.trim() ? 'Select or enter the source / supplier.' : undefined;
      case 'supplier_other':
        return sourceOfSupply === OTHER_SPECIFY && !supplierOther.trim()
          ? 'Enter the supplier name.'
          : undefined;
      case 'manufactured_date':
        if (!form.manufactured_date) return undefined;
        if (!isValidFourDigitYearDate(form.manufactured_date)) {
          return 'Enter a valid date with a 4-digit year.';
        }
        if (form.manufactured_date > todayDate) {
          return 'Manufactured date cannot be in the future.';
        }
        return undefined;
      case 'expiration_date': {
        if (!form.expiration_date) return 'Enter the expiration date.';
        if (!isValidFourDigitYearDate(form.expiration_date)) {
          return 'Enter a valid date with a 4-digit year.';
        }
        if (
          form.manufactured_date &&
          isValidFourDigitYearDate(form.manufactured_date) &&
          form.expiration_date <= form.manufactured_date
        ) {
          return 'Expiration date must be later than the manufactured date.';
        }
        if (!isEdit && form.expiration_date <= todayDate) {
          return 'New stock must have a future expiration date.';
        }
        return undefined;
      }
      default:
        return undefined;
    }
  };

  const handleBlurField = (field: string) => () => {
    const message = validateSingleField(field);
    setErrors((prev) => {
      const next = { ...prev };
      if (message) {
        next[field] = message;
      } else {
        delete next[field];
      }

      // Cross-validate expiration when manufactured date is blurred
      if (field === 'manufactured_date' && form.expiration_date) {
        const expErr = validateSingleField('expiration_date');
        if (expErr) next.expiration_date = expErr;
        else if (next.expiration_date?.includes('manufactured')) {
          delete next.expiration_date;
        }
      }
      return next;
    });
  };

  const validateAll = (): Record<string, string> => {
    const next: Record<string, string> = {};
    const fieldsToCheck = [
      'category',
      'vaccine_type',
      'batch_number',
      ...(isEdit ? [] : ['quantity']),
      'received_from',
      ...(sourceOfSupply === OTHER_SPECIFY ? ['supplier_other'] : []),
      'manufactured_date',
      'expiration_date',
    ];

    for (const field of fieldsToCheck) {
      const msg = validateSingleField(field);
      if (msg) next[field] = msg;
    }

    // Avoid duplicate error if "Other (Specify)" is empty: point specifically to supplier_other
    if (sourceOfSupply === OTHER_SPECIFY && next.supplier_other) {
      delete next.received_from;
    }

    return next;
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (saving) return;

    const validationErrors = validateAll();
    if (Object.keys(validationErrors).length > 0) {
      focusErrorsRef.current = true;
      setErrors(validationErrors);
      setSubmitError('Please review and complete the highlighted required fields below.');
      return;
    }

    setErrors({});
    setSubmitError('');
    setSaving(true);

    try {
      if (isEdit && editItem) {
        await api.put(`/inventory/${editItem.inventory_id}`, {
          vaccine_type: form.vaccine_type,
          batch_number: form.batch_number.trim(),
          barcode: form.barcode.trim() || null,
          received_from: form.received_from.trim(),
          manufactured_date: form.manufactured_date || undefined,
          shelf_life_months: form.shelf_life_months,
          open_vial_hours: form.open_vial_hours,
          doses_per_vial: form.doses_per_vial,
          cold_chain_notes: form.cold_chain_notes || undefined,
          expiration_date: form.expiration_date,
        });
      } else {
        await api.post('/inventory', {
          vaccine_type: form.vaccine_type,
          batch_number: form.batch_number.trim(),
          barcode: form.barcode.trim() || null,
          received_from: form.received_from.trim(),
          quantity: Number(form.quantity),
          manufactured_date: form.manufactured_date || undefined,
          shelf_life_months: form.shelf_life_months,
          open_vial_hours: form.open_vial_hours,
          doses_per_vial: form.doses_per_vial,
          cold_chain_notes: form.cold_chain_notes || undefined,
          expiration_date: form.expiration_date,
          remarks: form.remarks.trim() || undefined,
        });
      }

      draft.clearDraft();
      onSaved();
      onClose();
    } catch (err: unknown) {
      const apiError = err as {
        response?: {
          data?: {
            message?: string;
            errors?: Record<string, string[] | string>;
          };
        };
      };
      const backendErrors = apiError.response?.data?.errors;
      const next: Record<string, string> = {};
      if (backendErrors && typeof backendErrors === 'object') {
        Object.entries(backendErrors).forEach(([field, msgs]) => {
          const targetField =
            field === 'received_from' && sourceOfSupply === OTHER_SPECIFY
              ? 'supplier_other'
              : field;
          next[targetField] = Array.isArray(msgs) ? msgs[0] : String(msgs);
        });
      }
      focusErrorsRef.current = true;
      setErrors(next);
      setSubmitError(
        apiError.response?.data?.message ||
          (Object.keys(next).length > 0
            ? 'Please fix the highlighted errors and try again.'
            : 'Something went wrong while saving inventory. Please try again.')
      );
    } finally {
      setSaving(false);
    }
  };

  // Compute helpful live dose capacity hint for multi-dose vaccines in Add mode
  const quantityHint = useMemo(() => {
    if (isEdit) {
      return 'Managed via Adjust Stock to preserve transaction audit logs.';
    }
    const qty = Number(form.quantity);
    if (selectedPreset?.is_multidose && qty > 0) {
      const dpv = Math.max(1, Number(selectedPreset.doses_per_vial || form.doses_per_vial || 1));
      return `≈ ${(qty * dpv).toLocaleString()} patient doses (${dpv} doses per vial)`;
    }
    if (selectedPreset && !selectedPreset.is_multidose && qty > 0) {
      return `${qty.toLocaleString()} single-dose ${qty === 1 ? 'vial' : 'vials'} (1 patient per vial)`;
    }
    return 'Number of sealed vials received in this batch.';
  }, [form.doses_per_vial, form.quantity, isEdit, selectedPreset]);

  // Compute helpful contextual hint for Expiration Date
  const expirationHint = useMemo(() => {
    if (expirationMode === 'auto' && form.manufactured_date && form.expiration_date) {
      const months = selectedPreset?.default_shelf_life_months || form.shelf_life_months || 24;
      return `Auto-calculated (+${months} mos from manufactured date). Editable if printed date differs.`;
    }
    if (form.expiration_date && expiryDaysFromToday !== null && expiryDaysFromToday > 0) {
      const relative = describeExpiry(form.expiration_date);
      if (expiryDaysFromToday <= 30) {
        return `Expiring soon — ${relative}.`;
      }
      return relative;
    }
    return isEdit ? 'Printed expiration date on the vial/box.' : 'Must be a future date.';
  }, [
    expirationMode,
    expiryDaysFromToday,
    form.expiration_date,
    form.manufactured_date,
    form.shelf_life_months,
    isEdit,
    selectedPreset?.default_shelf_life_months,
  ]);

  const vaccinePlaceholder = loadingPresets
    ? 'Loading vaccines…'
    : !selectedCategory
      ? 'Select vaccine category first'
      : vaccineOptions.length === 0
        ? 'No vaccines registered in this category'
        : 'Select vaccine name / brand';

  return (
    <>
      <Modal
        open
        onClose={saving ? undefined : onClose}
        hideBackdrop
        disableEnforceFocus
        sx={{ zIndex: 1400 }}
      >
      <RegistrationDialog>
        <FormModal
          title={isEdit ? 'Edit Stock Batch' : 'Add Stock Batch'}
          subtitle={
            isEdit && editItem
              ? `${editItem.vaccine_type} · Batch ${editItem.batch_number}`
              : 'Record a new vaccine delivery into clinic inventory'
          }
          onClose={() => {
            if (!saving) onClose();
          }}
          maxWidth={780}
          footer={
            <>
              {!isEdit && (
                <DraftStatusBadge
                  status={draft.status}
                  savedAt={draft.savedAt}
                  style={{ marginRight: 'auto' }}
                />
              )}
              {!isEdit && (restoredFromDraft || draft.status === 'saved') && !saving && (
                <button
                  type="button"
                  className="fm-btn fm-btn--cancel"
                  style={{ fontSize: 12, padding: '6px 14px', minHeight: 38 }}
                  onClick={handleDiscardDraft}
                >
                  Discard draft
                </button>
              )}
              <button
                type="button"
                className="fm-btn fm-btn--cancel"
                onClick={onClose}
                disabled={saving}
              >
                Cancel
              </button>
              <button
                type="submit"
                form={formId}
                className="fm-btn fm-btn--submit"
                disabled={saving}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
              >
                {saving && <ButtonSpinner size={16} />}
                <span>
                  {saving
                    ? 'Saving…'
                    : isEdit
                      ? 'Save Batch Changes'
                      : 'Add to Inventory'}
                </span>
              </button>
            </>
          }
        >
          <RegistrationErrors.Provider value={errors}>
            <form
              id={formId}
              ref={formRef}
              className="registration-form"
              noValidate
              aria-label={isEdit ? 'Edit stock batch' : 'Add stock batch'}
              aria-busy={saving}
              onSubmit={(e) => {
                void handleSubmit(e);
              }}
              onKeyDown={(e) => advanceOnEnter(e, () => void handleSubmit())}
            >
              {/* Restored local draft banner */}
              {!isEdit && restoredFromDraft && (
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
                  <span>Restored your unsaved stock batch draft.</span>
                  <button
                    type="button"
                    onClick={handleDiscardDraft}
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

              {/* Preset load error with retry */}
              {presetLoadError && (
                <div
                  role="alert"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: '10px 14px',
                    marginBottom: 18,
                    borderRadius: 10,
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#991b1b',
                    fontSize: 12.5,
                  }}
                >
                  <span>{presetLoadError}</span>
                  <button
                    type="button"
                    onClick={retryLoadPresets}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: '#991b1b',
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

              {/* Submission error summary */}
              {submitError && (
                <p
                  ref={summaryRef}
                  tabIndex={-1}
                  role="alert"
                  className="registration-error"
                >
                  {submitError}
                </p>
              )}

              {/* ── QUICK BARCODE SCAN / AUTO-FILL BAR ── */}
              <div
                style={{
                  padding: '14px 16px',
                  marginBottom: 22,
                  borderRadius: 12,
                  background: 'var(--nav-item-active-bg, #f0fdf8)',
                  border: '1px solid rgba(16, 185, 129, 0.28)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    marginBottom: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <label
                    htmlFor="inv-barcode-input"
                    style={{
                      fontSize: 12.5,
                      fontWeight: 700,
                      color: 'var(--nav-item-active-color, #047857)',
                    }}
                  >
                    Barcode / GS1 Quick Fill{' '}
                    <span style={{ fontWeight: 400, color: 'var(--text-secondary, #64748b)' }}>
                      optional
                    </span>
                  </label>
                  <span style={{ fontSize: 11.5, color: 'var(--text-secondary, #64748b)' }}>
                    USB scanner, camera, or type manually
                  </span>
                </div>

                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <input
                    id="inv-barcode-input"
                    className="fm-input"
                    name="barcode"
                    value={form.barcode}
                    onChange={(e) => handleBarcodeInputChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && form.barcode.trim()) {
                        e.preventDefault();
                        e.stopPropagation();
                        void handleApplyBarcode(form.barcode);
                      }
                    }}
                    placeholder="Scan box barcode or GS1 DataMatrix and press Enter…"
                    maxLength={128}
                    spellCheck={false}
                    disabled={saving}
                    style={{ flex: '1 1 240px' }}
                  />
                  <button
                    type="button"
                    className="fm-btn fm-btn--cancel"
                    disabled={saving || lookingUpBarcode || !form.barcode.trim()}
                    onClick={() => void handleApplyBarcode(form.barcode)}
                    style={{
                      padding: '8px 16px',
                      minHeight: 44,
                      borderRadius: 9999,
                      fontSize: 13,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {lookingUpBarcode ? 'Looking up…' : 'Lookup'}
                  </button>
                  <button
                    type="button"
                    className="fm-btn fm-btn--submit"
                    disabled={saving}
                    onClick={() => setScannerOpen(true)}
                    style={{
                      padding: '8px 16px',
                      minHeight: 44,
                      borderRadius: 9999,
                      fontSize: 13,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M3 7V5a2 2 0 0 1 2-2h2" />
                      <path d="M17 3h2a2 2 0 0 1 2 2v2" />
                      <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
                      <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
                      <line x1="7" y1="12" x2="17" y2="12" />
                    </svg>
                    <span>Scan</span>
                  </button>
                </div>

                {barcodeFeedback && (
                  <p
                    role="status"
                    style={{
                      margin: '8px 0 0',
                      fontSize: 12,
                      fontWeight: 600,
                      color:
                        barcodeFeedback.severity === 'success'
                          ? '#047857'
                          : barcodeFeedback.severity === 'warning'
                            ? '#b45309'
                            : '#334155',
                    }}
                  >
                    {barcodeFeedback.text}
                  </p>
                )}
              </div>

              {/* ── SECTION I: VACCINE & BATCH DETAILS ── */}
              <section className="fm-section" aria-labelledby="inv-section-vaccine">
                <h3 id="inv-section-vaccine" className="fm-section-title">
                  I. Vaccine &amp; Batch Details
                </h3>

                <div className="fm-grid fm-grid--2" style={{ marginBottom: 16 }}>
                  <FormField
                    id="field-category"
                    label="Vaccine Category"
                    required
                    error={Boolean(errors.category)}
                    errorText={errors.category}
                  >
                    <SearchableSelect
                      name="category"
                      value={selectedCategory}
                      options={categoryOptions}
                      placeholder={
                        loadingPresets ? 'Loading categories…' : 'Select vaccine category'
                      }
                      searchPlaceholder="Search category..."
                      noResultsText="No matching category"
                      onChange={handleCategoryChange}
                      disabled={loadingPresets || saving}
                    />
                  </FormField>

                  <FormField
                    id="field-vaccine_type"
                    label="Vaccine Name / Type"
                    required
                    error={Boolean(errors.vaccine_type)}
                    errorText={errors.vaccine_type}
                    hint={
                      selectedCategory && !loadingPresets && vaccineOptions.length === 0
                        ? 'Register this vaccine first under Vaccine Setup.'
                        : undefined
                    }
                  >
                    <SearchableSelect
                      name="vaccine_type"
                      value={form.vaccine_type}
                      options={vaccineOptions}
                      placeholder={vaccinePlaceholder}
                      searchPlaceholder="Search vaccine name..."
                      noResultsText="No matching vaccine"
                      onChange={handleVaccineTypeSelect}
                      disabled={
                        loadingPresets ||
                        saving ||
                        !selectedCategory ||
                        vaccineOptions.length === 0
                      }
                    />
                  </FormField>
                </div>

                {/* Contextual Vaccine Specifications Strip (appears immediately below Vaccine selection) */}
                {selectedPreset && (
                  <output
                    aria-label="Selected vaccine specifications"
                    className="registration-program-card"
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px 16px',
                      padding: '12px 16px',
                      marginBottom: 18,
                      borderRadius: 12,
                      border: '1px solid',
                      fontSize: 12.5,
                      lineHeight: 1.5,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: '6px 14px',
                      }}
                    >
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          padding: '2px 10px',
                          borderRadius: 9999,
                          fontSize: 11.5,
                          fontWeight: 700,
                          background: selectedPreset.is_multidose
                            ? 'rgba(4, 120, 87, 0.14)'
                            : 'rgba(100, 116, 139, 0.14)',
                          color: selectedPreset.is_multidose
                            ? 'var(--nav-item-active-color, #047857)'
                            : 'var(--text-h, #334155)',
                        }}
                      >
                        {selectedPreset.is_multidose
                          ? `Multi-dose · ${selectedPreset.doses_per_vial || 1} doses/vial`
                          : 'Single-dose'}
                      </span>
                      <span>
                        Shelf life:{' '}
                        <strong>
                          {selectedPreset.default_shelf_life_months ||
                            form.shelf_life_months ||
                            24}{' '}
                          mos
                        </strong>
                      </span>
                      <span>
                        Discard after opening:{' '}
                        <strong>
                          {selectedPreset.default_open_vial_hours
                            ? `${selectedPreset.default_open_vial_hours} hrs`
                            : 'Single-use'}
                        </strong>
                      </span>
                    </div>
                    {selectedPreset.storage_temperature_notes && (
                      <span
                        style={{
                          fontSize: 12,
                          color: 'var(--text-secondary, #475569)',
                        }}
                      >
                        Storage: {selectedPreset.storage_temperature_notes}
                      </span>
                    )}
                  </output>
                )}

                <div className="fm-grid fm-grid--2">
                  <FormField
                    id="field-batch_number"
                    label="Batch / Lot No."
                    required
                    error={Boolean(errors.batch_number)}
                    errorText={errors.batch_number}
                  >
                    <input
                      className="fm-input"
                      name="batch_number"
                      type="text"
                      value={form.batch_number}
                      onChange={(e) => handleBatchNumberChange(e.target.value)}
                      onBlur={handleBlurField('batch_number')}
                      placeholder="e.g. BATCH-2026-001"
                      maxLength={100}
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      disabled={saving}
                      style={{ fontFamily: 'monospace', fontWeight: 600 }}
                    />
                  </FormField>

                  <FormField
                    id="field-quantity"
                    label={isEdit ? 'Current Balance (vials)' : 'Initial Quantity (vials)'}
                    required={!isEdit}
                    error={Boolean(errors.quantity)}
                    errorText={errors.quantity}
                    hint={quantityHint}
                  >
                    <input
                      className="fm-input"
                      name="quantity"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={form.quantity}
                      onChange={(e) => handleQuantityChange(e.target.value)}
                      onBlur={handleBlurField('quantity')}
                      placeholder="e.g. 100"
                      autoComplete="off"
                      disabled={isEdit || saving}
                    />
                  </FormField>
                </div>
              </section>

              {/* ── SECTION II: SUPPLY & EXPIRATION ── */}
              <section className="fm-section" aria-labelledby="inv-section-supply">
                <h3 id="inv-section-supply" className="fm-section-title">
                  II. Source &amp; Shelf Life
                </h3>

                {/* Full-width supplier so long DOH/LGU names never clip */}
                <div className="fm-grid fm-grid--1" style={{ marginBottom: 16 }}>
                  <FormField
                    id="field-received_from"
                    label="Source / Supplier"
                    required
                    error={Boolean(errors.received_from)}
                    errorText={errors.received_from}
                  >
                    <SearchableSelect
                      name="received_from"
                      value={sourceOfSupply}
                      options={sourceOptions}
                      placeholder="Select source or supplier"
                      searchPlaceholder="Search supplier type..."
                      noResultsText="No matching source"
                      onChange={handleSourceChange}
                      disabled={saving}
                    />
                  </FormField>

                  {sourceOfSupply === OTHER_SPECIFY && (
                    <FormField
                      id="field-supplier_other"
                      label="Specify Supplier Name"
                      required
                      error={Boolean(errors.supplier_other)}
                      errorText={errors.supplier_other}
                      hint="Choose from the DOH/LGU catalog or type a custom supplier name."
                    >
                      <input
                        className="fm-input"
                        name="supplier_other"
                        type="text"
                        list={supplierDatalistId}
                        value={supplierOther}
                        onChange={(e) => handleSupplierOtherChange(e.target.value)}
                        onBlur={handleBlurField('supplier_other')}
                        placeholder="Type or pick a supplier..."
                        maxLength={500}
                        autoComplete="off"
                        disabled={saving}
                      />
                      <datalist id={supplierDatalistId}>
                        {SUPPLIER_CATALOG.map((supplier) => (
                          <option key={supplier} value={supplier} />
                        ))}
                      </datalist>
                    </FormField>
                  )}
                </div>

                <div className="fm-grid fm-grid--2">
                  <FormField
                    id="field-manufactured_date"
                    label="Manufactured Date (Optional)"
                    error={Boolean(errors.manufactured_date)}
                    errorText={errors.manufactured_date}
                    hint="Auto-calculates expiration date from vaccine shelf life."
                  >
                    <input
                      className="fm-input"
                      name="manufactured_date"
                      type="date"
                      min="1900-01-01"
                      max={todayDate}
                      value={form.manufactured_date}
                      onChange={(e) => handleManufacturedDateChange(e.target.value)}
                      onBlur={handleBlurField('manufactured_date')}
                      onPaste={handleDatePaste('manufactured_date')}
                      disabled={saving}
                    />
                  </FormField>

                  <FormField
                    id="field-expiration_date"
                    label="Expiration Date"
                    required
                    error={Boolean(errors.expiration_date)}
                    errorText={errors.expiration_date}
                    hint={expirationHint}
                  >
                    <input
                      className="fm-input"
                      name="expiration_date"
                      type="date"
                      min={minExpirationDate}
                      max="9999-12-31"
                      value={form.expiration_date}
                      onChange={(e) => handleExpirationDateChange(e.target.value)}
                      onBlur={handleBlurField('expiration_date')}
                      onPaste={handleDatePaste('expiration_date')}
                      disabled={saving}
                    />
                  </FormField>
                </div>
              </section>

              {/* ── SECTION III: REMARKS (Add mode only — attaches to initial Stock Card receipt) ── */}
              {!isEdit && (
                <section className="fm-section" aria-labelledby="inv-section-remarks">
                  <h3 id="inv-section-remarks" className="fm-section-title">
                    III. Delivery Remarks
                  </h3>

                  <div className="fm-grid fm-grid--1">
                    <FormField
                      id="field-remarks"
                      label="Remarks (Optional)"
                      error={Boolean(errors.remarks)}
                      errorText={errors.remarks}
                    >
                      <textarea
                        className="fm-textarea"
                        name="remarks"
                        rows={2}
                        maxLength={500}
                        value={form.remarks}
                        onChange={(e) => handleRemarksChange(e.target.value)}
                        placeholder="Optional notes about this delivery (e.g. invoice no., delivery receipt, cold-chain condition)"
                        disabled={saving}
                      />
                    </FormField>
                  </div>
                </section>
              )}
            </form>
          </RegistrationErrors.Provider>
        </FormModal>
      </RegistrationDialog>
      </Modal>

      <BarcodeScannerDialog
        open={scannerOpen}
        title="Scan Vaccine Carton Barcode"
        subtitle="Scan a product barcode or GS1 DataMatrix to auto-fill vaccine type, batch, and expiry."
        onClose={() => setScannerOpen(false)}
        onDetected={(raw) => {
          void handleApplyBarcode(raw);
        }}
      />
    </>
  );
}
