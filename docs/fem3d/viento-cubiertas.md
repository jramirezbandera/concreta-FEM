# VC: las cargas de una cubierta de barras, y su viento

> **Fecha:** 2026-12-23. **Estado:** decidido el mismo día (§6); VC1 (§7), VC2 (§8), VC3 (§9), VC4 (§10) la herramienta única (§11) y los forjados inclinados (§12), hechos.
>
> **Origen:** el usuario, el 2026-12-23: el viento de una cubierta sin diafragma no se puede repartir solo; tiene que ser seguro, cierto y cómodo, según la norma, y que se vean y se puedan revisar las cargas.

## 1. Qué dice la norma

DB SE-AE de abril de 2009, leído en la publicación oficial (artículos 3.3 y 3.5 y anejo D):

- **El viento global de un edificio de pisos** (tabla 3.5, el que ya pone el programa) sólo vale con «forjados que conectan todas las fachadas» (3.3.4-1). Sin ellos, «la acción de viento debe individualizarse en cada elemento de superficie exterior» (3.3.5-1). Es lo que decía el usuario: sin diafragma, cada carga va a la pieza en la que da.
- **Correas y demás elementos locales,** con los valores de su zona. Para la estructura se puede usar la resultante de cada plano (3.3.5-2). Los tabulados son el pésimo de varias direcciones: del lado de la seguridad (D.3-3).
- **Presión o succión:** si la tabla da dos signos, se prueban los dos (D.3-2), y no se mezclan en una misma cara (nota de la D.6).
- **Presión interior,** sólo si hay grandes huecos (3.3.5-3 y tabla 3.6). Con huecos de más del 30 % en dos lados, el edificio es una marquesina (3.3.5-1; tablas D.10 y D.11).
- **Una cubierta plana** puede ir sin su viento (3.3.4-2).
- **La nieve de un faldón:** μ = 1 hasta 30° y 0 desde 60°, y 1 si algo le impide deslizar (3.5.3-2), con sus limahoyas y sus distribuciones asimétricas (3.5.3-3 y 4).

**Lo que hay transcrito.** Las tablas D.3 y D.6 están en Concreta (`paramentos.ts`, `dosAguas.ts`, en el commit de la copia) y se han cotejado con la norma, casilla a casilla: coinciden. Hay que transcribir la D.5 (un agua), la D.7, la D.10 y la D.11.

**Dos erratas de la norma,** que se resuelven con la EN 1991-1-4 (la admite el D.3-6), con su nota:
- D.5 c), Fsup a 15° con A ≤ 1 m²: pone 2,9 sin signo; es −2,9.
- D.5 b), viento contra el alero alto: la figura dibuja las zonas F y G en el alero bajo; van en el de barlovento.

## 2. Lo que hay hoy

- `acciones.viento` da un error (`viento/planta-sin-diafragma`) si una planta que recibe viento no tiene diafragma rígido. En un forjado inclinado pone las fachadas, no los faldones.
- Las cargas por m² sólo caen en losas y paños: en una cubierta de barras hay que escribirlas barra a barra.
- La nieve del programa sólo da el valor de una cubierta plana.

## 3. Lo medido

`validacion/vc/medir.ts`, en la cubierta de par y nudillo de prueba (6 × 9 m a 33,7°, sobre 8 pilares). Aprovechamientos de las barras, y la carga más desfavorable que un pilar recibe de la cubierta en ELU (negativa: tira de él hacia arriba):

| | Pares | Correas | Peor pilar | Toda la cubierta |
|---|---|---|---|---|
| Teja, sin viento | 0,20 | 0,31 | 5,2 kN | 47,5 kN |
| Teja, viento en ciudad (zona A, aspereza IV) | 0,30 | 0,39 | 0,3 kN | 12,9 kN |
| Teja, viento en campo (zona C, aspereza II) | 0,47 | 0,54 | −6,6 kN | −28,6 kN |
| Panel, sin viento | 0,14 | 0,19 | 2,7 kN | 24,6 kN |
| Panel, viento en ciudad | 0,24 | 0,27 | −2,6 kN | −10,1 kN |
| Panel, viento en campo | 0,41 | 0,41 | −9,9 kN | −51,6 kN |
| Panel, en campo y con grandes huecos | 0,58 | 0,58 | −21,2 kN | −128,6 kN |

1. **El viento manda.** Los pares trabajan de 1,5 a 3 veces más, y la cubierta pasa de apoyarse a levantarse. Sin él, el anclaje no se ve.
2. **Las zonas bastan.** Tomar el pésimo en todo el faldón deja la barra peor casi igual (0,53 en vez de 0,47), pero casi multiplica por cuatro el levantamiento (−106,5 en vez de −28,6 kN).
3. **El segundo orden da «inestable» en falso** en 3 de las 12 variantes con viento. γz divide por el momento de vuelco de cada caso, y el de un viento que sólo tira de los faldones es casi nulo. Arreglado en VC2 (§8.4).

## 4. La propuesta

**Una pieza nueva: el cerramiento,** un faldón o una fachada que recoge cargas por m² y las pasa a las barras que lo sostienen. No da rigidez: ni reparte como un diafragma ni arriostra.

- **Se marca con un clic** en el faldón, sobre lo dibujado; el programa propone su contorno y las piezas en las que apoya.
- **El reparto es estático:** el tablero, de apoyo en apoyo, como en un paño de viguetas (C4-e), y el vuelo del alero. La suma de lo repartido es la carga, en fuerza y en momento, a 1e-9.
- **Sus cargas van por m²:** la teja por superficie real, la nieve y el uso en proyección, y el viento, perpendicular.
- **Sin piezas que lo sostengan, es un error.** Nunca se reparte a lo que no toca.

**El viento de los cerramientos:**
- Los casos salen de las tablas, por zonas: a cada pieza, lo de la zona en la que está, con su área de influencia (D.3-3 y D.4).
- Con el viento contra el alero, hasta cuatro casos por sentido (cada faldón, a presión o a succión); a lo largo de la cumbrera, uno. Todos en la familia `viento`: nunca van juntos.
- En un edificio de pisos con la cubierta de barras, los forjados siguen con el viento global de hoy, y la cubierta lleva el suyo en el mismo caso.
- **Si no hay por dónde llevar el empuje al suelo,** el cálculo da error, como ahora: es la señal de que falta arriostrar.

**Para revisarlo:**
- cada zona, dibujada en el faldón con su letra, su coeficiente y sus kN/m²;
- la cuenta, en la ficha: qb · ce · cpe = q;
- lo que le toca a cada barra, en kN/m, y la resultante de cada caso;
- el coeficiente de una cara se puede escribir a mano, y se dice en el informe.

**Lo que avisa:**
- una cubierta de barras sin cerramiento, con el viento activado: sus barras quedan «sin comprobar» frente al viento, no «cumple»;
- los pilares o apoyos de los que la cubierta tira hacia arriba, con su fuerza: hay que anclarla.

**El segundo orden,** de estos casos: la rigidez no depende de cómo sopla el viento, así que el índice de estabilidad se toma de una fuerza horizontal de referencia en esa dirección (la de la imperfección), y no del vuelco del propio caso si éste es menor.

## 5. Los tramos

- **VC1:** el cerramiento, el reparto y las cargas por m² (peso, uso y nieve, con su μ); la ficha y el dibujo.
- **VC2:** el viento a un agua y a dos aguas, y el de las fachadas sin diafragma (D.3, D.5 y D.6); el segundo orden.
- **VC3:** porches y marquesinas, y cuatro aguas (tablas D.10, D.11 y D.7), que el usuario necesita en sus proyectos.
- También en VC3, las naves con grandes huecos (tabla 3.6), que iban para más adelante.

**Con qué se valida:** el reparto, a mano y contra las cinco cubiertas calculadas; el equilibrio de cada caso; las tablas, releídas de la norma con un script; girar la cubierta 90° y darle la vuelta; y una cubierta calculada con viento, cuando la haya.

## 6. Decisiones (del usuario, el 2026-12-23)

- **VC-a, cómo se cambia lo que pone el programa:** por cara. Los casos los genera el programa y se rehacen si cambia la geometría; lo que se quiera distinto se escribe como el coeficiente de una cara, y se dice en el informe.
- **VC-b, la fachada sin forjado arriba:** por defecto, de abajo arriba (la mitad a la solera y la mitad a la viga o al durmiente de coronación). En cada fachada se puede pasar a los pilares.
- **VC-c, los grandes huecos** (de Claude, por confirmar): «cerrado» por defecto, sin presión interior, como la norma, y escrito en las hipótesis. Desde VC3, los huecos se escriben en cada fachada (§9.3).
- **VC-d** (de Claude, por confirmar): por zonas, y no el pésimo en todo el faldón (§3, punto 2).

## 7. VC1: los faldones (2026-12-23)

**El objeto** es `Faldon` (`faldones` en el modelo físico): la planta, el contorno en planta con sus aleros, los huecos y `apoya`, las barras y vigas que reciben el tablero. Una carga de superficie va en él con `faldon`. Sin faldones, el modelo es el de antes. Las fachadas quedan para VC2, con su viento.

**El reparto** (`src/compilador/faldones.ts`):
- El tablero va en perpendicular a sus apoyos, de uno a otro y sin continuidad (la regla de la palanca); en el alero, en voladizo. Se integra por tramos, exacto, y llega a las barras como cargas `barra` y `viga`: el resto del compilador no cambia.
- Las permanentes van por la superficie real; el uso y la nieve, en planta. `medida` lo cambia.
- Es un error lo que no tiene dónde apoyar, las piezas que no están en un plano (a más de 0,3 m) y los apoyos cruzados. Avisa de un vuelo mayor que el vano de al lado y de un apoyo que no recoge nada.
- Una punta de alero junto a una limatesa que toca un solo apoyo se admite si mide menos de 1 m y del 5 % del faldón: va entera a ese apoyo.

**Para no dibujarlos** (`src/editor/faldones.ts`): el programa ve los faldones en las barras. Junta los pares de un mismo plano unidos por las mismas correas, durmientes o limatesas, y corta el contorno por las limas. Apoya en las correas si van más juntas que los pares; si no, en los pares.
- **En la app:** la herramienta «Faldón» marca el de debajo del cursor y lo crea con un clic, o todos de una vez. En su ficha, un clic en una barra del dibujo la pone o la quita de las que reciben el tablero; debajo, la pendiente, los m² y lo que recoge cada pieza.
- **Las cargas:** «Superficie» en un faldón o en todos. En un caso de nieve, «Nieve en todos los faldones» pone μ·sk con la pendiente de cada uno (3.5.3-2), sin las acumulaciones.
- **El agente:** `fem faldones [--escribir]`, también en el MCP, y la skill, que ya no le deja repartir por metro a mano.
- La hipótesis del cálculo nombra los faldones y dice que el tablero no arriostra.

**Validación:**
- a mano y con 60 faldones al azar: la fuerza y el momento, a 1e-9;
- las cinco cubiertas a cuatro aguas calculadas (`validacion/vc/listados.ts`): el programa propone sus cuatro faldones, y la sobrecarga de cada barra coincide con la del listado (en otra barra, el 0,5 % como mucho);
- en la cubierta de prueba, el peso esperado de A3 es el calculado, y la bajada de cargas a los pilares sale 1,04;
- `faldones.test.ts`, en el compilador y en el editor, y la prueba de la orden.

**Por confirmar por el usuario:** VC1-a, la regla de la palanca sin continuidad del tablero; VC1-b, 0,3 m de tolerancia entre los ejes y su plano; VC1-c, cuándo apoya en las correas y cuándo en los pares.

**No hace:** la nieve asimétrica ni las limahoyas; las cargas en una zona de un faldón; y el viento, que es VC2 (§8).

## 8. VC2: el viento a un agua y a dos aguas, y las fachadas (2026-12-23)

Con `acciones.viento` y sus faldones, una cubierta de barras lleva su viento, y las fachadas que no tienen arriba un forjado rígido, el suyo. Sin faldones ni fachadas, los 8 casos de antes con los mismos bits.

### 8.1 La fachada

`fachadas` en el modelo físico: la planta de arriba, la del pie (`desde`), dos puntos (el edificio, a la izquierda), `apoya` y `trabaja`. Sube hasta el faldón que tiene encima o, sin él, hasta la cota de la planta.

- **De abajo arriba,** por defecto (VC-b): la mitad al pie y la mitad a la viga o a los pares del hastial. **De pilar a pilar,** `trabaja: "horizontal"`.
- Lo que baja al pie va al suelo o, si allí hay un forjado rígido, a su diafragma, con su momento.
- El programa propone las que faltan (`src/editor/fachadas.ts`): un clic en cada lado de la cubierta, todas de una vez o `fem fachadas [--escribir]`.

### 8.2 Las zonas y los coeficientes

`src/compilador/vientoCaras.ts`, con las tablas D.3, D.5 y D.6 en `src/normas/cteVientoCubiertas.ts`:

- Los faldones que se tocan son una cubierta: una sola vertiente, un agua; dos opuestas, dos aguas (o una limahoya). De 5° a 75°. Otra forma es un error, salvo con los cuatro coeficientes a mano.
- Las zonas van en los ejes de la cubierta, con e = min(b, 2h) y la presión a la altura de la cumbrera.
- Cada pieza lleva el coeficiente de su área de influencia: el ancho que recoge por el menor vano entre las piezas que la cruzan (D.4).
- En el alero se suma la presión de la fachada de debajo (EN 1991-1-4, 7.2.1(3); la norma española no lo dice).
- **A mano** (VC-a): `cpe` en el faldón o en la fachada, por sentido. Vale para toda la cara, y se dice en la hipótesis y en el informe.

### 8.3 Los casos

- Por sentido, las combinaciones de succión y presión de barlovento y de sotavento que da la norma, sin repetir: `W+X1`…`W+X4`. A lo largo de la cumbrera, uno: `W+Y`. Con forjados rígidos que reciben viento en esa dirección, cada uno con su excentricidad: `W+X1+e`, `W+X1-e`.
- Todos son de la familia `viento`: nunca van juntos.

### 8.4 El segundo orden

γz medía la rigidez con el momento de vuelco de cada caso, y el de un viento que empuja y tira de los faldones a la vez es casi nulo: daba «inestable» en falso. En un caso de viento con carga vertical, los coeficientes salen ahora de los de la imperfección global en su dirección, que miden la misma rigidez. Los demás casos no cambian. Las tres variantes de §3 que fallaban ya no lo hacen (`out_medir.txt`).

### 8.5 Lo que avisa

- **Error:** una cubierta con fachadas a medias (`viento/fachadas-abiertas`), una forma sin tabla (`viento/cubierta-forma`), un faldón de menos de 5° junto a otros más inclinados (`viento/faldon-casi-plano`), una fachada sin dónde apoyar.
- **Aviso:** un muro que cierra la cubierta, cuyo viento no pone el programa (`viento/muro-sin-viento`); una cubierta de barras sin faldones (`sensatez/cubierta-sin-viento`); y los apoyos de los que el viento tira hacia arriba, con cuánto (`sensatez/levantamiento`): las uniones no se comprueban.

### 8.6 En la app

- **Modelo:** la herramienta «Fachada» y su ficha, con el alzado y las piezas que la sujetan. En la de un faldón o una fachada, el viento de cada sentido: las zonas dibujadas, la cuenta y el coeficiente a mano.
- **Cargas:** en un caso de viento, la planta pinta las zonas con su presión; las cargas de las barras se ven en el 3D y en el alzado.
- **«Viento»** y el informe dan la tabla de todas las caras.

### 8.7 Validación

- **Las tablas,** casilla a casilla contra el texto oficial: 438 coeficientes iguales (`validacion/vc/tablas.ts`), con la errata de la D.5 c) corregida.
- **El reparto por zonas,** contra una integración por puntos escrita aparte, en nueve casos.
- **Con el motor:** las reacciones de cada caso son la suma de lo que empuja en las caras; girar el edificio 90° o 30° da lo mismo; el simétrico, lo simétrico.
- `vientoCaras.test.ts`, `src/editor/fachadas.test.ts` y las pruebas de la CLI.

### 8.8 Por confirmar por el usuario

- **VC2-a:** el área de influencia de una pieza, por el menor de sus vanos.
- **VC2-b:** el alero, con la presión de la fachada de debajo.
- **VC2-c:** en una cubierta girada respecto a X e Y, el viento de cada sentido usa el caso de la tabla más cercano (hasta 45°).
- **VC2-d:** con varias cubiertas en el modelo, todas toman el mismo signo en cada caso; no se cruzan los signos de una con los de otra.
- **VC2-e:** el segundo orden de esos casos, con la rigidez medida por la imperfección.

**No hace:** el viento sobre un muro que cierra la cubierta; el rozamiento; y las uniones.

## 9. VC3: cuatro aguas, porches y grandes huecos (2026-12-23)

Lo que faltaba, pedido por el usuario. Las cubiertas de VC2 dan los mismos números.

### 9.1 Cubiertas planas y a cuatro aguas

- **A cuatro aguas** (tabla D.7): cuatro vertientes que bajan hacia fuera, dos a dos. Las bandas junto a las limatesas van por el cruce de los planos, así que valen aunque no estén a 45°. La pendiente es la del faldón de barlovento, como dice la nota de la tabla. En la banda de sotavento la figura acota una cosa y dibuja otra: se toma la más ancha.
- **Plana** (tabla D.4): todos los faldones con menos de 5°, con los bordes en arista. Un antepecho bajaría la succión y no se cuenta.
- Tres aguas, una planta en L o en T: siguen pidiendo sus coeficientes a mano. La norma no tiene tabla.

### 9.2 Porches y marquesinas

`abierta: true` en el faldón. Va aparte de la casa aunque la toque, no lleva fachadas y no la cierra: la pared de la casa que da al porche sigue siendo su fachada.

- **Las zonas** (tablas D.10 y D.11): los coeficientes suman las dos caras del tablero, hacia arriba y hacia abajo. A un agua, hasta 30°; a dos, de 30° a −20°.
- **`obstruccion`,** de 0 a 1: lo que hay cerrado debajo. Hacia arriba se toma la peor entre ella y 0, porque a sotavento del obstáculo valen los de 0. Sin escribirla, la peor de todas.
- **Para la estructura,** la norma pide además dos situaciones descentradas:
  - a un agua, la resultante a un cuarto del borde de barlovento. Es lo que dimensiona una marquesina de un solo pilar. **La norma española dice dónde actúa, pero no cuánto vale:** la EN 1991-1-4 (tabla 7.6), de la que sale esa tabla, da el coeficiente de fuerza cf, y se usa ése. Va como el doble del cf en la mitad de barlovento;
  - a dos aguas, el viento en uno solo de los faldones.
- **Una pared bajo un porche** es una pared libre, con viento por las dos caras: el programa no pone sus coeficientes y los pide.

### 9.3 La presión interior

`huecos` en la fachada: los m² de portones y frentes que pueden estar abiertos.

- Un cpi por sentido (3.3.5-4): 0,75 del cpe de la fachada que tiene el doble de huecos que las demás, 0,9 si tiene el triple y, si no, la tabla 3.6. Se resta en todas las caras de dentro; en los aleros, no.
- **Los casos van con los huecos abiertos y cerrados.** La succión de dentro alivia la cubierta, y con el portón cerrado no está.
- Del lado de la seguridad: la presión de la coronación y no la de media altura del hueco, y en una fachada de lado, la zona que más tira.
- Con más del 30 % de huecos en dos lados, la norma manda calcular como un porche: aviso `viento/muy-abierto`.

### 9.4 Los casos

Por sentido, los de VC2; los mismos con los huecos abiertos; y los descentrados de los porches: hasta doce. En una casa con porche, éste va hacia arriba cuando la cubierta tiene succión y hacia abajo cuando tiene presión: los signos no se cruzan (como VC2-d).

### 9.5 En la app

- La ficha del faldón, en «Viento»: «Edificio cerrado | Porche» y cuánto hay cerrado debajo. La de la fachada, «Grandes huecos». Debajo, las zonas dibujadas de cada caso y su cuenta, también con la presión de dentro.
- La herramienta «Faldón» ve ya los de 1° o más (antes, 5°): los porches casi llanos.

### 9.6 Corregido de paso, de VC1

- **La dirección del tablero** era la media de todos sus apoyos, y las limatesas la torcían: con limatesas que no están a 45°, el faldón propuesto daba error, y con una sola limatesa el tablero trabajaba girado. Ahora manda la de las piezas paralelas (las correas o los pares).
- Un enano vertical corto se tomaba por una lima y el faldón no se proponía.
- El resumen de un faldón decía «2 %» por 20 %, y en «Situación» la cubierta de barras se salía del dibujo.

### 9.7 Validación

- **Las tablas:** 796 casillas iguales al texto oficial (`validacion/vc/tablas.ts`): a las de VC2 se suman la D.4, la D.7, la D.10, la D.11 y la 3.6. El cf de la EN, de una calculadora pública de Eurocódigos, cuyas presiones locales coinciden con la D.10 salvo la zona A de 10° con φ = 1 (−1,6; la norma española da −2,1, que es lo que se usa).
- **El reparto,** por fuerza bruta con las figuras escritas aparte: los cuatro faldones de una cuatro aguas con las limatesas a 45° y a otro ángulo, la plana y el porche.
- **La resultante** de un porche, en su valor y en su sitio (d/4), en los cuatro sentidos.
- **El viento de dentro:** cpi·qe en cada cara, nada en conjunto en horizontal, y sin él, los casos de antes.
- Las reacciones, el giro de 90° y la pirámide, igual en los cuatro sentidos. `vientoVC3.test.ts`, `app/src/test/vientoCara.test.tsx` y las pruebas de la CLI.

### 9.8 Por confirmar por el usuario

- **VC3-a:** el valor de la resultante de un porche a un agua, el cf de la EN 1991-1-4.
- **VC3-b:** sin decir la obstrucción, la más desfavorable.
- **VC3-c:** con grandes huecos, los casos con ellos abiertos y cerrados.
- **VC3-d:** los signos de los porches, con los de la cubierta y sin cruzar.

**No hace:** las cubiertas a tres aguas o con quiebros; las paredes libres; el viento sobre los pilares y vigas de un porche; el rozamiento; lo que la presión de dentro hace sobre el suelo o los forjados; y el viento sobre un muro que cierra la cubierta.

## 10. VC4: qué ha puesto el programa y por qué (2026-12-23)

Pedido por el usuario al ver VC3: que se sepa por qué se ha puesto cada cosa, qué cargas son y qué modelo se ha tomado. El cálculo no cambia ni un bit.

- **Las decisiones** (`src/compilador/motivosViento.ts`): las escribe el propio cálculo donde las toma, con sus datos, así que no pueden decir otra cosa que lo calculado. Cada una lleva lo que ha tomado, el motivo y el artículo: qué cubierta es y con qué tabla, a qué altura, si el edificio va cerrado, el alero, el porche.
- **«Supuesto»:** marca lo que nadie ha dicho o lo que no sale de la norma española. Son el edificio cerrado, lo que hay debajo de un porche, su resultante, el alero por debajo y el viento que falta en los pilares de un porche. Al escribir el dato, deja de estarlo.
- **Dónde se ve:**
  - en la ficha del faldón y de la fachada, bajo sus zonas, una línea por decisión que se abre;
  - en «Viento», por cubiertas y fachadas, con los supuestos de cada una y por qué hay tantos casos;
  - en Cargas, con un caso de viento activo: qué lleva, qué tabla y cuántos kN pone en cada cara. Un clic en la cara da sus zonas y su cuenta;
  - en el informe de `fem revisar`, una tabla con todas.
- **Lo que recibe cada pieza** (`recibidasPieza`): en Cargas, una viga, un pilar o una barra dice lo que le llega de cada faldón y de cada fachada, tramo a tramo y en kN por metro. Vale para el viento y para las cargas por m² del usuario. Las barras no tenían ficha de cargas y ahora la tienen.
- **Corregido de paso:** el resumen de un caso decía «sin cargas» si sólo las había en barras.
- **Validación:** `motivosViento.test.ts`, en nueve cubiertas: la tabla que se nombra es la que se usa, la presión de dentro se explica si y sólo si está, dos casos no dicen lo mismo, y lo que reciben todas las piezas suma lo del cálculo (1e-9).

**No hace:** explicar así el sismo ni la nieve, que siguen con sus resúmenes.

## 11. «Paños»: una sola herramienta, y sólo donde hace falta (2026-12-23)

Se llamó «Cubierta ligera» hasta el 2026-12-26, cuando el usuario pidió llamarla «Paños», el nombre que ya se usa en su oficio para esas superficies. En la app, «paño» es sólo eso; un forjado unidireccional, que en el fichero sigue en `panos`, se llama forjado (`sinPanos`, en `src/visor/textos.ts`, lo cambia en los mensajes del compilador).

De la prueba de uso: «Faldón» y «Fachada» salían sueltas en la barra, también en un edificio de hormigón donde no hay nada que hacer con ellas. No se entendía si había que dibujar la fachada del edificio. El cálculo no cambia.

- **Cuándo sale** (`estadoCubierta`, `src/editor/fachadas.ts`): si en las barras se ve una vertiente, o si el modelo ya tiene faldones o fachadas. Con todas las plantas de forjado, también inclinado o de viguetas, no está en la barra, y el navegador no lista «Faldones» ni «Fachadas» a cero. Las tablas siguen todas.
- **Una herramienta con dos pasos** (`app/src/dibujo/PlantillaCubierta.tsx`): 1, los faldones; 2, las fachadas. Un dibujo en sección marca lo que recoge cada uno, y el texto dice que no añaden piezas a la estructura. Abre en el paso que falta.
- **La plantilla de «Barra»** dice que la herramienta aparece con dos pares dibujados.
- **Los avisos** mandan a «Paños». El de una planta sin diafragma propone primero el diafragma rígido, que es lo que falta casi siempre en un edificio con forjados.
- **Sin resolver:** una cubierta ligera de vigas horizontales (sin pares inclinados dibujados con «Barra») no se ve sola; sus faldones se escriben en la tabla.
- **Validación:** `app/src/test/cubiertaLigera.test.tsx` (ninguno de los ejemplos la enseña; una de pares, sí, hasta que no falta nada) y a mano en la app.

## 12. Los forjados inclinados, con el viento de cubierta (2026-12-24)

De la prueba de uso con la casa de madera: «Paños» no sale porque sus faldones son forjados de viguetas, no barras sueltas. Al mirarlo se vio que esos faldones no llevaban el viento perpendicular, ni presión ni succión: sólo el empuje horizontal de la planta, contado hasta la cumbrera. La app no lo decía. El usuario decidió añadirlo.

- **Sin dibujar nada:** las losas y los paños inclinados que hacen de cubierta reciben la presión por zonas de las mismas tablas (D.5 a un agua, D.6 a dos, D.7 a cuatro), con los aleros y los casos de succión y de presión de §8.
- **Cuáles** (`src/compilador/vientoForjados.ts`): con 5° de pendiente o más, sin otro forjado o faldón encima que tape la mitad, y que no sean rampas. Por debajo de 5° la cubierta es plana y la norma admite no contar la succión (DB SE-AE, 3.3.4); si el forjado es ligero, se pone a mano.
- **Una forma que no está en las tablas** (tres aguas, una planta en L): cada agua, como si estuviera sola (la D.5, que es la que más tira). Sale como supuesto por revisar; no es un error, porque estos modelos ya compilaban.
- **El área de influencia:** en un paño, el intereje por el menor vano de la vigueta; en una losa, los 10 m². Las vigas llevan lo que les pasan las viguetas, con el coeficiente de éstas: del lado de la seguridad.
- **El empuje horizontal, una sola vez** (`viento.ts`): el del faldón sale de su presión. En la fuerza de la planta cuentan ya sólo las paredes: la fachada, el hastial y el lado alto de un agua. En una cubierta a un agua, esa pared cuenta entera en los dos sentidos.
- **La malla no cambia:** las zonas no se siembran. Cada lámina lleva la parte de la zona que le cae dentro, con la fuerza exacta (se comprueba al compilar); el momento, con el error de repartir uniforme dentro de cada lámina. En las viguetas es exacto en todo.
- **Se ve** en las zonas de la planta y en la ficha del forjado, en Cargas y en Modelo («Viento»), con sus motivos; y en el informe. El aviso de los apoyos de los que tira el viento sale también con estas cubiertas.

**Cambian los modelos con una cubierta de forjado inclinado y el viento del programa,** y sólo ésos:

| | Antes | Ahora |
|---|---|---|
| Casa de madera: casos de viento | 8 | 20 |
| Tirón hacia arriba en los pilares de esquina (ELU) | 16,2 kN, sin avisar | 10,7 kN, con aviso |
| Viviendas pareadas: Fz mínima del pilar que menos carga (P7) | 401,6 kN | 384,2 kN |

En la casa de madera el tirón de las esquinas baja porque el faldón empuja menos en horizontal con las tablas de cubierta que como una fachada hasta la cumbrera. Todo sigue cumpliendo, y ninguna pieza sube su aprovechamiento.

**Validación** (`vientoForjados.test.ts`): la resultante y los momentos de cada caso frente a una suma punto a punto con las tablas y los aleros escritos aparte; la resultante en el modelo que se calcula y las reacciones, a 1e-7 kN; la malla de la losa, la misma con zonas y sin ellas; las paredes de una, dos y cuatro aguas y de un escalón; qué es cubierta y qué no; el giro de 90°.

**Por confirmar por el usuario:**

- **VC5-a:** en una forma que no está en las tablas, cada agua como si estuviera sola. **Confirmada por el usuario el 2026-12-24.**
- **VC5-b:** no poner la succión en los forjados de menos de 5°.
- **VC5-c:** la pared alta de una cubierta a un agua, entera en los dos sentidos.

**No hace:** la presión interior si no hay fachadas dibujadas con sus huecos, coeficientes a mano en un forjado, ni un porche de forjado inclinado (iría con el viento por debajo). Los bancos de Chrome no se han pasado.

## 13. Las entreplantas, y los forjados sin diafragma rígido (2026-12-26)

De los ejemplos (`ejemplos.md` §4). Sin entreplantas ni forjados sin diafragma, los números de antes.

- **Una fachada puede pasar por delante de una entreplanta.** Un forjado rígido que no recorre la pared entera ya no la corta: la fachada va del suelo al alero y no se apoya en él. Si la recorre entera (el 95 % de su largo, a 60 cm), su pie va en ese forjado, como antes. La herramienta y `fem fachadas` lo miran pared a pared (`parteConForjado`, `src/compilador/fachadas.ts`).
- **El viento no se cuenta dos veces:** la fuerza de la entreplanta descuenta el ancho donde las dos paredes de enfrente pasan por delante. Donde sólo pasa una, esa planta lleva las dos caras: del lado de la seguridad. La ficha de la fachada lo dice.
- **Una planta con losa y sin diafragma rígido lleva ya el viento del programa** (`vientoEnLosas`): se reparte entre los nudos de la losa, con la misma resultante y el mismo momento, y la losa lo lleva con su rigidez. Antes era un error, así que un forjado que recibe el empuje de una rampa se quedaba siempre «sin comprobar»: el aviso pedía quitar el diafragma, y sin él no había viento. Con viguetas, o sólo con vigas, sigue siendo un error.

**Validación:** la nave de prueba con la entreplanta en medio da las mismas fuerzas que sin ella (`vientoCaras.test.ts`); en el forjado sin diafragma, las reacciones de cada caso, a 1e-9, y el desplazamiento de la cubierta, a menos del 2 % del rígido (`viento.test.ts`).
