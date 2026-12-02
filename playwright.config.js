import { defineConfig, devices } from '@playwright/test'

// Pruebas de extremo a extremo: la app real (React + Express + MySQL + Socket.IO) en un navegador.
// Entorno aislado: API en 3100, web en 5174 y base delivery_royale_e2e_test (se recrea en cada corrida).
// Usa el Chrome instalado con un perfil temporal; no toca el perfil ni las sesiones de nadie.
export const E2E = {
  api: 'http://localhost:3100',
  web: 'http://localhost:5174',
  db: 'delivery_royale_e2e_test'
}

const entornoApi = {
  NODE_ENV: 'development',
  API_PORT: '3100',
  DB_NAME: E2E.db,
  CLIENT_ORIGIN: E2E.web,
  PUBLIC_URL: E2E.web,
  UPLOADS_DIR: 'uploads-test',
  WORKER_RONDAS: 'on',
  LIMITES_RELAJADOS: '1'   // se crean muchas cuentas desde la misma IP; ignorado en producción
}

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.js',
  fullyParallel: false,
  workers: 1,              // todas las pruebas comparten la misma base de datos
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { outputFolder: 'e2e/reporte', open: 'never' }]],
  use: {
    baseURL: E2E.web,
    channel: 'chrome',
    locale: 'es-MX',
    timezoneId: 'America/Cancun',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure'
  },
  projects: [{ name: 'chrome', use: { ...devices['Desktop Chrome'], channel: 'chrome' } }],
  webServer: [
    {
      command: 'node e2e/preparar.js && node --env-file-if-exists=.env server/src/server.js',
      url: `${E2E.api}/api/salud`,
      env: entornoApi,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: 'ignore',
      stderr: 'pipe'
    },
    {
      // --bypass-lock: permite correr las pruebas aunque el servidor de desarrollo (5173) esté abierto.
      command: 'npm run dev -w client -- --port 5174 --strictPort --bypass-lock',
      url: E2E.web,
      env: { API_PORT: '3100' },
      reuseExistingServer: false,
      timeout: 120_000
    }
  ]
})
