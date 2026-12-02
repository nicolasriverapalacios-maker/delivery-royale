const dinero = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })
const fechaCorta = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' })
const soloHora = new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit' })
const relativo = new Intl.RelativeTimeFormat('es-MX', { numeric: 'auto' })

export const mxn = (n) => dinero.format(Number(n ?? 0))
export const fecha = (f) => (f ? fechaCorta.format(new Date(f)) : '—')
export const hora = (f) => (f ? soloHora.format(new Date(f)) : '—')
// Enlace para abrir la navegación en la app de mapas del teléfono.
export const enlaceNavegacion = (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
export const km = (m) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`)

export function hace(f) {
  if (!f) return '—'
  const seg = Math.round((new Date(f).getTime() - Date.now()) / 1000)
  const abs = Math.abs(seg)
  if (abs < 60) return relativo.format(seg, 'second')
  if (abs < 3600) return relativo.format(Math.round(seg / 60), 'minute')
  if (abs < 86400) return relativo.format(Math.round(seg / 3600), 'hour')
  return relativo.format(Math.round(seg / 86400), 'day')
}

// Nombres que entiende la persona usuaria (no los del sistema).
export const ESTADOS = {
  buscando: 'Buscando repartidor',
  sin_repartidor: 'Sin repartidor',
  asignado: 'Repartidor asignado',
  en_camino: 'En camino',
  entregado: 'Entregado',
  no_entregado: 'No entregado',
  devuelto: 'Devuelto al negocio',
  cancelado: 'Cancelado',
  // otros catálogos
  pendiente: 'Pendiente', reportado_pagado: 'Pago reportado', confirmado: 'Pago confirmado', disputado: 'En disputa',
  abierta: 'Abierta', en_revision: 'En revisión', resuelta: 'Resuelta', descartada: 'Descartada',
  prueba: 'Periodo de prueba', activa: 'Activa', vencida: 'Vencida', cancelada: 'Cancelada',
  incompleto: 'Perfil incompleto', aprobado: 'Verificado', rechazado: 'Rechazado',
  activo: 'Activo', suspendido: 'Suspendido'
}

export const EVENTOS = {
  creado: 'Pedido publicado',
  asignado: 'Repartidor asignado',
  en_camino: 'Paquete recolectado',
  entregado: 'Entregado',
  no_entregado: 'No se pudo entregar',
  devuelto: 'Devuelto al negocio',
  cancelado: 'Cancelado',
  sin_repartidor: 'Nadie aceptó a tiempo',
  ronda_ampliada: 'Se amplió el radio de búsqueda',
  repartidor_cancelo: 'El repartidor canceló; se busca otro',
  reasignado: 'Reasignado: el repartidor no llegó',
  relanzado: 'Búsqueda relanzada',
  reintento_entrega: 'Nuevo intento de entrega',
  pin_incorrecto: 'PIN incorrecto',
  pin_bloqueado: 'PIN bloqueado por intentos',
  pin_regenerado: 'PIN renovado por soporte',
  incidencia: 'Incidencia reportada',
  alerta_retraso: 'El repartidor no ha llegado a tiempo',
  senal_perdida: 'Sin ubicación reciente del repartidor'
}

export const INCIDENCIAS = {
  no_llego: 'El repartidor no llegó',
  paquete_danado: 'Paquete dañado',
  paquete_extraviado: 'Paquete extraviado',
  no_recibido: 'No recibí mi pedido',
  direccion_incorrecta: 'Dirección incorrecta',
  cliente_no_responde: 'El cliente no responde',
  pin_bloqueado: 'PIN bloqueado',
  cobro: 'Problema con el pago',
  conducta: 'Conducta inapropiada',
  otro: 'Otro'
}

export const VEHICULOS = { motocicleta: 'Motocicleta', bicicleta: 'Bicicleta', automovil: 'Automóvil', a_pie: 'A pie' }
