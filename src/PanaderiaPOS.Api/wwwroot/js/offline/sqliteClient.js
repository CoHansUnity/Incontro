import { IDB_DB_NAME, IDB_DB_VERSION, IDB_STORES, OFFLINE_SQLITE_SCHEMA } from './schema.js?v=102';
import { detectPersistenceBackend } from './opfsStorage.js?v=102';

function openIndexedDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(IDB_DB_NAME, IDB_DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      for (const [storeName, config] of Object.entries(IDB_STORES)) {
        if (!db.objectStoreNames.contains(storeName)) {
          const store = db.createObjectStore(storeName, {
            keyPath: config.keyPath,
            autoIncrement: Boolean(config.autoIncrement)
          });
          for (const idx of config.indexes || []) {
            store.createIndex(idx.name, idx.keyPath, { unique: Boolean(idx.unique) });
          }
        }
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('No se pudo abrir IndexedDB'));
  });
}

function runTx(db, storeNames, mode, action) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeNames, mode);
    let result;

    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error || new Error('Error en transacción IndexedDB'));
    tx.onabort = () => reject(tx.error || new Error('Transacción IndexedDB abortada'));

    Promise.resolve(action(tx))
      .then((val) => {
        result = val;
      })
      .catch((err) => {
        try { tx.abort(); } catch { /* ignore */ }
        reject(err);
      });
  });
}

function getAllFromStore(store) {
  return new Promise((resolve, reject) => {
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

function getOneFromStore(store, key) {
  return new Promise((resolve, reject) => {
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

class OfflineDatabaseClient {
  constructor() {
    this.initialized = false;
    this.db = null;
    this.persistence = null;
    this.schemaSql = OFFLINE_SQLITE_SCHEMA;
  }

  async init() {
    if (this.initialized && this.db) {
      return this.getStatus();
    }

    this.persistence = await detectPersistenceBackend();
    this.db = await openIndexedDb();
    this.initialized = true;
    return this.getStatus();
  }

  async ensureDb() {
    if (!this.db) {
      await this.init();
    }
    return this.db;
  }

  async replaceCatalogSnapshot(snapshot) {
    const db = await this.ensureDb();
    const categorias = snapshot.categorias || [];
    const productos = snapshot.productos || [];
    const clientes = snapshot.clientes || [];
    const syncedAtUtc = snapshot.syncedAtUtc || new Date().toISOString();

    await runTx(db, ['categorias', 'productos', 'clientes', 'meta'], 'readwrite', (tx) => {
      const catStore = tx.objectStore('categorias');
      const prodStore = tx.objectStore('productos');
      const cliStore = tx.objectStore('clientes');
      const metaStore = tx.objectStore('meta');

      catStore.clear();
      prodStore.clear();
      cliStore.clear();

      for (const c of categorias) catStore.put(c);
      for (const p of productos) prodStore.put(p);
      for (const cl of clientes) cliStore.put(cl);

      metaStore.put({
        key: 'lastCatalogSync',
        syncedAtUtc,
        categoriasCount: categorias.length,
        productosCount: productos.length,
        clientesCount: clientes.length
      });
    });

    return { categoriasCount: categorias.length, productosCount: productos.length, clientesCount: clientes.length, syncedAtUtc };
  }

  async getCategorias() {
    const db = await this.ensureDb();
    return runTx(db, ['categorias'], 'readonly', (tx) => getAllFromStore(tx.objectStore('categorias')));
  }

  async getProductos() {
    const db = await this.ensureDb();
    return runTx(db, ['productos'], 'readonly', (tx) => getAllFromStore(tx.objectStore('productos')));
  }

  async getClientes() {
    const db = await this.ensureDb();
    return runTx(db, ['clientes'], 'readonly', (tx) => getAllFromStore(tx.objectStore('clientes')));
  }

  async saveLocalCliente(cliente) {
    const db = await this.ensureDb();
    return runTx(db, ['clientes'], 'readwrite', (tx) => {
      tx.objectStore('clientes').put(cliente);
    });
  }

  async getSyncMeta() {
    const db = await this.ensureDb();
    return runTx(db, ['meta'], 'readonly', (tx) => getOneFromStore(tx.objectStore('meta'), 'lastCatalogSync'));
  }

  async saveOfflineFolio(folio) {
    const db = await this.ensureDb();
    return runTx(db, ['folios'], 'readwrite', (tx) => {
      tx.objectStore('folios').put(folio);
      return folio;
    });
  }

  async getOfflineFolios() {
    const db = await this.ensureDb();
    return runTx(db, ['folios'], 'readonly', (tx) => getAllFromStore(tx.objectStore('folios')));
  }

  async deleteOfflineFolio(localId) {
    const db = await this.ensureDb();
    return runTx(db, ['folios'], 'readwrite', (tx) => {
      tx.objectStore('folios').delete(localId);
    });
  }

  async pruneSyncedLocalHistory(retentionDays = 30) {
    const db = await this.ensureDb();
    const pendingEntries = await runTx(db, ['syncOutbox'], 'readonly', (tx) => getAllFromStore(tx.objectStore('syncOutbox')));
    const pendingIds = new Set(
      (pendingEntries || [])
        .filter((e) => e && e.entityLocalId)
        .map((e) => String(e.entityLocalId))
    );

    const folios = await this.getOfflineFolios();
    const cutoffMs = Date.now() - Math.max(1, Number(retentionDays || 30)) * 86400000;
    let pruned = 0;

    for (const f of folios || []) {
      if (!f || !f.localId) continue;
      if (pendingIds.has(String(f.localId))) continue;
      if (f.pendingSync === true) continue;

      const ts = new Date(f.fechaCreacion || f.createdAt || f.fecha || 0).getTime();
      if (ts > 0 && ts < cutoffMs) {
        await this.deleteOfflineFolio(f.localId);
        pruned += 1;
      }
    }

    return { pruned };
  }

  async saveTerminalToken(token) {
    const db = await this.ensureDb();
    return runTx(db, ['meta'], 'readwrite', (tx) => {
      tx.objectStore('meta').put({ key: 'terminalToken', value: token });
    });
  }

  async getTerminalToken() {
    const db = await this.ensureDb();
    const row = await runTx(db, ['meta'], 'readonly', (tx) => getOneFromStore(tx.objectStore('meta'), 'terminalToken'));
    return row?.value || null;
  }

  async clearTerminalToken() {
    const db = await this.ensureDb();
    return runTx(db, ['meta'], 'readwrite', (tx) => {
      tx.objectStore('meta').delete('terminalToken');
    });
  }

  async saveAuditMirrorEntry(entry) {
    if (!entry?.clientRequestId) return;
    const db = await this.ensureDb();
    const now = Date.now();
    const maxAgeMs = 86400000;
    const record = { ...entry, savedAt: entry.savedAt || now };

    return runTx(db, ['auditMirror24h'], 'readwrite', async (tx) => {
      const store = tx.objectStore('auditMirror24h');
      const all = await getAllFromStore(store);
      for (const item of all) {
        if (!item?.savedAt || (now - Number(item.savedAt)) > maxAgeMs) {
          store.delete(item.clientRequestId);
        }
      }
      store.put(record);
    });
  }

  async getAuditMirrorEntries() {
    const db = await this.ensureDb();
    const now = Date.now();
    const maxAgeMs = 86400000;
    const all = await runTx(db, ['auditMirror24h'], 'readonly', (tx) => getAllFromStore(tx.objectStore('auditMirror24h')));
    const expired = [];
    const valid = [];
    for (const item of all || []) {
      if (!item?.savedAt || (now - Number(item.savedAt)) > maxAgeMs) {
        if (item?.clientRequestId) expired.push(item.clientRequestId);
      } else {
        valid.push(item);
      }
    }
    if (expired.length) {
      await runTx(db, ['auditMirror24h'], 'readwrite', (tx) => {
        const store = tx.objectStore('auditMirror24h');
        for (const key of expired) store.delete(key);
      });
    }
    return valid;
  }

  getStatus() {
    return {
      initialized: this.initialized,
      backend: this.persistence?.label || 'Pendiente',
      detail: this.persistence?.backend || 'Pendiente',
      isSecureContext: this.persistence?.isSecureContext ?? false
    };
  }
}

export const sqliteClient = new OfflineDatabaseClient();
