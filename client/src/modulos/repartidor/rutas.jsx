import { createContext, useContext } from 'react'
import { NavLink, Outlet, Route, Routes } from 'react-router'
import { Home, History, Wallet, User } from 'lucide-react'
import { patch } from '../../lib/api.js'
import { useSesion } from '../../lib/sesion.jsx'
import { usarDatos } from '../../lib/usarDatos.js'
import { usarAccion, useAvisos } from '../../components/avisos.jsx'
import { usarEvento, EnVivo } from '../../lib/tiempoReal.jsx'
import { Aviso } from '../../components/ui.jsx'
import { Logo } from '../../components/Marca.jsx'
import { usarUbicacion } from './usarUbicacion.js'
import Inicio from './Inicio.jsx'
import Historial from './Historial.jsx'
import Ganancias from './Ganancias.jsx'
import Cuenta from './Cuenta.jsx'

const ContextoServicio = createContext(null)
export const useServicio = () => useContext(ContextoServicio)

function LayoutRepartidor() {
  const { usuario, recargar } = useSesion()
  const r = usuario.repartidor
  const servicio = usarDatos('/repartidor/servicio', { intervalo: 5000, eventos: ['pedido'] })
  const conServicio = Boolean(servicio.datos)
  const avisar = useAvisos()

  // Cambios que hace el negocio sobre MI servicio.
  usarEvento('pedido', ({ pedidoId, tipo }) => {
    if (servicio.datos?.id !== pedidoId) return
    const texto = {
      en_camino: 'El negocio confirmó la recolección. Ve a entregar.',
      cancelado: 'El negocio canceló este pedido. Ya estás libre.',
      reasignado: 'El negocio reasignó el pedido por retraso.',
      reintento_entrega: 'El negocio pide reintentar la entrega.',
      devuelto: 'El negocio confirmó la devolución. Servicio cerrado.'
    }[tipo]
    if (texto) avisar(texto, ['cancelado', 'reasignado'].includes(tipo) ? 'error' : 'exito')
  })
  const ubicacion = usarUbicacion(r.disponible || conServicio, { mantenerPantalla: conServicio })
  const [ejecutar, ocupado] = usarAccion()
  const puedeActivarse = r.estado_verificacion === 'aprobado' && usuario.telefono_verificado && usuario.suscripcion?.vigente

  const alternar = () => ejecutar(async () => {
    await patch('/repartidor/disponibilidad', { disponible: !r.disponible })
    await recargar()
  }, { exito: r.disponible ? 'Ya no recibirás pedidos' : 'Listo: recibirás pedidos cercanos' })

  return (
    <ContextoServicio.Provider value={{ servicio, ubicacion }}>
      <div className="app-movil">
        <header className="app-cabeza">
          <div className="fila" style={{ gap: '0.5rem' }}>
            <Logo tam={30} />
            <div className="pila-s" style={{ gap: 0 }}>
              <span className="marca-nombre" style={{ color: '#fff', fontSize: '1rem' }}>{r.nombre}</span>
              <EnVivo claro />
            </div>
          </div>
          {puedeActivarse && (
            <button type="button" className="interruptor" role="switch" aria-checked={Boolean(r.disponible)} disabled={ocupado} onClick={alternar}>
              <span className="interruptor-bola" aria-hidden="true" />
              {r.disponible ? 'Disponible' : 'Desconectado'}
            </button>
          )}
        </header>
        <main className="app-contenido" id="contenido">
          {(r.disponible || conServicio) && ubicacion.permiso === 'denegado' && (
            <Aviso tipo="error">Sin permiso de ubicación no puedes recibir pedidos. Actívalo en la configuración del navegador para este sitio.</Aviso>
          )}
          {(r.disponible || conServicio) && ubicacion.error && <Aviso tipo="alerta">{ubicacion.error}</Aviso>}
          <Outlet />
        </main>
        <nav className="pestanas" aria-label="Secciones">
          <NavLink to="/repartidor" end><Home size={22} aria-hidden="true" />Inicio</NavLink>
          <NavLink to="/repartidor/historial"><History size={22} aria-hidden="true" />Historial</NavLink>
          <NavLink to="/repartidor/ganancias"><Wallet size={22} aria-hidden="true" />Ganancias</NavLink>
          <NavLink to="/repartidor/cuenta"><User size={22} aria-hidden="true" />Cuenta</NavLink>
        </nav>
      </div>
    </ContextoServicio.Provider>
  )
}

export default function RutasRepartidor() {
  return (
    <Routes>
      <Route element={<LayoutRepartidor />}>
        <Route index element={<Inicio />} />
        <Route path="historial" element={<Historial />} />
        <Route path="ganancias" element={<Ganancias />} />
        <Route path="cuenta" element={<Cuenta />} />
      </Route>
    </Routes>
  )
}
