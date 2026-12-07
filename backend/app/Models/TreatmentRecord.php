<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class TreatmentRecord extends Model
{
    use HasFactory;

    public const LOCAL_RECEIVING_FACILITY = 'Tagoloan Rural Health Unit (RHU) / ABTC';

    public static function isLocalReceivingFacility(?string $destination): bool
    {
        $destination = trim((string) $destination);

        return $destination !== '' && strcasecmp($destination, self::LOCAL_RECEIVING_FACILITY) === 0;
    }

    public static function isExternalReferralDestination(?string $destination): bool
    {
        $destination = trim((string) $destination);

        return $destination !== '' && strcasecmp($destination, self::LOCAL_RECEIVING_FACILITY) !== 0;
    }

    /**
     * Determine whether this consultation record represents an outgoing transfer/referral
     * to an external facility (excluding inbound referrals to this local clinic).
     */
    public function isOutgoingReferral(): bool
    {
        $hasExternalDestination = self::isExternalReferralDestination($this->referred_to);
        $hasLocalDestination = self::isLocalReceivingFacility($this->referred_to);
        $hasExplicitTransferAction = !empty($this->actions_taken)
            && str_contains(strtolower((string) $this->actions_taken), 'transferred/referred');

        if ($hasExternalDestination || $hasExplicitTransferAction) {
            return true;
        }

        if ($this->outcome === 'Transferred/Referred') {
            return !$hasLocalDestination;
        }

        return false;
    }

    protected $table = 'treatment_records';
    protected $primaryKey = 'treatment_id';

    protected $fillable = [
        'clinic_id',
        'patient_id',
        'bite_id',
        'appointment_id',
        'inventory_id',
        'vial_id',
        'vial_portion_number',
        'inventory_units_used',
        'protocol_type',
        'dose_number',
        'scheduled_date',
        'treatment_date',
        'route',
        'injection_site',
        'dosage_ml',
        'vaccine_brand',
        'vaccine_generic',
        'batch_no',
        'expiration_date',
        'tt_status',
        'medication_given',
        'administered_by',
        'administered_at',
        'adverse_reaction',
        'remarks',
        'administration_notes',
        'cost_recovery',
        'signature',
        'signed_at',
        'outcome',
        'status',
        'voided_at',
        'voided_by',
        'void_reason',
        'is_external',
        'external_facility_name',
        'scheduled_by',
        // General Consultation Fields
        'mode_of_transaction',
        'referred_from',
        'referred_to',
        'pertinent_history',
        'reason_for_referral',
        'actions_taken',
        'consultation_date',
        'consultation_time',
        'blood_pressure',
        'temperature',
        'height',
        'weight',
        'nature_of_visit',
        'consultation_types',
        'chief_complaints',
        'diagnosis',
        'medication_treatment',
        'prescribed_vaccine_type',
        'prophylaxis_orders',
        'dose_iu',
        'provider_name',
        'laboratory_findings',
        'performed_lab_test',
        'attending_provider',
        'referred_by',
    ];

    protected $casts = [
        'prophylaxis_orders' => 'array',
        'dose_iu' => 'decimal:2',
        'dose_number' => 'integer',
        'vial_portion_number' => 'integer',
        'inventory_units_used' => 'integer',
        'scheduled_date' => 'date:Y-m-d',
        'treatment_date' => 'date:Y-m-d',
        'expiration_date' => 'date:Y-m-d',
        'administered_at' => 'datetime',
        'signed_at' => 'datetime',
        'voided_at' => 'datetime',
        'dosage_ml' => 'decimal:2',
        'consultation_date' => 'date:Y-m-d',
        'consultation_types' => 'array', // Cast JSON to array
        'administration_notes' => \App\Casts\LegacyCompatibleEncrypted::class,
    ];

    /**
     * Relationship: TreatmentRecord belongs to Clinic
     */
    public function clinic()
    {
        return $this->belongsTo(Clinic::class, 'clinic_id', 'id');
    }

    /**
     * Relationship: TreatmentRecord belongs to Patient
     */
    public function patient()
    {
        return $this->belongsTo(Patient::class, 'patient_id', 'patient_id');
    }

    /**
     * Relationship: TreatmentRecord belongs to BiteIncident
     */
    public function biteIncident()
    {
        return $this->belongsTo(BiteIncident::class, 'bite_id', 'bite_id');
    }

    /**
     * Relationship: TreatmentRecord belongs to Appointment
     */
    public function appointment()
    {
        return $this->belongsTo(Appointment::class, 'appointment_id', 'appointment_id');
    }

    /**
     * Relationship: TreatmentRecord belongs to VaccineInventory
     */
    public function inventory()
    {
        return $this->belongsTo(VaccineInventory::class, 'inventory_id', 'inventory_id');
    }

    /**
     * Relationship: TreatmentRecord belongs to VaccineVial
     */
    public function vial()
    {
        return $this->belongsTo(VaccineVial::class, 'vial_id', 'vial_id');
    }

    /**
     * Booted method enforcing domain immutability
     */
    protected static function booted()
    {
        static::updating(function ($record) {
            if ($record->getRawOriginal('status') === 'completed' && $record->isDirty(['signature', 'signed_at'])) {
                throw new \DomainException('Completed record signatures are immutable.');
            }
            if ($record->getRawOriginal('administered_by') !== null && $record->isDirty('administered_by')) {
                throw new \DomainException('administered_by is immutable on treatment records.');
            }
        });
    }

    public function getSignaturePathAttribute()
    {
        return $this->signature;
    }

    /**
     * Scope to live (non-voided) records
     */
    public function scopeLive($query)
    {
        return $query->whereNull('voided_at');
    }

    /**
     * Relationship: TreatmentRecord belongs to User (administered_by)
     */
    public function administeredBy()
    {
        return $this->belongsTo(User::class, 'administered_by', 'id');
    }

    /**
     * Relationship: TreatmentRecord belongs to User (voided_by)
     */
    public function voidedBy()
    {
        return $this->belongsTo(User::class, 'voided_by', 'id');
    }

    /**
     * Relationship: TreatmentRecord belongs to User (scheduled_by)
     */
    public function scheduledBy()
    {
        return $this->belongsTo(User::class, 'scheduled_by', 'id');
    }
}
