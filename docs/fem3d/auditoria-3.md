# Tercera auditoría: zapatas y muros (2026-12-06)

## 1. Alcance y método

- **Qué se auditó:** corrección y fallos silenciosos (un resultado erróneo presentado como válido) de las últimas fases de zapatas y muros, en el commit `c0ffa94`. No estilo, rendimiento ni la app.
- **Cinco parcelas,** cada una leída entera por un auditor:
  - **Z1 zapatas aisladas** (CO5, CO5-i, rígidas por defecto, pilar de acero, parches de velocidad): `zapatas.ts`, `demandas/zapatas.ts`, `comprobar/zapatas.ts`, `armar/zapatas.ts`, `editor/zapatas.ts`, los parches de la copia de Concreta;
  - **Z2 vigas centradoras y de atado** (CO5-j, CO5-j6): `vigasAtado.ts`, `editor/vigasCimentacion.ts`, las descargas por caso base;
  - **Z3 zapata combinada** (ZC): `combinadas.ts`, `editor/combinadas.ts`, su oráculo;
  - **M1 lectura de los muros y empuje** (MU1, MU2, MU2-2): `franjasMuros.ts`, `esfuerzosMuros.ts`, `agente/muros.ts`, `editor/muros.ts`, el refino de `compilador/muros.ts`;
  - **M2 comprobar y armar los muros** (MU3): `comprobaciones/muros.ts`, `armadoMuros.ts`, `demandas/muros.ts`, `comprobar/muros.ts`, `armar/muros.ts`, su oráculo.
- **Método,** el de `auditoria-2.md`: cada sospecha se reprodujo con un script contra una cuenta a mano, un invariante o un oráculo antes de darla por hallazgo; lo no reproducido va como **plausible**. Los graves y parte de los medios los repitió el coordinador con el script de su auditor (columna «Rep.»: **sí** = vuelto a ejecutar; **no** = sólo el auditor).
- **Gravedad:** grave = resultado erróneo que sale sin aviso en un caso que un usuario puede dibujar; medio = caso no cubierto, resultado dudoso o lado inseguro acotado; leve = sin efecto por defecto o documental.
- **Los informes completos y los scripts** de cada auditor están en `docs/fem3d/auditoria-3/<parcela>/` (`informe.md` y los `.ts`; importan del repo por ruta absoluta y se lanzan con `bun <script>` desde la raíz). La auditoría no tocó nada más del repositorio; las correcciones, después, en §10.

## 2. Veredicto

- **Lo que es estática y sección cuadra con cuentas independientes:** signos, ejes y linderos de las zapatas; el equilibrio de la cadena de centradoras (a 1e-12 kN); las descargas por caso base; el axil de atado; la presión y las leyes de M y V de la combinada; el empuje del terreno; el convenio de caras de los muros y el muro dibujado al revés; Σ franjas = corte; la flexocompresión de la franja; los parches de velocidad (bit a bit en 6 000 entradas).
- **Lo que falla está en los bordes:** qué geometría se corta, qué longitud se toma, qué combinaciones llegan y qué se da por comprobado sin estarlo.
- **5 graves, 14 medios y 15 leves.** Los graves:
  - A3-1: un muro con un vértice ajustado de lado por el compilador se queda casi sin franjas y sale «cumple»;
  - A3-2: dos muros que se cruzan sin vértice en el cruce leen el momento horizontal del apoyo hasta un 33 % bajo;
  - A3-3: el pandeo de un muro toma la altura entre plantas aunque no haya forjado (doble altura, cabeza libre);
  - A3-4: la banda transversal de la zapata combinada cuenta acero fuera de la zapata (pilar de lindero o de vuelo corto);
  - A3-5: la viga centradora se comprueba sin las combinaciones en las que su pilar tira (grave, acotado).
- **Las zapatas aisladas, sin ningún grave.**
- **Un patrón común (A3-1, A3-5, A3-15, A3-16):** una pieza sale «cumple» cuando parte de ella no se ha comprobado. La regla de oro 2 pide lo contrario: lo que no se comprueba, a `pendientes`.

## 3. Hallazgos graves

### A3-1 · Un vértice de muro ajustado de lado (ε_snap) deja al muro sin franjas, sin perfil de base y con machones a cero, y MU3 da «cumple». CONFIRMADO. Rep.: sí (M1-1)

- **Dónde:** `franjasMuros.ts:289`, `:377-384`, `:624-629`; `esfuerzosMuros.ts:250` y `:286`. Los cortes usan la recta **dibujada** del tramo; la malla está en la recta **ajustada** por `ajustarMuros` (C3-b). El rectángulo del corte tiene tolerancia de 1e-6 m.
- **Escenario:** dos muros en L con el primer punto de B a 2 mm (o 3 cm) de lado del extremo de A: un calco de DXF. El único aviso es `muro/ajuste` («se mueve 0,2 cm»).
- **Medido** (B de 6 × 3 m con empuje de 30 kN/m²):

  | | B exacto | B a 2 mm |
  |---|---|---|
  | estaciones de sus franjas | 153 | 11 |
  | franjas sin estaciones | 0 de 9 | 9 de 10 |
  | mayor Wood–Armer, cara derecha (kN·m/m) | 123,65 | 102,33 |
  | machón de 3 m, base (N / Vy / Mz) | −208,9 / 87,6 / 151,0 | 0 / 0 / 0, `valido: true` |
  | perfil de la base | válido | no válido, sin diagnóstico |
  | MU3 (proponer) | 8 refuerzos, cumple | **1 refuerzo, `cumple: true`, sin pendientes** |

- **No afecta** al muestrario ni al núcleo de los ejemplos (ningún `muro/ajuste`).
- **Scripts:** `m1/b2_snap.ts`, `b3_comprobar.ts`, `f_machon.ts`.
- **Corrección propuesta:** que `tramosMalla` dé `A` y `u` de la recta ajustada y todos los cortes vayan por ella; y la guarda de A3-16.

### A3-2 · Dos muros que se cruzan sin vértice en el cruce: la franja horizontal no tiene estación en el apoyo. CONFIRMADO. Rep.: sí (M1-2)

- **Dónde:** `franjasMuros.ts:308-317`: los encuentros sólo se buscan entre los **vértices** de los otros muros.
- **Escenario:** muro A de 8 × 3 m con empuje y un muro B perpendicular que lo cruza de lado a lado en un solo tramo.
- **Medido** (mayor |mx| de `A:T1:H3`, kN·m/m):

  | | h = 0,75 | h = 0,25 |
  |---|---|---|
  | B con vértice en el cruce (estación nodal) | 76,63 | 78,28 |
  | B de un tramo, cruce en x = 4,0 (por campos) | 54,28 (−29 %) | 68,28 (−13 %) |
  | B de un tramo, cruce en x = 4,1 | 51,13 (−33 %) | 64,60 (−17 %) |

- **Plausible, sin probar:** lo mismo con un pilar embebido o una viga perpendicular como apoyo de la flexión horizontal.
- **Script:** `m1/c_cruce.ts`.
- **Corrección propuesta:** buscar también los cruces de los tramos de los otros muros (intersección de segmentos con ε_snap), no sólo sus vértices.

### A3-3 · El pandeo de los muros toma la altura entre plantas del proyecto, haya forjado o no; y β = 1 con la cabeza libre. CONFIRMADO. Rep.: sí (M2-1)

- **Dónde:** `demandas/muros.ts:178-187` (los tramos son todas las plantas entre `desde` y `hasta`) y `comprobar/muros.ts:273-279` (`Lk = beta·(z1 − z0)`, β = 1).
- **Contra la decisión:** MU-f dice «entre forjados, β = 1 entre diafragmas», y §4.3, «si no, el de un voladizo».
- **Doble altura:** el núcleo con una planta intermedia vacía (6 m libres). El programa: Lk = 3,00 m, λ = 41,6, la peor 0,954, **cumple**. Con Lk = 6 m: λ = 83,1, 1,013, no cumple. El axil es pequeño (28 kN/m); a mano, con t = 250 y N = 500 kN/m, Md pasa de 28,7 a 60,4 kN·m/m (×2,1).
- **Cabeza libre:** un muro en ménsula sale con Lk = H; debería ser 2H.
- **Script:** `m2/c_variantes.ts doble` y `voladizo`.
- **Corrección propuesta:** el tramo de pandeo de cada franja, entre las cotas en que el muro toca un forjado o un diafragma; con la cabeza sin sujetar, β = 2 o un pendiente que pida el β.

### A3-4 · Zapata combinada: la banda transversal c + h cuenta acero fuera de la zapata o dos veces. CONFIRMADO. Rep.: sí (Z3-1)

- **Dónde:** `combinadas.ts:731` (`w = min(ax + h, L)`), filas `transversal-<pilar>` y `cortante-y-<pilar>`.
- **Escenario:** la banda se centra en el pilar y no se recorta con el borde. En un pilar de lindero (el uso clásico de una combinada), media h cae fuera; con vuelo menor que h/2, parte; dos pilares a menos de ax + h comparten acero.
- **Medido,** en propuestas del propio programa (dos pilares de 0,40, N y 1,3·N, σadm = 250 kPa), fila `transversal-A`:

  | N (kN), luz (m) | Propuesta | Código | Con la banda que cabe |
  |---|---|---|---|
  | 1 500, 3, lindero | 3,7 × 2,9 × 0,75 | 0,753 | 1,117 |
  | 2 500, 4,5, lindero | 5,5 × 3,4 × 1,15 | 0,759 | 1,207 |
  | 3 500, 4,5, lindero | 5,1 × 5,35 × 1,55 | 0,728 | 1,208 |
  | 2 500, 4,5, sin lindero (vuelo 0,16) | 5,8 × 6,8 × 1,7 | 0,759 | 1,133 |

  7 de 16 propuestas, del 3 al 21 % por encima de su armadura y dadas como «cumple». Con cargas menores manda la cuantía mínima.
- **No es la decisión del usuario:** confirmó la banda c + h, no que se salga de la zapata.
- **Scripts:** `z3/s2_banda_punz.ts`, `s6_lindero.ts`.
- **Corrección propuesta:** el ancho de la banda, su intersección con la zapata y con la mitad de la distancia al pilar vecino; y el caso, al oráculo.

### A3-5 · La viga centradora se comprueba sin las combinaciones en que su pilar tira de la zapata. CONFIRMADO, acotado. Rep.: sí (Z2-1)

- **Dónde:** `comprobar/zapatas.ts:509`, `:524` (las ternas con N ≤ 0 se saltan, y con ellas los esfuerzos de la centradora), `:484-487` (lo mismo si el módulo rechaza la terna); `zapatas.ts:546-550` (la viga no hereda los pendientes de su zapata).
- **Escenario:** medianera con centradora y una tracción pequeña del pilar en alguna combinación (estructura ligera con viento; con sismo, la terna N − A).
- **Medido** (edificio de 3 × 3, W = 100 kN por planta, N = −6,2 kN en ELU-PT-13): la viga sale `cumple`, 0,941, sin pendientes, con 60,8 kN·m en la cara inferior. Con todas las combinaciones, 81,1 kN·m frente a MRd = 65,3: **1,24**. La zapata queda pendiente, pero por «el arranque».
- **Acotado:** con más viento el módulo rechaza la terna y todo queda pendiente.
- **Script:** `z2/e2_arranque.ts 100`.
- **Corrección propuesta:** sacar los esfuerzos de la centradora de la cuenta lineal de `descargasPorCaso` (no depende del módulo); como mínimo, que la viga herede los pendientes de la zapata de su `de`.

## 4. Hallazgos medios

| # | Hallazgo | Lado | Rep. | Origen |
|---|---|---|---|---|
| A3-6 | Combinada: un pilar girado respecto a la zapata entra por su caja envolvente | inseguro | sí | Z3-2 |
| A3-7 | Combinada: el punzonamiento de un pilar a pocos cm del extremo queda sin fila o muy bajo | inseguro, casi siempre cubierto | no | Z3-3 |
| A3-8 | Zapata aislada: ρl del punzonamiento como media aritmética, no √(ρx·ρy) | inseguro, acotado | sí | Z1-H3 |
| A3-9 | Dos medianeras enfrentadas, centradora la una de la otra: dos vigas «que cumplen» y un proyecto que no valida | inseguro | sí | Z2-2 |
| A3-10 | Centradora oblicua (hasta 15°): el momento transversal ΔN·dv no llega a la zapata | inseguro, acotado | no | Z2-3 |
| A3-11 | La descarga de una centradora que llega a un pilar de una combinada no se aplica ni se avisa | sin medir | no | Z2-4 |
| A3-12 | Perfil de la base del muro: la fuerza de la jamba se reparte dentro de la puerta | inseguro | sí | M1-3 |
| A3-13 | Un vértice ajustado a lo largo del muro pasa su estación de extremo a campos | inseguro | no | M1-4 |
| A3-14 | La flexión en su plano de los machones cortos no la comprueba nadie | inseguro, sin acotar | no | M2-2 |
| A3-15 | Los dinteles no tienen fila ni pendiente | inseguro, sin ejemplo que falle | no | M2-3 |
| A3-16 | Franjas sin estaciones o con estaciones sin valor: aviso o nada, nunca pendiente | — | no | M2-4, M1-5 |
| A3-17 | Fisuración con tracción de membrana: σs del 6 al 25 % baja | inseguro | sí | M2-5 |
| A3-18 | Combinada: la propuesta lleva de 3,3 a 4,4 veces el hormigón de otra que cumple | seguro | no | Z3-4 |
| A3-19 | Zapata aislada: «sin propuesta» cuando existe una rígida que cumple | seguro | no | Z1-H1 |

- **A3-6** (`combinadas.ts:120-122`): `ax = cx·|cos| + cy·|sin|`. Un 0,40 × 0,40 a 45° entra con 2,26 m de perímetro (real, 1,60): −29 % en vRd,max, −19 % en punzonamiento, −20 % en el tirante transversal, −7 % en el cortante. Corrección: cuadrado de igual perímetro, como el circular; o un aviso.
- **A3-7** (`combinadas.ts:468-478`, `:504`): el perímetro sólo se abre hacia el borde si la cara está a menos de 1 cm; con 2 cm de vuelo la fila desaparece, y con 15 cm (el vuelo mínimo de las propuestas) da 0,514 donde el abierto da 1,89. Lo cubre casi siempre el cortante a lo largo: en 2 880 combinaciones sólo 3 pasan de 1 (1,02–1,10). El oráculo usa el mismo `aMax`.
- **A3-8** (módulo copiado, `isolatedFooting.ts:~1023`): con Ø20/125 + Ø12/200, 0,981 «cumple» frente a 1,068; con Ø25/100 + Ø12/300, +24,8 % de vRd,c. Sólo en zapatas flexibles con x ≠ y. El oráculo del proyecto ya usa la raíz. Corrección: un parche más, y avisar a Concreta.
- **A3-9** (`zapatas.ts:524-532`, `:598`): cada viga, 429,6 kN·m con el otro extremo articulado; a mano, la viga única con las dos zapatas centradas por ella, 465,1 (+8 %). Las dos zapatas sí quedan pendientes («ciclo»). **Visto al repetirlo:** con una sola declaración (P2 → P5, y P5 también medianera) la cuenta a mano da 523,0 frente a 417,7: el «pilar interior» excéntrico no es una articulación. Sin analizar.
- **A3-10** (`comprobar/zapatas.ts:301-323`): nada hasta ~12° (e < L/20); en 14,9°, qb 221,9 frente a 195,1 kPa (+13,8 %).
- **A3-12** (`franjasMuros.ts:643-645`, `agente/muros.ts:151-152`): la suma se conserva; la ventana junto a la puerta da 108,2 kN/m frente a 121,5 de sus reacciones (−11 %; −13 % con h = 0,75), y dentro de la puerta aparecen 27–48 kN/m. Es la ventana que dimensionará la zapata corrida (MU4).
- **A3-13** (`franjasMuros.ts:320`): −42,26 frente a −45,93 kN·m/m (−8 %). Se arregla con A3-1.
- **A3-14** (`comprobar/muros.ts:425-447`, MU3-g): la franja de 1 m lleva el n medio. Machón de 1 m con sismo: n de borde a mano 259,7 kN/m de tracción; su franja ve 10,2. En los ejemplos aguanta (≈ 100 kN·m de capacidad frente a 42).
- **A3-15:** `demandas/muros.ts` y `comprobar/muros.ts` no llaman a `Consultas.dinteles`. Núcleo con sismo: |Vz| = 101,5 kN, |My| = 44,6 kN·m, sin fila.
- **A3-16** (`comprobar/muros.ts` no lee `sinValor`; `agente/muros.ts:221-227`; `franjasMuros.ts:484`, `:646`): la cabecera del fichero dice que lo no comprobado va a `pendientes`. En el muestrario y el núcleo no hay ninguna estación sin valor; es lo que hace grave a A3-1.
- **A3-17** (`comprobar/muros.ts:373`): `Ms = m + n·(d − t/2)`; la fuerza del acero es (M + N·(z − (d − t/2)))/z. MU3-e está por confirmar: la decisión de contar la tracción no cambia, la fórmula sí.
- **A3-18** (`proponerCombinada`, `combinadas.ts:862-930`): con N y 1,3·N a 4,5 m, 5,8 × 7,65 × 1,9 (84,3 m³) frente a 6,1 × 4,2 × 1,0 (25,6 m³). Con cargas iguales, razonable. §8.38 dice «la de menos hormigón».
- **A3-19** (`armar/zapatas.ts:~152-193`): al fallar la flexión sólo sube la parrilla y se rinde al agotarla, sin probar más canto. Esquina sin centradoras con sismo: «sin propuesta», y 3,25 × 3,25 × 1,45 con Ø25/275 cumple.

## 5. Hallazgos leves

- **Zapatas aisladas:**
  - con lindero ±y, la capa de las parrillas es la contraria de la que dice el croquis (un Ø de canto útil, 2–3 % de MRd);
  - pilar circular en medianera: el borde dibujado, a D/2, y el calculado, a πD/8 (5,4 cm más excéntrico: seguro);
  - el oráculo de zapatas no lo ejecuta ninguna prueba y su JSON no es válido (`Infinity`); no hay referencia congelada de CO5.
- **Vigas de cimentación:**
  - `vigaCimentacionNueva` marca centradora sin mirar la dirección (plausible);
  - `esCentradora` sólo mira `de → a` y la comprobación empareja en los dos sentidos: sólo el rótulo;
  - una viga de atado junto a una zapata sin medidas se comprueba hasta el eje.
- **Combinada:**
  - que tres pilares estén alineados depende del orden (`ejeCombinada`);
  - el anclaje a lo largo sólo mira el vuelo mayor (documentado);
  - el oráculo es independiente en la integración, no en el criterio (β, `aMax`, tirante, rigidez), y no cubre terreno, banda, vRd,max, despegue ni sismo.
- **Muros:**
  - con sismo, el `n` de `envolvente` es de un solo signo (MU3 no lo usa);
  - la frontera de pares (M, N) no es exacta para el pandeo (59 de 3 600 nubes; ningún cambio de veredicto);
  - cortante fuera del plano con M ≈ 0 en las dos caras: se toma la izquierda;
  - un refuerzo cuenta entero en la franja cuyo centro cubre, aunque mida 10 cm, y sin anclaje;
  - tracción cuasipermanente con momento nulo: sin fila de fisuración;
  - el oráculo de muros repite las fórmulas del código en pandeo, cortante y machón; `armar/muros.ts:63` cambia la vertical izquierda en la pasada de la derecha (sin efecto); `muros.md` §4.3, desfasado.

## 6. Plausible, sin reproducir

- Torsión de la viga longitudinal de la combinada (pilares intermedios fuera del eje, Mx de los pilares): sin fila.
- Cortante a lo largo con todo el ancho B en combinadas más anchas que largas.
- La cara superior de la combinada, sin armar hasta el momento de fisuración: es el momento principal del vano. Decisión que el usuario debería ver.
- Una zapata del proyecto cuya propuesta falla a medias: la viga podría tomar los esfuerzos del último candidato probado.

## 7. Revisado y sano

- **Zapatas aisladas:** signos y ejes con pilar girado 30° y los cuatro linderos y esquinas (qb a mano, exacto); vuelco y deslizamiento; el módulo frente al oráculo en 7 casos (0,00 % salvo A3-8); los parches, bit a bit en 6 000 entradas; γz en GEO; las cachés; el giro de 90°; NaN a `fail`; la regla de rígida; CO5-i.
- **Centradoras y atado:** la estática frente al equilibrio 3D a mano en las 12 vigas y todas las combinaciones (diferencia 0); el equilibrio global (≤ 9,1e-13 kN); `descargasPorCaso` (≤ 1,4e-14 kN); el giro del edificio; intercambiar `de` y `a`; el axil de atado (94,31 = 94,31 kN); la flexión sísmica con tracción; `ids`, `soloViga`, `conservar`; la descarga que levanta el pilar interior, a pendiente.
- **Combinada:** resultante y centro de presiones (≤ 1,8e-15 m); ∫p = ΣN (≤ 7e-13); invertir el orden; el terreno a mano; el despegue; el sismo (ninguna fila por debajo del peor signo); la tracción, a pendiente.
- **Lectura de muros y empuje:** Ka de Coulomb, K0, sobrecarga y freático (M de la base a +0,3…+1,0 %); el lado; Σ franjas = corte; los dos lados de la cota; los huecos; el muro al revés (5e-11); la polilínea cerrada; `refinoMuros: false` = la malla de antes.
- **Comprobación de muros:** la flexocompresión (≤ 4 %, del lado seguro con mucha compresión); el signo del axil; qué cara tracciona; la simetría de caras (1e-12); el canto útil con la horizontal por fuera; la frontera en la flexión (exacta en 3 600 nubes); el cortante fuera del plano y el del machón a mano; los mínimos.

## 8. Sin mirar

- La app, el editor, el dibujo, la CLI de extremo a extremo, el MCP, el informe de `fem revisar` y los bancos de Chrome.
- El sismo real del programa (CQC con varios modos) en la combinada y en las franjas de muros: sólo un modo sintético o lectura.
- Pilares con punto fijo, de acero o circulares dentro de una combinada o como excéntricos de una centradora.
- Muro sobre losa de cimentación, muro apeado y muros apilados de distinto espesor.
- El cortante de la viga de atado con su tracción, y su cuantía mínima como tirante.
- La física interna del módulo de zapatas más allá del oráculo (anclajes, cuantías).
- Un armado de zapata escrito a mano que no llega a mínimos.
- Las baterías de vitest no se pasaron enteras (máquina compartida); sí las de zapatas (52) y `vigasAtado.test.ts` (12).

## 9. Orden propuesto

1. **A3-1 y A3-16 juntos:** los cortes de los muros por la recta ajustada, y lo no comprobado a `pendientes` (franja sin estaciones, estación sin valor, perfil no válido). Con ello cae A3-13.
2. **A3-3:** el tramo de pandeo entre forjados reales y β con la cabeza libre.
3. **A3-2:** los cruces de muros como encuentros.
4. **A3-4, A3-6 y A3-7:** la combinada (banda recortada, pilar girado, perímetro abierto al extremo), con sus casos en el oráculo.
5. **A3-5 y A3-9:** los esfuerzos de la centradora desde la cuenta lineal por caso base; un par por pareja de pilares.
6. **A3-8:** el parche de ρl.
7. **A3-14, A3-15 y A3-17:** machones cortos, dinteles (fila o pendiente) y la fisuración con tracción.
8. Lo demás: A3-10, A3-11, A3-12 (antes de MU4), A3-18, A3-19 y los leves.

**Decisiones del usuario que piden:** A3-3 (β = 2 o pendiente con la cabeza libre), A3-6 (cuadrado equivalente o aviso), A3-14 y A3-15 (comprobar o dejar pendiente), A3-10 (bajar el ángulo, sumar el momento o avisar) y la cara superior de la combinada (§6).

## 10. Correcciones (2026-12-06)

Cada una, con su prueba (`src/compilador/auditoria3Muros.test.ts` y `src/comprobaciones/auditoria3.test.ts`, que fallan con el código de antes) y con el script de su auditor repetido después.

| # | Qué se hizo | Dónde |
|---|---|---|
| A3-1, A3-13 | Los cortes de franjas, machones, dinteles y base van por la recta de la malla del tramo (`rectaAjustada`: la dirección, de sus nudos interiores; los extremos, de los nudos de esa recta más cercanos a los dibujados). Sin ajuste, los mismos bits | `esfuerzosMuros.ts` (`tramosMalla`) |
| A3-2 | El cruce de un tramo de otro muro con el tramo (intersección de segmentos) es un encuentro, como sus vértices | `franjasMuros.ts` |
| A3-3 | Cada franja vertical lleva sus tramos de pandeo (`pandeo`), entre las cotas en que algo sujeta al muro en su ancho: una losa que comparte nudo con él, o un diafragma con alguna barra horizontal (`Consultas.nudosSujetosMuro`). El diafragma de una planta vacía no cuenta. Con la cabeza sin sujetar, β = 2 (lo que decía `muros.md` §4.3), salvo que se escriba el β | `consultas.ts`, `demandas/muros.ts`, `comprobar/muros.ts` |
| A3-16 | Una franja sin estaciones o con estaciones sin valor deja el muro pendiente; `fem consultar muro` avisa (`muro/franja-sin-estaciones`, `muro/base-sin-valor`) | `comprobar/muros.ts`, `agente/muros.ts` |
| A3-17, M2-9 | La fisuración con tracción de membrana va con M + N·t/2, cota superior de la fuerza del acero (del 4 al 17 % por encima de la sección fisurada exacta); con sólo tracción también hay fila | `comprobar/muros.ts` |
| A3-12 | La tributaria de cada nudo de la base (`intervalo`), sólo donde hay muro | `franjasMuros.ts`, `agente/muros.ts` |
| A3-4 | La banda transversal, su intersección con la zapata y con la mitad de lo que hay hasta el eje del pilar vecino | `combinadas.ts` |
| A3-6 | Un pilar a más de 1° de los ejes de la zapata entra como el cuadrado de su mismo perímetro | `combinadas.ts` (`ejeCombinada`) |
| A3-7 | Además del perímetro cerrado, los abiertos hacia un extremo de la zapata a menos de 2d (`punzonamientosAbiertos`), con el β de borde; si no cabe ninguno, pendiente. Sólo hacia los extremos: a lo ancho lo cubre la banda transversal. El oráculo los construye por su cuenta (alarga el pilar hasta el extremo y recorta el contorno) y coincide a ≤ 0,2 % | `combinadas.ts`, `validacion/co/oraculo_combinada.py` |
| A3-5 | La centradora cuya zapata se salta una combinación de ELU (el pilar tira, o el módulo la rechaza) queda pendiente (`incompleta`). Es la corrección mínima: sacar sus esfuerzos de la cuenta lineal por caso base queda por hacer | `comprobar/zapatas.ts`, `zapatas.ts` |
| A3-9 | Dos centradoras mutuas son un solo par, pendiente; y una centradora que acaba en una zapata con un lindero en su dirección, también | `zapatas.ts` |
| A3-8 | Parche de la copia de Concreta (`corrige`, el único que cambia un resultado): ρl = √(As,x·As,y)/(1000·d). Con las dos parrillas iguales, los mismos bits. Por subir a Concreta | `scripts/copiar-concreta.ts`, `scripts/parches-concreta/zapata-rho.*` |
| A3-19 | Agotada una parrilla, la búsqueda sube el canto y vuelve a la parrilla menor antes de rendirse | `armar/zapatas.ts` |

**Lo que cambia en los resultados:**

- **Referencia congelada de MU3,** regenerada a sabiendas: en el muestrario, dos filas de fisuración de M2 suben (0,078 → 0,099 y 0,112 → 0,129, A3-17); en el núcleo con sismo, cuatro filas más (89 en vez de 85). Todos los muros siguen cumpliendo y el armado propuesto no cambia.
- **Oráculo de la combinada,** regenerado con los perímetros abiertos.
- **Las propuestas de combinadas** con un pilar de lindero o de vuelo corto llevan más armadura a lo ancho (lo que antes faltaba).
- Lo demás (franjas de muros sin ajuste ni cruces, zapatas aisladas con parrillas iguales, centradoras sin tracción), los mismos resultados.

**Decididas por el usuario y hechas (2026-12-07),** como las recomendaba Claude:

| # | Qué se hizo | Dónde |
|---|---|---|
| A3-3 | El β = 2 con la cabeza libre, confirmado | — |
| §6 | La cara superior de la combinada, siempre armada: sin superior, la fila `cuantia-min-sup` no cumple (antes, se daba por buena hasta el momento de fisuración del hormigón en masa); la propuesta empieza con la menor de la tabla | `combinadas.ts` |
| A3-10 | El momento de lado de una centradora oblicua: su fuerza actúa a su desvío de la perpendicular (`desvio`), y la carga que se da al módulo lleva a·dv en Mx y b·du en My, de resolver el equilibrio con los dos brazos (`fuerzasOblicuas`; en una de esquina las dos descargas se acoplan). Con el módulo, la misma descarga y la presión de la estática de verdad (Z2-3 a 14,9°: qb 221,9 kPa, a mano). Sin desvío, los mismos bits | `comprobar/zapatas.ts` |
| A3-14 | Cada machón, a flexocompresión en su plano en su base y su cabeza (la sección L × t con las verticales de las dos caras repartidas a lo largo, cada barra con su tributaria y los refuerzos que la cubren; `momentoSeccion`, los primitivos de `capacidadFranja`). Los de L < 4t (CE A19 §9.5), además como pilar: flexión esviada de §5.8.9(4) con el momento de fuera de su plano aumentado como en el pandeo de las franjas, con su N y su tramo de pandeo. Con el sismo, la demanda de más tracción y la de más compresión. Al proponer, un refuerzo vertical en las dos caras en todo su largo. Oráculo independiente en `validacion/mu/oraculo_muro.py` (a ≤ 1,5 %) | `demandas/muros.ts`, `comprobar/muros.ts`, `armar/muros.ts` |
| A3-15 | Los dinteles con luz ≥ 3·canto, como vigas de b = t con el módulo de vigas en su inicio, su centro y su fin (flexión de cada cara, cuantías, fisuración y cortante), con su armado propio (`armado.muros.<id>.dinteles.<dintel>`: inferior, superior y cercos) o, sin él, con lo que da la parrilla (una horizontal de cada cara abajo y arriba, y la vertical como cercos de dos ramas). Al proponer, el armado propio si la parrilla no basta. **Los de gran canto (luz < 3·canto, CE A19 §5.3.1(3)) quedan pendientes:** piden bielas y tirantes. El límite es el del CE, no el doble del canto que se dijo al proponerlo | `armadoMuros.ts`, `demandas/muros.ts`, `comprobar/muros.ts`, `armar/muros.ts` |

**Lo que cambia con ellas:**

- **Los machones:** filas nuevas en la referencia congelada de MU3; todas cumplen (la mayor, 0,29 del machón corto de M2 en PL1) y el armado no cambia.
- **Las combinadas** sin superior escrita ya no cumplen, y la propuesta siempre la pone.
- **Las zapatas con una centradora oblicua** (más de 1e-6 m de desvío) ven el momento de lado; con la viga en perpendicular, nada cambia.

### 10.1 Los dinteles de gran canto, por bielas y tirantes (2026-12-07)

A petición del usuario, tras A3-15 (que los dejaba pendientes: en los ejemplos, todos). `bielasTirantesDintel` (`comprobar/muros.ts`), CE A19 §6.5, con los límites que ya usa el módulo de encepados de Concreta:

- **El modelo:** una celosía de cordones paralelos a z, con bielas a 45°. **El brazo** es el de las vigas de gran canto continuas, porque el dintel está empotrado en sus machones (CEB-FIP 1978, Leonhardt): z = 0,2·(l + 1,5h) si l ≥ h y 0,5·l si l < h, sin pasar de 0,9·d. En l = 3h da 0,9h y enlaza con la viga normal.
- **Tirantes** (§6.5.3): en cada cara y en sus tres secciones (inicio, centro y fin), T = M/z + 0,5·V (el decalaje de §6.2.3(7) con cot θ = 1) frente a las barras de esa cara del dintel.
- **Bielas** (§6.5.2): V ≤ b·z·0,6·ν'·fcd/2. Los nudos CCT (0,85·ν'·fcd) quedan del lado seguro.
- **Cercos** (los tirantes verticales): V ≤ Asw/s·z·fywd.
- **Malla mínima del alma** (§9.7(1)): en cada cara y dirección, el 0,1 % de la sección y al menos 150 mm²/m, con la parrilla (y sus refuerzos) en el centro del dintel. Al proponer, va con las reglas de la parrilla base.
- **Proponer:** si la parrilla no basta, el armado propio del dintel, como en los esbeltos.

**Validación:**
- oráculo independiente en `validacion/mu/oraculo_muro.py` (`bielas_tirantes`): z exacto, tirantes y cercos a ≤ 1 %, la biela a ≤ 0,5 % (el fcd de la tabla de Concreta va redondeado, CO4-1);
- el brazo frente al propio modelo de elementos finitos (`validacion/mu/brazoGranCanto.ts`, `out_brazo.txt`): en un muro con un hueco de l/h de 0,7 a 2,8, con gravedad y con una carga horizontal en su plano, la tracción del modelo cortada en franjas nunca pasa del tirante de la regla con el mismo momento (el peor, 1,17 veces sin el decalaje). Los dinteles del modelo trabajan además con mucha compresión (efecto arco), que la regla no cuenta;
- la propuesta cumple y uno menos no (`muros.test.ts`).

**Lo que cambia:** M2 del muestrario y el núcleo vuelven a cumplir. Los dinteles de M2, con lo de la parrilla (el mayor, 0,96, es la malla vertical del alma); el del núcleo con sismo, con su armado propio, 2Ø12 abajo, 3Ø12 arriba y cØ8/200 (el mayor, 0,95). Los armados de la parrilla no cambian.

**Decisiones de Claude, confirmadas por el usuario el 2026-12-07:**
- **BT-a, el brazo:** el de las vigas de gran canto continuas (CEB-FIP, Leonhardt), sin pasar de 0,9·d.
- **BT-b, el modelo:** cordones paralelos con bielas a 45°, el decalaje 0,5·V en los tirantes y la biela fisurada (0,6·ν'·fcd) en lugar de comprobar cada nudo.
- **BT-c, los tirantes:** sólo con las barras del dintel (su armado propio o las dos de la parrilla). No se cuenta la malla horizontal de la banda del tirante, que también ayuda.
- **BT-d, el axil del dintel:** no se cuenta. En el modelo es de compresión, por el efecto arco, y con diafragma rígido lo ata el forjado. Un dintel traccionado quedaría del lado inseguro.
- **BT-e:** la malla mínima del alma, la de §9.7(1) con sus valores recomendados.

**Sin comprobar:** la armadura diagonal de las vigas de acoplamiento con sismo (es de la norma sísmica europea de ductilidad; no está en la NCSE-02). El anclaje de los tirantes, hecho en §10.2.

### 10.2 Lo que quedaba (2026-12-07)

A petición del usuario: A3-5 por la cuenta lineal, A3-11, A3-18, los leves de §5 y el anclaje de los tirantes de los dinteles de gran canto.

| # | Qué se hizo | Dónde |
|---|---|---|
| A3-5 | Los esfuerzos de la centradora salen de la cuenta lineal por caso base, como la descarga de CO5-j6: ΔN de cada caso (con la zapata del pilar excéntrico tal como está, `descargasPorCaso`), combinado en cada combinación (con el sismo, una sola amplitud por variable, VS-o): Vd = \|ΔN\|, Md = \|ΔN\|·(ℓ − dCara), y la cara traccionada por su signo. Va con las dos variantes de la zapata excéntrica, sin y con las descargas de sus propias centradoras (`porCasoSinDescarga`), porque las dos se comprueban. Ya no hace falta que el módulo de zapatas acepte cada combinación: una combinación en que el pilar tira entra en la viga como las demás. La viga sólo queda incompleta si en alguna combinación de ELU la zapata se levantaría con todo (R + 0,9·peso ≤ 0, con R = N + ΣΔN). Si falta algo (sin casos, la viga más corta que su brazo), lo de antes, con el módulo | `demandas/zapatas.ts` (`combinarEscalar`), `comprobar/zapatas.ts` (`linealCentradoras`), `zapatas.ts` |
| A3-11 | La combinada a uno de cuyos pilares llega una centradora se comprueba con y sin su descarga (`conDescargasCombinada`, el axil de cada caso menos el ΔN del pilar), y cada fila es la peor de las dos. Si la zapata excéntrica no tiene medidas (o queda incompleta), la combinada queda pendiente y lo dice. Con `ids`, se visitan también las excéntricas cuyas centradoras llegan a la combinada | `combinadas.ts`, `zapatas.ts` |
| A3-18 | La búsqueda de la combinada se repite desde tres largos mayores que el mínimo (cada 20 cm), y se queda la de menos hormigón; las que ya no pueden dar menos se podan. En la auditoría, con N y 1,3·N a 4,5 m, de 1,27–1,47 veces el hormigón de la mínima por fuerza bruta a 1,21–1,24, con menos de la mitad de su acero (743 frente a 1 645 kg; 415 frente a 777; 1 291 frente a 2 962): la búsqueda no cambia acero por hormigón, y lo que queda de diferencia es eso. Lo que añaden los arranques es poco: en siete casos, del 0 al 4 % de hormigón, por de 2 a 10 veces el tiempo de la búsqueda sola (siempre menos de 1 s por combinada). Con doce arranques (hasta 2,4 m más) no se ganaba más del 0,2 % sobre los tres, a cuatro veces el coste; arrancar desde la mejor ya hallada, en vez de desde la mínima, es barato pero pierde casi todo | `combinadas.ts` (`proponerCombinada`) |
| Z3-5 | Que tres pilares estén alineados ya no depende del orden: el ángulo se mide desde el extremo más cercano | `combinadas.ts` (`ejeCombinada`) |
| Z3-6 | El anclaje a lo largo, en cada vuelo con su tensión (antes, sólo el mayor); un extremo sin vuelo (< 5 cm, un lindero) se ancla con patilla y no tiene fila | `combinadas.ts` |
| H1 | El oráculo de zapatas, válido (un FS infinito es `null`) y en una prueba (`oraculo-zapata.test.ts`: los 8 casos, terreno y armado a 1e-6, punzonamiento a 5e-3); la referencia congelada de CO5 (`congelado-co5.test.ts`, `validacion/co/congelarZapatas.ts`: centradas, de borde con sus centradoras, y una combinada con una centradora que llega a ella) | `validacion/co/`, `src/comprobaciones/` |
| H4 | El croquis de la zapata con lindero según y dibuja las capas como se calculan (la de y debajo) y lo dice | `app/src/editor/CroquisArmado.tsx` |
| V1, V2 | La viga de cimentación es centradora en el sentido que tenga (`sentidoCentradora`, en el editor, el rótulo y la ficha); al dibujarla, sólo si apunta hacia dentro de un lindero de la zapata (a ≤ 15°) y le queda una por poner (`admiteCentradora`) | `src/editor/vigasCimentacion.ts`, `app/src/editor/FichaVigaCimentacion.tsx` |
| M1-6 | Con sismo, el `n` de la envolvente de una franja de muro, el de más tracción de cada cara (antes, de un solo signo) | `franjasMuros.ts` |
| M2-6 | El pandeo de una franja vertical, con todos los pares comprimidos (`EstacionMuro.compresiones`) y no con la frontera de flexocompresión | `demandas/muros.ts`, `comprobar/muros.ts` |
| M2-7 | Cortante fuera del plano con M ≈ 0 en las dos caras: las dos | `comprobar/muros.ts` |
| M2-8 | Un refuerzo cuenta en una franja por la parte de su ancho que cae en ella (antes, entero si cubría su centro: uno de 10 cm, como un metro); la estación de prueba de la propuesta, del ancho de la franja | `comprobar/muros.ts`, `armar/muros.ts` |
| M2-11 | `armar/muros.ts` ya no toca la vertical izquierda en la pasada de la derecha; `muros.md` §4.3, al día | `armar/muros.ts`, `muros.md` |
| §10.1 | **El anclaje de los tirantes de los dinteles de gran canto** en los machones de cada extremo (CE A19 §9.7(3) y §6.5.4(7)): desde la cara del hueco, con σsd = T/As ≤ fyd del tirante en esa sección y la longitud de `computeAnchorage` (la del módulo de forjados: la posición de adherencia por la cara y el canto, y el mínimo con fyd), frente al largo del machón menos el recubrimiento. Si la recta no cabe y con patilla o en U (α1 = 0,7) sí, aviso; si tampoco, falla, y la propuesta sube el armado propio del dintel. Sin machón junto a un extremo (el hueco llega al final del tramo), pendiente. Un machón cortado por un hueco más bajo queda del lado seguro | `comprobar/muros.ts` (`anclajeTirantes`), `compilador/esfuerzosMuros.ts` (el tramo del dintel) |

**Sólo documentados, sin cambiar el código:** el pilar circular en medianera (H2: el cálculo, 5,4 cm más excéntrico que el dibujo, del lado seguro); la viga de atado junto a una zapata sin medidas, comprobada hasta el eje (V3, del lado seguro); que el oráculo de la combinada no cubre el criterio (Z3-7) y el de muros repite fórmulas (M2-10); el anclaje de los refuerzos de los muros (la otra mitad de M2-8: la propuesta ya los alarga con su anclaje, pero no se comprueba en lo escrito a mano); y la tracción cuasipermanente con momento nulo, que ya tiene fila desde A3-17.

**Lo que cambia en los resultados:**

- **Centradoras:** con viento, en el edificio de 3 × 3 de CO5, las mismas que antes (`validacion/co/medirCentradoras.ts`, comparado con un árbol de trabajo en el commit anterior; 16 llamadas menos al módulo). Con el sismo, la de esquina pasa de 123,7 a 122,5 kN de cortante (−1 %: una sola amplitud en vez de la del módulo), y las propuestas no cambian. Las que antes quedaban pendientes porque su pilar tira se comprueban y se proponen.
- **Referencia congelada de MU3,** regenerada a sabiendas: sólo filas nuevas, las del anclaje de los tirantes (de 0,13 a 0,28; `validacion/mu/out_cambiosAnclaje.txt`), y ningún otro cambio, ni en lo propuesto ni en lo que cumple. M2-8 no mueve nada en ella.
- **Las combinadas** con cargas desiguales salen con menos hormigón.
- **Validación:** `auditoria3.test.ts` (A3-5 frente a la cuenta a mano; A3-11, la fusión igual a la peor de las dos comprobaciones; A3-18; Z3-5; Z3-6; M2-7; M2-8), `vigasCimentacion.test.ts`, `muros.test.ts` (el anclaje frente a la fórmula a mano, a ≤ 0,5 %: el fctm de la tabla de Concreta va redondeado), `oraculo-zapata.test.ts` y `congelado-co5.test.ts`.
