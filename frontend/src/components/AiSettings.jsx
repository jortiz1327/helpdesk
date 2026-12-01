import { useState, useEffect, useCallback } from 'react'
import { api } from '../api.js'
import { fmtDate } from '../util.js'
import { Icon } from '../icons.jsx'
import { useToast } from '../App.jsx'

/* -------------------------------------------------------------------------
 * AJUSTES › ASISTENTE IA. Encender o apagar las sugerencias, ver cuánto
 * aciertan según lo que valoran los agentes, y alimentar la base de
 * conocimiento. La clave del proveedor NO se pone aquí: va en el .env del
 * servidor, y esta pantalla solo dice si hay una.
 * ---------------------------------------------------------------------- */
const fmtTok = (n) => (n >= 1e6 ? (n / 1e6).toFixed(2) + ' M' : n >= 1e3 ? (n / 1e3).toFixed(1) + ' k' : String(n))
const ESTADO = { pending: 'sin usar', validated: 'en uso', rejected: 'retirada' }
const euros =(usd) => (usd > 0 && usd < 0.01 ? '< 0,01 $' : usd.toFixed(2).replace('.', ',') + ' $')

export default function AiSettings() {
  const toast = useToast()
  const [d, setD] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => { api.aiAdmin().then((r) => setD(r?.ok ? r : { error: r?.error || 'No se pudo cargar' })) }, [])
  useEffect(() => { load() }, [load])

  if (!d) return <div className="center-load"><div className="spinner" /></div>
  if (d.error) return <div className="card em-card"><p className="em-desc">{d.error}</p></div>

  const cambiar = async (enabled) => {
    setBusy(true)
    const r = await api.aiAdminSave(enabled)
    setBusy(false)
    if (r?.ok) { setD(r); toast(enabled ? 'Asistente activado' : 'Asistente apagado') }
    else toast(r?.error || 'No se pudo guardar', 'err')
  }
  const guardarTope = async (v) => {
    setBusy(true)
    const r = await api.aiAdminBudget(v)
    setBusy(false)
    if (r?.ok) { setD(r); toast('Tope mensual guardado') }
    else toast(r?.error || 'No se pudo guardar', 'err')
  }
  const guardarApps = async (apps) => {
    setBusy(true)
    const r = await api.aiAdminApps(apps)
    setBusy(false)
    if (r?.ok) { setD(r); toast('Lista guardada') }
    else toast(r?.error || 'No se pudo guardar', 'err')
  }
  const marcarManual = async (area) => {
    setBusy(true)
    const r = await api.aiAdminManual(area)
    setBusy(false)
    if (r?.ok) { setD(r); toast('Área marcada como revisada hoy') }
    else toast(r?.error || 'No se pudo marcar', 'err')
  }
  const revisarConocimiento = async () => {
    setBusy(true)
    const r = await api.aiAdminRevisar()
    setBusy(false)
    if (r?.ok) { setD(r); toast(r.total ? `Revisión hecha: ${r.total} contradicción${r.total > 1 ? 'es' : ''} por corregir` : 'Revisión hecha: sin contradicciones') }
    else toast(r?.error || 'No se pudo revisar', 'err')
  }
  const indexar = async () => {
    setBusy(true)
    const r = await api.aiAdminIndex()
    setBusy(false)
    if (r?.ok) { setD(r); toast(`Conocimiento actualizado: ${r.nuevos} tickets nuevos`) }
    else toast(r?.error || 'No se pudo actualizar', 'err')
  }

  const revisar = async (id, status) => {
    setBusy(true)
    const r = await api.aiAdminReview(id, status)
    setBusy(false)
    if (r?.ok) { setD(r); toast(status === 'validated' ? 'Corrección en uso otra vez' : status === 'rejected' ? 'Corrección retirada: la IA ya no la usa' : 'Corrección sin usar') }
    else toast(r?.error || 'No se pudo guardar', 'err')
  }

  const { stats: s, knowledge: k } = d
  const valoradas = s.up + s.down

  return (
    <>
      <div className="cfg-head"><h2>Asistente de IA</h2></div>

      <div className="card em-card">
        <p className="em-desc">
          En horario de atención, la IA <b>propone un borrador</b> de respuesta en la ficha del ticket. <b>Nunca envía nada</b>:
          la persona lo revisa, lo usa o lo corrige. Cada 👎 con su corrección se guarda y mejora las siguientes sugerencias al momento.
        </p>
        <label className="fb-req-row" style={{ marginTop: 4 }}>
          <span className="fb-switch"><input type="checkbox" checked={d.enabled} disabled={busy}
            onChange={(e) => cambiar(e.target.checked)} /><span className={`fb-toggle ${d.enabled ? 'on' : ''}`} /></span>
          <span className="fb-req-label">Sugerir respuestas a los agentes
            <span className="hint"> · {d.configured ? `${d.provider} (${d.model})` : 'falta la clave del proveedor en el .env del servidor'}</span>
          </span>
        </label>
        {!d.configured ? <p className="em-desc" role="status" style={{ marginTop: 8 }}>Sin clave no sale ningún dato hacia fuera.</p> : null}
        <p className="em-desc" style={{ marginTop: 8 }}>
          Con el asistente activo, el texto de la conversación (y los casos parecidos) viaja al proveedor para redactar el borrador.
        </p>
      </div>

      <div className="card em-card" style={{ marginTop: 12 }}>
        <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>Cómo lo está haciendo</h3>
        {s.total === 0 ? (
          <p className="em-desc">Aún no hay sugerencias. Aparecerán al abrir tickets con un mensaje del cliente sin contestar.</p>
        ) : (
          <dl className="ai-stats">
            <div><dt>Sugerencias</dt><dd>{s.total}</dd></div>
            <div><dt>Usadas como base</dt><dd>{s.used}</dd></div>
            <div><dt>Valoradas</dt><dd>{valoradas}</dd></div>
            <div><dt>Acierto</dt><dd>{s.accuracy === null ? '—' : `${s.accuracy} %`}</dd></div>
            <div><dt>No supo</dt><dd>{s.abstained}</dd></div>
            <div><dt>Fallos</dt><dd>{s.failed}</dd></div>
          </dl>
        )}
        {valoradas > 0 && valoradas < 20 ? <p className="em-desc" style={{ marginTop: 8 }}>Con menos de 20 valoraciones el acierto aún dice poco.</p> : null}
      </div>

      {d.medicion && d.medicion.borradores > 0 && (() => {
        const m = d.medicion, u = m.por_uso
        const min = (x) => x === null || x === undefined ? '—' : x < 60 ? `${x} min` : `${Math.round(x / 6) / 10} h`
        return (
          <div className="card em-card" style={{ marginTop: 12 }}>
            <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>¿Ayuda de verdad? <small className="muted">· últimos {m.days} días</small></h3>
            <dl className="ai-stats">
              <div><dt>Borradores</dt><dd>{m.borradores}</dd></div>
              <div><dt>Enviada casi igual</dt><dd>{m.pct_sin_cambios === null ? '—' : `${m.pct_sin_cambios} %`}</dd></div>
              <div><dt>Aprovechada (igual o retocada)</dt><dd>{m.pct_aprovechada === null ? '—' : `${m.pct_aprovechada} %`}</dd></div>
              <div><dt>Reescrita del todo</dt><dd>{u.reescrita}</dd></div>
              <div><dt>Sin respuesta aún</dt><dd>{u.sin_respuesta}</dd></div>
              <div><dt>Tarda en contestar tras la sugerencia</dt><dd>{min(m.min_hasta_enviar)}</dd></div>
            </dl>
            <p className="em-desc" style={{ marginTop: 8 }}>
              Primera respuesta a un ticket nuevo: <b>{min(m.min_primera_con_ia)}</b> con sugerencia ({m.tickets_con_ia} tickets) frente a <b>{min(m.min_primera_sin_ia)}</b> sin ella ({m.tickets_sin_ia}).
              Es orientativo: los tickets no se reparten al azar entre unos y otros, y no mide el tiempo que cada agente se ahorra al escribir.
            </p>
          </div>
        )
      })()}


      {d.budget && <AiBudget b={d.budget} busy={busy} onSave={guardarTope} />}

      <AiAppsAjenas lista={d.apps_ajenas || []} busy={busy} onSave={guardarApps} />

      {d.apis && <AiPanelApis apis={d.apis} hoteles={d.hotels_api} />}

      <AiHistorial />

      {d.usage && (
        <div className="card em-card" style={{ marginTop: 12 }}>
          <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>Consumo y coste estimado</h3>
          <dl className="ai-stats">
            {[['Hoy', d.usage.today], ['Últimos 30 días', d.usage.month], ['Total', d.usage.total]].map(([t, u]) => (
              <div key={t}>
                <dt>{t}</dt>
                <dd>{euros(u.cost)}</dd>
                <small className="muted">{u.calls} llamadas · {fmtTok(u.input)} entrada · {fmtTok(u.output)} salida</small>
              </div>
            ))}
          </dl>
          <p className="em-desc" style={{ marginTop: 8 }}>Estimación en dólares a partir de los tokens guardados y la tarifa configurada ({d.model}); la cifra oficial es la de la consola del proveedor, que puede tardar en actualizarse. Solo cuenta las llamadas que ya devolvieron una respuesta.</p>
        </div>
      )}

      <div className="card em-card" style={{ marginTop: 12 }}>
        <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>Base de conocimiento</h3>
        <p className="em-desc">
          {k.tickets} tickets resueltos y {k.manuals} trozos de la guía del cliente
          {k.last ? <> · actualizada {fmtDate(k.last)}</> : null}. Se quitan correos, teléfonos y nombres; las <b>notas internas nunca entran</b>.
        </p>
        {d.docs_pending && (d.docs_pending.changed + d.docs_pending.nuevos + d.docs_pending.borrados) > 0 && (
          <p className="ai-revisar" role="alert">
            <b>La memoria está desactualizada:</b> {[
              d.docs_pending.changed ? `${d.docs_pending.changed} documento${d.docs_pending.changed > 1 ? 's' : ''} cambiado${d.docs_pending.changed > 1 ? 's' : ''}` : null,
              d.docs_pending.nuevos ? `${d.docs_pending.nuevos} nuevo${d.docs_pending.nuevos > 1 ? 's' : ''}` : null,
              d.docs_pending.borrados ? `${d.docs_pending.borrados} borrado${d.docs_pending.borrados > 1 ? 's' : ''}` : null,
            ].filter(Boolean).join(', ')}. Pulsa «Actualizar conocimiento» para que la IA use lo último.
            {d.docs_pending.ejemplos.length > 0 ? <small className="muted"> Por ejemplo: {d.docs_pending.ejemplos.join(', ')}.</small> : null}
          </p>
        )}
        <button className="btn" disabled={busy} onClick={indexar}><Icon.refresh /> {busy ? 'Actualizando…' : 'Actualizar conocimiento'}</button>
      </div>

      {d.manuales && <AiManuales areas={d.manuales} busy={busy} onRevisado={marcarManual} />}
      {d.revision && <AiRevision r={d.revision} busy={busy} onRevisar={revisarConocimiento} />}

      <div className="card em-card" style={{ marginTop: 12 }}>
        <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>Lo que la IA no ha sabido hacer</h3>
        <p className="muted" style={{ margin: '0 0 8px', fontSize: 13 }}>Consultas en las que se ha rendido por falta de base, o que han fallado. Son las pistas de qué documentar o corregir: añade la respuesta como FAQ o en la documentación y se reducirán.</p>
        {(d.gaps || []).length === 0 ? <p className="muted" style={{ margin: 0, fontSize: 13 }}>Aún no hay casos.</p> : (
          <ul className="ai-corr">
            {d.gaps.map((g) => (
              <li key={g.id}><b className="mono">{g.ticket_code}</b> <small>{fmtDate(g.created_at)} · {g.status === 'abstained' ? 'No tenía base para contestar' : 'Error: ' + (g.error || 'desconocido')}</small><q>{g.subject}</q></li>
            ))}
          </ul>
        )}
      </div>

      {d.corrections.length > 0 && (
        <div className="card em-card" style={{ marginTop: 12 }}>
          <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>
            Correcciones de los agentes
          </h3>
          <p className="muted" style={{ margin: '0 0 8px', fontSize: 13 }}>
            Lo que corrige un agente entra directo en la memoria de la IA: nadie tiene que validarlo antes.
            No hace falta revisarlas una a una; solo si ves alguna mala, puedes retirarla y la IA deja de usarla.
          </p>
          <ul className="ai-corr">
            {d.corrections.map((c) => (
              <li key={c.id}>
                <b className="mono">{c.ticket_code}</b> <small>{fmtDate(c.rated_at)} · {ESTADO[c.correction_status] || c.correction_status}</small>
                <q>{c.correction}</q>
                <span style={{ display: 'inline-flex', gap: 6, marginTop: 4 }}>
                  {c.correction_status === 'rejected'
                    ? <button className="btn" disabled={busy} onClick={() => revisar(c.id, 'validated')}>Volver a usarla</button>
                    : <button className="btn" disabled={busy} onClick={() => revisar(c.id, 'rejected')}>Retirar</button>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}

/* Historial de valoraciones: quién valoró qué, cuándo, qué sugirió la IA, qué corrigió la persona y qué se envió al final. Solo se añade. */
const FILTROS = [['', 'Todo'], ['up', '👍 Bien'], ['down', '👎 Corregidas'], ['review', 'Revisiones']]
function AiHistorial() {
  const [abierto, setAbierto] = useState(false)
  const [filtro, setFiltro] = useState('')
  const [q, setQ] = useState('')
  const [h, setH] = useState({ total: 0, items: [] })
  const [cargando, setCargando] = useState(false)
  const cargar = useCallback(async (f, texto, offset) => {
    setCargando(true)
    try {
      const r = await api.aiAdminHistory(f, texto, offset)
      setH((p) => ({ total: r.total, items: offset ? [...p.items, ...r.items] : r.items }))
    } catch { /* el historial es de consulta: si falla, se queda como estaba */ }
    setCargando(false)
  }, [])
  useEffect(() => { if (abierto) cargar(filtro, q, 0) }, [abierto, filtro]) // eslint-disable-line react-hooks/exhaustive-deps
  const quien = (x) => x.type === 'review'
    ? `${x.user || 'Alguien'} ${x.status === 'validated' ? 'volvió a usar' : x.status === 'rejected' ? 'retiró' : 'dejó sin usar'} la corrección`
    : `${x.user || 'Alguien'} valoró ${x.rating === 'up' ? (x.auto ? '👍 bien (se envió sin cambios)' : '👍 bien') : x.rating === 'na' ? '➖ no aplicaba' : '👎 mal'}`
  return (
    <div className="card em-card" style={{ marginTop: 12 }}>
      <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>Historial de valoraciones</h3>
      <p className="em-desc">Cada valoración y cada validación queda apuntada para siempre: quién, cuándo, qué sugirió la IA, qué corrigió la persona y qué se envió finalmente al cliente.</p>
      {!abierto ? <button className="btn" onClick={() => setAbierto(true)}>Ver historial</button> : (
        <>
          <div className="ai-hist-filtros">
            {FILTROS.map(([k, t]) => <button key={k} className={'btn' + (filtro === k ? ' primary' : '')} onClick={() => setFiltro(k)}>{t}</button>)}
            <form onSubmit={(e) => { e.preventDefault(); cargar(filtro, q, 0) }}>
              <input className="input" placeholder="Ticket (TK-…)" value={q} onChange={(e) => setQ(e.target.value)} />
            </form>
          </div>
          {h.items.length === 0 && !cargando ? <p className="muted" style={{ margin: '8px 0 0', fontSize: 13 }}>No hay nada que enseñar con ese filtro.</p> : (
            <ul className="ai-hist">
              {h.items.map((x) => (
                <li key={x.id} data-t={x.type === 'review' ? 'review' : x.rating}>
                  <div className="ai-hist-cab"><b>{quien(x)}</b> <small>{fmtDate(x.at)} · <span className="mono">{x.ticket_code}</span>{x.used ? ' · la copió' : ''}</small></div>
                  <details>
                    <summary>{x.subject || 'Ver detalle'}</summary>
                    <dl>
                      <div><dt>La IA sugirió</dt><dd>{x.ai || '—'}</dd></div>
                      {x.reason ? <div><dt>Motivo</dt><dd>{x.reason}</dd></div> : null}
                      {x.correction ? <div><dt>La persona indicó{x.status ? ` (${ESTADO[x.status] || x.status})` : ''}</dt><dd>{x.correction}</dd></div> : null}
                      <div><dt>Se envió al cliente</dt><dd>{x.sent ? <>{x.sent.text}<small className="muted"> — {x.sent.by || 'sistema'}, {fmtDate(x.sent.at)}</small></> : 'Todavía nada tras esta sugerencia'}</dd></div>
                    </dl>
                  </details>
                </li>
              ))}
            </ul>
          )}
          {h.items.length < h.total ? <button className="btn" disabled={cargando} onClick={() => cargar(filtro, q, h.items.length)}>{cargando ? 'Cargando…' : `Ver más (${h.total - h.items.length})`}</button> : null}
        </>
      )}
    </div>
  )
}

/* Manuales por área: qué documentación tiene la IA de cada una, cuándo cambió, cuándo se revisó y si ya está en su memoria. */
const NIVEL_MAN = { ok: 'Al día', revisar: 'Toca revisar', pendiente: 'Sin cargar en la memoria', vacia: 'Sin manuales' }
const fecha = (s) => (s ? new Date(s + 'T00:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
function AiManuales({ areas, busy, onRevisado }) {
  return (
    <div className="card em-card" style={{ marginTop: 12 }}>
      <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>Manuales por área</h3>
      <p className="em-desc">Lo que la IA sabe de cada área sale de estos manuales. Cuando cambie la aplicación: edita el manual de su área, despliega, pulsa «Actualizar conocimiento» y marca el área como revisada. Se avisa aquí cuando toca volver a revisarla.</p>
      <div className="ai-apis">
        {areas.map((a) => {
          const pend = a.pendientes.nuevos + a.pendientes.cambiados + a.pendientes.borrados
          return (
            <section key={a.clave} className="ai-api" data-level={a.nivel === 'ok' ? 'ok' : a.nivel === 'vacia' ? 'sin_uso' : 'aviso'} aria-label={a.nombre}>
              <header>
                <b>{a.nombre}</b>
                <span className="ai-api-n" data-level={a.nivel === 'ok' ? 'ok' : a.nivel === 'vacia' ? 'sin_uso' : 'aviso'}>{a.estado === 'en_espera' && a.nivel !== 'vacia' ? 'En espera · ' : ''}{NIVEL_MAN[a.nivel]}</span>
              </header>
              <small className="muted">{a.descripcion}</small>
              {a.archivos > 0 ? (
                <>
                  <dl className="ai-api-k">
                    <div><dt>Manuales</dt><dd>{a.archivos}</dd></div>
                    <div><dt>Trozos en memoria</dt><dd>{a.trozos}</dd></div>
                    <div><dt>Cambiado</dt><dd>{fecha(a.cambiado)}</dd></div>
                    <div><dt>Cargado en la IA</dt><dd>{fecha(a.indexado)}</dd></div>
                    <div><dt>Revisado</dt><dd>{a.revisado ? fecha(a.revisado) : 'nunca'}</dd></div>
                    <div><dt>Revisar cada</dt><dd>{a.revision_dias} d</dd></div>
                  </dl>
                  {pend > 0 && <small className="ai-api-err">Sin cargar en la IA: {[a.pendientes.nuevos && a.pendientes.nuevos + ' nuevo' + (a.pendientes.nuevos > 1 ? 's' : ''), a.pendientes.cambiados && a.pendientes.cambiados + ' cambiado' + (a.pendientes.cambiados > 1 ? 's' : ''), a.pendientes.borrados && a.pendientes.borrados + ' borrado' + (a.pendientes.borrados > 1 ? 's' : '')].filter(Boolean).join(', ')}. Pulsa «Actualizar conocimiento».</small>}
                  <button className="btn sm ghost" disabled={busy} onClick={() => onRevisado(a.clave)}><Icon.check /> Revisado hoy</button>
                </>
              ) : <p className="em-desc" style={{ margin: '6px 0 0' }}>Aún no hay manuales de esta área.</p>}
            </section>
          )
        })}
      </div>
    </div>
  )
}

/* Revisión periódica de la memoria: contradicciones entre manuales, reglas y casos, y respuestas antiguas desfasadas. */
const NIVEL_REV = { ok: 'Sin contradicciones', contradicciones: 'Hay contradicciones', retrasada: 'Revisión retrasada', sin_revisar: 'Sin revisar todavía' }
function AiRevision({ r, busy, onRevisar }) {
  const u = r.ultima
  const hallazgos = u ? [...(u.ficheros || []), ...(u.base || [])] : []
  const nivel = r.nivel === 'ok' ? 'ok' : r.nivel === 'sin_revisar' ? 'sin_uso' : r.nivel === 'contradicciones' ? 'mal' : 'aviso'
  return (
    <div className="card em-card" style={{ marginTop: 12 }}>
      <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>Revisión del conocimiento</h3>
      <p className="em-desc">Cada lunes se comprueba, sin gastar IA, que los manuales, las reglas, las correcciones y las plantillas no se contradigan con lo decidido (correo de postventa, pilas, fotos antes de Garantías…) y se marcan como desfasadas las respuestas antiguas del equipo que lo contradicen: solo sirven para entender el caso, no para copiarlas.</p>
      <section className="ai-api" data-level={nivel} aria-label="Revisión del conocimiento">
        <header>
          <b>{u ? 'Última revisión: ' + fecha(u.fecha.slice(0, 10)) : 'Aún no se ha revisado'}</b>
          <span className="ai-api-n" data-level={nivel}>{NIVEL_REV[r.nivel]}</span>
        </header>
        <dl className="ai-api-k">
          <div><dt>Contradicciones</dt><dd className={u && u.total ? 'mal' : ''}>{u ? u.total : '—'}</dd></div>
          <div><dt>Casos desfasados</dt><dd>{r.tickets_desfasados} de {r.tickets_total}</dd></div>
          <div><dt>Casos excluidos</dt><dd>{r.tickets_excluidos}</dd></div>
          <div><dt>Se repite cada</dt><dd>{r.cada_dias} d</dd></div>
        </dl>
        {hallazgos.length > 0 && (
          <ul className="ai-api-err" style={{ margin: '8px 0 0', paddingLeft: 18 }}>
            {hallazgos.map((h, i) => (
              <li key={i}><b>{h.titulo}</b> · {h.donde}<br /><small className="muted">{h.texto}</small></li>
            ))}
          </ul>
        )}
        <button className="btn sm ghost" disabled={busy} onClick={onRevisar}><Icon.refresh /> Revisar ahora</button>
      </section>
    </div>
  )
}

/* Estado de cada API o herramienta de la IA (últimas 24 h): llamadas, fallos, lentas, tiempos y caché. */
const RUTA = { '/api/support/v1/users/lookup': 'comprobar un correo', '/api/support/v1/hotels': 'buscar un hotel' }
const opNombre = (r) => RUTA[r] || (r.includes('/antennas') ? 'ver las antenas' : r.includes('/tags') ? 'ver una etiqueta' : r.includes('/positions') ? 'ver una posición' : r.includes('/users') ? 'comprobar un correo en un hotel' : r.includes('/buffets') ? 'ver los buffets' : r)
const seg = (ms) => ms == null ? '—' : ms < 1000 ? ms + ' ms' : (ms / 1000).toFixed(1).replace('.', ',') + ' s'
const NIVEL = { ok: 'Responde bien', aviso: 'Con avisos', mal: 'Está fallando', sin_uso: 'Sin uso en 24 h' }
function AiPanelApis({ apis, hoteles }) {
  return (
    <div className="card em-card" style={{ marginTop: 12 }}>
      <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>Estado de las APIs y herramientas</h3>
      <p className="em-desc">Últimas 24 horas: cuántas veces se ha usado cada una, cuántas han fallado o han ido lentas y cuánto tardan (p95: lo que tarda el 95 % de las veces). La caché es el porcentaje de consultas que se resolvieron sin volver a preguntar. Solo se anota el nombre de la operación, nunca correos ni textos.</p>
      <div className="ai-apis">
        {apis.map((a) => (
          <section key={a.id} className="ai-api" data-level={a.configurada ? a.nivel : 'sin_uso'} aria-label={a.nombre}>
            <header>
              <b>{a.nombre}</b>
              <span className="ai-api-n" data-level={a.configurada ? a.nivel : 'sin_uso'}>{a.configurada ? NIVEL[a.nivel] : 'Sin configurar'}</span>
            </header>
            <small className="muted">{a.uso}</small>
            {a.configurada && a.llamadas > 0 ? (
              <>
                <dl className="ai-api-k">
                  <div><dt>Llamadas</dt><dd>{a.llamadas}</dd></div>
                  <div><dt>Fallos</dt><dd className={a.errores ? 'mal' : ''}>{a.errores}</dd></div>
                  <div><dt>Lentas (+{String(a.umbral_lenta_s).replace('.', ',')} s)</dt><dd className={a.lentas ? 'aviso' : ''}>{a.lentas}</dd></div>
                  <div><dt>Media</dt><dd>{seg(a.media_ms)}</dd></div>
                  <div><dt>p95</dt><dd>{seg(a.p95_ms)}</dd></div>
                  <div><dt>Caché</dt><dd>{a.cache ? a.cache.pct + ' %' : '—'}</dd></div>
                </dl>
                <ul className="ai-api-ops">
                  {a.operaciones.map((o) => (
                    <li key={o.op}><span>{opNombre(o.op)}</span><small>{o.llamadas}× · media {seg(o.media_ms)} · p95 {seg(o.p95_ms)}{o.errores ? ' · ' + o.errores + ' fallo' + (o.errores > 1 ? 's' : '') : ''}</small></li>
                  ))}
                </ul>
                {a.ultimo_error && <small className="ai-api-err">Último fallo: {fmtDate(a.ultimo_error.at)} · {opNombre(a.ultimo_error.op)} · {a.ultimo_error.nota || 'error'}</small>}
              </>
            ) : <p className="em-desc" style={{ margin: '6px 0 0' }}>{a.configurada ? 'Aún no se ha usado en las últimas 24 horas.' : 'Falta configurarla en el servidor.'}</p>}
            {a.id === 'adminhoteles' && a.nivel !== 'ok' && a.nivel !== 'sin_uso' && (
              <small className="muted">Cuando falla, la IA lo dice y no afirma nada sobre el hotel ni el correo; un agente espera como máximo unos 25 s. Conviene avisar a quien gestiona el panel{hoteles?.apps ? ` (${hoteles.apps} veces alguna app de hotel no contestó)` : ''}.</small>
            )}
          </section>
        ))}
      </div>
    </div>
  )
}



/* Tope mensual: barra de gasto del mes natural, aviso al 80 % y al 100 %, gasto por día y tope editable. */
function AiBudget({ b, busy, onSave }) {
  const [v, setV] = useState(String(b.limit))
  useEffect(() => { setV(String(b.limit)) }, [b.limit])
  const pct = Math.min(100, b.pct ?? 0)
  const max = Math.max(0.0001, ...b.days.map((x) => x.cost))
  const fecha = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })
  const aviso = b.level === 'over'
    ? `Tope alcanzado: la IA no sugiere a los agentes hasta el ${fecha(b.resets)}. Sube el tope aquí si hay que seguir.`
    : b.level === 'warn' ? `Llevas el ${Math.round(b.pct)} % del tope mensual. Al llegar al 100 % la IA dejará de sugerir hasta el ${fecha(b.resets)}.` : null
  return (
    <div className="card em-card ai-budget" data-level={b.level} style={{ marginTop: 12 }}>
      <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>Tope mensual de gasto</h3>
      {aviso ? <p className="ai-budget-aviso" role="alert">{aviso}</p> : null}
      <div className="ai-budget-top">
        <b>{euros(b.spent)}</b><span className="muted"> de {b.limit > 0 ? euros(b.limit) : 'sin tope'} · {fecha(b.from)} a fin de mes{b.pct != null ? ` · ${b.pct.toString().replace('.', ',')} %` : ''}</span>
      </div>
      {b.limit > 0 ? <div className="ai-budget-bar" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: pct + '%' }} /></div> : null}
      {b.days.length > 0 && (
        <div className="ai-budget-days" aria-label="Gasto por día">
          {b.days.map((x) => <span key={x.dia} title={`${fecha(x.dia)}: ${euros(x.cost)} · ${x.calls} llamadas`}><i style={{ height: Math.max(4, x.cost / max * 100) + '%' }} /></span>)}
        </div>
      )}
      <form className="ai-budget-form" onSubmit={(e) => { e.preventDefault(); onSave(Number(v.replace(',', '.'))) }}>
        <label>Tope al mes (USD, 0 = sin tope) <input className="input" inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} /></label>
        <button className="btn" disabled={busy}>Guardar</button>
      </form>
      <p className="em-desc" style={{ marginTop: 8 }}>
        Cuenta solo las sugerencias de los agentes (mes natural; se reinicia el día 1). Los chats de prueba ({euros(b.lab)} este mes) y las evaluaciones desde la consola no cortan a los agentes. El crédito de Anthropic es compartido por toda la organización: este tope protege la parte del helpdesk.
      </p>
    </div>
  )
}

/* Hoteles o aplicaciones que no gestionamos nosotros: la IA no contesta y los pasa a una persona. Uno por línea. */
function AiAppsAjenas({ lista, busy, onSave }) {
  const [v, setV] = useState(lista.join('\n'))
  useEffect(() => { setV(lista.join('\n')) }, [lista])
  return (
    <div className="card em-card" style={{ marginTop: 12 }}>
      <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>Hoteles o aplicaciones que no gestionamos</h3>
      <p className="em-desc">Si el cliente (en el asunto, el mensaje o el correo) nombra uno de estos, la IA no contesta: lo pasa a una persona. Escribe uno por línea.</p>
      <form onSubmit={(e) => { e.preventDefault(); onSave(v) }}>
        <textarea className="input" rows={4} value={v} onChange={(e) => setV(e.target.value)} aria-label="Hoteles o aplicaciones que no gestionamos" placeholder="Hotel Ejemplo" />
        <button className="btn" disabled={busy} style={{ marginTop: 8 }}>Guardar lista</button>
      </form>
    </div>
  )
}
