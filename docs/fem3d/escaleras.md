# Fase ES: las escaleras, en versión básica

Plan del 2026-12-25. **Decisiones ES-a…ES-g aprobadas por el usuario el mismo día, como se recomendaban** (§6); ES4 (el sismo), hecho el mismo día (§15). Lo medido, en `validacion/es/`.

## 1. Qué se pide

El usuario quiere meter escaleras sin complicarse con todas las formas que pueden tener, con sus cargas de barandilla o cerramiento, y saber si cuentan en el sismo. El caso típico es el de ida y vuelta con un **murete de ladrillo que sostiene el rellano**, casi siempre desde la cimentación. Con la misma condición que la fábrica: cosas sensatas, sin una odisea que llene el programa de fallos.

## 2. Lo que hay

- **Rampas** (LI2): una losa inclinada entre dos plantas, cosida a los forjados. No valen como escalera para el usuario: hay que inventar una planta a media altura para cada rellano. Sí han valido para medir (§4).
- **Los muros de fábrica** (FA), con su comprobación, pero sólo de planta a planta.
- **Cuatro detalles constructivos** de escalera, que se añaden a mano y dicen que se calcula aparte.
- **En Concreta** no hay módulo de escaleras.

## 3. Lo que manda la norma

Leído el 2026-12-25 en los PDF oficiales.

- **Uso (DB SE-AE 3.1.1):** en las categorías A y B, 1 kN/m² más que la zona a la que sirve. En vivienda, 3 kN/m².
- **Barandilla (DB SE-AE 3.2):** 0,8 kN/m en horizontal (1,6 en C3, C4, E y F; 3 en C5), a 1,20 m o en su borde si es más baja.
- **Medidas (DB SUA 1, 4.2):** huella de 28 cm como mínimo, contrahuella de 13 a 18,5 (17,5 en uso público o sin ascensor), 54 ≤ 2C + H ≤ 70 cm, tres peldaños por tramo como mínimo y 3,20 m de altura como máximo (2,25 en uso público o sin ascensor). Dentro de una vivienda (4.1), huella de 22 y contrahuella de 20.
- **Sismo (NCSE-02 4.2.4):** lo que tenga rigidez para alterar la estructura entra en el modelo o se construye de forma que no participe. Las escaleras, además, deben llevar resistencia y ductilidad adicional. Y con ac ≥ 0,16 g no se admiten las de bóveda tabicada (4.7.4).

## 4. Lo medido

Una escalera de ida y vuelta de 1,10 m de ancho, con losa de 16 cm, que sube 3 m; y un edificio de pórticos de tres plantas con ella dentro (`medir.ts`, `out_medir.txt`).

**4.1 Suelta, con G + Q (71,9 kN):**

| Los forjados | El murete del rellano recibe | Empuje en cada forjado | Momento del tramo |
|---|---|---|---|
| dejan deslizar | **34,7 kN** | 0 | **14,0 kN·m/m** |
| la sujetan del todo | 7,9 kN (el 23 %) | 30 kN | 7,1 kN·m/m |
| cuenta a mano, como una viga | 34,7 kN | 0 | 13,9 kN·m/m |

1. **Meterla en el modelo sin más es del lado inseguro para el murete.** Si los forjados la sujetan, un tramo comprimido y otro traccionado cuelgan el rellano y el murete casi no trabaja. En la obra nadie cuenta con eso.
2. **La cuenta de siempre es exacta:** cada tramo con su parte de rellano, como una viga quebrada que desliza. No hace falta malla.

**4.2 En el edificio, ante una fuerza horizontal:**

| Escalera | A lo largo de los tramos | A través |
|---|---|---|
| ida y vuelta, rellano al aire | se lleva el 1 % | el 20 % |
| ida y vuelta, rellano sobre un murete | el 12 % | el 23 % |
| recta, de forjado a forjado | **el 57 %** | el 22 % |

3. **Sí cuenta en el sismo, y mucho la recta,** que trabaja como un puntal. Olvidarla deja el edificio más flexible de lo que es, y a la escalera con esfuerzos que nadie ha mirado: 340 kN de empuje en el arranque para 600 en la base.

## 5. Propuesta

### 5.1 El objeto

Una escalera que va de una planta a otra y se repite en las intermedias, no una por planta.

- **Forma:** recta, en L o en U, con tramos rectos y mesetas. Fuera: compensadas, de caracol, voladas y con el rellano al aire.
- **Datos:** dónde arranca y hacia dónde, la mano, el ancho, la huella, los peldaños de cada tramo y el canto. La contrahuella sale de la altura de cada planta, y el programa avisa si algo no cumple el SUA.
- **El apoyo del rellano:** un murete de fábrica, un muro de hormigón, una viga, o los muros laterales de la caja.
- **Las cargas:** peldañeado y peso propio solos; solado y uso con el incremento de 1 kN/m²; y en cada borde, nada, barandilla o cerramiento, éste constante o hasta el forjado de arriba.

### 5.2 El cálculo

- **Como vigas quebradas de 1 m,** tramo a tramo, que deslizan en los forjados. Es lo que se hace a mano, cuadra con la malla y se puede repasar.
- **Al edificio pasan sus reacciones,** como cargas lineales en el borde de cada forjado, caso a caso. Así su peso cuenta en los pilares, la cimentación y la masa del sismo.
- **El murete es de la escalera,** no un muro del modelo: sube de rellano a rellano, acumula lo de cada planta y se comprueba con las fórmulas de FA. En su pie da la carga por metro para su zapata o, si va apeado, para el forjado, con un aviso.

### 5.3 El sismo

- **Con la llegada deslizante** (una junta en el apoyo, que el plano dice), la escalera no participa: es la solución que admite la norma.
- **Sin ella,** en un edificio con sismo queda «sin comprobar», y el programa dice por qué. Calcular el edificio con la escalera dentro y sin ella, y quedarse con lo peor, es un tramo aparte (ES4), hecho en §15.

### 5.4 Lo que se comprueba y se arma

Flexión, cortante, fisuración y flecha de la losa, con las comprobaciones de las losas macizas; y las barras cruzadas en los rincones. Se propone la longitudinal de abajo, la de arriba y el reparto.

### 5.5 En la app y en los planos

- La herramienta «Escalera»: tres clics (arranque, dirección y lado), y abre el hueco en los forjados en el mismo paso.
- En planta, los peldaños con su flecha de subida; en el alzado y en 3D, la losa con sus peldaños. Su ficha, con la sección dibujada.
- Una lámina con la planta, la sección y el armado, y sus detalles constructivos, que saldrían solos.

## 6. Decisiones

- **ES-a, las formas.** Recomendado: recta, en L y en U.
- **ES-b, cómo se calcula.** Recomendado: vigas quebradas aparte. La alternativa, con la malla del edificio, le quita al murete tres cuartas partes de su carga.
- **ES-c, cómo apoya en los forjados.** Recomendado: que deslice, sin empuje. Da el momento y el murete mayores, y las reacciones suman el peso. Si en la obra resulta sujeta, el tramo de arriba tira un poco (30 kN en el ejemplo), y se comprueba que le cabe en su armadura.
- **ES-d, el sismo.** Recomendado: preguntar si la llegada desliza. Si no, «sin comprobar» hasta ES4.
- **ES-e, el murete.** Recomendado: de la escalera, desde la cimentación por defecto. La alternativa, un muro del modelo, obliga a dar a los muros cargas y apoyos a media altura.
- **ES-f, el hueco.** Recomendado: que la herramienta lo abra, con sus zunchos, como hoy Forjado.
- **ES-g, el SUA.** Recomendado: avisos, no errores. Hay escaleras existentes que no cumplen.

## 7. Criterios

1. Sin escaleras, los mismos bits.
2. Las reacciones suman el peso y las cargas, caso a caso, a 1e-9.
3. La viga quebrada, a menos del 2 % de la malla que desliza, en las tres formas y con cada apoyo del rellano.
4. Las tablas y límites del §3, contrastados en una prueba con el texto oficial.
5. El armado propuesto cumple, y uno menos no.
6. El murete da lo mismo que un muro de FA con las mismas cargas.
7. Un edificio con sismo y la escalera sin deslizar no sale nunca como «cumple». *(Cambiado con ES4, por decisión del usuario: si no se pide tenerla en cuenta, sólo se avisa.)*
8. Girar o reflejar el edificio da lo mismo.
9. La puerta de uso, del usuario.

## 8. Tramos

| Tramo | Qué | Si se para aquí |
|---|---|---|
| **ES1** | el objeto, sus cargas, la viga quebrada y las reacciones al edificio | el edificio lleva ya la carga de sus escaleras; la escalera, «sin comprobar» |
| **ES2** | comprobar y armar la losa, y el murete | completo para `fem` |
| **ES3** | la herramienta, los dibujos, el hueco y los planos | completo para la app |
| **ES4** | el edificio con la escalera dentro, frente al sismo | completo: hasta aquí, una escalera unida a los forjados queda «sin comprobar» frente al sismo |

**Cuándo parar:** si ES1 pide cambiar el motor o el mallador, se revisa el plan. La medida dice que no.

## 9. Lo que no está comprobado

- Lo que se lleva la escalera es de un solo edificio de pórticos. Con pantallas será mucho menos.
- El murete recibe unos 20 kN/m mayorados por planta en este ejemplo, más su peso. Lo que aguanta medio pie está en `fabrica.md` §4, con carga centrada.

## 10. ES1, hecho (2026-12-25)

La escalera es un dato del modelo (`escaleras`, `Escalera` en `src/compilador/fisico.ts`), se calcula aparte y sus reacciones van al edificio. Se comprueba y se arma desde ES2 (§11) y se dibuja desde ES3 (§12). Sin escaleras, el modelo es el mismo objeto.

- **`src/compilador/escaleras.ts`:** la geometría, las cargas y a dónde va cada reacción; `resolverEscaleras` las pone como cargas lineales del modelo antes de compilar, como los faldones. Las que no se pueden calcular se quedan, y `validar` dice por qué.
- **`src/compilador/vigaQuebrada.ts`:** la viga, de dos o tres apoyos, exacta.
- **Las cargas:** la losa y los peldaños los pesa el programa, en el caso del peso propio; el solado y los bordes, en el de las cargas muertas, y el uso, en el suyo. Un cerramiento sin altura llega hasta el tramo de encima.
- **A dónde van:**
  - al borde de cada forjado, o al eje de la viga si el hueco está dibujado por los ejes (sin el par de esa media anchura);
  - un murete baja lo de todos los rellanos y su peso hasta su pie; en el terreno, sólo se da en la consulta;
  - en un muro del modelo, la carga entra en la planta de encima del rellano, y así la lleva también el medio tramo de muro que hay entre los dos;
  - una viga entre dos pilares da a cada uno su parte, a la altura del rellano.
- **Frente al sismo** (ES-d): sin `deslizante`, el aviso `escalera/sismo`. Su masa cuenta en las plantas en que apoya; la de los rellanos que un murete baja al terreno, desde la auditoría 6 (§15.4).
- **DB SUA 1:** las medidas que no cumplen, en el aviso `escalera/sua` (ES-g).
- **`fem consultar escaleras`** (también en el MCP), la guía del agente y las operaciones del editor (mover, girar, reflejar, estirar, renombrar, borrar).

### 10.1 Frente a la malla

`validacion/es/formas.ts` compara la viga con la misma escalera en la malla, en las ocho combinaciones de forma y apoyo (`out_formas.txt`):

- **Con el rellano apoyado en una línea a través** (el fondo, el quiebro o ninguna): reacciones a menos del 0,5 % y momentos a menos del 2 %.
- **ES1-1, en la L y con el rellano entre lados, la viga no vale para las reacciones:** el rellano, sujeto junto al tramo, se lleva más de lo que ella dice. El murete recibía de un 17 a un 28 % de menos, del lado inseguro. Ahora el tramo reparte como si acabase en el rellano: el de la L queda a +0,5 % y el de los lados, a −6 % (en U) y −12 % (recta). El momento se sigue tomando de la viga larga: del 40 al 120 % de más.

### 10.2 Confirmado por el usuario (2026-12-25)

- **ES1-a:** la carga de uso se escribe entera, con el incremento de las escaleras ya sumado; el programa no la pone sola.
- **ES1-b:** en un muro del modelo, la carga del rellano entra en la planta de encima.
- **ES1-c:** en la L y entre lados, el momento de la viga larga y el reparto con el tramo acabado en el rellano.

## 11. ES2, hecho (2026-12-25)

`fem comprobar` y `fem armar` comprueban y arman las escaleras (`--tipo escaleras`), y salen en el informe de `fem revisar`. En la aplicación, desde ES3 (§12). El cálculo no cambia.

- **El dato,** en `armado.escaleras.<id>`: `inferior`, `superior`, `reparto`, `rellano` (las de abajo a través, si apoya en sus lados) y `viga` (la del rellano, como un vano de `armado.vigas`). Un armado por escalera, el mismo en todas sus plantas. Con `fijas`, lo que ha puesto el usuario.
- **`src/comprobaciones/escaleras.ts`:** todo lo de este tramo.

### 11.1 La losa

Con la comprobación de las losas macizas (flexión, cuantías, fisuración, cortante sin cercos y que quepan las capas), y además:

- **arriba, en los forjados,** un cuarto del momento del vano: el cálculo la supone apoyada y en la obra se hormigona con ellos (CE Anejo 19 §9.3.1.2(2));
- **arriba, donde el tramo llega a un rellano que lo sujeta** (la L y entre lados), q·R²/8: la viga no lo ve y la malla sí. Da de un 25 a un 105 % más que ella (`out_formas.txt`);
- **el reparto,** al menos la quinta parte de la principal (§9.3.1.1(2));
- **la flecha,** total (L/300) y activa (la de la obra, L/400), con la sección fisurada;
- **si los forjados la sujetasen** (ES-c), el tiro con su momento, en las barras de abajo. El tiro se toma como si el apoyo del rellano no ayudase: en todas las formas, por encima de la malla.

`fem armar` sube la armadura de lo que falla. Si no basta, no propone nada y dice que hace falta más canto.

### 11.2 El murete y la viga del rellano

- **El murete de fábrica,** de rellano a rellano, con las fórmulas de FA: la carga del rellano entra por un lado, y lo de encima, centrado. Con el sismo del programa, los límites de la NCSE-02 (4.4.1). Si no aguanta, dice con qué espesor o qué fk aguantaría.
- **Entre lados,** con 5/8 de la carga de cada tramo, por encima de lo medido.
- **La viga entre dos pilares,** biapoyada, con la comprobación de las vigas y un cuarto del momento arriba en sus extremos.

### 11.3 Lo que no se comprueba

- **No cumple y lo dice:** un murete de hormigón y, con sismo, una escalera que no desliza (ES-d).
- **Sólo avisa:** la zapata del arranque y la del murete, con los kN/m que les llegan (`comprobacion/escalera-cimiento`), y el fuego.
- **El uso, en todos los tramos a la vez:** como en el resto del programa, no se alterna. Sólo cuenta con el rellano apoyado en el quiebro, donde el vuelo alivia el tramo.
- **En la obra:** en un quiebro cóncavo las barras de abajo no pueden doblar siguiendo la losa; tienen que cruzarse. Es del detalle, y va con los planos de ES3.

### 11.4 Validación

`src/comprobaciones/escaleras.test.ts`:

- en ocho formas, lo propuesto cumple y un puesto menos en cualquier barra, no (criterio 5);
- el murete, frente a un muro de fábrica del programa de tres plantas: del 95 al 99 % en sus nueve secciones (criterio 6; el muro se mira en su peor metro, y el murete, en la media);
- sin deslizar y con sismo, nunca cumple (criterio 7); girada 90° o reflejada, lo mismo (criterio 8);
- los límites del SUA, contra su texto (criterio 4). La carga de uso la escribe el usuario (ES1-a), así que del SE-AE no hay ninguna cifra en el programa que contrastar;
- a mano: el momento, el tiro, la sección, la flecha elástica y la viga.

### 11.5 Confirmado por el usuario (2026-12-25)

- **ES2-a:** un solo armado por escalera, con las barras de arriba corridas.
- **ES2-b, cambiada:** las longitudinales, desde Ø10 en las dos caras, como la base de las losas (antes, las de arriba podían salir de Ø8); el reparto, desde Ø8. Cada 20, 15 o 10 cm.
- **ES2-c:** la flecha activa, con el límite de la obra (L/400 si no se dice otro), también en una escalera sin tabiques encima.
- **ES2-d:** el arranque y el pie del murete, con un aviso y sin zapata.

## 12. ES3, hecho (2026-12-25)

La escalera, en la aplicación y en los planos. El cálculo, lo que se comprueba y lo que se propone no cambian.

### 12.1 Meterla

- **La herramienta «Escalera»,** en Modelo, con los forjados: tres clics en la planta de llegada (el arranque, hacia dónde sube y a qué lado gira; en una recta, dos). La forma, las tabicas, la losa y el rellano van en su plantilla, con la sección dibujada y las medidas del DB SUA 1 que no cumplen.
- **Abre el hueco** en los forjados que cruza, con sus zunchos (ES-f), en el mismo paso de deshacer. En un forjado de viguetas abre el hueco y avisa: las vigas que las recogen y la de la llegada las dibuja el usuario.
- **Su tabla y su ficha** en Propiedades, con la sección a escala.
- **Dibujos:** en planta (los peldaños, la línea de subida y su apoyo), en el alzado y en el 3D, en todos sus modos. `src/compilador/plantaEscalera.ts` es la geometría de todos.

### 12.2 Comprobación

La pestaña «Escaleras», sólo si el modelo tiene alguna: su aprovechamiento en la planta, el alzado y el 3D, y en el banco la sección con sus barras, el despiece y el armado, que se cambia y se propone como el de las demás piezas. Los números son los de `fem comprobar` (`src/visor/escalerasComprobacion.test.ts`). Las barras no se dibujan en el 3D.

### 12.3 El despiece

`src/comprobaciones/despieceEscaleras.ts`, el mismo para el banco y para el plano:

- **en un rincón la barra no lo sigue:** cruza recta y se ancla en la cara de enfrente; por fuera de un quiebro sí dobla;
- **en la llegada,** las de abajo suben hasta la cara de arriba del forjado, y una barra de entrega baja de él y se solapa con las de arriba. Si desliza, ninguna cruza la junta;
- **en el arranque,** esperas en las dos caras, con patilla:
  - sobre el cimiento o un forjado que sigue por debajo, 20 cm rectas o lo que deje su canto (`apoyoArranque`);
  - desde el borde de un hueco, que es lo normal en las plantas de en medio, siguen la pendiente hasta la cara de abajo del forjado. Antes bajaban por el hueco (ES3-1). La losa llega ahí hasta el canto del forjado, así que esas plantas llevan su propio dibujo;
- **el reparto** dobla en los cantos de la losa.

### 12.4 El plano

`src/planos/escaleras.ts` y `laminasEscaleras.ts`: la planta con sus cotas, cada sección con sus barras numeradas y el despiece, a 1:25. Un dibujo por cada altura y arranque distintos. Un clic en una barra cambia su armadura, como en las demás láminas. La viga del rellano va escrita en su cuadro, sin dibujar.

Los cuatro detalles constructivos de escalera salen ya solos si hay alguna (el de la entrega, si no desliza). El replanteo dibuja su hueco, no la escalera.

### 12.5 Confirmado por el usuario (2026-12-25)

- **ES3-a, cambiada:** la entrega en el forjado, y las esperas según su canto, con 20 cm como mucho sobre un forjado que sigue.
- **ES3-b:** la misma armadura en todas las plantas, también en los planos (es ES2-a).
- **ES3-c:** el hueco, justo el de la escalera, con zunchos de 30 cm.

Queda la puerta de uso en una obra (criterio 9). ES4, en §15. Los bancos de Chrome no se han pasado.

### 12.6 De la primera prueba de uso (2026-12-25)

- **El hueco sigue a su escalera,** con sus zunchos y en todas las plantas, al moverla, girarla, copiarla o cambiar sus medidas en Propiedades (`conHuecos`). Sólo el que es justo el suyo; si no cabe o es otro, se queda y se avisa.
- **Se engancha a ella** (esquinas, bordes y sus medios) y tiene puntos para arrastrarla: las esquinas la llevan entera, el fondo cambia el rellano y el costado, el ancho.
- **Entre pantallas:** si el rellano queda junto a un muro que sube con ella y no se ha elegido apoyo, apoya en él; los lados del hueco que van junto a un muro llegan a su eje y no llevan zuncho (antes iba uno dentro del muro, que lo movía 3 cm). Puede arrancar y llegar a la cara de un muro. Su unión al muro (las esperas) no se despieza.
- **El dibujo de medidas** es el de cada forma: la planta con la subida y el apoyo, y la sección; la de ida y vuelta, volviendo.
- La escalera en C, de tres tramos con dos rellanos en las esquinas: §14.

## 13. Alturas distintas, forjados a otra cota, cargas y resultados (2026-12-25)

De la prueba de uso con una casa con cubierta inclinada.

- **Cada planta, con sus peldaños** (`pisos`: `{ planta, tabicas }`). Antes llevaban todas los mismos, y con alturas distintas salían tabicas distintas. La herramienta los reparte según lo que sube cada una (`repartirPisos`), y Propiedades ofrece «Repartir los peldaños» si se cambian las alturas después.
  - De ida y vuelta, lo que ocupa no cambia: donde hay menos peldaños, el rellano es más largo. Así el hueco, el murete y la viga del rellano caen en el mismo sitio.
  - En una L, o con el rellano en el quiebro o en los lados, el primer tramo es igual en todas y cambia la llegada. Un murete que no cae sobre el de abajo es el error `escalera/murete-desalineado`.
- **La cota de cada borde es la de la cara de arriba de su forjado** (`pisosEscalera`), con su desnivel o su pendiente; antes, la nominal de la planta. En un forjado inclinado, el borde tiene que ir a nivel (3 cm); si no, el error `escalera/forjado-inclinado` dice las dos cotas. A nivel, se calcula y se avisa: suele ser que la escalera acaba en la planta de abajo.
- **Las cargas se ven** en planta, alzado y 3D (`cargasEscalera.ts`): lo de cada tramo y cada rellano en el caso activo, con las barandillas repartidas. Las pone el programa y se eligen con la escalera.
- **Resultados · Escaleras** (`src/visor/escaleras.ts`), sólo si la obra tiene: los momentos sobre la sección desarrollada, el cortante, la flecha elástica y lo que deja en cada apoyo, por metro.
- **Pruebas:** `src/visor/escaleras.test.ts`. Con las plantas iguales y los forjados en su cota, los números de antes.

## 14. La escalera en C (2026-12-25)

Pedida por el usuario: tres tramos con un rellano en cada esquina, alrededor de un ojo o de un ascensor. Las demás formas dan los mismos números, planos y dibujos.

- **El objeto:** `forma: "C"` con tres tabicas (`[6, 6, 6]`). Los rellanos son cuadrados, del ancho de la escalera; el ojo es el largo del tramo de en medio, así que ni `ojo` ni `meseta` se escriben. `en`, sólo `"fondo"`.
- **Los apoyos:** cada rellano apoya en sus dos bordes de fuera, como el de una L, en un murete o en muros. **Una viga no:** tendría que doblar en la esquina. Entre pantallas, con el ascensor en el ojo, los rellanos cogen las de la caja.
- **Plantas de distinta altura:** los dos primeros tramos son iguales en todas, para que los rellanos caigan unos sobre otros, y cambia el tercero.

### 14.1 El cálculo

El primer tramo y el último se calculan hasta el fondo de su rellano, con todo él y la mitad del de en medio encima; el de en medio, de centro a centro de los rellanos. La regla de la L no servía: al lado de la malla dejaba cortos los forjados (hasta la mitad) y pasaba de largo en los momentos (hasta cinco veces).

Lo que va a cada apoyo sale de un ajuste (`repartoC`) a 176 escaleras calculadas con la malla: anchos de 0,80 a 2,00 m y de 3 a 12 tabicas por tramo. Siempre suma lo que pesa la escalera.

| Frente a la malla | con los tramos de fuera iguales | en las 176 |
|---|---|---|
| Los dos forjados | de −1 a +18 % | de −17 a +23 % |
| Cada borde de rellano | a menos del 22 % | de −18 a +27 % |
| El momento de abajo | por encima | de 1,9 a 3,8 veces |

- **El murete** se comprueba con 1,3 veces su parte (`MAYOR_EN_C`), que cubre lo que el ajuste deja corto.
- **El momento de arriba** en los quiebros se toma con el ancho o el largo del tramo, el mayor: con el de en medio corto, la malla da más que la cuenta de siempre.
- `validacion/es/formaC.ts` y su salida; cuatro escaleras quedan en las pruebas (`src/compilador/escaleras.test.ts`).

### 14.2 El armado y los planos

- **Un solo armado para toda la escalera,** como en las demás. El plano y la ficha dibujan tres cortes: el primer tramo con su rellano, el de en medio con los dos y el último con el suyo. Ninguna barra dobla siguiendo un rincón.
- El tramo de en medio largo pide más por la flecha: con diez peldaños en medio y 1,20 de ancho, Ø16/100. Suele salir mejor repartir los peldaños.
- **Corregido, de ES3:** el dibujo del armado en Comprobación se rompía si el rellano no apoyaba en un murete por el fondo.
- **Corregido, de antes y en todas las herramientas de dibujo:** sus avisos se borraban en cuanto la pieza nueva quedaba elegida (por ejemplo, que no se había abierto el hueco). Ahora se ven, y están en Propiedades.
- **Una planta mucho más baja** (la cimentación a 1,50 m) deja cortos los primeros tramos en todas, en C y en L: se avisa y se propone arrancar una más arriba.
- El hueco de una C deja abierto el ojo entero, que es donde va el ascensor, también donde el tercer tramo es más corto.

## 15. ES4, la escalera frente al sismo (2026-12-25)

**Es una opción del sismo, quitada de serie** (decisión del usuario): «Tener en cuenta las escaleras», en Cargas, Sismo (`acciones.sismo.escaleras`). Sin ella, el edificio se calcula sin las escaleras, se avisa (`escalera/sismo`, `comprobacion/escalera-sin-sismo`) y se dice en el informe, pero la escalera ya no queda «sin comprobar» por eso.

**Con ella, decidido por el usuario:** el edificio se calcula con la escalera dentro y sin ella, y cada pieza se comprueba con lo peor de los dos. Es criterio propio: la NCSE-02 (4.2.4) pide meterla en el modelo o que no participe, y no dice cuál de los dos cálculos es el malo para cada pieza. Con ella el edificio es más rígido y se tuerce; sin ella, los pilares se llevan toda la fuerza.

Sólo con el sismo del programa y una escalera que no desliza. Sin la opción, sin escaleras o si deslizan, los mismos bits. Las cargas y el viento se siguen calculando sin ella (§4: sujeta, el murete saldría con la cuarta parte de su carga).

### 15.1 El cálculo

- **La malla del edificio no cambia ni en un nudo** (`src/compilador/escaleraSismo.ts`). Sus láminas van aparte, detrás (`modelo.modal.alternativa`), y cada nudo de un borde se ata al nudo más cercano del edificio (a menos de 0,50 m más media malla). En la cimentación, el arranque es un apoyo articulado.
- **El rellano,** en sus muros, o en el murete, que va como puntales verticales: sólo lo sujeta arriba y abajo.
- **El motor hace un segundo cálculo de los modos** (`src/motor/alternativa.ts`), con la misma masa, y de cada modo devuelve lo del edificio. Como sus elementos son los mismos, valen tal cual en todo lo que ya había.
- **Cuatro casos del sismo más,** los de siempre acabados en `-esc`. El generador no junta un sismo con escalera y otro sin ella (`variante`): el doble de combinaciones sísmicas. Lo peor de los dos sale solo en pilares, vigas, losas, muros, punzonamiento y zapatas.

**Contrastado** con la misma escalera mallada con el edificio (`validacion/es/sismo.ts`, `out_sismo.txt`):

| Escalera | Fuerza que se lleva, X / Y | Mallada con el edificio |
|---|---|---|
| Recta, en medio | 57,0 / 21,1 % | 57,1 / 22,2 % |
| Recta, en la esquina | 56,3 / 19,2 % | 56,6 / 20,1 % |
| Ida y vuelta con murete, en medio | 11,4 / 22,0 % | 11,7 / 23,4 % |
| Ida y vuelta con murete, en la esquina | 11,3 / 20,0 % | 11,7 / 21,2 % |

El desplazamiento de la cabeza, a menos del 2 % en la recta y del 9 % en la de ida y vuelta, que cosida sale algo más blanda.

### 15.2 La propia escalera (`src/comprobaciones/escalerasSismo.ts`)

- **Filas `losa/sismo-…`:** flexión de cada cara con el tiro o el apretón, a lo largo y a través en los rellanos, y cortante con el tiro. A lo del sismo, con los signos pésimos (VS-o), se suma lo de las cargas de esa situación.
- **El momento en el plano de la losa** (el sismo de lado) es lo que más pide. Se reparte entre las barras de todo el ancho con la sección agotada (`axilDeCorte`).
- **El murete,** con lo que el sismo le echa encima. Si el rellano se levantase de él, se avisa: la fábrica no tira.
- **Al proponer** se arma con ello; si no basta, dice que hay que aumentar el canto o ponerle una junta.
- **En el edificio de prueba** (ac = 0,12 g), la de ida y vuelta de 16 cm pasa a Ø16/200 abajo y Ø12/150 arriba.

### 15.3 Lo que no hace

- **El rellano en una viga entre dos pilares** sigue «sin comprobar»: la viga los sujeta a media altura y los acorta, y ese efecto no está en el cálculo. Con el sismo puesto a mano no se pueden tener en cuenta, y sólo se avisa.
- La zapata del arranque, que con el sismo además recibe un tiro (se avisa), y el despiece de las esperas para ese tiro.
- El pandeo de la losa: si el apretón pasa del 10 % de lo que resiste el hormigón, queda pendiente.
- Los modos de Resultados · Modal son los de sin ella; de los de con ella se dan el periodo y el cortante en la base.
- **Coste:** se calcula dos veces. En el edificio de 7 plantas con una escalera, 64 s por la terminal y los resultados pasan de unos 730 MB a 1 085.
- Los bancos de Chrome no se han pasado. Mirado a mano en la app con un edificio de tres plantas.

### 15.4 Después de la auditoría (`auditoria-6.md` §7)

- **El murete no tira:** hay un tercer cálculo de los modos sin él, y la escalera que se levantaría se comprueba con los dos. El edificio sigue con los dos de antes.
- **La masa** de los rellanos que un murete baja al terreno, con la del murete, cuenta en las dos plantas que une cada subida (`masaRellanos`); si desliza en su llegada, en la de abajo. Cambia el sismo de cualquier obra con una escalera así, con la opción puesta o no.
- **El aprovechamiento** de la flexión con sismo es el inverso de lo que se pueden multiplicar a la vez las cargas y el sismo.
- **Se suma** el momento de los quiebros, y el segundo orden en los tramos esbeltos que el sismo aprieta.
- **Sin margen de más para la escalera** (decidido por el usuario, A6-2): la NCSE-02 (4.2.4) pide resistencia adicional sin decir cuánta.
- **Avisos con cifras:** lo que tira y empuja el arranque, lo que recibe el borde de los forjados y lo que tiene que abrir la junta si desliza.

**Confirmadas por el usuario el mismo día:** ES4-a, el murete sólo sujeta en vertical; ES4-b, el momento en el plano se reparte entre todas las barras; ES4-c, el límite del 10 % al apretón.

## 16. El hueco en un forjado de viguetas o de chapa (2026-12-25)

De la prueba de uso con la casa de madera: la escalera se ponía sin abrir hueco ni avisar, y no se sabía en qué apoyaba.

- **La herramienta parte el forjado y pone los brochales** (`src/editor/brochales.ts`): las vigas que recogen las viguetas cortadas. También la herramienta Hueco. De serie, salvo que se quite «Con vigas en los lados del hueco».
  - Los largueros van según las viguetas, hasta la primera viga o muro. Los cabeceros, entre ellos.
  - Donde el lado ya da a una viga, a un muro o al borde del forjado, el hueco llega a su eje y no se pone otra.
  - Articulados en los extremos, salvo los de hormigón. Se comprueban como cualquier viga.
- **De qué son,** para empezar: en madera, el doble de ancho que la vigueta y su mismo canto; en viguetas metálicas, el primer perfil de su serie con el doble de módulo resistente; en chapa, la menor viga de acero de la planta (sin ninguna, IPE 200); en hormigón, un zuncho de 30 cm por el canto. Hay que mirarlos en Comprobación.
- **Siguen a la escalera** al cambiarla, moverla o copiarla, con la sección que se les haya puesto.
- **La carga de la escalera va a la viga** en que apoya. El borde de un forjado de viguetas ya no cuenta como apoyo: ahí acaban en el aire.
- **Avisos nuevos,** también en el informe: `escalera/sin-hueco` (un forjado, del tipo que sea, la atraviesa) y `escalera/llegada-sin-suelo` (no hay forjado delante del último peldaño).
- **El hueco de un paño puede llegar a su contorno.** Antes era un error.
- **No hace:** los brochales de un hueco con una esquina hacia dentro (una L o una C) si el forjado no es de hormigón, ni los de un hueco girado; lo dice, y las vigas las dibuja el usuario.

**Validación:** `src/editor/brochales.test.ts`, en los cuatro tipos de forjado: dónde quedan, que compila sin viguetas en el aire, que la carga de la escalera llega entera a las reacciones y que mover y volver deja lo mismo.

## 17. La escalera ligera: de madera o metálica (2026-12-25)

Decidido por el usuario: no se restringe ningún tipo de escalera en ningún edificio, y las de madera y las metálicas sólo se meten como carga.

- **En el modelo:** la misma `escaleras`, con `material` de madera o de acero y su **`peso`** (kN/m² en planta: la estructura y los peldaños), obligatorio. Una de hormigón no lo lleva. `canto` es el de las zancas, sólo para dibujarla.
- **Qué hace:** abre el hueco, y pasa al edificio su peso, su solado, sus barandillas y su uso, con el mismo reparto que una de hormigón. En una C ese reparto sale de una losa: es aproximado.
- **El rellano** apoya, además, en pies derechos (`apoyo: "pies"`): sin peso aparte y sin rigidizar nada.
- **No se comprueba.** En Comprobación sale «No se comprueba»; no lleva armado, planos ni detalles. Un aviso (`comprobacion/escalera-ligera`) dice que la calcula quien la fabrica, y otro, lo que llega al terreno.
- **En el sismo** no participa. Su masa sí cuenta.
- **Por defecto,** de madera si todos los forjados a los que llega lo son; si no, de hormigón.
- **Una de hormigón en una estructura de madera o de acero** se propone con junta en su llegada (`deslizante`).

**Validación:** `src/compilador/escaleraLigera.test.ts` (lo que carga, a mano a 1e-9, y en las reacciones a 1e-6; el dibujo; los datos que no valen; la herramienta y la tabla). Mirado en la app con la casa de madera. Los bancos de Chrome no se han pasado.

**Confirmadas por el usuario el mismo día:**
- **ES5-a:** las secciones con que empiezan los brochales.
- **ES5-b:** el peso con que empieza una ligera: 0,5 kN/m² de madera y 1,0 metálica. Son estimaciones, no de norma.
- **ES5-c:** la junta propuesta en una de hormigón con estructura de madera o de acero.

**No hace:** las zancas, los peldaños ni las uniones; una carga por pie derecho (baja repartida en la línea del rellano).
