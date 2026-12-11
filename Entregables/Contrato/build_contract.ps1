$ErrorActionPreference = "Stop"
$outDir   = "C:\Users\Administrator\Documents\Incontro\Entregables\Contrato"
$docxPath = Join-Path $outDir "Contrato_Soporte_Incontro_MakoDevs.docx"
$htmlPath = Join-Path $outDir "Contrato_Soporte_Incontro_MakoDevs.html"
$pdfPath  = Join-Path $outDir "Contrato_Soporte_Incontro_MakoDevs.pdf"

# Structured contract sections (shared between DOCX and PDF)
$docTitle = "CONTRATO DE PRESTACIÓN DE SERVICIOS DE SOPORTE TÉCNICO, MANTENIMIENTO DE SOFTWARE Y LICENCIA DE USO"
$docSub   = "Plataforma de Punto de Venta ""Mako POS"""

$intro = @"
En la ciudad de Guadalajara, Jalisco, México, a los ____ días del mes de ________________ de 202__, comparecen por una parte el C. JOSÉ LUIS RODRÍGUEZ RAYGOZA, persona física operando comercialmente bajo la denominación "MakoDevs", a quien en lo sucesivo se le denominará "EL PRESTADOR", y por la otra parte la C. CECILIA GUADALUPE OCHOA CENDEJAS, en su carácter de propietaria o representante del establecimiento comercial denominado "Incontro Pastelería, Pizzería y Cafetería", a quien en lo sucesivo se le denominará "EL CLIENTE"; y actuando conjuntamente como "LAS PARTES", quienes manifiestan su libre voluntad para celebrar el presente Contrato al tenor de las siguientes Declaraciones y Cláusulas:
"@

$declaraciones = @(
    @{ Heading = "I. Declara ""EL PRESTADOR"":"; Items = @(
        "a) Ser persona física de nacionalidad mexicana, mayor de edad, con plena capacidad legal para contratar y obligarse en los términos del presente instrumento, identificado mediante su Clave Única de Registro de Población (CURP): RORL830410HJCDYS00.",
        "b) Operar comercialmente bajo el nombre ""MakoDevs"", contando con los conocimientos técnicos, infraestructura lógica y herramientas necesarias para brindar servicios especializados en desarrollo, mantenimiento y soporte de software.",
        "c) Que al tratarse de un acuerdo directo entre particulares sin emisión de comprobantes fiscales digitales (CFDI), se identifica plenamente con su CURP señalada en el inciso a), señalando como domicilio convencional el ubicado en Calle Fresno 1590, Col. Fresno, en Guadalajara, Jalisco.",
        "d) Ser titular legítimo y exclusivo de los derechos patrimoniales y de propiedad intelectual del sistema de punto de venta denominado ""Mako POS""."
    )},
    @{ Heading = "II. Declara ""EL CLIENTE"":"; Items = @(
        "a) Llamarse CECILIA GUADALUPE OCHOA CENDEJAS, ser mayor de edad y contar con las facultades suficientes para obligarse y obligar al establecimiento comercial denominado ""Incontro Pastelería, Pizzería y Cafetería"".",
        "b) Tener el domicilio del establecimiento ubicado en: Av. Fray Andrés de Urdaneta 1978, Jardines de La Cruz, 44950 Guadalajara, Jal.",
        "c) Señalar como canal oficial de avisos y notificaciones el número de WhatsApp / teléfono ________________________ y correo electrónico ________________________________________, aceptando la plena validez de las notificaciones enviadas por dichos medios.",
        "d) Que requiere contratar los servicios exclusivos de soporte técnico, mantenimiento de software y respaldo lógico para la operación de la plataforma ""Mako POS"" configurada para su establecimiento, conociendo y aceptando los alcances y exclusiones establecidos en el presente contrato."
    )},
    @{ Heading = "III. Declaran ""LAS PARTES"":"; Items = @(
        "ÚNICA. Que se reconocen mutuamente la personalidad con la que comparecen y que en la celebración del presente contrato no existe dolo, error, mala fe, violencia ni vicio alguno del consentimiento que pudiera invalidarlo, sujetándose a la legislación mercantil y civil vigente en el Estado de Jalisco."
    )}
)

$clausulas = @(
    @{
        Title = "PRIMERA. OBJETO EXCLUSIVO DE SOFTWARE."
        Paragraphs = @(
            """EL PRESTADOR"" (MakoDevs) se obliga a prestar a ""EL CLIENTE"" los servicios de soporte técnico, mantenimiento preventivo y correctivo, respaldo lógico de base de datos y adecuaciones menores, única y exclusivamente a nivel de software, sobre la plataforma de punto de venta denominada ""Mako POS"" (incluyendo su configuración inicial básica ya implementada para el establecimiento).",
            "El servicio objeto del presente instrumento se limita de manera estricta al entorno lógico y digital de la aplicación, por lo que no comprende en ningún caso equipamiento físico, periféricos ni redes del establecimiento."
        )
    },
    @{
        Title = "SEGUNDA. VIGENCIA FORZOSA (1 AÑO CALENDARIO), RENEGOCIACIÓN Y OPCIÓN DE INSTANCIA LOCAL."
        Paragraphs = @(
            "PLAZO FORZOSO: El presente contrato tendrá una vigencia obligatoria y forzosa de 1 (un) año calendario (12 meses consecutivos), contado a partir de la fecha de su firma. Tanto el plazo forzoso como la disponibilidad del servicio comienzan a correr de forma inmediata al suscribir el presente instrumento.",
            "RENEGOCIACIÓN AL TÉRMINO DEL AÑO: Al concluir el periodo forzoso de 12 (doce) meses, ""LAS PARTES"" podrán renegociar libremente los términos, alcances y cuotas mensuales aplicables para celebrar, en su caso, un nuevo contrato de renovación.",
            "OPCIÓN DE INSTALACIÓN LOCAL SIN SOPORTE: En caso de que, cumplido íntegramente el año calendario de vigencia forzosa, ""EL CLIENTE"" decida no renovar la póliza mensual y se encuentre al corriente en la totalidad de sus pagos, ""EL PRESTADOR"" podrá instalar por única ocasión y de forma remota una instancia local del software ""Mako POS"" (en la versión compilada en que se encuentre al cierre del mes 12, sin entrega de código fuente) dentro de un equipo de cómputo compatible con sistema operativo Windows 10/11 o superior que designe ""EL CLIENTE"". Dicha licencia de uso local será perpetua, intransferible y limitada exclusivamente a 1 (un) establecimiento y 1 (un) equipo, quedando estrictamente prohibido copiar, duplicar, sublicenciar, distribuir, descompilar o realizar ingeniería inversa sobre los archivos compilados. Si se requiriera visita presencial, ésta se cotizará por separado.",
            "PÉRDIDA DE DERECHOS DE SOPORTE TRAS INSTALACIÓN LOCAL: Una vez instalada la instancia local (o vencido el año forzoso sin renovación), ""EL CLIENTE"" operará bajo su exclusiva cuenta y riesgo, y perderá de manera definitiva todo derecho a soporte técnico, corrección de errores, hospedaje en nube, respaldos automatizados, reinstalaciones por formateo o cambio de equipo y actualizaciones o mejoras. Cualquier soporte, ajuste, reinstalación o desarrollo futuro que ""EL CLIENTE"" solicite deberá cotizarse y pagarse por separado."
        )
    },
    @{
        Title = "TERCERA. CONTRAPRESTACIÓN EXACTA Y PAGOS NO REEMBOLSABLES."
        Paragraphs = @(
            "CUOTA MENSUAL: Como contraprestación por los servicios pactados, ""EL CLIENTE"" se obliga a pagar a ""EL PRESTADOR"" una cuota fija mensual de `$1,500.00 MXN (Mil quinientos pesos 00/100 M.N.) exactos. Por tratarse de un acuerdo directo entre particulares, no se emitirá comprobante fiscal (CFDI) ni se aplicarán cargos fiscales adicionales.",
            "FORMA Y FECHA DE PAGO: La primera mensualidad por `$1,500.00 MXN se cubre íntegra al momento de la firma del presente contrato. Las mensualidades subsecuentes se pagarán por adelantado dentro de los primeros 5 (cinco) días naturales de cada mes calendario.",
            "PAGOS NO REEMBOLSABLES: Todos los pagos realizados por ""EL CLIENTE"" corresponden a periodos mensuales devengados o iniciados y no son reembolsables por terminación anticipada por parte de ""EL CLIENTE"", falta de utilización de horas de soporte o cierre temporal del establecimiento.",
            "ATRASO EN PAGOS Y RESCISIÓN POR MORA: Un atraso mayor a 10 (diez) días naturales en el pago de cualquier mensualidad facultará a ""EL PRESTADOR"" a suspender temporalmente la atención de tickets y el acceso al sistema hasta que ""EL CLIENTE"" regularice el adeudo total. Si la mora excede de 30 (treinta) días naturales continuos, ""EL PRESTADOR"" podrá rescindir el presente contrato sin responsabilidad alguna, conservando el respaldo de la base de datos por un plazo máximo de 30 (treinta) días naturales para su entrega previo pago de adeudos, tras lo cual podrá depurarlo de sus servidores en nube.",
            "PENA CONVENCIONAL POR TERMINACIÓN ANTICIPADA: El incumplimiento de pago o la terminación anticipada del presente contrato por causas imputables a ""EL CLIENTE"" antes de concluir el plazo forzoso de 12 (doce) meses extinguirá de inmediato el derecho a la instalación local señalado en la Cláusula Segunda y hará exigible a ""EL CLIENTE"" el pago de una pena convencional equivalente al 50% (cincuenta por ciento) de las mensualidades restantes para completar el año forzoso.",
            "RESCISIÓN POR INCUMPLIMIENTO DE EL PRESTADOR O CONTINUIDAD: En caso de que una falla crítica (Prioridad 1) atribuible exclusivamente al software impida totalmente la operación de caja durante más de 5 (cinco) días hábiles consecutivos tras su reporte formal sin que ""EL PRESTADOR"" la restablezca, o en caso de que ""EL PRESTADOR"" cese operaciones (dando aviso con al menos 15 días naturales de anticipación), ""EL CLIENTE"" podrá dar por terminado el contrato sin penalización alguna y recibir una exportación íntegra de su base de datos (sin que aplique instalación local)."
        )
    },
    @{
        Title = "CUARTA. SISTEMA DE TICKETS POR PRIORIDAD Y VENTANAS DE ACTUALIZACIÓN."
        Paragraphs = @(
            "Todos los reportes de fallas, incidencias o solicitudes de ajuste deberán canalizarse mediante el sistema oficial de tickets habilitado en la plataforma (o vía WhatsApp oficial en caso de indisponibilidad de la plataforma) y serán atendidos conforme al siguiente orden de prioridad en tiempo de primera respuesta (entendiéndose que el tiempo de resolución definitiva dependerá de la naturaleza y complejidad técnica de cada incidencia):",
            "• Prioridad 1 (Crítica): Interrupción total de la operación de caja imputable al software o al servidor en la nube. Tiempo de primera respuesta menor a 2 (dos) horas dentro del horario operativo.",
            "• Prioridad 2 (Alta): Falla parcial que permite continuar operando con una alternativa funcional. Tiempo de primera respuesta el mismo día hábil.",
            "• Prioridad 3 (Media / Baja): Ajustes menores, cambios de texto o dudas operativas. Tiempo de primera respuesta dentro de un plazo de 24 a 72 horas hábiles.",
            "HORARIO OPERATIVO Y DÍAS HÁBILES: Para efectos de los niveles de servicio anteriores, se establece como horario operativo y día hábil de atención de lunes a sábado de 9:00 a 20:00 horas (tiempo del centro de México), excluyendo días festivos oficiales. Cualquier atención solicitada fuera de dicho horario estará sujeta a disponibilidad y podrá cotizarse por separado como guardia extraordinaria.",
            "VENTANAS DE ACTUALIZACIÓN: Toda actualización o mantenimiento programado del sistema se ejecutará fuera del horario de operación comercial del café/establecimiento para no entorpecer sus ventas, salvo correcciones urgentes de Prioridad 1 previamente autorizadas por ""EL CLIENTE""."
        )
    },
    @{
        Title = "QUINTA. ALCANCE DE MEJORAS MENORES VS. DESARROLLOS MAYORES (EXCLUSIONES)."
        Paragraphs = @(
            "La póliza mensual incluye la corrección de errores de programación (bugs) y la realización de adecuaciones menores sobre módulos ya existentes en ""Mako POS"" (tales como cambios de formato o leyendas en tickets, validaciones simples o ajustes visuales en pantallas actuales), hasta por un máximo de 4 (cuatro) horas de ingeniería al mes no acumulables, siempre que no impliquen crear nuevas tablas en la base de datos ni rediseñar flujos completos.",
            "EXCLUSIONES COTIZADAS POR SEPARADO: Quedan expresamente excluidos de la cuota mensual y deberán cotizarse y contratarse por separado: módulos nuevos de gran escala (como Control de Inventarios y Almacén, Explosión de Insumos/Recetas, Comandero Digital o Gestión de Mesas, aplicaciones móviles nuevas), integraciones con plataformas externas (Uber Eats, Rappi, terminales bancarias por API, sistemas de facturación electrónica) o la apertura y configuración de sucursales adicionales."
        )
    },
    @{
        Title = "SEXTA. EXCLUSIÓN TOTAL DE INFRAESTRUCTURA FÍSICA Y HARDWARE (DISCLAIMER)."
        Paragraphs = @(
            """EL PRESTADOR"" (MakoDevs) no tiene relación, injerencia ni responsabilidad alguna sobre la infraestructura física del local de ""EL CLIENTE"".",
            "Todos los dispositivos que ""EL CLIENTE"" designe para operar ""Mako POS"" (computadoras, laptops, tabletas, celulares, impresoras térmicas, cajones de dinero, lectores de código de barras, cableado), así como la red local, módem, señal Wi-Fi, servicio de internet y suministro de energía eléctrica, son propiedad y responsabilidad exclusiva de ""EL CLIENTE"".",
            "Cualquier visita presencial, revisión física de equipos, configuración de impresoras o soporte de red que ""EL CLIENTE"" solicite a ""EL PRESTADOR"" queda fuera de esta póliza y se cotizará y cobrará por separado."
        )
    },
    @{
        Title = "SÉPTIMA. EXCLUSIÓN DE RESPONSABILIDAD POR VENTAS PERDIDAS Y SIN DEVOLUCIONES."
        Paragraphs = @(
            """EL PRESTADOR"" no será responsable por daños indirectos, lucro cesante, pérdida de ingresos, pérdida de mercancía o ventas no realizadas derivadas de interrupciones temporales del sistema, fallas en el servicio de internet o energía eléctrica (CFE), interrupciones de proveedores externos de nube o túneles de red (fuerza mayor), ni por errores operativos del personal del establecimiento.",
            "ALCANCE DE GARANTÍA Y TOPE DE RESPONSABILIDAD: Ante cualquier falla técnica atribuible al software, la obligación de ""EL PRESTADOR"" consiste en diagnosticar y restablecer el funcionamiento mediante el sistema de tickets, sin que proceda devolución automática de mensualidades por interrupciones temporales ya atendidas. Salvo en caso de dolo comprobado conforme a la ley, la responsabilidad económica total acumulada a cargo de ""EL PRESTADOR"" por cualquier reclamación derivada del presente contrato quedará limitada como tope máximo al monto equivalente a las últimas 3 (tres) mensualidades efectivamente pagadas por ""EL CLIENTE""."
        )
    },
    @{
        Title = "OCTAVA. PROPIEDAD DE DATOS, RESPALDOS (BACKUPS) Y CONFIDENCIALIDAD (LFPDPPP)."
        Paragraphs = @(
            "PROPIEDAD DE LA INFORMACIÓN: Todos los datos operativos generados en el sistema (productos, precios, clientes, ventas, folios y cortes) son propiedad exclusiva de ""EL CLIENTE"".",
            "PROPIEDAD INTELECTUAL: El código fuente, diseño, estructura y arquitectura de ""Mako POS"" son propiedad intelectual exclusiva de ""EL PRESTADOR"" (otorgándose únicamente licencia de uso temporal durante la vigencia del contrato o licencia local compilada al cumplir el año forzoso, sin entrega de código fuente).",
            "RESPALDOS Y CONFIDENCIALIDAD: Durante la vigencia de la póliza mensual, ""EL PRESTADOR"" mantiene copias de seguridad automatizadas diarias de la base de datos con una retención mínima de 30 (treinta) días naturales, y guarda estricta confidencialidad sobre los datos personales de los clientes del establecimiento conforme a la legislación vigente en materia de protección de datos personales (LFPDPPP), actuando ""EL CLIENTE"" como Responsable (obligado a contar con su propio Aviso de Privacidad) y ""EL PRESTADOR"" como Encargado del tratamiento.",
            "ENTREGA AL TÉRMINO: Al concluir el contrato, siempre que ""EL CLIENTE"" se encuentre al corriente en la totalidad de sus pagos, ""EL PRESTADOR"" entregará una exportación íntegra de su base de datos en formato estándar (SQL, CSV o Excel)."
        )
    },
    @{
        Title = "NOVENA. RESGUARDO DE CREDENCIALES, INTERLOCUTOR ÚNICO Y JURISDICCIÓN."
        Paragraphs = @(
            """EL CLIENTE"" es responsable del buen uso, resguardo y confidencialidad de sus contraseñas y PIN de Administrador, así como de designar a 1 (una) o 2 (dos) personas autorizadas como interlocutores únicos para solicitar cambios o ajustes en el sistema.",
            "JURISDICCIÓN: Para la interpretación, cumplimiento y ejecución del presente contrato, ""LAS PARTES"" se someten expresamente a las leyes vigentes y a la jurisdicción de los tribunales competentes de la ciudad de Guadalajara, Jalisco, renunciando a cualquier otro fuero que pudiera corresponderles por razón de sus domicilios presentes o futuros."
        )
    }
)

$cierre = "Leído que fue el presente contrato y enteradas ""LAS PARTES"" de su contenido, alcance y fuerza legal, lo firman de conformidad por duplicado, en dos tantos originales, en Guadalajara, Jalisco, a los ____ días del mes de ________________ de 202__."

# ==========================================================
# 1. GENERAR DOCX (OpenXML limpio y editable)
# ==========================================================
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
function Escape-Xml([string]$s) {
    return $s.Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;").Replace('"', "&quot;").Replace("'", "&apos;")
}

$sbBody = New-Object System.Text.StringBuilder
function Add-DocxPara([string]$text, [bool]$bold = $false, [bool]$center = $false, [int]$fontSizeHalfPt = 21, [int]$spaceAfter = 120, [bool]$keepNext = $false) {
    $jc = if ($center) { "center" } else { "both" }
    $bXml = if ($bold) { "<w:b/>" } else { "" }
    $knXml = if ($keepNext) { "<w:keepNext/>" } else { "" }
    $esc = Escape-Xml $text
    [void]$sbBody.AppendLine("<w:p><w:pPr><w:jc w:val=""$jc""/><w:spacing w:after=""$spaceAfter"" w:line=""264"" w:lineRule=""auto""/>$knXml</w:pPr><w:r><w:rPr><w:rFonts w:ascii=""Georgia"" w:hAnsi=""Georgia""/><w:sz w:val=""$fontSizeHalfPt""/><w:szCs w:val=""$fontSizeHalfPt""/>$bXml</w:rPr><w:t xml:space=""preserve"">$esc</w:t></w:r></w:p>")
}

Add-DocxPara $docTitle $true $true 24 60 $true
Add-DocxPara $docSub $true $true 22 200 $true
Add-DocxPara $intro $false $false 20 160 $false

Add-DocxPara "DECLARACIONES" $true $true 22 120 $true
foreach ($dec in $declaraciones) {
    Add-DocxPara $dec.Heading $true $false 20 80 $true
    foreach ($it in $dec.Items) {
        Add-DocxPara $it $false $false 20 80 $false
    }
}

Add-DocxPara "CLÁUSULAS" $true $true 22 140 $true
foreach ($cl in $clausulas) {
    Add-DocxPara $cl.Title $true $false 20 80 $true
    foreach ($p in $cl.Paragraphs) {
        Add-DocxPara $p $false $false 20 100 $false
    }
}

Add-DocxPara $cierre $false $false 20 260 $true

# Signature table (2 columns)
$sigTable = @"
<w:tbl>
  <w:tblPr>
    <w:tblW w:w="9360" w:type="dxa"/>
    <w:tblBorders>
      <w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/>
      <w:insideH w:val="none"/><w:insideV w:val="none"/>
    </w:tblBorders>
  </w:tblPr>
  <w:tblGrid><w:gridCol w:w="4680"/><w:gridCol w:w="4680"/></w:tblGrid>
  <w:tr>
    <w:trPr><w:cantSplit/></w:trPr>
    <w:tc>
      <w:tcPr><w:tcW w:w="4680" w:type="dxa"/></w:tcPr>
      <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="60"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:b/><w:sz w:val="20"/></w:rPr><w:t>"EL PRESTADOR"</w:t></w:r></w:p>
      <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="480" w:after="40"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:sz w:val="19"/></w:rPr><w:t>____________________________________</w:t></w:r></w:p>
      <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="20"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:b/><w:sz w:val="19"/></w:rPr><w:t>José Luis Rodríguez Raygoza</w:t></w:r></w:p>
      <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="20"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:sz w:val="18"/></w:rPr><w:t>MakoDevs</w:t></w:r></w:p>
      <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="20"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:sz w:val="18"/></w:rPr><w:t>CURP: RORL830410HJCDYS00</w:t></w:r></w:p>
      <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="20"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:sz w:val="17"/></w:rPr><w:t>Calle Fresno 1590, Col. Fresno, Guadalajara, Jal.</w:t></w:r></w:p>
    </w:tc>
    <w:tc>
      <w:tcPr><w:tcW w:w="4680" w:type="dxa"/></w:tcPr>
      <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="60"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:b/><w:sz w:val="20"/></w:rPr><w:t>"EL CLIENTE"</w:t></w:r></w:p>
      <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="480" w:after="40"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:sz w:val="19"/></w:rPr><w:t>____________________________________</w:t></w:r></w:p>
      <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="20"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:b/><w:sz w:val="19"/></w:rPr><w:t>Cecilia Guadalupe Ochoa Cendejas</w:t></w:r></w:p>
      <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="20"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:sz w:val="18"/></w:rPr><w:t>Incontro Pastelería, Pizzería y Cafetería</w:t></w:r></w:p>
      <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="20"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:sz w:val="17"/></w:rPr><w:t>Av. Fray Andrés de Urdaneta 1978, Jardines de La Cruz, 44950 Guadalajara, Jal.</w:t></w:r></w:p>
      <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="20"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:sz w:val="18"/></w:rPr><w:t>WhatsApp / Correo: ______________________</w:t></w:r></w:p>
    </w:tc>
  </w:tr>
</w:tbl>
"@

$documentXml = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
$($sbBody.ToString())
$sigTable
    <w:sectPr>
      <w:footerReference w:type="default" r:id="rId1"/>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>
"@

$footerXml = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p>
    <w:pPr><w:jc w:val="center"/></w:pPr>
    <w:r><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:sz w:val="16"/><w:color w:val="555555"/></w:rPr><w:t xml:space="preserve">Rúbrica EL PRESTADOR: _______________     Rúbrica EL CLIENTE: _______________     Página </w:t></w:r>
    <w:fldSimple w:instr="PAGE"/>
    <w:r><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:sz w:val="16"/><w:color w:val="555555"/></w:rPr><w:t xml:space="preserve"> de </w:t></w:r>
    <w:fldSimple w:instr="NUMPAGES"/>
  </w:p>
</w:ftr>
"@

$contentTypesXml = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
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
</Relationships>
"@

if (Test-Path $docxPath) { Remove-Item $docxPath -Force }
$zip = [System.IO.Compression.ZipFile]::Open($docxPath, [System.IO.Compression.ZipArchiveMode]::Create)
function Add-ZipEntry($zipObj, [string]$entryName, [string]$content) {
    $entry = $zipObj.CreateEntry($entryName)
    $sw = New-Object System.IO.StreamWriter($entry.Open(), [System.Text.UTF8Encoding]::new($false))
    $sw.Write($content)
    $sw.Close()
}
Add-ZipEntry $zip "[Content_Types].xml" $contentTypesXml
Add-ZipEntry $zip "_rels/.rels" $rootRelsXml
Add-ZipEntry $zip "word/document.xml" $documentXml
Add-ZipEntry $zip "word/footer1.xml" $footerXml
Add-ZipEntry $zip "word/_rels/document.xml.rels" $docRelsXml
$zip.Dispose()

# ==========================================================
# 2. GENERAR HTML + PDF (con rúbricas al pie de cada página)
# ==========================================================
function HtmlEsc([string]$s) {
    return [System.Net.WebUtility]::HtmlEncode($s)
}

$htmlBody = New-Object System.Text.StringBuilder
[void]$htmlBody.AppendLine("<h1>$(HtmlEsc $docTitle)</h1>")
[void]$htmlBody.AppendLine("<div class=""doc-sub"">$(HtmlEsc $docSub)</div>")
[void]$htmlBody.AppendLine("<p class=""intro"">$(HtmlEsc $intro)</p>")
[void]$htmlBody.AppendLine("<h2>DECLARACIONES</h2>")
foreach ($dec in $declaraciones) {
    [void]$htmlBody.AppendLine("<h3>$(HtmlEsc $dec.Heading)</h3>")
    foreach ($it in $dec.Items) {
        [void]$htmlBody.AppendLine("<p class=""indent"">$(HtmlEsc $it)</p>")
    }
}
[void]$htmlBody.AppendLine("<h2>CLÁUSULAS</h2>")
foreach ($cl in $clausulas) {
    [void]$htmlBody.AppendLine("<div class=""clause"">")
    [void]$htmlBody.AppendLine("<h3>$(HtmlEsc $cl.Title)</h3>")
    foreach ($p in $cl.Paragraphs) {
        [void]$htmlBody.AppendLine("<p>$(HtmlEsc $p)</p>")
    }
    [void]$htmlBody.AppendLine("</div>")
}
[void]$htmlBody.AppendLine("<p class=""closing"">$(HtmlEsc $cierre)</p>")
[void]$htmlBody.AppendLine(@"
<table class="sig-table">
  <tr>
    <td>
      <div class="sig-role">"EL PRESTADOR"</div>
      <div class="sig-line">____________________________________</div>
      <div class="sig-name">José Luis Rodríguez Raygoza</div>
      <div>MakoDevs</div>
      <div>CURP: RORL830410HJCDYS00</div>
      <div>Calle Fresno 1590, Col. Fresno, Guadalajara, Jal.</div>
    </td>
    <td>
      <div class="sig-role">"EL CLIENTE"</div>
      <div class="sig-line">____________________________________</div>
      <div class="sig-name">Cecilia Guadalupe Ochoa Cendejas</div>
      <div>Incontro Pastelería, Pizzería y Cafetería</div>
      <div>Av. Fray Andrés de Urdaneta 1978, Jardines de La Cruz, 44950 Guadalajara, Jal.</div>
      <div>WhatsApp / Correo: ______________________</div>
    </td>
  </tr>
</table>
"@)

$htmlFull = @"
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Contrato de Soporte Mako POS - MakoDevs</title>
  <style>
    @page {
      size: letter;
      margin: 22mm 22mm 24mm 22mm;
      @bottom-left {
        content: "Rúbrica EL PRESTADOR: ______________    Rúbrica EL CLIENTE: ______________";
        font-family: Georgia, "Times New Roman", serif;
        font-size: 8pt;
        color: #4a4a4a;
      }
      @bottom-right {
        content: "Página " counter(page) " de " counter(pages);
        font-family: Georgia, "Times New Roman", serif;
        font-size: 8pt;
        color: #4a4a4a;
      }
    }
    * { box-sizing: border-box; }
    body {
      font-family: Georgia, "Times New Roman", serif;
      font-size: 10.2pt;
      line-height: 1.42;
      color: #1a1a1a;
      margin: 0;
      padding: 0;
      text-align: justify;
    }
    h1 {
      font-size: 12pt;
      text-align: center;
      margin: 0 0 4px 0;
      letter-spacing: 0.3px;
    }
    .doc-sub {
      font-size: 10.8pt;
      font-weight: bold;
      text-align: center;
      margin-bottom: 14px;
    }
    h2 {
      font-size: 10.8pt;
      text-align: center;
      margin: 14px 0 8px 0;
      letter-spacing: 0.5px;
      page-break-after: avoid;
    }
    h3 {
      font-size: 10.2pt;
      margin: 10px 0 4px 0;
      text-align: left;
      page-break-after: avoid;
    }
    p { margin: 0 0 7px 0; }
    p.indent { padding-left: 12px; }
    .clause { margin-bottom: 8px; }
    .closing { margin-top: 14px; margin-bottom: 22px; page-break-after: avoid; }
    .sig-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 18px;
      page-break-inside: avoid;
    }
    .sig-table td {
      width: 50%;
      text-align: center;
      vertical-align: top;
      padding: 4px 10px;
      font-size: 9.4pt;
    }
    .sig-role { font-weight: bold; margin-bottom: 34px; }
    .sig-line { margin-bottom: 4px; }
    .sig-name { font-weight: bold; }
  </style>
</head>
<body>
$($htmlBody.ToString())
</body>
</html>
"@

[System.IO.File]::WriteAllText($htmlPath, $htmlFull, [System.Text.UTF8Encoding]::new($false))

$chrome = "C:\Program Files\Google\Chrome\Application\chrome.exe"
$tmpProfile = Join-Path $env:TEMP "chrome_contract_pdf"
New-Item -ItemType Directory -Path $tmpProfile -Force | Out-Null
$fileUrl = ([System.Uri]$htmlPath).AbsoluteUri
$argList = @(
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--user-data-dir=`"$tmpProfile`"",
    "--print-to-pdf=`"$pdfPath`"",
    "`"$fileUrl`""
)
Start-Process -FilePath $chrome -ArgumentList $argList -Wait -NoNewWindow
Remove-Item $tmpProfile -Recurse -Force -ErrorAction SilentlyContinue

$docxKb = [math]::Round((Get-Item $docxPath).Length / 1024, 1)
$pdfKb  = [math]::Round((Get-Item $pdfPath).Length / 1024, 1)
Write-Host "DOCX: $docxPath ($docxKb KB)"
Write-Host "PDF:  $pdfPath ($pdfKb KB)"
