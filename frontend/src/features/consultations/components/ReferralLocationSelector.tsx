import { useState, useEffect, useMemo } from 'react';
import {
  MISAMIS_ORIENTAL_MUNICIPALITIES,
  suggestReferralFacility,
} from '../../patients/hooks/useAddressLocation';
import {
  EXTENDED_FALLBACK_BARANGAYS,
  findMatchingBarangayOption,
  formatSuggestedReferralFacility,
  resolveReferralLocation,
} from '../../patients/utils/referralLocation';
import { SearchableSelect } from '../../../components/forms/SearchableSelect';
import type { PsgcItem } from '../../patients/types';

const PSGC = 'https://psgc.gitlab.io/api';

interface ReferralLocationSelectorProps {
  label: string;
  value: string;
  onChange: (facility: string) => void;
  disabled?: boolean;
  hintTexts?: Array<string | null | undefined>;
}

export default function ReferralLocationSelector({
  label,
  value,
  onChange,
  disabled = false,
  hintTexts,
}: ReferralLocationSelectorProps) {
  // Scope manual dropdown selections to the exact `value` they correspond to so any
  // external reset (e.g., mode change, draft discard) or manual text edit cleanly re-derives state.
  const [manualSelection, setManualSelection] = useState<{
    forValue: string;
    municipalityCode: string;
    barangayName: string;
  } | null>(null);
  const [fetchedBarangaysByMun, setFetchedBarangaysByMun] = useState<Record<string, PsgcItem[]>>({});
  const [loadingMunCode, setLoadingMunCode] = useState<string | null>(null);

  const resolvedFromValue = useMemo(
    () => resolveReferralLocation(value, hintTexts ? { hintTexts } : undefined),
    [value, hintTexts]
  );
  const activeManual = manualSelection && manualSelection.forValue === value ? manualSelection : null;
  const municipalityCode = activeManual ? activeManual.municipalityCode : resolvedFromValue.municipalityCode;
  const rawBarangayName = activeManual ? activeManual.barangayName : resolvedFromValue.barangayName;

  const barangays = useMemo(() => {
    if (!municipalityCode || municipalityCode === 'other') return [];
    return fetchedBarangaysByMun[municipalityCode] ?? EXTENDED_FALLBACK_BARANGAYS[municipalityCode] ?? [];
  }, [municipalityCode, fetchedBarangaysByMun]);

  const barangayName = useMemo(() => {
    if (!rawBarangayName) return '';
    const matched = findMatchingBarangayOption(barangays, rawBarangayName);
    return matched ? matched.name : rawBarangayName;
  }, [barangays, rawBarangayName]);

  const loadingBrgy = Boolean(
    municipalityCode &&
    municipalityCode !== 'other' &&
    loadingMunCode === municipalityCode &&
    !fetchedBarangaysByMun[municipalityCode]
  );

  // Fetch barangays from PSGC when municipality changes
  useEffect(() => {
    if (!municipalityCode || municipalityCode === 'other' || fetchedBarangaysByMun[municipalityCode]) {
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);

    Promise.resolve()
      .then(() => {
        if (!cancelled) setLoadingMunCode(municipalityCode);
        return fetch(`${PSGC}/cities-municipalities/${municipalityCode}/barangays/`, { signal: controller.signal });
      })
      .then(r => {
        if (!r.ok) throw new Error('API failed');
        return r.json();
      })
      .then((d: PsgcItem[]) => {
        if (cancelled) return;
        if (Array.isArray(d) && d.length > 0) {
          const sorted = d.sort((a, b) => a.name.localeCompare(b.name));
          setFetchedBarangaysByMun((prev) => ({ ...prev, [municipalityCode]: sorted }));
        } else {
          throw new Error('Empty response');
        }
      })
      .catch(() => {
        if (cancelled) return;
        const fallback = EXTENDED_FALLBACK_BARANGAYS[municipalityCode] || [];
        setFetchedBarangaysByMun((prev) => ({ ...prev, [municipalityCode]: fallback }));
      })
      .finally(() => {
        clearTimeout(timer);
        if (!cancelled) {
          setLoadingMunCode((prev) => (prev === municipalityCode ? null : prev));
        }
      });

    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [municipalityCode, fetchedBarangaysByMun]);

  const municipalityOptions = useMemo(
    () => [
      ...MISAMIS_ORIENTAL_MUNICIPALITIES.map((m) => ({ value: m.code, label: m.name })),
      { value: 'other', label: 'Other / Outside MisOr' },
    ],
    []
  );

  const barangayOptions = useMemo(() => {
    const base = barangays.map((b) => ({ value: b.name, label: b.name }));
    if (barangayName && !base.some((b) => b.value === barangayName)) {
      return [{ value: barangayName, label: barangayName }, ...base];
    }
    return base;
  }, [barangays, barangayName]);

  const handleMunicipalityChange = (code: string) => {
    if (code === 'other') {
      const nextVal = 'Other Facility (Specify)';
      setManualSelection({ forValue: nextVal, municipalityCode: code, barangayName: '' });
      onChange(nextVal);
      return;
    }

    const clearingOtherPlaceholder = value.trim().toLowerCase() === 'other facility (specify)';
    const nextVal = clearingOtherPlaceholder ? '' : value;
    setManualSelection({ forValue: nextVal, municipalityCode: code, barangayName: '' });
    if (clearingOtherPlaceholder) {
      onChange('');
    }
  };

  const handleBarangayChange = (name: string) => {
    if (!name) {
      setManualSelection({ forValue: value, municipalityCode, barangayName: '' });
      return;
    }

    // Auto-suggest Barangay Health Station (BHS) name based on selected barangay
    const suggested = formatSuggestedReferralFacility(
      name,
      municipalityCode,
      suggestReferralFacility(name)
    );
    setManualSelection({ forValue: suggested, municipalityCode, barangayName: name });
    onChange(suggested);
  };

  return (
    <div className="fm-field" style={{ gridColumn: '1 / -1' }}>
      <label className="fm-label">{label}</label>
      <div className="fm-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px 16px' }}>
        {/* 1. City / Municipality */}
        <div>
          <span style={{ display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--text-secondary, #6b7280)', marginBottom: 6 }}>
            1. City / Municipality
          </span>
          <SearchableSelect
            aria-label="City or Municipality"
            value={municipalityCode}
            options={municipalityOptions}
            placeholder="— Select Municipality —"
            searchPlaceholder="Search municipality..."
            noResultsText="No municipality found"
            onChange={handleMunicipalityChange}
            disabled={disabled}
          />
        </div>

        {/* 2. Barangay */}
        <div>
          <span style={{ display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--text-secondary, #6b7280)', marginBottom: 6 }}>
            2. Barangay
          </span>
          <SearchableSelect
            aria-label="Barangay"
            value={barangayName}
            options={barangayOptions}
            placeholder={
              municipalityCode === 'other'
                ? 'Outside Misamis Oriental'
                : !municipalityCode
                ? '— Select Municipality First —'
                : loadingBrgy && barangayOptions.length === 0
                ? 'Loading…'
                : '— Select Barangay —'
            }
            searchPlaceholder="Search barangay..."
            noResultsText="No barangay found"
            onChange={handleBarangayChange}
            disabled={disabled || municipalityCode === 'other' || !municipalityCode}
          />
        </div>

        {/* 3. Health Center / Facility Name */}
        <div>
          <span style={{ display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--text-secondary, #6b7280)', marginBottom: 6 }}>
            3. Health Center / Facility Name
          </span>
          <input
            className="fm-input"
            type="text"
            value={value}
            onChange={e => onChange(e.target.value)}
            placeholder="e.g. Barangay Health Station (BHS)"
            disabled={disabled}
          />
        </div>
      </div>
    </div>
  );
}
