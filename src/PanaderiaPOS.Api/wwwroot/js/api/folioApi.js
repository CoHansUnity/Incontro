import { apiRequest } from './httpClient.js?v=32';

export async function createFolio(payload) {
  return apiRequest('/api/folios', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function fetchFoliosActivos() {
  return apiRequest('/api/folios/activos', { method: 'GET' });
}

export async function liquidarFolio(id, metodoPago, motivo = '') {
  return apiRequest(`/api/folios/${id}/liquidar`, {
    method: 'PATCH',
    body: JSON.stringify({ metodoPago, motivo })
  });
}

export async function editarFolio(id, payload) {
  return apiRequest(`/api/folios/${id}/editar`, {
    method: 'PATCH',
    body: JSON.stringify(payload)
  });
}

export async function cancelarFolio(id, motivo) {
  return apiRequest(`/api/folios/${id}/cancelar`, {
    method: 'PATCH',
    body: JSON.stringify({ motivo })
  });
}

export async function verificarTransferencia(id) {
  return apiRequest(`/api/folios/${id}/verificar-transferencia`, {
    method: 'PATCH'
  });
}
