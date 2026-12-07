// User and Authentication Types
export interface User {
  id: number;
  name: string;
  email: string;
  role: 'developer' | 'admin' | 'registration' | 'triage' | 'treatment';
  clinic_id: number;
  phone?: string;
  signature_path?: string;
  professional_license_no?: string;
  roles?: Array<{ id: number; slug: string; display_name: string; default_route: string }>;
  is_solo_nurse?: boolean;
  is_nursing?: boolean;
  is_active: boolean;
  last_login_at?: string;
  has_seen_walkthrough?: boolean;
  created_at: string;
  updated_at: string;
}

export interface Clinic {
  id: number;
  name: string;
  subtitle?: string;
  address?: string;
  phone?: string;
  email?: string;
  contact_number?: string;
  license_number?: string;
  hospital_no?: string;
  doh_accreditation_no?: string;
  philhealth_accreditation_no?: string;
  opening_hours?: any;
  logo_path?: string | null;
  logo_url?: string | null;
  left_print_logo_path?: string | null;
  left_print_logo_url?: string | null;
  right_print_logo_path?: string | null;
  right_print_logo_url?: string | null;
  municipality?: string;
  province?: string;
  setup_completed?: boolean;
  is_setup_complete?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface LoginCredentials {
  email: string;
  password: string;
  rememberMe?: boolean;
}

export interface LoginResponse {
  token: string;
  user: User;
  clinic: Clinic;
}

export interface AuthContextType {
  user: User | null;
  clinic: Clinic | null;
  token: string | null;
  login: (credentials: LoginCredentials) => Promise<void>;
  logout: () => Promise<void> | void;
  updateClinic?: (clinic: Clinic) => void;
  markWalkthroughSeen?: () => Promise<void>;
  isAuthenticated: boolean;
  isLoading: boolean;
}

// Patient Types
export interface Patient {
  id: number;
  clinic_id: number;
  patient_number: string;
  first_name: string;
  middle_name?: string;
  last_name: string;
  date_of_birth: string;
  gender: 'male' | 'female' | 'other';
  address: string;
  phone?: string;
  emergency_contact_name?: string;
  emergency_contact_phone?: string;
  created_at: string;
  updated_at: string;
}

// Bite Case Types
export interface BiteIncident {
  id: number;
  clinic_id: number;
  patient_id: number;
  case_number: string;
  bite_date: string;
  bite_site: string;
  animal_type: string;
  animal_status?: string;
  site_washed: boolean;
  severity: 'category_1' | 'category_2' | 'category_3';
  animal_observation_status?: 'alive_healthy' | 'alive_sick' | 'dead' | 'unknown';
  treatment_given?: string;
  notes?: string;
  status: 'ongoing' | 'completed' | 'abandoned';
  created_at: string;
  updated_at: string;
  patient?: Patient;
  vaccination_schedules?: VaccinationSchedule[];
}

// Vaccination Types
export interface VaccinationSchedule {
  id: number;
  clinic_id: number;
  bite_incident_id: number;
  patient_id: number;
  dose_number: number;
  scheduled_date: string;
  administered_date?: string;
  vaccine_batch_number?: string;
  administered_by?: number;
  status: 'pending' | 'completed' | 'missed' | 'rescheduled';
  notes?: string;
  created_at: string;
  updated_at: string;
  patient?: Patient;
  bite_incident?: BiteIncident;
  administrator?: User;
}

// Queue Types
export interface PatientQueue {
  id: number;
  clinic_id: number;
  patient_id: number;
  queue_number: number;
  queue_date: string;
  purpose: string;
  priority: 'normal' | 'urgent' | 'emergency';
  status: 'waiting' | 'called' | 'serving' | 'completed';
  called_at?: string;
  completed_at?: string;
  notes?: string;
  created_at: string;
  updated_at: string;
  patient?: Patient;
}

// Staff Invitation Types
export interface StaffInvitation {
  id: number;
  clinic_id: number;
  email: string;
  role: 'admin' | 'registration' | 'triage' | 'treatment';
  token: string;
  status: 'pending' | 'accepted' | 'expired' | 'cancelled';
  invited_by: number;
  expires_at: string;
  accepted_at?: string;
  created_at: string;
  updated_at: string;
}

// Clinic Module Configuration Types
export type FieldRuleValue = 'required' | 'optional' | 'hidden';

export interface FieldRules {
  // PATIENT REGISTRATION FIELDS
  date_of_birth: FieldRuleValue; // Locked identity safeguard (must be 'required')
  blood_type: FieldRuleValue;
  mother_maiden_name: FieldRuleValue;
  civil_status: FieldRuleValue;
  spouse_name: FieldRuleValue;

  // ADDRESS FIELDS
  address_municipality: FieldRuleValue;
  address_barangay: FieldRuleValue;
  address_purok: FieldRuleValue;
  province: FieldRuleValue;

  // SOCIOECONOMIC FIELDS
  educational_attainment: FieldRuleValue;
  employment_status: FieldRuleValue;
  family_member: FieldRuleValue;

  // GOVERNMENT PROGRAMS
  philhealth_member: FieldRuleValue;
  philhealth_status: FieldRuleValue;
  philhealth_no: FieldRuleValue;
  philhealth_category: FieldRuleValue;
  fourps_member: FieldRuleValue;
  dswd_nhts: FieldRuleValue;

  // BITE INCIDENT INTAKE FIELDS
  bite_date: FieldRuleValue;
  bite_place: FieldRuleValue;
  site_washed: FieldRuleValue;
  exposure_type: FieldRuleValue;
  animal_type: FieldRuleValue;
  animal_status: FieldRuleValue;
  animal_captured: FieldRuleValue;
  animal_available: FieldRuleValue;
  animal_condition_reported: FieldRuleValue;
  wound_location: FieldRuleValue;
  patient_description: FieldRuleValue;
  past_bite_history: FieldRuleValue;
  prior_pep_status: FieldRuleValue;

  // TRIAGE/ASSESSMENT FIELDS
  exposure_category: FieldRuleValue; // Locked clinical safeguard (must be 'required')
  bite_site: FieldRuleValue;
  animal_observation_status: FieldRuleValue;
  treatment_given: FieldRuleValue;

  // TREATMENT FIELDS
  protocol_type: FieldRuleValue;
  route: FieldRuleValue;
  injection_site: FieldRuleValue;
  dosage_ml: FieldRuleValue;
  vaccine_brand: FieldRuleValue;
  vaccine_generic: FieldRuleValue;
  batch_no: FieldRuleValue;
  tt_status: FieldRuleValue;
  medication_given: FieldRuleValue;
  adverse_reaction: FieldRuleValue;
  cost_recovery: FieldRuleValue;

  // REGISTRATION FEES & PAYMENT (Independent items, default Hidden)
  rig_fee: FieldRuleValue;
  anti_rabies_fee: FieldRuleValue;
  additional_fees: FieldRuleValue;

  // VITAL SIGNS (Registration, Online Check-In, Reassessment & Follow-up, default Required)
  blood_pressure: FieldRuleValue;
  temperature: FieldRuleValue;
  weight: FieldRuleValue;
  height: FieldRuleValue;
}

export type FieldRuleKey = keyof FieldRules;

export interface ClinicModuleSections {
  patient_registration_enabled: boolean;
  address_section_enabled: boolean;
  socioeconomic_section_enabled: boolean;
  gov_programs_section_enabled: boolean;
  bite_intake_section_enabled: boolean;
  triage_section_enabled: boolean;
  treatment_section_enabled: boolean;
}

export type ClinicSectionKey = keyof ClinicModuleSections;

export interface ClinicStationModules {
  triage_module_enabled: boolean;
  registration_module_enabled: boolean;
  treatment_module_enabled: boolean;
}

export type ClinicStationKey = keyof ClinicStationModules;

export interface ClinicalOptionItem {
  key: string;
  label: string;
  enabled: boolean;
  is_custom?: boolean;
}

export interface HealthcareProviderAccount {
  id: number;
  name: string;
  role?: string | null;
}

export interface HealthcareProviderOption {
  name: string;
  source: 'account' | 'custom';
  role?: string | null;
}

export interface ClinicClinicalOptions {
  exposure_modes: ClinicalOptionItem[];
  body_part_groups: ClinicalOptionItem[];
  healthcare_providers?: ClinicalOptionItem[];
  attending_providers?: ClinicalOptionItem[];
}

export const DEFAULT_CLINICAL_OPTIONS: ClinicClinicalOptions = {
  exposure_modes: [
    { key: 'nibbling_uncovered_skin', label: 'Saliva or licking on intact skin', enabled: true },
    { key: 'nibbling_broken_skin', label: 'Saliva or licking on broken skin', enabled: true },
    { key: 'scratch_abrasion', label: 'Scratch or abrasion', enabled: true },
    { key: 'transdermal_bite', label: 'Transdermal bite', enabled: true },
    { key: 'handling_ingestion_raw_meat', label: 'Handling or ingestion of raw animal tissue', enabled: true },
  ],
  body_part_groups: [
    { key: 'head_neck', label: 'Head and neck', enabled: true },
    { key: 'upper_extremities', label: 'Upper extremities (arm or hand)', enabled: true },
    { key: 'lower_extremities', label: 'Lower extremities (leg or foot)', enabled: true },
    { key: 'trunk_torso', label: 'Trunk or torso', enabled: true },
    { key: 'multiple_sites', label: 'Multiple sites', enabled: true },
    { key: 'na_ingestion', label: 'Not applicable for ingestion or handling', enabled: true },
  ],
  healthcare_providers: [],
  attending_providers: [],
};

export interface ClinicModuleConfig extends ClinicModuleSections, ClinicStationModules {
  id?: number;
  schema_version: number;
  revision: number;
  clinic_id: number;
  can_edit: boolean;
  google_sso_enabled?: boolean;
  google_sso_roles?: string[];
  google_sso_domain?: string | null;
  field_rules: FieldRules;
  clinical_options?: ClinicClinicalOptions;
  healthcare_provider_accounts?: HealthcareProviderAccount[];
  created_at?: string;
  updated_at?: string;
}

export interface ClinicModuleConfigUpdatePayload extends ClinicModuleSections, ClinicStationModules {
  revision: number;
  field_rules: FieldRules;
  clinical_options?: ClinicClinicalOptions;
}

export interface ClinicModuleConfigUpdateResponse {
  message: string;
  config: ClinicModuleConfig;
}

export interface ClinicModuleConfigConflictResponse {
  message: string;
  current_revision: number;
  supplied_revision: number;
  config: ClinicModuleConfig;
}

export interface ClinicModuleConfigHistoryItem {
  id: number;
  user: {
    id: number;
    name: string;
    email: string;
    role: string;
  };
  action: string;
  description: string;
  old_values: Partial<ClinicModuleConfig> & { field_rules?: Partial<FieldRules> };
  new_values: Partial<ClinicModuleConfig> & { field_rules?: Partial<FieldRules> };
  ip_address: string | null;
  created_at: string;
}

export const DEFAULT_CANONICAL_FIELD_RULES: Readonly<FieldRules> = Object.freeze({
  date_of_birth: 'required',
  blood_type: 'optional',
  mother_maiden_name: 'optional',
  civil_status: 'optional',
  spouse_name: 'optional',
  address_municipality: 'required',
  address_barangay: 'required',
  address_purok: 'optional',
  province: 'required',
  educational_attainment: 'optional',
  employment_status: 'optional',
  family_member: 'optional',
  philhealth_member: 'optional',
  philhealth_status: 'optional',
  philhealth_no: 'optional',
  philhealth_category: 'optional',
  fourps_member: 'optional',
  dswd_nhts: 'optional',
  bite_date: 'required',
  bite_place: 'required',
  site_washed: 'required',
  exposure_type: 'required',
  animal_type: 'required',
  animal_status: 'required',
  animal_captured: 'optional',
  animal_available: 'optional',
  animal_condition_reported: 'optional',
  wound_location: 'required',
  patient_description: 'optional',
  past_bite_history: 'optional',
  prior_pep_status: 'optional',
  exposure_category: 'required',
  bite_site: 'required',
  animal_observation_status: 'optional',
  treatment_given: 'optional',
  protocol_type: 'required',
  route: 'optional',
  injection_site: 'optional',
  dosage_ml: 'optional',
  vaccine_brand: 'optional',
  vaccine_generic: 'optional',
  batch_no: 'optional',
  tt_status: 'optional',
  medication_given: 'optional',
  adverse_reaction: 'optional',
  cost_recovery: 'optional',
  rig_fee: 'hidden',
  anti_rabies_fee: 'hidden',
  additional_fees: 'hidden',
  blood_pressure: 'required',
  temperature: 'required',
  weight: 'required',
  height: 'required',
});

export const DEFAULT_CANONICAL_SECTIONS: Readonly<ClinicModuleSections> = Object.freeze({
  patient_registration_enabled: true,
  address_section_enabled: true,
  socioeconomic_section_enabled: true,
  gov_programs_section_enabled: true,
  bite_intake_section_enabled: true,
  triage_section_enabled: true,
  treatment_section_enabled: true,
});

export const DEFAULT_CANONICAL_MODULES: Readonly<ClinicStationModules> = Object.freeze({
  triage_module_enabled: true,
  registration_module_enabled: true,
  treatment_module_enabled: true,
});

export type AssignedModule = 'all' | 'registration' | 'triage' | 'treatment' | 'inventory';

export interface StaffUser extends User {
  assigned_module: AssignedModule;
}

// API Response Types
export interface ApiResponse<T> {
  data: T;
  message?: string;
  success?: boolean;
}

export interface PaginatedResponse<T> {
  data: T[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
  from: number;
  to: number;
}

export interface ApiError {
  message: string;
  errors?: Record<string, string[]>;
}

// Registration Fees & Payments Types
export type FeeDisposition = 'recorded' | 'not_applicable' | 'pending_assessment';
export type FeeStatus = 'not_recorded' | 'unpaid' | 'partially_paid' | 'paid' | 'waived' | 'no_fee';

export interface RegistrationFeeItemInput {
  fee_type?: 'rig' | 'anti_rabies' | 'additional';
  label?: string;
  disposition: FeeDisposition;
  amount?: string | number | null;
  reason?: string | null;
}

export interface RegistrationFeePaymentInput {
  amount: string | number;
  payment_method: 'cash' | 'other';
  payment_method_details?: string | null;
  reference_number?: string | null;
  notes?: string | null;
  idempotency_key?: string | null;
}

export interface RegistrationFeePayload {
  rig_fee?: RegistrationFeeItemInput;
  anti_rabies_fee?: RegistrationFeeItemInput;
  additional_fees?: RegistrationFeeItemInput[];
  no_additional_fees?: boolean;
  record_payment?: boolean;
  payment?: RegistrationFeePaymentInput;
  notes?: string | null;
}

export interface RegistrationFeeItemData {
  id: number;
  registration_fee_id: number;
  fee_type: 'rig' | 'anti_rabies' | 'additional';
  label: string;
  disposition: FeeDisposition;
  amount: string | null;
  amount_cents: number | null;
  reason: string | null;
}

export interface RegistrationFeePaymentData {
  id: number;
  registration_fee_id: number;
  amount: string;
  amount_cents: number;
  payment_method: 'cash' | 'other';
  payment_method_details: string | null;
  reference_number: string | null;
  notes: string | null;
  is_voided: boolean;
  void_reason: string | null;
  voided_at: string | null;
  collected_at: string;
  recorded_by?: { id: number; name: string } | null;
  recorded_by_name?: string;
  voided_by?: { id: number; name: string } | null;
  voided_by_name?: string;
}

export interface RegistrationFeeData {
  id: number;
  encounter_id: number;
  status: FeeStatus;
  total: string;
  total_cents: number;
  amount_paid: string;
  amount_paid_cents: number;
  balance: string;
  balance_cents: number;
  is_complete: boolean;
  no_additional_fees: boolean;
  notes: string | null;
  items: RegistrationFeeItemData[];
  payments: RegistrationFeePaymentData[];
  created_at: string;
}

export interface RegistrationEncounterData {
  id: number;
  clinic_id: number;
  patient_id: number;
  encounter_type: 'new_patient' | 'new_exposure' | 'intake_checkin' | 'returning_checkin';
  bite_id?: number | null;
  appointment_id?: number | null;
  intake_id?: number | null;
  created_at: string;
  fee?: RegistrationFeeData | null;
}
