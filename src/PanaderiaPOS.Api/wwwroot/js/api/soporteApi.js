import { apiRequest } from './httpClient.js?v=100';

export async function fetchTicketsSoporte() {
  return apiRequest('/api/soporte/tickets', { method: 'GET' });
}

export async function createTicketSoporte(payload) {
  return apiRequest('/api/soporte/tickets', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function marcarTicketVista(id) {
  return apiRequest(`/api/soporte/tickets/${id}/marcar-vista`, {
    method: 'POST'
  });
}

export async function responderTicketSoporte(id, respuestaSoporte, estado = 'Evaluada', dictamen = 'Aprobada') {
  return apiRequest(`/api/soporte/tickets/${id}/responder`, {
    method: 'PATCH',
    body: JSON.stringify({ respuestaSoporte, estado, dictamen })
  });
}

export async function sincronizarTicketsHub() {
  return apiRequest('/api/soporte/sincronizar-hub', {
    method: 'POST'
  });
}
