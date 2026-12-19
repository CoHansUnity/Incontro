import { apiRequest } from './httpClient.js?v=123';
import { getTerminalTokenSync, hydrateTerminalToken } from '../offline/terminalStorage.js?v=123';

export async function verificarPinOperativoApi(pin) {
  let deviceToken = getTerminalTokenSync();
  if (!deviceToken) {
    const hydrated = await hydrateTerminalToken().catch(() => null);
    deviceToken = hydrated?.token || null;
  }
  const headers = deviceToken ? { 'X-Device-Token': deviceToken } : {};
  return apiRequest('/api/auth/verificar-pin', {
    method: 'POST',
    headers,
    body: JSON.stringify({ pin })
  });
}

export async function fetchOperadoresOffline() {
  let deviceToken = getTerminalTokenSync();
  if (!deviceToken) {
    const hydrated = await hydrateTerminalToken().catch(() => null);
    deviceToken = hydrated?.token || null;
  }
  const headers = deviceToken ? { 'X-Device-Token': deviceToken } : {};
  return apiRequest('/api/auth/operadores-offline', {
    method: 'GET',
    headers
  });
}
