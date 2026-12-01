<?php

namespace Tests\Feature;

use App\Models\Setting;
use App\Services\SoporteWhatsApp;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** TK-2611-0195: la clienta corrigió «Soy M José de Villa del» y la corrección no llegaba al ticket. */
class WhatsAppEditadoTest extends TestCase
{
    use RefreshDatabase;

    private const CLIENTE = '34600111444';

    protected function setUp(): void
    {
        parent::setUp();
        Setting::put('wa_soporte_tickets', '1');
    }

    private function envia(array $msg, string $campo = 'messages'): int
    {
        $msg += $campo === 'messages' ? ['from' => self::CLIENTE] : ['to' => self::CLIENTE];
        $value = [$campo === 'messages' ? 'messages' : 'message_echoes' => [$msg]];
        return app(SoporteWhatsApp::class)->procesar($campo, $value);
    }

    private function texto(string $id, string $body, int $ts): array
    {
        return ['id' => $id, 'timestamp' => (string) $ts, 'type' => 'text', 'text' => ['body' => $body]];
    }

    private function edicion(string $id, string $original, string $body, int $ts): array
    {
        return ['id' => $id, 'timestamp' => (string) $ts, 'type' => 'edit',
            'edit' => ['original_message_id' => $original, 'message' => ['type' => 'text', 'text' => ['body' => $body]]]];
    }

    public function test_la_edicion_cambia_el_mensaje_original_sin_crear_otro(): void
    {
        $t = now()->timestamp;
        $this->envia($this->texto('w1', 'Soy M José de Villa del', $t));
        $this->assertSame(1, $this->envia($this->edicion('e1', 'w1', 'Soy M José de Villa del Mar', $t + 6)));

        $this->assertSame(1, DB::table('messages')->count());
        $m = DB::table('messages')->where('wamid', 'w1')->first();
        $this->assertSame('Soy M José de Villa del Mar', $m->body);
        $this->assertSame('Soy M José de Villa del', json_decode($m->payload, true)['_editado']['antes']);
    }

    public function test_varias_ediciones_conservan_el_primer_texto_y_las_viejas_no_pisan(): void
    {
        $t = now()->timestamp;
        $this->envia($this->texto('w1', 'uno', $t));
        $this->envia($this->edicion('e2', 'w1', 'tres', $t + 20));
        $this->assertSame(0, $this->envia($this->edicion('e1', 'w1', 'dos', $t + 10)));   // llega tarde
        $this->assertSame(0, $this->envia($this->edicion('e2', 'w1', 'tres', $t + 20)));  // reintento de Meta

        $m = DB::table('messages')->where('wamid', 'w1')->first();
        $this->assertSame('tres', $m->body);
        $this->assertSame('uno', json_decode($m->payload, true)['_editado']['antes']);
    }

    public function test_lo_editado_desde_el_movil_tambien_y_un_cliente_no_cambia_lo_nuestro(): void
    {
        $t = now()->timestamp;
        $this->envia($this->texto('w1', 'Hola', $t));
        $this->envia($this->texto('w2', 'Como prefiera', $t + 5), 'smb_message_echoes');

        $this->assertSame(0, $this->envia($this->edicion('x', 'w2', 'cambiado por otro', $t + 8)));
        $this->envia($this->edicion('e', 'w2', 'Como prefieras*', $t + 9), 'smb_message_echoes');
        $this->assertSame('Como prefieras*', DB::table('messages')->where('wamid', 'w2')->value('body'));
        $this->assertStringContainsString('"_via":"movil"', DB::table('messages')->where('wamid', 'w2')->value('payload'));
    }

    public function test_editar_un_mensaje_que_no_tenemos_no_crea_nada(): void
    {
        $this->assertSame(0, $this->envia($this->edicion('e', 'no_existe', 'hola', now()->timestamp)));
        $this->assertSame(0, DB::table('messages')->count());
        $this->assertSame(0, DB::table('tickets')->count());
    }
}
