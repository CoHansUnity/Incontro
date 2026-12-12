export function createFoliosBoards({
  clientes,
  fetchClientes,
  formatMxn,
  showToast,
  solicitarFacturaFolio,
  fetchFacturasPendientes,
  marcarFacturaEmitidaFolio,
  badgeFacturasEl,
  refreshFoliosTable,
  panelFacturas
}) {  // === FACTURACIÓN EN TICKETS Y TABLERO FACTURAS PENDIENTES (PUNTO 9) ===
  const solicitarFacturaModal = document.getElementById('solicitar-factura-modal');
  const sfSubtitle = document.getElementById('sf-subtitle');
  const sfTelefono = document.getElementById('sf-telefono');
  const sfTelHint = document.getElementById('sf-tel-hint');
  const sfNombre = document.getElementById('sf-nombre');
  const btnExecSfModal = document.getElementById('btn-exec-sf-modal');
  const facturasListEl = document.getElementById('pos-facturas-list');

  let sfTargetFolio = null;

  function syncSfTelMask() {
    if (!sfTelefono) return '';
    const digits = String(sfTelefono.value || '').replace(/\D/g, '').slice(0, 10);
    if (sfTelefono.value !== digits) sfTelefono.value = digits;
    if (sfTelHint) {
      if (digits.length === 10) {
        sfTelHint.textContent = '✓ Teléfono completo (10/10)';
        sfTelHint.classList.remove('is-incomplete');
        sfTelHint.classList.add('is-complete');
      } else {
        const missing = 10 - digits.length;
        sfTelHint.textContent = `Faltan ${missing} ${missing === 1 ? 'dígito' : 'dígitos'} (${digits.length}/10)`;
        sfTelHint.classList.add('is-incomplete');
        sfTelHint.classList.remove('is-complete');
      }
    }
    return digits;
  }

  async function lookupSfClientByPhone(digits) {
    const matchDigits = (tel) => {
      const clean = String(tel || '').replace(/\D/g, '');
      return clean === digits || (clean.length > 10 && clean.endsWith(digits));
    };
    let found = clientes.find((c) => matchDigits(c.telefono));
    if (!found && navigator.onLine) {
      try {
        const remote = await fetchClientes(digits, false);
        if (Array.isArray(remote)) found = remote.find((c) => matchDigits(c.telefono));
      } catch { /* ignore */ }
    }
    if (found?.nombre && sfNombre && !sfNombre.value.trim()) {
      sfNombre.value = found.nombre;
    }
  }

  function openSolicitarFacturaModal(folio) {
    if (!folio || !solicitarFacturaModal) return;
    sfTargetFolio = folio;
    const totalAmt = Number(folio.total ?? folio.subtotal ?? 0);
    if (sfSubtitle) {
      sfSubtitle.textContent = `Folio #${folio.numeroFolioConsecutivo || folio.id} · Total: ${formatMxn(totalAmt)}`;
    }
    const cleanTel = String(folio.facturaTelefono || folio.clienteTelefono || '').replace(/\D/g, '').slice(-10);
    if (sfTelefono) sfTelefono.value = cleanTel;
    if (sfNombre) sfNombre.value = folio.facturaNombre || folio.clienteNombre || '';
    syncSfTelMask();
    if (!solicitarFacturaModal.open) solicitarFacturaModal.showModal();
    setTimeout(() => {
      if (cleanTel.length !== 10) sfTelefono?.focus();
      else sfNombre?.focus();
    }, 40);
  }

  sfTelefono?.addEventListener('input', () => {
    const digits = syncSfTelMask();
    if (digits.length === 10) void lookupSfClientByPhone(digits);
  });

  document.getElementById('btn-close-sf-modal')?.addEventListener('click', () => solicitarFacturaModal?.close());
  document.getElementById('btn-cancel-sf-modal')?.addEventListener('click', () => solicitarFacturaModal?.close());
  solicitarFacturaModal?.addEventListener('click', (e) => { if (e.target === solicitarFacturaModal) solicitarFacturaModal.close(); });

  btnExecSfModal?.addEventListener('click', async () => {
    if (!sfTargetFolio?.id) return;
    const tel = syncSfTelMask();
    const nombre = (sfNombre?.value || '').trim();
    if (tel.length !== 10) {
      showToast('Captura un teléfono válido de 10 dígitos numéricos.', 'error');
      sfTelefono?.focus();
      return;
    }
    if (!nombre) {
      showToast('Captura el nombre o razón social para facturación.', 'error');
      sfNombre?.focus();
      return;
    }
    btnExecSfModal.disabled = true;
    try {
      const updated = await solicitarFacturaFolio(sfTargetFolio.id, { nombre, telefono: tel });
      sfTargetFolio.requiereFactura = true;
      sfTargetFolio.facturaNombre = updated?.facturaNombre || nombre;
      sfTargetFolio.facturaTelefono = updated?.facturaTelefono || tel;
      solicitarFacturaModal?.close();
      await refreshFacturasBadge();
      renderRecentTicketsList();
      await refreshFoliosTable();
      if (!panelFacturas?.classList.contains('hidden')) await loadFacturasPendientes();
      showToast(`Folio #${sfTargetFolio.numeroFolioConsecutivo} enviado a Facturación.`, 'success');
    } catch (err) {
      showToast(err?.message || 'No se pudo solicitar la factura.', 'error');
    } finally {
      btnExecSfModal.disabled = false;
    }
  });

  async function refreshFacturasBadge() {
    if (!badgeFacturasEl || !navigator.onLine) return;
    try {
      const list = await fetchFacturasPendientes();
      const count = Array.isArray(list) ? list.length : 0;
      badgeFacturasEl.textContent = String(count);
      badgeFacturasEl.classList.toggle('hidden', count === 0);
    } catch { /* ignore */ }
  }

  async function loadFacturasPendientes() {
    if (!facturasListEl) return;
    facturasListEl.innerHTML = '<p class="card-subtitle">Cargando facturas pendientes...</p>';
    try {
      const list = await fetchFacturasPendientes();
      if (badgeFacturasEl) {
        badgeFacturasEl.textContent = String(list.length);
        badgeFacturasEl.classList.toggle('hidden', list.length === 0);
      }
      facturasListEl.innerHTML = '';
      if (!list.length) {
        facturasListEl.innerHTML = '<p class="card-subtitle">No hay facturas pendientes por emitir.</p>';
        return;
      }

      for (const f of list) {
        const card = document.createElement('div');
        card.className = 'programado-card';

        const head = document.createElement('div');
        head.className = 'programado-head';
        const title = document.createElement('strong');
        title.textContent = `Folio #${f.numeroFolioConsecutivo} · ${f.nombre}`;
        const origBadge = document.createElement('span');
        origBadge.className = 'programado-delivery-badge';
        origBadge.textContent = `${f.origen} · ${new Date(f.fechaSolicitud).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })}`;
        head.append(title, origBadge);

        const telRow = document.createElement('div');
        telRow.className = 'factura-tel-row';
        const telSpan = document.createElement('span');
        telSpan.className = 'pending-balance-meta';
        telSpan.textContent = `Tel: ${f.telefono || 'Sin teléfono'} · Total: ${formatMxn(f.total)}${f.metodoPago ? ` (${f.metodoPago})` : ''}`;
        telRow.appendChild(telSpan);
        if (f.telefono) {
          const copyBtn = document.createElement('button');
          copyBtn.type = 'button';
          copyBtn.className = 'btn btn-secondary btn-xs';
          copyBtn.textContent = 'Copiar tel.';
          copyBtn.addEventListener('click', async () => {
            try {
              await navigator.clipboard.writeText(f.telefono);
              showToast(`Teléfono ${f.telefono} copiado.`, 'info');
            } catch { /* ignore */ }
          });
          telRow.appendChild(copyBtn);
        }

        const actions = document.createElement('div');
        actions.className = 'programado-actions';
        const doneBtn = document.createElement('button');
        doneBtn.type = 'button';
        doneBtn.className = 'btn btn-primary btn-sm btn-auto';
        doneBtn.textContent = '✓ Marcar como Facturada';
        doneBtn.addEventListener('click', async () => {
          doneBtn.disabled = true;
          try {
            await marcarFacturaEmitidaFolio(f.id);
            await loadFacturasPendientes();
            await refreshFacturasBadge();
            showToast(`Folio #${f.numeroFolioConsecutivo} marcado como Facturado.`, 'success');
          } catch (err) {
            doneBtn.disabled = false;
            showToast(err?.message || 'No se pudo marcar como facturada.', 'error');
          }
        });
        actions.appendChild(doneBtn);

        card.append(head, telRow, actions);
        facturasListEl.appendChild(card);
      }
    } catch (err) {
      facturasListEl.innerHTML = `<p class="card-subtitle">Error al cargar facturas: ${err?.message || 'Sin conexión'}</p>`;
    }
  }

  return {
    openSolicitarFacturaModal,
    loadFacturasPendientes,
    refreshFacturasBadge
  };
}