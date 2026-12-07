# Auditoría M2: comprobar y armar los muros de hormigón (MU3)

Sólo lectura: no se ha tocado el repositorio. Los scripts están en `C:\Users\javie\AppData\Local\Temp\claude\s\756954954017\scratchpad\m2\` y se ejecutan con `bun <script>` desde la raíz del repo.

**Resultado:** 1 hallazgo grave, 4 medios y 6 leves. La sección (flexocompresión), el convenio de signos, la asignación de caras, el cortante, los mínimos y la frontera en la flexión cuadran con cuentas propias.

| # | Hallazgo | Gravedad | Estado |
|---|---|---|---|
| M2-1 | El pandeo toma la altura entre plantas del proyecto aunque no haya forjado que arriostre el muro (doble altura), y β = 1 en un muro con la cabeza libre | grave | CONFIRMADO |
| M2-2 | La flexión en su plano de los machones cortos (≤ ~2 m) no la ve nadie: la franja de 1 m promedia el axil | medio | CONFIRMADO |
| M2-3 | Los dinteles no los comprueba nadie y el muro sale «cumple» sin fila ni pendiente | medio | CONFIRMADO (sin ejemplo que falle) |
| M2-4 | Las estaciones sin valor sólo dan un aviso: un muro puede salir «cumple» con franjas sin comprobar | medio | CONFIRMADO en sintético; no aparece en los modelos reales |
| M2-5 | Fisuración con tracción de membrana (MU3-e): la tensión del acero sale del 6 al 25 % baja | medio | CONFIRMADO |
| M2-6 | La frontera de pares (M, N) no es exacta para la fila de pandeo | leve | CONFIRMADO (el máximo del muro no cambió) |
| M2-7 | Cortante fuera del plano: con M ≈ 0 en las dos caras se toma la izquierda | leve | CONFIRMADO en sintético |
| M2-8 | Un refuerzo cuenta entero en la franja cuyo centro cubre, aunque mida 10 cm, y sin anclaje | leve | CONFIRMADO |
| M2-9 | Tracción de membrana cuasipermanente con momento nulo: sin fila de fisuración | leve | CONFIRMADO en sintético |
| M2-10 | El oráculo sólo es independiente en la sección; pandeo, cortante y machón repiten las fórmulas del código | leve | CONFIRMADO (lectura) |
| M2-11 | Proponer la base: el bucle de la cara derecha cambia la vertical izquierda; §4.3 del informe, desfasado | leve | CONFIRMADO (sin efecto) |

---

## M2-1. El pandeo no mira si hay forjado: doble altura y cabeza libre (grave, CONFIRMADO)

- **Dónde:** `src/comprobaciones/demandas/muros.ts:178-187` (los «tramos de muro entre forjados» son todas las plantas del proyecto entre `desde` y `hasta`) y `src/comprobaciones/comprobar/muros.ts:273-279` (`Lk = beta * (pl.z1 - pl.z0)`, con `beta = a.beta ?? 1`).
- **Lo que dice la decisión:** MU-f (decidida por el usuario) es «cada franja vertical como un pilar de 1 m **entre forjados**, β = 1 **entre diafragmas**», y §4.3 añade «si no, el de un voladizo». El código no comprueba que en cada planta haya un forjado (o diafragma) que toque el muro, ni que la cabeza esté sujeta.
- **Escenario 1, doble altura** (`c_variantes.ts doble`): el núcleo de `ejemplos/app/nucleo.json` con una planta intermedia N1 sin nada (el muro va de C a N2, 6 m, y la losa está en N2). Compila sin avisos; la hipótesis del compilador dice que el diafragma sólo abarca los nudos sobre losas (C2-f), así que el muro no está sujeto en N1.
  - El programa: `plantas del pandeo [N1 0–3, N2 3–6]`, filas «Pandeo entre forjados (N2, Lk = 3,00 m)», λ = 41,6, e2 = 29,9 mm; la peor, 0,954. **cumple = true**, sin pendientes ni diagnósticos.
  - Con la longitud real (el mismo armado con `beta: 2` escrito, Lk = 6 m): λ = 83,1, e2 = 85,7 mm; la peor, 1,013: **no cumple** (2 de 44 filas de pandeo).
  - Aquí el axil es pequeño (28 kN/m, un núcleo de una planta) y por eso la diferencia es corta. A mano, con t = 250, HA-25, d = 203 mm y N = 500 kN/m: Md = 500·(20 + 7,5 + 29,9) mm = 28,7 kN·m/m con Lk = 3 m, y 500·(20 + 15 + 85,7) mm = 60,4 kN·m/m con 6 m: **×2,1**. Con N = 900 kN/m, de 0,47 a 0,98 de MRd.
- **Escenario 2, cabeza libre** (`c_variantes.ts voladizo`): un muro recto «LIBRE» fuera de la losa (empotrado abajo, nada arriba, con un empuje). El modelo lo calcula como ménsula (M de la base ≈ 41 kN·m/m frente a 1,35·20·3²/6 = 40,5 a mano), pero el pandeo sale con Lk = 3,00 m (β = 1). Con β = 2, λ = 83 y e2 = 86 mm. En el ejemplo sigue cumpliendo (0,745 frente a 0,718) porque N = 25 kN/m.
- **Corrección propuesta:** el tramo de pandeo de cada franja vertical, entre las cotas en las que el muro tiene un forjado encima o un diafragma que lo toca (los nudos del muro en esa cota dentro de una losa, un paño o el diafragma del mapeo); las plantas sin forjado no parten el tramo. Con la cabeza sin sujeción, β = 2 o, como mínimo, un `pendiente` que pida el β. Mientras tanto, un aviso.

## M2-2. La flexión en su plano de los machones cortos no se comprueba (medio, CONFIRMADO)

- **Dónde:** `comprobar/muros.ts:425-447` (del machón sólo el cortante) y la decisión MU3-g de `muros.md` §10: «su flexión en el plano no se comprueba aparte (la llevan las franjas verticales con su n)».
- **Por qué no es cierto en un machón corto:** las franjas verticales son de 1 m y llevan el n **medio** de su ancho. Con una distribución lineal, k franjas recogen 1 − 1/k² del momento en el plano: 0 % con una franja (machón ≤ 1 m), 75 % con dos.
- **Medido** (`c_variantes.ts dintel` y `dintel2`: el núcleo con un hueco de 4 m que deja dos machones de 1 m, con el sismo del programa):
  - machón `NUCLEO:N1:T1:M1`, L = 1,00 m: |Mz| pésimo = 41,6 kN·m (ELU-SIS-18) con N = +10,2 kN. A mano, n de borde = N/L + 6M/L² = **259,7 kN/m** de tracción. Lo que ve su única franja vertical: **10,2 kN/m**.
  - En los machones largos sí se recoge en parte: L = 5 m, 52,9 kN/m de borde a mano frente a 26,2 kN/m en la franja extrema.
  - En el muestrario, `M2:CUB:T3:M2` (1 m): borde a mano +14,9 kN/m (tracción); la franja ve sólo compresión.
- **Alcance honesto:** en estos ejemplos el machón aguanta (estimación a mano del momento en el plano con la vertical repartida Ø10/300 en dos caras: ≈ 0,5·524·435·1,0·0,9 ≈ 100 kN·m frente a 42). No he construido un caso que falle. El lado inseguro no está acotado: crece con el sismo o el viento y con el número de plantas.
- **Corrección propuesta:** una fila por machón de flexocompresión en su plano (sección t × L con la vertical repartida, N y Mz de la misma combinación, signos pésimos con el sismo), al menos en los machones de menos de 3 franjas; o un `pendiente` en ellos.

## M2-3. Los dinteles no los comprueba nadie (medio, CONFIRMADO; sin ejemplo que falle)

- **Dónde:** `demandas/muros.ts` y `comprobar/muros.ts` no llaman a `Consultas.dinteles`. No hay fila, `pendiente` ni diagnóstico. §10 no lo menciona.
- **Medido:** las filas de un muro con hueco son sólo `…/flexion`, `…/pandeo`, `…/cortante`, `…/fisuracion`, las reglas y `machon/*/cortante`. Los dinteles existen y tienen esfuerzos:
  - muestrario `M2:H1` (1,00 × 1,40 m): |Vz| = 37,0 kN, |My| = 10,2 kN·m;
  - núcleo con sismo `NUCLEO:H1` (1,00 × 1,80 m): |Vz| = 101,5 kN, |My| = 44,6 kN·m;
  - variante `dintel2` (4,00 × 0,20 m): |Vz| = 17,9 kN, |My| = 6,9 kN·m, |N| = 31,6 kN. El muro sale **cumple = true**.
- **Qué ven las franjas:** la horizontal que pasa por el dintel lleva el n medio de su canto (su axil) y la flexión fuera del plano. El momento en el plano del dintel se anula en la media, y su cortante vertical (nxy) no entra en ninguna comprobación.
- **Alcance honesto:** con los valores medidos los dinteles aguantarían con la horizontal mínima; no he montado un caso que falle (el hueco del núcleo de la app da a un hueco de la losa y el dintel apenas recibe carga).
- **Corrección propuesta:** comprobar cada dintel como viga de t × canto (cortante con la vertical como cercos, flexión con las horizontales de su canto), o dejarlo en `pendientes` («el dintel X no se comprueba»), que es lo que promete la cabecera de `comprobar/muros.ts`.

## M2-4. Las estaciones sin valor no van a `pendientes` (medio, CONFIRMADO en sintético)

- **Dónde:** `demandas/muros.ts:205-208` y `:249` (se cuentan en `sinValor` y se da el aviso `comprobacion/estacion-sin-valor`); `comprobar/muros.ts` no lee `sinValor`. La cabecera del fichero dice «lo que no se comprueba no sale nunca como "cumple": va a `pendientes`».
- **Medido** (`e_varios.ts` §1): un muro con una franja con `sinValor = 12` y ninguna estación comprobada: **cumple = true**, 0 pendientes, sólo las 10 filas de reglas.
- **Alcance:** en el muestrario (2 643 estaciones) y en el núcleo con sismo (580) no hay ninguna estación sin valor, así que hoy no ocurre en esos modelos. Queda como fallo silencioso si un corte deja de valer.
- **Corrección propuesta:** `if (fr.sinValor) pendientes.push(…)` en `comprobarMuro` (y lo mismo si un muro de hormigón se queda sin ninguna estación).

## M2-5. Fisuración con tracción de membrana: la fórmula de MU3-e queda del lado inseguro (medio, CONFIRMADO)

- **Dónde:** `comprobar/muros.ts:373`, `Ms = m + nCp·(dd − t/2)`.
- **Por qué:** con una tracción N en el centro de la sección, la fuerza del acero es T = (M + N·(z − (d − t/2)))/z; el código usa (M + N·(d − t/2))/z. Queda corto cuando z > 2·(d − t/2), es decir, d < 0,91·t, que es lo normal en un muro. Si la resultante cae entre las dos capas (e = M/N < d − t/2), toda la sección tracciona y T = (M + N·a)/(2a) con a = d − t/2.
- **Medido** (`d_fisuracion_cortante.ts` §1; σs del código frente a la sección fisurada resuelta a mano, y wk con la misma fórmula del módulo):

  | Sección | M (kN·m/m), n (kN/m) | σs código | σs a mano | Diferencia |
  |---|---|---|---|---|
  | t 300, r 30, Ø12/200 | 10, 50 | 111 | 118 | −6 % |
  | t 300, r 30, Ø12/200 | 5, 100 | 116 | 127 | −9 % |
  | t 250, r 30, Ø12/150 | 5, 100 | 92 | 104 | −11 % |
  | t 200, r 30, Ø10/150 | 5, 100 | 142 | 169 | −16 % |
  | t 200, r 40, Ø12/200 | 5, 100 | 128 | 170 | −25 % |

  Sin tracción (n = 0) coincide al 0,0 %. wk baja en la misma proporción.
- **Nota:** MU3-e está «por confirmar por el usuario»; lo traigo porque la cuenta a mano dice que la fórmula escrita infravalora, no por la decisión de contar la tracción.
- **Corrección propuesta:** `Ms = m + nCp·(z − (dd − t/2))` con el z de la sección fisurada, o resolver la sección con M y N; con e < d − t/2, la tracción repartida entre las dos capas.

## M2-6. La frontera no es exacta para el pandeo (leve, CONFIRMADO)

- **Dónde:** `comprobar/muros.ts:289` (el pandeo recorre `e[c]`, la frontera de la flexión) y `demandas/muros.ts:131`.
- **Medido** (`a_seccion.ts` §4; 3 600 nubes de 80 pares, t = 200 y 300, H = 3 y 6 m, armado simétrico y asimétrico, con tracción):
  - flexión: frontera = todos los pares en las 3 600, bit a bit (también con armado asimétrico y tracción): **sana**;
  - pandeo: la fila sale más baja con la frontera en 59 nubes (hasta 2,39 veces menor);
  - el máximo del muro (flexión y pandeo juntos) no bajó en ninguna, ni ninguna pasó de no cumplir a cumplir: la fila de flexión del par que domina lo cubre.
- **Efecto:** el aprovechamiento rotulado de la fila de pandeo puede quedar corto; no he encontrado cambio de veredicto. El par que se pierde es uno con poco M y más N, dominado por otro con más M y menos compresión.
- **Corrección propuesta:** para el pandeo, recorrer todos los pares con N > 0 (o guardar aparte los de mayor N·e por tramo).

## M2-7. Cortante fuera del plano con M ≈ 0 en las dos caras (leve, CONFIRMADO en sintético)

- **Dónde:** `comprobar/muros.ts:332`, `c = e.mDerecha > e.mIzquierda ? "derecha" : "izquierda"`.
- **Medido** (`d_fisuracion_cortante.ts` §2; t = 300, izquierda Ø20/100, derecha Ø10/300, v = 150 kN/m): con M = 0 en las dos caras se toma la izquierda, VRd,c = 179,3 kN/m, 0,836 «ok»; si la que tracciona es la derecha, VRd,c = 112,2 kN/m, 1,336 «fail». A mano (§6.2.2): 179,3 y 115,5 kN/m.
- **Cuándo importa:** base articulada o borde libre con el cortante máximo y momento nulo, y armado muy distinto en las dos caras. Además, la cara es la de mayor momento de todas las combinaciones, no la de la combinación del cortante (esto sí es MU3-d, documentado).
- **Corrección propuesta:** con los dos momentos por debajo de un umbral, la cara de menos armadura.

## M2-8. Un refuerzo cuenta entero en la franja cuyo centro cubre (leve, CONFIRMADO)

- **Dónde:** `armadoMuros.ts:70` (`cubre`) y `comprobar/muros.ts:148-160`. Es el convenio escrito en la cabecera de `armadoMuros.ts`, sin aviso.
- **Medido** (`e_varios.ts` §2; t = 250, M = 45 kN·m/m): sin refuerzo, 1,211 «fail»; con un refuerzo Ø16/250 de **10 cm de ancho y 2 cm de alto** en el centro de la franja de 1 m, 0,474 «ok» (MRd de 37,2 a 95,0). Uno que cubre el 45 % de la franja sin su centro no cuenta (y se avisa, `refuerzo-sin-estaciones`).
- No se comprueba el anclaje de un refuerzo escrito a mano: cuenta entero hasta su último milímetro. Los propuestos sí se alargan t + lb,rqd.
- **Corrección propuesta:** el refuerzo, por la parte del ancho de la franja que cubre; y un aviso si una estación queda a menos de lb de su punta.

## M2-9. Tracción cuasipermanente con momento nulo: sin fisuración (leve, CONFIRMADO en sintético)

- **Dónde:** `comprobar/muros.ts:372`, `if (!(m > 1e-6)) continue`.
- **Medido** (`d_fisuracion_cortante.ts` §1b): n cuasipermanente = 200 kN/m con M = 0 (σs ≈ 255 MPa en tracción pura): ninguna fila de fisuración. En ELU, la tracción pura con M = 0 tampoco da fila de flexión mientras n < NtRd (el aprovechamiento M/MRd(N) es 0 aunque N esté al 82 % de NtRd); el veredicto es correcto, la cifra no informa.
- En un modelo real el momento nunca es exactamente 0, así que es raro.

## M2-10. El oráculo es independiente sólo en la sección (leve, CONFIRMADO por lectura)

- `validacion/mu/oraculo_muro.py`: `mrd` usa el integrador propio de `validacion/co/oraculo_seccion.py` (independiente). `pandeo`, `vrdc` y `vrd_machon` son las mismas fórmulas del código transcritas, con sus mismas elecciones (λlím con tope 25, e1 + Lk/400 + e2 sumados, vmín con 0,051/γc, d = 0,8·L): validan la transcripción, no la fórmula. Ninguna prueba cubre qué longitud de pandeo se usa (M2-1) ni la fisuración con axil (M2-5).

## M2-11. Menores

- **Proponer la base** (`armar/muros.ts:63`): en la pasada de la cara derecha, `x.vertical = { izquierda: b, derecha: a.vertical.derecha }` cambia la izquierda y deja la derecha. Sin efecto en el veredicto: con t de 150 a 1 000 mm la base propuesta cumple todas sus reglas (`e_varios.ts` §3), y la comprobación final lo cubriría. Sólo da bases asimétricas raras (t = 400: v Ø12/300 · Ø12/250).
- **`muros.md` §4.3** sigue diciendo `{ int, ext }`, `atado?` y «β … si no, el de un voladizo»; el código es `{ izquierda, derecha }`, sin `atado` y con β = 1.

---

## Revisado y sano

- **Flexocompresión de la franja** (`capacidadFranja`): frente a un bloque rectangular a mano (4 secciones × 9 axiles, simétricas y asimétricas), dentro del 4 % salvo con compresión muy alta, donde el código queda por debajo (lado seguro). `a_seccion.ts` §1.
- **Tracción centrada con armado asimétrico:** con N = −0,8·NtRd, el grupo de la cara ligera da MRd = −12,45 → aprovechamiento infinito → falla, como debe. `a_seccion.ts` §2.
- **Signo del axil:** en las franjas n < 0 es compresión (base de M1 del muestrario: n ∈ [−152, −78] kN/m) y se pasa como N = −n a la sección.
- **Qué cara tracciona:** M1 del muestrario con el empuje en el lado derecho: base con tracción en la derecha (29,2 kN·m/m), centro en la izquierda (13,4). Ménsula «LIBRE»: M de la base ≈ 41 kN·m/m frente a 40,5 a mano, tracción en la cara del terreno; MRd ≈ 59 kN·m/m a mano y en la fila; cortante 0,439 frente a 0,418 a mano.
- **Simetría de caras:** intercambiar armado y demanda de las dos caras da las mismas filas a 1e-12 (`a_seccion.ts` §3). Dibujar el muro al revés (y el empuje del otro lado) da el mismo armado con las caras cambiadas y las 32 filas iguales a 6 decimales (`c_variantes.ts voladizo` y `voladizo-rev`).
- **Canto útil y horizontal por fuera** (MU3-a): la vertical a r + Øh + Øv/2 y la horizontal a r + Øh/2, en flexión, cortante, pandeo y fisuración.
- **Frontera en la flexión:** exacta en 3 600 nubes.
- **Cortante fuera del plano:** VRd,c a mano igual al de la fila; σcp = −nTracción/t en MPa, sólo si tracciona (MU3-d).
- **Machón a cortante:** unidades de σcp, ρl y Asw correctas; VRd,s a mano 1 360 kN frente a 1 359,5; la regla máx(VRd,c, mín(VRd,s, VRd,max)) equivale a §6.2.1.
- **Pandeo (fórmulas):** Kφ, 1/r0 = εyd/(0,45·d), c = 10, ei = Lk/400, emín = máx(t/30, 20): correctas. El tope de 25 en λlím y Kr = 1 son del lado seguro.
- **Mínimos y separaciones:** se comprueban siempre, también con armado escrito a mano; los valores son los documentados (MU3-c).
- **Sismo:** Wood–Armer pésimo con n con los dos signos; en los machones, |V| y N con la amplitud sumada (lectura).
- **NaN y otros:** un machón o una estación con NaN da «fail», no «cumple»; un material que no es hormigón va a `pendientes`; MU3-1 (cabeza del machón sin valor) se avisa y va con la base; fck fuera de la tabla funciona.
- **Estaciones sin valor en los modelos reales:** 0 en el muestrario y en el núcleo con sismo.

## No mirado

- No he pasado `muros.test.ts` ni `congelado-mu3.test.ts` con vitest.
- `fem comprobar|armar --tipo muros` sólo leído, no ejecutado de extremo a extremo; la app y el MCP, nada.
- Giro de 90° del muro (sólo el muro dibujado al revés).
- Los pares del sismo, numéricamente (sólo lectura).
- `computeAnchorage` y el alargamiento de los refuerzos propuestos; `unir`.
- Las franjas de MU2 (cortes, reparto entre franjas, estaciones junto a huecos): se han dado por buenas.
- Recubrimientos distintos por cara: no existen en el dato (un solo recubrimiento de obra; §10 lo deja en «Queda»).
- Muros con espesor que cambia: el modelo sólo admite un espesor por muro.
