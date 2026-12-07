import { resolvePrintLogoUrls } from '../../../components/print/printHeaderHelper';
import { waitForPrintImages } from '../../../components/print/printReady';
import { printPatientPacket } from '../../../components/print/printPatientPacket';
import { useState, useEffect, useRef, type ReactNode } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Box,
  Typography,
  Chip,
  CircularProgress,
  TextField,
  Menu,
  MenuItem,
  Divider,
  ListSubheader,
} from '@mui/material';
import { LockOutlined as LockIcon, KeyboardArrowDown as KeyboardArrowDownIcon } from '@mui/icons-material';
import { Icon } from '../../../shared/components/ui/Icon';
import GeneralTreatmentForm from '../../consultations/components/GeneralTreatmentForm';
import VaccinationRecordForm from '../../vaccinations/components/VaccinationRecordForm';
import { RegistrationVitalsSection, type RegistrationVitalsFields } from './AddPatientModal/sections/RegistrationVitalsSection';
import { RegistrationFeesSection } from './AddPatientModal/sections/RegistrationFeesSection';
import EncounterFeesView from './EncounterFeesView';
import OnlineReferralPhoto from './OnlineReferralPhoto';
import { RegistrationDialog } from './AddPatientModal/RegistrationDialog.styles';
import { RegistrationErrors } from './AddPatientModal/registrationAccessibility';
import { validateTemperatureValue } from '../../../shared/utils/temperature';
import ConfirmationDialog, { SuccessModal } from '../../../components/feedback/ConfirmationDialog';
import PatientEditModal from './PatientEditModal';
import TagoloanTreatmentCardModal from '../../vaccinations/components/TagoloanTreatmentCardModal';
import DohTransferSlipModal from '../../vaccinations/components/DohTransferSlipModal';
import EpisodeHistoryFolderTree, { type HistoricalOpenMeta } from '../../queue/components/EpisodeHistoryFolderTree';
import api from '../../../shared/services/api';
import { isValidFourDigitYearDate, sanitizeDateInput } from '../../../shared/utils/date';
import { useAuth } from '../../../shared/contexts/AuthContext';
import type { Patient, RegistrationFeePayload } from '../types';
import { getMembershipByType, getPatientMemberships } from '../utils/memberships';
import { useAddressLocation } from '../hooks';
import PlaceOfExposureSection from '../../consultations/components/sections/PlaceOfExposureSection';

interface PatientDetailsModalProps {
  open: boolean;
  patient: Patient | null;
  onClose: () => void;
  onEdit?: (patient: Patient) => void;
  onPatientUpdated?: (patient: any) => void;
  readOnly?: boolean;
  initialNewExposureOpen?: boolean;
}

// ── Read-only Banner ─────────────────────────────────────────────────────────

function ReadOnlyBanner() {
  return (
    <Box sx={{
      display: 'flex', alignItems: 'center', gap: 1.5,
      px: 2.5, py: 1.5, mb: 3,
      bgcolor: 'rgba(245, 158, 11, 0.12)', border: '1px solid rgba(245, 158, 11, 0.3)', borderRadius: 2,
    }}>
      <LockIcon sx={{ fontSize: 16, color: '#f59e0b', flexShrink: 0 }} />
      <Typography sx={{ fontSize: 13, color: 'var(--text-b, #92400e)' }}>
        You are viewing this form in <strong>read-only mode</strong>.
      </Typography>
    </Box>
  );
}

// ── Tab Bar ──────────────────────────────────────────────────────────────────

const TABS = [
  { key: 'history', label: 'Patient History', roleLabel: 'Timeline & Visits', owner: 'all'          as const },
  { key: 'form1',   label: 'Form 1',          roleLabel: 'Registration',     owner: 'registration' as const },
  { key: 'form2',   label: 'Form 2',          roleLabel: 'Doctor',           owner: 'triage'        as const },
  { key: 'form3',   label: 'Form 3',          roleLabel: 'Nurse',            owner: 'treatment'     as const },
];

function TabBar({ active, onSelect }: { active: string; onSelect: (key: string) => void }) {
  return (
    <Box sx={{ display: 'flex', borderBottom: '1px solid var(--border-glow, #f3f4f6)', px: 0, bgcolor: 'var(--card-bg-solid, #ffffff)' }}>
      {TABS.map(tab => {
        const isActive = active === tab.key;
        return (
          <button
            key={tab.key}
            onClick={() => onSelect(tab.key)}
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              padding: '12px 18px',
              background: 'none',
              border: 'none',
              borderBottom: isActive ? '2px solid #10b981' : '2px solid transparent',
              marginBottom: -1,
              cursor: 'pointer',
              fontFamily: 'inherit',
              transition: 'all 0.15s',
            }}
          >
            <span style={{
              fontSize: 13.5,
              fontWeight: isActive ? 700 : 500,
              color: isActive ? '#10b981' : 'var(--text-m, #6b7280)',
            }}>
              {tab.label}
            </span>
            <span style={{
              fontSize: 11,
              fontWeight: 600,
              padding: '2px 8px',
              borderRadius: 999,
              backgroundColor: isActive ? 'rgba(16, 185, 129, 0.15)' : 'rgba(107, 114, 128, 0.1)',
              color: isActive ? '#10b981' : 'var(--text-m, #9ca3af)',
              border: `1px solid ${isActive ? 'rgba(16, 185, 129, 0.3)' : 'var(--border-glow, #e5e7eb)'}`,
            }}>
              {tab.roleLabel}
            </span>
          </button>
        );
      })}
    </Box>
  );
}

// ── Form 1 helpers ───────────────────────────────────────────────────────────

const CIVIL_STATUS_LABELS: Record<string, string> = {
  single: 'Single', married: 'Married', widowed: 'Widowed',
  separated: 'Separated', annulled: 'Annulled', cohabitation: 'Co-Habitation',
};
const EDUCATIONAL_ATTAINMENT_LABELS: Record<string, string> = {
  no_formal: 'No Formal Education', elementary: 'Elementary', high_school: 'High School',
  vocational: 'Vocational', college: 'College', post_graduate: 'Post Graduate',
};
const EMPLOYMENT_STATUS_LABELS: Record<string, string> = {
  employed: 'Employed', unemployed: 'None/Unemployed', self_employed: 'Self-Employed',
  retired: 'Retired', student: 'Student',
};
const FAMILY_MEMBER_LABELS: Record<string, string> = {
  father: 'Father (Ama)', mother: 'Mother (Ina)', son: 'Son (Anak na Lalaki)',
  daughter: 'Daughter (Anak na Babae)', others: 'Others',
};
const PHILHEALTH_STATUS_LABELS: Record<string, string> = { member: 'Member', dependent: 'Dependent' };
const PHILHEALTH_CATEGORY_LABELS: Record<string, string> = {
  fe_private: 'FE – Private', fe_government: 'FE – Government', ie: 'IE', others: 'Others',
};

function toRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}
function firstNonEmpty(...values: unknown[]): unknown {
  for (const v of values) {
    if (v === null || v === undefined) continue;
    if (typeof v === 'string' && v.trim() === '') continue;
    return v;
  }
  return undefined;
}
function asDisplayValue(value: unknown): string {
  if (value === null || value === undefined) return 'N/A';
  if (typeof value === 'string') return value.trim() || 'N/A';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'N/A';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return String(value);
}
function asDate(value: unknown): string {
  if (!value) return 'N/A';
  const text = String(value).trim();
  if (!text) return 'N/A';
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return asDisplayValue(value);
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}
function asOption(value: unknown, labels: Record<string, string>): string {
  const raw = asDisplayValue(value);
  if (raw === 'N/A') return raw;
  return labels[raw] ?? raw.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}
function asYesNo(value: unknown): string {
  const raw = String(value ?? '').trim().toLowerCase();
  if (!raw) return 'N/A';
  if (raw === 'yes') return 'Yes';
  if (raw === 'no') return 'No';
  return asDisplayValue(value);
}

// ── Form 1 Section & Field ───────────────────────────────────────────────────

function Form1Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box sx={{ borderBottom: '1px solid var(--border-glow, #f3f4f6)', p: 3, '&:last-of-type': { borderBottom: 'none' } }}>
      <Typography sx={{
        fontSize: 13, fontWeight: 700, color: '#10b981',
        textTransform: 'uppercase', letterSpacing: '0.5px', mb: 2,
      }}>
        {title}
      </Typography>
      {children}
    </Box>
  );
}

function Form1Field({ label, value }: { label: string; value: string }) {
  const isEmpty = value === 'N/A';
  return (
    <Box>
      <Typography sx={{
        fontSize: 11, fontWeight: 600, color: 'var(--text-m, #9ca3af)',
        textTransform: 'uppercase', letterSpacing: '0.45px', mb: 0.5,
      }}>
        {label}
      </Typography>
      <Typography sx={{
        fontSize: 14, color: isEmpty ? 'var(--text-m, #9ca3af)' : 'var(--text-h, #111827)', fontWeight: isEmpty ? 400 : 500,
        wordBreak: 'break-word',
      }}>
        {value}
      </Typography>
    </Box>
  );
}

// ── Form 1 Inline View ────────────────────────────────────────────────────────

function Form1InlineView({
  patient: p,
  onEdit,
  canManagePayments,
  isAdmin,
  onRefresh,
}: {
  patient: any;
  onEdit?: () => void;
  canManagePayments?: boolean;
  isAdmin?: boolean;
  onRefresh?: () => void;
}) {
  const patient = toRecord(p);
  const details = toRecord(firstNonEmpty(patient.details));
  const memberships = getPatientMemberships(p);
  const philhealth = getMembershipByType(memberships, 'philhealth');
  const fourps = getMembershipByType(memberships, 'fourps');
  const dswd = getMembershipByType(memberships, 'dswd_nhts');
  const senior = getMembershipByType(memberships, 'senior_citizen');
  const pwd = getMembershipByType(memberships, 'pwd');
  const indigenous = getMembershipByType(memberships, 'indigenous_member');
  const other = getMembershipByType(memberships, 'other');
  const civilStatusRaw = firstNonEmpty((details as any).civil_status, (patient as any).civil_status);
  const spouseRaw = firstNonEmpty((details as any).spouse_name, (patient as any).spouse_name);

  return (
    <Box sx={{ bgcolor: 'var(--card-bg-solid, #ffffff)', borderRadius: 3, border: '1px solid var(--border-glow, #e5e7eb)', overflow: 'hidden' }}>
      {/* Card header */}
      <Box sx={{ px: 3, py: 2, bgcolor: 'var(--card-bg, #f9fafb)', borderBottom: '1px solid var(--border-glow, #e5e7eb)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Box>
          <Typography sx={{ fontSize: 13, fontWeight: 700, color: 'var(--text-h, #374151)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
            Patient Registration — Form 1
          </Typography>
          <Typography sx={{ fontSize: 12, color: 'var(--text-m, #9ca3af)', mt: 0.25 }}>
            Patient Enrolment & Demographic Record
          </Typography>
        </Box>
        {onEdit && (
          <Button
            size="small"
            variant="outlined"
            onClick={onEdit}
            startIcon={<Icon name='edit' size={13} color='#059669' />}
            sx={{
              borderColor: '#10b981',
              color: '#059669',
              fontWeight: 600,
              fontSize: 12,
              textTransform: 'none',
              borderRadius: 1.5,
              '&:hover': { bgcolor: '#f0fdf4', borderColor: '#047857' },
            }}
          >
            Update Demographics
          </Button>
        )}
      </Box>

      <Form1Section title="I. Patient Information (Impormasyon ng Pasyente)">
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', lg: 'repeat(4,1fr)' }, gap: 2.5, mb: 2.5 }}>
          <Form1Field label="Last Name (Apelyido)"    value={asDisplayValue(firstNonEmpty(patient.last_name))} />
          <Form1Field label="First Name (Pangalan)"   value={asDisplayValue(firstNonEmpty(patient.first_name))} />
          <Form1Field label="Middle Name (Gitnang)"   value={asDisplayValue(firstNonEmpty(patient.middle_name))} />
          <Form1Field label="Suffix"                  value={asDisplayValue(firstNonEmpty(patient.suffix))} />
        </Box>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', lg: 'repeat(4,1fr)' }, gap: 2.5, mb: 2.5 }}>
          <Form1Field label="Age (Edad)"              value={asDisplayValue(firstNonEmpty(patient.age))} />
          <Form1Field label="Sex (Kasarian)"          value={asOption(firstNonEmpty(patient.sex, patient.gender), { male: 'Male', female: 'Female' })} />
          <Form1Field label="Date of Birth"           value={asDate(firstNonEmpty(patient.date_of_birth))} />
          <Form1Field label="Blood Type"              value={asDisplayValue(firstNonEmpty((details as any).blood_type, patient.blood_type))} />
        </Box>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)' }, gap: 2.5 }}>
          <Form1Field label="Mother's Maiden Name"    value={asDisplayValue(firstNonEmpty((details as any).mother_maiden_name))} />
          <Form1Field label="Civil Status"            value={asOption(civilStatusRaw, CIVIL_STATUS_LABELS)} />
          {(String(civilStatusRaw ?? '').toLowerCase() === 'married' || asDisplayValue(spouseRaw) !== 'N/A') && (
            <Form1Field label="Spouse's Name"         value={asDisplayValue(spouseRaw)} />
          )}
        </Box>
      </Form1Section>

      <Form1Section title="Residential Address — Misamis Oriental (Tirahan)">
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', lg: 'repeat(3,1fr)' }, gap: 2.5 }}>
          <Form1Field label="City / Municipality"     value={asDisplayValue(firstNonEmpty((details as any).address_municipality))} />
          <Form1Field label="Barangay"                value={asDisplayValue(firstNonEmpty((details as any).address_barangay))} />
          <Form1Field label="Purok / Zone / Street"   value={asDisplayValue(firstNonEmpty((details as any).address_purok))} />
          <Form1Field label="Residential Address (Tirahan)" value={asDisplayValue(firstNonEmpty(patient.address))} />
        </Box>
      </Form1Section>

      <Form1Section title="Contact Information">
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)' }, gap: 2.5 }}>
          <Form1Field label="Contact Number (Mobile)" value={asDisplayValue(firstNonEmpty(patient.contact_number))} />
          <Form1Field label="Email Address"           value={asDisplayValue(firstNonEmpty(patient.email))} />
          <Form1Field label="Emergency Contact Name"  value={asDisplayValue(firstNonEmpty(patient.emergency_contact_name))} />
          <Form1Field label="Emergency Contact Phone" value={asDisplayValue(firstNonEmpty(patient.emergency_contact_number, patient.emergency_contact_phone))} />
        </Box>
      </Form1Section>

      <Form1Section title="Socioeconomic Information">
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', lg: 'repeat(3,1fr)' }, gap: 2.5 }}>
          <Form1Field label="Educational Attainment"  value={asOption(firstNonEmpty((details as any).educational_attainment), EDUCATIONAL_ATTAINMENT_LABELS)} />
          <Form1Field label="Employment Status"       value={asOption(firstNonEmpty((details as any).employment_status), EMPLOYMENT_STATUS_LABELS)} />
          <Form1Field label="Family Member Position"  value={asOption(firstNonEmpty((details as any).family_member), FAMILY_MEMBER_LABELS)} />
        </Box>
      </Form1Section>

      <Form1Section title="II. Government Program Information">
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)' }, gap: 2.5 }}>
          <Form1Field label="Any Membership?"         value={asYesNo(memberships.length > 0 ? 'yes' : firstNonEmpty((details as any).has_membership))} />
          <Form1Field label="PhilHealth Member?"      value={asYesNo(philhealth ? 'yes' : firstNonEmpty((details as any).philhealth_member))} />
          <Form1Field label="Status Type"             value={asOption(firstNonEmpty(philhealth?.status_value, (details as any).philhealth_status), PHILHEALTH_STATUS_LABELS)} />
          <Form1Field label="PhilHealth No."          value={asDisplayValue(firstNonEmpty(philhealth?.membership_id_no, (details as any).philhealth_no))} />
          <Form1Field label="Category"                value={asOption(firstNonEmpty(philhealth?.category, (details as any).philhealth_category), PHILHEALTH_CATEGORY_LABELS)} />
          <Form1Field label="4Ps Member?"             value={asYesNo(fourps ? 'yes' : firstNonEmpty((details as any).fourps_member))} />
          <Form1Field label="4Ps Category"            value={asDisplayValue(firstNonEmpty(fourps?.category, (details as any).fourps_category))} />
          <Form1Field label="4Ps Relationship"        value={asDisplayValue(firstNonEmpty(fourps?.relationship_value, (details as any).fourps_relationship))} />
          <Form1Field label="Registered 4Ps Beneficiary" value={asDisplayValue(firstNonEmpty(fourps?.registered_beneficiary, (details as any).registered_fourps_beneficiary))} />
          <Form1Field label="DSWD NHTS?"              value={asYesNo(dswd ? 'yes' : firstNonEmpty((details as any).dswd_nhts))} />
          <Form1Field label="Senior Citizen ID"       value={asDisplayValue(firstNonEmpty(senior?.membership_id_no))} />
          <Form1Field label="PWD ID"                  value={asDisplayValue(firstNonEmpty(pwd?.membership_id_no))} />
          <Form1Field label="Indigenous Tribe"        value={asDisplayValue(firstNonEmpty(indigenous?.extra_value))} />
          <Form1Field label="Other Membership"        value={asDisplayValue(firstNonEmpty(other?.membership_label))} />
          <Form1Field label="Other Membership ID"     value={asDisplayValue(firstNonEmpty(other?.membership_id_no))} />
        </Box>
      </Form1Section>

      <OnlineReferralPhoto patient={p} />
      {/* III. Consultation Details & Vitals */}
      {(() => {
        const latestConsultation =
          p?.latest_consultation_record ||
          p?.latestConsultationRecord ||
          (Array.isArray(p?.treatment_records) ? p.treatment_records : Array.isArray(p?.treatmentRecords) ? p.treatmentRecords : []).find(
            (r: any) => r && r.dose_number === null && r.consultation_date
          ) ||
          (Array.isArray(p?.treatment_records) ? p.treatment_records[0] : Array.isArray(p?.treatmentRecords) ? p.treatmentRecords[0] : null);

        if (!latestConsultation) return null;

        const formatTimeVal = (t?: string | null) => {
          if (!t) return 'N/A';
          if (/(AM|PM)/i.test(t)) return t;
          try {
            const parts = t.split(':');
            const h = parseInt(parts[0], 10);
            const m = parseInt(parts[1], 10);
            if (isNaN(h) || isNaN(m)) return t;
            const ampm = h >= 12 ? 'PM' : 'AM';
            const hour12 = h % 12 || 12;
            return `${hour12}:${String(m).padStart(2, '0')} ${ampm}`;
          } catch {
            return t;
          }
        };

        return (
          <Form1Section title="III. Consultation Details & Vitals">
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)' }, gap: 2.5, mb: 2.5 }}>
              <Form1Field
                label="Date of Consultation"
                value={latestConsultation.consultation_date
                  ? new Date(latestConsultation.consultation_date + 'T00:00:00').toLocaleDateString('en-PH', {
                      year: 'numeric', month: 'long', day: 'numeric',
                    })
                  : 'N/A'}
              />
              <Form1Field
                label="Consultation Time (AM/PM)"
                value={formatTimeVal(latestConsultation.consultation_time)}
              />
            </Box>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', lg: 'repeat(4,1fr)' }, gap: 2.5, mb: 2.5 }}>
              <Form1Field label="Blood Pressure (mmHg)" value={asDisplayValue(latestConsultation.blood_pressure)} />
              <Form1Field label="Temperature (°C)" value={latestConsultation.temperature ? `${latestConsultation.temperature} °C` : 'N/A'} />
              <Form1Field label="Height (cm)" value={latestConsultation.height ? `${latestConsultation.height} cm` : 'N/A'} />
              <Form1Field label="Weight (kg)" value={latestConsultation.weight ? `${latestConsultation.weight} kg` : 'N/A'} />
            </Box>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)' }, gap: 2.5 }}>
              <Form1Field label="Name of Attending Provider" value={asDisplayValue(latestConsultation.attending_provider)} />
              <Form1Field label="Referred By" value={asDisplayValue(latestConsultation.referred_by)} />
            </Box>
          </Form1Section>
        );
      })()}

      {/* IV. Registration Fees & Payment History */}
      <Box sx={{ mt: 3, px: 3, pb: 3 }}>
        <EncounterFeesView
          patientId={Number(patient.patient_id || patient.id || 0)}
          encounters={p.registration_encounters || p.registrationEncounters || []}
          canManagePayments={canManagePayments}
          isAdmin={isAdmin}
          onRefresh={onRefresh}
        />
      </Box>
    </Box>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function PatientDetailsModal({
  open,
  patient,
  onClose,
  onEdit,
  onPatientUpdated,
  readOnly = false,
  initialNewExposureOpen = false,
}: PatientDetailsModalProps) {
  const { user } = useAuth();
  const userData = localStorage.getItem('userData');
  const userRole = user?.role || (userData ? (JSON.parse(userData)?.role ?? '') : '');
  const canRegisterExposure = ['registration', 'admin', 'developer'].includes(userRole?.toLowerCase());

  const getInitialNewExposure = () => ({
    bite_date: new Date().toISOString().slice(0, 10),
    bite_place: '',
    mode_of_transaction: 'walk-in',
    reg_date_of_consultation: new Date().toISOString().slice(0, 10),
    reg_consultation_time: new Date().toTimeString().slice(0, 5),
    reg_blood_pressure: '',
    reg_temperature: '',
    reg_height: '',
    reg_weight: '',
    reg_attending_provider: '',
    reg_referred_by: '',
    nature_of_visit: 'new_consultation' as 'new_consultation' | 'new_admission' | 'follow_up' | '',
    registration_fee: undefined as RegistrationFeePayload | undefined,
  });

  const [printing, setPrinting] = useState(false);
  const [activeTab, setActiveTab] = useState('history');
  const [selectedForm2Meta, setSelectedForm2Meta] = useState<HistoricalOpenMeta | null>(null);
  const [fullPatient, setFullPatient] = useState<any>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [episodes, setEpisodes] = useState<any[]>([]);
  const [historySummary, setHistorySummary] = useState<any>(null);
  const [selectedEpisodeId, setSelectedEpisodeId] = useState<number | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showTreatmentCardModal, setShowTreatmentCardModal] = useState(false);
  const [selectedTreatmentIdForCard, setSelectedTreatmentIdForCard] = useState<number | null>(null);
  const [showReferralSlipModal, setShowReferralSlipModal] = useState(false);
  const [printMenuAnchor, setPrintMenuAnchor] = useState<null | HTMLElement>(null);

  const reloadPatientDetails = () => {
    const patientId = (patient as any).patient_id || (patient as any).id;
    if (!patientId) return;
    api.get(`/patients/${patientId}`).then((pRes) => {
      if (pRes?.data) {
        setFullPatient(pRes.data);
      }
    }).catch(() => null);
  };

  const [newExposureOpen, setNewExposureOpen] = useState(false);
  const [newExposure, setNewExposure] = useState<RegistrationVitalsFields & { bite_date: string; bite_place?: string; registration_fee?: RegistrationFeePayload }>(getInitialNewExposure);
  const reExpLoc = useAddressLocation();
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [savingExposure, setSavingExposure] = useState(false);
  const [successData, setSuccessData] = useState<{
    queueNumber: number | string;
    patientName: string;
    station: string;
  } | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const reExposureFormRef = useRef<HTMLDivElement | null>(null);
  const submitBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!newExposureOpen) {
      reExpLoc.setMunicipality('');
      reExpLoc.setBarangay('');
      reExpLoc.setPurok('');
      reExpLoc.setManualMun('');
      reExpLoc.setManualBrgy('');
      reExpLoc.setUseManual(false);
      return;
    }
    const expMun = (reExpLoc.useManual ? reExpLoc.manualMun : reExpLoc.munName).trim();
    const expBrgy = (reExpLoc.useManual ? reExpLoc.manualBrgy : reExpLoc.brgyName).trim();
    const expPurok = reExpLoc.purok.trim();
    if (expMun && expBrgy) {
      const composed = [expPurok, expBrgy, expMun].filter(Boolean).join(', ');
      setNewExposure((prev) => (prev.bite_place === composed ? prev : { ...prev, bite_place: composed }));
      setFormErrors((prev) => {
        if (!prev.bite_place) return prev;
        const next = { ...prev };
        delete next.bite_place;
        return next;
      });
    } else {
      setNewExposure((prev) => (!prev.bite_place ? prev : { ...prev, bite_place: '' }));
    }
  }, [newExposureOpen, reExpLoc.munName, reExpLoc.brgyName, reExpLoc.manualMun, reExpLoc.manualBrgy, reExpLoc.useManual, reExpLoc.purok]);

  const handleVitalsChange = (key: any) => (
    ev: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) => {
    const val = ev.target.value;
    setNewExposure((prev) => {
      const next = { ...prev, [key]: val };
      if (key === 'mode_of_transaction' && String(val).toLowerCase() !== 'referral') {
        next.reg_attending_provider = '';
        next.reg_referred_by = '';
      }
      return next;
    });
    if (submitError) setSubmitError(null);
    setFormErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      if (key === 'mode_of_transaction' && String(val).toLowerCase() !== 'referral') {
        delete next.reg_attending_provider;
        delete next.reg_referred_by;
      }
      return next;
    });
  };

  const handleVitalsDirectChange = (key: any, value: string) => {
    setNewExposure((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'mode_of_transaction' && String(value).toLowerCase() !== 'referral') {
        next.reg_attending_provider = '';
        next.reg_referred_by = '';
      }
      return next;
    });
    if (submitError) setSubmitError(null);
    setFormErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      if (key === 'reg_blood_pressure') {
        delete next.bp_systolic;
        delete next.bp_diastolic;
      }
      if (key === 'mode_of_transaction' && String(value).toLowerCase() !== 'referral') {
        delete next.reg_attending_provider;
        delete next.reg_referred_by;
      }
      return next;
    });
  };

  const handleReExposureKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (
      event.key !== 'Enter' ||
      event.defaultPrevented ||
      event.nativeEvent.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    ) {
      return;
    }

    const target = event.target as HTMLElement;
    // Allow newlines inside textareas
    if (target.tagName.toLowerCase() === 'textarea') {
      return;
    }

    // Only process input and select controls
    if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement)) {
      return;
    }

    // Ignore buttons, submit triggers, disabled or readonly elements
    if (
      ('readOnly' in target && target.readOnly) ||
      target.disabled ||
      ['button', 'submit', 'reset', 'hidden'].includes((target as HTMLInputElement).type)
    ) {
      return;
    }

    event.preventDefault();

    const container = reExposureFormRef.current;
    if (!container) return;

    const focusable = Array.from(
      container.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
        'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([disabled]):not([readonly]), select:not([disabled]):not([readonly]), textarea:not([disabled]):not([readonly])'
      )
    ).filter((el) => el.tabIndex >= 0 && el.getClientRects().length > 0);

    const currentIndex = focusable.indexOf(target);
    if (currentIndex === -1) return;

    if (currentIndex < focusable.length - 1) {
      focusable[currentIndex + 1].focus();
      if (focusable[currentIndex + 1] instanceof HTMLInputElement) {
        (focusable[currentIndex + 1] as HTMLInputElement).select?.();
      }
    } else {
      // Final field reached: focus the primary action button without auto-submitting
      submitBtnRef.current?.focus();
    }
  };

  const handleValidateAndConfirm = () => {
    const errors: Record<string, string> = {};
    const today = new Date().toISOString().split('T')[0];

    // Re-exposure bite date
    if (!newExposure.bite_date || !newExposure.bite_date.trim()) {
      errors.bite_date = 'Date of re-exposure is required.';
    } else if (!isValidFourDigitYearDate(newExposure.bite_date)) {
      errors.bite_date = 'Please enter a valid 4-digit year.';
    } else if (newExposure.bite_date > today) {
      errors.bite_date = 'Date of re-exposure cannot be in the future.';
    }

    // Place of Exposure (required for Bite Map & Bite Cases)
    const reExpMun = (reExpLoc.useManual ? reExpLoc.manualMun : reExpLoc.munName).trim();
    const reExpBrgy = (reExpLoc.useManual ? reExpLoc.manualBrgy : reExpLoc.brgyName).trim();
    if (!reExpMun && !reExpBrgy) {
      errors.bite_place = reExpLoc.useManual
        ? 'Place of exposure is required. Please enter Municipality and Barangay.'
        : 'Place of exposure is required. Please select Municipality and Barangay.';
    } else if ((reExpMun && !reExpBrgy) || (!reExpMun && reExpBrgy)) {
      errors.bite_place = reExpLoc.useManual
        ? 'Please enter both Municipality and Barangay for Place of Exposure.'
        : 'Please select both Municipality and Barangay for Place of Exposure.';
    }

    // Section II: Referral health facility
    if (newExposure.mode_of_transaction === 'referral') {
      if (!newExposure.reg_referred_by || !newExposure.reg_referred_by.trim()) {
        errors.reg_referred_by = 'Referring health center or facility name is required.';
      }
    }

    // Section III: Date of Consultation
    if (!newExposure.reg_date_of_consultation || !newExposure.reg_date_of_consultation.trim()) {
      errors.reg_date_of_consultation = 'Date of consultation is required.';
    } else if (!isValidFourDigitYearDate(newExposure.reg_date_of_consultation)) {
      errors.reg_date_of_consultation = 'Please enter a valid 4-digit year.';
    } else if (newExposure.reg_date_of_consultation > today) {
      errors.reg_date_of_consultation = 'Date of consultation cannot be in the future.';
    }

    // Consultation Time
    if (!newExposure.reg_consultation_time || !newExposure.reg_consultation_time.trim()) {
      errors.reg_consultation_time = 'Consultation time is required.';
    }

    // Blood Pressure (Systolic and Diastolic)
    const bp = newExposure.reg_blood_pressure ? newExposure.reg_blood_pressure.trim() : '';
    const [sys, dia] = bp ? bp.split('/') : ['', ''];
    const hasSys = Boolean(sys && sys.trim());
    const hasDia = Boolean(dia && dia.trim());
    if (!hasSys || !hasDia) {
      errors.reg_blood_pressure = 'Blood pressure (both systolic and diastolic) is required.';
    } else {
      const s = Number(sys);
      const d = Number(dia);
      if (isNaN(s) || isNaN(d) || s < 40 || s > 300 || d < 20 || d > 200) {
        errors.reg_blood_pressure = 'Please enter a valid blood pressure (e.g. 120/80).';
      }
    }

    // Temperature (°C)
    const tempError = validateTemperatureValue(newExposure.reg_temperature, { required: true });
    if (tempError) {
      errors.reg_temperature = tempError;
    }

    // Height (cm)
    const heightStr = newExposure.reg_height ? newExposure.reg_height.trim() : '';
    if (!heightStr) {
      errors.reg_height = 'Height is required.';
    } else {
      const h = Number(heightStr);
      if (isNaN(h) || h < 20 || h > 300) {
        errors.reg_height = 'Please enter a valid height in cm (e.g. 170).';
      }
    }

    // Weight (kg)
    const weightStr = newExposure.reg_weight ? newExposure.reg_weight.trim() : '';
    if (!weightStr) {
      errors.reg_weight = 'Weight is required.';
    } else {
      const w = Number(weightStr);
      if (isNaN(w) || w < 1 || w > 500) {
        errors.reg_weight = 'Please enter a valid weight in kg (e.g. 70).';
      }
    }

    // Name of Attending Provider
    if ((newExposure.mode_of_transaction || '').toLowerCase() === 'referral') {
      if (!newExposure.reg_attending_provider || !newExposure.reg_attending_provider.trim()) {
        errors.reg_attending_provider = 'Name of attending provider is required.';
      }
    }

    // Section IV: Nature of Visit
    if (!newExposure.nature_of_visit) {
      errors.nature_of_visit = 'Please select Nature of Visit';
    }

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      setSubmitError('Please complete all required consultation details and vitals before proceeding.');

      const errorKeysPriority = [
        'bite_date',
        'bite_place',
        'reg_referred_by',
        'nature_of_visit',
        'reg_date_of_consultation',
        'reg_consultation_time',
        'reg_blood_pressure',
        'reg_temperature',
        'reg_height',
        'reg_weight',
        'reg_attending_provider',
      ];
      const firstKey = errorKeysPriority.find((k) => errors[k]);
      if (firstKey) {
        if (firstKey === 'bite_place') {
          const sectionEl = reExposureFormRef.current?.querySelector<HTMLElement>('#field-place_of_exposure');
          const focusEl = sectionEl?.querySelector<HTMLElement>(
            'input[aria-invalid="true"], button[role="combobox"][aria-invalid="true"], input:not([disabled]), button[role="combobox"]:not([disabled])'
          );
          (focusEl || sectionEl)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          focusEl?.focus({ preventScroll: true });
        } else if (firstKey === 'reg_blood_pressure') {
          const el = reExposureFormRef.current?.querySelector<HTMLInputElement>('input[name="bp_systolic"]');
          el?.focus();
        } else {
          const el = reExposureFormRef.current?.querySelector<HTMLInputElement | HTMLSelectElement>(
            `[name="${firstKey}"]`
          );
          el?.focus();
        }
      }
      return;
    }

    setFormErrors({});
    setSubmitError(null);
    setShowConfirmModal(true);
  };

  const executeRegisterNewExposure = async () => {
    const patientId = p.patient_id || p.id;
    setSavingExposure(true);
    setSubmitError(null);
    try {
      const res = await api.post('/cases/new-exposure', {
        patient_id: patientId,
        bite_date: newExposure.bite_date,
        bite_place: newExposure.bite_place?.trim() || undefined,
        animal_type: newExposure.animal_type || undefined,
        animal_type_others: newExposure.animal_type_others || undefined,
        animal_status: newExposure.animal_status || undefined,
        animal_available: newExposure.animal_available || undefined,
        animal_condition: newExposure.animal_condition || undefined,

        consultation_date: newExposure.reg_date_of_consultation,
        consultation_time: newExposure.reg_consultation_time,
        blood_pressure: newExposure.reg_blood_pressure,
        temperature: newExposure.reg_temperature,
        height: newExposure.reg_height,
        weight: newExposure.reg_weight,
        attending_provider: newExposure.mode_of_transaction === 'referral' ? newExposure.reg_attending_provider : undefined,
        referred_by: newExposure.mode_of_transaction === 'referral' ? newExposure.reg_referred_by : undefined,
        reg_date_of_consultation: newExposure.reg_date_of_consultation,
        reg_consultation_time: newExposure.reg_consultation_time,
        reg_blood_pressure: newExposure.reg_blood_pressure,
        reg_temperature: newExposure.reg_temperature,
        reg_height: newExposure.reg_height,
        reg_weight: newExposure.reg_weight,
        reg_attending_provider: newExposure.mode_of_transaction === 'referral' ? newExposure.reg_attending_provider : undefined,
        reg_referred_by: newExposure.mode_of_transaction === 'referral' ? newExposure.reg_referred_by : undefined,
        nature_of_visit: newExposure.nature_of_visit || undefined,
        reg_nature_of_visit: newExposure.nature_of_visit || undefined,
        registration_fee: newExposure.registration_fee || undefined,
      });

      setShowConfirmModal(false);
      setNewExposureOpen(false);

      const queueNumber = res.data?.queue?.queue_number || 1;
      const patientName = res.data?.queue?.patient?.name || `${p.first_name} ${p.last_name}`;
      setSuccessData({
        queueNumber,
        patientName,
        station: 'Doctor Assessment (Station 1)',
      });

      if (onPatientUpdated) onPatientUpdated(p);
    } catch (err: any) {
      setShowConfirmModal(false);
      setSubmitError(
        err.response?.data?.message || err.message || 'Failed to register re-exposure. Please check the entered data.'
      );
    } finally {
      setSavingExposure(false);
    }
  };

  const handleDoneSuccess = () => {
    setSuccessData(null);
    setNewExposure(getInitialNewExposure());
    setFormErrors({});
    setSubmitError(null);
    if (onPatientUpdated) onPatientUpdated(p);
    onClose();
  };

  const handleCloseReExposure = () => {
    if (savingExposure) return;
    setNewExposureOpen(false);
    setFormErrors({});
    setSubmitError(null);
  };

  useEffect(() => {
    if (!open || !patient) {
      setFullPatient(null);
      setEpisodes([]);
      setHistorySummary(null);
      setSelectedEpisodeId(null);
      setSelectedForm2Meta(null);
      setActiveTab('history');
      setNewExposureOpen(false);
      setShowConfirmModal(false);
      setSuccessData(null);
      setFormErrors({});
      setSubmitError(null);
      setNewExposure(getInitialNewExposure());
      return;
    }

    if (initialNewExposureOpen) {
      setNewExposureOpen(true);
    }

    const patientId = (patient as any).patient_id || (patient as any).id;
    setLoadingDetails(true);
    Promise.all([
      api.get(`/patients/${patientId}`).catch(() => null),
      api.get(`/cases/patient/${patientId}/episodes`).catch(() => null),
    ]).then(([pRes, epRes]) => {
      if (pRes?.data) {
        const fetched = pRes.data;
        setFullPatient(fetched);
        setNewExposure((prev) => ({
          ...prev,
          reg_height: prev.reg_height || fetched.details?.height || fetched.latest_treatment_record?.height || '',
          reg_weight: prev.reg_weight || fetched.details?.weight || fetched.latest_treatment_record?.weight || '',
        }));
      } else {
        setFullPatient(patient);
      }

      if (epRes?.data) {
        setEpisodes(epRes.data.episodes || []);
        setHistorySummary(epRes.data.summary || null);
        if (epRes.data.episodes?.length > 0) {
          setSelectedEpisodeId(epRes.data.episodes[0].bite_id);
        }
      }
    }).finally(() => setLoadingDetails(false));
  }, [open, patient, initialNewExposureOpen]);

  if (!patient) return null;

  const p = (fullPatient || patient) as any;
  const currentEp = episodes.find((e) => e.bite_id === selectedEpisodeId) || episodes[0] || null;

  const handleRegisterNewExposure = async () => {
    const patientId = p.patient_id || p.id;
    // Validate: exposure date cannot be in the future
    if (newExposure.bite_date && newExposure.bite_date > new Date().toISOString().split('T')[0]) {
      alert('Exposure date cannot be a future date.');
      return;
    }
    setCheckingIn(true);
    try {
      const res = await api.post('/cases/new-exposure', {
        patient_id: patientId,
        bite_date: newExposure.bite_date,
        bite_place: newExposure.bite_place?.trim() || undefined,
        animal_type: newExposure.animal_type || undefined,
        animal_type_others: newExposure.animal_type_others || undefined,
        animal_status: newExposure.animal_status || undefined,
        animal_available: newExposure.animal_available || undefined,
        animal_condition: newExposure.animal_condition || undefined,

        mode_of_transaction: newExposure.mode_of_transaction || 'walk-in',
        reg_mode_of_transaction: newExposure.mode_of_transaction || 'walk-in',
        consultation_date: newExposure.reg_date_of_consultation,
        consultation_time: newExposure.reg_consultation_time,
        blood_pressure: newExposure.reg_blood_pressure,
        temperature: newExposure.reg_temperature,
        height: newExposure.reg_height,
        weight: newExposure.reg_weight,
        attending_provider: newExposure.mode_of_transaction === 'referral' ? newExposure.reg_attending_provider : undefined,
        referred_by: newExposure.mode_of_transaction === 'referral' ? newExposure.reg_referred_by : undefined,
        reg_date_of_consultation: newExposure.reg_date_of_consultation,
        reg_consultation_time: newExposure.reg_consultation_time,
        reg_blood_pressure: newExposure.reg_blood_pressure,
        reg_temperature: newExposure.reg_temperature,
        reg_height: newExposure.reg_height,
        reg_weight: newExposure.reg_weight,
        reg_attending_provider: newExposure.mode_of_transaction === 'referral' ? newExposure.reg_attending_provider : undefined,
        reg_referred_by: newExposure.mode_of_transaction === 'referral' ? newExposure.reg_referred_by : undefined,
        nature_of_visit: newExposure.nature_of_visit || undefined,
        reg_nature_of_visit: newExposure.nature_of_visit || undefined,
        registration_fee: newExposure.registration_fee || undefined,
      });
      setNewExposureOpen(false);
      setSuccessData({
        queueNumber: res.data?.queue?.queue_number || '1',
        patientName: `${patient.first_name} ${patient.last_name}`,
        station: 'Triage / Doctor Assessment',
      });
      if (onPatientUpdated) onPatientUpdated(p);
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to check in to triage');
    } finally {
      setCheckingIn(false);
    }
  };

  const fakeEntry = {
    patient: p,
    patient_id: p.patient_id || p.id,
    bite_id: currentEp?.bite_id || null,
    incident: currentEp,
    episode_type: currentEp?.episode_type || 'primary',
    status: 'completed',
  };

  const handleDirectPrint = async (formType: 'form1' | 'form2' | 'form3' = 'form1') => {
    if (!patient || printing) return;
    setPrinting(true);
    try {
      const token = localStorage.getItem('authToken') || '';
      const patientId = (patient as any).patient_id || (patient as any).id;
      const API_BASE = import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api';
      const biteQuery = currentEp?.bite_id ? `?bite_id=${currentEp.bite_id}` : '';
      const endpoint =
        formType === 'form1'
          ? `enrolment`
          : formType === 'form2'
            ? `form2${biteQuery}`
            : `form3${biteQuery}`;
      const printUrl = `${API_BASE}/print/patient/${patientId}/${endpoint}`;

      const response = await fetch(printUrl, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Accept': 'text/html',
        },
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.message || `Failed to fetch print template (HTTP ${response.status})`);
      }
      const html = resolvePrintLogoUrls(await response.text());

      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);

      iframe.srcdoc = html;
      iframe.onload = () => {
        setTimeout(async () => {
          try {
            if (iframe.contentDocument) await waitForPrintImages(iframe.contentDocument);
            iframe.contentWindow?.focus();
            iframe.contentWindow?.print();
          } catch (e) {
            console.error('Print trigger failed:', e);
          } finally {
            setTimeout(() => {
              if (document.body.contains(iframe)) document.body.removeChild(iframe);
            }, 2000);
            setPrinting(false);
          }
        }, 500);
      };
    } catch (err) {
      console.error('Print failed:', err);
      setPrinting(false);
    }
  };

  const handlePrintAllForms = async () => {
    if (!patient || printing) return;
    const pid = Number((patient as any).patient_id || (patient as any).id);
    if (!pid) return;
    setPrinting(true);
    try {
      await printPatientPacket({
        patientIds: [pid],
        forms: ['form1', 'form2', 'form3'],
        biteId: currentEp?.bite_id ?? null,
      });
    } catch (err: any) {
      console.error('Print packet failed:', err);
      alert(err?.message || 'Failed to print complete patient chart.');
    } finally {
      setPrinting(false);
    }
  };

  const renderTabContent = () => {
    if (loadingDetails) {
      return (
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', py: 8, gap: 2 }}>
          <CircularProgress size={22} sx={{ color: '#10b981' }} />
          <Typography sx={{ color: '#6b7280', fontSize: 13 }}>Loading patient records…</Typography>
        </Box>
      );
    }

    switch (activeTab) {
      case 'history':
        return (
          <Box sx={{ p: 3 }}>
            <EpisodeHistoryFolderTree
              patientId={p.patient_id || p.id}
              patient={p}
              currentBiteId={selectedEpisodeId || episodes[0]?.bite_id}
              initialEpisodes={episodes}
              title="Patient Treatment History"
              subtitle=""
              onPrintCard={(episode) => {
                setSelectedEpisodeId(episode.bite_id);
                setSelectedTreatmentIdForCard(null);
                setShowTreatmentCardModal(true);
              }}
              onOpenEpisode={(episode, form, meta) => {
                setSelectedEpisodeId(episode.bite_id);
                setSelectedForm2Meta(form === 'form2' ? (meta ?? null) : null);
                setActiveTab(form);
              }}
            />
          </Box>
        );
      case 'form1':
        return (
          <Box sx={{ p: 3 }}>
            <ReadOnlyBanner />
            <Form1InlineView
              patient={p}
              onEdit={readOnly ? undefined : () => setShowEditModal(true)}
              canManagePayments={['registration', 'admin', 'developer'].includes(userRole?.toLowerCase())}
              isAdmin={['admin', 'developer'].includes(userRole?.toLowerCase())}
              onRefresh={reloadPatientDetails}
            />
          </Box>
        );
      case 'form2':
        return (
          <Box sx={{ p: 3 }}>
            {selectedForm2Meta?.consultationLabel ? (
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, mb: 2, px: 2, py: 1.25, border: '1px solid #fde68a', borderRadius: 2, bgcolor: '#fffbeb', flexWrap: 'wrap' }}>
                <Box>
                  <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: '#92400e' }}>
                    Viewing Episode #{currentEp?.episode_number || '—'} · {selectedForm2Meta.consultationLabel}
                    {selectedForm2Meta.consultationDate ? ` (${selectedForm2Meta.consultationDate})` : ''}
                  </Typography>
                  <Typography sx={{ mt: 0.2, fontSize: 11.5, color: '#a16207' }}>
                    Read-only historical consultation record.
                  </Typography>
                </Box>
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() => setActiveTab('history')}
                  sx={{ textTransform: 'none', fontWeight: 700, whiteSpace: 'nowrap' }}
                >
                  Back to Patient History
                </Button>
              </Box>
            ) : (
              <ReadOnlyBanner />
            )}
            <GeneralTreatmentForm
              open={true}
              entry={fakeEntry as any}
              onClose={() => {}}
              onSave={() => {}}
              readOnly={true}
              inline={true}
              historicalTreatmentId={selectedForm2Meta?.treatmentId ?? null}
            />
          </Box>
        );
      case 'form3': {
        const isCurrentEpTransferred = Boolean(
          currentEp && (currentEp.status === 'transferred_out' || currentEp.transferred_to_facility)
        );
        const currentEpRecords: any[] = currentEp?.treatment_records || currentEp?.treatmentRecords || [];
        const hasCurrentEpDoses = currentEpRecords.some(
          (r: any) => !r.voided_at && r.dose_number !== null && r.dose_number !== undefined && (r.status === 'completed' || Boolean(r.treatment_date))
        );
        if (isCurrentEpTransferred && !hasCurrentEpDoses) {
          return (
            <Box sx={{ p: 3 }}>
              <Box
                sx={{
                  p: 2.5,
                  borderRadius: 2,
                  border: '1px solid #bfdbfe',
                  bgcolor: '#eff6ff',
                  color: '#1e40af',
                }}
              >
                <Typography sx={{ fontWeight: 700, fontSize: 14, mb: 0.5 }}>
                  Episode #{currentEp?.episode_number || 1} Closed — Transferred / Referred
                </Typography>
                <Typography sx={{ fontSize: 13, color: '#1d4ed8' }}>
                  Patient was transferred to{' '}
                  <strong>{currentEp?.transferred_to_facility || 'an external facility'}</strong>. Form 3 vaccination
                  administration was skipped for this episode. Any new bite consultation will start a separate Episode{' '}
                  #{(Number(currentEp?.episode_number || 1)) + 1}.
                </Typography>
              </Box>
            </Box>
          );
        }
        return (
          <Box sx={{ p: 3 }}>
            <ReadOnlyBanner />
            <VaccinationRecordForm
              open={true}
              entry={fakeEntry as any}
              onClose={() => {}}
              onSave={() => {}}
              readOnly={true}
              inline={true}
            />
          </Box>
        );
      }
      default:
        return null;
    }
  };

  return (
    <>
      <Dialog
        open={open}
      onClose={onClose}
      maxWidth="md"
      fullWidth
      slotProps={{ paper: { sx: { borderRadius: 3, overflow: 'hidden', bgcolor: 'var(--card-bg-solid, #ffffff)', border: '1px solid var(--border-glow, transparent)' } } }}
    >
      <DialogTitle sx={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        pb: 1.5, borderBottom: '1px solid var(--border-glow, #f3f4f6)', bgcolor: 'var(--card-bg-solid, #ffffff)', px: 3, pt: 2.5,
      }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box sx={{
            width: 40, height: 40, borderRadius: '50%', bgcolor: 'rgba(16, 185, 129, 0.15)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
          }}>
            <Typography sx={{ fontWeight: 700, fontSize: 14, color: '#10b981' }}>
              {[p.first_name, p.last_name].filter(Boolean).map((n: string) => n[0]).join('').toUpperCase().slice(0, 2)}
            </Typography>
          </Box>
          <Box>
            <Typography sx={{ fontWeight: 700, color: 'var(--text-h, #111827)', fontSize: 16, fontFamily: 'inherit' }}>
              {p.last_name}, {p.first_name} {p.middle_name ? p.middle_name[0] + '.' : ''}
            </Typography>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.25 }}>
              <Typography sx={{ fontSize: 12, color: 'var(--text-m, #6b7280)', fontFamily: 'inherit' }}>
                {p.age}y · {p.gender ? p.gender.charAt(0).toUpperCase() + p.gender.slice(1) : ''}
              </Typography>
              <Chip
                label={`#${p.patient_number || p.patient_id}`}
                size="small"
                sx={{ bgcolor: 'var(--input-bg, #f3f4f6)', color: 'var(--text-b, #374151)', fontWeight: 700, fontFamily: 'monospace', height: 18, fontSize: 11, border: '1px solid var(--border-glow, transparent)' }}
              />
            </Box>
          </Box>
        </Box>
        <Icon name="patients" size={20} color="var(--text-m, #d1d5db)" />
      </DialogTitle>

      <TabBar
        active={activeTab}
        onSelect={(key) => {
          if (key !== 'form2') setSelectedForm2Meta(null);
          setActiveTab(key);
        }}
      />

      {episodes.length > 1 && activeTab !== 'history' && (
        <Box sx={{ px: 3, py: 1.25, bgcolor: 'var(--card-bg, #f8fafc)', borderBottom: '1px solid var(--border-glow, #e2e8f0)', display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
          <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-m, #475569)', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
            Episodes / Incidents:
          </Typography>
          {episodes.map((ep) => {
            const isSelected = (selectedEpisodeId || episodes[0]?.bite_id) === ep.bite_id;
            return (
              <Chip
                key={ep.bite_id}
                label={`Episode #${ep.episode_number} (${ep.episode_type === 'pending_assessment' ? 'Awaiting Doctor Assessment' : ep.episode_type === 're_exposure' ? 'Doctor-Ordered Re-Exposure Plan' : 'Primary PEP'} • ${ep.status})`}
                onClick={() => {
                  setSelectedEpisodeId(ep.bite_id);
                  setSelectedForm2Meta(null);
                }}
                color="default"
                variant={isSelected ? 'filled' : 'outlined'}
                size="small"
                sx={{
                  fontWeight: isSelected ? 700 : 500,
                  fontSize: 11.5,
                  cursor: 'pointer',
                  ...(isSelected
                    ? {
                        bgcolor: 'var(--input-bg, #e5e7eb)',
                        color: 'var(--text-h, #111827)',
                        border: '1px solid var(--border-glow, #d1d5db)',
                        '&:hover': { bgcolor: 'var(--border-glow, #d1d5db)' },
                      }
                    : {}),
                }}
              />
            );
          })}
        </Box>
      )}

      {historySummary?.has_history && episodes.length > 1 && (
        <Box sx={{ px: 3, py: 1, bgcolor: 'rgba(16, 185, 129, 0.1)', borderBottom: '1px solid var(--border-glow, #a7f3d0)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Typography sx={{ fontSize: 12, color: 'var(--text-h, #065f46)', fontWeight: 600 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Icon name="security" size={14} color="#065f46" /> <strong>Immunization History Verified</strong></span>: Patient has documented rabies vaccination ({historySummary.confidence_label}).
          </Typography>
          <Chip
            label={historySummary.can_receive_booster ? 'Booster Eligible (RIG Withheld)' : 'Primary PEP Required'}
            size="small"
            sx={{ bgcolor: 'rgba(16, 185, 129, 0.2)', color: '#10b981', fontWeight: 700, fontSize: 10.5, height: 20 }}
          />
        </Box>
      )}

      <DialogContent sx={{ p: 0, fontFamily: 'inherit', minHeight: 380, bgcolor: 'var(--bg-secondary, #f9fafb)' }}>
        {renderTabContent()}
      </DialogContent>

      <DialogActions sx={{ px: 3, py: 2, borderTop: '1px solid var(--border-glow, #e5e7eb)', bgcolor: 'var(--card-bg-solid, #ffffff)', justifyContent: 'space-between', gap: 1 }}>
        {(() => {
          const hasCompletedDay7 = Boolean(p.has_completed_primary);
          const hasPendingAppts = Boolean(
            p.appointments?.some((a: any) => a.status === 'scheduled') ||
            p.upcomingAppointment
          );
          const currentLatestInc = p.bite_incidents?.[0] || p.biteIncidents?.[0];
          const hasActiveInc = Boolean(
            currentLatestInc && ['active', 'in_progress', 'awaiting_assessment'].includes(currentLatestInc.status)
          );
          const canRegisterNewExposure = !readOnly && canRegisterExposure && !(p as any).ongoing_course && hasCompletedDay7 && !hasPendingAppts && !hasActiveInc;

          if (!canRegisterNewExposure) {
            return <div />;
          }

          return (
            <Button
              variant="contained"
              onClick={() => setNewExposureOpen(true)}
              disabled={checkingIn}
              sx={{
                bgcolor: '#0284c7',
                '&:hover': { bgcolor: '#0369a1' },
                color: '#fff',
                fontWeight: 700,
                fontSize: 12.5,
                textTransform: 'none',
                fontFamily: 'inherit',
              }}
            >
              + Register New Exposure
            </Button>
          );
        })()}

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          {(() => {
            const epRecords = (currentEp?.treatment_records || currentEp?.treatmentRecords || []) as any[];
            const isExtFac = (val: unknown) => {
              const s = String(val || '').trim();
              return Boolean(s && !s.toLowerCase().includes('tagoloan rural health unit'));
            };
            const referredRec = epRecords.find(
              (r: any) =>
                isExtFac(r?.referred_to) ||
                String(r?.outcome || '').toLowerCase().includes('transferred') ||
                String(r?.outcome || '').toLowerCase().includes('referred') ||
                String(r?.medication_treatment || '').toLowerCase().includes('transferred/referred')
            );
            const isEpisodeReferred = Boolean(
              currentEp?.status === 'transferred_out' ||
                isExtFac(currentEp?.transferred_to_facility) ||
                referredRec
            );
            const currentFormLabel =
              activeTab === 'form1'
                ? 'Print Form 1 (Enrolment)'
                : activeTab === 'form2'
                  ? 'Print Form 2 (Doctor)'
                  : activeTab === 'form3'
                    ? 'Print Form 3 (Nurse)'
                    : null;

            return (
              <>
                <Button
                  variant="outlined"
                  disabled={printing}
                  onClick={(e) => setPrintMenuAnchor(e.currentTarget)}
                  startIcon={printing ? <CircularProgress size={14} sx={{ color: '#059669' }} /> : <Icon name="print" size={15} color="#059669" />}
                  endIcon={<KeyboardArrowDownIcon sx={{ fontSize: 18 }} />}
                  sx={{
                    borderColor: '#059669',
                    color: '#059669',
                    fontWeight: 600,
                    fontSize: 13,
                    textTransform: 'none',
                    fontFamily: 'inherit',
                    px: 1.75,
                    '&:hover': { bgcolor: 'rgba(16, 185, 129, 0.08)', borderColor: '#047857' },
                  }}
                >
                  {printing ? 'Preparing Print…' : 'Print & Documents'}
                </Button>

                <Menu
                  anchorEl={printMenuAnchor}
                  open={Boolean(printMenuAnchor)}
                  onClose={() => setPrintMenuAnchor(null)}
                  anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
                  transformOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                  slotProps={{
                    paper: {
                      sx: {
                        minWidth: 250,
                        borderRadius: 2,
                        boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.15)',
                        border: '1px solid var(--border, #e2e8f0)',
                        mt: -0.75,
                      },
                    },
                  }}
                >
                  <ListSubheader
                    sx={{
                      fontSize: 10.5,
                      fontWeight: 800,
                      letterSpacing: '0.6px',
                      textTransform: 'uppercase',
                      lineHeight: '28px',
                      color: '#64748b',
                      bgcolor: 'transparent',
                    }}
                  >
                    Clinical Chart (Direct Print)
                  </ListSubheader>
                  {currentFormLabel && (activeTab === 'form1' || activeTab === 'form2' || activeTab === 'form3') && (
                    <MenuItem
                      onClick={() => {
                        setPrintMenuAnchor(null);
                        void handleDirectPrint(activeTab);
                      }}
                      sx={{ fontSize: 13, fontWeight: 600, gap: 1.25, py: 1 }}
                    >
                      <Icon name="print" size={15} color="#059669" />
                      {currentFormLabel}
                    </MenuItem>
                  )}
                  <MenuItem
                    onClick={() => {
                      setPrintMenuAnchor(null);
                      void handlePrintAllForms();
                    }}
                    sx={{ fontSize: 13, fontWeight: 600, gap: 1.25, py: 1 }}
                  >
                    <Icon name="print" size={15} color="#059669" />
                    Print Complete Chart (Forms 1–3)
                  </MenuItem>

                  <Divider sx={{ my: 0.75 }} />

                  <ListSubheader
                    sx={{
                      fontSize: 10.5,
                      fontWeight: 800,
                      letterSpacing: '0.6px',
                      textTransform: 'uppercase',
                      lineHeight: '28px',
                      color: '#64748b',
                      bgcolor: 'transparent',
                    }}
                  >
                    Official Handouts (Preview &amp; PDF)
                  </ListSubheader>
                  <MenuItem
                    onClick={() => {
                      setPrintMenuAnchor(null);
                      setSelectedTreatmentIdForCard(null);
                      setShowTreatmentCardModal(true);
                    }}
                    sx={{ fontSize: 13, fontWeight: 600, gap: 1.25, py: 1, color: '#0369a1' }}
                  >
                    <Icon name="reports" size={15} color="#0284c7" />
                    Official Treatment Card
                  </MenuItem>
                  {isEpisodeReferred && (
                    <MenuItem
                      onClick={() => {
                        setPrintMenuAnchor(null);
                        setShowReferralSlipModal(true);
                      }}
                      sx={{ fontSize: 13, fontWeight: 600, gap: 1.25, py: 1, color: '#1d4ed8' }}
                    >
                      <Icon name="print" size={15} color="#1d4ed8" />
                      DOH Referral &amp; Transfer Slip
                    </MenuItem>
                  )}
                </Menu>
              </>
            );
          })()}
          <Button
            onClick={onClose}
            sx={{ color: 'var(--text-m, #6b7280)', textTransform: 'none', fontWeight: 600, fontFamily: 'inherit' }}
          >
            Close
          </Button>
        </Box>
      </DialogActions>
    </Dialog>

    {/* ── Role-based Demographic Edit Modal ── */}
    <PatientEditModal
      open={showEditModal}
      patient={p}
      onClose={() => setShowEditModal(false)}
      onSave={(updatedPatient) => {
        setFullPatient((prev: any) => ({
          ...(prev || {}),
          ...(updatedPatient || {}),
          details: {
            ...((prev && prev.details) || {}),
            ...((updatedPatient && updatedPatient.details) || {}),
          },
        }));
        if (onPatientUpdated) onPatientUpdated(updatedPatient);
        if (onEdit) onEdit(updatedPatient);
      }}
    />

    {/* ── Official Animal Bite Treatment Card Modal ── */}
    {showTreatmentCardModal && (
      <TagoloanTreatmentCardModal
        open={showTreatmentCardModal}
        onClose={() => {
          setShowTreatmentCardModal(false);
          setSelectedTreatmentIdForCard(null);
        }}
        patientId={p.patient_id || p.id}
        biteId={selectedEpisodeId || p.bite_id}
        treatmentId={selectedTreatmentIdForCard}
      />
    )}

    {/* ── DOH Referral & Transfer Slip Modal ── */}
    {showReferralSlipModal && (() => {
      const epRecords = (currentEp?.treatment_records || currentEp?.treatmentRecords || []) as any[];
      const isExtFac = (val: unknown) => {
        const s = String(val || '').trim();
        return Boolean(s && !s.toLowerCase().includes('tagoloan rural health unit'));
      };
      const referredRec = epRecords.find(
        (r: any) =>
          isExtFac(r?.referred_to) ||
          String(r?.outcome || '').toLowerCase().includes('transferred') ||
          String(r?.outcome || '').toLowerCase().includes('referred') ||
          String(r?.medication_treatment || '').toLowerCase().includes('transferred/referred')
      );
      const facility =
        (isExtFac(currentEp?.transferred_to_facility) ? currentEp?.transferred_to_facility : '') ||
        (isExtFac(referredRec?.referred_to) ? referredRec?.referred_to : '') ||
        String(referredRec?.medication_treatment || '').replace(/^transferred\/referred to\s*/i, '').trim();
      return (
        <DohTransferSlipModal
          open={showReferralSlipModal}
          onClose={() => setShowReferralSlipModal(false)}
          patient={p}
          incident={currentEp}
          treatmentRecords={epRecords}
          transferredToFacility={facility}
          transferReason={currentEp?.transfer_reason || referredRec?.reason_for_referral}
          transferDate={currentEp?.transferred_at || referredRec?.consultation_date}
          diagnosis={currentEp?.diagnosis || referredRec?.diagnosis}
          attendingProvider={referredRec?.provider_name || referredRec?.attending_provider}
        />
      );
    })()}

    <Dialog
      open={newExposureOpen}
      onClose={handleCloseReExposure}
      disableEnforceFocus={showConfirmModal || Boolean(successData)}
      fullWidth
      maxWidth="md"
        sx={{
          '& .MuiDialog-paper': {
            borderRadius: '16px',
            overflow: 'hidden',
          },
        }}
      >
        <DialogTitle sx={{ fontWeight: 700, fontSize: 18, borderBottom: '1px solid var(--border-glow, #e5e7eb)', pb: 1.5 }}>
          Re-Exposure Registration &amp; Consultation Vitals
        </DialogTitle>
        <DialogContent dividers sx={{ p: { xs: 2, sm: 3 } }}>
          <RegistrationDialog>
            <RegistrationErrors.Provider value={formErrors}>
              <div ref={reExposureFormRef} onKeyDown={handleReExposureKeyDown} style={{ marginBottom: 12 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    background: 'var(--info-bg, #eff6ff)',
                    border: '1px solid var(--info-border, #bfdbfe)',
                    borderRadius: 8,
                    padding: '12px 14px',
                    fontSize: 13,
                    color: 'var(--info-text, #1d4ed8)',
                    marginBottom: 18,
                  }}
                >
                  <span style={{ display: "flex", alignItems: "center", flexShrink: 0, marginTop: 1 }}><Icon name="reports" size={16} color="#1d4ed8" /></span>
                  <span>
                    <strong>Station 1 Registration Check-In:</strong> Record the re-exposure incident date,{' '}
                    <strong>Place of Exposure</strong>, and fill in{' '}
                    <strong>Section III. Consultation Details &amp; Vitals</strong> before booking to proceed to the Doctor.
                    The attending Doctor will review these vitals in Form 2.
                  </span>
                </div>

                {submitError && (
                  <div
                    className="registration-error"
                    role="alert"
                    style={{
                      marginBottom: 18,
                      padding: '12px 16px',
                      border: '1px solid #fecaca',
                      borderRadius: 8,
                      background: '#fef2f2',
                      color: '#991b1b',
                      fontSize: 13,
                      lineHeight: 1.5,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                    }}
                  >
                    <span style={{ display: "flex", alignItems: "center", flexShrink: 0 }}><Icon name="warning" size={16} color="#991b1b" /></span>
                    <span>{submitError}</span>
                  </div>
                )}

                {/* Exposure Date Field (Full Width) */}
                <div className="fm-section" style={{ marginBottom: 20 }}>
                  <h3 className="fm-section-title">Re-Exposure Incident Date</h3>
                  <div className={`fm-field ${formErrors.bite_date ? 'fm-field--error' : ''}`} style={{ width: '100%' }}>
                    <label className="fm-label" htmlFor="bite_date">
                      Date of Re-Exposure / Bite <span style={{ color: 'var(--registration-error-color, #dc2626)' }}>*</span>
                    </label>
                    <input
                      className="fm-input"
                      type="date"
                      id="bite_date"
                      name="bite_date"
                      required
                      aria-invalid={!!formErrors.bite_date}
                      min="1000-01-01"
                      max={new Date().toISOString().split('T')[0]}
                      value={newExposure.bite_date}
                      onInput={(e) => {
                        const target = e.currentTarget;
                        const val = sanitizeDateInput(target.value);
                        if (val !== target.value) {
                          target.value = val;
                          setNewExposure((prev) => ({ ...prev, bite_date: val }));
                        }
                      }}
                      onChange={(e) => {
                        const val = sanitizeDateInput(e.target.value);
                        setNewExposure((prev) => ({ ...prev, bite_date: val }));
                        if (formErrors.bite_date) {
                          setFormErrors((prev) => {
                            const next = { ...prev };
                            delete next.bite_date;
                            return next;
                          });
                        }
                        if (submitError) setSubmitError(null);
                      }}
                      style={{
                        width: '100%',
                        maxWidth: '100%',
                        borderColor: formErrors.bite_date ? 'var(--registration-error-color, #dc2626)' : undefined,
                      }}
                    />
                    <span className="registration-field-hint">
                      Date when the re-bite or new animal exposure occurred (cannot be in the future)
                    </span>
                    {formErrors.bite_date && (
                      <span
                        className="registration-field-error"
                        style={{ color: '#dc2626', fontSize: 12, marginTop: 4, display: 'block' }}
                      >
                        {formErrors.bite_date}
                      </span>
                    )}
                  </div>
                </div>

                {/* Section III. Consultation Details & Vitals */}
                <div style={{ marginBottom: 20 }}>
                  <PlaceOfExposureSection
                    expLoc={reExpLoc}
                    purok={reExpLoc.purok}
                    setPurok={reExpLoc.setPurok}
                    fullAddress={newExposure.bite_place}
                    error={formErrors.bite_place}
                    onClearError={() => {
                      setFormErrors((prev) => {
                        if (!prev.bite_place) return prev;
                        const next = { ...prev };
                        delete next.bite_place;
                        return next;
                      });
                      if (submitError) setSubmitError(null);
                    }}
                    disabled={savingExposure}
                    required={true}
                  />
                </div>
                <RegistrationVitalsSection
                  referralPatient={p}
                  layout="two-column"
                  data={newExposure}
                  onChange={handleVitalsChange}
                  onDirectChange={handleVitalsDirectChange}
                  errors={formErrors}
                />
                <RegistrationFeesSection
                  data={newExposure.registration_fee}
                  onChange={(fee) => setNewExposure((prev) => ({ ...prev, registration_fee: fee }))}
                  errors={formErrors}
                />
              </div>
            </RegistrationErrors.Provider>
          </RegistrationDialog>
        </DialogContent>
        <DialogActions
          sx={{
            px: 3,
            py: 2,
            borderTop: '1px solid var(--border-glow, #e5e7eb)',
            justifyContent: 'space-between',
            position: 'sticky',
            bottom: 0,
            bgcolor: 'var(--card-bg-solid, #ffffff)',
            zIndex: 10,
          }}
        >
          <Button
            onClick={handleCloseReExposure}
            disabled={savingExposure}
            sx={{ textTransform: 'none', color: '#64748b', fontWeight: 600, fontFamily: 'inherit' }}
          >
            Cancel
          </Button>
          <Button
            ref={submitBtnRef}
            variant="contained"
            onClick={handleValidateAndConfirm}
            disabled={savingExposure}
            sx={{
              bgcolor: '#0284c7',
              '&:hover': { bgcolor: '#0369a1' },
              fontWeight: 700,
              textTransform: 'none',
              px: 3,
              py: 1,
              fontFamily: 'inherit',
            }}
          >
            {savingExposure ? 'Saving & Booking…' : 'Save Vitals & Book to Doctor'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Confirmation Modal Before Booking ── */}
      {showConfirmModal && (
        <ConfirmationDialog
          variant="confirm"
          title="Confirm Re-Exposure Registration"
          message={
            <div style={{ textAlign: 'left', lineHeight: 1.5 }}>
              <div style={{ margin: '0 0 12px 0', fontSize: 14, color: 'var(--text-main, #374151)' }}>
                Are you sure you want to register this re-exposure incident and book <strong>{p.first_name} {p.last_name}</strong> to the Doctor queue?
              </div>
              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  padding: '10px 14px',
                  fontSize: 12.5,
                  color: '#475569',
                }}
              >
                <div style={{ marginBottom: 4 }}>
                  <strong>Patient:</strong> {p.last_name}, {p.first_name} (#{p.patient_number || p.patient_id})
                </div>
                <div style={{ marginBottom: 4 }}>
                  <strong>Re-Exposure Date:</strong> {newExposure.bite_date}
                </div>
                {newExposure.bite_place && (
                  <div style={{ marginBottom: 4 }}>
                    <strong>Place of Exposure:</strong> {newExposure.bite_place}
                  </div>
                )}
                {newExposure.reg_date_of_consultation && (
                  <div style={{ marginBottom: 4 }}>
                    <strong>Consultation Date:</strong> {newExposure.reg_date_of_consultation}{' '}
                    {newExposure.reg_consultation_time ? `(${newExposure.reg_consultation_time})` : ''}
                  </div>
                )}
                <div>
                  <strong>Assigned Destination:</strong> Doctor Assessment (Station 1)
                </div>
              </div>
            </div>
          }
          confirmLabel="Confirm & Book to Doctor"
          cancelLabel="Cancel / Go Back"
          loading={savingExposure}
          loadingLabel="Saving..."
          onConfirm={executeRegisterNewExposure}
          onCancel={() => setShowConfirmModal(false)}
        />
      )}

      {/* ── Success Modal After Booking ── */}
      {successData && (
        <SuccessModal
          title="Successfully Registered"
          message={
            <div style={{ textAlign: 'center', marginTop: 4 }}>
              <div style={{ fontSize: 13.5, color: 'var(--text-secondary, #4b5563)', margin: '0 0 16px' }}>
                Re-exposure incident and Section III consultation vitals recorded successfully.
              </div>

              {/* Live Queue Card */}
              <div
                style={{
                  background: 'linear-gradient(135deg, #f0fdf4 0%, #e0f2fe 100%)',
                  border: '1px solid #bae6fd',
                  borderRadius: 12,
                  padding: '16px 20px',
                  margin: '0 auto 12px',
                  textAlign: 'center',
                  maxWidth: 320,
                }}
              >
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: '#0369a1',
                    textTransform: 'uppercase',
                    letterSpacing: '0.5px',
                  }}
                >
                  Live Queue Number
                </div>
                <div
                  style={{
                    fontSize: 38,
                    fontWeight: 800,
                    color: '#0284c7',
                    margin: '4px 0',
                    fontFamily: 'monospace',
                    letterSpacing: '-1px',
                  }}
                >
                  #{successData.queueNumber}
                </div>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: '#1e293b', marginTop: 4 }}>
                  {successData.patientName}
                </div>
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    marginTop: 10,
                    background: '#dbeafe',
                    color: '#1d4ed8',
                    fontSize: 12,
                    fontWeight: 600,
                    padding: '4px 12px',
                    borderRadius: 999,
                  }}
                >
                  <span>Assigned: {successData.station}</span>
                </div>
              </div>
            </div>
          }
          confirmLabel="Done"
          hideCancel={true}
          autoClose={0}
          onConfirm={handleDoneSuccess}
        />
      )}
    </>
  );
}
