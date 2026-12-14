<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class VaccineTypePreset extends Model
{
    use HasFactory;

    protected $table = 'vaccine_type_presets';

    protected $fillable = [
        'clinic_id',
        'vaccine_name',
        'category',
        'barcode',
        'default_shelf_life_months',
        'default_open_vial_hours',
        'storage_temperature_notes',
        'dosing_regimen_notes',
        'administration_route',
        'is_multidose',
        'doses_per_vial',
        'vial_volume_ml',
        'iu_per_ml',
        'regimen_units_per_patient',
    ];

    protected $casts = [
        'default_shelf_life_months' => 'integer',
        'default_open_vial_hours' => 'integer',
        'is_multidose' => 'boolean',
        'doses_per_vial' => 'integer',
        'vial_volume_ml' => 'decimal:2',
        'iu_per_ml' => 'decimal:2',
        'regimen_units_per_patient' => 'decimal:2',
    ];

    public function clinic()
    {
        return $this->belongsTo(Clinic::class, 'clinic_id', 'id');
    }

    /**
     * Relationship: VaccineTypePreset has many VaccineInventory batches
     */
    public function inventoryBatches()
    {
        return $this->hasMany(VaccineInventory::class, 'vaccine_type', 'vaccine_name');
    }
}
