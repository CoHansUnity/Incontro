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

export async function apiRequest(url, options = {}) {
  const headers = new Headers(options.headers || {});
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;

  if (!isFormData && !headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  const token = getAuthToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(url, {
    ...options,
    headers
  });

  const rawText = await response.text();
  let payload = rawText;
  if (rawText) {
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('json') || rawText.trimStart().startsWith('{') || rawText.trimStart().startsWith('[')) {
      try {
        payload = JSON.parse(rawText);
      } catch {
        payload = rawText;
      }
    }
  }

  if (!response.ok) {
    const data = payload && typeof payload === 'object' ? payload : null;
    const message =
      data?.message ||
      data?.error ||
      data?.detail ||
      data?.title ||
      (typeof payload === 'string' && payload.trim() ? payload.trim() : '') ||
      getFriendlyStatusMessage(response.status);
    const error = new Error(message);
    error.status = response.status;
    error.payload = payload;
    throw error;
  }

  return payload;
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
