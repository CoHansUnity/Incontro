import { setNetworkOnlineStatus } from '../services/networkBanner.js?v=118';
import { saveOfflineLease, wipeDeviceAuthAndCaches } from '../utils/offlineLeaseManager.js?v=118';

const TOKEN_STORAGE_KEY = 'panaderia_pos_jwt';

const HTTP_STATUS_MESSAGES = {
  401: 'Credenciales incorrectas o dispositivo sin autorización.',
  403: 'No tienes permisos para realizar esta acción.',
  404: 'No se encontró el recurso solicitado.',
  429: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.',
  500: 'El servidor tardó en responder. Intenta de nuevo en unos segundos.',
  502: 'El servidor tardó en responder. Intenta de nuevo en unos segundos.',
  503: 'El servidor tardó en responder. Intenta de nuevo en unos segundos.'
};

function getFriendlyStatusMessage(status) {
  return HTTP_STATUS_MESSAGES[status] || 'Ocurrió un problema al conectar con el servidor. Intenta de nuevo.';
}

export function getAuthToken() {
  return sessionStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setAuthToken(token) {
  if (token) {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

const RETRY_MESSAGE = 'El servidor está reiniciando o cambiando de nodo. Intenta de nuevo en unos segundos.';

function looksLikeHtml(text, contentType) {
  if (contentType && contentType.toLowerCase().includes('text/html')) return true;
  if (typeof text !== 'string') return false;
  const trimmed = text.trimStart();
  return /^<!doctype/i.test(trimmed) || /^<html/i.test(trimmed);
}

function isTransientStatus(status) {
  return status === 502 || status === 503 || status === 504;
}

function shouldRetryRequest(url, options) {
  const method = String(options.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD') return true;
  return typeof url === 'string' && url.includes('/api/auth/login');
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function apiRequest(url, options = {}) {
  const canRetry = shouldRetryRequest(url, options);

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const headers = new Headers(options.headers || {});
    const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;

    if (!isFormData && !headers.has('Content-Type') && options.body) {
      headers.set('Content-Type', 'application/json');
    }

    const token = getAuthToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    let response;
    const timeoutMs = Number(options.timeoutMs || 0);
    const controller = timeoutMs > 0 && !options.signal ? new AbortController() : null;
    const timerId = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const fetchOptions = { ...options, headers };
      delete fetchOptions.timeoutMs;
      if (controller) fetchOptions.signal = controller.signal;
      response = await fetch(url, fetchOptions);
    } catch (networkErr) {
      if (timerId) clearTimeout(timerId);
      if (canRetry && attempt === 0) {
        await delay(1200);
        continue;
      }
      setNetworkOnlineStatus(false);
      throw networkErr;
    } finally {
      if (timerId) clearTimeout(timerId);
    }

    const contentType = response.headers.get('content-type') || '';
    const rawText = await response.text();
    const htmlBody = looksLikeHtml(rawText, contentType);

    if ((isTransientStatus(response.status) || htmlBody) && canRetry && attempt === 0) {
      await delay(1200);
      continue;
    }

    if (isTransientStatus(response.status) || htmlBody) {
      setNetworkOnlineStatus(false);
      const error = new Error(RETRY_MESSAGE);
      error.status = response.status || 503;
      throw error;
    }

    setNetworkOnlineStatus(true);

    let payload = rawText;
    if (rawText && (contentType.includes('json') || rawText.trimStart().startsWith('{') || rawText.trimStart().startsWith('['))) {
      try {
        payload = JSON.parse(rawText);
      } catch {
        payload = rawText;
      }
    }

    if (!response.ok) {
      const data = payload && typeof payload === 'object' ? payload : null;
      if (response.status === 403 && data && (data.code === 'TERMINAL_REVOCADA' || data.code === 'LICENCIA_SUSPENDIDA')) {
        await wipeDeviceAuthAndCaches();
        window.dispatchEvent(new CustomEvent('incontro:lease-revoked', {
          detail: { code: data.code, message: data.message }
        }));
      }
      const rawSafe = typeof payload === 'string' && !looksLikeHtml(payload, contentType) ? payload.trim() : '';
      const message =
        data?.message ||
        data?.error ||
        data?.detail ||
        data?.title ||
        rawSafe ||
        getFriendlyStatusMessage(response.status);
      const error = new Error(message);
      error.status = response.status;
      error.payload = payload;
      throw error;
    }

    if (payload && typeof payload === 'object' && payload.offlineLease) {
      await saveOfflineLease(payload.offlineLease);
    }

    return payload;
  }
}

export async function apiDownloadBlob(url) {
  const headers = new Headers();
  const token = getAuthToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(url, { method: 'GET', headers });
  if (!response.ok) {
    throw new Error(getFriendlyStatusMessage(response.status));
  }

  return response.blob();
}
