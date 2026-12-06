import { useState, useEffect, useRef, useCallback } from 'react';

import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  FormControl,
  IconButton,
  InputAdornment,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  Stack,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Clock01Icon,
  SmartPhone01Icon,
  Calendar03Icon,
  AlertCircleIcon,
  UserMultiple02Icon,
  Medicine01Icon,
  Search01Icon,
  RefreshIcon,
  ViewIcon,
  Cancel01Icon,
} from '@hugeicons/core-free-icons';
import { DataTable, TablePager } from '../../../components/data-display';
import type { ColumnDef } from '../../../components/data-display';
import VaccinationRecordForm from '../../vaccinations/components/VaccinationRecordForm';
import TagoloanTreatmentCardModal from '../../vaccinations/components/TagoloanTreatmentCardModal';
import ReturningPatientCheckInModal from '../components/ReturningPatientCheckInModal';
import ConfirmationDialog from '../../../components/feedback/ConfirmationDialog';
import StatCard from '../../../components/common/StatCard/StatCard';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ROUTES } from '../../../shared/config/routes';
import { useClinicModuleConfig } from '../../../hooks/useClinicModuleConfig';
import { highlightRecordElement } from '../../../shared/utils/notificationNavigation';
import { useAuth } from '../../../shared/contexts/AuthContext';
import { useEcho } from '../../../shared/hooks/useEcho';

import api from '../../../shared/services/api';
import {
  extractDateString,
  getCurrentEpisodeTreatmentRecord,
  getEpisodePlanType,
  getLatestBiteIncident,
  getManilaDateString,
  getStation2RowActionState,
  hasCompletedCurrentEpisodeTriage,
  isAppointmentDueForCheckIn,
  isBoosterEpisode,
  isFollowUpAppointment,
  resolveStation2CheckInEndpoint,
  selectStation2NextAppointment,
} from '../utils/station2FollowUpRouting';

interface Patient {
  patient_id: number;
  patient_number: string;
  first_name: string;
  middle_name?: string;
  last_name: string;
  date_of_birth: string;
  gender: string;
  age: number;
  contact_number?: string;
  address?: string;
  emergency_contact?: string;
  membership_type?: string;
  registration_source?: string;
  created_at: string;
  status: string;
  appointments?: any[];
  queues?: any[];
  latest_treatment_record?: any;
}

export default function NursePatientListPage() {
  const navigate = useNavigate();
  const { user, clinic } = useAuth();
  const { echo, isConnected } = useEcho();
  const clinicId = clinic?.id ?? user?.clinic_id ?? null;
  const { isTreatmentModuleEnabled } = useClinicModuleConfig();
  const treatmentEnabled = isTreatmentModuleEnabled();

  // Default to Due Today so nurses immediately see patients requiring dose administration today
  const [tab, setTab] = useState<'due_today' | 'online' | 'upcoming' | 'overdue' | 'all'>('due_today');
  const [doseFilter, setDoseFilter] = useState<'all' | '3' | '7' | 'booster'>('all');
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(15);
  const [totalCount, setTotalCount] = useState(0);
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [showForm3, setShowForm3] = useState(false);
  const [selectedCardPatientId, setSelectedCardPatientId] = useState<number | null>(null);
  const [selectedCardBiteId, setSelectedCardBiteId] = useState<number | null>(null);
  const [showTreatmentCardModal, setShowTreatmentCardModal] = useState(false);
  const [checkingInId, setCheckingInId] = useState<number | null>(null);
  const [checkInTarget, setCheckInTarget] = useState<{ patient: Patient; endpoint: string } | null>(null);
  const [patientToCancelCheckIn, setPatientToCancelCheckIn] = useState<Patient | null>(null);
  const [cancellingCheckInId, setCancellingCheckInId] = useState<number | null>(null);

  // Stats for top summary cards
  const [kpiStats, setKpiStats] = useState({
    dueToday: 0,
    online: 0,
    upcoming: 0,
    overdue: 0,
    total: 0,
  });

  const [snackbar, setSnackbar] = useState<{ open: boolean; message: string; severity: 'success' | 'error' }>({
    open: false, message: '', severity: 'success',
  });
  const toast = (message: string, severity: 'success' | 'error' = 'success') =>
    setSnackbar({ open: true, message, severity });

  const [searchParams] = useSearchParams();
  const patientIdParam = searchParams.get('patient_id');
  const tabParam = searchParams.get('tab');
  const doseParam = searchParams.get('dose');

  const [statusChangeAlert, setStatusChangeAlert] = useState<string | null>(null);
  const [patientNotFound, setPatientNotFound] = useState(false);

  useEffect(() => {
    if (tabParam && ['due_today', 'online', 'upcoming', 'overdue', 'all'].includes(tabParam)) {
      setTab(tabParam as any);
    }
  }, [tabParam]);

  useEffect(() => {
    if (doseParam && ['all', '3', '7', 'booster'].includes(doseParam)) {
      setDoseFilter(doseParam as any);
    }
  }, [doseParam]);

  const loadPatients = async () => {
    setLoading(true);
    try {
      const response = await api.get('/nurse/patients', {
        params: {
          tab,
          search: search || undefined,
          dose: doseFilter !== 'all' ? doseFilter : undefined,
          page: page + 1,
          per_page: rowsPerPage,
          patient_id: patientIdParam || undefined,
        },
      });
      const dataList = response.data.data || [];
      setPatients(dataList);
      setTotalCount(response.data.total || 0);

      if (response.data.target_page && response.data.target_page - 1 !== page) {
        setPage(response.data.target_page - 1);
      }
      if (response.data.target_status_changed) {
        setStatusChangeAlert(`Notice: Patient ${response.data.target_patient_name || ''} was scheduled for this visit, but their status has changed or their vaccination dose was already completed.`);
      } else {
        setStatusChangeAlert(null);
      }
      if (response.data.target_not_found) {
        setPatientNotFound(true);
      }

      setKpiStats({
        dueToday: response.data.due_today_count ?? 0,
        online: response.data.online_count ?? 0,
        upcoming: response.data.upcoming_count ?? 0,
        overdue: response.data.overdue_count ?? 0,
        total: response.data.all_count ?? response.data.total ?? dataList.length,
      });
    } catch (error: any) {
      toast(error.response?.data?.message || 'Failed to load patients', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!patientIdParam || loading || patients.length === 0) return;
    const targetId = parseInt(patientIdParam, 10);
    const exists = patients.some(p => p.patient_id === targetId);
    if (exists) {
      setTimeout(() => {
        highlightRecordElement(`nurse-patient-${targetId}`);
      }, 350);
    }
  }, [patientIdParam, loading, patients]);

  const handleCheckIn = (patient: Patient) => {
    const appt = getNextAppointment(patient);
    const todayStr = getManilaDateString();

    if (appt && !isFollowUpAppointment(appt)) {
      toast(
        'Mobile bite consultations must be checked in from Registration using the submitted bite intake before they enter the Doctor queue.',
        'error',
      );
      return;
    }

    if (appt && !isAppointmentDueForCheckIn(appt, todayStr)) {
      const scheduledDate = parseAppointmentDate(appt);
      const scheduledLabel = scheduledDate
        ? scheduledDate.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          })
        : 'a future date';
      toast(`This follow-up dose is scheduled for ${scheduledLabel} and cannot be checked in before its scheduled date.`, 'error');
      return;
    }

    const endpoint = resolveStation2CheckInEndpoint(patient.patient_id, appt);
    setCheckInTarget({ patient, endpoint });
  };

  const handleCancelCheckIn = async () => {
    if (!patientToCancelCheckIn) return;
    setCancellingCheckInId(patientToCancelCheckIn.patient_id);
    try {
      const response = await api.post(`/appointments/patient/${patientToCancelCheckIn.patient_id}/cancel-check-in`);
      const msg = response.data?.message || 'Check-in cancelled successfully';
      toast(msg, 'success');
      setPatientToCancelCheckIn(null);
      await loadPatients();
    } catch (err: any) {
      toast(err.response?.data?.message || 'Failed to cancel check-in', 'error');
    } finally {
      setCancellingCheckInId(null);
    }
  };

  useEffect(() => {
    loadPatients();
  }, [tab, page, rowsPerPage, doseFilter]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (!document.hidden) loadPatients();
    };
    const interval = setInterval(() => {
      if (!document.hidden) loadPatients();
    }, 30000);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [tab, page, rowsPerPage, doseFilter]);

  // Real-time WebSocket live updates for appointments and queue changes
  const liveReloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasConnectedRef = useRef<boolean>(false);

  const scheduleLoadPatients = useCallback(() => {
    if (liveReloadTimerRef.current) {
      clearTimeout(liveReloadTimerRef.current);
    }
    liveReloadTimerRef.current = setTimeout(() => {
      void loadPatients();
      liveReloadTimerRef.current = null;
    }, 250);
  }, []);

  // Reconnection recovery
  useEffect(() => {
    if (isConnected && !wasConnectedRef.current) {
      void loadPatients();
    }
    wasConnectedRef.current = isConnected;
  }, [isConnected]);

  useEffect(() => {
    if (!echo || !clinicId) return;

    const channelName = `clinic.${clinicId}.queue`;
    let channel: any;

    const handleLiveEvent = () => {
      scheduleLoadPatients();
    };

    try {
      channel = echo.private(channelName);
      channel.listen('.appointment.changed', handleLiveEvent);
      channel.listen('.queue.updated', handleLiveEvent);
    } catch (err) {
      console.warn('[Echo] NursePatientListPage subscription warning:', err);
    }

    return () => {
      if (liveReloadTimerRef.current) {
        clearTimeout(liveReloadTimerRef.current);
      }
      if (channel) {
        try {
          channel.stopListening('.appointment.changed', handleLiveEvent);
          channel.stopListening('.queue.updated', handleLiveEvent);
        } catch {}
      }
    };
  }, [echo, clinicId, scheduleLoadPatients]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (page === 0) loadPatients();
      else setPage(0);
    }, 500);
    return () => clearTimeout(timer);
  }, [search]);

  const getDoseStatus = (patient: Patient) => {
    const record = getCurrentEpisodeTreatmentRecord(patient);
    if (!record || record.dose_number === null || record.dose_number === undefined) {
      return { label: 'No doses', bg: '#f3f4f6', color: '#6b7280', border: '#e5e7eb' };
    }

    const latestIncident = getLatestBiteIncident(patient);
    const isBooster = isBoosterEpisode(latestIncident);

    if (isBooster) {
      if (record.dose_number === 0) {
        return { label: 'Booster 1', bg: '#d1fae5', color: '#065f46', border: '#a7f3d0' };
      }
      if (record.dose_number === 3) {
        return { label: 'Booster 2', bg: '#d1fae5', color: '#065f46', border: '#a7f3d0' };
      }
    }

    const doseMap: Record<number, string> = {
      0: 'Day 0 (Initial)',
      3: 'Day 3 (Dose 1)',
      7: 'Day 7 (Dose 2)',
      14: 'Day 14 (Dose 3)',
      28: 'Day 28 (Dose 4)',
      90: 'Booster 1',
      365: 'Booster 2',
    };

    return {
      label: doseMap[record.dose_number] || `Dose ${record.dose_number}`,
      bg: '#d1fae5',
      color: '#065f46',
      border: '#a7f3d0',
    };
  };

  const getNextAppointment = (patient: Patient) => {
    return selectStation2NextAppointment(patient.appointments);
  };

  const parseAppointmentDate = (appt?: { scheduled_date?: string | null; appointment_date?: string | null } | null): Date | null => {
    const rawDate = appt?.scheduled_date || appt?.appointment_date;
    if (!rawDate) return null;
    const parsed = new Date(rawDate);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  };

  const getVaccinationStatus = (patient: Patient): { label: string; color: string; bg: string; border: string; subtext?: string } => {
    const activeQueue = (patient as any).queues?.[0];
    const appt = getNextAppointment(patient);
    if (activeQueue) {
      const apptDate = parseAppointmentDate(appt);
      const todayDate = new Date();
      const isPastAppt = Boolean(apptDate && apptDate < todayDate && apptDate.toDateString() !== todayDate.toDateString());
      const lateDays = apptDate && isPastAppt ? Math.floor((todayDate.getTime() - apptDate.getTime()) / (1000 * 60 * 60 * 24)) : 0;

      if (activeQueue.status === 'waiting') {
        if (isPastAppt) {
          return { label: `In Queue (Waiting · ${lateDays}d Late)`, color: '#92400e', bg: '#fef3c7', border: '#fde68a', subtext: 'Late Arrival' };
        }
        return { label: 'In Queue (Waiting)', color: '#047857', bg: '#ecfdf5', border: '#a7f3d0', subtext: `Queue #${activeQueue.queue_number || ''}` };
      }
      if (activeQueue.status === 'in_consultation' || activeQueue.status === 'called' || activeQueue.status === 'serving') {
        if (isPastAppt) {
          return { label: `In Triage (${lateDays}d Late)`, color: '#1d4ed8', bg: '#eff6ff', border: '#bfdbfe', subtext: 'Consultation / Triage' };
        }
        return { label: 'In Consultation', color: '#1d4ed8', bg: '#eff6ff', border: '#bfdbfe', subtext: `Queue #${activeQueue.queue_number || ''}` };
      }
    }

    const hasCompletedTriage = hasCompletedCurrentEpisodeTriage(patient);

    if (!hasCompletedTriage) {
      return { label: 'Awaiting Triage (Form 2)', color: '#b45309', bg: '#fef3c7', border: '#fde68a', subtext: 'Needs Consultation' };
    }

    const latestIncident = getLatestBiteIncident(patient);
    const planType = getEpisodePlanType(latestIncident);
    const isBooster = isBoosterEpisode(latestIncident);
    const isIncidentCompleted = latestIncident?.status?.toLowerCase() === 'completed';

    if (isIncidentCompleted && !appt) {
      if (planType === 'no_vaccine') {
        return {
          label: 'Completed',
          color: '#047857',
          bg: '#ecfdf5',
          border: '#a7f3d0',
          subtext: 'No Vaccine Indicated',
        };
      }
      return {
        label: isBooster ? 'Booster Complete' : 'Completed',
        color: '#047857',
        bg: '#ecfdf5',
        border: '#a7f3d0',
        subtext: isBooster ? 'Booster Series Done' : 'Primary Series Done',
      };
    }

    const record = getCurrentEpisodeTreatmentRecord(patient);

    if (!record || record.dose_number === null || record.dose_number === undefined) {
      const apptDate = parseAppointmentDate(appt);
      if (apptDate) {
        const today = new Date();
        if (apptDate < today && apptDate.toDateString() !== today.toDateString()) {
          const lateDays = Math.floor((today.getTime() - apptDate.getTime()) / (1000 * 60 * 60 * 24));
          return { label: 'Missed Booking', color: '#991b1b', bg: '#fef2f2', border: '#fecaca', subtext: `${lateDays}d overdue` };
        }
      }
      const readyLabel = isBooster ? 'Ready for Booster 1' : 'Ready for Dose 1 (Day 0)';
      if (appt?.status === 'confirmed') {
        return { label: 'Checked In', color: '#047857', bg: '#ecfdf5', border: '#a7f3d0', subtext: readyLabel };
      }
      return { label: readyLabel, color: '#047857', bg: '#ecfdf5', border: '#a7f3d0', subtext: 'Triage Completed' };
    }

    // Regimen completion logic:
    // DOH NRPCP Primary PEP complete when dose >= 7 (and < 90) with no pending appointments
    // Booster complete for doctor-ordered single_booster (Day 0), two_dose_booster (Day 3), or legacy 90/365
    const isPrimaryComplete = !isBooster && record.dose_number >= 7 && record.dose_number < 90;
    const isBoosterComplete =
      record.dose_number >= 365 ||
      (record.dose_number >= 90 && !appt) ||
      (planType === 'single_booster' && record.dose_number === 0 && !appt) ||
      (planType === 'two_dose_booster' && record.dose_number >= 3 && !appt);

    if ((isPrimaryComplete || isBoosterComplete) && !appt) {
      return {
        label: isBoosterComplete ? 'Booster Complete' : 'Completed',
        color: '#047857',
        bg: '#ecfdf5',
        border: '#a7f3d0',
        subtext: isBoosterComplete ? 'Booster Series Done' : 'Primary Series Done'
      };
    }

    if (appt) {
      const apptDate = parseAppointmentDate(appt);
      const today = new Date();
      const isToday = Boolean(apptDate && apptDate.toDateString() === today.toDateString());
      const isPast = Boolean(apptDate && apptDate < today && !isToday);

      if (apptDate && isPast) {
        const lateDays = Math.floor((today.getTime() - apptDate.getTime()) / (1000 * 60 * 60 * 24));
        return { label: 'Overdue', color: '#991b1b', bg: '#fef2f2', border: '#fecaca', subtext: `${lateDays}d Past Schedule` };
      }

      if (appt.status === 'confirmed') {
        return { label: 'Checked In / Ready for Dose', color: '#047857', bg: '#ecfdf5', border: '#a7f3d0', subtext: 'In Treatment Queue' };
      }

      if (isToday) {
        return { label: 'Due Today', color: '#047857', bg: '#ecfdf5', border: '#a7f3d0', subtext: appt.time_slot || 'Regular hours' };
      }
    }

    return { label: 'In Progress', color: '#1d4ed8', bg: '#eff6ff', border: '#bfdbfe', subtext: 'Awaiting Next Schedule' };
  };

  const today = new Date().toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  });

  const columns: ColumnDef<Patient>[] = [
    {
      key: 'patient_id',
      header: 'PATIENT #',
      align: 'center',
      width: '100px',
      render: (patient) => (
        <Box data-walkthrough="nurse-col-patient-id" sx={{ display: 'flex', justifyContent: 'center' }}>
          <Box sx={{ display: 'inline-flex', alignItems: 'center', px: 1.25, py: 0.25, bgcolor: '#f3f4f6', border: '1px solid #e5e7eb', borderRadius: 1.5, fontSize: 12, fontWeight: 700, fontFamily: 'monospace', color: '#374151' }}>
            #{patient.patient_id}
          </Box>
        </Box>
      ),
    },
    {
      key: 'name',
      header: 'PATIENT NAME',
      render: (patient) => {
        const isOnline = Boolean(
          patient.registration_source === 'mobile' ||
          patient.registration_source === 'online' ||
          (patient as any).appointments?.some((a: any) => a.booked_by_account_id) ||
          (patient as any).bite_intakes?.length ||
          ((patient as any).accounts && (patient as any).accounts.length > 0)
        );
        return (
          <Box data-walkthrough="nurse-col-patient-name">
            <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', mb: 0.25 }}>
              <Typography sx={{ fontWeight: 600, fontSize: 13.5, color: '#111827', lineHeight: 1.3 }}>
                {patient.last_name}, {patient.first_name} {patient.middle_name || ''}
              </Typography>
              {isOnline ? (
                <Chip
                  label="Online"
                  size="small"
                  sx={{
                    height: 20,
                    fontSize: 10,
                    fontWeight: 700,
                    bgcolor: '#e0f2fe',
                    color: '#0369a1',
                    border: '1px solid #bae6fd',
                  }}
                />
              ) : (
                <Chip
                  label="Walk-in"
                  size="small"
                  sx={{
                    height: 20,
                    fontSize: 10,
                    fontWeight: 600,
                    bgcolor: '#f3f4f6',
                    color: '#4b5563',
                    border: '1px solid #e5e7eb',
                  }}
                />
              )}
            </Stack>
            <Typography sx={{ fontSize: 12, color: '#6b7280' }}>
              {patient.age}y · {patient.gender} {patient.contact_number ? `· ${patient.contact_number}` : ''}
            </Typography>
          </Box>
        );
      },
    },
    {
      key: 'last_dose',
      header: 'LAST DOSE',
      align: 'center',
      render: (patient) => {
        const status = getDoseStatus(patient);
        const record = getCurrentEpisodeTreatmentRecord(patient);
        return (
          <Box data-walkthrough="nurse-col-last-dose" sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 44 }}>
            <Chip
              label={status.label}
              size="small"
              sx={{ bgcolor: status.bg, color: status.color, border: `1px solid ${status.border}`, fontSize: 11.5, fontWeight: 600, height: 24, mb: 0.25 }}
            />
            {record?.treatment_date ? (
              <Typography sx={{ fontSize: 11, color: '#6b7280', display: 'block', textAlign: 'center', lineHeight: 1.2 }}>
                Administered: {new Date(record.treatment_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
              </Typography>
            ) : (
              <Typography sx={{ fontSize: 11, color: '#9ca3af', display: 'block', textAlign: 'center', lineHeight: 1.2 }}>
                Not administered
              </Typography>
            )}
          </Box>
        );
      },
    },
    {
      key: 'status',
      header: 'STATUS',
      align: 'center',
      render: (patient) => {
        const status = getVaccinationStatus(patient);
        return (
          <Box data-walkthrough="nurse-col-status" sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 44 }}>
            <Chip
              label={status.label}
              size="small"
              sx={{ bgcolor: status.bg, color: status.color, border: `1px solid ${status.border}`, fontSize: 11.5, fontWeight: 600, height: 24, mb: 0.25 }}
            />
            {status.subtext ? (
              <Typography sx={{ fontSize: 11, color: '#6b7280', display: 'block', textAlign: 'center', lineHeight: 1.2 }}>
                {status.subtext}
              </Typography>
            ) : (
              <Typography sx={{ fontSize: 11, color: 'transparent', display: 'block', textAlign: 'center', lineHeight: 1.2, userSelect: 'none' }}>
                —
              </Typography>
            )}
          </Box>
        );
      },
    },
    {
      key: 'next_appointment',
      header: 'NEXT APPOINTMENT',
      render: (patient) => {
        const appt = getNextAppointment(patient);
        if (!appt) {
          return <Typography sx={{ fontSize: 12, color: '#9ca3af' }}>—</Typography>;
        }

        const apptDate = parseAppointmentDate(appt);
        const todayDate = new Date();
        const isToday = Boolean(apptDate && apptDate.toDateString() === todayDate.toDateString());
        const isPast = Boolean(apptDate && apptDate < todayDate && !isToday);

        const doseMap: Record<number, string> = {
          0: 'Day 0 (Initial)',
          3: 'Day 3 (Dose 1)',
          7: 'Day 7 (Dose 2)',
          14: 'Day 14 (Dose 3)',
          28: 'Day 28 (Dose 4)',
          90: 'Booster 1',
          365: 'Booster 2',
        };

        const latestIncident = getLatestBiteIncident(patient);
        const isBoosterEpisodePlan = isBoosterEpisode(latestIncident);
        const currentRecord = getCurrentEpisodeTreatmentRecord(patient);

        const isBoosterAppt = appt.appointment_type === 'booster' || appt.notes?.toLowerCase()?.includes('booster');
        const useBoosterLabels = isBoosterEpisodePlan || isBoosterAppt;
        let fallbackTitle = useBoosterLabels ? 'Booster 1 (Day 0)' : 'Initial Consultation / Day 0';
        if (isBoosterAppt) {
          fallbackTitle = 'Booster Vaccination';
        } else if (appt.appointment_type === 'consultation') {
          fallbackTitle = 'Initial Consultation';
        } else if (currentRecord) {
          const prevDose = currentRecord.dose_number;
          if (prevDose === 0) fallbackTitle = useBoosterLabels ? 'Booster 2 (Day 3)' : 'Day 3 (Dose 1)';
          else if (prevDose === 3) fallbackTitle = 'Day 7 (Dose 2)';
          else if (prevDose !== null && prevDose !== undefined && prevDose >= 7 && prevDose < 90) fallbackTitle = 'Booster 1';
          else if (prevDose !== null && prevDose !== undefined && prevDose >= 90) fallbackTitle = 'Booster 2';
          else fallbackTitle = 'Follow-up Dose';
        }
        let appointmentTitle = fallbackTitle;
        if (appt.dose_number !== undefined && appt.dose_number !== null) {
          if (useBoosterLabels && appt.dose_number === 0) {
            appointmentTitle = 'Booster 1 (Day 0)';
          } else if (useBoosterLabels && appt.dose_number === 3) {
            appointmentTitle = 'Booster 2 (Day 3)';
          } else if (doseMap[appt.dose_number]) {
            appointmentTitle = doseMap[appt.dose_number];
          }
        }

        if (appt.status === 'confirmed') {
          return (
            <Box data-walkthrough="nurse-col-next-appointment">
              <Typography sx={{ fontSize: 13, fontWeight: 600, color: '#047857' }}>
                {appointmentTitle}
              </Typography>
              <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: '#059669' }}>
                Checked In / Ready for Dose
              </Typography>
            </Box>
          );
        }

        const activeQueue = (patient as any).queues?.[0];
        const isCurrentlyInClinic = activeQueue && ['waiting', 'called', 'serving', 'in_consultation'].includes(activeQueue.status);

        if (isCurrentlyInClinic) {
          return (
            <Box data-walkthrough="nurse-col-next-appointment">
              <Typography sx={{ fontSize: 13, fontWeight: 600, color: isPast ? '#b45309' : '#047857' }}>
                {appointmentTitle}
              </Typography>
              <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: isPast ? '#d97706' : '#059669' }}>
                {isPast && apptDate
                  ? `In Clinic Today (Queue #${activeQueue.queue_number || ''} · ${Math.floor((todayDate.getTime() - apptDate.getTime()) / (1000 * 60 * 60 * 24))}d Late Arrival)` 
                  : `In Clinic Today (Queue #${activeQueue.queue_number || ''})`}
              </Typography>
            </Box>
          );
        }

        return (
          <Box data-walkthrough="nurse-col-next-appointment">
            <Typography sx={{ fontSize: 13, fontWeight: 600, color: isPast ? '#991b1b' : isToday ? '#047857' : '#111827' }}>
              {appointmentTitle}
            </Typography>
            <Typography sx={{ fontSize: 11.5, fontWeight: isToday || isPast ? 700 : 400, color: isPast ? '#dc2626' : isToday ? '#059669' : '#6b7280' }}>
              {isToday
                ? `Scheduled Today (${appt.time_slot || 'regular'})`
                : isPast && apptDate
                ? `Missed / No Show (${Math.floor((todayDate.getTime() - apptDate.getTime()) / (1000 * 60 * 60 * 24))}d ago)`
                : apptDate
                ? apptDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                : 'Unscheduled'}
            </Typography>
            {appt.schedule_drift_days && appt.schedule_drift_days !== 0 ? (
              <Tooltip title={appt.schedule_adjustment_reason || 'Schedule adjusted for clinic operating hours'}>
                <Typography component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.3, fontSize: 10, bgcolor: '#fef3c7', color: '#92400e', px: 0.7, py: 0.1, borderRadius: 1, fontWeight: 700, mt: 0.3 }}>
                  ℹ️ {appt.schedule_drift_days > 0 ? `+${appt.schedule_drift_days}d` : `${appt.schedule_drift_days}d`} drift
                </Typography>
              </Tooltip>
            ) : null}
          </Box>
        );
      },
    },
    {
      key: 'actions',
      header: 'ACTIONS',
      align: 'center',
      render: (patient) => {
        const appt = getNextAppointment(patient);
        const todayStr = getManilaDateString();
        const actionState = getStation2RowActionState(patient, treatmentEnabled, todayStr);

        // Defensive UI guard: boosters must be registered and approved in Form 2,
        // never checked in or recorded directly from Station 2.
        if (actionState === 'booster_requires_doctor') {
          return (
            <Tooltip title="Register the booster request, then wait for Doctor assessment and Form 2 approval.">
              <Chip
                label="Doctor assessment required"
                size="small"
                sx={{ fontSize: 10.5, fontWeight: 700, bgcolor: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe' }}
              />
            </Tooltip>
          );
        }

        // Defensive UI guard: mobile bite consultations must be checked in at Registration
        // using the submitted bite intake before entering the Doctor queue.
        if (actionState === 'consultation_requires_registration') {
          return (
            <Stack data-walkthrough="nurse-col-actions" direction="row" spacing={1} sx={{ justifyContent: 'center', alignItems: 'center' }}>
              <Tooltip title="Mobile bite consultations must be checked in from Registration using the submitted bite intake before entering the Doctor queue.">
                <Chip
                  label="Check in at Registration"
                  size="small"
                  sx={{ fontSize: 10.5, fontWeight: 700, bgcolor: '#fef3c7', color: '#92400e', border: '1px solid #fde68a' }}
                />
              </Tooltip>
              <Tooltip title="View Treatment Record Card (Printable)">
                <IconButton
                  data-walkthrough="nurse-action-view-card"
                  size="small"
                  onClick={() => {
                    setSelectedCardPatientId(patient.patient_id);
                    setSelectedCardBiteId((patient as any).bite_id ?? (patient as any).latest_bite_incident?.bite_id ?? (patient as any).bite_incidents?.[0]?.bite_id ?? null);
                    setShowTreatmentCardModal(true);
                  }}
                  sx={{
                    color: '#4b5563',
                    bgcolor: '#f3f4f6',
                    border: '1px solid #e5e7eb',
                    borderRadius: 1.5,
                    width: 32,
                    height: 32,
                    '&:hover': { bgcolor: '#e5e7eb', color: '#111827' },
                  }}
                >
                  <HugeiconsIcon icon={ViewIcon} size={15} />
                </IconButton>
              </Tooltip>
            </Stack>
          );
        }

        const futureDateStr = extractDateString(appt?.scheduled_date || appt?.appointment_date);
        const futureDateLabel = futureDateStr
          ? new Date(`${futureDateStr}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
          : '';

        return (
          <Stack data-walkthrough="nurse-col-actions" direction="row" spacing={1} sx={{ justifyContent: 'center', alignItems: 'center' }}>
            {actionState === 'series_completed' ? (
              <Button
                data-walkthrough="nurse-action-view-card"
                size="small"
                variant="outlined"
                onClick={() => {
                  setSelectedCardPatientId(patient.patient_id);
                  setSelectedCardBiteId((patient as any).bite_id ?? (patient as any).latest_bite_incident?.bite_id ?? (patient as any).bite_incidents?.[0]?.bite_id ?? null);
                  setShowTreatmentCardModal(true);
                }}
                startIcon={<HugeiconsIcon icon={ViewIcon} size={15} />}
                sx={{
                  fontSize: 12,
                  py: 0.4,
                  px: 1.5,
                  textTransform: 'none',
                  fontWeight: 600,
                  borderRadius: '6px',
                  borderColor: '#93c5fd',
                  color: '#1d4ed8',
                  bgcolor: '#eff6ff',
                  '&:hover': { bgcolor: '#dbeafe', borderColor: '#60a5fa' },
                }}
              >
                Completed · View Card
              </Button>
            ) : actionState === 'check_in' ? (
              <Button
                data-walkthrough="nurse-action-checkin"
                size="small"
                variant="contained"
                disabled={checkingInId === patient.patient_id}
                onClick={() => handleCheckIn(patient)}
                sx={{
                  fontSize: 12,
                  py: 0.4,
                  px: 1.5,
                  textTransform: 'none',
                  fontWeight: 600,
                  borderRadius: '6px',
                  bgcolor: '#10b981',
                  color: '#ffffff',
                  '&:hover': { bgcolor: '#059669' },
                }}
              >
                {checkingInId === patient.patient_id ? 'Checking in...' : 'Check In'}
              </Button>
            ) : actionState === 'scheduled_future' ? (
              <Tooltip title="Follow-up dose can be checked in on or after its scheduled date.">
                <Chip
                  label={futureDateLabel ? `Scheduled · ${futureDateLabel}` : 'Scheduled'}
                  size="small"
                  sx={{ fontSize: 11, fontWeight: 600, bgcolor: '#f3f4f6', color: '#4b5563', border: '1px solid #e5e7eb' }}
                />
              </Tooltip>
            ) : actionState === 'checked_in' ? (
              <>
                {treatmentEnabled && (
                  <Button
                    data-walkthrough="nurse-action-record-dose"
                    size="small"
                    variant="outlined"
                    onClick={() => {
                      setSelectedPatient(patient);
                      setShowForm3(true);
                    }}
                    startIcon={<HugeiconsIcon icon={Medicine01Icon} size={15} />}
                    sx={{
                      fontSize: 12,
                      py: 0.4,
                      px: 1.5,
                      textTransform: 'none',
                      fontWeight: 600,
                      borderRadius: '6px',
                      borderColor: '#bbf7d0',
                      color: '#166534',
                      bgcolor: '#f0fdf4',
                      '&:hover': { bgcolor: '#dcfce7', borderColor: '#86efac' },
                    }}
                  >
                    Record Dose (Form 3)
                  </Button>
                )}

                <Tooltip title="Cancel check-in (mistakenly clicked check-in)">
                  <Button
                    data-walkthrough="nurse-action-cancel-checkin"
                    size="small"
                    variant="outlined"
                    disabled={cancellingCheckInId === patient.patient_id}
                    onClick={() => setPatientToCancelCheckIn(patient)}
                    startIcon={<HugeiconsIcon icon={Cancel01Icon} size={14} />}
                    sx={{
                      fontSize: 12,
                      py: 0.4,
                      px: 1.2,
                      textTransform: 'none',
                      fontWeight: 600,
                      borderRadius: '6px',
                      borderColor: '#fecaca',
                      color: '#dc2626',
                      bgcolor: '#fef2f2',
                      '&:hover': { bgcolor: '#fee2e2', borderColor: '#f87171' },
                    }}
                  >
                    Cancel
                  </Button>
                </Tooltip>
              </>
            ) : null}

            <Tooltip title="View Treatment Record Card (Printable)">
              <IconButton
                data-walkthrough="nurse-action-view-card"
                size="small"
                onClick={() => {
                  setSelectedCardPatientId(patient.patient_id);
                  setSelectedCardBiteId((patient as any).bite_id ?? (patient as any).latest_bite_incident?.bite_id ?? (patient as any).bite_incidents?.[0]?.bite_id ?? null);
                  setShowTreatmentCardModal(true);
                }}
                sx={{
                  color: '#4b5563',
                  bgcolor: '#f3f4f6',
                  border: '1px solid #e5e7eb',
                  borderRadius: 1.5,
                  width: 32,
                  height: 32,
                  '&:hover': { bgcolor: '#e5e7eb', color: '#111827' },
                }}
              >
                <HugeiconsIcon icon={ViewIcon} size={15} />
              </IconButton>
            </Tooltip>
          </Stack>
        );
      },
    },
  ];

  const getPatientTargetDose = (patient: Patient): '3' | '7' | 'booster' | 'other' => {
    const appt = getNextAppointment(patient);
    if (appt) {
      const isBoosterAppt = appt.appointment_type === 'booster' ||
        appt.notes?.toLowerCase()?.includes('booster') ||
        (typeof appt.dose_number === 'number' && appt.dose_number >= 90);
      if (isBoosterAppt) return 'booster';

      const notes = (appt.notes || '').toLowerCase();
      if (appt.dose_number === 3 || notes.includes('day 3') || notes.includes('dose 1')) return '3';
      if (appt.dose_number === 7 || notes.includes('day 7') || notes.includes('dose 2')) return '7';

      // Fallback based on latest administered dose if appointment has no dose_number
      const prevDose = patient.latest_treatment_record?.dose_number;
      if (prevDose === 0) return '3';
      if (prevDose === 3) return '7';
      if (prevDose !== undefined && prevDose !== null && prevDose >= 7) return 'booster';
    }

    const activeQueue = (patient as any).queues?.[0];
    if (activeQueue) {
      const notes = ((activeQueue.check_in_notes || '') + ' ' + (activeQueue.consultation_notes || '')).toLowerCase();
      if (activeQueue.visit_type === 'booster' || notes.includes('booster')) return 'booster';
      if (notes.includes('day 3') || notes.includes('dose 1')) return '3';
      if (notes.includes('day 7') || notes.includes('dose 2')) return '7';
    }

    const prevDose = patient.latest_treatment_record?.dose_number;
    if (prevDose === 0) return '3';
    if (prevDose === 3) return '7';
    if (prevDose !== undefined && prevDose !== null && prevDose >= 7) return 'booster';

    return 'other';
  };

  const isMatchDose = (patient: Patient, filter: 'all' | '3' | '7' | 'booster') => {
    if (filter === 'all') return true;
    return getPatientTargetDose(patient) === filter;
  };

  const filteredPatients = patients.filter((p) => isMatchDose(p, doseFilter));

  return (
    <Box sx={{ px: 3 }}>
      {/* ── Header ── */}
      <Box sx={{ mb: 3, display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 2 }}>
        <Box>
          <Typography
            data-walkthrough="nurse-header"
            component="h1"
            sx={{
              fontFamily: 'Poppins',
              fontSize: '22px',
              fontWeight: 600,
              lineHeight: 1.25,
              letterSpacing: '-0.5px',
              color: 'var(--text-h, #111827)',
              mb: 0.5,
            }}
          >
            Station 2 · Follow-up Doses
          </Typography>
          {/* Breadcrumb */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '8px', fontSize: '13px' }}>
            <button
              onClick={() => navigate(ROUTES.DASHBOARD)}
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                color: '#3b82f6',
                fontFamily: 'Poppins',
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              Dashboard
            </button>
            <span style={{ color: '#9ca3af' }}>›</span>
            <span style={{ color: '#6b7280' }}>Treatment Queues</span>
            <span style={{ color: '#9ca3af' }}>›</span>
            <span style={{ color: '#6b7280' }}>Station 2: Follow-up Doses</span>
          </div>
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          {loading && <CircularProgress size={18} sx={{ color: '#10b981' }} />}
          <Tooltip title="Refresh Patients List">
            <IconButton data-walkthrough="nurse-refresh-btn" onClick={loadPatients} disabled={loading} sx={{ bgcolor: 'var(--card-bg-solid, #ffffff)', border: '1px solid var(--border-glow, #e0eae3)', borderRadius: 2, color: 'var(--text-m, #6b7280)' }}>
              <HugeiconsIcon icon={RefreshIcon} size={18} />
            </IconButton>
          </Tooltip>
        </Box>
      </Box>

      {!treatmentEnabled && (
        <Alert severity="warning" sx={{ mb: 2.5, borderRadius: 2 }}>
          <strong>Treatment Module is currently disabled for this clinic.</strong> Direct nurse check-ins and new Form 3 dose recording are disabled while patient schedules and history remain accessible in read-only mode.
        </Alert>
      )}

      {statusChangeAlert && (
        <Alert
          severity="info"
          sx={{ mb: 2.5, borderRadius: 2 }}
          onClose={() => setStatusChangeAlert(null)}
        >
          {statusChangeAlert}
        </Alert>
      )}

      {/* ── Top Circular Ring Summary Cards ── */}
      <Box data-walkthrough="nurse-kpi-cards" sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(3, 1fr)', md: 'repeat(5, 1fr)' }, gap: 2, mb: 3 }}>
        <Box data-walkthrough="nurse-kpi-due-today" sx={{ cursor: 'pointer' }} onClick={() => { setTab('due_today'); setPage(0); }}>
          <StatCard label="DUE TODAY" value={kpiStats.dueToday} color="info" total={kpiStats.total || 1} loading={loading} />
        </Box>
        <Box data-walkthrough="nurse-kpi-overdue" sx={{ cursor: 'pointer' }} onClick={() => { setTab('overdue'); setPage(0); }}>
          <StatCard label="OVERDUE DOSES" value={kpiStats.overdue} color="error" total={kpiStats.total || 1} loading={loading} />
        </Box>
        <Box data-walkthrough="nurse-kpi-online" sx={{ cursor: 'pointer' }} onClick={() => { setTab('online'); setPage(0); }}>
          <StatCard label="ONLINE APPOINTMENTS" value={kpiStats.online} color="primary" total={kpiStats.total || 1} loading={loading} />
        </Box>
        <Box data-walkthrough="nurse-kpi-upcoming" sx={{ cursor: 'pointer' }} onClick={() => { setTab('upcoming'); setPage(0); }}>
          <StatCard label="UPCOMING DOSES" value={kpiStats.upcoming} color="success" total={kpiStats.total || 1} loading={loading} />
        </Box>
        <Box data-walkthrough="nurse-kpi-total" sx={{ cursor: 'pointer' }} onClick={() => { setTab('all'); setPage(0); }}>
          <StatCard label="TOTAL TRACKED" value={kpiStats.total} color="info" total={kpiStats.total || 1} loading={loading} />
        </Box>
      </Box>

      {/* ── Tabs Bar with Soft Count Badges ── */}
      <Paper data-walkthrough="nurse-tabs-bar" elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 3, overflow: 'hidden', background: 'background.paper', mb: 3 }}>
        <Tabs
          value={tab}
          onChange={(_, v) => { setTab(v); setPage(0); }}
          sx={{
            borderBottom: '1px solid #f3f4f6',
            px: 2,
            '& .MuiTab-root': {
              textTransform: 'none',
              fontWeight: 600,
              fontSize: 13.5,
              minHeight: 48,
            },
            '& .Mui-selected': { color: '#10b981' },
            '& .MuiTabs-indicator': { bgcolor: '#10b981', height: 3, borderRadius: '3px 3px 0 0' },
          }}
        >
          <Tab
            label={
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                <span>Due Today</span>
                <Box sx={{ bgcolor: tab === 'due_today' ? '#eff6ff' : '#f3f4f6', color: tab === 'due_today' ? '#2563eb' : '#6b7280', px: 1, py: 0.1, borderRadius: 999, fontSize: 11, fontWeight: 700 }}>
                  {kpiStats.dueToday}
                </Box>
              </Stack>
            }
            value="due_today"
            icon={<HugeiconsIcon icon={Clock01Icon} size={17} />}
            iconPosition="start"
          />
          <Tab
            label={
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                <span>Online Bookings</span>
                <Box sx={{ bgcolor: tab === 'online' ? '#e0f2fe' : '#f3f4f6', color: tab === 'online' ? '#0284c7' : '#6b7280', px: 1, py: 0.1, borderRadius: 999, fontSize: 11, fontWeight: 700 }}>
                  {kpiStats.online}
                </Box>
              </Stack>
            }
            value="online"
            icon={<HugeiconsIcon icon={SmartPhone01Icon} size={17} />}
            iconPosition="start"
          />
          <Tab
            label={
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                <span>Upcoming</span>
                <Box sx={{ bgcolor: tab === 'upcoming' ? '#ecfdf5' : '#f3f4f6', color: tab === 'upcoming' ? '#047857' : '#6b7280', px: 1, py: 0.1, borderRadius: 999, fontSize: 11, fontWeight: 700 }}>
                  {kpiStats.upcoming}
                </Box>
              </Stack>
            }
            value="upcoming"
            icon={<HugeiconsIcon icon={Calendar03Icon} size={17} />}
            iconPosition="start"
          />
          <Tab
            label={
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                <span>Overdue</span>
                <Box sx={{ bgcolor: tab === 'overdue' ? '#fef2f2' : '#f3f4f6', color: tab === 'overdue' ? '#dc2626' : '#6b7280', px: 1, py: 0.1, borderRadius: 999, fontSize: 11, fontWeight: 700 }}>
                  {kpiStats.overdue}
                </Box>
              </Stack>
            }
            value="overdue"
            icon={<HugeiconsIcon icon={AlertCircleIcon} size={17} />}
            iconPosition="start"
          />
          <Tab
            label={
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                <span>All Patients</span>
                <Box sx={{ bgcolor: tab === 'all' ? '#e0e7ff' : '#f3f4f6', color: tab === 'all' ? '#3730a3' : '#6b7280', px: 1, py: 0.1, borderRadius: 999, fontSize: 11, fontWeight: 700 }}>
                  {kpiStats.total}
                </Box>
              </Stack>
            }
            value="all"
            icon={<HugeiconsIcon icon={UserMultiple02Icon} size={17} />}
            iconPosition="start"
          />
        </Tabs>
      </Paper>

      {/* ── Patient Table Container ── */}
      <Paper data-walkthrough="nurse-table-container" elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 3, overflow: 'hidden', background: 'background.paper', p: 3 }}>
        {/* Search Bar & Dose Filter */}
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 3, alignItems: 'stretch' }}>
          <TextField
            data-walkthrough="nurse-search-bar"
            fullWidth
            size="small"
            placeholder="Search by name, patient number, or contact phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <HugeiconsIcon icon={Search01Icon} size={16} color="#9ca3af" />
                  </InputAdornment>
                ),
              },
            }}
            sx={{
              flex: 1,
              '& .MuiOutlinedInput-root': {
                bgcolor: '#f9fafb',
                borderRadius: 2,
                fontSize: 13,
                height: 40,
                '& fieldset': { borderColor: '#e5e7eb' },
                '&:hover fieldset': { borderColor: '#9ca3af' },
                '&.Mui-focused fieldset': { borderColor: '#10b981', borderWidth: '1.5px' },
              },
            }}
          />

          <FormControl data-walkthrough="nurse-dose-filter" size="small" sx={{ minWidth: { xs: '100%', sm: 220 } }}>
            <InputLabel id="dose-filter-label" sx={{ fontSize: 13, fontWeight: 500 }}>
              Dose Filter
            </InputLabel>
            <Select
              labelId="dose-filter-label"
              id="dose-filter-select"
              value={doseFilter}
              label="Dose Filter"
              onChange={(e) => {
                setDoseFilter(e.target.value as 'all' | '3' | '7' | 'booster');
                setPage(0);
              }}
              sx={{
                bgcolor: '#f9fafb',
                borderRadius: 2,
                fontSize: 13,
                fontWeight: 600,
                height: 40,
                '& fieldset': { borderColor: '#e5e7eb' },
                '&:hover fieldset': { borderColor: '#9ca3af' },
                '&.Mui-focused fieldset': { borderColor: '#10b981', borderWidth: '1.5px' },
              }}
            >
              <MenuItem value="all" sx={{ fontSize: 13 }}>
                All Doses
              </MenuItem>
              <MenuItem value="3" sx={{ fontSize: 13, fontWeight: 600, color: '#047857' }}>
                Day 3 (Dose 1)
              </MenuItem>
              <MenuItem value="7" sx={{ fontSize: 13, fontWeight: 600, color: '#1d4ed8' }}>
                Day 7 (Dose 2)
              </MenuItem>
              <MenuItem value="booster" sx={{ fontSize: 13, fontWeight: 600, color: '#7c3aed' }}>
                Booster Doses
              </MenuItem>
            </Select>
          </FormControl>
        </Stack>

        <DataTable
          columns={columns}
          rows={filteredPatients}
          loading={loading}
          skeletonRows={rowsPerPage}
          rowKey={(p) => p.patient_id}
          rowId={(p) => `nurse-patient-${p.patient_id}`}
          emptyIcon={<HugeiconsIcon icon={Medicine01Icon} size={36} color="#d1d5db" />}
          emptyTitle="No patients found"
          emptySubtitle={
            tab === 'due_today'
              ? 'No patients scheduled for dose administration today'
              : tab === 'overdue'
              ? 'No overdue follow-up doses'
              : tab === 'online'
              ? 'No online appointment bookings found'
              : tab === 'upcoming'
              ? 'No upcoming doses scheduled'
              : 'Try adjusting your search or filters'
          }
        />

        <TablePager
          count={totalCount}
          page={page}
          rowsPerPage={rowsPerPage}
          onPageChange={setPage}
          onRowsPerPageChange={(n) => { setRowsPerPage(n); setPage(0); }}
        />
      </Paper>

      {/* Form 3 Tagoloan Treatment Card Modal */}
      {showForm3 && selectedPatient && (
        <VaccinationRecordForm
          open={showForm3}
          entry={{
            patient: {
              patient_id: selectedPatient.patient_id,
              name: `${selectedPatient.last_name}, ${selectedPatient.first_name}`,
              last_name: selectedPatient.last_name,
              first_name: selectedPatient.first_name,
              middle_name: selectedPatient.middle_name,
              age: selectedPatient.age,
              gender: selectedPatient.gender,
              address: selectedPatient.address,
            },
            queue_id: null,
          }}
          onClose={() => {
            setShowForm3(false);
            setSelectedPatient(null);
          }}
          onSave={() => {
            toast('Vaccination record saved successfully');
            loadPatients();
            setShowForm3(false);
            setSelectedPatient(null);
          }}
        />
      )}

      {/* Tagoloan Treatment Card (View / Printable) */}
      {showTreatmentCardModal && selectedCardPatientId && (
        <TagoloanTreatmentCardModal
          open={showTreatmentCardModal}
          patientId={selectedCardPatientId}
          biteId={selectedCardBiteId}
          onClose={() => {
            setShowTreatmentCardModal(false);
            setSelectedCardPatientId(null);
            setSelectedCardBiteId(null);
          }}
        />
      )}

      {/* Follow-Up Check-In Vitals Modal */}
      {checkInTarget && (
        <ReturningPatientCheckInModal
          open={Boolean(checkInTarget)}
          mode="nurse"
          patient={checkInTarget.patient as any}
          customEndpoint={checkInTarget.endpoint}
          onClose={() => setCheckInTarget(null)}
          onSuccess={async (modalData) => {
            setCheckInTarget(null);
            toast(modalData.message || 'Patient checked in successfully', 'success');
            setTab('due_today');
            setPage(0);
            await loadPatients();
          }}
        />
      )}

      {/* Cancel Check-in Confirmation Dialog */}
      {patientToCancelCheckIn && (
        <ConfirmationDialog
          variant="warning"
          title="Cancel Check-in?"
          message={
            <Box>
              <Typography sx={{ fontSize: 14, mb: 1, color: '#374151' }}>
                Are you sure you want to cancel the check-in for{' '}
                <strong>
                  {patientToCancelCheckIn.last_name}, {patientToCancelCheckIn.first_name}
                </strong>
                ?
              </Typography>
              <Typography sx={{ fontSize: 13, color: '#6b7280' }}>
                This will remove the patient from today's treatment queue and restore their scheduled appointment.
              </Typography>
            </Box>
          }
          confirmLabel={cancellingCheckInId ? 'Cancelling...' : 'Yes, Cancel Check-in'}
          cancelLabel="Keep Checked In"
          loading={Boolean(cancellingCheckInId)}
          onConfirm={handleCancelCheckIn}
          onCancel={() => setPatientToCancelCheckIn(null)}
          onClose={() => setPatientToCancelCheckIn(null)}
        />
      )}

      {patientNotFound && (
        <ConfirmationDialog
          variant="danger"
          title="Patient Record Not Found"
          message={`The requested patient #${patientIdParam} could not be located in this clinic's records.`}
          confirmLabel="Close"
          hideCancel
          onConfirm={() => setPatientNotFound(false)}
          onClose={() => setPatientNotFound(false)}
        />
      )}

      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={() => setSnackbar((s) => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert severity={snackbar.severity} variant="filled" onClose={() => setSnackbar((s) => ({ ...s, open: false }))}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
