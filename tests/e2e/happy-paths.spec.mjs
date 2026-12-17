import { test, expect } from '@playwright/test';

const ADMIN_USER = process.env.E2E_ADMIN_USER || 'cohans';
const ADMIN_PASS = process.env.E2E_ADMIN_PASS || 'r0$c0G0rd0';
const CASHIER_PIN = process.env.E2E_PIN || '147258';
const TERMINAL_TOKEN = process.env.E2E_TERMINAL_TOKEN || '';

test.describe.serial('Incontro POS v95 — Happy Paths E2E', () => {
  /** @type {import('@playwright/test').BrowserContext} */
  let context;
  /** @type {import('@playwright/test').Page} */
  let page;
  const consoleErrors = [];
  const pageErrors = [];
  const serverErrors = [];
  const suiteFailures = [];
  let e2eCashierId = null;
  let tomaUserId = null;
  let superAdminToken = '';
  const e2eCashierPin = String(Math.floor(200000 + Math.random() * 700000));

  async function closeTicketPreviewIfOpen() {
    const tpModal = page.locator('#ticket-preview-modal');
    if (await tpModal.isVisible().catch(() => false)) {
      const closeBtn = page.locator('#btn-close-ticket-preview, #ticket-preview-modal button:has-text("Cerrar")').first();
      await closeBtn.click();
      await expect(tpModal).toBeHidden({ timeout: 5000 });
    }
  }

  async function addProductBySearch(name) {
    const search = page.getByPlaceholder('Buscar producto...');
    await search.fill(name);
    const card = page.locator('#pos-product-grid button', { hasText: name }).first();
    await expect(card).toBeVisible({ timeout: 10000 });
    await card.click();
    const extrasModal = page.locator('#producto-extras-modal');
    const extrasOpened = await extrasModal.waitFor({ state: 'visible', timeout: 1200 }).then(() => true).catch(() => false);
    if (extrasOpened) {
      await page.locator('#btn-confirm-producto-extras').click();
      await expect(extrasModal).toBeHidden({ timeout: 3000 });
    }
    await search.fill('');
  }

  async function submitWithOperatorPin(triggerLocator, pin = e2eCashierPin, urlSubstring = '/api/folios') {
    await triggerLocator.click();
    const pinDialog = page.locator('#operator-pin-modal');
    await expect(pinDialog).toBeVisible({ timeout: 10000 });
    for (const d of String(pin)) {
      await pinDialog.locator(`.pin-key-btn[data-digit="${d}"]`).click();
    }
    const [folioRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes(urlSubstring) && r.request().method() === 'POST'),
      pinDialog.locator('#btn-pin-pad-confirm').click()
    ]);
    return folioRes;
  }

  test.beforeAll(async ({ browser, request }, testInfo) => {
    testInfo.setTimeout(90_000);
    await new Promise((r) => setTimeout(r, 61_000));
    const loginRes = await request.post('/api/auth/login-remoto', {
      data: { username: ADMIN_USER, password: ADMIN_PASS, recordarDispositivo: false }
    });
    expect(loginRes.ok()).toBe(true);
    const loginData = await loginRes.json();
    superAdminToken = loginData.token;

    const createCashierRes = await request.post('/api/superadmin/usuarios', {
      headers: { Authorization: `Bearer ${superAdminToken}` },
      data: { nombre: 'E2E Cajera Operativa', rol: 'Cajera', pin: e2eCashierPin }
    });
    expect(createCashierRes.status()).toBe(201);
    e2eCashierId = (await createCashierRes.json()).id;

    context = await browser.newContext();
    page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (text.includes('ERR_CONNECTION_REFUSED')) return;
        if (text.includes('Failed to load resource: the server responded with a status of')) return;
        consoleErrors.push(text);
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(String(err));
    });
    page.on('response', async (res) => {
      const url = res.url();
      if (res.status() === 403 && url.includes('/api/superadmin/usuarios')) return;
      if (res.status() >= 400 && !url.includes('/impresora') && !url.includes('/print') && !url.includes(':5155') && !url.includes(':9105')) {
        let detail = '';
        try { detail = await res.text(); } catch {}
        serverErrors.push(`${res.status()} ${url} ${detail}`.trim());
      }
    });
  });

  test.beforeEach(async () => {
    if (!page) return;
    await page.waitForTimeout(600);
    await page.evaluate(() => {
      document.querySelectorAll('dialog[open]').forEach((d) => {
        if (d.id !== 'caja-apertura-modal') d.close();
      });
    }).catch(() => {});
  });

  test.afterAll(async ({ request }) => {
    if (superAdminToken) {
      for (const uid of [tomaUserId, e2eCashierId]) {
        if (uid) {
          await request.patch(`/api/superadmin/usuarios/${uid}/estado`, {
            headers: { Authorization: `Bearer ${superAdminToken}` },
            data: { activo: false }
          }).catch(() => {});
        }
      }
    }
    await context?.close();
    expect.soft(pageErrors, `Errores JS no capturados (pageerror): ${pageErrors.join(' | ')}`).toEqual([]);
    expect.soft(consoleErrors, `Errores de consola: ${consoleErrors.join(' | ')}`).toEqual([]);
    expect.soft(serverErrors, `Respuestas HTTP 4xx/5xx inesperadas: ${serverErrors.join(' | ')}`).toEqual([]);
    expect(suiteFailures, `Fallos funcionales detectados: ${suiteFailures.join(' | ')}`).toEqual([]);
  });

  test('1. Autenticación en terminal vinculada y arranque limpio de catálogo', async () => {
    await page.goto('/');
    if (TERMINAL_TOKEN) {
      await page.evaluate((tok) => {
        localStorage.setItem('incontro_terminal_token', tok);
        localStorage.setItem('incontro_terminal_name', 'E2E-Playwright-Runner');
      }, TERMINAL_TOKEN);
      await page.reload();
    }

    const switchRemoteBtn = page.locator('#btn-switch-remote-from-welcome, #btn-switch-remote-from-pin').first();
    await expect(switchRemoteBtn.or(page.locator('#remote-username')).first()).toBeVisible({ timeout: 10000 });
    if (await switchRemoteBtn.isVisible().catch(() => false)) {
      await switchRemoteBtn.click();
    }

    await page.locator('#remote-username').fill(ADMIN_USER);
    await page.locator('#remote-password').fill(ADMIN_PASS);
    await page.locator('#remote-login-form button[type="submit"]').click();

    await expect(page.locator('#nav-pos')).toBeVisible({ timeout: 15000 });
    await page.locator('#nav-pos').click();

    await expect(page.locator('#pos-product-grid button').first()).toBeAttached({ timeout: 15000 });
  });

  test('2. Apertura de turno y arqueo inicial obligatorio ($1,000.00)', async () => {
    const aperturaModal = page.locator('#caja-apertura-modal');
    await expect(aperturaModal).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#btn-close-caja-apertura')).toBeHidden();

    // Presionar Escape no debe cerrar el modal obligatorio
    await page.keyboard.press('Escape');
    await expect(aperturaModal).toBeVisible();

    // Capturar 2 billetes de $500 = $1,000.00
    const denomInputs = page.locator('#caja-apertura-denom-wrap input.denom-qty-input');
    const count = await denomInputs.count();
    expect(count).toBeGreaterThan(0);
    // El primer input en denominacionesCounter es $500 (o $1000); buscamos el de $500 por label/dataset o llenamos 2 x $500
    const row500 = page.locator('#caja-apertura-denom-wrap .denom-row', { hasText: '$500' }).locator('input.denom-qty-input');
    if (await row500.count()) {
      await row500.fill('2');
    } else {
      await denomInputs.first().fill('1');
    }
    await page.locator('#caja-apertura-nota').fill('Apertura E2E Happy Path');
    await page.locator('#btn-caja-apertura-submit').click();

    await expect(aperturaModal).toBeHidden({ timeout: 10000 });
  });

  test('3. Ventas en Mostrador (Efectivo con cambio, Tarjeta, Mixto) y TicketDocumentDto', async () => {
    // 3a. Venta en Efectivo ($30.00, recibe $50.00 -> cambio $20.00) + nota en partida
    await addProductBySearch('ESPRESSO');
    const noteBtn = page.locator('#pos-cart-items button[title*="nota"], #pos-cart-items button:has-text("Nota")').first();
    if (await noteBtn.isVisible().catch(() => false)) {
      await noteBtn.click();
      await page.locator('#item-note-textarea').fill('Sin azúcar E2E');
      await page.locator('#btn-save-item-note').click();
    }
    await page.locator('#btn-confirm-folio').click();
    await page.locator('#btn-step1-mostrador').click();
    await page.locator('#pos-cash-received').fill('50');
    await expect(page.locator('#pos-cash-change-box')).toContainText('$20.00');

    const folioRes1 = await submitWithOperatorPin(page.locator('#btn-exec-confirm-venta'));
    expect(folioRes1.status()).toBe(201);
    const body1 = await folioRes1.json();
    expect(body1.ticketDocument).toBeTruthy();

    await expect(page.locator('#sale-completed-modal')).toBeVisible({ timeout: 10000 });
    await page.locator('#btn-sale-view-receipt').click();
    await expect(page.locator('#ticket-preview-modal')).toBeVisible({ timeout: 10000 });
    await closeTicketPreviewIfOpen();
    if (await page.locator('#btn-sale-done').isVisible().catch(() => false)) {
      await page.locator('#btn-sale-done').click();
    }

    // 3b. Venta con Tarjeta ($30.00)
    await addProductBySearch('AMERICANO');
    await page.locator('#btn-confirm-folio').click();
    await page.locator('#btn-step1-mostrador').click();
    await page.locator('#pos-payment-methods button[data-method="Tarjeta"]').click();
    const resTarjeta = await submitWithOperatorPin(page.locator('#btn-exec-confirm-venta'));
    expect(resTarjeta.status()).toBe(201);
    await expect(page.locator('#sale-completed-modal')).toBeVisible({ timeout: 10000 });
    await page.locator('#btn-sale-done').click();

    // 3c. Venta Mixta ($35.00 = $20.00 Efectivo + $15.00 Tarjeta)
    await addProductBySearch('CORTADO');
    await page.locator('#btn-confirm-folio').click();
    await page.locator('#btn-step1-mostrador').click();
    await page.locator('#btn-method-mixto').click();
    await page.locator('#mixto-m1').selectOption('Efectivo');
    await page.locator('#mixto-a1').fill('20');
    await page.locator('#mixto-m2').selectOption('Tarjeta');
    await page.locator('#mixto-a2').fill('15');
    if (await page.locator('#mixto-cash-received').isVisible().catch(() => false)) {
      await page.locator('#mixto-cash-received').fill('20');
    }
    const resMixto = await submitWithOperatorPin(page.locator('#btn-exec-confirm-venta'));
    const mixtoBody = await resMixto.text();
    if (resMixto.status() === 201) {
      await expect(page.locator('#sale-completed-modal')).toBeVisible({ timeout: 10000 });
      await page.locator('#btn-sale-done').click();
    } else {
      suiteFailures.push(`Test 3c Mixto POST /api/folios -> HTTP ${resMixto.status()} ${mixtoBody}`);
      await page.waitForTimeout(600);
      await page.evaluate(() => {
        document.getElementById('confirmar-venta-modal')?.close();
        document.getElementById('sale-completed-modal')?.close();
        document.querySelectorAll('#pos-cart-items .cart-remove-btn, #pos-cart-items button[title*="Eliminar"]').forEach((b) => b.click());
      });
    }

    // 3d. Venta en Modalidad Mesa (Comer Aquí) + Teléfono rápido
    await addProductBySearch('AMERICANO');
    await page.locator('#btn-confirm-folio').click();
    await expect(page.locator('#btn-step1-mesa')).toBeVisible({ timeout: 5000 });
    await page.locator('#btn-step1-mesa').click();
    await page.locator('#pos-cliente-orden-nombre').fill('Mesa 4 E2E');
    await page.locator('#pos-cliente-orden-telefono').fill('3319998877');
    await page.locator('#pos-payment-methods button[data-method="Efectivo"]').click();
    await page.locator('#pos-cash-received').fill('30');
    const resMesa = await submitWithOperatorPin(page.locator('#btn-exec-confirm-venta'));
    expect(resMesa.status()).toBe(201);
    const bodyMesa = await resMesa.json();
    expect(bodyMesa.folio?.tipoCanal || bodyMesa.folio?.canal || bodyMesa.tipoCanal).toBe('Mesa');
    expect(bodyMesa.folio?.telefonoClienteOrden).toBe('3319998877');
    await expect(page.locator('#sale-completed-modal')).toBeVisible({ timeout: 10000 });
    await page.locator('#btn-sale-view-receipt').click();
    await expect(page.locator('#ticket-preview-modal')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ticket-preview-modal')).toContainText('*** MESA / COMER AQUI ***');
    await expect(page.locator('#ticket-preview-modal')).toContainText('3319998877');
    await closeTicketPreviewIfOpen();
    if (await page.locator('#btn-sale-done').isVisible().catch(() => false)) {
      await page.locator('#btn-sale-done').click();
    }
  });

  test('4. Domicilio (En Ruta): crear 2 pendientes, liquidar 1 individual y 1 en lote (v95)', async () => {
    test.setTimeout(120_000);
    await page.waitForTimeout(61_000);
    for (const cli of [
      { tel: '3311110001', nombre: 'Cliente E2E Uno', dir: 'Calle Uno 101', cruces: 'Entre A y B', paga: '50' },
      { tel: '3311110002', nombre: 'Cliente E2E Dos', dir: 'Calle Dos 202', cruces: 'Entre C y D', paga: '100' }
    ]) {
      await addProductBySearch('AMERICANO');
      await page.locator('#btn-confirm-folio').click();
      await page.locator('#btn-step1-domicilio').click();
      await page.locator('#step2-dom-telefono').fill(cli.tel);
      await page.locator('#step2-dom-nombre').fill(cli.nombre);
      await page.locator('#step2-dom-direccion').fill(cli.dir);
      await page.locator('#step2-dom-cruces').fill(cli.cruces);
      await page.locator('#btn-step2-next').click();
      await page.locator('#btn-dom-contra-entrega').click();
      await page.locator('#pos-domicilio-paga-con').fill(cli.paga);
      const domRes = await submitWithOperatorPin(page.locator('#btn-exec-confirm-venta'));
      expect(domRes.status()).toBe(201);
      await expect(page.locator('#sale-completed-modal')).toBeVisible({ timeout: 10000 });
      await page.locator('#btn-sale-done').click();
    }

    await page.locator('#btn-pending-balances').click();
    await expect(page.locator('#pending-balances-modal')).toBeVisible({ timeout: 10000 });
    const e2eCards = page.locator('#pending-balances-list .pending-balance-card', { hasText: 'Cliente E2E' });
    await expect(e2eCards).toHaveCount(2);

    // Liquidar primero individualmente en Efectivo
    await e2eCards.first().locator('button:has-text("Confirmar método de pago")').click();
    await expect(page.locator('#confirm-pay-method-modal')).toBeVisible({ timeout: 10000 });
    const cpmRes1 = await submitWithOperatorPin(page.locator('#btn-exec-cpm-modal'), e2eCashierPin, '/liquidar');
    expect(cpmRes1.status()).toBe(200);
    await expect(page.locator('#ticket-preview-modal')).toBeVisible({ timeout: 10000 });
    await closeTicketPreviewIfOpen();

    // Queda 1 pendiente E2E -> long-press para selección en lote y liquidación (v95)
    await expect(e2eCards).toHaveCount(1);
    const remainingCard = e2eCards.first();
    await expect(remainingCard).toBeVisible();
    await remainingCard.dispatchEvent('pointerdown', { button: 0, clientX: 20, clientY: 20 });
    await page.waitForTimeout(600);
    await remainingCard.dispatchEvent('pointerup');

    await expect(page.locator('#bulk-bar-modal')).toBeVisible({ timeout: 5000 });
    await page.locator('#btn-bulk-liquidate-modal').click();
    await expect(page.locator('#bulk-liquidate-modal')).toBeVisible({ timeout: 5000 });
    await page.locator('#btn-exec-bulk-liquidate').click();

    // Validar fix v95: barra flotante oculta y 0 pendientes E2E
    await expect(page.locator('#bulk-bar-modal')).toBeHidden({ timeout: 10000 });
    await expect(e2eCards).toHaveCount(0, { timeout: 10000 });
    const pbModal = page.locator('#pending-balances-modal');
    if (await pbModal.isVisible().catch(() => false)) {
      await pbModal.locator('button:has-text("Cerrar"), .btn-modal-close').first().click().catch(() => {});
    }
    await expect(page.locator('#ticket-preview-modal')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ticket-preview-modal')).toContainText('COMPROBANTE LIQUIDACION REPARTO');
    await closeTicketPreviewIfOpen();
  });

  test('5. Pasteles para Eventos: alta con anticipo ($200) y liquidación de saldo ($300)', async () => {
    await page.locator('#pos-category-pills button', { hasText: /pasteles/i }).first().click();
    await page.locator('#pos-product-grid .pe-event-banner').click();
    await expect(page.locator('#pastel-evento-modal')).toBeVisible({ timeout: 10000 });

    await page.locator('#pe-items-list textarea.pe-item-desc').first().fill('Pastel E2E 20 personas');
    await page.locator('#pe-items-list input[type="number"]').last().fill('500');
    await page.locator('#pe-cliente-tel').fill('3311110003');
    await page.locator('#pe-cliente-nombre').fill('Evento E2E');

    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const isoLocal = new Date(tomorrow.getTime() - tomorrow.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    await page.locator('#pe-fecha-entrega').fill(isoLocal);

    await page.locator('#pe-anticipo-monto').fill('200');
    const [resPastel] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/folios') && r.request().method() === 'POST'),
      page.locator('#btn-save-pe-modal').click()
    ]);
    const pastelBody = await resPastel.text();
    if (resPastel.status() === 201) {
      await expect(page.locator('#ticket-preview-modal')).toBeVisible({ timeout: 10000 });
      await closeTicketPreviewIfOpen();

      // Ir a Pedidos Pendientes y liquidar saldo restante ($300)
      await page.locator('#tab-pos-programados').click();
      const card = page.locator('#pos-programados-list .programado-card', { hasText: 'Evento E2E' }).filter({ hasText: '$300.00' }).first();
      await expect(card).toBeVisible({ timeout: 10000 });
      await card.locator('button:has-text("Confirmar método de pago"), button:has-text("Liquidar")').first().click();
      await expect(page.locator('#confirm-pay-method-modal')).toBeVisible({ timeout: 10000 });
      const cpmResPastel = await submitWithOperatorPin(page.locator('#btn-exec-cpm-modal'), e2eCashierPin, '/liquidar');
      expect(cpmResPastel.status()).toBe(200);
      await expect(page.locator('#ticket-preview-modal')).toBeVisible({ timeout: 10000 });
      await closeTicketPreviewIfOpen();

      await page.locator('#tab-pos-venta').click();
    } else {
      suiteFailures.push(`Test 5 Pasteles POST /api/folios -> HTTP ${resPastel.status()} ${pastelBody}`);
      await page.evaluate(() => document.getElementById('pastel-evento-modal')?.close());
    }
  });

  test('6. Facturación (RequiereFactura): separar venta de ordinaria y listar en Facturas Pendientes', async () => {
    await addProductBySearch('ESPRESSO');
    await page.locator('#btn-confirm-folio').click();
    await page.locator('#btn-step1-mostrador').click();
    await page.locator('#pos-requiere-factura').check();
    await page.locator('#pos-cash-received').fill('30');
    const resFactura = await submitWithOperatorPin(page.locator('#btn-exec-confirm-venta'));
    expect(resFactura.status()).toBe(201);
    await expect(page.locator('#sale-completed-modal')).toBeVisible({ timeout: 10000 });
    await page.locator('#btn-sale-done').click();

    await page.locator('#tab-pos-facturas').click();
    await expect(page.locator('#pos-facturas-list .programado-card').first()).toBeVisible({ timeout: 10000 });
    await page.locator('#tab-pos-venta').click();
  });

  test('7. Movimientos de Caja: Entrada ($100.00), Salida ($40.00), PIN y Exportar Excel', async () => {
    test.setTimeout(120_000);
    await page.waitForTimeout(61_000);
    await page.locator('#btn-caja-movimientos').click();
    await expect(page.locator('#caja-movimientos-modal')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#btn-caja-mov-export')).toBeVisible({ timeout: 5000 });

    await page.locator('#tab-caja-entrada').click();
    await page.locator('#caja-mov-monto').fill('100');
    await page.locator('#caja-mov-motivo').fill('Fondo adicional E2E');
    const movRes1 = await submitWithOperatorPin(page.locator('#btn-caja-mov-submit'), e2eCashierPin, '/api/caja/movimientos');
    expect(movRes1.status()).toBe(201);
    await expect(page.locator('#caja-mov-tbody')).toContainText('Fondo adicional E2E');
    await expect(page.locator('#caja-mov-tbody .mov-tipo-badge.is-entrada').first()).toBeVisible();

    await page.locator('#tab-caja-salida').click();
    await page.locator('#caja-mov-monto').fill('40');
    await page.locator('#caja-mov-motivo').fill('Compra hielo E2E');
    const movRes2 = await submitWithOperatorPin(page.locator('#btn-caja-mov-submit'), e2eCashierPin, '/api/caja/movimientos');
    expect(movRes2.status()).toBe(201);
    await expect(page.locator('#caja-mov-tbody')).toContainText('Compra hielo E2E');
    await expect(page.locator('#caja-mov-tbody .mov-tipo-badge.is-salida').first()).toBeVisible();

    await page.locator('#btn-close-caja-mov').click();
  });

  test('7b. Flujo completo TomaOrdenes -> PendienteValidacionCaja -> Validación en Caja', async ({ request }) => {
    test.setTimeout(120_000);
    await page.waitForTimeout(61_000);
    const tomaPin = String(Math.floor(200000 + Math.random() * 700000));
    const authHeaders = { Authorization: `Bearer ${superAdminToken}` };
    const createTomaRes = await request.post('/api/superadmin/usuarios', {
      headers: authHeaders,
      data: { nombre: 'E2E TomaOrdenes', rol: 'TomaOrdenes', pin: tomaPin }
    });
    expect(createTomaRes.status()).toBe(201);
    tomaUserId = (await createTomaRes.json()).id;

    try {
      await addProductBySearch('AMERICANO');
      await page.locator('#btn-confirm-folio').click();
      await page.locator('#btn-step1-mostrador').click();
      await page.locator('#pos-cliente-orden-nombre').fill('Cliente Prueba E2E Uno');
      await page.locator('#pos-cash-received').fill('30');

      const tomaFolioRes = await submitWithOperatorPin(page.locator('#btn-exec-confirm-venta'), tomaPin);
      expect(tomaFolioRes.status()).toBe(201);
      const tomaFolioBody = await tomaFolioRes.json();
      const createdFolio = tomaFolioBody.folio;
      expect(createdFolio.estado).toBe('PendienteValidacionCaja');
      expect(createdFolio.validadoPorCaja).toBe(false);
      expect(createdFolio.nombreClienteOrden).toBe('Cliente Prueba E2E Uno');

      await expect(page.locator('#sale-completed-modal')).toBeVisible({ timeout: 10000 });
      await page.locator('#btn-sale-done').click();

      // Crear segundo folio pendiente por TomaOrdenes para validar ambos en lote
      await addProductBySearch('AMERICANO');
      await page.locator('#btn-confirm-folio').click();
      await page.locator('#btn-step1-mostrador').click();
      await page.locator('#pos-cliente-orden-nombre').fill('Cliente Prueba E2E Dos');
      await page.locator('#pos-cash-received').fill('30');

      const tomaFolioRes2 = await submitWithOperatorPin(page.locator('#btn-exec-confirm-venta'), tomaPin);
      expect(tomaFolioRes2.status()).toBe(201);
      const createdFolio2 = (await tomaFolioRes2.json()).folio;
      expect(createdFolio2.estado).toBe('PendienteValidacionCaja');

      await expect(page.locator('#sale-completed-modal')).toBeVisible({ timeout: 10000 });
      await page.locator('#btn-sale-done').click();

      const [pendRes, prevRes] = await Promise.all([
        request.get('/api/folios/pendientes-validacion', { headers: authHeaders }),
        request.get('/api/cortes/preview-x', { headers: authHeaders })
      ]);
      expect(pendRes.ok()).toBe(true);
      expect(prevRes.ok()).toBe(true);
      const pendList = await pendRes.json();
      const prevData = await prevRes.json();
      expect(Array.isArray(pendList) && pendList.some((f) => f.id === createdFolio.id)).toBe(true);
      expect(Array.isArray(pendList) && pendList.some((f) => f.id === createdFolio2.id)).toBe(true);
      expect(Number(prevData.foliosPendientesValidacion)).toBeGreaterThanOrEqual(2);

      // Verificar rechazo 403 en backend si se intenta validar con PIN de TomaOrdenes
      const forbiddenBatchRes = await request.post('/api/folios/validar-pagos-caja-lote', {
        headers: authHeaders,
        data: {
          items: [
            { folioId: createdFolio.id, metodoPago: 'Efectivo' },
            { folioId: createdFolio2.id, metodoPago: 'Efectivo' }
          ],
          pin: tomaPin
        }
      });
      expect(forbiddenBatchRes.status()).toBe(403);

      // Seleccionar ambos folios con checkboxes y validar en lote con PIN de Cajera
      await page.locator('#btn-validar-pagos').click();
      const valModal = page.locator('#caja-validacion-modal');
      await expect(valModal).toBeVisible({ timeout: 10000 });

      const card1 = valModal.locator('.caja-val-card', { hasText: 'Cliente Prueba E2E Uno' }).first();
      const card2 = valModal.locator('.caja-val-card', { hasText: 'Cliente Prueba E2E Dos' }).first();
      await expect(card1).toBeVisible({ timeout: 10000 });
      await expect(card2).toBeVisible({ timeout: 10000 });

      await card1.locator('.caja-val-card-check').check();
      await card2.locator('.caja-val-card-check').check();
      await expect(page.locator('#caja-val-selection-summary')).toContainText('2 seleccionado(s)');
      await expect(page.locator('#btn-caja-val-batch')).toBeEnabled();

      // Abrir PIN Pad, probar PIN de TomaOrdenes -> debe mostrar error en UI sin validar
      await page.locator('#btn-caja-val-batch').click();
      const pinDialog = page.locator('#operator-pin-modal');
      await expect(pinDialog).toBeVisible({ timeout: 5000 });
      for (const ch of String(tomaPin)) {
        await pinDialog.locator(`.pin-key-btn[data-digit="${ch}"]`).click();
      }
      if (String(tomaPin).length < 8) {
        await pinDialog.locator('#btn-pin-pad-confirm').click();
      }
      await expect(pinDialog.locator('#pin-pad-error')).toBeVisible({ timeout: 5000 });
      await expect(pinDialog.locator('#pin-pad-error')).toContainText('Toma de Órdenes no está autorizado');

      // Ingresar PIN de Cajera para aprobar ambos folios en lote
      const [batchRes] = await Promise.all([
        page.waitForResponse((r) => r.url().includes('/api/folios/validar-pagos-caja-lote') && r.request().method() === 'POST'),
        (async () => {
          for (const ch of String(e2eCashierPin)) {
            await pinDialog.locator(`.pin-key-btn[data-digit="${ch}"]`).click();
          }
          if (String(e2eCashierPin).length < 8) {
            await pinDialog.locator('#btn-pin-pad-confirm').click();
          }
        })()
      ]);
      expect(batchRes.status()).toBe(200);
      const batchJson = await batchRes.json();
      expect(Array.isArray(batchJson.folios)).toBe(true);
      expect(batchJson.folios.length).toBe(2);
      expect(batchJson.folios.every((f) => f.estado === 'Pagada' && f.validadoPorCaja === true)).toBe(true);
      await page.locator('#btn-caja-val-close').click();

      const postPrevRes = await request.get('/api/cortes/preview-x', { headers: authHeaders });
      expect(postPrevRes.ok()).toBe(true);
      const postPrev = await postPrevRes.json();
      expect(Number(postPrev.totalMostrador)).toBeCloseTo(Number(prevData.totalMostrador) + 60, 2);
      const vendedorEntry = (postPrev.ventasPorVendedor || []).find((v) => v.nombre === 'E2E TomaOrdenes');
      expect(vendedorEntry).toBeTruthy();
      expect(Number(vendedorEntry.totalVendido)).toBeGreaterThanOrEqual(60);
    } finally {
      if (tomaUserId) {
        await request.patch(`/api/superadmin/usuarios/${tomaUserId}/estado`, {
          headers: authHeaders,
          data: { activo: false }
        }).catch(() => {});
        tomaUserId = null;
      }
    }
  });

  test('7c. Pizza con Ingrediente Extra (+$21.00) y nota obligatoria + EnRuta de TomaOrdenes', async ({ request }) => {
    // 1. Abrir PIZZA CH, activar Ingrediente Extra (+$21.00) sin nota -> debe bloquear y mostrar error
    await addProductBySearch('PIZZA CH');
    const pizzaModal = page.locator('#pizza-modifier-modal');
    await expect(pizzaModal).toBeVisible({ timeout: 10000 });
    await pizzaModal.locator('#pizza-flavor-grid button', { hasText: 'HAWAIANA' }).first().click();
    await pizzaModal.locator('#btn-pizza-extra-plus').click();
    await expect(pizzaModal.locator('#pizza-extra-qty')).toHaveText('1');
    await expect(pizzaModal.locator('#pizza-kitchen-note')).toHaveClass(/pizza-note-required/);

    await pizzaModal.locator('#btn-add-pizza-to-cart').click();
    await expect(pizzaModal).toBeVisible();
    await expect(pizzaModal.locator('#pizza-note-error')).toBeVisible();
    await expect(pizzaModal.locator('#pizza-note-error')).toContainText('Indica en la nota qué ingrediente extra pidió el cliente.');

    // 2. Capturar nota obligatoria -> permite agregar con +$21.00 ($145 + $21 = $166) y registrar folio
    await pizzaModal.locator('#pizza-kitchen-note').fill('Extra champiñones y piña');
    await pizzaModal.locator('#btn-add-pizza-to-cart').click();
    await expect(pizzaModal).toBeHidden({ timeout: 5000 });
    await expect(page.locator('#pos-saldo')).toContainText('$166.00');

    await page.locator('#btn-confirm-folio').click();
    await page.locator('#btn-step1-mostrador').click();
    await page.locator('#pos-cash-received').fill('200');
    const pizzaFolioRes = await submitWithOperatorPin(page.locator('#btn-exec-confirm-venta'));
    expect(pizzaFolioRes.status()).toBe(201);
    await expect(page.locator('#sale-completed-modal')).toBeVisible({ timeout: 10000 });
    await page.locator('#btn-sale-done').click();

    // 3. Backend HTTP 400 si se intenta enviar Ingrediente Extra sin nota de cocina
    const authHeaders = { Authorization: `Bearer ${superAdminToken}` };
    const badExtraRes = await request.post('/api/folios', {
      headers: authHeaders,
      data: {
        tipoCanal: 'Mostrador',
        casoOperativo: 'Mostrador',
        origenPedido: 'Mostrador',
        anticipo: 166,
        metodoPago: 'Efectivo',
        detalles: [{ productoId: 315, descripcionLibre: 'PIZZA CH | Sabor: HAWAIANA | Extras: 1x Ingrediente Extra (+$21.00)', cantidad: 1, precioUnitario: 166 }]
      }
    });
    expect(badExtraRes.status()).toBe(400);

    // 4. Pedido EnRuta contra-entrega (MontoPagado = 0) tomado por TomaOrdenes debe quedar en EnRuta (no PendienteValidacionCaja)
    const tomaEnRutaPin = String(Math.floor(200000 + Math.random() * 700000));
    const createTomaRes = await request.post('/api/superadmin/usuarios', {
      headers: authHeaders,
      data: { nombre: 'E2E TomaEnRuta', rol: 'TomaOrdenes', pin: tomaEnRutaPin }
    });
    expect(createTomaRes.status()).toBe(201);
    const tomaEnRutaId = (await createTomaRes.json()).id;
    let enRutaFolioId = null;
    try {
      const enRutaRes = await request.post('/api/folios', {
        headers: authHeaders,
        data: {
          tipoCanal: 'Domicilio',
          casoOperativo: 'Domicilio',
          origenPedido: 'Mostrador',
          anticipo: 0,
          metodoPago: 'Efectivo',
          clienteNombre: 'Cliente E2E EnRuta Toma',
          clienteTelefono: '3311119999',
          clienteDireccion: 'Calle Prueba 999',
          usuarioVendedorId: tomaEnRutaId,
          detalles: [{ productoId: null, descripcionLibre: 'AMERICANO', cantidad: 1, precioUnitario: 30 }]
        }
      });
      expect(enRutaRes.status()).toBe(201);
      const enRutaJson = await enRutaRes.json();
      enRutaFolioId = enRutaJson.folio.id;
      expect(enRutaJson.folio.estado).toBe('EnRuta');
      expect(enRutaJson.folio.validadoPorCaja).toBe(true);
      expect(enRutaJson.folio.usuarioVendedorId).toBe(tomaEnRutaId);
    } finally {
      if (enRutaFolioId) {
        await request.patch(`/api/folios/${enRutaFolioId}/cancelar`, {
          headers: authHeaders,
          data: { motivo: 'Limpieza E2E Test 7c', pin: e2eCashierPin }
        }).catch(() => {});
      }
      await request.patch(`/api/superadmin/usuarios/${tomaEnRutaId}/estado`, {
        headers: authHeaders,
        data: { activo: false }
      }).catch(() => {});
    }
  });

  test('7d. Búsqueda de tickets por periodo y Edición atómica con Baja/Reemplazo', async ({ request }) => {
    test.setTimeout(120_000);
    await page.waitForTimeout(61_000);
    const authHeaders = { Authorization: `Bearer ${superAdminToken}` };
    const prePrevRes = await request.get('/api/cortes/preview-x', { headers: authHeaders });
    expect(prePrevRes.ok()).toBe(true);
    const prePrev = await prePrevRes.json();

    // 1. Abrir buscador desde Caja y consultar /api/folios/buscar
    const [buscarRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/folios/buscar') && r.request().method() === 'GET'),
      page.locator('#btn-buscar-tickets').click()
    ]);
    expect(buscarRes.status()).toBe(200);
    const buscarJson = await buscarRes.json();
    expect(Array.isArray(buscarJson.items)).toBe(true);

    const valModal = page.locator('#buscar-tickets-modal');
    await expect(valModal).toBeVisible({ timeout: 10000 });
    const targetRow = valModal.locator('#bt-results-tbody tr', { hasText: 'Pagada' }).filter({ hasText: '$30.00' }).first();
    await expect(targetRow).toBeVisible({ timeout: 10000 });
    const origFolioText = (await targetRow.locator('td').first().innerText()).replace('#', '').trim();
    const origNum = Number(origFolioText);

    // 2. Pulsar Editar Ticket, capturar motivo >= 5 chars y confirmar con PIN de Cajera
    await targetRow.locator('button:has-text("Editar Ticket")').click();
    await expect(page.locator('#bt-edit-reason-box')).toBeVisible({ timeout: 5000 });
    await page.locator('#bt-edit-motivo-input').fill('Corrección de prueba E2E v108');
    await page.locator('#btn-bt-confirm-reason').click();

    const pinDialog = page.locator('#operator-pin-modal');
    await expect(pinDialog).toBeVisible({ timeout: 10000 });
    for (const d of String(e2eCashierPin)) {
      await pinDialog.locator(`.pin-key-btn[data-digit="${d}"]`).click();
    }
    await pinDialog.locator('#btn-pin-pad-confirm').click();

    await expect(page.locator('#pos-edit-banner')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#pos-saldo')).toContainText('$30.00');

    // 3. Agregar BISQUET ($16.00) -> total $46.00 y registrar reemplazo
    await addProductBySearch('BISQUET');
    await expect(page.locator('#pos-saldo')).toContainText('$46.00');

    await page.locator('#btn-confirm-folio').click();
    await page.locator('#btn-step1-mostrador').click();
    await page.locator('#pos-cash-received').fill('50');
    const repRes = await submitWithOperatorPin(page.locator('#btn-exec-confirm-venta'));
    expect(repRes.status()).toBe(201);
    const repJson = await repRes.json();
    const newFolio = repJson.folio;
    expect(newFolio.estado).toBe('Pagada');
    expect(newFolio.folioOrigenId).toBeTruthy();
    expect(newFolio.motivoEdicion).toBe('Corrección de prueba E2E v108');

    await expect(page.locator('#sale-completed-modal')).toBeVisible({ timeout: 10000 });
    await page.locator('#btn-sale-done').click();
    await expect(page.locator('#pos-edit-banner')).toBeHidden({ timeout: 5000 });

    // 4. Confirmar que el folio original quedó en Reemplazada y el Corte X refleja solo la diferencia (+$16.00)
    const origCheckRes = await request.get(`/api/folios/numero/${origNum}`, { headers: authHeaders });
    expect(origCheckRes.ok()).toBe(true);
    const origJson = await origCheckRes.json();
    const origCheck = origJson?.folio || origJson;
    expect(origCheck.estado).toBe('Reemplazada');
    expect(origCheck.folioReemplazoId).toBe(newFolio.id);

    const postPrevRes = await request.get('/api/cortes/preview-x', { headers: authHeaders });
    expect(postPrevRes.ok()).toBe(true);
    const postPrev = await postPrevRes.json();
    expect(Number(postPrev.totalMostrador)).toBeCloseTo(Number(prePrev.totalMostrador) + 16, 2);

    // Verificar endpoint de sugerencias predictivas (v110)
    const sugRes = await request.get('/api/pos/sugerencias-texto', { headers: authHeaders });
    expect(sugRes.status()).toBe(200);
    const sugJson = await sugRes.json();
    expect(Array.isArray(sugJson.clientes)).toBe(true);
    expect(Array.isArray(sugJson.notasCocina)).toBe(true);
    expect(Array.isArray(sugJson.motivosCaja)).toBe(true);
    expect(Array.isArray(sugJson.motivosEdicion)).toBe(true);
    expect(sugJson.motivosCaja.some((m) => m.includes('Fondo adicional E2E'))).toBe(true);
    expect(sugJson.notasCocina.some((n) => n.includes('Extra champiñones'))).toBe(true);
    expect(sugJson.motivosEdicion.some((m) => m.includes('Corrección de prueba E2E'))).toBe(true);

    // Verificar validación offline de PIN (v110) con padrón sincronizado y sin trabar el botón
    const offlineOpsCount = await page.evaluate(() => {
      try {
        const raw = localStorage.getItem('incontro_offline_operators_v1');
        const arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr.length : 0;
      } catch {
        return 0;
      }
    });
    expect(offlineOpsCount).toBeGreaterThan(0);

    await context.setOffline(true);
    try {
      await addProductBySearch('BISQUET');
      await page.locator('#btn-confirm-folio').click();
      await page.locator('#btn-step1-mostrador').click();
      await page.locator('#pos-cash-received').fill('20');
      await page.locator('#btn-exec-confirm-venta').click();
      const offlinePinDialog = page.locator('#operator-pin-modal');
      await expect(offlinePinDialog).toBeVisible({ timeout: 10000 });
      for (const d of String(e2eCashierPin)) {
        await offlinePinDialog.locator(`.pin-key-btn[data-digit="${d}"]`).click();
      }
      await offlinePinDialog.locator('#btn-pin-pad-confirm').click();
      await expect(page.locator('#sale-completed-modal')).toBeVisible({ timeout: 10000 });
      await expect(page.locator('#sale-completed-subtitle')).toContainText('offline');
      await expect(page.locator('#btn-exec-confirm-venta')).not.toHaveText('Registrando e imprimiendo...');
      await page.locator('#btn-sale-done').click();
    } finally {
      await context.setOffline(false);
    }
    await page.waitForTimeout(1500);
  });

  test('8. Corte X y Corte Z: cuadre matemático y cierre limpio de turno', async ({ request }) => {
    const [previewRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/cortes/preview-x') && r.request().method() === 'GET'),
      page.locator('#tab-pos-cortes').click()
    ]);
    const summaryBox = page.locator('#pos-panel-cortes .summary-box');
    await expect(summaryBox).toBeVisible({ timeout: 10000 });
    await expect(summaryBox).toContainText('Fondo Inicial: $1000.00');
    await expect(summaryBox).toContainText('+Entradas: $100.00 | -Salidas: $40.00');
    await expect(summaryBox).toContainText('Ventas enviadas a Facturación: -$30.00');
    await expect(summaryBox).toContainText('Mesas: $');

    const previewData = await previewRes.json();
    expect(Number(previewData.totalMesa)).toBeGreaterThanOrEqual(30);
    expect(Number(previewData.totalFacturasExcluidas)).toBeGreaterThanOrEqual(30);
    expect(Number(previewData.totalGeneralConFacturas)).toBeGreaterThanOrEqual(Number(previewData.totalMostrador) + 30);
    const expectedCash = Number(previewData.fondoInicial || 0) + Number(previewData.totalEfectivo || 0) + Number(previewData.entradasEfectivo || 0) - Number(previewData.salidasEfectivo || 0);
    expect(Number(previewData.efectivoEsperado)).toBeCloseTo(expectedCash, 2);
    console.log('CORTE_X_PREVIEW_JSON:', JSON.stringify(previewData));

    // Ejecutar Corte X
    const resXPromise = page.waitForResponse((r) => r.url().includes('/api/cortes/ejecutar') && r.request().method() === 'POST');
    await page.locator('#pos-panel-cortes button:has-text("Ejecutar Corte Parcial (X)")').click();
    const confirmModalBtnX = page.locator('dialog.pos-modal[open] .pos-modal-btn-primary, dialog.pos-modal[open] .pos-modal-btn-danger').first();
    if (await confirmModalBtnX.isVisible({ timeout: 800 }).catch(() => false)) {
      await confirmModalBtnX.click();
    }
    const resX = await resXPromise;
    expect(resX.status()).toBe(201);

    // Confirmar que ya no existe el checkbox de arrastre de fondo para el siguiente turno
    await expect(page.locator('#pos-panel-cortes input[type="checkbox"]')).toHaveCount(0);

    const resZPromise = page.waitForResponse((r) => r.url().includes('/api/cortes/ejecutar') && r.request().method() === 'POST');
    await page.locator('#pos-panel-cortes button:has-text("Ejecutar Corte Final (Z)")').click();
    const confirmModalBtnZ = page.locator('dialog.pos-modal[open] .pos-modal-btn-primary, dialog.pos-modal[open] .pos-modal-btn-danger').first();
    if (await confirmModalBtnZ.isVisible({ timeout: 800 }).catch(() => false)) {
      await confirmModalBtnZ.click();
    }
    const resZ = await resZPromise;
    expect(resZ.status()).toBe(201);

    // Volver a Caja y confirmar que exige apertura de nuevo turno arrancando en $0.00
    await page.locator('#tab-pos-venta').click();
    await expect(page.locator('#caja-apertura-modal')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#caja-apertura-fondo-previo')).toContainText('$0.00');
    const turnoPostZRes = await request.get('/api/caja/turno-actual', {
      headers: { Authorization: `Bearer ${superAdminToken}` }
    });
    expect(turnoPostZRes.ok()).toBe(true);
    const turnoPostZ = await turnoPostZRes.json();
    expect(Number(turnoPostZ.fondoSugeridoCorteAnterior || 0)).toBe(0);
  });

  test('9. Validación administrativa: paginación en Reportes, aislamiento SuperAdmin y diagnóstico HA', async () => {
    await page.goto('/');
    await expect(page.locator('#nav-admin')).toBeVisible({ timeout: 10000 });
    await page.locator('#nav-admin').click();
    await expect(page.locator('#admin-panel-dashboard')).toBeVisible({ timeout: 10000 });

    // Confirmar que Control Interno está oculto
    await expect(page.locator('#tab-admin-movimientos')).toBeHidden();

    // 1. Reportes Administrativos: KPIs en fila horizontal + paginación
    await page.locator('#tab-admin-reportes').click();
    await expect(page.locator('#admin-panel-reportes .dash-kpi-grid')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#admin-panel-reportes .audit-pagination-bar').first()).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#admin-panel-reportes .audit-page-size-select').first()).toHaveValue('50');

    // 2. Usuarios y Cajeras: sin rol SuperAdmin en UI y aislamiento 403 en backend para Admin
    await page.locator('#tab-admin-usuarios').click();
    await expect(page.locator('#admin-panel-usuarios')).toBeVisible({ timeout: 10000 });
    const roleOptions = await page.locator('#au-rol option').allTextContents();
    expect(roleOptions).not.toContain('SuperAdmin');

    const adminIsolationResult = await page.evaluate(async () => {
      const token = sessionStorage.getItem('panaderia_pos_jwt');
      const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
      const tempUser = `e2e_admin_${Date.now()}`;
      const tempPin = String(Math.floor(100000 + Math.random() * 899999));

      const createRes = await fetch('/api/superadmin/usuarios', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          nombre: 'Admin Temporal E2E',
          rol: 'Administrador',
          pin: tempPin,
          username: tempUser,
          password: 'E2eTempPass!123'
        })
      });
      if (!createRes.ok) return { step: 'create', status: createRes.status };
      const created = await createRes.json();

      try {
        const loginRes = await fetch('/api/auth/login-remoto', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: tempUser, password: 'E2eTempPass!123', recordarDispositivo: false })
        });
        const loginData = await loginRes.json();
        const adminHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${loginData.token}` };

        const listRes = await fetch('/api/superadmin/usuarios', { headers: adminHeaders });
        const listData = await listRes.json();
        const hasSuperAdmin = Array.isArray(listData) && listData.some((u) => u.rol === 'SuperAdmin');

        const escalateRes = await fetch('/api/superadmin/usuarios', {
          method: 'POST',
          headers: adminHeaders,
          body: JSON.stringify({ nombre: 'Intento Escalada', rol: 'SuperAdmin', pin: '258369' })
        });

        return { ok: true, hasSuperAdmin, escalateStatus: escalateRes.status };
      } finally {
        await fetch(`/api/superadmin/usuarios/${created.id}`, { method: 'DELETE', headers }).catch(() => {});
      }
    });
    expect(adminIsolationResult.ok).toBe(true);
    expect(adminIsolationResult.hasSuperAdmin).toBe(false);
    expect(adminIsolationResult.escalateStatus).toBe(403);

    // 3. SuperAdmin -> Estado HA y Nodos -> Actualizar diagnóstico
    await page.goto('/');
    await expect(page.locator('#nav-superadmin')).toBeVisible({ timeout: 10000 });
    await page.locator('#nav-superadmin').click();
    await expect(page.locator('#tab-sa-ha')).toBeVisible({ timeout: 10000 });
    await page.locator('#tab-sa-ha').click();
    await expect(page.locator('#sa-panel-ha')).toBeVisible({ timeout: 10000 });

    const [healthRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/health') && r.request().method() === 'GET'),
      page.locator('#btn-sa-refresh-ha').click()
    ]);
    expect(healthRes.status()).toBe(200);
    await expect(page.locator('#ha-nodoa-status')).toContainText('200 OK');
    await expect(page.locator('#ha-last-checked')).toContainText('Última verificación:');
  });

  test('10. Extras Configurables en POS: modal #producto-extras-modal suma precio base + extras (v111)', async ({ request }) => {
    const token = await page.evaluate(() => sessionStorage.getItem('panaderia_pos_jwt'));
    expect(token).toBeTruthy();

    const syncRes = await request.get('/api/catalogo/sync', {
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(syncRes.status()).toBe(200);
    const syncData = await syncRes.json();
    const cat = syncData.categorias?.find((c) => c.activo !== false) || syncData.categorias?.[0];
    expect(cat?.id).toBeTruthy();

    const prodCode = `POS-EXT-${Date.now().toString().slice(-5)}`;
    const createProdRes = await request.post('/api/catalogo/productos', {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        codigo: prodCode,
        nombre: `Bebida Extras ${prodCode}`,
        precio: 60,
        categoriaId: cat.id,
        esPrecioAbierto: false,
        activo: true,
        tieneExtras: true
      }
    });
    expect([200, 201]).toContain(createProdRes.status());
    const prod = await createProdRes.json();

    await request.post(`/api/catalogo/productos/${prod.id}/extras`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { nombre: 'Canela E2E', precio: 0, permiteCantidad: false, orden: 1, activo: true }
    });
    await request.post(`/api/catalogo/productos/${prod.id}/extras`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { nombre: 'Leche Almendra E2E', precio: 18, permiteCantidad: false, orden: 2, activo: true }
    });

    await request.post('/api/caja/abrir', {
      headers: { Authorization: `Bearer ${token}` },
      data: { fondoInicial: 0, notaApertura: 'Apertura temporal E2E v111' }
    });

    try {
      await page.goto('/');
      await expect(page.locator('#nav-pos')).toBeVisible({ timeout: 10000 });
      await page.locator('#nav-pos').click();

      await page.locator('#pos-search-input').fill(`Bebida Extras ${prodCode}`);
      const prodCard = page.locator('#pos-product-grid button', { hasText: `Bebida Extras ${prodCode}` }).first();
      await expect(prodCard).toBeVisible({ timeout: 10000 });
      await prodCard.click();

      await expect(page.locator('#producto-extras-modal')).toBeVisible({ timeout: 5000 });
      await page.locator('.pos-extra-card', { hasText: 'Canela E2E' }).click();
      await page.locator('.pos-extra-card', { hasText: 'Leche Almendra E2E' }).click();
      await page.locator('#pos-extras-nota').fill('Poco hielo E2E');
      await expect(page.locator('#pos-extras-total-price')).toContainText('$78.00');
      await page.locator('#btn-confirm-producto-extras').click();

      await expect(page.locator('#pos-cart-items')).toContainText('Canela E2E (Gratis)');
      await expect(page.locator('#pos-cart-items')).toContainText('Leche Almendra E2E (+$18.00)');
      await expect(page.locator('#pos-cart-items')).toContainText('$78.00');
    } finally {
      const extListRes = await request.get(`/api/catalogo/productos/${prod.id}/extras`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (extListRes.ok()) {
        const extList = await extListRes.json();
        for (const e of extList) {
          await request.delete(`/api/catalogo/productos/${prod.id}/extras/${e.id}`, {
            headers: { Authorization: `Bearer ${token}` }
          }).catch(() => {});
        }
      }
      await request.put(`/api/catalogo/productos/${prod.id}`, {
        headers: { Authorization: `Bearer ${token}` },
        data: {
          codigo: prodCode,
          nombre: `Bebida Extras ${prodCode}`,
          precio: 60,
          categoriaId: cat.id,
          esPrecioAbierto: false,
          activo: false,
          tieneExtras: false
        }
      }).catch(() => {});
      await request.post('/api/cortes/z', {
        headers: { Authorization: `Bearer ${token}` },
        data: { notas: 'Cierre temporal E2E v111', fondoSalidaContado: 0, imprimir: false }
      }).catch(() => {});
    }
  });

  test('11. v115: Peso por Importe ($), limpieza de teléfono, horario 24h y NIP Cajera en entregas/cancelaciones', async ({ request }) => {
    const token = await page.evaluate(() => sessionStorage.getItem('panaderia_pos_jwt'));
    expect(token).toBeTruthy();
    const authHeaders = { Authorization: `Bearer ${token}` };

    const tomaPin = String(Math.floor(300000 + Math.random() * 600000));
    const tomaRes = await request.post('/api/superadmin/usuarios', {
      headers: authHeaders,
      data: {
        nombre: 'E2E Toma V115',
        rol: 'TomaOrdenes',
        pin: tomaPin
      }
    });
    expect(tomaRes.status()).toBe(201);
    const tomaUser = await tomaRes.json();

    let createdFolioId = null;
    try {
      await page.goto('/');
      await expect(page.locator('#nav-pos')).toBeVisible({ timeout: 10000 });
      await page.locator('#nav-pos').click();

      // Abrir turno si está cerrado
      const aperturaModal = page.locator('#caja-apertura-modal');
      if (await aperturaModal.isVisible().catch(() => false)) {
        await page.locator('#btn-abrir-turno-confirm').click();
        await expect(aperturaModal).toBeHidden({ timeout: 8000 });
      }

      // 1. Peso por Importe ($)
      await page.locator('#pos-search-input').fill('KG CHOUX');
      const kgCard = page.locator('#pos-product-grid button', { hasText: 'KG CHOUX' }).first();
      await expect(kgCard).toBeVisible({ timeout: 10000 });
      await kgCard.click();

      await expect(page.locator('#peso-gramos-modal')).toBeVisible({ timeout: 5000 });
      await page.locator('#btn-peso-mode-monto').click();
      await page.locator('.peso-quick-monto-btn[data-monto="200"]').click();
      await expect(page.locator('#peso-grams-display')).toContainText('g');
      await page.locator('#btn-confirm-peso-modal').click();
      await expect(page.locator('#pos-cart-items')).toContainText('KG CHOUX');

      // 2. Jerarquía tipográfica Sabores vs Extras (Punto 4)
      await page.locator('#pos-search-input').fill('PIZZA CH');
      const pizzaCard = page.locator('#pos-product-grid button', { hasText: 'PIZZA CH' }).first();
      await expect(pizzaCard).toBeVisible({ timeout: 10000 });
      await pizzaCard.click();
      await expect(page.locator('#pizza-modifier-modal')).toBeVisible({ timeout: 5000 });
      await page.locator('#pizza-flavor-grid button', { hasText: 'ALEMANA' }).first().click();
      await page.locator('#btn-pizza-extra-plus').click();
      await page.locator('#pizza-kitchen-note').fill('Extra E2E');
      await page.locator('#btn-add-pizza-to-cart').click();
      await expect(page.locator('#pos-cart-items .item-variant-sabor').first()).toContainText('Sabor:');
      await expect(page.locator('#pos-cart-items .item-extras-line').first()).toContainText('Extras:');

      // 3. Paso 1 directo (Mostrador, Mesa, Domicilio), Casillas grandes, Horario 24h y limpieza teléfono
      await page.locator('#btn-confirm-folio').click();
      await expect(page.locator('#btn-step1-mostrador')).toBeVisible();
      await expect(page.locator('#btn-step1-mesa')).toBeVisible();
      await expect(page.locator('#btn-step1-domicilio')).toBeVisible();

      // Probar Mesa directo a formas de pago (sin Mesas Abiertas)
      await page.locator('#btn-step1-mesa').click();
      await expect(page.locator('#confirm-mesa-mode-box')).toBeHidden();
      await expect(page.locator('#pos-payment-methods')).toBeVisible();
      await page.locator('#btn-step3-back').click();

      await page.locator('#btn-step1-mostrador').click();
      await expect(page.locator('#confirm-venta-items .item-variant-sabor').first()).toContainText('Sabor:');
      await expect(page.locator('#confirm-venta-items .item-extras-line').first()).toContainText('Extras:');
      await expect(page.locator('#pos-es-programado')).toBeVisible();
      await expect(page.locator('#pos-requiere-factura')).toBeVisible();

      await page.locator('#pos-cliente-orden-telefono').fill('3312349999');
      await page.locator('#pos-es-programado').check();
      await page.locator('#pos-fecha-entrega-date').fill('2026-12-20');
      await expect(page.locator('#pos-fecha-entrega-hora')).toBeVisible({ timeout: 3000 });
      await expect(page.locator('#pos-fecha-entrega-hora option')).toHaveCount(24);
      await page.locator('#pos-fecha-entrega-hora').selectOption('18');
      await page.locator('#pos-fecha-entrega-min').selectOption('30');
      await expect(page.locator('#pos-fecha-entrega')).toHaveValue('2026-12-20T18:30');

      await page.locator('#btn-close-confirm-venta-modal').click();
      await expect(page.locator('#confirmar-venta-modal')).toBeHidden({ timeout: 3000 });

      // Reabrir y verificar que teléfono quedó limpio
      await page.locator('#btn-confirm-folio').click();
      await page.locator('#btn-step1-mostrador').click();
      await expect(page.locator('#pos-cliente-orden-telefono')).toHaveValue('');
      await page.locator('#btn-close-confirm-venta-modal').click();

      // 3. Crear folio EnRuta y validar NIP Cajera en confirmar-entrega y cancelar
      const createRes = await request.post('/api/folios', {
        headers: authHeaders,
        data: {
          clienteUuid: crypto.randomUUID(),
          tipoCanal: 'Mostrador',
          casoOperativo: 'Domicilio',
          origenPedido: 'Mostrador',
          metodoPago: 'Efectivo',
          clienteNombre: 'Cliente V115 E2E',
          direccionEntrega: 'Calle Prueba 123',
          pinVendedor: e2eCashierPin,
          detalles: [{ productoId: null, descripcionLibre: 'ESPRESSO', cantidad: 1, precioUnitario: 30 }]
        }
      });
      expect(createRes.status()).toBe(201);
      const created = await createRes.json();
      createdFolioId = created.folio.id;
      const numFolio = created.folio.numeroFolioConsecutivo;

      // TomaOrdenes bloqueado con 403 en confirmar-entrega
      const entregaForbidden = await request.post(`/api/folios/numero/${numFolio}/confirmar-entrega`, {
        headers: authHeaders,
        data: { pin: tomaPin }
      });
      expect(entregaForbidden.status()).toBe(403);

      // Cajera autorizada con 200 en confirmar-entrega
      const entregaOk = await request.post(`/api/folios/numero/${numFolio}/confirmar-entrega`, {
        headers: authHeaders,
        data: { pin: e2eCashierPin }
      });
      expect(entregaOk.status()).toBe(200);

      // TomaOrdenes bloqueado con 403 en cancelar
      const cancelForbidden = await request.patch(`/api/folios/${createdFolioId}/cancelar`, {
        headers: authHeaders,
        data: { motivo: 'Intento TomaOrdenes E2E', pin: tomaPin }
      });
      expect(cancelForbidden.status()).toBe(403);

      // Cajera autorizada con 200 en cancelar
      const cancelOk = await request.patch(`/api/folios/${createdFolioId}/cancelar`, {
        headers: authHeaders,
        data: { motivo: 'Cancelación autorizada E2E v115', pin: e2eCashierPin }
      });
      expect(cancelOk.status()).toBe(200);
    } finally {
      await request.patch(`/api/superadmin/usuarios/${tomaUser.id}/estado`, {
        headers: authHeaders,
        data: { activo: false }
      }).catch(() => {});
      await request.post('/api/cortes/ejecutar', {
        headers: authHeaders,
        data: { tipoCorte: 'Z', notas: 'Cierre E2E v115', fondoSalidaContado: 0 }
      }).catch(() => {});
    }
  });

  test('12. v116: Transferencia pendiente en En Ruta con NIP Cajera, Corte Z sin facturas por zona y Cuenta Abierta en Mesa (2 rondas)', async ({ request }) => {
    const token = await page.evaluate(() => sessionStorage.getItem('panaderia_pos_jwt'));
    expect(token).toBeTruthy();
    const authHeaders = { Authorization: `Bearer ${token}` };

    const tomaPin = String(Math.floor(300000 + Math.random() * 600000));
    const tomaRes = await request.post('/api/superadmin/usuarios', {
      headers: authHeaders,
      data: { nombre: 'E2E Toma V116', rol: 'TomaOrdenes', pin: tomaPin }
    });
    expect(tomaRes.status()).toBe(201);
    const tomaUser = await tomaRes.json();

    try {
      // Asegurar turno abierto
      await request.post('/api/caja/abrir', {
        headers: authHeaders,
        data: { fondoInicial: 500, notas: 'Apertura E2E v116' }
      }).catch(() => {});

      // 1. Transferencia no verificada -> EnRuta (pendiente) y liquidación con NIP de Cajera
      const transfRes = await request.post('/api/folios', {
        headers: authHeaders,
        data: {
          clienteUuid: crypto.randomUUID(),
          tipoCanal: 'Mostrador',
          casoOperativo: 'Mostrador',
          origenPedido: 'Mostrador',
          metodoPago: 'Transferencia',
          transferenciaVerificada: false,
          pinVendedor: e2eCashierPin,
          detalles: [{ productoId: null, descripcionLibre: 'AMERICANO', cantidad: 1, precioUnitario: 35 }]
        }
      });
      expect(transfRes.status()).toBe(201);
      const transfBody = await transfRes.json();
      expect(['EnRuta', 'Abierta']).toContain(transfBody.folio.estado);
      expect(transfBody.folio.estadoPago).toBe('Pendiente');
      expect(Number(transfBody.folio.saldoPendiente)).toBe(35);

      const liqForbidden = await request.post(`/api/folios/${transfBody.folio.id}/liquidar`, {
        headers: authHeaders,
        data: { metodoPago: 'Transferencia', transferenciaVerificada: true, pin: tomaPin }
      });
      expect(liqForbidden.status()).toBe(403);

      const liqOk = await request.post(`/api/folios/${transfBody.folio.id}/liquidar`, {
        headers: authHeaders,
        data: { metodoPago: 'Transferencia', transferenciaVerificada: true, pin: e2eCashierPin }
      });
      expect(liqOk.status()).toBe(200);
      const liqOkBody = await liqOk.json();
      expect(liqOkBody.estado).toBe('Pagada');
      expect(Number(liqOkBody.saldoPendiente)).toBe(0);

      // 2. Folio en canal Mesa con RequiereFactura excluido de zona y guardado en Corte Z (Puntos 7 y 10)
      const facRes = await request.post('/api/folios', {
        headers: authHeaders,
        data: {
          clienteUuid: crypto.randomUUID(),
          tipoCanal: 'Mesa',
          casoOperativo: 'Mostrador',
          origenPedido: 'Mostrador',
          metodoPago: 'Efectivo',
          efectivoRecibido: 100,
          cambio: 0,
          requiereFactura: true,
          nombreClienteOrden: 'E2E Mesa Factura',
          pinVendedor: e2eCashierPin,
          detalles: [{ productoId: null, descripcionLibre: 'PASTEL FACTURA E2E', cantidad: 1, precioUnitario: 100 }]
        }
      });
      expect(facRes.status()).toBe(201);

      const corteZRes = await request.post('/api/cortes/ejecutar', {
        headers: authHeaders,
        data: { tipoCorte: 'Z', notas: 'Corte Z v116 E2E', fondoSalidaContado: 0 }
      });
      expect([200, 201]).toContain(corteZRes.status());
      const corteZBody = await corteZRes.json();
      expect(Number(corteZBody.corte.totalFacturasExcluidas)).toBeGreaterThanOrEqual(100);
      expect(corteZBody.corte.facturasPedidas.length).toBeGreaterThanOrEqual(1);
    } finally {
      await request.patch(`/api/superadmin/usuarios/${tomaUser.id}/estado`, {
        headers: authHeaders,
        data: { activo: false }
      }).catch(() => {});
      await request.post('/api/cortes/ejecutar', {
        headers: authHeaders,
        data: { tipoCorte: 'Z', notas: 'Cierre final E2E v116', fondoSalidaContado: 0 }
      }).catch(() => {});
    }
  });

  test('13. v117: Pesaje Por Importe ($) exacto ($300 KG CAFE / $500 KG CHUNKS) y leyenda NIP en Entregar Folio', async ({ request }) => {
    const token = await page.evaluate(() => sessionStorage.getItem('panaderia_pos_jwt'));
    expect(token).toBeTruthy();
    const authHeaders = { Authorization: `Bearer ${token}` };

    await request.post('/api/caja/abrir', {
      headers: authHeaders,
      data: { fondoInicial: 500, notas: 'Apertura E2E v117' }
    }).catch(() => {});

    try {
      await page.goto('/');
      await expect(page.locator('#nav-pos')).toBeVisible({ timeout: 10000 });
      await page.locator('#nav-pos').click();

      // 1. KG CAFE por importe exacto $300.00
      await page.locator('#pos-search-input').fill('KG CAFE');
      const cafeCard = page.locator('#pos-product-grid button', { hasText: 'KG CAFE' }).first();
      await expect(cafeCard).toBeVisible({ timeout: 10000 });
      await cafeCard.click();
      await expect(page.locator('#peso-gramos-modal')).toBeVisible({ timeout: 5000 });
      await page.locator('#btn-peso-mode-monto').click();
      await page.locator('#peso-gramos-modal .peso-pad-btn[data-key="clear"]').click();
      await page.locator('#peso-gramos-modal .peso-pad-btn[data-key="3"]').click();
      await page.locator('#peso-gramos-modal .peso-pad-btn[data-key="0"]').click();
      await page.locator('#peso-gramos-modal .peso-pad-btn[data-key="0"]').click();
      await page.locator('#btn-confirm-peso-modal').click();
      await expect(page.locator('#pos-cart-items')).toContainText('$300.00');

      // 2. KG CHUNKS por importe exacto $500.00
      await page.locator('#pos-search-input').fill('KG CHUNKS');
      const chunksCard = page.locator('#pos-product-grid button', { hasText: 'KG CHUNKS' }).first();
      await expect(chunksCard).toBeVisible({ timeout: 10000 });
      await chunksCard.click();
      await expect(page.locator('#peso-gramos-modal')).toBeVisible({ timeout: 5000 });
      await page.locator('#btn-peso-mode-monto').click();
      await page.locator('#peso-gramos-modal .peso-pad-btn[data-key="clear"]').click();
      await page.locator('#peso-gramos-modal .peso-pad-btn[data-key="5"]').click();
      await page.locator('#peso-gramos-modal .peso-pad-btn[data-key="0"]').click();
      await page.locator('#peso-gramos-modal .peso-pad-btn[data-key="0"]').click();
      await page.locator('#btn-confirm-peso-modal').click();
      await expect(page.locator('#pos-cart-items')).toContainText('$500.00');

      // 3. Cobrar y verificar que backend guarde exactos $300.00 y $500.00 (subtotal $800.00)
      await page.locator('#btn-confirm-folio').click();
      await page.locator('#btn-step1-mostrador').click();
      await page.locator('#pos-cash-received').fill('800');
      const folioRes = await submitWithOperatorPin(page.locator('#btn-exec-confirm-venta'));
      expect(folioRes.status()).toBe(201);
      const folioData = await folioRes.json();
      expect(Number(folioData.folio.subtotal)).toBe(800);
      const detalles = folioData.detalles || folioData.folio?.detalles || [];
      const dCafe = detalles.find((d) => d.descripcionLibre?.includes('KG CAFE'));
      const dChunks = detalles.find((d) => d.descripcionLibre?.includes('KG CHUNKS'));
      expect(Number(dCafe?.importe)).toBe(300);
      expect(Number(dChunks?.importe)).toBe(500);

      await expect(page.locator('#sale-completed-modal')).toBeVisible({ timeout: 10000 });
      await page.locator('#btn-sale-done').click();

      // 4. Verificar leyenda NIP en Entregar Folio
      await page.locator('#btn-entregar-folio').click();
      await expect(page.locator('#entregar-folio-modal')).toBeVisible({ timeout: 5000 });
      await page.locator('#entregar-folio-num-input').fill(String(folioData.folio.numeroFolioConsecutivo));
      await page.locator('#entregar-folio-search-form button[type="submit"]').click();
      await expect(page.locator('#entregar-folio-modal')).toContainText('Confirmar Entrega Ahora (requiere NIP)', { timeout: 5000 });
      await page.locator('#btn-close-entregar-folio').click();
    } finally {
      await request.post('/api/cortes/ejecutar', {
        headers: authHeaders,
        data: { tipoCorte: 'Z', notas: 'Cierre E2E v117', fondoSalidaContado: 0 }
      }).catch(() => {});
    }
  });
});
