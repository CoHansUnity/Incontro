import { apiDownloadBlob, apiRequest } from './httpClient.js?v=121';

export async function fetchCortePreviewX() {
  return apiRequest('/api/cortes/preview-x', { method: 'GET' });
}

export async function ejecutarCorte(tipoCorte, notas = '', extra = {}) {
  return apiRequest('/api/cortes/ejecutar', {
    method: 'POST',
    timeoutMs: 25000,
    body: JSON.stringify({
      tipoCorte,
      notas,
      fondoSalidaContado: extra.fondoSalidaContado ?? null,
      desgloseCierreJson: extra.desgloseCierreJson ?? null,
      mantenerFondoSiguienteTurno: Boolean(extra.mantenerFondoSiguienteTurno),
      turnoEtiqueta: extra.turnoEtiqueta ?? null
    })
  });
}

export async function fetchCortesHistorial(desde, hasta) {
  const qs = new URLSearchParams({ desde, hasta }).toString();
  return apiRequest(`/api/cortes/historial?${qs}`, { method: 'GET' });
}

export async function downloadCortesExcel(desde, hasta) {
  const qs = new URLSearchParams({ desde, hasta }).toString();
  const blob = await apiDownloadBlob(`/api/cortes/exportar-excel?${qs}`);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `cortes_panaderia_${desde}_${hasta}.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function fetchMovimientosInternos(desde, hasta) {
  const qs = new URLSearchParams({ desde, hasta }).toString();
  return apiRequest(`/api/admin/movimientos?${qs}`, { method: 'GET' });
}

export async function createMovimientoInterno(payload) {
  return apiRequest('/api/admin/movimientos', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function fetchTransferenciasTurno(desde, hasta) {
  const qs = new URLSearchParams({ desde, hasta }).toString();
  return apiRequest(`/api/cortes/transferencias?${qs}`, { method: 'GET' });
}

export async function fetchAuditoriaFoliosRango(desde, hasta) {
  const qs = new URLSearchParams({ desde, hasta }).toString();
  return apiRequest(`/api/cortes/auditoria-folios?${qs}`, { method: 'GET' });
}
