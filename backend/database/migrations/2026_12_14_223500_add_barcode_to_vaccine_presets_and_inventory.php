<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('vaccine_type_presets') && !Schema::hasColumn('vaccine_type_presets', 'barcode')) {
            Schema::table('vaccine_type_presets', function (Blueprint $table) {
                $table->string('barcode', 64)->nullable()->after('category');
                $table->unique(['clinic_id', 'barcode'], 'uniq_preset_clinic_barcode');
            });
        }

        if (Schema::hasTable('vaccine_inventory') && !Schema::hasColumn('vaccine_inventory', 'barcode')) {
            Schema::table('vaccine_inventory', function (Blueprint $table) {
                $table->string('barcode', 128)->nullable()->after('batch_number');
                $table->index(['clinic_id', 'barcode'], 'idx_inventory_clinic_barcode');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('vaccine_inventory') && Schema::hasColumn('vaccine_inventory', 'barcode')) {
            Schema::table('vaccine_inventory', function (Blueprint $table) {
                $table->dropIndex('idx_inventory_clinic_barcode');
                $table->dropColumn('barcode');
            });
        }

        if (Schema::hasTable('vaccine_type_presets') && Schema::hasColumn('vaccine_type_presets', 'barcode')) {
            Schema::table('vaccine_type_presets', function (Blueprint $table) {
                $table->dropUnique('uniq_preset_clinic_barcode');
                $table->dropColumn('barcode');
            });
        }
    }
};
