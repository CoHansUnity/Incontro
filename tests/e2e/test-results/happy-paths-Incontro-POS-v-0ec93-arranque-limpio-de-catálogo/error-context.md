# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: happy-paths.spec.mjs >> Incontro POS v95 — Happy Paths E2E >> 1. Autenticación en terminal vinculada y arranque limpio de catálogo
- Location: happy-paths.spec.mjs:124:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: locator('#btn-switch-remote-from-welcome, #btn-switch-remote-from-pin').first().or(locator('#remote-username')).first()
Expected: visible
Timeout: 10000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" locator('#btn-switch-remote-from-welcome, #btn-switch-remote-from-pin').first().or(locator('#remote-username')).first() with timeout 10000ms
  - waiting for locator('#btn-switch-remote-from-welcome, #btn-switch-remote-from-pin').first().or(locator('#remote-username')).first()

```

```yaml
- banner: "INCONTRO POS En línea IndexedDB: Inicializando Cola: 0"
- main
- contentinfo:
  - text: "Servidor: Verificando... Incontro POS · Versión 1.0.111 (v111)"
  - button "Acerca de"
```

```
Error: Respuestas HTTP 4xx/5xx inesperadas: 404 http://100.127.7.44:5150/js/utils/predictiveInputs.js?v=111 | 404 http://100.127.7.44:5150/js/utils/predictiveInputs.js?v=111

expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 4

- Array []
+ Array [
+   "404 http://100.127.7.44:5150/js/utils/predictiveInputs.js?v=111",
+   "404 http://100.127.7.44:5150/js/utils/predictiveInputs.js?v=111",
+ ]
```

# Test source

```ts
  20  |   const e2eCashierPin = String(Math.floor(200000 + Math.random() * 700000));
  21  | 
  22  |   async function closeTicketPreviewIfOpen() {
  23  |     const tpModal = page.locator('#ticket-preview-modal');
  24  |     if (await tpModal.isVisible().catch(() => false)) {
  25  |       const closeBtn = page.locator('#btn-close-ticket-preview, #ticket-preview-modal button:has-text("Cerrar")').first();
  26  |       await closeBtn.click();
  27  |       await expect(tpModal).toBeHidden({ timeout: 5000 });
  28  |     }
  29  |   }
  30  | 
  31  |   async function addProductBySearch(name) {
  32  |     const search = page.getByPlaceholder('Buscar producto...');
  33  |     await search.fill(name);
  34  |     const card = page.locator('#pos-product-grid button', { hasText: name }).first();
  35  |     await expect(card).toBeVisible({ timeout: 10000 });
  36  |     await card.click();
  37  |     await search.fill('');
  38  |   }
  39  | 
  40  |   async function submitWithOperatorPin(triggerLocator, pin = e2eCashierPin, urlSubstring = '/api/folios') {
  41  |     await triggerLocator.click();
  42  |     const pinDialog = page.locator('#operator-pin-modal');
  43  |     await expect(pinDialog).toBeVisible({ timeout: 10000 });
  44  |     for (const d of String(pin)) {
  45  |       await pinDialog.locator(`.pin-key-btn[data-digit="${d}"]`).click();
  46  |     }
  47  |     const [folioRes] = await Promise.all([
  48  |       page.waitForResponse((r) => r.url().includes(urlSubstring) && r.request().method() === 'POST'),
  49  |       pinDialog.locator('#btn-pin-pad-confirm').click()
  50  |     ]);
  51  |     return folioRes;
  52  |   }
  53  | 
  54  |   test.beforeAll(async ({ browser, request }, testInfo) => {
  55  |     testInfo.setTimeout(90_000);
  56  |     await new Promise((r) => setTimeout(r, 61_000));
  57  |     const loginRes = await request.post('/api/auth/login-remoto', {
  58  |       data: { username: ADMIN_USER, password: ADMIN_PASS, recordarDispositivo: false }
  59  |     });
  60  |     expect(loginRes.ok()).toBe(true);
  61  |     const loginData = await loginRes.json();
  62  |     superAdminToken = loginData.token;
  63  | 
  64  |     const createCashierRes = await request.post('/api/superadmin/usuarios', {
  65  |       headers: { Authorization: `Bearer ${superAdminToken}` },
  66  |       data: { nombre: 'E2E Cajera Operativa', rol: 'Cajera', pin: e2eCashierPin }
  67  |     });
  68  |     expect(createCashierRes.status()).toBe(201);
  69  |     e2eCashierId = (await createCashierRes.json()).id;
  70  | 
  71  |     context = await browser.newContext();
  72  |     page = await context.newPage();
  73  | 
  74  |     page.on('console', (msg) => {
  75  |       if (msg.type() === 'error') {
  76  |         const text = msg.text();
  77  |         if (text.includes('ERR_CONNECTION_REFUSED')) return;
  78  |         if (text.includes('Failed to load resource: the server responded with a status of')) return;
  79  |         consoleErrors.push(text);
  80  |       }
  81  |     });
  82  |     page.on('pageerror', (err) => {
  83  |       pageErrors.push(String(err));
  84  |     });
  85  |     page.on('response', async (res) => {
  86  |       const url = res.url();
  87  |       if (res.status() === 403 && url.includes('/api/superadmin/usuarios')) return;
  88  |       if (res.status() >= 400 && !url.includes('/impresora') && !url.includes('/print') && !url.includes(':5155') && !url.includes(':9105')) {
  89  |         let detail = '';
  90  |         try { detail = await res.text(); } catch {}
  91  |         serverErrors.push(`${res.status()} ${url} ${detail}`.trim());
  92  |       }
  93  |     });
  94  |   });
  95  | 
  96  |   test.beforeEach(async () => {
  97  |     if (!page) return;
  98  |     await page.waitForTimeout(600);
  99  |     await page.evaluate(() => {
  100 |       document.querySelectorAll('dialog[open]').forEach((d) => {
  101 |         if (d.id !== 'caja-apertura-modal') d.close();
  102 |       });
  103 |     }).catch(() => {});
  104 |   });
  105 | 
  106 |   test.afterAll(async ({ request }) => {
  107 |     if (superAdminToken) {
  108 |       for (const uid of [tomaUserId, e2eCashierId]) {
  109 |         if (uid) {
  110 |           await request.patch(`/api/superadmin/usuarios/${uid}/estado`, {
  111 |             headers: { Authorization: `Bearer ${superAdminToken}` },
  112 |             data: { activo: false }
  113 |           }).catch(() => {});
  114 |         }
  115 |       }
  116 |     }
  117 |     await context?.close();
  118 |     expect.soft(pageErrors, `Errores JS no capturados (pageerror): ${pageErrors.join(' | ')}`).toEqual([]);
  119 |     expect.soft(consoleErrors, `Errores de consola: ${consoleErrors.join(' | ')}`).toEqual([]);
> 120 |     expect.soft(serverErrors, `Respuestas HTTP 4xx/5xx inesperadas: ${serverErrors.join(' | ')}`).toEqual([]);
      |                                                                                                   ^ Error: Respuestas HTTP 4xx/5xx inesperadas: 404 http://100.127.7.44:5150/js/utils/predictiveInputs.js?v=111 | 404 http://100.127.7.44:5150/js/utils/predictiveInputs.js?v=111
  121 |     expect(suiteFailures, `Fallos funcionales detectados: ${suiteFailures.join(' | ')}`).toEqual([]);
  122 |   });
  123 | 
  124 |   test('1. Autenticación en terminal vinculada y arranque limpio de catálogo', async () => {
  125 |     await page.goto('/');
  126 |     if (TERMINAL_TOKEN) {
  127 |       await page.evaluate((tok) => {
  128 |         localStorage.setItem('incontro_terminal_token', tok);
  129 |         localStorage.setItem('incontro_terminal_name', 'E2E-Playwright-Runner');
  130 |       }, TERMINAL_TOKEN);
  131 |       await page.reload();
  132 |     }
  133 | 
  134 |     const switchRemoteBtn = page.locator('#btn-switch-remote-from-welcome, #btn-switch-remote-from-pin').first();
  135 |     await expect(switchRemoteBtn.or(page.locator('#remote-username')).first()).toBeVisible({ timeout: 10000 });
  136 |     if (await switchRemoteBtn.isVisible().catch(() => false)) {
  137 |       await switchRemoteBtn.click();
  138 |     }
  139 | 
  140 |     await page.locator('#remote-username').fill(ADMIN_USER);
  141 |     await page.locator('#remote-password').fill(ADMIN_PASS);
  142 |     await page.locator('#remote-login-form button[type="submit"]').click();
  143 | 
  144 |     await expect(page.locator('#nav-pos')).toBeVisible({ timeout: 15000 });
  145 |     await page.locator('#nav-pos').click();
  146 | 
  147 |     await expect(page.locator('#pos-product-grid button').first()).toBeAttached({ timeout: 15000 });
  148 |   });
  149 | 
  150 |   test('2. Apertura de turno y arqueo inicial obligatorio ($1,000.00)', async () => {
  151 |     const aperturaModal = page.locator('#caja-apertura-modal');
  152 |     await expect(aperturaModal).toBeVisible({ timeout: 10000 });
  153 |     await expect(page.locator('#btn-close-caja-apertura')).toBeHidden();
  154 | 
  155 |     // Presionar Escape no debe cerrar el modal obligatorio
  156 |     await page.keyboard.press('Escape');
  157 |     await expect(aperturaModal).toBeVisible();
  158 | 
  159 |     // Capturar 2 billetes de $500 = $1,000.00
  160 |     const denomInputs = page.locator('#caja-apertura-denom-wrap input.denom-qty-input');
  161 |     const count = await denomInputs.count();
  162 |     expect(count).toBeGreaterThan(0);
  163 |     // El primer input en denominacionesCounter es $500 (o $1000); buscamos el de $500 por label/dataset o llenamos 2 x $500
  164 |     const row500 = page.locator('#caja-apertura-denom-wrap .denom-row', { hasText: '$500' }).locator('input.denom-qty-input');
  165 |     if (await row500.count()) {
  166 |       await row500.fill('2');
  167 |     } else {
  168 |       await denomInputs.first().fill('1');
  169 |     }
  170 |     await page.locator('#caja-apertura-nota').fill('Apertura E2E Happy Path');
  171 |     await page.locator('#btn-caja-apertura-submit').click();
  172 | 
  173 |     await expect(aperturaModal).toBeHidden({ timeout: 10000 });
  174 |   });
  175 | 
  176 |   test('3. Ventas en Mostrador (Efectivo con cambio, Tarjeta, Mixto) y TicketDocumentDto', async () => {
  177 |     // 3a. Venta en Efectivo ($30.00, recibe $50.00 -> cambio $20.00) + nota en partida
  178 |     await addProductBySearch('ESPRESSO');
  179 |     const noteBtn = page.locator('#pos-cart-items button[title*="nota"], #pos-cart-items button:has-text("Nota")').first();
  180 |     if (await noteBtn.isVisible().catch(() => false)) {
  181 |       await noteBtn.click();
  182 |       await page.locator('#item-note-textarea').fill('Sin azúcar E2E');
  183 |       await page.locator('#btn-save-item-note').click();
  184 |     }
  185 |     await page.locator('#btn-confirm-folio').click();
  186 |     await page.locator('#btn-step1-mostrador').click();
  187 |     await page.locator('#pos-cash-received').fill('50');
  188 |     await expect(page.locator('#pos-cash-change-box')).toContainText('$20.00');
  189 | 
  190 |     const folioRes1 = await submitWithOperatorPin(page.locator('#btn-exec-confirm-venta'));
  191 |     expect(folioRes1.status()).toBe(201);
  192 |     const body1 = await folioRes1.json();
  193 |     expect(body1.ticketDocument).toBeTruthy();
  194 | 
  195 |     await expect(page.locator('#sale-completed-modal')).toBeVisible({ timeout: 10000 });
  196 |     await page.locator('#btn-sale-view-receipt').click();
  197 |     await expect(page.locator('#ticket-preview-modal')).toBeVisible({ timeout: 10000 });
  198 |     await closeTicketPreviewIfOpen();
  199 |     if (await page.locator('#btn-sale-done').isVisible().catch(() => false)) {
  200 |       await page.locator('#btn-sale-done').click();
  201 |     }
  202 | 
  203 |     // 3b. Venta con Tarjeta ($30.00)
  204 |     await addProductBySearch('AMERICANO');
  205 |     await page.locator('#btn-confirm-folio').click();
  206 |     await page.locator('#btn-step1-mostrador').click();
  207 |     await page.locator('#pos-payment-methods button[data-method="Tarjeta"]').click();
  208 |     const resTarjeta = await submitWithOperatorPin(page.locator('#btn-exec-confirm-venta'));
  209 |     expect(resTarjeta.status()).toBe(201);
  210 |     await expect(page.locator('#sale-completed-modal')).toBeVisible({ timeout: 10000 });
  211 |     await page.locator('#btn-sale-done').click();
  212 | 
  213 |     // 3c. Venta Mixta ($35.00 = $20.00 Efectivo + $15.00 Tarjeta)
  214 |     await addProductBySearch('CORTADO');
  215 |     await page.locator('#btn-confirm-folio').click();
  216 |     await page.locator('#btn-step1-mostrador').click();
  217 |     await page.locator('#btn-method-mixto').click();
  218 |     await page.locator('#mixto-m1').selectOption('Efectivo');
  219 |     await page.locator('#mixto-a1').fill('20');
  220 |     await page.locator('#mixto-m2').selectOption('Tarjeta');
```