import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { post, nuevaClave } from '../../lib/api.js'
import { useSesion } from '../../lib/sesion.jsx'
import { useAvisos } from '../../components/avisos.jsx'
import { Aviso, Boton, Campo, Encabezado } from '../../components/ui.jsx'
import SelectorLugar from '../../components/SelectorLugar.jsx'

const vacio = { direccion: '', referencias: '', lat: undefined, lng: undefined }

export default function NuevoPedido() {
  const { usuario } = useSesion()
  const n = usuario.negocio
  const navegar = useNavigate()
  const avisar = useAvisos()
  const negocioListo = Boolean(n?.lat && n?.direccion)

  const [f, setF] = useState({ folio_externo: '', nombre: '', telefono: '', descripcion_paquete: '', instrucciones: '', tarifa: '' })
  const [desdeNegocio, setDesdeNegocio] = useState(negocioListo)
  const [recoleccion, setRecoleccion] = useState(vacio)
  const [entrega, setEntrega] = useState(vacio)
  const [errores, setErrores] = useState({})
  const [error, setError] = useState(null)
  const [ocupado, setOcupado] = useState(false)
  // Una clave por formulario: si la red falla y se reintenta, no se crea un pedido duplicado.
  const clave = useRef(nuevaClave())

  const cambiar = (c) => (e) => setF({ ...f, [c]: e.target.value })
  const bloqueado = !usuario.telefono_verificado || (usuario.suscripcion && !usuario.suscripcion.vigente)

  async function enviar(e) {
    e.preventDefault()
    const errs = {}
    if (!Number.isFinite(entrega.lat)) errs['entrega.punto'] = 'Marca en el mapa el punto de entrega.'
    if (!desdeNegocio && !Number.isFinite(recoleccion.lat)) errs['recoleccion.punto'] = 'Marca en el mapa el punto de recolección.'
    if (Object.keys(errs).length) { setErrores(errs); setError('Revisa los campos marcados.'); return }

    const cuerpo = {
      folio_externo: f.folio_externo,
      entrega,
      destinatario: { nombre: f.nombre, ...(f.telefono ? { telefono: f.telefono } : {}) },
      descripcion_paquete: f.descripcion_paquete || undefined,
      instrucciones: f.instrucciones || undefined,
      tarifa: Number(f.tarifa)
    }
    if (!desdeNegocio) cuerpo.recoleccion = recoleccion
    setOcupado(true)
    setError(null)
    setErrores({})
    try {
      const r = await post('/negocio/pedidos', cuerpo, { idempotencia: clave.current })
      avisar(r.notificados === 1 ? 'Entrega publicada. 1 repartidor recibió el aviso.'
        : r.notificados > 1 ? `Entrega publicada. ${r.notificados} repartidores recibieron el aviso.` : 'Entrega publicada. Buscando repartidores cercanos.', 'exito')
      navegar(`/negocio/pedidos/${r.id}`)
    } catch (err) {
      if (err.detalles) setErrores(Object.fromEntries(err.detalles.map((d) => [d.campo, d.mensaje])))
      setError(err.message)
      if (err.codigo !== 'EN_PROCESO') clave.current = nuevaClave()
    } finally {
      setOcupado(false)
    }
  }

  const sub = (prefijo) => ({
    direccion: errores[`${prefijo}.direccion`], punto: errores[`${prefijo}.punto`] ?? errores[`${prefijo}.lat`]
  })

  return (
    <>
      <Encabezado titulo="Nueva entrega">El cliente ya te pagó; aquí solo organizas quién lo lleva.</Encabezado>
      {bloqueado && (
        <Aviso tipo="error">
          {!usuario.telefono_verificado ? 'Verifica tu teléfono antes de publicar entregas.' : 'Tu suscripción no está vigente.'}{' '}
          <Link to={!usuario.telefono_verificado ? '/negocio' : '/negocio/suscripcion'}>Resolver</Link>
        </Aviso>
      )}
      <form className="pila" onSubmit={enviar} noValidate style={{ maxWidth: 860, marginTop: '1rem' }}>
        {error && <Aviso tipo="error">{error}</Aviso>}

        <section className="panel formulario">
          <h3>Pedido</h3>
          <div className="row g-3 row-cols-1 row-cols-md-2">
            <Campo etiqueta="Identificador del pedido" ayuda="El que usas tú: número de WhatsApp, de ticket…" placeholder="WA-1042"
              value={f.folio_externo} onChange={cambiar('folio_externo')} error={errores.folio_externo} maxLength={40} required />
            <Campo etiqueta="Tarifa para el repartidor (MXN)" type="number" inputMode="decimal" min="1" step="0.5" placeholder="40"
              ayuda="Se la pagas directo al repartidor al terminar." value={f.tarifa} onChange={cambiar('tarifa')} error={errores.tarifa} required />
          </div>
          <Campo etiqueta="Qué se entrega" placeholder="2 órdenes de tacos y una bebida" value={f.descripcion_paquete}
            onChange={cambiar('descripcion_paquete')} maxLength={160} ayuda="Opcional. Ayuda al repartidor a saber qué recoge." />
        </section>

        <section className="panel formulario">
          <h3>Recolección</h3>
          {negocioListo && (
            <label className="fila" style={{ cursor: 'pointer' }}>
              <input type="checkbox" checked={desdeNegocio} onChange={(e) => setDesdeNegocio(e.target.checked)} style={{ width: 20, height: 20 }} />
              <span>Recoger en mi negocio: <strong>{n.direccion}</strong></span>
            </label>
          )}
          {!desdeNegocio && <SelectorLugar valor={recoleccion} alCambiar={setRecoleccion} errores={sub('recoleccion')} tipoMarcador="recoleccion" />}
        </section>

        <section className="panel formulario">
          <h3>Entrega</h3>
          <div className="row g-3 row-cols-1 row-cols-md-2">
            <Campo etiqueta="Nombre de quien recibe" value={f.nombre} onChange={cambiar('nombre')} error={errores['destinatario.nombre']} maxLength={80} required autoComplete="off" />
            <Campo etiqueta="Teléfono de quien recibe" type="tel" inputMode="tel" value={f.telefono} onChange={cambiar('telefono')}
              error={errores['destinatario.telefono']} ayuda="Opcional. Solo lo ve el repartidor asignado." autoComplete="off" />
          </div>
          <SelectorLugar valor={entrega} alCambiar={setEntrega} errores={sub('entrega')} tipoMarcador="entrega" />
          <Campo etiqueta="Instrucciones para el repartidor" como="textarea" value={f.instrucciones} onChange={cambiar('instrucciones')}
            maxLength={500} placeholder="Tocar el timbre dos veces; dejar con el guardia…" />
        </section>

        <div className="fila">
          <Boton type="submit" tam="grande" cargando={ocupado} disabled={bloqueado}>Publicar entrega</Boton>
          <Link to="/negocio" className="btn btn-fantasma">Cancelar</Link>
        </div>
      </form>
    </>
  )
}
