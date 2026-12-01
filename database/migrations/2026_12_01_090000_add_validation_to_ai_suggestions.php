<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Validación obligatoria: cada sugerencia lista debe quedar valorada (Bien / Mal / No aplicaba) antes de
 * resolver el ticket. `needs_validation` empieza en 0: las sugerencias anteriores no bloquean nada.
 * `rating_auto` marca el «Bien» puesto solo porque el agente la envió sin cambios. Solo se añade.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('ai_suggestions', function (Blueprint $t) {
            $t->boolean('needs_validation')->default(false)->after('rating');
            $t->boolean('rating_auto')->default(false)->after('needs_validation');
            $t->index(['needs_validation', 'rating', 'ticket_id'], 'ai_sug_pendientes');
        });
    }

    public function down(): void
    {
        Schema::table('ai_suggestions', function (Blueprint $t) {
            $t->dropIndex('ai_sug_pendientes');
            $t->dropColumn(['needs_validation', 'rating_auto']);
        });
    }
};
