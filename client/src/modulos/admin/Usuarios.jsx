import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { ArrowLeft } from 'lucide-react'
import { patch, post } from '../../lib/api.js'
import { usarDatos } from '../../lib/usarDatos.js'
import { fecha, mxn, VEHICULOS } from '../../lib/formato.js'
import { usarAccion } from '../../components/avisos.jsx'
import { Boton, Campo, Dialogo, Encabezado, Estado, Filtros, Cargando, ErrorCarga, Vacio } from '../../components/ui.jsx'

const ROLES = [['', 'Todos'], ['negocio', 'Negocios'], ['repartidor', 'Repartidores'], ['admin', 'Administradores']]

export function Usuarios() {
  const [params, setParams] = useSearchParams()
  const rol = params.get('rol') ?? ''
  const [q, setQ] = useState(params.get('q') ?? '')
  const navegar = useNavigate()
  const consulta = new URLSearchParams()
  if (rol) consulta.set('rol', rol)
  if (params.get('q')) consulta.set('q', params.get('q'))
  const { datos, error, cargando, recargar } = usarDatos(`/admin/usuarios?${consulta}`)

  const fijar = (k, v) => { const p = new URLSearchParams(params); v ? p.set(k, v) : p.delete(k); setParams(p) }

  return (
    <>
      <Encabezado titulo="Usuarios" />
      <div className="pila">
        <div className="fila-entre">
          <Filtros etiqueta="Filtrar por rol" opciones={ROLES} valor={rol} alCambiar={(v) => fijar('rol', v)} />
          <form className="fila" role="search" onSubmit={(e) => { e.preventDefault(); fijar('q', q.trim()) }}>
            <input className="entrada" style={{ width: 240 }} placeholder="Correo, teléfono o nombre" aria-label="Buscar usuario" value={q} onChange={(e) => setQ(e.target.value)} />
            <Boton type="submit" variante="secundario">Buscar</Boton>
          </form>
        </div>
        {cargando ? <Cargando /> : error ? <ErrorCarga error={error} reintentar={recargar} /> : datos.length === 0 ? <div className="panel"><Vacio titulo="Sin resultados" /></div> : (
          <div className="tabla-envoltura">
            <table className="tabla tabla-clic">
              <thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Verificación</th><th>Suscripción</th><th>Cuenta</th></tr></thead>
              <tbody>
                {datos.map((u) => (
                  <tr key={u.id} onClick={() => navegar(`/admin/usuarios/${u.id}`)}>
                    <td><Link to={`/admin/usuarios/${u.id}`} onClick={(e) => e.stopPropagation()}><strong>{u.nombre ?? '—'}</strong></Link></td>
                    <td>{u.email}<div className="suave diminuto">{u.telefono}{u.telefono_verificado_en ? ', verificado' : ''}</div></td>
                    <td>{u.rol}</td>
                    <td>{u.estado_verificacion ? <Estado valor={u.estado_verificacion} /> : '—'}</td>
                    <td>{u.suscripcion_estado ? <><Estado valor={u.suscripcion_estado} /><div className="suave diminuto">hasta {fecha(u.periodo_fin)}</div></> : '—'}</td>
                    <td><Estado valor={u.estado} /></td>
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

export function DetalleUsuario() {
  const { id } = useParams()
  const { datos, error, cargando, recargar } = usarDatos(`/admin/usuarios/${id}`)
  const [ejecutar, ocupado] = usarAccion()
  const [dialogo, setDialogo] = useState(null)
  const [motivo, setMotivo] = useState('')
  const [pago, setPago] = useState({ meses: 1, nota: '' })

  if (cargando) return <Cargando />
  if (error) return <ErrorCarga error={error} reintentar={recargar} />
  const { usuario: u, negocio: n, repartidor: r, vehiculo: v, documentos, suscripcion: s, pagos, auditoria } = datos
  const nuevoEstado = u.estado === 'activo' ? 'suspendido' : 'activo'

  return (
    <>
      <Link to="/admin/usuarios" className="btn btn-fantasma" style={{ marginBottom: '0.5rem' }}><ArrowLeft size={16} /> Usuarios</Link>
      <Encabezado titulo={n?.nombre ?? (r ? `${r.nombre} ${r.apellidos ?? ''}` : u.email)}
        acciones={u.rol !== 'admin' && <Boton variante={u.estado === 'activo' ? 'peligro' : 'secundario'} onClick={() => setDialogo('estado')}>
          {u.estado === 'activo' ? 'Suspender cuenta' : 'Reactivar cuenta'}</Boton>}>
        {u.rol}, registrado el {fecha(u.creado_en)}
      </Encabezado>
      <div className="pila" style={{ maxWidth: 980 }}>
        <div className="panel">
          <dl className="datos">
            <dt>Correo</dt><dd>{u.email}</dd>
            <dt>Teléfono</dt><dd>{u.telefono ?? '—'} {u.telefono_verificado_en ? '(verificado)' : (
              <>(sin verificar) {u.rol !== 'admin' && <Boton tam="chico" variante="secundario" onClick={() => setDialogo('telefono')}>Verificar por llamada</Boton>}</>
            )}</dd>
            <dt>Cuenta</dt><dd><Estado valor={u.estado} /></dd>
            {n && <><dt>Dirección</dt><dd>{n.direccion ?? '—'}</dd></>}
            {r && <><dt>Verificación</dt><dd><Estado valor={r.estado_verificacion} /></dd><dt>Disponible</dt><dd>{r.disponible ? 'Sí' : 'No'}</dd></>}
            {v && <><dt>Vehículo</dt><dd>{VEHICULOS[v.tipo]} {v.color} {v.marca_modelo} {v.placa}</dd></>}
          </dl>
        </div>
        {r && documentos.length > 0 && (
          <div className="panel pila-s">
            <div className="fila-entre"><h3>Documentos</h3><Link to="/admin/verificaciones">Ir a verificaciones</Link></div>
            {documentos.map((d) => <div key={d.id} className="fila-entre chico"><span>{d.tipo_documento}, {fecha(d.creado_en)}</span><Estado valor={d.estado} /></div>)}
          </div>
        )}
        {s && (
          <div className="panel pila">
            <div className="fila-entre">
              <h3>Suscripción</h3>
              <Boton variante="secundario" tam="chico" onClick={() => setDialogo('pago')}>Registrar pago manual</Boton>
            </div>
            <dl className="datos">
              <dt>Plan</dt><dd>{s.plan} ({mxn(s.precio_mxn)})</dd>
              <dt>Estado</dt><dd><Estado valor={s.estado} /></dd>
              <dt>Vigente hasta</dt><dd>{fecha(s.periodo_fin)}</dd>
            </dl>
            {pagos.length > 0 && pagos.map((p) => (
              <div key={p.id} className="fila-entre chico"><span>{fecha(p.creado_en)}, {mxn(p.monto_mxn)} ({p.proveedor}) {p.nota}</span><span>{p.estado}</span></div>
            ))}
          </div>
        )}
        <div className="panel pila-s">
          <h3>Actividad reciente</h3>
          {auditoria.length === 0 ? <p className="suave">Sin actividad registrada.</p> : auditoria.map((a) => (
            <div key={a.id} className="fila-entre chico"><span>{a.accion}{a.entidad_id ? ` (${a.entidad} ${a.entidad_id})` : ''}</span><span className="suave">{fecha(a.creado_en)}</span></div>
          ))}
        </div>
      </div>

      <Dialogo abierto={dialogo === 'estado'} alCerrar={() => setDialogo(null)} titulo={u.estado === 'activo' ? 'Suspender cuenta' : 'Reactivar cuenta'}
        acciones={<>
          <Boton variante="secundario" onClick={() => setDialogo(null)}>Volver</Boton>
          <Boton variante={u.estado === 'activo' ? 'peligro' : 'primario'} cargando={ocupado} disabled={!motivo.trim()} onClick={async () => {
            await ejecutar(async () => { await patch(`/admin/usuarios/${id}/estado`, { estado: nuevoEstado, motivo }); await recargar() },
              { exito: nuevoEstado === 'suspendido' ? 'Cuenta suspendida' : 'Cuenta reactivada' })
            setDialogo(null); setMotivo('')
          }}>{u.estado === 'activo' ? 'Suspender' : 'Reactivar'}</Boton>
        </>}>
        {u.estado === 'activo' && <p className="suave">Se cerrarán sus sesiones de inmediato y dejará de recibir o publicar pedidos.</p>}
        <Campo etiqueta="Motivo (queda en la auditoría)" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={255} />
      </Dialogo>

      <Dialogo abierto={dialogo === 'telefono'} alCerrar={() => setDialogo(null)} titulo="Verificar teléfono por llamada"
        acciones={<>
          <Boton variante="secundario" onClick={() => setDialogo(null)}>Volver</Boton>
          <Boton cargando={ocupado} disabled={!motivo.trim()} onClick={async () => {
            await ejecutar(async () => { await post(`/admin/usuarios/${id}/telefono-verificado`, { motivo }); await recargar() }, { exito: 'Teléfono verificado' })
            setDialogo(null); setMotivo('')
          }}>Marcar como verificado</Boton>
        </>}>
        <p className="suave">Úsalo solo mientras no haya envío de SMS: llama a {u.telefono} y confirma que contesta la persona registrada.</p>
        <Campo etiqueta="Cómo lo verificaste (queda en la auditoría)" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={255}
          placeholder="Llamada el 26/11 a las 16:10, confirmó su nombre" />
      </Dialogo>

      <Dialogo abierto={dialogo === 'pago'} alCerrar={() => setDialogo(null)} titulo="Registrar pago manual"
        acciones={<>
          <Boton variante="secundario" onClick={() => setDialogo(null)}>Volver</Boton>
          <Boton cargando={ocupado} disabled={!pago.nota.trim()} onClick={async () => {
            await ejecutar(async () => { await post(`/admin/usuarios/${id}/pagos-manuales`, { meses: Number(pago.meses), nota: pago.nota }); await recargar() }, { exito: 'Pago registrado' })
            setDialogo(null); setPago({ meses: 1, nota: '' })
          }}>Registrar pago</Boton>
        </>}>
        <p className="suave">Úsalo solo cuando hayas comprobado el pago (transferencia, depósito o efectivo). Queda registrado como manual y a tu nombre.</p>
        <Campo etiqueta="Meses pagados" type="number" min={1} max={12} value={pago.meses} onChange={(e) => setPago({ ...pago, meses: e.target.value })} />
        <Campo etiqueta="Referencia del pago" placeholder="Folio de transferencia o recibo" value={pago.nota} onChange={(e) => setPago({ ...pago, nota: e.target.value })} maxLength={255} />
      </Dialogo>
    </>
  )
}
