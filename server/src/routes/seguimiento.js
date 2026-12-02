import { Router } from 'express'
import { z } from 'zod'
import { esquemas as e } from '../lib/esquemas.js'
import { validar } from '../middleware/validar.js'
import { limiteSeguimiento } from '../middleware/limites.js'
import { resolverToken, vistaPublica } from '../services/seguimiento.js'
import { crearIncidencia, TIPOS_INCIDENCIA_CLIENTE } from '../services/incidencias.js'

// Módulo del CLIENTE: sin cuenta, solo con el enlace privado y temporal que le compartió el negocio.
export const seguimiento = Router()
seguimiento.use(limiteSeguimiento)

seguimiento.get('/:token', async (req, res) => {
  res.set('Cache-Control', 'no-store')
  res.set('Referrer-Policy', 'no-referrer')   // el token no debe filtrarse a otros sitios
  res.json(await vistaPublica(req.params.token))
})

seguimiento.post('/:token/incidencias', validar(z.object({
  tipo: z.enum(TIPOS_INCIDENCIA_CLIENTE),
  descripcion: e.texto(1000, 5)
})), async (req, res) => {
  const pedidoId = await resolverToken(req.params.token)
  const r = await crearIncidencia({ pedidoId, reportadoPorTipo: 'cliente', ...req.datos })
  res.status(201).json(r)
})
