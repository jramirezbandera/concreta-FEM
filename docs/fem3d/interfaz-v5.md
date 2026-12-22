# Interfaz v5: el repaso de toda la app (2026-12-22)

## 1. De dónde sale

- **Lo que dijo el usuario:** los menús secundarios (materiales, secciones, Datos de la obra, Propiedades, las fichas de nudos y apoyos) son «muy genéricos», «no parecen de un software profesional». Quiere una interfaz «más explicativa, todo con helper claro que diga lo que es cada cosa».
- **La losa de cimentación:** no debe ser un subtipo de Forjado. Va como herramienta propia junto a Zapata, Zapata corrida y Viga de cimentación, porque mezcla partes distintas de la estructura.
- **Prototipo:** el lienzo «FEM 3D · Menús y Propiedades v5» (https://claude.ai/artifact/KDCjxRtfeTpg3fKwuMm4qG), con materiales, secciones, Datos de la obra, Propiedades de un pilar y de un apoyo, y la barra de Modelo por grupos.
- **Ampliado el mismo día:** el usuario dio el visto bueno al grafismo y pidió extenderlo a toda la aplicación: todos los menús y cómo se presenta todo.

## 2. Por qué se ve genérico

- **Propiedades se genera de las columnas de las tablas** (`Formulario.tsx` con `DEF_TABLAS`). Cada campo sale como una etiqueta y una caja, en una lista, sin dibujo ni orden de lectura. Sólo el forjado, el pilar y el muro tienen algo propio debajo.
- **Los gestores dejan media ventana vacía.** La ficha es una columna de cajas y lo calculado sale como pares «E 32 837 MPa» sin decir qué es ni de dónde sale.
- **Datos de la obra es un formulario de arriba abajo:** no se ve qué está completo ni dónde está cada cosa.
- **La ayuda está escondida:** un globo al pasar el ratón por el nombre del campo. Quien no sabe que está, no la ve.
- **Los controles son genéricos:** un desplegable para el punto fijo de un pilar, seis casillas para los grados de libertad de un apoyo, una caja de texto para un giro.

## 3. Las reglas de la v5

Valen para cualquier pantalla nueva o rehecha.

1. **Cabecera de ficha:** el símbolo o dibujo de lo elegido, su tipo, su id grande y una línea con lo que lo define («P30x40 · HA-30 · de PB a CUB-S»).
2. **Lo que se escribe y lo que calcula el programa, separados.** Lo calculado va en un bloque propio, con el símbolo, qué es, de dónde sale (la fórmula o la norma) y su valor.
3. **Una línea de ayuda bajo cada campo**, corta y visible: qué es y para qué sirve. El globo queda para lo largo.
4. **Controles dibujados cuando hay un dibujo:** la sección con sus cotas, el punto fijo en una rejilla, la base y los vínculos con su símbolo, los grados de libertad como botones.
5. **Pares en una fila:** x e y, b y h, desde y hasta.
6. **Elección rápida de lo típico:** fck 25/30/35/40, giro 0°/90°, con un campo «otro».
7. **Qué cambia al aplicar:** cuántos objetos usan lo que se edita, a la vista y en el botón («Aplicar a 22 pilares»).
8. **Listas agrupadas** por familia (hormigón, acero; pilares, vigas, perfiles), con buscador, una miniatura y cuántos lo usan.
9. **Lo raro, plegado tras «Más».** Lo que casi nunca se toca no ocupa sitio.
10. **Diálogos con índice** cuando tienen más de dos partes, cada parte con su punto de estado (completa, falta algo).
11. **Herramientas por grupos con nombre** (Datos, Estructura, Forjados, Cimentación, Vínculos), como una cinta.
12. **Lo de la auditoría 2 se mantiene:** las cinco letras (11, 12, 13, 15 y 18 px), los radios y espacios de su escala, mono sólo para números e ids, los tokens de color, claro y oscuro.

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

- **Orden:** el de la tabla. V5-9 va al final porque otra sesión trabaja ahora en esos ficheros.
- **Lo que no cambia:** el modelo, el cálculo, las operaciones del editor y los textos de las consultas. Es presentación.

## 5. Criterios de cada tramo

1. Pasan las pruebas de `app/`; las que miran un texto o un nombre accesible se ponen al día sólo si el cambio lo pide.
2. Mirado en el navegador a 1920 × 1080 y a 1366 × 768, en claro y en oscuro: nada cortado, pisado ni fuera de la ventana.
3. Mirado con un edificio grande (el cine del usuario), donde haya listas o dibujos que crezcan.
4. Sin tamaños de letra, radios ni espacios fuera de la escala (`src/pruebas/estilos.test.ts`).
5. Ningún texto nombra software comercial.
6. Los bancos de Chrome que tocan esa pantalla, en verde.

## 6. Estado

- **V5-0, hecho:** `app/src/componentes/ficha.tsx` y `ficha.css`.
- **V5-1, hecho:** los gestores de materiales y de secciones. Secciones: lista por forma con su miniatura y cuántos la usan, la sección acotada como en un plano, las medidas con su nombre y lo que son, y «Lo que usa el cálculo» con qué es cada valor. Pasan las pruebas de los gestores; mirados en oscuro a 1680 × 1000 y a 1366 × 768.
