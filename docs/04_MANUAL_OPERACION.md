# 04. Manual de Operación — Caja y Administración

## 1. Operación para Cajeras (PIN `Cajera`)
1. **Inicio de Sesión:** Ingresar PIN numérico en la pantalla principal. La PWA sincroniza automáticamente categorías, productos y clientes en IndexedDB.
2. **Venta en Mostrador:**
   - Seleccionar canal **Mostrador**.
   - Tocar productos de la cuadrícula o usar **`+ Precio Abierto`** para pasteles especiales/personalizados.
   - Dejar **Anticipo** vacío para cobro de contado (`Pagada`), o capturar un monto parcial para pedidos (`Abierta` con saldo pendiente).
   - Seleccionar método de pago y pulsar **Confirmar Folio e Imprimir**.
3. **Pedido a Domicilio:**
   - Seleccionar canal **Domicilio**, elegir cliente frecuente o capturar Nombre, Teléfono y Dirección.
   - Si el repartidor cobrará al entregar, dejar anticipo en `0`: el folio queda en estado **`EnRuta`** y el ticket imprime el banner **`*** DOMICILIO ***`** y **`POR COBRAR`**.
4. **Notas en Ruta y Pendientes:**
   - Al regresar el repartidor o al liquidar un pedido con anticipo, abrir **Notas en Ruta y Pendientes** y presionar **Liquidar**.
   - Para cancelar una nota, presionar **Cancelar** e ingresar el **Motivo obligatorio** (queda registrado en auditoría).
5. **Cortes X / Z y Soporte:**
   - En **Cortes X / Z**, consultar la vista previa y ejecutar **Corte Parcial (X)** o **Corte Final (Z)** con impresión térmica.
   - En **Reportar / Soporte**, levantar observaciones vinculadas a un folio para revisión de Administración.

## 2. Operación para Administración (PIN `Administrador`)
- **Sesión Privilegiada:** Por seguridad, el token `Administrador` expira tras **3 minutos**.
- **Carga Masiva Excel:** Descargar la plantilla `.xlsx`, llenar hojas `Productos` y `Clientes` e importar. Todo cambio de precio queda registrado automáticamente en `HistorialPrecios`.
- **Cortes e Historial:** Filtrar cortes X/Z por rango de fechas y descargar el **Excel Estadístico** (3 hojas: `Resumen_Cortes`, `Detalle_Folios`, `Auditoria_Cambios`).
- **Control Interno (Privado):** Registrar bonos, horas extras o pagos a socios en la pestaña exclusiva de Administración (invisible para Cajera).
- **Tickets de Soporte:** Revisar observaciones de caja, registrar respuesta técnica y marcar como `Resuelto`.

## 3. Operación para Super Usuario (PIN `SuperAdmin`)
- **Sesión y Navegación:** Token con expiración de **10 minutos** y barra superior para alternar libremente entre **Super Usuario**, **Administración** y **Caja POS**.
- **Gestión de Usuarios:** Alta de nuevos usuarios (`Cajera`, `Administrador`, `SuperAdmin`) con PIN único de 4 a 8 dígitos, edición de nombre/rol, cambio de PIN y activación/desactivación (protegiendo siempre al último `SuperAdmin` activo).
