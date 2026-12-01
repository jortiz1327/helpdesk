import { useState } from 'react'
import { api } from '../api.js'
import { Icon } from '../icons.jsx'
import { MOTIVOS } from './AiSuggestion.jsx'

const HECHO = { up: 'Bien', down: 'Mal', na: 'No aplicaba' }

/* Una respuesta de la IA por validar: un clic y queda; «Mal» pide el motivo (otro clic) o que lo expliques. */
function Una({ x, n, total, hecho, onHecho, onError }) {
  const [mal, setMal] = useState(false)
  const [explicar, setExplicar] = useState(false)
  const [texto, setTexto] = useState('')
  const [guardando, setGuardando] = useState(false)

  const valorar = async (rating, correction, reason) => {
    setGuardando(true)
    const r = await api.aiRate(x.id, rating, correction, reason)
    setGuardando(false)
    if (r?.ok) onHecho(x.id, rating)
    else onError(r?.error || 'No se pudo guardar la valoración')
  }

  return (
    <li className={`ai-val ${hecho ? 'ok' : ''}`}>
      <p className="ai-val-n">Respuesta {n} de {total}{hecho && <span className="ai-val-hecho"><Icon.check aria-hidden="true" /> {HECHO[hecho]}</span>}</p>
      {!hecho && (
        <>
          {x.question && <p className="ai-val-q"><b>El cliente escribió:</b> {x.question}</p>}
          <p className="ai-val-r"><b>La IA propuso:</b> {x.body}</p>
          {explicar ? (
            <div className="ai-fix">
              <label htmlFor={`aival-${x.id}`}>¿Qué falló y cómo debía responder?</label>
              <textarea id={`aival-${x.id}`} rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} autoFocus />
              <div className="ai-act">
                <button className="btn sm primary" disabled={guardando || texto.trim().length < 5} onClick={() => valorar('down', texto)}>Guardar</button>
                <button className="btn sm ghost" onClick={() => setExplicar(false)}>Volver</button>
              </div>
            </div>
          ) : mal ? (
            <div className="ai-motivos">
              <div className="ai-chips">
                {Object.entries(MOTIVOS).map(([k, t]) => <button key={k} className="ai-chip" disabled={guardando} onClick={() => valorar('down', '', k)}>{t}</button>)}
              </div>
              <div className="ai-act">
                <button className="btn sm" onClick={() => setExplicar(true)}><Icon.pencil aria-hidden="true" /> Prefiero explicarlo</button>
                <button className="btn sm ghost" onClick={() => setMal(false)}>Volver</button>
              </div>
            </div>
          ) : (
            <div className="ai-act">
              <button className="btn sm ai-val-si" disabled={guardando} onClick={() => valorar('up')}><Icon.check aria-hidden="true" /> Bien</button>
              <button className="btn sm ai-val-no" disabled={guardando} onClick={() => setMal(true)}><Icon.x aria-hidden="true" /> Mal</button>
              <button className="btn sm ghost" disabled={guardando} onClick={() => valorar('na')} title="No la usaste o no puedes juzgarla">No aplicaba</button>
            </div>
          )}
        </>
      )}
    </li>
  )
}

/* Ventana única con todas las respuestas de la IA sin validar de un ticket. Con `accion` (p. ej. «Resolver») es el paso
   previo a ese cambio de estado: el botón final se activa cuando no queda ninguna. */
export default function AiValidar({ items, accion, onListo, onClose, onError }) {
  const [lista] = useState(items)              // foto al abrir: las ya valoradas siguen a la vista, marcadas
  const [hechas, setHechas] = useState({})
  const quedan = lista.length - Object.keys(hechas).length

  return (
    <div className="modal-bg ai-val-bg" onMouseDown={(e) => e.target.classList.contains('modal-bg') && onClose()}>
      <div className="modal ai-val-modal" role="dialog" aria-modal="true" aria-label="Validar respuestas de la IA">
        <div className="modal-h">
          <h3>¿Acertó la IA?</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Cerrar">✕</button>
        </div>
        <div className="modal-body">
          <p className="cfg-hint">
            {accion ? `Antes de ${accion.verbo} el ticket, di qué tal cada respuesta. Un clic por respuesta.` : 'Di qué tal cada respuesta. Un clic por respuesta.'}
          </p>
          <ol className="ai-val-lista">
            {lista.map((x, i) => (
              <Una key={x.id} x={x} n={i + 1} total={lista.length} hecho={hechas[x.id]}
                onHecho={(id, r) => setHechas((h) => ({ ...h, [id]: r }))} onError={onError} />
            ))}
          </ol>
        </div>
        <div className="modal-foot">
          <span className="ai-val-quedan" aria-live="polite">{quedan > 0 ? `Quedan ${quedan}` : 'Todo validado'}</span>
          <button className="btn ghost" onClick={onClose}>{quedan > 0 ? 'Lo hago luego' : 'Cerrar'}</button>
          {accion && <button className="btn primary" disabled={quedan > 0} onClick={onListo}>{accion.boton}</button>}
        </div>
      </div>
    </div>
  )
}
