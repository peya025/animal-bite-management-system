<?php

namespace App\Http\Requests\Clinical;

use Illuminate\Foundation\Http\FormRequest;

class RegisterExposureRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        if (!$this->has('bite_place') && $this->has('place_of_exposure')) {
            $this->merge(['bite_place' => $this->input('place_of_exposure')]);
        }
    }

    public function rules(): array
    {
        $mode = strtolower((string)($this->input('mode_of_transaction') ?? ($this->input('reg_mode_of_transaction') ?? '')));
        $isReferral = $mode === 'referral';

        return [
            ...\App\Support\RegistrationAnimal::rules(),
            'patient_id' => 'required|exists:patients,patient_id',
            'bite_date' => 'required|date|before_or_equal:today',
            'bite_place' => 'nullable|string|max:255',
            'place_of_exposure' => 'nullable|string|max:255',
            'site_washed' => 'nullable|boolean',
            'exposure_type' => 'nullable|in:bite,scratch,lick,other',
            'severity' => 'nullable|in:minor,moderate,severe',
            'animal_captured' => 'nullable|boolean',
            'animal_observation_status' => 'nullable|in:healthy,sick,died,unknown',
            'site_number' => 'nullable|string|max:255',
            'wound_description' => 'nullable|string',
            'remarks' => 'nullable|string',

            // Consultation Details & Vitals
            'consultation_date' => 'nullable|date',
            'consultation_time' => 'nullable|string|max:20',
            'blood_pressure' => 'nullable|string|max:20',
            'temperature' => 'nullable|string|max:10',
            'height' => 'nullable|string|max:10',
            'weight' => 'nullable|string|max:10',
            'attending_provider' => $isReferral ? 'required_without:reg_attending_provider|string|max:255' : 'nullable|string|max:255',
            'referred_by' => 'nullable|string|max:255',
            'reg_date_of_consultation' => 'nullable|date',
            'reg_consultation_time' => 'nullable|string|max:20',
            'reg_blood_pressure' => 'nullable|string|max:20',
            'reg_temperature' => 'nullable|string|max:10',
            'reg_height' => 'nullable|string|max:10',
            'reg_weight' => 'nullable|string|max:10',
            'reg_attending_provider' => $isReferral ? 'required_without:attending_provider|string|max:255' : 'nullable|string|max:255',
            'reg_referred_by' => 'nullable|string|max:255',
            'nature_of_visit' => 'nullable|in:new_consultation,new_admission,follow_up',
            'reg_nature_of_visit' => 'nullable|in:new_consultation,new_admission,follow_up',
        ];
    }
}
