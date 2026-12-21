import { useRef, useState, useEffect } from 'react'
import { api } from '../api.js'
import { Icon } from '../icons.jsx'
import RichInput from './RichInput.jsx'
import AiSuggestion from './AiSuggestion.jsx'

const esCorreo = (d) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.trim())

/**
 * COMPOSER — el editor de respuestas del ticket: RichInput + botón de enviar.
 *
 * En los tickets de correo lleva además los DESTINATARIOS: quien venía en copia en
 * el hilo sigue en la conversación, así que se propone solo y el agente decide.
 */
export default function Composer({ onSend, disabled = false, disabledHint, to, ccSugerido = [], ticketId = null, cannedVars = null, mentionUsers = null, canSchedule = false, wa = null, aiTurn = null, onAiChange = null, aiOff = false, aiSoporte = true }) {
  const ed = useRef(null)
  const [empty, setEmpty] = useState(true)
  const [sending, setSending] = useState(false)   // envío en curso: bloquea el botón y evita doble envío
  const [mode, setMode] = useState('reply') // 'reply' = al cliente · 'note' = interna · 'ai' = al cliente, con borrador de la IA
  const note = mode === 'note'
  /* Sugerencia de la IA: si el cliente espera respuesta (aiTurn = id de su último mensaje), el panel se abre solo y el
     borrador pasa al editor SIN enviarse. Se genera al abrir el ticket, una vez por mensaje del cliente. */
  const [aiOnBase, setAiOn] = useState(false)
  const aiOn = aiOnBase && aiSoporte   // la IA solo existe en tickets de Soporte
  const [aiOpen, setAiOpen] = useState(false)   // panel lateral de solo lectura
  useEffect(() => {
    if (!ticketId || disabled) return
    let vivo = true
    api.aiStatus().then((r) => { if (vivo) setAiOn(!!r?.enabled) }).catch(() => {})
    return () => { vivo = false }
  }, [ticketId, disabled])
  const [borradorIa, setBorradorIa] = useState(false)   // lo que hay en el editor salió de la IA: avisar de revisarlo
  const pegado = useRef('')                             // el HTML tal como quedó al pegarlo (para saber si se ha tocado)
  /* La IA escribe el mensaje tal cual en el editor. */
  const ponerSugerencia = (texto, focus = true) => {
    const html = String(texto).split(/\n{2,}/).map((p) => '<p>' + p.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>') + '</p>').join('')
    ed.current?.setHtml(html, { focus }); setEmpty(false)
    pegado.current = ed.current?.getHtml() || ''
    setBorradorIa(true)
    return true
  }
  /* Pegado automático al llegar la sugerencia. Nunca pisa algo escrito por la persona (solo un borrador de la IA sin tocar),
     ni en nota interna, ni si la IA no se atreve o dice que hay que derivarlo. */
  const alLlegar = (s) => {
    onAiChange?.()
    if (!aiTurn || mode === 'note' || bloqueadoRef.current || !ed.current) return
    if (s.status !== 'ready' || s.rating || s.sources?.derivar || !s.body) return
    if (!ed.current.isEmpty() && ed.current.getHtml() !== pegado.current) return
    ponerSugerencia(s.body, false)   // llega sola: no le quita el foco a nadie
  }
  const bloqueadoRef = useRef(false)
  const [sinIa, setSinIa] = useState(aiOff)   // «No usar IA en este ticket»
  useEffect(() => { setSinIa(aiOff) }, [aiOff])
  const [aiSola, setAiSola] = useState(false)   // el panel se abrió solo (no lo pidió el agente)
  useEffect(() => { if (aiOn && aiTurn && !sinIa && !bloqueadoRef.current) { setAiSola(true); setAiOpen(true) } }, [aiOn, aiTurn, sinIa])
  const apagarIa = async (off) => {
    setSinIa(off)
    if (off) {
      setAiOpen(false)
      // Si lo del editor es el borrador de la IA sin tocar, se quita: ya no se quiere.
      if (pegado.current && ed.current?.getHtml() === pegado.current) { ed.current.reset(); setEmpty(true); setBorradorIa(false); pegado.current = ''; if (draftKey) localStorage.removeItem(draftKey) }
    }
    const r = await api.aiTicketOff(ticketId, off)
    if (!r?.ok) { setSinIa(!off); window.alert(r?.error || 'No se pudo guardar'); return }
    onAiChange?.()
  }
  /* Un clic desde el panel: pasa la sugerencia al editor de respuesta (no la envía). Si ya hay texto, pide confirmación antes de pisarlo. */
  const insertarSugerencia = (texto) => {
    if (ed.current && !ed.current.isEmpty() && !window.confirm('Ya hay texto escrito en la respuesta. ¿Sustituirlo por la sugerencia?')) return false
    setMode('reply')
    ponerSugerencia(texto)
    return true
  }
  /* WhatsApp (`wa` ={ window_open, window_closes }): fuera de la ventana de 24 h Meta no
     deja escribir al cliente, así que la respuesta se bloquea (la nota interna no). */
  const waCerrada = !!wa && !note && !wa.window_open
  const waCierra = wa?.window_open && wa.window_closes ? new Date(wa.window_closes) : null
  const waPocoMargen = waCierra && waCierra - Date.now() < 3 * 3600 * 1000
  const bloqueado = disabled || waCerrada
  bloqueadoRef.current = disabled || (!!wa && !wa.window_open)
  // Programar envío (solo respuesta por correo): menú del botón partido.
  const [schedOpen, setSchedOpen] = useState(false)
  const [schedCustom, setSchedCustom] = useState(false)
  const [schedWhen, setSchedWhen] = useState('')
  const schedRef = useRef(null)
  useEffect(() => {
    if (!schedOpen) return
    const h = (e) => { if (schedRef.current && !schedRef.current.contains(e.target)) { setSchedOpen(false); setSchedCustom(false) } }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [schedOpen])

  /* Memoria de respuestas efectivas: las que funcionaron en casos PARECIDOS a este
     ticket. Se cargan al abrir y el agente puede insertarlas con un clic. */
  const [efectivas, setEfectivas] = useState([])
  const [verEf, setVerEf] = useState(false)
  useEffect(() => {
    if (!ticketId) return
    api.suggestEffective(ticketId).then((r) => setEfectivas(r?.items || [])).catch(() => setEfectivas([]))
  }, [ticketId])
  const insertarEfectiva = (e) => {
    ed.current?.setHtml(e.body); setEmpty(false); setVerEf(false)
    api.usedEffective(e.id).catch(() => {})
  }
  const tituloEf = (e) => {
    const tmp = document.createElement('div'); tmp.innerHTML = e.body || ''
    return (tmp.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 90) || '(respuesta)'
  }
  // Texto COMPLETO (para el tooltip): conserva los saltos de párrafo para que se lea
  // como el mensaje original, no todo pegado en una línea.
  const textoEf = (e) => {
    const html = (e.body || '').replace(/<\/(p|div|li|tr)>/gi, '\n').replace(/<br\s*\/?>/gi, '\n')
    const tmp = document.createElement('div'); tmp.innerHTML = html
    return (tmp.textContent || '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim() || '(respuesta)'
  }

  const [cc, setCc] = useState([])
  const [bcc, setBcc] = useState([])
  const [verCopias, setVerCopias] = useState(false)

  /* Las copias del hilo llegan con el ticket (asíncronas) y se proponen marcadas:
     si alguien estaba en la conversación, dejarlo fuera sin querer es el fallo caro. */
  useEffect(() => {
    setCc(ccSugerido)
    if (ccSugerido.length) setVerCopias(true)
  }, [ccSugerido.join(',')])

  const send = async (schedule = '', sendAt = '') => {
    if (sending) return   // ya hay un envío en curso: no dispares otro
    setSending(true)
    let ok = false
    try {
      ok = await onSend?.({
        html: ed.current.getHtml(), files: ed.current.getFiles(), internal: note, cc, bcc,
        mentions: note ? (ed.current.getMentions?.() || []) : [],   // @menciones solo en nota interna
        schedule, send_at: sendAt,   // programar el envío (solo respuesta, no nota)
      })
    } catch { ok = false } finally { setSending(false) }
    // Si el envío FALLÓ (o lanzó), se conserva lo escrito y su borrador para reintentar.
    if (!ok) return
    ed.current.reset()
    setEmpty(true)
    setBorradorIa(false)
    pegado.current = ''
    setBcc([])   // el Cco no se arrastra al siguiente mensaje; el Cc sí (sigue el hilo)
    setSchedOpen(false); setSchedCustom(false); setSchedWhen('')
    if (draftKey) localStorage.removeItem(draftKey)   // enviado: fuera el borrador
  }

  /* --- Autosave del borrador por ticket -------------------------------------
   * Al saltar de un ticket a otro, el Composer se remonta y se perdía lo escrito.
   * Se guarda un borrador por ticket (con su modo) y se restaura al volver; se borra
   * al enviar. En una cola donde se salta mucho, esto evita perder respuestas a medias. */
  const draftKey = ticketId ? `tk_draft_${ticketId}` : null
  const draftTimer = useRef(null)

  useEffect(() => {
    if (!draftKey) return
    try {
      const saved = JSON.parse(localStorage.getItem(draftKey) || 'null')
      if (saved?.html) {
        setMode(saved.note ? 'note' : 'reply')
        ed.current?.setHtml(saved.html, { focus: !saved.ia })   // el hijo ya montó: el ref está listo
        setEmpty(false)
        if (saved.ia) { pegado.current = saved.ia; setBorradorIa(true) }
      }
    } catch { /* borrador corrupto: se ignora */ }
  }, [draftKey])   // eslint-disable-line react-hooks/exhaustive-deps

  const guardarBorrador = () => {
    setEmpty(ed.current.isEmpty())
    if (ed.current.isEmpty()) { setBorradorIa(false); pegado.current = '' }
    if (!draftKey) return
    clearTimeout(draftTimer.current)
    draftTimer.current = setTimeout(() => {
      if (ed.current?.isEmpty()) localStorage.removeItem(draftKey)
      else localStorage.setItem(draftKey, JSON.stringify({ html: ed.current.getHtml(), note, ia: pegado.current }))
    }, 400)
  }

  return (
    <div className={`cmp-wrap ${note ? 'note-mode' : ''}`} onKeyDown={(e) => {
      if (e.target.closest?.('.ai-drawer')) return   // el panel de la IA vive aquí dentro: sus teclas no envían nada
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !bloqueado && !empty && !sending) send()
    }}>
      {/* Conmutador: responder al cliente vs nota interna (solo la ven los agentes) */}
      <div className="cmp-mode">
        <button type="button" className={`cmp-mode-btn ${mode === 'reply' ? 'on' : ''}`} onClick={() => setMode('reply')}>
          <Icon.send /> Responder
        </button>
        <button type="button" className={`cmp-mode-btn note ${note ? 'on' : ''}`} onClick={() => setMode('note')}>
          <Icon.note /> Nota interna
        </button>
        {aiOn && !sinIa && (
          <button type="button" className={`cmp-mode-btn ai ${aiOpen ? 'on' : ''}`} onClick={() => { setAiSola(false); setAiOpen((v) => !v) }} aria-expanded={aiOpen}>
            <Icon.bolt /> Sugerencia de IA
          </button>
        )}
        {aiOn && ticketId && (
          <label className="cmp-ia-off" title="La IA deja de consultarse en este ticket. Puedes volver a activarla cuando quieras.">
            <input type="checkbox" checked={sinIa} onChange={(e) => apagarIa(e.target.checked)} /> No usar IA en este ticket
          </label>
        )}
      </div>
      {aiOpen && !sinIa && ticketId && <AiSuggestion key={aiTurn || 'manual'} auto={aiSola} ticketId={ticketId} onClose={() => setAiOpen(false)}
        onInsert={insertarSugerencia} onReady={alLlegar} onRated={onAiChange} />}
      {/* Destinatarios: solo al responder (una nota interna no se envía a nadie). */}
      {!note && to && (
        <div className="cmp-dest">
          <div className="cmp-dest-l">
            <span className="cmp-dest-k">Para</span>
            <span className="cmp-dest-to">{to}</span>
            <span className="spacer" />
            <button type="button" className="cmp-dest-mas" onClick={() => setVerCopias((v) => !v)}>
              {verCopias ? 'Ocultar copias' : (cc.length ? `Cc (${cc.length})` : 'Añadir copia')}
            </button>
          </div>

          {verCopias && (
            <>
              <Direcciones etiqueta="Cc" valor={cc} onChange={setCc} disabled={disabled}
                pista="Se ve quién está en copia" />
              <Direcciones etiqueta="Cco" valor={bcc} onChange={setBcc} disabled={disabled}
                pista="Nadie ve que están" />
            </>
          )}
        </div>
      )}

      {waCerrada && (
        <div className="cmp-wa-win">
          <Icon.clock />
          <span><b>Solo puedes escribirle desde el móvil.</b> Han pasado más de 24 h desde su último mensaje y WhatsApp ya no deja contestar desde el Helpdesk. Lo que le envíes desde el móvil aparecerá aquí como «Desde el móvil». Aquí sí puedes dejar una nota interna.</span>
        </div>
      )}

      {borradorIa && !note && !bloqueado && (
        <div className="cmp-ia-aviso"><Icon.bolt aria-hidden="true" /> <b>Borrador de la IA.</b> Revísalo antes de enviar: todavía no se ha enviado nada.</div>
      )}

      {/* canned = activa el menú «/» de respuestas predefinidas */}
      <RichInput
        ref={ed}
        disabled={bloqueado}
        whatsapp={!!wa && !note}
        canned
        cannedVars={cannedVars}
        mentionUsers={note ? mentionUsers : null}
        minHeight={84}
        placeholder={disabled ? (disabledHint || 'No disponible')
          : waCerrada ? 'Contesta desde el móvil (más de 24 h sin mensajes del cliente)'
          : note ? 'Escribe una nota interna… (solo la verán los agentes)'
          : wa ? 'Escribe tu respuesta por WhatsApp… (o / para respuestas rápidas)'
          : 'Escribe tu respuesta… (o / para respuestas rápidas)'}
        onChange={guardarBorrador}
      />
      <div className="cmp-foot">
        {disabled && <span className="cmp-warn"><Icon.warn /> {disabledHint}</span>}
        {!disabled && note && <span className="cmp-note-tag"><Icon.lock /> No se envía al cliente</span>}
        {!disabled && !note && waPocoMargen && (
          <span className="cmp-wa-tag" title="Pasadas 24 h desde su último mensaje, WhatsApp no deja escribirle">
            <Icon.clock /> Puedes escribirle hasta las {waCierra.toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' })}
          </span>
        )}
        {/* Respuestas efectivas parecidas: memoria de lo que funcionó en casos similares. */}
        {!disabled && !note && efectivas.length > 0 && (
          <div className="cmp-ef">
            <button type="button" className="cmp-similar" onClick={() => setVerEf((v) => !v)}
              title="Respuestas que funcionaron en casos parecidos">
              <Icon.bolt /> Parecidas ({efectivas.length})
            </button>
            {verEf && (
              <div className="cmp-ef-menu">
                <div className="cmp-ef-h">Respuestas que funcionaron en casos parecidos</div>
                {efectivas.map((e) => (
                  <button type="button" key={e.id} className="cmp-ef-item" onClick={() => insertarEfectiva(e)}
                    title={textoEf(e)}>
                    <span className="cmp-ef-tx">{tituloEf(e)}</span>
                    {e.uses > 0 && <span className="cmp-ef-uses" title="veces reutilizada">{e.uses}×</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <span className="spacer" />
        <span className="cmp-hint">Ctrl + Enter</span>
        {note || !canSchedule ? (
          <button className={`btn ${note ? 'note-btn' : ''} ${wa && !note ? 'wa-btn' : ''}`} disabled={bloqueado || empty || sending} onClick={() => send()}>
            {sending
              ? <>{note ? <Icon.note /> : <Icon.send />} {note ? 'Guardando…' : 'Enviando…'}</>
              : (note ? <><Icon.note /> Guardar nota</> : <><Icon.send /> {wa ? 'Enviar por WhatsApp' : 'Enviar respuesta'}</>)}
          </button>
        ) : (
          <span className="cmp-split" ref={schedRef}>
            <button className="btn cmp-split-go" disabled={disabled || empty || sending} onClick={() => send()}>
              <Icon.send /> {sending ? 'Enviando…' : 'Enviar respuesta'}
            </button>
            <button className="btn cmp-split-caret" disabled={disabled || empty || sending}
              onClick={() => setSchedOpen((v) => !v)} title="Programar el envío">▾</button>
            {schedOpen && (
              <div className="cmp-sched">
                <div className="cmp-sched-h"><b>¿Cuándo sale?</b><small>Se guarda y se envía sola.</small></div>
                <button type="button" className="cmp-sched-opt" onClick={() => send('business')}>
                  <span>🌅</span> Al abrir el horario</button>
                <button type="button" className="cmp-sched-opt" onClick={() => send('tomorrow')}>
                  <span>☀️</span> Mañana a primera hora</button>
                {schedCustom ? (
                  <div className="cmp-sched-custom">
                    <input type="datetime-local" value={schedWhen} onChange={(e) => setSchedWhen(e.target.value)} />
                    <button type="button" className="btn sm" disabled={!schedWhen}
                      onClick={() => schedWhen && send('custom', schedWhen)}>Programar</button>
                  </div>
                ) : (
                  <button type="button" className="cmp-sched-opt" onClick={() => setSchedCustom(true)}>
                    <span>🗓️</span> Fecha y hora…</button>
                )}
              </div>
            )}
          </span>
        )}
      </div>
    </div>
  )
}

/**
 * Lista de direcciones como etiquetas. Se añade con Enter, coma o al salir del campo;
 * lo que no sea un correo válido se marca en rojo en vez de perderse en silencio.
 */
function Direcciones({ etiqueta, valor, onChange, disabled, pista }) {
  const [txt, setTxt] = useState('')
  const [malo, setMalo] = useState(false)

  const meter = () => {
    const partes = txt.split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean)
    if (!partes.length) { setMalo(false); return }

    const buenas = partes.filter(esCorreo)
    const malas  = partes.filter((p) => !esCorreo(p))
    if (buenas.length) onChange([...new Set([...valor, ...buenas.map((b) => b.toLowerCase())])])
    setTxt(malas.join(' '))
    setMalo(malas.length > 0)
  }

  return (
    <div className="cmp-cc">
      <span className="cmp-dest-k" title={pista}>{etiqueta}</span>
      <div className={`cmp-cc-box ${malo ? 'malo' : ''}`}>
        {valor.map((d) => (
          <span key={d} className="cmp-cc-chip">
            {d}
            <button type="button" onClick={() => onChange(valor.filter((x) => x !== d))} title="Quitar">✕</button>
          </span>
        ))}
        <input
          value={txt} disabled={disabled}
          placeholder={valor.length ? 'Añadir otra…' : 'correo@dominio.com'}
          onChange={(e) => { setTxt(e.target.value); setMalo(false) }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',' || e.key === ';') { e.preventDefault(); meter() }
            if (e.key === 'Backspace' && !txt && valor.length) onChange(valor.slice(0, -1))
          }}
          onBlur={meter}
        />
      </div>
      {malo && <span className="cmp-cc-err">Eso no es una dirección válida</span>}
    </div>
  )
}
