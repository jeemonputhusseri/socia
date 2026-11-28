import { defineConfig, loadEnv, type Plugin, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * Local stand-in for Netlify Functions: /api/<name> runs netlify/functions/<name>.ts
 * with a web Request and pipes back its Response. Netlify runs the same files in production.
 */
function localFunctions(env: Record<string, string>): Plugin {
  return {
    name: 'local-netlify-functions',
    configureServer(server: ViteDevServer) {
      Object.assign(process.env, env);
      server.middlewares.use('/api', async (req: IncomingMessage, res: ServerResponse) => {
        const name = (req.url ?? '/').split('?')[0].replace(/^\//, '').split('/')[0];
        if (!/^[a-z-]+$/.test(name)) {
          res.statusCode = 404;
          res.end('Not found');
          return;
        }
        try {
          const mod = await server.ssrLoadModule(`/netlify/functions/${name}.ts`);
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const body = chunks.length ? Buffer.concat(chunks) : undefined;
          const request = new Request(`http://localhost/api${req.url}`, {
            method: req.method,
            headers: req.headers as Record<string, string>,
            body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
          });
          const response: Response = await mod.default(request);
          res.statusCode = response.status;
          response.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({ error: (err as Error).message }));
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [
      react(),
      tailwindcss(),
      localFunctions(env),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon.svg'],
        manifest: {
          name: 'Socia',
          short_name: 'Socia',
          description: 'Plan, write, check and log posts for @life.is.beautiful_._',
          theme_color: '#0d1117',
          background_color: '#0d1117',
          display: 'standalone',
          start_url: '/',
          icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
        },
        workbox: { navigateFallbackDenylist: [/^\/api\//] },
      }),
    ],
    test: { environment: 'node' },
  };
});
