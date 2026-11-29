import {createHash} from 'node:crypto';
import {readdir,readFile,writeFile} from 'node:fs/promises';

const dist=new URL('../client/dist/',import.meta.url);
const hash=createHash('sha256'), files=[];
for(const entry of (await readdir(dist,{recursive:true})).sort()) {
  if(!/\.(?:html|js|css|webmanifest|svg|png|webp|mp4|mp3|wav|glb|hdr|woff2|txt)$/i.test(entry) || entry==='sw.js')continue;
  hash.update(entry).update(await readFile(new URL(entry,dist)));
  files.push('/'+entry);
}
const source=await readFile(new URL('../client/public/sw.js',import.meta.url),'utf8');
const version=hash.update(source).digest('hex').slice(0,20);
await writeFile(new URL('sw.js',dist),'self.LUMEN_BUILD='+JSON.stringify({version,files})+';\n'+source);
