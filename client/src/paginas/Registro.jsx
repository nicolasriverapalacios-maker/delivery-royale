import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { Store, Bike } from 'lucide-react'
import Acceso from './Acceso.jsx'
import { Aviso, Boton, Campo } from '../components/ui.jsx'
import { useSesion, inicioPorRol } from '../lib/sesion.jsx'

export default function Registro() {
  const { usuario, registrar } = useSesion()
  const [params] = useSearchParams()
  const navegar = useNavigate()
  const [rol, setRol] = useState(params.get('rol') === 'repartidor' ? 'repartidor' : 'negocio')
  const [f, setF] = useState({ nombre: '', apellidos: '', email: '', telefono: '', password: '' })
  const [errores, setErrores] = useState({})
  const [error, setError] = useState(null)
  const [ocupado, setOcupado] = useState(false)

  if (usuario) return <Navigate to={inicioPorRol[usuario.rol]} replace />
  const cambiar = (campo) => (e) => setF({ ...f, [campo]: e.target.value })

  async function enviar(e) {
    e.preventDefault()
    setError(null)
    setErrores({})
    setOcupado(true)
    try {
      const datos = { rol, email: f.email, password: f.password, telefono: f.telefono, nombre: f.nombre }
      if (rol === 'repartidor' && f.apellidos) datos.apellidos = f.apellidos
      const u = await registrar(datos)
      navegar(inicioPorRol[u.rol], { replace: true })
    } catch (err) {
      if (err.detalles) setErrores(Object.fromEntries(err.detalles.map((d) => [d.campo, d.mensaje])))
      setError(err.message)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <Acceso titulo="Tu primera entrega en minutos." texto="14 días de prueba. Sin tarjeta y sin comisión por pedido.">
      <h2>Crear cuenta</h2>
      <div className="roles" role="group" aria-label="Tipo de cuenta">
        <button type="button" className="rol" aria-pressed={rol === 'negocio'} onClick={() => setRol('negocio')}>
          <Store aria-hidden="true" /><strong>Tengo un negocio</strong><span className="suave diminuto">Publico entregas</span>
        </button>
        <button type="button" className="rol" aria-pressed={rol === 'repartidor'} onClick={() => setRol('repartidor')}>
          <Bike aria-hidden="true" /><strong>Soy repartidor</strong><span className="suave diminuto">Acepto entregas</span>
        </button>
      </div>
      <form className="formulario" onSubmit={enviar} noValidate>
        {error && <Aviso tipo="error">{error}</Aviso>}
        {rol === 'negocio'
          ? <Campo etiqueta="Nombre del negocio" value={f.nombre} onChange={cambiar('nombre')} error={errores.nombre} autoComplete="organization" required />
          : <div className="row g-3 row-cols-1 row-cols-md-2">
            <Campo etiqueta="Nombre" value={f.nombre} onChange={cambiar('nombre')} error={errores.nombre} autoComplete="given-name" required />
            <Campo etiqueta="Apellidos" value={f.apellidos} onChange={cambiar('apellidos')} autoComplete="family-name" />
          </div>}
        <Campo etiqueta="Correo" type="email" value={f.email} onChange={cambiar('email')} error={errores.email} autoComplete="email" required />
        <Campo etiqueta="Teléfono celular" type="tel" inputMode="tel" value={f.telefono} onChange={cambiar('telefono')}
          ayuda="10 dígitos. Te enviaremos un código para verificarlo." error={errores.telefono} autoComplete="tel" required />
        <Campo etiqueta="Contraseña" type="password" value={f.password} onChange={cambiar('password')}
          ayuda="Mínimo 10 caracteres." error={errores.password} autoComplete="new-password" required />
        <Boton type="submit" tam="grande" ancho cargando={ocupado}>Crear cuenta</Boton>
      </form>
      <p className="suave chico">¿Ya tienes cuenta? <Link to="/entrar">Inicia sesión</Link></p>
    </Acceso>
  )
}
