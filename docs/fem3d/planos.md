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
- **El propio:** se carga un DXF con el cajetín y sus atributos (`PROYECTO1`, `PLANO1`, `NUMERO`, `ESCALA`…), como el del estudio. Se guarda en el navegador para todas las obras y no va en el proyecto ni en el repositorio.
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
| **PL8** | Acero y madera: alzados por el eje que se elija (**hechos**, §18), plantas de cubierta (**hechas**, §22) y tabla de perfiles (**hecha**, §23), sin uniones | medio |

**Encepados:** sus planos van en PL4 (§13).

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
- Aceptar un borrador pieza a pieza.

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

- Las vigas de acero y de madera, las viguetas y las barras no llevan alzado, y las vigas de cimentación van en la lámina de la cimentación (§13).
- Las inferiores de más de 12 m no se solapan (es del despiece): se avisa.
- El desnivel, la inclinación y la posición peraltada de una viga no se ven en su alzado.
- Mover un pórtico de sitio o de hoja (PL5).

### 9.5 Las vigas inclinadas (2026-12-24, de una pregunta del usuario)

Bajo un faldón o con una rampa, un pórtico va en el largo real de la viga, y un pilar de 30 salía acotado con 31,8.

- **Un pilar se acota con lo que mide en planta;** las luces y las barras, a lo largo de la viga. Lo dice una nota bajo el título, con la pendiente.
- **Donde cambia de pendiente** se señala, y una nota avisa de que las barras que pasan se doblan con ella.
- **Corregido** (`porticosDe`, también en Comprobación): dos vigas seguidas se sumaban con su largo en planta, y las barras de un faldón dibujado por vanos caían descolocadas. `Portico.pendientes` y `ApoyoPortico.ancho` son nuevos.

## 10. PL3, hecho (2026-12-23)

Las láminas del armado de los forjados, entre los replanteos y los pórticos. El cálculo, las comprobaciones y lo que propone el programa no cambian.

### 10.1 Qué hay

- **`src/comprobaciones/despieceLosas.ts`** (puro): las barras de cada refuerzo de una losa, una a una. En cada nervio o a cada separación, de dónde a dónde va, sus patillas, su largo y los kilos. Reglas PL3-a…PL3-f (§10.3).
- **`src/planos/forjados.ts`:** el dibujo.
  - El fondo es el replanteo de la planta sin las cotas de sus piezas, con los casetones, los ejes y los nombres de los pilares (`replanteo(…, encima)`).
  - **Por nervio, una barra en cada nervio que se arma;** a una separación, una barra y el ancho en que se reparten. El rótulo: «3 nervios: 1Ø12 L=330», «6Ø12c/20 L=240».
  - **Cada barra lleva su línea de cota** (de una prueba de uso: con las cifras sueltas no se sabía de qué barra eran), con sus referencias en las puntas: lo que pasa a cada lado de los ejes que cruza o lo que le falta hasta ellos, en cm. En el DXF es una cota de verdad.
  - La barra que se dibuja de un refuerzo va fuera del pilar, y la línea de reparto, por una punta: lejos del pilar y de las cotas.
  - La patilla se dibuja abatida; su medida va en un cuadro por diámetro y, si es otra, en su rótulo.
  - Los cercos de los nervios, uno a uno, con su rótulo. En una zona maciza, sus ramas. Los perímetros de punzonamiento, a su distancia de la cara del pilar o de su placa, sólo donde hay losa.
- **`src/planos/laminasForjados.ts`:** qué láminas salen. Cada cara, en una si son 12 refuerzos o menos, los de X no se cruzan con los de Y y sus rótulos caben sin pisarse; si no, una por dirección (PL-b). Sobre un pilar siempre se cruzan, así que las superiores casi siempre van en dos. Los cercos y el punzonamiento, en la suya. En cada una, la armadura base, los símbolos, las patillas, el acero de los refuerzos por diámetro y las notas.
- **Los forjados inclinados se ven inclinados** (a petición del usuario), en el replanteo y en las láminas de armado: una flecha hacia donde suben, con la pendiente, y la cota de su cara superior en los lados de arriba y de abajo. En los cuadros, la pendiente y las dos cotas. Vale también para las rampas, los graderíos y los paños de viguetas; las cubiertas de barras (faldones) van en su lámina (§22).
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

### 10.3 Decisiones, de Claude, confirmadas por el usuario el 2026-12-23

- **PL3-a: en un borde, la barra llega hasta el recubrimiento y dobla.** La patilla es lo que le falta a lo recto desde la cara del apoyo hasta 0,7·lb, y 10 Ø como mínimo (la regla de las vigas, CO6-h). Una punta a menos de 15 cm de la cara de la viga de borde entra en ella.
- **PL3-b: si la losa sigue al otro lado,** recta hasta anclarse (lb) desde la cara del apoyo.
- **PL3-c: en un borde sin viga ni muro,** las superiores doblan 10 Ø y las inferiores van rectas.
- **PL3-d: las barras de un refuerzo que doblan a menos de 20 cm unas de otras** (en el pilar y en su viga) se cortan iguales: la punta de la que menos entra y la patilla de la que más pide.
- **PL3-f: un hueco corta la barra,** y el trozo que queda mide 1 m como mínimo.
- **PL3-e: más de 12 m,** en piezas iguales con solape de 1,5·lb.

### 10.4 Hallazgos

- **PL3-1: las Ø20 y Ø25 superiores que acaban en un borde no caben ancladas en un forjado de 30 o 40 cm:** piden una patilla de 40 a 45 cm y cabe una de 30 o 35. Sale en el muestrario y en el cine, y el plano lo avisa. La comprobación no lo mira: **para el usuario,** al proponer habría que preferir más barras de menos diámetro en los bordes.

### 10.5 Lo que no hace

- Los forjados de viguetas y de chapa no llevaban plano: desde el 2026-12-25, el suyo (§19).
- La armadura base no se despieza ni entra en el acero de la lámina (PL-h, PL6).
- Una barra que pasa de un faldón a otro no lleva su doblez: lo dice una nota.
- Si la planta va en dos zonas, cada armadura va en las dos, aunque en una no haya barras.

## 11. Ideas del usuario, por decidir (2026-12-23 y 2026-12-24)

Las ha planteado el usuario, con la de editar desde el plano (§12, hecha). Las dos primeras no están empezadas; se deciden con él antes.

- **Notas encima del plano.** Textos, recuadros, flechas y zonas sombreadas, puestos con el ratón o por la IA (`fem` y el MCP).
  - Se guardan en `planos`, aparte del dibujo, así que siguen ahí al rehacer la lámina. Salen en el PDF y en el DXF, en su propia capa.
  - Por decidir: si van pegadas a un punto de la obra o a una pieza, para seguirla si se mueve (con §12, cada línea ya dice de qué pieza sale), y qué se hace con una nota cuya pieza se borra.
  - El sitio natural es PL5, con el ajuste a mano.
- **Alzados por el eje que se elija** (hechos el 2026-12-25, §18)**.** Para el acero, la madera y las naves (PL8), donde los pórticos no se dibujan como los de hormigón: perfiles, sin despiece de barras.
  - Se elige un eje de replanteo o se marca una línea en planta, también en diagonal, y sale el alzado de lo que hay en ese plano, con sus perfiles y sus cotas.
  - Los alzados elegidos se guardan en `planos`, y cada uno es una lámina. Se parte del alzado que ya dibuja la app.
- **Un banco de detalles constructivos, precargado en el programa** (2026-12-24; la primera tanda, hecha el mismo día, §15). Detalles genéricos que vienen de serie, como en otros programas de estructuras: según lo que haya en la obra se ponen en los planos, o se eligen de la lista. Concreta los «detalles tipo» de §3.5 y las láminas de detalles de PL5.
  - **De dónde salen.** El usuario tiene un DWG de recursos con un banco ya ordenado, con un centenar de rótulos en siete familias: escaleras, cimentación directa, cimentación profunda, contención, forjados (con las reformas aparte), pilares de hormigón y piscinas. El resto del fichero son láminas de obras terminadas. Es la fuente para elegirlos y redibujarlos; el programa no lo carga.
  - **Cómo se propone:**
    - cada detalle se dibuja una vez con las primitivas de `src/planos/`, así que sale igual en pantalla, PDF y DXF, con las capas, las plumas y la letra de los demás planos;
    - **genérico:** sin medidas ni materiales de una obra («según cuadro de pilares», «longitud de solape»). Lo que en el DWG lleva un número propio de una obra se quita o se toma de la obra (el canto, el hormigón, el solape);
    - lleva su nombre, su familia, su escala y **cuándo toca**. Las condiciones salen de lo que el modelo ya sabe;
    - **los que tocan salen solos en el juego** (decidido por el usuario el 2026-12-24), con su motivo, y se quitan con un clic; los demás se añaden de la lista. El proyecto guarda sólo lo que el usuario quita o añade, así que si la obra cambia, los detalles la siguen;
    - se reparten en láminas de detalles con lo que ya coloca los pórticos y las zapatas.
  - **La primera tanda,** aceptada por el usuario:

    | Familia | Detalle | Cuándo toca |
    |---|---|---|
    | Pilares | arranque, tramo intermedio y coronación, interior y de fachada; doblado de cercos | hay pilares de hormigón |
    | Pilares | arranque en un muro; pilar semiembebido en un muro | un pilar arranca en un muro o va dentro de él |
    | Reticular | sección tipo, armaduras en los nervios, borde del forjado | hay un reticular |
    | Reticular | ábaco central, de borde y de esquina; cercos de los nervios a la salida del ábaco | hay de cada uno |
    | Losa maciza | sección tipo y borde | hay una losa maciza |
    | Forjados | hueco en una losa y en un reticular | hay huecos |
    | Forjados | salto de cota menor y mayor que el canto; paso de reticular a losa maciza | hay desniveles o dos forjados que se tocan |
    | Vigas | desnivel por arriba y por abajo; cambio de canto; hueco en una viga | según las vigas (el hueco, a mano) |
    | Cimentación | zapata de borde e interior con sus vigas; centradora; zapatas a distinto nivel; losa de arriostramiento; foso de ascensor | según la cimentación (los tres últimos, a mano) |
    | Cimentación | conexión del micropilote con el encepado | hay encepados |
    | Muros | encuentro en esquina y en te; junta entre el alzado y el cimiento | hay muros |
    | Acero | placa de anclaje y pernos; pilar de acero sobre un muro | hay pilares de acero |
    | Escaleras | arranque, entrega, rellano y sección de la losa | con una escalera en el modelo (ES3) |

    Las piscinas y las reformas, en otra tanda.
  - **Lo que no puede pasar:**
    - que un detalle contradiga lo calculado o el Código Estructural: cada uno se repasa con la norma antes de entrar (el DWG cita todavía la EHE-08 en parte), y donde el programa ya dibuja la pieza con sus datos (zapatas, encepados, pórticos, pilares, muros), el detalle sólo enseña lo que ese plano no dice;
    - que entre un dibujo de otro. El repositorio es público, y lo precargado también: sólo valen los que son del usuario o los que se dibujen de nuevo, nunca los copiados de la biblioteca de un programa o de un fabricante.
  - **Por decidir con el usuario:** si más adelante se admiten también los propios de cada despacho.
  - **Su sitio:** PL5, sin esperar al cajetín propio: no necesita leer ningún DWG. Lo largo es dibujarlos y repasarlos, unos cuarenta.

## 12. Editar desde el plano, hecho (2026-12-23)

En Documentos, un clic en lo dibujado lo cambia en la obra, y la lámina se vuelve a hacer. **Nunca se cambia el dibujo suelto:** el plano y la comprobación salen siempre del mismo armado.

### 12.1 Qué hay

- **De qué sale cada línea** (`OrigenPlano`, en `dibujo.ts`): las primitivas llevan `de`. No va en el DXF ni en el PDF, que salen byte a byte como antes. `zonas.ts` las junta en el papel y dice cuál hay bajo el cursor: el armado, antes que la pieza que tiene debajo.
- **Lo que se edita** (`app/src/editor/EditorPlano.tsx`), con el aprovechamiento a la vista:
  - las barras y los cercos de un pórtico, con el mismo editor que en Comprobación (`EditorBarra`);
  - los refuerzos y los cercos de una losa, y los cercos de punzonamiento: sus barras, o quitarlos.
- **Se guarda solo,** en un paso de deshacer por cambio, y queda fijado: «Proponer» lo respeta.
- **Los pórticos iguales** se dibujan una vez, así que el cambio va a todos. «Sólo en este pórtico» lo deja en el dibujado, y entonces se separan.
- **Lo que no se cambia en el plano tiene su camino:** la zona de un refuerzo, en Comprobación; un pilar, una viga, un muro o un forjado, en Modelo, porque pide recalcular.

### 12.2 Los criterios

- **Lo que se pincha es lo que se ve** (`zonas.test.ts`): cada barra y cada rótulo de las láminas de forjados y pórticos lleva a su armadura, con su diámetro.
- **De punta a punta** (`documentos.test.tsx`): cambiar un refuerzo, quitarlo y cambiar una barra de un pórtico.
- **Coste:** buscar bajo el cursor, 0,02 ms. Rehacer el juego entero, 0,1 a 0,3 s en los ejemplos y de 1,7 a 2,8 s en las obras grandes (medido en Node), dos veces si cambia lo que es un borrador.

### 12.3 Lo que no hace

- Estirar o mover la zona de un refuerzo en la lámina, añadir uno nuevo, ni pinchar los cuadros o las secciones de los pórticos.
- Las zapatas y los encepados se eligen en sus detalles (§13), no en el replanteo.

## 13. PL4, hecho (2026-12-24)

El cuadro de pilares y la cimentación. El cálculo, las comprobaciones y lo propuesto no cambian.

### 13.1 Qué hay

- **Cuadro de pilares** (`pilares.ts`, `laminasPilares.ts`): los pilares en columnas, los iguales juntos, y las plantas en filas. En cada tramo, su sección a 1:10 o 1:20, sus barras con su largo, el solape y los cercos por zonas; abajo, las esperas. Los de acero, con su perfil.
- **Cimentación: detalles** (`zapatas.ts`, `encepados.ts`, `laminasCimentacion.ts`), a 1:50: la planta y la sección de cada zapata aislada, combinada, corrida o común y de cada encepado; las iguales, una vez. Las vigas centradoras y de atado, como los pórticos (`vigasCimentacion.ts`).
- **Muros** (`muros.ts`, `laminasMuros.ts`): el alzado de cada tramo con sus huecos, sus parrillas, sus refuerzos, sus dinteles y sus cercos de borde; la sección, las formas de sus barras y un esquema en planta que dice cuál es cada tramo y cuáles son sus caras. Desde el 2026-12-24, con las barras numeradas y el despiece de cada tramo junto a su alzado (`muros.md` §17).
- **El acero de cada lámina,** por diámetros.
- **Se edita con un clic** (§12): un tramo de pilar, una zapata, un muro o un encepado. El cambio va a todos los iguales, o sólo a uno.
- **El despiece sale de `src/comprobaciones/despiecePilares.ts` y `despieceZapatas.ts`,** puros y nuevos, y del de los muros, que ya estaba (MU5-g).
- Los pilares y la cimentación salen sólo con el modelo calculado.

### 13.2 El grafismo del replanteo (a petición del usuario)

- **Un muro o un pilar que acaba en la planta** va con línea continua y un rayado al revés y más abierto que el de los que siguen. Antes iba a trazos y parecía una proyección. A trazos queda sólo la sección de debajo de un pilar que cambia.
- **Una losa maciza** lleva sus dos aspas, según sus dos direcciones de armado.

### 13.3 Las reglas de despiece de los pilares, por confirmar por el usuario

- **PL4-a:** las barras de un tramo suben hasta su solape con las del tramo de encima.
- **PL4-b:** las que no siguen acaban en el forjado con patilla, de 10 Ø como mínimo.
- **PL4-c:** si arriba hay más barras, las que faltan arrancan ancladas en el tramo de debajo.
- **PL4-d:** en un cambio de sección, las barras se doblan si se desvían como mucho 1/6 del canto del forjado; si no, patilla abajo y esperas arriba.
- **PL4-e:** los cercos de dentro del nudo y los de montaje de las esperas no se cuentan.

### 13.4 Los criterios

- **El despiece, a mano** (`despiecePilares.test.ts`).
- **Las láminas** (`sueltas.test.ts`): en cinco ejemplos, ningún texto pisado, cotas que dicen lo que miden, todo lo armado dibujado y el acero de los cuadros igual al del despiece.
- **El DXF,** sin errores en ezdxf.
- **Obras grandes** (en local, sin subir): 64 y 62 láminas en unos 3 s, sin textos pisados.
- **Los bancos de Chrome no se han pasado.**

### 13.5 Hallazgos

- **PL4-1, corregido:** el despiece de los refuerzos de un muro salía mal si su base no estaba en la cota 0 (`zBase`), también en Comprobación.
- **PL4-2, hecho el 2026-12-24:** los cercos interiores de los pilares, que pide el CE cuando una barra queda a más de 150 mm de una sujeta (Anejo 19 §9.5.3(6)). Se comprueban, se ponen solos y salen en el cuadro con su largo (`comprobaciones.md` §8.61).

### 13.6 Lo que no hace

- El acero de los encepados: se dibujan, sin despiece ni kilos, y la lámina lo dice.
- La placa de anclaje de los pilares de acero.

## 14. PL5, hecho (2026-12-24)

El cálculo y las comprobaciones no cambian. Los detalles constructivos, en §15.

### 14.1 Los datos generales de la obra

La primera lámina del juego: sus cuadros y el índice de láminas (`generales.ts`, `tablas.ts`).

- **Hormigón,** por elemento: tipificación, relación a/c y cemento mínimo, recubrimiento y fcd. La resistencia es la del modelo y el recubrimiento, el de las comprobaciones.
  - **Avisa** si la exposición pide más resistencia o más recubrimiento.
  - Consistencia, árido, exposición, cemento, control y vida útil van en `obra.hormigon` («Datos de la obra», «Hormigón en los planos»). Lo que no se escribe se supone, y la lámina avisa para que se confirme.
- **Aceros y madera, anclajes y solapes, cargas de cada planta, acciones y terreno, coeficientes y normas.** Todo del modelo. Sin viento o sin sismo, lo dice.
- **De Concreta,** sin tocar: las tablas de dosificación, recubrimiento y anclajes (`lib/materiales/`).

### 14.2 El cajetín propio

- **Se carga de un DXF** en Documentos («Usar el mío…») o con `fem planos --cajetin`. Vale el bloque con más atributos conocidos (`PROYECTO1`, `PLANO1`, `NUMERO`, `ESCALA`…); si hay varios, el que está puesto en el dibujo.
- **Se queda en el navegador,** para todas las obras. No va en el proyecto.
- **Lo que no cabe en su casilla encoge.** Un atributo que el programa no conoce sale con su valor, y se avisa.
- **Un «BORRADOR» no lleva la firma,** si está en un bloque que se llama así.
- **La letra es la del programa,** la única que lleva el PDF.
- **No lee un DWG** (cambia §3.5): el lector no da los atributos ni los rellenos de un bloque. Hay que guardarlo como DXF.

### 14.3 Los retoques a mano

Se guardan en `planos`, y siguen ahí al rehacer la lámina (`ajustes.ts`).

- **Mover un rótulo:** con «Mover rótulos» se arrastra. Va por la pieza que nombra, así que la sigue si la obra cambia. A más de 7 mm lleva una línea hasta su sitio, y con doble clic vuelve a él.
- **Quitar una lámina:** las demás se numeran seguidas, también en el índice y en las referencias. Se vuelve a poner desde «Quitadas».

### 14.4 Los criterios

- **Los cuadros,** contra cuentas y tablas escritas aparte (`generales.test.ts`).
- **El cajetín,** con un DXF escrito en la prueba, en mm, en cm y en m (`cajetin.test.ts`), y en local con la plantilla del estudio.
- **Los retoques** (`ajustes.test.ts`, `documentos.test.tsx`).
- **Ocho ejemplos, siete obras armadas y dos grandes** (43 y 26 láminas), con los dos cajetines: ningún texto pisado ni fuera de la hoja, y ningún dibujo debajo del cajetín.
- **Los bancos de Chrome no se han pasado.**

### 14.5 Lo que no hace

- (Mover una vista, un pórtico, un cuadro o una cota, y pasarlos de lámina: hecho, §20.)
- Aceptar un borrador pieza a pieza.

## 15. El banco de detalles constructivos, hecho (2026-12-24)

Los 42 detalles de la primera tanda (§11), dibujados de nuevo con las capas, las plumas y la letra de los demás planos. El cálculo, las comprobaciones y las demás láminas no cambian.

### 15.1 Qué hay

- **Los que tocan salen solos,** en las últimas láminas y en el índice. Cada uno dice por qué piezas toca («P6 y P7»). Mira el modelo y el armado, así que salen también sin calcular.
- **En Documentos, «Detalles constructivos»:** la lista por familias. Una casilla quita o añade cada uno, y su número lleva a la lámina en la que está.
- **El proyecto guarda sólo lo que se aparta de lo que toca** (`planos.detalles`, `quitados` y `anadidos`). Si la obra cambia, los detalles la siguen.
- **Nunca salen solos,** porque el modelo no lo dice: el foso de ascensor, la losa de arriostramiento, las zapatas a distinto nivel y el hueco en una viga.
- **`fem planos`** da los que van y los que se pueden añadir (`detalles`).
- **El código** (`src/planos/detalles/`): `lapiz.ts`, con qué se dibuja (los rótulos se colocan solos, en una columna a cada lado); un fichero por familia; `catalogo.ts`, cuándo toca cada uno; `laminas.ts`, el reparto en hojas.

### 15.2 Las reglas de un detalle

- **Genérico y sin escala:** ni diámetros ni separaciones de una obra; las longitudes, por su nombre (lb, ls). La lámina dice que, si un detalle y un plano no coinciden, manda el plano.
- **Un id no cambia nunca:** está escrito en los proyectos.
- **Ninguna barra dobla siguiendo un rincón** (revisado por el usuario el 2026-12-24): traccionada, empuja hacia el vacío y hace saltar el recubrimiento. Cruza hasta la cara opuesta y dobla allí. Corregidos con ella los dos saltos de cota y el foso de ascensor; la vigila `detalles.test.ts`.
- **Las esperas de un muro, con la patilla cruzada** por debajo de él (decisión del usuario, el mismo día): igual en el detalle, en la sección de la zapata corrida y en el armado en 3D (`muros.md` §17).
- **De acuerdo con el programa:** los pilares se doblan o llevan esperas con PL4-d, y las esquinas de los muros llevan la pieza en L de su despiece.
- **De acuerdo con el Código Estructural:** los números que citan el Anejo 19 (solapes, cercos, ganchos, separaciones, punzonamiento, bordes de losa) están leídos de su texto. **Dos no están en él y se han escrito de memoria:** la separación de los separadores (50 Ø, 1 m abajo y 50 cm arriba) y el gancho a 135° con 10 Ø en zona sísmica.
- **Los pernos y las soldaduras de las placas** no los calcula el programa, y el detalle lo dice.

### 15.3 Los criterios

- `detalles.test.ts`: ningún texto pisa a otro ni lo cruza la línea de un rótulo; ninguno lleva un armado concreto; cuándo toca cada uno, en modelos hechos a mano; quitar, añadir y volver deja los planos como estaban; los 42 caben en cualquier hoja.
- En los ejemplos salen de 0 a 20 detalles, en 3 láminas como mucho. En una obra grande, 20 en 3 láminas, sin textos pisados. Decidir cuáles tocan y dibujarlos cuesta menos de 30 ms.
- El DXF con los 42 no da ningún error en ezdxf. **No se ha abierto en un programa de CAD ni se han pasado los bancos de Chrome.**

### 15.4 Lo que no hace

- Tomar datos de la obra (el canto, el hormigón): son iguales en todas.
- Detalles propios del despacho.
- (Las piscinas, las reformas, los forjados de viguetas, la madera y el punzonamiento: hechos, §21.)

## 16. El armado de los muros se entiende, y el despiece es opcional (2026-12-25)

De la prueba de uso. En el alzado de §13 cada posición era una barra con su número y debajo iba su despiece: con sus palabras, «demasiada información», y «no se sabe bien en qué extensión se reparte cada uno de los armados». El cálculo, las comprobaciones y las barras no cambian; sí lo que se dibuja.

### 16.1 El alzado de un muro (`src/planos/alzadoMuro.ts`)

- **La parrilla de cada cara:** una barra vertical y una horizontal, con su rótulo («Cara interior: Ø10c/30»), y una flecha de lado a lado y otra de abajo arriba que las cruzan: van en todo el largo y en todo el alto.
- **Los refuerzos, aparte:** el recuadro a trazos de su zona, una barra de las suyas, la flecha con el ancho en que se reparten y su rótulo («Refuerzo, cara interior, Ø10c/30 L=117»). Lo que hay hasta el extremo, el hueco o la planta más cercanos va acotado o, si no cabe, escrito.
- **Con más de cuatro refuerzos** en las dos caras, un alzado por cara.
- **La línea de un rótulo** no sigue a la flecha de su refuerzo: parecería que las barras llegan hasta allí.
- Las longitudes, los solapes y las esperas son los del despiece (`muros.md` §17): el alzado no calcula nada.

### 16.2 El despiece, sólo si se pide

`planos.despiece` (por defecto, no; fuera de la huella): la casilla «Despiece» de Documentos, `fem planos --despiece` y el MCP. Con él:

- los muros llevan, en láminas aparte, el alzado numerado de antes con su tabla;
- las zapatas, los pilares, los forjados y las escaleras, sus cuadros de acero y de barras.

Los pórticos no cambian: sus barras ya son el armado que se lee.

### 16.3 En la app

El banco de armado de un muro enseña el mismo alzado, tramo a tramo (`app/src/editor/AlzadoMuro.tsx`); un clic en una barra lleva a su campo. «Despiece barra a barra» queda plegado debajo, también en las zapatas corridas y en las escaleras.

### 16.4 Lo comprobado

- `alzadoMuro.test.ts` y `sueltas.test.ts`, con el despiece y sin él; las pruebas de la app de Comprobación y Documentos.
- Miradas las láminas del núcleo, el muestrario y las viviendas pareadas con su armado propuesto, y la app con el núcleo.
- **No se han pasado los bancos de Chrome,** ni se ha abierto el DXF en un programa de CAD.

## 17. Las diagonales, legibles en planta (2026-12-25)

De la prueba de uso, con la casa de madera: las diagonales se dibujaban en su sitio, encima de su viga, y no se sabía qué rótulo era de cuál. El cálculo no cambia.

- **`src/planos/barrasPlanta.ts`** (puro) dice dónde va cada barra. La que cae sobre una viga, un muro u otra barra se aparta a un lado, en paralelo y con su nombre sobre su propia línea.
- **La que sube desde la planta,** continua y a un lado; **la que llega de abajo,** a trazos y al otro. La flecha, hacia su extremo alto.
- **Las dos de una cruz de San Andrés** comparten línea, con una flecha en cada punta y los dos nombres.
- **En una cubierta de pares,** el nudillo y el tirante van apartados y a trazos, porque quedan debajo de los pares.
- **Las barras verticales** se dibujan con su sección, como un pilar. Antes no salían ni se avisaba: en el cine faltaban 45.
- En el fondo de los planos de armado, las apartadas no se dibujan.

**Comprobado:** `barrasPlanta.test.ts`, las demás pruebas de planos y, miradas, las láminas de la casa, el edificio de acero, la cubierta de par y nudillo y el cine. En el cine salen algunos avisos más de rótulos que se pisan, en los enlaces de 17 cm entre un pilar y su refuerzo. Los bancos de Chrome no se han pasado.

## 18. Los alzados por ejes, hechos (2026-12-25)

Pedidos por el usuario (§11) y decididos con él: salen solos, se quitan o se añaden, y van sin las uniones. El cálculo no cambia.

### 18.1 Cuáles

- **Salen solos** (`listaAlzados`, `src/planos/alzados.ts`) los ejes con diagonales y los que tienen un pórtico de acero o de madera: vigas y, al menos, dos pilares de esos materiales. Una viga metálica suelta en un eje no basta: en el cine salían 21 láminas, y así son 10.
- **Dos ejes casi juntos** cogen las mismas piezas. Sale sólo el que más tiene.
- **Se quitan y se añaden** en Documentos, con su casilla, y **por una línea** marcada en una planta con dos clics (engancha a los pilares y endereza lo casi recto). La línea corta la obra entera, y su marca, S1, S2…, va en los dos bordes de cada replanteo.
- El proyecto guarda sólo lo que se aparta de lo que toca: `planos.alzados` = `{ quitados?, anadidos?, lineas? }`.

### 18.2 El dibujo

- **Sale de la escena del alzado de la app** (`vistaAlzado`): el plano y la pantalla ponen cada pieza en el mismo sitio.
- **Cada pieza,** con su canto, su nombre y su sección; los perfiles cortados, con su forma. Un pilar que cambia de sección lleva un rótulo por cada una.
- **Lo que asoma de la pieza en que acaba** una diagonal no se dibuja: su eje llega al nudo que se calcula, que está detrás de la viga.
- **Las cotas** entre los ejes por los que pasa algo, las alturas de planta y, si hay cubierta por encima, el punto más alto.
- **Lo que llega a un pilar desde fuera del plano** no sale. La lámina lo dice, y también que las uniones no están calculadas.
- **La escala,** la mayor de 1:50, 1:100 y 1:200 en la que caben todos.
- **«BORRADOR»,** si no cumple o no está comprobada alguna de sus piezas (también las barras, `claveBarra`).

### 18.3 Lo comprobado

- `alzados.test.ts` (los pilares a 1e-9 m, las cotas dicen lo que miden, nada asoma, ningún rótulo pisado en los ejemplos) y la prueba de Documentos.
- Miradas las láminas de la casa de madera, el edificio de acero, la cubierta de par y nudillo, el pórtico arriostrado y el cine; y la app, con la línea marcada con el ratón.
- El DXF, sin errores en ezdxf. No se ha abierto en un programa de CAD, y los bancos de Chrome no se han pasado.
- **En el cine queda algún rótulo pisado** en los enlaces de 17 cm entre un pilar y su refuerzo; la lámina lo avisa.

Las plantas de cubierta y la tabla de perfiles, en §22 y §23.

## 19. Los forjados de viguetas y de chapa colaborante, hechos (2026-12-25)

El primero de los tres huecos que quedaban en lo ya hecho. El cálculo, las comprobaciones y lo que propone `fem armar` no cambian.

- **Una lámina por planta,** «Forjados de viguetas» (`src/planos/viguetas.ts`): las viguetas por su eje, cada negativo con la barra dibujada, la flecha del ancho en que van los iguales, su rótulo («1Ø12 en 16 viguetas L=207») y lo que pasa a cada lado del eje del apoyo. En una chapa, además, las filas de puntales.
- **En los cuadros,** la sección de cada tipo de forjado a 1:10, sobre los apoyos y en el vano, con su armado escrito. En una chapa, que manda la ficha del fabricante.
- **Lo que lleva cada barra sale de su despiece** (`src/comprobaciones/despieceViguetas.ts`), no del plano.
- **Se edita desde el plano,** con un clic, como los demás forjados.
- **Sale con «BORRADOR»** si algún forjado suyo no está comprobado o no cumple. Los que no tienen armado, o una placa dada por su sección, se avisan y no se dibujan.

**Las reglas de los negativos, por confirmar por el usuario (PL-V):**

- **PL-Va, el largo:** desde la cara del apoyo, un cuarto de la luz (0,3 en una chapa) o su anclaje, si es más; y el canto del forjado, por el decalaje. Al alza a 5 cm.
- **PL-Vb, entre dos forjados que se siguen:** una sola barra si los dos llevan la misma; si no, cada uno la suya, anclada en el otro. Los dos de un vano corto que se pisan son una sola.
- **PL-Vc, en un apoyo extremo:** con patilla, hasta el borde del hormigón. En un voladizo, hasta la punta.

**No hace:** las metálicas y las de madera (van con su sección en el replanteo) ni la malla de la capa, que va escrita.

Pruebas: `viguetas.test.ts`. Miradas las láminas del muestrario, con el hueco del núcleo, y de una planta girada 20°.

## 20. Mover vistas, cuadros y cotas, hecho (2026-12-25)

- **En Documentos, «Retocar»** tiene dos herramientas: «Rótulos y cotas» y «Vistas». Se arrastran, con las flechas van de milímetro en milímetro (con Mayús, de diez en diez) y el doble clic los devuelve a su sitio.
- **Una vista se pasa a otra lámina** de las suyas, o a una nueva, y los cuadros y los títulos de las dos cambian con ella. Si no cabe, se dice y se queda donde estaba. Vale en los pórticos, los muros, la cimentación, las escaleras, los alzados y los detalles.
- **Un cuadro se mueve por su lámina.** El cuadro de pilares, también.
- **Se guarda en el proyecto:** `planos.movidos` y `planos.vistas`, por la pieza que nombran, así que siguen ahí al rehacer los planos. Si lo movido pisa otra cosa, la lámina lo avisa.
- **De paso:** dos láminas de pórticos de una misma planta podían llevar el mismo nombre interno.

Pruebas: `mover.test.ts` y la de Documentos. Sin nada movido, las láminas de cinco ejemplos salen como antes.

## 21. Los detalles que faltaban, hechos (2026-12-25)

El banco pasa de 42 a 65 detalles, con cinco familias nuevas y las reglas de §15.2.

| Familia | Cuáles | Cuándo salen solos |
|---|---|---|
| **Punzonamiento** | los cercos, y la cruceta de un pilar de acero | con cercos de punzonamiento; con una placa que lleve cruceta |
| **Forjado de viguetas** | sección, viga plana, viga de canto, apoyo extremo, borde, hueco con brochales, viguetas metálicas y chapa | por el tipo del forjado y la viga en que apoya; el de brochales, si tiene huecos |
| **Madera** | vigueta en un muro, vigueta colgada, pie de pilar, cumbrera y alero | por las piezas de madera que se tocan así |
| **Piscinas** | muro con solera, coronación y paso de un tubo | nunca |
| **Reformas** | hueco en un muro de carga, barras ancladas, pilar encamisado, capa sobre viguetas de madera y recalce por bataches | nunca |

- **Lo que el programa no calcula** (las uniones de madera, la cruceta, los conectores) lo dice cada detalle.
- **Escrito de memoria, para que lo repase el usuario:** las proporciones de buena práctica en madera (la altura del estribo, la caja del par) y el orden de las obras de reforma.
- Pruebas: `detalles.test.ts`. En una obra real grande salen los mismos de antes, porque sus forjados son placas.

**No hechos:** los bancos de Chrome y abrir el DXF en un programa de CAD.

## 22. Las plantas de cubierta, hechas (2026-12-26)

En el replanteo de su planta, los pares, las correas y las diagonales de una cubierta de barras caían sobre las vigas de debajo, como líneas sueltas y apartadas de su sitio. Ahora van en su propia lámina, «Cubierta: FA1 y FA2» (`src/planos/cubierta.ts` y `cuadrosCubierta.ts`). El cálculo no cambia.

- **Una lámina por planta con faldones.** Si un faldón no está dibujado en el modelo, se toma el que se ve en las barras, el mismo que propone «Cubierta ligera».
- **Lleva lo que va en el plano de un faldón:** pares, correas, hilera, limas, durmientes y diagonales, en su sitio y con su ancho. La que pasa por encima tapa a la de debajo. Los pilares van a trazos.
- **Cada faldón,** con su flecha hacia donde sube, su pendiente, la altura del alero y de la cumbrera, y las cotas entre correas o, sin ellas, entre pares.
- **En los cuadros,** la superficie real de cada faldón, la separación medida por el faldón y las piezas con su número y su largo.
- **El replanteo de esa planta** deja de llevar esas barras y dice en qué lámina están. Los tirantes, los nudillos y los enanos siguen en él y en los alzados. Si el usuario quita la lámina de cubierta, las barras vuelven al replanteo.
- **Las alturas** son las del plano de los ejes de las piezas en que apoya el tablero, no las de la cara de la teja: lo dice la lámina.

Pruebas: `cubierta.test.ts`. Miradas a dos y a cuatro aguas, con un porche y con la planta girada 30°.

## 23. La tabla de perfiles y escuadrías, hecha (2026-12-26)

Una lámina de toda la obra, si lleva acero o madera (`src/planos/laminaPerfiles.ts`; la medición, en `src/comprobaciones/medicionPerfiles.ts`, que servirá también a PL6).

- **Por material, dos tablas:** el resumen por sección (piezas, metros, y kg en acero o m³ en madera) y la lista de piezas por su largo.
- **Los largos van a ejes,** los reales en una pieza inclinada, sin descontar encuentros ni cortes. Un pilar cuenta una pieza por cada sección que lleva.
- **Las de más de 12 m** se nombran: llevan empalmes, que no se calculan.
- **No cuenta** las secciones escritas por sus propiedades (suelen ser brazos rígidos del cálculo) ni las uniones, y la lámina lo dice. Las viguetas necesitan el modelo calculado.
- **Sale con «BORRADOR»** si alguna de sus piezas no cumple o está sin comprobar: su perfil puede cambiar.

Pruebas: `medicionPerfiles.test.ts`, con cuentas a mano. Mirada en una obra real grande, de unas 500 piezas.

**No hecho:** los bancos de Chrome y abrir el DXF en un programa de CAD.
