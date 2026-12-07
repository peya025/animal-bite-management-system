import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../../shared/contexts/AuthContext';
import { useClinicModuleConfig } from '../../../hooks/useClinicModuleConfig';
import { ROUTES } from '../../../shared/config/routes';
import { highlightRecordElement } from '../../../shared/utils/notificationNavigation';
import {
  Box,
  Paper,
  Typography,
  Button,
  Chip,
  TextField,
  InputAdornment,
  MenuItem,
  Select,
  FormControl,
  InputLabel,
  Snackbar,
  Alert,
  Tooltip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  RadioGroup,
  FormControlLabel,
  Radio,
  Stack,
  useTheme,
  Checkbox,
} from '@mui/material';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Medicine01Icon,
  Calendar03Icon,
  SmartPhone01Icon,
  AlertCircleIcon,
  FlashIcon,
  Megaphone01Icon,
  Mail01Icon,
  Notification01Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Search01Icon,
  RefreshIcon,
  UserMultiple02Icon,
  MailSend01Icon,
  ViewIcon,
  PrinterIcon,
} from '@hugeicons/core-free-icons';
import api from '../../../services/api';
import { TablePager } from '../../../components/data-display';
import TagoloanTreatmentCardModal from '../components/TagoloanTreatmentCardModal';
import BatchTreatmentCardPrintModal, { type BatchCardItem } from '../components/BatchTreatmentCardPrintModal';
import VaccinationRecordForm from '../components/VaccinationRecordForm';
import { ConfirmationDialog } from '../../../components/feedback';

interface PepDose {
  dose_number: number;
  label: string;
  status: 'completed' | 'due_today' | 'scheduled' | 'missed' | 'pending' | 'cancelled';
  administered_date?: string | null;
  vaccine_brand?: string;
  route?: string;
  site?: string;
  administered_by?: string;
  scheduled_date?: string;
  appointment_id?: number;
  reminder_sent_count?: number;
  last_reminded_at?: string;
  is_booster?: boolean;
  episode_number?: number;
}

interface PatientJourney {
  patient_id: number;
  patient_number: string;
  full_name: string;
  age?: number;
  gender?: string;
  contact_number?: string;
  email?: string;
  channel: 'walk_in' | 'online';
  compliance_status: 'on_track' | 'due_today' | 'overdue_missed' | 'completed' | 'awaiting_triage';
  max_dose_done: number;
  bite_incident?: {
    bite_id: number;
    status?: string;
    episode_number?: number;
    episode_type?: string;
    total_episodes?: number;
    plan_type?: string | null;
    bite_date: string;
    category: string;
    animal_type: string;
    body_part: string;
  } | null;
  doses: PepDose[];
  next_appointment?: {
    appointment_id: number;
    appointment_type?: string;
    status?: string;
    dose_number: number | null;
    label: string;
    scheduled_date: string;
    scheduled_date_formatted: string;
    time_slot?: string;
    is_today: boolean;
    is_missed: boolean;
    late_days: number;
    reminder_sent_count: number;
    last_reminded_at?: string | null;
  } | null;
}

interface JourneyKPI {
  total_patients: number;
  on_track: number;
  due_today: number;
  overdue_missed: number;
  completed: number;
  awaiting_triage: number;
  walk_in_count: number;
  online_count: number;
}

export default function VaccinationSchedulePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { isTreatmentModuleEnabled } = useClinicModuleConfig();
  const treatmentEnabled = isTreatmentModuleEnabled();
  const isTriageDoctor = user?.role === 'triage';
  const isNurse = user?.role === 'treatment' || Boolean(user?.is_nursing) || Boolean(user?.is_solo_nurse) || Boolean(user?.roles?.some((r: any) => r.slug === 'intake_nurse' || r.slug === 'follow_up_nurse'));
  const canRecordDose = treatmentEnabled && !isTriageDoctor && !isNurse && (user?.role === 'admin' || user?.role === 'developer');
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const [loading, setLoading] = useState(true);
  const [patients, setPatients] = useState<PatientJourney[]>([]);
  const [kpi, setKpi] = useState<JourneyKPI>({
    total_patients: 0,
    on_track: 0,
    due_today: 0,
    overdue_missed: 0,
    completed: 0,
    awaiting_triage: 0,
    walk_in_count: 0,
    online_count: 0,
  });

  // URL query params for notification deep-linking
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();

  const targetPatientId = searchParams.get('patient_id') ? Number(searchParams.get('patient_id')) : null;
  const targetAppointmentId = searchParams.get('appointment_id') ? Number(searchParams.get('appointment_id')) : null;
  const targetDose = searchParams.get('dose');
  const statusContext = searchParams.get('status_context');

  const [recordNotFoundDialog, setRecordNotFoundDialog] = useState(false);
  const [statusChangeMessage, setStatusChangeMessage] = useState<string | null>(null);

  // Pagination
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [totalCount, setTotalCount] = useState(0);

  // Filters & Tabs
  const [activeTab, setActiveTab] = useState<'matrix' | 'today' | 'online' | 'missed'>(() => {
    const tabFromUrl = searchParams.get('tab');
    if (tabFromUrl && ['matrix', 'today', 'online', 'missed'].includes(tabFromUrl)) {
      return tabFromUrl as any;
    }
    return 'matrix';
  });
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState<'all' | 'walk_in' | 'online'>('all');
  const [doseFilter, setDoseFilter] = useState<'all' | 'Day 0' | 'Day 3' | 'Day 7' | 'Booster' | 'Booster 1' | 'Booster 2'>('all'); // 8.3

  // Debounce search input by 300ms
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(0);
    }, 300);
    return () => clearTimeout(handler);
  }, [search]);

  // Sync tab from URL query params (supports same-page notification clicks & refresh)
  useEffect(() => {
    const tabFromUrl = searchParams.get('tab');
    if (tabFromUrl && ['matrix', 'today', 'online', 'missed'].includes(tabFromUrl)) {
      setActiveTab(tabFromUrl as any);
    }
  }, [searchParams]);

  // Treatment Card Modal
  const [cardModalOpen, setCardModalOpen] = useState(false);
  const [selectedPatientId, setSelectedPatientId] = useState<number | null>(null);
  const [selectedBiteId, setSelectedBiteId] = useState<number | null>(null);

  // Batch Treatment Card Print Modal (2 cards per bondpaper)
  const [selectedPatientsForPrint, setSelectedPatientsForPrint] = useState<BatchCardItem[]>([]);
  const [batchPrintOpen, setBatchPrintOpen] = useState(false);

  const isPatientSelected = (patientId: number) =>
    selectedPatientsForPrint.some((p) => p.patientId === patientId);

  const handleTogglePatient = (patient: PatientJourney) => {
    setSelectedPatientsForPrint((prev) => {
      if (prev.some((p) => p.patientId === patient.patient_id)) {
        return prev.filter((p) => p.patientId !== patient.patient_id);
      }
      return [
        ...prev,
        {
          patientId: patient.patient_id,
          biteId: patient.bite_incident?.bite_id || null,
          name: patient.full_name,
        },
      ];
    });
  };

  const handleSelectAllOnPage = (displayedList: PatientJourney[]) => {
    const allCurrentSelected = displayedList.length > 0 && displayedList.every((p) =>
      selectedPatientsForPrint.some((sp) => sp.patientId === p.patient_id)
    );

    if (allCurrentSelected) {
      const pageIds = new Set(displayedList.map((p) => p.patient_id));
      setSelectedPatientsForPrint((prev) => prev.filter((p) => !pageIds.has(p.patientId)));
    } else {
      const newItems = displayedList
        .filter((p) => !selectedPatientsForPrint.some((sp) => sp.patientId === p.patient_id))
        .map((p) => ({
          patientId: p.patient_id,
          biteId: p.bite_incident?.bite_id || null,
          name: p.full_name,
        }));
      setSelectedPatientsForPrint((prev) => [...prev, ...newItems]);
    }
  };

  // Form 3 Vaccination Record Modal
  const [showRecordForm, setShowRecordForm] = useState(false);
  const [selectedRecordPatient, setSelectedRecordPatient] = useState<PatientJourney | null>(null);

  // Single Recall Dialog
  const [recallTarget, setRecallTarget] = useState<PatientJourney | null>(null);
  const [recallChannel, setRecallChannel] = useState<'all' | 'sms' | 'email' | 'in_app'>('all');
  const [recallMessage, setRecallMessage] = useState('');
  const [sendingRecall, setSendingRecall] = useState(false);
  const [channels, setChannels] = useState({ sms: false, email: false, in_app: true });
  const [preferences, setPreferences] = useState({ sms: true, email: true });
  const [isDefaultPreferences, setIsDefaultPreferences] = useState(true);
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [savingPreferences, setSavingPreferences] = useState(false);
  const [messagingLoaded, setMessagingLoaded] = useState(false);
  const [deliveryHistory, setDeliveryHistory] = useState<Array<{ id: number; channel: string; delivery_status: string; created_at: string; sms_estimate?: { segments: number; encoding: string }; delivery?: { id: number; error_code?: string } }>>([]);

  useEffect(() => {
    api.get('/messaging/channels').then(res => setChannels(res.data)).catch(() => {});
  }, []);

  useEffect(() => {
    const id = recallTarget?.next_appointment?.appointment_id;
    setConsentConfirmed(false);
    setMessagingLoaded(false);
    setDeliveryHistory([]);
    if (!id) return;
    let active = true;
    Promise.all([api.get(`/appointments/${id}/messaging`), api.get(`/appointments/${id}/reminders`)])
      .then(([settings, history]) => {
        if (!active) return;
        setChannels(settings.data.channels);
        setPreferences({ sms: Boolean(settings.data.preferences?.sms), email: Boolean(settings.data.preferences?.email) });
        setIsDefaultPreferences(Boolean(settings.data.preferences?.is_default));
        setDeliveryHistory(history.data.logs.data);
        setMessagingLoaded(true);
      }).catch(() => { if (active) setFeedback({ message: 'Could not load messaging preferences and history.', severity: 'error' }); });
    return () => { active = false; };
  }, [recallTarget?.next_appointment?.appointment_id]);

  const savePreferences = async () => {
    const id = recallTarget?.next_appointment?.appointment_id;
    if (!id || !consentConfirmed) return;
    setSavingPreferences(true);
    try {
      const res = await api.put(`/appointments/${id}/messaging`, { ...preferences, consent_confirmed: true });
      if (res.data?.preferences) {
        setPreferences({
          sms: Boolean(res.data.preferences.sms),
          email: Boolean(res.data.preferences.email),
        });
        setIsDefaultPreferences(Boolean(res.data.preferences.is_default));
      }
      if (res.data?.channels) {
        setChannels(res.data.channels);
      }
      setConsentConfirmed(false);
      setFeedback({ message: 'Communication preferences saved.', severity: 'success' });
    } catch {
      setFeedback({ message: 'Could not save communication preferences.', severity: 'error' });
    } finally {
      setSavingPreferences(false);
    }
  };

  // Determine if recall target's appointment is overdue/missed
  const isRecallTargetOverdue = Boolean(
    recallTarget && (
      recallTarget.compliance_status === 'overdue_missed' ||
      recallTarget.next_appointment?.is_missed ||
      (recallTarget.next_appointment?.late_days && recallTarget.next_appointment.late_days > 0)
    )
  );

  // Compute disabled reason for single recall alert dispatch
  const getRecallDisabledReason = (): string | null => {
    if (!recallTarget?.next_appointment?.appointment_id) {
      return 'No scheduled follow-up appointment found.';
    }
    if (!messagingLoaded) {
      return 'Loading messaging preferences and delivery history...';
    }
    if (savingPreferences) {
      return 'Saving communication preferences in progress...';
    }
    if (sendingRecall) {
      return 'Dispatching recall alert in progress...';
    }

    // Appointment eligibility: Only overdue/missed appointments can receive recall alerts
    if (!isRecallTargetOverdue) {
      const apptDate = recallTarget.next_appointment.scheduled_date_formatted || recallTarget.next_appointment.scheduled_date || 'scheduled date';
      return `Appointment is not overdue (scheduled for ${apptDate}). Recall alerts can only be dispatched for overdue/missed appointments.`;
    }

    // Channel validation
    if (recallChannel === 'in_app') {
      if (recallTarget.channel !== 'online') {
        return 'In-App delivery requires an active linked mobile app account. This patient is registered as an unlinked walk-in.';
      }
      // Note: In-App Only does NOT require SMS or email consent.
    } else if (recallChannel === 'sms') {
      if (!channels.sms) {
        return 'SMS delivery channel is currently disabled or unavailable.';
      }
      if (!recallTarget.contact_number) {
        return 'Patient has no contact phone number on file for SMS delivery.';
      }
      if (!preferences.sms) {
        return 'SMS reminders are opted out for this patient. Enable "Allow SMS reminders" above and save preferences to send.';
      }
    } else if (recallChannel === 'email') {
      if (!channels.email) {
        return 'Email delivery channel is currently disabled or unavailable.';
      }
      if (!recallTarget.email) {
        return 'Patient has no email address on file for email delivery.';
      }
      if (!preferences.email) {
        return 'Email reminders are opted out for this patient. Enable "Allow email reminders" above and save preferences to send.';
      }
    } else if (recallChannel === 'all') {
      const smsEligible = channels.sms && Boolean(recallTarget.contact_number) && preferences.sms;
      const emailEligible = channels.email && Boolean(recallTarget.email) && preferences.email;
      const inAppEligible = recallTarget.channel === 'online';

      if (!smsEligible && !emailEligible && !inAppEligible) {
        return 'No delivery channels are eligible. Link an active mobile account or ensure SMS/Email reminders are enabled above.';
      }
    }

    return null;
  };

  // Bulk Recall Dialog
  const [bulkRecallOpen, setBulkRecallOpen] = useState(false);
  const [bulkChannel, setBulkChannel] = useState<'all' | 'sms' | 'email' | 'in_app'>('all');
  const [sendingBulk, setSendingBulk] = useState(false);

  // Auto-Recall sweep trigger
  const [triggeringAuto, setTriggeringAuto] = useState(false);

  // Feedback Notification
  const [feedback, setFeedback] = useState<{ message: string; severity: 'success' | 'error' | 'info' } | null>(null);

  // Success Modal
  const [successModal, setSuccessModal] = useState<{ isOpen: boolean; title: string; message: string } | null>(null);

  const fetchJourneyData = useCallback(async () => {
    setLoading(true);
    try {
      const channelParam = activeTab === 'online' ? 'online' : channelFilter !== 'all' ? channelFilter : undefined;
      const statusParam = activeTab === 'today' ? 'due_today' : activeTab === 'missed' ? 'overdue_missed' : 'all';

      const res = await api.get('/vaccinations/journey-matrix', {
        params: {
          search: debouncedSearch.trim() || undefined,
          channel: channelParam,
          status: statusParam,
          patient_id: targetPatientId || undefined,
          appointment_id: targetAppointmentId || undefined,
          page: page + 1,
          per_page: rowsPerPage,
        },
      });

      const fetchedList: PatientJourney[] = res.data.patients || [];
      setPatients(fetchedList);
      if (res.data.pagination) {
        setTotalCount(res.data.pagination.total);
        if (typeof res.data.pagination.page === 'number' && res.data.pagination.page - 1 !== page) {
          setPage(res.data.pagination.page - 1);
        }
      }
      if (res.data.kpi) {
        setKpi(res.data.kpi);
      }

      // Check target patient if one was requested via notification
      if (targetPatientId) {
        const targetInfo = res.data.target_patient;
        if (targetInfo && targetInfo.found === false) {
          setRecordNotFoundDialog(true);
        } else if (targetInfo && targetInfo.status_changed && targetInfo.message) {
          setStatusChangeMessage(targetInfo.message);
        } else if (statusContext === 'overdue') {
          const inList = fetchedList.find(p => p.patient_id === targetPatientId);
          if (inList && targetDose !== null && targetDose !== undefined) {
            const doseObj = inList.doses?.find(d => String(d.dose_number) === String(targetDose));
            if (doseObj && doseObj.status === 'completed') {
              setStatusChangeMessage(`This overdue appointment (${doseObj.label}) has already been completed.`);
            }
          }
        }

        // Highlight after render
        const patientExists = fetchedList.some(p => p.patient_id === targetPatientId);
        if (patientExists) {
          highlightRecordElement(`journey-patient-${targetPatientId}`, false, 350);
          if (targetDose !== null && targetDose !== undefined && targetDose !== '') {
            highlightRecordElement(`dose-pill-${targetPatientId}-${targetDose}`, true, 500);
          }
        }
      }
    } catch (err: any) {
      setFeedback({
        message: err.response?.data?.message || 'Failed to fetch vaccination journey matrix.',
        severity: 'error',
      });
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, channelFilter, activeTab, page, rowsPerPage, targetPatientId, targetAppointmentId, targetDose, statusContext]);

  useEffect(() => {
    fetchJourneyData();
  }, [fetchJourneyData]);

  // Tab switch handler
  const handleTabChange = (newTab: 'matrix' | 'today' | 'online' | 'missed') => {
    setActiveTab(newTab);
    setPage(0);
    setDoseFilter('all'); // 8.3: reset dose filter on tab switch
    const nextParams = new URLSearchParams(searchParams);
    if (newTab === 'matrix') {
      nextParams.delete('tab');
    } else {
      nextParams.set('tab', newTab);
    }
    setSearchParams(nextParams, { replace: true });
  };

  // Open single recall modal
  const handleOpenRecall = (patient: PatientJourney) => {
    setRecallTarget(patient);
    setRecallChannel('all');
    setRecallMessage('');
  };

  // Submit single recall
  const handleSendSingleRecall = async () => {
    if (!recallTarget?.next_appointment?.appointment_id) return;
    setSendingRecall(true);
    try {
      const res = await api.post(`/appointments/${recallTarget.next_appointment.appointment_id}/recall`, {
        channel: recallChannel,
        message: recallMessage,
      });
      const patientName = recallTarget.full_name;
      setRecallTarget(null);
      fetchJourneyData();
      setSuccessModal({
        isOpen: true,
        title: 'Reminder Request Processed',
        message: res.data.message || `Reminder request processed for ${patientName}. Check delivery history for status.`,
      });
    } catch (err: any) {
      setFeedback({
        message: err.response?.data?.message || 'Failed to dispatch recall alert.',
        severity: 'error',
      });
    } finally {
      setSendingRecall(false);
    }
  };

  // Submit bulk recall
  const handleSendBulkRecall = async () => {
    const overdueApptIds = patients
      .filter((p) => p.compliance_status === 'overdue_missed' && p.next_appointment?.appointment_id)
      .map((p) => p.next_appointment!.appointment_id);

    if (overdueApptIds.length === 0) {
      setFeedback({ message: 'No overdue appointments to recall.', severity: 'info' });
      setBulkRecallOpen(false);
      return;
    }

    setSendingBulk(true);
    try {
      const res = await api.post('/appointments/bulk-recall', {
        appointment_ids: overdueApptIds,
        channel: bulkChannel,
      });
      setBulkRecallOpen(false);
      fetchJourneyData();
      setSuccessModal({
        isOpen: true,
        title: 'Bulk Reminder Requests Processed',
        message: res.data.message || `Reminder requests processed for ${overdueApptIds.length} overdue patients. Receipt is not confirmed.`,
      });
    } catch (err: any) {
      setFeedback({
        message: err.response?.data?.message || 'Bulk recall dispatch encountered an error.',
        severity: 'error',
      });
    } finally {
      setSendingBulk(false);
    }
  };

  // Run automated background sweep
  const handleTriggerAutoRecall = async () => {
    setTriggeringAuto(true);
    try {
      const res = await api.post('/appointments/trigger-auto-recall', { channel: 'all' });
      fetchJourneyData();
      setSuccessModal({
        isOpen: true,
        title: 'Auto-Recall Sweep Executed',
        message: res.data.message || 'Automated recall sweep has been executed successfully.',
      });
    } catch (err: any) {
      setFeedback({
        message: err.response?.data?.message || 'Failed to execute automated recall sweep.',
        severity: 'error',
      });
    } finally {
      setTriggeringAuto(false);
    }
  };

  const getDoseBadgeStyle = (status: PepDose['status']) => {
    switch (status) {
      case 'completed':
        return {
          bg: isDark ? 'rgba(16, 185, 129, 0.18)' : '#ecfdf5',
          color: isDark ? '#34d399' : '#047857',
          border: isDark ? 'rgba(16, 185, 129, 0.4)' : '#a7f3d0',
          icon: CheckmarkCircle02Icon,
          label: 'Completed',
        };
      case 'due_today':
        return {
          bg: isDark ? 'rgba(245, 158, 11, 0.18)' : '#fef3c7',
          color: isDark ? '#fbbf24' : '#92400e',
          border: isDark ? 'rgba(245, 158, 11, 0.4)' : '#fde68a',
          icon: Clock01Icon,
          label: 'Due Today',
        };
      case 'missed':
        return {
          bg: isDark ? 'rgba(239, 68, 68, 0.18)' : '#fef2f2',
          color: isDark ? '#f87171' : '#b91c1c',
          border: isDark ? 'rgba(239, 68, 68, 0.4)' : '#fecaca',
          icon: AlertCircleIcon,
          label: 'Missed',
        };
      case 'scheduled':
        return {
          bg: isDark ? 'rgba(59, 130, 246, 0.18)' : '#eff6ff',
          color: isDark ? '#60a5fa' : '#1d4ed8',
          border: isDark ? 'rgba(59, 130, 246, 0.4)' : '#bfdbfe',
          icon: Calendar03Icon,
          label: 'Scheduled',
        };
      default:
        return {
          bg: isDark ? 'rgba(255, 255, 255, 0.05)' : '#f8fafc',
          color: isDark ? '#94a3b8' : '#94a3b8',
          border: isDark ? 'rgba(255, 255, 255, 0.12)' : '#e2e8f0',
          icon: Clock01Icon,
          label: 'Pending',
        };
    }
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, bgcolor: isDark ? 'transparent' : '#f8fafc', minHeight: '100vh' }}>
      {/* Header */}
      <Box
        data-walkthrough="vax-sched-header"
        sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 3, flexWrap: 'wrap', gap: 2 }}
      >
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
            Vaccination Schedule
          </Typography>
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
            <span style={{ color: '#6b7280' }}>Vaccination Schedule</span>
          </div>
        </Box>

        {/* Header Action Buttons */}
        <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center', flexWrap: 'wrap' }}>
          <Tooltip title="Scheduled engine runs daily at 8:00 AM (SMS, Email, In-App)">
            <span>
              <Button
                data-walkthrough="vax-sched-btn-auto-recall"
                variant="outlined"
                size="small"
                onClick={handleTriggerAutoRecall}
                disabled={triggeringAuto}
              sx={{
                textTransform: 'none',
                fontWeight: 600,
                fontSize: '12px',
                borderRadius: '8px',
                px: 1.5,
                py: 0.75,
                bgcolor: isDark ? 'rgba(16, 185, 129, 0.15)' : '#f0fdf4',
                borderColor: isDark ? 'rgba(16, 185, 129, 0.35)' : '#bbf7d0',
                color: isDark ? '#34d399' : '#166534',
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
                '&:hover': { bgcolor: isDark ? 'rgba(16, 185, 129, 0.25)' : '#dcfce7', borderColor: isDark ? '#34d399' : '#86efac' },
              }}
            >
              <HugeiconsIcon icon={FlashIcon} size={16} />
              {triggeringAuto ? 'Running Auto-Sweep...' : 'Run Auto-Recall Sweep'}
            </Button>
          </span>
        </Tooltip>

          {kpi.overdue_missed > 0 && (
            <Button
              data-walkthrough="vax-sched-btn-bulk-recall"
              variant="contained"
              color="error"
              onClick={() => setBulkRecallOpen(true)}
              sx={{
                textTransform: 'none',
                fontWeight: 600,
                fontSize: '12px',
                borderRadius: '8px',
                px: 1.5,
                py: 0.75,
                boxShadow: 'none',
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
              }}
            >
              <HugeiconsIcon icon={Megaphone01Icon} size={16} />
              Recall All Missed ({kpi.overdue_missed})
            </Button>
          )}

          <Button
            data-walkthrough="vax-sched-btn-refresh"
            variant="outlined"
            onClick={fetchJourneyData}
            disabled={loading}
            sx={{
              textTransform: 'none',
              borderRadius: '8px',
              fontSize: '12px',
              fontWeight: 600,
              bgcolor: isDark ? 'var(--card-bg-solid, #0e1812)' : 'var(--card-bg-solid, #fff)',
              borderColor: isDark ? 'var(--border-glow, rgba(163, 230, 53, 0.25))' : '#e2e8f0',
              color: isDark ? '#ffffff' : '#475569',
              display: 'flex',
              alignItems: 'center',
              gap: 0.75,
              px: 1.5,
              py: 0.75,
              '&:hover': { bgcolor: isDark ? 'rgba(163, 230, 53, 0.08)' : '#f8fafc', borderColor: isDark ? '#a3e635' : '#cbd5e1' },
            }}
          >
            <HugeiconsIcon icon={RefreshIcon} size={16} />
            Refresh
          </Button>
        </Box>
      </Box>

      {!treatmentEnabled && (
        <Alert severity="warning" sx={{ mb: 2.5, borderRadius: '12px' }}>
          <strong>Treatment Module is currently disabled for this clinic.</strong> Recording new vaccine doses (Form 3) and treatment check-ins are blocked, while existing vaccination schedules and history remain accessible in read-only mode.
        </Alert>
      )}

      {/* KPI Cards Grid */}
      <Box
        data-walkthrough="vax-sched-kpi-grid"
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(5, 1fr)' },
          gap: 2,
          mb: 3,
        }}
      >
        {[
          {
            id: 'total',
            label: 'Total PEP Cases',
            value: kpi.total_patients,
            sub: `${kpi.walk_in_count} Walk-in • ${kpi.online_count} Online`,
            icon: <HugeiconsIcon icon={UserMultiple02Icon} size={20} />,
            color: '#10b981',
          },
          {
            id: 'on_track',
            label: 'On Track',
            value: kpi.on_track,
            sub: 'Adherent to schedule',
            icon: <HugeiconsIcon icon={CheckmarkCircle02Icon} size={20} />,
            color: '#10b981',
          },
          {
            id: 'due_today',
            label: 'Due Today',
            value: kpi.due_today,
            sub: 'Expected injection today',
            icon: <HugeiconsIcon icon={Clock01Icon} size={20} />,
            color: '#f59e0b',
          },
          {
            id: 'overdue_missed',
            label: 'Overdue / Missed',
            value: kpi.overdue_missed,
            sub: 'Defaulters requiring recall',
            icon: <HugeiconsIcon icon={AlertCircleIcon} size={20} />,
            color: '#ef4444',
          },
          {
            id: 'completed',
            label: 'Completed PEP',
            value: kpi.completed,
            sub: 'Full regimen completed',
            icon: <HugeiconsIcon icon={Medicine01Icon} size={20} />,
            color: '#10b981',
          },
        ].map((item) => {
          const hoverShadow = isDark
            ? item.color === '#ef4444'
              ? '0 8px 24px rgba(239, 68, 68, 0.35), 0 0 16px rgba(239, 68, 68, 0.25)'
              : item.color === '#f59e0b'
              ? '0 8px 24px rgba(245, 158, 11, 0.35), 0 0 16px rgba(245, 158, 11, 0.25)'
              : '0 8px 24px rgba(16, 185, 129, 0.35), 0 0 16px rgba(16, 185, 129, 0.25)'
            : item.color === '#ef4444'
            ? '0 8px 22px rgba(239, 68, 68, 0.28), 0 2px 8px rgba(239, 68, 68, 0.16)'
            : item.color === '#f59e0b'
            ? '0 8px 22px rgba(245, 158, 11, 0.28), 0 2px 8px rgba(245, 158, 11, 0.16)'
            : '0 8px 22px rgba(16, 185, 129, 0.28), 0 2px 8px rgba(16, 185, 129, 0.16)';

          const targetFilterTab: 'matrix' | 'today' | 'missed' | null =
            item.id === 'total'
              ? 'matrix'
              : item.id === 'due_today'
              ? 'today'
              : item.id === 'overdue_missed'
              ? 'missed'
              : null;

          return (
            <Paper
              key={item.id}
              data-walkthrough={`vax-sched-kpi-${item.id}`}
              elevation={0}
              onClick={targetFilterTab ? () => handleTabChange(targetFilterTab) : undefined}
              sx={{
                p: '16px 18px',
                borderRadius: '20px',
                display: 'flex',
                alignItems: 'center',
                gap: 1.75,
                position: 'relative',
                overflow: 'hidden',
                cursor: targetFilterTab ? 'pointer' : 'default',
                transition: 'box-shadow 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
                ...(isDark
                  ? {
                      background: '#111827',
                      border: '1px solid rgba(16, 185, 129, 0.25)',
                      boxShadow: '0 2px 8px rgba(0, 0, 0, 0.3)',
                      '&:hover': {
                        boxShadow: hoverShadow,
                      },
                    }
                  : {
                      background: '#ffffff',
                      border: '1px solid rgba(16, 185, 129, 0.25)',
                      boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
                      '&:hover': {
                        boxShadow: hoverShadow,
                      },
                    }),
              }}
            >
            <Box
              sx={{
                width: 42,
                height: 42,
                borderRadius: '12px',
                bgcolor: isDark ? `${item.color}20` : `${item.color}15`,
                color: item.color,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                border: `1px solid ${item.color}40`,
                boxShadow: `0 0 12px ${item.color}25`,
              }}
            >
              {item.icon}
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography
                sx={{
                  color: isDark ? '#a7f3d0' : '#047857',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  fontSize: '11px',
                  letterSpacing: '0.03em',
                  fontFamily: "'Poppins', sans-serif",
                }}
              >
                {item.label}
              </Typography>
              <Typography
                sx={{
                  fontWeight: 800,
                  color: isDark ? '#ffffff' : '#064e3b',
                  lineHeight: 1.15,
                  fontSize: '22px',
                  fontFamily: "'Poppins', sans-serif",
                  my: 0.25,
                }}
              >
                {item.value}
              </Typography>
              <Typography
                sx={{
                  color: isDark ? '#94a3b8' : '#64748b',
                  fontSize: '11px',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {item.sub}
              </Typography>
            </Box>
          </Paper>
          );
        })}
      </Box>

      {/* Filters & Search Bar — 8.3: Status dropdown + Dose dropdown + Search */}
      <Paper
        data-walkthrough="vax-sched-filters-bar"
        sx={{ p: 2, borderRadius: '14px', border: isDark ? '1px solid rgba(16, 185, 129, 0.25)' : '1px solid #e2e8f0', bgcolor: isDark ? '#111827' : 'var(--card-bg-solid, #fff)', mb: 3 }}
      >
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>

          {/* Left: Status + Channel + Dose dropdowns */}
          <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center', flexWrap: 'wrap' }}>

            {/* Status dropdown (replaces 4 tab buttons) */}
            <FormControl size="small" sx={{ minWidth: 200 }} data-walkthrough="vax-sched-filter-status">
              <Select
                value={activeTab}
                onChange={(e) => { handleTabChange(e.target.value as any); }}
                sx={{ borderRadius: '8px', fontSize: '13px', fontWeight: 600, bgcolor: isDark ? 'rgba(16, 185, 129, 0.15)' : '#f0fdf4',
                  '& .MuiOutlinedInput-notchedOutline': { borderColor: isDark ? 'rgba(16, 185, 129, 0.35)' : '#a7f3d0' } }}
                renderValue={(val) => {
                  const labels: Record<string, string> = {
                    matrix: `All Patients (${kpi.total_patients})`,
                    today:  `Due Today (${kpi.due_today})`,
                    online: `Online Bookings (${kpi.online_count})`,
                    missed: `Missed / Recall (${kpi.overdue_missed})`,
                  };
                  return labels[val as string] ?? val;
                }}
              >
                <MenuItem value="matrix">All Patients ({kpi.total_patients})</MenuItem>
                <MenuItem value="today">Today's Injections ({kpi.due_today})</MenuItem>
                <MenuItem value="missed">Overdue / Missed ({kpi.overdue_missed})</MenuItem>
                <MenuItem value="online">Online Bookings ({kpi.online_count})</MenuItem>
              </Select>
            </FormControl>

            {/* Channel dropdown */}
            <FormControl size="small" sx={{ minWidth: 155 }} data-walkthrough="vax-sched-filter-channel">
              <Select
                value={channelFilter}
                onChange={(e) => { setChannelFilter(e.target.value as any); setPage(0); }}
                sx={{ borderRadius: '8px', fontSize: '13px', bgcolor: isDark ? 'var(--input-bg, #0b140f)' : 'var(--input-bg, #fff)' }}
              >
                <MenuItem value="all">All Channels</MenuItem>
                <MenuItem value="walk_in">Walk-in Only</MenuItem>
                <MenuItem value="online">Online Mobile Only</MenuItem>
              </Select>
            </FormControl>

            {/* Dose filter dropdown — 8.3 */}
            <FormControl size="small" sx={{ minWidth: 155 }} data-walkthrough="vax-sched-filter-dose">
              <Select
                value={doseFilter}
                onChange={(e) => { setDoseFilter(e.target.value as any); setPage(0); }}
                sx={{ borderRadius: '8px', fontSize: '13px', bgcolor: isDark ? 'var(--input-bg, #0b140f)' : 'var(--input-bg, #fff)',
                  '& .MuiOutlinedInput-notchedOutline': { borderColor: doseFilter !== 'all' ? '#10b981' : undefined } }}
                renderValue={(val) => val === 'all' ? 'All Doses' : `Dose: ${val}`}
              >
                <MenuItem value="all">All Doses</MenuItem>
                <MenuItem value="Day 0">Day 0 (Initial)</MenuItem>
                <MenuItem value="Day 3">Day 3</MenuItem>
                <MenuItem value="Day 7">Day 7</MenuItem>
                <MenuItem value="Booster">Booster Doses</MenuItem>
              </Select>
            </FormControl>
          </Box>

          {/* Right: Search */}
          <TextField
            data-walkthrough="vax-sched-search"
            size="small"
            placeholder="Search patient name, ID..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <HugeiconsIcon icon={Search01Icon} size={18} color="#94a3b8" />
                  </InputAdornment>
                ),
              },
            }}
            sx={{ width: 240, bgcolor: isDark ? 'var(--input-bg, #0b140f)' : 'var(--input-bg, #fff)', '& .MuiOutlinedInput-root': { borderRadius: '8px' } }}
          />
        </Box>
      </Paper>

      {/* Status Change Notice Banner */}
      {statusChangeMessage && (
        <Alert
          severity="info"
          onClose={() => setStatusChangeMessage(null)}
          sx={{ mb: 2, borderRadius: '10px' }}
        >
          <strong>Record Update:</strong> {statusChangeMessage}
        </Alert>
      )}

      {/* Patient Stepper Matrix List */}
      {loading ? (
        <Paper sx={{ p: 6, textAlign: 'center', borderRadius: '12px', border: isDark ? '1px solid rgba(16, 185, 129, 0.25)' : '1px solid #e2e8f0', bgcolor: isDark ? '#111827' : 'var(--card-bg-solid, #fff)' }}>
          <Typography variant="body1" sx={{ color: isDark ? '#94a3b8' : '#64748b' }}>
            Loading PEP Journey Stepper Matrix...
          </Typography>
        </Paper>
      ) : patients.length === 0 ? (
        <Paper sx={{ p: 6, textAlign: 'center', borderRadius: '12px', border: isDark ? '1px solid rgba(16, 185, 129, 0.25)' : '1px solid #e2e8f0', bgcolor: isDark ? '#111827' : 'var(--card-bg-solid, #fff)' }}>
          <Box sx={{ color: '#cbd5e1', mb: 1, display: 'flex', justifyContent: 'center' }}>
            <HugeiconsIcon icon={Medicine01Icon} size={48} />
          </Box>
          <Typography variant="h6" sx={{ color: isDark ? '#ffffff' : '#475569', fontWeight: 600 }}>
            No patients match this filter
          </Typography>
          <Typography variant="body2" sx={{ color: isDark ? '#94a3b8' : '#94a3b8', mt: 0.5 }}>
            Try adjusting your search criteria or switching tabs.
          </Typography>
        </Paper>
      ) : (
        <Paper sx={{ p: 2, borderRadius: '14px', border: isDark ? '1px solid rgba(16, 185, 129, 0.25)' : '1px solid #e2e8f0', bgcolor: isDark ? '#111827' : 'var(--card-bg-solid, #fff)' }}>
          {(() => {
            const filteredPatients = patients.filter(patient => {
              if (doseFilter === 'all') return true;
              if (doseFilter === 'Booster') {
                return patient.doses?.some(d => d.is_booster || d.label.toLowerCase().includes('booster'));
              }
              const doseMap: Record<string, number> = { 'Day 0': 0, 'Day 3': 3, 'Day 7': 7, 'Booster 1': 90, 'Booster 2': 365 };
              const targetNum = doseMap[doseFilter];
              return patient.doses?.some(d => d.dose_number === targetNum);
            });

            const isAllDisplayedSelected = filteredPatients.length > 0 && filteredPatients.every(p => isPatientSelected(p.patient_id));
            const isSomeDisplayedSelected = filteredPatients.some(p => isPatientSelected(p.patient_id));

            return (
              <>
                {/* Batch Print Selection Bar */}
                <Box
                  data-walkthrough="vax-sched-batch-select"
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    mb: 2,
                    pb: 1.5,
                    borderBottom: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #f1f5f9',
                    flexWrap: 'wrap',
                    gap: 1.5,
                  }}
                >
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Checkbox
                      checked={isAllDisplayedSelected}
                      indeterminate={isSomeDisplayedSelected && !isAllDisplayedSelected}
                      onChange={() => handleSelectAllOnPage(filteredPatients)}
                      size="small"
                      sx={{
                        p: 0.5,
                        color: isDark ? '#64748b' : '#94a3b8',
                        '&.Mui-checked, &.MuiCheckbox-indeterminate': { color: '#10b981' },
                      }}
                    />
                    <Typography variant="body2" sx={{ fontWeight: 600, color: isDark ? '#e2e8f0' : '#475569', fontSize: '13px' }}>
                      Select all on page ({filteredPatients.length})
                    </Typography>
                  </Box>

                  {selectedPatientsForPrint.length > 0 && (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Typography variant="caption" sx={{ color: isDark ? '#a7f3d0' : '#047857', fontWeight: 600 }}>
                        {selectedPatientsForPrint.length} selected · {Math.ceil(selectedPatientsForPrint.length / 2)} sheet{Math.ceil(selectedPatientsForPrint.length / 2) === 1 ? '' : 's'}
                      </Typography>
                      <Button
                        size="small"
                        variant="contained"
                        onClick={() => setBatchPrintOpen(true)}
                        startIcon={<HugeiconsIcon icon={PrinterIcon} size={15} />}
                        sx={{
                          textTransform: 'none',
                          bgcolor: '#10b981',
                          color: '#fff',
                          fontWeight: 600,
                          fontSize: '12px',
                          py: 0.4,
                          px: 1.5,
                          borderRadius: '7px',
                          boxShadow: 'none',
                          '&:hover': { bgcolor: '#059669', boxShadow: 'none' },
                        }}
                      >
                        Print Cards (2 per page)
                      </Button>
                      <Button
                        size="small"
                        variant="outlined"
                        onClick={() => setSelectedPatientsForPrint([])}
                        sx={{
                          textTransform: 'none',
                          fontSize: '12px',
                          py: 0.4,
                          px: 1.25,
                          borderRadius: '7px',
                          color: isDark ? '#cbd5e1' : '#64748b',
                          borderColor: isDark ? 'rgba(255,255,255,0.2)' : '#cbd5e1',
                          '&:hover': { borderColor: isDark ? '#94a3b8' : '#94a3b8' },
                        }}
                      >
                        Clear
                      </Button>
                    </Box>
                  )}
                </Box>

                <Stack spacing={2} data-walkthrough="vax-sched-patient-list">
                  {filteredPatients.map((patient, pIdx) => {
              const isMissed = patient.compliance_status === 'overdue_missed' || Boolean(patient.next_appointment?.is_missed) || Boolean(patient.next_appointment && patient.next_appointment.late_days > 0);
              const isDueToday = patient.compliance_status === 'due_today' || Boolean(patient.next_appointment?.is_today);
              const showNextLabel = (!isTriageDoctor || isMissed) && Boolean(patient.next_appointment);
              const showOverdueNotice = Boolean(isMissed && patient.next_appointment && patient.next_appointment.late_days > 0);
              const hasTextAbove = showNextLabel || showOverdueNotice;

              return (
                <Paper
                  key={`journey-p-${patient.patient_id}`}
                  id={`journey-patient-${patient.patient_id}`}
                  data-walkthrough={isMissed ? 'vax-sched-overdue-alert' : (pIdx === 0 ? 'vax-sched-patient-card' : undefined)}
                  sx={{
                    p: 2.5,
                    borderRadius: '12px',
                    border: '1px solid',
                    borderColor: isMissed ? '#fca5a5' : isDueToday ? '#fde047' : isDark ? 'rgba(16, 185, 129, 0.25)' : '#e2e8f0',
                    bgcolor: isMissed ? (isDark ? 'rgba(239, 68, 68, 0.12)' : '#fffdfd') : (isDark ? '#0b131f' : 'var(--card-bg-solid, #fff)'),
                    boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
                    transition: 'all 0.15s ease',
                    '&:hover': {
                      boxShadow: '0 4px 12px rgba(0,0,0,0.04)',
                    },
                  }}
                >
                  <Box
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: { xs: '1fr', md: '3.5fr 5fr 3fr' },
                      gap: 2,
                      alignItems: 'center',
                    }}
                  >
                    {/* Left Column: Patient Profile & Incident Summary */}
                    <Box
                      data-walkthrough={pIdx === 0 ? 'vax-sched-patient-profile' : undefined}
                      sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}
                    >
                      <Checkbox
                        checked={isPatientSelected(patient.patient_id)}
                        onChange={() => handleTogglePatient(patient)}
                        size="small"
                        sx={{
                          p: 0.5,
                          mt: 0.5,
                          color: isDark ? '#64748b' : '#94a3b8',
                          '&.Mui-checked': { color: '#10b981' },
                        }}
                      />
                      <Box
                        sx={{
                          width: 40,
                          height: 40,
                          borderRadius: '10px',
                          bgcolor: patient.channel === 'online' ? (isDark ? 'rgba(59, 130, 246, 0.15)' : '#eff6ff') : (isDark ? 'rgba(16, 185, 129, 0.15)' : '#f0fdf4'),
                          color: patient.channel === 'online' ? (isDark ? '#60a5fa' : '#2563eb') : (isDark ? '#34d399' : '#166534'),
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          border: `1px solid ${patient.channel === 'online' ? (isDark ? 'rgba(59, 130, 246, 0.3)' : '#bfdbfe') : (isDark ? 'rgba(16, 185, 129, 0.3)' : '#bbf7d0')}`,
                          flexShrink: 0,
                        }}
                      >
                        <HugeiconsIcon icon={patient.channel === 'online' ? SmartPhone01Icon : UserMultiple02Icon} size={20} />
                      </Box>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                          <Typography variant="subtitle1" sx={{ fontWeight: 700, color: isDark ? '#ffffff' : '#0f172a' }}>
                            {patient.full_name}
                          </Typography>
                          <Chip
                            label={patient.channel === 'online' ? 'Online Booking' : 'Walk-In'}
                            size="small"
                            sx={{
                              fontSize: '10px',
                              height: '20px',
                              fontWeight: 600,
                              bgcolor: patient.channel === 'online' ? (isDark ? 'rgba(59, 130, 246, 0.2)' : '#eff6ff') : (isDark ? 'rgba(255,255,255,0.08)' : '#f1f5f9'),
                              color: patient.channel === 'online' ? (isDark ? '#93c5fd' : '#1d4ed8') : (isDark ? '#cbd5e1' : '#475569'),
                              border: `1px solid ${patient.channel === 'online' ? (isDark ? 'rgba(59, 130, 246, 0.4)' : '#dbeafe') : (isDark ? 'rgba(255,255,255,0.15)' : '#e2e8f0')}`,
                            }}
                          />
                        </Box>
                        <Typography variant="caption" sx={{ color: '#64748b' }}>
                          {patient.patient_number} • {patient.age ? `${patient.age}y` : ''} {patient.gender} • {patient.contact_number || 'No Phone'}
                        </Typography>
                        {patient.bite_incident ? (
                          <Box sx={{ mt: 0.5, display: 'inline-flex', alignItems: 'center', gap: 0.5, flexWrap: 'wrap' }}>
                            {(patient.bite_incident.episode_number ?? 1) > 1 && (
                              <Chip
                                label={`Episode #${patient.bite_incident.episode_number}`}
                                size="small"
                                sx={{
                                  fontSize: '10px',
                                  height: '18px',
                                  bgcolor: isDark ? 'rgba(59, 130, 246, 0.2)' : '#eff6ff',
                                  color: isDark ? '#93c5fd' : '#1d4ed8',
                                  border: `1px solid ${isDark ? 'rgba(59, 130, 246, 0.4)' : '#bfdbfe'}`,
                                  fontWeight: 700,
                                }}
                              />
                            )}
                            <Chip
                              label={`${patient.bite_incident.category} • ${patient.bite_incident.animal_type} (${patient.bite_incident.body_part})`}
                              size="small"
                              sx={{
                                fontSize: '10px',
                                height: '18px',
                                bgcolor: '#fef3c7',
                                color: '#92400e',
                                border: '1px solid #fde68a',
                                fontWeight: 500,
                              }}
                            />
                          </Box>
                        ) : (
                          <Box sx={{ mt: 0.5 }}>
                            <Chip
                              label="Awaiting Doctor Triage (Form 2)"
                              size="small"
                              sx={{ fontSize: '10px', height: '18px', bgcolor: '#f1f5f9', color: '#64748b' }}
                            />
                          </Box>
                        )}
                      </Box>
                    </Box>

                    {/* Middle Column: PEP Dose Stepper Matrix */}
                    <Box
                      data-walkthrough={pIdx === 0 ? 'vax-sched-dose-stepper' : undefined}
                      sx={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 1,
                        bgcolor: isDark ? '#111827' : '#f8fafc',
                        p: '8px 10px',
                        borderRadius: '10px',
                        border: isDark ? '1px solid rgba(163, 230, 53, 0.2)' : '1px solid #e2e8f0',
                        alignItems: 'center',
                        justifyContent: 'center',
                        alignSelf: 'center',
                        width: 'fit-content',
                        maxWidth: '100%',
                        minWidth: 0,
                        mx: 'auto',
                      }}
                    >
                      {(() => {
                        const visibleDoses = patient.doses.filter(dose => dose.dose_number !== 28); // hide Day 28
                        if (visibleDoses.length === 0) {
                          const isConsultNext = patient.next_appointment?.appointment_type === 'consultation';
                          const isTransferred = patient.bite_incident?.status === 'transferred_out';
                          const isNoVaccine = patient.bite_incident?.plan_type === 'no_vaccine';
                          const badgeBg = isConsultNext
                            ? (isDark ? 'rgba(16, 185, 129, 0.15)' : '#ecfdf5')
                            : isTransferred
                            ? (isDark ? 'rgba(59, 130, 246, 0.15)' : '#eff6ff')
                            : (isDark ? 'rgba(148, 163, 184, 0.12)' : '#f1f5f9');
                          const badgeBorder = isConsultNext ? '#a7f3d0' : isTransferred ? '#bfdbfe' : '#cbd5e1';
                          const badgeColor = isConsultNext ? '#047857' : isTransferred ? '#1d4ed8' : '#475569';
                          const title = isConsultNext
                            ? 'Bite Consultation'
                            : isTransferred
                            ? 'Transferred / Referred'
                            : isNoVaccine
                            ? 'No Vaccine Required'
                            : 'Awaiting Assessment';
                          const subtitle = isConsultNext
                            ? `${patient.next_appointment?.scheduled_date_formatted || 'Scheduled'}${patient.next_appointment?.status ? ` · ${patient.next_appointment.status.charAt(0).toUpperCase() + patient.next_appointment.status.slice(1)}` : ''}`
                            : isTransferred
                            ? 'Prior episode referred out'
                            : isNoVaccine
                            ? 'Category I · No PEP needed'
                            : 'No scheduled doses yet';

                          return (
                            <Box
                              sx={{
                                px: 1.5,
                                py: 0.75,
                                borderRadius: '8px',
                                bgcolor: badgeBg,
                                border: `1px solid ${badgeBorder}`,
                                display: 'flex',
                                alignItems: 'center',
                                gap: 0.75,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              <Box>
                                <Typography variant="caption" sx={{ fontWeight: 700, color: badgeColor, fontSize: '11px', display: 'block', lineHeight: 1.2 }}>
                                  {title}
                                </Typography>
                                <Typography variant="caption" sx={{ display: 'block', fontSize: '10px', color: badgeColor, fontWeight: 600, opacity: 0.85 }}>
                                  {subtitle}
                                </Typography>
                              </Box>
                            </Box>
                          );
                        }

                        return visibleDoses.map((dose, idx, arr) => {
                        const style = getDoseBadgeStyle(dose.status);
                        const IconComponent = style.icon;
                        const isFirstBooster = dose.is_booster && (idx === 0 || !arr[idx - 1]?.is_booster);

                        const tooltipText = dose.status === 'completed'
                          ? `${dose.label} • Administered on ${dose.administered_date || 'N/A'}${dose.vaccine_brand ? ` • ${dose.vaccine_brand}` : ''}${dose.administered_by ? ` • Attended by: ${dose.administered_by}` : ''}`
                          : dose.status === 'due_today'
                          ? `${dose.label} • Expected injection today!`
                          : dose.status === 'missed'
                          ? `${dose.label} • Missed appointment`
                          : dose.scheduled_date
                          ? `${dose.label} • Scheduled for ${dose.scheduled_date}`
                          : `${dose.label} • Pending`;

                        return (
                          <Box key={`p-${patient.patient_id}-dose-${dose.dose_number}-${idx}`} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            {isFirstBooster && (
                              <Box
                                sx={{
                                  width: '1px',
                                  height: 24,
                                  bgcolor: isDark ? 'rgba(163, 230, 53, 0.4)' : '#cbd5e1',
                                  mx: 0.25,
                                }}
                              />
                            )}
                            <Tooltip title={tooltipText} arrow>
                              <Box
                                id={`dose-pill-${patient.patient_id}-${dose.dose_number}`}
                                data-walkthrough={pIdx === 0 && idx === 0 ? 'vax-sched-dose-badge' : undefined}
                                sx={{
                                  px: 1.5, py: 0.75,
                                  borderRadius: '8px',
                                  bgcolor: dose.is_booster && dose.status === 'completed' 
                                    ? (isDark ? 'rgba(99, 102, 241, 0.2)' : '#f5f3ff') 
                                    : style.bg,
                                  border: dose.is_booster && dose.status === 'completed'
                                    ? '1px solid #c4b5fd'
                                    : `1px solid ${style.border}`,
                                  display: 'flex', alignItems: 'center', gap: 0.75,
                                  whiteSpace: 'nowrap',
                                  cursor: 'pointer',
                                  transition: 'all 0.15s ease',
                                  '&:hover': {
                                    transform: 'scale(1.03)',
                                    boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
                                  },
                                }}
                              >
                                <Box sx={{ color: dose.is_booster && dose.status === 'completed' ? '#6d28d9' : style.color, display: 'flex', alignItems: 'center' }}>
                                  {dose.is_booster ? <span>🛡️</span> : <HugeiconsIcon icon={IconComponent} size={13} />}
                                </Box>
                                <Box>
                                  <Typography
                                    variant="caption"
                                    sx={{
                                      fontWeight: 700,
                                      color: dose.is_booster && dose.status === 'completed' ? '#6d28d9' : style.color,
                                      fontSize: '11px',
                                      display: 'block',
                                      lineHeight: 1.2,
                                    }}
                                  >
                                    {dose.label}
                                  </Typography>
                                  <Typography
                                    variant="caption"
                                    sx={{
                                      display: 'block',
                                      fontSize: '10px',
                                      color: dose.is_booster && dose.status === 'completed' ? '#7c3aed' : style.color,
                                      fontWeight: 600,
                                      opacity: 0.85,
                                    }}
                                  >
                                    {dose.status === 'completed'
                                      ? dose.administered_date || 'Done'
                                      : dose.status === 'due_today'
                                      ? 'Due Today'
                                      : dose.status === 'missed'
                                      ? 'Missed'
                                      : dose.scheduled_date || 'Pending'}
                                  </Typography>
                                </Box>
                              </Box>
                            </Tooltip>
                          </Box>
                        );
                      });
                      })()}
                    </Box>

                    {/* Right Column: Actions & Recall Trigger */}
                    <Box
                      sx={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: { xs: 'flex-start', md: 'flex-end' },
                        justifyContent: 'center',
                        gap: hasTextAbove ? 0.75 : 0,
                        minHeight: hasTextAbove ? 44 : 'auto',
                      }}
                    >
                      {hasTextAbove && patient.next_appointment && (
                        <Box sx={{ textAlign: { xs: 'left', md: 'right' } }}>
                          {showNextLabel && (
                            <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 500 }}>
                              Next:{' '}
                              <strong style={{ color: isMissed ? '#dc2626' : isDueToday ? '#d97706' : '#047857' }}>
                                {patient.next_appointment.label} on {patient.next_appointment.scheduled_date_formatted}
                              </strong>
                            </Typography>
                          )}
                          {showOverdueNotice && (
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: '#dc2626' }}>
                              <HugeiconsIcon icon={AlertCircleIcon} size={13} />
                              <Typography variant="caption" sx={{ fontWeight: 600 }}>
                                {Math.abs(patient.next_appointment.late_days)} {Math.abs(patient.next_appointment.late_days) === 1 ? 'day' : 'days'} overdue
                              </Typography>
                            </Box>
                          )}
                        </Box>
                      )}

                      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                        {patient.next_appointment && (
                          <Button
                            data-walkthrough={isMissed ? 'vax-sched-btn-single-recall' : undefined}
                            size="small"
                            variant="contained"
                            color="error"
                            onClick={() => handleOpenRecall(patient)}
                            sx={{
                              textTransform: 'none',
                              fontSize: '11px',
                              fontWeight: 600,
                              py: 0.5,
                              px: 1.25,
                              borderRadius: '6px',
                              boxShadow: 'none',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 0.5,
                            }}
                          >
                            <HugeiconsIcon icon={MailSend01Icon} size={14} />
                            {isMissed ? 'Send Recall' : 'Reminder Settings'}
                          </Button>
                        )}

                        {canRecordDose && (
                          <Button
                            size="small"
                            variant="outlined"
                            onClick={() => {
                              setSelectedRecordPatient(patient);
                              setShowRecordForm(true);
                            }}
                            sx={{
                              textTransform: 'none',
                              fontSize: '11px',
                              fontWeight: 600,
                              py: 0.5,
                              px: 1.25,
                              borderRadius: '6px',
                              borderColor: isDark ? 'rgba(16, 185, 129, 0.35)' : '#bbf7d0',
                              color: isDark ? '#34d399' : '#166534',
                              bgcolor: isDark ? 'rgba(16, 185, 129, 0.15)' : '#f0fdf4',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 0.5,
                              '&:hover': { bgcolor: isDark ? 'rgba(16, 185, 129, 0.25)' : '#dcfce7', borderColor: isDark ? '#34d399' : '#86efac' },
                            }}
                          >
                            <HugeiconsIcon icon={Medicine01Icon} size={14} />
                            Record Dose (Form 3)
                          </Button>
                        )}

                        <Tooltip title="View / Print Official Tagoloan Treatment Card">
                          <Button
                            data-walkthrough={pIdx === 0 ? 'vax-sched-btn-card' : undefined}
                            size="small"
                            variant="outlined"
                            onClick={() => {
                              setSelectedPatientId(patient.patient_id);
                              setSelectedBiteId(patient.bite_incident?.bite_id ?? null);
                              setCardModalOpen(true);
                            }}
                            sx={{
                              textTransform: 'none',
                              fontSize: '11px',
                              fontWeight: 600,
                              py: 0.5,
                              px: 1.25,
                              borderRadius: '6px',
                              borderColor: isDark ? 'rgba(255, 255, 255, 0.2)' : '#cbd5e1',
                              color: isDark ? '#cbd5e1' : '#475569',
                              bgcolor: isDark ? 'rgba(255, 255, 255, 0.05)' : '#ffffff',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 0.5,
                              boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
                              minWidth: 'auto',
                              '&:hover': {
                                bgcolor: isDark ? 'rgba(255, 255, 255, 0.1)' : '#f8fafc',
                                borderColor: isDark ? '#94a3b8' : '#94a3b8',
                                color: isDark ? '#ffffff' : '#0f172a',
                              },
                            }}
                          >
                            <HugeiconsIcon icon={ViewIcon} size={14} />
                            Card
                          </Button>
                        </Tooltip>
                      </Box>
                    </Box>
                  </Box>
                </Paper>
              );
            })}
                </Stack>
              </>
            );
          })()}

          {/* Server-side Pagination Controls */}
          <Box data-walkthrough="vax-sched-pagination">
            <TablePager
              count={totalCount}
              page={page}
              rowsPerPage={rowsPerPage}
              onPageChange={(newPage) => setPage(newPage)}
              onRowsPerPageChange={(newRowsPerPage) => setRowsPerPage(newRowsPerPage)}
              rowsPerPageOptions={[10, 25, 50]}
            />
          </Box>
        </Paper>
      )}

      {/* Form 3 Vaccination Record Modal */}
      {canRecordDose && showRecordForm && selectedRecordPatient && (
        <VaccinationRecordForm
          open={showRecordForm}
          entry={{
            patient: {
              patient_id: selectedRecordPatient.patient_id,
              id: selectedRecordPatient.patient_id,
              name: selectedRecordPatient.full_name,
              full_name: selectedRecordPatient.full_name,
              patient_number: selectedRecordPatient.patient_number,
              age: selectedRecordPatient.age,
              gender: selectedRecordPatient.gender,
              contact_number: selectedRecordPatient.contact_number,
              email: selectedRecordPatient.email,
            },
            queue_id: null,
            incident: selectedRecordPatient.bite_incident,
            next_appointment: selectedRecordPatient.next_appointment,
          }}
          onClose={() => {
            setShowRecordForm(false);
            setSelectedRecordPatient(null);
          }}
          onSave={() => {
            const patientName = selectedRecordPatient?.full_name;
            setShowRecordForm(false);
            setSelectedRecordPatient(null);
            fetchJourneyData();
            setSuccessModal({
              isOpen: true,
              title: 'Vaccination Dose Recorded',
              message: patientName
                ? `Vaccination dose for ${patientName} has been successfully recorded.`
                : 'Vaccination dose has been successfully recorded.',
            });
          }}
        />
      )}

      {/* Tagoloan Official Treatment Card Modal */}
      {cardModalOpen && selectedPatientId && (
        <TagoloanTreatmentCardModal
          open={cardModalOpen}
          patientId={selectedPatientId}
          biteId={selectedBiteId}
          onClose={() => {
            setCardModalOpen(false);
            setSelectedPatientId(null);
            setSelectedBiteId(null);
            fetchJourneyData();
          }}
          onSaved={() => {
            fetchJourneyData();
          }}
        />
      )}

      {/* Batch Treatment Card Print Modal (2 Cards per Sheet) */}
      {batchPrintOpen && selectedPatientsForPrint.length > 0 && (
        <BatchTreatmentCardPrintModal
          open={batchPrintOpen}
          onClose={() => setBatchPrintOpen(false)}
          items={selectedPatientsForPrint}
        />
      )}

      {/* 1-Click Multi-Channel Recall Dialog */}
      <Dialog open={Boolean(recallTarget)} onClose={() => setRecallTarget(null)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 1 }}>
          <Box sx={{ color: isRecallTargetOverdue ? '#dc2626' : '#2563eb', display: 'flex', alignItems: 'center' }}>
            <HugeiconsIcon icon={isRecallTargetOverdue ? AlertCircleIcon : Notification01Icon} size={22} />
          </Box>
          {isRecallTargetOverdue ? 'Missed Appointment Recall' : 'Reminder Settings'}
        </DialogTitle>
        <DialogContent dividers>
          {recallTarget && (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <Alert severity={isRecallTargetOverdue ? 'warning' : 'info'} sx={{ borderRadius: '8px' }}>
                <strong>{recallTarget.full_name}</strong>: appointment on {recallTarget.next_appointment?.scheduled_date_formatted || recallTarget.next_appointment?.scheduled_date}.
                {isRecallTargetOverdue ? ' This appointment is overdue.' : ' Manage preferences for future reminders here.'}
              </Alert>

              <Box>
                <Typography variant="subtitle2" sx={{ fontWeight: 600, color: '#334155', mb: 1 }}>
                  Select Alert Delivery Channel:
                </Typography>
                <RadioGroup
                  row
                  value={recallChannel}
                  onChange={(e) => setRecallChannel(e.target.value as any)}
                >
                  <FormControlLabel value="all" control={<Radio size="small" />} label="All Available (SMS + Email + In-App)" />
                  <FormControlLabel value="sms" control={<Radio size="small" />} label="SMS Only" disabled={!channels.sms} />
                  <FormControlLabel value="email" control={<Radio size="small" />} label="Email Only" disabled={!channels.email} />
                  <FormControlLabel value="in_app" control={<Radio size="small" />} label="In-App Only" />
                </RadioGroup>
              </Box>

              <Box>
                <Typography variant="subtitle2" sx={{ fontWeight: 600, color: '#334155', mb: 1 }}>
                  Recipient Contact Details on File:
                </Typography>
                <Paper sx={{ p: 1.5, bgcolor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, color: '#475569', fontSize: '13px' }}>
                    <HugeiconsIcon icon={SmartPhone01Icon} size={16} />
                    <strong>Phone (SMS):</strong> {recallTarget.contact_number || 'None'}
                  </Box>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, color: '#475569', fontSize: '13px' }}>
                    <HugeiconsIcon icon={Mail01Icon} size={16} />
                    <strong>Email:</strong> {recallTarget.email || 'None'}
                  </Box>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, color: '#475569', fontSize: '13px' }}>
                    <HugeiconsIcon icon={Notification01Icon} size={16} />
                    <strong>Mobile App Account:</strong> {recallTarget.channel === 'online' ? 'Active Linked Account' : 'Unlinked Walk-in'}
                  </Box>
                </Paper>
              </Box>

              <Box>
                <Typography variant="subtitle2">Patient communication preferences</Typography>
                <FormControlLabel control={<Checkbox checked={preferences.sms} onChange={e => setPreferences(p => ({ ...p, sms: e.target.checked }))} />} label="Allow SMS reminders" />
                <FormControlLabel control={<Checkbox checked={preferences.email} onChange={e => setPreferences(p => ({ ...p, email: e.target.checked }))} />} label="Allow email reminders" />
                <FormControlLabel control={<Checkbox checked={consentConfirmed} onChange={e => setConsentConfirmed(e.target.checked)} />} label="I confirmed these preferences with the patient or authorized guardian." />
                <Button onClick={savePreferences} disabled={!consentConfirmed || savingPreferences || !messagingLoaded}>Save preferences</Button>
                <Typography variant="caption" sx={{ display: 'block', color: '#64748b', mt: 0.5 }}>
                  {isDefaultPreferences
                    ? 'SMS and email PEP vaccination reminders are enabled by default. Uncheck and save if the patient wishes to opt out. In-App notifications are delivered to linked mobile accounts.'
                    : 'Save changes before sending. Opted-out channels are suppressed for both automated and manual reminders. In-App notifications are delivered to linked mobile accounts.'}
                </Typography>
              </Box>
              <Box>
                <Typography variant="subtitle2">Recent delivery history</Typography>
                <Button size="small" onClick={async () => {
                  try {
                    const res = await api.get(`/appointments/${recallTarget.next_appointment?.appointment_id}/reminders`);
                    setDeliveryHistory(res.data.logs.data);
                  } catch { setFeedback({ message: 'Could not refresh delivery history.', severity: 'error' }); }
                }}>Refresh history</Button>
                <Typography variant="caption" sx={{ display: 'block' }}>Accepted means the provider accepted the message; delivered requires confirmation. Legacy records are unverified. Showing the latest 25 entries.</Typography>
                {deliveryHistory.map(item => <Box key={item.id}>
                  <Typography variant="body2">{item.channel}: {item.delivery_status.replaceAll('_', ' ')}{item.delivery?.error_code ? ` (${item.delivery.error_code.replaceAll('_', ' ')})` : ''} - {new Date(item.created_at).toLocaleString()}{item.sms_estimate ? ` - estimated ${item.sms_estimate.segments} SMS segment(s)` : ''}</Typography>
                  {item.delivery && ['failed', 'skipped'].includes(item.delivery_status) && <Button size="small" onClick={async () => {
                    try {
                      const res = await api.post(`/appointments/${recallTarget.next_appointment?.appointment_id}/reminders/${item.delivery!.id}/retry`);
                      setFeedback({ message: res.data.message, severity: 'info' });
                      const history = await api.get(`/appointments/${recallTarget.next_appointment?.appointment_id}/reminders`);
                      setDeliveryHistory(history.data.logs.data);
                    } catch (err: any) { setFeedback({ message: err.response?.data?.message || 'Could not retry message.', severity: 'error' }); }
                  }}>Retry</Button>}
                </Box>)}
              </Box>
              <Box>
                <Typography variant="subtitle2" sx={{ fontWeight: 600, color: '#334155', mb: 1 }}>
                  Optional Custom Recall Message:
                </Typography>
                <TextField
                  fullWidth
                  multiline
                  rows={3}
                  value={recallMessage}
                  helperText="Leave blank to use the clinic-specific appointment reminder. Avoid unnecessary medical details."
                  onChange={(e) => setRecallMessage(e.target.value)}
                  slotProps={{ htmlInput: { maxLength: 1000 } }}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '8px', fontSize: '13px' } }}
                />
              </Box>
            </Box>
          )}
        </DialogContent>
        {getRecallDisabledReason() && (
          <Box sx={{ px: 3, pt: 1.5, pb: 0 }}>
            <Alert
              severity={!isRecallTargetOverdue ? 'info' : 'warning'}
              icon={<HugeiconsIcon icon={AlertCircleIcon} size={18} />}
              sx={{
                py: 0.5,
                px: 1.5,
                fontSize: '12.5px',
                borderRadius: '8px',
                '& .MuiAlert-message': { py: 0.25 },
              }}
            >
              {getRecallDisabledReason()}
            </Alert>
          </Box>
        )}
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setRecallTarget(null)} disabled={sendingRecall || savingPreferences} sx={{ textTransform: 'none' }}>
            Cancel
          </Button>
          <Tooltip title={getRecallDisabledReason() || ''} arrow disableHoverListener={!getRecallDisabledReason()}>
            <span>
              <Button
                variant="contained"
                color="error"
                onClick={handleSendSingleRecall}
                disabled={Boolean(getRecallDisabledReason())}
                sx={{
                  textTransform: 'none',
                  fontWeight: 600,
                  borderRadius: '8px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.75,
                }}
              >
                <HugeiconsIcon icon={MailSend01Icon} size={16} />
                {sendingRecall ? 'Dispatching...' : 'Dispatch Alert Now'}
              </Button>
            </span>
          </Tooltip>
        </DialogActions>
      </Dialog>

      {/* Bulk Recall Dialog */}
      <Dialog open={bulkRecallOpen} onClose={() => setBulkRecallOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 1 }}>
          <Box sx={{ color: '#dc2626', display: 'flex', alignItems: 'center' }}>
            <HugeiconsIcon icon={Megaphone01Icon} size={22} />
          </Box>
          Bulk Missed Dose Recall
        </DialogTitle>
        <DialogContent dividers>
          <Typography variant="body2" sx={{ color: '#475569', mb: 2 }}>
            You are about to dispatch urgent multi-channel recall alerts to <strong>{kpi.overdue_missed} overdue patients</strong>.
          </Typography>
          <FormControl fullWidth size="small">
            <InputLabel>Delivery Channel</InputLabel>
            <Select
              value={bulkChannel}
              label="Delivery Channel"
              onChange={(e) => setBulkChannel(e.target.value as any)}
            >
              <MenuItem value="all">All Channels (SMS, Email, In-App)</MenuItem>
              <MenuItem value="sms" disabled={!channels.sms}>SMS Only</MenuItem>
              <MenuItem value="email" disabled={!channels.email}>Email Only</MenuItem>
              <MenuItem value="in_app">In-App Only</MenuItem>
            </Select>
          </FormControl>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setBulkRecallOpen(false)} disabled={sendingBulk} sx={{ textTransform: 'none' }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            color="error"
            onClick={handleSendBulkRecall}
            disabled={sendingBulk}
            sx={{
              textTransform: 'none',
              fontWeight: 600,
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              gap: 0.75,
            }}
          >
            <HugeiconsIcon icon={MailSend01Icon} size={16} />
            {sendingBulk ? 'Dispatching...' : `Send to ${kpi.overdue_missed} Patients`}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Feedback Toast (errors/info only) */}
      {feedback && (
        <Snackbar
          open={Boolean(feedback)}
          autoHideDuration={5000}
          onClose={() => setFeedback(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        >
          <Alert severity={feedback.severity} onClose={() => setFeedback(null)} sx={{ borderRadius: '8px' }}>
            {feedback.message}
          </Alert>
        </Snackbar>
      )}

      {/* Success Modal */}
      {successModal?.isOpen && (
        <ConfirmationDialog
          title={successModal.title}
          message={successModal.message}
          confirmLabel="Done"
          hideCancel
          variant="success"
          autoClose={3500}
          onConfirm={() => setSuccessModal(null)}
          onClose={() => setSuccessModal(null)}
        />
      )}

      {/* Record Not Found Modal */}
      {recordNotFoundDialog && (
        <ConfirmationDialog
          title="Patient Record Not Found"
          message="The referenced patient or vaccination schedule record could not be found or has been removed from this clinic."
          confirmLabel="Dismiss"
          hideCancel
          variant="danger"
          onConfirm={() => {
            setRecordNotFoundDialog(false);
            const nextParams = new URLSearchParams(searchParams);
            nextParams.delete('patient_id');
            nextParams.delete('appointment_id');
            nextParams.delete('dose');
            nextParams.delete('status_context');
            setSearchParams(nextParams, { replace: true });
          }}
          onClose={() => {
            setRecordNotFoundDialog(false);
            const nextParams = new URLSearchParams(searchParams);
            nextParams.delete('patient_id');
            nextParams.delete('appointment_id');
            nextParams.delete('dose');
            nextParams.delete('status_context');
            setSearchParams(nextParams, { replace: true });
          }}
        />
      )}
    </Box>
  );
}
