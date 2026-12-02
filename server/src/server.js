import http from 'node:http'
import { crearApp } from './app.js'
import { env } from './config/env.js'
import { iniciarWorkers } from './workers/rondas.js'
import { iniciarTiempoReal } from './realtime/socket.js'

const servidor = http.createServer(crearApp())
iniciarTiempoReal(servidor)

servidor.listen(env.port, () => {
  console.log(`Delivery Royale API en http://localhost:${env.port}/api/salud`)
  if (env.workerActivo) iniciarWorkers()
  if (env.smsProveedor === 'consola') console.log('Aviso: SMS en modo consola (solo desarrollo). Los códigos se imprimen aquí.')
})
