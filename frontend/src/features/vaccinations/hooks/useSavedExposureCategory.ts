import { useEffect, useState } from 'react';
import api from '../../../services/api';

export interface SavedForm2Assessment {
  exposureCategory: string | undefined;
  animalType: 'dog' | 'cat' | 'other' | '' | undefined;
  animalTypeOther: string | undefined;
  animalStatus: 'owned' | 'stray' | 'unknown' | '' | undefined;
  animalAvailable: 'yes' | 'no' | 'unknown' | '' | undefined;
  animalCondition: 'healthy' | 'sick' | 'died' | 'unknown' | '' | undefined;
  icdCode: string | undefined;
  placeOfExposure: string | undefined;
}

const EMPTY_ASSESSMENT: SavedForm2Assessment = {
  exposureCategory: undefined,
  animalType: undefined,
  animalTypeOther: undefined,
  animalStatus: undefined,
  animalAvailable: undefined,
  animalCondition: undefined,
  icdCode: undefined,
  placeOfExposure: undefined,
};

function normalizeReflectedAnimalSpecies(
  rawType?: unknown,
  rawOther?: unknown
): { animalType: 'dog' | 'cat' | 'other' | ''; animalTypeOther: string } {
  const typeStr = typeof rawType === 'string' ? rawType.trim() : '';
  const low = typeStr.toLowerCase();
  const otherStr = typeof rawOther === 'string' ? rawOther.trim() : '';

  if (!typeStr || low === 'unknown' || low === 'unassessed') {
    return { animalType: '', animalTypeOther: '' };
  }
  if (low === 'dog' || low === 'cat') {
    return { animalType: low, animalTypeOther: '' };
  }
  if (low === 'other') {
    return { animalType: 'other', animalTypeOther: otherStr };
  }
  return { animalType: 'other', animalTypeOther: otherStr || typeStr };
}

function normalizeReflectedAnimalStatus(
  rawStatus?: unknown
): 'owned' | 'stray' | 'unknown' | '' {
  if (typeof rawStatus !== 'string' || !rawStatus.trim()) return '';
  const low = rawStatus.trim().toLowerCase();
  if (low === 'owned' || low === 'stray' || low === 'unknown') return low;
  return '';
}

function normalizeReflectedAnimalAvailable(
  bite?: any,
  intake?: any
): 'yes' | 'no' | 'unknown' | '' {
  if (bite?.animal_available !== null && bite?.animal_available !== undefined) {
    return bite.animal_available ? 'yes' : 'no';
  }
  if (bite?.animal_available_answered) {
    return 'unknown';
  }
  if (intake?.animal_available !== null && intake?.animal_available !== undefined) {
    return intake.animal_available ? 'yes' : 'no';
  }
  if (intake?.animal_available_answered) {
    return 'unknown';
  }
  return '';
}

function normalizeReflectedAnimalCondition(
  rawCond?: unknown
): 'healthy' | 'sick' | 'died' | 'unknown' | '' {
  if (typeof rawCond !== 'string' || !rawCond.trim()) return '';
  const low = rawCond.trim().toLowerCase();
  if (low === 'apparently_healthy' || low === 'healthy') return 'healthy';
  if (low === 'dead' || low === 'died') return 'died';
  if (low === 'sick' || low === 'unknown') return low;
  return '';
}

// Refresh only the Form 2 read-only clinical fields (category, animal details, ICD-10, place of exposure),
// preserving the nurse's unsaved fields in Form 3.
export function useSavedForm2Assessment(
  open: boolean,
  patientId?: number | string | null,
  biteId?: number | string | null
): SavedForm2Assessment {
  const [assessment, setAssessment] = useState<SavedForm2Assessment>(EMPTY_ASSESSMENT);

  useEffect(() => {
    setAssessment(EMPTY_ASSESSMENT);
    if (!open || !patientId) return;
    let cancelled = false;
    let inFlight = false;
    const refresh = async () => {
      if (inFlight || document.visibilityState === 'hidden') return;
      inFlight = true;
      try {
        const query = biteId ? `?bite_id=${biteId}` : '';
        const { data } = await api.get(`/tagoloan-treatment-cards/patient/${patientId}${query}`);
        if (cancelled) return;
        const bite = data?.bite_incident;
        const card = data?.existing_card;
        const intake = data?.patient_reported_intake;
        const consultation = data?.latest_consultation;

        const exposureCategory = bite?.exposure_category || card?.exposure_category || '';
        const rawAnimal = bite?.animal_type || card?.animal_type || intake?.animal_species || intake?.animal_type || '';
        const rawAnimalOther = bite?.animal_type
          ? (String(bite.animal_type).toLowerCase() === 'other' ? (bite?.animal_type_others || '') : '')
          : (card?.animal_type_others || intake?.animal_species_other || intake?.animal_type_others || '');
        const { animalType, animalTypeOther } = normalizeReflectedAnimalSpecies(rawAnimal, rawAnimalOther);
        const animalStatus = normalizeReflectedAnimalStatus(
          bite?.animal_status || intake?.animal_ownership || intake?.animal_status || ''
        );
        const animalAvailable = normalizeReflectedAnimalAvailable(bite, intake);
        const animalCondition = normalizeReflectedAnimalCondition(
          bite?.animal_observation_status || bite?.animal_condition_reported || intake?.animal_condition_reported || ''
        );
        const icdCode = String(
          bite?.icd_code ||
            consultation?.prophylaxis_orders?.icd_code ||
            consultation?.icd_code ||
            card?.icd10_code ||
            ''
        ).trim();
        const placeOfExposure = String(bite?.bite_place || intake?.place_of_exposure || intake?.bite_place || '').trim();

        setAssessment({
          exposureCategory,
          animalType,
          animalTypeOther,
          animalStatus,
          animalAvailable,
          animalCondition,
          icdCode,
          placeOfExposure,
        });
      } catch {
        // Keep the last saved values during a temporary connection failure.
      } finally {
        inFlight = false;
      }
    };
    void refresh();
    const interval = window.setInterval(refresh, 15000);
    window.addEventListener('focus', refresh);
    window.addEventListener('exposure-category-saved', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('exposure-category-saved', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [open, patientId, biteId]);

  return assessment;
}

// Backwards-compatible wrapper for callers reading only exposure category.
export function useSavedExposureCategory(open: boolean, patientId?: number | string | null, biteId?: number | string | null) {
  return useSavedForm2Assessment(open, patientId, biteId).exposureCategory;
}
