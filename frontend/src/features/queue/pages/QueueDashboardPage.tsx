import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { highlightRecordElement } from '../../../shared/utils/notificationNavigation';
import { useClinicModuleConfig } from '../../../hooks/useClinicModuleConfig';
import {
  Alert, Box, CircularProgress, IconButton,
  Paper, Snackbar, Stack, Tooltip, Typography,
  MenuItem, Select, FormControl, useTheme,
} from '@mui/material';
import {
  AccessTime as WaitIcon,
  Refresh as RefreshIcon,
  Warning as UrgentIcon,
  Error as EmergencyIcon,
  Restore as TrashBinIcon,
} from '@mui/icons-material';
import {
  CancelCircleIcon,
  ArrowUpRight01Icon,
  UserBlock01Icon,
  Delete02Icon,
  User02Icon,
  Calendar03Icon,
  HandHeartIcon,
  WheelchairIcon,
  Baby01Icon,
  AlertCircleIcon,
  InjectionIcon,
  ArrowTurnBackwardIcon,
  Clock01Icon,
  Call02Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import ConfirmationDialog from '../../../components/feedback/ConfirmationDialog';
import { DataTable, TablePager } from '../../../components/data-display';
import type { ColumnDef } from '../../../components/data-display';
import type { QueueEntry } from '../types';
import { VISIT_LABEL, STATUS_CFG, PRIORITY_CFG, CATEGORY_CFG, CATEGORY_LABEL, getPriorityDisplayLabel, waitTime, MAIN_STATUSES } from '../types';
import { useQueueData } from '../hooks';
import {
  skipQueuePatient, serveQueuePatient, markNoResponse,
  recallQueuePatient, returnQueuePatientToQueue, markAbsent, cancelQueueEntry,
  updateQueuePriority, trashQueueEntry,
} from '../services';
import {
  CompleteDialog,
  NextPatientBanner,
  QueueFilterBar,
  QueueKPIStrip,
  SecondaryCountersRow,
  QueueProgressBar,
  TrashBinModal,
  SecondChanceQueuePanel,
  TreatmentCompletedPanel,
  QueuePatientDetailModal,
  PatientHistoryLookupModal,
} from '../components';
import { useAuth } from '../../../contexts/AuthContext';
import { ROUTES } from '../../../shared/config/routes';
import StockLevelIndicator from '../../inventory/components/StockLevelIndicator/StockLevelIndicator';

const TRIAGE_VISIT_TYPES = ['new_case', 'consultation'];
const TREATMENT_VISIT_TYPES = ['vaccination', 'follow_up', 'observation', 'booster'];

const isFollowUpStationEntry = (entry: QueueEntry) => {
  const stationName = entry.station?.name?.toLowerCase() ?? '';
  // Station assignment is authoritative once a patient reaches treatment.
  return entry.visit_type === 'follow_up'
    || stationName.includes('follow-up')
    || stationName.includes('follow up')
    || stationName.includes('station 2');
};

const isIntakeStationEntry = (entry: QueueEntry) => {
  const stationName = entry.station?.name?.toLowerCase() ?? '';
  if (stationName.includes('follow-up') || stationName.includes('follow up') || stationName.includes('station 2')) return false;
  // Station 1 starts only after the Doctor-approved handoff changes the ticket
  // to a treatment visit. A waiting new_case always remains Doctor-only.
  return ['vaccination', 'observation'].includes(entry.visit_type)
    && (stationName.includes('intake') || stationName.includes('station 1') || !isFollowUpStationEntry(entry));
};

function formatQueuePatientName(patient: {
  name?: string;
  first_name?: string;
  middle_name?: string | null;
  last_name?: string;
  suffix?: string | null;
}): string {
  if (!patient) return '';
  const last = (patient.last_name || '').trim();
  const first = (patient.first_name || '').trim();
  const middle = (patient.middle_name || '').trim();
  const suffix = (patient.suffix || '').trim();

  if (last && first) {
    const firstMiddle = [first, middle].filter(Boolean).join(' ');
    const fullName = `${last}, ${firstMiddle}`;
    return suffix ? `${fullName} ${suffix}` : fullName;
  }

  if (patient.name) {
    const raw = patient.name.trim();
    if (raw.includes(',')) return raw;
    const parts = raw.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      const l = parts.pop()!;
      return `${l}, ${parts.join(' ')}`;
    }
    return raw;
  }

  return '';
}

function getCategoryHugeicon(cat: string) {
  switch (cat) {
    case 'appointment':    return Calendar03Icon;
    case 'senior_citizen': return HandHeartIcon;
    case 'pwd':            return WheelchairIcon;
    case 'pregnant':       return Baby01Icon;
    case 'priority':       return AlertCircleIcon;
    case 'regular':
    default:               return User02Icon;
  }
}

function isPriorityQueueEntry(entry: QueueEntry): boolean {
  return ['priority', 'pregnant', 'senior_citizen', 'pwd'].includes(entry.queue_category)
    || entry.priority === 'urgent'
    || entry.priority === 'emergency';
}

function priorityCategoryRank(entry: QueueEntry): number {
  switch (entry.queue_category) {
    case 'priority':
      return 0;
    case 'pregnant':
    case 'senior_citizen':
    case 'pwd':
      return 1;
    case 'appointment':
      return 2;
    default:
      return 3;
  }
}

function priorityLevelRank(entry: QueueEntry): number {
  switch (entry.priority) {
    case 'emergency':
      return 0;
    case 'urgent':
      return 1;
    default:
      return 2;
  }
}

function displayRank(entry: QueueEntry): number {
  if (['called', 'serving', 'in_consultation'].includes(entry.status)) return 0;
  if (entry.status === 'waiting' && entry.priority === 'emergency') return 1;
  if (entry.status === 'waiting' && (isPriorityQueueEntry(entry) || entry.priority === 'urgent')) return 2;
  if (entry.status === 'waiting') return 3;
  if (['second_chance', 'final_recall'].includes(entry.status)) return 4;
  return 5;
}

function sortQueueForDisplay(a: QueueEntry, b: QueueEntry): number {
  const rankDiff = displayRank(a) - displayRank(b);
  if (rankDiff !== 0) return rankDiff;

  // Emergency / Urgent Priority must come FIRST
  const priorityDiff = priorityLevelRank(a) - priorityLevelRank(b);
  if (priorityDiff !== 0) return priorityDiff;

  const categoryDiff = priorityCategoryRank(a) - priorityCategoryRank(b);
  if (categoryDiff !== 0) return categoryDiff;

  return a.queue_number - b.queue_number;
}

function getScopedNextEntry(entries: QueueEntry[]): QueueEntry | null {
  const waitingEntries = entries.filter(entry => entry.status === 'waiting');
  if (waitingEntries.length === 0) return null;
  return [...waitingEntries].sort(sortQueueForDisplay)[0] ?? null;
}

function getRegistrationStatusDisplay(entry: QueueEntry): { label: string; bg: string; color: string } {
  if (entry.status === 'completed') {
    return { label: 'Completed', bg: '#ecfdf5', color: '#059669' };
  }

  if (entry.status === 'cancelled') {
    return { label: 'Cancelled', bg: '#f3f4f6', color: '#6b7280' };
  }

  if (entry.status === 'absent') {
    return { label: 'Absent', bg: '#f1f5f9', color: '#475569' };
  }

  if (entry.status === 'requires_checkin') {
    return { label: 'Requires Check-in', bg: '#fee2e2', color: '#b91c1c' };
  }

  if (entry.status === 'no_response') {
    return { label: 'No Response', bg: '#fdf4ff', color: '#9333ea' };
  }

  if (TREATMENT_VISIT_TYPES.includes(entry.visit_type)) {
    return { label: 'Treatment', bg: '#ecfeff', color: '#0f766e' };
  }

  if (TRIAGE_VISIT_TYPES.includes(entry.visit_type)) {
    return { label: 'Triage', bg: '#eff6ff', color: '#2563eb' };
  }

  return { label: 'Queue', bg: '#f3f4f6', color: '#6b7280' };
}

export default function QueueDashboard() {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { isRegistrationModuleEnabled, isTriageModuleEnabled, isTreatmentModuleEnabled } = useClinicModuleConfig();
  const registrationEnabled = isRegistrationModuleEnabled();
  const triageEnabled = isTriageModuleEnabled();
  const treatmentEnabled = isTreatmentModuleEnabled();

  const [snackbar, setSnackbar] = useState<{ open: boolean; message: string; severity: 'success' | 'error' | 'warning' }>({
    open: false, message: '', severity: 'success',
  });
  const [successModal, setSuccessModal] = useState<{ open: boolean; title: string; message: React.ReactNode } | null>(null);

  const toast = (msg: string, severity: 'success' | 'error' | 'warning' = 'success') =>
    setSnackbar({ open: true, message: msg, severity });

  const queueToast = (location.state as { queueToast?: { message: string; severity: 'success' | 'error' | 'warning' } } | null)?.queueToast;
  useEffect(() => {
    if (queueToast && !snackbar.open && snackbar.message !== queueToast.message) {
      setSnackbar({ open: true, message: queueToast.message, severity: queueToast.severity });
      navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null });
    }
  }, [queueToast, snackbar.open, snackbar.message, navigate, location.pathname, location.search]);

  const { queue, secondChanceQueue, stats, loading, nextEntry, reload } =
    useQueueData(msg => toast(msg, 'error'));

  const hasIntakeNurseRole = Boolean(user?.roles?.some((r: any) => r.slug === 'intake_nurse'));
  const hasFollowUpNurseRole = Boolean(user?.roles?.some((r: any) => r.slug === 'follow_up_nurse'));
  const isSoloNurse = Boolean(user?.is_solo_nurse || (hasIntakeNurseRole && hasFollowUpNurseRole));

  const [stationMode, setStationMode] = useState<'intake' | 'follow_up' | 'combined'>(() => {
    const saved = localStorage.getItem('active_station_mode') as any;
    if (saved) return saved;
    if (hasIntakeNurseRole) return 'intake';
    if (hasFollowUpNurseRole) return 'follow_up';
    return 'intake';
  });

  const [search,          setSearch]          = useState('');
  const [statusFilter,    setStatusFilter]    = useState('');
  const [categoryFilter,  setCategoryFilter]  = useState('');
  const [visitTypeFilter, setVisitTypeFilter] = useState<string>(() => {
    // Triage doctors don't use nurse-station filters — their scope is already
    // enforced by TRIAGE_VISIT_TYPES in roleScopedQueue. Giving them 'intake'
    // would hide new_case entries (e.g. re-exposure registrations) from their view.
    if (user?.role === 'triage') return '';
    const saved = localStorage.getItem('active_station_mode');
    if (saved === 'intake') return 'intake';
    if (saved === 'follow_up') return 'follow_up_station';
    if (hasIntakeNurseRole && !hasFollowUpNurseRole) return 'intake';
    if (hasFollowUpNurseRole && !hasIntakeNurseRole) return 'follow_up_station';
    return '';
  });

  // A browser may retain the last nurse station in local storage. Doctor/Triage
  // sessions must never inherit that filter, otherwise a new_case can be the
  // "next" patient yet disappear from the Doctor's table.
  useEffect(() => {
    const isDoctorTriage = user?.role === 'triage'
      || user?.roles?.some((role: any) => ['triage', 'doctor'].includes(role.slug));
    if (isDoctorTriage) setVisitTypeFilter('');
  }, [user?.role, user?.roles]);

  useEffect(() => {
    const onStationChanged = (e: CustomEvent) => {
      const mode = e.detail;
      if (mode) {
        setStationMode(mode);
        if (mode === 'intake') {
          setVisitTypeFilter('intake');
        } else if (mode === 'follow_up') {
          setVisitTypeFilter('follow_up_station');
        } else {
          setVisitTypeFilter('');
        }
      }
    };
    window.addEventListener('station-changed', onStationChanged as EventListener);
    return () => window.removeEventListener('station-changed', onStationChanged as EventListener);
  }, []);

  const [page,         setPage]         = useState(0);
  const [rowsPerPage,  setRowsPerPage]  = useState(15);

  // ── Confirmation targets ────────────────────────────────────────────────────
  const [serveTarget,      setServeTarget]       = useState<QueueEntry | null>(null);
  const [selectedQueueId,  setSelectedQueueId]  = useState<number | null>(null);
  const [cancelTarget,     setCancelTarget]     = useState<QueueEntry | null>(null);
  const [completeTarget,   setCompleteTarget]   = useState<QueueEntry | null>(null);
  const [noRespTarget,     setNoRespTarget]     = useState<QueueEntry | null>(null);
  const [recallTarget,     setRecallTarget]     = useState<QueueEntry | null>(null);
  const [returnTarget,     setReturnTarget]     = useState<QueueEntry | null>(null);
  const [absentTarget,     setAbsentTarget]     = useState<QueueEntry | null>(null);
  const [trashTarget,      setTrashTarget]      = useState<QueueEntry | null>(null);
  const [showTrashBin,     setShowTrashBin]     = useState(false);
  const [showHistoryLookup, setShowHistoryLookup] = useState(false);

  const [searchParams] = useSearchParams();
  const queueIdParam = searchParams.get('queueId');
  const stationParam = searchParams.get('station');

  const deliberateClickToken = (location.state as any)?.deliberateClickToken ?? null;
  const lastHandledClickRef = useRef<string | null>(null);
  const dismissedQueueIdRef = useRef<number | null>(null);


  const [actionPending, setActionPending] = useState(false);

  // ── Handlers ──────────────────────────────────────────────────────────────

  const run = async (fn: () => Promise<unknown>, successMsg: string, errMsg: string) => {
    if (actionPending) return;
    setActionPending(true);
    try {
      const res = (await fn()) as any;
      const backendMsg = res?.data?.message;
      if (res?.data?.requires_checkin) {
        toast(backendMsg || 'Patient did not respond 3 times. Please return to Registration for check-in.', 'warning');
        setSuccessModal({
          open: true,
          title: 'Registration Check-in Required',
          message: 'Patient did not respond 3 times. Please return to Registration for check-in.',
        });
      } else {
        toast(backendMsg || successMsg);
      }
      await reload();
    } catch (err: any) {
      const status = err?.response?.status;
      const msg = err?.response?.data?.message;
      if (status === 409) {
        toast(msg || 'This patient is currently being called or attended by another workstation.', 'warning');
        await reload();
      } else {
        toast(msg ?? errMsg, 'error');
      }
    } finally {
      setActionPending(false);
    }
  };

  const handleSkip       = (e: QueueEntry) => run(() => skipQueuePatient(e.queue_id),   `#${e.queue_number} skipped — calling next patient`, 'Failed to skip patient');
  const handleServe      = (e: QueueEntry) => run(() => serveQueuePatient(e.queue_id),  `#${e.queue_number} is now being served`,           'Failed to mark as serving');
  const handleNoResponse = (e: QueueEntry) => run(() => markNoResponse(e.queue_id),     `#${e.queue_number} moved to Second Chance Queue`, 'Failed to mark no response');
  const handleRecall     = (e: QueueEntry) => {
    if (e.call_count >= 3) {
      toast('Patient did not respond 3 times. Please return to Registration for check-in.', 'warning');
      return;
    }
    run(() => recallQueuePatient(e.queue_id), `#${e.queue_number} recalled`, 'Failed to recall patient');
  };
  const handleReturnToQueue = (e: QueueEntry) => {
    if (e.call_count >= 3) {
      toast('Patient did not respond 3 times. Please return to Registration for check-in.', 'warning');
      return;
    }
    run(() => returnQueuePatientToQueue(e.queue_id), 'Patient returned to the queue.', 'Failed to return patient to queue');
  };
  const handleAbsent     = (e: QueueEntry) => run(() => markAbsent(e.queue_id),         `#${e.queue_number} marked as No-Show`,            'Failed to mark absent');
  const handleCancel     = (e: QueueEntry) => run(() => cancelQueueEntry(e.queue_id),   `Cancelled #${e.queue_number}`,                    'Failed to cancel');
  const handleTrash      = (e: QueueEntry) => run(() => trashQueueEntry(e.queue_id),    `#${e.queue_number} moved to trash`,               'Failed to trash entry');

  const handlePriorityChange = async (entry: QueueEntry, priority: 'normal' | 'urgent' | 'emergency') => {
    try   { await updateQueuePriority(entry.queue_id, priority); toast(`Priority updated to ${priority}`); reload(); }
    catch { toast('Failed to update priority', 'error'); }
  };

  const today = new Date().toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  });
  const isRegistrationStaff = user?.role === 'registration';
  const isTriageDoctor = user?.role === 'triage'
    || user?.roles?.some((role: any) => ['triage', 'doctor'].includes(role.slug));
  const isTreatmentNurse = user?.role === 'treatment' || user?.is_nursing || hasIntakeNurseRole || hasFollowUpNurseRole;
  const completedTreatmentEntries = isTreatmentNurse
    ? queue.filter(entry => entry.visit_type === 'vaccination' && entry.status === 'completed')
    : [];
  const isAdmin = user?.role === 'admin'
    || Boolean(user?.roles?.some((role: any) => ['admin', 'administrator'].includes(role.slug)));
  const isAdminOrReg = isAdmin || isRegistrationStaff;
  const stationScopedQueue = stationMode === 'intake'
    ? queue.filter(entry => isIntakeStationEntry(entry) || (isAdminOrReg && TRIAGE_VISIT_TYPES.includes(entry.visit_type)))
    : stationMode === 'follow_up'
      ? queue.filter(isFollowUpStationEntry)
      // Combined mode: treatment nurses must never see triage-only entries
      // (new_case / consultation). Those belong exclusively to the Triage Doctor
      // and must only appear there after the Doctor completes Form 2 and the
      // queue entry is updated to visit_type 'vaccination'.
      : isTreatmentNurse
        ? queue.filter(entry => TREATMENT_VISIT_TYPES.includes(entry.visit_type))
        : queue;
  const stationScopedSecondChanceQueue = stationMode === 'intake'
    ? secondChanceQueue.filter(entry => isIntakeStationEntry(entry) || (isAdminOrReg && TRIAGE_VISIT_TYPES.includes(entry.visit_type)))
    : stationMode === 'follow_up'
      ? secondChanceQueue.filter(isFollowUpStationEntry)
      : isTreatmentNurse
        ? secondChanceQueue.filter(entry => TREATMENT_VISIT_TYPES.includes(entry.visit_type))
        : secondChanceQueue;
  const roleScopedSecondChanceQueue = isTriageDoctor
    ? secondChanceQueue.filter(entry => TRIAGE_VISIT_TYPES.includes(entry.visit_type))
    : stationScopedSecondChanceQueue;
  const visibleSecondChanceQueue = (isTreatmentNurse && !isSoloNurse && hasFollowUpNurseRole && !hasIntakeNurseRole)
    ? []
    : roleScopedSecondChanceQueue;
  const roleScopedQueue = isTriageDoctor
    ? queue.filter(entry => TRIAGE_VISIT_TYPES.includes(entry.visit_type))
    : stationScopedQueue;
  const stationStats = {
    ...stats,
    total: roleScopedQueue.length + roleScopedSecondChanceQueue.length,
    waiting: roleScopedQueue.filter(entry => entry.status === 'waiting').length,
    called: roleScopedQueue.filter(entry => entry.status === 'called').length,
    in_consultation: roleScopedQueue.filter(entry => entry.status === 'in_consultation').length,
    serving: roleScopedQueue.filter(entry => entry.status === 'serving').length,
    completed: roleScopedQueue.filter(entry => entry.status === 'completed').length,
    cancelled: roleScopedQueue.filter(entry => entry.status === 'cancelled').length,
    absent: roleScopedQueue.filter(entry => entry.status === 'absent').length,
    no_response: roleScopedQueue.filter(entry => entry.status === 'no_response').length,
    second_chance: roleScopedSecondChanceQueue.filter(entry => entry.status === 'second_chance').length,
    final_recall: roleScopedSecondChanceQueue.filter(entry => entry.status === 'final_recall').length,
  };
  const roleScopedNextEntry = isTriageDoctor || isTreatmentNurse
    ? getScopedNextEntry(roleScopedQueue)
    : nextEntry;
  // The currently-called patient in this role's scope — needed by the Skip button.
  // A patient must have status "called" (not serving/in_consultation) to be skippable.
  const calledEntry: QueueEntry | null =
    roleScopedQueue.find(e => e.status === 'called') ?? null;
  const pageTitle = isTriageDoctor
    ? "Doctor's Dashboard"
    : hasIntakeNurseRole && !hasFollowUpNurseRole
      ? 'Station 1 · Day 0 & New Episode Queue'
      : hasFollowUpNurseRole && !hasIntakeNurseRole
        ? 'Station 2 · Follow-up Queue'
        : isTreatmentNurse
          ? (stationMode === 'intake' ? 'Station 1 · Day 0 & New Episode Queue' : stationMode === 'follow_up' ? 'Station 2 · Follow-up Queue' : 'Combined Treatment Queue')
          : isRegistrationStaff
            ? 'Registration Queue Dashboard'
            : user?.role === 'admin'
              ? 'Admin Queue'
              : 'Queue Dashboard';
  const queueSectionTitle = isTriageDoctor
    ? 'Triage Queue'
    : hasIntakeNurseRole && !hasFollowUpNurseRole
      ? 'Station 1 · Day 0 & New Episode Queue'
      : hasFollowUpNurseRole && !hasIntakeNurseRole
        ? 'Station 2 · Follow-up Queue'
        : isTreatmentNurse
          ? (stationMode === 'intake' ? 'Station 1 · Day 0 & New Episode Queue' : stationMode === 'follow_up' ? 'Station 2 · Follow-up Queue' : 'Combined Treatment Queue')
          : isRegistrationStaff
            ? 'Registration Queue'
            : user?.role === 'admin'
              ? 'Admin Queue'
              : 'Main Queue';

  // ── Filter + Pagination ───────────────────────────────────────────────────

  const filtered = useMemo(() => {
    return roleScopedQueue.filter(q => {
      const matchSearch = !search ||
        q.patient.name.toLowerCase().includes(search.toLowerCase()) ||
        String(q.queue_number).includes(search);
      const matchStatus = !statusFilter
        ? true
        : statusFilter === 'cancelled_or_absent'
          ? (q.status === 'cancelled' || q.status === 'absent')
          : statusFilter === 'serving'
            ? (q.status === 'serving' || q.status === 'in_consultation')
            : q.status === statusFilter;
      const matchCategory = !categoryFilter || q.queue_category === categoryFilter;

      let matchVisitType = true;
      if (isTriageDoctor) {
        // Triage scope already enforced by roleScopedQueue (TRIAGE_VISIT_TYPES).
        // Do NOT apply the nurse-station isIntakeStationEntry filter here — it
        // excludes new_case visit types, which are exactly what triage sees.
        matchVisitType = true;
      } else if (visitTypeFilter === 'intake') {
        matchVisitType = isIntakeStationEntry(q) || (isAdminOrReg && TRIAGE_VISIT_TYPES.includes(q.visit_type));
      } else if (visitTypeFilter === 'follow_up_station') {
        matchVisitType = isFollowUpStationEntry(q);
      } else if (visitTypeFilter) {
        matchVisitType = q.visit_type === visitTypeFilter;
      }

      // Main table only shows active/second-chance entries unless a specific status filter is set
      const isActiveOrFiltered = statusFilter
        ? true
        : (MAIN_STATUSES as string[]).includes(q.status);
      return matchSearch && matchStatus && matchCategory && matchVisitType && isActiveOrFiltered;
    });
  }, [roleScopedQueue, search, statusFilter, categoryFilter, isTriageDoctor, visitTypeFilter, isAdminOrReg]);

  const sortedQueue = useMemo(() => {
    return isTriageDoctor || isTreatmentNurse
      ? [...filtered].sort(sortQueueForDisplay)
      : filtered;
  }, [isTriageDoctor, isTreatmentNurse, filtered]);
  const paginated = sortedQueue.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage);

  // ── Highlight waiting rows on KPI click ────────────────────────────────────
  const [highlightedQueueId, setHighlightedQueueId] = useState<number | null>(null);

  const handleWaitingClick = () => {
    const firstWaiting = sortedQueue.find(e => e.status === 'waiting');
    if (firstWaiting) {
      setHighlightedQueueId(firstWaiting.queue_id);
      const el = document.getElementById('queue-table-container');
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setTimeout(() => setHighlightedQueueId(null), 2500);
    } else {
      document.getElementById('queue-table-container')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // Sync station from URL search parameter (e.g. from notification)
  useEffect(() => {
    if (stationParam) {
      if (stationParam === 'station_1' || stationParam === 'intake') {
        setStationMode('intake');
        if (!isTriageDoctor) setVisitTypeFilter('intake');
      } else if (stationParam === 'station_2' || stationParam === 'follow_up') {
        setStationMode('follow_up');
        if (!isTriageDoctor) setVisitTypeFilter('follow_up_station');
      }
    }
  }, [stationParam, isTriageDoctor]);

  useEffect(() => {
    if (!isTriageDoctor && stationMode === 'intake' && statusFilter === 'completed') {
      setStatusFilter('');
    }
  }, [isTriageDoctor, stationMode, statusFilter]);

  // Close patient record modal and clear URL parameters that trigger automatic opening
  // (queueId, patientId, date), while preserving unrelated filters and selected station.
  const handleClosePatientModal = useCallback(() => {
    if (selectedQueueId) {
      dismissedQueueIdRef.current = selectedQueueId;
    }
    setSelectedQueueId(null);

    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('queueId');
    nextParams.delete('patientId');
    nextParams.delete('date');

    const newSearch = nextParams.toString();
    navigate(
      {
        pathname: location.pathname,
        search: newSearch ? `?${newSearch}` : '',
      },
      { replace: true, state: null }
    );
  }, [selectedQueueId, searchParams, navigate, location.pathname]);

  // Locate and open referenced patient record modal once per deliberate notification click or URL query parameter
  useEffect(() => {
    if (!queueIdParam) return;
    const targetId = parseInt(queueIdParam, 10);
    if (!targetId || isNaN(targetId)) return;

    // Check if this is a fresh deliberate notification click
    const isNewDeliberateClick = Boolean(
      deliberateClickToken && deliberateClickToken !== lastHandledClickRef.current
    );

    if (isNewDeliberateClick) {
      // Clear dismissal lock since this is a new intentional click
      dismissedQueueIdRef.current = null;
      lastHandledClickRef.current = deliberateClickToken;
    }

    // If this record was explicitly dismissed (via X or Close), do not reopen on background updates/polling
    if (dismissedQueueIdRef.current === targetId) {
      return;
    }

    // Highlight row if present in active queue (waiting for queue data to finish loading)
    if (!loading) {
      const activeIdx = sortedQueue.findIndex(e => e.queue_id === targetId);
      if (activeIdx !== -1) {
        const targetPage = Math.floor(activeIdx / rowsPerPage);
        if (page !== targetPage) {
          setPage(targetPage);
        }
        setTimeout(() => {
          highlightRecordElement(`queue-entry-${targetId}`);
        }, 350);
      } else {
        const scIdx = visibleSecondChanceQueue.findIndex(e => e.queue_id === targetId);
        if (scIdx !== -1) {
          setTimeout(() => {
            highlightRecordElement(`queue-second-chance-${targetId}`);
          }, 350);
        }
      }
    }

    // Open patient detail modal (for active, completed, or historical records)
    setSelectedQueueId(targetId);
    if (!lastHandledClickRef.current) {
      lastHandledClickRef.current = `initial-${targetId}`;
    }
  }, [queueIdParam, deliberateClickToken, loading, sortedQueue, visibleSecondChanceQueue, rowsPerPage, page]);

  // ── Table Columns (Sentence Case Headers) ─────────────────────────────────

  const columns: ColumnDef<QueueEntry>[] = [
    {
      key: 'queue_id', header: 'Queue ID', width: '90px',
      render: e => (
        <Box sx={{ display: 'inline-flex', px: 1.25, py: 0.25, bgcolor: 'var(--bg-secondary)', borderRadius: 1, fontSize: 12, fontWeight: 500, fontFamily: 'monospace', color: 'var(--text-secondary)' }}>
          #{e.queue_id}
        </Box>
      ),
    },
    {
      key: 'queue_number', header: 'Queue #', width: '80px',
      render: e => {
        const isHighlighted = highlightedQueueId === e.queue_id;
        const isServing = e.status === 'serving' || e.status === 'in_consultation';
        const isCalled  = e.status === 'called';

        let boxBg = '#eff6ff';
        let boxColor = '#2563eb';
        let boxBorder = 'none';

        if (isServing) {
          boxBg = '#d1fae5';
          boxColor = '#047857';
          boxBorder = '2px solid #059669';
        } else if (isCalled) {
          boxBg = '#fef3c7';
          boxColor = '#b45309';
          boxBorder = '2px solid #d97706';
        } else if (isHighlighted) {
          boxBg = '#dbeafe';
          boxColor = '#1d4ed8';
          boxBorder = '2px solid #2563eb';
        }

        return (
          <Box data-walkthrough="queue-col-number" sx={{
            width: 38, height: 38, borderRadius: 2,
            bgcolor: boxBg,
            border: boxBorder,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            transition: 'all 0.3s ease',
          }}>
            <Typography sx={{ fontWeight: 700, fontSize: 14, color: boxColor }}>{e.queue_number}</Typography>
          </Box>
        );
      },
    },
    {
      key: 'queue_category', header: 'Category', width: '130px',
      render: e => {
        const cfg = CATEGORY_CFG[e.queue_category] ?? CATEGORY_CFG.regular;
        const label = CATEGORY_LABEL[e.queue_category] ?? e.queue_category;
        const CatIcon = getCategoryHugeicon(e.queue_category);
        return (
          <Box data-walkthrough="queue-col-category" sx={{
            display: 'inline-flex', alignItems: 'center', gap: 0.6,
            px: 1.25, py: 0.35,
            bgcolor: cfg.bg, color: cfg.color,
            borderRadius: 1.5, fontSize: 11, fontWeight: 500,
            whiteSpace: 'nowrap',
          }}>
            <HugeiconsIcon icon={CatIcon} size={12} strokeWidth={2.2} />
            {label}
          </Box>
        );
      },
    },
    {
      key: 'patient', header: 'Patient',
      render: e => {
        const qDate   = e.queue_date ? new Date(e.queue_date).toISOString().split('T')[0] : '';
        const todayStr = new Date().toISOString().split('T')[0];
        const isCarry  = e.is_carry_over || (qDate && qDate < todayStr);
        const isActive = MAIN_STATUSES.includes(e.status);
        const isServing = e.status === 'serving' || e.status === 'in_consultation';

        // Check if RIG / GI candidate
        const bite = e.biteIncident;
        const isRigCandidate = Boolean(
          (bite && (bite.severity === 'severe' || bite.exposure_type === 'category_3' || bite.rig_decision_reason)) ||
          bite?.remarks?.toLowerCase().includes('rig') ||
          bite?.remarks?.toLowerCase().includes('gamma') ||
          bite?.remarks?.toLowerCase().includes(' gi ') ||
          e.check_in_notes?.toLowerCase().includes('rig') ||
          e.check_in_notes?.toLowerCase().includes('gamma') ||
          e.consultation_notes?.toLowerCase().includes('rig') ||
          e.consultation_notes?.toLowerCase().includes('gamma')
        );

        return (
          <Box data-walkthrough="queue-col-patient">
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
              <Typography sx={{ fontWeight: 600, fontSize: 13.5, color: 'var(--text-h)', lineHeight: 1.3 }}>
                {formatQueuePatientName(e.patient)}
              </Typography>

              {/* Active patient indicator */}
              {isServing && (
                <Box sx={{
                  display: 'inline-flex', alignItems: 'center', gap: 0.5,
                  px: 0.75, py: 0.15, bgcolor: '#dcfce7', color: '#15803d',
                  border: '1px solid #86efac', borderRadius: 1, fontSize: 10, fontWeight: 700,
                  letterSpacing: '0.02em', textTransform: 'uppercase',
                }}>
                  <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: '#16a34a' }} />
                  Active
                </Box>
              )}

              {/* RIG / GI injection candidate indicator */}
              {isRigCandidate && (
                <Box sx={{
                  display: 'inline-flex', alignItems: 'center', gap: 0.4,
                  px: 0.75, py: 0.15, bgcolor: '#fee2e2', color: '#b91c1c',
                  border: '1px solid #fca5a5', borderRadius: 1, fontSize: 10, fontWeight: 700,
                  letterSpacing: '0.01em',
                }}>
                  <HugeiconsIcon icon={InjectionIcon} size={11} strokeWidth={2.4} />
                  RIG / GI
                </Box>
              )}

              {isCarry && isActive && (
                <Box sx={{ px: 0.8, py: 0.15, bgcolor: '#fef3c7', color: '#92400e', borderRadius: 1, fontSize: 10, fontWeight: 600 }}>
                  Carried Over {qDate ? `(${new Date(qDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })})` : ''}
                </Box>
              )}
              {e.call_count > 0 && (
                <Box sx={{
                  px: 0.8, py: 0.15,
                  bgcolor: e.call_count >= 3 ? '#fee2e2' : '#f3e8ff',
                  color: e.call_count >= 3 ? '#b91c1c' : '#7e22ce',
                  border: e.call_count >= 3 ? '1px solid #fca5a5' : 'none',
                  borderRadius: 1, fontSize: 10, fontWeight: 600,
                }}>
                  No Response {Math.min(e.call_count, 3)}/3
                </Box>
              )}
            </Box>
            <Typography sx={{ fontSize: 11.5, color: 'var(--text-secondary)', mt: 0.35 }}>
              {e.patient.age}y · {e.patient.gender}
              {e.biteIncident && ` · ${e.biteIncident.case_number}`}
            </Typography>
          </Box>
        );
      },
    },
    {
      key: 'visit_type', header: 'Visit type', align: 'center',
      render: e => (
        <Box data-walkthrough="queue-col-visittype" sx={{ display: 'flex', justifyContent: 'center' }}>
          <Box sx={{ display: 'inline-flex', px: 1.5, py: 0.35, bgcolor: 'var(--bg-secondary)', borderRadius: 1.5, fontSize: 11.5, fontWeight: 500, color: 'var(--text)' }}>
            {VISIT_LABEL[e.visit_type] ?? e.visit_type}
          </Box>
        </Box>
      ),
    },
    {
      key: 'priority', header: 'Priority', align: 'center',
      render: e => {
        const cfg = PRIORITY_CFG[e.priority] ?? PRIORITY_CFG.normal;
        const isActive = MAIN_STATUSES.includes(e.status);
        const canEditPriority = isActive && !isRegistrationStaff;
        if (!canEditPriority) {
          return (
            <Box data-walkthrough="queue-col-priority" sx={{ display: 'flex', justifyContent: 'center' }}>
              <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, px: 1.25, py: 0.35, borderRadius: 1.5, bgcolor: cfg.bg, color: cfg.color, fontSize: 11.5, fontWeight: 500 }}>
                {e.priority === 'emergency' && <EmergencyIcon sx={{ fontSize: 13 }} />}
                {e.priority === 'urgent'    && <UrgentIcon    sx={{ fontSize: 13 }} />}
                {getPriorityDisplayLabel(e.priority, e.queue_category)}
              </Box>
            </Box>
          );
        }
        return (
          <Box data-walkthrough="queue-col-priority" sx={{ display: 'flex', justifyContent: 'center' }}>
            <FormControl size="small" variant="outlined">
              <Select
                value={e.priority}
                onChange={ev => handlePriorityChange(e, ev.target.value as 'normal' | 'urgent' | 'emergency')}
                renderValue={val => {
                  const c = PRIORITY_CFG[val] ?? PRIORITY_CFG.normal;
                  return (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: c.color, fontSize: 11.5, fontWeight: 500, fontFamily: 'inherit' }}>
                      {val === 'emergency' && <EmergencyIcon sx={{ fontSize: 13 }} />}
                      {val === 'urgent'    && <UrgentIcon    sx={{ fontSize: 13 }} />}
                      {getPriorityDisplayLabel(val, e.queue_category)}
                    </Box>
                  );
                }}
                sx={{
                  fontSize: 11.5, fontFamily: 'inherit', fontWeight: 500,
                  bgcolor: cfg.bg, color: cfg.color,
                  borderRadius: 1.5, minWidth: 105,
                  '& .MuiOutlinedInput-notchedOutline': { borderColor: 'transparent' },
                  '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: cfg.color },
                  '& .MuiSelect-select': { py: 0.35, px: 1.25, fontFamily: 'inherit' },
                }}
                MenuProps={{ slotProps: { paper: { sx: { '& .MuiMenuItem-root': { fontFamily: 'inherit', fontSize: 12.5 } } } } }}
              >
                <MenuItem value="normal">Normal</MenuItem>
                <MenuItem value="urgent">{['priority', 'pregnant', 'senior_citizen', 'pwd'].includes(e.queue_category) ? 'Priority' : 'Urgent'}</MenuItem>
                <MenuItem value="emergency">Emergency</MenuItem>
              </Select>
            </FormControl>
          </Box>
        );
      },
    },
    {
      key: 'status', header: 'Status', align: 'center',
      render: e => {
        const cfg = isRegistrationStaff
          ? getRegistrationStatusDisplay(e)
          : (STATUS_CFG[e.status] ?? STATUS_CFG.cancelled);
        return (
          <Box data-walkthrough="queue-col-status" sx={{ display: 'flex', justifyContent: 'center' }}>
            <Box sx={{ display: 'inline-flex', px: 1.5, py: 0.35, bgcolor: cfg.bg, color: cfg.color, borderRadius: 1.5, fontSize: 11.5, fontWeight: 500 }}>
              {cfg.label}
            </Box>
          </Box>
        );
      },
    },
    {
      key: 'attended_by', header: 'Attended by', align: 'center', width: '135px',
      render: e => {
        const staff = e.servedBy || e.handledBy || (e as any).served_by_user || (e as any).handled_by_user;
        const stationName = e.station?.name ? e.station.name.replace('Station ', 'St. ') : '';
        if (!staff?.name) {
          return <Typography sx={{ fontSize: 12, color: 'var(--text-secondary)' }}>—</Typography>;
        }
        return (
          <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 0.25 }}>
            <Typography sx={{ fontSize: 12, fontWeight: 600, color: 'var(--text-h)', lineHeight: 1.2 }}>
              {staff.name}
            </Typography>
            {staff.professional_license_no && (
              <Typography sx={{ fontSize: 10, color: '#0284c7', fontWeight: 600, lineHeight: 1.1 }}>
                PRC: {staff.professional_license_no}
              </Typography>
            )}
            {stationName && (
              <Typography sx={{ fontSize: 10.5, color: '#0f766e', fontWeight: 500, lineHeight: 1.1 }}>
                {stationName}
              </Typography>
            )}
          </Box>
        );
      },
    },
    {
      key: 'wait_time', header: 'Wait time', align: 'center',
      render: e => {
        const active = MAIN_STATUSES.includes(e.status);
        return active
          ? <Box data-walkthrough="queue-col-waittime" sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.5 }}>
              <WaitIcon sx={{ fontSize: 13, color: 'var(--text-secondary)' }} />
              <Typography sx={{ fontSize: 12, color: 'var(--text-secondary)' }}>{waitTime(e.checked_in_at)}</Typography>
            </Box>
          : <Box data-walkthrough="queue-col-waittime" sx={{ display: 'flex', justifyContent: 'center' }}><Typography sx={{ fontSize: 12, color: 'var(--text-secondary)' }}>—</Typography></Box>;
      },
    },
    {
      key: 'view', header: 'Record', align: 'center' as const, width: '85px',
      render: e => (
        <Box sx={{ display: 'flex', justifyContent: 'center' }}>
          <Tooltip title="View Patient Details & Forms">
            <button
              data-walkthrough="queue-col-record"
              onClick={() => {
                dismissedQueueIdRef.current = null;
                setSelectedQueueId(e.queue_id);
              }}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 4,
                padding: '4px 10px', background: '#ecfdf5', border: '1px solid #a7f3d0',
                borderRadius: 6, color: '#059669', fontSize: 12, fontWeight: 500,
                cursor: 'pointer', fontFamily: 'inherit', transition: 'all 0.15s ease',
              }}
              onMouseEnter={el => { (el.currentTarget as HTMLElement).style.background = '#d1fae5'; }}
              onMouseLeave={el => { (el.currentTarget as HTMLElement).style.background = '#ecfdf5'; }}
            >
              Record <HugeiconsIcon icon={ArrowUpRight01Icon} size={12} strokeWidth={2.2} />
            </button>
          </Tooltip>
        </Box>
      ),
    },
    {
      key: 'queue_actions', header: 'Queue actions', align: 'center',
      render: e => {
        const isWaiting = e.status === 'waiting';
        const isCalled  = e.status === 'called';
        const isServing = e.status === 'serving' || e.status === 'in_consultation';
        const isSecondChance = e.status === 'second_chance' || e.status === 'final_recall';
        const isActive  = MAIN_STATUSES.includes(e.status);
        const isDone    = ['completed', 'cancelled', 'absent'].includes(e.status);
        const canCancelOrTrash = !isAdmin && !isTriageDoctor && !isTreatmentNurse;
        const hasActions = (isWaiting || isCalled) || isSecondChance || (canCancelOrTrash && isActive) || (canCancelOrTrash && !isServing && !isDone);

        if (!hasActions) {
          return (
            <Box data-walkthrough="queue-col-actions" sx={{ display: 'flex', justifyContent: 'center' }}>
              <Typography sx={{ fontSize: 12, color: 'var(--text-secondary)', px: 0.5 }}>—</Typography>
            </Box>
          );
        }

        return (
          <Box data-walkthrough="queue-col-actions" sx={{ display: 'flex', gap: 0.75, justifyContent: 'center', alignItems: 'center' }}>

            {/* No Response / Second Chance — waiting or called */}
            {(isWaiting || isCalled) && (
              <Tooltip title={e.call_count >= 2 ? "No Response (3/3) — Mark Requires Registration Check-in" : `No Response (${e.call_count + 1}/3) — Move to Second Chance`}>
                <IconButton data-walkthrough="queue-action-no-response" size="small" onClick={() => setNoRespTarget(e)}
                  sx={actionBtn('#9333ea', '#faf5ff', '#e9d5ff', '#f3e8ff', '#d8b4fe', '#7e22ce')}>
                  <HugeiconsIcon icon={UserBlock01Icon} size={16} strokeWidth={2} />
                </IconButton>
              </Tooltip>
            )}

            {/* Return to Queue — second chance or final recall (if filtered) */}
            {isSecondChance && (
              <Tooltip title={e.call_count >= 3 ? "Patient did not respond 3 times. Please return to Registration for check-in." : "Return to Waiting Queue"}>
                <span>
                  <IconButton data-walkthrough="queue-action-return" size="small" onClick={() => setReturnTarget(e)}
                    disabled={e.call_count >= 3}
                    sx={actionBtn('#059669', '#ecfdf5', '#a7f3d0', '#d1fae5', '#6ee7b7', '#047857')}>
                    <HugeiconsIcon icon={ArrowTurnBackwardIcon} size={16} strokeWidth={2} />
                  </IconButton>
                </span>
              </Tooltip>
            )}

            {/* Recall — second chance or final recall (if filtered) */}
            {isSecondChance && (() => {
              const recallStationEnabled = TRIAGE_VISIT_TYPES.includes(e.visit_type) ? triageEnabled : treatmentEnabled;
              return (
                <Tooltip title={!recallStationEnabled ? 'Station module is disabled for this clinic.' : (e.call_count >= 3 ? 'Patient did not respond 3 times. Please return to Registration for check-in.' : 'Recall Patient')}>
                  <span>
                    <IconButton data-walkthrough="queue-action-recall" size="small" onClick={() => setRecallTarget(e)}
                      disabled={e.call_count >= 3 || !recallStationEnabled}
                      sx={actionBtn('#ea580c', '#fff7ed', '#fed7aa', '#ffedd5', '#fdba74', '#c2410c')}>
                      <HugeiconsIcon icon={Call02Icon} size={16} strokeWidth={2} />
                    </IconButton>
                  </span>
                </Tooltip>
              );
            })()}

            {/* Cancel — any active */}
            {canCancelOrTrash && isActive && (
              <Tooltip title="Cancel Queue Entry">
                <IconButton data-walkthrough="queue-action-cancel" size="small" onClick={() => setCancelTarget(e)}
                  sx={actionBtn('#dc2626', '#fef2f2', '#fecaca', '#fee2e2', '#fca5a5', '#b91c1c')}>
                  <HugeiconsIcon icon={CancelCircleIcon} size={16} strokeWidth={2} />
                </IconButton>
              </Tooltip>
            )}

            {/* Trash — not serving/in-consultation */}
            {canCancelOrTrash && !isServing && !isDone && (
              <Tooltip title="Move to Trash">
                <IconButton data-walkthrough="queue-action-trash" size="small" onClick={() => setTrashTarget(e)}
                  sx={actionBtn('#64748b', '#f8fafc', '#e2e8f0', '#fee2e2', '#fca5a5', '#dc2626')}>
                  <HugeiconsIcon icon={Delete02Icon} size={16} strokeWidth={2} />
                </IconButton>
              </Tooltip>
            )}
          </Box>
        );
      },
    },
  ];

  const visibleColumns = columns.filter(column =>
    !['queue_id', 'attended_by'].includes(column.key) &&
    (!isRegistrationStaff || column.key !== 'queue_actions')
  );

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <Box sx={{ px: { xs: 1.5, sm: 3 } }}>

      {/* ── 1. Compact Header Row (<= 60px tall) ── */}
      <Box data-walkthrough="queue-header" sx={{ mb: 2, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1.5, minHeight: 44 }}>
        <Box>
          <Typography
            component="h1"
            sx={{
              fontSize: '22px',
              fontWeight: 600,
              lineHeight: 1.25,
              letterSpacing: '-0.5px',
              color: 'var(--text-h, #111827)',
              mb: 0.5,
            }}
          >
            {pageTitle}
          </Typography>
          {/* Breadcrumb */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              marginTop: '8px',
              fontSize: '13px',
            }}
          >
            <button
              onClick={() => navigate(ROUTES.DASHBOARD)}
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                color: '#3b82f6',
                fontSize: '13px',
                fontFamily: 'inherit',
                cursor: 'pointer',
              }}
            >
              Dashboard
            </button>
            <span style={{ color: '#9ca3af' }}>›</span>
            <span style={{ color: '#6b7280' }}>Treatment Queues</span>
            <span style={{ color: '#9ca3af' }}>›</span>
            <span style={{ color: '#6b7280' }}>Station 1: New & Day 0</span>
          </div>
        </Box>

        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          {loading && <CircularProgress size={16} sx={{ color: '#10b981' }} />}

          {/* Queue Display */}
          <Tooltip title="Open Queue Display (Full Screen)">
            <button data-walkthrough="queue-display-btn"
              onClick={() => window.open('/queue/display', '_blank', 'width=1280,height=720')}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                padding: '6px 12px', borderRadius: 8,
                background: 'linear-gradient(135deg, #0d9488 0%, #0f766e 100%)',
                color: '#fff', border: 'none', cursor: 'pointer',
                fontSize: 12.5, fontWeight: 500, fontFamily: 'inherit',
                boxShadow: '0 2px 6px rgba(13,148,136,0.25)', whiteSpace: 'nowrap',
              }}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>
              </svg>
              Queue Display
            </button>
          </Tooltip>

          {/* Patient Consultation History Lookup (Doctor / Triage / Admin) */}
          {(isTriageDoctor || user?.role === 'admin') && (
            <Tooltip title="Search Returning Patient Consultation History">
              <button
                data-walkthrough="queue-patient-history-btn"
                onClick={() => setShowHistoryLookup(true)}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  padding: '6px 12px', borderRadius: 8,
                  background: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
                  color: '#fff', border: 'none', cursor: 'pointer',
                  fontSize: 12.5, fontWeight: 500, fontFamily: 'inherit',
                  boxShadow: '0 2px 6px rgba(5,150,105,0.25)', whiteSpace: 'nowrap',
                }}
              >
                <HugeiconsIcon icon={Clock01Icon} size={14} strokeWidth={2.2} />
                Patient History
              </button>
            </Tooltip>
          )}


          <Tooltip title="Refresh">
            <span>
              <IconButton data-walkthrough="queue-refresh-btn" size="small" onClick={reload} disabled={loading}><RefreshIcon sx={{ fontSize: 18 }} /></IconButton>
            </span>
          </Tooltip>
        </Stack>
      </Box>

      {(!registrationEnabled || !triageEnabled || !treatmentEnabled) && (
        <Alert severity="warning" sx={{ mb: 2, borderRadius: 2 }}>
          <strong>Station Capability Notice:</strong>{' '}
          {[
            !registrationEnabled && 'Registration disabled',
            !triageEnabled && 'Triage disabled',
            !treatmentEnabled && 'Treatment disabled',
          ].filter(Boolean).join(' • ')}
          . New queue call/serve actions for disabled stations are blocked while existing tickets and queue history remain visible.
        </Alert>
      )}

      {/* ── 2. KPI Strip (Waiting, Called, Serving, Completed, Total Today) ── */}
      <Box data-walkthrough="queue-kpi-strip"><QueueKPIStrip stats={stationStats} onWaitingClick={handleWaitingClick} /></Box>

      {/* ── 3. Condensed Vaccine Stock Strip ── */}
      {stationMode !== 'follow_up' && (
        <Box data-walkthrough="queue-vaccine-availability">
          <StockLevelIndicator variant="strip" collapsible showLegend={false} />
        </Box>
      )}

      {/* ── 4. Slim Inline Secondary Counters Row ── */}
      <SecondaryCountersRow stats={stationStats} />

      {/* ── 5. Next Patient Banner (if active) ── */}
      {/* Render whenever there is a next waiting patient OR a currently called patient.
          The Skip button lives here and must remain visible even when the queue has no
          further waiting patients so staff can still skip the currently-called patient. */}
      {!isRegistrationStaff && user?.role !== 'admin' && (roleScopedNextEntry || calledEntry) && (() => {
        const bannerEntry = roleScopedNextEntry ?? calledEntry!;
        const entryStationEnabled = TRIAGE_VISIT_TYPES.includes(bannerEntry.visit_type)
          ? triageEnabled
          : treatmentEnabled;
        return (
          <Box sx={{ mb: 2 }}>
            <NextPatientBanner
              entry={bannerEntry}
              calledEntry={calledEntry}
              onSkip={
                // All clinical staff (including triage doctors and treatment nurses) get Skip.
                // Only registration staff and admins are excluded.
                !isRegistrationStaff
                  ? () => { if (calledEntry) handleSkip(calledEntry); }
                  : undefined
              }
              showActions={(isTriageDoctor || !isRegistrationStaff) && entryStationEnabled}
            />
          </Box>
        );
      })()}

      {/* ── 6. Main Queue Table (Actionable section directly accessible!) ── */}
      <Paper
        id="queue-table-container" data-walkthrough="queue-table" data-tour="registration-queue-table"
        elevation={0}
        sx={{
          border: isDark ? '1px solid rgba(16, 185, 129, 0.25)' : '1px solid var(--border-glow, #e2e8f0)',
          borderRadius: 3,
          overflow: 'hidden',
          bgcolor: isDark ? '#111827' : '#ffffff',
          p: { xs: 2, sm: 3 },
          mb: 3,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2, flexWrap: 'wrap', gap: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1 }}>
            <Typography data-walkthrough="queue-table-title" sx={{ fontFamily: "'Poppins', sans-serif", fontWeight: 700, fontSize: 16, color: isDark ? '#ffffff' : 'var(--text-h)' }}>
              {queueSectionTitle}
            </Typography>
            <Typography sx={{ fontFamily: "'Poppins', sans-serif", fontSize: 13, color: isDark ? '#94a3b8' : 'var(--text-secondary)', fontWeight: 500 }}>
              ({stationStats.waiting} patients waiting)
            </Typography>
          </Box>
          {visibleSecondChanceQueue.length > 0 && (
            <Box
              onClick={() => document.getElementById('second-chance-panel')?.scrollIntoView({ behavior: 'smooth' })}
              sx={{
                display: 'inline-flex', alignItems: 'center', gap: 0.75,
                px: 1.25, py: 0.3,
                bgcolor: isDark ? 'rgba(16, 185, 129, 0.15)' : '#ecfdf5',
                color: isDark ? '#34d399' : '#059669',
                border: isDark ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid #a7f3d0',
                borderRadius: 1.5,
                fontSize: 11.5, fontWeight: 500, fontFamily: "'Poppins', sans-serif",
                cursor: 'pointer', transition: 'all 0.15s ease',
                '&:hover': {
                  bgcolor: isDark ? 'rgba(16, 185, 129, 0.25)' : '#d1fae5',
                  borderColor: isDark ? '#10b981' : '#6ee7b7',
                },
              }}
            >
              <HugeiconsIcon icon={ArrowTurnBackwardIcon} size={12} strokeWidth={2} />
              {visibleSecondChanceQueue.length} in Second Chance Queue
            </Box>
          )}
        </Box>

        <Box sx={{ mb: 1.5 }} data-walkthrough="queue-filter-bar" data-tour="queue-filter-bar">
          <QueueFilterBar
            search={search}
            onSearchChange={v => { setSearch(v); setPage(0); }}
            statusFilter={statusFilter}
            onStatusChange={v => { setStatusFilter(v); setPage(0); }}
            categoryFilter={categoryFilter}
            onCategoryChange={v => { setCategoryFilter(v); setPage(0); }}
            visitTypeFilter={visitTypeFilter}
            onVisitTypeChange={v => { setVisitTypeFilter(v); setPage(0); }}
            lockedVisitTypeLabel={
              isTriageDoctor
                ? undefined  // Triage Doctor has no nurse-station lock — they see all triage visit types
                : stationMode === 'intake' ? 'Station 1 · Day 0 / new episode'
                : stationMode === 'follow_up' ? 'Station 2 · Follow-ups only'
                : undefined
            }
            simplifiedStatus={true}
            hideCompletedStatus={!isTriageDoctor && stationMode === 'intake'}
            onClear={() => {
              setSearch('');
              setStatusFilter('');
              setCategoryFilter('');
              // Triage doctors reset to no filter (their scope is role-based, not station-based)
              setVisitTypeFilter(
                isTriageDoctor ? '' :
                stationMode === 'intake' ? 'intake' :
                stationMode === 'follow_up' ? 'follow_up_station' : ''
              );
              setPage(0);
            }}
          />
        </Box>

        <DataTable
          columns={visibleColumns}
          rows={paginated}
          loading={loading}
          skeletonRows={rowsPerPage}
          rowKey={e => e.queue_id}
          rowId={e => `queue-entry-${e.queue_id}`}
          rowBg={e => {
            if (e.status === 'serving' || e.status === 'in_consultation') return 'rgba(236, 253, 245, 0.75)';
            if (e.status === 'called') return 'rgba(255, 251, 235, 0.85)';
            return undefined;
          }}
          emptyIcon={<WaitIcon sx={{ fontSize: 28, color: 'var(--text-secondary)' }} />}
          emptyTitle={
            statusFilter
              ? `No ${
                  statusFilter === 'cancelled_or_absent'
                    ? 'Cancelled / Absent'
                    : STATUS_CFG[statusFilter as keyof typeof STATUS_CFG]?.label ?? statusFilter
                } patients`
              : 'Queue is empty'
          }
          emptySubtitle="Patients added by registration will appear here"
        />

        <TablePager
          count={sortedQueue.length}
          page={page}
          rowsPerPage={rowsPerPage}
          onPageChange={setPage}
          onRowsPerPageChange={n => { setRowsPerPage(n); setPage(0); }}
        />
      </Paper>

      {/* ── 7. Second Chance Queue (Middle) ── */}
      {!isRegistrationStaff && (
        <Box data-walkthrough="second-chance-panel">
          <SecondChanceQueuePanel
            entries={visibleSecondChanceQueue}
            loading={loading || actionPending}
            onRecall={e => setRecallTarget(e)}
            onReturnToQueue={handleReturnToQueue}
            onAbsent={e => setAbsentTarget(e)}
            canManage={!isRegistrationStaff}
          />
        </Box>
      )}

      {/* ── 8. Today's Queue Progress (Bottom) ── */}
      <Box data-walkthrough="queue-progress-bar">
        <QueueProgressBar stats={stationStats} />
      </Box>

      {isTreatmentNurse && (
        <TreatmentCompletedPanel
          entries={completedTreatmentEntries}
          loading={loading}
        />
      )}

      {/* ── Confirmation Dialogs ── */}

      {serveTarget && (
        <ConfirmationDialog variant="confirm" title="Patient Responded"
          message={<><strong>#{serveTarget.queue_number} · {serveTarget.patient.name}</strong> has responded. Start serving?</>}
          confirmLabel="Yes, Start Serving" cancelLabel="Cancel"
          onConfirm={() => { handleServe(serveTarget); setServeTarget(null); }}
          onCancel={() => setServeTarget(null)} />
      )}

      {noRespTarget && (
        <ConfirmationDialog
          variant={noRespTarget.call_count >= 2 ? "danger" : "confirm"}
          title={noRespTarget.call_count >= 2 ? "No Response (3/3)" : `No Response (${noRespTarget.call_count + 1}/3)`}
          message={
            noRespTarget.call_count >= 2 ? (
              <>
                <strong>#{noRespTarget.queue_number} · {noRespTarget.patient.name}</strong> did not respond 3 times.
                <br /><br />
                This will mark them as <strong>Requires Registration Check-in</strong> and remove them from active queues. The patient must return to Registration to check in again.
              </>
            ) : (
              <>
                Move <strong>#{noRespTarget.queue_number} · {noRespTarget.patient.name}</strong> to Second Chance Queue and continue with next patient?
              </>
            )
          }
          confirmLabel={noRespTarget.call_count >= 2 ? "Mark Requires Check-in" : "Move to Second Chance"}
          cancelLabel="Go Back"
          onConfirm={() => { handleNoResponse(noRespTarget); setNoRespTarget(null); }}
          onCancel={() => setNoRespTarget(null)} />
      )}

      {returnTarget && (
        <ConfirmationDialog variant="confirm" title="Return to Queue"
          message={<>Return <strong>#{returnTarget.queue_number} · {returnTarget.patient.name}</strong> to the waiting queue?</>}
          confirmLabel="Return to Queue" cancelLabel="Cancel"
          onConfirm={() => { handleReturnToQueue(returnTarget); setReturnTarget(null); }}
          onCancel={() => setReturnTarget(null)} />
      )}

      {recallTarget && (
        <ConfirmationDialog variant="confirm"
          title={recallTarget.status === 'final_recall' ? 'Final Recall' : 'Recall Patient'}
          message={<>Recall <strong>#{recallTarget.queue_number} · {recallTarget.patient.name}</strong>{recallTarget.status === 'final_recall' ? ' — this is their FINAL opportunity' : ' from the Second Chance Queue'}?</>}
          confirmLabel="Recall Now" cancelLabel="Go Back"
          onConfirm={() => { handleRecall(recallTarget); setRecallTarget(null); }}
          onCancel={() => setRecallTarget(null)} />
      )}

      {absentTarget && (
        <ConfirmationDialog variant="danger" title="Mark as Absent"
          message={<>Mark <strong>#{absentTarget.queue_number} · {absentTarget.patient.name}</strong> as <strong>Absent</strong>? This is their final recall and they will be removed from active queues.</>}
          confirmLabel="Mark Absent" cancelLabel="Go Back"
          onConfirm={() => { handleAbsent(absentTarget); setAbsentTarget(null); }}
          onCancel={() => setAbsentTarget(null)} />
      )}

      {cancelTarget && (
        <ConfirmationDialog variant="danger" title="Cancel Queue Entry"
          message={<>Remove <strong>#{cancelTarget.queue_number} · {cancelTarget.patient.name}</strong> from the queue?</>}
          confirmLabel="Yes, Cancel" cancelLabel="Go Back"
          onConfirm={() => { handleCancel(cancelTarget); setCancelTarget(null); }}
          onCancel={() => setCancelTarget(null)} />
      )}

      {trashTarget && (
        <ConfirmationDialog variant="danger" title="Move to Trash"
          message={<>Move <strong>#{trashTarget.queue_number} · {trashTarget.patient.name}</strong> to trash? You can restore it later.</>}
          confirmLabel="Move to Trash" cancelLabel="Go Back"
          onConfirm={() => { handleTrash(trashTarget); setTrashTarget(null); }}
          onCancel={() => setTrashTarget(null)} />
      )}

      <CompleteDialog
        open={!!completeTarget}
        entry={completeTarget}
        onClose={() => setCompleteTarget(null)}
        onDone={() => {
          reload();
          setSuccessModal({
            open: true,
            title: isTriageDoctor ? 'Transferred to Treatment' : isTreatmentNurse ? 'Treatment Completed' : 'Consultation Completed',
            message: isTriageDoctor ? 'Patient has been transferred to the treatment queue.' : isTreatmentNurse ? 'Treatment vaccination completed.' : 'Consultation completed successfully.',
          });
        }}
        mode={isTriageDoctor ? 'transfer' : isTreatmentNurse ? 'treatment' : 'complete'}
      />

      <TrashBinModal
        open={showTrashBin}
        onClose={() => setShowTrashBin(false)}
        onRestored={() => {
          reload();
          setSuccessModal({
            open: true,
            title: 'Entry Restored',
            message: 'Queue entry has been restored from the trash.',
          });
        }}
      />

      {/* Success Modal */}
      {successModal && (
        <ConfirmationDialog
          variant="success"
          title={successModal.title}
          message={successModal.message}
          confirmLabel="OK"
          hideCancel
          onConfirm={() => setSuccessModal(null)}
        />
      )}

      {/* Queue Patient Details & Clinical Forms Modal */}
      {selectedQueueId && (
        <QueuePatientDetailModal
          open={Boolean(selectedQueueId)}
          queueId={selectedQueueId}
          onClose={handleClosePatientModal}
          onSaved={() => {
            reload();
            handleClosePatientModal();
          }}
        />
      )}

      {/* Quick Patient Consultation History Lookup Modal (Triage / Doctor) */}
      <PatientHistoryLookupModal
        open={showHistoryLookup}
        onClose={() => setShowHistoryLookup(false)}
      />

      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={() => setSnackbar(s => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert severity={snackbar.severity} variant="filled" onClose={() => setSnackbar(s => ({ ...s, open: false }))}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}


// ── Action button style helper ─────────────────────────────────────────────
function actionBtn(
  color: string, bg: string, border: string,
  hoverBg: string, hoverBorder: string, hoverColor: string,
) {
  return {
    color, bgcolor: bg,
    border: `1px solid ${border}`,
    borderRadius: '8px', width: 32, height: 32,
    transition: 'all 0.15s ease',
    '&:hover': {
      bgcolor: hoverBg, borderColor: hoverBorder, color: hoverColor,
      transform: 'translateY(-1px)',
      boxShadow: `0 2px 5px ${color}30`,
    },
  } as const;
}
