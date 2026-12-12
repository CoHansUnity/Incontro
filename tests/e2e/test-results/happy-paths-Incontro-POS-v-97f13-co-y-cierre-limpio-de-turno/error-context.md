# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: happy-paths.spec.mjs >> Incontro POS v95 — Happy Paths E2E >> 8. Corte X y Corte Z: cuadre matemático y cierre limpio de turno
- Location: happy-paths.spec.mjs:335:3

# Error details

```
Error: Respuestas HTTP 4xx/5xx inesperadas: 500 http://100.127.7.44:5150/api/folios/114/escpos | 500 http://100.127.7.44:5150/api/folios/115/escpos | 400 http://100.127.7.44:5150/api/folios {"message":"MetodoPago inválido."} | 500 http://100.127.7.44:5150/api/folios/116/escpos | 500 http://100.127.7.44:5150/api/folios/117/escpos | 400 http://100.127.7.44:5150/api/folios {"message":"Las características del pastel son obligatorias para Pastelería Especial."} | 500 http://100.127.7.44:5150/api/folios/118/escpos

expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 9

- Array []
+ Array [
+   "500 http://100.127.7.44:5150/api/folios/114/escpos",
+   "500 http://100.127.7.44:5150/api/folios/115/escpos",
+   "400 http://100.127.7.44:5150/api/folios {\"message\":\"MetodoPago inválido.\"}",
+   "500 http://100.127.7.44:5150/api/folios/116/escpos",
+   "500 http://100.127.7.44:5150/api/folios/117/escpos",
+   "400 http://100.127.7.44:5150/api/folios {\"message\":\"Las características del pastel son obligatorias para Pastelería Especial.\"}",
+   "500 http://100.127.7.44:5150/api/folios/118/escpos",
+ ]
```

```
Error: Fallos funcionales detectados: Test 3c Mixto POST /api/folios -> HTTP 400 {"message":"MetodoPago inválido."} | Test 5 Pasteles POST /api/folios -> HTTP 400 {"message":"Las características del pastel son obligatorias para Pastelería Especial."}

expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 4

- Array []
+ Array [
+   "Test 3c Mixto POST /api/folios -> HTTP 400 {\"message\":\"MetodoPago inválido.\"}",
+   "Test 5 Pasteles POST /api/folios -> HTTP 400 {\"message\":\"Las características del pastel son obligatorias para Pastelería Especial.\"}",
+ ]
```

# Test source

```ts
  1   | import { test, expect } from '@playwright/test';
  2   | 
  3   | const ADMIN_USER = process.env.E2E_ADMIN_USER || 'cohans';
  4   | const ADMIN_PASS = process.env.E2E_ADMIN_PASS || 'r0$c0G0rd0';
  5   | const TERMINAL_TOKEN = process.env.E2E_TERMINAL_TOKEN || '';
  6   | 
  7   | test.describe.serial('Incontro POS v95 — Happy Paths E2E', () => {
  8   |   /** @type {import('@playwright/test').BrowserContext} */
  9   |   let context;
  10  |   /** @type {import('@playwright/test').Page} */
  11  |   let page;
  12  |   const consoleErrors = [];
  13  |   const pageErrors = [];
  14  |   const serverErrors = [];
  15  |   const suiteFailures = [];
  16  | 
  17  |   async function closeTicketPreviewIfOpen() {
  18  |     const tpModal = page.locator('#ticket-preview-modal');
  19  |     if (await tpModal.isVisible().catch(() => false)) {
  20  |       const closeBtn = page.locator('#btn-close-ticket-preview, #ticket-preview-modal button:has-text("Cerrar")').first();
  21  |       await closeBtn.click();
  22  |       await expect(tpModal).toBeHidden({ timeout: 5000 });
  23  |     }
  24  |   }
  25  | 
  26  |   async function addProductBySearch(name) {
  27  |     const search = page.getByPlaceholder('Buscar producto...');
  28  |     await search.fill(name);
  29  |     const card = page.locator('#pos-product-grid button', { hasText: name }).first();
  30  |     await expect(card).toBeVisible({ timeout: 10000 });
  31  |     await card.click();
  32  |     await search.fill('');
  33  |   }
  34  | 
  35  |   test.beforeAll(async ({ browser }) => {
  36  |     context = await browser.newContext();
  37  |     page = await context.newPage();
  38  | 
  39  |     page.on('console', (msg) => {
  40  |       if (msg.type() === 'error') {
  41  |         const text = msg.text();
  42  |         if (text.includes('ERR_CONNECTION_REFUSED')) return;
  43  |         if (text.includes('Failed to load resource: the server responded with a status of')) return;
  44  |         consoleErrors.push(text);
  45  |       }
  46  |     });
  47  |     page.on('pageerror', (err) => {
  48  |       pageErrors.push(String(err));
  49  |     });
  50  |     page.on('response', async (res) => {
  51  |       const url = res.url();
  52  |       if (res.status() >= 400 && !url.includes('/impresora') && !url.includes('/print') && !url.includes(':5155') && !url.includes(':9105')) {
  53  |         let detail = '';
  54  |         try { detail = await res.text(); } catch {}
  55  |         serverErrors.push(`${res.status()} ${url} ${detail}`.trim());
  56  |       }
  57  |     });
  58  |   });
  59  | 
  60  |   test.beforeEach(async () => {
  61  |     if (!page) return;
  62  |     await page.waitForTimeout(600);
  63  |     await page.evaluate(() => {
  64  |       document.querySelectorAll('dialog[open]').forEach((d) => {
  65  |         if (d.id !== 'caja-apertura-modal') d.close();
  66  |       });
  67  |     }).catch(() => {});
  68  |   });
  69  | 
  70  |   test.afterAll(async () => {
  71  |     await context?.close();
  72  |     expect.soft(pageErrors, `Errores JS no capturados (pageerror): ${pageErrors.join(' | ')}`).toEqual([]);
  73  |     expect.soft(consoleErrors, `Errores de consola: ${consoleErrors.join(' | ')}`).toEqual([]);
  74  |     expect.soft(serverErrors, `Respuestas HTTP 4xx/5xx inesperadas: ${serverErrors.join(' | ')}`).toEqual([]);
> 75  |     expect(suiteFailures, `Fallos funcionales detectados: ${suiteFailures.join(' | ')}`).toEqual([]);
      |                                                                                          ^ Error: Fallos funcionales detectados: Test 3c Mixto POST /api/folios -> HTTP 400 {"message":"MetodoPago inválido."} | Test 5 Pasteles POST /api/folios -> HTTP 400 {"message":"Las características del pastel son obligatorias para Pastelería Especial."}
  76  |   });
  77  | 
  78  |   test('1. Autenticación en terminal vinculada y arranque limpio de catálogo', async () => {
  79  |     await page.goto('/');
  80  |     if (TERMINAL_TOKEN) {
  81  |       await page.evaluate((tok) => {
  82  |         localStorage.setItem('incontro_terminal_token', tok);
  83  |         localStorage.setItem('incontro_terminal_name', 'E2E-Playwright-Runner');
  84  |       }, TERMINAL_TOKEN);
  85  |       await page.reload();
  86  |     }
  87  | 
  88  |     const switchRemoteBtn = page.locator('#btn-switch-remote-from-welcome, #btn-switch-remote-from-pin').first();
  89  |     if (await switchRemoteBtn.isVisible().catch(() => false)) {
  90  |       await switchRemoteBtn.click();
  91  |     }
  92  | 
  93  |     await page.locator('#remote-username').fill(ADMIN_USER);
  94  |     await page.locator('#remote-password').fill(ADMIN_PASS);
  95  |     await page.locator('#remote-login-form button[type="submit"]').click();
  96  | 
  97  |     await expect(page.locator('#nav-pos')).toBeVisible({ timeout: 15000 });
  98  |     await page.locator('#nav-pos').click();
  99  | 
  100 |     await expect(page.locator('#pos-product-grid button').first()).toBeAttached({ timeout: 15000 });
  101 |   });
  102 | 
  103 |   test('2. Apertura de turno y arqueo inicial obligatorio ($1,000.00)', async () => {
  104 |     const aperturaModal = page.locator('#caja-apertura-modal');
  105 |     await expect(aperturaModal).toBeVisible({ timeout: 10000 });
  106 |     await expect(page.locator('#btn-close-caja-apertura')).toBeHidden();
  107 | 
  108 |     // Presionar Escape no debe cerrar el modal obligatorio
  109 |     await page.keyboard.press('Escape');
  110 |     await expect(aperturaModal).toBeVisible();
  111 | 
  112 |     // Capturar 2 billetes de $500 = $1,000.00
  113 |     const denomInputs = page.locator('#caja-apertura-denom-wrap input.denom-qty-input');
  114 |     const count = await denomInputs.count();
  115 |     expect(count).toBeGreaterThan(0);
  116 |     // El primer input en denominacionesCounter es $500 (o $1000); buscamos el de $500 por label/dataset o llenamos 2 x $500
  117 |     const row500 = page.locator('#caja-apertura-denom-wrap .denom-row', { hasText: '$500' }).locator('input.denom-qty-input');
  118 |     if (await row500.count()) {
  119 |       await row500.fill('2');
  120 |     } else {
  121 |       await denomInputs.first().fill('1');
  122 |     }
  123 |     await page.locator('#caja-apertura-nota').fill('Apertura E2E Happy Path');
  124 |     await page.locator('#btn-caja-apertura-submit').click();
  125 | 
  126 |     await expect(aperturaModal).toBeHidden({ timeout: 10000 });
  127 |   });
  128 | 
  129 |   test('3. Ventas en Mostrador (Efectivo con cambio, Tarjeta, Mixto) y TicketDocumentDto', async () => {
  130 |     // 3a. Venta en Efectivo ($30.00, recibe $50.00 -> cambio $20.00) + nota en partida
  131 |     await addProductBySearch('ESPRESSO');
  132 |     const noteBtn = page.locator('#pos-cart-items button[title*="nota"], #pos-cart-items button:has-text("Nota")').first();
  133 |     if (await noteBtn.isVisible().catch(() => false)) {
  134 |       await noteBtn.click();
  135 |       await page.locator('#item-note-textarea').fill('Sin azúcar E2E');
  136 |       await page.locator('#btn-save-item-note').click();
  137 |     }
  138 |     await page.locator('#btn-confirm-folio').click();
  139 |     await page.locator('#btn-step1-mostrador').click();
  140 |     await page.locator('#pos-cash-received').fill('50');
  141 |     await expect(page.locator('#pos-cash-change-box')).toContainText('$20.00');
  142 | 
  143 |     const [folioRes1] = await Promise.all([
  144 |       page.waitForResponse((r) => r.url().includes('/api/folios') && r.request().method() === 'POST'),
  145 |       page.locator('#btn-exec-confirm-venta').click()
  146 |     ]);
  147 |     expect(folioRes1.status()).toBe(201);
  148 |     const body1 = await folioRes1.json();
  149 |     expect(body1.ticketDocument).toBeTruthy();
  150 | 
  151 |     await expect(page.locator('#sale-completed-modal')).toBeVisible({ timeout: 10000 });
  152 |     await page.locator('#btn-sale-view-receipt').click();
  153 |     await expect(page.locator('#ticket-preview-modal')).toBeVisible({ timeout: 10000 });
  154 |     await closeTicketPreviewIfOpen();
  155 |     if (await page.locator('#btn-sale-done').isVisible().catch(() => false)) {
  156 |       await page.locator('#btn-sale-done').click();
  157 |     }
  158 | 
  159 |     // 3b. Venta con Tarjeta ($30.00)
  160 |     await addProductBySearch('AMERICANO');
  161 |     await page.locator('#btn-confirm-folio').click();
  162 |     await page.locator('#btn-step1-mostrador').click();
  163 |     await page.locator('#pos-payment-methods button[data-method="Tarjeta"]').click();
  164 |     const [resTarjeta] = await Promise.all([
  165 |       page.waitForResponse((r) => r.url().includes('/api/folios') && r.request().method() === 'POST'),
  166 |       page.locator('#btn-exec-confirm-venta').click()
  167 |     ]);
  168 |     expect(resTarjeta.status()).toBe(201);
  169 |     await expect(page.locator('#sale-completed-modal')).toBeVisible({ timeout: 10000 });
  170 |     await page.locator('#btn-sale-done').click();
  171 | 
  172 |     // 3c. Venta Mixta ($35.00 = $20.00 Efectivo + $15.00 Tarjeta)
  173 |     await addProductBySearch('CORTADO');
  174 |     await page.locator('#btn-confirm-folio').click();
  175 |     await page.locator('#btn-step1-mostrador').click();
```