<?php

namespace App\Services\Ai;

use App\Models\Setting;
use App\Services\HtmlSanitizer;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Validación obligatoria de las respuestas de la IA. Una sugerencia «pendiente» es una que quedó lista para un
 * ticket y nadie ha marcado como Bien, Mal o No aplicaba. Mientras haya pendientes, una PERSONA no puede resolver
 * ni cerrar el ticket (los cierres automáticos, las alertas y las fusiones no pasan por aquí).
 */
class ValidacionIa
{
    /** Con el asistente apagado no se exige nada: nadie debe quedarse atascado. */
    public static function activa(): bool
    {
        return Setting::get('ai_suggestions_enabled', '0') === '1';
    }

    /** Id de la categoría «Soporte»: la IA solo trabaja en ella. null si no existe (entonces no hay IA en ningún ticket). */
    public static function categoriaSoporte(): ?int
    {
        $v = DB::table('ticket_categories')->whereRaw('LOWER(TRIM(name)) = ?', ['soporte'])->value('id');
        return $v ? (int) $v : null;
    }

    /** ¿El ticket es de Soporte? Fuera de esa categoría la IA no redacta ni se pide validar nada. */
    public static function esSoporte(int $ticketId): bool
    {
        $soporte = self::categoriaSoporte();
        return $soporte !== null && (int) DB::table('tickets')->where('id', $ticketId)->value('category_id') === $soporte;
    }

    /** Sugerencias sin validar (las de tickets fusionados o fuera de Soporte no cuentan). Alias de la tabla: a; del ticket: tp. */
    public static function consulta(): Builder
    {
        return DB::table('ai_suggestions as a')->join('tickets as tp', 'tp.id', '=', 'a.ticket_id')
            ->where('a.needs_validation', true)->whereNull('a.rating')->whereNull('tp.merged_into_id')
            ->whereIn('tp.category_id', fn ($s) => $s->select('id')->from('ticket_categories')->whereRaw('LOWER(TRIM(name)) = ?', ['soporte']));
    }

    /**
     * Pasar un ticket de Soporte a otra categoría exige haber validado todo lo de la IA. Devuelve las pendientes que
     * lo impiden (vacío = se puede). Quitar la categoría también cuenta como salir de Soporte.
     */
    public static function pendientesAlSalirDeSoporte(int $ticketId, ?int $nuevaCategoria): array
    {
        $soporte = self::categoriaSoporte();
        if ($soporte === null || $nuevaCategoria === $soporte || ! self::esSoporte($ticketId)) {
            return [];
        }
        return self::pendientes($ticketId);
    }

    /** Las pendientes de un ticket, de la más antigua a la más nueva, con el mensaje del cliente al que contestaban. */
    public static function pendientes(int $ticketId): array
    {
        if (! self::activa()) {
            return [];
        }
        return self::consulta()->leftJoin('messages as m', 'm.id', '=', 'a.trigger_message_id')
            ->where('a.ticket_id', $ticketId)->orderBy('a.id')
            ->get(['a.id', 'a.body', 'a.created_at', 'm.body as question'])
            ->map(fn ($s) => [
                'id' => (int) $s->id,
                'body' => AiSuggestionService::sacarDerivacion((string) $s->body)[0],
                'question' => mb_substr(trim(HtmlSanitizer::toText((string) $s->question)), 0, 400),
                'created_at' => $s->created_at,
            ])->all();
    }

    /** @return array<int,int> ticket_id => cuántas pendientes */
    public static function contar(array $ticketIds): array
    {
        if (! $ticketIds || ! self::activa()) {
            return [];
        }
        return self::consulta()->whereIn('a.ticket_id', $ticketIds)->groupBy('a.ticket_id')
            ->selectRaw('a.ticket_id, COUNT(*) n')->pluck('n', 'ticket_id')->map(fn ($n) => (int) $n)->all();
    }

    /** «Mis pendientes»: los tickets que llevo yo y, si no los lleva nadie, aquellos donde la pedí yo. */
    public static function soloMios(Builder $q, int $userId): Builder
    {
        return $q->whereExists(fn ($s) => $s->select(DB::raw(1))->from('ai_suggestions as a')
            ->whereColumn('a.ticket_id', 't.id')->where('a.needs_validation', true)->whereNull('a.rating')->whereNull('t.merged_into_id')
            ->where(fn ($w) => $w->where('t.assigned_to', $userId)
                ->orWhere(fn ($n) => $n->whereNull('t.assigned_to')->where('a.created_by', $userId))));
    }

    /**
     * Al guardar una sugerencia lista: queda pendiente de validar. Las anteriores del MISMO turno del cliente (sin
     * ninguna respuesta nuestra en medio) dejan de exigirse: solo cuenta la última que vio el agente.
     */
    public static function alGenerar(int $suggestionId): void
    {
        $s = DB::table('ai_suggestions as a')->join('tickets as t', 't.id', '=', 'a.ticket_id')
            ->where('a.id', $suggestionId)->first(['a.id', 'a.ticket_id', 'a.status', 'a.body', 't.channel']);
        if (! $s || $s->status !== 'ready' || trim((string) $s->body) === '' || $s->channel === 'cron' || ! self::esSoporte((int) $s->ticket_id)) {
            return;
        }
        DB::table('ai_suggestions')->where('id', $s->id)->update(['needs_validation' => true]);

        $ultimaRespuesta = (int) DB::table('messages')->where('ticket_id', $s->ticket_id)->where('direction', 'out')
            ->where('is_internal_note', 0)->max('id');
        DB::table('ai_suggestions')->where('ticket_id', $s->ticket_id)->where('id', '<', $s->id)
            ->where('needs_validation', true)->whereNull('rating')->where('trigger_message_id', '>', $ultimaRespuesta)
            ->update(['needs_validation' => false]);
    }

    /** El agente envió la sugerencia tal cual (sin tocar una letra): cuenta como «Bien» sin preguntarle. */
    public static function alResponder(int $ticketId, string $enviado, int $userId): void
    {
        $norm = fn (string $t) => (string) preg_replace('/[^\p{L}\p{N}]+/u', '', mb_strtolower($t));
        $texto = $norm(HtmlSanitizer::toText($enviado));
        if ($texto === '') {
            return;
        }
        $s = DB::table('ai_suggestions')->where('ticket_id', $ticketId)->where('needs_validation', true)->whereNull('rating')
            ->orderByDesc('id')->first(['id', 'body']);
        if (! $s || $norm(AiSuggestionService::sacarDerivacion((string) $s->body)[0]) !== $texto) {
            return;
        }
        $ai = app(AiSuggestionService::class);
        $ai->markUsed((int) $s->id);
        $ai->rate((int) $s->id, 'up', null, $userId, null, true);
    }

    /** Ventana de 24 h de WhatsApp cerrada: no se puede contestar, así que no tiene sentido generar nada. */
    public static function ventanaCerrada(int $ticketId): bool
    {
        $t = DB::table('tickets')->where('id', $ticketId)->first(['channel', 'contact_id']);
        if (! $t || $t->channel !== 'whatsapp') {
            return false;
        }
        $ultimo = DB::table('messages')->where('contact_id', $t->contact_id)->where('channel', 'whatsapp')
            ->where('funcion', 'soporte')->where('direction', 'in')->max('created_at');
        return ! $ultimo || \Illuminate\Support\Carbon::parse($ultimo)->addDay()->isPast();
    }
}
