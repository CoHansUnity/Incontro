import { checkServerHealth } from '../api/syncApi.js?v=122';
import { IDB_DB_NAME, IDB_DB_VERSION } from '../offline/schema.js?v=122';

const RESET_EPOCH_KEY = 'incontro_client_reset_epoch';

const TRANSACTIONAL_STORES = [
  'folios',
  'folioDetalles',
  'syncOutbox',
  'auditMirror24h'
];

const TRANSACTIONAL_LOCAL_STORAGE_KEYS = [
  'incontro_turno_local',
  'incontro_pending_prints',
  'incontro_pos_cart',
  'incontro_cart_draft'
];

function clearTransactionalStoresInIdb() {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    try {
      const openReq = indexedDB.open(IDB_DB_NAME, IDB_DB_VERSION);
      openReq.onupgradeneeded = (event) => {
        // Do not create an empty DB before sqliteClient.init() runs its schema setup.
        try { event.target.transaction.abort(); } catch {}
      };
      openReq.onerror = () => resolve();
      openReq.onsuccess = () => {
        const db = openReq.result;
        const storesToClear = TRANSACTIONAL_STORES.filter((name) =>
          db.objectStoreNames.contains(name)
        );
        if (storesToClear.length === 0) {
          db.close();
          resolve();
          return;
        }

        try {
          const tx = db.transaction(storesToClear, 'readwrite');
          for (const storeName of storesToClear) {
            tx.objectStore(storeName).clear();
          }
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => {
            db.close();
            resolve();
          };
          tx.onabort = () => {
            db.close();
            resolve();
          };
        } catch {
          db.close();
          resolve();
        }
      };
    } catch {
      resolve();
    }
  });
}

function clearTransactionalLocalStorage() {
  for (const key of TRANSACTIONAL_LOCAL_STORAGE_KEYS) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore storage errors
    }
  }
}

/**
 * Compares server ClientResetEpoch against localStorage.
 * Clears ONLY offline queues, cached folios, pending prints, and local cart/turno drafts,
 * preserving terminal pairing token (incontro_terminal_token) and UI preferences.
 */
export async function checkAndApplyClientResetEpoch(healthPayload = null) {
  if (!navigator.onLine) return false;

  let health = healthPayload;
  if (!health) {
    try {
      health = await checkServerHealth();
    } catch {
      return false;
    }
  }

  const serverEpoch = String(health?.clientResetEpoch || '').trim();
  if (!serverEpoch) return false;

  let localEpoch = '';
  try {
    localEpoch = localStorage.getItem(RESET_EPOCH_KEY) || '';
  } catch {
    return false;
  }

  if (localEpoch === serverEpoch) {
    return false;
  }

  await clearTransactionalStoresInIdb();
  clearTransactionalLocalStorage();

  try {
    localStorage.setItem(RESET_EPOCH_KEY, serverEpoch);
  } catch {
    return false;
  }

  window.location.reload();
  return true;
}
