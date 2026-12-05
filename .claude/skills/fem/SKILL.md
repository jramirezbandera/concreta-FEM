---
name: fem
description: Modelar, calcular, consultar y revisar una estructura con el motor FEM 3D de Concreta mediante la CLI `fem` y un fichero proyecto.json. Úsala cuando haya que crear o editar un modelo estructural (plantas, pilares, vigas, losas, muros, forjados, cargas), validarlo, calcularlo, leer sus resultados (envolventes, flechas, deriva, reacciones, esfuerzos de una pieza, armado de las losas por franjas) o preparar su informe de revisión.
---

# fem: modelar y calcular con Concreta FEM 3D

Trabajas sobre **un único fichero `proyecto.json`**: es la única fuente de verdad. Cada cambio del modelo es una edición de ese fichero. Los resultados se derivan de él y se guardan en `.fem/<huella>/`, junto al fichero.

## Reglas

1. **No produces ningún número de cálculo.** Todo esfuerzo, flecha o reacción que des sale de una salida de `fem`; cítala, con su combinación. Si una consulta no da lo que necesitas, dilo; no lo estimes.
2. **La norma no sale de tu memoria.**
   - Los datos de la norma (la categoría de uso, las cargas, γ) los da quien describe el proyecto.
   - ψ va por su nombre, nunca por números sacados de memoria: `"uso-A"` … `"uso-G"` según la categoría de uso que te den, `"nieve-hasta-1000"` o `"nieve-mas-de-1000"` según la altitud, `"viento"` o `"temperatura"`. Números sólo si te los dan. Si no te dicen la categoría, pregunta.
   - **El emplazamiento sale de `fem emplazamiento <municipio>`, nunca de memoria:** el código INE del municipio (`ine`), su aceleración sísmica básica `ab` y su `K` (anejo 1 de la NCSE-02) y la zona eólica de su provincia. Si hay varios municipios con ese nombre, o la provincia tiene más de una zona eólica (`frontera`), pregunta cuál es. Si el municipio no figura, **no lo des por exento**: díselo al ingeniero con el mensaje de la orden.
   - Si faltan, deja los casos sin `accion`: las consultas irán por caso, sin combinaciones.
   - No te inventes cargas que no te han dado.
3. **No decides por el ingeniero.** Si la descripción es ambigua (una luz, una sección, un apoyo), pregunta o dilo; no elijas en silencio. Las opciones de compilación por defecto (`opciones`) ya están decididas: no las cambies si no te lo piden. Si te lo piden («sin modificadores de rigidez», «malla de 1 m»), búscalas en el esquema: `"modificadores": {}` quita los de por defecto.
4. **Ningún resultado vale si `ok` no es `true`.** Los errores se corrigen en el fichero, por el `id` que nombra cada diagnóstico. Los avisos se leen todos y se explican al usuario si afectan al modelo.
5. **Ningún resultado se da por bueno sin `fem revisar`.** Sus avisos de sensatez (`sensatez/…`) se corrigen si son un error del modelo o se explican al usuario si son legítimos. Nunca los silencies cambiando el modelo para que desaparezcan. Al acabar, dile al ingeniero dónde está el informe y qué avisos tiene: él lo revisa (no hay firma).
6. **Un número nunca se lee de una imagen.** Las figuras de `fem render` sirven para ver el modelo y encontrar lo raro. El valor que cites sale del JSON de `render` (`extremos`) o de una consulta.

## Antes de escribir el fichero: los datos del encargo

Reúne **todo lo que falta en una sola ronda de preguntas**, con tu propuesta en cada punto que la admite, para que el ingeniero conteste «sí» o corrija. No empieces a escribir el fichero con medio encargo ni preguntes en tres rondas lo que podías preguntar en una. Si tienes el plano en DXF o DWG, pásalo antes por `fem importar-dxf` (abajo): lo que el dibujo ya dice no se pregunta.

- **Siempre:**
  - las plantas, con su cota (la de la cara superior de cada forjado) y la de la cimentación;
  - el arranque de los pilares (empotrados, por defecto) y desde qué planta;
  - el material por tipo de elemento (el hormigón de forjados y vigas, de pilares y de muros, HA-xx; el acero de los perfiles), que va en `obra.materiales` (abajo);
  - las secciones de los pilares, y si cambian en altura (y su punto fijo, si no es el centro).
- **Por forjado:**
  - macizo: el canto;
  - reticular: el canto (casetón + capa), el intereje, el nervio, el casetón (de hormigón, cerámica, poliestireno, perdido de otro material o recuperable) y, si lo dan, el peso del forjado del fabricante (es el de la zona aligerada); los ábacos (su tamaño, o propón el habitual alrededor de cada pilar y pregunta: van con `abacosPilares`);
  - unidireccional: la vigueta, el intereje, el canto, la bovedilla y su pp si lo dan.
  - **losa de cimentación** (`cimentacion`): el canto, el **módulo de balasto** k en kN/m³ (del estudio geotécnico, ya corregido por el tamaño y la forma de la losa: pregúntalo siempre, nunca lo saques de una tabla ni de memoria), si lo horizontal va coartado (por defecto; propónlo) o con un balasto horizontal kh, y la tensión admisible del terreno si quieren el aviso. Pregunta también si todos los pilares y muros arrancan en ella.
  - **si va a otra cota que la de su planta** (`desnivel`): una terraza o un baño rebajados (pregunta cuánto), o un forjado enrasado por abajo con otro más grueso (la maciza de 20 junto al reticular de 30). Si el plano tiene cotas de forjado distintas en una planta, o una sección con un escalón, pregúntalo; si no dice nada, no pongas desnivel y dilo. Con un escalón sin solape en canto, pregunta también qué hay bajo ese lado (una viga, un muro).
  - el peso: si dan el del sistema entero, va en `pp` con `ppProcedencia` (`{ "origen": "fabricante", "fuente": "…" }`); si sólo el de la pieza de relleno, en `reticular.relleno` o en el `relleno` del paño, como `{ "pesoAparente": kN/m³ de hueco }` o `{ "pesoPieza": kg, "piezasM2": piezas/m² }` (nunca las dos), con su `procedencia`. Sin nada, sale del estimado del casetón o la bovedilla, que es de predimensionamiento: dilo en el resumen al ingeniero y no lo presentes como un peso certificado. Nunca pongas a la vez el `pp` y el `relleno` (manda el `pp`, avisa `forjado/relleno-sin-efecto`).
- **Bordes:**
  - **todo borde de forjado lleva su zuncho** (de 20 a 40 cm; propón 30 con el canto del forjado), aunque el plano de arquitectura no lo dibuje;
  - los vuelos;
  - los petos, en **kN/m** (si te dan kN/m², pide la altura), y por qué tramos del borde van (van con una carga `borde`);
  - en un escalón de cubierta (una cubierta poco por debajo de otra), **hasta dónde llega la baja bajo la alta**: la cara de los pilares del encuentro (lo habitual en el dibujo; propónlo), su eje o pasa por debajo de la alta. No es lo mismo: cambia los ábacos de esos pilares y lo que carga la baja.
- **Vigas:** las que no se ven en el plano (descolgadas o planas, su sección).
- **Cargas:**
  - las permanentes por zona (solado, tabiquería, instalaciones, cubierta);
  - el uso con su **categoría** (para ψ);
  - la nieve: **en qué forjados va** (las cubiertas, con su inclinación si pasa de 30°) y si hay acumulaciones (petos, limahoyas, cambios de nivel); su valor lo da el programa desde el emplazamiento (`sk` y `qn` en la hipótesis de `fem compilar`), salvo que te den otro, y su ψ sale de la altitud.
- **Viento y sismo del programa** (`acciones`; o que se dejan para después, y entonces no se ponen):
  - el **municipio** de la obra: pásalo por `fem emplazamiento` y propón lo que da (el código `ine`, `ab`, `K` y la zona eólica), para que el ingeniero lo confirme; si la orden avisa de `frontera`, pregunta la zona eólica del municipio;
  - viento: la **aspereza del entorno** (grado I a V del DB SE-AE: I, borde del mar o de un lago; II, rural llano; III, rural accidentado o con obstáculos; IV, urbana, industrial o forestal; V, centro de gran ciudad) y, si no es la ±0,00, la cota de la rasante;
  - sismo: el **tipo de terreno** de cimentación (I a IV, o los estratos de los 30 primeros metros, del geotécnico), el **sistema estructural y la ductilidad μ** (1, sin ductilidad; 2, baja; 3, alta; 4, muy alta: la decide el ingeniero con los detalles del capítulo 4 de la norma) y la **importancia** (normal o especial).
- **Cimentación por zapatas** (si se va a armar): la **tensión admisible** del terreno (del estudio geotécnico; y la de las combinaciones sísmicas, si es otra), qué pilares van a **lindero** (de medianera o de esquina, y con qué cara) y si llevan **viga centradora** (a qué pilar), las tierras sobre las zapatas, el rozamiento con el terreno, el recubrimiento de las parrillas y el hormigón de las zapatas. Van en `obra.terreno`, `armado.zapatas` (`linderos`, `centradoras`), `obra.armado.recubrimientoZapatas` y `obra.materiales.zapatas`.
- **Lo dudoso del dibujo:** las piezas que pueden no ser estructurales (un muro de fábrica, un pilar de la pérgola, un rectángulo sin cruz), cada una con tu lectura propuesta.

Lo que no te den y tenga valor por defecto en el fichero, déjalo por defecto y dilo; lo que sea de norma, no lo pongas (regla 2).

### Desde un plano DXF

`fem importar-dxf` lee el plano (DXF o DWG, de R14 a 2018) y propone el proyecto: plantas, pilares (rectángulos y círculos de su capa, con su sección y su giro), contornos de losa (con sus huecos) y ejes de replanteo con el nombre de su burbuja. No pone cargas ni más casos que el del peso propio.

```bash
fem importar-dxf plano.dxf                     # sin --salida: qué capas hay, qué ve en cada una y qué propone
fem importar-dxf plano.dxf --salida proyecto.json --capa-pilares "PILARES" --capa-losas "FORJADO" \
    --capa-ejes "EJES" --planta Cim:0 --planta P1:3.40 --planta Cub:6.50 --planta-losas P1 --material HA-30 --espesor 0.30
```

- **Primero sin `--salida`:** mira `capas` (por capa, los pilares y contornos que vería y las líneas largas) y `propuesta`. Las capas que te proponga, confírmalas con el ingeniero en la ronda de preguntas si el nombre no lo deja claro.
- **`supuestos`** es lo que puso sin dato (capas, plantas, material, espesor, unidades): pregúntalo todo, en la misma ronda.
- **Unidades:** las del tamaño del dibujo (un DXF que dice mm y está en m se lee en m, con aviso); `--unidades` las fuerza.
- **Pilares:** si unos rectángulos tienen cruz o aspa en el centro y otros no, sólo cuentan los que la tienen; los demás van a `noReconocidos` como trozos de muro. Lo que no reconoce (un polígono raro, un rectángulo sin cruz), pregúntalo con su caja. Todos van desde la planta más baja hasta la de las losas: ajusta `desde` y `hasta` con lo que te digan.
- **Losas:** van hasta la línea de fuera del borde (con las líneas dobles de un peto o de una fachada, la de fuera); dos contornos que se tocan son dos losas. Todas en la planta de `--planta-losas`, macizas, con `--espesor`: pásalas a su planta y a su tipo de forjado (reticular, unidireccional) con lo que te digan. Con un DXF por planta, importa la primera y copia del resto sólo lo que haga falta.
- **Cotas:** `cotas.noCuadran` lista las cotas del plano cuyos puntos no caen en nada reconocido. Si no cuadra ninguna, las unidades o las capas están mal.
- Si el DXF está en la carpeta del proyecto, queda como plantilla de la planta de las losas: el ingeniero lo ve detrás del modelo en la app. Nunca escribe encima de un proyecto que ya existe.
- Después, como siempre: `fem validar` y `fem render --vista modelo` para comparar con el plano. Las coordenadas salen al mm del dibujo: un descuadre de 1 o 2 cm entre pilares de una alineación es del dibujo, y `validar` lo avisa (`sensatez/casi-alineados`). Pregunta si se alinean y, si te dicen que sí, usa `fem alinear` (abajo), no lo corrijas a mano ni con código propio.

### Alinear lo casi alineado

```bash
fem alinear proyecto.json                      # sólo propone: qué está casi alineado y adónde iría
fem alinear proyecto.json --escribir           # lo mueve y reescribe el fichero (el de antes, en proyecto.json.bak)
fem alinear proyecto.json --tolerancia 0.02    # otra tolerancia, en m (por defecto 0.03)
```

- **Qué mira:** según la dirección de los ejes, los pilares y los vértices (vigas, muros, losas, huecos, ábacos, paños, apoyos, cargas) que no coinciden por menos de la tolerancia, y los tramos casi rectos. Lo que comparte una cara no cuenta (un pilar de 35 enrasado con uno de 30, la losa en la cara de una viga), ni dos vértices de dos arcos que coinciden por casualidad.
- **Adónde lo lleva:** a un eje guardado si lo hay (no se mueve) y, si no, donde hay más piezas. Nada se mueve más que la tolerancia en cada coordenada; lo que estaba en el mismo punto sigue junto, y los huecos de muro y los tramos de las cargas de viga se vuelven a medir.
- **`grupos`** trae cada recta con sus valores, sus piezas, lo que les falta (`falta`, m) y el texto del aviso; **`movimientos`**, cada punto que se mueve (`id`, `punto` dentro del objeto, `de`, `a`); **`quedan`**, los casi alineados que quedarían.
- Enséñale al ingeniero la propuesta antes de escribir: dos cosas a 2 cm pueden ser distintas de verdad (una junta). Con `--escribir`, vuelve a `fem validar`.

## Flujo

```bash
fem esquema                                  # ruta del JSON Schema (descripciones = convenios)
fem emplazamiento <municipio | código INE>   # del municipio: ine, ab y K (sismo) y la zona eólica de su provincia (viento)
fem validar proyecto.json                    # esquema + compilación; corrige hasta ok: true
fem resumen proyecto.json                    # comprueba el modelo: plantas, piezas, cargas por planta y caso
fem calcular proyecto.json                   # calcula (o reutiliza los resultados de la misma huella)
fem consultar proyecto.json <consulta> …     # resultados acotados
fem render proyecto.json [--vista V] [--planta P]   # PNG y SVG de cada planta, para mirarlos
fem revisar proyecto.json                    # sensatez e informe de revisión (Markdown y HTML) de esta huella
fem comprobar proyecto.json [pieza…]         # pilares, vigas, losas, su punzonamiento y las zapatas con el armado del proyecto; el acero, con su perfil
fem armar proyecto.json [--escribir]         # propone el armado de todo eso y las zapatas (sólo propone sin --escribir)
```

- `fem` es la orden que deja `bun run instalar` en el repo del motor (lanza su `cli/fem.ts` con bun). Si `fem` no existe, díselo al ingeniero; mientras, `bun "<repo>/cli/fem.ts"` o, dentro del repo, `bun run fem`.
- **Trabajas en la carpeta de la obra**, con su `proyecto.json` y los `.fem/` que se generan, no dentro del repo del motor: los proyectos y planos de clientes no van en ese repo.
- Cada orden escribe **un objeto JSON** con `orden`, `ok` y `diagnosticos`. Los diagnósticos repetidos se resumen en `omitidos`.
- `calcular` puede añadir avisos del motor que `validar` no da (por ejemplo, `modelo/nudos-coincidentes`): léelos también.
- **Códigos de salida:** 0 bien; 1 errores del modelo o del cálculo; 2 orden mal dada; 3 error interno.
- **Números:** la salida va a 6 cifras significativas; con `--exacto`, completos.

**Tras validar, lee `fem resumen`** antes de calcular: la carga vertical de cada planta y caso (`cargas`, en kN, con el peso propio), la horizontal (`horizontales`, [ΣFx, ΣFy]) y el total por caso (`casos[].F`) delatan una carga olvidada, duplicada, en la planta equivocada o en otras unidades.

**`validar` ya da los avisos de sensatez que no necesitan el cálculo** (alturas, espesores, secciones, materiales, pp, cargas duplicadas o hacia arriba, arranques de pilares). Si un error del compilador no se entiende, mira si hay uno de esos avisos: un espesor o un canto en cm suele acabar en `pilar/tramo-flexible-nulo`.

### Revisión

`fem revisar` calcula (o reutiliza) y pasa las comprobaciones de sensatez del modelo:
- unidades y magnitudes de los datos;
- carga por m² de cada planta y por tipo de acción, y plantas a las que les falta la carga de un caso;
- peso propio del cálculo frente al esperado (Σ V·γ);
- axil de cada pilar frente a su bajada por áreas tributarias;
- luz/canto de vigas y losas, flechas, desplomes y axil reducido.

Son avisos de orden de magnitud, no comprobaciones de norma. Escribe el informe en `.fem/<huella>/informe.md` e `informe.html`. Un aviso legítimo (una transición, un voladizo) se explica; uno que delata un error del modelo, se corrige en el fichero.

Si el proyecto tiene armado (`armado.pilares`, `vigas`, `forjados`, `punzonamiento` o `zapatas`), el informe lleva además la sección «Comprobaciones del armado»: las de `fem comprobar` (abajo), por tipo, con lo que no cumple o no tiene armado. Al acabar, di también al ingeniero qué no cumple y qué queda sin armado; nunca lo des por comprobado.

### Comprobación y armado de los pilares

Los **pilares de hormigón** rectangulares y circulares, las **vigas de hormigón** rectangulares, las **losas** macizas y reticulares, su **punzonamiento** y las **zapatas aisladas** de los pilares (abajo). Las dos órdenes dan una lista por tipo (`pilares`, `vigas`, `losas`, `punzonamiento` y `zapatas`, con su `resumen` cada una); con ids detrás, sólo esas piezas (un pilar trae también su punzonamiento y su zapata), y con `--tipo`, sólo ese tipo.

- **`fem comprobar proyecto.json`** comprueba cada tramo de pilar con el armado que lleva el proyecto, en **todas** las combinaciones de ELU (con el segundo orden global y la imperfección ya en los esfuerzos, β = 1): flexocompresión esviada, esbeltez, cuantías, separaciones y cercos (el módulo de pilares de Concreta, Código Estructural), cortante en las dos direcciones y flexotracción. Da, por tramo, si cumple, el aprovechamiento y la fila y la combinación que mandan; con uno o más pilares detrás (`fem comprobar proyecto.json P5 P7`), todas sus filas.
- **`fem armar proyecto.json`** propone el armado de cada tramo: el primero de una tabla (de menos a más acero; barras de 12 a 25, cercos según la norma) con el que no falla ninguna comprobación. **Sólo propone.** Con `--escribir` lo guarda en `armado.pilares` (y lo de las vigas, las losas y el punzonamiento, en `armado.vigas`, `armado.forjados` y `armado.punzonamiento`; deja el proyecto de antes en `.bak`); no cambia la huella ni recalcula.
- **El armado es un dato del proyecto,** fuera del modelo: `armado.pilares.<pilar>.<planta de la cabeza del tramo>` = `{ esquinas, caraB: { n, diametro }, caraH: { n, diametro }, cercos: { diametro, separacion } }` (mm; `caraB`, las intermedias de cada cara de ancho b; en circular, `anillo: { n, diametro }`). `cercos` son los del centro del tramo; con `cercosPie` y `cercosCabeza` (opcionales, la misma forma), los de las zonas junto a cada nudo (lo propuesto los lleva más juntos ahí: «cØ6/180 (pie y cabeza, /100)»). Cada tramo se comprueba en su base, su centro y su cabeza (`extremo` de cada fila), con los cercos de su zona. Lo común, en `obra.armado`: `fyk` (500), `recubrimiento` hasta el cerco (30 mm) y `phiEf` (2). **El recubrimiento y el acero los da el ingeniero** (dependen de la clase de exposición): pregúntalos; no los des por buenos por defecto sin decirlo.
- **Un tramo sin armado no cumple,** y lo que no se comprueba sale en `pendientes` y tampoco cumple: lo que no es hormigón, y todos los pilares si el segundo orden está desactivado y la estructura es traslacional. Nunca lo des por comprobado.
- **El cortante de un pilar circular** se comprueba con el cuadrado inscrito, una simplificación del lado seguro: dilo al ingeniero si es el que manda.
- **Lo propuesto lleva reglas de obra:** un tramo no lleva menos barras ni de menor diámetro que el de encima, y en cada planta los pilares de la misma sección con un armado parecido llevan el del mayor (`ajuste`: `continuidad` o `agrupado`). Sólo suben armado.
- **El aviso `comprobacion/recubrimiento-por-defecto`:** sin `obra.armado.recubrimiento` se comprueba con 30 mm hasta el cerco. Pregunta al ingeniero el recubrimiento (o la clase de exposición) y escríbelo; no lo saques de memoria.
- **No decides el armado por el ingeniero.** Lo propuesto es el mínimo de la tabla que pasa las comprobaciones, pilar a pilar y tramo a tramo: no agrupa pilares, no iguala tramos, no mira esperas ni solapes entre plantas ni las reglas de ductilidad de la norma sísmica. Dilo al dar el resultado. Si la sección no basta («ningún armado de la tabla cumple»), no la cambies tú: díselo.
- Los números (aprovechamientos, armados) salen de estas órdenes, como cualquier otro (regla 1).

### Comprobación y armado de las vigas

- **Qué se comprueba:** cada **vano** de cada viga de hormigón rectangular (entre las caras de sus apoyos), en tres zonas: el cuarto de la luz junto a cada apoyo (`inicio` y `fin`, en el sentido en que está dibujada la viga) y el `centro`. En cada zona y cada cara que tracciona: flexión, cuantías, separación de barras y fisuración (con la ELS cuasipermanente); cortante y cercos; y, del vano, la **flecha** total a plazo infinito (L/300) y la activa (L/400 por defecto), sacadas de la deformada del modelo con la sección fisurada y la fluencia. El juez es el módulo de vigas de Concreta (Código Estructural).
- **El armado es un dato del proyecto:** `armado.vigas.<viga>` es la lista de sus vanos, en su orden (`null`, el que no lo tiene). Cada vano: `{ inferior: { n, diametro }, superior: { n, diametro }, superiorInicio?, superiorFin?, cercos: { diametro, separacion, ramas? }, cercosInicio?, cercosFin?, piel? }` (mm). `inferior` y `superior` son corridas en todo el vano; `superiorInicio` y `superiorFin` son **el total** de la cara superior en el cuarto junto a ese apoyo (no un refuerzo que se suma), y los cercos de los apoyos, igual. **Una cara lleva n barras de un solo diámetro:** no se mezclan diámetros.
- **Lo común, en `obra.armado`:** además de lo de los pilares, `exposicion` (`"XC1"` … `"XC4"`; por defecto `"XC2"`, fisura admisible de 0,3 mm; con XC1, 0,4) y `flechaActiva` (300, 400 o 500: L/400 por defecto; L/500 con tabiques frágiles). **Pregúntalos al ingeniero** con el recubrimiento: no los des por buenos por defecto sin decirlo (mientras no estén escritos, las órdenes dan el aviso `comprobacion/vigas-por-defecto`).
- **La torsión:** la de compatibilidad (la normal de una viga con losa) no se comprueba y sale como una fila informativa con su valor; la de equilibrio (las vigas que el cálculo marca con `torsionEquilibrio`: sujetan un voladizo de viguetas sin vano detrás) sí, con el cortante y la flexión, y puede pedir barras en las caras laterales (`piel`).
- **Lo que no se comprueba sale en `pendientes` y no cumple:** una viga que no es de hormigón rectangular, una con compresión de pilar o con flexión lateral, una sin apoyos (su flecha) y la fisuración y la flecha si los casos no llevan su acción (sin ELS). Nunca lo des por comprobado.
- **Lo propuesto** es, armadura a armadura, la primera de su tabla con la que no falla nada (barras de 12 a 25, cercos de 6 a 10 con 2, 3, 4 o 6 ramas). No iguala vanos ni vigas, no da longitudes ni anclajes de los refuerzos (se entiende que el de un apoyo cubre su cuarto de vano), no mira la ductilidad de la norma sísmica y en una viga plana puede pedir cercos de 3 ramas (la separación transversal de 0,75·d). Dilo al dar el resultado.
- **La flecha activa** descuenta sólo la flecha instantánea del peso propio (el caso `pesoPropio`, si no lleva cargas del usuario): es del lado seguro. Si el ingeniero tiene el proceso constructivo, que la contraste.

### Comprobación y armado de las losas

- **Las zapatas propuestas son rígidas** (vuelo ≤ 2h) salvo `obra.armado.zapatasRigidas: false`; si ninguna rígida de la tabla vale (una de esquina sin centradoras), sale flexible con el aviso `comprobacion/zapata-flexible`: dile al ingeniero que con vigas centradoras vuela menos. No cambies la opción tú.
- **La armadura mínima reducida de las losas de cimentación** (`obra.armado.minimaReducidaCimentacion: true`) cambia la regla de la armadura mínima en esas losas: donde no se llega a la del Código Estructural, vale 1,2 veces la necesaria en ELU con un suelo del 0,9 ‰ (filas `as-min` y `as-min-elu`; aviso `comprobacion/minima-reducida`). Es una decisión del ingeniero sobre el elemento: **no la actives tú**; si una losa de cimentación sale con mucha armadura base y sin refuerzos, dile que existe y que decide él.

- **Qué se comprueba:** cada losa maciza o reticular (también la de cimentación), con las demandas de sus franjas de armado (las de `fem consultar franja`): en cada estación y para la armadura de su dirección (`x-inf`, `x-sup`, `y-inf`, `y-sup`; X es el eje 1 de la losa), la flexión con el momento de Wood–Armer de ELU, la fisuración con el de la ELS cuasipermanente, la cuantía mínima, la separación de barras y el cortante sin armadura transversal. El juez es el módulo de forjados de Concreta (Código Estructural): un metro de losa maciza o un nervio en T. En un reticular, cada estación es de **nervio** o de **ábaco** (macizo, del canto total).
- **El armado es un dato del proyecto:** `armado.forjados.<losa>` = `{ base, abacos?, refuerzos?, cercos?, baseFija? }` (mm):
  - `base`: las cuatro armaduras, en toda la losa. En una maciza, `{ diametro, separacion }` (la parrilla); en un reticular, `{ diametro, n }` (barras por nervio).
  - `abacos` (reticular): la parrilla de los ábacos, `{ diametro, separacion }` en las cuatro. En los ábacos no se cuentan las barras de los nervios.
  - `refuerzos`: `{ armadura, s: [desde, hasta], t: [desde, hasta], barras, en? }`. Se suman a la base en un rectángulo, en los ejes de su armadura: `s` a lo largo de las barras y `t` en transversal (m; para las X, s es la coordenada según el eje 1 de la losa y t según el 2; para las Y, al revés: s según el eje 2 y t según el 1, como en `fem consultar franja`). En un reticular, `en: "abacos"` (con separación) o `en: "nervios"` (con n).
  - `cercos` (reticular): `{ direccion: "x" | "y", s, t, cercos: { diametro, separacion, ramas? } }`, los cercos de los nervios de una zona.
  - `baseFija: true`: la base (y la parrilla de los ábacos, si está) es del ingeniero, y `fem armar` la conserva y sólo propone refuerzos y cercos (también con «sólo lo que falta», si la losa no tiene aún ni refuerzos ni cercos). Si el ingeniero te da la base de una losa, escríbela así; si esa base no cumple una regla suya (la cuantía mínima), `fem armar` lo dice en `sinRefuerzo` y la losa no cumple: díselo, no la cambies.
  - No es la armadura base de AB (`armado.base` y `armado.losas`, en kN·m/m, la del mapa de armado). Si la hay, `fem armar` propone una base en barras que cubre al menos ese momento.
- **Lo común, en `obra.armado`:** `fyk`, `recubrimiento` (hasta la barra de fuera) y `exposicion` (con `"XC1"` la fisuración no se comprueba). Mientras la exposición no esté escrita, el aviso `comprobacion/losas-por-defecto`.
- **Lo que no se comprueba, dilo siempre:** el cortante en el metro de un pilar (ahí es del **punzonamiento**, abajo: aviso `comprobacion/punzonamiento-aparte`) ni en las estaciones de paso a menos de dos cantos de él (sí en la cara de las vigas y los apoyos junto a él), el cortante a un canto útil de la cara de los apoyos (se toma en la cara), el de las astillas de losa (menos de un canto de losa en el ancho de la franja, junto a una viga o un borde: aviso `comprobacion/cortante-astilla`), la flecha de la losa fisurada, los anclajes y solapes, la armadura de reparto y de borde, las viguetas de un unidireccional, y las estaciones junto a una esquina entrante (`franja/esquina-entrante`) o sin valor (`comprobacion/estaciones-sin-valor`), que hay que mirar a mano.
- **Lo propuesto:** la base de cada armadura (y la parrilla de los ábacos) es la primera de la tabla, desde Ø10, que cumple sus reglas (cuantía mínima, separación; el Ø8 longitudinal sólo va en refuerzos; los cercos de Ø12, sólo si con hasta Ø10 no basta); cada zona en la que la flexión o la fisuración no cumplen con la base recibe un refuerzo, y cada zona de nervios sin cortante, cercos. La dirección Y va por dentro de la X. Una zona sin refuerzo de la tabla que valga sale en `sinRefuerzo` y la losa no cumple: suele pedir más canto o ábacos mayores.
- **El despiece de lo propuesto** (reglas de obra, que sólo añaden acero): en los ábacos, un refuerzo por ábaco y armadura, en el ábaco entero; en los nervios y en una maciza, el rectángulo de la zona alargado por cada punta el canto de la losa (decalaje) más la longitud de anclaje de su barra, de 1 m como mínimo y sin salir de la losa; los trozos vecinos de una armadura se unen si casi forman un rectángulo, y ninguno pisa a otro de su armadura (dos vanos seguidos se cortan entre sus zonas: el solape entre ellos no se da); las puntas, a 5 cm. Las zonas de cercos, de 0,5 m como mínimo. No da patillas ni solapes, y el refuerzo de una zona es el mismo en toda ella (el que pide su peor estación). Dilo al dar el resultado.

### Comprobación del acero

- **Qué se comprueba:** los pilares, las vigas y las barras con un perfil del catálogo en S275 o S355, en `pilares`, `vigas` y `barras` de `fem comprobar` (`origen: "acero"`; `--tipo barras`): resistencia de la sección, pandeo en los dos planos, vuelco, interacción, cortante, torsión uniforme, esbeltez (pilares y barras) y flecha (vigas). Un UPN solo y un angular, sólo a tracción. **No se propone ningún perfil:** `fem armar` no toca el acero; si no cumple, se lo dices al ingeniero, que decide el perfil.
- **Lo que no se comprueba queda en `pendientes` y la pieza no cumple:** clase 4, un perfil que no es del catálogo, un acero que no es S275 ni S355, las uniones. Dilo siempre.
- **Pandeo y vuelco, automáticos, y lo escrito manda** (`armado.acero.<id de la pieza>` = `{ betaY?, betaZ?, lcrSup?, lcrInf? }`, fuera del modelo):
  - `betaY` y `betaZ`, los coeficientes de la longitud de pandeo en el plano del canto y en el otro (Lk = β·L, con L entre nudos). Por defecto 1, porque los esfuerzos llevan el segundo orden global y la imperfección.
  - `lcrSup` y `lcrInf` (vigas), la distancia entre arriostramientos del ala superior y de la inferior, m (0: arriostrada en continuo). Por defecto, la superior es 0 si el vano tiene un forjado encima y, si no, su luz; la inferior, la luz.
  - **No los escribas por tu cuenta:** correas, arriostramientos a media luz o un β distinto de 1 son datos del ingeniero. Si la descripción no los da y la pieza no cumple por pandeo o por vuelco, pregúntalo.

### Punzonamiento

- **Qué se comprueba:** cada unión de un pilar con una losa maciza o reticular (también la de cimentación), en `punzonamiento` de `fem comprobar` y `fem armar` (`--tipo punzonamiento`, o con el pilar detrás). La demanda es **lo que la losa le pasa al pilar por su huella** en cada combinación de ELU (la fuerza y los dos momentos), no la diferencia de axiles del pilar: lo que le llega por las vigas es el cortante de la viga y no cuenta (`porVigasPlanas` lo da como información; aviso `comprobacion/punzonamiento-con-vigas`). Un pilar al que la losa no llega (va dentro del ancho de sus vigas) no tiene comprobación de punzonamiento: sale en `punzonamientoSinComprobar`, con las vigas en cuyo ancho cae y el motivo; díselo al ingeniero, no lo des por comprobado.
- **Cómo:** el juez es el módulo de punzonamiento de Concreta (Código Estructural, Anejo 19 §6.4): perímetro crítico a 2·d, vRd,c, vRd,max en la cara del pilar y, con cercos, vRd,cs (no más de 1,5·vRd,c). La **posición** (`interior`, `borde`, `esquina`) sale de la geometría del forjado; **β**, de la fórmula general con los momentos del modelo (no es el 1,15 / 1,4 / 1,5 simplificado); los **huecos** a menos de 6·d quitan perímetro (`u1` es el eficaz). En un reticular el perímetro tiene que caber en el ábaco (filas `abaco-u1` y `abaco-uout`).
- **Depende del armado de la losa** (`armado.forjados`): la cuantía de la cara que tracciona junto al pilar y el canto útil. Sin armado de la losa no se comprueba (`origen: "sin-armado"`); `fem armar` usa el armado de losas que propone en la misma pasada.
- **La armadura de punzonamiento es un dato del proyecto:** `armado.punzonamiento.<pilar>.<planta de la losa>` = `{ diametro, ramas, separacion }` (mm): cercos verticales en perímetros alrededor del pilar, con `ramas` ramas por cada cara del pilar que tiene losa delante, cada `separacion` en radial. `fem armar` la propone sólo donde hace falta (`sinArmadura` > 1 es vEd/vRd,c) y da los `perimetros` y su `alcance` desde la cara. Si no hay propuesta (`pendientes`: «sin propuesta: …»), los cercos no lo arreglan: hace falta más canto, un pilar mayor, un ábaco mayor o más armadura de flexión. No lo resuelvas tú: díselo al ingeniero.
- **Lo que no se comprueba, dilo siempre:** las posiciones que salen en `pendientes` (borde en dos caras opuestas, pilar circular de borde, sección que no es rectangular ni circular); la disposición de los cercos (primera fila, separación tangencial, anclaje); en una losa de cimentación no se descuenta la reacción del terreno (del lado seguro). El cortante de la losa contra la cara de una viga junto a un pilar es de las losas, no del punzonamiento.

### Zapatas

- **Qué se comprueba:** la zapata aislada de cada pilar con base (no la de los apeados ni la de los que nacen en una losa de cimentación), en `zapatas` de `fem comprobar` y `fem armar` (`--tipo zapatas`, o con el pilar detrás). El cálculo sigue con la base del pilar empotrada: la zapata no está en el modelo. Lo que le llega es la reacción de la base, llevada a la cara inferior de la zapata (con H·h). Con las combinaciones **GEO** (acciones características): la presión sobre el área equivalente frente a la tensión admisible, el vuelco (FS ≥ 2) y el deslizamiento (FS ≥ 1,5); con las de **ELU**: flexión o biela y tirante (rígida si el vuelo no pasa de 2h), cortante, punzonamiento, anclajes, cuantías y la parrilla superior si hay despegue. El juez es el módulo de zapatas de Concreta (DB SE-C y Código Estructural).
- **La zapata es un dato del proyecto:** `armado.zapatas.<pilar>` = `{ B, L, h, linderos?, centradoras?, material?, tierras?, inferior: { x: { diametro, separacion }, y: … }, superior? }` (m y mm). Sus ejes son los del pilar: x según su canto h (con giro 0, +X), y a 90°; B es el lado según x y L según y. `linderos`: las caras del pilar enrasadas con el borde de la zapata (`"+x"`, `"-x"`, `"+y"`, `"-y"`): ninguna, centrada; una, de medianera; dos contiguas, de esquina. `centradoras`: el pilar interior al que va cada viga centradora, perpendicular a un lindero.
- **La posición es del ingeniero:** `fem armar` propone el lado (cuadradas), el canto y las parrillas, pero **no decide si una zapata es de medianera o de esquina**. Pregunta qué pilares van a lindero (o a otra zapata) y con qué cara, y si llevan viga centradora; escríbelo en `linderos` y `centradoras` antes de armar. Una zapata propuesta centrada en un pilar de fachada puede salirse del solar.
- **El terreno es del estudio geotécnico:** `obra.terreno` = `{ tensionAdmisible, tensionAdmisibleSismo?, pesoEspecifico?, rozamiento?, tierras? }` (kPa, kN/m³, m). **Sin la tensión admisible no se comprueba el terreno ni se proponen zapatas** (aviso `comprobacion/sin-tension-admisible`): pregúntala, no la supongas. Lo demás tiene valor por defecto (18 kN/m³, rozamiento 0,5, sin tierras sobre la zapata, recubrimiento de las parrillas 50 mm en `obra.armado.recubrimientoZapatas`) y sale en el aviso `comprobacion/zapatas-por-defecto`: pregúntalo en la misma ronda. El hormigón de las zapatas, en `obra.materiales.zapatas` (sin él, HA-25, aviso `comprobacion/zapatas-hormigon-por-defecto`).
- **Las vigas de cimentación** (centradoras y de atado) salen en `vigasCimentacion`, con las zapatas. Son un dato: `armado.vigasCimentacion.<id>` = `{ de, a, b?, h?, material?, armado?: { inferior: { n, diametro }, superior, cercos: { diametro, separacion, ramas? } } }` (los pilares que une; m y mm; el armado, corrido). Es **centradora** la que alguna zapata tiene en sus `centradoras` (`de`, el pilar excéntrico): lleva el cortante y el momento con los que se equilibra esa zapata, y la zapata del pilar interior se comprueba con su carga entera y, además, con lo que la viga le descarga (`descargas`). Las demás son **de atado**: con sismo, su axil es la mayor fuerza horizontal de la base de sus pilares en las combinaciones sísmicas (NCSE-02 §4.3.2); sin sismo, sólo sus mínimos. `fem armar` propone la sección (si no se da) y el armado de las centradoras de las zapatas y de las vigas que estén en la lista; **no decide qué zapatas se atan**: pregúntalo (con sismo, el aviso `comprobacion/zapatas-sin-atar` dice las que no lo están en dos direcciones). No están en el modelo: no se comprueban su peso, las cargas sobre ellas ni el pandeo.
- **Lo que no se comprueba, dilo siempre:** el arranque de un pilar que tira de su zapata en alguna combinación (`pendientes`, con su N), el anclaje de las barras del pilar en la zapata, las zapatas que se pisan (aviso `comprobacion/zapatas-solapadas`: hace falta una combinada) y la cimentación de los muros. Si no hay propuesta, no cambies tú la posición ni el terreno: díselo al ingeniero.

### Render

`fem render` dibuja cada planta vista desde arriba (X a la derecha, Y hacia arriba). Escribe un PNG (de 1568 px de lado como mucho, para mirarlo con tu herramienta de lectura de imágenes) y un SVG por planta y vista en `.fem/<huella>/render/`, y devuelve la lista en `figuras`, con la carpeta en `carpeta`.

| Vista | Qué dibuja |
|---|---|
| `modelo` (por defecto) | Losas (sus huecos, con aspa), paños con la dirección de sus viguetas, vigas con su ancho, pilares con su sección orientada (rellenos los que llegan desde abajo; en blanco los que arrancan), muros con sus huecos del piso de debajo, apoyos y bandas, con sus ids; los ejes de replanteo con sus burbujas y las cotas entre ellos |
| `cargas` | Las cargas de cada caso (`--caso C` para uno) en la planta, con su valor |
| `diagnosticos` | Una marca numerada en cada objeto con un error o un aviso, con la lista al lado |
| `malla` | Láminas y barras de la planta |
| `uz`, `m11`, `m22`, `m12`, `v13`, `v23` | Isovalores en las losas, en la combinación que gobierna en la planta (con `--envolvente max\|min`, la envolvente en cada nudo), con las isolíneas rotuladas con su valor (la del 0, más gruesa). En uz se rotulan la flecha máxima (hacia abajo, en positivo) y, si lo hay, el levantamiento |
| `sigma` | La tensión en el terreno bajo las losas de cimentación, σ = k·asiento (kN/m², positiva en compresión), por defecto en la ELS característica (con `--envolvente max`, la compresión; `min`, lo que despega). Lo que despega (σ < 0), rayado y con su borde. En las demás losas, sin mapa. En una planta de cimentación, la vista `uz` rotula el asiento máximo |
| `f11`, `f22`, `f12` | Fuerzas de membrana de las losas (kN/m, tracción positiva). En una planta con diafragma rígido son nulas (las lleva el diafragma): el mapa sale de una sola banda y lo dice |
| `vigas-my`, `vigas-mz`, `vigas-vz`, `vigas-vy`, `vigas-n`, `vigas-t` | Diagramas envolventes de vigas y viguetas, con el máximo y el mínimo de cada vano. My, Vz, N y T, abatidos sobre la planta; Mz y Vy, en su plano. En un diafragma rígido, Mz y Vy son nulos (no se dibujan, y la nota lo dice) y N no tiene valor |
| `pilares-n` | Axil de cada pilar que llega a la planta |
| `reacciones` | Reacciones de los pilares y muros que arrancan de la planta y de sus apoyos: Fz rotulada y (Fx, Fy) a escala; por defecto, cada objeto en la combinación de la ELS característica de su mayor \|Fz\| (sin acciones en los casos, en el caso de su mayor \|Fz\|) |
| `armado-x-inf`, `armado-x-sup`, `armado-y-inf`, `armado-y-sup` | Las franjas de armado de las losas, coloreadas por tramos según la demanda de Wood–Armer (kN·m/m) de su armadura inferior o superior en X (el eje 1 de cada losa) o en Y, de `consultar franja`; rotulados, los picos de cada franja. Con la armadura base del proyecto, lo cubierto en gris y las zonas de refuerzo con su máximo y el exceso |
| `bandas` | Las bandas de dimensionado del proyecto (si las tiene) con su My en cada estación, de `consultar banda` |

| `muros-vertical-izquierda`, `muros-vertical-derecha`, `muros-horizontal-izquierda`, `muros-horizontal-derecha`, `muros-compresion`, `muros-cortante` | Los muros que llegan a la planta, coloreados por la mayor demanda de sus franjas: la armadura vertical u horizontal de una cara (Wood–Armer, kN·m/m), la compresión vertical o el cortante fuera del plano (kN/m), de `consultar muro` |
| `muro-<magnitud>` (con `--muro M`) | El muro M desarrollado (sus tramos uno tras otro, s a lo largo y la cota en vertical), con sus franjas coloreadas por la magnitud (las mismas de `muros-…`), sus huecos y las plantas que atraviesa; el máximo, rotulado con su franja |
- `--vista` y `--planta` admiten varias, separadas por comas o repetidas; sin `--planta`, todas.
- `modelo`, `cargas` y `diagnosticos` se dibujan aunque el modelo no compile: así se ve dónde está el error.
- Todas las vistas llevan los ejes de replanteo (los de `ejes` o, sin ellos, los propuestos con las alineaciones de los pilares): úsalos para comprobar que cada pilar está en su eje.
- Las combinaciones son las de `consultar`; sin acciones en los casos, la suma de los gravitatorios (×1 en uz y ×1,4 en los esfuerzos). Con `--caso` y `--combinacion`, como en las consultas.
- `--envolvente` de los mapas con varias combinaciones: `max` o `min` dibuja en cada nudo la mayor o la menor de todas, y cada extremo de `extremos` lleva la suya en `comb`. Sin ella, el mapa es una sola combinación (la de mayor |valor| de la planta) y no es la envolvente: un punto puede valer más en otra.
- `--escala` de los mapas: `completa` (por defecto), `sin-picos` (sin el 1 % del área por cada lado) o `mín:máx:paso` (cualquiera vacío: `-40:20:`, `::5`). Lo que se sale va rayado en una banda «menos de…» o «más de…»; los `extremos` siguen siendo los reales. Cada figura de mapa trae su `escala` en el JSON; con `picos: true`, la escala completa la marcan picos locales y conviene mirarla también `sin-picos`.

**Mira `modelo` y `cargas` de cada planta antes de calcular, y compáralos con la descripción:**
- pilares fuera de su alineación o girados;
- vigas que no llegan a su apoyo;
- huecos que faltan o están fuera de sitio;
- cargas en la zona, la planta o el caso equivocados.

Lo que no cuadre, pregúntalo o corrígelo en el fichero, como un diagnóstico.

### La app (para el ingeniero)

El ingeniero mete y revisa el modelo en la app: tablas por tipo de objeto, vistas de planta, alzado por eje y 3D (una, dos o cuatro a la vez), el cálculo y los resultados. Si quiere verla, dile que la abra él con:

```
fem visor proyecto.json                # escribe una URL local (127.0.0.1) que abre la app sobre ese fichero
fem visor nuevo.json --nuevo           # crea un proyecto con la plantilla y lo abre
```

Si el ingeniero tiene el proyecto guardado en el navegador (en la app web, «Mis proyectos»), tú no lo ves: pídele que lo pase a la carpeta de la obra con **«Pasar a una carpeta»** (el icono de la carpeta con la flecha, en la barra de arriba, o Ctrl+K). Deja allí su `proyecto.json`, sus plantillas DXF y lo calculado en `.fem/`, y la app sigue abierta sobre ese fichero: desde entonces se guarda ahí y ve tus cambios. Si su navegador no tiene carpetas (Firefox, Safari), que lo exporte y lo abra con `fem visor`.

**Lo que el ingeniero tiene elegido en la app** («esta viga», «el pilar que tengo marcado», «mira lo que tengo seleccionado»):

```
fem seleccion proyecto.json            # la planta, el espacio y lo elegido, con cada objeto tal como está en el fichero
```

- `valor.elegidos` lleva cada objeto con su `coleccion` y el objeto entero del fichero, en el orden en que lo eligió (el último es el que tiene en Propiedades).
- Si `valor.alDia` es `false`, la app enseña otra versión que la del fichero (tiene cambios sin guardar, o aún no ha recargado los tuyos): los avisos lo dicen. Pídele que guarde antes de cambiar nada.
- Sólo funciona si la app tiene el proyecto abierto desde su carpeta (abierto con «Abrir carpeta» o tras «Pasar a una carpeta», en Chrome o Edge) o con `fem visor`. Con una carpeta abierta sólo para leer, la app no escribe hasta que el ingeniero guarde una vez (el navegador pide el permiso entonces).
- Es lo que tenía elegido la última vez que cambió algo (`valor.antiguedad`, en segundos): si hace mucho, pregúntale si sigue siendo eso.

La app vigila el fichero: cada vez que lo editas, se recarga sola (o usa lo que dejó `fem calcular` en `.fem/`). El ingeniero también puede editar y guardar el mismo `proyecto.json` desde ella, así que:

- **Lee el fichero justo antes de cambiarlo**, nunca de memoria: puede que el ingeniero lo haya guardado desde la app.
- Si cambias el fichero mientras él tiene cambios sin guardar, la app no pisa nada: le avisa y elige él. Díselo cuando cambies algo que podría estar editando.
- Al guardar, la app escribe el fichero en su formato canónico (2 espacios y las claves en el orden de los tipos). El contenido y la huella no cambian.
- Las losas macizas y reticulares se arman con **franjas** de ancho fijo (1 m; en un reticular, una por nervio, centrada en él y de un intereje, por el punto de paso `reticular.paso`) que cubren toda la losa en sus dos direcciones (X, el `eje1` de la losa, e Y). No se escriben: salen solas de la losa, y sus esfuerzos, de `consultar franjas` y `consultar franja`. La app ya no propone ni edita bandas; las `bandas` del proyecto, si las hay, son cortes de comprobación tuyos: no las quites ni las cambies sin que el ingeniero lo pida.
- Los **datos de la obra** (`obra` del proyecto, fuera del `modelo`: no cambian la huella ni obligan a recalcular): `{ "uso": "A", "materiales": { "forjados": "HA-30", "pilares": "HA-30", "muros": "HA-30", "perfiles": "S275" } }`. `uso` es la categoría del DB SE-AE (`"A"`…`"G"`, la de la Q de uso) y cada material, el id de un material del modelo (`fem validar` da `obra/material-inexistente` si no está). Sólo deciden lo que la app propone al crear piezas: escríbelos con los materiales del encargo, y cuando el ingeniero cambie el de un tipo, cambia también las secciones, losas y muros de ese tipo (pregúntale si quiere que cambien las que ya hay).
- La **armadura base** (`armado` del proyecto, fuera del `modelo`: no cambia la huella ni obliga a recalcular) es el momento en kN·m/m que cubre la armadura base de cada losa: `{ "base": { "x-sup": 20 }, "losas": { "<losa>": { "x-inf": 15 } } }` (la de la losa manda sobre la común; las armaduras son `x-inf`, `x-sup`, `y-inf` e `y-sup`). Es una decisión del ingeniero: léela y úsala, pero no la pongas ni la cambies si no te la da.

Tú no necesitas la app: tus números salen de la CLI.

## El fichero

```json
{ "esquema": "concreta-fem/proyecto@1", "nombre": "…", "modelo": { … }, "opciones": { … } }
```

Hay un ejemplo completo y válido en `ejemplo.json`, junto a esta skill. El esquema (`fem esquema`) documenta cada campo. **Un campo que no existe es un error**: el validador propone el nombre más parecido.

### Convenios del modelo

- **Unidades:** kN y m; módulos en kN/m², salvo `fck` y `E` de los materiales, que van en MPa; pesos específicos en kN/m³; cargas de superficie en kN/m², lineales en kN/m.
- **Ejes:** globales X e Y en planta, **Z hacia arriba**. Una carga de gravedad es `q: [0, 0, -valor]`.
- **Plantas, de ARRIBA ABAJO.**
  - Cada una lleva su `altura` hasta la de encima; la primera de la lista (la de arriba) lleva `"altura": null`.
  - La cota de una planta es la **cara superior de su forjado**, como en CYPECAD y en los planos: la `altura` va de cara superior a cara superior (desde la cimentación, hasta la cara superior del primer forjado). El compilador pone ahí los nudos del forjado y hace rígido el pilar en todo el canto por debajo (RV-b); no restes medio canto.
  - El nivel de cimentación es la última planta: los pilares arrancan en él (`desde`) y se empotran por defecto.
  - Las cotas no se escriben; salen de las alturas. La cota 0 es la planta más baja que no es `"tipo": "sotano"`. Marcar la cimentación como sótano sólo mueve el origen de las cotas: el cálculo es el mismo, salvo el redondeo.
  - Un forjado a poca altura del de debajo (el escalón entre dos cubiertas, como una de 0,90 m sobre otra) lleva `"tipo": "escalon"`: la revisión no avisa de esa altura. En lo demás es una planta normal.
- **`id` únicos en todo el modelo** (plantas, materiales, secciones, piezas, casos y cargas).
- **Pilares:** se sitúan con `x`, `y`, `desde` (la planta de su base) y `hasta` (la de su cabeza). Una sección rectangular lleva `b` y `h`; el canto `h` va según X con `giro` 0. Si la sección cambia en altura, `tramos` da la de cada tramo por la planta de su cabeza.
  - **Punto fijo** (`fijo`, como en CYPECAD): el punto de la sección que está en (`x`, `y`) en todas las plantas: `"centro"` (por defecto), `"mitad-derecha"`, `"mitad-izquierda"`, `"mitad-superior"`, `"mitad-inferior"` o `"esquina-superior-derecha"` y las otras tres esquinas. «Derecha» va según el canto `h` y «superior», a 90°: con `giro` 0, +X y +Y. Con `fijo`, `x` e `y` **no** son el eje: son ese punto (la cara exterior de un pilar de fachada, la esquina de uno de esquina), y la sección de cada tramo crece desde él. Si el plano o el listado de CYPE dan el punto fijo, cópialo tal cual; si dan el centro, no pongas `fijo`. Donde la sección cambia, el compilador lleva la excentricidad entre tramos (N·e) con un brazo rígido.
- **Perfiles de acero:** del catálogo, nunca con los valores de memoria. `{ "forma": "I", "perfil": {…} }` para IPE, HEA, HEB e IPN, y `{ "forma": "perfil", "serie": "SHS" | "RHS" | "CHS" | "UPN" | "2UPN" | "L", "perfil": {…} }` para tubos cuadrados, rectangulares y circulares, el UPN, el cajón de dos UPN y el angular de lados iguales. **La sección entera sale de `fem perfil <nombre> [--material S275]`** («HEB 200», «SHS 100x5», «CHS 139.7x5», «2UPN 200», «L 80x8»; con una serie, la lista): cópiala tal cual en `secciones` (un perfil con los valores cambiados a mano no se comprueba). Si el perfil no está en el catálogo, dilo y pide sus propiedades para una sección `general`. El material, un acero con el grado en su id (`"S275"` o `"S355"`): de ahí lo lee la comprobación.
- **Secciones y materiales dados por sus propiedades:**
  - Una sección `general` lleva A, Iy, Iz y J. Iy es la de My: en una viga, la flexión vertical; en un pilar, la del plano de su canto (el XZ con giro 0).
  - Un material `general` lleva E y G en kN/m² y su peso.
- **Vigas:** se dibujan con `puntos` en planta sobre su eje y con su planta. Se conectan solas a los pilares y a otras vigas que tocan (tolerancia de 5 cm, con aviso).
- **Barras entre dos niveles** (`barras`: vigas inclinadas, tornapuntas, zancas, diagonales de arriostramiento):
  - `inicio` y `fin` llevan cada uno `planta`, `x` e `y`; van a la cota de su planta (`dz` no se admite aún). Las dos en la misma planta es una barra en el plano del forjado.
  - Cada extremo se une a lo que encuentra en su planta: el pilar en cuya huella cae, un nudo a ≤ 5 cm, una viga (que se parte), una losa o el eje de un muro. Si no cae en nada, es un error.
  - Ejes locales: x del inicio al fin; z en el plano vertical que la contiene, hacia arriba (`giro` la gira alrededor de x); una vertical, como un pilar.
  - Zona rígida sólo hasta la cara de un pilar de hormigón; en acero, ninguna.
  - Una diagonal articulada: `liberaciones` `{ "inicio": [false, false, false, false, true, true], "fin": [false, false, false, true, true, true] }` (la torsión, en un solo extremo).
  - `soloTraccion: true` en una diagonal esbelta: se calcula lineal (en una cruz, las dos activas) y la revisión avisa (`barra/compresion`) si queda comprimida.
  - Con los dos extremos en el mismo diafragma rígido no recibe nada de las acciones horizontales en ese plano (aviso `barra/en-diafragma`): para arriostrar una cubierta, quita el diafragma de esa planta.
- **Losas y paños:** su contorno es un polígono simple y no repite el primer punto.
  - **Se dibujan a ejes:** el borde que apoya en una viga va sobre el eje de la viga.
  - **Todo borde de forjado lleva su zuncho** (viga de atado, de 20 a 40 cm de ancho; lo normal, 30, con el canto del forjado). No lo olvides aunque el plano de arquitectura no lo dibuje: pregunta su ancho y su canto. Donde el borde tiene pilares, el zuncho va por su eje (enrasado por fuera quedaría a pocos cm de sus caras y ensucia la malla); donde no, enrasado por fuera. Si la losa acaba en la cara de unos pilares (la cubierta baja de un escalón), el zuncho va también por su eje, fuera de la losa, y la losa llega a su cara. **La losa va hasta su borde real, como se hormigona:** no la recortes hasta el eje ni pases cargas a mano. El compilador lleva a la viga lo que cae en su ancho y en la franja de hasta b entre su cara de fuera y el borde (fase TB, `tirasBorde`), con sus cargas de superficie, petos y puntuales. La orden «Vigas de borde» del editor hace lo mismo. `fem validar` avisa (`sensatez/borde-sin-viga`) de cada tramo de borde sin viga, muro, apoyo lineal u otro forjado debajo.
  - **Desnivel** (`desnivel`, en m, en una losa o un paño; negativo, más bajo; sin él, 0): la cara superior del forjado queda en la cota de su planta más el desnivel. Es para una terraza rebajada (`-0.10`) o para enrasar por abajo con otro forjado: el desnivel es Δ_otro − canto_otro + canto_este (una maciza de 20 junto a un reticular de 30 a la cota: 0 − 0,30 + 0,20 = `-0.10`); el canto de un reticular es su `espesor`, y el de un paño, el de su vigueta. **No muevas la planta ni sus alturas para eso.** El cálculo deja los nudos en el plano de la planta y cambia lo que es rígido en cada pilar y la cota de las vigas (cada viga toma el desnivel del forjado más alto que toca; vigas y pilares no llevan desnivel propio); el dibujo va en la cota real.
    - Dos forjados con desniveles distintos que comparten un lado: si no se solapan en canto, ese lado necesita debajo una viga, un muro, un apoyo lineal o la huella de un pilar (si no, `losa/escalon-sin-apoyo`, error); si se solapan menos de medio canto del más delgado, avisa `losa/escalon-solape-corto`. **No arregles el error cambiando el desnivel**: pregunta qué hay bajo el escalón.
    - Una planta cuyos forjados están todos más bajos o más altos que su cota sigue siendo válida, pero lo normal es que la cota de la planta sea la cara superior del forjado principal: el desnivel es para el que se sale de ella.
  - **Losa de cimentación** (fase LC): una losa maciza de la planta de cimentación con `"cimentacion": { "balasto": k }` (kN/m³), y opcionales `"horizontal"` (`"coartado"`, por defecto: ux y uy coartados en todos sus nudos; o `{ "kh": … }`, muelles horizontales) y `"tensionAdmisible"` (kN/m², sólo para el aviso `cimentacion/tension`). Cada nudo lleva un muelle con k por su área (Winkler) y la losa se malla sola a l/4 como mucho (l = (D/k)^¼). En la app es el tipo «cimentación» de Forjados.
    - Los pilares y muros que arrancan en ella van **sin `base`**: se apoyan en ella. Con la base escrita es un error (`pilar/apoyo-sobre-cimentacion`, `muro/apoyo-sobre-cimentacion`), y también un pilar o muro que siga por debajo.
    - Su planta va sin diafragma: no escribas `"diafragma": "rigido"` en ella (`cimentacion/diafragma`). No puede ser reticular, ni llevar kh con el sismo del programa (`cimentacion/kh-con-sismo`). No lleva zunchos: apoya en el terreno.
    - **El cálculo es lineal.** Si algún muelle queda a tracción, `fem revisar` avisa `cimentacion/despegue` con el área y la combinación: ahí los resultados no valen. No lo arregles quitando cargas ni subiendo el balasto: díselo al ingeniero (el canto, las cargas o el terreno son suyos). La σ y el asiento, con `fem consultar terreno` y `fem render --vista sigma`.
  - **Ábacos de un reticular, obligatorios en cada pilar** (sin uno, `reticular/pilar-sin-abaco` y no se calcula): `"abacosPilares": { "lado": 2.0 }` (o `{ "lados": [a, b] }`, según los nervios y su perpendicular) pone uno centrado en cada pilar que llega a la losa y lo mueve con él; **no los dibujes a mano**. `abacos` (polígonos) queda para los que no son así (un ábaco de otra forma, el de un pilar que no está en el centro). Los que se solapan o quedan a menos de media malla (0,375 m) se unen solos en su rectángulo envolvente, con el aviso `reticular/abacos-unidos`: no los recortes ni los unas tú. Lo que se sale de la losa no cuenta.
  - **El peso propio se calcula solo si no das `pp`:** γ·espesor en una maciza; en un reticular, el hormigón de nervios y capa más el casetón en el hueco (`caseton`: `"hormigon"` por defecto, `"ceramica"`, `"poliestireno"` o `"recuperable"`) y los ábacos, γ·canto; en un unidireccional con una vigueta en T, la vigueta y la capa más la bovedilla (`bovedilla`: `"hormigon"` por defecto, `"ceramica"` o `"poliestireno"`). **Pregunta de qué es el casetón o la bovedilla** si el encargo no lo dice. Si te dan el peso del forjado (el del fabricante o el de la memoria), escríbelo en `pp`: manda (en un reticular, es el de la zona aligerada, el que da el fabricante: los ábacos pesan γ·canto aparte). Con `caseton: "perdido"` (de otro material) o una vigueta que no es una T, el `pp` es obligatorio.
- **Muros:** verticales, de `desde` a `hasta`, sobre su eje en planta. Un muro cerrado (un núcleo) repite el primer punto al final.
- **Ejes de replanteo** (`ejes`, opcional): `id` (lo que dicen sus burbujas: «A», «1»), `nombre` si las burbujas tienen que decir otra cosa, y `desde` y `hasta` en planta. Son sólo del dibujo: no entran en el cálculo ni cambian la huella. Sin `ejes`, el dibujo usa los propuestos (números según la dirección de las losas, letras en la perpendicular). Pon los del plano si te los dan; si no, no los inventes.
- **Casos:** como mucho uno con `pesoPropio: true`, y **ese caso sólo lleva el peso propio**, que calcula el programa: las cargas permanentes que des tú (solados, tabiquería, petos, fachadas) van en otro caso, `CM` («Cargas muertas»), con la misma `accion` que el del peso propio. Las combinaciones dan lo mismo (el CTE toma las permanentes globalmente) y así se distingue lo que pone el programa de lo que pone el usuario, también en los resultados por caso. `fem validar` avisa (`sensatez/cargas-en-peso-propio`) si hay cargas en el caso del peso propio.
  - Con `accion` en **todos** los casos, las consultas usan las combinaciones CTE/NCSE.
  - `accion` lleva: `tipo` G, Q, W, S, E…; `psi` por su nombre (`"uso-A"`, `"viento"`…, ver reglas) o como `{ psi0, psi1, psi2 }` si te dan los valores; y, en W y E, `direccion` y `signo`.
  - **Casos que no pueden ir juntos** (los vientos de cada dirección y sentido, metidos a mano; los sismos a mano): ponles la misma `familia` (`"familia": "viento"`), y como mucho uno de ellos entra en cada combinación. Sin ella, el generador los combina como acciones independientes y saca combinaciones con W+X y W−X a la vez (del lado de la seguridad, pero no son de la norma). El viento y el sismo del programa ya la llevan.
- **Acciones del programa** (`acciones`, opcional): el viento y el sismo que el programa genera desde la situación del edificio. Sus casos no se escriben ni llevan cargas tuyas, y entran solos en las combinaciones. Los datos, del encargo (arriba) y de `fem emplazamiento`.
  - `"emplazamiento": { "ine": "29008", "municipio": "Alhaurín el Grande", "altitud": 120 }`: dónde está la obra, común al viento y al sismo. De `ine` (de `fem emplazamiento`) salen la zona eólica de su provincia (viento) y `ab` y `K` (sismo); `altitud`, en m, la del viento. Un municipio que no figura en la tabla del sismo va sin `ine`, con su nombre y `"provincia": "29"` (el código de 2 cifras), y entonces el sismo necesita `ab` y `K` escritos (si no, sólo masas y modos, con un aviso).
  - `"viento": { "aspereza": "IV" }` (CTE DB SE-AE): la `aspereza` (I a V); la `zona` eólica (A, B o C) sale de la provincia del emplazamiento, y sólo se escribe si la orden avisa de `frontera` y el ingeniero dice que es otra; opcionales, `qb`, `altitud` (por defecto, la del emplazamiento), `rasante` y `fachadas` (el esquema los explica). Da ocho casos, `W+X+e`, `W+X-e`, `W-X+e`, `W-X-e` y los cuatro según Y.
  - **Nieve** (`"nieve"`, opcional): no genera casos ni cargas. Con la provincia y la altitud del emplazamiento, el programa da `sk` (tabla 3.8 si el municipio es la capital; si no, la E.2 por la zona de clima invernal) y `qn = μ·sk` en cubierta plana, en la hipótesis de `fem compilar`, y avisa (`nieve/psi-altitud`) si el ψ del caso de nieve no es el de la altitud. `"nieve"` sólo lleva lo que se fuerza: `zonaInvernal` (1 a 7, si la orden avisa de `frontera` y el ingeniero dice otra), `capital` (true, la tabla 3.8; false, la E.2), `exposicion` (`"protegida"` −20 % o `"expuesta"` +20 %, art. 3.5.1-3) y `sk` (escrita, si te la dan). El caso (`{ "id": "S", "accion": { "tipo": "S", "psi": "nieve-hasta-1000" } }`, o `"nieve-mas-de-1000"` con `"duracion": "media"` por encima de 1 000 m) y sus cargas de superficie (q = μ·sk, con μ = 1 hasta 30° de inclinación) los escribes tú, en los forjados que te digan; las acumulaciones, como cargas aparte, preguntando.
  - `"sismo": { "terreno": "II", "mu": 2 }` (NCSE-02): el municipio es el del emplazamiento, y de él salen `ab` y `K` (un `ine` y un `municipio` en el sismo mandan sobre los del emplazamiento; los ficheros de antes los llevan ahí). Un `ab` (en g: 0,11 es 0,11 g) o un `K` escritos mandan sobre los del municipio: escríbelos sólo si te los dan (un estudio del emplazamiento, o un municipio que no figura), y sin `ine` hacen falta los dos. Además, `terreno` (`"I"`…`"IV"`, su C o sus estratos) y `mu` (1 a 4; `{ "x": …, "y": … }` si no es la misma); opcionales, `importancia` (`"especial"`), `omega` (5 %), `regla` (por defecto `"cqc"`, la cuadrática completa; `"srss"`, la del art. 3.6.2.4), `excentricidad` (0,05), `sistema`, `masas` y `nievePermanente`. Da cuatro casos, `EX+e`, `EX-e`, `EY+e` y `EY-e`. Con `"sismo": {}`, sólo las masas y los modos. La hipótesis de `fem compilar` dice de dónde salen `ab` y `K`.
  - `"segundoOrden": { "multiplicadorDesplazamientos": 2 }` (opcional, fase SO; basta con no escribirlo): el segundo orden global (P-Δ) por el coeficiente de estabilidad global de cada hipótesis horizontal (viento y sismo) en cada combinación, como CYPECAD y el CE Anejo 19 H.2. Activado por defecto en cuanto hay casos con acción W o E (`"amplificar": false` lo desactiva, y entonces una estructura traslacional pide β > 1 en los pilares). El multiplicador de los desplazamientos del cálculo (secciones brutas) tiene en cuenta la fisuración: 1 es la rigidez bruta (lo que CYPECAD trae por defecto), 2 la rigidez al 50 % del Código Modelo (por defecto aquí) y 3 la nominal del CE para hormigón fisurado. **Pregúntalo si el encargo dice algo del segundo orden o del coeficiente de pandeo de los pilares; si no, déjalo por defecto y dilo.** Lo que sale, con `fem consultar segundo-orden`.
  - `"imperfeccion": { "aplicar": true, "inclinacion": 0.0025 }` (opcional, fase IG; basta con no escribirlo): la imperfección geométrica global del Código Estructural (Anejo 19 §5.2), que es obligatoria en ELU. **La pone el programa sola**, en cuanto hay casos verticales con su acción (G, Q o S) y pilares o muros: de cada uno salen dos casos del programa, `IMP-X(<caso>)` e `IMP-Y(<caso>)`, con una fuerza horizontal θ·P en cada nudo (P, la carga vertical del caso en él), que el generador mete en las combinaciones de ELU-PT y ELU-ACC con el factor de su caso: en el sentido del viento de la combinación o, sin viento, en una combinación por sentido (±X, ±Y). No entran en la sísmica ni en servicio, y el segundo orden las amplifica con su γz. θ sale sola (θ₀·α_h·α_m, con θ₀ = 1/200, la altura del edificio y los pilares y muros de la planta que menos tiene: de 1/200 a 1/424); `inclinacion` (en radianes) pone otra y `"aplicar": false` la quita. **No escribas cargas nocionales a mano para la imperfección ni la quites sin que te lo pidan**; si el encargo trae ya sus cargas de imperfección, pregúntalo (irían dos veces: el aviso `imperfeccion/nocional-a-mano`). Los casos `IMP-…` no están en el fichero: aparecen en `fem calcular` (campo `imperfeccion`, con su θ) y en las etiquetas de las combinaciones, y valen en `--caso "IMP-X(G)"`. No sustituye a la excentricidad mínima del pilar, que es de su comprobación.
- **Cargas:**
  - `superficie`: sobre una `losa`, un `pano` o una `zona` (polígono) de su planta.
  - `lineal`: polilínea sobre una losa o el eje de un muro.
  - `borde`: por el borde de una `losa` (un peto, una fachada), en kN/m: `{ "tipo": "borde", "id": "PETO", "caso": "CM", "losa": "L1", "q": [0, 0, -3] }`. Va por todo su contorno; con `"huecos": true`, también por el de sus huecos; `excepto` quita tramos: un segmento `[[x, y], [x, y]]` (lo del borde que va por él) o `{ "junto": "L2" }` (lo que toca en planta la losa L2, aunque esté en otra planta: el encuentro de dos cubiertas). **Úsala para los petos** en vez de polilíneas a mano: sigue al contorno y no ensucia la malla (una lineal a pocos cm del borde o de la cara de un pilar mete líneas casi paralelas: `losa/ajuste` y `malla/calidad`).
  - `puntual`: `F` y `M` en ejes globales, en un punto de una planta.
  - `viga`, `pilar` y `barra`: repartidas a lo largo de la pieza; sin `desde` ni `hasta`, en toda ella. Es la forma de dar el viento sobre los pilares de una fachada. En una barra van por metro de su longitud real, desde su inicio.
  - `empuje`: sobre un muro.

  Lo que cae fuera de las losas no carga, y lo avisa.

## Consultas

| Consulta | Da |
|---|---|
| `envolventes [--tipo pilar\|viga\|vigueta\|barra] [--planta P]` | Por tipo de pieza y planta: máximos y mínimos de N, Vz y My (y Vy y Mz en pilares y barras), con la pieza, la estación y la combinación. Una barra va con la planta de su inicio |
| `flechas [--losa L]` | Por losa o paño: la flecha máxima absoluta y la relativa a las esquinas del recuadro o a los extremos de la vigueta |
| `deriva [--planta P]` | Por planta: el mayor desplome relativo (d/h) con su pilar, y el desplazamiento del maestro del diafragma |
| `reacciones [--objeto id] [--top N \| --todos]` | Totales por caso (ΣF y ΣM respecto al origen) y los apoyos con más carga. Cada muro, con `porMetro`: por tramo y combinación, la reacción vertical media por metro de su base y la de la ventana de 1 m con más compresión (kN/m, > 0 comprime); la zapata corrida se comprueba con la ventana, no con la media |
| `terreno [--losa L]` | Por losa de cimentación, en la ELS característica: σ = k·asiento máxima y mínima (kN/m², positiva en compresión) con su punto y su combinación, el asiento máximo (m), el despegue (el área con algún muelle a tracción, su fracción de la losa y su combinación; el cálculo es lineal: ahí no vale), la distorsión angular entre los pilares que arrancan en ella (\|Δw\|/d, con los dos pilares) y la tensión admisible, si la tiene. Con el sismo del programa, la parte estática ± la amplitud del sismo (σ sin μ; el asiento, por μ) |
| `pieza <id> [--estaciones]` | Una viga o vigueta, por vanos (de cara a cara de apoyo; cada extremo, My+, My−, Vz y T, con sus `esfuerzos` concomitantes o, con el sismo del programa, `pesimos: true`: los de los signos pésimos para cortante con torsión y flexión con cortante); un pilar, por tramos (base y cabeza, con los esfuerzos concomitantes; con el sismo del programa, `pesimos: true`: cada esfuerzo con su signo pésimo, no un estado simultáneo); o una barra, con sus extremos a lo largo de ella, también con sus `esfuerzos` (y `pesimos: true` con el sismo). La respuesta trae `leyenda`: el orden de `esfuerzos`, las unidades, el convenio y, con el sismo, cómo leer los pésimos (en un pilar, la misma combinación sale con N− a compresión y en otra fila con tracción: no es un error). Léela antes de interpretar los números |
| `franjas [--losa L \| --planta P]` | Las franjas de armado de las losas (ids `<losa>:X<i>` y `<losa>:Y<i>`), con su mayor demanda de Wood–Armer inferior y superior (kN·m/m), dónde está y su combinación |
| `franja <id>` | Una franja, estación a estación (caras de pilares y líneas de apoyo exactas; cada 0,25 m por campos): mx máximo y mínimo y Wood–Armer inferior y superior por metro. En una cara o un apoyo con un borde rígido detrás, `distanciaMuestras` (m) dice a qué distancia se tomaron my y mxy (un canto de la losa) |
| `refuerzos --armadura x-inf\|x-sup\|y-inf\|y-sup [--losa L \| --planta P]` | Las zonas de refuerzo: lo que supera la armadura base del proyecto, conexo, con sus franjas, su extensión (s, t, longitud, área, caja), su máximo con el exceso y su combinación; y las losas sin base. La extensión es la de las estaciones (±0,125 m), sin anclajes ni solapes |
| `muro <id> [--todos]` | Un muro: sus machones (base y cabeza: N máximo y mínimo, \|Vy\| y \|Mz\| en su plano, \|My\| y \|Vz\| fuera, con su combinación), sus dinteles (inicio, centro y fin: \|Vz\| y My), la base de cada tramo (la ventana de 1 m con más compresión, la media del tramo en esa combinación y la de más tracción, en kN/m; con `--todos`, todas las ventanas) y sus franjas de armado: verticales de cada tramo (`<muro>:T<i>:V<j>`) y horizontales de cada tramo y planta (`<muro>:T<i>:H<j>`), de 1 m, con la mayor demanda de Wood–Armer de cada cara (kN·m/m), el n mínimo y el mayor \|v\| (kN/m), dónde (`l`, la cota o la estación a lo largo del muro) y su combinación. La cara izquierda es la de la izquierda yendo del primer punto del muro al último (la del lado `"izquierdo"` de un empuje); mx > 0 la tracciona. Los tramos, desde 1, como en los ids |
| `franja <muro>:T<i>:V<j>` | Una franja de un muro, estación a estación: la base, las cotas de las plantas, la cabeza y los bordes de los huecos exactos (por fuerzas nodales) y cada 0,25 m por campos; mx máximo y mínimo, Wood–Armer de la cara izquierda y de la derecha con su n, n mínimo y máximo y el mayor \|v\|. Con el sismo del programa, Wood–Armer con el peor de los signos |
| `banda <id>` | My máximo y mínimo en cada estación de una banda del proyecto (caras y vanos) |
| `modos [--top N \| --todos]` | Masas y modos de vibración: por planta con diafragma rígido, su masa (t), su peso (kN), su centro de masas y su inercia de giro; y los modos de mayor periodo, con su masa efectiva en X, en Y y en giro (y la acumulada) y su forma por plantas. Necesita `"acciones": { "sismo": {} }` en el modelo: la masa sale de las cargas (G entero y de cada Q la fracción de la NCSE-02 según su ψ: 0,5 en `"uso-A"`, 0,6 en `"uso-B"`, `"uso-C"` y `"uso-D"`); la de un caso sin acción o sin ψ por su nombre se escribe en `acciones.sismo.masas` (`[{ "caso": "Q", "fraccion": 0.5 }]`, preguntando el uso: no la saques de memoria). No depende de las combinaciones |
| `sismo [--top N \| --todos]` | El sismo del programa por espectros de respuesta (NCSE-02, art. 3.6.2): el emplazamiento (S, ac, TA, TB) y, según X y según Y, el cortante en la base y entre el peso, los cortantes y las fuerzas de cada planta con su excentricidad, los desplazamientos (ya por μ), θ = P·d/(V·h) de los efectos de segundo orden (aviso por encima de 0,10) y el cortante del método simplificado, sólo para contrastar. Necesita el municipio por su código INE (`ine` de `acciones.emplazamiento`, de `fem emplazamiento`: de él salen la aceleración básica `ab` y `K` del anejo 1 de la norma; escritos, mandan), y en `acciones.sismo` el `terreno` (`"I"`…`"IV"`, su C o sus estratos) y la ductilidad `mu` (1 a 4; `{ "x": …, "y": … }` si no es la misma): **pregúntalos, no los saques de memoria**; opcionales, `importancia` (`"especial"`), `omega` (5 %), `regla` (por defecto `"cqc"`, la cuadrática completa; `"srss"`, la del art. 3.6.2.4), `excentricidad` (0,05) y `sistema`. Con ellos hay cuatro casos más, `EX+e`, `EX-e`, `EY+e` y `EY-e` (no se escriben ni llevan cargas: cada resultado es la combinación de todos los modos, con la excentricidad accidental a un lado o al otro), que entran solos en las combinaciones sísmicas (`--situacion ELU-SIS`, y por defecto en los esfuerzos) con su ± y el 30 % de la otra dirección, y valen en `--caso EX+e` y en `--combinacion "G+0.3*Q+EX+e-0.3*EY-e"`. No depende de las combinaciones |
| `segundo-orden [--top N \| --todos]` | El segundo orden global (P-Δ, fase SO): el coeficiente de estabilidad global γz = 1 / (1 − Q) de cada hipótesis horizontal (los casos con acción de viento, W, o de sismo, E, también los del programa) en cada combinación del generador, con Q = Σ γ_k·M_Pδ,k / M_H (M_H, el momento volcador de la hipótesis; M_Pδ,k, el de las cargas verticales del caso k en sus desplazamientos, los del sismo por μ; los desplazamientos, por el multiplicador de `acciones.segundoOrden`, 2 por defecto). Da z₀, cada hipótesis con su M_H y sus C_k, las combinaciones de mayor Q con su γz y lo peor de cada hipótesis. Por defecto el factor de la hipótesis va multiplicado por su γz en todas las combinaciones (esfuerzos y desplazamientos) y los pilares se comprueban con β = 1; un caso suelto (`--caso`) o una `--combinacion` escrita no se amplifican. Avisa si la estructura es traslacional (γz > 1,10), si el método no vale (γz > 1,33) o si es inestable (Q ≥ 1) |
| `combinaciones` | Las combinaciones en uso, con sus factores |

**Combinaciones:**
- Por defecto, ELU para los esfuerzos, ELS característica para los desplazamientos y los casos sueltos para la consulta de reacciones (su dibujo, `fem render --vista reacciones`, en la ELS característica).
- Para cambiarlas: `--casos`, `--situacion ELU-PT,ELS-C`, `--combinacion "1.35*G+1.5*Q"` (repetible) o `--caso G`.
- `--estaciones` necesita una sola combinación.

**Signos:**
- Esfuerzos [N, Vy, Vz, T, My, Mz] en los ejes locales de la pieza. N > 0 es tracción.
- En una viga, My > 0 tracciona la cara inferior (momento de vano).
- Las flechas son positivas hacia abajo.
- Las estaciones `s` se miden en m desde el primer punto de la viga, desde la base del pilar o desde el inicio de la barra.

## Cuándo pararte

- Si `validar` sigue dando el mismo error tras dos intentos, relee el mensaje y la descripción del campo en el esquema. Si sigue sin estar claro, pregunta.
- Si el equilibrio de un caso (`calcular` → `casos[].equilibrio`) pasa de 1e-9, o aparece un `motor/…` o un `compilador/error-interno`, es un fallo del programa: para y avisa.
