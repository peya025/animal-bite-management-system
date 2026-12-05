import { useState, type ReactNode } from 'react';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import {
  ANIMAL_SPECIES_OPTIONS,
  BODY_PART_GROUP_OPTIONS,
  EXPOSURE_MODE_OPTIONS,
} from '../../../../shared/constants/biteIntakeContract';
import { useClinicModuleConfig } from '../../../../hooks/useClinicModuleConfig';
import type { PatientReportedIntake } from '../../types/consultation.types';

interface Props {
  patientReportedIntake: PatientReportedIntake | null;
}

const exposureLabels: Record<string, string> = Object.fromEntries(
  EXPOSURE_MODE_OPTIONS.map((option) => [option.value, option.label]),
);
const bodyPartLabels: Record<string, string> = Object.fromEntries(
  BODY_PART_GROUP_OPTIONS.map((option) => [option.value, option.label]),
);
const animalLabels: Record<string, string> = Object.fromEntries(
  ANIMAL_SPECIES_OPTIONS.map((option) => [option.value, option.label]),
);

const isEmpty = (value: unknown) => value === null || value === undefined || value === '';

const display = (value: unknown): string | null => {
  if (value === true) return 'Yes';
  if (value === false) return 'No';
  if (isEmpty(value)) return null;
  return String(value).replaceAll('_', ' ');
};

const joinParts = (parts: Array<string | null | undefined>, sep = ' · ') =>
  parts.filter((p) => p && String(p).trim() !== '').join(sep) || null;

const LABEL_STYLE = {
  fontSize: 11,
  fontWeight: 600,
  letterSpacing: '0.04em',
  textTransform: 'uppercase' as const,
  color: 'var(--text-secondary, #94a3b8)',
  marginBottom: 3,
};

function Field({ label, value, full }: { label: string; value: ReactNode | null; full?: boolean }) {
  const empty = value === null || value === undefined || value === '';
  return (
    <div style={full ? { gridColumn: '1 / -1' } : undefined}>
      <div style={LABEL_STYLE}>{label}</div>
      <div
        style={{
          fontSize: 13,
          lineHeight: 1.45,
          color: empty ? 'var(--text-secondary, #94a3b8)' : 'var(--text-primary, #0f172a)',
          fontWeight: 400,
        }}
      >
        {empty ? 'Not reported' : value}
      </div>
    </div>
  );
}

export default function ExposureAssessmentSection({ patientReportedIntake }: Props) {
  const { clinicalOptions } = useClinicModuleConfig();
  const [expanded, setExpanded] = useState(false);

  if (!patientReportedIntake) return null;

  const intake = patientReportedIntake as PatientReportedIntake & Record<string, any>;

  const resolvedExposureLabels: Record<string, string> = {
    ...exposureLabels,
    ...Object.fromEntries(clinicalOptions.exposure_modes.map((o) => [o.key, o.label])),
  };
  const resolvedBodyPartLabels: Record<string, string> = {
    ...bodyPartLabels,
    ...Object.fromEntries(clinicalOptions.body_part_groups.map((o) => [o.key, o.label])),
  };

  const formatMulti = (raw: unknown, labels: Record<string, string>): string | null => {
    if (isEmpty(raw)) return null;
    const keys = (Array.isArray(raw) ? raw : String(raw).split(','))
      .map((item) => String(item).trim())
      .filter(Boolean);
    if (keys.length === 0) return null;
    return keys.map((k) => labels[k] || display(k) || k).join(', ');
  };

  const reportedMode = intake.reported_mode_of_exposure || intake.exposure_type || '';
  const reportedBodyGroup = intake.body_part_group || intake.body_part_exposed || '';
  const reportedSpecies = intake.animal_species || intake.animal_type || '';

  const incidentDate = display(intake.date_of_exposure || intake.bite_date);
  const incidentTime = display(intake.time_of_exposure || intake.incident_time);
  const exposureText = formatMulti(reportedMode, resolvedExposureLabels);
  const bodyGroupText = formatMulti(reportedBodyGroup, resolvedBodyPartLabels);
  const speciesText = animalLabels[reportedSpecies] || display(reportedSpecies);
  const placeText = display(intake.place_of_exposure || intake.bite_place);

  const bodySite = joinParts([
    bodyGroupText,
    display(intake.body_part_detail || intake.wound_location),
    display(intake.laterality),
  ]);

  const animal = joinParts([
    speciesText,
    display(intake.animal_species_other),
    display(intake.animal_ownership || intake.animal_status),
  ]);

  const woundWashed = isEmpty(intake.site_washed)
    ? null
    : joinParts([
        display(intake.site_washed),
        display(intake.wash_method),
        intake.wash_duration_minutes != null ? `${intake.wash_duration_minutes} mins` : null,
      ]);

  const pastBite = isEmpty(intake.past_bite_history)
    ? null
    : joinParts([display(intake.past_bite_history), display(intake.past_bite_dates)]);

  const hasReferralVitals = Boolean(
    intake.referral_facility ||
      intake.referral_blood_pressure ||
      intake.referral_temperature ||
      intake.referral_provider_name,
  );

  const compactSummary = joinParts([animal, exposureText, bodyGroupText, placeText]);

  return (
    <div
      style={{
        marginBottom: 14,
        border: '1px solid var(--border-glow, #e5e7eb)',
        borderRadius: 12,
        background: 'var(--card-bg-solid, #ffffff)',
        overflow: 'hidden',
      }}
    >
      {/* Compact 1-line Mobile Intake bar */}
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
          padding: '11px 16px',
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
              fontSize: 11.5,
              fontWeight: 700,
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
              color: '#2563eb',
              flexShrink: 0,
            }}
          >
            Mobile Intake
          </span>
          <span style={{ fontSize: 12.5, color: 'var(--text-secondary, #475569)' }}>
            {compactSummary || 'Patient-reported intake details available'}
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
          {expanded ? 'Hide' : 'Details'}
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
          <p
            style={{
              margin: '0 0 14px',
              color: 'var(--text-secondary, #64748b)',
              fontSize: 12,
              lineHeight: 1.5,
            }}
          >
            Reported by the patient via the mobile app. The doctor assesses the exposure category in Form 2; the nurse
            verifies the remaining details in Form 3.
          </p>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
              gap: '14px 22px',
            }}
          >
            <Field label="Incident" value={incidentDate ? joinParts([incidentDate, incidentTime], ' at ') : null} />
            <Field label="Place" value={placeText} />
            <Field label="Reported exposure" value={exposureText} />
            <Field label="Body site" value={bodySite} />

            <Field label="Animal" value={animal} />
            <Field label="Available for observation" value={display(intake.animal_available)} />
            <Field label="Animal condition" value={display(intake.animal_condition_reported)} />
            <Field label="Wound washed" value={woundWashed} />

            <Field label="Past bite history" value={pastBite} />
            <Field label="Prior PEP" value={display(intake.prior_pep_status || intake.prior_rabies_vaccination)} />
            <Field label="First aid / medicine" value={display(intake.care_received)} />
            <Field label="Referring facility" value={display(intake.referral_source || intake.referral_facility)} />

            <Field
              label="Patient narrative"
              value={display(intake.incident_narrative || intake.patient_description)}
              full
            />
          </div>

          {hasReferralVitals && (
            <div
              style={{
                marginTop: 16,
                paddingTop: 14,
                borderTop: '1px solid var(--border-glow, #f1f5f9)',
              }}
            >
              <div style={{ ...LABEL_STYLE, marginBottom: 10 }}>Referral &amp; pre-arrival vitals</div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                  gap: '12px 22px',
                }}
              >
                {intake.referral_facility && <Field label="Referring facility" value={intake.referral_facility} />}
                {intake.referral_provider_name && (
                  <Field label="Attending provider" value={intake.referral_provider_name} />
                )}
                {intake.referral_blood_pressure && (
                  <Field label="Blood pressure" value={`${intake.referral_blood_pressure} mmHg`} />
                )}
                {intake.referral_temperature && <Field label="Temperature" value={`${intake.referral_temperature} °C`} />}
                {intake.referral_height && <Field label="Height" value={`${intake.referral_height} cm`} />}
                {intake.referral_weight && <Field label="Weight" value={`${intake.referral_weight} kg`} />}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
