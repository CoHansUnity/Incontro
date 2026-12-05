# 01. Arquitectura y Stack Tecnológico — Panadería POS

## 1. Visión General
El sistema **Panadería POS** es una aplicación web progresiva (**PWA Offline-First**) diseñada para operar de forma continua en tabletas y terminales de caja en mostrador y pedidos a domicilio, respaldada por una API REST en **.NET 8**, **Microsoft SQL Server Express** y un agente local de impresión térmica **ESC/POS**.

```mermaid
flowchart LR
    Tablet["Tablet / Navegador PWA (ES6+ Modular)"] -->|"HTTP/HTTPS :5150"| Api[".NET 8 Minimal API (PanaderiaPOS.Api)"]
    Tablet -->|"Persistencia Local"| IDB["IndexedDB (PanaderiaPOS_OfflineDB)"]
    Tablet -->|"HTTP LAN :5155"| PrintAgent["PanaderiaPOS.PrintAgent (.NET 8)"]
    PrintAgent -->|"TCP Raw :9100"| Printer["Impresora Térmica Ethernet 80mm"]
    Api -->|"Named Pipe / TCP"| Sql["SQL Server Express (PanaderiaPOS_DB)"]
```

## 2. Stack Tecnológico
- **Backend API:** .NET 8 (`PanaderiaPOS.Api`), Minimal APIs organizadas por dominio (`AuthEndpoints`, `CatalogoEndpoints`, `FolioEndpoints`, `CorteEndpoints`, `AdminEndpoints`, `SoporteEndpoints`, `HealthEndpoints`), `Microsoft.Data.SqlClient` 5.2.2, `ClosedXML` 0.104.2, JWT Bearer + Rate Limiting nativo.
- **Base de Datos:** Microsoft SQL Server Express (`PanaderiaPOS_DB`) con aislamiento en dos esquemas:
  - `pos`: operación diaria de ventas, catálogos, folios, cortes y auditoría.
  - `admin`: usuarios/PINs, movimientos internos privados y tickets de soporte.
- **Frontend PWA:** HTML5, CSS3 y JavaScript ES6+ estrictamente modular (`/wwwroot/css/`, `/wwwroot/js/api/`, `/wwwroot/js/offline/`, `/wwwroot/js/ui/`, `/wwwroot/views/`) + Service Worker (`sw.js`).
- **Impresión Térmica:** `PanaderiaPOS.PrintAgent` (.NET 8) escuchando en puerto `5155` para evitar conflictos con servicios existentes (`5055` ocupado por `seerr`) y enviando comandos raw ESC/POS al puerto `9100` de la impresora (con modo simulación `DryRun` configurable).

## 3. Flujo Offline-First (HTTP LAN y HTTPS)
1. En redes locales HTTP (`http://192.168.100.152:5150`), los navegadores restringen `SharedArrayBuffer` y OPFS por no ser contexto seguro.
2. Por ello, `sqliteClient.js` y `opfsStorage.js` utilizan **IndexedDB (`PanaderiaPOS_OfflineDB`)** como motor universal de persistencia sin dependencias de cabeceras COOP/COEP.
3. Al iniciar sesión, `syncApi.js` descarga `/api/catalogo/sync` y actualiza los almacenes locales (`categorias`, `productos`, `clientes`).
4. Si se pierde la red al emitir una venta, el folio se guarda en `folios` con identificador temporal `OFF-XXXX` y se encola en `syncOutbox` (`syncQueue.js`).
5. Al recuperar conectividad, `app.js` vacía automáticamente `syncOutbox` enviando `POST /api/folios` con `ClienteUuid` idempotente para evitar duplicados en SQL Server.
