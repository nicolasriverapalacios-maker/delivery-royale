import { useState } from 'react'
import { useNavigate } from 'react-router'
import { History } from 'lucide-react'
import { usarDatos } from '../../lib/usarDatos.js'
import { fecha, mxn } from '../../lib/formato.js'
import { Boton, Encabezado, Estado, Filtros, Vacio, Cargando, ErrorCarga } from '../../components/ui.jsx'

const OPCIONES = [['', 'Todos'], ['entregado', 'Entregados'], ['cancelado', 'Cancelados'], ['devuelto', 'Devueltos'], ['abiertos', 'En curso']]

export default function Historial() {
  const [estado, setEstado] = useState('')
  const [q, setQ] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [pagina, setPagina] = useState(1)
  const navegar = useNavigate()
  const params = new URLSearchParams({ pagina: String(pagina) })
  if (estado) params.set('estado', estado)
  if (busqueda) params.set('q', busqueda)
  const { datos, error, cargando, recargar } = usarDatos(`/negocio/pedidos?${params}`)

  return (
    <>
      <Encabezado titulo="Historial">Todas tus entregas, con su estado final.</Encabezado>
      <div className="pila">
        <div className="fila-entre">
          <Filtros etiqueta="Filtrar por estado" opciones={OPCIONES} valor={estado} alCambiar={(v) => { setEstado(v); setPagina(1) }} />
          <form className="fila" role="search" onSubmit={(e) => { e.preventDefault(); setBusqueda(q.trim()); setPagina(1) }}>
            <input className="entrada" style={{ width: 220 }} placeholder="Buscar folio o cliente" aria-label="Buscar folio o cliente"
              value={q} onChange={(e) => setQ(e.target.value)} />
            <Boton type="submit" variante="secundario">Buscar</Boton>
          </form>
        </div>
        {cargando ? <Cargando /> : error ? <ErrorCarga error={error} reintentar={recargar} /> : datos.pedidos.length === 0 ? (
          <div className="panel"><Vacio icono={History} titulo="Sin resultados">Prueba con otro filtro o busca por el identificador del pedido.</Vacio></div>
        ) : (
          <>
            <div className="tabla-envoltura">
              <table className="tabla tabla-clic">
                <thead><tr><th>Pedido</th><th>Cliente</th><th>Repartidor</th><th>Tarifa</th><th>Publicado</th><th>Estado</th></tr></thead>
                <tbody>
                  {datos.pedidos.map((p) => (
                    <tr key={p.id} onClick={() => navegar(`/negocio/pedidos/${p.id}`)}>
                      <td><a href={`/negocio/pedidos/${p.id}`} onClick={(e) => { e.preventDefault(); navegar(`/negocio/pedidos/${p.id}`) }}><strong>{p.folio_externo}</strong></a></td>
                      <td>{p.destinatario_nombre}</td>
                      <td>{p.repartidor_nombre ?? '—'}</td>
                      <td className="cifra">{mxn(p.tarifa)}</td>
                      <td>{fecha(p.creado_en)}</td>
                      <td><Estado valor={p.estado} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="fila">
              <Boton variante="secundario" tam="chico" disabled={pagina === 1} onClick={() => setPagina(pagina - 1)}>Anterior</Boton>
              <span className="suave chico">Página {pagina}</span>
              <Boton variante="secundario" tam="chico" disabled={!datos.hay_mas} onClick={() => setPagina(pagina + 1)}>Siguiente</Boton>
            </div>
          </>
        )}
      </div>
    </>
  )
}
