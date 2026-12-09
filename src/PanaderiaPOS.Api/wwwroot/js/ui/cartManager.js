export class CartManager {
  constructor() {
    this.items = [];
  }

  addCatalogProduct(prod, options = {}) {
    const customDesc = options?.descripcionLibre ? String(options.descripcionLibre).trim().slice(0, 200) : null;
    const existing = this.items.find(
      (i) => i.productoId === prod.id && !i.esPrecioAbierto && (i.descripcionLibre || '') === (customDesc || '')
    );
    if (existing) {
      existing.cantidad += 1;
      existing.importe = Number((existing.cantidad * existing.precioUnitario).toFixed(2));
      return;
    }

    this.items.push({
      productoId: prod.id,
      productoNombre: prod.nombre,
      descripcionLibre: customDesc,
      saborLabel: options?.saborLabel || null,
      notaCocina: options?.notaCocina || null,
      destinoImpresion: prod.destinoImpresion || 'Cocina',
      cantidad: 1,
      precioUnitario: Number(prod.precio),
      importe: Number(prod.precio),
      esPrecioAbierto: Boolean(prod.esPrecioAbierto),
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
