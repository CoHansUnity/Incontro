import { apiRequest } from './httpClient.js?v=114';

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

export async function changeUsuarioAutorizaDescuentos(id, puedeAutorizarDescuentos) {
  return apiRequest(`/api/superadmin/usuarios/${id}/autoriza-descuentos`, {
    method: 'PATCH',
    body: JSON.stringify({ puedeAutorizarDescuentos })
  });
}

export async function verifyDiscountAuthPin(pin) {
  return apiRequest('/api/auth/verificar-autorizacion-descuento', {
    method: 'POST',
    body: JSON.stringify({ pin })
  });
}

export async function deleteUsuario(id) {
  return apiRequest(`/api/superadmin/usuarios/${id}`, {
    method: 'DELETE'
  });
}

export async function fetchTerminales() {
  return apiRequest('/api/terminales', { method: 'GET' });
}

export async function generarCodigoVinculacion(nombreTerminalSugerido) {
  return apiRequest('/api/terminales/generar-codigo', {
    method: 'POST',
    body: JSON.stringify({ nombreTerminalSugerido })
  });
}

export async function fetchCodigoEstado(codigoId) {
  return apiRequest(`/api/terminales/codigo-estado/${codigoId}`, { method: 'GET' });
}

export async function revocarTerminal(id) {
  return apiRequest(`/api/terminales/${id}/revocar`, { method: 'PATCH' });
}

export async function deleteTerminal(id) {
  return apiRequest(`/api/terminales/${id}`, { method: 'DELETE' });
}

export async function fetchLicenciaPolicy() {
  return apiRequest('/api/superadmin/licencia', { method: 'GET' });
}

export async function updateLicenciaPolicy(payload) {
  return apiRequest('/api/superadmin/licencia', {
    method: 'PUT',
    body: JSON.stringify(payload)
  });
}
