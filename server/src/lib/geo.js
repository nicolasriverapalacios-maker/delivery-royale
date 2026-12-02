const RADIO_TIERRA_M = 6371008.8

// Distancia en metros entre dos puntos (fórmula del haversine).
export function distanciaM(lat1, lng1, lat2, lng2) {
  const rad = (g) => (g * Math.PI) / 180
  const dLat = rad(lat2 - lat1)
  const dLng = rad(lng2 - lng1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * RADIO_TIERRA_M * Math.asin(Math.sqrt(a))
}

// Caja aproximada alrededor de un punto, para filtrar con índice antes de calcular distancias.
export function caja(lat, lng, radioKm) {
  const dLat = radioKm / 111.32
  const dLng = radioKm / (111.32 * Math.max(Math.cos((lat * Math.PI) / 180), 0.01))
  return { latMin: lat - dLat, latMax: lat + dLat, lngMin: lng - dLng, lngMax: lng + dLng }
}

// Velocidades promedio urbanas (km/h) para una ETA aproximada.
const VELOCIDAD = { bicicleta: 14, motocicleta: 25, automovil: 22, a_pie: 5 }

// 1.3 = factor aproximado de recorrido por calles frente a línea recta.
export function etaMinutos(metros, tipoVehiculo = 'motocicleta') {
  const kmh = VELOCIDAD[tipoVehiculo] ?? 20
  return Math.max(1, Math.round(((metros * 1.3) / 1000 / kmh) * 60))
}
