import { createContext, useCallback, useContext, useState } from 'react'
import { CheckCircle2, Info, XCircle, X } from 'lucide-react'

const Contexto = createContext(null)
let siguiente = 1

export function ProveedorAvisos({ children }) {
  const [lista, setLista] = useState([])
  const quitar = useCallback((id) => setLista((l) => l.filter((t) => t.id !== id)), [])
  const avisar = useCallback((texto, tipo = 'info') => {
    const id = siguiente++
    setLista((l) => [...l.slice(-3), { id, texto, tipo }])
    setTimeout(() => quitar(id), tipo === 'error' ? 7000 : 4500)
  }, [quitar])

  return (
    <Contexto.Provider value={avisar}>
      {children}
      <div className="toasts" aria-live="polite">
        {lista.map((t) => {
          const Icono = t.tipo === 'error' ? XCircle : t.tipo === 'exito' ? CheckCircle2 : Info
          return (
            <div key={t.id} className={`toast toast-${t.tipo}`} role={t.tipo === 'error' ? 'alert' : 'status'}>
              <Icono size={18} aria-hidden="true" style={{ flex: 'none', marginTop: 2 }} />
              <span style={{ flex: 1 }}>{t.texto}</span>
              <button type="button" onClick={() => quitar(t.id)} aria-label="Cerrar aviso"
                style={{ background: 'none', border: 0, color: 'inherit', cursor: 'pointer', padding: 0 }}>
                <X size={16} />
              </button>
            </div>
          )
        })}
      </div>
    </Contexto.Provider>
  )
}

export const useAvisos = () => useContext(Contexto)

// Ejecuta una acción con estado de carga y aviso de error/éxito.
export function usarAccion() {
  const avisar = useAvisos()
  const [ocupado, setOcupado] = useState(false)
  const ejecutar = useCallback(async (fn, { exito, alError } = {}) => {
    setOcupado(true)
    try {
      const r = await fn()
      if (exito) avisar(exito, 'exito')
      return r
    } catch (e) {
      if (alError) alError(e)
      else avisar(e.message, 'error')
      return undefined
    } finally {
      setOcupado(false)
    }
  }, [avisar])
  return [ejecutar, ocupado]
}
