import { apiRequest } from './httpClient.js?v=109';

export async function fetchTurnoActual() {
  return apiRequest('/api/caja/turno-actual', { method: 'GET' });
}

export async function abrirTurnoCaja(payload) {
  return apiRequest('/api/caja/abrir', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function registrarMovimientoCaja(payload) {
  return apiRequest('/api/caja/movimientos', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}
