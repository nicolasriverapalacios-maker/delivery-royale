import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { CheckCircle2, Circle, Radar, Store } from 'lucide-react'
import { post, nuevaClave } from '../../lib/api.js'
import { useSesion } from '../../lib/sesion.jsx'
import { usarDatos } from '../../lib/usarDatos.js'
import { km, mxn } from '../../lib/formato.js'
import { usarAccion, useAvisos } from '../../components/avisos.jsx'
import { Boton, Vacio, Cargando, ErrorCarga } from '../../components/ui.jsx'
import { useServicio } from './rutas.jsx'
import Servicio from './Servicio.jsx'
import { alertarOferta } from './alerta.js'
import { usarEvento } from '../../lib/tiempoReal.jsx'

function Paso({ hecho, children, a }) {
  return (
    <li className="fila" style={{ gap: '0.6rem' }}>
      {hecho ? <CheckCircle2 color="var(--menta)" aria-hidden="true" /> : <Circle color="var(--niebla)" aria-hidden="true" />}
      <span style={{ flex: 1 }}>{children}<span className="solo-lector">{hecho ? ' (listo)' : ' (pendiente)'}</span></span>
      {!hecho && a && <Link to={a} className="btn btn-secundario btn-chico">Completar</Link>}
    </li>
  )
}

// Lo que falta para poder recibir pedidos.
function Requisitos({ usuario }) {
  const r = usuario.repartidor
  return (
    <div className="panel pila">
      <h2>Antes de tu primera entrega</h2>
      <ul className="pila" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        <Paso hecho={usuario.telefono_verificado} a="/repartidor/cuenta">Verificar tu teléfono</Paso>
        <Paso hecho={Boolean(r.vehiculo_tipo)} a="/repartidor/cuenta">Registrar tu vehículo</Paso>
        <Paso hecho={['en_revision', 'aprobado'].includes(r.estado_verificacion)} a="/repartidor/cuenta">Subir tus documentos</Paso>
        <Paso hecho={r.estado_verificacion === 'aprobado'}>
          {r.estado_verificacion === 'rechazado' ? 'Tu verificación fue rechazada: revisa tus documentos' : 'Revisión de tu cuenta por Delivery Royale'}
        </Paso>
      </ul>
      {r.estado_verificacion === 'en_revision' && <p className="suave chico">Tus documentos están en revisión. Te avisaremos cuando puedas activarte.</p>}
    </div>
  )
}

function Oferta({ o, alResolver }) {
  const avisar = useAvisos()
  const [ejecutar, ocupado] = usarAccion()
  const clave = useRef(nuevaClave())
  const [ahora, setAhora] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setAhora(Date.now()), 1000); return () => clearInterval(t) }, [])
  const total = new Date(o.ronda_vence_en).getTime() - new Date(o.enviada_en).getTime()
  const resta = Math.max(0, new Date(o.ronda_vence_en).getTime() - ahora)

  return (
    <article className="oferta" aria-label={`Oferta de ${o.negocio_nombre} por ${mxn(o.tarifa)}`}>
      <div className="fila-entre">
        <div>
          <div className="fila" style={{ gap: '0.4rem' }}><Store size={16} aria-hidden="true" /><strong>{o.negocio_nombre}</strong></div>
          <div className="suave chico">{o.recoleccion_direccion}</div>
        </div>
        <div className="oferta-tarifa">{mxn(o.tarifa)}</div>
      </div>
      <dl className="datos">
        <dt>Hasta el negocio</dt><dd>{km(o.distancia_m)}</dd>
        <dt>Trayecto de entrega</dt><dd>{km(o.trayecto_m)} aprox.</dd>
        {o.descripcion_paquete && <><dt>Paquete</dt><dd>{o.descripcion_paquete}</dd></>}
      </dl>
      {total > 0 && (
        <div>
          <div className="cuenta-atras" aria-hidden="true"><span style={{ width: `${(resta / total) * 100}%` }} /></div>
          <span className="suave diminuto">{resta > 0 ? `Esta ronda termina en ${Math.ceil(resta / 1000)} s; puedes aceptar mientras siga disponible.` : 'La ronda terminó; puede que ya no esté disponible.'}</span>
        </div>
      )}
      <div className="fila" style={{ flexWrap: 'nowrap' }}>
        <Boton variante="secundario" tam="grande" disabled={ocupado}
          onClick={() => ejecutar(async () => { await post(`/repartidor/ofertas/${o.pedido_id}/rechazar`); alResolver() })}>No me interesa</Boton>
        <Boton tam="grande" ancho cargando={ocupado} onClick={() => ejecutar(async () => {
          await post(`/repartidor/ofertas/${o.pedido_id}/aceptar`, undefined, { idempotencia: clave.current })
          avisar('¡Es tuyo! Ve a recoger el paquete.', 'exito')
          alResolver(true)
        }, { alError: (e) => { avisar(e.message, 'error'); alResolver() } })}>Aceptar pedido</Boton>
      </div>
    </article>
  )
}

export default function Inicio() {
  const { usuario } = useSesion()
  const { servicio, ubicacion } = useServicio()
  const r = usuario.repartidor
  const listo = r.estado_verificacion === 'aprobado' && usuario.telefono_verificado
  const recibiendo = Boolean(listo && r.disponible && !servicio.datos)
  const ofertas = usarDatos('/repartidor/ofertas', { intervalo: 4000, activo: recibiendo, eventos: ['oferta', 'oferta_retirada'] })
  const avisar = useAvisos()
  usarEvento('oferta', () => {
    if (!recibiendo) return
    alertarOferta()
    avisar('Nuevo pedido cerca de ti', 'info')
  })

  if (servicio.cargando && !servicio.datos) return <Cargando />
  if (servicio.datos) return <Servicio s={servicio.datos} recargar={() => servicio.recargar({ silencioso: true })} />
  if (!listo) return <Requisitos usuario={usuario} />
  if (!usuario.suscripcion?.vigente) {
    return <div className="panel"><Vacio titulo="Tu suscripción venció" accion={<Link className="btn btn-primario" to="/repartidor/cuenta">Ver suscripción</Link>}>Renueva para volver a recibir pedidos.</Vacio></div>
  }
  if (!r.disponible) {
    return <div className="panel"><Vacio icono={Radar} titulo="Estás desconectado">Activa “Disponible” arriba para recibir pedidos de negocios cerca de ti.</Vacio></div>
  }

  const lista = ofertas.datos ?? []
  return (
    <>
      <div className="fila-entre">
        <h1 style={{ fontSize: 'var(--t-xl)' }}>Pedidos cerca de ti</h1>
        <span className="suave diminuto">{ubicacion.ultimoEnvio ? 'Ubicación compartida' : 'Obteniendo ubicación…'}</span>
      </div>
      {ofertas.error ? <ErrorCarga error={ofertas.error} reintentar={ofertas.recargar} /> : ofertas.cargando && !ofertas.datos ? <Cargando /> : lista.length === 0 ? (
        <div className="panel"><Vacio icono={Radar} titulo="Esperando pedidos">Cuando un negocio cercano publique una entrega aparecerá aquí. Mantén esta pantalla abierta.</Vacio></div>
      ) : lista.map((o) => (
        <Oferta key={o.pedido_id} o={o} alResolver={(gano) => (gano ? servicio.recargar() : ofertas.recargar({ silencioso: true }))} />
      ))}
    </>
  )
}
