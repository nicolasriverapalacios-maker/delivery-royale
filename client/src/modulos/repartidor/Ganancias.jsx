import { useState } from 'react'
import { Wallet } from 'lucide-react'
import { post } from '../../lib/api.js'
import { usarDatos } from '../../lib/usarDatos.js'
import { fecha, mxn } from '../../lib/formato.js'
import { usarAccion } from '../../components/avisos.jsx'
import { Boton, Campo, Dialogo, Estado, Vacio, Cargando, ErrorCarga } from '../../components/ui.jsx'

function Cifra({ etiqueta, valor, color }) {
  return (
    <div className="panel pila-s" style={{ padding: '0.9rem' }}>
      <span className="suave diminuto">{etiqueta}</span>
      <span className="cifra" style={{ fontSize: 'var(--t-xl)', color }}>{mxn(valor)}</span>
    </div>
  )
}

export default function Ganancias() {
  const resumen = usarDatos('/repartidor/ganancias')
  const lista = usarDatos('/repartidor/liquidaciones')
  const [ejecutar, ocupado] = usarAccion()
  const [reportar, setReportar] = useState(null)
  const [metodo, setMetodo] = useState('efectivo')
  const g = resumen.datos

  return (
    <>
      <h1 style={{ fontSize: 'var(--t-xl)' }}>Ganancias</h1>
      <p className="suave chico">El negocio te paga directo cada tarifa. Delivery Royale no cobra comisión.</p>
      {resumen.cargando ? <Cargando /> : resumen.error ? <ErrorCarga error={resumen.error} reintentar={resumen.recargar} /> : (
        <div className="row g-2 row-cols-2">
          <Cifra etiqueta="Últimos 7 días" valor={g.ultimos_7_dias} />
          <Cifra etiqueta="Por cobrar" valor={g.por_cobrar} color="var(--ambar)" />
          <Cifra etiqueta="Cobrado" valor={g.cobrado} color="var(--menta)" />
          <Cifra etiqueta="En disputa" valor={g.en_disputa} color={Number(g.en_disputa) ? 'var(--chile)' : undefined} />
        </div>
      )}
      <h2 style={{ fontSize: 'var(--t-l)' }}>Pagos por entrega</h2>
      {lista.cargando ? <Cargando /> : lista.error ? <ErrorCarga error={lista.error} reintentar={lista.recargar} /> : lista.datos.length === 0 ? (
        <div className="panel"><Vacio icono={Wallet} titulo="Sin pagos todavía">Al completar una entrega aparecerá lo que te debe el negocio.</Vacio></div>
      ) : (
        <div className="pila-s">
          {lista.datos.map((l) => (
            <div key={l.id} className="panel pila-s" style={{ padding: '0.9rem 1rem' }}>
              <div className="fila-entre">
                <div>
                  <strong>{l.negocio_nombre}</strong>
                  <div className="suave diminuto">{l.folio_externo}, {fecha(l.creado_en)}</div>
                </div>
                <span className="cifra">{mxn(l.monto_mxn)}</span>
              </div>
              <div className="fila-entre">
                <Estado valor={l.estado} />
                {l.estado === 'pendiente' && <Boton tam="chico" variante="secundario" onClick={() => setReportar(l)}>Ya me pagaron</Boton>}
              </div>
            </div>
          ))}
        </div>
      )}
      <Dialogo abierto={Boolean(reportar)} alCerrar={() => setReportar(null)} titulo="Reportar pago recibido"
        acciones={<>
          <Boton variante="secundario" onClick={() => setReportar(null)}>Volver</Boton>
          <Boton cargando={ocupado} onClick={async () => {
            await ejecutar(async () => {
              await post(`/repartidor/liquidaciones/${reportar.id}/reportar-pago`, { metodo })
              await Promise.all([lista.recargar({ silencioso: true }), resumen.recargar({ silencioso: true })])
            }, { exito: 'Pago reportado. El negocio lo confirmará.' })
            setReportar(null)
          }}>Reportar pago</Boton>
        </>}>
        <p className="suave">{reportar && `${reportar.negocio_nombre} te pagó ${mxn(reportar.monto_mxn)}.`}</p>
        <Campo etiqueta="¿Cómo te pagaron?" como="select" value={metodo} onChange={(e) => setMetodo(e.target.value)}>
          <option value="efectivo">Efectivo</option>
          <option value="transferencia">Transferencia</option>
          <option value="otro">Otro</option>
        </Campo>
      </Dialogo>
    </>
  )
}
