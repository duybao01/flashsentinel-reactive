import { renderHtml } from './render.ts';
import {
  BASE_MAINNET_DEFI_TARGETS,
  RADAR_CACHE_SECONDS,
  getNetworkTelemetry,
  inspectProxy,
  readOnChainIncidents,
  scanBaseMainnetRadar,
  verifyAllLiveProofs,
} from './rpc.ts';

export interface Env {
  BASE_MAINNET_RPC?: string;
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': '*',
};

const CORS_JSON = {
  ...CORS_HEADERS,
  'Content-Type': 'application/json; charset=utf-8',
};

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    if (url.pathname === '/favicon.ico') return new Response(null, { status: 204 });

    if (url.pathname === '/api/status') {
      const { status } = await getNetworkTelemetry();
      return new Response(JSON.stringify(status, null, 2), { headers: CORS_JSON });
    }
    if (url.pathname === '/api/incidents') {
      try {
        return new Response(JSON.stringify(await readOnChainIncidents(), null, 2), { headers: CORS_JSON });
      } catch (err) {
        return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: CORS_JSON });
      }
    }
    if (url.pathname === '/api/verify-proofs') {
      try {
        return new Response(JSON.stringify(await verifyAllLiveProofs(), null, 2), { headers: CORS_JSON });
      } catch (err) {
        return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: CORS_JSON });
      }
    }
    if (url.pathname === '/api/mainnet-radar') {
      try {
        const cache = caches.default;
        const cacheKey = request.method === 'GET' ? url.origin + url.pathname : null;
        if (cacheKey) {
          const cached = await cache.match(cacheKey);
          if (cached) {
            const response = new Response(cached.body, cached);
            response.headers.set('X-Radar-Cache', 'HIT');
            return response;
          }
        }

        const radar = await scanBaseMainnetRadar(env.BASE_MAINNET_RPC);
        const complete = radar.protocols.length === BASE_MAINNET_DEFI_TARGETS.length &&
          radar.protocols.every((protocol) => !('rpcError' in protocol));
        const cacheable = cacheKey !== null && complete;
        const response = new Response(JSON.stringify(radar, null, 2), {
          headers: {
            ...CORS_JSON,
            'Cache-Control': cacheable ? `public, max-age=${RADAR_CACHE_SECONDS}` : 'no-store',
            'X-Radar-Cache': cacheable ? 'MISS' : 'BYPASS',
          },
        });
        if (cacheKey && complete) ctx.waitUntil(cache.put(cacheKey, response.clone()));
        return response;
      } catch (err) {
        return new Response(JSON.stringify({ error: String(err) }), {
          status: 500,
          headers: { ...CORS_JSON, 'Cache-Control': 'no-store' },
        });
      }
    }
    if (url.pathname === '/api/inspect') {
      const chain = url.searchParams.get('chain') ?? '';
      const address = url.searchParams.get('address') || '';
      const safeHarbor = url.searchParams.get('safeHarbor');
      try {
        const payload = await inspectProxy(chain, address, safeHarbor, env.BASE_MAINNET_RPC);
        const status = 'error' in payload ? 400 : 200;
        return new Response(JSON.stringify(payload, null, 2), { status, headers: CORS_JSON });
      } catch (err) {
        return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: CORS_JSON });
      }
    }

    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return new Response(JSON.stringify({ error: 'API route not found' }), { status: 404, headers: CORS_JSON });
    }

    const telemetry = await getNetworkTelemetry();
    return new Response(renderHtml(telemetry), {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  },
};
