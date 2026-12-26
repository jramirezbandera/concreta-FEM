# Fase MD: la madera

2026-12-23. **Plan con las decisiones principales tomadas (§3).** Lo pide el usuario: hay cinco cubiertas de madera calculadas y contrastadas (`sombra-encargo.md`), y Concreta ya tiene los módulos de vigas y pilares de madera. No hay nada hecho todavía.

## 1. Lo que hay

### 1.1 El cálculo

- **El motor ya calcula estas estructuras.** Las 1 094 barras de las cinco cubiertas dan los esfuerzos del listado, al redondeo.
- **Falta en el modelo:**
  - **No hay material madera.** Hoy se escribe como `general`, con E, G y peso a mano, y todo lo que se comprueba lo deja «sin comprobar».
  - **Una barra no se puede apoyar en otra barra ni acabar a media altura.** Sus extremos van a un pilar, un nudo, una viga, una losa o un muro de una planta (`barra/extremo-sin-apoyo`, `barra/dz-no-admitido`). Un par con nudillo, un pendolón o una correa sobre un par no se pueden meter en la app. Es lo que más separa las cinco cubiertas del programa.
- **Lo que ya sirve:**
  - los paños de viguetas, horizontales o con pendiente (LI5): un forjado de viguetas de madera o una parhilera con sus pares son eso, con otra sección;
  - la clase de duración de cada combinación (`duracion` en el generador, tabla 2.2 del DB SE-M);
  - la situación de incendio en el generador (`incendio: true`, G + ψ1·Q sin acción accidental), que hoy no usa nadie.

### 1.2 Los módulos de Concreta (commit `ab594239`, el de la copia)

| Fichero | Qué da | Para aquí |
|---|---|---|
| `timberGrades.ts` | Las clases C, D y GLh, kmod, kdef, kh, γM y la carbonización | Se copia y se usa tal cual |
| `timberBeams.ts` | Una viga de un vano desde sus cargas: ELU, flechas con fluencia e incendio | No recibe esfuerzos: sirve de contraste |
| `timberColumns.ts` | Un pilar con N, V y un momento en un eje, con incendio | `calcKc` y `calcLambdaRel`; el resto, de contraste |
| `timberFrameMember.ts` | Una barra con N, M y V de una combinación (su módulo 2D) | Lo más parecido, pero en un solo plano |

**Ninguno hace la flexión en los dos ejes ni la torsión,** y en una cubierta la hay: una hilera, una lima o un durmiente trabajan de lado. Medido (§2), el módulo de barra se queda más de un 5 % corto en 156 de las 595 barras; en la peor da un 0,2 % donde hay un 54,2.

### 1.3 La norma

Leído en el DB SE-M de 20 de diciembre de 2019:

- **γM:** 1,30 la maciza y 1,25 la laminada; **1,0 en situaciones extraordinarias**.
- **kmod:** tabla 2.4, por clase de servicio y por la acción más corta de la combinación. El sismo es instantáneo (1,10), el viento y la nieve por debajo de 1 000 m, de corta (0,90), y el uso, de media (0,80).
- **kcr = 0,67** en las dos.
- **Fluencia (7.1):** δdif = δini·ψ2·kdef, con kdef 0,60, 0,80 y 2,00 según la clase de servicio.
- **Segundo orden y estabilidad (5.1):** con los módulos del 5 % (E0,k). En la laminada son 0,81 del medio y en la C24, 0,67. El multiplicador 2 de los desplazamientos que ya usa el programa (SO) lo cubre.
- **Par y nudillo (tabla G.1, fila 6):** la longitud de pandeo del par en su plano es **0,8 veces el par entero** si s1 < 0,7·s, y el par entero si no. El modo es antimétrico: el nudillo se mueve con los pares y no los sujeta. Tomar cada trozo entre nudos con β = 1, como en las cubiertas calculadas, queda corto.

## 2. Lo medido

`validacion/sombra/madera/medir_plan.ts` (`out_plan.txt`): las cubiertas 01, 02 y 04, 595 barras, con los esfuerzos del motor y las combinaciones persistentes. La base es la que reproduce el listado: β = 1 entre nudos y sin vuelco.

| Qué cambia | 01 | 02 | 04 |
|---|---|---|---|
| Barras que no cumplen, con la base | 0 | 0 | 12 |
| Con las tablas EN (las de Concreta) en vez de las del anejo E | 0 | 0 | 12 |
| Con el vuelco entre nudos | 0 | 0 | 12 |
| **Con la tabla G.1 en los pares partidos** | 0 | 0 | **33** |
| **En incendio R30, a cuatro caras** | **50** | **90** | **180** |

- **Las tablas de resistencia casi no cambian el resultado.** Donde manda el cortante de la laminada, el aprovechamiento baja hasta un 15 % con las EN (fv,k 3,5 en vez de 2,7).
- **El nudillo sí:** en la 04, algún par sube hasta 1,7 veces. La medida toma como par toda pieza inclinada partida por otra, así que cuenta alguno que quizá no lo sea; y si el tablero o las limas sujetan el conjunto de lado, el modo antimétrico no se da.
- **El incendio manda en todo lo pequeño.** Un cabio de 100 × 70 no tiene sección a los 30 minutos con las cuatro caras expuestas. A tres caras, o protegido, es otra cosa: por eso hace falta decirlo pieza a pieza.

## 3. Decisiones

**Confirmadas por el usuario el 2026-12-23 MD-a, MD-c, MD-d, MD-f, MD-g, MD-i y MD-k,** y el orden (MD1 con el incendio, y luego lo demás). Las otras (MD-b, MD-e, MD-h, MD-j y MD-l) son de Claude, por confirmar.

- **MD-a, los valores del material: los de Concreta** (EN 338:2016 y EN 14080:2013), con la clase como dato («GL24h», «C24»). Es lo que declara hoy el marcado CE. El anejo E del DB trae los de la edición anterior: cambian sobre todo el cortante de la laminada (3,5 frente a 2,7) y su módulo (E0,k 9,6 frente a 9,4 GPa). El informe dirá qué tabla lleva.
- **MD-b, las fórmulas: código propio en los dos ejes,** con el catálogo y las funciones de Concreta. Donde sólo hay un plano tiene que dar lo de `timberFrameMember.ts`.
- **MD-c, el sismo con γM = 1,0,** como situación extraordinaria (tabla 2.3). Las cubiertas calculadas usan 1,25 y 1,30: del lado seguro, pero no es lo que dice el DB.
- **MD-d, el pandeo: β = 1 entre nudos, salvo el par con nudillo,** que va con la tabla G.1. El programa lo reconoce y lo dice, y se puede escribir otra longitud, como en el acero. Fuera del plano, entre nudos.
- **MD-e, el vuelco:** arriostrado el canto de arriba si lleva un forjado o un tablero encima; si no, la luz entre apoyos, con 2·h más por la carga en el borde (tabla 6.2).
- **MD-f, el incendio, desde el primer tramo y con el tratamiento común a todos los materiales** (`incendio.md`): opcional, con la R escrita en Datos de la obra, y aparte del «cumple» de la estructura. Las caras expuestas, por defecto tres si la pieza tiene un forjado encima y cuatro si no.
- **MD-g, la clase de servicio:** 1 por defecto en la obra, y otra por pieza (un porche, 2; a la intemperie, 3).
- **MD-h, las flechas:** los tres criterios del DB SE 4.3.3, integridad (L/300, L/400 o L/500 según la tabiquería), confort (L/350) y apariencia (L/300), con la fluencia y la deformada del modelo.
- **MD-i, las uniones de los extremos: articuladas** al crear una viga o una barra de madera (hoy nacen empotradas). Un extremo empotrado se admite y se avisa: hay que resolverlo con un herraje.
- **MD-j, los modificadores de rigidez del hormigón no van con la madera:** ni el axil ×2 de los pilares ni la torsión ×0,1.
- **MD-k, una planta con sólo forjados de madera no es un diafragma rígido por defecto.** Un entablado no lo es sin más; un tablero clavado y calculado, sí, y entonces se marca a mano. Sin él hacen falta arriostramientos: si faltan, el motor da el mecanismo.
- **MD-l, el alcance:** sección rectangular, maciza o laminada. **Fuera,** y dicho en el informe: las uniones, la compresión perpendicular en apoyos y ensambles, el rollizo, las piezas de canto variable o curvas, los paneles contralaminados y la vibración de forjados.

## 4. Los tramos

1. **MD1, el material y las comprobaciones.** Material `madera` con su clase, en vigas, pilares, barras y viguetas. ELU en los dos ejes con torsión, flechas e incendio, en `fem comprobar`, el informe y la skill.
2. **MD2, los forjados y las cubiertas de viguetas.** Las viguetas de un paño, comprobadas (hoy no se comprueba ninguna), su peso con el tablero y MD-k. Con esto salen los forjados de madera y las parhileras.
3. **MD3, las cubiertas de barras.** Una barra que apoya en otra y la parte, y extremos a media altura (`dz`). Con esto se pueden meter el par y nudillo, el pendolón y las correas. Lleva cambios en el compilador, en el dibujo de planta, alzado y 3D, y en la herramienta Barra.
4. **MD4, la app.** La madera en los gestores de materiales y secciones, y la ficha de cada pieza en Comprobación, con la sección, la que queda tras el incendio y el aprovechamiento en planta, alzado y 3D.
5. **MD5, la sombra.** Las cinco cubiertas, metidas en el programa como un proyecto. El ejemplo de la app ya está hecho: una casa de dos plantas (`scripts/ejemplos/madera.ts`).

**El orden:** MD1 va primero porque todo lo demás lo usa y porque ya tiene con qué contrastarse. MD2 y MD3 se pueden cambiar de orden.

## 5. Con qué se valida

- **Las tres cubiertas con comprobaciones** (01, 02 y 04): con los valores y los criterios de su listado (β = 1, γM de siempre, sin vuelco), las 530 barras que hoy coinciden tienen que seguir coincidiendo a ≤ 0,6 puntos.
- **Los módulos de Concreta,** en las piezas que trabajan en un solo plano: identidad.
- **Un oráculo aparte en Python** para lo que no cubre ninguno de los dos: la tabla G.1, el vuelco con flexión en los dos ejes, el incendio a tres y a cuatro caras y las flechas con fluencia.
- **MD3:** los esfuerzos de las cubiertas metidas como modelo físico, frente a los del modelo analítico de `modelo.ts`, y las reglas de siempre: equilibrio, giro y traslación, y sin barras apoyadas en barras, los mismos bits.

## 6. MD1 y el incendio de la madera, hechos (2026-12-23)

Con IN1 (`incendio.md` §7). Sin piezas de madera ni resistencias al fuego escritas, el modelo que se calcula y las comprobaciones, los de antes: las referencias congeladas no cambian.

**El material:** `{ "tipo": "madera", "clase": "GL24h" }`, en pilares, vigas, barras y viguetas. E, G y el peso salen de la clase (`src/secciones/madera.ts`, contrastado con el catálogo de Concreta).
- Sin el axil ×2 de los pilares ni la torsión ×0,1 (MD-j).
- Una planta con sólo forjados de madera, sin diafragma rígido por defecto (MD-k).
- Las viguetas de madera **apoyan** en los extremos de su recta, sin pasar momento a la viga. Como las de hormigón, empotradas de flexión, torcían la viga de borde: con cortante y torsión sumados, 1,5 a 2,1 en el edificio de prueba; apoyadas, 0,7.

**Las comprobaciones** (`src/comprobaciones/madera/`), en `fem comprobar`, el informe y Comprobación:
- flexión en los dos ejes con el axil, pandeo, vuelco, cortante, torsión y cortante con torsión (el DB no da regla: se suman);
- en las vigas, las tres flechas del DB SE 4.3.3 con la fluencia; integridad con el límite de la obra (L/400 por defecto);
- kmod por la acción de menor duración de cada combinación; γM = 1,0 con el sismo;
- lo de cada pieza (β, sujeciones frente al vuelco y clase de servicio), en `armado.madera`; la clase de servicio de la obra, en `obra.madera`.

**En la app:** el gestor de materiales, la ficha de Comprobación con la sección y lo que queda tras el incendio, los formularios de la pieza y Datos de la obra. Las vigas y barras de madera nacen articuladas, y `sensatez/madera-empotrada` avisa de lo que quede empotrado (MD-i).

**Validación:**

| Con qué | Resultado |
|---|---|
| Las tres cubiertas con su listado, 595 barras (`validacion/sombra/madera/modulo.ts`) | La comprobación que manda, igual en 522 (máx. 0,58 puntos); en 62 el listado es mayor (manda el sismo, que ahí no va) y en 11 lo es el programa |
| `timberFrameMember.ts` de Concreta, en un plano | Idéntico (1e-12) |
| Oráculo en Python (`validacion/md/oraculo_madera.py`): 240 secciones en dos ejes, 210 incendios y las flechas | 1e-12; la torsión, a 0,4 % de la serie de Saint-Venant |
| Viga biapoyada, a mano | 1e-6 en cada fila, flecha e incendio |
| Un edificio de madera girado 90° | ≤ 0,5 % |
| Referencia congelada (`congelado-md.json`) | Tres casos |

Las 11 barras en que el programa da más son ocho de la 01 con menos del 10 % y tres de la 04 (68 frente a 61 %, la peor). Son las que ya quedaban fuera con las fórmulas escritas aparte (`comprobar.ts`); no están explicadas.

**Decisiones de Claude al hacerlo, por confirmar:**
- **MD1-a:** las viguetas apoyadas en los extremos, y continuas donde siguen en el paño de al lado.
- **MD1-b:** cortante y torsión, sumados.
- **MD1-c:** kh no se aplica a la tracción de la laminada ni de la maciza (del lado seguro; el listado sí lo hace).
- **MD1-d:** el vuelco se comprueba también con λrel,m ≤ 0,75, con kcrit = 1.

**Lo que no hace todavía:**
- las viguetas (hechas después: §7);
- la tabla G.1 del par con nudillo y la flecha de las barras (hechas después: §8);
- el despiece y la sombra (MD5).

## 7. MD2, las viguetas de los forjados (2026-12-23)

Las viguetas de madera de un paño ya se comprueban (`src/comprobaciones/viguetas.ts`), también a incendio. El cálculo no cambia, ni lo que se comprueba de las demás piezas: en la referencia congelada sólo se añaden ellas.

**Cómo sale:** se comprueban todas las viguetas y todos sus vanos, y se da **un resultado por forjado**. Cada comprobación lleva la vigueta, el vano y la combinación en que es peor (`F1:v3`).
- En `fem comprobar`, `viguetas` (`--tipo viguetas`, o el id del paño).
- En la app, una fila de la pestaña Vigas. La planta y el 3D las pintan del color de su clase, y un clic en ellas elige el forjado.
- En el informe, con las vigas.

**Qué se comprueba:** lo mismo que en una viga de madera, con tres diferencias:
- **el vuelco:** el tablero sujeta el borde superior en toda su longitud. El inferior, donde el momento es negativo, va con la luz del vano;
- **el incendio:** tres caras, con la superior tapada. El tablero se da por perdido y la vigueta vuelca con su luz (IN1-a). La R es la de donde está cada vigueta: con media planta en una zona de R 90, sólo las suyas la llevan;
- **la carga compartida** (ksys = 1,1, DB SE-M 2.2.1.2): sólo si se marca, porque depende de cómo sea el tablero. No cuenta en incendio.

**Los datos,** en `armado.madera.<paño>` y `armado.incendio.<paño>`, para todas las viguetas del forjado. El revestimiento de todas las de la obra, en `obra.incendio.proteccion.viguetas`.

**Validación** (`viguetas.test.ts`, `src/visor/madera.test.ts`):

| Con qué | Resultado |
|---|---|
| Un forjado sobre dos muros, a mano: flexión, cortante, tres flechas e incendio | 1e-6 |
| La misma vigueta escrita como viga suelta, con su carga | Las mismas filas, 1e-6 |
| Girado 90° | 1e-6 |
| Dos vanos seguidos, el momento negativo y su vuelco | 2 % (los muros se acortan bajo la carga) |
| La app frente a `fem comprobar` | Idéntico |

En un edificio de dos plantas con 744 viguetas tarda unos 5 s.

**A tener en cuenta:** la primera vigueta y la última de un forjado llevan también la franja hasta el borde si éste no tiene viga ni muro. En el ejemplo a mano son las que mandan, con 1,5 veces la carga de una interior.

**Decisiones de Claude, por confirmar:**
- **MD2-a:** el borde superior, sujeto por el tablero en temperatura normal y suelto en incendio.
- **MD2-b:** la carga compartida, sólo si se marca.
- **MD2-c:** un resultado por forjado, el peor de cada comprobación.
- **MD2-d:** el peso propio del forjado (`pp`) se sigue escribiendo, con las viguetas y el tablero.

**Lo que no hace:** el tablero, la carga concentrada de uso, la compresión en los apoyos y la vibración.

## 8. MD3, las cubiertas de barras (2026-12-23)

Una cubierta de par y nudillo, de pendolón o con correas ya se modela, se dibuja y se comprueba. Sirve igual para las de acero. Sin barras de estas, el modelo que se calcula no cambia ni un bit (los ejemplos y la cubierta de acero de un proyecto real de 48 035 nudos, comparados con el código de antes).

### 8.1 Barra o viga

- **Viga:** horizontal, en el plano de una planta, apoyada en pilares, muros u otras vigas. También las de una pérgola, lleven o no forjado.
- **Barra:** va entre dos alturas o descansa en otra barra.

Si se dibuja como barra lo que es una viga, la herramienta lo dice al momento y Diagnósticos lo avisa (`sensatez/barra-como-viga`). También avisa de la barra que pasa bajo un forjado: el forjado no apoya en ella.

### 8.2 El modelo

- **`dz`** en cada extremo: los metros sobre la cota de su planta (negativo, por debajo). Una cumbre no necesita una planta falsa.
- **Una barra que acaba en otra la parte ahí.** Comparten el nudo, cada una con sus uniones. Lo mismo a media altura de un pilar.
- **Dos barras que sólo se cruzan no se tocan** (una cruz de arriostramiento).
- **`descansa`:** una correa o una hilera sigue entera sobre lo que cruza. Le da su carga sin empotrarse y puede volar más allá del último apoyo. En una barra sólo a tracción no descansa.
- La geometría no se mueve: si dos piezas quedan a menos de 5 cm se unen con un brazo rígido, y se avisa por encima de 1 cm.
- **No se admite** apoyar una barra en otra que llega a una losa inclinada (`barra/apoyo-en-inclinada`).

**En el motor,** una restricción nueva, `articulacion`: el esclavo sigue los desplazamientos del maestro y gira libre salvo alrededor de su eje.

**Los giros que nadie sujeta** (`girosLibres.ts`). Con todo articulado, una cumbre o una hilera pueden rodar sobre sí mismas, y el cálculo lo daba por un mecanismo. El compilador los encuentra y los fija con un muelle que no lleva nada. Si alguna carga les da momento, o si la cubierta no está arriostrada, el mecanismo es de verdad y sale como error.

### 8.3 Las comprobaciones

- **La longitud de pandeo** sale de las piezas que llegan a cada barra, por separado en su plano y en el perpendicular (`pandeoBarras.ts`). Una pieza sujeta en los planos con los que forma 60° o menos.
- **El par con nudillo** (DB SE-M tabla G.1): el nudillo no lo sujeta en su plano. Se toma 0,8 veces el par, o el par entero si uno de sus trozos pasa de 0,7 veces su longitud.
- **La flecha** de las barras que no son un poste ni van sólo a tracción, en la vertical y con los límites de las vigas. En madera y en acero.
- Lo que se ha tomado se lee en «Hipótesis de partida». Un β escrito manda, y va con la longitud entera.

### 8.4 En la app y en el agente

- **La herramienta Barra:** en un alzado, cada clic va a su altura y engancha a las barras que ya hay, a sus medios y a lo que está en vertical o en horizontal desde el primero. En planta, con las alturas de la plantilla o la de la barra en que se hace clic.
- **En Comprobación,** las barras se eligen y se pintan del color de su aprovechamiento en la planta, el alzado y el 3D.
- **La bajada de cargas de la revisión** sigue el camino de barra en barra hasta los pilares: el total sale exacto y cada pilar, a menos del 4 % del cálculo en la cubierta de prueba.

### 8.5 Validación

| Con qué | Resultado |
|---|---|
| La articulación, frente a OpenSeesPy | `articulacion.test.ts` |
| Par y nudillo, frente a sus barras escritas una a una en el modelo analítico | Precisión de máquina |
| Las cinco cubiertas calculadas, como modelo físico frente al analítico (`validacion/md3/`) | 01 a 03, precisión de máquina; 04 y 05, ≤ 0,012 mm y ≤ 0,03 kN, porque su listado redondea los nudos a 0,3 mm de la pieza |
| Girar, trasladar, invertir y reordenar | `barrasUnidas.test.ts` |
| Los muelles de los giros libres | No trabajan, y con otra rigidez da lo mismo |
| Referencia congelada | La cubierta de par y nudillo, en `congelado-bn.json` |

En las referencias de comprobación (`congelado-ae.json`, `congelado-md.json`) sólo se añaden las filas de la flecha.

### 8.6 Decisiones de Claude, confirmadas por el usuario el 2026-12-23

- **MD3-a:** la barra que acaba en otra comparte el nudo; para apoyarla sin partir nada está `descansa`.
- **MD3-b:** lo que descansa gira libre salvo alrededor de su propio eje.
- **MD3-c:** una barra que llega a media altura de un pilar no lo sujeta frente al pandeo.
- **MD3-d:** el límite de los 60° para decir en qué plano sujeta una pieza. Es más estricto que «entre nudos» (MD-d) fuera del plano. Sólo vale si el faldón está arriostrado: `sensatez/faldon-sin-arriostrar` avisa del que no tiene ninguna diagonal en su plano, ni un forjado inclinado encima, ni las correas hasta un muro.
- **MD3-e:** en acero, el par con nudillo va con su longitud entera: el CE no trae la tabla G.1.
- **MD3-f:** la flecha de las barras, con los límites de las vigas.
- **MD3-g:** el borde inferior frente al vuelco, con la barra entera si no se escribe otra cosa.
- **MD3-h:** los giros libres se fijan solos y se dicen en los supuestos del cálculo.
- **MD3-i:** en las barras sólo a tracción no descansa nada.

### 8.7 Lo que no hace

- Repartir solas las cargas por m² entre las barras: van por metro en cada correa o en cada par.
- El viento de la cubierta (§10).
- Las uniones, los rebajes y la compresión perpendicular en los apoyos.
- Arrastrar con el ratón el extremo de una barra: se mueve la barra o se cambia en Propiedades.

## 9. MD4, el forjado encima de la viga y las viguetas articuladas (2026-12-23)

De la prueba de uso con la casa de madera: el croquis enrasaba la viga con el forjado y el 3D la dibujaba debajo, y las viguetas salían continuas, con momentos negativos en los apoyos.

### 9.1 La posición de la viga

`Viga.posicion` gana `"bajo-forjado"`: las viguetas apoyan sobre la viga.

- **Por defecto,** una viga de madera va así si todos los forjados que la tocan son de viguetas de madera y alguno apoya en ella. La que sólo tiene viguetas paralelas queda enrasada con ellas.
- **`"descolgada"`** la enrasa: las viguetas llegan de lado y cuelgan de estribos.
- **En el cálculo:** la cara superior de la viga baja el canto de las viguetas (en un forjado inclinado, medido en vertical). El pilar es rígido hasta la cara inferior de la viga: 0,32 + 0,20 m en la casa, no 0,32. La excentricidad entre el eje de la viga y el nudo no se modela.
- **En incendio,** esas vigas arden por las cuatro caras: el fuego llega a la de arriba entre las viguetas. Enrasadas, por tres.
- **«Eje de cálculo»** ya no sale en una viga de madera.

### 9.2 Las viguetas

Una vigueta de madera va **articulada en cada apoyo**, vano a vano. `continuas: true` en el forjado las hace continuas. Si a un lado del apoyo salen en voladizo, pasan de largo: si no, el voladizo sería un mecanismo.

### 9.3 El dibujo

En el sólido, la viga de madera va entera, las viguetas acaban en la cara de la que está enrasada, y un pilar que sigue por encima no se corta a la altura del forjado. Antes se cortaba y quedaban trozos en el aire.

### 9.4 Lo que cambia

En `congelado-md.json`, los aprovechamientos de los pilares y las vigas se mueven hasta 0,07 por la zona rígida, y cuatro vanos pasan de tres a cuatro caras al fuego (de 292 a 264 mm de canto a los 30 min). Ninguna pieza cambia de «cumple». En `r-distintas`, `P1-X1/1` pasa de protegida a necesitar más protección.

### 9.5 Decisiones de Claude

MD4-b, confirmada por el usuario el 2026-12-23; las otras dos, por confirmar.

- **MD4-a:** el defecto de §9.1, y las vigas paralelas a las viguetas, enrasadas.
- **MD4-b:** las cuatro caras al fuego. Entre el tablero y la viga queda abierto el canto de las viguetas. Con el hueco cerrado (zoquetes entre viguetas), tres, escrito en las caras al fuego de esa viga; un falso techo no quita una cara: va como revestimiento.
- **MD4-c:** la excentricidad, sin modelar.

## 10. Lo que falta por saber

- **La 03 y la 05 no traen comprobaciones, y ninguna lleva viento.** Una con viento sería el contraste que más falta hace: en una cubierta ligera la succión suele mandar.
- **El viento de una cubierta inclinada:** el programa sólo pone el de las fachadas. Los coeficientes de cubierta del anejo D del DB SE-AE no están. Hasta que estén, el viento de la cubierta hay que meterlo a mano, y hay que avisarlo.
