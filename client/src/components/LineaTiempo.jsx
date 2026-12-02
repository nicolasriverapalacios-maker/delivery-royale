import { EVENTOS, hora, fecha } from '../lib/formato.js'

const CLASE = {
  asignado: 't-corona', entregado: 't-ok', en_camino: 't-ok', devuelto: 't-ok',
  cancelado: 't-alerta', no_entregado: 't-alerta', sin_repartidor: 't-alerta', pin_bloqueado: 't-alerta',
  pin_incorrecto: 't-alerta', repartidor_cancelo: 't-alerta', reasignado: 't-alerta', incidencia: 't-alerta',
  alerta_retraso: 't-alerta', senal_perdida: 't-alerta'
}

export default function LineaTiempo({ eventos, conFecha = false }) {
  return (
    <ol className="tiempo">
      {eventos.map((e, i) => {
        const tipo = e.tipo
        const cuando = e.creado_en ?? e.fecha
        return (
          <li key={e.id ?? i} className={CLASE[tipo] ?? ''}>
            <div>
              <strong>{EVENTOS[tipo] ?? tipo}</strong>
              <div className="suave diminuto">{conFecha ? fecha(cuando) : hora(cuando)}</div>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
