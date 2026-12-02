import { useCallback, useEffect, useRef, useState } from 'react'
import { get } from './api.js'
import { useTiempoReal } from './tiempoReal.jsx'

const RESPALDO_MS = 30_000

/**
 * Carga datos de la API y los mantiene al día.
 * - eventos: avisos del servidor que provocan una recarga (p. ej. ['pedido', 'ubicacion']).
 * - filtro(aviso): decide si un aviso aplica a esta pantalla.
 * - intervalo: consulta periódica mientras NO hay conexión en tiempo real. Con conexión,
 *   se consulta solo cada 30 s como respaldo (por si se perdió algún aviso).
 */
export function usarDatos(ruta, { intervalo = 0, activo = true, eventos = [], filtro } = {}) {
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState(null)
  const [cargando, setCargando] = useState(Boolean(ruta && activo))
  const controlador = useRef(null)
  const { socket, conectado } = useTiempoReal()
  const filtroRef = useRef(filtro)
  filtroRef.current = filtro

  const cargar = useCallback(async ({ silencioso = false } = {}) => {
    if (!ruta || !activo) return
    controlador.current?.abort()
    const c = new AbortController()
    controlador.current = c
    if (!silencioso) setCargando(true)
    try {
      const d = await get(ruta, { senal: c.signal })
      setDatos(d)
      setError(null)
    } catch (e) {
      if (e.name !== 'AbortError') setError(e)
    } finally {
      if (controlador.current === c) setCargando(false)
    }
  }, [ruta, activo])

  useEffect(() => {
    cargar()
    return () => controlador.current?.abort()
  }, [cargar])

  // Recarga con cada aviso relevante del servidor.
  const claveEventos = eventos.join(',')
  useEffect(() => {
    if (!socket || !activo || !claveEventos) return
    const nombres = claveEventos.split(',')
    const h = (aviso) => { if (!filtroRef.current || filtroRef.current(aviso)) cargar({ silencioso: true }) }
    nombres.forEach((n) => socket.on(n, h))
    return () => nombres.forEach((n) => socket.off(n, h))
  }, [socket, activo, claveEventos, cargar])

  // Al reconectar se recarga: pudo haberse perdido algún aviso mientras no había conexión.
  const conectadoAntes = useRef(conectado)
  useEffect(() => {
    if (conectado && !conectadoAntes.current) cargar({ silencioso: true })
    conectadoAntes.current = conectado
  }, [conectado, cargar])

  const periodo = intervalo ? (conectado && claveEventos ? Math.max(intervalo, RESPALDO_MS) : intervalo) : 0
  useEffect(() => {
    if (!periodo || !activo) return
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') cargar({ silencioso: true })
    }, periodo)
    const alVolver = () => document.visibilityState === 'visible' && cargar({ silencioso: true })
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [periodo, activo, cargar])

  return { datos, error, cargando, recargar: cargar, setDatos }
}
