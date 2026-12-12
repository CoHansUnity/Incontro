import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = 'http://100.127.7.44:5150';
const OUT_DIR = 'C:\\Users\\Administrator\\Documents\\Incontro\\Entregables\\Reportes\\capturas_v83';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const SIGNING_KEY = 'CHANGE_THIS_IN_PRODUCTION_32_CHARS_MINIMUM_SECRET_KEY_2026!';
const CDP_PORT = 9229;

function b64url(input) {
  return Buffer.from(input).toString('base64url');
}

function makeJwt() {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64url(JSON.stringify({
    'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier': '8',
    'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name': 'CajaDemo',
    'http://schemas.microsoft.com/ws/2008/06/identity/claims/role': 'Cajera',
    'AuthMethod': 'Pin',
    iss: 'PanaderiaPOS.Api',
    aud: 'PanaderiaPOS.Client',
    nbf: now - 10,
    exp: now + 3600
  }));
  const sig = crypto.createHmac('sha256', SIGNING_KEY).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${sig}`;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.seq = 0;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });
  }
  async send(method, params = {}) {
    await this.ready;
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evalJs(expression) {
    const res = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) {
      throw new Error(`JS Error: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  }
  async shot(filename) {
    await sleep(350);
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    const fullPath = path.join(OUT_DIR, filename);
    fs.writeFileSync(fullPath, Buffer.from(data, 'base64'));
    console.log(`Saved ${filename} (${Math.round(fs.statSync(fullPath).size / 1024)} KB)`);
  }
  close() {
    try { this.ws.close(); } catch {}
  }
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', `chrome_cdp_v83_${Date.now()}`);
  fs.mkdirSync(tmpProfile, { recursive: true });

  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    `--remote-debugging-port=${CDP_PORT}`,
    '--window-size=1366,768',
    `--user-data-dir=${tmpProfile}`,
    'about:blank'
  ], { stdio: 'ignore' });

  let cdp;
  try {
    let target;
    for (let i = 0; i < 30; i++) {
      try {
        const list = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`).then((r) => r.json());
        target = list.find((t) => t.type === 'page');
        if (target) break;
      } catch {}
      await sleep(300);
    }
    if (!target) throw new Error('Chrome CDP target not found');

    cdp = new CdpClient(target.webSocketDebuggerUrl);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.enable');
    await cdp.send('Page.navigate', { url: BASE_URL });
    await sleep(1500);

    const jwt = makeJwt();
    await cdp.evalJs(`sessionStorage.setItem('panaderia_pos_jwt', ${JSON.stringify(jwt)}); location.reload();`);
    await sleep(2500);

    // Wait for POS grid and dismiss Apertura de Caja modal if shown
    for (let i = 0; i < 20; i++) {
      const ok = await cdp.evalJs(`Boolean(document.getElementById('pos-products-grid'))`);
      if (ok) break;
      await sleep(300);
    }
    await sleep(1200);
    await cdp.evalJs(`
      (() => {
        document.querySelectorAll('dialog[open]').forEach(d => d.close?.());
        document.getElementById('apertura-caja-modal')?.removeAttribute('open');
        const ap = document.getElementById('apertura-caja-modal');
        if (ap) ap.style.display = 'none';
      })()
    `);

    // 1. Modificador de refrescos
    await cdp.evalJs(`
      (() => {
        const cat = Array.from(document.querySelectorAll('.cat-square-card')).find(b => b.querySelector('.cat-card-name')?.textContent.toUpperCase().includes('CHOCO/SODA'));
        cat?.click();
      })()
    `);
    await sleep(250);
    await cdp.evalJs(`
      (() => {
        const prod = Array.from(document.querySelectorAll('.pos-product-card')).find(b => b.querySelector('.pos-product-name')?.textContent.toUpperCase().includes('REFRESCO 600ML MOSTRADOR'));
        prod?.click();
      })()
    `);
    await cdp.shot('01_modificador_refrescos.png');

    // 2. Captura de gramos KG (KG CHUNKS)
    await cdp.evalJs(`document.getElementById('btn-close-refresco-modal')?.click();`);
    await sleep(150);
    await cdp.evalJs(`
      (() => {
        const cat = Array.from(document.querySelectorAll('.cat-square-card')).find(b => b.querySelector('.cat-card-name')?.textContent.trim().toUpperCase() === 'PAN');
        cat?.click();
      })()
    `);
    await sleep(250);
    await cdp.evalJs(`
      (() => {
        const prod = Array.from(document.querySelectorAll('.pos-product-card')).find(b => b.querySelector('.pos-product-name')?.textContent.toUpperCase().includes('KG CHUNKS'));
        prod?.click();
      })()
    `);
    await sleep(200);
    await cdp.evalJs(`
      (() => {
        const btn = document.querySelector('.peso-quick-btn[data-grams="350"]');
        btn?.click();
      })()
    `);
    await cdp.shot('02_captura_gramos_kg.png');

    // 3. Comentarios en comanda + nota abierta
    await cdp.evalJs(`document.getElementById('btn-confirm-peso-modal')?.click();`);
    await sleep(200);
    await cdp.evalJs(`
      (() => {
        const prod = Array.from(document.querySelectorAll('.pos-product-card')).find(b => b.querySelector('.pos-product-name')?.textContent.trim().toUpperCase() === 'BISQUET');
        prod?.click();
      })()
    `);
    await sleep(200);
    await cdp.evalJs(`document.querySelector('.btn-cart-note')?.click();`);
    await sleep(200);
    await cdp.evalJs(`
      (() => {
        const ta = document.getElementById('item-note-textarea');
        if (ta) ta.value = 'Bien dorado, mantequilla aparte';
      })()
    `);
    await cdp.shot('03_comentarios_comanda.png');

    // 4. Baguette con extras
    await cdp.evalJs(`document.getElementById('btn-save-item-note')?.click();`);
    await sleep(200);
    await cdp.evalJs(`
      (() => {
        const cat = Array.from(document.querySelectorAll('.cat-square-card')).find(b => b.querySelector('.cat-card-name')?.textContent.toUpperCase().includes('BAGUETTE'));
        cat?.click();
      })()
    `);
    await sleep(250);
    await cdp.evalJs(`
      (() => {
        const prod = Array.from(document.querySelectorAll('.pos-product-card')).find(b => b.querySelector('.pos-product-name')?.textContent.trim().toUpperCase() === 'BAGUETTE');
        prod?.click();
      })()
    `);
    await sleep(300);
    await cdp.evalJs(`
      (() => {
        const chips = Array.from(document.querySelectorAll('#baguette-extras-grid .extra-chip-btn'));
        chips[0]?.click();
        chips[1]?.click();
        chips[4]?.click();
      })()
    `);
    await cdp.shot('04_baguette_y_pizza_extras.png');

    // 5. Buscador de clientes en Paso 2 Domicilio
    await cdp.evalJs(`document.getElementById('btn-close-baguette-modal')?.click();`);
    await sleep(150);
    await cdp.evalJs(`document.getElementById('btn-confirm-folio')?.click();`);
    await sleep(200);
    await cdp.evalJs(`document.getElementById('btn-step1-domicilio')?.click();`);
    await sleep(200);
    await cdp.evalJs(`
      (() => {
        const inp = document.getElementById('step2-dom-nombre');
        if (inp) {
          inp.value = 'LUP';
          inp.dispatchEvent(new Event('input', { bubbles: true }));
        }
      })()
    `);
    await sleep(450);
    await cdp.shot('05_buscador_clientes_domicilio.png');

    // 6. Pago Mixto en Paso 3
    await cdp.evalJs(`document.getElementById('btn-step2-back')?.click();`);
    await sleep(150);
    await cdp.evalJs(`document.getElementById('btn-step1-mostrador')?.click();`);
    await sleep(200);
    await cdp.evalJs(`document.getElementById('btn-method-mixto')?.click();`);
    await cdp.shot('06_pago_mixto_caja_y_pendientes.png');

    // 7. Selección múltiple long-press en En Ruta (Domicilio y Mostrador)
    await cdp.evalJs(`document.getElementById('btn-close-confirm-venta-modal')?.click();`);
    await sleep(250);
    await cdp.evalJs(`document.getElementById('tab-pos-pendientes')?.click();`);
    for (let i = 0; i < 20; i++) {
      const hasRows = await cdp.evalJs(`document.querySelectorAll('#pos-folios-body tr.folio-selectable-row').length > 0`);
      if (hasRows) break;
      await sleep(200);
    }
    await cdp.evalJs(`
      (() => {
        const rows = Array.from(document.querySelectorAll('#pos-folios-body tr.folio-selectable-row'));
        if (rows[0]) {
          rows[0].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 20, clientY: 20, button: 0 }));
        }
      })()
    `);
    await sleep(650);
    await cdp.evalJs(`
      (() => {
        const rows = Array.from(document.querySelectorAll('#pos-folios-body tr.folio-selectable-row'));
        if (rows[1]) rows[1].click();
      })()
    `);
    await cdp.shot('07_seleccion_multiple_longpress.png');
    await cdp.evalJs(`document.getElementById('tab-pos-venta')?.click();`);
    await sleep(200);

    // 8. Mayoristas y descuentos
    await cdp.evalJs(`document.getElementById('btn-close-pending-balances')?.click();`);
    await sleep(150);
    await cdp.evalJs(`document.getElementById('btn-confirm-folio')?.click();`);
    await sleep(200);
    await cdp.evalJs(`document.getElementById('btn-step1-condiciones')?.click();`);
    await cdp.shot('08_mayoristas_y_descuentos.png');

    // 9. Pasteles para eventos (banner + modal)
    await cdp.evalJs(`document.getElementById('btn-close-md-modal')?.click();`);
    await sleep(100);
    await cdp.evalJs(`document.getElementById('btn-close-confirm-venta-modal')?.click();`);
    await sleep(150);
    await cdp.evalJs(`
      (() => {
        const cat = Array.from(document.querySelectorAll('.cat-square-card')).find(b => b.textContent.toUpperCase().includes('PASTELES'));
        cat?.click();
      })()
    `);
    await sleep(250);
    await cdp.evalJs(`document.querySelector('.pe-event-banner')?.click();`);
    await sleep(250);
    await cdp.evalJs(`
      (() => {
        const desc = document.querySelector('#pe-items-list .pe-item-desc');
        if (desc) desc.value = 'Pastel 3 leches para 40 personas, relleno durazno, dedicatoria Feliz Cumpleaños';
        const price = document.querySelector('#pe-items-list input[type="number"]');
        if (price) { price.value = '1450'; price.dispatchEvent(new Event('input', { bubbles: true })); }
        const tel = document.getElementById('pe-cliente-tel');
        if (tel) { tel.value = '3313334966'; tel.dispatchEvent(new Event('input', { bubbles: true })); }
      })()
    `);
    await sleep(300);
    await cdp.shot('09_pasteles_eventos_y_pedidos.png');

    // 10. Tablero Facturas / Facturar
    await cdp.evalJs(`document.getElementById('btn-close-pe-modal')?.click();`);
    await sleep(150);
    await cdp.evalJs(`document.getElementById('tab-pos-facturas')?.click();`);
    await sleep(500);
    await cdp.shot('10_facturas_pendientes_y_corte_z.png');

    console.log('ALL 10 SCREENSHOTS CAPTURED SUCCESSFULLY');
  } finally {
    cdp?.close();
    try { chrome.kill(); } catch {}
    await sleep(400);
    fs.rmSync(tmpProfile, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
