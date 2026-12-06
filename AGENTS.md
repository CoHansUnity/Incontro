# Instrucciones para Agentes de IA — Proyecto Incontro (PanaderiaPOS)

Antes de modificar código, base de datos, archivos estáticos (`wwwroot/`) o infraestructura en este repositorio, es **obligatorio** leer y cumplir íntegramente las 8 reglas definidas en:

- [DIRECTIVAS_DESARROLLO_HA.md](./DIRECTIVAS_DESARROLLO_HA.md)

## Recordatorios Críticos Rápidos
1. **Despliegue Dual:** Siempre hacer push a `origin` (`main` en GitHub) además de `forgejo` para mantener sincronizados **Nodo A** y **Nodo B**.
2. **Service Worker (`wwwroot/sw.js`):** Incrementar la versión de caché (`v14`+) en cualquier cambio dentro de `wwwroot/`.
3. **Arquitectura Modular:** Mantener HTML, CSS y JS estrictamente separados (cero scripts/estilos inline).
4. **SQL Server Express (`PanaderiaPOS_DB`):** Modelo `FULL` con Log Shipping cada 5 min hacia Nodo B; migraciones siempre idempotentes.
