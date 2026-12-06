import React from 'react';
import SignatureImage from '../../../shared/components/SignatureImage';
import { formatDate } from '../utils/printHelpers';
import { deriveTreatmentCard, getStaffName, isRecordGiven } from '../utils/treatmentCardData';

export interface PrintableTreatmentRecord {
  dose_number?: number;
  period?: string;
  route?: string;
  injection_site?: string;
  dosage_ml?: string | number;
  dose_iu?: string | number;
  treatment_date?: string;
  scheduled_date?: string;
  vaccine_type?: string;
  vaccine_brand?: string;
  vaccine_generic?: string;
  batch_number?: string;
  batch_no?: string;
  expiration_date?: string;
  tt_status?: string;
  cost_recovery?: string | number;
  administered_by?: any;
  administeredBy?: any;
  professional_license_no?: string;
  signature?: string;
  treatment_id?: number | string;
  status?: string;
  outcome?: string;
  remarks?: string;
  voided_at?: string | null;
  medication_given?: string;
  external_facility_name?: string;
}

export interface PrintableFormRecord {
  clinic?: {
    name?: string;
    doh_accreditation_no?: string;
    philhealth_accreditation_no?: string;
    hospital_no?: string;
    province?: string;
    municipality?: string;
    address?: string;
    contact_number?: string;
    phone?: string;
    left_print_logo_url?: string | null;
    right_print_logo_url?: string | null;
    left_print_logo_path?: string | null;
    right_print_logo_path?: string | null;
  };
  logos?: {
    leftLogoUrl?: string | null;
    rightLogoUrl?: string | null;
  };
  patient?: {
    patient_number?: string;
    full_name?: string;
    age?: number | string;
    gender?: string;
    date_of_birth?: string;
    address?: string;
    contact_number?: string;
    registration_date?: string;
    philhealth_no?: string;
    philhealth_status?: string;
    hospital_no?: string;
    weight?: number | string;
  };
  bite?: {
    bite_date?: string;
    date_treatment_started?: string;
    bite_place?: string;
    exposure_category?: string;
    severity?: string;
    case_number?: string;
    referred_from?: string;
    mode_of_exposure?: string;
    body_part_exposed?: string;
    animal_type?: string;
    plan_type?: string;
    site_washed?: boolean | null;
    icd_code?: string;
    status?: string;
    transferred_to_facility?: string | null;
    transfer_reason?: string | null;
    transferred_at?: string | null;
  };
  cardDate?: string;
  registryNo?: string;
  hospitalNo?: string;
  referredBy?: string;
  exposureCategory?: string;
  modeOfExposure?: string;
  bodyPartExposed?: string;
  animalType?: string;
  animalTypeOthers?: string;
  pastBiteHistory?: boolean;
  pastBiteDates?: string;
  pastPepCompleted?: boolean;
  icd10Code?: string;
  placeOfExposure?: string;
  treatment_records?: PrintableTreatmentRecord[];
  prophylaxis_records?: PrintableTreatmentRecord[];
  latest_consultation?: any;
  consultation_history?: any[];
  doses?: PrintableTreatmentRecord[];
  selected_consultation_id?: number | null;
  appointments?: any[];
  prior_primary_pep?: {
    bite_id?: number;
    episode_number?: number | null;
    bite_date?: string | null;
    treatment_records?: PrintableTreatmentRecord[];
  } | null;
}

export interface PrintableFormProps {
  record?: PrintableFormRecord | null;
  mode?: 'filled' | 'blank';
}

const hasVal = (v?: string | number | null): boolean => {
  if (v === undefined || v === null) return false;
  const s = String(v).trim();
  return Boolean(s && s !== '—' && s !== '-');
};

function FieldItem({
  label,
  value,
  span = 1,
}: {
  label: string;
  value?: React.ReactNode;
  span?: number;
}) {
  return (
    <div
      className="abtc-print-row"
      style={{
        gridColumn: `span ${span}`,
        display: 'flex',
        alignItems: 'baseline',
        gap: '8px',
        borderBottom: '1px solid #cbd5e1',
        paddingBottom: '4px',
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
          overflowWrap: 'anywhere',
          wordBreak: 'break-word',
        }}
      >
        {value ?? '\u00A0'}
      </span>
    </div>
  );
}

function SectionHeading({ title }: { title: string }) {
  return (
    <div
      className="abtc-print-header"
      style={{
        fontSize: '8.5pt',
        fontWeight: 700,
        letterSpacing: '0.04em',
        textTransform: 'uppercase',
        color: '#0f172a',
        borderBottom: '1.5px solid #0f172a',
        paddingBottom: '3px',
        marginTop: '14px',
        marginBottom: '8px',
      }}
    >
      {title}
    </div>
  );
}

export default function PrintableForm({ record, mode = 'filled' }: PrintableFormProps) {
  const isBlank = mode === 'blank';

  const {
    clinicTitle, clinicSubtitle, dohAccredNo, philhealthAccredNo, philhealthPin,
    dateVal, registryNoVal, hospitalNoVal, referredByVal, formattedPhStatus,
    patientName, age, dob, address, formattedSex, formattedCat, exposureDate, placeOfExposure,
    chosenModes, chosenParts, animalLabel, hasPastBite, pastBiteDates, pepCompleted,
    d0Rec, d3Rec, d7Rec, b1Rec, b2Rec, rigRec, ttRec, atsRec,
    rigGiven, ttGiven, atsGiven, rigLabel, atsLabel,
    extraProphylaxisGiven, extraVaccineDosesGiven,
    treatmentStartDate, apt3, apt7, rigCalculatedMl,
    isBoosterPlan, hasB1, hasB2, hasRig, hasTt, hasAts, icd10Code,
    isTransferred, transferredToFacility, transferReason, transferredDate,
  } = deriveTreatmentCard(record);

  const renderSignature = (rec?: PrintableTreatmentRecord) => {
    if (!rec) return null;
    if (rec.treatment_id) {
      return (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', maxHeight: '20px', overflow: 'hidden' }}>
          <SignatureImage
            endpoint={`/vaccination-records/${rec.treatment_id}/signature`}
            style={{ maxHeight: '20px', maxWidth: '80px', objectFit: 'contain' }}
            silentFallback={true}
          />
        </div>
      );
    }
    if (rec.signature) {
      return <span style={{ fontSize: '7.5pt', color: '#0f172a' }}>Signed</span>;
    }
    return null;
  };

  const cellStyle: React.CSSProperties = {
    border: '1px solid #cbd5e1',
    padding: '6px 8px',
    verticalAlign: 'middle',
  };

  const renderTableRow = (period: string, rec?: PrintableTreatmentRecord, scheduledDate?: string) => {
    const isGiven = isRecordGiven(rec);
    const route = (rec?.route || '').toUpperCase();

    return (
      <tr key={period}>
        <td style={{ ...cellStyle, fontWeight: 700, color: '#0f172a' }}>{period}</td>
        <td style={{ ...cellStyle, textAlign: 'center', color: '#0f172a' }}>
          {isBlank ? (
            <span style={{ whiteSpace: 'nowrap', color: '#475569' }}>( ) ID &nbsp; ( ) IM</span>
          ) : isGiven && route ? (
            route
          ) : (
            ''
          )}
        </td>
        <td style={{ ...cellStyle, textAlign: 'center', color: '#0f172a', whiteSpace: 'nowrap' }}>
          {!isBlank ? (
            isGiven && rec?.treatment_date ? (
              formatDate(rec.treatment_date)
            ) : scheduledDate ? (
              <span style={{ color: '#475569' }}>{formatDate(scheduledDate)}</span>
            ) : (
              ''
            )
          ) : (
            ''
          )}
        </td>
        <td style={{ ...cellStyle, textAlign: 'center', color: '#0f172a', overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
          {!isBlank && isGiven ? getStaffName(rec) : ''}
        </td>
        <td style={{ ...cellStyle, textAlign: 'center' }}>
          {!isBlank && isGiven ? renderSignature(rec) : ''}
        </td>
      </tr>
    );
  };

  const philhealthSummary = (() => {
    const parts: string[] = [];
    if (hasVal(formattedPhStatus)) parts.push(formattedPhStatus);
    if (hasVal(philhealthPin)) parts.push(`PIN ${philhealthPin}`);
    return parts.join(' · ');
  })();

  const pastBiteSummary = (() => {
    if (hasPastBite === true) {
      const details: string[] = ['Yes'];
      if (hasVal(pastBiteDates)) details.push(`(${pastBiteDates})`);
      if (pepCompleted !== undefined) details.push(`· PEP completed: ${pepCompleted ? 'Yes' : 'No'}`);
      return details.join(' ');
    }
    return 'No';
  })();

  const showPrimaryRows = isBlank || !isBoosterPlan;
  const showBooster1 = isBlank || hasB1;
  const showBooster2 = isBlank || hasB2;
  const showRigRow = isBlank || hasRig;
  const showTtRow = isBlank || hasTt;
  const showAtsRow = isBlank || hasAts;

  return (
    <div
      id="tagoloan-printable-form"
      className="printable-form-container"
      style={{
        width: '100%',
        margin: '0 auto',
        padding: '0',
        backgroundColor: '#ffffff',
        color: '#0f172a',
        fontFamily: "'Inter', 'Segoe UI', Arial, Helvetica, sans-serif",
        fontSize: '9pt',
        lineHeight: 1.4,
        boxSizing: 'border-box',
        WebkitPrintColorAdjust: 'exact',
        printColorAdjust: 'exact',
      }}
    >
      <style>{`
        #tagoloan-printable-form,
        #tagoloan-printable-form * {
          box-sizing: border-box;
        }
        #tagoloan-printable-form table {
          width: 100%;
          border-collapse: collapse;
          table-layout: fixed;
        }
        #tagoloan-printable-form thead {
          display: table-header-group;
        }
        #tagoloan-printable-form th,
        #tagoloan-printable-form td {
          overflow-wrap: anywhere;
          word-break: break-word;
        }
        #tagoloan-printable-form .abtc-print-header {
          break-after: avoid;
          page-break-after: avoid;
        }
        #tagoloan-printable-form .abtc-print-section,
        #tagoloan-printable-form .abtc-print-row,
        #tagoloan-printable-form tr {
          break-inside: avoid;
          page-break-inside: avoid;
        }
        @media print {
          #tagoloan-printable-form,
          #tagoloan-printable-form * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          #tagoloan-printable-form {
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
          }
        }
      `}</style>

      {/* Header */}
      <div className="abtc-print-header abtc-print-section" style={{ textAlign: 'center', marginBottom: '16px' }}>
        <h1
          style={{
            fontSize: '14pt',
            fontWeight: 800,
            textTransform: 'uppercase',
            letterSpacing: '0.03em',
            margin: '0 0 3px 0',
            color: '#0f172a',
          }}
        >
          {clinicTitle}
        </h1>
        <div style={{ fontSize: '8.5pt', color: '#64748b', fontWeight: 400 }}>
          {clinicSubtitle}
        </div>
      </div>

      {/* Patient & Facility Information */}
      {!isBlank ? (
        <div
          className="abtc-print-section"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            columnGap: '24px',
            rowGap: '7px',
          }}
        >
          <FieldItem label="Date" value={hasVal(dateVal) ? dateVal : '\u00A0'} />
          <FieldItem label="Registry No." value={hasVal(registryNoVal) ? registryNoVal : '\u00A0'} />

          <FieldItem label="DOH Accreditation No." value={dohAccredNo} />
          <FieldItem label="PhilHealth Accreditation No." value={philhealthAccredNo} />

          {hasVal(philhealthSummary) && (
            <FieldItem label="PhilHealth" value={philhealthSummary} />
          )}
          {hasVal(hospitalNoVal) && <FieldItem label="Hospital No." value={hospitalNoVal} />}
          {hasVal(referredByVal) && <FieldItem label="Referred by" value={referredByVal} />}

          <FieldItem label="Patient name" value={hasVal(patientName) ? patientName : '\u00A0'} span={2} />

          <FieldItem label="Age" value={hasVal(age) ? age : '\u00A0'} />
          <FieldItem label="Sex" value={hasVal(formattedSex) ? formattedSex : '\u00A0'} />

          <FieldItem label="Date of birth" value={hasVal(dob) ? dob : '\u00A0'} />
          {hasVal(icd10Code) ? <FieldItem label="ICD-10 Code" value={icd10Code} /> : <div />}

          <FieldItem label="Address" value={hasVal(address) ? address : '\u00A0'} span={2} />

          <FieldItem label="Exposure category" value={hasVal(formattedCat) ? formattedCat : '\u00A0'} />
          <FieldItem label="Date of exposure" value={hasVal(exposureDate) ? exposureDate : '\u00A0'} />

          <FieldItem label="Date treatment started" value={hasVal(treatmentStartDate) ? treatmentStartDate : '\u00A0'} />
          <FieldItem label="Place of exposure" value={hasVal(placeOfExposure) ? placeOfExposure : '\u00A0'} />
        </div>
      ) : (
        <div
          className="abtc-print-section"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            columnGap: '24px',
            rowGap: '7px',
          }}
        >
          <FieldItem label="Date" value={'\u00A0'} />
          <FieldItem label="Registry No." value={'\u00A0'} />

          <FieldItem label="DOH Accreditation No." value={dohAccredNo} />
          <FieldItem label="Hospital No." value={'\u00A0'} />

          <FieldItem label="PhilHealth Accreditation No." value={philhealthAccredNo} />
          <FieldItem label="Referred by" value={'\u00A0'} />

          <FieldItem label="PhilHealth PIN" value={'\u00A0'} />
          <FieldItem label="PhilHealth Status" value={<span style={{ fontWeight: 400, color: '#475569' }}>( ) Member &nbsp;&nbsp; ( ) Dependent</span>} />

          <FieldItem label="Patient name" value={'\u00A0'} span={2} />

          <FieldItem label="Age" value={'\u00A0'} />
          <FieldItem label="Sex" value={<span style={{ fontWeight: 400, color: '#475569' }}>( ) Male &nbsp;&nbsp; ( ) Female</span>} />

          <FieldItem label="Date of birth" value={'\u00A0'} />
          <FieldItem label="ICD-10 Code" value={'\u00A0'} />

          <FieldItem label="Address" value={'\u00A0'} span={2} />

          <FieldItem
            label="Exposure category"
            value={<span style={{ fontWeight: 400, color: '#475569' }}>( ) I &nbsp;&nbsp; ( ) II &nbsp;&nbsp; ( ) III</span>}
          />
          <FieldItem label="Date of exposure" value={'\u00A0'} />

          <FieldItem label="Date treatment started" value={'\u00A0'} />
          <FieldItem label="Place of exposure" value={'\u00A0'} />
        </div>
      )}

      {/* EXPOSURE DETAILS */}
      <SectionHeading title="Exposure Details" />

      {!isBlank ? (
        <div
          className="abtc-print-section"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            columnGap: '24px',
            rowGap: '7px',
          }}
        >
          <FieldItem
            label="1. Mode of exposure"
            value={chosenModes.length > 0 ? chosenModes.join(', ') : '—'}
            span={2}
          />
          <FieldItem
            label="2. Body part exposed"
            value={chosenParts.length > 0 ? chosenParts.join(', ') : '—'}
            span={2}
          />
          <FieldItem label="3. Type of animal" value={animalLabel} />
          <FieldItem label="4. Past history of animal bite" value={pastBiteSummary} />
        </div>
      ) : (
        <div
          className="abtc-print-section"
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1.15fr) minmax(0, 1fr)',
            gap: '16px',
            fontSize: '8.5pt',
            color: '#334155',
            lineHeight: 1.5,
          }}
        >
          <div>
            <div style={{ fontWeight: 700, color: '#0f172a', marginBottom: '2px' }}>1. Mode of Animal Exposure</div>
            <div>( ) Nibbling/Licking of uncovered skin</div>
            <div>( ) Nibbling/Licking of wounded/broken skin</div>
            <div>( ) Scratch / Abrasion</div>
            <div>( ) Transdermal Bite</div>
            <div>( ) Handling / Ingestion of raw infected meat</div>
            <div style={{ marginTop: '6px' }}>
              <strong style={{ color: '#0f172a' }}>4. Past history of animal bite:</strong> &nbsp;( ) Yes &nbsp;&nbsp;( ) No
            </div>
          </div>
          <div>
            <div style={{ fontWeight: 700, color: '#0f172a', marginBottom: '2px' }}>2. Body Part Affected / Exposed</div>
            <div>( ) Head and/or neck</div>
            <div>( ) Other parts of the body</div>
            <div>( ) N / A if Ingestion mode</div>
            <div style={{ marginTop: '6px' }}>
              <strong style={{ color: '#0f172a' }}>3. Type of animal:</strong> &nbsp;( ) Dog &nbsp;&nbsp;( ) Others: ____________
            </div>
            <div style={{ marginTop: '4px' }}>If yes, specify dates: ______________________</div>
            <div style={{ marginTop: '4px' }}>Was PEP immunization completed: &nbsp;( ) Yes &nbsp;&nbsp;( ) No</div>
          </div>
        </div>
      )}

      {/* PERIOD EXPOSURE VACCINATION RECORD */}
      <SectionHeading title="Period Exposure Vaccination Record" />

      <div className="abtc-print-section">
        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            border: '1px solid #cbd5e1',
            fontSize: '8.5pt',
            tableLayout: 'fixed',
          }}
        >
          <thead>
            <tr style={{ backgroundColor: '#f8fafc' }}>
              <th style={{ ...cellStyle, width: '20%', textAlign: 'left', fontSize: '7.5pt', fontWeight: 600, color: '#475569', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                Period
              </th>
              <th style={{ ...cellStyle, width: '20%', textAlign: 'center', fontSize: '7.5pt', fontWeight: 600, color: '#475569', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                Adm. Route
              </th>
              <th style={{ ...cellStyle, width: '20%', textAlign: 'center', fontSize: '7.5pt', fontWeight: 600, color: '#475569', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                Date
              </th>
              <th style={{ ...cellStyle, width: '20%', textAlign: 'center', fontSize: '7.5pt', fontWeight: 600, color: '#475569', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                Given By
              </th>
              <th style={{ ...cellStyle, width: '20%', textAlign: 'center', fontSize: '7.5pt', fontWeight: 600, color: '#475569', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                Signature
              </th>
            </tr>
          </thead>
          <tbody>
            {showPrimaryRows && (
              <>
                {renderTableRow('Day 0', d0Rec)}
                {renderTableRow('Day 3', d3Rec, isBoosterPlan || isTransferred ? undefined : apt3?.appointment_date)}
                {renderTableRow('Day 7', d7Rec, isTransferred ? undefined : apt7?.appointment_date)}
              </>
            )}

            {showBooster1 && renderTableRow('Booster 1', b1Rec)}
            {showBooster2 && renderTableRow('Booster 2', b2Rec, isBoosterPlan && !isTransferred ? apt3?.appointment_date : undefined)}

            {!isBlank &&
              extraVaccineDosesGiven.map((rec, idx) =>
                renderTableRow(
                  rec.period || (rec.dose_number !== undefined ? `Day ${rec.dose_number}` : `Dose ${idx + 1}`),
                  rec,
                ),
              )}

            {showRigRow && (
              <tr>
                <td style={{ ...cellStyle, fontWeight: 700, color: '#0f172a' }}>
                  {isBlank ? (
                    `${rigLabel} ____ ml`
                  ) : (
                    <>
                      {rigLabel}{' '}
                      {(rigRec?.dosage_ml || rigCalculatedMl) ? (
                        <span style={{ fontWeight: 400 }}>{rigRec?.dosage_ml || rigCalculatedMl} ml</span>
                      ) : null}
                    </>
                  )}
                </td>
                <td style={{ ...cellStyle, textAlign: 'center', color: '#0f172a' }}>
                  {!isBlank && rigGiven
                    ? rigRec?.route === 'wound_infiltration'
                      ? 'Wound Infiltration'
                      : rigRec?.route || 'Wound Infiltration'
                    : ''}
                </td>
                <td style={{ ...cellStyle, textAlign: 'center', color: '#0f172a', whiteSpace: 'nowrap' }}>
                  {!isBlank && rigGiven && rigRec?.treatment_date ? formatDate(rigRec.treatment_date) : ''}
                </td>
                <td style={{ ...cellStyle, textAlign: 'center', color: '#0f172a' }}>
                  {!isBlank && rigGiven ? getStaffName(rigRec) : ''}
                </td>
                <td style={{ ...cellStyle, textAlign: 'center' }}>
                  {!isBlank && rigGiven ? renderSignature(rigRec) : ''}
                </td>
              </tr>
            )}

            {showTtRow && (
              <tr>
                <td style={{ ...cellStyle, fontWeight: 700, color: '#0f172a' }}>
                  {isBlank || !ttRec?.dosage_ml ? (
                    'TT'
                  ) : (
                    <>
                      TT <span style={{ fontWeight: 400 }}>{ttRec.dosage_ml} ml</span>
                    </>
                  )}
                </td>
                <td style={{ ...cellStyle, textAlign: 'center', color: '#0f172a' }}>
                  {!isBlank && ttGiven ? ttRec?.route || 'IM' : ''}
                </td>
                <td style={{ ...cellStyle, textAlign: 'center', color: '#0f172a', whiteSpace: 'nowrap' }}>
                  {!isBlank && ttGiven && ttRec?.treatment_date ? formatDate(ttRec.treatment_date) : ''}
                </td>
                <td style={{ ...cellStyle, textAlign: 'center', color: '#0f172a' }}>
                  {!isBlank && ttGiven ? getStaffName(ttRec) : ''}
                </td>
                <td style={{ ...cellStyle, textAlign: 'center' }}>
                  {!isBlank && ttGiven ? renderSignature(ttRec) : ''}
                </td>
              </tr>
            )}

            {showAtsRow && (
              <tr>
                <td style={{ ...cellStyle, fontWeight: 700, color: '#0f172a' }}>{atsLabel}</td>
                <td style={{ ...cellStyle, textAlign: 'center', color: '#0f172a' }}>
                  {!isBlank && atsGiven ? atsRec?.route || 'IM' : ''}
                </td>
                <td style={{ ...cellStyle, textAlign: 'center', color: '#0f172a', whiteSpace: 'nowrap' }}>
                  {!isBlank && atsGiven && atsRec?.treatment_date ? formatDate(atsRec.treatment_date) : ''}
                </td>
                <td style={{ ...cellStyle, textAlign: 'center', color: '#0f172a' }}>
                  {!isBlank && atsGiven ? getStaffName(atsRec) : ''}
                </td>
                <td style={{ ...cellStyle, textAlign: 'center' }}>
                  {!isBlank && atsGiven ? renderSignature(atsRec) : ''}
                </td>
              </tr>
            )}

            {!isBlank &&
              extraProphylaxisGiven.map((rec, idx) => {
                const label = rec.medication_given || rec.vaccine_brand || rec.period || `Prophylaxis ${idx + 1}`;
                const doseAmount = rec.dosage_ml ? ` ${rec.dosage_ml} ml` : rec.dose_iu ? ` ${rec.dose_iu} IU` : '';
                return (
                  <tr key={`extra-proph-${rec.treatment_id || idx}`}>
                    <td style={{ ...cellStyle, fontWeight: 700, color: '#0f172a' }}>
                      {label}
                      {doseAmount ? <span style={{ fontWeight: 400 }}>{doseAmount}</span> : null}
                    </td>
                    <td style={{ ...cellStyle, textAlign: 'center', color: '#0f172a' }}>
                      {rec.route === 'wound_infiltration' ? 'Wound Infiltration' : rec.route || 'IM'}
                    </td>
                    <td style={{ ...cellStyle, textAlign: 'center', color: '#0f172a', whiteSpace: 'nowrap' }}>
                      {rec.treatment_date ? formatDate(rec.treatment_date) : ''}
                    </td>
                    <td style={{ ...cellStyle, textAlign: 'center', color: '#0f172a' }}>
                      {getStaffName(rec)}
                    </td>
                    <td style={{ ...cellStyle, textAlign: 'center' }}>
                      {renderSignature(rec)}
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>

      {!isBlank && isTransferred && (
        <div
          className="abtc-print-section"
          style={{
            marginTop: '12px',
            padding: '8px 12px',
            border: '1px solid #94a3b8',
            borderLeft: '3px solid #0f172a',
            backgroundColor: '#f8fafc',
            fontSize: '8.5pt',
            color: '#0f172a',
          }}
        >
          <div style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', fontSize: '7.8pt', marginBottom: '3px' }}>
            Episode Status: Transferred / Referred Out
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 18px' }}>
            {hasVal(transferredToFacility) && (
              <span>
                <span style={{ color: '#64748b' }}>Transferred to:</span> <strong>{transferredToFacility}</strong>
              </span>
            )}
            {hasVal(transferredDate) && (
              <span>
                <span style={{ color: '#64748b' }}>Date:</span> <strong>{transferredDate}</strong>
              </span>
            )}
            {hasVal(transferReason) && (
              <span>
                <span style={{ color: '#64748b' }}>Reason:</span> <strong>{transferReason}</strong>
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
