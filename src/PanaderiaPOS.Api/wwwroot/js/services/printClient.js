import { apiRequest } from '../api/httpClient.js?v=100';
import { printCorteTicket } from '../api/printApi.js?v=100';
import { sqliteClient } from '../offline/sqliteClient.js?v=100';
import { buildOfflineEscPosBase64 } from './escposFallbackBuilder.js?v=100';
import { setLocalPrinterStatus } from './networkBanner.js?v=100';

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
  offlineMode = false,
  onBrowserOnly
}) {
  const modo = String(modoImpresion || 'local-bridge').toLowerCase();

  if (modo === 'browser-only') {
    setLocalPrinterStatus(false);
    if (typeof onBrowserOnly === 'function') {
      onBrowserOnly();
    }
    return { printed: true, offlineMode, channel: 'browser-only' };
  }

  if (modo === 'remote-agent') {
    try {
      const res = await apiRequest('/api/print/forward-remote', {
        method: 'POST',
        body: JSON.stringify({ base64, printerIp, printerPort })
      });
      setLocalPrinterStatus(true);
      return { printed: true, offlineMode, channel: 'remote-agent', detail: res };
    } catch (err) {
      setLocalPrinterStatus(false);
      return { printed: false, offlineMode, reason: err?.message || 'RemoteAgent no disponible' };
    }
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
      setLocalPrinterStatus(true);
      return { printed: true, offlineMode, channel: 'windows-local-agent' };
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
    setLocalPrinterStatus(true);
    return { printed: true, offlineMode, channel: 'rawbt-http-post' };
  } catch {
    // Try RawBT GET endpoint
  }

  try {
    await fetchWithTimeout(
      `http://localhost:40213/print?base64=${encodeURIComponent(base64)}`,
      { method: 'GET', mode: 'no-cors' },
      1500
    );
    setLocalPrinterStatus(true);
    return { printed: true, offlineMode, channel: 'rawbt-http-get' };
  } catch {
    // Try native Android scheme if on Android device
  }

  if (/android/i.test(navigator.userAgent || '')) {
    window.location.href = `rawbt:base64,${base64}`;
    setLocalPrinterStatus(true);
    return { printed: true, offlineMode, channel: 'rawbt-scheme' };
  }

  setLocalPrinterStatus(false);
  return {
    printed: false,
    offlineMode,
    reason: 'No se detectó PrintAgent (puerto 5155) ni RawBT (puerto 40213) activos en este dispositivo.'
  };
}

async function persistMirrorBase64(folio, cajeraNombre, base64, printPending) {
  const mirrorId = folio?.clientRequestId || folio?.clienteUuid;
  if (!mirrorId) return;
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
      escposBase64: base64,
      printPending: Boolean(printPending),
      detalles: (folio.detalles || []).map((d) => ({
        productoId: d.productoId ?? null,
        productoNombre: d.productoNombre || d.descripcionLibre || null,
        descripcionLibre: d.descripcionLibre || null,
        cantidad: d.cantidad,
        precioUnitario: d.precioUnitario,
        destinoImpresion: d.destinoImpresion || 'Cocina',
        notas: d.notas || null
      }))
    });
  } catch {
    // Ignore mirror persistence failure
  }
}

export async function printFolioByConfig(folio, cajeraNombre = '', options = {}) {
  const cfg = await loadPrinterConfig();

  if (cfg.modoImpresion === 'browser-only') {
    setLocalPrinterStatus(false);
    if (typeof options.onBrowserOnly === 'function') options.onBrowserOnly();
    return { printed: true, offlineMode: !navigator.onLine, channel: 'browser-only' };
  }

  let base64 = null;
  let printerIp = cfg.ipImpresora;
  let printerPort = cfg.puerto;
  let modoImpresion = cfg.modoImpresion;
  let offlineMode = !navigator.onLine;

  if (folio?.id && navigator.onLine) {
    try {
      const payload = await apiRequest(`/api/folios/${folio.id}/escpos`, { method: 'GET' });
      if (payload?.base64) {
        base64 = payload.base64;
        printerIp = payload.printerIp || printerIp;
        printerPort = payload.printerPort || printerPort;
        modoImpresion = payload.modoImpresion || modoImpresion;
      }
    } catch {
      offlineMode = true;
    }
  }

  if (!base64) {
    base64 = folio?.escposBase64 || buildOfflineEscPosBase64(folio, cajeraNombre, cfg);
  }

  const result = await dispatchEscPosBase64({
    base64,
    printerIp,
    printerPort,
    modoImpresion,
    offlineMode,
    onBrowserOnly: options.onBrowserOnly
  });

  await persistMirrorBase64(folio, cajeraNombre, base64, !result.printed);
  return result;
}

export async function printCorteByConfig(corte, options = {}) {
  const cfg = await loadPrinterConfig();

  if (cfg.modoImpresion === 'browser-only') {
    if (typeof options.onBrowserOnly === 'function') options.onBrowserOnly();
    return { printed: true, offlineMode: !navigator.onLine, channel: 'browser-only' };
  }

  if (corte?.id && navigator.onLine) {
    try {
      const payload = await apiRequest(`/api/cortes/${corte.id}/escpos`, { method: 'GET' });
      if (payload?.base64) {
        return dispatchEscPosBase64({
          base64: payload.base64,
          printerIp: payload.printerIp,
          printerPort: payload.printerPort,
          modoImpresion: payload.modoImpresion || cfg.modoImpresion,
          offlineMode: false,
          onBrowserOnly: options.onBrowserOnly
        });
      }
    } catch {
      // Fallback below
    }
  }

  try {
    await printCorteTicket(corte);
    return { printed: true, offlineMode: !navigator.onLine, channel: 'print-agent-corte' };
  } catch (err) {
    return { printed: false, offlineMode: !navigator.onLine, reason: err?.message || 'Impresora no disponible' };
  }
}

export async function sendTestPrint() {
  const payload = await apiRequest('/api/print/test-payload', { method: 'POST' });
  const res = await dispatchEscPosBase64({
    base64: payload.base64,
    printerIp: payload.printerIp,
    printerPort: payload.printerPort,
    modoImpresion: payload.modoImpresion,
    offlineMode: false
  });
  if (!res.printed) {
    throw new Error(res.reason || 'No se detectó la app puente local activa.');
  }
  return res;
}
