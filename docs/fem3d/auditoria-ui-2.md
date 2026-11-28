# Auditoría de la interfaz 2: el aspecto y el acabado (2026-11-27)

## 1. Alcance y método

- **Qué se pidió:** una auditoría de cómo se ve la app: lo que queda sin centrar o con espacio de más, los menús y controles genéricos que no se han trabajado, lo que parece hecho deprisa y cómo se comportan los componentes. La app tiene que verse profesional.
- **Qué no es:** la auditoría del 2026-11-01 (`auditoria-ui.md`) miró el uso, los textos y lo que engaña al leer un resultado. Ésta mira el acabado. Lo que aquella dio por corregido no se repite, salvo donde ha vuelto.
- **Recorrido en el navegador** (el de gstack, sin interfaz, contra el servidor de desarrollo; HEAD `5480d1b`), con el ejemplo de la vivienda:
  - a 1920 × 1080: Inicio; Modelo (planta, 3D, cuatro vistas, un pilar y un forjado elegidos, la herramienta Pilar, los cinco gestores, la paleta y el panel inferior); Cargas (con sus casos y la ficha de viento, nieve y sismo); los siete modos de Resultados; las cuatro pestañas de Comprobación con el banco de armado y el despiece de un pórtico; Revisión;
  - a 1366 × 768: Modelo, Resultados y Comprobación;
  - en tema oscuro: Modelo, un gestor, Losas y el banco de armado.
- **Medidas con un script** en cada pantalla: tamaño y familia de letra de cada texto visible, textos cortados, altos de los controles y lo que se sale de la ventana.
- **Lectura del código** de `app/src/` por un agente aparte, en `auditoria-ui-2/codigo.md` (hallazgos E-n, con fichero y línea). Lo que de allí se comprobó después en el navegador va marcado.
- **Lo que no se ha mirado:**
  - los tooltips nativos y las listas de los desplegables, que el navegador sin interfaz no pinta;
  - los estados al pasar el ratón y los arrastres (dibujar, estirar el panel, pinzamientos);
  - Firefox y Safari, los anchos por debajo de 1366 px y el edificio de 7 plantas;
  - los diálogos de Borrar, «A plantas», Renumerar, Alinear y Versiones.
- **Severidad:**
  - **alta:** se ve a la primera y parece roto, o afea toda la app;
  - **media:** incoherencia o descuido que se nota al usarla;
  - **baja:** pulido.
- **Capturas:** las que prueban un hallazgo están en `auditoria-ui-2/`. Las demás (unas 60) quedaron en la carpeta temporal de la sesión.

## 2. Veredicto

La app no se ve mal de lejos: los tokens de color, el tema oscuro, los diálogos y el dibujo técnico están cuidados. De cerca se nota que cada fase añadió su pantalla con sus propios controles. Los problemas son de tres clases:

1. **Cosas rotas a la vista** (UI2-1 a UI2-10): una lista con las filas pisadas, una gráfica descuadrada, menús que se salen de la ventana, campos con el texto cortado y la fila elegida que no se resalta. Son pocas líneas cada una y es lo que más resta.
2. **No hay un juego único de componentes** (UI2-11 a UI2-20): ocho segmentados, cinco pestañas, seis disposiciones de campo, diez títulos de sección, doce tamaños de letra y un panel de Propiedades que cambia de ancho en cada modo. Es lo que hace que parezca hecha a trozos, y lo que hace que cada pantalla nueva vuelva a desviarse.
3. **Paneles que parecen documentación** (UI2-21 a UI2-26): párrafos de cien palabras en un panel de 300 px, etiquetas con el nombre del campo del fichero, un «?» por campo y letra monoespaciada para texto corriente.

En total, **38 hallazgos: 12 altos, 20 medios y 6 bajos**, más los 34 de la lectura del código, que en buena parte son la causa de los del segundo grupo.

## 3. Hallazgos

Entre corchetes, el hallazgo de `auditoria-ui-2/codigo.md` que da el fichero y la línea.

### 3.1 Roto a la vista

**UI2-1 · alta · En Cargas, la lista de casos del navegador sale con las filas pisadas.**
- Los ids con guion se parten en dos y tres líneas («W+X-» / «e», «IMP-» / «X(G)») y cada fila invade la siguiente; los nombres se cortan («Viento +X, excentri…»). Con viento, sismo e imperfección la vivienda tiene 24 casos; de los 16 que caben en la pantalla, salen así los ocho de la imperfección y seis de los ocho del viento.
- La fila es un `.arbol-fila` con el id en un `span.mono` que se puede partir.
- **Propuesta:** el id sin partir, y los casos del programa agrupados y plegados («Viento · 8», «Imperfección · 8», «Sismo · 4»): el usuario no los edita.
- Captura: `01-casos-navegador.png`.

**UI2-2 · alta · En Deformada, la gráfica «Perfil del maestro» está descuadrada.**
- Los rótulos de cota y de valor se pisan arriba a la izquierda, la curva de |uy| se corta por la derecha del panel y tres cuartas partes de la caja quedan vacías (`pantallas/Desplomes.tsx:233`).
- **Propuesta:** márgenes para los rótulos, la escala al rango de las dos curvas y el eje de cotas a la altura del edificio.
- Captura: `02-perfil-maestro.png`.

**UI2-3 · alta · En las tablas del panel inferior, la fila elegida no se resalta, y la cabecera se pierde al desplazar.** [E-24, E-25]
- Comprobado en el navegador: con la segunda fila de Comprobación · Pilares elegida, su fondo es el del cebreado. El hover, además, le quita el tinte a cualquier fila.
- La cabecera no es fija: con la tabla desplazada 400 px queda fuera de la vista.
- Captura: `03-fila-elegida.png` (la fila elegida es P2).

**UI2-4 · alta · Menús y paneles flotantes que se salen o se pisan.** [E-26, E-27]
- El menú «Vistas» se sale 20 px por la derecha a 1920 px (medido: de 1680 a 1940) y corta sus atajos.
- En «Opciones de la vista», «Unidireccionales» toca la casilla de «Muros».
- Capturas: `04-menu-vistas.png`, `05-opciones-vista.png`.

**UI2-5 · alta · Campos y desplegables con el texto cortado, sin «…» y sin flecha.**
- En un pilar, «desde», «hasta» y «sección» («PB · Planta Baja (cimentació»); en un forjado, «planta», «material» (la flecha encima del texto) y «pp» («4,46 = hormigón + ‹»).
- «contorno» y «ábacos» enseñan las coordenadas crudas: 737 y 3 401 px de texto en un campo de 163 px.
- En la ficha de viento, «Entorno (aspereza)» se sale del diálogo por la derecha.
- **Propuesta:** en los desplegables de Propiedades, sólo el id («PB», «P30x40») con el resto en la lista; las coordenadas, fuera del campo («6 vértices · Editar…»), que ya están en el croquis y en la tabla.
- Capturas: `06-propiedades-pilar.png`, `07-ficha-forjado.png`.

**UI2-6 · media · Etiquetas y títulos cortados.** [E-29]
- «ábacos en p…» y «punto de pa…» (96 y 78 px en una columna de 74).
- El título de Propiedades en Comprobación: «Z-CUB-2 · vano 1 · P2…».
- El nombre del proyecto a 1366 px, «Vivienda u…», junto a un buscador de 270 px.

**UI2-7 · alta · Textos sin tildes y con «>=» en Comprobación · Vigas.**
- «Separacion maxima entre estribos», «Armadura minima traccion», «Momento resistente MRd >= Md». Vienen de los módulos copiados (`src/comprobaciones/concreta/lib/calculations/rcBeams.ts:361, 388, 460`), que no se editan. Una búsqueda de palabras sin tilde da 25 cadenas en seis de esos módulos, sin revisar una a una.
- También en el adaptador propio: «Flexion con traccion: MEd <= MRd(N)» y «Momento minimo en la cara del apoyo…» (`src/comprobaciones/comprobar/vigas.ts:345, 358`).
- **Propuesta:** las del adaptador, corregidas en su sitio; las de los módulos, por una tabla de textos al presentarlas (por el `id` de la fila), con ≥ y ≤.
- Captura: `13-comprobacion-vigas.png`.

**UI2-8 · alta · Clases de color que no existen.** [E-7]
- `text-state-bad`, `text-state-pass` y `bg-accent-subtle` no están en los tokens: los errores del segundo orden salen sin rojo y la celda activa de la armadura base no se resalta. Comprobado en el código; los estados que existen son `ok`, `warn` y `fail`.

**UI2-9 · alta · Lo que se dibuja queda tapado o cortado por lo que flota encima.**
- La pista de la herramienta activa (unos 670 px con Pilar) tapa las burbujas de los ejes de abajo, y la barrita de herramientas de la vista corta la del eje 7.
- En Resultados · Armado, las burbujas de arriba salen cortadas por el borde de la vista; en Pilares, quedan debajo de los chips.
- El rótulo «flecha máxima…» cae sobre el borde de la losa.
- **Propuesta:** que el encuadre descuente lo que flota (los chips arriba, la barrita y la pista abajo, la leyenda a la derecha), y la pista, en la barra de estado.
- Capturas: `09-pista-herramienta.png`, `14-armado-encuadre.png`.

**UI2-10 · media · Reacciones: cuatro descuidos juntos.**
- La leyenda corta deja «(Fx» como entrada.
- En Extremos, «P11ELS-C-14»: el pilar y la combinación, pegados.
- En la tabla, «pilar · PB» parte en tres líneas bajo cada objeto.
- El selector de componente es una pista gris a todo lo ancho con las seis opciones a la izquierda.
- Capturas: `10-reacciones-leyenda.png`, `11-reacciones-tabla.png`.

### 3.2 Un solo juego de componentes

**UI2-11 · alta · Las etiquetas de Propiedades y de los gestores son los nombres de campo del fichero.**
- «id», «nombre», «lib. base», «pp», «fck MPa», «b cm», en minúscula. Los diálogos de la obra y de las acciones dicen «Nombre», «Provincia», «Altitud».
- **Propuesta:** mayúscula inicial y nombre de obra («Liberaciones en la base», «Peso propio»), con la unidad en el sufijo del campo y no en la etiqueta.
- Captura: `06-propiedades-pilar.png`.

**UI2-12 · media · Un «?» por campo.**
- 12 en la ficha de un pilar y más de 15 en la de un forjado, en columna. Es ruido, y el ojo deja de verlos.
- **Propuesta:** la ayuda, al pasar por la etiqueta (subrayado de puntos), o una por grupo.

**UI2-13 · alta · El tooltip es el `title` del navegador.** [E-1]
- 260 en el código; entre 72 y 90 por pantalla, medidos. Los de la barra de herramientas son párrafos de hasta 234 caracteres, y por debajo de 1500 px son la única etiqueta de los botones de la barra superior.
- **Propuesta:** un componente `Pista` con el nombre, el atajo y una línea; lo largo, a Propiedades, que ya lo dice al activar la herramienta.

**UI2-14 · media · Letra monoespaciada para texto corriente.**
- «para los siguientes», «en CUB-S», «13 de 23», «permanente», los segmentados de la barra («Flecha», «Hacia arriba», «Aprovechamiento»), los botones «Animar» y «Parar», «Cumple» en las tablas y el nombre de la obra en su diálogo.
- Medido: del 9 al 41 % de los caracteres visibles, según la pantalla (Reacciones, 41 %).
- **Propuesta:** mono sólo para los números en columna y los ids, como decidió UI-49; nunca para palabras.

**UI2-15 · alta · El mismo control, hecho varias veces.** [E-14 a E-19]
- Ocho segmentados, cinco formas de pestaña, seis disposiciones de campo, diez títulos de sección, seis insignias, cinco teclas, nueve avisos.
- Lo que se ve: títulos en mayúsculas («QUÉ PLANTAS», «COLOR DEL SÓLIDO», «CASO ACTIVO») junto a otros en negrita normal («General», «Posición») y a cajas con leyenda (Obra, Acciones); y «Base: No | Sí» junto a «Retícula: Sí | No».
- **Propuesta:** `Segmentado`, `Pestanas`, `Campo`, `Seccion`, `Insignia` y `Aviso` únicos, y migrar pantalla a pantalla.

**UI2-16 · media · Las escalas han vuelto a abrirse.** [E-9 a E-11]
- Doce tamaños de letra (medidos en pantalla: 9,6, 10, 10,7 y 11,5 px además de los cinco de UI-49), catorce radios, ocho altos de control (botones de 14 a 45 px) y 97 rellenos distintos.
- **Propuesta:** tokens de letra, radio, alto y espacio, y una prueba que rechace otros valores, como la de textos.

**UI2-17 · media · Propiedades cambia de ancho con cada modo.** [E-28]
- 300, 320, 330, 340, 360, 380 y 400 px: en las capturas, su borde va de x = 1520 a x = 1620, y el dibujo salta al cambiar de modo.
- **Propuesta:** un ancho, ajustable y recordado.

**UI2-18 · media · El mismo estado, de tres maneras.**
- «Cumple»: píldora verde en Propiedades y en el banco, texto en mono en la tabla y «✓» en la pestaña.
- «CALCULADO», «BIEN» y «AVISO», en mayúsculas y mono.
- El foco tiene tres recetas, y los segmentados y las filas, ninguna; `.btn` no tiene estado pulsado. [E-13, E-30]

**UI2-19 · media · Cada diálogo, a su manera.**
- Altos de 420 a 930 px, así que el título cambia de sitio de un gestor a otro.
- Pies distintos: «Cancelar | Aplicar», «Abrir la tabla … Añadir», «Borrar | Aplicar».
- Secciones con tres estilos; en Casos, los títulos de grupo van 14 px más adentro que sus campos.
- En «Materiales de la obra», desplegables estrechos a la izquierda con 400 px vacíos a su derecha.

**UI2-20 · media · Lo elegido tiñe demasiado.**
- Un forjado elegido sale con la retícula en naranja grueso en planta y como una losa naranja maciza en el 3D, y sigue elegido al cambiar de espacio.
- **Propuesta:** contorno y asas, con el relleno al 15 %.

### 3.3 Paneles que parecen documentación

**UI2-21 · alta · Párrafos largos en paneles de 300 px.**
- «Material y peso» de un forjado: tres párrafos y unas 110 palabras. La nota de la rigidez «uniforme», la de la armadura base y la línea de 60 palabras bajo las tablas de Comprobación.
- «Supuestos del cálculo»: 19 hipótesis en prosa en Propiedades, con listas de 16 ids.
- **Propuesta:** una línea y «Más…»; los supuestos, en Revisión, donde ya están.
- Captura: `08-ficha-forjado-textos.png`.

**UI2-22 · media · Estados vacíos en prosa, cada uno con su fórmula.** [E-21]
- «Ninguna. Un plano DXF o DWG en gris detrás de la planta, para calcar: «Plantilla» en la barra.»
- **Propuesta:** un componente `Vacio` con una frase corta y su acción.

**UI2-23 · media · Jerga que queda.** [E-33]
- La huella («f33e21a6332d») en el navegador; `losa/ajuste` junto al aviso en Propiedades; «el aviso de A3» y «el módulo de pilares de Concreta» en Pilares.

**UI2-24 · baja · La barra de estado, en prosa.** «vivienda.json · sin guardar en ningún sitio (Guardar en mis proyectos, o Exportar) · compilado en 2,17 s y calculado en 0,67 s».

**UI2-25 · media · Líneas de más de 200 caracteres en Diagnósticos.** El texto va a todo el ancho del panel (1 900 px). Con un máximo de unos 90 caracteres se lee de un golpe.

**UI2-26 · media · En las tablas de Comprobación, texto alineado a la derecha y partido.**
- «Armado» y «Manda» van a la derecha y en dos o tres líneas, con 740 px libres al lado: la tabla se queda en 1 180 px.
- En Punzonamiento, el motivo de «No se comprueba» es un párrafo de tres líneas alineado a la derecha.
- **Propuesta:** el texto, a la izquierda; a la derecha, sólo los números; la tabla, al ancho del panel.
- Captura: `13-comprobacion-vigas.png`.

### 3.4 Espacio y composición

**UI2-27 · media · El navegador, casi vacío en Resultados y en Comprobación.**
- 248 px de ancho y toda la altura (el 13 % de la pantalla) para el alzado de «Situación», de 150 px.
- **Propuesta:** plegado por defecto en esos espacios, o con contenido propio (las piezas de la planta con su aprovechamiento, las vistas guardadas).

**UI2-28 · baja · Revisión.** Una barra de herramientas de 54 px para una sola píldora; «Índice» dos veces; las comprobaciones, repetidas en el panel derecho.

**UI2-29 · media · Comprobación deja poco dibujo.** El panel de abajo se lleva el 45 % del alto a 1080 px y la mitad a 768; y la lista de comprobaciones de la pieza sale dos veces, en Propiedades y en el banco.

**UI2-30 · baja · Inicio.** Una columna de 1 072 px con media pantalla vacía debajo; `details` del navegador; tarjetas y píldoras de plantilla. Es lo menos propio de la app.

**UI2-31 · media · La barra superior mezcla cinco estilos de botón.**
- Icono suelto, primario grande («Guardar en mis proyectos»), píldora de estado, dos de contorno e icono.
- «Ctrl  K» con dos espacios.

**UI2-32 · media · La barra de herramientas.**
- El rótulo «VISTA» sobre tres iconos y, al lado, «Vistas ▾»: dos cosas con casi el mismo nombre.
- Viento, Nieve y Sismo, con el aspecto de herramienta activa los tres a la vez.
- Iconos que no se distinguen: Pilar, Muro, Hueco y Ábaco.

**UI2-33 · baja · La barrita de herramientas de cada vista.** Diez iconos seguidos sin rótulo ni grupos; su única pista es el `title`.

### 3.5 El dibujo

**UI2-34 · media · El 3D sólido.**
- Todo en el mismo gris: «por material» da un solo color en una obra de hormigón.
- La cara de arriba de los reticulares deja ver la retícula de casetones, como si fuera translúcida.
- El cubo de vistas es un cubo alámbrico con puntos azules.
- **Propuesta:** color por tipo de pieza por defecto, cara superior lisa y cubo con las caras rellenas.
- Captura: `12-3d-solido.png`.

**UI2-35 · media · Rótulos del armado en planta.**
- Pilares: sólo 7 de 23 llevan rótulo; los demás desaparecen al chocar, sin señal.
- Vigas: «sup 2Ø12» e «inf 2Ø12 · cØ6/150 (3R)» se pisan en los nudos.
- **Propuesta:** rótulo corto con una referencia al cuadro, o el cuadro de pilares que ya está previsto.

**UI2-36 · baja · Tema oscuro.** Los rótulos sobre el 3D llevan el halo blanco del tema claro, y los mapas, la paleta clara.

**UI2-37 · baja · Los chips de cada vista tienen tres estilos:** negrita, fino más negrita («Eje 1 (propuesto)») y contorno azul para lo que se dibuja.

### 3.6 Teclado

**UI2-38 · media · Menús sin flechas y sin el foco dentro; el buscador de municipios, sin teclado.** [E-26] Además, casillas sin el color de acento en 20 sitios [E-2] y `details` con tres aspectos [E-4].

## 4. Lo que está bien

- El banco de armado de un pilar (sección a escala, alzado con los cercos, esfuerzos y comprobaciones con su barra) y el despiece de un pórtico: son lo mejor acabado de la app.
- El gestor de secciones, el alzado del gestor de plantas y el selector de punto fijo.
- El dibujo en planta: ejes con burbujas, cotas y leyenda.
- El tema oscuro, completo en todo lo recorrido.
- La paleta de órdenes y el registro de «Proceso» con su avance.
- No hay `alert` ni `confirm`, los diálogos caben en 1366 × 768 y las barras de desplazamiento tienen estilo.

## 5. Decisiones del usuario

- **UI2-a (UI2-11):** etiquetas con mayúscula inicial y nombre de obra en Propiedades y gestores. Se recomienda; cambia el aspecto de todas las fichas.
- **UI2-b (UI2-17):** un ancho único de Propiedades (se propone 340 px, ajustable y recordado).
- **UI2-c (UI2-27):** el navegador en Resultados y Comprobación: plegado por defecto o con contenido propio. **Decidida por el usuario el 2026-11-28:** en Comprobación, con contenido propio: la lista de las piezas con su aprovechamiento, para ir de una a otra con la pestaña Armado abierta abajo. En Resultados, plegado por defecto.
- **UI2-d (UI2-14):** mono sólo para números e ids. **Confirmada por el usuario el 2026-11-28:** también las secciones (30×50), las expresiones de combinación y las cotas; nunca palabras.
- **UI2-e (UI2-34):** el 3D, por tipo de pieza por defecto. **Confirmada por el usuario el 2026-11-28,** con el resto de UI2-34 (la cara superior del reticular lisa y el cubo de vistas relleno).
- **UI2-f (UI2-21):** sacar de Propiedades los «Supuestos del cálculo» y dejar los textos largos tras un «Más…».

## 6. Orden propuesto

1. **Lo roto** (UI2-1 a UI2-10): una tanda, de pocas líneas cada arreglo.
2. **Los cimientos:** los tokens de escala con su prueba (UI2-16) y los componentes únicos (`Segmentado`, `Pestanas`, `Campo`, `Seccion`, `Pista`, `Insignia`, `Vacio`; UI2-13, UI2-15, UI2-18, UI2-22). Sin esto, lo demás vuelve a desviarse.
3. **Propiedades:** etiquetas, ayudas, ancho y textos (UI2-11, UI2-12, UI2-17, UI2-21, UI2-23).
4. **Las tablas del panel inferior:** alineación, ancho y estados (UI2-26, UI2-25, UI2-14).
5. **El lienzo:** encuadre, selección y rótulos (UI2-9, UI2-20, UI2-35, UI2-37).
6. **Diálogos y gestores,** con una plantilla común (UI2-19).
7. **El 3D** (UI2-34, UI2-36).
8. **Barras, Inicio y Revisión** (UI2-27 a UI2-33).

## 7. Correcciones (2026-11-27)

El punto 1 de §6, lo roto a la vista.

- **UI2-1:** en Cargas, los casos del usuario van uno por fila con el id sin partir, y los del programa, en tres grupos plegados («Viento», «Imperfección», «Sismo · del programa · n») que se abren con un clic o al estar activo uno de sus casos (`NavCargas`, `espacios/Modelo.tsx`).
- **UI2-2:** el «Perfil del maestro» tiene márgenes para sus rótulos y arranca en la base, que no se mueve (`pantallas/Desplomes.tsx`).
- **UI2-3:** lo elegido gana al cebreado y al hover; el hover, sólo en las filas que se eligen (`.clic`, que faltaba en Comprobación y en Modal); la cabecera de las tablas del panel inferior se queda al desplazar.
- **UI2-4:** `MenuFlotante` se mide antes de colocarse y queda entero dentro de la ventana; en «Opciones de la vista», las dos columnas de casillas al ancho de su texto.
- **UI2-5:** en los desplegables de Propiedades y de la ficha de acciones, el texto se recorta antes de la flecha, que va de fondo; un campo de texto que no cabe acaba en «…» mientras no se escribe en él. **Queda** enseñar sólo el id en esos desplegables y sacar las coordenadas de «contorno» y «ábacos» del campo.
- **UI2-6:** la columna de etiquetas de Propiedades pasa de 96 a 120 px; la etiqueta y el título de Propiedades llevan su texto entero en el `title`; en la barra superior cede antes la paleta que el nombre de la obra.
- **UI2-7:** `textoApp()` pone las tildes de las descripciones que llegan sin ellas y cambia «>=» y «<=» por «≥» y «≤» (no dentro de un código). Los módulos copiados y las referencias congeladas no cambian.
- **UI2-8:** `text-state-fail`, `text-state-ok` y `bg-tint-accent` en lugar de las clases que no existían, y `--color-bg-elevated` y `--color-tint-accent` en las tres variables sin definir.
- **UI2-9 (en parte):** los márgenes del encuadre de plantas y alzados suben a 60 px arriba y 62 abajo, y las burbujas de los ejes ya no quedan bajo la pista ni bajo la barrita. **Queda** el encuadre de Armado (su caja es la de las franjas, sin los ejes) y el rótulo sobre el borde de la losa.
- **UI2-10:** la leyenda corta deja entero un paréntesis inicial («(Fx, Fy)»); el extremo, «P11 · ELS-C-14»; «pilar · PB», en una línea; el selector de componente, a su ancho.
- **Pruebas:** las de `app/` (177) y `src/pruebas/textos.test.ts`, con tres casos nuevos de UI2-7, en verde; `tsc` sin errores.
- **Comprobado en el navegador** con la vivienda, a 1920 × 1080: la lista de casos, el menú «Vistas» (de 1652 a 1912), Propiedades de un pilar, la pista de Pilar con las burbujas a la vista, el perfil del maestro, Reacciones, y en Comprobación · Vigas la fila par elegida con su tinte, la cabecera fija y «MRd ≥ Md».
- **Sin comprobar:** el encuadre de Armado en planta, la ficha de viento, el tema oscuro y 1366 px tras los cambios, y los bancos de Chrome, que pulsan en el lienzo y pueden notar los márgenes nuevos.

### 7.1 Los cimientos (2026-11-27)

El punto 2 de §6, en parte.

- **UI2-16, las escalas, con su prueba** (`src/pruebas/estilos.test.ts`):
  - letra: 11, 12, 13, 15 y 18 px. Lo que se salía pasa al paso más cercano (11,5 → 12; 10,5, 10 y 9,5 → 11; 12,5 → 13; 14 y 16 → 15), en las hojas de estilo y en las clases de los `.tsx`;
  - radios: 2, 4, 6, 8 y 12 px, y la píldora (3 → 4; 5 → 6; 7, 9 y 10 → 8; 15 → 999). Lo que flota (menús, leyenda, opciones) queda todo a 8;
  - la prueba lee las hojas y los `.tsx` de `app/src` y falla con cualquier otro valor. No entra lo que se dibuja en un SVG (el despiece, «Situación», los croquis), que va con la escala de su dibujo.
  - **Quedan** los altos de control, los rellenos y las separaciones, sin escala ni prueba.
- **UI2-13, la pista** (`app/src/componentes/Pistas.tsx`, montada en `main.tsx`): el tooltip de la app, para todo elemento con `title`, sin tocar ninguno. Al entrar el ratón o el foco del teclado se le quita el `title` mientras dura (así el navegador no pinta el suyo) y se le devuelve al salir. «Nombre: explicación» sale con el nombre en negrita y la explicación debajo, y un atajo final entre paréntesis, como tecla. Tarda 450 ms la primera y nada las siguientes al recorrer una barra.
  - **Quedan** los `title` que hacen de manual (24 de más de 110 caracteres): caben en el globo, pero su sitio es Propiedades.
- **UI2-15 y UI2-14, los segmentados:** el de la barra (`.herr-seg`) es ya como el de los paneles (`.seg`): palabras en la letra de la interfaz, lo elegido en relieve y la misma transición. La monoespaciada, sólo si todas sus opciones son ids («uz», «M11», «Fz»). El de los gestores, al mismo alto. «Base» y «Retícula», las dos «Sí | No».
- **UI2-18:** el anillo de foco de la app en los segmentados, las filas, la cabecera de la leyenda y los filtros; `.btn[aria-pressed="true"]` tiene estado («Animar», «Parar»).
- **Pruebas:** las de `app/` (177), `estilos.test.ts` y `textos.test.ts`, en verde; `tsc` sin errores.
- **Comprobado en el navegador** con la vivienda, a 1920 × 1080: la pista de «Viga» y la de «Encuadrar» con su tecla F, el `title` devuelto al salir, y las barras de Resultados y de Comprobación · Losas con los segmentados nuevos; sin errores en la consola.
- **Sin comprobar:** la pista con el teclado y en los diálogos, el tema oscuro, 1366 px y los bancos de Chrome.
- **Lo que queda del punto 2:** `Pestanas`, `Campo`, `Seccion`, `Insignia`, `Aviso` y `Vacio` únicos (UI2-15, UI2-22), los segmentados sueltos (`.chip.seg-chip`, `.fichas`, `.filtro-lista`, `.pestanas-lista`) y las escalas de alto y de espacio.

### 7.2 Estados, teclas, vacíos y pestañas (2026-11-27)

Otra tanda del punto 2 de §6.

- **UI2-18, los estados:** la píldora (`.pill`) va en la letra de la interfaz y sus textos, con mayúscula inicial: «Calculado», «Sin calcular», «No compila», «Calculando · …» en la barra; «Error», «Aviso» y «Nota» en Diagnósticos; «Bien», «Avisos» y «No aplica» en Revisión. En las tablas de Comprobación el estado es la misma píldora que en Propiedades y en el banco.
- **UI2-26 (en parte):** en esas tablas, «Armado» y «Manda» van a la izquierda, con su cabecera. **Queda** el ancho de la tabla.
- **UI2-15, las teclas:** una sola (`.kbd`, `.dib-tecla`, el pie y los atajos de la paleta, la pista). Los rótulos en mayúsculas, con un solo espaciado; los títulos de grupo de Propiedades, a 12 px como los de los diálogos.
- **UI2-22, los vacíos:** `app/src/componentes/Vacio.tsx` (lo que no hay y, más tenue, cómo se consigue; con un botón si el camino es un clic), en nueve sitios: las vistas guardadas, las plantillas, «Situación», Diagnósticos, los avisos de Comprobación, la viga sin elegir, lo elegido de una herramienta, el perfil sin diafragmas y las listas de los gestores. **Quedan** los demás párrafos `.nota` que hacen de vacío.
- **UI2-15, las pestañas:** las de la ficha de acciones y las de «Refuerzos | Cercos» usan el `Grupo` de las del panel inferior (flechas, Inicio y Fin); las segundas, sin mayúsculas.
- **Pruebas:** las de `app/` (177; dos puestas al día por los textos nuevos), `estilos.test.ts` y `textos.test.ts`, en verde; `tsc` sin errores.
- **Comprobado en el navegador** con la vivienda, a 1920 × 1080: «Calculado» y la tecla de la paleta en la barra, los vacíos del navegador y «Bien» en Revisión; sin errores en la consola.
- **Sin comprobar en el navegador:** la tabla de Comprobación con su píldora y su texto a la izquierda, las pestañas con el teclado, el tema oscuro, 1366 px y los bancos de Chrome.
- **Lo que queda del punto 2:** `Campo` y `Seccion` únicos (seis disposiciones de campo y los títulos en cajas con leyenda), los nueve avisos, los segmentados sueltos y las escalas de alto y de espacio.

### 7.3 Propiedades y títulos (2026-11-28)

Lo que quedaba a mano del punto 2 y el arranque del punto 3. Tres de estos cambios aplican una recomendación de §5 (UI2-b con 360 px en vez de 340, UI2-a sólo en la mayúscula inicial y UI2-f); el usuario las confirmó el 2026-11-28.

- **UI2-17 (decisión UI2-b, recomendada):** Propiedades mide 360 px en todos los espacios y modos (`ANCHO_PROPIEDADES`, `armazon/Disposicion.tsx`); antes, de 300 a 400. Se propusieron 340; con 360 caben sin apretar las tablas de vanos de Diagramas y las ternas de Pilares. No es ajustable todavía.
- **UI2-11 (decisión UI2-a, a medias):** las etiquetas de Propiedades y de las plantillas, con mayúscula inicial («Nombre», «Giro», «Punto fijo»), por CSS: el texto del DOM no cambia y las pruebas leen lo mismo. Un símbolo o una sigla se queda como está («x», «q», «z0», «id», «pp», «fck MPa»; `esSimbolo`, `fmt.ts`). **Queda** dar nombre de obra a las abreviadas («lib. base», «pp»), que sí cambia el texto.
- **UI2-21 (decisión UI2-f, en parte):** los «Supuestos del cálculo» de Propiedades, plegados, como el equilibrio. **Quedan** los párrafos largos de la ficha del forjado y de Armado.
- **UI2-15:** un solo título de sección (12 px, seminegrita, sin mayúsculas) en los gestores, el banco de armado, las listas, la ayuda de los casos y los menús de enganches y de opciones; las mayúsculas quedan sólo para los rótulos de la barra de herramientas. Los campos, a 28 px en todas partes.
- **UI2-23 (en parte):** fuera «el aviso de A3» y «el módulo de pilares de Concreta» de Pilares.
- **Pruebas:** las de `app/` (177) y `estilos.test.ts`, en verde; `tsc` sin errores.
- **Comprobado en el navegador** con la vivienda, a 1920 × 1080: la ficha de un forjado con sus etiquetas («Ábacos en pilares» y «Punto de paso» enteras, «id» sin tocar), y Propiedades a 360 px en Diagramas y en Pilares, con sus tablas enteras; sin errores en la consola.
- **Sin comprobar:** los gestores y el banco de armado con los títulos nuevos, Armado y Reacciones a 360 px, el tema oscuro, 1366 px y los bancos de Chrome.
- **Lo que queda del punto 2:** el `Campo` único (seis disposiciones), las cajas con leyenda de Obra y Acciones, los nueve avisos, los segmentados sueltos y la escala de espacios.

### 7.4 Avisos y campos (2026-11-28)

- **UI2-15, los avisos (E-19):** de nueve maneras a cuatro, cada una con su sitio:
  - `.msj` con su tono (`ok`, `warn`, `fail` o `neu`): el aviso dentro de un panel o de un diálogo, una caja con el fondo de su tono. Sustituye a `.ges-aviso`, `.ges-error`, `.ayuda-sin`, `.aviso-proponer`, el de Inicio hecho con utilidades y los 50 párrafos `.nota` o sueltos que sólo cambiaban el color del texto (57 sitios en 23 ficheros);
  - `.banda`: lo de toda la app, bajo la barra (no cambia);
  - `.aviso-flota`: los dos flotantes (versión nueva y «Calculado»), con la misma caja;
  - el error de un campo, bajo él (no cambia).
- **UI2-15, los campos (E-11, E-16):**
  - un solo control de texto, esté suelto (`.sel`), en un `.campo` o en un `.gp-campo`: 28 px, 13 px, el mismo borde, foco y error en una sola regla (antes, tres copias con 12 y 13 px y dos rellenos);
  - `.sel.denso` (24 px), sólo en una tabla o en una fila de varios campos: el armado del banco y los multiplicadores del forjado, que llevaban estilos en línea;
  - `.campos-lado`: la rejilla de etiqueta al lado en un diálogo, en lugar de las rejillas de utilidades de Ábacos, Alinear y Acciones, con la etiqueta como la de un `.campo`.
- **Quedan tres disposiciones, con su sitio:** etiqueta al lado (`.campo` en los paneles; `.campos-lado` y `.acc-form` en los diálogos), etiqueta encima (`.gp-campo`, en los gestores) y en fila (`.herr-campo` en la barra y el armado del banco).
- **Pruebas:** las de `app/` (177), `estilos.test.ts` y `textos.test.ts`, en verde; `tsc` sin errores.
- **Comprobado en el navegador** con la vivienda, a 1920 × 1080: el gestor de secciones, el diálogo de ábacos con un valor mal escrito (su aviso en caja roja), el flotante «Calculado» y el banco de armado de un pilar; sin errores en la consola.
- **Sin comprobar:** los avisos en los paneles (Cargas, Modal, Losas, Plantillas), la ficha de acciones, el tema oscuro, 1366 px y los bancos de Chrome.
- **Sin hacer:** la unidad «(m)» en la etiqueta de tres campos (dos pruebas los buscan por ese texto), `.acc-form` y `.campos-lado` siguen siendo dos clases, y las etiquetas de un `.campo` dentro de un gestor no llevan la mayúscula inicial.
- **Lo que queda del punto 2:** las cajas con leyenda de Obra y Acciones, los segmentados sueltos y la escala de espacios.

### 7.5 Los bancos de Chrome, el tema oscuro y 1366 × 768 (2026-11-28)

Los 22 bancos y el de la PWA, por primera vez desde la auditoría, uno detrás de otro; los que fallaron, repetidos en calma (sin el navegador de la revisión ni el servidor de desarrollo). La vivienda, recorrida en oscuro a 1366 × 768: los cinco espacios, Viento y sismo, Datos de la obra, Secciones, Revisión, el 3D, Pilares, Armado y Diagramas.

- **Pasan 21 de 23** (con la PWA). De los que fallaron en la primera tanda:
  - **i1 y v1, una regresión de verdad:** tareas largas de 105–172 ms al entrar en Resultados · Pilares. Era `TablaEnColumnas` (2026-11-24): medía el ancho natural del cuadro de pilares dos veces al montarse (el efecto y la primera llamada del observador) y otra cada vez que cambiaba de alto, y cada medida maqueta la tabla entera dentro del script. Ahora se mide una vez por contenido y el observador sólo reparte cuando cambia el ancho. En calma, i1 y v1 sin tareas largas;
  - **v2c y ct, los bancos:** el cursor caía a la misma distancia de dos enganches (el centro y la esquina de un pilar; las cotas y un cruce de ejes), y cuál ganaba dependía de la escala del encuadre, que cambió con los márgenes de UI2-9. El cursor, donde no hay empate; en ct, la cota de arriba vale desde P3 o desde el eje B, que están a la misma cota;
  - **al, el banco:** buscaba la descripción en el navegador, que desde DO2 (2026-11-08) se escribe en «Datos de la obra»;
  - **ab:** no llegó a correr (la compilación cayó con un fichero a medio editar); en calma, pasa. **f:** 3,06 s frente a 3 s con la máquina cargada; en calma, pasa.
- **Fallan, y no son de la interfaz:**
  - **v2b:** una tarea larga de 60–73 ms al escribir una celda en el reticular de 7 plantas (durante los 6,7 s de recompilar). Medido alternando con un árbol de trabajo en `5480d1b`, el commit anterior a esta auditoría: 60 y 62 ms antes, 73 y 64 ms ahora. Ya estaba; sin investigar;
  - **co6:** busca Comprobación como modo de Resultados; es un espacio propio desde el 2026-11-23 («sin adaptar» en `CLAUDE.md`).
- **Arreglado del repaso en oscuro y a 1366 px:**
  - **el encuadre en una vista baja:** con el panel de abajo abierto (Comprobación a 1366 × 768, ~300 px de vista) los márgenes de UI2-9 dejaban el dibujo en un 40 % del alto; ahora no pasan del 30 % de cada lado (`vista2d.ts`);
  - **el buscador** salía «Bus…» por debajo de 1500 px: allí dice «Buscar…», sin el atajo (sigue en su pista);
  - **los grupos de casos del programa** («Imperfección del programa · 8») se cortaban sin «…» en el navegador: cede «del programa», no la cuenta;
  - **los títulos de sección** se partían por un guion («Extremos de CUB-↵S»): el título no se parte y cede lo de la derecha;
  - **los rótulos con color propio** (los picos del mapa de armado, en azul o rojo oscuros) apenas se leían en oscuro sobre su caja: se aclaran hacia el blanco cuando el fondo es oscuro, como ya hacía el 3D;
  - **Viento y sismo preguntaba «¿Cerrar sin aplicar los cambios?» recién abierta, sin tocar nada:** comparaba con `JSON.stringify`, que cuenta el orden de las claves, y el formulario quita la zona eólica escrita que es la de la provincia (los ejemplos llevan `"zona": "A"` en Málaga). Se compara sin el orden y con esa zona quitada; prueba en `fichaAcciones.test.tsx`;
  - **en los gestores,** «material», «serie» y «tamaño» con mayúscula (la regla de CSS no llega a un `<span>` que es un contenedor flexible); **el nombre y la descripción de la obra,** en la letra de la interfaz.
- **Visto y sin tocar:** las propiedades de una viga en Diagramas dan cada combinación entera en su expresión (párrafos de seis líneas; es UI2-21); las vistas planas se dibujan bajo los chips de arriba cuando la vista es baja (el precio del 30 %); el informe de Revisión dice los estados en minúscula y sin píldora (es el HTML de `fem revisar`, byte a byte). La recarga que abortó una vez la propuesta de armado («el proyecto cambió mientras se proponía») era el servidor de desarrollo, recargando por los cambios de otra sesión.
- **Pruebas:** las de `app/` (178, con la nueva), `estilos.test.ts` y `textos.test.ts`, en verde; `tsc` sin errores. Las salidas `out_*.txt` de los bancos son las de su última pasada.

### 7.6 La monoespaciada, el navegador y Propiedades (2026-11-28)

Las decisiones UI2-c, UI2-d y UI2-e del usuario (§5) y el resto del punto 3.

- **UI2-d, la monoespaciada sólo para números e ids:** medido con un script sobre la vivienda en los cinco espacios y los modos de Resultados, con las tablas abiertas, la letra de los números salía con palabras en los títulos de sección («Planta CUB-S», «23 tramos · ternas concomitantes», «límite 1/250»), la cuenta de los grupos de casos («permanente», «uso»), las insignias de las pestañas («aviso»), las teclas («Ctrl K»), el equilibrio («bien»), los datos que salen del emplazamiento, las etiquetas de las tablas («My máx.», «Cabeza», «Suma», «Todas») y sus notas («losa», «tramo de debajo», «dominante según», «pilar»), y en «peor:» de Revisión. Ahora esas reglas van en la letra de la interfaz con las cifras tabulares (siguen alineadas), y las notas con palabras de una celda llevan `.txt`; las que son una combinación o un id siguen en mono. Tras el cambio, ninguna palabra en mono en ningún espacio (queda la huella, que es un id). Lo dibujado en SVG (croquis, gráficas) no entra.
- **UI2-c, el navegador:**
  - **en Resultados, plegado por defecto** en Losas, Pilares, Armado, Deformada, Reacciones y Modal (sólo llevaba «Situación»); Diagramas lo deja abierto, porque tiene su lista de vigas. Lo recordado por quien lo abrió manda;
  - **en Comprobación, la lista de las piezas con su aprovechamiento** (`pantallas/NavComprobacion.tsx`, debajo de «Situación»): con una pestaña, las partes de su tabla en su orden (también con «Los peores, primero»), cada una con una barra del color de su estado y su cifra, y en el título cuántas hay y cuántas no cumplen; un clic hace lo mismo que en la tabla (`elegir`), el doble clic abre su armado abajo, y la elegida en la planta se pone a la vista en la lista. Sin pestaña, los cuatro tipos para elegir uno: sus tablas no se piden hasta entonces (en el edificio de 7 plantas con sismo, pedirlas todas cuesta minutos; lo dijo la sesión de la selección en Comprobación, que hizo `587c5ef`).
- **UI2-12, un «?» por campo:** la ayuda va en el nombre del campo, con subrayado de puntos, y sale en el mismo globo al pasar el ratón o al tocarlo (`Ayuda` con `children`); no es una parada del tabulador ni se come el clic de la etiqueta, que lleva al campo. En las fichas de Propiedades y en la plantilla de las herramientas de dibujo; los diálogos (gestores, obra, acciones) siguen con su «?» hasta el punto 6.
- **UI2-11, las etiquetas con nombre de obra:** `Columna.nombre` para las que la hoja abrevia: «Referencia» (id), «Peso propio» (pp), «Libre en la base», «Libre en la cabeza», «Libre en el inicio» y «Libre en el fin» (lib. …; «Liberaciones en la base» no cabía en la columna de las etiquetas). La hoja sigue con el título corto. Los símbolos («x», «bf», «z0», «ν») se quedan.
- **UI2-21, los textos largos:** `componentes/Mas.tsx`, un «Más…» plegado (un `<details>`: el texto sigue en la página). En la ficha del forjado, el peso estimado y el peso medio con ábacos, cómo se aplican los multiplicadores y lo del terreno de una losa de cimentación van plegados; la nota de los ábacos en los pilares, en una línea.
- **UI2-23, la jerga:** fuera el código de cada diagnóstico de la lista (sigue en `data-codigo`), y en Revisión «Versión del modelo» y «Versión del motor» con 8 caracteres en vez de «Huella» y «Núcleo» con 16.
- **Pruebas:** las de `app/` (185) con cuatro puestas al día (las etiquetas nuevas, la ayuda sin «?» y la Situación de Resultados, que abre antes el navegador), las del editor, `estilos.test.ts` y `textos.test.ts`, en verde; `tsc` sin errores. Comprobado en la app con la vivienda: la lista de Comprobación (sin pestaña, Vigas y Pilares; un clic y el doble clic), las fichas de un forjado y de un pilar, sin errores en la consola.
- **Sin comprobar:** los bancos de Chrome tras estos cambios, el tema oscuro y 1366 px de la lista nueva.

### 7.7 Las tablas del panel inferior (2026-11-28)

El punto 4 de §6.

- **UI2-26, las tablas de Comprobación:**
  - las tablas del panel no pasan de 1 180 px (D-15, para no estirarlas), y con ese tope «Manda» («Apoyo de inicio, cara superior: Momento resistente MRd ≥ Md») se partía en tres líneas con 740 px libres al lado. Ahora su columna tiene un ancho de frase (entre 26 y 42 em) y la tabla puede llegar al ancho del panel: en Vigas, 1 326 px y dos líneas por fila (la frase y dónde manda), también a 1366 px sin desplazamiento horizontal;
  - el texto y los ids, a la izquierda, con su cabecera («Vano», «Tramo», «Sección», «Planta»); a la derecha, sólo el aprovechamiento;
  - en Punzonamiento, el motivo de «No se comprueba» llega hasta los dos puntos («P1 queda dentro del ancho de las vigas Z-CUB-5, Z-CUB-6»), con el texto entero en la pista de la celda y en el banco; antes eran cuatro líneas. Su armado sale como «—», porque ya lo dice el estado. Con filas de una línea, la tabla cabe en dos columnas (`TablaEnColumnas`).
- **UI2-25, Diagnósticos:** la lista va en columnas de 40 em (`.diag-lista`, columnas CSS que no parten un aviso), con el texto a 90 caracteres como mucho; en un panel estrecho, una sola columna. La frase de arriba de la pestaña («Lo que se comprueba del modelo…») sigue a todo el ancho: es de `espacios/Modelo.tsx`, que otra sesión estaba editando.
- **UI2-14:** hecho en §7.6.
- **El banco co6**, al día con el «—» del armado (sigue sin adaptar al espacio Comprobación).
- **Pruebas:** las de `app/` (185), `estilos.test.ts` y `textos.test.ts`, en verde; `tsc` sin errores. Comprobado en la app con la vivienda en tema oscuro: Vigas y Punzonamiento a 1920 × 1080 y Vigas a 1366 × 768; Diagnósticos con sus tres avisos a 1920 px.
- **Sin comprobar:** el tema claro, y las demás tablas del panel (Pilares, Armado, Reacciones), que siguen con el tope de 1 180 px.

### 7.8 El lienzo: los rótulos del armado y el de la flecha (2026-11-28)

El punto 5 de §6, en parte. **UI2-35, decidida por el usuario el 2026-11-28:** el rótulo corto (el cuadro de pilares queda como trabajo aparte, en las mejoras visuales del armado).

- **UI2-35, los pilares:** el rótulo es el pilar y sus barras longitudinales, juntas por diámetro («P1 8Ø16», «P4 4Ø20+4Ø16»; `textoBarrasPilar`, `src/comprobaciones/armado.ts`); los cercos, en su armado, abajo. Si aun así no cabe, en el mismo sitio y con menos prioridad va sólo el pilar, así que ninguno se queda sin nombre. En la cubierta de la vivienda, los 23 rotulados (antes, 7).
- **UI2-35, las vigas:** no se pisaban entre ellos, sino que en un vano corto el rótulo era más largo que la viga y se metía en el nudo, encima del pilar y de la viga de al lado. Ahora un rótulo puede llevar `largo` (m del modelo a lo largo del texto, `Texto.largo` en `escena.ts`): si a la escala del dibujo no cabe, no se pone y sale al acercarse (en la app, `vistas/rotulos.ts`; en `fem render`, `svg.ts`). Los del centro del vano, en sus tres cuartos centrales; los de una zona de apoyo, en su cuarto. Si «inf 2Ø12 · cØ6/150 (3R)» no cabe, en su sitio va «inf 2Ø12».
- **UI2-9, el rótulo de la flecha:** iba siempre a la derecha del punto y, como el extremo suele estar en un borde (la punta de un voladizo), caía sobre el borde de la losa. Ahora va hacia el interior del mapa, a un lado y arriba o abajo según dónde está el punto; los otros, de alternativa. Cambia el SVG de las figuras de uz (sólo la posición del rótulo).
- **No hecho:** UI2-37 (los chips de cada vista), UI2-20 (lo elegido) y el encuadre de Armado: están en `vistas/Zona.tsx` y `vista3d.ts`, que otra sesión tenía sin commit.
- **Pruebas:** las de `app/` (185), `src/agente/render`, `src/comprobaciones`, `estilos.test.ts` y `textos.test.ts`, en verde; en `src/agente` y `src/visor`, todas salvo la de VC5 en `alzadoResultados.test.ts`, que la otra sesión estaba escribiendo. `tsc` de la app sin errores. Comprobado en la app con la vivienda: Pilares y Vigas de Comprobación en planta, con zoom, y la flecha de Losas.
- **Sin comprobar:** el tema claro y 1366 px.

### 7.9 Diálogos y gestores (2026-11-28)

El punto 6 de §6 (UI2-19), salvo el gestor de plantas: lo estaba rehaciendo otra sesión a la vez (de la prueba de uso del mismo día: filas con el nombre, el control y una nota corta, y una frase con lo que va a pasar), que propone llevar ese patrón a los demás gestores después de su commit.

- **El título, en el mismo sitio:** los diálogos ya no van centrados en la pantalla sino colgados a la misma altura (`--dlg-arriba`, el 9 % del alto entre 16 y 96 px); centrados, el título saltaba de 282 a 339 px de un gestor a otro. Los que ocupan casi toda la pantalla (figura, armado, capas) siguen centrados.
- **Los gestores, del mismo alto:** 640 px (o lo que quepa); antes, de 414 a 528 según el contenido, y el pie saltaba con el título. Medido a 1000 × 720: Secciones, Materiales y Plantas, arriba a 65 px y 639 de alto los tres.
- **Un pie:** lo de la pieza a la izquierda («Abrir la tabla», «Borrar», «Duplicar») y, a la derecha, «Cancelar» junto al principal, como ya tenían Datos de la obra y Viento y sismo. Secciones, Materiales y Casos no tenían «Cancelar»: con «Aplicar» apagado sólo se salía por la X.
- **Una sección:** las cajas con leyenda de Datos de la obra y del emplazamiento (también en Viento y sismo) pasan al estilo de las de los gestores: el título encima y una raya entre una y otra. En los gestores, los títulos de grupo del formulario iban 14 px más adentro que sus campos (Casos); ahora, alineados.
- **Sin «?» por campo** (el resto de UI2-12): la ayuda va en el nombre del campo, con su subrayado de puntos, en el emplazamiento, Viento y sismo y los gestores de secciones y materiales. Las casillas largas («Segundo orden global (P-Δ): amplificar…») la llevan en su nombre corto. «tipo» del gestor de materiales, «Tipo».
- **Materiales de la obra:** los desplegables, al ancho del formulario (iban a su ancho natural, con 400 px vacíos a la derecha); «Cambiar también las piezas existentes», debajo.
- **Queda:** el encabezado «Datos · casos» del formulario dentro del gestor de casos (la otra sesión añade a `FormularioObjeto` la opción `sinTitulo`), el gestor de plantas y el patrón de filas en los demás gestores, y los diálogos pequeños de `Dialogos.tsx` (borrar, copiar, renumerar, ábacos, alinear), con su `.dlg-et` de título.
- **Pruebas:** las de `app/` (190, con una puesta al día: las ayudas de la ficha de acciones se cuentan en el nombre de cada campo), `estilos.test.ts` y `textos.test.ts`, en verde; `tsc` de la app sin errores. Comprobado en la app con la vivienda a 1000 × 720 en tema oscuro: Secciones, Materiales, Plantas, Casos, Datos de la obra y Viento y sismo.
- **Sin comprobar:** el tema claro y los bancos de Chrome.

### 7.10 Teclado (2026-11-28)

UI2-38 entero.

- **Los menús** (`MenuFlotante`: «⋯», «Calculado ▾», «Vistas ▾» y los grupos plegados de la barra), como un botón de menú de WAI-ARIA: al abrirse el foco va dentro, a la opción marcada (la disposición de las vistas) o a la primera; ↓ y ↑ las recorren en ciclo sin las deshabilitadas, Inicio y Fin van a los extremos y una letra, a la siguiente que empieza por ella; Tab cierra; ↓ o ↑ en el botón lo abren; usar una opción o Esc devuelven el foco al botón (un diálogo que se abra lo coge después). Las opciones sin papel (las herramientas de un grupo plegado) reciben `menuitem`.
- **El buscador de municipios** (`Emplazamiento.tsx`, en Datos de la obra y en Viento y sismo), como la paleta: un `combobox` con `aria-activedescendant`; ↓ y ↑ recorren la lista (saltando el rótulo «En otras provincias»), Intro elige sin aplicar el diálogo y el foco pasa a «Cambiar». La opción marcada lleva `aria-selected` (antes, `false` fijo) y el ratón la mueve.
- **Las casillas y los radios,** con el color de acento en toda la app (una regla para `input[type=checkbox|radio]`); las de `.chk`, `.opcion` y `.ficha` ya no lo repiten.
- **Un solo plegable:** todo `<details>` va sin el marcador del navegador y con el mismo chevrón, que gira al abrir (una máscara SVG del `ChevronRight` de la barra), y con el anillo de foco; «Más…» (`.mas`) es un enlace y no lo lleva. Antes había tres: el marcador nativo (Inicio y el glosario de los gestores), «▸» que giraba (grupos plegados del formulario) y «▸ »/«▾ » por `content` (equilibrio y supuestos del cálculo). El chevrón del botón «Datos de los N» de Propiedades, con la clase `giro` en vez del giro en línea.
- **Pruebas:** `app/src/test/menuTeclado.test.tsx` (nueva) y una más en `fichaAcciones.test.tsx`; las 195 de `app/`, `estilos.test.ts` y `textos.test.ts`, en verde. Comprobado en la app con la vivienda (1024 × 768, tema oscuro): el menú «⋯» con ↓ y Fin, el buscador con ↓ ↑ e Intro, el acento de las casillas de Datos de la obra y los plegables de Propiedades y de Inicio.
- **Sin comprobar:** el tema claro y los bancos de Chrome.

### 7.11 El 3D (2026-11-28)

El punto 7 de §6: UI2-34 (con la decisión UI2-e) y UI2-36.

- **Color por tipo de pieza, por defecto** (`Color3D` `"tipo"`, `Paleta3D.solido`): pilares en gris azulado, vigas en arena, losas en gris claro, paños en ocre, muros en verde gris y barras en azul acero, con su versión para el tema oscuro; los casetones y los apoyos, como antes. «Por material», «Por sección» y «Por planta» siguen en «Opciones de la vista». En las vistas guardadas, `color3d` admite `"tipo"` y se omite cuando es el de por defecto (esquema regenerado); una vista guardada sin `color3d` sale ahora por tipo, no por material.
- **La cara de arriba del reticular, lisa** (`src/visor/solido.ts`): ya no lleva los ejes de los nervios, que se veían como una retícula de casetones; sólo queda el contorno de los ábacos. Los nervios se ven por debajo y en planta. Prueba en `solido.test.ts` (falla con el código de antes).
- **El cubo de vistas, relleno:** caras opacas sombreadas según su orientación (en claro, la de arriba la más clara; en oscuro, la que más se acerca al color del texto), la cara o la esquina bajo el cursor con el acento, y sin los puntos azules fijos en las esquinas: la esquina se marca al pasar por ella.
- **UI2-36, el tema oscuro:** los rótulos del 3D ya llevaban el halo del color del fondo y los mapas de las losas la rampa aclarada (R-28); faltaban los pilares por N o ν y las clases de Comprobación en el sólido, que salían con la paleta clara. Ahora pasan por `rellenoTema`, como la planta, y se rehacen al cambiar de tema.
- **Pruebas:** las 195 de `app/`, `solido.test.ts`, `esquema.test.ts`, `estilos.test.ts` y `textos.test.ts`, en verde; `tsc` sin errores. Comprobado en la app con la vivienda en los dos temas: Modelo en sólido, el cubo con el cursor encima y Resultados · Pilares en 3D.
- **Sin comprobar:** los bancos de Chrome (i3 mide el sólido).

### 7.12 Barras, Inicio y Revisión (2026-11-28)

El punto 8 de §6 (UI2-28 a UI2-33; UI2-27 estaba hecho en §7.6).

- **UI2-32, la barra de herramientas:**
  - el rótulo del segmentado es «Vista activa» y el menú de al lado, «Disposición ▾» (antes, «Vista» y «Vistas ▾»);
  - Viento, Nieve y Sismo, ya puestos en la obra, ya no llevan el resaltado de la herramienta en uso: llevan un punto verde junto al icono (`Herramienta` con `puesto`, `.herr-puesto`), y su pista acaba en «Ya está en la obra»;
  - iconos nuevos para Pilar (un prisma estrecho y alto), Muro (un paño ancho y bajo) y Hueco (un forjado en perspectiva con el hueco y su aspa). El Ábaco sigue en planta, con su cuadrícula. Antes, los cuatro eran un rectángulo con algo dentro;
  - los atajos se escriben «Ctrl+K», como en las pistas (en la paleta, el menú de disposición y el buscador ponían «Ctrl K»).
- **UI2-33, la barrita de cada vista:** cuatro grupos separados por su raya, con `role="group"`: ratón y encuadre (Elegir, Desplazar, Orbitar y Encuadrar), lo que se ve (rejilla, ejes, plantilla DXF; en el 3D, proyección, caja y opciones), medir, y las vistas guardadas. Los enganches de la planta siguen delante.
- **UI2-29, Comprobación:**
  - el panel de abajo se abre con el 40 % del alto bajo la barra (antes, 440 px o la mitad: 383 px a 1080);
  - en Propiedades, de las comprobaciones de la pieza sólo salen la que manda y las que no cumplen o avisan, hasta 6, con «Ver las N en «Armado»». Todas, con dónde y con qué combinación, en el banco (`TablaFilas` con `resumen`).
- **UI2-28, Revisión:**
  - sin barra de herramientas (`Disposicion` con `herramientas={null}`): la vuelta a Resultados, el título, la píldora y la versión del modelo van en una cabecera fija sobre el informe (`.revision-cab`);
  - sin Propiedades: repetían la identidad y la tabla de sensatez, que ya están en el informe;
  - el navegador se llama «Informe» y lleva el índice una vez. Bajo «Comprobaciones de sensatez» cuelgan sólo las que no salen bien, con su píldora.
- **UI2-30, Inicio:**
  - centrado también en alto (`my-auto`): con pocos proyectos quedaba media pantalla vacía debajo;
  - los ejemplos, en una lista dentro de una caja, como «Mis proyectos» (eran tarjetas sueltas);
  - las etiquetas y el recuento, con la píldora de la app;
  - «¿Cómo se instala?» y «¿Y un proyecto exportado?», con «Más…» de la app, no con el `details` del navegador.
- **UI2-31, la barra superior** (la había limpiado la otra sesión): «Guardar en mis proyectos» deja de ser primario (competía con Calcular) y «Ctrl+K» lleva el «+».
- **Pruebas:** las 195 de `app/` (una puesta al día en `pantallas.test.tsx`: el índice de Revisión sólo cuelga las comprobaciones con avisos; y otra comprobación en `comprobacion.test.tsx` para el resumen de Propiedades), en verde. `tsc` de la app sin errores.
- **Comprobado** en la app con la vivienda: la barra de Modelo y de Cargas, la barrita de la planta, Revisión, Inicio a 1920 × 1080 y Comprobación.
- **Sin comprobar:** el tema claro y los bancos de Chrome. i2 y perfil buscan `aria-label^="Disposición"`, que no cambia.

### 7.13 Lo que quedaba suelto (2026-11-28)

Lo que los apartados anteriores dejaron como «queda», salvo las cajas con leyenda (hechas en §7.9) y lo del lienzo de §7.8.

- **UI2-16, los altos y los espacios con su escala:** `estilos.test.ts` gana dos pruebas, para las hojas de estilo y para los valores a mano de los `.tsx` (clases con corchetes y objetos `style`):
  - **espacios** (`padding`, `margin`, `gap`): 0, 1, 2, 4, 6, 8, 10, 12, 14, 16, 20, 24, 28 y 32 px; lo que pasa de 32 es maquetación (sangrías, el hueco del icono del buscador) y no entra;
  - **altos y anchos** (`height`, `min-height`, `width`, `min-width`) hasta 48 px: por debajo de 20, marcas, iconos y separadores (1 a 18, pares); 20 la insignia, 24 lo denso (`.sel.denso`, `.btn-sm`, la hoja), 28 el control (campos, botones, filas de lista, los botones de icono), 32 las filas de un menú y de la lista de un desplegable, 36 las pestañas, las cabeceras y `.btn-grande`, 44 la barra superior;
  - **cómo se llevó:** con un script determinista, unos cien valores impares (3, 5, 7, 9, 11 px…) bajan al par de debajo, 1 px como mucho; los altos de control de 22, 26, 30, 34 y 38 px van al más cercano de la escala (con excepciones a mano: las filas de un menú y de un desplegable, a 32; `.btn-grande`, a 36). En los `.tsx`, los botones de 22 px pasan a 24 (`.btn-sm`), los del banco de armado de 26 a los 28 de `.btn`, y los `mt-[3px]` de las casillas, a `mt-0.5`. Lo que se dibuja en un SVG no entra.
- **UI2-15, los segmentados sueltos:** había dos cosas con el mismo nombre. Un segmentado es uno de varios: «Todos | Inferiores | Superiores» de los refuerzos (`.filtro-lista`, hecho a mano) es ya un `.seg`. Un interruptor se enciende: «Malla» y «Ver aquí» de las vistas (`.chip.seg-chip`), las fichas de Propiedades (`.fichas`) y `.btn[aria-pressed]` llevan el mismo estado encendido (el tinte y el color de texto del acento), como las herramientas activas. «Refuerzos · Cercos» son pestañas (`Grupo` con `tablist`), no un segmentado.
- **UI2-5, el desplegable de Propiedades, cerrado, con sólo el id:** «P30x30», «PB», «CUB»; abierto, cada opción sigue con su descripción («P30x30 · rect. 30 × 30 · HA-30», «PB · Planta Baja (cimentación) (0,00 m)»), en gris (`app/src/componentes/Desplegable.tsx`). Va con el `<selectedcontent>` del select personalizable (Chrome y Edge ≥ 135): un botón que copia la opción elegida, en la que la hoja de estilo oculta la descripción. Ese botón se pone sólo donde el navegador lo entiende y se crea por DOM (React no conoce el elemento y avisa); en los demás, y en jsdom, la opción se lee igual que antes, con su texto entero. **Queda** sacar del campo las coordenadas de «contorno» y «ábacos».
- **UI2-13, las pistas que hacían de manual:** las 23 de más de 110 caracteres, a una línea con la forma «Nombre: lo que hace (tecla)»; la más larga, de 221 a 98 («Barra entre dos plantas (diagonal, tornapunta): dos clics, mejor en un alzado. Esc vuelve a Elegir»). Lo que se quita ya lo dicen Propiedades al activar la herramienta o la barra de estado: las teclas de Medir (Mayús, Retroceso), que no se decían en ningún otro sitio, van ahora en la barra de estado mientras no hay dos puntos. Ninguna pasa ya de 110 caracteres.
- **UI2-21, las combinaciones enteras en Propiedades de una viga:** en Diagramas, «En la estación» daba cada combinación con su expresión entera (párrafos de seis líneas en un panel de 360 px); ahora, su nombre, con la expresión en su pista.
- **D-15, las demás tablas del panel:** medidas con la vivienda a 1920 × 1080, el tope de 1 180 px sólo partía una, «Combinaciones de esta vista» (las expresiones en dos líneas, con 730 px libres); Pilares, Armado y Reacciones van en columnas (`TablaEnColumnas`) o no llegan al tope, y «Por caso» de Reacciones es más ancha que el panel y se desplaza. La regla de Comprobación pasa a ser la de todas: a su ancho, sin estirarse, y hasta el del panel si lo necesitan. Las combinaciones, en una línea (1 320 px, filas de 27 px).
- **Bancos:**
  - **co6, adaptado al espacio Comprobación y en verde:** al entrar sin armado se propone el de toda la obra (§8.14), y el banco comprueba que lo guardado es lo de `datosArmar` en Node («lo que falta») byte a byte; las cuatro tablas frente a Node, con el estado «No se comprueba» del punzonamiento (§8.16); la leyenda con «En planta: Aprovechamiento» (la planta abre con el armado, CO6-e); el banco de armado por doble clic, con las 25 filas del módulo; cambiar los cercos y deshacer, y sin tareas largas. Una trampa del banco: pulsar la pestaña activa del panel lo pliega (`__c.abrir` sólo pulsa si no lo está). Si falla, deja la pantalla en el informe y una captura con `CAPTURAS`.
  - **Visto con co6 (arreglado el mismo día: CO1-g, `comprobaciones.md` §8.31):** P1 de la vivienda en la cubierta tracciona en el centro y en la cabeza (N = +2,0 y +6,7 kN en ELU-PT-1). Con tracción el módulo de pilares no se llama, y la separación de los cercos (§9.5.3(3)) sólo sale de las secciones comprimidas: con los cercos del centro a 400 mm (el límite es 180) el tramo sigue «Cumple». El banco cambia los de las tres zonas.
  - **v2b, la tarea larga al escribir una celda (63–73 ms, ya estaba antes de la auditoría), arreglada:** el banco da ahora los fotogramas largos con sus scripts (Long Animation Frames) y, con `SIN_MINIFICAR=1 PERFIL=<fichero>`, el perfil de CPU del paso. Era el render de Propiedades de la losa recién cambiada, con dos trabajos repetidos y dos layouts forzados:
    - `estadoCampos` (el «*» de lo obligatorio) lee la fila una vez por campo, y cada lectura analizaba otra vez el contorno, con cientos de números (31 ms): `Lector.puntos` y `Lector.poligonos` guardan lo ya leído por su texto (`celdas.ts`; sólo lo que se lee bien, y devuelven una copia);
    - `fraccionAbacos` resolvía los ábacos de todo el edificio para una losa (10 ms): ahora sólo los suyos (`abacosDe`);
    - `useLetra` del croquis medía el SVG con `getBoundingClientRect` en un efecto de layout (19 ms de layout forzado): el ancho, del `ResizeObserver`, que avisa antes de pintar;
    - el `autoFocus` del campo de la celda forzaba el layout dentro del commit (20 ms): el foco va al fotograma siguiente, y la hoja suma a lo que se escribe la tecla que llegue antes (prueba en `hojaVarias.test.tsx`, que falla con el código de antes).

    La tarea de React, de 63–72 a 24–26 ms; en las dos pasadas con todo, ninguna tarea larga (el script más largo, 38 ms).
- **Pruebas:** las 198 de `app/`, las 521 de `src/editor`, `estilos.test.ts` (5, dos nuevas) y `textos.test.ts`, en verde; `tsc` de la app sin errores. Comprobado en la app con la vivienda a 1920 × 1080: los desplegables de Propiedades de un pilar, las tablas del panel en Pilares, Armado y Reacciones, y Comprobación.
- **Sin comprobar:** el tema oscuro y 1366 px con la escala nueva, y los demás bancos de Chrome (los altos de control han cambiado 2 px en varios sitios: alguno que mida por píxeles puede necesitar ajuste).
