import { useState } from 'react'
import { Navigation, Phone } from 'lucide-react'
import { post } from '../../lib/api.js'
import { mxn, enlaceNavegacion } from '../../lib/formato.js'
import { usarAccion } from '../../components/avisos.jsx'
import { Aviso, Boton, Campo, Dialogo } from '../../components/ui.jsx'
import { PinDigitos, PinEntrada } from '../../components/Pin.jsx'
import Mapa from '../../components/Mapa.jsx'
import { DialogoIncidencia } from '../../components/Compartidos.jsx'

const PASOS = ['asignado', 'en_camino', 'entregado']

// El servicio activo, paso a paso: recoger → entregar.
export default function Servicio({ s, recargar }) {
  const [ejecutar, ocupado] = usarAccion()
  const [dialogo, setDialogo] = useState(null)
  const [motivo, setMotivo] = useState('')
  const [motivoNo, setMotivoNo] = useState('cliente_no_responde')
  const [detalle, setDetalle] = useState('')
  const [errorPin, setErrorPin] = useState(null)
  const recoger = s.estado === 'asignado'
  const destino = recoger
    ? { lat: s.recoleccion_lat, lng: s.recoleccion_lng, direccion: s.recoleccion_direccion, referencias: s.recoleccion_referencias }
    : { lat: s.entrega_lat, lng: s.entrega_lng, direccion: s.entrega_direccion, referencias: s.entrega_referencias }

  return (
    <div className="pila">
      <ol className="pasos" aria-label={recoger ? 'Paso 1 de 2: recoger' : 'Paso 2 de 2: entregar'}>
        {PASOS.map((p, i) => <li key={p} data-hecho={i < PASOS.indexOf(s.estado)} data-actual={p === s.estado} />)}
      </ol>
      <div className="fila-entre">
        <div>
          <span className="suave chico">Pedido {s.folio_externo}</span>
          <h1 style={{ fontSize: 'var(--t-xl)' }}>{recoger ? `Recoge en ${s.negocio_nombre}` : s.estado === 'no_entregado' ? 'Regresa el paquete al negocio' : `Entrega a ${s.destinatario_nombre}`}</h1>
        </div>
        <span className="cifra" style={{ fontSize: 'var(--t-xl)' }}>{mxn(s.tarifa)}</span>
      </div>

      {s.estado === 'no_entregado' ? (
        <Aviso tipo="alerta">
          Reportaste que no se pudo entregar. Espera la indicación del negocio: puede pedirte reintentar o que regreses el paquete a {s.recoleccion_direccion}.
        </Aviso>
      ) : (
        <>
          <div className="panel pila-s">
            <strong>{destino.direccion}</strong>
            {destino.referencias && <span className="suave chico">{destino.referencias}</span>}
            {!recoger && s.instrucciones && <span className="chico"><strong>Instrucciones:</strong> {s.instrucciones}</span>}
            {s.descripcion_paquete && <span className="suave chico">Paquete: {s.descripcion_paquete}</span>}
            <div className="fila" style={{ marginTop: '0.4rem' }}>
              <a className="btn btn-primario" href={enlaceNavegacion(destino.lat, destino.lng)} target="_blank" rel="noreferrer"><Navigation size={18} /> Cómo llegar</a>
              {recoger && s.negocio_telefono && <a className="btn btn-secundario" href={`tel:${s.negocio_telefono}`}><Phone size={18} /> Negocio</a>}
              {!recoger && s.destinatario_telefono && <a className="btn btn-secundario" href={`tel:${s.destinatario_telefono}`}><Phone size={18} /> Cliente</a>}
            </div>
          </div>
          <Mapa etiqueta="Destino actual" puntos={[{ id: 'd', tipo: recoger ? 'recoleccion' : 'entrega', texto: recoger ? 'A' : 'B', lat: destino.lat, lng: destino.lng }]} />
        </>
      )}

      {recoger && (
        <div className="panel pila" style={{ background: 'var(--corona-suave)', boxShadow: 'none' }}>
          <h2 style={{ fontSize: 'var(--t-l)' }}>Tu PIN de recolección</h2>
          <p className="chico">Díctaselo al negocio cuando llegues. Así confirman que eres tú quien recibe el paquete.</p>
          {s.pin_recoleccion
            ? <PinDigitos pin={s.pin_recoleccion} etiqueta="PIN de recolección" />
            : <Aviso tipo="error">Tu PIN está {s.pin_recoleccion_estado ?? 'no disponible'}. Contacta a soporte para renovarlo.</Aviso>}
          <p className="suave diminuto">La pantalla avanzará sola cuando el negocio confirme el PIN.</p>
        </div>
      )}

      {s.estado === 'en_camino' && (
        <div className="panel">
          <PinEntrada etiqueta="PIN de entrega" ayuda="Pídeselo a quien recibe. Solo esa persona lo tiene." textoBoton="Confirmar entrega"
            ocupado={ocupado} error={errorPin}
            alConfirmar={(pin) => ejecutar(async () => {
              setErrorPin(null)
              await post(`/repartidor/servicio/${s.id}/entrega`, { pin }); await recargar(); return true
            }, { exito: 'Entrega confirmada. ¡Buen trabajo!', alError: (e) => setErrorPin(e.message) })} />
        </div>
      )}

      <div className="fila">
        {recoger && <Boton variante="peligro" onClick={() => setDialogo('cancelar')}>No puedo hacer este pedido</Boton>}
        {s.estado === 'en_camino' && <Boton variante="secundario" onClick={() => setDialogo('no_entregado')}>No pude entregar</Boton>}
        <Boton variante="fantasma" onClick={() => setDialogo('incidencia')}>Reportar un problema</Boton>
      </div>

      <Dialogo abierto={dialogo === 'cancelar'} alCerrar={() => setDialogo(null)} titulo="Liberar este pedido"
        acciones={<>
          <Boton variante="secundario" onClick={() => setDialogo(null)}>Volver</Boton>
          <Boton variante="peligro" cargando={ocupado} disabled={!motivo.trim()} onClick={async () => {
            await ejecutar(async () => { await post(`/repartidor/servicio/${s.id}/cancelar`, { motivo }); await recargar() }, { exito: 'Pedido liberado' })
            setDialogo(null)
          }}>Liberar pedido</Boton>
        </>}>
        <p className="suave">El pedido se ofrecerá a otros repartidores y no volverá a llegarte. Las cancelaciones quedan registradas.</p>
        <Campo etiqueta="Motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={255} placeholder="Ej. se ponchó la llanta" />
      </Dialogo>

      <Dialogo abierto={dialogo === 'no_entregado'} alCerrar={() => setDialogo(null)} titulo="No se pudo entregar"
        acciones={<>
          <Boton variante="secundario" onClick={() => setDialogo(null)}>Volver</Boton>
          <Boton variante="peligro" cargando={ocupado} onClick={async () => {
            await ejecutar(async () => { await post(`/repartidor/servicio/${s.id}/no-entregado`, { motivo: motivoNo, detalle: detalle || undefined }); await recargar() }, { exito: 'Reporte enviado al negocio' })
            setDialogo(null)
          }}>Reportar</Boton>
        </>}>
        <Campo etiqueta="¿Qué pasó?" como="select" value={motivoNo} onChange={(e) => setMotivoNo(e.target.value)}>
          <option value="cliente_no_responde">El cliente no responde</option>
          <option value="direccion_incorrecta">La dirección es incorrecta</option>
          <option value="rechazado">El cliente rechazó el pedido</option>
          <option value="otro">Otro motivo</option>
        </Campo>
        <Campo etiqueta="Detalles" como="textarea" value={detalle} onChange={(e) => setDetalle(e.target.value)} maxLength={1000}
          ayuda="Cuánto esperaste, si llamaste, qué viste en el lugar." />
      </Dialogo>

      <DialogoIncidencia abierto={dialogo === 'incidencia'} alCerrar={() => setDialogo(null)} ruta={`/repartidor/pedidos/${s.id}/incidencias`}
        tipos={['direccion_incorrecta', 'cliente_no_responde', 'paquete_danado', 'cobro', 'conducta', 'otro']} />
    </div>
  )
}
