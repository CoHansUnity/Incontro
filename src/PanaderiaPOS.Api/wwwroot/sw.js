const CACHE_NAME = 'panaderia-pos-shell-v65';
const APP_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/favicon.svg',
  '/manifest.webmanifest',
  '/assets/incontro-hero-bg.jpg',
  '/assets/incontro-logo.jpg',
  '/img/makodevs-logo.png',
  '/css/variables.css?v=65',
  '/css/base.css?v=65',
  '/css/layout.css?v=65',
  '/css/components.css?v=65',
  '/css/auth.css?v=65',
  '/css/superadmin.css?v=65',
  '/css/admin.css?v=65',
  '/css/pos.css?v=65',
  '/css/pos-overlays.css?v=65',
  '/css/modal.css?v=65',
  '/js/app.js?v=65',
  '/js/api/httpClient.js?v=65',
  '/js/api/authApi.js?v=65',
  '/js/api/syncApi.js?v=65',
  '/js/api/catalogoApi.js?v=65',
  '/js/api/folioApi.js?v=65',
  '/js/api/printApi.js?v=65',
  '/js/api/corteApi.js?v=65',
  '/js/api/cajaApi.js?v=65',
  '/js/api/clientesApi.js?v=65',
  '/js/api/soporteApi.js?v=65',
  '/js/api/usuariosApi.js?v=65',
  '/js/api/reportesApi.js?v=65',
  '/js/offline/schema.js?v=65',
  '/js/offline/opfsStorage.js?v=65',
  '/js/offline/terminalStorage.js?v=65',
  '/js/offline/sqliteClient.js?v=65',
  '/js/offline/syncQueue.js?v=65',
  '/js/ui/toast.js?v=65',
  '/js/ui/uiModal.js?v=65',
  '/js/ui/authView.js?v=65',
  '/js/ui/posView.js?v=65',
  '/js/ui/adminView.js?v=65',
  '/js/ui/clientesView.js?v=65',
  '/js/ui/dashboardCharts.js?v=65',
  '/js/ui/qrGenerator.js?v=65',
  '/js/utils/offlineLeaseManager.js?v=65',
  '/js/ui/terminalesWizard.js?v=65',
  '/js/ui/terminalesSection.js?v=65',
  '/js/ui/impresorasSection.js?v=65',
  '/js/services/printClient.js?v=65',
  '/js/services/networkBanner.js?v=65',
  '/js/services/escposFallbackBuilder.js?v=65',
  '/js/utils/foodIcons.js?v=65',
  '/js/utils/ticketPreview.js?v=65',
  '/js/ui/superadminView.js?v=65',
  '/js/ui/cartManager.js?v=65',
  '/js/ui/numpadController.js?v=65',
  '/js/ui/cortesView.js?v=65',
  '/js/ui/denominacionesCounter.js?v=65',
  '/js/ui/movimientosView.js?v=65',
  '/js/ui/soporteView.js?v=65',
  '/js/ui/entregarFolioModal.js?v=65',
  '/js/ui/reportesView.js?v=65',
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
