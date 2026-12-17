const CACHE_NAME = 'panaderia-pos-shell-v119';
const APP_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/favicon.svg',
  '/manifest.webmanifest',
  '/assets/incontro-hero-bg.jpg',
  '/assets/incontro-logo.jpg',
  '/img/makodevs-logo.png',
  '/css/variables.css?v=119',
  '/css/base.css?v=119',
  '/css/layout.css?v=119',
  '/css/components.css?v=119',
  '/css/auth.css?v=119',
  '/css/superadmin.css?v=119',
  '/css/admin.css?v=119',
  '/css/pos.css?v=119',
  '/css/pos-overlays.css?v=119',
  '/css/pos-cliente-orden.css?v=119',
  '/css/pin-pad.css?v=119',
  '/css/caja-validacion.css?v=119',
  '/css/pizza-extras-nota.css?v=119',
  '/css/ticket-edicion.css?v=119',
  '/css/predictive-inputs.css?v=119',
  '/css/admin-catalogo-edit.css?v=119',
  '/css/producto-extras.css?v=119',
  '/css/liquidados-corte-x.css?v=119',
  '/css/modal.css?v=119',
  '/js/app.js?v=119',
  '/js/api/httpClient.js?v=119',
  '/js/api/authApi.js?v=119',
  '/js/api/authPinApi.js?v=119',
  '/js/api/syncApi.js?v=119',
  '/js/api/catalogoApi.js?v=119',
  '/js/api/folioApi.js?v=119',
  '/js/api/printApi.js?v=119',
  '/js/api/corteApi.js?v=119',
  '/js/api/cajaApi.js?v=119',
  '/js/api/clientesApi.js?v=119',
  '/js/api/soporteApi.js?v=119',
  '/js/api/usuariosApi.js?v=119',
  '/js/api/reportesApi.js?v=119',
  '/js/offline/schema.js?v=119',
  '/js/offline/opfsStorage.js?v=119',
  '/js/offline/terminalStorage.js?v=119',
  '/js/offline/sqliteClient.js?v=119',
  '/js/offline/syncQueue.js?v=119',
  '/js/ui/toast.js?v=119',
  '/js/ui/uiModal.js?v=119',
  '/js/ui/pinPadModal.js?v=119',
  '/js/ui/authView.js?v=119',
  '/js/ui/posView.js?v=119',
  '/js/ui/pos/cajaTurnoManager.js?v=119',
  '/js/ui/pos/checkoutModal.js?v=119',
  '/js/ui/pos/foliosBoards.js?v=119',
  '/js/ui/pos/modifiersModal.js?v=119',
  '/js/ui/pos/pastelEventoModal.js?v=119',
  '/js/ui/pos/productoExtrasModal.js?v=119',
  '/js/ui/pos/liquidadosCorteXModal.js?v=119',
  '/js/ui/adminView.js?v=119',
  '/js/ui/admin/productoExtrasAdminModal.js?v=119',
  '/js/ui/admin/cancelacionesAdminView.js?v=119',
  '/js/ui/admin/facturasAdminView.js?v=119',
  '/js/ui/admin/pedidosFoliosAdminView.js?v=119',
  '/js/ui/admin/noCapturadosAdminView.js?v=119',
  '/js/ui/adminUsuariosView.js?v=119',
  '/js/ui/clientesView.js?v=119',
  '/js/ui/dashboardCharts.js?v=119',
  '/js/ui/qrGenerator.js?v=119',
  '/js/utils/offlineLeaseManager.js?v=119',
  '/js/ui/terminalesWizard.js?v=119',
  '/js/ui/terminalesSection.js?v=119',
  '/js/ui/impresorasSection.js?v=119',
  '/js/services/printClient.js?v=119',
  '/js/services/pinAuthService.js?v=119',
  '/js/services/networkBanner.js?v=119',
  '/js/services/escposFallbackBuilder.js?v=119',
  '/js/services/textPredictorService.js?v=119',
  '/js/utils/foodIcons.js?v=119',
  '/js/utils/ticketPreview.js?v=119',
  '/js/utils/phoneMask.js?v=119',
  '/js/utils/tablePagination.js?v=119',
  '/img/auth/slide-1-panaderia.webp',
  '/img/auth/slide-2-pasteleria.webp',
  '/img/auth/slide-3-cafeteria.webp',
  '/img/auth/slide-4-pizzeria.webp',
  '/js/ui/superadminView.js?v=119',
  '/js/ui/cartManager.js?v=119',
  '/js/ui/numpadController.js?v=119',
  '/js/ui/cortesView.js?v=119',
  '/js/ui/denominacionesCounter.js?v=119',
  '/js/ui/movimientosView.js?v=119',
  '/js/ui/soporteView.js?v=119',
  '/js/ui/entregarFolioModal.js?v=119',
  '/js/ui/reportesView.js?v=119',
  '/js/ui/cajaValidacionView.js?v=119',
  '/js/ui/buscarTicketsModal.js?v=119',
  '/views/login.html',
  '/views/pos.html',
  '/views/admin.html',
  '/views/superadmin.html',
  '/views/partials/pin-pad-modal.html',
  '/views/partials/caja-validacion-panel.html',
  '/views/partials/buscar-tickets-modal.html',
  '/views/partials/producto-extras-modal.html',
  '/views/partials/liquidados-corte-x-modal.html'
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
