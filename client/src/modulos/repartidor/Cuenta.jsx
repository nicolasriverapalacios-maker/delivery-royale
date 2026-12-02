import { useState } from 'react'
import { useNavigate } from 'react-router'
import { FileUp, LogOut } from 'lucide-react'
import { post, put } from '../../lib/api.js'
import { useSesion } from '../../lib/sesion.jsx'
import { usarDatos } from '../../lib/usarDatos.js'
import { fecha, VEHICULOS } from '../../lib/formato.js'
import { usarAccion } from '../../components/avisos.jsx'
import { Aviso, Boton, Campo, Estado, Cargando, ErrorCarga } from '../../components/ui.jsx'
import VerificarTelefono from '../../components/VerificarTelefono.jsx'
import { CambiarPassword, ListaIncidencias, PanelSuscripcion } from '../../components/Compartidos.jsx'

const DOCUMENTOS = {
  identificacion: 'Identificación oficial (INE)',
  selfie: 'Foto de tu rostro',
  licencia: 'Licencia de conducir',
  tarjeta_circulacion: 'Tarjeta de circulación',
  comprobante_domicilio: 'Comprobante de domicilio'
}

function Vehiculo({ actual, alGuardar }) {
  const [v, setV] = useState({ tipo: actual?.tipo ?? 'motocicleta', marca_modelo: actual?.marca_modelo ?? '', color: actual?.color ?? '', placa: actual?.placa ?? '' })
  const [errores, setErrores] = useState({})
  const [ejecutar, ocupado] = usarAccion()
  const motorizado = ['motocicleta', 'automovil'].includes(v.tipo)
  return (
    <form className="panel formulario" onSubmit={(e) => {
      e.preventDefault()
      ejecutar(async () => {
        await put('/repartidor/vehiculo', { tipo: v.tipo, marca_modelo: v.marca_modelo || null, color: v.color || null, placa: motorizado ? v.placa : null })
        await alGuardar()
      }, { exito: 'Vehículo guardado', alError: (err) => setErrores(err.detalles ? Object.fromEntries(err.detalles.map((d) => [d.campo, d.mensaje])) : { tipo: err.message }) })
    }}>
      <h2 style={{ fontSize: 'var(--t-l)' }}>Vehículo</h2>
      <Campo etiqueta="Tipo" como="select" value={v.tipo} onChange={(e) => setV({ ...v, tipo: e.target.value })} error={errores.tipo}>
        {Object.entries(VEHICULOS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
      </Campo>
      <div className="row g-3 row-cols-1 row-cols-md-3">
        <Campo etiqueta="Marca y modelo" value={v.marca_modelo} onChange={(e) => setV({ ...v, marca_modelo: e.target.value })} maxLength={80} />
        <Campo etiqueta="Color" value={v.color} onChange={(e) => setV({ ...v, color: e.target.value })} maxLength={30} />
        {motorizado && <Campo etiqueta="Placa" value={v.placa} onChange={(e) => setV({ ...v, placa: e.target.value.toUpperCase() })} error={errores.placa} maxLength={15} required />}
      </div>
      <p className="suave diminuto">El negocio y el cliente ven el tipo, el color y parte de la placa para reconocerte.</p>
      <div><Boton type="submit" variante="secundario" cargando={ocupado}>Guardar vehículo</Boton></div>
    </form>
  )
}

function Documentos({ perfil, alSubir }) {
  const [tipo, setTipo] = useState(perfil.faltantes.find((f) => DOCUMENTOS[f]) ?? 'identificacion')
  const [archivo, setArchivo] = useState(null)
  const [ejecutar, ocupado] = usarAccion()
  return (
    <div className="panel pila">
      <div className="fila-entre">
        <h2 style={{ fontSize: 'var(--t-l)' }}>Documentos</h2>
        <Estado valor={perfil.estado_verificacion} />
      </div>
      {perfil.faltantes.length > 0 && (
        <Aviso tipo="alerta">Falta: {perfil.faltantes.map((f) => (f === 'vehiculo' ? 'registrar tu vehículo' : DOCUMENTOS[f].toLowerCase())).join(', ')}.</Aviso>
      )}
      {perfil.documentos.length > 0 && (
        <ul className="pila-s" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {perfil.documentos.map((d) => (
            <li key={d.id} className="fila-entre chico">
              <span>{DOCUMENTOS[d.tipo_documento]}<span className="suave diminuto"> ({fecha(d.creado_en)})</span>
                {d.motivo_rechazo && <div className="campo-error">{d.motivo_rechazo}</div>}</span>
              <Estado valor={d.estado} />
            </li>
          ))}
        </ul>
      )}
      <form className="formulario" onSubmit={(e) => {
        e.preventDefault()
        if (!archivo) return
        const datos = new FormData()
        datos.append('tipo_documento', tipo)
        datos.append('archivo', archivo)
        ejecutar(async () => { await post('/repartidor/documentos', datos); e.target.reset(); setArchivo(null); await alSubir() }, { exito: 'Documento enviado a revisión' })
      }}>
        <Campo etiqueta="Documento" como="select" value={tipo} onChange={(e) => setTipo(e.target.value)}>
          {Object.entries(DOCUMENTOS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
        </Campo>
        <Campo etiqueta="Archivo" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" capture="environment"
          ayuda="Foto o PDF, máximo 5 MB. Solo el equipo de verificación puede verlo." onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />
        <div><Boton type="submit" cargando={ocupado} disabled={!archivo}><FileUp size={18} /> Subir documento</Boton></div>
      </form>
    </div>
  )
}

export default function Cuenta() {
  const { usuario, recargar, salir } = useSesion()
  const navegar = useNavigate()
  const perfil = usarDatos('/repartidor/perfil')
  const incidencias = usarDatos('/repartidor/incidencias')
  const actualizar = async () => { await Promise.all([perfil.recargar({ silencioso: true }), recargar()]) }

  return (
    <>
      <h1 style={{ fontSize: 'var(--t-xl)' }}>Mi cuenta</h1>
      <VerificarTelefono />
      {perfil.cargando ? <Cargando /> : perfil.error ? <ErrorCarga error={perfil.error} reintentar={perfil.recargar} /> : (
        <>
          <Vehiculo actual={perfil.datos.vehiculo} alGuardar={actualizar} />
          <Documentos perfil={perfil.datos} alSubir={actualizar} />
        </>
      )}
      <h2 style={{ fontSize: 'var(--t-l)' }}>Suscripción</h2>
      <PanelSuscripcion ruta="/repartidor/suscripcion" />
      <div className="panel pila">
        <h2 style={{ fontSize: 'var(--t-l)' }}>Mis reportes</h2>
        {incidencias.datos ? <ListaIncidencias incidencias={incidencias.datos} /> : <Cargando />}
      </div>
      <CambiarPassword />
      <Boton variante="secundario" ancho onClick={async () => { await salir(); navegar('/entrar') }}><LogOut size={18} /> Cerrar sesión ({usuario.email})</Boton>
    </>
  )
}
