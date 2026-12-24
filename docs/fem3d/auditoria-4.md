# Cuarta auditoría: las losas inclinadas (fase LI) (2026-12-11)

**Cierre de los pendientes de la cuarta auditoría en §15.** Las valoraciones de las pasadas anteriores se conservan como historial.

## 1. Alcance y método

- **Qué se auditó:** corrección y fallos silenciosos (un resultado erróneo presentado como válido) de la fase LI (`losas-inclinadas.md`: cubiertas inclinadas, rampas, sus resultados, su comprobación y los paños de viguetas inclinados), en el commit `7a45a29`. No estilo, rendimiento ni el aspecto de la app. LI6 es una propuesta aparcada y no entra.
- **Cómo se hizo, y por qué queda incompleta.** Se empezó como la auditoría 3, con seis parcelas y un auditor por parcela (`auditoria-4/LEEME.md`). Agotaron el límite de uso de la cuenta antes de acabar y el usuario los paró. Lo que sigue es:
  - lo que dejaron medido (scripts y salidas en `auditoria-4/l1` … `l6`; tres informes parciales, en `l2`, `l5` y `l6`);
  - la repetición de sus scripts por el coordinador (columna «Rep.»: **sí** = vuelto a ejecutar con la misma salida; **no** = sólo la salida del auditor);
  - cuatro pruebas propias del coordinador, en `auditoria-4/c/`, sobre lo más arriesgado que nadie había mirado.
- **Método:** cada sospecha se reprodujo con un script contra una cuenta a mano, un invariante o un cálculo de referencia antes de darla por hallazgo; lo no reproducido va como **plausible**. Lo declarado en `losas-inclinadas.md` no es hallazgo salvo que su efecto sea mayor que el dicho o quede del lado inseguro sin aviso.
- **Gravedad:** grave = resultado erróneo que sale sin aviso en un caso que un usuario puede dibujar; medio = caso no cubierto, resultado dudoso o lado inseguro acotado; leve = sin efecto por defecto o documental.
- **Línea de base:** las 147 pruebas de la fase (17 ficheros) pasan. El ejemplo `ejemplos/app/viviendas.json` valida, calcula, se revisa y se arma de extremo a extremo.
- **Lo que no se llegó a mirar** está en §7, y es bastante: esta auditoría no da por buena la fase en esas partes.
- Los scripts importan del repo por ruta relativa y se lanzan desde la raíz (`bun docs/fem3d/auditoria-4/<parcela>/<script>.ts`). La auditoría no tocó nada más del repositorio.

## 2. Veredicto

- **La mecánica de la losa inclinada cuadra.** El plano y la cota de cada nudo, el peso y las cargas de superficie (real y en proyección), el equilibrio, el corte de las franjas con su ancho real, su axil y su rasante (también con el modelo girado 30° en planta), la frontera de pares de la comprobación (idéntica a la fuerza bruta), lo que la losa pasa a los pilares y las costuras de la rampa bien dibujada dan lo de las cuentas independientes.
- **Lo que falla está alrededor:** lo que rodea a la losa inclinada y sigue suponiendo el plano horizontal de la planta (la longitud de los pilares, los muros, el sismo), y lo que el compilador acepta sin exigir (una rampa que no se cose, un faldón que sube más que su planta).
- **5 graves, 12 medios y 8 leves.** Los graves:
  - A4-1: un lado de una rampa que no encuentra con qué coserse queda libre sin ningún aviso; la rampa calcula como una ménsula;
  - A4-2: un faldón (o una rampa escrita en la planta de abajo, subiendo) que llega a la cota de la planta de encima deja un tramo de pilar de longitud nula o invertido, y el cálculo sale «válido»;
  - A4-3: el pandeo de un pilar de acero bajo la cubierta se comprueba con la altura de la planta y no con su longitud real (6,60 m comprobados como 3,00: 0,60 «cumple» donde sale 1,86);
  - A4-4: las franjas y la comprobación de un muro bajo la cubierta sólo llegan a la cota de la planta: el hastial (hasta el 37 % del muro) no se lee, y el muro sale «cumple» sin pendientes;
  - A4-5: con el sismo del programa, los pilares bajo la cubierta inclinada se quedan sin acción sísmica (−97 %); hay un aviso, pero no dice eso.
- **El patrón de la auditoría 3 se repite** (A4-1, A4-3, A4-4, A4-5, A4-9, A4-16): algo sale «cumple» o «válido» cuando parte de ello no se ha calculado o comprobado como es.
- **Ningún hallazgo afecta a los modelos sin losas inclinadas.**

## 3. Hallazgos graves

### A4-1 · Un lado de una rampa que no encuentra con qué coserse queda libre, sin ningún aviso. CONFIRMADO. Rep.: sí (L2-1, y `c/rampa_al_reves.ts`)

- **Dónde:** `losas.ts:538-556` (sólo son costuras los lados enteros en la cota de una planta, a 1e-6 m), `losas.ts:1029-1033` (sin capa de planta o sin trazo, se salta en silencio), `losas.ts:1370-1386` (un nudo de la costura sin compañero es un nudo propio de la rampa) y `validar.ts:1231-1244` (es rampa en cuanto su punto más bajo llega a la planta de debajo; no se exige que quede cosida).
- **Escenarios** (rampa de `src/pruebas/rampas.ts`, 6 × 4 m al 50 %, h = 0,75; peso propio):

  | escenario | diagnósticos | nudos del lado sin coser | flecha de la rampa |
  |---|---|---|---|
  | control (cosida a las dos losas) | ninguno | 0 | −7,7 mm |
  | el arranque, en la cota de la planta de debajo, sin losa, viga ni apoyo | **ninguno** | 7 de 7 | **−71,1 mm** |
  | la losa de abajo no llega al arranque | **ninguno** | 7 de 7 | −70,8 mm |
  | la losa de abajo cubre media costura | **ninguno** | 4 de 9 | −28,5 mm |
  | el lado bajo, oblicuo respecto a la pendiente | **ninguno** | (sin costura) | −59,7 mm |
  | rampa a la cota de la cimentación, sin nada en ella | **ninguno** | 7 de 7 | −70,7 mm |
  | el hueco de la losa de arriba, 10 cm mayor que la rampa | **ninguno** | 11 de 11 | −47,6 mm |
  | la rampa escrita en la planta de abajo, subiendo (propio) | **ninguno** | el borde alto, entero | (sujeta por sus pilares) |

- **Lado:** el modelo está en equilibrio y por eso el motor no protesta, pero no es la estructura dibujada: la rampa sale en ménsula del extremo cosido. La armadura del vano y la reacción del extremo libre, del lado inseguro; la losa de la que cuelga, sobrecargada.
- **La misma raíz en el editor (L5-3):** una rampa con el punto bajo dado por `dz` (lo que escribe la herramienta de la pendiente con desnivel −3) deja de llegar a la planta de debajo al cambiar su altura de 3 a 3,5 m. Sin otra losa que lo delate, compila sin avisos con el borde bajo a 0,5 m de la planta, sin coser.
- **Scripts:** `l2/costuras.ts`, `l2/uniones.ts`, `c/rampa_al_reves.ts` (casos 2 y 3), `l5/editor-plantas.ts`.
- **Corrección propuesta:** tras coser, por rampa: error si no tiene ningún lado cosido en la planta de debajo o ninguno en la suya; error (o aviso) por cada costura con nudos que no quedan compartidos, enlazados o apoyados, con el tramo en el mensaje. Y un aviso de «casi rampa»: una losa inclinada cuyo punto más bajo queda entre la tolerancia y un canto de la planta de debajo.

### A4-2 · Un faldón que sube hasta la cota de la planta de encima deja un tramo de pilar de longitud nula o invertido, y el cálculo es «válido». CONFIRMADO. Rep.: sí (L1 `s05`, y `c/rampa_al_reves.ts`)

- **Dónde:** `validar.ts` no limita lo que sube un faldón de una planta intermedia; `inclinarModelo` (`inclinacion.ts:270`) sube el nudo del pilar sin mirar el tramo de encima; el motor acepta la barra.
- **Escenario realista:** la rampa escrita en la planta de abajo, subiendo hasta la de arriba (lo natural para quien piensa «arranca en P0 y sube a P1»; LI2 la quiere en la de arriba, bajando), con dos pilares de C a P1 en su borde alto.
- **Medido** (`c/rampa_al_reves.ts`, caso 4): compila sin diagnósticos; la barra `PA1:P1` va de z = 6,000 a z = 6,000 con un offset de −0,25 m; `calcular` da **válido**; su axil, +90,8 kN (tracción) con el peso propio. El borde alto de la rampa no se une a la planta de arriba.
- **Lo mismo con un faldón en una planta intermedia** (L1, `s05` caso 6; la planta de encima, 3 m más arriba):

  | lo que sube el faldón en el pilar | tramo flexible del pilar de encima | cálculo |
  |---|---|---|
  | 1,80 m | 0,95 m | válido |
  | 2,70 m | 0,05 m | válido |
  | 2,95 m | −0,20 m | no válido (`modelo/offset-no-valido`) |
  | 3,00 m | −0,25 m (nudos a la misma cota) | **válido** |
  | 3,30 m | −0,55 m (barra invertida) | **válido** |

- **Lado:** un resultado sin sentido físico presentado como válido, en contra de la regla de oro 2.
- **Corrección propuesta:** en `validar`, error si un faldón deja a un pilar o a un muro que sigue hacia arriba menos de un mínimo de tramo libre (o si su contorno pasa de la cota de la planta de encima: «¿es una rampa? Se escribe en la planta de arriba»); y en el motor, que una barra con el tramo flexible invertido o nulo sea siempre un error, no sólo en un rango.

### A4-3 · El pandeo de un pilar de acero bajo la cubierta inclinada se comprueba con la altura de la planta. CONFIRMADO. Rep.: sí (L6, `pilares.ts`)

- **Dónde:** `src/compilador/consultas.ts:516` (`longitud: cotas[k] − cotas[k + 1]`: la del tramo, de cota a cota de las plantas) y `comprobar/pilaresAcero.ts:202` (`comprobarDemandaAcero(r, p, t.longitud, t.longitud, …)`).
- **Escenario:** cubierta a dos aguas al 60 % sobre pilares HEB 140: el pilar bajo la cumbrera mide 6,60 m y la planta, 3,00.
- **Medido:**

  | pilar | longitud usada | real | fila | aprovechamiento del programa | con la real | cumple (programa) |
  |---|---|---|---|---|---|---|
  | P4 (alero) | 3,00 | 3,00 | int2 | 0,702 | 0,702 | sí |
  | P5 (cumbrera) | 3,00 | 6,60 | Nbz | 0,570 | **1,807** | **sí** |
  | P5 | 3,00 | 6,60 | int2 | 0,595 | **1,858** | **sí** |
  | P2 (cumbrera, borde) | 3,00 | 6,60 | int2 | 0,752 | **2,296** | **sí** |

  Sin pendientes ni avisos.
- **Los pilares de hormigón no tienen el fallo:** usan `longitudLibre = cabeza.s − base.s`, que sale de las estaciones reales (6,10 m).
- **También con `t.longitud`:** el desplome d/h de la planta divide por 3,00 m para el pilar de 6,60 (del lado seguro: avisa de más).
- **Corrección propuesta:** que `longitud` del tramo sea la real, de nudo a nudo (la suma de sus barras), y repasar quién más la usa (desplomes, dibujo del armado, despiece).

### A4-4 · Un muro bajo la cubierta inclinada: sus franjas y su comprobación sólo llegan a la cota de la planta. CONFIRMADO. Rep.: propio (`c/muro_hastial.ts`)

- **Dónde:** `src/compilador/franjasMuros.ts:251`, `:284`, `:299` (`zc = cotas[m.kh]`: la cabeza es la cota de la planta) y `demandas/muros.ts` (los tramos entre forjados, de cota a cota). La malla del muro sí sigue al faldón (LI1).
- **Escenario:** `cubierta({ p, muro: true })`: un muro de 12 m a través de la cumbrera, con su cabeza subiendo hasta ella.
- **Medido:**

  | | horizontal | 30 % | 60 % |
  |---|---|---|---|
  | malla del muro: z máxima y área | 3,00 m; 36,0 m² | 4,80 m; 46,8 m² | 6,60 m; 57,6 m² |
  | franjas verticales: hasta | 3,00 | **3,00** | **3,00** |
  | franjas horizontales: hasta la cota | 3,00 | **3,00** | **3,00** |
  | parte del muro sin franjas | 0 | **23 %** | **37,5 %** |
  | estación «cabeza» de la franja central | z = 3,00 (la cabeza) | z = 3,00 (el muro llega a 4,80) | z = 3,00 (llega a 6,60) |
  | tramo de pandeo | 0 a 3 | 0 a 3 | 0 a 3 |
  | comprobación con lo propuesto | cumple, sin pendientes | **cumple, sin pendientes** | **cumple, sin pendientes** |

- **Lado:** el hastial no se lee ni se arma ni se comprueba; la altura de pandeo bajo la cumbrera es la de la planta (3,00 m por 4,80 o 6,60). El axil de la franja central en z = 3 pasa de −0,6 a −31,5 y −50,6 kN/m: el muro trabaja, y más arriba no lo mira nadie.
- **Corrección propuesta:** hasta que las franjas de los muros sigan la cabeza real, que un muro bajo una losa inclinada quede con un pendiente («la parte del muro por encima de la cota de la planta no se comprueba») y no «cumple»; después, llevar la cabeza de cada franja vertical a su cota real y añadir franjas horizontales en el hastial.

### A4-5 · Con el sismo del programa, los pilares bajo la cubierta inclinada se quedan sin acción sísmica. CONFIRMADO, con aviso que no lo dice. Rep.: sí (L6-1)

- **Dónde:** `src/motor/modal.ts:234-250` (la masa de fuera de un diafragma va al nivel más cercano; por encima del último, toda a él) y `compilar.ts:594-598` (el aviso `sismo/cubierta-inclinada`).
- **Medido** (`l6/sismo.ts`; EX+e; la referencia es la misma cubierta horizontal en la cota media de los faldones, con su diafragma):

  | | 1 forjado: programa | referencia | dif. | 2 forjados: programa | referencia | dif. |
  |---|---|---|---|---|---|---|
  | T1 (s) | 0,323 | 0,562 | −42 % | 0,531 | 0,668 | −21 % |
  | cortante en la base (kN) | 530 | 375 | +41 % | 738 | 492 | +50 % |
  | vuelco de las fuerzas equivalentes (kN·m) | 1 591 | 2 524 | **−37 %** | 4 075 | 4 492 | −9 % |
  | Σ\|V\| de los pilares bajo la cubierta (kN) | 7,5 | 274 | **−97 %** | 5,9 | 277 | **−98 %** |
  | \|M\| en la base del pilar central bajo la cubierta (kN·m) | 2,0 | 79,3 | −97 % | 1,2 | 80,0 | −98 % |
  | ux de la cumbrera (mm) | 11,7 | 31,3 | −62 % | 30,3 | 42,8 | −29 % |

  La masa total cuadra (Σ m·g es el peso a 1e-9). Con la cubierta más pesada, lo mismo.
- **Lado:** inseguro en todo lo que está por encima del último diafragma (pilares, vigas y losa de la cubierta: sin sismo), en el vuelco con un solo forjado y en el desplazamiento de la cubierta; seguro en el cortante y los momentos de la planta baja.
- **El aviso** dice que queda del lado inseguro «si la cubierta pesa mucho frente al forjado de debajo». Lo medido no depende del peso: esos pilares reciben el 3 % del cortante en cualquier caso, y Comprobación los da por comprobados en la situación sísmica.
- **Es la aproximación de LI-f,** decidida «hasta VS6»; el hallazgo es su tamaño y que el aviso no lo cuenta.
- **Corrección propuesta:** hasta VS6, o un error (como `sismo/sin-diafragma`), o que el aviso diga sin condiciones que lo de encima del último diafragma no recibe fuerza sísmica y que sus pilares queden pendientes en ELU-SIS. La alternativa barata: un nivel propio para la cubierta en el modal (su masa en su cota media).

## 4. Hallazgos medios

| # | Hallazgo | Lado | Rep. | Origen |
|---|---|---|---|---|
| A4-6 | No hay estación de franja en la cumbrera (el lado que comparten dos losas): el momento negativo se lee a 0,15–0,25 m | inseguro, sin aviso | sí | L3 |
| A4-7 | Una cubierta girada en planta con las coordenadas al milímetro no compila (`planos-no-casan` por 1e-10 m; `eje1-inclinada` por 0,0003°) | error que no orienta | sí | L1, L5-1 |
| A4-8 | El viento del programa en una cubierta de viguetas inclinadas va entero a la cabeza de un pilar | dudoso, sin aviso | sí | L6-2 |
| A4-9 | Las vigas bajo paños de viguetas inclinados llevan axil y se comprueban sin él (`axilSinValor`) | inseguro, acotado | sí | L4 |
| A4-10 | Una carga parcial en un pilar bajo el faldón cambia de sitio y de tamaño (posiciones por Lr/Lf) | carga errónea, sin aviso | sí | L1 |
| A4-11 | Las cargas lineales, las de `borde` (petos) y las de viga van por metro en planta | inseguro, sin aviso | sí | L1 |
| A4-12 | El metro del pilar, en las franjas según la horizontal, es de 1 m en planta (1/cos θ reales) | inseguro, acotado | sí | L3 |
| A4-13 | El empotramiento de cabeza (0,3) se aplica a la barra corta del pilar partido por una rampa | mixto | sí | L2-2 |
| A4-14 | Un pilar de acero partido por una rampa sale «cumple» sin pendientes (el de hormigón queda pendiente) | sin comprobar junto a la rampa | sí | L6 |
| A4-15 | Las vigas de una cubierta inclinada quedan todas pendientes por flexión lateral: no se pueden dar por comprobadas | no es silencioso | propio, L4 | C, L4 |
| A4-16 | La flexotracción de las vigas-tirante: del 2 al 7 % por debajo de un modelo de dos capas, sección a sección | **plausible** | no | L4 |
| A4-17 | «Estirar» cambia la pendiente de un faldón sin decirlo, y en dos casos deja un modelo que no compila | sin resultado erróneo | no | L5-2 |

- **A4-6.** Una franja acaba donde acaba su losa, y en ese borde no hay estación.
  - Con un muro o un apoyo lineal bajo la cumbrera (flexión cilíndrica, −wL²/8 = −22,5): la última estación está a 0,25 m y lee −18,1 con h = 0,75 y con 0,25; el corte directo por la cumbrera, −22,3: **−19 a −21 %**. El valor leído es el correcto en su sitio; falta la estación del apoyo.
  - Sin nada bajo la cumbrera (lámina plegada entre pilares, 30 y 60 %): la franja lee −21,1…−22,9 y en la cumbrera hay −23,9…−26,2: **−11 a −13 %** con h = 0,75 y −4 a −7 % con 0,25.
  - **Es previo a LI:** con dos losas horizontales que comparten un lado sobre un apoyo pasa lo mismo (−12 y −20 %). En una cubierta inclinada pasa siempre, porque la cumbrera es siempre el borde de dos losas. Con una viga de hormigón bajo la cumbrera sí hay estación en su cara.
  - En las limatesas de una cubierta a cuatro aguas los momentos son pequeños (−4 kN·m/m en la limatesa; las franjas leen hasta 6,8 de Wood–Armer superior): sin efecto apreciable.
  - Scripts: `l3/c_cumbrera.ts`, `l3/c2_cumbrera_pilares.ts`. Corrección: una estación por fuerzas nodales en el lado que una losa comparte con otra (con el lado que toca), como en las costuras de la rampa.
- **A4-7.** `TOL_PLANOS` es 1e-10 m y la tolerancia del eje 1 es del mismo orden. Con la cubierta de prueba girada 30° o 17° y las coordenadas redondeadas a 1 mm, 0,1 mm o 1 µm (lo que da un DXF, V2c4-c), sale `losa/planos-no-casan` (de 1,3e-10 a 6,7e-7 m; con el plano por dos puntos, hasta 0,16 mm) o `losa/eje1-inclinada` (30° frente a 30,0003°). La herramienta de la pendiente da lo mismo en la cumbrera (2,3e-10 m, 0,20 mm y 0,42 mm con 30°, 17,3° y 45°). Sin girar, compila con cualquier redondeo. El mensaje pide «cortarse en el lado que comparten» y no dice que la diferencia es de décimas de milímetro. Scripts: `l1/s03_planos.ts`, `l1/s03b_redondeo.ts`, `l5/herramienta-pendiente.ts`. Corrección: una tolerancia ligada a ε_geom, con la cota del nudo compartido tomada de uno de los dos planos (o su media), y la del eje 1 en grados razonables, ajustando el eje al del plano.
- **A4-8.** `viento.ts:416-431` busca el punto de aplicación en un pilar del borde del paño «cuyo nudo va en el diafragma», y con el paño inclinado ese nudo ya no es de ningún diafragma; el reparto de LI-f (`cargas.ts:906`) sólo entra con losas. Una puntual de 27,8 kN con Mz = −17,1 kN·m en la cabeza de un pilar interior, sin ningún aviso. Las vigas de ese nudo: |Vy| lateral 11,9 kN y |Mz| 9,1 kN·m (0,08 y 0,03 con losas). El reparto entre pilares sale parecido; lo que queda mal es local. §13.1 dice que los paños se tratan como faldones. Script: `l6/viento2.ts`.
- **A4-9.** `consultas.ts:724`: el axil de una viga tiene valor si la planta tiene alguna **losa** con `plano`; los paños no cuentan. En la cubierta de viguetas al 30 %, las vigas llevan hasta +42,7 kN (tracción) y −64,2 kN, y su comprobación sale con 0 filas de flexotracción. Forzando el axil, las filas quedan en 0,47–0,94 en ese modelo (ninguna deja de cumplir), pero la tracción no se comprueba. Script: `l4/vigas.ts`.
- **A4-10.** `inclinarModelo` multiplica las posiciones de una carga de barra por lo que crece el tramo flexible, también en los pilares, cuya carga sigue por metro real. Una carga horizontal de 1 kN/m «de 0 a 1,5 m» en un pilar que pasa de 3,00 a 5,40 m: Fx = 2,94 kN (escrito, 1,5) con el brazo a 1,47 m (escrito, 0,75). Con el 100 %, 6,30 kN. Una carga a todo el pilar va bien. Script: `l1/s04_cargas.ts`.
- **A4-11.** Frente al metro real, al 30 % y al 100 %: lineal según la pendiente y carga de viga global, −4,2 % y −29,3 %; `borde` (un peto por todo el contorno), −1,9 % y −15,6 %. Las lineales están declaradas en §8.4; las de `borde` y las de viga, no. Un cerramiento sobre una viga inclinada o un peto pesan por metro real. Además, una carga de viga en ejes locales no gira con la viga (Fx = 0 donde serían 24 kN). Script: `l1/s04_cargas.ts`. Corrección: por metro real por defecto (o un campo `medida` como en las de superficie), dicho en la hipótesis.
- **A4-12.** F-h toma el metro centrado en el pilar. En las franjas que cruzan la pendiente, la ventana es de 1 m en planta: 1,044, 1,166 y 1,414 m reales al 30, 60 y 100 %, y el momento medio por metro real baja un **1,9 %, 6,9 % y 12,9 %** (h = 0,75; 1,4, 5,0 y 11,0 % con 0,375) respecto a la ventana de 1 m real. Script: `l3/d_pilares.ts`.
- **A4-13.** `piezas.ts:237-238`: el coeficiente interpola la matriz de la barra, así que en la barra de 1,5 m sobre la rampa no es el del tramo de 3 m. Frente al mismo pilar sin partir: momento de cabeza +36,7 % y desplome −2,6 %. Con α = 1 el pilar partido es idéntico al entero. Script: `l2/empotramiento.ts`.
- **A4-14.** El tramo de hormigón partido queda pendiente («las secciones junto a ella todavía no se comprueban»); el de acero, `cumple`, 0,645, sin pendientes. Script: `l6/pilares.ts`.
- **A4-15.** Las vigas de la cubierta se comprueban con flexotracción (axil de hasta 242 kN en la de prueba), pero quedan pendientes: «la viga tiene flexión lateral (Mz, Vy) que el módulo de vigas no comprueba» (CO2-h). Es honesto, pero en el ejemplo de la app (`viviendas.json`) deja 16 de 50 vanos sin cumplir con el armado propuesto. Sin diafragma, toda viga de cubierta tiene algo de flexión lateral.
- **A4-16.** Plausible: la fila de flexotracción va en la cara que tracciona por el momento, con el mayor momento de la zona y su axil. Un modelo de dos capas del auditor, en cada sección y combinación, da 1,02–1,07 donde la comprobación da 0,95–0,99 y «cumple». Puede ser el brazo simplificado del auditor. Sin confirmar. Script: `l4/vigasTirante.ts`.
- **A4-17.** `estirar.ts` conserva la cota de la cumbrera a propósito: al estirar el vano de un faldón de 6 a 7 m, pasa del 30 % al 25,71 % sin aviso. Con los planos dados por puntos interiores, o en una cubierta a cuatro aguas, el resultado no compila (`planos-no-casan`). Script: `l5/editor-estirar.ts`.

## 5. Hallazgos leves

| # | Hallazgo | Rep. | Origen |
|---|---|---|---|
| A4-18 | La banda del viento con dos cubiertas de perfiles distintos en la misma planta integra por el punto medio: −19,9 % de lo que añade la cubierta (−8,5 % de la banda) | no | L6-3 |
| A4-19 | Una carga lineal que cruza la rampa de borde a borde es `carga/fuera-de-losa`; §9.1 dice que va a la rampa | no | L2-3 |
| A4-20 | «Una carga de superficie de toda la planta (sin zona)» no existe (§9.1 y la hipótesis lo dicen); con una zona que cubre la planta, la rampa se queda sin carga (−25 %) con un aviso que no la nombra | no | L2-4 |
| A4-21 | Una losa propuesta sale «cumple» con aprovechamiento 1,447: es la fila `bending-over` («sección sobrearmada»), de estado aviso, con el acero que pide la tracción | propio | C |
| A4-22 | Un nudo de viga justo fuera del faldón (a menos del ancho de la viga más ancha) toma el plano prolongado: baja 4,5 cm bajo el alero | sí | L1 |
| A4-23 | Con h = 0,75 y pendientes fuertes, el axil de las estaciones de paso (por campos) es grueso: el momento global de la lámina plegada sale un 3,8 % (30 %) y un 12 % (100 %) alto; con 0,375, 1,3 y 2,1 % | no | L3 |
| A4-24 | El ce del viento de la cubierta, a la cota de la planta: −4 a −13 % frente al de la cumbrera (declarado en §10.6) | no | L6 |
| A4-25 | El desplome d/h de la planta de la cubierta divide por la altura de la planta para pilares más largos (avisa de más) | sí | L6 |

## 6. Lo que cuadra

| Qué | Contra qué | Tolerancia | Script |
|---|---|---|---|
| La pendiente se mide como \|∇z\|; el escalón entre dos planos se detecta desde 2e-10 m | cuenta a mano | exacto | `l1/s03_planos.ts` |
| Cargas de superficie: caso sin acción y de viento, real; caso Q, en proyección; zona parcial; trapecial y puntual en viga | resultante y punto de aplicación a mano, al 30 y al 100 % | 1e-6 | `l1/s04_cargas.ts` |
| Peso propio: losa por superficie real, pilares por su longitud real, descuelgue de las vigas por longitud real | a mano | 3e-13 | `l1/s04_cargas.ts` |
| Diafragma: un faldón unido a una losa horizontal (con su aviso), separado y unido por vigas, con un hueco y un pilar dentro, dos cubiertas separadas | nudos del diafragma en su cota, cálculo válido | — | `l1/s05_diafragma_mixtos.ts` |
| Trasladar la cubierta a 4 km del origen | compila igual | — | `l1/s03_planos.ts` |
| Rampa bien dibujada: costuras con todos sus nudos compartidos; sobre losa de cimentación; dos rampas; con vigas y pilares; arrancando de un muro; plantas no contiguas y hueco sin dibujar, error | invariantes | exacto | `l2/costuras.ts`, `l2/uniones.ts` |
| El pilar partido es el pilar entero (con α de cabeza = 1); su peso; sus cargas a lo largo | sin rampa; a mano | 0,00 %; 1e-10 | `l2/empotramiento.ts`, `l2/pilares.ts` |
| Cargas en la rampa: con `losa` y zona, `medida` forzada, puntual, apoyo y carga en el arranque | a mano | 1e-4 | `l2/cargas.ts` |
| El corte de las franjas en un faldón sobre tres apoyos, a 0° y girado 30°, del 10 al 100 %: M, V y N del apoyo intermedio | cuerpo libre | 4e-13 | `l3/a_corte.ts` |
| Estaciones de paso: M y N | viga inclinada | 0,7 % y 0,6 % | `l3/a_corte.ts` |
| Franjas a través de la pendiente: mx por metro real, ancho real, axil y rasante | viga de sección inclinada | 0,0 %; 1e-12 m; ≤ 1,9 % | `l3/a_corte.ts` |
| La frontera de pares (M, tracción) de la comprobación de la losa, en 13 modelos (dos y cuatro aguas, con vigas, reticular, con viento, con sismo, rampa) | fuerza bruta de todas las combinaciones y estaciones | 1e-16 | `l4/losas.ts` |
| Lo propuesto cumple en los 13 modelos, sin zonas sin refuerzo ni pendientes | — | — | `l4/losas.ts` |
| En conjunto, la comprobación de las macizas pide más acero que un modelo de dos capas sin Wood–Armer (×1,1 a ×2,1) | modelo de dos capas | — | `l4/losas.ts` |
| Lo que la losa inclinada pasa a los pilares: Σ Fz = la carga de la cubierta, con la misma razón al 0, 30 y 60 %; el pilar de cumbrera recoge las dos losas | invariante de CO4 | exacto | `c/punzonamiento.ts` |
| Viento: la banda con los triángulos del hastial (dos aguas, girada 17° y 30°, cuatro aguas); los ocho casos (ΣF y Mz) | fuerza bruta; reacciones | 0,1 %; 1e-9 | `l6/viento.ts` |
| Sismo: Σ m·g = peso de los casos de masa (también con rampa) | a mano | 1e-9 | `l6/sismo.ts` |
| Segundo orden: M_H con las cargas nodales del viento; sin nada que dependa de la pendiente | a mano | 1e-9 | `l6/so-ig.ts` |
| Imperfección: ΣH = θ·ΣP; un pilar partido cuenta una vez | a mano | 1e-9 | `l6/so-ig.ts` |
| Pilares de hormigón bajo la cubierta: longitud libre real | estaciones | exacto | `l6/pilares.ts` |
| Editor: Mover, Girar (90°, 30°, 37°, 17,3°) y Simetría en 5 modelos (40 casos): compila, mismos nudos, misma pendiente, mismo ΣFz | invariante | 1e-15 | `l5/editor-transformar.ts` |
| Editor: renombrar, borrar o mover de cota la planta que nombra el plano; copiar a plantas; renumerar | — | — | `l5/editor-plantas.ts` |
| La herramienta de la pendiente con coordenadas exactas (ortogonal, girada, cuatro aguas, trapecio, rampa) | compila, alero en la cota, pendiente exacta | 1e-9 | `l5/herramienta-pendiente.ts` |
| Cara de arriba del sólido y alámbrico de las losas a dos aguas | plano de los nudos del compilador | 0 | `l5/dibujo-vs-calculo.ts` (el script se corta después) |

## 7. Lo que no se ha mirado

La auditoría se paró a medias. No se da por bueno, ni por malo:

- **Los paños de viguetas inclinados (LI-h):** el reparto por la palanca, lo que reciben vigas y muros paralelos, voladizos y torsión de equilibrio, y el efecto de LI5-f, LI5-g y LI5-h. Sólo se vio su viento (A4-8) y el axil de sus vigas (A4-9).
- **La comprobación con tracción (LI-i), pieza a pieza:** la sección con tracción dominante frente a un cálculo independiente, los nervios del reticular (M + N·h/2), la rebaja del cortante, la fisuración, la guarda de la compresión, y el efecto de LI5-a…LI5-e. Sólo se comprobó la frontera de pares y el conjunto.
- **La losa horizontal unida a una inclinada** (`losa/empuje-en-diafragma`): si se comprueba sin su tracción y sale «cumple».
- **El reticular inclinado:** ábacos, peso y momento por nervio con los nervios según la horizontal.
- **`Consultas.viga` de las vigas inclinadas** (caras, luces, flecha, pares de la losa) y **los mapas** (regiones SPR en la cumbrera, el valor de un punto, la flecha).
- **`inclinarModelo` con otras opciones:** `planoForjado: "medio"`, `unionLosaViga: "eje"`, `rejilla: false`, tiras de borde, una losa vecina con `desnivel`, barras entre niveles, pilares apeados, apoyos lineales bajo el faldón. Y los muros en el compilador (umbral de `muro/cabeza-inclinada`, peso del trapecio).
- **El punzonamiento con la fuerza en el plano de la losa** (declarado sin hacer) y el pilar partido por una rampa.
- **Fuera del compilador:** el volumen del sólido frente al peso, el dibujo de vigas, pilares, muros, cargas y armado frente a los nudos (el script se corta tras las losas), la sensatez y la bajada tributaria, `fem resumen`, la skill, el esquema y la huella.
- **La nieve** (μ de cubierta plana con una cubierta inclinada) y la firma de los resultados guardados.
- **Ningún oráculo externo nuevo** (OpenSeesPy) más allá de los de la fase.

## 8. Orden de corrección propuesto

1. **A4-2 y A4-1:** que no compile lo que no es una estructura (el faldón que pasa de su planta, la rampa sin coser). Son errores de validación, baratos y sin riesgo para lo que ya funciona.
2. **A4-3:** la longitud real del tramo de pilar en las consultas (una línea y repasar sus usos).
3. **A4-4 y A4-14:** lo que no se comprueba, a pendientes (el muro bajo el faldón, el pilar de acero partido); después, las franjas del hastial.
4. **A4-5:** decidir con el usuario entre error, aviso sin condiciones con pendientes, o el nivel propio de la cubierta en el modal.
5. **A4-7:** las tolerancias de los planos y del eje 1; sin ello, una cubierta no ortogonal calcada de un DXF no se puede calcular.
6. **A4-6 y A4-12:** la estación en el lado compartido y el metro real del pilar.
7. **A4-8 a A4-11 y A4-13:** el viento y el axil con paños inclinados, las cargas por metro real y la carga parcial de pilar, el empotramiento del pilar partido.
8. Los leves, y acabar lo de §7.

## 9. Corregido el 2026-12-11: los cinco graves

A petición del usuario. Prueba: `src/comprobaciones/auditoria4.test.ts` (falla con el código de antes). Sin losas inclinadas, nada cambia.

- **A4-1, la rampa sin coser, es un error** (`losa/rampa-sin-coser`, en `compilar.ts` con `Losas.costurasRampa`):
  - si la rampa no tiene ningún lado entero en la cota de una de sus dos plantas;
  - si algún nudo de una costura no queda atado: compartido con otra losa o un muro, con una barra, un apoyo, un muelle o un enlace rígido. El mensaje dice cuántos nudos y en qué planta.
  - Los ocho escenarios de §3 dan el error; los de control (cosida a losas, a vigas, a un apoyo lineal, a la cabeza de un muro, a una losa de cimentación, dos rampas) compilan igual.
  - Dos avisos nuevos en `validar.ts`: `losa/llega-a-planta-de-encima` (un faldón que sube hasta la planta de encima: «si es una rampa, escríbala en la de arriba») y `losa/casi-rampa` (el punto bajo queda a menos de un canto de la planta de debajo, sin llegar: el caso del `dz` de L5-3).
- **A4-2, el pilar sin altura, es un error** (`pilar/sin-altura-bajo-inclinada`, en `compilar.ts` tras inclinar): un tramo de pilar cuyo nudo sube una losa inclinada y se queda con menos de 10 cm de tramo libre (`TRAMO_MINIMO_PILAR`), nulo o invertido. No se ha tocado el motor.
- **A4-3, la longitud real del tramo de pilar** (`Consultas.longitudTramo`): de nudo a nudo; con los nudos en las cotas de las plantas, el mismo número de antes bit a bit. El HEB 140 bajo la cumbrera sale ahora 1,858, «no cumple». El desplome de la planta (A4-25) sigue dividiendo por la altura de la planta.
- **A4-4, el muro bajo el faldón, a pendientes:** `DemandasMuro.sobreCabeza` (lo que la malla del muro sube sobre la cota de su cabeza) y, con él, un pendiente en `comprobarMuro`: el muro no sale «cumple». **Las franjas del hastial y su pandeo con la altura real siguen sin hacer.**
- **A4-5, el sismo bajo la cubierta inclinada, a pendientes** (decisión de Claude, confirmada por el usuario el 2026-12-22 (`decisiones-por-confirmar.md`): es la opción intermedia de las tres de §3):
  - `TramoPilar.sinSismo`: con el sismo del programa, el tramo cuya cabeza está fuera de los diafragmas en una planta con losas o paños inclinados;
  - los pilares de hormigón y de acero con ese tramo quedan pendientes («no está comprobado frente al sismo»);
  - el aviso `sismo/cubierta-inclinada` dice ya, sin condiciones, lo que queda del lado inseguro.
  - **No se ha corregido el reparto:** las vigas y la losa de la cubierta siguen sin acción sísmica y sin pendiente propio, y el vuelco con un solo forjado sigue bajo. La corrección de verdad es el nivel propio de la cubierta en el modal (o VS6).
- **De paso, A4-14:** el pilar de acero partido por una rampa queda pendiente, como el de hormigón.

## 10. Corregido el 2026-12-11: los medios

A petición del usuario. Pruebas en `src/comprobaciones/auditoria4.test.ts` («Los medios de la auditoría 4»). Sin losas ni paños inclinados y sin rampas, nada cambia, salvo lo que se dice en A4-6.

- **A4-6, la estación en el lado compartido** (`esfuerzosFranjas.ts`): el lado que una losa comparte con otra de su planta, perpendicular a la franja, da una estación de apoyo por fuerzas nodales en el extremo de la franja, sin las ventanas de los pilares que están en él.
  - Con un apoyo lineal o un muro bajo la cumbrera, la estación lee −22,58 (analítico, −22,50); antes, −18,1 a 0,25 m.
  - **Vale también para dos losas horizontales que comparten un lado** (era previo a LI). Las referencias congeladas de F, C5, CO3 y CO4 no cambian: ningún modelo suyo tiene dos losas con un lado común perpendicular a sus franjas.
  - De paso, un pilar en ese lado tiene ya su metro (la recta del lado atraviesa su huella y sirve de base al escalón). Y **un fallo previo, corregido:** en una estación por el escalón, el ancho en ábaco no contaba la huella, y junto a un pilar de borde de un reticular la estación salía como de nervio (la cubierta reticular de prueba no cumplía por eso: 4,31 en el metro del pilar de borde de la cumbrera; con el ábaco, 0,997).
- **A4-7, las tolerancias** (`inclinacion.ts`): dos planos casan hasta 1 mm (`TOL_PLANOS`; el punto compartido va a su media, y por debajo de 1e-10 m, como antes, bit a bit), y el eje 1 puede separarse 0,1° (`TOL_EJE1_INCLINADA`). La cubierta girada 30°, 17,3° y 45° con las coordenadas a 1 mm, 0,1 mm y 1 µm compila y calcula (`c/girada_mm.ts`); un escalón de 1 cm sigue siendo error.
- **A4-8, el viento con viguetas inclinadas** (`cargas.ts`): la puntual del viento del programa en una planta de paños inclinados sin losas se reparte entre los nudos de sus viguetas (por su área tributaria, con la misma fuerza y el mismo Mz), como en los faldones. El cortante lateral de las vigas del pilar que la recibía, de 11,9 a 4,2 kN.
- **A4-9:** el axil de las vigas tiene valor también con paños inclinados en la planta (`Consultas.viga`): sus filas de flexotracción salen.
- **A4-10:** las cargas parciales de un pilar bajo un faldón se quedan en su cota (Fx = 1,5 kN y brazo 0,75 m, lo escrito); en el tramo de encima de un faldón, bajan lo que sube su base.
- **A4-12:** el metro de un pilar es un metro real: en una maciza inclinada, 1/kn en planta (en un reticular, el intereje, que se mide en planta).
- **A4-13:** la barra corta de un pilar partido por una rampa lleva el empotramiento equivalente, α' = α·l/(α·l + (1 − α)·L) (el mismo muelle de giro en la cabeza). Frente al pilar sin partir, el momento de cabeza pasa de +36,7 % a −5 % (lo que queda es el cortante, que la fórmula no cuenta) y el desplome, a +0,3 %.
- **A4-14:** hecho con los graves.
- **Referencias congeladas regeneradas a sabiendas:** `congelado-li.json` (sólo el empotramiento de las barras de los pilares partidos), `congelado-li3.json` (`c/out_cambiosFranjas.txt`: en dos-aguas-30, 22 estaciones nuevas en la cumbrera, 2 que pasan a ser de cara y 8 que cambian ≤ 0,67 %; la rampa con pilares, ≤ 3,4 % por el empotramiento; dos-aguas-30-vigas, idéntica) y `congelado-li5.json` (las estaciones nuevas; todo sigue cumpliendo).
- **Sin hacer, para decidir con el usuario:**
  - A4-16: la flexotracción de las vigas-tirante, sin confirmar;
  - A4-17: que «Estirar» avise de que cambia la pendiente;
  - A4-15 no es un fallo (las vigas con flexión lateral quedan pendientes, CO2-h).

## 11. A4-11, decidida por el usuario el 2026-12-11: por metro real

Las cargas lineales, las de `borde` (petos) y las de viga sobre una losa, un paño o una viga inclinados van por metro real de su línea (`cargas.ts`): cada tramo, con lo que crece bajo su plano (`Inclinacion.trozosPeso`, partido donde cambia de faldón). Las de pilar y las de barra ya iban por metro real.

- **Medido** (`l1/s04_cargas.ts`): al 30 % y al 100 %, la lineal según la pendiente, el peto de borde y la carga de viga dan su total por metro real exacto (1,000000); la lineal según la horizontal no cambia.
- **Cambia el resultado** de los modelos que ya tenían esas cargas sobre algo inclinado: suben por 1/cos de la pendiente de su línea (+4,4 % al 30 %). Ninguna referencia congelada las tiene: todas salen idénticas.
- La hipótesis del cálculo y la skill lo dicen. Prueba: `auditoria4.test.ts`.
- **Queda (leve):** una carga de viga en ejes locales no gira con la viga inclinada: va vertical, ahora con su total por metro real (del lado seguro en vertical; falta la componente horizontal).
- **Corregido el 2026-12-24 (de la prueba de uso «casa 1»):** una carga lineal sobre una vigueta horizontal que acaba en la viga del borde de un faldón no compilaba (`cargas/perdidas`, 4,6e-5). La pendiente se medía lado a lado del arreglo, y el plano de una losa sigue un poco fuera de ella (`alcance`, para la viga de borde enrasada por fuera): el lado que acababa ahí salía inclinado, con dos factores distintos en la carga física y en la analítica. Ahora se mide una vez por recta dibujada, con `trozosPeso`, y las dos toman el mismo factor. Prueba: `inclinacion.test.ts`.

## 12. Segunda pasada: lo que quedó sin mirar en §7 (2026-12-11)

Hecha por el coordinador, sin subagentes; scripts en `auditoria-4/d/`. **Un hallazgo medio, corregido, y tres leves.**

### 12.1 Hallazgos

- **A4-26 (medio, corregido) · El nervio de un reticular inclinado cargaba su ancho en planta.** Los momentos de las franjas van por metro real y el intereje se mide en planta (LI5-g), pero el momento del nervio se sacaba con el ancho en planta de la franja (`demandas/losas.ts`). En las franjas a través de la pendiente (nervios según la horizontal), el momento, el cortante y la tracción de cada nervio salían bajos por 1/cos θ: **−4,2 % al 30 %, −14 % al 60 %, −29 % al 100 %**, del lado inseguro. Ahora el ancho es el real (`ancho·escala.n`). La referencia de LI5 se regeneró: la cubierta reticular al 30 % sigue cumpliendo con lo propuesto. Prueba en `auditoria4.test.ts`.
- **A4-27 (leve) · El peso esperado de A3 no cuenta el hastial de un muro** bajo la cubierta (ni lo que crecen pilares y vigas, LI5-2): −1,2 a −2,1 % sin muro y **−6,3 %** con un muro de 12 m bajo la cumbrera al 30 % (`d/out_opciones.txt`). El umbral del aviso es el 10 %: no salta ahí, pero con más muros o más pendiente daría un aviso falso.
- **A4-28 (leve) · La losa horizontal que recibe el empuje de una inclinada** (o de una rampa) va en el diafragma rígido: su tracción no se calcula y su comprobación sale sin pendiente. Hay aviso (`losa/empuje-en-diafragma`). Lo mismo, sin aviso, en una losa horizontal de una planta sin diafragma: tiene esfuerzos de membrana y se comprueba sin ellos.
- **A4-29 (leve) · Con las coordenadas al milímetro (A4-7), una lámina junto a la cumbrera puede quedar sola en su región SPR** (su plano difiere más de 1e-3 del de su faldón): su valor en los mapas va sin suavizar. Una lámina de 582 en dos de tres giros (`d/out_regiones_mm.txt`).

### 12.2 Lo que cuadra

| Qué | Contra qué | Resultado | Script |
|---|---|---|---|
| Nueve modelos (dos y cuatro aguas, con vigas, girada, reticular, viguetas en las dos direcciones, con muro) × ocho opciones (`planoForjado: "medio"`, `unionLosaViga: "eje"`, `rejilla: false`, `tirasBorde: false`, `refinoEsquinas: false`, h = 0,5, zona rígida 0) | compila, calcula y Σ Rz del peso propio | todos calculan; el peso no depende de la opción; `unionLosaViga: "eje"` con vigas de borde da su error de siempre (C2-c) | `d/opciones.ts` |
| Peso del reticular inclinado, de los paños y de lo que crecen los pilares | peso esperado de A3 + γ·A·Σdz de los pilares | exacto (12,15 kN de los tres pilares de cumbrera en todos) | `d/opciones.ts` |
| Paños de viguetas inclinados, en las dos direcciones, al 30 y al 60 %: Σ Rz de CM (real) y de Q (proyección) | a mano | exacto | `d/viguetas.ts` |
| Una vigueta según la pendiente: suma de cortantes de extremo y diferencia de axiles | q·s·L en planta y q·s·L_real·sen θ | exacto (10,125 kN; 3,038 y 6,075 kN) | `d/viguetas.ts` |
| Vigas inclinadas en `Consultas.viga`: estaciones reales, media anchura del apoyo a lo largo de la viga (0,157 = 0,15/cos), luz entre caras real (5,951), flecha por vano | a mano | correcto | `d/vigas.ts` |
| Regiones SPR: un faldón, una región (son coplanarias por construcción); no se suaviza a través de la cumbrera | 4 regiones en la cubierta con vigas | correcto | `d/regiones_mm.ts` |
| Lo que la losa pasa a los pilares (punzonamiento): Σ Fz | la carga sobre la losa (12,3 × 12,3 m) | exacto al 0, 30 y 60 % | `c/punzonamiento.ts` |

- **El reparto entre pilares** de una cubierta inclinada no es el de la horizontal por 1/cos θ: el pilar de cumbrera pierde del 2 al 22 % y los de alero ganan (más con las viguetas según la horizontal). Es la acción de pórtico de las vigas inclinadas, la misma que LI1 midió con losas; no es un fallo.

### 12.3 Revisado leyendo el código, sin hallazgo

- **La comprobación con tracción (LI-i):** el momento equivalente M + N·h/2 toma el canto entero (el brazo exacto es d − h/2: del lado seguro); se evalúa en la frontera de pares, donde está su máximo; una cara sin flexión con tracción lleva N·h/2 (más que la tracción pura repartida en las dos caras). La rebaja del cortante, 0,15·N/Ac·b·d, con la mayor tracción de la estación (no la concomitante: del lado seguro). La fisuración, con Mcp + Ncp·h/2.
- **Sigue declarado y sin hacer:** el cortante con cercos sin la tracción (LI5-d), la compresión sin contar y su guarda (LI5-b), y el punzonamiento sin la fuerza en el plano de la losa (§12.5 del plan).

### 12.4 Pendientes de la segunda pasada, revisados en §15

- La bajada tributaria con cubiertas inclinadas y el volumen del sólido frente al peso, más allá de sus pruebas.
- El dibujo de vigas, pilares, muros, cargas y armado frente a los nudos del cálculo (el script de la primera pasada se corta tras las losas).
- La nieve: el μ que da el programa es el de cubierta plana; con más de 30° es menor, así que queda del lado seguro salvo las acumulaciones, que no se miran.
- `desnivel`, barras entre niveles, pilares apeados y apoyos lineales junto a una losa inclinada.
- Un oráculo externo nuevo, las pruebas de `app/` y los bancos de Chrome.

## 13. Los tres leves de la segunda pasada (2026-12-12)

Scripts y salidas en `auditoria-4/e/`; pruebas en `src/comprobaciones/auditoria4.test.ts` (26).

- **A4-27, corregido.** El peso esperado de A3 (`pesoPropioEsperado`, `src/agente/sensatez.ts`) cuenta ya lo que crecen las piezas bajo un faldón, con `inclinacionFisico`: cada tramo de pilar, la altura más lo que sube su cabeza menos lo que sube su base (en el eje del tramo que llega a cada nudo); las vigas, por su longitud real, partidas en la cumbrera, **y su solape con el forjado (C2-g) con la misma longitud** (medido: el compilador lo descuenta por metro real); y el hastial de un muro, la integral de lo que sube su cabeza a lo largo de su eje. En los nueve modelos de §12.2 con sus ocho opciones, el esperado es el calculado (0,00 % en las 69 que calculan, también con el muro: antes −6,35 %; `e/out_opciones_despues.txt`). Sin losas ni paños inclinados, los mismos números. De paso queda cerrado LI5-2.
- **A4-28, corregido (decisión de Claude, confirmada por el usuario el 2026-12-22 (`decisiones-por-confirmar.md`)).** `EsfuerzosFranjas.empuje(losa)` y `Consultas.empujeLosa`: una losa horizontal recibe el empuje si en su planta hay un faldón (losa o paño inclinados) o se cose a ella una rampa.
  - **Con diafragma rígido en la planta** (`"diafragma"`): la tracción no se puede calcular (el diafragma impide la deformación de membrana), así que la losa queda **pendiente** en su comprobación («recibe el empuje de un forjado inclinado y su planta tiene diafragma rígido…»), y no «cumple». El aviso `losa/empuje-en-diafragma` lo dice y da el remedio: la planta sin diafragma.
  - **Sin diafragma** (`"membrana"`): sus franjas llevan el axil y el rasante como las de una inclinada (`escala` 1 y 1), y la comprobación de LI5 se le aplica entera (flexión con tracción, cortante rebajado, fisuración, guarda de compresión). En la cubierta mixta de prueba (A horizontal, B al 30 %), 271 kN/m de tracción en A junto a la línea común (`e/out_empuje.txt`).
  - Una losa horizontal de una planta sin forjados inclinados ni rampas no cambia: los mismos bits (las referencias congeladas, idénticas). **Queda fuera:** la losa horizontal de una planta sin diafragma y sin forjados inclinados, que también puede tener esfuerzos de membrana (por las vigas y los pilares); no era de esta fase.
- **A4-29, mal diagnosticado: no es un fallo.** La lámina suelta no lo está por su plano. Es una astilla de 7,5 cm en la esquina exterior de la losa, dentro de la huella del pilar de esquina salvo por menos de 1 mm (el redondeo de las coordenadas deja su vértice de fuera sin ser rígido): sus dos vecinas son rígidas y no tiene con quién formar región. Sus esfuerzos son nulos (|M| ≤ 0,002 kN·m/m y |N| ≤ 0,04 kN/m, frente a 37 y 250 de máximo en las demás; `e/out_suelta.txt`), así que no da ningún pico en los mapas. Se probó antes unir a su vecina las regiones de pocas láminas casi coplanarias (seno ≤ 5e-3): no cambiaba nada, y se deshizo. El motor no se toca.

## 14. A4-5, el graderío que se daba por cubierta suelta (2026-12-15)

**Sustituido el 2026-12-24 por VS6** (`viento-sismo.md` §15): la masa de un forjado inclinado vibra en sus nudos, y ya no hay pilares sin comprobar ni nota.

De la prueba de uso con un edificio real (cinco niveles, con graderíos inclinados que bajan desde el forjado de N2): 67 tramos de pilar salían «sin comprobar» frente al sismo («sujeta una cubierta inclinada sin diafragma rígido»). La regla de §9 miraba sólo si la cabeza del tramo estaba fuera de los diafragmas en una planta con algún forjado inclinado. Marcaba también pilares que pasan por la planta sin sujetar nada.

- **Medido en ese modelo:** la inercia de una aceleración uniforme, repartida por los nudos (casos derivados de los pesos) o llevada a los diafragmas como hace el modal. En los 67 tramos, momento del programa entre el real: mediana 1,03 (X) y 1,01 (Y), percentil 10 de 0,99; en los que no llevaban el aviso, 1,00. Los peores por debajo, 0,64 y 0,83, en momentos pequeños (8 y 3 kN·m). El aviso era falso.
- **La regla nueva** (`src/compilador/sismoInclinadas.ts`): un forjado inclinado está unido si se cose a un diafragma (por sus nudos o por los enlaces de una viga) por un lado que mide al menos la mitad de lo que se aleja de él, y sólo para lo que queda a su cota o por debajo. Los paños de viguetas inclinados, siempre sueltos. Un pilar queda pendiente si su cabeza toca un forjado suelto o lo sujeta por sus vigas.
- **Avisos:** `sismo/cubierta-inclinada`, sólo en las plantas con alguno suelto; con los unidos, la nota `sismo/forjado-inclinado-unido`.
- **Lo que sigue siendo aproximado:** en un graderío de prueba de 6 × 12 m, los momentos de sus pilares salen del 7 al 11 % **cortos** (lado inseguro), porque parte de la masa va al diafragma de debajo. Lo dice la nota. Se quita con VS6.
- **Pruebas:** `src/compilador/sismoInclinadas.test.ts` (unido; la medida de arriba a ≤ 15 %; el que sube por encima del diafragma, el que se une por un cuello, el que no tiene forjado al lado y la cubierta a dos aguas siguen pendientes). El modelo analítico y la huella no cambian.
- **Confirmado por el usuario el 2026-12-15:** el pilar bajo un forjado unido se da por comprobado, con una nota pequeña en su ficha («Hipótesis de partida») y en `fem comprobar` (`notas`) que no cambia si cumple (`NOTA_SISMO_APROXIMADO`). La proporción del lado cosido (1 a 2) es de Claude.

## 15. Cierre de A4-16, A4-17, la carga local y §12.4

### 15.1 Flexotracción de los tirantes

**No se confirma el falso «cumple» en las cubiertas ensayadas.** La comprobación actual recorre los pares N y My de la interacción de cada cara. Se mantuvo el cálculo resistente. La descripción de L4 corresponde a la primera pasada.

Se reprodujo el 1,071 de VX1 al 30 %. En s = 6,42079 m, la barra que termina en la cara desde dentro del apoyo da 216,58 kN. La que arranca hacia el vano da 182,20 kN. El momento vale −86,41 kN·m a ambos lados. Con el primer axil el oráculo da 1,060 y con el segundo 0,973. El primer valor pertenece al interior del nudo, fuera del vano armado que se está comprobando. Además, el equilibrio entre dos capas de acero fija el brazo y omite la resultante del hormigón comprimido. Por ejemplo, en VX1 al 10 % incluso dentro del vano da 1,034 frente a 0,969.

Desde la raíz, ejecutar `python docs/fem3d/auditoria-4/l4/oraculo.py` con NumPy, OpenSeesPy (probado con 3.8.0) y Bun. El script de L4 proporciona esfuerzos del FEM y armados propuestos, con la categoría actual uso-G1. El oráculo es independiente para la **resistencia de la sección**, no para los esfuerzos del edificio. Obtiene las curvas Concrete01 y Steel01 de OpenSees, integra 4096 tiras de la zona comprimida, descuenta el hormigón desplazado y ajusta la fibra neutra por equilibrio de N. Usa b × h de 300 × 500 mm, recubrimiento 30 mm, fcd 16,7 MPa, deformación extrema 0,0035 y fyd 500/1,15 MPa.

| Pendiente | Viga | Muestras ELU con N > 1 kN | Máximo de M/MRd(N) en la malla | Máximo del programa |
|---|---|---:|---:|---:|
| 10 % | VX0 | 1680 | 0,95361 | 0,95359 |
| 10 % | VX1 | 1512 | 0,96892 | 0,96891 |
| 10 % | VY1 | 760 | 0,98792 | 0,99836 |
| 30 % | VX0 | 1512 | 0,98534 | 0,98530 |
| 30 % | VX1 | 1344 | 0,97298 | 0,97296 |
| 30 % | VY1 | 592 | 0,85166 | 0,86841 |

Son 21 posiciones por barra y combinación antes de filtrar, tomando el límite desde el vano en sus caras. La malla uniforme no garantiza captar todos los extremos. En VY1 el programa da valores mayores. Esto sólo contrasta la flexotracción de vano. No verifica el interior del nudo, los anclajes ni el cumplimiento global de la viga.

**Contraste propio (Claude, 2026-12-21).** Una segunda integración de la sección, escrita aparte (`l4/seccionPropia.py`, salida en `l4/out_seccionPropia.txt`): parábola-rectángulo integrada a mano, acero bilineal, hormigón desplazado descontado y el dominio barrido por los pivotes A y B. Con las mismas filas del script de L4:
- **Sin límite al alargamiento del acero** (la rama horizontal, CE A19 §3.2.7(2)b) da lo del programa a ≤ 1,1e-4 en VX0 y VX1 (la diferencia es el fcd, que el módulo redondea a 16,7) y menos en VY1. La flexotracción de las vigas (`conTraccion`, la rutina N–M de los pilares de Concreta) no limita el acero, igual que el oráculo de fibras. A4-16 queda cerrado: no es un fallo.
- **Con el acero limitado a 10 ‰** (el pivote A, el que usa el módulo de vigas en la flexión simple, CO2-1) sale entre un 1 y un 4 % más: VX0 al 30 %, 1,025 frente a 0,985. El CE admite las dos hipótesis, así que la viga cumple; pero dentro de la misma viga la flexión simple va con el 10 ‰ y la flexotracción sin él. **A4-16b, decidida por el usuario el 2026-12-21: se deja así.** La flexotracción sigue con la rama horizontal del acero, sin el límite del 10 ‰, como la admite el CE; la flexión simple, con el 10 ‰ del módulo de vigas.

### 15.2 Cambios y comprobaciones

- **A4-17.** Se mantienen las cotas dadas y se informa de la pendiente anterior y la nueva. Al pasar de 6 a 7 m se lee 30,00 % → 25,71 %. Si las losas dejan de casar se rechaza el lote antes de aplicarlo. Se reproduce con puntos interiores (diferencia de 300 mm) y cuatro aguas (6,43 mm). Se probó también una cubierta girada, paños y rampas con `l5/editor-estirar.ts`.
- **Carga local de viga.** El giro usa la pendiente con signo de cada tramo, también en rampas. En `l1/s04_cargas.ts`, con 10 kN/m hacia −z local y 8 m en planta, (Fx, Fz) pasa a (24, −80) kN al 30 % y (80, −80) kN al 100 %. Las cargas globales conservan su dirección.
- **Bajada tributaria.** Las vigas, las lineales y los bordes resueltos como lineales se muestreaban por metro en planta. Se incorpora la longitud real y la proyección vertical de las cargas locales. En la cubierta de 12,30 × 12,30 m al 30 y al 100 % coinciden las sumas por caso con la integración manual y el modelo, descontando el peso de los pilares bajo sus cabezas. El reparto por cercanía sigue siendo aproximado.
- **Volumen.** La losa sola da 39,488 y 53,489 m³, respectivamente, como área real por canto. Con vigas y pilares, a 25 kN/m³, el sólido da 1187,53 y 1555,68 kN frente a 1198,07 y 1601,44 kN del peso analítico (−0,88 % y −2,86 %). El sólido recorta encuentros y el peso analítico utiliza longitudes de eje con descuento del forjado. La diferencia se registra para estos ejemplos, sin adoptar el volumen gráfico como carga.
- **Dibujo.** Se reparó el banco de L5 para leer anillos y restricciones del modelo. Véase [salida completa](auditoria-4/l5/out_dibujo-vs-calculo.txt). Se contrastaron vigas, pilares, muros, losas, paños, cargas, barras y apoyos. El alzado físico situaba los apoyos a 2,75 m donde el nudo está a 3,90 m y el símbolo bajo losa a 3,65 m. Ahora sigue el faldón. El apoyo lineal tiene siete nudos a 3,90 m. El sólido tiene ancho y canto, por lo que sus extremos no son los ejes. El armado en alzado se contrastó con el plano de referencia en `inclinadaDetalles.test.ts`.
- **Nieve.** El valor ofrecido corresponde a cubierta plana. Se añadió una advertencia en la hipótesis, sin reducir automáticamente las cargas escritas. Según [DB SE-AE 3.5.3 y 3.5.4](https://www.codigotecnico.org/pdf/Documentos/SE/DBSE-AE.pdf#page=16), para el faldón simple con deslizamiento libre μ baja linealmente de 1 a 0 entre 30° y 60° (0,5 a 45°). Con impedimento vale 1. Hay que estudiar limahoyas, acumulación y asimetría por separado. El programa no genera esos patrones. Con 1 kN/m² de nieve se obtienen 151,29 kN en ambas pendientes por proyección horizontal.
- **Encuentros.** En la misma losa se rechaza plano más desnivel. En la horizontal contigua de 25 cm se admite −10 cm y se rechaza −40 cm sin apoyo. El pilar apeado en (3, 3) arranca a 3,90 m y termina a 6 m. La barra entre plantas llega a 4,80 m en la cumbrera. Se ejecutaron además las pruebas de longitud, cargas parciales y peso de barras de `inclinacion.test.ts`.

Se ejecutaron las pruebas específicas del motor, agente, editor y visor, las 215 pruebas de app y el banco de Chrome CT1–CT3 (`node validacion/ct/chrome.ts`). El banco de Chrome cubre el flujo de cotas y edición. Los casos inclinados específicos se probaron en TypeScript. El chequeo global de tipos señaló TS6133 en `validacion/e6/tmp/reticular-zonas.ts:37`, ajeno a esta auditoría.
