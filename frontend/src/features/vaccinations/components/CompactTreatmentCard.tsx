import React from 'react';
import { formatDate } from '../utils/printHelpers';
import { deriveTreatmentCard, getStaffName, isRecordGiven } from '../utils/treatmentCardData';
import type { PrintableFormRecord, PrintableTreatmentRecord } from './PrintableForm';

/**
 * Compact half-page (A5 landscape) Animal Bite Treatment Card (Clinic Copy).
 *
 * Matches the clean redesigned PrintableForm aesthetic in a denser layout so
 * two cards for different patients fit cleanly on one sheet of bond paper.
 */
export interface CompactTreatmentCardProps {
  record: PrintableFormRecord;
  /** Pre-fetched signature data URLs keyed by treatment_id (null = unavailable). */
  signatures?: Record<string, string | null>;
}

interface CardRow {
  key: string;
  period: React.ReactNode;
  rec?: PrintableTreatmentRecord;
  route: string;
  scheduledDate?: string;
}

const cellStyle: React.CSSProperties = {
  border: '0.75pt solid #cbd5e1',
  padding: '2px 5px',
  verticalAlign: 'middle',
};

function Field({ label, value, span = 1 }: { label: string; value: React.ReactNode; span?: number }) {
  return (
    <div
      style={{
        gridColumn: `span ${span}`,
        minWidth: 0,
        display: 'flex',
        gap: '5px',
        alignItems: 'baseline',
        borderBottom: '0.75pt solid #cbd5e1',
        paddingBottom: '2px',
      }}
    >
      <span style={{ fontWeight: 400, color: '#64748b', whiteSpace: 'nowrap', flexShrink: 0 }}>{label}</span>
      <span
        style={{
          fontWeight: 600,
          color: '#0f172a',
          flex: 1,
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {value || '—'}
      </span>
    </div>
  );
}

export default function CompactTreatmentCard({ record, signatures = {} }: CompactTreatmentCardProps) {
  const c = deriveTreatmentCard(record);
  const doseRoute = (rec?: PrintableTreatmentRecord) =>
    isRecordGiven(rec) ? ((rec?.route || '').toUpperCase()) : '';

  const rows: CardRow[] = c.isBoosterPlan
    ? []
    : [
        { key: 'd0', period: 'Day 0', rec: c.d0Rec, route: doseRoute(c.d0Rec) },
        { key: 'd3', period: 'Day 3', rec: c.d3Rec, route: doseRoute(c.d3Rec), scheduledDate: c.isTransferred ? undefined : c.apt3?.appointment_date },
        { key: 'd7', period: 'Day 7', rec: c.d7Rec, route: doseRoute(c.d7Rec), scheduledDate: c.isTransferred ? undefined : c.apt7?.appointment_date },
      ];
  if (c.hasB1) rows.push({ key: 'b1', period: 'Booster 1', rec: c.b1Rec, route: doseRoute(c.b1Rec) });
  if (c.hasB2) rows.push({ key: 'b2', period: 'Booster 2', rec: c.b2Rec, route: doseRoute(c.b2Rec), scheduledDate: c.isBoosterPlan && !c.isTransferred ? c.apt3?.appointment_date : undefined });
  if (c.hasRig) {
    rows.push({
      key: 'rig',
      period: <>{c.rigLabel} {c.rigCalculatedMl ? <span style={{ fontWeight: 400 }}>{c.rigCalculatedMl} ml</span> : null}</>,
      rec: c.rigRec,
      route: c.rigGiven ? (c.rigRec?.route === 'wound_infiltration' || !c.rigRec?.route ? 'Wound Infiltration' : c.rigRec.route) : '',
    });
  }
  if (c.hasTt) {
    rows.push({
      key: 'tt',
      period: <>TT {c.ttRec?.dosage_ml ? <span style={{ fontWeight: 400 }}>{c.ttRec.dosage_ml} ml</span> : null}</>,
      rec: c.ttRec,
      route: c.ttGiven ? (c.ttRec?.route || 'IM') : '',
    });
  }
  if (c.hasAts) {
    rows.push({ key: 'ats', period: c.atsLabel, rec: c.atsRec, route: c.atsGiven ? (c.atsRec?.route || 'IM') : '' });
  }

  const pastBiteText = c.hasPastBite === true
    ? `Yes${c.pastBiteDates ? ` (${c.pastBiteDates})` : ''} · PEP completed: ${c.pepCompleted ? 'Yes' : 'No'}`
    : 'No';

  const renderGivenBy = (rec?: PrintableTreatmentRecord) => {
    if (!isRecordGiven(rec)) return null;
    const sig = rec?.treatment_id ? signatures[String(rec.treatment_id)] : null;
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
        <span style={{ whiteSpace: 'nowrap' }}>{getStaffName(rec)}</span>
        {sig ? (
          <img src={sig} alt="Signature" style={{ maxHeight: '14px', maxWidth: '58px', objectFit: 'contain' }} />
        ) : rec?.signature ? (
          <span style={{ fontSize: '6.5pt', color: '#475569' }}>Signed</span>
        ) : null}
      </div>
    );
  };

  return (
    <div
      className="compact-treatment-card"
      style={{
        width: '100%',
        color: '#0f172a',
        fontFamily: "'Inter', 'Segoe UI', Arial, Helvetica, sans-serif",
        fontSize: '7.8pt',
        lineHeight: 1.32,
        boxSizing: 'border-box',
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderBottom: '1.25pt solid #0f172a', paddingBottom: '3px', marginBottom: '5px' }}>
        <div>
          <span style={{ fontSize: '10.5pt', fontWeight: 800, letterSpacing: '0.03em', color: '#0f172a' }}>{c.clinicTitle}</span>
          <span style={{ fontSize: '7.2pt', marginLeft: '6px', color: '#64748b' }}>Clinic Copy · {c.clinicSubtitle}</span>
        </div>
        <div style={{ fontSize: '7pt', color: '#64748b', whiteSpace: 'nowrap' }}>
          DOH <strong style={{ color: '#0f172a' }}>{c.dohAccredNo}</strong>
          {' · '}
          PHIC <strong style={{ color: '#0f172a' }}>{c.philhealthAccredNo}</strong>
        </div>
      </div>

      {/* Patient & exposure grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', columnGap: '10px', rowGap: '3px', marginBottom: '5px' }}>
        <Field label="Date" value={c.dateVal} span={2} />
        <Field label="Registry No." value={c.registryNoVal} span={2} />
        <Field label="ICD-10" value={c.icd10Code} span={2} />

        <Field label="Patient" value={c.patientName} span={3} />
        <Field label="Age / Sex" value={`${c.age} / ${c.formattedSex}`} span={1} />
        <Field label="DOB" value={c.dob} span={2} />

        <Field label="Address" value={c.address} span={4} />
        <Field label="PhilHealth" value={`${c.formattedPhStatus}${c.philhealthPin && c.philhealthPin !== '—' ? ` · ${c.philhealthPin}` : ''}`} span={2} />

        <Field label="Category" value={c.formattedCat} span={2} />
        <Field label="Date exposed" value={c.exposureDate} span={2} />
        <Field label="Started" value={c.treatmentStartDate} span={2} />

        <Field label="Place of exposure" value={c.placeOfExposure} span={c.referredByVal && c.referredByVal !== '—' ? 4 : 6} />
        {c.referredByVal && c.referredByVal !== '—' && <Field label="Referred by" value={c.referredByVal} span={2} />}
      </div>

      {/* Exposure details — chosen answers only */}
      <div
        style={{
          marginBottom: '6px',
          display: 'flex',
          flexWrap: 'wrap',
          columnGap: '12px',
          rowGap: '2px',
          fontSize: '7.5pt',
          color: '#0f172a',
        }}
      >
        {c.chosenModes.length > 0 && (
          <span><span style={{ color: '#64748b' }}>Mode:</span> <strong>{c.chosenModes.join(', ')}</strong></span>
        )}
        {c.chosenParts.length > 0 && (
          <span><span style={{ color: '#64748b' }}>Body part:</span> <strong>{c.chosenParts.join(', ')}</strong></span>
        )}
        <span><span style={{ color: '#64748b' }}>Animal:</span> <strong>{c.animalLabel}</strong></span>
        <span><span style={{ color: '#64748b' }}>Past bite:</span> <strong>{pastBiteText}</strong></span>
      </div>

      {/* Period Exposure Vaccination Record */}
      <table style={{ width: '100%', borderCollapse: 'collapse', border: '0.75pt solid #cbd5e1', fontSize: '7.6pt' }}>
        <thead>
          <tr style={{ backgroundColor: '#f8fafc' }}>
            <th style={{ ...cellStyle, width: '20%', textAlign: 'left', fontSize: '6.8pt', fontWeight: 600, color: '#475569', textTransform: 'uppercase' }}>Period</th>
            <th style={{ ...cellStyle, width: '18%', textAlign: 'center', fontSize: '6.8pt', fontWeight: 600, color: '#475569', textTransform: 'uppercase' }}>Adm. Route</th>
            <th style={{ ...cellStyle, width: '18%', textAlign: 'center', fontSize: '6.8pt', fontWeight: 600, color: '#475569', textTransform: 'uppercase' }}>Date</th>
            <th style={{ ...cellStyle, width: '44%', textAlign: 'center', fontSize: '6.8pt', fontWeight: 600, color: '#475569', textTransform: 'uppercase' }}>Given By / Signature</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const given = isRecordGiven(row.rec);
            return (
              <tr key={row.key} style={{ height: '17px' }}>
                <td style={{ ...cellStyle, fontWeight: 700, whiteSpace: 'nowrap', color: '#0f172a' }}>{row.period}</td>
                <td style={{ ...cellStyle, textAlign: 'center', color: '#0f172a' }}>{row.route}</td>
                <td style={{ ...cellStyle, textAlign: 'center', whiteSpace: 'nowrap', color: '#0f172a' }}>
                  {given && row.rec?.treatment_date
                    ? formatDate(row.rec.treatment_date)
                    : row.scheduledDate
                    ? <span style={{ color: '#64748b' }}>{formatDate(row.scheduledDate)}</span>
                    : ''}
                </td>
                <td style={{ ...cellStyle, color: '#0f172a' }}>{renderGivenBy(row.rec)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {c.isTransferred && (
        <div
          style={{
            marginTop: '4px',
            padding: '2.5px 6px',
            border: '0.75pt solid #94a3b8',
            borderLeft: '2pt solid #0f172a',
            backgroundColor: '#f8fafc',
            fontSize: '7.2pt',
            color: '#0f172a',
          }}
        >
          <strong>Transferred / Referred</strong>
          {c.transferredToFacility ? ` to ${c.transferredToFacility}` : ''}
          {c.transferredDate && c.transferredDate !== '—' ? ` (${c.transferredDate})` : ''}
          {c.transferReason ? ` · ${c.transferReason}` : ''}
        </div>
      )}
    </div>
  );
}
