import React from 'react';
import type { TreatmentFormData } from '../../types/consultation.types';
import { FormField } from '../FormField';

const ANIMAL_SPECIES_OPTIONS: readonly { value: 'dog' | 'cat' | 'other'; label: string }[] = [
  { value: 'dog', label: 'Dog' },
  { value: 'cat', label: 'Cat' },
  { value: 'other', label: 'Other' },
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
  animalCondition: TreatmentFormData['animal_condition'];
  disabled: boolean;
  showCondition: boolean;
  conditionRequired: boolean;
  fieldErrors: Record<string, string>;
  onFieldChange: (
    key: keyof TreatmentFormData
  ) => (ev: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => void;
}

export default function AnimalAssessmentSection({
  animalType,
  animalTypeOther,
  animalCondition,
  disabled,
  showCondition,
  conditionRequired,
  fieldErrors,
  onFieldChange,
}: AnimalAssessmentSectionProps) {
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
            <div className="fm-segmented-control">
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

        {/* Condition */}
        {showCondition && (
          <FormField
            id="field-animal_condition"
            label="Condition"
            required={conditionRequired}
            error={!!fieldErrors.animal_condition}
            errorText={fieldErrors.animal_condition}
          >
            <div className="fm-segmented-control">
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
