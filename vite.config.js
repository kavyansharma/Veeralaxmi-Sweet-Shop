import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { handleDeliveryQuoteRequest } from './api/delivery-quote.js';
import { handleGeocodeRequest } from './api/geocode.js';

function localDeliveryApiPlugin(env) {
  const middleware = async (req, res, next) => {
    const pathname = (req.url || '').split('?')[0];
    if (pathname === '/api/delivery-quote') {
      return handleDeliveryQuoteRequest(req, res, env);
    }
    if (pathname === '/api/geocode') {
      return handleGeocodeRequest(req, res, env);
    }
    return next();
  };

  return {
    name: 'local-delivery-api',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = { ...process.env, ...loadEnv(mode, process.cwd(), '') };

  return {
    plugins: [react(), localDeliveryApiPlugin(env)],
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            supabase: ['@supabase/supabase-js'],
            leaflet: ['leaflet'],
          },
        },
      },
    },
    server: {
      port: 5173,
      strictPort: false,
    },
  };
});
