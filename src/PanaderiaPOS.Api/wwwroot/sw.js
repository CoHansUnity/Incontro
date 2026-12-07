const CACHE_NAME = 'panaderia-pos-shell-v60';
const APP_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/favicon.svg',
  '/manifest.webmanifest',
  '/assets/incontro-hero-bg.jpg',
  '/assets/incontro-logo.jpg',
  '/img/makodevs-logo.png',
  '/css/variables.css?v=60',
  '/css/base.css?v=60',
  '/css/layout.css?v=60',
  '/css/components.css?v=60',
  '/css/auth.css?v=60',
  '/css/superadmin.css?v=60',
  '/css/admin.css?v=60',
  '/css/pos.css?v=60',
  '/css/pos-overlays.css?v=60',
  '/css/modal.css?v=60',
  '/js/app.js?v=60',
  '/js/api/httpClient.js?v=60',
  '/js/api/authApi.js?v=60',
  '/js/api/syncApi.js?v=60',
  '/js/api/catalogoApi.js?v=60',
  '/js/api/folioApi.js?v=60',
  '/js/api/printApi.js?v=60',
  '/js/api/corteApi.js?v=60',
  '/js/api/cajaApi.js?v=60',
  '/js/api/clientesApi.js?v=60',
  '/js/api/soporteApi.js?v=60',
  '/js/api/usuariosApi.js?v=60',
  '/js/offline/schema.js?v=60',
  '/js/offline/opfsStorage.js?v=60',
  '/js/offline/terminalStorage.js?v=60',
  '/js/offline/sqliteClient.js?v=60',
  '/js/offline/syncQueue.js?v=60',
  '/js/ui/toast.js?v=60',
  '/js/ui/uiModal.js?v=60',
  '/js/ui/authView.js?v=60',
  '/js/ui/posView.js?v=60',
  '/js/ui/adminView.js?v=60',
  '/js/ui/clientesView.js?v=60',
  '/js/ui/dashboardCharts.js?v=60',
  '/js/ui/qrGenerator.js?v=60',
  '/js/ui/terminalesWizard.js?v=60',
  '/js/ui/terminalesSection.js?v=60',
  '/js/ui/impresorasSection.js?v=60',
  '/js/services/printClient.js?v=60',
  '/js/services/networkBanner.js?v=60',
  '/js/services/escposFallbackBuilder.js?v=60',
  '/js/utils/foodIcons.js?v=60',
  '/js/utils/ticketPreview.js?v=60',
  '/js/ui/superadminView.js?v=60',
  '/js/ui/cartManager.js?v=60',
  '/js/ui/numpadController.js?v=60',
  '/js/ui/cortesView.js?v=60',
  '/js/ui/denominacionesCounter.js?v=60',
  '/js/ui/movimientosView.js?v=60',
  '/js/ui/soporteView.js?v=60',
  '/views/login.html',
  '/views/pos.html',
  '/views/admin.html',
  '/views/superadmin.html'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL_ASSETS))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('panaderia-pos-shell-') && k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.url.includes('/api/')) {
    return;
  }

  const url = new URL(request.url);
  if (url.pathname === '/sw.js') {
    return;
  }

  // Navegación y vistas HTML: Network-First con timeout de 2500ms y fallback a caché
  const isHtmlNav =
    request.mode === 'navigate' ||
    url.pathname === '/' ||
    url.pathname === '/index.html' ||
    url.pathname.startsWith('/views/');

  if (isHtmlNav) {
    const fallbackKey = request.mode === 'navigate' || url.pathname === '/' ? '/index.html' : url.pathname;
    event.respondWith(
      new Promise((resolve) => {
        let settled = false;
        const fallbackToCache = () => {
          if (settled) return;
          settled = true;
          caches
            .open(CACHE_NAME)
            .then((cache) => cache.match(fallbackKey))
            .then((cached) => resolve(cached || caches.match(fallbackKey, { ignoreSearch: true })));
        };

        const timer = setTimeout(fallbackToCache, 2500);

        fetch(request, { cache: 'no-store' })
          .then((networkResponse) => {
            clearTimeout(timer);
            if (!networkResponse || networkResponse.status >= 500 || !networkResponse.ok) {
              fallbackToCache();
              return;
            }
            if (!settled) {
              settled = true;
              const clone = networkResponse.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(fallbackKey, clone));
              resolve(networkResponse);
            }
          })
          .catch(() => {
            clearTimeout(timer);
            fallbackToCache();
          });
      })
    );
    return;
  }

  // Otros recursos estáticos: Network-First con Cache Fallback
  event.respondWith(
    fetch(request)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.ok) {
          const clone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return networkResponse;
      })
      .catch(() =>
        caches.match(request).then((cached) => cached || caches.match(request, { ignoreSearch: true }))
      )
  );
});
