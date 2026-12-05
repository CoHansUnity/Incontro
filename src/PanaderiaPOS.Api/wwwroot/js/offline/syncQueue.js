import { sqliteClient } from './sqliteClient.js';

export class SyncQueue {
  async enqueue(entityType, entityLocalId, operation, payload) {
    const db = await sqliteClient.ensureDb();
    const entry = {
      entityType,
      entityLocalId,
      operation,
      payloadJson: JSON.stringify(payload),
      createdAt: new Date().toISOString(),
      attempts: 0
    };

    await new Promise((resolve, reject) => {
      const tx = db.transaction(['syncOutbox'], 'readwrite');
      tx.objectStore('syncOutbox').add(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    return entry;
  }

  async listPending() {
    const db = await sqliteClient.ensureDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['syncOutbox'], 'readonly');
      const req = tx.objectStore('syncOutbox').getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async getPendingCount() {
    const db = await sqliteClient.ensureDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['syncOutbox'], 'readonly');
      const req = tx.objectStore('syncOutbox').count();
      req.onsuccess = () => resolve(req.result || 0);
      req.onerror = () => reject(req.error);
    });
  }
}

export const syncQueue = new SyncQueue();
