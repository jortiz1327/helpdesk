import { useState, useEffect, useCallback, useRef, useMemo, Fragment } from 'react'
import { api, mediaUrl } from '../api.js'
import { parseDate, fmtDate, fmtTime, fmtDiaLegible, fmtDateShort, dayLabel, fmtTel, nombreContacto } from '../util.js'
import WaAudio from './WaAudio.jsx'
import { Icon } from '../icons.jsx'
import { useToast, useConfirm } from '../App.jsx'
import Select from './Select.jsx'
import ChannelBadge from './ChannelBadge.jsx'
import WaUsageMeter from './WaUsageMeter.jsx'
import SedeField from './SedeField.jsx'
import OrgFilter from './OrgFilter.jsx'
import Composer from './Composer.jsx'
import AiValidar from './AiValidar.jsx'
import Agents from './Agents.jsx'
import CronAlerts from './CronAlerts.jsx'
import LoadError from './LoadError.jsx'
import { onTicketActivity } from '../realtime.js'

/* Enter/Espacio activan una fila clicable con el teclado (Espacio sin hacer scroll
   de la página). Accesibilidad: las filas son enfocables (tabIndex) y así se abren
   sin ratón; se apoya en el anillo de :focus-visible para verse. */
const teclaAbrir = (fn) => (e) => {
  // Solo si la tecla es sobre la propia fila, no burbujeada desde un control hijo
  // (checkbox, Selects): si no, marcar el checkbox con Espacio abriría el ticket.
  if (e.target !== e.currentTarget) return
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn() }
}

/* El solicitante es de la CASA (@aemegroup.com): responder le escribe a un compañero, no
   al cliente. Se marca en la tabla y se pide confirmación antes de enviarle nada. */
const DOMINIO_INTERNO = '@aemegroup.com'
const esInterno = (email) => !!email && String(email).trim().toLowerCase().endsWith(DOMINIO_INTERNO)
const AvisoInterno = () => (
  <span className="tk-internal" title={`El correo de este ticket es de ${DOMINIO_INTERNO}: al responder le escribes a alguien de la empresa, no al cliente`}
    aria-label="Correo interno"><Icon.warn /></span>
)

/* Fila «fantasma» mientras carga la bandeja: imita las columnas con shimmer, en vez
   de un spinner que sustituye toda la tabla. Se siente más rápida y no salta el layout. */
function SkelRow({ canTimes }) {
  return (
    <tr className="tk-skel" aria-hidden="true">
      <td className="tk-chk"><span className="sk sk-chk" /></td>
      <td><span className="sk" style={{ width: 80 }} /></td>
      <td><span className="sk sk-badge" /></td>
      <td>
        <span className="sk sk-block" style={{ width: '70%' }} />
        <span className="sk sk-block" style={{ width: '45%', height: 9, marginTop: 5 }} />
      </td>
      <td><span className="sk" style={{ width: '85%' }} /></td>
      <td><span className="sk" style={{ width: 66 }} /></td>
      <td><span className="sk" style={{ width: 66 }} /></td>
      <td><span className="sk sk-pill" /></td>
      <td><span className="sk sk-pill" /></td>
      {canTimes && <><td><span className="sk" style={{ width: 40 }} /></td><td><span className="sk" style={{ width: 40 }} /></td></>}
      <td><span className="sk" style={{ width: 52 }} /></td>
    </tr>
  )
}

/* ---------------------------------------------------------------------------
 * GESTIÓN DE TICKETS
 *
 * Reglas acordadas:
 *  - Se ordena por ÚLTIMA ACTIVIDAD, no por fecha de creación.
 *  - Se distingue de quién es la última respuesta: si habló el cliente, el ticket
 *    está SIN RESPONDER (la pelota es nuestra). Si hablamos nosotros, está respondido.
 *  - Los TIEMPOS (atención/resolución) y el panel de AGENTES solo los ven quienes
 *    tienen permiso (encargado / superadmin). El backend ni siquiera los envía.
 *  - Al abrir un ticket NO se cambia de página: se abre un MODAL grande.
 * ------------------------------------------------------------------------- */

const fmtMins = (m) => (m === null || m === undefined ? '—' : m <= 0 ? '<1m' : m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`)
/** Tamaño de un adjunto en algo legible (KB/MB). */
const fmtSize = (b) => (!b ? '' : b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`)

/** "hace 3 min" — para ver de un vistazo qué se movió hace nada. */
function ago(s) {
  if (!s) return '—'
  const d = parseDate(s)
  const min = Math.round((Date.now() - d.getTime()) / 60000)
  if (min < 1) return 'ahora mismo'
  if (min < 60) return `hace ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `hace ${h} h`
  const dd = Math.floor(h / 24)
  return dd === 1 ? 'ayer' : `hace ${dd} días`
}

/* --- SLA: etiqueta del reloj ---
 * met/missed = ya se cumplió (a tiempo o tarde) · ok/warn/late = sigue corriendo.
 * Solo se pinta lo que pide atención: lo que va bien no ensucia la lista. */
const SLA_TXT = { late: 'Vencido', warn: 'Por vencer', missed: 'Fuera de plazo' }
function slaChip(s, etiqueta) {
  if (!s || !SLA_TXT[s.state]) return null
  const m = Math.abs(s.minutes_left || 0)
  const falta = m >= 60 ? `${Math.floor(m / 60)} h` : `${m} min`
  const titulo = s.state === 'warn' ? `${etiqueta}: quedan ${falta}`
    : s.state === 'late' ? `${etiqueta}: vencido hace ${falta}`
    : `${etiqueta}: se cumplió fuera de plazo`
  return <span className={`sla-chip ${s.state}`} title={titulo}>{etiqueta} · {SLA_TXT[s.state]}</span>
}
/** Línea de SLA bajo cada tiempo del ticket: el plazo y cómo va. */
function SlaLinea({ sla }) {
  if (!sla) return null
  const m = Math.abs(sla.minutes_left || 0)
  const falta = m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`
  const txt = {
    met:    'Cumplido en plazo',
    missed: 'Se cumplió fuera de plazo',
    ok:     `Quedan ${falta}`,
    warn:   `Quedan ${falta}`,
    late:   `Vencido hace ${falta}`,
  }[sla.state]
  return (
    <span className={`sla-line ${sla.state}`}>
      {txt} <i>· vence {fmtDate(sla.due)}</i>
    </span>
  )
}

/** ¿Alguno de los dos relojes se pasó de plazo? (vencido o cumplido tarde) */
const seFueDePlazo = (sla) =>
  ['late', 'missed'].includes(sla?.response?.state) || ['late', 'missed'].includes(sla?.resolve?.state)

/** El reloj que más urge de los dos (para no repetir dos etiquetas en la fila). */
function slaPeor(sla) {
  if (!sla) return null
  const orden = { late: 3, warn: 2, missed: 1 }
  const cands = [[sla.response, 'Respuesta'], [sla.resolve, 'Resolución']]
    .filter(([s]) => s && orden[s.state])
    .sort((a, b) => orden[b[0].state] - orden[a[0].state])
  return cands[0] || null
}

/* Etiqueta de PRIORIDAD. El color ya no está en el CSS: viene de la BD, porque las
   prioridades se configuran. Si no hay color (prioridad borrada), cae a la clase de
   siempre para no quedarse sin estilo. */
function prChip(v, meta, small = false) {
  // «Sin asignar»: el ticket aún no se ha triado (nace así). Chip gris.
  if (!v || v === 'sin_asignar') return <span className={`chip ${small ? 'sm' : ''}`.trim()} style={{ background: '#e5e7eb', color: '#6b7280' }}>Sin asignar</span>
  const p = meta?.priority_meta?.[v]
  const cls = `chip ${p ? '' : `p-${v}`} ${small ? 'sm' : ''}`.trim()
  const style = p ? { background: p.color + '22', color: p.color } : undefined
  return <span className={cls} style={style}>{p?.name || meta?.priorities?.[v] || v}</span>
}

/* Estados retirados que aún pueden aparecer en el HISTORIAL de tickets antiguos:
   ya no se pueden elegir, pero hay que saber pintarlos con su nombre de siempre.
   «En progreso» se fusionó en «Abierto» (sep-2026). */
const LEGACY_STATUS = { en_progreso: 'En progreso', esperando_respuesta: 'Esperando respuesta' }

/* Chip de ESTADO con color desde meta.status_meta (misma idea que prChip): así no
   depende del nombre de clase CSS. Si falta meta, cae a la clase `.chip.{estado}`. */
export function stChip(v, meta, small = false) {
  const s = meta?.status_meta?.[v]
  const cls = `chip ${s ? '' : v} ${small ? 'sm' : ''}`.trim()
  const style = s ? { background: s.color + '22', color: s.color } : undefined
  return <span className={cls} style={style}>{s?.name || meta?.statuses?.[v] || LEGACY_STATUS[v] || v}</span>
}

/* Opciones del <Select> de prioridad: nombre + descripción (sub, letra pequeña en
   cursiva) + color del punto. Sale del priority_meta; si faltara, cae a solo nombre. */
function prioOptions(meta) {
  const pm = meta?.priority_meta
  if (pm) return Object.entries(pm).map(([value, p]) => ({ value, label: p.name, sub: p.description || undefined, color: p.color }))
  return Object.entries(meta?.priorities || {}).map(([value, label]) => ({ value, label }))
}

// Historial de movimientos: icono + frase legible por tipo de evento.
// Separador de día del chat: «Hoy», «Ayer», «lunes, 20 de octubre» (el año solo si no es el actual).
function diaChat(s) {
  const dl = dayLabel(s), d = parseDate(s)
  if (dl === 'Hoy' || dl === 'Ayer' || !d) return dl
  const otroAño = fmtDate(s, { year: 'numeric' }) !== String(new Date().getFullYear())
  return fmtDate(s, { weekday: 'long', day: 'numeric', month: 'long', ...(otroAño ? { year: 'numeric' } : {}) })
}

// Texto de WhatsApp con su formato (*negrita*, _cursiva_, ~tachado~) y enlaces clicables.
// Se monta con nodos de React, nunca como HTML: lo que escribe el cliente no se interpreta.
// Las marcas solo cuentan pegadas a texto y fuera de palabras (como en WhatsApp: un
// «nombre_de_archivo» no se pone en cursiva).
const WA_TOKEN = /((?<![\p{L}\p{N}])\*(?=\S)[^*\n]*?\S\*(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])_(?=\S)[^_\n]*?\S_(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])~(?=\S)[^~\n]*?\S~(?![\p{L}\p{N}])|https?:\/\/[^\s<]+[^\s<.,;:!?)\]])/gu
function waTexto(s) {
  return String(s).split(WA_TOKEN).map((p, i) => {
    if (i % 2 === 0) return p
    if (/^https?:/.test(p)) return <a key={i} href={p} target="_blank" rel="noreferrer">{p}</a>
    const dentro = p.slice(1, -1)
    if (p[0] === '*') return <b key={i}>{dentro}</b>
    if (p[0] === '_') return <i key={i}>{dentro}</i>
    return <s key={i}>{dentro}</s>
  })
}

/*
 * Correo en TEXTO PLANO (respuestas desde el móvil, Gmail en texto, etc.): se respetan los saltos de línea, se
 * deshacen los cortes automáticos a ~72 columnas dentro de un párrafo (listas y líneas sangradas se dejan tal cual)
 * y el texto citado del correo anterior («On … wrote:» / «El … escribió:» y las líneas «> ») queda plegado.
 */
const CITA_CABECERA = /^(?:On|El|Le|Am)\s[\s\S]{0,300}?(?:wrote|escribió|a écrit|schrieb)\s*:\s*$/m
function partirCorreo(texto) {
  const s = String(texto).replace(/\r\n?/g, '\n')
  let corte = -1
  const cab = s.match(CITA_CABECERA)
  if (cab) corte = cab.index
  const q = s.match(/(?:^|\n)>[^\n]*(?:\n(?:>[^\n]*|\s*))*\s*$/)   // bloque «> …» hasta el final
  if (q && (corte < 0 || q.index < corte)) corte = q.index
  // «-----Original Message-----» / «-----Mensaje original-----» (Outlook en texto)
  const ol = s.search(/^-{2,}\s*(?:Original Message|Mensaje original)\s*-{2,}/mi)
  if (ol >= 0 && (corte < 0 || ol < corte)) corte = ol
  if (corte <= 0) return [s.trim(), '']
  return [s.slice(0, corte).trim(), s.slice(corte).trim()]
}
function unirCortes(texto) {
  return texto.split(/\n{2,}/).map((p) => {
    const l = p.split('\n')
    let out = l[0]
    for (let i = 1; i < l.length; i++) {
      const prev = l[i - 1], cur = l[i]
      const esLista = /^\s|^(?:\d+[.)]|[-*•·])\s/.test(cur)
      out += (!esLista && prev.length >= 55 && prev.length <= 80 && cur.trim() !== '') ? ' ' + cur : '\n' + cur
    }
    return out
  }).join('\n\n')
}
function correoTexto(body) {
  const [principal, cita] = partirCorreo(body)
  return (
    <>
      <div className="b-txt">{unirCortes(principal) || cita}</div>
      {principal && cita && (
        <details className="b-cita">
          <summary>Mostrar el mensaje citado</summary>
          <div className="b-txt">{cita}</div>
        </details>
      )}
    </>
  )
}

// Multimedia de WhatsApp que llegó SIN archivo (historial del móvil): qué era y su icono.
const SIN_ARCHIVO = {
  image: { label: 'Foto', icon: 'image' }, video: { label: 'Vídeo', icon: 'video' },
  audio: { label: 'Audio', icon: 'mic' }, document: { label: 'Documento', icon: 'file' },
  sticker: { label: 'Sticker', icon: 'image' }, unavailable: { label: 'Archivo', icon: 'file' },
}
const EV_ICON = { created: '🎫', status: '🔄', assign: '👤', category: '🏷️', priority: '⚑', merge_in: '🔗', merge_out: '🔗', requester: '✉️', snooze: '💤', snooze_wake: '⏰' }
function describeEvent(e, meta) {
  const st = (v) => meta?.statuses?.[v] || LEGACY_STATUS[v] || v
  const pr = (v) => (v === 'sin_asignar' ? 'Sin asignar' : meta?.priorities?.[v] || v)
  const cat = (id) => (id ? (meta?.categories || []).find((c) => String(c.id) === String(id))?.name || `#${id}` : 'Sin categoría')

  switch (e.type) {
    case 'created':  return 'Ticket creado'
    case 'status':   return `Estado: ${st(e.from_value)} → ${st(e.to_value)}`
    case 'priority': return `Prioridad: ${pr(e.from_value)} → ${pr(e.to_value)}`
    case 'category': return `Categoría: ${cat(e.from_value)} → ${cat(e.to_value)}`
    // Posponer: hasta que responda el cliente ('reply') o hasta una fecha ('Y-m-d H:i').
    case 'snooze': {
      if (e.to_value === 'reply') return 'Pospuesto hasta que responda el cliente'
      const d = e.to_value ? parseDate(e.to_value + ':00') : null
      return d ? `Pospuesto hasta el ${d.toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : 'Pospuesto'
    }
    case 'snooze_wake':
      return { reply: 'Reactivado: el cliente respondió', due: 'Reactivado: llegó la fecha', manual: 'Reactivado a mano' }[e.to_value] || 'Reactivado'
    case 'assign':
      if (!e.to_name) return `Desasignado${e.from_name ? ` (era de ${e.from_name})` : ''}`
      return `Asignado a ${e.to_name}`
    // El motivo se pinta aparte (e.note): aquí solo va qué pasó.
    case 'merge_in':  return `Se fusionó aquí el ticket ${e.from_value}`
    case 'merge_out': return `Fusionado en el ticket ${e.to_value}`
    case 'requester': return `Solicitante: ${e.from_value} → ${e.to_value}`
    default: return e.type
  }
}

/*
 * VISTAS RÁPIDAS. La pregunta de un agente al entrar no es «¿cómo filtro?», es
 * «¿qué me toca ahora?». Cada vista responde a esa pregunta de un clic, y el
 * contador le dice si merece la pena mirarla antes de hacerlo.
 *
 * Por defecto: ACTIVOS (todo menos resueltos y cerrados). Los cerrados son
 * archivo, no trabajo: solo aparecen si los pides expresamente en «Todos».
 */
const VIEWS = [
  { k: 'active',     label: 'Activos',       hint: 'Todo menos resueltos y cerrados', f: { status: 'open', assigned: 'all',  reply: 'all', snoozed: '' } },
  { k: 'pending',    label: 'Sin responder', hint: 'El cliente escribió lo último',   f: { status: 'open', assigned: 'all',  reply: 'pending', snoozed: '' }, accent: 'warn' },
  { k: 'mine',       label: 'Mis tickets',   hint: 'Los que tengo asignados',         f: { status: 'open', assigned: 'me',   reply: 'all', snoozed: '' } },
  { k: 'unassigned', label: 'Sin asignar',   hint: 'Nadie los ha cogido todavía',     f: { status: 'open', assigned: 'none', reply: 'all', snoozed: '' } },
  { k: 'all',        label: 'Todos',         hint: 'Incluye resueltos y cerrados',    f: { status: 'all',  assigned: 'all',  reply: 'all', snoozed: '' } },
]

/*
 * «Pospuestos» va aparte (como «SLA vencido»): solo aparece si hay tickets dormidos.
 * Enseña justo esos —los que salen de la cola diaria— para poder repescar alguno.
 */
const VISTA_SNOOZE = { k: 'snoozed', label: '💤 Pospuestos', hint: 'Apartados hasta una fecha o una respuesta', accent: 'snz', f: { status: 'all', assigned: 'all', reply: 'all', sla: 'all', snoozed: 'only' } }

/*
 * «SLA vencido» va aparte de las demás vistas: solo aparece si el SLA está encendido
 * Y hay alguno fuera de plazo. Un contador a cero permanente se convierte en parte
 * del decorado y deja de mirarse.
 */
const VISTA_SLA = { k: 'sla_late', label: 'SLA vencido', hint: 'Se pasó el plazo y sigue abierto', accent: 'late', f: { status: 'open', assigned: 'all', reply: 'all', sla: 'late' } }
/**
 * Marca en negrita lo buscado dentro del fragmento. Se parte el texto por la palabra
 * en vez de inyectar HTML: el fragmento viene de un correo y no hay que confiar en él.
 */
function resaltar(texto, aguja) {
  const q = (aguja || '').trim()
  if (!q) return texto

  const partes = []
  let resto = texto
  let i = resto.toLowerCase().indexOf(q.toLowerCase())
  let n = 0
  while (i !== -1 && n < 20) {
    partes.push(resto.slice(0, i), <b key={n}>{resto.slice(i, i + q.length)}</b>)
    resto = resto.slice(i + q.length)
    i = resto.toLowerCase().indexOf(q.toLowerCase())
    n++
  }
  partes.push(resto)
  return partes
}

// search_in: 'ficha' (código/asunto/cliente) o 'messages' (dentro de la conversación)
// «Mis pendientes de validar»: solo aparece si tengo respuestas de la IA sin valorar (también en tickets ya cerrados).
const VISTA_IA = { k: 'ai_mine', label: 'Pendientes de validar', hint: 'Respuestas de la IA que te falta marcar como bien o mal', accent: 'snz', f: { status: 'all', assigned: 'all', reply: 'all', sla: 'all', snoozed: '', ai: 'mine' } }

const BASE_F = { q: '', search_in: 'ficha', ai: '', priority: 'all', category: 'all', label: 'all', channel: 'all', sla: 'all', org: 'all', ...VIEWS[0].f }

/*
 * POSPONER un ticket. Si ya está dormido, enseña hasta cuándo + «Reactivar ahora».
 * Si no, un botón que abre el menú de presets (esta tarde, el lunes, hasta que
 * responda…) con fecha a medida y un motivo corto opcional.
 */
// Opciones del desplegable de ASIGNAR: solo agentes activos. Si el ticket ya está
// asignado a alguien que «ya no está», se mantiene en la lista (marcado) para no perder
// el nombre ni reasignarlo sin querer al guardar.
function opcionesAsignar(users, currentId) {
  const us = users || []
  // Fuera los ex-empleados y las cuentas que no reciben tickets (p. ej. gerencia).
  const opts = us.filter((u) => u.active !== false && u.assignable !== false).map((u) => ({ value: String(u.id), label: u.name }))
  const cur = currentId ? us.find((u) => String(u.id) === String(currentId)) : null
  if (cur && cur.active === false) opts.unshift({ value: String(cur.id), label: `${cur.name} (ya no está)` })
  return [{ value: '', label: 'Sin asignar' }, ...opts]
}

function SnoozeControl({ t, onSnooze, onWake, compact = false }) {
  const [open, setOpen] = useState(false)
  const [custom, setCustom] = useState(false)
  const [when, setWhen] = useState('')
  const [reason, setReason] = useState('')
  const ref = useRef(null)
  const btnRef = useRef(null)
  // En compacto la ficha tiene overflow: el menú se sacaría del recuadro y se recorta.
  // Lo anclamos con position:fixed calculado desde el botón (como la campana de avisos).
  const [pos, setPos] = useState(null)

  useEffect(() => {
    if (!open) return
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) { setOpen(false); setCustom(false) } }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open])

  useEffect(() => {
    if (!open || !compact || !btnRef.current) { setPos(null); return }
    const calc = () => {
      const r = btnRef.current.getBoundingClientRect()
      const W = 250
      let left = Math.max(8, r.right - W)                              // alinea por la derecha, sin salir por la izquierda
      let top = r.bottom + 6
      if (top + 360 > window.innerHeight - 8) top = Math.max(8, r.top - 6 - 360)  // sin sitio abajo → hacia arriba
      setPos({ position: 'fixed', top, left, right: 'auto', width: W })
    }
    calc()
    window.addEventListener('resize', calc)
    return () => window.removeEventListener('resize', calc)
  }, [open, compact])

  const dormido = t.snoozed_at && (Number(t.snooze_wake_on_reply)
    || (t.snoozed_until && parseDate(t.snoozed_until) > new Date()))

  // En modo compacto la ficha se encarga del estado «dormido» (una línea aparte); aquí
  // solo el disparador de posponer. En modo normal se mantiene el banner completo.
  if (dormido && !compact) {
    return (
      <div className="tkm-snoozed">
        <div className="tkm-snoozed-h">
          <Icon.clock />
          <b>{Number(t.snooze_wake_on_reply)
            ? 'Pospuesto hasta que el cliente responda'
            : `Pospuesto hasta ${fmtDate(t.snoozed_until)}`}</b>
        </div>
        {t.snooze_reason && <p className="tkm-snoozed-why">«{t.snooze_reason}»</p>}
        <button className="btn ghost block" style={{ marginTop: 8 }} onClick={onWake}>
          <Icon.check /> Reactivar ahora
        </button>
      </div>
    )
  }

  const pick = (preset) => { onSnooze({ preset, reason: reason.trim() || undefined }); setOpen(false); setCustom(false) }

  return (
    <div className={compact ? 'tkm-q-wrap' : 'tkm-snooze'} ref={ref}>
      {compact ? (
        <button ref={btnRef} className="tkm-q" onClick={() => setOpen((o) => !o)} title="Posponer">
          <Icon.clock /><small>Posponer</small>
        </button>
      ) : (
        <button className="btn ghost block" style={{ marginTop: 10 }} onClick={() => setOpen((o) => !o)}>
          <Icon.clock /> Posponer…
        </button>
      )}
      {open && (
        <div className="snz-menu" style={compact ? pos || { visibility: 'hidden' } : undefined}>
          <div className="snz-h"><b>¿Cuándo lo retomas?</b><small>Se aparta de la cola y te lo recuerdo ese día.</small></div>
          <button className="snz-opt" onClick={() => pick('later_today')}><span className="snz-ic">🌆</span>Esta tarde</button>
          <button className="snz-opt" onClick={() => pick('tomorrow')}><span className="snz-ic">☀️</span>Mañana por la mañana</button>
          <button className="snz-opt" onClick={() => pick('monday')}><span className="snz-ic">📅</span>El lunes</button>
          <button className="snz-opt" onClick={() => pick('week')}><span className="snz-ic">🗓️</span>En una semana</button>
          {/* Si lo último es del cliente, esperar su respuesta no tiene salida: él espera
              la nuestra. El backend también lo rechaza. */}
          {t.last_direction === 'in' ? (
            <button className="snz-opt special" disabled title="El cliente espera tu respuesta: contéstale primero o pospónlo hasta una fecha">
              <span className="snz-ic">💬</span>
              <span>Hasta que el cliente responda<small className="snz-why">Antes contéstale: él espera tu respuesta</small></span>
            </button>
          ) : (
            <button className="snz-opt special" onClick={() => pick('reply')}><span className="snz-ic">💬</span>Hasta que el cliente responda</button>
          )}
          {custom ? (
            <div className="snz-custom">
              <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
              <button className="btn primary sm" disabled={!when}
                onClick={() => when && (onSnooze({ preset: 'custom', until: when, reason: reason.trim() || undefined }), setOpen(false), setCustom(false))}>
                Posponer
              </button>
            </div>
          ) : (
            <button className="snz-opt" onClick={() => {
              if (!when) {                                   // precarga mañana 9:00 para que el botón salga habilitado
                const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0)  // como Teams: 8:00
                const p = (n) => String(n).padStart(2, '0')
                setWhen(`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`)
              }
              setCustom(true)
            }}><span className="snz-ic">⏰</span>Fecha y hora…</button>
          )}
          <input className="snz-reason" placeholder="Motivo (opcional): esperando repuesto…"
            value={reason} onChange={(e) => setReason(e.target.value)} maxLength={160} />
        </div>
      )}
    </div>
  )
}

/*
 * Sección PLEGABLE de la ficha. Recuerda si el usuario la deja abierta o cerrada
 * (localStorage global, por sección), para que la vista se adapte a cómo trabaja.
 */
function Collapsible({ id, title, defaultOpen = false, children }) {
  const key = `tkm_fold_${id}`
  const [open, setOpen] = useState(() => {
    try { const v = localStorage.getItem(key); return v === null ? defaultOpen : v === '1' } catch { return defaultOpen }
  })
  const toggle = () => {
    const n = !open; setOpen(n)
    try { localStorage.setItem(key, n ? '1' : '0') } catch { /* sin storage */ }
  }
  return (
    <div className={`tkm-fold ${open ? 'open' : ''}`}>
      <button className="tkm-fold-h" onClick={toggle} aria-expanded={open}>
        <span>{title}</span><Icon.chevron className="tkm-fold-ch" />
      </button>
      {open && <div className="tkm-fold-b">{children}</div>}
    </div>
  )
}

/*
 * ETIQUETAS de un ticket (en la ficha). Chips de color + un selector que carga el
 * catálogo activo. Marcar/desmarcar guarda al instante (reemplaza el conjunto).
 */
function TicketLabels({ ticketId, initial }) {
  const [labels, setLabels] = useState(initial || [])
  const [catalogo, setCatalogo] = useState(null)
  const [abierto, setAbierto] = useState(false)

  useEffect(() => {
    if (abierto && catalogo === null) api.listTicketLabels().then((d) => setCatalogo((d.labels || []).filter((l) => Number(l.active))))
  }, [abierto, catalogo])

  const tiene = (id) => labels.some((l) => l.id === id)
  const toggle = async (l) => {
    const next = tiene(l.id) ? labels.filter((x) => x.id !== l.id) : [...labels, { id: l.id, name: l.name, color: l.color }]
    setLabels(next)
    await api.setTicketLabels(ticketId, next.map((x) => x.id))
  }

  return (
    <div className="tkm-block">
      <div className="tkm-sec">Etiquetas</div>
      <div className="tkm-tags">
        {labels.map((l) => (
          <span key={l.id} className="tk-tag" style={{ '--tc': l.color }}><span className="tk-tag-dot" />{l.name}</span>
        ))}
        <button className="tk-tag-add" onClick={() => setAbierto((o) => !o)}>
          <Icon.plus />{labels.length ? '' : ' Etiqueta'}
        </button>
      </div>
      {abierto && (
        <div className="tk-tag-picker">
          {catalogo === null ? <div className="tk-tag-empty">Cargando…</div>
            : catalogo.length === 0 ? <div className="tk-tag-empty">No hay etiquetas. Créalas en Configuración → Etiquetas.</div>
              : catalogo.map((l) => (
                <label key={l.id} className="tk-tag-opt">
                  <input type="checkbox" checked={tiene(l.id)} onChange={() => toggle(l)} />
                  <span className="tk-tag-dot" style={{ '--tc': l.color }} />{l.name}
                </label>
              ))}
        </div>
      )}
    </div>
  )
}

/*
 * Campos personalizados (globales) del ticket. Se definen en Configuración →
 * Campos personalizados; aquí el agente rellena el valor de cada uno. Un solo
 * botón «Guardar» manda todos. Si no hay campos activos, no se pinta nada.
 */
function TicketCustomFields({ ticketId, initial, bare = false }) {
  const toast = useToast()
  const campos = initial || []
  const inicial = () => Object.fromEntries(campos.map((c) => [c.id, c.value ?? '']))
  const [vals, setVals] = useState(inicial)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)

  // Al cambiar de ticket, recargar los valores de este.
  useEffect(() => { setVals(inicial()); setDirty(false) }, [ticketId]) // eslint-disable-line react-hooks/exhaustive-deps

  if (campos.length === 0) return null

  const set = (id, v) => { setVals((s) => ({ ...s, [id]: v })); setDirty(true) }

  const guardar = async () => {
    // Validación de obligatorios (los que no son sí/no).
    const falta = campos.find((c) => c.required && c.type !== 'checkbox'
      && (vals[c.id] === '' || vals[c.id] == null))
    if (falta) { toast(`«${falta.label}» es obligatorio`, 'err'); return }
    setSaving(true)
    const r = await api.saveTicketFields(ticketId, vals)
    setSaving(false)
    if (r.ok) { toast('Campos guardados'); setDirty(false) } else toast(r.error || 'Error', 'err')
  }

  const inner = (
    <>
      <div className="tk-cf">
        {campos.map((c) => (
          <label key={c.id} className="tk-cf-row">
            <span className="tk-cf-lbl">{c.label}{c.required && <em> *</em>}</span>
            {c.type === 'textarea' ? (
              <textarea className="tk-cf-in" rows={2} value={vals[c.id] || ''} onChange={(e) => set(c.id, e.target.value)} />
            ) : c.type === 'number' ? (
              <input className="tk-cf-in" type="number" value={vals[c.id] || ''} onChange={(e) => set(c.id, e.target.value)} />
            ) : c.type === 'date' ? (
              <input className="tk-cf-in" type="date" value={vals[c.id] || ''} onChange={(e) => set(c.id, e.target.value)} />
            ) : c.type === 'select' ? (
              <Select value={vals[c.id] || ''} onChange={(v) => set(c.id, v)}
                options={[{ value: '', label: '—' }, ...(c.options || []).map((o) => ({ value: o, label: o }))]} />
            ) : c.type === 'checkbox' ? (
              <span className="fb-switch">
                <input type="checkbox" checked={String(vals[c.id]) === '1' || vals[c.id] === true}
                  onChange={(e) => set(c.id, e.target.checked ? '1' : '0')} />
                <span className={`fb-toggle ${String(vals[c.id]) === '1' || vals[c.id] === true ? 'on' : ''}`} />
              </span>
            ) : (
              <input className="tk-cf-in" value={vals[c.id] || ''} onChange={(e) => set(c.id, e.target.value)} />
            )}
          </label>
        ))}
      </div>
      {dirty && (
        <button className="btn sm tk-cf-save" onClick={guardar} disabled={saving}>
          {saving ? 'Guardando…' : 'Guardar campos'}
        </button>
      )}
    </>
  )

  if (bare) return inner
  return <div className="tkm-block"><div className="tkm-sec">Campos personalizados</div>{inner}</div>
}

/*
 * COHERENCIA ÁREA (categoría) ↔ AGENTE ASIGNADO.
 * En este sistema, las «áreas» de un agente son las categorías que atiende
 * (meta.users[].category_ids). Este hook mantiene el ticket y su asignado en la
 * misma área, ofreciéndolo (nunca a la fuerza):
 *  · Tras ASIGNAR: si el agente atiende VARIAS áreas y la categoría del ticket no
 *    es ninguna de ellas → modal para elegir a cuál de sus áreas moverlo.
 *  · Tras CAMBIAR de categoría: si el agente asignado no atiende la nueva → modal
 *    para reasignar a alguien de esa área, quitar la asignación o dejarlo.
 * Se usa igual desde la lista y desde la ficha (por eso es un hook con su JSX).
 */
function useCoherenciaArea(meta, onChanged) {
  const toast = useToast()
  const [elegir, setElegir] = useState(null)   // { ticketId, agentName, cats:[{id,name}] }
  const [reasig, setReasig] = useState(null)    // { ticketId, agentName, catName, cands:[{id,name}] }
  const catName = (id) => (meta?.categories || []).find((c) => String(c.id) === String(id))?.name
  const userById = (id) => (meta?.users || []).find((u) => Number(u.id) === Number(id))

  // Llamar TRAS asignar con éxito. ticketCatId = categoría ACTUAL del ticket.
  const trasAsignar = (ticketId, uid, ticketCatId) => {
    const u = userById(uid); if (!u) return
    const areas = (u.category_ids || []).map(String)
    if (areas.length >= 2 && !areas.includes(String(ticketCatId ?? ''))) {
      setElegir({ ticketId, agentName: u.name, cats: (u.category_ids || []).map((id) => ({ id, name: catName(id) })).filter((c) => c.name) })
    }
  }
  // Llamar TRAS RESPONDER el agente. Si el ticket NO tiene categoría, se le pone la del
  // área del agente que responde: 1 área → automático; 2+ → se le pregunta a cuál.
  // Devuelve true si abrió el modal (para no encadenarlo con otros avisos).
  const trasResponder = (ticketId, agentUserId, ticketCatId) => {
    if (ticketCatId) return false   // ya tiene categoría: no se toca
    const u = userById(agentUserId); if (!u) return false
    const areas = (u.category_ids || [])
    if (areas.length === 1) {
      api.setTicketCategory(ticketId, areas[0]).then((r) => { if (r?.ok) { toast(`Categoría: ${catName(areas[0]) || ''}`); onChanged?.() } })
      return false
    }
    if (areas.length >= 2) {
      setElegir({ ticketId, agentName: u.name, cats: areas.map((id) => ({ id, name: catName(id) })).filter((c) => c.name) })
      return true
    }
    return false
  }
  // Llamar TRAS cambiar de categoría con éxito. assignedTo = agente asignado (o null).
  const trasCategoria = (ticketId, newCatId, assignedTo) => {
    if (!assignedTo || !newCatId) return
    const u = userById(assignedTo); if (!u) return
    if (!(u.category_ids || []).map(String).includes(String(newCatId))) {
      const cands = (meta?.users || []).filter((x) => x.active !== false && x.assignable !== false
        && (x.category_ids || []).map(String).includes(String(newCatId)) && Number(x.id) !== Number(assignedTo))
        .map((x) => ({ id: x.id, name: x.name }))
      setReasig({ ticketId, agentName: u.name, catName: catName(newCatId), cands })
    }
  }

  const modales = (
    <>
      {elegir && <ModalElegirArea data={elegir} onClose={() => setElegir(null)} onMoved={() => { setElegir(null); onChanged?.() }} />}
      {reasig && <ModalReasignarArea data={reasig} onClose={() => setReasig(null)} onDone={() => { setReasig(null); onChanged?.() }} />}
    </>
  )
  return { trasAsignar, trasCategoria, trasResponder, modales }
}

// Elegir a cuál de las áreas del agente (varias) mover el ticket.
function ModalElegirArea({ data, onClose, onMoved }) {
  const toast = useToast()
  const mover = async (catId) => {
    const r = await api.setTicketCategory(data.ticketId, catId)
    if (r.ok) { toast('Categoría actualizada'); onMoved() } else toast(r.error || 'No se pudo mover', 'err')
  }
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target.classList.contains('modal-bg') && onClose()}>
      <div className="modal" style={{ maxWidth: 420 }}>
        <div className="modal-h"><h3>¿A qué categoría lo mueves?</h3>
          <button className="icon-btn" onClick={onClose}>✕</button></div>
        <div className="modal-body">
          <p className="cfg-hint"><b>{data.agentName}</b> atiende varias áreas. Elige a cuál mover este ticket.</p>
          <div className="area-choices">
            {data.cats.map((c) => (
              <button key={c.id} className="btn ghost" onClick={() => mover(c.id)}>{c.name}</button>
            ))}
          </div>
        </div>
        <div className="modal-foot"><button className="btn ghost" onClick={onClose}>Dejar la categoría actual</button></div>
      </div>
    </div>
  )
}

// El agente asignado no atiende la nueva categoría: reasignar / quitar / dejarlo.
function ModalReasignarArea({ data, onClose, onDone }) {
  const toast = useToast()
  const asignar = async (uid) => {
    const r = await api.assignTicket(data.ticketId, uid)
    if (r.ok) { toast(uid ? 'Ticket reasignado' : 'Asignación quitada'); onDone() } else toast(r.error || 'Error', 'err')
  }
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target.classList.contains('modal-bg') && onClose()}>
      <div className="modal" style={{ maxWidth: 440 }}>
        <div className="modal-h"><h3>El agente no lleva esa área</h3>
          <button className="icon-btn" onClick={onClose}>✕</button></div>
        <div className="modal-body">
          <p className="cfg-hint"><b>{data.agentName}</b> no atiende «{data.catName}». ¿Qué hacemos con la asignación?</p>
          {data.cands.length > 0 ? (
            <>
              <div className="lbl" style={{ marginBottom: 6 }}>Reasignar a alguien de «{data.catName}»:</div>
              <div className="area-choices">
                {data.cands.map((c) => (
                  <button key={c.id} className="btn ghost" onClick={() => asignar(c.id)}>{c.name}</button>
                ))}
              </div>
            </>
          ) : <p className="cfg-hint">No hay agentes de «{data.catName}» para reasignar.</p>}
        </div>
        <div className="modal-foot">
          <button className="btn ghost" onClick={() => asignar(null)}>Quitar la asignación</button>
          <button className="btn" onClick={onClose}>Dejarlo con {data.agentName.split(' ')[0]}</button>
        </div>
      </div>
    </div>
  )
}

/*
 * `initialTicket`: al llegar desde otra pantalla (p. ej. pinchando uno de los
 * «tickets recientes» del Centro de Soporte) se abre ESE ticket directamente, en
 * vez de dejar al usuario delante de la lista buscándolo otra vez.
 */
export default function Tickets({ user, onGo, initialTab = 'tickets', initialTicket = null, initialOrg = null, onTicketCode = null }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [tab, setTab] = useState(initialTab)   // tickets | agents | cron
  const [crones, setCrones] = useState(0)     // crones fallando, para el distintivo
  const [meta, setMeta] = useState(null)
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState(false)   // fallo de carga de la bandeja
  const [canTimes, setCanTimes] = useState(false)
  const [counts, setCounts] = useState({})
  const [open, setOpen] = useState(initialTicket)   // id del ticket abierto en el modal
  // Si llega la orden de abrir un ticket (campana, aviso del navegador, recientes) estando YA
  // en esta vista, initialTicket cambia y hay que abrir el modal (useState solo lo tomó al montar).
  useEffect(() => { if (initialTicket) setOpen(initialTicket) }, [initialTicket])
  // Fusión lanzada DESDE LA LISTA (sin abrir ningún ticket): { id, preselect }
  const [openFusion, setOpenFusion] = useState(null)
  const [bulkMerge, setBulkMerge] = useState(null)   // null | { n } — motivo para fusión en lote (3+)
  const [f, setF] = useState(initialOrg ? { ...BASE_F, org: initialOrg, status: 'all' } : BASE_F)
  const [sel, setSel] = useState(new Set())   // ids seleccionados (acciones en lote)
  // Al llegar desde la pantalla de Organización con un filtro, se aplica (y se ve todo).
  useEffect(() => { if (initialOrg) setF({ ...BASE_F, org: initialOrg, status: 'all' }) }, [initialOrg])

  // Paginación. El tamaño de página se recuerda por agente: cada uno tiene su
  // pantalla y su forma de trabajar.
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(() => Number(localStorage.getItem('tk_per_page')) || 25)
  // Columnas de tiempos (atención/resolución): OCULTAS por defecto (no sirven en el día a
  // día); se muestran con un botón. Deja más aire a la columna de estado.
  const [showTimes, setShowTimes] = useState(() => localStorage.getItem('tk_show_times') === '1')
  const toggleTimes = () => { const v = !showTimes; localStorage.setItem('tk_show_times', v ? '1' : '0'); setShowTimes(v) }
  // Densidad de la tabla: «cómoda» (por defecto) o «compacta» para barrer más cola de un vistazo.
  const [density, setDensity] = useState(() => localStorage.getItem('tk_density') || 'comoda')
  const toggleDensity = () => {
    const d = density === 'compacta' ? 'comoda' : 'compacta'
    localStorage.setItem('tk_density', d); setDensity(d)
  }
  // ¿Se ven las columnas de tiempos? Solo si el usuario tiene permiso Y las ha activado.
  const verTiempos = canTimes && showTimes
  const [pag, setPag] = useState({ total: 0, pages: 1 })

  // Vistas guardadas: personales de cada agente + COMPARTIDAS del equipo.
  const [savedViews, setSavedViews] = useState([])
  const [canShare, setCanShare] = useState(false)  // puede crear/editar vistas de equipo (encargado)
  const [naming, setNaming] = useState(false)      // mostrando el input de «guardar vista»
  const [newName, setNewName] = useState('')
  const [shareNew, setShareNew] = useState(false)  // la vista que se está guardando, ¿compartida?
  const [exporting, setExporting] = useState(false)
  const cargarVistas = useCallback(() => {
    api.listTicketViews().then((d) => { setSavedViews(d.views || []); setCanShare(!!d.can_share) })
  }, [])
  useEffect(() => { cargarVistas() }, [cargarVistas])

  const can = (p) => (user?.permissions || []).includes(p)

  const load = useCallback(() => {
    setErr(false)
    api.listTickets({ ...f, page, per_page: perPage }).then((d) => {
      if (!d || !Array.isArray(d.tickets)) { setErr(true); return }   // 500/no-JSON → error, no lista vacía falsa
      setRows(d.tickets)
      setCanTimes(!!d.can_times)
      setCounts({ ...(d.counts || {}), ai_mine: d.ai_mine || 0 })
      setPag({ total: d.total ?? 0, pages: d.pages ?? 1 })
      // El servidor recorta si pides una página que ya no existe (p. ej. tras filtrar).
      if (d.page && d.page !== page) setPage(d.page)
    }).catch(() => setErr(true))
  }, [f, page, perPage])

  // Al cambiar de filtro o de tamaño, se vuelve a la primera página: quedarse en la
  // 7 de un resultado que ahora tiene 2 es la forma más tonta de ver la lista vacía.
  useEffect(() => { setPage(1) }, [f, perPage])
  const cambiarPorPagina = (n) => { localStorage.setItem('tk_per_page', n); setPerPage(n) }

  useEffect(() => { api.ticketMeta().then(setMeta) }, [])
  /*
   * Contador de crones fallando. Se pide UNA vez al entrar: dentro de la pestaña lo
   * mantiene al día la propia lista (onCount), y si entra un cron nuevo llega por
   * el aviso de tiempo real. Pedirlo en cada cambio de pestaña era una llamada de
   * más —y en este servidor cada llamada cuesta medio segundo—.
   */
  const cargarCrones = useCallback(() => {
    api.cronAlertCounts().then((r) => setCrones(r.counts?.open ?? 0))
  }, [])
  useEffect(() => { cargarCrones() }, [cargarCrones])
  useEffect(() => {
    if (tab !== 'tickets') return          // en Agentes no hace falta pedir la lista
    const t = setTimeout(load, 220)
    return () => clearTimeout(t)
  }, [load, tab])

  // Tiempo real: cualquier movimiento en un ticket recarga la tabla sola.
  useEffect(() => onTicketActivity(() => { if (tab === 'tickets') load() }), [load, tab])

  // Una vista está activa si el filtro actual coincide con su preajuste
  // `sla` entra en la comparación: si no, «Activos» y «SLA vencido» se verían las dos activas.
  const viewOn = (v) => f.status === v.f.status && f.assigned === v.f.assigned
    && f.reply === v.f.reply && (f.sla || 'all') === (v.f.sla || 'all')
    && (f.snoozed || '') === (v.f.snoozed || '')
    && (f.ai || '') === (v.f.ai || '')
  //  primero: al salir de la vista de vencidos hay que quitar ese filtro,
  // que las demás vistas no lo mencionan y se quedaría pegado.
  const applyView = (v) => setF((s) => ({ ...s, sla: 'all', ai: '', ...v.f }))

  // --- Vistas guardadas (personales) ---
  // Se parte SIEMPRE de BASE_F y se aplican solo las claves válidas de la vista:
  // se ignoran valores corruptos (null/'null'/undefined, que el backend traduce a un
  // filtro que no casa con nada → 0 resultados) y el BUSCADOR (q/search_in), que es
  // transitorio y no debe formar parte de una vista guardada.
  // Activa si el filtro actual coincide con TODAS las claves guardadas de la vista.
  const vistaGuardadaOn = (v) => Object.entries(v.filters || {}).every(([k, val]) => String(f[k] ?? '') === String(val ?? ''))
  const aplicarVista = (v) => {
    // Toggle: si la vista YA está aplicada, se SALE de ella (vuelve a «todos los activos»,
    // sin recargar la página). Volver a pulsarla la reactiva.
    if (vistaGuardadaOn(v)) { setF({ ...BASE_F }); return }
    const clean = { ...BASE_F }
    for (const [k, val] of Object.entries(v.filters || {})) {
      if (val === null || val === undefined || val === 'null') continue
      if (k === 'q' || k === 'search_in') continue
      clean[k] = val
    }
    setF(clean)
  }
  const guardarVista = async () => {
    const nombre = newName.trim()
    if (!nombre) return
    // Se guarda la foto de los filtros (estado/asignado/categoría/etiqueta/prioridad/
    // organización…), PERO no el buscador de texto: una vista es un preajuste de filtros,
    // no una búsqueda concreta (si se colara, la vista devolvería 0 al reusarla).
    const shared = canShare && shareNew
    const { q: _q, search_in: _si, ...persist } = f
    const r = await api.saveTicketView({ name: nombre, filters: persist, shared })
    if (r.ok) {
      toast(shared ? 'Vista de equipo guardada' : 'Vista guardada')
      setNewName(''); setNaming(false); setShareNew(false); cargarVistas()
    } else toast(r.error || 'No se pudo guardar', 'err')
  }
  const borrarVista = async (v, e) => {
    e?.stopPropagation()
    if (!(await confirm({ title: 'Borrar vista', message: `¿Borrar «${v.name}»?`, danger: true, confirmText: 'Borrar' }))) return
    const r = await api.deleteTicketView(v.id)
    if (r.ok) { toast('Vista borrada'); cargarVistas() } else toast(r.error || 'Error', 'err')
  }

  // Mantener coherentes categoría del ticket ↔ áreas del agente asignado.
  const coh = useCoherenciaArea(meta, load)
  /** Asignar desde la propia tabla, sin abrir el ticket. */
  const quickAssign = async (t, uid) => {
    const r = await api.assignTicket(t.id, uid || null)
    if (r.ok) { toast('Ticket asignado'); load(); if (uid && can('tickets.categorize')) coh.trasAsignar(t.id, uid, t.category_id) }
    else toast(r.error || 'Error', 'err')
  }
  const quickCategory = async (t, catId) => {
    const r = await api.setTicketCategory(t.id, catId || null)
    if (r.ok) { toast('Categoría actualizada'); load(); if (catId && can('tickets.assign')) coh.trasCategoria(t.id, catId, t.assigned_to) }
    else toast(r.error || 'Error', 'err')
  }

  // --- Selección para acciones en lote ---
  const toggleSel = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const clearSel = () => setSel(new Set())
  const allSelected = rows?.length > 0 && rows.every((t) => sel.has(t.id))
  const toggleAll = () => setSel(allSelected ? new Set() : new Set((rows || []).map((t) => t.id)))
  // Al cambiar de filtro/vista, la selección deja de tener sentido
  useEffect(() => { clearSel() }, [f])

  const avisarSinValidar = (r) => {
    if (r?.sin_validar?.length) toast(`Sin cambiar por respuestas de la IA sin validar: ${r.sin_validar.join(', ')}`, 'err')
  }

  const bulk = async (payload, okMsg) => {
    const r = await api.bulkTickets([...sel], payload)
    if (r.ok) { toast(`${okMsg} (${r.affected})`); avisarSinValidar(r); clearSel(); load() } else toast(r.error || 'Error', 'err')
  }

  // Cambio de estado en lote CON deshacer: guarda el estado previo de cada uno y ofrece
  // «Deshacer» unos segundos (como Gmail). Restaura cada ticket a SU estado anterior.
  const bulkStatusUndo = async (status, verbo) => {
    const previos = (rows || []).filter((x) => sel.has(x.id)).map((x) => ({ id: x.id, status: x.status }))
    const r = await api.bulkTickets([...sel], { op: 'status', status })
    if (!r.ok) { toast(r.error || 'Error', 'err'); return }
    clearSel(); load()
    avisarSinValidar(r)
    if (!r.affected) return
    toast(`${verbo} (${r.affected})`, 'ok', {
      label: 'Deshacer',
      fn: async () => {
        const rr = await api.bulkTickets(previos.map((p) => p.id), { op: 'restore', states: previos })
        if (rr?.ok) { toast('Deshecho'); load() } else toast('No se pudo deshacer', 'err')
      },
    })
  }

  // Exportar a Excel lo que se ve (mismos filtros). Descarga binaria vía blob.
  const exportar = async () => {
    setExporting(true)
    const r = await api.exportTickets({ ...f })
    setExporting(false)
    if (!r.ok) { toast(r.error || 'No se pudo exportar', 'err'); return }
    const url = URL.createObjectURL(r.blob)
    const a = document.createElement('a')
    a.href = url; a.download = r.filename; document.body.appendChild(a); a.click()
    a.remove(); URL.revokeObjectURL(url)
    toast('Excel descargado')
  }

  const clear = () => setF(BASE_F)
  const refined = f.q || f.priority !== 'all' || f.category !== 'all' || f.label !== 'all' || (f.channel && f.channel !== 'all') || (f.org && f.org !== 'all')   // filtros finos por encima de la vista

  const statusOpts = [
    { value: 'open', label: 'Activos', sub: 'Sin resueltos ni cerrados' },
    { value: 'all', label: 'Todos los estados', sub: 'Incluye el archivo' },
    ...Object.entries(meta?.statuses || {}).map(([value, label]) => ({ value, label })),
  ]
  const opts = (obj, all) => [{ value: 'all', label: all }, ...Object.entries(obj || {}).map(([value, label]) => ({ value, label }))]

  return (
    <>
      <header className="page-head ds-head">
        <span className="ds-head-ic"><Icon.ticket /></span>
        <div className="ds-head-tx">
          <h1>Gestión de tickets</h1>
          {tab !== 'tickets' && <span className="sub">
            {tab === 'agents' ? 'Carga de trabajo y disponibilidad del equipo' : 'Tareas programadas que fallan, agrupadas por cron'}
          </span>}
        </div>
        {tab === 'tickets' && <WaUsageMeter />}
        <div className="spacer" />

        <div className="ds-tabs" role="tablist">
          <button className={tab === 'tickets' ? 'on' : ''} onClick={() => setTab('tickets')}><Icon.ticket /> Tickets</button>
          {/* Solo un encargado ve la carga de trabajo del equipo */}
          {can('agents.view') && (
            <button className={tab === 'agents' ? 'on' : ''} onClick={() => setTab('agents')}><Icon.user /> Agentes</button>
          )}
          {/*
            Los crones viven aquí y no en un apartado suelto: son tickets, solo que
            de máquina. El distintivo avisa sin tener que entrar a mirar.
          */}
          <button className={tab === 'cron' ? 'on' : ''} onClick={() => setTab('cron')}>
            <Icon.bolt /> Crones
            {crones > 0 && <span className="seg-n">{crones}</span>}
          </button>
        </div>
        {tab === 'tickets' && (
          <button className="btn ghost" onClick={toggleDensity}
            title={density === 'compacta' ? 'Vista cómoda (filas más altas)' : 'Vista compacta (más filas en pantalla)'}>
            <Icon.list /> {density === 'compacta' ? 'Cómoda' : 'Compacta'}
          </button>
        )}
        {tab === 'tickets' && canTimes && (
          <button className={`btn ghost ${showTimes ? 'on' : ''}`} onClick={toggleTimes}
            title={showTimes ? 'Ocultar los tiempos de atención y resolución' : 'Mostrar los tiempos de atención y resolución'}>
            <Icon.clock /> {showTimes ? 'Ocultar tiempos' : 'Tiempos'}
          </button>
        )}
        {can('tickets.export') && (
          <button className="btn ghost" disabled={exporting} onClick={exportar}
            title="Descargar en Excel lo que ves con los filtros actuales">
            <Icon.download /> {exporting ? 'Exportando…' : 'Exportar'}
          </button>
        )}
        {can('tickets.create') && (
          <button className="btn" onClick={() => onGo?.('ticket_new')}><Icon.plus /> Nuevo ticket</button>
        )}
      </header>

      <div className="page-scroll">
        <div className="page" style={{ maxWidth: 'none' }}>

          {/* Desde Agentes se salta a los tickets de uno concreto: el paso natural
              después de mirar quién está libre es repartirle trabajo. */}
          {tab === 'agents' && (
            <Agents onSeeTickets={(who) => { setF({ ...BASE_F, assigned: who }); setTab('tickets') }} />
          )}

          {tab === 'cron' && <CronAlerts embedded onCount={setCrones} />}

          {tab === 'tickets' && <>

          {/* --- Vistas rápidas: «¿qué me toca ahora?» en un clic --- */}
          <div className="tk-views">
            {/* La de SLA solo se cuela si hay algo fuera de plazo (ver VISTA_SLA). */}
            {[...VIEWS,
              ...(counts.sla_late > 0 ? [VISTA_SLA] : []),
              ...(counts.snoozed > 0 ? [VISTA_SNOOZE] : []),
              ...(counts.ai_mine > 0 || f.ai === 'mine' ? [VISTA_IA] : []),
            ].map((v) => (
              <button key={v.k} className={`tkv ${viewOn(v) ? 'on' : ''} ${v.accent || ''}`} onClick={() => applyView(v)} title={v.hint}>
                {v.label}
                {counts[v.k] !== undefined && <span className="tkv-n">{counts[v.k]}</span>}
              </button>
            ))}

            {/* Vistas guardadas: personales + COMPARTIDAS del equipo (marcadas con 👥). */}
            {savedViews.map((v) => (
              <button key={`sv${v.id}`} className={`tkv sv ${v.shared ? 'team' : ''} ${vistaGuardadaOn(v) ? 'on' : ''}`} style={{ '--sv': v.color }}
                onClick={() => aplicarVista(v)} title={vistaGuardadaOn(v) ? 'Vista activa · pulsa para salir' : (v.shared ? 'Vista del equipo' : 'Vista guardada')}>
                {v.shared ? <span className="tkv-team" aria-label="Vista del equipo">👥</span> : <span className="tkv-dot" />}
                {v.name}
                {(!v.shared || canShare) && (
                  <span className="tkv-x" title="Borrar vista" onClick={(e) => borrarVista(v, e)}>×</span>
                )}
              </button>
            ))}

            {/* Guardar la combinación de filtros actual como una vista. Solo tiene
                sentido cuando hay filtros finos puestos (si no, es la vista de siempre). */}
            {naming ? (
              <span className="tkv-save">
                <input autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={80}
                  onKeyDown={(e) => { if (e.key === 'Enter') guardarVista(); if (e.key === 'Escape') { setNaming(false); setNewName(''); setShareNew(false) } }}
                  placeholder="Nombre de la vista…" />
                {/* Compartir con el equipo: solo los encargados lo ven. */}
                {canShare && (
                  <label className="tkv-share" title="Que la vean todos los agentes">
                    <input type="checkbox" checked={shareNew} onChange={(e) => setShareNew(e.target.checked)} /> 👥 Equipo
                  </label>
                )}
                <button className="tkv-save-ok" onClick={guardarVista}>Guardar</button>
                <button className="tkv-save-no" onClick={() => { setNaming(false); setNewName(''); setShareNew(false) }}>✕</button>
              </span>
            ) : refined ? (
              <button className="tkv add" onClick={() => setNaming(true)} title="Guardar los filtros actuales como una vista rápida">
                <Icon.plus /> Guardar vista
              </button>
            ) : null}
          </div>

          {/* --- Filtros finos: se aplican DENTRO de la vista elegida --- */}
          <div className="card tk-filters">
            {/*
              Dos búsquedas distintas y un botón para cambiar entre ellas: buscar «el
              pedido 4471» dentro de la conversación es otra pregunta que buscar por
              código o cliente, y mezclarlas devuelve resultados que no se entienden.
            */}
            <label className="field grow">
              <span className="lbl">Buscar</span>
              <div className="tk-search">
                <input value={f.q} onChange={(e) => setF((s) => ({ ...s, q: e.target.value }))}
                  placeholder={f.search_in === 'messages' ? 'Texto dentro de la conversación…' : 'Código, asunto o cliente…'} />
                <div className="tk-search-mode">
                  <button type="button" className={f.search_in !== 'messages' ? 'on' : ''}
                    onClick={() => setF((s) => ({ ...s, search_in: 'ficha' }))}
                    title="Buscar por código, asunto, cliente o correo">Ficha</button>
                  <button type="button" className={f.search_in === 'messages' ? 'on' : ''}
                    onClick={() => setF((s) => ({ ...s, search_in: 'messages' }))}
                    title="Buscar dentro del texto de los mensajes y las notas">Mensajes</button>
                </div>
              </div>
            </label>
            <div className="field"><span className="lbl">Estado</span>
              <Select block value={f.status} onChange={(v) => setF((s) => ({ ...s, status: v }))} options={statusOpts} />
            </div>
            <div className="field"><span className="lbl">Prioridad</span>
              <Select block value={f.priority} onChange={(v) => setF((s) => ({ ...s, priority: v }))} options={opts(meta?.priorities, 'Todas')} />
            </div>
            {/* Multiselect: útil a quien lleva varias áreas (elige varias categorías a la
                vez). Filtrar por categoría muestra SIEMPRE también los «sin categoría»
                (los nuevos sin gestionar) — lo aplica el backend. */}
            <div className="field"><span className="lbl">Categoría</span>
              <Select block multiple placeholder="Todas"
                value={!f.category || f.category === 'all' ? [] : String(f.category).split(',')}
                onChange={(vals) => setF((s) => ({ ...s, category: vals.length ? vals.join(',') : 'all' }))}
                options={(meta?.categories || []).map((c) => ({ value: String(c.id), label: c.name }))} />
            </div>
            {/* Filtro por etiqueta. Solo si hay catálogo de etiquetas. */}
            {meta?.labels?.length > 0 && (
              <div className="field"><span className="lbl">Etiqueta</span>
                <Select block value={f.label} onChange={(v) => setF((s) => ({ ...s, label: v }))}
                  options={[{ value: 'all', label: 'Todas' }, ...meta.labels.map((l) => ({ value: String(l.id), label: l.name }))]} />
              </div>
            )}
            {/* Canal, con el mismo criterio que el badge de la lista (Web = portal o a mano). */}
            <div className="field"><span className="lbl">Canal</span>
              <Select block value={f.channel || 'all'} onChange={(v) => setF((s) => ({ ...s, channel: v }))}
                options={[
                  { value: 'all', label: 'Todos' },
                  { value: 'email', label: 'Correo' },
                  { value: 'whatsapp', label: 'WhatsApp' },
                  { value: 'web', label: 'Web' },
                ]} />
            </div>
            {/* Filtro por organización (grupo/marca/sede). Se oculta solo si no hay grupos. */}
            <OrgFilter value={f.org} onChange={(v) => setF((s) => ({ ...s, org: v }))} />

            {/* Filtrar por agente: solo tiene sentido para quien reparte el trabajo.
                Un agente ya tiene su atajo «Mis tickets» en las vistas de arriba. */}
            {can('tickets.assign') && (
              <div className="field"><span className="lbl">Asignado a</span>
                <Select block value={f.assigned} onChange={(v) => setF((s) => ({ ...s, assigned: v }))}
                  options={[
                    { value: 'all', label: 'Todos' },
                    { value: 'none', label: 'Sin asignar' },
                    { value: 'me', label: 'Yo' },
                    // Solo agentes ACTIVOS: los ex-empleados no ensucian el filtro.
                    ...(meta?.users || []).filter((u) => u.active !== false).map((u) => ({ value: String(u.id), label: u.name })),
                  ]} />
              </div>
            )}

            {(refined || !viewOn(VIEWS[0])) && (
              <button className="btn ghost sm" onClick={clear} style={{ marginBottom: 2 }}>Limpiar</button>
            )}
          </div>

          {/* --- Barra de acciones en lote (aparece con selección) --- */}
          {sel.size > 0 && (
            <div className="tk-bulk">
              <span className="tk-bulk-n">{sel.size} seleccionado{sel.size > 1 ? 's' : ''}</span>

              {/* FUSIONAR desde la lista: es AQUÍ donde se ve que dos líneas del
                  mismo cliente dicen lo mismo. Exige exactamente dos, del mismo
                  cliente y ninguno ya fusionado; si no se cumple, el botón sigue
                  visible pero apagado y el `title` dice por qué. Esconderlo dejaría
                  al agente sin saber que esto se puede hacer. */}
              {can('tickets.reply') && (() => {
                const marcados = (rows || []).filter((x) => sel.has(x.id))
                const suf = marcados.length >= 2
                const mismo = suf && marcados.every((x) => Number(x.contact_id) === Number(marcados[0].contact_id))
                const libres = marcados.every((x) => !x.merged_into_id)
                const vale = suf && mismo && libres && marcados[0].contact_id
                return (
                  <button className="btn ghost sm" disabled={!vale}
                    title={vale ? 'Juntar los seleccionados en una sola conversación'
                      : !suf ? 'Marca dos o más tickets para fusionarlos'
                        : !libres ? 'Alguno ya está fusionado en otro'
                          : 'Solo se pueden fusionar tickets del mismo cliente'}
                    onClick={() => marcados.length === 2
                      ? setOpenFusion({ id: marcados[0].id, preselect: marcados[1].id })
                      : setBulkMerge({ n: marcados.length })}>
                    <Icon.merge /> Fusionar{marcados.length > 2 ? ` (${marcados.length})` : ''}
                  </button>
                )
              })()}

              <button className="btn ghost sm" onClick={() => bulk({ op: 'assign', user_id: user.id }, 'Asignados a ti')}>
                <Icon.user /> Asignármelos
              </button>
              {can('tickets.close') && (
                <>
                  <button className="btn ghost sm" onClick={() => bulkStatusUndo('resuelto', 'Resueltos')}>
                    <Icon.check /> Resolver
                  </button>
                  <button className="btn ghost sm" onClick={() => bulkStatusUndo('cerrado', 'Cerrados')}>
                    Cerrar
                  </button>
                </>
              )}
              {can('tickets.assign') && (
                <div style={{ minWidth: 170 }}>
                  <Select sm block value="" placeholder="Asignar a…"
                    onChange={(uid) => bulk({ op: 'assign', user_id: uid || null }, 'Asignados')}
                    options={opcionesAsignar(meta?.users)} />
                </div>
              )}
              {/* Etiquetar en lote: pone la etiqueta elegida a todos los seleccionados
                  (quitar una etiqueta se hace desde cada ficha). */}
              {meta?.labels?.length > 0 && (
                <div style={{ minWidth: 160 }}>
                  <Select sm block value="" placeholder="Etiquetar…"
                    onChange={(lid) => lid && bulk({ op: 'label', label_id: lid, mode: 'add' }, 'Etiquetados')}
                    options={meta.labels.map((l) => ({ value: String(l.id), label: l.name }))} />
                </div>
              )}
              {/* Prioridad y categoría en lote (misma gestión que en la ficha). */}
              {can('tickets.categorize') && (
                <>
                  <div style={{ minWidth: 140 }}>
                    <Select sm block value="" placeholder="Prioridad…"
                      onChange={(pr) => pr && bulk({ op: 'priority', priority: pr }, 'Prioridad cambiada')}
                      options={prioOptions(meta)} />
                  </div>
                  <div style={{ minWidth: 160 }}>
                    <Select sm block value="" placeholder="Categoría…"
                      onChange={(cid) => bulk({ op: 'category', category_id: cid || null }, 'Categoría cambiada')}
                      options={[{ value: '', label: 'Sin categoría' }, ...(meta?.categories || []).map((c) => ({ value: String(c.id), label: c.name }))]} />
                  </div>
                </>
              )}
              <span className="spacer" />
              <button className="btn ghost sm" onClick={clearSel}>Cancelar</button>
            </div>
          )}

          {/* --- Tabla --- */}
          {err && rows === null ? (
            <div className="card"><LoadError onRetry={load} msg="No se pudo cargar la bandeja" /></div>
          ) : rows !== null && rows.length === 0 ? (
            <div className="card tk-empty">
              <div className="e-ic"><Icon.check style={{ width: 26, height: 26, fill: 'var(--ink-2)' }} /></div>
              <h3>{refined ? 'Sin resultados' : viewOn(VIEWS[1]) ? '¡Todo respondido!' : 'Nada por aquí'}</h3>
              <p>{refined
                ? 'Ningún ticket coincide con los filtros.'
                : viewOn(VIEWS[1]) ? 'No hay ningún cliente esperando respuesta.'
                : 'Cuando llegue una solicitud aparecerá aquí.'}</p>
            </div>
          ) : (
            <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
              <table className={`tk-table ${density === 'compacta' ? 'compact' : ''}`}>
                <thead>
                  <tr>
                    <th className="tk-chk" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" checked={allSelected} onChange={toggleAll} title="Seleccionar todos" />
                    </th>
                    <th>Ticket</th><th>Canal</th><th>Cliente</th><th>Asunto</th><th>Categoría</th><th>Asignado</th>
                    <th>Prioridad</th><th>Estado</th>
                    {verTiempos && <><th>T. atención</th><th>T. resolución</th></>}
                    <th>Última actividad</th>
                  </tr>
                </thead>
                <tbody>
                  {rows === null
                    ? Array.from({ length: 8 }).map((_, i) => <SkelRow key={i} canTimes={verTiempos} />)
                    : rows.map((t) => {
                    // «Nos toca a nosotros»: el cliente escribió lo último Y el ticket sigue vivo.
                    // Un resuelto/cerrado nunca está «sin responder» aunque el cliente hablara al final.
                    const waiting = t.last_direction === 'in' && !['resuelto', 'cerrado'].includes(t.status)
                    const sleeping = t.snoozed_at && (Number(t.snooze_wake_on_reply)
                      || (t.snoozed_until && parseDate(t.snoozed_until) > new Date()))
                    // Presencia: otro agente lo tiene abierto AHORA (bloqueo vigente).
                    // Vigente = ha latido hace menos de lock_lease s (no los minutos de inactividad).
                    const lockMin = meta?.lock_minutes || 0
                    const lease = (meta?.lock_lease || 90) * 1000
                    const viewing = (lockMin > 0 && t.locked_by && Number(t.locked_by) !== Number(user?.id)
                      && t.locked_at && (Date.now() - parseDate(t.locked_at).getTime()) < lease)
                      ? t.locked_name : null
                    return (
                      <tr key={t.id} className={`tk-row ${waiting ? 'wait' : ''} ${sleeping ? 'sleeping' : ''} ${esInterno(t.contact_email) ? 'internal' : ''} ${sel.has(t.id) ? 'picked' : ''}`} onClick={() => setOpen(t.id)}
                        tabIndex={0} onKeyDown={teclaAbrir(() => setOpen(t.id))}
                        aria-label={`Ticket ${t.code}, ${nombreContacto(t.contact_name, t.contact_wa, 'sin nombre')}: ${t.subject || 'sin asunto'}. Pulsa Intro para abrir.`}>
                        <td className="tk-chk" onClick={(e) => e.stopPropagation()}
                          {...(waiting ? { 'data-tip': 'Esperando respuesta', 'data-tip-tone': 'wait' } : {})}>
                          <input type="checkbox" checked={sel.has(t.id)} onChange={() => toggleSel(t.id)} />
                        </td>
                        <td className="tk-code">{t.code}</td>
                        <td><ChannelBadge channel={t.channel} source={t.source}
                          lastIn={t.channel === 'whatsapp' && !['resuelto', 'cerrado'].includes(t.status) ? t.wa_last_in : undefined} /></td>
                        <td className="tk-cli"><b>{esInterno(t.contact_email) && <AvisoInterno />}{nombreContacto(t.contact_name, t.contact_wa)}</b><small>{t.contact_email || (t.contact_wa && t.contact_name ? fmtTel(t.contact_wa) : t.contact_wa ? 'WhatsApp' : '—')}</small></td>
                        <td className="tk-subj">
                          {waiting && <span className="dot-wait" title="El cliente escribió lo último: sin responder" />}
                          {t.subject}
                          {t.mentioned && (
                            <span className="tk-mention-chip" title="Te han mencionado en una nota interna de este ticket">@ Te han mencionado</span>
                          )}
                          {/* Solo se marca el SLA que pide atención (vencido o por vencer). */}
                          {(() => { const p = slaPeor(t.sla); return p ? slaChip(p[0], p[1]) : null })()}
                          {t.ai_pending > 0 && (
                            <span className="tk-ia-pend" title={`${t.ai_pending} respuesta(s) de la IA sin validar`}>Pendiente de validación</span>
                          )}
                          {sleeping && (
                            <span className="tk-sleep-chip" title={t.snooze_reason || 'Pospuesto'}>
                              💤 {Number(t.snooze_wake_on_reply) ? 'Hasta que responda' : `Hasta ${fmtDate(t.snoozed_until)}`}
                            </span>
                          )}
                          {viewing && (
                            <span className="tk-view-chip" title={`${viewing} está viendo este ticket ahora`}>
                              <span className="tk-view-dot" />{(viewing || '').split(' ')[0]}
                            </span>
                          )}
                          {t.labels?.length > 0 && (
                            <div className="tk-row-tags">
                              {t.labels.map((l) => (
                                <span key={l.id} className="tk-tag sm" style={{ '--tc': l.color }}><span className="tk-tag-dot" />{l.name}</span>
                              ))}
                            </div>
                          )}
                          {/* Al buscar en los mensajes, el trozo encontrado: si no, no se
                              entiende por qué ha salido un ticket cuyo asunto no lo menciona. */}
                          {t.match && (
                            <div className="tk-match">
                              <span className="tk-match-de">
                                {t.match.interna ? 'nota interna' : t.match.de === 'cliente' ? 'del cliente' : 'de soporte'}
                              </span>
                              {resaltar(t.match.texto, f.q)}
                            </div>
                          )}
                        </td>
                        {/* Categoría editable en la propia tabla (como el asignar).
                            stopPropagation para que abrir el desplegable no abra el modal. */}
                        <td onClick={(e) => e.stopPropagation()}>
                          {can('tickets.categorize') ? (
                            <Select sm block value={t.category_id ? String(t.category_id) : ''}
                              onChange={(v) => quickCategory(t, v)}
                              options={[{ value: '', label: 'Sin categoría' }, ...(meta?.categories || []).map((c) => ({ value: String(c.id), label: c.name }))]} />
                          ) : (
                            (meta?.categories || []).find((c) => String(c.id) === String(t.category_id))?.name
                              || <span className="tk-time">Sin categoría</span>
                          )}
                        </td>

                        {/* Asignar sin abrir el ticket: un encargado reparte la cola de un vistazo.
                            stopPropagation para que abrir el desplegable no abra el modal. */}
                        <td onClick={(e) => e.stopPropagation()}>
                          {can('tickets.assign') ? (
                            <Select sm block value={String(t.assigned_to || '')}
                              onChange={(uid) => quickAssign(t, uid)}
                              options={opcionesAsignar(meta?.users, t.assigned_to)} />
                          ) : (t.agent_name || <span className="tk-time">Sin asignar</span>)}
                        </td>
                        <td>{prChip(t.priority, meta)}</td>
                        <td>
                          {/* Estado + indicador de RESPUESTA en LÍNEA (nunca apilados). El
                              indicador solo en tickets vivos: círculo ✓/! en vista cómoda, y
                              un punto de color en vista compacta (ocupa menos). */}
                          <span className="st-cell">
                            {stChip(t.status, meta)}
                            {!['resuelto', 'cerrado'].includes(t.status) && (waiting || t.last_direction === 'out') && (
                              waiting
                                ? <span className={`st-ind pend ${density === 'compacta' ? 'sm' : ''}`} title="Sin responder: el cliente escribió lo último y aún no le hemos contestado">!</span>
                                : <span className={`st-ind resp ${density === 'compacta' ? 'sm' : ''}`} title="Respondido: ya hemos contestado y esperamos al cliente">✓</span>
                            )}
                          </span>
                        </td>
                        {verTiempos && <>
                          <td className="tk-time">{fmtMins(t.response_mins)}</td>
                          <td className="tk-time">{fmtMins(t.resolve_mins)}</td>
                        </>}
                        <td className="tk-time" title={fmtDate(t.last_message_at || t.created_at)}>
                          {ago(t.last_message_at || t.created_at)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Paginador: solo estorba si no hay nada que paginar. */}
          {rows !== null && pag.total > 0 && (
            <Paginador page={page} pages={pag.pages} total={pag.total} perPage={perPage}
              mostrados={rows.length} onPage={setPage} onPerPage={cambiarPorPagina} />
          )}

          </>}
        </div>
      </div>

      {open && <TicketModal id={open} meta={meta} user={user} onClose={() => { setOpen(null); load(); onTicketCode?.(null) }} onChange={load}
        onOpenTicket={(tid) => setOpen(tid)} onCode={onTicketCode} />}

      {/* Coherencia área↔asignado al asignar/categorizar desde la propia lista. */}
      {coh.modales}

      {/* Fusión lanzada desde la lista. Al terminar se limpia la selección: dejar
          marcados dos tickets que ya son uno solo invita a repetir la acción. */}
      {openFusion && (
        <ModalFusion id={openFusion.id} preselect={openFusion.preselect} meta={meta}
          onClose={() => setOpenFusion(null)}
          onDone={(jefeId, jefeCode) => {
            setOpenFusion(null); setSel(new Set()); load()
            toast(`Tickets fusionados en ${jefeCode}`)
          }} />
      )}

      {bulkMerge && (
        <BulkMergeDialog n={bulkMerge.n} onCancel={() => setBulkMerge(null)}
          onConfirm={async (motivo) => {
            setBulkMerge(null)
            await bulk({ op: 'merge', reason: motivo }, 'Tickets fusionados')
          }} />
      )}
    </>
  )
}

/* ------------------------- Modal: ficha + conversación ------------------------- */

/**
 * PAGINADOR de la lista. Además de mover entre páginas, su trabajo es decir CUÁNTOS
 * tickets hay: antes la lista se cortaba en 200 sin avisar y no había forma de saberlo.
 */
function Paginador({ page, pages, total, perPage, mostrados, onPage, onPerPage }) {
  const desde = (page - 1) * perPage + 1
  const hasta = desde + mostrados - 1

  /* Con muchas páginas no se pintan todas: primera, última, la actual y sus vecinas.
     Los saltos se marcan con «…» para que se vea que falta trozo. */
  const numeros = []
  for (let n = 1; n <= pages; n++) {
    if (n === 1 || n === pages || Math.abs(n - page) <= 1) numeros.push(n)
    else if (numeros[numeros.length - 1] !== '…') numeros.push('…')
  }

  return (
    <div className="tk-pag">
      <span className="tk-pag-n">
        {total === 1 ? '1 ticket' : <><b>{desde}–{hasta}</b> de {total} tickets</>}
      </span>

      <div className="spacer" />

      {pages > 1 && (
        <div className="tk-pag-btns">
          <button className="tk-pag-b" disabled={page <= 1} onClick={() => onPage(page - 1)} title="Anterior">‹</button>
          {numeros.map((n, i) => (n === '…'
            ? <span key={`s${i}`} className="tk-pag-s">…</span>
            : <button key={n} className={`tk-pag-b ${n === page ? 'on' : ''}`} onClick={() => onPage(n)}>{n}</button>
          ))}
          <button className="tk-pag-b" disabled={page >= pages} onClick={() => onPage(page + 1)} title="Siguiente">›</button>
        </div>
      )}

      <label className="tk-pag-pp">
        Ver
        <select value={perPage} onChange={(e) => onPerPage(Number(e.target.value))}>
          {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
    </div>
  )
}

/* --------------------------- Fusionar dos tickets --------------------------
 * Se abre desde TRES sitios (lista con dos marcados, pestaña «Del cliente» y el
 * panel del ticket), así que vive suelto en vez de dentro del modal del ticket.
 *
 * Los candidatos los da el servidor (`mergeable`), no la lista de «Del cliente»
 * que la pantalla ya tiene cargada: esa se busca por CORREO y puede traer tickets
 * de otra ficha de contacto —el mismo señor con ficha de correo y de WhatsApp—, y
 * fusionar exige el mismo contacto exacto.
 * -------------------------------------------------------------------------- */
const MOTIVOS_FUSION = ['Duplicado', 'Mismo asunto', 'Abierto por error', 'Continuación del anterior']
/* El principal por defecto es el MÁS ANTIGUO: es el que el cliente conoce y el que
   suele traer el contexto original. Se puede cambiar en el diálogo. */
const masAntiguo = (a, b) => (new Date(a.created_at) <= new Date(b.created_at) ? a : b)

/*
 * Diálogo de MOTIVO para la fusión en lote (3+ tickets del mismo cliente). Para dos, se
 * usa ModalFusion (permite elegir principal); para 3+, el principal es el más antiguo y
 * aquí solo se pide el motivo obligatorio.
 */
function BulkMergeDialog({ n, onCancel, onConfirm }) {
  const [motivo, setMotivo] = useState('')
  const [yendo, setYendo] = useState(false)

  useEffect(() => {
    const h = (e) => e.key === 'Escape' && !yendo && onCancel()
    document.addEventListener('keydown', h)
    return () => document.removeEventListener('keydown', h)
  }, [onCancel, yendo])

  const go = async () => { if (!motivo.trim() || yendo) return; setYendo(true); await onConfirm(motivo.trim()) }

  return (
    <div className="modal-bg" onMouseDown={(e) => e.target.classList.contains('modal-bg') && !yendo && onCancel()}>
      <div className="modal" style={{ maxWidth: 460 }}>
        <div className="modal-h"><h3>Fusionar {n} tickets</h3>
          <button className="icon-btn" onClick={onCancel}>✕</button></div>
        <div className="modal-body">
          <p className="cfg-hint">Los {n} tickets (del mismo cliente) pasan a ser <b>una sola conversación</b>,
            ordenada por fecha. El más antiguo se queda como principal.</p>
          <div className="field">
            <span className="lbl">Motivo de la fusión</span>
            <textarea rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)}
              placeholder="Ej: el cliente abrió varias incidencias por el mismo problema" autoFocus />
          </div>
        </div>
        <div className="modal-foot">
          <button className="btn ghost" onClick={onCancel} disabled={yendo}>Cancelar</button>
          <button className="btn primary" onClick={go} disabled={!motivo.trim() || yendo}>
            {yendo ? 'Fusionando…' : 'Fusionar'}
          </button>
        </div>
      </div>
    </div>
  )
}

function ModalFusion({ id, preselect = null, meta, onClose, onDone }) {
  const toast = useToast()
  const [datos, setDatos] = useState(null)
  const [otro, setOtro] = useState(null)
  const [principal, setPrincipal] = useState(null)
  const [motivo, setMotivo] = useState('')
  const [yendo, setYendo] = useState(false)

  useEffect(() => {
    let vivo = true
    api.mergeableTickets(id).then((r) => {
      if (!vivo) return
      if (!r.ok) { toast(r.error || 'No se pudo preparar la fusión', 'err'); onClose(); return }
      setDatos(r)
      // Al venir de la lista o de «Del cliente» ya se sabe el otro ticket.
      if (preselect) setOtro((r.others || []).find((o) => Number(o.id) === Number(preselect)) || null)
    })
    return () => { vivo = false }
  }, [id, preselect]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const h = (e) => e.key === 'Escape' && !yendo && onClose()
    document.addEventListener('keydown', h)
    return () => document.removeEventListener('keydown', h)
  }, [onClose, yendo])

  const fusionar = async () => {
    if (!otro || !motivo.trim()) return
    const yo = datos.ticket
    const jefe = principal || masAntiguo(yo, otro)
    const absorbido = Number(jefe.id) === Number(yo.id) ? otro : yo

    setYendo(true)
    const r = await api.mergeTickets(Number(jefe.id), Number(absorbido.id), motivo.trim())
    if (!r.ok) { toast(r.error || 'No se pudo fusionar', 'err'); setYendo(false); return }
    onDone(Number(jefe.id), jefe.code)
  }

  const yo = datos?.ticket
  const otros = datos?.others || []
  const jefe = otro ? (principal || masAntiguo(yo, otro)) : null
  const absorbido = otro ? (Number(jefe.id) === Number(yo.id) ? otro : yo) : null

  return (
    <div className="modal-bg" onMouseDown={(e) => e.target.classList.contains('modal-bg') && !yendo && onClose()}>
      <div className="modal fus-dlg">
        <div className="modal-h"><h3>Fusionar tickets</h3>
          <button className="icon-btn" onClick={onClose}>✕</button></div>

        <div className="modal-body">
          {!datos ? <div className="center-load"><div className="spinner" /></div>
            : !otros.length ? (
              <div className="tk-empty" style={{ padding: 30 }}>
                <p>Este cliente no tiene otro ticket con el que fusionar.</p>
              </div>
            ) : (
              <>
                <p className="cfg-hint">
                  Los mensajes de los dos tickets pasan a formar <b>una sola conversación</b>, ordenados por fecha.
                </p>

                <div className="field">
                  <span className="lbl">¿Con cuál lo fusionas?</span>
                  <div className="fus-lista">
                    {otros.map((o) => (
                      <label key={o.id} className={`fus-op ${Number(otro?.id) === Number(o.id) ? 'on' : ''}`}>
                        <input type="radio" name="fus" checked={Number(otro?.id) === Number(o.id)}
                          onChange={() => { setOtro(o); setPrincipal(null) }} />
                        <span className="fus-op-tx">
                          <span className="fus-op-h">
                            <b className="mono">{o.code}</b>
                            {stChip(o.status, meta, true)}
                            <small>{o.messages} {o.messages === 1 ? 'mensaje' : 'mensajes'} · {fmtDate(o.created_at)}</small>
                          </span>
                          <span className="fus-asunto">{o.subject}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Cuál sobrevive. Se propone el más antiguo, pero se puede cambiar:
                    a veces el bueno es el nuevo (el viejo se abrió por error). */}
                {otro && (
                  <div className="field">
                    <span className="lbl">¿Cuál se queda como principal?</span>
                    <div className="fus-jefe">
                      {[yo, otro].map((x) => (
                        <label key={x.id} className={`fus-op ${Number(jefe.id) === Number(x.id) ? 'on' : ''}`}>
                          <input type="radio" name="fusjefe" checked={Number(jefe.id) === Number(x.id)}
                            onChange={() => setPrincipal(x)} />
                          <span className="fus-op-tx">
                            <span className="fus-op-h">
                              <b className="mono">{x.code}</b>
                              {Number(masAntiguo(yo, otro).id) === Number(x.id) && <small className="fus-tag">el más antiguo</small>}
                            </span>
                            <span className="fus-asunto">{x.subject}</span>
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {/* MOTIVO, obligatorio: es lo único que explicará dentro de seis meses
                    por qué dos conversaciones son ahora una. Con atajos de un clic,
                    porque obligar a escribirlo a mano acaba en un «-». */}
                {otro && (
                  <div className="field">
                    <span className="lbl">Motivo de la fusión <em>*</em></span>
                    <div className="fus-motivos">
                      {MOTIVOS_FUSION.map((m) => (
                        <button key={m} type="button" className={`chip sm ${motivo === m ? 'on' : ''}`}
                          onClick={() => setMotivo(m)}>{m}</button>
                      ))}
                    </div>
                    <input value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)}
                      placeholder="Elige uno de arriba o escríbelo" />
                  </div>
                )}

                {otro && (
                  <div className="fus-aviso">
                    <Icon.warn />
                    <div>
                      <b>{absorbido.code} se cerrará</b>
                      <small>
                        Sus mensajes pasan a <b>{jefe.code}</b>. El ticket seguirá existiendo para redirigir: si el
                        cliente responde a ese correo antiguo, su respuesta entrará en <b>{jefe.code}</b>.
                        <br />Esto <b>no se puede deshacer</b>.
                      </small>
                    </div>
                  </div>
                )}
              </>
            )}
        </div>

        <div className="modal-foot">
          <button className="btn ghost" onClick={onClose}>Cancelar</button>
          <button className="btn" onClick={fusionar} disabled={!datos || !otro || !motivo.trim() || yendo}>
            {yendo ? 'Fusionando…' : 'Fusionar'}
          </button>
        </div>
      </div>
    </div>
  )
}

/* Cuenta atrás m:ss del bloqueo. `hasta` = instante (ms) o función que lo da (la del dueño
   se mueve con cada tecla/ratón). Se repinta solo este trozo cada segundo, no el modal. */
function CuentaAtras({ hasta, onCero, formato }) {
  const [, setTic] = useState(0)
  useEffect(() => { const iv = setInterval(() => setTic((n) => n + 1), 1000); return () => clearInterval(iv) }, [])
  const ms = Math.max(0, (typeof hasta === 'function' ? hasta() : hasta) - Date.now())
  const avisado = useRef(null)
  useEffect(() => {
    if (ms === 0 && onCero && avisado.current !== hasta) { avisado.current = hasta; onCero() }
  })
  const s = Math.ceil(ms / 1000)
  const reloj = <b className="tk-cuenta">{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</b>
  return formato ? formato(reloj, ms === 0) : reloj
}

/* Id del último mensaje del cliente si está sin contestar y se le puede responder; si no, null (la IA no se abre sola). */
function turnoIa(d) {
  const t = d.ticket
  if (d.ai_off || d.ai_soporte === false || ['resuelto', 'cerrado'].includes(t.status) || t.channel === 'cron') return null
  if (t.channel === 'whatsapp' && !d.wa?.window_open) return null
  const ultimo = [...(d.messages || [])].reverse().find((m) => !Number(m.is_internal_note))
  return ultimo && ultimo.direction === 'in' ? ultimo.id : null
}

function TicketModal({ id, meta, user, onClose, onChange, onOpenTicket, onCode }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [d, setD] = useState(null)
  const [view, setView] = useState('chat')   // chat | history | client
  const [clientTickets, setClientTickets] = useState(null)
  const endRef = useRef(null)
  const msgCountRef = useRef(0)
  const lastTicketRef = useRef(null)
  const [composerKey, setComposerKey] = useState(0)   // fuerza recargar el compositor al «Editar» una programada
  const [older, setOlder] = useState([])              // mensajes anteriores cargados a demanda (paginación)
  const [moreOld, setMoreOld] = useState(false)       // ¿hay mensajes antes de los cargados?
  const [loadingOld, setLoadingOld] = useState(false)
  // WhatsApp: ya se está leyendo el historial del cliente (sus tickets anteriores) y la
  // ficha de cada uno ({ id: {code,status,subject} }) para los separadores.
  const [hist, setHist] = useState(false)
  const [fichas, setFichas] = useState({})
  // Foto/vídeo de WhatsApp que Meta ya no da (caducado, o sin token): id del mensaje → true.
  const [rotos, setRotos] = useState({})
  const roto = (id) => setRotos((r) => (r[id] ? r : { ...r, [id]: true }))
  const [loadErr, setLoadErr] = useState(false)       // no se pudo cargar el ticket (red/servidor)
  const [masOpen, setMasOpen] = useState(false)       // menú «Más ⋯» de acciones secundarias
  const [urgencia, setUrgencia] = useState(null)       // aviso de urgencia según lo último que escribió el cliente
  const [validar, setValidar] = useState(null)         // { status?, items } ventana de validación de la IA
  const masRef = useRef(null)

  const can = (p) => (user?.permissions || []).includes(p)

  // Cerrar el menú «Más» al clicar fuera.
  useEffect(() => {
    if (!masOpen) return
    const h = (e) => { if (masRef.current && !masRef.current.contains(e.target)) setMasOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [masOpen])

  // Reflejar el código del ticket abierto en la URL (App): así la barra del navegador
  // ES el enlace para compartir. Se actualiza al cargar y al saltar a otro ticket.
  useEffect(() => { if (onCode && d?.ticket?.code) onCode(d.ticket.code) }, [d?.ticket?.code])

  // «Copiar enlace»: la URL directa al ticket por su código.
  const copiarEnlace = async () => {
    const url = `${window.location.origin}/agentes/tickets/${d?.ticket?.code}`
    try { await navigator.clipboard.writeText(url); toast('🔗 Enlace copiado') }
    catch { toast(url, 'err') }   // sin permiso de portapapeles: al menos se ve para copiarlo a mano
  }

  // Guarda de VIGENCIA: cada carga lleva un número de secuencia; si al resolver ya hay
  // otra más nueva (se saltó de ticket), se descarta. Y si la petición falla (red/500),
  // se marca error en vez de dejar el spinner girando para siempre.
  const reqSeq = useRef(0)
  // bg=true → refresco de FONDO: no renueva el candado (solo lo renueva el latido por
  // actividad). Las recargas tras una acción del agente van sin bg (está activo).
  const load = useCallback((bg = false) => {
    const seq = ++reqSeq.current
    return api.getTicket(id, bg).then((r) => {
      if (seq !== reqSeq.current) return          // llegó tarde: hay una carga más nueva
      if (r?.ok && r.ticket) { setD(r); setLoadErr(false) } else setLoadErr(true)
    })
  }, [id])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    let vivo = true
    setUrgencia(null)
    api.ticketRelated(id).then((r) => { if (vivo && r?.ok) { setUrgencia(r.urgency || null) } }).catch(() => {})
    return () => { vivo = false }
  }, [id])

  /* Paginación del hilo: al cambiar de ticket se olvidan los anteriores cargados; y
     mientras no se haya cargado ninguno, «hay más» lo dice el propio detalle. */
  useEffect(() => { setOlder([]); setMoreOld(false); setHist(false); setFichas({}) }, [id])
  useEffect(() => { if (d && older.length === 0) setMoreOld(!!d.messages_more) }, [d, older.length])

  // conHist: pasar a las conversaciones anteriores del cliente (WhatsApp).
  const cargarAnteriores = async (conHist = hist) => {
    const shown = [...older, ...(d?.messages || [])]
    const oldestId = shown.reduce((m, x) => Math.min(m, x.id), Infinity)
    if (!isFinite(oldestId) || loadingOld) return
    setLoadingOld(true)
    const r = await api.olderMessages(id, oldestId, conHist).catch(() => null)
    setLoadingOld(false)
    if (r?.ok) {
      setOlder((o) => [...(r.messages || []), ...o]); setMoreOld(!!r.more)
      if (conHist) { setHist(true); setFichas((f) => ({ ...f, ...(r.tickets || {}) })) }
    }
    else toast('No se pudieron cargar los mensajes anteriores', 'err')
  }

  /* Al SALTAR a otro ticket (desde «Del cliente», o tras una fusión) se vuelve a la
     conversación. El modal no se desmonta, así que sin esto aterrizas en el nuevo
     ticket mirando la pestaña anterior y parece que no ha pasado nada. */
  useEffect(() => { setView('chat') }, [id])

  /* Bloqueo: al cerrar el ticket —o al saltar a otro— se suelta, para que otro
     agente pueda entrar sin esperar a que caduque. La limpieza del efecto recibe
     el id ANTERIOR, que es justo el que hay que soltar. */
  useEffect(() => () => { api.unlockTicket(id) }, [id])

  /* LATIDO del candado: el servidor lo da por libre si no late en `lease` segundos (90).
     Mientras el candado sea NUESTRO y el agente siga activo (tecla, clic, ratón o rueda en
     los últimos `minutes`), se renueva cada tercio de lease —también con la pestaña en 2º
     plano, para consultar algo y volver sin perderlo—. Si no toca nada en esos minutos
     (se fue y dejó el PC), deja de latir y en minuto y medio queda libre para los demás.
     Al cerrar la pestaña o el navegador se suelta en el acto (pagehide + keepalive). */
  const lockMine = d?.lock?.mine
  const lockMin = d?.lock?.minutes
  const lockLease = d?.lock?.lease || 90
  const tkCerrado = ['resuelto', 'cerrado'].includes(d?.ticket?.status)
  // Última actividad del agente en esta ventana: la usan el latido y su cuenta atrás.
  // Se cuenta SIEMPRE, también mientras el ticket lo tiene otro: así, cuando se libera,
  // sabemos si este agente está delante (y lo toma) o se fue (y no lo acapara).
  const ultimaRef = useRef(Date.now())
  useEffect(() => {
    const marcar = () => { ultimaRef.current = Date.now() }
    const EVENTOS = ['keydown', 'pointerdown', 'pointermove', 'wheel', 'touchstart']
    EVENTOS.forEach((ev) => window.addEventListener(ev, marcar, { passive: true }))
    return () => EVENTOS.forEach((ev) => window.removeEventListener(ev, marcar))
  }, [])
  useEffect(() => {
    if (!lockMine || !lockMin || tkCerrado) return
    const inactivo = lockMin * 60 * 1000
    const cada = Math.max(15000, Math.floor(lockLease * 1000 / 3))
    let ultimoLatido = 0
    let soltado = false
    const latir = () => {
      ultimoLatido = Date.now()
      const idle = Math.round((Date.now() - ultimaRef.current) / 1000)
      api.heartbeatTicket(id, idle).then((r) => {
        if (r?.ok && r.lock) setD((prev) => (prev ? { ...prev, lock: r.lock } : prev))
      }).catch(() => {})
    }
    const marca = () => {
      ultimaRef.current = Date.now()
      if (soltado) { soltado = false; latir() }   // ha vuelto: lo retoma (si nadie lo ha cogido)
    }
    const EVENTOS = ['keydown', 'pointerdown', 'pointermove', 'wheel', 'touchstart']
    EVENTOS.forEach((ev) => window.addEventListener(ev, marca, { passive: true }))
    // Cada 5 s: agotados los minutos sin actividad, se suelta YA (la cuenta atrás llega a 0
    // y los demás entran); si no, se late cuando toca.
    const tic = () => {
      if (Date.now() - ultimaRef.current >= inactivo) {
        if (!soltado) { soltado = true; api.unlockTicket(id) }
        return
      }
      if (Date.now() - ultimoLatido >= cada) latir()
    }
    const iv = setInterval(tic, 5000)
    /* Al pasar a «mío» se TOMA en el acto si el agente está delante. Un refresco de fondo
       dice «mío» cuando el ticket queda libre, pero eso no lo reserva: antes, quien
       esperaba empezaba a escribir sin tenerlo, y si el dueño anterior movía el ratón lo
       recuperaba y le volvía a bloquear a mitad de respuesta. */
    if (Date.now() - ultimaRef.current < inactivo) latir()
    else soltado = true
    // Al volver a la pestaña, renovar ya: el navegador frena los temporizadores en 2º plano.
    const alVolver = () => { if (document.visibilityState === 'visible') { marca(); latir() } }
    document.addEventListener('visibilitychange', alVolver)
    // Cerrar la pestaña/el navegador o recargar no desmonta React: se suelta aquí.
    const alSalir = () => { api.unlockTicket(id, true) }
    window.addEventListener('pagehide', alSalir)
    return () => {
      clearInterval(iv)
      EVENTOS.forEach((ev) => window.removeEventListener(ev, marca))
      document.removeEventListener('visibilitychange', alVolver)
      window.removeEventListener('pagehide', alSalir)
    }
  }, [id, lockMine, lockMin, lockLease, tkCerrado])

  // Cuenta atrás de quien lo tiene OTRO: el servidor dice cuántos segundos le quedan.
  const lockHasta = useMemo(
    () => (d?.lock && !d.lock.mine && d.lock.remaining != null ? Date.now() + d.lock.remaining * 1000 : null),
    [d?.lock],
  )

  /*
   * Tickets del MISMO cliente. Se buscan por su CORREO, no por la ficha de
   * contacto: si el cliente escribió por correo y por WhatsApp tendrá dos fichas,
   * y por correo se recuperan igualmente sus tickets. Si no tiene correo, se cae
   * al contacto (es lo único que lo identifica).
   */
  useEffect(() => {
    const t = d?.ticket
    if (!t) return
    let vivo = true   // guarda de vigencia: si se salta de ticket, no pisar con datos viejos
    const filtro = t.contact_email ? { contact_email: t.contact_email } : { contact: t.contact_id }
    api.listTickets({ ...filtro, status: 'all' })
      .then((r) => { if (vivo) setClientTickets((r.tickets || []).filter((x) => Number(x.id) !== Number(id))) })
      .catch(() => { if (vivo) setClientTickets([]) })
    return () => { vivo = false }
  }, [d?.ticket?.contact_email, d?.ticket?.contact_id, id]) // eslint-disable-line react-hooks/exhaustive-deps
  // Auto-scroll INTELIGENTE: baja al fondo solo al abrir el ticket (carga inicial) o
  // si llegan mensajes NUEVOS y ya estabas abajo. Si estás leyendo arriba, no te mueve
  // (antes bajaba en cada refresco por tiempo, aunque no hubiera nada nuevo).
  useEffect(() => {
    if (!d) return
    const cont = endRef.current?.parentElement
    const count = d.messages?.length || 0
    const ticketChanged = lastTicketRef.current !== d.ticket?.id
    const nearBottom = cont ? (cont.scrollHeight - cont.scrollTop - cont.clientHeight < 140) : true
    if (ticketChanged || (count > msgCountRef.current && nearBottom)) {
      endRef.current?.scrollIntoView({ behavior: ticketChanged ? 'auto' : 'smooth' })
    }
    msgCountRef.current = count
    lastTicketRef.current = d.ticket?.id
  }, [d])

  // Si llega un mensaje AL TICKET QUE ESTOY MIRANDO, aparece solo en el hilo.
  useEffect(() => onTicketActivity((e) => {
    if (!e.ticketId || Number(e.ticketId) === Number(id)) load(true)   // fondo: no renueva el candado
  }), [id, load])
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', h)
    return () => document.removeEventListener('keydown', h)
  }, [onClose])

  // ⭐ como INTERRUPTOR: guarda / quita una respuesta SALIENTE de la memoria de respuestas
  // efectivas. starMap sobrescribe localmente el m.starred que viene del servidor.
  const [starMap, setStarMap] = useState({})
  const esEfectiva = (m) => (m.id in starMap ? starMap[m.id] : !!m.starred)
  const guardarEfectiva = async (m) => {
    const marcar = !esEfectiva(m)
    setStarMap((s) => ({ ...s, [m.id]: marcar }))   // optimista
    const r = await api.saveEffective(id, m.id)
    if (!r.ok) {
      setStarMap((s) => ({ ...s, [m.id]: !marcar }))
      toast(r.error || 'No se pudo guardar', 'err')
      return
    }
    const guardada = !r.removed
    setStarMap((s) => ({ ...s, [m.id]: guardada }))
    toast(guardada ? '⭐ Guardada como respuesta efectiva' : 'Quitada de respuestas efectivas')
  }

  const setStatus = async (status) => {
    // ¿Se cierra fuera de plazo? Hay que mirarlo ANTES: al resolver, el reloj para
    // y el estado pasa de «vencido» a «cumplido fuera de plazo».
    const tarde = ['resuelto', 'cerrado'].includes(status) && seFueDePlazo(d?.ticket?.sla)

    const r = await api.setTicketStatus(id, status)
    // Quedan respuestas de la IA sin validar: se abre la ventana y, al terminar, se aplica el cambio.
    if (r.ai_pending) { setValidar({ status, items: r.ai_pending }); return }
    if (!r.ok) { toast(r.error || 'Error', 'err'); return }

    toast('Estado actualizado')
    load(); onChange?.()

    /*
     * Solo se pregunta cuando de verdad se pasó, y DESPUÉS de guardar: el ticket
     * queda resuelto se escriba o no la explicación. Justificar es opcional; si
     * fuese obligatorio, la gente escribiría «-» y no serviría de nada.
     */
    if (tarde) setJustificar(true)
  }
  // Coherencia área↔asignado también desde la ficha.
  const coh = useCoherenciaArea(meta, () => { load(); onChange?.() })
  const assign = async (user_id) => {
    const r = await api.assignTicket(id, user_id || null)
    if (r.ok) {
      toast('Ticket asignado'); load(); onChange?.()
      if (user_id && can('tickets.categorize')) coh.trasAsignar(id, user_id, d?.ticket?.category_id)
    } else toast(r.error || 'Error', 'err')
  }
  const cambiarCategoria = async (category_id) => {
    const r = await api.setTicketCategory(id, category_id || null)
    // Sale de Soporte con respuestas de la IA sin validar: se abren y, al terminar, se aplica el cambio.
    if (r.ai_pending) { setValidar({ categoria: category_id || '', items: r.ai_pending }); return }
    if (r.ok) {
      toast('Categoría actualizada'); load(); onChange?.()
      if (category_id && can('tickets.assign')) coh.trasCategoria(id, category_id, d?.ticket?.assigned_to)
    } else toast(r.error || 'Error', 'err')
  }
  const cambiarPrioridad = async (priority) => {
    if (!priority) return
    const r = await api.setTicketPriority(id, priority)
    if (r.ok) { toast('Prioridad actualizada'); load(); onChange?.() } else toast(r.error || 'Error', 'err')
  }
  const posponer = async (payload) => {
    const r = await api.snoozeTicket(id, payload)
    if (r.ok) { toast('Ticket pospuesto 😴'); load(); onChange?.() } else toast(r.error || 'No se pudo posponer', 'err')
  }
  const reactivar = async () => {
    const r = await api.unsnoozeTicket(id)
    if (r.ok) { toast('Ticket reactivado'); load(); onChange?.() } else toast(r.error || 'Error', 'err')
  }
  const cancelarProgramada = async (sid) => {
    const r = await api.cancelScheduled(sid)
    if (r?.ok) { toast('Programación cancelada'); load() } else toast('No se pudo cancelar', 'err')
  }
  const editarProgramada = async (s) => {
    // Devuelve el texto al compositor (vía su borrador) y cancela la programación.
    try { localStorage.setItem(`tk_draft_${id}`, JSON.stringify({ html: s.body, note: false })) } catch { /* sin storage */ }
    const r = await api.cancelScheduled(s.id)
    if (r?.ok) { setComposerKey((k) => k + 1); toast('Cargada en el compositor para editar'); load() }
    else toast('No se pudo editar', 'err')
  }
  const del = async () => {
    const ok = await confirm({
      title: 'Eliminar ticket',
      message: `¿Eliminar el ticket ${d?.ticket?.code || ''} por completo? Se borrarán su conversación, notas, historial y adjuntos. Esta acción NO se puede deshacer.`,
      danger: true, confirmText: 'Eliminar ticket',
    })
    if (!ok) return
    const r = await api.deleteTicket(id)
    if (r.ok) { toast(`Ticket ${r.code || ''} eliminado`); onClose(); onChange?.() }
    else toast(r.error || 'No se pudo eliminar', 'err')
  }

  // Fusionar: el diálogo es un componente aparte (ModalFusion), porque se abre
  // desde tres sitios distintos. Aquí solo se dice CON QUÉ ticket se entra.
  const [fusion, setFusion] = useState(null)   // null | { preselect }

  // Generar PDF: se abre un diálogo con opciones (notas internas / imágenes) antes de descargar.
  const [pdfOpts, setPdfOpts] = useState(null)   // null | { notes, images, busy }
  const [editReq, setEditReq] = useState(null)   // null | { email, name } — cambiar solicitante
  const [justificar, setJustificar] = useState(false)   // se cerró fuera de plazo
  const [notaEstado, setNotaEstado] = useState(false)   // tras una nota: ¿cambiar estado?
  const [motivo, setMotivo] = useState('')
  const genPdf = async () => {
    setPdfOpts((o) => ({ ...o, busy: true }))
    const r = await api.ticketPdf(id, { notes: pdfOpts.notes, images: pdfOpts.images, anon: pdfOpts.anon })
    if (r.ok) {
      const url = URL.createObjectURL(r.blob)
      const a = document.createElement('a')
      a.href = url; a.download = `ticket-${d?.ticket?.code || id}.pdf`
      document.body.appendChild(a); a.click(); a.remove()
      URL.revokeObjectURL(url)
      toast('PDF generado'); setPdfOpts(null)
    } else { toast('No se pudo generar el PDF', 'err'); setPdfOpts((o) => ({ ...o, busy: false })) }
  }

  const t = d?.ticket

  // ¿Este ticket está dormido (pospuesto)? y ¿NO es mío? (para el panel de acciones).
  const dormido = t?.snoozed_at && (Number(t.snooze_wake_on_reply)
    || (t.snoozed_until && parseDate(t.snoozed_until) > new Date()))
  const masMio = Number(t?.assigned_to) !== Number(user?.id)
  // Regla: un agente no responde un ticket asignado a OTRO. Se la saltan los mandos
  // (superadmin/encargados = tickets.view_all). Sin asignar sí se puede responder (el
  // backend lo autoasigna al enviar).
  const asignadoAOtro = !can('tickets.view_all') && !!t?.assigned_to && Number(t.assigned_to) !== Number(user?.id)

  // Hilo a pintar: los anteriores cargados + la página del detalle, sin duplicar. Por orden
  // de llegada (id); en WhatsApp, como en el móvil, por la hora a la que se escribió: si el
  // móvil del cliente estaba sin conexión, un mensaje llega minutos después y va en su sitio.
  const porHora = t?.channel === 'whatsapp'
  const mensajes = (() => {
    const vistos = new Set()
    return [...older, ...(d?.messages || [])]
      .filter((m) => (vistos.has(m.id) ? false : vistos.add(m.id)))
      .sort((a, b) => (porHora ? (parseDate(a.created_at) - parseDate(b.created_at)) || a.id - b.id : a.id - b.id))
  })()

  return (
    <div className="modal-bg" onClick={(e) => e.target.classList.contains('modal-bg') && onClose()}>
      <div className="tk-modal">
        {!t ? (loadErr ? (
          <div className="center-load tk-load-err">
            <p>No se pudo cargar el ticket.</p>
            <button className="btn" onClick={() => { setLoadErr(false); load() }}>Reintentar</button>
            <button className="btn ghost" onClick={onClose}>Cerrar</button>
          </div>
        ) : <div className="center-load"><div className="spinner" /></div>) : (
          <>
            {/* --- Panel izquierdo: la ficha --- */}
            <aside className="tkm-side">
              {/* Cliente: lo primero, con cara. Es con quien estás hablando. El lápiz
                  permite CAMBIAR el solicitante (corregir el correo mal escrito). */}
              <div className="tkm-cli">
                <span className="tkm-av">{t.contact_name ? t.contact_name.slice(0, 1).toUpperCase() : t.contact_wa ? <Icon.phone /> : '?'}</span>
                <div className="tkm-cli-tx">
                  <b>{esInterno(t.contact_email) && <AvisoInterno />}{nombreContacto(t.contact_name, t.contact_wa)}</b>
                  <small className={esInterno(t.contact_email) ? 'tk-internal-mail' : ''}>{t.contact_email || 'Sin correo'}</small>
                </div>
                {can('tickets.reply') && (
                  <button className="tkm-cli-edit" title={t.channel === 'whatsapp' ? 'Editar nombre y correo del cliente' : 'Cambiar solicitante (corregir el correo)'}
                    onClick={() => setEditReq({ email: t.contact_email || '', name: t.contact_name || '', wa: t.channel === 'whatsapp' })}>
                    <Icon.pencil />
                  </button>
                )}
              </div>
              <HotelRecordado h={t.hotel_recordado} />
              {/* Teléfono del cliente: dato de contacto, bien visible y clicable. */}
              {t.contact_wa && (
                <a className="tkm-tel" href={`tel:+${t.contact_wa}`} title="Llamar al cliente">
                  <Icon.phone /> +{t.contact_wa}
                </a>
              )}

              {/* ACCIONES ARRIBA: lo que más se usa, a la vista y sin scroll. */}
              <div className="tkm-act">
                {can('tickets.close') ? (
                  <div className="field">
                    <span className="lbl">Estado</span>
                    <Select block value={t.status} onChange={setStatus}
                      options={Object.entries(meta?.statuses || {}).map(([value, label]) => ({ value, label }))} />
                  </div>
                ) : (
                  <div className="tkm-row"><span>Estado</span>{stChip(t.status, meta)}</div>
                )}

                {can('tickets.assign') ? (
                  <div className="field">
                    <span className="lbl">Asignado a</span>
                    <Select block value={String(t.assigned_to || '')} onChange={assign}
                      options={opcionesAsignar(meta?.users, t.assigned_to)} />
                  </div>
                ) : (
                  <div className="tkm-row"><span>Asignado a</span><b>{t.agent_name || 'Sin asignar'}</b></div>
                )}

                {/* Accesos rápidos (iconos): Posponer · Fusionar · PDF · Más ⋯ */}
                <div className="tkm-quick">
                  {can('tickets.reply') && !t.merged_into_id && t.status !== 'cerrado' && !dormido && (
                    <SnoozeControl t={t} onSnooze={posponer} onWake={reactivar} compact />
                  )}
                  {can('tickets.reply') && !t.merged_into_id && (
                    <button className="tkm-q" onClick={() => setFusion({ preselect: null })} title="Fusionar tickets">
                      <Icon.merge /><small>Fusionar</small>
                    </button>
                  )}
                  <button className="tkm-q" onClick={copiarEnlace} title={`Copiar enlace directo al ticket (${t.code})`}>
                    <Icon.link /><small>Enlace</small>
                  </button>
                  <button className="tkm-q" onClick={() => setPdfOpts({ notes: true, images: true, anon: false, busy: false })} title="Generar PDF">
                    <Icon.file /><small>PDF</small>
                  </button>
                  {(masMio || can('tickets.delete')) && (
                    <div className="tkm-q-wrap" ref={masRef}>
                      <button className="tkm-q" onClick={() => setMasOpen((o) => !o)} title="Más acciones">
                        <Icon.settings /><small>Más</small>
                      </button>
                      {masOpen && (
                        <div className="tkm-mas">
                          {masMio && (
                            <button onClick={() => { setMasOpen(false); assign(String(user.id)) }}>
                              <Icon.user /> Asignármelo a mí
                            </button>
                          )}
                          {can('tickets.delete') && (
                            <button className="danger" onClick={() => { setMasOpen(false); del() }}>
                              <Icon.trash /> Eliminar ticket
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Si está pospuesto, una línea con hasta cuándo + reactivar. */}
                {dormido && (
                  <div className="tkm-snz-live">
                    <Icon.clock />
                    <span>{Number(t.snooze_wake_on_reply) ? 'Pospuesto hasta que responda' : `Pospuesto hasta ${fmtDate(t.snoozed_until)}`}</span>
                    <button onClick={reactivar}>Reactivar</button>
                  </div>
                )}

                {/* Envío AUTOMÁTICO previsto al cliente (cierre por falta de respuesta…): que el
                    agente sepa qué va a pasar y que contestar o planificar lo frena. */}
                {(t.upcoming || []).map((u) => (
                  <div key={u.tipo} className="tkm-auto">
                    <Icon.clock />
                    <span>
                      {u.tipo === 'cierre' ? 'Se cerrará automáticamente avisando al cliente' : 'Se cerrará automáticamente (resuelto) avisando al cliente'}{' '}
                      <b>{u.inmediato ? 'en los próximos minutos' : '~ ' + fmtDate(u.at, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</b>.
                      {u.tipo === 'cierre' && ' Contestar al cliente, planificarlo o posponerlo lo evita.'}
                    </span>
                  </div>
                ))}
              </div>

              {/* PROPIEDADES compactas: una línea cada una. */}
              <div className="tkm-props">
                <div className="tkm-row"><span>Referencia</span><b className="tk-code">{t.code}</b></div>
                <div className="tkm-row"><span>Origen</span><ChannelBadge channel={t.channel} source={t.source}
                  lastIn={t.channel === 'whatsapp' && d.wa && !['resuelto', 'cerrado'].includes(t.status)
                    ? (d.wa.window_closes ? new Date(new Date(d.wa.window_closes).getTime() - 24 * 3600 * 1000).toISOString() : null)
                    : undefined} /></div>
                <div className="tkm-row"><span>Prioridad</span>
                  {can('tickets.categorize') ? (
                    <Select value={t.priority && t.priority !== 'sin_asignar' ? t.priority : ''}
                      placeholder="Ponle prioridad…" onChange={(v) => cambiarPrioridad(v)}
                      options={prioOptions(meta)} />
                  ) : prChip(t.priority, meta)}
                </div>
                <div className="tkm-row"><span>Categoría</span>
                  {can('tickets.categorize') ? (
                    <Select value={t.category_id ? String(t.category_id) : ''} onChange={(v) => cambiarCategoria(v || null)}
                      options={[{ value: '', label: 'Sin categoría' }, ...(meta?.categories || []).map((c) => ({ value: String(c.id), label: c.name }))]} />
                  ) : (
                    <b>{(meta?.categories || []).find((c) => String(c.id) === String(t.category_id))?.name || 'Sin categoría'}</b>
                  )}
                </div>
                <div className="tkm-row"><span>Creado</span><b>{fmtDate(t.created_at)}</b></div>
              </div>

              {/* Etiquetas: chips editables (bloque propio, corto). */}
              <TicketLabels ticketId={t.id} initial={t.labels} />

              {/* SECUNDARIO plegable: Tiempos abierto por defecto; el resto cerrado
                  (se recuerda lo que abras). Así la ficha cabe sin scroll. */}
              {can('tickets.view_times') && (
                <Collapsible id="times" title="Tiempos (SLA)" defaultOpen>
                  <div className="tkm-time blue">
                    <b>Primera atención</b>
                    <span>{t.first_response_at ? fmtDate(t.first_response_at) : 'Pendiente de responder'}</span>
                    <SlaLinea sla={t.sla?.response} />
                  </div>
                  <div className="tkm-time green">
                    <b>Resolución</b>
                    <span>{t.resolved_at ? fmtDate(t.resolved_at) : 'Aún sin resolver'}</span>
                    <SlaLinea sla={t.sla?.resolve} />
                  </div>
                </Collapsible>
              )}

              {(can('contacts.edit') || !!d.cc_sugerido?.length) && (
                <Collapsible id="sede" title={`Sede y copias${d.cc_sugerido?.length ? ` (${d.cc_sugerido.length})` : ''}`}>
                  {can('contacts.edit') && <SedeField contactId={t.contact_id} value={t.contact_sede_id} />}
                  {!!d.cc_sugerido?.length && (
                    <div className="tkm-cc">
                      <div className="tkm-cc-h"><Icon.user /> En copia <span>{d.cc_sugerido.length}</span></div>
                      <div className="tkm-cc-list">
                        {d.cc_sugerido.map((c) => <span key={c} title={c}>{c}</span>)}
                      </div>
                      <small>Se les incluye al responder, salvo que los quites.</small>
                    </div>
                  )}
                </Collapsible>
              )}

              {!!t.custom_fields?.length && (
                <Collapsible id="fields" title="Campos personalizados">
                  <TicketCustomFields ticketId={t.id} initial={t.custom_fields} bare />
                </Collapsible>
              )}

              {t.rating && (
                <Collapsible id="rating" title="Valoración del cliente">
                  <div className="tkm-rating">
                    <div className="tkm-stars" title={`${t.rating.score} de 5`}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Icon.star key={n} className={n <= t.rating.score ? 'on' : 'off'} />
                      ))}
                      <b>{t.rating.score}/5</b>
                    </div>
                    {t.rating.comment && <p className="tkm-rating-cmt">“{t.rating.comment}”</p>}
                  </div>
                </Collapsible>
              )}
            </aside>

            {/* --- Panel derecho: la conversación --- */}
            <section className="tkm-main">
              <div className="tkm-main-h">
                {/* Asunto del ticket, bien visible arriba de la conversación. */}
                <h2 className="tkm-subject" title={t.subject || 'Sin asunto'}>{t.subject || 'Sin asunto'}</h2>
                <div className="tkm-tabs">
                  <button className={view === 'chat' ? 'on' : ''} onClick={() => setView('chat')}>Conversación</button>
                  <button className={view === 'history' ? 'on' : ''} onClick={() => setView('history')}>
                    Historial {d.events?.length ? <span className="tkm-tab-n">{d.events.length}</span> : null}
                  </button>
                  {/* Otros tickets del MISMO cliente (se buscan por su correo). */}
                  <button className={view === 'client' ? 'on' : ''} onClick={() => setView('client')}>
                    Del cliente {clientTickets?.length ? <span className="tkm-tab-n">{clientTickets.length}</span> : null}
                  </button>
                </div>
              </div>
              <button className="icon-btn tk-close" onClick={onClose} title="Cerrar (Esc)">✕</button>

              {/* --- DEL CLIENTE: sus otros tickets, localizados por su correo --- */}
              {view === 'client' ? (
                <div className="tkm-history">
                  <div className="tkm-client-h">
                    <b>{t.contact_name || 'Cliente'}</b>
                    <span>{t.contact_email || (t.contact_wa ? '+' + t.contact_wa : 'sin datos')}</span>
                  </div>
                  {clientTickets === null
                    ? <div className="center-load"><div className="spinner" /></div>
                    : clientTickets.length === 0
                      ? <div className="tk-empty" style={{ padding: 40 }}><p>Este cliente no tiene más tickets.</p></div>
                      : (
                        <table className="tk-table ct-tickets">
                          <thead><tr><th>Referencia</th><th>Asunto</th><th>Estado</th><th>Prioridad</th><th>Última actividad</th><th></th></tr></thead>
                          <tbody>
                            {clientTickets.map((x) => (
                              <tr key={x.id} onClick={() => onOpenTicket?.(x.id)} title="Abrir este ticket"
                                tabIndex={0} onKeyDown={teclaAbrir(() => onOpenTicket?.(x.id))}
                                aria-label={`Ticket ${x.code}: ${x.subject || 'sin asunto'}. Pulsa Intro para abrir.`}>
                                <td><b className="mono">{x.code}</b></td>
                                <td>{x.subject}</td>
                                <td>{stChip(x.status, meta, true)}</td>
                                <td>{prChip(x.priority, meta, true)}</td>
                                <td>{fmtDate(x.last_message_at || x.created_at)}</td>
                                {/* Aquí es donde se ve que dos son lo mismo, así que aquí
                                    está el botón. `stopPropagation`: la fila entera abre
                                    el ticket, y sin esto fusionar lo abriría por detrás. */}
                                <td className="ct-acc">
                                  {can('tickets.reply') && !t.merged_into_id && !x.merged_into_id && (
                                    <button className="btn ghost sm" title="Fusionar con este ticket"
                                      onClick={(e) => { e.stopPropagation(); setFusion({ preselect: x.id }) }}>
                                      <Icon.merge /> Fusionar
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                </div>
              ) : view === 'history' ? (
                <div className="tkm-history">
                  {(!d.events || d.events.length === 0)
                    ? <div className="tk-empty" style={{ padding: 40 }}><p>Sin movimientos registrados.</p></div>
                    : d.events.map((e, i) => (
                      <div key={i} className="ev-row">
                        <span className={`ev-ic ev-${e.type}`}>{EV_ICON[e.type] || '•'}</span>
                        <div className="ev-tx">
                          <div className="ev-what">{describeEvent(e, meta)}</div>
                          {/* El PORQUÉ, cuando el evento lo trae (hoy, la fusión). */}
                          {e.note && <div className="ev-why">«{e.note}»</div>}
                          <div className="ev-meta">
                            {fmtDate(e.created_at)}{e.user_name ? ` · ${e.user_name}` : ' · sistema'}
                          </div>
                        </div>
                      </div>
                    ))}
                </div>
              ) : (
              <div className={`tkm-thread${t.channel === 'whatsapp' ? ' is-wa' : ''}`}>
                {mensajes.length === 0 && <div className="tk-empty"><p>Este ticket aún no tiene mensajes.</p></div>}
                {/* Cargar mensajes anteriores (hilos largos de WhatsApp): no se traen todos de golpe. */}
                {moreOld && (
                  <button className="tk-loadmore" disabled={loadingOld} onClick={() => cargarAnteriores()}>
                    {loadingOld ? 'Cargando…' : '↑ Ver mensajes anteriores'}
                  </button>
                )}
                {/* WhatsApp: al llegar al principio de ESTE ticket, se puede seguir leyendo
                    el historial del cliente (sus conversaciones anteriores), como en el móvil. */}
                {!moreOld && !hist && t.channel === 'whatsapp' && d.wa?.previous > 0 && (
                  <button className="tk-loadmore" disabled={loadingOld} onClick={() => cargarAnteriores(true)}>
                    {loadingOld ? 'Cargando…' : `↑ Ver conversaciones anteriores (${d.wa.previous})`}
                  </button>
                )}
                {(() => {
                  // Separador «conversación más reciente»: solo en tickets ABIERTOS
                  // (en los cerrados es todo historial) y si hay mensajes anteriores.
                  const abierto = !['resuelto', 'cerrado'].includes(t.status)
                  const convSince = abierto ? t.conversation_since : null
                  // WhatsApp se lee como en el móvil: separador por día, sin avatares y
                  // burbujas seguidas del mismo lado agrupadas (nombre solo en la primera).
                  const esWa = t.channel === 'whatsapp'
                  const nota = (x) => !!Number(x?.is_internal_note)
                  const mismoGrupo = (a, b) => !!a && !!b && a.direction === b.direction && nota(a) === nota(b)
                    && Number(a.ticket_id) === Number(b.ticket_id)
                    && a.author_user_id === b.author_user_id && a.via === b.via
                    && fmtDateShort(a.created_at) === fmtDateShort(b.created_at)
                    && parseDate(b.created_at) - parseDate(a.created_at) <= 5 * 60 * 1000
                  let sepPuesto = false
                  return mensajes.map((m, i) => {
                  const out = m.direction === 'out'
                  const esNota = nota(m)
                  const prev = mensajes[i - 1], next = mensajes[i + 1]
                  // Historial del cliente cargado: separador al empezar cada conversación (ticket).
                  const cambiaTicket = esWa && hist && (prev ? Number(prev.ticket_id) !== Number(m.ticket_id) : Number(m.ticket_id) !== Number(t.id))
                  const esteTicket = Number(m.ticket_id) === Number(t.id)
                  if (cambiaTicket && esteTicket) sepPuesto = true   // ya lo marca el separador de conversación
                  const sep = convSince && !sepPuesto && i > 0 && m.created_at >= convSince
                  if (sep) sepPuesto = true
                  const ficha = cambiaTicket && !esteTicket ? fichas[m.ticket_id] : null
                  const nuevoDia = esWa && (!prev || fmtDateShort(prev.created_at) !== fmtDateShort(m.created_at))
                  const ini = !esWa || sep || !mismoGrupo(prev, m)
                  const fin = !esWa || !mismoGrupo(m, next)
                  // En WhatsApp el nombre solo hace falta en lo NUESTRO: el cliente es siempre el
                  // mismo y ya sale en la cabecera. Va al principio de cada tanda de respuestas
                  // (antes solo cuando cambiaba quién contestaba, y entre varios agentes no se
                  // sabía quién había escrito). «Desde el móvil» va en TODOS: dice por dónde salió.
                  const conNombre = !esWa || esNota || (out && ini) || (out && !m.author_name && m.via === 'movil')
                  const conEstrella = out && !esNota && (m.body || m.type === 'text')
                  // Foto/audio/… sin archivo: el historial del móvil no lo trae (Meta no lo manda).
                  // También si el archivo no carga (Meta lo borra a las semanas): mejor el aviso que una burbuja vacía.
                  const sinArchivo = (!m.media_url || rotos[m.id]) && !(m.attachments || []).length && SIN_ARCHIVO[m.type]
                  const fotoVisible = m.media_url && !rotos[m.id] && (m.type === 'image' || m.type === 'sticker')
                  const pieDeFoto = fotoVisible && !Number(m.is_html) && !!m.body
                  return (
                    <Fragment key={m.id}>
                    {cambiaTicket && (
                      <div className={`wa-conv${esteTicket ? ' actual' : ''}`}>
                        {esteTicket
                          ? <span><b>Esta conversación</b> · {t.code}</span>
                          : <span>
                              <b>Conversación anterior</b> · {ficha?.code || 'otro ticket'}
                              {ficha?.status && <> · {['resuelto', 'cerrado'].includes(ficha.status) ? 'cerrada' : 'abierta'}</>}
                              <button type="button" onClick={() => onOpenTicket?.(Number(m.ticket_id))}>Abrir</button>
                            </span>}
                      </div>
                    )}
                    {nuevoDia && <div className="wa-day"><span>{diaChat(m.created_at)}</span></div>}
                    {sep && <div className="tk-conv-sep"><span><Icon.chat style={{ width: 13, height: 13, fill: 'currentColor' }} /> Conversación más reciente</span></div>}
                    <div className={`tk-msg ${out ? 'out' : 'in'} ${esNota ? 'note' : ''} ${m.channel === 'email' && !out ? 'is-email' : ''}${ini ? ' grp-ini' : ''}${fin ? ' grp-fin' : ''}`}>
                      {(!esWa || esNota) && (
                        <span className={`tk-av ${esNota ? 'note' : out ? 'sop' : 'cli'}`}>
                          {esNota
                            ? <Icon.note style={{ width: 15, height: 15, fill: 'currentColor' }} />
                            : out ? <Icon.headset style={{ width: 15, height: 15, fill: 'currentColor' }} /> : <Icon.user style={{ width: 15, height: 15, fill: 'currentColor' }} />}
                        </span>
                      )}
                      <div className="tk-bub">
                        {(conNombre || conEstrella) && (
                        <div className={`b-who${conNombre ? '' : ' solo-star'}`}>
                          {/* Nota interna: badge bien visible + quién la escribió. Si no,
                              el agente concreto, el móvil (Coexistence), «Automático» (bot) o el cliente. */}
                          {conNombre && (esNota
                            ? <>
                                <span className={`note-badge ${m.status === 'sla_justificacion' ? 'sla' : ''}`}>
                                  {m.status === 'sla_justificacion'
                                    ? <><Icon.clock /> Motivo del retraso</>
                                    : <><Icon.note /> Nota interna</>}
                                </span>
                                {m.author_name && <span className="note-author"> · {m.author_name}</span>}
                              </>
                            : out
                              ? (m.author_name || (m.via === 'movil'
                                  ? <span className="b-via"><Icon.phone /> Desde el móvil</span>
                                  : 'Automático'))
                              : (t.contact_name || 'Cliente'))}
                          {/* ⭐ interruptor: guardar/quitar en la memoria de respuestas efectivas. */}
                          {conEstrella && (
                            <button type="button" className={'tk-star' + (esEfectiva(m) ? ' on' : '')}
                              title={esEfectiva(m) ? 'Quitar de respuestas efectivas' : 'Guardar como respuesta efectiva'}
                              onClick={() => guardarEfectiva(m)}><Icon.star /></button>
                          )}
                        </div>
                        )}

                        {/* Mensaje de WhatsApp que responde a otro: la cita, como en el móvil. */}
                        {m.reply_to && (
                          <div className={'wa-quote' + (m.reply_to.direction === 'out' ? ' out' : '')} title="Responde a este mensaje">
                            {m.reply_to.id ? (
                              <>
                                <b>{m.reply_to.direction === 'out' ? (m.reply_to.author || 'Atención al cliente') : 'Cliente'}</b>
                                <span>{m.reply_to.preview || ({ image: 'Foto', video: 'Vídeo', audio: 'Audio', document: 'Documento', sticker: 'Sticker' }[m.reply_to.type] || 'Mensaje')}</span>
                              </>
                            ) : (
                              <span className="wa-quote-na">Responde a un mensaje que no tenemos guardado</span>
                            )}
                          </div>
                        )}

                        {sinArchivo && (
                          <div className="wa-nofile">
                            <span className="wa-nofile-ic">{(Icon[sinArchivo.icon] || Icon.file)({})}</span>
                            <span className="wa-nofile-tx"><b>{sinArchivo.label} no disponible</b><small>Solo está en el móvil</small></span>
                          </div>
                        )}

                        {/* Multimedia de WhatsApp (media_url = id de Meta; se baja por el proxy). */}
                        {fotoVisible && (
                          // Foto con texto: el pie va DEBAJO y del ancho de la foto (como en WhatsApp),
                          // no al lado, donde quedaba apretado contra el borde.
                          <div className={pieDeFoto ? 'wa-fig' : undefined}>
                            <a href={mediaUrl(m.media_url)} target="_blank" rel="noreferrer" className={`tk-media-link ${m.type === 'sticker' ? 'is-sticker' : ''}`}>
                              <img className="tk-media" src={mediaUrl(m.media_url)} loading="lazy" alt="" onError={() => roto(m.id)} />
                            </a>
                            {pieDeFoto && <div className="wa-cap">{esWa ? waTexto(m.body) : m.body}</div>}
                          </div>
                        )}
                        {m.media_url && !rotos[m.id] && m.type === 'video' && (
                          <div className="tk-video"><video controls preload="metadata" src={mediaUrl(m.media_url)} onError={() => roto(m.id)} /></div>
                        )}
                        {m.media_url && m.type === 'audio' && <WaAudio src={mediaUrl(m.media_url)} />}
                        {m.media_url && m.type === 'document' && (
                          <a className="tk-doc" href={mediaUrl(m.media_url)} target="_blank" rel="noreferrer" download>
                            <span className="tk-doc-ic"><Icon.file /></span>
                            <span className="tk-doc-tx"><b>Documento</b><small>Abrir o descargar</small></span>
                            <Icon.download />
                          </a>
                        )}

                        {/* Ubicación: tarjeta con enlace al mapa, no las coordenadas crudas. */}
                        {m.type === 'location'
                          ? (() => {
                              const c = (m.body || '').match(/(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/)
                              return c
                                ? <a className="tk-loc" href={`https://www.google.com/maps?q=${c[1]},${c[2]}`} target="_blank" rel="noreferrer">
                                    <span className="tk-loc-pin">📍</span>
                                    <span className="tk-loc-tx"><b>Ubicación compartida</b><small>Ver en el mapa →</small></span>
                                  </a>
                                : m.body
                            })()
                          /* is_html = HTML ya saneado en el servidor. Si no, texto plano
                             (WhatsApp/correo) y React lo escapa solo. El «[tipo]» solo se
                             muestra si NO hay ni texto ni multimedia. */
                          : pieDeFoto ? null
                          : Number(m.is_html)
                            ? <div className={`b-html${m.channel === 'email' ? ' b-email' : ''}`} dangerouslySetInnerHTML={{ __html: m.body }} />
                            : m.body
                              ? (esWa ? waTexto(m.body) : m.channel === 'email' ? correoTexto(m.body) : m.body)
                              : (!m.media_url && !sinArchivo && !(m.attachments || []).length && <i>[{m.type}]</i>)}

                        {m.edited_from != null && (
                          <small className="b-edit" title={m.edited_from ? `Antes ponía: ${m.edited_from}` : 'Antes no tenía texto'}>Editado</small>
                        )}

                        {/* Adjuntos: se excluyen las imágenes EN LÍNEA (inline), que ya
                            se muestran dentro del cuerpo del correo (firma, etc.). */}
                        {(() => {
                          const atts = (m.attachments || []).filter((a) => !a.inline)
                          return atts.length > 0 && (
                            <div className="b-att">
                              {atts.map((a) => (
                                <a key={a.id} href={api.attachmentUrl(a.id)} target="_blank" rel="noreferrer"
                                  className="att" title={`${a.name} · abrir`}>
                                  {/* Miniatura si es imagen; si no, icono de fichero. */}
                                  {a.is_image
                                    ? <img className="att-thumb" src={api.attachmentUrl(a.id)} alt={a.name} />
                                    : <span className="att-ico"><Icon.file /></span>}
                                  <span className="att-meta"><b>{a.name}</b><small>{fmtSize(a.size)}</small></span>
                                </a>
                              ))}
                            </div>
                          )
                        })()}

                        {/* Quién más iba en el correo: se ve en el hilo, no solo al responder. */}
                        {(m.cc || m.bcc) && (
                          <div className="b-cc">
                            {m.cc && <span><b>Cc</b> {m.cc}</span>}
                            {m.bcc && <span title="Copia oculta: el resto de destinatarios no la vieron"><b>Cco</b> {m.bcc}</span>}
                          </div>
                        )}

                        {/* En WhatsApp la hora va dentro de la línea final, como en el móvil
                            (el día ya lo dice el separador); el título da la fecha completa. */}
                        <div className="b-t" title={esWa ? fmtDiaLegible(m.created_at) : undefined}>
                          <span className="b-hora">{fmtTime(m.created_at)}</span>
                          {/* Llegó con retraso (más de un minuto después de escribirse): se dice cuándo. */}
                          {esWa && m.received_at && parseDate(m.received_at) - parseDate(m.created_at) > 60 * 1000 && (
                            <span className="b-tarde" title={`Se escribió a las ${fmtTime(m.created_at)} y nos llegó a las ${fmtTime(m.received_at)}: ${out ? 'el móvil' : 'el móvil del cliente'} lo envió con retraso (sin conexión). Va en su sitio de la conversación.`}>
                              <Icon.clock /> llegó {fmtTime(m.received_at)}
                            </span>
                          )}
                          {!esWa && <span className="b-fecha"> - {fmtDiaLegible(m.created_at)}</span>}
                          {/* Estado de entrega del WhatsApp saliente: enviado/entregado/leído/fallido */}
                          {out && m.channel === 'whatsapp' && !Number(m.is_internal_note) && m.status && (
                            m.status === 'failed'
                              ? <span className="wa-ack fail" title={m.delivery_error || 'No entregado'}><Icon.warn /> No entregado</span>
                              : <span className={`wa-ack ${m.status}`} title={m.status === 'read' ? 'Leído' : m.status === 'delivered' ? 'Entregado' : 'Enviado'}>
                                  {m.status === 'sent' ? '✓' : '✓✓'}
                                </span>
                          )}
                        </div>
                      </div>
                    </div>
                    </Fragment>
                  )
                  })
                })()}

                {/* Respuestas PROGRAMADAS pendientes: aún no se han enviado (el cliente no
                    las ve). Se pueden editar (vuelven al compositor) o cancelar. */}
                {(t.scheduled || []).map((s) => (
                  <div key={s.id} className="tk-sched">
                    <div className="tk-sched-h"><Icon.clock /> Respuesta programada</div>
                    <div className="tk-sched-body" dangerouslySetInnerHTML={{ __html: s.body }} />
                    <div className="tk-sched-foot">
                      <span className="tk-sched-when">📤 Saldrá el <b>{fmtDate(s.send_at)}</b>{s.author_name ? ` · ${s.author_name}` : ''}</span>
                      {can('tickets.reply') && <>
                        <button className="tk-sched-act" onClick={() => editarProgramada(s)}>Editar</button>
                        <button className="tk-sched-act" onClick={() => cancelarProgramada(s.id)}>Cancelar</button>
                      </>}
                    </div>
                  </div>
                ))}

                <div ref={endRef} />
              </div>
              )}

              {/* Otro agente lo está atendiendo: se avisa y no se deja escribir encima. */}
              {view === 'chat' && d.lock && !d.lock.mine && (
                <div className="tk-locked">
                  <Icon.lock />
                  <span><b>{d.lock.user_name || 'Otro agente'}</b> está atendiendo este ticket ahora mismo.{' '}
                    {lockHasta
                      ? <>Se libera en <CuentaAtras hasta={lockHasta} onCero={() => setTimeout(() => load(true), 1500)} /> si no lo toca.</>
                      : 'Se liberará solo en unos minutos si deja de mirarlo.'}</span>
                </div>
              )}

              {/* Lo tengo yo: cuánto falta para soltarlo si no toco nada (vuelve a 5:00 al tocar). */}
              {view === 'chat' && d.lock?.mine && d.lock.minutes > 0 && !tkCerrado && !t.merged_into_id && (
                <div className="tk-lock-mine" title="Mientras lo tienes abierto, nadie más puede responder">
                  <Icon.lock />
                  <span><CuentaAtras hasta={() => ultimaRef.current + d.lock.minutes * 60000}
                    formato={(reloj, cero) => (cero
                      ? 'Lo has soltado por inactividad: mueve el ratón o escribe para retomarlo'
                      : <>Lo tienes tú · se libera en {reloj} si no tocas nada</>)} /></span>
                </div>
              )}

              {/* Este ticket se fusionó en otro: aquí ya no se contesta, la
                  conversación viva está en el principal. */}
              {view === 'chat' && t.merged_into_id && (
                <div className="tk-fusionado">
                  <Icon.merge />
                  <div>
                    <b>Este ticket se fusionó en {t.merged_into_code}</b>
                    <small>Sus mensajes están allí. Las respuestas del cliente a este hilo también entran allí.</small>
                  </div>
                  <button className="btn sm" onClick={() => onOpenTicket?.(Number(t.merged_into_id))}>
                    Ir a {t.merged_into_code}
                  </button>
                </div>
              )}

              {/* Urgencia: solo avisa (no cambia la prioridad); la decisión es del agente. */}
              {view === 'chat' && !t.merged_into_id && !tkCerrado && urgencia && (
                <div className={`tk-urgente ${urgencia.level}`} role="note">
                  <Icon.warn />
                  <div>
                    <b>{urgencia.level === 'alta' ? 'Posible urgencia: atiéndelo cuanto antes' : 'Puede tener prisa'}</b>
                    <small>{urgencia.reasons.join(' · ')}. Detectado por el texto del cliente; compruébalo y ajusta la prioridad si hace falta.</small>
                  </div>
                </div>
              )}

              {/* Triaje primero: hasta que no tenga prioridad no se contesta, ni se
                  anota, ni se asigna (lo pidió el responsable de soporte). */}
              {view === 'chat' && !t.merged_into_id && t.priority === 'sin_asignar' && (
                <div className="tk-triaje">
                  <Icon.warn />
                  <div>
                    <b>Ponle una prioridad para empezar</b>
                    <small>Este ticket entró sin prioridad. Elígela arriba (en Prioridad) y podrás responder, añadir notas y asignarlo.</small>
                  </div>
                </div>
              )}

              {/* Asignado a OTRO agente: no puedes responder hasta cogértelo. */}
              {view === 'chat' && !t.merged_into_id && t.priority !== 'sin_asignar' && asignadoAOtro && (
                <div className="tk-triaje">
                  <Icon.lock />
                  <div>
                    <b>Este ticket lo tiene {t.agent_name || 'otro agente'}</b>
                    <small>Para responder o añadir notas, asígnatelo primero.</small>
                  </div>
                  <button className="btn sm" onClick={() => assign(String(user.id))}>Asignármelo</button>
                </div>
              )}

              {/* El editor solo en la conversación (no en el historial). */}
              {view === 'chat' && d.ai_pending?.length > 0 && (
                <div className="tk-ia-barra">
                  <Icon.bolt aria-hidden="true" />
                  <span><b>{d.ai_pending.length === 1 ? '1 respuesta de la IA sin validar' : `${d.ai_pending.length} respuestas de la IA sin validar`}.</b> Hazlo cuando puedas; sin ello no se puede resolver ni cerrar.</span>
                  <button type="button" className="btn sm" onClick={() => setValidar({ items: d.ai_pending })}>Validar</button>
                </div>
              )}

              {view === 'chat' && !t.merged_into_id && t.priority !== 'sin_asignar' && !asignadoAOtro && (
                <Composer
                  // El cliente espera respuesta (y se le puede contestar): la IA la prepara sola.
                  aiTurn={turnoIa(d)}
                  aiOff={!!d.ai_off}
                  aiSoporte={d.ai_soporte !== false}
                  onAiChange={() => { load(true); onChange?.() }}
                  // Remonta al cambiar de ticket (si no, el borrador del anterior se
                  // quedaba en pantalla al saltar sin cerrar el modal) y al «Editar» una
                  // respuesta programada (composerKey).
                  key={`${id}-${composerKey}`}
                  ticketId={id}
                  // Variables de las respuestas predefinidas: se sustituyen al insertar.
                  cannedVars={{
                    cliente: t.contact_name || 'cliente',
                    codigo:  t.code || '',
                    agente:  user?.name || '',
                    sede:    t.contact_sede_name || '',
                  }}
                  // Agentes mencionables con «@» en la nota interna (excluye al propio y a los inactivos).
                  mentionUsers={(meta?.users || []).filter((u) => u.id !== user?.id && u.active !== false)}
                  // Destinatarios solo en correo: en WhatsApp no hay copias que valgan.
                  to={d.ticket.channel === 'email' ? d.ticket.contact_email : null}
                  // Programar el envío: solo por correo (WhatsApp tiene ventana de 24h).
                  canSchedule={d.ticket.channel === 'email'}
                  // WhatsApp: editor limitado a su formato y ventana de 24 h.
                  wa={d.ticket.channel === 'whatsapp' ? (d.wa || { window_open: false }) : null}
                  ccSugerido={d.cc_sugerido || []}
                  disabled={!can('tickets.reply') || (d.lock && !d.lock.mine)}
                  disabledHint={!can('tickets.reply')
                    ? 'No tienes permiso para responder tickets'
                    : (d.lock && !d.lock.mine)
                      ? `${d.lock.user_name || 'Otro agente'} lo está atendiendo`
                      : undefined}
                  onSend={async ({ html, files, internal, cc, bcc, mentions, schedule, send_at }) => {
                    // Devuelve si tuvo ÉXITO: el compositor solo limpia lo escrito si es true
                    // (si falla el envío, se conserva la respuesta para reintentar).
                    if (internal) {
                      const r = await api.ticketNote(id, html, false, mentions)
                      if (r.ok) {
                        toast(mentions?.length ? `📝 Nota guardada · avisados ${mentions.length}` : '📝 Nota interna guardada')
                        load(); onChange?.()
                        // Tras la nota, ofrecer cambiar el estado (p. ej. «gestionado por
                        // teléfono» → Resuelto). Solo si puede cerrar y el ticket sigue vivo.
                        if (can('tickets.close') && !['resuelto', 'cerrado'].includes(d?.ticket?.status)) setNotaEstado(true)
                      }
                      else toast(r.error || 'No se pudo guardar la nota', 'err')
                      return r.ok
                    } else {
                      // Correo a alguien de la casa: confirmar. «Modificar» devuelve false y el
                      // compositor conserva lo escrito.
                      if (d.ticket.channel === 'email' && esInterno(d.ticket.contact_email)) {
                        const seguir = await confirm({
                          title: 'Vas a escribir a alguien de la empresa',
                          message: `El correo de este ticket es ${d.ticket.contact_email}, de ${DOMINIO_INTERNO}: la respuesta le llegará a un compañero, no al cliente. ¿Seguro que quieres enviarla o prefieres modificarla?`,
                          confirmText: 'Sí, enviar', cancelText: 'Modificar',
                        })
                        if (!seguir) return false
                      }
                      const r = await api.ticketReply(id, html, files, cc, bcc, schedule, send_at)
                      if (r.ok) {
                        if (r.scheduled) toast(`⏱ Respuesta programada para ${fmtDate(r.send_at)}`)
                        else toast(d.ticket.channel === 'whatsapp' ? '💬 Enviado por WhatsApp' : '✉️ Respuesta enviada por correo')
                        if (r.reopened) toast('El ticket estaba cerrado y se ha reabierto')
                        if (r.warnings?.length) toast(r.warnings.join(' · '), 'err')
                        load(); onChange?.()
                        // Al responder, si el ticket no tiene categoría, se le pone la del
                        // área del agente (1 área → auto; 2+ → pregunta).
                        if (!r.scheduled && can('tickets.categorize')) {
                          coh.trasResponder(id, user?.id, d?.ticket?.category_id)
                        }
                      } else toast(r.error || 'No se pudo enviar la respuesta', 'err')
                      return r.ok
                    }
                  }}
                />
              )}
            </section>
          </>
        )}
      </div>

      {validar && (
        <AiValidar items={validar.items}
          accion={validar.categoria !== undefined ? { verbo: 'cambiar de categoría', boton: 'Cambiar de categoría' }
            : validar.status ? (validar.status === 'cerrado'
              ? { verbo: 'cerrar', boton: 'Cerrar el ticket' }
              : { verbo: 'resolver', boton: 'Marcar como resuelto' }) : null}
          onListo={() => { const v = validar; setValidar(null); if (v.categoria !== undefined) cambiarCategoria(v.categoria); else setStatus(v.status) }}
          onClose={() => { setValidar(null); load(true); onChange?.() }}
          onError={(m) => toast(m, 'err')} />
      )}

      {/* Coherencia área↔asignado al asignar/categorizar desde la ficha. */}
      {coh.modales}

      {/* Tras añadir una nota: ofrecer cambiar el estado (p. ej. gestionado por teléfono). */}
      {notaEstado && (
        <div className="modal-bg" onMouseDown={(e) => e.target.classList.contains('modal-bg') && setNotaEstado(false)}>
          <div className="modal" style={{ maxWidth: 420 }}>
            <div className="modal-h"><h3>¿Cambiar el estado del ticket?</h3>
              <button className="icon-btn" onClick={() => setNotaEstado(false)}>✕</button></div>
            <div className="modal-body">
              <p className="cfg-hint">Acabas de añadir una nota. ¿Quieres marcar el ticket como…?</p>
              <div className="area-choices">
                {[['resuelto', 'Resuelto'], ['planificado', 'Planificado'], ['cerrado', 'Cerrado']]
                  .filter(([k]) => k !== t.status)
                  .map(([k, label]) => (
                    <button key={k} className="btn ghost" onClick={() => { setNotaEstado(false); setStatus(k) }}>{label}</button>
                  ))}
              </div>
            </div>
            <div className="modal-foot"><button className="btn ghost" onClick={() => setNotaEstado(false)}>Dejar como está</button></div>
          </div>
        </div>
      )}

      {/* Fusionar. El diálogo vive fuera (ModalFusion): se abre igual desde aquí,
          desde la lista con dos tickets marcados y desde la pestaña «Del cliente». */}
      {fusion && (
        <ModalFusion id={id} preselect={fusion.preselect} meta={meta}
          onClose={() => setFusion(null)}
          onDone={(jefeId, jefeCode) => {
            setFusion(null)
            toast(`Tickets fusionados en ${jefeCode}`)
            onChange?.()
            // Si el que sobrevive es el otro, se salta a él: la conversación está allí.
            if (Number(jefeId) !== Number(id)) onOpenTicket?.(Number(jefeId)); else load()
          }} />
      )}

      {/* Se cerró fuera de plazo: se ofrece dejar constancia del motivo. */}
      {/* WhatsApp: la conversación es de ese teléfono, así que no se cambia de cliente:
          se completan SUS datos (nombre y, si se quiere, correo). */}
      {editReq?.wa && (() => {
        const email = (editReq.email || '').trim()
        const emailOk = !email || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)
        const puede = emailOk && (editReq.name.trim() || email) && !editReq.busy
        return (
          <div className="modal-bg" onMouseDown={(e) => e.target.classList.contains('modal-bg') && setEditReq(null)}>
            <div className="modal" style={{ maxWidth: 440 }}>
              <div className="modal-h"><h3>Datos del cliente</h3>
                <button className="icon-btn" onClick={() => setEditReq(null)}>✕</button></div>
              <div className="modal-body">
                <p className="cfg-hint">Ponle nombre al cliente de <b>+{t?.contact_wa}</b>. Se guarda en su ficha y lo verás en todos sus tickets.</p>
                <label className="field"><span className="lbl">Nombre</span>
                  <input autoFocus value={editReq.name} maxLength={120}
                    onChange={(e) => setEditReq((s) => ({ ...s, name: e.target.value }))} placeholder="Nombre del cliente" /></label>
                <label className="field"><span className="lbl">Correo <span className="hint">(opcional)</span></span>
                  <input type="email" value={editReq.email}
                    onChange={(e) => setEditReq((s) => ({ ...s, email: e.target.value }))} placeholder="cliente@empresa.com" />
                  {!emailOk && <small className="lnk-err" style={{ marginTop: 4 }}>El correo no es válido</small>}</label>
                <p className="cfg-hint" style={{ marginBottom: 0 }}>Por WhatsApp no se le manda ningún correo automático; el correo sirve para reconocerle si también escribe por correo o por la web.</p>
              </div>
              <div className="modal-foot">
                <button className="btn ghost" onClick={() => setEditReq(null)}>Cancelar</button>
                <button className="btn" disabled={!puede}
                  onClick={async () => {
                    setEditReq((s) => ({ ...s, busy: true }))
                    const r = await api.setContactInfo(id, editReq.name.trim(), email)
                    if (r?.ok) { setEditReq(null); toast(r.merged ? 'Datos guardados: tenía otra ficha con ese correo y se han unido' : 'Datos del cliente guardados'); load(); onChange?.() }
                    else { setEditReq((s) => ({ ...s, busy: false })); toast(r?.error || 'No se pudo guardar', 'err') }
                  }}>{editReq.busy ? 'Guardando…' : 'Guardar'}</button>
              </div>
            </div>
          </div>
        )
      })()}
      {editReq && !editReq.wa && (
        <div className="modal-bg" onMouseDown={(e) => e.target.classList.contains('modal-bg') && setEditReq(null)}>
          <div className="modal" style={{ maxWidth: 440 }}>
            <div className="modal-h"><h3>Cambiar solicitante</h3>
              <button className="icon-btn" onClick={() => setEditReq(null)}>✕</button></div>
            <div className="modal-body">
              <p className="cfg-hint">Corrige el <b>correo del cliente</b> de esta incidencia (p. ej. si se escribió mal).
                Solo cambia en este ticket; el contacto anterior se queda con los suyos.</p>
              <label className="field"><span className="lbl">Correo <em>*</em></span>
                <input type="email" autoFocus value={editReq.email}
                  onChange={(e) => setEditReq((s) => ({ ...s, email: e.target.value }))} placeholder="cliente@empresa.com" /></label>
              <label className="field"><span className="lbl">Nombre <span className="hint">(opcional)</span></span>
                <input value={editReq.name}
                  onChange={(e) => setEditReq((s) => ({ ...s, name: e.target.value }))} placeholder="Nombre del cliente" /></label>
            </div>
            <div className="modal-foot">
              <button className="btn ghost" onClick={() => setEditReq(null)}>Cancelar</button>
              <button className="btn" disabled={!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test((editReq.email || '').trim())}
                onClick={async () => {
                  const r = await api.setRequester(id, editReq.email.trim(), editReq.name.trim())
                  if (r?.ok) { setEditReq(null); toast(r.unchanged ? 'Ese ya era el solicitante' : 'Solicitante actualizado'); load(); onChange?.() }
                  else toast(r?.error || 'No se pudo cambiar', 'err')
                }}>Guardar</button>
            </div>
          </div>
        </div>
      )}

      {justificar && (
        <div className="modal-bg" onMouseDown={(e) => e.target.classList.contains('modal-bg') && setJustificar(false)}>
          <div className="modal jst-dlg">
            <div className="modal-h"><h3>Se cerró fuera de plazo</h3>
              <button className="icon-btn" onClick={() => setJustificar(false)}>✕</button></div>

            <div className="modal-body">
              <p className="cfg-hint">
                Este ticket ha superado su plazo. Si quieres, deja constancia de <b>por qué</b>: se guarda como
                <b> nota interna</b> —el cliente no la ve— y sirve para entender después qué se atasca.
              </p>
              <label className="field"><span className="lbl">Motivo <span className="hint">(opcional)</span></span>
                <textarea rows={3} autoFocus value={motivo} onChange={(e) => setMotivo(e.target.value)}
                  placeholder="Faltaba una pieza del proveedor · hubo que escalarlo a fábrica · …" /></label>
            </div>

            <div className="modal-foot">
              <button className="btn ghost" onClick={() => { setJustificar(false); setMotivo('') }}>Ahora no</button>
              <button className="btn" onClick={async () => {
                const txt = motivo.trim()
                if (!txt) { setJustificar(false); return }
                const r = await api.ticketNote(id, `<p>${txt.replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c])}</p>`, true)
                if (r.ok) { toast('Motivo guardado en el hilo'); setJustificar(false); setMotivo(''); load() }
                else toast(r.error || 'Error', 'err')
              }}>Guardar motivo</button>
            </div>
          </div>
        </div>
      )}

      {/* Diálogo de opciones del PDF */}
      {pdfOpts && (
        <div className="pdf-dialog-bg" onClick={(e) => e.target.classList.contains('pdf-dialog-bg') && !pdfOpts.busy && setPdfOpts(null)}>
          <div className="pdf-dialog">
            <div className="pdf-dialog-h"><Icon.file /> Generar PDF del ticket</div>
            <p className="pdf-dialog-sub">Elige qué incluir en el documento.</p>
            <label className="pdf-opt">
              <span className="fb-switch"><input type="checkbox" checked={pdfOpts.notes} onChange={(e) => setPdfOpts((o) => ({ ...o, notes: e.target.checked }))} /><span className={`fb-toggle ${pdfOpts.notes ? 'on' : ''}`} /></span>
              <span className="pdf-opt-tx"><b>Notas internas</b><small>Los comentarios que no ve el cliente</small></span>
            </label>
            <label className="pdf-opt">
              <span className="fb-switch"><input type="checkbox" checked={pdfOpts.images} onChange={(e) => setPdfOpts((o) => ({ ...o, images: e.target.checked }))} /><span className={`fb-toggle ${pdfOpts.images ? 'on' : ''}`} /></span>
              <span className="pdf-opt-tx"><b>Imágenes</b><small>Capturas incrustadas en el hilo</small></span>
            </label>
            <label className="pdf-opt">
              <span className="fb-switch"><input type="checkbox" checked={pdfOpts.anon} onChange={(e) => setPdfOpts((o) => ({ ...o, anon: e.target.checked }))} /><span className={`fb-toggle ${pdfOpts.anon ? 'on' : ''}`} /></span>
              <span className="pdf-opt-tx"><b>Agentes anónimos</b><small>Oculta qué agente atendió: sale como «Soporte» (el cliente sí se muestra)</small></span>
            </label>
            <div className="pdf-dialog-foot">
              <button className="btn ghost" onClick={() => setPdfOpts(null)} disabled={pdfOpts.busy}>Cancelar</button>
              <button className="btn" onClick={genPdf} disabled={pdfOpts.busy}><Icon.file /> {pdfOpts.busy ? 'Generando…' : 'Generar PDF'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/* «Hotel recordado»: el hotel (sede › marca › grupo) que se confirmó de este contacto. Es solo informativo: el correo se comprueba igual en cada ticket. */
function HotelRecordado({ h }) {
  if (!h) return null
  const fmt = (iso) => (iso ? new Date(iso + 'T00:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }) : '')
  const ruta = [h.sede, h.marca, h.grupo].filter(Boolean)
  const porMarca = !h.sede && !!h.marca   // usuario de varios hoteles de una marca: no hay un hotel concreto
  const origen = h.por === 'agente' ? 'un agente' : h.por === 'correo' ? 'su correo' : null
  return (
    <div className={`tkm-hotel ${h.vigente ? '' : 'old'}`} title={h.vigente ? 'Este contacto ya se verificó en este hotel: la IA no vuelve a preguntarlo. El correo se comprueba igual en cada ticket.' : 'El vínculo caducó: la IA volverá a preguntar el hotel.'}>
      <Icon.building />
      <div>
        <b>{h.vigente ? (porMarca ? 'Varios hoteles de la marca' : 'Hotel recordado') : (porMarca ? 'Marca anterior (caducada)' : 'Hotel anterior (caducado)')}</b>
        <span>{ruta.join(' · ')}</span>
        <small>{h.desde ? `Confirmado el ${fmt(h.desde)}${origen ? ` por ${origen}` : ''}` : 'Sin fecha de confirmación'}{h.vigente && h.hasta ? ` · vale hasta ${fmt(h.hasta)}` : ''}</small>
      </div>
    </div>
  )
}