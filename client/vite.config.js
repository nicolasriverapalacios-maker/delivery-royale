import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// En desarrollo, /api y /socket.io se redirigen al servidor Express,
// así la cookie de sesión es del mismo origen.
// API_PORT permite apuntar a otra instancia (las pruebas E2E usan la 3100).
const api = `http://localhost:${process.env.API_PORT || 3000}`

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': api,
      '/socket.io': { target: api, ws: true }
    }
  }
})
