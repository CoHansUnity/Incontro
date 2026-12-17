import { apiRequest } from '../../api/httpClient.js?v=121';
import { fetchFolioByNumero } from '../../api/folioApi.js?v=121';

export function createLiquidadosCorteXModal({
  formatMxn,
  showToast,
  openEntregarFolioModal,
  openTicketPreviewModal
}) {
  let dialogEl = null;
  let selectedCorteId = 0;
  let currentFilter = 'todos';
  let cachedFolios = [];
  let cachedCortes = [];

  async function ensureModal() {
    const existing = document.getElementById('liquidados-corte-x-modal');
    if (existing) {
      dialogEl = existing;
      return dialogEl;
    }

    const resp = await fetch('/views/partials/liquidados-corte-x-modal.html?v=121');
    if (!resp.ok) throw new Error('No se pudo cargar el modal Liquidados (Corte X).');
    const html = await resp.text();
    const wrap = document.createElement('div');
    wrap.innerHTML = html.trim();
    const dlg = wrap.firstElementChild;
    document.body.appendChild(dlg);
    dialogEl = dlg;

    dlg.querySelector('#btn-close-liquidados-corte-x')?.addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) dlg.close();
    });

    dlg.querySelector('#lcx-corte-select')?.addEventListener('change', async (e) => {
      selectedCorteId = Number(e.target.value || 0);
      await loadData();
    });

    dlg.querySelector('#btn-lcx-refresh')?.addEventListener('click', () => loadData());

    dlg.querySelectorAll('.lcx-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentFilter = btn.dataset.lcxFilter || 'todos';
        dlg.querySelectorAll('.lcx-chip').forEach((b) => b.classList.toggle('active', b === btn));
        renderRows();
      });
    });

    return dlg;
  }

  function formatHora(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false });
  }

  function renderSelect() {
    const sel = dialogEl?.querySelector('#lcx-corte-select');
    if (!sel) return;
    sel.innerHTML = '';
    for (const c of cachedCortes) {
      const opt = document.createElement('option');
      opt.value = String(c.id);
      opt.textContent = c.label;
      if (c.id === selectedCorteId) opt.selected = true;
      sel.appendChild(opt);
    }
  }

  function renderRows() {
    const tbody = dialogEl?.querySelector('#lcx-tbody');
    const summaryEl = dialogEl?.querySelector('#lcx-summary');
    if (!tbody || !summaryEl) return;

    const totalCount = cachedFolios.length;
    const pendCount = cachedFolios.filter((f) => !f.entregado).length;
    const entrCount = cachedFolios.filter((f) => f.entregado).length;
    const totalSum = cachedFolios.reduce((acc, f) => acc + Number(f.subtotal || 0), 0);
    summaryEl.textContent = `Total liquidados: ${totalCount} (${formatMxn(totalSum)}) · Pendientes de entrega: ${pendCount} · Entregados: ${entrCount}`;

    const filtered = cachedFolios.filter((f) => {
      if (currentFilter === 'pendientes') return !f.entregado;
      if (currentFilter === 'entregados') return Boolean(f.entregado);
      return true;
    });

    tbody.innerHTML = '';
    if (!filtered.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 8;
      td.textContent = 'No hay pedidos liquidados en este filtro para el Corte X seleccionado.';
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    for (const f of filtered) {
      const tr = document.createElement('tr');
      const cli = f.clienteNombre || f.nombreClienteOrden || 'Público General';
      const metodo = f.metodoPagoLiquidacion || f.metodoPago || 'Efectivo';

      const cells = [
        `#${f.numeroFolioConsecutivo}`,
        formatHora(f.fechaLiquidacion || f.fechaCreacion),
        f.tipoCanal || 'Mostrador',
        cli,
        metodo,
        formatMxn(f.subtotal)
      ];

      for (const val of cells) {
        const td = document.createElement('td');
        td.textContent = val;
        tr.appendChild(td);
      }

      const tdEntrega = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = `lcx-badge ${f.entregado ? 'lcx-badge-entregado' : 'lcx-badge-pendiente'}`;
      badge.textContent = f.entregado ? 'ENTREGADO' : 'PENDIENTE DE ENTREGA';
      tdEntrega.appendChild(badge);
      tr.appendChild(tdEntrega);

      const tdAcc = document.createElement('td');
      tdAcc.className = 'lcx-actions';

      const btnVer = document.createElement('button');
      btnVer.type = 'button';
      btnVer.className = 'btn btn-secondary btn-sm';
      btnVer.textContent = 'Ver / Reimprimir';
      btnVer.addEventListener('click', async () => {
        try {
          const full = await fetchFolioByNumero(f.numeroFolioConsecutivo);
          openTicketPreviewModal(full);
        } catch (err) {
          showToast(err?.message || 'No se pudo cargar el detalle del folio.', 'error');
        }
      });
      tdAcc.appendChild(btnVer);

      if (!f.entregado) {
        const btnEntregar = document.createElement('button');
        btnEntregar.type = 'button';
        btnEntregar.className = 'btn btn-primary btn-sm btn-auto';
        btnEntregar.textContent = 'Entregar';
        btnEntregar.addEventListener('click', () => {
          openEntregarFolioModal({
            initialNumero: f.numeroFolioConsecutivo,
            onDelivered: () => loadData()
          });
        });
        tdAcc.appendChild(btnEntregar);
      }

      tr.appendChild(tdAcc);
      tbody.appendChild(tr);
    }
  }

  async function loadData() {
    const tbody = dialogEl?.querySelector('#lcx-tbody');
    if (tbody) tbody.innerHTML = '<tr><td colspan="8">Cargando liquidados del Corte X...</td></tr>';
    try {
      const qs = selectedCorteId > 0 ? `?corteId=${selectedCorteId}` : '';
      const data = await apiRequest(`/api/folios/liquidados-corte-x${qs}`, { method: 'GET' });
      cachedCortes = Array.isArray(data?.cortesX) ? data.cortesX : [];
      cachedFolios = Array.isArray(data?.folios) ? data.folios : [];
      selectedCorteId = Number(data?.selectedCorteId ?? 0);
      renderSelect();
      renderRows();
    } catch (err) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="8">${err?.message || 'Error al cargar liquidados.'}</td></tr>`;
    }
  }

  async function open() {
    try {
      const dlg = await ensureModal();
      selectedCorteId = 0;
      if (!dlg.open) dlg.showModal();
      await loadData();
    } catch (err) {
      showToast(err?.message || 'No se pudo abrir Liquidados (Corte X).', 'error');
    }
  }

  return { open, reload: loadData };
}
