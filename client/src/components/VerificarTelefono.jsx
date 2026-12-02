import { useState } from 'react'
import { Smartphone } from 'lucide-react'
import { post } from '../lib/api.js'
import { useSesion } from '../lib/sesion.jsx'
import { usarAccion } from './avisos.jsx'
import { Aviso, Boton } from './ui.jsx'
import { PinEntrada } from './Pin.jsx'

// Verificación del teléfono con un código de 6 dígitos por SMS.
export default function VerificarTelefono() {
  const { usuario, recargar } = useSesion()
  const [enviado, setEnviado] = useState(false)
  const [error, setError] = useState(null)
  const [sinSms, setSinSms] = useState(false)
  const [ejecutar, ocupado] = usarAccion()

  if (usuario.telefono_verificado) return null

  return (
    <div className="panel pila">
      <div className="fila">
        <Smartphone aria-hidden="true" />
        <div>
          <h3>Verifica tu teléfono</h3>
          <p className="suave chico">Es obligatorio para publicar o aceptar pedidos. Enviaremos un código a {usuario.telefono}.</p>
        </div>
      </div>
      {sinSms ? (
        <Aviso tipo="info">
          Por ahora la verificación es por llamada: el equipo de Delivery Royale te llamará a {usuario.telefono} para confirmarlo.
        </Aviso>
      ) : !enviado ? (
        <Boton cargando={ocupado} onClick={() => ejecutar(async () => { await post('/auth/telefono/enviar'); setEnviado(true) },
          { alError: (e) => (e.codigo === 'SMS_NO_CONFIGURADO' ? setSinSms(true) : setError(e.message)) })}>
          Enviar código
        </Boton>
      ) : (
        <>
          {import.meta.env.DEV && (
            <Aviso tipo="alerta">Modo desarrollo: el código aparece en la terminal del servidor, no llega un SMS real.</Aviso>
          )}
          <PinEntrada etiqueta="Código de verificación" textoBoton="Verificar teléfono" ocupado={ocupado} error={error}
            alConfirmar={(codigo) => ejecutar(async () => {
              await post('/auth/telefono/verificar', { codigo })
              await recargar()
              return true
            }, { exito: 'Teléfono verificado', alError: (e) => setError(e.message) })} />
          <Boton variante="fantasma" tam="chico" onClick={() => ejecutar(() => post('/auth/telefono/enviar'), { exito: 'Código reenviado' })}>
            Reenviar código
          </Boton>
        </>
      )}
    </div>
  )
}
