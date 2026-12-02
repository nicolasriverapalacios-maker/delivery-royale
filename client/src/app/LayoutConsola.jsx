import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { LogOut, Menu, X } from 'lucide-react'
import Marca from '../components/Marca.jsx'
import { Boton } from '../components/ui.jsx'
import { useSesion } from '../lib/sesion.jsx'
import { EnVivo } from '../lib/tiempoReal.jsx'

// Estructura de escritorio para negocio y admin: barra lateral oscura + contenido.
export default function LayoutConsola({ enlaces, subtitulo, accionPrincipal, inicio }) {
  const { usuario, salir } = useSesion()
  const [abierta, setAbierta] = useState(false)
  const ubicacion = useLocation()
  const navegar = useNavigate()
  useEffect(() => setAbierta(false), [ubicacion.pathname])

  const nombre = usuario?.negocio?.nombre ?? usuario?.email
  return (
    <div className="consola">
      <div className="barra-movil">
        <Marca a={inicio} />
        <Boton variante="fantasma" onClick={() => setAbierta(true)} aria-label="Abrir menú" aria-expanded={abierta}><Menu /></Boton>
      </div>
      {abierta && <div className="velo" onClick={() => setAbierta(false)} />}
      <aside className="lateral" data-abierta={abierta} aria-label="Navegación principal">
        <div className="fila-entre">
          <Marca a={inicio} subtitulo={subtitulo} />
          {abierta && <Boton variante="fantasma" onClick={() => setAbierta(false)} aria-label="Cerrar menú" style={{ color: '#fff' }}><X /></Boton>}
        </div>
        {accionPrincipal}
        <nav className="nav">
          {enlaces.map(({ a, texto, icono: Icono, exacto }) => (
            <NavLink key={a} to={a} end={exacto}><Icono size={18} aria-hidden="true" />{texto}</NavLink>
          ))}
        </nav>
        <div className="lateral-pie">
          <EnVivo claro />
          <span title={usuario?.email} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nombre}</span>
          <Boton variante="fantasma" tam="chico" onClick={async () => { await salir(); navegar('/entrar') }}>
            <LogOut size={16} /> Cerrar sesión
          </Boton>
        </div>
      </aside>
      <main className="principal" id="contenido">
        <Outlet />
      </main>
    </div>
  )
}
