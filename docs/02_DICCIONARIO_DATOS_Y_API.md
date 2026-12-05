# 02. Diccionario de Datos y Catálogo de API

## 1. Esquemas y Tablas SQL (`PanaderiaPOS_DB`)

### Esquema `pos` (Operación Diaria)
- **`pos.Categorias`**: `Id`, `Nombre` (único), `DestinoImpresion` (`'Cocina' | 'Barra'`), `Activo`.
- **`pos.Productos`**: `Id`, `Codigo` (único), `Nombre`, `Precio`, `CategoriaId` (FK), `EsPrecioAbierto`, `Activo`.
- **`pos.HistorialPrecios`**: `Id`, `ProductoId` (FK), `PrecioAnterior`, `PrecioNuevo`, `FechaCambio`, `Usuario`. Registra automáticamente todo cambio de precio desde Excel o edición manual.
- **`pos.Clientes`**: `Id`, `Nombre`, `Telefono`, `Direccion`, `Notas`.
- **`pos.Folios`**: `Id`, `NumeroFolioConsecutivo` (único, asignado atómicamente), `ClienteUuid` (único filtrado para idempotencia offline), `TipoCanal` (`'Mostrador' | 'Domicilio'`), `Estado` (`'Abierta' | 'EnRuta' | 'Pagada' | 'Cancelada'`), `Subtotal`, `Anticipo`, `SaldoPendiente`, `MetodoPago` (`'Efectivo' | 'Transferencia' | 'Tarjeta'`), `FechaCreacion`, `FechaCierre`, `CajeraId`, `ClienteId`, `ClienteNombre`, `ClienteTelefono`, `ClienteDireccion`.
- **`pos.FolioDetalles`**: `Id`, `FolioId` (FK), `ProductoId` (nullable para precio abierto), `DescripcionLibre`, `Cantidad`, `PrecioUnitario`, `Importe`.
- **`pos.AuditoriaFolios`**: `Id`, `FolioId` (FK), `Accion` (`CREACION`, `LIQUIDACION`, `EDICION`, `CANCELACION`), `ValorAnterior` (`NVARCHAR(MAX)`), `ValorNuevo` (`NVARCHAR(MAX)`), `Motivo`, `Usuario`, `FechaHora`.
- **`pos.CortesCaja`**: `Id`, `TipoCorte` (`'X' | 'Z'`), `FolioInicial`, `FolioFinal`, `TotalMostrador`, `TotalDomicilio`, `TotalEfectivo`, `TotalTransferencia`, `TotalTarjeta`, `TotalPrecioAbierto`, `FoliosPagadosCount`, `FoliosPendientesCount`, `FoliosCanceladosCount`, `Usuario`, `FechaCorte`, `Notas`.

### Esquema `admin` (Gestión Interna y Soporte)
- **`admin.Usuarios`**: `Id`, `Nombre`, `PinHash` (PBKDF2-SHA256), `Rol` (`'Cajera' | 'Administrador' | 'SuperAdmin'`), `Activo`.
- **`admin.MovimientosInternos`**: `Id`, `Concepto`, `Tipo` (`'Bono' | 'HoraExtra' | 'PagoSocio' | 'Otro'`), `Monto`, `Beneficiario`, `FechaHora`, `Notas`.
- **`admin.TicketsSoporte`**: `Id`, `Titulo`, `Descripcion`, `FolioRelacionado`, `Estado` (`'Abierto' | 'EnRevision' | 'Resuelto'`), `RespuestaSoporte`, `CreadoPor`, `FechaCreacion`, `FechaRespuesta`.

## 2. Reglas de Seguridad y Negocio
- **Jerarquía de 3 Roles por PIN:**
  - `Cajera`: acceso exclusivo a operación `pos`, cortes operativos y creación de tickets de soporte (JWT 8h).
  - `Administrador`: acceso a `pos` + `admin` (catálogos, Excel, auditoría, historial de cortes, movimientos internos y respuesta de tickets) con expiración corta de **3 minutos** (`ClockSkew = 0`).
  - `SuperAdmin`: acceso total (`pos` + `admin` + `superadmin` para gestión de usuarios/roles/PINs) con expiración de **10 minutos** (`ClockSkew = 0`).
- **Unicidad de PIN Activo y Protección:** No se permiten PINs duplicados entre usuarios activos (`409 Conflict`) ni desactivar/degradar al último `SuperAdmin` activo.
- **Rate Limiting:** `/api/auth/login` limitado a **5 intentos/minuto por IP** + bloqueo temporal de 5 minutos tras 5 fallos consecutivos.
- **Inmutabilidad de Folios:** No existe borrado físico (`DELETE`). Toda edición o cancelación requiere `Motivo` y genera registro en `pos.AuditoriaFolios`.

## 3. Catálogo de Endpoints REST
- **Salud & Auth:** `GET /api/health`, `POST /api/auth/login`, `GET /api/auth/me`.
- **SuperAdmin (`/api/superadmin/usuarios`):** `GET /`, `POST /`, `PUT /{id}`, `PATCH /{id}/pin`, `PATCH /{id}/estado`.
- **Catálogos:** `GET /api/catalogo/sync`, `GET /api/catalogo/plantilla-excel` (Admin), `POST /api/catalogo/importar-excel` (Admin), `GET /api/catalogo/historial-precios/{productoId}` (Admin), `POST/PUT /api/catalogo/productos` (Admin), `POST/PUT /api/catalogo/clientes` (Admin).
- **Folios:** `POST /api/folios`, `GET /api/folios/activos`, `PATCH /api/folios/{id}/liquidar`, `PATCH /api/folios/{id}/editar`, `PATCH /api/folios/{id}/cancelar`, `GET /api/folios/{id}/auditoria` (Admin).
- **Cortes:** `GET /api/cortes/preview-x`, `POST /api/cortes/ejecutar`, `GET /api/cortes/historial` (Admin), `GET /api/cortes/exportar-excel` (Admin).
- **Admin Privado & Soporte:** `GET/POST /api/admin/movimientos` (Admin), `GET/POST /api/soporte/tickets`, `PATCH /api/soporte/tickets/{id}/responder` (Admin).
- **PrintAgent (`:5155`):** `GET /health`, `POST /print/ticket`, `POST /print/corte`.
