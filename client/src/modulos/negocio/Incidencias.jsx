import { usarDatos } from '../../lib/usarDatos.js'
import { Encabezado, Cargando, ErrorCarga } from '../../components/ui.jsx'
import { ListaIncidencias } from '../../components/Compartidos.jsx'

export default function Incidencias() {
  const { datos, error, cargando, recargar } = usarDatos('/negocio/incidencias')
  return (
    <>
      <Encabezado titulo="Incidencias">
        Problemas reportados en tus pedidos por ti, el repartidor, tu cliente o el sistema. Para reportar uno nuevo, abre el pedido.
      </Encabezado>
      <div className="panel">
        {cargando ? <Cargando /> : error ? <ErrorCarga error={error} reintentar={recargar} /> : <ListaIncidencias incidencias={datos} />}
      </div>
    </>
  )
}
