import { apiDownloadBlob, apiRequest } from './httpClient.js?v=110';

export async function fetchClientes(q = '', incluirInactivos = false) {
  const qs = new URLSearchParams({
    q,
    incluirInactivos: String(Boolean(incluirInactivos))
  }).toString();
  return apiRequest(`/api/clientes?${qs}`, { method: 'GET' });
}

export async function createCliente(payload) {
  return apiRequest('/api/clientes', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function updateCliente(id, payload) {
  return apiRequest(`/api/clientes/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload)
  });
}

export async function downloadClientesTemplate() {
  const blob = await apiDownloadBlob('/api/admin/clientes/plantilla-excel');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'plantilla_clientes_incontro.xlsx';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function importClientesExcel(file) {
  const form = new FormData();
  form.append('archivo', file);
  return apiRequest('/api/admin/clientes/importar-excel', {
    method: 'POST',
    body: form
  });
}
