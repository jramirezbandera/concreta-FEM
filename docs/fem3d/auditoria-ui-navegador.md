# Auditoría de uso manual de Concreta FEM

Revisión de la versión `9e1d5b60` en navegador integrado, con Vite local. El objetivo fue modelar, corregir y consultar una obra usando solo los controles del navegador. Se probaron 1280 × 720, 1024 × 650, 768 × 900 y 390 × 844 píxeles. Los tres últimos tamaños se revisaron en Reacciones.

**Conclusión.** Es posible completar un cálculo sencillo a mano. Los problemas más importantes aparecen cuando el dibujo parece preciso sin serlo, cuando dos vistas dan distintas alturas al mismo nivel y cuando el primer resultado no corresponde a la estructura. Los tres se pueden corregir conservando la organización actual.

## Recorridos realizados

| Tarea | Evidencia observada |
|---|---|
| Crear «Prueba UI» con teclado y pasar de Obra a Plantas | Se puede continuar sin emplazamiento. La coma decimal funciona. La vista previa sitúa N1, N2 y N3 a +3,25, +6,25 y +9,25 m. |
| Dibujar sin ejes, crear P30x30 y colocar P1 | Se pudo crear la sección en contexto. Esc salió del dibujo. Ctrl+Z retiró P1 y Ctrl+Y lo recuperó. |
| Calcular, abrir Diagnósticos y seleccionar CM | Dos casos sin carga, CM y Q. El enlace seleccionó el caso y Cargas conservó CM activo. |
| Introducir una carga puntual de gravedad en P1 | Se rechazó el intento sin magnitud. La entrada de 12,5 kN invalidó los resultados y al recalcular quedó solo el aviso de Q. |
| Consultar Reacciones e ir a Cim | La tabla separó 7,3 kN de G y 12,5 kN de CM. El plano mostró 19,8 kN para la envolvente seleccionada. |
| Recargar y volver a Mis proyectos | Se recuperaron modelo, nivel, resultados y aviso. Se volvió a Modelo, aunque se había salido desde Resultados. La obra figuraba en la lista. |
| Abrir «Pórtico de dos plantas con losa» | Se pudo leer un punto de la losa de P2 con su combinación y unidad. En Comprobación, al elegir la viga VX0-P2 se abrió su armado y se conservó la selección al terminar el proceso. |

## Prioridad alta

### 1. Una misma planta muestra dos alturas

**Reproducción.** Crear tres plantas sobre cimentación, primera de 3,25 m y restantes de 3 m. Comparar «Editar N1» con Propiedades en N1 sin selección. El primero indica 3,25 m y el segundo «Cota +3,25 m · altura 3,00 m». En Cim aparece altura 3,25 m. Con alturas iguales pasa inadvertido.

**Causa.** El [editor](../../src/editor/tablas.ts#L247) presenta la distancia desde el nivel inferior. [Propiedades](../../app/src/espacios/Modelo.tsx#L1336) imprime la altura del [modelo físico](../../src/compilador/fisico.ts#L71), medida hacia el nivel superior. Puede inducir a corregir una planta que ya estaba bien.

**Aceptación.** Usar en todas las vistas la misma altura desde el nivel inferior y nombrar el tramo. Con este ejemplo, Cim debe mostrar «—», N1 3,25 m y N2 y N3 3,00 m. Si interesa la distancia superior, ofrecerla aparte. Mantener intactas las cotas del modelo.

### 2. El origen dibujado permite colocar un pilar desplazado sin advertencia

**Reproducción.** En N1 sin ejes, con rejilla visible y los 10 tipos de enganche activos, elegir Pilares y crear la sección rectangular predeterminada. Hacer clic sobre el cuadrado de origen. En la prueba, a 1280 × 720 con Propiedades abierta, el clic en (292, 343) dejó P1 en X = −0,03 m e Y = −0,02 m. A esa escala parecía centrado. La desviación depende del zoom y del clic.

**Interpretación.** Los [enganches](../../src/editor/dibujo/enganches.ts#L4) se orientan a objetos. La rejilla y la marca del origen generan una expectativa de precisión incluso en una planta vacía. La tabla permitió descubrir el desplazamiento.

**Aceptación.** Ofrecer un enganche identificable «Origen (0,00 · 0,00)» con el imán activo. Respetar la prioridad de objetos cercanos y permitir colocación libre con el imán apagado. Verificar a dos escalas que un clic con el indicador activo guarda exactamente (0, 0). Mostrar las coordenadas finales junto a «Pilar P1» y permitir corregirlas. No redondear toda la geometría.

### 3. Resultados abre una consulta sin datos

**Reproducción.** Calcular el proyecto anterior con un solo pilar y abrir Resultados por primera vez. Se muestra «Sin losas aquí», magnitud uz y la instrucción «Clic en el mapa para leer el valor». No existe tal mapa en esta obra. Al encontrar Reacciones se ve «Sin apoyos aquí» y, esta vez, un enlace útil «Ir a Cim».

**Causa y mejora.** [El modo inicial es Losas](../../app/src/App.tsx#L79). Conservar las elecciones explícitas y, en la primera apertura sin preferencia, elegir una vista con datos de la planta o del elemento seleccionado. Reutilizar el patrón «Ir a Cim» para otros estados vacíos.

**Aceptación.** El ejemplo de un pilar abre Pilares en N1 o permite ver la reacción con una única acción explícita. El pórtico con losa mantiene su mapa. Si se solicita Losas expresamente sin tenerlas, ocultar las instrucciones imposibles y ofrecer las consultas disponibles.

## Prioridad media

| Hallazgo reproducible | Cambio y criterio para darlo por resuelto |
|---|---|
| **4. Se pide dibujar antes de completar la herramienta.** «Pilar» invita a hacer clic y solo después reclama sección. «Puntual» hace lo mismo con F. El rechazo evita crear datos incompletos, pero obliga a repetir el gesto. | Al activar la herramienta, destacar «Crear sección» o enfocar F con su unidad y signo. Mostrar «Listo para colocar» al completar los datos. El primer clic de colocación debe servir. [Validación de pilares](../../src/editor/dibujo/herramientas.ts#L236). |
| **5. Poco espacio y ayudas superpuestas.** A 1280 × 720, tras crear plantas, la tabla vacía deja unos 320 px de alto para el plano. Al dibujar, el mensaje cubre parte de la barra flotante. En Cargas también se superpone el aviso de cálculo anterior. | Al entrar en dibujo con tabla vacía, reducirla a una fila desplegable y respetar la disposición elegida manualmente. Reservar un único espacio para instrucciones. Retirar el [aviso de cálculo](../../app/src/App.tsx#L225) al empezar otra acción. Comprobar que se ven simultáneamente el imán, la instrucción y el campo requerido. |
| **6. «Calculado» en verde convive con casos vacíos.** Con CM y Q vacíos hay dos avisos en otra zona. Durante la creación también se vio «Calculado» tras el diálogo con cero barras y cero láminas. | Separar modelo vacío, cálculo terminado y comprobaciones. Mostrar «Calculado · 2 avisos» con acceso directo a Diagnósticos. Tras añadir CM y recalcular debe quedar uno. Para una obra vacía orientar al primer elemento. [Estado superior](../../app/src/App.tsx#L93). |
| **7. Las herramientas de Resultados cambian de posición.** A 1280 px Losas muestra solo iconos. Al elegir Reacciones vuelven los nombres y el puntero queda sobre Muros. Dificulta aprender posiciones y alternar consultas. | Mantener fijas las herramientas de consulta y adaptar primero los controles secundarios de magnitud y escala. Al alternar Losas y Reacciones, el mismo punto de la barra debe seguir identificando la misma herramienta. |
| **8. En ventana estrecha se pierden controles principales.** A 1024 px se pudo consultar la reacción. A 768 px la cabecera cortó Guardado y dejó fuera el estado de cálculo y el menú. A 390 px, entre los dos laterales quedaron unos 65 px de plano. | Para ventanas divididas, agrupar acciones secundarias, mantener visibles cálculo y menú, y convertir Propiedades en panel superpuesto plegable. Probar a 768 px sin desplazamiento global. En móvil priorizar consulta si se decide soportarla. [Cabecera](../../app/src/index.css#L705). |

## Mejoras de descubrimiento

**9. Guardado y salida.** El inicio explica bien el guardado local. Dentro de la obra «Mis proyectos» y «Exportar» están en [el menú de puntos](../../app/src/App.tsx#L562). En el listado, las [acciones aparecen al pasar el puntero o enfocar](../../app/src/Inicio.tsx#L359). El ejemplo indica abajo que no se guarda. Probar una ruta visible «Proyectos › nombre», un menú permanente por fila y «Ejemplo · Guardar copia» en la cabecera. La prueba es poder distinguir una copia local de un archivo descargado antes de salir.

**10. Mensajes que describen la interfaz en vez de la tarea.** «Sin pestaña» en [Comprobación](../../app/src/pantallas/Comprobacion.tsx#L1748) y «Ver los otros 1» en Diagnósticos obligan a interpretar el estado. Sustituir por «Elija una pieza en el plano» y «Ver el otro aviso». Para CM sin cargas, añadir «Añadir carga en CM» conservando la selección de caso que ya funciona.

## Orden de trabajo y validación

1. Corregir alturas y origen. Añadir pruebas con plantas desiguales y clics próximos al origen, incluyendo imán apagado y objetos cercanos.
2. Elegir resultados pertinentes y hacer visibles los avisos. Probar un pilar aislado, el pórtico con losa y una planta sin apoyos con apoyos en otra.
3. Ajustar el dibujo a la altura disponible y estabilizar las barras. Repetir con teclado y ratón a 1280 × 720 y 768 × 900.
4. Hacer una prueba sin instrucciones con personas que no conozcan la aplicación. Pedirles colocar P1 en el origen, añadir 12,5 kN en CM, explicar el aviso restante, encontrar la reacción de CM y guardar una copia. Registrar clics fallidos, peticiones de ayuda, coordenadas finales y si distinguen el caso de la envolvente. En el pórtico, pedir que identifiquen la combinación que gobierna en un punto.

**Alcance.** Inspección experta y recorridos funcionales con datos de prueba. Las prioridades reflejan impacto potencial y posibilidad de detectar el problema. No se midió frecuencia con usuarios reales. No se validaron el motor, la normativa, importación CAD, recuperación de versiones, lector de pantalla, interacción táctil real ni rendimiento de obras grandes.

## Estado (2026-12-22)

Contrastados los diez en el código y en el navegador: los diez se reproducen. El modelo y el cálculo no cambian.

| Hallazgo | Hecho |
|---|---|
| **1. Alturas** | Propiedades, la tabla del gestor de plantas y el informe de `fem revisar` dan la altura del tramo de debajo («altura 3,25 m desde Cim»; la más baja, sin altura). El modelo y `fem resumen` guardan en cada planta la que hay hasta la de encima, y así están documentados. |
| **2. Origen** | Enganche «Origen (0,00; 0,00)» en las plantas, detrás de los nudos, los vértices y los cruces y delante de los puntos medios y las caras. Con el imán apagado, el punto libre va al centímetro. Tras poner un pilar, sus coordenadas y «Corregir». |
| **3. Primer resultado** | Resultados abre el primer modo con algo que enseñar (losas, vigas, pilares, muros o reacciones), y lo que se elige a mano se conserva. Losas y Armado, sin losas, lo dicen, ofrecen los demás modos y no dan instrucciones que no se pueden seguir. |
| **4. Lo que falta** | Al activar una herramienta sin sección, valor o caso, el pie lo dice, el foco va a ese campo y, al completarlo, «Listo». |
| **5. Espacio** | Las tablas vacías se pliegan al empezar a dibujar, salvo que se hayan abierto a mano. El pie va encima de la barra de la vista, y el aviso «Calculado» se quita con la siguiente acción. |
| **6. Estado** | «Calculado» y, al lado, «N avisos», que abre Diagnósticos. Sin barras ni láminas, «Modelo vacío». |
| **7. Barra de Resultados** | Los modos no se mueven al cambiar de uno a otro (medido con los nueve a 768, 1024, 1280, 1440 y 1920 px). Ceden antes la magnitud y la envolvente. |
| **8. Ventana estrecha** | A 768 px la cabecera cabe con el guardado, el estado y el menú, y la página no se desplaza. **No hecho:** Propiedades superpuesta (se pliega con su botón) ni el móvil. |
| **9. Guardado y salida** | Las acciones de cada proyecto de la lista, siempre a la vista; en un ejemplo, «Guardar copia» también en un portátil. **No hecho:** «Proyectos ›» en la cabecera, que se quitó el 2026-11-28 a petición del usuario; sigue en el menú de puntos. |
| **10. Mensajes** | «Elija una pieza», «Ver el otro» y, en un caso vacío, «Añadir cargas en CM», que lleva a Cargas con ese caso activo. |

Pruebas: `src/editor/dibujo/origen.test.ts`, `app/src/test/obraNueva.test.tsx`, `modosConDatos.test.ts`, `dibujo.test.tsx` y `gestores.test.tsx`. Queda la prueba con personas del punto 4 de «Orden de trabajo».
