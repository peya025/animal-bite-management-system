<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('vaccine_type_presets')) {
            Schema::table('vaccine_type_presets', function (Blueprint $table) {
                if (! Schema::hasColumn('vaccine_type_presets', 'vial_volume_ml')) {
                    $table->decimal('vial_volume_ml', 8, 2)->nullable()->after('doses_per_vial');
                }
                if (! Schema::hasColumn('vaccine_type_presets', 'iu_per_ml')) {
                    $table->decimal('iu_per_ml', 10, 2)->nullable()->after('vial_volume_ml');
                }
            });
        }

        if (Schema::hasTable('vaccine_vial_wastages')) {
            Schema::table('vaccine_vial_wastages', function (Blueprint $table) {
                if (Schema::hasColumn('vaccine_vial_wastages', 'vial_id')) {
                    $table->unsignedBigInteger('vial_id')->nullable()->change();
                }
                if (! Schema::hasColumn('vaccine_vial_wastages', 'wasted_ml')) {
                    $table->decimal('wasted_ml', 8, 2)->nullable()->after('portions_discarded');
                }
                if (! Schema::hasColumn('vaccine_vial_wastages', 'wasted_iu')) {
                    $table->decimal('wasted_iu', 10, 2)->nullable()->after('wasted_ml');
                }
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('vaccine_type_presets')) {
            Schema::table('vaccine_type_presets', function (Blueprint $table) {
                if (Schema::hasColumn('vaccine_type_presets', 'iu_per_ml')) {
                    $table->dropColumn('iu_per_ml');
                }
                if (Schema::hasColumn('vaccine_type_presets', 'vial_volume_ml')) {
                    $table->dropColumn('vial_volume_ml');
                }
            });
        }

        if (Schema::hasTable('vaccine_vial_wastages')) {
            Schema::table('vaccine_vial_wastages', function (Blueprint $table) {
                if (Schema::hasColumn('vaccine_vial_wastages', 'wasted_iu')) {
                    $table->dropColumn('wasted_iu');
                }
                if (Schema::hasColumn('vaccine_vial_wastages', 'wasted_ml')) {
                    $table->dropColumn('wasted_ml');
                }
            });
        }
    }
};
