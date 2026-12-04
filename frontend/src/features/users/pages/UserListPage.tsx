// @ts-nocheck
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ROUTES } from '../../../shared/config/routes';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  Stack,
  TextField,
  Typography,
  InputAdornment,
  IconButton,
  Switch,
  FormControlLabel,
  Grid,
  useTheme,
} from '@mui/material';
import { Add, Edit, People, Person, Email, Phone, Shield, CheckCircle, PersonOutlined, Lock, Visibility, VisibilityOff, Close, Search, Refresh } from '@mui/icons-material';
import api from '../../../services/api';
import SignatureUpload from '../components/SignatureUpload';
import DataTable from '../../../components/ui/DataTable';
import type { Column } from '../../../components/ui/DataTable';
import { TablePaginator } from '../../../components/data-display';
import AppButton from '../../../components/button';
import ConfirmationDialog from '../../../components/feedback/ConfirmationDialog';
import PatientDetailsModal from '../../patients/components/PatientDetailsModal';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  UserMultiple02Icon,
  Medicine01Icon,
  SmartPhone01Icon,
  Calendar03Icon,
  CheckmarkCircle02Icon,
  AlertCircleIcon,
  ViewIcon,
  Stethoscope02Icon,
} from '@hugeicons/core-free-icons';

type Role = 'admin' | 'registration' | 'triage' | 'treatment';

interface RoleItem {
  id: number;
  slug: string;
  display_name: string;
}

interface User {
  id: number;
  name: string;
  email: string;
  phone?: string;
  role: Role;
  roles?: RoleItem[];
  professional_license_no?: string;
  signature_path?: string;
  signature_available?: boolean;
}

interface LinkedPatientProfile {
  id: number;
  patient_id?: number;
  patient_number: string;
  first_name: string;
  middle_name?: string;
  last_name: string;
  relationship: string;
  gender: string;
  age?: number;
  date_of_birth: string;
  address?: string;
  contact_number?: string;
  emergency_contact_name?: string;
  emergency_contact_number?: string;
  status?: string;
  has_active_case: boolean;
  case_summary?: { case_number: string; category: string; animal: string } | null;
  next_appointment?: { date: string; label: string } | null;
}

interface PatientAccount {
  id: number;
  name: string;
  email: string;
  phone?: string;
  is_active: boolean;
  patients_count: number;
  patients?: LinkedPatientProfile[];
  last_login_at: string | null;
  created_at: string;
}

const roles: Record<Role, string> = {
  admin: 'Administrator',
  registration: 'Registration',
  triage: 'Triage / Doctor',
  treatment: 'Treatment',
};

export function getUserWorkstationInfo(user: User) {
  const slugs = (user.roles || []).map((r) => r.slug);
  const hasIntake = slugs.includes('intake_nurse');
  const hasFollowUp = slugs.includes('follow_up_nurse');

  if (hasIntake && hasFollowUp) {
    return {
      slug: 'solo_nurse',
      label: 'Dual-Role Nurse',
      stationLabel: 'Stations 1 & 2',
      bg: '#ecfdf5',
      color: '#065f46',
      border: '#a7f3d0',
      isNurse: true,
    };
  }
  if (hasIntake) {
    return {
      slug: 'intake_nurse',
      label: 'Intake Nurse',
      stationLabel: 'Station 1 (Day 0)',
      bg: '#e0f2fe',
      color: '#0369a1',
      border: '#bae6fd',
      isNurse: true,
    };
  }
  if (hasFollowUp) {
    return {
      slug: 'follow_up_nurse',
      label: 'Follow-Up Nurse',
      stationLabel: 'Station 2 (Follow-up)',
      bg: '#f0fdf4',
      color: '#166534',
      border: '#bbf7d0',
      isNurse: true,
    };
  }
  if (slugs.includes('doctor') || user.role === 'triage') {
    return {
      slug: 'doctor',
      label: 'Doctor / Triage',
      stationLabel: 'Consultation',
      bg: '#f5f3ff',
      color: '#5b21b6',
      border: '#ddd6fe',
      isNurse: false,
    };
  }
  if (slugs.includes('receptionist') || user.role === 'registration') {
    return {
      slug: 'receptionist',
      label: 'Receptionist',
      stationLabel: 'Registration Desk',
      bg: '#fdf4ff',
      color: '#86198f',
      border: '#f5d0fe',
      isNurse: false,
    };
  }
  if (slugs.includes('clinic_admin') || user.role === 'admin' || user.role === 'developer') {
    return {
      slug: 'clinic_admin',
      label: 'Administrator',
      stationLabel: 'Clinic Admin',
      bg: '#e0e7ff',
      color: '#3730a3',
      border: '#c7d2fe',
      isNurse: false,
    };
  }

  return {
    slug: user.role,
    label: roles[user.role] || user.role,
    stationLabel: '',
    bg: '#f3f4f6',
    color: '#374151',
    border: '#e5e7eb',
    isNurse: user.role === 'treatment',
  };
}

function SoftStatusChip({ active }: { active: boolean }) {
  return (
    <Chip
      size="small"
      label={active ? 'Active' : 'Inactive'}
      sx={{
        bgcolor: active ? '#ecfdf5' : '#f3f4f6',
        color: active ? '#047857' : '#4b5563',
        border: `1px solid ${active ? '#a7f3d0' : '#e5e7eb'}`,
        fontWeight: 600,
        fontSize: '11.5px',
        height: '24px',
      }}
    />
  );
}

function SoftActionButton({ label, variant, onClick }: { label: string; variant: 'edit' | 'activate' | 'deactivate'; onClick: () => void }) {
  const styles = {
    edit:       { bg: '#f0fdf4', color: '#166534', border: '#bbf7d0', hoverBg: '#dcfce7' },
    activate:   { bg: '#eff6ff', color: '#1e40af', border: '#bfdbfe', hoverBg: '#dbeafe' },
    deactivate: { bg: '#fef2f2', color: '#991b1b', border: '#fecaca', hoverBg: '#fee2e2' },
  }[variant];

  return (
    <button
      onClick={onClick}
      style={{
        background: styles.bg,
        color: styles.color,
        border: `1px solid ${styles.border}`,
        borderRadius: '6px',
        padding: '4px 12px',
        fontSize: '12px',
        fontWeight: 600,
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        transition: 'all 0.15s ease',
      }}
      onMouseEnter={(e) => (e.currentTarget.style.background = styles.hoverBg)}
      onMouseLeave={(e) => (e.currentTarget.style.background = styles.bg)}
    >
      {label}
    </button>
  );
}

export default function UserListPage() {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const navigate = useNavigate();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');

  // Tab: 'staff' | 'patients'
  const [activeTab, setActiveTab] = useState<'staff' | 'patients'>('staff');

  // Staff search
  const [staffSearch, setStaffSearch] = useState('');

  // Patient accounts
  const [patientAccounts, setPatientAccounts] = useState<PatientAccount[]>([]);
  const [patientAccountsLoading, setPatientAccountsLoading] = useState(false);
  const [patientSearch, setPatientSearch] = useState('');
  const [patientStatusFilter, setPatientStatusFilter] = useState<'ALL' | 'active' | 'inactive'>('ALL');
  const [togglePatientTarget, setTogglePatientTarget] = useState<PatientAccount | null>(null);
  const [viewingProfilesAccount, setViewingProfilesAccount] = useState<PatientAccount | null>(null);
  const [selectedViewPatient, setSelectedViewPatient] = useState<any>(null);
  const [showViewPatientModal, setShowViewPatientModal] = useState(false);

  const handleViewPatientDetails = async (patientId: number) => {
    try {
      const res = await api.get(`/patients/${patientId}`);
      if (res.data) {
        setSelectedViewPatient(res.data.patient || res.data);
        setShowViewPatientModal(true);
      }
    } catch {
      navigate(`/patients?openId=${patientId}`);
    }
  };

  // Pagination — staff tab
  const [staffPage, setStaffPage] = useState(0);
  const [staffRowsPerPage, setStaffRowsPerPage] = useState(15);

  // Pagination — patient accounts tab
  const [patientPage, setPatientPage] = useState(0);
  const [patientRowsPerPage, setPatientRowsPerPage] = useState(15);

  // Edit state
  const [editing, setEditing] = useState<(User & {
    workstation_role?: string;
    password?: string;
    signature_data?: string;
    remove_signature?: boolean;
  }) | null>(null);
  const [confirmSave, setConfirmSave] = useState(false);

  // Create state
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newUser, setNewUser] = useState<{
    name: string;
    email: string;
    phone: string;
    workstation_role: string;
    password: string;
    professional_license_no: string;
    signature_data: string;
    signature_path: string;
    is_active: boolean;
  }>({
    name: '',
    email: '',
    phone: '',
    workstation_role: 'intake_nurse',
    password: '',
    professional_license_no: '',
    signature_data: '',
    signature_path: '',
    is_active: true,
  });
  const [creating, setCreating] = useState(false);
  const [showNewUserPassword, setShowNewUserPassword] = useState(false);
  const [showEditPassword, setShowEditPassword] = useState(false);

  // Invite state
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteData, setInviteData] = useState({
    email: '',
    workstation_role: 'intake_nurse',
  });
  const [inviting, setInviting] = useState(false);
  const [inviteLink, setInviteLink] = useState('');

  // Toggle (activate/deactivate) state
  const [toggleTarget, setToggleTarget] = useState<User | null>(null);

  const [notice, setNotice] = useState('');
  const [successModal, setSuccessModal] = useState<{ open: boolean; title: string; message: React.ReactNode } | null>(null);

  const currentUserId = JSON.parse(localStorage.getItem('userData') || '{}').id;

  // Load users
  const load = useCallback(async () => {
    setLoading(true);
    try {
      setUsers((await api.get('/users')).data);
    } catch {
      setNotice('Unable to load users.');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const loadPatientAccounts = useCallback(async () => {
    setPatientAccountsLoading(true);
    try {
      setPatientAccounts((await api.get('/patient-accounts')).data);
    } catch {
      setNotice('Unable to load patient accounts.');
    } finally {
      setPatientAccountsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'patients') loadPatientAccounts();
  }, [activeTab, loadPatientAccounts]);

  // Toggle active status
  const toggle = async (user: User) => {
    try {
      await api.put(`/users/${user.id}`, { is_active: !user.is_active });
      setSuccessModal({
        open: true,
        title: user.is_active ? 'User Deactivated' : 'User Activated',
        message: <>User <strong>{user.name}</strong> has been {user.is_active ? 'deactivated' : 'activated'} successfully.</>,
      });
      load();
    } catch {
      setNotice('Unable to update user.');
    }
  };

  // Update existing user
  const save = async () => {
    if (!editing) return;
    const { id, name, email, phone, workstation_role, professional_license_no, signature_data, remove_signature, password, is_active } = editing;
    if (phone && !/^09\d{9}$/.test(phone.trim())) {
      setNotice('Mobile number must start with 09 and contain 11 digits.');
      return;
    }
    try {
      const payload: any = {
        name,
        email,
        phone,
        workstation_role,
        professional_license_no,
        is_active,
      };
      if (password && password.trim().length >= 8) {
        payload.password = password.trim();
      }
      if (signature_data) {
        payload.signature_data = signature_data;
      }
      if (remove_signature) payload.remove_signature = true;

      await api.put(`/users/${id}`, payload);
      const updatedName = name;
      setEditing(null);
      setSuccessModal({
        open: true,
        title: 'User Updated',
        message: <>Account details for <strong>{updatedName}</strong> have been updated successfully.</>,
      });
      load();
    } catch (err: any) {
      setNotice(err.response?.data?.message || 'Unable to update user.');
    }
  };

  // Create new user
  const createUser = async () => {
    if (!newUser.name || !newUser.email || !newUser.password) {
      setNotice('Name, email, and password are required.');
      return;
    }
    if (newUser.password.length < 8) {
      setNotice('Password must be at least 8 characters.');
      return;
    }
    if (newUser.phone && !/^09\d{9}$/.test(newUser.phone.trim())) {
      setNotice('Mobile number must start with 09 and contain 11 digits.');
      return;
    }
    setCreating(true);
    try {
      const { signature_path: _unusedPath, ...payload } = newUser;
      await api.post('/users', payload);
      const createdName = newUser.name;
      setCreateModalOpen(false);
      setNewUser({
        name: '',
        email: '',
        phone: '',
        workstation_role: 'intake_nurse',
        password: '',
        professional_license_no: '',
        signature_data: '',
        signature_path: '',
        is_active: true,
      });
      setSuccessModal({
        open: true,
        title: 'User Created',
        message: <>Staff account for <strong>{createdName}</strong> has been created successfully.</>,
      });
      load();
    } catch (err: any) {
      setNotice(err.response?.data?.message || 'Unable to create user.');
    } finally {
      setCreating(false);
    }
  };

  // Send invitation
  const sendInvitation = async () => {
    if (inviting) return;
    if (!inviteData.email) {
      setNotice('Email is required.');
      return;
    }
    setInviting(true);
    try {
      const response = await api.post('/staff-invitations', inviteData);
      if (!response.data.email_sent) {
        setNotice(response.data.message || 'Unable to send the invitation email.');
        return;
      }
      setInviteLink(response.data.invitation_link);
      setSuccessModal({
        open: true,
        title: 'Invitation Sent',
        message: <>Staff invitation email has been dispatched to <strong>{inviteData.email}</strong>.</>,
      });
      load();
    } catch (error: any) {
      setNotice(error.response?.status >= 500
        ? 'Unable to send the invitation email. Please try again or contact the system administrator.'
        : error.response?.data?.message || 'Unable to send invitation.');
    } finally {
      setInviting(false);
    }
  };

  // Table columns
  const columns: Column<User>[] = [
    {
      key: 'user',
      label: 'Staff Member',
      render: (u) => (
        <Box>
          <Typography sx={{ fontWeight: 600, fontSize: 13, color: '#0f172a' }}>{u.name}</Typography>
          <Typography sx={{ color: '#64748b', fontSize: 12 }}>{u.email}</Typography>
        </Box>
      ),
    },
    {
      key: 'role',
      label: 'Assigned Role',
      render: (u) => {
        const info = getUserWorkstationInfo(u);
        return (
          <Box>
            <Chip
              size="small"
              label={info.label}
              sx={{
                bgcolor: info.bg,
                color: info.color,
                border: `1px solid ${info.border}`,
                fontWeight: 600,
                fontSize: '11.5px',
                height: '24px',
              }}
            />
            {info.stationLabel && (
              <Typography sx={{ fontSize: '11px', color: '#64748b', mt: 0.25, fontWeight: 500 }}>
                {info.stationLabel}
              </Typography>
            )}
          </Box>
        );
      },
    },
    {
      key: 'license',
      label: 'License / PRC',
      render: (u) => {
        const isNurse = getUserWorkstationInfo(u).isNurse;
        return (
          <Box>
            {u.professional_license_no ? (
              <Typography sx={{ fontSize: '12.5px', fontWeight: 600, color: '#1e293b', fontFamily: 'monospace' }}>
                {u.professional_license_no}
              </Typography>
            ) : isNurse ? (
              <Chip
                size="small"
                label="No License"
                sx={{ bgcolor: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', fontSize: '11px', height: '22px' }}
              />
            ) : (
              <Typography sx={{ fontSize: '12px', color: '#9ca3af' }}>—</Typography>
            )}
          </Box>
        );
      },
    },
    {
      key: 'signature',
      label: 'Electronic Signature (Optional)',
      render: (u) => {
        return (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            {u.signature_path ? (
              <Chip
                size="small"
                icon={<CheckCircle fontSize="small" style={{ color: '#059669' }} />}
                label={u.signature_available === false ? "Image unavailable" : "On File"}
                title="Signature image uploaded; staff confirmation is required when signing"
                sx={{ bgcolor: '#ecfdf5', color: '#047857', border: '1px solid #a7f3d0', fontSize: '11px', height: '22px', fontWeight: 600 }}
              />
            ) : (
              <Chip
                size="small"
                label="Not on file · optional"
                sx={{ bgcolor: '#f3f4f6', color: '#6b7280', border: '1px solid #d1d5db', fontSize: '11px', height: '22px', fontWeight: 600 }}
              />
            )}
          </Box>
        );
      },
    },
    {
      key: 'phone',
      label: 'Phone',
      render: (u) => <Typography sx={{ fontSize: 13, color: '#4b5563' }}>{u.phone || '—'}</Typography>,
    },
    {
      key: 'status',
      label: 'Status',
      render: (u) => <SoftStatusChip active={u.is_active} />,
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (u) => (
        <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
          <SoftActionButton
            label="Edit"
            variant="edit"
            onClick={() =>
              setEditing({
                ...u,
                workstation_role: getUserWorkstationInfo(u).slug,
                password: '',
                signature_data: '',
              })
            }
          />
          {u.id !== currentUserId && (
            <SoftActionButton
              label={u.is_active ? 'Deactivate' : 'Activate'}
              variant={u.is_active ? 'deactivate' : 'activate'}
              onClick={() => setToggleTarget(u)}
            />
          )}
        </Stack>
      ),
    },
  ];

  const shown = users.filter((u) => {
    if (filter) {
      const info = getUserWorkstationInfo(u);
      if (filter === 'solo_nurse' && info.slug !== 'solo_nurse') return false;
      if (filter === 'intake_nurse' && info.slug !== 'intake_nurse') return false;
      if (filter === 'follow_up_nurse' && info.slug !== 'follow_up_nurse') return false;
      if (filter === 'doctor' && info.slug !== 'doctor') return false;
      if (filter === 'receptionist' && info.slug !== 'receptionist') return false;
      if (filter === 'clinic_admin' && info.slug !== 'clinic_admin') return false;
      if (!['solo_nurse', 'intake_nurse', 'follow_up_nurse', 'doctor', 'receptionist', 'clinic_admin'].includes(filter) && u.role !== filter) return false;
    }
    if (staffSearch.trim()) {
      const q = staffSearch.trim().toLowerCase();
      const matchesName = u.name?.toLowerCase().includes(q);
      const matchesEmail = u.email?.toLowerCase().includes(q);
      const matchesPhone = u.phone?.toLowerCase().includes(q);
      const matchesLicense = u.professional_license_no?.toLowerCase().includes(q);
      if (!matchesName && !matchesEmail && !matchesPhone && !matchesLicense) return false;
    }
    return true;
  });

  const filteredPatientAccounts = useMemo(() => {
    return patientAccounts.filter((acc) => {
      if (patientStatusFilter === 'active' && !acc.is_active) return false;
      if (patientStatusFilter === 'inactive' && acc.is_active) return false;

      if (patientSearch.trim()) {
        const q = patientSearch.trim().toLowerCase();
        const matchesName = acc.name?.toLowerCase().includes(q);
        const matchesEmail = acc.email?.toLowerCase().includes(q);
        const matchesPhone = acc.phone?.toLowerCase().includes(q);
        const matchesLinked = acc.patients?.some(
          (p) =>
            p.first_name?.toLowerCase().includes(q) ||
            p.last_name?.toLowerCase().includes(q) ||
            p.patient_number?.toLowerCase().includes(q)
        );
        if (!matchesName && !matchesEmail && !matchesPhone && !matchesLinked) {
          return false;
        }
      }

      return true;
    });
  }, [patientAccounts, patientSearch, patientStatusFilter]);

  // Toggle patient account active status
  const togglePatientAccount = async (account: PatientAccount) => {
    try {
      await api.put(`/patient-accounts/${account.id}/toggle`, {});
      setSuccessModal({
        open: true,
        title: account.is_active ? 'Patient Account Deactivated' : 'Patient Account Activated',
        message: <>Account for <strong>{account.name}</strong> has been {account.is_active ? 'deactivated' : 'activated'} successfully.</>,
      });
      loadPatientAccounts();
    } catch {
      setNotice('Unable to update patient account.');
    }
  };


  // Patient account columns
  const patientColumns: Column<PatientAccount>[] = [
    {
      key: 'account',
      label: 'Account',
      render: (a) => (
        <Box>
          <Typography sx={{ fontWeight: 600, fontSize: 13 }}>{a.name}</Typography>
          <Typography sx={{ color: '#6b7280', fontSize: 12 }}>{a.email}</Typography>
        </Box>
      ),
    },
    {
      key: 'phone',
      label: 'Phone',
      render: (a) => <Typography sx={{ fontSize: 13, color: '#4b5563' }}>{a.phone || '—'}</Typography>,
    },
    {
      key: 'patients',
      label: 'Linked Patients',
      render: (a) => (
        <Chip
          size="small"
          icon={<PersonOutlined fontSize="small" style={{ color: a.patients_count > 0 ? '#047857' : '#6b7280' }} />}
          label={`${a.patients_count} profile${a.patients_count !== 1 ? 's' : ''}`}
          onClick={() => setViewingProfilesAccount(a)}
          title="Click to view linked pre-registered profiles"
          sx={{
            bgcolor: a.patients_count > 0 ? '#ecfdf5' : '#f3f4f6',
            color: a.patients_count > 0 ? '#047857' : '#4b5563',
            border: `1px solid ${a.patients_count > 0 ? '#a7f3d0' : '#e5e7eb'}`,
            fontWeight: 600,
            fontSize: '11.5px',
            height: '24px',
            cursor: 'pointer',
            '&:hover': { bgcolor: '#dcfce7' },
          }}
        />
      ),
    },
    {
      key: 'last_login',
      label: 'Last Login',
      render: (a) => (
        <Typography sx={{ fontSize: 12, color: '#6b7280' }}>
          {a.last_login_at
            ? new Date(a.last_login_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
            : 'Never'}
        </Typography>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (a) => <SoftStatusChip active={a.is_active} />,
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (a) => (
        <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
          <SoftActionButton
            label="Profiles"
            variant="edit"
            onClick={() => setViewingProfilesAccount(a)}
          />
          <SoftActionButton
            label={a.is_active ? 'Deactivate' : 'Activate'}
            variant={a.is_active ? 'deactivate' : 'activate'}
            onClick={() => setTogglePatientTarget(a)}
          />
        </Stack>
      ),
    },
  ];

  return (
    <Box sx={{ px: 3 }}>
      {/* Header */}
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          mb: 3,
          flexWrap: 'wrap',
          gap: 2,
        }}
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
            User Management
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
            <span style={{ color: '#6b7280' }}>User Management</span>
          </div>
        </Box>
        <Stack direction="row" spacing={2}>
          <AppButton
            data-walkthrough="admin-users-invite-btn"
            data-tour="admin-users-invite-btn"
            variant="secondary"
            startIcon={<Email fontSize="small" />}
            onClick={() => setInviteModalOpen(true)}
          >
            Invite Staff
          </AppButton>
          <AppButton
            data-walkthrough="admin-users-add-btn"
            data-tour="admin-users-add-btn"
            startIcon={<Add fontSize="small" />}
            onClick={() => setCreateModalOpen(true)}
          >
            Add user
          </AppButton>
        </Stack>
      </Box>

      {/* Tabs */}
      <Box
        data-walkthrough="admin-users-tabs"
        data-tour="admin-users-tabs"
        sx={{ display: 'flex', gap: 0, mb: 3, borderBottom: isDark ? '2px solid rgba(16, 185, 129, 0.2)' : '2px solid #e5e7eb' }}
      >
        {[
          { key: 'staff',    label: 'Staff Users',      count: users.length },
          { key: 'patients', label: 'Patient Accounts', count: patientAccounts.length },
        ].map(tab => (
          <button
            key={tab.key}
            data-walkthrough={`admin-users-tab-${tab.key}`}
            data-tour={`admin-users-tab-${tab.key}`}
            onClick={() => setActiveTab(tab.key as 'staff' | 'patients')}
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              padding: '10px 20px', fontSize: 14, fontWeight: 600,
              fontFamily: "'Poppins', sans-serif",
              color: activeTab === tab.key ? '#10b981' : (isDark ? '#94a3b8' : '#6b7280'),
              borderBottom: activeTab === tab.key ? '2px solid #10b981' : '2px solid transparent',
              marginBottom: -2, transition: 'all 0.15s',
              display: 'flex', alignItems: 'center', gap: 8,
            }}
          >
            {tab.label}
            <span style={{
              background: activeTab === tab.key ? (isDark ? 'rgba(16, 185, 129, 0.2)' : '#ecfdf5') : (isDark ? 'rgba(255, 255, 255, 0.06)' : '#f3f4f6'),
              color: activeTab === tab.key ? '#34d399' : (isDark ? '#94a3b8' : '#9ca3af'),
              borderRadius: 999, padding: '1px 8px', fontSize: 12, fontWeight: 700,
            }}>
              {tab.count}
            </span>
          </button>
        ))}
      </Box>

      {/* Staff Users Tab */}
      {activeTab === 'staff' && (
        <Box>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.5,
              mb: 2,
              flexWrap: 'wrap',
            }}
          >
            <Box
              data-walkthrough="admin-users-role-filter"
              data-tour="admin-users-role-filter"
              sx={{ minWidth: 220, maxWidth: 300 }}
            >
              <FormControl size="small" fullWidth sx={{
                fontFamily: "'Poppins', sans-serif",
                '& .MuiOutlinedInput-root': {
                  bgcolor: isDark ? '#111827' : '#ffffff',
                  borderRadius: 2,
                  fontFamily: "'Poppins', sans-serif",
                  '& fieldset': { borderColor: isDark ? 'rgba(16, 185, 129, 0.25)' : '#e5e7eb' },
                  '&:hover fieldset': { borderColor: '#10b981' },
                  '&.Mui-focused fieldset': { borderColor: '#10b981' },
                },
                '& .MuiInputLabel-root': { fontFamily: "'Poppins', sans-serif", color: isDark ? '#94a3b8' : undefined },
                '& .MuiSelect-select': { fontFamily: "'Poppins', sans-serif", color: isDark ? '#ffffff' : undefined },
              }}>
                <InputLabel>Filter by Role</InputLabel>
                <Select label="Filter by Role" value={filter} onChange={(e) => { setFilter(e.target.value); setStaffPage(0); }}>
                  <MenuItem value="">All Staff Roles ({users.length})</MenuItem>
                  <MenuItem value="intake_nurse">Intake Nurse (Station 1)</MenuItem>
                  <MenuItem value="follow_up_nurse">Follow-Up Nurse (Station 2)</MenuItem>
                  <MenuItem value="solo_nurse">Dual-Role / Solo Nurse (Stations 1 & 2)</MenuItem>
                  <MenuItem value="doctor">Doctor / Triage Officer</MenuItem>
                  <MenuItem value="receptionist">Receptionist / Registration Staff</MenuItem>
                </Select>
              </FormControl>
            </Box>

            <TextField
              size="small"
              placeholder="Search staff name, email, phone..."
              value={staffSearch}
              onChange={(e) => {
                setStaffSearch(e.target.value);
                setStaffPage(0);
              }}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <Search sx={{ fontSize: 18, color: isDark ? '#94a3b8' : '#9ca3af' }} />
                    </InputAdornment>
                  ),
                },
              }}
              sx={{
                minWidth: 240,
                flexGrow: 1,
                maxWidth: 400,
                fontFamily: "'Poppins', sans-serif",
                '& .MuiOutlinedInput-root': {
                  bgcolor: isDark ? '#111827' : '#ffffff',
                  borderRadius: 2,
                  fontFamily: "'Poppins', sans-serif",
                  '& fieldset': { borderColor: isDark ? 'rgba(16, 185, 129, 0.25)' : '#e5e7eb' },
                  '&:hover fieldset': { borderColor: '#10b981' },
                  '&.Mui-focused fieldset': { borderColor: '#10b981' },
                },
              }}
            />

            {(filter || staffSearch) && (
              <Button
                onClick={() => {
                  setFilter('');
                  setStaffSearch('');
                  setStaffPage(0);
                }}
                sx={{ color: 'error.main', fontFamily: "'Poppins', sans-serif", textTransform: 'none' }}
              >
                Reset
              </Button>
            )}

            <Button
              type="button"
              onClick={load}
              disabled={loading}
              sx={{ ml: { sm: 'auto' }, fontFamily: "'Poppins', sans-serif", textTransform: 'none' }}
              startIcon={<Refresh />}
            >
              Refresh
            </Button>
          </Box>
          <Box
            data-walkthrough="admin-users-staff-table"
            data-tour="admin-users-staff-table"
            sx={{ border: isDark ? '1px solid rgba(16, 185, 129, 0.25)' : '1px solid #e5e7eb', borderRadius: 3, overflow: 'hidden', bgcolor: isDark ? '#111827' : '#ffffff' }}
          >
            <DataTable
              columns={columns}
              rows={shown.slice(staffPage * staffRowsPerPage, staffPage * staffRowsPerPage + staffRowsPerPage)}
              loading={loading}
              getRowKey={(u) => u.id}
              emptyIcon={<People />}
              emptyTitle={staffSearch || filter ? 'No matching staff users found' : 'No staff users found'}
            />
            <TablePaginator
              count={shown.length}
              page={staffPage}
              rowsPerPage={staffRowsPerPage}
              onPageChange={setStaffPage}
              onRowsPerPageChange={(n) => { setStaffRowsPerPage(n); setStaffPage(0); }}
              rowsPerPageOptions={[15, 25, 50]}
            />
          </Box>
        </Box>
      )}

      {/* Patient Accounts Tab */}
      {activeTab === 'patients' && (
        <Box>
          {/* Filter Bar with Search — same style layout as Reports Patients registry */}
          <Paper
            data-walkthrough="admin-users-patient-search"
            data-tour="admin-users-patient-search"
            component="div"
            elevation={0}
            sx={{
              border: isDark ? '1px solid rgba(16, 185, 129, 0.25)' : '1px solid #e5e7eb',
              borderRadius: 2.5,
              bgcolor: isDark ? '#111827' : '#ffffff',
              p: 2,
              mb: 2.5,
              boxShadow: 'none',
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
              <TextField
                size="small"
                placeholder="Search account name, email, phone..."
                value={patientSearch}
                onChange={(e) => {
                  setPatientSearch(e.target.value);
                  setPatientPage(0);
                }}
                slotProps={{
                  input: {
                    startAdornment: (
                      <InputAdornment position="start">
                        <Search sx={{ fontSize: 18, color: isDark ? '#94a3b8' : '#9ca3af' }} />
                      </InputAdornment>
                    ),
                  },
                }}
                sx={{
                  minWidth: 260,
                  flexGrow: 1,
                  fontFamily: "'Poppins', sans-serif",
                  '& .MuiOutlinedInput-root': {
                    bgcolor: isDark ? '#0b1120' : '#ffffff',
                    borderRadius: 2,
                    fontFamily: "'Poppins', sans-serif",
                    '& fieldset': { borderColor: isDark ? 'rgba(16, 185, 129, 0.25)' : '#e5e7eb' },
                    '&:hover fieldset': { borderColor: '#10b981' },
                    '&.Mui-focused fieldset': { borderColor: '#10b981' },
                  },
                }}
              />

              <TextField
                select
                size="small"
                label="Status"
                value={patientStatusFilter}
                onChange={(e) => {
                  setPatientStatusFilter(e.target.value as any);
                  setPatientPage(0);
                }}
                sx={{
                  minWidth: 150,
                  fontFamily: "'Poppins', sans-serif",
                  '& .MuiOutlinedInput-root': {
                    bgcolor: isDark ? '#0b1120' : '#ffffff',
                    borderRadius: 2,
                    fontFamily: "'Poppins', sans-serif",
                    '& fieldset': { borderColor: isDark ? 'rgba(16, 185, 129, 0.25)' : '#e5e7eb' },
                    '&:hover fieldset': { borderColor: '#10b981' },
                    '&.Mui-focused fieldset': { borderColor: '#10b981' },
                  },
                  '& .MuiInputLabel-root': { fontFamily: "'Poppins', sans-serif", color: isDark ? '#94a3b8' : undefined },
                  '& .MuiSelect-select': { fontFamily: "'Poppins', sans-serif", color: isDark ? '#ffffff' : undefined },
                }}
              >
                <MenuItem value="ALL">All Statuses ({patientAccounts.length})</MenuItem>
                <MenuItem value="active">Active Only</MenuItem>
                <MenuItem value="inactive">Inactive Only</MenuItem>
              </TextField>

              {(patientSearch || patientStatusFilter !== 'ALL') && (
                <Button
                  onClick={() => {
                    setPatientSearch('');
                    setPatientStatusFilter('ALL');
                    setPatientPage(0);
                  }}
                  sx={{ color: 'error.main', fontFamily: "'Poppins', sans-serif", textTransform: 'none' }}
                >
                  Reset
                </Button>
              )}

              <Button
                type="button"
                onClick={loadPatientAccounts}
                disabled={patientAccountsLoading}
                sx={{ ml: { sm: 'auto' }, fontFamily: "'Poppins', sans-serif", textTransform: 'none' }}
                startIcon={<Refresh />}
              >
                Refresh
              </Button>
            </Box>

            <Typography
              variant="caption"
              sx={{ color: isDark ? '#94a3b8' : '#6b7280', display: 'block', mt: 1.5, fontFamily: "'Poppins', sans-serif" }}
            >
              Showing {filteredPatientAccounts.length} of {patientAccounts.length} registered patient accounts.
            </Typography>
          </Paper>

          <Box
            data-walkthrough="admin-users-patient-table"
            data-tour="admin-users-patient-table"
            sx={{ border: isDark ? '1px solid rgba(16, 185, 129, 0.25)' : '1px solid #e5e7eb', borderRadius: 3, overflow: 'hidden', bgcolor: isDark ? '#111827' : '#ffffff' }}
          >
            <DataTable
              columns={patientColumns}
              rows={filteredPatientAccounts.slice(patientPage * patientRowsPerPage, patientPage * patientRowsPerPage + patientRowsPerPage)}
              loading={patientAccountsLoading}
              getRowKey={(a) => a.id}
              emptyIcon={<PersonOutlined />}
              emptyTitle={patientSearch || patientStatusFilter !== 'ALL' ? 'No matching patient accounts found' : 'No patient accounts found'}
              emptySubtitle={patientSearch || patientStatusFilter !== 'ALL' ? 'Try adjusting your search or filters' : 'Patient accounts are created via the mobile app'}
            />
            <TablePaginator
              count={filteredPatientAccounts.length}
              page={patientPage}
              rowsPerPage={patientRowsPerPage}
              onPageChange={setPatientPage}
              onRowsPerPageChange={(n) => { setPatientRowsPerPage(n); setPatientPage(0); }}
              rowsPerPageOptions={[15, 25, 50]}
            />
          </Box>
        </Box>
      )}

      {/* ========== EDIT USER MODAL ========== */}
      <Dialog
        open={!!editing}
        onClose={() => setEditing(null)}
        maxWidth="md"
        fullWidth
        slotProps={{
          paper: {
            sx: {
              borderRadius: 3.5,
              overflow: 'hidden',
              maxWidth: 680,
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
            },
          },
        }}
      >
        <Box
          sx={{
            background: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
            px: 3,
            py: 2.25,
            display: 'flex',
            alignItems: 'center',
            gap: 2,
          }}
        >
          <Box
            sx={{
              width: 42,
              height: 42,
              borderRadius: 2,
              bgcolor: 'rgba(255,255,255,0.18)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Edit sx={{ color: '#fff', fontSize: 22 }} />
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography sx={{ fontWeight: 700, color: '#fff', fontSize: '1.15rem', lineHeight: 1.2 }}>
              Edit user
            </Typography>
            <Typography sx={{ color: 'rgba(255,255,255,0.9)', fontSize: 13, mt: 0.25 }}>
              Update staff account profile, credentials, and permissions.
            </Typography>
          </Box>
          <IconButton
            onClick={() => setEditing(null)}
            size="small"
            aria-label="Close dialog"
            sx={{ color: '#fff', '&:hover': { bgcolor: 'rgba(255,255,255,0.18)' } }}
          >
            <Close fontSize="small" />
          </IconButton>
        </Box>

        <DialogContent sx={{ px: 3, py: 3, bgcolor: 'var(--card-bg, #ffffff)' }}>
          <Stack spacing={2.5}>
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  size="small"
                  label="Full name"
                  value={editing?.name || ''}
                  onChange={(e) =>
                    setEditing((u) => u && { ...u, name: e.target.value })
                  }
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      borderRadius: 2,
                      fontFamily: "'Poppins', sans-serif",
                      fontSize: 13.5,
                      bgcolor: 'var(--input-bg, #ffffff)',
                      '& fieldset': { borderColor: 'var(--border-color, #cbd5e1)' },
                      '&:hover fieldset': { borderColor: '#10b981' },
                      '&.Mui-focused fieldset': { borderColor: '#10b981', borderWidth: 1.5 },
                      '& .MuiInputBase-input': {
                        border: 'none !important',
                        background: 'transparent !important',
                        boxShadow: 'none !important',
                        outline: 'none !important',
                      },
                      '& input:-webkit-autofill': {
                        WebkitBoxShadow: '0 0 0 1000px #ffffff inset !important',
                        WebkitTextFillColor: 'inherit !important',
                      },
                    },
                    '& .MuiInputLabel-root': {
                      fontFamily: "'Poppins', sans-serif",
                      fontSize: 13.5,
                      '&.Mui-focused': { color: '#059669', fontWeight: 600 },
                    },
                  }}
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <Person sx={{ color: '#64748b', fontSize: 20 }} />
                        </InputAdornment>
                      ),
                    },
                    htmlInput: { autoComplete: 'off' },
                  }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <Person sx={{ color: '#64748b', fontSize: 20 }} />
                      </InputAdornment>
                    ),
                  }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  size="small"
                  label="Email"
                  type="email"
                  value={editing?.email || ''}
                  onChange={(e) =>
                    setEditing((u) => u && { ...u, email: e.target.value })
                  }
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      borderRadius: 2,
                      fontFamily: "'Poppins', sans-serif",
                      fontSize: 13.5,
                      bgcolor: 'var(--input-bg, #ffffff)',
                      '& fieldset': { borderColor: 'var(--border-color, #cbd5e1)' },
                      '&:hover fieldset': { borderColor: '#10b981' },
                      '&.Mui-focused fieldset': { borderColor: '#10b981', borderWidth: 1.5 },
                      '& .MuiInputBase-input': {
                        border: 'none !important',
                        background: 'transparent !important',
                        boxShadow: 'none !important',
                        outline: 'none !important',
                      },
                      '& input:-webkit-autofill': {
                        WebkitBoxShadow: '0 0 0 1000px #ffffff inset !important',
                        WebkitTextFillColor: 'inherit !important',
                      },
                    },
                    '& .MuiInputLabel-root': {
                      fontFamily: "'Poppins', sans-serif",
                      fontSize: 13.5,
                      '&.Mui-focused': { color: '#059669', fontWeight: 600 },
                    },
                  }}
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <Email sx={{ color: '#64748b', fontSize: 20 }} />
                        </InputAdornment>
                      ),
                    },
                    htmlInput: { autoComplete: 'off' },
                  }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <Email sx={{ color: '#64748b', fontSize: 20 }} />
                      </InputAdornment>
                    ),
                  }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  size="small"
                  label="Phone"
                  value={editing?.phone || ''}
                  onChange={(e) =>
                    setEditing((u) => u && { ...u, phone: e.target.value.replace(/\D/g, '').slice(0, 11) })
                  }
                  inputProps={{ maxLength: 11, pattern: '[0-9]*' }}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      borderRadius: 2,
                      fontFamily: "'Poppins', sans-serif",
                      fontSize: 13.5,
                      bgcolor: 'var(--input-bg, #ffffff)',
                      '& fieldset': { borderColor: 'var(--border-color, #cbd5e1)' },
                      '&:hover fieldset': { borderColor: '#10b981' },
                      '&.Mui-focused fieldset': { borderColor: '#10b981', borderWidth: 1.5 },
                      '& .MuiInputBase-input': {
                        border: 'none !important',
                        background: 'transparent !important',
                        boxShadow: 'none !important',
                        outline: 'none !important',
                      },
                      '& input:-webkit-autofill': {
                        WebkitBoxShadow: '0 0 0 1000px #ffffff inset !important',
                        WebkitTextFillColor: 'inherit !important',
                      },
                    },
                    '& .MuiInputLabel-root': {
                      fontFamily: "'Poppins', sans-serif",
                      fontSize: 13.5,
                      '&.Mui-focused': { color: '#059669', fontWeight: 600 },
                    },
                  }}
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <Phone sx={{ color: '#64748b', fontSize: 20 }} />
                        </InputAdornment>
                      ),
                    },
                    htmlInput: { maxLength: 11, pattern: '[0-9]*', autoComplete: 'off' },
                  }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <Phone sx={{ color: '#64748b', fontSize: 20 }} />
                      </InputAdornment>
                    ),
                  }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <FormControl
                  fullWidth
                  size="small"
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      borderRadius: 2,
                      fontFamily: "'Poppins', sans-serif",
                      fontSize: 13.5,
                      bgcolor: 'var(--input-bg, #ffffff)',
                      '& fieldset': { borderColor: 'var(--border-color, #cbd5e1)' },
                      '&:hover fieldset': { borderColor: '#10b981' },
                      '&.Mui-focused fieldset': { borderColor: '#10b981', borderWidth: 1.5 },
                    },
                    '& .MuiInputLabel-root': {
                      fontFamily: "'Poppins', sans-serif",
                      fontSize: 13.5,
                      '&.Mui-focused': { color: '#059669', fontWeight: 600 },
                    },
                  }}
                >
                  <InputLabel>Workstation Role</InputLabel>
                  <Select
                    label="Workstation Role"
                    value={editing?.workstation_role || 'intake_nurse'}
                    onChange={(e) =>
                      setEditing((u) => u && { ...u, workstation_role: e.target.value })
                    }
                    startAdornment={
                      <InputAdornment position="start">
                        <Shield sx={{ color: '#64748b', fontSize: 20 }} />
                      </InputAdornment>
                    }
                  >
                    <MenuItem value="intake_nurse">Intake Nurse (Day 0)</MenuItem>
                    <MenuItem value="follow_up_nurse">Follow-up Nurse (Day 3/7/28)</MenuItem>
                    <MenuItem value="solo_nurse">Solo Nurse (Both Queues)</MenuItem>
                    <MenuItem value="doctor">Doctor / Physician</MenuItem>
                    <MenuItem value="receptionist">Receptionist</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  size="small"
                  label="PRC License No."
                  value={editing?.professional_license_no || ''}
                  onChange={(e) =>
                    setEditing((u) => u && { ...u, professional_license_no: e.target.value })
                  }
                  inputProps={{ style: { fontFamily: 'monospace' } }}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      borderRadius: 2,
                      fontFamily: "'Poppins', sans-serif",
                      fontSize: 13.5,
                      bgcolor: 'var(--input-bg, #ffffff)',
                      '& fieldset': { borderColor: 'var(--border-color, #cbd5e1)' },
                      '&:hover fieldset': { borderColor: '#10b981' },
                      '&.Mui-focused fieldset': { borderColor: '#10b981', borderWidth: 1.5 },
                      '& .MuiInputBase-input': {
                        border: 'none !important',
                        background: 'transparent !important',
                        boxShadow: 'none !important',
                        outline: 'none !important',
                      },
                      '& input:-webkit-autofill': {
                        WebkitBoxShadow: '0 0 0 1000px #ffffff inset !important',
                        WebkitTextFillColor: 'inherit !important',
                      },
                    },
                    '& .MuiInputLabel-root': {
                      fontFamily: "'Poppins', sans-serif",
                      fontSize: 13.5,
                      '&.Mui-focused': { color: '#059669', fontWeight: 600 },
                    },
                  }}
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <Shield sx={{ color: '#64748b', fontSize: 20 }} />
                        </InputAdornment>
                      ),
                    },
                    htmlInput: { style: { fontFamily: 'monospace' }, autoComplete: 'off' },
                  }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <Shield sx={{ color: '#64748b', fontSize: 20 }} />
                      </InputAdornment>
                    ),
                  }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  size="small"
                  label="New Password"
                  type={showEditPassword ? 'text' : 'password'}
                  value={editing?.password || ''}
                  onChange={(e) =>
                    setEditing((u) => u && { ...u, password: e.target.value })
                  }
                  helperText="Leave blank to keep current password"
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      borderRadius: 2,
                      fontFamily: "'Poppins', sans-serif",
                      fontSize: 13.5,
                      bgcolor: 'var(--input-bg, #ffffff)',
                      '& fieldset': { borderColor: 'var(--border-color, #cbd5e1)' },
                      '&:hover fieldset': { borderColor: '#10b981' },
                      '&.Mui-focused fieldset': { borderColor: '#10b981', borderWidth: 1.5 },
                      '& .MuiInputBase-input': {
                        border: 'none !important',
                        background: 'transparent !important',
                        boxShadow: 'none !important',
                        outline: 'none !important',
                      },
                      '& input:-webkit-autofill': {
                        WebkitBoxShadow: '0 0 0 1000px #ffffff inset !important',
                        WebkitTextFillColor: 'inherit !important',
                      },
                    },
                    '& .MuiInputLabel-root': {
                      fontFamily: "'Poppins', sans-serif",
                      fontSize: 13.5,
                      '&.Mui-focused': { color: '#059669', fontWeight: 600 },
                    },
                  }}
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <Lock sx={{ color: '#64748b', fontSize: 20 }} />
                        </InputAdornment>
                      ),
                      endAdornment: (
                        <InputAdornment position="end">
                          <IconButton
                            aria-label="toggle password visibility"
                            onClick={() => setShowEditPassword(!showEditPassword)}
                            edge="end"
                            size="small"
                            sx={{ color: '#64748b' }}
                          >
                            {showEditPassword ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                          </IconButton>
                        </InputAdornment>
                      ),
                    },
                    htmlInput: { autoComplete: 'new-password' },
                  }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <Lock sx={{ color: '#64748b', fontSize: 20 }} />
                      </InputAdornment>
                    ),
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton
                          aria-label="toggle password visibility"
                          onClick={() => setShowEditPassword(!showEditPassword)}
                          edge="end"
                          size="small"
                          sx={{ color: '#64748b' }}
                        >
                          {showEditPassword ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  }}
                />
              </Grid>
              <Grid size={{ xs: 12 }}>
                <SignatureUpload key={editing?.id} staffName={editing?.name || ''}
                  userId={editing?.id} existingPath={editing?.signature_path}
                  value={editing?.signature_data} removed={editing?.remove_signature}
                  onChange={(data, removed) => setEditing(u => u && { ...u, signature_data: data, remove_signature: removed })} />
              </Grid>
            </Grid>
            
            <Box
              sx={{
                p: 1.5,
                borderRadius: 2,
                bgcolor: 'var(--bg-subtle, #f8fafc)',
                border: '1px solid var(--border-color, #e2e8f0)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <Box>
                <Typography sx={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary, #1e293b)' }}>
                  Account Status
                </Typography>
                <Typography sx={{ fontSize: 12, color: 'var(--text-secondary, #64748b)' }}>
                  {editing?.is_active ? 'Active — User has full workstation access' : 'Inactive — User account is deactivated'}
                </Typography>
              </Box>
              <FormControlLabel
                sx={{ m: 0 }}
                control={
                  <Switch
                    checked={editing?.is_active ?? true}
                    onChange={(e) =>
                      setEditing((u) => u && { ...u, is_active: e.target.checked })
                    }
                    color="success"
                  />
                }
                label={
                  <Stack direction="row" alignItems="center" gap={0.5}>
                    <CheckCircle fontSize="small" color={editing?.is_active ? 'success' : 'disabled'} />
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {editing?.is_active ? 'Active' : 'Inactive'}
                    </Typography>
                  </Stack>
                }
              />
            </Box>
          </Stack>
        </DialogContent>
        <DialogActions
          sx={{
            px: 3,
            py: 2,
            borderTop: '1px solid var(--border-color, #e2e8f0)',
            bgcolor: 'var(--bg-subtle, #f8fafc)',
            gap: 1,
          }}
        >
          <AppButton variant="secondary" onClick={() => setEditing(null)}>
            Cancel
          </AppButton>
          <AppButton onClick={() => setConfirmSave(true)}>Save changes</AppButton>
        </DialogActions>
      {/* Confirmation for edit save */}
      {confirmSave && editing && (
        <ConfirmationDialog
          variant="confirm"
          title="Save user changes"
          message={
            <>
              Save changes for <strong>{editing.name}</strong>?
            </>
          }
          confirmLabel="Yes, save changes"
          cancelLabel="Go back"
          onConfirm={() => {
            setConfirmSave(false);
            save();
          }}
          onCancel={() => setConfirmSave(false)}
        />
      )}
      </Dialog>

      {/* ========== CREATE USER MODAL ========== */}
      <Dialog
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        maxWidth="md"
        fullWidth
        slotProps={{
          paper: {
            sx: {
              borderRadius: 3.5,
              overflow: 'hidden',
              maxWidth: 680,
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
            },
          },
        }}
      >
        <Box
          sx={{
            background: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
            px: 3,
            py: 2.25,
            display: 'flex',
            alignItems: 'center',
            gap: 2,
          }}
        >
          <Box
            sx={{
              width: 42,
              height: 42,
              borderRadius: 2,
              bgcolor: 'rgba(255,255,255,0.18)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Add sx={{ color: '#fff', fontSize: 24 }} />
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography sx={{ fontWeight: 700, color: '#fff', fontSize: '1.15rem', lineHeight: 1.2 }}>
              Add new user
            </Typography>
            <Typography sx={{ color: 'rgba(255,255,255,0.9)', fontSize: 13, mt: 0.25 }}>
              Create a new staff account and assign workstation permissions.
            </Typography>
          </Box>
          <IconButton
            onClick={() => setCreateModalOpen(false)}
            size="small"
            aria-label="Close dialog"
            sx={{ color: '#fff', '&:hover': { bgcolor: 'rgba(255,255,255,0.18)' } }}
          >
            <Close fontSize="small" />
          </IconButton>
        </Box>

        <DialogContent sx={{ px: 3, py: 3, bgcolor: 'var(--card-bg, #ffffff)' }}>
          <Stack spacing={2.5}>
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  required
                  size="small"
                  label="Full name"
                  value={newUser.name}
                  onChange={(e) =>
                    setNewUser((u) => ({ ...u, name: e.target.value }))
                  }
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      borderRadius: '9999px',
                      fontFamily: "'Poppins', sans-serif",
                      fontSize: 13.5,
                      bgcolor: 'var(--input-bg, #ffffff)',
                      '& fieldset': { borderColor: 'var(--border-color, #cbd5e1)' },
                      '&:hover fieldset': { borderColor: '#10b981' },
                      '&.Mui-focused fieldset': { borderColor: '#10b981', borderWidth: 1.5 },
                      '& .MuiInputBase-input': {
                        border: 'none !important',
                        background: 'transparent !important',
                        boxShadow: 'none !important',
                        outline: 'none !important',
                      },
                      '& input:-webkit-autofill': {
                        WebkitBoxShadow: '0 0 0 1000px #ffffff inset !important',
                        WebkitTextFillColor: 'inherit !important',
                      },
                    },
                    '& .MuiInputLabel-root': {
                      fontFamily: "'Poppins', sans-serif",
                      fontSize: 13.5,
                      '&.Mui-focused': { color: '#059669', fontWeight: 600 },
                    },
                  }}
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <Person sx={{ color: '#64748b', fontSize: 20 }} />
                        </InputAdornment>
                      ),
                    },
                    htmlInput: { autoComplete: 'off' },
                  }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <Person sx={{ color: '#64748b', fontSize: 20 }} />
                      </InputAdornment>
                    ),
                  }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  required
                  size="small"
                  label="Email"
                  type="email"
                  value={newUser.email}
                  onChange={(e) =>
                    setNewUser((u) => ({ ...u, email: e.target.value }))
                  }
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      borderRadius: '9999px',
                      fontFamily: "'Poppins', sans-serif",
                      fontSize: 13.5,
                      bgcolor: 'var(--input-bg, #ffffff)',
                      '& fieldset': { borderColor: 'var(--border-color, #cbd5e1)' },
                      '&:hover fieldset': { borderColor: '#10b981' },
                      '&.Mui-focused fieldset': { borderColor: '#10b981', borderWidth: 1.5 },
                      '& .MuiInputBase-input': {
                        border: 'none !important',
                        background: 'transparent !important',
                        boxShadow: 'none !important',
                        outline: 'none !important',
                      },
                      '& input:-webkit-autofill': {
                        WebkitBoxShadow: '0 0 0 1000px #ffffff inset !important',
                        WebkitTextFillColor: 'inherit !important',
                      },
                    },
                    '& .MuiInputLabel-root': {
                      fontFamily: "'Poppins', sans-serif",
                      fontSize: 13.5,
                      '&.Mui-focused': { color: '#059669', fontWeight: 600 },
                    },
                  }}
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <Email sx={{ color: '#64748b', fontSize: 20 }} />
                        </InputAdornment>
                      ),
                    },
                    htmlInput: { autoComplete: 'off' },
                  }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <Email sx={{ color: '#64748b', fontSize: 20 }} />
                      </InputAdornment>
                    ),
                  }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  size="small"
                  label="Phone"
                  value={newUser.phone}
                  onChange={(e) =>
                    setNewUser((u) => ({ ...u, phone: e.target.value.replace(/\D/g, '').slice(0, 11) }))
                  }
                  inputProps={{ maxLength: 11, pattern: '[0-9]*' }}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      borderRadius: '9999px',
                      fontFamily: "'Poppins', sans-serif",
                      fontSize: 13.5,
                      bgcolor: 'var(--input-bg, #ffffff)',
                      '& fieldset': { borderColor: 'var(--border-color, #cbd5e1)' },
                      '&:hover fieldset': { borderColor: '#10b981' },
                      '&.Mui-focused fieldset': { borderColor: '#10b981', borderWidth: 1.5 },
                      '& .MuiInputBase-input': {
                        border: 'none !important',
                        background: 'transparent !important',
                        boxShadow: 'none !important',
                        outline: 'none !important',
                      },
                      '& input:-webkit-autofill': {
                        WebkitBoxShadow: '0 0 0 1000px #ffffff inset !important',
                        WebkitTextFillColor: 'inherit !important',
                      },
                    },
                    '& .MuiInputLabel-root': {
                      fontFamily: "'Poppins', sans-serif",
                      fontSize: 13.5,
                      '&.Mui-focused': { color: '#059669', fontWeight: 600 },
                    },
                  }}
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <Phone sx={{ color: '#64748b', fontSize: 20 }} />
                        </InputAdornment>
                      ),
                    },
                    htmlInput: { maxLength: 11, pattern: '[0-9]*', autoComplete: 'off' },
                  }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <Phone sx={{ color: '#64748b', fontSize: 20 }} />
                      </InputAdornment>
                    ),
                  }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <FormControl
                  fullWidth
                  size="small"
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      borderRadius: '9999px',
                      fontFamily: "'Poppins', sans-serif",
                      fontSize: 13.5,
                      bgcolor: 'var(--input-bg, #ffffff)',
                      '& fieldset': { borderColor: 'var(--border-color, #cbd5e1)' },
                      '&:hover fieldset': { borderColor: '#10b981' },
                      '&.Mui-focused fieldset': { borderColor: '#10b981', borderWidth: 1.5 },
                    },
                    '& .MuiInputLabel-root': {
                      fontFamily: "'Poppins', sans-serif",
                      fontSize: 13.5,
                      '&.Mui-focused': { color: '#059669', fontWeight: 600 },
                    },
                  }}
                >
                  <InputLabel>Workstation Role</InputLabel>
                  <Select
                    label="Workstation Role"
                    value={newUser.workstation_role}
                    onChange={(e) =>
                      setNewUser((u) => ({ ...u, workstation_role: e.target.value }))
                    }
                    startAdornment={
                      <InputAdornment position="start">
                        <Shield sx={{ color: '#64748b', fontSize: 20 }} />
                      </InputAdornment>
                    }
                  >
                    <MenuItem value="intake_nurse">Intake Nurse (Day 0)</MenuItem>
                    <MenuItem value="follow_up_nurse">Follow-up Nurse (Day 3/7/28)</MenuItem>
                    <MenuItem value="solo_nurse">Solo Nurse (Both Queues)</MenuItem>
                    <MenuItem value="doctor">Doctor / Physician</MenuItem>
                    <MenuItem value="receptionist">Receptionist</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  size="small"
                  label="PRC License No."
                  value={newUser.professional_license_no || ''}
                  onChange={(e) =>
                    setNewUser((u) => ({ ...u, professional_license_no: e.target.value }))
                  }
                  inputProps={{ style: { fontFamily: 'monospace' } }}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      borderRadius: '9999px',
                      fontFamily: "'Poppins', sans-serif",
                      fontSize: 13.5,
                      bgcolor: 'var(--input-bg, #ffffff)',
                      '& fieldset': { borderColor: 'var(--border-color, #cbd5e1)' },
                      '&:hover fieldset': { borderColor: '#10b981' },
                      '&.Mui-focused fieldset': { borderColor: '#10b981', borderWidth: 1.5 },
                      '& .MuiInputBase-input': {
                        border: 'none !important',
                        background: 'transparent !important',
                        boxShadow: 'none !important',
                        outline: 'none !important',
                      },
                      '& input:-webkit-autofill': {
                        WebkitBoxShadow: '0 0 0 1000px #ffffff inset !important',
                        WebkitTextFillColor: 'inherit !important',
                      },
                    },
                    '& .MuiInputLabel-root': {
                      fontFamily: "'Poppins', sans-serif",
                      fontSize: 13.5,
                      '&.Mui-focused': { color: '#059669', fontWeight: 600 },
                    },
                  }}
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <Shield sx={{ color: '#64748b', fontSize: 20 }} />
                        </InputAdornment>
                      ),
                    },
                    htmlInput: { style: { fontFamily: 'monospace' }, autoComplete: 'off' },
                  }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <Shield sx={{ color: '#64748b', fontSize: 20 }} />
                      </InputAdornment>
                    ),
                  }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  required
                  size="small"
                  label="Password"
                  type={showNewUserPassword ? 'text' : 'password'}
                  value={newUser.password || ''}
                  onChange={(e) =>
                    setNewUser((u) => ({ ...u, password: e.target.value }))
                  }
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      borderRadius: '9999px',
                      fontFamily: "'Poppins', sans-serif",
                      fontSize: 13.5,
                      bgcolor: 'var(--input-bg, #ffffff)',
                      '& fieldset': { borderColor: 'var(--border-color, #cbd5e1)' },
                      '&:hover fieldset': { borderColor: '#10b981' },
                      '&.Mui-focused fieldset': { borderColor: '#10b981', borderWidth: 1.5 },
                      '& .MuiInputBase-input': {
                        border: 'none !important',
                        background: 'transparent !important',
                        boxShadow: 'none !important',
                        outline: 'none !important',
                      },
                      '& input:-webkit-autofill': {
                        WebkitBoxShadow: '0 0 0 1000px #ffffff inset !important',
                        WebkitTextFillColor: 'inherit !important',
                      },
                    },
                    '& .MuiInputLabel-root': {
                      fontFamily: "'Poppins', sans-serif",
                      fontSize: 13.5,
                      '&.Mui-focused': { color: '#059669', fontWeight: 600 },
                    },
                  }}
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <Lock sx={{ color: '#64748b', fontSize: 20 }} />
                        </InputAdornment>
                      ),
                      endAdornment: (
                        <InputAdornment position="end">
                          <IconButton
                            aria-label="toggle password visibility"
                            onClick={() => setShowNewUserPassword(!showNewUserPassword)}
                            edge="end"
                            size="small"
                            sx={{ color: '#64748b' }}
                          >
                            {showNewUserPassword ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                          </IconButton>
                        </InputAdornment>
                      ),
                    },
                    htmlInput: { autoComplete: 'new-password' },
                  }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <Lock sx={{ color: '#64748b', fontSize: 20 }} />
                      </InputAdornment>
                    ),
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton
                          aria-label="toggle password visibility"
                          onClick={() => setShowNewUserPassword(!showNewUserPassword)}
                          edge="end"
                          size="small"
                          sx={{ color: '#64748b' }}
                        >
                          {showNewUserPassword ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  }}
                />
              </Grid>
              <Grid size={{ xs: 12 }}>
                <SignatureUpload staffName={newUser.name} value={newUser.signature_data}
                  onChange={data => setNewUser(u => ({ ...u, signature_data: data }))} />
              </Grid>
              <Grid size={{ xs: 12 }}>
                <Alert
                  severity="info"
                  sx={{
                    fontSize: 12.5,
                    borderRadius: 2,
                    bgcolor: 'rgba(2, 132, 199, 0.08)',
                    border: '1px solid rgba(2, 132, 199, 0.2)',
                    color: '#0369a1',
                    '& .MuiAlert-icon': { color: '#0284c7', fontSize: 20 },
                  }}
                >
                  Electronic signatures are optional. Staff identity and administration time are recorded even without a signature.
                </Alert>
              </Grid>
            </Grid>
            
            <Box
              sx={{
                p: 1.5,
                borderRadius: 2,
                bgcolor: 'var(--bg-subtle, #f8fafc)',
                border: '1px solid var(--border-color, #e2e8f0)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <Box>
                <Typography sx={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary, #1e293b)' }}>
                  Account Status
                </Typography>
                <Typography sx={{ fontSize: 12, color: 'var(--text-secondary, #64748b)' }}>
                  {newUser.is_active ? 'Active — User can log in and perform duties' : 'Inactive — User login will be disabled'}
                </Typography>
              </Box>
              <FormControlLabel
                sx={{ m: 0 }}
                control={
                  <Switch
                    checked={newUser.is_active}
                    onChange={(e) =>
                      setNewUser((u) => ({ ...u, is_active: e.target.checked }))
                    }
                    color="success"
                  />
                }
                label={
                  <Stack direction="row" alignItems="center" gap={0.5}>
                    <CheckCircle fontSize="small" color={newUser.is_active ? 'success' : 'disabled'} />
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {newUser.is_active ? 'Active' : 'Inactive'}
                    </Typography>
                  </Stack>
                }
              />
            </Box>
          </Stack>
        </DialogContent>
        <DialogActions
          sx={{
            px: 3,
            py: 2,
            borderTop: '1px solid var(--border-color, #e2e8f0)',
            bgcolor: 'var(--bg-subtle, #f8fafc)',
            gap: 1,
          }}
        >
          <AppButton
            variant="secondary"
            onClick={() => setCreateModalOpen(false)}
            disabled={creating}
          >
            Cancel
          </AppButton>
          <AppButton
            onClick={createUser}
            disabled={!newUser.name || !newUser.email || !newUser.password || creating}
          >
            {creating ? 'Creating…' : 'Create user'}
          </AppButton>
        </DialogActions>
      </Dialog>

      {/* Toggle (activate/deactivate) confirmation */}
      {toggleTarget && (
        <ConfirmationDialog
          variant={toggleTarget.is_active ? 'danger' : 'success'}
          title={`${toggleTarget.is_active ? 'Deactivate' : 'Activate'} user`}
          message={
            <>
              Are you sure you want to {toggleTarget.is_active ? 'deactivate' : 'activate'}{' '}
              <strong>{toggleTarget.name}</strong>?
            </>
          }
          confirmLabel={`Yes, ${toggleTarget.is_active ? 'deactivate' : 'activate'}`}
          cancelLabel="Cancel"
          onConfirm={() => {
            toggle(toggleTarget);
            setToggleTarget(null);
          }}
          onCancel={() => setToggleTarget(null)}
        />
      )}

      {/* ========== INVITE STAFF MODAL ========== */}
      <Dialog
        open={inviteModalOpen}
        onClose={() => {
          setInviteModalOpen(false);
          setInviteLink('');
          setInviteData({ email: '', workstation_role: 'intake_nurse' });
        }}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Email color="primary" />
          Invite Staff via Email
        </DialogTitle>
        <DialogContent dividers>
          {!inviteLink ? (
            <Stack spacing={3} sx={{ pt: 1 }}>
              <Alert severity="info" sx={{ fontSize: '13px' }}>
                An invitation email will be sent with a secure link. The staff member can create their own account and set their password.
              </Alert>
              <TextField
                fullWidth
                required
                label="Email Address"
                type="email"
                value={inviteData.email}
                onChange={(e) => setInviteData((d) => ({ ...d, email: e.target.value }))}
                placeholder="staff@example.com"
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <Email color="action" />
                    </InputAdornment>
                  ),
                }}
              />
              <FormControl fullWidth>
                <InputLabel>Workstation Role</InputLabel>
                <Select
                  label="Workstation Role"
                  value={inviteData.workstation_role}
                  onChange={(e) => setInviteData((d) => ({ ...d, workstation_role: e.target.value }))}
                  startAdornment={
                    <InputAdornment position="start">
                      <Shield color="action" />
                    </InputAdornment>
                  }
                >
                  <MenuItem value="intake_nurse">Intake Nurse (Day 0)</MenuItem>
                  <MenuItem value="follow_up_nurse">Follow-up Nurse (Day 3/7/28)</MenuItem>
                  <MenuItem value="solo_nurse">Solo Nurse (Both Queues)</MenuItem>
                  <MenuItem value="doctor">Doctor / Physician</MenuItem>
                  <MenuItem value="receptionist">Receptionist</MenuItem>
                </Select>
              </FormControl>
            </Stack>
          ) : (
            <Stack spacing={2} sx={{ pt: 1 }}>
              <Alert severity="success">
                Invitation sent successfully! The staff member will receive an email with a secure link.
              </Alert>
              <Box sx={{ p: 2, bgcolor: '#f9fafb', borderRadius: 1, border: '1px solid #e5e7eb' }}>
                <Typography variant="body2" sx={{ color: '#6b7280', mb: 1 }}>
                  Invitation Link (for reference):
                </Typography>
                <Typography 
                  variant="body2" 
                  sx={{ 
                    wordBreak: 'break-all', 
                    fontSize: '11px',
                    fontFamily: 'monospace',
                    color: '#059669'
                  }}
                >
                  {inviteLink}
                </Typography>
              </Box>
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          {!inviteLink ? (
            <>
              <AppButton
                variant="secondary"
                onClick={() => setInviteModalOpen(false)}
                disabled={inviting}
              >
                Cancel
              </AppButton>
              <AppButton
                onClick={sendInvitation}
                disabled={!inviteData.email || inviting}
                startIcon={<Email fontSize="small" />}
              >
                {inviting ? 'Sending…' : 'Send Invitation'}
              </AppButton>
            </>
          ) : (
            <AppButton
              onClick={() => {
                setInviteModalOpen(false);
                setInviteLink('');
                setInviteData({ email: '', workstation_role: 'intake_nurse' });
              }}
            >
              Close
            </AppButton>
          )}
        </DialogActions>
      </Dialog>

      {/* Toggle patient account confirmation */}
      {togglePatientTarget && (
        <ConfirmationDialog
          variant={togglePatientTarget.is_active ? 'danger' : 'success'}
          title={`${togglePatientTarget.is_active ? 'Deactivate' : 'Activate'} patient account`}
          message={
            <>
              Are you sure you want to {togglePatientTarget.is_active ? 'deactivate' : 'activate'}{' '}
              <strong>{togglePatientTarget.name}</strong>'s patient account?
            </>
          }
          confirmLabel={`Yes, ${togglePatientTarget.is_active ? 'deactivate' : 'activate'}`}
          cancelLabel="Cancel"
          onConfirm={() => {
            togglePatientAccount(togglePatientTarget);
            setTogglePatientTarget(null);
          }}
          onCancel={() => setTogglePatientTarget(null)}
        />
      )}

      {/* ========== PRE-REGISTERED PROFILES MODAL ========== */}
      <Dialog
        open={!!viewingProfilesAccount}
        onClose={() => setViewingProfilesAccount(null)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pb: 1.5, borderBottom: '1px solid #f1f5f9' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
            <Box sx={{ p: 0.75, borderRadius: 1.5, bgcolor: '#f0fdf4', color: '#047857', display: 'flex' }}>
              <HugeiconsIcon icon={UserMultiple02Icon} size={22} />
            </Box>
            <Box>
              <Typography variant="h6" sx={{ fontWeight: 700, fontSize: '16px', color: '#0f172a' }}>
                Pre-Registered Profiles & Household
              </Typography>
              <Typography variant="caption" sx={{ color: '#64748b' }}>
                Account Owner: <strong>{viewingProfilesAccount?.name}</strong> ({viewingProfilesAccount?.email})
              </Typography>
            </Box>
          </Box>
        </DialogTitle>
        <DialogContent sx={{ p: 2.5, bgcolor: '#f8fafc' }}>
          {(!viewingProfilesAccount?.patients || viewingProfilesAccount.patients.length === 0) ? (
            <Box sx={{ p: 4, textAlign: 'center', color: '#64748b' }}>
              <HugeiconsIcon icon={SmartPhone01Icon} size={36} />
              <Typography sx={{ fontSize: 14, mt: 1 }}>No patient profiles registered under this mobile account yet.</Typography>
            </Box>
          ) : (
            <Stack spacing={2}>
              {viewingProfilesAccount.patients.map((p) => {
                const targetPatientId = p.patient_id || p.id;
                const relationshipUpper = (p.relationship || 'SELF').toUpperCase();
                const relationshipBg =
                  relationshipUpper === 'SELF' ? '#e0e7ff' :
                  relationshipUpper === 'CHILD' ? '#fce7f3' :
                  relationshipUpper === 'SPOUSE' ? '#fef3c7' : '#f1f5f9';
                const relationshipColor =
                  relationshipUpper === 'SELF' ? '#3730a3' :
                  relationshipUpper === 'CHILD' ? '#9d174d' :
                  relationshipUpper === 'SPOUSE' ? '#92400e' : '#475569';

                return (
                  <Box
                    key={`linked-patient-${targetPatientId}`}
                    sx={{
                      p: 2.25,
                      borderRadius: '12px',
                      border: '1px solid var(--border-glow, #e2e8f0)',
                      bgcolor: 'var(--card-bg-solid, #ffffff)',
                      boxShadow: 'var(--shadow, 0 1px 3px rgba(0,0,0,0.04))',
                      display: 'flex',
                      flexDirection: { xs: 'column', md: 'row' },
                      justifyContent: 'space-between',
                      alignItems: { xs: 'flex-start', md: 'center' },
                      gap: 2,
                    }}
                  >
                    <Box sx={{ flex: 1 }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 0.75 }}>
                        <Typography sx={{ fontWeight: 700, fontSize: 15, color: 'var(--text-h, #0f172a)' }}>
                          {[p.first_name, p.middle_name, p.last_name].filter(Boolean).join(' ')}
                        </Typography>
                        <Chip
                          size="small"
                          label={relationshipUpper}
                          sx={{ fontSize: '10.5px', height: '22px', fontWeight: 700, bgcolor: relationshipBg, color: relationshipColor }}
                        />
                        {p.has_active_case ? (
                          <Chip
                            size="small"
                            icon={<HugeiconsIcon icon={Medicine01Icon} size={13} />}
                            label={p.case_summary ? `In Treatment · ${p.case_summary.category} (${p.case_summary.animal})` : 'In Treatment'}
                            sx={{ fontSize: '11px', height: '22px', fontWeight: 700, bgcolor: '#dcfce7', color: '#166534' }}
                          />
                        ) : (
                          <Chip
                            size="small"
                            icon={<HugeiconsIcon icon={SmartPhone01Icon} size={13} />}
                            label="Pre-Registered (Awaiting Intake)"
                            sx={{ fontSize: '11px', height: '22px', fontWeight: 700, bgcolor: '#fef3c7', color: '#92400e' }}
                          />
                        )}
                      </Box>

                      <Grid container spacing={1} sx={{ mt: 0.5 }}>
                        <Grid item xs={12} sm={6}>
                          <Typography sx={{ fontSize: 12, color: 'var(--text-secondary, #64748b)' }}>
                            Patient No: <strong style={{ color: 'var(--text-primary, #0f172a)' }}>{p.patient_number || 'Pending Assignment'}</strong>
                          </Typography>
                          <Typography sx={{ fontSize: 12, color: 'var(--text-secondary, #64748b)' }}>
                            Gender & Age: <strong style={{ color: 'var(--text-primary, #0f172a)' }}>{p.gender} {p.age ? `(${p.age}y)` : ''}</strong> · DOB: {p.date_of_birth ? new Date(p.date_of_birth).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}
                          </Typography>
                          {p.contact_number && (
                            <Typography sx={{ fontSize: 12, color: 'var(--text-secondary, #64748b)' }}>
                              Contact: <strong style={{ color: 'var(--text-primary, #0f172a)' }}>{p.contact_number}</strong>
                            </Typography>
                          )}
                        </Grid>
                        <Grid item xs={12} sm={6}>
                          {p.address && (
                            <Typography sx={{ fontSize: 12, color: 'var(--text-secondary, #64748b)' }}>
                              Address: <strong style={{ color: 'var(--text-primary, #0f172a)' }}>{p.address}</strong>
                            </Typography>
                          )}
                          {p.emergency_contact_name && (
                            <Typography sx={{ fontSize: 12, color: 'var(--text-secondary, #64748b)' }}>
                              Emergency: <strong style={{ color: 'var(--text-primary, #0f172a)' }}>{p.emergency_contact_name}</strong> {p.emergency_contact_number ? `(${p.emergency_contact_number})` : ''}
                            </Typography>
                          )}
                          {p.next_appointment && (
                            <Typography sx={{ fontSize: 12, color: '#047857', fontWeight: 600 }}>
                              Next Appointment: {p.next_appointment.label} on {p.next_appointment.date}
                            </Typography>
                          )}
                        </Grid>
                      </Grid>
                    </Box>

                    <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', alignSelf: { xs: 'stretch', md: 'center' }, justifyContent: { xs: 'flex-end', md: 'flex-start' } }}>
                      <AppButton
                        size="small"
                        variant="outlined"
                        onClick={() => handleViewPatientDetails(targetPatientId)}
                        startIcon={<HugeiconsIcon icon={ViewIcon} size={14} />}
                      >
                        View Profile
                      </AppButton>
                      {!p.has_active_case && (
                        <AppButton
                          size="small"
                          variant="primary"
                          onClick={() => {
                            setViewingProfilesAccount(null);
                            navigate(`/patients?openId=${targetPatientId}&tab=pre_registered`);
                          }}
                          startIcon={<HugeiconsIcon icon={Stethoscope02Icon} size={14} />}
                        >
                          Start Bite Intake
                        </AppButton>
                      )}
                    </Box>
                  </Box>
                );
              })}
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 1.5, bgcolor: 'var(--card-bg-solid, #ffffff)', borderTop: '1px solid var(--border, #f1f5f9)' }}>
          <AppButton variant="secondary" onClick={() => setViewingProfilesAccount(null)}>
            Close
          </AppButton>
        </DialogActions>
      </Dialog>

      {/* Patient Details Modal */}
      <PatientDetailsModal
        open={showViewPatientModal}
        patient={selectedViewPatient}
        onClose={() => {
          setShowViewPatientModal(false);
          setSelectedViewPatient(null);
        }}
        onEdit={(patient) => {
          setShowViewPatientModal(false);
          navigate(`/patients?openId=${patient.patient_id || patient.id}`);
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

      {/* Snackbar */}
      <Snackbar
        open={!!notice}
        autoHideDuration={4000}
        onClose={() => setNotice('')}
      >
        <Alert
          severity="error"
          onClose={() => setNotice('')}
        >
          {notice}
        </Alert>
      </Snackbar>
    </Box>
  );
}
