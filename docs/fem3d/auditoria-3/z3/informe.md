# Auditoría Z3: la zapata combinada (fase ZC)

Auditoría de sólo lectura, 2026-12-06. No se ha tocado el repositorio. Los scripts están en
`C:\Users\javie\AppData\Local\Temp\claude\s\756954954017\scratchpad\z3\` y se ejecutan con `bun <script>` desde la raíz del repo.

**Resumen:** 1 hallazgo grave, 3 medios y 3 leves, todos confirmados con script. La estática (resultante, presión lineal, leyes de M y V, signos, giros, canto × cortante, sismo) cuadra con cuentas independientes. Lo que falla está en las reglas que rodean a esa estática: el ancho de la banda transversal, la caja del pilar girado, el punzonamiento junto a un extremo y la búsqueda de la propuesta.

| # | Hallazgo | Gravedad | Estado |
|---|---|---|---|
| Z3-1 | La banda transversal c + h cuenta acero que cae fuera de la zapata (lindero, vuelo corto) o dos veces (pilares cercanos) | **Grave** | Confirmado |
| Z3-2 | Un pilar girado respecto a la zapata entra por su caja envolvente: más perímetro y más cara de los reales | Medio | Confirmado |
| Z3-3 | El punzonamiento de un pilar a pocos cm del extremo queda sin fila o muy bajo: no se prueba el perímetro abierto hacia el borde | Medio | Confirmado el mecanismo; efecto acotado |
| Z3-4 | La propuesta no es «la de menos hormigón»: con cargas desiguales lleva de 3,3 a 4,4 veces el hormigón de otra que cumple | Medio (no es inseguro) | Confirmado |
| Z3-5 | Que tres pilares «estén alineados» depende del orden: el mismo dibujo reflejado se rechaza | Leve | Confirmado |
| Z3-6 | El anclaje a lo largo sólo mira el vuelo mayor | Leve (documentado) | Confirmado |
| Z3-7 | El oráculo es independiente en la integración, no en el modelo, y deja filas sin cubrir | Leve (documental) | Confirmado por lectura |

---

## Z3-1. La banda transversal c + h cuenta acero fuera de la zapata o dos veces — GRAVE, CONFIRMADO

- **Dónde:** `src/comprobaciones/combinadas.ts:731` (`const w = Math.min(p.ax + h, L)`), usado en las filas `transversal-<pilar>` (740, 743) y `cortante-y-<pilar>` (747).
- **Escenario:** la banda de `ax + h` se centra en el pilar (h/2 a cada lado) y sólo se limita a L. No se recorta con el borde de la zapata ni con la banda del pilar vecino.
  - En el pilar de un lindero (el uso clásico de una combinada), media h cae fuera de la zapata: la banda real es `ax + h/2`.
  - En un pilar con vuelo menor que h/2 pasa lo mismo en parte. Las propuestas sin lindero dejan casi siempre un extremo con vuelo corto.
  - Dos pilares a menos de `ax + h` entre ejes comparten acero, que se cuenta en las dos bandas.
- **Medido** (`s2_banda_punz.ts`, N = 1 800 kN por pilar, B = 3, h = 0,8, Ø16/200):

  | Caso | Código | Con la banda que cabe |
  |---|---|---|
  | Lindero, banda real 0,80 m | Td = 953,2 kN frente a As·fyd = 524,6 kN (banda de 1,20 m): 1,817 | As·fyd = 349,7 kN: **2,726** (×1,5) |
  | Dos pilares a 0,90 m | 1,817 cada uno | las dos juntas, en los 2,10 m que ocupan: 2,077 (×1,14) |

- **En las propuestas del propio programa** (`s6_lindero.ts`, dos pilares de 0,40 con N y 1,3·N en ELU, σadm = 250 kPa), la fila `transversal-A` que da por buena y lo que sale con la banda que cabe:

  | N (kN), luz (m) | Propuesta | Código | Banda real |
  |---|---|---|---|
  | 1 500, 3, lindero | 3,7 × 2,9 × 0,75 | 0,753 | **1,117** |
  | 2 500, 3, lindero | 4,2 × 4,35 × 1,0 | 0,662 | **1,030** |
  | 2 500, 4,5, lindero | 5,5 × 3,4 × 1,15 | 0,759 | **1,207** |
  | 3 500, 3, lindero | 4,2 × 6,5 × 1,55 | 0,645 | **1,070** |
  | 3 500, 4,5, lindero | 5,1 × 5,35 × 1,55 | 0,728 | **1,208** |
  | 2 500, 4,5, sin lindero (vuelo 0,16) | 5,8 × 6,8 × 1,7 | 0,759 | **1,133** |
  | 3 500, 4,5, sin lindero (vuelo 0,16) | 5,8 × 7,65 × 1,9 | 0,734 | **1,120** |

  Son 7 de 16 propuestas con el tirante transversal del pilar extremo entre un 3 y un 21 % por encima de su armadura, dadas como «cumple». Con cargas menores manda la cuantía mínima y no se nota.
- **No es la decisión del usuario:** él confirmó la banda c + h. Que esa banda se salga de la zapata no está en el informe ni en la cabecera del fichero.
- **Corrección propuesta:** el ancho de cada banda es la intersección de `[x − (ax + h)/2, x + (ax + h)/2]` con la zapata, y con la mitad de la distancia al eje del pilar vecino si las bandas se pisan. Decirlo en la descripción de la fila, y añadir el caso al oráculo (hoy no comprueba ninguna fila transversal, sólo Td).

## Z3-2. Un pilar girado respecto a la zapata entra por su caja envolvente — MEDIO, CONFIRMADO

- **Dónde:** `combinadas.ts:120-122` (`ax = cx·|cos| + cy·|sin|`, `ay = cx·|sin| + cy·|cos|`).
- **Escenario:** una combinada cuya recta no sigue los lados de los pilares: dos pilares en diagonal, un edificio no ortogonal, un pilar girado. Los «lados» son los de la caja envolvente del rectángulo girado, mayor que el pilar. Con esa caja se calculan las caras (flexión y cortante a lo largo), el vuelo y el 0,25·a del tirante, la banda y los perímetros de punzonamiento. Todo queda del lado inseguro.
- **Medido** (`s5_varios.ts` (b), N = 2 500 kN, 6,4 × 2,6 × 0,7; y `s4_modelo.ts`, P1–P5 del edificio en diagonal: 0,40 × 0,40 da ax = ay = 0,566 y un perímetro de 2,263 m frente a 1,60 m reales):

  | Pilar | Perímetro (caja / real) | vRd,max | Punzonamiento | Transversal | Cortante-x |
  |---|---|---|---|---|---|
  | 0,4 × 0,4 a 0° | 1,60 / 1,60 | 0,686 | 0,742 | 2,028 | 1,445 |
  | 0,4 × 0,4 a 45° | 2,26 / 1,60 | 0,485 | 0,603 | 1,630 | 1,342 |
  | 0,3 × 0,6 a 45° | 2,55 / 1,80 | 0,431 | 0,551 | 1,490 | 1,297 |

  El mismo pilar, sólo por estar girado, baja un 29 % en vRd,max, un 19 % en punzonamiento, un 20 % en el tirante transversal y un 7 % en el cortante.
- **Corrección propuesta:** para un pilar girado, un cuadrado de igual perímetro (lo que ya se hace con el circular), o del lado seguro el rectángulo inscrito. Para las caras de la flexión, la proyección de la mitad del pilar, no de la caja. Como mínimo, un aviso cuando el giro relativo no sea múltiplo de 90°.

## Z3-3. El punzonamiento de un pilar a pocos cm del extremo queda sin fila o muy bajo — MEDIO, mecanismo CONFIRMADO, efecto acotado

- **Dónde:** `combinadas.ts:468-478` (`EN_BORDE = 0.01`; `aMax = min(2d, vuelos libres, …)`) y 504 (`if (!(pz.aMax > 0.05·d)) return null`).
- **Escenario:** el perímetro sólo se abre hacia el borde si la cara del pilar está a menos de 1 cm. A partir de ahí los perímetros son cerrados y no pasan del vuelo. No se prueba nunca el perímetro abierto hacia el extremo (EC2 fig. 6.15), que es el crítico en un pilar cerca del borde. Las propuestas sin lindero dejan `VUELO_MINIMO` = 0,15 m en un extremo.
- **Medido** (`s2_banda_punz.ts` (b), N = 2 500 kN, B = 3,2, h = 0,7; a mano, el perímetro `ay + 2·(ax + vuelo) + π·a` con β = 1,4 y el área descontada con la presión):

  | Vuelo de la cara al extremo (m) | Fila del código | A mano, abierto al borde |
  |---|---|---|
  | 0 (lindero) | 2,105 (abierto) | 2,105 |
  | 0,02 | **no hay fila** | 2,074 |
  | 0,05 | 0,233 | 2,028 |
  | 0,15 | 0,514 | 1,890 |
  | 0,60 | 0,811 | 1,435 |
  | 1,00 | 0,831 | 1,173 |

  Con vuelo 0 el código coincide con la cuenta a mano; con 2 cm la fila desaparece.
- **Por qué no es grave:** el cortante a lo largo en todo el ancho, a d de la cara interior, cubre casi siempre el mismo fallo (en la tabla, 1,89–1,99).
  - En 2 880 combinaciones de N, luz, B, h, vuelo y armadura (`s3b.ts`), sólo 3 cumplen con el perímetro abierto por encima de 1: 1,02 a 1,10 con β = 1,4, y por debajo de 1 con β = 1.
  - En las 12 propuestas del programa de `s3_punz_scan.ts`, el abierto llega a 0,97 donde la fila dice 0,42.
- **Corrección propuesta:** si el vuelo libre de un lado es menor que 2d, probar además los perímetros abiertos hacia ese borde (rectos hasta él) con el β de borde, y quedarse con el peor. Que la fila no desaparezca: si no cabe ningún perímetro, decirlo.

## Z3-4. La propuesta no es «la de menos hormigón que cumple y es rígida» — MEDIO (no es inseguro), CONFIRMADO

- **Dónde:** `proponerCombinada`, `combinadas.ts:862-930` (la subida por grupos y la bajada de un puesto por coordenada); lo afirma `comprobaciones.md` §8.38.
- **Escenario:** dos pilares de 0,40 a 4,5 m con N y 1,3·N, sin lindero, σadm = 250 kPa.
- **Medido** (`s7_optimo.ts`, fuerza bruta sobre L, B y h a pasos de 0,2 y 0,1 con armaduras de la misma tabla, comprobando con `comprobarCombinada` entero):

  | N (kN) | Propuesta | Otra que cumple y es rígida | Hormigón de más |
  |---|---|---|---|
  | 1 500 | 5,8 × 5,65 × 1,45 = 47,5 m³ | 5,5 × 2,2 × 0,9 = 10,9 m³ | ×4,36 |
  | 2 500 | 5,8 × 6,8 × 1,7 = 67,0 m³ | 6,1 × 3,0 × 1,0 = 18,3 m³ | ×3,66 |
  | 3 500 | 5,8 × 7,65 × 1,9 = 84,3 m³ | 6,1 × 4,2 × 1,0 = 25,6 m³ | ×3,29 |

  Salen zapatas más anchas que largas (7,65 m de ancho para dos pilares a 4,5 m) y de 1,9 m de canto. La alternativa lleva más acero (superior Ø25/100).
- **Causa, sin trazar (plausible):** en la propuesta manda `flexion-x-sup` a 1,000. Ante un fallo de grupo «canto» la búsqueda sube el canto o el ancho; el ancho arregla el cortante y la flexión a lo largo sin tocar L, y la bajada final sólo prueba un puesto de una coordenada cada vez.
- **Con cargas iguales** (el caso medido en el informe y los de `s3_punz_scan.ts`) las propuestas son razonables.
- **Corrección propuesta:** ante un fallo de flexión superior, probar antes más armadura superior o más largo que más ancho. Al final, una bajada que cambie ancho por canto, o una búsqueda acotada por volumen. Corregir la frase del informe mientras tanto.

## Z3-5. Que tres pilares estén alineados depende del orden — LEVE, CONFIRMADO

- **Dónde:** `ejeCombinada`, `combinadas.ts:113-117` (el ángulo del pilar intermedio se mide sólo desde el primero) y `ordenarAlineados` (siempre de izquierda a derecha).
- **Medido** (`s8_orden.ts`): A(0; 0), B(5,5; 1,2), C(6; 0) es válida, con B a 1,20 m del eje. El mismo dibujo en el orden C, B, A, o reflejado (B junto al primero), se rechaza por 67°.
- **Efecto:** un pilar intermedio cerca del último puede quedar muy fuera del eje. La torsión N·t de la viga longitudinal no se comprueba (ver plausibles). En la práctica lo frena la fila de despegue a lo ancho, que pide e ≤ B/6.
- **Corrección propuesta:** medir el desvío desde los dos extremos, o limitar t con una distancia en vez de un ángulo.

## Z3-6. El anclaje a lo largo sólo mira el vuelo mayor — LEVE (documentado), CONFIRMADO

- **Dónde:** `combinadas.ts:791` (`Math.max(...vuelosX, 0)`).
- **Medido** (`s6_lindero.ts`): con vuelos de 0,16 y 0,74 m y Ø25, la fila sale «ok» (0,438, 693 mm disponibles). En el vuelo corto hay 110 mm para una barra que pide al menos 250 mm (10Ø): necesita patilla y no se dice. Con lindero sí sale el aviso.
- El informe lo declara («con el vuelo mayor»). Es de detalle, y la tensión de la barra en el vuelo corto es pequeña.
- **Corrección propuesta:** una fila informativa por extremo.

## Z3-7. El oráculo: independiente en la integración, no en el modelo — LEVE (documental)

- **Lo que sí contrasta `validacion/co/oraculo_combinada.py`:** integra por Simpson, resuelve la presión como sistema 2 × 2 y recorta el perímetro de punzonamiento como polígono. Con eso contrasta la aritmética de p(x), M(x), V(x), Mt, Td, Vt, el perímetro y el área, λ, y MRd con parábola-rectángulo.
- **Lo que copia del código:** β y qué ejes divide, `red + (β − 1)·N` frente a `β·red`, el límite `aMax` y el centímetro de «en el borde», el tirante, la regla de rigidez. Un error de criterio en ellas pasaría las dos veces. Z3-3 es ese caso: el oráculo usa el mismo `amax`.
- **Lo que no cubre:**
  - las filas del terreno (GEO, el paso de ejes al módulo);
  - el paso de reacciones a cargas (signos y giros);
  - la fila transversal con su banda (Z3-1);
  - dónde y con qué cara va el cortante a lo largo;
  - vRd,max y u0;
  - el despegue, las cuantías y el anclaje;
  - los extremos con sismo.
- Varias de ellas las he contrastado aquí (abajo) y están bien. Convendría pasarlas a pruebas.

---

## Plausible, sin reproducir

- **Torsión de la viga longitudinal** por pilares intermedios fuera del eje (hasta 15°) y por los Mx de los pilares: no hay fila. La banda transversal equilibra cada pilar por separado, pero la presión real es uniforme a lo largo.
- **Cortante a lo largo con todo el ancho B** en zapatas muy anchas (las de Z3-4 son más anchas que largas): el cortante se concentra junto al pilar y el punzonamiento que lo cubriría está limitado por Z3-3.
- **Cara superior sin armar** entre pilares hasta Mfis del hormigón en masa. Es el criterio del módulo de las aisladas, pero en una combinada es el momento principal del vano. Es una decisión, no un fallo; conviene que el usuario la vea.

## Revisado y sano (con qué cuenta)

- **Signos, giros y canto × cortante de las reacciones** (`s4_modelo.ts`, edificio 3 × 3 con viento de 120 kN por planta; combinadas P1–P2, P1–P4, P1–P5 en diagonal y P1–P2–P3). El centro de presiones del código coincide con el de las reacciones reducidas a mano en ejes globales a ≤ 1,8e-15 m en todas las combinaciones de ELU; ∫p = ΣN y ∫p·x = My a ≤ 7e-13.
- **Invertir el orden de los pilares** (mismo script): las mismas filas, con diferencias ≤ 3e-15.
- **Terreno** (`s1_terreno.ts`, a mano con Navier y el área equivalente): la excentricidad a lo largo va con L y la transversal con B (σmáx 220, 170, 180 y 140 kPa exactos). El peso de la zapata entra en GEO (240 kN) y no en ELU. H·h entra una sola vez. El deslizamiento usa la H total. El qb sin reducir con e < lado/20 es la regla del CTE que aplica el módulo.
- **Despegue:** en ELU es una fila que falla en cuanto pmín < 0, a lo largo y a lo ancho, así que no hace falta el triángulo. En GEO lo trata el módulo con el área equivalente.
- **Sismo** (`s5_varios.ts` (c), un modo con ±400 kN de par de vuelco, momentos y cortantes): ninguna fila da menos que el peor de los dos signos reales. Flexión, cortante, despegue y tirante salen idénticos; el punzonamiento, 0,430 frente a 0,374, del lado seguro. Cada variable se combina por separado, así que el caso «un pilar cargado y el otro descargado» no se pierde.
- **Tracción:** un pilar que tira o la resultante hacia arriba dan pendiente y la zapata no cumple (`s5` (d)).
- **Casos sin acción:** las demandas no son válidas, con su mensaje; no hay «cumple» en vacío (`s5` (a)).
- **Por lectura:**
  - M(x) y V(x) (la integral de la parte lineal y el cierre M(L/2) = 0, hechos a mano);
  - β con los ejes de EC2 (6.43);
  - u0 de borde y de esquina;
  - vRd = vRd,c·2d/a;
  - las unidades de σ (kPa), de λ y de k (120·σadm en kN/m³);
  - NaN e Infinity en una fila dan «fail».
- **Unir al proponer:** lo que no se une se avisa (`zapatas-sin-unir`, `zapatas-solapadas`), y la combinada resultante vuelve a entrar en el control de solapes.

## Lo que no me dio tiempo a mirar

- Pilares con punto fijo, de acero y circulares dentro de una combinada en un modelo real (sólo por lectura).
- El sismo real del programa (CQC con varios modos) y GEO-SIS con su tensión admisible; sólo un modo sintético.
- Tres o más pilares con sismo; una combinada cuyo pilar recibe centradoras de otra zapata.
- El editor y la app (`unirZapatas`, la ficha, el dibujo), `fem armar --escribir` y el worker.
- La traza de por qué la propuesta crece a lo ancho (Z3-4); sólo el resultado.
- Las cuantías mínimas y las separaciones frente a la norma (sólo que usan las funciones del módulo).
- No he ejecutado la batería de vitest del repo.

## Scripts

Todos en `C:\Users\javie\AppData\Local\Temp\claude\s\756954954017\scratchpad\z3\`:

- `comun.ts` (demandas sintéticas)
- `s1_terreno.ts`
- `s2_banda_punz.ts`
- `s3_punz_scan.ts`
- `s3b.ts`
- `s4_modelo.ts`
- `s5_varios.ts`
- `s6_lindero.ts`
- `s7_optimo.ts`
- `s8_orden.ts`
