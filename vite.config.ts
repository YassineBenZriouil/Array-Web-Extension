import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { resolve } from 'node:path'

const SPECIAL_ENTRIES = new Set(['background', 'theme-init'])

// The pre-paint theme script lives at /theme-init.js in dist (MV3 forbids inline scripts).
// In `npm run dev` there is no such file, so serve the TypeScript source at that path.
const serveThemeInit = (): Plugin => ({
  name: 'array:serve-theme-init',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (req.url !== '/theme-init.js') {
        next()
        return
      }
      server
        .transformRequest('/src/theme-init.ts')
        .then((result) => {
          res.setHeader('Content-Type', 'text/javascript')
          res.end(result?.code ?? '')
        })
        .catch(next)
    })
  },
})

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), serveThemeInit()],
  build: {
    rolldownOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        options: resolve(import.meta.dirname, 'options.html'),
        background: resolve(import.meta.dirname, 'src/background.ts'),
        'theme-init': resolve(import.meta.dirname, 'src/theme-init.ts'),
      },
      output: {
        entryFileNames: (chunk) =>
          SPECIAL_ENTRIES.has(chunk.name) ? `${chunk.name}.js` : 'assets/[name]-[hash].js',
      },
    },
  },
})
