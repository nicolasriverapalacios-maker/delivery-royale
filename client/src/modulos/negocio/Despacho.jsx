import { Link, useNavigate, useParams } from 'react-router'
import { PackageOpen, Plus } from 'lucide-react'
import { usarDatos } from '../../lib/usarDatos.js'
import { useSesion } from '../../lib/sesion.jsx'
import { hace, mxn } from '../../lib/formato.js'
import { Aviso, Encabezado, Estado, Vacio, Cargando, ErrorCarga } from '../../components/ui.jsx'
import VerificarTelefono from '../../components/VerificarTelefono.jsx'
import DetallePedido from './DetallePedido.jsx'
import { useAvisos } from '../../components/avisos.jsx'
import { usarEvento } from '../../lib/tiempoReal.jsx'

const AVISOS_NEGOCIO = {
  asignado: 'un repartidor aceptó la entrega',
  entregado: 'entregado al cliente',
  sin_repartidor: 'nadie aceptó; puedes relanzar la búsqueda',
  repartidor_cancelo: 'el repartidor canceló; buscando otro',
  no_entregado: 'el repartidor no pudo entregar',
  alerta_retraso: 'el repartidor no ha llegado; ya puedes reasignar',
  senal_perdida: 'no llega la ubicación del repartidor',
  incidencia: 'se reportó una incidencia'
}

// Consola de despacho: pedidos abiertos a la izquierda, el seleccionado a la derecha.
export default function Despacho() {
  const { id } = useParams()
  const navegar = useNavigate()
  const { usuario } = useSesion()
  const { datos, error, cargando, recargar } = usarDatos('/negocio/pedidos?estado=abiertos', { intervalo: 5000, eventos: ['pedido'] })
  const pedidos = datos?.pedidos ?? []
  const avisar = useAvisos()

  // Avisos importantes aunque el pedido no esté abierto en pantalla.
  usarEvento('pedido', ({ pedidoId, tipo }) => {
    const texto = AVISOS_NEGOCIO[tipo]
    if (!texto) return
    const folio = pedidos.find((p) => p.id === pedidoId)?.folio_externo ?? `#${pedidoId}`
    avisar(`${folio}: ${texto}`, ['alerta_retraso', 'senal_perdida', 'no_entregado', 'sin_repartidor', 'repartidor_cancelo', 'incidencia'].includes(tipo) ? 'error' : 'exito')
  })
  const seleccionado = id ? Number(id) : null
  const sinUbicacion = !usuario.negocio?.lat

  return (
    <>
      <Encabezado titulo="Pedidos activos" acciones={<Link to="/negocio/nuevo" className="btn btn-primario"><Plus size={18} /> Nueva entrega</Link>}>
        Los cambios aparecen al momento.
      </Encabezado>
      <div className="pila">
        <VerificarTelefono />
        {sinUbicacion && (
          <Aviso tipo="alerta" accion={<Link className="btn btn-secundario btn-chico" to="/negocio/perfil">Completar</Link>}>
            Registra la dirección de tu negocio para usarla como punto de recolección.
          </Aviso>
        )}
        {usuario.suscripcion && !usuario.suscripcion.vigente && (
          <Aviso tipo="error" accion={<Link className="btn btn-secundario btn-chico" to="/negocio/suscripcion">Ver</Link>}>
            Tu suscripción venció. No puedes publicar nuevas entregas.
          </Aviso>
        )}
        <div className="despacho">
          <section className="lista-pedidos" aria-label="Pedidos abiertos">
            {cargando && !datos ? <Cargando /> : error ? <ErrorCarga error={error} reintentar={recargar} /> : pedidos.length === 0 ? (
              <div className="panel">
                <Vacio icono={PackageOpen} titulo="Sin entregas activas" accion={<Link to="/negocio/nuevo" className="btn btn-primario">Publicar una entrega</Link>}>
                  Cuando un cliente te haga un pedido, publícalo aquí y lo verás avanzar.
                </Vacio>
              </div>
            ) : pedidos.map((p) => (
              <button key={p.id} type="button" className="item-pedido" aria-current={p.id === seleccionado}
                onClick={() => navegar(`/negocio/pedidos/${p.id}`)}>
                <div className="fila-entre">
                  <strong>{p.folio_externo}</strong>
                  <Estado valor={p.estado} />
                </div>
                <span className="chico">{p.destinatario_nombre} — {p.entrega_direccion}</span>
                <div className="fila-entre suave diminuto">
                  <span>{p.repartidor_nombre ? `Con ${p.repartidor_nombre}` : p.estado === 'buscando' ? `Ronda ${p.ronda}, ${Number(p.radio_km)} km` : ' '}</span>
                  <span>{mxn(p.tarifa)}, {hace(p.creado_en)}</span>
                </div>
              </button>
            ))}
          </section>
          <section aria-label="Detalle del pedido">
            {seleccionado ? <DetallePedido key={seleccionado} id={seleccionado} alCambiar={recargar} /> : pedidos.length > 0 && (
              <div className="panel"><Vacio titulo="Elige un pedido">Selecciona un pedido de la lista para ver su seguimiento.</Vacio></div>
            )}
          </section>
        </div>
      </div>
    </>
  )
}
