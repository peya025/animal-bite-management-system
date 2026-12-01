import { printWhenReady } from '../../../components/print/printReady';
import { useState } from 'react';
import { useTheme } from '@mui/material';
import { formatPhilHealthNumber } from '../../../shared/utils';
import { ConfirmationDialog } from '../../../components/feedback';
import { getGlobalPrintLogos } from '../../../components/print';
import { SegmentedControl } from '../../vaccinations/components/form3';


// ─── Types ────────────────────────────────────────────────────
interface VaccinationRow {
  period: string;
  route: 'ID' | 'IM' | '';
  date: string;
  givenBy: string;
  signature: string;
}

interface TreatmentRecord {
  id: string;
  date: string;
  registryNo: string;
  hospitalNo: string;
  referredBy: string;
  philhealthPin: string;
  philhealthType: 'member' | 'dependent' | '';
  patientName: string;
  age: string;
  dateOfBirth: string;
  address: string;
  sex: 'male' | 'female' | '';
  exposure: 'I' | 'II' | 'III' | '';
  dateOfExposure: string;
  dateTreatmentStarted: string;
  placeOfExposure: string;
  // Mode of Exposure
  modeNibbling: boolean;
  modeNibblingWounded: boolean;
  modeScratch: boolean;
  modeTransdermal: boolean;
  modeIngestion: boolean;
  // Body Part
  bodyHeadNeck: boolean;
  bodyOther: boolean;
  bodyNA: boolean;
  // Animal
  animalDog: boolean;
  animalOther: string;
  // History
  pastHistoryYes: boolean;
  pastHistorySpecify: string;
  pepCompleted: 'yes' | 'no' | '';
  // Vaccination rows
  vaccinations: VaccinationRow[];
  icd10: string;
  createdAt: string;
}

const defaultVaccinations: VaccinationRow[] = [
  { period: 'Day 0',    route: '', date: '', givenBy: '', signature: '' },
  { period: 'Day 3',    route: '', date: '', givenBy: '', signature: '' },
  { period: 'Day 7',    route: '', date: '', givenBy: '', signature: '' },
  { period: 'Day 28',   route: '', date: '', givenBy: '', signature: '' },
  { period: 'Booster 1',route: '', date: '', givenBy: '', signature: '' },
  { period: 'Booster 2',route: '', date: '', givenBy: '', signature: '' },
  { period: 'ERIG',     route: '', date: '', givenBy: '', signature: '' },
  { period: 'TT',       route: '', date: '', givenBy: '', signature: '' },
  { period: 'ATS',      route: '', date: '', givenBy: '', signature: '' },
];

const emptyRecord = (): Omit<TreatmentRecord, 'id' | 'createdAt'> => ({
  date: '', registryNo: '', hospitalNo: '', referredBy: '', philhealthPin: '',
  philhealthType: '', patientName: '', age: '', dateOfBirth: '', address: '',
  sex: '', exposure: '', dateOfExposure: '', dateTreatmentStarted: '',
  placeOfExposure: '', modeNibbling: false, modeNibblingWounded: false,
  modeScratch: false, modeTransdermal: false, modeIngestion: false,
  bodyHeadNeck: false, bodyOther: false, bodyNA: false,
  animalDog: false, animalOther: '', pastHistoryYes: false, pastHistorySpecify: '',
  pepCompleted: '', vaccinations: defaultVaccinations.map(v => ({ ...v })), icd10: '',
});

// ─── Helpers ─────────────────────────────────────────────────
const fmtDate = (iso: string) => iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';

function getActiveClinicInfo() {
  let clinic: any = null;
  try {
    const raw = localStorage.getItem('clinicData');
    if (raw) clinic = JSON.parse(raw);
  } catch {
    clinic = null;
  }
  const logos = getGlobalPrintLogos(clinic);
  return {
    clinic,
    name: (clinic?.name || 'Tagoloan Animal Bite Treatment Center').trim(),
    province: (clinic?.province || 'Misamis Oriental').trim(),
    municipality: (clinic?.municipality || 'Tagoloan').trim(),
    dohAccreditation: clinic?.doh_accreditation_no || '2022-10-037',
    philhealthAccreditation: clinic?.philhealth_accreditation_no || 'B10034377',
    contactNumber: clinic?.contact_number || (clinic as any)?.phone || '',
    leftLogoUrl: logos.leftLogoUrl,
    rightLogoUrl: logos.rightLogoUrl,
  };
}

// ─── Print handler (Clinic Copy — Photo 1) ───────────────────
function printRecord(rec: TreatmentRecord) {
  const win = window.open('', '_blank', 'width=920,height=850');
  if (!win) return;

  const clinicInfo = getActiveClinicInfo();
  const userData = localStorage.getItem('userData');
  const printedBy = userData ? (JSON.parse(userData)?.name ?? '') : '';

  const vaxRows = rec.vaccinations.map(v => {
    const isProph = v.period.startsWith('ERIG') || v.period === 'TT' || v.period === 'ATS';
    const routeCell = isProph
      ? ''
      : `${v.route === 'ID' ? '(X)' : '( )'} ID &nbsp;&nbsp; ${v.route === 'IM' ? '(X)' : '( )'} IM`;
    const periodLabel = v.period === 'ERIG'
      ? `ERIG <span style="border-bottom:1px solid #000;display:inline-block;width:54px">&nbsp;</span> ml`
      : v.period;
    return `
      <tr>
        <td style="font-weight:600;text-align:left">${periodLabel}</td>
        <td style="text-align:center;white-space:nowrap">${routeCell}</td>
        <td>${v.date || ''}</td>
        <td>${v.givenBy || ''}</td>
        <td>${v.signature || ''}</td>
      </tr>`;
  }).join('');

  win.document.write(`<!DOCTYPE html><html><head>
    <title>${clinicInfo.name} — Clinic Copy</title>
    <style>
      *{box-sizing:border-box;margin:0;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      @page{size:auto;margin:10mm 12mm}
      body{font-family:Arial,Helvetica,sans-serif;font-size:9pt;padding:18px 24px;color:#000;background:#fff;line-height:1.35;width:100%;max-width:190mm;margin:0 auto}
      .clinic-title{text-align:center;font-size:12pt;font-weight:800;text-transform:uppercase;letter-spacing:0.4px;margin-bottom:12px}
      .top{display:grid;grid-template-columns:1.15fr 0.85fr;gap:4px 16px;margin-bottom:3px}
      .fl{display:flex;align-items:baseline;gap:4px;margin-bottom:3px;font-size:9pt}
      .fl .lbl{white-space:nowrap;font-weight:700}
      .fl .ln{flex:1;border-bottom:1px solid #000;min-width:45px;padding:0 4px}
      .two{display:grid;grid-template-columns:1.15fr 1fr;gap:0 16px;margin-top:8px}
      .sec{font-weight:700;font-size:9pt;margin-bottom:2px}
      .cb{font-size:8.8pt;margin-bottom:2px}
      .il{display:flex;gap:12px;flex-wrap:wrap;align-items:baseline;font-size:9pt;margin-bottom:3px}
      .bottom-wrap{display:flex;align-items:center;gap:14px;margin-top:10px}
      table{width:100%;border-collapse:collapse;border:1.5px solid #000;font-size:8.5pt}
      th,td{border:1px solid #000;padding:3px 5px;text-align:center}
      th{font-weight:700;background:#fff}
      tr{break-inside:avoid;page-break-inside:avoid}
      .icd-box{width:110px;text-align:center;flex-shrink:0}
      .icd-box .icd-lbl{font-weight:700;font-size:9pt;margin-bottom:8px}
      .icd-box .icd-val{border-bottom:1.5px solid #000;min-height:18px;font-size:9pt}
      @media print{body{padding:0}}
    </style>
  </head><body>
    <div class="clinic-title">${clinicInfo.name}</div>
    <div class="top">
      <div>
        <div class="fl"><span class="lbl">Date:</span><span class="ln">${rec.date || ''}</span></div>
        <div class="fl"><span class="lbl">DOH Accreditation No:</span><span class="ln" style="font-weight:700">${clinicInfo.dohAccreditation}</span></div>
        <div class="fl"><span class="lbl">Philhealth Accreditation Number:</span><span class="ln" style="font-weight:700">${clinicInfo.philhealthAccreditation}</span></div>
        <div class="fl"><span class="lbl">Philhealth Identification Number (PIN):</span><span class="ln">${rec.philhealthPin || ''}</span></div>
      </div>
      <div>
        <div class="fl"><span class="lbl">Registry No:</span><span class="ln">${rec.registryNo || ''}</span></div>
        <div class="fl"><span class="lbl">Hospital No:</span><span class="ln">${rec.hospitalNo || ''}</span></div>
        <div class="fl"><span class="lbl">Referred by:</span><span class="ln">${rec.referredBy || ''}</span></div>
        <div class="il" style="margin-top:2px">
          <span>${rec.philhealthType === 'member' ? '(X)' : '( )'} Member</span>
          <span>${rec.philhealthType === 'dependent' ? '(X)' : '( )'} Dependent</span>
        </div>
      </div>
    </div>
    <div class="fl"><span class="lbl">Patient Name:</span><span class="ln">${rec.patientName || ''}</span><span class="lbl" style="margin-left:10px">Age:</span><span class="ln" style="max-width:48px;text-align:center">${rec.age || ''}</span><span class="lbl" style="margin-left:8px">Date of Birth:</span><span class="ln" style="max-width:110px">${rec.dateOfBirth || ''}</span></div>
    <div class="fl"><span class="lbl">Address:</span><span class="ln">${rec.address || ''}</span><span style="margin-left:10px;white-space:nowrap"><strong>Sex:</strong> ${rec.sex === 'male' ? '(X)' : '( )'} Male &nbsp; ${rec.sex === 'female' ? '(X)' : '( )'} Female</span></div>
    <div class="il">
      <span><strong>Exposure:</strong> &nbsp;${rec.exposure === 'I' ? '(X)' : '( )'} I &nbsp;&nbsp;${rec.exposure === 'II' ? '(X)' : '( )'} II &nbsp;&nbsp;${rec.exposure === 'III' ? '(X)' : '( )'} III</span>
      <span class="lbl" style="margin-left:6px">Date of Exposure:</span><span class="ln" style="min-width:80px">${rec.dateOfExposure || ''}</span>
      <span class="lbl" style="margin-left:6px">Date Treatment Started:</span><span class="ln" style="min-width:80px">${rec.dateTreatmentStarted || ''}</span>
    </div>
    <div class="fl"><span class="lbl">Place of Exposure:</span><span class="ln">${rec.placeOfExposure || ''}</span></div>
    <div class="two">
      <div>
        <div class="sec">1. Mode of Animal Exposure</div>
        <div class="cb">${rec.modeNibbling ? '(X)' : '( )'} Nibbling/Licking of uncovered skin</div>
        <div class="cb">${rec.modeNibblingWounded ? '(X)' : '( )'} Nibbling/Licking of wounded/broken skin</div>
        <div class="cb">${rec.modeScratch ? '(X)' : '( )'} Scratch / Abrasion</div>
        <div class="cb">${rec.modeTransdermal ? '(X)' : '( )'} Transdermal Bite</div>
        <div class="cb">${rec.modeIngestion ? '(X)' : '( )'} Handling / Ingestion of raw infected meat</div>
        <div class="il" style="margin-top:4px"><span class="lbl">4. Past History of animal bite:</span><span>${rec.pastHistoryYes ? '(X)' : '( )'} Yes</span><span>${!rec.pastHistoryYes ? '(X)' : '( )'} No</span></div>
      </div>
      <div>
        <div class="sec">2. Body Part Affected Exposed</div>
        <div class="cb">${rec.bodyHeadNeck ? '(X)' : '( )'} Head and/or neck</div>
        <div class="cb">${rec.bodyOther ? '(X)' : '( )'} other parts of the body</div>
        <div class="cb">${rec.bodyNA ? '(X)' : '( )'} N / A if Ingestion mode</div>
        <div class="il" style="margin-top:6px"><span class="lbl">3. Type of Animal</span><span>${rec.animalDog ? '(X)' : '( )'} Dog</span><span>${rec.animalOther ? '(X)' : '( )'} Others: <span style="border-bottom:1px solid #000;display:inline-block;min-width:65px">${rec.animalOther || '&nbsp;'}</span></span></div>
        <div class="fl" style="margin-top:3px"><span>If yes, specify dates:</span><span class="ln">${rec.pastHistorySpecify || ''}</span></div>
        <div class="il"><span>Was PEP Immunization completed:</span><span>${rec.pepCompleted === 'yes' ? '(X)' : '( )'} Yes &nbsp; ${rec.pepCompleted === 'no' ? '(X)' : '( )'} No</span></div>
      </div>
    </div>
    <div class="bottom-wrap">
      <div style="flex:1">
        <table>
          <thead>
            <tr><th colspan="5" style="text-align:center">Period Exposure Vaccination Record</th></tr>
            <tr><th style="width:20%;text-align:left">Period</th><th style="width:24%">Adm Route</th><th style="width:19%">Date</th><th style="width:19%">Given by</th><th style="width:18%">Signature</th></tr>
          </thead>
          <tbody>${vaxRows}</tbody>
        </table>
      </div>
      <div class="icd-box">
        <div class="icd-lbl">ICD 10 Code</div>
        <div class="icd-val">${rec.icd10 || '&nbsp;'}</div>
      </div>
    </div>
    <div style="margin-top:16px;padding-top:6px;border-top:1px solid #000;display:flex;justify-content:space-between;font-size:7.5pt;color:#444">
      <span>Clinic Copy — ${clinicInfo.name}</span>
      <span>Printed by: ${printedBy} | ${new Date().toLocaleString()}</span>
    </div>
  </body></html>`);
  win.document.close(); win.focus();
  void printWhenReady(win, true);
}

// ─── Patient Copy Print handler (Photo 2) ─────────────────────
function printPatientCopy(rec: TreatmentRecord) {
  const win = window.open('', '_blank', 'width=700,height=900');
  if (!win) return;

  const clinicInfo = getActiveClinicInfo();
  const primaryDoses = rec.vaccinations.filter(v => ['Day 0', 'Day 3', 'Day 7', 'Day 28'].includes(v.period));
  const firstRoute = primaryDoses.find(v => v.route)?.route || '';
  const erigRow = rec.vaccinations.find(v => v.period === 'ERIG');
  const ttRow = rec.vaccinations.find(v => v.period === 'TT');
  const atsRow = rec.vaccinations.find(v => v.period === 'ATS');
  const givenCount = primaryDoses.filter(v => Boolean(v.date)).length;
  const isBite = Boolean(rec.modeTransdermal || rec.modeScratch);
  const isNoneBite = Boolean(!isBite && (rec.modeNibbling || rec.modeNibblingWounded || rec.modeIngestion));
  const biteSite = rec.bodyHeadNeck ? 'Head and/or neck' : rec.bodyOther ? 'Other parts of the body' : '';
  const medGiven = [
    erigRow?.date ? 'ERIG' : '',
    ttRow?.date ? 'TT' : '',
    atsRow?.date ? 'ATS' : '',
  ].filter(Boolean).join(', ');

  const doseRows = primaryDoses.map(v => `
      <tr style="height:20px">
        <td style="font-weight:700;text-align:center;white-space:nowrap">${v.period}</td>
        <td style="text-align:center">${v.signature || v.givenBy || ''}</td>
        <td></td>
        <td>${v.date || ''}</td>
      </tr>`).join('');

  win.document.write(`<!DOCTYPE html><html><head>
    <title>Patient Copy — Treatment Record</title>
    <style>
      *{box-sizing:border-box;margin:0;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      @page{size:auto;margin:7mm 8mm}
      body{font-family:Arial,Helvetica,sans-serif;font-size:8.8pt;padding:12px 16px;color:#000;background:#fff;line-height:1.32;width:100%;max-width:160mm;margin:0 auto}
      .header-box{border:1.5px solid #000;padding:6px 10px;text-align:center;margin-bottom:8px}
      .header-box h2{font-size:11.5pt;font-weight:800;text-transform:uppercase;letter-spacing:0.4px;margin-bottom:1px}
      .header-box p{font-size:9.5pt;font-weight:700;text-transform:uppercase;font-style:italic}
      h3{text-align:center;font-size:11pt;font-weight:800;font-style:italic;text-transform:uppercase;margin-bottom:8px;letter-spacing:0.4px}
      .fl{display:flex;align-items:baseline;gap:4px;margin-bottom:3px}
      .fl .lbl{white-space:nowrap}
      .fl .ln{flex:1;border-bottom:1px solid #000;min-width:0;padding:0 4px;font-weight:600}
      .sec{font-weight:700;font-size:9.5pt;text-transform:uppercase;margin:8px 0 3px;break-after:avoid;page-break-after:avoid}
      .row{margin-bottom:3px}
      table{width:100%;border-collapse:collapse;border:1.5px solid #000;margin:4px 0 8px;font-size:8.5pt;table-layout:fixed}
      th,td{border:1px solid #000;padding:2.5px 4px;text-align:left}
      th{font-weight:700;background:#fff;text-align:center}
      tr{break-inside:avoid;page-break-inside:avoid}
      @media print{body{padding:0;font-size:clamp(7.5pt,1.85vw,9.2pt);line-height:1.28}}
    </style>
  </head><body>
    <div class="header-box">
      <h2>${clinicInfo.name}</h2>
      <p>${[clinicInfo.municipality, clinicInfo.province].filter(Boolean).join(' ')}</p>
    </div>
    <h3>TREATMENT RECORD</h3>

    <div class="fl"><span class="lbl">Registration No.</span><span class="ln" style="white-space:nowrap">${rec.registryNo || ''}</span><span class="lbl" style="margin-left:4px">Date Registered</span><span class="ln" style="white-space:nowrap">${rec.date || ''}</span></div>
    <div class="fl"><span class="lbl">Name:</span><span class="ln">${rec.patientName || ''}</span><span class="lbl" style="margin-left:4px">Age:</span><span class="ln" style="flex:0 0 36px;text-align:center">${rec.age || ''}</span></div>
    <div class="fl"><span class="lbl">Address:</span><span class="ln">${rec.address || ''}</span><span style="margin-left:4px;white-space:nowrap">Sex: ${rec.sex === 'male' ? '(X)' : '( )'} M ${rec.sex === 'female' ? '(X)' : '( )'} F</span></div>
    <div class="fl"><span class="lbl">Contact Number:</span><span class="ln" style="max-width:60%"></span></div>

    <div class="sec">HISTORY OF EXPOSURE</div>
    <div class="fl"><span class="lbl">Date:</span><span class="ln" style="flex:0 1 32%;white-space:nowrap">${rec.dateOfExposure || ''}</span><span class="lbl" style="margin-left:4px">Place:</span><span class="ln">${rec.placeOfExposure || ''}</span></div>
    <div class="fl"><span class="lbl">Type: ${isBite ? '(X)' : '( )'} Bite ${isNoneBite ? '(X)' : '( )'} None &nbsp;Bite Site:</span><span class="ln">${biteSite}</span></div>
    <div class="row">Source of Exposure: &nbsp;${rec.exposure === 'I' ? '(X)' : '( )'} 1 &nbsp;${rec.exposure === 'II' ? '(X)' : '( )'} 2 &nbsp;${rec.exposure === 'III' ? '(X)' : '( )'} 3</div>
    <div class="row">Washing of Site: &nbsp;( ) Yes &nbsp;( ) No</div>
    <div class="fl"><span class="lbl">RIG date given:</span><span class="ln" style="flex:0 1 30%;white-space:nowrap">${erigRow?.date || ''}</span><span class="lbl">at</span><span class="ln">${erigRow?.date ? clinicInfo.name : ''}</span></div>

    <div class="sec">POST EXPOSURE IMMUNIZATION</div>
    <table>
      <thead>
        <tr>
          <th style="width:18%;white-space:nowrap">DOSE</th>
          <th style="width:24%">SIGNATURE</th>
          <th style="width:28%">COST RECOVERY</th>
          <th style="width:30%">REMARKS</th>
        </tr>
      </thead>
      <tbody>${doseRows}</tbody>
    </table>

    <div class="row">Route : &nbsp;${firstRoute === 'ID' ? '(X)' : '( )'} ID &nbsp;${firstRoute === 'IM' ? '(X)' : '( )'} IM</div>
    <div class="row">Vaccine: Brand Name: &nbsp;( ) Verorab &nbsp;( ) Speeda &nbsp;( ) Vaxirab</div>
    <div class="row" style="padding-left:44px">Generic Name &nbsp;( ) PVRV &nbsp;( ) PCEC</div>
    <div class="fl"><span class="lbl">Batch/ Lot No.</span><span class="ln"></span><span class="lbl" style="margin-left:4px">Expiration Date:</span><span class="ln"></span></div>
    <div class="row">Outcome of vaccination: &nbsp;${rec.pepCompleted === 'yes' || givenCount >= 3 ? '(X)' : '( )'} Complete &nbsp;${rec.pepCompleted === 'no' || (givenCount > 0 && givenCount < 3) ? '(X)' : '( )'} Incomplete</div>
    <div class="fl"><span class="lbl">TT Vaccination Status:</span><span class="ln">${ttRow?.date ? `Given (${ttRow.date})` : ''}</span></div>
    <div class="fl"><span class="lbl">Medication Given:</span><span class="ln">${medGiven}</span></div>
    <div class="fl"><span class="lbl">Remarks:</span><span class="ln"></span></div>
  </body></html>`);
  win.document.close(); win.focus();
  void printWhenReady(win, true);
}

// ─── Form Modal ────────────────────────────────────────────────
interface FormProps { record: Omit<TreatmentRecord,'id'|'createdAt'>; onChange: (r: Omit<TreatmentRecord,'id'|'createdAt'>) => void; isDark?: boolean; }

function TreatmentForm({ record: r, onChange, isDark = false }: FormProps) {
  const set = (field: string, value: unknown) => onChange({ ...r, [field]: value });
  const vaxSet = (i: number, field: keyof VaccinationRow, value: string) => {
    const rows = r.vaccinations.map((v, idx) => idx === i ? { ...v, [field]: value } : v);
    onChange({ ...r, vaccinations: rows });
  };

  const inp: React.CSSProperties = {
    padding: '8px 12px',
    border: isDark ? '1px solid rgba(163, 230, 53, 0.25)' : '1px solid #d1d5db',
    borderRadius: 8,
    fontSize: 13,
    fontFamily: 'inherit',
    width: '100%',
    outline: 'none',
    boxSizing: 'border-box',
    background: isDark ? '#0b140f' : '#ffffff',
    color: isDark ? '#f8fafc' : '#111827',
  };
  const lbl: React.CSSProperties = { fontSize: 11, fontWeight: 700, color: isDark ? '#a7f3d0' : '#374151', display: 'block', marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.03em' };
  const sec: React.CSSProperties = { fontSize: 12, fontWeight: 800, color: isDark ? '#a3e635' : '#10b981', textTransform: 'uppercase', letterSpacing: '0.5px', margin: '0 0 14px', paddingBottom: 8, borderBottom: isDark ? '1px solid rgba(163, 230, 53, 0.2)' : '1px solid #ecfdf5' };

  return (
    <div style={{ fontFamily: 'inherit' }}>

      {/* ── Header info ── */}
      <p style={sec}>Patient &amp; Registration Information</p>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px 16px', marginBottom: 18 }}>
        <div><label style={lbl}>Date</label><input style={inp} type="date" value={r.date} onChange={e=>set('date',e.target.value)} max={new Date().toISOString().split('T')[0]} /></div>
        <div><label style={lbl}>Registry No.</label><input style={inp} value={r.registryNo} onChange={e=>set('registryNo',e.target.value)} /></div>
        <div><label style={lbl}>Hospital No.</label><input style={inp} value={r.hospitalNo} onChange={e=>set('hospitalNo',e.target.value)} /></div>
        <div><label style={lbl}>Referred by</label><input style={inp} value={r.referredBy} onChange={e=>set('referredBy',e.target.value)} /></div>
        <div style={{gridColumn:'1/-1'}}><label style={lbl}>PhilHealth Identification Number (PIN)</label>
          <div style={{display:'flex',gap:10,alignItems:'center'}}>
            <input style={{...inp,flex:1}} value={r.philhealthPin} onChange={e=>set('philhealthPin',formatPhilHealthNumber(e.target.value))} maxLength={14} placeholder="XX-XXXXXXXXX-X"/>
            <select style={{...inp,width:'auto'}} value={r.philhealthType} onChange={e=>set('philhealthType',e.target.value)}>
              <option value="">— Select —</option>
              <option value="member">Member</option>
              <option value="dependent">Dependent</option>
            </select>
          </div>
        </div>
        {/* Row 1: Patient Name & Date of Birth */}
        <div><label style={lbl}>Patient Name <span style={{color:'#ef4444'}}>*</span></label><input style={inp} value={r.patientName} onChange={e=>set('patientName',e.target.value)} placeholder="Last, First Middle" /></div>
        <div><label style={lbl}>Date of Birth</label><input style={inp} type="date" value={r.dateOfBirth} onChange={e=>set('dateOfBirth',e.target.value)} max={new Date().toISOString().split('T')[0]} /></div>
        {/* Row 2: Age & Sex */}
        <div><label style={lbl}>Age</label><input style={inp} value={r.age} onChange={e=>set('age',e.target.value)} placeholder="e.g. 25" /></div>
        <div><label style={lbl}>Sex</label>
          <div style={{display:'flex',gap:16,paddingTop:6,minHeight:38,alignItems:'center'}}>
            <label style={{display:'flex',alignItems:'center',gap:6,fontSize:13,color:isDark?'#f8fafc':'#111827'}}><input type="radio" checked={r.sex==='male'} onChange={()=>set('sex','male')} style={{accentColor:'#10b981'}} /> Male</label>
            <label style={{display:'flex',alignItems:'center',gap:6,fontSize:13,color:isDark?'#f8fafc':'#111827'}}><input type="radio" checked={r.sex==='female'} onChange={()=>set('sex','female')} style={{accentColor:'#10b981'}} /> Female</label>
          </div>
        </div>
        {/* Row 3: Address alone */}
        <div style={{gridColumn:'1/-1'}}><label style={lbl}>Address</label><input style={inp} value={r.address} onChange={e=>set('address',e.target.value)} /></div>
        {/* Row 4: Exposure Category alone, horizontally centered */}
        <div style={{gridColumn:'1/-1', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center'}}>
          <label style={{...lbl, textAlign: 'center'}}>Exposure Category</label>
          <SegmentedControl
            ariaLabel="Exposure Category"
            options={[
              { value: 'I', label: 'Category I' },
              { value: 'II', label: 'Category II' },
              { value: 'III', label: 'Category III' },
            ]}
            value={r.exposure}
            onChange={(v) => set('exposure', v)}
          />
        </div>
        <div><label style={lbl}>Date of Exposure</label><input style={inp} type="date" value={r.dateOfExposure} onChange={e=>set('dateOfExposure',e.target.value)} max={new Date().toISOString().split('T')[0]} /></div>
        <div><label style={lbl}>Date Treatment Started</label><input style={inp} type="date" value={r.dateTreatmentStarted} onChange={e=>set('dateTreatmentStarted',e.target.value)} max={new Date().toISOString().split('T')[0]} /></div>
        <div style={{gridColumn:'1/-1'}}><label style={lbl}>Place of Exposure</label><input style={inp} value={r.placeOfExposure} onChange={e=>set('placeOfExposure',e.target.value)} /></div>
      </div>

      {/* ── Exposure details ── */}
      <p style={sec}>Exposure Details</p>
      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'0 24px', marginBottom:18 }}>
        <div>
          <p style={{ fontSize:12, fontWeight:700, color:isDark?'#a7f3d0':'#374151', marginBottom:8 }}>1. Mode of Animal Exposure</p>
          {[
            ['modeNibbling','Nibbling/Licking of uncovered skin'],
            ['modeNibblingWounded','Nibbling/Licking of wounded/broken skin'],
            ['modeScratch','Scratch / Abrasion'],
            ['modeTransdermal','Transdermal Bite'],
            ['modeIngestion','Handling / Ingestion of raw infected meat'],
          ].map(([k,l])=>(
            <label key={k} style={{display:'flex',alignItems:'center',gap:7,fontSize:13,color:isDark?'#cbd5e1':'#374151',marginBottom:6,cursor:'pointer'}}>
              <input type="checkbox" checked={!!(r as any)[k]} onChange={e=>set(k,e.target.checked)} style={{accentColor:'#10b981',width:14,height:14}} /> {l}
            </label>
          ))}
        </div>
        <div>
          <p style={{ fontSize:12, fontWeight:700, color:isDark?'#a7f3d0':'#374151', marginBottom:8 }}>2. Body Part Affected Exposed</p>
          {[
            ['bodyHeadNeck','Head and/or neck'],
            ['bodyOther','Other parts of the body'],
            ['bodyNA','N/A if Ingestion mode'],
          ].map(([k,l])=>(
            <label key={k} style={{display:'flex',alignItems:'center',gap:7,fontSize:13,color:isDark?'#cbd5e1':'#374151',marginBottom:6,cursor:'pointer'}}>
              <input type="checkbox" checked={!!(r as any)[k]} onChange={e=>set(k,e.target.checked)} style={{accentColor:'#10b981',width:14,height:14}} /> {l}
            </label>
          ))}
          <p style={{ fontSize:12, fontWeight:700, color:isDark?'#a7f3d0':'#374151', margin:'12px 0 6px' }}>3. Type of Animal</p>
          <div style={{display:'flex',gap:12,marginBottom:6}}>
            <label style={{display:'flex',alignItems:'center',gap:6,fontSize:13,color:isDark?'#cbd5e1':'#374151'}}><input type="checkbox" checked={r.animalDog} onChange={e=>set('animalDog',e.target.checked)} style={{accentColor:'#10b981',width:14,height:14}}/> Dog</label>
            <div style={{display:'flex',alignItems:'center',gap:5,fontSize:13,color:isDark?'#cbd5e1':'#374151'}}>Others: <input style={{...inp,width:100,padding:'4px 8px'}} value={r.animalOther} onChange={e=>set('animalOther',e.target.value)} /></div>
          </div>
        </div>
      </div>
      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:'10px 16px', marginBottom:18 }}>
        <div>
          <p style={{ fontSize:12, fontWeight:700, color:isDark?'#a7f3d0':'#374151', marginBottom:6 }}>4. Past History of animal bite</p>
          <div style={{display:'flex',gap:12}}>
            <label style={{display:'flex',alignItems:'center',gap:6,fontSize:13,color:isDark?'#cbd5e1':'#374151'}}><input type="radio" checked={r.pastHistoryYes} onChange={()=>set('pastHistoryYes',true)} style={{accentColor:'#10b981'}} /> Yes</label>
            <label style={{display:'flex',alignItems:'center',gap:6,fontSize:13,color:isDark?'#cbd5e1':'#374151'}}><input type="radio" checked={!r.pastHistoryYes} onChange={()=>set('pastHistoryYes',false)} style={{accentColor:'#10b981'}} /> No</label>
          </div>
        </div>
        {r.pastHistoryYes && <div><label style={lbl}>If yes, specify dates</label><input style={inp} value={r.pastHistorySpecify} onChange={e=>set('pastHistorySpecify',e.target.value)} /></div>}
        <div>
          <p style={{ fontSize:12, fontWeight:700, color:isDark?'#a7f3d0':'#374151', marginBottom:6 }}>Was PEP Immunization completed?</p>
          <div style={{display:'flex',gap:12}}>
            <label style={{display:'flex',alignItems:'center',gap:6,fontSize:13,color:isDark?'#cbd5e1':'#374151'}}><input type="radio" checked={r.pepCompleted==='yes'} onChange={()=>set('pepCompleted','yes')} style={{accentColor:'#10b981'}} /> Yes</label>
            <label style={{display:'flex',alignItems:'center',gap:6,fontSize:13,color:isDark?'#cbd5e1':'#374151'}}><input type="radio" checked={r.pepCompleted==='no'} onChange={()=>set('pepCompleted','no')} style={{accentColor:'#10b981'}} /> No</label>
          </div>
        </div>
      </div>

      {/* ── Vaccination table ── */}
      <p style={sec}>Period Exposure Vaccination Record</p>
      <div style={{ border: isDark ? '1px solid rgba(163, 230, 53, 0.25)' : '1px solid #e5e7eb', borderRadius: 12, overflow: 'hidden', marginBottom: 18 }}>
        <table style={{ width:'100%', borderCollapse:'collapse', fontSize:13 }}>
          <thead>
            <tr style={{ background: isDark ? 'rgba(16, 185, 129, 0.12)' : '#f0fdf4' }}>
              {['Period','Adm Route','Date','Given by','Signature'].map(h=>(
                <th key={h} style={{ padding:'10px 12px', textAlign:'left', fontWeight:700, fontSize:11, color: isDark ? '#a7f3d0' : '#166534', borderBottom: isDark ? '2px solid rgba(163, 230, 53, 0.3)' : '2px solid #10b981', whiteSpace:'nowrap', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {r.vaccinations.map((v,i)=>(
              <tr key={i} style={{ background: i%2===0 ? (isDark ? 'transparent' : '#fff') : (isDark ? 'rgba(34, 197, 94, 0.03)' : '#f9fafb') }}>
                <td style={{ padding:'8px 12px', fontWeight:700, fontSize:13, whiteSpace:'nowrap', color: isDark ? '#f8fafc' : '#111827', borderBottom: isDark ? '1px solid rgba(255, 255, 255, 0.05)' : '1px solid #f0f0f0' }}>{v.period}</td>
                <td style={{ padding:'6px 10px', borderBottom: isDark ? '1px solid rgba(255, 255, 255, 0.05)' : '1px solid #f0f0f0' }}>
                  {(v.period !== 'ERIG' && v.period !== 'TT' && v.period !== 'ATS') && (
                    <div style={{display:'flex',gap:12}}>
                      <label style={{display:'flex',alignItems:'center',gap:5,fontSize:12,color:isDark?'#cbd5e1':'#374151'}}><input type="radio" checked={v.route==='ID'} onChange={()=>vaxSet(i,'route','ID')} style={{accentColor:'#10b981'}}/> ID</label>
                      <label style={{display:'flex',alignItems:'center',gap:5,fontSize:12,color:isDark?'#cbd5e1':'#374151'}}><input type="radio" checked={v.route==='IM'} onChange={()=>vaxSet(i,'route','IM')} style={{accentColor:'#10b981'}}/> IM</label>
                    </div>
                  )}
                </td>
                <td style={{ padding:'6px 10px', borderBottom: isDark ? '1px solid rgba(255, 255, 255, 0.05)' : '1px solid #f0f0f0' }}><input style={{...inp,padding:'5px 8px',fontSize:12}} type="date" value={v.date} onChange={e=>vaxSet(i,'date',e.target.value)} max={new Date().toISOString().split('T')[0]} /></td>
                <td style={{ padding:'6px 10px', borderBottom: isDark ? '1px solid rgba(255, 255, 255, 0.05)' : '1px solid #f0f0f0' }}><input style={{...inp,padding:'5px 8px',fontSize:12}} value={v.givenBy} onChange={e=>vaxSet(i,'givenBy',e.target.value)} /></td>
                <td style={{ padding:'6px 10px', borderBottom: isDark ? '1px solid rgba(255, 255, 255, 0.05)' : '1px solid #f0f0f0' }}><input style={{...inp,padding:'5px 8px',fontSize:12}} value={v.signature} onChange={e=>vaxSet(i,'signature',e.target.value)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div style={{ display:'flex', justifyContent:'flex-end' }}>
        <div style={{ width:220 }}>
          <label style={lbl}>ICD 10 Code</label>
          <input style={inp} value={r.icd10} onChange={e=>set('icd10',e.target.value)} placeholder="e.g. Z20.3" />
        </div>
      </div>
    </div>
  );
}

// ─── Storage key ─────────────────────────────────────────────
const STORAGE_KEY = 'abtc_treatment_records';

// ─── Main Page ────────────────────────────────────────────────
export default function TreatmentRecordsPage() {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  // Load from localStorage on mount
  const [records, setRecords] = useState<TreatmentRecord[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });
  const [showModal, setShowModal] = useState(false);
  const [editRecord, setEditRecord] = useState<TreatmentRecord | null>(null);
  const [formData, setFormData] = useState<Omit<TreatmentRecord,'id'|'createdAt'>>(emptyRecord());
  const [search, setSearch] = useState('');
  const [showDeleteId, setShowDeleteId] = useState<string | null>(null);
  const [patientCopyRec, setPatientCopyRec] = useState<TreatmentRecord | null>(null);
  const [successModal, setSuccessModal] = useState<{ isOpen: boolean; title: string; message: string } | null>(null);

  // Persist to localStorage whenever records change
  const saveRecords = (updated: TreatmentRecord[]) => {
    setRecords(updated);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(updated)); } catch { /* quota exceeded */ }
  };

  const openNew = () => {
    setEditRecord(null);
    setFormData(emptyRecord());
    setShowModal(true);
  };

  const openEdit = (rec: TreatmentRecord) => {
    setEditRecord(rec);
    setFormData({ ...rec });
    setShowModal(true);
  };

  const handleSave = () => {
    if (!formData.patientName.trim()) return;
    if (formData.philhealthPin && formData.philhealthPin.replace(/\D/g, '').length !== 12) {
      alert('PhilHealth PIN must be exactly 12 digits.');
      return;
    }
    // Validate: past-only date fields
    const today = new Date().toISOString().split('T')[0];
    if (formData.date && formData.date > today) { alert('Card date cannot be a future date.'); return; }
    if (formData.dateOfBirth && formData.dateOfBirth > today) { alert('Date of Birth cannot be a future date.'); return; }
    if (formData.dateOfExposure && formData.dateOfExposure > today) { alert('Date of Exposure cannot be a future date.'); return; }
    if (formData.dateTreatmentStarted && formData.dateTreatmentStarted > today) { alert('Date Treatment Started cannot be a future date.'); return; }
    const futureDose = formData.vaccinations?.find((v: any) => v.date && v.date > today);
    if (futureDose) { alert(`Dose date for "${futureDose.period || 'a dose'}" cannot be a future date.`); return; }
    const isEdit = Boolean(editRecord);
    if (editRecord) {
      saveRecords(records.map(r => r.id === editRecord.id ? { ...formData, id: editRecord.id, createdAt: editRecord.createdAt } : r));
    } else {
      const newRec: TreatmentRecord = {
        ...formData,
        id: `TR-${Date.now()}`,
        createdAt: new Date().toISOString(),
      };
      saveRecords([newRec, ...records]);
    }
    setShowModal(false);
    setSuccessModal({
      isOpen: true,
      title: isEdit ? 'Treatment Record Updated' : 'Treatment Record Created',
      message: isEdit
        ? `Treatment record for "${formData.patientName}" has been successfully updated.`
        : `New treatment record for "${formData.patientName}" has been successfully saved.`
    });
  };

  const handleDelete = (id: string) => {
    const targetRec = records.find(r => r.id === id);
    saveRecords(records.filter(r => r.id !== id));
    setShowDeleteId(null);
    setSuccessModal({
      isOpen: true,
      title: 'Treatment Record Deleted',
      message: targetRec
        ? `Treatment record for "${targetRec.patientName}" has been removed.`
        : 'Treatment record has been successfully deleted.'
    });
  };

  const filtered = records.filter(r =>
    r.patientName.toLowerCase().includes(search.toLowerCase()) ||
    r.registryNo.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div style={{ padding: '0 24px 32px' }}>
      {/* Header */}
      <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', flexWrap:'wrap', gap:12, marginBottom:16 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 600, color: 'var(--text-h)', margin: '0 0 7px', letterSpacing: -0.5, lineHeight: 1.25 }}>Treatment Records</h1>
          <p style={{ fontSize:13, color: isDark ? '#a7f3d0' : '#77877d', margin:0 }}>ABTC paper form and clinical management for animal bite treatments.</p>
          {/* Breadcrumb */}
          <div style={{ display:'flex', alignItems:'center', gap:6, marginTop:8, fontSize:13 }}>
            <button onClick={()=>{window.location.href='/dashboard';}} style={{ background:'none', border:'none', padding:0, color: isDark ? '#93c5fd' : '#3b82f6', fontSize:13, fontFamily:'inherit', cursor:'pointer' }}>Dashboard</button>
            <span style={{ color: isDark ? '#64748b' : '#d1d5db' }}>›</span>
            <span style={{ color: isDark ? '#94a3b8' : '#6b7280' }}>Treatment Records</span>
          </div>
        </div>
        <button
          onClick={openNew}
          className="btn-action btn-action-green"
          style={{ padding: '10px 20px', fontSize: 13, fontWeight: 700 }}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          New Treatment Record
        </button>
      </div>

      {/* Search */}
      <div style={{
        background: isDark ? 'rgba(14, 24, 18, 0.85)' : '#ffffff',
        border: isDark ? '1px solid rgba(163, 230, 53, 0.2)' : '1px solid #e2e8f0',
        borderRadius: 14,
        padding: '12px 16px',
        marginBottom: 20,
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        boxShadow: isDark ? '0 4px 16px rgba(0,0,0,0.3)' : '0 1px 3px rgba(0,0,0,0.04)',
      }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={isDark ? '#a7f3d0' : '#9ca3af'} strokeWidth="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <input
          value={search} onChange={e=>setSearch(e.target.value)}
          placeholder="Search by patient name or registry no…"
          style={{ flex: 1, border: 'none', background: 'none', outline: 'none', fontSize: 13, fontFamily: 'inherit', color: isDark ? '#f8fafc' : '#374151' }}
        />
        {search && <button onClick={()=>setSearch('')} style={{ background:'none', border:'none', cursor:'pointer', color: isDark ? '#a7f3d0' : '#9ca3af', padding:0, display:'flex' }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>}
      </div>

      {/* Records list */}
      {filtered.length === 0 ? (
        <div style={{ textAlign:'center', padding:'64px 24px', color:'#9ca3af' }}>
          <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke={isDark ? '#334155' : '#d1d5db'} strokeWidth="1.5" style={{margin:'0 auto 16px',display:'block'}}>
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
            <polyline points="14 2 14 8 20 8"/>
            <line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>
          </svg>
          <p style={{ fontSize:15, fontWeight:700, color: isDark ? '#ffffff' : '#374151', marginBottom:6 }}>No treatment records yet</p>
          <p style={{ fontSize:13, color: isDark ? '#94a3b8' : '#6b7280' }}>Click "New Treatment Record" to create the first ABTC form.</p>
        </div>
      ) : (
        <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
          {filtered.map(rec => (
            <div
              key={rec.id}
              style={{
                background: isDark ? 'radial-gradient(ellipse at 30% 0%, #1e2e22 0%, #121c15 55%, #0a110d 100%)' : '#ffffff',
                border: isDark ? '1px solid rgba(163, 230, 53, 0.25)' : '1px solid rgba(16, 185, 129, 0.2)',
                borderRadius: 20,
                padding: '18px 24px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 14,
                boxShadow: isDark ? '0 4px 16px rgba(0,0,0,0.4)' : '0 2px 10px rgba(16, 185, 129, 0.06)',
                transition: 'all 0.25s ease',
              }}
            >
              <div style={{ display:'flex', alignItems:'center', gap:14, flex:1, minWidth:0 }}>
                <div style={{ width:42, height:42, borderRadius:12, background: isDark ? 'rgba(16, 185, 129, 0.18)' : '#f0fdf4', border: isDark ? '1px solid rgba(163, 230, 53, 0.35)' : '1px solid #bbf7d0', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={isDark ? '#a3e635' : '#10b981'} strokeWidth="2"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="2"/><line x1="9" y1="12" x2="15" y2="12"/><line x1="9" y1="16" x2="13" y2="16"/></svg>
                </div>
                <div style={{ minWidth:0 }}>
                  <p style={{ fontSize:15, fontWeight:800, color: isDark ? '#ffffff' : '#111827', margin:'0 0 3px', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{rec.patientName || '—'}</p>
                  <div style={{ display:'flex', gap:14, fontSize:12, color: isDark ? '#94a3b8' : '#6b7280', flexWrap:'wrap' }}>
                    {rec.registryNo && <span>Registry: <b style={{ color: isDark ? '#a7f3d0' : '#111827' }}>{rec.registryNo}</b></span>}
                    {rec.date && <span>Date: <b style={{ color: isDark ? '#a7f3d0' : '#111827' }}>{fmtDate(rec.date)}</b></span>}
                    {rec.exposure && <span>Exposure: <b style={{ color: isDark ? '#a7f3d0' : '#111827' }}>Category {rec.exposure}</b></span>}
                    <span style={{ color: isDark ? '#64748b' : '#9ca3af' }}>ID: {rec.id}</span>
                  </div>
                </div>
              </div>
              <div style={{ display:'flex', gap:8, flexShrink:0, flexWrap:'wrap' }}>
                <button onClick={()=>setPatientCopyRec(rec)} className="btn-action btn-action-blue" title="Print Patient Copy">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>
                  Patient Copy
                </button>
                <button onClick={()=>printRecord(rec)} className="btn-action btn-action-blue" title="Print Official">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
                  Print
                </button>
                <button onClick={()=>openEdit(rec)} className="btn-action btn-action-green">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                  Edit
                </button>
                <button onClick={()=>setShowDeleteId(rec.id)} className="btn-action btn-action-red">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      {showModal && (
        <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.65)', backdropFilter:'blur(4px)', display:'flex', alignItems:'center', justifyContent:'center', zIndex:9999, padding:20 }}
          onClick={()=>setShowModal(false)}>
          <div style={{
            background: isDark ? '#0e1812' : '#ffffff',
            border: isDark ? '1px solid rgba(163, 230, 53, 0.3)' : '1px solid #e5e7eb',
            borderRadius: 20,
            width: '100%',
            maxWidth: 820,
            maxHeight: '92vh',
            display: 'flex',
            flexDirection: 'column',
            boxShadow: isDark ? '0 24px 64px rgba(0,0,0,0.7)' : '0 24px 64px rgba(0,0,0,0.25)',
          }}
            onClick={e=>e.stopPropagation()}>
            {/* Modal header */}
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'20px 24px', borderBottom: isDark ? '1px solid rgba(163, 230, 53, 0.15)' : '1px solid #f3f4f6', flexShrink:0 }}>
              <div>
                <h2 style={{ margin:0, fontSize:17, fontWeight:800, color: isDark ? '#ffffff' : '#111827' }}>{editRecord ? 'Edit Treatment Record' : 'New Treatment Record'}</h2>
                <p style={{ margin:'3px 0 0', fontSize:12, color: isDark ? '#a7f3d0' : '#6b7280' }}>TAGOLOAN ANIMAL BITE TREATMENT CENTER — Official Form</p>
              </div>
              <button onClick={()=>setShowModal(false)} className="btn-icon" style={{ width:32, height:32, borderRadius:8, display:'flex', alignItems:'center', justifyContent:'center', cursor:'pointer' }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>
            {/* Modal body */}
            <div style={{ overflowY:'auto', padding:'24px', flex:1 }}>
              <TreatmentForm record={formData} onChange={setFormData} isDark={isDark} />
            </div>
            {/* Modal footer */}
            <div style={{ display:'flex', alignItems:'center', justifyContent:'flex-end', gap:10, padding:'14px 24px', borderTop: isDark ? '1px solid rgba(163, 230, 53, 0.15)' : '1px solid #f3f4f6', flexShrink:0, background: isDark ? '#070f0b' : '#fafafa', borderRadius:'0 0 20px 20px' }}>
              <button onClick={()=>setShowModal(false)} className="btn-action" style={{ padding:'8px 20px', fontSize:13, fontWeight:600 }}>Cancel</button>
              <button onClick={handleSave} disabled={!formData.patientName.trim()} className="btn-action btn-action-green" style={{ padding: '8px 20px', fontSize: 13, fontWeight: 700 }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="20 6 9 17 4 12"/></svg>
                {editRecord ? 'Save Changes' : 'Save Record'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Patient Copy Preview Modal */}
      {patientCopyRec && (
        <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.65)', backdropFilter:'blur(4px)', display:'flex', alignItems:'center', justifyContent:'center', zIndex:9999, padding:20 }}
          onClick={()=>setPatientCopyRec(null)}>
          <div style={{
            background: isDark ? '#0e1812' : '#ffffff',
            border: isDark ? '1px solid rgba(163, 230, 53, 0.3)' : '1px solid #e5e7eb',
            borderRadius: 20,
            width: '100%',
            maxWidth: 620,
            maxHeight: '90vh',
            display: 'flex',
            flexDirection: 'column',
            boxShadow: isDark ? '0 24px 64px rgba(0,0,0,0.7)' : '0 24px 64px rgba(0,0,0,0.25)',
          }}
            onClick={e=>e.stopPropagation()}>
            {/* Header */}
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'18px 24px', borderBottom: isDark ? '1px solid rgba(163, 230, 53, 0.15)' : '1px solid #f3f4f6', flexShrink:0 }}>
              <div style={{ display:'flex', alignItems:'center', gap:12 }}>
                <div style={{ width:38, height:38, borderRadius:10, background: isDark ? 'rgba(59, 130, 246, 0.2)' : '#f0f9ff', border: isDark ? '1px solid rgba(59, 130, 246, 0.4)' : '1px solid #bfdbfe', display:'flex', alignItems:'center', justifyContent:'center' }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={isDark ? '#93c5fd' : '#0ea5e9'} strokeWidth="2.5"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>
                </div>
                <div>
                  <h2 style={{ margin:0, fontSize:16, fontWeight:800, color: isDark ? '#ffffff' : '#111827' }}>Patient Copy Preview</h2>
                  <p style={{ margin:'2px 0 0', fontSize:12, color: isDark ? '#a7f3d0' : '#6b7280' }}>Tagoloan Animal Bite Center — Treatment Record</p>
                </div>
              </div>
              <button onClick={()=>setPatientCopyRec(null)} className="btn-icon" style={{ width:32, height:32, borderRadius:8, display:'flex', alignItems:'center', justifyContent:'center', cursor:'pointer' }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>
            {/* Preview paper */}
            <div style={{ flex:1, overflowY:'auto', padding:'16px 20px', background: '#ffffff' }}>
              <div style={{ background:'#fff', borderRadius:8, padding:'22px 24px', boxShadow:'0 2px 12px rgba(0,0,0,0.08)', fontFamily:'Arial,sans-serif', fontSize:12, lineHeight:1.5, color:'#000' }}>
                {/* Clinic header box */}
                <div style={{ border:'2px solid #000', padding:'8px 12px', textAlign:'center', marginBottom:14 }}>
                  <p style={{ fontWeight:900, fontSize:13, textTransform:'uppercase', letterSpacing:0.5, margin:'0 0 3px' }}>Tagoloan Animal Bite Center</p>
                  <p style={{ fontWeight:700, fontSize:11, textTransform:'uppercase', fontStyle:'italic', margin:0 }}>Tagoloan Misamis Oriental</p>
                </div>
                <p style={{ textAlign:'center', fontWeight:700, fontSize:13, textDecoration:'underline', textTransform:'uppercase', marginBottom:14 }}>Treatment Record</p>

                <div style={{ display:'flex', gap:4, marginBottom:4 }}><b>Registration No.</b><span style={{ flex:1, borderBottom:'1px solid #000' }}>{patientCopyRec.registryNo}</span><b style={{ marginLeft:10 }}>Date Registered</b><span style={{ flex:1, borderBottom:'1px solid #000' }}>{patientCopyRec.date}</span></div>
                <div style={{ display:'flex', gap:4, marginBottom:4 }}><b>Name:</b><span style={{ flex:2, borderBottom:'1px solid #000' }}>{patientCopyRec.patientName}</span><b style={{ marginLeft:8 }}>Age:</b><span style={{ width:40, borderBottom:'1px solid #000' }}>{patientCopyRec.age}</span></div>
                <div style={{ display:'flex', gap:4, marginBottom:4 }}><b>Address:</b><span style={{ flex:2, borderBottom:'1px solid #000' }}>{patientCopyRec.address}</span><span style={{ marginLeft:8, whiteSpace:'nowrap' }}>Sex: {patientCopyRec.sex==='male'?'[X]':'( )'} M {patientCopyRec.sex==='female'?'[X]':'( )'} F</span></div>
                <div style={{ display:'flex', gap:4, marginBottom:12 }}><b>Contact Number:</b><span style={{ flex:1, borderBottom:'1px solid #000' }}></span></div>

                <p style={{ fontWeight:700, textTransform:'uppercase', marginBottom:5, fontSize:11 }}>History of Exposure</p>
                <div style={{ display:'flex', gap:8, marginBottom:3 }}><b>Date:</b><span style={{ width:80, borderBottom:'1px solid #000' }}>{patientCopyRec.dateOfExposure}</span><b>Place:</b><span style={{ flex:1, borderBottom:'1px solid #000' }}>{patientCopyRec.placeOfExposure}</span></div>
                <div style={{ marginBottom:3 }}><b>Type:</b> {(patientCopyRec.modeTransdermal||patientCopyRec.modeScratch||patientCopyRec.modeNibbling)?'[X]':'( )'} Bite &nbsp; ( ) None &nbsp; <b>Bite Site:</b> <span style={{ borderBottom:'1px solid #000', display:'inline-block', minWidth:80 }}>{patientCopyRec.bodyHeadNeck?'Head/Neck':patientCopyRec.bodyOther?'Other parts':''}</span></div>
                <div style={{ marginBottom:3 }}><b>Source of Exposure:</b> {patientCopyRec.exposure==='I'?'[X]':'( )'} 1 &nbsp; {patientCopyRec.exposure==='II'?'[X]':'( )'} 2 &nbsp; {patientCopyRec.exposure==='III'?'[X]':'( )'} 3</div>
                <div style={{ marginBottom:3 }}><b>Washing of Site:</b> ( ) Yes &nbsp; ( ) No</div>
                <div style={{ display:'flex', gap:4, marginBottom:3 }}><b>RIG date given:</b><span style={{ width:80, borderBottom:'1px solid #000' }}></span><span style={{ margin:'0 6px' }}>at</span><span style={{ flex:1, borderBottom:'1px solid #000' }}></span></div>

                <p style={{ fontWeight:700, textTransform:'uppercase', margin:'12px 0 5px', fontSize:11 }}>Post Exposure Immunization</p>
                <table style={{ width:'100%', borderCollapse:'collapse', marginBottom:10, fontSize:11 }}>
                  <thead>
                    <tr>{['DOSE','SIGNATURE','COST RECOVERY','REMARKS'].map(h=><th key={h} style={{ border:'1px solid #000', padding:'4px 6px', background:'#f5f5f5', fontWeight:700, textAlign:'center' }}>{h}</th>)}</tr>
                  </thead>
                  <tbody>
                    {patientCopyRec.vaccinations.filter(v=>['Day 0','Day 3','Day 7','Day 28'].includes(v.period)).map(v=>(
                      <tr key={v.period}>
                        <td style={{ border:'1px solid #000', padding:'4px 6px', fontWeight:600, textAlign:'center' }}>{v.period}</td>
                        <td style={{ border:'1px solid #000', padding:'4px 6px' }}>{v.signature}</td>
                        <td style={{ border:'1px solid #000', padding:'4px 6px' }}></td>
                        <td style={{ border:'1px solid #000', padding:'4px 6px' }}>{v.date}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div style={{ marginBottom:3 }}><b>Route:</b> ( ) ID &nbsp; ( ) IM</div>
                <div style={{ marginBottom:3 }}><b>Vaccine: Brand Name:</b> ( ) Verorab &nbsp; ( ) Speeda &nbsp; ( ) Vaxirab</div>
                <div style={{ marginBottom:6, marginLeft:8 }}><b>Generic Name</b> ( ) PVRV &nbsp; ( ) PCEC</div>
                <div style={{ display:'flex', gap:4, marginBottom:3 }}><b>Batch / Lot No.</b><span style={{ flex:1, borderBottom:'1px solid #000' }}></span><b style={{ marginLeft:8 }}>Expiration Date:</b><span style={{ flex:1, borderBottom:'1px solid #000' }}></span></div>
                <div style={{ marginBottom:3 }}><b>Outcome of vaccination:</b> ( ) Complete &nbsp; ( ) Incomplete</div>
                <div style={{ display:'flex', gap:4, marginBottom:3 }}><b>TT Vaccination Status:</b><span style={{ flex:1, borderBottom:'1px solid #000' }}></span></div>
                <div style={{ display:'flex', gap:4, marginBottom:3 }}><b>Medication Given:</b><span style={{ flex:1, borderBottom:'1px solid #000' }}></span></div>
                <div style={{ display:'flex', gap:4, marginBottom:0 }}><b>Remarks:</b><span style={{ flex:1, borderBottom:'1px solid #000' }}></span></div>
              </div>
            </div>
            {/* Footer */}
            <div style={{ display:'flex', alignItems:'center', justifyContent:'flex-end', gap:10, padding:'14px 24px', borderTop: isDark ? '1px solid rgba(163, 230, 53, 0.15)' : '1px solid #f3f4f6', flexShrink:0, background: isDark ? '#070f0b' : '#fafafa', borderRadius:'0 0 20px 20px' }}>
              <button onClick={()=>setPatientCopyRec(null)} className="btn-action" style={{ padding:'8px 18px', fontSize:13, fontWeight:600 }}>Cancel</button>
              <button onClick={()=>{ printPatientCopy(patientCopyRec); setPatientCopyRec(null); }} className="btn-action btn-action-blue" style={{ display:'inline-flex', alignItems:'center', gap:7, padding:'8px 18px', fontSize:13, fontWeight:700 }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
                Print Patient Copy
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete confirmation dialog */}
      {showDeleteId && (
        <ConfirmationDialog
          title="Delete Treatment Record"
          message="Are you sure you want to delete this treatment record? This action cannot be undone."
          confirmLabel="Delete Record"
          cancelLabel="Cancel"
          variant="danger"
          onConfirm={() => {
            if (showDeleteId) handleDelete(showDeleteId);
          }}
          onCancel={() => setShowDeleteId(null)}
        />
      )}

      {/* Success Modal */}
      {successModal?.isOpen && (
        <ConfirmationDialog
          title={successModal.title}
          message={successModal.message}
          confirmLabel="Done"
          hideCancel
          variant="success"
          autoClose={3500}
          onConfirm={() => setSuccessModal(null)}
          onClose={() => setSuccessModal(null)}
        />
      )}
    </div>
  );
}
