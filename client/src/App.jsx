import { lazy, Suspense } from 'react'
import { createBrowserRouter, RouterProvider, Link } from 'react-router'
import { ProveedorSesion } from './lib/sesion.jsx'
import { ProveedorTiempoReal } from './lib/tiempoReal.jsx'
import { ProveedorAvisos } from './components/avisos.jsx'
import Protegida from './app/Protegida.jsx'
import { Cargando, Vacio } from './components/ui.jsx'
import { MapPinOff } from 'lucide-react'

// Cada módulo se descarga solo cuando se usa.
const Inicio = lazy(() => import('./paginas/Inicio.jsx'))
const Entrar = lazy(() => import('./paginas/Entrar.jsx'))
const Registro = lazy(() => import('./paginas/Registro.jsx'))
const Seguimiento = lazy(() => import('./modulos/cliente/Seguimiento.jsx'))
const Negocio = lazy(() => import('./modulos/negocio/rutas.jsx'))
const Repartidor = lazy(() => import('./modulos/repartidor/rutas.jsx'))
const Admin = lazy(() => import('./modulos/admin/rutas.jsx'))

const cargando = <div className="columna" style={{ paddingTop: '3rem' }}><Cargando /></div>
const conCarga = (el) => <Suspense fallback={cargando}>{el}</Suspense>

function NoEncontrada() {
  return (
    <div className="columna" style={{ paddingTop: '4rem' }}>
      <Vacio icono={MapPinOff} titulo="Esta página no existe" accion={<Link className="btn btn-primario" to="/">Ir al inicio</Link>}>
        Revisa la dirección o regresa al inicio.
      </Vacio>
    </div>
  )
}

const router = createBrowserRouter([
  { path: '/', element: conCarga(<Inicio />) },
  { path: '/entrar', element: conCarga(<Entrar />) },
  { path: '/registro', element: conCarga(<Registro />) },
  { path: '/seguimiento/:token', element: conCarga(<Seguimiento />) },
  { path: '/negocio/*', element: <Protegida rol="negocio">{conCarga(<Negocio />)}</Protegida> },
  { path: '/repartidor/*', element: <Protegida rol="repartidor">{conCarga(<Repartidor />)}</Protegida> },
  { path: '/admin/*', element: <Protegida rol="admin">{conCarga(<Admin />)}</Protegida> },
  { path: '*', element: <NoEncontrada /> }
])

export default function App() {
  return (
    <ProveedorAvisos>
      <ProveedorSesion>
        <ProveedorTiempoReal>
          <RouterProvider router={router} />
        </ProveedorTiempoReal>
      </ProveedorSesion>
    </ProveedorAvisos>
  )
}
