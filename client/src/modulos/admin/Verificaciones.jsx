import { useState } from 'react'
import { BadgeCheck, ExternalLink } from 'lucide-react'
import { patch } from '../../lib/api.js'
import { usarDatos } from '../../lib/usarDatos.js'
import { fecha, VEHICULOS } from '../../lib/formato.js'
import { usarAccion } from '../../components/avisos.jsx'
import { Boton, Campo, Encabezado, Estado, Vacio, Cargando, ErrorCarga } from '../../components/ui.jsx'

function Expediente({ rep, alTerminar }) {
  const { datos, recargar } = usarDatos(`/admin/usuarios/${rep.usuario_id}`)
  const [ejecutar, ocupado] = usarAccion()
  const [motivo, setMotivo] = useState('')
  const docs = datos?.documentos ?? []

  const revisarDoc = (d, estado) => ejecutar(async () => {
    await patch(`/admin/documentos/${d.id}`, { estado, motivo: estado === 'rechazado' ? (motivo || 'Documento ilegible o no válido') : null })
    await recargar({ silencioso: true })
  })
  const decidir = (estado) => ejecutar(async () => {
    await patch(`/admin/repartidores/${rep.repartidor_id}/verificacion`, { estado, motivo: motivo || null })
    alTerminar()
  }, { exito: estado === 'aprobado' ? 'Repartidor aprobado' : 'Verificación rechazada' })

  return (
    <div className="panel pila">
      <div className="fila-entre">
        <div>
          <h3>{rep.nombre}</h3>
          <p className="suave chico">{rep.email}, {rep.telefono}. {VEHICULOS[rep.vehiculo_tipo] ?? 'Sin vehículo'} {rep.placa ?? ''}</p>
        </div>
        <Estado valor={rep.estado_verificacion} />
      </div>
      {docs.map((d) => (
        <div key={d.id} className="fila-entre" style={{ borderTop: '1px solid var(--linea)', paddingTop: '0.75rem' }}>
          <div>
            <strong>{d.tipo_documento}</strong>
            <div className="suave diminuto">{fecha(d.creado_en)}</div>
          </div>
          <div className="fila">
            <a className="btn btn-fantasma btn-chico" href={`/api/admin/documentos/${d.id}/archivo`} target="_blank" rel="noreferrer"><ExternalLink size={16} /> Ver</a>
            {d.estado === 'pendiente' ? <>
              <Boton tam="chico" variante="exito" disabled={ocupado} onClick={() => revisarDoc(d, 'aprobado')}>Válido</Boton>
              <Boton tam="chico" variante="peligro" disabled={ocupado} onClick={() => revisarDoc(d, 'rechazado')}>Rechazar</Boton>
            </> : <Estado valor={d.estado} />}
          </div>
        </div>
      ))}
      <Campo etiqueta="Motivo (si rechazas)" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={255} placeholder="Ej. la foto de la INE está borrosa" />
      <div className="fila">
        <Boton cargando={ocupado} disabled={docs.some((d) => d.estado === 'pendiente')} onClick={() => decidir('aprobado')}>Aprobar repartidor</Boton>
        <Boton variante="peligro" disabled={ocupado || !motivo.trim()} onClick={() => decidir('rechazado')}>Rechazar</Boton>
      </div>
      {docs.some((d) => d.estado === 'pendiente') && <p className="suave diminuto">Revisa cada documento antes de aprobar.</p>}
    </div>
  )
}

export default function Verificaciones() {
  const { datos, error, cargando, recargar } = usarDatos('/admin/verificaciones')
  return (
    <>
      <Encabezado titulo="Verificaciones">Repartidores con su expediente completo, esperando revisión. Ver un documento queda registrado en la auditoría.</Encabezado>
      {cargando ? <Cargando /> : error ? <ErrorCarga error={error} reintentar={recargar} /> : datos.length === 0 ? (
        <div className="panel"><Vacio icono={BadgeCheck} titulo="Nada por revisar">Cuando un repartidor suba todos sus documentos aparecerá aquí.</Vacio></div>
      ) : (
        <div className="pila" style={{ maxWidth: 900 }}>
          {datos.map((r) => <Expediente key={r.repartidor_id} rep={r} alTerminar={() => recargar({ silencioso: true })} />)}
        </div>
      )}
    </>
  )
}
