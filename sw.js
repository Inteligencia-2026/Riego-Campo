// Guarda la app en el teléfono para abrirla sin señal. Los datos de la finca no pasan por aquí.
const NOMBRE = 'riego-campo-', CACHE = NOMBRE + '4e19fa6ec1', A = ['./', 'app.css', 'app.js', 'config.js', 'github.js', 'motor.js', 'datos.js', 'registro.js', 'manifest.webmanifest', 'icono-192.png', 'icono-512.png', 'icono-180.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(A.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith(NOMBRE) && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  // Si otra página del mismo sitio borró la copia, se vuelve a guardar con la próxima señal.
  const k = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith(caches.open(CACHE).then(async c => { const g = await c.match(k, { ignoreSearch: true }); if (g) return g; const r = await fetch(e.request); if (r.ok) c.put(k, r.clone()); return r; }));
});
