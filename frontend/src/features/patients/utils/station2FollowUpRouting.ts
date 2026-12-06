export interface Station2Appointment {
  appointment_id?: number;
  bite_id?: number | null;
  appointment_type?: string | null;
  dose_number?: number | null;
  status?: string | null;
  scheduled_date?: string | null;
  appointment_date?: string | null;
  booked_by_account_id?: number | null;
  time_slot?: string | null;
  notes?: string | null;
  schedule_drift_days?: number | null;
  schedule_adjustment_reason?: string | null;
}

export interface Station2QueueEntry {
  queue_id?: number;
  queue_number?: number;
  status?: string;
  visit_type?: string;
  check_in_notes?: string | null;
  consultation_notes?: string | null;
}

export interface Station2TreatmentPlan {
  plan_type?: string | null;
  status?: string | null;
}

export interface Station2BiteIncident {
  bite_id?: number;
  episode_number?: number | null;
  episode_type?: string | null;
  status?: string | null;
  confirmed_at?: string | null;
  created_at?: string | null;
  treatment_plan?: Station2TreatmentPlan | null;
  treatmentPlan?: Station2TreatmentPlan | null;
  plan_type?: string | null;
}

export interface Station2PatientLike {
  patient_id: number;
  status?: string | null;
  appointments?: Station2Appointment[];
  queues?: Station2QueueEntry[];
  bite_incidents?: Station2BiteIncident[];
  biteIncidents?: Station2BiteIncident[];
  latest_treatment_record?: {
    bite_id?: number | null;
    dose_number?: number | null;
    treatment_date?: string | null;
  } | null;
}

export type Station2ActionState =
  | 'booster_requires_doctor'
  | 'consultation_requires_registration'
  | 'series_completed'
  | 'check_in'
  | 'scheduled_future'
  | 'checked_in'
  | 'view_only';

const ACTIVE_APPOINTMENT_STATUSES = new Set(['scheduled', 'missed', 'confirmed']);
const ACTIVE_QUEUE_STATUSES = new Set(['waiting', 'called', 'serving', 'in_consultation']);

export function getManilaDateString(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function extractDateString(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = String(value).trim();
  const isoMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return getManilaDateString(parsed);
}

export function isBoosterAppointment(appt?: Station2Appointment | null): boolean {
  if (!appt) return false;
  return (
    appt.appointment_type === 'booster' ||
    Boolean(appt.notes?.toLowerCase().includes('booster'))
  );
}

export function isConsultationAppointment(appt?: Station2Appointment | null): boolean {
  if (!appt) return false;
  const notesLower = (appt.notes ?? '').toLowerCase();
  const hasNoDose = appt.dose_number === null || appt.dose_number === undefined || Number(appt.dose_number) <= 0;

  return (
    appt.appointment_type === 'consultation' ||
    notesLower.includes('consultation') ||
    (hasNoDose && Boolean(appt.booked_by_account_id) && !isBoosterAppointment(appt))
  );
}

export function isFollowUpAppointment(appt?: Station2Appointment | null): boolean {
  if (!appt) return false;
  return (
    appt.dose_number !== null &&
    appt.dose_number !== undefined &&
    Number(appt.dose_number) > 0 &&
    !isBoosterAppointment(appt) &&
    !isConsultationAppointment(appt)
  );
}

export function isAppointmentDueForCheckIn(
  appt?: Station2Appointment | null,
  todayStr: string = getManilaDateString(),
): boolean {
  if (!appt) return false;
  const apptDateStr = extractDateString(appt.scheduled_date || appt.appointment_date);
  if (!apptDateStr) return false;
  return apptDateStr <= todayStr;
}

function compareByScheduledDateAsc(a: Station2Appointment, b: Station2Appointment): number {
  const dateA = extractDateString(a.scheduled_date || a.appointment_date) ?? '9999-12-31';
  const dateB = extractDateString(b.scheduled_date || b.appointment_date) ?? '9999-12-31';
  return dateA.localeCompare(dateB);
}

/**
 * Station 2 must always display and target the patient's next eligible follow-up dose
 * (Day 3 / Day 7), never letting a separate mobile bite consultation mask it.
 * Falls back to a non-follow-up appointment only if no follow-up exists so defensive
 * UI guards can show the right desk guidance instead of a Check In button.
 */
export function selectStation2NextAppointment(
  appointments?: Station2Appointment[] | null,
): Station2Appointment | null {
  if (!appointments || appointments.length === 0) return null;

  const active = appointments.filter((a) => ACTIVE_APPOINTMENT_STATUSES.has(a.status ?? ''));
  if (active.length === 0) return null;

  const followUps = active.filter(isFollowUpAppointment).sort(compareByScheduledDateAsc);
  if (followUps.length > 0) {
    return followUps[0];
  }

  return [...active].sort(compareByScheduledDateAsc)[0];
}

export function resolveStation2CheckInEndpoint(
  patientId: number,
  appt?: Station2Appointment | null,
): string {
  if (appt && isFollowUpAppointment(appt) && appt.appointment_id) {
    return `/appointments/${appt.appointment_id}/check-in`;
  }
  return `/appointments/patient/${patientId}/check-in`;
}

export function getLatestBiteIncident(
  patient?: Station2PatientLike | null,
): Station2BiteIncident | null {
  const incidents = patient?.bite_incidents ?? patient?.biteIncidents ?? [];
  if (!Array.isArray(incidents) || incidents.length === 0) {
    return null;
  }

  return [...incidents].sort((a, b) => {
    const epDiff = Number(b.episode_number ?? 0) - Number(a.episode_number ?? 0);
    if (epDiff !== 0) return epDiff;
    const idDiff = Number(b.bite_id ?? 0) - Number(a.bite_id ?? 0);
    if (idDiff !== 0) return idDiff;
    return String(b.created_at ?? '').localeCompare(String(a.created_at ?? ''));
  })[0] ?? null;
}

export function getEpisodePlanType(
  incident?: Station2BiteIncident | null,
): string | null {
  const raw =
    incident?.treatment_plan?.plan_type ??
    incident?.treatmentPlan?.plan_type ??
    incident?.plan_type ??
    null;
  if (!raw) return null;
  return String(raw).trim().toLowerCase() || null;
}

/**
 * True when an episode is a booster regimen (single_booster or two_dose_booster).
 * Falls back to episode_type === 're_exposure' ONLY when plan_type is absent,
 * so a re-exposure prescribed full_pep or no_vaccine is never misclassified as booster.
 */
export function isBoosterEpisode(
  incident?: Station2BiteIncident | null,
): boolean {
  if (!incident) return false;
  const planType = getEpisodePlanType(incident);
  if (planType === 'single_booster' || planType === 'two_dose_booster') {
    return true;
  }
  if (
    planType === 'full_pep' ||
    planType === 'no_vaccine' ||
    planType === 'continue_existing_schedule'
  ) {
    return false;
  }
  return incident.episode_type === 're_exposure';
}

export function isBiteIncidentTriageCompleted(
  incident?: Station2BiteIncident | null,
): boolean {
  if (!incident) return false;
  if (incident.confirmed_at) return true;
  if (
    incident.episode_type === 'pending_assessment' ||
    incident.status === 'awaiting_assessment'
  ) {
    return false;
  }

  return Boolean(
    incident.status === 'active' ||
    incident.status === 'completed' ||
    incident.episode_type === 'primary' ||
    incident.episode_type === 're_exposure',
  );
}

/**
 * Determine whether the patient's latest/current episode has completed Form 2 triage.
 * Online/mobile pre-intakes (bite_intakes) and unassessed placeholder incidents
 * (episode_type === 'pending_assessment' or status === 'awaiting_assessment') do NOT
 * count as completed triage.
 */
export function hasCompletedCurrentEpisodeTriage(
  patient?: Station2PatientLike | null,
): boolean {
  if (!patient) return false;

  const latestIncident = getLatestBiteIncident(patient);
  if (latestIncident) {
    return isBiteIncidentTriageCompleted(latestIncident);
  }

  const record = patient.latest_treatment_record;
  return Boolean(record && record.dose_number !== null && record.dose_number !== undefined);
}

/**
 * Return the patient's latest treatment record only if it belongs to the current/latest episode
 * (or when no episode list is attached). Prevents a prior completed episode's doses from masking
 * a new episode that has not yet started or finished triage.
 */
export function getCurrentEpisodeTreatmentRecord(
  patient?: Station2PatientLike | null,
): Station2PatientLike['latest_treatment_record'] {
  const record = patient?.latest_treatment_record ?? null;
  if (!record) return null;

  const latestIncident = getLatestBiteIncident(patient);
  if (
    latestIncident?.bite_id !== undefined &&
    latestIncident?.bite_id !== null &&
    record.bite_id !== undefined &&
    record.bite_id !== null &&
    Number(record.bite_id) !== Number(latestIncident.bite_id)
  ) {
    return null;
  }

  return record;
}

export function getStation2RowActionState(
  patient: Station2PatientLike,
  treatmentEnabled: boolean,
  todayStr: string = getManilaDateString(),
): Station2ActionState {
  const activeQueue = patient.queues?.[0];
  const appt = selectStation2NextAppointment(patient.appointments);

  if (isBoosterAppointment(appt)) {
    return 'booster_requires_doctor';
  }
  if (isConsultationAppointment(appt)) {
    return 'consultation_requires_registration';
  }

  const hasCompletedTriage = hasCompletedCurrentEpisodeTriage(patient);
  const latestIncident = getLatestBiteIncident(patient);
  const planType = getEpisodePlanType(latestIncident);
  const isBooster = isBoosterEpisode(latestIncident);
  const record = getCurrentEpisodeTreatmentRecord(patient);
  const isIncidentCompleted = Boolean(
    latestIncident?.status && latestIncident.status.toLowerCase() === 'completed',
  );
  const isPrimaryComplete = Boolean(
    hasCompletedTriage &&
    !isBooster &&
    record && record.dose_number !== null && record.dose_number !== undefined &&
    record.dose_number >= 7 && record.dose_number < 90,
  );
  const isBoosterComplete = Boolean(
    hasCompletedTriage &&
    record && record.dose_number !== null && record.dose_number !== undefined &&
    (
      record.dose_number >= 365 ||
      (record.dose_number >= 90 && !appt) ||
      (planType === 'single_booster' && record.dose_number === 0 && !appt) ||
      (planType === 'two_dose_booster' && record.dose_number >= 3 && !appt)
    ),
  );
  const isSeriesCompleted = Boolean(
    hasCompletedTriage && (
      patient.status?.toLowerCase() === 'completed' ||
      (isIncidentCompleted && !appt) ||
      ((isPrimaryComplete || isBoosterComplete) && !appt)
    ),
  );

  if (isSeriesCompleted) {
    return 'series_completed';
  }

  const isCheckedIn = Boolean(
    appt?.status === 'confirmed' ||
    (activeQueue && ACTIVE_QUEUE_STATUSES.has(activeQueue.status ?? '')),
  );

  if (isCheckedIn) {
    return 'checked_in';
  }

  if (appt && isFollowUpAppointment(appt) && (appt.status === 'scheduled' || appt.status === 'missed')) {
    if (!isAppointmentDueForCheckIn(appt, todayStr)) {
      return 'scheduled_future';
    }
    return treatmentEnabled ? 'check_in' : 'view_only';
  }

  return 'view_only';
}
