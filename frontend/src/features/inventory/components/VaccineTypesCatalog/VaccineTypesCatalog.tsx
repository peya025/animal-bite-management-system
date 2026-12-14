import { useEffect, useMemo, useState } from 'react';

type ApiError = {
  response?: {
    data?: {
      message?: string;
    };
  };
};
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Grid,
  IconButton,
  InputAdornment,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  Add as AddIcon,
  Search as SearchIcon,
  Vaccines as VaccineIcon,
  Edit as EditIcon,
  Archive as ArchiveIcon,
  AcUnit as ColdChainIcon,
  QrCodeScanner as ScannerIcon,
} from '@mui/icons-material';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ROUTES } from '../../../../shared/config/routes';
import { useAuth } from '../../../../shared/contexts/AuthContext';
import { getVaccinePresets, deleteVaccinePreset } from '../../services/vaccineInventoryService';
import { parseVaccineBarcode, productCodesMatch } from '../../utils/barcodeParser';
import VaccineTypeDialog from '../VaccineTypeDialog/VaccineTypeDialog';
import BarcodeScannerDialog from '../BarcodeScannerDialog/BarcodeScannerDialog';
import ConfirmationDialog from '../../../../components/feedback/ConfirmationDialog';
import { highlightRecordElement } from '../../../../shared/utils/notificationNavigation';
import type { VaccineTypePreset } from '../../types';

interface VaccineTypesCatalogProps {
  onStockBatch?: (vaccineType: string) => void;
}

const CATEGORY_COLORS: Record<string, { bg: string; color: string; border: string }> = {
  'Anti-Rabies Vaccines (ARV)': { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
  'Rabies Immunoglobulins (RIG)': { bg: '#ecfeff', color: '#0f766e', border: '#a5f3fc' },
  'Tetanus & Toxoids': { bg: '#fff7ed', color: '#c2410c', border: '#fdba74' },
  'Anti-Tetanus Serum (ATS)': { bg: '#fef2f2', color: '#991b1b', border: '#fca5a5' },
  'Other Biologicals': { bg: '#f5f3ff', color: '#6d28d9', border: '#ddd6fe' },
};

export default function VaccineTypesCatalog({ onStockBatch }: VaccineTypesCatalogProps) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const navigate = useNavigate();

  const [presets, setPresets] = useState<VaccineTypePreset[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState<VaccineTypePreset | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VaccineTypePreset | null>(null);
  const [alert, setAlert] = useState<{ message: string; severity: 'success' | 'error' } | null>(null);
  const [successModal, setSuccessModal] = useState<{ open: boolean; title: string; message: string } | null>(null);

  const loadPresets = async () => {
    setLoading(true);
    try {
      const data = await getVaccinePresets();
      setPresets(data || []);
    } catch {
      setPresets([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadPresets();
    }, 0);

    return () => window.clearTimeout(timer);
  }, []);

  const [searchParams] = useSearchParams();
  const presetIdParam = searchParams.get('presetId');
  const [presetNotFound, setPresetNotFound] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  const filteredPresets = useMemo(() => {
    const q = search.trim();
    const qLower = q.toLowerCase();
    const parsedSearch = q ? parseVaccineBarcode(q) : null;
    return presets.filter((preset) => {
      const matchSearch =
        !q ||
        preset.vaccine_name.toLowerCase().includes(qLower) ||
        (preset.category || '').toLowerCase().includes(qLower) ||
        (preset.barcode || '').toLowerCase().includes(qLower) ||
        Boolean(parsedSearch?.productCode && productCodesMatch(preset.barcode, parsedSearch.productCode));
      const matchCategory = !categoryFilter || preset.category === categoryFilter;
      return matchSearch && matchCategory;
    });
  }, [categoryFilter, presets, search]);

  // Locate and highlight referenced vaccine preset
  useEffect(() => {
    if (!presetIdParam || loading || presets.length === 0) return;
    const targetId = parseInt(presetIdParam, 10);
    const found = presets.find((p) => p.id === targetId);
    if (found) {
      setTimeout(() => {
        highlightRecordElement(`vaccine-preset-${targetId}`);
      }, 350);
    } else {
      setPresetNotFound(true);
    }
  }, [presetIdParam, loading, presets]);

  const handleDelete = async () => {
    if (!deleteTarget?.id) return;

    try {
      await deleteVaccinePreset(deleteTarget.id);
      const name = deleteTarget.vaccine_name;
      setSuccessModal({
        open: true,
        title: 'Vaccine Type Deleted',
        message: `Vaccine type "${name}" has been removed from the catalog.`,
      });
      loadPresets();
    } catch (err: unknown) {
      const apiError = err as ApiError;
      setAlert({ message: apiError.response?.data?.message || 'Failed to delete vaccine type.', severity: 'error' });
    } finally {
      setDeleteTarget(null);
    }
  };


  return (
    <Box>
      {alert && (
        <Alert severity={alert.severity} onClose={() => setAlert(null)} sx={{ mb: 2.5, borderRadius: 2 }}>
          {alert.message}
        </Alert>
      )}

      {/* ── Single Unified Header ── */}
      <Box sx={{ mb: 3, display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap' }}>
        <Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, flexWrap: 'wrap' }}>
            <Typography
              component="h1"
              sx={{
                fontSize: '22px',
                fontWeight: 600,
                lineHeight: 1.25,
                letterSpacing: '-0.5px',
                color: 'var(--text-h, #111827)',
              }}
            >
              Vaccine Type Catalog
            </Typography>
            <Chip
              label={`${presets.length} Vaccine${presets.length === 1 ? '' : 's'}`}
              size="small"
              sx={{
                fontWeight: 700,
                fontSize: 12,
                bgcolor: '#f1f5f9',
                color: '#475569',
                border: '1px solid #e2e8f0',
              }}
            />
          </Box>

          {/* Breadcrumb */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '8px', fontSize: '13px' }}>
            <button
              onClick={() => navigate(ROUTES.DASHBOARD)}
              style={{ background: 'none', border: 'none', padding: 0, color: '#3b82f6', fontSize: '13px', fontFamily: 'inherit', cursor: 'pointer' }}
            >
              Dashboard
            </button>
            <span style={{ color: '#9ca3af' }}>›</span>
            <span style={{ color: '#6b7280' }}>Vaccine Stock Management</span>
            <span style={{ color: '#9ca3af' }}>›</span>
            <span style={{ color: '#6b7280' }}>Vaccine Setup</span>
          </div>
        </Box>

        <Tooltip title={isAdmin ? 'Add a new vaccine to the catalog' : 'Admin only'}>
          <span>
            <Button
              data-walkthrough="vax-setup-add-btn"
              data-tour="vax-setup-add-btn"
              variant="contained"
              startIcon={<AddIcon />}
              onClick={() => {
                if (!isAdmin) return;
                setSelectedPreset(null);
                setDialogOpen(true);
              }}
              disabled={!isAdmin}
              sx={{
                bgcolor: '#059669',
                '&:hover': { bgcolor: '#047857' },
                textTransform: 'none',
                fontWeight: 700,
                fontSize: 13.5,
                borderRadius: 2,
                px: 2.5,
                py: 1,
                boxShadow: '0 2px 8px rgba(5,150,105,0.25)',
              }}
            >
              Add Vaccine Type
            </Button>
          </span>
        </Tooltip>
      </Box>

      {/* ── Search & Filter Controls ── */}
      <Paper
        data-walkthrough="vax-setup-filter-bar"
        data-tour="vax-setup-filter-bar"
        elevation={0}
        sx={{ p: 1.75, mb: 3, border: '1px solid var(--card-border, #e2e8f0)', borderRadius: 2.5, bgcolor: 'var(--card-bg, #fff)' }}
      >
        <Grid container spacing={2} sx={{ alignItems: 'center' }}>
          <Grid size={{ xs: 12, md: 5 }}>
            <TextField
              fullWidth
              size="small"
              placeholder="Search by vaccine brand, category, or barcode…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon sx={{ fontSize: 18, color: '#94a3b8' }} />
                    </InputAdornment>
                  ),
                  endAdornment: (
                    <InputAdornment position="end">
                      <Tooltip title="Scan barcode with camera">
                        <IconButton
                          size="small"
                          aria-label="Scan barcode to search catalog"
                          onClick={() => setScannerOpen(true)}
                          sx={{ color: '#059669' }}
                        >
                          <ScannerIcon sx={{ fontSize: 18 }} />
                        </IconButton>
                      </Tooltip>
                    </InputAdornment>
                  ),
                },
              }}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2, bgcolor: '#f8fafc' } }}
            />
          </Grid>

          <Grid size={{ xs: 12, sm: 6, md: 4 }}>
            <Select
              fullWidth
              size="small"
              displayEmpty
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              sx={{ borderRadius: 2, bgcolor: '#f8fafc' }}
            >
              <MenuItem value="">All Categories</MenuItem>
              <MenuItem value="Anti-Rabies Vaccines (ARV)">Anti-Rabies Vaccines (ARV)</MenuItem>
              <MenuItem value="Rabies Immunoglobulins (RIG)">Rabies Immunoglobulins (RIG)</MenuItem>
              <MenuItem value="Tetanus & Toxoids">Tetanus &amp; Toxoids</MenuItem>
              <MenuItem value="Anti-Tetanus Serum (ATS)">Anti-Tetanus Serum (ATS)</MenuItem>
              <MenuItem value="Other Biologicals">Other Biologicals</MenuItem>
            </Select>
          </Grid>

          <Grid size={{ xs: 12, sm: 6, md: 3 }} sx={{ display: 'flex', justifyContent: { xs: 'flex-start', sm: 'flex-end' } }}>
            {(search || categoryFilter) && (
              <Button size="small" onClick={() => { setSearch(''); setCategoryFilter(''); }} sx={{ color: '#059669', textTransform: 'none', fontWeight: 600, fontSize: 13 }}>
                Reset Filters
              </Button>
            )}
          </Grid>
        </Grid>
      </Paper>

      {/* ── Content Area ── */}
      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
          <CircularProgress size={36} sx={{ color: '#059669' }} />
        </Box>
      ) : filteredPresets.length === 0 ? (
        <Paper elevation={0} sx={{ p: 6, textAlign: 'center', border: '1px solid var(--card-border, #e2e8f0)', borderRadius: 3 }}>
          <VaccineIcon sx={{ fontSize: 44, color: '#94a3b8', mb: 1.5 }} />
          <Typography sx={{ fontWeight: 800, fontSize: 16, color: '#334155' }}>
            No vaccine types found
          </Typography>
          <Typography sx={{ fontSize: 13, color: '#64748b', mt: 0.5, mb: 2 }}>
            {search || categoryFilter ? 'No saved type matches the current search filters.' : 'Register your first master vaccine.'}
          </Typography>
          {isAdmin && (
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              onClick={() => {
                setSelectedPreset(null);
                setDialogOpen(true);
              }}
              sx={{ bgcolor: '#059669', '&:hover': { bgcolor: '#047857' }, textTransform: 'none', fontWeight: 700, borderRadius: 2 }}
            >
              Add Vaccine Type
            </Button>
          )}
        </Paper>
      ) : (
        <Grid
          container
          spacing={2.5}
          data-walkthrough="vax-setup-cards-grid"
          data-tour="vax-setup-cards-grid"
        >
          {filteredPresets.map((preset) => {
            const categoryStyle = CATEGORY_COLORS[preset.category || ''] || { bg: '#f8fafc', color: '#475569', border: '#cbd5e1' };

            return (
              <Grid size={{ xs: 12, md: 6, xl: 4 }} key={preset.id || preset.vaccine_name}>
                <Card
                  id={`vaccine-preset-${preset.id}`}
                  elevation={0}
                  sx={{
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    border: '1px solid var(--border-glow, #e2e8f0)',
                    borderRadius: 3,
                    bgcolor: 'var(--card-bg-solid, #ffffff)',
                    boxShadow: 'var(--shadow)',
                    transition: 'all 0.2s ease-in-out',
                    '&:hover': {
                      boxShadow: '0 8px 20px rgba(0,0,0,0.12)',
                      borderColor: '#a7f3d0',
                      transform: 'translateY(-2px)',
                    },
                  }}
                >
                  <CardContent sx={{ p: 2.5, display: 'flex', flexDirection: 'column', flex: 1 }}>
                    {/* Top Row: Category chip & Action icons */}
                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, mb: 1.5 }}>
                      <Chip
                        label={preset.category || 'General'}
                        size="small"
                        sx={{
                          fontWeight: 700,
                          fontSize: 11.5,
                          bgcolor: categoryStyle.bg,
                          color: categoryStyle.color,
                          border: `1px solid ${categoryStyle.border}`,
                        }}
                      />
                      {isAdmin && (
                        <Stack direction="row" spacing={0.5}>
                          <Tooltip title="Edit Vaccine">
                            <IconButton
                              size="small"
                              onClick={() => {
                                setSelectedPreset(preset);
                                setDialogOpen(true);
                              }}
                              sx={{ color: '#64748b', '&:hover': { color: '#059669', bgcolor: 'rgba(16, 185, 129, 0.15)' } }}
                            >
                              <EditIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Archive / Remove Vaccine from Catalog">
                            <IconButton
                              size="small"
                              onClick={() => setDeleteTarget(preset)}
                              sx={{ color: '#64748b', '&:hover': { color: '#d97706', bgcolor: 'rgba(217, 119, 6, 0.15)' } }}
                            >
                              <ArchiveIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                          </Tooltip>
                        </Stack>
                      )}
                    </Box>

                    {/* Vaccine Name */}
                    <Typography sx={{ fontWeight: 800, fontSize: 16, color: 'var(--text-h, #0f172a)', lineHeight: 1.3, mb: preset.barcode ? 0.5 : 1.5 }}>
                      {preset.vaccine_name}
                    </Typography>

                    {preset.barcode && (
                      <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, mb: 1.5, px: 1, py: 0.25, borderRadius: 1, bgcolor: '#f8fafc', border: '1px solid #e2e8f0' }}>
                        <ScannerIcon sx={{ fontSize: 13, color: '#64748b' }} />
                        <Typography sx={{ fontSize: 11.5, fontFamily: 'monospace', color: '#475569', fontWeight: 600 }}>
                          {preset.barcode}
                        </Typography>
                      </Box>
                    )}

                    {/* Vial Configuration Summary */}
                    {preset.is_multidose ? (
                      <Box sx={{ mb: 1.5 }}>
                        <Chip
                          size="small"
                          label="Multi-dose vial"
                          sx={{
                            fontWeight: 700,
                            fontSize: 11.5,
                            bgcolor: '#eff6ff',
                            color: '#1d4ed8',
                            border: '1px solid #bfdbfe',
                            mb: 1,
                          }}
                        />
                        <Stack spacing={0.5} sx={{ pl: 0.5 }}>
                          <Typography sx={{ fontSize: 13, color: '#334155', fontWeight: 600 }}>
                            • {preset.doses_per_vial || 1} patients per vial
                          </Typography>
                          {preset.is_multidose && preset.default_open_vial_hours ? (
                            <Typography sx={{ fontSize: 13, color: '#334155', fontWeight: 600 }}>
                              • Use within {preset.default_open_vial_hours} hours after opening
                            </Typography>
                          ) : null}
                        </Stack>
                      </Box>
                    ) : (
                      <Box sx={{ mb: 1.5 }}>
                        <Chip
                          size="small"
                          label="Single-dose vial"
                          sx={{
                            fontWeight: 700,
                            fontSize: 11.5,
                            bgcolor: '#f1f5f9',
                            color: '#475569',
                            border: '1px solid #e2e8f0',
                          }}
                        />
                      </Box>
                    )}

                    {!preset.is_multidose && preset.default_open_vial_hours ? (
                      <Typography sx={{ fontSize: 13, color: '#334155', fontWeight: 600, mb: 1.5 }}>
                        Valid for {preset.default_open_vial_hours} hours after opening
                      </Typography>
                    ) : null}

                    {/* Optional Storage Notes */}
                    {preset.storage_temperature_notes && (
                      <Box sx={{ mt: 'auto', pt: 1.5, borderTop: '1px solid #f1f5f9', display: 'flex', alignItems: 'center', gap: 1 }}>
                        <ColdChainIcon sx={{ fontSize: 15, color: '#94a3b8', flexShrink: 0 }} />
                        <Typography sx={{ fontSize: 12, color: '#64748b' }}>
                          {preset.storage_temperature_notes}
                        </Typography>
                      </Box>
                    )}
                  </CardContent>
                </Card>
              </Grid>
            );
          })}
        </Grid>
      )}

      {/* ── Dialogs ── */}
      <VaccineTypeDialog
        open={dialogOpen}
        preset={selectedPreset}
        onClose={() => setDialogOpen(false)}
        onSaved={(saved) => {
          setSuccessModal({
            open: true,
            title: selectedPreset ? 'Vaccine Type Updated' : 'Vaccine Type Created',
            message: `Vaccine type "${saved.vaccine_name}" has been saved successfully.`,
          });
          loadPresets();
        }}
      />

      {deleteTarget && (
        <ConfirmationDialog
          variant="warning"
          colorVariant="warning"
          title="Archive Vaccine"
          message={`Remove "${deleteTarget.vaccine_name}" from the active catalog? Existing batch inventory records will remain intact, but staff will no longer be able to select this vaccine for new batches.`}
          confirmLabel="Archive Vaccine"
          onConfirm={handleDelete}
          onCancel={() => setDeleteTarget(null)}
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

      {/* Preset Not Found Dialog */}
      {presetNotFound && (
        <ConfirmationDialog
          variant="danger"
          title="Vaccine Setup Not Found"
          message={`The requested vaccine setup record #${presetIdParam} could not be located in this clinic's catalog.`}
          confirmLabel="Close"
          hideCancel
          onConfirm={() => setPresetNotFound(false)}
          onClose={() => setPresetNotFound(false)}
        />
      )}

      {/* Camera Barcode Scanner for Search */}
      <BarcodeScannerDialog
        open={scannerOpen}
        title="Scan Vaccine Barcode"
        subtitle="Scan a vaccine carton barcode to filter the catalog."
        onClose={() => setScannerOpen(false)}
        onDetected={(raw) => {
          const parsed = parseVaccineBarcode(raw);
          setSearch(parsed.productCode || parsed.raw);
        }}
      />
    </Box>
  );
}

