import { useState, useEffect, useCallback } from 'react';
import {
  Box, Chip, Paper, Tab, Tabs, Typography, CircularProgress,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  IconButton, Tooltip, Snackbar, Alert, TextField, InputAdornment,
} from '@mui/material';
import {
  Schedule as ScheduleIcon,
  Warning as WarningIcon,
  CheckCircle as CheckIcon,
  Visibility as ViewIcon,
  LocalHospital as DoseIcon,
  Search as SearchIcon,
} from '@mui/icons-material';
import api from '../../../shared/services/api';
import StatCard from '../../../components/common/StatCard/StatCard';
import {
  getCurrentEpisodeTreatmentRecord,
  getLatestBiteIncident,
  isBoosterEpisode,
  type Station2BiteIncident,
} from '../../patients/utils/station2FollowUpRouting';

// ─── Types ────────────────────────────────────────────────────

interface PatientRow {
  patient_id: number;
  patient_number: string;
  first_name: string;
  middle_name?: string;
  last_name: string;
  age?: number;
  bite_incidents?: Station2BiteIncident[];
  biteIncidents?: Station2BiteIncident[];
  latest_treatment_record?: { bite_id?: number | null; dose_number: number | null; treatment_date: string } | null;
  appointments?: Array<{ appointment_date: string; scheduled_date?: string; dose_number?: number; status: string }>;
  queues?: Array<{ status: string; visit_type: string }>;
}

interface Stats {
  dueToday: number;
  upcoming: number;
  overdue: number;
  completedToday: number;
  all: number;
}

// ─── Tab config ───────────────────────────────────────────────

const TABS: Array<{ key: string; label: string; color: string }> = [
  { key: 'due_today',       label: 'Due Today',        color: '#f57c00' },
  { key: 'upcoming',        label: 'Upcoming',         color: '#1976d2' },
  { key: 'overdue',         label: 'Overdue',          color: '#d32f2f' },
  { key: 'completed_today', label: 'Completed Today',  color: '#10b981' },
  { key: 'all',             label: 'All Patients',     color: '#6b7280' },
];

// ─── Helpers ──────────────────────────────────────────────────

function doseLabel(n: number | null | undefined, isBooster = false): string {
  if (n === null || n === undefined) return '—';
  if (isBooster) {
    if (n === 0) return 'Booster 1';
    if (n === 3) return 'Booster 2';
  }
  const map: Record<number, string> = { 0: 'Day 0', 3: 'Day 3', 7: 'Day 7', 28: 'Day 28', 90: 'Booster 1', 365: 'Booster 2' };
  return map[n] ?? `Day ${n}`;
}

function StatusBadge({ patient }: { patient: PatientRow }) {
  const isBooster = isBoosterEpisode(getLatestBiteIncident(patient));
  const rec = getCurrentEpisodeTreatmentRecord(patient);
  const appt = patient.appointments?.[0];
  const inQueue = patient.queues?.some(q => ['waiting', 'called', 'serving', 'in_consultation'].includes(q.status));

  if (inQueue) return <Chip icon={<ScheduleIcon />} label="In Queue" size="small" color="warning" />;

  if (appt) {
    const today = new Date().toDateString();
    const apptDate = new Date(appt.appointment_date ?? appt.scheduled_date ?? '');
    if (appt.status === 'scheduled' && apptDate.toDateString() === today)
      return <Chip icon={<ScheduleIcon />} label="Due Today" size="small" color="warning" />;
    if (appt.status === 'scheduled' && apptDate < new Date())
      return <Chip icon={<WarningIcon />} label="Overdue" size="small" color="error" />;
    if (appt.status === 'scheduled')
      return <Chip icon={<ScheduleIcon />} label="Upcoming" size="small" color="info" />;
  }

  if (rec?.dose_number != null)
    return <Chip icon={<CheckIcon />} label={`Last: ${doseLabel(rec.dose_number, isBooster)}`} size="small" color="success" />;

  return <Chip label="No Records" size="small" variant="outlined" />;
}

function NextDose({ patient }: { patient: PatientRow }) {
  const appt = patient.appointments?.[0];
  if (!appt) return <>—</>;
  const isBooster = isBoosterEpisode(getLatestBiteIncident(patient));
  const date = new Date(appt.appointment_date ?? appt.scheduled_date ?? '').toLocaleDateString();
  return <>{doseLabel(appt.dose_number, isBooster)} ({date})</>;
}

// ─── Page ─────────────────────────────────────────────────────

export default function NursePatientListPage() {
  const [activeTab, setActiveTab]   = useState(0);
  const [patients, setPatients]     = useState<PatientRow[]>([]);
  const [loading, setLoading]       = useState(false);
  const [search, setSearch]         = useState('');
  const [error, setError]           = useState<string | null>(null);
  const [stats, setStats]           = useState<Stats>({
    dueToday: 0, upcoming: 0, overdue: 0, completedToday: 0, all: 0,
  });

  const loadPatients = useCallback(async (tab: string, q: string) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ tab });
      if (q.trim()) params.set('search', q.trim());

      const res = await api.get(`/nurse/patients?${params}`);
      setPatients(res.data.data ?? []);

      // Update badge counts from the extra count fields the backend returns
      // (avoids 4 extra requests — the backend computes all counts in one call)
      setStats(prev => ({
        ...prev,
        dueToday:       res.data.due_today_count       ?? prev.dueToday,
        upcoming:       res.data.upcoming_count        ?? prev.upcoming,
        overdue:        res.data.overdue_count         ?? prev.overdue,
        completedToday: res.data.completed_today_count ?? prev.completedToday,
        all:            res.data.total                 ?? prev.all,
      }));
    } catch (err: any) {
      const msg = err?.response?.data?.message ?? 'Failed to load patient list';
      setError(msg);
      setPatients([]);
    } finally {
      setLoading(false);
    }
  }, []);

  // Reload whenever tab or search changes
  useEffect(() => {
    loadPatients(TABS[activeTab].key, search);
  }, [activeTab, search, loadPatients]);

  return (
    <Box sx={{ p: 3 }}>
      {/* Stat Cards */}
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 2, mb: 3 }}>
        <Box sx={{ cursor: 'pointer' }} onClick={() => setActiveTab(0)}>
          <StatCard label="Due Today" value={stats.dueToday} color="warning" total={stats.all || 1} loading={loading} />
        </Box>
        <Box sx={{ cursor: 'pointer' }} onClick={() => setActiveTab(1)}>
          <StatCard label="Upcoming" value={stats.upcoming} color="info" total={stats.all || 1} loading={loading} />
        </Box>
        <Box sx={{ cursor: 'pointer' }} onClick={() => setActiveTab(2)}>
          <StatCard label="Overdue" value={stats.overdue} color="error" total={stats.all || 1} loading={loading} />
        </Box>
        <Box sx={{ cursor: 'pointer' }} onClick={() => setActiveTab(3)}>
          <StatCard label="Completed Today" value={stats.completedToday} color="primary" total={stats.all || 1} loading={loading} />
        </Box>
        <Box sx={{ cursor: 'pointer' }} onClick={() => setActiveTab(4)}>
          <StatCard label="Total Tracked" value={stats.all} color="primary" total={stats.all || 1} loading={loading} />
        </Box>
      </Box>

      {/* Tabs + Search row */}
      <Paper sx={{ mb: 2, borderRadius: 2 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', borderBottom: 1, borderColor: 'divider', px: 1 }}>
          <Tabs value={activeTab} onChange={(_, v) => setActiveTab(v)} sx={{ flex: 1 }}>
            {TABS.map((t, i) => (
              <Tab
                key={t.key}
                label={
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
                    {t.label}
                    <Box sx={{
                      minWidth: 20, height: 18, px: '5px', borderRadius: 9,
                      bgcolor: activeTab === i ? t.color : '#e5e7eb',
                      color: activeTab === i ? '#fff' : '#6b7280',
                      fontSize: 11, fontWeight: 700,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>
                      {i === 0 ? stats.dueToday
                        : i === 1 ? stats.upcoming
                        : i === 2 ? stats.overdue
                        : i === 3 ? stats.completedToday
                        : stats.all}
                    </Box>
                  </Box>
                }
              />
            ))}
          </Tabs>
        </Box>
        <Box sx={{ p: 1.5 }}>
          <TextField
            size="small"
            placeholder="Search by name, patient number, or contact phone..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            fullWidth
            slotProps={{
              input: {
                startAdornment: <InputAdornment position="start"><SearchIcon sx={{ color: '#9ca3af', fontSize: 18 }} /></InputAdornment>,
              },
            }}
            sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
          />
        </Box>
      </Paper>

      {/* Patient Table */}
      <Paper sx={{ borderRadius: 2, overflow: 'hidden' }}>
        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', p: 6 }}>
            <CircularProgress />
          </Box>
        ) : patients.length === 0 ? (
          <Box sx={{ p: 6, textAlign: 'center' }}>
            <Box sx={{ fontSize: 48, mb: 1 }}>🔍</Box>
            <Typography variant="body1" sx={{ color: '#6b7280', fontWeight: 600 }}>No patients found</Typography>
            <Typography variant="body2" sx={{ color: '#9ca3af', mt: 0.5 }}>
              {TABS[activeTab].key === 'due_today'
                ? 'No patients scheduled for dose administration today'
                : TABS[activeTab].key === 'completed_today'
                ? 'No treatment records saved today yet'
                : 'No matching patients'}
            </Typography>
          </Box>
        ) : (
          <TableContainer>
            <Table>
              <TableHead>
                <TableRow sx={{ bgcolor: '#f9fafb' }}>
                  <TableCell sx={{ fontWeight: 700, fontSize: 12 }}>PATIENT #</TableCell>
                  <TableCell sx={{ fontWeight: 700, fontSize: 12 }}>PATIENT NAME</TableCell>
                  <TableCell sx={{ fontWeight: 700, fontSize: 12 }}>LAST DOSE</TableCell>
                  <TableCell sx={{ fontWeight: 700, fontSize: 12 }}>STATUS</TableCell>
                  <TableCell sx={{ fontWeight: 700, fontSize: 12 }}>NEXT APPOINTMENT</TableCell>
                  <TableCell sx={{ fontWeight: 700, fontSize: 12 }} align="right">ACTIONS</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {patients.map(patient => (
                  <TableRow key={patient.patient_id} hover>
                    <TableCell>
                      <Typography sx={{ fontFamily: 'monospace', fontSize: 12, fontWeight: 600 }}>
                        {patient.patient_number}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography sx={{ fontWeight: 600, fontSize: 14 }}>
                        {patient.last_name}, {patient.first_name}
                        {patient.middle_name ? ` ${patient.middle_name}` : ''}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography sx={{ fontSize: 13 }}>
                        {doseLabel(patient.latest_treatment_record?.dose_number)}
                      </Typography>
                    </TableCell>
                    <TableCell><StatusBadge patient={patient} /></TableCell>
                    <TableCell>
                      <Typography sx={{ fontSize: 13 }}>
                        <NextDose patient={patient} />
                      </Typography>
                    </TableCell>
                    <TableCell align="right">
                      <Tooltip title="View Treatment Card">
                        <IconButton size="small" sx={{ color: '#3b82f6' }}>
                          <ViewIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Give Dose">
                        <IconButton size="small" sx={{ color: '#10b981' }}>
                          <DoseIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>

      {/* Error toast */}
      <Snackbar
        open={!!error}
        autoHideDuration={6000}
        onClose={() => setError(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert severity="error" onClose={() => setError(null)} sx={{ width: '100%' }}>
          {error}
        </Alert>
      </Snackbar>
    </Box>
  );
}
