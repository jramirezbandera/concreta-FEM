# Fase IN: el incendio, común a todos los materiales

2026-12-23. **Hechos IN1 (§7), IN2 (§8) e IN3 (§9): la madera, el hormigón y el acero.** Lo pide el usuario al ver el de la madera (`madera.md`): el incendio importa en todos los materiales, tiene que ser opcional porque a menudo lo resuelve un revestimiento, y el tratamiento tiene que ser el mismo en todo el programa aunque cada material responda a su manera.

## 1. La idea

**Una pregunta por pieza, la misma en los tres materiales: ¿hasta qué R llega sola?** Y se compara con la que se le pide.

| | Cómo se sabe hasta dónde llega | Si no llega |
|---|---|---|
| **Hormigón** (DB SI, anejo C) | Por tablas: el ancho de la pieza y la distancia de las barras a la cara | Un revestimiento (el mortero de yeso cuenta 1,8 veces como hormigón), más recubrimiento o más ancho |
| **Acero** (anejo D) | Desnudo, casi nunca pasa de nada. La tabla D.1 da el aislamiento que necesita, según su masividad y lo cargado que esté | Siempre un revestimiento: placa, mortero o pintura |
| **Madera** (anejo E) | Se quita la capa que se quema y se vuelve a comprobar lo que queda | Más escuadría o un revestimiento |

Lo común es todo lo demás: la R exigida, la combinación de incendio (G + ψ1·Q + Σψ2·Q, que el generador ya sabe hacer), la protección que se declara, cómo se enseña y qué dice el informe.

## 2. Lo que hay

- **En Concreta** (commit `ab594239`, el de la copia), un módulo de incendio entero, `src/lib/incendio`: las tablas de los anejos C y D, las protecciones y la tabla 3.1 de exigencias. Son funciones puras: se copian con el script de siempre. Ya contesta «hasta qué R llega».
- **Aquí,** la situación de incendio del generador de combinaciones, sin usar. La resistencia al fuego se dejó fuera de los datos de la obra (`datos-obra.md` §3.7) y de las comprobaciones.
- **Lo que pone de más este programa:** sabe el armado, el recubrimiento, el perfil y lo cargada que está cada pieza, así que no hay que teclear nada pieza a pieza.

## 3. Lo medido

`validacion/incendio/medir_plan.ts` (`out_plan.txt`), con las tablas de Concreta y el armado que propone el programa, 30 mm de recubrimiento y sin revestir:

| | Vivienda | Muestrario |
|---|---|---|
| Pilares | R 120 | R 120 |
| Vigas de 30 | R 90 | R 90 |
| Losa maciza de 25 | — | R 180 |
| Muros | — | R 90 y R 120 |
| **Reticular con nervios de 12** | **R 60** | **R 60** |

- **El hormigón llega solo a lo que pide casi cualquier vivienda** (R 30 la unifamiliar, R 60 la plurifamiliar de hasta 15 m). Con R 90 el que no llega es el reticular; con R 120, tampoco las vigas.
- **El acero no llega ni a R 30** en el ejemplo de siete plantas. Pide d/λp de 0,10 a 0,15 m²K/W para R 60, unos 25 a 37,5 mm de placa de yeso.
- **La madera pequeña, tampoco:** 320 de las 595 barras de las cubiertas no cumplen a R 30 con las cuatro caras expuestas.

## 4. Cómo sería

- **La exigencia, en cuatro niveles, y manda el más concreto** (el usuario: una cubierta ligera puede ser R 30 y el sótano R 120, y también cambiar dentro de una planta):
  1. la obra, en Datos de la obra («R 60»);
  2. la planta («S1, R 120»; «cubierta, R 30»): la de su forjado y la de los pilares y muros que llegan a él, porque todos dan al mismo recinto, el de debajo (DB SI 6, tabla 3.1, nota 1);
  3. **una zona dibujada en la planta,** con su nombre y su R («Garaje, R 120»): las piezas de dentro la toman solas; la que queda entre dos, la mayor, y una losa que cruza varias se mira en cada una;
  4. la pieza, para lo suelto.

  La ficha dice siempre de dónde sale la R de esa pieza. Se ve en planta, por colores. La tabla 3.1 va al lado, como ayuda; el programa no la aplica solo, porque depende del uso y de la altura de evacuación.
- **La protección,** por tipo de elemento en la obra («los perfiles, con placa de yeso») y por pieza si cambia. Tres maneras: un material de los que el DB deja calcular, el d/λp del producto, o «R 60 según ensayo».
- **Las caras expuestas,** solas: tres en una viga con forjado encima, cuatro en un pilar exento. Se cambian por pieza.
- **El resultado de cada pieza:** «llega a R 90», «necesita protección: 25 mm de placa de yeso» o «protegida según ensayo: R 60».
- **Todo fuera de la huella:** cambiarlo no recalcula.
- **Lo que no hace:** dimensionar un producto. El espesor es orientativo; vale el del marcado CE o el ensayo, y así lo dirán la ficha y el informe.

## 5. Decisiones

**Confirmadas por el usuario el 2026-12-23 IN-a, IN-b, IN-c, IN-d y IN-h.** Las demás son de Claude, por confirmar.

- **IN-a, opcional:** sin una R escrita, no se comprueba nada, y el informe lo dice en una línea.
- **IN-b, aparte de lo estructural:** la pieza que no llega sale como «necesita protección», con lo que le falta, en su columna. No cambia el «cumple» de la estructura.
- **IN-c, la protección,** por tipo de elemento y, si cambia, por pieza.
- **IN-d, el orden:** lo común y la madera primero (con MD1), luego el hormigón y después el acero.
- **IN-e:** «Proponer armado» no cambia por el incendio. Subir el recubrimiento baja el canto útil de toda la obra: lo decide el ingeniero.
- **IN-f, el acero:** con la tabla D.1. Vale para vigas, tirantes y pilares arriostrados. Los pilares de una estructura traslacional o los que pasan de R 240 quedan «sin comprobar» hasta que se haga el método general (D.2.2.1.3).
- **IN-h, la R por zonas:** se dibujan en la planta, como un sector.
- **IN-g, el μfi,** el de la pieza en la combinación de incendio, no un 0,6 fijo.

## 6. Los tramos

1. **IN1, con MD1:** la R por obra, planta, zona y pieza, la combinación de incendio, la protección, la ficha y el informe. Material: la madera.
2. **IN2, el hormigón:** pilares, vigas, losas, reticulares y muros, desde su armado. Incluye las reglas del texto (el 33 % de los negativos desde R 90, la armadura de piel con más de 50 mm de recubrimiento).
3. **IN3, el acero:** masividad de cada perfil, aislamiento necesario y espesor orientativo.

**Validación:** identidad con los módulos de Concreta, las tablas releídas del PDF del DB SI y, en la madera, el oráculo de `madera.md` §5.

## 7. IN1, hecho (2026-12-23)

Con MD1 (`madera.md` §6). **Se calcula sólo en la madera.** En hormigón y acero vale un sistema ensayado («R 60 según ensayo»); lo demás sale «sin comprobar» (el hormigón se calcula desde IN2, §8, y el acero desde IN3, §9). Las losas, los demás forjados y los muros no llevan nada, y el informe lo dice; los de viguetas de madera, sí, desde MD2 (`madera.md` §7).

- **La R** (`obra.incendio`): la de la obra, la de cada planta y las zonas dibujadas; la de una pieza, en `armado.incendio`. Manda lo más concreto. Entre dos zonas, la mayor.
- **Las zonas** se dibujan en Modelo con «Zona de incendio» (Editar): su contorno, su nombre y su R. Se cambian o se quitan en Datos de la obra, Incendio. Siguen a su planta si se renombra.
- **La combinación:** G + ψ1·Q1 + Σψ2·Qi (DB SE 4.4), sin acción accidental.
- **La madera, por la sección reducida** (DB SI, anejo E): 7 mm más lo carbonizado, a cuatro caras o a tres si hay un forjado encima, con kfi y sin γM ni kmod. El cortante no se comprueba (E.3.1(2)).
- **La protección,** por tipo en la obra y por pieza: placa de yeso A, H o F, tablero o sistema ensayado. El espesor que propone el programa es orientativo.
- **El resultado,** aparte del «cumple»: «llega sola a R 45», «protegida», «llega a R 30: necesita protección (orientativo, 25 mm…)». En `fem comprobar`, en la ficha y en el informe.

**Validación:** el oráculo de `madera.md` §6 integra la carbonización paso a paso (210 casos, con siete protecciones, a 0,02 mm), y las pruebas miran de dónde sale la R de cada pieza.

**Decisión de Claude, por confirmar, IN1-a:** el forjado de madera que sujeta una viga frente al vuelco puede fallar antes que ella (E.3.2), así que en incendio la viga se comprueba con su longitud entera; una losa o un forjado de hormigón sí la siguen sujetando. El pandeo, con las longitudes de temperatura normal.

No están: la planta coloreada por su R y la tabla 3.1 como ayuda.

## 8. IN2, hecho (2026-12-23): el hormigón

La R a la que llega cada tramo de pilar, vano de viga, losa maciza, reticular y muro, por las tablas del anejo C del DB SI y con **el armado que tiene escrito**. El armado propuesto y el «cumple» no cambian. Sin armado, «sin comprobar».

**En el código:** las tablas, copiadas de Concreta (`lib/incendio/anejoC.ts`, sin tocar); las reglas del texto, en `src/comprobaciones/incendio/hormigon.ts`; las secciones de cada pieza, en `piezasHormigon.ts`.

| Pieza | Tabla | Lo que se mira |
|---|---|---|
| Pilar | C.2 | Lado menor (o diámetro) y la media de todas las barras. Si tira en incendio, sin comprobar (C.2.2(3)) |
| Viga | C.3 | Cada zona del vano, con su armadura inferior. Tres caras con un forjado encima; si no, las cuatro (y el área ≥ 2·bmín²). En un voladizo, o con la cara de arriba al fuego, también la superior |
| Viga plana entre losas macizas | C.4 | Como losa en una dirección (C.2.3.3(4)) |
| Losa maciza | C.4 | La barra inferior de fuera. En una dirección, salvo que se escriba `relacionLuces` |
| Reticular | C.5 | El nervio. Con casetones de hormigón o cerámica y mortero por debajo, la C.4 hasta R 120 |
| Muro | C.2 | Las verticales de la cara expuesta. Las dos caras, salvo la que da al terreno |

- **La distancia al eje** es la media de las barras pesada con su área (C.1). Las dos barras de esquina de una viga estrecha pierden 10 mm.
- **El μfi** (tabla C.1) sale del momento en la combinación de incendio y del resistente de la pieza sin coeficientes de seguridad (1,15·MRd). Por debajo de 0,5 no se toma la mejora; por encima de 0,6, donde la tabla acaba, se sigue la misma pendiente. Con cargas concentradas en la viga, 0,6 como poco (C.2.1(2)).
- **Los negativos desde R 90:** la superior corrida tiene que ser el 25 % de la necesaria en los apoyos lineales y el 20 % de la que hay sobre los pilares. Si no, la pieza se queda en R 60 y se dice.
- **La protección:** el mortero de yeso (`{ "tipo": "guarnecido", "espesor": mm }`) vale 1,8 veces su espesor; en techos, hasta R 120. Las placas y los tableros sólo cuentan con su ensayo.
- **Avisos:** armadura de piel con más de 50 mm de recubrimiento, pilares de menos de 250 mm, y más del 2 % de armadura con R > 90 sin barras en las cuatro caras.
- **Los áridos** (`obra.incendio.aridos`): silíceos por defecto; con calizos, un 10 % menos en vigas, losas y forjados.

**Qué da.** En los ejemplos con recubrimiento de 30 mm, los pilares, las vigas y las losas macizas llegan solos a R 120 y los muros de 25, a R 180. El reticular de nervio 12 se queda en R 60.

**Validación:**
- las tablas C.2 a C.5, copiadas aparte del texto de la norma: en el mínimo justo cumple y con 0,1 mm menos no;
- las reglas del texto, con cuentas a mano, y el μfi de una viga biapoyada;
- pedir una R no cambia ninguna otra comprobación, y girar el edificio no cambia nada;
- referencia congelada del muestrario con un armado fijo (`validacion/incendio/congelar.ts`).

**No hace:** el espesor para compartimentar (EI), los forjados unidireccionales de hormigón, las zapatas, las barras de hormigón entre niveles, el método de la isoterma 500 ni la tracción de una parte de un muro (se mira el tramo entero).

**Decisiones de Claude, por confirmar:**
- **IN2-a:** el μfi, con 1,15·MRd en el denominador, sin tomar la mejora por debajo de 0,5 y con la pendiente seguida por encima de 0,6.
- **IN2-b:** la losa maciza, como si trabajara en una dirección, salvo que se escriba su relación de luces.
- **IN2-c:** los negativos se miran con la armadura corrida de todo el vano, no hasta el tercio: del lado seguro.
- **IN2-d:** la viga de borde y la metida en un reticular van con tres caras, aunque sea plana: del lado seguro.
- **IN2-e:** los pilares de menos de 250 mm no se rechazan, se avisa.

## 9. IN3, hecho (2026-12-23): el acero

El aislamiento que necesita cada tramo de pilar, vano de viga y barra de acero para la R que se le pide, por la **tabla D.1** del anejo D del DB SI. El cálculo y el «cumple» no cambian.

**En el código:** la tabla, copiada de Concreta (`lib/incendio/anejoD.ts`, sin tocar); la masividad y el resultado, en `src/comprobaciones/incendio/acero.ts`; las condiciones de cada pieza, en `piezasAcero.ts`.

- **La masividad** (Am/V): el perímetro expuesto entre el área, redondeada hacia arriba. Por el contorno, para pinturas y morteros; en cajón, para placas. Tres caras en una viga con un forjado que no sea de madera encima; si no, las cuatro. Las diez series del catálogo.
- **El μfi:** el mayor aprovechamiento de las comprobaciones en frío con las combinaciones de incendio (G + ψ1·Q + Σψ2·Q) y γM = 1. No cuentan la esbeltez límite ni la flecha.
- **El resultado:** «no llega ni a R 30: necesita un revestimiento, con d/λp ≥ 0,15 m²K/W en cajón (orientativo, 37,5 mm de placa de yeso F) o ≥ 0,20 siguiendo el contorno».
- **La protección que cuenta:**
  - la placa de yeso F, en cajón, con λ = 0,25 W/mK; si se escribe a qué minuto cae (`fallo`), hasta ahí;
  - un producto con su dato: `{ "tipo": "aislamiento", "dLambda": 0.15, "forma": "contorno" | "cajon", "producto"? }`;
  - un sistema ensayado, siempre.
  - La placa A o H, el tablero y el mortero de yeso no cuentan, y se avisa.

**Las condiciones de la tabla.** Si una no se da, la pieza sale «sin comprobar» y dice por qué; un ensayo vale igual.

| Pieza | Lo que pide el DB SI | Cómo se mira |
|---|---|---|
| Viga | Arriostrada frente al vuelco (D.2.1(1)) | Un forjado encima que no sea de madera, un perfil cerrado, o la distancia entre arriostramientos escrita |
| Pilar y barra comprimida | Estructura arriostrada | γz ≤ 1,10 en ELU-PT |
| | Sector de no más de una planta | Datos de la obra, Incendio, «Sectores de incendio» (`obra.incendio.sectorPorPlanta`); con una sola planta no se pregunta |
| | Longitud de pandeo de al menos 0,7 veces la altura | β ≥ 0,7 |
| Tirante | Nada más | Directo a la tabla |
| Todas | μfi < 0,70, Am/V ≤ 300 y casilla con valor | |

**IN3-1, la tabla no es monótona.** Con 50 m⁻¹ y μfi ≥ 0,60 pide 0,15 para R 90 y 0,10 para R 120. Se toma siempre el mayor de lo que piden esa R y las menores.

**Qué da.** En el ejemplo de acero de siete plantas con R 60, los pilares y las barras piden d/λp ≥ 0,10, unos 25 mm de placa F. Sus 49 vanos de viga salen sin comprobar, porque el modelo no tiene forjado que los sujete. Hay que escribir cada cuánto están arriostradas.

**Validación:**
- la tabla D.1, leída otra vez de la página de la norma, casilla a casilla (126): con lo que pide llega y con 0,001 menos no;
- la masividad, a mano y frente a la superficie de pintura del catálogo (hasta un 4 % más, por los acuerdos);
- el μfi de una viga biapoyada, a mano (0,5 %), y el de un pilar, con el módulo de Concreta llamado aparte;
- cada condición, en un edificio pequeño; pedir una R no cambia ninguna otra comprobación, y girar el edificio no cambia nada;
- referencia congelada del edificio de acero de AE (`validacion/incendio/congelarAcero.ts`).

**No hace:** el método general con la temperatura del acero (D.2.2.1(3) y D.2.3), las uniones, las viguetas de acero ni las secciones mixtas.

**Cambiar el incendio de la obra no recalcula en la app** (tampoco la clase de servicio de la madera): va con cada pedido de comprobación, como el armado. Hasta IN3 sí lo pedía, sin que el cálculo cambiara.

**Decisiones de Claude, confirmadas por el usuario el 2026-12-23:**
- **IN3-a:** el μfi, con todas las comprobaciones de resistencia y estabilidad, sin la esbeltez ni la flecha.
- **IN3-b:** una viga sin nada que la sujete de lado no va por la tabla. Un forjado de madera no la sujeta en incendio (como IN1-a).
- **IN3-c:** «arriostrada» es γz ≤ 1,10, y lo de los sectores se pregunta: no se supone.
- **IN3-d:** de los materiales genéricos sólo cuenta la placa F; pinturas y morteros, con el d/λp de su ficha.
- **IN3-e:** entre dos filas, la de arriba; con μfi < 0,40, la última columna; y lo de IN3-1.

**Con IN3, la fase IN tiene los tres materiales.** Queda lo de cada «No hace», la planta coloreada por su R y la tabla 3.1 como ayuda.

## 10. Las zonas dibujadas, editables (2026-12-25)

De la prueba de uso: una zona de incendio ya dibujada no se podía elegir, y sólo se cambiaba en Datos de la obra. El cálculo y las comprobaciones no cambian.

- **Se elige** en la planta de Modelo por su rótulo o su contorno, en el navegador («Zonas de incendio») y desde la propia herramienta, que lista las de la planta. Por dentro no: tapa media planta y no dejaría elegir los forjados.
- **Encima de una viga o un pilar gana la pieza;** otro clic en el mismo sitio pasa a la zona, y de una zona a la de al lado.
- **Una ventana y Ctrl+A no las cogen:** son para piezas, y Supr se las llevaría sin querer.
- **Propiedades** (`FichaZonaIncendio.tsx`): el nombre, la resistencia (la de varias a la vez) y «Quitar»; también Supr. Los vértices se mueven como los de un forjado.
- **`src/editor/zonasIncendio.ts`** (puro): su id de selección, `<zona>/ZI`, y las operaciones sobre `obra.incendio.zonas`.

**No hace:** Mover, Copiar, Girar y Simetría no llevan las zonas, ni se añaden vértices a una ya cerrada.

## 11. Las comprobaciones de incendio, con las demás (2026-12-25)

De la prueba de uso: en una pieza con R 90, el incendio sólo salía en un recuadro, con una línea. No estaba en la tabla de sus comprobaciones ni en la hoja en PDF, y en la madera suele ser lo que decide la sección. El cálculo y los resultados no cambian: ya se probaba todo, pero sólo se guardaba lo peor.

- **Cada comprobación de incendio es una fila más** de la tabla de la pieza, con lo que hay, lo que se pide y su combinación (`src/comprobaciones/incendio/filas.ts`):
  - la madera, las mismas que en frío con la sección que queda;
  - el hormigón, la distancia al eje, el ancho, el área con las cuatro caras al fuego y los negativos;
  - el acero, el aislamiento;
  - un sistema ensayado, su R.
- **En la madera pueden mandar** (`src/visor/incendioParte.ts`): si una va más justa que las de en frío, es la que sale en la lista, en la cabecera, en los colores de la planta y en la hoja. Si no queda sección, manda siempre. En el hormigón y el acero no compiten: el cociente de una tabla es de medidas, no de esfuerzos.
- **Una pieza que cumple y no llega a su R** sale como «Necesita protección», en ámbar, y se cuenta aparte. Sigue sin ser un «no cumple» (IN-b): **confirmado por el usuario el mismo día.**
- **Se despliegan** como las demás (`justificar/incendio.ts`): lo que se quema en esos minutos con la placa puesta, la comprobación con lo que queda y de qué hipótesis sale. Se comparan con el número de la comprobación (JU).
- **En la hoja en PDF,** la R que se pide y hasta dónde llega en la cabecera, sus filas en la tabla y el desarrollo de la que manda.
- **`fem comprobar <pieza>`** da también esas `filas` dentro de `incendio`. `cumple`, `aprovechamiento` y `manda` siguen siendo los de la estructura.

**Validación:** 6 000 secciones de hormigón al azar y 180 casos de acero (tres perfiles), donde las filas dicen lo mismo que el resultado; todas las filas del ejemplo de madera con cinco combinaciones de R y revestimiento, y las de un edificio de hormigón y otro de acero, desarrolladas hasta su número.

**No hace:** probar otra sección no enseña el incendio hasta que se usa.
