<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (DB::getDriverName() === 'mysql') {
            if (Schema::hasTable('bite_incident_intakes') && Schema::hasColumn('bite_incident_intakes', 'exposure_type')) {
                DB::statement('ALTER TABLE bite_incident_intakes MODIFY exposure_type VARCHAR(500) NULL');
            }
            if (Schema::hasTable('bite_incident_intakes') && Schema::hasColumn('bite_incident_intakes', 'body_part_exposed')) {
                DB::statement('ALTER TABLE bite_incident_intakes MODIFY body_part_exposed VARCHAR(500) NULL');
            }
        }
    }

    public function down(): void
    {
        // Intentionally left non-destructive so multi-select values are not truncated.
    }
};
