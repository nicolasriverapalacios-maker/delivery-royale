import { useEffect, useId, useRef } from 'react'
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react'
import { ESTADOS } from '../lib/formato.js'

export function Boton({ variante = 'primario', tam, ancho, cargando, children, className = '', ...props }) {
  const clases = ['btn', `btn-${variante}`, tam && `btn-${tam}`, ancho && 'btn-ancho', className].filter(Boolean).join(' ')
  return (
    <button type="button" className={clases} disabled={cargando || props.disabled} aria-busy={cargando || undefined} {...props}>
      {cargando && <span className="giro" aria-hidden="true" />}
      {children}
    </button>
  )
}

// Campo con etiqueta, ayuda y error asociados para lectores de pantalla.
export function Campo({ etiqueta, ayuda, error, children, como: Comp = 'input', ...props }) {
  const id = useId()
  const idAyuda = ayuda ? `${id}-ayuda` : undefined
  const idError = error ? `${id}-error` : undefined
  return (
    <div className="campo">
      <label className="campo-etiqueta" htmlFor={id}>{etiqueta}</label>
      {Comp === 'select' ? (
        <select id={id} className="entrada" aria-invalid={error ? 'true' : undefined}
          aria-describedby={[idAyuda, idError].filter(Boolean).join(' ') || undefined} {...props}>{children}</select>
      ) : (
        <Comp id={id} className="entrada" aria-invalid={error ? 'true' : undefined}
          aria-describedby={[idAyuda, idError].filter(Boolean).join(' ') || undefined} {...props} />
      )}
      {ayuda && <span className="campo-ayuda" id={idAyuda}>{ayuda}</span>}
      {error && <span className="campo-error" id={idError}>{error}</span>}
    </div>
  )
}

const ICONOS = { info: Info, alerta: AlertTriangle, error: XCircle, exito: CheckCircle2 }
export function Aviso({ tipo = 'info', children, accion }) {
  const Icono = ICONOS[tipo]
  return (
    <div className={`aviso aviso-${tipo}`} role={tipo === 'error' ? 'alert' : 'status'}>
      <Icono size={18} aria-hidden="true" />
      <div className="pila-s" style={{ flex: 1 }}>{children}</div>
      {accion}
    </div>
  )
}

export function Estado({ valor, texto }) {
  return <span className={`estado estado-${valor}`}>{texto ?? ESTADOS[valor] ?? valor}</span>
}

export function Vacio({ icono: Icono, titulo, children, accion }) {
  return (
    <div className="vacio">
      {Icono && <Icono size={36} aria-hidden="true" />}
      <strong>{titulo}</strong>
      {children && <p>{children}</p>}
      {accion}
    </div>
  )
}

export function Esqueleto({ alto = 18, ancho = '100%', lineas = 1 }) {
  return (
    <div className="pila-s" aria-hidden="true">
      {Array.from({ length: lineas }, (_, i) => (
        <div key={i} className="esqueleto" style={{ height: alto, width: i === lineas - 1 && lineas > 1 ? '60%' : ancho }} />
      ))}
    </div>
  )
}

export function Cargando({ texto = 'Cargando…' }) {
  return <div className="pila" role="status" aria-label={texto}><Esqueleto alto={22} ancho="40%" /><Esqueleto lineas={3} /></div>
}

export function ErrorCarga({ error, reintentar }) {
  return (
    <Aviso tipo="error" accion={reintentar && <Boton variante="secundario" tam="chico" onClick={() => reintentar()}>Reintentar</Boton>}>
      {error?.message ?? 'No se pudo cargar la información.'}
    </Aviso>
  )
}

// Diálogo nativo (<dialog>): gestiona el foco y la tecla Escape.
export function Dialogo({ abierto, alCerrar, titulo, children, acciones }) {
  const ref = useRef(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (abierto && !d.open) d.showModal()
    if (!abierto && d.open) d.close()
  }, [abierto])
  return (
    <dialog ref={ref} className="dialogo" onClose={alCerrar} aria-labelledby="dialogo-titulo">
      {abierto && (
        <div className="dialogo-cuerpo">
          <h2 id="dialogo-titulo">{titulo}</h2>
          {children}
          {acciones && <div className="dialogo-acciones">{acciones}</div>}
        </div>
      )}
    </dialog>
  )
}

export function Filtros({ opciones, valor, alCambiar, etiqueta }) {
  return (
    <div className="filtros" role="group" aria-label={etiqueta}>
      {opciones.map(([v, t]) => (
        <button key={v || 'todos'} type="button" className="filtro" aria-pressed={valor === v} onClick={() => alCambiar(v)}>{t}</button>
      ))}
    </div>
  )
}

export function Encabezado({ titulo, children, acciones }) {
  return (
    <header className="encabezado">
      <div>
        <h1>{titulo}</h1>
        {children && <p>{children}</p>}
      </div>
      {acciones && <div className="fila">{acciones}</div>}
    </header>
  )
}
