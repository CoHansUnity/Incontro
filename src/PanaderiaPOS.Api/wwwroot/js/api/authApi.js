import { apiRequest, setAuthToken } from './httpClient.js';

export async function loginWithPin(pin) {
  const result = await apiRequest('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ pin })
  });
  setAuthToken(result.token);
  return result;
}

export function logoutSession() {
  setAuthToken(null);
}

export async function fetchCurrentSession() {
  return apiRequest('/api/auth/me', { method: 'GET' });
}
