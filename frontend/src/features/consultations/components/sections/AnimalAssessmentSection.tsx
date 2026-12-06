import React, { useMemo } from 'react';
import type { TreatmentFormData } from '../../types/consultation.types';
import { FormField } from '../FormField';
import { SearchableSelect } from '../../../../components/forms/SearchableSelect';
import { buildIcd10Options } from '../../../../shared/constants/icd10Codes';

const ANIMAL_SPECIES_OPTIONS: readonly { value: 'dog' | 'cat' | 'other'; label: string }[] = [
  { value: 'dog', label: 'Dog' },
  { value: 'cat', label: 'Cat' },
  { value: 'other', label: 'Other' },
];

const ANIMAL_OWNERSHIP_OPTIONS: readonly { value: 'owned' | 'stray' | 'unknown'; label: string }[] = [
  { value: 'owned', label: 'Owned' },
  { value: 'stray', label: 'Stray' },
  { value: 'unknown', label: 'Unknown' },
];

const ANIMAL_AVAILABLE_OPTIONS: readonly { value: 'yes' | 'no' | 'unknown'; label: string }[] = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
  { value: 'unknown', label: 'Unknown' },
];

const ANIMAL_CONDITION_OPTIONS: readonly { value: 'healthy' | 'sick' | 'died' | 'unknown'; label: string }[] = [
  { value: 'healthy', label: 'Healthy' },
  { value: 'sick', label: 'Sick' },
  { value: 'died', label: 'Dead' },
  { value: 'unknown', label: 'Unknown' },
];

interface AnimalAssessmentSectionProps {
  animalType: TreatmentFormData['animal_type'];
  animalTypeOther: string;
  animalStatus: TreatmentFormData['animal_status'];
  animalAvailable: TreatmentFormData['animal_available'];
  animalCondition: TreatmentFormData['animal_condition'];
  icdCode: string;
  disabled: boolean;
  showStatus: boolean;
  statusRequired: boolean;
  showAvailable: boolean;
  availableRequired: boolean;
  showCondition: boolean;
  conditionRequired: boolean;
  fieldErrors: Record<string, string>;
  onFieldChange: (
    key: keyof TreatmentFormData
  ) => (ev: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => void;
  onIcdCodeChange: (value: string) => void;
}

export default function AnimalAssessmentSection({
  animalType,
  animalTypeOther,
  animalStatus,
  animalAvailable,
  animalCondition,
  icdCode,
  disabled,
  showStatus,
  statusRequired,
  showAvailable,
  availableRequired,
  showCondition,
  conditionRequired,
  fieldErrors,
  onFieldChange,
  onIcdCodeChange,
}: AnimalAssessmentSectionProps) {
  const icd10Options = useMemo(() => buildIcd10Options(icdCode), [icdCode]);

  return (
    <section
      className="fm-section"
      aria-label="Animal"
      style={{
        marginBottom: 16,
        paddingBottom: 16,
        borderBottom: '1px solid var(--border-light, #e5e7eb)',
      }}
    >
      <h3
        className="fm-section-title"
        style={{
          marginBottom: 14,
        }}
      >
        Animal
      </h3>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: '16px 20px',
          alignItems: 'start',
        }}
      >
        {/* Species (Required — Locked for Bite Map & Bite Cases surveillance) */}
        <div>
          <FormField
            id="field-animal_type"
            label="Species"
            required
            error={!!fieldErrors.animal_type}
            errorText={fieldErrors.animal_type}
          >
            <div className="fm-segmented-control fm-segmented-control--compact">
              {ANIMAL_SPECIES_OPTIONS.map((opt) => {
                const isSelected = animalType === opt.value;
                const optionClasses = [
                  'fm-segmented-option',
                  isSelected ? 'fm-segmented-option--selected' : '',
                  disabled ? 'fm-segmented-option--disabled' : '',
                ]
                  .filter(Boolean)
                  .join(' ');
                return (
                  <label key={opt.value} className={optionClasses}>
                    <input
                      type="radio"
                      name="animal_type"
                      value={opt.value}
                      checked={isSelected}
                      onChange={onFieldChange('animal_type')}
                      disabled={disabled}
                      className="fm-visually-hidden"
                    />
                    {opt.label}
                  </label>
                );
              })}
            </div>
          </FormField>

          {animalType === 'other' && (
            <div style={{ marginTop: 10 }}>
              <FormField
                id="field-animal_type_other"
                label="Specify other animal"
                required
                error={!!fieldErrors.animal_type_other}
                errorText={fieldErrors.animal_type_other}
              >
                <input
                  type="text"
                  name="animal_type_other"
                  className="fm-input"
                  value={animalTypeOther}
                  onChange={onFieldChange('animal_type_other')}
                  disabled={disabled}
                  required
                  aria-invalid={Boolean(fieldErrors.animal_type_other) || undefined}
                  placeholder="Specify other animal (e.g. Monkey, Bat, Rat)"
                />
              </FormField>
            </div>
          )}
        </div>

        {/* ICD-10 Code */}
        <div id="field-icd_code" className="fm-field">
          <label className="fm-label" style={{ display: 'block', marginBottom: 6 }}>
            ICD-10 Code
          </label>
          <SearchableSelect
            size="sm"
            options={icd10Options}
            value={icdCode}
            placeholder="Select ICD-10 code..."
            searchPlaceholder="Search ICD-10 code..."
            disabled={disabled}
            aria-label="ICD-10 Code"
            onChange={onIcdCodeChange}
          />
          <span
            className="registration-field-hint"
            style={{ display: 'block', fontSize: 11.5, color: 'var(--text-secondary, #64748b)', marginTop: 4 }}
          >
            Auto-updates based on species &amp; exposure mode
          </span>
        </div>

        {/* Ownership */}
        {showStatus && (
          <FormField
            id="field-animal_status"
            label="Ownership"
            required={statusRequired}
            error={!!fieldErrors.animal_status}
            errorText={fieldErrors.animal_status}
          >
            <div className="fm-segmented-control fm-segmented-control--compact">
              {ANIMAL_OWNERSHIP_OPTIONS.map((opt) => {
                const isSelected = animalStatus === opt.value;
                const optionClasses = [
                  'fm-segmented-option',
                  isSelected ? 'fm-segmented-option--selected' : '',
                  disabled ? 'fm-segmented-option--disabled' : '',
                ]
                  .filter(Boolean)
                  .join(' ');
                return (
                  <label key={opt.value} className={optionClasses}>
                    <input
                      type="radio"
                      name="animal_status"
                      value={opt.value}
                      checked={isSelected}
                      onChange={onFieldChange('animal_status')}
                      disabled={disabled}
                      className="fm-visually-hidden"
                    />
                    {opt.label}
                  </label>
                );
              })}
            </div>
          </FormField>
        )}

        {/* Available for 14-day observation */}
        {showAvailable && (
          <FormField
            id="field-animal_available"
            label="Available for 14-day observation"
            required={availableRequired}
            error={!!fieldErrors.animal_available}
            errorText={fieldErrors.animal_available}
          >
            <div className="fm-segmented-control fm-segmented-control--compact">
              {ANIMAL_AVAILABLE_OPTIONS.map((opt) => {
                const isSelected = animalAvailable === opt.value;
                const optionClasses = [
                  'fm-segmented-option',
                  isSelected ? 'fm-segmented-option--selected' : '',
                  disabled ? 'fm-segmented-option--disabled' : '',
                ]
                  .filter(Boolean)
                  .join(' ');
                return (
                  <label key={opt.value} className={optionClasses}>
                    <input
                      type="radio"
                      name="animal_available"
                      value={opt.value}
                      checked={isSelected}
                      onChange={onFieldChange('animal_available')}
                      disabled={disabled}
                      className="fm-visually-hidden"
                    />
                    {opt.label}
                  </label>
                );
              })}
            </div>
          </FormField>
        )}

        {/* Condition */}
        {showCondition && (
          <FormField
            id="field-animal_condition"
            label="Condition"
            required={conditionRequired}
            error={!!fieldErrors.animal_condition}
            errorText={fieldErrors.animal_condition}
          >
            <div className="fm-segmented-control fm-segmented-control--compact">
              {ANIMAL_CONDITION_OPTIONS.map((opt) => {
                const isSelected = animalCondition === opt.value;
                const optionClasses = [
                  'fm-segmented-option',
                  isSelected ? 'fm-segmented-option--selected' : '',
                  disabled ? 'fm-segmented-option--disabled' : '',
                ]
                  .filter(Boolean)
                  .join(' ');
                return (
                  <label key={opt.value} className={optionClasses}>
                    <input
                      type="radio"
                      name="animal_condition"
                      value={opt.value}
                      checked={isSelected}
                      onChange={onFieldChange('animal_condition')}
                      disabled={disabled}
                      className="fm-visually-hidden"
                    />
                    {opt.label}
                  </label>
                );
              })}
            </div>
          </FormField>
        )}
      </div>
    </section>
  );
}
