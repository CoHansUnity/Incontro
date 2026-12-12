const CACHE_NAME = 'panaderia-pos-shell-v107';
const APP_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/favicon.svg',
  '/manifest.webmanifest',
  '/assets/incontro-hero-bg.jpg',
  '/assets/incontro-logo.jpg',
  '/img/makodevs-logo.png',
  '/css/variables.css?v=107',
  '/css/base.css?v=107',
  '/css/layout.css?v=107',
  '/css/components.css?v=107',
  '/css/auth.css?v=107',
  '/css/superadmin.css?v=107',
  '/css/admin.css?v=107',
  '/css/pos.css?v=107',
  '/css/pos-overlays.css?v=107',
  '/css/pos-cliente-orden.css?v=107',
  '/css/pin-pad.css?v=107',
  '/css/caja-validacion.css?v=107',
  '/css/pizza-extras-nota.css?v=107',
  '/css/modal.css?v=107',
  '/js/app.js?v=107',
  '/js/api/httpClient.js?v=107',
  '/js/api/authApi.js?v=107',
  '/js/api/authPinApi.js?v=107',
  '/js/api/syncApi.js?v=107',
  '/js/api/catalogoApi.js?v=107',
  '/js/api/folioApi.js?v=107',
  '/js/api/printApi.js?v=107',
  '/js/api/corteApi.js?v=107',
  '/js/api/cajaApi.js?v=107',
  '/js/api/clientesApi.js?v=107',
  '/js/api/soporteApi.js?v=107',
  '/js/api/usuariosApi.js?v=107',
  '/js/api/reportesApi.js?v=107',
  '/js/offline/schema.js?v=107',
  '/js/offline/opfsStorage.js?v=107',
  '/js/offline/terminalStorage.js?v=107',
  '/js/offline/sqliteClient.js?v=107',
  '/js/offline/syncQueue.js?v=107',
  '/js/ui/toast.js?v=107',
  '/js/ui/uiModal.js?v=107',
  '/js/ui/pinPadModal.js?v=107',
  '/js/ui/authView.js?v=107',
  '/js/ui/posView.js?v=107',
  '/js/ui/pos/cajaTurnoManager.js?v=107',
  '/js/ui/pos/checkoutModal.js?v=107',
  '/js/ui/pos/foliosBoards.js?v=107',
  '/js/ui/pos/modifiersModal.js?v=107',
  '/js/ui/pos/pastelEventoModal.js?v=107',
  '/js/ui/adminView.js?v=107',
  '/js/ui/adminUsuariosView.js?v=107',
  '/js/ui/clientesView.js?v=107',
  '/js/ui/dashboardCharts.js?v=107',
  '/js/ui/qrGenerator.js?v=107',
  '/js/utils/offlineLeaseManager.js?v=107',
  '/js/ui/terminalesWizard.js?v=107',
  '/js/ui/terminalesSection.js?v=107',
  '/js/ui/impresorasSection.js?v=107',
  '/js/services/printClient.js?v=107',
  '/js/services/pinAuthService.js?v=107',
  '/js/services/networkBanner.js?v=107',
  '/js/services/escposFallbackBuilder.js?v=107',
  '/js/utils/foodIcons.js?v=107',
  '/js/utils/ticketPreview.js?v=107',
  '/js/utils/phoneMask.js?v=107',
  '/js/utils/tablePagination.js?v=107',
  '/img/auth/slide-1-panaderia.webp',
  '/img/auth/slide-2-pasteleria.webp',
  '/img/auth/slide-3-cafeteria.webp',
  '/img/auth/slide-4-pizzeria.webp',
  '/js/ui/superadminView.js?v=107',
  '/js/ui/cartManager.js?v=107',
  '/js/ui/numpadController.js?v=107',
  '/js/ui/cortesView.js?v=107',
  '/js/ui/denominacionesCounter.js?v=107',
  '/js/ui/movimientosView.js?v=107',
  '/js/ui/soporteView.js?v=107',
  '/js/ui/entregarFolioModal.js?v=107',
  '/js/ui/reportesView.js?v=107',
  '/js/ui/cajaValidacionView.js?v=107',
  '/views/login.html',
  '/views/pos.html',
  '/views/admin.html',
  '/views/superadmin.html',
  '/views/partials/pin-pad-modal.html',
  '/views/partials/caja-validacion-panel.html'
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

  // Otros recursos estáticos: Network-First con Cache Fallback también ante 502/503/504
  event.respondWith(
    fetch(request)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.ok) {
          const clone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          return networkResponse;
        }
        return caches
          .match(request)
          .then((cached) => cached || caches.match(request, { ignoreSearch: true }) || networkResponse);
      })
      .catch(() =>
        caches.match(request).then((cached) => cached || caches.match(request, { ignoreSearch: true }))
      )
  );
});
