<?php

namespace App\Services;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/** Guarda y sirve los adjuntos de los tickets. */
class AttachmentService
{
    public const MAX_BYTES = 10 * 1024 * 1024;   // 10 MB por fichero (subida del agente/portal)
    // Correo ENTRANTE: no controlamos lo que manda el cliente (fotos de móvil de 15-20 MB).
    // Antes se descartaban en silencio y la incidencia llegaba sin la imagen.
    public const MAX_BYTES_INBOUND = 30 * 1024 * 1024;   // 30 MB para adjuntos recibidos por correo
    public const MAX_FILES = 10;

    /** Extensión deducida del tipo MIME cuando el adjunto llega SIN nombre (imágenes en línea). */
    protected const EXT_POR_MIME = [
        'image/jpeg' => 'jpg', 'image/jpg' => 'jpg', 'image/pjpeg' => 'jpg',
        'image/png' => 'png', 'image/gif' => 'gif', 'image/webp' => 'webp',
        'image/bmp' => 'bmp', 'image/heic' => 'heic', 'image/heif' => 'heic',
        'application/pdf' => 'pdf',
    ];

    /**
     * Extensiones PERMITIDAS (lista blanca). Un adjunto de soporte es una captura,
     * un PDF o un log: nunca un ejecutable ni un script. Filtrar por lista negra
     * («todo menos .exe») siempre se queda corto.
     */
    public const ALLOWED_EXT = [
        'jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'heic',
        'pdf', 'txt', 'log', 'csv', 'doc', 'docx', 'xls', 'xlsx', 'odt', 'ods',
        'zip', 'eml', 'msg',
    ];

    /**
     * Tipo MIME según NUESTRA extensión (de la lista blanca), no el que declara quien
     * envía: un «foto.png» declarado image/svg+xml se serviría como SVG (con su script).
     */
    public const MIME_POR_EXT = [
        'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'png' => 'image/png', 'gif' => 'image/gif',
        'webp' => 'image/webp', 'bmp' => 'image/bmp', 'heic' => 'image/heic',
        'pdf' => 'application/pdf', 'txt' => 'text/plain', 'log' => 'text/plain', 'csv' => 'text/csv',
        'doc' => 'application/msword', 'docx' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'xls' => 'application/vnd.ms-excel', 'xlsx' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'odt' => 'application/vnd.oasis.opendocument.text', 'ods' => 'application/vnd.oasis.opendocument.spreadsheet',
        'zip' => 'application/zip', 'eml' => 'message/rfc822', 'msg' => 'application/vnd.ms-outlook',
    ];

    /** Tipo a usar para un fichero (por la extensión de su ruta en disco). */
    public static function mimeDe(string $pathOExt): string
    {
        $ext = strtolower(pathinfo($pathOExt, PATHINFO_EXTENSION) ?: $pathOExt);
        return self::MIME_POR_EXT[$ext] ?? 'application/octet-stream';
    }

    /** ¿Se puede mostrar en línea sin riesgo? Solo imágenes de mapa de bits (nunca SVG). */
    public static function imagenSegura(?string $mime): bool
    {
        return in_array(strtolower((string) $mime), ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/bmp'], true);
    }

    /**
     * Guarda los ficheros de una petición y los enlaza al ticket/mensaje.
     * Devuelve [guardados, errores[]].
     */
    public function store(array $files, int $ticketId, ?int $messageId, ?int $userId): array
    {
        $saved = [];
        $errors = [];

        foreach (array_slice($files, 0, self::MAX_FILES) as $file) {
            if (!$file instanceof UploadedFile || !$file->isValid()) {
                $errors[] = 'Archivo no válido';
                continue;
            }

            $name = $file->getClientOriginalName();
            $ext  = strtolower($file->getClientOriginalExtension());

            // OJO con las llaves: PHP admite bytes altos en los nombres de variable,
            // así que "«$name»" se interpretaría como la variable $name» (con la comilla
            // pegada) y reventaría. Con {$name} queda claro dónde acaba.
            if (!in_array($ext, self::ALLOWED_EXT, true)) {
                $errors[] = "«{$name}»: tipo de archivo no permitido";
                continue;
            }
            if ($file->getSize() > self::MAX_BYTES) {
                $errors[] = "«{$name}»: supera los 10 MB";
                continue;
            }

            // Nombre en disco aleatorio: el nombre original NO se usa como ruta
            // (evita colisiones y travesías de directorio tipo «../../algo»).
            $path = $file->storeAs(
                'attachments/' . date('Y/m'),
                Str::uuid() . '.' . $ext,
                'local'   // fuera de public/: solo se sirve por endpoint autenticado
            );

            $saved[] = DB::table('attachments')->insertGetId([
                'ticket_id'   => $ticketId,
                'message_id'  => $messageId,
                'name'        => mb_substr($name, 0, 190),
                'path'        => $path,
                'mime'        => self::mimeDe($ext),
                'size'        => $file->getSize(),
                'uploaded_by' => $userId,
            ]);
        }

        return [$saved, $errors];
    }

    /**
     * Nombre de un adjunto de correo, descodificado. Con tildes o nombres largos llega como
     * «=?utf-8?B?…?= =?utf-8?Q?x?=» (RFC 2047) y la librería no siempre lo deshace: la
     * «extensión» salía ilegible y el Excel o el Word se descartaban.
     */
    public static function nombreLegible(string $name): string
    {
        if (str_contains($name, '=?')) {
            $d = iconv_mime_decode($name, ICONV_MIME_DECODE_CONTINUE_ON_ERROR, 'UTF-8');
            if (is_string($d) && $d !== '') {
                $name = $d;
            }
        }
        // Lo descodificado viene de fuera: sin saltos de línea, nulos ni barras.
        return trim((string) preg_replace('/[\x00-\x1F\x7F\/\\\\]+/', ' ', $name));
    }

    /**
     * Guarda un adjunto a partir de BYTES en crudo (no de una subida HTTP).
     * Lo usa el canal de correo: los adjuntos IMAP no son UploadedFile.
     * Aplica la misma lista blanca y límite de tamaño. Devuelve el id o null si se descarta.
     */
    public function storeRaw(string $name, string $content, ?string $mime, int $ticketId, ?int $messageId, ?int $userId = null, ?string $contentId = null, bool $inline = false, ?int $maxBytes = null): ?int
    {
        $maxBytes = $maxBytes ?: self::MAX_BYTES;
        $name = self::nombreLegible($name);
        $ext  = strtolower(pathinfo($name, PATHINFO_EXTENSION));
        $size = strlen($content);

        // Sin extensión válida en el nombre (típico de imágenes en línea que llegan solo
        // con Content-ID): se intenta deducir del tipo MIME antes de descartar.
        if ($ext === '' || !in_array($ext, self::ALLOWED_EXT, true)) {
            $porMime = self::EXT_POR_MIME[strtolower(trim((string) $mime))] ?? null;
            if ($porMime) $ext = $porMime;
        }

        if ($ext === '' || !in_array($ext, self::ALLOWED_EXT, true) || $size <= 0 || $size > $maxBytes) {
            // Que un adjunto no se pierda sin dejar rastro: sin esto no hay forma de saber qué pasó.
            Log::warning('Adjunto descartado', ['ticket_id' => $ticketId, 'nombre' => mb_substr($name, 0, 190), 'mime' => $mime, 'bytes' => $size]);
            return null;
        }

        // Nombre en disco aleatorio (mismo criterio que store()): el nombre original
        // nunca se usa como ruta.
        $path = 'attachments/' . date('Y/m') . '/' . Str::uuid() . '.' . $ext;
        Storage::disk('local')->put($path, $content);

        return DB::table('attachments')->insertGetId([
            'ticket_id'   => $ticketId,
            'message_id'  => $messageId,
            'name'        => mb_substr($name, 0, 190),
            'path'        => $path,
            'mime'        => self::mimeDe($ext),   // por la extensión, no por lo declarado
            'content_id'  => $contentId ? mb_substr($contentId, 0, 255) : null,
            'inline'      => $inline,
            'size'        => $size,
            'uploaded_by' => $userId,
        ]);
    }

    /** Adjuntos de un ticket, agrupados por mensaje. */
    public function forTicket(int $ticketId): array
    {
        $rows = DB::table('attachments')->where('ticket_id', $ticketId)->orderBy('id')
            ->get(['id', 'message_id', 'name', 'mime', 'size', 'inline']);

        $byMessage = [];
        foreach ($rows as $r) {
            $r->is_image = self::imagenSegura($r->mime);
            $r->inline   = (bool) $r->inline;   // imagen incrustada en el cuerpo (no en la tira)
            $byMessage[$r->message_id ?? 0][] = $r;
        }
        return $byMessage;
    }

    /** Devuelve [ruta absoluta, fila] de un adjunto, o null si no existe. */
    public function find(int $id): ?array
    {
        $a = DB::table('attachments')->where('id', $id)->first();
        if (!$a || !Storage::disk('local')->exists($a->path)) return null;

        return [Storage::disk('local')->path($a->path), $a];
    }
}
