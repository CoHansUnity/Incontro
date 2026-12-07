const PRINT_AGENT_PORT = 5155;

function getPrintAgentUrl() {
  const host = window.location.hostname || 'localhost';
  return `http://${host}:${PRINT_AGENT_PORT}/print/ticket`;
}

export async function printFolioTicket(folio, cajeraNombre = '') {
  const folioDisplay = folio.numeroFolioConsecutivo
    ? `#${String(folio.numeroFolioConsecutivo).padStart(4, '0')}`
    : (folio.localId || 'OFF-0000');

  const payload = {
    folioDisplay,
    tipoCanal: folio.tipoCanal,
    estado: folio.estado,
    fechaCreacion: folio.fechaCreacion || new Date().toISOString(),
    cajeraNombre,
    clienteNombre: folio.clienteNombre || null,
    clienteTelefono: folio.clienteTelefono || null,
    clienteDireccion: folio.clienteDireccion || null,
    subtotal: Number(folio.subtotal || 0),
    anticipo: Number(folio.anticipo || 0),
    saldoPendiente: Number(folio.saldoPendiente || 0),
    metodoPago: folio.metodoPago || null,
    bancoTransferencia: folio.bancoTransferencia || null,
    referenciaTransferencia: folio.referenciaTransferencia || null,
    titularTransferencia: folio.titularTransferencia || null,
    transferenciaVerificada: folio.transferenciaVerificada !== false,
    efectivoRecibido: folio.efectivoRecibido ?? null,
    cambio: folio.cambio ?? null,
    items: (folio.detalles || []).map((d) => ({
      nombre: d.descripcionLibre || d.productoNombre || 'Artículo',
      cantidad: Number(d.cantidad),
      precioUnitario: Number(d.precioUnitario),
      importe: Number(d.importe ?? d.subtotal ?? (Number(d.cantidad) * Number(d.precioUnitario))),
      destinoImpresion: d.destinoImpresion || 'Cocina',
      notas: d.notas || null
    }))
  };

  const response = await fetch(getPrintAgentUrl(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    throw new Error(`PrintAgent HTTP ${response.status}`);
  }

  return response.json();
}

export async function printCorteTicket(corte) {
  const host = window.location.hostname || 'localhost';
  const response = await fetch(`http://${host}:${PRINT_AGENT_PORT}/print/corte`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(corte)
  });

  if (!response.ok) {
    throw new Error(`PrintAgent HTTP ${response.status}`);
  }

  return response.json();
}
