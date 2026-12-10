const CENSUS = 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress';
const MAX_QUERY = 200;
const UPSTREAM_TIMEOUT_MS = 6000;
const CACHE_TTL_S = 86400;

function allowedOrigins(env) {
  return (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
}

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = allowedOrigins(env);
  const headers = { 'Vary': 'Origin', 'Content-Type': 'application/json' };
  if (allowed.includes(origin)) headers['Access-Control-Allow-Origin'] = origin;
  return headers;
}

function json(body, status, request, env) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders(request, env) });
}

function slim(payload) {
  const matches = payload?.result?.addressMatches;
  if (!Array.isArray(matches)) return [];
  const out = [];
  for (const m of matches) {
    const lat = Number(m?.coordinates?.y);
    const lng = Number(m?.coordinates?.x);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const matched = typeof m?.matchedAddress === 'string' ? m.matchedAddress : '';
    if (!matched) continue;
    out.push({ label: matched, lat, lng });
    if (out.length === 5) break;
  }
  return out;
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          ...corsHeaders(request, env),
          'Access-Control-Allow-Methods': 'GET, OPTIONS',
          'Access-Control-Max-Age': '86400',
        },
      });
    }
    if (request.method !== 'GET') return json({ ok: false }, 405, request, env);

    const q = (new URL(request.url).searchParams.get('q') || '').trim();
    if (!q || q.length > MAX_QUERY) return json({ ok: false }, 400, request, env);

    const upstream = new URL(CENSUS);
    upstream.searchParams.set('benchmark', 'Public_AR_Current');
    upstream.searchParams.set('format', 'json');
    upstream.searchParams.set('address', q);

    let res;
    try {
      res = await fetch(upstream, {
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
        cf: { cacheTtl: CACHE_TTL_S, cacheEverything: true },
      });
    } catch {
      return json({ ok: false }, 502, request, env);
    }
    if (!res.ok) return json({ ok: false }, 502, request, env);

    let payload;
    try {
      payload = await res.json();
    } catch {
      return json({ ok: false }, 502, request, env);
    }

    return new Response(JSON.stringify({ ok: true, results: slim(payload) }), {
      status: 200,
      headers: { ...corsHeaders(request, env), 'Cache-Control': `public, max-age=${CACHE_TTL_S}` },
    });
  },
};
