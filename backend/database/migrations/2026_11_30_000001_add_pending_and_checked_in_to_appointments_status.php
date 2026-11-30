<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasColumn('appointments', 'status') && DB::getDriverName() === 'mysql') {
            DB::statement("ALTER TABLE `appointments` MODIFY `status` ENUM('pending', 'scheduled', 'confirmed', 'checked_in', 'completed', 'missed', 'cancelled', 'no_show') NOT NULL DEFAULT 'scheduled'");
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('appointments', 'status') && DB::getDriverName() === 'mysql') {
            DB::statement("ALTER TABLE `appointments` MODIFY `status` ENUM('scheduled', 'confirmed', 'completed', 'missed', 'cancelled', 'no_show') NOT NULL DEFAULT 'scheduled'");
        }
    }
};
