import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Box, Paper, Tabs, Tab, Typography, CircularProgress } from '@mui/material';
import { clinicConfigApi } from '../../../api/clinicConfigApi';
import { useClinicModuleConfig } from '../../../hooks/useClinicModuleConfig';
import type { ClinicModuleConfig, ClinicalOptionItem } from '../../../types';
import { DEFAULT_CLINICAL_OPTIONS } from '../../../types';

interface ProviderDirectoryPanelProps {
  onNotify?: (type: 'success' | 'error', message: string) => void;
}

export default function ProviderDirectoryPanel({ onNotify }: ProviderDirectoryPanelProps) {
  const { invalidateConfig } = useClinicModuleConfig();
  const [config, setConfig] = useState<ClinicModuleConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [providerSubTab, setProviderSubTab] = useState<'healthcare_providers' | 'attending_providers'>(
    'healthcare_providers'
  );
  const [healthcareList, setHealthcareList] = useState<ClinicalOptionItem[]>([]);
  const [attendingList, setAttendingList] = useState<ClinicalOptionItem[]>([]);
  const [newHealthcareLabel, setNewHealthcareLabel] = useState('');
  const [newAttendingLabel, setNewAttendingLabel] = useState('');

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await clinicConfigApi.getModuleConfig();
      setConfig(data);
      setHealthcareList((data.clinical_options?.healthcare_providers ?? []).map((o) => ({ ...o })));
      setAttendingList((data.clinical_options?.attending_providers ?? []).map((o) => ({ ...o })));
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load provider directories.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const canEdit = config?.can_edit ?? true;
  const accountProviders = config?.healthcare_provider_accounts ?? [];

  const hasChanges = useMemo(() => {
    if (!config) return false;
    const baseHealthcare = config.clinical_options?.healthcare_providers ?? [];
    const baseAttending = config.clinical_options?.attending_providers ?? [];
    return (
      JSON.stringify(healthcareList) !== JSON.stringify(baseHealthcare) ||
      JSON.stringify(attendingList) !== JSON.stringify(baseAttending)
    );
  }, [config, healthcareList, attendingList]);

  const activeList = providerSubTab === 'healthcare_providers' ? healthcareList : attendingList;
  const setActiveList = providerSubTab === 'healthcare_providers' ? setHealthcareList : setAttendingList;
  const newInputValue = providerSubTab === 'healthcare_providers' ? newHealthcareLabel : newAttendingLabel;
  const setNewInputValue =
    providerSubTab === 'healthcare_providers' ? setNewHealthcareLabel : setNewAttendingLabel;

  const addProvider = () => {
    const rawLabel = newInputValue.trim();
    if (!rawLabel) return;

    let slug = rawLabel
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 56);
    if (!slug || !/^[a-z]/.test(slug) || slug.length < 2 || slug === 'unsure') {
      slug = `provider_${slug || 'custom'}`;
    }

    setActiveList((prev) => {
      const existingKeys = new Set(prev.map((o) => o.key));
      let candidate = slug;
      let counter = 2;
      while (existingKeys.has(candidate)) {
        candidate = `${slug.slice(0, 52)}_${counter++}`;
      }
      return [...prev, { key: candidate, label: rawLabel.slice(0, 120), enabled: true, is_custom: true }];
    });
    setNewInputValue('');
  };

  const updateProvider = (key: string, patch: { label?: string; enabled?: boolean }) => {
    setActiveList((prev) => prev.map((p) => (p.key === key ? { ...p, ...patch } : p)));
  };

  const removeProvider = (key: string) => {
    setActiveList((prev) => prev.filter((p) => p.key !== key));
  };

  const handleReset = () => {
    if (!config) return;
    setHealthcareList((config.clinical_options?.healthcare_providers ?? []).map((o) => ({ ...o })));
    setAttendingList((config.clinical_options?.attending_providers ?? []).map((o) => ({ ...o })));
  };

  const handleSave = async () => {
    if (!config || !canEdit || saving) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await clinicConfigApi.updateModuleConfig({
        revision: config.revision,
        triage_module_enabled: config.triage_module_enabled,
        registration_module_enabled: config.registration_module_enabled,
        treatment_module_enabled: config.treatment_module_enabled,
        patient_registration_enabled: config.patient_registration_enabled,
        address_section_enabled: config.address_section_enabled,
        socioeconomic_section_enabled: config.socioeconomic_section_enabled,
        gov_programs_section_enabled: config.gov_programs_section_enabled,
        bite_intake_section_enabled: config.bite_intake_section_enabled,
        triage_section_enabled: config.triage_section_enabled,
        treatment_section_enabled: config.treatment_section_enabled,
        field_rules: config.field_rules,
        clinical_options: {
          exposure_modes: config.clinical_options?.exposure_modes ?? DEFAULT_CLINICAL_OPTIONS.exposure_modes,
          body_part_groups: config.clinical_options?.body_part_groups ?? DEFAULT_CLINICAL_OPTIONS.body_part_groups,
          healthcare_providers: healthcareList,
          attending_providers: attendingList,
        },
      });
      setConfig(updated);
      setHealthcareList((updated.clinical_options?.healthcare_providers ?? []).map((o) => ({ ...o })));
      setAttendingList((updated.clinical_options?.attending_providers ?? []).map((o) => ({ ...o })));
      invalidateConfig();
      onNotify?.('success', 'Provider directory saved successfully.');
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Failed to save provider directory.';
      setError(message);
      onNotify?.('error', message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Paper
        elevation={0}
        sx={{
          border: '1px solid var(--border-glow, #e2e8f0)',
          borderRadius: '12px',
          p: 4,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 1.5,
          bgcolor: 'var(--card-bg-solid, #ffffff)',
        }}
      >
        <CircularProgress size={20} sx={{ color: '#10b981' }} />
        <Typography sx={{ fontSize: '13px', color: '#64748b' }}>Loading provider directories...</Typography>
      </Paper>
    );
  }

  return (
    <Paper
      data-testid="staff-assignments-providers-panel"
      elevation={0}
      sx={{
        border: '1px solid var(--border-glow, #e2e8f0)',
        borderRadius: '12px',
        p: 3,
        bgcolor: 'var(--card-bg-solid, #ffffff)',
      }}
    >
      <div style={{ marginBottom: '1rem' }}>
        <Typography
          sx={{
            fontSize: '13px',
            fontWeight: 600,
            color: '#277a4b',
            mb: 0.5,
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
          }}
        >
          PROVIDER DIRECTORIES
        </Typography>
        <Box sx={{ height: '2px', width: '40px', bgcolor: '#10b981' }} />
      </div>

      {error && (
        <div
          role="alert"
          style={{
            marginBottom: '1rem',
            padding: '0.65rem 0.9rem',
            borderRadius: '8px',
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#991b1b',
            fontSize: '12.5px',
          }}
        >
          {error}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {/* Sub-tabs separating Health Care Providers vs Attending Providers */}
        <Box sx={{ borderBottom: '1px solid #e2e8f0' }}>
          <Tabs
            value={providerSubTab}
            onChange={(_e, val) => setProviderSubTab(val)}
            sx={{
              minHeight: 38,
              '& .MuiTabs-indicator': { backgroundColor: '#10b981', height: 2.5 },
              '& .MuiTab-root': {
                textTransform: 'none',
                fontWeight: 600,
                fontSize: '13px',
                color: '#64748b',
                minHeight: 38,
                px: 2,
                '&.Mui-selected': { color: '#059669', fontWeight: 700 },
              },
            }}
          >
            <Tab
              value="healthcare_providers"
              label={`Health Care Providers (${accountProviders.length + healthcareList.filter((p) => p.enabled).length})`}
            />
            <Tab
              value="attending_providers"
              label={`Attending Providers (${accountProviders.length + attendingList.filter((p) => p.enabled).length})`}
            />
          </Tabs>
        </Box>

        {/* Add new provider input (top) */}
        {canEdit && (
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <input
              type="text"
              value={newInputValue}
              maxLength={120}
              placeholder={
                providerSubTab === 'healthcare_providers'
                  ? 'Add health care provider (e.g. Dr. Maria Santos, MD)...'
                  : 'Add attending provider (e.g. Dr. Juan Dela Cruz, MD)...'
              }
              onChange={(e) => setNewInputValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addProvider();
                }
              }}
              style={{
                flex: 1,
                minWidth: 0,
                padding: '8px 12px',
                fontSize: '0.82rem',
                borderRadius: '8px',
                border: '1px dashed #94a3b8',
                background: '#f8fafc',
                color: '#0f172a',
                outline: 'none',
              }}
            />
            <button
              type="button"
              disabled={!newInputValue.trim()}
              onClick={addProvider}
              style={{
                padding: '8px 14px',
                fontSize: '0.78rem',
                fontWeight: 600,
                borderRadius: '8px',
                border: '1px solid #10b981',
                background: newInputValue.trim() ? '#10b981' : '#e2e8f0',
                color: newInputValue.trim() ? '#ffffff' : '#64748b',
                cursor: newInputValue.trim() ? 'pointer' : 'not-allowed',
                flexShrink: 0,
              }}
            >
              + Add Provider
            </button>
          </div>
        )}

        {/* Unified clean list of provider names */}
        <div
          style={{
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            overflow: 'hidden',
            background: '#ffffff',
          }}
        >
          {/* Active Doctor & Nurse Accounts rows */}
          {accountProviders.map((acc, idx) => {
            const isLast = idx === accountProviders.length - 1 && activeList.length === 0;
            return (
              <div
                key={`account-${acc.id}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  padding: '0.65rem 0.9rem',
                  borderBottom: isLast ? 'none' : '1px solid #f1f5f9',
                  background: '#ffffff',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
                  <span
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: '999px',
                      background: acc.role === 'doctor' ? '#eef2ff' : '#ecfdf5',
                      color: acc.role === 'doctor' ? '#4338ca' : '#047857',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    {acc.name.charAt(0).toUpperCase()}
                  </span>
                  <span
                    style={{
                      fontSize: '0.84rem',
                      fontWeight: 600,
                      color: '#0f172a',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {acc.name}
                  </span>
                </div>
                {acc.role && (
                  <span
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 600,
                      padding: '2px 9px',
                      borderRadius: '999px',
                      background: acc.role === 'doctor' ? '#eef2ff' : '#ecfdf5',
                      color: acc.role === 'doctor' ? '#4338ca' : '#047857',
                      textTransform: 'capitalize',
                      flexShrink: 0,
                    }}
                  >
                    {acc.role}
                  </span>
                )}
              </div>
            );
          })}

          {/* Admin-added custom provider rows */}
          {activeList.map((opt, idx) => {
            const isLast = idx === activeList.length - 1;
            return (
              <div
                key={opt.key}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.65rem',
                  padding: '0.55rem 0.9rem',
                  borderBottom: isLast ? 'none' : '1px solid #f1f5f9',
                  background: opt.enabled ? '#ffffff' : '#f8fafc',
                  opacity: opt.enabled ? 1 : 0.65,
                }}
              >
                <input
                  type="checkbox"
                  checked={opt.enabled}
                  disabled={!canEdit}
                  title="Toggle provider visibility"
                  onChange={(e) => updateProvider(opt.key, { enabled: e.target.checked })}
                  style={{ width: 16, height: 16, accentColor: '#10b981', cursor: canEdit ? 'pointer' : 'not-allowed', flexShrink: 0 }}
                />
                <input
                  type="text"
                  value={opt.label}
                  disabled={!canEdit}
                  maxLength={120}
                  onChange={(e) => updateProvider(opt.key, { label: e.target.value })}
                  aria-label={`Provider name for ${opt.key}`}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    padding: '5px 8px',
                    fontSize: '0.84rem',
                    fontWeight: 500,
                    borderRadius: '6px',
                    border: '1px solid transparent',
                    background: 'transparent',
                    color: '#0f172a',
                    outline: 'none',
                  }}
                  onFocus={(e) => {
                    if (canEdit) {
                      e.currentTarget.style.borderColor = '#cbd5e1';
                      e.currentTarget.style.background = '#ffffff';
                    }
                  }}
                  onBlur={(e) => {
                    e.currentTarget.style.borderColor = 'transparent';
                    e.currentTarget.style.background = 'transparent';
                  }}
                />
                <span
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 600,
                    padding: '2px 9px',
                    borderRadius: '999px',
                    background: '#f1f5f9',
                    color: '#475569',
                    flexShrink: 0,
                  }}
                >
                  Added
                </span>
                {canEdit && (
                  <button
                    type="button"
                    title={`Remove "${opt.label}"`}
                    onClick={() => removeProvider(opt.key)}
                    style={{
                      border: '1px solid #fecaca',
                      background: '#fef2f2',
                      color: '#dc2626',
                      borderRadius: '6px',
                      padding: '3px 8px',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    ×
                  </button>
                )}
              </div>
            );
          })}

          {accountProviders.length === 0 && activeList.length === 0 && (
            <div style={{ padding: '1rem', textAlign: 'center', fontSize: '0.82rem', color: '#94a3b8' }}>
              No providers yet.
            </div>
          )}
        </div>

        {/* Save / Discard actions (bottom) */}
        {canEdit && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '0.5rem', paddingTop: '0.25rem' }}>
            {hasChanges && (
              <button
                type="button"
                disabled={saving}
                onClick={handleReset}
                style={{
                  padding: '8px 14px',
                  fontSize: '12.5px',
                  fontWeight: 600,
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#475569',
                  cursor: saving ? 'not-allowed' : 'pointer',
                }}
              >
                Discard
              </button>
            )}
            <button
              type="button"
              disabled={!hasChanges || saving}
              onClick={handleSave}
              style={{
                padding: '8px 16px',
                fontSize: '12.5px',
                fontWeight: 600,
                borderRadius: '8px',
                border: '1px solid transparent',
                background: hasChanges && !saving ? '#10b981' : '#e2e8f0',
                color: hasChanges && !saving ? '#ffffff' : '#64748b',
                cursor: hasChanges && !saving ? 'pointer' : 'not-allowed',
              }}
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        )}
      </div>
    </Paper>
  );
}
