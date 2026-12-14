import { loadPrinterConfig, savePrinterConfig, sendTestPrint } from '../services/printClient.js?v=112';
import { showToast } from './toast.js?v=112';

export async function mountImpresorasSection(container) {
  if (!container) return;
  container.innerHTML = '';

  const card = document.createElement('div');
  card.className = 'stack-md';

  const header = document.createElement('div');
  header.className = 'toolbar';
  const titleWrap = document.createElement('div');
  const title = document.createElement('h3');
  title.className = 'card-title';
  title.textContent = 'Impresoras Térmicas (80mm ESC/POS)';
  const sub = document.createElement('p');
  sub.className = 'card-subtitle';
  sub.textContent = 'Configura la impresora de red del negocio y descarga el puente local para Tablet Android o PC Windows.';
  titleWrap.append(title, sub);
  header.appendChild(titleWrap);

  const form = document.createElement('form');
  form.className = 'stack-md';

  const grid = document.createElement('div');
  grid.className = 'form-inline form-grid-compact';

  const modeGroup = document.createElement('div');
  modeGroup.className = 'form-group';
  const modeLabel = document.createElement('label');
  modeLabel.textContent = 'Modo de Impresión';
  const modeSelect = document.createElement('select');
  modeSelect.className = 'input-compact';
  modeSelect.innerHTML = `
    <option value="local-bridge">Puente Local en Tablet Android / PC Windows</option>
    <option value="remote-agent">PrintAgent Remoto (Tailscale)</option>
    <option value="browser-only">Solo Visor Web / PDF</option>
  `;
  modeGroup.append(modeLabel, modeSelect);

  const ipGroup = document.createElement('div');
  ipGroup.className = 'form-group';
  const ipLabel = document.createElement('label');
  ipLabel.textContent = 'IP de la Impresora';
  const ipInput = document.createElement('input');
  ipInput.type = 'text';
  ipInput.className = 'input-compact';
  ipInput.placeholder = '192.168.1.200';
  ipInput.required = true;
  ipGroup.append(ipLabel, ipInput);

  const portGroup = document.createElement('div');
  portGroup.className = 'form-group';
  const portLabel = document.createElement('label');
  portLabel.textContent = 'Puerto TCP';
  const portInput = document.createElement('input');
  portInput.type = 'number';
  portInput.min = '1';
  portInput.max = '65535';
  portInput.className = 'input-compact';
  portInput.value = '9100';
  portGroup.append(portLabel, portInput);

  const widthGroup = document.createElement('div');
  widthGroup.className = 'form-group';
  const widthLabel = document.createElement('label');
  widthLabel.textContent = 'Ancho de Papel';
  const widthSelect = document.createElement('select');
  widthSelect.className = 'input-compact';
  widthSelect.innerHTML = `
    <option value="80">80 mm (Estándar)</option>
    <option value="58">58 mm</option>
  `;
  widthGroup.append(widthLabel, widthSelect);

  const remoteGroup = document.createElement('div');
  remoteGroup.className = 'form-group';
  const remoteLabel = document.createElement('label');
  remoteLabel.textContent = 'URL PrintAgent Remoto (opcional)';
  const remoteInput = document.createElement('input');
  remoteInput.type = 'url';
  remoteInput.className = 'input-compact';
  remoteInput.placeholder = 'http://localhost:5155';
  remoteGroup.append(remoteLabel, remoteInput);

  grid.append(modeGroup, ipGroup, portGroup, widthGroup, remoteGroup);

  const switchesRow = document.createElement('div');
  switchesRow.className = 'form-inline';

  const cutLabel = document.createElement('label');
  cutLabel.className = 'checkbox-inline';
  const cutCheck = document.createElement('input');
  cutCheck.type = 'checkbox';
  cutLabel.append(cutCheck, document.createTextNode(' Corte parcial automático (GS V 1)'));

  const comandasLabel = document.createElement('label');
  comandasLabel.className = 'checkbox-inline';
  const comandasCheck = document.createElement('input');
  comandasCheck.type = 'checkbox';
  comandasLabel.append(comandasCheck, document.createTextNode(' Imprimir comandas internas (BARRA / COCINA)'));

  switchesRow.append(cutLabel, comandasLabel);

  const btnRow = document.createElement('div');
  btnRow.className = 'form-inline';
  const saveBtn = document.createElement('button');
  saveBtn.type = 'submit';
  saveBtn.className = 'btn btn-primary btn-auto';
  saveBtn.textContent = 'Guardar Configuración';

  const testBtn = document.createElement('button');
  testBtn.type = 'button';
  testBtn.className = 'btn btn-secondary';
  testBtn.textContent = 'Imprimir Prueba';

  btnRow.append(saveBtn, testBtn);
  form.append(grid, switchesRow, btnRow);

  // Tarjeta Puente de Impresión Android (Tablet Wi-Fi — Sin RawBT)
  const downloadsCard = document.createElement('div');
  downloadsCard.className = 'card stack-sm';
  const dlTitle = document.createElement('h4');
  dlTitle.className = 'card-title';
  dlTitle.textContent = 'Puente de Impresión Android (Tablet Wi-Fi — Sin RawBT)';
  const dlSub = document.createElement('p');
  dlSub.className = 'card-subtitle';
  dlSub.textContent = 'v1.1 · Puerto local 127.0.0.1:5155 · Auto-despertar PWA y TCP :9100';

  const dlBtns = document.createElement('div');
  dlBtns.className = 'form-inline';

  const apkLink = document.createElement('a');
  apkLink.href = '/api/print/android-bridge-apk';
  apkLink.className = 'btn btn-primary btn-sm btn-auto';
  apkLink.setAttribute('download', 'IncontroPrintBridge.apk');
  apkLink.textContent = 'Descargar IncontroPrintBridge.apk (Android)';

  const checkBridgeBtn = document.createElement('button');
  checkBridgeBtn.type = 'button';
  checkBridgeBtn.className = 'btn btn-secondary btn-sm';
  checkBridgeBtn.textContent = 'Verificar Puente Local (:5155)';

  const bridgeBadge = document.createElement('span');
  bridgeBadge.className = 'badge badge-offline hidden';

  dlBtns.append(apkLink, checkBridgeBtn, bridgeBadge);

  const guideWrap = document.createElement('div');
  guideWrap.className = 'rawbt-guide';

  const guideTitle = document.createElement('h5');
  guideTitle.className = 'rawbt-guide-title';
  guideTitle.textContent = 'Guía de Instalación y Puesta en Marcha (5 pasos)';

  const stepsGrid = document.createElement('div');
  stepsGrid.className = 'rawbt-steps-grid';

  const androidBridgeSteps = [
    {
      num: '1',
      title: 'Descargar e instalar en la tablet',
      html: 'Abre Incontro en Chrome desde la tablet Android, pulsa <strong>Descargar IncontroPrintBridge.apk</strong>, abre el archivo descargado y autoriza <em>Instalar aplicaciones desconocidas</em> cuando Android lo solicite.'
    },
    {
      num: '2',
      title: 'Configurar la impresora Wi-Fi',
      html: 'Abre la app <strong>Incontro Print Bridge</strong> en la tablet, captura la IP fija de la impresora térmica y el puerto <strong><code>9100</code></strong>, pulsa <strong>Iniciar / Reiniciar Servicio</strong> y luego <strong>Imprimir Ticket de Prueba</strong> para verificar el corte de papel.'
    },
    {
      num: '3',
      title: 'Evitar suspensión por batería',
      html: 'En la tablet ve a <strong>Ajustes → Aplicaciones → Incontro Print Bridge → Batería</strong> y selecciona <strong>Sin restricciones</strong> para que Android mantenga activo el servicio en segundo plano.'
    },
    {
      num: '4',
      title: 'Enlazar con Incontro POS',
      html: 'En la sección superior de esta misma pantalla, asegúrate de elegir el modo <strong><code>Puente Local (local-bridge)</code></strong>, captura la misma IP y puerto <strong><code>9100</code></strong>, guarda la configuración y pulsa <strong>Imprimir Prueba</strong>.'
    },
    {
      num: '5',
      title: 'Nota de respaldo (PC Windows 10)',
      html: 'Si se opera desde una PC con Windows 10 en lugar de tablet, ejecuta <code>PanaderiaPOS.PrintAgent.exe</code> en el puerto <code>5155</code> con <code>"DryRun": false</code> en su <code>appsettings.json</code>.'
    }
  ];

  androidBridgeSteps.forEach((step) => {
    const stepCard = document.createElement('article');
    stepCard.className = 'rawbt-step-card';

    const numBadge = document.createElement('span');
    numBadge.className = 'rawbt-step-num';
    numBadge.textContent = step.num;

    const body = document.createElement('div');
    body.className = 'rawbt-step-body';

    const stepHeading = document.createElement('h6');
    stepHeading.className = 'rawbt-step-title';
    stepHeading.textContent = `Paso ${step.num} — ${step.title}`;

    const stepDesc = document.createElement('p');
    stepDesc.className = 'rawbt-step-desc';
    stepDesc.innerHTML = step.html;

    body.append(stepHeading, stepDesc);
    stepCard.append(numBadge, body);
    stepsGrid.appendChild(stepCard);
  });

  guideWrap.append(guideTitle, stepsGrid);

  downloadsCard.append(dlTitle, dlSub, dlBtns, guideWrap);
  card.append(header, form, downloadsCard);
  container.appendChild(card);

  async function refreshValues() {
    const cfg = await loadPrinterConfig();
    modeSelect.value = cfg.modoImpresion || 'local-bridge';
    ipInput.value = cfg.ipImpresora || '192.168.1.200';
    portInput.value = String(cfg.puerto || 9100);
    widthSelect.value = String(cfg.anchoPapelMm || 80);
    remoteInput.value = cfg.remoteAgentUrl || 'http://localhost:5155';
    cutCheck.checked = cfg.corteParcial !== false;
    comandasCheck.checked = cfg.imprimirComandas !== false;
  }

  async function checkLocalBridgeHealth() {
    checkBridgeBtn.disabled = true;
    checkBridgeBtn.textContent = 'Verificando (:5155)...';
    bridgeBadge.classList.remove('hidden', 'badge-online', 'badge-offline');
    bridgeBadge.style.backgroundColor = '';
    bridgeBadge.style.color = '';

    const urls = ['http://127.0.0.1:5155/health', 'http://localhost:5155/health'];
    let active = false;
    for (const url of urls) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      try {
        const resp = await fetch(url, { method: 'GET', signal: controller.signal });
        if (resp.ok) {
          active = true;
          break;
        }
      } catch {
        // Intentar siguiente URL local
      } finally {
        clearTimeout(timer);
      }
    }

    if (active) {
      bridgeBadge.classList.add('badge-online');
      bridgeBadge.textContent = 'Activo en esta tablet';
    } else {
      bridgeBadge.classList.add('badge-offline');
      bridgeBadge.style.backgroundColor = '#fef3c7';
      bridgeBadge.style.color = '#92400e';
      bridgeBadge.textContent = 'No detectado en este dispositivo';
    }

    checkBridgeBtn.disabled = false;
    checkBridgeBtn.textContent = 'Verificar Puente Local (:5155)';
  }

  checkBridgeBtn.addEventListener('click', checkLocalBridgeHealth);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    saveBtn.disabled = true;
    try {
      await savePrinterConfig({
        modoImpresion: modeSelect.value,
        ipImpresora: ipInput.value.trim(),
        puerto: Number(portInput.value || 9100),
        anchoPapelMm: Number(widthSelect.value || 80),
        corteParcial: cutCheck.checked,
        imprimirComandas: comandasCheck.checked,
        remoteAgentUrl: remoteInput.value.trim() || null
      });
      showToast('Configuración de impresora guardada.', 'success');
    } catch (err) {
      showToast(err.message || 'No se pudo guardar la configuración.', 'error');
    } finally {
      saveBtn.disabled = false;
    }
  });

  testBtn.addEventListener('click', async () => {
    testBtn.disabled = true;
    try {
      const res = await sendTestPrint();
      showToast(`Ticket de prueba enviado (${res.channel || 'OK'}).`, 'success');
    } catch (err) {
      showToast(err.message || 'No se detectó la app puente local activa.', 'error');
    } finally {
      testBtn.disabled = false;
    }
  });

  await refreshValues();
  return { reload: refreshValues };
}
