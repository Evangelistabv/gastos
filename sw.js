// Sube VERSION cada vez que cambie cualquier archivo de la app; si no, los
// dispositivos donde ya está instalada seguirán usando la copia anterior.
const VERSION = 5;
const PREFIJO = 'gastos-pwa-';
const CACHE = `${PREFIJO}v${VERSION}`;
const ARCHIVOS = [
  './',
  'estilos.css',
  'app.js',
  'db.js',
  'logica.js',
  'ui.js',
  'grafica.js',
  'importar.js',
  'paginas.js',
  'pendientes.js',
  'reglas.js',
  'respaldar.js',
  'respaldo.js',
  'lectores/indice.js',
  'lectores/archivo-pdf.js',
  'lectores/bbva.js',
  'lectores/didi.js',
  'lib/pdfjs/pdf.min.js',
  'lib/pdfjs/pdf.worker.min.js',
  'manifest.json',
  'iconos/icono-192.png',
  'iconos/icono-512.png',
  'iconos/icono-maskable-512.png',
  'iconos/apple-touch-icon.png',
];

self.addEventListener('install', (ev) => {
  // 'reload' evita guardar copias viejas del caché HTTP.
  ev.waitUntil(caches.open(CACHE).then((c) => c.addAll(
    ARCHIVOS.map((a) => new Request(a, { cache: 'reload' })),
  )));
});

self.addEventListener('activate', (ev) => {
  // Solo se tocan los cachés de esta app: el dominio puede alojar otras.
  ev.waitUntil(caches.keys().then((claves) => Promise.all(
    claves.filter((c) => c.startsWith(PREFIJO) && c !== CACHE).map((c) => caches.delete(c)),
  )));
});

self.addEventListener('fetch', (ev) => {
  const { request } = ev;
  const inicio = self.registration.scope;
  if (request.method !== 'GET' || !request.url.startsWith(inicio)) return;
  const url = new URL(request.url);
  const ruta = url.origin + url.pathname;
  const esInicio = request.mode === 'navigate' && (ruta === inicio || ruta === `${inicio}index.html`);
  ev.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const guardado = await cache.match(esInicio ? inicio : request, { ignoreSearch: true });
    return guardado || fetch(request);
  })());
});
