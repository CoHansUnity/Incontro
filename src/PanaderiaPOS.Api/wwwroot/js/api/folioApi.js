import { apiRequest } from './httpClient.js?v=115';

export async function createFolio(payload) {
  return apiRequest('/api/folios', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function fetchFoliosActivos() {
  return apiRequest('/api/folios/activos', { method: 'GET' });
}

export async function fetchFoliosRecientes(limit = 25) {
  return apiRequest(`/api/folios/recientes?limit=${encodeURIComponent(limit)}`, { method: 'GET' });
}

export async function fetchBancos() {
  return apiRequest('/api/bancos', { method: 'GET' });
}

export async function reconcileAuditMirror(folios) {
  return apiRequest('/api/folios/reconcile-mirror', {
    method: 'POST',
    body: JSON.stringify({ folios })
  });
}

export async function fetchPendientesCobro() {
  return apiRequest('/api/folios/pendientes-cobro', { method: 'GET' });
}

export async function fetchMesasAbiertas() {
  return apiRequest('/api/folios/mesas-abiertas', { method: 'GET' });
}

export async function agregarPartidasMesa(id, detalles) {
  return apiRequest(`/api/folios/${id}/agregar-mesa`, {
    method: 'POST',
    body: JSON.stringify(detalles)
  });
}

export async function liquidarFolio(id, metodoOrPayload, motivo = '') {
  const bodyObj = typeof metodoOrPayload === 'object' && metodoOrPayload !== null
    ? metodoOrPayload
    : { metodoPago: metodoOrPayload, motivo };

  return apiRequest(`/api/folios/${id}/liquidar`, {
    method: 'POST',
    body: JSON.stringify(bodyObj)
  });
}

export async function liquidarFoliosLote(payload) {
  return apiRequest('/api/folios/liquidar-lote', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function editarFolio(id, payload) {
  const body = {
    ...(payload || {}),
    rowVersion: payload?.rowVersion ?? null
  };
  return apiRequest(`/api/folios/${id}/editar`, {
    method: 'PATCH',
    body: JSON.stringify(body)
  });
}

export async function cancelarFolio(id, motivo, pin = null) {
  return apiRequest(`/api/folios/${id}/cancelar`, {
    method: 'PATCH',
    body: JSON.stringify({ motivo, pin })
  });
}

export async function verificarTransferencia(id) {
  return apiRequest(`/api/folios/${id}/verificar-transferencia`, {
    method: 'PATCH'
  });
}

export async function fetchFacturasPendientes() {
  return apiRequest('/api/folios/facturas-pendientes');
}

export async function solicitarFacturaFolio(id, payload) {
  return apiRequest(`/api/folios/${id}/solicitar-factura`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function marcarFacturaEmitidaFolio(id) {
  return apiRequest(`/api/folios/${id}/marcar-facturada`, {
    method: 'POST'
  });
}

export async function fetchProgramadosPendientes() {
  return apiRequest('/api/folios/programados-pendientes');
}

export async function darAnticipoFolio(id, payload) {
  return apiRequest(`/api/folios/${id}/anticipo`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function agregarPartidasPedido(id, payload) {
  return apiRequest(`/api/folios/${id}/partidas`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function fetchPendientesValidacion() {
  return apiRequest('/api/folios/pendientes-validacion');
}

export async function validarPagoFolioCaja(id, payload) {
  return apiRequest(`/api/folios/${id}/validar-pago`, {
    method: 'POST',
    body: JSON.stringify(payload || {})
  });
}

export async function validarPagosCajaLote(items, pin) {
  return apiRequest('/api/folios/validar-pagos-caja-lote', {
    method: 'POST',
    body: JSON.stringify({ items, pin })
  });
}

export async function buscarFoliosPeriodo({ desde, hasta, q, estado, page = 1, pageSize = 50 } = {}) {
  const qs = new URLSearchParams();
  if (desde) qs.set('desde', desde);
  if (hasta) qs.set('hasta', hasta);
  if (q) qs.set('q', q);
  if (estado) qs.set('estado', estado);
  qs.set('page', String(page));
  qs.set('pageSize', String(pageSize));
  return apiRequest(`/api/folios/buscar?${qs.toString()}`);
}

export async function fetchFolioByNumero(numeroFolio) {
  return apiRequest(`/api/folios/numero/${encodeURIComponent(numeroFolio)}`, {
    method: 'GET'
  });
}

export async function confirmarEntregaFolio(numeroFolio, pin = null) {
  return apiRequest(`/api/folios/numero/${encodeURIComponent(numeroFolio)}/confirmar-entrega`, {
    method: 'POST',
    body: JSON.stringify({ pin })
  });
}

