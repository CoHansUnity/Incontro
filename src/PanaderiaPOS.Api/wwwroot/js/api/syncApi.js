import { apiRequest } from './httpClient.js?v=100';
import { sqliteClient } from '../offline/sqliteClient.js?v=100';

export async function checkServerHealth() {
  return apiRequest('/api/health', { method: 'GET', cache: 'no-store' });
}

export async function syncCatalogFromServer() {
  const snapshot = await apiRequest('/api/catalogo/sync', { method: 'GET' });
  const summary = await sqliteClient.replaceCatalogSnapshot(snapshot);
  return { snapshot, summary, fromCache: false };
}

export async function syncOrLoadLocalCatalog() {
  if (navigator.onLine) {
    try {
      return await syncCatalogFromServer();
    } catch {
      // Fall back to local IndexedDB snapshot if server is unreachable
    }
  }

  const [categorias, productos, clientes, meta] = await Promise.all([
    sqliteClient.getCategorias(),
    sqliteClient.getProductos(),
    sqliteClient.getClientes(),
    sqliteClient.getSyncMeta()
  ]);

  return {
    snapshot: { categorias, productos, clientes, syncedAtUtc: meta?.syncedAtUtc || null },
    summary: {
      categoriasCount: categorias.length,
      productosCount: productos.length,
      clientesCount: clientes.length,
      syncedAtUtc: meta?.syncedAtUtc || null
    },
    fromCache: true
  };
}
