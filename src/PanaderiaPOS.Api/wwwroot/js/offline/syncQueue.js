export class SyncQueue {
  constructor() {
    this.pendingCount = 0;
  }

  async enqueue(entityType, entityLocalId, operation, payload) {
    this.pendingCount += 1;
    return {
      entityType,
      entityLocalId,
      operation,
      payload,
      queuedAt: new Date().toISOString()
    };
  }

  getPendingCount() {
    return this.pendingCount;
  }
}

export const syncQueue = new SyncQueue();
