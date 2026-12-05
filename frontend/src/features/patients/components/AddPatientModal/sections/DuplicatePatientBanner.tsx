import React from 'react';
import type { DuplicatePatientMatch } from '../../../types';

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

  const accent =
    primaryTier === 'exact'
      ? {
          stripe: '#ef4444',
          iconBg: '#fef2f2',
          iconColor: '#dc2626',
          title: 'Exact duplicate patient found',
          subtitle:
            matches.length === 1
              ? '1 existing record matches this name and birthdate. Reuse it unless you verified this is a different person.'
              : `${matches.length} existing records match this name and birthdate. Verify with the patient first.`,
        }
      : primaryTier === 'high'
        ? {
            stripe: '#f59e0b',
            iconBg: '#fef3c7',
            iconColor: '#d97706',
            title: 'Possible duplicate patient found',
            subtitle:
              matches.length === 1
                ? dobEntered
                  ? '1 existing record matches this name. Verify with the patient first.'
                  : '1 existing record matches this name. Enter Date of Birth above to verify.'
                : dobEntered
                  ? `${matches.length} existing records match this name. Verify with the patient first.`
                  : `${matches.length} existing records match this name. Enter Date of Birth above to verify.`,
          }
        : {
            stripe: '#0284c7',
            iconBg: '#e0f2fe',
            iconColor: '#0369a1',
            title: 'Same-name patient found (different details)',
            subtitle:
              matches.length === 1
                ? '1 existing record shares this name with a different birthdate, sex, middle name, or suffix.'
                : `${matches.length} existing records share this name with different details. Confirm whether any is the same person.`,
          };

  return (
    <div
      role="region"
      aria-label="Duplicate patient check results"
      style={{
        gridColumn: '1 / -1',
        background: 'var(--card-bg-solid, #ffffff)',
        border: '1px solid var(--border-color, #e2e8f0)',
        borderLeft: `4px solid ${accent.stripe}`,
        borderRadius: 12,
        padding: '14px 16px',
        marginBottom: 14,
        boxShadow: highlightConfirmation
          ? '0 0 0 3px rgba(239, 68, 68, 0.2)'
          : '0 1px 3px rgba(15, 23, 42, 0.04)',
        transition: 'box-shadow 0.2s ease',
      }}
    >
      {/* Top Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          marginBottom: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 9,
              background: accent.iconBg,
              color: accent.iconColor,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
              <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          </div>
          <div>
            <div
              style={{
                fontSize: 14.5,
                fontWeight: 700,
                color: 'var(--text-h, #0f172a)',
                lineHeight: 1.3,
              }}
            >
              {accent.title}
            </div>
            <div
              style={{
                fontSize: 12.5,
                color: 'var(--text-secondary, #64748b)',
                marginTop: 2,
                lineHeight: 1.4,
              }}
            >
              {accent.subtitle}
            </div>
          </div>
        </div>

        {checking && (
          <span
            style={{
              fontSize: 11.5,
              color: 'var(--text-secondary, #64748b)',
              whiteSpace: 'nowrap',
              fontWeight: 500,
            }}
          >
            Updating...
          </span>
        )}
      </div>

      {/* Match Cards */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          ...(matches.length > 1 ? { maxHeight: 300, overflowY: 'auto', paddingRight: 4 } : {}),
        }}
      >
        {matches.map((match) => {
          const initials = getInitials(match.first_name, match.last_name);
          const sourceLabel = match.has_mobile_account ? 'Mobile account' : 'Walk-in';
          const dobDisplay = match.date_of_birth
            ? `${formatReadableDate(match.date_of_birth)}${typeof match.age === 'number' ? ` (${match.age} yrs)` : ''}`
            : 'Not recorded';

          return (
            <div
              key={match.patient_id}
              style={{
                border: '1px solid var(--border-color, #e2e8f0)',
                borderRadius: 12,
                background: 'var(--card-bg-solid, #ffffff)',
                overflow: 'hidden',
              }}
            >
              {/* Card Top Identity Row */}
              <div
                style={{
                  padding: '14px 18px',
                  borderBottom: '1px solid var(--border-color, #f1f5f9)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: '50%',
                      background: '#d1fae5',
                      color: '#065f46',
                      fontSize: 13.5,
                      fontWeight: 700,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      letterSpacing: '0.02em',
                    }}
                  >
                    {initials}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 15,
                        fontWeight: 700,
                        color: 'var(--text-h, #0f172a)',
                        lineHeight: 1.3,
                      }}
                    >
                      {match.full_name}
                    </div>
                    <div
                      style={{
                        fontFamily: 'monospace',
                        fontSize: 12,
                        color: 'var(--text-secondary, #64748b)',
                        marginTop: 2,
                      }}
                    >
                      {match.patient_number} · {sourceLabel}
                    </div>
                  </div>
                </div>

                {/* Clinical Status Pill */}
                {match.has_completed_primary ? (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '5px 12px',
                      borderRadius: 999,
                      background: '#ecfdf5',
                      color: '#047857',
                      fontSize: 12,
                      fontWeight: 600,
                    }}
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                    </svg>
                    PEP completed
                  </span>
                ) : match.active_episodes_count > 0 ? (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '5px 12px',
                      borderRadius: 999,
                      background: '#eff6ff',
                      color: '#1d4ed8',
                      fontSize: 12,
                      fontWeight: 600,
                    }}
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <path d="m18 2 4 4" />
                      <path d="m17 7 3-3" />
                      <path d="M19 9 8.7 19.3c-1 1-2.5 1-3.4 0l-.6-.6c-1-1-1-2.5 0-3.4L15 5" />
                      <path d="m9 11 4 4" />
                      <path d="m5 19-3 3" />
                      <path d="m14 4 6 6" />
                    </svg>
                    Active PEP case
                  </span>
                ) : (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '5px 12px',
                      borderRadius: 999,
                      background: '#f1f5f9',
                      color: '#475569',
                      fontSize: 12,
                      fontWeight: 600,
                    }}
                  >
                    Registered record
                  </span>
                )}
              </div>

              {/* Card Middle Details Grid */}
              <div
                style={{
                  padding: '12px 16px',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                  gap: '10px 20px',
                }}
              >
                <div>
                  <div style={{ fontSize: 11.5, color: '#94a3b8', marginBottom: 2 }}>
                    Date of birth
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-h, #0f172a)' }}>
                    {dobDisplay}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: 11.5, color: '#94a3b8', marginBottom: 2 }}>
                    Sex
                  </div>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      color: 'var(--text-h, #0f172a)',
                      textTransform: 'capitalize',
                    }}
                  >
                    {match.gender || '—'}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: 11.5, color: '#94a3b8', marginBottom: 2 }}>
                    Address
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-h, #0f172a)' }}>
                    {formatAddress(match.address_barangay, match.address_municipality)}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: 11.5, color: '#94a3b8', marginBottom: 2 }}>
                    Last visit
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-h, #0f172a)' }}>
                    {match.last_visit_date ? formatReadableDate(match.last_visit_date) : 'No visit yet'}
                  </div>
                </div>

                {match.contact_number && (
                  <div>
                    <div style={{ fontSize: 11.5, color: '#94a3b8', marginBottom: 2 }}>
                      Contact number
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-h, #0f172a)', fontFamily: 'monospace' }}>
                      {match.contact_number}
                    </div>
                  </div>
                )}

                {match.mother_maiden_name && (
                  <div style={{ gridColumn: match.contact_number ? 'auto' : '1 / -1' }}>
                    <div style={{ fontSize: 11.5, color: '#94a3b8', marginBottom: 2 }}>
                      Mother’s maiden name
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-h, #0f172a)' }}>
                      {match.mother_maiden_name}
                    </div>
                  </div>
                )}
              </div>

              {/* Card Bottom Action Bar */}
              {onSelectExistingPatient && (
                <div
                  style={{
                    padding: '10px 16px',
                    background: 'var(--bg-secondary, #f8fafc)',
                    borderTop: '1px solid var(--border-color, #f1f5f9)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 10,
                  }}
                >
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 12.5,
                      color: 'var(--text-secondary, #64748b)',
                    }}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="12" cy="12" r="10" />
                      <line x1="12" y1="16" x2="12" y2="12" />
                      <line x1="12" y1="8" x2="12.01" y2="8" />
                    </svg>
                    Same person? Reuse this record.
                  </span>

                  <button
                    type="button"
                    onClick={() => onSelectExistingPatient(match.patient_id)}
                    style={{
                      minHeight: 36,
                      height: 36,
                      padding: '0 14px',
                      borderRadius: 8,
                      fontSize: 13,
                      fontWeight: 600,
                      background: 'var(--card-bg-solid, #ffffff)',
                      color: 'var(--text-h, #0f172a)',
                      border: '1px solid var(--border-color, #cbd5e1)',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                      transition: 'background-color 0.15s ease, border-color 0.15s ease',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = '#f1f5f9';
                      e.currentTarget.style.borderColor = '#94a3b8';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'var(--card-bg-solid, #ffffff)';
                      e.currentTarget.style.borderColor = 'var(--border-color, #cbd5e1)';
                    }}
                  >
                    <span>Use existing record</span>
                    <span aria-hidden="true">→</span>
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Bottom Disambiguation Footer */}
      {!dobEntered ? (
        <div
          style={{
            marginTop: 12,
            padding: '10px 14px',
            borderRadius: 8,
            background: '#fffbeb',
            border: '1px solid #fde68a',
            fontSize: 12.5,
            color: '#92400e',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            lineHeight: 1.4,
          }}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0 }}>
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <span>
            Enter <strong>Date of Birth</strong> above to confirm whether this is the same patient or a different person.
          </span>
        </div>
      ) : checking || (!hasExactMatch && hasHighMatchWithDob) ? (
        <div
          aria-live="polite"
          style={{
            marginTop: 12,
            padding: '10px 14px',
            borderRadius: 8,
            background: 'var(--bg-secondary, #f8fafc)',
            border: '1px solid var(--border-color, #e2e8f0)',
            fontSize: 12.5,
            color: 'var(--text-secondary, #64748b)',
            lineHeight: 1.45,
          }}
        >
          Verifying birthdate against existing records…
        </div>
      ) : hasExactMatch ? (
        <>
          {/* OR Divider */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              margin: '12px 0',
            }}
          >
            <div style={{ flex: 1, height: 1, background: 'var(--border-color, #e2e8f0)' }} />
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                color: '#94a3b8',
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
              }}
            >
              OR
            </span>
            <div style={{ flex: 1, height: 1, background: 'var(--border-color, #e2e8f0)' }} />
          </div>

          {/* Required Exact-Match Override Confirmation Card */}
          <label
            id="duplicate-confirmation-box"
            style={{
              padding: '12px 14px',
              borderRadius: 10,
              background: highlightConfirmation ? '#fef2f2' : 'var(--card-bg-solid, #ffffff)',
              border: highlightConfirmation
                ? '1.5px solid #ef4444'
                : '1px solid var(--border-color, #e2e8f0)',
              display: 'flex',
              alignItems: 'flex-start',
              gap: 12,
              cursor: 'pointer',
              transition: 'border-color 0.15s ease, background-color 0.15s ease',
            }}
          >
            <input
              type="checkbox"
              checked={confirmedDifferentPerson}
              onChange={(e) => onConfirmDifferentPersonChange(e.target.checked)}
              aria-describedby="duplicate-confirmation-desc"
              style={{
                width: 18,
                height: 18,
                marginTop: 2,
                accentColor: '#047857',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            />
            <div>
              <div
                style={{
                  fontSize: 13.5,
                  fontWeight: 600,
                  color: 'var(--text-h, #0f172a)',
                  lineHeight: 1.35,
                }}
              >
                This is a different patient. Register as new.
              </div>
              <div
                id="duplicate-confirmation-desc"
                style={{
                  fontSize: 12,
                  color: 'var(--text-secondary, #64748b)',
                  marginTop: 2,
                  lineHeight: 1.4,
                }}
              >
                {attestationText}
              </div>
            </div>
          </label>
        </>
      ) : (
        <div
          style={{
            marginTop: 12,
            padding: '10px 14px',
            borderRadius: 8,
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            fontSize: 12.5,
            color: '#475569',
            lineHeight: 1.45,
          }}
        >
          {primaryTier === 'high' ? (
            <>
              Existing record has no birthdate on file. Click <strong>Use existing record</strong> above if this is the same person, or continue below to register as a new patient.
            </>
          ) : (
            <>
              Different birthdate or details detected. Click <strong>Use existing record</strong> above if this is the same person, or continue below to register as a new patient.
            </>
          )}
        </div>
      )}
    </div>
  );
};
