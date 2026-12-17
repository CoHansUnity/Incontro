export class CartManager {
  constructor() {
    this.items = [];
  }

  addCatalogProduct(prod, options = {}) {
    const customDesc = options?.descripcionLibre ? String(options.descripcionLibre).trim().slice(0, 500) : null;
    const unitPrice = options?.precioUnitario != null ? Number(options.precioUnitario) : Number(prod.precio);
    const qty = options?.cantidad != null ? Number(options.cantidad) : 1;
    const isWeightItem = Boolean(options?.isWeightItem);

    const existing = isWeightItem
      ? null
      : this.items.find(
          (i) =>
            i.productoId === prod.id &&
            !i.esPrecioAbierto &&
            !i.isWeightItem &&
            (i.descripcionLibre || '') === (customDesc || '') &&
            Number(i.precioUnitario) === unitPrice
        );
    if (existing) {
      existing.cantidad += qty;
      existing.importe = Number((existing.cantidad * existing.precioUnitario).toFixed(2));
      return;
    }

    const isModoImporte = Boolean(options?.modoImporte) && Number(options?.importeExacto || 0) > 0;
    const exactAmt = isModoImporte ? Number(Number(options.importeExacto).toFixed(2)) : null;

    this.items.push({
      productoId: prod.id,
      productoNombre: prod.nombre,
      descripcionLibre: customDesc,
      saborLabel: options?.saborLabel || null,
      notaCocina: options?.notaCocina || null,
      categoriaNombre: options?.categoriaNombre || prod.categoriaNombre || null,
      destinoImpresion: prod.destinoImpresion || 'Cocina',
      cantidad: qty,
      precioUnitario: unitPrice,
      importe: isModoImporte ? exactAmt : Number((qty * unitPrice).toFixed(2)),
      esPrecioAbierto: Boolean(prod.esPrecioAbierto),
      isWeightItem,
      gramos: options?.gramos || null,
      modoImporte: isModoImporte,
      importeExacto: exactAmt,
      icono: prod.icono || null
    });
  }

  addOpenPriceItem(descripcion, monto) {
    const price = Number(monto);
    this.items.push({
      productoId: null,
      productoNombre: null,
      descripcionLibre: descripcion?.trim() || 'Precio Abierto',
      destinoImpresion: 'Cocina',
      cantidad: 1,
      precioUnitario: price,
      importe: Number(price.toFixed(2)),
      esPrecioAbierto: true
    });
  }

  updateQuantity(index, delta) {
    const item = this.items[index];
    if (!item) return;

    const nextQty = item.cantidad + delta;
    if (nextQty <= 0) {
      this.items.splice(index, 1);
      return;
    }

    item.cantidad = nextQty;
    item.importe = Number((item.cantidad * item.precioUnitario).toFixed(2));
  }

  updateWeightGrams(index, gramos, options = {}) {
    const item = this.items[index];
    if (!item) return;
    const g = Math.max(1, Math.round(Number(gramos) || 0));
    const kg = Math.round((g / 1000) * 1000) / 1000;
    const isModoImporte = Boolean(options?.modoImporte) && Number(options?.importeExacto || 0) > 0;
    const exactAmt = isModoImporte ? Number(Number(options.importeExacto).toFixed(2)) : null;
    item.gramos = g;
    item.isWeightItem = true;
    item.cantidad = kg;
    item.modoImporte = isModoImporte;
    item.importeExacto = exactAmt;
    item.importe = isModoImporte ? exactAmt : Number((kg * item.precioUnitario).toFixed(2));
    const baseParts = String(item.descripcionLibre || item.productoNombre || '')
      .split(' | ')
      .map((s) => s.trim())
      .filter(Boolean);
    const baseName = (item.productoNombre || baseParts[0] || 'Producto').replace(/\s*\(\d+\s*g\)$/i, '').trim();
    const restParts = baseParts.slice(1);
    item.descripcionLibre = [`${baseName} (${g} g)`, ...restParts].join(' | ').slice(0, 500);
  }

  updateItemNote(index, noteText) {
    const item = this.items[index];
    if (!item) return;
    const cleanNote = String(noteText || '').replace(/\|/g, ' ').trim();
    const baseParts = String(item.descripcionLibre || item.productoNombre || '')
      .split(' | ')
      .map((s) => s.trim())
      .filter((s) => s && !/^Nota:\s*/i.test(s));
    if (cleanNote) {
      baseParts.push(`Nota: ${cleanNote}`);
    }
    item.notaCocina = cleanNote || null;
    item.descripcionLibre = baseParts.length > 1 || (baseParts.length === 1 && baseParts[0] !== item.productoNombre)
      ? baseParts.join(' | ').slice(0, 500)
      : null;
  }

  updateUnitPrice(index, newPrice) {
    const item = this.items[index];
    if (!item) return;
    const price = Math.max(0, Number(newPrice || 0));
    if (!Number.isFinite(price)) return;
    item.precioUnitario = Number(price.toFixed(2));
    item.importe = Number((item.cantidad * item.precioUnitario).toFixed(2));
  }

  removeItem(index) {
    this.items.splice(index, 1);
  }

  clear() {
    this.items = [];
  }

  getSubtotal() {
    return Number(this.items.reduce((sum, item) => sum + item.importe, 0).toFixed(2));
  }
}
