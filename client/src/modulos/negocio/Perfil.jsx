import { useState } from 'react'
import { put } from '../../lib/api.js'
import { useSesion } from '../../lib/sesion.jsx'
import { usarAccion } from '../../components/avisos.jsx'
import { Boton, Campo, Encabezado } from '../../components/ui.jsx'
import SelectorLugar from '../../components/SelectorLugar.jsx'
import VerificarTelefono from '../../components/VerificarTelefono.jsx'
import { CambiarPassword } from '../../components/Compartidos.jsx'

const num = (v) => (v === null || v === undefined ? undefined : Number(v))

export default function Perfil() {
  const { usuario, recargar } = useSesion()
  const n = usuario.negocio
  const [f, setF] = useState({ nombre: n.nombre ?? '', giro: n.giro ?? '', telefono_contacto: n.telefono_contacto ?? '' })
  const [lugar, setLugar] = useState({ direccion: n.direccion ?? '', referencias: n.referencias ?? '', lat: num(n.lat), lng: num(n.lng) })
  const [errores, setErrores] = useState({})
  const [ejecutar, ocupado] = usarAccion()

  async function guardar(e) {
    e.preventDefault()
    if (!Number.isFinite(lugar.lat)) return setErrores({ punto: 'Marca la ubicación de tu negocio en el mapa.' })
    setErrores({})
    await ejecutar(async () => {
      await put('/negocio/perfil', {
        nombre: f.nombre, giro: f.giro || null, telefono_contacto: f.telefono_contacto || null,
        direccion: lugar.direccion, referencias: lugar.referencias || null, lat: lugar.lat, lng: lugar.lng
      })
      await recargar()
    }, {
      exito: 'Datos del negocio guardados',
      alError: (err) => err.detalles ? setErrores(Object.fromEntries(err.detalles.map((d) => [d.campo, d.mensaje]))) : setErrores({ general: err.message })
    })
  }

  return (
    <>
      <Encabezado titulo="Mi negocio">Esta dirección se usa como punto de recolección por defecto.</Encabezado>
      <div className="pila" style={{ maxWidth: 860 }}>
        <VerificarTelefono />
        <form className="panel formulario" onSubmit={guardar} noValidate>
          <h3>Establecimiento</h3>
          {errores.general && <span className="campo-error">{errores.general}</span>}
          <div className="row g-3 row-cols-1 row-cols-md-3">
            <Campo etiqueta="Nombre" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} error={errores.nombre} required />
            <Campo etiqueta="Giro" placeholder="Restaurante, florería…" value={f.giro} onChange={(e) => setF({ ...f, giro: e.target.value })} />
            <Campo etiqueta="Teléfono para repartidores" type="tel" value={f.telefono_contacto}
              onChange={(e) => setF({ ...f, telefono_contacto: e.target.value })} error={errores.telefono_contacto} />
          </div>
          <SelectorLugar titulo="Ubicación" valor={lugar} alCambiar={setLugar} errores={{ direccion: errores.direccion, punto: errores.punto }} tipoMarcador="recoleccion" />
          <div><Boton type="submit" cargando={ocupado}>Guardar cambios</Boton></div>
        </form>
        <CambiarPassword />
        <div className="panel"><p className="suave chico">Cuenta: {usuario.email}</p></div>
      </div>
    </>
  )
}
