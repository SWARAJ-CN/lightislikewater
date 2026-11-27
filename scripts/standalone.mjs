import { build } from 'vite';
import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = fileURLToPath(new URL('..', import.meta.url)),
  client = path.join(root, 'client'),
  assets = {};
for (const dir of ['art', 'interior', 'fonts', 'models', 'audio', 'voices']) {
  for (const file of await readdir(path.join(client, 'public', dir))) {
    if(file === 'OFL.txt') continue;
    const bytes = await readFile(path.join(client, 'public', dir, file));
    assets['/' + dir + '/' + file] = 'data:' + (file.endsWith('.hdr') ? 'application/octet-stream' : (dir === 'art' || dir === 'interior') ? 'image/webp' : dir === 'fonts' ? 'font/woff2' : dir === 'models' ? 'model/gltf-binary' : file.endsWith('.mp3') ? 'audio/mpeg' : 'audio/wav') + ';base64,' + bytes.toString('base64');
  }
}
const result = await build({
  root: client,
  configFile: path.join(client, 'vite.config.js'),
  logLevel: 'error',
  build: {
    write: false,
    modulePreload: false,
    cssCodeSplit: false,
    rolldownOptions: {
      output: {
        codeSplitting: false
      }
    }
  }
});
const output = (Array.isArray(result) ? result[0] : result).output;
const code = output.find(f => f.type === 'chunk' && f.isEntry);
if (!code || output.some(f => f.type === 'chunk' && !f.isEntry)) throw Error('Standalone edition requires a single JavaScript module.');
let css = output.find(f => f.fileName.endsWith('.css')).source;
css = css.replaceAll('/art/golden-voyage.webp', assets['/art/golden-voyage.webp']);
css = css.replaceAll('/fonts/noto-malayalam.woff2', assets['/fonts/noto-malayalam.woff2']);
const icon = 'data:image/svg+xml;base64,' + (await readFile(path.join(client, 'public/compass.svg'))).toString('base64');
const fontLicense = await readFile(path.join(client,'public/fonts/OFL.txt'),'utf8');
// Use the web entry document so the local edition paints the same loading scene
// before the browser parses the embedded assets and initializes React.
const template=await readFile(path.join(client,'index.html'),'utf8');
const html=template
  .replace(/^.*(?:rel="manifest"|rel="apple-touch-icon"|src="\/install\.js").*\n/gm,'')
  .replace('<html lang="en">',()=> '<!-- '+fontLicense+' --><html lang="en">')
  .replace('href="/compass.svg"',()=> 'href="'+icon+'"')
  .replaceAll('/art/golden-voyage.webp',()=>assets['/art/golden-voyage.webp'])
  .replace('</head>',()=> '<style>'+css+'</style></head>')
  .replace('<script type="module" src="/src/main.jsx"></script>',()=>
    '<script>globalThis.LUMEN_ASSETS='+JSON.stringify(assets)+'</script><script type="module">'+code.code.replace(/<\/script/gi,'<\\/script')+'</script>');
const out = path.join(root, 'Light Is Like Water.html');
await writeFile(out, html);
console.log('Built ' + path.basename(out) + ' (' + (Buffer.byteLength(html) / 1048576).toFixed(1) + ' MiB), with ' + Object.keys(assets).length + ' embedded assets.');
