import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { Clock, LinkIcon, PackageCheck } from 'lucide-react'
import { usarDatos } from '../../lib/usarDatos.js'
import { useTiempoReal, EnVivo } from '../../lib/tiempoReal.jsx'
import { hace, hora, VEHICULOS } from '../../lib/formato.js'
import Marca from '../../components/Marca.jsx'
import Zona from '../../components/Zona.jsx'
import Mapa from '../../components/Mapa.jsx'
import LineaTiempo from '../../components/LineaTiempo.jsx'
import { PinDigitos } from '../../components/Pin.jsx'
import { Aviso, Boton, Estado, Vacio, Cargando } from '../../components/ui.jsx'
import { DialogoIncidencia } from '../../components/Compartidos.jsx'

// Lo que el cliente necesita saber en cada estado, en sus palabras.
const TITULAR = {
  buscando: ['Buscando quién lleve tu pedido', 'El negocio ya preparó tu envío y estamos asignando un repartidor cercano.'],
  sin_repartidor: ['Seguimos buscando repartidor', 'Aún no hay repartidores disponibles cerca. El negocio puede volver a intentarlo.'],
  asignado: ['Tu repartidor va por tu pedido', 'Ya tiene asignado tu envío y va camino al negocio.'],
  en_camino: ['Tu pedido va en camino', 'El repartidor ya lo recogió y se dirige a tu dirección.'],
  entregado: ['Pedido entregado', 'Se confirmó la entrega con tu PIN. ¡Buen provecho!'],
  no_entregado: ['No se pudo entregar', 'El repartidor no logró entregarte. El negocio se pondrá en contacto contigo.'],
  devuelto: ['El pedido regresó al negocio', 'Contacta al negocio para acordar un nuevo envío.'],
  cancelado: ['Envío cancelado', 'El negocio canceló este envío. Si tienes dudas, contacta al negocio.']
}

export default function Seguimiento() {
  const { token } = useParams()
  const [cerrado, setCerrado] = useState(false)
  const { datos: d, error, cargando } = usarDatos(`/seguimiento/${token}`, {
    intervalo: cerrado ? 0 : 8000, eventos: ['pedido', 'ubicacion', 'enlace_revocado']
  })
  // Se suscribe a los avisos de SU pedido con el token del enlace (y otra vez tras cada reconexión).
  const { socket, conectado } = useTiempoReal()
  useEffect(() => { if (socket && conectado) socket.emit('seguir', token) }, [socket, conectado, token])
  const [reporte, setReporte] = useState(false)
  useEffect(() => { if (d && ['entregado', 'devuelto', 'cancelado'].includes(d.estado)) setCerrado(true) }, [d])
  useEffect(() => { document.title = d ? `${TITULAR[d.estado]?.[0]}, Delivery Royale` : 'Seguimiento, Delivery Royale' }, [d])

  let cuerpo
  if (cargando && !d) cuerpo = <Cargando texto="Cargando tu pedido" />
  else if (error && !d) {
    cuerpo = (
      <div className="panel">
        <Vacio icono={LinkIcon} titulo={error.estado === 410 ? 'Este enlace ya caducó' : 'Este enlace no es válido'}>
          {error.estado === 410
            ? 'Los enlaces de seguimiento dejan de funcionar unas horas después de cerrar el pedido.'
            : error.estado === 0 ? 'Revisa tu conexión a internet y vuelve a abrir el enlace.' : 'Revisa que esté completo o pide al negocio que te envíe uno nuevo.'}
        </Vacio>
      </div>
    )
  } else {
    const [titulo, texto] = TITULAR[d.estado] ?? [d.estado, '']
    const v = d.repartidor?.vehiculo
    cuerpo = (
      <>
        <div className="pila-s">
          <span className="suave chico">Envío de {d.negocio}, pedido {d.folio}</span>
          <h1 style={{ fontSize: 'var(--t-2xl)' }}>{titulo}</h1>
          <p className="suave">{texto}</p>
          <div className="fila"><Estado valor={d.estado} />{d.eta_min && <span className="fila chico" style={{ gap: 4 }}><Clock size={16} aria-hidden="true" /> Llega en unos {d.eta_min} min</span>}</div>
          {error && <Aviso tipo="alerta">No pudimos actualizar. Mostramos la última información disponible.</Aviso>}
        </div>

        {['buscando', 'sin_repartidor'].includes(d.estado) && (
          <div className="panel"><Zona ronda={1} radioKm={2} estado={d.estado} notificados={0} /></div>
        )}

        {d.pin_entrega && (
          <div className="panel pila" style={{ background: 'var(--asfalto)', color: '#fff' }}>
            <h2 style={{ fontSize: 'var(--t-l)' }}>Tu PIN de entrega</h2>
            <PinDigitos pin={d.pin_entrega} etiqueta="Tu PIN de entrega" sobreOscuro />
            <p className="chico" style={{ color: '#c9cfdc' }}>Dáselo al repartidor solo cuando tengas tu pedido en la mano. Nadie de Delivery Royale te lo pedirá por teléfono.</p>
          </div>
        )}
        {d.pin_estado === 'bloqueado' && <Aviso tipo="error">El PIN se bloqueó por intentos incorrectos. Contacta al negocio.</Aviso>}

        {d.repartidor && (
          <div className="panel pila-s">
            <h2 style={{ fontSize: 'var(--t-l)' }}>Tu repartidor</h2>
            <strong>{d.repartidor.nombre}</strong>
            {v && <span className="suave chico">{VEHICULOS[v.tipo]} {v.color ?? ''} {v.modelo ?? ''}{v.placa_final ? `, placa terminación ${v.placa_final}` : ''}</span>}
          </div>
        )}

        {d.estado === 'en_camino' && (
          <div className="pila-s">
            <Mapa etiqueta="Ubicación del repartidor y tu dirección" puntos={[
              { id: 'e', tipo: 'entrega', texto: 'B', lat: d.entrega.lat, lng: d.entrega.lng },
              ...(d.ubicacion ? [{ id: 'rep', tipo: 'repartidor', lat: d.ubicacion.lat, lng: d.ubicacion.lng }] : [])
            ]} />
            <span className="suave diminuto">
              {d.ubicacion ? `Ubicación del repartidor actualizada ${hace(new Date(Date.now() - d.ubicacion.antiguedad_seg * 1000))}.` : 'La ubicación del repartidor no está disponible en este momento.'}
            </span>
          </div>
        )}

        <div className="panel pila-s">
          <h2 style={{ fontSize: 'var(--t-l)' }}>Entrega en</h2>
          <span>{d.entrega.direccion}</span>
          {d.entrega.referencias && <span className="suave chico">{d.entrega.referencias}</span>}
        </div>

        <div className="panel pila">
          <h2 style={{ fontSize: 'var(--t-l)' }}>Avance</h2>
          <LineaTiempo eventos={d.linea_tiempo} />
          {d.fechas.entregado && <p className="fila suave chico" style={{ gap: 6 }}><PackageCheck size={16} aria-hidden="true" /> Entregado a las {hora(d.fechas.entregado)}</p>}
        </div>

        <Boton variante="secundario" onClick={() => setReporte(true)}>Tengo un problema con mi pedido</Boton>
        <DialogoIncidencia abierto={reporte} alCerrar={() => setReporte(false)} ruta={`/seguimiento/${token}/incidencias`}
          tipos={['no_recibido', 'paquete_danado', 'conducta', 'otro']} />
      </>
    )
  }

  return (
    <div className="publica">
      <header className="publica-cabeza"><Marca />{d && !cerrado && <EnVivo />}</header>
      <main className="columna" id="contenido">{cuerpo}</main>
      <footer className="publica-pie">Este enlace es personal. Solo muestra la información necesaria para tu entrega.</footer>
    </div>
  )
}
