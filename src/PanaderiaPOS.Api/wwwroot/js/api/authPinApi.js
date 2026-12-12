import { apiRequest } from './httpClient.js?v=107';
import { getTerminalTokenSync, hydrateTerminalToken } from '../offline/terminalStorage.js?v=107';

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
