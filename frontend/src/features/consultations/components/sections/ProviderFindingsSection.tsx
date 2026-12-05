import React, { useEffect, useState } from 'react';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import type { TreatmentFormData } from '../../types/consultation.types';
import { FormField } from '../FormField';
import { useClinicModuleConfig } from '../../../../hooks/useClinicModuleConfig';
import ProviderCombobox from '../../../../shared/components/ProviderCombobox';

interface ProviderFindingsSectionProps {
  formData: TreatmentFormData;
  isFormDisabled: boolean;
  onFieldChange: (
    key: keyof TreatmentFormData
  ) => (ev: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => void;
}

export default function ProviderFindingsSection({
  formData,
  isFormDisabled,
  onFieldChange,
}: ProviderFindingsSectionProps) {
  const { healthcareProviderOptions } = useClinicModuleConfig();
  const hasLabData = Boolean(
    (formData.performed_lab_test || '').trim() || (formData.laboratory_findings || '').trim(),
  );
  const [expanded, setExpanded] = useState(hasLabData);

  useEffect(() => {
    if (hasLabData) setExpanded(true);
  }, [hasLabData]);

  const handleProviderChange = (nextValue: string) => {
    const syntheticEvent = {
      target: { name: 'name_of_provider', value: nextValue },
      currentTarget: { name: 'name_of_provider', value: nextValue },
    } as React.ChangeEvent<HTMLInputElement>;
    onFieldChange('name_of_provider')(syntheticEvent);
  };

  return (
    <div
      style={{
        marginTop: 14,
        marginBottom: 16,
        border: '1px solid var(--border-glow, #e5e7eb)',
        borderRadius: 12,
        background: 'var(--card-bg-solid, #ffffff)',
        overflow: 'hidden',
      }}
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: '12px 16px',
          border: 'none',
          background: 'transparent',
          cursor: 'pointer',
          textAlign: 'left',
          fontFamily: 'inherit',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 }}>
          <span
            style={{
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: '0.03em',
              textTransform: 'uppercase',
              color: 'var(--text-primary, #334155)',
            }}
          >
            Provider &amp; Laboratory Findings
          </span>
          <span style={{ fontSize: 12, color: 'var(--text-secondary, #64748b)' }}>
            {formData.name_of_provider ? `Provider: ${formData.name_of_provider}` : 'Optional'}
            {hasLabData ? ' · Lab notes recorded' : ' · Optional lab findings'}
          </span>
        </div>

        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            fontSize: 12,
            fontWeight: 600,
            color: 'var(--text-secondary, #64748b)',
            flexShrink: 0,
          }}
        >
          {expanded ? 'Hide' : 'Edit / Add'}
          <ExpandMoreIcon
            sx={{
              fontSize: 18,
              transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)',
              transition: 'transform 160ms ease',
            }}
          />
        </span>
      </button>

      {expanded && (
        <div
          style={{
            padding: '14px 16px 16px',
            borderTop: '1px solid var(--border-glow, #f1f5f9)',
          }}
        >
          <div className="fm-grid">
            <FormField label="Name of Health Care Provider">
              <ProviderCombobox
                name="name_of_provider"
                value={formData.name_of_provider}
                options={healthcareProviderOptions}
                disabled={isFormDisabled}
                placeholder="Search or enter health care provider..."
                onChange={handleProviderChange}
              />
            </FormField>

            <FormField label="Performed Laboratory Test">
              <input
                className="fm-input"
                type="text"
                name="performed_lab_test"
                value={formData.performed_lab_test}
                onChange={onFieldChange('performed_lab_test')}
                disabled={isFormDisabled}
                placeholder="e.g. Gram Stain, CBC, Culture & Sensitivity"
              />
            </FormField>

            <FormField label="Laboratory Findings / Impression" className="fm-grid--full">
              <textarea
                className="fm-textarea"
                name="laboratory_findings"
                value={formData.laboratory_findings}
                onChange={onFieldChange('laboratory_findings')}
                rows={3}
                disabled={isFormDisabled}
                placeholder="Enter laboratory findings or diagnostic impressions..."
              />
            </FormField>
          </div>
        </div>
      )}
    </div>
  );
}
