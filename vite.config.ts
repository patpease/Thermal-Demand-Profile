import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';

import { isAllowedHost } from '@peasestudio/weather';

import { handleGeocode, handleWeather, PATHS } from './src/climate/relay';
import type { Fetcher, RelayResult } from './src/climate/relay';

/**
 * The same relay on the dev server: an adapter over src/climate/relay.ts, as
 * worker/handler.ts is. Not a second implementation. No edge cache here, and
 * no CSP — `npm run preview:worker` is the only place those are true.
 */
function relay(): Plugin {
  const pinned: Fetcher = async (url) => {
    const target = new URL(url);
    if (target.protocol !== 'https:' || !isAllowedHost(target.hostname)) throw new Error(`Refusing to fetch ${target.hostname}`);
    return fetch(target.toString(), { headers: { Accept: 'application/json', 'User-Agent': 'thermal-demand-profile-studio (dev)' } });
  };
  return {
    name: 'thermal-demand-relay',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        if (!url.pathname.startsWith('/api/') && url.pathname !== '/mcp') return next();
        let result: RelayResult;
        if (req.method !== 'GET') result = { status: 405, body: { message: 'Use GET.' } };
        else if (url.pathname === PATHS.geocode) result = await handleGeocode(url.searchParams, pinned);
        else if (url.pathname === PATHS.weather) result = await handleWeather(url.searchParams, pinned);
        else result = { status: 404, body: { message: 'Not found.' } };
        res.statusCode = result.status;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(result.body));
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), relay()],
  // 5187 / 4187 (preview, in package.json) / 8791 (preview:worker). The
  // siblings hold 5183–5186, 4183–4186 and 8787–8790, and `strictPort` turns a
  // collision into a refusal to start rather than a silent hop to a port that
  // is serving a different tool.
  server: { port: 5187, strictPort: true },
  preview: { port: 4187, strictPort: true },
  // Two pages: the tool, and the API page at /developers (served as developers.html).
  build: { target: 'es2022', sourcemap: true, rollupOptions: { input: { main: 'index.html', developers: 'developers.html' } } },
});
