const OPFS_DB_FILE = 'panaderia-pos-offline.sqlite3';

export async function detectPersistenceBackend() {
  const isSecure = Boolean(window.isSecureContext);
  const hasSharedArrayBuffer = typeof SharedArrayBuffer !== 'undefined';

  if (isSecure && navigator.storage && typeof navigator.storage.getDirectory === 'function') {
    try {
      const root = await navigator.storage.getDirectory();
      const handle = await root.getFileHandle(OPFS_DB_FILE, { create: true });
      return {
        backend: hasSharedArrayBuffer ? 'OPFS+IndexedDB' : 'IndexedDB (OPFS-Ready)',
        label: 'IndexedDB',
        isSecureContext: isSecure,
        opfsAvailable: true,
        fileName: handle.name
      };
    } catch {
      // Fallback to IndexedDB when OPFS is restricted
    }
  }

  return {
    backend: 'IndexedDB (HTTP LAN)',
    label: 'IndexedDB LAN',
    isSecureContext: isSecure,
    opfsAvailable: false,
    fileName: OPFS_DB_FILE
  };
}
