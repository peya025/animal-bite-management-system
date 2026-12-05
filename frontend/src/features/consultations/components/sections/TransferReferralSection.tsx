import React, { useMemo, useState } from 'react';
import type { TreatmentFormData } from '../../types/consultation.types';
import {
  COMMON_REFERRAL_FACILITIES,
  COMMON_REFERRAL_REASONS,
} from '../../constants/consultation.constants';
import { SearchableSelect } from '../../../../components/forms/SearchableSelect';
import { FormField } from '../FormField';

interface TransferReferralSectionProps {
  formData: TreatmentFormData;
  isFormDisabled: boolean;
  saving: boolean;
  fieldErrors?: Record<string, string>;
  isReferralCompleted?: boolean;
  onFieldChange: (
    key: keyof TreatmentFormData
  ) => (ev: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => void;
  onToggleReferral: (enabled: boolean) => void;
  onSelectFacility: (facility: string) => void;
  onSelectReason: (reason: string) => void;
  onPrintSlip: () => void;
  onSaveAndPrint?: () => void;
  onCompleteReferral: () => void;
}

const STROKE_BTN_STYLE: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  padding: '7px 14px',
  background: 'transparent',
  border: '1px solid rgba(5, 150, 105, 0.38)',
  borderRadius: 8,
  color: '#059669',
  fontSize: 12.5,
  fontWeight: 600,
  cursor: 'pointer',
  fontFamily: 'inherit',
};

export default function TransferReferralSection({
  formData,
  isFormDisabled,
  saving,
  fieldErrors = {},
  isReferralCompleted = false,
  onFieldChange,
  onToggleReferral,
  onSelectFacility,
  onSelectReason,
  onPrintSlip,
  onSaveAndPrint,
  onCompleteReferral,
}: TransferReferralSectionProps) {
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [useCustomFacility, setUseCustomFacility] = useState(() =>
    Boolean(
      formData.transferred_to_facility &&
      !COMMON_REFERRAL_FACILITIES.includes(formData.transferred_to_facility),
    ),
  );

  const isEnabled = Boolean(formData.is_referral || isReferralCompleted);
  const facilityVal = (formData.transferred_to_facility ?? '').trim();

  const facilityOptions = useMemo(
    () => [
      ...COMMON_REFERRAL_FACILITIES.map((fac) => ({ value: fac, label: fac })),
      { value: 'custom', label: 'Other / Enter custom facility…' },
    ],
    [],
  );

  const reasonOptions = useMemo(
    () => COMMON_REFERRAL_REASONS.map((r) => ({ value: r, label: r })),
    [],
  );

  const isCustomSelected =
    useCustomFacility ||
    Boolean(facilityVal && !COMMON_REFERRAL_FACILITIES.includes(facilityVal));

  const handleFacilitySelect = (val: string) => {
    if (val === 'custom') {
      setUseCustomFacility(true);
      onSelectFacility('');
    } else if (val) {
      setUseCustomFacility(false);
      onSelectFacility(val);
    }
  };

  return (
    <div
      style={{
        marginTop: 14,
        marginBottom: 14,
        border: `1px solid ${isEnabled ? 'rgba(5, 150, 105, 0.4)' : 'var(--border-glow, #e5e7eb)'}`,
        borderRadius: 12,
        background: 'var(--card-bg-solid, #ffffff)',
        overflow: 'hidden',
      }}
    >
      {/* Clean single-row header with toggle switch */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: '12px 16px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', minWidth: 0 }}>
          <span
            style={{
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: '0.03em',
              textTransform: 'uppercase',
              color: isEnabled ? '#047857' : 'var(--text-primary, #334155)',
            }}
          >
            Transfer / Refer Patient
          </span>
          <span style={{ fontSize: 12, color: 'var(--text-secondary, #64748b)' }}>
            {isReferralCompleted
              ? `Transferred to ${facilityVal || 'external facility'}`
              : isEnabled
                ? 'Active — refer patient to an external hospital'
                : 'Optional · External hospital referral slip'}
          </span>
        </div>

        {!isFormDisabled && !isReferralCompleted && (
          <button
            type="button"
            role="switch"
            aria-checked={isEnabled}
            aria-label="Refer or transfer patient to an external hospital"
            onClick={() => onToggleReferral(!isEnabled)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              border: 'none',
              background: 'transparent',
              padding: 0,
              cursor: 'pointer',
              fontFamily: 'inherit',
            }}
          >
            <span style={{ fontSize: 12, fontWeight: 600, color: isEnabled ? '#047857' : 'var(--text-secondary, #64748b)' }}>
              {isEnabled ? 'On' : 'Off'}
            </span>
            <span
              style={{
                width: 36,
                height: 20,
                borderRadius: 999,
                background: isEnabled ? '#059669' : '#cbd5e1',
                position: 'relative',
                transition: 'background 160ms ease',
                display: 'inline-block',
              }}
            >
              <span
                style={{
                  position: 'absolute',
                  top: 2,
                  left: isEnabled ? 18 : 2,
                  width: 16,
                  height: 16,
                  borderRadius: '50%',
                  background: '#ffffff',
                  boxShadow: '0 1px 2px rgba(0,0,0,0.18)',
                  transition: 'left 160ms ease',
                }}
              />
            </span>
          </button>
        )}
      </div>

      {/* Completed Referral Row */}
      {isReferralCompleted && (
        <div
          style={{
            padding: '12px 16px',
            borderTop: '1px solid var(--border-glow, #f1f5f9)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ fontSize: 13, color: 'var(--text-primary, #0f172a)' }}>
            Destination: <strong>{facilityVal || 'External Facility'}</strong>
            {formData.transfer_date ? ` · ${formData.transfer_date}` : ''}
          </div>
          <button type="button" onClick={onPrintSlip} style={STROKE_BTN_STYLE}>
            Reprint referral slip
          </button>
        </div>
      )}

      {/* Active Referral Form */}
      {isEnabled && !isReferralCompleted && (
        <div
          style={{
            padding: '14px 16px 16px',
            borderTop: '1px solid var(--border-glow, #f1f5f9)',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          {/* Row 1: Receiving Facility + Transfer Date side by side */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '12px 16px',
              alignItems: 'start',
            }}
          >
            <FormField
              id="field-transferred_to_facility"
              label="Receiving Hospital / Facility"
              required
              error={Boolean(fieldErrors?.transferred_to_facility)}
              errorText={fieldErrors?.transferred_to_facility}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <SearchableSelect
                  aria-label="Receiving Hospital or Facility"
                  value={isCustomSelected ? 'custom' : facilityVal}
                  options={facilityOptions}
                  placeholder="Select receiving hospital or facility…"
                  searchPlaceholder="Search hospital or facility…"
                  noResultsText="No facility found"
                  onChange={handleFacilitySelect}
                  disabled={isFormDisabled}
                />
                {isCustomSelected && (
                  <input
                    className="fm-input"
                    type="text"
                    placeholder="Enter custom hospital / facility name…"
                    value={formData.transferred_to_facility || ''}
                    onChange={onFieldChange('transferred_to_facility')}
                    disabled={isFormDisabled}
                  />
                )}
              </div>
            </FormField>

            <FormField id="field-transfer_date" label="Transfer Date">
              <input
                className="fm-input"
                type="date"
                value={formData.transfer_date || ''}
                onChange={onFieldChange('transfer_date')}
                disabled={isFormDisabled}
              />
            </FormField>
          </div>

          {/* Row 2: Reason for Referral (compact preset dropdown + clean textarea) */}
          <FormField
            id="field-transfer_reason"
            label="Reason for Referral / Clinical Justification"
            error={Boolean(fieldErrors?.transfer_reason)}
            errorText={fieldErrors?.transfer_reason}
            className="fm-grid--full"
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {!isFormDisabled && (
                <SearchableSelect
                  aria-label="Insert common referral reason"
                  value=""
                  options={reasonOptions}
                  placeholder="Optional: insert a standard referral reason…"
                  searchPlaceholder="Search common reasons…"
                  noResultsText="No matching reason"
                  onChange={(val) => {
                    if (val) onSelectReason(val);
                  }}
                />
              )}
              <textarea
                className="fm-textarea"
                rows={2}
                placeholder="Enter clinical reason for transfer (e.g., Requires RIG not available on site, surgical wound repair)"
                value={formData.transfer_reason || ''}
                onChange={onFieldChange('transfer_reason')}
                disabled={isFormDisabled}
              />
            </div>
          </FormField>

          {/* Compact Footer Bar */}
          <div
            style={{
              paddingTop: 12,
              borderTop: '1px solid var(--border-glow, #f1f5f9)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={onPrintSlip}
                style={STROKE_BTN_STYLE}
                title="Preview and print the official DOH Referral Slip"
              >
                Print slip
              </button>
              {onSaveAndPrint && !isFormDisabled && (
                <button
                  type="button"
                  onClick={onSaveAndPrint}
                  disabled={saving}
                  style={{ ...STROKE_BTN_STYLE, opacity: saving ? 0.6 : 1, cursor: saving ? 'not-allowed' : 'pointer' }}
                  title="Save referral details and open printable slip"
                >
                  Save &amp; print
                </button>
              )}
            </div>

            {!isFormDisabled && (
              <button
                type="button"
                onClick={() => setShowConfirmModal(true)}
                disabled={saving || !facilityVal}
                style={{
                  padding: '8px 16px',
                  background: !facilityVal ? '#cbd5e1' : '#047857',
                  border: 'none',
                  borderRadius: 8,
                  color: '#ffffff',
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: saving || !facilityVal ? 'not-allowed' : 'pointer',
                  fontFamily: 'inherit',
                }}
                title="Finalize referral and close this queue visit without forwarding to Form 3"
              >
                Complete referral
              </button>
            )}
          </div>

          <p style={{ margin: '-4px 0 0', fontSize: 11.5, color: 'var(--text-secondary, #94a3b8)' }}>
            Printing alone does not finish the visit — click <strong>Complete referral</strong> to close the ticket as Transferred/Referred without forwarding to Form 3.
          </p>
        </div>
      )}

      {/* Confirmation Modal */}
      {showConfirmModal && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.5)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: 12,
              padding: 24,
              maxWidth: 440,
              width: '100%',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.12)',
            }}
          >
            <h4 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#0f172a' }}>
              Complete patient referral?
            </h4>
            <p style={{ margin: '4px 0 14px', fontSize: 12.5, color: '#64748b' }}>
              This will mark the visit as <strong>Transferred/Referred</strong> and close the queue ticket without forwarding to Form 3.
            </p>

            <div
              style={{
                backgroundColor: '#f8fafc',
                borderRadius: 8,
                padding: '10px 12px',
                fontSize: 12.5,
                color: '#334155',
                lineHeight: 1.55,
                marginBottom: 18,
              }}
            >
              <div>
                <span style={{ color: '#64748b' }}>Facility:</span>{' '}
                <strong>{formData.transferred_to_facility}</strong>
              </div>
              {formData.transfer_reason && (
                <div style={{ marginTop: 4 }}>
                  <span style={{ color: '#64748b' }}>Reason:</span> {formData.transfer_reason}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                disabled={saving}
                style={{
                  padding: '8px 14px',
                  background: 'transparent',
                  border: '1px solid #cbd5e1',
                  borderRadius: 8,
                  color: '#475569',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowConfirmModal(false);
                  onCompleteReferral();
                }}
                disabled={saving}
                style={{
                  padding: '8px 16px',
                  background: '#047857',
                  border: 'none',
                  borderRadius: 8,
                  color: '#ffffff',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: saving ? 'not-allowed' : 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                Complete referral
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
