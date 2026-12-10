import { toPoint } from 'mgrs';
import { utmToLatLng } from './utmProjection';
import { formatMgrs, normalizeMgrs, parseMgrsParts } from '../../lib/mgrsFormat';

export interface SearchResult {
  lat: number;
  lng: number;
  label: string;
  detail?: string;
  zoom?: number;
  importance?: number;
}

export interface GeoBias {
  lat: number;
  lng: number;
}

export class GeocodeError extends Error {}

export function geocodeErrorMessage(e: unknown): string {
  if (!(e instanceof GeocodeError)) return 'Lookup failed';
  if (e.message === 'offline') return 'No network — address lookup unavailable';
  if (e.message === 'rate-limited') return 'Address service is busy — try again shortly';
  return 'Address lookup failed';
}

const LATLNG_RE = /^(-?\d+\.?\d*)\s*[,\s]\s*(-?\d+\.?\d*)$/;
const UTM_RE = /^(\d{1,2})\s*([NS])\s+(\d{4,7}(?:\.\d+)?)\s+(\d{4,7}(?:\.\d+)?)$/i;
const UNIT_NOISE_RE = /\b(?:bldg|building|blding|bld|ste|suite|rm|room|apt|apartment|unit|fl|floor|wing|annex)\b\.?\s*[\w-]*/gi;
const STREET_SUFFIX_RE = /\b(?:ave|avenue|rd|road|st|street|blvd|boulevard|dr|drive|ln|lane|ct|court|pl|place|pkwy|parkway|hwy|highway|ter|terrace|cir|circle|trl|trail|loop|way)\b\.?/gi;
const FALLBACK_RADIUS_KM = 150;
const BIAS_SPAN_DEG = 1.5;

function tidy(query: string): string {
  return query
    .replace(/\s*,\s*(?=,)/g, '')
    .replace(/^[\s,]+|[\s,]+$/g, '')
    .replace(/\s+,/g, ',')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function normalizeQuery(query: string): string {
  return tidy(query.replace(UNIT_NOISE_RE, ' '));
}

function stripStreetSuffix(query: string): string {
  if (!/^\d/.test(query)) return query;
  const matches = [...query.matchAll(STREET_SUFFIX_RE)];
  const last = matches[matches.length - 1];
  if (!last || last.index == null) return query;
  return tidy(query.slice(0, last.index) + query.slice(last.index + last[0].length));
}

function distanceKm(a: GeoBias, lat: number, lng: number): number {
  const toRad = Math.PI / 180;
  const dLat = (lat - a.lat) * toRad;
  const dLng = (lng - a.lng) * toRad;
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(a.lat * toRad) * Math.cos(lat * toRad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function validBias(bias?: GeoBias | null): GeoBias | null {
  if (!bias) return null;
  if (!Number.isFinite(bias.lat) || !Number.isFinite(bias.lng)) return null;
  if (bias.lat === 0 && bias.lng === 0) return null;
  return bias;
}

function tryMgrs(query: string): SearchResult | null {
  const parts = parseMgrsParts(query);
  if (!parts || !parts.easting) return null;
  try {
    const [lng, lat] = toPoint(normalizeMgrs(query));
    return { lat, lng, label: formatMgrs(query), zoom: 15 };
  } catch {
    return null;
  }
}

function tryUtm(query: string): SearchResult | null {
  const m = query.trim().match(UTM_RE);
  if (!m) return null;
  const zone = parseInt(m[1], 10);
  if (zone < 1 || zone > 60) return null;
  const northern = m[2].toUpperCase() === 'N';
  const easting = parseFloat(m[3]);
  const northing = parseFloat(m[4]);
  try {
    const [lat, lng] = utmToLatLng(easting, northing, zone, northern);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
    return { lat, lng, label: `${zone}${northern ? 'N' : 'S'} ${Math.round(easting)} ${Math.round(northing)}`, zoom: 15 };
  } catch {
    return null;
  }
}

const COORD_PART_RE = /^([NSEW])?\s*(-?\d+(?:\.\d+)?)\s*(?:°|º|\s)?\s*(?:(\d+(?:\.\d+)?)\s*(?:'|′|’|\s)\s*)?(?:(\d+(?:\.\d+)?)\s*(?:"|″|”|''|’’)?\s*)?([NSEW])?$/i;

function parseCoordPart(part: string): { value: number; hemi: string | null } | null {
  const m = part.trim().match(COORD_PART_RE);
  if (!m) return null;
  if (m[1] && m[5]) return null;
  const deg = parseFloat(m[2]);
  const min = m[3] ? parseFloat(m[3]) : 0;
  const sec = m[4] ? parseFloat(m[4]) : 0;
  if (min >= 60 || sec >= 60) return null;
  const hemi = (m[1] ?? m[5])?.toUpperCase() ?? null;
  const abs = Math.abs(deg) + min / 60 + sec / 3600;
  const negative = deg < 0 || Object.is(deg, -0) || hemi === 'S' || hemi === 'W';
  return { value: negative ? -abs : abs, hemi };
}

function splitCoordPair(q: string): [string, string] | null {
  if (q.includes(',')) {
    const parts = q.split(',');
    return parts.length === 2 ? [parts[0], parts[1]] : null;
  }
  const hemiSplit = q.match(/^(.*?[NS])\s*([EW]?\s*-?\d.*)$/i) ?? q.match(/^([NS]\s*.*?)\s+([EW].*)$/i);
  if (hemiSplit) return [hemiSplit[1], hemiSplit[2]];
  const plain = q.match(LATLNG_RE);
  return plain ? [plain[1], plain[2]] : null;
}

function tryLatLng(query: string): SearchResult | null {
  const pair = splitCoordPair(query.trim());
  if (!pair) return null;
  const a = parseCoordPart(pair[0]);
  const b = parseCoordPart(pair[1]);
  if (!a || !b) return null;
  const swapped = (a.hemi === 'E' || a.hemi === 'W') && (b.hemi === 'N' || b.hemi === 'S');
  if (!swapped && ((a.hemi && a.hemi !== 'N' && a.hemi !== 'S') || (b.hemi && b.hemi !== 'E' && b.hemi !== 'W'))) return null;
  const lat = swapped ? b.value : a.value;
  const lng = swapped ? a.value : b.value;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng, label: `${lat.toFixed(5)}, ${lng.toFixed(5)}`, zoom: 15 };
}

async function fetchJson(url: string): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, { headers: { 'Accept-Language': 'en', 'User-Agent': 'att-map/1.0' } });
  } catch {
    throw new GeocodeError('offline');
  }
  if (res.status === 429 || res.status === 403) throw new GeocodeError('rate-limited');
  if (!res.ok) throw new GeocodeError(`http-${res.status}`);
  try {
    return await res.json();
  } catch {
    throw new GeocodeError('bad-response');
  }
}

async function nominatim(q: string, limit: number, bias: GeoBias | null): Promise<SearchResult[]> {
  const params = new URLSearchParams({
    format: 'json',
    limit: String(limit),
    countrycodes: 'us',
    q,
  });
  if (bias) {
    const h = BIAS_SPAN_DEG / 2;
    params.set('viewbox', `${bias.lng - h},${bias.lat + h},${bias.lng + h},${bias.lat - h}`);
  }
  const data = await fetchJson(`https://nominatim.openstreetmap.org/search?${params}`);
  if (!Array.isArray(data)) return [];
  return data.map((entry: { lat: string; lon: string; display_name: string; importance?: number | string }) => {
    const imp = typeof entry.importance === 'number' ? entry.importance : parseFloat(String(entry.importance));
    return {
      lat: parseFloat(entry.lat),
      lng: parseFloat(entry.lon),
      label: entry.display_name.split(',').slice(0, 2).join(',').trim(),
      detail: entry.display_name,
      zoom: 14,
      importance: Number.isFinite(imp) ? imp : undefined,
    };
  }).filter(r => Number.isFinite(r.lat) && Number.isFinite(r.lng));
}

interface PhotonProps {
  name?: string;
  housenumber?: string;
  street?: string;
  city?: string;
  district?: string;
  state?: string;
  postcode?: string;
  countrycode?: string;
}

async function photon(q: string, limit: number, bias: GeoBias): Promise<SearchResult[]> {
  const params = new URLSearchParams({
    q,
    limit: String(limit),
    lang: 'en',
    lat: String(bias.lat),
    lon: String(bias.lng),
  });
  const data = await fetchJson(`https://photon.komoot.io/api/?${params}`);
  const features = (data as { features?: unknown })?.features;
  if (!Array.isArray(features)) return [];
  const out: SearchResult[] = [];
  for (const f of features) {
    const coords = (f as { geometry?: { coordinates?: unknown } })?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) continue;
    const lng = Number(coords[0]);
    const lat = Number(coords[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const p = ((f as { properties?: PhotonProps }).properties ?? {}) as PhotonProps;
    if (p.countrycode && p.countrycode !== 'US') continue;
    if (!p.street && !p.name) continue;
    if (distanceKm(bias, lat, lng) > FALLBACK_RADIUS_KM) continue;
    const streetLine = [p.housenumber, p.street].filter(Boolean).join(' ').trim();
    const label = p.name || streetLine;
    if (!label) continue;
    const detail = [streetLine && streetLine !== label ? streetLine : null, p.city, p.state, p.postcode]
      .filter(Boolean).join(', ');
    out.push({ lat, lng, label, detail: detail || undefined, zoom: 16, importance: 0.5 });
  }
  return out;
}

const GEOCODE_PROXY = (import.meta.env.VITE_GEOCODE_PROXY || '').replace(/\/+$/, '');

async function census(q: string, limit: number): Promise<SearchResult[]> {
  if (!GEOCODE_PROXY) return [];
  const data = await fetchJson(`${GEOCODE_PROXY}/?q=${encodeURIComponent(q)}`);
  const body = data as { ok?: boolean; results?: unknown };
  if (!body?.ok || !Array.isArray(body.results)) return [];
  const out: SearchResult[] = [];
  for (const r of body.results as { label?: string; lat?: number; lng?: number }[]) {
    const lat = Number(r?.lat);
    const lng = Number(r?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !r?.label) continue;
    const parts = r.label.split(',').map(s => s.trim());
    out.push({
      lat,
      lng,
      label: parts[0] || r.label,
      detail: parts.length > 1 ? parts.slice(1).join(', ') : undefined,
      zoom: 17,
      importance: 0.9,
    });
    if (out.length === limit) break;
  }
  return out;
}

export async function searchAddresses(query: string, limit = 6, bias?: GeoBias | null): Promise<SearchResult[]> {
  const raw = query.trim();
  if (!raw) return [];
  const b = validBias(bias);
  const attempts: string[] = [];
  for (const candidate of [raw, normalizeQuery(raw), stripStreetSuffix(normalizeQuery(raw))]) {
    const t = candidate.trim();
    if (t && !attempts.includes(t)) attempts.push(t);
  }
  if (/^\d/.test(raw)) {
    try {
      const hits = await census(raw, limit);
      if (hits.length > 0) return hits;
    } catch {
      void 0;
    }
  }
  for (const q of attempts) {
    const hits = await nominatim(q, limit, b);
    if (hits.length > 0) return hits;
  }
  if (!b) return [];
  for (const q of attempts) {
    const hits = await photon(q, limit, b);
    if (hits.length > 0) return hits;
  }
  return [];
}

export async function resolveSearchQuiet(query: string, bias?: GeoBias | null): Promise<SearchResult | null> {
  try {
    return await resolveSearch(query, bias);
  } catch {
    return null;
  }
}

async function tryNominatim(query: string, bias?: GeoBias | null): Promise<SearchResult | null> {
  const [first] = await searchAddresses(query, 1, bias);
  return first ?? null;
}

export function resolveExact(query: string): SearchResult | null {
  const q = query.trim();
  if (!q) return null;
  return tryMgrs(q) ?? tryUtm(q) ?? tryLatLng(q);
}

export async function resolveSearch(query: string, bias?: GeoBias | null): Promise<SearchResult | null> {
  const q = query.trim();
  if (!q) return null;
  return resolveExact(q) ?? await tryNominatim(q, bias);
}

const reverseCache = new Map<string, string | null>();
const reverseInflight = new Map<string, Promise<string | null>>();

export async function reverseGeocode(lat: number, lng: number): Promise<string | null> {
  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  if (reverseCache.has(key)) return reverseCache.get(key) ?? null;
  const existing = reverseInflight.get(key);
  if (existing) return existing;
  const p = (async () => {
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=json&zoom=16&lat=${lat}&lon=${lng}`;
      const res = await fetch(url, { headers: { 'Accept-Language': 'en' } });
      if (!res.ok) {
        reverseCache.set(key, null);
        return null;
      }
      const data = await res.json();
      const display = typeof data?.display_name === 'string' ? data.display_name : null;
      const short = display ? display.split(',').slice(0, 3).join(',').trim() : null;
      reverseCache.set(key, short);
      return short;
    } catch {
      reverseCache.set(key, null);
      return null;
    } finally {
      reverseInflight.delete(key);
    }
  })();
  reverseInflight.set(key, p);
  return p;
}
