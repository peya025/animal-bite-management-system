import { getGlobalPrintLogos } from '../../../components/print/printHeaderHelper';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../../shared/contexts/AuthContext';
import { useEcho } from '../../../shared/hooks/useEcho';
import { useClinicModuleConfig } from '../../../hooks/useClinicModuleConfig';
import {
  Typography,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Snackbar,
  Alert,
  Menu,
  MenuItem,
  ListItemText,
  Divider,
} from '@mui/material';
import LockIcon from '@mui/icons-material/Lock';
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown';
import CheckIcon from '@mui/icons-material/Check';
import PatientRowActions from '../components/PatientRowActions';
import { ROUTES } from '../../../shared/config/routes';
import AddPatientModal from '../components/AddPatientModal';
import InvitePatientModal from '../components/InvitePatientModal';
import PatientEditModal from '../components/PatientEditModal';
import PatientDetailsModal from '../components/PatientDetailsModal';
import ReturningPatientCheckInModal from '../components/ReturningPatientCheckInModal';
import OnlineIntakeCheckInModal from '../components/OnlineIntakeCheckInModal';
import { PatientListRoot } from '../styles/PatientList.styles';
import PrintPreviewModal from '../../../components/print/PrintPreviewModal';
import { printDocument } from '../../../components/print/printDocument';
import { printPatientPacket, type PacketFormKey } from '../../../components/print/printPatientPacket';
import ConfirmationDialog from '../../../components/feedback/ConfirmationDialog';
import { TablePaginator } from '../../../components/data-display';
import api from '../../../shared/services/api';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Clock01Icon,
  Stethoscope02Icon,
  Calendar03Icon,
  AlertCircleIcon,
  CheckmarkCircle02Icon,
  UserMultiple02Icon,
  CancelCircleIcon,
} from '@hugeicons/core-free-icons';

// ─── Types ───────────────────────────────────────────────────
import type { Patient } from '../types';

const formatDate = (d: string) =>
  new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });

const fullName = (p: Patient) =>
  [p.first_name, p.middle_name, p.last_name].filter(Boolean).join(' ');

// Clinic timezone date helpers (Asia/Manila)
const getManilaDateString = (): string => {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
};

const getMsUntilNextManilaMidnight = (): number => {
  const now = new Date();
  const manilaNowStr = now.toLocaleString('en-US', { timeZone: 'Asia/Manila' });
  const manilaDate = new Date(manilaNowStr);
  const nextMidnight = new Date(manilaDate);
  nextMidnight.setHours(24, 0, 0, 0);
  const diff = nextMidnight.getTime() - manilaDate.getTime();
  return Math.max(diff, 1000);
};

// ─── Main Component ───────────────────────────────────────────
export default function PatientList() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const [patients,             setPatients]             = useState<Patient[]>([]);
  const [loading,              setLoading]              = useState(true);
  const [error,                setError]                = useState('');
  const [search,               setSearch]               = useState('');
  const [searchTerm,           setSearchTerm]           = useState(''); // Debounced search term
  const [page,                 setPage]                 = useState(1);
  const [,                     setTotalPages]           = useState(1);
  const [total,                setTotal]                = useState(0);
  const [perPage, setPerPage] = useState(15);
  const [membershipFilter, setMembershipFilter] = useState('all');
  const [showAddModal,         setShowAddModal]         = useState(false);
  const [showPrintModal,       setShowPrintModal]       = useState(false);
  const [selectedInvitePatient, setSelectedInvitePatient] = useState<Patient | null>(null);
  const [showInviteModal,      setShowInviteModal]      = useState(false);

  // Edit & View Modal states
  const [selectedEditPatient,   setSelectedEditPatient]   = useState<Patient | null>(null);
  const [showEditModal,        setShowEditModal]        = useState(false);
  const [selectedViewPatient,   setSelectedViewPatient]   = useState<Patient | null>(null);
  const [showViewModal,        setShowViewModal]        = useState(false);
  const [openReExposureOnView, setOpenReExposureOnView] = useState(false);

  const [checkInModalData,     setCheckInModalData]     = useState<{
    patientName: string;
    patientNumber: string;
    queueNumber: number | string;
    station: string;
  } | null>(null);
  const [checkInError,         setCheckInError]         = useState('');
  const [checkingInIntakeId,   setCheckingInIntakeId]   = useState<number | null>(null);
  const [acceptingPatientId,   setAcceptingPatientId]   = useState<number | null>(null);
  const [checkingInPatientId,      setCheckingInPatientId]      = useState<number | null>(null);
  const [checkingInNursePatientId, setCheckingInNursePatientId] = useState<number | null>(null);

  // Returning Patient Vitals & Referral Check-In / Reassessment state
  const [reassessmentCheckInPatient, setReassessmentCheckInPatient] = useState<{
    patient: Patient;
    mode: 'reassess' | 'checkin' | 'nurse';
  } | null>(null);

  // Online Mobile Booking Intake Check-In state
  const [onlineCheckInTarget, setOnlineCheckInTarget] = useState<{
    patient: Patient;
    intake: any;
  } | null>(null);

  const { clinic: authClinic, user: authUser } = useAuth();
  const { echo, isConnected } = useEcho();
  const [invitingPatientId, setInvitingPatientId] = useState<number | null>(null);
  const [toast, setToast] = useState<{
    open: boolean;
    message: string;
    severity: 'success' | 'info' | 'warning' | 'error';
  }>({
    open: false,
    message: '',
    severity: 'info',
  });

  const showToast = useCallback((message: string, severity: 'success' | 'info' | 'warning' | 'error' = 'success') => {
    setToast({ open: true, message, severity });
  }, []);

  const getSourceTagInfo = useCallback((patient: Patient) => {
    const isOnlineOrigin = patient.registration_source === 'mobile' || patient.registration_source === 'online';
    const accounts: any[] = (patient as any).accounts || [];
    const hasVerifiedAccount = accounts.some((a: any) => a.pivot?.status === 'verified');

    if (!isOnlineOrigin && hasVerifiedAccount) {
      return { type: 'app-linked', label: 'Walk-in · App linked' };
    }
    if (!isOnlineOrigin) {
      return { type: 'walkin', label: 'Walk-in' };
    }
    return { type: 'online', label: 'Online' };
  }, []);

  const userData   = localStorage.getItem('userData');
  const clinicData = localStorage.getItem('clinicData');
  const storedClinic = clinicData ? JSON.parse(clinicData) : null;
  const clinic       = authClinic || storedClinic;
  const clinicId     = clinic?.id ?? authUser?.clinic_id ?? null;

  const userRole   = user?.role || (userData ? (JSON.parse(userData)?.role ?? '') : '');
  const printedBy  = user?.name || (userData ? (JSON.parse(userData)?.name ?? 'Unknown') : 'Unknown');
  const clinicName = clinic?.name ?? 'Animal Bite Treatment Center';
  const { leftLogoUrl, rightLogoUrl } = getGlobalPrintLogos(clinic);
  const province = clinic?.province || '';
  const municipality = clinic?.municipality || '';
  const contactNumber = clinic?.contact_number || clinic?.phone || '';
  const address = clinic?.address || '';

  // Only authorized staff responsible for patient registration can add new patients (exclude Treatment Nurse & Triage Doctor)
  const { isRegistrationModuleEnabled, isTriageModuleEnabled, isTreatmentModuleEnabled } = useClinicModuleConfig();
  const registrationStationEnabled = isRegistrationModuleEnabled();
  const triageStationEnabled = isTriageModuleEnabled();
  const treatmentStationEnabled = isTreatmentModuleEnabled();

  const isTreatmentOrTriage = ['treatment', 'triage'].includes(userRole);
  const isAuthorizedRegistrationRole = ['registration', 'admin', 'developer'].includes(userRole);
  const canAddPatient = isAuthorizedRegistrationRole && !isTreatmentOrTriage && registrationStationEnabled;
  const isAdmin = ['admin', 'administrator'].includes(userRole?.toLowerCase());
  const isDoctor = ['triage', 'doctor'].includes(userRole?.toLowerCase());
  const isTreatmentNurse = ['treatment', 'nurse'].includes(userRole?.toLowerCase());
  const canRegisterExposure = ['registration', 'admin', 'developer'].includes(userRole?.toLowerCase()) && registrationStationEnabled && triageStationEnabled;
  const canSendPortalInvite = ['registration', 'admin', 'developer'].includes(userRole?.toLowerCase());

  const [tab,                  setTab]                  = useState<'all' | 'today_queue' | 'online' | 'pre_registered' | 'overdue'>('all');
  const [tabCounts,            setTabCounts]            = useState({ today_queue: 0, all: 0, online: 0, pre_registered: 0, overdue: 0 });

  // Bulk patient selection (Bulk Accept, Bulk Check In, Bulk Form Printing, and Walk-in Portal Invites)
  const [selectedPatientIds,     setSelectedPatientIds]     = useState<number[]>([]);
  const [selectedWalkinMap,      setSelectedWalkinMap]      = useState<Record<number, boolean>>({});
  const [bulkInviting,           setBulkInviting]           = useState(false);
  const [bulkAccepting,          setBulkAccepting]          = useState(false);
  const [bulkCheckingIn,         setBulkCheckingIn]         = useState(false);
  const [bulkFeedback,           setBulkFeedback]           = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [showBulkConfirm,        setShowBulkConfirm]        = useState(false);
  const [showBulkAcceptConfirm,  setShowBulkAcceptConfirm]  = useState(false);
  const [showBulkCheckInConfirm, setShowBulkCheckInConfirm] = useState(false);
  const [showBulkPrintModal,     setShowBulkPrintModal]     = useState(false);
  const [bulkPrintForms,         setBulkPrintForms]         = useState<PacketFormKey[]>(['form1', 'form2', 'form3']);
  const [bulkPrinting,           setBulkPrinting]           = useState(false);
  const [selectMenuAnchorEl,     setSelectMenuAnchorEl]     = useState<null | HTMLElement>(null);
  const selectAllCheckboxRef = useRef<HTMLInputElement | null>(null);
  const [bulkResultModal, setBulkResultModal] = useState<{
    open: boolean;
    kind: 'accept' | 'checkin';
    title: string;
    summary: string;
    results: Array<{
      patient_id?: number | null;
      patient_number?: string | null;
      patient_name?: string | null;
      appointment_id?: number | null;
      status: string;
      queue_number?: number | string | null;
      station?: string | null;
      message?: string;
    }>;
  } | null>(null);

  const canClinical = Boolean(
    isAuthorizedRegistrationRole &&
    registrationStationEnabled &&
    triageStationEnabled
  );

  const selectedWalkinIds = useMemo(
    () => selectedPatientIds.filter((id) => Boolean(selectedWalkinMap[id])),
    [selectedPatientIds, selectedWalkinMap],
  );

  // Handle URL query parameters on initial mount (e.g., ?openId=123 or ?tab=pre_registered)
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const openId = urlParams.get('openId') || urlParams.get('patientId');
    const tabParam = urlParams.get('tab');
    if (tabParam && ['today_queue', 'all', 'online', 'pre_registered', 'overdue'].includes(tabParam)) {
      setTab(tabParam as any);
    }
    if (openId) {
      api.get(`/patients/${openId}`).then((res) => {
        if (res.data) {
          setSelectedViewPatient(res.data.patient || res.data);
          setShowViewModal(true);
        }
      }).catch(() => {});
    }
  }, []);

  // Helper to distinguish online appointment / mobile patients from walk-in patients
  const isOnlinePatient = (p: Patient) => {
    const biteIntakes = (p as any).bite_intakes || (p as any).biteIntakes || [];
    const hasIntake = Boolean(biteIntakes.length > 0);
    const hasConfirmedBooking = Boolean(
      (p as any).appointments?.some((a: any) => a.booked_by_account_id && a.status !== 'cancelled')
    );
    const isMobileRegistered = p.registration_source === 'mobile' || p.registration_source === 'online' || Boolean((p as any).accounts && (p as any).accounts.length > 0);

    return hasIntake || hasConfirmedBooking || isMobileRegistered;
  };

  // Helper to detect patients who only created an account (pre-registered)
  // and have neither booked an appointment nor submitted an intake or incident
  const isPreRegisteredOnly = (p: Patient) => {
    const isMobileOrAccount =
      p.registration_source === 'mobile' ||
      p.registration_source === 'online' ||
      Boolean((p as any).accounts?.length) ||
      Boolean((p as any).is_online_registration);

    if (!isMobileOrAccount) return false;

    const appointments: any[] = (p as any).appointments || [];
    const hasNonCancelledAppointment = appointments.some((appt: any) => appt.status !== 'cancelled');
    if (hasNonCancelledAppointment) return false;

    const biteIntakes: any[] = (p as any).bite_intakes || (p as any).biteIntakes || [];
    const hasNonCancelledIntake = biteIntakes.some((intake: any) => {
      if (intake.appointment_id) {
        const linkedAppt = appointments.find((appt: any) => appt.appointment_id === intake.appointment_id);
        if (linkedAppt && linkedAppt.status === 'cancelled') return false;
      }
      return true;
    });
    if (hasNonCancelledIntake) return false;

    const biteIncidents: any[] = (p as any).bite_incidents || (p as any).biteIncidents || [];
    if (biteIncidents.length > 0) return false;

    return true;
  };

  /**
   * Helper to check whether the patient's current visit or episode outcome is Transferred/Referred.
   */
  const isTransferredReferral = (p: Patient | any): boolean => {
    const treatmentStatus = String(p?.treatment_status || '').toLowerCase();
    const caseStatus = String(p?.case_status || '').toLowerCase();
    if (treatmentStatus === 'transferred_referred' || caseStatus === 'transferred_out') {
      return true;
    }

    const consult = p?.latest_consultation_record || p?.latestConsultationRecord;
    if (consult) {
      if (consult.outcome === 'Transferred/Referred' || String(consult.outcome || '').toLowerCase() === 'transferred_referred') {
        return true;
      }
      if (consult.referred_to && String(consult.referred_to).trim() !== '' && !String(consult.referred_to).toLowerCase().includes('tagoloan rural health unit')) {
        return true;
      }
      if (consult.actions_taken && String(consult.actions_taken).toLowerCase().includes('transferred/referred')) {
        return true;
      }
    }

    const biteIncidents: any[] = p?.bite_incidents || p?.biteIncidents || [];
    const latestIncident = biteIncidents[0];
    if (latestIncident) {
      if (String(latestIncident.status || '').toLowerCase() === 'transferred_out') {
        return true;
      }
      if (latestIncident.transferred_to_facility && String(latestIncident.transferred_to_facility).trim() !== '') {
        return true;
      }
    }

    const todayQueues: any[] = p?.queues || [];
    if (todayQueues.some((q: any) => String(q.consultation_notes || '').includes('Transferred/Referred'))) {
      return true;
    }

    return false;
  };

  /**
   * Helper to check whether the doctor has finalized the Category I assessment
   * and confirmed that no nurse-administered treatment (PEP vaccine, tetanus prophylaxis, RIG) is required.
   */
  const isCategory1NoTreatmentRequired = (p: Patient | any): boolean => {
    if (isTransferredReferral(p)) return false;

    if (p?.is_category1_no_treatment !== undefined && p?.is_category1_no_treatment !== null) {
      return Boolean(p.is_category1_no_treatment);
    }

    const biteIncidents: any[] = p?.bite_incidents || p?.biteIncidents || [];
    const latestIncident = biteIncidents[0];
    const consultation = p?.latest_consultation_record || p?.latestConsultationRecord;

    if (!latestIncident || !consultation) return false;

    const category = (latestIncident.exposure_category || latestIncident.bite_category || '').toString().toUpperCase();
    const severity = (latestIncident.severity || '').toString().toLowerCase();
    const isCategory1 = category === 'I' || severity === 'minor' || severity === 'category i';
    if (!isCategory1) return false;

    const isConsultationCompleted = consultation.status === 'completed' || Boolean(consultation.nature_of_visit && consultation.diagnosis);
    const isIncidentConfirmed = Boolean(latestIncident.confirmed_at || ['completed', 'active'].includes(latestIncident.status));
    if (!isConsultationCompleted || !isIncidentConfirmed) return false;

    const prescribedVaccine = consultation.prescribed_vaccine_type;
    if (prescribedVaccine && prescribedVaccine !== 'none') return false;

    const treatmentPlan = latestIncident.treatment_plan || latestIncident.treatmentPlan;
    if (treatmentPlan?.plan_type && treatmentPlan.plan_type !== 'no_vaccine') return false;

    const pOrders = consultation.prophylaxis_orders || {};
    const tetCat = (pOrders.tetanus_category || '').toString().toLowerCase();
    const tetVac = (pOrders.tetanus_vaccine || '').toString().toLowerCase();
    const tetPas = (pOrders.tetanus_passive || '').toString().toLowerCase();

    const hasTetanusOrder = ['ats', 'tt', 'ats_tt'].includes(tetCat) && (
      (tetVac !== '' && tetVac !== 'none') ||
      (tetPas !== '' && tetPas !== 'none')
    );
    if (hasTetanusOrder) return false;

    const rig = (pOrders.rig || '').toString().toLowerCase();
    if (rig !== '' && rig !== 'none') return false;

    const latestRecord = p?.latest_treatment_record || p?.latestTreatmentRecord;
    if (latestRecord && latestRecord.dose_number !== null && latestRecord.dose_number !== undefined) return false;

    const appts: any[] = p?.appointments || [];
    const hasScheduledAppt = appts.some((a: any) => ['scheduled', 'confirmed'].includes(a.status));
    if (hasScheduledAppt) return false;

    const todayQueues: any[] = p?.queues || [];
    const hasActiveTreatmentQueue = todayQueues.some((q: any) =>
      q.visit_type === 'vaccination' &&
      ['waiting', 'called', 'serving', 'in_consultation'].includes(q.status)
    );
    if (hasActiveTreatmentQueue) return false;

    return true;
  };

  const getMobileIntakeReadyForCheckIn = (p: Patient) => {
    const intakes = (p as any).bite_intakes || (p as any).biteIntakes || [];
    const appointments = (p as any).appointments || [];

    return intakes.find((intake: any) => {
      const appointment = appointments.find((item: any) => item.appointment_id === intake.appointment_id);
      return intake.status === 'pending'
        && appointment?.booked_by_account_id
        && appointment?.appointment_type === 'consultation'
        && ['pending', 'scheduled', 'confirmed', 'missed'].includes(appointment?.status);
    });
  };

  const isMobileIntakeDueForCheckIn = (p: Patient, intake: any) => {
    const appointment = ((p as any).appointments || [])
      .find((item: any) => item.appointment_id === intake.appointment_id);
    const scheduledDate = String(appointment?.scheduled_date || appointment?.appointment_date || '').slice(0, 10);
    const today = getManilaDateString();

    return Boolean(scheduledDate && scheduledDate <= today);
  };

  const handleOpenMobileIntakeCheckIn = (patient: Patient, intake: any) => {
    setOnlineCheckInTarget({ patient, intake });
  };

  const handleAcceptBooking = async (patient: Patient, appointmentId: number) => {
    const patientId = patient.patient_id || patient.id;
    setAcceptingPatientId(patientId);
    try {
      const response = await api.post(`/appointments/${appointmentId}/accept`);
      showToast(response.data?.message || 'Appointment confirmed. Patient has been notified.', 'success');
      fetchPatients();
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Unable to accept this booking.', 'error');
    } finally {
      setAcceptingPatientId(null);
    }
  };

  const handleMobileIntakeCheckIn = async (patient: Patient, intake: any) => {
    const intakeId = Number(intake?.intake_id ?? intake?.id);
    if (!Number.isInteger(intakeId) || intakeId <= 0) {
      setCheckInError('The mobile bite intake could not be identified. Please refresh the patient list and try again.');
      return;
    }

    setCheckingInIntakeId(intakeId);
    try {
      const response = await api.post(`/bite-intakes/${intakeId}/check-in`);
      const queue = response.data?.queue;
      setCheckInModalData({
        patientName: fullName(patient),
        patientNumber: patient.patient_number || '',
        queueNumber: queue?.queue_number || '',
        station: 'Doctor Assessment',
      });
      fetchPatients();
    } catch (err: any) {
      setCheckInError(err.response?.data?.message || 'Unable to check in this mobile bite intake.');
    } finally {
      setCheckingInIntakeId(null);
    }
  };

  const handleTriageCheckIn = async (patient: Patient) => {
    if (isPreRegisteredOnly(patient)) {
      setCheckInError('This patient is only pre-registered from the mobile app and has not booked an appointment or submitted an intake.');
      return;
    }

    const patientId = patient.patient_id || (patient as any).id;
    if (!patientId || checkingInPatientId === patientId) {
      if (!patientId) {
        setCheckInError('The patient record could not be identified. Please refresh the page and try again.');
      }
      return;
    }

    setCheckingInPatientId(patientId);
    try {
      const response = await api.post(`/patients/${patientId}/check-in`);
      const queue = response.data?.queue;

      if (response.data?.code === 'ALREADY_IN_QUEUE') {
        showToast('Patient is already in the queue.', 'info');
      } else {
        setCheckInModalData({
          patientName: fullName(patient),
          patientNumber: patient.patient_number || '',
          queueNumber: response.data?.queue_number || queue?.queue_number || '',
          station: 'Doctor Assessment',
        });
        showToast('Patient checked in successfully!', 'success');
      }
      await fetchPatients();
    } catch (err: any) {
      const errCode = err.response?.data?.code;
      if (errCode === 'REASSESSMENT_REQUIRED') {
        showToast('Reassessment required before check-in.', 'error');
        await fetchPatients();
        return;
      }
      if (errCode === 'ALREADY_IN_QUEUE') {
        showToast('Patient is already in the queue.', 'info');
        await fetchPatients();
        return;
      }
      if (err.response?.status === 404) {
        setCheckInError('This patient is no longer available in your clinic. The patient list has been refreshed. Please select an available patient.');
        await fetchPatients();
        return;
      }
      showToast(err.response?.data?.message || 'Unable to check in this patient for Doctor Triage.', 'error');
    } finally {
      setCheckingInPatientId(null);
    }
  };

  const handleDirectInvite = async (patient: Patient, mode: 'send' | 'resend') => {
    const patientId = patient.patient_id || (patient as any).id;
    if (!patientId || invitingPatientId === patientId) return;

    setInvitingPatientId(patientId);
    try {
      if (mode === 'resend') {
        const invId = patient.actions?.invitation_id || (patient as any).invitations?.[0]?.id;
        if (invId) {
          await api.post(`/patient-invitations/${invId}/resend`);
        } else {
          await api.post('/patient-invitations', { patient_id: patientId });
        }
        showToast('Invitation resent successfully!', 'success');
      } else {
        await api.post('/patient-invitations', { patient_id: patientId });
        showToast('Invitation sent successfully!', 'success');
      }
      await fetchPatients();
    } catch (err: any) {
      const code = err.response?.data?.code;
      if (code === 'THROTTLED') {
        showToast(err.response?.data?.message || 'Please wait at least 5 minutes before resending another invitation.', 'warning');
      } else if (code === 'NO_CONTACT') {
        showToast('Add a contact number first.', 'warning');
      } else {
        showToast(err.response?.data?.message || 'Failed to send portal invitation.', 'error');
      }
    } finally {
      setInvitingPatientId(null);
    }
  };

  const handleOpenReassessmentCheckIn = (patient: Patient, mode: 'reassess' | 'checkin' | 'nurse' = 'reassess') => {
    setReassessmentCheckInPatient({ patient, mode });
  };

  const handleNurseCheckIn = (patient: Patient) => {
    if (isPreRegisteredOnly(patient)) {
      setCheckInError('This patient is only pre-registered from the mobile app and has not booked an appointment or submitted an intake.');
      return;
    }

    const patientId = patient.patient_id || (patient as any).id;
    if (!patientId) {
      setCheckInError('The patient record could not be identified. Please refresh the page and try again.');
      return;
    }

    handleOpenReassessmentCheckIn(patient, 'nurse');
  };

  const isEligibleForNurseCheckIn = (p: Patient) => {
    if (isPreRegisteredOnly(p)) return false;
    if (isTransferredReferral(p)) return false;

    // Returning patients with unadministered Day 0 from a prior visit must undergo Doctor Reassessment first
    if ((p as any).pending_treatment_summary?.can_check_in_for_reassessment) return false;
    if ((p as any).treatment_status === 'completed_without_injection' || (p as any).treatment_status === 'transferred_referred') return false;

    // 1. Must not already be active in today's queue
    const todayQueues: any[] = (p as any).queues || [];
    const hasActiveQueueToday = todayQueues.some((q: any) =>
      ['waiting', 'called', 'serving', 'in_consultation', 'second_chance', 'final_recall'].includes(q.status)
    );
    if (hasActiveQueueToday) return false;

    // 2. Must not have completed a dose today
    const latestRecord = (p as any).latest_treatment_record;
    const today = new Date();
    const todayDateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    if (
      latestRecord &&
      latestRecord.dose_number !== null &&
      latestRecord.dose_number !== undefined &&
      latestRecord.status === 'completed' &&
      (String(latestRecord.treatment_date || '').slice(0, 10) === todayDateStr ||
        String(latestRecord.administered_at || '').slice(0, 10) === todayDateStr)
    ) {
      return false;
    }

    // 3. Must have completed doctor triage or started treatment
    const biteIncidentsList = (p as any).bite_incidents || (p as any).biteIncidents || [];
    const hasConfirmedEpisode = biteIncidentsList.some((bi: any) =>
      bi.confirmed_at || ['active', 'completed', 'in_progress'].includes(bi.status) || ['primary', 're_exposure'].includes(bi.episode_type)
    );
    const latestConsultation = (p as any).latest_consultation_record || (p as any).latestConsultationRecord;
    const hasCompletedConsultation = Boolean(
      latestConsultation && (
        latestConsultation.status === 'completed' ||
        Boolean(latestConsultation.diagnosis) ||
        Boolean(latestConsultation.chief_complaints)
      )
    );
    const hasCompletedDoses = Boolean(
      latestRecord && latestRecord.dose_number !== null && latestRecord.dose_number !== undefined
    );
    const hasPassedDoctorTriage = hasConfirmedEpisode || hasCompletedConsultation || hasCompletedDoses;
    if (!hasPassedDoctorTriage) return false;

    // 4. Must not be completely discharged with no remaining doses
    const isDischarged = ['discharged', 'completed'].includes(String(p.status || '').toLowerCase()) ||
      ['discharged', 'completed', 'completed_without_injection', 'transferred_referred', 'transferred_out'].includes(String((p as any).treatment_status || '').toLowerCase());
    const appointments: any[] = (p as any).appointments || [];
    const hasPendingAppointments = appointments.some((a: any) => ['scheduled', 'missed'].includes(a.status));
    if (isDischarged && !hasPendingAppointments) return false;

    // 5. Must have an unserved appointment or prior queue, or pending follow-up appointment due on/before today
    const hasDueOrOverdueAppt = appointments.some((a: any) => {
      if (!['scheduled', 'missed'].includes(a.status)) return false;
      const apptDateStr = String(a.scheduled_date || a.appointment_date || '').slice(0, 10);
      return Boolean(apptDateStr && apptDateStr <= todayDateStr);
    });

    const isSameDayPendingAdmin = !hasCompletedDoses && Boolean((p as any).pending_treatment_summary?.has_pending_treatment && !(p as any).pending_treatment_summary?.is_returning_from_prior_visit);

    return hasDueOrOverdueAppt || isSameDayPendingAdmin || (hasPendingAppointments && !hasActiveQueueToday);
  };

  const isReturningPatientAwaitingTriage = (p: Patient) => {
    // 0. Pre-registered accounts who only created an account (no appointment booked, no intake submitted)
    // are not awaiting triage and cannot be checked in
    if (isPreRegisteredOnly(p)) return false;

    // Doctor finalized Category I assessment with no treatment required or completed referral — must not enter triage or treatment queue
    if (isCategory1NoTreatmentRequired(p) || isTransferredReferral(p)) return false;

    // 1. Must not already be active or completed in today's queue
    const todayQueues: any[] = (p as any).queues || [];
    const sortedTodayQueues = [...todayQueues].sort((a, b) => (Number(b.queue_id ?? b.id ?? 0) - Number(a.queue_id ?? a.id ?? 0)));
    const latestQueue = sortedTodayQueues[0];

    const hasActiveQueueToday = todayQueues.some((q: any) =>
      ['waiting', 'called', 'serving', 'in_consultation', 'second_chance', 'final_recall'].includes(q.status)
    );
    if (hasActiveQueueToday) return false;

    // If today's latest queue ticket was completed, the patient was already attended to today
    if (latestQueue && latestQueue.status === 'completed') return false;

    // Check if patient specifically requires check-in today after 3 missed calls on their latest ticket
    const requiresCheckinToday = latestQueue && (
      latestQueue.status === 'requires_checkin' || (latestQueue.status === 'no_response' && Number(latestQueue.call_count) >= 3)
    );
    if (requiresCheckinToday) return true;

    // 2. Must not have completed triage assessment or received doses
    const latestRecord = (p as any).latest_treatment_record;
    const hasDosesAdministered = Boolean(
      latestRecord && latestRecord.dose_number !== null && latestRecord.dose_number !== undefined
    );
    if (hasDosesAdministered) return false;

    const biteIncidentsList = (p as any).bite_incidents || (p as any).biteIncidents || [];
    const hasConfirmedEpisode = biteIncidentsList.some((bi: any) =>
      bi.confirmed_at || ['active', 'completed'].includes(bi.status) || ['primary', 're_exposure'].includes(bi.episode_type)
    );
    if (hasConfirmedEpisode) return false;

    const latestConsultation = (p as any).latest_consultation_record || (p as any).latestConsultationRecord;
    const hasCompletedConsultation = Boolean(
      latestConsultation && (
        latestConsultation.status === 'completed' ||
        Boolean(latestConsultation.diagnosis) ||
        Boolean(latestConsultation.chief_complaints)
      )
    );
    if (hasCompletedConsultation) return false;

    // 3. Must be returning on a later date (registered or scheduled before today)
    const today = new Date();
    const todayDateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const regDateStr = p.created_at ? p.created_at.slice(0, 10) : '';
    const isRegisteredBeforeToday = Boolean(regDateStr && regDateStr < todayDateStr);

    const appointments: any[] = (p as any).appointments || [];
    const hasPastConsultationAppt = appointments.some((a: any) => {
      if (a.appointment_type && a.appointment_type !== 'consultation') return false;
      if (a.dose_number !== null && a.dose_number !== undefined && Number(a.dose_number) > 0) return false;
      if (!['scheduled', 'missed'].includes(a.status)) return false;
      const apptDateStr = String(a.scheduled_date || a.appointment_date || '').slice(0, 10);
      return Boolean(apptDateStr && apptDateStr < todayDateStr);
    });

    return isRegisteredBeforeToday || hasPastConsultationAppt;
  };

  // Debounce search input (wait 400ms after user stops typing)
  useEffect(() => {
    const timeoutId = setTimeout(() => {
      setSearchTerm(search);
      setPage(1); // Reset to page 1 on new search
    }, 400);

    return () => clearTimeout(timeoutId);
  }, [search]);

  // Clear selection on filter/tab/page changes
  useEffect(() => {
    setSelectedPatientIds([]);
    setBulkFeedback(null);
  }, [tab, page, searchTerm, perPage, membershipFilter]);

  const fetchPatients = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const response = await api.get('/patients', {
        params: {
          page,
          per_page: perPage,
          tab,
          ...(searchTerm ? { search: searchTerm } : {}),
          ...(membershipFilter !== 'all' ? { membership_type: membershipFilter } : {}),
        },
      });
      const json = response.data;
      if (Array.isArray(json)) {
        setPatients(json); setTotal(json.length); setTotalPages(1);
      } else {
        setPatients(json.data ?? []);
        setTotal(json.total ?? 0);
        setTotalPages(json.last_page ?? 1);
        if (json.all_count !== undefined) {
          setTabCounts({
            all: json.all_count ?? 0,
            today_queue: json.today_queue_count ?? 0,
            online: json.online_count ?? 0,
            pre_registered: json.pre_registered_count ?? 0,
            overdue: json.overdue_count ?? 0,
          });
        }
      }
    } catch (e: any) {
      setError(e.response?.data?.message || e.message || 'Failed to load patients');
    } finally {
      setLoading(false);
    }
  }, [page, searchTerm, perPage, membershipFilter, tab]);

  const handleTabChange = useCallback((newTab: 'today_queue' | 'all' | 'online' | 'pre_registered' | 'overdue') => {
    if (tab === newTab) return;
    setTab(newTab);
    setPage(1);
  }, [tab]);

  const handleMembershipFilterChange = useCallback((val: string) => {
    setMembershipFilter(val);
    setPage(1);
  }, []);

  useEffect(() => { fetchPatients(); }, [fetchPatients]);

  // Track clinic date for automatic midnight refresh when the page remains open overnight
  const clinicDateRef = useRef(getManilaDateString());

  useEffect(() => {
    let midnightTimeoutId: ReturnType<typeof setTimeout>;

    const scheduleMidnightRefresh = () => {
      const msUntilMidnight = getMsUntilNextManilaMidnight();
      // Add a buffer (500ms) to ensure midnight in Asia/Manila has elapsed
      midnightTimeoutId = setTimeout(() => {
        const newDate = getManilaDateString();
        if (newDate !== clinicDateRef.current) {
          clinicDateRef.current = newDate;
          fetchPatients();
        }
        scheduleMidnightRefresh();
      }, msUntilMidnight + 500);
    };

    scheduleMidnightRefresh();

    // Periodic check every 30s for date change (e.g. system wake from sleep, tab restore)
    const intervalId = setInterval(() => {
      const newDate = getManilaDateString();
      if (newDate !== clinicDateRef.current) {
        clinicDateRef.current = newDate;
        fetchPatients();
      }
    }, 30_000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        const newDate = getManilaDateString();
        if (newDate !== clinicDateRef.current) {
          clinicDateRef.current = newDate;
          fetchPatients();
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    return () => {
      clearTimeout(midnightTimeoutId);
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [fetchPatients]);

  // Real-time WebSocket live updates for patient queue and online appointments
  const liveReloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasConnectedRef = useRef<boolean>(false);

  const scheduleFetchPatients = useCallback(() => {
    if (liveReloadTimerRef.current) {
      clearTimeout(liveReloadTimerRef.current);
    }
    liveReloadTimerRef.current = setTimeout(() => {
      void fetchPatients();
      liveReloadTimerRef.current = null;
    }, 250);
  }, [fetchPatients]);

  // Reconnection recovery: catch up on missed appointments and queue updates
  useEffect(() => {
    if (isConnected && !wasConnectedRef.current) {
      void fetchPatients();
    }
    wasConnectedRef.current = isConnected;
  }, [isConnected, fetchPatients]);

  useEffect(() => {
    if (!echo || !clinicId) return;

    const channelName = `clinic.${clinicId}.queue`;
    let channel: any;

    const handleLiveEvent = () => {
      scheduleFetchPatients();
    };

    try {
      channel = echo.private(channelName);
      channel.listen('.appointment.changed', handleLiveEvent);
      channel.listen('.queue.updated', handleLiveEvent);
    } catch (err) {
      console.warn('[Echo] PatientListPage subscription warning:', err);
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
  }, [echo, clinicId, scheduleFetchPatients]);

  // Compute per-row clinical eligibility once so table buttons, quick-select, and bulk actions stay 100% aligned
  const rowEligibilityById = useMemo(() => {
    const map = new Map<number, {
      isCat1NoTreatment: boolean;
      isOnline: boolean;
      mobileIntakeForCheckIn: any;
      mobileIntakeIsDue: boolean;
      canCheckInToNurse: boolean;
      canRegisterNewExposure: boolean;
      canAccept: boolean;
      pendingAppointmentId: number | null;
      canCheckIn: boolean;
    }>();

    patients.forEach((p) => {
      const patientId = Number(p.patient_id || p.id);
      if (!patientId) return;

      const isCat1NoTreatment = isCategory1NoTreatmentRequired(p);
      const isOnline = isOnlinePatient(p);
      const todayQueues: any[] = (p as any).queues || [];
      const sortedTodayQueues = [...todayQueues].sort(
        (a, b) => Number(b.queue_id ?? b.id ?? 0) - Number(a.queue_id ?? a.id ?? 0),
      );
      const latestQueue = sortedTodayQueues[0];
      const activeQueue = sortedTodayQueues.find((q: any) =>
        ['waiting', 'called', 'serving', 'in_consultation', 'second_chance', 'final_recall'].includes(q.status),
      );
      const requiresCheckinQueue =
        !isCat1NoTreatment &&
        latestQueue &&
        (latestQueue.status === 'requires_checkin' ||
          (latestQueue.status === 'no_response' && Number(latestQueue.call_count) >= 3))
          ? latestQueue
          : null;
      const latestIncident = (p as any).bite_incidents?.[0] || (p as any).biteIncidents?.[0];
      const hasPendingAppointments = Boolean(
        (p as any).appointments?.some((a: any) => a.status === 'scheduled') ||
        (p as any).upcomingAppointment,
      );
      const hasActiveIncident = Boolean(
        latestIncident && ['active', 'in_progress', 'awaiting_assessment'].includes(latestIncident.status),
      );
      const hasCompletedDay7 = Boolean((p as any).has_completed_primary);
      const ongoingCourse = (p as any).ongoing_course;
      const canRegisterNewExposure = Boolean(
        canRegisterExposure &&
        !ongoingCourse &&
        !activeQueue &&
        hasCompletedDay7 &&
        !hasPendingAppointments &&
        !hasActiveIncident,
      );
      const isPreRegistered = tab === 'pre_registered' || isPreRegisteredOnly(p);
      const mobileIntakeForCheckIn = !activeQueue && !isPreRegistered ? getMobileIntakeReadyForCheckIn(p) : undefined;
      const mobileIntakeIsDue = Boolean(
        mobileIntakeForCheckIn && isMobileIntakeDueForCheckIn(p, mobileIntakeForCheckIn),
      );
      const isReturningAwaitingTriage = isReturningPatientAwaitingTriage(p);
      const canCheckInForReassessment = Boolean(
        isAuthorizedRegistrationRole &&
        registrationStationEnabled &&
        triageStationEnabled &&
        !isPreRegistered &&
        !activeQueue &&
        !isCat1NoTreatment &&
        (p as any).pending_treatment_summary?.can_check_in_for_reassessment,
      );
      const canCheckInReturning = Boolean(
        isAuthorizedRegistrationRole &&
        registrationStationEnabled &&
        triageStationEnabled &&
        !isPreRegistered &&
        !activeQueue &&
        !isCat1NoTreatment &&
        !canCheckInForReassessment &&
        (isReturningAwaitingTriage || Boolean(requiresCheckinQueue)),
      );
      const canCheckInToNurse = Boolean(
        isAuthorizedRegistrationRole &&
        registrationStationEnabled &&
        treatmentStationEnabled &&
        !canCheckInForReassessment &&
        !canCheckInReturning &&
        !activeQueue &&
        isEligibleForNurseCheckIn(p),
      );

      const pendingAppointmentId = p.actions?.pending_appointment_id
        ? Number(p.actions.pending_appointment_id)
        : null;
      const canAccept = Boolean(
        canClinical &&
        p.actions?.primary === 'accept' &&
        pendingAppointmentId,
      );
      // Bulk Check In covers all Check In rows and Nurse Queue rows (never Reassess, which requires updated vitals)
      const canCheckIn = Boolean(
        p.actions?.primary !== 'reassess' &&
        ((canClinical && p.actions?.primary === 'checkin') || canCheckInToNurse),
      );

      map.set(patientId, {
        isCat1NoTreatment,
        isOnline,
        mobileIntakeForCheckIn,
        mobileIntakeIsDue,
        canCheckInToNurse,
        canRegisterNewExposure,
        canAccept,
        pendingAppointmentId,
        canCheckIn,
      });
    });

    return map;
  }, [
    patients,
    tab,
    canClinical,
    canRegisterExposure,
    isAuthorizedRegistrationRole,
    registrationStationEnabled,
    triageStationEnabled,
    treatmentStationEnabled,
  ]);

  // Visible patients on current page (any patient can be selected for bulk actions)
  const visiblePatientIds = useMemo(
    () => patients.map((p) => Number(p.patient_id || p.id)).filter(Boolean),
    [patients],
  );

  const acceptEligiblePatients = useMemo(
    () => patients.filter((p) => Boolean(rowEligibilityById.get(Number(p.patient_id || p.id))?.canAccept)),
    [patients, rowEligibilityById],
  );

  const checkInEligiblePatients = useMemo(
    () => patients.filter((p) => Boolean(rowEligibilityById.get(Number(p.patient_id || p.id))?.canCheckIn)),
    [patients, rowEligibilityById],
  );

  const walkinVisiblePatients = useMemo(
    () => patients.filter((p) => !isOnlinePatient(p)),
    [patients],
  );

  const selectedAcceptTargets = useMemo(
    () => acceptEligiblePatients.filter((p) => selectedPatientIds.includes(Number(p.patient_id || p.id))),
    [acceptEligiblePatients, selectedPatientIds],
  );

  const selectedCheckInTargets = useMemo(
    () => checkInEligiblePatients.filter((p) => selectedPatientIds.includes(Number(p.patient_id || p.id))),
    [checkInEligiblePatients, selectedPatientIds],
  );

  const isAllVisibleSelected =
    visiblePatientIds.length > 0 && visiblePatientIds.every((id) => selectedPatientIds.includes(id));

  const isSomeVisibleSelected =
    !isAllVisibleSelected && visiblePatientIds.some((id) => selectedPatientIds.includes(id));

  useEffect(() => {
    if (selectAllCheckboxRef.current) {
      selectAllCheckboxRef.current.indeterminate = isSomeVisibleSelected;
    }
  }, [isSomeVisibleSelected]);

  const applyPatientSelection = (targetPatients: Patient[]) => {
    const nextWalkinMap: Record<number, boolean> = { ...selectedWalkinMap };
    const nextIds: number[] = [];
    targetPatients.forEach((p) => {
      const id = Number(p.patient_id || p.id);
      if (id) {
        nextWalkinMap[id] = !isOnlinePatient(p);
        nextIds.push(id);
      }
    });
    setSelectedWalkinMap(nextWalkinMap);
    setSelectedPatientIds(Array.from(new Set(nextIds)));
  };

  const handleSelectByCategory = (category: 'all' | 'accept' | 'checkin' | 'walkin' | 'none') => {
    setSelectMenuAnchorEl(null);
    setBulkFeedback(null);
    if (category === 'none') {
      setSelectedPatientIds([]);
      return;
    }
    if (category === 'all') {
      applyPatientSelection(patients);
      return;
    }
    if (category === 'accept') {
      applyPatientSelection(acceptEligiblePatients);
      return;
    }
    if (category === 'checkin') {
      applyPatientSelection(checkInEligiblePatients);
      return;
    }
    if (category === 'walkin') {
      applyPatientSelection(walkinVisiblePatients);
    }
  };

  const handleToggleSelectAllVisible = () => {
    if (isAllVisibleSelected) {
      const visibleSet = new Set(visiblePatientIds);
      setSelectedPatientIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      const nextWalkinMap: Record<number, boolean> = { ...selectedWalkinMap };
      patients.forEach((p) => {
        const id = Number(p.patient_id || p.id);
        if (id) nextWalkinMap[id] = !isOnlinePatient(p);
      });
      setSelectedWalkinMap(nextWalkinMap);
      setSelectedPatientIds((prev) => Array.from(new Set([...prev, ...visiblePatientIds])));
    }
  };

  const handleToggleSelectPatient = (p: Patient) => {
    const patientId = Number(p.patient_id || p.id);
    if (!patientId) return;
    setSelectedWalkinMap((prev) => ({ ...prev, [patientId]: !isOnlinePatient(p) }));
    setSelectedPatientIds((prev) =>
      prev.includes(patientId) ? prev.filter((id) => id !== patientId) : [...prev, patientId],
    );
  };

  const handleConfirmBulkAccept = async () => {
    const appointmentIds = selectedAcceptTargets
      .map((p) => rowEligibilityById.get(Number(p.patient_id || p.id))?.pendingAppointmentId)
      .filter((id): id is number => Boolean(id));

    if (appointmentIds.length === 0 || bulkAccepting) return;

    setBulkAccepting(true);
    setBulkFeedback(null);
    setShowBulkAcceptConfirm(false);

    try {
      const res = await api.post('/appointments/bulk-accept', {
        appointment_ids: appointmentIds.slice(0, 50),
      });
      const data = res.data || {};
      setBulkResultModal({
        open: true,
        kind: 'accept',
        title: 'Bulk Accept Summary',
        summary: data.message || `Confirmed ${data.accepted_count ?? appointmentIds.length} booking(s).`,
        results: Array.isArray(data.results) ? data.results : [],
      });
      setSelectedPatientIds([]);
      await fetchPatients();
    } catch (err: any) {
      const data = err.response?.data;
      if (Array.isArray(data?.results) && data.results.length > 0) {
        setBulkResultModal({
          open: true,
          kind: 'accept',
          title: 'Bulk Accept Summary',
          summary: data.message || 'Unable to accept the selected bookings.',
          results: data.results,
        });
        await fetchPatients();
      } else {
        setBulkFeedback({
          message: data?.message || 'Failed to accept selected bookings.',
          type: 'error',
        });
      }
    } finally {
      setBulkAccepting(false);
    }
  };

  const handleConfirmBulkCheckIn = async () => {
    const patientIds = selectedCheckInTargets
      .map((p) => Number(p.patient_id || p.id))
      .filter(Boolean);

    if (patientIds.length === 0 || bulkCheckingIn) return;

    setBulkCheckingIn(true);
    setBulkFeedback(null);
    setShowBulkCheckInConfirm(false);

    try {
      const res = await api.post('/patients/bulk-check-in', {
        patient_ids: patientIds.slice(0, 50),
      });
      const data = res.data || {};
      setBulkResultModal({
        open: true,
        kind: 'checkin',
        title: 'Bulk Check-In Summary',
        summary: data.message || `Checked in ${data.checked_in_count ?? patientIds.length} patient(s).`,
        results: Array.isArray(data.results) ? data.results : [],
      });
      setSelectedPatientIds([]);
      await fetchPatients();
    } catch (err: any) {
      const data = err.response?.data;
      if (Array.isArray(data?.results) && data.results.length > 0) {
        setBulkResultModal({
          open: true,
          kind: 'checkin',
          title: 'Bulk Check-In Summary',
          summary: data.message || 'Unable to check in the selected patients.',
          results: data.results,
        });
        await fetchPatients();
      } else {
        setBulkFeedback({
          message: data?.message || 'Failed to check in selected patients.',
          type: 'error',
        });
      }
    } finally {
      setBulkCheckingIn(false);
    }
  };

  const handleToggleBulkPrintForm = (formKey: PacketFormKey) => {
    setBulkPrintForms((prev) =>
      prev.includes(formKey) ? prev.filter((f) => f !== formKey) : [...prev, formKey],
    );
  };

  const handleConfirmBulkPrint = async () => {
    if (selectedPatientIds.length === 0 || bulkPrintForms.length === 0 || bulkPrinting) return;
    setBulkPrinting(true);
    setBulkFeedback(null);
    try {
      await printPatientPacket({
        patientIds: selectedPatientIds.slice(0, 50),
        forms: bulkPrintForms,
      });
      setShowBulkPrintModal(false);
    } catch (err: any) {
      setBulkFeedback({
        message: err?.message || 'Failed to generate bulk print packet.',
        type: 'error',
      });
    } finally {
      setBulkPrinting(false);
    }
  };

  const [successModal, setSuccessModal] = useState<{ open: boolean; title: string; message: React.ReactNode } | null>(null);

  const handleConfirmBulkInvite = async () => {
    if (selectedWalkinIds.length === 0) return;
    setBulkInviting(true);
    setBulkFeedback(null);
    setShowBulkConfirm(false);
    try {
      const res = await api.post('/patient-invitations/bulk', {
        patient_ids: selectedWalkinIds,
      });
      setSuccessModal({
        open: true,
        title: 'Invitations Sent',
        message: res.data?.message || `Successfully sent ${selectedWalkinIds.length} portal invitation(s).`,
      });
      setSelectedPatientIds([]);
      fetchPatients();
    } catch (err: any) {
      setBulkFeedback({
        message: err.response?.data?.message || 'Failed to send bulk invitations.',
        type: 'error',
      });
    } finally {
      setBulkInviting(false);
    }
  };

  const getLiveStatus = (p: Patient): { label: string; icon?: any; bg: string; color: string; isPastAppt?: boolean } => {
    const todayQueues: any[] = (p as any).queues || [];
    const sortedTodayQueues = [...todayQueues].sort((a, b) => (Number(b.queue_id ?? b.id ?? 0) - Number(a.queue_id ?? a.id ?? 0)));
    const latestQueue = sortedTodayQueues[0];

    // 0a. Doctor completed Transfer Out / Referral Slip
    // In both Today's Queue and All Patients, display "Transferred/Referred" without the queue number prefix.
    // The patient must no longer be treated as waiting or active in the treatment queue.
    if (isTransferredReferral(p)) {
      return {
        label: 'Transferred/Referred',
        icon: CheckmarkCircle02Icon,
        bg: '#eff6ff',
        color: '#1d4ed8',
      };
    }

    const isCat1NoTreatment = isCategory1NoTreatmentRequired(p);
    const treatmentStatus = String((p as any).treatment_status || '').toLowerCase();
    const pendingSummary = (p as any).pending_treatment_summary;

    // 0. Finalized Category I or Reassessment with No Treatment Required
    if (isCat1NoTreatment || treatmentStatus === 'completed_without_injection') {
      const qNum = latestQueue?.queue_number;
      return {
        label: qNum
          ? `Queue #${qNum} (Completed Without Injection)`
          : 'Completed Without Injection',
        icon: CheckmarkCircle02Icon,
        bg: '#ecfdf5',
        color: '#059669',
      };
    }

    const activeQueue = sortedTodayQueues.find((q: any) =>
      ['waiting', 'called', 'serving', 'in_consultation', 'second_chance', 'final_recall'].includes(q.status)
    );
    const requiresCheckinQueue = (latestQueue && (
      latestQueue.status === 'requires_checkin' || (latestQueue.status === 'no_response' && Number(latestQueue.call_count) >= 3)
    )) ? latestQueue : null;
    const inactiveQueue = latestQueue;
    const appts: any[] = (p as any).appointments || [];
    const todayDate = new Date();
    const todayStr = todayDate.toDateString();

    // 1. Active Queue Status (Highest priority)
    if (activeQueue) {
      if (treatmentStatus === 'returned_for_reassessment' && activeQueue.visit_type === 'new_case') {
        return {
          label: `Queue #${activeQueue.queue_number || ''} (Returned for Reassessment)`,
          icon: Stethoscope02Icon,
          bg: '#fef3c7',
          color: '#b45309',
        };
      }
      if (activeQueue.status === 'waiting') {
        const station = activeQueue.visit_type === 'new_case'
          ? 'Waiting in Triage'
          : (activeQueue.visit_type === 'booster' ? 'Waiting for Doctor assessment' : 'Waiting in Treatment');
        return { label: `Queue #${activeQueue.queue_number || ''} (${station})`, icon: Clock01Icon, bg: '#d1fae5', color: '#065f46' };
      }
      if (activeQueue.status === 'in_consultation' || activeQueue.status === 'called' || activeQueue.status === 'serving') {
        const station = activeQueue.visit_type === 'new_case'
          ? 'In Doctor Triage'
          : (activeQueue.visit_type === 'booster' ? 'In Doctor assessment' : 'In Treatment');
        return { label: `Queue #${activeQueue.queue_number || ''} (${station})`, icon: Stethoscope02Icon, bg: '#eff6ff', color: '#1d4ed8' };
      }
      if (activeQueue.status === 'second_chance' || activeQueue.status === 'final_recall') {
        return { label: `Queue #${activeQueue.queue_number || ''} (Recall at Triage)`, icon: AlertCircleIcon, bg: '#fef3c7', color: '#92400e', isPastAppt: true };
      }
    }

    // 1b. Pending / Unadministered Treatment from Prior or Current Consultation
    if (!activeQueue && pendingSummary?.has_pending_treatment) {
      if (treatmentStatus === 'not_administered') {
        return {
          label: 'Not Administered — Pending Reassessment',
          icon: AlertCircleIcon,
          bg: '#fef2f2',
          color: '#b91c1c',
          isPastAppt: true,
        };
      }
      if (pendingSummary.is_returning_from_prior_visit) {
        return {
          label: 'Pending Administration (Unfinished Prior Visit)',
          icon: AlertCircleIcon,
          bg: '#fef3c7',
          color: '#92400e',
          isPastAppt: true,
        };
      }
      return {
        label: 'Consultation Completed — Pending Administration',
        icon: Clock01Icon,
        bg: '#fffbeb',
        color: '#b45309',
      };
    }

    if (requiresCheckinQueue && !activeQueue) {
      return {
        label: `Queue #${requiresCheckinQueue.queue_number || ''} (Requires Check-In)`,
        icon: AlertCircleIcon,
        bg: '#fee2e2',
        color: '#b91c1c',
        isPastAppt: true,
      };
    }

    if (inactiveQueue && !activeQueue) {
      if (inactiveQueue.status === 'completed') {
        let station: string;
        if (inactiveQueue.visit_type === 'new_case' || inactiveQueue.visit_type === 'consultation') {
          station = 'Triage Completed';
        } else if (inactiveQueue.visit_type === 'booster') {
          station = 'Doctor Assessment Done';
        } else {
          const latestRec = (p as any).latest_treatment_record;
          const dn = latestRec?.dose_number !== undefined && latestRec?.dose_number !== null
            ? Number(latestRec.dose_number)
            : null;
          if (dn === 0) station = 'Day 0 Done';
          else if (dn === 90) station = 'Booster 1 Done';
          else if (dn === 365) station = 'Booster 2 Done';
          else if (dn !== null && dn > 0 && dn < 200) station = `Day ${dn} Done`;
          else station = 'Visit Completed';
        }
        return {
          label: `Queue #${inactiveQueue.queue_number || ''} (${station})`,
          icon: CheckmarkCircle02Icon,
          bg: '#ecfdf5',
          color: '#059669',
        };
      }
      if (inactiveQueue.status === 'requires_checkin') {
        return { label: `Queue #${inactiveQueue.queue_number || ''} (Requires Check-In)`, icon: AlertCircleIcon, bg: '#fee2e2', color: '#b91c1c', isPastAppt: true };
      }
      if (inactiveQueue.status === 'no_response') {
        return { label: `Queue #${inactiveQueue.queue_number || ''} (No Response at Triage)`, icon: AlertCircleIcon, bg: '#fef2f2', color: '#dc2626', isPastAppt: true };
      }
      if (inactiveQueue.status === 'absent') {
        return { label: `Queue #${inactiveQueue.queue_number || ''} (Absent at Triage)`, icon: AlertCircleIcon, bg: '#fef2f2', color: '#dc2626', isPastAppt: true };
      }
    }

    // 2. Check for Missed / Overdue Appointments across all appointments
    const missedAppt = appts.find(a => {
      if (a.status === 'missed') return true;
      if (a.status === 'scheduled') {
        const d = new Date(a.scheduled_date || a.appointment_date);
        return d < todayDate && d.toDateString() !== todayStr;
      }
      return false;
    });

    const formatDoseLabel = (a: any) => {
      if (a.appointment_type === 'booster' || a.notes?.toLowerCase().includes('booster')) {
        if (a.dose_number === 90 || a.notes?.toLowerCase().includes('day 0')) return 'Booster 1 (Day 0)';
        if (a.dose_number === 365 || a.notes?.toLowerCase().includes('day 3')) return 'Booster 2 (Day 3)';
        return 'Rabies Booster';
      }
      if (a.dose_number !== undefined && a.dose_number !== null) {
        return `Day ${a.dose_number}`;
      }
      return 'Dose';
    };

    if (missedAppt) {
      const apptDate = new Date(missedAppt.scheduled_date || missedAppt.appointment_date);
      const lateDays = Math.max(1, Math.floor((todayDate.getTime() - apptDate.getTime()) / (1000 * 60 * 60 * 24)));
      const doseLabel = formatDoseLabel(missedAppt);
      return {
        label: `Missed ${doseLabel} (${apptDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} · ${lateDays}d ago)`,
        icon: AlertCircleIcon,
        bg: '#fef2f2',
        color: '#dc2626',
        isPastAppt: true,
      };
    }

    // 2b. Check for Pending Mobile Booking awaiting Registration Acceptance
    const pendingApprovalAppt = appts.find(a => a.status === 'pending');
    if (pendingApprovalAppt) {
      const apptDate = new Date(pendingApprovalAppt.scheduled_date || pendingApprovalAppt.appointment_date);
      const apptLabel = pendingApprovalAppt.appointment_type === 'consultation'
        ? 'Bite Consultation'
        : formatDoseLabel(pendingApprovalAppt);
      return {
        label: `Pending Booking: ${apptLabel} (${apptDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })})`,
        icon: Clock01Icon,
        bg: '#fef3c7',
        color: '#b45309',
      };
    }

    // 3. Check for Appointments Scheduled/Confirmed for Today
    const todayAppt = appts.find(a => {
      if (!['scheduled', 'confirmed'].includes(a.status)) return false;
      const d = new Date(a.scheduled_date || a.appointment_date);
      return d.toDateString() === todayStr;
    });

    if (todayAppt) {
      const doseLabel = todayAppt.appointment_type === 'consultation'
        ? 'Bite Consultation'
        : formatDoseLabel(todayAppt);
      return {
        label: `Appt Today: ${doseLabel} (${todayAppt.time_slot || 'regular'})`,
        icon: Clock01Icon,
        bg: '#fef3c7',
        color: '#92400e',
      };
    }

    // 4. Check for Next Upcoming Future Appointment (closest future date)
    const upcomingAppts = appts.filter(a => {
      if (!['scheduled', 'confirmed'].includes(a.status)) return false;
      const d = new Date(a.scheduled_date || a.appointment_date);
      return d > todayDate && d.toDateString() !== todayStr;
    });

    if (upcomingAppts.length > 0) {
      upcomingAppts.sort((a, b) => {
        const dateA = new Date(a.scheduled_date || a.appointment_date).getTime();
        const dateB = new Date(b.scheduled_date || b.appointment_date).getTime();
        return dateA - dateB;
      });
      const nextAppt = upcomingAppts[0];
      const apptDate = new Date(nextAppt.scheduled_date || nextAppt.appointment_date);
      const doseLabel = nextAppt.appointment_type === 'consultation'
        ? 'Bite Consultation'
        : formatDoseLabel(nextAppt);
      const isConfirmed = nextAppt.status === 'confirmed';
      return {
        label: isConfirmed
          ? `Confirmed · Waiting for ${apptDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
          : `Next Appt: ${doseLabel} (${apptDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })})`,
        icon: Calendar03Icon,
        bg: '#f0fdf4',
        color: '#166534',
      };
    }

    // 5. Administered Treatment Record Summary (when no pending appointments)
    const record = (p as any).latest_treatment_record;
    if (record?.dose_number !== undefined && record?.dose_number !== null) {
      let doseName: string;
      
      // Map dose numbers to human-readable labels
      if (record.dose_number === 0) {
        doseName = 'Day 0 (Initial) Done';
      } else if (record.dose_number === 365) {
        doseName = 'Booster 2 Completed';
      } else if (record.dose_number === 90) {
        doseName = 'Booster 1 Completed';
      } else if (record.dose_number === 28) {
        doseName = 'Day 28 Completed';
      } else if (record.dose_number === 7) {
        doseName = 'Day 7 Completed';
      } else if (record.dose_number === 3) {
        doseName = 'Day 3 Completed';
      } else if (record.dose_number > 365) {
        doseName = 'All Boosters Completed';
      } else if (record.dose_number > 28) {
        doseName = 'Primary Series Completed';
      } else {
        doseName = `Day ${record.dose_number} Done`;
      }
      
      return { label: doseName, icon: CheckmarkCircle02Icon, bg: '#ecfdf5', color: '#059669' };
    }

    // 6. Pre-Triage States (No completed bite assessment or treatment record yet)
    const biteIncidentsList = (p as any).bite_incidents || (p as any).biteIncidents || [];
    const hasConfirmedIncident = biteIncidentsList.some((bi: any) =>
      bi.confirmed_at || ['active', 'completed'].includes(bi.status) || ['primary', 're_exposure'].includes(bi.episode_type)
    );
    const hasCompletedConsultation = Boolean(
      (p as any).latest_consultation_record?.status === 'completed' ||
      (p as any).latest_consultation_record?.diagnosis ||
      (p as any).latest_consultation_record?.chief_complaints ||
      (record && (record.status === 'completed' || record.diagnosis || record.chief_complaints))
    );
    const hasTriage = Boolean(hasConfirmedIncident || hasCompletedConsultation || (record && record.dose_number !== null && record.dose_number !== undefined));
    if (!hasTriage) {
      const latestAppt = [...appts].sort(
        (a, b) => Number(b.appointment_id ?? b.id ?? 0) - Number(a.appointment_id ?? a.id ?? 0)
      )[0];
      if (latestAppt && String(latestAppt.status || '').toLowerCase() === 'cancelled') {
        return { label: 'Appointment Cancelled', icon: CancelCircleIcon, bg: '#fee2e2', color: '#b91c1c' };
      }
      if (isPreRegisteredOnly(p) || p.registration_source === 'mobile' || Boolean((p as any).accounts?.length) || Boolean((p as any).is_online_registration)) {
        return { label: 'Pre-Registered (Awaiting Intake)', icon: UserMultiple02Icon, bg: '#fef3c7', color: '#92400e' };
      }
      const regDate = new Date(p.created_at);
      const isRegisteredToday = regDate.toDateString() === todayStr;
      if (!isRegisteredToday) {
        return { label: 'Registered (Awaiting Triage)', icon: AlertCircleIcon, bg: '#fef3c7', color: '#92400e', isPastAppt: true };
      }
      return { label: 'New Case (Ready for Triage)', icon: UserMultiple02Icon, bg: '#f3f4f6', color: '#4b5563' };
    }

    return { label: 'Registered (No Dose)', icon: UserMultiple02Icon, bg: '#f3f4f6', color: '#4b5563' };
  };
  
  // Memoize statistics to avoid recalculating on every render
  const stats = useMemo(() => ({
    activeCount: patients.filter(p => !isPreRegisteredOnly(p) && (p.status ?? 'active').toLowerCase() === 'active').length,
    pendingCount: patients.filter(p => !isPreRegisteredOnly(p) && (p.status ?? 'active').toLowerCase() === 'pending').length,
  }), [patients]);

  // Build the patient table HTML for the print window
  const buildPrintBody = () => {
    const isTodayQueue = tab === 'today_queue';
    const rows = patients.map((p, i) => {
      const dob    = new Date(p.date_of_birth).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
      const reg    = new Date(p.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
      const statusInfo = getLiveStatus(p);
      const isCat1NoTreatment = isCategory1NoTreatmentRequired(p);
      const isReferred = isTransferredReferral(p);
      const displayStatus = isTodayQueue ? statusInfo.label : (isReferred ? 'Transferred/Referred' : (isCat1NoTreatment ? 'Assessment Completed — No Treatment Required' : (p.status ?? 'active')));
      return `<tr>
        <td style="text-align:center">${i + 1}</td>
        <td style="font-family:monospace">${p.patient_number}</td>
        <td style="font-weight:700">${fullName(p)}</td>
        <td style="text-align:center">${dob}</td>
        <td style="text-align:center;text-transform:capitalize">${p.gender}</td>
        <td>${p.address || '—'}</td>
        <td style="text-align:center">${reg}</td>
        <td style="text-align:center">${displayStatus}</td>
      </tr>`;
    }).join('');
    const sectionTitle = isTodayQueue ? `Today's Queue (${patients.length} shown)` : `I. Registered Patients (${patients.length} shown)`;
    const countNote = isTodayQueue
      ? `Total patients in today's queue: ${total}`
      : `Total registered patients in the system: ${total}`;
    const emptyMsg = isTodayQueue ? "No patients in today’s queue." : "No patients found.";
    return `
      <h3 class="sec">${sectionTitle}</h3>
      <p class="note">${countNote}</p>
      <table>
        <thead><tr>
          <th style="text-align:center;width:3%">#</th>
          <th>Patient No.</th><th>Full Name</th>
          <th style="text-align:center">Date of Birth</th>
          <th style="text-align:center">Gender</th>
          <th>Address</th>
          <th style="text-align:center">Registered On</th>
          <th style="text-align:center">${isTodayQueue ? 'Status / Schedule' : 'Status'}</th>
        </tr></thead>
        <tbody>${rows || `<tr><td colspan="8" style="text-align:center;color:#888">${emptyMsg}</td></tr>`}</tbody>
      </table>`;
  };

  const handleConfirmPrint = () => {
    const isTodayQueue = tab === 'today_queue';
    printDocument({
      clinicName,
      printedBy,
      title: isTodayQueue ? "Today's Queue" : 'Patient List',
      refPrefix: isTodayQueue ? 'TQ' : 'PT',
      leftLogoUrl,
      rightLogoUrl,
      province,
      municipality,
      contactNumber,
      address,
      bodyHtml: buildPrintBody(),
    });
    setShowPrintModal(false);
  };

  // Preview table for the modal
  const th: React.CSSProperties = {
    background: '#f8fafc', color: '#475569', fontWeight: 600,
    padding: '8px 10px', textAlign: 'left', borderBottom: '2px solid #e2e8f0',
    whiteSpace: 'nowrap', fontSize: 11,
  };
  const td: React.CSSProperties = { padding: '7px 10px', borderBottom: '1px solid #f0f0f0', fontSize: 11 };

  const isPatientListRoute = location.pathname.includes('patient-registry') || location.pathname.includes('patient-list');

  return (
    <PatientListRoot>
      <div className="pm-layout">
        {/* ── Table panel ── */}
        <div className="pm-main-panel">
          <div className="pm-panel-header" data-walkthrough="patients-header">
            <div>
              <h1 className="pm-title">
                {isPatientListRoute ? 'Patient List' : 'Patient Management'}
              </h1>
              {/* Breadcrumb */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '8px', fontSize: '13px' }}>
                <button
                  onClick={() => navigate(ROUTES.DASHBOARD)}
                  style={{ background: 'none', border: 'none', padding: 0, color: '#3b82f6', fontSize: '13px', fontFamily: 'inherit', cursor: 'pointer' }}
                >
                  Dashboard
                </button>
                <span style={{ color: '#9ca3af' }}>›</span>
                <span style={{ color: '#6b7280' }}>
                  {isPatientListRoute ? 'Patient List' : 'Patient Registration'}
                </span>
              </div>
            </div>
            {canAddPatient && (
              <button className="pm-add-btn" data-walkthrough="btn-add-patient" onClick={(e) => { (e.currentTarget as HTMLElement)?.blur(); setShowAddModal(true); }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
                </svg>
                Add Patient
              </button>
            )}
          </div>

          {(!registrationStationEnabled || !triageStationEnabled || !treatmentStationEnabled) && (
            <div
              role="alert"
              style={{
                background: '#fffbeb',
                border: '1px solid #fcd34d',
                borderRadius: '10px',
                padding: '10px 14px',
                marginBottom: '16px',
                fontSize: '13px',
                color: '#92400e',
              }}
            >
              <strong>Station Capability Notice:</strong>{' '}
              {!registrationStationEnabled
                ? 'Registration Module is disabled for this clinic — adding patients and new registration check-ins are disabled (read-only access remains available).'
                : !triageStationEnabled
                ? 'Triage Module is disabled — triage check-ins and re-exposure registration are disabled.'
                : 'Treatment Module is disabled — direct nurse treatment check-ins are disabled.'}
            </div>
          )}

          {/* ── Summary Cards ── */}
          <div className="pm-stats-row" data-walkthrough="patients-stats" data-tour="patients-summary">
            <div className="pm-stat-card" data-walkthrough="patient-stat-total">
              <div className="pm-stat-icon pm-stat-icon--teal">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>
                  <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>
                </svg>
              </div>
              <div className="pm-stat-body">
                <p className="pm-stat-label">Total Patients</p>
                <p className="pm-stat-value">{total}</p>
                <p className="pm-stat-sub">All registered</p>
              </div>
            </div>

            <div className="pm-stat-card" data-walkthrough="patient-stat-active">
              <div className="pm-stat-icon pm-stat-icon--green">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>
                </svg>
              </div>
              <div className="pm-stat-body">
                <p className="pm-stat-label">Active Patients</p>
                <p className="pm-stat-value">{stats.activeCount}</p>
                <p className="pm-stat-sub">Currently active</p>
              </div>
            </div>

            <div className="pm-stat-card" data-walkthrough="patient-stat-followup">
              <div className="pm-stat-icon pm-stat-icon--emerald">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
                </svg>
              </div>
              <div className="pm-stat-body">
                <p className="pm-stat-label">Follow-up Patients</p>
                <p className="pm-stat-value">{stats.pendingCount}</p>
                <p className="pm-stat-sub">Pending follow-up</p>
              </div>
            </div>
          </div>

          {/* Unified Filter Tabs */}
          <div className="pm-tabs">
            <button
              data-walkthrough="tab-all-patients"
              className={`pm-tab-btn ${tab === 'all' ? 'pm-tab-btn--active' : ''}`}
              onClick={() => handleTabChange('all')}
            >
              All Patients
              <span className="pm-tab-badge">{tabCounts.all}</span>
            </button>
            <button
              data-walkthrough="tab-today-queue"
              className={`pm-tab-btn ${tab === 'today_queue' ? 'pm-tab-btn--active' : ''}`}
              onClick={() => handleTabChange('today_queue')}
            >
              Today's Queue
              <span className="pm-tab-badge">{tabCounts.today_queue}</span>
            </button>
            <button
              data-walkthrough="tab-online-appointments"
              className={`pm-tab-btn ${tab === 'online' ? 'pm-tab-btn--active' : ''}`}
              onClick={() => handleTabChange('online')}
            >
              Online Appointments
              <span className="pm-tab-badge">{tabCounts.online}</span>
            </button>
            <button
              data-walkthrough="tab-pre-registered"
              className={`pm-tab-btn ${tab === 'pre_registered' ? 'pm-tab-btn--active' : ''}`}
              onClick={() => handleTabChange('pre_registered')}
            >
              Pre-Registered (Mobile)
              <span className="pm-tab-badge">{tabCounts.pre_registered}</span>
            </button>
            <button
              data-walkthrough="tab-overdue"
              className={`pm-tab-btn ${tab === 'overdue' ? 'pm-tab-btn--active' : ''}`}
              onClick={() => handleTabChange('overdue')}
            >
              Overdue
              <span className="pm-tab-badge">{tabCounts.overdue}</span>
            </button>
          </div>

          {/* Controls */}
          <div className="pm-controls" data-walkthrough="patients-search-filter">
            <div className="pm-membership-filter-wrap" data-walkthrough="patients-program-filter">
              <label htmlFor="patient-program-filter" className="pm-filter-label">Program:</label>
              <select
                id="patient-program-filter"
                name="program_filter"
                className="pm-filter-select"
                value={membershipFilter}
                onChange={(e) => handleMembershipFilterChange(e.target.value)}
              >
                <option value="all">All Programs</option>
                <option value="philhealth">PhilHealth</option>
                <option value="fourps">4Ps Beneficiaries</option>
                <option value="dswd_nhts">DSWD NHTS</option>
                <option value="senior_citizen">Senior Citizens</option>
                <option value="pwd">PWD (Disability)</option>
                <option value="indigenous_member">Indigenous Tribe</option>
              </select>
            </div>

            <div className="pm-search-wrap" data-walkthrough="patients-search-input">
              <svg className="pm-search-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
              </svg>
              <input
                id="patient-search-input"
                name="patient_search"
                autoComplete="off"
                className="pm-search"
                style={{ paddingLeft: '38px', paddingRight: '34px' }}
                placeholder="Search patients…"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
              {search && (
                <button className="pm-search-clear" onClick={() => setSearch('')}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                  </svg>
                </button>
              )}
            </div>

            <button data-patient-action="print" className="pm-print-btn" onClick={(e) => { (e.currentTarget as HTMLElement)?.blur(); setShowPrintModal(true); }} title="Print patient list">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <polyline points="6 9 6 2 18 2 18 9"/>
                <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/>
                <rect x="6" y="14" width="12" height="8"/>
              </svg>
              Print
            </button>
          </div>

          {/* Quick Multi-Select Bar (shown when eligible Accept / Check In rows exist and nothing is selected yet) */}
          {selectedPatientIds.length === 0 && (acceptEligiblePatients.length > 0 || checkInEligiblePatients.length > 0) && (
            <div className="pm-quick-select-bar" data-testid="bulk-quick-select-bar">
              <span className="pm-quick-select-label">
                Quick select on this page:
              </span>
              <div className="pm-quick-select-actions">
                {acceptEligiblePatients.length > 0 && (
                  <button
                    type="button"
                    className="pm-quick-pill pm-quick-pill--accept"
                    data-patient-action="quick-select-accept"
                    onClick={() => handleSelectByCategory('accept')}
                  >
                    <CheckIcon sx={{ fontSize: 15 }} />
                    Select Pending Accept ({acceptEligiblePatients.length})
                  </button>
                )}
                {checkInEligiblePatients.length > 0 && (
                  <button
                    type="button"
                    className="pm-quick-pill pm-quick-pill--checkin"
                    data-patient-action="quick-select-checkin"
                    onClick={() => handleSelectByCategory('checkin')}
                  >
                    <CheckIcon sx={{ fontSize: 15 }} />
                    Select Ready to Check In ({checkInEligiblePatients.length})
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Bulk Selection Action Bar (Bulk Accept, Bulk Check In, Print Forms, Walk-in Portal Invites) */}
          {selectedPatientIds.length > 0 && (
            <div className="pm-bulk-bar">
              <div className="pm-bulk-bar-info">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="20 6 9 17 4 12"/>
                </svg>
                <span>
                  {selectedPatientIds.length} Patient{selectedPatientIds.length > 1 ? 's' : ''} Selected
                  {selectedPatientIds.length > 50 ? ' (max 50 per batch)' : ''}
                </span>
              </div>
              <div className="pm-bulk-bar-actions">
                {selectedAcceptTargets.length > 0 && (
                  <button
                    type="button"
                    className="pm-btn-bulk-accept"
                    data-patient-action="bulk-accept"
                    disabled={bulkAccepting || bulkCheckingIn}
                    onClick={(e) => { (e.currentTarget as HTMLElement)?.blur(); setShowBulkAcceptConfirm(true); }}
                  >
                    <CheckIcon sx={{ fontSize: 16 }} />
                    {bulkAccepting ? 'Accepting…' : `Accept Selected (${selectedAcceptTargets.length})`}
                  </button>
                )}
                {selectedCheckInTargets.length > 0 && (
                  <button
                    type="button"
                    className="pm-btn-bulk-checkin"
                    data-patient-action="bulk-checkin"
                    disabled={bulkCheckingIn || bulkAccepting}
                    onClick={(e) => { (e.currentTarget as HTMLElement)?.blur(); setShowBulkCheckInConfirm(true); }}
                  >
                    <CheckIcon sx={{ fontSize: 16 }} />
                    {bulkCheckingIn ? 'Checking In…' : `Check In Selected (${selectedCheckInTargets.length})`}
                  </button>
                )}
                <button
                  type="button"
                  className="pm-btn-bulk-send"
                  data-patient-action="bulk-print-forms"
                  disabled={bulkPrinting}
                  onClick={(e) => { (e.currentTarget as HTMLElement)?.blur(); setShowBulkPrintModal(true); }}
                >
                  {bulkPrinting ? 'Preparing Print…' : `Print Forms (${selectedPatientIds.length})`}
                </button>
                {canSendPortalInvite && selectedWalkinIds.length > 0 && (
                  <button
                    type="button"
                    className="pm-btn-bulk-clear"
                    data-patient-action="bulk-invite"
                    disabled={bulkInviting}
                    onClick={(e) => { (e.currentTarget as HTMLElement)?.blur(); setShowBulkConfirm(true); }}
                  >
                    {bulkInviting ? 'Sending Invites...' : `Send Portal Invites (${selectedWalkinIds.length})`}
                  </button>
                )}
                <button
                  type="button"
                  className="pm-btn-bulk-clear"
                  data-patient-action="clear-selection"
                  onClick={() => setSelectedPatientIds([])}
                >
                  Clear Selection
                </button>
              </div>
            </div>
          )}

          {/* Bulk Action Feedback Message */}
          {bulkFeedback && (
            <div style={{
              padding: '10px 16px',
              borderRadius: '8px',
              marginBottom: '8px',
              fontSize: '13px',
              fontWeight: 500,
              backgroundColor: bulkFeedback.type === 'success' ? '#f0fdf4' : '#fef2f2',
              color: bulkFeedback.type === 'success' ? '#166534' : '#991b1b',
              border: `1px solid ${bulkFeedback.type === 'success' ? '#bbf7d0' : '#fecaca'}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}>
              <span>{bulkFeedback.message}</span>
              <button
                onClick={() => setBulkFeedback(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', fontWeight: 700 }}
              >
                ✕
              </button>
            </div>
          )}

          {/* Table */}
          <div className="pm-table-wrap" data-walkthrough="patients-table-actions" data-patient-tab={tab} aria-busy={loading}>
            {loading && patients.length === 0 ? (
              <div className="pm-state"><div className="pm-spinner" /><p>Loading patients…</p></div>
            ) : error && patients.length === 0 ? (
              <div className="pm-state">
                <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#fca5a5" strokeWidth="1.5">
                  <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
                </svg>
                <p style={{ color: '#ef4444' }}>{error}</p>
                <button className="pm-retry-btn" onClick={fetchPatients}>Retry</button>
              </div>
            ) : !loading && patients.length === 0 ? (
              <div className="pm-state">
                <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#d1d5db" strokeWidth="1.5">
                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
                  <circle cx="9" cy="7" r="4"/>
                  <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>
                </svg>
                <p>
                  {search
                    ? 'No patients match your search.'
                    : tab === 'today_queue'
                    ? 'No patients in today’s queue.'
                    : 'No patients registered in this category.'}
                </p>
              </div>
            ) : (
              <table
                className="pm-table"
                style={{
                  opacity: loading ? 0.6 : 1,
                  transition: 'opacity 0.15s ease',
                  pointerEvents: loading ? 'none' : 'auto',
                }}
              >
                <thead>
                  <tr>
                    <th style={{ width: '56px', textAlign: 'center', paddingLeft: '12px', paddingRight: '6px' }}>
                      {visiblePatientIds.length > 0 && (
                        <div className="pm-header-select-wrap">
                          <input
                            ref={selectAllCheckboxRef}
                            type="checkbox"
                            id="select-all-patients-checkbox"
                            name="select_all_patients"
                            className="pm-checkbox"
                            checked={isAllVisibleSelected}
                            onChange={handleToggleSelectAllVisible}
                            title="Select all patients on this page"
                          />
                          <button
                            type="button"
                            className="pm-header-select-trigger"
                            aria-label="Selection options"
                            aria-haspopup="menu"
                            aria-expanded={Boolean(selectMenuAnchorEl)}
                            data-patient-action="open-select-menu"
                            onClick={(e) => setSelectMenuAnchorEl(e.currentTarget)}
                            title="Select patients by action (Accept, Check In, Walk-in, All)"
                          >
                            <ArrowDropDownIcon sx={{ fontSize: 18 }} />
                          </button>
                          <Menu
                            anchorEl={selectMenuAnchorEl}
                            open={Boolean(selectMenuAnchorEl)}
                            onClose={() => setSelectMenuAnchorEl(null)}
                            anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
                            transformOrigin={{ vertical: 'top', horizontal: 'left' }}
                            slotProps={{ paper: { sx: { minWidth: 230, borderRadius: '10px', mt: 0.5 } } }}
                          >
                            <MenuItem onClick={() => handleSelectByCategory('all')}>
                              <ListItemText
                                primary="All on this page"
                                slotProps={{ primary: { sx: { fontSize: 13, fontWeight: 500 } } }}
                              />
                              <span style={{ fontSize: 12, fontWeight: 700, color: '#64748b' }}>
                                {visiblePatientIds.length}
                              </span>
                            </MenuItem>
                            {canClinical && (
                              <MenuItem
                                disabled={acceptEligiblePatients.length === 0}
                                onClick={() => handleSelectByCategory('accept')}
                              >
                                <ListItemText
                                  primary="Pending Accept"
                                  slotProps={{ primary: { sx: { fontSize: 13, fontWeight: 600, color: acceptEligiblePatients.length > 0 ? '#0369a1' : 'text.disabled' } } }}
                                />
                                <span style={{
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  padding: '1px 7px',
                                  borderRadius: 999,
                                  backgroundColor: acceptEligiblePatients.length > 0 ? '#e0f2fe' : '#f1f5f9',
                                  color: acceptEligiblePatients.length > 0 ? '#0369a1' : '#94a3b8',
                                }}>
                                  {acceptEligiblePatients.length}
                                </span>
                              </MenuItem>
                            )}
                            {(canClinical || (isAuthorizedRegistrationRole && registrationStationEnabled && treatmentStationEnabled)) && (
                              <MenuItem
                                disabled={checkInEligiblePatients.length === 0}
                                onClick={() => handleSelectByCategory('checkin')}
                              >
                                <ListItemText
                                  primary="Ready to Check In"
                                  slotProps={{ primary: { sx: { fontSize: 13, fontWeight: 600, color: checkInEligiblePatients.length > 0 ? '#047857' : 'text.disabled' } } }}
                                />
                                <span style={{
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  padding: '1px 7px',
                                  borderRadius: 999,
                                  backgroundColor: checkInEligiblePatients.length > 0 ? '#d1fae5' : '#f1f5f9',
                                  color: checkInEligiblePatients.length > 0 ? '#047857' : '#94a3b8',
                                }}>
                                  {checkInEligiblePatients.length}
                                </span>
                              </MenuItem>
                            )}
                            {canSendPortalInvite && (
                              <MenuItem
                                disabled={walkinVisiblePatients.length === 0}
                                onClick={() => handleSelectByCategory('walkin')}
                              >
                                <ListItemText
                                  primary="Walk-in Patients"
                                  slotProps={{ primary: { sx: { fontSize: 13, fontWeight: 500 } } }}
                                />
                                <span style={{ fontSize: 12, fontWeight: 700, color: '#64748b' }}>
                                  {walkinVisiblePatients.length}
                                </span>
                              </MenuItem>
                            )}
                            {selectedPatientIds.length > 0 && [
                              <Divider key="divider" sx={{ my: 0.5 }} />,
                              <MenuItem key="clear" onClick={() => handleSelectByCategory('none')}>
                                <ListItemText
                                  primary="Clear Selection"
                                  slotProps={{ primary: { sx: { fontSize: 13, fontWeight: 500, color: '#dc2626' } } }}
                                />
                              </MenuItem>,
                            ]}
                          </Menu>
                        </div>
                      )}
                    </th>
                    <th style={{ textAlign: 'center', minWidth: '115px' }}>Patient No.</th>
                    <th>Patient Name</th>
                    <th style={{ textAlign: 'center' }}>Source</th>
                    <th style={{ textAlign: 'center' }}>Date Registered</th>
                    <th style={{ textAlign: 'center' }}>Status / Schedule</th>
                    <th style={{ textAlign: 'right', paddingRight: '22px', minWidth: '330px' }} className="pm-th-actions">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {patients.map(p => {
                    const patientId = Number(p.patient_id || p.id);
                    const statusInfo = getLiveStatus(p);
                    const rowState = rowEligibilityById.get(patientId);
                    const isOnline = rowState ? rowState.isOnline : isOnlinePatient(p);
                    const mobileIntakeForCheckIn = rowState?.mobileIntakeForCheckIn;
                    const mobileIntakeIsDue = Boolean(rowState?.mobileIntakeIsDue);
                    const canCheckInToNurse = Boolean(rowState?.canCheckInToNurse);
                    const canRegisterNewExposure = Boolean(rowState?.canRegisterNewExposure);

                    return (
                      <tr key={`patient-${patientId}`}>
                        <td style={{ textAlign: 'center' }}>
                          <input
                            type="checkbox"
                            id={`select-patient-${patientId}`}
                            name={`select_patient_${patientId}`}
                            className="pm-checkbox"
                            checked={selectedPatientIds.includes(patientId)}
                            onChange={() => handleToggleSelectPatient(p)}
                            title="Select patient for bulk accept, check-in, printing, or portal invite"
                          />
                        </td>
                        <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}><span className="pm-patient-no">{p.patient_number}</span></td>
                        <td>
                          <div>
                            <span className="pm-patient-name">{fullName(p)}</span>
                            <div style={{ fontSize: '11px', color: '#6b7280', marginTop: '2px' }}>
                              {p.age ? `${p.age}y · ` : ''}{p.gender} {p.contact_number ? `· ${p.contact_number}` : ''}
                            </div>
                          </div>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          {isOnline ? (
                            <span className="pm-chip-online">
                              Online
                            </span>
                          ) : (
                            <span className="pm-chip-walkin">
                              Walk-in
                            </span>
                          )}
                        </td>
                        <td style={{ textAlign: 'center' }}>{formatDate(p.created_at)}</td>
                        <td style={{ textAlign: 'center' }}>
                          <span style={{
                            padding: '4px 10px',
                            borderRadius: '12px',
                            fontSize: '11px',
                            fontWeight: 600,
                            backgroundColor: statusInfo.bg,
                            color: statusInfo.color,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                          }}>
                            {statusInfo.icon && <HugeiconsIcon icon={statusInfo.icon} size={13} strokeWidth={2} />}
                            {statusInfo.label}
                          </span>
                          {p.actions?.check_in_blocked_reason === 'REASSESSMENT_REQUIRED' && (
                            <div style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '4px',
                              marginTop: '4px',
                              fontSize: '11px',
                              fontWeight: 500,
                              color: '#d97706',
                            }}>
                              <LockIcon sx={{ fontSize: 13 }} />
                              <span>Check in blocked until reassessed</span>
                            </div>
                          )}
                        </td>
                        <td style={{ textAlign: 'right', paddingRight: '16px', minWidth: '330px' }}>
                          <PatientRowActions
                            patient={p}
                            actions={p.actions}
                            secondaryClinical={
                              canCheckInToNurse
                                ? 'nurse_queue'
                                : canRegisterNewExposure
                                ? 'new_exposure'
                                : null
                            }
                            canClinical={canClinical}
                            canInvite={canSendPortalInvite}
                            onAccept={handleAcceptBooking}
                            onCheckIn={(patient) => {
                              if (mobileIntakeIsDue && mobileIntakeForCheckIn) {
                                handleOpenMobileIntakeCheckIn(patient, mobileIntakeForCheckIn);
                              } else if (canCheckInToNurse) {
                                handleNurseCheckIn(patient);
                              } else {
                                handleOpenReassessmentCheckIn(patient, 'checkin');
                              }
                            }}
                            onReassess={(patient) => handleOpenReassessmentCheckIn(patient, 'reassess')}
                            onNurseCheckIn={handleNurseCheckIn}
                            onNewExposure={(patient) => {
                              setSelectedViewPatient(patient);
                              setOpenReExposureOnView(true);
                              setShowViewModal(true);
                            }}
                            onInvite={(patient, mode) => {
                              const hasEmail = Boolean(patient.email && patient.email.trim());
                              if (!hasEmail) {
                                setSelectedInvitePatient(patient);
                                setShowInviteModal(true);
                              } else {
                                handleDirectInvite(patient, mode);
                              }
                            }}
                            onView={(patient) => {
                              setSelectedViewPatient(patient);
                              setOpenReExposureOnView(false);
                              setShowViewModal(true);
                            }}
                            loadingAction={
                              acceptingPatientId === (p.patient_id || p.id)
                                ? 'accept'
                                : checkingInPatientId === (p.patient_id || p.id)
                                ? 'checkin'
                                : checkingInNursePatientId === (p.patient_id || p.id)
                                ? 'nurse_queue'
                                : invitingPatientId === (p.patient_id || p.id)
                                ? 'invite'
                                : null
                            }
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            {!error && (patients.length > 0 || total > 0) && (
              <TablePaginator
                count={total}
                page={page - 1}
                rowsPerPage={perPage}
                onPageChange={(p) => setPage(p + 1)}
                onRowsPerPageChange={(r) => {
                  setPerPage(r);
                  setPage(1);
                }}
              />
            )}
          </div>
        </div>
      </div>

      {/* ── Modals ── */}
      {canAddPatient && showAddModal && (
        <AddPatientModal
          role={userRole}
          onClose={() => setShowAddModal(false)}
          onSelectExistingPatient={(patientId) => {
            setShowAddModal(false);
            const cached = patients.find((p) => (p.patient_id || p.id) === patientId);
            if (cached) {
              setSelectedViewPatient(cached);
              setOpenReExposureOnView(false);
              setShowViewModal(true);
            }
            api
              .get(`/patients/${patientId}`)
              .then((res) => {
                if (res.data) {
                  setSelectedViewPatient(res.data.patient || res.data);
                  setOpenReExposureOnView(false);
                  setShowViewModal(true);
                }
              })
              .catch(() => {});
          }}
          onSuccess={() => {
            setShowAddModal(false);
            fetchPatients();
            setSuccessModal({
              open: true,
              title: 'Patient Registered',
              message: 'Patient record has been saved successfully.',
            });
          }}
        />
      )}

      {showPrintModal && (
        <PrintPreviewModal
          title={tab === 'today_queue' ? "Today's Queue" : 'Patient List'}
          clinicName={clinicName}
          printedBy={printedBy}
          leftLogoUrl={leftLogoUrl}
          rightLogoUrl={rightLogoUrl}
          province={province}
          municipality={municipality}
          contactNumber={contactNumber}
          onConfirm={handleConfirmPrint}
          onCancel={() => setShowPrintModal(false)}
        >
          {/* Preview table */}
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-h)', borderLeft: '3px solid #10b981', paddingLeft: 10, marginBottom: 10 }}>
            {tab === 'today_queue' ? `Today's Queue (${patients.length} shown)` : `Registered Patients (${patients.length} shown)`}
          </div>
          <div style={{ border: '1px solid #e5e7eb', borderRadius: 8, overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>{['#', 'Patient No.', 'Full Name', 'DOB', 'Gender', 'Registered On', tab === 'today_queue' ? 'Status / Schedule' : 'Status'].map(h => <th key={h} style={th}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {patients.length === 0
                  ? <tr><td colSpan={7} style={{ textAlign: 'center', padding: 20, color: '#6b7280' }}>{tab === 'today_queue' ? "No patients in today’s queue." : "No patients."}</td></tr>
                  : patients.map((p, i) => {
                    const statusInfo = getLiveStatus(p);
                    const isTodayQueue = tab === 'today_queue';
                    return (
                      <tr key={`print-patient-${p.patient_id || p.id}`} style={i % 2 !== 0 ? { background: '#f9fafb' } : {}}>
                        <td style={td}>{i + 1}</td>
                        <td style={{ ...td, fontFamily: 'monospace', fontSize: 10 }}>{p.patient_number}</td>
                        <td style={{ ...td, fontWeight: 600 }}>{fullName(p)}</td>
                        <td style={td}>{formatDate(p.date_of_birth)}</td>
                        <td style={{ ...td, textTransform: 'capitalize' }}>{p.gender}</td>
                        <td style={td}>{formatDate(p.created_at)}</td>
                        <td style={td}>
                          {isTodayQueue ? (
                            <span style={{
                              padding: '2px 7px', borderRadius: 20, fontSize: 10, fontWeight: 600,
                              background: statusInfo.bg,
                              color: statusInfo.color,
                            }}>
                              {statusInfo.label}
                            </span>
                          ) : (
                            <span style={{
                              padding: '2px 7px', borderRadius: 20, fontSize: 10, fontWeight: 600,
                              background: p.status === 'active' ? '#d1fae5' : p.status === 'pending' ? '#fef3c7' : '#f3f4f6',
                              color:      p.status === 'active' ? '#065f46' : p.status === 'pending' ? '#92400e' : '#374151',
                            }}>
                              {(p.status ?? 'active').charAt(0).toUpperCase() + (p.status ?? 'active').slice(1)}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                }
              </tbody>
            </table>
          </div>
        </PrintPreviewModal>
      )}

      {/* ── Invite Patient to Mobile Portal Modal ── */}
      <InvitePatientModal
        open={showInviteModal}
        patient={selectedInvitePatient}
        onClose={() => {
          setShowInviteModal(false);
          setSelectedInvitePatient(null);
        }}
        onSuccess={() => {
          fetchPatients();
        }}
      />

      <PatientEditModal
        open={showEditModal}
        patient={selectedEditPatient}
        onClose={() => {
          setShowEditModal(false);
          setSelectedEditPatient(null);
        }}
        onSave={() => {
          fetchPatients();
          setSuccessModal({
            open: true,
            title: 'Patient Updated',
            message: 'Patient profile has been updated successfully.',
          });
        }}
      />


      {/* ── View Patient Profile Modal ── */}
      <PatientDetailsModal
        open={showViewModal}
        patient={selectedViewPatient}
        initialNewExposureOpen={openReExposureOnView}
        onClose={() => {
          setShowViewModal(false);
          setSelectedViewPatient(null);
          setOpenReExposureOnView(false);
        }}
        onPatientUpdated={() => {
          fetchPatients();
        }}
        onEdit={(p) => {
          setSelectedEditPatient(p);
          setShowEditModal(true);
        }}
      />

      {/* ── Check-In Success Modal (Modern Notification) ── */}
      {checkInModalData && (
        <ConfirmationDialog
          variant="success"
          title="Patient Checked In"
          message={
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', alignItems: 'center', marginTop: '6px' }}>
              <div style={{
                background: 'linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%)',
                border: '1.5px solid #86efac',
                borderRadius: '14px',
                padding: '16px 24px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '4px',
                width: '100%',
                boxShadow: '0 2px 8px rgba(16, 185, 129, 0.12)',
              }}>
                <span style={{ fontSize: '11px', fontWeight: 700, color: '#065f46', textTransform: 'uppercase', letterSpacing: '0.6px' }}>
                  Live Queue Number
                </span>
                <span style={{ fontSize: '36px', fontWeight: 800, color: '#047857', fontFamily: 'monospace', letterSpacing: '-0.5px' }}>
                  #{String(checkInModalData.queueNumber).padStart(3, '0')}
                </span>
                <span style={{ fontSize: '11.5px', fontWeight: 600, color: '#10b981', background: 'var(--card-bg-solid, #ffffff)', padding: '2px 10px', borderRadius: '999px', border: '1px solid var(--border-glow, #a7f3d0)' }}>
                  {checkInModalData.station}
                </span>
              </div>

              <div style={{ fontSize: '13.5px', color: 'var(--text-m, #4b5563)', textAlign: 'center', lineHeight: 1.5 }}>
                <strong style={{ color: 'var(--text-h, #111827)' }}>{checkInModalData.patientName}</strong> has been successfully placed in the active queue.
              </div>
            </div>
          }
          confirmLabel="Go to Queue"
          cancelLabel="Done"
          onConfirm={() => {
            setCheckInModalData(null);
            navigate('/queue');
          }}
          onCancel={() => setCheckInModalData(null)}
        />
      )}

      {/* ── Check-In Error Modal ── */}
      {checkInError && (
        <ConfirmationDialog
          variant="danger"
          title="Check-In Notice"
          message={checkInError}
          confirmLabel="OK"
          hideCancel
          onConfirm={() => setCheckInError('')}
        />
      )}

      {/* ── Bulk Accept Confirmation Modal ── */}
      {showBulkAcceptConfirm && (
        <ConfirmationDialog
          variant="confirm"
          title="Accept Selected Bookings"
          message={
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', textAlign: 'left' }}>
              <p style={{ margin: 0, fontSize: '13.5px', color: 'var(--text-h, #374151)' }}>
                Confirm and accept pending online bookings for{' '}
                <strong>{selectedAcceptTargets.length} selected patient{selectedAcceptTargets.length === 1 ? '' : 's'}</strong>?
              </p>
              <div style={{
                maxHeight: '170px',
                overflowY: 'auto',
                border: '1px solid var(--border-glow, #e2e8f0)',
                borderRadius: '8px',
                padding: '8px 10px',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
                fontSize: '12.5px',
              }}>
                {selectedAcceptTargets.slice(0, 8).map((p) => (
                  <div key={`bulk-accept-${p.patient_id || p.id}`} style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                    <span style={{ fontWeight: 600 }}>{fullName(p)}</span>
                    <span style={{ fontFamily: 'monospace', fontSize: '11.5px', color: '#64748b' }}>{p.patient_number}</span>
                  </div>
                ))}
                {selectedAcceptTargets.length > 8 && (
                  <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>
                    +{selectedAcceptTargets.length - 8} more patient(s)
                  </div>
                )}
              </div>
              {selectedPatientIds.length > selectedAcceptTargets.length && (
                <p style={{ margin: 0, fontSize: '12px', color: '#6b7280' }}>
                  {selectedPatientIds.length - selectedAcceptTargets.length} other selected row(s) without a pending booking will be untouched.
                </p>
              )}
              <p style={{ margin: 0, fontSize: '12px', color: '#6b7280' }}>
                Each confirmed patient will be notified in the mobile app.
              </p>
            </div>
          }
          confirmLabel={bulkAccepting ? 'Accepting…' : `Accept (${selectedAcceptTargets.length})`}
          cancelLabel="Cancel"
          onConfirm={handleConfirmBulkAccept}
          onCancel={() => setShowBulkAcceptConfirm(false)}
        />
      )}

      {/* ── Bulk Check-In Confirmation Modal ── */}
      {showBulkCheckInConfirm && (
        <ConfirmationDialog
          variant="confirm"
          title="Check In Selected Patients"
          message={
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', textAlign: 'left' }}>
              <p style={{ margin: 0, fontSize: '13.5px', color: 'var(--text-h, #374151)' }}>
                Check in{' '}
                <strong>{selectedCheckInTargets.length} selected patient{selectedCheckInTargets.length === 1 ? '' : 's'}</strong>{' '}
                into today&apos;s live queue?
              </p>
              <div style={{
                maxHeight: '170px',
                overflowY: 'auto',
                border: '1px solid var(--border-glow, #e2e8f0)',
                borderRadius: '8px',
                padding: '8px 10px',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
                fontSize: '12.5px',
              }}>
                {selectedCheckInTargets.slice(0, 8).map((p) => {
                  const state = rowEligibilityById.get(Number(p.patient_id || p.id));
                  const destLabel = state?.mobileIntakeIsDue
                    ? 'Doctor Triage'
                    : state?.canCheckInToNurse
                    ? 'Treatment Queue'
                    : 'Doctor Triage';
                  return (
                    <div key={`bulk-checkin-${p.patient_id || p.id}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontWeight: 600 }}>{fullName(p)}</span>
                      <span style={{ fontSize: '11px', fontWeight: 600, color: '#047857', background: '#ecfdf5', padding: '1px 7px', borderRadius: '999px' }}>
                        {destLabel}
                      </span>
                    </div>
                  );
                })}
                {selectedCheckInTargets.length > 8 && (
                  <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>
                    +{selectedCheckInTargets.length - 8} more patient(s)
                  </div>
                )}
              </div>
              {selectedPatientIds.length > selectedCheckInTargets.length && (
                <p style={{ margin: 0, fontSize: '12px', color: '#6b7280' }}>
                  {selectedPatientIds.length - selectedCheckInTargets.length} other selected row(s) not eligible for direct check-in will be untouched.
                </p>
              )}
              <p style={{ margin: 0, fontSize: '12px', color: '#6b7280' }}>
                Each patient will receive a sequential queue number automatically. To record vital signs or merge duplicates, check in individually using the row button.
              </p>
            </div>
          }
          confirmLabel={bulkCheckingIn ? 'Checking In…' : `Check In (${selectedCheckInTargets.length})`}
          cancelLabel="Cancel"
          onConfirm={handleConfirmBulkCheckIn}
          onCancel={() => setShowBulkCheckInConfirm(false)}
        />
      )}

      {/* ── Bulk Accept / Bulk Check-In Result Modal ── */}
      {bulkResultModal && (
        <ConfirmationDialog
          variant={bulkResultModal.results.some((r) => r.status === 'accepted' || r.status === 'checked_in' || r.status === 'already_confirmed' || r.status === 'already_in_queue') ? 'success' : 'danger'}
          title={bulkResultModal.title}
          message={
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', textAlign: 'left' }}>
              <p style={{ margin: 0, fontSize: '13.5px', fontWeight: 600, color: 'var(--text-h, #111827)' }}>
                {bulkResultModal.summary}
              </p>
              {bulkResultModal.results.length > 0 && (
                <div style={{
                  maxHeight: '240px',
                  overflowY: 'auto',
                  border: '1px solid var(--border-glow, #e2e8f0)',
                  borderRadius: '10px',
                  padding: '8px 10px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                }}>
                  {bulkResultModal.results.map((item, idx) => {
                    const isSuccess = item.status === 'accepted' || item.status === 'checked_in';
                    const isInfo = item.status === 'already_confirmed' || item.status === 'already_in_queue';
                    const badgeBg = isSuccess ? '#ecfdf5' : isInfo ? '#eff6ff' : '#fef2f2';
                    const badgeColor = isSuccess ? '#047857' : isInfo ? '#1d4ed8' : '#b91c1c';
                    const badgeText = item.status === 'checked_in'
                      ? (item.queue_number ? `Queue #${String(item.queue_number).padStart(3, '0')}` : 'Checked In')
                      : item.status === 'accepted'
                      ? 'Confirmed'
                      : item.status === 'already_in_queue'
                      ? (item.queue_number ? `Already #${String(item.queue_number).padStart(3, '0')}` : 'Already in Queue')
                      : item.status === 'already_confirmed'
                      ? 'Already Confirmed'
                      : 'Skipped';
                    return (
                      <div
                        key={`bulk-res-${item.patient_id ?? item.appointment_id ?? idx}`}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '2px',
                          paddingBottom: idx < bulkResultModal.results.length - 1 ? '6px' : 0,
                          borderBottom: idx < bulkResultModal.results.length - 1 ? '1px solid rgba(148, 163, 184, 0.2)' : 'none',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                          <span style={{ fontSize: '12.5px', fontWeight: 600 }}>
                            {item.patient_name || (item.patient_id ? `Patient #${item.patient_id}` : `Appointment #${item.appointment_id}`)}
                          </span>
                          <span style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '999px',
                            backgroundColor: badgeBg,
                            color: badgeColor,
                            whiteSpace: 'nowrap',
                          }}>
                            {badgeText}
                          </span>
                        </div>
                        {(item.station || (!isSuccess && item.message)) && (
                          <span style={{ fontSize: '11.5px', color: isSuccess || isInfo ? '#64748b' : '#b91c1c' }}>
                            {isSuccess && item.station ? item.station : item.message}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          }
          confirmLabel={bulkResultModal.kind === 'checkin' && bulkResultModal.results.some((r) => r.status === 'checked_in' || r.status === 'already_in_queue') ? 'Go to Queue' : 'Done'}
          cancelLabel={bulkResultModal.kind === 'checkin' && bulkResultModal.results.some((r) => r.status === 'checked_in' || r.status === 'already_in_queue') ? 'Done' : undefined}
          hideCancel={!(bulkResultModal.kind === 'checkin' && bulkResultModal.results.some((r) => r.status === 'checked_in' || r.status === 'already_in_queue'))}
          onConfirm={() => {
            const shouldGoQueue = bulkResultModal.kind === 'checkin' && bulkResultModal.results.some((r) => r.status === 'checked_in' || r.status === 'already_in_queue');
            setBulkResultModal(null);
            if (shouldGoQueue) {
              navigate('/queue');
            }
          }}
          onCancel={() => setBulkResultModal(null)}
        />
      )}

      {/* ── Bulk Portal Invite Confirmation Modal ── */}
      {showBulkConfirm && (
        <ConfirmationDialog
          variant="confirm"
          title="Send Portal Invitations"
          message={
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <p style={{ margin: 0, fontSize: '13.5px', color: '#374151' }}>
                Are you sure you want to send Mobile Patient Portal invitations via email to{' '}
                <strong>{selectedWalkinIds.length} selected walk-in patient(s)</strong>?
              </p>
              <p style={{ margin: 0, fontSize: '12px', color: '#6b7280' }}>
                Patients with existing verified accounts or missing contact numbers will be automatically skipped.
              </p>
            </div>
          }
          confirmLabel={bulkInviting ? 'Sending...' : 'Send Invitations'}
          cancelLabel="Cancel"
          onConfirm={handleConfirmBulkInvite}
          onCancel={() => setShowBulkConfirm(false)}
        />
      )}

      {/* ── Returning Patient Vitals & Referral Check-In / Reassessment Modal ── */}
      {reassessmentCheckInPatient && (
        <ReturningPatientCheckInModal
          open={Boolean(reassessmentCheckInPatient)}
          mode={reassessmentCheckInPatient.mode}
          patient={reassessmentCheckInPatient.patient}
          onClose={() => setReassessmentCheckInPatient(null)}
          onSuccess={(modalData) => {
            setReassessmentCheckInPatient(null);
            if (modalData.alreadyInQueue) {
              showToast('Patient is already in the queue.', 'info');
            } else {
              setCheckInModalData(modalData);
              showToast('Patient checked in successfully!', 'success');
            }
            fetchPatients();
          }}
        />
      )}

      {/* ── Online Booking Mobile Intake Check-In Modal ── */}
      {onlineCheckInTarget && (
        <OnlineIntakeCheckInModal
          open={Boolean(onlineCheckInTarget)}
          patient={onlineCheckInTarget.patient}
          intake={onlineCheckInTarget.intake}
          onClose={() => setOnlineCheckInTarget(null)}
          onSuccess={(modalData) => {
            setOnlineCheckInTarget(null);
            setCheckInModalData(modalData);
            fetchPatients();
          }}
        />
      )}

      {/* ── Bulk Print Patient Forms Dialog (Form 1, Form 2, Form 3 in one print job) ── */}
      <Dialog
        open={showBulkPrintModal}
        onClose={() => !bulkPrinting && setShowBulkPrintModal(false)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ fontWeight: 700, fontSize: 16, pb: 1 }}>
          Print Patient Documents
        </DialogTitle>
        <DialogContent sx={{ pt: 1 }}>
          <Typography sx={{ fontSize: 13, color: 'text.secondary', mb: 2 }}>
            Generate one collated print packet for{' '}
            <strong>
              {Math.min(selectedPatientIds.length, 50)} selected patient{selectedPatientIds.length === 1 ? '' : 's'}
            </strong>
            . Forms are ordered per patient (Form 1 → Form 2 → Form 3).
          </Typography>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {([
              { key: 'form1', title: 'Form 1 · Patient Enrolment Record', desc: 'Registration demographics & enrolment' },
              { key: 'form2', title: 'Form 2 · Individual Treatment Record', desc: 'Doctor consultation, diagnosis & orders' },
              { key: 'form3', title: 'Form 3 · Animal Bite Treatment Record', desc: 'Nurse vaccination doses & prophylaxis' },
            ] as const).map((item) => {
              const checked = bulkPrintForms.includes(item.key);
              return (
                <label
                  key={item.key}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: `1px solid ${checked ? 'rgba(5, 150, 105, 0.45)' : 'var(--border-glow, #e2e8f0)'}`,
                    background: checked ? 'rgba(16, 185, 129, 0.05)' : 'transparent',
                    cursor: bulkPrinting ? 'not-allowed' : 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={bulkPrinting}
                    onChange={() => handleToggleBulkPrintForm(item.key)}
                    style={{ marginTop: 3, accentColor: '#059669', width: 16, height: 16 }}
                  />
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary, #0f172a)' }}>
                      {item.title}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-secondary, #64748b)' }}>
                      {item.desc}
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2, gap: 1 }}>
          <Button
            onClick={() => setShowBulkPrintModal(false)}
            disabled={bulkPrinting}
            variant="text"
            sx={{ textTransform: 'none', fontWeight: 600 }}
          >
            Cancel
          </Button>
          <Button
            onClick={() => void handleConfirmBulkPrint()}
            disabled={bulkPrinting || bulkPrintForms.length === 0}
            variant="contained"
            disableElevation
            sx={{ textTransform: 'none', fontWeight: 700 }}
          >
            {bulkPrinting
              ? 'Preparing Print…'
              : `Print ${Math.min(selectedPatientIds.length, 50) * bulkPrintForms.length} Form${
                  Math.min(selectedPatientIds.length, 50) * bulkPrintForms.length === 1 ? '' : 's'
                }`}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Success Modal ── */}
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

      {/* ── Global Toast / Snackbar ── */}
      <Snackbar
        open={toast.open}
        autoHideDuration={4000}
        onClose={() => setToast(prev => ({ ...prev, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          onClose={() => setToast(prev => ({ ...prev, open: false }))}
          severity={toast.severity}
          sx={{ width: '100%', borderRadius: '8px', boxShadow: 3 }}
        >
          {toast.message}
        </Alert>
      </Snackbar>
    </PatientListRoot>
  );
}

