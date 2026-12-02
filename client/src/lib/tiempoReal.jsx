import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import { WifiOff } from 'lucide-react'
import { useSesion } from './sesion.jsx'

// Conexión de tiempo real. El servidor solo manda AVISOS ("el pedido 12 cambió");
// las pantallas vuelven a pedir los datos a la API, que es la que comprueba permisos.
const Contexto = createContext({ socket: null, conectado: false, enLinea: true })

export function ProveedorTiempoReal({ children }) {
  const { usuario } = useSesion()
  // Una conexión por identidad: al entrar o salir de la cuenta se vuelve a conectar con la cookie nueva.
  const identidad = usuario === undefined ? null : (usuario?.id ?? 'anonimo')
  const [socket, setSocket] = useState(null)
  const [conectado, setConectado] = useState(false)
  const [enLinea, setEnLinea] = useState(navigator.onLine)

  useEffect(() => {
    if (identidad === null) return
    const s = io({ withCredentials: true, reconnectionDelayMax: 10_000 })
    s.on('connect', () => setConectado(true))
    s.on('disconnect', () => setConectado(false))
    setSocket(s)
    return () => {
      s.close()
      setSocket(null)
      setConectado(false)
    }
  }, [identidad])

  // Al perder la red, el socket podría tardar ~45 s en notarlo (latido). Se reacciona al evento del
  // navegador para que el indicador sea honesto al instante, y se reconecta en cuanto vuelve la red.
  useEffect(() => {
    const on = () => { setEnLinea(true); if (socket && !socket.connected) socket.connect() }
    const off = () => { setEnLinea(false); socket?.disconnect(); setConectado(false) }
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [socket])

  return (
    <Contexto.Provider value={{ socket, conectado, enLinea }}>
      {children}
      {!enLinea && (
        <div className="sin-red" role="status">
          <WifiOff size={18} aria-hidden="true" /> Sin conexión. Lo que ves puede no estar actualizado; seguimos intentando.
        </div>
      )}
    </Contexto.Provider>
  )
}

export const useTiempoReal = () => useContext(Contexto)

// Escucha un evento del servidor mientras el componente está montado.
export function usarEvento(evento, manejador) {
  const { socket } = useContext(Contexto)
  const ref = useRef(manejador)
  ref.current = manejador
  useEffect(() => {
    if (!socket || !evento) return
    const h = (datos) => ref.current(datos)
    socket.on(evento, h)
    return () => socket.off(evento, h)
  }, [socket, evento])
}

// Indicador discreto del estado de la conexión.
export function EnVivo({ claro = false }) {
  const { conectado } = useTiempoReal()
  return (
    <span className={`en-vivo${claro ? ' en-vivo-claro' : ''}`} data-conectado={conectado} role="status">
      {conectado ? 'Online' : 'Reconectando…'}
    </span>
  )
}
