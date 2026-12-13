import { verificarPinOperativoApi } from '../api/authPinApi.js?v=110';

const OPERATOR_PIN_CACHE_KEY = 'incontro_operator_pin_cache';

async function hashPinHex(pin) {
  const bytes = new TextEncoder().encode(String(pin));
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

export async function validateOperatorPin(pin) {
  const cleanPin = String(pin || '').trim();
  if (!/^\d{6,8}$/.test(cleanPin)) {
    throw new Error('El PIN debe tener entre 6 y 8 dígitos numéricos.');
  }

  if (navigator.onLine) {
    try {
      const res = await verificarPinOperativoApi(cleanPin);
      if (res?.usuarioId && window.crypto?.subtle) {
        const hash = await hashPinHex(cleanPin);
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

  if (window.crypto?.subtle) {
    const hash = await hashPinHex(cleanPin);
    const cached = readOfflinePinCache()[hash];
    if (cached?.usuarioId) {
      return { ...cached, offlineFallback: true };
    }
  }

  throw new Error('Sin conexión y PIN no verificado previamente en esta terminal.');
}
