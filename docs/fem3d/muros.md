# Fase MU: los muros, de los menús a su cimentación

Plan del 2026-12-05, a petición del usuario: «a los muros en general hay que darle una vuelta a sus menús, a su lectura de resultados y su cimentación». Va antes que el acero, los micropilotes y la madera (decisión del usuario, el mismo día). Estado: **plan, con lo medido (§3); MU-a…MU-k decididas por el usuario el 2026-12-05 como se recomendaban (§5); MU1 y MU2 hechos el mismo día (§8, §9); MU3, también (§10); MU4, el 2026-12-12 (§11).**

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
- **Decisiones de Claude, confirmadas por el usuario el 2026-12-22 (`decisiones-por-confirmar.md`):**
  - **MU3-a:** la horizontal por fuera, la vertical por dentro (el recubrimiento de la obra es el de la horizontal);
  - **MU3-c:** la vertical mínima, 0,002·Ac entre las dos caras con al menos el 40 % de eso en cada una (el 60/40 de `retainingWall.ts` es de un muro de contención con una cara traccionada); la horizontal, en cada cara, la mitad de 0,0032·Ac (B500) y el 25 % de la vertical de esa cara; separaciones ≤ mín(3t, 400) y ≤ 400 mm;
  - **MU3-d:** el cortante fuera del plano sin contar la compresión (σcp sólo si tracciona), con ρl de la cara de mayor momento;
  - **MU3-e:** la fisuración, con una n de tracción sumada como n·(d − t/2) al momento cuasipermanente; la compresión no se cuenta;
  - **MU3-f:** el pandeo con Lk = β·(la altura entre cotas), no la libre (del lado seguro), y β = 1;
  - **MU3-g:** el machón con bw = t, d = 0,8·L, ρl de la vertical de las dos caras y la horizontal de las dos caras como cercos; la regla de los pilares (VRd = máx(VRd,c, mín(VRd,s, VRd,max))); su flexión en el plano no se comprueba aparte (la llevan las franjas verticales con su n);
  - **MU3-h:** las tablas (base Ø10 a Ø20 a 100–300 mm; refuerzos Ø10 a Ø25 a la separación de la base o a la mitad) y el alargamiento de los refuerzos (el canto más lb,rqd).
- **Queda:** el recubrimiento de los muros en contacto con el terreno (hoy, el de la obra: 30 mm por defecto); la app y el informe (MU5); la zapata corrida (MU4); la sombra (MU6). Los bancos de Chrome no se han pasado.

## 11. MU4 hecho: la zapata corrida (2026-12-12)

Pasan los criterios 4 y 5 en lo de la zapata corrida. El modelo no cambia: sin `armado.zapatasCorridas` y sin muros con base, lo de antes. Falta la app y el informe (MU5) y la sombra (MU6). Los bancos de Chrome y las pruebas de `app/` no se han pasado.

### 11.1 El dato

`armado.zapatasCorridas.<muro>` (`src/comprobaciones/armadoCorridas.ts`), fuera del modelo y de la huella, como las aisladas (MU-h):

```
{ vueloIzquierda?, vueloDerecha?, h?, lindero?, reparto?, centradoras?, tramos?, material?, tierras?,
  inferior?: { transversal: { diametro, separacion }, longitudinal } }
```

- **No es centrada por definición** (a petición del usuario al empezar: «pueden tener puntera y talón, o sólo talón en medianería»): **un vuelo a cada lado del muro**, medido desde su cara. Izquierda y derecha, las del muro mirando de su primer punto al segundo, como sus empujes y su armado.
- `lindero`: el lado de la medianería (`"izquierda"` o `"derecha"`); ese vuelo es 0 y la zapata queda enrasada con la cara del muro.
- `tramos`: los vuelos de un tramo (desde 1) que no son los generales (MU-k: un ancho por tramo); el canto, uno por muro.
- `tierras`: m sobre la zapata, o una altura a cada lado.
- Se valida en `fem validar` (`armado/zapata-corrida`) y sigue a su muro y a los pilares de sus centradoras al renombrar o borrar.

### 11.2 Las demandas (`demandasCorrida`, `src/comprobaciones/corridas.ts`)

- El perfil de la base de MU2 (`Consultas.perfilBaseMuro`), **por ventanas de 1 m cada 0,25 m** (MU-i), en todas las combinaciones GEO (terreno) y ELU (hormigón), por `Consultas` (con el sismo, los signos pésimos de N, M y H). Por metro y en los ejes del tramo: N > 0 comprime; M > 0 lleva la resultante hacia la derecha; H > 0, hacia la derecha. A la cara inferior de la zapata, M + h·H, caso a caso antes de combinar.
- **Los pilares que arrancan en la base de un muro** (`Consultas.pilaresEnBaseMuro`, nuevo) van en la corrida: su reacción se suma en 0,30 m alrededor de su eje, y **no llevan zapata aislada** (aviso `comprobacion/pilares-en-muro`; si el proyecto les da una, `comprobacion/zapata-de-pilar-en-muro`). Su nudo de base es otro que el del muro en ese punto (los dos están coartados), así que no hay doble conteo.
- Una ventana entera en un hueco que llega a la base (una puerta) no carga: la zapata pasa por debajo como viga entre las jambas.

### 11.3 Cómo se equilibra, por tramo

| Modo | Cuándo | El terreno | Lo que falta |
|---|---|---|---|
| `lineal` | Sin lindero, o con `reparto: "lineal"` | Presión trapecial o triangular; N/(B − 2e) ≤ σadm | Nada: la zapata sola |
| `uniforme` (MU-j) | Con lindero, por defecto | Presión uniforme, N/B | El par N·yc − H·h va al **arranque del muro** (se comprueba con `armado.muros`: sin él, pendiente) y a un **tirante en el forjado** que lo sujeta (se informa, kN/m; sin forjado, pendiente). El deslizamiento, con esa fuerza de más |
| `centradoras` | Con `centradoras` | Uniforme, con N + Q | Vigas perpendiculares al muro hasta un pilar interior |

- **Vuelco y deslizamiento:** comprobados si nada sujeta el muro; informativos si lo sujeta un forjado (MU-j), salvo el deslizamiento del modo uniforme.
- **Las centradoras** (la respuesta a «qué pasa con las vigas centradoras»): cada una equilibra el trozo de muro hasta la mitad de la distancia a la siguiente. Con N, M y H de ese trozo, Q = (N·|yc| − M)/(ℓ − |yc|) (M, el de la cara inferior hacia el pilar interior), por caso base y combinado después (lineal, como CO5-j6; con el sismo, una amplitud). La zapata recibe N + Q/L; la viga lleva Q de cortante y Q·(ℓ − cara) de momento en la cara de la zapata y se comprueba y se propone con `vigasAtado.ts`, como las de las aisladas; **la zapata del pilar interior se comprueba además con lo que le descargan** (`descargas`, de `<muro>`). Van en el dato de la corrida, no en `armado.vigasCimentacion` (esas unen dos pilares).

### 11.4 El hormigón, por metro

- Cada vuelo: rígido (v ≤ 2h), biela y tirante, Td = R·(x − 0,25·t)/(0,85·d); flexible, flexión en la sección a 0,15·t dentro de la cara y cortante a un canto útil.
- La cara superior del vuelo que despega, con su peso y sus tierras, frente a fctd·h²/6 (no se propone armadura superior).
- Bajo un hueco que llega a la base: p·L²/12 abajo con la longitudinal y p·L²/24 arriba en masa.
- Cuantías mínimas, separación ≤ 300 mm y el anclaje de la transversal (informativo: recta o con patilla).
- **Proponer** (`proponerCorrida`): por canto de la tabla de las aisladas, el menor vuelo de cada tramo con el que el terreno cumple (de 0,15 m, 0,30 con lindero, cada 5 cm; iguales a los dos lados sin lindero), rígida si la obra las pide, y la parrilla de la tabla. **El lindero, el reparto y las centradoras no se proponen:** son del ingeniero.

### 11.5 CLI, MCP y skill

`fem comprobar` y `fem armar` dan `zapatasCorridas` y `resumen.zapatasCorridas` con `--tipo zapatas` (o con el muro entre las piezas); `--escribir` guarda `armado.zapatasCorridas`. El aviso `comprobacion/muros-sin-cimentacion` desaparece. La skill y el MCP lo cuentan.

### 11.6 Validación

- **Oráculo independiente** (`validacion/mu/oraculo_corrida.py`, Python sin dependencias, 10 casos: trapecial, triangular a los dos lados, flexible, puntera y talón con tierras a un lado, medianera lineal y uniforme a los dos lados, centradora a los dos lados): la presión a 1e-6, el vuelco y el deslizamiento a 1e-9, cada vuelo (tirante, flexión, cortante, integrando la presión en rebanadas) a ≤ 1 %, el arranque N·yc − H·h y el tirante del forjado a 1e-9, y Q a 1e-9 (`corridas.test.ts`).
- **Las demandas:** en el muro suelto, la suma es la carga (1e-9) y el viento da H = w y M = w·H hacia la derecha; con un pilar en el muro, la suma es la reacción total (1e-8).
- **En un modelo:** lo propuesto cumple y con 5 cm menos de vuelo, no; escrito en el proyecto, las mismas filas; la medianera con sus tres modos; las descargas llegan a la zapata del pilar interior.
- **Referencia congelada** (`congelado-mu4.test.ts`, `validacion/mu/congelarCorridas.ts`): siete modelos, Bun y Node a 1e-6.
- Siguen en verde las referencias de CO5, las de la zapata combinada y las centradoras, el visor y la CLI.

### 11.7 Medido (`validacion/mu/out_corrida.txt`, `out_tiempos-mu4.txt`, en Bun)

| Modelo | Propuesto | Proponer |
|---|---|---|
| Muro suelto de 8 m (122 kN/m, viento) | 0,35 + 0,35 × 0,40, Ø12/175 | 0,03 s |
| Medianera, uniforme | 0,00 + 0,30 × 0,40; tirante del forjado, 6 kN/m | 0,1 s |
| Medianera, lineal | 0,00 + 1,10 × 0,55, Ø16/275 | 0,1 s |
| Medianera, tres centradoras de 6 m | 0,00 + 0,30 × 0,40; vigas de 40 × 40 con Md 34–66 kN·m; descargan 4–8 kN | 0,05 s |
| Muestrario, sótano M1 (σadm 200) | B de 1,40 a 1,70 m según el tramo, × 0,40 | 1,6 s los dos muros |
| Muestrario, núcleo M2 | B de 0,75 a 0,85 m × 0,40; la puerta, 0,32 | |

La medianera dice lo que cuesta cada modo: con el reparto lineal la zapata pide 3,7 veces el vuelo del uniforme.

### 11.8 Hallazgos

- **MU4-1: con el sismo del programa, el muro tira de su zapata en alguna ventana de 1 m.** N y el sismo van con sus signos pésimos ventana a ventana. En el núcleo de la app, hasta 8 kN/m de tracción en 13 de 76 ventanas; en el muestrario de la app (Granada), hasta 67 kN/m en las esquinas del sótano y hasta 313 kN/m en el núcleo de 3 m. Al principio quedaba pendiente y sin propuesta; desde MU4-g (§11.11) vale la tracción que tapa el peso.
- **MU4-2:** antes de cortar la búsqueda con MU4-1 y de guardar lo combinado por ventana y canto, proponer el núcleo con sismo tardaba 15 min (una partición modo a modo por ventana, combinación y vuelo probado); ahora, 0,3 s.
- **MU4-3:** en los casos de la imperfección, la fuerza θ·P de los propios nudos de la base va directa al apoyo y no pasa por el corte del muro: el H del perfil queda un 0,6 % por debajo de la reacción. Sin corregir.
- **MU4-4:** el nudo de base de un pilar que arranca en un muro con base no es el del muro (los dos coartados, sin enlace): su reacción no estaba en el perfil del muro.

### 11.9 Decisiones de Claude (confirmadas por el usuario el 2026-12-22 (`decisiones-por-confirmar.md`))

- **MU4-a:** el dato, con un vuelo por lado y `lindero` (y no «centrada / medianera» con un ancho);
- **MU4-b:** con lindero, por defecto el reparto uniforme de MU-j; el lineal y las centradoras, a elegir;
- **MU4-c:** las centradoras de una corrida, en su dato, cada una con el trozo de muro hasta la mitad de la distancia a la siguiente; **la torsión con la que el par de ese trozo llega a la viga a lo largo del muro y de la zapata no se comprueba** (fila informativa con su valor);
- **MU4-d:** el forjado que hace de tirante y su unión con el muro no se comprueban (sólo se da la fuerza);
- **MU4-e:** un pilar que arranca en la base de un muro va en la corrida, repartido en 0,30 m, sin zapata propia y sin comprobar su punzonamiento;
- **MU4-f:** los vuelos propuestos, iguales a los dos lados sin lindero (no se propone una puntera distinta del talón aunque el momento tenga un sentido dominante), de 0,15 m como mínimo; sin armadura superior;
- **MU4-g, qué hacer cuando el muro tira en una ventana (MU4-1): decidida por el usuario el 2026-12-12, la (b),** admitir la tracción que tape el peso de la zapata y sus tierras, con el contacto comprobado con N + W (§11.11). Queda la (c) para la sombra: con sismo, el tramo entero como sólido rígido a lo largo (el muro es una viga de gran canto que reparte).

### 11.11 MU4-g hecha: el muro que tira de su zapata (2026-12-12)

- **Terreno** (fila `T<i>:levantamiento`, con GEO): γ·T ≤ 0,9·W, con T la tracción de la ventana, W el peso de la zapata y de sus tierras y γ = 1,8 (1,2 con sismo), los coeficientes de estabilidad del DB SE-C (tabla 2.1). Si N + W > 0, la presión, el vuelco y el deslizamiento se comprueban con N + W, como siempre.
- **Hormigón** (ELU): con el muro tirando no hay presión neta que arme la cara inferior; del lado seguro, cada vuelo cuelga del muro con su peso y sus tierras (×1,35) frente a fctd·h²/6. Y con poco axil, cuando la resultante de lo que da el muro sale de la zapata pero con su peso no, los vuelos se arman con la presión total, sin descontar el peso.
- **Lo que no se comprueba:** el anclaje de las esperas del muro en la zapata con esa tracción (fila informativa `T<i>:arranque-traccion`, con su valor).
- **Proponer:** el vuelo de cada tramo, por bisección en la rejilla de 5 cm (uno a uno si no es monótono: la excéntrica con reparto uniforme); un canto con el que la zapata ya no es rígida se descarta sin comprobarlo entero.
- **Validado:** dos casos nuevos en el oráculo (uno que el peso tapa y otro que no) y la referencia congelada, regenerada a sabiendas: sólo cambia `nucleo-sismo`.
- **Resultado:**
  - el núcleo de la app con sismo: B de 1,05 a 1,35 m × 0,40 (levantamiento 0,46–0,81), en 0,8 s; antes, sin propuesta;
  - el sótano del muestrario de la app (67 kN/m en las esquinas): cumple con 0,85 + 0,85 × 0,95 y B de hasta 3,80 m en dos tramos, en 15 s: **es lastre, no una zapata razonable**; la solución de verdad es la (c) o una cimentación común;
  - su núcleo de 3 m (313 kN/m): sin propuesta, y lo dice.
- **Resuelto el 2026-12-12 (§11.12; los vuelos colgando, con 1,0 en sismo):** los coeficientes 1,8 / 1,2 y 0,9, y los vuelos colgando con 1,35.

### 11.12 Decisiones del usuario del 2026-12-12 y lo hecho con ellas

**MU4-a…MU4-e, confirmadas** como estaban (la torsión hasta la centradora, antes de la sombra; el reparto de un pilar en el muro, mejora pendiente). Tres cambios:

- **MU4-f, la puntera distinta del talón.** Sin lindero se buscan las dos: los vuelos iguales y, desde ellos, llevando vuelo de un lado al otro mientras baje el mayor aprovechamiento del terreno y quitando de 5 en 5 cm del lado que lo admita. Se propone la asimétrica sólo si ahorra al menos un 5 % de hormigón (`AHORRO_ASIMETRICA`). El muro suelto con viento hacia un lado: 0,25 + 0,35 en vez de 0,35 + 0,35 (−10 %). **El sótano del muestrario: anchos de 1,00 a 1,20 m en vez de 1,40 a 1,70 (−29 %),** con 0,55–0,75 m hacia el interior y 0,15 hacia el terreno. Con viento o sismo en los dos sentidos sale la de vuelos iguales.
- **MU4-g, los coeficientes:** 1,8 y 1,2 con 0,9, confirmados; los vuelos que cuelgan, con 1,35 en situación persistente y **1,0 en la sísmica y la accidental**.
- **MU4-g, el tramo entero como sólido rígido** (sustituye al levantamiento ventana a ventana de §11.11). Una ventana en la que el muro tira no se comprueba sola: el muro reparte a lo largo como viga de gran canto. En los tramos con alguna ventana así, con GEO y con lo del tramo entero (`TramoCorrida.entero`: N, M a través, H y ML, el momento de N a lo largo respecto al centro del tramo; con el sismo, sus signos pésimos):
  - `T<i>:levantamiento`: γ·T ≤ 0,9·W si el tramo entero tira;
  - `T<i>:solido-vuelco`: 4·eL/L, con eL = ML/(N + W);
  - `T<i>:solido-presion`: (N + W)/((L − 2·eL)·(B − 2·eB)) ≤ σadm.

  Las ventanas con compresión se siguen comprobando una a una. Si el tramo entero tira, lo que cumple es lastre y sale el aviso `comprobacion/zapata-corrida-lastre`.
- **Validado:** cinco sólidos en el oráculo de Python (comprimidos con momento a lo largo, con y sin sismo; el tramo que tira, tapado y no) a 1e-9 y 1e-6; el 1,35/1,0; lo propuesto asimétrico cumple, con 5 cm menos en cualquiera de los dos lados no, y ahorra al menos el 5 % frente a los iguales. Referencia congelada regenerada a sabiendas (cambian el muro suelto, el muestrario y el núcleo con sismo).
- **Con el sismo del programa, ahora:**

  | Muro | Antes (lastre por ventana) | Ahora |
  |---|---|---|
  | Núcleo de la app | B 1,05–1,35 m × 0,40 | vuelos de 0,40 × 0,40 |
  | Sótano del muestrario de la app | B hasta 3,80 m × 0,95 | B de 1,80 a 2,80 m × 0,65, en 17 s |
  | Núcleo de 3 m del muestrario de la app | sin propuesta | cumple sólo como lastre (B hasta 7,45 m × 1,85), con el aviso |

- **MU4-5, lo que sigue siendo conservador:** en el sótano con sismo mandan ventanas con poco axil de compresión y el momento a través pésimo (N − A y M + A a la vez, que no son concomitantes): e = M/N grande y B − 2e pequeño. Sin sismo el mismo sótano pide de 1,00 a 1,20 m. Y un núcleo corto trabaja entero (sus tres tramos juntos), no tramo a tramo: le hace falta una cimentación común, que no está hecha.

### 11.13 El sótano con sismo y la zapata común de un núcleo (2026-12-13)

De los dos pendientes de §11.12, a petición del usuario.

**MU4-h, los pares concomitantes con el sismo.** Con el sismo del programa, cada ventana tomaba a la vez el axil mínimo (N − A_N) y el momento pésimo (M + A_M), que no son simultáneos. Ahora las combinaciones con sismo de una ventana (N, M) y de un tramo entero (N, M a lo largo) se prueban en los ocho vértices de un octógono: además de los cuatro del rectángulo recortados, la amplitud de a/A_a ± b/A_b, que sale de `q.sup.partir` como cualquier otra variable (nadie aplica factores a mano). Es exacto para dos variables con la misma regla de combinación de los modos y nunca da menos que la pareja real.

- **De paso, el tramo entero cuenta el cortante en el plano por el canto** (`TramoCorrida.entero`, de [N, M, H, ML] a [N, M, H, ML, HL]; el momento a lo largo en la cara inferior es ML + h·HL). Faltaba, del lado inseguro: en `nucleo-sismo`, el vuelco del tramo entero sube de 0,44–0,68 a 0,57–0,94 (sigue cumpliendo).
- **Lo medido en el sótano del muestrario de la app (M1, con sismo):** el octógono baja el vuelo que manda sólo 5 cm (de 0,80 a 0,75 m); la propuesta queda en B de 1,70 a 2,80 m × 0,65 (antes, de 1,80 a 2,80). **No era la concomitancia.** La amplitud sísmica del momento es pequeña (T3, GEO-SIS-37: M = −22 ± 3 kN·m/m); lo que manda es que junto a las esquinas el axil casi se anula con el sismo (63 ± 62 y 66 ± 38 kN/m) mientras el momento del empuje de tierras con la base empotrada (M ≈ −25 kN·m/m, H ≈ −46 kN/m) sigue entero: e = (M + h·H)/N se dispara. El tramo como sólido rígido pide lo mismo (1,0–1,2 m de vuelo), y repartir N a lo largo como sólido rígido en las ventanas se probó y no mejoraba (revertido).
- **Lo que de verdad lo bajaría es una decisión de modelo, por decidir por el usuario (MU4-i):** en un muro de sótano sujeto arriba por un forjado, el momento de la base es de compatibilidad (sale de suponer la base empotrada); con la zapata girando un poco, se va al muro y al forjado. Opciones: (a) dejarlo, del lado seguro; (b) en los muros sujetos por un forjado, comprobar la zapata con la base articulada (sin M; H sigue) y avisar de que el muro se arme con el vano biapoyado, que hoy no se calcula; (c) dar la base articulada en el modelo (`base` del muro), que ya se puede y es lo coherente. Recomendada: (c), con un aviso que lo sugiera cuando el sismo dobla el ancho.
- **MU4-i, decidida por el usuario el 2026-12-13: (c), la base articulada en el modelo, con un aviso.** El programa no cambia la base de nadie. Aviso `comprobacion/zapata-corrida-base-empotrada` cuando un muro con la base empotrada (lo de por defecto) y sujeto arriba por un forjado tiene una zapata sin lindero ni centradoras con la resultante a B/4 o más del centro en alguna ventana (su fila `T<i>:vuelco`, que con el forjado es informativa, ≥ 1: el momento de la base se come la mitad del ancho o más). **Medido:** el sótano del muestrario de la app con sismo, con `"base": "articulado"` en M1, de B = 1,70–2,80 m × 0,65 a 1,00–1,60 × 0,40, y sin el aviso; el muro se calcula y se arma entonces con su vano entre la zapata y el forjado. Sale también en el núcleo de la app (zapatas de 0,95–1,05 m). Prueba en `corridas.test.ts` (la medianera con empuje: empotrada avisa; articulada, no, y sale más estrecha). **El muestrario de la app, con la base de M1 articulada** (decisión del usuario; `scripts/ejemplos-app.ts`; `ejemplos/muestrario`, el de las pruebas, no se toca): valida, calcula y se revisa; sus zapatas corridas, 1,00–1,60 m × 0,40 sin el aviso; el muro cumple con lo propuesto con la misma parrilla (Ø10/250 vertical, Ø10/150 horizontal) y 11 refuerzos en vez de 17; la común de su núcleo pasa a 6,35 × 6,35 × 1,00 (las reacciones se mueven).

**La zapata común de un muro que encierra un recinto** (`armado.zapatasCorridas.<muro>.comun = { vuelo }`, con `h`, `inferior` y `superior`; `src/comprobaciones/corridaComun.ts`). Un núcleo corto trabaja entero: sus tramos, uno a uno, tiran de su zapata. La común es una losa rectangular bajo todo el muro: la envolvente de sus tramos según el primero, más el vuelo.

- **Terreno, como sólido rígido** con la resultante de todo el muro en el centro de la losa ([N, Qu, Qn, Hu, Hn] por caso base, de los `entero` de sus tramos; los momentos en la cara inferior, con h·H): levantamiento (γ·T ≤ 0,9·W), vuelco en las dos direcciones (4e/L), presión sobre el área equivalente (Lu − 2eu)·(Ln − 2en) y deslizamiento. Con sismo, los pares concomitantes de MU4-h.
- **Hormigón, con la presión de cálculo uniforme sobre el área equivalente:** el vuelo (rígido, biela y tirante; flexible, flexión y cortante), y entre los muros una franja biapoyada de la luz libre (q·l²/8 con la `superior`, o en masa con fctd si no la lleva; cortante a un canto útil), cuantías y separaciones. Una fila informativa (`comun:predimensionado`) dice que es un predimensionado.
- **Se propone sola** si el muro tiene 3 tramos o más que encierran un recinto de hasta 4 m de luz libre (`LUZ_COMUN_PROPUESTA`: un núcleo; más allá es una losa de cimentación, que va en el modelo), sin lindero, centradoras, reparto ni tramos escritos, cuando tramo a tramo no hay propuesta o el tramo trabaja como sólido rígido y la común gasta menos hormigón. Aviso `comprobacion/zapata-comun-propuesta`. Escrita a mano se comprueba con cualquier luz.
- **Resultado:** el núcleo de 3 m del muestrario de la app (M2, con sismo), de lastre de hasta 7,45 m × 1,85 a una losa de 5,95 × 5,95 × 1,10 (vuelo 1,35; inf. Ø20/200, sup. Ø16/300), que cumple, en 7 s. El núcleo en U de 3 × 3 × 9 m con viento (`nucleoU`), 4,65 × 4,65 × 0,95.
- **Validación:** el oráculo de Python (`oraculo_corrida.py`, cinco casos de común: gravedad, viento, sismo, flexible y que tira; geometría, resultante y filas a 1e-6 y 1 %), el núcleo en U en `corridas.test.ts` (la resultante en el centro es la suma de las reacciones del muro; tramo a tramo con medio metro de vuelo vuelca; la propuesta cumple y, escrita, da las mismas filas) y la referencia congelada (`nucleo-comun`, nuevo; `nucleo-sismo`, regenerado a sabiendas por MU4-h y HL; los otros seis, idénticos).
- **Decisiones de Claude, confirmadas por el usuario el 2026-12-22 (`decisiones-por-confirmar.md`) (MU4-j):** la presión uniforme sobre el área equivalente para el hormigón; la franja biapoyada q·l²/8 entre muros (sin placa en dos direcciones); sólo rectangular y según el primer tramo; los 4 m; que se proponga sola. **No se comprueba:** el punzonamiento ni la losa como placa (para eso, la losa de cimentación del modelo), ni el anclaje de las esperas.

### 11.10 Queda

La app (dibujo, ficha y Comprobación · Zapatas) y el informe (MU5, hecho el 2026-12-21: §13); el recubrimiento contra el terreno; la armadura superior; el punzonamiento de un pilar en el muro; la zapata corrida bajo dos muros que se cruzan (hoy cada uno la suya, solapadas en la esquina); la sombra (MU6).

> **La corrida en el cálculo (ZT2, 2026-12-21).** Con `armado.cimentacionEnCalculo`, el muro va sobre su zapata en el modelo y el `reparto` de §11.3 no actúa: `comprobaciones.md` §8.49.

## 12. Los coeficientes de la capacidad estructural: DB SE, no el γE = 1,6 del DB SE-C (2026-12-21)

Decidido por el usuario el 2026-12-21. El módulo de muros de contención de Concreta pasó el 2026-12-20 a mayorar los esfuerzos con γE = 1,6 (1,8 con control de ejecución reducido; commits `2124e51e`, `0ada7b1e` y `5ff571b9` de Concreta). Aquí no se cambia.

- **El DB SE-C admite los dos formatos.** §2.4.1(4): la capacidad estructural de la cimentación «puede realizarse con el formato general de acciones y coeficientes de seguridad incluidos en el DB-SE» o con el del propio DB SE-C. Su tabla 2.1 da γE = 1,6 en «Capacidad estructural» (nota 5: 1,8 con control reducido), y §6.3.3.3(4) dice que los esfuerzos de un muro, calculados con los valores representativos de las acciones, se mayoran con ese γE. Pero §6.3.3.3(1) manda el cálculo de las secciones a «lo especificado para la verificación de la capacidad estructural de la cimentación en el capítulo 2», donde está la opción del DB SE.
- **Aquí, el DB SE.** El muro es una pieza del edificio: recibe las cargas de forjados y pilares, que van con sus γ en las mismas combinaciones que el empuje (una permanente, 1,35 o 0,70). Mayorar sólo el muro por 1,6 mezclaría los dos formatos, y el 1,6 aplicado al axil que le llega del edificio puede favorecer la flexocompresión. En Concreta el muro va solo, con valores representativos: allí γE es el formato natural.
- **El terreno** (hundimiento, deslizamiento y vuelco de zapatas, corridas y combinadas) sigue con los coeficientes del DB SE-C (tabla 2.1; con sismo, los de la extraordinaria, R5).
- **Dónde se dice:** el informe de `fem revisar` (sección «Comprobaciones del armado») y la skill. Vale también para las zapatas y las vigas de cimentación.

## 13. MU5 hecho: los muros y las zapatas corridas en la app y en el informe (2026-12-21)

El cálculo y lo que dan `fem comprobar` y `fem armar` no cambian: la app da lo mismo con otra forma.

- **El worker** (`src/visor/comprobaciones.ts`): «muros» es un tipo más de Comprobación (`TIPOS_COMPROBACION`, antes de las zapatas: la propuesta de toda la obra arma el muro y luego su corrida, con su arranque). Su ficha lleva todas las filas de `comprobarMuros`, el armado y el alzado desarrollado del muro (largo, alto, tramos, plantas y huecos, de `alzadoMuro`). Las zapatas corridas son filas de «Zapatas» (clave `ZK:<muro>`, id de selección `<muro>/ZK`), con las de `comprobarZapatas`; cambiar el armado de un muro vuelve a comprobar su corrida (el arranque), y cambiar una corrida con centradoras, los pilares interiores. La planta, el alzado y el 3D de Comprobación pintan cada muro y cada corrida del color de su aprovechamiento.
- **La app, Comprobación:** la pestaña «Muros» (tabla, «Proponer», banco de armado) con el croquis del muro (`CroquisMuro`: el alzado desarrollado con las barras de una cara, sus huecos, plantas y refuerzos, y la sección de 1 m con las dos parrillas, la horizontal por fuera, MU3-a) y su formulario (las cuatro parrillas, β, las horquillas, las barras de cada refuerzo y de cada dintel con armado propio; los rectángulos de los refuerzos, del modelo). La corrida, en «Zapatas», con su croquis (`CroquisCorrida`: la planta de sus tramos o la común, y la sección del primer tramo con el muro, el lindero y la parrilla) y su formulario (vuelos, canto, los de cada tramo, la parrilla; el lindero, el reparto, las centradoras, el hormigón y las tierras, de Modelo).
- **La app, Modelo:** la herramienta «Zapata corrida» (`src/editor/dibujo/zapataCorrida.ts`): un clic en un muro, en la planta donde arranca; de medianera, el lindero es la cara del clic; una ventana, una centrada en cada muro; las medidas, si la plantilla las da, y si no, las propone Comprobación (dibujada con unos vuelos provisionales). La corrida se dibuja en la planta (con su rótulo), en el alzado (lo que el plano corta de cada tramo) y en el 3D sólido; tiene su grupo en el navegador, su ficha en Propiedades (`FichaCorrida`: lindero, reparto, vuelos, canto o el vuelo de la común, hormigón, tierras, «Quitar») y Supr.
- **El informe de `fem revisar`:** los grupos «Muros» y «Zapatas corridas» en «Comprobaciones del armado».
- **De una pieza** (a petición del usuario: se hormigona entera y en cada esquina los tramos se unen a 90°): la planta, el alzado, el 3D, el croquis del banco y la vista previa de la herramienta dibujan la zapata corrida con un solo contorno (`plantaCorrida`, `src/editor/zapatasCorridas.ts`): los bordes de cada lado, paralelos al eje del tramo con su vuelo, hasta que se cortan con los del tramo siguiente (con el mismo ancho, por la bisectriz); en línea, un escalón si cambia el vuelo; a más de 120°, achaflanada por fuera; un muro cerrado, con el contorno de fuera y el de dentro. Antes, un rectángulo por tramo, con la muesca en la esquina de fuera y el solape en la de dentro. En el 3D, las caras de arriba y de abajo van por trozos (a inglete) y las de los lados, sólo por el contorno. Pruebas: la L a 90°, la medianera con vuelos distintos por tramo, el muro cerrado y el quiebro agudo (el área de los trozos es la del contorno; en la L con el mismo vuelo a los dos lados, el largo de los ejes por el ancho) y el volumen del sólido.
- **Las comprobaciones siguen tramo a tramo** (cada uno, su rectángulo con el largo del eje: MU4). Con el mismo vuelo a los dos lados del muro, el área es la de la pieza; con un lindero, en cada esquina se cuenta de más o de menos v·B (el cuadrado de dentro lo cuentan los dos tramos y el de fuera, ninguno): en la esquina de una medianera, el cuadrado de dentro va en las dos ventanas de la esquina. No se ha tocado.
- **Validación:** `src/visor/murosComprobacion.test.ts` (con la medianera de MU4: la propuesta es la de `fem armar`; las tablas y las fichas, las de `comprobarMuros` y `comprobarZapatas` fila a fila; la caché; el formulario de vuelta al proyecto; la planta, el alzado y el 3D de Comprobación; el informe), `src/editor/zapatasCorridas.test.ts` (la herramienta, el contorno con el lindero, la planta, el alzado y el sólido de Modelo), `app/src/test/murosComprobacion.test.tsx` (la pestaña Muros y la corrida en Zapatas en el DOM) y el banco de Chrome `validacion/mu5/chrome.ts` con el núcleo de los ejemplos de la app (criterio 6, `out_chrome.txt`): al entrar en Comprobación, guardado, el proyecto es el de `datosArmar` en Node byte a byte, con el armado del muro y su corrida; las tablas de Muros y Zapatas (13 filas, la corrida entre ellas), las de Node; los bancos del muro (118 filas) y de la corrida (43), los de Node; sin tareas largas. La propuesta de toda la obra, en 18–23 s (información). El de co6 sigue en verde, con la pestaña Muros vacía en la vivienda.
- **De paso:** elegir una zapata, combinada o viga de cimentación en el alzado de Modelo ya funciona (la escena de elegir no llevaba las zapatas).
- **Queda:** comprobar la esquina de una corrida de medianera como una pieza (hecho: §14); el despiece de la corrida y del muro barra a barra (hecho: §16); los rectángulos de los refuerzos del muro, con el ratón en su alzado; la corrida de dos muros que se tocan (hecho: §15, salvo los que se cruzan); la sombra (MU6).

## 14. La esquina de la zapata corrida, como una pieza (2026-12-21)

De lo que dejó MU5 (§13). Las ventanas de 1 m de MU4 miran cada tramo como un rectángulo de su ancho hasta el vértice del eje. En un quiebro eso no es la zapata: del lado de dentro los rectángulos de los dos tramos se solapan (el cuadrado de la esquina lo cuentan los dos) y del de fuera falta lo que los une. Con el mismo vuelo a los dos lados el área total coincide, pero no en su sitio. En la esquina de dos medianeras, con todo el vuelo dentro, las ventanas de la esquina contaban hasta v·B de apoyo que no existe: en el oráculo, la ventana da 96 kPa y la esquina de verdad 121 (+26 %), del lado inseguro.

- **El bloque de la esquina** (`src/comprobaciones/esquinasCorrida.ts`): en cada quiebro (también el que cierra un muro cerrado; dos tramos en línea no, porque ahí los rectángulos son la zapata), la zapata de verdad, de una pieza y unida a inglete. Es la del dibujo: `plantaCorrida` pasa del editor a `src/comprobaciones/plantaCorrida.ts`, con sus juntas (`plantaCorridaDetalle`).
  - **Qué trozo entra:** el de cada tramo que cubren las ventanas que llegan a la junta, es decir, a lo que el inglete se aparta del vértice a lo largo de cada eje.
  - **Qué carga lleva:** lo que dan esos trozos de muro, por rebanadas de 0,25 m (N, M a través, H y el cortante en el plano); lo que añaden sus centradoras; y el peso de la zapata y de las tierras de cada lado, con el área de cada vuelo.
- **El terreno, de una pieza:** fila `T<a>-T<c>:presion`.
  - Uniforme sobre su área si algún tramo va con reparto uniforme o con centradoras.
  - Si no, sobre su área equivalente: la parte de la zapata simétrica respecto al punto de paso de la carga, A' = P ∩ (2p − P). En un rectángulo es (B − 2eB)·(L − 2eL), la del DB SE-C 4.3.1.3.
  - Con el sismo, los pares de N con cada momento que pueden darse a la vez (el octógono de MU4-h), con el otro momento con sus dos signos (`DemandasCorrida.bloques`).
- **Las ventanas que llegan a la junta** ya no dan su presión: la da el bloque. Su vuelco, su deslizamiento y el hormigón siguen por metro.
- **Al proponer:** si la esquina no cumple, crece el más estrecho de sus dos tramos.

**Validación:**

- **El oráculo de Python** (`oraculo_corrida.py`, cuatro esquinas a 90°): dos medianeras con reparto uniforme, una girando a la izquierda y otra a la derecha, y dos sin lindero con momentos y fuerzas en cada brazo. Calcula la zapata como unión de dos rectángulos y el área equivalente por inclusión-exclusión de rectángulos, sin el recorte de polígonos del programa. Los brazos, el área y la presión casan a 1e-8.
- **El área equivalente de un rectángulo** partido en dos piezas, frente a (B − 2eB)·(L − 2eL).
- **Un modelo calculado** (`medianeraEsquina`): dos medianeras en L con una losa y 300 kN en el vértice. La esquina manda, sus ventanas no se miran solas, y con 5 cm menos de vuelo la esquina no cumple y las ventanas sí.
- **La referencia congelada de MU4,** con dos modelos nuevos (`medianera-esquina`, con reparto uniforme y lineal), regenerada a sabiendas (`validacion/mu/out_cambiosEsquina.txt`).

**Lo que cambia en la referencia:**

| Modelo | Antes | Ahora |
|---|---|---|
| Muestrario, sótano M1 (cerrado, 4 esquinas) | 0,60 + 0,15 × 0,40 | lo mismo; las esquinas, de 0,59 a 0,84 |
| Muestrario, núcleo M2 (en U) | 0,30 + 0,30 × 0,40, con un tramo distinto; ese tramo corto, a 0,94 | 0,35 + 0,30 × 0,40 en los tres; las esquinas, 0,96 y 0,98 |
| Núcleo de la app con sismo (cerrado) | 0,40 + 0,40 × 0,40 | 0,75 dentro + 0,40 fuera × 0,40; las esquinas, de 0,78 a 0,91 |
| Muro suelto, medianeras rectas, núcleo en U con zapata común | — | igual |

**Lo que hay que saber:**

- **Con una carga concentrada en el vértice, la esquina da menos que la ventana de antes.** En la medianera con 300 kN y la misma zapata, la ventana de la esquina daba 192 kPa y la esquina da 156. La ventana cargaba el vértice entero en 1 m del tramo más estrecho; el bloque lo reparte en la L, como sólido rígido. Con reparto lineal, el área equivalente cuenta que la carga queda hacia el vértice.
- **El núcleo cerrado con sismo pide más vuelo dentro.** Con el mismo vuelo a los dos lados, el área de la esquina es la de las ventanas, pero el axil del sismo se concentra en las esquinas del núcleo. El bloque cuenta su excentricidad a lo largo de cada brazo, que las ventanas de 1 m no ven.
- **Los brazos llegan hasta las ventanas que la junta alcanza:** con un vuelo grande son más largos (2,25 m en la medianera con 1,15 m de vuelo). En ese trozo la zapata es un sólido rígido, como el tramo entero de MU4-g.
- **Al proponer,** la bisección de cada tramo pone su vuelo a todos los tramos, también al del otro lado de la esquina. Así un tramo puede salir algo mayor de lo que pediría con el vuelo final de su vecino: en la medianera con 300 kN, 0,40 m en vez de 0,35.

**No se ha tocado:**

- el tramo entero como sólido rígido (MU4-g), que sigue con el rectángulo del tramo;
- el hormigón de la esquina, que va por metro (el vuelo de dentro, apoyado en dos muros, trabaja menos que la ménsula de 1 m que se comprueba);
- la zapata común, que no tiene esquinas.

**Decisiones de Claude, confirmadas por el usuario el 2026-12-21:**

- **MU5-a:** los brazos del bloque, hasta las ventanas que alcanza la junta, y no un largo fijo.
- **MU5-b:** el área equivalente de una zapata que no es un rectángulo, como la parte simétrica respecto a la carga.
- **MU5-c:** lo demás de esas ventanas (vuelco, deslizamiento, hormigón), por metro como antes.

## 15. La junta de las zapatas corridas de dos muros (2026-12-21)

De lo que dejó MU5 (§13). Decisión del usuario: la junta de dos muros, «como la esquina» (§14). Hasta ahora cada muro llevaba su corrida sin saber de los demás: en una L dibujada con dos muros, o en una T, las dos zapatas se pisaban en el dibujo y cada una se comprobaba como si la otra no estuviera.

- **Las juntas** (`src/comprobaciones/juntasMuros.ts`): entre los muros de una planta que llevan corrida, por sus ejes, con una holgura de la mitad del espesor del mayor.
  - **Esquina:** un extremo de cada muro en el mismo sitio, a menos de 120° (una L). Se unen a inglete, como un quiebro del mismo muro: las dos zapatas acaban en la recta que pasa por los cortes de sus bordes.
  - **Te:** el extremo de un muro en el eje del otro, que sigue (también dibujado hasta su cara). La zapata del que llega acaba en el borde de la del que pasa, del lado por el que llega.
  - **Otro:** dos muros que se cruzan, uno que llega a un quiebro del otro y dos que se doblan más de 120°. No se comprueban como una pieza: queda pendiente en los dos muros, que no cumplen.
  - Dos muros en línea, o separados, no tienen junta.
- **El dibujo:** la planta, el alzado, el 3D, el croquis de Comprobación y la vista previa de la herramienta cortan cada zapata en sus juntas (`cortesCorridas`, `contornoCorrida(w, z, cortes)`): de una pieza con la del otro y sin pisarse. Sin la zapata del otro, o con una zapata común, no se corta.
- **El bloque de la junta** (`bloqueJunta`): de cada muro, el trozo de su zapata que cubren sus ventanas que alcanzan la junta. En una te, del que pasa, el que cubren sus ventanas frente a la zapata del que llega. Cada trozo, con su canto, sus tierras y sus centradoras.
- **El terreno, de una pieza:** como la esquina (`terrenoBloque`, común a las dos): uniforme si algún tramo no va con reparto lineal; si no, sobre el área equivalente. Fila `T<k>-<otro muro>:presion` en los dos muros, con el mismo valor. Los dos cantos pueden ser distintos.
- **Las ventanas del que llega que alcanzan la junta** ya no dan su presión: la da el bloque. **Las del que pasa, sí:** su zapata es suya, y el bloque le añade la del otro.
- **Al proponer:** cada muro se propone con la zapata del otro, la del proyecto o la ya propuesta. Después, hasta tres vueltas: se vuelve a proponer el muro cuya junta no cumple, o no se pudo mirar porque el otro aún no tenía zapata. Al final todos se comprueban con las zapatas de los demás como quedan.

**Validación:**

- **El oráculo de Python** (`oraculo_corrida.py`, tres tes): centrada, con momentos, cortantes y tierras distintas a cada lado, y con reparto uniforme. Calcula el bloque como dos rectángulos que no se solapan y el área equivalente por inclusión-exclusión. Los brazos, el área y la presión casan a 1e-8, y los dos muros dan la misma.
- **La esquina de dos muros** da lo mismo que la de un muro en L, frente a las cuatro esquinas del oráculo de §14.
- **La geometría** (`juntasMuros.test.ts`):
  - la L girada y con vuelos distintos: las dos zapatas no se pisan y suman la del muro en L;
  - el segundo muro dibujado al revés;
  - la T por los dos lados, y con el extremo dentro del espesor del otro;
  - el cruce, el quiebro y el ángulo agudo, como «otro»;
  - dos muros en línea o separados, sin junta;
  - un rectángulo de cuatro muros: cuatro esquinas, como el muro cerrado de una pieza.
- **Modelos calculados** (`medianeraDosMuros`, `medianeraEnT`):
  - la medianera en L dibujada con dos muros da en su junta lo mismo que la esquina del muro en L, a 1e-9, y lo mismo en las ventanas de fuera;
  - con 300 kN en el vértice, la propuesta hace cumplir la junta en los dos muros, y con 5 cm menos de vuelo no cumple;
  - en la T, la misma fila en los dos muros; sin la zapata del otro, no hay junta;
  - dos muros que se cruzan, pendientes los dos.
- **El dibujo:** la L de dos muros, en la planta y en el sólido, como la de un muro (`zapatasCorridas.test.ts`); la planta de las fichas del worker, la del editor (`murosComprobacion.test.ts`).
- **La referencia congelada de MU4 no cambia:** ninguno de sus modelos tiene muros que se toquen.

**Lo que hay que saber:**

- **Con dos muros, la propuesta se reparte de otra forma que en un muro en L.** El primer muro se propone sin la zapata del otro, así que sale con la que basta sola; el segundo crece hasta que la junta cumple. En la medianera con 300 kN en el vértice y reparto uniforme, 0,30 × 0,40 y 1,15 × 0,80, frente a 0,40 × 0,80 en los dos tramos del muro en L. Con reparto lineal, 1,80 × 0,90 y 2,15 × 1,10, frente a 1,90 × 0,95.
- **Sólo se juntan los muros de una misma planta,** cada uno en la cota de su base.
- **Dos zapatas que se pisan sin que sus muros se toquen** (dos muros paralelos muy cerca) no se detectan.

**No se ha tocado:** el hormigón de la junta, por metro, como en la esquina; la junta con una zapata común; el tramo entero como sólido rígido (MU4-g).

**Decisiones de Claude, confirmadas por el usuario el 2026-12-21:**

- **MU5-d:** las juntas que no son esquina ni te (el cruce, el quiebro, más de 120°) quedan pendientes, y los dos muros no cumplen.
- **MU5-e:** en una te, las ventanas del muro que pasa siguen dando su presión, y el bloque añade la zapata del que llega.
- **MU5-f:** la propuesta de dos muros con junta, en ese orden y con hasta tres vueltas.

## 16. El despiece barra a barra del muro y de su zapata corrida (2026-12-21)

De lo que dejó MU5 (§13). El banco de armado de un muro y el de su zapata corrida tienen, bajo el croquis, el cuadro de despiece: cada posición con su forma acotada en cm, su diámetro, cuántas, su largo y su total, y el acero por diámetro. Sigue a lo que se escribe en el formulario, sin aplicarlo, y resalta las posiciones del grupo que tiene el foco. El cálculo y lo que se comprueba no cambian: el despiece sólo coloca lo que dice el armado.

- **Puro** (`src/comprobaciones/despieceMuros.ts`): `despieceMuro(geometría, armado, datos)` y `despieceCorrida(geometriaCorrida(base, armado), armado, datos)`. La geometría (el alzado desarrollado con sus plantas, huecos y quiebros; las juntas con otros muros; el canto de la corrida que tenga debajo) y los anclajes (`computeAnchorage` del módulo de vigas, con la adherencia de cada barra) los prepara el worker (`src/visor/datosDespiece.ts`) y van en la ficha. Los vuelos y el canto de la corrida salen del armado que se escribe.
- **La app** (`app/src/editor/CuadroDespiece.tsx`): la tabla, con la forma de cada barra dibujada (el tramo más largo en horizontal, las patillas hacia arriba y cada tramo con su medida), y los avisos debajo. Para las esperas del muro, la ficha del muro se pide también con el armado de las zapatas corridas, que no cambia lo que se comprueba.

**Las reglas de obra (MU5-g)** están en la cabecera de `despieceMuros.ts`. En resumen:

- **Muro.** Verticales por cara y planta, hasta la planta de encima más su solape (α6·lb, como en los pilares); la última, a la cabeza con patilla; cortadas en los huecos con patilla. Esperas desde la parrilla de la zapata corrida, con patilla si su anclaje no cabe recto. Horizontales por filas, de punta a punta: en un extremo libre, al recubrimiento; en una junta, hasta la cara de fuera del otro muro; en un hueco, a su borde; dobladas en los quiebros (la de dentro, más corta); empalmadas por encima de 12 m. Refuerzos con su anclaje más allá del rectángulo; dinteles con armado propio, del hueco más su anclaje, con sus cercos; horquillas por los m² netos.
- **Corrida.** Transversal de borde a borde, con patilla hacia arriba si su anclaje no cabe desde la cara del muro (como en la comprobación). Longitudinal por tramos, cruzada en quiebros y juntas hasta el borde de fuera de la otra zapata, empalmada por encima de 12 m. En la común, la parrilla inferior en las dos direcciones y la superior con ganchos.
- Anclajes, patillas y solapes, al alza a 5 cm; el largo de cada barra, al cm. Una forma y la misma vuelta o al revés son la misma posición.

**Validación:**

- `despieceMuros.test.ts`, con cuentas a mano: un muro recto de 6 × 3 m (31 verticales de 3,12 m, sus esperas y 16 filas de horizontales), dos plantas sin zapata, un muro de 20 m en dos piezas, la L, la junta con otro muro, la puerta (verticales cortadas, esperas sólo fuera de ella), el núcleo cerrado, refuerzos, dinteles y horquillas, y la corrida recta, de medianera (con patilla), en L y común.
- `src/visor/murosComprobacion.test.ts`: las fichas del worker llevan la geometría de su despiece; con la corrida, las esperas bajan a su parrilla, y sin ella no hay esperas y se dice; la medición suma sus posiciones; la transversal de la corrida es del ancho de la zapata y se multiplica al cerrar su separación.
- `app/src/test/murosComprobacion.test.tsx`: el cuadro, bajo el croquis del muro y de la corrida, sigue a lo que se escribe.
- A mano en la app con el núcleo de los ejemplos: 29 posiciones y 978 kg en el muro (esperas, verticales y horizontales en U por el núcleo cerrado, refuerzos y el dintel con sus cercos), y la corrida en sus cuatro tramos, 316 kg.

**No está:** el despiece en `fem` (sólo en la app), horquillas en U en lugar de patillas en los extremos libres y en los bordes de los huecos (como se arman muchas veces), la zapata corrida de un muro que no tiene parrilla escrita (sin ella no hay despiece, y se dice), y los planos.

**Decisiones de Claude, confirmadas por el usuario el 2026-12-21 (MU5-g):** las reglas de arriba; en particular, el solape de las verticales y de las horizontales con α6 = 1,5 (el de los pilares), las patillas de 10 Ø en las puntas, las esperas una por vertical, las horizontales hasta la cara de fuera del otro muro en una junta y las piezas de 12 m.

## 17. El despiece de los muros, por tramos y con números (2026-12-24)

De la prueba de uso: el despiece de §16 daba las barras de todo el muro en una lista, y ni en la app ni en los planos se sabía a qué zona iba cada una. El cálculo, las comprobaciones y lo propuesto no cambian; sí el acero del despiece, porque cambia cómo se arman las esquinas.

- **Cada barra tiene su sitio** (`sitios` en `PosicionDespiece`): dónde está en el alzado y de qué cara es. Las horquillas, repartidas por todo el muro, no lo llevan. `alzadoDespiece.ts` reparte las barras por tramos y coloca los números (`posicionesTramo`, `colocarMarcas`).

**Desde el 2026-12-25** (`planos.md` §16), esto es opcional: en la app va plegado y en los planos, en láminas aparte si se pide. Lo que se ve primero es el armado, con sus flechas de reparto.

- **La app** (`app/src/editor/DespieceMuro.tsx`): se elige el tramo y la cara; el alzado dibuja sus barras con su número, y la tabla de debajo da las de ese tramo, con dónde van. Elegir una fila la resalta en el dibujo, y al revés. La lista de todo el muro queda plegada.
- **Las láminas** (`src/planos/muros.ts`): cada alzado lleva una barra de cada posición con su número, y debajo el despiece de ese tramo. Con más de 22 posiciones, un alzado por cara. Un muro que no cabe a 1:50 va a 1:75 o a 1:100.
- **Los nombres de las caras** (`carasMuro.ts`): «de tierras» si recibe un empuje; «interior» y «exterior» en un muro cerrado, en un núcleo en U o si sólo hay forjado a un lado; si no, izquierda y derecha. Sólo son nombres: `armado.muros` sigue con izquierda y derecha.

**Las esquinas (cambia MU5-g; decidido por el usuario).** En un quiebro de 30° o más, y en la esquina de dos muros, las horizontales ya no se doblan:

- las de la cara de fuera acaban rectas y se solapan con una pieza en L, con un solape por lado;
- las de la cara de dentro cruzan hasta la cara de fuera del otro tramo y se anclan con patilla;
- la pieza se cuenta en el tramo que llega a la esquina. Si un hueco no deja sitio a su lado, acaba ahí con patilla y hace de barra.

El núcleo de los ejemplos pasa de 978 a 1 044 kg.

**Validación:** `alzadoDespiece.test.ts` (los sitios, el reparto y las esquinas, con cuentas a mano), `despieceMuros.test.ts` con la regla nueva y `sueltas.test.ts`: en los ejemplos, los metros de cada diámetro que suman los alzados de las láminas son los del despiece. Miradas las láminas del núcleo, las viviendas, el muestrario y un núcleo de siete plantas.

**Queda:** en la esquina de dos muros, la pieza lleva el diámetro y la separación del primero; los extremos libres y los bordes de los huecos siguen con patilla y no con horquilla en U.

**Las patillas de las esperas, cruzadas** (decisión del usuario, 2026-12-24; `cruzaEspera`): cada una pasa por debajo del muro hacia el lado de la otra cara, una por encima de la otra. Con empuje de tierras, la tracción de la espera se equilibra así con la compresión de la zapata. Si no cabe antes del borde (un lindero pegado al muro), va hacia su lado. No cambian su largo, el acero ni las comprobaciones.

**Los refuerzos, dichos en el dibujo** (de la prueba de uso, 2026-12-24: «eso de R4, R5 no se sabe a qué corresponde»): cada recuadro a trazos lleva su número y lo que es («14: refuerzo Ø10c/15, cara interior»), dentro o pegado a él; el despiece dice de dónde a dónde va, a lo largo y a lo alto; y una nota, por qué está. La barra que asoma de otro tramo dice de cuál. En la app, lo mismo bajo el alzado.

## 18. Un refuerzo que coge dos franjas (2026-12-26)

De los ejemplos (`ejemplos.md` §4): un muro corto que tira con el sismo se armaba y luego salía «agota la tracción».

- **El fallo, de la comprobación (MU3):** las estaciones se agrupaban por qué refuerzos las tocan, sin mirar cuánto. Un refuerzo puesto en el ancho de su franja se redondea a 5 cm hacia fuera y toca también la de al lado, por 1–4 cm. Las dos caían en el mismo grupo y se comprobaban con el acero de la primera: la que lo tiene entero, con casi nada; o la que casi no lo tiene, con él entero, **que es el lado inseguro.**
- **Ahora** la sección se distingue también por su acero (`claveSeccion`). Sigue habiendo una fila por juego de refuerzos, la de su peor sección. Las referencias congeladas de MU3 y MU4 no cambian.
- **Al proponer,** una estación a la que ninguna barra le arregla todo (por ejemplo, no cumple a cortante) se quedaba con la barra de sus vecinas. Lleva ya la que arregla lo que tiene arreglo, y el motivo dice qué queda.

**Validación:** `muros.test.ts`, con dos pruebas que fallan con el código de antes, y el muro real de los ejemplos: con el mismo armado, de cinco filas que fallan a ninguna.
