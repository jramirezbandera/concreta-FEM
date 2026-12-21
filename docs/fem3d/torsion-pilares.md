# La torsión de compatibilidad de los pilares de hormigón (TP)

**Estado:** **decidida la (a) por el usuario y hecha el 2026-12-21** (§6). Lo de §1–§5 es la propuesta
como se presentó.

## 1. De dónde sale

- **El caso:** el anejo de no afección de un edificio de 1999 con una grada que llega a los pilares a media
  altura. Junto a la grada, `torsion-cercos` dispara el aprovechamiento: en un circular de 50, 1,37 sólo
  con el cortante y 2,91 con el cortante y la torsión; en un 30 × 50, 0,99 frente a 1,04. Esa torsión sale
  de la unión rígida de la losa con la huella del pilar y no hace falta para el equilibrio: el ingeniero la
  ha tratado como de compatibilidad (CE Anejo 19 §6.3.1(2)) y no la ha considerado en ELU.
- **Lo que hay hoy:**
  - **Vigas de hormigón:** J ×0,1 en el cálculo (D4: «la de compatibilidad se pierde al fisurar») y, en la
    comprobación (auditoría 5, R1 y R-d), la torsión de equilibrio que se encuentra en el modelo
    (`torsionEquilibrio.ts`, C4-k) se comprueba siempre; la de compatibilidad, por debajo del 5 % de TRd,c,
    nada; hasta TRd,c, una fila informativa (`torsion-compatibilidad`); por encima de TRd,c, se arma como
    si fuera de equilibrio.
  - **Pilares de hormigón:** J entera (sólo A ×2) y, desde la R2 (F18), el torsor se comprueba siempre con su
    cortante y su flexocompresión (`comprobar/torsionPilar.ts`): si TEd/TRd,c + ΣVEd/VRd,c > 1, se arma. Con
    un cortante que ya pasa de VRd,c, cualquier torsor se arma.

## 2. Lo medido

Los guiones: `validacion/tp/marquesina.ts` (§2.1), `grada.ts` (el modelo de §2.2), `medir.ts` (cada modelo
con D4 y con J ×0,1 también en los pilares de hormigón) y `comparar.ts` y `cortante.py` (las diferencias).
Las salidas, en `out_marquesina.txt` y `out_comparar.txt`.

### 2.1 Equilibrio frente a compatibilidad

Un pilar de 40 × 40 y 4 m, sin diafragma, torsor del caso en su base:

| Modelo | J ×1 | ×0,3 | ×0,2 | ×0,1 | ×0,05 |
|---|---|---|---|---|---|
| **Marquesina:** voladizo de 3 m y 10 kN horizontales en su punta (de equilibrio) | 30,00 | 30,00 | 30,00 | 30,00 | 30,00 |
| **Pórtico:** lo mismo con un segundo pilar a 6 m (de compatibilidad) | 18,38 | 8,32 | 5,98 | 3,25 | 1,70 |
| **Viga excéntrica:** enrasada a una cara, 20 kN según ella | 0,32 | 0,14 | 0,10 | 0,06 | 0,03 |

**La J reducida separa sola las dos torsiones:** la de equilibrio no cambia (es la estática) y la de
compatibilidad cae casi en proporción. Es el mismo argumento de D4 para las vigas.

### 2.2 El graderío de prueba

`validacion/tp/grada.ts`: 18 × 18 m, retícula de 6 m, vestíbulo en P0 (+4) y P1 (+8), una grada de 25 cm de
P0 a P1 al 33 % que cruza a +6 la fila de pilares y = 12 (30 × 50 en los extremos, circulares de 50 dentro),
cubierta en P2 (+12), vigas de 40 × 60, Málaga con el viento y el sismo del programa. Con las vigas de la grada
según la pendiente (`grada.json`) y sin ellas (`grada-sinvigas.json`).

| | Con vigas en la grada | Sin vigas en la grada |
|---|---|---|
| Torsor de los pilares | −89,9 % en todos (el mayor, 10,5 → 1,1 kN·m) | −89,9 % (11,1 → 1,2) |
| N, V, My, Mz de los pilares (mayor cambio) | ≤ 2,2 % | ≤ 2,3 % |
| Reacciones (salvo Mz) | ≤ 1,0 % | ≤ 1,3 % |
| M+, V y T de las vigas | ≤ 2,2 % | ≤ 2,7 % |
| Periodos | 0,731 / 0,674 / 0,560 → 0,734 / 0,674 / 0,564 | 0,736 / 0,705 / 0,568 → 0,739 / 0,705 / 0,572 |
| Tramos con la torsión armada, con el mismo armado | 18 → 12 | 20 → 12 |
| Lo que añade la torsión a los cercos, sobre el cortante solo | de +0,11…+0,20 a +0,03 como mucho | de +0,11…+0,25 a +0,03 como mucho |

- Aquí el torsor de los pilares sale sobre todo del giro de las plantas con el viento y el sismo (los
  pilares de las esquinas y de los bordes); los de la fila que cruza la grada llevan 5–10 kN·m, del 26 % de
  TRd,c como mucho. No he reproducido el 2,91 del caso real: **no tengo el modelo del edificio** (ver §5).
- Los veredictos de los pilares no cambian (46 de 48 cumplen con lo propuesto en las dos variantes); con el
  mismo armado, el aprovechamiento baja en 20 de 48 tramos (22 sin vigas) y no sube en ninguno más que
  0,01. Las vigas, con lo propuesto, cumplen las mismas.

### 2.3 Los ejemplos de la app y el muestrario

| Modelo | Mayor torsor de pilar | Otros esfuerzos de pilar | Vigas | Periodos | Tramos con la torsión armada (mismo armado) | Veredictos |
|---|---|---|---|---|---|---|
| Muestrario | 6,6 → 0,7 | ≤ 1,2 % | ≤ 1,6 % | ≤ 0,3 % | 12 → 4 | iguales |
| Vivienda | 2,4 → 0,7 | ≤ 2,6 %, salvo Mz de P20 en CUB, −8,5 % (9,5 → 8,7 kN·m) | ≤ 3,1 % | ≤ 0,8 % | 3 → 3 | iguales |
| Viviendas | 0,6 → 0,1 | ≤ 0,2 % | ≤ 1,2 % | ≤ 0,5 % | 0 → 0 | iguales |
| Núcleo | 0,1 → 0,0 | 0,0 % | 0,0 % | 0,0 % | 0 → 0 | iguales |
| Pórtico (`ejemplo`) | 0,7 → 0,1 | ≤ 0,6 % | ≤ 1,0 % (M− de 4,2 → 3,9) | el 3.º, 0,270 → 0,280 (+3,7 %) | 0 → 0 | iguales |
| Acero (1-022) | — | sin cambio (la J del acero no se toca) | — | sin cambio | — | iguales |
| Edificio de 7 plantas (sismo) | 2,4 → 0,2 | ≤ 0,1 % | ≤ 0,1 % (un M− de 0,8 kN·m, −0,5 %) | ≤ 0,2 % | 48 → 40 | iguales (560 de 560) |

- En el edificio de 7 plantas los 48 tramos con la torsión armada lo están por un torsor de 0,5–2,4 kN·m con
  un cortante que ya pasa de VRd,c (con (6.31), cualquier torsor se arma); la torsión les añade a los cercos
  0,03 como mucho, y con J ×0,1, menos.
- El 3.º modo del pórtico de cuatro pilares es el de torsión: con tan pocos pilares, su J cuenta en la
  rigidez a torsión de la planta. En los demás, ≤ 0,8 %.
- Con el mismo armado, en el muestrario los 8 tramos que dejan de armar la torsión bajan de 0,85–1,00 a
  0,66–0,91, y en los 4 que la siguen armando lo que añade a los cercos pasa de +0,10…+0,16 a +0,01…+0,02.

### 2.4 Pruebas y referencias

La batería de `src` con (a) puesto de forma provisional (`bunx vitest run src`, salida en el scratchpad de la
sesión): **148 de 6 041 pruebas fallan**, en 28 ficheros:

- **Referencias congeladas que cambian, como se espera** (toda referencia con pilares de hormigón): C1 (16),
  C2 (12), C3 (16), C4 (16), C5 (2), F (15), LC (8), LI (16), LI3 (3), BN (4) y, de las comprobaciones, CO1
  (2), CO2 (3), CO3 (2), CO4 (1), LI5 (5), MU3 (2) y MU4 (5).
- **Oráculos externos montados con nuestro modelo:** `oraculo-li` (OpenSees, 5), `oraculo-vs2` (2) y
  `oraculo-vs3` (4): sus fixtures de OpenSees se hicieron con la J entera de los pilares.
- **Valores escritos en la prueba:** `opciones.test.ts` (2: el propio `MODIFICADORES_D4` y la hipótesis) y
  `agente/barras.test.ts` (el axil de una barra, 3,707 → 3,691, −0,4 %).
- **No son del cambio:** tiempos agotados por la máquina cargada (`cli`, `sismoEspectral`, `auditoria3`,
  `resultados3d`, `visor`: la batería corrió a la vez que el edificio de 7 plantas) y `dwg.test.ts` (faltan
  las muestras DWG en este árbol).

**Cómo se haría, con los precedentes de LV-d y RV-b:** las referencias congeladas del compilador (C1–C5, F,
LC, LI, LI3, BN) y los tres oráculos llevarían escrito el D4 de antes en sus opciones, y saldrían idénticas
bit a bit; se añadiría una referencia nueva con el D4 nuevo (`-tp`) y una prueba propia con la marquesina y el
pórtico de §2.1 (la de equilibrio no cambia; la de compatibilidad baja con J). Las de las comprobaciones
(CO1–CO4, LI5, MU3, MU4) se regenerarían a sabiendas, con su registro de cambios en `validacion/tp/`, porque son
lo que el cambio quiere mover.

## 3. Las opciones

### (a) J ×0,1 por defecto en los pilares de hormigón, como en las vigas

`MODIFICADORES_D4` pasa a `{ pilares: { todos: { A: 2 }, hormigon: { J: 0.1 } }, vigas: { hormigon: { J: 0.1 } } }`.
La comprobación no cambia: ve el torsor que queda.

- **Qué cambia:** el torsor de los pilares baja un 90 % donde es de compatibilidad y no cambia donde es de
  equilibrio; lo demás, ≤ 2–3 % (un Mz pequeño de la vivienda, −8,5 %); el periodo de torsión, hasta +3,7 %
  en un edificio de cuatro pilares. Los veredictos de los ejemplos no cambian. Los resultados guardados se
  recalculan una vez (la firma del modelo cambia).
- **Por qué 0,1:** el CE no da el valor de la rigidez a torsión fisurada. 0,1 es el de las vigas (D4), así que
  el criterio es uno. Con 0,2 quedaría el 33 % del torsor de compatibilidad, y con 0,05, el 9 % (§2.1).
- **Lo que no hace bien:** una torsión de equilibrio de un pilar (una marquesina de un pilar) se calcula con
  diez veces más giro: el torsor es el mismo, pero las flechas de lo que cuelga crecen. Para las vigas, C4-k
  conserva la J entera en esos tramos; para los pilares no hay detector (habría que hacer uno, como
  `torsionEquilibrio.ts`). Es un problema de ELS, no de seguridad.
- **Hipótesis de `fem revisar`:** la línea de D4 ya lista los modificadores por grupo y saldría «tramos de pilar
  de hormigón: A ×2, J ×0,1 (n)». Se añadiría la frase: «La rigidez a torsión de los pilares de hormigón,
  como la de las vigas, va ×0,1: la torsión de compatibilidad se pierde al fisurar (CE Anejo 19 §6.3.1(2)); la
  de equilibrio se sigue transmitiendo y se comprueba».
- **Skill `fem`:** en la regla 3, que `modificadores` cambia también los de los pilares; en la comprobación de
  pilares, que el torsor que ve es el de la rigidez fisurada.
- **Lo de antes:** `"modificadores": { "pilares": { "todos": { "A": 2 } }, "vigas": { "hormigon": { "J": 0.1 } } }`.

### (b) Una opción «torsión de compatibilidad», global o por pieza, sin tocar la J

Las filas de torsión de los pilares pasan a ser informativas (`torsion-compatibilidad`, como en las vigas) y no
se pide más que la armadura mínima del §6.3.1(2), que en un pilar son sus cercos cerrados (§9.5.3), ya
comprobados.

- **Global, no tiene sentido:** el programa no sabe si una torsión es de equilibrio. En la marquesina de §2.1
  dejaría sin comprobar 30 kN·m que la sostienen. Y el modelo seguiría contando con la rigidez a torsión que
  la comprobación ignora: lo que el pilar no toma lo tomaría el resto, y eso no se ha calculado (el §6.3.1(2)
  dice que no hace falta comprobarla, pero entonces no se puede contar con ella).
- **Por pieza** (`armado.pilares.<pilar>.<planta>.torsion: "compatibilidad"`, fuera de la huella), es una
  declaración del ingeniero, como en su anejo. Tiene el mismo problema del modelo si la J sigue entera.
- **Hipótesis y skill:** una nota en la ficha del tramo («Torsión de compatibilidad, declarada: no se comprueba
  en ELU») y en el informe; la skill diría que sólo el ingeniero lo declara.

### (c) Las dos: J ×0,1 y la regla de las vigas

(a), y en la comprobación la regla de las vigas (R-d): por debajo del 5 % de TRd,c, nada; hasta TRd,c, la fila
informativa; por encima, se arma. Sin declaración del ingeniero.

- **El riesgo:** en las vigas, la torsión de equilibrio la encuentra `torsionEquilibrio.ts` y se comprueba
  siempre. En los pilares no hay detector: un torsor de equilibrio por debajo de TRd,c con un cortante alto
  (que en (6.31) pide armarlo) quedaría informativo.
- Con (a) sola esto no pasa: la comprobación sigue armando todo torsor que (6.31) pida, pero el de
  compatibilidad ya es el 10 %.

## 4. Recomendación

**(a), sola, por defecto.** Por qué:

1. Es el mismo criterio que las vigas en el cálculo (D4), con el mismo argumento del CE, y el modelo queda
   coherente: no cuenta con una rigidez que después no se comprueba.
2. Separa sola equilibrio y compatibilidad (§2.1), sin que el programa tenga que adivinar ni el ingeniero
   declarar nada, y la de equilibrio se sigue comprobando entera.
3. En lo medido, lo que la torsión añade a los cercos pasa de +0,10…+0,25 a +0,03 como mucho: deja de mandar. Lo
   demás se mueve ≤ 3 % y ningún veredicto de los ejemplos cambia.

(c) y (b) por pieza se pueden añadir después si, con (a), en tu edificio la torsión siguiera mandando. (b)
global no la recomiendo.

## 5. Lo que falta

- **Tu edificio:** `bun validacion/tp/medir.ts <proyecto.json> base salida-base.json` y después `… j01
  salida-j01.json salida-base.json`, y `bun validacion/tp/comparar.ts salida-base.json salida-j01.json`
  y `python validacion/tp/cortante.py …` dan, tramo a tramo, el cortante solo y los cercos con la torsión
  con la J entera y ×0,1.
- Un detector de torsión de equilibrio de los pilares, si se elige (c).

## 6. Lo hecho (opción (a), 2026-12-21)

- **`MODIFICADORES_D4`** (`src/compilador/fisico.ts`) lleva también `pilares.hormigon.J: 0.1`; lo de antes es
  `MODIFICADORES_D4_ANTES`. La comprobación de los pilares no cambia.
- **Hipótesis del cálculo** (`compilar.ts`): la línea de D4 dice ya «tramos de pilar de hormigón: A ×2, J ×0,1»
  y, si algún pilar de hormigón lleva la J reducida, una frase nueva: «La rigidez a torsión de los pilares de
  hormigón va reducida (J ×0,1), como la de las vigas: la torsión de compatibilidad se pierde al fisurar (CE
  Anejo 19 §6.3.1(2)); la de equilibrio se sigue transmitiendo, con más giro, y se comprueba la que queda.»
- **Skill `fem`:** en la comprobación de pilares, de dónde sale el torsor y cómo se pide el cálculo de antes.
  En la app, la ayuda de J del gestor de secciones.
- **Pruebas:** `src/compilador/torsionPilares.test.ts` (la marquesina: T = F·L a 1e-9 con las dos J y el giro
  entre 9 y 10 veces; el pórtico: el torsor cae a menos del 20 %; un pilar de acero no cambia; el D4 de antes
  da el modelo de antes); `opciones.test.ts` (el valor, la hipótesis y el D4 de antes); `agente/barras.test.ts`
  (el axil de la diagonal del pórtico arriostrado, 3,707 → 3,691).
- **Referencias del compilador y oráculos:** `conD4Antes` (`validacion/c1/congelar.ts`) pone el D4 de antes a
  todas las de C1–C5, F, LC, LI, LI3 y BN, y los oráculos de LI, VS2 y VS3 lo llevan escrito: salen
  idénticas. Dos nuevas con el D4 de ahora: `edificio-2x3x2-tp` (C1) y `rampa-pilares-vigas-girada-tp` (LI).
- **Referencias de las comprobaciones, regeneradas a sabiendas** (`validacion/tp/cambiosComprobaciones.py`,
  salida en `out_cambiosComprobaciones.txt`):
  - CO1: en `edificio-cargado-sismo`, 13 tramos dejan de pedir las reglas de separación de la torsión, y con
    el mismo armado la fila que más sube lo hace 0,011 (`torsion-longitudinal` de P1/F2, por los momentos, que
    suben un 0,3 %); en la vivienda, P12 en CUB y CUB-S pasan de 4Ø12 + 2Ø12 a 4Ø12.
  - CO2: en `portico-cargado-sismo`, tres vanos cambian de armado en el umbral de su tabla (la fila que más
    sube, 0,975 → 0,984); en los demás, ≤ 0,002.
  - CO3 y CO4: ≤ 0,0014.
  - LI5: los axiles de membrana de las cubiertas inclinadas se mueven hasta un 10 % en los pequeños y < 1 % en
    los grandes; un refuerzo cambia y todo sigue cumpliendo.
  - MU3: ≤ 0,0015. MU4 (regenerada sobre `f34fa7ee`, con la esquina de la corrida de una pieza): ≤ 0,0021, y
    ninguna zapata cambia de medidas ni de armado.
  - Ningún veredicto cambia.

