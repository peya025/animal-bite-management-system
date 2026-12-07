<?php

namespace App\Services\Clinic;

use App\Models\ClinicModuleConfig;
use App\Support\BiteIntakeContract;

/** Resolves one clinic policy for mobile validation and write filtering. */
class MobileFormPolicy
{
    private ClinicModuleConfig $config;
    private array $rules;

    public function __construct(ClinicModuleConfigService $service, int $clinicId)
    {
        $this->config = $service->getOrCreateConfigForClinic($clinicId);
        $this->rules = $service->normalizeFieldRules($this->config->field_rules);
    }

    public function revision(): int
    {
        return (int) ($this->config->revision ?: 1);
    }

    public function clinicId(): int
    {
        return (int) $this->config->clinic_id;
    }

    public function visible(string $field): bool
    {
        if ($field === 'date_of_birth') {
            return true;
        }
        $section = FormFieldCatalog::sectionFor($field);
        if (($section !== null && ! (bool) ($this->config->{$section} ?? true))
            || ($this->rules[$field] ?? 'optional') === 'hidden') {
            return false;
        }
        if ($field === 'spouse_name' && ! $this->visible('civil_status')) {
            return false;
        }
        if (in_array($field, ['philhealth_status', 'philhealth_no', 'philhealth_category'], true)
            && ! $this->visible('philhealth_member')) {
            return false;
        }
        return true;
    }

    public function required(string $field, array $input = []): bool
    {
        if ($field === 'date_of_birth') {
            return true;
        }
        if (! $this->visible($field) || ($this->rules[$field] ?? 'optional') !== 'required') {
            return false;
        }
        if ($field === 'spouse_name' && ($input['civil_status'] ?? null) !== 'married') {
            return false;
        }
        if (in_array($field, ['philhealth_status', 'philhealth_no', 'philhealth_category'], true)
            && ($input['philhealth_member'] ?? null) !== 'yes') {
            return false;
        }
        return true;
    }

    public function filterProfile(array $input): array
    {
        foreach (FormFieldCatalog::PROFILE_FIELDS as $field) {
            if (! $this->visible($field)) {
                unset($input[$field]);
            }
        }
        if (! $this->config->address_section_enabled
            || ! $this->visible('address_municipality')
            || ! $this->visible('address_barangay')
            || ! $this->visible('address_purok')
            || ! $this->visible('province')) {
            // The mobile client derives this string from all address components.
            unset($input['address']);
        }
        if (! $this->config->gov_programs_section_enabled) {
            foreach (['memberships', 'has_membership', 'fourps_category', 'fourps_relationship',
                'registered_fourps_beneficiary', 'other_membership', 'other_membership_name',
                'other_membership_no'] as $key) {
                unset($input[$key]);
            }
        }
        return $input;
    }

    public function profileRules(array $base, array $input, bool $update): array
    {
        foreach (FormFieldCatalog::PROFILE_FIELDS as $field) {
            if (! isset($base[$field])) {
                continue;
            }
            if (! $this->visible($field)) {
                $base[$field] = ['prohibited'];
            } elseif ($this->required($field, $input)) {
                $base[$field] = array_values(array_filter(
                    $base[$field],
                    fn ($rule) => ! in_array($rule, ['nullable', 'required', 'sometimes'], true)
                ));
                array_unshift($base[$field], ...($update ? ['sometimes', 'required'] : ['required']));
            }
        }
        return $base;
    }

    public function filterIntake(array $input): array
    {
        if (! $this->config->bite_intake_section_enabled) {
            return [];
        }
        foreach (FormFieldCatalog::INTAKE_FIELDS as $field) {
            if ($this->visible($field)) {
                continue;
            }
            unset($input[$field]);
            if (isset(FormFieldCatalog::MOBILE_INTAKE_ALIASES[$field])) {
                unset($input[FormFieldCatalog::MOBILE_INTAKE_ALIASES[$field]]);
            }
            if ($field === 'site_washed') {
                unset($input['wound_washed'], $input['wash_method'], $input['wash_duration_minutes']);
            }
            if ($field === 'animal_type') {
                unset($input['animal_species_other'], $input['animal_type_others']);
            }
            if ($field === 'wound_location') {
                unset($input['body_part_group'], $input['body_part_exposed'], $input['laterality']);
            }
            if ($field === 'exposure_type') {
                unset($input['exposure_mode'], $input['mode_of_exposure']);
            }
            if ($field === 'past_bite_history') {
                unset($input['past_bite_dates']);
            }
            if ($field === 'prior_pep_status') {
                unset(
                    $input['prior_pep_date'],
                    $input['prior_pep_facility'],
                    $input['prior_rabies_vaccination'],
                    $input['prior_vaccination_date'],
                    $input['prior_vaccination_facility'],
                );
            }
        }
        return $input;
    }

    public function intakeRules(bool $update = false): array
    {
        if (! $this->config->bite_intake_section_enabled) {
            return [];
        }
        $rules = BiteIntakeContract::validationRules();
        $allowedClinical = app(ClinicModuleConfigService::class)->getAllowedClinicalOptionKeysForConfig($this->config);
        $rules['intake.exposure_type'] = ['required', 'string', BiteIntakeContract::multiValueRule($allowedClinical['exposure_modes'])];
        $rules['intake.body_part_exposed'] = ['nullable', 'string', BiteIntakeContract::multiValueRule($allowedClinical['body_part_groups'])];
        foreach (FormFieldCatalog::INTAKE_FIELDS as $field) {
            $key = 'intake.'.$field;
            if (! $this->visible($field)) {
                $rules[$key] = ['prohibited'];
                if ($field === 'wound_location') {
                    $rules['intake.body_part_exposed'] = ['prohibited'];
                    $rules['intake.laterality'] = ['prohibited'];
                }
                if ($field === 'past_bite_history') {
                    $rules['intake.past_bite_dates'] = ['prohibited'];
                }
                if ($field === 'prior_pep_status') {
                    $rules['intake.prior_pep_date'] = ['prohibited'];
                    $rules['intake.prior_pep_facility'] = ['prohibited'];
                    $rules['intake.prior_rabies_vaccination'] = ['prohibited'];
                    $rules['intake.prior_vaccination_date'] = ['prohibited'];
                    $rules['intake.prior_vaccination_facility'] = ['prohibited'];
                }
            } elseif ($this->required($field)) {
                $rules[$key] = array_values(array_filter($rules[$key], fn ($rule) => $rule !== 'nullable' && $rule !== 'required'));
                if ($field === 'wound_location') {
                    // The mobile intake supplies a body-part group and treats exact detail as optional.
                    array_unshift($rules[$key], 'nullable');
                    if ($update) {
                        array_unshift($rules[$key], 'sometimes', 'required_without:intake.body_part_exposed');
                    } else {
                        array_unshift($rules[$key], 'required_without:intake.body_part_exposed');
                    }
                } elseif ($field === 'prior_pep_status' && $this->visible('past_bite_history')) {
                    // Conditional on past_bite_history == 'yes' when past_bite_history is visible.
                    array_unshift($rules[$key], 'nullable');
                    if ($update) {
                        array_unshift($rules[$key], 'sometimes', 'required_if:intake.past_bite_history,yes');
                    } else {
                        array_unshift($rules[$key], 'required_if:intake.past_bite_history,yes');
                    }
                } else {
                    array_unshift($rules[$key], ...($update ? ['sometimes', 'required'] : ['required']));
                }
            } else {
                $rules[$key] = array_values(array_filter($rules[$key], fn ($rule) => $rule !== 'required'));
                array_unshift($rules[$key], 'nullable');
            }
        }
        return $rules;
    }

    public function intakeEnabled(): bool
    {
        return (bool) $this->config->bite_intake_section_enabled;
    }

    public function editableMembershipTypes(): array
    {
        if (! $this->config->gov_programs_section_enabled) {
            return [];
        }
        $types = ['senior_citizen', 'pwd', 'indigenous_member', 'other'];
        foreach (['philhealth' => 'philhealth_member', 'fourps' => 'fourps_member',
            'dswd_nhts' => 'dswd_nhts'] as $type => $field) {
            if ($this->visible($field)) {
                $types[] = $type;
            }
        }
        return $types;
    }
}
