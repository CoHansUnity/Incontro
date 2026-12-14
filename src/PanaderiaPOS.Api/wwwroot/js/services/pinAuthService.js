import { fetchOperadoresOffline, verificarPinOperativoApi } from '../api/authPinApi.js?v=110';

const OPERATOR_PIN_CACHE_KEY = 'incontro_operator_pin_cache';
const OFFLINE_OPERATORS_KEY = 'incontro_offline_operators_v1';

async function hashTextHex(text) {
  const bytes = new TextEncoder().encode(String(text));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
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
      if (res?.usuarioId && window.crypto?.subtle) {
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
  if (operators.length > 0 && window.crypto?.subtle) {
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

  if (window.crypto?.subtle) {
    const hash = await hashTextHex(cleanPin);
    const cached = readOfflinePinCache()[hash];
    if (cached?.usuarioId) {
      return { ...cached, offlineFallback: true };
    }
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
