# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: happy-paths.spec.mjs >> Incontro POS v95 — Happy Paths E2E >> 13. v117: Pesaje Por Importe ($) exacto ($300 KG CAFE / $500 KG CHUNKS) y leyenda NIP en Entregar Folio
- Location: happy-paths.spec.mjs:1237:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: locator('#peso-modal')
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" locator('#peso-modal') with timeout 5000ms
  - waiting for locator('#peso-modal')

```

```yaml
- main:
  - region "Operación POS":
    - complementary "Navegación principal POS":
      - text: IN
      - navigation:
        - button "Caja"
        - button "En Ruta"
        - button "1 Pedidos"
        - button "2 Facturas"
        - button "Cortes"
        - button "Soporte"
      - button "Admin"
      - button "Super"
      - button "Salir"
    - main:
      - text: Super Usuario
      - button "Cambiar PIN"
      - button "Buscar Tickets"
      - button "Validar Pagos"
      - button "📦 Entregar Folio"
      - button "Movimientos Caja"
      - button "Tickets"
      - 'button "Por Cobrar: 0 tickets ($0.00)"'
      - text: "En línea · NODO-A (Principal) · Cola: 0"
      - searchbox "Buscar producto...": KG CAFE
      - button "+ Precio Abierto"
      - tablist "Categorías":
        - button "Todas 433 ítems"
        - button "PAN 75 ítems"
        - button "BEBIDAS 38 ítems"
        - button "PIZZAS 5 ítems"
        - button "DESAYUNOS 21 ítems"
        - button "COMIDA FACIL 24 ítems"
        - button "QUESO/SAND/BAGUETTE/HAMBUR 23 ítems"
        - button "PASTELES 20 ítems"
        - button "REPOSTERIA Y NEVERIA 18 ítems"
        - button "BEBIDAS NATURALES 7 ítems"
        - button "CHOCO/SODA 27 ítems"
        - button "PAN ESPECIALIDADES 5 ítems"
        - button "VACIOS/PAN MINI 9 ítems"
        - button "LACTEOS 42 ítems"
        - button "KG CAFE 2 ítems"
        - button "TISANA KG/BARRA CHOCOLATE 20 ítems"
        - button "EXTRAS/MEDIAS 34 ítems"
        - button "TAMAÑOS 10 ítems"
        - button "INGREDIENTES 16 ítems"
        - button "VELAS 7 ítems"
        - button "CAJAS/DESECHABLES 23 ítems"
        - button "TAZAS/TERMOS/TAZONES 7 ítems"
      - button "Desplazar categorías a la derecha": ▶
      - button "Ver todas"
      - button "Barra 100GR GALLETA $34.00"
      - button "Barra 8 FRESA $19.00"
      - button "Barra BABKA $67.00"
      - button "Barra BAGUETTE CHIP/NAT $18.00"
      - button "Barra BAGUETTE GOUD $24.00"
      - button "Barra BANDERILLAS $15.00"
      - button "Barra BARQUILLO $21.00"
      - button "Barra BARRA NIÑO COMPLETO $336.00"
      - button "Barra BARRA PAN INT GDE $62.00"
      - button "Barra BERLIN $21.00"
      - button "Barra BIROTE $11.00"
      - button "Barra BISQUET $16.00"
      - button "Barra BUDIN $26.00"
      - button "Barra CACAHUATES $18.00"
      - button "Barra CAMPECHANA $14.50"
      - button "Barra CAPIROTADA $80.00"
      - button "Barra CHORREADAS $34.00"
      - button "Barra CONCHA $17.00"
      - button "Barra CONCHA LARGA $20.00"
      - button "Barra CUERNITO $9.00"
      - button "Barra CUERNO CHOCOLATE $35.00"
      - button "Barra CUERNO G $15.00"
      - button "Barra DELICIOSAS $20.00"
      - button "Barra DONA AZUCAR $16.00"
      - button "Barra DONA CHOCOLATE $21.00"
      - button "Barra DONA RELLENA $21.00"
      - button "Barra EMPAN CREMA $20.00"
      - button "Barra EMPAN MERMELADA $19.00"
      - button "Barra ESPEJO $15.00"
      - button "Barra GALLETA CHISPAS $18.00"
      - button "Barra GRISSINI $34.00"
      - button "Barra GUAYABAS $15.00"
      - button "Barra HAMBURGUESA $16.00"
      - button "Barra HOJALDRE KG $120.00"
      - button "Barra KG CHOUX $440.00"
      - button "Barra KG CHUNKS $440.00"
      - button "Barra KG GALLETA $336.00"
      - button "Barra KG SOLETA $336.00"
      - button "Barra MIX DE FRUTOS SECOS MEDIO KILO $90.00"
      - button "Barra MOLLETES $18.00"
      - button "Barra MOÑO GLASEADO $21.00"
      - button "Barra MOÑO HOJALDRE $15.00"
      - button "Barra MUFFIN $16.00"
      - button "Barra NEWYORK $28.00"
      - button "Barra NIÑO ENVUELTO $21.00"
      - button "Barra NOVIAS $18.00"
      - button "Barra OJO DE BUEY $20.00"
      - button "Barra OREJA DANES $21.00"
      - button "Barra OREJAS $15.00"
      - button "Barra PAN DE 15 $15.00"
      - button "Barra PAN DE MUERTO G $32.00"
      - button "Barra PAN DE MUERTO MINI $16.00"
      - button "Barra PAN DE MUERTO MINI CHOCOLATE $18.00"
      - button "Barra PAÑAL CREMA $23.00"
      - button "Barra PAÑAL PHIDADELPHIA C/JAMON $29.00"
      - button "Barra PAÑAL QUESO $25.00"
      - button "Barra PANQUE NARANJA $86.00"
      - button "Barra PANQUE NUEZ $86.00"
      - button "Barra PICON CHICO $29.00"
      - button "Barra PICON GDE $58.00"
      - button "Barra PUERQUITO $15.00"
      - button "Barra QUEBRADOS 80 GRS $12.00"
      - button "Barra RIELES (CUADRO PIÑA) $17.00"
      - button "Barra ROL CANELA $23.00"
      - button "Barra ROSCA GLASEADA $16.00"
      - button "Barra SEMA CHICA $14.00"
      - button "Barra SEMA GDE $20.00"
      - button "Barra TACO DE PIÑA $17.00"
      - button "Barra TARTALETA/VOLOVAN GDE $11.00"
      - button "Barra TARTALETA/VOLOVAN MINI $7.00"
      - button "Barra TORCIDO CREMA $22.00"
      - button "Barra TORCIDO HOJALDRE $19.00"
      - button "Barra TRENZA ATE $22.00"
      - button "Barra VIRGINIA $15.00"
      - button "Barra VOLCAN MANZANA $25.00"
      - button "Barra AFFOGATTO $60.00"
      - button "Barra AMERICANO $30.00"
      - button "Barra AMERICANO DOBLE $53.00"
      - button "Barra BORGIA $55.00"
      - button "Barra BORGIA GDE $71.00"
      - button "Barra BREVE $44.00"
      - button "Barra BREVE GDE $61.00"
      - button "Barra CAFE CON LECHE $38.00"
      - button "Barra CAFE CON LECHE GDE $57.00"
      - button "Barra CAFE DE OLLA $37.00"
      - button "Barra CAFE DE OLLA GDE $55.00"
      - button "Barra CANELA 16OZ $26.00"
      - button "Barra CAPUCHINO $45.00"
      - button "Barra CAPUCHINO GDE $55.00"
      - button "Barra CAPUCHINO SABOR $50.00"
      - button "Barra CAPUCHINO SABOR GDE $60.00"
      - button "Barra CHAI CH $55.00"
      - button "Barra CHAI GDE $65.00"
      - button "Barra COMBO 2 BEBIDAS $52.00"
      - button "Barra COMBO 3 BEBIDAS $78.00"
      - button "Barra CORTADO $35.00"
      - button "Barra CORTADO GDE $55.00"
      - button "Barra ESPRESSO $30.00"
      - button "Barra ESPRESSO DOBLE $53.00"
      - button "Barra LAGRIMA $44.00"
      - button "Barra LAGRIMA GDE $59.00"
      - button "Barra LATTE $45.00"
      - button "Barra LATTE GDE $55.00"
      - button "Barra LATTE SABOR $50.00"
      - button "Barra LATTE SABOR GDE $60.00"
      - button "Barra MACCHIATO $35.00"
      - button "Barra MACCHIATO GDE $55.00"
      - button "Barra MATCHA CH $55.00"
      - button "Barra MATCHA GDE $65.00"
      - button "Barra PANNA $44.00"
      - button "Barra PANNA GDE $59.00"
      - button "Barra TARO CH $55.00"
      - button "Barra TARO GDE $65.00"
      - button "Cocina PIZZA CH $145.00"
      - button "Cocina PIZZA GDE $290.00"
      - button "Cocina PIZZA MED $210.00"
      - button "Cocina SPAGUETTI BOLOGNESA $85.00"
      - button "Cocina SPAGUETTI VEGETARIANO $90.00"
      - button "Cocina CARNE C/CHILAQUILES $108.00"
      - button "Cocina CARNE C/CHILE $81.00"
      - button "Cocina CHICHARRON $73.00"
      - button "Cocina CHICHARRON C/CHILAQUILES $100.00"
      - button "Cocina CHILAQUILES $65.00"
      - button "Cocina CHILAQUILES 1 HUEVO $73.00"
      - button "Cocina CHILAQUILES 1 HUEVO C/F $81.00"
      - button "Cocina CHILAQUILES 2 HUEVOS $81.00"
      - button "Cocina CHILAQUILES 2HUEVOS C/F $97.00"
      - button "Cocina HUEVO SOLO CF $16.00"
      - button "Cocina HUEVOS AL GUSTO $65.00"
      - button "Cocina HUEVOS AL GUSTO C/F $73.00"
      - button "Cocina LONCHE CHILAQUILES $45.00"
      - button "Cocina LONCHE FRIJOL C/H $45.00"
      - button "Cocina LONCHE HUEVO $45.00"
      - button "Cocina OMELETTE $81.00"
      - button "Cocina OMELETTE JAMON Y CHAMPIÑON $89.00"
      - 'button "Cocina PAQUETE #1 $130.00"'
      - 'button "Cocina PAQUETE #2 $140.00"'
      - 'button "Cocina PAQUETE #3 $130.00"'
      - button "Cocina UN HUEVO SOLO $8.00"
      - button "Cocina 1 BISQUET C/MANTEQUILLA $16.50"
      - button "Cocina 2 BISQUET C/MANTEQUILLA $35.00"
      - button "Cocina BURRITAS $72.00"
      - button "Cocina ENSALADA ATUN $110.00"
      - button "Cocina ENSALADA DE LA CASA $110.00"
      - button "Cocina ENSALADA DE PANELA $87.00"
      - button "Cocina ENSALADA FRUTAS $88.00"
      - button "Cocina ENSALADA POLLO $90.00"
      - button "Cocina ENSALADA VERDE $65.00"
      - button "Cocina LONCHE JAMON CON PANELA $64.00"
      - button "Cocina LONCHE JAMON O PANELA $56.00"
      - button "Cocina LONCHE PIERNA $68.00"
      - button "Cocina MOLL 1/2 FQ + 1/2 DULCE $47.00"
      - button "Cocina MOLL 1/2 FQ+ 1/2F,QYCH $65.00"
      - button "Cocina MOLLETES 1/2 CHAMQ+ 1/2 DULCE $51.50"
      - button "Cocina MOLLETES 1/2CHAMPQ+1/2FQCH $70.00"
      - button "Cocina MOLLETES 1/2CHAMQ+1/2FQ $63.00"
      - button "Cocina MOLLETES 1/2FQCH 1/2DULCE $55.00"
      - button "Cocina MOLLETES C/FQCH $75.00"
      - button "Cocina MOLLETES CHAMPI C/QUESO $68.00"
      - button "Cocina MOLLETES DULCES $35.00"
      - button "Cocina MOLLETES FRIJOL C/Q $58.00"
      - button "Cocina PAR DE BISQUET CHAMPI/QUESO $68.00"
      - button "Cocina SINCRONIZADAS $65.00"
      - button "Cocina BAGUETTE $110.00"
      - button "Cocina BAGUETTE ATUN $120.00"
      - button "Cocina BAGUETTE ATUN C/PAPAS $140.00"
      - button "Cocina BAGUETTE C/PAPAS $130.00"
      - button "Cocina CLUB SANDWICH $100.00"
      - button "Cocina HAMBURGUESA $72.00"
      - button "Cocina HAMBURGUESA 2/QUESO $82.00"
      - button "Cocina HAMBURGUESA C/ TOCINO $82.00"
      - button "Cocina HAMBURGUESA CHAMPI C/Q $82.00"
      - button "Cocina NUGGETS $70.00"
      - button "Cocina PANELA HORNEADA $73.00"
      - button "Cocina PAPAS A LA FRANCESA $40.00"
      - button "Cocina PAPAS GAJO $44.00"
      - button "Cocina PAPAS GAJO HAMBURGUESA $39.00"
      - button "Cocina PAPAS HAMBURGUESA $35.00"
      - button "Cocina PIZZADILLAS $65.00"
      - button "Cocina QUESADILLAS $53.00"
      - button "Cocina QUESO FUNDIDIO C/1 $81.00"
      - button "Cocina QUESO FUNDIDO $73.00"
      - button "Cocina QUESO FUNDIDO CHAMPI/CHORIZO $89.00"
      - button "Cocina SANDWICH ATUN $110.00"
      - button "Cocina SANDWICH JAMON O PANELA $56.00"
      - button "Cocina SANDWICH JAMON Y PANELA $64.00"
      - button "Barra CHICO F/O/T $430.00"
      - button "Barra CHICO QUESO $465.00"
      - button "Barra FLAN CHICO $390.00"
      - button "Barra GELATINA FRUTAS $330.00"
      - button "Barra GELATINA FRUTAS GDE $350.00"
      - button "Barra GELATINA MOSAICO $280.00"
      - button "Barra GELATINA QUESO AV $330.00"
      - button "Barra GELATINA ROMPOPE $260.00"
      - button "Barra GELATINA YOGURT $210.00"
      - button "Barra GRANDE $565.00"
      - button "Barra GRANDE QUESO $655.00"
      - button "Barra MEDIANO $500.00"
      - button "Barra MEDIANO QUESO $465.00"
      - button "Barra MINI F/O/T $140.00"
      - button "Barra MINI QUESO $155.00"
      - button "Barra PIE CHOCOLATE $260.00"
      - button "Barra PIE FRESA/ZARZA $260.00"
      - button "Barra PIE GUAYABA $295.00"
      - button "Barra TIRAMISU $300.00"
      - button "Barra BANANA SPLIT $65.00"
      - button "Barra BOLITA DE HELADO $18.00"
      - button "Barra BROWNIE $58.00"
      - button "Barra CHANTILLY KG $140.00"
      - button "Barra COPA INCONTRO $140.00"
      - button "Barra GELATINA INDIVIDUAL $24.00"
      - button "Barra LITRO HELADO $125.00"
      - button "Barra LITRO HELADO ESPECIAL $140.00"
      - button "Barra MUFFIN ELOTE $12.50"
      - button "Barra PAN ELOTE $45.00"
      - button "Barra PLATO DE FRUTAS $40.00"
      - button "Barra RATON $15.00"
      - button "Barra REB DE PASTEL DEL DIA $58.00"
      - button "Barra REBANADA DE PAY $32.00"
      - button "Barra REBANADA FLAN $43.00"
      - button "Barra REBANADA FLAN GDE $47.00"
      - button "Barra REBANADA PAY $32.00"
      - button "Barra TARTA GUAYABA $35.00"
      - button "Barra AGUA FRESCA $27.00"
      - button "Barra AGUA NAT 1LT $15.00"
      - button "Barra ELECTROLIT 1/2 $25.00"
      - button "Barra ELECTROLIT 1LT $35.00"
      - button "Barra JUGO CHICO $27.00"
      - button "Barra JUGO GRANDE $38.00"
      - button "Barra VASO LECHE $22.00"
      - button "Barra CHOCOLATE $43.00"
      - button "Barra CHOCOLATE BOMBON $52.00"
      - button "Barra CHOCOLATE BOMBON GDE $70.00"
      - button "Barra CHOCOLATE ESPCIAL GDE $64.00"
      - button "Barra CHOCOLATE ESPECIAL $45.00"
      - button "Barra CHOCOLATE GDE $62.00"
      - button "Barra CHOCOMILK $38.00"
      - button "Barra CLAMATO $20.00"
      - button "Barra CLAMATO PREPARADO $28.00"
      - button "Barra FRAPUCCHINO $72.00"
      - button "Barra JARRA DE LIMONADA/N $130.00"
      - button "Barra LICUADO $42.00"
      - button "Barra LIMONADA $40.00"
      - button "Barra MALTEADA $72.00"
      - button "Barra NARANJADA $40.00"
      - button "Barra REFRESCO 2LT MESA $60.00"
      - button "Barra REFRESCO 2LT MOSTRADOR $55.00"
      - button "Barra REFRESCO 600ML MESA $32.00"
      - button "Barra REFRESCO 600ML MOSTRADOR $29.00"
      - button "Barra RUSSA $42.00"
      - button "Barra SMOOTHIE $60.00"
      - button "Barra SODA ITALIANA $53.00"
      - button "Barra SUPER LICUADO $52.00"
      - button "Barra TE DE BOLSITA $26.00"
      - button "Barra TE DE BOLSITA CARGADO $29.00"
      - button "Barra TISANA $52.00"
      - button "Barra TISANA GDE $60.00"
      - button "Barra Buñuelo $11.00"
      - button "Barra Fruit cake chico $185.00"
      - button "Barra Fruit cake GDE $330.00"
      - button "Barra Paquete de buñuelos $110.00"
      - button "Barra ROSCA REYES $0.00"
      - button "Barra CON RELLENO MINI $10.00"
      - button "Barra CUERNITO/BOLLO MINI $8.00"
      - button "Barra EMPANADA MINI $10.00"
      - button "Barra EMPANADA MINI +1 $11.00"
      - button "Barra GALLETAS MINI $8.50"
      - button "Barra HOJALDRE KG DANIEL BARB $110.00"
      - button "Barra MERENGUE CH $3.00"
      - button "Barra MERENGUE GDE $15.00"
      - button "Barra MIGAJON MINI $9.00"
      - button "Barra ARROZ CON LECHE 125GR $18.00"
      - button "Barra BATIDO FRESA GRANOLA 190GR $17.00"
      - button "Barra BATIDO TROZOS FRESA 440 $36.00"
      - button "Barra BIO 4 100GR $12.00"
      - button "Barra CAFE CON LECHE LALA 330ML $25.00"
      - button "Barra CEREALITOS 100GRS $23.00"
      - button "Barra CHIQUITIN PETIT 42GR C/U $12.00"
      - button "Barra COCO, ALMENDRA, NUECES $60.00"
      - button "Barra CREMA LALA 200ML $26.00"
      - button "Barra CREMA LALA 500ML $48.00"
      - button "Barra DESLAC ENTERA (JUAN) $37.00"
      - button "Barra FLAN LALA $14.00"
      - button "Barra GASTRO PROTEC 110GR $11.00"
      - button "Barra GELATINA $11.00"
      - button "Barra LALA 100 330ML LECHE $27.00"
      - button "Barra LALA 100 330ML SABORES $27.00"
      - button "Barra LALA 100 LT $45.00"
      - button "Barra LALA 100 YOG BEBIBLE 220 $23.00"
      - button "Barra LALA DE CARTON $32.00"
      - button "Barra LALA FRESCA 1.8 LTS $54.00"
      - button "Barra LALA FRESCA DESLAC 1.8LTS $55.00"
      - button "Barra LALA FRESCA LT DESLACTOSADA $30.00"
      - button "Barra LALA FRESCA LT ENTERA/LIGHT $28.00"
      - button "Barra LALA GO 140GR23 $23.00"
      - button "Barra LALA GRIEGO 120GRS $17.00"
      - button "Barra LALA YOMI 190ML CHOCO $12.00"
      - button "Barra LECHE SANTA CLARA $31.00"
      - button "Barra LECHE SOYA $39.00"
      - button "Barra LECHITAS 200ML $12.50"
      - button "Barra LICUADO NESTLE 500GR $33.00"
      - button "Barra MONARCA 1.8LT $49.00"
      - button "Barra MONARCA 1LT BOLSA $19.00"
      - button "Barra MONARCA PAQ 3 BOLSAS $57.00"
      - button "Barra NATILLA 125GR $14.00"
      - button "Barra NUTRILECHE 1.8LT $42.00"
      - button "Barra NUTRILECHE LT BOLSA $18.00"
      - button "Barra NUTRILECHE OPAQ 3 BOLSAS $54.00"
      - button "Barra PAY DE LIMON/OREO/FRESA $26.00"
      - button "Barra SANTAC CHOCOLATE 750ML $31.00"
      - button "Barra YOGURT BEBIBLE LALA 220GR $19.00"
      - button "Barra YOGURT BEBIBLE LALA 440 GR $30.00"
      - button "Barra YOGURT COOKIES & CREAM $17.00"
      - button "Barra KG CAFE $460.00"
      - button "Barra PLANCHUELA $430.00"
      - button "Barra BOLSA TISANA LUCINA 100GR $13.50"
      - button "Barra BOLSA TISANA LUCINA 500GR $490.00"
      - button "Barra BOLSA TISANA NINA 250GR $250.00"
      - button "Barra CAJA DE TE HIERBABUENA $36.00"
      - button "Barra CAJA TE ALESSA CURCUMA/CHAI $46.00"
      - button "Barra CAJA TE ALESSA FRUTOS DEL B $41.00"
      - button "Barra CAJA TE BALANCE BUENAS NOCHES $41.00"
      - button "Barra CAJA TE BALANCE YOGA-ZEN $44.00"
      - button "Barra CAJA TE DE TILA $46.00"
      - button "Barra CAJA TE DOBLE MENTA $22.00"
      - button "Barra CAJA TE JENGIBRE/LIMON DOBLETT $27.00"
      - button "Barra CAJA TE JENGIBRE-LIMON $51.00"
      - button "Barra CAJA TE MANZANILLA $25.00"
      - button "Barra CAJA TE MENTA-CHOCOLATE $41.00"
      - button "Barra CAJA TE VERDE ARANDANO-LIMON $56.00"
      - button "Barra CHOCO VIVANCO ALMENDRADO SEMI-A $77.00"
      - button "Barra CHOCO VIVANCO SIN AZUCAR $95.00"
      - button "Barra CHOCO VIVANCO TRADICIONAL $61.00"
      - button "Barra CHOCOLATE ABUELITA $25.00"
      - button "Barra CHOCOLATE IBARRA $26.00"
      - button "Cocina 1 MITAD MOLLETE CHAMPI C/QUESO $38.00"
      - button "Cocina 1 MITAD MOLLETE DULCE $21.50"
      - button "Cocina 1 MITAD MOLLETE FQCH $41.50"
      - button "Cocina 1 MITAD MOLLETE FRIJOL/Q $33.00"
      - button "Cocina 1/2 BISQUET CHAMPIÑON/QUESO $38.00"
      - button "Cocina 1/2 CHILAQUIILES C/1HVO CF $63.00"
      - button "Cocina 1/2 CHILAQUILES 2/HVO CF $83.00"
      - button "Cocina 1/2 CHILAQUILES 2/HVO SOLO $75.00"
      - button "Cocina 1/2 CHILAQUILES C/1HVO SOLO $55.00"
      - button "Cocina 1/2 DE CHILAQUILES $47.00"
      - button "Cocina 1/2 DE SPAGUETTI BOLOGNESA $47.50"
      - button "Cocina 1/2 ENSALADA $60.00"
      - button "Cocina 1/2 ENSALADA DE ATUN $68.00"
      - button "Cocina 1/2 ENSALADA FRUTAS $49.00"
      - button "Cocina 1/2 HUEVO SOLO CON 1/2 FRIJOL $37.00"
      - button "Cocina 1/2 SPAGUETTI VEGETARIANO $50.50"
      - button "Cocina 1/4 ENSALADA $19.00"
      - button "Cocina ADEREZO/PARMESANO $7.00"
      - button "Cocina C/FRIA SANDWICH $12.00"
      - button "Cocina CAMBIA AMERICANO POR CAFE DE OLLA $7.00"
      - button "Cocina CAMBIA AMERICANO POR CAPUCHINO $15.00"
      - button "Cocina CAMBIA AMERICANO Y JUGO POR FRAPPE $20.00"
      - button "Cocina CARNE POLLO $22.00"
      - button "Cocina CARNE RES $20.00"
      - button "Cocina CF BAGUETTE O ENS $16.00"
      - button "Cocina FRUTA ENS $12.00"
      - button "Cocina LATA ATUN $28.00"
      - button "Cocina PORCION BOLOGNESA $40.00"
      - button "Cocina PORCION FRIJOL $12.00"
      - button "Cocina PORCION PIERNA $38.00"
      - button "Cocina PORCION SN $16.00"
      - button "Cocina QUESADILLA SIN FRIJOL $11.00"
      - button "Cocina QUESO BLANCO/AMARILLO/GOUDA $8.00"
      - button "Cocina SHOT DE LECHE $6.00"
      - button "Cocina ALMENDRA $10.00"
      - button "Cocina CAMBIAR HUEVO POR OMELETTE $15.00"
      - button "Cocina CAMBIAR POR GAJO $4.00"
      - button "Cocina CARAMEL $5.00"
      - button "Cocina CON CAFE $10.00"
      - button "Cocina DESLACTOSADA $6.00"
      - button "Cocina ENTERA $4.00"
      - button "Cocina GDE $21.00"
      - button "Cocina GDE $10.00"
      - button "Cocina SOYA $8.00"
      - button "Cocina ALDEANA $0.00"
      - button "Cocina ALEMANA $0.00"
      - button "Cocina ARIANA $0.00"
      - button "Cocina CARNES FRIAS $0.00"
      - button "Cocina CLASICA $0.00"
      - button "Cocina ESPAÑOLA $0.00"
      - button "Cocina EXTRA CH $14.00"
      - button "Cocina EXTRA G $21.00"
      - button "Cocina EXTRA M $17.00"
      - button "Cocina HAWAIANA $0.00"
      - button "Cocina Ingrediente Extra $21.00"
      - button "Cocina ITALIANISIMA $0.00"
      - button "Cocina MEXICANA $0.00"
      - button "Cocina PEPERONI $0.00"
      - button "Cocina TONNO $0.00"
      - button "Cocina VEGETARIANA $0.00"
      - button "Barra BENGALA $23.00"
      - button "Barra FELIZ CUMPLEAÑOS $26.00"
      - button "Barra PRECIO ABIERTO Precio abierto"
      - button "Barra VELA COLORES CH $19.00"
      - button "Barra VELA COLORES GDE $23.00"
      - button "Barra VELA NUMERO $19.00"
      - button "Barra VELAS MAGIVEL $15.00"
      - button "Barra BAGUETTERO $5.50"
      - button "Barra BLONDA $6.00"
      - button "Barra BOLSA POR KG $180.00"
      - button "Barra CAJA 1/2 $6.50"
      - button "Barra CAJA 1/4 $5.50"
      - button "Barra CAJA 1KG $8.00"
      - button "Barra CAJA DE HUEVO $6.00"
      - button "Barra CAJA PIZZA CH $7.00"
      - button "Barra CAJA PIZZA GDE $12.00"
      - button "Barra CAJA PIZZA MED $10.00"
      - button "Barra CAJA SOLETA $16.00"
      - button "Barra CHAROLA GDE PAN $4.00"
      - button "Barra CHAROLA ROSCA CH $18.00"
      - button "Barra CHAROLA ROSCA GDE $22.00"
      - button "Barra COSTAL DE HARINA $3.50"
      - button "Barra CUCHARA/TENEDOR $1.50"
      - button "Barra DOMO PASTEL CH $14.00"
      - button "Barra DOMO PASTEL GDE/MED $16.00"
      - button "Barra DOMO PASTEL MINI $6.50"
      - button "Barra DOMO PAY $10.50"
      - button "Barra HAMBURGUESERO $3.00"
      - button "Barra PLATO GALLETA REDONDO $7.00"
      - button "Barra PLATO TERMICO CH/G $1.50"
      - button "Barra PRENSA FRANCESA MED $335.00"
      - button "Barra PRENSA FRANCESA MINI $259.00"
      - button "Barra PRENSA GDE $500.00"
      - button "Barra TAZA CON GALLETA $125.00"
      - button "Barra TAZA VACIA $65.00"
      - button "Barra TAZON $65.00"
      - button "Barra TERMO $245.00"
    - complementary "Comanda actual":
      - heading "Comanda" [level=3]
      - paragraph: Toca productos del catálogo o usa + Precio Abierto.
      - text: Subtotal
      - button "Desc. (PIN)"
      - strong: $0.00
      - text: TOTAL
      - strong: $0.00
      - button "Cobrar →"
  - dialog:
    - heading "⚖️ KG CAFE" [level=3]
    - paragraph: "Precio por kg: $460.00 · Captura gramos exactos"
    - button "Cerrar": ✕
    - group "Modo de captura por peso":
      - button "Por Gramos (g)"
      - button "Por Importe ($)"
    - group "Gramajes rápidos":
      - button "250 g"
      - button "350 g"
      - button "500 g"
      - button "750 g"
      - button "1000 g (1 kg)"
    - text: "Gramos:"
    - strong: 0 g
    - text: "Equivalente / Importe:"
    - strong: 0.000 kg · $0.00
    - group "Teclado numérico de gramos":
      - button "1"
      - button "2"
      - button "3"
      - button "4"
      - button "5"
      - button "6"
      - button "7"
      - button "8"
      - button "9"
      - button "C"
      - button "0"
      - button "⌫"
    - button "Cancelar"
    - button "Agregar a cuenta" [disabled]
- contentinfo:
  - text: "Servidor: NODO-A (Principal) Incontro POS · Versión 1.0.117 (v117)"
  - button "Acerca de"
```

# Test source

```ts
  1157 |       // Asegurar turno abierto
  1158 |       await request.post('/api/caja/abrir', {
  1159 |         headers: authHeaders,
  1160 |         data: { fondoInicial: 500, notas: 'Apertura E2E v116' }
  1161 |       }).catch(() => {});
  1162 | 
  1163 |       // 1. Transferencia no verificada -> EnRuta (pendiente) y liquidación con NIP de Cajera
  1164 |       const transfRes = await request.post('/api/folios', {
  1165 |         headers: authHeaders,
  1166 |         data: {
  1167 |           clienteUuid: crypto.randomUUID(),
  1168 |           tipoCanal: 'Mostrador',
  1169 |           casoOperativo: 'Mostrador',
  1170 |           origenPedido: 'Mostrador',
  1171 |           metodoPago: 'Transferencia',
  1172 |           transferenciaVerificada: false,
  1173 |           pinVendedor: e2eCashierPin,
  1174 |           detalles: [{ productoId: null, descripcionLibre: 'AMERICANO', cantidad: 1, precioUnitario: 35 }]
  1175 |         }
  1176 |       });
  1177 |       expect(transfRes.status()).toBe(201);
  1178 |       const transfBody = await transfRes.json();
  1179 |       expect(['EnRuta', 'Abierta']).toContain(transfBody.folio.estado);
  1180 |       expect(transfBody.folio.estadoPago).toBe('Pendiente');
  1181 |       expect(Number(transfBody.folio.saldoPendiente)).toBe(35);
  1182 | 
  1183 |       const liqForbidden = await request.post(`/api/folios/${transfBody.folio.id}/liquidar`, {
  1184 |         headers: authHeaders,
  1185 |         data: { metodoPago: 'Transferencia', transferenciaVerificada: true, pin: tomaPin }
  1186 |       });
  1187 |       expect(liqForbidden.status()).toBe(403);
  1188 | 
  1189 |       const liqOk = await request.post(`/api/folios/${transfBody.folio.id}/liquidar`, {
  1190 |         headers: authHeaders,
  1191 |         data: { metodoPago: 'Transferencia', transferenciaVerificada: true, pin: e2eCashierPin }
  1192 |       });
  1193 |       expect(liqOk.status()).toBe(200);
  1194 |       const liqOkBody = await liqOk.json();
  1195 |       expect(liqOkBody.estado).toBe('Pagada');
  1196 |       expect(Number(liqOkBody.saldoPendiente)).toBe(0);
  1197 | 
  1198 |       // 2. Folio en canal Mesa con RequiereFactura excluido de zona y guardado en Corte Z (Puntos 7 y 10)
  1199 |       const facRes = await request.post('/api/folios', {
  1200 |         headers: authHeaders,
  1201 |         data: {
  1202 |           clienteUuid: crypto.randomUUID(),
  1203 |           tipoCanal: 'Mesa',
  1204 |           casoOperativo: 'Mostrador',
  1205 |           origenPedido: 'Mostrador',
  1206 |           metodoPago: 'Efectivo',
  1207 |           efectivoRecibido: 100,
  1208 |           cambio: 0,
  1209 |           requiereFactura: true,
  1210 |           nombreClienteOrden: 'E2E Mesa Factura',
  1211 |           pinVendedor: e2eCashierPin,
  1212 |           detalles: [{ productoId: null, descripcionLibre: 'PASTEL FACTURA E2E', cantidad: 1, precioUnitario: 100 }]
  1213 |         }
  1214 |       });
  1215 |       expect(facRes.status()).toBe(201);
  1216 | 
  1217 |       const corteZRes = await request.post('/api/cortes/ejecutar', {
  1218 |         headers: authHeaders,
  1219 |         data: { tipoCorte: 'Z', notas: 'Corte Z v116 E2E', fondoSalidaContado: 0 }
  1220 |       });
  1221 |       expect([200, 201]).toContain(corteZRes.status());
  1222 |       const corteZBody = await corteZRes.json();
  1223 |       expect(Number(corteZBody.corte.totalFacturasExcluidas)).toBeGreaterThanOrEqual(100);
  1224 |       expect(corteZBody.corte.facturasPedidas.length).toBeGreaterThanOrEqual(1);
  1225 |     } finally {
  1226 |       await request.patch(`/api/superadmin/usuarios/${tomaUser.id}/estado`, {
  1227 |         headers: authHeaders,
  1228 |         data: { activo: false }
  1229 |       }).catch(() => {});
  1230 |       await request.post('/api/cortes/ejecutar', {
  1231 |         headers: authHeaders,
  1232 |         data: { tipoCorte: 'Z', notas: 'Cierre final E2E v116', fondoSalidaContado: 0 }
  1233 |       }).catch(() => {});
  1234 |     }
  1235 |   });
  1236 | 
  1237 |   test('13. v117: Pesaje Por Importe ($) exacto ($300 KG CAFE / $500 KG CHUNKS) y leyenda NIP en Entregar Folio', async ({ request }) => {
  1238 |     const token = await page.evaluate(() => sessionStorage.getItem('panaderia_pos_jwt'));
  1239 |     expect(token).toBeTruthy();
  1240 |     const authHeaders = { Authorization: `Bearer ${token}` };
  1241 | 
  1242 |     await request.post('/api/caja/abrir', {
  1243 |       headers: authHeaders,
  1244 |       data: { fondoInicial: 500, notas: 'Apertura E2E v117' }
  1245 |     }).catch(() => {});
  1246 | 
  1247 |     try {
  1248 |       await page.goto('/');
  1249 |       await expect(page.locator('#nav-pos')).toBeVisible({ timeout: 10000 });
  1250 |       await page.locator('#nav-pos').click();
  1251 | 
  1252 |       // 1. KG CAFE por importe exacto $300.00
  1253 |       await page.locator('#pos-search-input').fill('KG CAFE');
  1254 |       const cafeCard = page.locator('#pos-product-grid button', { hasText: 'KG CAFE' }).first();
  1255 |       await expect(cafeCard).toBeVisible({ timeout: 10000 });
  1256 |       await cafeCard.click();
> 1257 |       await expect(page.locator('#peso-modal')).toBeVisible({ timeout: 5000 });
       |                                                 ^ Error: expect(locator).toBeVisible() failed
  1258 |       await page.locator('#peso-mode-monto').click();
  1259 |       await page.locator('#peso-custom-input').fill('300');
  1260 |       await page.locator('#btn-confirm-peso-modal').click();
  1261 |       await expect(page.locator('#pos-cart-items')).toContainText('$300.00');
  1262 | 
  1263 |       // 2. KG CHUNKS por importe exacto $500.00
  1264 |       await page.locator('#pos-search-input').fill('KG CHUNKS');
  1265 |       const chunksCard = page.locator('#pos-product-grid button', { hasText: 'KG CHUNKS' }).first();
  1266 |       await expect(chunksCard).toBeVisible({ timeout: 10000 });
  1267 |       await chunksCard.click();
  1268 |       await expect(page.locator('#peso-modal')).toBeVisible({ timeout: 5000 });
  1269 |       await page.locator('#peso-mode-monto').click();
  1270 |       await page.locator('#peso-custom-input').fill('500');
  1271 |       await page.locator('#btn-confirm-peso-modal').click();
  1272 |       await expect(page.locator('#pos-total-val')).toContainText('$800.00');
  1273 | 
  1274 |       // 3. Cobrar y verificar que backend guarde exactos $300.00 y $500.00 (subtotal $800.00)
  1275 |       await page.locator('#btn-pos-cobrar').click();
  1276 |       await expect(page.locator('#checkout-modal')).toBeVisible({ timeout: 5000 });
  1277 |       await page.locator('.checkout-type-card[data-tipo="Mostrador"]').click();
  1278 |       await page.locator('#checkout-pin-input').fill(e2eCashierPin);
  1279 |       await page.locator('.checkout-pay-method[data-method="Efectivo"]').click();
  1280 | 
  1281 |       const [folioRes] = await Promise.all([
  1282 |         page.waitForResponse((r) => r.url().endsWith('/api/folios') && r.request().method() === 'POST'),
  1283 |         page.locator('#btn-checkout-confirm').click()
  1284 |       ]);
  1285 |       expect(folioRes.status()).toBe(201);
  1286 |       const folioData = await folioRes.json();
  1287 |       expect(Number(folioData.folio.subtotal)).toBe(800);
  1288 |       const dCafe = folioData.detalles.find((d) => d.descripcionLibre?.includes('KG CAFE'));
  1289 |       const dChunks = folioData.detalles.find((d) => d.descripcionLibre?.includes('KG CHUNKS'));
  1290 |       expect(Number(dCafe?.importe)).toBe(300);
  1291 |       expect(Number(dChunks?.importe)).toBe(500);
  1292 | 
  1293 |       // 4. Verificar leyenda NIP en Entregar Folio
  1294 |       const modalTicketClose = page.locator('#ticket-preview-modal #btn-close-ticket-preview');
  1295 |       if (await modalTicketClose.isVisible().catch(() => false)) {
  1296 |         await modalTicketClose.click();
  1297 |       }
  1298 |       await page.locator('#btn-pos-entregar').click();
  1299 |       await expect(page.locator('#entregar-folio-modal')).toBeVisible({ timeout: 5000 });
  1300 |       await page.locator('#entregar-folio-input').fill(String(folioData.folio.numeroFolioConsecutivo));
  1301 |       await expect(page.locator('#entregar-folio-modal')).toContainText('Confirmar Entrega Ahora (requiere NIP)', { timeout: 5000 });
  1302 |       await page.locator('#btn-close-entregar-folio').click();
  1303 |     } finally {
  1304 |       await request.post('/api/cortes/ejecutar', {
  1305 |         headers: authHeaders,
  1306 |         data: { tipoCorte: 'Z', notas: 'Cierre E2E v117', fondoSalidaContado: 0 }
  1307 |       }).catch(() => {});
  1308 |     }
  1309 |   });
  1310 | });
  1311 | 
```