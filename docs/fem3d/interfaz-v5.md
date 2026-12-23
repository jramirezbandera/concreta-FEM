# Interfaz v5: el repaso de toda la app (2026-12-22)

## 1. De dónde sale

- **Lo que dijo el usuario:** los menús secundarios (materiales, secciones, Datos de la obra, Propiedades, las fichas de nudos y apoyos) son «muy genéricos», «no parecen de un software profesional». Quiere una interfaz «más explicativa, todo con helper claro que diga lo que es cada cosa».
- **La losa de cimentación:** no debe ser un subtipo de Forjado. Va como herramienta propia junto a Zapata, Zapata corrida y Viga de cimentación, porque mezcla partes distintas de la estructura.
- **Prototipo:** el lienzo «FEM 3D · Menús y Propiedades v5» (https://claude.ai/artifact/KDCjxRtfeTpg3fKwuMm4qG), con materiales, secciones, Datos de la obra, Propiedades de un pilar y de un apoyo, y la barra de Modelo por grupos.
- **Ampliado el mismo día:** el usuario dio el visto bueno al grafismo y pidió extenderlo a toda la aplicación: todos los menús y cómo se presenta todo.

## 2. La auditoría (rehecha el 2026-12-23)

La primera (2026-12-22) se hizo mirando cuatro diálogos y un pilar. El usuario pidió repetirla con otro modelo, y ésta se ha hecho sin dar por bueno lo anterior: 57 pantallas de la app compilada (los cuatro espacios, los gestores, las fichas de acciones, nueve plantillas de Modelo y cinco de Cargas, las fichas de cada tipo de objeto y los nueve modos de Resultados), en claro a 1920 × 1080 y en oscuro a 1366 × 768, con la vivienda, el muestrario, el pórtico de acero y un edificio real grande. En cada una se midieron además textos cortados, contraste, tamaños de letra, lo que se sale de la ventana y las palabras en monoespaciada.

### 2.1 Lo que estaba mal en lo ya hecho (corregido)

| | Qué | Ahora |
|---|---|---|
| A-1 | **Ayuda falsa:** el ancho b de un pilar con giro 0, «según X». Es el canto h el que va según X (`fisico.ts`, `puntoFijo.ts`) | b, según Y; h, según X; y en una viga, horizontal y vertical |
| A-2 | **Texto falso:** el módulo E «sólo cambia los desplazamientos» | más rigidez, menos flecha y otro reparto si hay varios hormigones |
| A-3 | **Texto falso** (de antes de la v5): el grado de un acero «sólo da el nombre». Desde las comprobaciones de acero, S275 o S355 se lee del nombre y manda en ellas | se dice |
| A-4 | **Diagrama del hormigón mal dibujado:** la curva pasaba del tope y 2 ‰ no caía en su sitio; el del acero era una recta sin nada que leer | la parábola con las εc2, εcu2 y n de las comprobaciones, a escala, también por encima de fck 50; el acero, sin dibujo |
| A-5 | El fck elegido salía dos veces, con la caja detrás de los botones, y la unidad, lejos del número | la caja delante y la unidad dentro |
| A-6 | Las tarjetas de la acción de un caso, con la explicación cortada | en dos líneas |

### 2.2 Lo que se ha encontrado en el resto

**Graves (dicen otra cosa o no se pueden usar):**

- **B-1, corregido.** Las plantillas de dibujo ponían mayúscula a los símbolos: «Q» por q, «Z0» por z0, «P0» por p0, «Pp» por pp. Y sin nombre: «F», «Qb», «Z1». Ahora llevan su nombre («Carga q», «Presión en z0», «Peso propio», «Canto h»; `NombreCampo.tsx`).
- **B-2, corregido.** A 1366 px, mientras calcula, «Calculando…» se salía de la ventana (y repetía lo que ya dicen la píldora y «Cancelar»).
- **B-3, corregido.** Propiedades dice «Un campo vacío dice en gris lo que vale», y el giro y las liberaciones de un pilar decían «—».
- **B-4, corregido.** El muro de un empuje y el forjado de una carga se escribían a mano; ahora se eligen de la lista.
- **B-5, corregido.** En el croquis de un muro largo, los nombres de las plantas y sus cotas se pisaban.
- **B-6, corregido.** Una plantilla recién abierta marcaba en rojo, como un error, lo que aún no se había escrito. Ahora va a trazos, como en Propiedades; el rojo es para lo que no vale.
- **B-7, corregido.** Los grados de libertad de un apoyo son «001000» en su ficha y «ux uy uz rx ry rz» en su plantilla; lo libre de un pilar, seis cifras en una caja. Nadie sabe leerlo sin la ayuda (V5-4).

**De orden y jerarquía:**

- **B-8, corregido.** Cuatro títulos antes del primer dato: «Propiedades», «Pilar · P1», «Datos · pilares», «General»; y el id, dos veces (en la cabecera y en «Referencia»).
- **B-9, corregido.** La cabecera de la ficha no dice lo que define al objeto: la del pilar sólo pone «P1», sin sección, material ni plantas.
- **B-10, corregido.** La geometría de una viga, una losa o un muro es una caja con «0 0; 18 0; 18 11; 0…» cortada. Se edita en el dibujo; ahí sobra o va plegada.
- **B-11, corregido.** La losa de cimentación, dentro de Forjado, parte además los botones de tipo en dos filas.
- **B-12, corregido.** Datos de la obra es una columna de más de 25 campos sin índice.
- **B-13, corregido.** Cada ayuda de una plantilla se lee tres veces: en Propiedades, en la barra de estado y bajo el botón «Recuadro».

**De Resultados y Comprobación:**

- **B-14, corregido.** Reacciones abre en la planta que se miraba, que casi nunca tiene apoyos: sale un plano sin ninguna reacción y un botón «Ir a PB».
- **B-15, corregido.** Muros abre con el panel de abajo vacío («Elija un muro»), aunque sólo haya uno.
- **B-16, corregido.** Las burbujas de los ejes quedan cortadas por el borde de la vista o debajo de los botones, en casi todas las plantas. El encuadre no las cuenta a propósito; lo que falta es que se queden pegadas al borde de lo visible, como en un plano de CAD.
- **B-17, corregido.** A 1366 × 768, con el panel de abajo abierto, el dibujo de Armado y Deformada ocupa menos de un tercio de la pantalla.
- **B-18, corregido.** El informe de revisión escribe «fuera de [1000000; 4,00e+8] kN/m²» y «`pesoPropio`».

**Lo que está bien y no se toca:** la barra superior, la paleta, el navegador con su esquema de situación, el gestor de plantas, los croquis del forjado, Inicio, y los tamaños de letra (de toda la app, sólo salen de la escala los rótulos dentro de los croquis).

## 3. Las reglas de la v5

Valen para cualquier pantalla nueva o rehecha.

1. **Cabecera de ficha:** el símbolo o dibujo de lo elegido, su tipo, su id grande y una línea con lo que lo define («P30x40 · HA-30 · de PB a CUB-S»).
2. **Lo que se escribe y lo que calcula el programa, separados.** Lo calculado va en un bloque propio, con el símbolo, qué es, de dónde sale (la fórmula o la norma) y su valor.
3. **Una línea de ayuda bajo cada campo**, corta y visible: qué es y para qué sirve. El globo queda para lo largo.
4. **Controles dibujados cuando hay un dibujo:** la sección con sus cotas, el punto fijo en una rejilla, la base y los vínculos con su símbolo, los grados de libertad como botones.
5. **Pares en una fila:** x e y, b y h, desde y hasta. La unidad, dentro de la caja.
   **Un símbolo nunca va solo:** su nombre delante y el símbolo como es («Carga q», no «Q» ni «q»).
6. **Elección rápida de lo típico:** la caja, que lleva el valor, y a su lado fck 25/30/35/40, giro 0°/90°.
7. **Qué cambia al aplicar:** cuántos objetos usan lo que se edita, a la vista y en el botón («Aplicar a 22 pilares»).
8. **Listas agrupadas** por familia (hormigón, acero; pilares, vigas, perfiles), con buscador, una miniatura y cuántos lo usan.
9. **Lo raro, plegado tras «Más».** Lo que casi nunca se toca no ocupa sitio.
10. **Diálogos con índice** cuando tienen más de dos partes, cada parte con su punto de estado (completa, falta algo).
11. **Herramientas por grupos con nombre** (Datos, Estructura, Forjados, Cimentación, Vínculos), como una cinta.
12. **Un texto que explica cálculo se contrasta con el código** antes de escribirlo (A-1 a A-4).
13. **Falta no es error:** lo obligatorio sin escribir, a trazos; el rojo, para lo que no vale.
14. **Lo de la auditoría 2 se mantiene:** las cinco letras (11, 12, 13, 15 y 18 px), los radios y espacios de su escala, mono sólo para números e ids, los tokens de color, claro y oscuro.

## 4. Los tramos

| Tramo | Qué | Ficheros principales |
|---|---|---|
| **V5-0** | El juego de componentes: `CampoV5`, `ElegirRapido`, `BloqueCalculado`, `ListaGrupos`, `CabeceraFicha`, `AvisoUsos` | `componentes/ficha.tsx`, `ficha.css` |
| **V5-1** | Gestores de materiales y secciones | `editor/Gestores.tsx` |
| **V5-2** | Gestores de casos y plantas | `GestorCasos.tsx`, `GestorPlantas.tsx` |
| **V5-3** | Datos de la obra con índice; Viento, sismo, nieve y segundo orden dentro de él | `DatosObra.tsx`, `FichaAcciones.tsx`, `Emplazamiento.tsx` |
| **V5-4** | Propiedades: una ficha propia por tipo (pilar, viga, barra, forjado, muro, apoyo, apoyo lineal, carga, zapata, ábaco, uniones) sobre las mismas operaciones | `Formulario.tsx`, `Ficha*.tsx` |
| **V5-5** | Barra de Modelo y Cargas por grupos, y la herramienta Losa de cimentación (Forjado deja el tipo «cimentación») | `espacios/Modelo.tsx`, `dibujo/` |
| **V5-6** | Plantillas de las herramientas de dibujo | `dibujo/Plantilla.tsx` |
| **V5-7** | Navegador, panel inferior (Tablas, Diagnósticos, Combinaciones), barra superior, paleta, Inicio y versiones | `armazon/`, `Inicio.tsx` |
| **V5-8** | Resultados: los paneles de cada modo | `pantallas/` |
| **V5-9** | Comprobación y el banco de armado | `pantallas/Comprobacion.tsx`, `editor/Croquis*.tsx` |

- **Orden (cambiado el 2026-12-23):** V5-5 (la losa de cimentación, pedida por el usuario, y los grupos de la barra; B-11), V5-4 y V5-6 juntos (la ficha y la plantilla de cada tipo son la misma pieza vista dos veces; B-7 a B-10 y B-13), V5-3 (B-12), V5-8 (B-14 a B-17), V5-7 y V5-9 (B-18 y el banco de armado).
- **Lo que no cambia:** el modelo, el cálculo, las operaciones del editor y los textos de las consultas. Es presentación.

## 5. Criterios de cada tramo

1. Pasan las pruebas de `app/`; las que miran un texto o un nombre accesible se ponen al día sólo si el cambio lo pide.
2. Mirado en el navegador a 1920 × 1080 y a 1366 × 768, en claro y en oscuro: nada cortado, pisado ni fuera de la ventana.
3. Mirado con un edificio grande (el cine del usuario), donde haya listas o dibujos que crezcan.
4. Sin tamaños de letra, radios ni espacios fuera de la escala (`src/pruebas/estilos.test.ts`).
5. Ningún texto nombra software comercial.
6. Los bancos de Chrome que tocan esa pantalla, en verde.

## 6. Estado

- **V5-0 y V5-1, hechos,** con lo de §2.1 corregido.
- **V5-2, hecho (2026-12-23):** casos (lista por acción, la acción en tarjetas, el juego de casos típicos de una vez o uno a uno) y plantas (los datos de una planta con su ayuda a la vista, en dos columnas).
- **Fuera de tramo, hecho:** B-1 a B-6.
- **V5-5, hecho (2026-12-23):** la herramienta «Losa de cimentación», junto a Zapata, Corrida y Viga de cimentación (Forjado ya no ofrece «Cimentación»), y las barras de Modelo y de Cargas por grupos con nombre.
- **V5-4 y V5-6, hechos (2026-12-23):**
  - la cabecera dice lo que define a la pieza (`src/editor/resumenObjeto.ts`);
  - los campos cortos, de dos en dos, con su nombre encima y una línea de ayuda sólo donde el nombre no basta (`editor/presentacion.ts`);
  - la base, lo que sujeta un apoyo, las uniones y el punto fijo, sobre su dibujo (`editor/Vinculos.tsx`, `PuntoFijo.tsx`), en la ficha y en la plantilla;
  - las coordenadas y lo que sólo cuenta con una rampa, plegados; se abren solos si algo suyo falta o está mal.
- **V5-3, hecho (2026-12-23):** Datos de la obra y la ficha de viento, nieve y sismo, con índice (`editor/Indice.tsx`): cada parte con lo que tiene puesto y si le falta algo. El emplazamiento de la ficha de acciones es una parte más.
- **V5-8, hecho en lo de B-14 a B-17 (2026-12-23):** Reacciones, Losas y Armado abren en una planta con datos; Muros elige el único; las burbujas de los ejes, pegadas al borde de lo visible (`pegarBurbujas`), y el panel de abajo, más bajo de partida en una pantalla de 768 px.
- **El encuadre del 3D (2026-12-23),** visto al pasar los bancos: la esquina del edificio más cercana a la cámara se salía por debajo. Ahora se ajusta a las ocho esquinas de la caja, entre los chips de arriba y los botones de abajo (`cenir`, en `vista3d.ts`), y el modelo llena más la vista.
- **V5-7 y V5-9, en parte (2026-12-23):** el informe, sin notación de programador (B-18; cambia su sha256); la paleta, por grupos; Comprobación mira las zapatas en su planta, y un ejemplo que se vuelve a abrir vuelve a proponer su armado (se recordaba en el navegador que ya se había propuesto, y salía todo «sin armado»).
- **De la prueba de uso (2026-12-23):**
  - **Forjado, sobre dibujos** (`app/src/dibujo/PlantillaForjado.tsx`, `app/src/editor/DibujosForjado.tsx`): el tipo en tarjetas, la sección a escala enlazada con sus campos (con muelles en la de cimentación), de qué sale el peso, zunchos y ábacos como añadidos, y la cota, la pendiente, la dirección y el nombre plegados con lo que valen en el título (`Plegado.tsx`). En Propiedades de un forjado, lo mismo: primero la sección, y plegados el peso, la cota, la rigidez, las coordenadas y el armado base.
  - **Datos de la obra:** la descripción crece con lo escrito, y el resumen de acciones, plantas y casos va en columnas. El temblor al pasar el ratón no se ha reproducido: se ha quitado lo único que cambiaba (el subrayado de los enlaces, de grosor distinto según la fila) y el desenfoque del fondo de los diálogos, que obligaba a recomponerlos.
- **V5-8 y V5-9, los paneles de Resultados y Comprobación (2026-12-23):**
  - **Resultados** (`app/src/pantallas/DibujosResultado.tsx`): cada modo empieza por sus cifras, con la combinación debajo, y el dibujo de lo elegido.
    - Un pilar, con sus envolventes de N, My y Mz de abajo arriba. Una viga, de lado, con sus apoyos y sus extremos. Una reacción, con sus flechas y sus seis componentes. Una franja de muro, con lo que pide cada cara.
    - Los desplomes, planta a planta contra su límite. La forma y la masa de cada modo de vibración, dibujadas (si es de giro, el giro).
    - Las tablas largas van plegadas, y lo que explica, tras «Cómo se lee». Los números son los de antes, de las mismas consultas.
  - **«Sin comprobar» ya no cuenta como «no cumple»** (`estadoParte.ts`): el navegador, el resumen y la pestaña decían «3 no cumplen» de tres vigas a las que sólo les faltaba comprobar algo.
  - **La ficha de Comprobación:** la comprobación que manda en grande, el croquis de la pieza y, plegados, los datos y las hipótesis. Sin nada elegido, una barra con los estados y las seis piezas más justas.
  - **El banco de armado:** el croquis del pilar cabe entero en su alto; las reglas de armado (cuantías, separaciones, diámetros), detrás de las comprobaciones con esfuerzos y dichas como tales (`regla` en la ficha del worker); en un muro se marca sólo la fila que manda; y el alzado de un muro largo no deja medio cuadro vacío.
  - **En la planta:** las medidas de una zapata, debajo de ella y sólo si caben; el rótulo de un muro cerrado, en el centro de un lado y no en la esquina.
  - **Las tablas del panel inferior:** las reacciones por caso, con sólo el caso en cada columna (la componente y la unidad, una vez).
  - **Mirado y comprobado:** en claro a 1920 × 1080 y en oscuro a 1366 × 768, y con un edificio grande de verdad. Pasan las pruebas de `app/` y ocho bancos de Chrome (i1, v1, f, mu5, co6, ab, i4 y vs4). El de los muros pasaba de 50 ms al elegir uno, porque su croquis se dibujaba a la vez en Propiedades y en el banco: el de Propiedades se dibuja ahora en el fotograma siguiente.
  - **Queda:** el perímetro crítico de un pilar de borde se dibuja entero en su croquis (lo dice el pie); en el banco de una losa, las comprobaciones van debajo de la lista de refuerzos; y a 768 px de alto el banco pide bajar para ver el croquis entero.
- **Cómo se han mirado:** el recorrido de §2, repetido tras los cambios en las pantallas tocadas, en claro a 1920 × 1080 y en oscuro a 1366 × 768. También con un edificio grande de verdad, donde salieron dos cosas, corregidas: Reacciones no pasaba a la planta con apoyos si la vista no tenía ninguna elegida, y el aviso de las cotas no se leía sobre las burbujas de los ejes. Pasan los 21 bancos de Chrome de la app y el de la PWA (e4, el del motor, no se ha pasado). Dos se pusieron al día, sin cambiar lo que comprueban: i3 pincha el pilar más abajo (con el encuadre nuevo lo tapaba una viga) y v2c4 espera un instante tras elegir «Polígono» (ya fallaba en `104d7be6`, antes de estos tramos).
- **El gestor de plantas, rehecho sobre el alzado (2026-12-23, a petición del usuario):**
  - A la izquierda, el alzado del edificio de verdad (`app/src/editor/AlzadoPlantas.tsx`, con la silueta de «Situación»), y se escribe sobre él: la altura de cada tramo en su cota y la cota de cada forjado en su nivel. Un «+» entre dos plantas, encima o debajo pone las nuevas ahí.
  - A la derecha, la ficha de la planta elegida (referencia y nombre, altura y cota, el tipo en tarjetas con su dibujo, cómo trabaja el forjado en su plano, y qué hay en ella) o la de las nuevas, con lo típico de un clic.
  - Se trabaja sobre un borrador: cada tecla se ve en el alzado, «Deshacer» quita el último cambio y «Aplicar los cambios» los lleva todos al modelo en un paso. Las reglas de las alturas y las cotas son las de antes (`src/editor/plantas.ts`).
- **El banco de armado, sobre el dibujo (2026-12-23, a petición del usuario;** `comprobaciones.md` §8.55**):** se cambia una armadura pinchándola en el despiece; se guarda sola, sin «Aplicar»; lo que pone el usuario lleva un candado que «Proponer» respeta; el formulario de un vano, en las tres columnas del dibujo, y las patillas de los extremos, a la vista.
- **El panel inferior, a la altura en que se deja (2026-12-23, de la prueba de uso;** `app/src/armazon/Disposicion.tsx`**):**
  - Sólo se maximiza con su botón, que va ahora al lado del de plegar. Antes también lo hacían soltarlo por encima de cierta altura y un doble clic en el borde, que salía solo al ajustarlo dos veces seguidas.
  - Arrastrado, llega hasta dejar a las vistas unos 180 px (antes, 300) y ahí se para. Al entrar en Comprobación, si estaba plegado o maximizado, vuelve a la altura que tenía, no a la media.
  - Cada pestaña guarda su desplazamiento. En las gráficas del pórtico, la lectura del cursor sustituye al texto del título, que antes pisaba.
- **La viga, sobre su sección (2026-12-23, de la prueba de uso;** `app/src/editor/CroquisViga.tsx`**):**
  - Su ficha lleva la sección a escala, con sus medidas, los forjados que le llegan a cada lado y lo que cuelga o sube.
  - «Inserción» desaparece. Hay dos cosas donde había una: **Posición**, descolgada o peraltada, en tarjetas (también en la herramienta Viga), y **Eje de cálculo**, plegado, que dice que no mueve la viga.
  - Los forjados de los croquis acaban en una línea de rotura, sin borde recto debajo; antes era una raya inclinada encima de un borde vertical.
- **La ficha del muro (2026-12-23, de la prueba de uso;** `app/src/editor/FichaMuro.tsx`**):** el alzado desarrollado de un sótano de 52 × 3 m quedaba en una tira de 11 px, con la ley del empuje aplastada en un extremo, que parecía un trozo de muro inclinado. Ahora son tres dibujos:
  - la planta del muro, con sus tramos numerados, sus huecos y las tierras rayadas en su lado; un clic elige un tramo;
  - el alzado de ese tramo, con sus huecos, que se mueven y se estiran como antes. Si es largo y bajo, el alto se amplía y se dice;
  - el empuje de cada caso, con el muro en sección, la ley, sus valores y las plantas.
- **Los nudos del 3D (2026-12-23, de la prueba de uso;** `src/visor/solido.ts`**):**
  - **Qué se veía:** bajo una cubierta inclinada, la cabeza de un pilar era plana, a la cota de su eje, y asomaba por encima de la viga. Y en todos los modelos el pilar iba entero dentro de la viga de hormigón: con el mismo ancho, las dos caras coincidían y salían a rayas.
  - **La regla:** la viga rectangular de hormigón pasa por el nudo, y el pilar y el muro llegan hasta su cara de abajo (`vertical`). Bajo una losa inclinada, la cabeza sigue en cada punto lo que tiene encima (`prismasInclinados`). Una viga que va con una rampa corta el pilar a media altura.
  - La viga de cumbrera lleva la cara de arriba a dos aguas. Donde dos vigas se cruzan no se dibujan sus aristas (`fueraDeNudos`), y lo elegido gana a la pieza con la que comparte cara.
  - **Medido:** los puntos de la imagen con dos piezas en la misma cara, de 137 por 10 000 en el ejemplo sencillo y de 5 a 73 en los demás de hormigón, a cero; en el cine, los de pilares y vigas, de 3,5 a menos de 0,1. Generar el sólido del edificio de 7 plantas pasa de 0,23 a 0,46 s, en el worker.
  - **Queda:** las vigas de acero al ras de su forjado comparten cara con él (como antes), y el sólido de un edificio con muchos reticulares tarda unos 10 s, casi todo en los casetones.
