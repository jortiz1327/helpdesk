<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** «No usar IA en este ticket»: el agente la apaga para ese ticket y no se vuelve a consultar. Solo se añade. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tickets', fn (Blueprint $t) => $t->boolean('ai_off')->default(false));
    }

    public function down(): void
    {
        Schema::table('tickets', fn (Blueprint $t) => $t->dropColumn('ai_off'));
    }
};
