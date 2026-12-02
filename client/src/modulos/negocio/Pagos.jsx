import { useState } from 'react'
import { Wallet } from 'lucide-react'
import { post } from '../../lib/api.js'
import { usarDatos } from '../../lib/usarDatos.js'
import { fecha, mxn } from '../../lib/formato.js'
import { usarAccion } from '../../components/avisos.jsx'
import { Aviso, Boton, Campo, Dialogo, Encabezado, Estado, Vacio, Cargando, ErrorCarga } from '../../components/ui.jsx'

export default function Pagos() {
  const { datos, error, cargando, recargar } = usarDatos('/negocio/liquidaciones')
  const [ejecutar, ocupado] = usarAccion()
  const [disputa, setDisputa] = useState(null)
  const [nota, setNota] = useState('')

  const pendiente = (datos ?? []).filter((l) => ['pendiente', 'reportado_pagado'].includes(l.estado)).reduce((s, l) => s + Number(l.monto_mxn), 0)

  return (
    <>
      <Encabezado titulo="Pagos a repartidores">
        Tú le pagas directo al repartidor la tarifa acordada. Aquí registras que ya quedó saldado.
      </Encabezado>
      {cargando ? <Cargando /> : error ? <ErrorCarga error={error} reintentar={recargar} /> : datos.length === 0 ? (
        <div className="panel"><Vacio icono={Wallet} titulo="Sin pagos todavía">Cuando se complete una entrega aparecerá aquí lo que debes al repartidor.</Vacio></div>
      ) : (
        <div className="pila">
          {pendiente > 0 && <Aviso tipo="alerta">Tienes <strong>{mxn(pendiente)}</strong> por pagar o confirmar.</Aviso>}
          <div className="tabla-envoltura">
            <table className="tabla">
              <thead><tr><th>Pedido</th><th>Repartidor</th><th>Monto</th><th>Fecha</th><th>Estado</th><th><span className="solo-lector">Acciones</span></th></tr></thead>
              <tbody>
                {datos.map((l) => (
                  <tr key={l.id}>
                    <td><strong>{l.folio_externo}</strong></td>
                    <td>{l.repartidor_nombre}</td>
                    <td className="cifra">{mxn(l.monto_mxn)}</td>
                    <td>{fecha(l.creado_en)}{l.metodo && <div className="suave diminuto">Reportado en {l.metodo}</div>}</td>
                    <td><Estado valor={l.estado} /></td>
                    <td>
                      <div className="fila">
                        {['pendiente', 'reportado_pagado', 'disputado'].includes(l.estado) && (
                          <Boton tam="chico" variante="exito" cargando={ocupado}
                            onClick={() => ejecutar(async () => { await post(`/negocio/liquidaciones/${l.id}/confirmar`, {}); await recargar({ silencioso: true }) }, { exito: 'Pago confirmado' })}>
                            Confirmar pago
                          </Boton>
                        )}
                        {l.estado === 'reportado_pagado' && <Boton tam="chico" variante="peligro" onClick={() => setDisputa(l)}>No lo pagué</Boton>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <Dialogo abierto={Boolean(disputa)} alCerrar={() => setDisputa(null)} titulo="Marcar en disputa"
        acciones={<>
          <Boton variante="secundario" onClick={() => setDisputa(null)}>Volver</Boton>
          <Boton variante="peligro" cargando={ocupado} disabled={!nota.trim()} onClick={async () => {
            await ejecutar(async () => { await post(`/negocio/liquidaciones/${disputa.id}/disputar`, { nota }); await recargar({ silencioso: true }) }, { exito: 'Marcado en disputa' })
            setDisputa(null); setNota('')
          }}>Marcar en disputa</Boton>
        </>}>
        <p className="suave">El repartidor reportó que ya le pagaste {disputa && mxn(disputa.monto_mxn)}. Explica qué pasó; soporte podrá revisarlo.</p>
        <Campo etiqueta="Nota" value={nota} onChange={(e) => setNota(e.target.value)} maxLength={255} />
      </Dialogo>
    </>
  )
}
