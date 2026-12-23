<?php

namespace Tests\Unit;

use App\Services\Ai\AiSuggestionService;
use Tests\TestCase;

class HotelEnMinusculasTest extends TestCase
{
    private function nombres(string $t): array
    {
        $m = new \ReflectionMethod(AiSuggestionService::class, 'nombresPorMayusculas');
        $m->setAccessible(true);
        return $m->invoke(app(AiSuggestionService::class), $t);
    }

    public function test_reconoce_el_hotel_escrito_en_minusculas_tras_te_hablo_de_o_soy_de(): void
    {
        $this->assertContains('vitalclass lanzarote', $this->nombres('buenas te hablo de vitalclass lanzarote es que no me cambian algunos carteles'));
        $this->assertContains('suitopia', $this->nombres('soy del hotel suitopia y no puedo entrar'));
        $this->assertContains('bahia principe fantasia', $this->nombres('somos de bahia principe fantasia, tenemos un fallo'));
    }

    public function test_no_toma_como_hotel_palabras_corrientes(): void
    {
        $this->assertSame([], $this->nombres('le escribo de recepción, no funciona'));
        $this->assertSame([], $this->nombres('te hablo de un problema con las etiquetas'));
    }
}
