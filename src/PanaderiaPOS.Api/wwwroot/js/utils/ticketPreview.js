import { printFolioTicket } from '../api/printApi.js?v=43';
import { showToast } from '../ui/toast.js?v=43';

const PENDING_PRINTS_KEY = 'incontro_pending_prints';

function readPendingPrintsMap() {
  try {
    const raw = localStorage.getItem(PENDING_PRINTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writePendingPrintsMap(map) {
  try {
    localStorage.setItem(PENDING_PRINTS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function getFolioPrintKey(folio) {
  if (!folio) return '';
  if (folio.id) return `id:${folio.id}`;
  if (folio.localId) return `local:${folio.localId}`;
  if (folio.numeroFolioConsecutivo || folio.consecutivo) {
    return `num:${folio.numeroFolioConsecutivo || folio.consecutivo}`;
  }
  return '';
}

export function getPendingPrints() {
  const map = readPendingPrintsMap();
  return Object.values(map);
}

export function getPendingPrintsCount() {
  return Object.keys(readPendingPrintsMap()).length;
}

export function isFolioPendingPrint(folio) {
  const key = getFolioPrintKey(folio);
  if (!key) return false;
  const map = readPendingPrintsMap();
  return Boolean(map[key]);
}

export function markPendingPrint(folio) {
  const key = getFolioPrintKey(folio);
  if (!key) return;
  const map = readPendingPrintsMap();
  map[key] = normalizeFolioForTicket(folio);
  writePendingPrintsMap(map);
}

export function clearPendingPrint(folio) {
  const key = getFolioPrintKey(folio);
  if (!key) return;
  const map = readPendingPrintsMap();
  if (map[key]) {
    delete map[key];
    writePendingPrintsMap(map);
  }
}

export function normalizeFolioForTicket(raw) {
  const consecutivo = raw?.numeroFolioConsecutivo ?? raw?.consecutivo ?? null;
  const total = Number(raw?.total ?? raw?.subtotal ?? 0);
  const subtotal = Number(raw?.subtotal ?? raw?.total ?? 0);
  const anticipo = Number(raw?.anticipo ?? 0);
  const saldoPendiente = Number(raw?.saldoPendiente ?? Math.max(0, total - anticipo));
  const detalles = Array.isArray(raw?.detalles)
    ? raw.detalles.map((d) => {
        const cantidad = Number(d.cantidad ?? 1);
        const precioUnitario = Number(d.precioUnitario ?? 0);
        const importe = Number(d.subtotal ?? d.importe ?? (cantidad * precioUnitario));
        return {
          cantidad,
          productoNombre: d.productoNombre || d.descripcionLibre || d.descripcion || 'Artículo',
          descripcionLibre: d.descripcionLibre || d.descripcion || null,
          precioUnitario,
          importe,
          subtotal: importe,
          destinoImpresion: d.destinoImpresion || 'Cocina'
        };
      })
    : [];

  return {
    id: raw?.id ?? null,
    localId: raw?.localId ?? null,
    numeroFolioConsecutivo: consecutivo,
    fechaCreacion: raw?.fechaCreacion || new Date().toISOString(),
    cajera: raw?.cajera || raw?.cajeraNombre || 'Cajera',
    clienteNombre: raw?.clienteNombre ?? raw?.cliente ?? null,
    clienteTelefono: raw?.clienteTelefono ?? null,
    clienteDireccion: raw?.clienteDireccion ?? null,
    tipoCanal: raw?.canal || raw?.tipoCanal || 'Mostrador',
    canal: raw?.canal || raw?.tipoCanal || 'Mostrador',
    estado: raw?.estado || 'Pagada',
    estadoPago: raw?.estadoPago || (saldoPendiente > 0 ? 'Anticipo' : 'Pagado'),
    metodoPago: raw?.metodoPago || 'Efectivo',
    subtotal,
    total,
    anticipo,
    saldoPendiente,
    efectivoRecibido: raw?.efectivoRecibido ?? null,
    cambio: raw?.cambio ?? null,
    detalles
  };
}

function formatMxn(val) {
  return `$${Number(val || 0).toFixed(2)}`;
}

let activeDialog = null;

function ensureTicketDialog() {
  if (activeDialog) return activeDialog;

  const dialog = document.createElement('dialog');
  dialog.id = 'ticket-preview-modal';
  dialog.className = 'pos-modal ticket-preview-dialog';
  dialog.setAttribute('aria-label', 'Vista previa de recibo térmico 80mm');
  document.body.appendChild(dialog);
  activeDialog = dialog;
  return dialog;
}

export function openTicketPreviewModal(folioData, options = {}) {
  const folio = normalizeFolioForTicket(folioData);
  const dialog = ensureTicketDialog();
  dialog.innerHTML = '';

  const header = document.createElement('div');
  header.className = 'pos-modal-header ticket-preview-no-print';

  const titleWrap = document.createElement('div');
  const title = document.createElement('h3');
  title.className = 'pos-modal-title';
  const folioLabel = folio.numeroFolioConsecutivo
    ? `#${String(folio.numeroFolioConsecutivo).padStart(4, '0')}`
    : (folio.localId || 'OFFLINE');
  title.textContent = `Recibo Térmico · Folio ${folioLabel}`;
  const sub = document.createElement('p');
  sub.className = 'pos-modal-subtitle';
  sub.textContent = 'Vista previa 80 mm';
  titleWrap.append(title, sub);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'btn btn-secondary btn-sm';
  closeBtn.textContent = 'Cerrar';
  closeBtn.addEventListener('click', () => dialog.close?.());
  header.append(titleWrap, closeBtn);

  const paper = document.createElement('div');
  paper.className = 'ticket-80mm-paper';

  const brand = document.createElement('div');
  brand.className = 'ticket-80mm-center ticket-80mm-brand';
  brand.textContent = 'INCONTRO';
  const brandSub = document.createElement('div');
  brandSub.className = 'ticket-80mm-center ticket-80mm-sub';
  brandSub.textContent = 'Panadería & Café';

  const meta = document.createElement('div');
  meta.className = 'ticket-80mm-meta';
  const dt = new Date(folio.fechaCreacion).toLocaleString('es-MX', {
    dateStyle: 'short',
    timeStyle: 'short'
  });

  const metaLines = [
    `Folio: ${folioLabel}`,
    `Fecha: ${dt}`,
    `Cajera: ${folio.cajera}`,
    `Canal: ${folio.canal}`
  ];
  if (folio.clienteNombre) metaLines.push(`Cliente: ${folio.clienteNombre}`);
  if (folio.canal === 'Domicilio' && folio.clienteTelefono) metaLines.push(`Tel: ${folio.clienteTelefono}`);
  if (folio.canal === 'Domicilio' && folio.clienteDireccion) metaLines.push(`Dir: ${folio.clienteDireccion}`);

  for (const line of metaLines) {
    const div = document.createElement('div');
    div.textContent = line;
    meta.appendChild(div);
  }

  const sep1 = document.createElement('div');
  sep1.className = 'ticket-80mm-sep';

  const itemsWrap = document.createElement('div');
  itemsWrap.className = 'ticket-80mm-items';

  const itemsHead = document.createElement('div');
  itemsHead.className = 'ticket-80mm-item-row ticket-80mm-item-head';
  const hCant = document.createElement('span');
  hCant.textContent = 'Cant';
  const hProd = document.createElement('span');
  hProd.textContent = 'Producto';
  const hImp = document.createElement('span');
  hImp.textContent = 'Importe';
  itemsHead.append(hCant, hProd, hImp);
  itemsWrap.appendChild(itemsHead);

  for (const d of folio.detalles) {
    const row = document.createElement('div');
    row.className = 'ticket-80mm-item-row';
    const c = document.createElement('span');
    c.textContent = `${Number(d.cantidad)}`;
    const p = document.createElement('span');
    p.textContent = d.productoNombre;
    const imp = document.createElement('span');
    imp.textContent = formatMxn(d.importe);
    row.append(c, p, imp);
    itemsWrap.appendChild(row);
  }

  const sep2 = document.createElement('div');
  sep2.className = 'ticket-80mm-sep';

  const totals = document.createElement('div');
  totals.className = 'ticket-80mm-totals';

  const addTotalRow = (label, value, bold = false) => {
    const r = document.createElement('div');
    r.className = bold ? 'ticket-80mm-total-row is-bold' : 'ticket-80mm-total-row';
    const l = document.createElement('span');
    l.textContent = label;
    const v = document.createElement('span');
    v.textContent = value;
    r.append(l, v);
    totals.appendChild(r);
  };

  addTotalRow('Subtotal:', formatMxn(folio.subtotal));
  addTotalRow('TOTAL:', formatMxn(folio.total), true);
  if (folio.anticipo > 0 && folio.saldoPendiente > 0) {
    addTotalRow('Anticipo:', formatMxn(folio.anticipo));
    addTotalRow('Saldo Pendiente:', formatMxn(folio.saldoPendiente), true);
  }
  addTotalRow('Método:', folio.metodoPago || 'Efectivo');
  if (folio.efectivoRecibido !== null && folio.efectivoRecibido !== undefined) {
    addTotalRow('Efectivo recibido:', formatMxn(folio.efectivoRecibido));
  }
  if (folio.cambio !== null && folio.cambio !== undefined) {
    addTotalRow('Cambio:', formatMxn(folio.cambio));
  }

  const footer = document.createElement('div');
  footer.className = 'ticket-80mm-center ticket-80mm-footer';
  footer.textContent = '¡Gracias por su preferencia!';

  paper.append(brand, brandSub, meta, sep1, itemsWrap, sep2, totals, footer);

  const actions = document.createElement('div');
  actions.className = 'ticket-preview-actions ticket-preview-no-print';

  const reprintBtn = document.createElement('button');
  reprintBtn.type = 'button';
  reprintBtn.className = 'btn btn-primary';
  reprintBtn.textContent = 'Reimprimir en Térmica';
  reprintBtn.addEventListener('click', async () => {
    reprintBtn.disabled = true;
    try {
      await printFolioTicket(folio, folio.cajera);
      clearPendingPrint(folio);
      showToast(`Ticket ${folioLabel} enviado a impresora térmica.`, 'success');
      if (typeof options.onPrinted === 'function') {
        await options.onPrinted(folio);
      }
    } catch {
      markPendingPrint(folio);
      showToast('PrintAgent no respondió en puerto 5155. Queda en cola pendiente.', 'error');
      if (typeof options.onPrinted === 'function') {
        await options.onPrinted(folio);
      }
    } finally {
      reprintBtn.disabled = false;
    }
  });

  const browserPrintBtn = document.createElement('button');
  browserPrintBtn.type = 'button';
  browserPrintBtn.className = 'btn btn-secondary';
  browserPrintBtn.textContent = 'Imprimir Navegador / PDF';
  browserPrintBtn.addEventListener('click', () => {
    document.body.classList.add('printing-thermal-ticket');
    const cleanup = () => {
      document.body.classList.remove('printing-thermal-ticket');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 1500);
  });

  actions.append(reprintBtn, browserPrintBtn);
  dialog.append(header, paper, actions);

  if (typeof dialog.showModal === 'function') {
    if (!dialog.open) dialog.showModal();
  } else {
    dialog.setAttribute('open', '');
  }
}
