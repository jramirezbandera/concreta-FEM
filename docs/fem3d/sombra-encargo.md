# Los modelos de sombra de CYPECAD que faltan (encargo del 2026-12-18)

El usuario encarga a un empleado los modelos de CYPECAD que pedían las fases abiertas. El documento del encargo (Word y PDF, con la plantilla de ALTE) y las plantillas DXF están en `ejemplos/sombra cypecad/`, fuera de git; los genera `validacion/sombra/encargo/`:

- `modelos.ts`: los 15 proyectos del motor (`.datos/<modelo>/proyecto.json`), de los que salen las figuras, las plantillas y los totales de carga del documento;
- `figuras.py`, `documento.py <carpeta>` (python3) y `dxf.py <carpeta>` (`.venv`).

| Modelo | Qué cierra |
|---|---|
| 01 reticular 2 × 2 (a sin sismo, b y c con 2º orden, m = 1 y 2) | CO7 (pilares, vigas, reticular, punzonamiento, zapatas); SO5 |
| 02 pórticos, 5 forjados (a, b con m = 2) | VS5; CO7; viguetas (C4); cortante circular (CO1-b); medianera y centradoras (CO5) |
| 03 losa maciza con hueco | CO3, CO4 (β, huecos, CO3-l) |
| 04 la vivienda, listados que faltaban | CO7; el `my` de la cubierta y P5 (`fase-lv.md` §2.1) |
| 05 sótano y núcleo | MU6 |
| 06 losa de cimentación (balasto 30 000 y 100 000) | LC-h |
| 07 pilares girados con punto fijo | PF-b |
| 08 desniveles (b, con pérgola) | DN-f; el viento de una planta sólo de vigas |
| 09 dos aguas (a losa, b viguetas) y 10 rampa | LI-j, LI-a, LI-e |
| 11 pórticos de acero | AE |
| 12 recuadro con voladizo (opcional) | el efecto de nudo de P5 (`fase-lv.md` §2.1); sin proyecto del motor todavía |

Las preguntas sobre CYPECAD (imperfección global, horizontal de la losa de cimentación, punto fijo girado, cargas y canto de los inclinados…) van en su apartado 7.

**Visto al montarlos** (el motor calcula los 15 con el equilibrio comprobado, y los 7 de hormigón donde hay que comparar armado se han pasado por `fem armar`): con los pilares de 30 del ejemplo 11 no había armadura de punzonamiento que cumpliera con el sismo en los de borde, ni tampoco con 40, y por eso la variante del armado (01a) va sin sismo. En los 01, 03, 05, 06 y 08 algo queda sin propuesta (el cortante de la losa en la cara de una viga junto a un pilar, sobre todo): es de lo que más interesa contrastar.

## Los dos primeros, comparados (2026-12-22)

Entregados el 01 (a, b y c) y el 02 (a y b), con CYPECAD 2027.a. Los listados se copian a `ejemplos/sombra cypecad/entregas/` (fuera de git), y en `validacion/sombra/encargo/`:

- `leer_entrega.py` pasa los listados a JSON;
- `entregado.ts` hace el modelo del motor con lo que **de verdad** se calculó (abajo), sin la imperfección global (CYPECAD no la aplica en hormigón);
- `comparar.ts <variante>` escribe `out_<variante>.txt`;
- `seccion_sismo.py` escribe `out_seccion.txt`.

### Lo entregado frente a lo pedido

- **Los dos:** HA-30 en vez de HA-25. Sin hoja de incidencias ni respuestas al apartado 7.
- **02:** la primera planta mide 3,00 m y no 4,00; aspereza I y no IV; los anchos de banda, cambiados entre X e Y; los pilares de fachada, con la cara exterior fija y las vigas enrasadas (eje a 5 cm); tensión admisible con sismo de 0,30 y no 0,20 MPa; las lineales de 7 kN/m, también en la planta baja; y el forjado, de 3,84 kN/m². En la 02B faltan «Esfuerzos y armados de pilares» y «Justificación de la acción sísmica». CYPECAD avisa de vigas que no cumplen.
- **01:** falta el armado del reticular. El listado de nudos es del segundo forjado.
- No hace falta repetirlos: la réplica lleva los mismos datos.

### Lo que cuadra

| | 01 reticular | 02 pórticos |
|---|---|---|
| Periodos de traslación | −0,7 y −0,4 % | +1,7 a +3,7 % (los listados) |
| Cortante sísmico por planta | +1,8 a +2,5 % | −2,0 a +0,5 % |
| Viento por planta | igual | +0,5 % |
| Axil de los pilares en la base | +0,3 a +2,3 % | +3 a +6 %; P4, P8 y P12, −3 a −6 % |
| Flecha de la losa (3 128 nudos) | 0,957 a 0,976 de CYPECAD | — |
| Pilares, momentos del sismo de su dirección | −3 % | −0,1 % |
| Pilares, momentos del viento | −3 a −4 % | diferencia mediana del 1–2 % |
| Segundo orden con viento (γz máximo) | 1,018 frente a 1,019; 1,038 frente a 1,038 con m = 2 | 1,036/1,055 frente a 1,033/1,052 |

En el 01, el momento de vuelco y los M_Pδ del viento coinciden hasta la última cifra del listado (±1): **SO6 queda contrastada con el viento.** El peso propio sale un 2–3 % mayor: CYPECAD usa 24,525 kN/m³ y no cuenta la losa sobre los pilares.

### Lo que no cuadra, con su causa

**SM-1 está corregida desde el mismo día** (`comprobaciones.md` §8.53); lo que sigue es lo que se midió antes.

- **SM-1, los pilares con sismo salen mucho más aprovechados aquí.** Con el armado de CYPECAD puesto en el 02A, P5 en la cubierta da 1,32 y CYPECAD, 0,73. **Las demandas son parecidas; cambia la comprobación de la sección.** Con una sección de fibras propia (`out_seccion.txt`):
  - los esfuerzos de CYPECAD dan su aprovechamiento con γc = 1,3 y γs = 1,0 en tres casos de cinco (71,2 por 72,7; 69,7 por 70,8; 74,2 por 75,7) y no con 1,5 y 1,15 (80 a 85). En los otros dos queda un 7–8 % por debajo. Su listado dice «γs, 1,00 a 1,15»;
  - nuestros esfuerzos, en la misma sección y con 1,5 y 1,15, dan 0,76, no 1,32. La diferencia es la fórmula (MEdy/MRdy)ᵃ + (MEdz/MRdz)ᵃ del CE A19 §5.8.9(4), con a = 1 para axiles bajos, más las excentricidades del módulo, que la sección de fibras no lleva.

  Es del lado seguro, pero en el 02A nos hace armar de más: P5 en la primera planta, 49,1 cm² frente a 17,1.
- **SM-2, CYPECAD combina los modos con |xᵢ·xⱼ|.** Los 32 cortantes de pilar mirados salen con la CQC en valor absoluto y no con la de signo. Por eso sus esfuerzos «de la otra dirección» son grandes y los nuestros, casi nulos (en el 01, −98 %). Lo nuestro es la CQC de la norma; lo suyo, más conservador.
- **SM-3, el segundo orden con sismo:** nuestro coeficiente es el doble. CYPECAD no multiplica los desplazamientos por μ, **al revés de lo anotado en SO-d.** Lo nuestro sigue el art. 3.8 de la NCSE-02 y queda del lado seguro: en el 02B, γz de 1,048 y 1,072.
- **SM-4, las vigas planas del 01 llevan menos cortante junto al pilar** (mediana de −38 %; P4, 40 kN frente a 115). El M− coincide (−0,5 %) y el M+ sale un 13,6 % menor. **Explicada el 2026-12-22** (abajo): el cortante de CYPECAD en la cara depende de dónde cae la última barra de su emparrillado. Destapó dos fallos en el punzonamiento y el cortante de la losa junto a los pilares de borde.
- **SM-5, las vigas del 02:** cortantes iguales (−0,1 %), M− de +7 % y M+ de −13 % en persistentes. Cuadra con una redistribución de momentos en CYPECAD, pero el «Listado de coeficientes» no la dice. **Sin confirmar.**
- **SM-6, el pilar central del 01** toma más de lo horizontal (hasta un +46 % en F2 y F3; con el viento son 3,6 kN·m) y los de borde, menos. Es lo ya visto en `viento-sismo.md` §14.2, la huella rígida.

### SM-4: el cortante de las vigas planas junto al pilar

Medido con 1,35·(PP + CM) + 1,5·Qa, sin viento, en `cortante_vigas.ts` (el motor, `out_cortante_vigas.txt`) y `cortante_emparrillado.ts` (los tres forjados con barras a un tercio del intereje, como la memoria de CYPECAD; `out_cortante_emparrillado.txt`).

**Al pilar le llega lo mismo.** El axil de los pilares en la base coincide a ≤ 2,3 %. Cambia cuánto entra por la viga y cuánto por la losa.

**El valor de CYPECAD en la cara es de su discretización:**

- en sitios equivalentes por simetría da 53,6 / 55,0 / 84,2 / 84,7 / 114,8 / 115,2 / 124,1 / 125,0 kN (los pilares de borde de F1);
- con su torsor máximo a 0,21 m de la cara (la última barra de la losa) da unos 55 kN y 17 kN·m; con él a 0,05 m, unos 115 kN y 45 kN·m;
- el emparrillado propio lo reproduce en F3: 54,6 kN hasta la última barra, a 4,7 cm de la cara, y 89,4 después. Moviendo la retícula, el valor en la cara va de 51 a 99 kN en F3 y de −19 a +39 en F2. Los 105–117 kN de CYPECAD en F2 no se han reproducido: el emparrillado se queda en 39.

**Lo que hace el modelo, con láminas o con barras.** En F1 y F2 el pilar empotra la losa en sus 40 cm y al lado la viga, con la torsión ×0,1, la deja girar. En ese cambio de apoyo la placa elástica da un par local: la losa empuja de más en el pilar y la viga tira hacia arriba a su lado. En F3, con la cabeza al 0,3, casi no sale. En P4 (kN):

| | Salto de axil | Losa en la huella, h = 0,75 / 0,375 / 0,25 | Salto de axil menos las dos vigas a 0,5 m de la cara |
|---|---|---|---|
| F1 | 289 | 350 / 321 / 309 | 257 / 228 / 237 |
| F2 | 291 | 376 / 346 / 333 | 268 / 235 / 247 |
| F3 | 283 | 192 / 177 / 169 | 195 / 186 / 179 |

La losa pasa al pilar más de lo que le llega, no converge deprisa con la malla y crece al bajar la torsión de la viga (con J ×1, 224 kN en F2; con ×0,001, 421).

**La viga, sin consecuencia práctica en este modelo.** Los cercos propuestos (cØ6/150 de 3 ramas, por la separación transversal) resisten unos 114 kN, calculados a mano con d = 258 mm y cot θ = 2. CYPECAD da como mucho 125, y sólo en la misma cara; lo que entra a menos de un canto útil de un apoyo directo no pide cercos (CE A19 §6.2.1(8), para cargas repartidas). No se generaliza: una viga con menos cercos hay que mirarla.

**Lo que sí está mal** (el alcance de SM-4a, corregido con el 03, abajo):

- **SM-4a, el punzonamiento de los pilares con vigas planas mezcla dos cuentas:** la fuerza es sólo la de la losa en la huella (CO4-a) y el perímetro crítico es el entero, que cruza también las vigas. Con el par local de F1 y F2 la fuerza sale alta (con viento, 415–420 kN de los 280 que llegan al pilar, y los ocho piden cercos); sin él, en la cubierta, **sale baja, del lado inseguro**.
- **SM-4b, el cortante de la losa en la cara de la viga delante de un pilar tan ancho como ella.** La franja que tiene el pilar delante (L-F1:Y9) da 457 kN/m, que por sus 0,72 m son los 330 kN que entran en el pilar, y no en la viga. Se comprueba como cortante de losa (3,39: es el «L-F1 no cumple» de abajo) y otra vez como punzonamiento. LV2 §14 quita esa ventana sólo si la huella cruza la cara de la viga, y aquí va enrasada. Del lado seguro.

### El 03, la losa maciza (2026-12-22)

HA-30 en vez de HA-25; lo demás, lo pedido. Sin viento ni sismo. **En CYPECAD no se dimensiona ninguna viga** («No se ha podido dimensionar el pórtico») y no cumplen a punzonamiento 6 pilares en F1 y 8 en la cubierta. `out_03.txt` y `out_03-h0.25.txt`.

**El análisis cuadra:** peso propio +3,0 %, CM +0,5 %, Qa +1,2 %; axiles en la base de −0,4 a +2,8 %, y P5 (junto al hueco), +5,2 %; flecha en 1 914 nudos, 0,90 a 1,00 de CYPECAD con h = 0,75 y 0,95 a 1,04 con 0,25. En las vigas, lo mismo que en el 01 y el 02: M− −5 %, M+ −17 % (SM-5; el «Listado de coeficientes», que aquí sí viene, sólo trae combinaciones) y cortante −30 %.

**En su mapa de cortantes, la losa de CYPECAD también se concentra en la cara de los pilares de borde** (hasta 400–490 kN/m en Planta 1), como la nuestra. Sus vigas llevan además su propio pico.

**El punzonamiento** (`punzonamiento.ts`, `out_punzonamiento.txt`). La tensión de CYPECAD, por su perímetro y su canto útil, es **todo el salto de axil del pilar** por un β de 1,02 a 1,18 en los pilares interiores y en los de borde de las plantas bajas, y de 1,4 a 1,5 en las esquinas y en los bordes de la cubierta (P3 y P9 de F1 del 03, 1,18 y 1,25). No descuenta las vigas, y comprueba también las esquinas. Con 1,35·G + 1,5·Q, vEd/vRd,c sin cercos en los pilares de borde:

| | CYPECAD | Hoy: la losa, en u1 entero | A: todo el salto, en u1 entero | B: el salto sin las vigas a 2·d, en u1 sin su ancho |
|---|---|---|---|---|
| 01, F1 y F2 | 0,88–0,90 | 1,01–1,10 | 0,83–0,84 | 1,03–1,08 |
| 01, cubierta | 1,14 | **0,62** | 0,91 | 0,86–0,87 |
| 03, F1 | 0,94–1,13 | 1,07–1,50 | 1,04–1,19 | 1,17–1,53 |
| 03, cubierta | 1,28–1,45 | **0,56–0,84** | 1,00–1,22 | 0,85–1,14 |

A y B llevan el β de la comprobación de hoy, así que son aproximadas: al hacerlo, β tiene que salir de los momentos de todo el nudo. En los pilares interiores no cambia nada (0,90–1,22 frente a 0,94–1,27).

**SM-4b, también aquí:** L-F1 no cumple por la franja que tiene a P8 delante (L-F1:Y7, 2,07).

**Hecho el mismo día, por decisión del usuario** (`comprobaciones.md` §8.54; la tabla de arriba es la de antes, `out_punzonamiento-antes.txt`):

- **SM-4a, la cuenta A,** con β de los momentos de la losa y las vigas planas juntas, y con las esquinas comprobadas. Los bordes de F1 y F2 del 01 quedan en 0,88–0,90, como en CYPECAD; en las cubiertas se sigue por debajo (0,92 frente a 1,14 en el 01; 1,01–1,24 frente a 1,28–1,45 en el 03) por su β de 1,5, que el Código no pide cuando la excentricidad va hacia dentro.
- **SM-4b:** el cortante de la losa en la cara de la viga, sin lo que entra en el pilar enrasado. L-F1 cumple en los dos modelos.

**Los momentos de la losa** (`leer_mapas.py` y `momentos_losa.ts`, `out_momentos_losa.txt`; F1, 1,35·(PP + CM) + 1,5·Qa). De los colores de las dos capturas de momentos salen unos 9 750 valores, uno cada 10 cm:

- **La media a lo ancho de cada corte coincide:** en los cuatro vanos, de −3 a +2 % con h = 0,75; en las cuatro caras de la línea de pilares interior, de −2 a +7 %. Con h = 0,25, de +2 a +9 %.
- **Junto a las vigas de borde,** con h = 0,75 el negativo medio sale un 50 % mayor (−9,3 frente a −6,2 kN·m/m según X, a 20 cm de la cara) y con 0,25, un 5 %: es de la malla, del lado de la seguridad.
- **Los picos no se pueden comparar:** junto a P5 y en las esquinas del hueco son singulares (en el mapa de CYPECAD, −157 kN·m/m a 10 cm de −35).

**El hueco junto a P5, en el punzonamiento:** reduce el perímetro crítico un 18 %, y el nuestro (3 471 mm) es el de CYPECAD (3 518) con la misma diferencia que en los demás pilares (−1,0 a −1,3 %), que es la del canto útil (210 frente a 215 mm).

**El armado de la losa** (leído en el DWG; mm²/m, base más refuerzo, F1, cara superior según X): CYPECAD lleva una base de Ø12/250 (452) y refuerzos a 250 mm; nosotros, Ø10/150 (524).

| | CYPECAD | `fem armar` |
|---|---|---|
| Sobre P5 | 1 709 en la franja del pilar, de 1 256 a 904 a los lados | 1 429 en 2 m |
| Sobre P4 (borde) | 1 256 | 1 864 en 1 m |
| Vanos, cara inferior según X | 452 a 766 | 524 |

En P4 se arma de más por la malla de 0,75, como arriba. No se ha medido el peso total de los refuerzos de CYPECAD.

**Pilares y zapatas:** los pilares de CYPECAD llevan 8Ø12 en todos los tramos y trabajan como mucho al 59 %; `fem armar` pone 4Ø12, la mitad, y llega al 92 % (P4). Las zapatas, con los mismos lados a 0–15 cm (P5, 2,00 × 2,00 × 0,40 en los dos) y con 30–35 cm de canto por nuestros 40 en las demás.

**Del 03 no queda nada por mirar** salvo el armado de las vigas, que CYPECAD no pudo dimensionar.

### El armado, propuesto por `fem armar`

- **01A:** cumplen los 27 tramos de pilar, los 24 vanos, las losas, los 27 punzonamientos (ninguno pide armadura) y las 9 zapatas. Antes de SM-4a y SM-4b eran 15 punzonamientos (8, con armadura) y L-F1 no cumplía. Los pilares llevan 0,80 veces el acero de CYPECAD (sin sismo), y las zapatas miden de 5 a 10 cm menos de lado, con 40 cm de canto por 30 en las de esquina.
- **02A:** cumplen los 60 tramos, los 85 vanos, las 12 zapatas y las 3 centradoras. Los pilares llevaban 1,30 veces el acero de los de CYPECAD, por SM-1; corregida, 0,87.
- **Sin comparar:** el armado de las vigas, el punzonamiento y las parrillas, barra a barra.

## Las cubiertas de madera de CYPE 3D (2026-12-22)

En la misma entrega hay seis cubiertas de barras: parhilera, parhilera con tirante, con tirante y cuadral, par y nudillo, par y nudillo ochavado, y pendolón (ésta sin calcular). Son de GL24h, menos la 02, que es de C24. La 03, la 04 y la 05 traen el listado en texto; la 01 y la 02, en PDF (unas 2 500 páginas cada una; se leen por la posición de las palabras, `leer_pdf.py` y `leer_tsv.py`).

**Los esfuerzos coinciden en las cinco.** `validacion/sombra/madera/comparar.ts` las monta en el motor (1 094 barras) y las compara barra a barra, en todas las estaciones del listado: axiles a ≤ 0,03 kN, momentos a ≤ 0,05 kN·m y desplazamientos a ≤ 0,05 mm (`out_madera.txt`). Es el redondeo del listado. **Con una reserva:** los extremos articulados se leen de los resultados y, salvo en la 04, las cargas salen de las diferencias de N, Vy y Vz entre estaciones, porque falta su listado. Comparadas, las hipótesis de peso propio y de sobrecarga (la de nieve carga lo mismo); el sismo, no.

**Las comprobaciones, también** (`comprobar.ts`, `out_comprobaciones.txt`). Las traen la 01, la 02 y la 04. Se han escrito aparte las fórmulas del CTE DB SE-M (tracción, compresión con pandeo, flexión, flexión esviada, cortante, torsión y las combinadas) y se aplican a los esfuerzos del motor:

- con las combinaciones persistentes, el aprovechamiento de la barra es el de CYPE en 530 de 595, a ≤ 0,6 puntos de %;
- en 47 manda el sismo, que aquí no se rehace modo a modo: lo de CYPE cae entre lo persistente y una cota con todos los signos. No es una comprobación fina;
- en 18 no coinciden: en 17 lo de aquí sale por encima, 15 por menos de 1,5 puntos y dos por 7 (N133/N2 y N134/N2 de la 04: 61,2 frente a 68,3 %). En ésas CYPE da la tracción con flexión en un punto interior (x = 0,361 m) y no en el extremo, donde con sus propios esfuerzos sale 67. No se sabe por qué; las dos cumplen. En la otra (N147/N1), lo de CYPE sale 0,8 puntos por encima;
- no cumplen las mismas 12 barras de la 04, con los mismos números (de 128 a 164 %): son los seis pares de 200 × 140 de las tres formas con nudillo, a flexión junto a él.

**Criterios de CYPE, para un módulo de madera:** kmod de la carga más corta de la combinación (la nieve, «duración media»); γM también en sismo (1,25 y 1,30, no 1,0); kcr = 0,67; kh en flexión y en tracción; el término cuadrático del axil sólo si λrel ≤ 0,3 en los dos planos; el pandeo, con la longitud de cada barra entre nudos (β = 1), sin mirar la pieza entera; sin vuelco lateral (longitud nula); y cortante con torsor, sumando los dos aprovechamientos («criterio de CYPE», no está en el DB). La 01 llama «maciza» a la escuadría de 100 × 100, pero la calcula como laminada GL24h.

**La 03 y la 05 no traen comprobaciones.** Con las fórmulas de aquí y las persistentes cumplen todas sus barras (la mayor, 87 y 83 %). En la 05, la cota del sismo pasa del 100 % en cuatro: habría que mirarlas en CYPE.

**Para qué sirven:** de oráculo para un módulo de madera (CTE DB SE-M), que el programa no tiene. El motor ya calcula estas estructuras; lo que falta es comprobarlas. `comprobar.ts` es el borrador de sus fórmulas.

**Lo que hay que arreglar en ellas antes de usarlas para eso:**

- ninguna lleva viento, que en una cubierta ligera suele mandar;
- el listado da las flechas pero no las compara con ningún límite, y son grandes: L/120 en la 04, L/125 en los cabios de la 01 y L/163 en los de la 02, elásticas (sin fluencia) y sumando la sobrecarga de mantenimiento y la nieve;
- no hay resistencia al fuego, ni uniones, ni compresión perpendicular en los apoyos y los ensambles;
- en la 04, casi todos los apoyos deslizan en su plano (primer modo de 4,58 s y 101 mm con el sismo);
- en todas, el nudo N4 está 3 cm fuera de su línea (x = 5,031 y no 5,061).
