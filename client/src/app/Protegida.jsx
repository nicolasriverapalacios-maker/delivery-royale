import { Navigate, useLocation } from 'react-router'
import { useSesion, inicioPorRol } from '../lib/sesion.jsx'
import { Cargando } from '../components/ui.jsx'

// Solo deja pasar a la persona con el rol indicado. La seguridad real está en el servidor;
// esto solo evita mostrar pantallas que de todos modos responderían 401/403.
export default function Protegida({ rol, children }) {
  const { usuario, cargando } = useSesion()
  const ubicacion = useLocation()
  if (cargando) return <div className="columna" style={{ paddingTop: '3rem' }}><Cargando /></div>
  if (!usuario) return <Navigate to={`/entrar?volver=${encodeURIComponent(ubicacion.pathname)}`} replace />
  if (usuario.rol !== rol) return <Navigate to={inicioPorRol[usuario.rol] ?? '/'} replace />
  return children
}
