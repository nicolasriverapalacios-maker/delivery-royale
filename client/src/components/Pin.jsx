import { useId, useState } from 'react'
import { Boton } from './ui.jsx'

// Muestra un PIN en dígitos grandes (para que el repartidor o el cliente lo dicten).
export function PinDigitos({ pin, etiqueta, sobreOscuro = false }) {
  return (
    <div className={`pin${sobreOscuro ? ' pin-sobre-oscuro' : ''}`} role="img" aria-label={`${etiqueta}: ${pin.split('').join(' ')}`}>
      {pin.split('').map((d, i) => <span key={i} aria-hidden="true">{d}</span>)}
    </div>
  )
}

// Captura de un PIN de 6 dígitos con teclado numérico en móvil.
export function PinEntrada({ etiqueta, ayuda, alConfirmar, ocupado, textoBoton = 'Confirmar', error }) {
  const [valor, setValor] = useState('')
  const id = useId()
  const listo = /^\d{6}$/.test(valor)
  return (
    <form className="pila-s" onSubmit={async (e) => {
      e.preventDefault()
      if (!listo) return
      const ok = await alConfirmar(valor)
      if (ok) setValor('')
    }}>
      <label className="campo-etiqueta" htmlFor={id}>{etiqueta}</label>
      {ayuda && <span className="campo-ayuda">{ayuda}</span>}
      <input id={id} className="entrada pin-entrada" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
        pattern="\d{6}" value={valor} aria-invalid={error ? 'true' : undefined}
        onChange={(e) => setValor(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="••••••" />
      {error && <span className="campo-error" role="alert">{error}</span>}
      <Boton type="submit" tam="grande" ancho cargando={ocupado} disabled={!listo}>{textoBoton}</Boton>
    </form>
  )
}
