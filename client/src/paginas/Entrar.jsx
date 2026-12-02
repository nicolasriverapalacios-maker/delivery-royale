import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import Acceso from './Acceso.jsx'
import { Aviso, Boton, Campo } from '../components/ui.jsx'
import { useSesion, inicioPorRol } from '../lib/sesion.jsx'

export default function Entrar() {
  const { usuario, entrar } = useSesion()
  const [params] = useSearchParams()
  const navegar = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [ocupado, setOcupado] = useState(false)

  // Solo se permite volver a rutas internas de la app.
  const volver = params.get('volver')
  const destino = (u) => (volver?.startsWith(`${inicioPorRol[u.rol]}`) ? volver : inicioPorRol[u.rol])

  if (usuario) return <Navigate to={destino(usuario)} replace />

  async function enviar(e) {
    e.preventDefault()
    setError(null)
    setOcupado(true)
    try {
      const u = await entrar(email, password)
      navegar(destino(u), { replace: true })
    } catch (err) {
      setError(err.message)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <Acceso titulo="Entra y despacha." texto="Negocios, repartidores y administración usan la misma entrada; cada quien ve solo lo suyo.">
      <h2>Iniciar sesión</h2>
      <form className="formulario" onSubmit={enviar} noValidate>
        {error && <Aviso tipo="error">{error}</Aviso>}
        <Campo etiqueta="Correo" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <Campo etiqueta="Contraseña" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <Boton type="submit" tam="grande" ancho cargando={ocupado}>Entrar</Boton>
      </form>
      <p className="suave chico">¿No tienes cuenta? <Link to="/registro">Crea una</Link></p>
    </Acceso>
  )
}
