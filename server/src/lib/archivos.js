import multer from 'multer'
import path from 'node:path'
import { mkdirSync } from 'node:fs'
import { open, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { env } from '../config/env.js'
import { invalido } from '../middleware/errores.js'

// Archivos privados (documentos de verificación y evidencias). Viven FUERA de cualquier carpeta pública
// y solo se entregan a través de rutas que comprueban permisos.
const raiz = path.resolve(fileURLToPath(new URL('../../..', import.meta.url)), env.uploadsDir)

const TIPOS = {
  'image/jpeg': { ext: '.jpg', firma: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/png': { ext: '.png', firma: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  'image/webp': { ext: '.webp', firma: (b) => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' },
  'application/pdf': { ext: '.pdf', firma: (b) => b.subarray(0, 5).toString() === '%PDF-' }
}

export function subida(carpeta) {
  const destino = path.join(raiz, carpeta)
  mkdirSync(destino, { recursive: true })
  return multer({
    storage: multer.diskStorage({
      destination: destino,
      filename: (_req, file, cb) => cb(null, `${randomUUID()}${TIPOS[file.mimetype]?.ext ?? ''}`)
    }),
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, cb) => cb(TIPOS[file.mimetype] ? null : invalido('Formato no permitido (JPG, PNG, WEBP o PDF)'), Boolean(TIPOS[file.mimetype]))
  })
}

// El tipo declarado por el navegador no es confiable: se comprueba la firma real del archivo.
export async function verificarFirma(file) {
  if (!file) throw invalido('Adjunta un archivo')
  const fh = await open(file.path, 'r')
  const buf = Buffer.alloc(16)
  try {
    await fh.read(buf, 0, 16, 0)
  } finally {
    await fh.close()
  }
  if (!TIPOS[file.mimetype]?.firma(buf)) {
    await unlink(file.path).catch(() => {})
    throw invalido('El archivo no corresponde al formato indicado')
  }
  return path.relative(raiz, file.path).split(path.sep).join('/')
}

export function rutaAbsoluta(relativa) {
  const abs = path.resolve(raiz, relativa)
  if (!abs.startsWith(raiz + path.sep)) throw invalido('Ruta inválida')
  return abs
}
