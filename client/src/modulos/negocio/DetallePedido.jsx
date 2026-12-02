import { useState } from 'react'
import { Copy, MessageCircle, Phone, RefreshCw } from 'lucide-react'
import { post } from '../../lib/api.js'
import { usarDatos } from '../../lib/usarDatos.js'
import { fecha, hace, mxn, VEHICULOS } from '../../lib/formato.js'
import { usarAccion, useAvisos } from '../../components/avisos.jsx'
import { Aviso, Boton, Campo, Dialogo, Estado, Cargando, ErrorCarga } from '../../components/ui.jsx'
import { PinEntrada } from '../../components/Pin.jsx'
import Zona from '../../components/Zona.jsx'
import Mapa from '../../components/Mapa.jsx'
import LineaTiempo from '../../components/LineaTiempo.jsx'
import { DialogoIncidencia, ListaIncidencias } from '../../components/Compartidos.jsx'

const TIPOS_INCIDENCIA = ['no_llego', 'paquete_danado', 'paquete_extraviado', 'no_recibido', 'cobro', 'conducta', 'otro']

function EnlaceCliente({ enlace, pedidoId, folio, alCambiar }) {
  const avisar = useAvisos()
  const [ejecutar, ocupado] = usarAccion()
  if (!enlace) return null
  const mensaje = `Hola, puedes seguir tu pedido ${folio} aquí: ${enlace.url}`
  return (
    <div className="panel pila-s">
      <h3>Enlace para tu cliente</h3>
      <p className="suave chico">Compártelo solo con quien recibe el pedido: con él ve el estado y el PIN de entrega.</p>
      <input className="entrada" readOnly value={enlace.url} aria-label="Enlace de seguimiento" onFocus={(e) => e.target.select()} />
      <div className="fila">
        <Boton variante="secundario" tam="chico" onClick={async () => {
          try { await navigator.clipboard.writeText(enlace.url); avisar('Enlace copiado', 'exito') } catch { avisar('No se pudo copiar; selecciónalo y cópialo a mano', 'error') }
        }}><Copy size={16} /> Copiar</Boton>
        <a className="btn btn-secundario btn-chico" href={`https://wa.me/?text=${encodeURIComponent(mensaje)}`} target="_blank" rel="noreferrer">
          <MessageCircle size={16} /> Enviar por WhatsApp
        </a>
        <Boton variante="fantasma" tam="chico" cargando={ocupado} onClick={() => ejecutar(async () => {
          await post(`/negocio/pedidos/${pedidoId}/enlace`); await alCambiar()
        }, { exito: 'Enlace nuevo creado; el anterior ya no funciona' })}><RefreshCw size={16} /> Generar otro</Boton>
      </div>
    </div>
  )
}

export default function DetallePedido({ id, alCambiar }) {
  const { datos, error, cargando, recargar } = usarDatos(`/negocio/pedidos/${id}`, {
    intervalo: 4000, eventos: ['pedido', 'ubicacion'], filtro: (a) => a.pedidoId === id
  })
  const [ejecutar, ocupado] = usarAccion()
  const [dialogo, setDialogo] = useState(null)
  const [motivo, setMotivo] = useState('')
  const [tarifa, setTarifa] = useState('')
  const [errorPin, setErrorPin] = useState(null)

  if (cargando && !datos) return <div className="panel"><Cargando /></div>
  if (error) return <ErrorCarga error={error} reintentar={recargar} />
  const { pedido: p, repartidor: r, eventos, liquidacion, incidencias, ofertas, enlace } = datos
  const refrescar = async () => { await recargar({ silencioso: true }); alCambiar?.() }
  const accion = (ruta, cuerpo, exito) => ejecutar(async () => { await post(`/negocio/pedidos/${id}/${ruta}`, cuerpo); await refrescar(); return true }, { exito })

  const puntos = [
    { id: 'r', tipo: 'recoleccion', texto: 'A', lat: p.recoleccion_lat, lng: p.recoleccion_lng },
    { id: 'e', tipo: 'entrega', texto: 'B', lat: p.entrega_lat, lng: p.entrega_lng },
    ...(r?.lat ? [{ id: 'rep', tipo: 'repartidor', lat: r.lat, lng: r.lng }] : [])
  ]
  const cancelable = ['buscando', 'sin_repartidor', 'asignado'].includes(p.estado)

  return (
    <div className="pila">
      <div className="panel pila">
        <div className="fila-entre">
          <div>
            <div className="fila"><h2>{p.folio_externo}</h2><Estado valor={p.estado} /></div>
            <p className="suave chico">Publicado {hace(p.creado_en)}. Tarifa para el repartidor: <strong className="cifra">{mxn(p.tarifa)}</strong></p>
          </div>
        </div>

        {['buscando', 'sin_repartidor', 'asignado'].includes(p.estado) && (
          <Zona key={p.estado} ronda={p.ronda} radioKm={Number(p.radio_km)} estado={p.estado}
            notificados={Number(ofertas?.enviadas ?? 0)} pendientes={Number(ofertas?.pendientes ?? 0)}
            ganada={p.estado === 'asignado'} nombreGanador={r?.nombre} />
        )}

        {p.estado === 'sin_repartidor' && (
          <form className="fila" style={{ alignItems: 'flex-end' }} onSubmit={(e) => {
            e.preventDefault()
            accion('relanzar', tarifa ? { tarifa: Number(tarifa) } : {}, 'Búsqueda relanzada')
          }}>
            <div style={{ flex: '1 1 180px' }}>
              <Campo etiqueta="Nueva tarifa (opcional)" type="number" min={Number(p.tarifa)} step="0.5" inputMode="decimal"
                placeholder={String(p.tarifa)} value={tarifa} onChange={(e) => setTarifa(e.target.value)} />
            </div>
            <Boton type="submit" cargando={ocupado}>Buscar de nuevo</Boton>
          </form>
        )}

        {p.estado === 'asignado' && (
          <div className="panel pila" style={{ background: 'var(--corona-suave)', boxShadow: 'none' }}>
            <PinEntrada etiqueta="PIN de recolección" ayuda="Pídeselo al repartidor cuando llegue y entrégale el paquete solo si coincide."
              textoBoton="Confirmar recolección" ocupado={ocupado} error={errorPin}
              alConfirmar={(pin) => ejecutar(async () => {
                setErrorPin(null)
                await post(`/negocio/pedidos/${id}/recoleccion`, { pin }); await refrescar(); return true
              }, { exito: 'Recolección confirmada. El paquete va en camino.', alError: (e) => setErrorPin(e.message) })} />
          </div>
        )}

        {p.estado === 'no_entregado' && (
          <Aviso tipo="alerta" accion={<div className="fila">
            <Boton tam="chico" cargando={ocupado} onClick={() => accion('reintentar', undefined, 'El repartidor intentará entregar de nuevo')}>Reintentar entrega</Boton>
            <Boton tam="chico" variante="secundario" cargando={ocupado} onClick={() => accion('devolucion', undefined, 'Devolución registrada')}>Ya me lo devolvieron</Boton>
          </div>}>
            El repartidor no pudo entregar. Contacta a tu cliente y decide si se reintenta o si el paquete regresa.
          </Aviso>
        )}
      </div>

      {r && (
        <div className="panel pila-s">
          <h3>Repartidor</h3>
          <div className="fila-entre">
            <div>
              <strong>{r.nombre} {r.apellidos}</strong>
              <div className="suave chico">
                {VEHICULOS[r.vehiculo_tipo] ?? 'Vehículo'} {r.vehiculo_color} {r.vehiculo_modelo}{r.vehiculo_placa ? `, placa ${r.vehiculo_placa}` : ''}
              </div>
              {r.ubicacion_en && <div className="suave diminuto">Ubicación actualizada {hace(r.ubicacion_en)}</div>}
            </div>
            {r.telefono && <a className="btn btn-secundario btn-chico" href={`tel:${r.telefono}`}><Phone size={16} /> Llamar</a>}
          </div>
          {p.estado === 'asignado' && <p className="suave diminuto">Verifica que el nombre y la placa coincidan antes de entregar el paquete.</p>}
        </div>
      )}

      <Mapa puntos={puntos} etiqueta="Recolección (A), entrega (B) y repartidor" />

      <div className="panel pila-s">
        <h3>Entrega</h3>
        <dl className="datos">
          <dt>Recoger en</dt><dd>{p.recoleccion_direccion}</dd>
          <dt>Entregar a</dt><dd>{p.destinatario_nombre}{p.destinatario_telefono ? `, ${p.destinatario_telefono}` : ''}</dd>
          <dt>Dirección</dt><dd>{p.entrega_direccion}</dd>
          {p.entrega_referencias && <><dt>Referencias</dt><dd>{p.entrega_referencias}</dd></>}
          {p.descripcion_paquete && <><dt>Paquete</dt><dd>{p.descripcion_paquete}</dd></>}
          {p.instrucciones && <><dt>Instrucciones</dt><dd>{p.instrucciones}</dd></>}
        </dl>
      </div>

      <EnlaceCliente enlace={enlace} pedidoId={id} folio={p.folio_externo} alCambiar={refrescar} />

      {liquidacion && (
        <div className="panel fila-entre">
          <div>
            <h3>Pago al repartidor</h3>
            <p className="suave chico">{mxn(liquidacion.monto_mxn)}{liquidacion.metodo ? `, ${liquidacion.metodo}` : ''}</p>
          </div>
          <Estado valor={liquidacion.estado} />
        </div>
      )}

      <div className="panel pila">
        <h3>Historial</h3>
        <LineaTiempo eventos={eventos} />
      </div>

      <div className="panel pila">
        <div className="fila-entre"><h3>Incidencias</h3>
          <Boton variante="secundario" tam="chico" onClick={() => setDialogo('incidencia')}>Reportar un problema</Boton>
        </div>
        <ListaIncidencias incidencias={incidencias} />
      </div>

      {(cancelable || p.estado === 'asignado') && (
        <div className="fila">
          {p.estado === 'asignado' && (
            <Boton variante="secundario" cargando={ocupado} onClick={() => accion('reasignar', undefined, 'Buscando otro repartidor')}>
              El repartidor no llegó
            </Boton>
          )}
          {cancelable && <Boton variante="peligro" onClick={() => setDialogo('cancelar')}>Cancelar entrega</Boton>}
        </div>
      )}
      {p.asignado_en && p.estado === 'asignado' && <p className="suave diminuto">Asignado el {fecha(p.asignado_en)}.</p>}

      <Dialogo abierto={dialogo === 'cancelar'} alCerrar={() => setDialogo(null)} titulo="Cancelar esta entrega"
        acciones={<>
          <Boton variante="secundario" onClick={() => setDialogo(null)}>Volver</Boton>
          <Boton variante="peligro" cargando={ocupado} disabled={!motivo.trim()} onClick={async () => {
            const ok = await accion('cancelar', { motivo }, 'Entrega cancelada')
            if (ok) { setDialogo(null); setMotivo('') }
          }}>Cancelar entrega</Boton>
        </>}>
        <p className="suave">{r ? `Se avisará a ${r.nombre} y el pedido dejará de estar asignado.` : 'Los repartidores dejarán de ver esta oferta.'}</p>
        <Campo etiqueta="Motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={255} placeholder="Ej. el cliente canceló su compra" />
      </Dialogo>
      <DialogoIncidencia abierto={dialogo === 'incidencia'} alCerrar={() => setDialogo(null)}
        ruta={`/negocio/pedidos/${id}/incidencias`} tipos={TIPOS_INCIDENCIA} alReportar={refrescar} />
    </div>
  )
}
