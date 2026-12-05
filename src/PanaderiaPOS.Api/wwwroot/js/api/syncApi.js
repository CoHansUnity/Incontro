import { apiRequest } from './httpClient.js';

export async function checkServerHealth() {
  return apiRequest('/api/health', { method: 'GET' });
}

export async function pullPosSnapshot() {
  return apiRequest('/api/pos/status', { method: 'GET' });
}
