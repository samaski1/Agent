import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const backendEnvPath = path.resolve(__dirname, '../backend/.env')
const backendEnv = fs.existsSync(backendEnvPath) ? fs.readFileSync(backendEnvPath, 'utf8') : ''
const backendPort = backendEnv.match(/^PORT=(\d+)[ \t]*$/m)?.[1] || '5102'
const backendTarget = process.env.PMO_BACKEND_URL || `http://127.0.0.1:${backendPort}`

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Keep the running app's dependencies separate from temporary render/test servers.
  cacheDir: 'node_modules/.vite-pmo-app',
  optimizeDeps: {
    include: ['recharts'],
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    proxy: {
      '/auth': {
        target: backendTarget,
        changeOrigin: true,
        secure: false,
        configure: (proxy) => {
          proxy.on('error', (err, req, res) => {
            if (res.writeHead && !res.headersSent) {
              res.writeHead(503, {
                'Content-Type': 'application/json',
                'Retry-After': '1'
              });
              res.end(JSON.stringify({ error: 'Backend microservice is initializing. Please retry in a few moments.' }));
            }
          });
        }
      },
      '/api': {
        target: backendTarget,
        changeOrigin: true,
        secure: false,
        configure: (proxy) => {
          proxy.on('error', (err, req, res) => {
            if (res.writeHead && !res.headersSent) {
              res.writeHead(503, {
                'Content-Type': 'application/json',
                'Retry-After': '1'
              });
              res.end(JSON.stringify({ error: 'Backend microservice is initializing. Please retry in a few moments.' }));
            }
          });
        }
      },
      '/uploads': {
        target: backendTarget,
        changeOrigin: true,
        secure: false,
        configure: (proxy) => {
          proxy.on('error', (err, req, res) => {
            if (res.writeHead && !res.headersSent) {
              res.writeHead(503, { 'Content-Type': 'text/plain' });
              res.end('Backend microservice is initializing.');
            }
          });
        }
      }
    }
  }
})
