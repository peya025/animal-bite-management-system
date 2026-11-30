import React from 'react';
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

  const handleProviderChange = (nextValue: string) => {
    const syntheticEvent = {
      target: { name: 'name_of_provider', value: nextValue },
      currentTarget: { name: 'name_of_provider', value: nextValue },
    } as React.ChangeEvent<HTMLInputElement>;
    onFieldChange('name_of_provider')(syntheticEvent);
  };

  return (
    <div className="fm-section">
      <h3 className="fm-section-title">VIII. Laboratory Findings &amp; Diagnostic Impression</h3>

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
  );
}
