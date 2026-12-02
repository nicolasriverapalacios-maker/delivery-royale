import { History } from 'lucide-react'
import { usarDatos } from '../../lib/usarDatos.js'
import { fecha, mxn } from '../../lib/formato.js'
import { Estado, Vacio, Cargando, ErrorCarga } from '../../components/ui.jsx'

export default function Historial() {
  const { datos, error, cargando, recargar } = usarDatos('/repartidor/historial')
  return (
    <>
      <h1 style={{ fontSize: 'var(--t-xl)' }}>Servicios anteriores</h1>
      {cargando ? <Cargando /> : error ? <ErrorCarga error={error} reintentar={recargar} /> : datos.length === 0 ? (
        <div className="panel"><Vacio icono={History} titulo="Aún no tienes servicios">Tus entregas aparecerán aquí.</Vacio></div>
      ) : (
        <div className="pila-s">
          {datos.map((p) => (
            <div key={p.id} className="panel fila-entre" style={{ padding: '0.9rem 1rem' }}>
              <div>
                <strong>{p.negocio_nombre}</strong>
                <div className="suave diminuto">{p.folio_externo}, {fecha(p.entregado_en ?? p.cerrado_en ?? p.asignado_en)}</div>
              </div>
              <div className="pila-s" style={{ justifyItems: 'end', gap: 4 }}>
                <span className="cifra">{mxn(p.tarifa)}</span>
                <Estado valor={p.estado} />
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  )
}
