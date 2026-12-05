const DB_NAME = 'panaderia-pos-offline.sqlite3';

export async function detectPersistenceBackend() {
  if (navigator.storage && typeof navigator.storage.getDirectory === 'function') {
    try {
      const root = await navigator.storage.getDirectory();
      const handle = await root.getFileHandle(DB_NAME, { create: true });
      return {
        backend: 'OPFS',
        fileName: handle.name
      };
    } catch {
      // Fallback to IndexedDB when OPFS is restricted
    }
  }

  return {
    backend: 'IndexedDB',
    fileName: DB_NAME
  };
}
