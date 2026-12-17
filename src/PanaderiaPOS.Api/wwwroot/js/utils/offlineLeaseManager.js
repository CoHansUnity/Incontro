import { IDB_DB_NAME } from '../offline/schema.js?v=118';
import { clearTerminalToken, getTerminalTokenSync } from '../offline/terminalStorage.js?v=118';

const LEASE_STORAGE_KEY = 'incontro_offline_lease';
const LAST_GOOD_UTC_KEY = 'incontro_last_known_good_utc';
const JWT_STORAGE_KEY = 'panaderia_pos_jwt';
const USER_STORAGE_KEY = 'panaderia_pos_user';
const LEASE_IDB_NAME = 'incontro_lease_db';
const LEASE_IDB_STORE = 'kv';
const CLOCK_SKEW_TOLERANCE_MS = 10 * 60 * 1000;

function openLeaseDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible'));
      return;
    }
    const req = indexedDB.open(LEASE_IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(LEASE_IDB_STORE)) {
        db.createObjectStore(LEASE_IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbSet(key, value) {
  try {
    const db = await openLeaseDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(LEASE_IDB_STORE, 'readwrite');
      const store = tx.objectStore(LEASE_IDB_STORE);
      if (value === null || value === undefined) {
        store.delete(key);
      } else {
        store.put(value, key);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Fallback to localStorage only
  }
}

async function idbGet(key) {
  try {
    const db = await openLeaseDb();
    const val = await new Promise((resolve, reject) => {
      const tx = db.transaction(LEASE_IDB_STORE, 'readonly');
      const req = tx.objectStore(LEASE_IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return val;
  } catch {
    return null;
  }
}

function readLocalLease() {
  try {
    const raw = localStorage.getItem(LEASE_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function readLocalLastGoodUtc() {
  try {
    const raw = localStorage.getItem(LAST_GOOD_UTC_KEY);
    const num = raw ? Number(raw) : 0;
    return Number.isFinite(num) && num > 0 ? num : 0;
  } catch {
    return 0;
  }
}

function writeLocalLastGoodUtc(ms) {
  try {
    localStorage.setItem(LAST_GOOD_UTC_KEY, String(ms));
  } catch {
    // ignore storage quota errors
  }
}

export async function getStoredOfflineLease() {
  const local = readLocalLease();
  if (local && local.token) {
    return local;
  }
  const fromIdb = await idbGet('offlineLease');
  if (fromIdb && fromIdb.token) {
    try {
      localStorage.setItem(LEASE_STORAGE_KEY, JSON.stringify(fromIdb));
    } catch {
      // ignore
    }
    return fromIdb;
  }
  return null;
}

export async function getLastKnownGoodUtc() {
  const local = readLocalLastGoodUtc();
  const fromIdb = Number(await idbGet('lastKnownGoodUtc')) || 0;
  const maxVal = Math.max(local, fromIdb);
  if (maxVal > 0 && local !== maxVal) {
    writeLocalLastGoodUtc(maxVal);
  }
  return maxVal;
}

export async function saveOfflineLease(lease) {
  if (!lease || !lease.token) {
    return;
  }
  try {
    localStorage.setItem(LEASE_STORAGE_KEY, JSON.stringify(lease));
  } catch {
    // ignore
  }
  await idbSet('offlineLease', lease);

  const serverIssuedMs = Date.parse(lease.issuedAtUtc) || Date.now();
  const prev = await getLastKnownGoodUtc();
  const nextLastGood = Math.max(prev, Date.now(), serverIssuedMs);
  writeLocalLastGoodUtc(nextLastGood);
  await idbSet('lastKnownGoodUtc', nextLastGood);
}

export async function advanceMonotonicClockIfValid() {
  const now = Date.now();
  const prev = await getLastKnownGoodUtc();
  if (now > prev) {
    writeLocalLastGoodUtc(now);
    await idbSet('lastKnownGoodUtc', now);
  }
}

export async function validateOfflineLease() {
  const lease = await getStoredOfflineLease();
  if (!lease) {
    return {
      valid: false,
      code: 'SIN_LEASE',
      message: 'No hay una licencia offline vigente en este dispositivo. Conéctate a internet para validar tu terminal.'
    };
  }

  if (String(lease.estadoLicencia || '').toLowerCase() === 'suspendida') {
    return {
      valid: false,
      code: 'LICENCIA_SUSPENDIDA',
      message: lease.mensajeBloqueo || 'Licencia suspendida por el administrador.'
    };
  }

  const now = Date.now();
  const lastKnownGoodUtc = await getLastKnownGoodUtc();
  if (lastKnownGoodUtc > 0 && now < (lastKnownGoodUtc - CLOCK_SKEW_TOLERANCE_MS)) {
    return {
      valid: false,
      code: 'RELOJ_ALTERADO',
      message: 'Se detectó un retroceso en el reloj del dispositivo. Ajusta la fecha y hora o conéctate a internet para revalidar.'
    };
  }

  const expiresMs = Date.parse(lease.expiresAtUtc);
  if (!Number.isFinite(expiresMs) || now > expiresMs) {
    return {
      valid: false,
      code: 'LEASE_EXPIRADO',
      message: lease.mensajeBloqueo || 'La vigencia offline de 7 días ha expirado. Conéctate a internet para renovar la licencia.'
    };
  }

  await advanceMonotonicClockIfValid();
  return {
    valid: true,
    code: null,
    message: null,
    lease
  };
}

function deleteIndexedDbSafe(dbName) {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve();
      return;
    }
    try {
      const req = indexedDB.deleteDatabase(dbName);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function wipeDeviceAuthAndCaches() {
  try {
    localStorage.removeItem(JWT_STORAGE_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
    localStorage.removeItem(LEASE_STORAGE_KEY);
    localStorage.removeItem(LAST_GOOD_UTC_KEY);
  } catch {
    // ignore
  }

  await clearTerminalToken();
  await deleteIndexedDbSafe(LEASE_IDB_NAME);
  await deleteIndexedDbSafe(IDB_DB_NAME);

  if (typeof caches !== 'undefined') {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
    } catch {
      // ignore
    }
  }
}

export async function renewOfflineLeaseOnline() {
  const jwt = sessionStorage.getItem(JWT_STORAGE_KEY) || localStorage.getItem(JWT_STORAGE_KEY);
  if (!jwt) {
    return { ok: false, skipped: true };
  }

  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${jwt}`
  };
  const termToken = getTerminalTokenSync();
  if (termToken) {
    headers['X-Terminal-Token'] = termToken;
  }

  const res = await fetch('/api/auth/renovar-lease-offline', {
    method: 'POST',
    headers,
    body: JSON.stringify({ terminalToken: termToken || null })
  });

  const payload = await res.json().catch(() => null);

  if (res.status === 403 && payload && (payload.code === 'TERMINAL_REVOCADA' || payload.code === 'LICENCIA_SUSPENDIDA')) {
    await wipeDeviceAuthAndCaches();
    return { ok: false, revoked: true, code: payload.code, message: payload.message };
  }

  if (!res.ok) {
    return { ok: false, status: res.status, message: payload?.message || 'Error al renovar licencia offline' };
  }

  if (payload?.offlineLease) {
    await saveOfflineLease(payload.offlineLease);
    return { ok: true, lease: payload.offlineLease };
  }

  return { ok: true, lease: null, estadoLicencia: payload?.estadoLicencia || null };
}
