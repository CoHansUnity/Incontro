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

export async function changeUsuarioCredenciales(id, payload) {
  return apiRequest(`/api/superadmin/usuarios/${id}/credenciales`, {
    method: 'PATCH',
    body: JSON.stringify(payload)
  });
}

export async function changeUsuarioEstado(id, activo) {
  return apiRequest(`/api/superadmin/usuarios/${id}/estado`, {
    method: 'PATCH',
    body: JSON.stringify({ activo })
  });
}

export async function fetchTerminales() {
  return apiRequest('/api/superadmin/terminales', { method: 'GET' });
}

export async function generarCodigoTerminal(nombreTerminalSugerido) {
  return apiRequest('/api/superadmin/terminales/generar-codigo', {
    method: 'POST',
    body: JSON.stringify({ nombreTerminalSugerido })
  });
}

export async function consultarEstadoCodigo(codigoId) {
  return apiRequest(`/api/superadmin/terminales/codigo-estado/${codigoId}`, {
    method: 'GET'
  });
}

export async function revocarTerminal(id) {
  return apiRequest(`/api/superadmin/terminales/${id}/revocar`, {
    method: 'PATCH'
  });
}
