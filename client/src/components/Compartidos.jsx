import { useState } from 'react'
import { post } from '../lib/api.js'
import { usarAccion } from './avisos.jsx'
import { Aviso, Boton, Campo, Dialogo, Estado, Cargando, ErrorCarga } from './ui.jsx'
import { usarDatos } from '../lib/usarDatos.js'
import { fecha, mxn, INCIDENCIAS } from '../lib/formato.js'

// ── Suscripción (negocio y repartidor) ──
export function PanelSuscripcion({ ruta }) {
  const { datos: s, error, cargando, recargar } = usarDatos(ruta)
  if (cargando) return <Cargando />
  if (error) return <ErrorCarga error={error} reintentar={recargar} />
  return (
    <div className="pila">
      <div className="panel pila">
        <div className="fila-entre">
          <div>
            <h2>{s.plan}</h2>
            <p className="suave">{mxn(s.precio_mxn)} al mes, sin comisión por pedido</p>
          </div>
          <Estado valor={s.estado} />
        </div>
        <dl className="datos">
          <dt>Vigente hasta</dt><dd>{fecha(s.periodo_fin)}</dd>
          <dt>Días restantes</dt><dd>{Math.max(0, s.dias_restantes)}</dd>
        </dl>
        {s.en_gracia && <Aviso tipo="alerta">Tu periodo terminó y estás en días de gracia. Renueva para no perder el acceso.</Aviso>}
        {!s.vigente && <Aviso tipo="error">Tu suscripción no está vigente: no puedes publicar ni aceptar pedidos hasta renovarla.</Aviso>}
        <Aviso tipo="info">
          El pago en línea todavía no está disponible. Para renovar, contacta a soporte: registrarán tu pago y verás aquí la nueva fecha.
        </Aviso>
      </div>
      <div className="panel">
        <h3 style={{ marginBottom: '0.75rem' }}>Pagos registrados</h3>
        {s.pagos.length === 0 ? <p className="suave">Aún no hay pagos. Estás usando el periodo de prueba.</p> : (
          <div className="tabla-envoltura" style={{ boxShadow: 'none' }}>
            <table className="tabla">
              <thead><tr><th>Fecha</th><th>Monto</th><th>Medio</th><th>Cubre hasta</th><th>Estado</th></tr></thead>
              <tbody>
                {s.pagos.map((p) => (
                  <tr key={p.id}>
                    <td>{fecha(p.creado_en)}</td><td>{mxn(p.monto_mxn)}</td>
                    <td>{p.proveedor === 'manual' ? 'Registrado por soporte' : 'Mercado Pago'}</td>
                    <td>{fecha(p.periodo_cubierto_fin)}</td><td><Estado valor={p.estado === 'aprobado' ? 'confirmado' : p.estado} texto={p.estado} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Cambio de contraseña ──
export function CambiarPassword() {
  const [f, setF] = useState({ actual: '', nueva: '' })
  const [ejecutar, ocupado] = usarAccion()
  return (
    <form className="panel formulario" onSubmit={async (e) => {
      e.preventDefault()
      const ok = await ejecutar(() => post('/auth/password', f), { exito: 'Contraseña actualizada. Se cerraron tus otras sesiones.' })
      if (ok !== undefined) setF({ actual: '', nueva: '' })
    }}>
      <h3>Contraseña</h3>
      <div className="row g-3 row-cols-1 row-cols-md-2">
        <Campo etiqueta="Contraseña actual" type="password" autoComplete="current-password" value={f.actual} onChange={(e) => setF({ ...f, actual: e.target.value })} required />
        <Campo etiqueta="Nueva contraseña" type="password" autoComplete="new-password" ayuda="Mínimo 10 caracteres." value={f.nueva} onChange={(e) => setF({ ...f, nueva: e.target.value })} required />
      </div>
      <div><Boton type="submit" variante="secundario" cargando={ocupado}>Cambiar contraseña</Boton></div>
    </form>
  )
}

// ── Reportar incidencia (diálogo) ──
export function DialogoIncidencia({ abierto, alCerrar, ruta, tipos, alReportar }) {
  const [tipo, setTipo] = useState(tipos[0])
  const [descripcion, setDescripcion] = useState('')
  const [ejecutar, ocupado] = usarAccion()
  return (
    <Dialogo abierto={abierto} alCerrar={alCerrar} titulo="Reportar un problema"
      acciones={<>
        <Boton variante="secundario" onClick={alCerrar}>Cancelar</Boton>
        <Boton variante="peligro" cargando={ocupado} disabled={descripcion.trim().length < 5}
          onClick={async () => {
            const r = await ejecutar(() => post(ruta, { tipo, descripcion }), { exito: 'Reporte enviado. Soporte le dará seguimiento.' })
            if (r) { setDescripcion(''); alCerrar(); alReportar?.() }
          }}>Enviar reporte</Boton>
      </>}>
      <Campo etiqueta="¿Qué pasó?" como="select" value={tipo} onChange={(e) => setTipo(e.target.value)}>
        {tipos.map((t) => <option key={t} value={t}>{INCIDENCIAS[t]}</option>)}
      </Campo>
      <Campo etiqueta="Describe la situación" como="textarea" value={descripcion} maxLength={1000}
        onChange={(e) => setDescripcion(e.target.value)} ayuda="Incluye horas, nombres o cualquier detalle que ayude a resolverlo." />
    </Dialogo>
  )
}

export function ListaIncidencias({ incidencias }) {
  if (!incidencias.length) return <p className="suave">No hay incidencias reportadas.</p>
  return (
    <div className="pila-s">
      {incidencias.map((i) => (
        <div key={i.id} className="fila-entre" style={{ padding: '0.6rem 0', borderBottom: '1px solid var(--linea)' }}>
          <div className="pila-s" style={{ gap: 2 }}>
            <strong>{INCIDENCIAS[i.tipo] ?? i.tipo}</strong>
            <span className="suave chico">{i.descripcion}</span>
            {i.resolucion && <span className="chico"><strong>Resolución:</strong> {i.resolucion}</span>}
            <span className="suave diminuto">Pedido {i.folio_externo}, {fecha(i.creado_en)}</span>
          </div>
          <Estado valor={i.estado} />
        </div>
      ))}
    </div>
  )
}
