# Fase FA: muros de carga de fábrica, en versión básica

2026-12-24. **FA1, FA2 y FA3, hechos** (§11 a §13). FA4 (los casetones), aparcado por el usuario. Decisiones FA-a…FA-i tomadas por el usuario el mismo día, todas como se recomendaban (§6).

## 1. Qué se pide

El usuario pregunta si merece la pena meter muros de fábrica, y hasta dónde: casetones, muretes y ampliaciones, y el murete de ladrillo que sostiene el rellano de una escalera de ida y vuelta. Con una condición: cosas sensatas, sin una odisea que llene el programa de fallos.

La respuesta: sí, en una versión básica y **sin análisis no lineal**. El DB SE-F admite el cálculo elástico (5.2.1) y lleva la falta de tracción a la comprobación: sólo cuenta la parte comprimida del muro, con Φ = 1 − 2e/t (5.2.3).

Va antes que la escalera, porque el murete del rellano es uno de estos muros (§9).

## 2. Lo que hay

- **Aquí:** el muro se dibuja, se malla, lleva huecos, se une a losas y vigas y da su axil y su momento por metro (MU2). Admite el material «general», así que hoy se puede escribir uno de fábrica: se calcula como un muro continuo y no se comprueba. La medida del §4 dice que ese cálculo no vale.
- **En Concreta** (`masonryWalls.ts`; no está entre los módulos copiados): muros de carga de rehabilitación, con cargas verticales. Sirven de contraste, no para copiarlos, porque se separan del texto oficial:

| | DB SE-F (PDF oficial, leído el 2026-12-24) | Módulo de Concreta |
|---|---|---|
| Φ a media altura | 1 − 2·(e + ep)/t, con ep = 0,00035·t·(hd/td)² (5.10 a 5.12) | (1 − 2e/t)·(1 − (λ − 10)/30) |
| γM (tabla 4.8) | control I o II, ejecución A, B o C: 1,7 / 2,2 / 2,7 y 2,0 / 2,5 / 3,0 | control I, II o III, ejecución A o B: falta la C, y la categoría III no existe |
| fk de bloque hueco (tabla 4.4), fb 5 | 1 con mortero de 2,5 y de 3,5 | 1 y **2**; el mortero, de 5 en vez de 3,5 |
| fk de bloque hueco, fb 15 y 20 | 4 y 4; 5 y 6 | 3 y 4; 4 y 5 |

El 2 del bloque hueco y el Φ con la carga descentrada son del lado inseguro: con su motor, Φ sale entre 1,07 y 1,9 veces el de la norma. El encargo para arreglarlo en Concreta, en `docs/concreta-fallo-fabrica.md`.

## 3. Lo que manda la norma

**DB SE-F:**
- espesor mínimo de un muro de carga, 115 mm (5.2.1(10)); esbeltez hd/td ≤ 27 (5.2.6);
- hd = h, o 0,75·h con forjado de hormigón que entre 2t/3 y 85 mm, y 2h con la cabeza libre (5.2.4);
- la carga de cada forjado, con una excentricidad de 0,25·t + 0,25·a en un muro extremo y 0,25·t·(Ni − Nj)/(Ni + Nj) en uno interior (5.2.1(6)); la de ejecución, hd/450 con ejecución B; en total, al menos 0,05·t;
- E = 1000·fk y G = 0,4·E (4.6.5).

**NCSE-02, donde es de aplicación:**
- con ab ≥ 0,08 g, como mucho cuatro alturas; con ab ≥ 0,12 g, dos (1.2.3). El artículo 4.4.1 repite los límites con ac;
- espesor mínimo de 14 cm en muros exteriores de una hoja y de 12 en interiores; con ac ≥ 0,12 g, 24 (18 de bloque) y 14 (4.4.1);
- con ac entre 0,08 y 0,12 g, la altura de planta no pasa de 20 veces el espesor;
- **con ac ≥ 0,08 g, «todos los elementos portantes de un mismo edificio se realizarán con la misma solución constructiva»** (4.4.1): mezclar pilares de hormigón con muros de carga de fábrica no cumple;
- con ac ≥ 0,12 g, refuerzos verticales y horizontales a menos de 5 m (4.4.4).

**Consecuencia, y corrige lo hablado antes:** en buena parte de Málaga y Granada la fábrica portante en un edificio de hormigón choca con la NCSE-02, y medio pie (11,5 cm) no llega ni al mínimo de un muro interior. El programa no puede callarlo. Si un murete de escalera o un casetón cuentan como «elementos portantes del edificio» lo decide el ingeniero (FA-g).

## 4. Lo medido (`validacion/fa/`)

Un edificio de hormigón de 2 × 2 vanos de 5 m y tres plantas, con una línea de pilares cambiada por un muro de 24 cm y fk = 4 (`medir.ts`, `juntas.ts`).

1. **Como un muro continuo, la fábrica se lleva el viento:** el 96 % en su dirección si es interior y la mitad si es de fachada. El pilar de esquina sale con 0,9 kN·m, y sin la ayuda del muro son 19,5. Quien arme esos pilares con el cálculo de hoy confía en el ladrillo sin saberlo.
2. **Rebajar un poco el cortante no lo arregla:** con ×0,01 le queda entre el 23 y el 49 %.
3. **Como columnas verticales sueltas, sí** (f11 y f12 ×0,0001): menos del 1,5 % del viento, el mismo axil y el pilar a menos del 1 % del que sale con la cabeza del muro suelta en su plano. **No hay que tocar el motor:** son multiplicadores que ya tiene.
4. **La flexión continua no es creíble:** en el muro de fachada, la resultante sale a 0,45·t en la planta 2 y a 1,2·t (fuera del muro) en la cabeza de la última.
5. **Un muro que apoya en una losa la descarga en falso.** En un casetón de 3 × 4 m, el cálculo continuo cuelga los paños unos de otros: uno baja 0,4 kN en vez de unos 27, y la losa flecta un 31 % menos. Es del lado inseguro para la losa. Con f11 y f12 ×0,01 la flecha queda ya a un 4 %.
6. **Un casetón sin pilares se sostiene sólo por sus muros.** Ahí la fábrica tiene que aguantar el viento: no se le puede quitar.

**Lo que resiste,** a mano, con altura libre de 2,78 m, fk = 4, γM = 2,5 y carga centrada:

| Muro | hd = h | hd = 0,75·h |
|---|---|---|
| Medio pie (115 mm) | 89 kN/m (λ = 24) | 123 kN/m (λ = 18) |
| Un pie (240 mm) | 310 kN/m (λ = 12) | 325 kN/m (λ = 9) |

Un murete de escalera recibe, a ojo, unos 35 kN/m mayorados por planta: medio pie da para dos o tres, no para cuatro.

## 5. Propuesta

### 5.1 El modelo

- **Material nuevo:** `{ tipo: "fabrica", pieza, fb, fm }` con la tabla 4.4, o `fk` escrita; el control, la ejecución y el peso. E = 1000·fk.
- **El muro es el de siempre,** con ese material. En el cálculo entra como columnas verticales sueltas: lleva el peso y las cargas hacia abajo, no toma viento ni sismo y no da momento a los forjados. El programa lo dice en las hipótesis.
- **Los huecos:** el forjado o su zuncho salva el hueco, como hace el modelo. El dintel no se comprueba: se da su carga y se dice.
- **Si al quitar la fábrica no queda nada que sujete una planta de lado,** es un error que lo explica, no un resultado.

### 5.2 La comprobación

Por ventanas de 1 m y combinación a combinación, con el axil de MU2:

- **compresión con excentricidad** en cabeza, a media altura y en el pie (5.2.2 y 5.2.3), con la excentricidad de la norma y no la del modelo;
- **esbeltez** y espesor mínimo;
- **cargas concentradas** bajo vigas (5.2.7), con el factor de aumento sólo en ladrillo macizo;
- **las reglas de la NCSE-02** del §3, cuando toquen;
- lo que tire, y lo que no se sepa comprobar, queda «sin comprobar», nunca «cumple».

No se propone armado, porque no hay. Con una fila que falla, se dice qué espesor o qué fk harían falta.

### 5.3 La cimentación y la app

- **La zapata corrida** es la de los muros de hormigón (MU4), con la base articulada y sin esperas.
- **En la app:** el material en su gestor, el muro rayado como fábrica en planta, alzado y 3D, su fila en Comprobación · Muros y su ficha con la sección y la excentricidad dibujada. En los planos, el replanteo; sin despiece.

### 5.4 Los casetones, aparte

Son lo más útil y también lo más delicado, por tres motivos medidos o leídos: sus muros arriostran, apoyan en una losa y son de fachada con poco peso. Un muro de 24 cm con 1 kN/m² de viento necesita trabajar como placa entre sus esquinas (DB SE-F 5.4 y anejo G). Van en su propio tramo (FA4), que puede no hacerse.

**Mientras tanto,** un casetón se mete como hoy: sus cargas sobre la losa, o con pilares de hormigón que suban.

### 5.5 Lo que no se hace

Fisuración no lineal, fábrica armada, sótanos y muros con empuje, capuchinos, arcos y bóvedas, y edificios enteros de fábrica arriostrados por ella misma.

## 6. Decisiones

- **FA-a, cómo entra en el cálculo.** Recomendado: columnas verticales sueltas (§4.3). La alternativa, continuo, deja al hormigón del lado inseguro.
- **FA-b, el momento del muro.** Recomendado: las excentricidades de 5.2.1(6), con el muro articulado a los forjados. La alternativa, los momentos del modelo elástico, da resultantes fuera del muro en las plantas altas.
- **FA-c, la altura de cálculo.** Recomendado: hd = h por defecto y 0,75·h si el ingeniero dice que el forjado entra lo que pide la norma. No se cuentan los muros transversales, que sólo mejoran.
- **FA-d, el γM.** Recomendado: 2,5 por defecto (control II, ejecución B), con un aviso si no se ha escrito.
- **FA-e, un muro sobre una losa sin viga debajo.** Recomendado: se calcula, con un aviso y su carga por metro.
- **FA-f, el viento contra un muro de fachada.** Recomendado: fuera de la primera versión. El muro queda «sin comprobar» frente a él hasta FA4.
- **FA-g, la fábrica con sismo.** Recomendado: que incumplir los límites de la NCSE-02 sea «no cumple», salvo el de mezclar soluciones constructivas, que sería un aviso destacado para que lo decida el ingeniero.
- **FA-h, los casetones (FA4).** Recomendado: decidirlo después de usar FA1 a FA3 en una obra.
- **FA-i, cuándo se empieza.** Recomendado: después de una obra real de principio a fin con lo que ya hay.

## 7. Criterios

1. Sin muros de fábrica, los mismos bits: las referencias congeladas no cambian.
2. El equilibrio, a 1e-9, y el axil de cada muro igual al de un reparto estático en un caso isostático.
3. La fábrica se lleva menos del 2 % de una acción horizontal en los modelos del §4.
4. El hormigón nunca sale con menos esfuerzo de viento que con la cabeza del muro suelta en su plano (holgura, 1 %).
5. La resistencia, igual a un cálculo aparte en Python escrito desde el DB SE-F, a 1e-9, en al menos doce casos con cabeza, centro y pie.
6. Las tablas 4.4 y 4.8, contrastadas con el PDF oficial en una prueba.
7. Un muro que tira, uno sin fk y una planta sin arriostrar no salen nunca como «cumple».
8. Girar el edificio 90° da lo mismo.
9. Las ecuaciones de los edificios objetivo no cambian.
10. La puerta de uso, del usuario.

## 8. Tramos

| Tramo | Qué | Si se para aquí |
|---|---|---|
| **FA1** | material, columnas sueltas, planta sin arriostrar, axil por metro | la carga baja bien y el hormigón sale seguro; el muro, «sin comprobar» |
| **FA2** | la comprobación, con su cálculo aparte y la NCSE-02 | completo para `fem` |
| **FA3** | zapata, app, informe, planos y skill | completo para la app |
| **FA4** | casetones: arriostrar con fábrica (5.3) y viento de fachada (5.4) | sólo si se decide (FA-h) |

**Cuándo parar:** si FA1 pide cambiar el motor o el mallador, se para y se revisa el plan. La medida dice que no hace falta.

## 9. Después, la escalera

**Su plan está en `docs/fem3d/escaleras.md`,** y manda sobre esto. Lo hablado con el usuario el 2026-12-24:

- **Un objeto que va de una planta a otra,** con sus tramos repetidos; no uno por planta. Rectas, en L y en U, con sus mesetas. Fuera: compensadas, caracol y autoportantes.
- **Se calcula aparte,** con el mismo motor, y pasa sus reacciones al edificio caso a caso. Así su masa cuenta en el sismo. Su rigidez no: aviso si el edificio es de pórticos.
- **Las cargas, por bordes:** barandilla (peso y empuje horizontal), cerramiento constante o hasta el forjado, solado y uso, con 1 kN/m² más en zonas A y B.
- **El apoyo del rellano:** nada, viga, muro de hormigón o **murete de fábrica**. El murete arranca normalmente de cimentación y sube de rellano a rellano, acumulando carga; apearlo en un forjado es una opción, con aviso.
- **Con ac ≥ 0,16 g,** la NCSE-02 (4.7.4) no admite escaleras sobre bóvedas tabicadas ni peldaños en voladizo desde muros de fábrica.
- Los muretes entran en FA con dos cosas que FA no tiene: cargas a media altura y sujeción en los rellanos.

## 10. Lo que no está comprobado

- El modelo de columnas sueltas con huecos, con muros que se cruzan y con vigas que acaban en el muro. Es lo primero que se mide en FA1.
- El reparto del axil frente a otro programa: haría falta un modelo del usuario.
- La copia del DB SE-F leída es la de codigotecnico.org del 2026-12-24; el anejo E se ha leído en parte y el G, no.

## 11. FA1, hecho (2026-12-24)

El usuario dio el visto bueno al plan, y FA1 se empezó sin esperar a la obra real de FA-i: sin muros de fábrica no cambia nada.

- **El material** `fabrica` (`src/normas/cteFabrica.ts`): la tabla 4.4 entera, o `fk` escrita, que manda. Sólo vale en muros y no admite empujes. El control y la ejecución (γM) llegan con FA2.
- **El muro** (`src/compilador/fabrica.ts`): f11 y f12 ×0,0001, y la flexión ×0,001. Con ×0,01, el pilar que más lo nota perdía un 3 % de momento de viento; con ×0,001, menos del 1 %, y ni γz (≤ 0,002) ni los periodos lo acusan (`out_flexion.txt`, `out_dinamica.txt`).
- **La planta sin arriostrar** es el error `muro/fabrica-sin-arriostrar`: lo que apoya en la fábrica tiene que estar unido, sin pasar por ella, a algo sujeto en las dos direcciones. No ve unos pilares articulados en los dos extremos: eso sale con un desplome enorme, que avisa la sensatez.
- **La imperfección global** no cuenta los muros de fábrica entre los que resisten lo horizontal.
- **Avisos:** `sensatez/fabrica-sobre-losa`, con la carga por metro (FA-e), y `comprobacion/fabrica`. En `fem comprobar`, en la app y en el informe, el muro sale «sin comprobar».

**Hallazgos:**

- **FA1-1, de antes y corregido:** un muro apeado en una viga con losa a los lados sólo compilaba si iba de pilar a pilar, de cualquier material (`topologia/tramo-degenerado`). Al unir la losa al eje de la viga no se contaba el nudo donde empieza el muro (`unirCaras`, `losas.ts`).
- **FA1-2:** en el extremo libre de un muro, los primeros 30 cm llevan un 13 % más de carga. Por ventanas de 1 m, que es como se comprobará, queda en un 2 %.

**Criterios:** pasan el 1, 2, 3, 4, 7, 8 y 9, y del 6, la tabla 4.4. Los demás son de FA2 (5 y la 4.8) y del usuario (10). Probado también a mano en la app. Los bancos de Chrome no se han pasado.

## 12. FA2, hecho (2026-12-24)

Los muros de fábrica se comprueban con el DB SE-F y, con el sismo del programa, con la NCSE-02. El cálculo no cambia, y sin muros de fábrica, nada.

- **Las cargas** (`src/compilador/cargasFabrica.ts`, `Consultas.cargasFabrica`): el axil de cada machón y lo que deja cada forjado por cada lado del muro, nudo a nudo y por caso. Cuadran con las reacciones.
- **La comprobación** (`src/comprobaciones/fabrica/comprobar.ts`; las fórmulas, en `src/normas/cteFabricaCalculo.ts`), en ventanas de 1 m y combinación a combinación:
  - la compresión en la cabeza, a media altura y en el pie; la esbeltez (27) y el espesor mínimo (115 mm);
  - la tensión y la excentricidad bajo cada viga, pilar o barra que apoya en el muro;
  - con el sismo: las plantas, el espesor, la altura de la planta, los huecos y la diagonal entre refuerzos (1.2.3 y 4.4).
- **Si falla,** dice qué fk o qué espesor harían falta.
- **Queda «sin comprobar»,** y el muro no cumple: el viento contra un muro al que sólo le llega forjado por un lado (FA-f), un muro que tira y el fuego. Como avisos: los dinteles, los refuerzos que pide el sismo y la mezcla de fábrica con hormigón (FA-g).
- **Los datos,** que no recalculan: `obra.fabrica` (control y ejecución; por defecto II y B, con aviso) y `armado.fabrica.<muro>` (`entrega` e `interior`). Van en la obra y no en el material, como decía §5.1, porque cambiar el material obliga a recalcular.
- **En la app:** la ficha con la sección que manda y su excentricidad dibujada, sus dos datos, y el control y la ejecución en Datos de la obra. También en `fem comprobar`, el informe y la guía del agente.

**Decisiones de Claude al construirlo, confirmadas por el usuario el mismo día:**

- **FA2-a, el momento.** Todo el que mete un forjado baja por el muro de debajo, articulado en su pie: a media altura queda la mitad. La norma deja cualquier reparto en equilibrio (5.2.1(5)), y éste es el peor para la cabeza.
- **FA2-b, el reparto de la sobrecarga.** Un lado con toda la carga y el otro sólo con la permanente, si es peor.
- **FA2-c, la excentricidad no pasa de 0,4 veces el espesor** (5.2.1(8), por capacidad): sólo cuenta en muros con muy poca carga.
- **FA2-d, la entrega.** Sin escribirla, el forjado cubre todo el muro y las vigas entran la mitad. Con dos tercios del espesor y 85 mm, la altura de pandeo baja a 0,75 (FA-c).
- **FA2-e, la fluencia.** Cuenta en los bloques, con el mayor coeficiente de la tabla 4.7, porque la pieza no dice si son de hormigón o de arcilla.

**Hallazgos:**

- **FA2-1:** una viga metida en una losa deja en el cálculo casi toda su reacción por el lado contrario del muro, porque la losa del otro lado sigue. Por eso la tensión de su apoyo se mira por cada lado y en total.
- **FA2-2:** un machón corto entre dos huecos carga más cuanto más rígida es la fábrica: la fk que haría falta es «como poco» (en el de prueba, de 60 cm, un 20 % más).
- **FA2-3:** un tabique de carga sobre una losa que cede tira en parte de su largo, porque la losa de arriba se queda sin apoyo. Sale «sin comprobar»: necesita una viga debajo.

**Validación:** `src/comprobaciones/fabrica/fabrica.test.ts`. El cálculo aparte en Python (`validacion/fa/oraculo_fabrica.py`) rehace la tabla 4.8, 14 casos sueltos y tres edificios enteros, a 1e-8 o mejor. Además, la estática, el giro de 90° y las reglas del sismo a mano.

**Criterios:** pasan ya del 1 al 9. El 10 es del usuario. Los bancos de Chrome no se han pasado.

## 13. FA3, hecho (2026-12-24)

La zapata de los muros de fábrica, su dibujo y sus planos. El cálculo no cambia, y sin muros de fábrica, sólo lo que dice «De paso».

**La zapata corrida** (`corridas.ts`) es la de los muros de hormigón, con cuatro diferencias:

- **El muro no toma ningún momento en su base,** porque no lleva armadura ni esperas. En una medianera, el reparto uniforme le pediría ese par: no se propone y, escrito, queda sin comprobar. Lo que la equilibra son **vigas centradoras** a los pilares interiores.
- **El vuelo de una zapata flexible** se arma en la sección a 0,25·t dentro de la cara del muro, y no a 0,15·t (EHE-08, 58.4.2.1.1). El Código Estructural no lo dice.
- **Si el muro tira de ella,** o si se pide una zapata común, queda sin comprobar.
- **Con las zapatas en el cálculo,** la del muro va siempre con su barra a lo largo, porque la fábrica no reparte la carga entre sus trozos. Un encepado corrido necesita dos filas de micropilotes.

**El aviso de la entrega** (`comprobacion/fabrica-entrega`): a un muro le llega forjado por un solo lado y no se ha escrito cuánto entra en él. El programa supone que lo cubre entero, que es lo favorable.

**En la app:**

- la ficha de la zapata corrida deja elegir y quitar sus vigas centradoras, de cualquier muro. Antes sólo se podían escribir en el fichero;
- la fábrica va de color ladrillo en la planta, el alzado y el 3D, con su rótulo.

**En los planos:** el muro se raya a través, como sus juntas; su zapata va sin esperas; y los datos generales llevan la tabla de la fábrica (pieza, fb, mortero, fk, control, ejecución y γM).

**De paso, también en los muros de hormigón:**

- **FA3-1:** las vigas centradoras de una zapata corrida no se dibujaban en ningún sitio, ni avisaban los planos. Ahora salen en la planta, el alzado, el 3D, el replanteo y la lámina de vigas de cimentación, con su despiece.
- **FA3-2:** en una zapata de medianera, las barras de su centradora salían en el plano hasta 3 cm más largas que la zapata.
- **FA3-3:** una corrida sin propuesta perdía el motivo.
- **FA3-4:** «Por material», en el 3D, no tenía color para la madera.

**Decisiones de Claude, confirmadas por el usuario el 2026-12-25:** FA3-a, el vuelo a 0,25·t de la EHE-08, que ya no está en vigor pero es el único texto que lo dice; FA3-b, la medianera de fábrica, sólo con centradoras.

**No hace:** el armado de las centradoras de una corrida no se cambia desde la app (se propone), los dinteles no se dibujan ni se calculan, y no hay detalles constructivos de fábrica.

**Validación:** `src/comprobaciones/fabrica/zapataFabrica.test.ts` y `app/src/test/fichaCorridaFabrica.test.tsx`. A mano, un edificio de tres plantas con una medianera y un muro interior de ladrillo, y el plano del edificio de 80 pilares con muros de ladrillo. Los bancos de Chrome no se han pasado.

## 14. «Fábrica», aparte de «Muro» (2026-12-26)

De la prueba de uso: un muro de ladrillo se metía con la herramienta «Muro» eligiendo un material de fábrica, y «los muros parece que son muros de hormigón». Decidido por el usuario: herramienta aparte, y que no se confundan tampoco en el dibujo. El cálculo no cambia, y las obras guardadas se abren igual.

**Cómo se mete:**

- **La herramienta «Fábrica»,** junto a «Muro», que queda para el hormigón. El panel pide lo que se elige en obra: la pieza, el espesor (½ pie, 1 pie…), la resistencia y el mortero, con la fk de la tabla 4.4 a la vista. El material se crea solo, o se usa el igual que ya haya.
- **La entrega de los forjados y si da a fachada o al interior** se dicen ya al dibujarlo. Antes sólo salían en Comprobación.
- **Arranca** en el cimiento o sobre otra pieza. No se pregunta si empotrado o articulado: en el cálculo es lo mismo (FA-a).
- **Los nombres,** MF1, MF2…; los de hormigón siguen siendo M1… «Renumerar» lleva las dos cuentas.
- **Su lista, su tabla y su ficha,** aparte. La ficha no ofrece empujes de tierras, que un muro de fábrica no admite. En Comprobación siguen en la pestaña «Muros», cada clase con su título.

**En el fichero es un muro más** (`muros`, con su material). La tabla `murosFabrica` del editor enseña los de fábrica y `muros`, los demás (`DefTabla.suyo`). **Quien busque la tabla de un objeto la pide con `tablaDeObjeto(m, id)`,** no por su colección.

**Cómo se dibuja.** Al color se suman las juntas, que se distinguen en blanco y negro (`src/agente/render/aparejo.ts`). Son un símbolo: piezas de 50 × 25 cm sea cual sea la de verdad.

- **En planta,** las juntas a través del muro y su rótulo, «MF1 · ladrillo 24» (y «M1 · hormigón 25»), también bajo los mapas de resultados.
- **En el alzado,** las hiladas de frente; cortado y en alámbrico, de color ladrillo (antes, como el hormigón).
- **En el 3D,** las hiladas sobre sus caras en sólido, y el color en alámbrico y en analítico. Las juntas no enganchan al medir.
- **En los planos,** sus capas propias (`EST-FABRICA`, `EST-FABRICA-ACABA` y `EST-FABRICA-JUNTAS`), el rótulo «MF1 ladrillo e=24» al lado del muro y las hiladas en los alzados, con su símbolo.

**De paso, en los planos:** los «Datos de la planta» no nombraban los muros que la atraviesan, sólo los que empiezan o acaban en ella. Y el hueco de un muro se dibujaba en planta en ocho trozos, que parecían ladrillos.

**Validación:** `src/editor/dibujo/muroFabrica.test.ts` y `src/agente/render/aparejo.test.ts`.
