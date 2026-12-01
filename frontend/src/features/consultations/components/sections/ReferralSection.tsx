import type { TreatmentFormData } from '../../types/consultation.types';
import { FormField } from '../FormField';

interface ReferralSectionProps {
  formData: TreatmentFormData;
}

const MODE_OPTIONS = [
  { value: 'walk-in', label: 'Walk-in' },
  { value: 'referral', label: 'Referral' },
] as const;

export default function ReferralSection({ formData }: ReferralSectionProps) {
  // Legacy "visited" records are displayed as Walk-in now that the option is removed.
  const currentMode = formData.mode_of_transaction === 'referral' ? 'referral' : 'walk-in';

  return (
    <div className="fm-section">
      <h3 className="fm-section-title">
        II. For CHU / RHU Personnel Only (Para sa Kinatawan ng CHU / RHU Lamang)
      </h3>

      <div className="fm-grid">
        <FormField
          label="Mode of Transaction"
          className="fm-grid--full"
        >
          <div
            role="radiogroup"
            aria-label="Mode of Transaction"
            aria-readonly="true"
            style={{
              display: 'inline-flex',
              gap: 4,
              padding: 4,
              borderRadius: 12,
              border: '1px solid var(--border-glow, #e5e7eb)',
              background: 'var(--card-bg-solid, #ffffff)',
            }}
          >
            {MODE_OPTIONS.map((opt) => {
              const isSelected = currentMode === opt.value;
              return (
                <span
                  key={opt.value}
                  role="radio"
                  aria-checked={isSelected}
                  style={{
                    padding: '7px 18px',
                    borderRadius: 9,
                    fontSize: 13.5,
                    fontWeight: isSelected ? 700 : 500,
                    color: isSelected ? '#ffffff' : 'var(--text-secondary, #6b7280)',
                    background: isSelected ? '#047857' : 'transparent',
                    cursor: 'default',
                    userSelect: 'none',
                    lineHeight: 1.4,
                  }}
                >
                  {opt.label}
                </span>
              );
            })}
          </div>
        </FormField>
      </div>

      {(formData.mode_of_transaction === 'referral' || Boolean(formData.referred_by)) && (
        <div className="fm-grid" style={{ marginTop: 20 }}>
          <FormField label="Referred by" className="fm-grid--full" hint="From Form 1 patient registration">
            <input
              className="fm-input"
              type="text"
              value={formData.referred_by || '—'}
              readOnly
              disabled
            />
          </FormField>
        </div>
      )}

      {formData.mode_of_transaction === 'referral' && (
        <div style={{ marginTop: 20 }}>
          <div className="fm-grid">
            <FormField label="Referred To" className="fm-grid--full" hint="Primary receiving facility: Tagoloan RHU">
              <input
                className="fm-input"
                type="text"
                value="Tagoloan Rural Health Unit (RHU) / ABTC"
                readOnly
                disabled
              />
            </FormField>
          </div>
        </div>
      )}
    </div>
  );
}
