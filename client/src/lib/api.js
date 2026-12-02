// Cliente HTTP de la API. Siempre manda la cookie de sesión y la cabecera anti-CSRF.
export class ErrorApi extends Error {
  constructor(estado, cuerpo) {
    super(cuerpo?.error || mensajePorEstado(estado))
    this.estado = estado
    this.codigo = cuerpo?.codigo
    this.detalles = cuerpo?.detalles
  }
}

function mensajePorEstado(estado) {
  if (estado === 0) return 'Sin conexión. Revisa tu internet e inténtalo de nuevo.'
  if (estado === 429) return 'Demasiados intentos. Espera unos minutos.'
  if (estado >= 500) return 'El servidor tuvo un problema. Inténtalo de nuevo.'
  return 'No se pudo completar la acción.'
}

// Notifica a la app cuando la sesión caduca, para regresar al inicio de sesión.
const oyentesSesion = new Set()
export const alPerderSesion = (fn) => (oyentesSesion.add(fn), () => oyentesSesion.delete(fn))

export async function api(ruta, { metodo = 'GET', cuerpo, idempotencia, senal } = {}) {
  const cabeceras = { Accept: 'application/json' }
  if (metodo !== 'GET') cabeceras['x-dr-csrf'] = '1'
  if (idempotencia) cabeceras['Idempotency-Key'] = idempotencia
  let body
  if (cuerpo instanceof FormData) body = cuerpo
  else if (cuerpo !== undefined) {
    cabeceras['Content-Type'] = 'application/json'
    body = JSON.stringify(cuerpo)
  }

  let res
  try {
    res = await fetch(`/api${ruta}`, { method: metodo, headers: cabeceras, body, credentials: 'same-origin', signal: senal })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new ErrorApi(0)
  }
  const datos = res.status === 204 ? null : await res.json().catch(() => null)
  if (!res.ok) {
    if (res.status === 401 && !ruta.startsWith('/auth/login')) oyentesSesion.forEach((fn) => fn())
    throw new ErrorApi(res.status, datos)
  }
  return datos
}

export const get = (ruta, op) => api(ruta, op)
export const post = (ruta, cuerpo, op) => api(ruta, { ...op, metodo: 'POST', cuerpo })
export const put = (ruta, cuerpo, op) => api(ruta, { ...op, metodo: 'PUT', cuerpo })
export const patch = (ruta, cuerpo, op) => api(ruta, { ...op, metodo: 'PATCH', cuerpo })

// Clave única por intento de acción (para reintentos seguros).
export const nuevaClave = () => crypto.randomUUID()
