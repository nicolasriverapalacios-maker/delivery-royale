// La Zona: los anillos de búsqueda de repartidores. El elemento distintivo de Delivery Royale.
// Cada anillo es un radio (2, 5, 10 km). El activo gira; cuando alguien acepta, se cierran en un punto dorado.
const RADIOS_SVG = [26, 46, 66]

export default function Zona({ ronda = 1, radioKm, notificados, pendientes, ganada = false, nombreGanador, estado, oscura = false }) {
  const sinRepartidor = estado === 'sin_repartidor'
  return (
    <div className={`zona${ganada ? ' zona-ganada' : ''}${oscura ? ' zona-oscura' : ''}`}>
      <svg className="zona-svg" viewBox="0 0 150 150" role="img"
        aria-label={ganada ? `Asignado a ${nombreGanador}` : `Buscando en un radio de ${radioKm} kilómetros`}>
        {RADIOS_SVG.map((r, i) => (
          <circle key={r} className="zona-anillo" cx="75" cy="75" r={r}
            data-activo={!ganada && !sinRepartidor && i === ronda - 1}
            data-pasado={!ganada && i < ronda - 1} />
        ))}
        <circle className="zona-centro" cx="75" cy="75" r="7" />
      </svg>
      <div className="pila-s">
        {ganada ? (
          <>
            <h3>Asignado a {nombreGanador}</h3>
            <p className="suave">Va en camino a recoger el paquete.</p>
          </>
        ) : sinRepartidor ? (
          <>
            <h3>Nadie aceptó a tiempo</h3>
            <p className="suave">Se buscó hasta {radioKm} km. Relanza la búsqueda o sube la tarifa.</p>
          </>
        ) : (
          <>
            <h3>Buscando a {radioKm} km a la redonda</h3>
            <p className="suave">
              {notificados > 0
                ? `${notificados === 1 ? '1 repartidor recibió' : `${notificados} repartidores recibieron`} el aviso${pendientes ? `; ${pendientes} aún no responde${pendientes === 1 ? '' : 'n'}` : ''}.`
                : 'Aún no hay repartidores disponibles en este radio. Si nadie acepta, el radio se amplía solo.'}
            </p>
          </>
        )}
      </div>
    </div>
  )
}
