# Quinta auditoría: los tres informes de Codex (F01–F29), contrastados, y el plan de arreglo (2026-12-20)

Los informes son del 2026-12-19, sobre `25ff709c` (el mismo código que se ha contrastado). Aquí está qué es real, cuánto pesa en los modelos de verdad y en qué orden se arregla. **Hechas R0, R1, R2, R-b, R3, R4, R5 y R6 (§7–§14): el plan entero.** F16 no se toca (convenio del programa).

## 1. Cómo se ha contrastado

- **Las reproducciones:** los 22 bloques de los informes, ejecutados tal cual (`auditoria-5/reproducciones/`; `bun -e "$(cat fichero)"` desde la raíz). Todos dan los números de los informes.
- **La causa:** leída en el código que cita cada hallazgo.
- **La norma:** los textos del anejo 19 del Código Estructural, del DB-SE-C y del DB-SE-AE, leídos de sus PDF oficiales.
- **Lo que pesa en modelos reales:** `auditoria-5/medir.ts` en seis ejemplos de la app y `medirVigasPilares.ts` en el cine (copia en temporales). Comprueban cada pieza con todas sus combinaciones y luego con una sola. Si una sola da más aprovechamiento que el conjunto, el filtro pierde esfuerzos. En el cine, 16 de sus 152 combinaciones y, en los vanos que salían, las 152.
- **Sin medir:** el edificio de 7 plantas de la app, y el punzonamiento, las losas y las zapatas del cine.

## 2. Veredicto

- **Los 29 se reproducen.** 27 son fallos o carencias reales; F16 es un convenio del programa y F15 no se da en el uso normal.
- **Hay un patrón, el de las auditorías 3 y 4:** algo sale «cumple» cuando parte de ello no se ha comprobado. Aquí tiene tres formas:
  - **se elige un extremo y se tira lo demás** (F07, F21, F22, F28). La cabecera de `demandas/vigas.ts` dice que «en las vigas no hay interacción entre esfuerzos que pida todas las combinaciones», y es falso;
  - **una componente no llega a la comprobación** (F08, F18, F19, F20, F23);
  - **una regla que el módulo deja «a mano»** no se convierte en pendiente (F24, F25, F29).
- **En un edificio corriente con diafragma rígido, los críticos casi no actúan:** las vigas no tienen axil ni flexión lateral y los pilares casi no tienen torsor. Actúan en cubiertas inclinadas, graderíos, plantas sin diafragma, voladizos con par y cargas sobre pilares.
- **Aparte, el CI está en rojo desde el 2026-12-08** (F06). `typecheck` va antes que las pruebas, así que desde entonces GitHub no ha ejecutado ninguna prueba del motor.

## 3. Hallazgo a hallazgo

Lado: **I**, inseguro; **S**, seguro; **—**, ninguno.

| ID | ¿Real? | Lado | Gravedad propia | Lo que se ha visto en modelos reales |
|---|---|---|---|---|
| F01 | Sí: `1 << 31` | I | Grave, con ≥ 32 casos Q del mismo ψ | No se da: como mucho 2 casos Q |
| F02 | Sí: 2·2ⁿ combinaciones | — | Media: antes de F01, el programa se cuelga | Igual |
| F03 | Sí: DB-SE-AE, tabla 3.1, nota 7 | S | Media | Toca a 3 de los 7 ejemplos: tienen G1 y nieve. El cine ya los excluye con una familia |
| F04 | Sí | S | Leve | No se da |
| F05 | Documentado, pero confunde | I | Leve | No se da: todos con ψ por su nombre |
| F06 | Sí | — | **Media: tumba el CI** | CI en rojo desde el 2026-12-08 |
| F07 | Sí | I | **Grave** | Viviendas: 19 filas de menos (flexotracción 0 → 0,58). Cine: 74, y 4 vanos con fallos que no se dicen (§4) |
| F08 | Sí: pide M > 0 | I | **Grave** | Por sí solo, no se ha visto |
| F09 | Sí: filtra por el signo de la parte estática | I | **Grave** | Se da en 5/12, 12/24 y 18/26 uniones; las que se han mirado (21) cumplen igual (la peor, 0,78) |
| F10 | Sí, sólo con N y `signo` a mano | I | Media | No se da: las automáticas van sin signo |
| F11 | Sí | I | Leve: pide resultante horizontal nula exacta | No se da |
| F12 | Sí: la familia se acepta y se ignora en G y E | S | Leve | No se da |
| F13 | Sí, −12,5 % del perímetro | S | Leve | Sólo pilar circular con un hueco cerca de 6d |
| F14 | Sí: DB-SE-C, tabla 2.1 | S | Media | Encarece zapatas con sismo (1,5 por 1,1; 2,0 por 1,33). También en las corridas y la común |
| F15 | Sólo llamando a la función a mano | — | Leve | No se da: sin combinaciones, la demanda ya es un error |
| F16 | **No es un fallo:** `toStatus` de Concreta da «fail» con u ≥ 1 en toda la app | S | — | — |
| F17 | Sí | — | Leve: ya sale no válido, con mal mensaje | — |
| F18 | Sí: `entradaPilar` ignora T | I | **Grave** | Cine: hasta 0,57·TRd,c y 20 de 137 tramos por encima de 0,1. Muestrario, 0,27 |
| F19 | Sí: se escribe un 0 | I | Media | Hasta 8,6 kN·m en una base del cine |
| F20 | Sí: sólo mira viguetas en voladizo | I | **Grave** | Cine: 6 vanos pasan de TRd,c como «compatibilidad» (CUB-V72, 2,7 veces) y en `ejemplo.json`, VX5-P1 (1,14); falta ver cuáles son de equilibrio |
| F21 | Sí | I | Media | 42 000 demandas centrales probadas en los ejemplos y el cine: ninguna falla sin decirlo |
| F22 | Sí: sólo base, centro y cabeza | I | Media: pide cargas a lo largo del pilar | Ningún modelo las tiene |
| F23 | Sí | I | **Grave** sin diafragma rígido | Ninguna planta de los modelos lo quita a mano |
| F24 | Sí: §9.4.3(1) | I | **Grave** | **Muestrario, P6 en PB: ramas a 400 mm, límite 315, y sale «cumple»** |
| F25 | Sí: §9.5.3(4) | I | Media: sólo con cercos escritos a mano | Lo propuesto ya va a 0,6 |
| F26 | Sí | I | Media: espesores de ≤ 12 cm con recubrimientos grandes | Entre parrillas quedan ≥ 92 mm |
| F27 | Sí: §9.6.3(1) | S | Leve | Muros de más de 50 cm |
| F28 | Sí, y hoy F20 lo tapa | I | **Grave** en cuanto se arregle F20 | — |
| F29 | Sí, y más amplio: §9.6.4(2) sólo exime con Ø ≤ 16 y recubrimiento > 2Ø | I | Media | Con 30 mm, la exención acaba en Ø14: un Ø16 ya pide 4 cercos/m² |

**Añadido al contrastar:** A5-30, la sección mínima de una rama de cerco de punzonamiento (§9.4.3(2), ec. 9.11) tampoco se comprueba.

## 4. Los cuatro vanos del cine

Hoy **ninguno sale «cumple»**: los tienen parados otro pendiente (la flexión lateral) o el vuelco. Pero el fallo de axil no se dice, y el armado propuesto no lo resiste.

| Vano | Lo que dice la app | Con las combinaciones una a una |
|---|---|---|
| N2-V44, 40 × 45 | 0,946 y pendiente la flexión lateral | No resiste N = +251 kN con M ≈ 0 (44 combinaciones) |
| N2-V05, 40 × 45 | 0,957 y pendiente la flexión lateral | No resiste N = +295 kN (sismo) |
| N2-V67 (2.º vano), 40 × 100 | 0,954 y pendiente la flexión lateral | 1,35 de flexotracción |
| NF-V30, IPE 550 | 1,13 por vuelco | 1,58 por interacción con flexión lateral |

## 5. Plan por fases

Orden: primero lo que deja dar por bueno algo que no lo está. Cada fase acaba con sus reproducciones como pruebas de regresión, las referencias congeladas revisadas (lo que cambie, a sabiendas y con su registro) y `medir.ts` otra vez.

### R0 · El CI y las entradas (F06, F01, F02, F04, F10, F12, F17)
- Los cuatro errores de tipos (el quinto es un fichero local sin versionar), y que el CI ejecute las pruebas aunque fallen los tipos.
- Un tope de combinaciones calculado antes de enumerar, con un error que diga qué casos juntar. Con él, F01 no puede darse.
- Claves separadas para familia, grupo y caso; familia en G o E, error; el signo de una N aplicado una sola vez; dos nudos por barra.
- **Cierre:** CI en verde; 30, 31, 32 y 33 casos Q dan el error en el acto; los modelos de hoy, las mismas combinaciones bit a bit.

### R1 · Vigas: todas las combinaciones (F07, F08, F28) y la torsión de equilibrio (F20)
- Cada zona guarda sus esfuerzos concomitantes por combinación y estación, sin elegir por My, Vz o T. Para no pagar 152 llamadas por zona se descartan sólo los que otro cubre en las seis componentes, como la frontera de los muros.
- Tracción pura comprobada también con M = 0, y continua con la flexotracción.
- F28 va antes que F20: marcar más torsión como de equilibrio sin él sacaría favorables falsos.
- F20: es de equilibrio la de un voladizo, la de un par aplicado y la de una carga excéntrica sin otro camino. Oráculo en `validacion/`: recalcular con J/10; la torsión que no baja es de equilibrio.
- **Cierre:** para un armado fijo, el conjunto nunca da menos que cualquier combinación suelta (propiedad, en todos los modelos); los cuatro vanos del cine dicen su fallo; el coste, medido en el edificio de 7 plantas.

### R2 · Pilares (F18, F21, F22, F25)
- Torsor: sin más armadura si TEd/TRd,c + VEd/VRd,c ≤ 1 (§6.3.2(5)); si no, biela, cercos y longitudinal sumados a lo suyo.
- Todas las demandas del centro, sin el atajo; y las estaciones donde N, My o Mz tienen un extremo dentro del tramo. Revisar que las barras inclinadas no tengan lo mismo.
- Cercos de cabeza y pie por encima de 0,6·s,máx: no cumple.
- **Cierre:** las 24 permutaciones de F21 dan lo mismo; F22 falla a 0,75 m y dice dónde.

### R3 · Punzonamiento (F09, F24, A5-30, F13)
- La demanda de cada cara, con la amplitud del sismo: V = ±Fz + aFz.
- Separación tangencial en cada perímetro (1,5d y 2d) y sección mínima de rama; la tabla propone ramas hasta cumplir, con ramas por perímetro y no por cara.
- La distancia a un hueco de un pilar circular, desde su borde.
- **Cierre:** P6 del muestrario se propone con una disposición que cumple.

### R4 · Losas: tracción en su plano y parrillas que caben (F23, F26)
- Llevar a toda losa sin diafragma rígido lo que LI5 hace en las inclinadas. Con diafragma rígido el axil no tiene valor: si hay una carga horizontal que lo necesite, pendiente.
- Una sola regla de «caben las cuatro capas con su separación libre», para losas y muros, en comprobar y en proponer.

### R5 · Zapatas y muros (F19, F14, F27, F29, F15)
- El momento vertical llega a la zapata y se comprueba con el rozamiento junto con H; si no basta, no cumple.
- Deslizamiento y vuelco con 1,1 y 1,2/0,9 en GEO-SIS, en las cuatro clases de zapata, desde el adaptador (sin tocar la copia de Concreta).
- Espesor eficaz de 50 cm en la horizontal mínima de los muros; pendiente de los 4 cercos/m² cuando no valga la exención.

### R6 · Combinaciones con criterio (F03, F05, F11)
- G1 no concomitante con ninguna otra variable; aviso si un ψ con números coincide con el de una categoría que ya está en otro caso; y el segundo orden con resultante nula pero con momento.
- Va al final porque F03 baja cargas en modelos reales: conviene moverlas con lo demás ya cerrado.

**Al acabar:** volver a proponer el armado de los ejemplos y comparar el cine antes y después.

**No se toca:** F16.

## 6. Decisiones del usuario

| | Decisión | Recomendación |
|---|---|---|
| R-a | Muchos casos Q: tope con error, o un algoritmo que no enumere | El tope. El algoritmo no vale donde hay interacción. **Decidida el 2026-12-20: el tope** |
| R-b | G1 sola (nota 7), también con `uso-G`, que no distingue G1 de G2 | Sí, en el perfil CTE. La nota es sólo de G1: para G2 se escribirían sus ψ con números. **Decidida el 2026-12-20, otra cosa:** `uso-G` desaparece y quedan `uso-G1` (sola) y `uso-G2`; hecha ya, fuera de la R6 (§10) |
| R-c | El torsor pequeño de los pilares | La regla del §6.3.2(5). **Hecha así en la R2 y confirmada por el usuario el 2026-12-20,** con un matiz: hasta 0,1·TRd,c el torsor se arma entero, pero no le quita el hormigón al cortante (§9). Sí cambia cosas en los ejemplos |
| R-d | Torsión por encima de TRd,c que no se sabe clasificar | Pendiente, con el aviso de qué viga es. **Decidida el 2026-12-20, otra cosa:** se arma como si fuera de equilibrio (§8) |
| R-e | Cercos transversales de los muros (§9.6.4(2)) | Pendiente que se cierra escribiéndolos en el armado, no un fallo. **Decidida el 2026-12-20 como se recomendaba.** Queda por hacer, en la R5, el campo del armado del muro donde se escriben las horquillas: sin él el pendiente no se cierra nunca |

## 7. R0, hecha (2026-12-20)

| | Antes | Ahora |
|---|---|---|
| F06 | `typecheck` con 4 errores versionados; el CI no pasaba de ahí | 0 errores. Las pruebas se pasan aunque fallen los tipos (el trabajo sale en rojo igual) |
| F01, F02 | Con 32 casos del mismo ψ se perdían combinaciones; con 30, el programa se colgaba | Como mucho 10 000 combinaciones por situación (`MAX_COMBINACIONES`), contadas antes de generar ninguna. Si pasan: aviso `combinaciones/demasiadas` al compilar y error al pedirlas, con los casos que se pueden juntar |
| F04 | Una familia «=x» se tomaba por un grupo simultáneo | Familias, grupos y casos, en mapas distintos |
| F10 | Una nocional con `inclinacion` y `signo` −1 empujaba hacia + | Va en su sentido, una sola vez. Una con sus cargas escritas no se toca |
| F12 | Una familia en G o en sismos de X e Y no hacía nada | Error antes de calcular. También en N y si está vacía. Entre sismos de una misma dirección, vale |
| F17 | Una barra con 0, 1 o 3 nudos daba `motor/error-interno` | `modelo/nudo-no-valido`, con la barra |

- **Los modelos de hoy no cambian:** las mismas combinaciones (id, factores, etiqueta y duración) en los once modelos con acciones, el cine incluido, y en 400 listas de casos al azar (`auditoria-5/combinaciones.ts`). El que más tiene llega a 264 por situación.
- **Cuántos casos caben:** en un edificio con el viento, la imperfección y el sismo del programa, hasta 7 casos de una misma sobrecarga (5 104 en ELU-PT); sólo con permanentes, 12.
- **Un aviso más, `imperfeccion/un-solo-sentido`:** una imperfección escrita para un solo sentido quita la del programa en los dos, y en el otro no quedaba ninguna. Se vio al arreglar F10.
- **Lo que tapaba el error de tipos:** la prueba de A4-28 comprobaba la losa con un armado sin recubrimiento ni acero. Ahora va con los de la obra, y pasa.
- **La skill** recomendaba una sola familia para todos los sismos a mano, que es justo F12. Corregida.
- **Pruebas:** `generador.test.ts`, `accionesCaso.test.ts` y tres entradas nuevas en el catálogo de no válidas.
- **Toda la batería, en local:** 5 973 pruebas del motor y 215 de la app. La de «un puesto menos» de `muros.test.ts` se pasaba de su límite de 240 s, y con el código de antes ya iba por 215: comprobar ese muro cuesta ~8,6 s y la prueba lo repite con cada armadura. Su límite es ahora de 900 s.
- **El CI en GitHub,** en verde tras la subida, con todas las pruebas (46 min).

## 8. R1, hecha (2026-12-20)

| | Antes | Ahora |
|---|---|---|
| F07 | Cada zona elegía sus extremos por My, Vz y T, y el axil y la flexión lateral de las demás combinaciones se perdían | Cada zona guarda todos los puntos (combinación y estación) que ningún otro cubre en todos sus esfuerzos a la vez (`demandas/interaccion.ts`), y lo que junta varios esfuerzos se comprueba en todos ellos |
| F08 | Con My = 0 la tracción no se comprobaba | Fila nueva `traccion` (NEd ≤ As,tot·fyd), y la flexión con tracción en las dos caras, también la que menos armadura tiene. Continua con M → 0 |
| F28 | La torsión sólo se miraba en el extremo del torsor y en el del cortante | En todos los puntos, con su flexión, su cortante y su tracción |
| F20 | Sólo era de equilibrio la que sujeta viguetas en voladizo | También la de la viga de la que cuelga algo sin otro apoyo, la de un par aplicado que ningún forjado toma y la de un quiebro en planta (`demandas/torsionEquilibrio.ts`). Lo que pasa de TRd,c sin saberse de qué es, se arma igual |

- **La regla que lo ata:** para un armado fijo, el conjunto nunca da menos que una combinación suelta. `auditoria5Vigas.test.ts` lo comprueba punto a punto, con signos del sismo al azar, en vigas con tracción y sismo, en vigas con torsión y en vigas de acero. Con los extremos de antes, falla.
- **Los cuatro vanos del cine** (§4), con el armado que proponía el programa, dicen su fallo: N2-V44 y N2-V05 por tracción, N2-V67 con el 1,35 del contraste y NF-V30 con 1,58 (la app daba 1,13). Con ese mismo armado, 15 de 696 vanos tienen filas nuevas que fallan, y 6 de ellos se daban por buenos. Con lo que propone ahora, de esos 15 cumplen 4, y 9 no tienen ninguna fila que falle pero siguen pendientes por flexión lateral. A CUB-V72 no le basta la sección a torsión, y NF-V30 es de acero: su perfil lo decide el ingeniero.
- **Los ejemplos de la app:** cambia el armado de dos vigas del pórtico, con un torsor de 1,1 veces el de fisuración. En los demás, ninguno.
- **Contraste de F20** (`validacion/au5/torsion.ts`): con la rigidez a torsión dividida por 10, los pares de equilibrio de las pruebas no bajan y los de compatibilidad quedan en menos del 30 %. En los ejemplos no hay ningún torsor que no baje.
- **La flexión lateral en hormigón** queda pendiente con otro criterio: desde el 10 % del momento que fisura la sección de lado, o del 10 % de VRd,c (y al menos 1 kN·m o 1 kN). El de antes la comparaba con el My del mismo punto, así que marcaba vigas con un My casi nulo: cuatro vanos de las viviendas, con 0,37 kN·m (el 2 % del de fisuración), dejan de estar pendientes. En el cine se añaden tres. Confirmado por el usuario el 2026-12-20; el 10 % es un criterio propio, no un valor de la norma.
- **Dónde está la torsión de equilibrio no cambia el cálculo:** la marca es de la comprobación. El J ×0,1 de D4 sigue igual, salvo en las vigas que ya marcaba el compilador.

**Lo que queda abierto:**
- En el cine hay seis vanos cuyo torsor no baja con J/10 y que no se marcan, porque tienen un forjado o una viga al lado. Van de 0,24 a 0,79 de TRd,c: no fisuran por torsión, y salen en la fila informativa.
- La torsión del acero sigue siendo la uniforme, sola (no es de esta fase).
- El cortante de una viga de hormigón no se rebaja por la tracción: con cercos, VRd,s no depende de ella.

**El coste:** en ecuaciones, ninguno. Como información, en Node y alternando con el código anterior, las demandas de las 560 vigas del edificio de 7 plantas con el sismo pasan de 54–55 a 59–61 s (+10 %). Se guardan 8 568 puntos: sin el punto envolvente serían unos 880 000. Comprobarlas tarda lo mismo. En el cine, con 425 vanos de acero, comprobar y proponer pasa de 6 a 9 s.

**Pruebas y referencias:**
- La referencia congelada del acero (AE) se ha regenerado a sabiendas (`validacion/au5/out_cambiosAcero.txt`): sólo hay filas nuevas y aprovechamientos que suben (el que más, la interacción M–V de una viga, de 0,35 a 0,48), sin ningún cambio de veredicto. La de las vigas de hormigón (CO2), idéntica.
- El pórtico de las pruebas de CO2 metía los 40 kN de viento de lado en el centro de una viga sin forjado: con la R1 salía pendiente por flexión lateral, y con razón. Ahora el viento va a medias a los dos pilares, con la misma resultante.
- **El CI de la R0,** ya visto: en verde, con todas las pruebas (46 min).
- **Toda la batería, en local:** 5 985 pruebas del motor y 215 de la app, sin ninguna aserción que falle. Con la máquina cargada, tres agotaron su tiempo y otras 16 no llegaron a arrancar (`sismoEspectral`, `resultados3d` y `visor`); repetidos solos, esos tres ficheros pasan enteros. De los bancos de Chrome se ha pasado el de Comprobación (`validacion/co6/chrome.ts`), en verde; los demás, no.

## 9. R2, hecha (2026-12-20)

| | Antes | Ahora |
|---|---|---|
| F18 | El torsor del pilar no llegaba a la comprobación | Se comprueba con el cortante y la flexocompresión de su misma demanda (`comprobar/torsionPilar.ts`). Si TEd/TRd,c + ΣVEd/VRd,c ≤ 1, basta el hormigón; si no, biela, cercos, armadura longitudinal y sus separaciones |
| F21 | En el centro, el módulo se llamaba con la primera demanda y con las que tenían más momento que los extremos; el axil no contaba, y el orden cambiaba el veredicto | Todas las demandas de las tres secciones |
| F22 | Sólo se miraban la base, el centro y la cabeza | En un tramo con cargas a lo largo (o con un nudo en medio), también sus estaciones interiores, en cada combinación: los cortes de las cargas, los extremos de cada esfuerzo y los décimos del tramo (`Consultas.interiorPieza`). La fila dice dónde (`s`). Igual en los pilares y en las barras de acero |
| F25 | Los cercos de cabeza y pie por encima de 0,6·s,máx sólo avisaban | No cumplen. El módulo avisa porque ve un estribado corrido; aquí los cercos de cada zona son los escritos |

**El torsor, cómo:**
- Un pilar lleva en el cálculo toda su rigidez a torsión (D4 sólo baja la de las vigas), así que no se separa la torsión de equilibrio de la de compatibilidad: se comprueba siempre.
- La armadura longitudinal del torsor equivale a una tracción repartida por el perímetro. La sección resiste entonces la flexocompresión con el axil rebajado en esa tracción y los momentos totales de la demanda: la compresión del pilar la descuenta (§6.3.2(3)).
- Con tracción, el torsor de fisuración baja. La compresión, que lo sube, no se cuenta.
- El círculo, con la misma pared delgada: tef = D/4. El CE no lo trata aparte.
- **El torsor pequeño, hasta 0,1·TRd,c** (criterio propio, confirmado por el usuario el 2026-12-20, `TORSOR_PEQUENO`): se arma entero, pero el cortante conserva su resistencia sin torsor, y no se piden las reglas de detalle. Sin esto, medio kN·m que hiciera pasar la suma de 1 le quitaba de golpe el hormigón a todo el cortante y pedía hasta un 24 % más de cercos (P10 en N1 del cine). Con esto, un 1 %.

**Qué sale en los modelos, con el armado que se proponía antes:**

| | Tramos de hormigón | Dejan de cumplir | Torsor, en fracción de TRd,c |
|---|---|---|---|
| Muestrario | 26 | 11 | de 0,23 a 0,27 |
| Cine | 137 | 16 | de 0,03 a 0,57 |
| Edificio de 7 plantas | 560 | 14, todos por menos de un 3 % | de 0,02 a 0,03 |
| Ejemplo, vivienda, viviendas, núcleo | 89 | 0 | — |

- Los peores del cine: F4 de P10 (2,09 en los cercos) y CUB de P15 (2,00). Con lo que se propone ahora, todos vuelven a cumplir, y ninguno se queda sin propuesta.
- Todos los que dejan de cumplir lo hacen por el torsor. Con el mismo armado, ninguna fila de las que ya había cambia, salvo las de los tramos con cargas a lo largo, que suben 0,002 como mucho.
- F21 y F25 no cambian ningún veredicto en estos modelos, como se había medido (§3). F22, tampoco.

**Lo que queda abierto:**
- El cortante en las dos direcciones sigue como suma (CO1-a), y el torsor se le suma encima: del lado seguro.
- Las reglas de separación de §9.2.3 son de vigas; el CE no las da para pilares.
- La torsión del acero sigue siendo la uniforme, sola.
- En un tramo con cargas a lo largo, el peor punto de una interacción se busca en los décimos del tramo y en los extremos de cada esfuerzo, no en un continuo.

**El coste:** en ecuaciones, ninguno. Como información, en Node, a solas y alternando con el código anterior, proponer y comprobar los pilares del edificio de 7 plantas con el sismo pasa de 63–66 a 95 s (+50 %), y los del cine, de 20 a 31–32 s. Casi todo es el centro, que ahora se comprueba entero: las llamadas al módulo en lo propuesto suben de 215 600 a 322 560. Saltarse demandas sin demostrar que otra las cubre es justo lo que era F21.

**Pruebas y referencias:**
- `auditoria5Pilares.test.ts`: el torsor con las fórmulas escritas aparte, con los dos signos y creciente; las 24 permutaciones de F21, que dan lo mismo que lo peor de las cuatro demandas una a una; el máximo a 0,75 m de F22, también en la mitad de arriba y fuera de los décimos; el cortante en el cambio de zona de cercos; y el límite de F25 (144 mm cumple, 145 no).
- La referencia congelada de los pilares (CO1) se ha regenerado a sabiendas (`validacion/au5/out_cambiosPilares.txt`): filas nuevas de torsión y, en el edificio con sismo, cuatro pilares con otro armado. Con el mismo armado, las 1 631 filas que ya había son idénticas.
- **Toda la batería, en local:** 6 025 pruebas del motor y 215 de la app, todas en verde. El banco de Chrome de Comprobación, también; los demás bancos no se han pasado. Con los guiones del informe, F25 falla desde 145 mm, y en F18 (100 y 300 kN·m), F21 y F22 el programa ya no propone el 4Ø12: dice que la sección no basta.

## 10. R-b, hecha (2026-12-20)

Adelantada de la R6 (F03). Decidida por el usuario: no hay proyectos que mantener, así que `uso-G` desaparece.

- **Dos categorías en lugar de una:** `uso-G1`, la cubierta accesible sólo para conservación de menos de 20°, y `uso-G2`, la de más de 40°. Las dos con los ψ de la G (0 / 0 / 0) y la masa sísmica a 0. También en `obra.uso`, los casos típicos, el desplegable de la tabla de casos y la ayuda.
- **La G1 va sola** (DB SE-AE tabla 3.1, nota 7): el compilador marca sus casos con `solo` (`CasoCarga.solo`, que no se escribe en el proyecto). En el generador, de principal no la acompaña ninguna otra variable, salvo los casos de su propio grupo simultáneo, y nunca acompaña a otra. Con sus ψ nulos ya no acompañaba en el perfil CTE; lo que cambia es la G1 de principal, que antes iba con la nieve, el viento y el uso.
- **Los ejemplos:** la vivienda, el muestrario y las viviendas, de `uso-G` a `uso-G1` (sus fuentes en `ejemplos/` y las copias de la app). En el edificio de Sevilla, la cubierta (N7) llevaba la sobrecarga de uso de las plantas: ahora lleva una G1 de 1 kN/m² y la nieve de Sevilla capital (0,2 kN/m²).
- **Combinaciones de ELU persistente:** la vivienda, de 112 a 72; el muestrario, las viviendas y el edificio, de 264 a 176. Las que salen eran la G1 de principal con otras variables; las demás no cambian (`generador.test.ts`: lo que queda es lo de sin la G1, más la G1 sola).
- **Las referencias congeladas de la vivienda y del muestrario** (CO1–CO4, MU3 y MU4) se han regenerado a sabiendas (`validacion/au5/out_cambiosG1.txt`). En pilares, muros y zapatas corridas, todos los números bajan. En vigas, losas y punzonamiento la propuesta de armado es otra, con menos demanda: lo que sube es el aprovechamiento de lo que se arma menos (una viga, de 0,87 a 0,9996 con 3Ø12 en lugar de 2Ø16 en un apoyo; la cuantía mínima de punzonamiento de P2, de 0,71 a 0,86, con menos refuerzo encima). Todo sigue cumpliendo.
- **Pruebas:** la batería entera del motor y la de la app, en verde.

## 11. R3, hecha (2026-12-20)

| | Antes | Ahora |
|---|---|---|
| F09 | Una combinación iba a la cara de su parte estática; con el sismo, el otro extremo (Fz ± aFz) se perdía, y con Fz = 0 no se comprobaba ninguna cara | Cada combinación va a las dos caras por su extremo de cada lado, V = ±Fz + aFz. −10 ± 580 comprueba también la inferior con 570 kN (1,33: no cumple), y 0 ± 1000, las dos |
| F24 | La separación tangencial de los cercos quedaba en una nota «a verificar a mano», y la propuesta salía «cumple» | Fila `punz-st-max`: en cada perímetro, u(r)/n ≤ 1,5·d dentro del perímetro crítico (r ≤ 2·d) y ≤ 2·d fuera (§9.4.3(1)) |
| A5-30 | La sección mínima de una rama no se comprobaba | Fila `punz-asw-min`: Asw,1 ≥ 0,08·√fck/fywk · sr·st/1,5 (9.11), con la mayor st |
| F13 | La distancia de un pilar circular a un hueco se medía desde su cuadrado circunscrito: el perímetro eficaz cambiaba al girar el hueco | Desde su borde: del centro a cada tramo del hueco, menos el radio. Girar el hueco no cambia nada, y la frontera de 6·d cae donde debe |

**La disposición, cómo** (`disposicionCercos`, `comprobar/punzonamiento.ts`):
- Los perímetros son los de `filasDeCercos`: el primero a 0,5·d de la cara y luego cada sr, hasta 1,5·d dentro de uout, con dos como mínimo. Cada uno tiene la forma de u1 a su distancia (`perimetroADistancia`).
- Cada perímetro lleva las ramas de todas las caras con losa delante, n = caras × `ramas` (4 en un interior, 3 en un borde, 2 en una esquina). Se suponen repartidas a lo largo del perímetro; en uno que muere en el borde, con media separación junto a él. El dato del proyecto no cambia: `ramas` sigue siendo por cara.
- Con eso, la separación de radial, la primera fila, el alcance hasta uout, la tangencial y la sección mínima quedan comprobadas. La nota «Disposición a verificar a mano» del módulo ya no tiene nada que añadir.
- **La tabla de proponer** llega a 8 ramas por cara (antes, 4): lejos del pilar, la separación tangencial pide más ramas que la resistencia.

**Qué sale en los modelos** (`validacion/au5/punzonamiento.ts`, con los ejemplos de la app; el «antes», con el código de HEAD en un árbol de trabajo):
- **De 149 uniones con cercos, 140 se proponían con la separación tangencial por encima de su límite** (hasta 1,38 veces). Ahora, ninguna. Cumplen las mismas: en el edificio de 7 plantas, 418 de 440 (las 22 que no, sin propuesta antes y ahora: hace falta más canto).
- **P6 del muestrario en PB** (el cierre de la R3): de Ø8 2R/150 (8 ramas; 400 mm de separación tangencial con un límite de 315) a Ø8 3R/150 (12 ramas; 267 mm).
- F09 no cambia ningún veredicto en los ejemplos: en 145 de sus 502 uniones alguna combinación carga la otra cara sólo por el sismo, pero ninguna llega a mandar.
- **En el cine** (copia en temporales, con la cubierta en `uso-G1`: el fichero llevaba `uso-G`, que desde R-b no existe): de 129 uniones cumplían 63 y ahora 51. Los cuatro interiores con cercos pasan a 3 o 4 ramas por cara (antes, tres con la separación tangencial por encima del límite). **Los 12 que dejan de cumplir son pilares con un perfil de acero encima** (HEB y 2UPN): con el sismo la fuerza que la losa pasa al pilar cambia de signo, la cara inferior se carga con el perfil de encima como área, y el módulo sólo conoce secciones rectangulares y circulares, así que quedan pendientes. Antes salían «cumple» sin mirar esa cara. Uno de ellos, P4 en N1, se quedaba con cercos y ahora no tiene propuesta por eso.
  - **Pendiente (decisión del usuario, 2026-12-21):** el punzonamiento de una unión con un pilar de acero. Concreta ya lo tiene en su módulo de punzonamiento (el modo de crucetas UPN para pilar metálico, que viene en la copia de `6fdc7e7`); queda llevarlo al adaptador (`comprobar/punzonamiento.ts`) en lugar de dejar la unión pendiente. Mientras, no se toma la caja del perfil. **Hecho el 2026-12-22** con la placa del pilar como área cargada (`comprobaciones.md` §8.51).
- La referencia congelada de CO4, regenerada a sabiendas (`validacion/au5/out_cambiosPunzonamiento.txt`): en los seis modelos cumplen las mismas uniones. Los interiores y los bordes pasan de 2 a 3 ramas por cara (o de 3 a 4); las esquinas conservan su armadura. Las demás filas, con el mismo armado, no cambian ni un bit.

**Pruebas:** `auditoria5Punzonamiento.test.ts` (11): los dos extremos con el sismo, que el conjunto nunca dé menos que una combinación sola, la propuesta con la parte estática nula, la separación tangencial y la sección mínima a mano (interior, borde, dentro y fuera de 2·d), lo propuesto que cumple y los cercos de antes que no, y el pilar circular con el hueco girado y en la frontera de 6·d.

## 12. R4, hecha (2026-12-21)

| | Antes | Ahora |
|---|---|---|
| F23 | Una losa horizontal sólo llevaba su axil si recibía el empuje de un forjado inclinado (A4-28). Con un tirante horizontal sin diafragma rígido, el motor daba Nx de 470–520 kN/m y la losa salía con Ø12/300 y «cumple» | Toda losa horizontal en una planta sin diafragma rígido lleva el axil de sus franjas y se comprueba con su tracción, como una inclinada (LI5). Con diafragma rígido, si recibe algo que tiene que pasar por ella como tracción (el empuje de un faldón o una rampa, o una carga horizontal suya de un caso G o Q), queda pendiente con el motivo |
| F26 | Que quepan las barras no se miraba: un canto útil positivo bastaba. Con 120 mm y 55 mm de recubrimiento, losa y muro salían con Ø10/300 y «cumple» (quedan 10 mm para cuatro capas de Ø10) | Una regla común (`src/comprobaciones/capas.ts`) para las macizas, los ábacos y los muros, en comprobar y en proponer: el canto de las cuatro capas y la distancia libre en cada capa con su refuerzo intercalado. Si ni la base cabe, no hay propuesta y se dice por qué |

**F23, cómo** (`EsfuerzosFranjas.empuje`, `compilador/esfuerzosFranjas.ts`):
- **Sin diafragma rígido** (la planta de una losa de cimentación, la más baja o `diafragma: "ninguno"`), las franjas llevan `escala` 1 y sus estaciones el axil y el rasante de membrana, y la comprobación va por el camino de LI5: MEd ≤ MRd(N) con la tracción n + |nxy| de cada combinación, el cortante sin cercos rebajado y la fisuración con la tracción.
- **Sin tracción, la flexión es la del módulo** (`TRACCION_NULA`, 1e-6 kN/m por grupo de estaciones): una losa sin diafragma con sólo cargas verticales no tiene tracción (sale 0, no ruido), y la sección con axil da un MRd hasta un 1,5 % distinto del módulo. Así, esas losas dan los mismos números que antes. La alternativa de la mínima reducida de las losas de cimentación (CO3-k) usa la flexión con la tracción cuando la hay.
- **Con diafragma rígido,** la losa no tiene esfuerzos de membrana: el diafragma recoge lo que va en su plano. Si recibe el empuje de un forjado inclinado (A4-28) o una carga horizontal suya de un caso G o Q (`cargasHorizontalesEnLosa`: puntuales, lineales, de superficie y de borde que caen en ella), su tracción no se calcula y queda pendiente con el motivo. Las del viento y el sismo, no: para eso está el diafragma (decisión de Claude, confirmada por el usuario el 2026-12-22 (`decisiones-por-confirmar.md`): el plan decía «una carga horizontal que lo necesite»).

**F26, cómo** (`capas.ts`, decisión de Claude, confirmada por el usuario el 2026-12-22 (`decisiones-por-confirmar.md`)):
- **El canto:** 2·recubrimiento + el mayor Ø de cada una de las cuatro capas (la X y la Y de una losa, la horizontal y la vertical de un muro, cada una con la base y sus refuerzos) + la distancia libre entre las dos interiores, máx(Ø, 20 mm) (CE A19 §8.2(2), sin el árido, que no es un dato; es la del módulo de forjados) ≤ el espesor. Con los cercos de una maciza o de los ábacos, su diámetro se suma al recubrimiento. Con el mayor de cada capa en toda la pieza, aunque no coincidan en el mismo sitio: del lado seguro. Una igualdad cabe (no el «≥ 1 falla» de Concreta).
- **La distancia libre en cada capa:** con la base y un refuerzo intercalados, 1000/(1000/sb + 1000/sr) − el mayor Ø ≥ máx(Ø, 20 mm), con el refuerzo que peor la deja.
- Las filas `<armadura>/capas` y `<armadura>/libre` (losas) y `<dirección>-<cara>/capas` y `…/libre` (muros); la del canto va en las cuatro, porque cualquiera de las capas puede ser la que no cabe. En los nervios de un reticular, el hueco de las barras lo sigue mirando el módulo (`arrangeNervioBars`).
- **Al proponer:** si con la menor base de la tabla no caben, no hay propuesta (losas: `motivo`; muros: `motivo` en el resultado), sin subir diámetros. Un refuerzo que no cabe se descarta como el que no basta, y se prueba el siguiente de la tabla.
- **Reproducido** (los bloques H e I del informe): con 120 mm, a 55, 50 y 45 mm de recubrimiento, losa y muro sin propuesta y con el motivo («2·55 + 10 + 10 + 10 + 10 + 20 = 170 mm, h = 120 mm»); a 30 mm caben justo y se proponen.

**Qué sale en los modelos:**
- **F23, el bloque E del informe** (losa de 3 × 3 m y 200 mm, tirante H en el borde libre, sin diafragma): con H = 500 kN/m, la tracción de dimensionado llega a 681 kN/m; la base mínima de antes (Ø12/300 y Ø10/300) ya no cumple, y se proponen refuerzos de Ø12/125 abajo y Ø10/125 arriba en X (flexión con la tracción, 0,68). Con H = 1500, Ø25/100 (0,57). Girado 90°, lo mismo. Con H = 0, lo de antes.
- **Los ejemplos de la app** (`validacion/au5/losasMuros.ts`, `out_losasMuros.txt`; el «antes», con el código de HEAD en un árbol de trabajo): **lo mismo, línea a línea.** Ninguna de sus losas horizontales está en una planta sin diafragma (las únicas con membrana son los faldones de `viviendas`, que ya la llevaban), y la parrilla más justa pide 171 de 250 mm (un muro del muestrario).
- **El cine:** tampoco cambia (sin losas horizontales sin diafragma ni cargas horizontales de casos G o Q en sus losas; las que reciben el empuje del graderío ya quedaban pendientes por A4-28).
- **Las referencias congeladas de CO3, LI5 y MU3,** regeneradas a sabiendas (`validacion/au5/cambiosLosasMuros.ts`, `out_cambiosLosasMuros.txt`): sólo ganan las filas de las capas (88), que cumplen todas; ningún armado, veredicto ni fila de antes cambia.

**Pruebas:** `auditoria5Losas.test.ts` (10): el axil con el tirante y sin él, la base de antes que ya no cumple y lo propuesto que sí, el giro de 90°, que sin tracción la flexión y lo propuesto sean los del módulo, el pendiente con diafragma rígido y una carga G (y no con una del viento), el canto y la distancia libre a mano, y la losa y el muro de 120 mm con 30 y 55 mm de recubrimiento.

## 13. R5, hecha (2026-12-21)

| | Antes | Ahora |
|---|---|---|
| F19 | El par alrededor de la vertical del pilar se escribía como 0 al llevar la reacción a la zapata. Con 300 kN y un par de 300 kN·m, una zapata de 1,15 × 1,15 × 0,40 salía «cumple» | El par llega a la zapata aislada (`CargaZapata.Mz`) y a la combinada (la suma de los de sus pilares) y se comprueba con H frente al rozamiento de la base: fila `deslizamiento-giro` |
| F14 | En GEO-SIS el deslizamiento pedía FS ≥ 1,5 y el vuelco FS ≥ 2,0, los de la situación persistente | Los de la extraordinaria de la tabla 2.1 del DB SE-C: 1,1 y 1,2/0,9 = 1,33, en las aisladas y las combinadas (las filas del módulo, cambiadas en el adaptador) y en el deslizamiento de las corridas y de la zapata común |
| F15 | `comprobarZapata` con la lista de combinaciones de terreno o de ELU vacía salía «cumple» | Queda pendiente, con lo que no se ha comprobado |
| F27 | La horizontal mínima de un muro de más de 50 cm iba con el espesor entero | Con 50 cm (CE A19 §9.6.3(1)); el 25 % de la vertical, igual |
| F29 | El atado transversal sólo se miraba por encima del 2 % de vertical | También las horquillas de §9.6.4(2): si alguna barra pasa de Ø16 o tiene un recubrimiento de no más de 2Ø, hacen falta 4 por m². Se escriben en el armado del muro (`horquillas`, R-e); sin ellas, pendiente. `fem armar` las propone |

**F19, cómo** (`src/comprobaciones/terrenoSituacion.ts`, decisión de Claude, confirmada por el usuario el 2026-12-22 (`decisiones-por-confirmar.md`) como R5-a):
- **El rozamiento de la base es lo único que devuelve el par** (las vigas centradoras, que también lo frenan con su flexión lateral, no se cuentan: del lado seguro). Con la presión uniforme sobre el área equivalente B*·L* (la de la presión, DB SE-C 4.3.1.3), el par que resiste solo es μ·V·ρ, con ρ la distancia media de esa área a su centro (fórmula cerrada del rectángulo).
- **Con H a la vez, la interacción lineal** γR·(H/(μ·V) + |Mz|/(μ·V·ρ)) ≤ 1, con γR de la situación (1,5 o 1,1). La verdadera, la del rozamiento de Coulomb en un cuerpo rígido, es convexa y queda por fuera: la lineal es del lado seguro. Sin par, la fila del módulo de siempre; con par y sin H, también se comprueba.
- **No se cuenta el par que da H por no pasar por el centro del área equivalente** (en una medianera, H por el brazo hasta el pilar): el módulo tampoco lo cuenta en el deslizamiento, y meterlo cambiaría todas las medianeras.
- **Las corridas y la zapata común no llevan el par**: el muro lo reparte a lo largo de su base y ésta lo resiste con su largo.
- Un par de menos de 0,01 kN·m no da fila (`MZ_MINIMO`): es ruido del cálculo.

**F29, cómo** (`motivoHorquillas`, `comprobar/muros.ts`; la exención, decisión de Claude, confirmada por el usuario el 2026-12-22 (`decisiones-por-confirmar.md`)):
- **La nota de §9.6.4(2) exime con barras de Ø ≤ 16 y un recubrimiento de más de 2Ø.** Se mira cada barra de la parrilla y de los refuerzos con su recubrimiento real: la horizontal va por fuera (MU3-a) con el de la obra, y la vertical con ése más el Ø de la horizontal de su cara. Con 30 mm, una horizontal de Ø16 ya las pide (30 ≤ 32); una vertical de Ø16 detrás de una horizontal de Ø10, no (40 > 32).
- **El dato:** `armado.muros.<id>.horquillas` = `{ diametro, porM2 }`. Con él, la fila `atado/horquillas` (porM2 ≥ 4; 4 justas cumplen). Sin él, pendiente con el motivo.
- **Al proponer:** 4 por m² con el Ø de un cerco de pilar para la mayor vertical, máx(6, Ø/4), sólo si las parrillas las piden.
- Lo de más del 2 % de vertical (§9.6.4(1), atado como el de un pilar) sigue pendiente: las horquillas no lo cierran.

**Qué sale en los modelos** (`validacion/au5/zapatasMuros.ts`, `out_zapatasMuros.txt`; el «antes» con el código de HEAD en un árbol de trabajo):
- **El par vertical es pequeño en los ejemplos:** de 0,1 a 1,3 kN·m en la base de sus pilares, y el deslizamiento con él sube como mucho 0,01 (el pórtico de acero, 0,988 frente a 0,987; en ninguno cambia lo propuesto). En el cine, hasta +0,022, y en dos zapatas llega a mandar: P29, 0,996 frente a 0,977 sin el par, y P87, 0,978 frente a 0,956. El de la ficha de Codex (300 kN·m sobre 300 kN) sí falla, y lo propuesto o lo resiste o no hay propuesta.
- **F14 baja las zapatas que manda el sismo** (hormigón de las aisladas propuestas): en `ejemplo`, B1 y B2 de 1,65 a 1,50 m (−9 %); en la vivienda, diez de 23 (P20, de 1,40 a 1,15 m; −12 %); en el edificio, las dos de esquina, de 2,75 a 2,70 m (−0,04 %); en el cine, 27 de 94 (P29, de 3,65 × 0,85 a 2,80 × 0,65; P40, de 3,40 a 2,70; de 222 a 183 m³, −17 %). Lo que cumple, igual. La corrida común del muestrario, de 1,55 × 1,00 a 1,60 × 0,85 de vuelo con otra parrilla.
- **F29:** el muro M2 del muestrario (con refuerzos de más de Ø16) pide horquillas y se le proponen 4/m² de Ø8 (antes, «cumple» sin ellas); los demás muros de los ejemplos, no. **F27:** ningún muro de los ejemplos pasa de 50 cm.
- **Las referencias congeladas** (`validacion/au5/cambiosZapatasMuros.ts`, `out_cambiosZapatasMuros.txt`): CO5 y MU3, idénticas; en MU4, sólo el deslizamiento de las corridas con sismo (×1,1/1,5) y dos zapatas del núcleo con sismo, de 1,40 a 1,35 m. El oráculo de la zapata común (`validacion/mu/oraculo_corrida.py`) pedía 1,5 con sismo: corregido, cambia su único caso con sismo.

**Pruebas:** `auditoria5Zapatas.test.ts` (14): la distancia media a mano y por integración, la interacción a mano, el bloque A de Codex del pilar a la zapata (el par llega, la de 1,15 m ya no cumple), sin par ni fila nueva, el par puro con la cuenta a mano, el ensayo F de Codex (1,20 y 0,88 en el deslizamiento, 1,20 y 0,80 en el vuelco, las dos situaciones en los dos órdenes), F15 en sus tres maneras, F27 con 499, 500, 501 y 800 mm en B500 y B400, F29 con Ø20, con horquillas, con pocas, la exención con Ø12 y Ø16 y un refuerzo de Ø20, lo propuesto y el dato. La identidad de `comprobar/zapatas.test.ts` llama al módulo con las filas de su situación.

## 14. R6, hecha (2026-12-21)

F03 ya estaba hecha con la R-b (§10: la G1 sola). Quedaban F05 y F11.

| | Antes | Ahora |
|---|---|---|
| F11 | El segundo orden tomaba la dirección y el cortante de la hipótesis de la resultante de todas sus fuerzas nodales, también las que caen en un apoyo. Con una fuerza en la base empotrada que anulaba la resultante, la hipótesis quedaba «sin carga» y no se amplificaba (en el pilar de Codex, γz de 1,79 a 1; el momento combinado, de 53,8 a 45 kN·m), sin aviso | Lo que cae en un GDL coartado va directo a la reacción y no mueve la estructura: el motor lo da aparte (`CargasCaso.Fapoyos`, `zFapoyos`) y el segundo orden lo descuenta. Con cualquier fuerza en la base, M_H, C y los factores de las combinaciones son los de sin ella |
| F05 | Dos sobrecargas con los ψ de `uso-A`, una por su nombre y otra con sus números, iban como acciones distintas (390 kN en lugar de 435), sin decir nada | El aviso `caso/psi-con-numeros` nombra el caso con números y los que llevan esos ψ por su nombre: si es la misma sobrecarga, que se escriba por su nombre; si es otra acción, está bien. Lo que se combina no cambia |

**F11, cómo** (`src/compilador/segundoOrden.ts`, `src/motor/calcular.ts`):
- **El motor** suma, de las fuerzas nodales equivalentes de cada caso, la parte en X y en Y que cae en un GDL coartado, con su Σ z·F. Sólo las fuerzas: los momentos en un giro coartado no entran en Σ z·F, que va por la posición real de las cargas (A2-19). Va en la cabecera de los resultados guardados: los de antes, sin ella, se recalculan una vez.
- **Sin resultante pero con momento volcador** (un par de fuerzas a distinta cota), la dirección es la del momento y el sentido, el suyo; antes, «sin carga».
- **Sin momento volcador pero moviendo la estructura** (fuerzas que se anulan a la misma cota y deforman), queda fuera del método del coeficiente de estabilidad global: no se amplifica, va en `sinMomento` y lo dice el aviso `segundo-orden/sin-momento`. Con él, pilares, muros y barras no se dan por comprobados con β = 1 (`betaUnoNoVale`, como con el segundo orden desactivado y la estructura traslacional). Una hipótesis cuyas fuerzas caen todas en los apoyos no mueve nada y sigue «sin carga».

**Decisiones de Claude, confirmadas por el usuario el 2026-12-21:**
- **R6-a:** una hipótesis que mueve la estructura sin momento volcador deja los pilares, muros y barras sin dar por comprobados con β = 1. Sin M_H el coeficiente de estabilidad global no existe, y amplificar con el γz de otra hipótesis sería inventarlo.
- **R6-b:** F05 sólo avisa y no junta casos por sus números: `uso-A` y `uso-B` tienen los mismos ψ y son acciones distintas que la norma deja alternar. La manera de decir «es la misma sobrecarga» es escribir el ψ por su nombre, sin un campo nuevo.

**Qué sale en los modelos** (`validacion/au5/segundoOrden.ts`, `out_segundoOrden.txt`; el «antes» con el código de HEAD en un árbol de trabajo):
- **Sólo cambian los casos de la imperfección:** θ·P en los nudos de la base, que están empotrados, ya no cuenta en su cortante, que baja de un 1 a un 5 % (en el cine, de 97,9 a 96,5 kN). Con la base en z₀ no cuenta en M_H, así que γz no cambia.
- **Donde hay apoyos por debajo de z₀**, M_H sube un poco (antes, sus cargas restaban con un brazo negativo) y γz baja: en el muestrario, de 1,00242 a 1,00241; en las viviendas, de 1,01997 a 1,01956. El viento y el sismo del programa no cambian (sus cargas van a los diafragmas).
- **Ningún ejemplo ni el cine** tienen ψ escritos con números. Las referencias congeladas no cambian.

**Pruebas:** `auditoria5SegundoOrden.test.ts` (5): el edificio de SO con una fuerza en la base de un pilar de −V, −V·(1 ± 1e-7), −2V y 3V en el viento (M_H, C y las combinaciones, las de sin ella a 1e-9); una hipótesis con su fuerza sólo en un apoyo, «sin carga» y sin aviso; y el pilar de F05 por su nombre (435 kN, sin aviso), con los mismos números (390 kN, con el aviso que nombra a los dos) y con otros (sin aviso).
