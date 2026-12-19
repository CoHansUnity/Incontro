import {
  dispatchEscPosBase64,
  getCachedPrinterConfig,
  printCorteByConfig,
  printFolioByConfig
} from '../services/printClient.js?v=123';
import { buildRepartoLiquidacionEscPosBase64 } from '../services/escposFallbackBuilder.js?v=123';
import { showToast } from '../ui/toast.js?v=123';

const PENDING_PRINTS_KEY = 'incontro_pending_prints';
const SVG_NS = 'http://www.w3.org/2000/svg';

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
  return Object.values(readPendingPrintsMap());
}

export function getPendingPrintsCount() {
  return Object.keys(readPendingPrintsMap()).length;
}

export function isFolioPendingPrint(folio) {
  const key = getFolioPrintKey(folio);
  if (!key) return false;
  return Boolean(readPendingPrintsMap()[key]);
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

function isTakeoutChannel(canal) {
  const c = String(canal || '').trim().toLowerCase();
  return c === 'para llevar' || c === 'domicilio';
}

export function normalizeFolioForTicket(raw) {
  const td = raw?.ticketDocument || null;
  const consecutivo = raw?.numeroFolioConsecutivo ?? raw?.consecutivo ?? null;
  const total = Number(td?.totalesDesglose?.total ?? raw?.total ?? raw?.subtotal ?? 0);
  const subtotal = Number(raw?.subtotal ?? td?.totalesDesglose?.total ?? raw?.total ?? 0);
  const anticipo = Number(td?.totalesDesglose?.anticipo ?? raw?.anticipo ?? 0);
  const saldoPendiente = Number(td?.totalesDesglose?.saldoPendiente ?? raw?.saldoPendiente ?? Math.max(0, total - anticipo));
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
          destinoImpresion: d.destinoImpresion || 'Cocina',
          notas: d.notas || null
        };
      })
    : [];

  return {
    id: raw?.id ?? null,
    localId: raw?.localId ?? null,
    numeroFolioConsecutivo: consecutivo,
    fechaCreacion: raw?.fechaCreacion || new Date().toISOString(),
    cajera: raw?.cajera || raw?.cajeraNombre || 'Cajera',
    vendedorNombre: raw?.vendedorNombre || raw?.cajera || raw?.cajeraNombre || null,
    clienteNombre: (raw?.nombreClienteOrden && String(raw.nombreClienteOrden).trim())
      ? String(raw.nombreClienteOrden).trim()
      : (raw?.clienteNombre ?? raw?.cliente ?? null),
    clienteTelefono: (raw?.telefonoClienteOrden && String(raw.telefonoClienteOrden).trim())
      ? String(raw.telefonoClienteOrden).trim()
      : (raw?.clienteTelefono ?? null),
    clienteDireccion: raw?.clienteDireccion ?? null,
    tipoCanal: raw?.canal || raw?.tipoCanal || 'Mostrador',
    canal: raw?.canal || raw?.tipoCanal || 'Mostrador',
    casoOperativo: raw?.casoOperativo || null,
    origenPedido: raw?.origenPedido || null,
    esProgramado: Boolean(raw?.esProgramado),
    fechaHoraEntrega: raw?.fechaHoraEntrega ?? null,
    numeroMesa: raw?.numeroMesa ?? null,
    pagoConEfectivo: raw?.pagoConEfectivo ?? null,
    vueltoDomicilio: raw?.vueltoDomicilio ?? null,
    requiereFactura: Boolean(raw?.requiereFactura),
    condicionPago: raw?.condicionPago ?? null,
    detallesPastelJson: raw?.detallesPastelJson ?? null,
    autorizadoPorNombre: raw?.autorizadoPorNombre ?? null,
    tomadoPorNombre: raw?.tomadoPorNombre ?? null,
    estado: raw?.estado || 'Pagada',
    estadoPago: raw?.estadoPago || (saldoPendiente > 0 ? 'Anticipo' : 'Pagado'),
    metodoPago: td?.pagos?.formaPago || raw?.metodoPago || 'Efectivo',
    metodoPagoLiquidacion: raw?.metodoPagoLiquidacion ?? null,
    pagos: Array.isArray(td?.pagos?.pagosDetalle) && td.pagos.pagosDetalle.length
      ? td.pagos.pagosDetalle
      : (Array.isArray(raw?.pagos) ? raw.pagos : []),
    bancoTransferencia: td?.pagos?.bancoTransferencia ?? raw?.bancoTransferencia ?? raw?.banco ?? null,
    referenciaTransferencia: td?.pagos?.referenciaTransferencia ?? raw?.referenciaTransferencia ?? null,
    notas: raw?.notas ?? null,
    montoTransferido: td?.pagos?.montoTransferido ?? raw?.montoTransferido ?? null,
    propinaRepartidor: td?.pagos?.propinaRepartidor ?? raw?.propinaRepartidor ?? null,
    totalEnLetras: td?.totalesDesglose?.totalEnLetras ?? null,
    pieLegal: Array.isArray(td?.pieLegal) ? td.pieLegal : null,
    ticketDocument: td,
    subtotal,
    total,
    anticipo,
    saldoPendiente,
    efectivoRecibido: td?.pagos?.efectivoRecibido ?? raw?.efectivoRecibido ?? null,
    cambio: td?.pagos?.cambio ?? raw?.cambio ?? null,
    detalles
  };
}

function formatMxn(val) {
  return `$${Number(val || 0).toFixed(2)}`;
}

function formatTicketDateTime(isoDate) {
  const d = new Date(isoDate || Date.now());
  if (Number.isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  let hours = d.getHours();
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  const hh = String(hours).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${mi}:${ss} ${ampm}`;
}

function formatEntrega24h(isoDate) {
  if (!isoDate) return '';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${mi}`;
}

function convertHundredsEs(n) {
  const unidades = ['', 'UN', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE'];
  const especiales = ['DIEZ', 'ONCE', 'DOCE', 'TRECE', 'CATORCE', 'QUINCE', 'DIECISEIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE'];
  const decenas = ['', '', 'VEINTE', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
  const centenas = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'];

  if (n === 100) return 'CIEN';
  const parts = [];
  const c = Math.floor(n / 100);
  const r = n % 100;
  if (c > 0) parts.push(centenas[c]);
  if (r > 0) {
    if (r < 10) parts.push(unidades[r]);
    else if (r < 20) parts.push(especiales[r - 10]);
    else if (r < 30) parts.push(r === 20 ? 'VEINTE' : `VEINTI${unidades[r - 20]}`);
    else {
      const d = Math.floor(r / 10);
      const u = r % 10;
      parts.push(u === 0 ? decenas[d] : `${decenas[d]} Y ${unidades[u]}`);
    }
  }
  return parts.join(' ');
}

function numberToSpanishWords(n) {
  if (n === 0) return 'CERO';
  if (n === 1) return 'UN';
  if (n < 1000) return convertHundredsEs(n);
  if (n < 1_000_000) {
    const miles = Math.floor(n / 1000);
    const resto = n % 1000;
    const milesTxt = miles === 1 ? 'MIL' : `${convertHundredsEs(miles)} MIL`;
    return resto === 0 ? milesTxt : `${milesTxt} ${convertHundredsEs(resto)}`;
  }
  const millones = Math.floor(n / 1_000_000);
  const rest = n % 1_000_000;
  const millTxt = millones === 1 ? 'UN MILLON' : `${convertHundredsEs(millones)} MILLONES`;
  return rest === 0 ? millTxt : `${millTxt} ${numberToSpanishWords(rest)}`;
}

export function convertAmountToSpanishWords(amount) {
  const safe = Math.max(0, Number(amount || 0));
  let entero = Math.floor(safe);
  let centavos = Math.round((safe - entero) * 100);
  if (centavos === 100) {
    entero += 1;
    centavos = 0;
  }
  return `${numberToSpanishWords(entero)} PESOS ${String(centavos).padStart(2, '0')}/100 M.N.`;
}

function createIncontroEmblemSvg() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('class', 'ticket-80mm-logo');
  svg.setAttribute('aria-hidden', 'true');

  const bg = document.createElementNS(SVG_NS, 'rect');
  bg.setAttribute('width', '64');
  bg.setAttribute('height', '64');
  bg.setAttribute('rx', '14');
  bg.setAttribute('fill', '#181410');

  const ring = document.createElementNS(SVG_NS, 'circle');
  ring.setAttribute('cx', '32');
  ring.setAttribute('cy', '32');
  ring.setAttribute('r', '22');
  ring.setAttribute('fill', 'none');
  ring.setAttribute('stroke', '#ffffff');
  ring.setAttribute('stroke-width', '2.5');

  const letter = document.createElementNS(SVG_NS, 'text');
  letter.setAttribute('x', '32');
  letter.setAttribute('y', '41');
  letter.setAttribute('text-anchor', 'middle');
  letter.setAttribute('font-family', 'Georgia, serif');
  letter.setAttribute('font-size', '28');
  letter.setAttribute('font-weight', '700');
  letter.setAttribute('fill', '#ffffff');
  letter.textContent = 'I';

  svg.append(bg, ring, letter);
  return svg;
}

function appendFiscalHeader(paper) {
  const logoWrap = document.createElement('div');
  logoWrap.className = 'ticket-80mm-center';
  logoWrap.appendChild(createIncontroEmblemSvg());

  const brand = document.createElement('div');
  brand.className = 'ticket-80mm-center ticket-80mm-brand';
  brand.textContent = 'INCONTRO';

  const fiscalLines = [
    'RFC: IMA9612046S8',
    'FRAY ANDRES DE URDANETA NO. 1970-B',
    'COL. JARDINES DE LA CRUZ 2DA. SECCION',
    'GUADALAJARA, JALISCO, MEXICO CP 44950'
  ];
  const fiscalBox = document.createElement('div');
  fiscalBox.className = 'ticket-80mm-center ticket-80mm-fiscal';
  for (const l of fiscalLines) {
    const div = document.createElement('div');
    div.textContent = l;
    fiscalBox.appendChild(div);
  }

  paper.append(logoWrap, brand, fiscalBox);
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

function triggerBrowserPrint() {
  document.body.classList.add('printing-thermal-ticket');
  const cleanup = () => {
    document.body.classList.remove('printing-thermal-ticket');
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
  setTimeout(cleanup, 1500);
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
  sub.textContent = 'Vista previa 80 mm (Cliente + Comandas Internas)';
  titleWrap.append(title, sub);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'btn btn-secondary btn-sm';
  closeBtn.textContent = 'Cerrar';
  closeBtn.addEventListener('click', () => dialog.close?.());
  header.append(titleWrap, closeBtn);

  const paper = document.createElement('div');
  paper.className = 'ticket-80mm-paper';

  appendFiscalHeader(paper);

  const sepTop = document.createElement('div');
  sepTop.className = 'ticket-80mm-sep';
  paper.appendChild(sepTop);

  const meta = document.createElement('div');
  meta.className = 'ticket-80mm-meta';
  const dt = formatTicketDateTime(folio.fechaCreacion);
  const isTakeout = isTakeoutChannel(folio.canal);

  const metaLines = [
    `FOLIO: ${folioLabel}`,
    `FECHA: ${dt}`,
    `CAJERO: ${folio.cajera}`
  ];
  if (folio.tomadoPorNombre) {
    metaLines.push(`ATENDIO: ${folio.tomadoPorNombre}`);
  }
  for (const line of metaLines) {
    const div = document.createElement('div');
    div.textContent = line;
    meta.appendChild(div);
  }
  paper.appendChild(meta);

  const isMesaComerAqui = String(folio.canal || folio.tipoCanal || '').trim().toLowerCase() === 'mesa';
  const opCase = folio.casoOperativo || (isTakeout ? 'Domicilio' : 'Mostrador');
  if (opCase !== 'Mostrador' || isTakeout || isMesaComerAqui || folio.esProgramado) {
    const banner = document.createElement('div');
    banner.className = 'ticket-80mm-center ticket-80mm-takeout-badge';
    if (folio.numeroMesa) {
      banner.textContent = `*** MESA #${folio.numeroMesa} ***`;
    } else if (opCase === 'PasteleriaEspecial') {
      banner.textContent = '*** PEDIDO ESPECIAL PASTELERIA ***';
    } else if (opCase === 'Mayorista') {
      banner.textContent = '*** MAYORISTA ***';
    } else if (opCase === 'Consumos') {
      banner.textContent = '*** CONSUMO / NOMINA ***';
    } else if (opCase === 'Domicilio' || folio.canal === 'Domicilio') {
      banner.textContent = folio.saldoPendiente > 0
        ? '*** POR COBRAR AL ENTREGAR ***'
        : '*** ENVIO A DOMICILIO ***';
    } else if (isMesaComerAqui) {
      banner.textContent = '*** MESA / COMER AQUI ***';
    } else {
      banner.textContent = '*** PARA LLEVAR ***';
    }
    paper.appendChild(banner);
  } else {
    const canalLine = document.createElement('div');
    canalLine.className = 'ticket-80mm-meta';
    canalLine.textContent = 'CANAL: MOSTRADOR';
    paper.appendChild(canalLine);
  }

  if (folio.vendedorNombre) {
    const vendLine = document.createElement('div');
    vendLine.className = 'ticket-80mm-meta';
    vendLine.textContent = `VENDEDOR: ${folio.vendedorNombre}`;
    paper.appendChild(vendLine);
  }

  if (folio.clienteNombre || folio.clienteTelefono || folio.clienteDireccion || folio.origenPedido || folio.fechaHoraEntrega || folio.detallesPastelJson) {
    const cliMeta = document.createElement('div');
    cliMeta.className = 'ticket-80mm-meta';
    const isDomicilioTicket = opCase === 'Domicilio' || folio.canal === 'Domicilio';
    const appendMeta = (text, isLargeDomicilio = false) => {
      const d = document.createElement('div');
      if (isLargeDomicilio) d.className = 'ticket-80mm-domicilio-big';
      d.textContent = text;
      cliMeta.appendChild(d);
    };
    if (folio.origenPedido && folio.origenPedido !== 'Mostrador') appendMeta(`ORIGEN: ${folio.origenPedido.toUpperCase()}`);
    if (folio.clienteNombre) appendMeta(`CLIENTE: ${folio.clienteNombre}`, isDomicilioTicket);
    if (folio.clienteTelefono) appendMeta(`TEL: ${folio.clienteTelefono}`, isDomicilioTicket);
    if (folio.clienteDireccion) appendMeta(`DIR: ${folio.clienteDireccion}`, isDomicilioTicket);
    if (folio.fechaHoraEntrega) appendMeta(`ENTREGA: ${formatEntrega24h(folio.fechaHoraEntrega)}`);
    if (folio.detallesPastelJson) {
      try {
        const p = JSON.parse(folio.detallesPastelJson);
        if (p.tamano) appendMeta(`PASTEL TAMANO: ${p.tamano}`);
        if (p.sabor) appendMeta(`SABOR: ${p.sabor}`);
        if (p.relleno) appendMeta(`RELLENO: ${p.relleno}`);
        if (p.cobertura) appendMeta(`COBERTURA: ${p.cobertura}`);
        if (p.dedicatoria) appendMeta(`DEDICATORIA: ${p.dedicatoria}`);
        if (p.tematica) appendMeta(`TEMATICA: ${p.tematica}`);
      } catch { /* ignore malformed */ }
    }
    paper.appendChild(cliMeta);
  }

  const sep1 = document.createElement('div');
  sep1.className = 'ticket-80mm-sep';

  const itemsWrap = document.createElement('div');
  itemsWrap.className = 'ticket-80mm-items';

  const itemsHead = document.createElement('div');
  itemsHead.className = 'ticket-80mm-item-row ticket-80mm-item-head';
  const hCant = document.createElement('span');
  hCant.textContent = 'CANT';
  const hProd = document.createElement('span');
  hProd.textContent = 'DESCRIPCION';
  const hImp = document.createElement('span');
  hImp.textContent = 'IMPORTE';
  itemsHead.append(hCant, hProd, hImp);
  itemsWrap.appendChild(itemsHead);

  for (const d of folio.detalles) {
    const rawDesc = d.descripcionLibre || d.productoNombre || 'Artículo';
    const parts = rawDesc.split(' | ').map((s) => s.trim()).filter(Boolean);
    const row = document.createElement('div');
    row.className = 'ticket-80mm-item-row';
    const c = document.createElement('span');
    c.textContent = `${Number(Number(d.cantidad ?? 1).toFixed(3))}`;
    const p = document.createElement('span');
    p.textContent = parts[0] || rawDesc;
    const imp = document.createElement('span');
    imp.textContent = formatMxn(d.importe);
    row.append(c, p, imp);
    itemsWrap.appendChild(row);

    for (let i = 1; i < parts.length; i++) {
      const modRow = document.createElement('div');
      const isSabor = /^(Sabor|Tamaño|Presentación)\s*:/i.test(parts[i]);
      modRow.className = `ticket-80mm-item-note ${isSabor ? 'item-variant-sabor' : 'item-extras-line'}`;
      modRow.textContent = parts[i];
      itemsWrap.appendChild(modRow);
    }

    if (d.notas) {
      const noteRow = document.createElement('div');
      noteRow.className = 'ticket-80mm-item-note';
      noteRow.textContent = `> ${d.notas}`;
      itemsWrap.appendChild(noteRow);
    }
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

  addTotalRow('TOTAL:', formatMxn(folio.total), true);
  const wordsEl = document.createElement('div');
  wordsEl.className = 'ticket-80mm-words';
  wordsEl.textContent = `SON: ${convertAmountToSpanishWords(folio.total)}`;
  totals.appendChild(wordsEl);

  const sep3 = document.createElement('div');
  sep3.className = 'ticket-80mm-sep';

  const payBox = document.createElement('div');
  payBox.className = 'ticket-80mm-totals';
  const addPayRow = (label, value, bold = false) => {
    const r = document.createElement('div');
    r.className = bold ? 'ticket-80mm-total-row is-bold' : 'ticket-80mm-total-row';
    const l = document.createElement('span');
    l.textContent = label;
    const v = document.createElement('span');
    v.textContent = value;
    r.append(l, v);
    payBox.appendChild(r);
  };

  const rawMetodoPay = folio.saldoPendiente <= 0 && folio.metodoPagoLiquidacion
    ? folio.metodoPagoLiquidacion
    : (folio.metodoPago || 'Efectivo');
  const isTransferPay = String(rawMetodoPay).trim().toLowerCase() === 'transferencia';
  addPayRow('FORMA DE PAGO:', isTransferPay ? 'Transferencia' : String(rawMetodoPay).toUpperCase());
  if (Array.isArray(folio.pagos) && folio.pagos.length > 1) {
    for (const p of folio.pagos) {
      addPayRow(`  PAGO ${String(p.metodoPago || '').toUpperCase()}:`, formatMxn(p.monto));
    }
  }
  if (folio.condicionPago && folio.condicionPago !== 'Contado') {
    addPayRow('CONDICION:', String(folio.condicionPago).toUpperCase());
  }
  if (folio.requiereFactura) {
    addPayRow('REQUIERE FACTURA:', 'SI', true);
  }
  if (folio.autorizadoPorNombre) {
    addPayRow('AUTORIZADO POR:', folio.autorizadoPorNombre);
  }
  if (isTransferPay) {
    const notasStr = String(folio.notas || '');
    const mTrans = notasStr.match(/Transferencia:\s*\$?(\d+(?:\.\d{1,2})?)/i);
    const mTip = notasStr.match(/Propina(?:\s+repartidor)?:\s*\$?(\d+(?:\.\d{1,2})?)/i);
    const montoTrans = folio.montoTransferido !== null ? Number(folio.montoTransferido) : (mTrans ? Number(mTrans[1]) : null);
    const propinaTrans = folio.propinaRepartidor !== null ? Number(folio.propinaRepartidor) : (mTip ? Number(mTip[1]) : null);
    if (Number.isFinite(montoTrans)) addPayRow('MONTO TRANSFERIDO:', formatMxn(montoTrans));
    if (Number.isFinite(propinaTrans) && propinaTrans > 0) addPayRow('PROPINA REPARTIDOR:', formatMxn(propinaTrans), true);
    if (folio.bancoTransferencia) addPayRow('BANCO:', folio.bancoTransferencia);
  }
  if (folio.pagoConEfectivo !== null && folio.pagoConEfectivo !== undefined) {
    addPayRow('PAGA CON (DOMICILIO):', formatMxn(folio.pagoConEfectivo));
    addPayRow('VUELTO REPARTIDOR:', formatMxn(folio.vueltoDomicilio || 0), true);
  }
  if (folio.efectivoRecibido !== null && folio.efectivoRecibido !== undefined) {
    addPayRow('EFECTIVO RECIBIDO:', formatMxn(folio.efectivoRecibido));
  }
  if (folio.cambio !== null && folio.cambio !== undefined) {
    addPayRow('CAMBIO:', formatMxn(folio.cambio));
  }
  if (folio.anticipo > 0 && folio.saldoPendiente > 0) {
    addPayRow('ANTICIPO:', formatMxn(folio.anticipo));
    addPayRow('SALDO PENDIENTE:', formatMxn(folio.saldoPendiente), true);
  }

  const footer = document.createElement('div');
  footer.className = 'ticket-80mm-center ticket-80mm-footer';
  footer.innerHTML = '<div>ESTE NO ES UN COMPROBANTE FISCAL</div><div>GRACIAS POR SU PREFERENCIA</div>';

  paper.append(sep1, itemsWrap, sep2, totals, sep3, payBox, footer);

  // =====================================================
  // CORTE PARCIAL + COMANDAS INTERNAS (BARRA / COCINA)
  // =====================================================
  const barraItems = folio.detalles.filter((d) => String(d.destinoImpresion || '').toLowerCase() === 'barra');
  const cocinaItems = folio.detalles.filter((d) => String(d.destinoImpresion || '').toLowerCase() !== 'barra');
  const groups = [];
  if (barraItems.length) groups.push({ station: 'BARRA', items: barraItems });
  if (cocinaItems.length) groups.push({ station: 'COCINA', items: cocinaItems });

  if (groups.length) {
    const cutDiv = document.createElement('div');
    cutDiv.className = 'ticket-80mm-partial-cut';
    cutDiv.textContent = '✂ CORTE PARCIAL — COMANDA(S) INTERNA(S)';
    paper.appendChild(cutDiv);

    groups.forEach((grp, idx) => {
      if (idx > 0) {
        const subCut = document.createElement('div');
        subCut.className = 'ticket-80mm-partial-cut';
        subCut.textContent = '✂ CORTE PARCIAL';
        paper.appendChild(subCut);
      }

      const comandaBox = document.createElement('div');
      comandaBox.className = 'ticket-80mm-comanda';

      const banner = document.createElement('div');
      banner.className = (isTakeout || isMesaComerAqui || folio.numeroMesa || opCase === 'PasteleriaEspecial')
        ? 'ticket-80mm-comanda-giant'
        : 'ticket-80mm-comanda-counter';
      if (folio.numeroMesa) {
        banner.textContent = `*** MESA #${folio.numeroMesa} ***`;
      } else if (opCase === 'PasteleriaEspecial') {
        banner.textContent = '*** PASTELERIA ESPECIAL ***';
      } else if (opCase === 'Domicilio' || folio.canal === 'Domicilio') {
        banner.textContent = '*** DOMICILIO ***';
      } else if (isMesaComerAqui) {
        banner.textContent = '*** MESA / COMER AQUI ***';
      } else {
        banner.textContent = isTakeout ? '*** PARA LLEVAR ***' : 'Para llevar en mostrador';
      }
      comandaBox.appendChild(banner);

      const cMeta = document.createElement('div');
      cMeta.className = 'ticket-80mm-meta';
      const metaRows = [
        `FOLIO: ${folioLabel}`,
        `FECHA: ${dt}`,
        `CAJERO: ${folio.cajera}`
      ];
      if (folio.clienteNombre) metaRows.push(`CLIENTE: ${folio.clienteNombre}`);
      if (folio.fechaHoraEntrega) metaRows.push(`ENTREGA: ${formatEntrega24h(folio.fechaHoraEntrega)}`);
      for (const mr of metaRows) {
        const d = document.createElement('div');
        d.textContent = mr;
        cMeta.appendChild(d);
      }
      comandaBox.appendChild(cMeta);

      const eqSep = document.createElement('div');
      eqSep.className = 'ticket-80mm-eq-sep';
      eqSep.textContent = '================================';
      comandaBox.appendChild(eqSep);

      const cItems = document.createElement('div');
      cItems.className = 'ticket-80mm-comanda-items';
      for (const item of grp.items) {
        const rawDesc = item.descripcionLibre || item.productoNombre || 'Artículo';
        const parts = rawDesc.split(' | ').map((s) => s.trim()).filter(Boolean);
        const line = document.createElement('div');
        line.className = 'ticket-80mm-comanda-item';
        line.textContent = `${Number(Number(item.cantidad ?? 1).toFixed(3))} ${parts[0] || rawDesc}`;
        cItems.appendChild(line);
        for (let i = 1; i < parts.length; i++) {
          const modNote = document.createElement('div');
          const isSabor = /^(Sabor|Tamaño|Presentación)\s*:/i.test(parts[i]);
          modNote.className = `ticket-80mm-item-note ${isSabor ? 'item-variant-sabor' : 'item-extras-line'}`;
          modNote.textContent = `  > ${parts[i]}`;
          cItems.appendChild(modNote);
        }
        if (item.notas) {
          const note = document.createElement('div');
          note.className = 'ticket-80mm-item-note';
          note.textContent = `  > ${item.notas}`;
          cItems.appendChild(note);
        }
      }
      comandaBox.appendChild(cItems);
      paper.appendChild(comandaBox);
    });
  }

  const actions = document.createElement('div');
  actions.className = 'ticket-preview-actions ticket-preview-no-print';

  const reprintBtn = document.createElement('button');
  reprintBtn.type = 'button';
  reprintBtn.className = 'btn btn-primary';
  reprintBtn.textContent = 'Reimprimir en Térmica';
  reprintBtn.addEventListener('click', async () => {
    reprintBtn.disabled = true;
    try {
      const printRes = await printFolioByConfig(folio, folio.cajera);
      if (printRes?.printed) {
        clearPendingPrint(folio);
        showToast(`Ticket ${folioLabel} enviado a impresora térmica.`, 'success');
      } else {
        markPendingPrint(folio);
        showToast(printRes?.reason || 'Impresora no disponible. Queda en cola pendiente.', 'error');
      }
      if (typeof options.onPrinted === 'function') {
        await options.onPrinted(folio);
      }
    } catch {
      markPendingPrint(folio);
      showToast('No se pudo imprimir el ticket. Queda en cola pendiente.', 'error');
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
  browserPrintBtn.addEventListener('click', triggerBrowserPrint);

  actions.append(reprintBtn, browserPrintBtn);
  dialog.append(header, paper, actions);

  if (typeof dialog.showModal === 'function') {
    if (!dialog.open) dialog.showModal();
  } else {
    dialog.setAttribute('open', '');
  }
}

export function openCortePreviewModal(corteData) {
  const corte = corteData || {};
  const dialog = ensureTicketDialog();
  dialog.innerHTML = '';

  const tipo = String(corte.tipoCorte || 'X').toUpperCase() === 'Z' ? 'Z' : 'X';
  const fechaCorte = corte.fechaCorte || new Date().toISOString();
  const fechaIni = corte.fechaInicio || new Date(new Date(fechaCorte).setHours(0, 0, 0, 0)).toISOString();
  const totalEfectivo = Number(corte.totalEfectivo || 0);
  const totalTarjeta = Number(corte.totalTarjeta || 0);
  const totalTransfer = Number(corte.totalTransferencia || 0);
  const otros = Math.max(0, Number(corte.totalPrecioAbierto || 0));
  const fondoInicial = Number(corte.fondoInicial || 0);
  const entradas = Number(corte.entradasEfectivo ?? corte.depositosEfectivo ?? 0);
  const salidas = Number(corte.salidasEfectivo ?? corte.retirosEfectivo ?? 0);
  const propinasPagadas = Number(corte.propinasPagadas || 0);
  const efectivoEsperado = Number(corte.efectivoEsperado ?? (fondoInicial + totalEfectivo + entradas - salidas - propinasPagadas));
  const fondoContado = Number(corte.fondoSalidaContado ?? efectivoEsperado);
  const diff = corte.fondoSalidaContado != null
    ? (fondoContado - efectivoEsperado)
    : Number(corte.diferencia || 0);

  const saldoFinal = totalEfectivo + totalTarjeta + totalTransfer + otros + entradas - salidas - propinasPagadas;
  const totalFormasPago = totalEfectivo + totalTarjeta + totalTransfer;

  const header = document.createElement('div');
  header.className = 'pos-modal-header ticket-preview-no-print';
  const titleWrap = document.createElement('div');
  const title = document.createElement('h3');
  title.className = 'pos-modal-title';
  title.textContent = `Corte de Caja ${tipo} · 80 mm`;
  const sub = document.createElement('p');
  sub.className = 'pos-modal-subtitle';
  sub.textContent = `Folios #${corte.folioInicial ?? 0} a #${corte.folioFinal ?? 0}`;
  titleWrap.append(title, sub);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'btn btn-secondary btn-sm';
  closeBtn.textContent = 'Cerrar';
  closeBtn.addEventListener('click', () => dialog.close?.());
  header.append(titleWrap, closeBtn);

  const paper = document.createElement('div');
  paper.className = 'ticket-80mm-paper';

  appendFiscalHeader(paper);

  const corteTitle = document.createElement('div');
  corteTitle.className = 'ticket-80mm-center ticket-80mm-brand';
  corteTitle.textContent = `CORTE DE CAJA ${tipo}`;
  paper.appendChild(corteTitle);

  const addSection = (sectionTitle, rows) => {
    const sep = document.createElement('div');
    sep.className = 'ticket-80mm-sep';
    paper.appendChild(sep);

    if (sectionTitle) {
      const h = document.createElement('div');
      h.className = 'ticket-80mm-section-title';
      h.textContent = sectionTitle;
      paper.appendChild(h);
    }

    const box = document.createElement('div');
    box.className = 'ticket-80mm-totals';
    for (const [label, value, bold] of rows) {
      const r = document.createElement('div');
      r.className = bold ? 'ticket-80mm-total-row is-bold' : 'ticket-80mm-total-row';
      const l = document.createElement('span');
      l.textContent = label;
      const v = document.createElement('span');
      v.textContent = value;
      r.append(l, v);
      box.appendChild(r);
    }
    paper.appendChild(box);
  };

  addSection(null, [
    ['DEL:', formatTicketDateTime(fechaIni)],
    ['AL:', formatTicketDateTime(fechaCorte)],
    ['TURNO / CAJERA:', corte.usuario || 'Cajera'],
    ['CAJA - ESTACION:', corte.estacion || 'CAJA 01']
  ]);

  addSection('CAJA', [
    ['FONDO INICIAL:', formatMxn(fondoInicial)],
    ['+VENTAS EFECTIVO:', formatMxn(totalEfectivo)],
    ['+TARJETA:', formatMxn(totalTarjeta)],
    ['+TRANSFER:', formatMxn(totalTransfer)],
    ['+OTROS:', formatMxn(otros)],
    ['+ENTRADAS EFECTIVO:', formatMxn(entradas)],
    ['-SALIDAS EFECTIVO:', formatMxn(salidas)],
    ['-PROPINAS PAGADAS:', formatMxn(propinasPagadas)],
    ['=EFECTIVO ESPERADO:', formatMxn(efectivoEsperado), true],
    ['FONDO DE SALIDA CONTADO:', formatMxn(fondoContado), true],
    ['=SALDO FINAL:', formatMxn(saldoFinal), true]
  ]);

  const movsCaja = Array.isArray(corte.movimientosCaja) ? corte.movimientosCaja : [];
  if (movsCaja.length > 0) {
    const movRows = movsCaja.map((m) => {
      const hm = m.fechaCreacion
        ? new Date(m.fechaCreacion).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })
        : '';
      const sign = m.tipo === 'Entrada' ? '+$' : '-$';
      return [`${hm} ${m.motivo || ''}`, `${sign}${Number(m.monto || 0).toFixed(2)}`];
    });
    addSection('DETALLE ENTRADAS / SALIDAS', movRows);
  }

  addSection('FORMA DE PAGO VENTAS', [
    ['EFECTIVO:', formatMxn(totalEfectivo)],
    ['TARJETA DEBITO/CREDITO:', formatMxn(totalTarjeta)],
    ['TRANSFERENCIA:', formatMxn(totalTransfer)],
    ['TOTAL DE FORMAS DE PAGO:', formatMxn(totalFormasPago), true],
    ['Mesas:', formatMxn(corte.totalMesa || 0)],
    ['Domicilio:', formatMxn(corte.totalDomicilio || 0)],
    ['Mostrador:', formatMxn(corte.totalMostrador || 0)],
    ['Facturas :', formatMxn(corte.totalFacturasExcluidas ?? corte.totalFacturacionDescontada ?? 0)]
  ]);

  addSection(null, [
    ['FOLIO INICIAL:', `#${corte.folioInicial ?? 0}`],
    ['FOLIO FINAL:', `#${corte.folioFinal ?? 0}`]
  ]);

  const diffSign = diff >= 0 ? '+' : '-';
  const arqueoRows = [
    ['EFECTIVO ESPERADO:', formatMxn(efectivoEsperado)],
    ['FONDO SALIDA CONTADO:', formatMxn(fondoContado)],
    ['SOBRANTE(+) O FALTANTE(-):', `${diffSign}${formatMxn(Math.abs(diff))}`, true]
  ];
  if (Number(corte.totalFacturacionDescontada || 0) > 0) {
    arqueoRows.push([
      'VENTAS A FACTURACION:',
      `-${formatMxn(corte.totalFacturacionDescontada)}`,
      true
    ]);
  }
  if (Number(corte.foliosConSaldoPendienteCount || 0) > 0) {
    arqueoRows.push([
      'POR COBRAR PENDIENTE:',
      `${corte.foliosConSaldoPendienteCount} (${formatMxn(corte.saldosPendientesPorCobrar)})`,
      true
    ]);
  }
  addSection('ARQUEO DE CAJA', arqueoRows);

  const facturasPedidas = Array.isArray(corte.facturasPedidas) ? corte.facturasPedidas : [];
  if (String(corte.tipoCorte || '').toUpperCase() === 'Z' && facturasPedidas.length > 0) {
    const facRows = facturasPedidas.map((f) => [
      `${String(f.origen || 'Mostrador').toUpperCase()} #${f.numeroFolioConsecutivo}`,
      formatMxn(f.monto)
    ]);
    const sumFac = facturasPedidas.reduce((acc, f) => acc + Number(f.monto || 0), 0);
    facRows.push(['TOTAL FACTURAS:', formatMxn(sumFac), true]);
    addSection('FACTURAS PEDIDAS EN EL DIA', facRows);
  }

  const actions = document.createElement('div');
  actions.className = 'ticket-preview-actions ticket-preview-no-print';

  const printThermalBtn = document.createElement('button');
  printThermalBtn.type = 'button';
  printThermalBtn.className = 'btn btn-primary';
  printThermalBtn.textContent = 'Imprimir en Térmica';
  printThermalBtn.addEventListener('click', async () => {
    printThermalBtn.disabled = true;
    try {
      const printRes = await printCorteByConfig(corte);
      if (printRes?.printed) {
        showToast(`Corte ${tipo} enviado a impresora térmica.`, 'success');
      } else {
        showToast(printRes?.reason || 'La impresora térmica no respondió.', 'error');
      }
    } catch {
      showToast('La impresora térmica no respondió.', 'error');
    } finally {
      printThermalBtn.disabled = false;
    }
  });

  const browserPrintBtn = document.createElement('button');
  browserPrintBtn.type = 'button';
  browserPrintBtn.className = 'btn btn-secondary';
  browserPrintBtn.textContent = 'Imprimir Navegador / PDF';
  browserPrintBtn.addEventListener('click', triggerBrowserPrint);

  actions.append(printThermalBtn, browserPrintBtn);
  dialog.append(header, paper, actions);

  if (typeof dialog.showModal === 'function') {
    if (!dialog.open) dialog.showModal();
  } else {
    dialog.setAttribute('open', '');
  }
}

export function openRepartoLiquidacionPreviewModal({
  folios = [],
  cajeroNombre = 'Cajera',
  turnoId = null,
  metodoPago = 'Efectivo',
  fecha = new Date().toISOString()
} = {}) {
  const dialog = ensureTicketDialog();
  dialog.innerHTML = '';

  const totalEntregado = folios.reduce((acc, f) => acc + Number(f?.monto ?? f?.saldoPendiente ?? f?.total ?? 0), 0);

  const header = document.createElement('div');
  header.className = 'pos-modal-header ticket-preview-no-print';
  const titleWrap = document.createElement('div');
  const title = document.createElement('h3');
  title.className = 'pos-modal-title';
  title.textContent = `Comprobante de Liquidación · Reparto (${folios.length})`;
  const sub = document.createElement('p');
  sub.className = 'pos-modal-subtitle';
  sub.textContent = `Total entregado: ${formatMxn(totalEntregado)}`;
  titleWrap.append(title, sub);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'btn btn-secondary btn-sm';
  closeBtn.textContent = 'Cerrar';
  closeBtn.addEventListener('click', () => dialog.close?.());
  header.append(titleWrap, closeBtn);

  const paper = document.createElement('div');
  paper.className = 'ticket-80mm-paper';
  appendFiscalHeader(paper);

  const sep1 = document.createElement('div');
  sep1.className = 'ticket-80mm-sep';
  paper.appendChild(sep1);

  const badge = document.createElement('div');
  badge.className = 'ticket-80mm-center ticket-80mm-takeout-badge';
  badge.textContent = 'COMPROBANTE LIQUIDACION REPARTO';
  paper.appendChild(badge);

  const meta = document.createElement('div');
  meta.className = 'ticket-80mm-meta';
  const metaLines = [
    `FECHA/HORA: ${formatTicketDateTime(fecha)}`,
    ...(turnoId ? [`TURNO: #${turnoId}`] : []),
    `RECIBE EN CAJA: ${cajeroNombre}`,
    `METODO: ${metodoPago}`
  ];
  for (const l of metaLines) {
    const d = document.createElement('div');
    d.textContent = l;
    meta.appendChild(d);
  }
  paper.appendChild(meta);

  const sep2 = document.createElement('div');
  sep2.className = 'ticket-80mm-sep';
  paper.appendChild(sep2);

  const listWrap = document.createElement('div');
  listWrap.className = 'ticket-80mm-totals';
  for (const f of folios) {
    const row = document.createElement('div');
    row.className = 'ticket-80mm-total-row';
    const num = `#${String(f?.numeroFolioConsecutivo || f?.id || '').padStart(4, '0')}`;
    const cli = f?.clienteNombre || f?.nombreClienteOrden || 'Domicilio';
    const l = document.createElement('span');
    l.textContent = `${num} · ${cli}`;
    const v = document.createElement('span');
    v.textContent = formatMxn(f?.monto ?? f?.saldoPendiente ?? f?.total ?? 0);
    row.append(l, v);
    listWrap.appendChild(row);
  }
  const totalRow = document.createElement('div');
  totalRow.className = 'ticket-80mm-total-row is-bold';
  const tl = document.createElement('span');
  tl.textContent = 'TOTAL ENTREGADO:';
  const tv = document.createElement('span');
  tv.textContent = formatMxn(totalEntregado);
  totalRow.append(tl, tv);
  listWrap.appendChild(totalRow);
  paper.appendChild(listWrap);

  const footer = document.createElement('div');
  footer.className = 'ticket-80mm-center ticket-80mm-footer';
  footer.innerHTML = '<div>_____________________________</div><div>FIRMA REPARTIDOR / CAJERA</div>';
  paper.appendChild(footer);

  const actions = document.createElement('div');
  actions.className = 'ticket-preview-actions ticket-preview-no-print';
  const printThermalBtn = document.createElement('button');
  printThermalBtn.type = 'button';
  printThermalBtn.className = 'btn btn-primary';
  printThermalBtn.textContent = 'Imprimir en Térmica';
  printThermalBtn.addEventListener('click', async () => {
    printThermalBtn.disabled = true;
    try {
      const cfg = getCachedPrinterConfig();
      const base64 = buildRepartoLiquidacionEscPosBase64({ folios, cajeroNombre, turnoId, metodoPago, fecha });
      await dispatchEscPosBase64({ base64, cfg });
      showToast('Comprobante de reparto enviado a impresora.', 'success');
    } catch {
      showToast('La impresora térmica no respondió.', 'error');
    } finally {
      printThermalBtn.disabled = false;
    }
  });

  const browserPrintBtn = document.createElement('button');
  browserPrintBtn.type = 'button';
  browserPrintBtn.className = 'btn btn-secondary';
  browserPrintBtn.textContent = 'Imprimir Navegador / PDF';
  browserPrintBtn.addEventListener('click', triggerBrowserPrint);

  actions.append(printThermalBtn, browserPrintBtn);
  dialog.append(header, paper, actions);

  if (typeof dialog.showModal === 'function') {
    if (!dialog.open) dialog.showModal();
  } else {
    dialog.setAttribute('open', '');
  }
}
