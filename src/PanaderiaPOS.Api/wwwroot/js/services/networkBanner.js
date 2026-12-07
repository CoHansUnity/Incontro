let bannerEl = null;
let wasOffline = typeof navigator !== 'undefined' ? !navigator.onLine : false;
let currentOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
let localPrinterOk = true;
let reconnectTimer = null;

function getBannerEl() {
  if (!bannerEl && typeof document !== 'undefined') {
    bannerEl = document.getElementById('offline-status-banner');
  }
  return bannerEl;
}

function renderBanner() {
  const el = getBannerEl();
  if (!el) return;

  if (!currentOnline) {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    wasOffline = true;
    el.classList.remove('hidden', 'is-reconnected', 'is-amber', 'is-alert');
    if (localPrinterOk) {
      el.classList.add('is-amber');
      el.textContent = '⚠️ MODO LOCAL (SIN INTERNET): Tus ventas se están guardando en esta tablet y se subirán solas al volver la conexión · Impresora local disponible.';
    } else {
      el.classList.add('is-alert');
      el.textContent = '⚠️ MODO LOCAL (SIN INTERNET): Ventas guardadas en tablet · Impresora no disponible por falla de red (podrás reimprimir en "Tickets" al restablecer).';
    }
    return;
  }

  if (wasOffline) {
    wasOffline = false;
    el.classList.remove('hidden', 'is-amber', 'is-alert');
    el.classList.add('is-reconnected');
    el.textContent = '✅ Conexión restablecida — Sincronizando ventas locales con el servidor...';
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(() => {
      el.classList.add('hidden');
      el.classList.remove('is-reconnected');
      reconnectTimer = null;
    }, 4000);
  } else if (!reconnectTimer) {
    el.classList.add('hidden');
  }
}

export function setNetworkOnlineStatus(isOnline) {
  currentOnline = Boolean(isOnline);
  renderBanner();
}

export function setLocalPrinterStatus(isOk) {
  localPrinterOk = Boolean(isOk);
  if (!currentOnline) {
    renderBanner();
  }
}

export function initNetworkBanner() {
  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => setNetworkOnlineStatus(true));
    window.addEventListener('offline', () => setNetworkOnlineStatus(false));
  }
  renderBanner();
}
