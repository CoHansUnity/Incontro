const CACHE_NAME = 'panaderia-pos-shell-v55';
const APP_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/favicon.svg',
  '/manifest.webmanifest',
  '/assets/incontro-hero-bg.jpg',
  '/assets/incontro-logo.jpg',
  '/img/makodevs-logo.png',
  '/css/variables.css?v=55',
  '/css/base.css?v=55',
  '/css/layout.css?v=55',
  '/css/components.css?v=55',
  '/css/auth.css?v=55',
  '/css/superadmin.css?v=55',
  '/css/admin.css?v=55',
  '/css/pos.css?v=55',
  '/css/pos-overlays.css?v=55',
  '/css/modal.css?v=55',
  '/js/app.js?v=55',
  '/js/api/httpClient.js?v=55',
  '/js/api/authApi.js?v=55',
  '/js/api/syncApi.js?v=55',
  '/js/api/catalogoApi.js?v=55',
  '/js/api/folioApi.js?v=55',
  '/js/api/printApi.js?v=55',
  '/js/api/corteApi.js?v=55',
  '/js/api/cajaApi.js?v=55',
  '/js/api/clientesApi.js?v=55',
  '/js/api/soporteApi.js?v=55',
  '/js/api/usuariosApi.js?v=55',
  '/js/offline/schema.js?v=55',
  '/js/offline/opfsStorage.js?v=55',
  '/js/offline/terminalStorage.js?v=55',
  '/js/offline/sqliteClient.js?v=55',
  '/js/offline/syncQueue.js?v=55',
  '/js/ui/toast.js?v=55',
  '/js/ui/uiModal.js?v=55',
  '/js/ui/authView.js?v=55',
  '/js/ui/posView.js?v=55',
  '/js/ui/adminView.js?v=55',
  '/js/ui/clientesView.js?v=55',
  '/js/ui/dashboardCharts.js?v=55',
  '/js/ui/qrGenerator.js?v=55',
  '/js/ui/terminalesWizard.js?v=55',
  '/js/ui/terminalesSection.js?v=55',
  '/js/ui/impresorasSection.js?v=55',
  '/js/services/printClient.js?v=55',
  '/js/services/networkBanner.js?v=55',
  '/js/services/escposFallbackBuilder.js?v=55',
  '/js/utils/foodIcons.js?v=55',
  '/js/utils/ticketPreview.js?v=55',
  '/js/ui/superadminView.js?v=55',
  '/js/ui/cartManager.js?v=55',
  '/js/ui/numpadController.js?v=55',
  '/js/ui/cortesView.js?v=55',
  '/js/ui/denominacionesCounter.js?v=55',
  '/js/ui/movimientosView.js?v=55',
  '/js/ui/soporteView.js?v=55',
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
