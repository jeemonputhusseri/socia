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
      // Marks the local dev server, the only place the API may run without sign-in.
      process.env.SOCIA_LOCAL = '1';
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

/**
 * The app may only ever carry Supabase's publishable key (safe in a browser; row-level security
 * guards the data). A secret key here would hand every visitor full access, so the build refuses.
 */
function publicSupabase(env: Record<string, string>) {
  const url = (env.SUPABASE_URL ?? '').trim().replace(/\/+$/, '').replace(/\/rest\/v1$/i, '');
  const key = (env.SUPABASE_PUBLISHABLE_KEY ?? '').trim();
  let role = '';
  try {
    role = key.split('.').length === 3 ? JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role : '';
  } catch {
    /* not a JWT: a new-style key */
  }
  if (key.startsWith('sb_secret_') || role === 'service_role') {
    throw new Error('SUPABASE_PUBLISHABLE_KEY holds a SECRET key. Use the publishable (or anon) key; never ship the secret one.');
  }
  return { url: key ? url : '', key };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const supa = publicSupabase(env);
  return {
    define: {
      __SUPABASE_URL__: JSON.stringify(supa.url),
      __SUPABASE_PUBLISHABLE_KEY__: JSON.stringify(supa.key),
    },
    plugins: [
      react(),
      tailwindcss(),
      localFunctions(env),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon.svg', 'favicon.ico', 'apple-touch-icon-180x180.png'],
        manifest: {
          name: 'Socia · Instagram manager',
          short_name: 'Socia',
          description: 'Socia, your Instagram manager: plan, write, check, reply and learn what works.',
          theme_color: '#0d1117',
          background_color: '#0d1117',
          display: 'standalone',
          start_url: '/',
          // PNGs made from public/icon.svg by `npx pwa-assets-generator` (see pwa-assets.config.ts)
          icons: [
            { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
            { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
            { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
            { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
          // "Share → Socia" from other apps (Android, when installed). push-sw.js receives it.
          share_target: {
            action: '/share-target',
            method: 'POST',
            enctype: 'multipart/form-data',
            params: { title: 'title', text: 'text', url: 'url', files: [{ name: 'image', accept: ['image/*'] }] },
          },
        },
        // push-sw.js adds the notification handlers to the generated service worker.
        workbox: { navigateFallbackDenylist: [/^\/api\//, /^\/(privacy|data-deletion|reel-test)\.html$/], importScripts: ['push-sw.js'] },
      }),
    ],
    // reel-test.html is a trial page for the reel maker, apart from the app.
    build: { rollupOptions: { input: ['index.html', 'reel-test.html'] } },
    // 20 seconds, not 5: some tests load app files as they run, which can take
    // seconds when the computer is busy or has just started.
    test: { environment: 'node', testTimeout: 20_000 },
  };
});
