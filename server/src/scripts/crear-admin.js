// Crea una cuenta de administrador. No existe registro público de administradores.
// Uso:  npm run crear-admin -- correo@dominio.com
// La contraseña se pide en la terminal (mínimo 12 caracteres) y nunca se muestra ni se guarda en texto plano.
import { createInterface } from 'node:readline'
import bcrypt from 'bcryptjs'
import { pool } from '../db/pool.js'
import { auditar } from '../services/auditoria.js'

const email = String(process.argv[2] ?? '').trim().toLowerCase()
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error('Uso: npm run crear-admin -- correo@dominio.com')
  process.exit(1)
}

function preguntarOculto(texto) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    rl._writeToOutput = (s) => rl.output.write(s.includes(texto) ? s : '')   // no muestra lo que se escribe
    rl.question(texto, (r) => {
      rl.close()
      process.stdout.write('\n')
      resolve(r)
    })
  })
}

try {
  const pass = await preguntarOculto('Contraseña del administrador: ')
  if (pass.length < 12) throw new Error('La contraseña debe tener al menos 12 caracteres')
  const confirmacion = await preguntarOculto('Repite la contraseña: ')
  if (pass !== confirmacion) throw new Error('Las contraseñas no coinciden')
  const [r] = await pool.execute(
    `INSERT INTO usuarios (email, password_hash, rol, telefono_verificado_en) VALUES (?, ?, 'admin', UTC_TIMESTAMP(3))`,
    [email, await bcrypt.hash(pass, 12)])
  await auditar(pool, { usuarioId: r.insertId, accion: 'admin.creado_por_consola', entidad: 'usuarios', entidadId: r.insertId })
  console.log(`Administrador ${email} creado (id ${r.insertId}).`)
} catch (error) {
  console.error(error.code === 'ER_DUP_ENTRY' ? 'Ese correo ya está registrado.' : error.message)
  process.exitCode = 1
} finally {
  await pool.end()
}
