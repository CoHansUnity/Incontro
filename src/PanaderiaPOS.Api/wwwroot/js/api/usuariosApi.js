import { apiRequest } from './httpClient.js';

export async function fetchUsuarios() {
  return apiRequest('/api/superadmin/usuarios', { method: 'GET' });
}

export async function createUsuario(payload) {
  return apiRequest('/api/superadmin/usuarios', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function updateUsuario(id, payload) {
  return apiRequest(`/api/superadmin/usuarios/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload)
  });
}

export async function changeUsuarioPin(id, pin) {
  return apiRequest(`/api/superadmin/usuarios/${id}/pin`, {
    method: 'PATCH',
    body: JSON.stringify({ pin })
  });
}

export async function changeUsuarioEstado(id, activo) {
  return apiRequest(`/api/superadmin/usuarios/${id}/estado`, {
    method: 'PATCH',
    body: JSON.stringify({ activo })
  });
}
