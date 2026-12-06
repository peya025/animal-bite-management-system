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

export default function PrintableForm({ record, mode = 'filled' }: PrintableFormProps) {
  const isBlank = mode === 'blank';

  const {
    clinicTitle, clinicSubtitle, dohAccredNo, philhealthAccredNo, philhealthPin,
    dateVal, registryNoVal, hospitalNoVal, referredByVal, formattedPhStatus,
    patientName, age, dob, address, formattedSex, formattedCat, exposureDate, placeOfExposure,
    chosenModes, chosenParts, animalLabel, hasPastBite, pastBiteDates, pepCompleted,
    d0Rec, d3Rec, d7Rec, d28Rec, b1Rec, b2Rec, rigRec, ttRec, atsRec,
    rigGiven, ttGiven, atsGiven, rigLabel, atsLabel,
    extraProphylaxisGiven, extraVaccineDosesGiven,
    treatmentStartDate, apt3, apt7, apt28, rigCalculatedMl,
    isBoosterPlan, icd10Code,
  } = deriveTreatmentCard(record);

  const renderSignature = (rec?: PrintableTreatmentRecord) => {
    if (!rec) return null;
    if (rec.treatment_id) {
      return (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', maxHeight: '18px', overflow: 'hidden' }}>
          <SignatureImage
            endpoint={`/vaccination-records/${rec.treatment_id}/signature`}
            style={{ maxHeight: '18px', maxWidth: '75px', objectFit: 'contain' }}
            silentFallback={true}
          />
        </div>
      );
    }
    if (rec.signature) {
      return <span style={{ fontSize: '7.5pt', color: '#111' }}>Signed</span>;
    }
    return null;
  };

  const renderTableRow = (period: string, rec?: PrintableTreatmentRecord, scheduledDate?: string) => {
    const isGiven = isRecordGiven(rec);
    const route = (rec?.route || '').toUpperCase();
    const isId = !isBlank && isGiven && route === 'ID';
    const isIm = !isBlank && isGiven && route === 'IM';

    return (
      <tr key={period} style={{ minHeight: '21px' }}>
        <td style={{ border: '1px solid #000', padding: '2px 6px', fontWeight: 600 }}>{period}</td>
        <td style={{ border: '1px solid #000', padding: '2px 4px', textAlign: 'center' }}>
          <span style={{ whiteSpace: 'nowrap' }}>{isId ? '(X)' : '( )'} ID</span>{' '}
          <span style={{ whiteSpace: 'nowrap', marginLeft: '6px' }}>{isIm ? '(X)' : '( )'} IM</span>
        </td>
        <td style={{ border: '1px solid #000', padding: '2px 4px', textAlign: 'center' }}>
          {!isBlank ? (
            isGiven && rec?.treatment_date ? (
              formatDate(rec.treatment_date)
            ) : scheduledDate ? (
              <span style={{ fontStyle: 'italic', color: '#222' }}>{formatDate(scheduledDate)}</span>
            ) : ''
          ) : ''}
        </td>
        <td style={{ border: '1px solid #000', padding: '2px 4px', textAlign: 'center', overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
          {!isBlank && isGiven ? getStaffName(rec) : ''}
        </td>
        <td style={{ border: '1px solid #000', padding: '2px 4px', textAlign: 'center' }}>
          {!isBlank && isGiven ? renderSignature(rec) : ''}
        </td>
      </tr>
    );
  };

  const fieldRowStyle: React.CSSProperties = {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: '2px 14px',
    marginBottom: '3px',
  };

  const fieldGroupStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'baseline',
    gap: '5px',
    minWidth: 0,
  };

  const fieldLabelStyle: React.CSSProperties = {
    fontWeight: 600,
    flexShrink: 0,
  };

  const underlineStyle: React.CSSProperties = {
    borderBottom: '1px solid #000',
    display: 'inline-block',
    flex: '1 1 0%',
    minWidth: '40px',
    padding: '0 4px',
    fontWeight: 400,
    verticalAlign: 'bottom',
    overflowWrap: 'anywhere',
    wordBreak: 'break-word',
    lineHeight: 1.25,
  };

  const inlineUnderlineStyle: React.CSSProperties = {
    borderBottom: '1px solid #000',
    display: 'inline-block',
    padding: '0 5px',
    fontWeight: 400,
    verticalAlign: 'bottom',
    overflowWrap: 'anywhere',
    wordBreak: 'break-word',
    maxWidth: '100%',
  };

  return (
    <div
      id="tagoloan-printable-form"
      className="printable-form-container"
      style={{
        width: '100%',
        margin: '0 auto',
        padding: '0',
        backgroundColor: '#ffffff',
        color: '#000000',
        fontFamily: "'Arial', 'Helvetica', sans-serif",
        fontSize: '8.5pt',
        lineHeight: 1.3,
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
        #tagoloan-printable-form {
          color: #000000 !important;
          font-family: Arial, Helvetica, sans-serif !important;
          font-size: 8.5pt !important;
          line-height: 1.3 !important;
        }
        /* Labels: semi-bold; filled-in information: regular weight */
        #tagoloan-printable-form strong,
        #tagoloan-printable-form th {
          font-weight: 600 !important;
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
      <div className="abtc-print-header abtc-print-section" style={{ textAlign: 'center', marginBottom: '12px' }}>
        <h1
          style={{
            fontSize: '13pt',
            fontWeight: 800,
            textTransform: 'uppercase',
            letterSpacing: '0.5px',
            margin: '0 0 2px 0',
            color: '#000000',
            fontFamily: "'Arial', 'Helvetica', sans-serif",
          }}
        >
          {clinicTitle}
        </h1>
        <div style={{ fontSize: '8pt', color: '#333333', fontWeight: 500 }}>
          {clinicSubtitle}
        </div>
      </div>

      {/* Patient & Facility Information */}
      <div className="abtc-print-section">
        {/* Row 1: Date & Registry No */}
        <div className="abtc-print-row" style={fieldRowStyle}>
          <div style={{ ...fieldGroupStyle, flex: '1 1 46%' }}>
            <strong style={fieldLabelStyle}>Date:</strong>
            <span style={underlineStyle}>
              {!isBlank && dateVal && dateVal !== '—' ? dateVal : '\u00A0'}
            </span>
          </div>
          <div style={{ ...fieldGroupStyle, flex: '1 1 46%', justifyContent: 'flex-end' }}>
            <strong style={fieldLabelStyle}>Registry No:</strong>
            <span style={{ ...underlineStyle, textAlign: 'center' }}>
              {!isBlank && registryNoVal ? registryNoVal : '\u00A0'}
            </span>
          </div>
        </div>

        {/* Row 2: DOH Accreditation No & Hospital No */}
        <div className="abtc-print-row" style={fieldRowStyle}>
          <div style={{ ...fieldGroupStyle, flex: '1 1 46%' }}>
            <strong style={fieldLabelStyle}>DOH Accreditation No:</strong>
            <span style={underlineStyle}>
              {dohAccredNo}
            </span>
          </div>
          <div style={{ ...fieldGroupStyle, flex: '1 1 46%', justifyContent: 'flex-end' }}>
            <strong style={fieldLabelStyle}>Hospital No:</strong>
            <span style={{ ...underlineStyle, textAlign: 'center' }}>
              {!isBlank && hospitalNoVal ? hospitalNoVal : '\u00A0'}
            </span>
          </div>
        </div>

        {/* Row 3: PhilHealth Accreditation No & Referred by */}
        <div className="abtc-print-row" style={fieldRowStyle}>
          <div style={{ ...fieldGroupStyle, flex: '1 1 48%' }}>
            <strong style={fieldLabelStyle}>Philhealth Accreditation Number:</strong>
            <span style={underlineStyle}>
              {philhealthAccredNo}
            </span>
          </div>
          <div style={{ ...fieldGroupStyle, flex: '1 1 46%', justifyContent: 'flex-end' }}>
            <strong style={fieldLabelStyle}>Referred by:</strong>
            <span style={{ ...underlineStyle, textAlign: 'center' }}>
              {!isBlank && referredByVal && referredByVal !== '—' ? referredByVal : '\u00A0'}
            </span>
          </div>
        </div>

        {/* Row 4: PhilHealth PIN & Member/Dependent */}
        <div className="abtc-print-row" style={fieldRowStyle}>
          <div style={{ ...fieldGroupStyle, flex: '1 1 58%' }}>
            <strong style={fieldLabelStyle}>Philhealth Identification Number (PIN):</strong>
            <span style={underlineStyle}>
              {!isBlank && philhealthPin && philhealthPin !== '—' ? philhealthPin : '\u00A0'}
            </span>
          </div>
          <div style={{ display: 'flex', gap: '14px', alignItems: 'baseline', flexShrink: 0, marginLeft: 'auto' }}>
            <span style={{ whiteSpace: 'nowrap' }}>{!isBlank && formattedPhStatus.toLowerCase() === 'member' ? '(X)' : '( )'} Member</span>
            <span style={{ whiteSpace: 'nowrap' }}>{!isBlank && formattedPhStatus.toLowerCase() === 'dependent' ? '(X)' : '( )'} Dependent</span>
          </div>
        </div>

        {/* Row 5: Patient Name & Age / Date of birth */}
        <div className="abtc-print-row" style={fieldRowStyle}>
          <div style={{ ...fieldGroupStyle, flex: '1 1 52%' }}>
            <strong style={fieldLabelStyle}>Patient Name:</strong>
            <span style={underlineStyle}>
              {!isBlank && patientName && patientName !== '—' ? patientName : '\u00A0'}
            </span>
          </div>
          <div style={{ display: 'flex', gap: '12px', alignItems: 'baseline', flex: '0 1 auto', flexWrap: 'wrap' }}>
            <div style={fieldGroupStyle}>
              <strong style={fieldLabelStyle}>Age:</strong>
              <span style={{ ...inlineUnderlineStyle, minWidth: '35px', textAlign: 'center' }}>
                {!isBlank && age && age !== '—' ? age : '\u00A0'}
              </span>
            </div>
            <div style={fieldGroupStyle}>
              <strong style={fieldLabelStyle}>Date of Birth:</strong>
              <span style={{ ...inlineUnderlineStyle, minWidth: '95px', textAlign: 'center' }}>
                {!isBlank && dob && dob !== '—' ? dob : '\u00A0'}
              </span>
            </div>
          </div>
        </div>

        {/* Row 6: Address & Sex */}
        <div className="abtc-print-row" style={fieldRowStyle}>
          <div style={{ ...fieldGroupStyle, flex: '1 1 65%' }}>
            <strong style={fieldLabelStyle}>Address:</strong>
            <span style={underlineStyle}>
              {!isBlank && address && address !== '—' ? address : '\u00A0'}
            </span>
          </div>
          <div style={{ display: 'flex', gap: '10px', alignItems: 'baseline', flexShrink: 0, marginLeft: 'auto' }}>
            <strong>Sex:</strong>
            <span style={{ whiteSpace: 'nowrap' }}>{!isBlank && formattedSex === 'Male' ? '(X)' : '( )'} Male</span>
            <span style={{ whiteSpace: 'nowrap' }}>{!isBlank && formattedSex === 'Female' ? '(X)' : '( )'} Female</span>
          </div>
        </div>

        {/* Row 7: Exposure category & Date of exposure & Treatment started */}
        <div className="abtc-print-row" style={fieldRowStyle}>
          <div style={{ display: 'flex', gap: '10px', alignItems: 'baseline', flexWrap: 'wrap', flex: '1 1 58%', minWidth: 0 }}>
            <span style={{ whiteSpace: 'nowrap' }}>
              <strong>Exposure:</strong>&nbsp;
              {!isBlank && formattedCat === 'Category I' ? '(X)' : '( )'} I&nbsp;&nbsp;
              {!isBlank && formattedCat === 'Category II' ? '(X)' : '( )'} II&nbsp;&nbsp;
              {!isBlank && formattedCat === 'Category III' ? '(X)' : '( )'} III
            </span>
            <div style={{ ...fieldGroupStyle, flex: '1 1 160px' }}>
              <strong style={fieldLabelStyle}>Date of Exposure:</strong>
              <span style={{ ...underlineStyle, textAlign: 'center' }}>
                {!isBlank && exposureDate && exposureDate !== '—' ? exposureDate : '\u00A0'}
              </span>
            </div>
          </div>
          <div style={{ ...fieldGroupStyle, flex: '0 1 auto', marginLeft: 'auto' }}>
            <strong style={fieldLabelStyle}>Date Treatment Started:</strong>
            <span style={{ ...inlineUnderlineStyle, minWidth: '90px', textAlign: 'center' }}>
              {!isBlank && treatmentStartDate && treatmentStartDate !== '—' ? treatmentStartDate : '\u00A0'}
            </span>
          </div>
        </div>

        {/* Row 8: Place of exposure */}
        <div className="abtc-print-row" style={{ ...fieldRowStyle, marginBottom: '6px' }}>
          <div style={{ ...fieldGroupStyle, flex: '1 1 100%' }}>
            <strong style={fieldLabelStyle}>Place of Exposure:</strong>
            <span style={underlineStyle}>
              {!isBlank && placeOfExposure && placeOfExposure !== '—' ? placeOfExposure : '\u00A0'}
            </span>
          </div>
        </div>
      </div>

      {/* Exposure Details: 2-Column Checklist matching Photo 1 */}
      {(() => {
        const modeLower = chosenModes.join(' ').toLowerCase();
        const partLower = chosenParts.join(' ').toLowerCase();
        const isDogAnimal = !isBlank && animalLabel.toLowerCase() === 'dog';
        const isOtherAnimal = !isBlank && animalLabel.toLowerCase().startsWith('others:');
        const otherAnimalText = isOtherAnimal ? animalLabel.replace(/^others:\s*/i, '').trim() : '';
        return (
          <div
            className="abtc-print-section"
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1.15fr) minmax(0, 1fr)',
              gap: '14px',
              marginBottom: '8px',
              lineHeight: 1.4,
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, marginBottom: '2px' }}>1. Mode of Animal Exposure</div>
              <div>{!isBlank && modeLower.includes('intact') ? '(X)' : '( )'} Nibbling/Licking of uncovered skin</div>
              <div>{!isBlank && modeLower.includes('broken') ? '(X)' : '( )'} Nibbling/Licking of wounded/broken skin</div>
              <div>{!isBlank && modeLower.includes('scratch') ? '(X)' : '( )'} Scratch / Abrasion</div>
              <div>{!isBlank && modeLower.includes('transdermal') ? '(X)' : '( )'} Transdermal Bite</div>
              <div>{!isBlank && (modeLower.includes('handling') || modeLower.includes('ingestion')) ? '(X)' : '( )'} Handling / Ingestion of raw infected meat</div>
              <div style={{ marginTop: '4px' }}>
                <strong>4. Past History of animal bite:</strong> &nbsp;
                {!isBlank && hasPastBite === true ? '(X)' : '( )'} Yes &nbsp;&nbsp;
                {!isBlank && hasPastBite === false ? '(X)' : '( )'} No
              </div>
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, marginBottom: '2px' }}>2. Body Part Affected Exposed</div>
              <div>{!isBlank && partLower.includes('head') ? '(X)' : '( )'} Head and/or neck</div>
              <div>{!isBlank && partLower.includes('other') ? '(X)' : '( )'} other parts of the body</div>
              <div>{!isBlank && partLower.includes('n / a') ? '(X)' : '( )'} N / A if Ingestion mode</div>
              <div style={{ marginTop: '6px', display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '4px 6px' }}>
                <span>
                  <strong>3. Type of Animal</strong> &nbsp;
                  {isDogAnimal ? '(X)' : '( )'} Dog &nbsp;&nbsp;
                  {isOtherAnimal ? '(X)' : '( )'} Others:
                </span>
                <span style={{ ...inlineUnderlineStyle, minWidth: '65px', flex: '1 1 65px' }}>{otherAnimalText || '\u00A0'}</span>
              </div>
              <div style={{ marginTop: '3px', display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '4px 6px' }}>
                <span>If yes, specify dates:</span>
                <span style={{ ...inlineUnderlineStyle, minWidth: '90px', flex: '1 1 90px' }}>
                  {!isBlank && hasPastBite && pastBiteDates ? pastBiteDates : '\u00A0'}
                </span>
              </div>
              <div style={{ marginTop: '3px' }}>
                Was PEP Immunization completed: &nbsp;
                {!isBlank && hasPastBite && pepCompleted === true ? '(X)' : '( )'} Yes &nbsp;
                {!isBlank && hasPastBite && pepCompleted === false ? '(X)' : '( )'} No
              </div>
            </div>
          </div>
        );
      })()}

      {/* Vaccination Record Table + ICD 10 Code */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 460px', minWidth: 0 }}>
          <table
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              border: '1.5px solid #000',
              fontSize: '8.5pt',
              tableLayout: 'fixed',
            }}
          >
            <thead>
              <tr>
                <th
                  colSpan={5}
                  style={{
                    border: '1px solid #000',
                    padding: '2px 6px',
                    textAlign: 'center',
                    fontWeight: 600,
                    fontSize: '8.5pt',
                    backgroundColor: '#ffffff',
                  }}
                >
                  Period Exposure Vaccination Record
                </th>
              </tr>
              <tr style={{ backgroundColor: '#ffffff' }}>
                <th style={{ border: '1px solid #000', padding: '2px 6px', width: '22%', textAlign: 'left' }}>Period</th>
                <th style={{ border: '1px solid #000', padding: '2px 4px', width: '24%', textAlign: 'center' }}>Adm Route</th>
                <th style={{ border: '1px solid #000', padding: '2px 4px', width: '18%', textAlign: 'center' }}>Date</th>
                <th style={{ border: '1px solid #000', padding: '2px 4px', width: '18%', textAlign: 'center' }}>Given by</th>
                <th style={{ border: '1px solid #000', padding: '2px 4px', width: '18%', textAlign: 'center' }}>Signature</th>
              </tr>
            </thead>
            <tbody>
              {/* Day 0 */}
              {renderTableRow('Day 0', d0Rec)}

              {/* Day 3 */}
              {renderTableRow('Day 3', d3Rec, isBoosterPlan ? undefined : apt3?.appointment_date)}

              {/* Day 7 */}
              {renderTableRow('Day 7', d7Rec, apt7?.appointment_date)}

              {/* Day 28 */}
              {renderTableRow('Day 28', d28Rec, apt28?.appointment_date)}

              {/* Booster 1 */}
              {renderTableRow('Booster 1', b1Rec)}

              {/* Booster 2 */}
              {renderTableRow('Booster 2', b2Rec, isBoosterPlan ? apt3?.appointment_date : undefined)}

              {/* Any additional vaccine doses */}
              {!isBlank && extraVaccineDosesGiven.map((rec, idx) =>
                renderTableRow(rec.period || (rec.dose_number !== undefined ? `Day ${rec.dose_number}` : `Dose ${idx + 1}`), rec)
              )}

              {/* ERIG / HRIG */}
              <tr style={{ minHeight: '21px' }}>
                <td style={{ border: '1px solid #000', padding: '2px 6px', fontWeight: 600 }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px', width: '100%', minWidth: 0 }}>
                    <span style={{ flexShrink: 0 }}>{rigLabel}</span>
                    <span
                      style={{
                        borderBottom: '1px solid #000',
                        flex: '1 1 0%',
                        minWidth: '16px',
                        textAlign: 'center',
                        fontWeight: 400,
                        lineHeight: 1.2,
                      }}
                    >
                      {isBlank || (!rigGiven && !rigRec?.dosage_ml) ? '\u00A0' : (rigRec?.dosage_ml || rigCalculatedMl)}
                    </span>
                    <span style={{ flexShrink: 0 }}>ml</span>
                  </div>
                </td>
                <td style={{ border: '1px solid #000', padding: '2px 4px', textAlign: 'center' }}>
                  {!isBlank && rigGiven ? (rigRec?.route === 'wound_infiltration' ? 'Wound Infiltration' : (rigRec?.route || 'Wound Infiltration')) : ''}
                </td>
                <td style={{ border: '1px solid #000', padding: '2px 4px', textAlign: 'center' }}>
                  {!isBlank && rigGiven && rigRec?.treatment_date ? formatDate(rigRec.treatment_date) : ''}
                </td>
                <td style={{ border: '1px solid #000', padding: '2px 4px', textAlign: 'center' }}>
                  {!isBlank && rigGiven ? getStaffName(rigRec) : ''}
                </td>
                <td style={{ border: '1px solid #000', padding: '2px 4px', textAlign: 'center' }}>
                  {!isBlank && rigGiven ? renderSignature(rigRec) : ''}
                </td>
              </tr>

              {/* TT */}
              <tr style={{ minHeight: '21px' }}>
                <td style={{ border: '1px solid #000', padding: '2px 6px', fontWeight: 600 }}>
                  {isBlank || !ttRec?.dosage_ml ? 'TT' : (<>TT <span style={{ fontWeight: 400 }}>{ttRec.dosage_ml} ml</span></>)}
                </td>
                <td style={{ border: '1px solid #000', padding: '2px 4px', textAlign: 'center' }}>
                  {!isBlank && ttGiven ? (ttRec?.route || 'IM') : ''}
                </td>
                <td style={{ border: '1px solid #000', padding: '2px 4px', textAlign: 'center' }}>
                  {!isBlank && ttGiven && ttRec?.treatment_date ? formatDate(ttRec.treatment_date) : ''}
                </td>
                <td style={{ border: '1px solid #000', padding: '2px 4px', textAlign: 'center' }}>
                  {!isBlank && ttGiven ? getStaffName(ttRec) : ''}
                </td>
                <td style={{ border: '1px solid #000', padding: '2px 4px', textAlign: 'center' }}>
                  {!isBlank && ttGiven ? renderSignature(ttRec) : ''}
                </td>
              </tr>

              {/* ATS / TIG */}
              <tr style={{ minHeight: '21px' }}>
                <td style={{ border: '1px solid #000', padding: '2px 6px', fontWeight: 600 }}>{atsLabel}</td>
                <td style={{ border: '1px solid #000', padding: '2px 4px', textAlign: 'center' }}>
                  {!isBlank && atsGiven ? (atsRec?.route || 'IM') : ''}
                </td>
                <td style={{ border: '1px solid #000', padding: '2px 4px', textAlign: 'center' }}>
                  {!isBlank && atsGiven && atsRec?.treatment_date ? formatDate(atsRec.treatment_date) : ''}
                </td>
                <td style={{ border: '1px solid #000', padding: '2px 4px', textAlign: 'center' }}>
                  {!isBlank && atsGiven ? getStaffName(atsRec) : ''}
                </td>
                <td style={{ border: '1px solid #000', padding: '2px 4px', textAlign: 'center' }}>
                  {!isBlank && atsGiven ? renderSignature(atsRec) : ''}
                </td>
              </tr>

              {/* Any additional prophylaxis doses */}
              {!isBlank && extraProphylaxisGiven.map((rec, idx) => {
                const label = rec.medication_given || rec.vaccine_brand || rec.period || `Prophylaxis ${idx + 1}`;
                const doseAmount = rec.dosage_ml ? ` ${rec.dosage_ml} ml` : rec.dose_iu ? ` ${rec.dose_iu} IU` : '';
                return (
                  <tr key={`extra-proph-${rec.treatment_id || idx}`} style={{ minHeight: '21px' }}>
                    <td style={{ border: '1px solid #000', padding: '2px 6px', fontWeight: 600 }}>
                      {label}{doseAmount ? <span style={{ fontWeight: 400 }}>{doseAmount}</span> : null}
                    </td>
                    <td style={{ border: '1px solid #000', padding: '2px 4px', textAlign: 'center' }}>
                      {rec.route === 'wound_infiltration' ? 'Wound Infiltration' : (rec.route || 'IM')}
                    </td>
                    <td style={{ border: '1px solid #000', padding: '2px 4px', textAlign: 'center' }}>
                      {rec.treatment_date ? formatDate(rec.treatment_date) : ''}
                    </td>
                    <td style={{ border: '1px solid #000', padding: '2px 4px', textAlign: 'center' }}>
                      {getStaffName(rec)}
                    </td>
                    <td style={{ border: '1px solid #000', padding: '2px 4px', textAlign: 'center' }}>
                      {renderSignature(rec)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* ICD 10 Code on the right */}
        <div className="abtc-print-section" style={{ flex: '0 0 110px', textAlign: 'center', padding: '4px', marginLeft: 'auto' }}>
          <div style={{ fontWeight: 600, fontSize: '9pt', marginBottom: '6px' }}>ICD 10 Code</div>
          <div
            style={{
              borderBottom: '1.5px solid #000',
              paddingBottom: '2px',
              fontWeight: 400,
              fontSize: '9.5pt',
              minHeight: '18px',
              overflowWrap: 'anywhere',
            }}
          >
            {!isBlank ? icd10Code : '\u00A0'}
          </div>
        </div>
      </div>
    </div>
  );
}
