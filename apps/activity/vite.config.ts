
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    allowedHosts: [
  'mfnmqg97-5173.euw.devtunnels.ms',
  'mfnmqg97.euw.devtunnels.ms',
],
    proxy: {
      '/lrclib': {
        target: 'https://lrclib.net',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/lrclib/, ''),
      },
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
      '/upload': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
    },
  },
})
