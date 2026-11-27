// Production prepends a content-versioned file list. Vite development stays live.
const build = self.LUMEN_BUILD;
if (build) {
  const cacheName = 'lumen-game-' + build.version;
  const paths = new Set(build.files);
  const shell = build.files.filter(path => path.startsWith('/assets/') ||
    path.startsWith('/icons/') || ['/index.html','/install.js','/manifest.webmanifest','/compass.svg','/art/golden-voyage.webp'].includes(path));
  self.addEventListener('install', event => {
    event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell)));
  });
  self.addEventListener('activate', event => {
    event.waitUntil((async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith('lumen-game-') && key !== cacheName) await caches.delete(key);
      }
      await self.clients.claim();
    })());
  });

  let warming;
  async function cacheGame() {
    const cache = await caches.open(cacheName);
    const cached = new Set((await cache.keys()).map(request => new URL(request.url).pathname));
    const missing = build.files.filter(path => !cached.has(path));
    for (let i = 0; i < missing.length; i += 6) await cache.addAll(missing.slice(i,i+6));
  }
  self.addEventListener('message', event => {
    if (event.data === 'cache-game') {
      warming ??= cacheGame().finally(() => { warming = null; });
      event.waitUntil(warming);
    }
  });
  self.addEventListener('fetch', event => {
    const request = event.request, url = new URL(request.url);
    if (request.method !== 'GET' || url.origin !== self.location.origin) return;
    const path = request.mode === 'navigate' && url.pathname === '/' ? '/index.html' : url.pathname;
    if (!paths.has(path)) return;
    event.respondWith((async () => {
      const cache = await caches.open(cacheName), cached = await cache.match(path);
      if (cached) {
        const range = request.headers.get('Range');
        if (!range) return cached;
        const match = /^bytes=(\d+)-(\d*)$/.exec(range);
        if (!match) return fetch(request);
        const blob = await cached.blob(), start = Number(match[1]);
        const end = match[2] ? Math.min(Number(match[2]),blob.size-1) : blob.size-1;
        if (start > end) return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+blob.size}});
        return new Response(blob.slice(start,end+1),{status:206,headers:{
          'Content-Type':blob.type,'Content-Length':String(end-start+1),'Content-Range':`bytes ${start}-${end}/${blob.size}`,'Accept-Ranges':'bytes'
        }});
      }
      const response = await fetch(request);
      if (response.status === 200) {
        try { await cache.put(path,response.clone()); } catch {}
      }
      return response;
    })());
  });
}
