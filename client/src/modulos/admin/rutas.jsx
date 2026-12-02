import { Route, Routes } from 'react-router'
import { Activity, AlertOctagon, BadgeCheck, CreditCard, Package, ScrollText, SlidersHorizontal, Users } from 'lucide-react'
import LayoutConsola from '../../app/LayoutConsola.jsx'
import Resumen from './Resumen.jsx'
import { Usuarios, DetalleUsuario } from './Usuarios.jsx'
import Verificaciones from './Verificaciones.jsx'
import { Pedidos, DetallePedidoAdmin } from './Pedidos.jsx'
import Incidencias from './Incidencias.jsx'
import Suscripciones from './Suscripciones.jsx'
import Parametros from './Parametros.jsx'
import Auditoria from './Auditoria.jsx'

const enlaces = [
  { a: '/admin', texto: 'Resumen', icono: Activity, exacto: true },
  { a: '/admin/pedidos', texto: 'Pedidos', icono: Package },
  { a: '/admin/incidencias', texto: 'Incidencias', icono: AlertOctagon },
  { a: '/admin/verificaciones', texto: 'Verificaciones', icono: BadgeCheck },
  { a: '/admin/usuarios', texto: 'Usuarios', icono: Users },
  { a: '/admin/suscripciones', texto: 'Suscripciones', icono: CreditCard },
  { a: '/admin/parametros', texto: 'Parámetros', icono: SlidersHorizontal },
  { a: '/admin/auditoria', texto: 'Auditoría', icono: ScrollText }
]

export default function RutasAdmin() {
  return (
    <Routes>
      <Route element={<LayoutConsola enlaces={enlaces} subtitulo="Administración" inicio="/admin" />}>
        <Route index element={<Resumen />} />
        <Route path="pedidos" element={<Pedidos />} />
        <Route path="pedidos/:id" element={<DetallePedidoAdmin />} />
        <Route path="incidencias" element={<Incidencias />} />
        <Route path="verificaciones" element={<Verificaciones />} />
        <Route path="usuarios" element={<Usuarios />} />
        <Route path="usuarios/:id" element={<DetalleUsuario />} />
        <Route path="suscripciones" element={<Suscripciones />} />
        <Route path="parametros" element={<Parametros />} />
        <Route path="auditoria" element={<Auditoria />} />
      </Route>
    </Routes>
  )
}
