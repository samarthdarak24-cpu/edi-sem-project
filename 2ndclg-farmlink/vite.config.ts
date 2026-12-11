import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  // Where the Express API lives. Defaults to :3001, but the port is
  // configurable because :3001 is frequently occupied by another local
  // project — in that case run the API elsewhere and start Vite with
  //   API_PROXY_TARGET=http://localhost:3011 npm run dev
  // Without this the dev server proxies /api to whatever else owns :3001 and
  // every dashboard silently falls back to mock data.
  const apiTarget =
    process.env.API_PROXY_TARGET ||
    env.API_PROXY_TARGET ||
    process.env.VITE_API_ORIGIN ||
    env.VITE_API_ORIGIN ||
    'http://localhost:3001'

  // The browser uses nginx-style /ml/* URLs: nginx strips the /ml/ prefix
  // before proxying to FastAPI. Vite must apply the same rewrite locally,
  // otherwise requests arrive with a doubled prefix and return HTTP 404.
  // Locally uvicorn serves the ML app directly on :8080 (in Docker, :8080 is
  // nginx and the ML app is internal on :8001).
  const mlTarget =
    process.env.ML_PROXY_TARGET ||
    env.ML_PROXY_TARGET ||
    'http://localhost:8080'

  // Shared by dev AND preview. `vite preview` serves the production bundle;
  // without these proxies the built app's relative /api, /ml and /ws calls had
  // nowhere to go and every dashboard silently fell back to cached/mock data.
  // In a real deployment nginx applies the same routes.
  const proxy = {
    '/api': {
      target: apiTarget,
      changeOrigin: true,
      secure: false,
    },
    '/ws': {
      target: apiTarget.replace(/^http/, 'ws'),
      ws: true,
    },
    '/ml': {
      target: mlTarget,
      changeOrigin: true,
      secure: false,
      // Mirror nginx `location /ml/ { proxy_pass http://ml-service:8001/; }`.
      // /ml/price/fair  -> /price/fair
      // /ml/ml/forecast -> /ml/forecast
      rewrite: (path: string) => path.replace(/^\/ml\/?/, '/'),
    },
  }

  return {
    plugins: [
      react(),
      tailwindcss(),
    ],
    server: {
      host: true,
      port: 5173,
      proxy,
    },
    preview: {
      host: true,
      port: 4173,
      proxy,
    },
    build: {
      // Split rarely-changing vendor code out of the app chunk. Without this the
      // whole app shipped as one ~2 MB file and every deploy invalidated all of
      // it; the voice/AI stack is separated too so it never blocks first paint.
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (!id.includes('node_modules')) return undefined
            // Only the voice/AI stack gets an explicit name. Everything else is
            // split naturally at dynamic import() boundaries (U-08): forcing
            // recharts/framer-motion/react into fixed chunks created a cycle
            // that hoisted React into the charts chunk and preloaded ~180 KB
            // of chart/motion code on every first load.
            if (id.includes('@pipecat-ai') || id.includes('openai')) return 'voice'
            return undefined
          },
        },
      },
    },
  }
})
