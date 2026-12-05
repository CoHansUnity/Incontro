import { OFFLINE_SQLITE_SCHEMA } from './schema.js';
import { detectPersistenceBackend } from './opfsStorage.js';

class SqliteOfflineClient {
  constructor() {
    this.initialized = false;
    this.persistence = null;
    this.schemaSql = OFFLINE_SQLITE_SCHEMA;
  }

  async init() {
    if (this.initialized) {
      return this.getStatus();
    }

    this.persistence = await detectPersistenceBackend();
    // Phase 2 will mount @sqlite.org/sqlite-wasm worker against OPFS/IndexedDB
    this.initialized = true;
    return this.getStatus();
  }

  getStatus() {
    return {
      initialized: this.initialized,
      backend: this.persistence?.backend || 'Pendiente',
      fileName: this.persistence?.fileName || null
    };
  }
}

export const sqliteClient = new SqliteOfflineClient();
