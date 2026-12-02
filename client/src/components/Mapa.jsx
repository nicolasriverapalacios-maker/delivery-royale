import { useEffect, useRef, useState } from 'react'
import 'maplibre-gl/dist/maplibre-gl.css'

// Mapa con MapLibre y teselas gratuitas de OpenFreeMap (uso de desarrollo; ver docs/servicios-externos.md).
const ESTILO = 'https://tiles.openfreemap.org/styles/positron'
const CENTRO_DEFECTO = [-86.8515, 21.1619]   // Cancún

let maplibre = null
// MapLibre 6 es ESM con exportaciones con nombre (sin "default"). Su worker se indica de forma
// explícita porque el pre-empaquetado de Vite rompe la ruta relativa que usa por defecto.
const cargarMapLibre = async () => {
  if (!maplibre) {
    const [mod, worker] = await Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl-worker.mjs?url')])
    maplibre = mod.Map ? mod : mod.default
    maplibre.setWorkerUrl(worker.default)
  }
  return maplibre
}

function crearMarcador(tipo, texto) {
  const el = document.createElement('div')
  el.className = `marcador marcador-${tipo}`
  el.textContent = texto ?? ''
  el.setAttribute('aria-hidden', 'true')
  return el
}

/**
 * puntos: [{ id, lat, lng, tipo: 'recoleccion'|'entrega'|'repartidor', texto }]
 * alElegir(lat, lng): si se pasa, un clic en el mapa elige un punto.
 */
export default function Mapa({ puntos = [], alElegir, alto, etiqueta = 'Mapa' }) {
  const contenedor = useRef(null)
  const mapa = useRef(null)
  const marcadores = useRef(new Map())
  const [falla, setFalla] = useState(false)
  const [listo, setListo] = useState(false)
  const alElegirRef = useRef(alElegir)
  alElegirRef.current = alElegir

  useEffect(() => {
    let cancelado = false
    cargarMapLibre().then((ml) => {
      if (cancelado || !contenedor.current) return
      const m = new ml.Map({
        container: contenedor.current, style: ESTILO, center: CENTRO_DEFECTO, zoom: 12,
        attributionControl: { compact: true }, cooperativeGestures: !alElegirRef.current
      })
      m.addControl(new ml.NavigationControl({ showCompass: false }), 'top-right')
      m.on('error', (e) => { if (String(e?.error?.message ?? '').match(/fetch|network|Failed/i)) setFalla(true) })
      m.on('click', (e) => alElegirRef.current?.(Number(e.lngLat.lat.toFixed(6)), Number(e.lngLat.lng.toFixed(6))))
      mapa.current = m
      setListo(true)   // desde aquí el mapa ya acepta clics (aunque las teselas sigan cargando)
      m.once('load', () => sincronizar())
    }).catch(() => setFalla(true))
    return () => {
      cancelado = true
      mapa.current?.remove()
      mapa.current = null
      marcadores.current.clear()
    }
  }, [])

  function sincronizar() {
    const m = mapa.current
    if (!m || !maplibre) return
    const vistos = new Set()
    const validos = puntosRef.current.filter((p) => Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)))
    for (const p of validos) {
      const clave = p.id ?? p.tipo
      vistos.add(clave)
      const lngLat = [Number(p.lng), Number(p.lat)]
      const existente = marcadores.current.get(clave)
      if (existente) existente.setLngLat(lngLat)
      else marcadores.current.set(clave, new maplibre.Marker({ element: crearMarcador(p.tipo, p.texto) }).setLngLat(lngLat).addTo(m))
    }
    for (const [clave, mk] of marcadores.current) if (!vistos.has(clave)) { mk.remove(); marcadores.current.delete(clave) }
    if (validos.length === 1) m.easeTo({ center: [Number(validos[0].lng), Number(validos[0].lat)], zoom: Math.max(m.getZoom(), 14), duration: 400 })
    else if (validos.length > 1) {
      const b = new maplibre.LngLatBounds()
      validos.forEach((p) => b.extend([Number(p.lng), Number(p.lat)]))
      m.fitBounds(b, { padding: 50, maxZoom: 15, duration: 400 })
    }
  }

  const puntosRef = useRef(puntos)
  puntosRef.current = puntos
  const firma = puntos.map((p) => `${p.id ?? p.tipo}:${p.lat},${p.lng}`).join('|')
  useEffect(() => { if (mapa.current?.loaded()) sincronizar() }, [firma]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`mapa${alto ? ' mapa-alto' : ''}`} role="region" aria-label={etiqueta} aria-busy={!listo} data-listo={listo}>
      <div ref={contenedor} style={{ position: 'absolute', inset: 0 }} />
      {falla && <div className="mapa-sin">No se pudo cargar el mapa. Revisa tu conexión; las direcciones siguen disponibles en texto.</div>}
    </div>
  )
}
