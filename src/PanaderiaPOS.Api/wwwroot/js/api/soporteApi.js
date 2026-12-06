import { apiRequest } from './httpClient.js?v=33';

export async function fetchTicketsSoporte() {
  return apiRequest('/api/soporte/tickets', { method: 'GET' });
}

export async function createTicketSoporte(payload) {
  return apiRequest('/api/soporte/tickets', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function responderTicketSoporte(id, respuestaSoporte, estado = 'Resuelto') {
  return apiRequest(`/api/soporte/tickets/${id}/responder`, {
    method: 'PATCH',
    body: JSON.stringify({ respuestaSoporte, estado })
  });
}
