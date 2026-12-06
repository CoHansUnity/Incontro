function formatCurrency(val) {
  return `$${Number(val || 0).toLocaleString('es-MX', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
}

function buildSmoothPath(points) {
  if (!points.length) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = ((p0.x + p1.x) / 2).toFixed(1);
    d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

export function renderSalesLineChart(containerEl, serie = []) {
  if (!containerEl) return;
  containerEl.innerHTML = '';

  if (!serie.length) {
    containerEl.innerHTML = '<div class="dash-empty">Sin ventas registradas en este periodo.</div>';
    return;
  }

  const width = 540;
  const height = 215;
  const padL = 48;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxVal = Math.max(
    100,
    ...serie.map((s) => Math.max(Number(s.total || 0), Number(s.mostrador || 0), Number(s.domicilio || 0)))
  );

  const xFor = (idx) => {
    if (serie.length === 1) return padL + plotW / 2;
    return padL + (idx * plotW) / (serie.length - 1);
  };
  const yFor = (val) => padT + plotH - (Number(val || 0) / maxVal) * plotH;

  const svgNs = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNs, 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('class', 'svg-line-chart');

  // Líneas guía horizontales
  for (let i = 0; i <= 4; i++) {
    const ratio = i / 4;
    const y = padT + plotH * (1 - ratio);
    const line = document.createElementNS(svgNs, 'line');
    line.setAttribute('x1', padL);
    line.setAttribute('x2', width - padR);
    line.setAttribute('y1', y);
    line.setAttribute('y2', y);
    line.setAttribute('stroke', '#ece9e0');
    line.setAttribute('stroke-width', '1');
    svg.appendChild(line);

    const lbl = document.createElementNS(svgNs, 'text');
    lbl.setAttribute('x', padL - 6);
    lbl.setAttribute('y', y + 4);
    lbl.setAttribute('text-anchor', 'end');
    lbl.setAttribute('font-size', '10');
    lbl.setAttribute('fill', '#6b705c');
    lbl.textContent = `$${Math.round(maxVal * ratio)}`;
    svg.appendChild(lbl);
  }

  const seriesDefs = [
    { key: 'mostrador', color: '#243127', label: 'Mostrador' },
    { key: 'domicilio', color: '#b08245', label: 'Domicilio' },
    { key: 'total', color: '#6e7b44', label: 'Total' }
  ];

  for (const def of seriesDefs) {
    const pts = serie.map((item, idx) => ({
      x: xFor(idx),
      y: yFor(item[def.key]),
      val: Number(item[def.key] || 0),
      etiqueta: item.etiqueta
    }));

    const path = document.createElementNS(svgNs, 'path');
    path.setAttribute('d', buildSmoothPath(pts));
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', def.color);
    path.setAttribute('stroke-width', def.key === 'total' ? '2.5' : '2');
    if (def.key === 'total') {
      path.setAttribute('stroke-dasharray', '4 3');
    }
    svg.appendChild(path);
  }

  // Etiquetas X
  const stepLabel = serie.length > 10 ? Math.ceil(serie.length / 8) : 1;
  serie.forEach((item, idx) => {
    if (idx % stepLabel !== 0 && idx !== serie.length - 1) return;
    const tx = document.createElementNS(svgNs, 'text');
    tx.setAttribute('x', xFor(idx));
    tx.setAttribute('y', height - 8);
    tx.setAttribute('text-anchor', 'middle');
    tx.setAttribute('font-size', '10');
    tx.setAttribute('fill', '#6b705c');
    tx.textContent = item.etiqueta;
    svg.appendChild(tx);
  });

  const tooltip = document.createElement('div');
  tooltip.className = 'chart-tooltip hidden';

  // Puntos interactivos
  serie.forEach((item, idx) => {
    const cx = xFor(idx);
    const cy = yFor(item.total);

    const dot = document.createElementNS(svgNs, 'circle');
    dot.setAttribute('cx', cx);
    dot.setAttribute('cy', cy);
    dot.setAttribute('r', '5');
    dot.setAttribute('fill', '#243127');
    dot.setAttribute('stroke', '#ffffff');
    dot.setAttribute('stroke-width', '2');
    dot.style.cursor = 'pointer';

    const showTip = () => {
      tooltip.textContent = `${item.etiqueta} · Total: ${formatCurrency(item.total)} (Most: ${formatCurrency(item.mostrador)} | Dom: ${formatCurrency(item.domicilio)})`;
      tooltip.style.left = `${(cx / width) * 100}%`;
      tooltip.style.top = `${(cy / height) * 100}%`;
      tooltip.classList.remove('hidden');
    };
    const hideTip = () => tooltip.classList.add('hidden');

    dot.addEventListener('mouseenter', showTip);
    dot.addEventListener('click', showTip);
    dot.addEventListener('mouseleave', hideTip);
    svg.appendChild(dot);
  });

  containerEl.appendChild(svg);
  containerEl.appendChild(tooltip);
}

export function renderRevenueDonutChart(containerEl, desglose, totalIngresos) {
  if (!containerEl) return;
  containerEl.innerHTML = '';

  const most = Number(desglose?.mostrador?.monto || 0);
  const dom = Number(desglose?.domicilio?.monto || 0);
  const ant = Number(desglose?.anticipos?.monto || 0);
  const baseTotal = most + dom;

  const size = 168;
  const r = 62;
  const circ = 2 * Math.PI * r;
  const svgNs = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNs, 'svg');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('class', 'donut-svg');

  const bgCircle = document.createElementNS(svgNs, 'circle');
  bgCircle.setAttribute('cx', size / 2);
  bgCircle.setAttribute('cy', size / 2);
  bgCircle.setAttribute('r', r);
  bgCircle.setAttribute('fill', 'none');
  bgCircle.setAttribute('stroke', '#ece9e0');
  bgCircle.setAttribute('stroke-width', '18');
  svg.appendChild(bgCircle);

  if (baseTotal > 0) {
    const mostLen = (most / baseTotal) * circ;
    const domLen = (dom / baseTotal) * circ;

    const segMost = document.createElementNS(svgNs, 'circle');
    segMost.setAttribute('cx', size / 2);
    segMost.setAttribute('cy', size / 2);
    segMost.setAttribute('r', r);
    segMost.setAttribute('fill', 'none');
    segMost.setAttribute('stroke', '#243127');
    segMost.setAttribute('stroke-width', '18');
    segMost.setAttribute('stroke-dasharray', `${mostLen.toFixed(2)} ${circ.toFixed(2)}`);
    segMost.setAttribute('transform', `rotate(-90 ${size / 2} ${size / 2})`);
    svg.appendChild(segMost);

    if (domLen > 0) {
      const segDom = document.createElementNS(svgNs, 'circle');
      segDom.setAttribute('cx', size / 2);
      segDom.setAttribute('cy', size / 2);
      segDom.setAttribute('r', r);
      segDom.setAttribute('fill', 'none');
      segDom.setAttribute('stroke', '#b08245');
      segDom.setAttribute('stroke-width', '18');
      segDom.setAttribute('stroke-dasharray', `${domLen.toFixed(2)} ${circ.toFixed(2)}`);
      segDom.setAttribute('stroke-dashoffset', (-mostLen).toFixed(2));
      segDom.setAttribute('transform', `rotate(-90 ${size / 2} ${size / 2})`);
      svg.appendChild(segDom);
    }
  }

  const centerLbl = document.createElementNS(svgNs, 'text');
  centerLbl.setAttribute('x', size / 2);
  centerLbl.setAttribute('y', size / 2 - 6);
  centerLbl.setAttribute('text-anchor', 'middle');
  centerLbl.setAttribute('font-size', '10');
  centerLbl.setAttribute('fill', '#6b705c');
  centerLbl.textContent = 'Total MXN';
  svg.appendChild(centerLbl);

  const centerVal = document.createElementNS(svgNs, 'text');
  centerVal.setAttribute('x', size / 2);
  centerVal.setAttribute('y', size / 2 + 13);
  centerVal.setAttribute('text-anchor', 'middle');
  centerVal.setAttribute('font-size', '14');
  centerVal.setAttribute('font-weight', '800');
  centerVal.setAttribute('fill', '#243127');
  centerVal.textContent = formatCurrency(totalIngresos);
  svg.appendChild(centerVal);

  const legend = document.createElement('div');
  legend.className = 'donut-legend-list';

  const rows = [
    { label: 'Mostrador', color: '#243127', monto: most, pct: desglose?.mostrador?.pct ?? 0 },
    { label: 'Domicilio', color: '#b08245', monto: dom, pct: desglose?.domicilio?.pct ?? 0 }
  ];
  if (ant > 0) {
    rows.push({ label: 'Anticipos en ruta', color: '#6e7b44', monto: ant, pct: desglose?.anticipos?.pct ?? 0 });
  }

  for (const row of rows) {
    const item = document.createElement('div');
    item.className = 'donut-legend-row';
    item.innerHTML = `
      <span class="chart-legend-item">
        <span class="chart-swatch" style="background-color:${row.color}"></span>
        <span>${row.label} (${row.pct}%)</span>
      </span>
      <strong>${formatCurrency(row.monto)}</strong>
    `;
    legend.appendChild(item);
  }

  containerEl.appendChild(svg);
  containerEl.appendChild(legend);
}
