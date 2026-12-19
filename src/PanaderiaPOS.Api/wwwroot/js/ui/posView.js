import { loginWithPin, logoutSession } from '../api/authApi.js?v=123';
import { abrirTurnoCaja, fetchTurnoActual, registrarMovimientoCaja } from '../api/cajaApi.js?v=123';
import { createCliente, fetchClientes, updateCliente } from '../api/clientesApi.js?v=123';
import { agregarPartidasMesa, agregarPartidasPedido, cancelarFolio, createFolio, darAnticipoFolio, editarFolio, fetchBancos, fetchFacturasPendientes, fetchFoliosActivos, fetchFoliosRecientes, fetchMesasAbiertas, fetchPendientesCobro, fetchProgramadosPendientes, liquidarFolio, liquidarFoliosLote, marcarFacturaEmitidaFolio, reconcileAuditMirror, solicitarFacturaFolio } from '../api/folioApi.js?v=123';
import { verifyDiscountAuthPin } from '../api/usuariosApi.js?v=123';
import {
  dispatchEscPosBase64,
  getCachedPrinterConfig,
  isAndroidWithPrinter,
  loadPrinterConfig,
  printFolioByConfig,
  triggerAndroidBridgeWakeIntent,
  wakeAndWaitAndroidBridge
} from '../services/printClient.js?v=123';
import { checkServerHealth, syncOrLoadLocalCatalog } from '../api/syncApi.js?v=123';
import { sqliteClient } from '../offline/sqliteClient.js?v=123';
import { syncQueue } from '../offline/syncQueue.js?v=123';
import { CartManager } from './cartManager.js?v=123';
import { mountPosCortesPanel } from './cortesView.js?v=123';
import { createDenominacionesCounter } from './denominacionesCounter.js?v=123';
import { createOpenPriceNumpadController } from './numpadController.js?v=123';
import { mountSoporteView } from './soporteView.js?v=123';
import { openEntregarFolioModal } from './entregarFolioModal.js?v=123';
import { attachTenDigitPhoneMask } from '../utils/phoneMask.js?v=123';
import { showToast } from './toast.js?v=123';
import { uiModal } from './uiModal.js?v=123';
import { requestOperatorPin } from './pinPadModal.js?v=123';
import { createCajaValidacionView } from './cajaValidacionView.js?v=123';
import { createBuscarTicketsModal } from './buscarTicketsModal.js?v=123';
import { createLiquidadosCorteXModal } from './pos/liquidadosCorteXModal.js?v=123';
import { createFoodIconSvg } from '../utils/foodIcons.js?v=123';
import { createCajaTurnoManager } from './pos/cajaTurnoManager.js?v=123';
import { createCheckoutModal } from './pos/checkoutModal.js?v=123';
import { createFoliosBoards } from './pos/foliosBoards.js?v=123';
import { createModifiersModal } from './pos/modifiersModal.js?v=123';
import { createProductoExtrasModal } from './pos/productoExtrasModal.js?v=123';
import { createPastelEventoModal } from './pos/pastelEventoModal.js?v=123';
import {
  clearPendingPrint,
  getFolioPrintKey,
  getPendingPrints,
  getPendingPrintsCount,
  isFolioPendingPrint,
  markPendingPrint,
  normalizeFolioForTicket,
  openRepartoLiquidacionPreviewModal,
  openTicketPreviewModal
} from '../utils/ticketPreview.js?v=123';
import { buildRepartoLiquidacionEscPosBase64 } from '../services/escposFallbackBuilder.js?v=123';
import { bindSuggestionChips, loadTextSuggestions, recordSuggestion } from '../services/textPredictorService.js?v=123';
import { syncOfflineOperators } from '../services/pinAuthService.js?v=123';

function createLocalUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `off-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
}

function formatMxn(amount) {
  return `$${Number(amount || 0).toFixed(2)}`;
}

function createCategorySvg(destinoOrName = '', className = 'cat-card-icon') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('class', className);

  const key = destinoOrName.toLowerCase();
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');

  if (key.includes('barra') || key.includes('bebida') || key.includes('caf')) {
    path.setAttribute('d', 'M5 8h11v6a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5V8zm11 2h2a2 2 0 0 1 0 4h-2');
  } else if (key.includes('pizz')) {
    path.setAttribute('d', 'M12 3L3 20l9-3 9 3L12 3z');
  } else {
    path.setAttribute('d', 'M4 13c0-4 3.5-7 8-7s8 3 8 7v4H4v-4z');
  }

  svg.appendChild(path);
  return svg;
}

let activePosAbortController = null;

export async function renderPosView(container, session, onLogout, onQueueChanged, onNavigate, onSessionChanged) {
  if (activePosAbortController) {
    activePosAbortController.abort();
  }
  activePosAbortController = new AbortController();
  const viewSignal = activePosAbortController.signal;
  const activeIntervals = new Set();
  const registerInterval = (id) => {
    activeIntervals.add(id);
    return id;
  };
  viewSignal.addEventListener('abort', () => {
    for (const id of activeIntervals) clearInterval(id);
    activeIntervals.clear();
  }, { once: true });

  const appShell = container.closest('.app-shell');
  appShell?.classList.add('pos-mode');
  container.classList.add('app-main-pos');

  const response = await fetch('/views/pos.html?v=123');
  container.innerHTML = await response.text();

  const syncResult = await syncOrLoadLocalCatalog();
  const categorias = syncResult.snapshot.categorias || [];
  const productos = syncResult.snapshot.productos || [];
  const clientes = syncResult.snapshot.clientes || [];

  function normalizeSearchText(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  const categoriaNameMap = new Map(
    categorias.map((c) => [c.id, normalizeSearchText(c.nombre)])
  );

  const cart = new CartManager();
  let selectedCanal = 'Mostrador';
  let selectedOrigen = 'Mostrador';
  let selectedCaso = 'Mostrador';
  let selectedCategoriaId = null;
  let searchQuery = '';
  let selectedMetodoPago = 'Efectivo';
  let paymentMode = 'contado';
  let selectedClienteId = null;
  let selectedClienteObj = null;
  let discountPct = 0;
  let authDiscountUser = null;
  let activeMesaFolioId = null;
  let domicilioContraEntrega = true;
  let mesaGuardarSinCobrar = true;
  let isSubmittingSale = false;
  let pendingCancelFolioId = null;
  let lastConfirmedFolio = null;

  const operatorNameEl = document.getElementById('pos-operator-name');
  const netPillEl = document.getElementById('pos-net-pill');
  const netDotEl = document.getElementById('pos-net-dot');
  const enRutaBadgeEl = document.getElementById('badge-en-ruta');
  const lastSaleReceiptBtn = document.getElementById('btn-last-sale-receipt');
  const recentTicketsBtn = document.getElementById('btn-recent-tickets');
  const recentTicketsModal = document.getElementById('recent-tickets-modal');
  const recentTicketsCloseBtn = document.getElementById('btn-close-recent-tickets');
  const recentTicketsSearchInput = document.getElementById('recent-tickets-search');
  const recentTicketsList = document.getElementById('recent-tickets-list');
  const cashBox = document.getElementById('pos-cash-box');
  document.getElementById('btn-entregar-folio')?.addEventListener('click', () => openEntregarFolioModal());
  const liquidadosCorteXModalCtrl = createLiquidadosCorteXModal({
    formatMxn,
    showToast,
    openEntregarFolioModal,
    openTicketPreviewModal
  });
  document.getElementById('btn-liquidados-corte-x')?.addEventListener('click', () => liquidadosCorteXModalCtrl.open());
  const cashReceivedInput = document.getElementById('pos-cash-received');
  const cashChangeBox = document.getElementById('pos-cash-change-box');
  const saleCompletedModal = document.getElementById('sale-completed-modal');
  const saleCompletedTitle = document.getElementById('sale-completed-title');
  const saleCompletedSubtitle = document.getElementById('sale-completed-subtitle');
  const saleCompletedBreakdown = document.getElementById('sale-completed-breakdown');
  const saleCompletedChange = document.getElementById('sale-completed-change');
  const saleViewReceiptBtn = document.getElementById('btn-sale-view-receipt');
  const saleReprintBtn = document.getElementById('btn-sale-reprint');
  const saleDoneBtn = document.getElementById('btn-sale-done');

  const LAST_NODE_KEY = 'incontro_last_active_node';
  let cajaValidacionView = null;
  let editingFolioContext = null;
  const posEditBanner = document.getElementById('pos-edit-banner');
  const posEditBannerText = document.getElementById('pos-edit-banner-text');
  const btnCancelPosEdit = document.getElementById('btn-cancel-pos-edit');

  function clearEditingFolioContext() {
    editingFolioContext = null;
    if (posEditBanner) posEditBanner.classList.add('hidden');
  }

  btnCancelPosEdit?.addEventListener('click', () => {
    clearEditingFolioContext();
    cart.clear();
    renderCart();
    showToast('Edición de ticket cancelada.', 'info');
  }, { signal: viewSignal });
  let activeNodeName = '';
  let reconcileInFlight = false;
  let initialReconcileDone = false;

  async function reconcileAuditMirror24h() {
    if (!navigator.onLine || reconcileInFlight) return;
    reconcileInFlight = true;
    try {
      const entries = await sqliteClient.getAuditMirrorEntries();
      if (!entries.length) return;
      const res = await reconcileAuditMirror(entries);
      if (Number(res?.recuperados || 0) > 0) {
        showToast(
          `Se recuperaron ${res.recuperados} ticket(s) desde el espejo local tras el cambio de servidor`,
          'info'
        );
        await refreshEnRutaBadge();
  void refreshMesasAbiertasBadge();
  await refreshProgramadosBadge();
  await refreshFacturasBadge();
        await refreshPendingBalances();
      }
    } catch {
      // Retry silently on next health/reconnect cycle
    } finally {
      reconcileInFlight = false;
    }
  }

  async function refreshStatusPill() {
    const pending = await syncQueue.getPendingCount();
    const online = navigator.onLine;
    let nodeChanged = false;
    if (online) {
      try {
        const h = await checkServerHealth();
        const nextNode = h.node || '';
        if (nextNode) {
          const prevSaved = localStorage.getItem(LAST_NODE_KEY) || '';
          if (prevSaved && prevSaved !== nextNode) {
            nodeChanged = true;
          }
          localStorage.setItem(LAST_NODE_KEY, nextNode);
          activeNodeName = nextNode;
        }
      } catch {
        // Ignore health check errors in offline transition
      }
    }

    const isBackup = /nodo-b|respaldo/i.test(activeNodeName);
    const nodeLabel = activeNodeName ? ` · ${activeNodeName}` : '';
    if (operatorNameEl) operatorNameEl.textContent = session.nombre;
    if (netPillEl) netPillEl.textContent = `${online ? 'En línea' : 'Offline'}${nodeLabel} · Cola: ${pending}`;
    netDotEl?.classList.toggle('offline', !online || isBackup);

    if (online && (nodeChanged || !initialReconcileDone)) {
      initialReconcileDone = true;
      reconcileAuditMirror24h();
    }
  }

  window.addEventListener('online', () => {
    refreshStatusPill();
    reconcileAuditMirror24h();
  }, { signal: viewSignal });

  async function refreshEnRutaBadge() {
    if (!enRutaBadgeEl) return;
    let count = 0;
    const isPendingDeliveryOrPay = (f) =>
      (Number(f.saldoPendiente || 0) > 0 || (f.estado === 'Pagada' && !f.entregado))
      && f.estado !== 'Cancelada'
      && f.estado !== 'PendienteValidacionCaja'
      && f.estado !== 'Reemplazada';
    try {
      const offline = await sqliteClient.getOfflineFolios();
      count += offline.filter(isPendingDeliveryOrPay).length;
      if (navigator.onLine) {
        const active = await fetchFoliosActivos();
        count += active.filter(isPendingDeliveryOrPay).length;
      }
    } catch {
      // Ignore badge refresh failures
    }
    enRutaBadgeEl.textContent = String(count);
    enRutaBadgeEl.classList.toggle('hidden', count === 0);
  }

  function handleLogout() {
    appShell?.classList.remove('pos-mode');
    container.classList.remove('app-main-pos');
    logoutSession();
    onLogout();
  }

  document.getElementById('btn-logout-pos')?.addEventListener('click', handleLogout);
  document.getElementById('btn-logout-pos-mobile')?.addEventListener('click', handleLogout);

  const btnToAdmin = document.getElementById('btn-pos-to-admin');
  const btnToSuper = document.getElementById('btn-pos-to-superadmin');

  function updateRoleNavButtons() {
    const isAdminOrSuper = session?.rol === 'Administrador' || session?.rol === 'SuperAdmin' || session?.rol === 'Maestro';
    const isSuper = session?.rol === 'SuperAdmin';
    btnToAdmin?.classList.toggle('hidden', !(isAdminOrSuper && typeof onNavigate === 'function'));
    btnToSuper?.classList.toggle('hidden', !(isSuper && typeof onNavigate === 'function'));
  }

  btnToAdmin?.addEventListener('click', () => onNavigate?.('admin'));
  btnToSuper?.addEventListener('click', () => onNavigate?.('superadmin'));
  updateRoleNavButtons();

  // Cambio rápido de cajera por PIN sin perder el carrito actual
  const switchBtn = document.getElementById('btn-switch-cashier');
  const switchModal = document.getElementById('switch-cashier-modal');
  const switchCloseBtn = document.getElementById('btn-close-switch-cashier');
  const switchDisplay = document.getElementById('switch-pin-display');
  const switchError = document.getElementById('switch-pin-error');
  const switchGrid = document.getElementById('switch-pin-grid');
  let switchPin = '';
  let switchBusy = false;

  function renderSwitchPin() {
    if (!switchDisplay) return;
    switchDisplay.textContent = switchPin.length > 0 ? '●'.repeat(switchPin.length) : '······';
  }

  function openSwitchModal() {
    switchPin = '';
    renderSwitchPin();
    switchError?.classList.add('hidden');
    if (switchError) switchError.textContent = '';
    if (typeof switchModal?.showModal === 'function') {
      switchModal.showModal();
    } else {
      switchModal?.setAttribute('open', '');
    }
  }

  function closeSwitchModal() {
    if (typeof switchModal?.close === 'function') {
      switchModal.close();
    } else {
      switchModal?.removeAttribute('open');
    }
  }

  async function submitSwitchPin() {
    if (switchBusy) return;
    if (switchPin.length < 6) {
      if (switchError) {
        switchError.textContent = 'Ingresa un PIN de al menos 6 dígitos.';
        switchError.classList.remove('hidden');
      }
      return;
    }

    switchBusy = true;
    switchError?.classList.add('hidden');
    try {
      const nextSession = await loginWithPin(switchPin);
      session = Object.assign(session || {}, nextSession);
      if (typeof onSessionChanged === 'function') {
        onSessionChanged(session);
      }
      updateRoleNavButtons();
      await refreshStatusPill();
      closeSwitchModal();
      showToast(`Turno activo: ${session.nombre} (${session.rol})`, 'success');
    } catch (err) {
      switchPin = '';
      renderSwitchPin();
      if (switchError) {
        switchError.textContent = err.message || 'PIN incorrecto.';
        switchError.classList.remove('hidden');
      }
    } finally {
      switchBusy = false;
    }
  }

  switchBtn?.addEventListener('click', openSwitchModal);
  switchCloseBtn?.addEventListener('click', closeSwitchModal);
  switchGrid?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-key]');
    if (!btn || switchBusy) return;
    const key = btn.getAttribute('data-key');
    if (key === 'clear') {
      switchPin = '';
      renderSwitchPin();
      switchError?.classList.add('hidden');
    } else if (key === 'enter') {
      submitSwitchPin();
    } else if (switchPin.length < 12) {
      switchPin += key;
      renderSwitchPin();
      switchError?.classList.add('hidden');
    }
  });

  const panelVenta = document.getElementById('pos-panel-venta');
  const panelPendientes = document.getElementById('pos-panel-pendientes');
  const panelProgramados = document.getElementById('pos-panel-programados');
  const panelFacturas = document.getElementById('pos-panel-facturas');
  const panelCortes = document.getElementById('pos-panel-cortes');
  const panelSoporte = document.getElementById('pos-panel-soporte');

  const tabVenta = document.getElementById('tab-pos-venta');
  const tabPendientes = document.getElementById('tab-pos-pendientes');
  const tabProgramados = document.getElementById('tab-pos-programados');
  const tabFacturas = document.getElementById('tab-pos-facturas');
  const tabCortes = document.getElementById('tab-pos-cortes');
  const tabSoporte = document.getElementById('tab-pos-soporte');
  const badgeProgramadosEl = document.getElementById('badge-programados');
  const badgeFacturasEl = document.getElementById('badge-facturas');

  const cartSheet = document.getElementById('pos-cart-sheet');
  const mobileCartBar = document.getElementById('mobile-cart-bar');
  const mobileSummaryEl = document.getElementById('mobile-cart-summary');
  const mobileTotalEl = document.getElementById('mobile-cart-total');

  const btnComandaMostrador = document.getElementById('btn-comanda-mostrador');
  const btnComandaDomicilio = document.getElementById('btn-comanda-domicilio');
  const btnModalTipoMostrador = document.getElementById('btn-modal-tipo-mostrador');
  const btnModalTipoDomicilio = document.getElementById('btn-modal-tipo-domicilio');
  const comandaSpecialsDot = document.getElementById('comanda-specials-dot');
  const casoButtons = Array.from(document.querySelectorAll('#pos-caso-selector .caso-btn'));
  const domicilioBanner = document.getElementById('domicilio-banner');
  const domicilioBox = document.getElementById('domicilio-client-box');
  const domicilioSearch = document.getElementById('domicilio-cliente-search');
  const domicilioSuggestions = document.getElementById('domicilio-suggestions');
  const clienteReglaBadge = document.getElementById('pos-cliente-regla-badge');
  const domReferenciasHint = document.getElementById('domicilio-referencias-hint');
  const domNombre = document.getElementById('domicilio-nombre');
  const clienteOrdenNombreInput = document.getElementById('pos-cliente-orden-nombre');
  const clienteOrdenTelefonoInput = document.getElementById('pos-cliente-orden-telefono');
  const domTel = document.getElementById('domicilio-telefono');
  const domDir = document.getElementById('domicilio-direccion');

  const mesaBox = document.getElementById('pos-mesa-box');
  const numeroMesaInput = document.getElementById('pos-numero-mesa');
  const btnVerMesasAbiertas = document.getElementById('btn-ver-mesas-abiertas');
  const btnMesasAbiertasTop = document.getElementById('btn-mesas-abiertas-top');
  const mesaActivaBadge = document.getElementById('pos-mesa-activa-badge');
  const esProgramadoCheck = document.getElementById('pos-es-programado');
  const requiereFacturaCheck = document.getElementById('pos-requiere-factura');
  const fechaEntregaWrap = document.getElementById('pos-fecha-entrega-wrap');
  const fechaEntregaInput = document.getElementById('pos-fecha-entrega');
  const fechaEntregaDateInput = document.getElementById('pos-fecha-entrega-date');
  const fechaEntregaHoraSelect = document.getElementById('pos-fecha-entrega-hora');
  const fechaEntregaMinSelect = document.getElementById('pos-fecha-entrega-min');

  if (fechaEntregaHoraSelect && !fechaEntregaHoraSelect.options.length) {
    for (let h = 0; h < 24; h++) {
      const opt = document.createElement('option');
      const v = String(h).padStart(2, '0');
      opt.value = v;
      opt.textContent = `${v} h`;
      fechaEntregaHoraSelect.appendChild(opt);
    }
    fechaEntregaHoraSelect.value = '12';
  }
  if (fechaEntregaMinSelect && !fechaEntregaMinSelect.options.length) {
    for (let m = 0; m < 60; m++) {
      const opt = document.createElement('option');
      const v = String(m).padStart(2, '0');
      opt.value = v;
      opt.textContent = v;
      fechaEntregaMinSelect.appendChild(opt);
    }
    fechaEntregaMinSelect.value = '00';
  }

  function syncFechaEntregaHidden() {
    if (!fechaEntregaInput) return;
    const d = (fechaEntregaDateInput?.value || '').trim();
    if (!d) {
      fechaEntregaInput.value = '';
      return;
    }
    const hh = fechaEntregaHoraSelect?.value || '12';
    const mm = fechaEntregaMinSelect?.value || '00';
    fechaEntregaInput.value = `${d}T${hh}:${mm}`;
  }

  function resetFechaEntregaControls() {
    if (fechaEntregaDateInput) fechaEntregaDateInput.value = '';
    if (fechaEntregaHoraSelect) fechaEntregaHoraSelect.value = '12';
    if (fechaEntregaMinSelect) fechaEntregaMinSelect.value = '00';
    if (fechaEntregaInput) fechaEntregaInput.value = '';
  }

  fechaEntregaDateInput?.addEventListener('change', syncFechaEntregaHidden, { signal: viewSignal });
  fechaEntregaHoraSelect?.addEventListener('change', syncFechaEntregaHidden, { signal: viewSignal });
  fechaEntregaMinSelect?.addEventListener('change', syncFechaEntregaHidden, { signal: viewSignal });
  const pastelBox = document.getElementById('pos-pastel-box');
  const pastelTamanoInput = document.getElementById('pos-pastel-tamano');
  const pastelSaborInput = document.getElementById('pos-pastel-sabor');
  const pastelRellenoInput = document.getElementById('pos-pastel-relleno');
  const pastelCoberturaInput = document.getElementById('pos-pastel-cobertura');
  const pastelDedicatoriaInput = document.getElementById('pos-pastel-dedicatoria');
  const pastelTematicaInput = document.getElementById('pos-pastel-tematica');

  const descuentoRow = document.getElementById('pos-descuento-row');
  const descuentoLabelEl = document.getElementById('pos-descuento-label');
  const descuentoValEl = document.getElementById('pos-descuento-val');
  const btnAuthDescuento = document.getElementById('btn-auth-descuento');
  const authDescuentoBadge = document.getElementById('pos-auth-descuento-badge');
  const domicilioVueltoBox = document.getElementById('pos-domicilio-vuelto-box');
  const btnDomContraEntrega = document.getElementById('btn-dom-contra-entrega');
  const btnDomPagadoAnticipado = document.getElementById('btn-dom-pagado-anticipado');
  const domicilioPagaConInput = document.getElementById('pos-domicilio-paga-con');
  const domicilioVueltoValEl = document.getElementById('pos-domicilio-vuelto-val');
  const btnGuardarMesa = document.getElementById('btn-guardar-mesa');
  const btnConfirmFolio = document.getElementById('btn-confirm-folio');

  const confirmarVentaModal = document.getElementById('confirmar-venta-modal');
  const confirmVentaModalTitle = document.getElementById('confirm-venta-modal-title');
  const confirmVentaModalSubtitle = document.getElementById('confirm-venta-modal-subtitle');
  const checkoutStep1 = document.getElementById('checkout-step-1');
  const checkoutStep2 = document.getElementById('checkout-step-2');
  const checkoutStep3 = document.getElementById('checkout-step-3');
  const btnStep1Mostrador = document.getElementById('btn-step1-mostrador');
  const btnStep1Mesa = document.getElementById('btn-step1-mesa');
  const btnStep1Domicilio = document.getElementById('btn-step1-domicilio');
  const btnStep1Condiciones = document.getElementById('btn-step1-condiciones');
  const checkoutStep1CondicionesPill = document.getElementById('checkout-step1-condiciones-pill');
  const checkoutStep1CondicionesText = document.getElementById('checkout-step1-condiciones-text');
  const btnClearStep1Condiciones = document.getElementById('btn-clear-step1-condiciones');

  const mdModal = document.getElementById('mayoristas-descuentos-modal');
  const btnMdTabPersonal = document.getElementById('btn-md-tab-personal');
  const btnMdTabMayoristas = document.getElementById('btn-md-tab-mayoristas');
  const mdPanelPersonal = document.getElementById('md-panel-personal');
  const mdPanelMayoristas = document.getElementById('md-panel-mayoristas');
  const mdPersonalGrid = document.getElementById('md-personal-grid');
  const mdMayoristasSearch = document.getElementById('md-mayoristas-search');
  const mdMayoristasList = document.getElementById('md-mayoristas-list');
  const step2DomTel = document.getElementById('step2-dom-telefono');
  const step2DomTelHint = document.getElementById('step2-dom-telefono-hint');
  const step2ClientLookupBar = document.getElementById('step2-client-lookup-bar');
  const step2ClientFoundText = document.getElementById('step2-client-found-text');
  const btnStep2ClearClient = document.getElementById('btn-step2-clear-client');
  const step2ClientReglaBadge = document.getElementById('step2-client-regla-badge');
  const step2DomNombre = document.getElementById('step2-dom-nombre');
  const step2NameSuggestions = document.getElementById('step2-name-suggestions');
  const step2DomDir = document.getElementById('step2-dom-direccion');
  const step2DomCruces = document.getElementById('step2-dom-cruces');
  const btnStep2Back = document.getElementById('btn-step2-back');
  const btnStep2Next = document.getElementById('btn-step2-next');
  const btnStep3Back = document.getElementById('btn-step3-back');
  const domTelHint = document.getElementById('domicilio-telefono-hint');
  const btnCloseConfirmVentaModal = document.getElementById('btn-close-confirm-venta-modal');
  const btnCancelConfirmVenta = document.getElementById('btn-cancel-confirm-venta');
  const btnExecConfirmVenta = document.getElementById('btn-exec-confirm-venta');
  const confirmVentaMeta = document.getElementById('confirm-venta-meta');
  const confirmVentaItems = document.getElementById('confirm-venta-items');
  const confirmVentaSummaryTotals = document.getElementById('confirm-venta-summary-totals');
  const confirmMesaModeBox = document.getElementById('confirm-mesa-mode-box');
  const btnMesaGuardarSinCobrar = document.getElementById('btn-mesa-guardar-sin-cobrar');
  const btnMesaCobrarAhora = document.getElementById('btn-mesa-cobrar-ahora');
  const domicilioContraEntregaFields = document.getElementById('domicilio-contra-entrega-fields');
  const confirmDomTotalCobrar = document.getElementById('confirm-dom-total-cobrar');
  const confirmPaymentSection = document.getElementById('confirm-payment-section');
  const confirmAnticipoSaldoHint = document.getElementById('confirm-anticipo-saldo-hint');

  const comandaClientePill = document.getElementById('comanda-cliente-pill');
  const btnOpenCondicionesModal = document.getElementById('btn-open-condiciones-modal');
  const btnOpenClienteModal = document.getElementById('btn-open-cliente-modal');
  const btnClearCliente = document.getElementById('btn-clear-cliente');
  const btnMethodNomina = document.getElementById('btn-method-nomina');
  const btnMethodCredito = document.getElementById('btn-method-credito');
  const clientePedidoModal = document.getElementById('cliente-pedido-modal');
  const btnCloseClientePedidoModal = document.getElementById('btn-close-cliente-pedido-modal');
  const btnAplicarClientePedido = document.getElementById('btn-aplicar-cliente-pedido');

  const mesasAbiertasModal = document.getElementById('mesas-abiertas-modal');
  const btnCloseMesasModal = document.getElementById('btn-close-mesas-modal');
  const mesasAbiertasList = document.getElementById('mesas-abiertas-list');
  const authDescuentoModal = document.getElementById('auth-descuento-modal');
  const btnCloseAuthDescModal = document.getElementById('btn-close-auth-desc-modal');
  const authDescuentoForm = document.getElementById('auth-descuento-form');
  const authDescPctGroup = document.getElementById('auth-desc-pct-group');
  const authDescPctInput = document.getElementById('auth-desc-pct');
  const authDescPinInput = document.getElementById('auth-desc-pin');
  const authDescErrorEl = document.getElementById('auth-desc-error');

  const transferBox = document.getElementById('transfer-capture-box');
  const mixtoBox = document.getElementById('mixto-capture-box');
  const mixtoM1 = document.getElementById('mixto-m1');
  const mixtoA1 = document.getElementById('mixto-a1');
  const mixtoM2 = document.getElementById('mixto-m2');
  const mixtoA2 = document.getElementById('mixto-a2');
  const mixtoStatusText = document.getElementById('mixto-status-text');
  const mixtoCashBox = document.getElementById('mixto-cash-box');
  const mixtoCashReceived = document.getElementById('mixto-cash-received');
  const mixtoCashChangeText = document.getElementById('mixto-cash-change-text');
  const transferWhatsappCheck = document.getElementById('transfer-whatsapp-verified');
  const transferAmountInput = document.getElementById('transfer-amount-input');
  const transferTipBox = document.getElementById('transfer-tip-box');

  const BANCOS_CACHE_KEY = 'incontro_bancos_cache';
  const DEFAULT_BANCOS = ['BBVA', 'Banorte', 'Banamex', 'Santander', 'Mercado Pago'];
  const KNOWN_BANK_ACRONYMS = new Set(['HSBC', 'BBVA', 'STP', 'BANCOPPEL']);

  function normalizeBankName(raw) {
    const collapsed = String(raw || '').trim().replace(/\s+/g, ' ');
    if (!collapsed || collapsed.toLowerCase() === 'otro') return '';
    return collapsed
      .split(' ')
      .map((w) => {
        if (KNOWN_BANK_ACRONYMS.has(w.toUpperCase())) return w.toUpperCase();
        if (w.length === 1) return w.toUpperCase();
        return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
      })
      .join(' ')
      .slice(0, 80);
  }

  function readCachedBancos() {
    try {
      const raw = localStorage.getItem(BANCOS_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) {
          const clean = parsed.map((x) => normalizeBankName(typeof x === 'string' ? x : x?.nombre)).filter(Boolean);
          if (clean.length) return clean;
        }
      }
    } catch {
      // Ignore storage errors
    }
    return [...DEFAULT_BANCOS];
  }

  function writeCachedBancos(list) {
    try {
      localStorage.setItem(BANCOS_CACHE_KEY, JSON.stringify(list));
    } catch {
      // Ignore storage errors
    }
  }

  let bancosCatalog = readCachedBancos();
  let transferenciaVerificada = true;

  function renderBankChips(container, currentSelected, otherInput, onSelect) {
    if (!container) return;
    container.innerHTML = '';
    const options = [...bancosCatalog, 'Otro'];
    for (const bankName of options) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `bank-chip-btn ${currentSelected === bankName ? 'active' : ''}`;
      btn.dataset.bank = bankName;
      btn.textContent = bankName;
      btn.addEventListener('click', () => {
        onSelect(bankName);
        for (const x of container.querySelectorAll('.bank-chip-btn')) {
          x.classList.toggle('active', x === btn);
        }
        if (otherInput) {
          const isOther = bankName === 'Otro';
          otherInput.classList.toggle('hidden', !isOther);
          if (isOther) {
            otherInput.focus();
          } else {
            otherInput.value = '';
          }
        }
      });
      container.appendChild(btn);
    }
    if (otherInput) {
      otherInput.classList.toggle('hidden', currentSelected !== 'Otro');
    }
  }

  function renderPosBankChips() {
    // Selector de bancos eliminado del modal de cobro; se mantiene helper para liquidación en Por Cobrar.
  }

  function rememberBankLocally(rawName) {
    const clean = normalizeBankName(rawName);
    if (!clean) return '';
    const exists = bancosCatalog.some((b) => b.toLowerCase() === clean.toLowerCase());
    if (!exists) {
      bancosCatalog = [...bancosCatalog, clean];
      writeCachedBancos(bancosCatalog);
    }
    return clean;
  }

  async function loadBancosCatalog() {
    try {
      if (!navigator.onLine) return;
      const remote = await fetchBancos();
      if (Array.isArray(remote) && remote.length) {
        const names = remote.map((b) => normalizeBankName(typeof b === 'string' ? b : b?.nombre)).filter(Boolean);
        if (names.length) {
          bancosCatalog = names;
          writeCachedBancos(bancosCatalog);
        }
      }
    } catch {
      // Keep cached/default banks offline
    }
  }

  const searchInput = document.getElementById('pos-search-input');
  const pillsContainer = document.getElementById('pos-category-pills');
  const gridContainer = document.getElementById('pos-product-grid');
  const cartContainer = document.getElementById('pos-cart-items');
  const subtotalEl = document.getElementById('pos-subtotal');
  const saldoEl = document.getElementById('pos-saldo');

  const btnModeContado = document.getElementById('btn-mode-contado');
  const btnModeAnticipo = document.getElementById('btn-mode-anticipo');
  const anticipoGroup = document.getElementById('anticipo-input-group');
  const anticipoInput = document.getElementById('pos-anticipo');
  const paymentMethodsGroup = document.getElementById('pos-payment-methods');

  const openPriceModal = document.getElementById('modal-precio-abierto');
  const openPriceNumpad = createOpenPriceNumpadController(openPriceModal, (desc, monto) => {
    cart.addOpenPriceItem(desc, monto);
    renderCart();
  });

  const pizzaModal = document.getElementById('pizza-modifier-modal');
  const pizzaSizeGrid = document.getElementById('pizza-size-grid');
  const pizzaFlavorGrid = document.getElementById('pizza-flavor-grid');
  const pizzaFlavorHint = document.getElementById('pizza-flavor-hint');
  const pizzaExtrasGrid = document.getElementById('pizza-extras-grid');
  const pizzaExtraPriceHint = document.getElementById('pizza-extra-price-hint');
  const pizzaKitchenNote = document.getElementById('pizza-kitchen-note');
  const pizzaNoteLabelRow = document.getElementById('pizza-note-label-row');
  const pizzaNoteError = document.getElementById('pizza-note-error');
  const pizzaSelectionSummary = document.getElementById('pizza-selection-summary');
  const btnPizzaModeSingle = document.getElementById('btn-pizza-mode-single');
  const btnPizzaModeHalf = document.getElementById('btn-pizza-mode-half');
  const btnAddPizzaToCart = document.getElementById('btn-add-pizza-to-cart');

  let pizzaSelectedSizeProd = null;
  let pizzaMode = 'single';
  let pizzaSelectedFlavors = [];
  let pizzaExtraQty = 0;

  function isPizzaModifierProduct(prod) {
    if (!prod || prod.esPrecioAbierto) return false;
    const upper = String(prod.nombre || '').trim().toUpperCase();
    return /^PIZZA\s+(CH|MED|GDE)\b/.test(upper);
  }

  function getPizzaSizeProducts() {
    const order = { CH: 1, MED: 2, GDE: 3 };
    return productos
      .filter((p) => p.activo !== false && isPizzaModifierProduct(p))
      .sort((a, b) => {
        const ka = Object.keys(order).find((k) => a.nombre.toUpperCase().includes(k)) || '';
        const kb = Object.keys(order).find((k) => b.nombre.toUpperCase().includes(k)) || '';
        return (order[ka] || 99) - (order[kb] || 99);
      });
  }

  function formatPizzaSizeLabel(nombre) {
    const up = String(nombre || '').toUpperCase();
    if (up.includes('CH')) return 'Chica';
    if (up.includes('MED')) return 'Mediana';
    if (up.includes('GDE')) return 'Grande';
    return nombre;
  }

  function getPizzaFlavors() {
    const ingCat = categorias.find((c) => String(c.nombre || '').trim().toUpperCase() === 'INGREDIENTES');
    if (!ingCat) return [];
    return productos
      .filter((p) => {
        if (p.activo === false || p.categoriaId !== ingCat.id) return false;
        if (Number(p.precio || 0) !== 0) return false;
        const up = String(p.nombre || '').trim().toUpperCase();
        if (!up || up.startsWith('EXTRA') || up.endsWith(':')) return false;
        return true;
      })
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }

  function getPizzaExtraUnitPrice(sizeProd) {
    const stdExtra = productos.find(
      (p) => p.activo !== false && String(p.nombre || '').trim().toUpperCase() === 'INGREDIENTE EXTRA'
    );
    if (stdExtra && Number(stdExtra.precio) > 0) {
      return Number(stdExtra.precio);
    }
    if (!sizeProd) return 21;
    return 21;
  }

  function syncPizzaNoteRequirementUI() {
    const isReq = pizzaExtraQty >= 1;
    if (pizzaNoteLabelRow) pizzaNoteLabelRow.classList.toggle('hidden', !isReq);
    if (pizzaKitchenNote) {
      pizzaKitchenNote.classList.toggle('pizza-note-required', isReq);
      pizzaKitchenNote.required = isReq;
      pizzaKitchenNote.placeholder = isReq
        ? 'Nota para cocina (OBLIGATORIA: indica qué ingrediente extra es)...'
        : 'Nota breve para cocina (opcional, ej. sin piña, bien dorada)...';
    }
    if (!isReq || (pizzaKitchenNote?.value || '').trim().length >= 3) {
      if (pizzaNoteError) {
        pizzaNoteError.textContent = '';
        pizzaNoteError.classList.add('hidden');
      }
    }
  }

  function updatePizzaSummaryAndBtn() {
    const reqCount = pizzaMode === 'half' ? 2 : 1;
    const ready = Boolean(pizzaSelectedSizeProd) && pizzaSelectedFlavors.length === reqCount;
    if (btnAddPizzaToCart) btnAddPizzaToCart.disabled = !ready;

    if (pizzaFlavorHint) {
      pizzaFlavorHint.textContent = pizzaMode === 'half'
        ? `Selecciona 2 sabores para Mitad y Mitad (${pizzaSelectedFlavors.length}/2):`
        : 'Selecciona 1 sabor de la lista:';
    }

    const extraUnitPrice = getPizzaExtraUnitPrice(pizzaSelectedSizeProd);
    if (pizzaExtraPriceHint) {
      pizzaExtraPriceHint.textContent = pizzaSelectedSizeProd
        ? `+${formatMxn(extraUnitPrice)} c/u`
        : '';
    }

    if (!pizzaSelectionSummary) return;
    if (!pizzaSelectedSizeProd) {
      pizzaSelectionSummary.textContent = 'Selecciona un tamaño de pizza';
      return;
    }
    const basePrice = Number(pizzaSelectedSizeProd.precio || 0);
    const totalPrice = basePrice + (pizzaExtraQty * extraUnitPrice);

    if (!ready) {
      pizzaSelectionSummary.textContent = `${pizzaSelectedSizeProd.nombre} (${formatMxn(totalPrice)}) · Falta elegir sabor`;
      return;
    }
    const flavorText = pizzaMode === 'half'
      ? `1/2 ${pizzaSelectedFlavors[0]} / 1/2 ${pizzaSelectedFlavors[1]}`
      : pizzaSelectedFlavors[0];
    const extrasText = pizzaExtraQty > 0
      ? ` · Extras: ${pizzaExtraQty}x Ingrediente Extra (+${formatMxn(pizzaExtraQty * extraUnitPrice)})`
      : '';
    const note = (pizzaKitchenNote?.value || '').trim();
    pizzaSelectionSummary.textContent = `${pizzaSelectedSizeProd.nombre} (${formatMxn(totalPrice)}) · Sabor: ${flavorText}${extrasText}${note ? ` · Nota: ${note}` : ''}`;
    syncPizzaNoteRequirementUI();
  }

  function renderPizzaSizeButtons() {
    if (!pizzaSizeGrid) return;
    pizzaSizeGrid.innerHTML = '';
    for (const sp of getPizzaSizeProducts()) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pizza-size-btn ${pizzaSelectedSizeProd?.id === sp.id ? 'active' : ''}`;
      btn.innerHTML = `<span>${formatPizzaSizeLabel(sp.nombre)}</span><span class="pizza-size-price">${formatMxn(sp.precio)}</span>`;
      btn.addEventListener('click', () => {
        pizzaSelectedSizeProd = sp;
        renderPizzaSizeButtons();
        renderPizzaExtrasButtons();
        updatePizzaSummaryAndBtn();
      });
      pizzaSizeGrid.appendChild(btn);
    }
  }

  function renderPizzaFlavorButtons() {
    if (!pizzaFlavorGrid) return;
    pizzaFlavorGrid.innerHTML = '';
    const flavors = getPizzaFlavors();
    if (!flavors.length) {
      const p = document.createElement('p');
      p.className = 'card-subtitle';
      p.textContent = 'No hay sabores activos en la categoría INGREDIENTES.';
      pizzaFlavorGrid.appendChild(p);
      return;
    }
    for (const fl of flavors) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pizza-flavor-btn ${pizzaSelectedFlavors.includes(fl.nombre) ? 'active' : ''}`;
      btn.textContent = fl.nombre;
      btn.addEventListener('click', () => {
        if (pizzaMode === 'single') {
          pizzaSelectedFlavors = [fl.nombre];
        } else {
          if (pizzaSelectedFlavors.includes(fl.nombre)) {
            pizzaSelectedFlavors = pizzaSelectedFlavors.filter((x) => x !== fl.nombre);
          } else if (pizzaSelectedFlavors.length < 2) {
            pizzaSelectedFlavors = [...pizzaSelectedFlavors, fl.nombre];
          } else {
            pizzaSelectedFlavors = [pizzaSelectedFlavors[1], fl.nombre];
          }
        }
        renderPizzaFlavorButtons();
        updatePizzaSummaryAndBtn();
      });
      pizzaFlavorGrid.appendChild(btn);
    }
  }

  function renderPizzaExtrasButtons() {
    if (!pizzaExtrasGrid) return;
    pizzaExtrasGrid.innerHTML = '';
    const extraUnitPrice = getPizzaExtraUnitPrice(pizzaSelectedSizeProd);

    const row = document.createElement('div');
    row.className = `pizza-extra-counter ${pizzaExtraQty > 0 ? 'active' : ''}`;

    const info = document.createElement('div');
    info.className = 'pizza-extra-info';
    info.innerHTML = `
      <span class="pizza-extra-label">Ingrediente Extra (+${formatMxn(extraUnitPrice)})</span>
      <span class="pizza-extra-sub">Especifica el ingrediente en la nota de cocina</span>
    `;

    const stepper = document.createElement('div');
    stepper.className = 'pizza-extra-stepper';

    const btnMinus = document.createElement('button');
    btnMinus.type = 'button';
    btnMinus.id = 'btn-pizza-extra-minus';
    btnMinus.className = 'pizza-extra-stepper-btn';
    btnMinus.textContent = '−';
    btnMinus.disabled = pizzaExtraQty <= 0;
    btnMinus.addEventListener('click', () => {
      if (pizzaExtraQty <= 0) return;
      pizzaExtraQty -= 1;
      renderPizzaExtrasButtons();
      updatePizzaSummaryAndBtn();
    });

    const qtyEl = document.createElement('span');
    qtyEl.id = 'pizza-extra-qty';
    qtyEl.className = 'pizza-extra-qty';
    qtyEl.textContent = String(pizzaExtraQty);

    const btnPlus = document.createElement('button');
    btnPlus.type = 'button';
    btnPlus.id = 'btn-pizza-extra-plus';
    btnPlus.className = 'pizza-extra-stepper-btn';
    btnPlus.textContent = '+';
    btnPlus.addEventListener('click', () => {
      const wasZero = pizzaExtraQty === 0;
      pizzaExtraQty += 1;
      renderPizzaExtrasButtons();
      updatePizzaSummaryAndBtn();
      if (wasZero) {
        setTimeout(() => pizzaKitchenNote?.focus(), 30);
      }
    });

    stepper.append(btnMinus, qtyEl, btnPlus);
    row.append(info, stepper);
    pizzaExtrasGrid.appendChild(row);
    syncPizzaNoteRequirementUI();
  }

  function setPizzaMode(mode) {
    pizzaMode = mode;
    if (mode === 'single' && pizzaSelectedFlavors.length > 1) {
      pizzaSelectedFlavors = [pizzaSelectedFlavors[0]];
    }
    btnPizzaModeSingle?.classList.toggle('btn-primary', mode === 'single');
    btnPizzaModeSingle?.classList.toggle('btn-auto', mode === 'single');
    btnPizzaModeSingle?.classList.toggle('btn-secondary', mode !== 'single');
    btnPizzaModeHalf?.classList.toggle('btn-primary', mode === 'half');
    btnPizzaModeHalf?.classList.toggle('btn-auto', mode === 'half');
    btnPizzaModeHalf?.classList.toggle('btn-secondary', mode !== 'half');
    renderPizzaFlavorButtons();
    updatePizzaSummaryAndBtn();
  }

  function openPizzaModifierModal(prod) {
    if (!pizzaModal) return;
    pizzaSelectedSizeProd = prod;
    pizzaSelectedFlavors = [];
    pizzaExtraQty = 0;
    if (pizzaKitchenNote) pizzaKitchenNote.value = '';
    if (pizzaNoteError) {
      pizzaNoteError.textContent = '';
      pizzaNoteError.classList.add('hidden');
    }
    setPizzaMode('single');
    renderPizzaSizeButtons();
    renderPizzaFlavorButtons();
    renderPizzaExtrasButtons();
    updatePizzaSummaryAndBtn();
    if (!pizzaModal.open) pizzaModal.showModal();
  }

  btnPizzaModeSingle?.addEventListener('click', () => setPizzaMode('single'));
  btnPizzaModeHalf?.addEventListener('click', () => setPizzaMode('half'));
  pizzaKitchenNote?.addEventListener('input', updatePizzaSummaryAndBtn);
  document.getElementById('btn-close-pizza-modal')?.addEventListener('click', () => pizzaModal?.close());
  document.getElementById('btn-cancel-pizza-modal')?.addEventListener('click', () => pizzaModal?.close());
  pizzaModal?.addEventListener('click', (e) => {
    if (e.target === pizzaModal) pizzaModal.close();
  });

  btnAddPizzaToCart?.addEventListener('click', () => {
    if (!pizzaSelectedSizeProd) return;
    const reqCount = pizzaMode === 'half' ? 2 : 1;
    if (pizzaSelectedFlavors.length !== reqCount) return;
    const note = (pizzaKitchenNote?.value || '').replace(/\|/g, ' ').trim();
    if (pizzaExtraQty >= 1 && note.length < 3) {
      const msg = 'Indica en la nota qué ingrediente extra pidió el cliente.';
      if (pizzaNoteError) {
        pizzaNoteError.textContent = msg;
        pizzaNoteError.classList.remove('hidden');
      }
      showToast(msg, 'error');
      pizzaKitchenNote?.focus();
      return;
    }
    const flavorText = pizzaMode === 'half'
      ? `1/2 ${pizzaSelectedFlavors[0]} / 1/2 ${pizzaSelectedFlavors[1]}`
      : pizzaSelectedFlavors[0];
    const extraUnitPrice = getPizzaExtraUnitPrice(pizzaSelectedSizeProd);
    const totalUnitPrice = Number(pizzaSelectedSizeProd.precio || 0) + (pizzaExtraQty * extraUnitPrice);
    const parts = [`${pizzaSelectedSizeProd.nombre}`, `Sabor: ${flavorText}`];
    if (pizzaExtraQty > 0) parts.push(`Extras: ${pizzaExtraQty}x Ingrediente Extra (+${formatMxn(pizzaExtraQty * extraUnitPrice)})`);
    if (note) {
      parts.push(`Nota: ${note}`);
      recordSuggestion('notasCocina', note);
    }

    cart.addCatalogProduct(pizzaSelectedSizeProd, {
      descripcionLibre: parts.join(' | '),
      precioUnitario: totalUnitPrice,
      saborLabel: flavorText,
      notaCocina: note || null
    });
    renderCart();
    pizzaModal?.close();
  });

  const {
    isRefrescoModifierProduct, openRefrescoModifierModal,
    isBaguetteModifierProduct, openBaguetteModifierModal,
    isWeightProduct, openPesoGramosModal,
    isFoodOrDrinkCartItem, openItemNoteModal
  } = createModifiersModal({ productos, categorias, categoriaNameMap, cart, renderCart, formatMxn });
  const productoExtrasModal = createProductoExtrasModal({ cart, renderCart, formatMxn, viewSignal });
  const motivoModal = document.getElementById('folio-motivo-modal');
  const foliosBody = document.getElementById('pos-folios-body');

  mobileCartBar?.addEventListener('click', () => cartSheet?.classList.add('sheet-open'));
  document.getElementById('btn-close-cart-sheet')?.addEventListener('click', () => cartSheet?.classList.remove('sheet-open'));

  function renderComandaClientePill() {
    const cliName = selectedClienteObj?.nombre || (domNombre?.value || '').trim();
    if (btnOpenClienteModal) {
      btnOpenClienteModal.textContent = cliName ? `👤 ${cliName}` : '+ Cliente';
      btnOpenClienteModal.title = cliName || 'Seleccionar cliente o dirección';
    }

    const hasSpecials =
      (selectedCaso !== 'Mostrador' && selectedCaso !== 'Domicilio') ||
      Boolean(esProgramadoCheck?.checked) ||
      Boolean(requiereFacturaCheck?.checked) ||
      Number(discountPct || 0) > 0;

    btnOpenCondicionesModal?.classList.toggle('has-specials', hasSpecials);
    comandaSpecialsDot?.classList.toggle('hidden', !hasSpecials);

    const isDom = selectedCaso === 'Domicilio';
    btnComandaMostrador?.classList.toggle('active-mostrador', !isDom);
    btnComandaDomicilio?.classList.toggle('active-domicilio', isDom);
    btnModalTipoMostrador?.classList.toggle('active-mostrador', !isDom);
    btnModalTipoDomicilio?.classList.toggle('active-domicilio', isDom);

    const isDirty =
      selectedCaso !== 'Mostrador' ||
      Boolean(selectedClienteObj) ||
      Boolean((domNombre?.value || '').trim()) ||
      Boolean((domDir?.value || '').trim()) ||
      Boolean(esProgramadoCheck?.checked) ||
      Boolean(requiereFacturaCheck?.checked);
    btnClearCliente?.classList.toggle('hidden', !isDirty);
  }

  function openClientePedidoModal(focusTarget = 'search') {
    if (!clientePedidoModal) return;
    renderClientSuggestions();
    updateDomicilioVueltoDisplay();
    if (!clientePedidoModal.open) {
      clientePedidoModal.showModal();
    }
    requestAnimationFrame(() => {
      if (focusTarget === 'pagaCon' && domicilioPagaConInput) {
        domicilioPagaConInput.focus();
      } else if (focusTarget === 'fecha' && fechaEntregaInput) {
        fechaEntregaInput.focus();
      } else if (focusTarget === 'search' && domicilioSearch) {
        domicilioSearch.focus();
      }
    });
  }

  function clearSelectedCliente() {
    selectedClienteObj = null;
    selectedClienteId = null;
    if (domNombre) domNombre.value = '';
    if (domTel) domTel.value = '';
    if (domDir) domDir.value = '';
    if (clienteOrdenNombreInput) clienteOrdenNombreInput.value = '';
    if (clienteOrdenTelefonoInput) clienteOrdenTelefonoInput.value = '';
    if (clienteOrdenTelefonoInput) clienteOrdenTelefonoInput.value = '';
    step2CrucesValue = '';
    lastAutoLookupDigits = '';
    syncDomTelMask?.();
    syncStep2TelMask?.();
    if (domicilioPagaConInput) domicilioPagaConInput.value = '';
    if (domReferenciasHint) {
      domReferenciasHint.textContent = '';
      domReferenciasHint.classList.add('hidden');
    }
    if (clienteReglaBadge) {
      clienteReglaBadge.textContent = '';
      clienteReglaBadge.classList.add('hidden');
    }
    if (esProgramadoCheck) esProgramadoCheck.checked = false;
    if (requiereFacturaCheck) requiereFacturaCheck.checked = false;
    fechaEntregaWrap?.classList.add('hidden');
    resetFechaEntregaControls();
    discountPct = 0;
    authDiscountUser = null;
    updateAuthDescuentoBadge();
    updateClientDebtAlert(null);
    setOrigen('Mostrador');
    selectMetodoPagoBtn('Efectivo');
    setCaso('Mostrador', { fromReset: true });
    renderComandaClientePill();
    renderCart();
  }

  comandaClientePill?.addEventListener('click', () => openClientePedidoModal('condiciones'));
  btnOpenCondicionesModal?.addEventListener('click', () => openClientePedidoModal('condiciones'));
  btnOpenClienteModal?.addEventListener('click', () => openClientePedidoModal('search'));
  btnClearCliente?.addEventListener('click', clearSelectedCliente);
  btnCloseClientePedidoModal?.addEventListener('click', () => clientePedidoModal?.close());
  document.getElementById('btn-cancel-cliente-pedido')?.addEventListener('click', () => clientePedidoModal?.close());
  clientePedidoModal?.addEventListener('click', (e) => {
    if (e.target === clientePedidoModal) clientePedidoModal.close();
  });
  btnAplicarClientePedido?.addEventListener('click', () => {
    explicitSpecialClientAssigned = Boolean(
      selectedClienteObj ||
      (selectedCaso !== 'Mostrador' && selectedCaso !== 'Domicilio')
    );
    renderComandaClientePill();
    syncConfirmButtonLabel();
    updateTotals();
    syncStep1CondicionesPill();
    clientePedidoModal?.close();
  });

  function selectCliente(cli) {
    selectedClienteObj = cli && cli.id > 0 ? cli : null;
    selectedClienteId = cli.id > 0 ? cli.id : null;
    domNombre.value = cli.nombre || '';
    domTel.value = cli.telefono || '';
    domDir.value = cli.direccion || '';
    if (domReferenciasHint) {
      const refText = cli.referenciasEntrega || cli.notas || '';
      domReferenciasHint.textContent = refText ? `Ref. entrega: ${refText}` : '';
      domReferenciasHint.classList.toggle('hidden', !refText);
    }

    if (clienteReglaBadge) {
      if (selectedClienteObj) {
        const parts = [`Tipo: ${cli.tipoCliente || 'General'}`];
        if (Number(cli.porcentajeDescuento || 0) > 0) parts.push(`Desc: ${Number(cli.porcentajeDescuento)}%`);
        if (cli.usaPrecioEspecial) parts.push('Precio Especial');
        if (cli.condicionPago && cli.condicionPago !== 'Contado') parts.push(`Pago: ${cli.condicionPago}`);
        if (cli.efectoFiscal && cli.efectoFiscal !== 'SinFactura') parts.push(`Fiscal: ${cli.efectoFiscal}`);
        clienteReglaBadge.textContent = parts.join(' · ');
        clienteReglaBadge.classList.remove('hidden');
      } else {
        clienteReglaBadge.textContent = '';
        clienteReglaBadge.classList.add('hidden');
      }
    }

    if (selectedClienteObj) {
      if (cli.tipoCliente === 'Mayorista' && selectedCaso === 'Mostrador') {
        setCaso('Mayorista', { preserveCliente: true });
      } else if (cli.tipoCliente === 'Personal' && selectedCaso === 'Mostrador') {
        setCaso('Consumos', { preserveCliente: true });
      }
      if (Number(cli.porcentajeDescuento || 0) > 0) {
        discountPct = Number(cli.porcentajeDescuento);
      } else if (cli.usaPrecioEspecial) {
        discountPct = 0;
      }
      if (cli.condicionPago === 'Crédito') {
        selectMetodoPagoBtn('Crédito');
      } else if (cli.condicionPago === 'Nómina') {
        selectMetodoPagoBtn('Cargo a Nómina');
      }
      if (requiereFacturaCheck && cli.efectoFiscal === 'Factura') {
        requiereFacturaCheck.checked = true;
      }
    }

    updateClientDebtAlert(cli);
    renderComandaClientePill();
    renderCart();
  }

  function renderClientSuggestions() {
    if (!domicilioSuggestions) return;
    domicilioSuggestions.innerHTML = '';
    const q = (domicilioSearch?.value || '').trim().toLowerCase();
    let matches;
    if (q) {
      matches = clientes.filter((c) =>
        c.nombre.toLowerCase().includes(q) ||
        (c.telefono || '').toLowerCase().includes(q)
      ).slice(0, 6);
    } else {
      const quickKeys = ['PERSONAL INCONTRO', 'DON ARTURO', 'ENZO', 'FUNICULA', 'GIANNI MOSSETTI'];
      const prioritized = [];
      for (const key of quickKeys) {
        const found = clientes.find((c) => (c.nombre || '').toUpperCase().includes(key));
        if (found && !prioritized.includes(found)) prioritized.push(found);
      }
      for (const c of clientes) {
        if (prioritized.length >= 5) break;
        if (!prioritized.includes(c)) prioritized.push(c);
      }
      matches = prioritized.slice(0, 5);
    }

    for (const cli of matches) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'client-chip';
      chip.textContent = cli.telefono ? `${cli.nombre} (${cli.telefono})` : cli.nombre;
      chip.addEventListener('click', () => selectCliente(cli));
      domicilioSuggestions.appendChild(chip);
    }
  }

  domicilioSearch?.addEventListener('input', renderClientSuggestions);

  document.getElementById('btn-pos-new-client')?.addEventListener('click', async () => {
    const values = await uiModal.form({
      title: 'Nuevo Cliente Rápido',
      subtitle: 'Guarda el cliente para entregas a domicilio (funciona también sin internet).',
      submitText: 'Guardar Cliente',
      fields: [
        { name: 'nombre', label: 'Nombre completo', type: 'text', required: true, placeholder: 'Ej. María López' },
        { name: 'telefono', label: 'Teléfono / WhatsApp', type: 'tel', placeholder: '9991234567' },
        { name: 'direccion', label: 'Dirección', type: 'text', required: true, placeholder: 'Calle, número y colonia' },
        { name: 'referenciasEntrega', label: 'Referencias de entrega', type: 'text', placeholder: 'Portón, color de casa, etc.' }
      ]
    });
    if (!values) return;

    const operatorPin = await requestOperatorPin({
      titulo: 'Confirma tu PIN (6 a 8 dígitos)',
      subtitulo: 'Ingresa tu PIN operativo para registrar la venta'
    });
    if (!operatorPin) {
      showToast('Confirmación de PIN cancelada.', 'info');
      return;
    }
    if (operatorPin.offlineEmergencyFallback) {
      showToast('Validación offline de emergencia con sesión activa.', 'info');
    }

    const payload = {
      nombre: values.nombre.trim(),
      telefono: values.telefono?.trim() || null,
      direccion: values.direccion.trim(),
      referenciasEntrega: values.referenciasEntrega?.trim() || null,
      notas: null,
      activo: true
    };

    try {
      if (!navigator.onLine) throw new Error('offline');
      const created = await createCliente(payload);
      clientes.unshift(created);
      await sqliteClient.saveLocalCliente(created);
      selectCliente(created);
      renderClientSuggestions();
      showToast(`Cliente '${created.nombre}' guardado.`, 'success');
    } catch (err) {
      if (err.status === 409 || err.status === 400) {
        showToast(err.message, 'error');
        return;
      }
      const localId = `CLI-${String(Date.now()).slice(-5)}`;
      const localCli = { id: -Date.now(), ...payload };
      clientes.unshift(localCli);
      await sqliteClient.saveLocalCliente(localCli);
      await syncQueue.enqueue('Cliente', localId, 'CREATE', payload);
      if (onQueueChanged) await onQueueChanged();
      selectCliente(localCli);
      renderClientSuggestions();
      showToast(`Cliente guardado offline (${localId}). Se sincronizará al reconectar.`, 'info');
    }
  });

  function getDiscountedTotals() {
    const rawSubtotal = cart.getSubtotal();
    const pct = Math.min(100, Math.max(0, Number(discountPct || 0)));
    const descuentoMonto = Number((rawSubtotal * (pct / 100)).toFixed(2));
    const netTotal = Number(Math.max(0, rawSubtotal - descuentoMonto).toFixed(2));
    return { rawSubtotal, pct, descuentoMonto, netTotal };
  }

  function syncConfirmButtonLabel() {
    if (btnConfirmFolio) {
      btnConfirmFolio.textContent = 'Cobrar →';
    }
    if (btnExecConfirmVenta && !isSubmittingSale) {
      if ((selectedCaso === 'MesaEspecial' || selectedCanal === 'Mesa') && mesaGuardarSinCobrar) {
        btnExecConfirmVenta.textContent = '✓ Enviar Comanda a Mesa';
      } else if (selectedCaso === 'Domicilio' && domicilioContraEntrega) {
        btnExecConfirmVenta.textContent = '✓ Guardar Pedido Por Cobrar';
      } else {
        btnExecConfirmVenta.textContent = '✓ Confirmar e Imprimir';
      }
    }
  }

  function setDomicilioContraEntrega(val) {
    domicilioContraEntrega = Boolean(val);
    btnDomContraEntrega?.classList.toggle('btn-primary', domicilioContraEntrega);
    btnDomContraEntrega?.classList.toggle('btn-auto', domicilioContraEntrega);
    btnDomContraEntrega?.classList.toggle('btn-secondary', !domicilioContraEntrega);
    btnDomPagadoAnticipado?.classList.toggle('btn-primary', !domicilioContraEntrega);
    btnDomPagadoAnticipado?.classList.toggle('btn-auto', !domicilioContraEntrega);
    btnDomPagadoAnticipado?.classList.toggle('btn-secondary', domicilioContraEntrega);
    if (transferWhatsappCheck) transferWhatsappCheck.checked = false;
    if (transferAmountInput) transferAmountInput.value = getAmountToChargeNow().toFixed(2);
    updateTransferTipDisplay();
    syncConfirmButtonLabel();
    syncTransferBoxVisibility();
    updateTotals();
  }

  function setMesaGuardarSinCobrar(val) {
    mesaGuardarSinCobrar = Boolean(val);
    btnMesaGuardarSinCobrar?.classList.toggle('btn-primary', mesaGuardarSinCobrar);
    btnMesaGuardarSinCobrar?.classList.toggle('btn-auto', mesaGuardarSinCobrar);
    btnMesaGuardarSinCobrar?.classList.toggle('btn-secondary', !mesaGuardarSinCobrar);
    btnMesaCobrarAhora?.classList.toggle('btn-primary', !mesaGuardarSinCobrar);
    btnMesaCobrarAhora?.classList.toggle('btn-auto', !mesaGuardarSinCobrar);
    btnMesaCobrarAhora?.classList.toggle('btn-secondary', mesaGuardarSinCobrar);
    if (transferWhatsappCheck) transferWhatsappCheck.checked = false;
    if (transferAmountInput) transferAmountInput.value = getAmountToChargeNow().toFixed(2);
    updateTransferTipDisplay();
    syncConfirmButtonLabel();
    syncTransferBoxVisibility();
    updateTotals();
  }

  btnDomContraEntrega?.addEventListener('click', () => setDomicilioContraEntrega(true));
  btnDomPagadoAnticipado?.addEventListener('click', () => setDomicilioContraEntrega(false));
  btnMesaGuardarSinCobrar?.addEventListener('click', () => setMesaGuardarSinCobrar(true));
  btnMesaCobrarAhora?.addEventListener('click', () => setMesaGuardarSinCobrar(false));

  function getAmountToChargeNow() {
    const { netTotal } = getDiscountedTotals();
    if (paymentMode === 'anticipo') {
      return Math.min(netTotal, Math.max(0, Number(anticipoInput.value) || 0));
    }
    if ((selectedCaso === 'Domicilio' && domicilioContraEntrega) ||
        ((selectedCaso === 'MesaEspecial' || selectedCanal === 'Mesa') && mesaGuardarSinCobrar) ||
        selectedMetodoPago === 'Crédito' ||
        selectedMetodoPago === 'Cargo a Nómina') {
      return 0;
    }
    return netTotal;
  }

  function updateDomicilioVueltoDisplay() {
    const { netTotal } = getDiscountedTotals();
    if (confirmDomTotalCobrar) {
      confirmDomTotalCobrar.textContent = formatMxn(netTotal);
    }
    if (!domicilioVueltoValEl) return;
    const raw = (domicilioPagaConInput?.value || '').trim();
    const pagaCon = raw === '' ? NaN : Number(raw);
    if (pagaCon === 0) {
      domicilioVueltoValEl.textContent = 'Pago al repartidor con Transferencia / Tarjeta (Vuelto: $0.00)';
      domicilioVueltoValEl.classList.remove('is-short');
      domicilioVueltoValEl.classList.add('is-ok');
    } else if (!Number.isFinite(pagaCon) || pagaCon < netTotal) {
      domicilioVueltoValEl.textContent = raw === '' ? 'Captura con cuánto paga (o 0 si transf./tarjeta) *' : `Monto menor al total (${formatMxn(netTotal)})`;
      domicilioVueltoValEl.classList.remove('is-ok');
      domicilioVueltoValEl.classList.add('is-short');
    } else {
      const vuelto = Number((pagaCon - netTotal).toFixed(2));
      domicilioVueltoValEl.textContent = `VUELTO REPARTIDOR: ${formatMxn(vuelto)}`;
      domicilioVueltoValEl.classList.remove('is-short');
      domicilioVueltoValEl.classList.add('is-ok');
    }
  }

  domicilioPagaConInput?.addEventListener('input', updateDomicilioVueltoDisplay);

  function updateCashChangeDisplay() {
    if (!cashChangeBox) return;
    const toCharge = getAmountToChargeNow();
    const raw = (cashReceivedInput?.value || '').trim();
    const received = raw === '' ? NaN : Number(raw);

    if (!Number.isFinite(received) || received < toCharge) {
      const paidSoFar = Number.isFinite(received) ? Math.max(0, received) : 0;
      const missing = Math.max(0, toCharge - paidSoFar);
      cashChangeBox.textContent = `Falta por recibir: ${formatMxn(missing)}`;
      cashChangeBox.classList.remove('is-ok');
      cashChangeBox.classList.add('is-short');
    } else {
      const change = Math.max(0, received - toCharge);
      cashChangeBox.textContent = `CAMBIO A ENTREGAR: ${formatMxn(change)}`;
      cashChangeBox.classList.remove('is-short');
      cashChangeBox.classList.add('is-ok');
    }
  }

  function syncCashBoxVisibility() {
    const isCash = selectedMetodoPago === 'Efectivo';
    const isDom = selectedCaso === 'Domicilio';
    const isMesa = false;

    confirmMesaModeBox?.classList.add('hidden');
    if (domicilioVueltoBox) {
      domicilioVueltoBox.classList.toggle('hidden', !isDom);
    }
    if (domicilioContraEntregaFields) {
      domicilioContraEntregaFields.classList.toggle('hidden', !(isDom && domicilioContraEntrega));
    }
    updateDomicilioVueltoDisplay();

    const hidePaymentSection = (isDom && domicilioContraEntrega) || (isMesa && mesaGuardarSinCobrar);
    confirmPaymentSection?.classList.toggle('hidden', hidePaymentSection);

    if (!cashBox) return;
    const hasPaymentNow = !hidePaymentSection && (
      paymentMode === 'anticipo'
        ? Number(anticipoInput.value || 0) > 0
        : (selectedMetodoPago !== 'Crédito' && selectedMetodoPago !== 'Cargo a Nómina')
    );
    cashBox.classList.toggle('hidden', !(isCash && hasPaymentNow));
    updateCashChangeDisplay();
  }

  cashReceivedInput?.addEventListener('input', updateCashChangeDisplay);

  for (const qBtn of cashBox?.querySelectorAll('.pos-cash-quick-btn') || []) {
    qBtn.addEventListener('click', () => {
      const val = qBtn.dataset.cashQuick;
      if (!cashReceivedInput) return;
      const amount = val === 'exact' ? getAmountToChargeNow() : Number(val || 0);
      cashReceivedInput.value = Number(amount).toFixed(2);
      updateCashChangeDisplay();
    });
  }

  function updateTransferTipDisplay() {
    if (!transferTipBox || !transferAmountInput) return;
    const due = getAmountToChargeNow();
    const raw = (transferAmountInput.value || '').trim();
    if (!raw) {
      transferTipBox.classList.add('hidden');
      transferTipBox.classList.remove('is-ready', 'is-short');
      return;
    }
    const received = Number(raw);
    if (!Number.isFinite(received) || received < due) {
      const missing = Math.max(0, due - (Number.isFinite(received) ? received : 0));
      transferTipBox.classList.remove('hidden', 'is-ready');
      transferTipBox.classList.add('is-short');
      transferTipBox.textContent = `Falta por cubrir: ${formatMxn(missing)}`;
      return;
    }
    const tip = Number((received - due).toFixed(2));
    if (tip > 0) {
      transferTipBox.classList.remove('hidden', 'is-short');
      transferTipBox.classList.add('is-ready');
      transferTipBox.textContent = `Propina repartidor: ${formatMxn(tip)}`;
    } else {
      transferTipBox.classList.add('hidden');
      transferTipBox.classList.remove('is-ready', 'is-short');
    }
  }

  function getMixtoCashAmount() {
    if (!mixtoM1 || !mixtoM2) return 0;
    if (mixtoM1.value === 'Efectivo') return Number(mixtoA1?.value || 0);
    if (mixtoM2.value === 'Efectivo') return Number(mixtoA2?.value || 0);
    return 0;
  }

  function syncMixtoMethod2Options() {
    if (!mixtoM1 || !mixtoM2) return;
    const m1 = mixtoM1.value;
    const prevM2 = mixtoM2.value;
    const allowed = ['Efectivo', 'Tarjeta', 'Transferencia'].filter((m) => m !== m1);
    mixtoM2.innerHTML = '';
    for (const m of allowed) {
      const opt = document.createElement('option');
      opt.value = m;
      opt.textContent = m;
      mixtoM2.appendChild(opt);
    }
    mixtoM2.value = allowed.includes(prevM2) ? prevM2 : allowed[0];
  }

  function updateMixtoCashDisplay() {
    if (!mixtoCashBox || !mixtoCashChangeText) return;
    const hasCash = mixtoM1?.value === 'Efectivo' || mixtoM2?.value === 'Efectivo';
    mixtoCashBox.classList.toggle('hidden', !hasCash);
    if (!hasCash) return;
    const cashDue = getMixtoCashAmount();
    const raw = (mixtoCashReceived?.value || '').trim();
    if (!raw) {
      mixtoCashChangeText.textContent = `Pago exacto en efectivo: ${formatMxn(cashDue)}`;
      return;
    }
    const rec = Number(raw);
    if (!Number.isFinite(rec) || rec < cashDue) {
      mixtoCashChangeText.textContent = `Falta cubrir ${formatMxn(Math.max(0, cashDue - (Number.isFinite(rec) ? rec : 0)))}`;
      return;
    }
    mixtoCashChangeText.textContent = `Cambio a entregar: ${formatMxn(rec - cashDue)}`;
  }

  function updateMixtoStatusDisplay() {
    if (!mixtoStatusText) return false;
    const due = getAmountToChargeNow();
    const a1 = Number(mixtoA1?.value || 0);
    const a2 = Number(mixtoA2?.value || 0);
    const sum = Number((a1 + a2).toFixed(2));
    const diff = Number((due - sum).toFixed(2));
    const valid = a1 > 0 && a2 > 0 && Math.abs(diff) <= 0.01 && mixtoM1?.value !== mixtoM2?.value;
    mixtoStatusText.classList.toggle('is-valid', valid);
    mixtoStatusText.classList.toggle('is-error', !valid);
    if (valid) {
      mixtoStatusText.textContent = `✓ ${mixtoM1.value} ${formatMxn(a1)} + ${mixtoM2.value} ${formatMxn(a2)} = ${formatMxn(due)}`;
    } else if (diff > 0.01) {
      mixtoStatusText.textContent = `Faltan ${formatMxn(diff)} para cubrir ${formatMxn(due)}`;
    } else if (diff < -0.01) {
      mixtoStatusText.textContent = `Excede por ${formatMxn(Math.abs(diff))} (${formatMxn(due)})`;
    } else {
      mixtoStatusText.textContent = 'Captura montos mayores a $0.00 en ambas formas de pago.';
    }
    updateMixtoCashDisplay();
    return valid;
  }

  function initMixtoAmounts() {
    const due = getAmountToChargeNow();
    if (mixtoM1 && !['Efectivo', 'Tarjeta', 'Transferencia'].includes(mixtoM1.value)) {
      mixtoM1.value = 'Efectivo';
    }
    syncMixtoMethod2Options();
    const half = Number((due / 2).toFixed(2));
    if (mixtoA1) mixtoA1.value = half.toFixed(2);
    if (mixtoA2) mixtoA2.value = (due - half).toFixed(2);
    if (mixtoCashReceived) mixtoCashReceived.value = '';
    updateMixtoStatusDisplay();
  }

  mixtoM1?.addEventListener('change', () => {
    syncMixtoMethod2Options();
    updateMixtoStatusDisplay();
  });
  mixtoM2?.addEventListener('change', updateMixtoStatusDisplay);
  mixtoA1?.addEventListener('input', () => {
    const due = getAmountToChargeNow();
    const a1 = Math.max(0, Math.min(due, Number(mixtoA1.value || 0)));
    if (mixtoA2) mixtoA2.value = Math.max(0, due - a1).toFixed(2);
    updateMixtoStatusDisplay();
  });
  mixtoA2?.addEventListener('input', () => {
    const due = getAmountToChargeNow();
    const a2 = Math.max(0, Math.min(due, Number(mixtoA2.value || 0)));
    if (mixtoA1) mixtoA1.value = Math.max(0, due - a2).toFixed(2);
    updateMixtoStatusDisplay();
  });
  mixtoCashReceived?.addEventListener('input', updateMixtoCashDisplay);
  for (const mqBtn of mixtoCashBox?.querySelectorAll('[data-mixto-cash-quick]') || []) {
    mqBtn.addEventListener('click', () => {
      if (!mixtoCashReceived) return;
      const v = mqBtn.dataset.mixtoCashQuick;
      const amt = v === 'exact' ? getMixtoCashAmount() : Number(v || 0);
      mixtoCashReceived.value = Number(amt).toFixed(2);
      updateMixtoCashDisplay();
    });
  }

  function syncTransferBoxVisibility() {
    if (!transferBox) return;
    const isTransfer = selectedMetodoPago === 'Transferencia';
    const isMixto = selectedMetodoPago === 'Mixto';
    const hasPaymentNow = paymentMode === 'anticipo'
      ? Number(anticipoInput.value || 0) > 0
      : !(selectedCaso === 'Domicilio' && domicilioContraEntrega);
    const visible = isTransfer && hasPaymentNow;
    transferBox.classList.toggle('hidden', !visible);
    if (visible && transferAmountInput) {
      const due = getAmountToChargeNow();
      if (!transferAmountInput.value || Number(transferAmountInput.value) < due) {
        transferAmountInput.value = due.toFixed(2);
      }
      updateTransferTipDisplay();
    }
    if (mixtoBox) {
      const showMixto = isMixto && hasPaymentNow;
      mixtoBox.classList.toggle('hidden', !showMixto);
      if (showMixto) {
        initMixtoAmounts();
      }
    }
    syncCashBoxVisibility();
  }

  transferAmountInput?.addEventListener('input', updateTransferTipDisplay);

  function selectMetodoPagoBtn(method) {
    selectedMetodoPago = method;
    for (const b of paymentMethodsGroup.querySelectorAll('.pay-method-btn')) {
      b.classList.toggle('active', b.dataset.method === method);
    }
    syncTransferBoxVisibility();
  }

  function setOrigen(origen) {
    selectedOrigen = origen;
    renderComandaClientePill();
  }

  btnComandaMostrador?.addEventListener('click', () => {
    setCaso('Mostrador', { preserveCliente: true, fromReset: true });
  });

  btnComandaDomicilio?.addEventListener('click', () => {
    const hasClientData = Boolean(
      selectedClienteObj ||
      (domDir?.value || '').trim() ||
      (domNombre?.value || '').trim()
    );
    setCaso('Domicilio', { preserveCliente: true, fromReset: true });
    if (!hasClientData) {
      openClientePedidoModal('search');
    }
  });

  btnModalTipoMostrador?.addEventListener('click', () => {
    setCaso('Mostrador', { preserveCliente: true, fromReset: true });
  });

  btnModalTipoDomicilio?.addEventListener('click', () => {
    setCaso('Domicilio', { preserveCliente: true, fromReset: true });
  });

  esProgramadoCheck?.addEventListener('change', () => {
    fechaEntregaWrap?.classList.toggle('hidden', !esProgramadoCheck.checked);
    renderComandaClientePill();
  });
  requiereFacturaCheck?.addEventListener('change', () => renderComandaClientePill());

  function updateAuthDescuentoBadge() {
    if (!authDescuentoBadge) return;
    if (authDiscountUser) {
      authDescuentoBadge.textContent = `Autorizado: ${authDiscountUser.nombre}`;
      authDescuentoBadge.classList.remove('hidden');
    } else {
      authDescuentoBadge.textContent = '';
      authDescuentoBadge.classList.add('hidden');
    }
  }

  function openAuthDescuentoModal({ requirePct = true } = {}) {
    if (!authDescuentoModal) return;
    authDescPctGroup?.classList.toggle('hidden', !requirePct);
    if (authDescPctInput) authDescPctInput.value = String(discountPct > 0 ? discountPct : (selectedCaso === 'Mayorista' ? 20 : 10));
    if (authDescPinInput) authDescPinInput.value = '';
    if (authDescErrorEl) {
      authDescErrorEl.textContent = '';
      authDescErrorEl.classList.add('hidden');
    }
    authDescuentoModal.showModal();
    authDescPinInput?.focus();
  }

  btnAuthDescuento?.addEventListener('click', () => openAuthDescuentoModal({ requirePct: selectedCaso !== 'Consumos' }));
  btnCloseAuthDescModal?.addEventListener('click', () => authDescuentoModal?.close());

  authDescuentoForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const pin = (authDescPinInput?.value || '').trim();
    if (!pin) return;
    try {
      const res = await verifyDiscountAuthPin(pin);
      authDiscountUser = res.usuario;
      if (!authDescPctGroup?.classList.contains('hidden')) {
        discountPct = Math.min(100, Math.max(0, Number(authDescPctInput?.value || 0)));
      }
      updateAuthDescuentoBadge();
      authDescuentoModal?.close();
      updateTotals();
      showToast(`Autorizado por ${authDiscountUser.nombre}.`, 'success');
    } catch (err) {
      if (authDescErrorEl) {
        authDescErrorEl.textContent = err?.message || 'PIN inválido o usuario no autorizado.';
        authDescErrorEl.classList.remove('hidden');
      }
    }
  });

  function setCaso(caso, { preserveCliente = false, fromReset = false } = {}) {
    if (caso === 'MesaEspecial') caso = 'Mostrador';
    selectedCaso = caso;
    selectedCanal = caso === 'Domicilio' ? 'Domicilio' : (caso === 'MesaEspecial' ? 'MesaEspecial' : 'Mostrador');
    for (const b of casoButtons) {
      b.classList.toggle('active', b.dataset.caso === caso);
    }

    const bannerText = caso === 'Domicilio' ? 'ENVÍO A DOMICILIO (POR COBRAR / VUELTO)' : '';
    domicilioBanner.textContent = bannerText;
    domicilioBanner.classList.toggle('hidden', !bannerText);

    mesaBox?.classList.toggle('hidden', true);
    btnGuardarMesa?.classList.toggle('hidden', true);
    pastelBox?.classList.toggle('hidden', caso !== 'PasteleriaEspecial');

    if (caso === 'PasteleriaEspecial' && esProgramadoCheck && !esProgramadoCheck.checked) {
      esProgramadoCheck.checked = true;
      fechaEntregaWrap?.classList.remove('hidden');
    }

    btnMethodNomina?.classList.toggle('hidden', caso !== 'Consumos');
    btnMethodCredito?.classList.toggle('hidden', caso === 'Consumos');
    if (caso !== 'Consumos' && selectedMetodoPago === 'Cargo a Nómina') {
      selectMetodoPagoBtn('Efectivo');
    }

    if (caso === 'Mayorista' && !selectedClienteObj?.usaPrecioEspecial && discountPct === 0) {
      discountPct = 20;
    } else if (caso === 'Consumos') {
      if (selectedMetodoPago === 'Efectivo' || selectedMetodoPago === 'Crédito') selectMetodoPagoBtn('Cargo a Nómina');
    } else if (caso === 'Mostrador' && !preserveCliente && !selectedClienteObj) {
      discountPct = 0;
      authDiscountUser = null;
      updateAuthDescuentoBadge();
    }

    if (!preserveCliente && caso !== 'MesaEspecial') {
      activeMesaFolioId = null;
      mesaActivaBadge?.classList.add('hidden');
    }

    if (caso === 'Domicilio') {
      setDomicilioContraEntrega(true);
    } else if (caso === 'MesaEspecial') {
      setMesaGuardarSinCobrar(true);
    } else {
      syncConfirmButtonLabel();
    }

    renderClientSuggestions();
    renderComandaClientePill();
    syncTransferBoxVisibility();
    updateTotals();

    if (!preserveCliente && !fromReset) {
      const needsModal =
        (caso === 'Domicilio' && !selectedClienteObj) ||
        (caso === 'Mayorista' && !selectedClienteObj) ||
        (caso === 'Consumos' && !selectedClienteObj) ||
        (caso === 'PasteleriaEspecial' && (!selectedClienteObj || !fechaEntregaInput?.value));
      if (needsModal) {
        const focusTarget = caso === 'PasteleriaEspecial' && selectedClienteObj ? 'fecha' : 'search';
        openClientePedidoModal(focusTarget);
      }
    }
  }

  for (const b of casoButtons) {
    b.addEventListener('click', () => setCaso(b.dataset.caso));
  }

  async function refreshMesasAbiertasBadge() {
    // Mesas abiertas deshabilitado por solicitud operativa
  }

  async function openMesasAbiertasModal() {
    if (!mesasAbiertasModal || !mesasAbiertasList) return;
    mesasAbiertasList.innerHTML = '<p class="card-subtitle">Cargando mesas abiertas...</p>';
    mesasAbiertasModal.showModal();
    try {
      const data = await fetchMesasAbiertas();
      const mesas = data.mesas || [];
      if (btnMesasAbiertasTop) {
        btnMesasAbiertasTop.textContent = mesas.length > 0 ? `🪑 Mesas Abiertas (${mesas.length})` : '🪑 Mesas Abiertas';
      }
      mesasAbiertasList.innerHTML = '';
      if (!mesas.length) {
        mesasAbiertasList.innerHTML = '<p class="card-subtitle">No hay mesas abiertas en este momento.</p>';
        return;
      }
      for (const m of mesas) {
        const card = document.createElement('div');
        card.className = 'mesa-card';
        const header = document.createElement('div');
        header.className = 'mesa-card-header';
        header.innerHTML = `<span>Mesa ${m.numeroMesa || '#' + m.numeroFolioConsecutivo}</span><strong>${formatMxn(m.saldoPendiente)}</strong>`;
        const meta = document.createElement('div');
        meta.className = 'card-subtitle';
        const itemsSummary = (m.detalles || []).slice(0, 4).map((d) => `${Number(d.cantidad)}x ${d.descripcionLibre || d.productoNombre || 'Art.'}`).join(', ');
        meta.textContent = `Folio #${m.numeroFolioConsecutivo} · ${m.detalles?.length || 0} partida(s)${itemsSummary ? ' · ' + itemsSummary : ''}`;
        const actions = document.createElement('div');
        actions.className = 'mesa-card-actions';

        const btnAdd = document.createElement('button');
        btnAdd.type = 'button';
        btnAdd.className = 'btn btn-secondary btn-sm';
        btnAdd.textContent = '+ Agregar Productos';
        btnAdd.addEventListener('click', () => {
          activeMesaFolioId = m.id;
          if (numeroMesaInput) numeroMesaInput.value = m.numeroMesa || '';
          if (clienteOrdenNombreInput) clienteOrdenNombreInput.value = m.numeroMesa || '';
          if (mesaActivaBadge) {
            mesaActivaBadge.textContent = `Agregando a Mesa ${m.numeroMesa || ''} (Folio #${m.numeroFolioConsecutivo} · Saldo ${formatMxn(m.saldoPendiente)})`;
            mesaActivaBadge.classList.remove('hidden');
          }
          setCaso('MesaEspecial', { preserveCliente: true });
          mesasAbiertasModal.close();
          showToast(`Mesa ${m.numeroMesa} activa. Agrega artículos y pulsa "Cobrar →" para enviar la comanda.`, 'info');
        });

        const btnPay = document.createElement('button');
        btnPay.type = 'button';
        btnPay.className = 'btn btn-primary btn-sm';
        btnPay.textContent = 'Cobrar Cuenta';
        btnPay.addEventListener('click', () => {
          mesasAbiertasModal.close();
          openConfirmPayModal(m, 'change');
        });

        actions.append(btnAdd, btnPay);
        card.append(header, meta, actions);
        mesasAbiertasList.appendChild(card);
      }
    } catch (err) {
      mesasAbiertasList.innerHTML = `<p class="card-subtitle">${err?.message || 'Error al consultar mesas.'}</p>`;
    }
  }

  btnVerMesasAbiertas?.addEventListener('click', () => { return; });
  btnMesasAbiertasTop?.addEventListener('click', () => { return; });

  btnCloseMesasModal?.addEventListener('click', () => mesasAbiertasModal?.close());

  function setPaymentMode(mode) {
    paymentMode = mode;
    btnModeContado.className = `btn btn-sm ${mode === 'contado' ? 'btn-primary btn-auto' : 'btn-secondary'}`;
    btnModeAnticipo.className = `btn btn-sm ${mode === 'anticipo' ? 'btn-primary btn-auto' : 'btn-secondary'}`;
    anticipoGroup.classList.toggle('hidden', mode !== 'anticipo');
    if (mode === 'contado') anticipoInput.value = '';
    syncTransferBoxVisibility();
    updateTotals();
  }

  btnModeContado.addEventListener('click', () => setPaymentMode('contado'));
  btnModeAnticipo.addEventListener('click', () => setPaymentMode('anticipo'));

  for (const btn of paymentMethodsGroup.querySelectorAll('.pay-method-btn')) {
    btn.addEventListener('click', () => {
      selectedMetodoPago = btn.dataset.method;
      for (const b of paymentMethodsGroup.querySelectorAll('.pay-method-btn')) {
        b.classList.toggle('active', b === btn);
      }
      syncTransferBoxVisibility();
      updateTotals();
    });
  }

  const catScrollLeftBtn = document.getElementById('cat-scroll-left');
  const catScrollRightBtn = document.getElementById('cat-scroll-right');
  const catGridToggleBtn = document.getElementById('btn-toggle-categorias-grid');
  let isCategoriesExpanded = false;
  let didDragCategories = false;

  const CATEGORY_FALLBACK_ORDER = new Map([
    ['PAN', 1],
    ['BEBIDAS', 2],
    ['PIZZAS', 3],
    ['DESAYUNOS', 4],
    ['COMIDA FACIL', 5],
    ['QUESO/SAND/BAGUETTE/HAMBUR', 6],
    ['PASTELES', 7],
    ['REPOSTERIA Y NEVERIA', 8],
    ['BEBIDAS NATURALES', 9],
    ['CHOCO/SODA', 10],
    ['PAN ESPECIALIDADES', 11],
    ['VACIOS/PAN MINI', 12],
    ['LACTEOS', 13],
    ['KG CAFE', 14],
    ['TISANA KG/BARRA CHOCOLATE', 15],
    ['EXTRAS/MEDIAS', 16],
    ['TAMAÑOS', 17],
    ['INGREDIENTES', 18],
    ['VELAS', 19],
    ['CAJAS/DESECHABLES', 20],
    ['TAZAS/TERMOS/TAZONES', 21]
  ]);

  function getCategorySortWeight(cat) {
    if (Number.isFinite(Number(cat?.orden)) && Number(cat.orden) !== 100) {
      return Number(cat.orden);
    }
    const key = String(cat?.nombre || '').trim().toUpperCase();
    return CATEGORY_FALLBACK_ORDER.get(key) ?? Number(cat?.orden ?? 100);
  }

  function updateCategoryScrollButtons() {
    if (!pillsContainer || !catScrollLeftBtn || !catScrollRightBtn) return;
    if (isCategoriesExpanded) {
      catScrollLeftBtn.classList.add('hidden');
      catScrollRightBtn.classList.add('hidden');
      return;
    }
    const hasOverflow = pillsContainer.scrollWidth > pillsContainer.clientWidth + 4;
    catScrollLeftBtn.classList.toggle('hidden', !hasOverflow || pillsContainer.scrollLeft <= 2);
    catScrollRightBtn.classList.toggle(
      'hidden',
      !hasOverflow || pillsContainer.scrollLeft + pillsContainer.clientWidth >= pillsContainer.scrollWidth - 4
    );
  }

  catScrollLeftBtn?.addEventListener('click', () => {
    pillsContainer?.scrollBy({ left: -260, behavior: 'smooth' });
  });

  catScrollRightBtn?.addEventListener('click', () => {
    pillsContainer?.scrollBy({ left: 260, behavior: 'smooth' });
  });

  pillsContainer?.addEventListener('scroll', updateCategoryScrollButtons, { passive: true });
  window.addEventListener('resize', updateCategoryScrollButtons, { passive: true, signal: viewSignal });

  pillsContainer?.addEventListener('wheel', (e) => {
    if (isCategoriesExpanded) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      e.preventDefault();
      pillsContainer.scrollLeft += e.deltaY;
    }
  }, { passive: false });

  let dragStartX = 0;
  let dragStartScrollLeft = 0;
  let isMouseDownOnCats = false;

  pillsContainer?.addEventListener('mousedown', (e) => {
    if (isCategoriesExpanded || e.button !== 0) return;
    isMouseDownOnCats = true;
    didDragCategories = false;
    dragStartX = e.pageX;
    dragStartScrollLeft = pillsContainer.scrollLeft;
    pillsContainer.classList.add('is-dragging');
  });

  window.addEventListener('mousemove', (e) => {
    if (!isMouseDownOnCats || !pillsContainer) return;
    const dx = e.pageX - dragStartX;
    if (Math.abs(dx) > 6) {
      didDragCategories = true;
    }
    pillsContainer.scrollLeft = dragStartScrollLeft - dx;
  }, { signal: viewSignal });

  window.addEventListener('mouseup', () => {
    if (!isMouseDownOnCats) return;
    isMouseDownOnCats = false;
    pillsContainer?.classList.remove('is-dragging');
    setTimeout(() => { didDragCategories = false; }, 0);
  }, { signal: viewSignal });

  catGridToggleBtn?.addEventListener('click', () => {
    isCategoriesExpanded = !isCategoriesExpanded;
    pillsContainer?.classList.toggle('is-expanded', isCategoriesExpanded);
    catGridToggleBtn.classList.toggle('active', isCategoriesExpanded);
    catGridToggleBtn.textContent = isCategoriesExpanded ? 'Carrusel' : 'Ver todas';
    updateCategoryScrollButtons();
  });

  const HIDDEN_POS_CATEGORIES = new Set(['SABORES REFRESCO']);

  function isHiddenPosCategoryName(name) {
    return HIDDEN_POS_CATEGORIES.has(String(name || '').trim().toUpperCase());
  }

  function renderCategoryPills() {
    pillsContainer.innerHTML = '';

    const visibleCategorias = categorias.filter((c) => !isHiddenPosCategoryName(c.nombre));
    const hiddenCatIds = new Set(categorias.filter((c) => isHiddenPosCategoryName(c.nombre)).map((c) => c.id));
    const visibleProductsCount = productos.filter((p) => !hiddenCatIds.has(p.categoriaId)).length;

    const sortedCategorias = [...visibleCategorias].sort((a, b) => {
      const diff = getCategorySortWeight(a) - getCategorySortWeight(b);
      if (diff !== 0) return diff;
      return String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es');
    });

    const entries = [
      { id: null, nombre: 'Todas', count: visibleProductsCount, iconSource: 'pan' },
      ...sortedCategorias.map((c) => ({
        id: c.id,
        nombre: c.nombre,
        count: productos.filter((p) => p.categoriaId === c.id).length,
        iconSource: { categoriaNombre: c.nombre, destinoImpresion: c.destinoImpresion }
      }))
    ];

    for (const entry of entries) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `cat-square-card ${selectedCategoriaId === entry.id ? 'active' : ''}`;
      card.dataset.catId = entry.id === null ? 'all' : String(entry.id);

      const icon = createFoodIconSvg(entry.iconSource, 'cat-card-icon');
      const nameEl = document.createElement('span');
      nameEl.className = 'cat-card-name';
      nameEl.textContent = entry.nombre;

      const countEl = document.createElement('span');
      countEl.className = 'cat-card-count';
      countEl.textContent = `${entry.count} ítems`;

      card.append(icon, nameEl, countEl);
      card.addEventListener('click', () => {
        if (didDragCategories) return;
        selectedCategoriaId = entry.id;
        const wasExpanded = isCategoriesExpanded;
        if (wasExpanded) {
          isCategoriesExpanded = false;
          pillsContainer?.classList.remove('is-expanded');
          catGridToggleBtn?.classList.remove('active');
          if (catGridToggleBtn) catGridToggleBtn.textContent = 'Ver todas';
        }
        renderCategoryPills();
        renderProductGrid();
        if (wasExpanded) {
          const targetKey = entry.id === null ? 'all' : String(entry.id);
          const activeEl = pillsContainer?.querySelector(`[data-cat-id="${targetKey}"]`);
          activeEl?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
        }
      });
      pillsContainer.appendChild(card);
    }

    requestAnimationFrame(updateCategoryScrollButtons);
  }

  const clearSearchBtn = document.getElementById('btn-clear-pos-search');

  function renderProductGrid() {
    gridContainer.innerHTML = '';
    const hiddenCatIds = new Set(categorias.filter((c) => isHiddenPosCategoryName(c.nombre)).map((c) => c.id));
    const selectedCatObj = selectedCategoriaId !== null ? categorias.find((c) => c.id === selectedCategoriaId) : null;
    const isPastelesCat = normalizeSearchText(selectedCatObj?.nombre || '') === 'pasteles';
    const matchesEventSearch = Boolean(searchQuery) && ('pasteles para eventos'.includes(searchQuery) || 'evento'.includes(searchQuery));

    if (isPastelesCat || matchesEventSearch) {
      const evBanner = document.createElement('button');
      evBanner.type = 'button';
      evBanner.className = 'pe-event-banner';
      evBanner.innerHTML = `
        <span class="pe-event-banner-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 20h16" />
            <rect x="5" y="14" width="14" height="6" rx="1.5" />
            <rect x="7" y="9" width="10" height="5" rx="1.5" />
            <path d="M12 6v3" />
            <path d="M12 4.2c-.8 0-1.3.7-1.3 1.3c0 .7.6 1.2 1.3 1.2s1.3-.5 1.3-1.2c0-.6-.5-1.3-1.3-1.3z" />
          </svg>
        </span>
        <span class="pe-event-banner-body">
          <span class="pe-event-banner-title">Pasteles para Eventos y Pedidos Especiales</span>
          <span class="pe-event-banner-sub">Cotización abierta · Entrega programada · Control de anticipos</span>
        </span>
        <span class="pe-event-banner-cta">+ Nuevo Pedido</span>
      `;
      evBanner.addEventListener('click', () => openPastelEventoModal());
      gridContainer.appendChild(evBanner);
    }

    const list = productos.filter((p) => {
      if (hiddenCatIds.has(p.categoriaId)) return false;
      if (String(p.codigo || '').trim() === '27999' || String(p.nombre || '').trim().toUpperCase() === 'PASTEL PARA EVENTO') return false;
      const matchesCat = selectedCategoriaId === null || p.categoriaId === selectedCategoriaId;
      const catName = categoriaNameMap.get(p.categoriaId) || normalizeSearchText(p.categoriaNombre);
      const matchesQ = !searchQuery ||
        normalizeSearchText(p.nombre).includes(searchQuery) ||
        normalizeSearchText(p.codigo).includes(searchQuery) ||
        catName.includes(searchQuery);
      return matchesCat && matchesQ;
    });

    for (const prod of list) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'pos-product-card';

      const visual = document.createElement('div');
      visual.className = 'product-card-visual';

      const icon = createFoodIconSvg(prod, 'product-visual-icon');
      const destEl = document.createElement('span');
      destEl.className = 'pos-dest-badge';
      destEl.textContent = prod.destinoImpresion;
      visual.append(icon, destEl);

      const nameEl = document.createElement('span');
      nameEl.className = 'pos-product-name';
      nameEl.textContent = prod.nombre;

      const priceEl = document.createElement('span');
      priceEl.className = 'pos-product-price';
      priceEl.textContent = prod.esPrecioAbierto ? 'Precio abierto' : formatMxn(prod.precio);

      card.append(visual, nameEl, priceEl);

      card.addEventListener('click', () => {
        if (prod.esPrecioAbierto) {
          openPriceNumpad.open(prod.nombre);
          return;
        }
        if (isPizzaModifierProduct(prod)) {
          openPizzaModifierModal(prod);
          return;
        }
        if (isRefrescoModifierProduct(prod)) {
          openRefrescoModifierModal(prod);
          return;
        }
        if (isBaguetteModifierProduct(prod)) {
          openBaguetteModifierModal(prod);
          return;
        }
        if (isWeightProduct(prod)) {
          openPesoGramosModal(prod);
          return;
        }
        if (prod.tieneExtras && Array.isArray(prod.extras) && prod.extras.some((e) => e.activo !== false)) {
          productoExtrasModal.open(prod, () => {
            cart.addCatalogProduct(prod);
            card.classList.add('just-added');
            setTimeout(() => card.classList.remove('just-added'), 160);
            renderCart();
          });
          return;
        }
        cart.addCatalogProduct(prod);
        card.classList.add('just-added');
        setTimeout(() => card.classList.remove('just-added'), 160);
        renderCart();
      });

      gridContainer.appendChild(card);
    }
  }

  function applySearchFilter() {
    searchQuery = normalizeSearchText(searchInput?.value || '');
    clearSearchBtn?.classList.toggle('hidden', !searchQuery);
    if (searchQuery && selectedCategoriaId !== null) {
      selectedCategoriaId = null;
      renderCategoryPills();
    }
    renderProductGrid();
  }

  searchInput?.addEventListener('input', applySearchFilter);
  clearSearchBtn?.addEventListener('click', () => {
    if (searchInput) {
      searchInput.value = '';
      searchInput.focus();
    }
    applySearchFilter();
  });

  function updateTotals() {
    const { rawSubtotal, pct, descuentoMonto, netTotal } = getDiscountedTotals();
    subtotalEl.textContent = formatMxn(rawSubtotal);

    if (descuentoRow && descuentoLabelEl && descuentoValEl) {
      const hasDiscount = pct > 0 && descuentoMonto > 0;
      descuentoRow.classList.toggle('hidden', !hasDiscount);
      descuentoLabelEl.textContent = `Descuento (${pct}%)`;
      descuentoValEl.textContent = `-${formatMxn(descuentoMonto)}`;
    }

    let anticipo = 0;
    if (paymentMode === 'anticipo') {
      anticipo = Math.min(netTotal, Math.max(0, Number(anticipoInput.value) || 0));
    } else if ((selectedCaso === 'Domicilio' && domicilioContraEntrega) || selectedMetodoPago === 'Crédito' || selectedMetodoPago === 'Cargo a Nómina') {
      anticipo = 0;
    } else {
      anticipo = netTotal;
    }

    const saldo = Math.max(0, netTotal - anticipo);
    saldoEl.textContent = formatMxn(netTotal);
    if (confirmAnticipoSaldoHint) {
      confirmAnticipoSaldoHint.textContent = `Saldo pendiente: ${formatMxn(saldo)}`;
    }

    const totalItems = cart.items.reduce((sum, i) => sum + i.cantidad, 0);
    if (mobileSummaryEl) mobileSummaryEl.textContent = `Ver Orden · ${totalItems} ítems`;
    if (mobileTotalEl) mobileTotalEl.textContent = formatMxn(netTotal);
    syncCashBoxVisibility();
  }

  function renderCart() {
    cartContainer.innerHTML = '';
    if (!cart.items.length) {
      const empty = document.createElement('p');
      empty.className = 'card-subtitle';
      empty.textContent = 'Toca productos del catálogo o usa + Precio Abierto.';
      cartContainer.appendChild(empty);
      updateTotals();
      return;
    }

    const allowPriceEdit = Boolean(selectedClienteObj?.usaPrecioEspecial);

    cart.items.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = 'pos-cart-row';

      const thumb = createFoodIconSvg(
        {
          nombre: item.descripcionLibre || item.productoNombre,
          destinoImpresion: item.destinoImpresion || 'Cocina',
          icono: item.icono
        },
        'cart-item-thumb'
      );

      const info = document.createElement('div');
      info.className = 'pos-cart-row-info';

      const title = document.createElement('div');
      title.className = 'pos-cart-row-title';
      const rawDesc = item.descripcionLibre || item.productoNombre || '';
      const descParts = rawDesc.split(' | ');
      title.textContent = descParts[0];

      const flavorSub = descParts.length > 1 ? document.createElement('div') : null;
      if (flavorSub) {
        flavorSub.className = 'stack-xs';
        for (const seg of descParts.slice(1)) {
          const lineEl = document.createElement('div');
          const isSabor = /^(Sabor|Tamaño|Presentación)\s*:/i.test(seg.trim());
          lineEl.className = isSabor ? 'item-variant-sabor' : 'item-extras-line';
          lineEl.textContent = seg.trim();
          flavorSub.appendChild(lineEl);
        }
      }

      const amountEl = document.createElement('span');
      amountEl.className = 'cart-row-amount';
      amountEl.textContent = formatMxn(item.importe);

      if (allowPriceEdit) {
        const priceInput = document.createElement('input');
        priceInput.type = 'number';
        priceInput.step = '0.01';
        priceInput.min = '0';
        priceInput.className = 'cart-price-edit-input';
        priceInput.value = Number(item.precioUnitario).toFixed(2);
        priceInput.title = 'Precio especial editable';
        priceInput.addEventListener('input', () => {
          const val = Number(priceInput.value);
          if (Number.isFinite(val) && val >= 0) {
            cart.updateUnitPrice(idx, val);
            amountEl.textContent = formatMxn(cart.items[idx].importe);
            updateTotals();
          }
        });
        if (flavorSub) info.append(title, flavorSub, priceInput);
        else info.append(title, priceInput);
      } else {
        const sub = document.createElement('div');
        sub.className = 'pos-cart-row-sub';
        sub.textContent = item.isWeightItem
          ? (item.modoImporte && Number(item.importeExacto || 0) > 0
              ? `${formatMxn(item.precioUnitario)} / kg · ${item.cantidad.toFixed(3)} kg (${item.gramos || Math.round(item.cantidad * 1000)} g) — ${formatMxn(item.importeExacto)}`
              : `${formatMxn(item.precioUnitario)} / kg · ${item.cantidad.toFixed(3)} kg`)
          : `${formatMxn(item.precioUnitario)} c/u`;
        if (flavorSub) info.append(title, flavorSub, sub);
        else info.append(title, sub);
      }

      if (isFoodOrDrinkCartItem(item)) {
        const metaActions = document.createElement('div');
        metaActions.className = 'pos-cart-meta-actions';
        const noteBtn = document.createElement('button');
        noteBtn.type = 'button';
        noteBtn.className = `btn-cart-note ${item.notaCocina ? 'has-note' : ''}`;
        noteBtn.textContent = item.notaCocina ? '📝 Editar nota' : '📝 Nota';
        noteBtn.addEventListener('click', () => openItemNoteModal(idx));
        metaActions.appendChild(noteBtn);
        info.appendChild(metaActions);
      }

      const controls = document.createElement('div');
      controls.className = 'qty-controls';

      if (item.isWeightItem) {
        const editWeightBtn = document.createElement('button');
        editWeightBtn.type = 'button';
        editWeightBtn.className = 'btn-edit-weight';
        editWeightBtn.title = 'Editar gramos exactos';
        editWeightBtn.textContent = `${item.gramos || Math.round(item.cantidad * 1000)} g ✎`;
        editWeightBtn.addEventListener('click', () => {
          const prodObj = productos.find((p) => p.id === item.productoId) || null;
          openPesoGramosModal(prodObj, idx);
        });

        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'btn-qty';
        removeBtn.title = 'Quitar partida';
        removeBtn.textContent = '✕';
        removeBtn.addEventListener('click', () => {
          cart.updateQuantity(idx, -item.cantidad);
          renderCart();
        });

        controls.append(editWeightBtn, removeBtn);
      } else {
        const minusBtn = document.createElement('button');
        minusBtn.type = 'button';
        minusBtn.className = 'btn-qty';
        minusBtn.textContent = '-';
        minusBtn.addEventListener('click', () => {
          cart.updateQuantity(idx, -1);
          renderCart();
        });

        const qtyVal = document.createElement('span');
        qtyVal.className = 'qty-value';
        qtyVal.textContent = String(item.cantidad);

        const plusBtn = document.createElement('button');
        plusBtn.type = 'button';
        plusBtn.className = 'btn-qty';
        plusBtn.textContent = '+';
        plusBtn.addEventListener('click', () => {
          cart.updateQuantity(idx, 1);
          renderCart();
        });

        controls.append(minusBtn, qtyVal, plusBtn);
      }

      row.append(thumb, info, controls, amountEl);
      cartContainer.appendChild(row);
    });

    updateTotals();
  }

  anticipoInput.addEventListener('input', () => {
    syncTransferBoxVisibility();
    updateTotals();
  });

  document.getElementById('btn-open-price')?.addEventListener('click', () => {
    openPriceNumpad.open('');
  });

  function buildPastelDetailsJson() {
    if (selectedCaso !== 'PasteleriaEspecial') return null;
    const obj = {
      tamano: (pastelTamanoInput?.value || '').trim() || null,
      sabor: (pastelSaborInput?.value || '').trim() || null,
      relleno: (pastelRellenoInput?.value || '').trim() || null,
      cobertura: (pastelCoberturaInput?.value || '').trim() || null,
      dedicatoria: (pastelDedicatoriaInput?.value || '').trim() || null,
      tematica: (pastelTematicaInput?.value || '').trim() || null
    };
    return Object.values(obj).some(Boolean) ? JSON.stringify(obj) : null;
  }

  function resetOperationalCartState() {
    cart.clear();
    selectedClienteId = null;
    selectedClienteObj = null;
    discountPct = 0;
    authDiscountUser = null;
    activeMesaFolioId = null;
    updateAuthDescuentoBadge();
    if (clienteReglaBadge) {
      clienteReglaBadge.textContent = '';
      clienteReglaBadge.classList.add('hidden');
    }
    if (mesaActivaBadge) {
      mesaActivaBadge.textContent = '';
      mesaActivaBadge.classList.add('hidden');
    }
    if (numeroMesaInput) numeroMesaInput.value = '';
    if (domNombre) domNombre.value = '';
    if (domTel) domTel.value = '';
    if (domDir) domDir.value = '';
    if (clienteOrdenNombreInput) clienteOrdenNombreInput.value = '';
    if (clienteOrdenTelefonoInput) clienteOrdenTelefonoInput.value = '';
    step2DirOnlyValue = '';
    step2CrucesValue = '';
    lastAutoLookupDigits = '';
    explicitSpecialClientAssigned = false;
    syncDomTelMask?.();
    syncStep2TelMask?.();
    if (step2DomTel) step2DomTel.value = '';
    if (step2DomNombre) step2DomNombre.value = '';
    hideStep2NameSuggestions();
    if (step2DomDir) step2DomDir.value = '';
    if (step2DomCruces) step2DomCruces.value = '';
    step2ClientLookupBar?.classList.add('hidden');
    if (step2ClientReglaBadge) {
      step2ClientReglaBadge.textContent = '';
      step2ClientReglaBadge.classList.add('hidden');
    }
    if (domicilioPagaConInput) domicilioPagaConInput.value = '';
    if (esProgramadoCheck) esProgramadoCheck.checked = false;
    if (requiereFacturaCheck) requiereFacturaCheck.checked = false;
    fechaEntregaWrap?.classList.add('hidden');
    resetFechaEntregaControls();
    if (pastelTamanoInput) pastelTamanoInput.value = '';
    if (pastelSaborInput) pastelSaborInput.value = '';
    if (pastelRellenoInput) pastelRellenoInput.value = '';
    if (pastelCoberturaInput) pastelCoberturaInput.value = '';
    if (pastelDedicatoriaInput) pastelDedicatoriaInput.value = '';
    if (pastelTematicaInput) pastelTematicaInput.value = '';
    updateClientDebtAlert(null);
    if (cashReceivedInput) cashReceivedInput.value = '';
    if (transferWhatsappCheck) transferWhatsappCheck.checked = false;
    if (transferAmountInput) transferAmountInput.value = '';
    updateTransferTipDisplay();
    transferenciaVerificada = true;
    selectMetodoPagoBtn('Efectivo');
    setPaymentMode('contado');
    setCaso('Mostrador', { fromReset: true });
    renderComandaClientePill();
    cartSheet?.classList.remove('sheet-open');
    renderCart();
  }

  async function saveMesaSinCobrar() {
    const mesaNum = (numeroMesaInput?.value || '').trim()
      || (clienteOrdenNombreInput?.value || '').trim()
      || 'Mesa';
    const detalles = cart.items.map((i) => ({
      productoId: i.productoId,
      descripcionLibre: i.descripcionLibre,
      cantidad: i.cantidad,
      precioUnitario: i.precioUnitario
    }));
    try {
      let res;
      if (activeMesaFolioId) {
        res = await agregarPartidasMesa(activeMesaFolioId, detalles);
        showToast(`Productos agregados a Mesa ${mesaNum}. Comanda parcial enviada.`, 'success');
      } else {
        const clienteUuid = createLocalUuid();
        res = await createFolio({
          clienteUuid,
          clientRequestId: clienteUuid,
          tipoCanal: 'Mesa',
          casoOperativo: 'MesaEspecial',
          origenPedido: selectedOrigen,
          numeroMesa: mesaNum,
          guardarEnMesa: true,
          anticipo: 0,
          metodoPago: 'Efectivo',
          clienteId: selectedClienteId,
          clienteNombre: domNombre.value.trim() || null,
          nombreClienteOrden: clienteOrdenNombreInput?.value?.trim() || mesaNum,
          requiereFactura: Boolean(requiereFacturaCheck?.checked),
          detalles
        });
        showToast(`Mesa ${mesaNum} abierta (Folio #${res.folio?.numeroFolioConsecutivo || ''}). Comanda enviada.`, 'success');
      }
      if (res?.folio) {
        await printFolioByConfig(res.folio, session.nombre, {
          onlyComanda: true,
          detallesOverride: detalles
        }).catch(() => {});
      }
      confirmarVentaModal?.close();
      resetOperationalCartState();
      refreshRecentTicketsBadge();
      await refreshPendingBalances();
      void refreshMesasAbiertasBadge();
      return true;
    } catch (err) {
      showToast(err?.message || 'Error al guardar en mesa.', 'error');
      return false;
    }
  }

  let step2DirOnlyValue = '';
  let step2CrucesValue = '';
  let lastAutoLookupDigits = '';
  let explicitSpecialClientAssigned = false;
  const syncDomTelMask = attachTenDigitPhoneMask(domTel, domTelHint);
  const syncStep2TelMask = attachTenDigitPhoneMask(step2DomTel, step2DomTelHint, (digits) => {
    if (digits.length === 10 && digits !== lastAutoLookupDigits) {
      lastAutoLookupDigits = digits;
      void lookupClientByTenDigits(digits);
    } else if (digits.length < 10) {
      lastAutoLookupDigits = '';
      step2ClientLookupBar?.classList.add('hidden');
    }
  });

  function splitAddressAndCruces(rawAddr, rawRefs) {
    const addr = String(rawAddr || '').trim();
    const refs = String(rawRefs || '').trim();
    const match = addr.match(/^(.*?)\s*\(Cruces:\s*(.+?)\)\s*$/i);
    if (match) {
      return {
        dir: match[1].trim(),
        cruces: refs || match[2].trim()
      };
    }
    return { dir: addr, cruces: refs };
  }

  function clearDeliveryClientState({ keepPhoneInput = false } = {}) {
    selectedClienteObj = null;
    selectedClienteId = null;
    explicitSpecialClientAssigned = false;
    if (domNombre) domNombre.value = '';
    if (domTel) domTel.value = keepPhoneInput ? (step2DomTel?.value || '') : '';
    if (domDir) domDir.value = '';
    step2DirOnlyValue = '';
    step2CrucesValue = '';
    if (!keepPhoneInput) {
      lastAutoLookupDigits = '';
      if (step2DomTel) step2DomTel.value = '';
      if (clienteOrdenNombreInput) clienteOrdenNombreInput.value = '';
      if (clienteOrdenTelefonoInput) clienteOrdenTelefonoInput.value = '';
      syncStep2TelMask();
    }
    if (step2DomNombre) step2DomNombre.value = '';
    hideStep2NameSuggestions();
    if (step2DomDir) step2DomDir.value = '';
    if (step2DomCruces) step2DomCruces.value = '';
    step2ClientLookupBar?.classList.add('hidden');
    if (step2ClientFoundText) step2ClientFoundText.textContent = '';
    if (step2ClientReglaBadge) {
      step2ClientReglaBadge.textContent = '';
      step2ClientReglaBadge.classList.add('hidden');
    }
    if (domReferenciasHint) {
      domReferenciasHint.textContent = '';
      domReferenciasHint.classList.add('hidden');
    }
    if (clienteReglaBadge) {
      clienteReglaBadge.textContent = '';
      clienteReglaBadge.classList.add('hidden');
    }
    if (!authDiscountUser) {
      discountPct = 0;
    }
    updateClientDebtAlert(null);
    syncDomTelMask();
    renderCart();
  }

  let step2NameSearchTimer = null;
  let step2NameSearchSeq = 0;

  function hideStep2NameSuggestions() {
    if (!step2NameSuggestions) return;
    step2NameSuggestions.innerHTML = '';
    step2NameSuggestions.classList.add('hidden');
  }

  function applyClientToStep2(cli, { fromNamePicker = false } = {}) {
    if (!cli) return;
    selectCliente(cli);
    setCaso('Domicilio', { preserveCliente: true, fromReset: true });
    const cleanTel = String(cli.telefono || '').replace(/\D/g, '').slice(-10);
    if (cleanTel && step2DomTel) {
      step2DomTel.value = cleanTel;
      lastAutoLookupDigits = cleanTel;
    }
    syncStep2TelMask();
    const parsed = splitAddressAndCruces(cli.direccion, cli.referenciasEntrega || cli.notas);
    step2DirOnlyValue = parsed.dir;
    step2CrucesValue = parsed.cruces;
    if (step2DomNombre) step2DomNombre.value = cli.nombre || '';
    if (step2DomDir) step2DomDir.value = parsed.dir;
    if (step2DomCruces) step2DomCruces.value = parsed.cruces;
    if (step2ClientFoundText) {
      step2ClientFoundText.textContent = fromNamePicker
        ? `✓ Cliente seleccionado: ${cli.nombre}`
        : `✓ Cliente registrado encontrado: ${cli.nombre}`;
    }
    step2ClientLookupBar?.classList.remove('hidden');
    if (step2ClientReglaBadge) {
      const parts = [`Tipo: ${cli.tipoCliente || 'General'}`];
      if (Number(cli.porcentajeDescuento || 0) > 0) parts.push(`Desc: ${Number(cli.porcentajeDescuento)}%`);
      if (cli.usaPrecioEspecial) parts.push('Precio Especial');
      if (parts.length > 1) {
        step2ClientReglaBadge.textContent = parts.join(' · ');
        step2ClientReglaBadge.classList.remove('hidden');
      } else {
        step2ClientReglaBadge.classList.add('hidden');
      }
    }
    hideStep2NameSuggestions();
  }

  function renderStep2NameSuggestions(matches) {
    if (!step2NameSuggestions) return;
    step2NameSuggestions.innerHTML = '';
    if (!matches.length) {
      step2NameSuggestions.classList.add('hidden');
      return;
    }
    for (const cli of matches.slice(0, 8)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'step2-name-option';
      btn.setAttribute('role', 'option');

      const top = document.createElement('div');
      top.className = 'step2-name-option-top';
      const nameSpan = document.createElement('span');
      nameSpan.className = 'step2-name-option-name';
      nameSpan.textContent = cli.nombre || '';
      const telSpan = document.createElement('span');
      telSpan.className = 'step2-name-option-tel';
      telSpan.textContent = cli.telefono || 'Sin teléfono';
      top.append(nameSpan, telSpan);

      const parsed = splitAddressAndCruces(cli.direccion, cli.referenciasEntrega || cli.notas);
      const addrParts = [parsed.dir, parsed.cruces ? `Cruces: ${parsed.cruces}` : ''].filter(Boolean);
      const addrSpan = document.createElement('span');
      addrSpan.className = 'step2-name-option-addr';
      addrSpan.textContent = addrParts.length ? addrParts.join(' · ') : 'Sin dirección registrada';

      btn.append(top, addrSpan);
      btn.addEventListener('click', () => {
        applyClientToStep2(cli, { fromNamePicker: true });
        if (!String(cli.telefono || '').replace(/\D/g, '').length) {
          step2DomTel?.focus();
        } else if (!parsed.dir) {
          step2DomDir?.focus();
        } else if (!parsed.cruces) {
          step2DomCruces?.focus();
        }
      });
      step2NameSuggestions.appendChild(btn);
    }
    step2NameSuggestions.classList.remove('hidden');
  }

  async function searchClientsByNameStep2(rawQuery) {
    const seq = ++step2NameSearchSeq;
    const normQ = normalizeSearchText(rawQuery);
    if (normQ.length < 2) {
      hideStep2NameSuggestions();
      return;
    }

    const byId = new Map();
    for (const c of clientes) {
      if (c.activo === false) continue;
      if (normalizeSearchText(c.nombre).includes(normQ)) {
        byId.set(c.id, c);
      }
    }

    renderStep2NameSuggestions([...byId.values()]);

    if (navigator.onLine) {
      try {
        const remote = await fetchClientes(rawQuery.trim(), false);
        if (seq !== step2NameSearchSeq) return;
        if (Array.isArray(remote)) {
          for (const rc of remote) {
            if (rc.activo === false) continue;
            if (normalizeSearchText(rc.nombre).includes(normQ)) {
              byId.set(rc.id, rc);
              const existingIdx = clientes.findIndex((x) => x.id === rc.id);
              if (existingIdx >= 0) clientes[existingIdx] = rc;
              else clientes.push(rc);
            }
          }
          renderStep2NameSuggestions([...byId.values()]);
        }
      } catch {
        // Keep local matches when offline or transient error
      }
    }
  }

  step2DomNombre?.addEventListener('input', () => {
    const val = step2DomNombre.value || '';
    if (step2NameSearchTimer) clearTimeout(step2NameSearchTimer);
    if (normalizeSearchText(val).length < 2) {
      hideStep2NameSuggestions();
      return;
    }
    step2NameSearchTimer = setTimeout(() => {
      void searchClientsByNameStep2(val);
    }, 250);
  });

  document.addEventListener('click', (e) => {
    if (!step2NameSuggestions || step2NameSuggestions.classList.contains('hidden')) return;
    if (!e.target.closest('.step2-name-autocomplete')) {
      hideStep2NameSuggestions();
    }
  }, { signal: viewSignal });

  btnStep2ClearClient?.addEventListener('click', () => {
    clearDeliveryClientState({ keepPhoneInput: true });
    step2DomNombre?.focus();
  });

  async function lookupClientByTenDigits(digits) {
    const matchDigits = (tel) => {
      const clean = String(tel || '').replace(/\D/g, '');
      return clean === digits || (clean.length > 10 && clean.endsWith(digits));
    };
    let found = clientes.find((c) => matchDigits(c.telefono));
    if (navigator.onLine) {
      try {
        const remote = await fetchClientes(digits, false);
        if (Array.isArray(remote)) {
          const remoteFound = remote.find((c) => matchDigits(c.telefono));
          if (remoteFound) {
            found = remoteFound;
            const existingIdx = clientes.findIndex((x) => x.id === remoteFound.id);
            if (existingIdx >= 0) clientes[existingIdx] = remoteFound;
            else clientes.push(remoteFound);
            void sqliteClient.saveLocalCliente(remoteFound).catch(() => {});
          }
        }
      } catch {
        // Fallback to local cache offline
      }
    }

    if (found) {
      selectCliente(found);
      setCaso('Domicilio', { preserveCliente: true, fromReset: true });
      const parsed = splitAddressAndCruces(found.direccion, found.referenciasEntrega || found.notas);
      step2DirOnlyValue = parsed.dir;
      step2CrucesValue = parsed.cruces;
      if (step2DomNombre) step2DomNombre.value = found.nombre || '';
      if (step2DomDir) step2DomDir.value = parsed.dir;
      if (step2DomCruces) step2DomCruces.value = parsed.cruces;
      if (step2ClientFoundText) {
        step2ClientFoundText.textContent = `✓ Cliente registrado encontrado: ${found.nombre}`;
      }
      step2ClientLookupBar?.classList.remove('hidden');
      if (step2ClientReglaBadge) {
        const parts = [`Tipo: ${found.tipoCliente || 'General'}`];
        if (Number(found.porcentajeDescuento || 0) > 0) parts.push(`Desc: ${Number(found.porcentajeDescuento)}%`);
        if (found.usaPrecioEspecial) parts.push('Precio Especial');
        if (parts.length > 1) {
          step2ClientReglaBadge.textContent = parts.join(' · ');
          step2ClientReglaBadge.classList.remove('hidden');
        } else {
          step2ClientReglaBadge.classList.add('hidden');
        }
      }
    } else {
      selectedClienteObj = null;
      selectedClienteId = null;
      step2ClientLookupBar?.classList.add('hidden');
      if (step2ClientFoundText) step2ClientFoundText.textContent = '';
      if (step2ClientReglaBadge) {
        step2ClientReglaBadge.textContent = 'Teléfono nuevo · Se guardará automáticamente al confirmar';
        step2ClientReglaBadge.classList.remove('hidden');
      }
      renderCart();
    }
  }

  function syncStep1CondicionesPill() {
    if (!checkoutStep1CondicionesPill) return;
    const parts = [];
    if (selectedCaso !== 'Mostrador' && selectedCaso !== 'Domicilio') parts.push(selectedCaso);
    if (selectedClienteObj?.nombre) parts.push(selectedClienteObj.nombre);
    if (selectedClienteObj?.usaPrecioEspecial) parts.push('Precio Especial');
    if (esProgramadoCheck?.checked) parts.push('Programado');
    if (requiereFacturaCheck?.checked) parts.push('Factura');
    if (Number(discountPct || 0) > 0) parts.push(`Desc ${discountPct}%`);
    if (parts.length) {
      if (checkoutStep1CondicionesText) checkoutStep1CondicionesText.textContent = parts.join(' · ');
      checkoutStep1CondicionesPill.classList.remove('hidden');
    } else {
      if (checkoutStep1CondicionesText) checkoutStep1CondicionesText.textContent = '';
      checkoutStep1CondicionesPill.classList.add('hidden');
    }
  }

  function clearMayoristaOrDiscountSelection() {
    explicitSpecialClientAssigned = false;
    authDiscountUser = null;
    discountPct = 0;
    if (esProgramadoCheck) esProgramadoCheck.checked = false;
    if (requiereFacturaCheck) requiereFacturaCheck.checked = false;
    clearDeliveryClientState({ keepPhoneInput: false });
    setCaso('Mostrador', { preserveCliente: false, fromReset: true });
    syncStep1CondicionesPill();
    updateTotals();
    if (!checkoutStep3?.classList.contains('hidden')) {
      populateConfirmVentaStep3();
    }
  }

  btnClearStep1Condiciones?.addEventListener('click', () => {
    clearMayoristaOrDiscountSelection();
    showToast('Descuento / mayorista quitado.', 'info');
  });

  function setCheckoutStep(step) {
    checkoutStep1?.classList.toggle('hidden', step !== 1);
    checkoutStep2?.classList.toggle('hidden', step !== 2);
    checkoutStep3?.classList.toggle('hidden', step !== 3);

    const stepper = document.getElementById('checkout-stepper');
    if (stepper) {
      for (const pill of stepper.querySelectorAll('.checkout-step-pill')) {
        const pillStep = Number(pill.dataset.checkoutStep || 0);
        pill.classList.toggle('is-active', pillStep === step);
        pill.classList.toggle('is-done', pillStep > 0 && pillStep < step);
      }
    }

    if (step === 1) {
      if (confirmVentaModalTitle) confirmVentaModalTitle.textContent = 'Cobrar Orden';
      if (confirmVentaModalSubtitle) confirmVentaModalSubtitle.textContent = 'Paso 1 de 3 · Selecciona el tipo de entrega';
      syncStep1CondicionesPill();
    } else if (step === 2) {
      if (confirmVentaModalTitle) confirmVentaModalTitle.textContent = 'Datos de Entrega (Domicilio)';
      if (confirmVentaModalSubtitle) confirmVentaModalSubtitle.textContent = 'Paso 2 de 3 · Captura teléfono, nombre, dirección y cruces';
      requestAnimationFrame(() => step2DomTel?.focus());
    } else if (step === 3) {
      if (confirmVentaModalTitle) confirmVentaModalTitle.textContent = 'Confirmar Compra y Cobro';
      if (confirmVentaModalSubtitle) confirmVentaModalSubtitle.textContent = 'Verifica los productos con el cliente antes de cobrar e imprimir';
      populateConfirmVentaStep3();
    }
  }

  function populateConfirmVentaStep3() {
    if (!confirmarVentaModal) return;
    const { rawSubtotal, pct, descuentoMonto, netTotal } = getDiscountedTotals();
    const totalPiezas = cart.items.reduce((sum, i) => sum + Number(i.cantidad || 0), 0);

    if (confirmVentaMeta) {
      confirmVentaMeta.innerHTML = '';
      const casoLabels = {
        Mostrador: 'Mostrador',
        Mayorista: 'Mayorista',
        Consumos: 'Consumos / Nómina',
        Domicilio: 'Domicilio',
        MesaEspecial: 'Mesa Especial',
        PasteleriaEspecial: 'Pastelería Especial'
      };
      const cliName = selectedClienteObj?.nombre || (domNombre?.value || '').trim() || 'Público General';
      const condPago = selectedClienteObj?.condicionPago || 'Contado';
      const rows = [
        `Caso: ${casoLabels[selectedCaso] || selectedCaso} · Origen: ${selectedOrigen}`,
        `Cliente: ${cliName}${domTel?.value ? ` (${domTel.value.trim()})` : ''}`,
        `Condición: ${condPago}`
      ];
      if (domDir?.value?.trim()) rows.push(`Dirección / Ref: ${domDir.value.trim()}`);
      for (const text of rows) {
        const div = document.createElement('div');
        div.textContent = text;
        confirmVentaMeta.appendChild(div);
      }

      const tagsWrap = document.createElement('div');
      tagsWrap.className = 'confirm-venta-meta-tags';
      const addTag = (t) => {
        const s = document.createElement('span');
        s.className = 'comanda-pill-tag';
        s.textContent = t;
        tagsWrap.appendChild(s);
      };
      if (requiereFacturaCheck?.checked) addTag('🧾 Requiere Factura');
      if (esProgramadoCheck?.checked && fechaEntregaInput?.value) {
        addTag(`📅 Entrega: ${new Date(fechaEntregaInput.value).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })}`);
      }
      if (selectedCaso === 'MesaEspecial' && numeroMesaInput?.value?.trim()) {
        addTag(`🪑 Mesa #${numeroMesaInput.value.trim()}`);
      }
      if (selectedCaso === 'PasteleriaEspecial') {
        const pDesc = [pastelTamanoInput?.value, pastelSaborInput?.value, pastelDedicatoriaInput?.value].filter(Boolean).join(' · ');
        if (pDesc) addTag(`🎂 ${pDesc}`);
      }
      if (tagsWrap.children.length) confirmVentaMeta.appendChild(tagsWrap);
    }

    if (confirmVentaItems) {
      confirmVentaItems.innerHTML = '';
      for (const item of cart.items) {
        const row = document.createElement('div');
        row.className = 'confirm-venta-item-row';
        const left = document.createElement('div');
        left.className = 'confirm-venta-item-name';
        const rawDesc = item.descripcionLibre || item.productoNombre || '';
        const parts = rawDesc.split(' | ').map((s) => s.trim()).filter(Boolean);
        const mainSpan = document.createElement('div');
        mainSpan.innerHTML = `${Number(item.cantidad)} × ${parts[0] || rawDesc} <span class="confirm-venta-item-sub">(${formatMxn(item.precioUnitario)} c/u)</span>`;
        left.appendChild(mainSpan);
        for (const seg of parts.slice(1)) {
          const segEl = document.createElement('div');
          const isSabor = /^(Sabor|Tamaño|Presentación)\s*:/i.test(seg);
          segEl.className = isSabor ? 'item-variant-sabor' : 'item-extras-line';
          segEl.textContent = seg;
          left.appendChild(segEl);
        }
        const right = document.createElement('span');
        right.className = 'confirm-venta-item-imp';
        right.textContent = formatMxn(item.importe);
        row.append(left, right);
        confirmVentaItems.appendChild(row);
      }
    }

    if (confirmVentaSummaryTotals) {
      confirmVentaSummaryTotals.innerHTML = '';
      const addSumRow = (lbl, val, isBig = false) => {
        const r = document.createElement('div');
        r.className = isBig ? 'total-row is-big' : 'total-row';
        r.innerHTML = `<span>${lbl}</span><strong>${val}</strong>`;
        confirmVentaSummaryTotals.appendChild(r);
      };
      addSumRow('Total de piezas:', `${totalPiezas}`);
      addSumRow('Subtotal:', formatMxn(rawSubtotal));
      if (pct > 0 && descuentoMonto > 0) {
        addSumRow(`Descuento (${pct}%):`, `-${formatMxn(descuentoMonto)}`);
      }
      addSumRow('TOTAL:', formatMxn(netTotal), true);
    }

    const keepCustomMethod =
      selectedCaso === 'Consumos' ||
      (selectedClienteObj?.condicionPago && selectedClienteObj.condicionPago !== 'Contado');
    if (!keepCustomMethod && selectedMetodoPago !== 'Efectivo') {
      selectMetodoPagoBtn('Efectivo');
    }

    if (transferWhatsappCheck) transferWhatsappCheck.checked = false;
    if (transferAmountInput) transferAmountInput.value = getAmountToChargeNow().toFixed(2);
    updateTransferTipDisplay();
    syncConfirmButtonLabel();
    syncTransferBoxVisibility();
    updateTotals();
    requestAnimationFrame(() => {
      if (selectedCaso === 'Domicilio' && domicilioContraEntrega) {
        domicilioPagaConInput?.focus();
      } else if (cashBox && !cashBox.classList.contains('hidden')) {
        cashReceivedInput?.focus();
      }
    });
  }

  function validateSpecialConditionsBeforeStep3() {
    if (selectedCaso === 'MesaEspecial' && !(numeroMesaInput?.value || '').trim()) {
      showToast('Captura el Número de Mesa en Condiciones especiales.', 'error');
      openClientePedidoModal('condiciones');
      return false;
    }
    const esProgramado = Boolean(esProgramadoCheck?.checked) || selectedCaso === 'PasteleriaEspecial';
    if ((selectedCaso === 'PasteleriaEspecial' || esProgramado) && !fechaEntregaInput?.value) {
      showToast('Captura la fecha y hora de entrega.', 'error');
      openClientePedidoModal('fecha');
      return false;
    }
    if (selectedCaso === 'Consumos' && !authDiscountUser) {
      showToast('Consumos / Nómina requiere autorización con PIN de usuario autorizado.', 'error');
      openAuthDescuentoModal({ requirePct: false });
      return false;
    }
    const { pct } = getDiscountedTotals();
    if (pct > 0 && !authDiscountUser && selectedClienteObj?.porcentajeDescuento !== pct && !(selectedCaso === 'Mayorista' && pct <= 20)) {
      showToast('Descuento manual requiere PIN de usuario autorizado.', 'error');
      openAuthDescuentoModal({ requirePct: true });
      return false;
    }
    return true;
  }

  function openConfirmarVentaModal() {
    if (!confirmarVentaModal) return;
    if (!explicitSpecialClientAssigned && !activeMesaFolioId) {
      clearDeliveryClientState({ keepPhoneInput: false });
    }
    if (activeMesaFolioId) {
      setMesaGuardarSinCobrar(true);
      setCheckoutStep(3);
    } else {
      setCheckoutStep(1);
    }
    if (!confirmarVentaModal.open) {
      confirmarVentaModal.showModal();
    }
  }

  btnStep1Mostrador?.addEventListener('click', () => {
    const keepSpecialCase = ['Mayorista', 'Consumos', 'MesaEspecial', 'PasteleriaEspecial'].includes(selectedCaso);
    if (!explicitSpecialClientAssigned && !keepSpecialCase) {
      clearDeliveryClientState({ keepPhoneInput: false });
      setCaso('Mostrador', { preserveCliente: false, fromReset: true });
    } else if (!keepSpecialCase) {
      setCaso('Mostrador', { preserveCliente: true, fromReset: true });
    } else {
      selectedCanal = 'Mostrador';
    }
    if (!validateSpecialConditionsBeforeStep3()) return;
    setCheckoutStep(3);
  });

  btnStep1Mesa?.addEventListener('click', () => {
    const keepSpecialCase = ['Mayorista', 'Consumos', 'MesaEspecial', 'PasteleriaEspecial'].includes(selectedCaso);
    if (!explicitSpecialClientAssigned && !keepSpecialCase) {
      clearDeliveryClientState({ keepPhoneInput: false });
      setCaso('Mostrador', { preserveCliente: false, fromReset: true });
    } else if (!keepSpecialCase) {
      setCaso('Mostrador', { preserveCliente: true, fromReset: true });
    }
    selectedCanal = 'Mesa';
    setMesaGuardarSinCobrar(false);
    if (!validateSpecialConditionsBeforeStep3()) return;
    setCheckoutStep(3);
  });

  btnStep1Domicilio?.addEventListener('click', () => {
    setCaso('Domicilio', { preserveCliente: true, fromReset: true });
    const parsed = splitAddressAndCruces(step2DirOnlyValue || domDir?.value || '', step2CrucesValue || selectedClienteObj?.referenciasEntrega || '');
    if (step2DomTel) step2DomTel.value = domTel?.value || '';
    if (step2DomNombre) step2DomNombre.value = domNombre?.value || '';
    if (step2DomDir) step2DomDir.value = parsed.dir;
    if (step2DomCruces) step2DomCruces.value = parsed.cruces;
    if (selectedClienteObj?.nombre && step2ClientFoundText) {
      step2ClientFoundText.textContent = `✓ Cliente registrado encontrado: ${selectedClienteObj.nombre}`;
      step2ClientLookupBar?.classList.remove('hidden');
    } else {
      step2ClientLookupBar?.classList.add('hidden');
    }
    if (step2ClientReglaBadge) {
      step2ClientReglaBadge.textContent = '';
      step2ClientReglaBadge.classList.add('hidden');
    }
    syncStep2TelMask();
    setCheckoutStep(2);
  });

  const PERSONAL_INCONTRO_AUTORIZADOS = [
    { key: 'LUPITA', label: 'Lupita', matchId: 160, defaultPct: 20 },
    { key: 'DON ARTURO', label: 'Don Arturo', matchId: 258, defaultPct: 20 },
    { key: 'MIGUEL', label: 'Miguel Perfecto', matchId: 26, defaultPct: 20 }
  ];

  function findAuthorizedPersonClient(person) {
    return (
      clientes.find((c) => Number(c.id) === person.matchId) ||
      clientes.find((c) => c.tipoCliente === 'Mayorista' && String(c.nombre || '').trim().toUpperCase() === person.key) ||
      null
    );
  }

  function setMdActiveTab(tab) {
    const isPersonal = tab === 'personal';
    btnMdTabPersonal?.classList.toggle('active', isPersonal);
    btnMdTabPersonal?.setAttribute('aria-selected', isPersonal ? 'true' : 'false');
    btnMdTabMayoristas?.classList.toggle('active', !isPersonal);
    btnMdTabMayoristas?.setAttribute('aria-selected', !isPersonal ? 'true' : 'false');
    mdPanelPersonal?.classList.toggle('hidden', !isPersonal);
    mdPanelMayoristas?.classList.toggle('hidden', isPersonal);
    if (!isPersonal) {
      setTimeout(() => mdMayoristasSearch?.focus(), 30);
    }
  }

  function renderMdPersonalCards() {
    if (!mdPersonalGrid) return;
    mdPersonalGrid.innerHTML = '';
    for (const person of PERSONAL_INCONTRO_AUTORIZADOS) {
      const cli = findAuthorizedPersonClient(person);
      const pct = Number(cli?.porcentajeDescuento ?? person.defaultPct);
      const isSelected = cli ? Number(selectedClienteObj?.id) === Number(cli.id) : (authDiscountUser?.nombre === person.label && Number(discountPct) === pct);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `md-personal-card ${isSelected ? 'active' : ''}`;
      card.innerHTML = `
        <span class="md-personal-name">${person.label}</span>
        <span class="md-personal-badge">${pct}% Descuento</span>
        <span class="md-personal-sub">Aplicación directa sin PIN</span>
      `;
      card.addEventListener('click', () => {
        explicitSpecialClientAssigned = true;
        if (cli) {
          selectCliente(cli);
          setCaso('Mayorista', { preserveCliente: true });
          discountPct = Number(cli.porcentajeDescuento ?? person.defaultPct);
        } else {
          discountPct = pct;
        }
        authDiscountUser = { id: null, nombre: person.label };
        syncStep1CondicionesPill();
        updateTotals();
        mdModal?.close();
        showToast(`Descuento de ${person.label} (${discountPct}%) aplicado.`, 'success');
      });
      mdPersonalGrid.appendChild(card);
    }
  }

  function renderMdMayoristasList() {
    if (!mdMayoristasList) return;
    mdMayoristasList.innerHTML = '';
    const q = normalizeSearchText(mdMayoristasSearch?.value || '');
    const mayoristas = clientes
      .filter((c) => c.activo !== false && String(c.tipoCliente || '').toLowerCase() === 'mayorista')
      .filter((c) => {
        if (!q) return true;
        const nameMatch = normalizeSearchText(c.nombre).includes(q);
        const telMatch = String(c.telefono || '').toLowerCase().includes(q);
        const idMatch = String(c.id || '').includes(q);
        return nameMatch || telMatch || idMatch;
      })
      .sort((a, b) => String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es'));

    if (!mayoristas.length) {
      const empty = document.createElement('p');
      empty.className = 'card-subtitle';
      empty.textContent = 'No se encontraron mayoristas con ese filtro.';
      mdMayoristasList.appendChild(empty);
      return;
    }

    for (const cli of mayoristas) {
      const isSelected = Number(selectedClienteObj?.id) === Number(cli.id);
      const row = document.createElement('button');
      row.type = 'button';
      row.className = `md-mayorista-row ${isSelected ? 'active' : ''}`;

      const info = document.createElement('div');
      info.className = 'md-mayorista-info';
      const nameEl = document.createElement('span');
      nameEl.className = 'md-mayorista-name';
      nameEl.textContent = cli.nombre;
      const metaEl = document.createElement('span');
      metaEl.className = 'md-mayorista-meta';
      const metaParts = [`Clave #${cli.id}`];
      if (cli.telefono) metaParts.push(`Tel: ${cli.telefono}`);
      if (cli.condicionPago) metaParts.push(cli.condicionPago);
      metaEl.textContent = metaParts.join(' · ');
      info.append(nameEl, metaEl);

      const badge = document.createElement('span');
      badge.className = 'md-mayorista-benefit';
      if (Number(cli.porcentajeDescuento || 0) > 0) badge.textContent = `${Number(cli.porcentajeDescuento)}% Desc.`;
      else if (cli.usaPrecioEspecial) badge.textContent = 'Precio Especial';
      else badge.textContent = 'Mayorista';

      row.append(info, badge);
      row.addEventListener('click', () => {
        explicitSpecialClientAssigned = true;
        authDiscountUser = null;
        selectCliente(cli);
        setCaso('Mayorista', { preserveCliente: true });
        syncStep1CondicionesPill();
        updateTotals();
        mdModal?.close();
        showToast(`Mayorista ${cli.nombre} aplicado.`, 'success');
      });
      mdMayoristasList.appendChild(row);
    }
  }

  function openMayoristasDescuentosModal() {
    if (!mdModal) return;
    if (mdMayoristasSearch) mdMayoristasSearch.value = '';
    setMdActiveTab('personal');
    renderMdPersonalCards();
    renderMdMayoristasList();
    if (!mdModal.open) mdModal.showModal();
  }

  btnMdTabPersonal?.addEventListener('click', () => setMdActiveTab('personal'));
  btnMdTabMayoristas?.addEventListener('click', () => setMdActiveTab('mayoristas'));
  mdMayoristasSearch?.addEventListener('input', renderMdMayoristasList);
  document.getElementById('btn-close-md-modal')?.addEventListener('click', () => mdModal?.close());
  document.getElementById('btn-md-cancel')?.addEventListener('click', () => mdModal?.close());
  mdModal?.addEventListener('click', (e) => { if (e.target === mdModal) mdModal.close(); });
  document.getElementById('btn-md-clear')?.addEventListener('click', () => {
    clearMayoristaOrDiscountSelection();
    mdModal?.close();
    showToast('Descuento / mayorista quitado.', 'info');
  });
  document.getElementById('btn-md-otras-condiciones')?.addEventListener('click', () => {
    mdModal?.close();
    openClientePedidoModal('condiciones');
  });

  btnStep1Condiciones?.addEventListener('click', () => {
    openMayoristasDescuentosModal();
  });

  btnStep2Back?.addEventListener('click', () => setCheckoutStep(1));

  btnStep2Next?.addEventListener('click', () => {
    const digits = syncStep2TelMask();
    const nombre = (step2DomNombre?.value || '').trim();
    const dir = (step2DomDir?.value || '').trim();
    const cruces = (step2DomCruces?.value || '').trim();

    if (digits.length !== 10) {
      showToast('Captura un número de teléfono válido de 10 dígitos exactos.', 'error');
      step2DomTel?.focus();
      return;
    }
    if (!nombre) {
      showToast('Captura el nombre del cliente.', 'error');
      step2DomNombre?.focus();
      return;
    }
    if (!dir) {
      showToast('Captura la dirección (calle y número).', 'error');
      step2DomDir?.focus();
      return;
    }
    if (!cruces) {
      showToast('Captura los cruces o referencias de entrega.', 'error');
      step2DomCruces?.focus();
      return;
    }

    step2DirOnlyValue = dir;
    step2CrucesValue = cruces;
    if (domTel) {
      domTel.value = digits;
      syncDomTelMask();
    }
    if (domNombre) domNombre.value = nombre;
    if (domDir) domDir.value = `${dir} (Cruces: ${cruces})`;

    if (!validateSpecialConditionsBeforeStep3()) return;
    setCheckoutStep(3);
  });

  btnStep3Back?.addEventListener('click', () => {
    setCheckoutStep(selectedCaso === 'Domicilio' ? 2 : 1);
  });

  function closeAndResetTransientCheckout() {
    if (!explicitSpecialClientAssigned) {
      clearSelectedCliente();
    }
    confirmarVentaModal?.close();
  }

  btnCloseConfirmVentaModal?.addEventListener('click', closeAndResetTransientCheckout);
  btnCancelConfirmVenta?.addEventListener('click', closeAndResetTransientCheckout);
  confirmarVentaModal?.addEventListener('click', (e) => {
    if (e.target === confirmarVentaModal && !isSubmittingSale) closeAndResetTransientCheckout();
  });

  btnConfirmFolio?.addEventListener('click', async () => {
    if (!cart.items.length) {
      showToast('Agrega al menos un artículo a la comanda.', 'error');
      return;
    }
    const okTurno = await ensureTurnoAbiertoOrPrompt();
    if (!okTurno) return;
    openConfirmarVentaModal();
  });

  btnExecConfirmVenta?.addEventListener('click', async () => {
    if (isSubmittingSale) return;
    isSubmittingSale = true;
    if (btnExecConfirmVenta) {
      btnExecConfirmVenta.disabled = true;
      btnExecConfirmVenta.textContent = 'Registrando e imprimiendo...';
    }
    try {
      if ((selectedCaso === 'MesaEspecial' || selectedCanal === 'Mesa') && mesaGuardarSinCobrar) {
        await saveMesaSinCobrar();
      } else {
        await executeConfirmedSale();
      }
    } finally {
      isSubmittingSale = false;
      if (btnExecConfirmVenta) {
        btnExecConfirmVenta.disabled = false;
      }
      syncConfirmButtonLabel();
    }
  });

  async function executeConfirmedSale() {
    if (!cart.items.length) {
      showToast('Agrega al menos un artículo a la comanda.', 'error');
      return;
    }

    const { rawSubtotal, pct, netTotal } = getDiscountedTotals();
    const isTransferUnverified = selectedMetodoPago === 'Transferencia' && !transferWhatsappCheck?.checked;
    const anticipo = paymentMode === 'anticipo'
      ? Number(anticipoInput.value || 0)
      : ((selectedCaso === 'Domicilio' && domicilioContraEntrega) || selectedMetodoPago === 'Crédito' || selectedMetodoPago === 'Cargo a Nómina' || isTransferUnverified ? 0 : netTotal);

    if (anticipo < 0 || anticipo > netTotal) {
      showToast('El anticipo debe estar entre $0 y el total.', 'error');
      return;
    }

    if (selectedCaso === 'Domicilio' && (!domNombre.value.trim() || !domDir.value.trim())) {
      showToast('En Domicilio debes capturar Nombre y Dirección del cliente.', 'error');
      return;
    }

    if (selectedCaso === 'MesaEspecial' && !(numeroMesaInput?.value || '').trim()) {
      showToast('Captura el Número de Mesa.', 'error');
      numeroMesaInput?.focus();
      return;
    }

    const esProgramado = Boolean(esProgramadoCheck?.checked) || selectedCaso === 'PasteleriaEspecial';
    const rawEntregaVal = String(fechaEntregaInput?.value || '').trim();
    const fechaHoraEntrega = rawEntregaVal
      ? (rawEntregaVal.length === 16 ? `${rawEntregaVal}:00` : rawEntregaVal)
      : null;
    if (selectedCaso === 'PasteleriaEspecial' && !fechaHoraEntrega) {
      showToast('En Pedido Especial Pastelería es obligatoria la fecha y hora de entrega.', 'error');
      fechaEntregaInput?.focus();
      return;
    }
    if (esProgramado && !fechaHoraEntrega) {
      showToast('Captura la fecha y hora de entrega para pedido programado.', 'error');
      fechaEntregaInput?.focus();
      return;
    }

    if (selectedCaso === 'Consumos' && !authDiscountUser) {
      showToast('Consumos / Nómina requiere autorización con PIN de usuario autorizado.', 'error');
      openAuthDescuentoModal({ requirePct: false });
      return;
    }

    if (pct > 0 && !authDiscountUser && selectedClienteObj?.porcentajeDescuento !== pct && !(selectedCaso === 'Mayorista' && pct <= 20)) {
      showToast('Descuento manual requiere PIN de usuario autorizado.', 'error');
      openAuthDescuentoModal({ requirePct: true });
      return;
    }

    let pagoConEfectivo = null;
    let vueltoDomicilio = null;
    if (selectedCaso === 'Domicilio' && paymentMode !== 'anticipo' && domicilioContraEntrega) {
      const rawPaga = (domicilioPagaConInput?.value || '').trim();
      const parsedPaga = rawPaga === '' ? NaN : Number(rawPaga);
      if (!Number.isFinite(parsedPaga) || (parsedPaga !== 0 && parsedPaga < netTotal)) {
        showToast('En Domicilio captura con cuánto paga en efectivo (>= total), o 0 si pagará con transferencia/tarjeta al repartidor.', 'error');
        domicilioPagaConInput?.focus();
        return;
      }
      pagoConEfectivo = Number(parsedPaga.toFixed(2));
      vueltoDomicilio = parsedPaga === 0 ? 0 : Number(Math.max(0, pagoConEfectivo - netTotal).toFixed(2));
    }

    const hasImmediatePayment = anticipo > 0 || (!(selectedCaso === 'Domicilio' && domicilioContraEntrega) && selectedMetodoPago !== 'Crédito' && selectedMetodoPago !== 'Cargo a Nómina');
    const isMixtoPayment = selectedMetodoPago === 'Mixto' && hasImmediatePayment;
    const isTransferPayment = selectedMetodoPago === 'Transferencia' && hasImmediatePayment;
    const isCashPayment = selectedMetodoPago === 'Efectivo' && hasImmediatePayment;
    const montoACobrar = anticipo > 0 ? anticipo : netTotal;

    let mixtoPagos = null;
    let mixtoMetodoLabel = null;
    let efectivoRecibido = null;
    let cambio = null;
    if (isMixtoPayment) {
      if (!updateMixtoStatusDisplay()) {
        showToast('Verifica que ambos montos de Pago Mixto sumen exactamente el total y los métodos sean distintos.', 'error');
        mixtoA1?.focus();
        return;
      }
      const m1 = mixtoM1.value;
      const m2 = mixtoM2.value;
      const a1 = Number(Number(mixtoA1.value).toFixed(2));
      const a2 = Number(Number(mixtoA2.value).toFixed(2));
      const hasCashPart = m1 === 'Efectivo' || m2 === 'Efectivo';
      const cashDue = m1 === 'Efectivo' ? a1 : (m2 === 'Efectivo' ? a2 : 0);
      if (hasCashPart) {
        const rawMixCash = (mixtoCashReceived?.value || '').trim();
        if (rawMixCash !== '') {
          const parsedMixCash = Number(rawMixCash);
          if (!Number.isFinite(parsedMixCash) || parsedMixCash < cashDue) {
            showToast(`El efectivo recibido debe ser igual o mayor a ${formatMxn(cashDue)}.`, 'error');
            mixtoCashReceived?.focus();
            return;
          }
          efectivoRecibido = Number(parsedMixCash.toFixed(2));
          cambio = Number(Math.max(0, efectivoRecibido - cashDue).toFixed(2));
        } else {
          efectivoRecibido = cashDue;
          cambio = 0;
        }
      }
      mixtoMetodoLabel = 'Mixto';
      mixtoPagos = [
        {
          metodoPago: m1,
          monto: a1,
          montoRecibido: m1 === 'Efectivo' ? efectivoRecibido : null,
          cambio: m1 === 'Efectivo' ? cambio : null
        },
        {
          metodoPago: m2,
          monto: a2,
          montoRecibido: m2 === 'Efectivo' ? efectivoRecibido : null,
          cambio: m2 === 'Efectivo' ? cambio : null
        }
      ];
    }

    let montoTransferido = null;
    let propinaRepartidor = 0;
    let transferNotes = null;
    if (isTransferPayment) {
      if (transferWhatsappCheck?.checked) {
        const rawTransfer = (transferAmountInput?.value || '').trim();
        const parsedTransfer = rawTransfer === '' ? NaN : Number(rawTransfer);
        if (!Number.isFinite(parsedTransfer) || parsedTransfer < montoACobrar) {
          showToast('El monto total transferido debe ser igual o mayor al monto a cobrar.', 'error');
          transferAmountInput?.focus();
          transferAmountInput?.select?.();
          return;
        }
        montoTransferido = Number(parsedTransfer.toFixed(2));
        propinaRepartidor = Number(Math.max(0, montoTransferido - montoACobrar).toFixed(2));
        transferNotes = propinaRepartidor > 0
          ? `Transferencia: ${formatMxn(montoTransferido)} | Propina repartidor: ${formatMxn(propinaRepartidor)}`
          : `Transferencia: ${formatMxn(montoTransferido)}`;
        transferenciaVerificada = true;
      } else {
        transferenciaVerificada = false;
        transferNotes = 'Transferencia pendiente de confirmar en En Ruta';
      }
    }

    if (isCashPayment) {
      const rawCash = (cashReceivedInput?.value || '').trim();
      const parsedCash = rawCash === '' ? NaN : Number(rawCash);
      if (!Number.isFinite(parsedCash) || parsedCash < montoACobrar) {
        showToast('Captura el efectivo recibido (debe ser igual o mayor al monto a cobrar).', 'error');
        cashReceivedInput?.focus();
        cashReceivedInput?.select?.();
        return;
      }
      efectivoRecibido = Number(parsedCash.toFixed(2));
      cambio = Number(Math.max(0, efectivoRecibido - montoACobrar).toFixed(2));
    }

    const clienteUuid = createLocalUuid();
    const clientRequestId = clienteUuid;
    const hasClientData = Boolean(selectedClienteId || domNombre.value.trim() || domTel.value.trim() || domDir.value.trim());

    if (selectedCaso === 'Domicilio') {
      const telClean = (domTel.value || '').replace(/\D/g, '').slice(0, 10);
      const cliNom = domNombre.value.trim();
      const rawDirOnly = (step2DirOnlyValue || step2DomDir?.value || domDir.value || '').trim();
      const rawCruces = (step2CrucesValue || step2DomCruces?.value || '').trim();
      if (telClean.length === 10 && cliNom) {
        if (navigator.onLine) {
          try {
            if (!selectedClienteId) {
              const existingByTel = clientes.find((c) => {
                const cTel = String(c.telefono || '').replace(/\D/g, '');
                return cTel === telClean || (cTel.length > 10 && cTel.endsWith(telClean));
              });
              if (existingByTel?.id > 0) {
                selectedClienteId = existingByTel.id;
                selectedClienteObj = existingByTel;
              }
            }
            if (!selectedClienteId) {
              const createdCli = await createCliente({
                nombre: cliNom,
                telefono: telClean,
                direccion: rawDirOnly || null,
                referenciasEntrega: rawCruces || null,
                activo: true
              });
              if (createdCli?.id) {
                selectedClienteId = createdCli.id;
                selectedClienteObj = createdCli;
                clientes.push(createdCli);
                void sqliteClient.saveLocalCliente(createdCli).catch(() => {});
              }
            } else if (selectedClienteObj) {
              const dirChanged = rawDirOnly && rawDirOnly !== (selectedClienteObj.direccion || '');
              const refChanged = rawCruces && rawCruces !== (selectedClienteObj.referenciasEntrega || '');
              const nameChanged = cliNom !== (selectedClienteObj.nombre || '');
              if (dirChanged || refChanged || nameChanged) {
                const updatedCli = await updateCliente(selectedClienteId, {
                  nombre: cliNom,
                  telefono: telClean,
                  direccion: rawDirOnly || selectedClienteObj.direccion || null,
                  referenciasEntrega: rawCruces || selectedClienteObj.referenciasEntrega || null,
                  email: selectedClienteObj.email || null,
                  rfc: selectedClienteObj.rfc || null,
                  notas: selectedClienteObj.notas || null,
                  activo: true
                });
                if (updatedCli?.id) {
                  selectedClienteObj = updatedCli;
                  const idxCli = clientes.findIndex((x) => x.id === updatedCli.id);
                  if (idxCli >= 0) clientes[idxCli] = updatedCli;
                  void sqliteClient.saveLocalCliente(updatedCli).catch(() => {});
                }
              }
            }
          } catch {
            // Do not block sale if client upsert encounters conflict or transient error
          }
        } else if (!selectedClienteId) {
          const offlineCliPayload = {
            nombre: cliNom,
            telefono: telClean,
            direccion: rawDirOnly || null,
            referenciasEntrega: rawCruces || null,
            activo: true
          };
          const localCliRecord = { id: -Date.now(), ...offlineCliPayload };
          clientes.push(localCliRecord);
          void sqliteClient.saveLocalCliente(localCliRecord).catch(() => {});
          void syncQueue.enqueue('Cliente', telClean, 'CREATE', offlineCliPayload).catch(() => {});
        }
      }
    }
    const operatorPin = await requestOperatorPin({
      titulo: 'Confirma tu PIN (6 a 8 dígitos)',
      subtitulo: 'Ingresa tu PIN operativo para registrar la venta'
    });
    if (!operatorPin) {
      showToast('Confirmación de PIN cancelada.', 'info');
      return;
    }
    if (operatorPin.offlineEmergencyFallback) {
      showToast('Validación offline de emergencia con sesión activa.', 'info');
    }

    const payload = {
      clienteUuid,
      clientRequestId,
      tipoCanal: selectedCanal,
      casoOperativo: selectedCaso,
      origenPedido: selectedOrigen,
      esProgramado,
      fechaHoraEntrega,
      numeroMesa: selectedCaso === 'MesaEspecial' ? (numeroMesaInput?.value || '').trim() : null,
      pagoConEfectivo,
      vueltoDomicilio,
      requiereFactura: Boolean(requiereFacturaCheck?.checked),
      condicionPago: selectedClienteObj?.condicionPago || (selectedMetodoPago === 'Crédito' ? 'Crédito' : (selectedMetodoPago === 'Cargo a Nómina' ? 'Nómina' : 'Contado')),
      detallesPastelJson: buildPastelDetailsJson(),
      porcentajeDescuento: pct,
      autorizadoPorUsuarioId: authDiscountUser?.id || null,
      autorizadoPorNombre: authDiscountUser?.nombre || null,
      guardarEnMesa: false,
      anticipo,
      metodoPago: mixtoMetodoLabel || selectedMetodoPago,
      pagos: mixtoPagos,
      clienteId: selectedClienteId,
      usuarioVendedorId: operatorPin.usuarioId,
      clienteNombre: hasClientData ? (domNombre.value.trim() || null) : null,
      nombreClienteOrden: clienteOrdenNombreInput?.value?.trim() || null,
      telefonoClienteOrden: clienteOrdenTelefonoInput?.value?.trim() || null,
      clienteTelefono: hasClientData ? (domTel.value.trim() || null) : null,
      clienteDireccion: hasClientData ? (domDir.value.trim() || null) : null,
      bancoTransferencia: null,
      referenciaTransferencia: isTransferPayment ? (transferenciaVerificada ? 'WhatsApp Verificado' : 'Pendiente confirmar') : null,
      titularTransferencia: null,
      transferenciaVerificada,
      notas: transferNotes,
      efectivoRecibido,
      cambio,
      folioOrigenId: editingFolioContext?.folioOrigenId ?? null,
      motivoEdicion: editingFolioContext?.motivoEdicion ?? null,
      usuarioEditaId: editingFolioContext?.usuarioEditaId ?? null,
      detalles: cart.items.map((i) => ({
        productoId: i.productoId,
        descripcionLibre: i.descripcionLibre,
        cantidad: i.cantidad,
        precioUnitario: i.precioUnitario,
        importeExacto: i.modoImporte && i.importeExacto ? i.importeExacto : null
      }))
    };

    let folioForPrint;
    let savedOffline = false;
    try {
      if (!navigator.onLine) throw new Error('offline');
      const res = await createFolio(payload);
      if (payload.nombreClienteOrden) {
        recordSuggestion('clientes', payload.nombreClienteOrden);
      }
      folioForPrint = res.folio;
      if (res?.ticketDocument && folioForPrint) {
        folioForPrint.ticketDocument = res.ticketDocument;
      }
      await sqliteClient.saveAuditMirrorEntry({
        clientRequestId,
        fechaCreacionLocal: folioForPrint?.fechaCreacion || new Date().toISOString(),
        cajera: session.nombre,
        clienteNombre: payload.clienteNombre,
        nombreClienteOrden: payload.nombreClienteOrden,
        telefonoClienteOrden: payload.telefonoClienteOrden,
        vendedorNombre: operatorPin.nombre,
        clienteTelefono: payload.clienteTelefono || payload.telefonoClienteOrden,
        clienteDireccion: payload.clienteDireccion,
        canal: payload.tipoCanal,
        metodoPago: payload.metodoPago,
        banco: payload.bancoTransferencia,
        subtotal: folioForPrint?.subtotal ?? rawSubtotal,
        anticipo: payload.anticipo,
        efectivoRecibido: payload.efectivoRecibido,
        cambio: payload.cambio,
        notas: payload.notas || null,
        detalles: cart.items.map((i) => ({
          productoId: i.productoId ?? null,
          productoNombre: i.productoNombre || i.descripcionLibre || null,
          descripcionLibre: i.descripcionLibre || null,
          cantidad: i.cantidad,
          precioUnitario: i.precioUnitario
        }))
      });
      showToast(`Folio #${folioForPrint.numeroFolioConsecutivo} (${folioForPrint.estado}) creado.`, 'success');
    } catch (err) {
      if (err?.status === 409 && err?.payload?.code === 'TURNO_NO_ABIERTO') {
        showToast(err.message || 'Debes realizar el arqueo inicial de caja antes de registrar ventas.', 'error');
        confirmarVentaModal?.close();
        openMandatoryAperturaModal(getTurnoActualCache());
        return;
      }
      const isClientValidationError = navigator.onLine && !(err instanceof TypeError) && Number(err?.status || 0) >= 400 && Number(err?.status || 0) < 500;
      if (isClientValidationError) {
        showToast(err?.message || 'Verifica los datos de la orden antes de cobrar.', 'error');
        return;
      }
      savedOffline = true;
      const localId = `OFF-${String(Date.now()).slice(-4)}`;
      const saldoPendiente = Number((netTotal - anticipo).toFixed(2));
      const estado = selectedCaso === 'Domicilio'
        ? (saldoPendiente > 0 ? 'EnRuta' : 'Pagada')
        : (saldoPendiente === 0 ? 'Pagada' : 'Abierta');

      folioForPrint = {
        localId,
        clienteUuid,
        clientRequestId,
        tipoCanal: selectedCanal,
        casoOperativo: selectedCaso,
        origenPedido: selectedOrigen,
        esProgramado,
        fechaHoraEntrega,
        numeroMesa: payload.numeroMesa,
        pagoConEfectivo,
        vueltoDomicilio,
        requiereFactura: payload.requiereFactura,
        condicionPago: payload.condicionPago,
        detallesPastelJson: payload.detallesPastelJson,
        autorizadoPorNombre: payload.autorizadoPorNombre,
        estado,
        subtotal: rawSubtotal,
        total: netTotal,
        anticipo,
        saldoPendiente,
        metodoPago: mixtoMetodoLabel || selectedMetodoPago,
        pagos: mixtoPagos || [],
        efectivoRecibido,
        cambio,
        bancoTransferencia: payload.bancoTransferencia,
        referenciaTransferencia: payload.referenciaTransferencia,
        titularTransferencia: payload.titularTransferencia,
        transferenciaVerificada: payload.transferenciaVerificada,
        notas: payload.notas,
        montoTransferido,
        propinaRepartidor,
        fechaCreacion: new Date().toISOString(),
        clienteNombre: payload.clienteNombre,
        nombreClienteOrden: payload.nombreClienteOrden,
        telefonoClienteOrden: payload.telefonoClienteOrden,
        vendedorNombre: operatorPin.nombre,
        clienteTelefono: payload.clienteTelefono || payload.telefonoClienteOrden,
        clienteDireccion: payload.clienteDireccion,
        detalles: cart.items.map((i) => ({ ...i }))
      };

      await sqliteClient.saveOfflineFolio(folioForPrint);
      await syncQueue.enqueue('Folio', localId, 'CREATE', payload);
      if (onQueueChanged) await onQueueChanged();
      await refreshStatusPill();
      showToast(`Guardado offline como ${localId}. Se sincronizará al recuperar red.`, 'info');
    }

    try {
      const printRes = await printFolioByConfig(folioForPrint, session.nombre);
      if (printRes?.printed) {
        clearPendingPrint(folioForPrint);
      } else {
        markPendingPrint(folioForPrint);
        showToast('Folio guardado. Impresora no respondió; quedó en Tickets para reimprimir.', 'error');
      }
    } catch {
      markPendingPrint(folioForPrint);
      showToast('Folio guardado. Impresora no respondió; quedó en Tickets para reimprimir.', 'error');
    }

    lastConfirmedFolio = normalizeFolioForTicket({
      ...folioForPrint,
      cajera: session.nombre,
      efectivoRecibido: folioForPrint.efectivoRecibido ?? efectivoRecibido,
      cambio: folioForPrint.cambio ?? cambio
    });
    if (lastSaleReceiptBtn) {
      const fLabel = lastConfirmedFolio.numeroFolioConsecutivo
        ? `#${String(lastConfirmedFolio.numeroFolioConsecutivo).padStart(4, '0')}`
        : (lastConfirmedFolio.localId || 'Recibo');
      lastSaleReceiptBtn.textContent = `Ver / Reimprimir Recibo (${fLabel})`;
      lastSaleReceiptBtn.classList.remove('hidden');
    }

    confirmarVentaModal?.close();
    clearEditingFolioContext();
    resetOperationalCartState();
    refreshRecentTicketsBadge();
    if (folioForPrint?.estado === 'PendienteValidacionCaja') {
      showToast('Orden enviada a validación de Caja. Se imprimió comanda de preparación.', 'info');
      cajaValidacionView?.refreshCount();
    }
    await refreshEnRutaBadge();
  void refreshMesasAbiertasBadge();
  await refreshProgramadosBadge();
  await refreshFacturasBadge();
    await refreshPendingBalances();
    openSaleCompletedModal(lastConfirmedFolio, savedOffline);
  }

  const { openSaleCompletedModal } = createCheckoutModal({
    session, formatMxn, showToast, openTicketPreviewModal, refreshRecentTicketsBadge,
    printFolioByConfig, clearPendingPrint, markPendingPrint, getLastConfirmedFolio: () => lastConfirmedFolio
  });

  async function loadPendingFolios() {
    foliosBody.innerHTML = '';
    let list = [];
    try {
      if (navigator.onLine) {
        list = await fetchFoliosActivos();
      }
    } catch {
      // Fallback to local offline folios
    }

    const offline = await sqliteClient.getOfflineFolios();
    const combined = [...offline, ...list]
      .filter(
        (f) => (Number(f.saldoPendiente || 0) > 0 || (f.estado === 'Pagada' && !f.entregado))
          && f.estado !== 'Cancelada'
          && f.estado !== 'PendienteValidacionCaja'
          && f.estado !== 'Reemplazada'
      )
      .sort((a, b) => {
        const aHasSaldo = Number(a.saldoPendiente || 0) > 0 ? 1 : 0;
        const bHasSaldo = Number(b.saldoPendiente || 0) > 0 ? 1 : 0;
        if (aHasSaldo !== bHasSaldo) return bHasSaldo - aHasSaldo;
        return Number(b.numeroFolioConsecutivo || 0) - Number(a.numeroFolioConsecutivo || 0);
      });
    pruneBulkSelectedFolios(combined);

    if (!combined.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 8;
      td.textContent = 'No hay folios activos o pendientes.';
      tr.appendChild(td);
      foliosBody.appendChild(tr);
      return;
    }

    for (const f of combined) {
      const tr = document.createElement('tr');
      const folioNum = f.numeroFolioConsecutivo ? `#${f.numeroFolioConsecutivo}` : f.localId;
      const isDom = f.casoOperativo === 'Domicilio' || f.tipoCanal === 'Domicilio';
      const hasSaldo = Number(f.saldoPendiente || 0) > 0;
      const estadoEtiqueta = hasSaldo
        ? 'Pendiente de pago'
        : (f.estado === 'Pagada' && !f.entregado ? 'Pagado · Pendiente entrega' : f.estado);
      const clientText = [
        f.clienteNombre || f.nombreClienteOrden || 'Mostrador',
        f.clienteTelefono ? `Tel: ${f.clienteTelefono}` : '',
        isDom && f.pagoConEfectivo != null
          ? `Paga con: ${formatMxn(f.pagoConEfectivo)} · Vuelto: ${formatMxn(f.vueltoDomicilio || 0)}`
          : ''
      ].filter(Boolean).join(' · ');

      const vals = [
        folioNum,
        isDom ? 'Domicilio / Repartidor' : f.tipoCanal,
        estadoEtiqueta,
        clientText,
        formatMxn(f.subtotal),
        formatMxn(f.anticipo),
        formatMxn(f.saldoPendiente)
      ];
      vals.forEach((v, colIdx) => {
        const td = document.createElement('td');
        if (colIdx === 0 && f.id && f.estado !== 'Cancelada') {
          const chk = document.createElement('span');
          chk.className = 'bulk-select-indicator';
          chk.textContent = '✓';
          td.append(chk, document.createTextNode(v));
        } else {
          td.textContent = v;
        }
        tr.appendChild(td);
      });

      if (f.id && f.estado !== 'Cancelada') {
        attachLongPressSelectable(tr, f, 'folio-selectable-row');
      }

      const actionsTd = document.createElement('td');
      actionsTd.className = 'form-inline';

      if (f.id && Number(f.saldoPendiente || 0) > 0 && f.estado !== 'Cancelada') {
        const liqBtn = document.createElement('button');
        liqBtn.type = 'button';
        liqBtn.className = 'btn btn-primary btn-sm btn-auto';
        liqBtn.textContent = 'Confirmar método de pago';
        liqBtn.addEventListener('click', () => {
          openConfirmPayMethodModal(f);
        });
        actionsTd.appendChild(liqBtn);
      } else if (f.id && f.estado === 'Pagada' && !f.entregado) {
        const entregarBtn = document.createElement('button');
        entregarBtn.type = 'button';
        entregarBtn.className = 'btn btn-primary btn-sm btn-auto';
        entregarBtn.textContent = 'Entregar';
        entregarBtn.addEventListener('click', () => {
          openEntregarFolioModal({
            initialNumero: f.numeroFolioConsecutivo,
            onDelivered: async () => {
              await loadPendingFolios();
              await refreshEnRutaBadge();
            }
          });
        });
        actionsTd.appendChild(entregarBtn);
      }

      if (f.id && f.estado !== 'Cancelada') {
        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'btn btn-secondary btn-sm';
        cancelBtn.textContent = 'Cancelar';
        cancelBtn.addEventListener('click', () => {
          pendingCancelFolioId = f.id;
          document.getElementById('motivo-modal-subtitle').textContent = `Folio #${f.numeroFolioConsecutivo} (${f.tipoCanal})`;
          document.getElementById('folio-motivo-input').value = '';
          motivoModal.classList.remove('hidden');
        });
        actionsTd.appendChild(cancelBtn);
      }

      if (f.id && f.estado !== 'Cancelada') {
        if (f.requiereFactura) {
          const fBadge = document.createElement('span');
          fBadge.className = `factura-status-pill ${f.facturaEmitida ? 'is-done' : ''}`;
          fBadge.textContent = f.facturaEmitida ? 'Facturada' : 'Facturación solicitada';
          actionsTd.appendChild(fBadge);
        } else {
          const facBtn = document.createElement('button');
          facBtn.type = 'button';
          facBtn.className = 'btn btn-secondary btn-sm';
          facBtn.textContent = 'Facturar';
          facBtn.addEventListener('click', () => openSolicitarFacturaModal(f));
          actionsTd.appendChild(facBtn);
        }
      }

      const receiptBtn = document.createElement('button');
      receiptBtn.type = 'button';
      receiptBtn.className = 'btn btn-secondary btn-sm';
      receiptBtn.textContent = 'Ver / Reimprimir Recibo';
      receiptBtn.addEventListener('click', () => {
        openTicketPreviewModal({ ...f, cajera: session.nombre }, {
          onPrinted: () => refreshRecentTicketsBadge()
        });
      });
      actionsTd.appendChild(receiptBtn);

      tr.appendChild(actionsTd);
      foliosBody.appendChild(tr);
    }
  }

  document.getElementById('btn-close-motivo-modal')?.addEventListener('click', () => {
    motivoModal.classList.add('hidden');
  });

  document.getElementById('folio-motivo-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const motivo = document.getElementById('folio-motivo-input').value.trim();
    if (!motivo || !pendingCancelFolioId) return;
    const pinRes = await requestOperatorPin({
      titulo: 'NIP de Cajera para Cancelación',
      subtitulo: 'Ingresa el NIP de Cajera o Administrador para autorizar la cancelación.',
      allowedRoles: ['Cajera', 'Administrador', 'SuperAdmin']
    });
    if (!pinRes?.pin) return;
    try {
      await cancelarFolio(pendingCancelFolioId, motivo, pinRes.pin);
      motivoModal.classList.add('hidden');
      showToast('Folio cancelado y auditado', 'success');
      await loadPendingFolios();
      await refreshEnRutaBadge();
  void refreshMesasAbiertasBadge();
  await refreshProgramadosBadge();
  await refreshFacturasBadge();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Control de Anticipos, Saldos Pendientes y Liquidación en 1 toque
  const pendingBalancesBtn = document.getElementById('btn-pending-balances');
  const pendingBalancesModal = document.getElementById('pending-balances-modal');
  const pendingBalancesCloseBtn = document.getElementById('btn-close-pending-balances');
  const pendingBalancesSubtitle = document.getElementById('pending-balances-subtitle');
  const pendingBalancesList = document.getElementById('pending-balances-list');
  const clientDebtAlert = document.getElementById('client-debt-alert');

  let pendingBalancesState = { count: 0, totalPorCobrar: 0, folios: [] };

  function updateClientDebtAlert(cliente) {
    if (!clientDebtAlert) return;
    if (!cliente) {
      clientDebtAlert.innerHTML = '';
      clientDebtAlert.classList.add('hidden');
      return;
    }

    const match = (pendingBalancesState.folios || []).find((f) => {
      if (cliente.id > 0 && f.clienteId === cliente.id) return true;
      if (cliente.telefono && f.clienteTelefono && f.clienteTelefono === cliente.telefono) return true;
      if (cliente.nombre && f.clienteNombre && f.clienteNombre.toLowerCase() === cliente.nombre.toLowerCase()) return true;
      return false;
    });

    if (!match) {
      clientDebtAlert.innerHTML = '';
      clientDebtAlert.classList.add('hidden');
      return;
    }

    clientDebtAlert.innerHTML = '';
    const msg = document.createElement('span');
    msg.textContent = `⚠ Este cliente debe ${formatMxn(match.saldoPendiente)} de un anticipo previo (Folio #${match.numeroFolioConsecutivo})`;

    const quickBtn = document.createElement('button');
    quickBtn.type = 'button';
    quickBtn.className = 'btn btn-secondary btn-sm btn-auto';
    quickBtn.textContent = 'Liquidar ahora';
    quickBtn.addEventListener('click', openPendingBalancesModal);

    clientDebtAlert.append(msg, quickBtn);
    clientDebtAlert.classList.remove('hidden');
  }

  async function refreshPendingBalances() {
    if (!pendingBalancesBtn) return;
    if (!navigator.onLine) return;
    try {
      const data = await fetchPendientesCobro();
      pendingBalancesState = {
        count: Number(data?.count ?? 0),
        totalPorCobrar: Number(data?.totalPorCobrar ?? 0),
        folios: Array.isArray(data?.folios) ? data.folios : []
      };
    } catch {
      return;
    }

    const count = pendingBalancesState.count;
    const total = pendingBalancesState.totalPorCobrar;
    const unitLabel = count === 1 ? 'ticket' : 'tickets';
    pendingBalancesBtn.textContent = `Por Cobrar: ${count} ${unitLabel} (${formatMxn(total)})`;
    pendingBalancesBtn.classList.toggle('has-debt', count > 0);
  }

  // === SELECCIÓN MÚLTIPLE POR LONG-PRESS (500ms) ===
  const bulkSelectedFolios = new Map();
  let isBulkSelectMode = false;

  const bulkBarPanel = document.getElementById('bulk-bar-panel');
  const bulkCountPanel = document.getElementById('bulk-count-panel');
  const bulkBarModal = document.getElementById('bulk-bar-modal');
  const bulkCountModal = document.getElementById('bulk-count-modal');

  const bulkCancelModal = document.getElementById('bulk-cancel-modal');
  const bulkCancelMessage = document.getElementById('bulk-cancel-message');
  const bulkCancelFoliosWrap = document.getElementById('bulk-cancel-folios');
  const bulkCancelMotivoInput = document.getElementById('bulk-cancel-motivo');
  const btnExecBulkCancel = document.getElementById('btn-exec-bulk-cancel');

  const bulkLiquidateModal = document.getElementById('bulk-liquidate-modal');
  const bulkLiquidateTotalEl = document.getElementById('bulk-liquidate-total');
  const bulkLiquidateFoliosWrap = document.getElementById('bulk-liquidate-folios');
  const btnExecBulkLiquidate = document.getElementById('btn-exec-bulk-liquidate');

  function syncBulkSelectionUI() {
    const count = bulkSelectedFolios.size;
    if (count === 0) isBulkSelectMode = false;

    const showBar = isBulkSelectMode && count > 0;
    const label = `${count} ${count === 1 ? 'orden seleccionada' : 'órdenes seleccionadas'}`;
    if (bulkCountPanel) bulkCountPanel.textContent = label;
    if (bulkCountModal) bulkCountModal.textContent = label;
    bulkBarPanel?.classList.toggle('hidden', !showBar);
    bulkBarModal?.classList.toggle('hidden', !showBar);

    document.querySelectorAll('[data-bulk-folio-id]').forEach((el) => {
      const fid = Number(el.dataset.bulkFolioId);
      el.classList.toggle('is-bulk-selected', bulkSelectedFolios.has(fid));
    });
  }

  function exitBulkSelectionMode() {
    isBulkSelectMode = false;
    bulkSelectedFolios.clear();
    syncBulkSelectionUI();
  }

  function pruneBulkSelectedFolios(activeFolios = []) {
    const validById = new Map();
    for (const f of activeFolios) {
      if (f?.id && f.estado !== 'Cancelada' && f.estadoPago !== 'Pagado' && Number(f.saldoPendiente || 0) > 0) {
        validById.set(f.id, f);
      }
    }
    let changed = false;
    for (const fid of [...bulkSelectedFolios.keys()]) {
      if (!validById.has(fid)) {
        bulkSelectedFolios.delete(fid);
        changed = true;
      } else {
        bulkSelectedFolios.set(fid, validById.get(fid));
      }
    }
    if (changed || bulkSelectedFolios.size === 0) {
      syncBulkSelectionUI();
    }
  }

  function toggleBulkFolio(folio) {
    if (!folio?.id) return;
    if (bulkSelectedFolios.has(folio.id)) {
      bulkSelectedFolios.delete(folio.id);
    } else {
      bulkSelectedFolios.set(folio.id, folio);
    }
    syncBulkSelectionUI();
  }

  function attachLongPressSelectable(el, folio, baseClass) {
    if (!el || !folio?.id) return;
    el.dataset.bulkFolioId = String(folio.id);
    if (baseClass) el.classList.add(baseClass);
    if (bulkSelectedFolios.has(folio.id)) el.classList.add('is-bulk-selected');

    let pressTimer = null;
    let startX = 0;
    let startY = 0;
    let suppressNextClick = false;

    const cancelPress = () => {
      if (pressTimer) {
        clearTimeout(pressTimer);
        pressTimer = null;
      }
    };

    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    el.addEventListener('pointerdown', (e) => {
      if (e.button && e.button !== 0) return;
      if (e.target.closest('button, input, select, textarea, a')) return;
      startX = e.clientX;
      startY = e.clientY;
      suppressNextClick = false;
      cancelPress();
      pressTimer = setTimeout(() => {
        pressTimer = null;
        suppressNextClick = true;
        isBulkSelectMode = true;
        bulkSelectedFolios.set(folio.id, folio);
        syncBulkSelectionUI();
      }, 500);
    });

    el.addEventListener('pointermove', (e) => {
      if (!pressTimer) return;
      if (Math.abs(e.clientX - startX) > 10 || Math.abs(e.clientY - startY) > 10) {
        cancelPress();
      }
    });

    el.addEventListener('pointerup', cancelPress);
    el.addEventListener('pointercancel', cancelPress);

    el.addEventListener('click', (e) => {
      if (suppressNextClick) {
        suppressNextClick = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (!isBulkSelectMode) return;
      if (e.target.closest('button, input, select, textarea, a')) return;
      e.preventDefault();
      e.stopPropagation();
      toggleBulkFolio(folio);
    }, true);
  }

  function openBulkCancelModal() {
    const selected = [...bulkSelectedFolios.values()];
    if (!selected.length || !bulkCancelModal) return;
    if (bulkCancelMessage) {
      bulkCancelMessage.textContent = selected.length === 1
        ? '¿Estás seguro de que deseas cancelar la orden seleccionada?'
        : `¿Estás seguro de que deseas cancelar las ${selected.length} órdenes seleccionadas?`;
    }
    if (bulkCancelFoliosWrap) {
      bulkCancelFoliosWrap.innerHTML = '';
      for (const f of selected) {
        const chip = document.createElement('span');
        chip.className = 'bulk-folio-chip';
        chip.textContent = `Folio #${f.numeroFolioConsecutivo || f.id} · ${f.clienteNombre || 'Mostrador'} (${formatMxn(f.subtotal)})`;
        bulkCancelFoliosWrap.appendChild(chip);
      }
    }
    if (bulkCancelMotivoInput && !bulkCancelMotivoInput.value.trim()) {
      bulkCancelMotivoInput.value = 'Cancelación múltiple en caja';
    }
    if (!bulkCancelModal.open) bulkCancelModal.showModal();
  }

  function openBulkLiquidateModal() {
    if (!bulkLiquidateModal) return;
    const livePendingIds = new Set(
      (pendingBalancesState.folios || [])
        .filter((f) => f?.id && f.estado !== 'Cancelada' && f.estadoPago !== 'Pagado' && Number(f.saldoPendiente || 0) > 0)
        .map((f) => f.id)
    );
    const hasLivePendingSnapshot = (pendingBalancesState.folios || []).length > 0;
    const pendings = [];
    for (const [fid, f] of [...bulkSelectedFolios.entries()]) {
      const stillPending = f.estado !== 'Cancelada' && f.estadoPago !== 'Pagado' && Number(f.saldoPendiente || 0) > 0;
      const inLiveList = !hasLivePendingSnapshot || livePendingIds.has(fid);
      if (stillPending && inLiveList) {
        pendings.push(f);
      } else {
        bulkSelectedFolios.delete(fid);
      }
    }
    syncBulkSelectionUI();
    if (!pendings.length) {
      showToast('Los folios seleccionados ya fueron liquidados o no tienen saldo pendiente.', 'info');
      return;
    }
    const totalCash = pendings.reduce((acc, f) => acc + Number(f.saldoPendiente || 0), 0);
    if (bulkLiquidateTotalEl) bulkLiquidateTotalEl.textContent = formatMxn(totalCash);
    if (bulkLiquidateFoliosWrap) {
      bulkLiquidateFoliosWrap.innerHTML = '';
      for (const f of pendings) {
        const chip = document.createElement('span');
        chip.className = 'bulk-folio-chip';
        chip.textContent = `Folio #${f.numeroFolioConsecutivo || f.id} · ${f.clienteNombre || 'Mostrador'} (${formatMxn(f.saldoPendiente)})`;
        bulkLiquidateFoliosWrap.appendChild(chip);
      }
    }
    if (!bulkLiquidateModal.open) bulkLiquidateModal.showModal();
  }

  document.getElementById('btn-bulk-exit-panel')?.addEventListener('click', exitBulkSelectionMode);
  document.getElementById('btn-bulk-exit-modal')?.addEventListener('click', exitBulkSelectionMode);
  document.getElementById('btn-bulk-cancel-panel')?.addEventListener('click', openBulkCancelModal);
  document.getElementById('btn-bulk-cancel-modal')?.addEventListener('click', openBulkCancelModal);
  document.getElementById('btn-bulk-liquidate-panel')?.addEventListener('click', openBulkLiquidateModal);
  document.getElementById('btn-bulk-liquidate-modal')?.addEventListener('click', openBulkLiquidateModal);

  document.getElementById('btn-close-bulk-cancel-modal')?.addEventListener('click', () => bulkCancelModal?.close());
  document.getElementById('btn-abort-bulk-cancel')?.addEventListener('click', () => bulkCancelModal?.close());
  bulkCancelModal?.addEventListener('click', (e) => { if (e.target === bulkCancelModal) bulkCancelModal.close(); });

  document.getElementById('btn-close-bulk-liquidate-modal')?.addEventListener('click', () => bulkLiquidateModal?.close());
  document.getElementById('btn-abort-bulk-liquidate')?.addEventListener('click', () => bulkLiquidateModal?.close());
  bulkLiquidateModal?.addEventListener('click', (e) => { if (e.target === bulkLiquidateModal) bulkLiquidateModal.close(); });

  btnExecBulkCancel?.addEventListener('click', async () => {
    const selected = [...bulkSelectedFolios.values()];
    if (!selected.length) return;
    const motivo = (bulkCancelMotivoInput?.value || '').trim() || 'Cancelación múltiple en caja';
    const pinRes = await requestOperatorPin({
      titulo: 'NIP de Cajera para Cancelación',
      subtitulo: `Ingresa el NIP de Cajera o Administrador para cancelar ${selected.length} orden(es).`,
      allowedRoles: ['Cajera', 'Administrador', 'SuperAdmin']
    });
    if (!pinRes?.pin) return;
    btnExecBulkCancel.disabled = true;
    let okCount = 0;
    let failCount = 0;
    try {
      for (const f of selected) {
        try {
          await cancelarFolio(f.id, motivo, pinRes.pin);
          okCount++;
        } catch {
          failCount++;
        }
      }
      bulkCancelModal?.close();
      exitBulkSelectionMode();
      await refreshFoliosTable();
      await refreshPendingBalances();
      renderPendingBalancesModal();
      if (pendingBalancesModal?.open && !(pendingBalancesState.folios || []).length) {
        pendingBalancesModal.close();
      }
      await refreshEnRutaBadge();
  void refreshMesasAbiertasBadge();
  await refreshProgramadosBadge();
  await refreshFacturasBadge();
      if (failCount === 0) {
        showToast(`${okCount} orden(es) cancelada(s) correctamente.`, 'success');
      } else {
        showToast(`Canceladas: ${okCount} · Con error: ${failCount}.`, 'error');
      }
    } finally {
      btnExecBulkCancel.disabled = false;
    }
  });

  btnExecBulkLiquidate?.addEventListener('click', async () => {
    const pendings = [...bulkSelectedFolios.values()].filter((f) => Number(f.saldoPendiente || 0) > 0);
    if (!pendings.length) return;
    btnExecBulkLiquidate.disabled = true;
    try {
      const okTurno = await ensureTurnoAbiertoOrPrompt();
      if (!okTurno) return;
      const res = await liquidarFoliosLote({
        folioIds: pendings.map((f) => f.id),
        metodoPago: 'Efectivo',
        clientRequestId: createLocalUuid(),
        motivo: 'Liquidación múltiple en efectivo'
      });
      bulkLiquidateModal?.close();
      exitBulkSelectionMode();
      await refreshPendingBalances();
      renderPendingBalancesModal();
      if (pendingBalancesModal?.open && !(pendingBalancesState.folios || []).length) {
        pendingBalancesModal.close();
      }
      await refreshFoliosTable();
      await refreshEnRutaBadge();
  void refreshMesasAbiertasBadge();
      await refreshProgramadosBadge();
      await refreshFacturasBadge();
      const count = res?.liquidadasCount ?? pendings.length;
      showToast(`${count} orden(es) liquidada(s) en Efectivo de forma atómica.`, 'success');
      await printOrPreviewRepartoLiquidacion(
        pendings.map((f) => ({
          id: f.id,
          numeroFolioConsecutivo: f.numeroFolioConsecutivo,
          clienteNombre: f.clienteNombre || f.nombreClienteOrden || 'Domicilio',
          monto: Number(f.saldoPendiente || f.total || 0)
        })),
        'Efectivo'
      );
    } catch (err) {
      if (err?.status === 409 && err?.payload?.code === 'TURNO_NO_ABIERTO') {
        showToast(err.message || 'Debes realizar el arqueo inicial de caja antes de cobrar.', 'error');
        bulkLiquidateModal?.close();
        openMandatoryAperturaModal(getTurnoActualCache());
        return;
      }
      if (err?.status === 409) {
        bulkLiquidateModal?.close();
        exitBulkSelectionMode();
        await refreshPendingBalances();
        renderPendingBalancesModal();
      }
      showToast(err.message || 'No se pudo completar la liquidación en lote.', 'error');
    } finally {
      btnExecBulkLiquidate.disabled = false;
    }
  });

  pendingBalancesModal?.addEventListener('close', exitBulkSelectionMode);

  // === MODAL CONFIRMAR / CAMBIAR / DIVIDIR MÉTODO DE PAGO ===
  const cpmModal = document.getElementById('confirm-pay-method-modal');
  const cpmSubtitle = document.getElementById('cpm-subtitle');
  const cpmTotalAmount = document.getElementById('cpm-total-amount');
  const cpmCurrentBadge = document.getElementById('cpm-current-method-badge');
  const btnCpmTabConfirm = document.getElementById('btn-cpm-tab-confirm');
  const btnCpmTabChange = document.getElementById('btn-cpm-tab-change');
  const btnCpmTabMixto = document.getElementById('btn-cpm-tab-mixto');
  const cpmPanelConfirm = document.getElementById('cpm-panel-confirm');
  const cpmPanelChange = document.getElementById('cpm-panel-change');
  const cpmPanelMixto = document.getElementById('cpm-panel-mixto');
  const cpmConfirmDesc = document.getElementById('cpm-confirm-desc');
  const cpmConfirmCashBox = document.getElementById('cpm-confirm-cash-box');
  const cpmConfirmCashInput = document.getElementById('cpm-confirm-cash-input');
  const cpmConfirmChangeText = document.getElementById('cpm-confirm-change-text');
  const cpmChangeCashBox = document.getElementById('cpm-change-cash-box');
  const cpmChangeCashInput = document.getElementById('cpm-change-cash-input');
  const cpmChangeChangeText = document.getElementById('cpm-change-change-text');
  const cpmMixtoM1 = document.getElementById('cpm-mixto-m1');
  const cpmMixtoA1 = document.getElementById('cpm-mixto-a1');
  const cpmMixtoM2 = document.getElementById('cpm-mixto-m2');
  const cpmMixtoA2 = document.getElementById('cpm-mixto-a2');
  const cpmMixtoStatus = document.getElementById('cpm-mixto-status');
  const btnExecCpmModal = document.getElementById('btn-exec-cpm-modal');

  let cpmFolio = null;
  let cpmMode = 'confirm'; // 'confirm' | 'change' | 'mixto'
  let cpmChangedMethod = 'Efectivo';

  function normalizeMethodOption(raw) {
    const up = String(raw || '').trim().toLowerCase();
    if (up === 'tarjeta') return 'Tarjeta';
    if (up === 'transferencia') return 'Transferencia';
    return 'Efectivo';
  }

  function syncCpmMixtoMethod2Options() {
    if (!cpmMixtoM1 || !cpmMixtoM2) return;
    const m1 = cpmMixtoM1.value;
    const prevM2 = cpmMixtoM2.value;
    const allowed = ['Efectivo', 'Tarjeta', 'Transferencia'].filter((m) => m !== m1);
    cpmMixtoM2.innerHTML = '';
    for (const m of allowed) {
      const opt = document.createElement('option');
      opt.value = m;
      opt.textContent = m;
      cpmMixtoM2.appendChild(opt);
    }
    cpmMixtoM2.value = allowed.includes(prevM2) ? prevM2 : allowed[0];
  }

  function updateCpmCashDisplay(inputEl, textEl, due) {
    if (!textEl) return;
    const raw = (inputEl?.value || '').trim();
    if (!raw) {
      textEl.textContent = `Pago exacto: ${formatMxn(due)}`;
      return;
    }
    const rec = Number(raw);
    if (!Number.isFinite(rec) || rec < due) {
      textEl.textContent = `Falta cubrir ${formatMxn(Math.max(0, due - (Number.isFinite(rec) ? rec : 0)))}`;
      return;
    }
    textEl.textContent = `Cambio a entregar: ${formatMxn(rec - due)}`;
  }

  function updateCpmMixtoStatus() {
    if (!cpmFolio || !cpmMixtoStatus) return false;
    const due = Number(cpmFolio.saldoPendiente || 0);
    const a1 = Number(cpmMixtoA1?.value || 0);
    const a2 = Number(cpmMixtoA2?.value || 0);
    const sum = Number((a1 + a2).toFixed(2));
    const diff = Number((due - sum).toFixed(2));
    const valid = a1 > 0 && a2 > 0 && Math.abs(diff) <= 0.01 && cpmMixtoM1?.value !== cpmMixtoM2?.value;
    cpmMixtoStatus.classList.toggle('is-valid', valid);
    cpmMixtoStatus.classList.toggle('is-error', !valid);
    if (valid) {
      cpmMixtoStatus.textContent = `✓ Pago mixto completo: ${cpmMixtoM1.value} ${formatMxn(a1)} + ${cpmMixtoM2.value} ${formatMxn(a2)} = ${formatMxn(due)}`;
    } else if (diff > 0.01) {
      cpmMixtoStatus.textContent = `Faltan ${formatMxn(diff)} para cubrir el total (${formatMxn(due)})`;
    } else if (diff < -0.01) {
      cpmMixtoStatus.textContent = `Excede por ${formatMxn(Math.abs(diff))} el total (${formatMxn(due)})`;
    } else {
      cpmMixtoStatus.textContent = 'Captura montos mayores a $0.00 en ambas formas de pago.';
    }
    return valid;
  }

  function setCpmMode(mode) {
    cpmMode = mode;
    btnCpmTabConfirm?.classList.toggle('active', mode === 'confirm');
    btnCpmTabChange?.classList.toggle('active', mode === 'change');
    btnCpmTabMixto?.classList.toggle('active', mode === 'mixto');
    cpmPanelConfirm?.classList.toggle('hidden', mode !== 'confirm');
    cpmPanelChange?.classList.toggle('hidden', mode !== 'change');
    cpmPanelMixto?.classList.toggle('hidden', mode !== 'mixto');
  }

  function openConfirmPayMethodModal(folio) {
    if (!folio || !cpmModal) return;
    cpmFolio = folio;
    const due = Number(folio.saldoPendiente || folio.subtotal || 0);
    const currentMethod = normalizeMethodOption(folio.metodoPago);

    if (cpmSubtitle) {
      cpmSubtitle.textContent = `Folio #${folio.numeroFolioConsecutivo || folio.id} · ${folio.clienteNombre || 'Cliente mostrador'}`;
    }
    if (cpmTotalAmount) cpmTotalAmount.textContent = formatMxn(due);
    if (cpmCurrentBadge) cpmCurrentBadge.textContent = currentMethod;
    if (cpmConfirmDesc) {
      cpmConfirmDesc.textContent = `¿Confirmar que el folio se liquidará con ${currentMethod} por ${formatMxn(due)}?`;
    }
    if (cpmConfirmCashBox) cpmConfirmCashBox.classList.toggle('hidden', currentMethod !== 'Efectivo');
    if (cpmConfirmCashInput) cpmConfirmCashInput.value = '';
    updateCpmCashDisplay(cpmConfirmCashInput, cpmConfirmChangeText, due);

    cpmChangedMethod = currentMethod;
    cpmModal.querySelectorAll('.cpm-method-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.method === cpmChangedMethod);
    });
    if (cpmChangeCashBox) cpmChangeCashBox.classList.toggle('hidden', cpmChangedMethod !== 'Efectivo');
    if (cpmChangeCashInput) cpmChangeCashInput.value = '';
    updateCpmCashDisplay(cpmChangeCashInput, cpmChangeChangeText, due);

    if (cpmMixtoM1) cpmMixtoM1.value = currentMethod;
    syncCpmMixtoMethod2Options();
    const half = Number((due / 2).toFixed(2));
    if (cpmMixtoA1) cpmMixtoA1.value = half.toFixed(2);
    if (cpmMixtoA2) cpmMixtoA2.value = (due - half).toFixed(2);
    updateCpmMixtoStatus();

    setCpmMode('confirm');
    if (!cpmModal.open) cpmModal.showModal();
  }

  btnCpmTabConfirm?.addEventListener('click', () => setCpmMode('confirm'));
  btnCpmTabChange?.addEventListener('click', () => setCpmMode('change'));
  btnCpmTabMixto?.addEventListener('click', () => setCpmMode('mixto'));

  cpmConfirmCashInput?.addEventListener('input', () => {
    if (cpmFolio) updateCpmCashDisplay(cpmConfirmCashInput, cpmConfirmChangeText, Number(cpmFolio.saldoPendiente || 0));
  });
  cpmChangeCashInput?.addEventListener('input', () => {
    if (cpmFolio) updateCpmCashDisplay(cpmChangeCashInput, cpmChangeChangeText, Number(cpmFolio.saldoPendiente || 0));
  });

  cpmModal?.querySelectorAll('.cpm-method-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      cpmChangedMethod = btn.dataset.method || 'Efectivo';
      cpmModal.querySelectorAll('.cpm-method-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.method === cpmChangedMethod);
      });
      if (cpmChangeCashBox) cpmChangeCashBox.classList.toggle('hidden', cpmChangedMethod !== 'Efectivo');
    });
  });

  cpmMixtoM1?.addEventListener('change', () => {
    syncCpmMixtoMethod2Options();
    updateCpmMixtoStatus();
  });
  cpmMixtoM2?.addEventListener('change', updateCpmMixtoStatus);

  cpmMixtoA1?.addEventListener('input', () => {
    if (!cpmFolio) return;
    const due = Number(cpmFolio.saldoPendiente || 0);
    const a1 = Math.max(0, Math.min(due, Number(cpmMixtoA1.value || 0)));
    if (cpmMixtoA2) cpmMixtoA2.value = Math.max(0, due - a1).toFixed(2);
    updateCpmMixtoStatus();
  });
  cpmMixtoA2?.addEventListener('input', updateCpmMixtoStatus);

  document.getElementById('btn-close-cpm-modal')?.addEventListener('click', () => cpmModal?.close());
  document.getElementById('btn-cancel-cpm-modal')?.addEventListener('click', () => cpmModal?.close());
  cpmModal?.addEventListener('click', (e) => { if (e.target === cpmModal) cpmModal.close(); });

  btnExecCpmModal?.addEventListener('click', async () => {
    if (!cpmFolio) return;
    const due = Number(cpmFolio.saldoPendiente || cpmFolio.subtotal || 0);
    let payload;

    if (cpmMode === 'confirm' || cpmMode === 'change') {
      const chosenMethod = cpmMode === 'confirm' ? normalizeMethodOption(cpmFolio.metodoPago) : cpmChangedMethod;
      const cashInput = cpmMode === 'confirm' ? cpmConfirmCashInput : cpmChangeCashInput;
      const rawCash = (cashInput?.value || '').trim();
      let recibido = null;
      let cambio = null;
      if (chosenMethod === 'Efectivo' && rawCash !== '') {
        recibido = Number(rawCash);
        if (!Number.isFinite(recibido) || recibido < due) {
          showToast(`El efectivo recibido debe ser igual o mayor a ${formatMxn(due)}.`, 'error');
          cashInput?.focus();
          return;
        }
        cambio = Number((recibido - due).toFixed(2));
      } else if (chosenMethod === 'Efectivo') {
        recibido = due;
        cambio = 0;
      }
      payload = {
        metodoPago: chosenMethod,
        efectivoRecibido: recibido,
        cambio,
        motivo: cpmMode === 'confirm' ? `Confirmación de pago (${chosenMethod})` : `Cambio de método a ${chosenMethod}`
      };
    } else {
      if (!updateCpmMixtoStatus()) {
        showToast('Verifica que los dos montos sumen exactamente el total y los métodos sean distintos.', 'error');
        return;
      }
      const m1 = cpmMixtoM1.value;
      const m2 = cpmMixtoM2.value;
      const a1 = Number(cpmMixtoA1.value);
      const a2 = Number(cpmMixtoA2.value);
      payload = {
        metodoPago: `${m1} / ${m2}`,
        motivo: `Pago mixto (${m1} ${formatMxn(a1)} + ${m2} ${formatMxn(a2)})`,
        pagos: [
          { metodoPago: m1, monto: a1, montoRecibido: m1 === 'Efectivo' ? a1 : null, cambio: m1 === 'Efectivo' ? 0 : null },
          { metodoPago: m2, monto: a2, montoRecibido: m2 === 'Efectivo' ? a2 : null, cambio: m2 === 'Efectivo' ? 0 : null }
        ]
      };
    }

    const operatorPin = await requestOperatorPin({
      titulo: 'Confirma tu PIN (6 a 8 dígitos)',
      subtitulo: 'Ingresa el NIP de Cajera o Administrador para registrar la liquidación',
      allowedRoles: ['Cajera', 'Administrador', 'SuperAdmin']
    });
    if (!operatorPin) {
      showToast('Confirmación de PIN cancelada.', 'info');
      return;
    }
    if (operatorPin.offlineEmergencyFallback) {
      showToast('Validación offline de emergencia con sesión activa.', 'info');
    }

    btnExecCpmModal.disabled = true;
    try {
      const okTurno = await ensureTurnoAbiertoOrPrompt();
      if (!okTurno) return;
      const updated = await liquidarFolio(cpmFolio.id, {
        ...payload,
        usuarioRecibeId: operatorPin.usuarioId,
        pin: operatorPin.pin,
        rowVersion: cpmFolio.rowVersion ?? null
      });
      cpmModal?.close();
      await refreshPendingBalances();
      renderPendingBalancesModal();
      await refreshFoliosTable();
      await refreshEnRutaBadge();
  void refreshMesasAbiertasBadge();
      await refreshProgramadosBadge();
  await refreshFacturasBadge();
      if (!panelProgramados?.classList.contains('hidden')) {
        await loadProgramadosPendientes();
      }
      showToast(`Folio #${updated.numeroFolioConsecutivo} marcado como Pagado.`, 'success');
      if (updated) {
        const wasEnRuta = String(cpmFolio?.estado || '').toLowerCase() === 'enruta' ||
          String(cpmFolio?.tipoCanal || cpmFolio?.canal || '').toLowerCase() === 'domicilio';
        if (wasEnRuta) {
          await printOrPreviewRepartoLiquidacion([{
            id: updated.id,
            numeroFolioConsecutivo: updated.numeroFolioConsecutivo,
            clienteNombre: updated.nombreClienteOrden || updated.clienteNombre || cpmFolio?.clienteNombre || 'Domicilio',
            monto: Number(cpmFolio?.saldoPendiente || updated.total || 0)
          }], updated.metodoPagoLiquidacion || updated.metodoPago || 'Efectivo');
        } else {
          openTicketPreviewModal({ ...updated, cajera: session.nombre }, {
            onPrinted: () => refreshRecentTicketsBadge()
          });
        }
      }
    } catch (err) {
      if (err?.status === 409 && err?.payload?.code === 'FOLIO_MODIFICADO') {
        showToast('La orden fue modificada desde otra terminal. Recargando datos actuales...', 'error');
        cpmModal?.close();
        await refreshPendingBalances();
        renderPendingBalancesModal();
        await refreshFoliosTable();
        if (!panelProgramados?.classList.contains('hidden')) {
          await loadProgramadosPendientes();
        }
      } else {
        showToast(err?.message || 'No se pudo liquidar el folio.', 'error');
      }
    } finally {
      btnExecCpmModal.disabled = false;
    }
  });

  function renderPendingBalancesModal() {
    if (!pendingBalancesList) return;
    pendingBalancesList.innerHTML = '';
    const folios = pendingBalancesState.folios || [];
    pruneBulkSelectedFolios(folios);
    if (pendingBalancesSubtitle) {
      pendingBalancesSubtitle.textContent = `${folios.length} pedido(s) · Total por cobrar: ${formatMxn(pendingBalancesState.totalPorCobrar)}`;
    }

    if (!folios.length) {
      const empty = document.createElement('p');
      empty.className = 'card-subtitle';
      empty.textContent = 'No hay saldos pendientes por cobrar en este momento.';
      pendingBalancesList.appendChild(empty);
      return;
    }

    for (const f of folios) {
      const card = document.createElement('div');
      card.className = 'pending-balance-card is-selectable';
      const isDomicilio = f.casoOperativo === 'Domicilio' || f.tipoCanal === 'Domicilio';

      const head = document.createElement('div');
      head.className = 'pending-balance-head';
      const titleWrap = document.createElement('span');
      const chk = document.createElement('span');
      chk.className = 'bulk-select-indicator';
      chk.textContent = '✓';
      titleWrap.append(chk, document.createTextNode(`Folio #${f.numeroFolioConsecutivo} · ${f.clienteNombre || 'Cliente mostrador'} `));
      if (isDomicilio) {
        const domBadge = document.createElement('span');
        domBadge.className = 'badge badge-pending';
        domBadge.textContent = 'Domicilio / Repartidor';
        titleWrap.appendChild(domBadge);
      }
      if (f.id && f.estado !== 'Cancelada') {
        attachLongPressSelectable(card, f, 'pending-balance-card');
      }
      const dateSpan = document.createElement('span');
      dateSpan.className = 'pending-balance-meta';
      dateSpan.textContent = new Date(f.fechaCreacion).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' });
      head.append(titleWrap, dateSpan);

      const meta = document.createElement('div');
      meta.className = 'pending-balance-meta';
      const itemsSummary = (f.detalles || [])
        .map((d) => `${d.cantidad}x ${d.descripcionLibre || d.productoNombre || 'Producto'}`)
        .join(', ');
      const domVueltoInfo = isDomicilio && f.pagoConEfectivo != null
        ? ` · Paga con: ${formatMxn(f.pagoConEfectivo)} · Vuelto: ${formatMxn(f.vueltoDomicilio || 0)}`
        : '';
      meta.textContent = `${f.clienteTelefono ? `Tel: ${f.clienteTelefono} · ` : ''}${itemsSummary || 'Sin detalle'}${domVueltoInfo}`;

      const amounts = document.createElement('div');
      amounts.className = 'pending-balance-amounts';
      amounts.innerHTML = `
        <span>Total: <strong>${formatMxn(f.subtotal)}</strong></span>
        <span>Anticipo: <strong>${formatMxn(f.anticipo)}</strong></span>
        <span class="pending-balance-due">Saldo a cobrar: ${formatMxn(f.saldoPendiente)}</span>
      `;

      const liqBtn = document.createElement('button');
      liqBtn.type = 'button';
      liqBtn.className = 'btn btn-primary btn-sm btn-auto';
      liqBtn.textContent = 'Confirmar método de pago';
      liqBtn.addEventListener('click', () => {
        openConfirmPayMethodModal(f);
      });

      const inlinePanel = document.createElement('div');
      inlinePanel.className = 'liquidate-inline-panel hidden';

      const methodSelect = document.createElement('select');
      methodSelect.className = 'input-compact';
      for (const m of ['Efectivo', 'Tarjeta', 'Transferencia']) {
        const opt = document.createElement('option');
        opt.value = m;
        opt.textContent = m;
        methodSelect.appendChild(opt);
      }

      const cashRow = document.createElement('div');
      cashRow.className = 'stack-sm';

      const cashLabel = document.createElement('label');
      cashLabel.className = 'pending-balance-meta';
      cashLabel.textContent = 'Efectivo recibido ($)';

      const cashInput = document.createElement('input');
      cashInput.type = 'number';
      cashInput.setAttribute('inputmode', 'decimal');
      cashInput.step = '0.01';
      cashInput.min = '0';
      cashInput.className = 'input-compact';
      cashInput.placeholder = `Mín. ${Number(f.saldoPendiente).toFixed(2)}`;

      const quickRow = document.createElement('div');
      quickRow.className = 'liquidate-quick-cash';
      const quickOptions = [
        { label: 'Exacto', value: Number(f.saldoPendiente) },
        { label: '$50', value: 50 },
        { label: '$100', value: 100 },
        { label: '$200', value: 200 },
        { label: '$500', value: 500 }
      ];
      for (const q of quickOptions) {
        const qb = document.createElement('button');
        qb.type = 'button';
        qb.className = 'liquidate-quick-btn';
        qb.textContent = q.label;
        qb.addEventListener('click', () => {
          cashInput.value = q.value.toFixed(2);
          updateCashState();
        });
        quickRow.appendChild(qb);
      }

      const changeBox = document.createElement('div');
      changeBox.className = 'liquidate-change-box is-short';
      changeBox.textContent = `Falta por recibir: ${formatMxn(f.saldoPendiente)}`;

      cashRow.append(cashLabel, cashInput, quickRow, changeBox);

      const transferRow = document.createElement('div');
      transferRow.className = 'stack-sm hidden';
      let liqSelectedBanco = bancosCatalog[0] || 'BBVA';
      const liqBankChips = document.createElement('div');
      liqBankChips.className = 'bank-chips-grid';
      const liqOtherInput = document.createElement('input');
      liqOtherInput.type = 'text';
      liqOtherInput.className = 'input-compact hidden';
      liqOtherInput.placeholder = 'Escribe el nombre del banco (ej. HSBC, Scotiabank)...';
      liqOtherInput.maxLength = 60;
      liqOtherInput.autocomplete = 'off';
      renderBankChips(liqBankChips, liqSelectedBanco, liqOtherInput, (val) => {
        liqSelectedBanco = val;
      });
      const refInput = document.createElement('input');
      refInput.type = 'text';
      refInput.setAttribute('autocapitalize', 'characters');
      refInput.className = 'input-compact';
      refInput.placeholder = 'Referencia / Rastreo *';
      transferRow.append(liqBankChips, liqOtherInput, refInput);

      const confirmLiqBtn = document.createElement('button');
      confirmLiqBtn.type = 'button';
      confirmLiqBtn.className = 'btn btn-primary btn-sm';
      confirmLiqBtn.textContent = `Confirmar Cobro (${formatMxn(f.saldoPendiente)})`;
      confirmLiqBtn.disabled = true;

      function updateCashState() {
        const due = Number(f.saldoPendiente);
        const isCash = methodSelect.value === 'Efectivo';
        if (!isCash) {
          confirmLiqBtn.disabled = false;
          return;
        }
        const rec = Number(cashInput.value) || 0;
        if (rec >= due) {
          const change = rec - due;
          changeBox.className = 'liquidate-change-box is-ready';
          changeBox.textContent = `Cambio a entregar: ${formatMxn(change)}`;
          confirmLiqBtn.disabled = false;
        } else {
          const missing = due - rec;
          changeBox.className = 'liquidate-change-box is-short';
          changeBox.textContent = `Falta por recibir: ${formatMxn(missing)}`;
          confirmLiqBtn.disabled = true;
        }
      }

      cashInput.addEventListener('input', updateCashState);

      methodSelect.addEventListener('change', () => {
        const m = methodSelect.value;
        cashRow.classList.toggle('hidden', m !== 'Efectivo');
        transferRow.classList.toggle('hidden', m !== 'Transferencia');
        updateCashState();
      });

      liqBtn.addEventListener('click', () => {
        inlinePanel.classList.toggle('hidden');
        if (!inlinePanel.classList.contains('hidden')) {
          updateCashState();
          if (methodSelect.value === 'Efectivo') cashInput.focus();
        }
      });

      confirmLiqBtn.addEventListener('click', async () => {
        const metodo = methodSelect.value;
        let banco = liqSelectedBanco;
        const referencia = refInput.value.trim();
        const due = Number(f.saldoPendiente);
        const recibido = metodo === 'Efectivo' ? (Number(cashInput.value) || 0) : due;

        if (metodo === 'Efectivo' && recibido < due) {
          showToast('El efectivo recibido es menor al saldo pendiente.', 'error');
          return;
        }
        if (metodo === 'Transferencia') {
          if (liqSelectedBanco === 'Otro') {
            const customBank = rememberBankLocally(liqOtherInput.value);
            if (!customBank) {
              showToast('Ingresa el nombre del banco.', 'error');
              liqOtherInput.focus();
              return;
            }
            banco = customBank;
            renderPosBankChips();
          }
          if (referencia.length < 4) {
            showToast('Ingresa la referencia de transferencia (mín. 4 caracteres).', 'error');
            refInput.focus();
            return;
          }
        }

        confirmLiqBtn.disabled = true;
        try {
          const okTurno = await ensureTurnoAbiertoOrPrompt();
          if (!okTurno) return;
          await liquidarFolio(f.id, {
            metodoPago: metodo,
            banco: metodo === 'Transferencia' ? banco : null,
            referencia: metodo === 'Transferencia' ? referencia : null,
            motivo: 'Liquidación de saldo pendiente en Caja POS'
          });
          await refreshPendingBalances();
          await loadPendingFolios();
          await refreshEnRutaBadge();
  void refreshMesasAbiertasBadge();
  await refreshProgramadosBadge();
  await refreshFacturasBadge();

          const cambio = Math.max(0, recibido - due);
          renderLiquidatedConfirmation({
            folioNum: f.numeroFolioConsecutivo,
            saldoCobrado: due,
            metodo,
            efectivoRecibido: recibido,
            cambio
          });
        } catch (err) {
          confirmLiqBtn.disabled = false;
          showToast(err.message || 'No se pudo liquidar el saldo.', 'error');
        }
      });

      inlinePanel.append(methodSelect, cashRow, transferRow, confirmLiqBtn);
      card.append(head, meta, amounts, liqBtn, inlinePanel);
      pendingBalancesList.appendChild(card);
    }
  }

  function renderLiquidatedConfirmation({ folioNum, saldoCobrado, metodo, efectivoRecibido, cambio }) {
    if (!pendingBalancesList) return;
    if (pendingBalancesSubtitle) {
      pendingBalancesSubtitle.textContent = `Folio #${folioNum}`;
    }

    pendingBalancesList.innerHTML = '';
    const receipt = document.createElement('div');
    receipt.className = 'liquidated-receipt-card';

    const title = document.createElement('h4');
    title.className = 'liquidated-receipt-title';
    title.textContent = `Saldo Liquidado · Folio #${folioNum}`;

    const rows = document.createElement('div');
    rows.className = 'liquidated-receipt-rows';
    rows.innerHTML = `
      <p><span>Saldo cobrado:</span> <strong>${formatMxn(saldoCobrado)}</strong></p>
      <p><span>Método:</span> <strong>${metodo}</strong></p>
      ${metodo === 'Efectivo' ? `<p><span>Efectivo recibido:</span> <strong>${formatMxn(efectivoRecibido)}</strong></p>` : ''}
    `;

    receipt.append(title, rows);

    if (metodo === 'Efectivo') {
      const changeEl = document.createElement('div');
      changeEl.className = 'liquidated-receipt-change';
      changeEl.textContent = `Cambio a entregar: ${formatMxn(cambio)}`;
      receipt.appendChild(changeEl);
    }

    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.className = 'btn btn-primary';
    doneBtn.textContent = 'Listo / Cerrar';
    doneBtn.addEventListener('click', () => {
      if (typeof pendingBalancesModal?.close === 'function') {
        pendingBalancesModal.close();
      } else {
        pendingBalancesModal?.removeAttribute('open');
      }
    });

    receipt.appendChild(doneBtn);
    pendingBalancesList.appendChild(receipt);
  }

  async function openPendingBalancesModal() {
    await refreshPendingBalances();
    renderPendingBalancesModal();
    if (typeof pendingBalancesModal?.showModal === 'function') {
      pendingBalancesModal.showModal();
    } else {
      pendingBalancesModal?.setAttribute('open', '');
    }
  }

  pendingBalancesBtn?.addEventListener('click', openPendingBalancesModal);
  pendingBalancesCloseBtn?.addEventListener('click', () => {
    if (typeof pendingBalancesModal?.close === 'function') {
      pendingBalancesModal.close();
    } else {
      pendingBalancesModal?.removeAttribute('open');
    }
  });

  function showPosPanel(targetPanel, activeTab) {
    for (const p of [panelVenta, panelPendientes, panelProgramados, panelFacturas, panelCortes, panelSoporte]) {
      p?.classList.toggle('hidden', p !== targetPanel);
    }
    for (const t of [tabVenta, tabPendientes, tabProgramados, tabFacturas, tabCortes, tabSoporte]) {
      t?.classList.toggle('active', t === activeTab);
    }
    mobileCartBar?.classList.toggle('hidden', targetPanel !== panelVenta);
  }

  tabVenta.addEventListener('click', async () => {
    showPosPanel(panelVenta, tabVenta);
    await refreshTurnoActualState(true);
  });
  tabPendientes.addEventListener('click', async () => {
    showPosPanel(panelPendientes, tabPendientes);
    await loadPendingFolios();
  });
  tabProgramados?.addEventListener('click', async () => {
    showPosPanel(panelProgramados, tabProgramados);
    await loadProgramadosPendientes();
  });
  tabFacturas?.addEventListener('click', async () => {
    showPosPanel(panelFacturas, tabFacturas);
    await loadFacturasPendientes();
  });
  tabCortes?.addEventListener('click', async () => {
    showPosPanel(panelCortes, tabCortes);
    await mountPosCortesPanel(panelCortes);
  });
  tabSoporte?.addEventListener('click', async () => {
    showPosPanel(panelSoporte, tabSoporte);
    await mountSoporteView(panelSoporte, false);
  });

  document.getElementById('btn-refresh-folios')?.addEventListener('click', loadPendingFolios);
  document.getElementById('btn-refresh-programados')?.addEventListener('click', loadProgramadosPendientes);

  async function refreshFoliosTable() {
    await loadPendingFolios();
  }

  const { openSolicitarFacturaModal, loadFacturasPendientes, refreshFacturasBadge } = createFoliosBoards({
    clientes, fetchClientes, formatMxn, showToast, solicitarFacturaFolio,
    fetchFacturasPendientes, marcarFacturaEmitidaFolio, badgeFacturasEl,
    refreshFoliosTable, panelFacturas
  });
  document.getElementById('btn-refresh-facturas')?.addEventListener('click', loadFacturasPendientes);
  const { openPastelEventoModal } = createPastelEventoModal({
    productos, clientes, session, formatMxn, showToast, createLocalUuid,
    splitAddressAndCruces, normalizeSearchText, fetchClientes, createCliente,
    updateCliente, createFolio, refreshProgramadosBadge, refreshFacturasBadge,
    loadProgramadosPendientes, openTicketPreviewModal, refreshRecentTicketsBadge, panelProgramados
  });
  // === PEDIDOS PENDIENTES (PROGRAMADOS) ===
  const programadosListEl = document.getElementById('pos-programados-list');
  const darAnticipoModal = document.getElementById('dar-anticipo-modal');
  const daSubtitle = document.getElementById('da-subtitle');
  const daSaldoActual = document.getElementById('da-saldo-actual');
  const daTotalAbonado = document.getElementById('da-total-abonado');
  const daMontoInput = document.getElementById('da-monto-input');
  const daNuevoSaldoHint = document.getElementById('da-nuevo-saldo-hint');
  const btnExecDaModal = document.getElementById('btn-exec-da-modal');

  let daTargetFolio = null;
  let daMethod = 'Efectivo';

  function openDarAnticipoModal(folio) {
    if (!folio || !darAnticipoModal) return;
    daTargetFolio = folio;
    daMethod = 'Efectivo';
    darAnticipoModal.querySelectorAll('.da-method-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.daMethod === daMethod);
    });
    if (daSubtitle) daSubtitle.textContent = `Folio #${folio.numeroFolioConsecutivo} · ${folio.clienteNombre || 'Cliente'}`;
    if (daSaldoActual) daSaldoActual.textContent = formatMxn(folio.saldoPendiente);
    if (daTotalAbonado) daTotalAbonado.textContent = `${formatMxn(folio.subtotal)} / ${formatMxn(folio.anticipo)}`;
    if (daMontoInput) daMontoInput.value = '';
    if (daNuevoSaldoHint) daNuevoSaldoHint.textContent = `Nuevo saldo restante: ${formatMxn(folio.saldoPendiente)}`;
    if (!darAnticipoModal.open) darAnticipoModal.showModal();
    setTimeout(() => daMontoInput?.focus(), 40);
  }

  darAnticipoModal?.querySelectorAll('.da-method-btn').forEach((b) => {
    b.addEventListener('click', () => {
      daMethod = b.dataset.daMethod || 'Efectivo';
      darAnticipoModal.querySelectorAll('.da-method-btn').forEach((x) => {
        x.classList.toggle('active', x.dataset.daMethod === daMethod);
      });
    });
  });

  daMontoInput?.addEventListener('input', () => {
    if (!daTargetFolio || !daNuevoSaldoHint) return;
    const due = Number(daTargetFolio.saldoPendiente || 0);
    const abono = Math.max(0, Number(daMontoInput.value || 0));
    daNuevoSaldoHint.textContent = `Nuevo saldo restante: ${formatMxn(Math.max(0, due - abono))}`;
  });

  document.getElementById('btn-close-da-modal')?.addEventListener('click', () => darAnticipoModal?.close());
  document.getElementById('btn-cancel-da-modal')?.addEventListener('click', () => darAnticipoModal?.close());
  darAnticipoModal?.addEventListener('click', (e) => { if (e.target === darAnticipoModal) darAnticipoModal.close(); });

  btnExecDaModal?.addEventListener('click', async () => {
    if (!daTargetFolio) return;
    const due = Number(daTargetFolio.saldoPendiente || 0);
    const monto = Number(daMontoInput?.value || 0);
    if (!Number.isFinite(monto) || monto <= 0 || monto > due) {
      showToast(`Captura un abono mayor a $0.00 y menor o igual a ${formatMxn(due)}.`, 'error');
      return;
    }
    const operatorPin = await requestOperatorPin({
      titulo: 'Confirma tu PIN (6 a 8 dígitos)',
      subtitulo: 'Ingresa tu PIN operativo para registrar el abono'
    });
    if (!operatorPin) {
      showToast('Confirmación de PIN cancelada.', 'info');
      return;
    }
    if (operatorPin.offlineEmergencyFallback) {
      showToast('Validación offline de emergencia con sesión activa.', 'info');
    }
    btnExecDaModal.disabled = true;
    try {
      const updated = await darAnticipoFolio(daTargetFolio.id, {
        monto: Number(monto.toFixed(2)),
        metodoPago: daMethod,
        efectivoRecibido: daMethod === 'Efectivo' ? Number(monto.toFixed(2)) : null,
        cambio: daMethod === 'Efectivo' ? 0 : null,
        usuarioRecibeId: operatorPin.usuarioId,
        rowVersion: daTargetFolio.rowVersion ?? null
      });
      darAnticipoModal?.close();
      await loadProgramadosPendientes();
      await refreshPendingBalances();
      await refreshProgramadosBadge();
  await refreshFacturasBadge();
      showToast(`Anticipo de ${formatMxn(monto)} registrado en Folio #${updated.numeroFolioConsecutivo}.`, 'success');
      openTicketPreviewModal({ ...updated, cajera: session.nombre }, {
        onPrinted: () => refreshRecentTicketsBadge()
      });
    } catch (err) {
      if (err?.status === 409 && err?.payload?.code === 'FOLIO_MODIFICADO') {
        showToast('La orden fue modificada desde otra terminal. Recargando datos actuales...', 'error');
        darAnticipoModal?.close();
        await loadProgramadosPendientes();
        await refreshPendingBalances();
      } else {
        showToast(err?.message || 'No se pudo registrar el anticipo.', 'error');
      }
    } finally {
      btnExecDaModal.disabled = false;
    }
  });

  // === AGREGAR MÁS PRODUCTOS / AJUSTAR PRECIOS EN PEDIDO PENDIENTE ===
  const agregarPedidoModal = document.getElementById('agregar-pedido-modal');
  const apSubtitle = document.getElementById('ap-subtitle');
  const apExistingList = document.getElementById('ap-existing-list');
  const apCatalogSearch = document.getElementById('ap-catalog-search');
  const apCatalogResults = document.getElementById('ap-catalog-results');
  const apNewList = document.getElementById('ap-new-list');
  const apSummaryTotals = document.getElementById('ap-summary-totals');
  const apKeptAnticipo = document.getElementById('ap-kept-anticipo');
  const btnExecApModal = document.getElementById('btn-exec-ap-modal');

  let apFolio = null;
  let apExistingEdits = [];
  let apNewRows = [];

  function updateApTotals() {
    if (!apFolio) return;
    const sumEx = apExistingEdits.reduce((acc, e) => acc + (Number(e.cantidad || 1) * Math.max(0, Number(e.precioUnitario || 0))), 0);
    const sumNew = apNewRows.reduce((acc, n) => acc + (Math.max(1, Number(n.cantidad || 1)) * Math.max(0, Number(n.precioUnitario || 0))), 0);
    const newTotal = Number((sumEx + sumNew).toFixed(2));
    const kept = Number(apFolio.anticipo || 0);
    const newSaldo = Math.max(0, Number((newTotal - kept).toFixed(2)));
    if (apSummaryTotals) apSummaryTotals.textContent = `${formatMxn(newTotal)} / Saldo: ${formatMxn(newSaldo)}`;
    if (apKeptAnticipo) apKeptAnticipo.textContent = formatMxn(kept);
  }

  function renderApLists() {
    if (apExistingList) {
      apExistingList.innerHTML = '';
      for (const item of apExistingEdits) {
        const row = document.createElement('div');
        row.className = 'pe-item-row';
        const desc = document.createElement('input');
        desc.type = 'text';
        desc.className = 'input-compact';
        desc.value = item.descripcion;
        desc.addEventListener('input', () => {
          item.descripcion = desc.value;
          item.dirty = true;
        });
        const price = document.createElement('input');
        price.type = 'number';
        price.step = '0.01';
        price.min = '0';
        price.className = 'input-compact';
        price.value = Number(item.precioUnitario).toFixed(2);
        price.addEventListener('input', () => {
          item.precioUnitario = Math.max(0, Number(price.value || 0));
          item.dirty = true;
          updateApTotals();
        });
        const qtyTag = document.createElement('span');
        qtyTag.className = 'card-subtitle';
        qtyTag.textContent = `x${Number(item.cantidad)}`;
        row.append(desc, price, qtyTag);
        apExistingList.appendChild(row);
      }
    }

    if (apNewList) {
      apNewList.innerHTML = '';
      apNewRows.forEach((nr, idx) => {
        const row = document.createElement('div');
        row.className = 'pe-item-row';
        const desc = document.createElement('input');
        desc.type = 'text';
        desc.className = 'input-compact';
        desc.placeholder = 'Descripción / producto adicional...';
        desc.value = nr.descripcionLibre;
        desc.addEventListener('input', () => { nr.descripcionLibre = desc.value; });
        const price = document.createElement('input');
        price.type = 'number';
        price.step = '0.01';
        price.min = '0';
        price.className = 'input-compact';
        price.value = nr.precioUnitario === '' ? '' : String(nr.precioUnitario);
        price.addEventListener('input', () => {
          nr.precioUnitario = price.value;
          updateApTotals();
        });
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-secondary btn-sm';
        delBtn.textContent = '✕';
        delBtn.addEventListener('click', () => {
          apNewRows.splice(idx, 1);
          renderApLists();
          updateApTotals();
        });
        row.append(desc, price, delBtn);
        apNewList.appendChild(row);
      });
    }
    updateApTotals();
  }

  function openAgregarPedidoModal(folio) {
    if (!folio || !agregarPedidoModal) return;
    apFolio = folio;
    apExistingEdits = (folio.detalles || []).map((d) => ({
      detalleId: d.id,
      descripcion: d.descripcionLibre || d.productoNombre || 'Partida',
      cantidad: Number(d.cantidad || 1),
      precioUnitario: Number(d.precioUnitario || 0),
      dirty: false
    }));
    apNewRows = [];
    if (apCatalogSearch) apCatalogSearch.value = '';
    apCatalogResults?.classList.add('hidden');
    if (apSubtitle) apSubtitle.textContent = `Folio #${folio.numeroFolioConsecutivo} · ${folio.clienteNombre || 'Cliente'}`;
    renderApLists();
    if (!agregarPedidoModal.open) agregarPedidoModal.showModal();
  }

  apCatalogSearch?.addEventListener('input', () => {
    if (!apCatalogResults) return;
    const q = normalizeSearchText(apCatalogSearch.value || '');
    if (q.length < 2) {
      apCatalogResults.classList.add('hidden');
      return;
    }
    const matches = productos
      .filter((p) => p.activo !== false && normalizeSearchText(p.nombre).includes(q))
      .slice(0, 8);
    apCatalogResults.innerHTML = '';
    if (!matches.length) {
      apCatalogResults.classList.add('hidden');
      return;
    }
    for (const p of matches) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ap-catalog-option';
      btn.innerHTML = `<span>${p.nombre}</span><strong>${formatMxn(p.precio)}</strong>`;
      btn.addEventListener('click', () => {
        apNewRows.push({
          productoId: p.id,
          descripcionLibre: p.nombre,
          cantidad: 1,
          precioUnitario: Number(p.precio || 0)
        });
        apCatalogSearch.value = '';
        apCatalogResults.classList.add('hidden');
        renderApLists();
      });
      apCatalogResults.appendChild(btn);
    }
    apCatalogResults.classList.remove('hidden');
  });

  document.getElementById('btn-ap-add-open')?.addEventListener('click', () => {
    const baseProd = getPastelEventoBaseProduct();
    apNewRows.push({
      productoId: baseProd?.id ?? null,
      descripcionLibre: '',
      cantidad: 1,
      precioUnitario: ''
    });
    renderApLists();
  });

  document.getElementById('btn-close-ap-modal')?.addEventListener('click', () => agregarPedidoModal?.close());
  document.getElementById('btn-cancel-ap-modal')?.addEventListener('click', () => agregarPedidoModal?.close());
  agregarPedidoModal?.addEventListener('click', (e) => { if (e.target === agregarPedidoModal) agregarPedidoModal.close(); });

  btnExecApModal?.addEventListener('click', async () => {
    if (!apFolio) return;
    const preciosActualizados = apExistingEdits
      .filter((e) => e.dirty)
      .map((e) => ({
        detalleId: e.detalleId,
        precioUnitario: Math.max(0, Number(e.precioUnitario || 0)),
        descripcionLibre: (e.descripcion || '').trim() || null
      }));
    const nuevasPartidas = apNewRows
      .filter((n) => String(n.descripcionLibre || '').trim().length > 0)
      .map((n) => ({
        productoId: n.productoId ?? null,
        descripcionLibre: String(n.descripcionLibre).trim().slice(0, 500),
        cantidad: Math.max(1, Number(n.cantidad || 1)),
        precioUnitario: Math.max(0, Number(n.precioUnitario || 0))
      }));

    if (!preciosActualizados.length && !nuevasPartidas.length) {
      showToast('Agrega un producto o modifica un precio antes de guardar.', 'error');
      return;
    }

    btnExecApModal.disabled = true;
    try {
      const updated = await agregarPartidasPedido(apFolio.id, {
        preciosActualizados,
        nuevasPartidas,
        rowVersion: apFolio.rowVersion ?? null
      });
      agregarPedidoModal?.close();
      await loadProgramadosPendientes();
      await refreshPendingBalances();
      await refreshProgramadosBadge();
  await refreshFacturasBadge();
      showToast(`Pedido #${updated.numeroFolioConsecutivo} actualizado (Anticipo conservado).`, 'success');
    } catch (err) {
      if (err?.status === 409 && err?.payload?.code === 'FOLIO_MODIFICADO') {
        showToast('La orden fue modificada desde otra terminal. Recargando datos actuales...', 'error');
        agregarPedidoModal?.close();
        await loadProgramadosPendientes();
        await refreshPendingBalances();
      } else {
        showToast(err?.message || 'No se pudieron guardar los cambios del pedido.', 'error');
      }
    } finally {
      btnExecApModal.disabled = false;
    }
  });

  async function refreshProgramadosBadge() {
    if (!badgeProgramadosEl || !navigator.onLine) return;
    try {
      const list = await fetchProgramadosPendientes();
      const count = Array.isArray(list) ? list.length : 0;
      badgeProgramadosEl.textContent = String(count);
      badgeProgramadosEl.classList.toggle('hidden', count === 0);
    } catch {
      // ignore offline
    }
  }

  async function loadProgramadosPendientes() {
    if (!programadosListEl) return;
    programadosListEl.innerHTML = '<p class="card-subtitle">Cargando pedidos programados...</p>';
    try {
      const folios = await fetchProgramadosPendientes();
      if (badgeProgramadosEl) {
        badgeProgramadosEl.textContent = String(folios.length);
        badgeProgramadosEl.classList.toggle('hidden', folios.length === 0);
      }
      programadosListEl.innerHTML = '';
      if (!folios.length) {
        programadosListEl.innerHTML = '<p class="card-subtitle">No hay pedidos programados ni de eventos pendientes.</p>';
        return;
      }

      const nowMs = Date.now();
      for (const f of folios) {
        const deliveryDate = f.fechaHoraEntrega ? new Date(f.fechaHoraEntrega) : new Date(f.fechaCreacion);
        const hoursLeft = (deliveryDate.getTime() - nowMs) / 3600000;
        const isUrgent = hoursLeft <= 24;

        const card = document.createElement('div');
        card.className = `programado-card ${isUrgent ? 'is-urgent' : ''}`;

        const head = document.createElement('div');
        head.className = 'programado-head';
        const title = document.createElement('strong');
        title.textContent = `Folio #${f.numeroFolioConsecutivo} · ${f.clienteNombre || 'Cliente'}${f.clienteTelefono ? ` (${f.clienteTelefono})` : ''}`;
        const delivBadge = document.createElement('span');
        delivBadge.className = 'programado-delivery-badge';
        delivBadge.textContent = `📅 Entrega: ${deliveryDate.toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })}`;
        head.append(title, delivBadge);

        const itemsMeta = document.createElement('div');
        itemsMeta.className = 'pending-balance-meta';
        const itemsText = (f.detalles || []).map((d) => {
          const nm = d.descripcionLibre || d.productoNombre || 'Partida';
          return Number(d.precioUnitario) === 0 ? `${nm} ($0.00 Pendiente cotizar)` : `${d.cantidad}x ${nm} (${formatMxn(d.importe)})`;
        }).join(' · ');
        itemsMeta.textContent = `${f.tipoCanal}${f.clienteDireccion ? ` (${f.clienteDireccion})` : ''} — ${itemsText}`;

        const amounts = document.createElement('div');
        amounts.className = 'pending-balance-amounts';
        amounts.innerHTML = `
          <span>Total: <strong>${formatMxn(f.subtotal)}</strong></span>
          <span>Abonado: <strong>${formatMxn(f.anticipo)}</strong></span>
          <span class="pending-balance-due">Saldo pendiente: ${formatMxn(f.saldoPendiente)}</span>
        `;

        const actions = document.createElement('div');
        actions.className = 'programado-actions';

        if (Number(f.saldoPendiente || 0) > 0) {
          const btnAbono = document.createElement('button');
          btnAbono.type = 'button';
          btnAbono.className = 'btn btn-secondary btn-sm';
          btnAbono.textContent = 'Dar anticipo';
          btnAbono.addEventListener('click', () => openDarAnticipoModal(f));

          const btnLiq = document.createElement('button');
          btnLiq.type = 'button';
          btnLiq.className = 'btn btn-primary btn-sm btn-auto';
          btnLiq.textContent = 'Liquidar';
          btnLiq.addEventListener('click', () => openConfirmPayMethodModal(f));

          actions.append(btnAbono, btnLiq);
        }

        const btnAdd = document.createElement('button');
        btnAdd.type = 'button';
        btnAdd.className = 'btn btn-secondary btn-sm';
        btnAdd.textContent = 'Agregar más productos';
        btnAdd.addEventListener('click', () => openAgregarPedidoModal(f));

        const btnPrint = document.createElement('button');
        btnPrint.type = 'button';
        btnPrint.className = 'btn btn-secondary btn-sm';
        btnPrint.textContent = 'Ver Ticket';
        btnPrint.addEventListener('click', () => {
          openTicketPreviewModal({ ...f, cajera: session.nombre }, {
            onPrinted: () => refreshRecentTicketsBadge()
          });
        });

        actions.append(btnAdd, btnPrint);
        card.append(head, itemsMeta, amounts, actions);
        programadosListEl.appendChild(card);
      }
    } catch (err) {
      programadosListEl.innerHTML = `<p class="card-subtitle">Error al cargar pedidos: ${err?.message || 'Sin conexión'}</p>`;
    }
  }

  let recentTicketsCache = [];

  function refreshRecentTicketsBadge() {
    if (!recentTicketsBtn) return;
    const pendingCount = getPendingPrintsCount();
    if (pendingCount > 0) {
      recentTicketsBtn.textContent = `Tickets · ${pendingCount} sin imprimir`;
      recentTicketsBtn.classList.add('has-pending');
    } else {
      recentTicketsBtn.textContent = 'Tickets';
      recentTicketsBtn.classList.remove('has-pending');
    }
  }

  function renderRecentTicketsList() {
    if (!recentTicketsList) return;
    recentTicketsList.innerHTML = '';

    const q = normalizeSearchText(recentTicketsSearchInput?.value || '');
    const filtered = !q
      ? recentTicketsCache
      : recentTicketsCache.filter((t) => {
          const folioNum = t.numeroFolioConsecutivo
            ? `${t.numeroFolioConsecutivo} #${String(t.numeroFolioConsecutivo).padStart(4, '0')}`
            : (t.localId || '');
          const productsText = (t.detalles || []).map((d) => d.productoNombre).join(' ');
          const haystack = normalizeSearchText(
            `${folioNum} ${t.clienteNombre || ''} ${productsText} ${Number(t.total || 0).toFixed(2)} ${Number(t.total || 0)}`
          );
          return haystack.includes(q);
        });

    if (!filtered.length) {
      const empty = document.createElement('p');
      empty.className = 'card-subtitle';
      empty.textContent = q
        ? 'No hay tickets que coincidan con tu búsqueda.'
        : 'Aún no hay tickets registrados en este turno.';
      recentTicketsList.appendChild(empty);
      return;
    }

    for (const ticket of filtered) {
      const pending = Boolean(ticket.printPending) || isFolioPendingPrint(ticket);
      const card = document.createElement('div');
      card.className = `recent-ticket-card ${pending ? 'is-pending-print' : ''}`;

      const top = document.createElement('div');
      top.className = 'recent-ticket-top';

      const folioLabel = ticket.numeroFolioConsecutivo
        ? `#${String(ticket.numeroFolioConsecutivo).padStart(4, '0')}`
        : (ticket.localId || 'OFFLINE');
      const timeLabel = new Date(ticket.fechaCreacion).toLocaleTimeString('es-MX', {
        hour: '2-digit',
        minute: '2-digit'
      });

      const title = document.createElement('span');
      title.className = 'recent-ticket-folio';
      title.textContent = `Folio ${folioLabel} · ${timeLabel}`;

      const badge = document.createElement('span');
      badge.className = `recent-ticket-badge ${pending ? 'is-pending' : ''}`;
      badge.textContent = pending ? 'Sin imprimir' : 'Impreso';

      top.append(title, badge);

      const summary = document.createElement('div');
      summary.className = 'recent-ticket-summary';
      const itemsText = (ticket.detalles || [])
        .map((d) => `${Number(d.cantidad)}x ${d.productoNombre}`)
        .join(', ');
      summary.textContent = itemsText || 'Sin partidas';

      const meta = document.createElement('div');
      meta.className = 'recent-ticket-meta';
      const clientText = ticket.clienteNombre ? `${ticket.clienteNombre} · ` : '';
      meta.textContent = `${clientText}${ticket.canal} · Total: ${formatMxn(ticket.total)} (${ticket.metodoPago || 'Efectivo'})`;

      const actions = document.createElement('div');
      actions.className = 'recent-ticket-actions';

      const reprintBtn = document.createElement('button');
      reprintBtn.type = 'button';
      reprintBtn.className = 'btn btn-primary btn-sm btn-auto';
      reprintBtn.textContent = 'Reimprimir';
      reprintBtn.addEventListener('click', async () => {
        reprintBtn.disabled = true;
        try {
          const printRes = await printFolioByConfig(ticket, ticket.cajera || session.nombre, {
            onBrowserOnly: () => openTicketPreviewModal(ticket)
          });
          if (printRes?.printed) {
            ticket.printPending = false;
            clearPendingPrint(ticket);
            if (ticket.clientRequestId) {
              try {
                await sqliteClient.saveAuditMirrorEntry({ ...ticket, printPending: false });
              } catch { /* ignore */ }
            }
            showToast(`Ticket ${folioLabel} reimpreso correctamente.`, 'success');
          } else {
            ticket.printPending = true;
            markPendingPrint(ticket);
            showToast(printRes?.reason || 'Impresora no disponible.', 'error');
          }
          refreshRecentTicketsBadge();
          renderRecentTicketsList();
        } catch {
          ticket.printPending = true;
          markPendingPrint(ticket);
          refreshRecentTicketsBadge();
          renderRecentTicketsList();
          showToast('No se pudo reimprimir el ticket.', 'error');
        } finally {
          reprintBtn.disabled = false;
        }
      });

      const previewBtn = document.createElement('button');
      previewBtn.type = 'button';
      previewBtn.className = 'btn btn-secondary btn-sm';
      previewBtn.textContent = 'Ver Recibo';
      previewBtn.addEventListener('click', () => {
        openTicketPreviewModal(ticket, {
          onPrinted: () => {
            refreshRecentTicketsBadge();
            renderRecentTicketsList();
          }
        });
      });

      actions.append(reprintBtn, previewBtn);
      if (ticket.id && ticket.estado !== 'Cancelada') {
        if (ticket.requiereFactura) {
          const fBadge = document.createElement('span');
          fBadge.className = `factura-status-pill ${ticket.facturaEmitida ? 'is-done' : ''}`;
          fBadge.textContent = ticket.facturaEmitida ? 'Facturada' : 'Facturación solicitada';
          actions.appendChild(fBadge);
        } else {
          const facBtn = document.createElement('button');
          facBtn.type = 'button';
          facBtn.className = 'btn btn-secondary btn-sm';
          facBtn.textContent = 'Facturar';
          facBtn.addEventListener('click', () => openSolicitarFacturaModal(ticket));
          actions.appendChild(facBtn);
        }
      }
      card.append(top, summary, meta, actions);
      recentTicketsList.appendChild(card);
    }
  }

  async function openRecentTicketsModal() {
    if (!recentTicketsModal) return;
    if (recentTicketsSearchInput) recentTicketsSearchInput.value = '';
    if (recentTicketsList) {
      recentTicketsList.innerHTML = '<p class="card-subtitle">Cargando tickets recientes...</p>';
    }
    if (typeof recentTicketsModal.showModal === 'function') {
      if (!recentTicketsModal.open) recentTicketsModal.showModal();
    } else {
      recentTicketsModal.setAttribute('open', '');
    }

    const byKey = new Map();
    const addNormalized = (raw) => {
      const norm = normalizeFolioForTicket(raw);
      if (raw?.escposBase64) norm.escposBase64 = raw.escposBase64;
      if (raw?.printPending) norm.printPending = true;
      if (raw?.clientRequestId) norm.clientRequestId = raw.clientRequestId;
      const key = getFolioPrintKey(norm) || `${norm.fechaCreacion}-${norm.total}`;
      if (!byKey.has(key)) {
        byKey.set(key, norm);
      } else if (raw?.printPending || raw?.escposBase64) {
        const existing = byKey.get(key);
        if (raw.printPending) existing.printPending = true;
        if (raw.escposBase64 && !existing.escposBase64) existing.escposBase64 = raw.escposBase64;
        if (raw.clientRequestId && !existing.clientRequestId) existing.clientRequestId = raw.clientRequestId;
      }
    };

    try {
      if (navigator.onLine) {
        const remote = await fetchFoliosRecientes(25);
        for (const r of remote || []) addNormalized(r);
      }
    } catch {
      // Fallback to offline cache
    }

    try {
      const offline = await sqliteClient.getOfflineFolios();
      for (const o of offline || []) addNormalized(o);
    } catch {
      // Ignore IDB errors
    }

    try {
      const mirrorEntries = await sqliteClient.getAuditMirrorEntries();
      for (const m of mirrorEntries || []) {
        addNormalized({ ...m, fechaCreacion: m.fechaCreacionLocal || m.fechaCreacion });
      }
    } catch {
      // Ignore IDB errors
    }

    for (const p of getPendingPrints()) {
      addNormalized(p);
    }

    recentTicketsCache = Array.from(byKey.values()).sort((a, b) => {
      const ta = new Date(a.fechaCreacion || 0).getTime();
      const tb = new Date(b.fechaCreacion || 0).getTime();
      return tb - ta;
    });

    renderRecentTicketsList();
  }

  recentTicketsBtn?.addEventListener('click', openRecentTicketsModal);
  recentTicketsCloseBtn?.addEventListener('click', () => recentTicketsModal?.close?.());
  recentTicketsSearchInput?.addEventListener('input', renderRecentTicketsList);

  lastSaleReceiptBtn?.addEventListener('click', () => {
    if (!lastConfirmedFolio) return;
    openTicketPreviewModal(lastConfirmedFolio, {
      onPrinted: () => refreshRecentTicketsBadge()
    });
  });

  const {
    refreshTurnoActualState, ensureTurnoAbiertoOrPrompt, openMandatoryAperturaModal,
    isTurnoAbiertoActual, getTurnoActualCache
  } = createCajaTurnoManager({
    formatMxn, createLocalUuid, showToast, requestOperatorPin, createDenominacionesCounter,
    fetchTurnoActual, abrirTurnoCaja, registrarMovimientoCaja,
    getCachedPrinterConfig, dispatchEscPosBase64, syncQueue, signal: viewSignal
  });

  async function printOrPreviewRepartoLiquidacion(foliosLiquidados = [], metodoPago = 'Efectivo') {
    if (!Array.isArray(foliosLiquidados) || !foliosLiquidados.length) return;
    const turnoId = getTurnoActualCache()?.turno?.id ?? null;
    const cajeroNombre = session?.nombre || 'Cajera';
    const fecha = new Date().toISOString();
    const summary = { folios: foliosLiquidados, cajeroNombre, turnoId, metodoPago, fecha };
    const cfg = getCachedPrinterConfig();
    if (String(cfg?.modoImpresion || 'local-bridge').toLowerCase() === 'browser-only') {
      openRepartoLiquidacionPreviewModal(summary);
      return;
    }
    try {
      const base64 = buildRepartoLiquidacionEscPosBase64(summary);
      await dispatchEscPosBase64({ base64, cfg });
    } catch {
      openRepartoLiquidacionPreviewModal(summary);
    }
  }
  cajaValidacionView = createCajaValidacionView({
    triggerBtn: document.getElementById('btn-validar-pagos'),
    badgeEl: document.getElementById('badge-validar-pagos'),
    getSession: () => session,
    ensureTurnoAbierto: () => ensureTurnoAbiertoOrPrompt(),
    printFolioByConfig,
    onValidated: async () => {
      refreshRecentTicketsBadge();
      await refreshPendingBalances();
    },
    registerInterval,
    signal: viewSignal
  });

  const buscarTicketsModal = createBuscarTicketsModal({
    onStartEdit: async ({ folio, motivoEdicion, usuarioEditaId, usuarioEditaNombre }) => {
      cart.clear();
      for (const d of (folio.detalles || [])) {
        const catalogProd = d.productoId ? productos.find((p) => p.id === d.productoId) : null;
        cart.addCatalogProduct(
          catalogProd || {
            id: d.productoId || null,
            nombre: d.productoNombre || 'Artículo',
            precio: d.precioUnitario,
            destinoImpresion: d.destinoImpresion || 'Cocina',
            esPrecioAbierto: !d.productoId
          },
          {
            descripcionLibre: d.descripcionLibre || null,
            precioUnitario: Number(d.precioUnitario || 0),
            cantidad: Number(d.cantidad || 1)
          }
        );
      }
      const cliOrdenInput = document.getElementById('pos-cliente-orden-nombre');
      if (cliOrdenInput) cliOrdenInput.value = folio.nombreClienteOrden || '';
      editingFolioContext = {
        folioOrigenId: folio.id,
        folioOrigenNumero: folio.numeroFolioConsecutivo,
        motivoEdicion,
        usuarioEditaId,
        usuarioEditaNombre
      };
      if (posEditBannerText) {
        posEditBannerText.textContent = `Modo Edición: Reemplazando Folio #${String(folio.numeroFolioConsecutivo).padStart(4, '0')} · ${motivoEdicion}`;
      }
      posEditBanner?.classList.remove('hidden');
      document.getElementById('tab-pos-venta')?.click();
      renderCart();
      showToast(`Ticket #${String(folio.numeroFolioConsecutivo).padStart(4, '0')} cargado en carrito para edición.`, 'info');
    }
  });
  document.getElementById('btn-buscar-tickets')?.addEventListener('click', () => {
    buscarTicketsModal.open().catch((err) => showToast(err?.message || 'Error al abrir buscador.', 'error'));
  }, { signal: viewSignal });
  document.getElementById('btn-enruta-buscar-tickets')?.addEventListener('click', () => {
    buscarTicketsModal.open().catch((err) => showToast(err?.message || 'Error al abrir buscador.', 'error'));
  }, { signal: viewSignal });

  refreshRecentTicketsBadge();
  bindSuggestionChips(
    document.getElementById('pizza-note-predictive-chips'),
    'notasCocina',
    pizzaKitchenNote,
    { max: 5, append: true }
  );
  void loadTextSuggestions();
  void syncOfflineOperators();

  const printerCfg = await loadPrinterConfig();
  if (isAndroidWithPrinter(printerCfg)) {
    const awake = await wakeAndWaitAndroidBridge();
    if (!awake) {
      const wakeBar = document.createElement('div');
      wakeBar.className = 'offline-status-banner';
      wakeBar.style.display = 'flex';
      wakeBar.style.alignItems = 'center';
      wakeBar.style.justifyContent = 'center';
      wakeBar.style.gap = '0.75rem';
      wakeBar.style.padding = '0.45rem 0.75rem';
      const msg = document.createElement('span');
      msg.textContent = 'Puente de impresión local (:5155) en reposo.';
      const actBtn = document.createElement('button');
      actBtn.type = 'button';
      actBtn.className = 'btn btn-primary btn-sm btn-auto';
      actBtn.textContent = 'Activar impresora';
      actBtn.addEventListener('click', async () => {
        actBtn.disabled = true;
        actBtn.textContent = 'Activando...';
        triggerAndroidBridgeWakeIntent();
        const ok = await wakeAndWaitAndroidBridge();
        if (ok) {
          wakeBar.remove();
          showToast('Impresora activada y lista en :5155.', 'success');
        } else {
          actBtn.disabled = false;
          actBtn.textContent = 'Activar impresora';
          showToast('No se detectó Incontro Print Bridge activo en :5155.', 'warning');
        }
      }, { signal: viewSignal });
      wakeBar.append(msg, actBtn);
      container.prepend(wakeBar);
    }
  }
  await loadBancosCatalog();
  renderPosBankChips();
  await refreshStatusPill();
  await refreshEnRutaBadge();
  void refreshMesasAbiertasBadge();
  await refreshProgramadosBadge();
  await refreshFacturasBadge();
  await refreshPendingBalances();
  renderCategoryPills();
  renderProductGrid();
  renderCart();
  await refreshTurnoActualState(true);
}
