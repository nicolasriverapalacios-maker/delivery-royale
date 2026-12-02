import { useEffect, useRef, useState } from 'react'
import { post } from '../../lib/api.js'

const CADA_MS = 15_000     // envío como máximo cada 15 s…
const DISTANCIA_M = 50     // …o antes si se movió más de 50 m

function metros(a, b) {
  const r = (g) => (g * Math.PI) / 180
  const x = r(b.lng - a.lng) * Math.cos(r((a.lat + b.lat) / 2))
  const y = r(b.lat - a.lat)
  return Math.sqrt(x * x + y * y) * 6371000
}

// Comparte la ubicación del repartidor mientras está disponible o tiene un servicio.
// Límite de la web: si el navegador se cierra o el teléfono suspende la página, deja de enviarse.
// El servidor lo sabe porque guarda la hora de cada punto y no ofrece pedidos con ubicaciones viejas.
export function usarUbicacion(activa, { mantenerPantalla = false } = {}) {
  const [estado, setEstado] = useState({ permiso: 'pendiente', ultimoEnvio: null, error: null })
  const ultimo = useRef(null)   // { lat, lng, t }
  const pendiente = useRef(null)

  useEffect(() => {
    if (!activa) return
    if (!navigator.geolocation) {
      setEstado((e) => ({ ...e, permiso: 'no_disponible' }))
      return
    }
    let vivo = true

    async function enviar(punto) {
      try {
        await post('/repartidor/ubicacion', { lat: punto.lat, lng: punto.lng, precision_m: punto.precision, registrada_en: new Date(punto.t).toISOString() })
        ultimo.current = punto
        pendiente.current = null
        if (vivo) setEstado((e) => ({ ...e, ultimoEnvio: Date.now(), error: null }))
      } catch (err) {
        pendiente.current = punto   // se reintenta con el siguiente punto o al reconectar
        if (vivo) setEstado((e) => ({ ...e, error: err.estado === 0 ? 'Sin conexión: tu ubicación se enviará al reconectar.' : err.message }))
      }
    }

    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const punto = { lat: Number(pos.coords.latitude.toFixed(6)), lng: Number(pos.coords.longitude.toFixed(6)), precision: Math.round(pos.coords.accuracy), t: pos.timestamp }
        setEstado((e) => (e.permiso === 'concedido' ? e : { ...e, permiso: 'concedido' }))
        const u = ultimo.current
        if (!u || punto.t - u.t >= CADA_MS || metros(u, punto) >= DISTANCIA_M) enviar(punto)
        else pendiente.current = punto
      },
      (err) => setEstado((e) => ({ ...e, permiso: err.code === err.PERMISSION_DENIED ? 'denegado' : e.permiso, error: err.code === err.PERMISSION_DENIED ? null : 'No se pudo obtener tu ubicación. Revisa el GPS.' })),
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 }
    )
    // Latido: aunque no se mueva, envía cada 15 s para que su ubicación siga "reciente".
    const latido = setInterval(() => {
      const p = pendiente.current ?? (ultimo.current && { ...ultimo.current, t: Date.now() })
      if (p && document.visibilityState === 'visible') enviar({ ...p, t: Date.now() })
    }, CADA_MS)
    const alConectar = () => pendiente.current && enviar({ ...pendiente.current, t: Date.now() })
    window.addEventListener('online', alConectar)

    return () => {
      vivo = false
      navigator.geolocation.clearWatch(id)
      clearInterval(latido)
      window.removeEventListener('online', alConectar)
    }
  }, [activa])

  // Durante un servicio se pide que la pantalla no se apague (Wake Lock API, si el navegador la tiene).
  useEffect(() => {
    if (!activa || !mantenerPantalla || !('wakeLock' in navigator)) return
    let candado = null
    const pedir = () => navigator.wakeLock.request('screen').then((c) => { candado = c }).catch(() => {})
    pedir()
    const alVolver = () => document.visibilityState === 'visible' && pedir()
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      document.removeEventListener('visibilitychange', alVolver)
      candado?.release().catch(() => {})
    }
  }, [activa, mantenerPantalla])

  return estado
}
