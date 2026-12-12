# Auditoría 4, parcela L6: lo que no sabe de la pendiente

Commit auditado: `7a45a29`. Scripts en esta carpeta; se lanzan desde la raíz con `bun docs/fem3d/auditoria-4/l6/<script>.ts`. `comun.ts` lleva el modelo común (`edificio()`: 12 × 12 m sobre nueve pilares, n forjados horizontales y encima la cubierta a dos aguas de `src/pruebas/cubiertas.ts`).

**Estado: en curso.** Hecho: viento, sismo, segundo orden, imperfección. Pendiente: ver «Lo que no he mirado» al final (se actualiza tras cada tramo).

## Hallazgos

### L6-1. El sismo del programa deja sin acción sísmica los pilares bajo la cubierta inclinada (−97 %) — CONFIRMADO, medio (declarado con aviso, pero el aviso lo condiciona a «si la cubierta pesa mucho»)

- **Dónde:** `src/motor/modal.ts:234-250` (la masa de fuera de un diafragma, al nivel más cercano; por encima del último, toda a él), `src/compilador/compilar.ts:594-598` (el aviso `sismo/cubierta-inclinada`).
- **Escenario:** un edificio de uno o dos forjados con cubierta a dos aguas al 30 % y `acciones.sismo`.
- **Lo medido** (`sismo.ts`, `out_sismo.txt`; EX+e solo; referencia: la misma cubierta horizontal en la cota media de los faldones, con su diafragma):

| | 1 forjado, programa | referencia | dif. | 2 forjados, programa | referencia | dif. |
|---|---|---|---|---|---|---|
| T1 (s) | 0,323 | 0,562 | −42 % | 0,531 | 0,668 | −21 % |
| cortante en la base (kN) | 530 | 375 | +41 % | 738 | 492 | +50 % |
| vuelco de las fuerzas equivalentes (kN·m) | 1 591 | 2 524 | **−37 %** | 4 075 | 4 492 | −9 % |
| Σ\|V\| de los pilares bajo la cubierta (kN) | 7,5 | 274 | **−97 %** | 5,9 | 277 | **−98 %** |
| \|M\| en la base de P5 bajo la cubierta (kN·m) | 2,0 | 79,3 | −97 % | 1,2 | 80,0 | −98 % |
| \|N\| de P4 (fachada) abajo (kN) | 29,3 | 50,9 | −42 % | 96,3 | 94,7 | +2 % |
| \|M\| base de P4 abajo (kN·m) | 77,2 | 56,9 | +36 % | 110 | 73,9 | +50 % |
| ux de la cumbrera, por μ (mm) | 11,7 | 31,3 | −62 % | 30,3 | 42,8 | −29 % |

  Con la cubierta más pesada (CM 4 kN/m²), lo mismo (−97 %, vuelco −31 %). Σ m·g es el peso de G + CM + 0,5·Q a 1e-9 en todos (también con la rampa: su masa se reparte entre sus dos plantas, 103 y 105 kN de 208).
- **Lado:** inseguro en todo lo que está por encima del último diafragma (pilares bajo la cubierta, vigas y losa de la cubierta: sin sismo), en el vuelco y en el axil de los pilares de fachada con un solo forjado, y en el desplazamiento de la cubierta; seguro en el cortante y los momentos de la planta baja.
- **Aviso:** sí (`sismo/cubierta-inclinada`, severidad aviso), pero dice que queda inseguro «si la cubierta pesa mucho frente al forjado de debajo». Lo medido no depende de eso: los pilares bajo la cubierta quedan **sin** sismo (3 % del cortante) con cualquier peso, y Comprobación los da por comprobados en la situación sísmica.
- **Corrección propuesta:** hasta VS6, o error (como `sismo/sin-diafragma`), o que el aviso diga sin condición que los pilares, vigas y losas por encima del último diafragma no reciben ninguna fuerza sísmica, y que la comprobación de esos pilares quede `pendiente` en ELU-SIS. Alternativa barata: un «nivel» propio para la cubierta (masa en sus nudos, tres GDL con un diafragma sólo para el modal a su cota media).

### L6-2. El viento del programa en una cubierta de viguetas inclinadas va entero a la cabeza de un pilar, sin aviso — CONFIRMADO, medio

- **Dónde:** `src/compilador/viento.ts:416-431` (`puntoDeAplicacion` sin losas: un pilar en el borde de un paño, «su nudo va en el diafragma», que con el paño inclinado ya no es verdad, LI-a); `src/compilador/cargas.ts:906` (el reparto de LI-f sólo entra si la carga cae en una **losa** inclinada, `soloEnFaldon`).
- **Escenario:** cubierta a dos aguas de viguetas (paños con `plano`) sobre vigas y pilares, con `acciones.viento`. El documento (§13.1) dice que «el viento del programa trata los paños inclinados como faldones».
- **Lo medido** (`viento.ts` §4 y `viento2.ts`): la carga `W+X+e@C` es una puntual de 27,81 kN con Mz = −17,10 kN·m en el nudo de la cabeza de P5 (6; 6; 7,80), que no es de ningún diafragma. Ningún diagnóstico (ni el info `viento/cubierta-inclinada`). Las vigas que pasan por P5 llevan toda la planta en su plano débil:

| W+X+e | losas al 30 % (repartido) | viguetas al 30 % | viguetas horizontales (diafragma) |
|---|---|---|---|
| vigas por P5: \|N\| máx (kN) | 3,3 | 8,1 | 0 |
| vigas por P5: \|Vy\| lateral máx (kN) | 0,08 | **11,9** | 0 |
| vigas por P5: \|Mz\| lateral máx (kN·m) | 0,03 | **9,1** | 0 |
| torsor de P5 (kN·m) | −0,03 | −0,30 | −0,02 |
| Σ\|V\| pilares | 28,6 | 27,9 | 12,0 |

  El reparto entre pilares sale parecido al de las losas (las vigas lo llevan), así que lo que queda mal es local: la flexión lateral y el axil de las vigas del nudo cargado y el par en ese nudo.
- **Lado:** dudoso (una fuerza de fachada metida en un nudo interior); sin aviso.
- **Corrección propuesta:** repartir también entre los nudos de las viguetas y vigas de los paños inclinados (o entre las cabezas de los pilares de la planta, con la misma resultante y Mz), y dar el info.
- **Nota:** el mismo camino (`destino.tipo === "nudo"`) se toma con losas si el punto de aplicación cae en la huella de un pilar de un faldón (visto en la cubierta mixta, donde el nudo sí era del diafragma de la mitad horizontal).

### L6-3. La banda del viento con dos cubiertas de perfiles distintos en la misma planta: integra por el punto medio y pierde área — CONFIRMADO, leve

- **Dónde:** `src/compilador/viento.ts:322-341` (los cortes del ancho son los vértices; entre ellos se supone lineal lo que sube la cubierta, y el máximo de dos faldones distintos no lo es).
- **Escenario:** dos cuerpos en la misma planta con las cumbreras perpendiculares (uno de 6 × 12 con la cumbrera según Y a +0,9 y otro de 12 × 12 con la cumbrera según X a +1,8).
- **Lo medido** (`viento.ts` §1): según X, lo que añade la cubierta 10,80 m² frente a 13,49 por fuerza bruta (**−19,9 %**; de la banda entera, 28,80 frente a 31,49: −8,5 %). Según Y, exacto.
- **Lado:** inseguro, acotado, sin aviso. En las cubiertas de un cuerpo (dos aguas, girada 17° y 30°, cuatro aguas) cuadra a ≤ 0,1 %.
- **Corrección:** añadir a los cortes los puntos en que se cruzan los perfiles de dos faldones, o integrar con dos puntos de Gauss por tramo tras partir en los cruces.

*(sigue: muros, punzonamiento, pilares, vigas…)*

## Lo que cuadra

- **Viento, la banda** (`viento.ts` §1): rectángulo visto de frente y triángulos por el hastial, frente a una integración por fuerza bruta independiente: dos aguas sobre 2 plantas, girada 30° al 30 % y 17° al 60 %, y cuatro aguas, a ≤ 0,1 %. La altura del edificio (esbeltez) es la de la cumbrera.
- **Viento, los ocho casos** (§2, edificio de 2 forjados + cubierta al 30 %): ΣF de las reacciones = la del viento y Mz = Σ ±(centro ± e)·F, a 1e-9 en los ocho. La resultante de la cubierta se aplica a z = 9,88 m (la media de sus nudos); el centro de su banda está a 9,15 (según X) y 8,75 (según Y): del lado seguro en el vuelco.
- **ce a la cota de la planta** (declarado, §10.4): frente al del centro de la banda, −0,4 a −4,7 %; frente al de la cumbrera, −4 a −13 % (aspereza I, planta a 3 m y cumbrera a 6: −13,4 %; IV a 9 m con +1,8: −6,7 %). Del lado inseguro, pequeño y declarado.
- **Viento con media cubierta horizontal:** va al diafragma de la mitad horizontal, con su resultante y su Mz.
- **Sismo, masas:** Σ m·g = peso de los casos que hacen de masa, a 1e-9 (cubierta sobre 1 y 2 forjados, y la rampa).
- **Segundo orden** (`so-ig.ts`): M_H del programa = Σ F·(z − z0) con las cargas nodales del viento, a 1e-9 (0, 30 y 60 %); M_Pδ(CM) frente a Σ p·A_real/4·δ por láminas: la misma razón 1,163 en la horizontal y en las inclinadas (es la carga del ancho de las vigas, que mi cuenta no lleva: 453,9/390,2): no hay nada que dependa de la pendiente.
- **Imperfección** (`so-ig.ts`): ΣH = θ·ΣP a 1e-9 en G y CM; la resultante sube con la cubierta (4,43 → 4,89 → 5,45 m). l es la de las plantas (6,00 m, sin la cumbrera): α_h mayor, del lado seguro. m cuenta los pilares físicos (un pilar partido por una rampa, una vez: m = 8 con 8 pilares).

## Lo que no he mirado (se irá reduciendo)

Muros bajo un faldón, punzonamiento, pilares de acero y desplomes, vigas, nieve, reticular inclinado, LV/tiras, desnivel, barras BN, apeados, apoyo lineal, zapatas de pilares partidos, losa de cimentación, firma de resultados.
