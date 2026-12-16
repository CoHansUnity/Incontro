import { apiRequest } from '../api/httpClient.js?v=116';

const STORAGE_KEY = 'incontro_text_suggestions_v1';

const CATEGORY_LIMITS = {
  clientes: 25,
  notasCocina: 20,
  motivosCaja: 15,
  motivosEdicion: 10
};

const DATALIST_IDS = {
  clientes: 'dl-clientes-orden',
  notasCocina: 'dl-notas-cocina',
  motivosCaja: 'dl-motivos-caja',
  motivosEdicion: 'dl-motivos-edicion'
};

const CHIP_TARGETS = new Set();

function emptyStore() {
  return {
    clientes: [],
    notasCocina: [],
    motivosCaja: [],
    motivosEdicion: []
  };
}

function normalizeEntryList(rawList, limit) {
  if (!Array.isArray(rawList)) return [];
  const map = new Map();
  for (const item of rawList) {
    const text = typeof item === 'string' ? item.trim() : String(item?.text || '').trim();
    if (text.length < 3) continue;
    const count = typeof item === 'object' && Number.isFinite(Number(item?.count))
      ? Math.max(1, Number(item.count))
      : 1;
    const key = text.toLowerCase();
    const prev = map.get(key);
    if (prev) {
      prev.count = Math.max(prev.count, count);
    } else {
      map.set(key, { text, count });
    }
  }
  return [...map.values()]
    .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text, 'es'))
    .slice(0, limit);
}

function readLocalStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyStore();
    const parsed = JSON.parse(raw);
    return {
      clientes: normalizeEntryList(parsed?.clientes, CATEGORY_LIMITS.clientes),
      notasCocina: normalizeEntryList(parsed?.notasCocina, CATEGORY_LIMITS.notasCocina),
      motivosCaja: normalizeEntryList(parsed?.motivosCaja, CATEGORY_LIMITS.motivosCaja),
      motivosEdicion: normalizeEntryList(parsed?.motivosEdicion, CATEGORY_LIMITS.motivosEdicion)
    };
  } catch {
    return emptyStore();
  }
}

let memoryStore = readLocalStore();

function persistStore() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(memoryStore));
  } catch {
    // Ignore storage quota errors
  }
}

function mergeRemoteList(localEntries, remoteStrings, limit) {
  const map = new Map();
  const totalRemote = Array.isArray(remoteStrings) ? remoteStrings.length : 0;
  if (Array.isArray(remoteStrings)) {
    remoteStrings.forEach((raw, idx) => {
      const text = String(raw || '').trim();
      if (text.length < 3) return;
      const key = text.toLowerCase();
      const rankWeight = Math.max(1, totalRemote - idx + 1);
      if (!map.has(key)) {
        map.set(key, { text, count: rankWeight });
      }
    });
  }
  for (const entry of localEntries || []) {
    const key = entry.text.toLowerCase();
    const existing = map.get(key);
    if (existing) {
      existing.count = Math.max(existing.count, entry.count);
    } else {
      map.set(key, { text: entry.text, count: entry.count });
    }
  }
  return [...map.values()]
    .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text, 'es'))
    .slice(0, limit);
}

function ensureDatalistElement(id) {
  let dl = document.getElementById(id);
  if (!dl) {
    dl = document.createElement('datalist');
    dl.id = id;
    document.body.appendChild(dl);
  }
  return dl;
}

export function getSuggestions(categoria) {
  return (memoryStore[categoria] || []).map((e) => e.text);
}

export function syncDatalists() {
  for (const [categoria, dlId] of Object.entries(DATALIST_IDS)) {
    const dl = ensureDatalistElement(dlId);
    dl.innerHTML = '';
    for (const text of getSuggestions(categoria)) {
      const opt = document.createElement('option');
      opt.value = text;
      dl.appendChild(opt);
    }
  }
  for (const target of CHIP_TARGETS) {
    if (!target.containerEl?.isConnected) {
      CHIP_TARGETS.delete(target);
      continue;
    }
    paintChips(target.containerEl, target.categoria, target.inputEl, target.options);
  }
}

function paintChips(containerEl, categoria, inputEl, options = {}) {
  if (!containerEl) return;
  const max = Number(options.max || 5);
  const append = Boolean(options.append);
  const items = getSuggestions(categoria).slice(0, max);
  containerEl.innerHTML = '';
  if (!items.length) {
    containerEl.classList.add('hidden');
    return;
  }
  containerEl.classList.remove('hidden');

  const lbl = document.createElement('span');
  lbl.className = 'predictive-chips-label';
  lbl.textContent = 'Frecuentes:';
  containerEl.appendChild(lbl);

  for (const text of items) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'predictive-chip';
    btn.textContent = text;
    btn.title = text;
    btn.addEventListener('click', () => {
      if (!inputEl) return;
      if (append) {
        const cur = inputEl.value.trim();
        inputEl.value = cur && !cur.toLowerCase().includes(text.toLowerCase())
          ? `${cur}, ${text}`
          : (cur || text);
      } else {
        inputEl.value = text;
      }
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
      inputEl.focus();
    });
    containerEl.appendChild(btn);
  }
}

export function bindSuggestionChips(containerEl, categoria, inputEl, options = {}) {
  if (!containerEl || !CATEGORY_LIMITS[categoria]) return;
  const target = { containerEl, categoria, inputEl, options };
  CHIP_TARGETS.add(target);
  paintChips(containerEl, categoria, inputEl, options);
}

export function recordSuggestion(categoria, valor) {
  const limit = CATEGORY_LIMITS[categoria];
  if (!limit) return;
  const text = String(valor || '').replace(/\|/g, ' ').trim();
  if (text.length < 3) return;

  const list = [...(memoryStore[categoria] || [])];
  const key = text.toLowerCase();
  const idx = list.findIndex((e) => e.text.toLowerCase() === key);
  if (idx >= 0) {
    list[idx] = { text, count: list[idx].count + 5 };
  } else {
    list.push({ text, count: 10 });
  }
  memoryStore[categoria] = list
    .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text, 'es'))
    .slice(0, limit);

  persistStore();
  syncDatalists();
}

export async function loadTextSuggestions() {
  memoryStore = readLocalStore();
  syncDatalists();

  if (!navigator.onLine) return memoryStore;
  try {
    const remote = await apiRequest('/api/pos/sugerencias-texto', { method: 'GET' });
    if (remote && typeof remote === 'object') {
      memoryStore = {
        clientes: mergeRemoteList(memoryStore.clientes, remote.clientes, CATEGORY_LIMITS.clientes),
        notasCocina: mergeRemoteList(memoryStore.notasCocina, remote.notasCocina, CATEGORY_LIMITS.notasCocina),
        motivosCaja: mergeRemoteList(memoryStore.motivosCaja, remote.motivosCaja, CATEGORY_LIMITS.motivosCaja),
        motivosEdicion: mergeRemoteList(memoryStore.motivosEdicion, remote.motivosEdicion, CATEGORY_LIMITS.motivosEdicion)
      };
      persistStore();
      syncDatalists();
    }
  } catch {
    // Offline or transient error: keep localStorage cache
  }
  return memoryStore;
}
