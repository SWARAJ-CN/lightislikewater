import {createWriteStream} from 'node:fs';
import {mkdir, mkdtemp, rename, rm} from 'node:fs/promises';
import path from 'node:path';
import {pipeline} from 'node:stream/promises';
import {createGunzip} from 'node:zlib';
import maxmind from 'maxmind';
import {geoDatabasePath} from '../server/services/network.js';

const destination = path.resolve(geoDatabasePath());
await mkdir(path.dirname(destination), {recursive:true});
const scratch = await mkdtemp(path.join(path.dirname(destination), '.geoip-'));
try {
  const candidate = path.join(scratch, 'city.mmdb');
  const now = new Date();
  let response, edition;
  for (let offset=0; offset<2; offset++) {
    edition = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth()-offset, 1)).toISOString().slice(0,7);
    response = await fetch('https://download.db-ip.com/free/dbip-city-lite-'+edition+'.mmdb.gz',
      {signal:AbortSignal.timeout(180_000)});
    if (response.ok) break;
    await response.body?.cancel();
    if (response.status !== 404) break;
  }
  if (!response?.ok) throw Error('DB-IP download failed ('+response?.status+').');
  await pipeline(response.body, createGunzip(), createWriteStream(candidate));
  const reader = await maxmind.open(candidate);
  if (reader.metadata.databaseType !== 'DBIP-City-Lite') throw Error('Unexpected IP database format.');
  await rename(candidate, destination);
  console.log('Installed DB-IP City Lite '+edition+'. Restart the API to use the new edition.');
} finally {
  await rm(scratch, {recursive:true, force:true});
}
