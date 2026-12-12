export function createCheckoutModal({
  session,
  formatMxn,
  showToast,
  openTicketPreviewModal,
  refreshRecentTicketsBadge,
  printFolioByConfig,
  clearPendingPrint,
  markPendingPrint,
  getLastConfirmedFolio
}) {
  const saleCompletedModal = document.getElementById('sale-completed-modal');
  const saleCompletedTitle = document.getElementById('sale-completed-title');
  const saleCompletedSubtitle = document.getElementById('sale-completed-subtitle');
  const saleCompletedBreakdown = document.getElementById('sale-completed-breakdown');
  const saleCompletedChange = document.getElementById('sale-completed-change');
  const saleReprintBtn = document.getElementById('btn-sale-reprint');
  const saleViewReceiptBtn = document.getElementById('btn-sale-view-receipt');
  const saleDoneBtn = document.getElementById('btn-sale-done');
  function openSaleCompletedModal(folio, isOffline) {
    if (!saleCompletedModal || !folio) return;
    const folioLabel = folio.numeroFolioConsecutivo
      ? `#${String(folio.numeroFolioConsecutivo).padStart(4, '0')}`
      : (folio.localId || 'OFFLINE');
    if (saleCompletedTitle) {
      saleCompletedTitle.textContent = `Venta Registrada · Folio ${folioLabel}`;
    }
    if (saleCompletedSubtitle) {
      saleCompletedSubtitle.textContent = isOffline
        ? 'Guardado en cola offline (se sincronizará al recuperar red)'
        : 'Sincronizado correctamente en servidor';
    }
    if (saleCompletedBreakdown) {
      saleCompletedBreakdown.innerHTML = '';
      const lines = [`Total: ${formatMxn(folio.total)}`];
      if (folio.anticipo > 0 && folio.saldoPendiente > 0) {
        lines.push(`Anticipo: ${formatMxn(folio.anticipo)} · Saldo Pendiente: ${formatMxn(folio.saldoPendiente)}`);
      }
      lines.push(`Método: ${folio.metodoPago || 'Efectivo'}`);
      if (folio.efectivoRecibido !== null && folio.efectivoRecibido !== undefined) {
        lines.push(`Efectivo recibido: ${formatMxn(folio.efectivoRecibido)}`);
      }
      for (const text of lines) {
        const row = document.createElement('div');
        row.textContent = text;
        saleCompletedBreakdown.appendChild(row);
      }
    }
    if (saleCompletedChange) {
      if (folio.metodoPago === 'Efectivo' && folio.cambio !== null && folio.cambio !== undefined) {
        saleCompletedChange.textContent = `Cambio a entregar: ${formatMxn(folio.cambio)}`;
        saleCompletedChange.classList.remove('hidden');
      } else {
        saleCompletedChange.classList.add('hidden');
      }
    }
    if (typeof saleCompletedModal.showModal === 'function') {
      if (!saleCompletedModal.open) saleCompletedModal.showModal();
    } else {
      saleCompletedModal.setAttribute('open', '');
    }
  }

  saleDoneBtn?.addEventListener('click', () => saleCompletedModal?.close?.());
  saleViewReceiptBtn?.addEventListener('click', () => {
    if (!getLastConfirmedFolio()) return;
    saleCompletedModal?.close?.();
    openTicketPreviewModal(getLastConfirmedFolio(), {
      onPrinted: () => refreshRecentTicketsBadge()
    });
  });
  saleReprintBtn?.addEventListener('click', async () => {
    if (!getLastConfirmedFolio()) return;
    saleReprintBtn.disabled = true;
    try {
      const printRes = await printFolioByConfig(getLastConfirmedFolio(), getLastConfirmedFolio().cajera || session.nombre, {
        onBrowserOnly: () => openTicketPreviewModal(getLastConfirmedFolio())
      });
      if (printRes?.printed) {
        clearPendingPrint(getLastConfirmedFolio());
        showToast('Ticket reimpreso correctamente.', 'success');
      } else {
        markPendingPrint(getLastConfirmedFolio());
        showToast(printRes?.reason || 'Impresora no disponible.', 'error');
      }
      refreshRecentTicketsBadge();
    } catch {
      markPendingPrint(getLastConfirmedFolio());
      refreshRecentTicketsBadge();
      showToast('PrintAgent no respondió en puerto 5155.', 'error');
    } finally {
      saleReprintBtn.disabled = false;
    }
  });
  return {
    openSaleCompletedModal
  };
}