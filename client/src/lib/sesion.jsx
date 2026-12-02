import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { get, post, alPerderSesion } from './api.js'

const Contexto = createContext(null)

export function ProveedorSesion({ children }) {
  const [usuario, setUsuario] = useState(undefined) // undefined = cargando, null = sin sesión

  const recargar = useCallback(async () => {
    try {
      setUsuario(await get('/auth/yo'))
    } catch {
      setUsuario(null)
    }
  }, [])

  useEffect(() => {
    recargar()
    return alPerderSesion(() => setUsuario(null))
  }, [recargar])

  const valor = useMemo(() => ({
    usuario,
    cargando: usuario === undefined,
    recargar,
    entrar: async (email, password) => {
      const u = await post('/auth/login', { email, password })
      setUsuario(u)
      return u
    },
    registrar: async (datos) => {
      const u = await post('/auth/registro', datos)
      setUsuario(u)
      return u
    },
    salir: async () => {
      await post('/auth/logout').catch(() => {})
      setUsuario(null)
    }
  }), [usuario, recargar])

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>
}

export const useSesion = () => useContext(Contexto)

export const inicioPorRol = { negocio: '/negocio', repartidor: '/repartidor', admin: '/admin' }
