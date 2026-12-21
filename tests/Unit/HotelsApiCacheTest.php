<?php

namespace Tests\Unit;

use App\Services\Ai\HotelsApi;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class HotelsApiCacheTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['ai.support.url' => 'https://panel.test', 'ai.support.key' => 'k']);
        Cache::flush();
    }

    public function test_hotel_encontrado_se_pregunta_una_sola_vez(): void
    {
        Http::fake(['panel.test/*' => Http::response(['data' => ['hoteles' => [['id' => '12', 'nombre' => 'Hotel Poseidón', 'grupo' => 'X']]]])]);
        $api = new HotelsApi();
        $this->assertSame('Hotel Poseidón', $api->buscarHoteles('Hotel Poseidón')[0]['nombre']);
        $this->assertSame('Hotel Poseidón', $api->buscarHoteles('hotel poseidon')[0]['nombre']);
        Http::assertSentCount(1);
    }

    public function test_hotel_no_encontrado_se_vuelve_a_preguntar(): void
    {
        Http::fake(['panel.test/*' => Http::response(['data' => ['hoteles' => []]])]);
        $api = new HotelsApi();
        $api->buscarHoteles('Hotel Nuevo');
        $api->buscarHoteles('Hotel Nuevo');
        Http::assertSentCount(2);
    }

    public function test_nombre_con_palabras_de_mas_se_busca_palabra_a_palabra(): void
    {
        Http::fake(function ($req) {
            $q = $req['q'] ?? '';
            $h = $q === 'turquesa' ? [['id' => '3', 'nombre' => 'Bahia Principe Grand Turquesa', 'grupo' => 'BP']] : ($q === 'principe' || $q === 'bahia' ? [['id' => '3', 'nombre' => 'Bahia Principe Grand Turquesa', 'grupo' => 'BP'], ['id' => '4', 'nombre' => 'Bahia Principe Grand Tequila', 'grupo' => 'BP']] : []);
            return Http::response(['data' => ['hoteles' => $h]]);
        });
        $r = (new HotelsApi())->buscarHoteles('Bahía Príncipe Explore Turquesa');
        $this->assertSame(['Bahia Principe Grand Turquesa'], array_column($r, 'nombre'));
        $this->assertSame([], (new HotelsApi())->buscarHoteles('Hotel Inventado Zzzz'));
    }

    public function test_correo_encontrado_se_recuerda(): void
    {
        Http::fake(['panel.test/*' => Http::response(['data' => ['encontrado' => true, 'coincidencias' => [['hoteles' => [['id' => '1', 'nombre' => 'H']], 'buffets' => [['id' => '5', 'nombre' => 'B', 'hotel_id' => '1']], 'usuario' => ['rol' => 'Admin', 'activo' => true]]]]])]);
        $api = new HotelsApi();
        $this->assertSame('encontrado', $api->verificar('a@b.es')['estado']);
        $this->assertSame('encontrado', $api->verificar('A@B.es')['estado']);
        Http::assertSentCount(1);
    }

    public function test_con_el_indice_central_los_buffets_se_completan_desde_el_hotel(): void
    {
        // Respuesta del índice: sin nombre ni buffets, solo hotel, rol y estado.
        Http::fake([
            'panel.test/api/support/v1/users/lookup*' => Http::response(['data' => ['encontrado' => true, 'origen' => 'indice', 'coincidencias' => [[
                'alcance' => 'hotel', 'hoteles' => [['id' => '7', 'nombre' => 'Hotel Sol']], 'buffets' => [], 'usuario' => ['nombre' => null, 'rol' => 'Admin', 'activo' => true],
            ]]]]),
            'panel.test/api/support/v1/hotels/7/buffets*' => Http::response(['data' => ['hotel' => 'Hotel Sol', 'buffets' => [['id' => '31', 'nombre' => 'Buffet principal'], ['id' => '32', 'nombre' => 'Terraza']]]]),
        ]);
        $s = (new HotelsApi())->verificar('d@sol.es');
        $this->assertSame('encontrado', $s['estado']);
        $this->assertSame(['31', '32'], array_column($s['sitios'], 'buffet_id'));
        $this->assertSame('Hotel Sol', $s['sitios'][0]['hotel']);
        $this->assertSame('7', $s['sitios'][0]['hotel_id']);
        $this->assertSame('Admin', $s['sitios'][1]['rol']);
    }

    public function test_un_usuario_de_cadena_con_muchos_hoteles_no_dispara_una_consulta_por_hotel(): void
    {
        $hoteles = array_map(fn ($i) => ['id' => (string) (100 + $i), 'nombre' => "Hotel $i"], range(1, 9));
        Http::fake([
            'panel.test/api/support/v1/users/lookup*' => Http::response(['data' => ['encontrado' => true, 'origen' => 'indice', 'coincidencias' => [[
                'alcance' => 'cadena', 'hoteles' => $hoteles, 'buffets' => [], 'usuario' => ['rol' => 'Director', 'activo' => true],
            ]]]]),
        ]);
        $s = (new HotelsApi())->verificar('dir@cadena.es');
        $this->assertCount(9, $s['sitios']);
        $this->assertSame('', $s['sitios'][0]['buffet_id']);
        Http::assertSentCount(1);   // solo el lookup
    }

    public function test_usuario_en_hotel_pregunta_por_id_y_distingue_no_figura_de_no_contesta(): void
    {
        Http::fake([
            'panel.test/api/support/v1/hotels/7/users*' => Http::response(['data' => ['encontrado' => true, 'usuario' => ['rol' => 'Admin', 'activo' => true, 'alcance' => 'cadena', 'hoteles' => [['id' => '7', 'nombre' => 'Hotel Sol']]]]]),
            'panel.test/api/support/v1/hotels/7/buffets*' => Http::response(['data' => ['hotel' => 'Hotel Sol', 'buffets' => [['id' => '31', 'nombre' => 'Principal']]]]),
            'panel.test/api/support/v1/hotels/8/users*' => Http::response(['data' => ['encontrado' => false]]),
            'panel.test/api/support/v1/hotels/9/users*' => Http::response('', 503),
        ]);
        $api = new HotelsApi();
        $s = $api->usuarioEnHotel('7', 'D@sol.es');
        $this->assertSame('7', $s[0]['hotel_id']);
        $this->assertSame('Hotel Sol', $s[0]['hotel']);
        $this->assertSame('Admin', $s[0]['rol']);
        $this->assertSame([], $api->usuarioEnHotel('8', 'x@sol.es'));
        $this->assertNull($api->usuarioEnHotel('9', 'x@sol.es'));
        $this->assertNull($api->usuarioEnHotel('no/valido', 'x@sol.es'));
        $this->assertNull($api->usuarioEnHotel('7', 'sin-arroba'));
    }

    public function test_posicion_por_codigo(): void
    {
        Http::fake([
            'panel.test/api/support/v1/buffets/31/positions*' => Http::response(['data' => ['posiciones' => [['codigo' => 'CL02-05', 'activa' => true, 'isleta' => 'Isla 2', 'buffet' => 'Principal', 'etiqueta' => 'ETQ-14', 'plato' => 'Paella']]]]),
            'panel.test/api/support/v1/buffets/32/positions*' => Http::response(['data' => ['posiciones' => []]]),
        ]);
        $api = new HotelsApi();
        $p = $api->posicion(['buffet_id' => '31'], 'CL02-05');
        $this->assertSame(['CL02-05', true, 'ETQ-14', 'Paella'], [$p['codigo'], $p['activa'], $p['etiqueta'], $p['plato']]);
        $this->assertSame([], $api->posicion(['buffet_id' => '32'], 'ZZ9-9'));
        $this->assertNull($api->posicion(['buffet_id' => ''], 'CL02-05'));
    }

    public function test_un_fallo_no_se_recuerda(): void
    {
        Http::fake(['panel.test/*' => Http::response('', 500)]);
        $api = new HotelsApi();
        $this->assertSame('incompleto', $api->verificar('c@d.es')['estado']);
        $this->assertSame('incompleto', $api->verificar('c@d.es')['estado']);
        Http::assertSentCount(2);
    }

    public function test_un_fallo_del_panel_se_anota_para_avisar(): void
    {
        $this->assertSame('ok', HotelsApi::estadoPanel()['nivel']);
        Http::fake(['panel.test/*' => Http::response('', 500)]);
        $api = new HotelsApi();
        $api->verificar('x@y.es');
        $e = HotelsApi::estadoPanel();
        $this->assertSame('aviso', $e['nivel']);
        $this->assertSame(1, $e['fallos']);
        $this->assertSame('/api/support/v1/users/lookup', $e['ultima']['ruta']);
        $this->assertStringNotContainsString('x@y.es', json_encode($e));
        $api->verificar('x@y.es');
        $api->verificar('x@y.es');
        $this->assertSame('mal', HotelsApi::estadoPanel()['nivel']);
    }

    public function test_las_apps_especiales_que_nunca_contestan_no_cuentan_como_fallo(): void
    {
        config(['ai.support.url' => 'https://panel.example.com', 'ai.support.key' => 'K']);
        Cache::flush();
        $faltan = [['app' => 'contenedor-poseidon', 'motivo' => 'sin_respuesta'], ['app' => 'contenedor-hoteles03', 'motivo' => 'sin_respuesta']];
        Http::fake(['panel.example.com/*' => function () use (&$faltan) {
            return Http::response(['success' => true, 'data' => ['encontrado' => false, 'coincidencias' => [], 'apps_sin_respuesta' => $faltan]]);
        }]);
        $r = app(HotelsApi::class)->verificar('x@hotel.com');
        $this->assertSame('incompleto', $r['estado']);      // podría ser de uno de esos hoteles: no se afirma que no figura
        $this->assertTrue($r['solo_especiales']);
        Http::assertSentCount(1);                           // no se repite la consulta
        $this->assertSame('ok', HotelsApi::estadoPanel()['nivel']);

        // Si además falta una app normal, sí es una incidencia y se reintenta.
        $faltan[] = ['app' => 'luna', 'motivo' => 'sin_respuesta'];
        $r = app(HotelsApi::class)->verificar('x@hotel.com');
        $this->assertSame('incompleto', $r['estado']);
        $this->assertArrayNotHasKey('solo_especiales', $r);
        Http::assertSentCount(3);
        $this->assertNotSame('ok', HotelsApi::estadoPanel()['nivel']);
    }
}
