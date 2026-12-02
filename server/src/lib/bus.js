import { EventEmitter } from 'node:events'

// Bus interno de eventos de dominio. Los servicios publican aquí DESPUÉS de confirmar
// la transacción; la capa de tiempo real (Socket.IO, Fase 4) se suscribe a estos eventos.
export const bus = new EventEmitter()
bus.setMaxListeners(50)

export function publicar(tipo, datos) {
  setImmediate(() => bus.emit(tipo, datos))
}
