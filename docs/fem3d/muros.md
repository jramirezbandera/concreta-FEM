# Fase MU: los muros, de los menús a su cimentación

Plan del 2026-12-05, a petición del usuario: «a los muros en general hay que darle una vuelta a sus menús, a su lectura de resultados y su cimentación». Va antes que el acero, los micropilotes y la madera (decisión del usuario, el mismo día). Estado: **plan, con lo medido (§3); MU-a…MU-k decididas por el usuario el 2026-12-05 como se recomendaban (§5); MU1 y MU2 hechos el mismo día (§8, §9); MU3, también (§10).**

## 1. Qué se pide

Los muros se modelan y se calculan desde C3 (2026-10-05), con buena precisión (§2.4). Pero el ingeniero no puede hacer con ellos lo que hace con una losa o una viga:

- **verlos y editarlos con comodidad:** no tienen ficha propia, y los huecos sólo se escriben como texto o se ponen con dos clics en planta;
- **leer sus resultados:** sólo hay un mapa en Resultados · Losas;
- **armarlos y comprobarlos;**
- **cimentarlos:** no hay zapata corrida.

## 2. Cómo está hoy

### 2.1 Modelo y editor

- **`Muro`** (`fisico.ts:595`) tiene polilínea, `desde`/`hasta`, espesor, material (hormigón o general), `base` (empotrado, articulado o ninguno) y huecos rectangulares dentro de un tramo.
- **Carga `empuje`:** presión normal a una cara, lineal entre z0 y z1. El usuario escribe p0 y p1: nada sale del terreno.
- **Losa de cimentación (LC):** un muro sin `base` escrita que arranca en ella se apoya en sus nudos.
- **Muros apeados:** sobre una viga, sobre otro muro o sobre una losa (`base: "ninguno"`).
- **Editor:**
  - la tabla Muros (huecos como «desde hasta z0 z1 | …»);
  - las herramientas Muro (eje, cara izquierda o derecha), Hueco (dos clics por el eje, con las alturas en la plantilla) y Empuje (un clic del lado del terreno);
  - «Añadir empuje» en Cargas.
- **Propiedades:** un muro sale en el `Inspector` genérico, con las columnas de la tabla. No hay `FichaMuro` ni «Ver en Resultados».
- **Dibujo:** en planta (relleno el que llega, contorno el que arranca), en el alzado de un eje y en el 3D sólido, con sus huecos.

### 2.2 Resultados

- **Machones y dinteles** (`esfuerzosMuros.ts`, C5) son cortes por fuerzas nodales: base y cabeza del machón, inicio, centro y fin del dintel. Los da `Consultas.machones/dinteles`, **pero no están en `fem consultar`, ni en el MCP, ni en la app, ni en el informe**: sólo los usan las pruebas.
- **Mapas:** F11…V23 de los muros en el 3D (Resultados · Losas, superficie «Muros») y en el alzado de un eje con su sonda (VC4). `fem render` no tiene vista de muros.
- **Reacciones:** la resultante de cada muro en `fem consultar reacciones`, en el informe y en Reacciones. Nunca repartida a lo largo de la base (`interfaz.md:460`).
- **No hay** franjas, Wood–Armer, armado ni modo «Muros» en Resultados.

### 2.3 Comprobación y cimentación

- **Nada en `src/comprobaciones`.** La pantalla dice que los muros no se comprueban, y `zapatas.ts:500` avisa de `comprobacion/muros-sin-cimentacion` («una zapata corrida no es de esta fase»).
- **Concreta** (`../Concreta EST/concreta-v2`, commit de las copias `6fdc7e7`; inventario del 2026-12-05):
  - **no tiene muro de hormigón armado como pieza de un edificio** (pantalla, muro de carga ni muro de sótano apoyado en cabeza);
  - **no tiene zapata corrida**: `isolatedFooting.ts` es sólo la zapata aislada bajo un pilar;
  - **`retainingWall.ts`** es el muro en ménsula con su zapata. Calcula él mismo el empuje (Coulomb, sobrecarga, nivel freático, Mononobe–Okabe) y **no admite esfuerzos de fuera**. Se puede aprovechar:
    - la sección del alzado (`solveRCBending`);
    - los mínimos de muro del CE A19 §9.6.2 y §9.6.3 (vertical 0,002·Ac, 60/40 por cara; horizontal 0,0032 con B500, la mitad por cara);
    - VRd,c sin cercos;
    - la flexión y los mínimos de puntera y talón;
  - **`rcBeamMN.ts`** (`beamMNCapacity`, sobre las fibras de `rcColumns.ts`) da la flexocompresión de una sección rectangular con armadura asimétrica: es la de una franja de 1 m de muro;
  - **`masonryWalls.ts`** es la fábrica del DB SE-F (compresión excéntrica, esbeltez, carga concentrada), autocontenido, pero sólo con cargas lineales por planta. Habría que reutilizar sus funciones sueltas (`eMin`, la Φ, `TABLA_4_4`);
  - **empujes reutilizables:** `kaCoulomb` y `kadMononobeOkabe` de `rockfillWall.ts`.

### 2.4 Lo que ya está validado (C3, `validacion/c3/out_oraculos.txt`)

- Muro en voladizo frente a Timoshenko: −0,44 % con h = 0,75.
- Muro de sótano en flexión cilíndrica con empuje: w +0,59 % y M de la base +0,51 %.
- Losa sobre dos muros: el encuentro a −1,6 % con h = 0,75.
- ETABS 15 a–f, y machones y dinteles frente a OpenSeesPy (C5).

## 3. Lo medido (`validacion/mu/medir.ts`, `out_medir.txt`)

Es la base de los muros del muestrario:

- **M1:** sótano perimetral de 18 × 11 m, 3,5 m de alto, 30 cm, con un empuje de 36,5 kN/m² en la base a 5 en la cabeza, y la losa de PB encima.
- **M2:** núcleo de 25 cm, de la cimentación a la cubierta, con una puerta de 1 m en la base.

Se corta la base de cada tramo por fuerzas nodales (`porLamina`), y la fuerza de cada nudo se reparte por su longitud tributaria. Casos G, CM y ET.

| Tramo | Caso | Media (resultante / L) | Ventana de 1 m, mayor / menor | Nudo mayor | Con h = 0,75 / 0,375 / 0,25 |
|---|---|---|---|---|---|
| M1 de 18 m | N (G) | −68,0 kN/m | −83,4 / −54,7 | −83,8 | idénticos a ±0,3 % |
| M1 de 18 m | My (ET) | 26,1 kN·m/m | 30,3 / 6,3 | 30,3 | 30,3 / 30,3 / 30,4 |
| M1 de 11 m | N (G) | −63,5 | −77,0 / −48,8 | −89,7 | ídem |
| M2 de 3 m (puerta) | N (G) | −58,6 | −95,1 / −16,0 | −114,1 | ídem |

**Lo que sale:**

- **MU-1, la flexión fuera del plano está convergida con la malla de siempre.**
  - **Por qué:** la malla de los muros la fijan sus 12 filas por planta y sus ≥ 8 elementos por tramo (C3-a, H17), no h. El momento de la base del tramo largo no cambia de h = 0,75 a 0,25 (30,3 frente a 30,4).
  - **Frente a la referencia:** el muro como viga empotrada en la base y apoyada en cabeza da 33,4 kN·m/m. La diferencia (−9 %) es la rigidez a giro de la losa de PB.
  - **Consecuencia:** las franjas de armado de un muro no necesitan refinar la malla, al revés que las de las losas (F2, F3, LV2).
- **MU-2, lo que pasa junto a las esquinas.** El momento de la base cae del 100 al 23 % en el metro de la esquina y al 72 % en el segundo: es la flexión en dos direcciones del recuadro. Una franja vertical por metro lo ve; un valor por tramo, no (la media, 26,1, queda un 14 % por debajo del centro).
- **MU-3, el axil por metro no es uniforme.** En el sótano, las ventanas de 1 m van del 80 al 123 % de la media (las cargas de la losa y de los pilares cercanos). Junto a la puerta del núcleo, la ventana mayor es 1,6 veces la media y el nudo junto a la jamba, 1,95. **Una zapata corrida dimensionada con la resultante del tramo entre su longitud queda del lado inseguro.**

## 4. Propuesta

### 4.1 MU1, los menús del muro

- **`FichaMuro` en Propiedades** (como `FichaPilar`):
  - el croquis del alzado desarrollado del muro, a escala: sus tramos con su largo, las plantas con su cota, el espesor, los huecos con sus cotas y los empujes con su ley dibujada;
  - cada cota lleva el nombre de su campo y un clic lleva a él, como el croquis del forjado;
  - los campos, por grupos (geometría, base, huecos, empujes);
  - «Ver en Resultados».
- **Los huecos, uno a uno:**
  - elegibles en el alzado y en el croquis (`<muro>/H<n>`);
  - con asas para estirarlos y moverlos (enganchados a las cotas de las plantas y a los extremos del tramo);
  - con su ficha (desde, hasta, z0, z1, como ancho × alto y posición);
  - la herramienta Hueco también en el alzado (un rectángulo de dos esquinas).
- **El empuje, desde el terreno (MU-c).** La ficha del muro calcula p0 y p1 desde γ, φ, la sobrecarga y, si lo hay, el nivel freático: K₀ = 1 − sin φ en un muro de sótano coaccionado y Ka de Coulomb (`kaCoulomb` de Concreta) en uno que puede girar. Escribe la carga `empuje` del caso que se elija, como la nieve: el programa da el valor y el usuario decide el caso. El terreno por defecto, de los datos de la obra (`obra.terreno`, junto al de las zapatas).

### 4.2 MU2, la lectura de resultados

- **Modo «Muros» en Resultados:**
  - el alzado desarrollado del muro elegido (sus tramos uno detrás de otro), con su mapa (N vertical, M y Q fuera del plano, N horizontal y el cortante en el plano), la deformada fuera del plano y la sonda;
  - debajo, sus machones y dinteles con sus esfuerzos (la tabla) y el perfil de la base (N, M y V por metro, el de §3);
  - en planta y en el 3D, los muros del color del valor elegido.
- **`fem consultar muro <id>`:** machones, dinteles, perfil de la base y franjas, también en el MCP. **`fem render --vista muro`.**
- **Las franjas de armado del muro** (MU-d), con la misma idea que las de las losas (F):
  - **verticales**, de 1 m, de la base a la cabeza de cada tramo. Estaciones en la base y en las cotas de los forjados, que son las del arranque (por fuerzas nodales, exactas, MU-1), y cada 0,25 m por campos;
  - **horizontales**, de 1 m, de extremo a extremo de cada tramo y planta. Estaciones en las esquinas y en los encuentros con otros muros (por fuerzas nodales) y cada 0,25 m;
  - **en cada estación:** N (de membrana, en la dirección de la franja), M fuera del plano con Wood–Armer por cara y el cortante fuera del plano. Por combinación y con los signos pésimos del sismo (VS-o);
  - los huecos cortan las franjas como cortan a las de las losas (CO6-k).
- **Las reacciones por metro** a lo largo de la base de cada muro (el perfil de §3), en Reacciones y en el informe.

### 4.3 MU3, comprobar y armar el muro de hormigón

- **El armado como dato** (fuera de la huella, como el de las losas):
  - `armado.muros.<id>` = `{ vertical: { izquierda, derecha }, horizontal: { izquierda, derecha }, refuerzos?, beta?, dinteles? }` (así quedó en MU3, §10; la propuesta decía `{ int, ext }` y `atado?`: el atado transversal de §9.6.4 no se arma, se comprueba con la cuantía de la vertical);
  - Ø y separación por cara;
  - refuerzos en rectángulos del alzado (el arranque, junto a los huecos); en cada franja cuentan por la parte de su ancho que cae en ella (auditoría 3, M2-8).
- **Comprobaciones por franja** (MU-e):
  - **vertical:** flexocompresión de la sección de 1 m × t con las dos capas (`beamMNCapacity` de Concreta, copiado) con N y M de cada estación;
  - **horizontal:** flexotracción, con el N horizontal (en un muro de sótano, el tirante entre esquinas);
  - **cortante fuera del plano:** VRd,c sin cercos;
  - **fisuración:** con la ELS cuasipermanente, en la cara del terreno de los muros con empuje (la exposición de la obra);
  - **mínimos y separaciones** del CE A19 §9.6.2 y §9.6.3 (los de `retainingWall.ts:557`), y §9.6.4 (atado transversal si la armadura vertical comprimida pasa del 2 %).
- **Pandeo (MU-f):** cada franja vertical, como un pilar de 1 m entre los forjados que sujetan de verdad al muro en su ancho (una losa que comparte nudo con él, o un diafragma con alguna barra; auditoría 3, A3-3): β = 1 entre ellos y β = 2 con la cabeza sin sujetar (confirmado por el usuario el 2026-12-07), salvo que se escriba el β; con la excentricidad de segundo orden del método de CO1 (curvatura nominal, CE A19 §5.8.8), con todos los pares (M, N) con compresión (M2-6). Sin pandeo si λ ≤ λ_lím.
- **Cortante en el plano** (los núcleos frente al viento y al sismo): en cada machón, con su Vy y su N, como un pilar de canto el largo del machón (CE A19 §6.2 con bw = t y d = 0,8·L), con la armadura horizontal como cercos.
- **Proponer:**
  - la base mínima por cara que cumple las reglas (tabla de Ø/s);
  - refuerzos en el arranque y junto a los huecos donde no basta;
  - lo de cada cara se une por franjas seguidas, como en las losas (`despiece`).
- **Fuera de MU3** (MU-g): la fábrica del DB SE-F. Pide un material nuevo (`fabrica`, con fk y γM) y su comprobación con la Φ de `masonryWalls.ts`; va en una fase propia.

### 4.4 MU4, la zapata corrida

Como las zapatas aisladas de CO5 (`comprobaciones.md` §8.33): **fuera del modelo** (MU-h). La base del muro sigue empotrada y la zapata se dimensiona y se comprueba con lo que el muro le da.

- **El dato:** `armado.zapatasCorridas.<muro>` = `{ B, h, vuelo? | lindero?, material?, armado? }`, por muro o por tramo. La posición se elige como en las zapatas aisladas: centrada o con el lindero de un lado, en un muro de medianera.
- **Las demandas:** el perfil de la base de §3 (N, M fuera del plano y V por metro) en todas las combinaciones, **por ventanas de 1 m** (MU-i: la mayor de cada combinación a lo largo del tramo, no la resultante entre L, por MU-3), más el peso de la zapata y de las tierras.
- **Comprobaciones** (código propio por metro, con las fórmulas de `isolatedFooting.ts` y `retainingWall.ts`):
  - tensiones con su reparto trapecial o triangular (CTE DB SE-C 4.4) frente a la admisible de la obra;
  - vuelco y deslizamiento, informativos si la losa de encima coacciona el muro (MU-j);
  - flexión del vuelo en la sección a 0,15·t dentro de la cara del muro, o biela–tirante si es rígida (v ≤ 2h);
  - cortante;
  - mínimos (§9.2.1.1), reparto longitudinal y anclaje.
- **El muro de medianera (MU-j):** la zapata excéntrica sólo vuela hacia dentro y su reacción no está bajo el muro. El modelo, con la base empotrada, no ve ese par: N·e se suma al momento de la base del muro y se comprueba su arranque con él, con el aviso de que la losa de encima lo tiene que llevar como tirante. La alternativa es la base elástica (abajo).
- **Pilares que caen en el muro:** su carga ya está en el perfil de la base (llega por el muro). No llevan zapata aislada propia; si la llevan, se avisa.
- **Proponer:** el B mínimo por tensiones y el canto por rigidez o cortante, y luego la parrilla. Siempre corrida en todo el tramo, con el B de su peor ventana (MU-k: un B por tramo o por muro).
- **Después (fuera de MU):** la zapata corrida como base elástica (muelles por nudo de la base con k·B, `cimentacion-y-arriostramientos.md` §2.6), que vería el giro y la medianera de verdad; el encepado corrido de micropilotes.

### 4.5 MU5, la app

- la herramienta «Zapata corrida» (un clic en el muro, en la planta donde arranca), su dibujo en planta, alzado y 3D, su grupo en el navegador y Propiedades;
- la pestaña «Muros» de Comprobación (tabla, banco de armado con el alzado del muro y sus franjas, «Proponer»), y las zapatas corridas como filas de «Zapatas»;
- el informe de `fem revisar` con las dos.

## 5. Decisiones del usuario

**Decididas el 2026-12-05:** todas como se recomendaban.

- **MU-a, el alcance.** Recomendado: **muros de hormigón armado** (sótano, núcleo, de carga), con su zapata corrida. La fábrica, en una fase propia (MU-g).
- **MU-b, el orden de los tramos.** Recomendado: **MU1 → MU2 → MU3 → MU4 → MU5**. MU1 y MU2 no dependen de las comprobaciones y son lo que el usuario ve antes; MU4 necesita el perfil de la base de MU2.
- **MU-c, el empuje desde el terreno.** Recomendado: **una ayuda en la ficha que escribe la carga `empuje`** (K₀ por defecto en un muro de sótano y Ka a elegir), con el terreno de la obra. El modelo sigue llevando p0 y p1 (lo que se calcula es lo que se ve). Sin sismo del terreno (Mononobe–Okabe) por ahora.
- **MU-d, las franjas del muro.** Recomendado: **de 1 m, verticales y horizontales, con Wood–Armer por cara y el N de membrana de su dirección**, en las mismas estaciones que una losa (las exactas en la base, las cotas y los encuentros). La alternativa (un valor por machón) pierde lo de MU-2.
- **MU-e, la sección de la franja.** Recomendado: **flexocompresión con N y el M de Wood–Armer** (`beamMNCapacity`), sin sumar el cortante en el plano a la armadura vertical. Con el modelo de sándwich del CE A19 Anejo LL se juntarían membrana, flexión y cortante en el plano por capa; es más exacto en los núcleos, pero no está en Concreta y sería código nuevo con su oráculo.
- **MU-f, el pandeo.** Recomendado: **cada franja vertical como un pilar de 1 m entre forjados** (curvatura nominal, la de CO1), β = 1 entre diafragmas.
- **MU-g, la fábrica.** Recomendado: **fuera de MU**, en una fase propia con el material `fabrica`.
- **MU-h, la zapata corrida fuera del modelo.** Recomendado: **sí, como las aisladas** (CO5): la base empotrada y la zapata comprobada con lo que el muro le da. La base elástica, después.
- **MU-i, las demandas de la zapata corrida.** Recomendado: **la peor ventana de 1 m de cada combinación** (por MU-3), con N, M y V concomitantes en esa ventana.
- **MU-j, el muro de medianera y el deslizamiento.** Recomendado: **N·e de la zapata excéntrica sumado al momento del arranque del muro, con aviso**; el vuelco y el deslizamiento, informativos si hay un forjado en la cabeza del muro (la losa lo coacciona) y comprobados si no lo hay.
- **MU-k, un B por tramo o por muro.** Recomendado: **por tramo**, con el mismo canto en todo el muro.

## 6. Criterios (para fijar con las decisiones)

1. **El modelo no cambia:** las referencias congeladas y los modelos de antes, bit a bit; MU1 no toca el compilador salvo para dibujar.
2. **Las franjas de los muros:**
   - en la flexión cilíndrica del muro de sótano (C3), el M de la franja a ≤ 1 % de la solución cerrada;
   - en el muro de sótano en dos direcciones, frente a Navier en una placa empotrada y apoyada (`src/pruebas/navier.ts` o su serie), a ≤ 3 %;
   - la suma de las franjas de una estación es el corte del tramo (a 1e-9);
   - metamórficas (traslación, giro, orden de los puntos del muro).
3. **El perfil de la base:** su suma es la reacción del muro a 1e-9, y no depende de h (MU-1).
4. **Las comprobaciones:**
   - identidad con el módulo de Concreta llamado a mano;
   - un oráculo independiente en Python de la flexocompresión de la franja y de la zapata corrida por metro (como `validacion/co/oraculo_*.py`);
   - el propuesto cumple y uno menos no;
   - referencia congelada.
5. **La zapata corrida:** las tensiones, el vuelo y el cortante frente a un caso a mano; la medianera con su N·e.
6. **En la app,** lo que da `fem` byte a byte (como CO6) y sin tareas largas.
7. **La sombra:** un modelo de CYPECAD del usuario con un sótano y un núcleo (sus listados de armado de muros y de zapatas corridas).

## 7. Tramos

- **MU1:** ficha, huecos en el alzado y la ayuda del empuje.
- **MU2:** modo «Muros», `fem consultar muro`, franjas de muros, reacciones por metro y render.
- **MU3:** armado, comprobación y propuesta de los muros de hormigón.
- **MU4:** la zapata corrida (demandas, comprobación y propuesta).
- **MU5:** la app de MU3 y MU4, y el informe.
- **MU6:** la sombra con CYPECAD.

## 8. MU1 hecho (2026-12-05)

El modelo no cambia (criterio 1): el compilador no se toca y las referencias congeladas salen idénticas.

- **`src/editor/muros.ts`** (puro):
  - los ids de selección de los huecos, `<muro>/H<n>` (`idHueco`, `leerIdHueco`, `nombreHueco`: «H2 de M1»);
  - el alzado desarrollado (`alzadoMuro`): tramos con su largo, plantas con su cota sobre la base, huecos con su tramo y empujes;
  - crear, cambiar y borrar huecos con sus reglas (`problemaHueco`): dentro de un tramo, sin doblar una esquina, entre la base y la cabeza, de más de 1 cm y sin solaparse con otro;
  - la herramienta Hueco en el alzado: `muroEnAlzado` (el muro paralelo al plano bajo el cursor, a menos de 0,5 m) y `huecoDesdeAlzado` (el rectángulo de dos clics, recortado a la base y la cabeza).
- **El empuje desde el terreno (MU-c):**
  - `leyEmpuje`: K₀ = 1 − sin φ (reposo) o Ka de Coulomb (activo, trasdós vertical y terreno horizontal) por cos δ;
  - con sobrecarga q y nivel freático (γ' = γsat − γw por debajo, más el agua con γw = 10 kN/m³), en dos tramos si hay agua;
  - `empujesDesdeTerreno` escribe las cargas `empuje` del caso que se elija, sustituyendo o no las de ese caso en el muro.

  **MU1-1:** el Ka es una fórmula propia de cuatro líneas, no el `kaCoulomb` de Concreta: así no se copia `rockfillWall.ts` por una función. Contrastado a mano: φ = 30°, δ = 20° da 0,2973·cos δ.
- **En la app:**
  - **La ficha del muro** (Propiedades, grupos General, Geometría en planta, Plantas y sección, Base y Alzado; `app/src/editor/FichaMuro.tsx`):
    - el alzado desarrollado a escala, con las plantas, los tramos acotados y la ley de cada empuje;
    - los huecos se eligen con un clic, se mueven y se estiran por sus esquinas (a 5 cm), y «Añadir hueco» pone una ventana de 1 × 1,2 m en el primer sitio libre;
    - la lista de empujes (un clic elige la carga) y «Empuje desde el terreno»: coeficiente, γ (de los datos de la obra), φ, δ, altura, sobrecarga, freático, γsat, lado y caso (o uno nuevo «Empuje del terreno»), con K y la ley antes de escribirla;
    - «Ver en Resultados».
  - **Los huecos, uno a uno:** en la planta y en el alzado son objetos propios (`muro-hueco`). Tienen su ficha (ancho, alto, desde el inicio, sobre la base, y si es puerta o tiene alféizar respecto a la planta), Supr los borra, y la herramienta Hueco dibuja también en un alzado de Modelo.
- **Validación:**
  - `src/editor/muros.test.ts` (17 pruebas: ids, alzado del muestrario, huecos con su compilación, reglas, la herramienta en el alzado, coeficientes y leyes a mano, y el empuje ET-1 del muestrario regenerado igual);
  - `render.test.ts` con los huecos como objetos;
  - a mano en la app con el muestrario: el croquis de M2 (mover H2, deshacer, la ficha de H1) y un hueco dibujado en M1 desde el alzado del eje A.
- **No hecho de §4.1:**
  - las cotas del croquis no llevan al campo con un clic;
  - las asas enganchan a 5 cm, no a las cotas de las plantas;
  - el terreno no se recuerda en el proyecto, sólo mientras dura la sesión de la app.

  Los bancos de Chrome no se han pasado.

## 9. MU2 hecho (2026-12-05)

El modelo no cambia (criterio 1): ni la malla ni los casos; lo nuevo son lecturas de los resultados.

- **Las franjas de los muros** (`src/compilador/franjasMuros.ts`, `EsfuerzosFranjasMuros`; en `Consultas`: `franjasMuro`, `franjaMuro`, `armadoFranjaMuro` y `perfilBaseMuro`):
  - **verticales** de cada tramo, ⌈L/1 m⌉ partes iguales (`<muro>:T<i>:V<j>`), con estaciones en la base, en las cotas de las plantas (a los dos lados), en la cabeza y en los bordes de los huecos (por fuerzas nodales), y cada 0,25 m por campos;
  - **horizontales** de cada tramo y planta, ⌈H/1 m⌉ partes (`<muro>:T<i>:H<j>`, numeradas de abajo arriba en todo el muro), con estaciones en los extremos del tramo, en los encuentros con otros muros y en las jambas de los huecos (por fuerzas nodales), y cada 0,25 m;
  - **en cada estación:** mx, my y mxy medios, n y nxy de membrana y el cortante fuera del plano, por caso; el eje z de la franja es la normal derecha del tramo (el eje 3 de sus láminas), así que mx > 0 tracciona la **cara izquierda** (yendo del primer punto del muro al último), como el M22 o el M11 de los mapas;
  - **Wood–Armer por cara** (izquierda = la inferior de las losas, derecha = la superior), por combinación y, con el sismo del programa, con el peor de los signos (`woodArmerPesimo`, VS-o);
  - un hueco corta las franjas: una estación sin muro en su ancho no está, y la que queda con menos lleva su `anchoEnMuro`.
- **El perfil de la base** (`perfilBase`): por tramo, el corte de la base nudo a nudo, [N, Vy, Vz, T, My, Mz] por metro con la longitud tributaria de cada nudo. `ventanasBase` lo da en ventanas de 1 m cada 0,25 m (las de la zapata corrida, MU-i).
- **`fem consultar muro <id>`** (también en el MCP; `src/agente/muros.ts`): machones (base y cabeza: N máximo y mínimo, |Vy|, |Mz|, |My| y |Vz| con su combinación), dinteles (inicio, centro y fin: |Vz| y My), la base de cada tramo (la ventana de 1 m con más compresión, la media del tramo en esa combinación y la de más tracción; con `--todos`, todas las ventanas) y una fila por franja con lo que pide (la mayor demanda de cada cara, el n mínimo y el mayor |v|, dónde y con qué combinación). **`fem consultar franja <muro>:T<i>:V<j>`** da sus estaciones. Los tramos van desde 1, como en los ids.
- **`fem render --muro M --vista muro-<magnitud>`** (el muro desarrollado) y **`--vista muros-<magnitud>`** (los muros de una planta coloreados), con las magnitudes `vertical-izquierda`, `vertical-derecha`, `horizontal-izquierda`, `horizontal-derecha`, `compresion` y `cortante` (`src/agente/render/muro.ts`).
- **Las reacciones por metro** (`basePorMetro`): en `fem consultar reacciones`, cada muro lleva `porMetro`, por tramo y combinación la media (Fz entre el largo) y la ventana de 1 m de más compresión (fz > 0, comprime); en el informe de `fem revisar`, la tabla «Muros: reacción vertical por metro de la base» por caso; en Resultados · Reacciones, la tabla de los muros bajo la de los casos.
- **Resultados · Muros** (`app/src/pantallas/Muros.tsx`; pedidos `muros`, `muro` y `franja-muro`, `src/visor/muros.ts`):
  - en planta, los muros que llegan a la planta del color de la magnitud (un clic elige el muro); en el alzado, el muro elegido desarrollado con sus franjas (elegir un muro abre el alzado), un clic en una franja da sus estaciones en Propiedades y el cursor quieto, su demanda;
  - en Propiedades, los muros de la planta con su máximo; abajo, las pestañas Franjas, Machones, Dinteles, Base (con el perfil de la compresión por metro en la combinación de la peor ventana) y Combinaciones;
  - el alzado de este modo no es el de un eje: sin el selector del eje, la profundidad ni el modo (`FuentesVistas.alzadoPropio`). El 3D no lo dibuja y lo dice (VC1).
- **Validación** (`src/compilador/franjasMuros.test.ts`, `src/visor/muros.test.ts`):
  - el muro de sótano en flexión cilíndrica de C3: el mx de la franja del centro en la base y en las estaciones de paso, a ≤ 1 % de p₀(H − z)³/(6H); la cara derecha (la del terreno) tracciona en la base y la izquierda no; el cortante de la base, p₀H/2 a ≤ 2 %;
  - la losa sobre dos muros de C3: el momento de la cabeza del muro, a ≤ 2 % del pórtico equivalente;
  - la suma de las franjas de la estación de la base es el corte del tramo a 1e-9 (My, Vz y N);
  - metamórficas: trasladar y girar la planta (las mismas franjas a 1e-6 del momento) y dar el muro al revés (las franjas en el orden contrario, mx cambiado de signo y las caras cambiadas);
  - el perfil de la base suma las reacciones de sus nudos a 1e-9, y su momento total cambia < 1e-3 de h = 0,75 a 0,375 (criterio 3);
  - en el visor, la consulta del muro y la de una franja son las de `fem consultar` bit a bit; Σ media·largo de la base es el Fz del muro en cada caso;
  - a mano en la app con el muestrario: M2 desarrollado, una franja elegida y la pestaña Base.
- **Medido** (`validacion/mu/franjas.ts`, `out_franjas.txt`): en el muestrario, M1 (74 franjas) en 1,5 s y M2 en 1,2 s con las 328 combinaciones de ELU; la mayor demanda vertical de la cara derecha de M1, 45,5 kN·m/m en la cota de PB (tramo 1) y 36,5 en la base (tramo 2). M2:T2:V2 no tiene estación de base (la puerta).
- **No hecho de §4.2:**
  - la deformada fuera del plano en el desarrollado, y los muros coloreados en el 3D;
  - la sonda de la planta (sólo la del desarrollado).

  Los bancos de Chrome no se han pasado.

### 9.1 En dos direcciones, frente a Lévy (criterio 2, 2026-12-05)

Navier sólo da la placa apoyada en sus cuatro bordes, y un muro no está así: el oráculo es la serie de Lévy (`src/pruebas/levy.ts`: dos bordes opuestos apoyados y los otros dos empotrados, con una carga que varía en una dirección), contrastada con la tabla 29 de Timoshenko (cuadrada y uniforme: 0,00192, 0,0244, 0,0332 y −0,0698 frente a −0,0697).

- **El modelo** (`validacion/mu/levy.ts`, `out_levy.txt`): un depósito cuadrado de cuatro muros iguales (4 × 4 m, 3 m de alto, 0,10 m de espesor), con la base articulada, la cabeza sujeta por un apoyo lineal (ux, uy) y el empuje triangular del terreno (30 kN/m² abajo) por fuera de los cuatro. Por simetría las esquinas no giran: cada muro es una placa apoyada abajo y arriba y empotrada en los lados. Se compara el mx de cada estación de las franjas del primer tramo con la media de Lévy en su franja.
- **Resultado** (error respecto al mayor |M| de las franjas de esa dirección):

  | h | verticales | horizontales |
  |---|---|---|
  | 0,75 y 0,5 (8 elementos en el tramo) | 3,3 % | 6,9 % |
  | 0,25 | 2,2 % | 3,1 % |
  | 0,125 | 2,0 % | 1,4 % |

  La prueba (`franjasMuros.test.ts`) exige ≤ 2,5 % con 0,125, ≤ 3,5 % con 0,25 y que el error horizontal baje al afinar.
- **MU2-1, el espesor del oráculo:** con 0,20 m las franjas verticales junto a las esquinas salían un 6,5 % altas con cualquier malla. No eran las franjas: la esquina se mueve hacia dentro lo que acorta en su plano el muro vecino (el 3 % de la flecha del centro con 0,20 m y el 0,8 % con 0,10 m), y la base y la cabeza, que no se mueven, doblan la placa en vertical junto a los lados. Lévy da los bordes rígidos; con 0,10 m el modelo se le parece.
- **MU2-2, el momento horizontal en la esquina con la malla por defecto (del lado inseguro):** con h = 0,75 (los muros, con 8 elementos por tramo: aquí 0,5 m), el momento horizontal de la franja de abajo en la esquina empotrada sale un 10 % bajo de su valor (7,67 frente a 8,53 kN·m/m) y el de la del medio, un 4 %; con h = 0,25, a ≤ 3,1 % del mayor. Es la malla del muro a lo largo, no las franjas (que convergen). Decidido por el usuario: refinar los muros junto a sus esquinas (§9.2).

### 9.2 MU2-2 hecho: la malla de los muros junto a sus esquinas y encuentros (compilador MU1, 2026-12-05)

- **Qué hace** (`muros.ts`, `esquinasMuros`; opción `refinoMuros`, por defecto sí): en los vértices de un muro que cambian de dirección (más de 10°; también el de cierre de uno cerrado) y en los puntos donde el extremo de un muro toca otro que llega en ángulo (en L o en T, en los dos muros; no uno apilado ni otro que sigue en línea), los intervalos entre estaciones empiezan del paso de las filas de la planta (min(h, máx(H/12, h/4)): 0,25 m en una planta de 3 m) y de ahí crecen con la siembra graduada de siempre. Las columnas junto a la esquina salen de la mitad de ancho que de alto (H17 pide ≤ 2; con un cuarto, el aviso de aspecto). Con `false`, la malla de antes bit a bit.
- **Resultado en el depósito de Lévy** (`out_levy.txt`), el momento horizontal de la esquina respecto a su propio valor:

  | h | franja de abajo | del medio | de arriba |
  |---|---|---|---|
  | 0,75, antes | −10,1 % | −4,1 % | −3,2 % |
  | 0,75, con `refinoMuros` | −5,5 % | −1,9 % | −1,6 % |
  | 0,25, con `refinoMuros` | −3,8 % | −1,1 % | −0,9 % |
  | 0,125 | −1,9 % | −0,3 % | −0,3 % |

  Lo que queda en la franja de abajo es la esquina con la base articulada, donde el momento cae a cero: pide filas más finas en toda la altura del muro, no columnas. Las estaciones de paso junto a la zona graduada salen hasta un 4 % del mayor por encima de Lévy (del lado seguro: el SPR en una malla graduada).
- **Coste: ninguno en los edificios de prueba** (`validacion/mu/coste.ts`, `out_coste.txt`): el edificio objetivo con muros, la retícula con núcleo y el muestrario tienen las mismas ecuaciones, porque los pilares y las losas en las esquinas ya ponen allí estaciones a 0,10–0,17 m. Sólo cambia una esquina del núcleo del muestrario (de 0,163 a 0,166 m). Entra en las esquinas sin nada más: un depósito, un núcleo sin pilares, muros que se encuentran entre pilares.
- **Pruebas:** el depósito con la malla por defecto (`franjasMuros.test.ts`: la esquina a ≤ 6 % de su valor y a menos del 60 % del error de antes). Referencias congeladas de C3: las 11 de antes llevan `refinoMuros: false` y salen idénticas; tres nuevas `-mu` (`etabs-15f-1-mu`, `aleatorio-3-muros-mu`, `deposito-mu`). El oráculo de ETABS «con la misma malla que el modelo a mano» va sin el refinamiento.

### 9.3 Los muros en el 3D, por ejes y con sus esfuerzos (2026-12-08)

De la prueba de uso con las viviendas pareadas: los resultados de un muro sólo se veían en el muro desarrollado, que «es lioso»; no se veían en el 3D; y en Muros sólo había las magnitudes de las franjas, no los esfuerzos como en las losas. **Decidido por el usuario:** el alzado por ejes por defecto y el desarrollado como opción, con las esquinas y los ejes marcados.

- **Lo que se colorea** (el desplegable, en dos grupos): las seis magnitudes de las franjas de 1 m de MU2 o un esfuerzo de los muros, M11 (arma en horizontal), M22 (arma en vertical), M12, V13, V23, F11 (axil horizontal), F22 (axil vertical) y F12 (cortante en el plano). Los esfuerzos son los mapas que ya tenían los muros en Losas (`valoresCampo`/`envolventeCampo`, I4 y VC4), con la envolvente máxima o mínima.
- **Alzado por ejes** (por defecto): los muros del plano del eje, cada uno en su sitio, sobre el alzado del modelo en gris. Con un esfuerzo, el mapa de VC4 (`vistaAlzadoMuros`, con la sonda); con una franja, sus celdas llevadas al plano (`vistaAlzadoMurosFranjas`). Elegir un muro abre el alzado del eje de su tramo más largo (`DatosMuro.ejePrincipal`).
- **Desarrollado** (en la cabecera del alzado): cada esquina, una línea continua; cada eje que cruza un tramo, una vertical con su burbuja arriba (en una esquina, el eje por el que sigue el muro); y debajo de cada tramo, «T1 · eje A · 16 m» (`desarrollo` y `ejeDeTramo`). Con un esfuerzo, el mapa de las láminas del muro llevadas a (s, z) (`vistaMuroCampo`).
- **3D:** con un esfuerzo, el mapa de Losas con «muros» (`TresDLosas`); con una franja, sus celdas en el plano medio de su tramo (pedido `muros3d`, `murosFranjas3D`), con la franja y su valor bajo el cursor. Todos los muros, o los que llegan a la planta de la cabecera.
- **Planta:** con un esfuerzo, cada muro coloreado a lo largo con el valor extremo de cada columna de elementos en la altura de la planta (`vistaMurosPlantaCampo`); la fila de cada muro, su extremo.
- **Lo que no cambia:** las franjas, sus valores y las consultas (`fem consultar muro|franja`), ni ningún cálculo.
- **Validación:** `src/visor/murosVistas.test.ts` (esquinas y ejes; el desarrollado de un campo da los valores de `envolventeCampo` del muro y cae dentro de él; las celdas del 3D son las de `celdasMuro` sobre el eje del muro; el alzado por un eje; la planta con un campo) y, a mano en la app, las viviendas pareadas.
- **No hecho:** la sonda de las franjas en el alzado por ejes (la tienen el desarrollado y el 3D) y el desarrollado de un esfuerzo con un clic que dé el valor.

## 10. MU3 hecho: comprobar y armar los muros de hormigón (2026-12-05)

El modelo no cambia (criterio 1): lo nuevo lee los resultados y el armado, que va fuera de la huella.

- **El armado como dato** (`src/comprobaciones/armadoMuros.ts`; `armado.muros.<id>` del proyecto, validado en `comprobarArmado` y siguiendo al muro renombrado o borrado, `seguirMuros`): `{ vertical: { izquierda, derecha }, horizontal: { izquierda, derecha }, refuerzos?, beta? }`, cada armadura `{ diametro, separacion }` (mm). Las caras son las de las franjas (la izquierda y la derecha yendo del primer punto del muro al último). Un refuerzo es un rectángulo del muro desarrollado (s a lo largo del eje desde su primer punto, z la cota; m) de una dirección y una cara, que se suma a la base.
- **Las demandas** (`demandas/muros.ts`): en cada estación de cada franja de MU2, combinación a combinación (`Consultas.demandasFranjaMuro`, nuevo: lo de `envolvente` sin envolver; con el sismo del programa, Wood–Armer pésimo y n con los dos signos, VS-o), el momento de Wood–Armer de cada cara con su n; el mayor |v| y el n de más tracción; y en la ELS cuasipermanente, el momento de cada cara y su n. De los machones (C5), |Vy| con el N de su combinación, en la base y en la cabeza.
  - **La frontera de los pares (M, N):** MRd(N) crece con la compresión hasta el punto de equilibrio y luego baja, así que un par no manda si otro tiene más M y un N más lejos del equilibrio por el mismo lado. De cada cara y estación se guardan los que nadie tiene así por los dos lados: comprobar sólo ésos da el mismo aprovechamiento que todos (la prueba, con 40 nubes de 200 pares al azar, bit a bit), sin saber dónde está el equilibrio. De 184 combinaciones quedan de 16 a 39 pares por estación.
- **La comprobación** (`comprobar/muros.ts`), por grupos de estaciones con la misma sección (dirección, cara que tracciona y refuerzos de las dos caras):
  - **flexocompresión** de las verticales y flexión con el axil de las horizontales (en un sótano, el tirante entre esquinas): la sección de 1 m × t con las dos capas (`capacidadFranja`, MU3-2);
  - **pandeo** de las verticales entre forjados: la curvatura nominal del módulo de pilares (excentricidad mínima, Lk/400 y e2 si λ > λlím), con Lk = β·(la altura entre las cotas) y β = 1 sobre los esfuerzos con el segundo orden global; con el segundo orden desactivado y traslacional, pendiente salvo β escrito. Desde la auditoría 3 (A3-3), entre las cotas en que una losa o un forjado con barras sujeta de verdad la franja, y con la cabeza sin sujetar como un voladizo (β = 2, confirmado por el usuario el 2026-12-07);
  - **machones y dinteles** (auditoría 3, A3-14 y A3-15, `auditoria-3.md` §10): los machones, a flexocompresión en su plano y, los de L < 4t, como pilar con flexión esviada; los dinteles con luz ≥ 3·canto, como vigas con su armado propio o el de la parrilla; los de gran canto, por bielas y tirantes (`auditoria-3.md` §10.1);
  - **cortante fuera del plano** sin armadura (`calcRcShear`), con ρl de la cara de mayor momento;
  - **fisuración** (`fisuracionRC`) con la exposición de la obra;
  - **mínimos, máximo y separaciones** (§9.6.2 y §9.6.3) y el **atado** de §9.6.4 (pendiente si la vertical pasa del 2 %);
  - **cortante en el plano** de cada machón.
  Lo que no se comprueba nunca sale como «cumple»: va a `pendientes`.
- **Proponer** (`armar/muros.ts`): la parrilla base mínima de cada cara por las reglas (la horizontal sube si un machón no cumple), y en cada estación donde la base no basta el refuerzo más pequeño que la hace cumplir; las estaciones seguidas de una franja, en un refuerzo de su ancho alargado t + lb,rqd por punta (sin salir de la franja; las puntas a 5 cm) y los de franjas vecinas con la misma barra que se tocan, uno.
- **CLI, MCP y skill:** `fem comprobar` y `fem armar` dan `muros` (con `--tipo muros` o el muro detrás; `resumen.muros`); `--escribir` guarda `armado.muros`. La skill tiene su sección.
- **Validación** (`src/comprobaciones/muros.test.ts`, `congelado-mu3.test.ts`):
  - frente al oráculo independiente `validacion/mu/oraculo_muro.py` (Python sin dependencias, con el integrador de la sección de CO; tres muros, 72 pares M–N, 24 pandeos, 24 cortantes y 9 machones): con la demanda igual a la capacidad del oráculo, el aprovechamiento a ≤ 1,2 % de 1 en la flexión y el pandeo (las áreas tabuladas y el fcd redondeado del módulo) y a ≤ 0,5 % en los cortantes;
  - `capacidadFranja` con las dos capas a la misma distancia de sus caras es `beamMNCapacity` bit a bit;
  - en el muestrario, lo propuesto cumple y un puesto menos en cualquier armadura base o en cualquier refuerzo, no; escrito en el proyecto, se comprueba igual; sin armado, no cumple;
  - la referencia congelada del muestrario (sin viento ni sismo) y del núcleo de la app (con viento y el sismo del programa) (`validacion/mu/congelarMuros.ts`).
- **Medido** (`validacion/mu/tiempos-mu3.ts`), en Bun:

  | Muro | Estaciones | Demandas | Proponer | Comprobar | Propuesto |
  |---|---|---|---|---|---|
  | M1 del muestrario (sótano de 30) | 1 814 | 1,7 s | 2,7 s | 0,9 s | v Ø10/250 · Ø10/250, h Ø10/150 · Ø10/150, 12 refuerzos verticales Ø10/250 por el lado del terreno en la base y bajo PB (manda la fisuración, 0,99) |
  | M2 del muestrario (núcleo de 25) | 829 | 0,6 s | 1,1 s | 0,3 s | v Ø10/300, h Ø12/250, sin refuerzos (mandan los mínimos) |
  | Núcleo de la app, con sismo | 580 | 0,7 s | 1,0 s | 0,3 s | v Ø10/300, h Ø12/250, 12 refuerzos verticales bajo el forjado (manda el pandeo, 0,96) |
- **Hallazgos:**
  - **MU3-1 (previo, de C5):** la cabeza de un machón en la cota de un forjado con diafragma rígido sale del corte con `valido` y sus esfuerzos NaN (el diafragma parte el corte: `corte/restriccion-partida`), y el aviso de A2-60 sólo miraba `valido`: `fem consultar muro` no lo decía. Ahora lo avisa (`muro/corte-no-valido`, los valores no cambian), y la comprobación del machón va con su base (`comprobacion/machon-sin-cabeza`).
  - **MU3-2:** `beamMNCapacity` pone un solo «cerco» para las dos caras; con la horizontal por fuera y de distinto diámetro en cada cara, la capa comprimida salía mal situada (hasta un 2,3 % de MRd en tracción). `capacidadFranja` es la misma función con los primitivos del módulo de pilares y cada capa a su profundidad.
- **Decisiones de Claude, por confirmar por el usuario:**
  - **MU3-a:** la horizontal por fuera, la vertical por dentro (el recubrimiento de la obra es el de la horizontal);
  - **MU3-c:** la vertical mínima, 0,002·Ac entre las dos caras con al menos el 40 % de eso en cada una (el 60/40 de `retainingWall.ts` es de un muro de contención con una cara traccionada); la horizontal, en cada cara, la mitad de 0,0032·Ac (B500) y el 25 % de la vertical de esa cara; separaciones ≤ mín(3t, 400) y ≤ 400 mm;
  - **MU3-d:** el cortante fuera del plano sin contar la compresión (σcp sólo si tracciona), con ρl de la cara de mayor momento;
  - **MU3-e:** la fisuración, con una n de tracción sumada como n·(d − t/2) al momento cuasipermanente; la compresión no se cuenta;
  - **MU3-f:** el pandeo con Lk = β·(la altura entre cotas), no la libre (del lado seguro), y β = 1;
  - **MU3-g:** el machón con bw = t, d = 0,8·L, ρl de la vertical de las dos caras y la horizontal de las dos caras como cercos; la regla de los pilares (VRd = máx(VRd,c, mín(VRd,s, VRd,max))); su flexión en el plano no se comprueba aparte (la llevan las franjas verticales con su n);
  - **MU3-h:** las tablas (base Ø10 a Ø20 a 100–300 mm; refuerzos Ø10 a Ø25 a la separación de la base o a la mitad) y el alargamiento de los refuerzos (el canto más lb,rqd).
- **Queda:** el recubrimiento de los muros en contacto con el terreno (hoy, el de la obra: 30 mm por defecto); la app y el informe (MU5); la zapata corrida (MU4); la sombra (MU6). Los bancos de Chrome no se han pasado.
