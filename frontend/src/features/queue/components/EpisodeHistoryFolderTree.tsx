import { useEffect, useMemo, useState } from 'react';
import {
  Box,
  Button,
  CircularProgress,
  Collapse,
  Stack,
  Typography,
  useTheme,
} from '@mui/material';
import { ExpandMore as ExpandMoreIcon } from '@mui/icons-material';
import { HugeiconsIcon } from '@hugeicons/react';
import { Clock01Icon } from '@hugeicons/core-free-icons';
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
  patient?: any;
  currentBiteId?: number | null;
  initialEpisodes?: EpisodeSummary[];
  onOpenEpisode: (episode: EpisodeSummary, form: 'form2' | 'form3', meta?: HistoricalOpenMeta) => void;
  onPrintCard?: (episode: EpisodeSummary) => void;
  title?: string;
  subtitle?: string;
}

type TreatmentLineItem = {
  key: string;
  name: string;
  batch: string | null;
  site: string | null;
  nurse: string | null;
  isProphylaxis?: boolean;
};

type VisitDayGroup = {
  key: string;
  doseNumber: number;
  dayLabel: string;
  date: string | null;
  timestamp: number;
  status: 'completed' | 'scheduled' | 'missed' | 'pending';
  items: TreatmentLineItem[];
};

type DoseItem = {
  key: string;
  doseNumber: number;
  dayLabel: string;
  status: 'completed' | 'scheduled' | 'missed' | 'pending' | 'voided';
  date: string | null;
  timestamp: number;
  vaccineBrand?: string | null;
  medicationGiven?: string | null;
  batchNo?: string | null;
  injectionSite?: string | null;
  nurseName?: string | null;
  isAppointmentOnly?: boolean;
  isProphylaxis?: boolean;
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
  visitGroups: VisitDayGroup[];
};

const PROPHYLAXIS_DOSE_NUMBERS: Record<number, string> = {
  200: 'ERIG',
  201: 'HRIG',
  300: 'TT',
  400: 'ATS',
  401: 'TIG',
};

function isProphylaxisRecord(r: any): boolean {
  if (r.medication_given && String(r.medication_given).trim() !== '') return true;
  const dn = r.dose_number !== null && r.dose_number !== undefined ? Number(r.dose_number) : null;
  return dn !== null && Object.prototype.hasOwnProperty.call(PROPHYLAXIS_DOSE_NUMBERS, dn);
}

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
  return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function toTimestamp(raw?: string | null): number {
  if (!raw) return 0;
  const s = String(raw);
  const normalized = s.includes('T') || s.includes(' ') ? s.replace(' ', 'T') : `${s}T00:00:00`;
  const ms = Date.parse(normalized);
  return Number.isNaN(ms) ? 0 : ms;
}

function toDateKey(raw?: string | null): string {
  if (!raw) return '';
  return String(raw).split('T')[0].split(' ')[0];
}

function formatTitleCase(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  // Preserve known short clinical acronyms
  if (/^(TT|ATS|TIG|ERIG|HRIG|RIG|PVRV|PCECV|ID|IM)$/i.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  if (trimmed === trimmed.toUpperCase() && trimmed.length > 4) {
    return trimmed
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

function formatPlanLabel(planType?: string | null): string | null {
  if (!planType) return null;
  const map: Record<string, string> = {
    full_pep: 'Full PEP',
    single_booster: '1-Dose Booster',
    two_dose_booster: '2-Dose Booster',
    continue_existing_schedule: 'Continue schedule',
    no_vaccine: 'No vaccine',
  };
  return map[planType] || planType.replaceAll('_', ' ');
}

function resolveCategoryBadge(episode: EpisodeSummary): { label: string; tier: 'I' | 'II' | 'III' } | null {
  const cat = episode.exposure_category;
  if (cat === 'III' || episode.severity === 'severe') return { label: 'Category III', tier: 'III' };
  if (cat === 'II' || episode.severity === 'moderate') return { label: 'Category II', tier: 'II' };
  if (cat === 'I' || episode.severity === 'minor') return { label: 'Category I', tier: 'I' };
  return null;
}

function episodeTypeLabel(episode: EpisodeSummary): string {
  if (episode.episode_type === 're_exposure') return 'Re-exposure';
  if (episode.episode_type === 'pending_assessment') return 'Awaiting assessment';
  return 'Primary exposure';
}

function formatDoseDayLabel(doseNumber: number, isBooster = false): string {
  if (isBooster) {
    if (doseNumber === 0) return 'Booster 1 (Day 0)';
    if (doseNumber === 3) return 'Booster 2 (Day 3)';
  }
  if (doseNumber === 90) return 'Booster 1';
  if (doseNumber === 365) return 'Booster 2';
  return `Day ${doseNumber}`;
}

function formatProphylaxisLineName(dose: DoseItem): string {
  const med = (dose.medicationGiven || dose.dayLabel || '').trim();
  const brand = (dose.vaccineBrand || '').trim();
  const isRig = /rig|erig|hrig|immuno/i.test(med) || /rig|erig|hrig|immuno/i.test(brand);

  if (brand && med && brand.toLowerCase() !== med.toLowerCase()) {
    const cleanBrand = formatTitleCase(brand);
    const tag = isRig ? 'RIG' : med.toUpperCase();
    return `${cleanBrand} (${tag})`;
  }
  if (brand) {
    const cleanBrand = formatTitleCase(brand);
    return isRig && !/rig/i.test(cleanBrand) ? `${cleanBrand} (RIG)` : cleanBrand;
  }
  return formatTitleCase(med || 'Prophylaxis');
}

function buildRxSummary(record: any, orders: Record<string, any>): string[] {
  const parts: string[] = [];
  const vaccine = record.prescribed_vaccine_type;
  if (vaccine && String(vaccine).trim() && !/no pep/i.test(String(vaccine))) {
    parts.push(formatTitleCase(String(vaccine)));
  }
  const rig = orders.rig;
  if (rig && rig !== 'none') {
    parts.push(formatTitleCase(String(rig)));
  }
  const tt = orders.tetanus_vaccine;
  if (tt && tt !== 'none') {
    parts.push(formatTitleCase(String(tt)));
  }
  const passive = orders.tetanus_passive;
  if (passive && passive !== 'none') {
    parts.push(formatTitleCase(String(passive)));
  }
  return parts;
}

function groupDosesIntoVisitDays(doses: DoseItem[]): VisitDayGroup[] {
  const pepDoses = doses.filter((d) => !d.isProphylaxis);
  const prophDoses = doses.filter((d) => d.isProphylaxis);

  const groups: VisitDayGroup[] = pepDoses.map((d) => {
    const items: TreatmentLineItem[] = [];
    if (d.status === 'completed') {
      items.push({
        key: d.key,
        name: d.vaccineBrand ? formatTitleCase(d.vaccineBrand) : 'Rabies vaccine',
        batch: d.batchNo ? `Batch ${d.batchNo}` : null,
        site: d.injectionSite || null,
        nurse: d.nurseName || null,
      });
    }
    return {
      key: d.key,
      doseNumber: d.doseNumber,
      dayLabel: d.dayLabel,
      date: d.date,
      timestamp: d.timestamp,
      status: d.status === 'voided' ? 'pending' : d.status,
      items,
    };
  });

  // Attach prophylaxis injections (RIG / TT / ATS) to the matching visit day (same date or Day 0),
  // or create a standalone Prophylaxis day group if no PEP doses exist (e.g., Cat I TT/ATS only).
  prophDoses.forEach((p) => {
    const lineItem: TreatmentLineItem = {
      key: p.key,
      name: formatProphylaxisLineName(p),
      batch: p.batchNo ? `Batch ${p.batchNo}` : null,
      site: p.injectionSite || null,
      nurse: p.nurseName || null,
      isProphylaxis: true,
    };

    const pDateKey = toDateKey(p.date);
    let targetGroup =
      groups.find((g) => pDateKey && toDateKey(g.date) === pDateKey) ||
      groups.find((g) => g.doseNumber === 0) ||
      groups[0];

    if (targetGroup) {
      targetGroup.items.push(lineItem);
      if (p.status === 'completed' && targetGroup.status !== 'completed' && !targetGroup.date && p.date) {
        targetGroup.date = p.date;
      }
    } else {
      let prophGroup = groups.find((g) => g.doseNumber === -1);
      if (!prophGroup) {
        prophGroup = {
          key: 'prophylaxis-visit',
          doseNumber: -1,
          dayLabel: 'Prophylaxis',
          date: p.date,
          timestamp: p.timestamp,
          status: p.status === 'completed' ? 'completed' : 'pending',
          items: [],
        };
        groups.push(prophGroup);
      }
      prophGroup.items.push(lineItem);
    }
  });

  groups.sort((a, b) => a.doseNumber - b.doseNumber);
  return groups;
}

function normalizeEpisodeTree(episode: EpisodeSummary): {
  consultations: ConsultationGroup[];
  orphanVisitGroups: VisitDayGroup[];
  completedDoseCount: number;
  expectedDoseCount: number;
} {
  const allRecords = episode.treatment_records || episode.treatmentRecords || [];
  const appointments = episode.appointments || [];
  const plan = episode.treatment_plan || episode.treatmentPlan;
  const planType = String(plan?.plan_type || '').toLowerCase();
  const isBoosterEpisodePlan =
    planType === 'single_booster' ||
    planType === 'two_dose_booster' ||
    (!planType && episode.episode_type === 're_exposure');
  const isEpisodeTransferred = episode.status === 'transferred_out' || Boolean(episode.transferred_to_facility);

  // 1. Doctor consultations only (dose_number == null AND medication_given == null)
  const rawConsultations = allRecords
    .filter((r: any) => {
      if (r.dose_number !== null && r.dose_number !== undefined) return false;
      if (isProphylaxisRecord(r)) return false;
      if (r.status === 'voided' || r.voided_at) return false;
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

  // 2. Vaccination doses + prophylaxis records + scheduled appointments
  const doseByNumber = new Map<number, DoseItem>();
  const allDoses: DoseItem[] = [];

  const rawDoseRecords = allRecords
    .filter((r: any) => {
      if (r.status === 'voided' || r.voided_at) return false;
      if (isProphylaxisRecord(r)) return true;
      return r.dose_number !== null && r.dose_number !== undefined;
    })
    .sort((a: any, b: any) => Number(a.dose_number ?? 999) - Number(b.dose_number ?? 999));

  rawDoseRecords.forEach((r: any) => {
    const isProph = isProphylaxisRecord(r);
    const doseNum = isProph ? 999 : Number(r.dose_number);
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

    const medLabel = isProph
      ? String(
          r.medication_given ||
            PROPHYLAXIS_DOSE_NUMBERS[Number(r.dose_number)] ||
            'Prophylaxis',
        )
      : null;

    const item: DoseItem = {
      key: `tr-${r.treatment_id || `${medLabel || doseNum}`}`,
      doseNumber: doseNum,
      dayLabel: medLabel ? medLabel.toUpperCase() : formatDoseDayLabel(doseNum, isBoosterEpisodePlan),
      status,
      date: dateVal,
      timestamp: toTimestamp(dateVal || r.created_at),
      vaccineBrand: r.vaccine_brand || r.vaccine_type || r.prescribed_vaccine_type || null,
      medicationGiven: medLabel,
      batchNo: r.batch_no || r.vaccine_batch_number || null,
      injectionSite: r.injection_site || null,
      nurseName,
      isProphylaxis: isProph,
    };
    if (!isProph) {
      doseByNumber.set(doseNum, item);
    }
    allDoses.push(item);
  });

  appointments
    .filter((a: any) => a.dose_number !== null && a.dose_number !== undefined && a.status !== 'cancelled')
    .forEach((a: any) => {
      const doseNum = Number(a.dose_number);
      if (doseByNumber.has(doseNum)) return;
      const statusRaw = String(a.status || 'scheduled').toLowerCase();
      // An appointment with no matching TreatmentRecord is never a verified administration.
      const status: DoseItem['status'] =
        statusRaw === 'missed' ? 'missed' : 'scheduled';
      const item: DoseItem = {
        key: `appt-${a.appointment_id || doseNum}`,
        doseNumber: doseNum,
        dayLabel: formatDoseDayLabel(doseNum, isBoosterEpisodePlan),
        status,
        date: a.appointment_date || null,
        timestamp: toTimestamp(a.appointment_date),
        isAppointmentOnly: true,
      };
      doseByNumber.set(doseNum, item);
      allDoses.push(item);
    });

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
      label: idx === 0 ? 'Consultation 1 · Initial assessment' : `Consultation ${idx + 1} · Reassessment`,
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
      visitGroups: [],
    };
  });

  const orphanDoses: DoseItem[] = [];

  if (consultations.length === 0) {
    orphanDoses.push(...allDoses);
  } else {
    const latestIdx = consultations.length - 1;
    allDoses.forEach((dose) => {
      if (dose.status !== 'completed') {
        consultations[latestIdx].doses.push(dose);
        return;
      }
      let targetIdx = 0;
      for (let i = 0; i < consultations.length; i += 1) {
        if (consultations[i].timestamp <= dose.timestamp || dose.timestamp === 0) {
          targetIdx = i;
        }
      }
      consultations[targetIdx].doses.push(dose);
    });

    for (let i = 0; i < consultations.length - 1; i += 1) {
      const hasCompletedDose = consultations[i].doses.some((d) => d.status === 'completed');
      if (!hasCompletedDose && !consultations[i].isNoInjection && !consultations[i].isTransferred) {
        consultations[i].isSuperseded = true;
      }
    }

    consultations.forEach((c) => {
      c.visitGroups = groupDosesIntoVisitDays(c.doses);
    });
  }

  const pepDoses = allDoses.filter((d) => !d.isProphylaxis);
  const completedDoseCount = pepDoses.filter((d) => d.status === 'completed').length;
  const orderedDays = Array.isArray(plan?.ordered_dose_days) ? plan.ordered_dose_days : [];
  const expectedDoseCount =
    orderedDays.length > 0 ? orderedDays.length : Math.max(pepDoses.length, completedDoseCount);

  return {
    consultations,
    orphanVisitGroups: groupDosesIntoVisitDays(orphanDoses),
    completedDoseCount,
    expectedDoseCount,
  };
}

export default function EpisodeHistoryFolderTree({
  patientId,
  patient,
  currentBiteId,
  initialEpisodes,
  onOpenEpisode,
  onPrintCard,
}: EpisodeHistoryFolderTreeProps) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  const [loading, setLoading] = useState(false);
  const [episodes, setEpisodes] = useState<EpisodeSummary[]>(initialEpisodes ?? []);
  const [expandedEpisodes, setExpandedEpisodes] = useState<Record<number, boolean>>({});
  const [expandedConsultations, setExpandedConsultations] = useState<Record<string, boolean>>({});
  const [reprintEpisode, setReprintEpisode] = useState<EpisodeSummary | null>(null);

  useEffect(() => {
    const applyEpisodes = (list: EpisodeSummary[]) => {
      setEpisodes(list);
      const nextExpandedEps: Record<number, boolean> = {};
      const nextExpandedConsults: Record<string, boolean> = {};
      let matched = false;

      list.forEach((ep) => {
        const isCur = currentBiteId != null && Number(ep.bite_id) === Number(currentBiteId);
        nextExpandedEps[ep.bite_id] = isCur;
        if (isCur) matched = true;

        // Default: expand only the latest/active consultation per episode; keep replaced ones collapsed
        const { consultations } = normalizeEpisodeTree(ep);
        consultations.forEach((c, idx) => {
          const cKey = `${ep.bite_id}-${c.record.treatment_id || idx}`;
          nextExpandedConsults[cKey] = idx === consultations.length - 1;
        });
      });

      if (!matched && list.length > 0) {
        nextExpandedEps[list[0].bite_id] = true;
      }
      setExpandedEpisodes(nextExpandedEps);
      setExpandedConsultations(nextExpandedConsults);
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
    setExpandedConsultations((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  if (loading) {
    return (
      <Box sx={{ textAlign: 'center', py: 6 }}>
        <CircularProgress size={26} />
        <Typography sx={{ mt: 1, fontSize: 13, color: 'text.secondary' }}>
          Loading episode history…
        </Typography>
      </Box>
    );
  }

  if (!episodes.length) {
    return (
      <Box sx={{ textAlign: 'center', py: 6, color: 'text.secondary' }}>
        <HugeiconsIcon icon={Clock01Icon} size={34} strokeWidth={1.5} />
        <Typography sx={{ mt: 1, fontSize: 13, fontWeight: 500 }}>
          No previous episodes are on file.
        </Typography>
      </Box>
    );
  }

  const dividerColor = isDark ? 'rgba(148, 163, 184, 0.16)' : '#f1f5f9';
  const railColor = isDark ? 'rgba(148, 163, 184, 0.24)' : '#e2e8f0';
  const surfaceBg = isDark ? 'rgba(255, 255, 255, 0.035)' : '#f8fafc';
  const textStrong = isDark ? '#f8fafc' : '#0f172a';
  const textBody = isDark ? '#cbd5e1' : '#334155';
  const textMuted = isDark ? '#94a3b8' : '#64748b';
  const textSubtle = isDark ? '#64748b' : '#94a3b8';
  const accentGreen = isDark ? '#34d399' : '#059669';

  const actionLinkSx = {
    minHeight: 'unset',
    minWidth: 'unset',
    p: 0,
    fontSize: 13,
    fontWeight: 600,
    color: accentGreen,
    textTransform: 'none' as const,
    bgcolor: 'transparent',
    '&:hover': {
      bgcolor: 'transparent',
      textDecoration: 'underline',
    },
  };

  const strokeButtonSx = {
    minHeight: 28,
    minWidth: 'unset',
    py: 0.35,
    px: 1.35,
    fontSize: 12,
    fontWeight: 600,
    color: accentGreen,
    textTransform: 'none' as const,
    bgcolor: 'transparent',
    background: 'transparent',
    border: `1px solid ${isDark ? 'rgba(52, 211, 153, 0.38)' : 'rgba(5, 150, 105, 0.35)'}`,
    borderRadius: 1.75,
    lineHeight: 1.3,
    '&:hover': {
      bgcolor: 'transparent',
      background: 'transparent',
      borderColor: accentGreen,
    },
  };

  const renderVisitGroupsPanel = (episode: EpisodeSummary, visitGroups: VisitDayGroup[]) => (
    <Box
      sx={{
        mt: 1.75,
        px: 2.25,
        py: 1.75,
        borderRadius: 2.5,
        bgcolor: surfaceBg,
      }}
    >
      {/* Treatment panel header */}
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.5 }}>
        <Typography
          sx={{
            fontSize: 10.5,
            fontWeight: 700,
            letterSpacing: '0.07em',
            textTransform: 'uppercase',
            color: textSubtle,
          }}
        >
          TREATMENT
        </Typography>
        <Button
          size="small"
          variant="outlined"
          onClick={() => onOpenEpisode(episode, 'form3')}
          sx={strokeButtonSx}
        >
          View Form 3
        </Button>
      </Box>

      {/* Visit days (Day 0, Day 3, Day 7...) */}
      <Stack spacing={0}>
        {visitGroups.map((group, gIdx) => {
          const isCompleted = group.status === 'completed';
          const isMissed = group.status === 'missed';

          return (
            <Box
              key={group.key}
              sx={{
                pt: gIdx === 0 ? 0 : 1.5,
                pb: gIdx === visitGroups.length - 1 ? 0 : 1.5,
                borderBottom: gIdx === visitGroups.length - 1 ? 'none' : `1px solid ${dividerColor}`,
              }}
            >
              {/* Day Header Row */}
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1 }}>
                  <Typography
                    sx={{
                      fontSize: 13,
                      fontWeight: 700,
                      color: isCompleted ? textStrong : textMuted,
                    }}
                  >
                    {group.dayLabel}
                  </Typography>
                  {group.date && (
                    <Typography sx={{ fontSize: 12.5, color: textSubtle }}>
                      {formatShortDate(group.date)}
                    </Typography>
                  )}
                </Box>

                {/* Status Indicator */}
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                  {isCompleted ? (
                    <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: '#10b981' }} />
                  ) : isMissed ? (
                    <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: '#ef4444' }} />
                  ) : (
                    <Box
                      sx={{
                        width: 6,
                        height: 6,
                        borderRadius: '50%',
                        border: `1.5px solid ${textSubtle}`,
                      }}
                    />
                  )}
                  <Typography
                    sx={{
                      fontSize: 12.5,
                      fontWeight: isCompleted ? 600 : 500,
                      color: isCompleted ? accentGreen : isMissed ? '#ef4444' : textSubtle,
                    }}
                  >
                    {isCompleted ? 'Completed' : isMissed ? 'Missed' : 'Scheduled'}
                  </Typography>
                </Box>
              </Box>

              {/* Line items administered on this visit day (4-column aligned rows) */}
              {group.items.length > 0 && (
                <Stack spacing={0.85} sx={{ mt: 1.1 }}>
                  {group.items.map((item) => (
                    <Box
                      key={item.key}
                      sx={{
                        display: 'grid',
                        gridTemplateColumns: {
                          xs: '1fr 1fr',
                          sm: 'minmax(130px, 1.35fr) minmax(115px, 1.15fr) minmax(120px, 1.2fr) minmax(105px, 1fr)',
                        },
                        gap: { xs: 0.5, sm: 1.5 },
                        alignItems: 'center',
                      }}
                    >
                      <Typography sx={{ fontSize: 13, fontWeight: 600, color: textStrong }}>
                        {item.name}
                      </Typography>
                      <Typography sx={{ fontSize: 12.5, color: textMuted }}>
                        {item.batch || '—'}
                      </Typography>
                      <Typography sx={{ fontSize: 12.5, color: textMuted }}>
                        {item.site || '—'}
                      </Typography>
                      <Typography
                        sx={{
                          fontSize: 12.5,
                          color: textMuted,
                          textAlign: { xs: 'left', sm: 'right' },
                        }}
                      >
                        {item.nurse || '—'}
                      </Typography>
                    </Box>
                  ))}
                </Stack>
              )}
            </Box>
          );
        })}
      </Stack>
    </Box>
  );

  return (
    <Box>
      {/* Multi-episode collapse/expand utility bar */}
      {episodes.length > 1 && (
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 1 }}>
          <Button size="small" variant="text" onClick={handleToggleAll} sx={{ ...actionLinkSx, fontSize: 12 }}>
            {allExpanded ? 'Collapse all episodes' : 'Expand all episodes'}
          </Button>
        </Box>
      )}

      <Stack spacing={3}>
        {episodes.map((episode, epIdx) => {
          const isCurrent = currentBiteId != null && Number(episode.bite_id) === Number(currentBiteId);
          const isOpen = Boolean(expandedEpisodes[episode.bite_id]);
          const plan = episode.treatment_plan || episode.treatmentPlan;
          const planLabel = formatPlanLabel(plan?.plan_type);
          const catBadge = resolveCategoryBadge(episode);
          const isTransferred = episode.status === 'transferred_out' || Boolean(episode.transferred_to_facility);

          const { consultations, orphanVisitGroups, completedDoseCount, expectedDoseCount } =
            normalizeEpisodeTree(episode);
          const doseSummary =
            expectedDoseCount > 0
              ? `${completedDoseCount} of ${expectedDoseCount} dose${expectedDoseCount === 1 ? '' : 's'}`
              : `${completedDoseCount} dose${completedDoseCount === 1 ? '' : 's'}`;

          return (
            <Box
              key={episode.bite_id}
              sx={{
                pt: epIdx === 0 ? 0 : 2.5,
                borderTop: epIdx === 0 ? 'none' : `1px solid ${dividerColor}`,
              }}
            >
              {/* Episode Header (always collapsible) */}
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
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: 2,
                  flexWrap: 'wrap',
                  pb: isOpen ? 2 : 0,
                  borderBottom: isOpen ? `1px solid ${dividerColor}` : 'none',
                  cursor: 'pointer',
                  userSelect: 'none',
                }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                    <ExpandMoreIcon
                      sx={{
                        fontSize: 20,
                        color: textSubtle,
                        transform: isOpen ? 'rotate(0deg)' : 'rotate(-90deg)',
                        transition: 'transform 160ms ease',
                        ml: -0.5,
                      }}
                    />
                    <Typography sx={{ fontSize: 17, fontWeight: 700, color: textStrong, letterSpacing: '-0.01em' }}>
                      Episode {episode.episode_number || '—'}
                    </Typography>

                    {/* Soft status pill */}
                    {!isTransferred ? (
                      <Box
                        component="span"
                        sx={{
                          px: 1.1,
                          py: 0.25,
                          borderRadius: 999,
                          fontSize: 11.5,
                          fontWeight: 600,
                          lineHeight: 1.4,
                          bgcolor: isCurrent
                            ? isDark
                              ? 'rgba(16, 185, 129, 0.16)'
                              : '#dcfce7'
                            : isDark
                              ? 'rgba(148, 163, 184, 0.14)'
                              : '#f1f5f9',
                          color: isCurrent ? accentGreen : textMuted,
                          textTransform: 'capitalize',
                        }}
                      >
                        {isCurrent ? 'Current' : (episode.status || 'Recorded').replaceAll('_', ' ')}
                      </Box>
                    ) : (
                      <Box
                        component="span"
                        sx={{
                          px: 1.1,
                          py: 0.25,
                          borderRadius: 999,
                          fontSize: 11.5,
                          fontWeight: 600,
                          lineHeight: 1.4,
                          bgcolor: isDark ? 'rgba(148, 163, 184, 0.14)' : '#f1f5f9',
                          color: textMuted,
                        }}
                      >
                        Closed
                      </Box>
                    )}

                    {/* Soft category pill */}
                    {catBadge && (
                      <Box
                        component="span"
                        sx={{
                          px: 1.1,
                          py: 0.25,
                          borderRadius: 999,
                          fontSize: 11.5,
                          fontWeight: 600,
                          lineHeight: 1.4,
                          bgcolor:
                            catBadge.tier === 'III'
                              ? isDark
                                ? 'rgba(239, 68, 68, 0.16)'
                                : '#fee2e2'
                              : catBadge.tier === 'II'
                                ? isDark
                                  ? 'rgba(245, 158, 11, 0.16)'
                                  : '#fef3c7'
                                : isDark
                                  ? 'rgba(56, 189, 248, 0.16)'
                                  : '#e0f2fe',
                          color:
                            catBadge.tier === 'III'
                              ? isDark
                                ? '#f87171'
                                : '#dc2626'
                              : catBadge.tier === 'II'
                                ? isDark
                                  ? '#fbbf24'
                                  : '#b45309'
                                : isDark
                                  ? '#38bdf8'
                                  : '#0369a1',
                        }}
                      >
                        {catBadge.label}
                      </Box>
                    )}

                    {/* Plain muted plan text */}
                    {planLabel && (
                      <Typography component="span" sx={{ fontSize: 12.5, fontWeight: 500, color: textSubtle }}>
                        {planLabel}
                      </Typography>
                    )}

                    {isTransferred && (
                      <Box
                        component="span"
                        sx={{
                          px: 1.1,
                          py: 0.25,
                          borderRadius: 999,
                          fontSize: 11.5,
                          fontWeight: 600,
                          bgcolor: isDark ? 'rgba(59, 130, 246, 0.16)' : '#dbeafe',
                          color: isDark ? '#60a5fa' : '#1d4ed8',
                        }}
                      >
                        Transferred · {episode.transferred_to_facility || 'External Facility'}
                      </Box>
                    )}
                  </Box>

                  <Typography sx={{ mt: 0.5, fontSize: 12.5, color: textMuted }}>
                    {episodeTypeLabel(episode)} · Bite date {formatShortDate(episode.bite_date)} ·{' '}
                    {consultations.length} consultation{consultations.length === 1 ? '' : 's'} · {doseSummary}
                  </Typography>
                </Box>

                {/* Top-right stroke-only action buttons */}
                <Box
                  sx={{ display: 'flex', alignItems: 'center', gap: 1, pt: 0.15, flexShrink: 0 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {onPrintCard && (
                    <Button size="small" variant="outlined" onClick={() => onPrintCard(episode)} sx={strokeButtonSx}>
                      Print card
                    </Button>
                  )}
                  {isTransferred && (
                    <Button size="small" variant="outlined" onClick={() => setReprintEpisode(episode)} sx={strokeButtonSx}>
                      Reprint slip
                    </Button>
                  )}
                  {(!isTransferred || completedDoseCount > 0) && (
                    <Button size="small" variant="outlined" onClick={() => onOpenEpisode(episode, 'form3')} sx={strokeButtonSx}>
                      View Form 3
                    </Button>
                  )}
                </Box>
              </Box>

              {/* Vertical Consultation Timeline */}
              <Collapse in={isOpen} timeout={180} unmountOnExit>
                <Box sx={{ pt: 2.25 }}>
                  {consultations.length === 0 ? (
                    <Box
                      sx={{
                        py: 2,
                        px: 2.25,
                        borderRadius: 2.5,
                        bgcolor: surfaceBg,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 1.5,
                        flexWrap: 'wrap',
                      }}
                    >
                      <Box>
                        <Typography sx={{ fontSize: 13.5, fontWeight: 600, color: textStrong }}>
                          Awaiting doctor consultation
                        </Typography>
                        <Typography sx={{ fontSize: 12.5, color: textMuted }}>
                          No completed Form 2 consultation recorded for this episode yet.
                        </Typography>
                      </Box>
                      <Button
                        size="small"
                        variant="text"
                        onClick={() => onOpenEpisode(episode, 'form2')}
                        sx={actionLinkSx}
                      >
                        View Form 2
                      </Button>
                    </Box>
                  ) : (
                    <Box>
                      {consultations.map((consult, idx) => {
                        const cKey = `${episode.bite_id}-${consult.record.treatment_id || idx}`;
                        const isExpanded = Boolean(expandedConsultations[cKey]);
                        const isLast = idx === consultations.length - 1;
                        const isEdited = consult.decision === 'modify';

                        const rightStatusLabel = consult.isActiveOrder
                          ? 'Active order'
                          : consult.isSuperseded
                            ? 'Replaced'
                            : consult.isTransferred
                              ? 'Transferred'
                              : consult.isNoInjection
                                ? 'Closed'
                                : consult.decision === 'continue'
                                  ? 'Continued'
                                  : 'Recorded';

                        const rightStatusColor = consult.isActiveOrder
                          ? accentGreen
                          : consult.isTransferred
                            ? isDark
                              ? '#60a5fa'
                              : '#2563eb'
                            : textSubtle;

                        return (
                          <Box
                            key={cKey}
                            sx={{
                              position: 'relative',
                              display: 'flex',
                              gap: 2,
                              pb: isLast ? 0 : 2.5,
                            }}
                          >
                            {/* Left Timeline Rail + Dot */}
                            <Box
                              sx={{
                                position: 'relative',
                                width: 16,
                                flexShrink: 0,
                                display: 'flex',
                                justifyContent: 'center',
                              }}
                            >
                              {/* Vertical line downward to next consultation */}
                              {!isLast && (
                                <Box
                                  sx={{
                                    position: 'absolute',
                                    top: 15,
                                    bottom: -10,
                                    left: '50%',
                                    transform: 'translateX(-50%)',
                                    width: '1.5px',
                                    bgcolor: railColor,
                                  }}
                                />
                              )}

                              {/* Status Dot */}
                              {consult.isActiveOrder ? (
                                <Box
                                  sx={{
                                    mt: 0.35,
                                    width: 15,
                                    height: 15,
                                    borderRadius: '50%',
                                    bgcolor: isDark ? 'rgba(16, 185, 129, 0.22)' : '#d1fae5',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    zIndex: 1,
                                  }}
                                >
                                  <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: '#059669' }} />
                                </Box>
                              ) : (
                                <Box
                                  sx={{
                                    mt: 0.65,
                                    width: 9,
                                    height: 9,
                                    borderRadius: '50%',
                                    border: `1.5px solid ${isDark ? '#475569' : '#cbd5e1'}`,
                                    bgcolor: isDark ? '#09160f' : '#ffffff',
                                    zIndex: 1,
                                  }}
                                />
                              )}
                            </Box>

                            {/* Right Consultation Content */}
                            <Box sx={{ flex: 1, minWidth: 0 }}>
                              {/* Clickable Consultation Header */}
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
                                  display: 'flex',
                                  alignItems: 'flex-start',
                                  justifyContent: 'space-between',
                                  gap: 1.5,
                                  cursor: 'pointer',
                                  userSelect: 'none',
                                }}
                              >
                                <Box sx={{ minWidth: 0 }}>
                                  <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, flexWrap: 'wrap' }}>
                                    <Typography
                                      sx={{
                                        fontSize: 14,
                                        fontWeight: consult.isActiveOrder ? 700 : 600,
                                        color: consult.isSuperseded ? textMuted : textStrong,
                                      }}
                                    >
                                      {consult.label}
                                    </Typography>
                                    {isEdited && (
                                      <Typography component="span" sx={{ fontSize: 12, color: textSubtle }}>
                                        edited
                                      </Typography>
                                    )}
                                  </Box>
                                  <Typography sx={{ mt: 0.25, fontSize: 12.5, color: textSubtle }}>
                                    {formatShortDate(consult.dateStr)} · {consult.provider}
                                  </Typography>
                                </Box>

                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexShrink: 0, pt: 0.1 }}>
                                  <Typography sx={{ fontSize: 12.5, fontWeight: 600, color: rightStatusColor }}>
                                    {rightStatusLabel}
                                  </Typography>
                                  <ExpandMoreIcon
                                    sx={{
                                      fontSize: 18,
                                      color: textSubtle,
                                      transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                                      transition: 'transform 160ms ease',
                                    }}
                                  />
                                </Box>
                              </Box>

                              {/* Expanded Consultation Details */}
                              <Collapse in={isExpanded} timeout={160} unmountOnExit>
                                <Box sx={{ pt: 1.35 }}>
                                  {/* RX line */}
                                  {consult.rxSummary.length > 0 && (
                                    <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1.1, flexWrap: 'wrap' }}>
                                      <Typography
                                        component="span"
                                        sx={{
                                          fontSize: 10.5,
                                          fontWeight: 700,
                                          letterSpacing: '0.06em',
                                          color: textSubtle,
                                        }}
                                      >
                                        RX
                                      </Typography>
                                      <Typography component="span" sx={{ fontSize: 13, fontWeight: 500, color: textBody }}>
                                        {consult.rxSummary.join(' · ')}
                                      </Typography>
                                    </Box>
                                  )}

                                  {/* Clinical Justification note */}
                                  {consult.justification && (
                                    <Typography
                                      sx={{
                                        mt: 1,
                                        pl: 1.25,
                                        borderLeft: `2px solid ${railColor}`,
                                        fontSize: 12.5,
                                        fontStyle: 'italic',
                                        color: textMuted,
                                      }}
                                    >
                                      {consult.justification}
                                    </Typography>
                                  )}

                                  {/* View Form 2 Link */}
                                  <Box sx={{ mt: 1.15 }}>
                                    <Button
                                      size="small"
                                      variant="text"
                                      onClick={() =>
                                        onOpenEpisode(episode, 'form2', {
                                          treatmentId: consult.record.treatment_id ?? null,
                                          consultationLabel: consult.label,
                                          consultationDate: formatShortDate(consult.dateStr),
                                        })
                                      }
                                      sx={actionLinkSx}
                                    >
                                      View Form 2
                                    </Button>
                                  </Box>

                                  {/* Treatment Sub-Panel */}
                                  {consult.visitGroups.length > 0 ? (
                                    renderVisitGroupsPanel(episode, consult.visitGroups)
                                  ) : consult.isTransferred ? (
                                    <Box sx={{ mt: 1.5, px: 2, py: 1.25, borderRadius: 2, bgcolor: surfaceBg }}>
                                      <Typography sx={{ fontSize: 12.5, color: textMuted }}>
                                        Patient transferred to {episode.transferred_to_facility || 'external facility'} — Form 3 administration skipped.
                                      </Typography>
                                    </Box>
                                  ) : consult.isNoInjection ? (
                                    <Box sx={{ mt: 1.5, px: 2, py: 1.25, borderRadius: 2, bgcolor: surfaceBg }}>
                                      <Typography sx={{ fontSize: 12.5, color: textMuted }}>
                                        Closed without injection — no nurse administration required.
                                      </Typography>
                                    </Box>
                                  ) : consult.isSuperseded ? (
                                    <Box sx={{ mt: 1.5, px: 2, py: 1.25, borderRadius: 2, bgcolor: surfaceBg }}>
                                      <Typography sx={{ fontSize: 12.5, color: textSubtle }}>
                                        No doses administered before reassessment.
                                      </Typography>
                                    </Box>
                                  ) : (
                                    <Box
                                      sx={{
                                        mt: 1.5,
                                        px: 2.25,
                                        py: 1.5,
                                        borderRadius: 2.5,
                                        bgcolor: surfaceBg,
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        gap: 1.5,
                                      }}
                                    >
                                      <Typography sx={{ fontSize: 12.5, color: textMuted }}>
                                        Pending nurse administration — 0 doses administered yet.
                                      </Typography>
                                      <Button
                                        size="small"
                                        variant="outlined"
                                        onClick={() => onOpenEpisode(episode, 'form3')}
                                        sx={strokeButtonSx}
                                      >
                                        View Form 3
                                      </Button>
                                    </Box>
                                  )}
                                </Box>
                              </Collapse>
                            </Box>
                          </Box>
                        );
                      })}
                    </Box>
                  )}

                  {/* Edge case: doses exist with no consultation records */}
                  {orphanVisitGroups.length > 0 && renderVisitGroupsPanel(episode, orphanVisitGroups)}
                </Box>
              </Collapse>
            </Box>
          );
        })}
      </Stack>

      {reprintEpisode && (() => {
        const epRecords = reprintEpisode.treatment_records || reprintEpisode.treatmentRecords || [];
        const isExtFac = (val: unknown) => {
          const s = String(val || '').trim();
          return Boolean(s && !s.toLowerCase().includes('tagoloan rural health unit'));
        };
        const referredRec = epRecords.find(
          (r: any) => isExtFac(r?.referred_to) || String(r?.outcome || '').toLowerCase().includes('transferred')
        ) || epRecords[0];
        return (
          <DohTransferSlipModal
            open={Boolean(reprintEpisode)}
            onClose={() => setReprintEpisode(null)}
            patient={patient || { patient_id: patientId }}
            incident={reprintEpisode}
            treatmentRecords={epRecords}
            transferredToFacility={
              (isExtFac(reprintEpisode.transferred_to_facility) ? reprintEpisode.transferred_to_facility : '') ||
              (isExtFac(referredRec?.referred_to) ? referredRec?.referred_to : '')
            }
            transferReason={reprintEpisode.transfer_reason || referredRec?.reason_for_referral}
            transferDate={reprintEpisode.transferred_at || referredRec?.consultation_date}
            diagnosis={reprintEpisode.diagnosis || referredRec?.diagnosis}
            attendingProvider={referredRec?.provider_name || referredRec?.attending_provider}
          />
        );
      })()}
    </Box>
  );
}
