import { Link, Route, Routes } from 'react-router'
import { AlertOctagon, CreditCard, History, LayoutDashboard, Plus, Store, Wallet } from 'lucide-react'
import LayoutConsola from '../../app/LayoutConsola.jsx'
import Despacho from './Despacho.jsx'
import NuevoPedido from './NuevoPedido.jsx'
import Historial from './Historial.jsx'
import Pagos from './Pagos.jsx'
import Incidencias from './Incidencias.jsx'
import Perfil from './Perfil.jsx'
import { Encabezado } from '../../components/ui.jsx'
import { PanelSuscripcion } from '../../components/Compartidos.jsx'

const enlaces = [
  { a: '/negocio', texto: 'Pedidos activos', icono: LayoutDashboard, exacto: true },
  { a: '/negocio/historial', texto: 'Historial', icono: History },
  { a: '/negocio/pagos', texto: 'Pagos a repartidores', icono: Wallet },
  { a: '/negocio/incidencias', texto: 'Incidencias', icono: AlertOctagon },
  { a: '/negocio/suscripcion', texto: 'Suscripción', icono: CreditCard },
  { a: '/negocio/perfil', texto: 'Mi negocio', icono: Store }
]

export default function RutasNegocio() {
  return (
    <Routes>
      <Route element={<LayoutConsola enlaces={enlaces} subtitulo="Negocio" inicio="/negocio"
        accionPrincipal={<Link to="/negocio/nuevo" className="btn btn-primario btn-ancho nav-cta"><Plus size={18} /> Nueva entrega</Link>} />}>
        <Route index element={<Despacho />} />
        <Route path="pedidos/:id" element={<Despacho />} />
        <Route path="nuevo" element={<NuevoPedido />} />
        <Route path="historial" element={<Historial />} />
        <Route path="pagos" element={<Pagos />} />
        <Route path="incidencias" element={<Incidencias />} />
        <Route path="suscripcion" element={<><Encabezado titulo="Suscripción" /><PanelSuscripcion ruta="/negocio/suscripcion" /></>} />
        <Route path="perfil" element={<Perfil />} />
      </Route>
    </Routes>
  )
}
