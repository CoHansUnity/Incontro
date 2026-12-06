import { apiRequest, setAuthToken } from './httpClient.js';
import { getTerminalTokenSync, saveTerminalToken } from '../offline/terminalStorage.js';

export async function loginWithPin(pin) {
  const terminalToken = getTerminalTokenSync();
  const headers = {};
  if (terminalToken) {
    headers['X-Terminal-Token'] = terminalToken;
  }

  const result = await apiRequest('/api/auth/login', {
    method: 'POST',
    headers,
    body: JSON.stringify({ pin })
  });
  setAuthToken(result.token);
  return result;
}

export async function loginRemote(payload) {
  const result = await apiRequest('/api/auth/login-remoto', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
  setAuthToken(result.token);
  if (result.terminalToken) {
    await saveTerminalToken(result.terminalToken, result.nombreTerminal || payload.nombreDispositivo || 'Dispositivo Autorizado');
  }
  return result;
}

export async function vincularTerminal(nombreTerminal, codigoVinculacion) {
  const result = await apiRequest('/api/auth/vincular-terminal', {
    method: 'POST',
    body: JSON.stringify({ nombreTerminal, codigoVinculacion })
  });
  await saveTerminalToken(result.terminalToken, result.nombreTerminal || nombreTerminal);
  return result;
}

export function logoutSession() {
  setAuthToken(null);
}

export async function fetchCurrentSession() {
  return apiRequest('/api/auth/me', { method: 'GET' });
}
