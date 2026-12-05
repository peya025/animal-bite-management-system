<?php

namespace App\Support;

use Illuminate\Support\Arr;

final class BiteIntakeContract
{
    public const VERSION = '1.0';

    public const EXPOSURE_MODES = [
        'nibbling_uncovered_skin' => 'Saliva or licking on intact skin',
        'nibbling_broken_skin' => 'Saliva or licking on broken skin',
        'scratch_abrasion' => 'Scratch or abrasion',
        'transdermal_bite' => 'Transdermal bite',
        'handling_ingestion_raw_meat' => 'Handling or ingestion of raw animal tissue',
        'unsure' => 'Unsure',
    ];

    public const BODY_PART_GROUPS = [
        'head_neck' => 'Head and neck',
        'upper_extremities' => 'Upper extremities (arm or hand)',
        'lower_extremities' => 'Lower extremities (leg or foot)',
        'trunk_torso' => 'Trunk or torso',
        'multiple_sites' => 'Multiple sites',
        'na_ingestion' => 'Not applicable for ingestion or handling',
    ];

    public const ANIMAL_SPECIES = [
        'dog' => 'Dog',
        'cat' => 'Cat',
        'bat' => 'Bat',
        'monkey' => 'Monkey or non-human primate',
        'other' => 'Other',
        'unknown' => 'Unknown',
    ];

    public const ANIMAL_OWNERSHIP = [
        'owned' => 'Owned',
        'stray' => 'Stray',
        'unknown' => 'Unknown',
    ];

    public const ANIMAL_CONDITIONS = [
        'apparently_healthy' => 'Apparently healthy',
        'sick' => 'Sick or behaving unusually',
        'dead' => 'Dead',
        'unknown' => 'Unknown',
    ];

    public const LATERALITY = [
        'left' => 'Left',
        'right' => 'Right',
        'bilateral' => 'Both sides',
        'multiple' => 'Multiple sites',
        'not_applicable' => 'Not applicable',
        'unknown' => 'Unsure',
    ];

    public const WASH_METHODS = [
        'soap_and_water' => 'Soap and running water',
        'water_only' => 'Water only',
        'antiseptic' => 'Antiseptic',
        'other' => 'Other',
        'unknown' => 'Unsure',
    ];

    public const PAST_BITE_HISTORY = [
        'yes' => 'Yes',
        'no' => 'No',
        'unsure' => 'Unsure',
    ];

    public const PRIOR_PEP_STATUSES = [
        'completed' => 'Completed',
        'incomplete' => 'Incomplete',
        'none' => 'None',
        'unsure' => 'Unsure',
    ];

    private const STORAGE_FIELDS = [
        'schema_version',
        'bite_date',
        'incident_time',
        'bite_place',
        'site_washed',
        'wash_method',
        'wash_duration_minutes',
        'exposure_type',
        'animal_type',
        'animal_type_others',
        'animal_status',
        'animal_captured',
        'animal_available',
        'animal_condition_reported',
        'wound_location',
        'body_part_exposed',
        'laterality',
        'patient_description',
        'care_received',
        'referral_facility',
        'referral_blood_pressure',
        'referral_temperature',
        'referral_height',
        'referral_weight',
        'referral_provider_name',
        'referral_document_photo',
        'past_bite_history',
        'past_bite_dates',
        'prior_pep_status',
        'prior_pep_date',
        'prior_pep_facility',
        // Retained for payloads from supported older mobile clients.
        'prior_rabies_vaccination',
        'prior_vaccination_date',
        'prior_vaccination_facility',
    ];

    public static function schema(): array
    {
        return [
            'version' => self::VERSION,
            'source' => 'web_forms_1_2_3',
            'notice' => 'Patient-reported - clinic verification required',
            'options' => [
                'reported_mode_of_exposure' => self::EXPOSURE_MODES,
                'body_part_group' => self::BODY_PART_GROUPS,
                'animal_species' => self::ANIMAL_SPECIES,
                'animal_ownership' => self::ANIMAL_OWNERSHIP,
                'animal_condition_reported' => self::ANIMAL_CONDITIONS,
                'laterality' => self::LATERALITY,
                'wash_method' => self::WASH_METHODS,
                'past_bite_history' => self::PAST_BITE_HISTORY,
                'prior_pep_status' => self::PRIOR_PEP_STATUSES,
            ],
            'clinical_fields_prohibited' => [
                'who_category',
                'exposure_category',
                'severity',
                'diagnosis',
                'icd10_code',
                'clinical_wound_findings',
                'treatment_plan',
                'vaccine_type',
                'vaccine_brand',
                'vaccine_dose',
                'vaccine_route',
                'rig_type',
                'rig_dose',
                'tetanus_treatment',
                'vital_signs',
                'laboratory_findings',
                'provider_name',
                'signature',
            ],
        ];
    }

    /**
     * Split a single string, comma-separated string, or list of strings into
     * a deduplicated list of trimmed non-empty option keys.
     *
     * @return list<string>
     */
    public static function parseMultiValue(mixed $value): array
    {
        if ($value === null) {
            return [];
        }

        $rawItems = is_array($value) ? $value : [$value];
        $result = [];

        foreach ($rawItems as $item) {
            if ($item === null || ! is_scalar($item)) {
                continue;
            }
            foreach (explode(',', (string) $item) as $part) {
                $trimmed = trim($part);
                if ($trimmed !== '' && ! in_array($trimmed, $result, true)) {
                    $result[] = $trimmed;
                }
            }
        }

        return $result;
    }

    /**
     * Validate a single key or comma-separated list of keys against allowed option keys.
     *
     * @param list<string> $allowedKeys
     */
    public static function multiValueRule(array $allowedKeys): \App\Rules\MultiOptionRule
    {
        return new \App\Rules\MultiOptionRule($allowedKeys);
    }

    /**
     * Convert the versioned patient-facing contract and supported legacy
     * payloads to the existing persistence column names.
     */
    public static function normalize(array $input): array
    {
        $normalized = $input;
        $alias = static function (array $keys) use ($input) {
            foreach ($keys as $key) {
                if (array_key_exists($key, $input)) {
                    return $input[$key];
                }
            }

            return null;
        };

        foreach ([
            'bite_date' => ['date_of_exposure', 'bite_date'],
            'incident_time' => ['time_of_exposure', 'incident_time'],
            'bite_place' => ['place_of_exposure', 'bite_place'],
            'patient_description' => ['incident_narrative', 'patient_description'],
            'wound_location' => ['body_part_detail', 'wound_location'],
            'body_part_exposed' => ['body_part_group', 'body_part_exposed'],
            'animal_status' => ['animal_ownership', 'animal_status'],
            'animal_available' => ['animal_available_for_observation', 'animal_available'],
            'referral_facility' => ['referral_source', 'referral_facility'],
            'referral_blood_pressure' => ['referral_blood_pressure', 'blood_pressure'],
            'referral_temperature' => ['referral_temperature', 'temperature'],
            'referral_height' => ['referral_height', 'height'],
            'referral_weight' => ['referral_weight', 'weight'],
            'referral_provider_name' => ['referral_provider_name', 'name_of_attending_provider'],
            'referral_document_photo' => ['referral_document_photo', 'referral_photo'],
        ] as $canonical => $keys) {
            foreach ($keys as $key) {
                if (array_key_exists($key, $input)) {
                    $normalized[$canonical] = $input[$key];
                    break;
                }
            }
        }
        $bodyDetail = $normalized['wound_location'] ?? null;
        if (array_key_exists('body_part_exposed', $normalized)) {
            $bodyParts = [];
            foreach (self::parseMultiValue($normalized['body_part_exposed']) as $part) {
                if ($part === 'other_parts') {
                    $part = match ($bodyDetail) {
                        'face', 'head', 'neck' => 'head_neck',
                        'upper_arm', 'forearm', 'hand' => 'upper_extremities',
                        'trunk' => 'trunk_torso',
                        'thigh', 'leg', 'foot' => 'lower_extremities',
                        'multiple' => 'multiple_sites',
                        default => 'other_parts',
                    };
                }
                if (! in_array($part, $bodyParts, true)) {
                    $bodyParts[] = $part;
                }
            }
            $normalized['body_part_exposed'] = $bodyParts !== [] ? implode(',', $bodyParts) : null;
        }
        if (array_key_exists('wound_washed', $input) || array_key_exists('site_washed', $input)) {
            $normalized['site_washed'] = $alias(['wound_washed', 'site_washed']);
        }

        $mode = $alias(['reported_mode_of_exposure', 'exposure_type', 'exposure_mode', 'mode_of_exposure']);
        if (
            $mode !== null
            || array_key_exists('exposure_type', $input)
            || array_key_exists('reported_mode_of_exposure', $input)
            || array_key_exists('exposure_mode', $input)
            || array_key_exists('mode_of_exposure', $input)
        ) {
            $modes = [];
            foreach (self::parseMultiValue($mode) as $item) {
                $mapped = match ($item) {
                    'bite' => 'transdermal_bite',
                    'scratch' => 'scratch_abrasion',
                    'lick', 'nibbling_uncovered' => 'nibbling_uncovered_skin',
                    'other', 'nibbling_wounded' => 'nibbling_broken_skin',
                    'handling_ingestion' => 'handling_ingestion_raw_meat',
                    default => $item,
                };
                if (! in_array($mapped, $modes, true)) {
                    $modes[] = $mapped;
                }
            }
            $normalized['exposure_type'] = $modes !== [] ? implode(',', $modes) : null;
        }

        $speciesInput = $alias(['animal_species', 'animal_type']);
        if ($speciesInput !== null) {
            $species = strtolower(trim((string) $speciesInput));
            $species = match ($species) {
                'others' => 'other',
                'non-human primate', 'non human primate', 'primate' => 'monkey',
                default => $species,
            };
            if ($species !== '' && !array_key_exists($species, self::ANIMAL_SPECIES)) {
                $normalized['animal_type_others'] = $alias(['animal_species_other', 'animal_type_others']) ?: $species;
                $species = 'other';
            } else {
                $normalized['animal_type_others'] = $alias(['animal_species_other', 'animal_type_others']);
            }
            $normalized['animal_type'] = $species;
        }

        return $normalized;
    }

    public static function storagePayload(array $input, bool $isUpdate = false): array
    {
        $payload = Arr::only(self::normalize($input), self::STORAGE_FIELDS);
        if (! $isUpdate && ! array_key_exists('schema_version', $payload)) {
            $payload['schema_version'] = 'legacy';
        }
        return $payload;
    }

    public static function validationRules(string $prefix = 'intake.'): array
    {
        $in = static fn (array $values): string => 'in:'.implode(',', array_keys($values));

        return [
            $prefix.'schema_version' => ['nullable', 'in:'.self::VERSION.',legacy'],
            $prefix.'bite_date' => ['required', 'date', 'before_or_equal:today'],
            $prefix.'incident_time' => ['nullable', 'date_format:H:i'],
            $prefix.'bite_place' => ['nullable', 'string', 'max:255'],
            $prefix.'site_washed' => ['nullable', 'boolean'],
            $prefix.'wash_method' => ['nullable', $in(self::WASH_METHODS)],
            $prefix.'wash_duration_minutes' => ['nullable', 'integer', 'min:0', 'max:240'],
            $prefix.'referral_facility' => ['nullable', 'string', 'max:255'],
            $prefix.'referral_blood_pressure' => [
                'nullable',
                'string',
                'max:7',
                'regex:/^\d{2,3}\/\d{2,3}$/',
                static function (string $attribute, mixed $value, \Closure $fail): void {
                    if ($value === null || $value === '') {
                        return;
                    }
                    $parts = explode('/', (string) $value);
                    if (count($parts) !== 2) {
                        $fail('Blood pressure must be formatted as systolic/diastolic (e.g. 120/80).');
                        return;
                    }
                    $sys = (int) $parts[0];
                    $dia = (int) $parts[1];
                    if ($sys < 50 || $sys > 300) {
                        $fail('Systolic blood pressure must be between 50 and 300 mmHg.');
                    }
                    if ($dia < 30 || $dia > 200) {
                        $fail('Diastolic blood pressure must be between 30 and 200 mmHg.');
                    }
                },
            ],
            $prefix.'referral_temperature' => ['nullable', 'numeric', 'min:30', 'max:45'],
            $prefix.'referral_height' => ['nullable', 'numeric', 'min:20', 'max:250'],
            $prefix.'referral_weight' => ['nullable', 'numeric', 'min:0.5', 'max:300'],
            $prefix.'referral_provider_name' => ['nullable', 'string', 'max:255'],
            $prefix.'referral_document_photo' => ['nullable', 'string', new \App\Rules\ReferralPhoto],
            $prefix.'exposure_type' => ['required', 'string', self::multiValueRule(array_keys(self::EXPOSURE_MODES))],
            $prefix.'animal_type' => ['required', $in(self::ANIMAL_SPECIES)],
            $prefix.'animal_type_others' => ['nullable', 'required_if:'.$prefix.'animal_type,other', 'string', 'max:255'],
            $prefix.'animal_status' => ['required', $in(self::ANIMAL_OWNERSHIP)],
            $prefix.'animal_captured' => ['nullable', 'boolean'],
            $prefix.'animal_available' => ['nullable', 'boolean'],
            $prefix.'animal_condition_reported' => ['nullable', $in(self::ANIMAL_CONDITIONS)],
            $prefix.'wound_location' => ['nullable', 'string', 'max:255'],
            // other_parts is accepted only for installed legacy clients. It is
            // omitted from the published v1 schema and flagged by the audit
            // when its detailed site cannot be mapped deterministically.
            $prefix.'body_part_exposed' => [
                'nullable',
                'string',
                self::multiValueRule([...array_keys(self::BODY_PART_GROUPS), 'other_parts']),
            ],
            $prefix.'laterality' => ['nullable', $in(self::LATERALITY)],
            $prefix.'patient_description' => ['nullable', 'string', 'max:2000'],
            $prefix.'care_received' => ['nullable', 'string', 'max:2000'],
            $prefix.'referral_facility' => ['nullable', 'string', 'max:255'],
            $prefix.'past_bite_history' => ['nullable', $in(self::PAST_BITE_HISTORY)],
            $prefix.'past_bite_dates' => ['nullable', 'string', 'max:255'],
            $prefix.'prior_pep_status' => ['nullable', $in(self::PRIOR_PEP_STATUSES)],
            $prefix.'prior_pep_date' => ['nullable', 'date', 'before_or_equal:today'],
            $prefix.'prior_pep_facility' => ['nullable', 'string', 'max:255'],
            $prefix.'prior_rabies_vaccination' => ['nullable', 'in:yes,no,unsure'],
            $prefix.'prior_vaccination_date' => ['nullable', 'date', 'before_or_equal:today'],
            $prefix.'prior_vaccination_facility' => ['nullable', 'string', 'max:255'],
            $prefix.'who_category' => ['prohibited'],
            $prefix.'exposure_category' => ['prohibited'],
            $prefix.'severity' => ['prohibited'],
            $prefix.'clinical_severity' => ['prohibited'],
            $prefix.'diagnosis' => ['prohibited'],
            $prefix.'icd10_code' => ['prohibited'],
            $prefix.'chief_complaints' => ['prohibited'],
            $prefix.'clinical_wound_findings' => ['prohibited'],
            $prefix.'treatment_plan' => ['prohibited'],
            $prefix.'vaccine' => ['prohibited'],
            $prefix.'vaccine_type' => ['prohibited'],
            $prefix.'vaccine_brand' => ['prohibited'],
            $prefix.'vaccine_dose' => ['prohibited'],
            $prefix.'vaccine_route' => ['prohibited'],
            $prefix.'rig' => ['prohibited'],
            $prefix.'rig_type' => ['prohibited'],
            $prefix.'rig_dose' => ['prohibited'],
            $prefix.'tetanus_treatment' => ['prohibited'],
            $prefix.'vital_signs' => ['prohibited'],
            $prefix.'laboratory_findings' => ['prohibited'],
            $prefix.'provider_name' => ['prohibited'],
            $prefix.'signature' => ['prohibited'],
        ];
    }
}
