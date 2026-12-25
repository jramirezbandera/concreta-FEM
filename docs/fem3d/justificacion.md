# La justificación de cada comprobación (fase JU)

Pedido por el usuario el 2026-12-25: al pinchar una comprobación, ver los cálculos intermedios hasta el
resultado (cuánto se solicita, cuánto aguanta y por qué), no sólo su aprovechamiento. **JU1 y JU2 (§7) y
JU3 (§8), hechos el mismo día.** El cálculo y lo que se propone no cambian; de las comprobaciones, sólo lo de
JU3-1.

## 1. Lo que había

- **Los intermedios ya se calculan y se tiran.** Los módulos de Concreta los devuelven o tienen una función
  que los da: `detalleSeccionRC` (canto útil, fibra neutra, fuerzas, cortante y fisuración),
  `RCColumnDetalle` (excentricidades y segundo orden), `PunchingResult`, `IsolatedFootingResult`,
  `SteelColumnDetalle` y `DetalleVigaAcero`. Las comprobaciones propias (torsión, flexión esviada, madera,
  fábrica, muros, corridas, encepados) los tienen en variables y no los sacan.
- **Se pierden hasta los dos números básicos.** Las filas del módulo llevan la solicitación y la
  resistencia, pero `fila()` (`src/comprobaciones/vigas.ts`) y `filaComun` (`src/visor/comprobaciones.ts`)
  no las pasan. En la app sólo salen en las zapatas, y en la columna «Dónde».
- **El origen de la solicitación tampoco se ve,** aunque las consultas lo dan: el esfuerzo de cada
  hipótesis en la estación, por el factor de la combinación.

**Medido** con seis ejemplos de la app armados enteros (vivienda, viviendas pareadas, núcleo, madera, 1022 y
muestrario): 16 694 filas, de las que 7 745 son reglas de armado (cuantías, separaciones). Son 194
comprobaciones distintas, y sólo 33 llegan a mandar en alguna pieza.

**Probado** en la viga VX0 del núcleo, vano 1, apoyo del fin, sin tocar el código: la suma de las nueve
hipótesis de ELU-PT-22 da el MEd de la fila (−67,757736 kN·m, las mismas cifras), y `detalleSeccionRC`, su
MRd (80,482189 kN·m).

## 2. Las reglas

1. **La justificación no calcula por su cuenta.** Repite la comprobación con la misma función y la misma
   demanda, y saca de ella los intermedios.
2. **Si no llega al número de la fila, no se enseña.** Sale un error que lo dice, nunca una explicación
   parecida.
3. **Lo escrito se comprueba.** Cada paso guarda su fórmula como operación y no sólo como texto. Una prueba
   la evalúa con los valores de los pasos anteriores y la compara con el del módulo, en todos los ejemplos.
   Es de paso otra verificación de los módulos.
4. **Se hace al pedirla,** de una fila cada vez. Proponer y comprobar tardan lo mismo.
5. **Lo que no la tenga todavía, lo dice.**

## 3. Qué se ve

Al pinchar una fila se abre debajo, con cuatro partes:

1. **De dónde sale la solicitación:** cada hipótesis con su valor, su factor (γ, ψ y γz) y su producto, y la
   suma. Con el sismo no es una suma: la parte estática y la amplitud de los modos.
2. **Los datos:** la sección, los materiales con sus coeficientes y la armadura.
3. **La resistencia,** paso a paso: símbolo, fórmula, sustitución, valor con su unidad y artículo. Con su
   dibujo si aclara algo: el plano de agotamiento, el perímetro crítico, el área equivalente de la zapata.
4. **La comparación,** y qué limita (el acero, el hormigón, la biela).

En las reglas de armado basta una línea: el valor, el límite y de dónde sale.

Donde no hay fórmula cerrada (la flexión esviada, la fibra neutra) se enseña el resultado y su
comprobación: las deformaciones, las fuerzas y que su suma da N y M.

Además, **la hoja de la pieza** con todas sus comprobaciones desarrolladas, para leerla entera o llevarla a
PDF como anejo.

## 4. Tramos

- **JU1. En todas las piezas:** la solicitación y la resistencia en la tabla, y la solicitación por hipótesis
  en vigas y pilares.
- **JU2. Vigas de hormigón:** flexión, cortante, fisuración y flecha. Fija la forma de los pasos, el
  desplegable y la prueba de la regla 3.
- **JU3. Pilares y punzonamiento.**
- **JU4. Losas y zapatas.**
- **JU5. Lo demás:** acero, madera, muros, fábrica, zapatas combinadas y corridas, vigas de cimentación, encepados y
  escaleras.
- **JU6. La hoja de la pieza,** su PDF y `fem justificar` (también en el MCP). Hecha (§11).

## 5. Dificultades

- **Las barras de dos diámetros** (CO2-m) entran al módulo como barras equivalentes. Hay que enseñar las de
  verdad.
- **Las tablas del módulo redondean** algún valor: fcd del HA-25 es 16,7 y no 16,67 N/mm² (CO4-1). Se verá, y
  hay que decirlo.
- **Las filas con γ del sismo, tracción o flexión lateral** no salen del camino normal del módulo.
- **Los parches de la copia de Concreta** se evitan mientras el módulo ya dé el dato. En las zapatas,
  `soloTerreno` y los perímetros descartados quitan intermedios: la justificación llama sin ellos.

## 6. Decisiones

El usuario dijo «empieza por ahí» a JU1 y JU2, y se han hecho con lo recomendado.

- **JU-a.** El desarrollo, debajo de la fila (recomendado: no se pierde de vista la tabla ni el armado) o en
  una ventana aparte.
- **JU-b.** Las reglas de armado, en una línea (recomendado) o desarrolladas igual que las demás.
- **JU-c.** El orden: por tipo de pieza (el de §4, recomendado) o primero las 33 que mandan, de todos los
  tipos.

## 7. JU1 y JU2, hechos el 2026-12-25

**Lo que se ve.** En el banco de armado, la tabla lleva el valor y el límite de cada comprobación, en todas las
piezas. Un clic en una fila la despliega debajo; también en Propiedades. Lo desplegado sigue abierto al cambiar
el armado, y se rehace con lo nuevo.

- **Vigas de hormigón:** el desglose por hipótesis y el desarrollo de la flexión, el momento mínimo de los
  apoyos, el cortante y las bielas, la fisuración, las dos flechas y las reglas de armado. La flexión, con el
  dibujo de la sección agotada.
- **Pilares** (también de acero y de madera): el desglose por hipótesis. **Vigas de acero y de madera:** el
  desglose de las filas cuya combinación y estación están en su demanda.
- **Lo demás** (y en las vigas, la torsión, la flexión esviada, la tracción, la suspensión y las reglas del
  sismo): el valor y el límite, y dice que el desarrollo no está hecho.

**Cómo** (`src/comprobaciones/justificar/`, puro; pedido `justificacion` del worker):

- `expresion.ts`: la fórmula se escribe una vez, como operación. De ella salen su valor, su texto y su texto con
  números.
- `desarrollo.ts`: cada paso se evalúa con los anteriores y se compara con el valor del módulo (1e-6; 3 ‰ donde
  el módulo integra por franjas). **Si no cuadra, el pedido es el error `justificacion/no-cuadra`** y no se
  enseña nada. La regla 3 se cumple al enseñar, no sólo en la prueba.
- `solicitacion.ts`: lo de cada caso con factor 1 sale de las consultas (`Superposicion.factoresCaso`); la suma se
  compara con los esfuerzos de la demanda.
- `vigas.ts`: los desarrollos. **Una comprobación nueva de las vigas se añade ahí;** si no, sale «todavía no está
  hecho».

**Validación:**

- `src/visor/justificacion.test.ts`: todas las filas de las vigas y los pilares del núcleo, la vivienda y el
  muestrario (con viento, sismo, voladizos y barras de dos diámetros).
- `validacion/ju/justificar.ts`, con cualquier ejemplo: con el núcleo, la vivienda, el muestrario y las viviendas
  pareadas, ninguna deja de cuadrar. Cada una tarda de 1 a 4 ms.
- La comprobación de cada paso cazó un error al escribirlos: la fuerza del hormigón cuando la compresión pasa de
  la parábola.

**A tener en cuenta:**

- **JU2-1.** La fibra neutra es un dato: el módulo la busca por tanteo. Lo que se comprueba es que con ella las
  fuerzas se equilibran.
- **JU2-2.** Con hormigones de más de 50 N/mm² la fuerza del hormigón y su posición también van como datos (el
  exponente de la parábola no es 2).
- **JU2-3.** Con barras de dos diámetros, la fisuración va con las de verdad (Ø equivalente de la ec. 7.12), como
  la fila (CO2-m).
- **JU1-1.** Con el sismo del programa hay una parte estática y una amplitud, y la fila lleva el signo peor de
  cada esfuerzo (VS-o).

**No hecho:** el desglose en losas, zapatas y muros, y los bancos de Chrome.

## 8. JU3, los pilares y el punzonamiento, hecho el 2026-12-25

**Lo que se ve,** además de lo de §7:

- **Pilares de hormigón, todas sus filas:** las excentricidades (la del cálculo, la mínima, la imperfección y el
  segundo orden), la esbeltez y su límite, el agotamiento en cada eje y en flexión esviada, el aplastamiento, la
  tracción, el cortante en las dos direcciones, la torsión y las reglas de armado, también las del sismo. La
  flexión esviada, con la sección dibujada (lo que comprime y qué barras traccionan) y la tabla de sus barras.
- **Punzonamiento, todas sus filas:** el canto útil, el perímetro crítico, la carga, β con sus momentos, lo que
  aguanta el hormigón, los cercos, las bielas, las separaciones, el ábaco y la placa de los pilares de acero.
  También en las puntas de los muros. El desglose da V, Mx y My por hipótesis.

**Cómo:** `justificar/pilares.ts` y `justificar/punzonamiento.ts`. En los pilares se busca qué demanda y qué
juego de cercos dan la fila, porque una combinación con sismo trae varias. `comprobarPunzonamiento` tiene un
tercer parámetro opcional que saca sus intermedios.

**Validación:** todas las filas de los pilares y del punzonamiento del núcleo, la vivienda, el muestrario y las
viviendas pareadas. Y `justificar/justificar.test.ts`, 180 pilares y 450 uniones al azar sin ningún modelo, con
lo que en los ejemplos casi no sale: pilares circulares, tracción, torsión armada, aplastamiento, bordes, huecos,
puntas de muro y placas.

**A tener en cuenta:**

- **JU3-1, un fallo que destapó la prueba, corregido.** Un pilar con cercos de otro Ø en la cabeza o en el pie se
  comprobaba a tracción y a torsión con las barras colocadas como en la primera sección del tramo. Con otro Ø las
  barras se mueven unos milímetros. En los pilares al azar cambiaba el aprovechamiento de esas dos filas, casi
  siempre poco y alguna vez mucho, en los dos sentidos. Ninguna referencia congelada se mueve.
- **JU3-2.** El momento resistente de la flexión esviada sale de una tabla de estados de la sección. El desarrollo
  busca el plano de agotamiento por otro camino (`seccionAgotada.ts`) y enseña los dos números: la tabla queda
  hasta un 1,5 % por debajo, del lado seguro.
- **JU3-3.** En un pilar de borde o de esquina sólo cuenta en β la excentricidad que va hacia el borde. Con sismo,
  las demás cargas pueden restar, y el desarrollo dice cuánto pone cada parte.

**No hecho:** el desarrollo de los pilares de acero y de madera (JU5), la cruceta y los bancos de Chrome.

## 9. JU4, las losas y las zapatas aisladas, hecho el 2026-12-25

El cálculo y las comprobaciones no cambian.

**Lo que se ve:**

- **Losas macizas y reticulares, todas sus filas:** la sección (un metro, un nervio con su capa o un ábaco), el
  momento de dimensionado desde los tres de la losa (mx, my y mxy, con Wood y Armer), la flexión, la fisuración, el
  cortante con y sin cercos y las reglas de armado. En una losa inclinada, con su tracción. El desglose da los tres
  momentos, o el cortante, por hipótesis.
- **Zapatas aisladas, todas sus filas:** la presión con el área equivalente, el vuelco, el deslizamiento, la biela y
  el tirante o la flexión, el cortante, el punzonamiento con su perímetro crítico, el anclaje, la armadura de arriba
  y las reglas. También en un lindero y con vigas centradoras. El desglose da la carga del pilar en la base.
- **En todos los desgloses,** las hipótesis que no llegan a la centésima van juntas en una línea.

**Cómo:** `justificar/losas.ts` y `justificar/zapatas.ts`. `comprobarLosa` y `comprobarZapata` tienen una opción
`ver` que saca de qué sale cada fila; sin ella, las mismas cuentas. Una losa repite la misma comprobación en el
mismo sitio (una por sección), y se distingue por su aprovechamiento.

**Validación:** todas las filas del muestrario, la vivienda, el núcleo y las viviendas pareadas, y las zapatas de otros
tres ejemplos (`validacion/ju/justificar.ts`). `src/visor/justificacionLosas.test.ts` repite dos en cada batería, y
`justificar/losasZapatas.test.ts` lleva 260 zapatas y 90 losas al azar: linderos, centradoras oblicuas, zapatas
flexibles, despegues, cargas fuera de la zapata, losas inclinadas y la mínima reducida.

**A tener en cuenta:**

- **JU4-1, corregido.** En una medianera con el lindero según y, las barras de y van debajo: así se comprueba y así lo
  dibuja el croquis, pero el armado en 3D ponía siempre debajo las de x.
- **JU4-2.** El momento que tracciona la cara de arriba de una zapata lo suma el módulo por tiras, y el desarrollo lo
  da como un dato, con la carga, la excentricidad y el peso de los que sale.

**No hecho:** los bancos de Chrome.

## 10. JU5, lo demás, hecho el 2026-12-25

El cálculo y las comprobaciones no cambian.

**Lo que se ve,** con la misma forma que en las vigas:

- **El acero y la madera:** vigas, pilares y barras, con su clase, su pandeo, su vuelco y sus interacciones.
- **Las viguetas** de hormigón, metálicas y de madera, y **la chapa colaborante.**
- **Las filas de las vigas de hormigón que faltaban:** la tracción, la torsión, los esfuerzos de lado, la suspensión y las
  reglas de la NCSE-02.
- **Los muros:** los de hormigón, con sus franjas, sus machones y sus dinteles, y los de fábrica.
- **Toda la cimentación:** las combinadas, las corridas (con sus esquinas, sus juntas y la común), las centradoras y las
  de atado, y los encepados de micropilotes, sueltos y corridos. La ficha del micropilote de la obra lleva al encepado
  donde manda.
- **Las escaleras:** la losa, el murete, la viga del rellano y, si va unida a los forjados, lo que se lleva del sismo
  (ES4), con lo de las cargas y lo del sismo por separado.

**Cómo:** quien comprueba apunta con qué ha sacado cada fila (`src/comprobaciones/origenFila.ts`, fuera de la fila: no
cambia ningún resultado), y `justificar/` vuelve a comprobar la pieza, busca la fila y la desarrolla. Así una regla de
cuál manda no se escribe dos veces.

**Validación:** cada tipo tiene su prueba en `justificar/`, con los modelos de su fase, y
`src/visor/justificacionResto.test.ts` lo repite por el worker. `src/pruebas/justificaciones.ts` (`justificarTodas`)
exige que toda fila tenga desarrollo y acabe en su número. Con `validacion/ju/justificar.ts`, todas las de los ejemplos
de acero y de madera, los muros de tres ejemplos y las corridas del núcleo.

**JU5-1, corregido al mirarlo en la app:** en un muro, la ficha llama a las caras por su nombre (interior, de tierras) y
el worker por su lado, y al desplegar una fila decía que había cambiado. Se pide con la fila del worker
(`filaDelWorker`), y los textos del desarrollo llevan el nombre de la ficha.

**Lo que no se desglosa por hipótesis:**

- en una corrida, lo que junta un tramo entero o dos (el vuelco como sólido, las esquinas): suma ventanas, no sale de
  una sección;
- en una escalera, el momento mínimo de arriba en los apoyos, que no es el de esa sección (el desarrollo lo dice), y lo del sismo.

**No hecho:** los bancos de Chrome y el incendio, que va aparte del «cumple». Una sección a prueba tampoco lo enseña hasta que se usa.

## 11. JU6, la hoja de la pieza, hecho el 2026-12-25

El cálculo y las comprobaciones no cambian. La hoja es lo que se ve en Comprobación, en páginas A4: para revisarla con
calma, imprimirla o llevarla de anejo.

- **Qué lleva:** la pieza con su armado, su sección a escala (pilares y vigas) y si cumple; lo que queda sin comprobar;
  la tabla de sus comprobaciones; y el desarrollo de cada una, con la misma forma que en pantalla (§3), sus tablas y sus
  dibujos. Al pie, la nota del periodo de validación y la huella del modelo.
- **Dos alcances** (`filasDeHoja`, `src/visor/hojas.ts`): **con las que mandan** (por defecto), de cada clase de
  comprobación la peor, y todas las que no cumplen; o **con todas**. La clase no distingue zonas de una viga, tramos,
  machones ni dinteles de un muro. Las reglas de armado van en la tabla y sólo se desarrollan si no cumplen (JU-b).
  Un vano de viga son unas 12 páginas, o 25 con todas; un pilar, 15; un muro con huecos, 22.
- **En la app:** «Hoja en PDF», en la cabecera del banco de armado. La hace el worker (pedido `hojas`, una tarea con su
  avance) en décimas de segundo.
- **`fem justificar proyecto.json pieza…`** y la herramienta `justificar` del MCP: una o varias piezas, en la carpeta
  «hojas» junto al proyecto; `--tipo`, `--todas`, `--salida` y `--pasos`, que da el desarrollo también en la respuesta,
  para que el agente explique una pieza sin sacar nada de memoria.
- **Cómo está hecha:** `src/hojas/` (puro). `flujo.ts` escribe de arriba abajo con subíndices, parte las líneas y pasa de
  página; `hoja.ts` compone; el PDF es el de los planos, con su letra. **Un carácter que la letra no tiene es un error**,
  no un hueco: se cambia en `SIN_LETRA` («‰», «por mil»). Los textos de la app que usa también la hoja (`fmt`,
  `textoApp`) están ahora en `src/visor/textos.ts`.
- **Corregido de paso, también en la app:** el ancho de fisura se escribía sin los paréntesis de (ε_sm − ε_cm); y los
  tirantes, bielas y cercos de los dinteles de gran canto, el momento mínimo en los apoyos de las vigas y el
  deslizamiento con giro de las zapatas salían como «regla de armado», cuando dependen de los esfuerzos.
- **Validación** (`src/hojas/`): en hormigón, acero, madera, losas, punzonamiento, muros, zapatas, corridas, encepados y
  escaleras, cada paso está escrito con su valor, nada se sale de los márgenes ni se pisa y el PDF sale con los mismos
  bytes cada vez; la CLI, el pedido del worker y el botón, con sus pruebas. Mirada a mano en vigas, pilares, muros y losas.
- **No hace:** la hoja de toda una pestaña de una vez desde la app (con `fem justificar`, dando las piezas), el
  incendio, ni el dibujo de la armadura de losas, muros y zapatas.
- **JU6-a, confirmada por el usuario el mismo día:** por defecto va sólo la que manda de cada clase.
