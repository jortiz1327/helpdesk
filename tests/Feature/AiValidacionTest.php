<?php

namespace Tests\Feature;

use App\Models\Setting;
use App\Models\User;
use App\Services\Ai\AiProvider;
use App\Services\Ai\ValidacionIa;
use App\Services\TicketService;
use App\Services\TokenService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Validación obligatoria: no se resuelve ni se cierra con respuestas de la IA sin valorar. El proveedor es de pega. */
class AiValidacionTest extends TestCase
{
    use RefreshDatabase;

    private FakeAi $fake;
    private int $cat;
    private int $cid;
    private string $token;
    private int $uid;

    protected function setUp(): void
    {
        parent::setUp();
        $this->fake = new FakeAi();
        $this->app->instance(AiProvider::class, $this->fake);
        Setting::put('ai_suggestions_enabled', '1');
        $this->cat = DB::table('ticket_categories')->insertGetId(['key' => 'a', 'name' => 'Soporte', 'color' => '#888', 'position' => 1, 'active' => 1]);
        $this->cid = DB::table('contacts')->insertGetId(['name' => 'Marta', 'email' => 'm@x.com', 'wa_id' => '34600111222']);
        $this->seed(\Database\Seeders\RolesPermissionsSeeder::class);
        $u = User::create(['name' => 'Ana', 'email' => 'ana@x.com', 'password' => bcrypt('x')]);
        $u->assignRole('agente');
        app(\Spatie\Permission\PermissionRegistrar::class)->forgetCachedPermissions();
        DB::table('user_ticket_categories')->insert(['user_id' => $u->id, 'category_id' => $this->cat]);
        $this->uid = $u->id;
        $this->token = TokenService::make($u);
    }

    private function ticket(string $canal = 'email', ?string $hace = null): int
    {
        $at = $hace ? now()->sub($hace) : now();
        $id = DB::table('tickets')->insertGetId([
            'code' => 'TK-' . uniqid(), 'subject' => 'Etiqueta sin conexión', 'status' => 'abierto', 'priority' => 'media',
            'channel' => $canal, 'contact_id' => $this->cid, 'category_id' => $this->cat, 'assigned_to' => $this->uid,
            'opened_at' => $at, 'last_message_at' => $at, 'created_at' => $at, 'updated_at' => $at,
        ]);
        $this->mensaje($id, 'in', 'Mi etiqueta no cambia', $canal, $at);
        return $id;
    }

    private function mensaje(int $ticket, string $dir, string $texto, string $canal = 'email', $at = null): int
    {
        return DB::table('messages')->insertGetId(['contact_id' => $this->cid, 'wa_id' => '', 'ticket_id' => $ticket, 'direction' => $dir,
            'body' => $texto, 'channel' => $canal, 'funcion' => 'soporte', 'created_at' => $at ?? now()]);
    }

    private function api()
    {
        return $this->withHeader('X-App-Token', $this->token);
    }

    private function sugerir(int $tk): ?int
    {
        return $this->api()->getJson("/api/ai_suggestions.php?action=suggest&ticket=$tk")->assertOk()->json('suggestion.id');
    }

    private function estado(int $tk, string $st = 'resuelto')
    {
        return $this->api()->postJson('/api/tickets.php?action=status', ['id' => $tk, 'status' => $st]);
    }

    private function valorar(int $id, string $rating, ?string $motivo = null)
    {
        return $this->api()->postJson('/api/ai_suggestions.php?action=rate', ['id' => $id, 'rating' => $rating, 'reason' => $motivo]);
    }

    public function test_no_se_resuelve_ni_se_cierra_hasta_validar(): void
    {
        $tk = $this->ticket();
        $id = $this->sugerir($tk);

        foreach (['resuelto', 'cerrado'] as $st) {
            $r = $this->estado($tk, $st)->assertStatus(422);
            $this->assertSame($id, $r->json('ai_pending.0.id'));
            $this->assertSame('Mi etiqueta no cambia', $r->json('ai_pending.0.question'));
        }
        $this->assertSame('abierto', DB::table('tickets')->where('id', $tk)->value('status'));
        $this->estado($tk, 'planificado')->assertOk();   // otros estados no se bloquean

        $this->valorar($id, 'na')->assertOk();
        $this->estado($tk)->assertOk();
        $this->assertSame('resuelto', DB::table('tickets')->where('id', $tk)->value('status'));
    }

    public function test_el_listado_lo_marca_como_pendiente_y_filtra_los_mios(): void
    {
        $tk = $this->ticket();
        $this->ticket();   // sin sugerencia
        $id = $this->sugerir($tk);

        $r = $this->api()->getJson('/api/tickets.php?action=list')->assertOk();
        $this->assertSame(1, $r->json('ai_mine'));
        $this->assertSame(1, collect($r->json('tickets'))->firstWhere('id', $tk)['ai_pending']);
        $this->assertSame([$tk], collect($this->api()->getJson('/api/tickets.php?action=list&ai=mine&status=all')->json('tickets'))->pluck('id')->all());

        $this->valorar($id, 'down', 'tema')->assertOk();
        $this->assertSame(0, $this->api()->getJson('/api/tickets.php?action=list')->json('ai_mine'));
    }

    public function test_en_lote_se_saltan_los_pendientes_y_se_dice_cuales(): void
    {
        $con = $this->ticket();
        $sin = $this->ticket();
        $this->sugerir($con);
        $r = $this->api()->postJson('/api/tickets.php?action=bulk', ['ids' => [$con, $sin], 'op' => 'status', 'status' => 'resuelto'])->assertOk();
        $this->assertSame(1, $r->json('affected'));
        $this->assertSame([DB::table('tickets')->where('id', $con)->value('code')], $r->json('sin_validar'));
    }

    public function test_los_cierres_automaticos_no_se_bloquean(): void
    {
        $tk = $this->ticket();
        $this->sugerir($tk);
        $this->assertTrue(app(TicketService::class)->setStatus($tk, 'cerrado', null, false));
    }

    public function test_con_el_asistente_apagado_no_se_exige_nada(): void
    {
        $tk = $this->ticket();
        $this->sugerir($tk);
        Setting::put('ai_suggestions_enabled', '0');
        $this->estado($tk)->assertOk();
    }

    public function test_enviarla_sin_cambios_cuenta_como_bien_y_cambiarla_deja_la_validacion_pendiente(): void
    {
        $tk = $this->ticket();
        $id = $this->sugerir($tk);
        $body = DB::table('ai_suggestions')->where('id', $id)->value('body');

        ValidacionIa::alResponder($tk, '<p>Otra cosa distinta</p>', $this->uid);
        $this->assertCount(1, ValidacionIa::pendientes($tk));

        ValidacionIa::alResponder($tk, '<p>' . nl2br(e($body)) . '</p>', $this->uid);
        $s = DB::table('ai_suggestions')->where('id', $id)->first();
        $this->assertSame('up', $s->rating);
        $this->assertSame(1, (int) $s->rating_auto);
        $this->assertNotNull($s->used_at);
        $this->assertSame([], ValidacionIa::pendientes($tk));
    }

    public function test_regenerar_dentro_del_mismo_turno_exige_solo_la_ultima_y_un_turno_nuevo_suma(): void
    {
        $tk = $this->ticket();
        $this->sugerir($tk);
        $this->mensaje($tk, 'in', 'Y la otra tampoco');
        $segunda = $this->sugerir($tk);
        $this->assertSame([$segunda], array_column(ValidacionIa::pendientes($tk), 'id'));

        $this->mensaje($tk, 'out', 'Pruebe a reiniciar');
        $this->mensaje($tk, 'in', 'Sigue igual');
        $tercera = $this->sugerir($tk);
        $this->assertSame([$segunda, $tercera], array_column(ValidacionIa::pendientes($tk), 'id'));
    }

    public function test_whatsapp_con_la_ventana_cerrada_no_genera_nada(): void
    {
        $tk = $this->ticket('whatsapp', '30 hours');
        $r = $this->api()->getJson("/api/ai_suggestions.php?action=suggest&ticket=$tk")->assertOk();
        $this->assertNull($r->json('suggestion'));
        $this->assertTrue($r->json('wa_closed'));
        $this->assertSame(0, $this->fake->llamadas);

        $abierto = $this->ticket('whatsapp');
        $this->assertNotNull($this->sugerir($abierto));
    }

    public function test_las_alertas_cron_no_exigen_validacion(): void
    {
        $tk = $this->ticket('cron');
        $this->sugerir($tk);
        $this->assertSame([], ValidacionIa::pendientes($tk));
    }

    public function test_con_la_ia_apagada_en_el_ticket_no_se_consulta(): void
    {
        $tk = $this->ticket();
        $this->api()->postJson('/api/ai_suggestions.php?action=ticket_off', ['ticket' => $tk, 'off' => true])->assertOk();
        $this->assertNull($this->sugerir($tk));
        $this->assertSame(0, $this->fake->llamadas);
        $this->assertTrue($this->api()->getJson("/api/tickets.php?action=detail&id=$tk")->assertOk()->json('ai_off'));

        $this->api()->postJson('/api/ai_suggestions.php?action=ticket_off', ['ticket' => $tk, 'off' => false])->assertOk();
        $this->assertNotNull($this->sugerir($tk));
    }

    public function test_lo_marcado_como_mal_en_el_ticket_anula_la_decision_fija_y_llega_a_la_ia(): void
    {
        $tk = $this->ticket();
        $id = $this->sugerir($tk);   // sin correo verificable: el código fija «pedir hotel y correo»
        $this->assertStringContainsString('DECISIÓN YA TOMADA', $this->fake->ultimoSistema);

        $this->api()->postJson('/api/ai_suggestions.php?action=rate', ['id' => $id, 'rating' => 'down', 'correction' => 'Ya dijo su establecimiento, no se lo vuelvas a pedir'])->assertOk();
        $this->api()->postJson('/api/ai_suggestions.php?action=regenerate', ['ticket' => $tk])->assertOk();
        $this->assertStringNotContainsString('DECISIÓN YA TOMADA', $this->fake->ultimoSistema);
        $this->assertStringContainsString('HA MARCADO COMO MAL', $this->fake->ultimoSistema);
        $this->assertStringContainsString('no se lo vuelvas a pedir', $this->fake->ultimoSistema);
    }

    public function test_un_clic_no_desbloquea_las_derivaciones_obligatorias(): void
    {
        $solo = fn (string $motivo, string $texto = '') => [['body' => 'x', 'correccion' => $texto, 'motivo' => $motivo]];
        $this->assertTrue(\App\Services\Ai\AiSuggestionService::anulaDecision('pedir_datos', $solo('dato')));
        $this->assertFalse(\App\Services\Ai\AiSuggestionService::anulaDecision('pedir_datos', $solo('tono')));
        $this->assertFalse(\App\Services\Ai\AiSuggestionService::anulaDecision('derivar', $solo('inventa')));
        $this->assertTrue(\App\Services\Ai\AiSuggestionService::anulaDecision('derivar', $solo('responder', 'Esto se contesta así')));
    }

    public function test_la_tienda_se_reconoce_aunque_lo_dijera_en_un_mensaje_anterior(): void
    {
        $d = \App\Services\Ai\AiSuggestionService::decidir('que hay que hacer', [['role' => 'user', 'text' => 'Soy de la Carnicería Pepe'], ['role' => 'user', 'text' => 'que hay que hacer']], null, false);
        $this->assertSame('derivar', $d['decision']);
    }

    public function test_si_el_equipo_ya_contesta_no_se_vuelve_a_pedir_datos_y_se_continua_el_hilo(): void
    {
        $tk = $this->ticket();
        $this->sugerir($tk);
        $this->assertStringNotContainsString('CONVERSACIÓN EN CURSO', $this->fake->ultimoSistema);

        $m = $this->mensaje($tk, 'out', '¿Me dice la referencia?');
        DB::table('messages')->where('id', $m)->update(['author_user_id' => $this->uid, 'created_at' => now()->subMinutes(20)]);
        $this->mensaje($tk, 'in', '000281');
        $this->sugerir($tk);
        $this->assertStringContainsString('CONVERSACIÓN EN CURSO', $this->fake->ultimoSistema);
        $this->assertStringNotContainsString('DECISIÓN YA TOMADA', $this->fake->ultimoSistema);
    }

    public function test_en_curso_las_derivaciones_obligatorias_siguen(): void
    {
        $d = \App\Services\Ai\AiSuggestionService::decidir('el plato lleva mal los alergenos', [], null, false, false, [], false, true);
        $this->assertSame('derivar', $d['decision']);
        $this->assertNull(\App\Services\Ai\AiSuggestionService::decidir('soy de una carniceria, que hago', [], null, false, false, [], false, true));
    }

    public function test_en_curso_una_respuesta_que_solo_deriva_se_descarta_sin_reintentar(): void
    {
        $tk = $this->ticket();
        $m = $this->mensaje($tk, 'out', '¿Me dice la referencia?');
        DB::table('messages')->where('id', $m)->update(['author_user_id' => $this->uid, 'created_at' => now()->subMinutes(20)]);
        $this->mensaje($tk, 'in', '000281');
        $this->fake->respuesta = 'Gracias por su mensaje. Hemos registrado la incidencia y el equipo la revisará.';
        $id = $this->sugerir($tk);
        $this->assertSame(1, $this->fake->llamadas);
        $this->assertSame('abstained', DB::table('ai_suggestions')->where('id', $id)->value('status'));
    }

    /** Ticket donde el equipo ya contestó $equipo y el cliente responde $cliente. */
    private function enCurso(string $equipo, string $cliente, array $extra = []): int
    {
        $tk = $this->ticket();
        $m = $this->mensaje($tk, 'out', $equipo);
        DB::table('messages')->where('id', $m)->update(['author_user_id' => $this->uid, 'created_at' => now()->subMinutes(20)]);
        $m = $this->mensaje($tk, 'in', $cliente);
        if ($extra) {
            DB::table('messages')->where('id', $m)->update($extra);
        }
        return $tk;
    }

    public function test_ante_un_gracias_o_un_espera_no_se_propone_nada_ni_se_pide_validar(): void
    {
        foreach (['ok gracias', 'Espera', 'Un momento, por favor'] as $texto) {
            $tk = $this->enCurso('Ya está corregido.', $texto);
            $s = $this->api()->getJson("/api/ai_suggestions.php?action=suggest&ticket=$tk")->assertOk()->json('suggestion');
            $this->assertSame('abstained', $s['status'], $texto);
            $this->assertNotEmpty($s['sources']['silencio'], $texto);
            $this->assertSame([], ValidacionIa::pendientes($tk));
        }
        $this->assertSame(0, $this->fake->llamadas);

        // El agente la puede pedir igualmente.
        $this->api()->postJson("/api/ai_suggestions.php?action=regenerate&ticket=$tk")->assertOk();
        $this->assertSame(1, $this->fake->llamadas);
    }

    public function test_un_ok_que_contesta_a_una_pregunta_o_trae_foto_si_se_atiende(): void
    {
        $this->sugerir($this->enCurso('¿Le va bien mañana a las 10?', 'ok'));
        $this->sugerir($this->enCurso('Envíenos una foto.', 'ok', ['type' => 'image']));
        $this->assertSame(2, $this->fake->llamadas);
    }

    public function test_una_foto_o_un_video_sin_texto_no_se_toma_por_un_audio(): void
    {
        $S = \App\Services\Ai\AiSuggestionService::class;
        $conv = new \ReflectionMethod($S, 'conversacion');
        foreach ([['image', null, '[foto]'], ['image', '', '[foto]'], ['video', '', '[vídeo]'], ['document', null, '[documento]']] as [$tipo, $cuerpo, $marca]) {
            $tk = $this->enCurso('¿Me envía una foto?', 'x');
            $m = DB::table('messages')->where('ticket_id', $tk)->where('direction', 'in')->orderByDesc('id')->first();
            DB::table('messages')->where('id', $m->id)->update(['type' => 'audio', 'body' => '']);   // primero un audio…
            $this->assertTrue($S::soloAudios($conv->invoke(app($S), $tk)));
            $foto = (array) $m;
            unset($foto['id']);
            DB::table('messages')->insert(['type' => $tipo, 'body' => $cuerpo] + $foto);                // …y después la foto
            $c = $conv->invoke(app($S), $tk);
            $this->assertSame($marca, end($c)['text']);
            $this->assertFalse($S::soloAudios($c));
            $antes = $this->fake->llamadas;
            $id = $this->sugerir($tk);
            $this->assertNotNull($id);
            $this->assertSame($antes + 1, $this->fake->llamadas);   // se consulta a la IA: no sale el texto fijo de los audios
            $this->assertStringNotContainsString('escuchar este audio', (string) DB::table('ai_suggestions')->where('id', $id)->value('body'));
        }
    }

    public function test_el_gasto_usa_la_tarifa_de_haiku_5_5(): void
    {
        $tk = $this->enCurso('¿Me envía una foto?', 'x');
        DB::table('ai_suggestions')->insert(['ticket_id' => $tk, 'status' => 'ready', 'model' => 'claude-haiku-5-5', 'input_tokens' => 10_000_000, 'output_tokens' => 1_000_000, 'created_at' => now(), 'updated_at' => now()]);
        $this->assertEqualsWithDelta(1.50, app(\App\Services\Ai\AiSuggestionService::class)->presupuesto()['spent'], 0.001);
    }

    public function test_en_un_chat_en_directo_no_salta_sola_pero_se_puede_pedir(): void
    {
        $tk = $this->enCurso('Ya está hecho, compruébelo.', 'No me cambia');
        DB::table('messages')->where('ticket_id', $tk)->where('direction', 'out')->update(['created_at' => now()->subMinutes(3)]);
        $s = $this->api()->getJson("/api/ai_suggestions.php?action=suggest&ticket=$tk")->assertOk()->json('suggestion');
        $this->assertSame(['abstained', 'directo'], [$s['status'], $s['sources']['silencio_tipo']]);
        $this->assertSame(0, $this->fake->llamadas);
        $this->assertSame([], ValidacionIa::pendientes($tk));
        $this->assertSame(0, app(\App\Services\Ai\AiSuggestionService::class)->panel()['stats']['abstained']);

        $this->api()->postJson("/api/ai_suggestions.php?action=regenerate&ticket=$tk")->assertOk();
        $this->assertSame(1, $this->fake->llamadas);
        $this->assertCount(1, ValidacionIa::pendientes($tk));

        // Pasados los 5 minutos vuelve a salir sola.
        $this->sugerir($this->enCurso('Ya está hecho, compruébelo.', 'No me cambia'));
        $this->assertSame(2, $this->fake->llamadas);
    }

    public function test_los_temas_de_web_o_hackeos_los_lleva_una_persona(): void
    {
        $S = \App\Services\Ai\AiSuggestionService::class;
        $u = fn (string $t) => [['role' => 'user', 'text' => $t]];
        $this->assertSame('web', $S::motivoDeSilencio('Error', $u('Nos han hackeado la página'), false)[0]);
        $this->assertSame('web', $S::motivoDeSilencio('Hosting caído', $u('No carga'), true)[0]);
        $this->assertNull($S::motivoDeSilencio('Etiquetas', $u('No me cambia el menú'), false));
        $this->assertNull($S::motivoDeSilencio('Etiquetas', $u('gracias'), false));
        // Un «?» suelto es una pregunta sin atender: nunca se calla.
        $hilo = fn (string ...$x) => array_merge($u('hola'), [['role' => 'assistant', 'text' => 'Ya está vinculada.']], ...array_map($u, $x));
        foreach ([['?'], ['???'], ['ok?'], ['?', 'gracias']] as $x) {
            $this->assertNull($S::motivoDeSilencio('Etiquetas', $hilo(...$x), true), implode(' ', $x));
        }
        $this->assertSame('acuse', $S::motivoDeSilencio('Etiquetas', $hilo('ok', '👍'), true)[0]);
    }

    public function test_una_propuesta_que_corrige_al_equipo_se_descarta(): void
    {
        $S = \App\Services\Ai\AiSuggestionService::class;
        $this->assertFalse($S::desmienteAlEquipo('Disculpe la confusión, tiene razón: son palas de pádel.'));
        $this->fake->respuesta = 'Le corrijo lo que le indiqué antes: la rueda sí se puede clonar.';
        $id = $this->sugerir($this->enCurso('Una rueda no se puede clonar.', 'Entonces cómo la paso al otro buffet'));
        $this->assertSame('abstained', DB::table('ai_suggestions')->where('id', $id)->value('status'));
        $this->assertStringContainsString('NUNCA corrijas', $this->fake->ultimoSistema);
        $this->assertStringContainsString('NO pidas el nombre del establecimiento ni el correo', $this->fake->ultimoSistema);
        // Con el equipo contestando, ninguna regla ordena verificar; en el primer contacto, sí.
        $verificar = ['VERIFICAR PRIMERO', 'primero se verifica su correo', 'NO des pasos ni derives todavía', 'SOLO el nombre del establecimiento', 'pide solo el correo y luego explica'];
        foreach ($verificar as $orden) {
            $this->assertStringNotContainsString($orden, $this->fake->ultimoSistema);
        }
        $this->sugerir($this->ticket());
        foreach ($verificar as $orden) {
            $this->assertStringContainsString($orden, $this->fake->ultimoSistema);
        }
    }

    private function otraCategoria(): int
    {
        return DB::table('ticket_categories')->insertGetId(['key' => 'g', 'name' => 'Garantías', 'color' => '#888', 'position' => 2, 'active' => 1]);
    }

    public function test_fuera_de_soporte_la_ia_no_se_usa_ni_se_pide_validar(): void
    {
        $otra = $this->otraCategoria();
        $tk = $this->ticket();
        DB::table('tickets')->where('id', $tk)->update(['category_id' => $otra]);
        DB::table('user_ticket_categories')->insert(['user_id' => $this->uid, 'category_id' => $otra]);
        $this->assertNull($this->sugerir($tk));
        $this->assertSame(0, $this->fake->llamadas);
        $this->assertFalse($this->api()->getJson("/api/tickets.php?action=detail&id=$tk")->assertOk()->json('ai_soporte'));

        // Sin categoría tampoco: solo Soporte.
        DB::table('tickets')->where('id', $tk)->update(['category_id' => null]);
        $this->assertNull($this->sugerir($tk));
        $this->assertSame(0, $this->fake->llamadas);
    }

    public function test_pendientes_de_un_ticket_que_ya_no_es_soporte_no_bloquean(): void
    {
        $tk = $this->ticket();
        $this->sugerir($tk);
        $this->assertCount(1, ValidacionIa::pendientes($tk));
        DB::table('tickets')->where('id', $tk)->update(['category_id' => $this->otraCategoria()]);   // antiguas, de antes de la norma
        $this->assertSame([], ValidacionIa::pendientes($tk));
        $this->estado($tk)->assertOk();
    }

    public function test_pasar_de_soporte_a_otra_categoria_exige_validar_todo(): void
    {
        $otra = $this->otraCategoria();
        $tk = $this->ticket();
        $id = $this->sugerir($tk);
        $r = $this->api()->postJson('/api/tickets.php?action=category', ['id' => $tk, 'category_id' => $otra])->assertStatus(422);
        $this->assertSame($id, $r->json('ai_pending.0.id'));
        $this->assertSame($this->cat, (int) DB::table('tickets')->where('id', $tk)->value('category_id'));

        // Quitar la categoría también es salir de Soporte.
        $this->api()->postJson('/api/tickets.php?action=category', ['id' => $tk, 'category_id' => null])->assertStatus(422);

        // En lote: no cambia y se avisa.
        $b = $this->api()->postJson('/api/tickets.php?action=bulk', ['ids' => [$tk], 'op' => 'category', 'category_id' => $otra])->assertOk();
        $this->assertSame(0, $b->json('affected'));
        $this->assertCount(1, $b->json('sin_validar'));

        // Validada la respuesta, ya se puede.
        $this->api()->postJson('/api/ai_suggestions.php?action=rate', ['id' => $id, 'rating' => 'up'])->assertOk();
        $this->api()->postJson('/api/tickets.php?action=category', ['id' => $tk, 'category_id' => $otra])->assertOk();
        $this->assertSame($otra, (int) DB::table('tickets')->where('id', $tk)->value('category_id'));
    }
}
