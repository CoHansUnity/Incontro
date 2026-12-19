import { fetchOperadoresOffline, verificarPinOperativoApi } from '../api/authPinApi.js?v=122';

const OPERATOR_PIN_CACHE_KEY = 'incontro_operator_pin_cache';
const OFFLINE_OPERATORS_KEY = 'incontro_offline_operators_v1';

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);

function sha256HexFallback(text) {
  const bytes = new TextEncoder().encode(String(text));
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);
  const rotr = (n, x) => (x >>> n) | (x << (32 - n));

  for (let i = 0; i < paddedLen; i += 64) {
    for (let t = 0; t < 16; t++) w[t] = view.getUint32(i + t * 4, false);
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(7, w[t - 15]) ^ rotr(18, w[t - 15]) ^ (w[t - 15] >>> 3);
      const s1 = rotr(17, w[t - 2]) ^ rotr(19, w[t - 2]) ^ (w[t - 2] >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[t] + w[t]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((v) => v.toString(16).padStart(8, '0'))
    .join('');
}

async function hashTextHex(text) {
  if (window.crypto?.subtle) {
    const bytes = new TextEncoder().encode(String(text));
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return sha256HexFallback(text);
}

function readOfflinePinCache() {
  try {
    const raw = localStorage.getItem(OPERATOR_PIN_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeOfflinePinCache(map) {
  try {
    localStorage.setItem(OPERATOR_PIN_CACHE_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota errors
  }
}

function readOfflineOperators() {
  try {
    const raw = localStorage.getItem(OFFLINE_OPERATORS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeOfflineOperators(list) {
  try {
    localStorage.setItem(OFFLINE_OPERATORS_KEY, JSON.stringify(Array.isArray(list) ? list : []));
  } catch {
    // Ignore quota errors
  }
}

function readActiveSessionFallback() {
  try {
    const raw = sessionStorage.getItem('panaderia_pos_session') || localStorage.getItem('panaderia_pos_session');
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s || typeof s !== 'object') return null;
    return {
      usuarioId: Number(s.usuarioId || s.id || 1),
      nombre: s.nombre || 'Cajera',
      rol: s.rol || 'Cajera'
    };
  } catch {
    return null;
  }
}

export async function syncOfflineOperators() {
  if (!navigator.onLine) return readOfflineOperators();
  try {
    const list = await fetchOperadoresOffline();
    if (Array.isArray(list)) {
      writeOfflineOperators(list);
      return list;
    }
  } catch {
    // Ignore transient sync failures
  }
  return readOfflineOperators();
}

export async function validateOperatorPin(pin) {
  const cleanPin = String(pin || '').trim();
  if (!/^\d{6,8}$/.test(cleanPin)) {
    throw new Error('El PIN debe tener entre 6 y 8 dígitos numéricos.');
  }

  if (navigator.onLine) {
    try {
      const res = await verificarPinOperativoApi(cleanPin);
      if (res?.usuarioId) {
        const hash = await hashTextHex(cleanPin);
        const cache = readOfflinePinCache();
        cache[hash] = {
          usuarioId: res.usuarioId,
          nombre: res.nombre,
          rol: res.rol,
          cachedAt: Date.now()
        };
        writeOfflinePinCache(cache);
      }
      return res;
    } catch (err) {
      const isNetworkErr = err?.status === 0 || err?.name === 'TypeError' || !navigator.onLine;
      if (!isNetworkErr) {
        throw err;
      }
    }
  }

  const operators = readOfflineOperators();
  if (operators.length > 0) {
    for (const op of operators) {
      if (!op?.usuarioId || !op?.offlinePinVerifier) continue;
      const expected = await hashTextHex(`INCONTRO-OFFLINE-PIN-V1:${op.usuarioId}:${cleanPin}`);
      if (expected === String(op.offlinePinVerifier).toLowerCase()) {
        return {
          usuarioId: op.usuarioId,
          nombre: op.nombre,
          rol: op.rol,
          offlineFallback: true
        };
      }
    }
  }

  const hash = await hashTextHex(cleanPin);
  const cached = readOfflinePinCache()[hash];
  if (cached?.usuarioId) {
    return { ...cached, offlineFallback: true };
  }

  if (operators.length === 0) {
    const emergencyUser = readActiveSessionFallback();
    if (emergencyUser) {
      return {
        ...emergencyUser,
        offlineFallback: true,
        offlineEmergencyFallback: true
      };
    }
  }

  throw new Error('PIN incorrecto en modo offline. Verifica los dígitos e inténtalo de nuevo.');
}
