import { test, expect } from '@playwright/test';

const ADMIN_USER = process.env.E2E_ADMIN_USER || 'cohans';
const ADMIN_PASS = process.env.E2E_ADMIN_PASS || 'r0$c0G0rd0';
const CASHIER_PIN = process.env.E2E_PIN || '147258';
const TERMINAL_TOKEN = process.env.E2E_TERMINAL_TOKEN || '';

test.describe.serial('Incontro POS v118 — Happy Paths E2E', () => {
  let context;
  let page;
  let adminToken = '';
  let e2eCashierPin = CASHIER_PIN;
  let e2eCashierId = null;

  test.beforeAll(async ({ browser, request }) => {
    const loginRes = await request.post('/api/auth/login-remoto', {
      data: { username: ADMIN_USER, password: ADMIN_PASS, recordarDispositivo: false }
    });
    expect(loginRes.ok()).toBe(true);
    const loginData = await loginRes.json();
    adminToken = loginData.token;

    const authHeaders = { Authorization: `Bearer ${adminToken}` };
    const pin = String(Math.floor(200000 + Math.random() * 700000));
    const userRes = await request.post('/api/superadmin/usuarios', {
      headers: authHeaders,
      data: { nombre: 'E2E Cajera V118', rol: 'Cajera', pin }
    });
    expect(userRes.status()).toBe(201);
    const userJson = await userRes.json();
    e2eCashierPin = pin;
    e2eCashierId = userJson.id;

    let termToken = TERMINAL_TOKEN;
    if (!termToken) {
      const regRes = await request.post('/api/terminales/vincular-directo', {
        headers: authHeaders,
        data: { nombreTerminal: 'E2E-Playwright-Runner', plataforma: 'Playwright' }
      }).catch(() => null);
      if (regRes?.ok()) {
        const regJson = await regRes.json().catch(() => null);
        termToken = regJson?.terminalToken || '';
      }
    }

    context = await browser.newContext();
    page = await context.newPage();
    await page.addInitScript(({ token, user, terminalToken }) => {
      sessionStorage.setItem('panaderia_pos_jwt', token);
      sessionStorage.setItem('panaderia_pos_user', JSON.stringify(user));
      if (terminalToken) localStorage.setItem('incontro_terminal_token', terminalToken);
    }, { token: adminToken, user: loginData.user || { id: 3, nombre: 'Super Usuario', rol: 'SuperAdmin' }, terminalToken: termToken });
  });

  test.afterAll(async ({ request }) => {
    const authHeaders = { Authorization: `Bearer ${adminToken}` };
    if (e2eCashierId) {
      await request.patch(`/api/superadmin/usuarios/${e2eCashierId}/estado`, {
        headers: authHeaders,
        data: { activo: false }
      }).catch(() => {});
    }
    await request.post('/api/cortes/ejecutar', {
      headers: authHeaders,
      data: { tipoCorte: 'Z', notas: 'Cierre E2E v118', fondoSalidaContado: 0 }
    }).catch(() => {});
    await context?.close();
  });

  test('1. Liquidados (Corte X) muestra pagado pendiente de entrega, En Ruta lo excluye y entrega con NIP', async ({ request }) => {
    const authHeaders = { Authorization: `Bearer ${adminToken}` };
    await request.post('/api/caja/abrir', {
      headers: authHeaders,
      data: { fondoInicial: 500, notas: 'Apertura E2E v118' }
    }).catch(() => {});

    const createRes = await request.post('/api/folios', {
      headers: authHeaders,
      data: {
        clienteUuid: crypto.randomUUID(),
        tipoCanal: 'Mostrador',
        casoOperativo: 'Mostrador',
        origenPedido: 'Mostrador',
        metodoPago: 'Efectivo',
        efectivoRecibido: 50,
        cambio: 0,
        nombreClienteOrden: 'Cliente Liquidado E2E V118',
        pinVendedor: e2eCashierPin,
        detalles: [{ productoId: null, descripcionLibre: 'CAFE AMERICANO E2E', cantidad: 1, precioUnitario: 50 }]
      }
    });
    expect(createRes.status()).toBe(201);
    const created = await createRes.json();
    const numFolio = created.folio.numeroFolioConsecutivo;

    // En Ruta (/api/folios/activos) NO debe incluir folios liquidados
    const activosRes = await request.get('/api/folios/activos', { headers: authHeaders });
    expect(activosRes.status()).toBe(200);
    const activos = await activosRes.json();
    expect(activos.some((f) => f.numeroFolioConsecutivo === numFolio)).toBe(false);

    await page.goto('/');
    await expect(page.locator('#nav-pos')).toBeVisible({ timeout: 10000 });
    await page.locator('#nav-pos').click();
    await expect(page.locator('#pos-product-grid button').first()).toBeVisible({ timeout: 10000 });

    // v119: Verificar que MesaEspecial y Mesas Abiertas permanezcan ocultos en #cliente-pedido-modal
    await page.evaluate(() => document.getElementById('cliente-pedido-modal')?.showModal());
    await expect(page.locator('#cliente-pedido-modal')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('#pos-caso-selector button[data-caso="MesaEspecial"]')).toBeHidden();
    await expect(page.locator('#btn-ver-mesas-abiertas')).toBeHidden();
    await page.locator('#btn-close-cliente-pedido-modal').click();
    await expect(page.locator('#cliente-pedido-modal')).toBeHidden({ timeout: 5000 });

    await page.locator('#btn-liquidados-corte-x').click();
    await expect(page.locator('#liquidados-corte-x-modal')).toBeVisible({ timeout: 8000 });
    const row = page.locator('#lcx-tbody tr', { hasText: `#${numFolio}` }).first();
    await expect(row).toBeVisible({ timeout: 5000 });
    await expect(row).toContainText('PENDIENTE DE ENTREGA');

    await row.locator('button:has-text("Entregar")').click();
    await expect(page.locator('#entregar-folio-modal')).toBeVisible({ timeout: 5000 });
    await page.locator('#entregar-folio-modal button:has-text("Confirmar Entrega Ahora (requiere NIP)")').click();
    await expect(page.locator('#operator-pin-modal')).toBeVisible({ timeout: 5000 });
    for (const d of e2eCashierPin) {
      await page.locator(`#operator-pin-modal .pin-key-btn[data-digit="${d}"]`).click();
    }
    await page.locator('#btn-pin-pad-confirm').click();
    await expect(page.locator('#entregar-folio-modal')).toContainText('ENTREGADO', { timeout: 8000 });
    await page.locator('#btn-close-entregar-folio').click();
    await expect(page.locator('#entregar-folio-modal')).toBeHidden({ timeout: 5000 });

    await expect(page.locator('#lcx-tbody tr', { hasText: `#${numFolio}` }).first()).toContainText('ENTREGADO', { timeout: 5000 });
    await page.locator('#btn-close-liquidados-corte-x').click();
  });

  test('2. Reporte Excel independiente Fuera de Consecutivo / Cancelados y botones en Admin', async ({ request }) => {
    const authHeaders = { Authorization: `Bearer ${adminToken}` };
    const today = new Date().toISOString().slice(0, 10);

    const excelRes = await request.get(`/api/admin/reportes/fuera-consecutivo-cancelados-excel?desde=${today}&hasta=${today}`, {
      headers: authHeaders
    });
    expect(excelRes.status()).toBe(200);
    expect(excelRes.headers()['content-type']).toContain('spreadsheetml.sheet');
    const buf = await excelRes.body();
    expect(buf.slice(0, 2).toString('utf8')).toBe('PK');

    await page.goto('/');
    await expect(page.locator('#nav-admin')).toBeVisible({ timeout: 10000 });
    await page.locator('#nav-admin').click();
    const foliosBtn = page.locator('#btn-admin-folios-group');
    if ((await foliosBtn.getAttribute('aria-expanded')) !== 'true') {
      await foliosBtn.click();
    }
    await page.locator('#tab-admin-cancelaciones').click();
    await expect(page.locator('#btn-excel-cancelaciones')).toBeVisible({ timeout: 5000 });
    await page.locator('#tab-admin-no-capturados').click();
    await expect(page.locator('#btn-excel-nocap')).toBeVisible({ timeout: 5000 });
  });

  test('3. Corte Z excluye facturas de caja y muestra Mesas/Domicilio/Mostrador/Facturas tras TOTAL DE FORMAS DE PAGO + ImporteExacto en ticket', async ({ request }) => {
    const authHeaders = { Authorization: `Bearer ${adminToken}` };

    // Crear venta KG CAFE $300 exactos (sin factura) y venta con factura $120 (excluida de caja)
    const pesoRes = await request.post('/api/folios', {
      headers: authHeaders,
      data: {
        clienteUuid: crypto.randomUUID(),
        tipoCanal: 'Mostrador',
        casoOperativo: 'Mostrador',
        origenPedido: 'Mostrador',
        metodoPago: 'Efectivo',
        efectivoRecibido: 300,
        cambio: 0,
        pinVendedor: e2eCashierPin,
        detalles: [{
          productoId: null,
          descripcionLibre: 'KG CAFE E2E',
          cantidad: 0.652,
          precioUnitario: 460,
          importeExacto: 300
        }]
      }
    });
    expect(pesoRes.status()).toBe(201);
    const pesoBody = await pesoRes.json();
    expect(Number(pesoBody.folio.subtotal)).toBe(300);

    // Verificar ImporteExacto en payload ESC/POS del ticket
    const ticketEscRes = await request.get(`/api/folios/${pesoBody.folio.id}/escpos`, { headers: authHeaders });
    expect(ticketEscRes.status()).toBe(200);
    const ticketEscJson = await ticketEscRes.json();
    const ticketEscPos = Buffer.from(ticketEscJson.base64, 'base64').toString('latin1');
    expect(ticketEscPos).toContain('$300.00');
    expect(ticketEscPos).not.toContain('$299.92');

    const facRes = await request.post('/api/folios', {
      headers: authHeaders,
      data: {
        clienteUuid: crypto.randomUUID(),
        tipoCanal: 'Mesa',
        casoOperativo: 'Mostrador',
        origenPedido: 'Mostrador',
        metodoPago: 'Efectivo',
        efectivoRecibido: 120,
        cambio: 0,
        requiereFactura: true,
        nombreClienteOrden: 'Factura E2E V118',
        pinVendedor: e2eCashierPin,
        detalles: [{ productoId: null, descripcionLibre: 'FACTURA E2E V118', cantidad: 1, precioUnitario: 120 }]
      }
    });
    expect(facRes.status()).toBe(201);

    const corteZRes = await request.post('/api/cortes/ejecutar', {
      headers: authHeaders,
      data: { tipoCorte: 'Z', notas: 'Corte Z E2E v118', fondoSalidaContado: 0 }
    });
    expect([200, 201]).toContain(corteZRes.status());
    const corteZBody = await corteZRes.json();
    const corte = corteZBody.corte;
    expect(Number(corte.totalFacturasExcluidas)).toBeGreaterThanOrEqual(120);
    expect(Number(corte.efectivoEsperado)).toBeCloseTo(
      Number(corte.fondoInicial || 0) + Number(corte.totalEfectivo || 0) + Number(corte.entradasEfectivo || 0) - Number(corte.salidasEfectivo || 0),
      2
    );

    const reprintRes = await request.get(`/api/cortes/${corte.id}/escpos`, { headers: authHeaders });
    expect(reprintRes.status()).toBe(200);
    const reprintJson = await reprintRes.json();
    const escPos = Buffer.from(reprintJson.base64, 'base64').toString('latin1');

    const idxTotalFormas = escPos.indexOf('TOTAL DE FORMAS DE PAGO:');
    const idxMesas = escPos.indexOf('Mesas:');
    const idxDom = escPos.indexOf('Domicilio:');
    const idxMost = escPos.indexOf('Mostrador:');
    const idxFact = escPos.indexOf('Facturas :');
    expect(idxTotalFormas).toBeGreaterThan(-1);
    expect(idxMesas).toBeGreaterThan(idxTotalFormas);
    expect(idxDom).toBeGreaterThan(idxMesas);
    expect(idxMost).toBeGreaterThan(idxDom);
    expect(idxFact).toBeGreaterThan(idxMost);
  });
});
