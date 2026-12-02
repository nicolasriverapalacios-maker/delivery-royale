import { useState } from 'react'
import { usarDatos } from '../../lib/usarDatos.js'
import { fecha } from '../../lib/formato.js'
import { Boton, Encabezado, Vacio, Cargando, ErrorCarga } from '../../components/ui.jsx'

export default function Auditoria() {
  const [accion, setAccion] = useState('')
  const [filtro, setFiltro] = useState('')
  const [pagina, setPagina] = useState(1)
  const q = new URLSearchParams({ pagina: String(pagina) })
  if (filtro) q.set('accion', filtro)
  const { datos, error, cargando, recargar } = usarDatos(`/admin/auditoria?${q}`)
  return (
    <>
      <Encabezado titulo="Auditoría">Registro de inicios de sesión, cambios sensibles y acciones de administración. No se puede modificar.</Encabezado>
      <div className="pila">
        <form className="fila" role="search" onSubmit={(e) => { e.preventDefault(); setFiltro(accion.trim()); setPagina(1) }}>
          <input className="entrada" style={{ width: 260 }} placeholder="Acción, ej. admin. o login." aria-label="Filtrar por acción" value={accion} onChange={(e) => setAccion(e.target.value)} />
          <Boton type="submit" variante="secundario">Filtrar</Boton>
        </form>
        {cargando ? <Cargando /> : error ? <ErrorCarga error={error} reintentar={recargar} /> : datos.length === 0 ? <div className="panel"><Vacio titulo="Sin registros" /></div> : (
          <>
            <div className="tabla-envoltura">
              <table className="tabla">
                <thead><tr><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Objeto</th><th>IP</th><th>Datos</th></tr></thead>
                <tbody>
                  {datos.map((a) => (
                    <tr key={a.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>{fecha(a.creado_en)}</td>
                      <td>{a.email ?? '—'}</td>
                      <td><code>{a.accion}</code></td>
                      <td>{a.entidad ? `${a.entidad} ${a.entidad_id ?? ''}` : '—'}</td>
                      <td>{a.ip ?? '—'}</td>
                      <td className="diminuto" style={{ maxWidth: 260, overflowWrap: 'anywhere' }}>{a.datos ? JSON.stringify(a.datos) : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="fila">
              <Boton variante="secundario" tam="chico" disabled={pagina === 1} onClick={() => setPagina(pagina - 1)}>Anterior</Boton>
              <span className="suave chico">Página {pagina}</span>
              <Boton variante="secundario" tam="chico" disabled={datos.length < 50} onClick={() => setPagina(pagina + 1)}>Siguiente</Boton>
            </div>
          </>
        )}
      </div>
    </>
  )
}
