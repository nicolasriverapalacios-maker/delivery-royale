import { useState } from 'react'
import { LocateFixed, Search } from 'lucide-react'
import Mapa from './Mapa.jsx'
import { Boton, Campo } from './ui.jsx'

// Búsqueda de direcciones con Nominatim (OpenStreetMap). Solo se consulta cuando la persona pulsa
// "Buscar en el mapa", respetando su política de uso. Para producción hace falta un proveedor comercial.
async function geocodificar(texto) {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=mx&q=${encodeURIComponent(texto)}`
  const r = await fetch(url, { headers: { Accept: 'application/json' } })
  if (!r.ok) throw new Error('No se pudo buscar la dirección')
  const [primero] = await r.json()
  return primero ? { lat: Number(Number(primero.lat).toFixed(6)), lng: Number(Number(primero.lon).toFixed(6)) } : null
}

/** valor: { direccion, referencias, lat, lng } */
export default function SelectorLugar({ titulo, valor, alCambiar, errores = {}, tipoMarcador = 'entrega' }) {
  const [buscando, setBuscando] = useState(false)
  const [nota, setNota] = useState(null)
  const cambiar = (parcial) => alCambiar({ ...valor, ...parcial })
  const tienePunto = Number.isFinite(valor.lat) && Number.isFinite(valor.lng)

  async function buscar() {
    if (!valor.direccion?.trim()) return setNota('Escribe la dirección primero.')
    setBuscando(true)
    setNota(null)
    try {
      const p = await geocodificar(valor.direccion)
      if (p) {
        cambiar(p)
        setNota('Revisa que el punto sea correcto; puedes tocar el mapa para ajustarlo.')
      } else setNota('No encontramos esa dirección. Toca el mapa para marcar el punto.')
    } catch {
      setNota('La búsqueda no está disponible. Toca el mapa para marcar el punto.')
    } finally {
      setBuscando(false)
    }
  }

  function miUbicacion() {
    if (!navigator.geolocation) return setNota('Este navegador no permite obtener la ubicación.')
    navigator.geolocation.getCurrentPosition(
      (pos) => cambiar({ lat: Number(pos.coords.latitude.toFixed(6)), lng: Number(pos.coords.longitude.toFixed(6)) }),
      () => setNota('No se pudo obtener tu ubicación. Revisa el permiso del navegador.'),
      { enableHighAccuracy: true, timeout: 10000 })
  }

  return (
    <fieldset className="pila" style={{ border: 0, padding: 0, margin: 0 }}>
      {titulo && <legend className="campo-etiqueta" style={{ fontSize: 'var(--t-m)', marginBottom: '0.5rem' }}>{titulo}</legend>}
      <Campo etiqueta="Dirección" value={valor.direccion ?? ''} onChange={(e) => cambiar({ direccion: e.target.value })}
        placeholder="Calle, número y colonia" error={errores.direccion} maxLength={255} required />
      <Campo etiqueta="Referencias" ayuda="Lo que ayude a encontrar el lugar: color de la casa, entre qué calles…"
        value={valor.referencias ?? ''} onChange={(e) => cambiar({ referencias: e.target.value })} maxLength={255} />
      <div className="fila">
        <Boton variante="secundario" tam="chico" onClick={buscar} cargando={buscando}><Search size={16} /> Buscar en el mapa</Boton>
        <Boton variante="fantasma" tam="chico" onClick={miUbicacion}><LocateFixed size={16} /> Usar mi ubicación</Boton>
      </div>
      <Mapa etiqueta={`Mapa para elegir: ${titulo ?? 'ubicación'}`}
        puntos={tienePunto ? [{ id: 'elegido', tipo: tipoMarcador, lat: valor.lat, lng: valor.lng }] : []}
        alElegir={(lat, lng) => { cambiar({ lat, lng }); setNota(null) }} />
      {(nota || errores.punto) && <span className={errores.punto ? 'campo-error' : 'campo-ayuda'}>{errores.punto ?? nota}</span>}
      {!tienePunto && !nota && !errores.punto && <span className="campo-ayuda">Toca el mapa para marcar el punto exacto.</span>}
    </fieldset>
  )
}
