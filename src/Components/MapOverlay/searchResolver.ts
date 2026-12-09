import { toPoint } from 'mgrs';
import { utmToLatLng } from './utmProjection';

export interface SearchResult {
  lat: number;
  lng: number;
  label: string;
  detail?: string;
  zoom?: number;
  /** Nominatim relevance score (0–1). Absent for exact-input matches
   *  (MGRS / UTM / lat-lng), which are always treated as high confidence. */
  importance?: number;
}

const MGRS_RE = /^\d{1,2}[A-Z]\s*[A-Z]{2}\s*\d{2,10}$/i;
const LATLNG_RE = /^(-?\d+\.?\d*)\s*[,\s]\s*(-?\d+\.?\d*)$/;
// UTM: "<zone><N|S> <easting> <northing>" — zone 1-60, hemisphere letter, two numeric groups.
// Rejects MGRS (which has a 2-letter 100km square after the zone band).
const UTM_RE = /^(\d{1,2})\s*([NS])\s+(\d{4,7}(?:\.\d+)?)\s+(\d{4,7}(?:\.\d+)?)$/i;

function tryMgrs(query: string): SearchResult | null {
  const cleaned = query.trim().toUpperCase();
  if (!MGRS_RE.test(cleaned)) return null;
  try {
    const [lng, lat] = toPoint(cleaned);
    return { lat, lng, label: cleaned, zoom: 15 };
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

export async function searchAddresses(query: string, limit = 6): Promise<SearchResult[]> {
  const q = query.trim();
  if (!q) return [];
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=${limit}&q=${encodeURIComponent(q)}`;
  try {
    const res = await fetch(url, {
      headers: { 'Accept-Language': 'en' },
    });
    if (!res.ok) return [];
    const data = await res.json();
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
  } catch {
    return [];
  }
}

async function tryNominatim(query: string): Promise<SearchResult | null> {
  const [first] = await searchAddresses(query, 1);
  return first ?? null;
}

export function resolveExact(query: string): SearchResult | null {
  const q = query.trim();
  if (!q) return null;
  return tryMgrs(q) ?? tryUtm(q) ?? tryLatLng(q);
}

export async function resolveSearch(query: string): Promise<SearchResult | null> {
  const q = query.trim();
  if (!q) return null;
  return resolveExact(q) ?? await tryNominatim(q);
}

/**
 * Reverse-geocode a coordinate to a short street address via Nominatim.
 * Returns null when offline or when the lookup fails. Cached in-memory by
 * 4-decimal lat/lng key so repeated renders don't re-fetch.
 */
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
