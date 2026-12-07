# Auditoría Z2: vigas centradoras y de atado (CO5-j) y descargas por caso base (CO5-j6)

Sólo lectura: no se ha tocado el repositorio. Los scripts están en
`C:\Users\javie\AppData\Local\Temp\claude\s\756954954017\scratchpad\z2\` y se ejecutan con
`bun <script>` desde la raíz del repo. Árbol auditado: `main` en `c0ffa94`.

**Resumen:** la estática de la centradora, los signos y orientaciones, la cadena esquina → medianera →
centro, la descarga por caso base y el axil de atado cuadran con cuentas independientes a precisión de
máquina. Hay **1 hallazgo grave (acotado), 2 medios y 3 leves**, todos en los bordes del modelo «cada
centradora, articulada en el pilar interior», no en el camino normal.

---

## Hallazgos

### Z2-1. La centradora se da por comprobada con una envolvente incompleta cuando su pilar excéntrico tira de la zapata (o el módulo rechaza alguna combinación)

- **Gravedad:** grave, acotado (resultado «cumple» del lado inseguro, sin aviso en la viga; la zapata de al lado sí queda pendiente, pero por otra cosa: «el arranque no se comprueba»).
- **Estado:** CONFIRMADO.
- **Dónde:** `src/comprobaciones/comprobar/zapatas.ts:509` y `:524` (las ternas con N ≤ 0 se saltan antes de llamar al módulo, y con ellas `superior`/`inferior`/`Vd` de la centradora, `:533-544`); `:484-487` (lo mismo con una terna que el módulo rechaza: «las vigas centradoras no equilibran»); `src/comprobaciones/zapatas.ts:546-550` (la viga sólo queda pendiente si `dCara` no existe, no si la comprobación de su zapata tiene pendientes).
- **Escenario:** una medianera con centradora cuyo pilar tiene tracción en alguna combinación de ELU (estructura ligera con viento; con el sismo del programa, la terna N − A de un pilar de borde). El edificio de 3 × 3 de SO con G = 20, Q = 10, W = 100 kN por planta, P1–P3 de medianera con centradora a P4–P6, sin imperfección ni segundo orden; `comprobarZapatas(..., { proponer: true })`.
- **Medido:** el pilar de P1 tiene N = −6,2 kN en ELU-PT-13. La zapata se propone (2,00 × 2,00 × 0,40) con el pendiente del arranque. La viga VC1 se propone 0,40 × 0,40 con 4Ø12 abajo y sale **`cumple: true`, aprovechamiento 0,941, sin pendientes**. Su momento que tracciona la cara inferior, en la cara de la zapata:
  - el que comprueba el código (sin esa combinación): 60,8 kN·m ≤ MRd 65,3 (0,93);
  - a mano, con las mismas fórmulas del módulo en todas las combinaciones de ELU (ΔN = (R·e − My)/ℓ, M = ΔN·(ℓ − dCara)): **81,1 kN·m** en ELU-PT-13 → 81,1 / 65,3 = **1,24: no cumple**.

  El propio código usa esa estática para esa combinación en el otro extremo: la descarga por caso base (`descargasPorCaso`) sí carga P4 con ella. Sólo la viga se queda sin ella. Con más viento (W ≥ 130) el módulo rechaza alguna terna («no equilibran») y no hay propuesta, así que todo queda pendiente: la ventana es la de tracciones pequeñas.
  Variante: con la zapata del proyecto y `proponer: false` (W = 130), la zapata sale con dos pendientes y la viga sigue llevando V = 53,1 kN y M = 223,1 kN·m de las ternas que sí pasaron; con sección y armado escritos, se juzgaría con ellos.
- **Script:** `e2_arranque.ts 100` (y `e6_varios.ts c`).
- **Corrección propuesta:** (a) lo mínimo: la viga centradora hereda como pendiente cualquier pendiente de la comprobación de la zapata de su `de` (también el arranque) y cualquier terna de ELU o de ELS-CP que no llegó al módulo; (b) mejor: sacar los esfuerzos de la centradora de la misma cuenta lineal de `descargasPorCaso` (ΔN por caso base, combinado por `Consultas`, con sus signos pésimos), que no depende de que el módulo acepte la terna.

### Z2-2. Dos medianeras enfrentadas con una sola viga, centradora de las dos: dos vigas «que cumplen» con el otro extremo articulado, y una propuesta que el validador rechaza

- **Gravedad:** medio (las dos zapatas sí quedan pendientes, con «las centradoras forman un ciclo»; las vigas, no).
- **Estado:** CONFIRMADO.
- **Dónde:** `src/comprobaciones/zapatas.ts:524-532` (un par por cada declaración, sin mirar si ya hay otro entre los mismos pilares) y `:598` (un id nuevo por par); `src/agente/armaduraBase.ts:167-169` (dos zapatas que se declaran centradora la una de la otra pasan la validación).
- **Escenario:** solar entre medianeras de una crujía: P2 (lindero −x) y P5 (lindero +x) a 6 m, `P2.centradoras = ["P5"]` y `P5.centradoras = ["P2"]` (se puede escribir desde la ficha de cada zapata o desde el agente; `comprobarArmado` no lo rechaza). Edificio de SO recortado a dos filas de pilares, `proponer: true`.
- **Medido:**
  - salen **dos filas**, VC1 P2→P5 y VC2 P5→P2, las dos `propuesto`, **`cumple: true` (0,911), sin pendientes**, cada una con M = 429,6 kN·m (0,40 × 0,70, sup 6Ø20);
  - `armadoPropuestoVigasCimentacion` escribe las dos, y `comprobarArmado` rechaza el resultado: «Hay dos vigas de cimentación entre P5 y P2 (VC2 sobra)». `fem armar --escribir` dejaría un proyecto que no valida;
  - a mano, la viga única con las dos zapatas centradas por ella (ΣF y ΣM del conjunto, presión uniforme en cada zapata): en la cara de la zapata de P2, **465,1 kN·m** en ELU-PT-4, frente a los 417,7 de esa combinación con el otro extremo articulado (+11 %; +8 % sobre el máximo que se comprueba). Además el momento no baja a cero en el otro pilar (allí vale el de la otra zapata), aunque con el armado corrido manda el máximo.
- **Script:** `e9_mutuas.ts`, `e10_valida.ts`.
- **Corrección propuesta:** un solo par por pareja de pilares; si las dos zapatas la declaran, o resolver el sistema de dos zapatas y una viga (2 ecuaciones, es lineal y cabe en `descargasPorCaso`), o dejar la viga pendiente con el mismo motivo del ciclo. Y un error de validación o un aviso claro para las centradoras mutuas.

### Z2-3. Centradora oblicua (hasta 15°): el momento transversal ΔN·dv no llega a la zapata

- **Gravedad:** medio-leve (lado inseguro acotado: nada hasta ~12°, hasta +14 % de presión en el límite).
- **Estado:** CONFIRMADO (el código da lo mismo con la viga recta que oblicua; la estática 3D no).
- **Dónde:** `src/comprobaciones/comprobar/zapatas.ts:301-323` (se toma la luz proyectada y se admite hasta `ANGULO_CENTRADORA` = 15°, sin más); el módulo sólo recibe `luzX`/`luzY`.
- **Escenario:** medianera de 1,60 × 2,40 × 0,70, N = 600 kN característico, pilar interior a 5 m en perpendicular y desplazado dv a lo largo del lindero.
- **Medido:** la descarga es la misma (81,82 kN, bien: el brazo que cuenta es el proyectado), y la presión, idéntica en los cuatro casos (qb = 195,1 kPa, 0,975). Pero la fuerza de la viga actúa en (ℓ, dv), y el equilibrio de momentos según el eje perpendicular al lindero pide al terreno un momento ΔN·dv:

  | ángulo | dv (m) | ΔN·dv (kN·m) | e transversal (m) | qb a mano (CTE 4.3.1.3) | σmáx de borde |
  |---|---|---|---|---|---|
  | 0° | 0 | 0 | 0 | 195,1 | 195,1 |
  | 5° | 0,44 | 35,8 | 0,048 | 195,1 (e < L/20) | 218,4 |
  | 10° | 0,88 | 72,1 | 0,096 | 195,1 (e < L/20) | 242,0 |
  | 14,9° | 1,33 | 108,9 | 0,145 | **221,9 (+13,8 %: 1,11, no cumple)** | 265,9 |

  De paso: la viga se comprueba con la luz proyectada y `caraA` medida en la dirección real (`zapatas.ts:557-559`); con 15° son centímetros.
- **Script:** `e5_oblicua.ts`.
- **Corrección propuesta:** pasar al módulo, en la dirección sin viga, el momento ΔN·dv (por combinación: es lineal), o bajar el ángulo admitido a lo que deja e < L/20, o al menos un aviso con el momento que no se cuenta.

### Z2-4. Una centradora que llega a un pilar de una zapata combinada: su descarga no se le aplica y no se dice

- **Gravedad:** leve-medio (la combinada se comprueba con la carga entera, que es lo peor para la presión; lo que falta es el «con» de CO5-j3: menos axil en un pilar mueve la resultante a lo largo de la combinada).
- **Estado:** CONFIRMADO (el caso no cubierto y sin aviso); el efecto, no medido.
- **Dónde:** `src/comprobaciones/zapatas.ts:270-271` (los pilares de una combinada salen de `ids`) y `:438-469` (`demandasCombinada` no recibe descargas); no hay diagnóstico.
- **Escenario:** el edificio de 3 × 3, P2 de medianera con centradora a P5, y `combinadas: { ZC1: { pilares: ["P5", "P8"] } }`, `proponer: true`.
- **Medido:** ZC1 sale idéntica con y sin la centradora (6,80 × 1,80 × 0,70, 0,9961, `cumple: true`, sin pendientes), con una descarga de 31,4 a 57,7 kN (característica) en P5 que nadie le resta. Avisos: sólo los dos de hipótesis.
- **Script:** `e6_varios.ts a`.
- **Corrección propuesta:** dar a `demandasCombinada` el axil del pilar con y sin la suma de descargas por caso base, como a las aisladas; mientras, un pendiente en la combinada.

### Z2-5. Leves, de la herramienta y del dato

- **`vigaCimentacionNueva` marca centradora sin mirar la dirección** (`src/editor/vigasCimentacion.ts:207`): la primera zapata con linderos «que admite otra» se queda la viga como centradora aunque vaya a lo largo del lindero (dos medianeras de la misma fachada). No es silencioso: la comprobación deja la zapata pendiente («no va hacia el interior en perpendicular a un lindero»), pero la zapata deja de comprobarse entera hasta que el usuario la pasa a «de atado». PLAUSIBLE por lectura, no ejecutado.
- **`esCentradora` sólo mira `de → a`** (`vigasCimentacion.ts:71`) y la comprobación empareja en cualquier sentido (`vigaEntre`): una viga escrita `{ de: interior, a: excéntrico }` se comprueba como centradora (verificado: `e4_sismo.ts`, R1 `{de: P4, a: P7}` sale como centradora P7→P4) y Modelo la rotula «de atado». Sólo el rótulo.
- **Una viga de atado junto a una zapata sin medidas** toma cara 0 (`zapatas.ts:542-545`) y se comprueba hasta el eje del pilar sin pendiente. Sus comprobaciones no dependen del largo, así que no cambia el veredicto. Por lectura.

---

## Revisado y sano

| Qué | Con qué cuenta | Resultado | Script |
|---|---|---|---|
| Estática de la centradora (medianera y esquina con dos vigas): R, ΔN, V constante, M = ΔN·(ℓ − dCara) | Equilibrio 3D a mano en ejes globales (ΣFz, ΣMx, ΣMy del conjunto zapata + vigas), sin pasar por el módulo, en las 12 centradoras del edificio de 3 × 3 y en todas las combinaciones de GEO y ELU-PT | V del código = a mano con diferencia 0; descargas mín/máx iguales a 4 decimales | `e1_estatica.ts` |
| Equilibrio global con la cadena esquina → medianera → centro | Σ R de las 9 zapatas − Σ N de los 9 pilares, por combinación | ≤ 9,1e-13 kN | `e1_estatica.ts` |
| `descargasPorCaso` (CO5-j6): linealidad, signos y orientaciones (linderos ±x, ±y, esquinas, ejes cambiados) | A mano desde `q.reacciones` por caso base, llevado a la cara inferior, combinado con los factores de cada combinación; cada pilar girado 0/90/180/270° con los linderos reescritos | ≤ 1,4e-14 kN; las propuestas, idénticas con los cuatro giros | `e3_porcaso.ts` |
| Giro del edificio entero (0, 90, 30, 217°), sin imperfección | Invariante | Zapatas y vigas idénticas a 6 decimales. Con la imperfección activa cambian ~1 % (es CO3-5, ya apuntado, no de esta parcela) | `e7_giro.ts`, `e1_estatica.ts` |
| Intercambiar `de` y `a` en las vigas del proyecto | Invariante | Igual | `e1_estatica.ts` |
| Axil de atado (NCSE-02 §4.3.2, CO5-j4) | `q.reacciones` + `q.sup.partir` en las ELU-SIS, máx de √((|Sx| + Ax)² + (|Sy| + Ay)²) de los dos pilares | 94,31 kN = 94,31 kN en las 12 vigas; en la diagonal P1–P5, 87,18. Va en kN, no usa ab | `e4_sismo.ts`, `e6_varios.ts b` |
| Flexión sísmica con la tracción de atado | Bloque rectangular a mano: 0,50 × 0,70, 7Ø20, N = 94,3 kN → ≈ 527 kN·m | 529,9 del código | `e4_sismo.ts` |
| Tracción y compresión de atado; mínima de las dos caras sin momento; sin sismo, fila informativa | Lectura de las filas (la fórmula ya la ata su prueba a 1e-9) | Correcto; una riostra sin sismo sale con sus mínimos (3Ø12 + 3Ø12 en 0,40 × 0,40) | `e6_varios.ts b` |
| Fisuración | Combinación: ELS-CP, con el momento de la centradora de esa combinación | Correcto (`inicio/sup-cracking` con `ELS-CP-2`) | `e4_sismo.ts` |
| Con sismo: 9 zapatas y 12 centradoras, propuestas y cumpliendo; lo propuesto, comprobado como del proyecto, da lo mismo | Identidad | Igual | `e4_sismo.ts` |
| `ids` (un pilar), `soloViga` y `conservar` | Las mismas vigas y zapatas que en la pasada entera; `soloViga` sólo propone esa | Sin diferencias con P1, P2, P4, P5, P8 | `e4_sismo.ts` |
| La descarga levanta el pilar interior (N neto ≤ 0) | Demandas sintéticas, N = 100 con descarga 120 | Pendiente «el pilar tira de la zapata (N = −30,0 kN)», `cumple: false`, también al proponer | `e8_tira.ts` |
| Dos zapatas que no dejan viga (luz libre ≤ 5 cm), luz ≤ cara de la zapata, viga a un pilar sin reacción, zapata excéntrica sin medidas, ciclo | Lectura (`vanoDe`, `isolatedFooting.ts:694-699`, `zapatas.ts:333-375`, `:537`, `:549`) | Todo va a pendientes, nada a «cumple» | — |
| NaN/Infinity | Lectura: `brazo > 0` siempre que queda viga; los cocientes sin capacidad dan Infinity → fila `fail`; `finito()` al resumir | Sin NaN dados por válidos | — |
| Caché del terreno (`terrenos`) y de ternas (`reducidas`) | Lectura: la clave lleva la luz y el tipo; las demandas con descargas son un objeto nuevo en cada pasada | Sin cruces entre piezas | — |
| Caché del worker de la app (`armadoDe`, `src/visor/comprobaciones.ts:286-294`) | Lectura: un pilar tocado por una centradora o una viga depende de todas las zapatas y vigas | Cubre la cadena | — |
| Segundo orden e imperfección | Las demandas salen de `q.combinaciones` (amplificadas) y los casos IMP son casos base de `porCaso`; `e1_estatica.ts` corre con la imperfección activa y cuadra a mano | Correcto | `e1_estatica.ts` |
| `vigasAtado.test.ts` | `bunx vitest run` | 12 de 12 | — |

Decisiones documentadas que el código cumple y no cuento como hallazgo: CO5-j4 (fuerza horizontal total de la base, del mayor de los dos pilares), CO5-j5 (sin pandeo), CO5-j8 (armado corrido, recubrimiento de zapatas), CO5-j9 (desde la cara de la zapata) y lo «no hecho» de §8.35 (peso de la viga, cargas sobre ella, anclajes, solera).

## Lo que no he mirado

- El cortante de la viga con la tracción de atado (se comprueba sin axil); no lo he contrastado con el Anejo 19.
- El camino de reserva de `conDescargas` sin casos base (demandas a mano): sólo por su prueba.
- Una zapata completa del proyecto cuya propuesta falla a medias: la viga podría tomar los esfuerzos del último candidato probado y no de la del proyecto (`zapatas.ts:359-362` con `:548`). En mis casos queda pendiente porque `dCara` no llega a existir; no he conseguido un caso en que pase.
- El despiece y los anclajes (`porticoVigaCimentacion`), el dibujo, la CLI (`cli/ordenes.ts`) y el MCP, el informe de `fem revisar`, y la app en el navegador.
- ELU-ACC, pilares circulares o de acero como excéntricos, punto fijo distinto del centro, y pilares con bases a distinta cota.
- El interior del módulo de zapatas más allá de `equilibrio` y `vigaRes`.
- No he medido tiempos (máquina compartida).
