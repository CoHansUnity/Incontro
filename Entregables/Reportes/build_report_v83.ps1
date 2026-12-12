$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
Add-Type -AssemblyName System.Drawing

$outDir   = "C:\Users\Administrator\Documents\Incontro\Entregables\Reportes"
$imgDir   = Join-Path $outDir "capturas_v83"
$docxPath = Join-Path $outDir "Reporte_Entrega_Final_Incontro_v83.docx"
$htmlPath = Join-Path $outDir "Reporte_Entrega_Final_Incontro_v83.html"
$pdfPath  = Join-Path $outDir "Reporte_Entrega_Final_Incontro_v83.pdf"

$fechaStr = "11 de diciembre de 2026"

# 1. Define structured data extracted from PanaderiaPOS_DB
$resumenTabla = @(
    @{ Punto = "Punto 1"; Titulo = "Modificador de Refrescos (Tamaño -> Sabor)"; Version = "v75"; Estado = "Activo en Producción" },
    @{ Punto = "Punto 2"; Titulo = "Venta por Gramos Exactos (KG Café, Galleta, Chunks, Choux)"; Version = "v75"; Estado = "Activo en Producción" },
    @{ Punto = "Punto 3a"; Titulo = "Pasteles para Eventos y Pedidos Especiales"; Version = "v81 - v82"; Estado = "Activo en Producción" },
    @{ Punto = "Punto 3b"; Titulo = "Comentarios Abiertos en Comidas y Bebidas"; Version = "v75"; Estado = "Activo en Producción" },
    @{ Punto = "Punto 4"; Titulo = "Matriz de Baguettes + Extras en Pizzas"; Version = "v75"; Estado = "Activo en Producción" },
    @{ Punto = "Punto 5"; Titulo = "Búsqueda de Clientes por Nombre y Auto-registro"; Version = "v77"; Estado = "Activo en Producción" },
    @{ Punto = "Punto 6"; Titulo = "Confirmar / Cambiar / Pago Mixto en Caja y Pendientes"; Version = "v79 - v80"; Estado = "Activo en Producción" },
    @{ Punto = "Punto 7"; Titulo = "Selección Múltiple por Long-Press (Liquidar / Cancelar)"; Version = "v78"; Estado = "Activo en Producción" },
    @{ Punto = "Punto 9"; Titulo = "Facturar Tickets, Facturas Pendientes y Corte Z"; Version = "v83"; Estado = "Activo en Producción" },
    @{ Punto = "Punto 10"; Titulo = "Mayoristas y Descuentos (Personal Incontro sin PIN)"; Version = "v76"; Estado = "Activo en Producción" },
    @{ Punto = "Punto 11"; Titulo = "Menú Lateral Pedidos Pendientes (Abonos y Adiciones)"; Version = "v81"; Estado = "Activo en Producción" },
    @{ Punto = "Punto 8"; Titulo = "Módulo de Mesas y Cuentas Abiertas (Salón)"; Version = "Cotización Aparte"; Estado = "Módulo Independiente" }
)

$secciones = @(
    @{
        Heading = "1. Modificador para Refrescos (Punto 1 — v75)"
        QueSeHizo = "Se replicó el flujo guiado de Pizzas para la categoría de refrescos en CHOCO/SODA (1. Tamaño / Presentación -> 2. Sabor de refresco -> 3. Agregar a comanda). Se creó la categoría oculta SABORES REFRESCO en PanaderiaPOS_DB con los 6 sabores oficiales del catálogo para mantener la pantalla principal limpia y permitir su edición desde Administración."
        ComoOpera = "Al tocar cualquier refresco en caja, el cajero elige primero si es 600ML o 2LT (Mostrador o Mesa) y después selecciona el sabor. Tamaño, sabor y nota opcional quedan impresos en el ticket del cliente y en la comanda interna de Barra."
        TablaHeaders = @("Código", "Producto / Sabor", "Categoría", "Precio")
        TablaRows = @(
            @("18026", "REFRESCO 600ML MOSTRADOR", "CHOCO/SODA", "`$29.00"),
            @("20002", "REFRESCO 600ML MESA", "CHOCO/SODA", "`$32.00"),
            @("20001", "REFRESCO 2LT MOSTRADOR", "CHOCO/SODA", "`$55.00"),
            @("20004", "REFRESCO 2LT MESA", "CHOCO/SODA", "`$60.00"),
            @("22055", "COCA COLA", "SABORES REFRESCO", "`$0.00"),
            @("22056", "COCA COLA LIGHT", "SABORES REFRESCO", "`$0.00"),
            @("22057", "SPRITE", "SABORES REFRESCO", "`$0.00"),
            @("22058", "AGUA MINERAL", "SABORES REFRESCO", "`$0.00"),
            @("22059", "SQUIRT", "SABORES REFRESCO", "`$0.00"),
            @("22060", "SIDRAL MANZANA", "SABORES REFRESCO", "`$0.00")
        )
        Imagen = "01_modificador_refrescos.png"
        Caption = "Captura 1: Selector de refrescos con presentaciones (Mostrador/Mesa) y los 6 sabores oficiales."
    },
    @{
        Heading = "2. Venta por Gramos Exactos en Productos por Kilo (Punto 2 — v75)"
        QueSeHizo = "Se habilitó el teclado numérico táctil de gramaje exacto para todos los productos por kilo, actualizando KG CHOUX a `$440.00 e incorporando KG CHUNKS (`$440.00) en la categoría PAN. El sistema calcula Cantidad = gramos / 1000 a 3 decimales y el importe proporcional exacto, manteniendo líneas independientes por gramaje en comanda y los 4 generadores de tickets."
        ComoOpera = "Al seleccionar KG CAFE, KG GALLETA, KG CHUNKS, KG CHOUX o cualquier producto por kilo, aparece el teclado con accesos rápidos (250 g, 350 g, 500 g, 750 g, 1000 g) y captura libre. Si se requiere ajustar el peso, basta tocar la insignia de gramos en la comanda."
        TablaHeaders = @("Código", "Producto por Kilo", "Categoría", "Precio / KG")
        TablaRows = @(
            @("25002", "KG CAFE", "KG CAFE", "`$460.00"),
            @("25001", "PLANCHUELA", "KG CAFE", "`$430.00"),
            @("25005", "KG CHOUX", "PAN", "`$440.00"),
            @("25007", "KG CHUNKS", "PAN", "`$440.00"),
            @("25003", "KG GALLETA", "PAN", "`$336.00"),
            @("25004", "KG SOLETA", "PAN", "`$336.00"),
            @("30006", "HOJALDRE KG", "PAN", "`$120.00"),
            @("30008", "CHANTILLY KG", "REPOSTERIA Y NEVERIA", "`$140.00")
        )
        Imagen = "02_captura_gramos_kg.png"
        Caption = "Captura 2: Teclado táctil de gramaje exacto sobre KG CHUNKS (`$440.00/kg) calculando 350 g = `$154.00."
    },
    @{
        Heading = "3. Zona de Comentarios Abiertos en Comidas y Bebidas (Punto 3b — v75)"
        QueSeHizo = "Se amplió pos.FolioDetalles.DescripcionLibre a NVARCHAR(500) en SQL Server y se agregó el botón compacto 'Nota' por cada partida de comida o bebida en la comanda (excluyendo desechables y bolsas), imprimiendo las indicaciones en el ticket del cliente y con prefijo '>' en Cocina y Barra."
        ComoOpera = "El cajero toca el botón 'Nota' debajo de cualquier producto en la comanda, escribe la indicación abierta (ej. 'Bien dorado, mantequilla aparte') y guarda; la nota aparece al instante en caja y en la comanda de producción."
        TablaHeaders = @()
        TablaRows = @()
        Imagen = "03_comentarios_comanda.png"
        Caption = "Captura 3: Captura de comentario abierto sobre una partida en comanda."
    },
    @{
        Heading = "4. Matriz de Baguettes y Extras en Pizzas (Punto 4 — v75)"
        QueSeHizo = "Para Baguettes se creó la matriz táctil con selección múltiple de ingredientes extra desde EXTRAS/MEDIAS y comentario abierto. Para Pizzas se integró dentro del modal existente la sección de Ingredientes Extra cobrando dinámicamente según el tamaño (EXTRA CH `$14.00, EXTRA M `$17.00, EXTRA G `$21.00)."
        ComoOpera = "Al elegir Baguette o Pizza, el cajero marca los ingredientes extra solicitados; el sistema suma automáticamente su costo al precio unitario y detalla cada extra en comanda, ticket y Cocina."
        TablaHeaders = @("Código", "Extra / Ingrediente", "Categoría", "Costo Adicional")
        TablaRows = @(
            @("11016", "EXTRA CH (por ingrediente)", "INGREDIENTES", "`$14.00"),
            @("11015", "EXTRA M (por ingrediente)", "INGREDIENTES", "`$17.00"),
            @("11014", "EXTRA G (por ingrediente)", "INGREDIENTES", "`$21.00"),
            @("35011", "ADEREZO/PARMESANO", "EXTRAS/MEDIAS", "`$7.00"),
            @("35006", "QUESO BLANCO/AMARILLO/GOUDA", "EXTRAS/MEDIAS", "`$8.00"),
            @("35002", "C/FRIA SANDWICH", "EXTRAS/MEDIAS", "`$12.00"),
            @("35008", "CF BAGUETTE O ENS", "EXTRAS/MEDIAS", "`$16.00"),
            @("35003", "CARNE RES", "EXTRAS/MEDIAS", "`$20.00"),
            @("35004", "CARNE POLLO", "EXTRAS/MEDIAS", "`$22.00"),
            @("35010", "LATA ATUN", "EXTRAS/MEDIAS", "`$28.00"),
            @("35001", "PORCION PIERNA", "EXTRAS/MEDIAS", "`$38.00")
        )
        Imagen = "04_baguette_y_pizza_extras.png"
        Caption = "Captura 4: Matriz de Baguette con selección múltiple de ingredientes extra y cálculo de total en vivo."
    },
    @{
        Heading = "5. Búsqueda de Clientes por Nombre y Auto-registro en Domicilio (Punto 5 — v77)"
        QueSeHizo = "En el Paso 2 de Domicilio se añadió búsqueda en tiempo real desde el campo Nombre del cliente (a partir de 2 caracteres, ignorando acentos y mayúsculas) manteniendo el auto-registro automático en pos.Clientes cuando el teléfono de 10 dígitos es nuevo."
        ComoOpera = "El cajero puede buscar por teléfono de 10 dígitos o escribir el nombre para elegir al cliente del desplegable táctil (rellenando teléfono, dirección y dos cruces). Si el cliente es nuevo, el texto escrito se conserva y se registra automáticamente al confirmar la venta."
        TablaHeaders = @()
        TablaRows = @()
        Imagen = "05_buscador_clientes_domicilio.png"
        Caption = "Captura 5: Desplegable en tiempo real desde Nombre del cliente en Paso 2 de Domicilio."
    },
    @{
        Heading = "6. Confirmar Método y Pago Mixto en Caja y Pendientes (Punto 6 — v79 y v80)"
        QueSeHizo = "Se creó la tabla pos.FolioPagos en SQL Server (con EsAnticipo) y se integró el pago Mixto (2 formas de pago) tanto en el Paso 3 de la caja normal como en el modal 'Confirmar método de pago' sobre tickets no pagados, actualizando Cortes X/Z para sumar cada parte en su método exacto sin duplicar."
        ComoOpera = "Al seleccionar 'Mixto', el cajero elige dos formas de pago distintas; al capturar Monto 1 el sistema autocompleta el restante en Monto 2 y calcula cambio si una parte es Efectivo. En tickets pendientes permite confirmar el método actual, cambiarlo o dividirlo en dos."
        TablaHeaders = @()
        TablaRows = @()
        Imagen = "06_pago_mixto_caja_y_pendientes.png"
        Caption = "Captura 6: Pago Mixto en el Paso 3 de caja (Efectivo + Tarjeta) con autocompletado y cálculo de cambio."
    },
    @{
        Heading = "7. Selección Múltiple por Long-Press en Domicilio y Mostrador (Punto 7 — v78)"
        QueSeHizo = "Se implementó la detección de pulsación prolongada (500 ms) sobre las tarjetas de Saldos Pendientes por Cobrar y filas de Notas en Ruta/Pendientes, activando el modo de selección múltiple con barra flotante para Cancelar (rojo) o Liquidar en Efectivo (verde) de forma individual por folio."
        ComoOpera = "El cajero mantiene presionada una orden por medio segundo para entrar en selección múltiple, toca las demás órdenes a procesar y elige Liquidar (viendo el total en efectivo sin juntar tickets) o Cancelar con confirmación legible."
        TablaHeaders = @()
        TablaRows = @()
        Imagen = "07_seleccion_multiple_longpress.png"
        Caption = "Captura 7: Modo selección múltiple activo con barra flotante de Cancelar (rojo) y Liquidar (verde)."
    },
    @{
        Heading = "8. Mayoristas y Descuentos sin PIN para Personal Incontro (Punto 10 — v76)"
        QueSeHizo = "Se reemplazó 'Condiciones especiales' por el modal de 2 pestañas 'Mayoristas y descuentos': la pestaña Personal Incontro muestra exclusivamente a Lupita, Don Arturo y Miguel Perfecto aplicando su descuento directamente sin PIN; la pestaña Mayoristas lista el padrón completo con búsqueda instantánea por nombre o teléfono/clave."
        ComoOpera = "En el Paso 1 de cobro se toca 'Mayoristas y descuentos', se elige la persona autorizada (sin código de seguridad) o se busca un mayorista, y el descuento o precio especial se refleja al instante en el total."
        TablaHeaders = @("ID", "Cliente / Autorizado", "Tipo", "Descuento / Beneficio", "Condición de Pago")
        TablaRows = @(
            @("160", "LUPITA (Personal Incontro)", "Mayorista", "20.00% (Sin PIN)", "Quincena o semana"),
            @("258", "DON ARTURO (Personal Incontro)", "Mayorista", "20.00% (Sin PIN)", "Quincena o semana"),
            @("26", "MIGUEL PERFECTO (Personal Incontro)", "Mayorista", "20.00% (Sin PIN)", "Quincena o semana"),
            @("254", "ENZO", "Mayorista", "Precio Especial", "Efectivo"),
            @("251", "FUNICULA", "Mayorista", "Precio Especial", "Efectivo"),
            @("252", "GIANNI MOSSETTI", "Mayorista", "Precio Especial", "Efectivo"),
            @("253", "OSTERIA 10", "Mayorista", "Precio Especial", "Transferencia a crédito"),
            @("249", "POMODORO", "Mayorista", "Precio Especial", "Transferencia a crédito"),
            @("246", "RAMONCITO", "Mayorista", "20.00%", "A recoger"),
            @("255", "SLOVENZKO", "Mayorista", "Precio Especial", "Transferencia a crédito"),
            @("248", "SRA. ANGELICA", "Mayorista", "Precio Especial", "Al recoger"),
            @("256", "SRA. CARMEN", "Mayorista", "20.00%", "A recoger"),
            @("257", "SRA. NAYELI", "Mayorista", "20.00%", "A recoger"),
            @("250", "TRATTORIA", "Mayorista", "Precio Especial", "Transferencia a crédito"),
            @("247", "PERSONAL INCONTRO", "Personal", "Nómina", "Con nómina")
        )
        Imagen = "08_mayoristas_y_descuentos.png"
        Caption = "Captura 8: Modal Mayoristas y descuentos con tarjetas de Personal Incontro aplicables sin PIN."
    },
    @{
        Heading = "9. Pasteles para Eventos y Menú Lateral Pedidos Pendientes (Puntos 3a y 11 — v81 y v82)"
        QueSeHizo = "Dentro de la categoría PASTELES se incorporó el banner horizontal 'Pasteles para Eventos y Pedidos Especiales' con partidas abiertas dinámicas (+), precio opcional, teléfono estricto a 10 dígitos con autocompletado/auto-registro y pago único o Mixto (Deja anticipo vs De contado). En el menú lateral se agregó la pestaña 'Pedidos' ordenada cronológicamente por fecha de entrega con acciones Dar anticipo, Liquidar y Agregar más productos."
        ComoOpera = "Al capturar un pastel de evento se registran especificaciones, fecha de entrega y anticipo (o contado). Desde la pestaña lateral 'Pedidos' el personal consulta entregas próximas, registra nuevos abonos parciales sin perder el historial, cotiza partidas pendientes o liquida el saldo."
        TablaHeaders = @()
        TablaRows = @()
        Imagen = "09_pasteles_eventos_y_pedidos.png"
        Caption = "Captura 9: Banner de Pasteles para Eventos y formulario con autocompletado a 10 dígitos y opción Mixto."
    },
    @{
        Heading = "10. Facturar Tickets, Tablero Facturas Pendientes y Corte Z (Punto 9 — v83)"
        QueSeHizo = "Se agregaron las columnas de facturación en pos.Folios y el botón 'Facturar' en tickets emitidos (modal con teléfono a 10 dígitos y nombre). Se creó la pestaña lateral 'Facturas' para gestionar facturas pendientes con botón de copiar teléfono y 'Marcar como Facturada'. Financieramente, Corte X y Corte Z descuentan las ventas enviadas a facturación del total ordinario mostrándolas en el arqueo ('VENTAS A FACTURACION: -$...'), y el ticket de Corte Z imprime al final la sección 'FACTURAS PEDIDAS EN EL DIA'."
        ComoOpera = "Cuando un cliente solicita factura, el cajero presiona 'Facturar' en el ticket, captura teléfono y nombre, y el folio pasa automáticamente al tablero 'Facturas'. Al cerrar el día, el Corte Z cuadra el efectivo real sin sobrantes ficticios e imprime el listado de facturas solicitadas."
        TablaHeaders = @()
        TablaRows = @()
        Imagen = "10_facturas_pendientes_y_corte_z.png"
        Caption = "Captura 10: Tablero lateral Facturas Pendientes con origen, folio, teléfono copiable y botón de emisión."
    }
)

# ==================== BUILD HTML + PDF (via Chrome) ====================
function EscHtml([string]$s) {
    if ($null -eq $s) { return "" }
    return $s.Replace("&","&amp;").Replace("<","&lt;").Replace(">","&gt;").Replace('"',"&quot;")
}

$sbHtml = New-Object System.Text.StringBuilder
[void]$sbHtml.Append(@"
<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8"/>
<title>Reporte Final de Entrega - Incontro v83</title>
<style>
  @page { size: letter; margin: 18mm 16mm 18mm 16mm; }
  body { font-family: 'Segoe UI', Arial, sans-serif; color: #2c221e; font-size: 10pt; line-height: 1.48; margin: 0; }
  .cover-banner { background: linear-gradient(135deg, #3b2012 0%, #6b3419 100%); color: #fff8f0; padding: 22px 26px; border-radius: 12px; margin-bottom: 18px; }
  .cover-brand { font-size: 9pt; letter-spacing: 1.4px; text-transform: uppercase; color: #f6cfa8; font-weight: 700; }
  .cover-title { font-size: 20pt; font-weight: 800; margin: 4px 0 6px 0; }
  .cover-sub { font-size: 10.5pt; color: #f8e5d2; margin: 0; }
  .meta-bar { display: flex; justify-content: space-between; background: #faf5ef; border: 1px solid #e5d8c8; border-radius: 8px; padding: 9px 14px; margin-bottom: 18px; font-size: 9.2pt; }
  h1 { font-size: 14pt; color: #4a2a18; border-bottom: 2px solid #c85a32; padding-bottom: 4px; margin: 20px 0 10px 0; page-break-after: avoid; }
  h2 { font-size: 11.5pt; color: #8b3617; margin: 16px 0 6px 0; page-break-after: avoid; }
  p { margin: 5px 0 8px 0; text-align: justify; }
  table { width: 100%; border-collapse: collapse; margin: 8px 0 12px 0; font-size: 8.8pt; page-break-inside: avoid; }
  th { background: #4a2a18; color: #ffffff; text-align: left; padding: 6px 8px; font-weight: 700; }
  td { border: 1px solid #e3d7c8; padding: 5px 8px; }
  tr:nth-child(even) td { background: #fcf9f5; }
  .badge-ok { display: inline-block; background: #dcfce7; color: #166534; font-weight: 700; padding: 2px 7px; border-radius: 99px; font-size: 8pt; }
  .badge-mod { display: inline-block; background: #fef3c7; color: #92400e; font-weight: 700; padding: 2px 7px; border-radius: 99px; font-size: 8pt; }
  .shot-box { border: 1px solid #dfd3c3; border-radius: 8px; padding: 8px; background: #faf7f2; margin: 8px 0 16px 0; page-break-inside: avoid; text-align: center; }
  .shot-box img { max-width: 100%; max-height: 320px; border-radius: 4px; border: 1px solid #e5ddd2; }
  .shot-cap { font-size: 8.5pt; color: #6b5e57; margin-top: 5px; font-style: italic; }
  .callout-box { background: #fff8f1; border-left: 4px solid #c85a32; border-radius: 6px; padding: 12px 15px; margin: 12px 0; page-break-inside: avoid; }
  .section-break { page-break-before: always; }
</style>
</head>
<body>
  <div class="cover-banner">
    <div class="cover-brand">MakoDevs · Plataforma Incontro</div>
    <div class="cover-title">Reporte Final de Entrega Operativa</div>
    <p class="cover-sub">Implementación integral de mejoras de Caja POS, Pedidos Especiales, Pagos Mixtos y Facturación</p>
  </div>
  <div class="meta-bar">
    <span><strong>Cliente:</strong> Incontro Pastelería, Pizzería y Cafetería</span>
    <span><strong>Versión Desplegada:</strong> v83 (Alta Disponibilidad Nodo A / Nodo B)</span>
    <span><strong>Fecha:</strong> $fechaStr</span>
  </div>

  <h1>Sección 1 — Mejoras Implementadas y Activas en Producción (v75 a v83)</h1>
  <p>En seguimiento puntual a la <em>2da Lista de aspectos a modificar de plataforma</em>, se completaron, probaron y publicaron en producción las <strong>10 mejoras operativas</strong> detalladas en el siguiente resumen ejecutivo:</p>
  <table>
    <thead><tr><th>Referencia</th><th>Funcionalidad Implementada</th><th>Versión</th><th>Estatus</th></tr></thead>
    <tbody>
"@)

foreach ($row in $resumenTabla) {
    $badgeClass = if ($row.Estado -eq "Activo en Producción") { "badge-ok" } else { "badge-mod" }
    [void]$sbHtml.Append("<tr><td><strong>$(EscHtml $row.Punto)</strong></td><td>$(EscHtml $row.Titulo)</td><td>$(EscHtml $row.Version)</td><td><span class=`"$badgeClass`">$(EscHtml $row.Estado)</span></td></tr>")
}
[void]$sbHtml.Append("</tbody></table>")

foreach ($sec in $secciones) {
    [void]$sbHtml.Append("<h2>$(EscHtml $sec.Heading)</h2>")
    [void]$sbHtml.Append("<p><strong>Implementación técnica:</strong> $(EscHtml $sec.QueSeHizo)</p>")
    [void]$sbHtml.Append("<p><strong>Operación en caja:</strong> $(EscHtml $sec.ComoOpera)</p>")
    if ($sec.TablaHeaders.Count -gt 0) {
        [void]$sbHtml.Append("<table><thead><tr>")
        foreach ($h in $sec.TablaHeaders) { [void]$sbHtml.Append("<th>$(EscHtml $h)</th>") }
        [void]$sbHtml.Append("</tr></thead><tbody>")
        foreach ($r in $sec.TablaRows) {
            [void]$sbHtml.Append("<tr>")
            foreach ($cell in $r) { [void]$sbHtml.Append("<td>$(EscHtml $cell)</td>") }
            [void]$sbHtml.Append("</tr>")
        }
        [void]$sbHtml.Append("</tbody></table>")
    }
    $imgFile = Join-Path $imgDir $sec.Imagen
    if (Test-Path $imgFile) {
        $imgUri = ([System.Uri]$imgFile).AbsoluteUri
        [void]$sbHtml.Append("<div class=`"shot-box`"><img src=`"$imgUri`" alt=`"$(EscHtml $sec.Caption)`"/><div class=`"shot-cap`">$(EscHtml $sec.Caption)</div></div>")
    }
}

[void]$sbHtml.Append(@"
  <div class="section-break"></div>
  <h1>Sección 2 — Módulo Especial Independiente (Cotización Aparte)</h1>
  <div class="callout-box">
    <h2>Punto 8: Módulo de Mesas y Cuentas Abiertas (Comandero de Salón)</h2>
    <p>El requerimiento correspondiente al <strong>Punto 8</strong> plantea la implementación de un <strong>Comandero completo de Mesas en Salón</strong>, el cual constituye un módulo arquitectónico independiente a los ajustes operativos de caja rápida.</p>
    <p><strong>Alcance que contempla dicho módulo independiente:</strong></p>
    <ul>
      <li><strong>Mapa / Selector de Mesas y Comensales:</strong> Apertura, asignación y control visual de múltiples cuentas activas simultáneamente en salón.</li>
      <li><strong>Envío incremental con botón "Preparar":</strong> Transmisión parcial de comandas hacia Cocina y Barra conforme el cliente ordena, manteniendo la cuenta abierta sin cerrar el folio.</li>
      <li><strong>Tablero lateral "Cuentas Abiertas":</strong> Gestión dedicada para reabrir cuentas, adicionar rondas sucesivas, dividir cuentas o liquidar al finalizar la estancia.</li>
    </ul>
    <p>Por su envergadura funcional y operativa, este módulo queda listo para <strong>cotizarse y planificarse por separado</strong> en el momento en que Incontro decida incorporar el servicio completo de comandero de salón, sin afectar ni retrasar las 10 mejoras ya activas en producción (<code>v83</code>).</p>
  </div>
</body>
</html>
"@)

[System.IO.File]::WriteAllText($htmlPath, $sbHtml.ToString(), [System.Text.UTF8Encoding]::new($false))

$chrome = "C:\Program Files\Google\Chrome\Application\chrome.exe"
$tmpProfile = Join-Path $env:TEMP "chrome_report_pdf_v83"
New-Item -ItemType Directory -Path $tmpProfile -Force | Out-Null
$fileUrl = ([System.Uri]$htmlPath).AbsoluteUri
Start-Process -FilePath $chrome -ArgumentList @("--headless=new","--disable-gpu","--no-sandbox","--user-data-dir=`"$tmpProfile`"","--print-to-pdf=`"$pdfPath`"","`"$fileUrl`"") -Wait -NoNewWindow
Remove-Item $tmpProfile -Recurse -Force -ErrorAction SilentlyContinue

# ==================== BUILD DOCX (OOXML ZIP with embedded PNGs) ====================
function EscXml([string]$s) {
    if ($null -eq $s) { return "" }
    return $s.Replace("&","&amp;").Replace("<","&lt;").Replace(">","&gt;").Replace('"',"&quot;").Replace("'","&apos;")
}

$sbBody = New-Object System.Text.StringBuilder

function Add-DocxPara([string]$text, [bool]$bold = $false, [string]$sizeHalfPt = "20", [string]$color = "2C221E", [int]$spaceBefore = 40, [int]$spaceAfter = 100, [bool]$italic = $false, [string]$align = "left") {
    $bTag = if ($bold) { "<w:b/>" } else { "" }
    $iTag = if ($italic) { "<w:i/>" } else { "" }
    [void]$sbBody.Append("<w:p><w:pPr><w:jc w:val=`"$align`"/><w:spacing w:before=`"$spaceBefore`" w:after=`"$spaceAfter`"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii=`"Calibri`" w:hAnsi=`"Calibri`"/>$bTag$iTag<w:color w:val=`"$color`"/><w:sz w:val=`"$sizeHalfPt`"/></w:rPr><w:t xml:space=`"preserve`">$(EscXml $text)</w:t></w:r></w:p>")
}

function Add-DocxTable([string[]]$headers, [object[]]$rows) {
    $colCount = $headers.Count
    $colW = [int][math]::Floor(9360 / $colCount)
    [void]$sbBody.Append("<w:tbl><w:tblPr><w:tblW w:w=`"9360`" w:type=`"dxa`"/><w:tblBorders><w:top w:val=`"single`" w:sz=`"4`" w:color=`"D9CBB8`"/><w:bottom w:val=`"single`" w:sz=`"4`" w:color=`"D9CBB8`"/><w:left w:val=`"single`" w:sz=`"4`" w:color=`"D9CBB8`"/><w:right w:val=`"single`" w:sz=`"4`" w:color=`"D9CBB8`"/><w:insideH w:val=`"single`" w:sz=`"4`" w:color=`"E5DDD2`"/><w:insideV w:val=`"single`" w:sz=`"4`" w:color=`"E5DDD2`"/></w:tblBorders></w:tblPr><w:tblGrid>")
    for ($i = 0; $i -lt $colCount; $i++) { [void]$sbBody.Append("<w:gridCol w:w=`"$colW`"/>") }
    [void]$sbBody.Append("</w:tblGrid><w:tr>")
    foreach ($h in $headers) {
        [void]$sbBody.Append("<w:tc><w:tcPr><w:tcW w:w=`"$colW`" w:type=`"dxa`"/><w:shd w:val=`"clear`" w:color=`"auto`" w:fill=`"4A2A18`"/></w:tcPr><w:p><w:pPr><w:spacing w:before=`"40`" w:after=`"40`"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii=`"Calibri`" w:hAnsi=`"Calibri`"/><w:b/><w:color w:val=`"FFFFFF`"/><w:sz w:val=`"18`"/></w:rPr><w:t>$(EscXml $h)</w:t></w:r></w:p></w:tc>")
    }
    [void]$sbBody.Append("</w:tr>")
    foreach ($r in $rows) {
        [void]$sbBody.Append("<w:tr>")
        foreach ($cell in $r) {
            [void]$sbBody.Append("<w:tc><w:tcPr><w:tcW w:w=`"$colW`" w:type=`"dxa`"/></w:tcPr><w:p><w:pPr><w:spacing w:before=`"30`" w:after=`"30`"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii=`"Calibri`" w:hAnsi=`"Calibri`"/><w:sz w:val=`"18`"/></w:rPr><w:t>$(EscXml $cell)</w:t></w:r></w:p></w:tc>")
        }
        [void]$sbBody.Append("</w:tr>")
    }
    [void]$sbBody.Append("</w:tbl><w:p><w:pPr><w:spacing w:after=`"80`"/></w:pPr></w:p>")
}

$imgRels = New-Object System.Text.StringBuilder
$imgFilesToPack = @()
$nextRid = 2
$docPrId = 1

function Add-DocxImage([string]$filename, [string]$caption) {
    $full = Join-Path $imgDir $filename
    if (-not (Test-Path $full)) { return }
    $imgObj = [System.Drawing.Image]::FromFile($full)
    $wPx = $imgObj.Width; $hPx = $imgObj.Height
    $imgObj.Dispose()
    $cx = 5600000 # ~6.1 inches wide in EMUs
    $cy = [int64][math]::Round($cx * ($hPx / [double]$wPx))
    $rid = "rId$script:nextRid"; $script:nextRid++
    $imgDocId = $script:docPrId; $script:docPrId++
    $mediaName = "media/$filename"
    $script:imgFilesToPack += @{ Src = $full; ZipPath = "word/$mediaName" }
    [void]$script:imgRels.Append("<Relationship Id=`"$rid`" Type=`"http://schemas.openxmlformats.org/officeDocument/2006/relationships/image`" Target=`"$mediaName`"/>")
    [void]$sbBody.Append(@"
<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="60" w:after="40"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="$cx" cy="$cy"/><wp:docPr id="$imgDocId" name="$(EscXml $filename)"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="$imgDocId" name="$(EscXml $filename)"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="$rid"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="$cx" cy="$cy"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>
"@)
    Add-DocxPara $caption $false "17" "6B5E57" 0 140 $true "center"
}

Add-DocxPara "MAKODEVS · PLATAFORMA INCONTRO" $true "20" "8B3617" 0 40 $false "left"
Add-DocxPara "REPORTE FINAL DE ENTREGA OPERATIVA (v83)" $true "34" "3B2012" 0 80 $false "left"
Add-DocxPara "Cliente: Incontro Pastelería, Pizzería y Cafetería | Fecha: $fechaStr | Versión: v83 (Alta Disponibilidad Nodo A / Nodo B)" $false "19" "5C4F47" 0 180 $false "left"

Add-DocxPara "Sección 1 — Mejoras Implementadas y Activas en Producción (v75 a v83)" $true "26" "4A2A18" 120 100
$resRows = @()
foreach ($row in $resumenTabla) { $resRows += ,@($row.Punto, $row.Titulo, $row.Version, $row.Estado) }
Add-DocxTable @("Referencia", "Funcionalidad Implementada", "Versión", "Estatus") $resRows

foreach ($sec in $secciones) {
    Add-DocxPara $sec.Heading $true "23" "8B3617" 140 60
    Add-DocxPara ("Implementación técnica: " + $sec.QueSeHizo) $false "20" "2C221E" 20 60
    Add-DocxPara ("Operación en caja: " + $sec.ComoOpera) $false "20" "2C221E" 20 80
    if ($sec.TablaHeaders.Count -gt 0) {
        Add-DocxTable $sec.TablaHeaders $sec.TablaRows
    }
    Add-DocxImage $sec.Imagen $sec.Caption
}

Add-DocxPara "Sección 2 — Módulo Especial Independiente (Cotización Aparte)" $true "26" "4A2A18" 200 100
Add-DocxPara "Punto 8: Módulo de Mesas y Cuentas Abiertas (Comandero de Salón)" $true "22" "8B3617" 60 60
Add-DocxPara "El requerimiento correspondiente al Punto 8 plantea la implementación de un Comandero completo de Mesas en Salón, el cual constituye un módulo arquitectónico independiente a los ajustes operativos de caja rápida." $false "20" "2C221E" 20 80
Add-DocxPara "• Mapa / Selector de Mesas y Comensales: Apertura, asignación y control visual de múltiples cuentas activas simultáneamente en salón." $false "20" "2C221E" 20 40
Add-DocxPara "• Envío incremental con botón Preparar: Transmisión parcial de comandas hacia Cocina y Barra conforme el cliente ordena, manteniendo la cuenta abierta sin cerrar el folio." $false "20" "2C221E" 20 40
Add-DocxPara "• Tablero lateral Cuentas Abiertas: Gestión dedicada para reabrir cuentas, adicionar rondas sucesivas, dividir cuentas o liquidar al finalizar la estancia." $false "20" "2C221E" 20 80
Add-DocxPara "Por su envergadura funcional y operativa, este módulo queda listo para cotizarse y planificarse por separado cuando Incontro decida incorporar el servicio completo de comandero de salón, sin afectar las 10 mejoras ya activas en producción (v83)." $false "20" "2C221E" 40 120

$documentXml = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
$($sbBody.ToString())
    <w:sectPr>
      <w:footerReference w:type="default" r:id="rId1"/>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1152" w:right="1152" w:bottom="1152" w:left="1152" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>
"@

$footerXml = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="16"/><w:color w:val="6B5E57"/></w:rPr><w:t xml:space="preserve">MakoDevs · Plataforma Incontro (v83) — Reporte Final de Entrega     Página </w:t></w:r><w:fldSimple w:instr="PAGE"/></w:p>
</w:ftr>
"@

$contentTypesXml = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
</Types>
"@

$rootRelsXml = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>
"@

$docRelsXml = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>
  $($imgRels.ToString())
</Relationships>
"@

if (Test-Path $docxPath) { Remove-Item $docxPath -Force }
$zip = [System.IO.Compression.ZipFile]::Open($docxPath, [System.IO.Compression.ZipArchiveMode]::Create)
function Add-ZipText([string]$entryName, [string]$text) {
    $e = $zip.CreateEntry($entryName)
    $sw = New-Object System.IO.StreamWriter($e.Open(), [System.Text.UTF8Encoding]::new($false))
    $sw.Write($text)
    $sw.Close()
}
Add-ZipText "[Content_Types].xml" $contentTypesXml
Add-ZipText "_rels/.rels" $rootRelsXml
Add-ZipText "word/_rels/document.xml.rels" $docRelsXml
Add-ZipText "word/document.xml" $documentXml
Add-ZipText "word/footer1.xml" $footerXml
foreach ($im in $imgFilesToPack) {
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $im.Src, $im.ZipPath) | Out-Null
}
$zip.Dispose()

$docxKb = [math]::Round((Get-Item $docxPath).Length / 1024, 1)
$pdfKb  = [math]::Round((Get-Item $pdfPath).Length / 1024, 1)
Write-Host "DOCX: $docxPath ($docxKb KB)"
Write-Host "PDF:  $pdfPath ($pdfKb KB)"
