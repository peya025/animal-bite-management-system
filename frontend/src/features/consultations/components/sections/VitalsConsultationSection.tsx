import React, { type ReactNode } from 'react';
import type { TreatmentFormData } from '../../types/consultation.types';
import { NATURE_OF_VISIT_OPTIONS } from '../../constants/consultation.constants';
import { splitBloodPressure } from '../../utils/consultationHelpers';
import { getTemperatureStatus } from '../../utils/vitalSignStatus';

interface VitalsConsultationSectionProps {
  formData: TreatmentFormData;
  // Kept for backward-compatibility with call sites — Section II is always read-only in Form 2.
  isFormDisabled: boolean;
  onFieldChange: (
    key: keyof TreatmentFormData
  ) => (ev: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => void;
  onSetReferredBy: (val: string) => void;
}

const LABEL_STYLE: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 600,
  letterSpacing: '0.04em',
  textTransform: 'uppercase',
  color: 'var(--text-secondary, #94a3b8)',
  marginBottom: 4,
};

const UNIT_STYLE: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 400,
  color: 'var(--text-secondary, #94a3b8)',
  marginLeft: 3,
};

function VitalField({
  label,
  value,
  full,
}: {
  label: string;
  value: ReactNode | null;
  full?: boolean;
}) {
  const empty = value === null || value === undefined || value === '';
  return (
    <div style={full ? { gridColumn: '1 / -1' } : undefined}>
      <div style={LABEL_STYLE}>{label}</div>
      <div
        style={{
          fontSize: 13.5,
          lineHeight: 1.45,
          fontWeight: 400,
          color: empty ? 'var(--text-secondary, #94a3b8)' : 'var(--text-primary, #0f172a)',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        {empty ? '—' : value}
      </div>
    </div>
  );
}

/**
 * II. Consultation Details & Vitals — Form 2 (Doctor view)
 *
 * Always read-only. Consolidates Registration-recorded Mode of Transaction,
 * Nature of Visit, Referral details, Consultation date/time, Vitals, and
 * Attending Provider into one clean summary card.
 */
export default function VitalsConsultationSection({
  formData,
}: VitalsConsultationSectionProps) {
  const { systolic, diastolic } = splitBloodPressure(formData.blood_pressure);
  const temperatureStatus = getTemperatureStatus(formData.temperature);

  const formatTime = (t: string) => {
    if (!t) return null;
    if (/(AM|PM)/i.test(t)) return t;
    try {
      const parts = t.split(':');
      const h = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      if (isNaN(h) || isNaN(m)) return t;
      const ampm = h >= 12 ? 'PM' : 'AM';
      const hour12 = h % 12 || 12;
      return `${hour12}:${String(m).padStart(2, '0')} ${ampm}`;
    } catch {
      return t;
    }
  };

  const formattedDate = formData.date_of_consultation
    ? new Date(`${formData.date_of_consultation}T00:00:00`).toLocaleDateString('en-PH', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : null;

  const isReferral = formData.mode_of_transaction === 'referral';
  const modeLabel = isReferral ? 'Referral' : 'Walk-in';
  const natureLabel =
    NATURE_OF_VISIT_OPTIONS.find((opt) => opt.value === formData.nature_of_visit)?.label || null;

  return (
    <div className="fm-section">
      <h3 className="fm-section-title">II. Consultation Details &amp; Vitals</h3>

      <div
        style={{
          padding: '16px 18px',
          border: '1px solid var(--border-glow, #e5e7eb)',
          borderRadius: 12,
          background: 'var(--card-bg-solid, #ffffff)',
        }}
      >
        <p
          style={{
            margin: '0 0 16px',
            paddingBottom: 12,
            borderBottom: '1px solid var(--border-glow, #f1f5f9)',
            color: 'var(--text-secondary, #64748b)',
            fontSize: 12,
            lineHeight: 1.5,
          }}
        >
          Recorded by Registration Staff during registration (read-only for Doctor).
        </p>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
            gap: '16px 24px',
          }}
        >
          <VitalField label="Mode of transaction" value={modeLabel} />

          <VitalField label="Nature of visit" value={natureLabel} />

          <VitalField label="Date of consultation" value={formattedDate} />

          <VitalField label="Consultation time" value={formatTime(formData.consultation_time)} />

          <VitalField
            label="Blood pressure"
            value={
              formData.blood_pressure ? (
                <span>
                  {systolic} / {diastolic}
                  <span style={UNIT_STYLE}>mmHg</span>
                </span>
              ) : null
            }
          />

          <VitalField
            label="Temperature"
            value={
              formData.temperature ? (
                <>
                  <span>
                    {formData.temperature}
                    <span style={UNIT_STYLE}>°C</span>
                  </span>
                  {temperatureStatus && (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        padding: '1px 8px',
                        borderRadius: 999,
                        fontSize: 11,
                        fontWeight: 600,
                        lineHeight: 1.5,
                        color: temperatureStatus.color,
                        background: temperatureStatus.backgroundColor,
                        border: `1px solid ${temperatureStatus.borderColor}`,
                      }}
                    >
                      {temperatureStatus.label}
                    </span>
                  )}
                </>
              ) : null
            }
          />

          <VitalField
            label="Height"
            value={
              formData.height ? (
                <span>
                  {formData.height}
                  <span style={UNIT_STYLE}>cm</span>
                </span>
              ) : null
            }
          />

          <VitalField
            label="Weight"
            value={
              formData.weight ? (
                <span>
                  {formData.weight}
                  <span style={UNIT_STYLE}>kg</span>
                </span>
              ) : null
            }
          />

          <VitalField
            label="Attending provider"
            value={formData.name_of_attending_provider || null}
          />

          {(isReferral || Boolean(formData.referred_by)) && (
            <VitalField label="Referred by" value={formData.referred_by || null} />
          )}

          {isReferral && (
            <VitalField
              label="Referred to"
              value="Tagoloan Rural Health Unit (RHU) / ABTC"
              full
            />
          )}
        </div>
      </div>
    </div>
  );
}
