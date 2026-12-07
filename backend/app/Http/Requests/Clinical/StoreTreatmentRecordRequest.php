<?php

namespace App\Http\Requests\Clinical;

use App\Services\Clinic\EffectiveFieldRuleComposer;
use App\Services\ProphylaxisService;
use App\Support\BiteIntakeContract;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreTreatmentRecordRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        $user = $this->user();
        if ($this->has('prophylaxis_orders') && $user && !in_array($user->role, ['triage', 'doctor', 'admin'], true)) {
            abort(403, 'Only a doctor or administrator may prescribe prophylaxis in Form 2.');
        }

        return true;
    }

    /**
     * Prepare inputs for validation (reconciling Form 2 aliases).
     */
    protected function prepareForValidation(): void
    {
        $merges = [];
        if (!$this->has('consultation_date') && $this->has('date_of_consultation')) {
            $merges['consultation_date'] = $this->input('date_of_consultation');
        }
        if (!$this->has('medication_treatment') && $this->has('treatment_given')) {
            $merges['medication_treatment'] = $this->input('treatment_given');
        }
        if (!$this->has('treatment_given') && $this->has('medication_treatment')) {
            $merges['treatment_given'] = $this->input('medication_treatment');
        }
        if (!$this->has('animal_type_others') && $this->has('animal_type_other')) {
            $merges['animal_type_others'] = $this->input('animal_type_other');
        }
        if (!$this->has('animal_type_other') && $this->has('animal_type_others')) {
            $merges['animal_type_other'] = $this->input('animal_type_others');
        }
        if (!$this->has('icd_code') && $this->has('icd10_code')) {
            $merges['icd_code'] = $this->input('icd10_code');
        }
        if ($this->has('animal_type') && is_string($this->input('animal_type'))) {
            $trimmedType = strtolower(trim($this->input('animal_type')));
            $merges['animal_type'] = $trimmedType !== '' ? $trimmedType : null;
        }
        if ($this->has('animal_status') && is_string($this->input('animal_status'))) {
            $trimmedStatus = strtolower(trim($this->input('animal_status')));
            $merges['animal_status'] = $trimmedStatus !== '' ? $trimmedStatus : null;
        }
        if ($this->has('animal_available')) {
            $rawAvail = $this->input('animal_available');
            if (is_bool($rawAvail)) {
                $merges['animal_available'] = $rawAvail ? 'yes' : 'no';
            } elseif (is_string($rawAvail)) {
                $trimmedAvail = strtolower(trim($rawAvail));
                $merges['animal_available'] = $trimmedAvail !== '' ? $trimmedAvail : null;
            }
        }
        if ($this->has('animal_condition') && is_string($this->input('animal_condition'))) {
            $trimmedCond = strtolower(trim($this->input('animal_condition')));
            $merges['animal_condition'] = $trimmedCond !== '' ? $trimmedCond : null;
        }
        if ($this->has('icd_code') && is_string($this->input('icd_code'))) {
            $trimmedIcd = trim($this->input('icd_code'));
            $merges['icd_code'] = $trimmedIcd !== '' ? $trimmedIcd : null;
        }
        if (!empty($merges)) {
            $this->merge($merges);
        }
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $composer = app(EffectiveFieldRuleComposer::class);
        $clinicId = $this->user()?->clinic_id;
        $dynamicRules = $composer->composeTreatmentRecordRules($clinicId, $this->all());

        return array_merge([
            ...ProphylaxisService::orderRules(),
            'patient_id' => 'required|exists:patients,patient_id',
            'queue_id' => 'nullable|exists:queues,queue_id',
            'bite_id' => 'nullable|exists:bite_incidents,bite_id',
            'exposure_category' => 'required|in:I,II,III',
            'treatment_plan' => 'nullable|in:full_pep,single_booster,two_dose_booster,continue_existing_schedule,no_vaccine',

            // Place of Exposure, Animal Assessment & Optional Bite Incident updates from Doctor Form 2
            'place_of_exposure' => 'nullable|string|max:255',
            'bite_place' => 'nullable|string|max:255',
            'animal_type' => 'sometimes|required|in:dog,cat,other',
            'animal_type_other' => 'nullable|required_if:animal_type,other|string|max:255',
            'animal_type_others' => 'nullable|required_if:animal_type,other|string|max:255',
            'animal_status' => 'nullable|in:owned,stray,unknown',
            'animal_available' => 'nullable|in:yes,no,unknown,true,false,1,0',
            'animal_condition' => 'nullable|in:apparently_healthy,healthy,sick,dead,died,unknown',
            'icd_code' => 'nullable|string|max:50',
            'icd10_code' => 'nullable|string|max:50',
            'new_bite_date' => 'nullable|date',
            'new_bite_place' => 'nullable|string|max:255',
            'new_exposure_type' => 'nullable|in:bite,scratch,lick,other',
            'new_exposure_mode' => 'nullable|in:nibbling_uncovered_skin,nibbling_broken_skin,scratch_abrasion,transdermal_bite,handling_ingestion_raw_meat',
            'new_severity' => 'nullable|in:minor,moderate,severe',
            'new_animal_type' => ['nullable', Rule::in(array_keys(BiteIntakeContract::ANIMAL_SPECIES))],
            'new_animal_type_other' => 'nullable|required_if:new_animal_type,other|string|max:255',
            'new_animal_status' => 'nullable|in:owned,stray,unknown',
            'new_animal_available' => 'nullable|boolean',
            'new_site_washed' => 'nullable|boolean',
            'new_body_part' => 'nullable|string|max:255',
            'new_body_part_group' => ['nullable', Rule::in(array_keys(BiteIntakeContract::BODY_PART_GROUPS))],
            'new_body_part_detail' => 'nullable|string|max:255',
            'new_laterality' => 'nullable|in:left,right,bilateral,multiple,not_applicable,unknown',

            // General Consultation Fields (NEW Form 2)
            'consultation_date' => 'nullable|date',
            'consultation_time' => 'nullable|string|max:10',
            'mode_of_transaction' => 'nullable|in:walk-in,visited,referral,online',
            'referred_from' => 'nullable|string|max:255',
            'referred_to' => 'nullable|string|max:255',
            'referred_by' => 'nullable|string|max:255',
            'pertinent_history' => 'nullable|string',
            'reason_for_referral' => 'nullable|string',
            'actions_taken' => 'nullable|string',

            // Transfer Out / Referral Slip Fields (Form 2 & Form 3)
            'transferred_to_facility' => 'nullable|string|max:255',
            'transfer_reason' => 'nullable|string',
            'transfer_date' => 'nullable|date',
            'is_referral' => 'nullable|boolean',
            'complete_referral' => 'nullable|boolean',

            // Vital Signs
            'blood_pressure' => 'nullable|string|max:20',
            'temperature' => 'nullable|string|max:10',
            'height' => 'nullable|string|max:10',
            'weight' => 'nullable|string|max:10',

            // Visit and Consultation Details
            'nature_of_visit' => 'nullable|in:new_consultation,new_admission,follow_up',
            'consultation_types' => 'required|array|min:1',
            'consultation_types.*' => 'string',

            // Clinical Notes
            'chief_complaints' => 'required|string',
            'diagnosis' => 'nullable|string',
            'medication_treatment' => 'nullable|string',
            'treatment_given' => 'nullable|string|max:500',
            'prescribed_vaccine_type' => 'nullable|string|max:100',
            'laboratory_findings' => 'nullable|string',
            'performed_lab_test' => 'nullable|string',

            // Provider Details
            'provider_name' => 'nullable|string|max:255',
            'attending_provider' => 'nullable|string|max:255',

            // Returning Patient Reassessment Decision & Clinical Documentation
            'reassessment_decision' => 'nullable|in:continue,modify,discontinue,no_injection_required',
            'reassessment_notes' => 'nullable|string|max:2000',

            // Outcome
            'outcome' => 'nullable|string|max:100',
        ], $dynamicRules);
    }

    /**
     * Configure the validator instance.
     */
    public function withValidator(\Illuminate\Validation\Validator $validator): void
    {
        $validator->after(function (\Illuminate\Validation\Validator $validator) {
            $category = $this->input('exposure_category');
            $prescribed = trim((string) $this->input('prescribed_vaccine_type', ''));
            $reassessmentDecision = $this->input('reassessment_decision');
            $reassessmentNotes = trim((string) $this->input('reassessment_notes', ''));

            if ($category === 'I' && $prescribed !== '' && strtolower($prescribed) !== 'none') {
                $validator->errors()->add(
                    'prescribed_vaccine_type',
                    'Category I exposures do not require Rabies PEP vaccination. Prescribed PEP vaccine must be empty.'
                );
            }

            if (in_array($reassessmentDecision, ['modify', 'discontinue', 'no_injection_required'], true) && $reassessmentNotes === '') {
                $validator->errors()->add(
                    'reassessment_notes',
                    'Please document the clinical reason when modifying, discontinuing, or determining no injection is required for a previous prescription.'
                );
            }

            $completeReferral = filter_var($this->input('complete_referral'), FILTER_VALIDATE_BOOLEAN);
            $facility = trim((string) ($this->input('transferred_to_facility') ?? $this->input('referred_to') ?? ''));
            if ($completeReferral && empty($facility)) {
                $validator->errors()->add(
                    'transferred_to_facility',
                    'Please specify the receiving hospital or health facility to complete the referral.'
                );
            }
        });
    }

    /**
     * Handle a failed validation attempt.
     */
    protected function failedValidation(\Illuminate\Contracts\Validation\Validator $validator): void
    {
        \Illuminate\Support\Facades\Log::warning('StoreTreatmentRecordRequest validation failed:', [
            'errors' => $validator->errors()->toArray(),
            'payload' => $this->all(),
        ]);

        parent::failedValidation($validator);
    }
}
