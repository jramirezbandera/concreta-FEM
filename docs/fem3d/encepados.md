# Fase EP: encepados de micropilotes, en pilares y en muros

2026-12-23. **Hechos el encepado de un pilar (EP1, §7), la app (EP3, §8) y el encepado corrido de los muros (EP4, §9).** Decisiones tomadas por el usuario (§5). Quedan los tipos de encepado de la obra (EP2) y los micropilotes en el cálculo (EP5).

Lo pide el usuario: poner un encepado como se pone una zapata y que el programa diga qué micropilotes van; y resolver los muros, donde la zapata corrida pasa a ser un encepado corrido o a apoyarse en encepados cada cierta distancia. **La fase es de micropilotes:** en edificación casi no se hacen pilotes, que quedan fuera.

## 1. Lo que hay

### 1.1 En Concreta

| Módulo | Qué hace | Qué no hace |
|---|---|---|
| **Encepados** (`pileCap.ts`) | Comprueba un encepado de 2, 3, 4 o 6 micropilotes bajo un pilar centrado: reparto de N, Mx y My con el peso, bielas y tirantes, anclaje, armadura secundaria y mínimos (EHE-08 art. 58) | Elegir el número o el canto; la fuerza horizontal; un pilar descentrado; un micropilote a tracción (sólo avisa); dos micropilotes con momento de lado (lo rechaza); N ≤ 0 (lo rechaza); el espesor de la placa |
| **Micropilotes** (`micropiles.ts`) | Comprueba un micropilote: hundimiento por el fuste (teórico y empírico) en un terreno por estratos, tope estructural con pandeo, tracción, arranque, flexión y cortante en la cabeza, unión y asiento | Elegir el tubo o la longitud; el efecto de grupo (sólo da las separaciones) |

Los dos se copian como los demás (CO-a), del commit que ya está fijado: el de encepados es idéntico al de hoy, y al de micropilotes sólo le falta el rechazo de los momentos negativos, que aquí se le dan en valor absoluto.

**No están unidos:** al de encepados se le escribe a mano la carga admisible del micropilote. Unirlos es lo que pide el usuario.

### 1.2 Aquí

- Las demandas de una zapata (`demandasZapata`) ya dan lo que un encepado necesita: N, H y M en su cara inferior, en todas las combinaciones, con el sismo.
- Las de una zapata corrida (`demandasCorrida`) dan N, M y H entre dos estaciones cualesquiera del muro: el trozo que le toca a cada micropilote.
- Las vigas centradoras y de atado (CO5-j), con su descarga y el axil de la NCSE-02 §4.3.2.
- La herramienta, la ficha, el dibujo y la pestaña de las zapatas.

### 1.3 En CYPECAD

Su módulo de micropilotes, de la versión 2027.a, comprueba compresión, flexión, cortante y tensiones con la Guía de Fomento de 2005, y el hundimiento con otro módulo aparte. Según su página, los micropilotes los define el usuario; no dice que los proponga ni habla de encepados corridos bajo muros.

- [La novedad](https://info.cype.com/en/new-feature/new-micropile-module-in-cypecad-and-cype-3d/)
- [El módulo](https://info.cype.com/en/subject/piles-iv-structural-verification-of-micropiles/)

### 1.4 Material del usuario

- Una hoja de cálculo de encepados de 2, 3 y 4 micropilotes, con el mismo método de bielas y tirantes: sirve de contraste.
- Sus planos tipo de 2, 3, 4 y 6 micropilotes. El detalle del micropilote: Ø180, tubo de 88,9 × 9, acero S550 y chapa de Ø200 × 10 en la cabeza.
- De muros con micropilotes no hay ninguno: los tres de esa carpeta son de contención, con zapata.

## 2. Lo medido

`validacion/ep/medir.ts` (los ejemplos de la app) y `modulos.ts` (los límites de los dos módulos). Los topes de 400 y 700 kN por micropilote son supuestos, para ver el orden de magnitud. Separación, 0,75 m; canto, 0,80 m.

### 2.1 Pilares

| Ejemplo | N, kN | M, kN·m | Con 400 kN | Con 700 kN |
|---|---|---|---|---|
| Pórtico (4 pilares) | 100–255 | 80–85 | 2 | 2 |
| Vivienda (23) | de −8 a 309 | 35–57 | 2 | 2 |
| Viviendas (3) | 402–810 | 9 | 3 | 2 |
| Muestrario (2) | 480–1 304 | 9–25 | 3 y 4 | 2 |
| Núcleo (12) | 65–277 | 82–119 | 2 | 2 |
| Edificio de 7 plantas con sismo (40 de 80) | 238–3 500 | 292–346 | 6 en 6 pilares; en 34 no bastan 6 | 4 en 22 y 6 en 18 |

Los N y M de la vivienda y del edificio son los de 12 de sus pilares (los que lista la salida); los micropilotes, los de todos los mirados.

1. **Con cargas pequeñas, por axil sobran dos micropilotes, pero dos no aguantan el momento de lado:** de 30 a 120 kN·m tendrían que ir a vigas de atado en esa dirección. Sin ellas, el mínimo es 3. Es lo primero que cambia frente a una zapata.
2. **Con el sismo, hay tracción** en 24 de los 40 pilares mirados (hasta unos 210 kN). El módulo de encepados sólo avisa: hay que comprobar aquí el micropilote a tracción y la cara superior del encepado.
3. **La biela en la cabeza del micropilote es lo que manda en el encepado.** En el edificio, 36 de 40 no pasan con placa de 250. Lo que admite la biela por micropilote, con Ø180 y HA-30:

| | Sin placa | Placa de 200 | Placa de 250 | Placa de 300 |
|---|---|---|---|---|
| 3 micropilotes, h = 0,80 | 224 | 359 | 568 | 824 |
| 4 micropilotes, h = 0,95 | 216 | 349 | 555 | 807 |

   Las placas de la tabla son cuadradas. Con la chapa de Ø200 del plano tipo, circular, son unos 270 kN: muy por debajo de los 679 del tubo. **El canto casi no cuenta; la placa, sí.** El módulo compara con 0,60·ν'·fcd, que es del lado seguro.
4. **La fuerza horizontal cabe,** en el terreno de ejemplo del módulo: hasta 44 kN por micropilote en el edificio, y el tubo de 88,9 × 9 admite 60. En un terreno flojo arriba será menos.
5. **El terreno manda sobre el tubo.** En ese mismo terreno, Ø180 da 225 kN con 12 m, 384 con 14 y 577 con 20; el tubo, 679. Sin los estratos no se puede decir la longitud.

### 2.2 Muros

| Muro | N medio, kN/m | M medio, kN·m/m | Un micropilote cada (400 / 700 kN) |
|---|---|---|---|
| Sótano de las viviendas | 121–138 | 51–54 | 2,5–2,8 / 4,4–4,9 m |
| Sótano del muestrario | 127–152 | 32–36 | 2,3–2,7 / 4,0–4,7 m |
| Núcleo de 6 × 5 m | 87–103 | 8–11 | 3,2–3,7 / 5,6–6,5 m |
| Núcleo de 3 m del muestrario | 178–385 | 6 | 1,0–2,0 / 1,7–3,5 m |

La separación es sólo por axil, en una fila.

6. **Un sótano con la base empotrada no va en una sola fila:** la resultante cae a 0,22–0,42 m del eje, y una fila no la equilibra. O la base va articulada (la decisión MU4-i, que ya existe: el muro se apoya en el forjado), o van dos filas. Con dos filas a 0,75 m hacen falta los mismos metros de separación entre parejas: el doble de micropilotes.
7. **Por axil saldrían muy separados,** de 2,5 a 6,5 m. Ahí manda otra cosa: la viga entre micropilotes, las puertas y un máximo de obra.
8. **En un sótano, el empuje horizontal manda más que el axil.** La base recibe de 49 a 55 kN/m. Con un micropilote cada 2,5 m son más de 120 kN en cada uno, y el tubo de 88,9 × 9 admite 60 en el terreno de ejemplo: harían falta cada 1,1 m. O el empuje se lo lleva la solera, puntalando un muro contra el de enfrente (EP-i).
9. **Un núcleo corto tira de sus micropilotes con sismo:** hasta 317 kN/m en el de 3 m. Es donde más ganan a una zapata, que sólo se sujeta con su peso.

## 3. Propuesta

### 3.1 El micropilote de la obra

En Datos de la obra, junto al terreno, un grupo «Micropilotes»: diámetro de perforación, tubo, acero, lechada, chapa de cabeza e inyección (IU, IR o IRS). Y el terreno, de una de estas dos maneras:

- **por capas, como lo da el estudio geotécnico** (lo recomendado): de qué profundidad a cuál, la resistencia límite por fuste rf,lim y el NSPT. El programa saca la longitud. Es el método empírico del módulo, que divide rf,lim por 1,65;
- **el tope escrito:** la resistencia de cálculo de un micropilote, a compresión y a tracción. El programa dice cuántos van, no la longitud.

De los cinco estudios de la carpeta del usuario, los dos que plantean micropilotes dan justo esa tabla por capas: uno, rf,lim por sistema de inyección (0,045 MPa con IU, 0,095 con IR y 0,14 con IRS) y también el valor ya dividido por 1,65; el otro, la adherencia límite (1,5 kp/cm² en la roca). **Hay que pedir el límite, y decirlo:** escribir el valor ya reducido lo dividiría dos veces.

Con Ø180, eso son 15 kN por metro de micropilote con IU y 33 con IR en el primero, y 50 en el segundo: 400 kN piden 26, 12 u 8 m. En el primero la capa mide 10,4 m, así que con IU no se llega.

El método teórico (cohesión y rozamiento de cada capa) queda para después: pide más datos, y esos estudios no lo usan para los micropilotes. Sin una de las dos maneras no se propone nada: ningún dato del terreno lleva un valor por defecto.

**Qué propone** (lo de «qué micros van»): para cada tubo y cada longitud, cuántos micropilotes salen en toda la obra, y se queda con lo que menos metros perfora. La tabla de alternativas se ve (tubo, longitud, número, metros en total), y el usuario puede elegir otra.

### 3.2 El encepado de un pilar

`armado.encepados.<pilar>` = `{ n, separacion, giro?, h?, placa?, material?, linderos?, centradoras?, armado? }`, fuera del modelo, como la zapata. Un pilar lleva zapata o encepado, no los dos.

- **Las reacciones, aquí y por caso base,** combinadas después: con el sismo, una sola amplitud por micropilote en lugar de los signos pésimos de N, Mx y My a la vez, que darían de más. Con H·h, el peso del encepado y una tolerancia de colocación.
- **El hormigón,** con el módulo de Concreta, en cada combinación.
- **Propio de aquí:** la tracción (el micropilote y la cara superior), H en cada cabeza, el espesor de la chapa, las vigas en la dirección que dos micropilotes no aguantan y el atado de la NCSE-02.
- **Se propone por tipos,** como en los planos: se agrupan los pilares en pocos encepados iguales (tipo de 2, de 3, de 4 y de 6), y no 23 distintos.
- Si no bastan 6, se dice, con lo que lo arreglaría (más longitud u otro tubo).

### 3.3 Los muros

**El encepado corrido** (lo recomendado por defecto): una viga de hormigón bajo el muro con los micropilotes a una separación. `armado.encepadosCorridos.<muro>` = `{ filas: 1 | "tresbolillo" | 2, separacion, entreFilas?, h?, b?, lindero?, centradoras? }`.

- **A cada micropilote,** el trozo de muro hasta la mitad de la distancia al siguiente, más los pilares que arrancan en él.
- **Dónde van:** uno en cada esquina, en cada encuentro, junto a cada jamba de una puerta y bajo cada pilar; entre ellos, repartidos.
- **De lado:** una fila si la base no da momento; si lo da, dos filas o al tresbolillo, con el momento en el par entre ellas.
- **A lo largo:** el muro y el encepado trabajan juntos como viga de gran canto (el método de los dinteles, BT). Bajo una puerta, el encepado solo.
- **Medianera:** los micropilotes no caben en el lindero, así que van retranqueados, y la excentricidad la llevan centradoras o el forjado, como en MU4.

**Encepados sueltos bajo el muro** (lo de «pilotados cada X»): el muro salva la luz entre ellos y no hay viga continua. Sólo en muros sin puertas en la base y con poca carga. Es el mismo cálculo con los micropilotes por grupos.

**El núcleo corto:** un encepado común bajo todo él, con los micropilotes en su perímetro y a tracción, como la zapata común (§11.13 de `muros.md`).

El módulo de Concreta no cubre nada de esto: es código propio con su oráculo.

### 3.4 El cálculo del edificio

Al principio, la base sigue empotrada, como empezaron las zapatas. Después, los micropilotes entran como muelles (los de ZT2 ya admiten la matriz de un grupo), con su rigidez vertical y horizontal.

### 3.5 La app

- Herramientas «Encepado» y «Encepado corrido» junto a las zapatas, y en Datos de la obra, si la cimentación de la obra es superficial o de micropilotes, para que «Proponer» sepa qué poner. Se pueden mezclar.
- La planta con los micropilotes a escala y numerados, el alzado y el 3D con su longitud, y el corte del terreno con sus estratos.
- En Comprobación, la fila del encepado, su croquis armado y su despiece, y la tabla de micropilotes de la obra con el axil de cada uno.

## 4. Tramos

| Tramo | Qué | Criterio |
|---|---|---|
| **EP1** | Las copias, el terreno por capas o el tope escrito, y el encepado de un pilar: comprobar y proponer (`fem`) | La hoja del usuario y un oráculo en Python; lo propuesto cumple y un puesto menos no |
| **EP2** | La tabla de alternativas de la obra (tubo, longitud, número y metros) y los tipos de encepado | Las pruebas del módulo; identidad con él a mano |
| **EP3** | La app para los pilares | En el navegador, también con un edificio grande |
| **EP4** | El encepado corrido, los encepados sueltos y el núcleo; `fem` y app | Oráculo propio; la suma de los micropilotes es la carga del muro |
| **EP5** | Los micropilotes en el cálculo del edificio | OpenSeesPy |

**La norma, leída antes de EP1:**

- **El DB SE-C no da un método para micropilotes:** «el cálculo de micropilotes inyectados no se contempla en el presente Documento Básico» (5.1.1(3)d). Lo que sí se toma de él: la fuerza horizontal sólo se comprueba si pasa del 10 % de la vertical (5.3.1(4)) y la desviación en planta que admite en obra, la mayor de 5 cm y el 15 % del diámetro (5.4.3).
- **La Guía de Fomento de 2005 no se ha podido leer en su texto** (el enlace del Ministerio da error). Sus fórmulas y sus tablas van como están en el módulo de Concreta, que las cita. Queda sin contrastar si el hundimiento se compara con cargas mayoradas o características: aquí, siempre mayoradas, que es lo del lado seguro.

## 5. Decisiones del usuario

**Tomadas el 2026-12-23, todas como se recomendaban.**

- **EP-a, el terreno.** Recomendado: por capas, con la resistencia límite por fuste del estudio geotécnico, y el tope escrito como atajo; las dos en EP1.
- **EP-b, dos micropilotes bajo un pilar.** Recomendado: proponerlos sólo si el pilar tiene vigas en la otra dirección que se lleven el momento; si no, de 3 en adelante. Cuando salgan de 3, el programa dice cuántos se ahorrarían con vigas. La alternativa es proponer siempre 2 y añadir las vigas.
- **EP-c, un micropilote para toda la obra.** Recomendado: el mismo tubo y la misma longitud en todos, y pocos tipos de encepado. La alternativa, una longitud por encepado, ahorra metros y complica la obra.
- **EP-d, el muro.** Recomendado: encepado corrido por defecto, en una fila si la base va articulada y al tresbolillo si no; los encepados sueltos, a elegir.
- **EP-e, la separación máxima bajo un muro.** Por axil saldría hasta 6,5 m. Propuesta: 2,50 m. Es criterio de obra: la da el usuario.
- **EP-f, la chapa de cabeza.** Recomendado: que el programa proponga su tamaño, porque la de Ø200 del plano tipo se queda en unos 270 kN por micropilote con la comprobación del módulo. La adherencia del tubo dentro del encepado no se cuenta (del lado seguro), salvo que el usuario diga otra cosa.
- **EP-g, el orden.** Recomendado: pilares primero (EP1 a EP3) y muros después.
- **EP-h, el cálculo del edificio.** Recomendado: base empotrada hasta EP5.
- **EP-i, el empuje de un sótano.** Recomendado: que el usuario diga si la solera se lo lleva (por defecto, no). Si no se lo lleva, va a los micropilotes, y saldrán más juntos.

## 6. Fuera

Pilotes de gran diámetro, encepados de un micropilote, recalces, micropilotes inclinados, losas sobre micropilotes, rozamiento negativo y ensayos de carga.

## 7. EP1: el encepado de un pilar (hecho, 2026-12-23)

Sin encepados escritos no cambia nada. El cálculo tampoco cambia: la base del pilar sigue empotrada (EP-h).

### 7.1 Qué hace

- **El terreno** va en `obra.terreno` (`capas`, `cota`, `nivelFreatico`) y los micropilotes de la obra, en `obra.micropilotes`; con `tope`, sin capas. Sin una de las dos cosas no se propone ni se comprueba nada, y se dice.
- **Lo proyectado:** `armado.micropilote` (tubo, longitud y placa, para toda la obra) y `armado.encepados.<pilar>`.
- **`fem armar --tipo encepados`:** elige el tubo y la longitud, y en cada pilar, el menor número de micropilotes y, con él, el encepado de menos hormigón. `fem comprobar` los comprueba, y `fem revisar` los lleva al informe.
- **Qué comprueba,** además de lo del módulo (bielas, tirantes, nudos, anclaje y mínimos): el micropilote a compresión y a tracción, la horizontal en su cabeza, la cara superior y los cercos con la tracción, la distancia libre entre barras y el momento de lado con dos micropilotes.
- **Las vigas de cimentación que llegan a un encepado** se comprueban y se arman aquí: el axil de atado y el momento de lado de los encepados de dos.

### 7.2 Decisiones de Claude, por confirmar

- **EP1-a, cómo se elige el micropilote.** Los metros de perforación, más un metro por cada 40 kg de tubo, dos por micropilote y cuatro por m³ de encepado. No es un presupuesto: es para comparar. La salida lleva la mejor longitud de cada tubo (`alternativas`).
- **EP1-b, la desviación de 5 cm** sólo se cuenta de lado en los encepados de dos, que es donde nada más la equilibra.
- **EP1-c, el canto mínimo.** El programa busca el menor hormigón, y con micropilotes de 900 kN llega a proponer 50 cm. Cumple las bielas y los anclajes, pero es menos de lo que se suele poner en obra.
- **EP1-d, la tracción en el encepado.** El tirante de arriba, con el mismo reparto que el de abajo, y los cercos a menos de h/2 del micropilote. Es código propio: el módulo sólo avisa.
- **EP1-e, la viga que lleva el momento de lado:** a menos de 15° de la perpendicular, articulada en el otro pilar, y a partes iguales si hay una a cada lado.

### 7.3 Validación

- **Oráculo en Python** (`validacion/ep/oraculo_encepado.py`), con las reacciones por equilibrio, los tirantes por estática y el fuste capa a capa: siete encepados y cuatro micropilotes, a 1e-6.
- **La hoja de cálculo del usuario,** en el encepado de tres: los tirantes, a menos del 1 %.
- **En edificios calculados:** la suma de los micropilotes es la carga; girar el edificio no cambia nada; lo propuesto cumple, y con un micropilote, una barra o un canto menos, no.
- **Referencia congelada** de cuatro modelos (`congelado-ep1.test.ts`).

### 7.4 Hallazgos

- **EP1-1, corregido:** el módulo de micropilotes reparte el fuste en 50 trozos y da cada uno a una sola capa; en los cambios de capa contaba hasta un 1,6 % de más. Aquí el hundimiento se hace exacto. Está sin corregir en Concreta.
- **EP1-2:** la separación mínima entre barras del módulo se mide entre ejes, y la norma la pide libre: hay una fila propia.
- **EP1-3:** un tubo de 139,7 en una perforación de 180 no vale a tracción (20 mm de recubrimiento, y hacen falta 25). El programa puede elegirlo si ningún micropilote tira.

### 7.5 Medido

Con un terreno de ejemplo (2 m de relleno sin contar y arcilla con 0,12 MPa):

| Obra | Pilares | Micropilotes | Tubo y longitud | Tiempo |
|---|---|---|---|---|
| Vivienda (app) | 23 | 69 | Ø60,3 × 5,5, 5 m | 2 s |
| Edificio de 7 plantas (app), con sismo | 80 | 304 (de 3, 4 y 6) | Ø139,7 × 9, 23 m | 45 s |

En la vivienda salen tres por pilar por el momento, no por la carga: con vigas de lado, 21 de los 23 podrían ser de dos.

### 7.6 Lo que no hace

El asiento, el efecto de grupo, las cartelas y la soldadura de la placa, el encepado común de dos que se pisan, el lindero (el encepado va centrado con su pilar), el método teórico (cohesión y rozamiento) y los tipos de encepado de la obra (EP2). Un encepado tampoco se une con la cimentación en el cálculo (fase ZT).

## 8. EP3: los encepados en la app (hecho, 2026-12-23)

El cálculo y lo que propone `fem armar` no cambian.

### 8.1 Qué hay

- **Datos de la obra, «Micropilotes»:** las capas del terreno en una tabla con su perfil dibujado, el nivel freático, y la perforación, el acero, la lechada y la inyección. En lugar de las capas se puede escribir el tope de un micropilote.
- **Modelo:** la herramienta «Encepado» (un clic en el pilar donde arranca, o una ventana), que sustituye a su zapata. La ficha, de uno o de varios: cuántos micropilotes, separación, giro, canto, hormigón y tierras. Se dibuja en planta, en alzado y en 3D, y tiene su grupo en el navegador.
- **Comprobación, «Encepados»:** la pestaña sale sólo si la obra los lleva. La primera fila es el micropilote de toda la obra; detrás van los encepados y las vigas de cimentación que les llegan. El banco dibuja la planta y la sección con sus barras y lo que carga cada micropilote; el del micropilote, el terreno con él dentro. Lo que cambia el usuario queda fijado, como en las demás piezas.
- **Sin el terreno** no se propone nada: se dice y se abre Datos de la obra en su parte.

### 8.2 Decisiones de Claude, por confirmar

- **EP3-a, el dibujo corta los micropilotes** en alzado y en 3D a los primeros metros, con su longitud rotulada en el alzado. Con 23 m, el edificio quedaría diminuto.
- **EP3-b, los encepados puestos después** se proponen solos la primera vez que se entra en Comprobación, como lo demás. Los ya propuestos no se tocan.
- **EP3-c, las vigas de cimentación** que llegan a un encepado se ven en esta pestaña, no en la de Zapatas.

### 8.3 Validación

- **El worker frente a `fem`:** la tabla, la ficha y la propuesta son las de `comprobarEncepados` y `armadoPropuestoEncepados`; cambiar un encepado sólo vuelve a comprobar ése y los que le unen sus vigas (`src/visor/encepados.test.ts`).
- **La pantalla:** la pestaña, la propuesta, el banco, el aviso sin terreno y la ficha (`app/src/test/encepados.test.tsx`); los datos, en `datosObraSolo.test.tsx`.
- **A mano:** el pórtico de los ejemplos, en claro y en oscuro, y el edificio de 7 plantas con sus 80 encepados: todos con propuesta y cumpliendo en unos 30 s, con su avance.
- Los bancos de Chrome no se han pasado.

## 9. EP4: el encepado corrido de un muro (hecho, 2026-12-23)

En `fem` y en la app. El cálculo no cambia: el muro sigue con su base continua. Lo de los pilares (EP1) da los mismos números.

### 9.1 Qué hace

- **El dato:** `armado.encepadosCorridos.<muro>`. Con `{}` basta: `fem armar` propone lo demás. Un muro lleva zapata corrida o encepado, no los dos, y los pilares que nacen en él no llevan encepado propio.
- **Dónde van los micropilotes:** uno en cada esquina, encuentro, extremo y jamba, y bajo cada pilar; entre ellos, a no más de la separación (2,50 m, EP-e). Con la base del muro articulada, en una fila; empotrada, al tresbolillo (EP-d). También dos filas, si se piden. En una medianera, retirados hacia dentro.
- **Lo que carga cada uno:** su trozo de muro, hasta la mitad de la distancia al siguiente, con el peso del encepado, en todas las combinaciones mayoradas. El momento del muro lo toman las dos filas. Con una sola vuelve al arranque del muro, que se comprueba con su armado, y a un tirante en el forjado, que sólo se informa.
- **Lo horizontal:** el empuje de la base y el cortante en el plano del muro, repartido en todo su tramo. Con `solera`, el empuje no va a los micropilotes (EP-i).
- **El encepado:** a lo largo, una viga entre micropilotes; a través, biela y tirante sobre cada uno. Además la torsión, los micropilotes que tiran, las cuantías, las separaciones y los anclajes.
- **La propuesta:** el tubo y la longitud se eligen para toda la obra, contando pilares y muros. De cada muro, los micropilotes más separados que cumplen y luego el menor canto y armado.
- **La app:** la herramienta «Encepado» vale también en un muro (centrado o medianera), con su ficha, su dibujo en planta, alzado y 3D y su fila en Comprobación · Encepados. El banco dibuja la planta con lo que carga cada micropilote y la sección con sus barras.

### 9.2 Decisiones de Claude, por confirmar

- **EP4-a, el encepado trabaja solo como viga** entre micropilotes, sin contar con el muro de encima, que tiene mucho más canto. Del lado de la seguridad.
- **EP4-b, en una esquina o una te, el micropilote es común** a los dos muros.
- **EP4-c, si una fila no vale,** se propone el tresbolillo y se dice por qué. Pasa también cuando el muro aún no tiene armado: no se sabe si su arranque aguanta el par.
- **EP4-d, una fila se comprueba con 5 cm de desvío de obra** a cada lado.
- **EP4-e, la solera se lleva sólo el empuje,** no el cortante en el plano del muro, que sigue en los micropilotes. Lo que se lleva se informa, en kN/m.
- **EP4-f, si ningún tubo vale para nada de la obra,** no se escribe un micropilote cualquiera: se dice qué manda (compresión, tracción o la fuerza horizontal).

### 9.3 Validación

- **Oráculo en Python** (`validacion/ep/oraculo_corrido.py`), tres muros: reacciones y horizontales a ≤ 0,3 %, armados a ≤ 1 %.
- **Pruebas** (`src/comprobaciones/encepadosCorridos.test.ts`): la colocación, el equilibrio con lo que da el muro, lo propuesto cumple y un puesto menos no, el giro de 90°, la solera y el proyecto. Referencia congelada de seis muros (`congelado-ep4.test.ts`).
- **La app** (`src/visor/encepadosCorridos.test.ts` y `app/src/test/encepados.test.tsx`): el worker frente a `fem`, el dibujo con los micropilotes que se comprueban, la herramienta, el formulario y la ficha.
- **A mano,** el núcleo, el muestrario y las viviendas pareadas de los ejemplos, en claro y en oscuro.

### 9.4 Medido

Con un terreno de ejemplo (2 m de relleno sin contar, 4 m de limo con 0,06 MPa y arcilla con 0,12):

| Obra | Muro | Micropilotes | Tubo y longitud |
|---|---|---|---|
| Núcleo, con sismo | 22 m, empotrado | 16, al tresbolillo a 1,70 m | Ø127 × 9, 10 m |
| Viviendas pareadas | 52 m de sótano, empotrado | 52, al tresbolillo a 1,00 m | Ø114,3 × 7, 10 m |
| Muestrario, con la solera | 58 m de sótano, articulado | 66, en una fila a 0,90 m | Ø127 × 9, 6 m |

En los tres manda la fuerza horizontal, no la carga.

### 9.5 Hallazgos

- **EP4-1, la fuerza horizontal sale mayor que el cortante del edificio.** En el muestrario, el núcleo está empotrado abajo y su cortante cambia de sentido en el sótano: los muros se llevan 1 600 kN con un cortante sísmico de 995. Es lo que da el cálculo con la base rígida. Con los micropilotes en el cálculo (EP5) bajaría.
- **EP4-2, el núcleo de 3 m del muestrario no tiene propuesta:** ningún tubo del catálogo aguanta su fuerza horizontal. Pide otra solución (unirlo al encepado del sótano, o inclinar micropilotes).

### 9.6 Lo que no hace

- Los encepados sueltos bajo un muro cada cierta distancia, con una viga encima (la otra opción de EP-d).
- Dos muros que se cruzan en medio: queda pendiente.
- El muro apoyado en puntos: se comprueba con su base continua. Tampoco el forjado que hace de tirante, ni la solera.
- Las vigas centradoras hasta un encepado corrido y el atado de la NCSE-02 a través del muro.
- Su dibujo en los planos: se avisa de que falta.
