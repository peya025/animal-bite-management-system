import React from 'react';
import SignatureImage from '../../../shared/components/SignatureImage';
import { formatDate } from '../utils/printHelpers';
import { deriveTreatmentCard, getStaffName, isRecordGiven } from '../utils/treatmentCardData';
import type { PrintableFormRecord, PrintableTreatmentRecord } from './PrintableForm';

export interface PrintablePatientCopyCardProps {
  record?: PrintableFormRecord | null;
  mode?: 'filled' | 'blank';
}

const clean = (val?: string | number | null): string => {
  if (val === undefined || val === null) return '';
  const s = String(val).trim();
  if (!s || s === '—' || s.toLowerCase() === 'null' || s.toLowerCase() === 'undefined') return '';
  return s;
};

export default function PrintablePatientCopyCard({
  record,
  mode = 'filled',
}: PrintablePatientCopyCardProps) {
  const isBlank = mode === 'blank';
  const derived = deriveTreatmentCard(record);

  const clinic = record?.clinic;
  const patient = record?.patient;
  const bite = record?.bite;

  const clinicName = (clinic?.name || 'TAGOLOAN ANIMAL BITE CENTER').trim().toUpperCase();
  const clinicLocation = [clinic?.municipality || 'TAGOLOAN', clinic?.province || 'MISAMIS ORIENTAL']
    .filter(Boolean)
    .join(' ')
    .toUpperCase();

  // Registration & Patient Info
  const registrationNo = clean(derived.registryNoVal) || clean(patient?.patient_number);
  const dateRegistered = clean(
    patient?.registration_date ? formatDate(patient.registration_date) : derived.dateVal,
  );
  const patientName = clean(derived.patientName);
  const age = clean(derived.age);
  const address = clean(derived.address);
  const sexRaw = (patient?.gender || '').toLowerCase();
  const isMale = !isBlank && (sexRaw === 'male' || sexRaw === 'm');
  const isFemale = !isBlank && (sexRaw === 'female' || sexRaw === 'f');
  const contactNumber = clean(patient?.contact_number);

  // History of Exposure
  const exposureDate = clean(derived.exposureDate);
  const placeOfExposure = clean(derived.placeOfExposure);

  const rawMode = (record?.modeOfExposure || bite?.mode_of_exposure || '').toLowerCase();
  const isNoneBite =
    !isBlank &&
    (rawMode.includes('non_bite') ||
      rawMode.includes('non-bite') ||
      rawMode.includes('licking') ||
      rawMode.includes('nibbling') ||
      rawMode.includes('ingestion') ||
      rawMode.includes('handling'));
  const isBiteType = !isBlank && !isNoneBite && (rawMode.length > 0 || Boolean(bite?.bite_date));

  const biteSite =
    clean(derived.chosenParts.join(', ')) ||
    clean((record?.bodyPartExposed || bite?.body_part_exposed || '').replace(/_/g, ' '));

  const rawCat = String(
    record?.exposureCategory ||
      (record?.latest_consultation as any)?.exposure_category ||
      bite?.exposure_category ||
      '',
  )
    .replace(/^category\s*/i, '')
    .trim()
    .toUpperCase();
  const isCat1 = !isBlank && (rawCat === 'I' || rawCat === '1');
  const isCat2 = !isBlank && (rawCat === 'II' || rawCat === '2');
  const isCat3 = !isBlank && (rawCat === 'III' || rawCat === '3');

  const siteWashed = bite?.site_washed;
  const washedYes = !isBlank && siteWashed === true;
  const washedNo = !isBlank && siteWashed === false;

  const rigDateGiven = !isBlank && derived.rigGiven && derived.rigRec?.treatment_date
    ? clean(formatDate(derived.rigRec.treatment_date))
    : '';
  const rigAtLocation = !isBlank && derived.rigGiven
    ? clean(derived.rigRec?.external_facility_name || derived.rigRec?.injection_site || clinic?.name || '')
    : '';

  // On a booster episode's Patient Copy, backfill Day 0-28 from the patient's most recent
  // strictly prior completed primary PEP episode so the pocket card shows full protection history.
  const priorPrimaryRecords =
    !isBlank && derived.isBoosterPlan ? (record?.prior_primary_pep?.treatment_records || []) : [];
  const findPriorPrimaryDose = (doseNumbers: number[]): PrintableTreatmentRecord | undefined =>
    priorPrimaryRecords.find(
      (r) => r.dose_number !== undefined && r.dose_number !== null && doseNumbers.includes(Number(r.dose_number)),
    );
  const priorD0 = findPriorPrimaryDose([0]);
  const priorD3 = findPriorPrimaryDose([3]);
  const priorD7 = findPriorPrimaryDose([7]);
  const priorD28 = findPriorPrimaryDose([28, 14]);

  const d0DisplayRec = derived.d0Rec || priorD0;
  const d3DisplayRec = derived.d3Rec || priorD3;
  const d7DisplayRec = derived.d7Rec || priorD7;
  const d28DisplayRec = derived.d28Rec || priorD28;

  // Dose records for Day 0, Day 3, Day 7, Day 28 (plus Boosters & any extra doses)
  const primaryDoses: { label: string; rec?: PrintableTreatmentRecord; sched?: string }[] = [
    { label: priorD0 && !derived.d0Rec ? 'Day 0 (Prior PEP)' : 'Day 0', rec: d0DisplayRec },
    { label: priorD3 && !derived.d3Rec ? 'Day 3 (Prior PEP)' : 'Day 3', rec: d3DisplayRec, sched: derived.isBoosterPlan ? undefined : derived.apt3?.appointment_date },
    { label: priorD7 && !derived.d7Rec ? 'Day 7 (Prior PEP)' : 'Day 7', rec: d7DisplayRec, sched: derived.apt7?.appointment_date },
    { label: priorD28 && !derived.d28Rec ? 'Day 28 (Prior PEP)' : 'Day 28', rec: d28DisplayRec, sched: derived.apt28?.appointment_date },
    ...(derived.hasB1 || derived.b1Rec ? [{ label: 'Booster 1', rec: derived.b1Rec }] : []),
    ...(derived.hasB2 || derived.b2Rec ? [{ label: 'Booster 2', rec: derived.b2Rec, sched: derived.isBoosterPlan ? derived.apt3?.appointment_date : undefined }] : []),
    ...(!isBlank
      ? derived.extraVaccineDosesGiven.map((rec, idx) => ({
          label: rec.period || (rec.dose_number !== undefined ? `Day ${rec.dose_number}` : `Dose ${idx + 1}`),
          rec,
        }))
      : []),
  ];

  const currentEpisodeGivenDoses = [
    derived.b1Rec,
    derived.b2Rec,
    derived.d0Rec,
    derived.d3Rec,
    derived.d7Rec,
    derived.d28Rec,
  ].filter((r): r is PrintableTreatmentRecord => isRecordGiven(r));

  const givenDoses = primaryDoses
    .map((d) => d.rec)
    .filter((r): r is PrintableTreatmentRecord => isRecordGiven(r));

  const firstGivenDose =
    (derived.isBoosterPlan ? currentEpisodeGivenDoses[0] : givenDoses[0]) ||
    givenDoses[0] ||
    derived.b1Rec ||
    derived.b2Rec ||
    d0DisplayRec ||
    d3DisplayRec ||
    d7DisplayRec ||
    d28DisplayRec;

  // Route (aggregate across all given doses)
  const routeVals = new Set(
    (givenDoses.length > 0 ? givenDoses : [firstGivenDose].filter(Boolean))
      .map((r) => (r?.route || '').trim().toUpperCase())
      .filter(Boolean),
  );
  const isID = !isBlank && routeVals.has('ID');
  const isIM = !isBlank && routeVals.has('IM');

  // Vaccine Brand & Generic (aggregate across all given doses)
  const allBrands = Array.from(
    new Set(
      [
        ...givenDoses.map((r) => clean(r.vaccine_brand)),
        givenDoses.length === 0 ? clean(firstGivenDose?.vaccine_brand || record?.latest_consultation?.prescribed_vaccine_type || '') : '',
      ].filter(Boolean),
    ),
  );
  const allBrandsLower = allBrands.map((b) => b.toLowerCase());
  const isVerorab = !isBlank && allBrandsLower.some((b) => b.includes('verorab'));
  const isSpeeda = !isBlank && allBrandsLower.some((b) => b.includes('speeda'));
  const isVaxirab = !isBlank && allBrandsLower.some((b) => b.includes('vaxirab'));
  const otherBrands = !isBlank
    ? allBrands.filter((b) => {
        const low = b.toLowerCase();
        return !low.includes('verorab') && !low.includes('speeda') && !low.includes('vaxirab');
      })
    : [];
  const otherBrandNote = otherBrands.join(', ');

  const allGenericsLower = (givenDoses.length > 0 ? givenDoses : [firstGivenDose].filter(Boolean))
    .map((r) => clean(r?.vaccine_generic).toLowerCase())
    .filter(Boolean);
  const isPvrv = !isBlank && (allGenericsLower.some((g) => g.includes('pvrv')) || isVerorab || isSpeeda);
  const isPcec = !isBlank && (allGenericsLower.some((g) => g.includes('pcec')) || isVaxirab);

  const batchLotNo = !isBlank
    ? Array.from(
        new Set(
          (givenDoses.length > 0 ? givenDoses : [firstGivenDose].filter(Boolean))
            .map((r) => clean(r?.batch_no || r?.batch_number))
            .filter(Boolean),
        ),
      ).join(', ')
    : '';
  const expirationDate = !isBlank
    ? Array.from(
        new Set(
          (givenDoses.length > 0 ? givenDoses : [firstGivenDose].filter(Boolean))
            .map((r) => (r?.expiration_date ? clean(formatDate(r.expiration_date)) : ''))
            .filter(Boolean),
        ),
      ).join(', ')
    : '';

  // Outcome of vaccination
  const givenCount = givenDoses.length;
  const requiredDoses = derived.hasB2 ? 2 : derived.hasB1 ? 1 : derived.hasD28 ? 4 : 3;
  const isComplete = !isBlank && givenCount >= requiredDoses;
  const isIncomplete = !isBlank && givenCount > 0 && givenCount < requiredDoses;

  // TT Status, Medication Given, Remarks
  const ttStatusVal = !isBlank
    ? clean(
        firstGivenDose?.tt_status ||
          (derived.ttGiven
            ? `Given${derived.ttRec?.treatment_date ? ` (${formatDate(derived.ttRec.treatment_date)})` : ''}`
            : ''),
      )
    : '';

  const medGivenList = !isBlank
    ? Array.from(
        new Set(
          [
            derived.rigGiven ? (derived.rigRec?.medication_given || derived.rigLabel) : '',
            derived.ttGiven ? (derived.ttRec?.medication_given || 'TT') : '',
            derived.atsGiven ? (derived.atsRec?.medication_given || derived.atsLabel) : '',
            ...derived.extraProphylaxisGiven.map((r) => r.medication_given || r.vaccine_brand || '').filter(Boolean),
            clean(record?.latest_consultation?.medication_treatment),
          ].filter(Boolean),
        ),
      ).join(', ')
    : '';

  const generalRemarks = !isBlank
    ? clean(
        record?.latest_consultation?.remarks ||
          firstGivenDose?.remarks ||
          '',
      )
    : '';

  const chk = (checked: boolean) => (checked ? '(X)' : '( )');

  const lineStyle: React.CSSProperties = {
    borderBottom: '1px solid #000',
    display: 'inline-block',
    padding: '0 4px',
    fontWeight: 600,
    minHeight: '14px',
    minWidth: '30px',
    lineHeight: 1.2,
    overflowWrap: 'anywhere',
    wordBreak: 'break-word',
  };

  const renderDoseSignature = (rec?: PrintableTreatmentRecord) => {
    if (isBlank || !isRecordGiven(rec)) return null;
    if (rec?.treatment_id) {
      return (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', maxHeight: '18px', overflow: 'hidden' }}>
          <SignatureImage
            endpoint={`/vaccination-records/${rec.treatment_id}/signature`}
            style={{ maxHeight: '18px', maxWidth: '72px', objectFit: 'contain' }}
            silentFallback={true}
          />
        </div>
      );
    }
    return <span style={{ fontSize: '8pt' }}>{getStaffName(rec)}</span>;
  };

  return (
    <div
      id="tagoloan-patient-copy-form"
      className="printable-form-container"
      style={{
        width: '100%',
        margin: '0 auto',
        padding: '6px 10px',
        backgroundColor: '#ffffff',
        color: '#000000',
        fontFamily: "'Arial', 'Helvetica', sans-serif",
        fontSize: '8.8pt',
        lineHeight: 1.32,
        boxSizing: 'border-box',
        WebkitPrintColorAdjust: 'exact',
        printColorAdjust: 'exact',
      }}
    >
      <style>{`
        #tagoloan-patient-copy-form,
        #tagoloan-patient-copy-form * {
          box-sizing: border-box;
        }
        #tagoloan-patient-copy-form {
          color: #000000 !important;
          font-family: Arial, Helvetica, sans-serif !important;
        }
        #tagoloan-patient-copy-form table {
          width: 100%;
          border-collapse: collapse;
          table-layout: fixed;
        }
        #tagoloan-patient-copy-form thead {
          display: table-header-group;
        }
        #tagoloan-patient-copy-form th,
        #tagoloan-patient-copy-form td {
          overflow-wrap: anywhere;
          word-break: break-word;
        }
        #tagoloan-patient-copy-form .pc-section-title,
        #tagoloan-patient-copy-form .abtc-print-header {
          break-after: avoid;
          page-break-after: avoid;
        }
        #tagoloan-patient-copy-form .abtc-print-section,
        #tagoloan-patient-copy-form .abtc-print-row,
        #tagoloan-patient-copy-form tr {
          break-inside: avoid;
          page-break-inside: avoid;
        }
        @media print {
          #tagoloan-patient-copy-form,
          #tagoloan-patient-copy-form * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          #tagoloan-patient-copy-form {
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            font-size: 8.8pt !important;
            line-height: 1.32 !important;
          }
        }
      `}</style>

      {/* Top Bordered Clinic Header Box matching Photo 2 */}
      <div
        style={{
          border: '1.5px solid #000000',
          padding: '6px 10px',
          textAlign: 'center',
          marginBottom: '8px',
        }}
      >
        <div
          style={{
            fontSize: '11.5pt',
            fontWeight: 800,
            letterSpacing: '0.4px',
            textTransform: 'uppercase',
            lineHeight: 1.2,
          }}
        >
          {clinicName}
        </div>
        <div
          style={{
            fontSize: '9.5pt',
            fontWeight: 700,
            fontStyle: 'italic',
            textTransform: 'uppercase',
            marginTop: '1px',
          }}
        >
          {clinicLocation}
        </div>
      </div>

      {/* Document Title */}
      <div
        style={{
          textAlign: 'center',
          fontSize: '11pt',
          fontWeight: 800,
          fontStyle: 'italic',
          textTransform: 'uppercase',
          letterSpacing: '0.4px',
          marginBottom: '8px',
        }}
      >
        TREATMENT RECORD
      </div>

      {/* Patient Registration & Demographics */}
      <div className="abtc-print-section">
        <div className="abtc-print-row" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '2px 4px', marginBottom: '3px' }}>
          <span style={{ whiteSpace: 'nowrap' }}>Registration No.</span>
          <span style={{ ...lineStyle, flex: '1 1 110px' }}>{!isBlank ? registrationNo : '\u00A0'}</span>
          <span style={{ whiteSpace: 'nowrap', marginLeft: '4px' }}>Date Registered</span>
          <span style={{ ...lineStyle, flex: '1 1 110px' }}>{!isBlank ? dateRegistered : '\u00A0'}</span>
        </div>

        <div className="abtc-print-row" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '2px 4px', marginBottom: '3px' }}>
          <span style={{ whiteSpace: 'nowrap' }}>Name:</span>
          <span style={{ ...lineStyle, flex: '1 1 180px' }}>{!isBlank ? patientName : '\u00A0'}</span>
          <span style={{ whiteSpace: 'nowrap', marginLeft: '4px' }}>Age:</span>
          <span style={{ ...lineStyle, width: '36px', textAlign: 'center', flexShrink: 0 }}>{!isBlank ? age : '\u00A0'}</span>
        </div>

        <div className="abtc-print-row" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '2px 4px', marginBottom: '3px' }}>
          <span style={{ whiteSpace: 'nowrap' }}>Address:</span>
          <span style={{ ...lineStyle, flex: '1 1 180px' }}>{!isBlank ? address : '\u00A0'}</span>
          <span style={{ whiteSpace: 'nowrap', marginLeft: '4px', flexShrink: 0 }}>
            Sex: {chk(isMale)} M {chk(isFemale)} F
          </span>
        </div>

        <div className="abtc-print-row" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '2px 4px', marginBottom: '8px' }}>
          <span style={{ whiteSpace: 'nowrap' }}>Contact Number:</span>
          <span style={{ ...lineStyle, flex: '1 1 160px', maxWidth: '60%' }}>{!isBlank ? contactNumber : '\u00A0'}</span>
        </div>
      </div>

      {/* HISTORY OF EXPOSURE */}
      <div className="abtc-print-section">
        <div className="pc-section-title" style={{ fontWeight: 700, fontSize: '9.5pt', textTransform: 'uppercase', marginBottom: '3px' }}>
          HISTORY OF EXPOSURE
        </div>

        <div className="abtc-print-row" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '2px 4px', marginBottom: '3px' }}>
          <span style={{ whiteSpace: 'nowrap' }}>Date:</span>
          <span style={{ ...lineStyle, flex: '0 1 32%' }}>{!isBlank ? exposureDate : '\u00A0'}</span>
          <span style={{ whiteSpace: 'nowrap', marginLeft: '4px' }}>Place:</span>
          <span style={{ ...lineStyle, flex: '1 1 140px' }}>{!isBlank ? placeOfExposure : '\u00A0'}</span>
        </div>

        <div className="abtc-print-row" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '2px 4px', marginBottom: '3px' }}>
          <span style={{ whiteSpace: 'nowrap' }}>
            Type: {chk(isBiteType)} Bite {chk(isNoneBite)} None &nbsp;Bite Site:
          </span>
          <span style={{ ...lineStyle, flex: '1 1 120px' }}>{!isBlank ? biteSite : '\u00A0'}</span>
        </div>

        <div className="abtc-print-row" style={{ marginBottom: '3px' }}>
          Source of Exposure: &nbsp;{chk(isCat1)} 1 &nbsp;{chk(isCat2)} 2 &nbsp;{chk(isCat3)} 3
        </div>

        <div className="abtc-print-row" style={{ marginBottom: '3px' }}>
          Washing of Site: &nbsp;{chk(washedYes)} Yes &nbsp;{chk(washedNo)} No
        </div>

        <div className="abtc-print-row" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '2px 4px', marginBottom: '8px' }}>
          <span style={{ whiteSpace: 'nowrap' }}>RIG date given:</span>
          <span style={{ ...lineStyle, flex: '0 1 30%', textAlign: 'center' }}>{rigDateGiven || '\u00A0'}</span>
          <span style={{ whiteSpace: 'nowrap' }}>at</span>
          <span style={{ ...lineStyle, flex: '1 1 120px' }}>{rigAtLocation || '\u00A0'}</span>
        </div>
      </div>

      {/* POST EXPOSURE IMMUNIZATION */}
      <div className="pc-section-title" style={{ fontWeight: 700, fontSize: '9.5pt', textTransform: 'uppercase', marginBottom: '4px' }}>
        POST EXPOSURE IMMUNIZATION
      </div>

      <table
        style={{
          width: '100%',
          borderCollapse: 'collapse',
          border: '1.5px solid #000000',
          marginBottom: '8px',
          fontSize: '8.5pt',
          tableLayout: 'fixed',
        }}
      >
        <thead>
          <tr>
            <th style={{ border: '1px solid #000', padding: '3px 4px', width: '18%', textAlign: 'center', fontWeight: 700, whiteSpace: 'nowrap' }}>
              DOSE
            </th>
            <th style={{ border: '1px solid #000', padding: '3px 4px', width: '24%', textAlign: 'center', fontWeight: 700 }}>
              SIGNATURE
            </th>
            <th style={{ border: '1px solid #000', padding: '3px 4px', width: '28%', textAlign: 'center', fontWeight: 700 }}>
              COST RECOVERY
            </th>
            <th style={{ border: '1px solid #000', padding: '3px 4px', width: '30%', textAlign: 'center', fontWeight: 700 }}>
              REMARKS
            </th>
          </tr>
        </thead>
        <tbody>
          {primaryDoses.map(({ label, rec, sched }) => {
            const given = isRecordGiven(rec);
            const costText = !isBlank && given && rec?.cost_recovery ? String(rec.cost_recovery) : '';
            const remarkText = !isBlank
              ? given
                ? [rec?.treatment_date ? formatDate(rec.treatment_date) : '', clean(rec?.remarks)]
                    .filter(Boolean)
                    .join(' — ')
                : sched
                ? `Sched: ${formatDate(sched)}`
                : ''
              : '';
            return (
              <tr key={label} style={{ height: '20px' }}>
                <td style={{ border: '1px solid #000', padding: '2px 4px', fontWeight: 700, textAlign: 'center', whiteSpace: 'nowrap' }}>
                  {label}
                </td>
                <td style={{ border: '1px solid #000', padding: '2px 4px', textAlign: 'center' }}>
                  {renderDoseSignature(rec)}
                </td>
                <td style={{ border: '1px solid #000', padding: '2px 4px', textAlign: 'center' }}>
                  {costText}
                </td>
                <td style={{ border: '1px solid #000', padding: '2px 4px', fontSize: '8pt' }}>
                  {remarkText}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* Vaccine & Outcome Details */}
      <div className="abtc-print-section">
        <div className="abtc-print-row" style={{ marginBottom: '3px' }}>
          Route : &nbsp;{chk(isID)} ID &nbsp;{chk(isIM)} IM
        </div>

        <div className="abtc-print-row" style={{ marginBottom: '2px' }}>
          Vaccine: Brand Name: &nbsp;{chk(isVerorab)} Verorab &nbsp;{chk(isSpeeda)} Speeda &nbsp;{chk(isVaxirab)} Vaxirab
          {otherBrandNote ? <span style={{ marginLeft: '4px', fontWeight: 600 }}>({otherBrandNote})</span> : null}
        </div>

        <div className="abtc-print-row" style={{ marginBottom: '4px', paddingLeft: '44px' }}>
          Generic Name &nbsp;{chk(isPvrv)} PVRV &nbsp;{chk(isPcec)} PCEC
        </div>

        <div className="abtc-print-row" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '2px 4px', marginBottom: '3px' }}>
          <span style={{ whiteSpace: 'nowrap' }}>Batch/ Lot No.</span>
          <span style={{ ...lineStyle, flex: '1 1 110px' }}>{batchLotNo || '\u00A0'}</span>
          <span style={{ whiteSpace: 'nowrap', marginLeft: '4px' }}>Expiration Date:</span>
          <span style={{ ...lineStyle, flex: '1 1 110px' }}>{expirationDate || '\u00A0'}</span>
        </div>

        <div className="abtc-print-row" style={{ marginBottom: '3px' }}>
          Outcome of vaccination: &nbsp;{chk(isComplete)} Complete &nbsp;{chk(isIncomplete)} Incomplete
        </div>

        <div className="abtc-print-row" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '2px 4px', marginBottom: '3px' }}>
          <span style={{ whiteSpace: 'nowrap' }}>TT Vaccination Status:</span>
          <span style={{ ...lineStyle, flex: '1 1 140px' }}>{ttStatusVal || '\u00A0'}</span>
        </div>

        <div className="abtc-print-row" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '2px 4px', marginBottom: '3px' }}>
          <span style={{ whiteSpace: 'nowrap' }}>Medication Given:</span>
          <span style={{ ...lineStyle, flex: '1 1 140px' }}>{medGivenList || '\u00A0'}</span>
        </div>

        <div className="abtc-print-row" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '2px 4px', marginBottom: '2px' }}>
          <span style={{ whiteSpace: 'nowrap' }}>Remarks:</span>
          <span style={{ ...lineStyle, flex: '1 1 140px' }}>{generalRemarks || '\u00A0'}</span>
        </div>
      </div>
    </div>
  );
}
