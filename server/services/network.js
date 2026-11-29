import {isIP} from 'node:net';
import {homedir} from 'node:os';
import path from 'node:path';
import ipaddr from 'ipaddr.js';
import maxmind from 'maxmind';

export const geoDatabasePath = () => process.env.GEOIP_DB_PATH ||
  path.join(homedir(), '.local/share/light-is-like-water/geoip/city.mmdb');

let loading;
let retryAfter = 0;
function geoDatabase() {
  if (!loading && Date.now() >= retryAfter) {
    loading = maxmind.open(geoDatabasePath()).catch(() => {
      loading = undefined;
      retryAfter = Date.now() + 60_000;
      return null;
    });
  }
  return loading;
}

// Express resolves req.ip from the socket and the configured trusted proxy chain.
export async function networkDetails(req, lookup = geoDatabase) {
  const result = {ip:null, country:null, region:null, city:null, timezone:null, source:'unknown'};
  if (!isIP(req.ip || '')) return result;
  const address = ipaddr.process(req.ip);
  result.ip = address.toString();
  if (address.range() !== 'unicast') return {...result, source:'non-public'};
  try {
    const reader = await lookup();
    if (!reader) return {...result, source:'unavailable'};
    const entry = reader.get(result.ip);
    if (entry) {
      result.country = entry.country?.iso_code ?? null;
      result.region = entry.subdivisions?.[0]?.names?.en ?? null;
      result.city = entry.city?.names?.en ?? null;
      result.timezone = entry.location?.time_zone ?? null;
      result.source = 'local-mmdb';
    }
    return result;
  } catch {
    return {...result, source:'unavailable'};
  }
}

// The leftmost forwarding header can be supplied by a client. Only the
// explicitly named proxy addresses may vouch for the previous network hop.
export function trustedProxies(setting = '') {
  const ranges = setting.split(',').map(value=>value.trim()).filter(Boolean);
  for (const range of ranges) {
    if (range === 'loopback') continue;
    const parts = range.split('/');
    const family = isIP(parts[0]);
    if (!family || parts.length > 2 || (parts.length === 2 &&
        (!/^[1-9]\d*$/.test(parts[1]) || Number(parts[1]) > (family === 4 ? 32 : 128)))) {
      throw new Error('TRUST_PROXY_CIDRS requires explicit proxy addresses or network prefixes.');
    }
  }
  return ranges.length ? ranges : false;
}
