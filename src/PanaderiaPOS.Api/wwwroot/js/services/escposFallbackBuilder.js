const LINE_WIDTH = 42;

const ESC_INIT = [0x1b, 0x40];
const ALIGN_CENTER = [0x1b, 0x61, 0x01];
const ALIGN_LEFT = [0x1b, 0x61, 0x00];
const DOUBLE_WIDTH_ON = [0x1d, 0x21, 0x10];
const DOUBLE_SIZE_ON = [0x1d, 0x21, 0x11];
const DOUBLE_HEIGHT_ON = [0x1d, 0x21, 0x01];
const NORMAL_SIZE = [0x1d, 0x21, 0x00];
const BOLD_ON = [0x1b, 0x45, 0x01];
const BOLD_OFF = [0x1b, 0x45, 0x00];
const PARTIAL_CUT = [0x1d, 0x56, 0x01];
const CUT_PAPER = [0x1d, 0x56, 0x42, 0x00];

function sanitizeAscii(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7e]/g, ' ');
}

function formatMxn(val) {
  return `$${Number(val || 0).toFixed(2)}`;
}

function formatTotal(label, amount) {
  const pad = Math.max(1, LINE_WIDTH - label.length - amount.length);
  return `${label}${' '.repeat(pad)}${amount}`;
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

function wrapText(text, maxWidth) {
  const lines = [];
  let remaining = sanitizeAscii(text).trim();
  while (remaining.length > maxWidth) {
    let split = remaining.lastIndexOf(' ', maxWidth);
    if (split <= 0) split = maxWidth;
    lines.push(remaining.slice(0, split).trimEnd());
    remaining = remaining.slice(split).trimStart();
  }
  if (remaining.length > 0) lines.push(remaining);
  return lines;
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

function amountToWords(amount) {
  const safe = Math.max(0, Number(amount || 0));
  let entero = Math.floor(safe);
  let centavos = Math.round((safe - entero) * 100);
  if (centavos === 100) {
    entero += 1;
    centavos = 0;
  }
  return `${numberToSpanishWords(entero)} PESOS ${String(centavos).padStart(2, '0')}/100 M.N.`;
}

function isTakeout(canal) {
  const c = String(canal || '').trim().toLowerCase();
  return c === 'para llevar' || c === 'domicilio';
}

function parseTransferNotes(folio) {
  const tdPagos = folio?.ticketDocument?.pagos;
  if (tdPagos) {
    return {
      monto: tdPagos.montoTransferido !== null && tdPagos.montoTransferido !== undefined ? Number(tdPagos.montoTransferido) : null,
      propina: tdPagos.propinaRepartidor !== null && tdPagos.propinaRepartidor !== undefined ? Number(tdPagos.propinaRepartidor) : null
    };
  }
  let monto = folio?.montoTransferido !== null && folio?.montoTransferido !== undefined
    ? Number(folio.montoTransferido)
    : null;
  let propina = folio?.propinaRepartidor !== null && folio?.propinaRepartidor !== undefined
    ? Number(folio.propinaRepartidor)
    : null;
  const notas = String(folio?.notas || '');
  if ((monto === null || Number.isNaN(monto)) && notas) {
    const m = notas.match(/Transferencia:\s*\$?(\d+(?:\.\d{1,2})?)/i);
    if (m) monto = Number(m[1]);
  }
  if ((propina === null || Number.isNaN(propina)) && notas) {
    const p = notas.match(/Propina(?:\s+repartidor)?:\s*\$?(\d+(?:\.\d{1,2})?)/i);
    if (p) propina = Number(p[1]);
  }
  return {
    monto: Number.isFinite(monto) ? monto : null,
    propina: Number.isFinite(propina) ? propina : null
  };
}

function bytesToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function buildOfflineEscPosBase64(folio, cajeraNombre = '', printerCfg = {}) {
  const out = [];
  const pushBytes = (arr) => {
    for (const b of arr) out.push(b);
  };
  const pushLine = (text = '') => {
    const clean = sanitizeAscii(text);
    for (let i = 0; i < clean.length; i++) {
      out.push(clean.charCodeAt(i) & 0x7f);
    }
    out.push(0x0a);
  };

  const corteParcial = printerCfg?.corteParcial !== false;
  const imprimirComandas = printerCfg?.imprimirComandas !== false;
  const canal = folio?.tipoCanal || folio?.canal || 'Mostrador';
  const takeout = isTakeout(canal);
  const folioLabel = folio?.numeroFolioConsecutivo
    ? `#${String(folio.numeroFolioConsecutivo).padStart(4, '0')}`
    : (folio?.localId || 'OFF-0000');
  const fechaStr = formatTicketDateTime(folio?.fechaCreacion);
  const cajero = sanitizeAscii(cajeraNombre || folio?.cajera || 'Cajera');
  const detalles = Array.isArray(folio?.detalles) ? folio.detalles : [];
  const total = Number(folio?.subtotal ?? folio?.total ?? 0);

  pushBytes(ESC_INIT);
  pushBytes(ALIGN_CENTER);
  pushBytes(BOLD_ON);
  pushBytes(DOUBLE_WIDTH_ON);
  pushLine('INCONTRO');
  pushBytes(NORMAL_SIZE);
  pushBytes(BOLD_OFF);

  pushLine('RFC: IMA9612046S8');
  pushLine('FRAY ANDRES DE URDANETA NO. 1970-B');
  pushLine('COL. JARDINES DE LA CRUZ 2DA. SECCION');
  pushLine('GUADALAJARA, JALISCO, MEXICO CP 44950');
  pushBytes(ALIGN_LEFT);
  pushLine('-'.repeat(LINE_WIDTH));

  pushLine(`FOLIO: ${folioLabel}`);
  pushLine(`FECHA: ${fechaStr}`);
  pushLine(`CAJERO: ${cajero}`);

  const isDomicilio = String(folio?.casoOperativo || '').toLowerCase() === 'domicilio' ||
    String(canal || '').trim().toLowerCase() === 'domicilio';
  if (isDomicilio) {
    pushBytes(ALIGN_CENTER);
    pushBytes(BOLD_ON);
    pushLine(Number(folio?.saldoPendiente || 0) > 0 ? '*** POR COBRAR AL ENTREGAR ***' : '*** ENVIO A DOMICILIO ***');
    pushBytes(BOLD_OFF);
    pushBytes(ALIGN_LEFT);

    pushBytes(BOLD_ON);
    pushBytes(DOUBLE_SIZE_ON);
    const largeWidth = Math.max(16, Math.floor(LINE_WIDTH / 2));
    if (folio?.clienteNombre) {
      for (const ln of wrapText(`CLIENTE: ${folio.clienteNombre}`, largeWidth)) pushLine(ln);
    }
    if (folio?.clienteTelefono) {
      for (const ln of wrapText(`TEL: ${folio.clienteTelefono}`, largeWidth)) pushLine(ln);
    }
    if (folio?.clienteDireccion) {
      for (const ln of wrapText(`DIR: ${folio.clienteDireccion}`, largeWidth)) pushLine(ln);
    }
    pushBytes(NORMAL_SIZE);
    pushBytes(BOLD_OFF);
  } else if (String(folio?.tipoCanal || folio?.canal || '').trim().toLowerCase() === 'mesa') {
    pushBytes(ALIGN_CENTER);
    pushBytes(BOLD_ON);
    pushLine('*** MESA / COMER AQUI ***');
    pushBytes(BOLD_OFF);
    pushBytes(ALIGN_LEFT);
    if (folio?.clienteNombre) pushLine(`CLIENTE: ${folio.clienteNombre}`);
  } else if (takeout) {
    pushBytes(ALIGN_CENTER);
    pushBytes(BOLD_ON);
    pushLine('*** PARA LLEVAR ***');
    pushBytes(BOLD_OFF);
    pushBytes(ALIGN_LEFT);
    if (folio?.clienteNombre) pushLine(`CLIENTE: ${folio.clienteNombre}`);
    if (folio?.clienteTelefono) pushLine(`TEL: ${folio.clienteTelefono}`);
  }
  if (folio?.fechaHoraEntrega) pushLine(`ENTREGA: ${formatEntrega24h(folio.fechaHoraEntrega)}`); else {
    pushLine('CANAL: MOSTRADOR');
  }

  pushLine('-'.repeat(LINE_WIDTH));
  pushBytes(BOLD_ON);
  pushLine('CANT  DESCRIPCION                 IMPORTE');
  pushBytes(BOLD_OFF);
  pushLine('-'.repeat(LINE_WIDTH));

  for (const d of detalles) {
    const qtyNum = Number(d.cantidad ?? 1);
    const qty = Number.isInteger(qtyNum) ? String(qtyNum) : String(Number(qtyNum.toFixed(3)));
    const qtyCol = qty.padEnd(5, ' ');
    const importe = Number(d.importeExacto ?? d.importe ?? d.subtotal ?? (qtyNum * Number(d.precioUnitario ?? 0)));
    const priceCol = formatMxn(importe);
    const descWidth = LINE_WIDTH - 6 - priceCol.length;
    const rawName = sanitizeAscii(d.descripcionLibre || d.productoNombre || 'Articulo').trim();
    const nameParts = rawName.split(' | ').map((s) => s.trim()).filter(Boolean);
    const name = nameParts[0] || rawName;

    if (name.length <= descWidth) {
      pushLine(`${qtyCol} ${name.padEnd(descWidth, ' ')} ${priceCol}`);
    } else {
      pushLine(`${qtyCol} ${name.slice(0, descWidth)} ${priceCol}`);
      let rest = name.slice(descWidth).trimStart();
      while (rest.length > 0) {
        pushLine(`      ${rest.slice(0, descWidth)}`);
        rest = rest.slice(descWidth).trimStart();
      }
    }

    for (let pIdx = 1; pIdx < nameParts.length; pIdx++) {
      for (const ln of wrapText(nameParts[pIdx], LINE_WIDTH - 6)) {
        pushLine(`      ${ln}`);
      }
    }

    if (d.notas) {
      pushLine(`      > ${d.notas}`);
    }
  }

  pushLine('-'.repeat(LINE_WIDTH));
  pushBytes(BOLD_ON);
  pushLine(formatTotal('TOTAL:', formatMxn(total)));
  pushBytes(BOLD_OFF);
  for (const l of wrapText(`SON: ${amountToWords(total)}`, LINE_WIDTH)) {
    pushLine(l);
  }

  pushLine('-'.repeat(LINE_WIDTH));
  const rawMetodo = Number(folio?.saldoPendiente || 0) <= 0 && folio?.metodoPagoLiquidacion
    ? folio.metodoPagoLiquidacion
    : (folio?.metodoPago || 'Efectivo');
  const isTransferMethod = String(rawMetodo).trim().toLowerCase() === 'transferencia';
  const metodoDisplay = isTransferMethod ? 'Transferencia' : String(rawMetodo).toUpperCase();
  pushLine(`FORMA DE PAGO: ${metodoDisplay}`);
  if (Array.isArray(folio?.pagos) && folio.pagos.length > 1) {
    for (const p of folio.pagos) {
      pushLine(formatTotal(`  PAGO ${String(p.metodoPago || '').toUpperCase()}:`, formatMxn(p.monto)));
    }
  }
  if (isTransferMethod) {
    const { monto, propina } = parseTransferNotes(folio);
    if (monto !== null) {
      pushLine(formatTotal('MONTO TRANSFERIDO:', formatMxn(monto)));
    }
    if (propina !== null && propina > 0) {
      pushBytes(BOLD_ON);
      pushLine(formatTotal('PROPINA REPARTIDOR:', formatMxn(propina)));
      pushBytes(BOLD_OFF);
    }
    if (folio?.bancoTransferencia) {
      pushLine(`BANCO: ${folio.bancoTransferencia}`);
    }
  }
  if (folio?.efectivoRecibido !== null && folio?.efectivoRecibido !== undefined) {
    pushLine(formatTotal('EFECTIVO RECIBIDO:', formatMxn(folio.efectivoRecibido)));
  }
  if (folio?.cambio !== null && folio?.cambio !== undefined) {
    pushLine(formatTotal('CAMBIO:', formatMxn(folio.cambio)));
  }
  if (Number(folio?.anticipo || 0) > 0 && Number(folio?.saldoPendiente || 0) > 0) {
    pushLine(formatTotal('ANTICIPO:', formatMxn(folio.anticipo)));
    pushBytes(BOLD_ON);
    pushLine(formatTotal('SALDO PENDIENTE:', formatMxn(folio.saldoPendiente)));
    pushBytes(BOLD_OFF);
  }

  pushLine();
  pushBytes(ALIGN_CENTER);
  pushLine('ESTE NO ES UN COMPROBANTE FISCAL');
  pushLine('GRACIAS POR SU PREFERENCIA');
  pushLine();
  pushLine();

  if (printerCfg?.onlyComanda) {
    out.length = 0;
  }

  if ((!imprimirComandas && !printerCfg?.onlyComanda) || detalles.length === 0) {
    pushBytes(corteParcial ? PARTIAL_CUT : CUT_PAPER);
    return bytesToBase64(new Uint8Array(out));
  }

  const barra = detalles.filter((d) => String(d.destinoImpresion || '').toLowerCase() === 'barra');
  const cocina = detalles.filter((d) => String(d.destinoImpresion || '').toLowerCase() !== 'barra');
  const groups = [];
  if (barra.length) groups.push({ station: 'BARRA', items: barra });
  if (cocina.length) groups.push({ station: 'COCINA', items: cocina });

  for (const grp of groups) {
    pushBytes(corteParcial ? PARTIAL_CUT : CUT_PAPER);
    pushBytes(ESC_INIT);
    pushBytes(ALIGN_CENTER);
    pushBytes(BOLD_ON);
    if (String(folio?.tipoCanal || folio?.canal || '').trim().toLowerCase() === 'mesa') {
      pushBytes(DOUBLE_SIZE_ON);
      pushLine('*** MESA / COMER AQUI ***');
      pushBytes(NORMAL_SIZE);
    } else if (takeout) {
      pushBytes(DOUBLE_SIZE_ON);
      pushLine('*** PARA LLEVAR ***');
      pushBytes(NORMAL_SIZE);
    } else {
      pushLine('Para llevar en mostrador');
    }
    pushBytes(BOLD_OFF);

    pushBytes(ALIGN_LEFT);
    pushLine(`FOLIO: ${folioLabel}`);
    pushLine(`FECHA: ${fechaStr}`);
    pushLine(`CAJERO: ${cajero}`);
    if (folio?.clienteNombre) pushLine(`CLIENTE: ${folio.clienteNombre}`);
    if (folio?.fechaHoraEntrega) pushLine(`ENTREGA: ${formatEntrega24h(folio.fechaHoraEntrega)}`);
    pushLine('='.repeat(LINE_WIDTH));

    for (const item of grp.items) {
      const qtyNum = Number(item.cantidad ?? 1);
      const qty = Number.isInteger(qtyNum) ? String(qtyNum) : String(Number(qtyNum.toFixed(3)));
      const rawName = sanitizeAscii(item.descripcionLibre || item.productoNombre || 'Articulo').trim();
      const nameParts = rawName.split(' | ').map((s) => s.trim()).filter(Boolean);
      const baseName = nameParts[0] || rawName;
      pushBytes(BOLD_ON);
      pushBytes(DOUBLE_HEIGHT_ON);
      pushLine(`${qty} ${baseName}`);
      for (let pIdx = 1; pIdx < nameParts.length; pIdx++) {
        pushLine(`  > ${nameParts[pIdx]}`);
      }
      pushBytes(NORMAL_SIZE);
      pushBytes(BOLD_OFF);
      if (item.notas) pushLine(`  > ${item.notas}`);
    }

    pushLine('='.repeat(LINE_WIDTH));
    pushLine();
    pushLine();
  }

  pushBytes(CUT_PAPER);
  return bytesToBase64(new Uint8Array(out));
}

export function buildRepartoLiquidacionEscPosBase64({
  folios = [],
  cajeroNombre = 'Cajera',
  turnoId = null,
  metodoPago = 'Efectivo',
  fecha = new Date().toISOString()
} = {}) {
  const out = [];
  const pushBytes = (arr) => {
    for (const b of arr) out.push(b);
  };
  const pushLine = (text = '') => {
    const clean = sanitizeAscii(text);
    for (let i = 0; i < clean.length; i++) {
      out.push(clean.charCodeAt(i));
    }
    out.push(0x0a);
  };

  const dtStr = formatTicketDateTime(fecha);
  const totalEntregado = folios.reduce((acc, f) => acc + Number(f?.monto ?? f?.saldoPendiente ?? f?.total ?? 0), 0);

  pushBytes(ESC_INIT);
  pushBytes(ALIGN_CENTER);
  pushBytes(BOLD_ON);
  pushBytes(DOUBLE_WIDTH_ON);
  pushLine('INCONTRO');
  pushBytes(NORMAL_SIZE);
  pushLine('COMPROBANTE LIQUIDACION REPARTO');
  pushBytes(BOLD_OFF);
  pushBytes(ALIGN_LEFT);
  pushLine('-'.repeat(LINE_WIDTH));
  pushLine(`FECHA/HORA : ${dtStr}`);
  if (turnoId) pushLine(`TURNO      : #${turnoId}`);
  pushLine(`RECIBE CAJA: ${sanitizeAscii(cajeroNombre)}`);
  pushLine(`METODO     : ${sanitizeAscii(metodoPago)}`);
  pushLine('-'.repeat(LINE_WIDTH));
  pushBytes(BOLD_ON);
  pushLine('FOLIO  CLIENTE                     MONTO');
  pushBytes(BOLD_OFF);
  pushLine('-'.repeat(LINE_WIDTH));

  for (const f of folios) {
    const num = `#${String(f?.numeroFolioConsecutivo || f?.id || '').padStart(4, '0')}`;
    const amt = formatMxn(f?.monto ?? f?.saldoPendiente ?? f?.total ?? 0);
    const cliMax = Math.max(8, LINE_WIDTH - num.length - amt.length - 2);
    const cli = sanitizeAscii(f?.clienteNombre || f?.nombreClienteOrden || 'Domicilio').slice(0, cliMax);
    const left = `${num} ${cli}`;
    const pad = Math.max(1, LINE_WIDTH - left.length - amt.length);
    pushLine(`${left}${' '.repeat(pad)}${amt}`);
  }

  pushLine('-'.repeat(LINE_WIDTH));
  pushBytes(BOLD_ON);
  pushBytes(DOUBLE_WIDTH_ON);
  pushLine(formatTotal('TOTAL ENTREGADO:', formatMxn(totalEntregado)));
  pushBytes(NORMAL_SIZE);
  pushBytes(BOLD_OFF);
  pushLine();
  pushLine();
  pushBytes(ALIGN_CENTER);
  pushLine('_______________________________');
  pushLine('FIRMA REPARTIDOR / CAJERA');
  pushLine();
  pushLine();
  pushBytes(CUT_PAPER);
  return bytesToBase64(new Uint8Array(out));
}
