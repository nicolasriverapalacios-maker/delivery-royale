import { Link } from 'react-router'
import { usarDatos } from '../../lib/usarDatos.js'
import { ESTADOS } from '../../lib/formato.js'
import { Encabezado, Estado, Cargando, ErrorCarga } from '../../components/ui.jsx'

function Indicador({ etiqueta, valor, a, alerta }) {
  const contenido = (
    <>
      <span className="suave chico">{etiqueta}</span>
      <span className="cifra" style={{ fontSize: 'var(--t-2xl)', color: alerta && valor > 0 ? 'var(--chile)' : undefined }}>{valor ?? 0}</span>
    </>
  )
  return a
    ? <Link to={a} className="panel pila-s" style={{ textDecoration: 'none', color: 'inherit' }}>{contenido}</Link>
    : <div className="panel pila-s">{contenido}</div>
}

const segATexto = (s) => (s == null ? '—' : s < 90 ? `${s} s` : `${Math.round(s / 60)} min`)

export default function Resumen() {
  const { datos, error, cargando, recargar } = usarDatos('/admin/resumen', { intervalo: 15000, eventos: ['pedido', 'incidencia'] })
  if (cargando) return <Cargando />
  if (error) return <ErrorCarga error={error} reintentar={recargar} />
  const { totales: t, ultimas_24h: h, ultimos_7_dias: s } = datos
  const tasaSin = s.pedidos ? Math.round((Number(s.sin_repartidor) / s.pedidos) * 100) : 0

  return (
    <>
      <Encabezado titulo="Resumen operativo">Se actualiza con cada cambio en la plataforma.</Encabezado>
      <div className="pila">
        <div className="row g-3 row-cols-2 row-cols-md-3 row-cols-xl-6">
          <Indicador etiqueta="Pedidos activos" valor={t.pedidos_activos} a="/admin/pedidos" />
          <Indicador etiqueta="Repartidores disponibles" valor={t.repartidores_disponibles} />
          <Indicador etiqueta="Incidencias abiertas" valor={t.incidencias_abiertas} a="/admin/incidencias" alerta />
          <Indicador etiqueta="Verificaciones por revisar" valor={t.verificaciones_pendientes} a="/admin/verificaciones" alerta />
          <Indicador etiqueta="Negocios" valor={t.negocios} a="/admin/usuarios?rol=negocio" />
          <Indicador etiqueta="Repartidores" valor={t.repartidores} a="/admin/usuarios?rol=repartidor" />
        </div>
        <div className="panel pila">
          <h2>Últimos 7 días</h2>
          <dl className="datos">
            <dt>Pedidos publicados</dt><dd>{s.pedidos}</dd>
            <dt>Entregados</dt><dd>{s.entregados ?? 0}</dd>
            <dt>Cancelados</dt><dd>{s.cancelados ?? 0}</dd>
            <dt>Se quedaron sin repartidor</dt><dd>{s.sin_repartidor ?? 0} ({tasaSin} %)</dd>
            <dt>Tiempo medio hasta asignar</dt><dd>{segATexto(s.seg_promedio_asignacion)}</dd>
            <dt>Tiempo medio de entrega</dt><dd>{s.min_promedio_entrega == null ? '—' : `${s.min_promedio_entrega} min`}</dd>
          </dl>
        </div>
        <div className="panel pila-s">
          <h2>Últimas 24 horas por estado</h2>
          {Object.keys(h).length === 0 ? <p className="suave">Sin pedidos en las últimas 24 horas.</p> : (
            <div className="fila">{Object.entries(h).map(([e, n]) => <Estado key={e} valor={e} texto={`${ESTADOS[e]}: ${n}`} />)}</div>
          )}
        </div>
      </div>
    </>
  )
}
