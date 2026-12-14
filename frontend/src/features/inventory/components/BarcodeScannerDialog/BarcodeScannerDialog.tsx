import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  IconButton,
  MenuItem,
  Select,
  TextField,
  Typography,
} from '@mui/material';
import {
  Close as CloseIcon,
  QrCodeScanner as ScannerIcon,
  VideocamOffOutlined as CameraOffIcon,
} from '@mui/icons-material';
import type { IScannerControls } from '@zxing/browser';

interface BarcodeScannerDialogProps {
  open: boolean;
  title?: string;
  subtitle?: string;
  onClose: () => void;
  onDetected: (rawCode: string) => void;
}

interface CameraDevice {
  deviceId: string;
  label: string;
}

export default function BarcodeScannerDialog({
  open,
  title = 'Scan Vaccine Barcode',
  subtitle = 'Hold the vaccine carton barcode or GS1 DataMatrix steady inside the frame.',
  onClose,
  onDetected,
}: BarcodeScannerDialogProps) {
  if (!open) return null;

  return (
    <BarcodeScannerDialogBody
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      onDetected={onDetected}
    />
  );
}

function BarcodeScannerDialogBody({
  title,
  subtitle,
  onClose,
  onDetected,
}: Omit<BarcodeScannerDialogProps, 'open'>) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const detectedRef = useRef(false);

  const [cameras, setCameras] = useState<CameraDevice[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [initializing, setInitializing] = useState(true);
  const [cameraError, setCameraError] = useState<string>('');
  const [manualCode, setManualCode] = useState('');

  const stopCamera = () => {
    try {
      controlsRef.current?.stop();
    } catch {
      // Ignore stop errors on already-stopped tracks
    }
    controlsRef.current = null;

    const video = videoRef.current;
    if (video && video.srcObject instanceof MediaStream) {
      video.srcObject.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    }
  };

  useEffect(() => {
    let cancelled = false;
    detectedRef.current = false;

    const startScanner = async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          'Camera scanning is unavailable in this browser or requires an HTTPS connection. Type the barcode or use a USB scanner below.'
        );
        setInitializing(false);
        return;
      }

      setInitializing(true);
      setCameraError('');

      try {
        const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
          import('@zxing/browser'),
          import('@zxing/library'),
        ]);

        if (cancelled) return;

        const hints = new Map();
        hints.set(DecodeHintType.POSSIBLE_FORMATS, [
          BarcodeFormat.EAN_13,
          BarcodeFormat.EAN_8,
          BarcodeFormat.UPC_A,
          BarcodeFormat.UPC_E,
          BarcodeFormat.CODE_128,
          BarcodeFormat.CODE_39,
          BarcodeFormat.ITF,
          BarcodeFormat.DATA_MATRIX,
          BarcodeFormat.QR_CODE,
        ]);
        hints.set(DecodeHintType.TRY_HARDER, true);

        const reader = new BrowserMultiFormatReader(hints, {
          delayBetweenScanAttempts: 180,
          delayBetweenScanSuccess: 600,
        });

        let deviceIdToUse = selectedDeviceId;
        try {
          const devices = await BrowserMultiFormatReader.listVideoInputDevices();
          if (!cancelled && devices.length > 0) {
            const mapped = devices.map((d, idx) => ({
              deviceId: d.deviceId,
              label: d.label || `Camera ${idx + 1}`,
            }));
            setCameras(mapped);

            if (!deviceIdToUse) {
              const rear = mapped.find((d) => /back|rear|environment/i.test(d.label));
              deviceIdToUse = rear?.deviceId ?? mapped[0].deviceId;
              setSelectedDeviceId(deviceIdToUse);
            }
          }
        } catch {
          // Proceed with default environment constraint if enumeration requires prior permission
        }

        if (cancelled || !videoRef.current) return;

        const constraints: MediaStreamConstraints = deviceIdToUse
          ? { video: { deviceId: { exact: deviceIdToUse } } }
          : { video: { facingMode: { ideal: 'environment' } } };

        const controls = await reader.decodeFromConstraints(
          constraints,
          videoRef.current,
          (result) => {
            if (cancelled || detectedRef.current || !result) return;
            const text = result.getText()?.trim();
            if (!text) return;

            detectedRef.current = true;
            stopCamera();
            onDetected(text);
            onClose();
          }
        );

        if (cancelled) {
          controls.stop();
          return;
        }

        controlsRef.current = controls;
        setInitializing(false);
      } catch (err: unknown) {
        if (cancelled) return;
        const name = err instanceof Error ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setCameraError(
            'Camera permission was denied. Allow camera access in your browser address bar, or enter the barcode manually below.'
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setCameraError(
            'No webcam or camera was detected on this device. You can type the barcode or use a USB scanner below.'
          );
        } else {
          setCameraError(
            'Could not start the camera scanner. Make sure no other app is using the camera, or type the barcode below.'
          );
        }
        setInitializing(false);
      }
    };

    void startScanner();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [selectedDeviceId, onDetected, onClose]);

  const handleManualApply = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualCode.trim();
    if (!trimmed) return;
    stopCamera();
    onDetected(trimmed);
    onClose();
  };

  return (
    <Dialog
      open
      onClose={() => {
        stopCamera();
        onClose();
      }}
      maxWidth="xs"
      fullWidth
      aria-labelledby="barcode-scanner-dialog-title"
      sx={{ zIndex: 1500 }}
      slotProps={{
        paper: {
          sx: {
            borderRadius: 3,
            overflow: 'hidden',
            maxWidth: 460,
          },
        },
      }}
    >
      <DialogTitle
        id="barcode-scanner-dialog-title"
        sx={{
          px: 2.5,
          py: 2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid #f1f5f9',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
          <Box
            sx={{
              width: 34,
              height: 34,
              borderRadius: 2,
              bgcolor: '#ecfdf5',
              color: '#059669',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <ScannerIcon sx={{ fontSize: 19 }} />
          </Box>
          <Box>
            <Typography sx={{ fontWeight: 700, fontSize: 15.5, color: '#0f172a', lineHeight: 1.2 }}>
              {title}
            </Typography>
            <Typography sx={{ fontSize: 12, color: '#64748b', mt: 0.25 }}>
              Supports 1D barcodes &amp; 2D GS1 DataMatrix
            </Typography>
          </Box>
        </Box>
        <IconButton
          size="small"
          aria-label="Close scanner"
          onClick={() => {
            stopCamera();
            onClose();
          }}
          sx={{ color: '#94a3b8' }}
        >
          <CloseIcon fontSize="small" />
        </IconButton>
      </DialogTitle>

      <DialogContent sx={{ p: 2.5 }}>
        <Typography sx={{ fontSize: 12.5, color: '#475569', mb: 1.75 }}>
          {subtitle}
        </Typography>

        {cameras.length > 1 && !cameraError && (
          <FormControl fullWidth size="small" sx={{ mb: 1.5 }}>
            <Select
              value={selectedDeviceId}
              onChange={(e) => {
                stopCamera();
                setSelectedDeviceId(e.target.value);
              }}
              sx={{ borderRadius: '10px', fontSize: 13 }}
            >
              {cameras.map((cam) => (
                <MenuItem key={cam.deviceId} value={cam.deviceId}>
                  {cam.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        )}

        {/* Camera viewfinder */}
        <Box
          sx={{
            position: 'relative',
            width: '100%',
            aspectRatio: '4 / 3',
            borderRadius: '12px',
            overflow: 'hidden',
            bgcolor: '#0f172a',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            mb: 2,
          }}
        >
          {cameraError ? (
            <Box sx={{ p: 2.5, textAlign: 'center', color: '#cbd5e1' }}>
              <CameraOffIcon sx={{ fontSize: 36, color: '#64748b', mb: 1 }} />
              <Typography sx={{ fontSize: 12.5, lineHeight: 1.5, color: '#cbd5e1' }}>
                {cameraError}
              </Typography>
            </Box>
          ) : (
            <>
              <video
                ref={videoRef}
                muted
                playsInline
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  display: 'block',
                }}
              />
              {initializing && (
                <Box
                  sx={{
                    position: 'absolute',
                    inset: 0,
                    bgcolor: 'rgba(15, 23, 42, 0.72)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 1,
                    color: '#e2e8f0',
                  }}
                >
                  <CircularProgress size={26} sx={{ color: '#10b981' }} />
                  <Typography sx={{ fontSize: 12.5 }}>Starting camera…</Typography>
                </Box>
              )}
              {!initializing && (
                <Box
                  aria-hidden="true"
                  sx={{
                    position: 'absolute',
                    inset: '18% 12%',
                    border: '2px solid rgba(16, 185, 129, 0.9)',
                    borderRadius: '10px',
                    boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.35)',
                    pointerEvents: 'none',
                  }}
                />
              )}
            </>
          )}
        </Box>

        {/* Manual / USB fallback */}
        <Box component="form" onSubmit={handleManualApply} sx={{ display: 'flex', gap: 1 }}>
          <TextField
            fullWidth
            size="small"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="Or type / scan with USB scanner…"
            slotProps={{ htmlInput: { spellCheck: false } }}
            sx={{
              '& .MuiOutlinedInput-root': {
                borderRadius: '10px',
                bgcolor: '#f8fafc',
              },
            }}
          />
          <Button
            type="submit"
            variant="contained"
            disabled={!manualCode.trim()}
            sx={{
              textTransform: 'none',
              fontWeight: 700,
              borderRadius: '10px',
              px: 2,
              bgcolor: '#059669',
              whiteSpace: 'nowrap',
              '&:hover': { bgcolor: '#047857' },
            }}
          >
            Use code
          </Button>
        </Box>

        {!cameraError && !initializing && (
          <Alert severity="info" sx={{ mt: 1.5, py: 0.25, fontSize: 12, borderRadius: '10px' }}>
            Tip: Good lighting and holding the carton 15–25 cm from the lens improves scan speed.
          </Alert>
        )}
      </DialogContent>

      <DialogActions sx={{ px: 2.5, py: 1.5, bgcolor: '#f8fafc' }}>
        <Button
          onClick={() => {
            stopCamera();
            onClose();
          }}
          variant="outlined"
          color="inherit"
          sx={{ textTransform: 'none', fontWeight: 600, borderRadius: 2 }}
        >
          Cancel
        </Button>
      </DialogActions>
    </Dialog>
  );
}
