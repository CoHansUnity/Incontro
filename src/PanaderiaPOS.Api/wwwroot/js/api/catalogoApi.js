import { apiDownloadBlob, apiRequest } from './httpClient.js?v=113';

export async function downloadExcelTemplate() {
  const blob = await apiDownloadBlob('/api/catalogo/plantilla-excel');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'plantilla_catalogo_panaderia.xlsx';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function downloadCurrentCatalogExcel() {
  const blob = await apiDownloadBlob('/api/catalogo/exportar-excel');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'catalogo_vigente_incontro.xlsx';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function importExcelFile(file) {
  const formData = new FormData();
  formData.append('archivo', file);

  return apiRequest('/api/catalogo/importar-excel', {
    method: 'POST',
    body: formData
  });
}

export async function fetchPriceHistory(productoId) {
  return apiRequest(`/api/catalogo/historial-precios/${productoId}`, { method: 'GET' });
}

export async function createProducto(payload) {
  return apiRequest('/api/catalogo/productos', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function updateProducto(id, payload) {
  return apiRequest(`/api/catalogo/productos/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload)
  });
}

export async function createCliente(payload) {
  return apiRequest('/api/catalogo/clientes', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function updateCliente(id, payload) {
  return apiRequest(`/api/catalogo/clientes/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload)
  });
}

export async function updateCategoriaOrden(id, orden) {
  return apiRequest(`/api/catalogo/categorias/${id}/orden`, {
    method: 'PUT',
    body: JSON.stringify({ orden: Number(orden) })
  });
}

export async function getProductoExtras(productoId) {
  return apiRequest(`/api/catalogo/productos/${productoId}/extras`);
}

export async function createProductoExtra(productoId, payload) {
  return apiRequest(`/api/catalogo/productos/${productoId}/extras`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function updateProductoExtra(productoId, extraId, payload) {
  return apiRequest(`/api/catalogo/productos/${productoId}/extras/${extraId}`, {
    method: 'PUT',
    body: JSON.stringify(payload)
  });
}

export async function deleteProductoExtra(productoId, extraId) {
  return apiRequest(`/api/catalogo/productos/${productoId}/extras/${extraId}`, {
    method: 'DELETE'
  });
}

export async function copyProductoExtras(productoId, origenProductoId) {
  return apiRequest(`/api/catalogo/productos/${productoId}/extras/copiar-desde/${origenProductoId}`, {
    method: 'POST'
  });
}
