import { useEffect, useMemo, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Collapse,
  Paper,
  Stack,
  Typography,
  useTheme,
} from '@mui/material';
import {
  ExpandMore as ExpandMoreIcon,
  FolderOutlined as FolderIcon,
  FolderOpenOutlined as FolderOpenIcon,
  DescriptionOutlined as FileDocIcon,
  VaccinesOutlined as SyringeIcon,
  EventNoteOutlined as ScheduleIcon,
  CheckCircleOutlined as CompletedIcon,
  BlockOutlined as ClosedIcon,
  LocalHospitalOutlined as ReferralIcon,
  UnfoldMore as ExpandAllIcon,
  UnfoldLess as CollapseAllIcon,
} from '@mui/icons-material';
import { HugeiconsIcon } from '@hugeicons/react';
import { Clock01Icon, PrinterIcon } from '@hugeicons/core-free-icons';
import api from '../../../shared/services/api';
import DohTransferSlipModal from '../../vaccinations/components/DohTransferSlipModal';

export type EpisodeSummary = {
  bite_id: number;
  transferred_to_facility?: string;
  transfer_reason?: string;
  transferred_at?: string;
  case_number?: string;
  exposure_category?: string;
  severity?: string;
  exposure_type?: string;
  diagnosis?: string;
  episode_number?: number;
  episode_type?: string;
  bite_date?: string;
  status?: string;
  treatment_plan?: {
    plan_type?: string;
    status?: string;
    ordered_dose_days?: number[];
    doctor_decision_notes?: string;
  } | null;
  treatmentPlan?: {
    plan_type?: string;
    status?: string;
    ordered_dose_days?: number[];
    doctor_decision_notes?: string;
  } | null;
  treatment_records?: any[];
  treatmentRecords?: any[];
  appointments?: any[];
};

export interface HistoricalOpenMeta {
  treatmentId?: number | null;
  consultationLabel?: string | null;
  consultationDate?: string | null;
}

interface EpisodeHistoryFolderTreeProps {
  patientId?: number;
  currentBiteId?: number | null;
  initialEpisodes?: EpisodeSummary[];
  onOpenEpisode: (episode: EpisodeSummary, form: 'form2' | 'form3', meta?: HistoricalOpenMeta) => void;
  onPrintCard?: (episode: EpisodeSummary) => void;
  title?: string;
  subtitle?: string;
}

type DoseItem = {
  key: string;
  doseNumber: number;
  dayLabel: string;
  status: 'completed' | 'scheduled' | 'missed' | 'pending' | 'voided';
  date: string | null;
  timestamp: number;
  vaccineBrand?: string | null;
  batchNo?: string | null;
  injectionSite?: string | null;
  nurseName?: string | null;
  isAppointmentOnly?: boolean;
};

type ConsultationGroup = {
  record: any;
  index: number;
  label: string;
  dateStr: string | null;
  timestamp: number;
  provider: string;
  decision: string | null;
  justification: string | null;
  rxSummary: string[];
  isSuperseded: boolean;
  isActiveOrder: boolean;
  isNoInjection: boolean;
  isTransferred: boolean;
  doses: DoseItem[];
};

function parseProphylaxisOrders(raw: any): Record<string, any> {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

function formatShortDate(raw?: string | null): string {
  if (!raw) return 'Date not recorded';
  const datePart = String(raw).split('T')[0].split(' ')[0];
  const parsed = new Date(`${datePart}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return datePart;
  return parsed.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
}

function toTimestamp(raw?: string | null): number {
  if (!raw) return 0;
  const s = String(raw);
  const normalized = s.includes('T') || s.includes(' ') ? s.replace(' ', 'T') : `${s}T00:00:00`;
  const ms = Date.parse(normalized);
  return Number.isNaN(ms) ? 0 : ms;
}

function formatPlanLabel(planType?: string | null): string | null {
  if (!planType) return null;
  const map: Record<string, string> = {
    full_pep: 'Full PEP',
    single_booster: '1-Dose Booster',
    two_dose_booster: '2-Dose Booster',
    continue_existing_schedule: 'Continue Schedule',
    no_vaccine: 'No Vaccine',
  };
  return map[planType] || planType.replaceAll('_', ' ');
}

function resolveCategoryBadge(episode: EpisodeSummary): string | null {
  const cat = episode.exposure_category;
  if (cat && ['I', 'II', 'III'].includes(cat)) return `Cat ${cat}`;
  if (episode.severity === 'minor') return 'Cat I';
  if (episode.severity === 'moderate') return 'Cat II';
  if (episode.severity === 'severe') return 'Cat III';
  return null;
}

function episodeTypeLabel(episode: EpisodeSummary): string {
  if (episode.episode_type === 're_exposure') return 'Re-exposure';
  if (episode.episode_type === 'pending_assessment') return 'Awaiting assessment';
  return 'Primary exposure';
}

function formatDoseDayLabel(doseNumber: number): string {
  return `Day ${doseNumber}`;
}

function buildRxSummary(record: any, orders: Record<string, any>): string[] {
  const parts: string[] = [];
  const vaccine = record.prescribed_vaccine_type;
  if (vaccine && String(vaccine).trim() && !/no pep/i.test(String(vaccine))) {
    parts.push(String(vaccine).trim());
  }
  const rig = orders.rig;
  if (rig && rig !== 'none') {
    parts.push(String(rig).toUpperCase());
  }
  const tt = orders.tetanus_vaccine;
  if (tt && tt !== 'none') {
    parts.push(String(tt).toUpperCase());
  }
  const passive = orders.tetanus_passive;
  if (passive && passive !== 'none') {
    parts.push(String(passive).toUpperCase());
  }
  return parts;
}

function normalizeEpisodeTree(episode: EpisodeSummary): {
  consultations: ConsultationGroup[];
  orphanDoses: DoseItem[];
  completedDoseCount: number;
  expectedDoseCount: number;
} {
  const allRecords = episode.treatment_records || episode.treatmentRecords || [];
  const appointments = episode.appointments || [];
  const plan = episode.treatment_plan || episode.treatmentPlan;
  const isEpisodeTransferred = episode.status === 'transferred_out' || Boolean(episode.transferred_to_facility);

  // 1. Separate completed/meaningful consultations (dose_number == null)
  const rawConsultations = allRecords
    .filter((r: any) => {
      if (r.dose_number !== null && r.dose_number !== undefined) return false;
      if (r.status === 'voided' || r.voided_at) return false;
      // Ignore empty registration-prefilled shells with no doctor clinical entries yet
      const isEmptyRegShell =
        r.status === 'scheduled' &&
        !r.chief_complaints &&
        !r.diagnosis &&
        !r.prescribed_vaccine_type &&
        !r.actions_taken;
      return !isEmptyRegShell;
    })
    .sort((a: any, b: any) => {
      const diff = toTimestamp(a.consultation_date || a.created_at) - toTimestamp(b.consultation_date || b.created_at);
      if (diff !== 0) return diff;
      return Number(a.treatment_id || 0) - Number(b.treatment_id || 0);
    });

  // 2. Collect vaccination records (dose_number != null) and merge upcoming appointments
  const doseByNumber = new Map<number, DoseItem>();
  const allDoses: DoseItem[] = [];

  const rawDoseRecords = allRecords
    .filter((r: any) => r.dose_number !== null && r.dose_number !== undefined && r.status !== 'voided' && !r.voided_at)
    .sort((a: any, b: any) => Number(a.dose_number) - Number(b.dose_number));

  rawDoseRecords.forEach((r: any) => {
    const doseNum = Number(r.dose_number);
    const statusRaw = String(r.status || 'scheduled').toLowerCase();
    const status: DoseItem['status'] =
      statusRaw === 'completed'
        ? 'completed'
        : statusRaw === 'missed'
          ? 'missed'
          : statusRaw === 'scheduled'
            ? 'scheduled'
            : 'pending';
    const dateVal = status === 'completed'
      ? (r.administered_at || r.treatment_date || r.scheduled_date || r.created_at)
      : (r.scheduled_date || r.treatment_date || null);
    const nurseName =
      r.administered_by?.name ||
      r.administeredBy?.name ||
      (status === 'completed' ? r.provider_name : null) ||
      null;

    const item: DoseItem = {
      key: `tr-${r.treatment_id || doseNum}`,
      doseNumber: doseNum,
      dayLabel: formatDoseDayLabel(doseNum),
      status,
      date: dateVal,
      timestamp: toTimestamp(dateVal || r.created_at),
      vaccineBrand: r.vaccine_brand || r.vaccine_type || r.prescribed_vaccine_type || null,
      batchNo: r.batch_no || r.vaccine_batch_number || null,
      injectionSite: r.injection_site || null,
      nurseName,
    };
    doseByNumber.set(doseNum, item);
    allDoses.push(item);
  });

  appointments
    .filter((a: any) => a.dose_number !== null && a.dose_number !== undefined && a.status !== 'cancelled')
    .forEach((a: any) => {
      const doseNum = Number(a.dose_number);
      if (doseByNumber.has(doseNum)) return;
      const statusRaw = String(a.status || 'scheduled').toLowerCase();
      const status: DoseItem['status'] =
        statusRaw === 'completed' ? 'completed' : statusRaw === 'missed' ? 'missed' : 'scheduled';
      const item: DoseItem = {
        key: `appt-${a.appointment_id || doseNum}`,
        doseNumber: doseNum,
        dayLabel: formatDoseDayLabel(doseNum),
        status,
        date: a.appointment_date || null,
        timestamp: toTimestamp(a.appointment_date),
        isAppointmentOnly: true,
      };
      doseByNumber.set(doseNum, item);
      allDoses.push(item);
    });

  allDoses.sort((a, b) => a.doseNumber - b.doseNumber);

  // 3. Build consultation groups & pair doses chronologically
  const consultations: ConsultationGroup[] = rawConsultations.map((rec: any, idx: number) => {
    const orders = parseProphylaxisOrders(rec.prophylaxis_orders);
    const decision = orders.reassessment_decision || null;
    const justification = orders.reassessment_notes || null;
    const isTransferred =
      rec.outcome === 'Transferred/Referred' ||
      (isEpisodeTransferred && idx === rawConsultations.length - 1);
    const isNoInjection =
      !isTransferred &&
      (rec.outcome === 'completed_without_injection' ||
        decision === 'discontinue' ||
        decision === 'no_injection_required' ||
        orders.consultation_treatment_plan === 'no_vaccine');
    const dateStr = rec.consultation_date || rec.treatment_date || rec.created_at || null;
    const isLatest = idx === rawConsultations.length - 1;

    return {
      record: rec,
      index: idx,
      label: idx === 0 ? 'Consultation #1 · Initial Assessment' : `Consultation #${idx + 1} · Reassessment`,
      dateStr,
      timestamp: toTimestamp(rec.created_at || dateStr),
      provider: rec.provider_name || rec.attending_provider || 'Attending Doctor',
      decision,
      justification,
      rxSummary: buildRxSummary(rec, orders),
      isSuperseded: false,
      isActiveOrder: isLatest && !isNoInjection && !isTransferred,
      isNoInjection,
      isTransferred,
      doses: [],
    };
  });

  const orphanDoses: DoseItem[] = [];

  if (consultations.length === 0) {
    orphanDoses.push(...allDoses);
  } else {
    const latestIdx = consultations.length - 1;
    allDoses.forEach((dose) => {
      if (dose.status !== 'completed') {
        // Pending / scheduled / missed doses attach to the latest governing consultation
        consultations[latestIdx].doses.push(dose);
        return;
      }
      // Completed dose: match latest consultation at or before administration time
      let targetIdx = 0;
      for (let i = 0; i < consultations.length; i += 1) {
        if (consultations[i].timestamp <= dose.timestamp || dose.timestamp === 0) {
          targetIdx = i;
        }
      }
      consultations[targetIdx].doses.push(dose);
    });

    // Flag earlier consultations that had no completed doses administered before a newer consultation replaced them
    for (let i = 0; i < consultations.length - 1; i += 1) {
      const hasCompletedDose = consultations[i].doses.some((d) => d.status === 'completed');
      if (!hasCompletedDose && !consultations[i].isNoInjection && !consultations[i].isTransferred) {
        consultations[i].isSuperseded = true;
      }
    }
  }

  const completedDoseCount = allDoses.filter((d) => d.status === 'completed').length;
  const orderedDays = Array.isArray(plan?.ordered_dose_days) ? plan.ordered_dose_days : [];
  const expectedDoseCount =
    orderedDays.length > 0 ? orderedDays.length : Math.max(allDoses.length, completedDoseCount);

  return {
    consultations,
    orphanDoses,
    completedDoseCount,
    expectedDoseCount,
  };
}

function decisionChipProps(decision: string | null): { label: string; bg: string; fg: string } | null {
  switch (decision) {
    case 'continue':
      return { label: 'Continued', bg: '#ecfdf5', fg: '#047857' };
    case 'modify':
      return { label: 'Modified', bg: '#fef3c7', fg: '#b45309' };
    case 'discontinue':
    case 'no_injection_required':
      return { label: 'Discontinued', bg: '#f1f5f9', fg: '#475569' };
    default:
      return null;
  }
}

export default function EpisodeHistoryFolderTree({
  patientId,
  currentBiteId,
  initialEpisodes,
  onOpenEpisode,
  onPrintCard,
  title = 'Episode History',
  subtitle = 'Organized by episode folder → doctor consultations (Form 2) → linked treatment history (Form 3). Historical files are read-only.',
}: EpisodeHistoryFolderTreeProps) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  const [loading, setLoading] = useState(false);
  const [episodes, setEpisodes] = useState<EpisodeSummary[]>(initialEpisodes ?? []);
  const [expandedEpisodes, setExpandedEpisodes] = useState<Record<number, boolean>>({});
  const [collapsedConsultations, setCollapsedConsultations] = useState<Record<string, boolean>>({});
  const [reprintEpisode, setReprintEpisode] = useState<EpisodeSummary | null>(null);

  useEffect(() => {
    const applyEpisodes = (list: EpisodeSummary[]) => {
      setEpisodes(list);
      // Auto-expand current episode (or first episode if none matches)
      const initialExpanded: Record<number, boolean> = {};
      let matched = false;
      list.forEach((ep) => {
        const isCur = currentBiteId != null && Number(ep.bite_id) === Number(currentBiteId);
        initialExpanded[ep.bite_id] = isCur;
        if (isCur) matched = true;
      });
      if (!matched && list.length > 0) {
        initialExpanded[list[0].bite_id] = true;
      }
      setExpandedEpisodes(initialExpanded);
    };

    if (initialEpisodes !== undefined) {
      applyEpisodes(initialEpisodes);
      setLoading(false);
      return;
    }

    if (!patientId) return;
    setLoading(true);
    api
      .get(`/cases/patient/${patientId}/episodes`)
      .then((response) => {
        applyEpisodes(response.data?.episodes || []);
      })
      .catch((err) => console.error('Failed to load episode history:', err))
      .finally(() => setLoading(false));
  }, [patientId, currentBiteId, initialEpisodes]);

  const allExpanded = useMemo(
    () => episodes.length > 0 && episodes.every((ep) => Boolean(expandedEpisodes[ep.bite_id])),
    [episodes, expandedEpisodes],
  );

  const handleToggleAll = () => {
    const nextState: Record<number, boolean> = {};
    episodes.forEach((ep) => {
      nextState[ep.bite_id] = !allExpanded;
    });
    setExpandedEpisodes(nextState);
  };

  const toggleEpisode = (biteId: number) => {
    setExpandedEpisodes((prev) => ({ ...prev, [biteId]: !prev[biteId] }));
  };

  const toggleConsultation = (key: string) => {
    setCollapsedConsultations((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  if (loading) {
    return (
      <Box sx={{ textAlign: 'center', py: 6 }}>
        <CircularProgress size={28} />
        <Typography sx={{ mt: 1, fontSize: 13, color: 'text.secondary' }}>
          Loading episode history…
        </Typography>
      </Box>
    );
  }

  if (!episodes.length) {
    return (
      <Box sx={{ textAlign: 'center', py: 6, color: 'text.secondary' }}>
        <HugeiconsIcon icon={Clock01Icon} size={36} strokeWidth={1.5} />
        <Typography sx={{ mt: 1, fontSize: 13, fontWeight: 500 }}>
          No previous episodes are on file.
        </Typography>
      </Box>
    );
  }

  const treeLineColor = isDark ? 'rgba(148, 163, 184, 0.25)' : '#cbd5e1';
  const subtleBg = isDark ? 'rgba(255, 255, 255, 0.03)' : '#f8fafc';
  const cardBg = isDark ? '#09160f' : '#ffffff';
  const borderDefault = isDark ? 'rgba(148, 163, 184, 0.2)' : '#e2e8f0';

  const renderDoseRow = (episode: EpisodeSummary, dose: DoseItem, isLast: boolean) => {
    const statusChip =
      dose.status === 'completed'
        ? { label: 'Completed', bg: '#dcfce7', fg: '#15803d' }
        : dose.status === 'missed'
          ? { label: 'Missed', bg: '#fee2e2', fg: '#b91c1c' }
          : { label: 'Scheduled', bg: '#eff6ff', fg: '#1d4ed8' };

    const details = [
      dose.date ? formatShortDate(dose.date) : null,
      dose.vaccineBrand || null,
      dose.batchNo ? `Batch ${dose.batchNo}` : null,
      dose.injectionSite || null,
      dose.nurseName ? `by ${dose.nurseName}` : null,
    ].filter(Boolean);

    return (
      <Box
        key={dose.key}
        sx={{
          position: 'relative',
          pl: 2.25,
          py: 0.65,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
          flexWrap: 'wrap',
          '&::before': {
            content: '""',
            position: 'absolute',
            left: 0,
            top: 0,
            bottom: isLast ? '50%' : 0,
            width: '1.5px',
            bgcolor: treeLineColor,
          },
          '&::after': {
            content: '""',
            position: 'absolute',
            left: 0,
            top: '50%',
            width: '12px',
            height: '1.5px',
            bgcolor: treeLineColor,
          },
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.9, flexWrap: 'wrap', minWidth: 0 }}>
          {dose.status === 'completed' ? (
            <CompletedIcon sx={{ fontSize: 15, color: '#10b981', flexShrink: 0 }} />
          ) : (
            <ScheduleIcon sx={{ fontSize: 15, color: dose.status === 'missed' ? '#ef4444' : '#3b82f6', flexShrink: 0 }} />
          )}
          <Typography sx={{ fontSize: 12, fontWeight: 700, color: 'text.primary' }}>
            {dose.dayLabel}
          </Typography>
          <Chip
            label={statusChip.label}
            size="small"
            sx={{
              height: 18,
              fontSize: 10,
              fontWeight: 700,
              bgcolor: statusChip.bg,
              color: statusChip.fg,
              '& .MuiChip-label': { px: 0.85 },
            }}
          />
          {details.length > 0 && (
            <Typography sx={{ fontSize: 11.5, color: 'text.secondary' }}>
              {details.join(' · ')}
            </Typography>
          )}
        </Box>
        {dose.status === 'completed' && (
          <Button
            size="small"
            variant="text"
            onClick={() => onOpenEpisode(episode, 'form3')}
            sx={{
              minHeight: 24,
              py: 0.2,
              px: 1,
              fontSize: 11,
              fontWeight: 600,
              color: isDark ? '#6ee7b7' : '#047857',
              textTransform: 'none',
            }}
          >
            View Form 3
          </Button>
        )}
      </Box>
    );
  };

  return (
    <Box>
      {/* Top Header */}
      <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 2, mb: 2, flexWrap: 'wrap' }}>
        <Box>
          <Typography sx={{ fontSize: 15, fontWeight: 700, color: 'text.primary' }}>
            {title}
          </Typography>
          <Typography sx={{ mt: 0.25, fontSize: 12, color: 'text.secondary' }}>
            {subtitle}
          </Typography>
        </Box>
        {episodes.length > 1 && (
          <Button
            size="small"
            variant="outlined"
            startIcon={allExpanded ? <CollapseAllIcon sx={{ fontSize: 16 }} /> : <ExpandAllIcon sx={{ fontSize: 16 }} />}
            onClick={handleToggleAll}
            sx={{ minHeight: 30, py: 0.4, px: 1.25, fontSize: 11.5, fontWeight: 600, textTransform: 'none' }}
          >
            {allExpanded ? 'Collapse all' : 'Expand all'}
          </Button>
        )}
      </Box>

      {/* Episode Folders */}
      <Stack spacing={1.5}>
        {episodes.map((episode) => {
          const isCurrent = currentBiteId != null && Number(episode.bite_id) === Number(currentBiteId);
          const isOpen = Boolean(expandedEpisodes[episode.bite_id]);
          const plan = episode.treatment_plan || episode.treatmentPlan;
          const planLabel = formatPlanLabel(plan?.plan_type);
          const catBadge = resolveCategoryBadge(episode);
          const isTransferred = episode.status === 'transferred_out' || Boolean(episode.transferred_to_facility);

          const { consultations, orphanDoses, completedDoseCount, expectedDoseCount } = normalizeEpisodeTree(episode);
          const doseSummary =
            expectedDoseCount > 0
              ? `${completedDoseCount}/${expectedDoseCount} dose${expectedDoseCount === 1 ? '' : 's'}`
              : `${completedDoseCount} completed dose${completedDoseCount === 1 ? '' : 's'}`;

          return (
            <Paper
              key={episode.bite_id}
              elevation={0}
              sx={{
                border: isCurrent ? '1.5px solid #6ee7b7' : `1px solid ${borderDefault}`,
                borderRadius: 2.5,
                bgcolor: cardBg,
                overflow: 'hidden',
              }}
            >
              {/* Level 1: Episode Folder Header */}
              <Box
                onClick={() => toggleEpisode(episode.bite_id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    toggleEpisode(episode.bite_id);
                  }
                }}
                sx={{
                  px: 2,
                  py: 1.5,
                  bgcolor: isCurrent ? (isDark ? 'rgba(16, 185, 129, 0.1)' : '#f0fdf4') : subtleBg,
                  borderBottom: isOpen ? `1px solid ${isCurrent ? (isDark ? 'rgba(110, 231, 183, 0.25)' : '#d1fae5') : borderDefault}` : 'none',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 1.5,
                  flexWrap: 'wrap',
                  cursor: 'pointer',
                  userSelect: 'none',
                  '&:hover': {
                    bgcolor: isCurrent
                      ? isDark
                        ? 'rgba(16, 185, 129, 0.14)'
                        : '#e6faee'
                      : isDark
                        ? 'rgba(255, 255, 255, 0.05)'
                        : '#f1f5f9',
                  },
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.15, minWidth: 0, flex: 1 }}>
                  <ExpandMoreIcon
                    sx={{
                      fontSize: 20,
                      color: isCurrent ? '#059669' : 'text.secondary',
                      transform: isOpen ? 'rotate(0deg)' : 'rotate(-90deg)',
                      transition: 'transform 160ms ease',
                      flexShrink: 0,
                    }}
                  />
                  {isOpen ? (
                    <FolderOpenIcon sx={{ fontSize: 20, color: isCurrent ? '#10b981' : '#64748b', flexShrink: 0 }} />
                  ) : (
                    <FolderIcon sx={{ fontSize: 20, color: isCurrent ? '#10b981' : '#64748b', flexShrink: 0 }} />
                  )}
                  <Box sx={{ minWidth: 0 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                      <Typography sx={{ fontWeight: 700, fontSize: 13.5, color: 'text.primary' }}>
                        Episode #{episode.episode_number || '—'}
                      </Typography>
                      <Chip
                        label={isCurrent ? 'Current episode' : (episode.status || 'recorded').replaceAll('_', ' ')}
                        size="small"
                        color={isCurrent ? 'success' : 'default'}
                        sx={{ height: 20, fontSize: 10.5, fontWeight: 700, textTransform: 'capitalize' }}
                      />
                      {catBadge && (
                        <Chip
                          label={catBadge}
                          size="small"
                          sx={{
                            height: 20,
                            fontSize: 10.5,
                            fontWeight: 700,
                            bgcolor: catBadge === 'Cat III' ? '#fee2e2' : catBadge === 'Cat II' ? '#fef3c7' : '#e0f2fe',
                            color: catBadge === 'Cat III' ? '#b91c1c' : catBadge === 'Cat II' ? '#b45309' : '#0369a1',
                          }}
                        />
                      )}
                      {planLabel && (
                        <Chip
                          label={planLabel}
                          size="small"
                          sx={{
                            height: 20,
                            fontSize: 10.5,
                            fontWeight: 600,
                            bgcolor: isDark ? 'rgba(148, 163, 184, 0.16)' : '#e2e8f0',
                            color: isDark ? '#e2e8f0' : '#334155',
                          }}
                        />
                      )}
                      {isTransferred && (
                        <Chip
                          label={`Transferred: ${episode.transferred_to_facility || 'External Facility'}`}
                          size="small"
                          sx={{ height: 20, fontSize: 10.5, fontWeight: 700, bgcolor: '#dbeafe', color: '#1e40af' }}
                        />
                      )}
                    </Box>
                    <Typography sx={{ mt: 0.35, fontSize: 11.5, color: 'text.secondary' }}>
                      {episodeTypeLabel(episode)} · Bite date: {formatShortDate(episode.bite_date)} · {consultations.length} consultation{consultations.length === 1 ? '' : 's'} · {doseSummary}
                    </Typography>
                  </Box>
                </Box>

                {/* Folder-level quick actions */}
                <Box
                  sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexShrink: 0, flexWrap: 'wrap' }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {onPrintCard && (
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<HugeiconsIcon icon={PrinterIcon} size={13} />}
                      onClick={() => onPrintCard(episode)}
                      sx={{ minHeight: 28, py: 0.35, px: 1.1, fontSize: 11.5, fontWeight: 700, textTransform: 'none' }}
                    >
                      Print Card
                    </Button>
                  )}
                  {isTransferred && (
                    <Button
                      size="small"
                      variant="outlined"
                      color="success"
                      startIcon={<HugeiconsIcon icon={PrinterIcon} size={13} />}
                      onClick={() => setReprintEpisode(episode)}
                      sx={{ minHeight: 28, py: 0.35, px: 1.1, fontSize: 11.5, fontWeight: 700, textTransform: 'none' }}
                    >
                      Reprint Slip
                    </Button>
                  )}
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={() => onOpenEpisode(episode, 'form3')}
                    sx={{ minHeight: 28, py: 0.35, px: 1.1, fontSize: 11.5, fontWeight: 700, textTransform: 'none' }}
                  >
                    View Form 3
                  </Button>
                </Box>
              </Box>

              {/* Level 2 & 3: Tree Body */}
              <Collapse in={isOpen} timeout={180} unmountOnExit>
                <Box sx={{ px: 2, py: 1.5, pl: 3 }}>
                  {consultations.length === 0 ? (
                    <Box
                      sx={{
                        p: 1.5,
                        borderRadius: 2,
                        border: `1px dashed ${borderDefault}`,
                        bgcolor: subtleBg,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 1.5,
                        flexWrap: 'wrap',
                      }}
                    >
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <FileDocIcon sx={{ fontSize: 17, color: 'text.secondary' }} />
                        <Box>
                          <Typography sx={{ fontSize: 12.5, fontWeight: 600, color: 'text.primary' }}>
                            Awaiting Doctor Consultation (Form 2)
                          </Typography>
                          <Typography sx={{ fontSize: 11.5, color: 'text.secondary' }}>
                            No completed Form 2 consultation recorded for this episode yet.
                          </Typography>
                        </Box>
                      </Box>
                      <Button
                        size="small"
                        variant="outlined"
                        onClick={() => onOpenEpisode(episode, 'form2')}
                        sx={{ minHeight: 28, py: 0.3, px: 1.1, fontSize: 11.5, fontWeight: 700, textTransform: 'none' }}
                      >
                        View Form 2
                      </Button>
                    </Box>
                  ) : (
                    <Stack spacing={1.25}>
                      {consultations.map((consult, idx) => {
                        const cKey = `${episode.bite_id}-${consult.record.treatment_id || idx}`;
                        const isConsultCollapsed = Boolean(collapsedConsultations[cKey]);
                        const isLastConsult = idx === consultations.length - 1;
                        const decisionChip = decisionChipProps(consult.decision);

                        return (
                          <Box
                            key={cKey}
                            sx={{
                              position: 'relative',
                              pl: 2.25,
                              '&::before': {
                                content: '""',
                                position: 'absolute',
                                left: 0,
                                top: idx === 0 ? 0 : -10,
                                bottom: isLastConsult ? 'calc(100% - 22px)' : -10,
                                width: '1.5px',
                                bgcolor: treeLineColor,
                              },
                              '&::after': {
                                content: '""',
                                position: 'absolute',
                                left: 0,
                                top: 20,
                                width: '14px',
                                height: '1.5px',
                                bgcolor: treeLineColor,
                              },
                            }}
                          >
                            <Paper
                              elevation={0}
                              sx={{
                                border: consult.isActiveOrder
                                  ? `1px solid ${isDark ? 'rgba(16, 185, 129, 0.45)' : '#a7f3d0'}`
                                  : `1px solid ${borderDefault}`,
                                borderRadius: 2,
                                bgcolor: consult.isSuperseded ? subtleBg : cardBg,
                                opacity: consult.isSuperseded ? 0.9 : 1,
                                overflow: 'hidden',
                              }}
                            >
                              {/* Consultation File Header */}
                              <Box
                                onClick={() => toggleConsultation(cKey)}
                                role="button"
                                tabIndex={0}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    toggleConsultation(cKey);
                                  }
                                }}
                                sx={{
                                  px: 1.5,
                                  py: 1.15,
                                  display: 'flex',
                                  alignItems: 'flex-start',
                                  justifyContent: 'space-between',
                                  gap: 1.25,
                                  flexWrap: 'wrap',
                                  cursor: 'pointer',
                                  '&:hover': {
                                    bgcolor: isDark ? 'rgba(255,255,255,0.03)' : '#f8fafc',
                                  },
                                }}
                              >
                                <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.9, minWidth: 0, flex: 1 }}>
                                  <ExpandMoreIcon
                                    sx={{
                                      fontSize: 18,
                                      mt: 0.15,
                                      color: 'text.secondary',
                                      transform: isConsultCollapsed ? 'rotate(-90deg)' : 'rotate(0deg)',
                                      transition: 'transform 160ms ease',
                                      flexShrink: 0,
                                    }}
                                  />
                                  <FileDocIcon
                                    sx={{
                                      fontSize: 18,
                                      mt: 0.15,
                                      color: consult.isActiveOrder ? '#10b981' : '#64748b',
                                      flexShrink: 0,
                                    }}
                                  />
                                  <Box sx={{ minWidth: 0 }}>
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.65, flexWrap: 'wrap' }}>
                                      <Typography sx={{ fontSize: 12.75, fontWeight: 700, color: 'text.primary' }}>
                                        {consult.label}
                                      </Typography>
                                      {decisionChip && (
                                        <Chip
                                          label={decisionChip.label}
                                          size="small"
                                          sx={{
                                            height: 19,
                                            fontSize: 10,
                                            fontWeight: 700,
                                            bgcolor: decisionChip.bg,
                                            color: decisionChip.fg,
                                          }}
                                        />
                                      )}
                                      {consult.isActiveOrder && (
                                        <Chip
                                          label="Active Order"
                                          size="small"
                                          sx={{ height: 19, fontSize: 10, fontWeight: 700, bgcolor: '#dcfce7', color: '#15803d' }}
                                        />
                                      )}
                                      {consult.isSuperseded && (
                                        <Chip
                                          label="Superseded"
                                          size="small"
                                          sx={{ height: 19, fontSize: 10, fontWeight: 700, bgcolor: '#f1f5f9', color: '#64748b' }}
                                        />
                                      )}
                                      {consult.isTransferred && (
                                        <Chip
                                          label="Transferred"
                                          size="small"
                                          sx={{ height: 19, fontSize: 10, fontWeight: 700, bgcolor: '#dbeafe', color: '#1e40af' }}
                                        />
                                      )}
                                      {consult.isNoInjection && !decisionChip && (
                                        <Chip
                                          label="No Injection"
                                          size="small"
                                          sx={{ height: 19, fontSize: 10, fontWeight: 700, bgcolor: '#f1f5f9', color: '#475569' }}
                                        />
                                      )}
                                    </Box>

                                    <Typography sx={{ mt: 0.3, fontSize: 11.5, color: 'text.secondary' }}>
                                      {formatShortDate(consult.dateStr)} · {consult.provider}
                                      {consult.rxSummary.length > 0 ? ` · Rx: ${consult.rxSummary.join(' + ')}` : ''}
                                    </Typography>

                                    {consult.justification && (
                                      <Typography
                                        sx={{
                                          mt: 0.45,
                                          fontSize: 11.25,
                                          color: isDark ? '#cbd5e1' : '#475569',
                                          fontStyle: 'italic',
                                          pl: 1,
                                          borderLeft: '2px solid #f59e0b',
                                        }}
                                      >
                                        “{consult.justification}”
                                      </Typography>
                                    )}
                                  </Box>
                                </Box>

                                <Button
                                  size="small"
                                  variant="outlined"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenEpisode(episode, 'form2', {
                                      treatmentId: consult.record.treatment_id ?? null,
                                      consultationLabel: consult.label,
                                      consultationDate: formatShortDate(consult.dateStr),
                                    });
                                  }}
                                  sx={{
                                    minHeight: 27,
                                    py: 0.25,
                                    px: 1.1,
                                    fontSize: 11.5,
                                    fontWeight: 700,
                                    textTransform: 'none',
                                    flexShrink: 0,
                                  }}
                                >
                                  View Form 2
                                </Button>
                              </Box>

                              {/* Level 3: Linked Treatment / Dose History */}
                              <Collapse in={!isConsultCollapsed} timeout={150} unmountOnExit>
                                <Box
                                  sx={{
                                    px: 1.75,
                                    py: 1,
                                    pl: 4,
                                    borderTop: `1px solid ${borderDefault}`,
                                    bgcolor: subtleBg,
                                  }}
                                >
                                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6, mb: 0.4 }}>
                                    <SyringeIcon sx={{ fontSize: 13.5, color: '#059669' }} />
                                    <Typography
                                      sx={{
                                        fontSize: 10.5,
                                        fontWeight: 700,
                                        textTransform: 'uppercase',
                                        letterSpacing: '0.04em',
                                        color: 'text.secondary',
                                      }}
                                    >
                                      Treatment History
                                    </Typography>
                                  </Box>

                                  {consult.doses.length > 0 ? (
                                    <Box sx={{ ml: 0.6 }}>
                                      {consult.doses.map((dose, dIdx) =>
                                        renderDoseRow(episode, dose, dIdx === consult.doses.length - 1),
                                      )}
                                    </Box>
                                  ) : consult.isTransferred ? (
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, py: 0.4 }}>
                                      <ReferralIcon sx={{ fontSize: 14, color: '#2563eb' }} />
                                      <Typography sx={{ fontSize: 11.5, color: 'text.secondary' }}>
                                        Patient transferred to {episode.transferred_to_facility || 'external facility'} — Form 3 administration skipped.
                                      </Typography>
                                    </Box>
                                  ) : consult.isNoInjection ? (
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, py: 0.4 }}>
                                      <ClosedIcon sx={{ fontSize: 14, color: '#64748b' }} />
                                      <Typography sx={{ fontSize: 11.5, color: 'text.secondary' }}>
                                        Closed without injection — no nurse administration required.
                                      </Typography>
                                    </Box>
                                  ) : consult.isSuperseded ? (
                                    <Typography sx={{ fontSize: 11.5, color: 'text.secondary', py: 0.35 }}>
                                      No doses administered before reassessment.
                                    </Typography>
                                  ) : (
                                    <Typography sx={{ fontSize: 11.5, color: 'text.secondary', py: 0.35 }}>
                                      Pending nurse administration (Form 3) — 0 doses administered yet.
                                    </Typography>
                                  )}
                                </Box>
                              </Collapse>
                            </Paper>
                          </Box>
                        );
                      })}
                    </Stack>
                  )}

                  {/* Edge case: doses exist without any consultation record */}
                  {orphanDoses.length > 0 && (
                    <Box sx={{ mt: 1.25, pl: 1 }}>
                      <Typography
                        sx={{
                          fontSize: 10.5,
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          letterSpacing: '0.04em',
                          color: 'text.secondary',
                          mb: 0.4,
                        }}
                      >
                        Recorded Vaccinations
                      </Typography>
                      <Box sx={{ ml: 0.6 }}>
                        {orphanDoses.map((dose, dIdx) =>
                          renderDoseRow(episode, dose, dIdx === orphanDoses.length - 1),
                        )}
                      </Box>
                    </Box>
                  )}
                </Box>
              </Collapse>
            </Paper>
          );
        })}
      </Stack>

      {reprintEpisode && (
        <DohTransferSlipModal
          open={Boolean(reprintEpisode)}
          onClose={() => setReprintEpisode(null)}
          patient={{ patient_id: patientId }}
          incident={reprintEpisode}
          treatmentRecords={reprintEpisode.treatment_records || reprintEpisode.treatmentRecords || []}
          transferredToFacility={reprintEpisode.transferred_to_facility}
          transferReason={reprintEpisode.transfer_reason}
          transferDate={reprintEpisode.transferred_at}
        />
      )}
    </Box>
  );
}
