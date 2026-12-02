import { useState } from 'react'
import { Link } from 'react-router'
import { AlertOctagon } from 'lucide-react'
import { patch } from '../../lib/api.js'
import { usarDatos } from '../../lib/usarDatos.js'
import { fecha, INCIDENCIAS } from '../../lib/formato.js'
import { usarAccion } from '../../components/avisos.jsx'
import { Boton, Campo, Dialogo, Encabezado, Estado, Filtros, Vacio, Cargando, ErrorCarga } from '../../components/ui.jsx'

const OPCIONES = [['', 'Pendientes'], ['resuelta', 'Resueltas'], ['descartada', 'Descartadas']]
const QUIEN = { negocio: 'Negocio', repartidor: 'Repartidor', cliente: 'Cliente', sistema: 'Sistema', admin: 'Soporte' }

export default function Incidencias() {
  const [filtro, setFiltro] = useState('')
  const { datos, error, cargando, recargar } = usarDatos(`/admin/incidencias${filtro ? `?estado=${filtro}` : ''}`, { intervalo: 15000, eventos: ['incidencia'] })
  const [ejecutar, ocupado] = usarAccion()
  const [abierta, setAbierta] = useState(null)
  const [resolucion, setResolucion] = useState('')

  const cambiar = (estado) => ejecutar(async () => {
    await patch(`/admin/incidencias/${abierta.id}`, { estado, resolucion: resolucion || null })
    await recargar({ silencioso: true })
    setAbierta(null); setResolucion('')
  }, { exito: 'Incidencia actualizada' })

  return (
    <>
      <Encabezado titulo="Incidencias y reclamaciones">
        Revisa el historial del pedido antes de resolver. Las responsabilidades económicas dependen de las condiciones de servicio.
      </Encabezado>
      <div className="pila">
        <Filtros etiqueta="Filtrar incidencias" opciones={OPCIONES} valor={filtro} alCambiar={setFiltro} />
        {cargando && !datos ? <Cargando /> : error ? <ErrorCarga error={error} reintentar={recargar} /> : datos.length === 0 ? (
          <div className="panel"><Vacio icono={AlertOctagon} titulo="Sin incidencias en esta vista" /></div>
        ) : (
          <div className="tabla-envoltura">
            <table className="tabla">
              <thead><tr><th>Tipo</th><th>Pedido</th><th>Reporta</th><th>Descripción</th><th>Fecha</th><th>Estado</th><th><span className="solo-lector">Acción</span></th></tr></thead>
              <tbody>
                {datos.map((i) => (
                  <tr key={i.id}>
                    <td><strong>{INCIDENCIAS[i.tipo] ?? i.tipo}</strong></td>
                    <td><Link to={`/admin/pedidos/${i.pedido_id}`}>{i.folio_externo}</Link></td>
                    <td>{QUIEN[i.reportado_por_tipo]}</td>
                    <td style={{ maxWidth: 340 }}>{i.descripcion}{i.resolucion && <div className="suave diminuto">Resolución: {i.resolucion}</div>}</td>
                    <td>{fecha(i.creado_en)}</td>
                    <td><Estado valor={i.estado} /></td>
                    <td>{['abierta', 'en_revision'].includes(i.estado) && <Boton tam="chico" variante="secundario" onClick={() => setAbierta(i)}>Atender</Boton>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <Dialogo abierto={Boolean(abierta)} alCerrar={() => setAbierta(null)} titulo={abierta ? INCIDENCIAS[abierta.tipo] : ''}
        acciones={<>
          {abierta?.estado === 'abierta' && <Boton variante="secundario" disabled={ocupado} onClick={() => cambiar('en_revision')}>Marcar en revisión</Boton>}
          <Boton variante="secundario" disabled={ocupado || !resolucion.trim()} onClick={() => cambiar('descartada')}>Descartar</Boton>
          <Boton cargando={ocupado} disabled={!resolucion.trim()} onClick={() => cambiar('resuelta')}>Resolver</Boton>
        </>}>
        <p>{abierta?.descripcion}</p>
        <p className="suave chico">Pedido {abierta?.folio_externo}. <Link to={`/admin/pedidos/${abierta?.pedido_id}`}>Ver historial del pedido</Link></p>
        <Campo etiqueta="Resolución" como="textarea" value={resolucion} onChange={(e) => setResolucion(e.target.value)} maxLength={1000}
          ayuda="Qué se investigó y qué se decidió. La verán quienes reportaron." />
      </Dialogo>
    </>
  )
}
