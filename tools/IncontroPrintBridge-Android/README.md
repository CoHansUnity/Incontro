# IncontroPrintBridge — Puente de Impresión Android (Kotlin)

Aplicación puente ligera para tablets Android que escucha en `http://127.0.0.1:5155` dentro de un `ForegroundService` con arranque automático (`BOOT_COMPLETED`) y reenvía bytes ESC/POS en Base64 por TCP (`9100`) hacia la impresora térmica Wi-Fi de Incontro.

## Contrato HTTP (con soporte CORS + Private Network Access para Chrome HTTPS)
- `GET /health` → `200 OK` `{ "status": "ok", "service": "IncontroPrintBridge", "port": 5155 }`
- `OPTIONS /api/print/raw` → `204 No Content`
- `POST /api/print/raw` → recibe `{ "base64": "...", "printerIp": "192.168.1.200", "printerPort": 9100 }` y devuelve `200 OK` `{ "printed": true, "target": "...", "bytes": N }` o `502` si la impresora no responde.
- Cabeceras en todas las respuestas: `Access-Control-Allow-Origin`, `Access-Control-Allow-Methods: GET, POST, OPTIONS`, `Access-Control-Allow-Headers: Content-Type`, `Access-Control-Allow-Private-Network: true`.

## Cómo compilar la APK (en un equipo con Android Studio / Gradle + JDK 17)
1. Abre esta carpeta (`tools/IncontroPrintBridge-Android`) en **Android Studio** o ejecuta en terminal con Gradle y Android SDK configurados (`ANDROID_HOME`):
   ```bash
   gradle assembleDebug
   ```
   *(Para firma de producción: `gradle assembleRelease`)*
2. Copia el archivo generado desde:
   `app/build/outputs/apk/debug/app-debug.apk`
   hacia:
   `Entregables/IncontroPrintBridge.apk` (y/o `src/PanaderiaPOS.Api/wwwroot/downloads/IncontroPrintBridge-Android.apk`).
