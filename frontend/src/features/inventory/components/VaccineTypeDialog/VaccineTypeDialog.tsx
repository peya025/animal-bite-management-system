import React, { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  IconButton,
  InputAdornment,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  Close as CloseIcon,
  QrCodeScanner as ScannerIcon,
  Vaccines as VaccineIcon,
} from '@mui/icons-material';
import { storeVaccinePreset, updateVaccinePreset } from '../../services/vaccineInventoryService';
import { parseVaccineBarcode } from '../../utils/barcodeParser';
import BarcodeScannerDialog from '../BarcodeScannerDialog/BarcodeScannerDialog';
import type { VaccineTypePreset } from '../../types';

interface VaccineTypeDialogProps {
  open: boolean;
  preset?: VaccineTypePreset | null;
  onClose: () => void;
  onSaved: (savedPreset: VaccineTypePreset) => void;
}

interface VaccineTypeFormState {
  vaccine_name: string;
  category: string;
  barcode: string;
  is_multidose: boolean;
  doses_per_vial: string;
  vial_volume_ml: string;
  iu_per_ml: string;
  default_open_vial_hours: string;
  storage_temperature_notes: string;
}

interface ApiErrorLike {
  response?: {
    data?: {
      message?: string;
      errors?: Record<string, string[] | string>;
    };
  };
}

const CATEGORIES = [
  'Anti-Rabies Vaccines (ARV)',
  'Rabies Immunoglobulins (RIG)',
  'Tetanus & Toxoids',
  'Anti-Tetanus Serum (ATS)',
  'Other Biologicals',
];

function buildInitialForm(preset?: VaccineTypePreset | null): VaccineTypeFormState {
  if (preset) {
    const isMulti = Boolean(preset.is_multidose);
    const categoryValue =
      preset.category && CATEGORIES.includes(preset.category)
        ? preset.category
        : 'Anti-Rabies Vaccines (ARV)';
    return {
      vaccine_name: preset.vaccine_name || '',
      category: categoryValue,
      barcode: preset.barcode || '',
      is_multidose: isMulti,
      doses_per_vial: isMulti ? String(Math.max(1, Number(preset.doses_per_vial ?? 3))) : '3',
      vial_volume_ml: preset.vial_volume_ml != null ? String(preset.vial_volume_ml) : '',
      iu_per_ml: preset.iu_per_ml != null ? String(preset.iu_per_ml) : '',
      default_open_vial_hours: String(preset.default_open_vial_hours ?? 6),
      storage_temperature_notes: preset.storage_temperature_notes || '',
    };
  }

  return {
    vaccine_name: '',
    category: 'Anti-Rabies Vaccines (ARV)',
    barcode: '',
    is_multidose: false,
    doses_per_vial: '3',
    vial_volume_ml: '',
    iu_per_ml: '',
    default_open_vial_hours: '6',
    storage_temperature_notes: '',
  };
}

const INPUT_SX = {
  '& .MuiOutlinedInput-root': {
    borderRadius: '10px',
    bgcolor: '#ffffff',
    '& fieldset': { borderColor: '#e2e8f0' },
    '&:hover fieldset': { borderColor: '#94a3b8' },
    '&.Mui-focused fieldset': { borderColor: '#10b981', borderWidth: '1.5px' },
  },
};

export default function VaccineTypeDialog({
  open,
  preset,
  onClose,
  onSaved,
}: VaccineTypeDialogProps) {
  if (!open) return null;

  return (
    <VaccineTypeDialogBody
      key={preset?.id ? `edit-${preset.id}` : 'create-new'}
      preset={preset}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

interface VaccineTypeDialogBodyProps {
  preset?: VaccineTypePreset | null;
  onClose: () => void;
  onSaved: (savedPreset: VaccineTypePreset) => void;
}

function VaccineTypeDialogBody({ preset, onClose, onSaved }: VaccineTypeDialogBodyProps) {
  const isEdit = Boolean(preset?.id);

  const [form, setForm] = useState<VaccineTypeFormState>(() => buildInitialForm(preset));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  const applyScannedBarcode = (rawCode: string) => {
    const parsed = parseVaccineBarcode(rawCode);
    const code = parsed.productCode || parsed.raw;
    if (!code) return;
    setForm((prev) => ({ ...prev, barcode: code.slice(0, 64) }));
    setErrors((prev) => ({ ...prev, barcode: '' }));
  };

  const handleSelectVialType = (isMulti: boolean) => {
    setForm((prev) => ({
      ...prev,
      is_multidose: isMulti,
      doses_per_vial: isMulti
        ? Number(prev.doses_per_vial) > 1
          ? prev.doses_per_vial
          : '3'
        : prev.doses_per_vial,
      default_open_vial_hours: prev.default_open_vial_hours || '6',
    }));
    setErrors((prev) => {
      const next = { ...prev };
      delete next.doses_per_vial;
      delete next.default_open_vial_hours;
      return next;
    });
  };

  const validate = () => {
    const next: Record<string, string> = {};

    if (!form.vaccine_name.trim()) {
      next.vaccine_name = 'Vaccine name / brand is required.';
    }

    const hours = Number(form.default_open_vial_hours);
    if (!form.default_open_vial_hours.trim() || Number.isNaN(hours) || hours < 1 || hours > 8) {
      next.default_open_vial_hours = 'Enter 1–8 hours.';
    }

    if (form.is_multidose) {
      const doses = Number(form.doses_per_vial);
      if (!form.doses_per_vial.trim() || Number.isNaN(doses) || doses < 1 || doses > 100) {
        next.doses_per_vial = 'Enter 1–100 patients.';
      }
    }

    if (form.vial_volume_ml.trim() !== '') {
      const vol = Number(form.vial_volume_ml);
      if (Number.isNaN(vol) || vol < 0.05 || vol > 500) {
        next.vial_volume_ml = 'Enter 0.05–500 mL.';
      }
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (saving || !validate()) return;
    setSaving(true);

    const payload = {
      vaccine_name: form.vaccine_name.trim(),
      category: form.category,
      barcode: form.barcode.trim() || null,
      is_multidose: form.is_multidose,
      doses_per_vial: form.is_multidose ? Math.max(1, Math.round(Number(form.doses_per_vial || 1))) : 1,
      vial_volume_ml: form.vial_volume_ml.trim() !== '' ? Number(form.vial_volume_ml) : null,
      iu_per_ml: form.iu_per_ml.trim() !== '' ? Number(form.iu_per_ml) : null,
      default_open_vial_hours: Math.round(Number(form.default_open_vial_hours)),
      storage_temperature_notes: form.storage_temperature_notes.trim() || null,
      default_shelf_life_months: preset?.default_shelf_life_months ?? 24,
      regimen_units_per_patient: preset?.regimen_units_per_patient ?? 1,
      administration_route: preset?.administration_route ?? 'Intradermal (ID) / Intramuscular (IM)',
      dosing_regimen_notes: preset?.dosing_regimen_notes ?? null,
    };

    try {
      const response =
        isEdit && preset?.id
          ? await updateVaccinePreset(preset.id, payload)
          : await storeVaccinePreset(payload);

      onSaved(response.preset || ({ ...preset, ...payload } as VaccineTypePreset));
      onClose();
    } catch (err: unknown) {
      const apiErr = err as ApiErrorLike;
      const serverErrors = apiErr.response?.data?.errors;
      const nextErrors: Record<string, string> = {};
      if (serverErrors && typeof serverErrors === 'object') {
        for (const [k, v] of Object.entries(serverErrors)) {
          nextErrors[k] = Array.isArray(v) ? v[0] : String(v);
        }
      }
      nextErrors.submit = apiErr.response?.data?.message || 'Failed to save vaccine type.';
      setErrors(nextErrors);
    } finally {
      setSaving(false);
    }
  };

  const isRig = form.category === 'Rabies Immunoglobulins (RIG)';

  return (
    <Dialog
      open
      onClose={saving ? undefined : onClose}
      maxWidth="sm"
      fullWidth
      aria-labelledby="vaccine-type-dialog-title"
      slotProps={{
        paper: {
          sx: {
            borderRadius: 3,
            overflow: 'hidden',
            maxWidth: 660,
          },
        },
      }}
    >
      {/* ── Dialog Header ── */}
      <DialogTitle
        id="vaccine-type-dialog-title"
        sx={{
          px: 3,
          py: 2.25,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid #f1f5f9',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box
            sx={{
              width: 36,
              height: 36,
              borderRadius: 2,
              bgcolor: '#ecfdf5',
              color: '#059669',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <VaccineIcon sx={{ fontSize: 20 }} />
          </Box>
          <Typography sx={{ fontWeight: 800, fontSize: '1.05rem', color: '#0f172a' }}>
            {isEdit ? 'Edit Vaccine Type' : 'Add Vaccine Type'}
          </Typography>
        </Box>
        <IconButton onClick={onClose} disabled={saving} size="small" aria-label="Close" sx={{ color: '#94a3b8' }}>
          <CloseIcon fontSize="small" />
        </IconButton>
      </DialogTitle>

      <Box component="form" noValidate onSubmit={handleSave}>
        <DialogContent sx={{ p: 3 }}>
          <Stack spacing={2.75}>
            {errors.submit && <Alert severity="error">{errors.submit}</Alert>}

            {/* ── Vaccine Information ── */}
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
                gap: 2,
                alignItems: 'start',
              }}
            >
              <Box>
                <Typography
                  component="label"
                  htmlFor="vt-vaccine-name"
                  sx={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#1e293b', mb: 0.75 }}
                >
                  Vaccine name / brand <Box component="span" sx={{ color: '#ef4444' }}>*</Box>
                </Typography>
                <TextField
                  id="vt-vaccine-name"
                  fullWidth
                  size="small"
                  value={form.vaccine_name}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, vaccine_name: e.target.value }));
                    setErrors((prev) => ({ ...prev, vaccine_name: '' }));
                  }}
                  placeholder="e.g. Verorab, Speeda"
                  error={Boolean(errors.vaccine_name)}
                  helperText={errors.vaccine_name || undefined}
                  sx={INPUT_SX}
                />
              </Box>

              <Box>
                <Typography
                  component="label"
                  htmlFor="vt-category"
                  sx={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#1e293b', mb: 0.75 }}
                >
                  Category
                </Typography>
                <FormControl fullWidth size="small">
                  <Select
                    id="vt-category"
                    value={form.category}
                    onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
                    sx={{
                      borderRadius: '10px',
                      bgcolor: '#ffffff',
                      '& .MuiOutlinedInput-notchedOutline': { borderColor: '#e2e8f0' },
                      '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: '#94a3b8' },
                      '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
                        borderColor: '#10b981',
                        borderWidth: '1.5px',
                      },
                    }}
                  >
                    {CATEGORIES.map((category) => (
                      <MenuItem key={category} value={category}>
                        {category}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Box>
            </Box>

            {/* ── Product Barcode / GTIN (Optional) ── */}
            <Box>
              <Typography
                component="label"
                htmlFor="vt-barcode"
                sx={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#1e293b', mb: 0.75 }}
              >
                Product barcode / GTIN{' '}
                <Box component="span" sx={{ fontWeight: 400, color: '#94a3b8' }}>
                  optional
                </Box>
              </Typography>
              <TextField
                id="vt-barcode"
                fullWidth
                size="small"
                value={form.barcode}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, barcode: e.target.value }));
                  setErrors((prev) => ({ ...prev, barcode: '' }));
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && form.barcode.trim()) {
                    e.preventDefault();
                    applyScannedBarcode(form.barcode);
                  }
                }}
                placeholder="Scan with USB/camera or type barcode…"
                error={Boolean(errors.barcode)}
                helperText={errors.barcode || 'Used to auto-select this vaccine when receiving stock.'}
                slotProps={{
                  htmlInput: { maxLength: 64, spellCheck: false },
                  input: {
                    endAdornment: (
                      <InputAdornment position="end">
                        <Button
                          type="button"
                          size="small"
                          startIcon={<ScannerIcon sx={{ fontSize: 16 }} />}
                          onClick={() => setScannerOpen(true)}
                          sx={{
                            textTransform: 'none',
                            fontWeight: 600,
                            fontSize: 12,
                            color: '#059669',
                            minHeight: 28,
                            px: 1,
                            borderRadius: '8px',
                            '&:hover': { bgcolor: 'rgba(16, 185, 129, 0.1)' },
                          }}
                        >
                          Scan
                        </Button>
                      </InputAdornment>
                    ),
                  },
                }}
                sx={INPUT_SX}
              />
            </Box>

            <Divider sx={{ borderColor: '#f1f5f9' }} />

            {/* ── Vial Type & Parameters ── */}
            <Box>
              <Typography
                id="vt-vial-type-label"
                sx={{ fontSize: 13, fontWeight: 600, color: '#1e293b', mb: 1 }}
              >
                Vial type
              </Typography>

              <Box
                role="radiogroup"
                aria-labelledby="vt-vial-type-label"
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
                  gap: 1.5,
                  mb: 2.5,
                }}
              >
                {(
                  [
                    {
                      value: false,
                      title: 'Single-dose',
                      description: 'One vial for one patient.',
                    },
                    {
                      value: true,
                      title: 'Multi-dose',
                      description: 'Vial is shared across several patients once opened.',
                    },
                  ] as const
                ).map((option) => {
                  const selected = form.is_multidose === option.value;
                  return (
                    <Box
                      key={option.title}
                      component="label"
                      sx={{
                        position: 'relative',
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 1.5,
                        p: '14px 16px',
                        borderRadius: '12px',
                        cursor: 'pointer',
                        userSelect: 'none',
                        border: selected ? '1.5px solid #10b981' : '1px solid #e2e8f0',
                        bgcolor: selected ? '#f0fdf8' : '#ffffff',
                        transition: 'border-color 0.15s ease, background-color 0.15s ease, box-shadow 0.15s ease',
                        '&:hover': {
                          borderColor: selected ? '#059669' : '#cbd5e1',
                        },
                        '&:focus-within': {
                          boxShadow: '0 0 0 3px rgba(16, 185, 129, 0.18)',
                        },
                      }}
                    >
                      <input
                        type="radio"
                        name="vial_type"
                        checked={selected}
                        onChange={() => handleSelectVialType(option.value)}
                        style={{
                          position: 'absolute',
                          opacity: 0,
                          width: 1,
                          height: 1,
                          margin: 0,
                          pointerEvents: 'none',
                        }}
                      />
                      {/* Custom thick-ring radio indicator matching reference */}
                      <Box
                        aria-hidden="true"
                        sx={{
                          mt: '2px',
                          width: 20,
                          height: 20,
                          borderRadius: '50%',
                          flexShrink: 0,
                          boxSizing: 'border-box',
                          bgcolor: '#ffffff',
                          border: selected ? '6px solid #10b981' : '1.5px solid #cbd5e1',
                          transition: 'border 0.15s ease',
                        }}
                      />
                      <Box sx={{ minWidth: 0 }}>
                        <Typography
                          sx={{
                            fontSize: 14,
                            fontWeight: 700,
                            color: '#0f172a',
                            lineHeight: 1.3,
                          }}
                        >
                          {option.title}
                        </Typography>
                        <Typography
                          sx={{
                            fontSize: 12.5,
                            color: '#64748b',
                            lineHeight: 1.45,
                            mt: 0.35,
                          }}
                        >
                          {option.description}
                        </Typography>
                      </Box>
                    </Box>
                  );
                })}
              </Box>

              {/* ── Vial Parameter Inputs (3 cols for Multi-dose, 2 cols for Single-dose) ── */}
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: {
                    xs: '1fr',
                    sm: form.is_multidose ? 'repeat(3, minmax(0, 1fr))' : 'repeat(2, minmax(0, 1fr))',
                  },
                  gap: 2,
                  alignItems: 'start',
                }}
              >
                {form.is_multidose && (
                  <Box>
                    <Typography
                      component="label"
                      htmlFor="vt-patients-per-vial"
                      sx={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#1e293b', mb: 0.75 }}
                    >
                      Patients per vial <Box component="span" sx={{ color: '#ef4444' }}>*</Box>
                    </Typography>
                    <TextField
                      id="vt-patients-per-vial"
                      fullWidth
                      size="small"
                      type="number"
                      value={form.doses_per_vial}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, doses_per_vial: e.target.value }));
                        setErrors((prev) => ({ ...prev, doses_per_vial: '' }));
                      }}
                      placeholder="3"
                      error={Boolean(errors.doses_per_vial)}
                      helperText={errors.doses_per_vial || undefined}
                      slotProps={{ htmlInput: { min: 1, max: 100 } }}
                      sx={INPUT_SX}
                    />
                  </Box>
                )}

                <Box>
                  <Typography
                    component="label"
                    htmlFor="vt-valid-hours"
                    sx={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#1e293b', mb: 0.75 }}
                  >
                    Valid after opening <Box component="span" sx={{ color: '#ef4444' }}>*</Box>
                  </Typography>
                  <TextField
                    id="vt-valid-hours"
                    fullWidth
                    size="small"
                    type="number"
                    placeholder="6"
                    value={form.default_open_vial_hours}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, default_open_vial_hours: e.target.value }));
                      setErrors((prev) => ({ ...prev, default_open_vial_hours: '' }));
                    }}
                    error={Boolean(errors.default_open_vial_hours)}
                    helperText={errors.default_open_vial_hours || undefined}
                    slotProps={{
                      htmlInput: { min: 1, max: 8 },
                      input: {
                        endAdornment: (
                          <InputAdornment position="end">
                            <Typography sx={{ fontSize: 13, color: '#94a3b8' }}>hours</Typography>
                          </InputAdornment>
                        ),
                      },
                    }}
                    sx={INPUT_SX}
                  />
                </Box>

                <Box>
                  <Typography
                    component="label"
                    htmlFor="vt-vial-volume"
                    sx={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#1e293b', mb: 0.75 }}
                  >
                    Vial volume{' '}
                    <Box component="span" sx={{ fontWeight: 400, color: '#94a3b8' }}>
                      optional
                    </Box>
                  </Typography>
                  <TextField
                    id="vt-vial-volume"
                    fullWidth
                    size="small"
                    type="number"
                    placeholder={isRig ? 'e.g. 5 or 2' : 'e.g. 0.5'}
                    value={form.vial_volume_ml}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, vial_volume_ml: e.target.value }));
                      setErrors((prev) => ({ ...prev, vial_volume_ml: '' }));
                    }}
                    error={Boolean(errors.vial_volume_ml)}
                    helperText={errors.vial_volume_ml || 'Used to track wastage.'}
                    slotProps={{
                      htmlInput: { min: 0.05, max: 500, step: 0.1 },
                      input: {
                        endAdornment: (
                          <InputAdornment position="end">
                            <Typography sx={{ fontSize: 13, color: '#94a3b8' }}>mL</Typography>
                          </InputAdornment>
                        ),
                      },
                    }}
                    sx={INPUT_SX}
                  />
                </Box>
              </Box>

              {/* RIG-specific clinical strength (important calculation) */}
              {isRig && (
                <Box sx={{ mt: 2 }}>
                  <Typography
                    component="label"
                    htmlFor="vt-iu-per-ml"
                    sx={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#1e293b', mb: 0.75 }}
                  >
                    Strength (IU per mL){' '}
                    <Box component="span" sx={{ fontWeight: 400, color: '#94a3b8' }}>
                      optional
                    </Box>
                  </Typography>
                  <TextField
                    id="vt-iu-per-ml"
                    fullWidth
                    size="small"
                    type="number"
                    placeholder="e.g. 200 (ERIG) or 150 (HRIG)"
                    value={form.iu_per_ml}
                    onChange={(e) => setForm((prev) => ({ ...prev, iu_per_ml: e.target.value }))}
                    helperText={
                      Number(form.vial_volume_ml) > 0 && Number(form.iu_per_ml) > 0
                        ? `Total per vial: ${Math.round(Number(form.vial_volume_ml) * Number(form.iu_per_ml)).toLocaleString()} IU`
                        : 'ERIG: 200 IU/mL · HRIG: 150 IU/mL'
                    }
                    slotProps={{
                      htmlInput: { min: 1, max: 10000, step: 1 },
                      input: {
                        endAdornment: (
                          <InputAdornment position="end">
                            <Typography sx={{ fontSize: 13, color: '#94a3b8' }}>IU/mL</Typography>
                          </InputAdornment>
                        ),
                      },
                    }}
                    sx={INPUT_SX}
                  />
                </Box>
              )}
            </Box>

            <Divider sx={{ borderColor: '#f1f5f9' }} />

            {/* ── Storage / Cold-chain Notes ── */}
            <Box>
              <Typography
                component="label"
                htmlFor="vt-storage-notes"
                sx={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#1e293b', mb: 0.75 }}
              >
                Storage / cold-chain notes{' '}
                <Box component="span" sx={{ fontWeight: 400, color: '#94a3b8' }}>
                  optional
                </Box>
              </Typography>
              <TextField
                id="vt-storage-notes"
                fullWidth
                size="small"
                multiline
                minRows={2}
                maxRows={4}
                value={form.storage_temperature_notes}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, storage_temperature_notes: e.target.value }))
                }
                placeholder="e.g. Store at +2°C to +8°C. Monitored cold-chain."
                sx={INPUT_SX}
              />
            </Box>
          </Stack>
        </DialogContent>

        {/* ── Dialog Actions ── */}
        <DialogActions sx={{ px: 3, py: 2, bgcolor: '#f8fafc', justifyContent: 'flex-end', gap: 1.5 }}>
          <Button
            type="button"
            onClick={onClose}
            disabled={saving}
            variant="outlined"
            color="inherit"
            sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2 }}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="contained"
            disabled={saving}
            sx={{
              textTransform: 'none',
              fontWeight: 700,
              borderRadius: 2,
              bgcolor: '#059669',
              '&:hover': { bgcolor: '#047857' },
            }}
          >
            {saving ? 'Saving…' : isEdit ? 'Save Changes' : 'Save Vaccine'}
          </Button>
        </DialogActions>
      </Box>

      <BarcodeScannerDialog
        open={scannerOpen}
        title="Scan Vaccine Product Barcode"
        subtitle="Scan the vaccine carton's barcode or GS1 DataMatrix to extract its product GTIN."
        onClose={() => setScannerOpen(false)}
        onDetected={applyScannedBarcode}
      />
    </Dialog>
  );
}
