# Fase PL: los planos y los documentos de la obra (plan, 2026-12-23; PL1 hecho el mismo día, §8)

Pedido por el usuario: tras Comprobación, una pestaña más de la que salgan los planos (replanteo, armado inferior, superior y de refuerzo, pórticos, cuadro de pilares y demás) y la memoria, «rápidamente convertible a DXF o a PDF». El objetivo es el de cualquier programa de estructuras: que todos los planos de la obra salgan de aquí.

**Veredicto.** Los datos están casi todos y son los comprobados. Falta lo que hay entre un dibujo de pantalla y un plano: la escala, el papel, las capas, las plumas, el reparto en láminas y dos escritores (DXF y PDF). Lo que más trabajo da no es escribir el DXF, sino **colocar**: que los rótulos no se pisen, que los pórticos se repartan y que una planta grande se parta bien.

## 1. De qué se parte

### 1.1 Cómo son hoy los planos del estudio

He mirado cuatro entregas de estructura de 2025. El camino es siempre el mismo: el programa de cálculo da un DWG en bruto y se rehace a mano en la lámina del estudio. El juego de una vivienda de cuatro plantas son unas 23 láminas A2 a 1:50:

| Láminas | Qué llevan |
|---|---|
| Cuadro de pilares y placas de anclaje | una columna por grupo de pilares iguales («P4=P7=P9»), una fila por planta, con la sección armada, el cerco suelto con su largo y la tabla de cercos por intervalos |
| Replanteo, una por planta (también la cimentación) | pilares y ejes acotados, ábacos, casetones, vigas con su sección y su número de pórtico, desniveles, huecos, armadura base, cercos de nervios y punzonamiento |
| Refuerzos, **cuatro por planta** | inferiores y superiores, longitudinales y transversales: cada barra con «1Ø16 L=330», su patilla y sus cotas |
| Pórticos, una por planta | todos los de la planta a 1:50: barras sacadas a su fila, solapes, cercos por tramos y una sección por vano |
| Muros, escaleras y detalles | alzados, y los detalles tipo del estudio |

**Todas llevan al pie la misma franja:** materiales según el Código Estructural, longitudes de anclaje y de solape, cargas de cada planta, viento y sismo, coeficientes, y el cajetín.

### 1.2 Lo que ya sabe el programa

| Plano | De dónde sale | Qué falta |
|---|---|---|
| Replanteo | `fondoModelo`, `ejes.ts`, `nerviosLosa`, `casetonesLosa`, zapatas y vigas de cimentación | cotas de los pilares a sus ejes; número de pórtico |
| Refuerzos de losas | `refuerzosDibujados`, `nerviosDeRefuerzo`, `cotasRefuerzo`, los cercos | **el largo total, la patilla en el borde y el solape de las de más de 12 m** |
| Pórticos | `porticosDe`, `despiecePortico`, `alzadoVano`, `seccionVigaArmada` | su número por planta y agrupar los iguales |
| Cuadro de pilares | `cuadroPilares.ts` (otra sesión lo está haciendo hoy: filas, columnas, grupos y solape) | **el largo de las barras, las esperas y el desarrollo del cerco** |
| Muros y zapatas corridas | `despieceMuro`, `despieceCorrida`, con la forma de cada barra | sólo dibujarlo a escala |
| Zapatas aisladas y combinadas, vigas de cimentación | su armado y su geometría; las vigas, con su despiece | **el despiece de las zapatas** |
| Acero y madera | las plantas y los alzados del modelo, con sus perfiles | uniones: no se calculan |
| Cuadros generales | materiales, acciones, emplazamiento y pesos | clase de árido, consistencia, control y cemento |

### 1.3 Lo que sirve de Concreta

`src/lib/dxf` y `src/lib/materiales`, escritos por el usuario (unas 7 800 líneas). Se copia citando el origen, como el resto.

- **Se aprovecha:**
  - el cuadro de materiales entero (`lib/materiales`: tablas del Código Estructural, recubrimientos, anclajes);
  - las convenciones medidas sobre el plano del estudio: notación «Ø16c/20», alturas de letra, tablas, marcos y notas (`lienzo.ts`);
  - el dibujo de una sección de viga con su cerco y sus ganchos (`vigas.ts`), y la sección tipo y la tabla de zapatas (`zapatas.ts`);
  - las reglas de texto del DXF (`texto.ts`, `entidades.ts`) y el escritor de PDF que ya usa (jsPDF).
- **No sirve tal cual:**
  - `escribir.ts` da un R12: sin láminas, y sin γ ni ≤ en los textos;
  - los cuadros meten entidades en una plantilla, todas en el espacio modelo y sin escala de papel;
  - el cuadro de vigas da una sección por viga y aquí hacen falta los pórticos enteros.
- **Las plantillas del estudio** (encepados, muros, criterio de vigas) no se suben: este repositorio es público. Se cargan desde el disco (§3.5).

## 2. Lo medido antes de decidir

`validacion/pl/medir.ts` (`out_medir.txt`), con el armado que propone el programa:

| Obra | Planta a 1:50 | Pórticos | Láminas de pórticos a 1:50 | Pilares |
|---|---|---|---|---|
| Vivienda (23 × 16 m) | A1; en A2, a 1:75 | 17 | 2 A2 | 23 en 5 grupos |
| Viviendas pareadas (16 × 10 m) | A2 | 28, 10 distintos | 3 A2 | 15 en 2 grupos |
| Edificio de 7 plantas (54 × 35 m) | en ninguno; A1 a 1:100 | 196, 122 distintos | 30 A1, y 56 no caben a lo ancho | 80 en 24 grupos |
| Cine (51 × 54 m) | en ninguno; A1 a 1:150 | 240, 217 distintos | 15 A1, y 16 no caben a lo ancho | 144 en 100 grupos |

- **PL-1: una planta grande hay que partirla.** El cine no cabe entero en un A1 a 1:100, y a 1:150 no se leen los refuerzos. Hace falta partir en zonas por ejes, con un plano guía.
- **PL-2: un pórtico largo, también.** En el edificio, 182 de 196 pasan de 25 m. Se parten por un apoyo, con su línea de corte y la barra que sigue en los dos trozos. En el cine, el mayor mide 114 m, más que la planta: hay que mirar por qué antes de PL2 (será una viga que da la vuelta con quiebros), y partir también en los quiebros.
- **PL-3: agrupar los iguales ahorra mucho:** de 28 pórticos a 10 en las pareadas, y de 196 a 122 en el edificio. En el cine, casi nada: ni sus pórticos ni sus pilares se repiten.
- **PL-4: la franja de cuadros cuesta papel.** Llevarla en todas las láminas baja la vivienda de 1:100 a 1:150 en A3. En A2 y A1 no cambia la escala.
- **PL-5: el DXF con láminas se puede escribir entero desde aquí** (`pruebaDxf.ts`). Una prueba con capas, estilos, la geometría en metros y dos láminas con su ventana a 1:50 y 1:100 pasa la revisión de ezdxf sin errores ni arreglos, conserva «3Ø16 γs ≤ 1,15» y la lee nuestro propio lector. (En ZWCAD se abrió y se trazó en PL1, §8.)
- **PL-6: el PDF no es un problema de tiempo.** Con jsPDF, 60 000 líneas y 3 000 textos en un A2 son 0,9 s y 1,7 MB, con los textos vectoriales.

## 3. Cómo se propone

### 3.1 La pestaña: «Documentos»

Detrás de Comprobación. A la izquierda, el juego de láminas en orden; en el centro, la lámina elegida, tal como va a salir; a la derecha, lo que se puede cambiar de ella. Arriba, «Descargar» (PDF, DXF o las dos cosas; la lámina o todo el juego).

- **El juego viene hecho.** Al entrar ya están las láminas que tocan, con el formato y la escala elegidos por el programa. Nadie empieza con una hoja en blanco.
- **Se corrige sobre el dibujo:** mover un pórtico, una vista o un cuadro, pasarlo a otra lámina, cambiar la escala, quitar una lámina o añadirla. Los rótulos se mueven uno a uno.
- **Lo movido se conserva al recalcular** si la pieza sigue existiendo; lo demás se vuelve a colocar solo.
- Tres apartados: **Planos**, **Mediciones** y **Memoria**.

### 3.2 La cadena

```
armado y modelo → dibujo (m, con su escala) → lámina (mm de papel) → DXF | PDF | pantalla
```

- **Un solo dibujo para las tres salidas** (`src/planos/`, puro). La pantalla enseña lo mismo que el PDF, primitiva a primitiva; no hay un «modo plano» aparte de lo que se descarga.
- **No se reutilizan las escenas de la app** (`Escena`): sus textos van en píxeles y no tienen capa. Sí la geometría de la que salen.
- **Cada primitiva lleva su capa**, y la capa, su color, su pluma y su tipo de línea.
- **Los planos no calculan nada.** Un largo, un número de barras o una separación salen del despiece que ya usa Comprobación. Donde falta (§1.2, en negrita), se añade allí con su prueba, no en el plano.

### 3.3 El DXF

- **Versión 2018, en metros y a tamaño real en el espacio modelo,** con una presentación por lámina y su ventana a escala: como la plantilla A3 del estudio.
- **Dos maneras de sacarlo:** las láminas montadas, o sólo los dibujos sueltos, para pegarlos en una lámina propia.
- **Acotaciones de verdad** (entidades `DIMENSION`, editables), no líneas sueltas; las barras, polilíneas; los símbolos que se repiten, bloques.
- **Un DWG no se escribe:** ZWCAD y AutoCAD abren el DXF y lo guardan como DWG.

### 3.4 Lo que no puede pasar

- **Una lámina no sale como definitiva si algo de lo que dibuja no está armado, no cumple, está sin comprobar o es de un cálculo anterior.** Sale con «BORRADOR» cruzado y la pestaña dice qué falta. No hay forma de quitarlo sin arreglarlo o sin que el usuario lo acepte pieza a pieza.
- **Nada se omite en silencio.** Un rótulo que no cabe sale con una línea de referencia; si aun así no hay sitio, la lámina lo avisa.

### 3.5 El formato y el cajetín

- **De serie, un formato neutro** (A3, A2, A1 y A0) con los datos de la obra y del técnico.
- **El propio:** se carga un DXF o DWG con el cajetín y sus atributos (`PROYECTO1`, `PLANO1`, `NUMERO`, `ESCALA`…), como el del estudio. Se guarda en el navegador para todas las obras y no va en el proyecto ni en el repositorio.
- **Las capas, a la tabla de plumas de cada uno.** De serie, la de `ESTUDIO.ctb` (rojo 0,10 mm, amarillo 0,20, verde 0,30, cian 0,05, azul 0,40, blanco 0,13).
- **Los detalles tipo** entran igual: láminas propias que se añaden al juego. El programa no se inventa detalles constructivos que no comprueba.

## 4. Los tramos

El orden va por lo que antes sirve en una obra. Cada tramo acaba en láminas que se pueden entregar.

| Tramo | Qué | Tamaño |
|---|---|---|
| **PL1** | La base: `src/planos/` (dibujo, lámina, capas), los dos escritores, el formato neutro y la pestaña con la lista, la vista y la descarga. **La primera lámina: el replanteo de cada planta.** También `fem planos` | grande |
| **PL2** | **Los pórticos:** numerados por planta, agrupados si son iguales, partidos si no caben y repartidos en láminas | medio |
| **PL3** | **El armado de los forjados:** inferior y superior, en cada dirección, con el largo, la patilla y el solape de cada refuerzo; base, cercos y punzonamiento | grande |
| **PL4** | **El cuadro de pilares** (con sus barras, esperas y cercos) y **la cimentación** (planta, cuadro de zapatas, corridas, vigas y muros) | grande |
| **PL5** | Los cuadros generales (materiales, anclajes, acciones), el cajetín propio, las láminas de detalles y el ajuste a mano con memoria | medio |
| **PL6** | **Mediciones:** el despiece de toda la obra por diámetro, hormigón y encofrado, en tabla, Excel y BC3 | medio |
| **PL7** | **La memoria de cálculo:** normas, materiales, acciones, combinaciones, método, desplazamientos, sismo, comprobaciones por pieza y el listado completo como anexo. En Word y en PDF | grande; con su propio plan |
| **PL8** | Acero y madera: plantas de cubierta, alzados y tabla de perfiles, sin uniones | medio |

**Encepados:** hay otra sesión con su plan. Sus planos entran en PL4 si ya existen.

## 5. Cuándo se da por bueno

1. **El plano dice lo comprobado.** Cada barra del armado sale una vez y sólo una en el juego, y el acero sumado desde los planos es el del despiece, kilo a kilo.
2. **La escala es la que dice.** En el PDF y en el DXF, la distancia entre dos pilares es la del modelo a 1e-6 m, y la cota escrita es ésa.
3. **DXF:** sin errores en ezdxf, y las mismas entidades leídas con nuestro lector. **Abierto y trazado en ZWCAD** con `ESTUDIO.ctb`, una vez por tramo.
4. **PDF y DXF son el mismo plano:** las mismas líneas y textos, en el mismo sitio.
5. **Se lee:** ningún texto de menos de 1,8 mm en papel, ninguno pisado, nada fuera del marco.
6. **Con obras de verdad:** la vivienda, el edificio de 7 plantas y el cine (éste, sólo en local).
7. **Sin tareas largas en Chrome,** y el mismo fichero cada vez que se saca con los mismos datos.
8. **La puerta de uso, del usuario:** montar con esto el juego de una obra suya y contar qué ha tenido que retocar a mano.

## 6. Decisiones

**Las que cambian el trabajo (aceptadas por el usuario el 2026-12-23, al decir «Empieza PL1»):**

- **PL-a, el formato por defecto.** Se propone A2 a 1:50 y, si la planta no cabe, A1 a 1:50 y luego a 1:100; si tampoco, partida en zonas. Es lo que entrega hoy.
- **PL-b, los refuerzos de un forjado.** Se propone cuatro láminas por planta, como hoy. Con pocos refuerzos (caben sin pisarse), dos: inferior y superior.
- **PL-c, los cuadros generales.** Se propone en su propia lámina, la primera, y en las demás sólo lo de esa lámina (hormigón, acero, recubrimiento y armadura base). La alternativa es la franja entera en todas, como hoy: cuesta papel (PL-4).
- **PL-d, el periodo de validación.** Los cálculos de este programa todavía no se usan en obra (regla 7). Se propone que las láminas lleven esa nota al pie hasta que el usuario levante la regla.

**Las que se dan por buenas si no dices otra cosa:**

- PL-e: la pestaña se llama «Documentos».
- PL-f: los pórticos se numeran por planta: primero los horizontales, de arriba abajo; luego los verticales, de izquierda a derecha.
- PL-g: las cotas, en metros en planta y en centímetros en las secciones y las barras, como en los planos de hoy.
- PL-h: la armadura base no se dibuja barra a barra; va en su nota («no detallada en plano») y se cuenta en la medición.
- PL-i: ~~jsPDF (MIT) para el PDF~~; los dos escritores, propios (PL1-1).
- PL-j: lo que se mueve a mano se guarda en el proyecto (`planos`), fuera de la huella.

## 7. Riesgos

- **La colocación de los rótulos** es lo que separa un plano que se entrega de uno que hay que rehacer. Una planta reticular con refuerzos en todos los nervios es el peor caso, y es la del estudio: PL3 empieza por ella.
- **Las patillas y los solapes de las losas no existen hoy.** Son reglas de obra nuevas, y el plano las hace visibles: pedirán tu confirmación.
- **ZWCAD puede rechazar lo que ezdxf acepta.** Por eso se abre allí en PL1, antes de escribir más planos.
- **Otras sesiones tocan los mismos ficheros** (cuadro de pilares, encepados, cubiertas). PL1 va en una carpeta nueva y no choca con ellas.

## 8. PL1, hecho (2026-12-23)

La pestaña «Documentos» con el replanteo de cada planta, en DXF y en PDF, y `fem planos` (también en el MCP y en la skill). El cálculo y las comprobaciones no cambian; `planos` va fuera de la huella.

### 8.1 Qué hay

- **`src/planos/`** (puro):
  - `dibujo.ts`: las primitivas, las capas y el paso a papel (`enPapel`), del que salen la pantalla y el PDF;
  - `replanteo.ts`: el dibujo de una planta. `rotulos.ts`: dónde cabe cada rótulo;
  - `formato.ts`: las hojas, los cuadros y el cajetín. `juego.ts`: el formato, la escala, las zonas y la lista de láminas;
  - `dxf.ts`, `pdf.ts` y `svg.ts`: los escritores. `estado.ts`: por qué una lámina es un borrador;
  - `datos.ts`: lo que guarda el proyecto en `planos` (cajetín, formato, escala y tabla de plumas), con la operación `planos` del editor.
- **La lámina de replanteo:** pilares (los que siguen, acaban o cambian), muros, vigas con su sección, forjados, ábacos, casetones, huecos, zapatas y vigas de cimentación; los ejes con sus cotas, lo que cada pilar se separa de su eje y el cuadro de coordenadas; los datos de la planta, los símbolos que usa y sus notas.
- **La pestaña:** la lista con lo que es borrador, la lámina (rueda, arrastrar y doble clic), la descarga de una o de todas, la hoja y el cajetín. Se entra sin calcular: entonces todo sale como borrador. No se descarga nada hasta saber si lo es.
- **El worker:** `planos` (la lista y el dibujo de la que se mira), `planos-estado` (una tarea, con las comprobaciones que ya tenga hechas) y `planos-fichero`.

### 8.2 Los criterios

| Criterio | Cómo |
|---|---|
| 2. La escala es la que dice | Los centros de los pilares del DXF, a 1e-6 m del modelo en los ocho ejemplos; los del PDF, a 2 µm de papel (su redondeo). Cada cota dice lo que mide |
| 3. DXF | ezdxf, sin errores ni arreglos (`validacion/pl/auditar.py`); lo lee nuestro lector; **ZWCAD lo abre, lo guarda en DWG y lo traza** (`zwcad.ps1`) |
| 4. PDF y DXF, el mismo plano | El trazado de ZWCAD frente a nuestro PDF: las mismas palabras, a menos de 0,4 mm |
| 5. Se lee | Ningún texto pisado ni fuera de la hoja en los ocho ejemplos. En el cine, seis rótulos por revisar, con su aviso |
| 6. Obras de verdad | La vivienda (A1 a 1:50), el edificio de 7 plantas (A1 a 1:100, 8 láminas) y el cine (sólo en local: 6 plantas en 12 láminas) |
| 7. El mismo fichero cada vez | Los mismos bytes en la app y en la CLI. De los bancos de Chrome se ha pasado i1, sin tareas largas; **ninguno recorre todavía Documentos** |
| 8. La puerta de uso | **Pendiente del usuario** |

Tiempos en Bun, como información: el juego del cine, 1,2 s; su DXF, 0,3 s (8,4 MB); su PDF, 0,5 s (0,8 MB). Los ejemplos, menos de 0,8 s.

### 8.3 Hallazgos

- **PL1-1: el PDF, con escritor propio.** jsPDF trae muchas dependencias y no da capas ni una letra incrustada por glifos con el ancho exacto. El propio (con fflate, MIT) lleva las capas, el índice de láminas y Arimo, que mide lo mismo que Arial: así un texto ocupa lo mismo en el PDF que en el CAD.
- **PL1-2: el nombre de la hoja lleva el formato** («ISO_full_bleed_A2…»). Sin él, ZWCAD trazaba en otra.
- **PL1-3: con el edificio de 7 plantas, la lámina sale antes que el cálculo** (el dibujo va con la lista). Pasar a otra mientras calcula espera a que acabe, y lo dice.

### 8.4 Lo que no hace

- Una planta en tres o más zonas en una dirección: la de en medio no lleva las burbujas de los ejes que la cruzan.
- Los vértices intermedios del contorno de una losa no se acotan, y un pilar girado sólo va en el cuadro de coordenadas.
- Las losas inclinadas y las rampas se dibujan en planta sin su pendiente ni sus cotas.
- Los encepados de micropilotes (PL4): la lámina avisa de cuáles faltan.
- El cajetín propio, mover los rótulos a mano y aceptar un borrador pieza a pieza (PL5).

## 9. PL2, hecho (2026-12-23)

Los pórticos de vigas de hormigón armados, a 1:50, detrás de los replanteos. El cálculo, las comprobaciones y el despiece no cambian: el plano dibuja las barras de `despiecePortico`, las mismas de Comprobación.

### 9.1 Qué hay

- **El alzado** (`porticos.ts`): la viga con sus apoyos y sus cercos; las barras sacadas a su fila, con «2Ø16 L=330», lo que pasan del eje del apoyo y sus patillas; los cercos contados; las luces libres y entre ejes; y la letra de la sección de cada vano. Las secciones, a 1:20 y sin repetir, en la columna de los cuadros.
- **Se numeran por planta** (PL-f), y el número va en el replanteo, en un recuadro delante del nombre de cada una de sus vigas, con un cuadro que dice en qué lámina está. (Primero iba suelto donde empieza el pórtico, y no se sabía de qué viga era.)
- **Los iguales se dibujan una vez,** también entre plantas, con «= Pórtico 6 de Planta 1: P11 – P12…». Iguales es todo al centímetro menos los nombres; no cuenta por qué lado se empiezan los cercos.
- **El que no cabe se parte** por el eje de un apoyo. La barra que pasa el corte va entera en una parte y, a trazos y entre paréntesis, en la otra: ninguna se cuenta dos veces.
- **El reparto** (`laminasPorticos.ts`): en el orden de su número, en el primer hueco de su planta. Una planta empieza hoja salvo que quepa entera en lo que sobra de la anterior.
- **Con el modelo calculado:** sin él no hay láminas de pórticos, y se dice. Una lámina es un borrador sólo por las vigas que lleva, también las de los iguales.

**De la primera revisión del usuario, en el replanteo de un reticular:**

- **Bovedillas sueltas** (`casetonesLosa`): un casetón que se queda en obra son tres bovedillas (o las de la ficha, si el relleno va por piezas). Donde no cabe entero, junto a una viga, un hueco o un ábaco, van las que caben, en la dirección en que caben más; uno recuperable no se parte. También se ve así en Comprobación · Losas. Es sólo dibujo: el peso y la rigidez no cambian.
- **El ábaco no lleva contorno:** es donde faltan los casetones, y así lo dice la leyenda.

### 9.2 Los criterios

| Criterio | Cómo |
|---|---|
| 1. El plano dice lo que se ha comprobado | Sumadas las barras y los cercos de los rótulos, las del despiece una a una, y su acero a menos del 0,5 % (el redondeo del largo), también en un pórtico partido (`porticos.test.ts`) |
| 2. La escala es la que dice | Cada cota, a menos de medio centímetro de lo que mide |
| 3 y 4. DXF y PDF | ezdxf sin errores ni arreglos en los ejemplos, el edificio y el cine; el trazado de ZWCAD, las mismas palabras que el PDF a 0,33 mm como mucho |
| 5. Se lee | Ningún texto pisado ni ventana encima de otra en cuatro ejemplos con un armado que lo llena todo (refuerzos, tres zonas de cercos y piel) |
| 6. Obras de verdad | El edificio de 7 plantas (560 vigas): 36 láminas de pórticos en A1. El cine (sólo en local): 10, con un pórtico de 114 m en cuatro partes |
| 7. El mismo fichero cada vez | Los mismos bytes. **Ningún banco de Chrome recorre todavía Documentos** |
| 8. La puerta de uso | **Pendiente del usuario** |

### 9.3 Hallazgos

- **PL2-1: una viga que va por dentro de un muro, a lo largo de él, no lo tiene por apoyo.** `Consultas.viga` sólo cuenta los muros que la cruzan, así que en el núcleo de los ejemplos cuatro vigas salen con vanos de 12 y 18 m que en obra no existen. El plano lo avisa. Es de antes y también está en Comprobación: **para el usuario.**
- **PL2-2: en el cine hay dos vigas de 52 m con un solo vano,** porque cruzan otras vigas y ésas tampoco cuentan como apoyo en medio. No caben en la hoja: no se dibujan y se avisa.
- **PL2-3: una viga que dobla una esquina** se dibuja estirada, con la marca «cambia de dirección» y un aviso: el despiece da sus barras rectas por el quiebro.

### 9.4 Lo que no hace

- Las vigas de acero y de madera, las viguetas y las barras no llevan alzado, y las vigas de cimentación van con PL4.
- Las inferiores de más de 12 m no se solapan (es del despiece): se avisa.
- El desnivel, la inclinación y la posición peraltada de una viga no se ven en su alzado.
- Mover un pórtico de sitio o de hoja (PL5).

## 10. PL3, hecho (2026-12-23)

Las láminas del armado de los forjados, entre los replanteos y los pórticos. El cálculo, las comprobaciones y lo que propone el programa no cambian.

### 10.1 Qué hay

- **`src/comprobaciones/despieceLosas.ts`** (puro): las barras de cada refuerzo de una losa, una a una. En cada nervio o a cada separación, de dónde a dónde va, sus patillas, su largo y los kilos. Reglas PL3-a…PL3-f (§10.3).
- **`src/planos/forjados.ts`:** el dibujo.
  - El fondo es el replanteo de la planta sin las cotas de sus piezas, con los casetones, los ejes y los nombres de los pilares (`replanteo(…, encima)`).
  - **Por nervio, una barra en cada nervio que se arma;** a una separación, una barra y el ancho en que se reparten. El rótulo: «3 nervios: 1Ø12 L=330», «6Ø12c/20 L=240».
  - Junto a cada barra, en cm, lo que pasa a cada lado de los ejes que cruza o lo que le falta hasta ellos.
  - La patilla se dibuja abatida; su medida va en un cuadro por diámetro y, si es otra, en su rótulo.
  - Los cercos de los nervios, uno a uno, con su rótulo. En una zona maciza, sus ramas. Los perímetros de punzonamiento, a su distancia de la cara del pilar o de su placa, sólo donde hay losa.
- **`src/planos/laminasForjados.ts`:** qué láminas salen. Cada cara, en una si son 12 refuerzos o menos y sus rótulos caben sin pisarse; si no, una por dirección (PL-b). Los cercos y el punzonamiento, en la suya. En cada una, la armadura base, los símbolos, las patillas, el acero de los refuerzos por diámetro y las notas.
- **El replanteo** dice en qué lámina está el armado de su planta, o que sólo lleva la armadura base.
- **«BORRADOR»** sólo si no vale lo que esa lámina dibuja (`claveLosa`, `clavePunzonamiento`).
- La app (apartado «Forjados»), `fem planos`, el MCP y la skill. El punzonamiento sale sólo con el modelo calculado.

### 10.2 Los criterios

| Criterio | Cómo |
|---|---|
| 1. El plano dice lo que se ha comprobado | Las barras de los rótulos, las del despiece, y su acero a menos del 0,5 %; cada barra de nervio, dibujada de punta a punta; tantas marcas de cerco como dice su rótulo (`forjados.test.ts`, en cuatro ejemplos). El despiece, contra cuentas a mano (`despieceLosas.test.ts`) |
| 3 y 4. DXF y PDF | ezdxf sin errores ni arreglos en tres ejemplos y el cine; el trazado de ZWCAD del muestrario, las mismas palabras que el PDF a 0,36 mm (el «BORRADOR» cruzado, a 3,4) |
| 5. Se lee | Ningún texto pisado donde el programa no avisa de ello |
| 6. Obras de verdad | El edificio de 7 plantas (losas de 54 × 35 m): 21 láminas de forjados en A1 a 1:100, ningún rótulo pisado. El cine (sólo en local): 30, con cinco rótulos pisados, que se avisan |
| 7. El mismo fichero cada vez | Los mismos bytes. Montar el juego entero: 2,4 s en el edificio y 4,2 en el cine (antes, 0,7 y 1,3). **Los bancos de Chrome no se han pasado** |
| 8. La puerta de uso | **Pendiente del usuario** |

### 10.3 Decisiones, de Claude, por confirmar por el usuario

- **PL3-a: en un borde, la barra llega hasta el recubrimiento y dobla.** La patilla es lo que le falta a lo recto desde la cara del apoyo hasta 0,7·lb, y 10 Ø como mínimo (la regla de las vigas, CO6-h). Una punta a menos de 15 cm de la cara de la viga de borde entra en ella.
- **PL3-b: si la losa sigue al otro lado,** recta hasta anclarse (lb) desde la cara del apoyo.
- **PL3-c: en un borde sin viga ni muro,** las superiores doblan 10 Ø y las inferiores van rectas.
- **PL3-d: las barras de un refuerzo que doblan a menos de 20 cm unas de otras** (en el pilar y en su viga) se cortan iguales: la punta de la que menos entra y la patilla de la que más pide.
- **PL3-f: un hueco corta la barra,** y el trozo que queda mide 1 m como mínimo.
- **PL3-e: más de 12 m,** en piezas iguales con solape de 1,5·lb.

### 10.4 Hallazgos

- **PL3-1: las Ø20 y Ø25 superiores que acaban en un borde no caben ancladas en un forjado de 30 o 40 cm:** piden una patilla de 40 a 45 cm y cabe una de 30 o 35. Sale en el muestrario y en el cine, y el plano lo avisa. La comprobación no lo mira: **para el usuario,** al proponer habría que preferir más barras de menos diámetro en los bordes.

### 10.5 Lo que no hace

- Los forjados de viguetas no llevan plano: el programa no calcula su armado (se avisa).
- La armadura base no se despieza ni entra en el acero de la lámina (PL-h, PL6).
- Una barra que pasa de un faldón a otro no lleva su doblez: lo dice una nota.
- Si la planta va en dos zonas, cada armadura va en las dos, aunque en una no haya barras.
