export function createPastelEventoModal({
  productos,
  clientes,
  session,
  formatMxn,
  showToast,
  createLocalUuid,
  splitAddressAndCruces,
  normalizeSearchText,
  fetchClientes,
  createCliente,
  updateCliente,
  createFolio,
  refreshProgramadosBadge,
  refreshFacturasBadge,
  loadProgramadosPendientes,
  openTicketPreviewModal,
  refreshRecentTicketsBadge,
  panelProgramados
}) {  // === PASTELES PARA EVENTOS (PUNTO 3a) & PEDIDOS PENDIENTES (PUNTO 11) ===
  const pastelEventoModal = document.getElementById('pastel-evento-modal');
  const peItemsList = document.getElementById('pe-items-list');
  const peTotalAmountEl = document.getElementById('pe-total-amount');
  const peClienteNombre = document.getElementById('pe-cliente-nombre');
  const peClienteTel = document.getElementById('pe-cliente-tel');
  const peTelHint = document.getElementById('pe-tel-hint');
  const peNameSuggestions = document.getElementById('pe-name-suggestions');
  const peClientLookupBar = document.getElementById('pe-client-lookup-bar');
  const peClientFoundText = document.getElementById('pe-client-found-text');
  const btnPeClearClient = document.getElementById('btn-pe-clear-client');
  const peFechaEntrega = document.getElementById('pe-fecha-entrega');
  const btnPeMostrador = document.getElementById('btn-pe-mostrador');
  const btnPeDomicilio = document.getElementById('btn-pe-domicilio');
  const peDomicilioFields = document.getElementById('pe-domicilio-fields');
  const peDireccion = document.getElementById('pe-direccion');
  const peCruces = document.getElementById('pe-cruces');
  const peChkAnticipo = document.getElementById('pe-chk-anticipo');
  const peChkContado = document.getElementById('pe-chk-contado');
  const peAnticipoBox = document.getElementById('pe-anticipo-box');
  const peAnticipoMonto = document.getElementById('pe-anticipo-monto');
  const peSaldoRestante = document.getElementById('pe-saldo-restante');
  const peMixtoBox = document.getElementById('pe-mixto-box');
  const peMixtoM1 = document.getElementById('pe-mixto-m1');
  const peMixtoA1 = document.getElementById('pe-mixto-a1');
  const peMixtoM2 = document.getElementById('pe-mixto-m2');
  const peMixtoA2 = document.getElementById('pe-mixto-a2');
  const peMixtoStatus = document.getElementById('pe-mixto-status');
  const btnSavePeModal = document.getElementById('btn-save-pe-modal');

  let peRows = [];
  let peDeliveryMode = 'Mostrador';
  let pePayMethod = 'Efectivo';
  let peSelectedClient = null;
  let peLastTelLookup = '';
  let peNameSearchTimer = null;
  let peNameSearchSeq = 0;

  function syncPeTelMask() {
    if (!peClienteTel) return '';
    const digits = String(peClienteTel.value || '').replace(/\D/g, '').slice(0, 10);
    if (peClienteTel.value !== digits) peClienteTel.value = digits;
    if (peTelHint) {
      if (digits.length === 10) {
        peTelHint.textContent = '✓ Teléfono completo (10/10)';
        peTelHint.classList.remove('is-incomplete');
        peTelHint.classList.add('is-complete');
      } else {
        const missing = 10 - digits.length;
        peTelHint.textContent = `Faltan ${missing} ${missing === 1 ? 'dígito' : 'dígitos'} (${digits.length}/10)`;
        peTelHint.classList.add('is-incomplete');
        peTelHint.classList.remove('is-complete');
      }
    }
    return digits;
  }

  function hidePeNameSuggestions() {
    if (!peNameSuggestions) return;
    peNameSuggestions.innerHTML = '';
    peNameSuggestions.classList.add('hidden');
  }

  function applyClientToPe(cli, fromName = false) {
    if (!cli) return;
    peSelectedClient = cli;
    const cleanTel = String(cli.telefono || '').replace(/\D/g, '').slice(-10);
    if (cleanTel && peClienteTel) {
      peClienteTel.value = cleanTel;
      peLastTelLookup = cleanTel;
    }
    syncPeTelMask();
    if (peClienteNombre) peClienteNombre.value = cli.nombre || '';
    const parsed = splitAddressAndCruces(cli.direccion, cli.referenciasEntrega || cli.notas);
    if (peDireccion) peDireccion.value = parsed.dir;
    if (peCruces) peCruces.value = parsed.cruces;
    if (peClientFoundText) {
      peClientFoundText.textContent = fromName
        ? `✓ Cliente seleccionado: ${cli.nombre}`
        : `✓ Cliente registrado encontrado: ${cli.nombre}`;
    }
    peClientLookupBar?.classList.remove('hidden');
    hidePeNameSuggestions();
  }

  function clearPeClientState({ keepPhone = false } = {}) {
    peSelectedClient = null;
    if (!keepPhone) {
      peLastTelLookup = '';
      if (peClienteTel) peClienteTel.value = '';
      syncPeTelMask();
    }
    if (peClienteNombre) peClienteNombre.value = '';
    if (peDireccion) peDireccion.value = '';
    if (peCruces) peCruces.value = '';
    peClientLookupBar?.classList.add('hidden');
    hidePeNameSuggestions();
  }

  async function lookupPeClientByPhone(digits) {
    const matchDigits = (tel) => {
      const clean = String(tel || '').replace(/\D/g, '');
      return clean === digits || (clean.length > 10 && clean.endsWith(digits));
    };
    let found = clientes.find((c) => matchDigits(c.telefono));
    if (!found && navigator.onLine) {
      try {
        const remote = await fetchClientes(digits, false);
        if (Array.isArray(remote)) {
          const rf = remote.find((c) => matchDigits(c.telefono));
          if (rf) {
            found = rf;
            const idx = clientes.findIndex((x) => x.id === rf.id);
            if (idx >= 0) clientes[idx] = rf;
            else clientes.push(rf);
          }
        }
      } catch { /* ignore */ }
    }
    if (found) applyClientToPe(found, false);
  }

  function renderPeNameSuggestions(matches) {
    if (!peNameSuggestions) return;
    peNameSuggestions.innerHTML = '';
    if (!matches.length) {
      peNameSuggestions.classList.add('hidden');
      return;
    }
    for (const cli of matches.slice(0, 8)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'step2-name-option';
      const parsed = splitAddressAndCruces(cli.direccion, cli.referenciasEntrega || cli.notas);
      const addrText = [parsed.dir, parsed.cruces ? `Cruces: ${parsed.cruces}` : ''].filter(Boolean).join(' · ') || 'Sin dirección';
      btn.innerHTML = `
        <div class="step2-name-option-top">
          <span class="step2-name-option-name">${cli.nombre || ''}</span>
          <span class="step2-name-option-tel">${cli.telefono || 'Sin teléfono'}</span>
        </div>
        <span class="step2-name-option-addr">${addrText}</span>
      `;
      btn.addEventListener('click', () => applyClientToPe(cli, true));
      peNameSuggestions.appendChild(btn);
    }
    peNameSuggestions.classList.remove('hidden');
  }

  async function searchPeClientsByName(rawQuery) {
    const seq = ++peNameSearchSeq;
    const normQ = normalizeSearchText(rawQuery);
    if (normQ.length < 2) {
      hidePeNameSuggestions();
      return;
    }
    const byId = new Map();
    for (const c of clientes) {
      if (c.activo !== false && normalizeSearchText(c.nombre).includes(normQ)) {
        byId.set(c.id, c);
      }
    }
    renderPeNameSuggestions([...byId.values()]);
    if (navigator.onLine) {
      try {
        const remote = await fetchClientes(rawQuery.trim(), false);
        if (seq !== peNameSearchSeq) return;
        if (Array.isArray(remote)) {
          for (const rc of remote) {
            if (rc.activo !== false && normalizeSearchText(rc.nombre).includes(normQ)) {
              byId.set(rc.id, rc);
              const idx = clientes.findIndex((x) => x.id === rc.id);
              if (idx >= 0) clientes[idx] = rc;
              else clientes.push(rc);
            }
          }
          renderPeNameSuggestions([...byId.values()]);
        }
      } catch { /* ignore */ }
    }
  }

  function syncPeMixtoMethod2Options() {
    if (!peMixtoM1 || !peMixtoM2) return;
    const m1 = peMixtoM1.value;
    const prev = peMixtoM2.value;
    const allowed = ['Efectivo', 'Tarjeta', 'Transferencia'].filter((m) => m !== m1);
    peMixtoM2.innerHTML = '';
    for (const m of allowed) {
      const opt = document.createElement('option');
      opt.value = m;
      opt.textContent = m;
      peMixtoM2.appendChild(opt);
    }
    peMixtoM2.value = allowed.includes(prev) ? prev : allowed[0];
  }

  function updatePeMixtoStatus() {
    if (!peMixtoStatus) return false;
    const total = peRows.reduce((acc, r) => acc + Math.max(0, Number(r.precio || 0)), 0);
    const isContado = Boolean(peChkContado?.checked);
    const a1 = Math.max(0, Number(peMixtoA1?.value || 0));
    const a2 = Math.max(0, Number(peMixtoA2?.value || 0));
    const sum = Number((a1 + a2).toFixed(2));
    const distinct = peMixtoM1?.value !== peMixtoM2?.value;

    if (isContado) {
      const diff = Number((total - sum).toFixed(2));
      const valid = distinct && a1 > 0 && a2 > 0 && Math.abs(diff) <= 0.01 && total > 0;
      peMixtoStatus.classList.toggle('is-valid', valid);
      peMixtoStatus.classList.toggle('is-error', !valid);
      peMixtoStatus.textContent = valid
        ? `✓ Pago contado mixto: ${peMixtoM1.value} ${formatMxn(a1)} + ${peMixtoM2.value} ${formatMxn(a2)} = ${formatMxn(total)}`
        : (diff > 0.01 ? `Faltan ${formatMxn(diff)} para cubrir ${formatMxn(total)}` : `Excede por ${formatMxn(Math.abs(diff))} (${formatMxn(total)})`);
      return valid;
    }

    const validAnt = distinct && a1 > 0 && a2 > 0 && (total === 0 || sum <= total + 0.01);
    if (peAnticipoMonto && pePayMethod === 'Mixto') {
      peAnticipoMonto.value = sum > 0 ? sum.toFixed(2) : '';
    }
    peMixtoStatus.classList.toggle('is-valid', validAnt);
    peMixtoStatus.classList.toggle('is-error', !validAnt);
    peMixtoStatus.textContent = validAnt
      ? `✓ Anticipo mixto: ${peMixtoM1.value} ${formatMxn(a1)} + ${peMixtoM2.value} ${formatMxn(a2)} = ${formatMxn(sum)}`
      : (total > 0 && sum > total ? `El anticipo (${formatMxn(sum)}) supera el total (${formatMxn(total)})` : 'Captura montos > $0.00 en ambas formas de pago.');
    return validAnt;
  }

  function syncPeMixtoVisibility() {
    const isMixto = pePayMethod === 'Mixto';
    peMixtoBox?.classList.toggle('hidden', !isMixto);
    if (peAnticipoMonto) peAnticipoMonto.readOnly = isMixto;
    if (isMixto) {
      syncPeMixtoMethod2Options();
      const total = peRows.reduce((acc, r) => acc + Math.max(0, Number(r.precio || 0)), 0);
      if (peChkContado?.checked && total > 0) {
        const half = Number((total / 2).toFixed(2));
        if (peMixtoA1) peMixtoA1.value = half.toFixed(2);
        if (peMixtoA2) peMixtoA2.value = (total - half).toFixed(2);
      } else {
        if (peMixtoA1 && !peMixtoA1.value) peMixtoA1.value = '';
        if (peMixtoA2 && !peMixtoA2.value) peMixtoA2.value = '';
      }
      updatePeMixtoStatus();
    }
  }

  peClienteTel?.addEventListener('input', () => {
    const digits = syncPeTelMask();
    if (digits.length === 10 && digits !== peLastTelLookup) {
      peLastTelLookup = digits;
      void lookupPeClientByPhone(digits);
    } else if (digits.length < 10) {
      peLastTelLookup = '';
    }
  });

  peClienteNombre?.addEventListener('input', () => {
    const val = peClienteNombre.value || '';
    if (peNameSearchTimer) clearTimeout(peNameSearchTimer);
    if (normalizeSearchText(val).length < 2) {
      hidePeNameSuggestions();
      return;
    }
    peNameSearchTimer = setTimeout(() => { void searchPeClientsByName(val); }, 250);
  });

  btnPeClearClient?.addEventListener('click', () => {
    clearPeClientState({ keepPhone: false });
    peClienteTel?.focus();
  });

  peMixtoM1?.addEventListener('change', () => { syncPeMixtoMethod2Options(); updatePeMixtoStatus(); updatePeTotals(); });
  peMixtoM2?.addEventListener('change', () => { updatePeMixtoStatus(); updatePeTotals(); });
  peMixtoA1?.addEventListener('input', () => {
    const total = peRows.reduce((acc, r) => acc + Math.max(0, Number(r.precio || 0)), 0);
    if (peChkContado?.checked) {
      const a1 = Math.max(0, Math.min(total, Number(peMixtoA1.value || 0)));
      if (peMixtoA2) peMixtoA2.value = Math.max(0, total - a1).toFixed(2);
    }
    updatePeMixtoStatus();
    updatePeTotals();
  });
  peMixtoA2?.addEventListener('input', () => {
    const total = peRows.reduce((acc, r) => acc + Math.max(0, Number(r.precio || 0)), 0);
    if (peChkContado?.checked) {
      const a2 = Math.max(0, Math.min(total, Number(peMixtoA2.value || 0)));
      if (peMixtoA1) peMixtoA1.value = Math.max(0, total - a2).toFixed(2);
    }
    updatePeMixtoStatus();
    updatePeTotals();
  });

  function getPastelEventoBaseProduct() {
    return productos.find((p) => String(p.codigo || '').trim() === '27999' || String(p.nombre || '').trim().toUpperCase() === 'PASTEL PARA EVENTO') || null;
  }

  function updatePeTotals() {
    if (pePayMethod === 'Mixto') updatePeMixtoStatus();
    const total = peRows.reduce((acc, r) => acc + Math.max(0, Number(r.precio || 0)), 0);
    if (peTotalAmountEl) peTotalAmountEl.textContent = formatMxn(total);
    if (peChkAnticipo?.checked) {
      const ant = Math.max(0, Number(peAnticipoMonto?.value || 0));
      const rest = Math.max(0, total - ant);
      if (peSaldoRestante) peSaldoRestante.textContent = formatMxn(rest);
    } else if (peSaldoRestante) {
      peSaldoRestante.textContent = formatMxn(0);
    }
  }

  function renderPeRows() {
    if (!peItemsList) return;
    peItemsList.innerHTML = '';
    peRows.forEach((row, idx) => {
      const wrap = document.createElement('div');
      wrap.className = 'pe-item-row';

      const desc = document.createElement('textarea');
      desc.className = 'input-compact pe-item-desc';
      desc.rows = 2;
      desc.maxLength = 400;
      desc.placeholder = 'Ej. Pastel 3 leches 40 personas, relleno durazno, dedicatoria...';
      desc.value = row.descripcion;
      desc.addEventListener('input', () => {
        row.descripcion = desc.value;
      });

      const price = document.createElement('input');
      price.type = 'number';
      price.step = '0.01';
      price.min = '0';
      price.inputMode = 'decimal';
      price.className = 'input-compact';
      price.placeholder = 'Precio $ (opc.)';
      price.value = row.precio === '' ? '' : String(row.precio);
      price.addEventListener('input', () => {
        row.precio = price.value;
        updatePeTotals();
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-secondary btn-sm';
      delBtn.textContent = '✕';
      delBtn.disabled = peRows.length <= 1;
      delBtn.addEventListener('click', () => {
        if (peRows.length <= 1) return;
        peRows.splice(idx, 1);
        renderPeRows();
        updatePeTotals();
      });

      wrap.append(desc, price, delBtn);
      peItemsList.appendChild(wrap);
    });
  }

  function setPeDeliveryMode(mode) {
    peDeliveryMode = mode;
    btnPeMostrador?.classList.toggle('btn-primary', mode === 'Mostrador');
    btnPeMostrador?.classList.toggle('btn-auto', mode === 'Mostrador');
    btnPeMostrador?.classList.toggle('btn-secondary', mode !== 'Mostrador');
    btnPeDomicilio?.classList.toggle('btn-primary', mode === 'Domicilio');
    btnPeDomicilio?.classList.toggle('btn-auto', mode === 'Domicilio');
    btnPeDomicilio?.classList.toggle('btn-secondary', mode !== 'Domicilio');
    peDomicilioFields?.classList.toggle('hidden', mode !== 'Domicilio');
  }

  function openPastelEventoModal() {
    if (!pastelEventoModal) return;
    peRows = [{ descripcion: '', precio: '' }];
    clearPeClientState({ keepPhone: false });
    if (peFechaEntrega) peFechaEntrega.value = '';
    if (peAnticipoMonto) peAnticipoMonto.value = '';
    if (peMixtoA1) peMixtoA1.value = '';
    if (peMixtoA2) peMixtoA2.value = '';
    if (peChkAnticipo) peChkAnticipo.checked = true;
    if (peChkContado) peChkContado.checked = false;
    peAnticipoBox?.classList.remove('hidden');
    pePayMethod = 'Efectivo';
    pastelEventoModal.querySelectorAll('.pe-method-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.peMethod === pePayMethod);
    });
    syncPeMixtoVisibility();
    setPeDeliveryMode('Mostrador');
    renderPeRows();
    updatePeTotals();
    if (!pastelEventoModal.open) pastelEventoModal.showModal();
  }

  document.getElementById('btn-pe-add-row')?.addEventListener('click', () => {
    peRows.push({ descripcion: '', precio: '' });
    renderPeRows();
    updatePeTotals();
  });
  btnPeMostrador?.addEventListener('click', () => setPeDeliveryMode('Mostrador'));
  btnPeDomicilio?.addEventListener('click', () => setPeDeliveryMode('Domicilio'));
  peAnticipoMonto?.addEventListener('input', updatePeTotals);

  peChkAnticipo?.addEventListener('change', () => {
    if (peChkAnticipo.checked && peChkContado) peChkContado.checked = false;
    if (!peChkAnticipo.checked && peChkContado) peChkContado.checked = true;
    peAnticipoBox?.classList.toggle('hidden', !peChkAnticipo.checked);
    syncPeMixtoVisibility();
    updatePeTotals();
  });
  peChkContado?.addEventListener('change', () => {
    if (peChkContado.checked && peChkAnticipo) peChkAnticipo.checked = false;
    if (!peChkContado.checked && peChkAnticipo) peChkAnticipo.checked = true;
    peAnticipoBox?.classList.toggle('hidden', !peChkAnticipo?.checked);
    syncPeMixtoVisibility();
    updatePeTotals();
  });

  pastelEventoModal?.querySelectorAll('.pe-method-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      pePayMethod = btn.dataset.peMethod || 'Efectivo';
      pastelEventoModal.querySelectorAll('.pe-method-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.peMethod === pePayMethod);
      });
      syncPeMixtoVisibility();
      updatePeTotals();
    });
  });

  document.getElementById('btn-close-pe-modal')?.addEventListener('click', () => pastelEventoModal?.close());
  document.getElementById('btn-cancel-pe-modal')?.addEventListener('click', () => pastelEventoModal?.close());
  pastelEventoModal?.addEventListener('click', (e) => { if (e.target === pastelEventoModal) pastelEventoModal.close(); });

  btnSavePeModal?.addEventListener('click', async () => {
    const validRows = peRows
      .map((r) => ({
        descripcion: String(r.descripcion || '').trim(),
        precio: Math.max(0, Number(r.precio || 0))
      }))
      .filter((r) => r.descripcion.length > 0);

    if (!validRows.length) {
      showToast('Captura al menos una partida con descripción del pastel o evento.', 'error');
      return;
    }
    const nombre = (peClienteNombre?.value || '').trim();
    const tel = (peClienteTel?.value || '').replace(/\D/g, '').slice(0, 10);
    const fechaEnt = (peFechaEntrega?.value || '').trim();
    if (!nombre) { showToast('Captura el nombre del cliente.', 'error'); peClienteNombre?.focus(); return; }
    if (tel.length !== 10) { showToast('Captura el número de contacto de 10 dígitos.', 'error'); peClienteTel?.focus(); return; }
    if (!fechaEnt) { showToast('Captura la fecha y hora de entrega.', 'error'); peFechaEntrega?.focus(); return; }

    let dirFull = null;
    if (peDeliveryMode === 'Domicilio') {
      const d = (peDireccion?.value || '').trim();
      const c = (peCruces?.value || '').trim();
      if (!d || !c) {
        showToast('En entrega a Domicilio captura dirección y dos cruces.', 'error');
        return;
      }
      dirFull = `${d} (Cruces: ${c})`;
    }

    const total = Number(validRows.reduce((acc, r) => acc + r.precio, 0).toFixed(2));
    const isContado = Boolean(peChkContado?.checked);
    let anticipo = isContado ? total : Number(Math.max(0, Number(peAnticipoMonto?.value || 0)).toFixed(2));
    let pePagos = null;
    let peMetodoLabel = pePayMethod;

    if (pePayMethod === 'Mixto') {
      if (!updatePeMixtoStatus()) {
        showToast('Verifica los montos y métodos de pago en Pago Mixto.', 'error');
        return;
      }
      const m1 = peMixtoM1.value;
      const m2 = peMixtoM2.value;
      const a1 = Number(Number(peMixtoA1.value).toFixed(2));
      const a2 = Number(Number(peMixtoA2.value).toFixed(2));
      anticipo = Number((a1 + a2).toFixed(2));
      peMetodoLabel = `${m1} / ${m2}`;
      pePagos = [
        { metodoPago: m1, monto: a1, montoRecibido: m1 === 'Efectivo' ? a1 : null, cambio: m1 === 'Efectivo' ? 0 : null },
        { metodoPago: m2, monto: a2, montoRecibido: m2 === 'Efectivo' ? a2 : null, cambio: m2 === 'Efectivo' ? 0 : null }
      ];
    }

    if (anticipo > total && total > 0) {
      showToast('El anticipo no puede ser mayor al monto total.', 'error');
      peAnticipoMonto?.focus();
      return;
    }

    // Auto-registro de cliente nuevo si no existe
    let peCliId = peSelectedClient?.id > 0 ? peSelectedClient.id : null;
    if (!peCliId) {
      const existingCli = clientes.find((c) => {
        const ct = String(c.telefono || '').replace(/\D/g, '');
        return ct === tel || (ct.length > 10 && ct.endsWith(tel));
      });
      if (existingCli?.id > 0) peCliId = existingCli.id;
    }
    if (!peCliId && navigator.onLine) {
      try {
        const dirVal = (peDireccion?.value || '').trim();
        const crucesVal = (peCruces?.value || '').trim();
        const createdCli = await createCliente({
          nombre,
          telefono: tel,
          direccion: dirVal || null,
          referenciasEntrega: crucesVal || null,
          activo: true
        });
        if (createdCli?.id) {
          peCliId = createdCli.id;
          clientes.push(createdCli);
          void sqliteClient.saveLocalCliente(createdCli).catch(() => {});
        }
      } catch { /* do not block order */ }
    }

    const baseProd = getPastelEventoBaseProduct();
    const detallesPastelJson = JSON.stringify({
      partidas: validRows.map((r) => ({ descripcion: r.descripcion, precio: r.precio })),
      fechaHoraEntrega: fechaEnt,
      tipoEntrega: peDeliveryMode,
      observaciones: validRows.map((r) => r.descripcion).join(' | ')
    });
    const payload = {
      clienteUuid: createLocalUuid(),
      clientRequestId: createLocalUuid(),
      tipoCanal: peDeliveryMode,
      casoOperativo: 'PasteleriaEspecial',
      origenPedido: 'Mostrador',
      esProgramado: true,
      fechaHoraEntrega: fechaEnt,
      detallesPastelJson,
      requiereFactura: false,
      condicionPago: isContado ? 'Contado' : 'Anticipo',
      anticipo,
      metodoPago: peMetodoLabel,
      pagos: pePagos,
      clienteId: peCliId,
      clienteNombre: nombre,
      clienteTelefono: tel,
      clienteDireccion: dirFull,
      efectivoRecibido: pePayMethod === 'Efectivo' && anticipo > 0 ? anticipo : null,
      cambio: pePayMethod === 'Efectivo' && anticipo > 0 ? 0 : null,
      detalles: validRows.map((r) => ({
        productoId: baseProd?.id ?? null,
        descripcionLibre: r.descripcion.slice(0, 500),
        cantidad: 1,
        precioUnitario: r.precio
      }))
    };

    btnSavePeModal.disabled = true;
    try {
      const res = await createFolio(payload);
      const folio = res?.folio;
      pastelEventoModal?.close();
      showToast(`Pedido de evento #${folio?.numeroFolioConsecutivo || ''} guardado.`, 'success');
      await refreshProgramadosBadge();
  await refreshFacturasBadge();
      if (!panelProgramados?.classList.contains('hidden')) {
        await loadProgramadosPendientes();
      }
      if (folio) {
        openTicketPreviewModal({ ...folio, cajera: session.nombre }, {
          onPrinted: () => refreshRecentTicketsBadge()
        });
      }
    } catch (err) {
      showToast(err?.message || 'No se pudo guardar el pedido de pastel para evento.', 'error');
    } finally {
      btnSavePeModal.disabled = false;
    }
  });

  return {
    openPastelEventoModal
  };
}