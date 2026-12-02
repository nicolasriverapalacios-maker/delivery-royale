import { useState } from 'react'
import { Link } from 'react-router'
import { usarDatos } from '../../lib/usarDatos.js'
import { fecha, mxn } from '../../lib/formato.js'
import { Encabezado, Estado, Filtros, Vacio, Cargando, ErrorCarga } from '../../components/ui.jsx'

const OPCIONES = [['', 'Todas'], ['prueba', 'En prueba'], ['activa', 'Activas'], ['vencida', 'Vencidas']]

export default function Suscripciones() {
  const [estado, setEstado] = useState('')
  const { datos, error, cargando, recargar } = usarDatos(`/admin/suscripciones${estado ? `?estado=${estado}` : ''}`)
  return (
    <>
      <Encabezado titulo="Suscripciones">Ordenadas por vencimiento. Para registrar un pago, abre el usuario.</Encabezado>
      <div className="pila">
        <Filtros etiqueta="Filtrar suscripciones" opciones={OPCIONES} valor={estado} alCambiar={setEstado} />
        {cargando ? <Cargando /> : error ? <ErrorCarga error={error} reintentar={recargar} /> : datos.length === 0 ? <div className="panel"><Vacio titulo="Sin suscripciones" /></div> : (
          <div className="tabla-envoltura">
            <table className="tabla">
              <thead><tr><th>Usuario</th><th>Plan</th><th>Estado</th><th>Vence</th><th>Medio</th></tr></thead>
              <tbody>
                {datos.map((s) => (
                  <tr key={s.id}>
                    <td><Link to={`/admin/usuarios/${s.usuario_id}`}>{s.email}</Link></td>
                    <td>{s.plan} ({mxn(s.precio_mxn)})</td>
                    <td><Estado valor={s.estado} /></td>
                    <td>{fecha(s.periodo_fin)}</td>
                    <td>{s.proveedor ?? 'Prueba'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  )
}
