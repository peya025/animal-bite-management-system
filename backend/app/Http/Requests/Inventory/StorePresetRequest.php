<?php

namespace App\Http\Requests\Inventory;

use App\Models\VaccineTypePreset;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StorePresetRequest extends FormRequest
{
    public function authorize(): bool { return true; }

    protected function prepareForValidation(): void
    {
        if ($this->has('barcode')) {
            $trimmed = trim((string) $this->input('barcode'));
            $this->merge(['barcode' => $trimmed === '' ? null : $trimmed]);
        }
    }

    public function rules(): array
    {
        $clinicId    = $this->user()?->clinic_id;
        $maxHours    = config('inventory.open_vial_max_hours', 8);
        $isMultidose = $this->boolean('is_multidose', false);

        $existingPresetId = null;
        if ($clinicId && $this->filled('vaccine_name')) {
            $existingPresetId = VaccineTypePreset::where('clinic_id', $clinicId)
                ->where('vaccine_name', trim((string) $this->input('vaccine_name')))
                ->value('id');
        }

        $barcodeUnique = Rule::unique('vaccine_type_presets', 'barcode')
            ->where(fn ($q) => $q->where('clinic_id', $clinicId));
        if ($existingPresetId) {
            $barcodeUnique = $barcodeUnique->ignore($existingPresetId);
        }

        $rules = [
            'vaccine_name'               => 'required|string|max:255',
            'category'                   => 'nullable|string|max:100',
            'barcode'                    => ['nullable', 'string', 'max:64', $barcodeUnique],
            'default_shelf_life_months'  => 'nullable|integer|min:1',
            'storage_temperature_notes'  => 'nullable|string|max:500',
            'dosing_regimen_notes'       => 'nullable|string|max:1000',
            'administration_route'       => 'nullable|string|max:150',
            'is_multidose'               => 'nullable|boolean',
            'vial_volume_ml'             => 'nullable|numeric|min:0.05|max:500',
            'iu_per_ml'                  => 'nullable|numeric|min:1|max:10000',
            'regimen_units_per_patient'  => 'nullable|numeric|min:0.1|max:999.99',
            'default_open_vial_hours'    => 'required|integer|min:1|max:' . $maxHours,
        ];

        $rules['doses_per_vial'] = $isMultidose
            ? 'required|integer|min:1|max:100'
            : 'nullable|integer';

        return $rules;
    }

    public function messages(): array
    {
        return [
            'barcode.unique' => 'This product barcode is already assigned to another vaccine type in your clinic.',
        ];
    }
}
