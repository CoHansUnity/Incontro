import { fetchCurrentSession, logoutSession, renovarSesion } from './api/authApi.js?v=121';
import { createFolio } from './api/folioApi.js?v=121';
import { getAuthToken } from './api/httpClient.js?v=121';
import { checkServerHealth } from './api/syncApi.js?v=121';
import { sqliteClient } from './offline/sqliteClient.js?v=121';
import { syncQueue } from './offline/syncQueue.js?v=121';
import { renderAuthView } from './ui/authView.js?v=121';
import { renderPosView } from './ui/posView.js?v=121';
import { renderAdminView } from './ui/adminView.js?v=121';
import { renderSuperAdminView } from './ui/superadminView.js?v=121';
import { initNetworkBanner, setNetworkOnlineStatus } from './services/networkBanner.js?v=121';
import { checkAndApplyClientResetEpoch } from './services/clientResetSync.js?v=121';
import { showToast } from './ui/toast.js?v=121';
import { validateOfflineLease, renewOfflineLeaseOnline } from './utils/offlineLeaseManager.js?v=121';

const appRoot = document.getElementById('app-root');
const networkBadge = document.getElementById('network-badge');
const sqliteBadge = document.getElementById('sqlite-badge');
const syncQueueBadge = document.getElementById('sync-queue-badge');
const superAdminNav = document.getElementById('superadmin-nav');

const globalNodeFooter = document.getElementById('global-node-footer');
const globalNodeLabel = document.getElementById('global-node-label');

let activeSession = null;
let cachedNodeName = localStorage.getItem('incontro_last_node_name') || '';

async function updateNetworkStatus() {
  if (!networkBadge) return;
  const online = navigator.onLine;
  networkBadge.textContent = online ? 'En línea' : 'Modo Offline';
  networkBadge.className = `badge ${online ? 'badge-online' : 'badge-offline'}`;

  if (online) {
    try {
      const h = await checkServerHealth();
      if (await checkAndApplyClientResetEpoch(h)) return;
      if (h?.node) {
        cachedNodeName = h.node;
        localStorage.setItem('incontro_last_node_name', cachedNodeName);
      }
    } catch {
      // Ignore transient health errors
    }
  }

  const isBackup = /nodo-b|respaldo/i.test(cachedNodeName);
  if (globalNodeLabel) {
    globalNodeLabel.textContent = online
      ? `Servidor: ${cachedNodeName || 'Conectando con servidor...'}`
      : 'Servidor: Sin conexión';
  }
  globalNodeFooter?.classList.toggle('amber', !online || isBackup);
  setNetworkOnlineStatus(online);
}

async function updateSyncQueueBadge() {
  if (!syncQueueBadge) return;
  try {
    const pending = await syncQueue.getPendingCount();
    syncQueueBadge.textContent = `Cola: ${pending}`;
    syncQueueBadge.className = `badge ${pending === 0 ? 'badge-online' : 'badge-offline'}`;
  } catch {
    syncQueueBadge.textContent = 'Cola: 0';
  }
}

async function tryFlushOutbox() {
  if (!navigator.onLine || !getAuthToken()) return;
  const result = await syncQueue.flushPendingFolios(createFolio);
  if (result.synced > 0) {
    showToast(`${result.synced} folio(s) offline sincronizados con SQL Server.`, 'success');
  }
  await updateSyncQueueBadge();
}

function hasActiveCartSale() {
  return document.querySelectorAll('#pos-cart-items .pos-cart-row').length > 0;
}

function showUpdateReadyBanner() {
  if (document.getElementById('sw-update-banner')) return;
  const btn = document.createElement('button');
  btn.id = 'sw-update-banner';
  btn.type = 'button';
  btn.className = 'sw-update-banner';
  btn.textContent = 'Nueva versión lista · Actualizar';
  btn.addEventListener('click', () => window.location.reload());
  document.body.appendChild(btn);
}

async function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    try {
      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (refreshing) return;
        if (hasActiveCartSale()) {
          showUpdateReadyBanner();
          return;
        }
        refreshing = true;
        window.location.reload();
      });

      const reg = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
      await reg.update();

      const FIFTEEN_MIN_MS = 15 * 60 * 1000;
      setInterval(() => {
        if (navigator.onLine) {
          reg.update().catch(() => {});
        }
      }, FIFTEEN_MIN_MS);
    } catch {
      // Service worker registration failure does not block app boot
    }
  }
}

async function showLogin() {
  activeSession = null;
  superAdminNav?.classList.add('hidden');
  await renderAuthView(appRoot, handleAuthenticated);
}

async function navigateSuperAdmin(target) {
  if (!activeSession) return;
  const appShell = appRoot.closest('.app-shell');
  if (target === 'superadmin') {
    appShell?.classList.remove('pos-mode');
    appRoot.classList.remove('app-main-pos');
    await renderSuperAdminView(appRoot, activeSession, showLogin, navigateSuperAdmin);
  } else if (target === 'admin') {
    appShell?.classList.remove('pos-mode');
    appRoot.classList.remove('app-main-pos', 'app-main-fluid');
    await renderAdminView(appRoot, activeSession, showLogin);
  } else {
    appRoot.classList.remove('app-main-fluid');
    await renderPosView(appRoot, activeSession, showLogin, updateSyncQueueBadge, navigateSuperAdmin, (newSession) => {
      activeSession = newSession;
    });
  }
}

async function handleAuthenticated(session) {
  activeSession = session;
  await tryFlushOutbox();

  if (session.rol === 'SuperAdmin') {
    superAdminNav?.classList.remove('hidden');
    await renderSuperAdminView(appRoot, session, showLogin, navigateSuperAdmin);
  } else if (session.rol === 'Administrador' || session.rol === 'Maestro') {
    superAdminNav?.classList.add('hidden');
    await renderAdminView(appRoot, session, showLogin);
  } else {
    superAdminNav?.classList.add('hidden');
    await renderPosView(appRoot, session, showLogin, updateSyncQueueBadge, navigateSuperAdmin, (newSession) => {
      activeSession = newSession;
    });
  }
  await updateSyncQueueBadge();
}

let lastActivityAt = Date.now();
function touchActivity() {
  lastActivityAt = Date.now();
}

function showOfflineLeaseLock(code, message) {
  const overlay = document.getElementById('offline-lease-lock-overlay');
  const titleEl = document.getElementById('offline-lease-lock-title');
  const msgEl = document.getElementById('offline-lease-lock-message');
  const statusEl = document.getElementById('offline-lease-lock-status');
  if (!overlay) return;

  if (titleEl) {
    if (code === 'RELOJ_ALTERADO') titleEl.textContent = 'Reloj del Dispositivo Alterado';
    else if (code === 'TERMINAL_REVOCADA') titleEl.textContent = 'Terminal Revocada';
    else if (code === 'LICENCIA_SUSPENDIDA') titleEl.textContent = 'Licencia Suspendida';
    else titleEl.textContent = 'Vigencia Offline Expirada';
  }
  if (msgEl && message) {
    msgEl.textContent = message;
  }
  if (statusEl) {
    statusEl.textContent = navigator.onLine ? 'Estado: En línea (requiere revalidación)' : 'Estado: Sin conexión a internet';
  }
  overlay.classList.remove('hidden');
}

function hideOfflineLeaseLock() {
  const overlay = document.getElementById('offline-lease-lock-overlay');
  const statusEl = document.getElementById('offline-lease-lock-status');
  overlay?.classList.add('hidden');
  if (statusEl) statusEl.textContent = '';
}

async function checkAndEnforceOfflineLease() {
  if (navigator.onLine && getAuthToken()) {
    try {
      const res = await renewOfflineLeaseOnline();
      if (res.revoked) {
        showOfflineLeaseLock(res.code, res.message);
        await showLogin();
        return false;
      }
      if (res.ok) {
        hideOfflineLeaseLock();
        return true;
      }
    } catch {
      // Fall through to offline lease validation on transient error
    }
  }

  const check = await validateOfflineLease();
  if (!check.valid) {
    // Allow online login screen when there is simply no lease yet on a fresh browser
    if (navigator.onLine && check.code === 'SIN_LEASE') {
      hideOfflineLeaseLock();
      return true;
    }
    showOfflineLeaseLock(check.code, check.message);
    return false;
  }

  hideOfflineLeaseLock();
  return true;
}

function setupSilentSessionRenewal() {
  const events = ['pointerdown', 'keydown', 'touchstart', 'click'];
  for (const evt of events) {
    window.addEventListener(evt, touchActivity, { passive: true });
  }

  const THIRTY_MIN_MS = 30 * 60 * 1000;
  setInterval(async () => {
    if (!activeSession || !getAuthToken() || !navigator.onLine) return;
    if (Date.now() - lastActivityAt > 35 * 60 * 1000) return;
    try {
      const renewed = await renovarSesion();
      if (renewed && renewed.token) {
        activeSession = { ...activeSession, ...renewed };
      }
    } catch {
      // Ignorar errores transitorios para no interrumpir operación en mostrador
    }
  }, THIRTY_MIN_MS);

  const FIVE_MIN_MS = 5 * 60 * 1000;
  setInterval(() => {
    checkAndEnforceOfflineLease().catch(() => {});
  }, FIVE_MIN_MS);
}

function setupOfflineLeaseLockHandlers() {
  const retryBtn = document.getElementById('btn-retry-offline-lease');
  const statusEl = document.getElementById('offline-lease-lock-status');

  window.addEventListener('incontro:lease-revoked', async (ev) => {
    const detail = ev?.detail || {};
    showOfflineLeaseLock(detail.code || 'TERMINAL_REVOCADA', detail.message);
    await showLogin();
  });

  retryBtn?.addEventListener('click', async () => {
    if (!navigator.onLine) {
      if (statusEl) statusEl.textContent = 'Aún sin conexión. Verifica el Wi-Fi o datos e intenta de nuevo.';
      return;
    }

    retryBtn.disabled = true;
    if (statusEl) statusEl.textContent = 'Verificando conexión y licencia con el servidor...';
    try {
      await checkServerHealth();
      if (!getAuthToken()) {
        hideOfflineLeaseLock();
        await showLogin();
        showToast('Conexión restablecida. Inicia sesión para renovar tu licencia offline.', 'info');
        return;
      }

      const res = await renewOfflineLeaseOnline();
      if (res.revoked) {
        showOfflineLeaseLock(res.code, res.message);
        if (statusEl) statusEl.textContent = res.message || 'Acceso bloqueado por el administrador.';
        await showLogin();
        return;
      }

      if (res.ok) {
        hideOfflineLeaseLock();
        showToast('Licencia offline renovada correctamente.', 'success');
        return;
      }

      if (statusEl) statusEl.textContent = res.message || 'No se pudo validar la licencia.';
    } catch {
      if (statusEl) statusEl.textContent = 'El servidor no respondió. Intenta nuevamente en unos segundos.';
    } finally {
      retryBtn.disabled = false;
    }
  });
}

function setupAboutModal() {
  const aboutModal = document.getElementById('about-modal');
  const openBtn = document.getElementById('btn-open-about');
  const closeBtn = document.getElementById('btn-close-about');
  if (!aboutModal || !openBtn) return;

  openBtn.addEventListener('click', () => {
    if (typeof aboutModal.showModal === 'function') {
      aboutModal.showModal();
    } else {
      aboutModal.setAttribute('open', '');
    }
  });

  closeBtn?.addEventListener('click', () => {
    if (typeof aboutModal.close === 'function') {
      aboutModal.close();
    } else {
      aboutModal.removeAttribute('open');
    }
  });

  aboutModal.addEventListener('click', (e) => {
    if (e.target === aboutModal && typeof aboutModal.close === 'function') {
      aboutModal.close();
    }
  });
}

async function bootstrap() {
  if (window.location.search.includes('pin=')) {
    const cleanParams = new URLSearchParams(window.location.search);
    cleanParams.delete('pin');
    const qs = cleanParams.toString();
    window.history.replaceState({}, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
  }

  window.addEventListener('online', async () => {
    await checkAndApplyClientResetEpoch();
    updateNetworkStatus();
    await checkAndEnforceOfflineLease();
    await tryFlushOutbox();
  });
  window.addEventListener('offline', async () => {
    updateNetworkStatus();
    await checkAndEnforceOfflineLease();
  });
  initNetworkBanner();
  updateNetworkStatus();

  document.getElementById('nav-superadmin')?.addEventListener('click', () => navigateSuperAdmin('superadmin'));
  document.getElementById('nav-admin')?.addEventListener('click', () => navigateSuperAdmin('admin'));
  document.getElementById('nav-pos')?.addEventListener('click', () => navigateSuperAdmin('pos'));

  setupAboutModal();
  setupOfflineLeaseLockHandlers();
  setupSilentSessionRenewal();

  await registerServiceWorker();

  if (await checkAndApplyClientResetEpoch()) {
    return;
  }

  const storageStatus = await sqliteClient.init();
  if (sqliteBadge) {
    sqliteBadge.textContent = `Local: ${storageStatus.backend}`;
    sqliteBadge.className = 'badge badge-online';
  }

  try {
    await sqliteClient.pruneSyncedLocalHistory(30);
  } catch {
    // Ignorar errores de poda local en el arranque
  }

  await updateSyncQueueBadge();
  await checkAndEnforceOfflineLease();

  if (getAuthToken() && navigator.onLine) {
    try {
      const me = await fetchCurrentSession();
      if (me && me.rol) {
        await handleAuthenticated(me);
        return;
      }
    } catch {
      logoutSession();
    }
  }

  await showLogin();
}

bootstrap();
