import type { ProphylaxisOrders } from '../../../shared/types/prophylaxis';
export const CONSULTATION_TYPES_VERSION = '1.0.0';

export interface ConsultationTypesMap {
  general: boolean;
  prenatal: boolean;
  dental_care: boolean;
  child_care: boolean;
  child_nutrition: boolean;
  injury: boolean;
  adult_immunization: boolean;
  family_planning: boolean;
  postpartum: boolean;
  tuberculosis: boolean;
  child_immunization: boolean;
  sick_children: boolean;
  firecracker_injury: boolean;
}

export interface TreatmentFormData {
  // Patient Info (read-only, from queue/patient)
  last_name: string;
  first_name: string;
  middle_name: string;
  suffix: string;
  age: string;
  address: string;

  // CHU/RHU Personnel Only
  mode_of_transaction: 'walk-in' | 'visited' | 'referral' | '';
  referred_from: string;
  referred_to: string;
  pertinent_history: string;
  reason_for_referral: string;
  actions_taken: string;

  // Consultation Details
  date_of_consultation: string;
  consultation_time: string;
  blood_pressure: string;
  temperature: string;
  height: string;
  weight: string;

  // Nature of Visit
  nature_of_visit: 'new_consultation' | 'new_admission' | 'follow_up' | '';

  // Type of Consultation
  consultation_types: ConsultationTypesMap;

  // Clinical Notes
  exposure_category: 'I' | 'II' | 'III' | '';
  chief_complaints: string;
  diagnosis: string; // saved as free text (checklist selections auto-fill this)
  medication_treatment: string; // saved as free text (inventory checklist auto-fills this)
  prescribed_vaccine_type: string; // doctor's structured PEP vaccine prescription (drives nurse Form 3)
  prophylaxis_orders: ProphylaxisOrders;

  name_of_provider: string;
  laboratory_findings: string;
  performed_lab_test: string;

  // Provider Details
  name_of_attending_provider: string;
  referred_by: string;

  // Returning Patient Reassessment Decision
  reassessment_decision?: 'continue' | 'modify' | 'discontinue' | 'no_injection_required' | '';
  reassessment_notes?: string;

  // Place of Exposure
  place_of_exposure?: string;

  // Animal Assessment (Form 2 Doctor owned; read-only in Form 3)
  animal_type: 'dog' | 'cat' | 'other' | '';
  animal_type_other: string;
  animal_status: 'owned' | 'stray' | 'unknown' | '';
  animal_available: 'yes' | 'no' | 'unknown' | '';
  animal_condition: 'healthy' | 'sick' | 'died' | 'unknown' | '';
  icd_code: string;

  // Transfer Out / Referral Slip (Form 2 Doctor Referral)
  is_referral?: boolean;
  transferred_to_facility?: string;
  transfer_reason?: string;
  transfer_date?: string;
}

export interface PatientReportedIntake {
  schema_version?: string | null;
  date_of_exposure?: string | null;
  time_of_exposure?: string | null;
  place_of_exposure?: string | null;
  reported_mode_of_exposure?: string | null;
  body_part_group?: string | null;
  body_part_detail?: string | null;
  animal_species?: string | null;
  animal_species_other?: string | null;
  animal_ownership?: string | null;
  incident_narrative?: string | null;
  referral_source?: string | null;
  bite_date?: string | null;
  incident_time?: string | null;
  bite_place?: string | null;
  exposure_type?: string | null;
  wound_location?: string | null;
  body_part_exposed?: string | null;
  laterality?: string | null;
  animal_type?: string | null;
  animal_status?: string | null;
  animal_available?: boolean | null;
  animal_condition_reported?: string | null;
  site_washed?: boolean | null;
  wash_method?: string | null;
  prior_rabies_vaccination?: string | null;
  past_bite_history?: string | null;
  past_bite_dates?: string | null;
  prior_pep_status?: string | null;
  prior_pep_date?: string | null;
  prior_pep_facility?: string | null;
  care_received?: string | null;
  wash_duration_minutes?: number | null;
  patient_description?: string | null;
  referral_facility?: string | null;
  referral_blood_pressure?: string | null;
  referral_temperature?: string | null;
  referral_height?: string | null;
  referral_weight?: string | null;
  referral_provider_name?: string | null;
  referral_document_photo?: string | null;
}

export interface VaccineStockItem {
  total_stock: number;
  doses_per_vial: number;
  patient_capacity: number;
  open_vials_count: number;
  open_doses_used: number;
  open_doses_remaining: number;
  open_fraction_used?: string;
  open_fraction_remaining?: string;
}

export type VaccineStockMap = Record<string, VaccineStockItem>;

export interface GeneralTreatmentFormProps {
  open: boolean;
  entry: any; // Queue entry with patient data
  onClose: () => void;
  onSave: (savedData?: any) => void;
  readOnly?: boolean;
  inline?: boolean;
  hideConsultationType?: boolean;
  historicalTreatmentId?: number | null;
}

export interface TreatmentRecordPayload {
  exposure_category: 'I' | 'II' | 'III' | '';
  patient_id: number | string;
  queue_id?: number | string | null;
  bite_id?: number | string | null;
  treatment_plan?: string | null;
  consultation_date: string;
  consultation_time: string;
  mode_of_transaction: string;
  referred_from?: string | null;
  referred_to?: string | null;
  pertinent_history?: string | null;
  reason_for_referral?: string | null;
  actions_taken?: string | null;
  blood_pressure?: string | null;
  temperature?: string | null;
  height?: string | null;
  weight?: string | null;
  nature_of_visit?: string | null;
  consultation_types: string[];
  chief_complaints: string;
  diagnosis: string;
  medication_treatment: string;
  prescribed_vaccine_type?: string | null;
  prophylaxis_orders?: ProphylaxisOrders;
  laboratory_findings: string;
  performed_lab_test: string;
  provider_name?: string | null;
  attending_provider: string;
  referred_by: string;
  reassessment_decision?: 'continue' | 'modify' | 'discontinue' | 'no_injection_required' | null;
  reassessment_notes?: string | null;
  outcome?: string | null;
  // Referral transfer fields
  is_referral?: boolean;
  complete_referral?: boolean;
  transferred_to_facility?: string | null;
  transfer_reason?: string | null;
  transfer_date?: string | null;
  // Place of Exposure
  place_of_exposure?: string | null;
  bite_place?: string | null;
  new_bite_place?: string | null;
  // Animal Assessment (Form 2 owned)
  animal_type?: string | null;
  animal_type_other?: string | null;
  animal_type_others?: string | null;
  animal_status?: string | null;
  animal_available?: string | null;
  animal_condition?: string | null;
  icd_code?: string | null;
}
