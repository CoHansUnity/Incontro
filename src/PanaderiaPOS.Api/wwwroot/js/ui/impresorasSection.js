import { loadPrinterConfig, savePrinterConfig, sendTestPrint } from '../services/printClient.js?v=101';
import { showToast } from './toast.js?v=101';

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
  testBtn.textContent = 'Imprimir Ticket de Prueba';

  btnRow.append(saveBtn, testBtn);
  form.append(grid, switchesRow, btnRow);

  // Descargas e Instrucciones
  const downloadsCard = document.createElement('div');
  downloadsCard.className = 'card stack-sm';
  const dlTitle = document.createElement('h4');
  dlTitle.className = 'card-title';
  dlTitle.textContent = 'Instaladores Locales (/downloads/)';
  const dlSub = document.createElement('p');
  dlSub.className = 'card-subtitle';
  dlSub.textContent = 'Descarga directa desde este servidor para operar en el Wi-Fi local sin depender de Internet.';

  const dlBtns = document.createElement('div');
  dlBtns.className = 'form-inline';

  const apkLink = document.createElement('a');
  apkLink.href = '/downloads/IncontroPrintBridge-Android.apk';
  apkLink.className = 'btn btn-primary btn-sm btn-auto';
  apkLink.setAttribute('download', 'IncontroPrintBridge-Android.apk');
  apkLink.textContent = 'Descargar Puente Android (.apk)';

  const winLink = document.createElement('a');
  winLink.href = '/downloads/IncontroPrintAgent-Win.zip';
  winLink.className = 'btn btn-secondary btn-sm';
  winLink.setAttribute('download', 'IncontroPrintAgent-Win.zip');
  winLink.textContent = 'Descargar Agente Windows (.zip)';

  const dlStatus = document.createElement('span');
  dlStatus.className = 'card-subtitle';
  dlStatus.textContent = 'Verificando disponibilidad de instaladores...';

  dlBtns.append(apkLink, winLink);

  const guideWrap = document.createElement('div');
  guideWrap.className = 'rawbt-guide';

  const guideTitle = document.createElement('h5');
  guideTitle.className = 'rawbt-guide-title';
  guideTitle.textContent = 'Guía de Configuración en Tablet Android (RawBT) — 4 Pasos';

  const stepsGrid = document.createElement('div');
  stepsGrid.className = 'rawbt-steps-grid';

  const rawbtSteps = [
    {
      num: '1',
      title: 'Instalar RawBT Print Service',
      html: 'Abre <strong>Google Play Store</strong> en la tablet Android, busca e instala <strong>RawBT Print Service</strong> (si subiste el instalador al servidor, usa también el botón de descarga directa <code>/downloads/IncontroPrintBridge-Android.apk</code>).'
    },
    {
      num: '2',
      title: 'Configurar IP y Puerto de la Impresora',
      html: 'Abre RawBT, entra a <strong>Ajustes (icono de engrane)</strong>, selecciona <strong>Método de conexión: Red (Ethernet / Wi-Fi)</strong>, escribe la misma <strong>IP</strong> y <strong>Puerto (9100)</strong> configurados arriba en esta pantalla y ajusta el ancho de papel a <strong>80 mm (48 caracteres)</strong>.'
    },
    {
      num: '3',
      title: 'Mantener Activo en Segundo Plano (Turnos de 14 h)',
      html: 'Activa el interruptor principal de <strong>RawBT</strong> (y <strong>Servidor HTTP local</strong> en puerto <code>40213</code> si está disponible en tu versión), acepta los permisos solicitados y en <strong>Ajustes de Android → Aplicaciones → RawBT → Batería</strong> marca <strong>Sin restricciones</strong> para evitar que Android cierre el servicio de impresión.'
    },
    {
      num: '4',
      title: 'Probar Impresión desde Incontro',
      html: 'Pulsa <strong>Guardar Configuración</strong> arriba y después toca <strong>Imprimir Ticket de Prueba</strong>; debe salir un ticket corto con el emblema de <strong>Incontro</strong> y corte parcial automático.'
    }
  ];

  rawbtSteps.forEach((step) => {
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

  downloadsCard.append(dlTitle, dlSub, dlBtns, dlStatus, guideWrap);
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

  async function checkDownloads() {
    const checks = [
      { url: '/downloads/IncontroPrintBridge-Android.apk', label: 'Android APK', link: apkLink },
      { url: '/downloads/IncontroPrintAgent-Win.zip', label: 'Windows ZIP', link: winLink }
    ];
    const parts = [];
    for (const c of checks) {
      try {
        const resp = await fetch(c.url, { method: 'HEAD' });
        if (resp.ok) {
          parts.push(`${c.label}: Disponible`);
        } else {
          parts.push(`${c.label}: Pendiente de subir`);
          c.link.classList.add('hidden');
        }
      } catch {
        parts.push(`${c.label}: Sin verificar`);
      }
    }
    dlStatus.textContent = parts.join(' · ');
  }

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

  await Promise.allSettled([refreshValues(), checkDownloads()]);
  return { reload: refreshValues };
}
