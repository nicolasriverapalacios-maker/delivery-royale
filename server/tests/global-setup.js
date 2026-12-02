// Recrea la base de pruebas desde las migraciones antes de correr la suite.
import './entorno.js'
import { reiniciarBaseDePruebas } from '../../database/migrate.js'

export default async function () {
  await reiniciarBaseDePruebas(process.env.DB_NAME)
}
