# Auditoría M1: lectura de resultados de los muros (MU2, MU2-2) y empuje del terreno (MU1)

Sólo lectura: no se ha tocado el repositorio. Scripts en `C:\Users\javie\AppData\Local\Temp\claude\s\756954954017\scratchpad\m1\` (se ejecutan con `bun <script>` desde la raíz del repo; `lib.ts` es el común).

**Resumen:** 2 hallazgos graves, 2 medios y 2 leves. El núcleo de MU2 (convenio de caras, signos, Σ franjas = corte, estaciones a los dos lados de la cota, huecos, polilíneas cerradas, muro al revés) y el empuje de MU1 (Ka, K0, sobrecarga, freático, lado) están sanos en lo que he medido.

---

## Hallazgos

### M1-1. Un vértice de muro que el compilador mueve de lado (ε_snap) deja al muro sin franjas, sin perfil de base y con machones y dinteles a cero, sin aviso — GRAVE, CONFIRMADO

- **Dónde:** `src/compilador/franjasMuros.ts:289` (`enPlanta`), `:377-384` (`corte`), `:624-629` (`perfilBase`); `src/compilador/esfuerzosMuros.ts:250` (machones) y `:286` (dinteles). Todos definen el plano y el rectángulo del corte con la recta **dibujada** del tramo (`t.A`, `t.u` de `m.muro.puntos`), mientras que la malla está en la recta **ajustada** por `ajustarMuros` (`src/compilador/muros.ts:96-152`, C3-b). `tramosMalla` encuentra los nudos con ε_snap (5 cm), pero el rectángulo del corte tiene `z: [0, 0]` con TOL_CORTE = 1e-6 m.
- **Escenario:** dos muros en L; el primer punto de B dibujado a 2 mm (o 1 cm, o 3 cm) de lado del extremo de A (un calco de DXF). El compilador lo une y avisa sólo de «El punto 1 del muro B se mueve 0,2 cm» (`muro/ajuste`). Pasa igual con un vértice unido a un nudo de viga o con una T oblicua.
- **Medido** (`b2_snap.ts`, `b3_comprobar.ts`, `f_machon.ts`; B de 6 × 3 m con empuje de 30 kN/m²):

  | | B exacto | B a 2 mm de lado |
  |---|---|---|
  | estaciones de sus franjas | 153 | 11 |
  | franjas con demanda (`fem consultar muro`) | 9 de 9 | 1 de 10 |
  | mayor Wood–Armer, cara derecha | 123,65 kN·m/m | 102,33 |
  | mayor Wood–Armer, cara izquierda | 32,13 | 4,71 |
  | perfil de la base | válido | `valido: false`, sin ningún diagnóstico |
  | machón de 3 m, base (N / Vy / Mz con carga en cabeza) | −208,9 / 87,6 / 151,0, válido | 0 / 0 / 0, **`valido: true`** |
  | machón de 2 m, base N | −106,8 | −33,1, `valido: true` |
  | dintel, cortante inicio / fin | 6,8 / 58,7 | −14,6 / 12,3, `valido: true` |
  | MU3 (`demandasMuro` + `proponerMuro`) | 8 refuerzos, cumple | 9 de 10 franjas sin estaciones, **1 refuerzo, `cumple: true`, `pendientes: []`** |

  La consulta no lleva ningún diagnóstico. Los machones y dinteles son código de C5 (anterior a MU), pero salen en `fem consultar muro` y alimentan el cortante en el plano de MU3.
- **Corrección propuesta:**
  1. que `tramosMalla` devuelva `A` y `u` de la recta ajustada (los puntos ajustados de `ajustarMuros`, guardados en el mapeo o en `MuroCompilado`, o ajustados a los nudos extremos del tramo) y que franjas, perfil, machones y dinteles corten por ella;
  2. una guarda de regla de oro 2: una franja vertical sin estación de base o de cabeza (salvo hueco), una horizontal sin sus extremos, un perfil no válido o un corte de machón sin ninguna lámina tienen que ser un error visible, no un vacío (véase M1-5).

### M1-2. Dos muros que se cruzan (+) sin vértice en el cruce: la franja horizontal no tiene estación en el apoyo y su momento sale hasta un 33 % bajo — GRAVE, CONFIRMADO

- **Dónde:** `src/compilador/franjasMuros.ts:308-317`: los «encuentros» sólo se buscan entre los **vértices** (`w.muro.puntos`) de los otros muros que caen en el interior del tramo. Un muro que pasa de largo por el cruce (su interior corta el interior de éste) no da estación.
- **Escenario:** muro A de 8 × 3 m con empuje uniforme de 30 kN/m² y un muro B perpendicular en x = 4. Invariante: B dibujado como un tramo (4, −3)→(4, 3) o como polilínea con vértice en el cruce (4, −3)→(4, 0)→(4, 3) es la misma estructura.
- **Medido** (`c_cruce.ts`, franja `A:T1:H3`, mayor |mx| en kN·m/m):

  | | h = 0,75 (por defecto) | h = 0,25 |
  |---|---|---|
  | B con vértice en el cruce (estación «encuentro», nodal) | 76,63 | 78,28 |
  | B en T (referencia cercana) | 76,83 | 77,39 |
  | B de un tramo, cruce en x = 4,0 (sólo «paso», por campos) | 54,28 (−29 %) | 68,28 (−13 %) |
  | B de un tramo, cruce en x = 4,1 (fuera de la rejilla de 0,25 m) | 51,13 (−33 %) | 64,60 (−17 %) |

  Sin aviso, del lado inseguro: el pico del momento negativo sobre el apoyo se lee con el SPR, que lo alisa.
- **Corrección propuesta:** buscar también los cruces de los tramos de los otros muros con el tramo (intersección de segmentos, con ε_snap), no sólo sus vértices; ajustarlos a `ss` como ya se hace.
- **Plausible, no reproducido:** lo mismo con un muro del mismo id que vuelve sobre sí mismo (`w === m` se salta, línea 311) y con otros apoyos de la flexión horizontal que no son muros (un pilar embebido o una viga perpendicular).

### M1-3. El perfil de la base reparte la fuerza de la jamba dentro de una puerta: la ventana junto a la puerta sale un 11–13 % baja y «bajo la puerta» aparece carga — MEDIO, CONFIRMADO

- **Dónde:** `src/compilador/franjasMuros.ts:643-645` (la tributaria de cada nudo va «hasta la mitad de lo que hay hasta el nudo de al lado», aunque en medio haya un hueco que arranca de la base) y `src/agente/muros.ts:151-152` (`ventanasBase`, mismos intervalos).
- **Escenario:** muro de 6 × 3 m con 100 kN/m en cabeza y una puerta de 1 m (s = 2,5–3,5, z = 0–2,1).
- **Medido** (`a_puerta.ts`): la suma se conserva (300 kN por machón, exacto), pero el reparto no:
  - h = 0,25: el nudo de la jamba (16,6 kN, que son ~133 kN/m en su medio elemento) se da como 26,6 kN/m en 0,625 m, 0,5 m de ellos dentro de la puerta. La ventana [1,5; 2,5] da 108,2 kN/m; las reacciones de sus nudos, 121,5 (−11 %).
  - h = 0,75: 97,0 frente a 111,3 (−13 %).
  - Las ventanas que caen en la puerta dan 26,6–47,7 kN/m donde no hay muro.
- **Efecto:** la «ventana de más compresión» (MU-i, la de la zapata corrida) queda baja justo donde el axil se concentra. En este ejemplo el máximo global está en los extremos y no cambia; cambia con concentración en la jamba.
- **Corrección propuesta:** tributaria sólo donde hay muro (medio elemento hacia cada vecino unido por una lámina de la fila de la base).

### M1-4. Un vértice movido a lo largo del propio muro (T corta 3 cm): la estación del extremo pasa a campos sin decirlo — MEDIO, CONFIRMADO

- **Dónde:** `src/compilador/franjasMuros.ts:320` (los extremos van en `t.s0` y `t.s0 + t.largo` dibujados, sin `ajustar(ss, …)` como los encuentros y las jambas) y `:468-472` (el respaldo a campos).
- **Escenario:** B empieza 3 cm antes de llegar al eje de A; el compilador lo alarga.
- **Medido** (`b_snap.ts`): la estación `extremo@0` de `B:T1:H3` sale por campos con −42,26 kN·m/m; con el vértice exacto, nodal, −45,93 (−8 %). El perfil de la base empieza en s = −0,03 con Σ tributaria 5,97. Sólo se nota en `metodo: "campos"`.
- **Corrección propuesta:** la misma de M1-1 (geometría ajustada) o ajustar los extremos a `ss`.

### M1-5. Franjas sin estaciones y estaciones no válidas se saltan en silencio en los resúmenes — LEVE (es lo que hace graves a M1-1), CONFIRMADO por lectura y por M1-1

- **Dónde:** `src/agente/muros.ts:221-227` (un NaN o una franja vacía dejan `izquierda: null`, que se lee como «no pide»), `src/agente/render/muro.ts:81-88` (sin celda, gris), `src/comprobaciones/demandas/muros.ts:201-250` (avisa de las estaciones sin valor, pero no de la franja con 0 estaciones), `src/compilador/franjasMuros.ts:484` (una estación con `q.w = 0` queda no válida sin diagnóstico) y `:646` (perfil no válido sin diagnóstico).
- **Corrección propuesta:** diagnóstico de error cuando una franja no tiene sus estaciones obligadas o el perfil no vale, y `pendiente` en MU3.

### M1-6. Con el sismo del programa, el `n` que acompaña a cada cara en `envolvente` es el de un solo signo — LEVE, PLAUSIBLE (no reproducido)

- **Dónde:** `src/compilador/franjasMuros.ts:533` y `:546-547`: `nIzquierda` y `nDerecha` salen de `combinarLogico` (signo del modo dominante) aunque el Wood–Armer de esa combinación sea el pésimo. `fem consultar franja` lo da como «su n».
- MU3 no lo usa (va por `porCombinacion`, con `nMenos` y `nMas`), así que sólo afecta a quien lea ese n para una flexocompresión a mano. Bastaría documentarlo o dar los dos.

---

## Revisado y sano

| Qué | Con qué cuenta | Resultado |
|---|---|---|
| Ka de Coulomb por cos δ | fórmula general (α = 90°, β = 0) en `h_empuje.ts`: φ/δ = 30/0, 30/20, 35/23,33, 25/10 | idéntico a 5 cifras; con δ = 0, Rankine; K0(30°) = 0,5 |
| Ley con sobrecarga y freático | integral numérica de la ley teórica frente a la base del muro en ménsula de dos plantas (`h_empuje.ts`) | M de la base a +0,3…+1,0 %, V a +0,1…+0,8 %; rasante entre plantas (4,2 m) y freático a 1,3 m o en la rasante, bien |
| Lado del empuje | terreno «derecho» e «izquierdo» | tracciona la cara del terreno en la base; simétrico exacto |
| Σ franjas = corte del tramo | muro de dos plantas con losa, ventana y puerta alta, dos casos, todas las rectas nodales (`g_varios.ts`) frente a un `Cortes` independiente | iguales a 4 decimales en My y N, con el ancho en muro correcto junto a los huecos |
| Cota del forjado | mismas estaciones | se toman los dos lados; el salto es el momento de la losa |
| Huecos | H2, H5, H6 de `g_varios.ts` | no hay estaciones dentro del hueco; jambas del lado con muro; `anchoEnMuro` parcial correcto |
| Muro al revés | el mismo muro con huecos y losa, 278 estaciones, 4 combinaciones (`i_reves.ts`) | las mismas demandas en las mismas caras físicas a 5e-11 |
| Polilínea cerrada | depósito cuadrado y triangular (60°), `d_poligono.ts` | los 4 (3) tramos idénticos, dos extremos por tramo, nodales; horario con terreno a la izquierda = antihorario con terreno a la derecha, con las caras cambiadas |
| mx (nodal) frente a my (campos) | base empotrada en flexión cilíndrica | my/mx = 0,201 y 0,200 (ν = 0,2), mismo signo |
| `refinoMuros` | L de dos plantas con losas y muro en T (`i_reves.ts`, 3) | con y sin él compila, equilibra, todos los nudos del muro en las cotas son de la losa y viceversa; estaciones nodales |
| `refinoMuros: false` = malla de antes | `congelado-c3.json` de `2eb502c` frente a HEAD (`j_congelado.py`) | las 11 entradas de antes idénticas; 3 nuevas `-mu` (no he ejecutado el test) |
| Ejemplos | `ejemplos/app/muestrario.json` y `nucleo.json` (`e_ejemplos.ts`) | ningún `muro/ajuste`, 0 franjas sin estaciones, 0 no válidas, 0 de cara por campos, bases válidas (M1-1 no les afecta) |
| Lectura de código | conversión de signos con la normal invertida (`franjasMuros.ts:418-423`, `:637`) | coherente con el convenio de `cortes.ts` |

## No mirado

- El sismo del programa en las franjas (`woodArmerPesimo`, `partirLogico`): sólo leído, sin modelo con sismo.
- Muro sobre losa de cimentación, muro apeado (`base: "ninguno"`) y muros apilados de distinto espesor: sólo por lectura.
- `src/visor/muros.ts` y `src/agente/render/muro.ts`: leídos por encima; sin comprobar el dibujo ni el bit a bit con la CLI.
- Girar el edificio 90° (lo cubre el test del repo con un muro recto; no lo he repetido con huecos).
- Pilar embebido o viga perpendicular como apoyo de la flexión horizontal (ver M1-2).
- No he pasado `franjasMuros.test.ts` ni el congelado de C3 (máquina compartida).
- Tiempos: no medidos, como se pidió.
