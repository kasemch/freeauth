const hashes = {
  "index.html": "0e9d33717169470906d59ca30710fbee0d6e13b1550078d060fe8b8db974e5a3",
  "manifest.webmanifest": "fe18e19cabefe21ccd9080f93a170bd0c94f8f0ffc4ab7bb01e03f0b412226ce",
  "icon.svg": "cdc20e4306ed61c5f5ab7072b03efc638231bd25779ffcd94de72d6fc3affc80",
  "icon-192.png": "91f55bde23b04825641a9929bd46017f6dd33489c0eccee88d73889af495447b",
  "icon-512.png": "8bffd03e591d9f50605a7876f603268fa6b5747adfbd153264730ca9c1af4955",
  "apple-touch-icon.png": "cfcc3f50fa1dcee473e51bc2213d7305ecae8a05cfb2991913ec584c62a4b488"
};
const scope = new URL(self.registration.scope);
const cacheName = 'freeauth-integrity-' + scope.pathname + '-' + hashes['index.html'];
const denied = () => new Response('FreeAuth: ตรวจสอบไฟล์ไม่ผ่าน กรุณากลับมาใช้รุ่นทางการ', {
  status: 503, headers: {'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}
});

async function verified(response, name) {
  if (!response || response.status !== 200 || response.redirected) return false;
  const digest = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer());
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,'0')).join('') === hashes[name];
}

async function loadAsset(name) {
  const url = new URL(name, scope).href;
  const cache = await caches.open(cacheName);
  let response;
  try {
    response = await fetch(url, {cache:'no-store', redirect:'error'});
  } catch {
    response = await cache.match(url);
  }
  if (!(await verified(response, name))) return denied();
  return response;
}

self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(cacheName);
  for (const name of Object.keys(hashes)) {
    const url = new URL(name, scope).href;
    const response = await fetch(url, {cache:'no-store',redirect:'error'});
    if (!(await verified(response, name))) throw new Error('Asset integrity check failed');
    await cache.put(url, response);
  }
})()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const name = url.pathname.slice(scope.pathname.length) || 'index.html';
  if (event.request.method !== 'GET' || !Object.hasOwn(hashes, name)) {
    if (event.request.mode === 'navigate' || ['script','worker','style'].includes(event.request.destination)) event.respondWith(denied());
    return;
  }
  event.respondWith(loadAsset(name).catch(denied));
});
