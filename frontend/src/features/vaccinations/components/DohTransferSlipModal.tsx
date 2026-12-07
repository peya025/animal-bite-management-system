import { useRef, useState } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Box,
  Typography,
  IconButton,
  CircularProgress,
} from '@mui/material';
import { HugeiconsIcon } from '@hugeicons/react';
import { PrinterIcon, Cancel01Icon, Share01Icon, Download01Icon } from '@hugeicons/core-free-icons';
import { useAuth } from '../../../shared/contexts/AuthContext';
import { getGlobalPrintLogos } from '../../../components/print';
import { waitForPrintImages } from '../../../components/print/printReady';
import { downloadElementAsPdf } from '../../../components/print/downloadElementAsPdf';

export interface DohTransferSlipModalProps {
  open: boolean;
  onClose: () => void;
  patient: any;
  incident: any;
  treatmentRecords?: any[];
  transferredToFacility?: string;
  transferReason?: string;
  transferDate?: string;
  diagnosis?: string;
  attendingProvider?: string;
}

function formatGender(raw: unknown): string {
  if (!raw) return '—';
  const normalized = String(raw).trim().toLowerCase();
  if (normalized === 'm' || normalized === 'male') return 'Male';
  if (normalized === 'f' || normalized === 'female') return 'Female';
  return String(raw).trim();
}

function computeAge(patient: any): string {
  if (patient?.age !== undefined && patient?.age !== null && String(patient.age).trim() !== '') {
    return `${patient.age} yrs`;
  }
  if (patient?.date_of_birth) {
    const dob = new Date(patient.date_of_birth);
    if (!Number.isNaN(dob.getTime())) {
      const today = new Date();
      let age = today.getFullYear() - dob.getFullYear();
      const monthDiff = today.getMonth() - dob.getMonth();
      if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dob.getDate())) {
        age -= 1;
      }
      if (age >= 0) return `${age} yrs`;
    }
  }
  return '—';
}

function formatExposureCategory(incident: any): string {
  const raw = incident?.exposure_category || incident?.category;
  let cat = '';
  if (raw) {
    cat = String(raw).replace(/^category\s*/i, '').trim();
  } else if (incident?.severity === 'severe') {
    cat = 'III';
  } else if (incident?.severity === 'minor') {
    cat = 'I';
  } else if (incident?.severity === 'moderate') {
    cat = 'II';
  }
  const type = incident?.exposure_type || incident?.bite_type || '';
  if (!cat) return type || '—';
  return type ? `Category ${cat} (${type})` : `Category ${cat}`;
}

function formatDosePeriod(d: any): string {
  if (d.day_schedule) return String(d.day_schedule);
  if (d.dose_label) return String(d.dose_label);
  if (d.dose_number !== undefined && d.dose_number !== null && String(d.dose_number) !== '') {
    const num = Number(d.dose_number);
    if (!Number.isNaN(num)) return num === 0 ? 'Day 0' : `Day ${num}`;
    return String(d.dose_number);
  }
  return 'Administered';
}

function isRealAdministeredDose(record: any): boolean {
  if (!record || typeof record !== 'object') return false;
  const hasVaccineField = Boolean(
    record.vaccine_brand ||
      record.vaccine_generic ||
      record.vaccine_name ||
      record.day_schedule ||
      record.dose_label ||
      record.route ||
      record.batch_no ||
      record.lot_number ||
      record.administered_at ||
      (record.dose_number !== undefined && record.dose_number !== null)
  );
  if (!hasVaccineField) return false;
  const status = String(record.status || '').toLowerCase();
  if (status === 'pending' || status === 'cancelled' || status === 'skipped' || status === 'not_administered') {
    return false;
  }
  return Boolean(
    status === 'completed' ||
      status === 'administered' ||
      record.administered_at ||
      record.date_given ||
      record.treatment_date
  );
}

export function DohTransferSlipModal({
  open,
  onClose,
  patient,
  incident,
  treatmentRecords = [],
  transferredToFacility,
  transferReason,
  transferDate,
  diagnosis,
  attendingProvider,
}: DohTransferSlipModalProps) {
  const { clinic: authClinic } = useAuth();
  const slipRef = useRef<HTMLDivElement>(null);
  const [printing, setPrinting] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  if (!patient) return null;

  const safeIncident = incident || {};
  const globalLogos = getGlobalPrintLogos(authClinic);
  const leftLogo = globalLogos.leftLogoUrl;
  const rightLogo = globalLogos.rightLogoUrl;

  const provinceName = (authClinic?.province || '').trim();
  const municipalityName = (authClinic?.municipality || '').trim();
  const clinicName = (authClinic?.name || 'Animal Bite Treatment Center (ABTC)').trim();
  const contactPhone = (authClinic?.contact_number || (authClinic as any)?.phone || '').trim();
  const clinicLocation = [municipalityName, provinceName].filter(Boolean).join(', ');

  const administeredDoses = (treatmentRecords || []).filter(isRealAdministeredDose);

  const builtName = [
    patient.last_name ? `${patient.last_name},` : '',
    patient.first_name || '',
    patient.middle_name || '',
  ]
    .filter(Boolean)
    .join(' ')
    .trim();
  const patientName = builtName || patient.full_name || patient.name || '—';

  const ageDisplay = computeAge(patient);
  const genderDisplay = formatGender(patient.gender ?? patient.sex);
  const dob = patient.date_of_birth
    ? new Date(patient.date_of_birth).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : '—';

  const patientAddress =
    patient.address ||
    [patient.purok, patient.barangay, patient.municipality, patient.province].filter(Boolean).join(', ') ||
    '—';

  const masterCaseNo =
    safeIncident.case_number ||
    safeIncident.registry_no ||
    patient.case_number ||
    patient.patient_no ||
    '—';

  const transferDt = transferDate
    ? new Date(transferDate).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : new Date().toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });

  const effectiveFacility = (
    transferredToFacility ||
    safeIncident.transferred_to_facility ||
    safeIncident.referred_to ||
    ''
  ).trim();

  const effectiveReason = (
    transferReason ||
    safeIncident.transfer_reason ||
    safeIncident.reason_for_referral ||
    ''
  ).trim();

  const effectiveDiagnosis = (diagnosis || safeIncident.diagnosis || '').trim();

  const handlePrint = async () => {
    if (!slipRef.current || printing) return;
    setPrinting(true);
    try {
      const slipHtml = slipRef.current.outerHTML;
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);

      const escapedTitleName = patientName
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
      const docHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>DOH Referral &amp; Transfer Slip — ${escapedTitleName}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #000000;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    }
    .doh-transfer-slip-sheet {
      border: none !important;
      box-shadow: none !important;
      border-radius: 0 !important;
      padding: 0 !important;
      color: #000000 !important;
      background: #ffffff !important;
    }
    .no-print { display: none !important; }
  </style>
</head>
<body>${slipHtml}</body>
</html>`;

      iframe.srcdoc = docHtml;
      iframe.onload = () => {
        setTimeout(async () => {
          try {
            if (iframe.contentDocument) {
              await waitForPrintImages(iframe.contentDocument);
            }
            iframe.contentWindow?.focus();
            iframe.contentWindow?.print();
          } catch (err) {
            console.error('Referral slip print failed:', err);
          } finally {
            setTimeout(() => {
              if (document.body.contains(iframe)) {
                document.body.removeChild(iframe);
              }
            }, 2000);
            setPrinting(false);
          }
        }, 300);
      };
    } catch (err) {
      console.error('Referral slip print setup failed:', err);
      setPrinting(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!slipRef.current || downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      const safeSlug = patientName.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'patient';
      await downloadElementAsPdf({
        element: slipRef.current,
        filename: `DOH_Referral_Slip_${safeSlug}.pdf`,
        format: 'a4',
        marginMm: 14,
      });
    } catch (err) {
      console.error('Referral slip PDF download failed:', err);
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="md"
      fullWidth
      slotProps={{
        paper: {
          sx: {
            borderRadius: 3,
            overflow: 'hidden',
            '@media print': {
              boxShadow: 'none',
              border: 'none',
              borderRadius: 0,
              margin: 0,
              maxWidth: '100%',
            },
          },
        },
      }}
    >
      {/* Modal Header (Screen Only) */}
      <DialogTitle
        className="no-print"
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          bgcolor: '#f8fafc',
          borderBottom: '1px solid #e5e7eb',
          py: 1.5,
          px: 3,
          '@media print': { display: 'none' },
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <HugeiconsIcon icon={Share01Icon} size={20} color="#111827" />
          <Typography sx={{ fontWeight: 700, fontSize: 16, color: '#111827' }}>
            DOH Rabies PEP Referral &amp; Transfer Slip
          </Typography>
        </Box>
        <IconButton onClick={onClose} size="small" sx={{ color: '#555555' }}>
          <HugeiconsIcon icon={Cancel01Icon} size={18} />
        </IconButton>
      </DialogTitle>

      {/* Scrollable Preview Area */}
      <DialogContent
        sx={{
          p: { xs: 2, sm: 3.5 },
          bgcolor: '#f3f4f6',
          '@media print': { p: 0, bgcolor: '#ffffff' },
        }}
      >
        <Box
          sx={{
            bgcolor: '#ffffff',
            border: '1px solid #d1d5db',
            borderRadius: '4px',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.06)',
            '@media print': {
              border: 'none',
              boxShadow: 'none',
              borderRadius: 0,
            },
          }}
        >
          {/* Printable A4 Slip — monochrome black/white/gray, pure inline styles so print & PDF match 1:1 */}
          <div
            ref={slipRef}
            className="doh-transfer-slip-sheet"
            style={{
              backgroundColor: '#ffffff',
              padding: '24px',
              color: '#000000',
              fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
              maxWidth: '100%',
              margin: '0 auto',
            }}
          >
            {/* Official Clinic Header */}
            <div
              className="abtc-print-section"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '16px',
                marginBottom: '12px',
              }}
            >
              {leftLogo ? (
                <img
                  key={leftLogo}
                  src={leftLogo}
                  alt="Clinic Seal"
                  style={{ width: 60, height: 60, objectFit: 'contain', flexShrink: 0, filter: 'grayscale(100%)' }}
                  onError={(e) => {
                    e.currentTarget.style.visibility = 'hidden';
                  }}
                />
              ) : (
                <div style={{ width: 60, height: 60, flexShrink: 0 }} />
              )}

              <div style={{ textAlign: 'center', flex: 1, padding: '0 8px' }}>
                <div
                  style={{
                    fontSize: '10.5px',
                    fontWeight: 700,
                    letterSpacing: '0.8px',
                    textTransform: 'uppercase',
                    color: '#333333',
                  }}
                >
                  Republic of the Philippines &bull; Department of Health
                </div>
                <div
                  style={{
                    fontSize: '14px',
                    fontWeight: 800,
                    textTransform: 'uppercase',
                    color: '#000000',
                    marginTop: '3px',
                  }}
                >
                  {clinicName}
                </div>
                {(clinicLocation || contactPhone) && (
                  <div style={{ fontSize: '11px', color: '#444444', marginTop: '2px' }}>
                    {[clinicLocation, contactPhone ? `Contact: ${contactPhone}` : ''].filter(Boolean).join(' • ')}
                  </div>
                )}
              </div>

              {rightLogo ? (
                <img
                  key={rightLogo}
                  src={rightLogo}
                  alt="DOH Seal"
                  style={{ width: 60, height: 60, objectFit: 'contain', flexShrink: 0, filter: 'grayscale(100%)' }}
                  onError={(e) => {
                    e.currentTarget.style.visibility = 'hidden';
                  }}
                />
              ) : (
                <div style={{ width: 60, height: 60, flexShrink: 0 }} />
              )}
            </div>

            <div style={{ height: '1.5px', backgroundColor: '#000000', margin: '10px 0 14px' }} />

            <div style={{ textAlign: 'center', marginBottom: '16px' }}>
              <div
                style={{
                  fontSize: '15px',
                  fontWeight: 900,
                  textTransform: 'uppercase',
                  letterSpacing: '0.5px',
                  color: '#000000',
                }}
              >
                Patient Clinical Transfer &amp; Referral Slip
              </div>
              <div style={{ fontSize: '11px', color: '#444444', fontStyle: 'italic', marginTop: '2px' }}>
                (Post-Exposure Prophylaxis Regimen Continuity)
              </div>
            </div>

            {/* Transfer Context Banner */}
            <div
              className="abtc-print-section"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: '16px',
                padding: '12px 14px',
                marginBottom: '18px',
                backgroundColor: '#f2f2f2',
                border: '1px solid #cccccc',
                borderRadius: '4px',
              }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    fontSize: '10.5px',
                    fontWeight: 700,
                    color: '#333333',
                    textTransform: 'uppercase',
                    letterSpacing: '0.3px',
                  }}
                >
                  Referred / Transferred To Facility
                </div>
                <div
                  style={{
                    fontSize: '13.5px',
                    fontWeight: 800,
                    color: '#000000',
                    marginTop: '3px',
                    wordBreak: 'break-word',
                  }}
                >
                  {effectiveFacility || 'Not specified'}
                </div>
              </div>
              <div style={{ textAlign: 'right', maxWidth: '52%' }}>
                <div style={{ fontSize: '11px', fontWeight: 600, color: '#222222' }}>
                  Transfer Date: <strong style={{ color: '#000000' }}>{transferDt}</strong>
                </div>
                <div
                  style={{
                    fontSize: '11px',
                    color: '#222222',
                    marginTop: '3px',
                    lineHeight: 1.4,
                    wordBreak: 'break-word',
                  }}
                >
                  <strong style={{ color: '#000000' }}>Reason:</strong> {effectiveReason || 'Continuity of PEP Care'}
                </div>
              </div>
            </div>

            {/* Section I: Patient Demographics & Exposure Summary */}
            <div
              className="abtc-print-section"
              style={{
                marginBottom: '18px',
                border: '1px solid #cccccc',
                borderRadius: '4px',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  backgroundColor: '#f2f2f2',
                  padding: '6px 12px',
                  borderBottom: '1px solid #cccccc',
                  fontSize: '11px',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  color: '#000000',
                }}
              >
                I. Patient Demographics &amp; Exposure Summary
              </div>
              <div
                style={{
                  padding: '12px',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  gap: '12px',
                  fontSize: '12px',
                }}
              >
                <div>
                  <div style={{ color: '#555555', fontSize: '10.5px', marginBottom: '2px' }}>Patient Name</div>
                  <div style={{ fontWeight: 700, color: '#000000', wordBreak: 'break-word' }}>{patientName}</div>
                </div>
                <div>
                  <div style={{ color: '#555555', fontSize: '10.5px', marginBottom: '2px' }}>Age / Gender</div>
                  <div style={{ fontWeight: 700, color: '#000000' }}>
                    {ageDisplay} &bull; {genderDisplay}
                  </div>
                </div>
                <div>
                  <div style={{ color: '#555555', fontSize: '10.5px', marginBottom: '2px' }}>Date of Birth</div>
                  <div style={{ fontWeight: 600, color: '#000000' }}>{dob}</div>
                </div>
                <div>
                  <div style={{ color: '#555555', fontSize: '10.5px', marginBottom: '2px' }}>Address</div>
                  <div style={{ fontWeight: 500, color: '#000000', wordBreak: 'break-word' }}>{patientAddress}</div>
                </div>
                <div>
                  <div style={{ color: '#555555', fontSize: '10.5px', marginBottom: '2px' }}>Master Case Number</div>
                  <div style={{ fontWeight: 800, color: '#000000', wordBreak: 'break-word' }}>{masterCaseNo}</div>
                </div>
                <div>
                  <div style={{ color: '#555555', fontSize: '10.5px', marginBottom: '2px' }}>Exposure Category</div>
                  <div style={{ fontWeight: 800, color: '#000000' }}>{formatExposureCategory(safeIncident)}</div>
                </div>

                {effectiveDiagnosis && (
                  <div
                    style={{
                      gridColumn: '1 / -1',
                      borderTop: '1px dashed #cccccc',
                      paddingTop: '8px',
                      marginTop: '2px',
                    }}
                  >
                    <div
                      style={{
                        color: '#555555',
                        fontSize: '10.5px',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        marginBottom: '2px',
                      }}
                    >
                      Doctor&apos;s Diagnosis / Clinical Assessment
                    </div>
                    <div
                      style={{
                        fontWeight: 700,
                        color: '#000000',
                        whiteSpace: 'pre-wrap',
                        fontSize: '12px',
                        lineHeight: 1.45,
                      }}
                    >
                      {effectiveDiagnosis}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Section II: Administered Doses Table */}
            <div
              className="abtc-print-section"
              style={{
                marginBottom: '18px',
                border: '1px solid #cccccc',
                borderRadius: '4px',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  backgroundColor: '#f2f2f2',
                  padding: '6px 12px',
                  borderBottom: '1px solid #cccccc',
                  fontSize: '11px',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  color: '#000000',
                }}
              >
                II. Rabies Vaccination Administered (Historical Record)
              </div>
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  tableLayout: 'fixed',
                  fontSize: '11px',
                }}
              >
                <thead>
                  <tr style={{ backgroundColor: '#f9f9f9', borderBottom: '1px solid #cccccc' }}>
                    <th style={{ width: '13%', padding: '7px 8px', textAlign: 'left', fontWeight: 700, color: '#222222', whiteSpace: 'normal', overflowWrap: 'break-word', wordBreak: 'break-word' }}>
                      Dose
                    </th>
                    <th style={{ width: '15%', padding: '7px 8px', textAlign: 'left', fontWeight: 700, color: '#222222', whiteSpace: 'normal', overflowWrap: 'break-word', wordBreak: 'break-word' }}>
                      Date Given
                    </th>
                    <th style={{ width: '21%', padding: '7px 8px', textAlign: 'left', fontWeight: 700, color: '#222222', whiteSpace: 'normal', overflowWrap: 'break-word', wordBreak: 'break-word' }}>
                      Vaccine Brand
                    </th>
                    <th style={{ width: '11%', padding: '7px 8px', textAlign: 'left', fontWeight: 700, color: '#222222', whiteSpace: 'normal', overflowWrap: 'break-word', wordBreak: 'break-word' }}>
                      Route
                    </th>
                    <th style={{ width: '16%', padding: '7px 8px', textAlign: 'left', fontWeight: 700, color: '#222222', whiteSpace: 'normal', overflowWrap: 'break-word', wordBreak: 'break-word' }}>
                      Batch / Lot #
                    </th>
                    <th style={{ width: '24%', padding: '7px 8px', textAlign: 'left', fontWeight: 700, color: '#222222', whiteSpace: 'normal', overflowWrap: 'break-word', wordBreak: 'break-word' }}>
                      Administered By / Facility
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {administeredDoses.length > 0 ? (
                    administeredDoses.map((d, i) => {
                      const rawDate = d.date_given || d.administered_at || d.treatment_date;
                      const formattedDate = rawDate
                        ? new Date(rawDate).toLocaleDateString('en-US', {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                          })
                        : '—';
                      return (
                        <tr key={i} style={{ borderBottom: '1px solid #e5e5e5' }}>
                          <td style={{ padding: '7px 8px', fontWeight: 700, color: '#000000', wordBreak: 'break-word' }}>
                            {formatDosePeriod(d)}
                          </td>
                          <td style={{ padding: '7px 8px', fontWeight: 600, color: '#000000', wordBreak: 'break-word' }}>
                            {formattedDate}
                          </td>
                          <td style={{ padding: '7px 8px', fontWeight: 600, color: '#000000', wordBreak: 'break-word' }}>
                            {d.vaccine_brand || d.vaccine_name || d.vaccine_generic || '—'}
                          </td>
                          <td style={{ padding: '7px 8px', color: '#000000', wordBreak: 'break-word' }}>{d.route || '—'}</td>
                          <td style={{ padding: '7px 8px', color: '#333333', wordBreak: 'break-word' }}>
                            {d.batch_no || d.lot_number || '—'}
                          </td>
                          <td style={{ padding: '7px 8px', color: '#222222', wordBreak: 'break-word' }}>
                            {d.is_external
                              ? `Transferred-in (${d.external_facility_name || 'External Facility'})`
                              : d.administered_by_name || d.facility_name || clinicName}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td
                        colSpan={6}
                        style={{ padding: '14px 10px', textAlign: 'center', color: '#555555', fontStyle: 'italic' }}
                      >
                        No doses recorded yet (patient transferred prior to administration).
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Instructions for Receiving Facility */}
            <div
              className="abtc-print-section"
              style={{
                padding: '12px 14px',
                backgroundColor: '#f2f2f2',
                border: '1px solid #cccccc',
                borderRadius: '4px',
                marginBottom: '22px',
              }}
            >
              <div
                style={{
                  fontSize: '10.5px',
                  fontWeight: 800,
                  color: '#000000',
                  textTransform: 'uppercase',
                  marginBottom: '4px',
                }}
              >
                Instructions to Receiving Health Facility
              </div>
              <div style={{ fontSize: '11.5px', color: '#222222', lineHeight: 1.55 }}>
                1. Please inspect the patient&apos;s bite wound and verify adherence to the prescribed rabies PEP timeline above.
                <br />
                2. Complete the remaining scheduled follow-up doses (e.g., Day 3, Day 7, Day 28) and RIG administration as clinically indicated using WHO/DOH pre-qualified biologics.
                <br />
                3. For queries or electronic record verification, contact {clinicName}
                {contactPhone ? ` at ${contactPhone}` : ''}.
              </div>
            </div>

            {/* Signature Block */}
            <div
              className="abtc-print-section"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-end',
                gap: '24px',
                paddingTop: '20px',
                borderTop: '1px dashed #cccccc',
              }}
            >
              <div style={{ textAlign: 'center', width: '44%' }}>
                <div
                  style={{
                    borderBottom: '1px solid #000000',
                    paddingBottom: '4px',
                    marginBottom: '5px',
                    minHeight: '24px',
                    fontSize: '12px',
                    fontWeight: 700,
                    color: '#000000',
                  }}
                >
                  {attendingProvider || ''}
                </div>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#000000' }}>
                  Referring Physician / Attending Health Worker
                </div>
                <div style={{ fontSize: '10px', color: '#555555' }}>License / Signature Over Printed Name</div>
              </div>

              <div style={{ textAlign: 'center', width: '44%' }}>
                <div
                  style={{
                    borderBottom: '1px solid #000000',
                    paddingBottom: '4px',
                    marginBottom: '5px',
                    minHeight: '24px',
                  }}
                />
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#000000' }}>
                  Municipal Health Officer (MHO)
                </div>
                <div style={{ fontSize: '10px', color: '#555555' }}>ABTC Supervising Physician</div>
              </div>
            </div>
          </div>
        </Box>
      </DialogContent>

      {/* Modal Actions (Screen Only) */}
      <DialogActions
        className="no-print"
        sx={{
          px: 3,
          py: 1.75,
          bgcolor: '#f8fafc',
          borderTop: '1px solid #e5e7eb',
          justifyContent: 'space-between',
          '@media print': { display: 'none' },
        }}
      >
        <Button onClick={onClose} variant="outlined" sx={{ textTransform: 'none', fontWeight: 600, color: '#374151', borderColor: '#d1d5db' }}>
          Close
        </Button>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
          <Button
            onClick={() => void handleDownloadPdf()}
            disabled={downloadingPdf || printing}
            variant="outlined"
            startIcon={downloadingPdf ? <CircularProgress size={14} /> : <HugeiconsIcon icon={Download01Icon} size={16} />}
            sx={{ textTransform: 'none', fontWeight: 600, borderColor: '#111827', color: '#111827' }}
          >
            {downloadingPdf ? 'Generating PDF…' : 'Download PDF'}
          </Button>
          <Button
            onClick={() => void handlePrint()}
            disabled={printing || downloadingPdf}
            variant="contained"
            startIcon={printing ? <CircularProgress size={14} color="inherit" /> : <HugeiconsIcon icon={PrinterIcon} size={16} />}
            sx={{
              textTransform: 'none',
              fontWeight: 700,
              px: 3,
              bgcolor: '#111827',
              color: '#ffffff',
              '&:hover': { bgcolor: '#000000' },
            }}
          >
            {printing ? 'Opening Printer…' : 'Print Official Slip'}
          </Button>
        </Box>
      </DialogActions>
    </Dialog>
  );
}

export default DohTransferSlipModal;
