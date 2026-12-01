<?php

namespace Tests\Feature;

use App\Services\AttachmentService;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** TK-2611-0181: un Excel con tilde en el nombre llegaba codificado y se descartaba sin avisar. */
class AdjuntoNombreCodificadoTest extends TestCase
{
    /** El nombre tal cual lo entregó la librería de correo en producción. */
    private const EXCEL = '=?utf-8?B?TnVldm8gSG9qYSBkZSBjw6FsY3VsbyBkZSBNaWNyb3NvZnQgRXhjZWwueGxz?= =?utf-8?Q?x?=';

    public function test_descodifica_el_nombre_partido_en_dos_trozos(): void
    {
        $this->assertSame('Nuevo Hoja de cálculo de Microsoft Excel.xlsx', AttachmentService::nombreLegible(self::EXCEL));
    }

    public static function otros(): array
    {
        return [
            'Q con guion bajo y tilde' => ['=?iso-8859-1?Q?Pedido_etiquetas_a=F1o.docx?=', 'Pedido etiquetas año.docx'],
            'nombre normal, intacto' => ['informe final.xlsx', 'informe final.xlsx'],
            'barras y saltos fuera' => ["a/../b\r\n.pdf", 'a .. b .pdf'],
        ];
    }

    #[DataProvider('otros')]
    public function test_otros_nombres(string $entra, string $sale): void
    {
        $this->assertSame($sale, AttachmentService::nombreLegible($entra));
    }

    public function test_un_ejecutable_disfrazado_con_codificacion_sigue_rechazado(): void
    {
        Storage::fake('local');
        $id = (new AttachmentService())->storeRaw('=?utf-8?Q?virus=2Eexe?=', 'MZ', 'application/vnd.ms-excel', 1, null);
        $this->assertNull($id);
        $this->assertSame([], Storage::disk('local')->allFiles());
    }
}
