import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ArrowLeft } from 'lucide-react'
import { post } from '../../lib/api.js'
import { usarDatos } from '../../lib/usarDatos.js'
import { fecha, mxn, km, EVENTOS } from '../../lib/formato.js'
import { usarAccion } from '../../components/avisos.jsx'
import { Boton, Campo, Dialogo, Encabezado, Estado, Filtros, Cargando, ErrorCarga, Vacio } from '../../components/ui.jsx'
import Mapa from '../../components/Mapa.jsx'
import { ListaIncidencias } from '../../components/Compartidos.jsx'

const ESTADOS = [['', 'Todos'], ['buscando', 'Buscando'], ['asignado', 'Asignados'], ['en_camino', 'En camino'], ['sin_repartidor', 'Sin repartidor'],
  ['no_entregado', 'No entregados'], ['entregado', 'Entregados'], ['cancelado', 'Cancelados']]

export function Pedidos() {
  const [estado, setEstado] = useState('')
  const [pagina, setPagina] = useState(1)
  const navegar = useNavigate()
  const q = new URLSearchParams({ pagina: String(pagina) })
  if (estado) q.set('estado', estado)
  const { datos, error, cargando, recargar } = usarDatos(`/admin/pedidos?${q}`, { intervalo: 10000, eventos: ['pedido'] })
  return (
    <>
      <Encabezado titulo="Pedidos">Todos los pedidos de la plataforma.</Encabezado>
      <div className="pila">
        <Filtros etiqueta="Filtrar por estado" opciones={ESTADOS} valor={estado} alCambiar={(v) => { setEstado(v); setPagina(1) }} />
        {cargando && !datos ? <Cargando /> : error ? <ErrorCarga error={error} reintentar={recargar} /> : datos.length === 0 ? <div className="panel"><Vacio titulo="Sin pedidos" /></div> : (
          <>
            <div className="tabla-envoltura">
              <table className="tabla tabla-clic">
                <thead><tr><th>#</th><th>Folio</th><th>Negocio</th><th>Repartidor</th><th>Tarifa</th><th>Creado</th><th>Estado</th><th>Incidencias</th></tr></thead>
                <tbody>
                  {datos.map((p) => (
                    <tr key={p.id} onClick={() => navegar(`/admin/pedidos/${p.id}`)}>
                      <td><Link to={`/admin/pedidos/${p.id}`} onClick={(e) => e.stopPropagation()}>{p.id}</Link></td>
                      <td>{p.folio_externo}</td><td>{p.negocio_nombre}</td><td>{p.repartidor_nombre ?? '—'}</td>
                      <td className="cifra">{mxn(p.tarifa)}</td><td>{fecha(p.creado_en)}</td><td><Estado valor={p.estado} /></td>
                      <td>{p.incidencias_abiertas > 0 ? <Estado valor="abierta" texto={`${p.incidencias_abiertas} abierta(s)`} /> : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="fila">
              <Boton variante="secundario" tam="chico" disabled={pagina === 1} onClick={() => setPagina(pagina - 1)}>Anterior</Boton>
              <span className="suave chico">Página {pagina}</span>
              <Boton variante="secundario" tam="chico" disabled={datos.length < 50} onClick={() => setPagina(pagina + 1)}>Siguiente</Boton>
            </div>
          </>
        )}
      </div>
    </>
  )
}

export function DetallePedidoAdmin() {
  const { id } = useParams()
  const { datos, error, cargando, recargar } = usarDatos(`/admin/pedidos/${id}`, {
    intervalo: 8000, eventos: ['pedido', 'ubicacion', 'incidencia'], filtro: (a) => a.pedidoId === Number(id)
  })
  const [ejecutar, ocupado] = usarAccion()
  const [cancelar, setCancelar] = useState(false)
  const [motivo, setMotivo] = useState('')
  if (cargando && !datos) return <Cargando />
  if (error) return <ErrorCarga error={error} reintentar={recargar} />
  const { pedido: p, eventos, ofertas, pins, ubicaciones, liquidacion, incidencias } = datos
  const recorrido = ubicaciones.slice(0, 1).map((u) => ({ id: 'rep', tipo: 'repartidor', lat: u.lat, lng: u.lng }))

  return (
    <>
      <Link to="/admin/pedidos" className="btn btn-fantasma" style={{ marginBottom: '0.5rem' }}><ArrowLeft size={16} /> Pedidos</Link>
      <Encabezado titulo={`Pedido ${p.id}: ${p.folio_externo}`}
        acciones={['buscando', 'sin_repartidor', 'asignado'].includes(p.estado) && <Boton variante="peligro" onClick={() => setCancelar(true)}>Cancelar pedido</Boton>}>
        {p.negocio_nombre}{p.repartidor_nombre ? `, con ${p.repartidor_nombre}` : ''}
      </Encabezado>
      <div className="despacho" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)' }}>
        <div className="pila">
          <div className="panel">
            <dl className="datos">
              <dt>Estado</dt><dd><Estado valor={p.estado} /></dd>
              <dt>Tarifa</dt><dd>{mxn(p.tarifa)}</dd>
              <dt>Ronda</dt><dd>{p.ronda} ({Number(p.radio_km)} km)</dd>
              <dt>Recolección</dt><dd>{p.recoleccion_direccion}</dd>
              <dt>Entrega</dt><dd>{p.entrega_direccion}</dd>
              <dt>Destinatario</dt><dd>{p.destinatario_nombre}</dd>
              <dt>Creado</dt><dd>{fecha(p.creado_en)}</dd>
              {p.motivo_cierre && <><dt>Motivo de cierre</dt><dd>{p.motivo_cierre} ({p.cancelado_por})</dd></>}
              {liquidacion && <><dt>Liquidación</dt><dd>{mxn(liquidacion.monto_mxn)} <Estado valor={liquidacion.estado} /></dd></>}
            </dl>
          </div>
          <div className="panel pila-s">
            <h3>PIN</h3>
            <p className="suave diminuto">Los valores nunca se muestran aquí; solo su estado.</p>
            {pins.map((x) => (
              <div key={x.tipo} className="fila-entre chico">
                <span><strong>{x.tipo}</strong>: {x.usado_en ? 'usado' : x.bloqueado_en ? 'bloqueado' : new Date(x.expira_en) < new Date() ? 'vencido' : 'vigente'}, {x.intentos} intento(s) fallido(s)</span>
                {!x.usado_en && (x.bloqueado_en || new Date(x.expira_en) < new Date()) && (
                  <Boton tam="chico" variante="secundario" cargando={ocupado}
                    onClick={() => ejecutar(async () => { await post(`/admin/pedidos/${id}/pins/${x.tipo}/regenerar`); await recargar({ silencioso: true }) }, { exito: 'PIN renovado' })}>
                    Renovar
                  </Boton>
                )}
              </div>
            ))}
          </div>
          <div className="panel pila-s">
            <h3>Ofertas enviadas</h3>
            {ofertas.length === 0 ? <p className="suave">Ningún repartidor recibió este pedido.</p> : ofertas.map((o) => (
              <div key={o.repartidor_id} className="fila-entre chico">
                <span>{o.nombre}, ronda {o.ronda}, a {km(o.distancia_m)}</span><span className="suave">{o.respuesta}</span>
              </div>
            ))}
          </div>
          <div className="panel pila"><h3>Incidencias</h3><ListaIncidencias incidencias={incidencias} /></div>
        </div>
        <div className="pila">
          <Mapa etiqueta="Ubicaciones del pedido" puntos={[
            { id: 'r', tipo: 'recoleccion', texto: 'A', lat: p.recoleccion_lat, lng: p.recoleccion_lng },
            { id: 'e', tipo: 'entrega', texto: 'B', lat: p.entrega_lat, lng: p.entrega_lng }, ...recorrido]} />
          <p className="suave diminuto">{ubicaciones.length} punto(s) de recorrido registrados.</p>
          <div className="panel pila-s">
            <h3>Historial completo</h3>
            {eventos.map((e) => (
              <div key={e.id} className="chico" style={{ borderBottom: '1px solid var(--linea)', padding: '0.4rem 0' }}>
                <div className="fila-entre"><strong>{EVENTOS[e.tipo] ?? e.tipo}</strong><span className="suave diminuto">{fecha(e.creado_en)}</span></div>
                <span className="suave diminuto">por {e.actor_tipo}{e.actor_usuario_id ? ` #${e.actor_usuario_id}` : ''}{e.estado_anterior ? `, ${e.estado_anterior} → ${e.estado_nuevo}` : ''}
                  {e.datos?.motivo ? `, motivo: ${e.datos.motivo}` : ''}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <Dialogo abierto={cancelar} alCerrar={() => setCancelar(false)} titulo="Cancelar pedido"
        acciones={<>
          <Boton variante="secundario" onClick={() => setCancelar(false)}>Volver</Boton>
          <Boton variante="peligro" cargando={ocupado} disabled={!motivo.trim()} onClick={async () => {
            await ejecutar(async () => { await post(`/admin/pedidos/${id}/cancelar`, { motivo }); await recargar() }, { exito: 'Pedido cancelado' })
            setCancelar(false)
          }}>Cancelar pedido</Boton>
        </>}>
        <Campo etiqueta="Motivo (queda en la auditoría)" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={255} />
      </Dialogo>
    </>
  )
}
