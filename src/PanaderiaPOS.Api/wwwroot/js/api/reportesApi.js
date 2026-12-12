import { apiDownloadBlob, apiRequest } from './httpClient.js?v=107';

export async function fetchPedidosProduccion(desde, hasta) {
  const qs = new URLSearchParams({ desde, hasta }).toString();
  return apiRequest(`/api/reportes/pedidos-produccion?${qs}`, { method: 'GET' });
}

export async function downloadExcelAdministrativo(desde, hasta) {
  const qs = new URLSearchParams({ desde, hasta }).toString();
  const blob = await apiDownloadBlob(`/api/reportes/excel-administrativo?${qs}`);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Incontro_Reporte_Admin_${desde}_${hasta}.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
