const SVG_NS = 'http://www.w3.org/2000/svg';

export const FOOD_ICON_OPTIONS = [
  { key: '', label: 'Automático' },
  { key: 'pan', label: 'Pan' },
  { key: 'baguette', label: 'Baguette' },
  { key: 'pizza', label: 'Pizza' },
  { key: 'cafe', label: 'Café' },
  { key: 'refresco', label: 'Refresco' },
  { key: 'limonada', label: 'Limonada' },
  { key: 'te', label: 'Té / Matcha' },
  { key: 'pastel', label: 'Pastel / Rol' }
];

const ICON_PATHS = {
  pan: [
    { tag: 'path', d: 'M4 13c0-4.2 3.6-7 8-7s8 2.8 8 7v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-3Z' },
    { tag: 'path', d: 'M8.5 8.5 10 11.5M12 7.5v4M15.5 8.5 14 11.5' }
  ],
  baguette: [
    { tag: 'path', d: 'M4.5 16.5c-1.1-1.1-1.1-2.9 0-4l8-8c1.1-1.1 2.9-1.1 4 0l3 3c1.1 1.1 1.1 2.9 0 4l-8 8c-1.1 1.1-2.9 1.1-4 0l-3-3Z' },
    { tag: 'path', d: 'M9.5 8.5l2 2M12.5 5.5l2 2M6.5 11.5l2 2' }
  ],
  pizza: [
    { tag: 'path', d: 'M12 3 3.5 19.5a1 1 0 0 0 .9 1.5h15.2a1 1 0 0 0 .9-1.5L12 3Z' },
    { tag: 'path', d: 'M5.2 16.2c4.4-1.4 9.2-1.4 13.6 0' },
    { tag: 'circle', cx: '10.5', cy: '13', r: '1.1' },
    { tag: 'circle', cx: '14', cy: '14', r: '1.1' },
    { tag: 'circle', cx: '12', cy: '9.8', r: '1' }
  ],
  cafe: [
    { tag: 'path', d: 'M5 10h11v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4v-5Z' },
    { tag: 'path', d: 'M16 11h2a2.5 2.5 0 0 1 0 5h-2' },
    { tag: 'path', d: 'M8 6.5c0-1 .8-1.5.8-2.5M11.5 6.5c0-1 .8-1.5.8-2.5M15 6.5c0-1 .8-1.5.8-2.5' }
  ],
  refresco: [
    { tag: 'path', d: 'M8 7h8l-1 13a1 1 0 0 1-1 .9H10a1 1 0 0 1-1-.9L8 7Z' },
    { tag: 'path', d: 'M7 7h10' },
    { tag: 'path', d: 'M13.5 7 15 3h2.5' },
    { tag: 'path', d: 'M9.5 11.5h5' }
  ],
  limonada: [
    { tag: 'path', d: 'M7 8h10l-1.2 11a1.5 1.5 0 0 1-1.5 1.3H9.7A1.5 1.5 0 0 1 8.2 19L7 8Z' },
    { tag: 'path', d: 'M13.5 8 15 3.5l2.5-.5' },
    { tag: 'circle', cx: '16.5', cy: '8', r: '2.8' },
    { tag: 'path', d: 'M8.5 12.5h7' }
  ],
  te: [
    { tag: 'path', d: 'M6 10h10v4.5a4.5 4.5 0 0 1-4.5 4.5h-1A4.5 4.5 0 0 1 6 14.5V10Z' },
    { tag: 'path', d: 'M16 11.5h1.8a2.2 2.2 0 0 1 0 4.4H16' },
    { tag: 'path', d: 'M10.5 7c0-2 1.8-3.5 4-3.5 0 2.2-1.5 3.5-4 3.5Z' },
    { tag: 'path', d: 'M5 20.5h12' }
  ],
  pastel: [
    { tag: 'path', d: 'M4 13h16v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-5Z' },
    { tag: 'path', d: 'M4 13c1.3 1.2 2.7 1.2 4 0 1.3 1.2 2.7 1.2 4 0 1.3 1.2 2.7 1.2 4 0 1.3 1.2 2.7 1.2 4 0' },
    { tag: 'path', d: 'M6 13V9.5A1.5 1.5 0 0 1 7.5 8h9A1.5 1.5 0 0 1 18 9.5V13' },
    { tag: 'path', d: 'M12 8V5.5M12 4.2a.8.8 0 1 1 0 1.6.8.8 0 0 1 0-1.6Z' }
  ]
};

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function resolveProductIconKey(producto) {
  if (typeof producto === 'string') {
    const direct = normalizeText(producto);
    if (ICON_PATHS[direct]) {
      return direct;
    }
  }

  const explicit = normalizeText(producto?.icono);
  if (explicit && ICON_PATHS[explicit]) {
    return explicit;
  }

  const text = normalizeText(`${producto?.nombre || ''} ${producto?.categoriaNombre || ''} ${producto?.destinoImpresion || ''}`);

  if (text.includes('pizza') || text.includes('rebanada') || text.includes('calzone')) {
    return 'pizza';
  }
  if (text.includes('baguette') || text.includes('chapata') || text.includes('ciabatta') || text.includes('sandwich') || text.includes('salado')) {
    return 'baguette';
  }
  if (text.includes('limonada') || text.includes('naranjada') || text.includes('agua fresca') || text.includes('citric')) {
    return 'limonada';
  }
  if (text.includes('matcha') || /\bte\b/.test(text) || text.includes('tisana') || text.includes('infusion')) {
    return 'te';
  }
  if (text.includes('refresco') || text.includes('soda') || text.includes('pellegrino') || text.includes('coca') || text.includes('bebida')) {
    return 'refresco';
  }
  if (text.includes('cafe') || text.includes('espresso') || text.includes('americano') || text.includes('capuccino') || text.includes('cappuccino') || text.includes('latte') || text.includes('moka') || text.includes('barra')) {
    return 'cafe';
  }
  if (text.includes('pastel') || text.includes('tarta') || text.includes('rol') || text.includes('pay') || text.includes('reposteria')) {
    return 'pastel';
  }

  return 'pan';
}

export function createFoodIconSvg(keyOrProduct, className = 'pos-food-icon') {
  const key = resolveProductIconKey(keyOrProduct);
  const shapes = ICON_PATHS[key] || ICON_PATHS.pan;

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  if (className) {
    svg.classList.add(...String(className).split(/\s+/).filter(Boolean));
  }

  for (const shape of shapes) {
    const el = document.createElementNS(SVG_NS, shape.tag);
    for (const [attr, val] of Object.entries(shape)) {
      if (attr !== 'tag') {
        el.setAttribute(attr, val);
      }
    }
    svg.appendChild(el);
  }

  return svg;
}
