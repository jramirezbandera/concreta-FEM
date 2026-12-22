# Concreta FEM · Segunda auditoría de uso manual en navegador

Versión `d00ec684` · Comparación con la [primera auditoría y sus correcciones](auditoria-ui-navegador.md). Pruebas sobre obras desechables en Vite local, con ratón y teclado, sin órdenes al agente para construirlas. Se revisó el código después de las interacciones.

**Decisión recomendada.** Priorizar la confirmación de datos al guardar, la representación de cargas coincidentes y la separación entre consultar y modificar el armado. Los tres problemas se reproducen sin cometer un error de modelado. El primero pierde una edición, el segundo dificulta leer lo aplicado y el tercero modifica la obra al navegar.

## 1. Qué ha cambiado desde la primera auditoría

| Nº | Prueba repetida | Dictamen en el recorrido probado |
|---|---|---|
| 1 | N1 de 3,25 m, N2 y N3 de 3 m | Corregido. Propiedades dice «altura 3,25 m desde Cim». Cim se identifica como la más baja. |
| 2 | Primer pilar sin ejes y con imán | Corregido. «Pilar P1 en (0,00; 0,00) m» y «Corregir». Al volver a hacer clic en P1 se rechaza el duplicado. |
| 3 | Abrir Resultados con P1 como única pieza | Corregido. Abre Pilares. Losas ofrece «Ver Pilares» y «Ver Reacciones» si se elige expresamente. |
| 4 | Activar Pilar, Viga, Barra y cargas sin datos | Mejorado. El foco va al dato requerido. Queda una discrepancia entre lo escrito y el mensaje hasta confirmar el campo, véase H8. |
| 5 | Espacio para dibujar | Mejorado. Se pliega la tabla vacía y la instrucción queda por encima de los iconos. Todavía reaparece el aviso de cálculo sobre los controles, véase H11. |
| 6 | Obra vacía y casos sin carga | Corregido en la prueba. «Modelo vacío», después dos avisos y uno tras cargar CM y recalcular. Para los diagnósticos de distinta clase, véase H7. |
| 7 | Cambiar entre las nueve consultas | Corregido a 1280 px. Los bordes izquierdos de Losas, Vigas, Pilares y Reacciones permanecieron en 8, 112, 157 y 352 px. |
| 8 | Cabecera a 768 px con nombre largo y avisos | Cabe. El plano todavía compite con los paneles. Móvil sigue pendiente, fuera del alcance declarado de la primera corrección. |
| 9 | Acciones de proyecto y copia de ejemplo | Visibles en escritorio. Se respetó la decisión previa de mantener «Mis proyectos» en el menú. El guardado con campo activo requiere otra corrección, H1. |
| 10 | Mensajes y enlaces | Corregido en los casos revisados. «Ver el otro», «Añadir cargas en CM» con CM activo y «Elija una pieza». |

## 2. Hallazgos de prioridad alta

### H1 · Ctrl+S deja fuera el valor que se está editando

**Reproducción controlada en la vivienda unifamiliar.** Guardar una copia local con el pilar P8 en X = 9,09 m. Recargar, buscar P8 con Ctrl+K, seleccionar el contenido de X y escribir 9,15. Mantener el foco en X. Pulsar Ctrl+S y comprobar el estado antes de recargar.

| Acción después de escribir 9,15 | Cabecera | Historial antes de recargar | X tras reabrir P8 |
|---|---|---|---|
| Ctrl+S en X | Guardado | Nada que deshacer | **9,09 m** |
| Intro en X, esperar a Guardado | Guardado | P8 · x = 9,15 | **9,15 m** |

Se pierde el último cambio de 6 cm. El [formulario](../../app/src/editor/Formulario.tsx#L459) conserva un borrador hasta perder el foco o pulsar Intro. El [atajo global](../../app/src/App.tsx#L337) pide guardar el proyecto sin confirmar primero el borrador.

**Corrección y prueba.** Mientras haya un borrador distinto del dato aplicado, indicar «Edición pendiente». Ctrl+S debe validar, aplicar y esperar a que se guarde la nueva revisión. Si el dato es inválido, conservar el texto y enfocar el error. Repetir con Enter, Tab, Ctrl+S, Esc y recarga. Comprobar que solo hay un paso de deshacer y que Esc conserva el valor anterior. Probar también en tablas y diálogos con botón Aplicar, respetando su confirmación explícita.

### H2 · Dos cargas sobre un mismo paño parecen una sola

En un forjado L1 con hueco, aplicar dos veces 3 kN/m² de gravedad al paño completo bajo CM. Diagnósticos detecta correctamente que CM-4 es igual a CM-3. Abrir CM-4 desde el aviso, cambiar a 2 kN/m², pulsar Tab, plegar Diagnósticos y quitar la selección.

| Estado | Plano a 1280 × 720 | Resumen de superficie | Diagnósticos tras compilar |
|---|---|---|---|
| 3 y 3 kN/m² | Solo CM-3 ↓ 3 | 2 cargas, 168,9 kN | Detecta la repetición |
| 3 y 2 kN/m² | Solo CM-3 ↓ 3 | 2 cargas, 140,8 kN | 0 |

La segunda combinación puede ser intencionada. El problema es que el plano parece indicar 3 donde se han aplicado 5. Al hacer clic en el paño se abrió CM-3. Desde el enlace L1 se puede acceder a todas sus cargas. La [representación por carga](../../src/agente/render/modelo.ts#L900) y la [leyenda](../../src/agente/render/modelo.ts#L977) merecen revisión conjunta. No se detectó una pérdida de cargas en el resumen.

**Corrección y prueba.** Para el mismo caso, área y dirección, mostrar «↓ 5 kN/m² · 2 cargas» y permitir elegir CM-3 o CM-4. Si el solape es parcial, distinguir las zonas o indicar la lista bajo el cursor sin extrapolar la suma a todo el paño. Probar también cargas de sentido contrario, dos casos distintos y dos escalas. Mantener el aviso por duplicado exacto.

### H3 · Entrar en Comprobación propone y guarda armado automáticamente

Con la obra manual calculada, abrir Comprobación sin elegir pieza ni pulsar Proponer. Se inicia el proceso de cinco etapas. Al acabar, «Armado propuesto: lo que falta en la obra» aparece en Deshacer y el estado vuelve a Guardado. Ctrl+Z deja ocho vanos sin armado. Salir y regresar en la misma sesión respeta ese cambio. Tras recargar, volver a Comprobación vuelve a generar el armado. La tabla pasó a ocho vanos que cumplen y cero sin armar.

Es un [comportamiento intencionado](../../app/src/pantallas/Comprobacion.tsx#L1409) con un efecto poco evidente para quien abre la pantalla para inspeccionar lo existente. El botón Cancelar explica al pasar el puntero que los tipos terminados se conservan. Se comprobó el texto, no se midió una cancelación parcial.

**Corrección y prueba.** Abrir mostrando el estado existente y ofrecer «Proponer lo que falta» con alcance y número de piezas. Alternativamente, ofrecer la propuesta como vista previa separada hasta «Aplicar». Visitar, salir y recargar sin aceptar debe conservar datos e historial. Si se aplica, mantener el deshacer agrupado. Diferenciar claramente armado existente, propuesto y aceptado.

## 3. Hallazgos de prioridad media

| ID | Reproducción y efecto | Criterio de aceptación |
|---|---|---|
| H4 · Deshacer deja confirmaciones antiguas | Crear P2, pulsar Ctrl+Z sin salir de Pilar. P2 desaparece, Rehacer ofrece P2 y Propiedades sigue mostrando «✓ Pilar P2 · Ctrl+Z». Deshacer ya apunta a P1. Repetido con un hueco con cuatro zunchos, cuando el siguiente Ctrl+Z ya eliminaría L1. | Invalidar la [confirmación de herramienta](../../app/src/dibujo/Plantilla.tsx#L266) al cambiar el historial. Mostrar «Deshecho» y la acción real de Ctrl+Y. Probar sin mover el ratón. |
| H5 · El plano se mueve entre colocaciones | Sin ejes y con Pilar activo, el origen estaba cerca de (173,548) px. Después de crear P1 pasó a (416,377). Repetir en el mismo píxel creó P2 en (−3,32, −2,33) m. Al generar ejes de 6 × 5 m con P1 presente, Encuadrar dejó fuera los dos cruces superiores. Hubo que alejar con la rueda. | Conservar cámara durante una orden repetitiva. Dar acceso a «Ver toda la retícula» y verificar que incluye las cuatro intersecciones, incluso si solo hay una ocupada. Mantener el rechazo de duplicados cuando se apunta a P1. |
| H6 · La recuperación puede saltarse trabajo válido | Cambiar los puntos de V1 a `0 0; 0 0` y salir con Tab. Se guarda la geometría, aparece «No compila» y se puede reparar. Tras recargar, Deshacer está vacío. [Versiones](../../app/src/armazon/Versiones.tsx#L101) ofrecía la apertura reciente y el inicio de dos plantas, sin una instantánea identificable inmediatamente anterior al error. Recuperé V1 a mano con `0 0; 6 0`. | Conservar el borrador inválido para poder repararlo y ofrecer «Volver al último modelo que compiló» con vista previa y fecha. Para dos puntos consecutivos idénticos, avisar junto al campo antes de abandonar la ficha. |
| H7 · Un error, un aviso y una selección obsoleta | Copiar V1 a N2 vacía, sin continuidad de pilares. Al compilar, «Sin errores ni avisos». Al calcular, el panel muestra un error de pieza sin apoyo en N2 y un aviso de nudos en Cim, pero el resumen indica cero avisos. El enlace V1-N2 abre su ficha sin cambiar la planta N1. Tras deshacer y recalcular queda «No hay ningún objeto V1-N2», incluso en 3D. | Distinguir «compilado» de «calculado». Contar por separado errores y avisos incluso cuando coinciden. Enlazar a «Ver V1-N2 en N2» y limpiar la selección al desaparecer el objeto. Tras deshacer, el cálculo debe volver a completarse, como ya ocurrió. |
| H8 · Campo de carga y dibujo discrepan | En Puntual, F muestra 12,5 y el pie sigue pidiendo escribir la fuerza. Un clic sí la aplica. En Lineal, escribir `abc` y hacer clic en P1 avanza al segundo punto aunque falta Q. Al corregir con ambos puntos definidos, el primer Intro deja «Listo» y el segundo crea CM-2. | Mostrar «Valor inválido» o «Intro para confirmar» según el estado. Conservar puntos válidos, indicar cuántos hay y ofrecer «Finalizar trazado». Probar magnitud vacía, texto, decimal con coma y corrección tras dos puntos. |
| H9 · Modal remite al formato del agente | Sin sismo, Resultados → Modal pide escribir `"acciones": { "sismo": {} }` en el modelo. El texto [procede de la consulta](../../src/compilador/consultas.ts#L1745). La interfaz ya dispone de Cargas → Sismo. | Ofrecer «Configurar sismo» y explicar que se necesita recalcular. Permitir volver a Modal tras completar los datos. Reservar la configuración JSON para detalles técnicos. |
| H10 · El recuento de zapatas mezcla tipos y estados | Crear dos aisladas, una corrida y VC1. Comprobación → Zapatas muestra «0 de 4 zapatas cumplen» y «4 sin armado». La tabla incluye VC1, una viga de atado. El lateral indica 0 que cumplen y 0 que no cumplen. Falta tensión admisible y se ofrece Datos de la obra. El plano permanece en N1 aunque las piezas están en Cim. | Mostrar «3 zapatas y 1 viga · 4 pendientes», diferenciar sin datos de incumplimiento y ofrecer «Ir a Cim». Mantener el enlace a terreno. Revisar [recuento y título](../../app/src/pantallas/Comprobacion.tsx#L1595). |
| H11 · El aviso de cálculo reaparece al editar | Tras crear la retícula y recuperar resultados guardados, apareció «Calculado» en modo Pilar aunque no se pidió calcular de nuevo. En la vivienda al abrir, el aviso inferior también invadía la barra flotante. | Distinguir recuperación automática de un cálculo pedido. No lanzar un aviso flotante sobre el dibujo activo. Mantener el acceso a Resultados desde la cabecera. |

### Otros ajustes de uso

- **H12 · Precisión de los campos.** Después de Copiar V1 y desplazar V5 en −0,25 m, Puntos mostró `0 1,1224373576309794; 6 1,1224373576309794`. Facilitar una lectura breve y desplegar precisión completa al editar. Entrar y salir del campo sin cambiarlo debe conservar exactamente la geometría.
- **H13 · Ventanas estrechas.** A 768 × 650 la cabecera cabe, pero parte de la barra de herramientas exige desplazamiento y los selectores pisan referencias del plano. A 390 × 844, con P8 seleccionado y Tab, quedan unos 65 px de plano y la ayuda de cota invade Propiedades. Priorizar el modo dividido de escritorio. Si se admite móvil, abrir Propiedades como panel plegable y limitar la ayuda a la superficie visible.

## 4. Registro de herramientas probadas

Obra principal con tres niveles sobre Cim y primera planta a +3,25 m. Se construyó la geometría y se aplicaron las cargas desde la interfaz. La vivienda unifamiliar de 23 pilares sirvió para comprobar selección, reticulares y guardado. Los valores citados son lecturas de pantalla.

| Grupo | Operación efectuada | Resultado verificable |
|---|---|---|
| Obra, Plantas, Secciones | Introducir −2 m, corregir a 3,25 y crear P30x30 y V30x50 desde las herramientas | Bloqueó la altura negativa. Secciones específicas de 30 × 30 y 30 × 50 cm. |
| Ejes y Pilar | Retícula de luces 6 y 5 m. Ventana sobre cuatro cruces con P1 ya colocado | Cuatro ejes. Añadió tres pilares en una operación sin duplicar P1. |
| Viga y Muro | Esc después de dos puntos, luego cerrar el perímetro con Intro. Trazar M1 entre dos pilares | Cancelar no creó viga. Cuatro vigas en un paso. Muro creado, deshecho y rehecho. |
| Forjado y Hueco | Clic en recinto cerrado, repetir, abrir hueco fuera del borde y corregir solo la segunda esquina | Detectó la losa repetida y conservó la primera esquina. Creó el hueco con cuatro zunchos. |
| Ábaco | Intentar sobre maciza, sobre P8 en reticular y abrir «En todos los pilares» | Indicó el requisito de reticular, identificó el existente A4 y deshabilitó Crear al no quedar ábacos nuevos. No se creó uno desde cero. |
| Apoyo y Apoyo lineal | Colocar A1 sobre P4 en N1, deshacer tras el error y trazar AL1 en un borde | Se registró un error con A1, sin aislar su causa. AL1 generó notas sobre viga y caras de pilares. Se retiró antes del cálculo principal. |
| Zapata, corrida, viga de cimentación | Probar en N1, bajar con AvPág y colocar en Cim | Dos zapatas por ventana, corrida de M1 y VC1 de P3 a P4. Rechazó VC1 duplicada indicando su referencia. |
| Barra y Uniones | Alzado del eje 2, diagonal B1 entre Cim y N1. Clic en la marca inferior | Pasó de 18 extremos empotrados a 17 y uno articulado. Se revirtieron articulación y barra. |
| Medición | Distancia y área por centros de pilares, terminar con Intro | 6,000 m, 30,000 m² y perímetro 22,000 m. Si se apunta a una esquina, la barra identifica el enganche distinto. |
| Transformaciones | Copiar V1, mover V5 con `@0; -0,25`, girar 90°, deshacer, reflejar y revertir | Cada operación quedó identificada en el historial. Se restauró la geometría anterior. |
| Copia entre plantas | V1 → N2 sin pilares. Calcular, seleccionar el error, deshacer y recalcular | Se pudo recuperar la obra. Véase H7. |
| Puntual, Lineal, Superficie | CM-1 de 12,5 kN, CM-2 de 2,5 kN/m en 6 m, dos cargas en L1 | Panel con 12,5 kN, 15,0 kN y 140,8 kN respectivamente tras editar CM-4. |
| Por elemento y Empuje | 1,8 kN/m en V2 y empuje por la izquierda de M1, z1 de 3,25 y p0 de 15 | CM-5 y CM-6. Resumen de 9,0 kN en viga y 121,9 kN horizontales. |
| Planta, alzado y 3D | Cambiar vistas, seleccionar V1 sobre el sólido y B1 en alzado | El 3D identificó V1 y su longitud de 6 m. La selección de un objeto eliminado persistió entre vistas. |
| Resultados | Losas, Diagramas, Vigas, Pilares, Muros, Armado, Deformada, Reacciones y Modal | Se abrió cada consulta. Diagramas mostró V1, Vigas ocho piezas, Pilares cuatro tramos y Muros M1. Modal se examinó sin acción sísmica. |
| Comprobación | Entrada automática, tablas de Vigas y Zapatas, Ctrl+Z, reentrada y recarga | Se reprodujeron H3 y H10. No se verificó la validez técnica de las propuestas. |
| Paleta y cotas | Tema claro, Ctrl+K, P8, Tab, escribir 1,50 sobre 1,41 m desde eje 5 | X pasó de 9 a 9,09 m. Tras una interrupción de sesión se repitió el cambio directamente en X para las pruebas de guardado de H1. |

## 5. Verificación y alcance

- En `app/`, `node node_modules/vitest/vitest.mjs run --maxWorkers=4` terminó con **223 pruebas superadas en 52 archivos**. Es la batería existente de la aplicación. Los casos manuales descritos no se han convertido en pruebas automatizadas.
- Primera tanda recomendada de regresión en navegador real: H1 con recarga y foco, H2 con dos rótulos coincidentes, H3 con reapertura, H4 con Ctrl+Z dos veces y H7 con selección entre plantas. Comparar en cada paso el plano, la ficha, el historial y lo recuperado al reabrir.
- Prueba con personas sugerida: entregar una obra calculada, pedir identificar todas las cargas aplicadas a L1, comprobar qué piezas carecen de armado sin cambiar la obra y guardar un desplazamiento de P8. Medir si completan las tareas sin ayuda y si la copia reabierta coincide con lo que creían haber guardado.
- Quedan fuera la validación del motor y normativa, los flujos completos de importación CAD y exportación, el cálculo sísmico con datos, la restauración efectiva de versiones, lectores de pantalla, dispositivos táctiles y comparativas entre navegadores. Las prioridades son una valoración experta del impacto, no frecuencias medidas en usuarios.

## Estado (2026-12-22)

Contrastados los trece en el código y, menos H1 (probado en vitest, en la hoja y en Propiedades), H12 y H13, repetidos en el navegador después de corregirlos. El modelo y el cálculo no cambian. Pruebas: `src/visor/cargasCoincidentes.test.ts`, `app/src/test/auditoriaNavegador2.test.ts` y `app/src/test/guardarEscribiendo.test.tsx`. Los bancos de Chrome v2a, v2c, ct, i2, cargas, co6 y al, en verde. v2b está al límite de sus 50 ms por tarea desde antes: en pasadas alternadas falla a ratos con el código anterior (2 de 6, hasta 53 ms) y con éste (4 de 7, hasta 55 ms).

| Hallazgo | Hecho |
|---|---|
| **H1. Guardar escribiendo** | Ctrl+S aplica antes lo que se está escribiendo, en Propiedades y en una celda de la hoja; lo que no vale se queda en su campo con el error. Mientras tanto, la cabecera dice «Editando…» y no «Guardado». Lo mismo al ocultar la pestaña. Un diálogo con su «Aplicar» no se confirma con Ctrl+S. |
| **H2. Cargas en el mismo sitio** | Un solo rótulo con la suma y cuántas son («↓ 5 kN/m² · 2 cargas») y debajo cada una con su valor, en planta, alzado y 3D. Otro clic en el mismo sitio elige la siguiente, y Propiedades enlaza la otra. Sólo se suman las que ocupan exactamente lo mismo en el mismo caso; un solape parcial, cada una con su rótulo. |
| **H3. Armado al entrar** | **La propuesta automática se mantiene:** la pidió el usuario el 2026-11-23. Ahora se dice que está ya en el proyecto y se quita con «Quitar lo propuesto». Lo quitado o deshecho no vuelve al recargar. |
| **H4. Confirmaciones antiguas** | Con la herramienta activa, Ctrl+Z la cambia por «Deshecho: … Ctrl+Y», sin «Corregir». |
| **H5. El plano se mueve** | Con una herramienta de dibujo activa la vista no se mueve sola, salvo para enseñar algo puesto fuera de ella. «Encuadrar» incluye los cruces de los ejes mientras lo dibujado ocupe menos de la mitad de la retícula. |
| **H6. Recuperación** | Si un cambio deja el modelo sin compilar, se guarda la versión de antes, «Lo último que compilaba» (una por proyecto, y no se purga). Diagnósticos enlaza a Versiones. Dos puntos seguidos iguales se rechazan en su campo. Sin vista previa del dibujo: la versión da la fecha y lo que contiene. |
| **H7. Errores, avisos y selección** | La cabecera y Diagnósticos cuentan errores y avisos por separado. Compilado y sin calcular, Diagnósticos dice qué falta por comprobar. El enlace de un aviso cambia a la planta del objeto. Lo elegido que desaparece se suelta. |
| **H8. Campo de carga** | Lo escrito en la plantilla vale sin confirmarlo. Con un valor que no vale, el pie dice cuál es y no se pone nada; los puntos puestos se conservan. Con los puntos suficientes, «Terminar». |
| **H9. Modal** | Sin sismo, lo explica y ofrece «Configurar el sismo», que abre su ficha. |
| **H10. Zapatas** | «4 zapatas y 1 viga · 5 pendientes de los datos del terreno», y «Ir a CIM» si la planta a la vista no es la suya. |
| **H11. Aviso de cálculo** | Sólo sale tras un cálculo pedido. |
| **H12. Decimales** | Cuatro como mucho mientras no se edita el campo; al entrar, el valor entero. Salir sin cambiarlo no toca la geometría. En la hoja no se ha cambiado. |
| **H13. Ventanas estrechas** | No se ha hecho: ni 768 px ni el móvil, como en la primera auditoría. |
