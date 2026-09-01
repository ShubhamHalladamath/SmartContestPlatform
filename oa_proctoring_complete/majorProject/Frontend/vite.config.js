import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    host: '0.0.0.0',
    allowedHosts: true,
    cors: true,
    proxy: {
      '/api': {
        target: process.env.VITE_BACKEND_URL || (process.env.DOCKER_ENV ? 'http://backend-spring:8080' : 'http://localhost:8080'),
        changeOrigin: true,
        secure: false
      }
    }
  }
})
