// Datos de PRUEBA para desarrollo local. Todo lo que crea está marcado con "PRUEBA" y usa el dominio .test.
// Uso: npm run db:seed
//
// Cuentas que crea (contraseña: la variable SEED_PASSWORD de .env, o "Prueba-Royale-2026" si no existe):
//   admin.prueba@deliveryroyale.test        administrador
//   negocio.prueba@deliveryroyale.test      negocio "PRUEBA · Taquería La Royale" (centro de Cancún)
//   repartidor1.prueba@deliveryroyale.test  repartidor aprobado, moto, a ~1 km
//   repartidor2.prueba@deliveryroyale.test  repartidor aprobado, bici, a ~3 km
//   repartidor3.prueba@deliveryroyale.test  repartidor aprobado, auto, a ~7 km
//   repartidor4.prueba@deliveryroyale.test  repartidor SIN verificar (para probar el flujo de documentos)
// Las suscripciones quedan en periodo de PRUEBA; no se registra ningún pago.
import bcrypt from 'bcryptjs'
import { pool, transaccion } from '../../server/src/db/pool.js'
import { env } from '../../server/src/config/env.js'
import { crearPrueba } from '../../server/src/services/suscripciones.js'

if (env.produccion) {
  console.error('Las semillas de prueba no se ejecutan en producción.')
  process.exit(1)
}

const PASSWORD = process.env.SEED_PASSWORD || 'Prueba-Royale-2026'
const BASE = { lat: 21.161908, lng: -86.851528 }   // Cancún centro (referencia)

const repartidores = [
  { n: 1, nombre: 'PRUEBA Ana', tipo: 'motocicleta', placa: 'PRB-001', dLat: 0.009, dLng: 0, aprobado: true },
  { n: 2, nombre: 'PRUEBA Luis', tipo: 'bicicleta', placa: null, dLat: 0, dLng: 0.029, aprobado: true },
  { n: 3, nombre: 'PRUEBA Sofía', tipo: 'automovil', placa: 'PRB-003', dLat: -0.063, dLng: 0, aprobado: true },
  { n: 4, nombre: 'PRUEBA Diego', tipo: 'motocicleta', placa: 'PRB-004', dLat: 0.004, dLng: 0.004, aprobado: false }
]

async function existe(email) {
  const [f] = await pool.execute('SELECT id FROM usuarios WHERE email = ?', [email])
  return f[0]?.id
}

try {
  const hash = await bcrypt.hash(PASSWORD, 12)
  let creados = 0

  if (!(await existe('admin.prueba@deliveryroyale.test'))) {
    await pool.execute(`INSERT INTO usuarios (email, password_hash, rol, telefono_verificado_en) VALUES (?, ?, 'admin', UTC_TIMESTAMP(3))`,
      ['admin.prueba@deliveryroyale.test', hash])
    creados++
  }

  if (!(await existe('negocio.prueba@deliveryroyale.test'))) {
    await transaccion(async (conn) => {
      const [u] = await conn.execute(
        `INSERT INTO usuarios (email, telefono, password_hash, rol, telefono_verificado_en) VALUES (?, ?, ?, 'negocio', UTC_TIMESTAMP(3))`,
        ['negocio.prueba@deliveryroyale.test', '+529980000100', hash])
      await conn.execute(
        `INSERT INTO negocios (usuario_id, nombre, giro, telefono_contacto, direccion, referencias, lat, lng)
         VALUES (?, 'PRUEBA · Taquería La Royale', 'Restaurante', '+529980000100', 'Av. Tulum 100, Centro (PRUEBA)', 'Local verde junto a la farmacia', ?, ?)`,
        [u.insertId, BASE.lat, BASE.lng])
      await crearPrueba(conn, u.insertId, 'negocio')
    })
    creados++
  }

  for (const r of repartidores) {
    const email = `repartidor${r.n}.prueba@deliveryroyale.test`
    if (await existe(email)) continue
    await transaccion(async (conn) => {
      const [u] = await conn.execute(
        `INSERT INTO usuarios (email, telefono, password_hash, rol, telefono_verificado_en) VALUES (?, ?, ?, 'repartidor', UTC_TIMESTAMP(3))`,
        [email, `+52998000020${r.n}`, hash])
      const [rep] = await conn.execute(
        `INSERT INTO repartidores (usuario_id, nombre, apellidos, estado_verificacion, lat, lng, ubicacion_en)
         VALUES (?, ?, 'Repartidor de prueba', ?, ?, ?, UTC_TIMESTAMP(3))`,
        [u.insertId, r.nombre, r.aprobado ? 'aprobado' : 'incompleto', BASE.lat + r.dLat, BASE.lng + r.dLng])
      await conn.execute('INSERT INTO vehiculos (repartidor_id, tipo, marca_modelo, color, placa) VALUES (?, ?, ?, ?, ?)',
        [rep.insertId, r.tipo, 'PRUEBA', 'Negro', r.placa])
      await crearPrueba(conn, u.insertId, 'repartidor')
    })
    creados++
  }

  console.log(creados ? `${creados} cuenta(s) de PRUEBA creadas. Ver database/seeds/dev.js para los correos.` : 'Las cuentas de PRUEBA ya existían.')
} catch (error) {
  console.error('Error en semillas:', error.message)
  process.exitCode = 1
} finally {
  await pool.end()
}
