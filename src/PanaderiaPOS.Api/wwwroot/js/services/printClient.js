import { apiRequest } from '../api/httpClient.js?v=48';
import { printCorteTicket, printFolioTicket } from '../api/printApi.js?v=48';
import { sqliteClient } from '../offline/sqliteClient.js?v=48';

const PRINTER_CONFIG_KEY = 'incontro_printer_config';

const DEFAULT_CONFIG = {
  id: 1,
  modoImpresion: 'local-bridge',
  ipImpresora: '192.168.1.200',
  puerto: 9100,
  anchoPapelMm: 80,
  corteParcial: true,
  imprimirComandas: true,
  remoteAgentUrl: 'http://localhost:5155'
};

export function getCachedPrinterConfig() {
  try {
    const raw = localStorage.getItem(PRINTER_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return { ...DEFAULT_CONFIG, ...parsed };
      }
    }
  } catch {
    // Ignore storage errors
  }
  return { ...DEFAULT_CONFIG };
}

function setCachedPrinterConfig(cfg) {
  try {
    localStorage.setItem(PRINTER_CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage errors
  }
}

export async function loadPrinterConfig() {
  try {
    if (navigator.onLine) {
      const cfg = await apiRequest('/api/config/impresora', { method: 'GET' });
      if (cfg) {
        setCachedPrinterConfig(cfg);
        return cfg;
      }
    }
  } catch {
    // Fallback to cached config
  }
  return getCachedPrinterConfig();
}

export async function savePrinterConfig(payload) {
  const updated = await apiRequest('/api/config/impresora', {
    method: 'PUT',
    body: JSON.stringify(payload)
  });
  setCachedPrinterConfig(updated);
  return updated;
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function dispatchEscPosBase64({
  base64,
  printerIp,
  printerPort,
  modoImpresion,
  onBrowserOnly
}) {
  const modo = String(modoImpresion || 'local-bridge').toLowerCase();

  if (modo === 'browser-only') {
    if (typeof onBrowserOnly === 'function') {
      onBrowserOnly();
    }
    return { printed: true, channel: 'browser-only' };
  }

  if (modo === 'remote-agent') {
    const res = await apiRequest('/api/print/forward-remote', {
      method: 'POST',
      body: JSON.stringify({ base64, printerIp, printerPort })
    });
    return { printed: true, channel: 'remote-agent', detail: res };
  }

  // Modo: local-bridge (PC Windows PrintAgent -> RawBT HTTP -> rawbt:base64 Android Intent)
  try {
    const winResp = await fetchWithTimeout(
      'http://localhost:5155/api/print/raw',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ base64, printerIp, printerPort })
      },
      1200
    );
    if (winResp.ok) {
      return { printed: true, channel: 'windows-local-agent' };
    }
  } catch {
    // PrintAgent not running locally; try RawBT
  }

  try {
    await fetchWithTimeout(
      'http://localhost:40213/',
      {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain' },
        body: base64
      },
      1500
    );
    return { printed: true, channel: 'rawbt-http-post' };
  } catch {
    // Try RawBT GET endpoint
  }

  try {
    await fetchWithTimeout(
      `http://localhost:40213/print?base64=${encodeURIComponent(base64)}`,
      { method: 'GET', mode: 'no-cors' },
      1500
    );
    return { printed: true, channel: 'rawbt-http-get' };
  } catch {
    // Try native Android scheme if on Android device
  }

  if (/android/i.test(navigator.userAgent || '')) {
    window.location.href = `rawbt:base64,${base64}`;
    return { printed: true, channel: 'rawbt-scheme' };
  }

  throw new Error('No se detectó PrintAgent (puerto 5155) ni RawBT (puerto 40213) activos en este dispositivo.');
}

export async function printFolioByConfig(folio, cajeraNombre = '', options = {}) {
  const cfg = await loadPrinterConfig();

  if (cfg.modoImpresion === 'browser-only') {
    if (typeof options.onBrowserOnly === 'function') options.onBrowserOnly();
    return { printed: true, channel: 'browser-only' };
  }

  if (folio?.id && navigator.onLine) {
    const payload = await apiRequest(`/api/folios/${folio.id}/escpos`, { method: 'GET' });
    if (payload?.base64) {
      const mirrorId = folio.clientRequestId || folio.clienteUuid;
      if (mirrorId) {
        try {
          await sqliteClient.saveAuditMirrorEntry({
            clientRequestId: mirrorId,
            fechaCreacionLocal: folio.fechaCreacion || new Date().toISOString(),
            cajera: cajeraNombre || folio.cajera || 'Cajera',
            clienteNombre: folio.clienteNombre || null,
            clienteTelefono: folio.clienteTelefono || null,
            clienteDireccion: folio.clienteDireccion || null,
            canal: folio.tipoCanal || folio.canal || 'Mostrador',
            metodoPago: folio.metodoPago || 'Efectivo',
            banco: folio.bancoTransferencia || null,
            subtotal: folio.subtotal ?? folio.total ?? 0,
            anticipo: folio.anticipo ?? 0,
            efectivoRecibido: folio.efectivoRecibido ?? null,
            cambio: folio.cambio ?? null,
            notas: folio.notas || null,
            escposBase64: payload.base64,
            detalles: (folio.detalles || []).map((d) => ({
              productoId: d.productoId ?? null,
              productoNombre: d.productoNombre || d.descripcionLibre || null,
              descripcionLibre: d.descripcionLibre || null,
              cantidad: d.cantidad,
              precioUnitario: d.precioUnitario
            }))
          });
        } catch {
          // Ignore mirror update failure
        }
      }

      return dispatchEscPosBase64({
        base64: payload.base64,
        printerIp: payload.printerIp,
        printerPort: payload.printerPort,
        modoImpresion: payload.modoImpresion || cfg.modoImpresion,
        onBrowserOnly: options.onBrowserOnly
      });
    }
  }

  if (folio?.escposBase64) {
    return dispatchEscPosBase64({
      base64: folio.escposBase64,
      printerIp: cfg.ipImpresora,
      printerPort: cfg.puerto,
      modoImpresion: cfg.modoImpresion,
      onBrowserOnly: options.onBrowserOnly
    });
  }

  return printFolioTicket(folio, cajeraNombre);
}

export async function printCorteByConfig(corte, options = {}) {
  const cfg = await loadPrinterConfig();

  if (cfg.modoImpresion === 'browser-only') {
    if (typeof options.onBrowserOnly === 'function') options.onBrowserOnly();
    return { printed: true, channel: 'browser-only' };
  }

  if (corte?.id && navigator.onLine) {
    const payload = await apiRequest(`/api/cortes/${corte.id}/escpos`, { method: 'GET' });
    if (payload?.base64) {
      return dispatchEscPosBase64({
        base64: payload.base64,
        printerIp: payload.printerIp,
        printerPort: payload.printerPort,
        modoImpresion: payload.modoImpresion || cfg.modoImpresion,
        onBrowserOnly: options.onBrowserOnly
      });
    }
  }

  return printCorteTicket(corte);
}

export async function sendTestPrint() {
  const payload = await apiRequest('/api/print/test-payload', { method: 'POST' });
  return dispatchEscPosBase64({
    base64: payload.base64,
    printerIp: payload.printerIp,
    printerPort: payload.printerPort,
    modoImpresion: payload.modoImpresion
  });
}
