import React from 'react';
import { formatDate } from '../utils/printHelpers';
import { deriveTreatmentCard, formatCardRemark, isRecordGiven } from '../utils/treatmentCardData';
import type { PrintableFormRecord, PrintableTreatmentRecord } from './PrintableForm';

export interface PrintablePatientCopyCardProps {
  record?: PrintableFormRecord | null;
  mode?: 'filled' | 'blank';
  /** Compact half-page layout so 2 patient copy cards fit cleanly on a single sheet. */
  compact?: boolean;
}

const clean = (val?: string | number | null): string => {
  if (val === undefined || val === null) return '';
  const s = String(val).trim();
  if (!s || s === '—' || s === '-' || s.toLowerCase() === 'null' || s.toLowerCase() === 'undefined') return '';
  return s;
};

function FieldItem({
  label,
  value,
  span = 1,
  compact = false,
}: {
  label: string;
  value?: React.ReactNode;
  span?: number;
  compact?: boolean;
}) {
  return (
    <div
      className="abtc-print-row"
      style={{
        gridColumn: `span ${span}`,
        display: 'flex',
        alignItems: 'baseline',
        gap: compact ? '5px' : '8px',
        borderBottom: compact ? '0.75pt solid #cbd5e1' : '1px solid #cbd5e1',
        paddingBottom: compact ? '2px' : '4px',
        minWidth: 0,
      }}
    >
      <span style={{ color: '#64748b', fontWeight: 400, whiteSpace: 'nowrap', flexShrink: 0 }}>
        {label}
      </span>
      <span
        style={{
          color: '#0f172a',
          fontWeight: 600,
          minWidth: 0,
          flex: '1 1 auto',
          overflow: compact ? 'hidden' : 'visible',
          textOverflow: compact ? 'ellipsis' : 'clip',
          whiteSpace: compact ? 'nowrap' : 'normal',
          overflowWrap: compact ? 'normal' : 'anywhere',
          wordBreak: compact ? 'normal' : 'break-word',
        }}
      >
        {value ?? '\u00A0'}
      </span>
    </div>
  );
}

function SectionHeading({ title, compact = false }: { title: string; compact?: boolean }) {
  return (
    <div
      className="pc-section-title abtc-print-header"
      style={{
        fontSize: compact ? '7.2pt' : '8.5pt',
        fontWeight: 700,
        letterSpacing: '0.04em',
        textTransform: 'uppercase',
        color: '#0f172a',
        borderBottom: compact ? '1pt solid #0f172a' : '1.5px solid #0f172a',
        paddingBottom: compact ? '2px' : '3px',
        marginTop: compact ? '6px' : '14px',
        marginBottom: compact ? '4px' : '8px',
      }}
    >
      {title}
    </div>
  );
}

export default function PrintablePatientCopyCard({
  record,
  mode = 'filled',
  compact = false,
}: PrintablePatientCopyCardProps) {
  const isBlank = mode === 'blank';
  const derived = deriveTreatmentCard(record);

  const clinic = record?.clinic;
  const patient = record?.patient;
  const bite = record?.bite;

  const clinicName = (clinic?.name || 'TAGOLOAN ANIMAL BITE CENTER').trim().toUpperCase();
  const clinicLocation = [clinic?.municipality || 'TAGOLOAN', clinic?.province || 'MISAMIS ORIENTAL']
    .filter(Boolean)
    .join(', ')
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
  const sexLabel = sexRaw === 'male' || sexRaw === 'm' ? 'Male' : sexRaw === 'female' || sexRaw === 'f' ? 'Female' : '';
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
  const exposureTypeLabel = isBiteType ? 'Bite' : isNoneBite ? 'None' : '';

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
  const sourceCategoryNumber =
    rawCat === 'I' || rawCat === '1'
      ? '1'
      : rawCat === 'II' || rawCat === '2'
      ? '2'
      : rawCat === 'III' || rawCat === '3'
      ? '3'
      : '';

  const siteWashed = bite?.site_washed;
  const washingLabel = siteWashed === true ? 'Yes' : siteWashed === false ? 'No' : '';

  const rigDateGiven =
    !isBlank && derived.rigGiven && derived.rigRec?.treatment_date
      ? clean(formatDate(derived.rigRec.treatment_date))
      : '';
  const rigAtLocation =
    !isBlank && derived.rigGiven
      ? clean(derived.rigRec?.external_facility_name || derived.rigRec?.injection_site || clinic?.name || '')
      : '';

  // On a booster episode's Patient Copy, backfill Day 0, Day 3, Day 7 from prior primary PEP (Day 28 removed)
  const priorPrimaryRecords =
    !isBlank && derived.isBoosterPlan ? (record?.prior_primary_pep?.treatment_records || []) : [];
  const findPriorPrimaryDose = (doseNumbers: number[]): PrintableTreatmentRecord | undefined =>
    priorPrimaryRecords.find(
      (r) => r.dose_number !== undefined && r.dose_number !== null && doseNumbers.includes(Number(r.dose_number)),
    );
  const priorD0 = findPriorPrimaryDose([0]);
  const priorD3 = findPriorPrimaryDose([3]);
  const priorD7 = findPriorPrimaryDose([7]);

  const d0DisplayRec = derived.d0Rec || priorD0;
  const d3DisplayRec = derived.d3Rec || priorD3;
  const d7DisplayRec = derived.d7Rec || priorD7;

  // Dose rows: Day 0, Day 3, Day 7 (NO Day 28), plus Boosters & any extra doses
  const primaryDoses: { label: string; rec?: PrintableTreatmentRecord; sched?: string }[] = [
    { label: priorD0 && !derived.d0Rec ? 'Day 0 (Prior)' : 'Day 0', rec: d0DisplayRec },
    {
      label: priorD3 && !derived.d3Rec ? 'Day 3 (Prior)' : 'Day 3',
      rec: d3DisplayRec,
      sched: derived.isBoosterPlan || derived.isTransferred ? undefined : derived.apt3?.appointment_date,
    },
    {
      label: priorD7 && !derived.d7Rec ? 'Day 7 (Prior)' : 'Day 7',
      rec: d7DisplayRec,
      sched: derived.isTransferred ? undefined : derived.apt7?.appointment_date,
    },
    ...(derived.hasB1 || derived.b1Rec ? [{ label: 'Booster 1', rec: derived.b1Rec }] : []),
    ...(derived.hasB2 || derived.b2Rec
      ? [
          {
            label: 'Booster 2',
            rec: derived.b2Rec,
            sched: derived.isBoosterPlan && !derived.isTransferred ? derived.apt3?.appointment_date : undefined,
          },
        ]
      : []),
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
    d7DisplayRec;

  // Route
  const routeList = Array.from(
    new Set(
      (givenDoses.length > 0 ? givenDoses : [firstGivenDose].filter(Boolean))
        .map((r) => (r?.route || '').trim().toUpperCase())
        .filter(Boolean),
    ),
  );
  const routeLabel = routeList.join(' / ');

  // Vaccine Brand & Generic
  const allBrands = Array.from(
    new Set(
      [
        ...givenDoses.map((r) => clean(r.vaccine_brand)),
        givenDoses.length === 0
          ? clean(firstGivenDose?.vaccine_brand || record?.latest_consultation?.prescribed_vaccine_type || '')
          : '',
      ].filter(Boolean),
    ),
  );
  const brandLabel = allBrands.join(', ');
  const allBrandsLower = allBrands.map((b) => b.toLowerCase());
  const inferredGenerics = new Set<string>();
  (givenDoses.length > 0 ? givenDoses : [firstGivenDose].filter(Boolean)).forEach((r) => {
    const g = clean(r?.vaccine_generic);
    if (g) inferredGenerics.add(g.toUpperCase());
  });
  if (inferredGenerics.size === 0) {
    if (allBrandsLower.some((b) => b.includes('verorab') || b.includes('speeda'))) inferredGenerics.add('PVRV');
    if (allBrandsLower.some((b) => b.includes('vaxirab'))) inferredGenerics.add('PCEC');
  }
  const genericLabel = Array.from(inferredGenerics).join(', ');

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

  // Outcome of vaccination (3 doses for primary PEP: Day 0, Day 3, Day 7)
  const givenCount = derived.isBoosterPlan ? currentEpisodeGivenDoses.length : givenDoses.length;
  const requiredDoses = derived.hasB2 ? 2 : derived.hasB1 ? 1 : 3;
  const outcomeLabel = !isBlank
    ? derived.isTransferred
      ? 'Transferred / Referred'
      : givenCount > 0
      ? givenCount >= requiredDoses
        ? 'Complete'
        : 'Incomplete'
      : ''
    : '';
  const transferSummary = !isBlank && derived.isTransferred
    ? [
        derived.transferredToFacility,
        derived.transferredDate && derived.transferredDate !== '—' ? `(${derived.transferredDate})` : '',
        derived.transferReason ? `· ${derived.transferReason}` : '',
      ]
        .filter(Boolean)
        .join(' ')
    : '';

  // Optional fields hidden in filled mode when nothing was entered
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
            derived.rigGiven ? derived.rigRec?.medication_given || derived.rigLabel : '',
            derived.ttGiven ? derived.ttRec?.medication_given || 'TT' : '',
            derived.atsGiven ? derived.atsRec?.medication_given || derived.atsLabel : '',
            ...derived.extraProphylaxisGiven.map((r) => r.medication_given || r.vaccine_brand || '').filter(Boolean),
            clean(record?.latest_consultation?.medication_treatment),
          ].filter(Boolean),
        ),
      ).join(', ')
    : '';

  const generalRemarks = !isBlank
    ? clean(record?.latest_consultation?.remarks || '')
    : '';

  const cellStyle: React.CSSProperties = {
    border: compact ? '0.75pt solid #cbd5e1' : '1px solid #cbd5e1',
    padding: compact ? '2.5px 5px' : '6px 8px',
    verticalAlign: 'middle',
  };

  return (
    <div
      id={compact ? undefined : 'tagoloan-patient-copy-form'}
      className={compact ? 'printable-patient-copy-compact' : 'printable-form-container'}
      style={{
        width: '100%',
        margin: '0 auto',
        padding: '0',
        backgroundColor: '#ffffff',
        color: '#0f172a',
        fontFamily: "'Inter', 'Segoe UI', Arial, Helvetica, sans-serif",
        fontSize: compact ? '7.5pt' : '9pt',
        lineHeight: compact ? 1.28 : 1.4,
        boxSizing: 'border-box',
        WebkitPrintColorAdjust: 'exact',
        printColorAdjust: 'exact',
      }}
    >
      {!compact && (
        <style>{`
          #tagoloan-patient-copy-form,
          #tagoloan-patient-copy-form * {
            box-sizing: border-box;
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
            }
          }
        `}</style>
      )}

      {/* Header */}
      {compact ? (
        <div
          className="abtc-print-header abtc-print-section"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            borderBottom: '1.25pt solid #0f172a',
            paddingBottom: '3px',
            marginBottom: '5px',
          }}
        >
          <div>
            <span style={{ fontSize: '10pt', fontWeight: 800, letterSpacing: '0.03em', color: '#0f172a' }}>
              {clinicName}
            </span>
            <span style={{ fontSize: '7pt', color: '#64748b', marginLeft: '6px' }}>{clinicLocation}</span>
          </div>
          <span
            style={{
              fontSize: '7.2pt',
              fontWeight: 700,
              letterSpacing: '0.05em',
              textTransform: 'uppercase',
              color: '#0f172a',
              whiteSpace: 'nowrap',
            }}
          >
            Patient Copy · Treatment Record
          </span>
        </div>
      ) : (
        <div className="abtc-print-header abtc-print-section" style={{ textAlign: 'center', marginBottom: '14px' }}>
          <h1
            style={{
              fontSize: '13.5pt',
              fontWeight: 800,
              textTransform: 'uppercase',
              letterSpacing: '0.03em',
              margin: '0 0 2px 0',
              color: '#0f172a',
            }}
          >
            {clinicName}
          </h1>
          <div style={{ fontSize: '8.5pt', color: '#64748b', marginBottom: '4px' }}>
            {clinicLocation}
          </div>
          <div
            style={{
              display: 'inline-block',
              fontSize: '8.5pt',
              fontWeight: 700,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: '#0f172a',
              borderBottom: '1.5px solid #0f172a',
              paddingBottom: '2px',
            }}
          >
            Patient Treatment Record
          </div>
        </div>
      )}

      {/* Patient Registration & Demographics */}
      {!isBlank ? (
        <div
          className="abtc-print-section"
          style={{
            display: 'grid',
            gridTemplateColumns: compact ? 'repeat(6, minmax(0, 1fr))' : 'repeat(2, minmax(0, 1fr))',
            columnGap: compact ? '10px' : '22px',
            rowGap: compact ? '3px' : '7px',
          }}
        >
          <FieldItem label="Registration No." value={registrationNo || '\u00A0'} span={compact ? 3 : 1} compact={compact} />
          <FieldItem label="Date Registered" value={dateRegistered || '\u00A0'} span={compact ? 3 : 1} compact={compact} />

          <FieldItem label="Name" value={patientName || '\u00A0'} span={compact ? 3 : 2} compact={compact} />
          <FieldItem label="Age" value={age || '\u00A0'} span={compact ? 1 : 1} compact={compact} />
          <FieldItem label="Sex" value={sexLabel || '\u00A0'} span={compact ? 2 : 1} compact={compact} />

          <FieldItem
            label="Address"
            value={address || '\u00A0'}
            span={compact ? (contactNumber ? 4 : 6) : 2}
            compact={compact}
          />
          {contactNumber && (
            <FieldItem label="Contact No." value={contactNumber} span={compact ? 2 : 2} compact={compact} />
          )}
        </div>
      ) : (
        <div
          className="abtc-print-section"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            columnGap: '22px',
            rowGap: '7px',
          }}
        >
          <FieldItem label="Registration No." value={'\u00A0'} />
          <FieldItem label="Date Registered" value={'\u00A0'} />
          <FieldItem label="Name" value={'\u00A0'} span={2} />
          <FieldItem label="Age" value={'\u00A0'} />
          <FieldItem label="Sex" value={<span style={{ fontWeight: 400, color: '#475569' }}>( ) M &nbsp;&nbsp; ( ) F</span>} />
          <FieldItem label="Address" value={'\u00A0'} span={2} />
          <FieldItem label="Contact Number" value={'\u00A0'} span={2} />
        </div>
      )}

      {/* HISTORY OF EXPOSURE */}
      <SectionHeading title="History of Exposure" compact={compact} />

      {!isBlank ? (
        <div
          className="abtc-print-section"
          style={{
            display: 'grid',
            gridTemplateColumns: compact ? 'repeat(6, minmax(0, 1fr))' : 'repeat(2, minmax(0, 1fr))',
            columnGap: compact ? '10px' : '22px',
            rowGap: compact ? '3px' : '7px',
          }}
        >
          <FieldItem label="Date" value={exposureDate || '\u00A0'} span={compact ? 2 : 1} compact={compact} />
          <FieldItem label="Place" value={placeOfExposure || '\u00A0'} span={compact ? 4 : 1} compact={compact} />

          <FieldItem label="Type" value={exposureTypeLabel || '\u00A0'} span={compact ? 1 : 1} compact={compact} />
          <FieldItem label="Source" value={sourceCategoryNumber || '\u00A0'} span={compact ? 1 : 1} compact={compact} />
          <FieldItem label="Bite Site" value={biteSite || '\u00A0'} span={compact ? 4 : 2} compact={compact} />

          {washingLabel && (
            <FieldItem label="Washing of Site" value={washingLabel} span={compact ? 2 : 1} compact={compact} />
          )}
          {rigDateGiven && (
            <FieldItem label="RIG Date Given" value={rigDateGiven} span={compact ? 2 : 1} compact={compact} />
          )}
          {rigAtLocation && (
            <FieldItem label="RIG Given At" value={rigAtLocation} span={compact ? 2 : 2} compact={compact} />
          )}
        </div>
      ) : (
        <div
          className="abtc-print-section"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            columnGap: '22px',
            rowGap: '7px',
          }}
        >
          <FieldItem label="Date" value={'\u00A0'} />
          <FieldItem label="Place" value={'\u00A0'} />
          <FieldItem label="Type" value={<span style={{ fontWeight: 400, color: '#475569' }}>( ) Bite &nbsp;&nbsp; ( ) None</span>} />
          <FieldItem label="Bite Site" value={'\u00A0'} />
          <FieldItem label="Source of Exposure" value={<span style={{ fontWeight: 400, color: '#475569' }}>( ) 1 &nbsp;&nbsp; ( ) 2 &nbsp;&nbsp; ( ) 3</span>} />
          <FieldItem label="Washing of Site" value={<span style={{ fontWeight: 400, color: '#475569' }}>( ) Yes &nbsp;&nbsp; ( ) No</span>} />
          <FieldItem label="RIG Date Given" value={'\u00A0'} />
          <FieldItem label="RIG Given At" value={'\u00A0'} />
        </div>
      )}

      {/* POST EXPOSURE IMMUNIZATION */}
      <SectionHeading title="Post Exposure Immunization" compact={compact} />

      <table
        style={{
          width: '100%',
          borderCollapse: 'collapse',
          border: compact ? '0.75pt solid #cbd5e1' : '1px solid #cbd5e1',
          marginBottom: compact ? '5px' : '10px',
          fontSize: compact ? '7.3pt' : '8.5pt',
          tableLayout: 'fixed',
        }}
      >
        <thead>
          <tr style={{ backgroundColor: '#f8fafc' }}>
            <th style={{ ...cellStyle, width: '16%', textAlign: 'left', fontSize: compact ? '6.6pt' : '7.5pt', fontWeight: 600, color: '#475569', textTransform: 'uppercase' }}>
              Dose
            </th>
            <th style={{ ...cellStyle, width: '20%', textAlign: 'center', fontSize: compact ? '6.6pt' : '7.5pt', fontWeight: 600, color: '#475569', textTransform: 'uppercase' }}>
              Signature
            </th>
            <th style={{ ...cellStyle, width: '18%', textAlign: 'center', fontSize: compact ? '6.6pt' : '7.5pt', fontWeight: 600, color: '#475569', textTransform: 'uppercase' }}>
              Cost Recovery
            </th>
            <th style={{ ...cellStyle, width: '46%', textAlign: 'left', fontSize: compact ? '6.6pt' : '7.5pt', fontWeight: 600, color: '#475569', textTransform: 'uppercase' }}>
              Remarks
            </th>
          </tr>
        </thead>
        <tbody>
          {primaryDoses.map(({ label, rec, sched }) => {
            const given = isRecordGiven(rec);
            const remarkText = !isBlank
              ? given
                ? formatCardRemark(rec?.treatment_date ? formatDate(rec.treatment_date) : '', rec?.remarks)
                : sched
                ? `Sched: ${formatDate(sched)}`
                : ''
              : '';
            return (
              <tr key={label} style={{ height: compact ? '16px' : '22px' }}>
                <td style={{ ...cellStyle, fontWeight: 700, color: '#0f172a', whiteSpace: 'nowrap' }}>
                  {label}
                </td>
                {/* Signature & Cost Recovery left empty for hand signing */}
                <td style={{ ...cellStyle, textAlign: 'center' }} />
                <td style={{ ...cellStyle, textAlign: 'center' }} />
                <td style={{ ...cellStyle, fontSize: compact ? '7pt' : '8pt', color: given ? '#0f172a' : '#64748b' }}>
                  {remarkText}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* VACCINE & OUTCOME DETAILS */}
      {!isBlank ? (
        <div
          className="abtc-print-section"
          style={{
            display: 'grid',
            gridTemplateColumns: compact ? 'repeat(6, minmax(0, 1fr))' : 'repeat(2, minmax(0, 1fr))',
            columnGap: compact ? '10px' : '22px',
            rowGap: compact ? '3px' : '7px',
          }}
        >
          <FieldItem label="Route" value={routeLabel || '\u00A0'} span={compact ? 1 : 1} compact={compact} />
          <FieldItem label="Brand" value={brandLabel || '\u00A0'} span={compact ? 2 : 1} compact={compact} />
          <FieldItem label="Generic" value={genericLabel || '\u00A0'} span={compact ? 1 : 1} compact={compact} />
          <FieldItem label="Outcome" value={outcomeLabel || '\u00A0'} span={compact ? 2 : 1} compact={compact} />

          <FieldItem label="Batch / Lot No." value={batchLotNo || '\u00A0'} span={compact ? 3 : 1} compact={compact} />
          <FieldItem label="Expiration Date" value={expirationDate || '\u00A0'} span={compact ? 3 : 1} compact={compact} />

          {ttStatusVal && (
            <FieldItem label="TT Vaccination Status" value={ttStatusVal} span={compact ? 3 : 2} compact={compact} />
          )}
          {medGivenList && (
            <FieldItem
              label="Medication Given"
              value={medGivenList}
              span={compact ? (ttStatusVal ? 3 : 6) : 2}
              compact={compact}
            />
          )}
          {generalRemarks && (
            <FieldItem label="Remarks" value={generalRemarks} span={compact ? 6 : 2} compact={compact} />
          )}
          {transferSummary && (
            <FieldItem label="Transferred to" value={transferSummary} span={compact ? 6 : 2} compact={compact} />
          )}
        </div>
      ) : (
        <div
          className="abtc-print-section"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            columnGap: '22px',
            rowGap: '7px',
          }}
        >
          <FieldItem label="Route" value={<span style={{ fontWeight: 400, color: '#475569' }}>( ) ID &nbsp;&nbsp; ( ) IM</span>} />
          <FieldItem label="Outcome" value={<span style={{ fontWeight: 400, color: '#475569' }}>( ) Complete &nbsp;&nbsp; ( ) Incomplete</span>} />
          <FieldItem
            label="Vaccine Brand"
            value={<span style={{ fontWeight: 400, color: '#475569' }}>( ) Verorab &nbsp;&nbsp; ( ) Speeda &nbsp;&nbsp; ( ) Vaxirab</span>}
            span={2}
          />
          <FieldItem
            label="Generic Name"
            value={<span style={{ fontWeight: 400, color: '#475569' }}>( ) PVRV &nbsp;&nbsp; ( ) PCEC</span>}
            span={2}
          />
          <FieldItem label="Batch / Lot No." value={'\u00A0'} />
          <FieldItem label="Expiration Date" value={'\u00A0'} />
          <FieldItem label="TT Vaccination Status" value={'\u00A0'} span={2} />
          <FieldItem label="Medication Given" value={'\u00A0'} span={2} />
          <FieldItem label="Remarks" value={'\u00A0'} span={2} />
        </div>
      )}
    </div>
  );
}
