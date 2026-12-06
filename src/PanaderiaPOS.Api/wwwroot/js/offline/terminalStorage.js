const TERMINAL_TOKEN_KEY = 'incontro_terminal_token';
const TERMINAL_NAME_KEY = 'incontro_terminal_name';
const IDB_NAME = 'incontro_terminal_db';
const IDB_STORE = 'kv';

function openTerminalDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbSet(key, value) {
  try {
    const db = await openTerminalDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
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
    // Fallback gracefully to localStorage only
  }
}

async function idbGet(key) {
  try {
    const db = await openTerminalDb();
    const val = await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return val;
  } catch {
    return null;
  }
}

export function getTerminalTokenSync() {
  try {
    return localStorage.getItem(TERMINAL_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getTerminalNameSync() {
  try {
    return localStorage.getItem(TERMINAL_NAME_KEY);
  } catch {
    return null;
  }
}

export async function hydrateTerminalToken() {
  let token = getTerminalTokenSync();
  let name = getTerminalNameSync();

  if (!token) {
    token = await idbGet(TERMINAL_TOKEN_KEY);
    if (token) {
      try { localStorage.setItem(TERMINAL_TOKEN_KEY, token); } catch {}
    }
  }
  if (!name) {
    name = await idbGet(TERMINAL_NAME_KEY);
    if (name) {
      try { localStorage.setItem(TERMINAL_NAME_KEY, name); } catch {}
    }
  }
  return { token, name };
}

export async function saveTerminalToken(token, nombreTerminal) {
  try {
    if (token) {
      localStorage.setItem(TERMINAL_TOKEN_KEY, token);
      if (nombreTerminal) localStorage.setItem(TERMINAL_NAME_KEY, nombreTerminal);
    } else {
      localStorage.removeItem(TERMINAL_TOKEN_KEY);
      localStorage.removeItem(TERMINAL_NAME_KEY);
    }
  } catch {}

  await idbSet(TERMINAL_TOKEN_KEY, token || null);
  await idbSet(TERMINAL_NAME_KEY, nombreTerminal || null);
}

export async function clearTerminalToken() {
  await saveTerminalToken(null, null);
}
