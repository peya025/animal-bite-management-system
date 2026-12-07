import React, { useId } from 'react';
import type { DuplicatePatientMatch } from '../../../types';
import './DuplicatePatientBanner.css';

interface DuplicatePatientBannerProps {
  matches: DuplicatePatientMatch[];
  hasExactMatch: boolean;
  checking?: boolean;
  dobEntered?: boolean;
  confirmedDifferentPerson: boolean;
  onConfirmDifferentPersonChange: (checked: boolean) => void;
  onSelectExistingPatient?: (patientId: number) => void;
  highlightConfirmation?: boolean;
}

const formatReadableDate = (dateStr?: string | null): string => {
  if (!dateStr) return '—';
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

const getInitials = (firstName?: string | null, lastName?: string | null): string => {
  const first = (firstName || '').trim().charAt(0).toUpperCase();
  const last = (lastName || '').trim().charAt(0).toUpperCase();
  return `${first}${last}` || 'PT';
};

const formatAddress = (barangay?: string | null, municipality?: string | null): string => {
  const brgy = (barangay || '').trim();
  const mun = (municipality || '').trim();
  const formattedBrgy = brgy
    ? /^(brgy\.?|barangay)\b/i.test(brgy)
      ? brgy
      : `Brgy. ${brgy}`
    : '';
  return [formattedBrgy, mun].filter(Boolean).join(', ') || '—';
};

export const DuplicatePatientBanner: React.FC<DuplicatePatientBannerProps> = ({
  matches,
  hasExactMatch,
  checking = false,
  dobEntered = false,
  confirmedDifferentPerson,
  onConfirmDifferentPersonChange,
  onSelectExistingPatient,
  highlightConfirmation = false,
}) => {
  const headingId = useId();
  const confirmDescId = useId();

  if (matches.length === 0 && !checking) {
    return null;
  }

  if (matches.length === 0 && checking) {
    return (
      <div
        aria-live="polite"
        style={{
          gridColumn: '1 / -1',
          padding: '10px 14px',
          borderRadius: 10,
          background: 'var(--bg-secondary, #f8fafc)',
          border: '1px solid var(--border-color, #e2e8f0)',
          fontSize: 12.5,
          color: 'var(--text-secondary, #64748b)',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          marginBottom: 14,
        }}
      >
        <span>Checking clinic registry for existing patient records...</span>
      </div>
    );
  }

  const hasHighMatch = matches.some((m) => m.match_tier === 'high');
  const hasHighMatchWithDob = matches.some((m) => m.match_tier === 'high' && Boolean(m.date_of_birth));
  const primaryTier: 'exact' | 'high' | 'homonym' = hasExactMatch
    ? 'exact'
    : hasHighMatch
      ? 'high'
      : 'homonym';

  const hasMotherMaidenOnAnyMatch = matches.some((m) => Boolean(m.mother_maiden_name));
  const hasContactOnAnyMatch = matches.some((m) => Boolean(m.contact_number));
  const verifiableFields = [
    'birthdate',
    'middle name',
    'address',
    ...(hasContactOnAnyMatch ? ['contact number'] : []),
    ...(hasMotherMaidenOnAnyMatch ? ["mother's maiden name"] : []),
  ];
  const attestationText =
    verifiableFields.length > 1
      ? `I verified ${verifiableFields.slice(0, -1).join(', ')}, and ${verifiableFields[verifiableFields.length - 1]} with the patient.`
      : 'I verified the patient identity details.';

  const matchCountLabel = `${matches.length} ${matches.length === 1 ? 'match' : 'matches'}`;

  const themeVars =
    primaryTier === 'exact'
      ? {
          '--dpb-accent': '#ef4444',
          '--dpb-pill-bg': '#fef2f2',
          '--dpb-pill-color': '#dc2626',
          '--dpb-pill-border': '#fecaca',
          '--dpb-th-accent': '#dc2626',
          title: 'Exact duplicate found',
        }
      : primaryTier === 'high'
        ? {
            '--dpb-accent': '#f59e0b',
            '--dpb-pill-bg': '#fffbeb',
            '--dpb-pill-color': '#b45309',
            '--dpb-pill-border': '#fde68a',
            '--dpb-th-accent': '#b45309',
            title: 'Possible duplicate found',
          }
        : {
            '--dpb-accent': '#0284c7',
            '--dpb-pill-bg': '#f0f9ff',
            '--dpb-pill-color': '#0369a1',
            '--dpb-pill-border': '#bae6fd',
            '--dpb-th-accent': '#0369a1',
            title: 'Same-name patient found',
          };

  return (
    <div
      role="region"
      aria-labelledby={headingId}
      className={`dpb-card${highlightConfirmation ? ' dpb-card--highlight' : ''}`}
      style={
        {
          '--dpb-accent': themeVars['--dpb-accent'],
          '--dpb-pill-bg': themeVars['--dpb-pill-bg'],
          '--dpb-pill-color': themeVars['--dpb-pill-color'],
          '--dpb-pill-border': themeVars['--dpb-pill-border'],
          '--dpb-th-accent': themeVars['--dpb-th-accent'],
        } as React.CSSProperties
      }
    >
      {/* Header */}
      <div className="dpb-header">
        <div>
          <div className="dpb-title-row">
            <h4 id={headingId} className="dpb-title">
              {themeVars.title}
            </h4>
            <span className="dpb-count-pill">{matchCountLabel}</span>
          </div>
          <p className="dpb-subtitle">
            {primaryTier === 'exact' ? (
              <>
                Exact name and birth date already in the registry.{' '}
                <strong>Compare the birth date and address with the patient’s ID</strong> before continuing.
              </>
            ) : primaryTier === 'high' ? (
              <>
                Same name already in the registry.{' '}
                <strong>Compare the birth date and address with the patient’s ID</strong> before continuing.
              </>
            ) : (
              <>
                Same name found with different details.{' '}
                <strong>Confirm whether this is the same person</strong> before continuing.
              </>
            )}
          </p>
        </div>

        {checking && <span className="dpb-updating">Updating…</span>}
      </div>

      {/* Compact Tabular Comparison List */}
      <div className="dpb-table-wrap" tabIndex={0} role="region" aria-label="Matching patient records">
        <table className="dpb-table">
          <thead>
            <tr>
              <th scope="col">Patient</th>
              <th scope="col" className="dpb-th-accent">
                Birth Date · Sex
              </th>
              <th scope="col">Address</th>
              <th scope="col">Last Visit</th>
              {onSelectExistingPatient && (
                <th scope="col">
                  <span className="dpb-sr-only">Action</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {matches.map((match) => {
              const initials = getInitials(match.first_name, match.last_name);
              const sourceLabel = match.has_mobile_account ? 'Mobile account' : 'Walk-in';
              const fullAddress = formatAddress(match.address_barangay, match.address_municipality);
              const dobMain = match.date_of_birth ? formatReadableDate(match.date_of_birth) : 'Not recorded';
              const dobSubParts = [
                typeof match.age === 'number' ? `${match.age} yrs` : null,
                match.gender ? match.gender : null,
              ].filter(Boolean);
              const dobSub = dobSubParts.join(' · ') || '—';

              const statusBadge = match.has_completed_primary
                ? { label: 'PEP completed', cls: 'dpb-status-pill--completed' }
                : match.active_episodes_count > 0
                  ? { label: 'Active PEP case', cls: 'dpb-status-pill--active' }
                  : { label: 'Registered', cls: 'dpb-status-pill--registered' };

              return (
                <tr key={match.patient_id}>
                  <th scope="row">
                    <div className="dpb-patient-cell">
                      <div className="dpb-avatar" aria-hidden="true">
                        {initials}
                      </div>
                      <div className="dpb-patient-meta">
                        <div className="dpb-name-row">
                          <span className="dpb-name">{match.full_name}</span>
                          <span className={`dpb-status-pill ${statusBadge.cls}`}>
                            {statusBadge.label}
                          </span>
                        </div>
                        <div
                          className="dpb-subline"
                          title={[match.patient_number, sourceLabel, match.contact_number].filter(Boolean).join(' · ')}
                        >
                          <span className="dpb-subline-mono">{match.patient_number}</span>
                          {' · '}
                          {sourceLabel}
                          {match.contact_number ? ` · ${match.contact_number}` : ''}
                        </div>
                      </div>
                    </div>
                  </th>

                  <td data-label="Birth Date · Sex">
                    <div className="dpb-dob-primary">{dobMain}</div>
                    <div className="dpb-dob-secondary">{dobSub}</div>
                  </td>

                  <td data-label="Address">
                    <div className="dpb-address-text" title={fullAddress}>
                      {fullAddress}
                    </div>
                    {match.mother_maiden_name && (
                      <div
                        className="dpb-mother-text"
                        title={`Mother's maiden name: ${match.mother_maiden_name}`}
                      >
                        Mother: {match.mother_maiden_name}
                      </div>
                    )}
                  </td>

                  <td data-label="Last Visit">
                    <span className="dpb-visit-text">
                      {match.last_visit_date ? formatReadableDate(match.last_visit_date) : 'No visit yet'}
                    </span>
                  </td>

                  {onSelectExistingPatient && (
                    <td>
                      <button
                        type="button"
                        className="dpb-use-btn"
                        onClick={() => onSelectExistingPatient(match.patient_id)}
                      >
                        Use record
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Integrated Footer Strip */}
      {!dobEntered ? (
        <div className="dpb-footer dpb-footer--notice">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0 }} aria-hidden="true">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <span>
            Enter <strong>Date of Birth</strong> above to verify whether this is the same patient or a different person.
          </span>
        </div>
      ) : checking || (!hasExactMatch && hasHighMatchWithDob) ? (
        <div className="dpb-footer dpb-footer--muted" aria-live="polite">
          Verifying birthdate against existing records…
        </div>
      ) : hasExactMatch ? (
        <div
          id="duplicate-confirmation-box"
          className={`dpb-footer${highlightConfirmation ? ' dpb-footer--highlight' : ''}`}
        >
          <label className="dpb-confirm-label">
            <input
              type="checkbox"
              className="dpb-confirm-checkbox"
              checked={confirmedDifferentPerson}
              onChange={(e) => onConfirmDifferentPersonChange(e.target.checked)}
              aria-describedby={confirmDescId}
            />
            <div>
              <div className="dpb-confirm-title">
                This is a different patient. Register as new.
              </div>
              <div id={confirmDescId} className="dpb-confirm-desc">
                {attestationText}
              </div>
            </div>
          </label>
        </div>
      ) : (
        <div className="dpb-footer dpb-footer--muted">
          {primaryTier === 'high' ? (
            <>
              Existing record has no birthdate on file. Click <strong>Use record</strong> above if this is the same person, or continue below to register as a new patient.
            </>
          ) : (
            <>
              Different birthdate or details detected. Click <strong>Use record</strong> above if this is the same person, or continue below to register as a new patient.
            </>
          )}
        </div>
      )}
    </div>
  );
};
