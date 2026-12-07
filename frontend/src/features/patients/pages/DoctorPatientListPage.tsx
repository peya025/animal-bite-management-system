import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ROUTES } from '../../../shared/config/routes';
import { useClinicModuleConfig } from '../../../hooks/useClinicModuleConfig';
import { useAuth } from '../../../shared/contexts/AuthContext';
import { useEcho } from '../../../shared/hooks/useEcho';
import {
  Alert, Box, CircularProgress, Paper, Snackbar,
  Typography, Chip, IconButton, Tooltip, Select, MenuItem, FormControl, GlobalStyles,
} from '@mui/material';
import {
  Refresh as RefreshIcon,
  MedicalServices as ConsultationIcon,
} from '@mui/icons-material';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowUpRight01Icon } from '@hugeicons/core-free-icons';
import { DataTable, TablePager } from '../../../components/data-display';
import type { ColumnDef } from '../../../components/data-display';
import GeneralTreatmentForm from '../../consultations/components/GeneralTreatmentForm';
import PatientDetailsModal from '../components/PatientDetailsModal';
import ConfirmationDialog from '../../../components/feedback/ConfirmationDialog';
import api from '../../../shared/services/api';

interface Patient {
  patient_id: number;
  first_name: string;
  last_name: string;
  middle_name?: string;
  age: number;
  gender: string;
  contact_number?: string;
  address?: string;
  treatment_records?: any[];
  latest_consultation_record?: any;
}

export default function DoctorPatientListPage() {
  const navigate = useNavigate();
  const { user, clinic } = useAuth();
  const { echo, isConnected } = useEcho();
  const clinicId = clinic?.id ?? user?.clinic_id ?? null;
  const { isTriageModuleEnabled } = useClinicModuleConfig();
  const triageEnabled = isTriageModuleEnabled();
  const [tab, setTab] = useState<'today' | 'this_week' | 'all'>('today');
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(15);
  const [totalCount, setTotalCount] = useState(0);
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [showForm2, setShowForm2] = useState(false);
  const [showViewModal, setShowViewModal] = useState(false);
  const [successModal, setSuccessModal] = useState<{ open: boolean; title: string; message: string } | null>(null);

  const form2Entry = useMemo(() => {
    if (!selectedPatient) return null;
    return {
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
    };
  }, [selectedPatient]);

  const [snackbar, setSnackbar] = useState<{ open: boolean; message: string; severity: 'success' | 'error' }>({
    open: false, message: '', severity: 'success',
  });

  const toast = (message: string, severity: 'success' | 'error' = 'success') =>
    setSnackbar({ open: true, message, severity });

  const loadPatients = async () => {
    setLoading(true);
    try {
      const response = await api.get('/doctor/patients', {
        params: {
          tab,
          search: search || undefined,
          page: page + 1,
          per_page: rowsPerPage,
        },
      });
      setPatients(response.data.data || []);
      setTotalCount(response.data.total || 0);
    } catch (error: any) {
      toast(error.response?.data?.message || 'Failed to load patients', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPatients();
  }, [tab, page, rowsPerPage]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (page === 0) {
        loadPatients();
      } else {
        setPage(0);
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [search]);

  // Fallback polling loop (30s)
  useEffect(() => {
    const interval = setInterval(() => {
      if (!document.hidden) void loadPatients();
    }, 30_000);
    return () => clearInterval(interval);
  }, [tab, page, rowsPerPage, search]);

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
  }, [tab, page, rowsPerPage, search]);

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
      console.warn('[Echo] DoctorPatientListPage subscription warning:', err);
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

  const getLastConsultation = (patient: Patient) => {
    const record = patient.latest_consultation_record || patient.treatment_records?.[0];
    if (!record) return null;
    return record;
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
        <Box sx={{ display: 'flex', justifyContent: 'center' }}>
          <Box sx={{ display: 'inline-flex', alignItems: 'center', px: 1.25, py: 0.25, bgcolor: '#f3f4f6', border: '1px solid #e5e7eb', borderRadius: 1.5, fontSize: 12, fontWeight: 700, fontFamily: 'monospace', color: '#374151' }}>
            #{patient.patient_id}
          </Box>
        </Box>
      ),
    },
    {
      key: 'name',
      header: 'PATIENT NAME',
      render: (patient) => (
        <Box>
          <Typography sx={{ fontWeight: 600, fontSize: 14, color: 'var(--text-h)', lineHeight: 1.3 }}>
            {patient.last_name}, {patient.first_name} {patient.middle_name || ''}
          </Typography>
          <Typography sx={{ fontSize: 12, color: 'var(--text-secondary)', mt: 0.25 }}>
            {patient.age}y · {patient.gender}
          </Typography>
        </Box>
      ),
    },
    {
      key: 'last_consultation',
      header: 'LAST CONSULTATION',
      render: (patient) => {
        const record = getLastConsultation(patient);
        if (!record) {
          return <Typography sx={{ fontSize: 12, color: 'var(--text-secondary)' }}>No consultations</Typography>;
        }

        const date = record.consultation_date || record.treatment_date;
        return (
          <Box>
            <Typography sx={{ fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>
              {date ? new Date(date).toLocaleDateString() : 'N/A'}
            </Typography>
            {record.nature_of_visit && (
              <Chip
                label={record.nature_of_visit.replace('_', ' ')}
                size="small"
                sx={{ bgcolor: '#eff6ff', color: '#2563eb', fontSize: 10, fontWeight: 600, mt: 0.5, height: 18 }}
              />
            )}
          </Box>
        );
      },
    },
    {
      key: 'chief_complaint',
      header: 'CHIEF COMPLAINT',
      render: (patient) => {
        const record = getLastConsultation(patient);
        if (!record || !record.chief_complaints) {
          return <Typography sx={{ fontSize: 12, color: 'var(--text-secondary)' }}>—</Typography>;
        }

        const complaint = record.chief_complaints;
        const truncated = complaint.length > 50 ? complaint.substring(0, 50) + '...' : complaint;
        
        return (
          <Typography sx={{ fontSize: 13, color: 'var(--text)' }}>
            {truncated}
          </Typography>
        );
      },
    },
    {
      key: 'diagnosis',
      header: 'DIAGNOSIS',
      render: (patient) => {
        const record = getLastConsultation(patient);
        if (!record || !record.diagnosis) {
          return <Typography sx={{ fontSize: 12, color: 'var(--text-secondary)' }}>—</Typography>;
        }

        const diagnosis = record.diagnosis;
        const truncated = diagnosis.length > 50 ? diagnosis.substring(0, 50) + '...' : diagnosis;
        
        return (
          <Typography sx={{ fontSize: 13, color: 'var(--text)' }}>
            {truncated}
          </Typography>
        );
      },
    },
    {
      key: 'status',
      header: 'STATUS',
      align: 'center',
      render: (patient) => {
        const record = getLastConsultation(patient);
        const activeQueue = (patient as any).queues?.[0];
        const biteIncidents: any[] = (patient as any).bite_incidents || (patient as any).biteIncidents || [];
        const latestIncident = biteIncidents.length <= 1
          ? (biteIncidents[0] || null)
          : [...biteIncidents].sort((a: any, b: any) => {
              const epDiff = Number(b?.episode_number ?? 0) - Number(a?.episode_number ?? 0);
              if (epDiff !== 0) return epDiff;
              return Number(b?.bite_id ?? 0) - Number(a?.bite_id ?? 0);
            })[0];
        const isRecordForLatestEpisode = Boolean(
          record && (!latestIncident || !record.bite_id || Number(record.bite_id) === Number(latestIncident.bite_id))
        );

        const hasTodayConsultation = Boolean(
          isRecordForLatestEpisode && record && (
            (record.consultation_date && new Date(record.consultation_date).toDateString() === new Date().toDateString()) ||
            (record.created_at && new Date(record.created_at).toDateString() === new Date().toDateString())
          )
        );

        if (hasTodayConsultation || (patient as any).is_category1_no_treatment) {
          const isReferred = (patient as any).treatment_status === 'transferred_referred'
            || (patient as any).case_status === 'transferred_out'
            || (isRecordForLatestEpisode && (
              record?.outcome === 'Transferred/Referred'
              || (record?.referred_to && !String(record.referred_to).toLowerCase().includes('tagoloan rural health unit'))
            ));
          if (isReferred) {
            return <Box sx={{ display: 'flex', justifyContent: 'center' }}><Chip label="Transferred/Referred" size="small" sx={{ bgcolor: '#eff6ff', color: '#1d4ed8', fontSize: 11, fontWeight: 600 }} /></Box>;
          }
          if (activeQueue && activeQueue.visit_type === 'vaccination') {
            return <Box sx={{ display: 'flex', justifyContent: 'center' }}><Chip label="Referred to Treatment" size="small" sx={{ bgcolor: '#eff6ff', color: '#2563eb', fontSize: 11, fontWeight: 600 }} /></Box>;
          }
          if ((patient as any).is_category1_no_treatment) {
            return <Box sx={{ display: 'flex', justifyContent: 'center' }}><Chip label="Assessment Completed — No Treatment Required" size="small" sx={{ bgcolor: '#ecfdf5', color: '#059669', fontSize: 11, fontWeight: 600 }} /></Box>;
          }
          return <Box sx={{ display: 'flex', justifyContent: 'center' }}><Chip label="Consultation Done" size="small" sx={{ bgcolor: '#d1fae5', color: '#065f46', fontSize: 11, fontWeight: 600 }} /></Box>;
        }

        if (activeQueue) {
          if (activeQueue.status === 'waiting') {
            return <Box sx={{ display: 'flex', justifyContent: 'center' }}><Chip label={`Queue #${activeQueue.queue_number || ''} (Waiting)`} size="small" sx={{ bgcolor: '#d1fae5', color: '#065f46', fontSize: 11, fontWeight: 600 }} /></Box>;
          }
          if (['in_consultation', 'serving', 'called'].includes(activeQueue.status)) {
            return <Box sx={{ display: 'flex', justifyContent: 'center' }}><Chip label={`Queue #${activeQueue.queue_number || ''} (In Consultation)`} size="small" sx={{ bgcolor: '#eff6ff', color: '#2563eb', fontSize: 11, fontWeight: 600 }} /></Box>;
          }
          if (activeQueue.status === 'second_chance' || activeQueue.status === 'final_recall') {
            return <Box sx={{ display: 'flex', justifyContent: 'center' }}><Chip label={`Queue #${activeQueue.queue_number || ''} (Recall)`} size="small" sx={{ bgcolor: '#fef3c7', color: '#92400e', fontSize: 11, fontWeight: 600 }} /></Box>;
          }
          if (activeQueue.status === 'requires_checkin') {
            return <Box sx={{ display: 'flex', justifyContent: 'center' }}><Chip label={`Queue #${activeQueue.queue_number || ''} (Requires Check-In)`} size="small" sx={{ bgcolor: '#fee2e2', color: '#b91c1c', fontSize: 11, fontWeight: 600 }} /></Box>;
          }
          if (activeQueue.status === 'no_response') {
            return <Box sx={{ display: 'flex', justifyContent: 'center' }}><Chip label={`Queue #${activeQueue.queue_number || ''} (Called · No Response)`} size="small" sx={{ bgcolor: '#fef2f2', color: '#dc2626', fontSize: 11, fontWeight: 600 }} /></Box>;
          }
          if (activeQueue.status === 'absent') {
            return <Box sx={{ display: 'flex', justifyContent: 'center' }}><Chip label={`Queue #${activeQueue.queue_number || ''} (Absent)`} size="small" sx={{ bgcolor: '#fef2f2', color: '#dc2626', fontSize: 11, fontWeight: 600 }} /></Box>;
          }
        }

        if (!record) {
          return <Box sx={{ display: 'flex', justifyContent: 'center' }}><Chip label="Registered" size="small" sx={{ bgcolor: 'var(--bg-secondary)', color: 'var(--text-secondary)', fontSize: 11, fontWeight: 600 }} /></Box>;
        }

        const status = record.status || 'completed';
        const statusConfig: Record<string, { label: string; bg: string; color: string }> = {
          completed: { label: 'Completed', bg: '#d1fae5', color: '#065f46' },
          active: { label: 'Active', bg: '#eff6ff', color: '#2563eb' },
          follow_up: { label: 'Follow-up', bg: '#fef3c7', color: '#92400e' },
        };

        const cfg = statusConfig[status] || statusConfig.completed;
        return <Box sx={{ display: 'flex', justifyContent: 'center' }}><Chip label={cfg.label} size="small" sx={{ bgcolor: cfg.bg, color: cfg.color, fontSize: 11, fontWeight: 600 }} /></Box>;
      },
    },
    {
      key: 'actions',
      header: 'ACTIONS',
      align: 'center',
      render: (patient) => (
        <Box sx={{ display: 'flex', justifyContent: 'center' }}>
          <Tooltip title="View Patient Details & Forms">
            <button
              onClick={() => {
                setSelectedPatient(patient);
                setShowViewModal(true);
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '5px 13px',
                background: '#ecfdf5',
                border: '1px solid #a7f3d0',
                borderRadius: 8,
                color: '#059669',
                fontSize: 12.5,
                fontWeight: 600,
                cursor: 'pointer',
                fontFamily: 'inherit',
                transition: 'all 0.15s ease',
                boxShadow: '0 1px 2px rgba(16, 185, 129, 0.05)',
              }}
              onMouseEnter={e => {
                const el = e.currentTarget;
                el.style.background = '#d1fae5';
                el.style.borderColor = '#6ee7b7';
                el.style.color = '#047857';
              }}
              onMouseLeave={e => {
                const el = e.currentTarget;
                el.style.background = '#ecfdf5';
                el.style.borderColor = '#a7f3d0';
                el.style.color = '#059669';
              }}
            >
              View
              <HugeiconsIcon icon={ArrowUpRight01Icon} size={13} strokeWidth={2.2} />
            </button>
          </Tooltip>
        </Box>
      ),
    },
  ];

  return (
    <Box sx={{ px: 3 }}>
      <GlobalStyles styles={{
        '#doctor-filter-select, #doctor-filter-select ~ *': { fontFamily: "'Poppins', sans-serif !important" },
        '.doctor-filter-menu .MuiMenuItem-root': { fontFamily: "'Poppins', sans-serif !important", fontSize: '14px !important' },
      }} />
      {/* Header */}
      <Box sx={{ mb: 4, display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 2 }}>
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
            Doctor's Patient List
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
            <span style={{ color: '#6b7280' }}>Doctor Patients</span>
          </div>
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          {loading && <CircularProgress size={18} sx={{ color: '#10b981' }} />}
          <Tooltip title="Refresh">
            <IconButton onClick={loadPatients} disabled={loading}>
              <RefreshIcon />
            </IconButton>
          </Tooltip>
        </Box>
      </Box>

      {!triageEnabled && (
        <Alert severity="warning" sx={{ mb: 2.5, borderRadius: 2 }}>
          <strong>Triage Module is currently disabled for this clinic.</strong> New triage check-ins, Form 2 assessments, and bite case creation are disabled. Patient history and records remain available in read-only mode.
        </Alert>
      )}

      {/* Patient List */}
      <Paper elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 3, overflow: 'hidden', background: 'background.paper', p: 3 }}>
        {/* Search + Filter Row */}
        <Box sx={{ mb: 3, display: 'flex', alignItems: 'center', gap: 2 }}>
          <input
            type="text"
            placeholder="Search by name or patient number..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              flex: 1,
              padding: '10px 16px',
              border: '1px solid var(--input-border)',
              borderRadius: '8px',
              fontSize: '14px',
              fontFamily: 'inherit',
              background: 'var(--input-bg)',
              color: 'var(--input-text)',
            }}
          />
          <FormControl size="small" sx={{ minWidth: 200 }}>
            <Select
              value={tab}
              onChange={(e) => { setTab(e.target.value as 'today' | 'this_week' | 'all'); setPage(0); }}
              inputProps={{ id: 'doctor-filter-select' }}
              renderValue={(val) => (
                <span style={{ fontFamily: "'Poppins', sans-serif", fontSize: '14px' }}>
                  {val === 'today' ? "Today's Consultations" : val === 'this_week' ? 'This Week' : 'All Patients'}
                </span>
              )}

              sx={{
                borderRadius: '8px',
                bgcolor: 'var(--input-bg)',
                color: 'var(--input-text)',
                '& .MuiOutlinedInput-notchedOutline': { borderColor: 'var(--input-border)' },
              }}
            >
              <MenuItem value="today" sx={{ fontFamily: "'Poppins', sans-serif", fontSize: '14px' }}>Today's Consultations</MenuItem>
              <MenuItem value="this_week" sx={{ fontFamily: "'Poppins', sans-serif", fontSize: '14px' }}>This Week</MenuItem>
              <MenuItem value="all" sx={{ fontFamily: "'Poppins', sans-serif", fontSize: '14px' }}>All Patients</MenuItem>
            </Select>
          </FormControl>
        </Box>

        <DataTable
          columns={columns}
          rows={patients}
          loading={loading}
          skeletonRows={rowsPerPage}
          rowKey={(p) => p.patient_id}
          emptyIcon={<ConsultationIcon sx={{ fontSize: 36, color: 'var(--text-secondary)' }} />}
          emptyTitle="No patients found"
          emptySubtitle={tab === 'today' ? 'No consultations today' : 'Try adjusting your filters'}
        />

        <TablePager
          count={totalCount}
          page={page}
          rowsPerPage={rowsPerPage}
          onPageChange={setPage}
          onRowsPerPageChange={(n) => { setRowsPerPage(n); setPage(0); }}
        />
      </Paper>

      {/* Form 2 Modal */}
      {showForm2 && selectedPatient && form2Entry && (
        <GeneralTreatmentForm
          open={showForm2}
          entry={form2Entry}
          onClose={() => {
            setShowForm2(false);
            setSelectedPatient(null);
          }}
          onSave={() => {
            setSuccessModal({
              open: true,
              title: 'Treatment Record Saved',
              message: 'General treatment consultation record has been saved successfully.',
            });
            loadPatients();
            setShowForm2(false);
            setSelectedPatient(null);
          }}
        />
      )}

      {/* Patient Details / Forms 1-3 View Modal */}
      {showViewModal && selectedPatient && (
        <PatientDetailsModal
          open={showViewModal}
          patient={selectedPatient as any}
          onClose={() => {
            setShowViewModal(false);
            setSelectedPatient(null);
          }}
          onPatientUpdated={() => {
            loadPatients();
          }}
        />
      )}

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

