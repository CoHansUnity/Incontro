import { apiRequest, setAuthToken } from './httpClient.js?v=106';
import { sqliteClient } from '../offline/sqliteClient.js?v=106';

const TERMINAL_TOKEN_KEY = 'incontro_terminal_token';

export async function getStoredTerminalToken() {
  const fromLs = localStorage.getItem(TERMINAL_TOKEN_KEY);
  if (fromLs) return fromLs;
  try {
    const fromIdb = await sqliteClient.getTerminalToken();
    if (fromIdb) {
      localStorage.setItem(TERMINAL_TOKEN_KEY, fromIdb);
      return fromIdb;
    }
  } catch {
    // Ignore IndexedDB read errors
  }
  return null;
}

export async function saveTerminalToken(token) {
  if (!token) return;
  localStorage.setItem(TERMINAL_TOKEN_KEY, token);
  try {
    await sqliteClient.saveTerminalToken(token);
  } catch {
    // Ignore IndexedDB write errors
  }
}

export async function clearTerminalToken() {
  localStorage.removeItem(TERMINAL_TOKEN_KEY);
  try {
    await sqliteClient.clearTerminalToken();
  } catch {
    // Ignore IndexedDB delete errors
  }
}

export async function loginWithPin(pin) {
  const terminalToken = await getStoredTerminalToken();
  const headers = terminalToken ? { 'X-Terminal-Token': terminalToken } : {};

  const result = await apiRequest('/api/auth/login', {
    method: 'POST',
    headers,
    body: JSON.stringify({ pin })
  });
  setAuthToken(result.token);
  return result;
}

export async function loginRemoto(username, password, recordarDispositivo, nombreDispositivo) {
  const result = await apiRequest('/api/auth/login-remoto', {
    method: 'POST',
    body: JSON.stringify({ username, password, recordarDispositivo, nombreDispositivo })
  });
  setAuthToken(result.token);
  if (result.terminalToken) {
    await saveTerminalToken(result.terminalToken);
  }
  return result;
}

export async function vincularTerminal(codigo, nombreTerminal) {
  const result = await apiRequest('/api/auth/vincular-terminal', {
    method: 'POST',
    body: JSON.stringify({ codigo, nombreTerminal })
  });
  await saveTerminalToken(result.terminalToken);
  return result;
}

export function logoutSession() {
  setAuthToken(null);
}

export async function renovarSesion() {
  const terminalToken = await getStoredTerminalToken();
  const headers = terminalToken ? { 'X-Terminal-Token': terminalToken } : {};
  const result = await apiRequest('/api/auth/renovar', {
    method: 'POST',
    headers
  });
  setAuthToken(result.token);
  return result;
}

export async function fetchCurrentSession() {
  return apiRequest('/api/auth/me', { method: 'GET' });
}
