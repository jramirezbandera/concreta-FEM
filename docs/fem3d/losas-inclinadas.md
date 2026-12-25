# Fase LI: las losas inclinadas

Plan del 2026-12-06, desde la propuesta de `niveles.md` §4, que pidió el usuario el 2026-10-29. Estado: **plan con lo medido; LI-a…LI-j por decidir por el usuario** (§5). No hay código todavía, salvo el banco de medida (`validacion/li/medir.ts`).

## 1. Qué se pide

Una losa que no está en el plano horizontal de su planta. Decidido por el usuario al empezar (2026-12-06):

- **Los casos, por este orden:** la **cubierta inclinada** (faldones a una o varias aguas sobre la última planta) y la **rampa de garaje** (una losa que une dos plantas). Las **escaleras** (zancas y mesetas a media altura) quedan fuera de esta fase.
- **Cómo se da la inclinación, de las dos maneras:** entre dos plantas (dos puntos, cada uno en la cota de una planta) y por tres puntos con su cota.

## 2. Cómo está hoy

- **El compilador piensa por planta en 2D.** Cada planta tiene un arreglo plano con todas sus losas, las huellas de los pilares, los anchos de las vigas y los ejes de los muros (`construirLosas`, `losas.ts`); `mallarPlanta` no ve ninguna z. Los nudos nacen como `NudoT { k, x, y }` y su cota la da una sola función, `cotaNudo` (`topologia.ts:68`: `nd.z ?? cotas[nd.k]`).
- **Ya hay nudos con cota propia dentro de una planta:** `NudoT.z`, que hoy sólo usan las filas intermedias de los muros. El diafragma ya los deja fuera (`piezas.ts:588`).
- **El motor ya es 3D.** La lámina, con `eje1` proyectado sobre su plano (E3: una losa inclinada con `eje1` a 1e-12 de PyNite; E3-2: sin `eje1`, la regla de CSI hace saltar el eje 1 90° en una rampa, así que el compilador lo pasa siempre); las cargas de superficie, por superficie **real**, en ejes globales o locales; los cortes, por un plano cualquiera; el SPR, por regiones coplanarias; el enlace rígido, de 6 GDL con su brazo real. Los muros ya usan todo eso.
- **La excepción es el diafragma rígido:** exige todos sus nudos a la misma cota (`restriccion/diafragma-no-plano`). No es un capricho: sus fuerzas internas son horizontales, y a cotas distintas dejan de estar en equilibrio de momentos (regla de oro 2).
- **Lo que da por hecho el plano horizontal,** fuera de la malla: el control «sin pérdidas» de las cargas (área en planta, `cargas.ts:161`), las franjas y sus cortes (`vz = [0, 0, 1]`, `esfuerzosFranjas.ts`), el viento (bandas por planta, puntual al diafragma), las masas del sismo (por diafragma; lo que no es de ninguno, por cota), el punzonamiento, la sensatez de A3 y la tributaria (área en planta), y todo el dibujo (planta, alzado, sólido).
- **No existe** partir un pilar o un muro en un nudo a media altura (un tramo por planta), ni `dz` en las barras (`barra/dz-no-admitido`).

## 3. Lo medido (`validacion/li/medir.ts`, `out_medir.txt`)

**El modelo:** una cubierta de 2 × 2 vanos de 6 m sobre nueve pilares de 30 × 30 empotrados, con el alero a 3 m; losa maciza de 25, sin vigas o con vigas de 30 × 50 en todos los ejes; a dos aguas (cumbrera en el eje central) o a un agua; pendientes del 10, 30, 58 (30°) y 100 % (45°). Cargas: G (peso propio) + CM (1,5 kN/m² de superficie real), y Vx (100 kN en la cabeza del pilar central). Todo se construye sobre el modelo analítico de la planta compilada plana y sin diafragma, subiendo cada nudo del forjado a su faldón.

### 3.1 La malla proyectada no empeora con la pendiente

Mallar en planta y dar a cada nudo su cota estira los elementos 1/cos θ según la pendiente (×1,41 a 45°). Error de h = 0,75 frente a h = 0,125, a dos aguas:

| | 0 % | 10 % | 30 % | 58 % | 100 % |
|---|---|---|---|---|---|
| flecha, sin vigas | −2,7 % | −2,7 % | −2,0 % | −1,7 % | −1,9 % |
| \|M\| en la cabeza del pilar de borde, sin vigas | −2,9 % | −3,0 % | −2,9 % | −2,6 % | −2,1 % |
| N del pilar central, sin vigas | −0,5 % | −0,5 % | −0,9 % | −1,2 % | −1,0 % |
| flecha, con vigas | −1,0 % | −1,7 % | −0,7 % | −0,9 % | −1,4 % |
| viga de cumbrera, \|My\| | +0,7 % | +0,3 % | −0,7 % | −1,3 % | −0,6 % |
| par (viga según la pendiente), \|My\| | +2,3 % | +2,0 % | +1,5 % | +1,7 % | 0,0 % |

El error es el de la losa horizontal en todas las pendientes. **No hace falta mallar en el plano de la losa** (lo que proponía `niveles.md` §4): el arreglo plano de la planta, la rejilla, las huellas y la unión con las vigas (LV, LV2, HR) se quedan como están.

### 3.2 Modelar la cubierta como una losa plana no vale

Lo que se puede hacer hoy es la losa horizontal en la cota del alero, con las cargas escaladas a la superficie real (F). Frente a la real (R), con h = 0,25:

| F/R − 1 | dos aguas, 30 % | dos aguas, 58 % | un agua, 30 % | un agua, 58 % |
|---|---|---|---|---|
| máx \|M\| de la losa, sin vigas | +61…+67 % | +87…+94 % | +1…+5 % | +9…+21 % |
| N del pilar bajo la cumbrera | +12 % | +37 % | −1 % | −1 % |
| N del pilar de esquina | −2,6 % | −6,7 % | +1 % | +2 % |
| cortante en la base del pilar de borde | +3 % | −3 % (−19 % a 45°) | +98 % | +213 % |
| viga de cumbrera, \|My\| (con vigas) | +140 % | +363 % | +6 % | +22 % |
| deriva con Vx | **−28 %** | **−33 %** | **−57 %** | **−64 %** |

- **A dos aguas, la losa trabaja como lámina plegada:** la cumbrera es una línea rígida aunque no tenga viga, la membrana lleva hasta 560 kN/m junto a los pilares y los momentos de la losa bajan más de un tercio. El modelo plano no lo ve: sobra armadura de flexión, falta la de membrana y los pilares de esquina y de borde quedan del lado inseguro con pendientes fuertes.
- **La deriva sale siempre del lado inseguro** (del 15 al 69 % menor): los pilares bajo la parte alta son más largos y el modelo plano los deja a la altura del alero.
- **Salvedad de la medida:** con vigas, la carga total de F sale un 0,5 % (30 %) y un 1,5 % (58 %) mayor que la de R, por cómo el banco escala lo que cae en el ancho de las vigas. No cambia ninguna conclusión.
- **Los empujes existen y son pequeños aquí** (el alero se abre de 0,1 a 2,4 mm): los absorbe la propia losa como tirante entre hastiales. Con una cubierta sin hastiales o con juntas serían mayores.
- **Para lo que viene:** la losa inclinada lleva axil. Comprobarla sólo a flexión, como las horizontales (CO3), no basta (LI-i).

## 4. Propuesta

### 4.1 En el modelo físico

```ts
/** Un punto del plano de una losa: en planta, con su cota. */
interface PuntoPlano {
  x: number;
  y: number;
  /** La planta que da la cota. Por defecto, la de la losa. */
  planta?: string;
  /** m sobre la cota de esa planta. Por defecto, 0. */
  dz?: number;
}

interface Losa {
  // …
  /**
   * El plano de la cara superior. Con dos puntos, la recta que los une es la línea de máxima pendiente
   * (las horizontales del plano son perpendiculares a ella): una rampa entre dos plantas. Con tres, el
   * plano que pasa por ellos. Sin él, el horizontal de la planta (con su `desnivel`).
   */
  plano?: [PuntoPlano, PuntoPlano] | [PuntoPlano, PuntoPlano, PuntoPlano];
}
```

- **Las dos maneras que pidió el usuario son el mismo campo:** dos puntos, cada uno con su planta, es «entre dos plantas»; tres puntos con su `dz`, el plano general. Un faldón es dos puntos en la misma planta: uno en el alero (`dz` 0) y otro en la cumbrera (`dz` 1,80).
- **La losa sigue siendo de una planta** (`planta`): se dibuja en ella, su contorno es su proyección en planta y sus nudos son de la malla de esa planta. Una rampa es de la planta de arriba.
- **Siempre plana.** Una cubierta a cuatro aguas son cuatro losas, cada una con su plano, que comparten las limatesas.
- **Con `plano` no hay `desnivel`** (error): la cota va en los puntos.
- **Límites:** tres puntos alineados o dos coincidentes en planta, error; una pendiente de más de 45°, error (`losa/pendiente-excesiva`): de ahí en adelante es un muro.

### 4.2 En el compilador

Sin ninguna losa con `plano`, la misma salida bit a bit, sin cambio de versión.

1. **La malla, en planta, como hoy.** Los nudos de la malla que caen en una losa inclinada (dentro o en su contorno) llevan `z` = la cota del plano en su (x, y). Es `NudoT.z`, que ya existe.
2. **La continuidad.** Un nudo que comparten dos losas tiene que salir a la misma cota por las dos (a ε_geom): dos faldones en su cumbrera, un faldón y la losa horizontal en la recta en que se cortan. Si no, es un escalón: con una viga, un muro o un apoyo lineal en ese lado, las dos losas se unen a él (la más baja, con el brazo vertical de un enlace rígido); sin nada, error `losa/planos-no-casan`, con el lado y las dos cotas.
3. **Los pilares.** El nudo de un pilar en una planta va a la cota del plano de la losa de su huella, en el eje del pilar: el tramo de debajo es más largo o más corto. Su huella rígida (C2-d) y la zona rígida de su cabeza (ZR1) van con el brazo real; lo que ocupa la losa en vertical es t/cos θ.
4. **Las vigas.** Cada nudo de una viga toma la cota de la losa inclinada que la toca (la de su ancho o la de sus caras, LV), como en DN-e; sin losa inclinada, la de la planta. Una viga bajo un faldón sale inclinada, con z local en el plano vertical (la regla de las barras de BN) y su peso por longitud real.
5. **Los muros.** La cabeza de un muro bajo una losa inclinada sigue al plano: las filas de su último tramo se reparten entre la base y la cabeza de cada estación (trapecios en el plano vertical del muro). Si alguna fila queda con menos de un tercio de su altura, error (`muro/cabeza-inclinada`): se acaba el muro en una planta más baja.
6. **El diafragma (LI-a).** Los nudos de una losa inclinada no entran en el diafragma rígido de su planta, tampoco los que quedan en su cota (el alero): si entraran, el diafragma haría de tirante infinito y los empujes desaparecerían sin que nadie los comprobara. Los que comparte con una losa horizontal sí entran, porque esa losa es el tirante de verdad; el aviso `losa/empuje-en-diafragma` dice que su tracción no se calcula.
7. **Las cargas (LI-c).**
   - El peso propio, por superficie real, con el espesor medido perpendicular a la losa (LI-e).
   - Una carga de superficie lleva `medida: "real" | "proyeccion"`. Por defecto, por la acción de su caso: G, real (solado, impermeabilización); Q y S, en proyección horizontal (uso y nieve, como el CTE). En proyección, q·cos θ sobre la superficie real, exacto.
   - Las lineales y las puntuales, en la cota del plano en su (x, y).
   - El control «sin pérdidas», con la superficie real de cada pieza de la malla.
8. **El eje 1** de una losa inclinada es su `eje1` en planta, proyectado sobre el plano (E3-2).
9. **La hipótesis** nombra las losas inclinadas, su pendiente, que están fuera del diafragma y cómo se mide cada carga.

### 4.3 La rampa entre dos plantas (LI2)

Lo que una rampa añade a un faldón:

- **La costura con la planta de abajo.** La recta en que el plano llega a la cota de la planta inferior se siembra en el arreglo de esa planta, con las mismas estaciones que en la de arriba, y las dos mallas comparten sus nudos: lo que ya se hace entre un muro y una losa (C3, `nudosCadena`). Lo que queda de la rampa por debajo de esa cota, error.
- **Los pilares y los muros que la sujetan a media altura.** Un pilar cuya huella cae en la rampa se parte donde la cruza: un nudo intermedio, que es el `dz` que quedó previsto en BN (`barras.md` §7). Un muro lateral necesita la recta inclinada sembrada en su malla; es lo más caro de la fase y se decide al llegar (LI-g).
- **El hueco en la planta de arriba** lo dibuja el usuario, como hoy.

### 4.4 Los resultados

- **Mapas:** los de siempre, en los ejes de la losa, más N11, N22 y N12, que en una inclinada no son ruido.
- **Franjas de armado (LI-d):** el eje 1 de una losa inclinada tiene que ser su línea de máxima pendiente o su horizontal (si no, error). Así las franjas, que se trazan en planta, son rectángulos también en el plano de la losa; las estaciones van a su distancia real, los cortes son perpendiculares a la losa y cada estación da además el axil de su franja.
- **Reacciones, esfuerzos de pilares y vigas, flechas:** sin cambios; la flecha, vertical.
- **Viento y sismo del programa (LI-f).** La planta de una cubierta toda inclinada no tiene diafragma. El viento de su banda, con la altura real de la cubierta, se reparte entre los nudos de sus losas; su masa va, como ya hace VS2 con lo que no es de un diafragma, al diafragma más cercano por cota, con un aviso. Lo exacto son las plantas semirrígidas (VS6).

### 4.5 Fuera del compilador

- **El dibujo:** la planta (una flecha de pendiente con su tanto por ciento y las cotas de alero y cumbrera), el alzado, el 3D sólido con su volumen exacto, las cargas y los mapas en su cota real.
- **El editor:** en Propiedades del forjado, «Plano: horizontal | por 2 puntos | por 3 puntos», con los puntos pinchados en planta (enganchados) y su planta o su cota; la tabla; Mover, Copiar, Girar, Simetría y Estirar llevan los puntos con la losa.
- **El agente:** el esquema, la skill (la pregunta de las cubiertas inclinadas en la lista del encargo), `fem resumen`; el peso esperado de A3 y la tributaria, con la superficie real.
- **Las comprobaciones (LI-i):** flexión con axil en las franjas de una losa inclinada.

## 5. Decisiones

**Decididas por el usuario el 2026-12-06:** LI-a…LI-j, todas como se recomendaban.

- **LI-a, el diafragma: los nudos de una losa inclinada, fuera** (recomendado, §4.2.6). La alternativa, un diafragma «en planta» que ate ux, uy y rz de nudos a distinta cota, no conserva el equilibrio de momentos y esconde los empujes. Por contrastar en la sombra qué hace CYPECAD.
- **LI-b, la malla: en planta, con la cota de cada nudo** (recomendado, medido en §3.1). La alternativa, mallar en el plano de cada losa, obligaría a rehacer el arreglo por planta y no gana precisión hasta 45°.
- **LI-c, cómo se mide una carga de superficie:** por la acción de su caso (G real; Q y S en proyección), con `medida` para forzarlo (recomendado). La alternativa: siempre real, y que el usuario escale la nieve.
- **LI-d, las franjas:** en los ejes del plano, con el eje 1 según la pendiente o la horizontal (recomendado). La alternativa, admitir cualquier `eje1`, da franjas en paralelogramo.
- **LI-e, el espesor: perpendicular a la losa** (recomendado: es lo que se encofra). La alternativa, en vertical, como lo acota CYPECAD en sus planos inclinados; por contrastar.
- **LI-f, viento y sismo con cubierta inclinada:** lo de §4.4 por ahora, con aviso, y lo exacto con VS6 (recomendado). La alternativa: adelantar VS6.
- **LI-g, la rampa junto a un muro:** en LI2, la rampa se sujeta en sus dos extremos, en vigas y en pilares partidos; el muro lateral, después y con su medida (recomendado).
- **LI-h, los forjados de viguetas inclinados** (los paños unidireccionales de una cubierta): un tramo propio después de LI1, porque las viguetas son barras y sólo necesitan la cota de sus nudos (recomendado). Los reticulares inclinados entran en LI1 con las macizas.
- **LI-i, la comprobación con axil:** flexocompresión y flexotracción por franja con `beamMNCapacity`, como en los muros (MU3), en un tramo propio (recomendado). Hasta entonces, una losa inclinada queda «sin comprobar» en CO3, no «cumple».
- **LI-j, la sombra:** una cubierta a dos aguas y una rampa de CYPECAD del usuario.

## 6. Criterios

1. Sin `plano`, la salida del compilador bit a bit en todas las referencias congeladas. Con un `plano` horizontal en la cota de la planta, el mismo modelo analítico que sin él.
2. El mismo plano dado por dos puntos, por tres o por otros tres da el mismo modelo analítico (cotas a 1e-12).
3. **Oráculo analítico:** un faldón a un agua en flexión cilíndrica, apoyado en dos líneas, frente a la viga inclinada (momentos a ≤ 1 % con h = 0,25; reacciones y axil a 1e-9 con la estática); el pórtico a dos aguas de láminas frente al de barras resuelto a mano.
4. **Oráculo externo:** la cubierta de §3 a dos aguas en OpenSeesPy (ASDShellQ4 con los mismos nudos): desplazamientos y reacciones a ≤ 0,5 %.
5. **Sin pérdidas:** la resultante de cada caso es la de las cargas físicas con la superficie real (o proyectada, según `medida`) a 1e-9; el peso propio es γ·t·A real; equilibrio del motor en todos los casos.
6. **Metamórficas:** girar y trasladar el modelo en planta, cambiar el orden de las listas y subir todas las cotas da el mismo resultado transformado.
7. **Diagnósticos:** `losa/planos-no-casan`, `losa/pendiente-excesiva`, `muro/cabeza-inclinada` y `losa/empuje-en-diafragma` salen donde deben y en ningún otro sitio; entradas nuevas en el catálogo de no válidos.
8. **Precisión de la malla:** la tabla de §3.1 como regresión (h = 0,75 frente a una referencia fina congelada, con los umbrales medidos).
9. **Coste:** una cubierta inclinada tiene las ecuaciones de la misma planta horizontal sin diafragma; los edificios objetivo no cambian.
10. Una referencia congelada (cubierta a dos y a cuatro aguas, con vigas y con muro hastial; después, la rampa).
11. El volumen del sólido y lo dibujado, en su cota real; el editor da byte a byte lo que se escribiría a mano.
12. La sombra con CYPECAD (LI-j).

## 7. Tramos

- **LI1, la cubierta en el compilador:** el campo, la cota de los nudos, la continuidad, pilares, vigas y muros, el diafragma, las cargas, la hipótesis y los diagnósticos, con los criterios 1 a 10. Al acabar, una cubierta inclinada se calcula con `fem`.
- **LI2, la rampa:** la costura entre plantas y los pilares partidos (con ello, el `dz` de las barras).
- **LI3, los resultados:** las franjas en el plano con su axil, los mapas de membrana, y el viento y el sismo de LI-f. **Hecho el 2026-12-07 (§10).**
- **LI4, la app y el agente:** el dibujo, el editor, la skill y la sensatez. **Hecho (§11).**
- **LI5:** los forjados de viguetas inclinados (LI-h), la comprobación con axil (LI-i) y la sombra.

## 8. LI1, hecho (2026-12-06)

La cubierta inclinada se compila y se calcula con `fem`. El compilador no cambia de versión: sin `plano`, la salida es la de antes bit a bit (las 1 205 pruebas de `src/compilador` y todas las referencias congeladas, idénticas).

### 8.1 Lo que hay

- **Modelo físico** (`fisico.ts`, esquemas regenerados): `Losa.plano`, con 2 puntos (la línea de máxima pendiente: «entre dos plantas») o 3, cada uno `{ x, y, planta?, dz? }`; y `medida: "real" | "proyeccion"` en la carga de superficie (por defecto, según la acción del caso: Q y S en proyección, lo demás por superficie real, LI-c).
- **`src/compilador/inclinacion.ts`:** el plano de cada losa (`planoDeLosa`), la clase `Inclinacion` (a qué plano pertenece cada punto de una planta, lo que crece cada losa y el peso de una viga por trozos) e `inclinarModelo`.
- **Cómo se hace (LI-b):** todo se compila en planta, como siempre, y al final una pasada sobre el modelo analítico sube cada nudo a su plano. Las barras conservan sus zonas rígidas (los pilares, su largo; las demás, su fracción), y cada carga, su resultante (la de lámina, por el cociente de áreas; la de barra no vertical, por lo que crece la barra). Por eso sin `plano` no cambia nada, y por eso no se ha usado `NudoT.z`, que ya significa «nudo intermedio de un muro».
- **Cargas** (`cargas.ts`): el peso propio de la losa y de sus vigas, por superficie y longitud reales (espesor perpendicular, LI-e); las de superficie, según su `medida`. Tras inclinar se comprueba que la resultante de cada caso no ha cambiado (`cargas/perdidas`).
- **Diafragma (LI-a):** los nudos de una losa inclinada quedan fuera del diafragma rígido; los que comparte con una losa horizontal siguen en él, con el aviso `losa/empuje-en-diafragma`.
- **Muros:** la cabeza sigue al plano y sus nudos intermedios se reparten entre la base y la cabeza; si la losa le deja menos de un tercio de la planta, `muro/cabeza-inclinada`.
- **Diagnósticos:** `losa/pendiente-excesiva` (más de 45°), `losa/planos-no-casan`, `muro/cabeza-inclinada`, `muro/empuje-bajo-inclinada`, `losa/empuje-en-diafragma`; plano con desnivel, en una losa de cimentación, con puntos repetidos o alineados, `fisico/valor-no-valido`.
- **Lo que espera a LI3 y lo dice:** las franjas de armado de una losa inclinada no se dan (aviso `franja/losa-inclinada`) y su comprobación queda pendiente («lleva axil y todavía no se comprueba», LI-i). Las estaciones del mapeo de las barras van ya en longitud real.
- **Sensatez:** el peso esperado de la losa, con su superficie real (en la cubierta de prueba, 1,3 % del calculado).

### 8.2 Criterios

| | Criterio | Estado |
|---|---|---|
| 1 | Sin `plano`, bit a bit; plano horizontal, el mismo modelo | pasa |
| 2 | 2 puntos, 3 u otros 3: el mismo modelo | pasa |
| 3 | Oráculo analítico | pasa: el faldón a un agua (40 %, ν = 0: reacciones a 1e-9, M11 a ≤ 1 % del máximo, F11 = −V·sen θ a ≤ 1 %) y el pórtico a dos aguas biarticulado frente al de barras resuelto a mano (el empuje por ∂U/∂H = 0 con flexión, axil y cortante: empuje, momento y axil de cada sección a ≤ 1 %) |
| 4 | Oráculo externo (OpenSeesPy) | pasa, con el umbral medido y no el 0,5 % del plan (§8.5) |
| 5 | Sin pérdidas y equilibrio | pasa (peso propio γ·t·A real, Q en proyección, CM real, equilibrio del motor) |
| 6 | Metamórficas | pasa el giro de 90° con traslación (1e-8) y el orden de las listas (1e-9). Subir todas las cotas no se puede probar: las cotas salen de las alturas, con la planta más baja como origen |
| 7 | Diagnósticos y catálogo de no válidos | pasa (ocho entradas nuevas en `invalidos-c2.ts`) |
| 8 | Regresión de precisión de la malla | pasa (§8.6) |
| 9 | Coste | pasa: las ecuaciones de la planta horizontal sin diafragma (`validacion/li/out_coste.txt`: 2 334 y 2 526 con cualquier pendiente) |
| 10 | Referencia congelada | pasa: `congelado-li` (dos aguas sin vigas, con vigas, con muro, girada 30° al 60 % y cuatro aguas), con los dos solvers |

Pruebas: `src/compilador/inclinacion.test.ts` (22), `congelado-li.test.ts` (10), `oraculo-li.test.ts` (2) y `precision-li.test.ts` (7). Pasan también `src/motor`, `agente`, `visor`, `comprobaciones`, `editor` y `pruebas`. Las de `app/` y los bancos de Chrome no se han pasado.

### 8.3 Hallazgos

- **LI1-1:** pertenecer a un faldón se decide con ε_geom, no con ε_snap. Con ε_snap (5 cm), los nudos junto a la cumbrera eran de los dos planos y salía `losa/planos-no-casan` en una cubierta bien dibujada.
- **LI1-2:** una barra horizontal (la viga de un alero) crece 1 ulp o ninguno según el motor de JavaScript, y sólo uno reescalaba su carga: Bun y Node daban cargas con otra forma. Ahora, lo que no crece a 1e-12 se deja tal cual, y el final del tramo, a 1e-9 m. Lo destapó la referencia congelada (se escribe con Bun y se prueba con Node).
- **LI1-3:** la malla de una losa no es simétrica (C2-3): en la cubierta a cuatro aguas, los cuatro pilares de esquina difieren 5e-4.

### 8.4 Simplificaciones y lo que no está

- **Un escalón entre dos planos que no casan, con viga, no se admite:** siempre es `losa/planos-no-casan`. Dos faldones tienen que cortarse en su lado común.
- La zona rígida de la cabeza de un pilar bajo un faldón toma el espesor t, no t/cos θ.
- Las cargas lineales son por metro en planta, y el momento de transporte de una puntual horizontal usa las coordenadas en planta.
- Una barra entre dos niveles (BN) que acaba en un nudo subido pesa con su largo en planta.
- El empuje en un muro bajo una losa inclinada es un error (`muro/empuje-bajo-inclinada`).
- `Consultas.viga` da los vanos con la geometría en planta (las estaciones del mapeo, en longitud real): es de LI3.
- El peso esperado de la sensatez sólo corrige las losas; lo que crecen pilares, vigas y muros, no.
- El viento y el sismo del programa con una cubierta sin diafragma no se han probado (LI-f, LI3).
- La planta, el alzado y el sólido siguen dibujando la losa plana (LI4), y el editor y la skill no conocen el campo.

### 8.5 El oráculo externo (criterio 4)

`validacion/li/oraculo.ts` escribe el modelo analítico de la cubierta a dos aguas al 30 %, sin vigas y con ellas (h = 0,375, sin peso, con cinco puntuales verticales en los faldones y una horizontal en cada dirección sobre el pilar central), y `oraculo_cubierta.py` lo monta en OpenSeesPy 3.8 con los mismos nudos, ya en su plano: ASDShellQ4, `elasticBeamColumn` con sus offsets y `rigidLink` en las huellas y las caras de las vigas. La prueba (`oraculo-li.test.ts`) compara los desplazamientos de todos los nudos y las reacciones, en fuerza y en momento, frente al mayor de cada caso. Como control va la misma cubierta horizontal y sin diafragma.

| | desplazamientos | fuerzas de reacción | momentos de reacción |
|---|---|---|---|
| inclinada sin vigas, verticales | 0,86 % | 0,03 % | 0,33 % |
| horizontal sin vigas, verticales | 1,04 % | 0,18 % | 0,30 % |
| inclinada con vigas, verticales | 1,23 % | 0,06 % | 0,94 % |
| horizontal con vigas, verticales | 1,19 % | 0,19 % | 0,82 % |
| inclinada, horizontales (las cuatro) | ≤ 0,33 % | ≤ 0,24 % | ≤ 0,17 % |
| horizontal, horizontales (las cuatro) | ≤ 0,30 % | ≤ 0,21 % | ≤ 0,18 % |

El 0,5 % del plan no se cumple bajo las puntuales verticales (hasta 1,23 %), pero tampoco en la cubierta horizontal (1,19 %): es lo que se separan los dos elementos bajo una carga concentrada, no la pendiente. La prueba exige ≤ 0,5 % con las horizontales y en las fuerzas de reacción, ≤ 1,5 % en la flecha y los momentos con las verticales, y que la inclinada no pase de la horizontal en más de 0,2 puntos.

### 8.6 La precisión de la malla (criterio 8)

`validacion/li/congelar-fina.ts` (`out_precision.txt`): la cubierta a dos aguas, ahora compilada con `plano`, horizontal, al 30 % y al 60 %, sin vigas y con ellas; h = 0,75 frente a h = 0,125 (h = 0,25 queda a ≤ 0,6 % en todo).

| h = 0,75 frente a 0,125 | horizontal | 30 % | 60 % | con vigas: horizontal | 30 % | 60 % |
|---|---|---|---|---|---|---|
| flecha | −2,7 % | −2,0 % | −1,7 % | −1,0 % | −0,8 % | −1,0 % |
| axil de los pilares (el peor) | 0,7 % | −0,9 % | −1,2 % | 0,6 % | 0,4 % | 0,3 % |
| momento en cabeza de pilar (el peor) | −3,6 % | −3,3 % | −2,6 % | −0,8 % | −0,7 % | −0,7 % |
| viga del faldón, My | | | | 2,3 % | 1,5 % | 1,5 % |
| viga de cumbrera, My | | | | 0,7 % | −0,8 % | −1,5 % |
| desplazamiento con la horizontal | −0,9 % | −0,9 % | −0,9 % | 0,0 % | 0,1 % | 0,1 % |

La malla proyectada no empeora con la pendiente: lo de §3.1, ahora con el compilador. La regresión (`precision-li.test.ts`, con la referencia fina en `__fixtures__/precision-li.json`) exige los umbrales medidos (flecha 4 %, axiles 1,5 %, momentos de pilar 4,5 %, vigas 3 %, desplazamiento 1,5 %) y que cada cubierta inclinada quede a lo sumo un punto peor que la horizontal.

## 9. LI2, hecho (2026-12-07): la rampa entre dos plantas

Una losa con `plano` cuyo contorno baja hasta la cota de la planta de debajo es una **rampa**. No hay campo nuevo en el modelo físico: se escribe como un faldón de LI1, en la planta de arriba, con el punto bajo de su plano en la planta de debajo (`{ x, y, planta: "<la de debajo>" }`). Sin rampas, la salida de antes bit a bit (las cinco referencias congeladas de LI1, byte a byte; sin cambio de versión del compilador).

### 9.1 Lo que cambia del plan (§4.3): la rampa se malla en su propia capa

El plan dejaba la rampa en la malla de su planta y añadía una costura con la de abajo. No vale: en planta, la rampa coincide con cosas de su planta con las que no se toca (el borde del hueco de la losa de arriba por sus dos lados, una viga o un pilar que pasan por debajo), y el arreglo plano las uniría en falso. Ahora:

- **La capa.** Cada rampa se malla aparte, la última, con su arreglo, sus huellas y sus cargas (`montar(…, rampa)` en `losas.ts`). En ella no entra nada de la planta.
- **Las costuras.** Cada lado del contorno de la rampa que está entero en la cota de una de sus dos plantas (a 1e-6 m, `TOL_COSTURA`) es una costura (`Costura`). Es un trazo exacto en el arreglo de esa planta y en el de la capa, con las mismas estaciones en los dos (las de lo que ya había en la planta más una siembra graduada), y la capa reutiliza los nudos de la planta. Así la rampa comparte nudos con la losa de arriba y con la de abajo, como un muro con una losa (C3).
- **Con una viga en la costura.** Los nudos de la costura que caen en el ancho de una viga de la planta no son de su losa (LV): van al eje de la viga con un enlace rígido, o a la huella del pilar en su zona rígida.
- **Sin nada en la costura** (la rampa arranca de un muro o de un apoyo): un apoyo lineal o una carga dibujados en la planta de debajo sobre la costura de arranque van a la rampa.
- **Los pilares.** Un pilar cuya huella toca la rampa: si el plano, en su eje, queda a menos de un espesor de la cota de una de las dos plantas, la huella va a su nudo de esa planta; si no, el tramo se parte en un **nudo intermedio** a la cota del plano (`topo.partidos`), con la huella de la rampa en él (`<pilar>@<rampa>:huella`). El tramo sale en dos barras (`P:planta` y `P:planta/2`), con las estaciones seguidas y el pilar rígido en el espesor de la rampa bajo el nudo (RV-b).
- **Fuera de los diafragmas** (LI-a): los nudos propios de la rampa. Los de las costuras son de su planta.
- **Las cargas.** Una carga de superficie llega a la rampa si nombra su `losa` o es de toda la planta (sin zona); con una zona y sin `losa`, no. Las lineales, las puntuales y los apoyos de la planta de la rampa van a ella si caen enteros en su región y no en un forjado o una viga de la planta. El peso, por su superficie real.
- **Error `losa/rampa-fuera-de-plantas`:** el contorno baja más allá de la planta de debajo o sube sobre la suya. **`losa/costura`:** las estaciones de una costura no casan (fallo del compilador).

En el modelo «en planta» con que se reparten las cargas y se comprueba que no se pierde ninguna, los nudos que la rampa comparte con la planta de abajo van como clones en la cota de su planta (si no, sus láminas tendrían un área falsa); se deshacen tras subir cada nudo a su plano.

### 9.2 Validación

- **`src/compilador/rampa.test.ts`** (modelos de `src/pruebas/rampas.ts`: dos plantas de 12 × 8 m sobre seis pilares y una rampa de 6 × 4 m al 50 %):
  - cada nudo en su plano; los de los dos extremos, los de las losas de las plantas; ninguno compartido con el borde del hueco; ninguno repetido;
  - el peso por superficie real y la sobrecarga en proyección, exactos (1e-9); el equilibrio;
  - **oráculo analítico:** la rampa sola entre dos apoyos lineales, uno en cada planta, frente a la viga inclinada: reacciones a 1e-9, M a ≤ 1,5 % y N a ≤ 2 % lejos de los apoyos (1 % de media), con h = 0,25;
  - con vigas en las costuras, los nudos de la rampa van a su eje;
  - los pilares partidos: barras, estaciones, zona rígida, huella en el nudo intermedio, el salto de axil; `Consultas.pilar` da el tramo entero y dice que está partido, y se comprueba por trozos (§18.2);
  - el apoyo lineal de arranque; girada 30° y trasladada, la misma malla y resultados a 1e-8; lo que baja de más, error.
- **Oráculo externo** (`validacion/li/oraculo.ts`, `oraculo-li.test.ts`): la rampa sola, con pilares partidos y con vigas, sin diafragmas, frente a OpenSeesPy (ASDShellQ4): bajo las puntuales verticales, desplazamientos a ≤ 1,02 %, fuerzas de reacción a ≤ 0,38 % y momentos a ≤ 1,09 %; con las horizontales, desplazamientos a ≤ 0,52 % y reacciones a ≤ 0,83 %. Lo que separa a los dos elementos en LI1.
- **Referencia congelada** (`congelado-li.test.ts`): tres modelos nuevos (`rampa`, `rampa-pilares-vigas-girada`, `rampa-sobre-apoyo`).
- **Catálogo de no válidos:** una entrada.
- **La malla:** la flecha de la rampa con pilares a los lados, a −3,7 % con h = 0,75 y −0,6 % con 0,375, frente a 0,1875 (como los faldones de LI1).
- **De extremo a extremo:** `fem validar`, `calcular` y `revisar` de la rampa con vigas y pilares; el peso esperado de A3, a 0,54 % del calculado.

### 9.3 Hallazgos

- **LI2-1:** la capa de una rampa, con sus dos costuras ya sembradas, va casi entera por la triangulación y no por la rejilla. Por eso el valor en el centroide de sus láminas es algo peor que en un faldón (1,1 % frente a < 1 % en el oráculo analítico), y junto a un apoyo que sólo da reacción vertical el axil de una lámina tiene picos locales (hasta el 14 % en una; la media, 0,6 %).
- **LI2-2 (previo, no es de las rampas):** con un pilar en el borde de un hueco, la malla de la losa no es la misma tras un giro de 30° (13 nudos cambian junto a los dos pilares; las reacciones, a 3,5e-5). Pasa igual sin la rampa. Sin investigar.
- **LI2-3:** la viga de una costura pesa sin descontar su solape con la rampa (el compilador no cuenta la rampa entre las losas que tapan una viga, porque en general pasa a otra altura): 3,8 kN de más en el modelo de prueba, del lado seguro.
- **LI2-4:** la bajada por áreas tributarias de A3 no sabe de rampas: da su carga a los pilares de la planta de arriba (un pilar partido sale con axil/bajada 0,51, al borde del aviso).

### 9.4 Lo que no está

- **Los lados de la rampa:** sólo se cose por los lados que están en la cota de una planta. Un muro lateral (LI-g), una viga inclinada bajo su borde o una viga zanca no se unen a ella; un pilar, sí.
- **Una rampa de más de una planta,** o en varios tramos con meseta a media altura: la meseta tiene que ser una planta.
- **Los pilares partidos, en las comprobaciones:** por trozos desde LI8 (§18.2). El `dz` de las barras de BN no se ha tocado.
- **Los muros que la rampa cruza** no se cortan ni se unen a ella.
- Como en LI1: las franjas y la comprobación de la losa (LI3), y el dibujo, el editor y la skill (LI4). Las pruebas de `app/` y los bancos de Chrome no se han pasado.

## 10. LI3, hecho (2026-12-07): los resultados de una losa inclinada

Las franjas de armado de una losa inclinada, en su plano y con su axil; los vanos de una viga inclinada; y el viento y el sismo del programa con una cubierta inclinada (LI-f). Sin losas inclinadas, todo sale con los mismos bits (las referencias congeladas de F y de C2–C5, idénticas; sin cambio de versión del compilador).

### 10.1 Las franjas (LI-d)

- **El eje 1, según la pendiente o según la horizontal.** `validar` lo exige (error `losa/eje1-inclinada`, con los dos ángulos que valen). Así las franjas, que se trazan en planta como todas, son rectángulos también en el plano de la losa.
- **s y t siguen en planta** (p·d y p·n): son las coordenadas con que se dibujan, se cruzan con los pilares y las vigas y se buscan las rectas de la malla. `Franja.escala` da los metros reales de cada metro en planta a lo largo (`d`) y a lo ancho (`n`): uno de los dos es 1 y el otro, 1/cos θ.
- **Lo que cambia es el corte** (`esfuerzosFranjas.ts`, en un solo sitio): su plano es perpendicular a la losa (x, la dirección de la franja subida al plano; z, la normal de la losa), su origen está en el plano y su ancho es el real. El motor de cortes ya era 3D. Las rectas de la malla lo son también en el plano de la losa, así que los cortes por fuerzas nodales siguen la malla igual que en una horizontal, y las caras de los pilares, las líneas de apoyo y el escalón no cambian.
- **Los momentos medios, por metro real de ancho** (`anchoEnLosa` es el real). El canto de las muestras de my y mxy (LV2-h) y el traslado del escalón (F3), medidos en la losa.
- **El axil.** Cada estación de una losa inclinada da `axiles` (kN/m por caso, tracción positiva): el N del mismo corte entre su ancho. `EsfuerzosFranjas.envolventeAxil` y `Consultas.axilFranja` dan el mayor y el menor de unas combinaciones, con los pésimos del sismo (VS-o). No es concomitante con los momentos de la estación: la comprobación con axil (LI-i) es de LI5.
- **Las rampas (LI2),** en su capa: sin caras de franja (no se siembran en ella) ni las vigas de su planta, con los pilares que la parten por la recta de su cara o el escalón (si no, el aviso `franja/pilar-sin-cara`, como en un pilar de borde), y con **una estación en cada costura**, del lado de la rampa (`piezas`: la planta con la que se cose): es donde la rampa se empotra en la losa de la planta o apoya en su viga.
- **`fem consultar`:** `franjas` da de cada franja de una losa inclinada su `escala` y su mayor `traccion` y `compresion` (kN/m, con su estación y su combinación); `franja`, la `escala` y, por estación, `axilMax` y `axilMin`. El aviso `franja/losa-inclinada` de LI1 desaparece.

### 10.2 Las vigas inclinadas

`Consultas.viga` medía la media anchura de cada apoyo en planta, con las estaciones de la pieza en longitud real: en una viga inclinada, la cara del pilar quedaba dentro de él (0,15 m en vez de 0,157 al 30 %). Ahora se mide a lo largo de la viga. Y el axil de una viga con nudos fuera del diafragma en una planta con losas inclinadas tiene valor (`axilSinValor: false`): antes se daba por nulo, como en un diafragma rígido. En una horizontal, los mismos bits.

### 10.3 Los mapas de membrana

F11, F22 y F12 ya estaban en los mapas (I4) con la regla del campo nulo: en una cubierta inclinada salen con sus valores (cientos de kN/m junto a los pilares de cumbrera) y en la horizontal con diafragma, nulos. No ha hecho falta cambiar nada; queda atado con una prueba.

### 10.4 El viento y el sismo del programa (LI-f)

Hasta hoy, una cubierta inclinada con el viento del programa no compilaba (`carga/sin-destino`: la puntual del viento iba al diafragma de la planta, que no tiene nudos) y con el sismo el cálculo salía «no válido» sin decir por qué.

- **La banda de fachada** (`viento.ts`): sobre la última planta de cada punto del ancho, lo que sube su cubierta inclinada (el punto más alto de sus faldones en esa recta). Vista de frente, el rectángulo hasta la cumbrera; por el hastial, los triángulos. La altura del edificio (la de la esbeltez) es la de la cumbrera. ce sigue siendo el de la cota de la planta.
- **Dónde va** (`cargas.ts`): la puntual del viento que cae en una losa inclinada se reparte entre los nudos de las losas inclinadas de la planta, por su área tributaria en planta y con una variación lineal a través del viento: la misma resultante y el mismo momento respecto a la vertical que la puntual en su punto, exactos. Aviso `viento/cubierta-inclinada` (info).
- **Una puntual horizontal del usuario en un faldón** lleva ahora su punto a la malla, como cualquier puntual. Antes no se sembraba (SP-5) y acababa en `carga/sin-destino` o, en una planta con una losa horizontal al lado, en el diafragma de ésta.
- **El sismo:** con algún diafragma en el modelo, la masa de la cubierta vibra con el más cercano por cota (lo que ya hacía VS2 con lo que no es de un diafragma), con el aviso `sismo/cubierta-inclinada`, que dice que es una aproximación y de qué lado queda. Sin ninguno (un edificio de una planta con toda la cubierta inclinada), el error `sismo/sin-diafragma` al compilar: hasta las plantas semirrígidas (VS6), su sismo va con casos a mano.

### 10.5 Validación

- **`src/compilador/franjas-li.test.ts`:**
  - **a lo largo de la pendiente:** el faldón de 6 × 2 m al 40 % sobre tres apoyos lineales. En el apoyo intermedio, por los dos lados, la suma de las franjas da el momento, el cortante y el axil del cuerpo libre **a 1e-8** (con las reacciones del cálculo); las estaciones de paso, el momento a ≤ 1,5 % y el axil a ≤ 3 % de los de la viga inclinada;
  - **a través de la pendiente:** un faldón de 2 × 8 m al 50 % que salva la luz en horizontal entre sus dos lados inclinados. Es una viga de sección inclinada: la componente normal de la carga la flecta (mx = p·cos θ·y·(b − y)/2 **por metro real** de ancho, a ≤ 2 %) y la de su plano da un axil lineal en el ancho (medio nulo; el de cada mitad, a ≤ 8 % del de la viga). Con el ancho en planta, el momento saldría 1/cos θ mayor;
  - una cubierta a dos aguas sobre pilares: las mismas estaciones que la horizontal (1 321, 32 de cara), y girada 90° y trasladada, las mismas a 1e-6;
  - la rampa: las estaciones de sus dos costuras, y entre las dos sujetan el peso y la sobrecarga de la rampa **a 1e-8**;
  - el eje 1 a 30° de la pendiente, error.
- **`src/compilador/congelado-li3.test.ts`** (`validacion/li/congelar-franjas.ts`): las franjas de la cubierta sin vigas y con ellas y de la rampa con pilares y vigas, girada: 90 franjas y 2 820 estaciones.
- **`src/compilador/vientoSismoLI.test.ts`** (`validacion/li/viento-sismo.ts`): las áreas de la banda (rectángulo y triángulos, exactas), la resultante y el momento de las cargas repartidas (1e-9), las reacciones, la puntual del usuario en la malla, el error y el aviso del sismo.
- **`src/agente/franjasLI.test.ts`:** las consultas (el axil de cada estación, el de `EsfuerzosFranjas` combinado), los vanos de una viga inclinada y los mapas de membrana.
- Una entrada más en el catálogo de no válidos (`losa/eje1-inclinada`).

Lo medido en la cubierta a dos aguas al 30 % frente a la misma horizontal, con el peso propio (franja por el pilar central de la cumbrera, h = 0,75): la cara del pilar, −40,9 kN·m/m frente a −64,0, con 225 kN/m de tracción en su metro; el vano, 14,7 frente a 16,6, con 20 kN/m. Es lo de §3.2: como losa plana, los momentos salían del 60 al 94 % altos y el axil no existía.

### 10.6 Lo que no está

- **La comprobación de la losa** sigue pendiente («lleva axil y todavía no se comprueba»): flexión con axil por franja, LI5 (LI-i). Las demandas ya se calculan.
- El axil de una estación es el de su franja (o el de la ventana del pilar); no hay Nxy ni el axil transversal.
- La franja de una rampa sólo tiene estaciones exactas en sus costuras y en los pilares cuya cara sigue la malla.
- **El 3D del armado y el diagrama de la franja** de la app dibujan la losa inclinada en la cota de su planta, y el axil no se ve en la app (LI4).
- **El sismo de un edificio de una planta con cubierta inclinada,** y el exacto de cualquier cubierta inclinada: VS6. **Hecho el 2026-12-24** (`viento-sismo.md` §15).
- El viento sobre la cubierta va con el coeficiente eólico global del edificio (cp − cs), no con los de cubierta del Anejo D. **Hecho el 2026-12-24** (`viento-cubiertas.md` §12): los faldones llevan su presión por zonas, y la banda de fachada de §10.4 cuenta ya sólo las paredes.
- Las pruebas de `app/` y los bancos de Chrome no se han pasado.

## 11. LI4, hecho (2026-12-07): la app, el editor y la skill

El cálculo no cambia: sin losas inclinadas, todo lo dibujado y lo escrito sale como antes (las pruebas del sólido, del alzado, de las cargas y de los desniveles, idénticas).

### 11.1 Lo que se dibuja

Un solo ayudante, `inclinacionFisico(f)` (`src/compilador/inclinacion.ts`), da desde el modelo físico el plano de cada losa inclinada, si es una rampa y lo que sube cada punto de cada planta, con las reglas de `validar` (la misma clase `Inclinacion`): lo dibujado va donde se calcula. La prueba compara lo que sube cada nudo del modelo analítico con lo que dice el ayudante (1e-8).

- **Sólido 3D** (`src/visor/solido.ts`, `inclinarPiezas`): todo se construye con la losa horizontal y al final cada vértice sube a su sitio, como `inclinarModelo` con los nudos. La losa, con la cara superior en su plano y el canto en perpendicular (e/cos θ en vertical): su volumen es el de su superficie real por su canto. Las vigas y los apoyos, lo que sube cada punto; la cabeza de los pilares, lo que sube su eje; la de los muros, cada punto; los extremos de las barras, cada uno. Las vigas y los muros llevan un vértice donde cruzan una cumbrera. Una rampa no tapa nada de su planta.
- **Alámbrico físico y alzado** (`alambrico.ts`, `agente/render/alzado.ts`): las mismas cotas. En el alzado, la losa cortada por su plano con su pendiente rotulada («A 30 %»), las vigas quebradas en la cumbrera, los pilares hasta la losa y la cabeza de los muros siguiéndola. El alzado analítico ya iba con los nudos reales.
- **Planta:** el rótulo del forjado lleva su pendiente («A · maciza 25 · 30 %»; una rampa, « · inclinada»).
- **Cargas dibujadas** (`render/cargas.ts`, `cargas3d.ts`): las de superficie, sobre el plano (`RegionCarga.plano`, `cotaRegion`); las lineales, quebradas en la cumbrera; las puntuales y las de viga, en su cota.
- **Armado:** el mapa de franjas en 3D y los refuerzos barra a barra, sobre el plano.

### 11.2 El editor

- **Forjados, columna «plano»** (grupo «Cota» de Propiedades): «x y [dz] [@planta]; …», dos o tres puntos. «0 0; 6 0 1,8» es un faldón que sube 1,80 m en 6 m. Vacía, horizontal. No vale en un unidireccional ni en una losa de cimentación.
- **Cargas, columna «medida»** (real o proyección), que la ficha sólo enseña si el proyecto tiene alguna losa inclinada (`DefTabla.sobra`).
- Mover, Copiar, Girar, Simetría y Estirar llevan los puntos del plano con la losa; subir o bajar de planta y renombrar una planta, la de los puntos que la nombran (es una referencia más).

### 11.3 Resultados, agente y skill

- **Resultados · Armado:** la ficha de la franja de una losa inclinada da su ancho real y, por estación, el axil mayor y menor (kN/m), con la nota de que no es concomitante y de que la losa aún no se comprueba con él.
- **`fem resumen`:** de cada losa inclinada, su `pendiente`, `rampa` y `m2Reales`.
- **Skill:** la pregunta de la cubierta inclinada o la rampa en la lista de datos del encargo, y los convenios de `plano`, `medida`, la rampa, sus errores y lo que da `fem consultar franjas`.

### 11.4 Validación

- `src/visor/inclinada.test.ts`: los planos frente a los nudos del compilador; el volumen de la losa (el de la horizontal entre cos θ, a 1e-8); cabezas de pilares, vigas (cumbrera, alero y la que sube y baja) y muro; alámbrico, alzado y cargas; la rampa; sin plano, las piezas de antes.
- `src/editor/inclinada.test.ts`: el texto del plano de ida y vuelta y sus errores; las dos columnas; el modelo movido y girado 90° compila con la misma pendiente y la misma cumbrera; la referencia a la planta.
- A mano en la app, con la cubierta a dos aguas de dos plantas: el 3D sólido y el alzado por el pórtico.
- Pasan las pruebas de `src/visor`, `src/editor`, `src/agente`, `src/pruebas` y `app/` (207). Los bancos de Chrome no se han pasado.

### 11.5 Lo que no está

Hecho el 2026-12-08 (§15).

- **Una herramienta para dibujar la pendiente** (dos clics con sus cotas): el plano se escribe en Propiedades o en la tabla.
- La viga de cumbrera se dibuja con la cara de arriba a dos aguas (sus bordes, a b/2 del eje, quedan p·b/2 por debajo de la cumbrera), y el canto de las vigas inclinadas, en vertical.
- La cabeza de un pilar se recorta plana, a la cota de su eje menos el canto.
- El alzado de Comprobación (`comprobacionVistas.ts`) y los apoyos del alámbrico siguen en la cota de la planta.
- Copiar una losa inclinada a otra planta deja los puntos que nombran una planta en la que nombraban.
- La bajada tributaria de A3 con rampas (LI2-4) y `fem render` de mapas en planta, sin cambios.
- La comprobación con axil (LI5).

## 12. LI5, hecho (2026-12-07): la comprobación con la tracción de membrana (LI-i)

Una losa inclinada ya no queda «sin comprobar»: `fem comprobar`, `fem armar` y Comprobación la comprueban y la arman con su tracción de membrana. Sin losas inclinadas, los mismos bits (las referencias congeladas de CO3, CO4 y LI3, idénticas).

### 12.1 Lo que hay

- **El rasante de las franjas** (`esfuerzosFranjas.ts`): cada estación de una losa inclinada da, además de su axil, el rasante de membrana de su corte (`rasantes`, kN/m por caso), de los mismos cortes que el momento y el axil (fuerzas nodales en las caras y los apoyos, campos en las de paso).
- **Las demandas por combinación** (`EsfuerzosFranjas.porCombinacion`, `Consultas.demandasFranjaLosa`): de cada estación y cada combinación, el momento de Wood–Armer de cada cara, el axil n y la **tracción de dimensionado n + |nxy|** (la de una malla ortogonal en tensión plana, CE Anejo 19, anejo F); con el sismo del programa, los signos pésimos (VS-o).
- **`demandas/losas.ts`:** cada estación lleva `axil`: la frontera de los pares (M de la cara, tracción) que pueden mandar, como en los muros (MU3), la mayor tracción y la mayor compresión de ELU con su combinación, y la tracción de la ELS cuasipermanente.
- **`comprobar/losas.ts`:**
  - **macizas y ábacos:** la fila de flexión de cada cara es «Flexión con la tracción de membrana: MEd ≤ MRd(N)», con la sección exacta de los muros (`capacidadFranja`: cada capa a su profundidad) y todos los pares de la frontera; además N ≤ As·fyd;
  - **nervios de un reticular (sección en T):** el momento equivalente MEd + N·h/2 contra el MRd del módulo de forjados. Es una cota: con la tracción T en las barras y el brazo z, T·z = M + N·(h/2 − a) ≤ M + N·h/2;
  - **cortante sin cercos:** VRd,c − 0,15·σt·b·d, con σt = N/Ac de la combinación del cortante (§6.2.2), estación a estación;
  - **fisuración:** con Mcp + Ncp·h/2;
  - **la compresión no se cuenta a favor** (entra como 0). Si pasa del 10 % de fcd·Ac (`COMPRESION_RELEVANTE`), la losa queda **pendiente**: «trabaja como un muro, y su pandeo no se comprueba».
- **Proponer** (`armar/losas.ts`): sin cambios; las zonas que no cumplen con la tracción piden refuerzo como las de flexión.
- **App y skill:** la nota de la ficha de la franja y los convenios de la skill dicen lo que se comprueba.

### 12.2 Validación

- `src/comprobaciones/losasInclinadas.test.ts` (9 pruebas): la sección con tracción frente a un bloque rectangular escrito aparte (≤ 1,5 %); la regla de los nervios, cota de la exacta; las demandas son la frontera de todos los pares de todas las combinaciones; las filas de flexión, por fuerza bruta combinación a combinación; la rebaja del cortante; la fisuración; la guarda de la compresión; lo propuesto cumple y el armado de la misma cubierta horizontal no; el reticular.
- `src/compilador/franjas-li.test.ts`: el rasante de un faldón con carga según la horizontal frente al de la viga (V = p·sen θ·(b/2 − y), ≤ 3 %), `porCombinacion` frente a la cuenta a mano, y nada en una losa horizontal.
- Referencia congelada (`validacion/li/congelar-li5.ts`, `src/comprobaciones/congelado-li5.test.ts`): la cubierta a dos aguas al 30 % maciza, con vigas y reticular.

### 12.3 Lo medido (`validacion/li/comprobacion.ts`, `out_comprobacion.txt`)

La losa A de la cubierta de §3 con peso propio, 1,5 kN/m² de cargas muertas y 1 de uso, propuesta y comprobada:

| Cubierta | Tracción máx. (kN/m) | Compresión máx. | Refuerzos (kg) | Cumple |
|---|---|---|---|---|
| dos aguas, horizontal | 0 | 0 | 12 (195) | sí |
| dos aguas, 10 % | 442 | 242 | 11 (356) | sí |
| dos aguas, 30 % | 429 | 176 | 10 (358) | sí |
| dos aguas, 60 % | 287 | 124 | 9 (264) | sí |
| con vigas, horizontal | 0 | 0 | 5 (36) | sí |
| con vigas, 30 % | 232 | 143 | 3 (93) | sí |
| cuatro aguas, 30 % | 1 526 | 181 | 13 (272) | sí |
| reticular, horizontal | 0 | 0 | 8 (153) y 12 zonas de cercos | sí |
| reticular, 30 % | 481 | 115 | 15 (187) y 8 zonas de cercos | sí |

La tracción manda en la cara superior junto al pilar de cumbrera: el acero de los refuerzos casi se dobla (195 → 358 kg) aunque el momento de esa cara baja con la pendiente (§3.2). En la de cuatro aguas, los 1 526 kN/m son del metro del pilar central.

### 12.4 Decisiones de Claude (confirmadas por el usuario el 2026-12-22 (`decisiones-por-confirmar.md`))

- **LI5-a:** la tracción de dimensionado es n + |nxy| en cada dirección de armado (las franjas van según la pendiente y según la horizontal).
- **LI5-b:** la compresión no se cuenta a favor, y por encima del 10 % de fcd·Ac la losa queda pendiente (no se comprueba el pandeo de una losa que trabaja como lámina comprimida).
- **LI5-c:** en los nervios de un reticular, el momento equivalente MEd + N·h/2 (del lado seguro), no la sección exacta.
- **LI5-d:** el cortante con cercos (nervios, ábacos y macizas con cercos) sigue con las filas del módulo, sin la tracción.
- **LI5-e:** el momento y la tracción de cada par son los de la misma combinación (con el sismo, sus pésimos), no el mayor momento con la mayor tracción.

### 12.5 Hallazgos y lo que no está

- **LI5-1, sin fallo:** el comentario de cabecera de `comprobar/muros.ts` decía que la fisuración de las franjas de los muros toma n·(d − t/2), del lado inseguro; el código ya toma n·t/2 desde A3-17, como las losas. Corregido el comentario.
- **LI5-2 (previo, de LI1):** el peso propio esperado de la revisión (A3) no cuenta lo que crecen los pilares de la cumbrera ni las vigas que suben: del 1 al 2 % por debajo del calculado en la cubierta de §3 (su umbral es el 10 %).
- El punzonamiento de una losa inclinada sigue como el de una horizontal (sin la componente del axil del pilar en el plano de la losa).
- La flecha de las losas, la rampa de más de una planta y el viento con los coeficientes de cubierta, como en §10.6.

## 13. LI5, hecho (2026-12-07): los paños de viguetas inclinados (LI-h)

Sin `plano` en los paños, la salida de antes bit a bit (sin cambio de versión del compilador).

### 13.1 Lo que hay

- **Modelo:** `PanoUnidireccional.plano`, como el de una losa (dos o tres puntos). Un paño no puede ser una rampa (si baja hasta la planta de debajo, `losa/rampa-fuera-de-plantas`) ni llevar `desnivel` con el plano.
- **Compilador:** el paño se compila en planta, como siempre (rectas comunes, viguetas de apoyo a apoyo, reparto por la palanca), y se registra como un faldón más de `Inclinacion` (`Inclinacion.pano(i)`): la pasada final de LI1 sube sus nudos, y con ellos las vigas, los pilares y los muros que toca. Sus nudos quedan fuera del diafragma rígido (LI-a). El peso propio va por superficie real (pp/cos θ) y las cargas de superficie, con `medida` (LI-c). Los planos de dos forjados (losa o paño) que comparten un lado tienen que casar. El viento del programa trata los paños inclinados como faldones; el sismo, como en §10.4.
- **Fuera del compilador:** `inclinacionFisico` da el plano de los paños; el sólido (las viguetas, con la cara de arriba en el plano), el alámbrico, el alzado («A 30 %») y las cargas dibujadas van en su cota; la columna «plano» vale en un unidireccional, y «medida» se enseña con un paño inclinado; Mover, Girar, Simetría, Estirar y las referencias llevan el plano; `fem resumen` da `pendiente` y `m2Reales`; el peso esperado de A3 va por superficie real; la skill.

### 13.2 Validación

- `src/compilador/viguetasInclinadas.test.ts` (14 pruebas):
  - **oráculo analítico:** un paño de 6 × 3 m al 40 % con las viguetas empotradas en sus dos extremos. La del centro es una biempotrada inclinada: cortante W·cos θ/2, axil ±W·sen θ/2 y momento W·cos θ·Lr/12, a 1e-8, con el peso propio y la carga muerta (superficie real) y la nieve (proyección);
  - la cubierta a dos aguas de viguetas al 30 %, según la pendiente y según la horizontal: nudos en su plano, sin diafragma, la resultante de cada caso con la superficie real y la carga de una vigueta interior;
  - el peso esperado de A3 frente al calculado; el plano horizontal da el modelo de siempre, byte a byte; girada 90° y trasladada, las mismas reacciones; un paño y una losa que comparten la cumbrera; los errores; el viento y el sismo del programa.
- `src/visor/viguetasInclinadas.test.ts`: el dibujo, el editor y el resumen. Cuatro entradas en el catálogo de no válidos de C4.
- Referencia congelada: los dos paños de `congelado-li5.json`.

### 13.3 Simplificaciones (confirmadas por el usuario el 2026-12-22 (`decisiones-por-confirmar.md`))

- **LI5-f:** el intereje se mide en planta. Con las viguetas según la horizontal, la separación real es intereje/cos θ; la carga de cada una es la de su banda en planta, exacta.
- **LI5-g:** la sección de la vigueta va con su eje fuerte en el plano vertical (no girada con el faldón) cuando corre según la horizontal.
- **LI5-h:** lo que el paño ya pesa en la mitad del ancho de la viga (AU-4) se descuenta sin el 1/cos θ: la viga pesa algo de más, del lado seguro.
- La bajada tributaria de A3 no cuenta el 1/cos θ (desde §15, sí).

## 14. La sombra (LI-j), sin hacer

Hacen falta los modelos de CYPECAD del usuario: una cubierta inclinada (mejor a dos aguas, de losa y de viguetas) y una rampa, con sus listados de esfuerzos y de armado.

## 15. Lo que quedaba de LI4 (2026-12-08)

De §11.5. El cálculo no cambia: sin losas inclinadas, todo lo dibujado, lo copiado y la bajada tributaria salen como antes (pasan las pruebas de `src/visor`, `src/agente` y `src/editor`).

- **La herramienta para dibujar la pendiente,** en otra sesión (commit b87c8a8): con una pendiente en la plantilla de Forjado, un clic más en el lado bajo (el alero) inclina el forjado; prueba en `src/editor/dibujo/pendiente.test.ts`.
- **El alzado de Comprobación** (`comprobacionVistas.ts`), en la cota real, con las reglas del alzado del modelo: cada tramo de pilar hasta lo que sube su eje, los vanos de viga con la cara de arriba quebrada en la cumbrera (cortados, en su cota en el cruce), y las losas y el punzonamiento cortados por su plano con el canto e/cos θ.
- **Los apoyos del alámbrico** (`alambrico.ts`), bajo la losa inclinada: el puntual, lo que sube su punto; el lineal, cada punto y quebrado en la cumbrera.
- **Copiar una losa o un paño inclinados a otra planta** (`copiarAPlantas` y la herramienta Copiar a plantas marcadas, `planoCopiado` en `edicion.ts`): los puntos de su plano que nombran una planta nombran la que está tantas plantas por encima o por debajo del destino como estaba del origen (una rampa de P1 a P0 copiada una planta arriba baja a P1); la propia planta deja de nombrarse. Si esa planta no existe, el punto queda a la misma altura sobre la losa, sin planta, y se avisa (una rampa deja de llegar a la planta de debajo).
- **El sólido** (`inclinarPiezas` en `solido.ts`):
  - la cabeza de un pilar bajo un solo faldón, en la cara inferior de la losa (cada vértice de arriba, lo que sube su punto menos e/cos θ − e); bajo una cumbrera, plana a la cota de su eje, como antes;
  - las vigas: la cara de arriba sigue a la losa; el resto de la sección cuelga del eje, con el canto en perpendicular a la pendiente de la viga (h/cos α en vertical; más allá de sus extremos, su recta prolongada). Una viga según la pendiente tiene el volumen de la horizontal entre cos θ; la de cumbrera, la cara de abajo plana.
  - Sigue igual: la cara de arriba de la viga de cumbrera, plana a la cota de sus bordes (p·b/2 bajo la cumbrera; la losa, recortada por su huella, deja ahí la muesca de siempre).
- **La bajada tributaria de A3** (`tributaria.ts`):
  - **LI2-4:** la carga de una rampa (su peso y sus cargas de superficie: las que la nombran y las de toda la planta sin zona, como el compilador) se reparte entre sus dos plantas, lineal con su cota: lo del punto a una altura t del arranque, (1 − t) a los pilares de su planta y t a los de la de debajo. Es exacto por celda (el peso es lineal: se integra en el centroide de cada trozo). En la rampa de prueba con pilares a los lados, el pilar partido pasa de axil/bajada 0,51 a 0,73;
  - el peso de los faldones y de los paños inclinados, y sus cargas de superficie por superficie real (las de G; las de Q y S, en proyección, como `medida`), con 1/cos θ, como el peso esperado.
- **Validación:** `src/visor/inclinadaDetalles.test.ts` (la cabeza del pilar del alero en la cara inferior; el volumen de la viga según la pendiente, el de la horizontal entre cos θ a 1e-8; la cara de abajo de la de cumbrera, plana; los apoyos del alámbrico; `planoCopiado` y la rampa copiada; la bajada de un faldón frente al peso esperado; la de la rampa, sin perder nada y mitad arriba y mitad abajo a 1e-6; el alzado de Comprobación de la cubierta con su armado propuesto). `inclinada.test.ts`, con la cabeza nueva del pilar del alero.
- **No está:** las cargas lineales y puntuales que caen en una rampa siguen en la bajada a los pilares de su planta; `fem render` de mapas en planta, sin cambios.

## 16. LI6, propuesta (2026-12-08): la viga a nivel de forjado junto a una losa inclinada

**Qué se pide** (el usuario, con un croquis en alzado): poner una viga a nivel de forjado aunque al lado haya una losa inclinada que no está a esa cota en el lado que comparten. Por ejemplo, el zuncho del borde de un hueco a nivel de planta, con una losa inclinada que baja justo al lado, o una losa inclinada que arranca bajo la cara de una viga de la planta.

**Cómo está hoy** (`validacion/li/sondaVigaLado.ts`, rampa de prueba de `src/pruebas/rampas.ts`, h = 0,75):

| caso | hoy |
|---|---|
| rampa (llega a la planta de debajo) con vigas a nivel de P1 por sus lados | **vale**: la rampa va en su capa (LI2) y no se une a lo que coincide con ella en planta; las vigas, a 6,00 |
| faldón que baja 1,5 m (no llega a la planta de debajo), sin vigas, en el hueco de la losa | `losa/planos-no-casan` |
| el mismo, con vigas a nivel por sus lados | `losa/planos-no-casan` |
| el mismo, 0,30 m más estrecho que el hueco y las vigas en esa franja | `losa/planos-no-casan` (LV une la losa a las caras de la viga) |
| faldón que arranca 0,40 m bajo una viga de la planta (escalón con viga) | `losa/planos-no-casan` |

O sea: la rampa ya lo admite, y un faldón que no llega a la planta de debajo sólo puede tocar lo de su planta si se corta con ello a su cota. Es lo que LI1 decidió dejar fuera (§8: «un escalón entre dos planos que no casan, con viga, no se admite»), aunque §4.2 punto 2 lo había previsto.

**Propuesta (LI6, compilador):**

1. **Un faldón con algún escalón se malla en su capa,** como la rampa de LI2: no se une en falso a lo que coincide con él en planta. Se cose (las mismas estaciones y los mismos nudos, `Costura`) por los tramos de su contorno en los que su plano da la cota de lo que toca, a ε_geom. Los faldones sin escalón (las cubiertas de hoy) siguen en la capa de su planta: los mismos bits.
2. **En un tramo con escalón y con una viga, un muro o un apoyo lineal,** los nudos del borde del faldón se unen a su eje con un enlace rígido con el brazo vertical (la unión de LV con la diferencia de cota). La viga se queda a nivel de su planta.
3. **La cota de una viga que toca una losa horizontal y una inclinada que no casan** es la de la horizontal (la planta). Una viga que sólo toca losas inclinadas sigue a su plano, como hoy (el zuncho del alero).
4. **Un tramo con escalón sin nada debajo** es error (`losa/escalon-sin-apoyo`, el de DN-b), con el tramo y las dos cotas.
5. **Lo demás, como en LI2:** el pilar que toca el faldón por debajo de su planta se parte a la cota del plano; los nudos propios del faldón, fuera del diafragma; las cargas que nombran el faldón van a él, y las de la planta sin zona, a lo que haya en su punto a la cota de la planta.

**Validación prevista:**

- los cinco casos de la tabla compilan y calculan con el equilibrio de siempre; las referencias congeladas de antes, idénticas;
- oráculo analítico: un faldón en flexión cilíndrica colgado de una viga por su borde alto con un escalón Δ, frente a la viga inclinada con el brazo rígido (reacciones por estática, M y N);
- OpenSeesPy: el escalón con `rigidLink` desde el borde del faldón al eje de la viga;
- metamórficas: girado y trasladado en planta, el orden de las listas.

**Decisiones (por tomar el usuario):**

- **LI6-a:** sólo los faldones con escalón van en su capa (recomendado: así los de hoy no cambian ni un bit). La alternativa es mallar siempre todo faldón en su capa.
- **LI6-b:** entre una losa horizontal y una inclinada, la viga va a nivel de la horizontal (recomendado). Entre dos inclinadas que no casan, a la más alta de las dos en cada punto, como DN-e.
- **LI6-c:** un escalón sin viga, muro ni apoyo lineal es error (recomendado, como DN-b). La alternativa es dejar el borde libre con un aviso: es una junta entre las dos losas.
- **LI6-d:** la unión del borde del faldón al eje de la viga, con el brazo vertical entero, de la cara superior de la losa al eje de la viga en la cota de la planta (recomendado, como el plano de la cara superior de RV-b). No se modela la excentricidad de la losa respecto a su plano medio.

**Aparcada el 2026-12-08** (el usuario). Matiz suyo antes de aparcarla: en el escalón hay **dos vigas**, porque todo forjado acaba en su viga. Una es la del borde del faldón, que sigue su plano; la otra, la de la losa horizontal, a nivel de planta. Con eso sobran LI6-b y LI6-d, y LI6-c pasa a ser «un borde con escalón sin su viga es error». Quedan abiertas tres preguntas:
- cómo se sabe qué viga es de qué losa (automático por el lado o un campo en la viga);
- si las dos vigas van atadas cuando se solapan en canto;
- los extremos de la viga inclinada (el pilar partido a su cota, o apoyada en otra viga).

## 17. LI7, hecho (2026-12-15): las vigas que van con una rampa (un graderío)

Pedido por el usuario para el graderío de un cine: tres rampas de la planta alta a la de debajo, con vigas y pilares dibujados bajo ellas. Hasta ahora la rampa se mallaba aparte (§9.1) y las vigas de su planta se quedaban horizontales, a la cota de la planta, sin unirse a ella: hacían falta barras auxiliares. No reabre LI6 (§16, aparcado): un escalón entre dos losas de la misma planta sigue igual.

### 17.1 Qué viga va con la rampa (decidido con el usuario: regla automática y un campo)

Tramo a tramo (entre dos puntos seguidos de la viga), con las vigas de la planta de la rampa:

- **dentro de la rampa:** va con ella;
- **sobre el lado alto o el bajo** (los que están en la cota de una planta, las costuras de §9.1): es de la planta;
- **sobre un lateral:** de la planta si al otro lado hay un forjado suyo (losa horizontal o paño: el zuncho del hueco); si no, de la rampa (su viga de borde);
- **`nivel` en la viga** lleva la contraria: `"planta"` la deja a nivel; `"rampa"` la lleva con la rampa en la que está o que bordea (`viga/nivel-sin-rampa` si no hay ninguna);
- un tramo que cruza el borde de la rampa sin un punto en él es un error (`viga/cruza-borde-rampa`): no se parte solo, se pide el punto.

La regla está en `rampaDeSegmento` (`vigasRampa.ts`) y la usan el compilador y el dibujo: lo dibujado va donde se calcula.

### 17.2 Cómo se calcula

- El tramo lleva `TramoViga.rampa` (el índice de su losa). Sus nudos son de la capa de la rampa (`NudoT.rampa`): se siembran en su malla y bajan a su plano con ella.
- **En un pilar que la rampa cruza,** la viga llega al nudo en que la rampa lo parte (`pilarEnRampa`, el mismo de §9.2; se crea aunque la huella no toque la losa). Bajo ese nudo el pilar es rígido en el canto de la viga (o en el espesor de la rampa, el mayor).
- **En el lado alto,** el extremo es el nudo de la planta; **en el bajo,** el de la planta de debajo (un pilar, un nudo de sus vigas, o uno nuevo, partiendo la viga de debajo si cae en ella).
- Donde un tramo de rampa comparte punto con uno de la planta que no está en su cota (un lateral que sigue en horizontal), cada uno tiene su nudo: no se unen.
- **Las vigas de la rampa no se cruzan con las de la planta** aunque coincidan en planta (están a otra cota).
- **Unión con la losa: por el eje,** con los nudos de la malla sobre el eje de la viga. No por sus caras (C5): la capa de la rampa no tiene anchos de viga. La losa llega al eje y la luz libre no se acorta.
- **Peso propio y cargas lineales de viga,** por la longitud real (× √(1 + p²), con p la pendiente a lo largo de la viga). El peso descuenta lo que la viga solapa con la rampa desde LI8 (§18.4).
- En el modelo en planta, el extremo que es de la planta de debajo va en un clon a la cota de la planta (como las láminas de la rampa, §9.1), que se deshace al inclinar.

### 17.3 El pilar cerca del lado alto

El primer fallo del encargo. La huella del pilar iba al nudo de la planta si el plano de la rampa quedaba a menos de un espesor t bajo ella; algo más abajo (0,43 m con t = 0,40) el pilar se partía, y con una viga de la planta de más canto en esa cabeza el trozo corto quedaba sin longitud flexible (`pilar/tramo-flexible-nulo`).

Ahora va al nudo de la planta si el plano queda a menos de max(t, ocupa + 0,10 m), con `ocupa` lo que la planta ocupa bajo su cota en ese pilar (el mayor canto de sus vigas, o el espesor de su losa) cuando es más que t. Con `ocupa` ≤ t, lo de antes bit a bit. El 0,10 es `TRAMO_MINIMO_PILAR`: el trozo flexible mínimo.

### 17.4 Validación (`src/compilador/graderio.test.ts`, 13 pruebas; 17 desde LI9)

Un graderío de 6 × 4 m al 50 % sobre cuatro pilares, con dos vigas longitudinales (con un punto en cada pilar) y dos transversales:

- cada barra de viga, en el plano a 1e-9, del pie a la cabeza; las transversales, horizontales a su cota;
- los nudos de las vigas son los de la losa (salvo los de los pilares, que la losa alcanza por su huella);
- cada pilar se parte a la cota del plano, las dos vigas llegan a ese nudo y el pilar es rígido en su canto (0,50);
- el peso de las vigas por su longitud real y el equilibrio, a 1e-9; la sobrecarga, la misma con y sin vigas;
- girado 30° y trasladado: las mismas reacciones (1e-8 el total, 1e-6 cada pilar);
- **contraste con LI1** (validado con OpenSeesPy, §8): el mismo forjado como faldón de una sola planta con las vigas unidas por el eje da las mismas reacciones en los pilares y la misma flecha a ≤ 3 % (malla de 0,25);
- `nivel: "planta"`, la viga de borde, el zuncho de un hueco (de la planta; con `nivel: "rampa"`, de la rampa) y los dos errores;
- el pilar a 0,30 m bajo la planta con t = 0,25: con una viga de 0,80 no se parte y la rampa se une a su nudo de la planta; sin ella, se parte como antes;
- el dibujo: `partirViga` y `subidaViga` dan la cota del cálculo.

Las referencias congeladas de antes, sin cambios (sin vigas en una rampa y sin `ocupa` > t no cambia nada: no hay cambio de versión del compilador).

El modelo real (una copia, sin sus 57 barras y vigas auxiliares): valida, compila y calcula; resultados en el informe de la sesión.

### 17.5 Lo que se dibuja

El alámbrico, el sólido y el alzado de Comprobación (`inclinacionFisico.partirViga` y `subidaViga`): el tramo que va con la rampa, en su plano.

### 17.6 Simplificaciones y lo que no está (confirmadas por el usuario el 2026-12-22 (`decisiones-por-confirmar.md`))

- La unión por el eje y no por las caras (17.2): la losa de la rampa trabaja con la luz entre ejes de viga.
- El margen de 0,10 m de 17.3.
- La viga de borde de un lateral sin forjado va con la rampa sin preguntar; `nivel: "planta"` la deja a nivel.
- La cabeza del pilar del sólido bajo una viga de rampa se dibuja como antes (hasta la rampa).
- En la app, `nivel` es una columna de la tabla de vigas; no hay herramienta de dibujo propia.
- La comprobación de un pilar partido, por trozos desde LI8 (§18.2).
- Los bancos de Chrome de la app no se han pasado.

## 18. LI8, hecho (2026-12-16): los pilares que cruza un graderío

Pedido por el usuario tras pasar el graderío de un cine a rampa con vigas (§17): cuatro fallos y dos avisos. Rama `rampa-pilares`. Sin rampas que crucen pilares, la salida de antes; con ellas cambia lo que se dice en 18.6.

### 18.1 El cambio de sección del pilar, en la rampa (decidido con el usuario: automático y un campo)

Un pilar de hormigón que sigue en perfil metálico por encima de la grada cambia de sección **en la grada**, que es su forjado. Antes cambiaba en la cota de la planta de la rampa: el hormigón seguía por encima de la grada y el perfil quedaba con unos centímetros de largo (del lado inseguro: su pandeo no se comprobaba con su longitud).

- **La regla:** si el tramo de un pilar que una rampa parte (§9.2) y el de encima tienen secciones distintas, la sección de encima arranca en el nudo de la rampa. El tramo de debajo acaba ahí.
- **`cambioSeccion: "planta"`** en el pilar lo deja como antes (el cambio en la cota de la planta). **`"rampa"`** es la regla, y es un error si ninguna rampa cruza el pilar donde cambia de sección (`pilar/cambio-sin-rampa`).
- **El nudo de la planta** que queda a media altura del tramo de encima (`piezas.ts`): si le llega algo (una viga, la losa de la planta, una barra, un apoyo), sujeta el pilar y el tramo va en dos trozos; si no, el pilar pasa de largo y es una sola pieza de la rampa a la planta siguiente. Las barras: `P:NF` (de la rampa al nudo de la planta) y `P:NF/2` (de ahí a la cabeza).
- **Si la rampa llega al pilar en el nudo de la planta de debajo** (18.3), no queda tramo de la sección de abajo entre las dos plantas: la de encima arranca en ese nudo, libre desde la cota del plano.
- **El peso** de cada sección, hasta donde llega (`piezas.cambiosPilar`).
- **La hipótesis** del modelo los nombra («Pilares que cambian de sección en la rampa (LI8): …»).
- Con punto fijo (PF), el eje de cada sección es el suyo desde la rampa.

### 18.2 La comprobación de un pilar partido

Antes el tramo quedaba pendiente («una rampa lo cruza a media altura…»). Ahora **se comprueba trozo a trozo**: bajo la rampa y sobre ella, cada uno con sus esfuerzos (el axil salta en la rampa), su longitud libre y su pandeo, en hormigón y en acero.

- `BarraMapeada.trozo` numera los trozos de un tramo (las barras entre dos nudos que lo sujetan); `TramoPilar.trozos` y `DemandasTramo.trozos` los dan con su base, su centro y su cabeza.
- `comprobarTramo` y `comprobarTramoAcero` comprueban cada trozo como un tramo y dan, de cada fila, la peor (`fundirTrozos`), con el trozo que la da (`trozo`, de abajo arriba desde 1). El tramo cumple si cumplen todos.
- El armado sigue siendo uno por tramo (por planta): vale para sus dos trozos.
- La longitud de pandeo de cada trozo es la suya (β·L del trozo): la rampa lo arriostra.

### 18.3 El pilar en el lado bajo

Lo mismo que 17.3, en el otro extremo. El pilar va al nudo de la planta de debajo si el plano queda a menos de max(t, canto de las vigas de la rampa en ese pilar) + 0,10 m sobre ella. Antes, sólo t: con el plano a 0,4023 m y t = 0,40 quedaba un trozo de 2 mm libres. Los trozos cortos que quedan (más de 0,10 m libres) se parten como antes: son rígidos y el cortante que se llevan es real (pilar corto).

### 18.4 El peso de las vigas de la rampa

Una viga de la rampa de hormigón rectangular descuenta lo que solapa con su losa, como las de una planta (C2-g): bajo la losa pesa su descuelgue. Antes pesaba entera (§17.2). El descuento, por la longitud real.

### 18.5 Los avisos

- **`sensatez/borde-sin-viga`:** el borde de una rampa lo ata también lo que hay en la planta a la que baja su plano (el zuncho de la planta de debajo bajo su lado bajo). `fem vigas-borde` y «Vigas de borde» tampoco proponen ya ese zuncho.
- **`losa/union-puntual`:** a un perfil metálico no se le pide «su sección con b y h»; dice que es un perfil y que el pico es local.

### 18.6 Validación

- **`src/compilador/graderioPilares.test.ts`** (13 pruebas): un graderío sobre cuatro pilares de hormigón que siguen en HEB hasta la planta de encima.
  - el cambio en la rampa: barras, cotas, secciones, sin trozos; con `"planta"`, lo de antes; con una viga en el nudo de la planta, dos trozos; el error;
  - el peso exacto (1e-9) de cada sección hasta donde llega, y el equilibrio;
  - la comprobación por trozos en hormigón y en acero: longitudes, el salto de axil, la peor fila de cada trozo;
  - el lado bajo, con y sin viga de rampa; el perfil que arranca en el nudo de la planta de debajo;
  - los dos avisos.
- `graderio.test.ts`: el peso de las vigas es ahora el del descuelgue; el pilar del lado alto de 17.3 baja de 0,30 a 0,40 m para partirse (ver abajo). `rampa.test.ts`: la comprobación del pilar partido, por trozos.
- **Referencias congeladas:** los números, sin cambios. A `congelado-li.json` se le añade el campo `trozo` en 8 barras del mapeo (dos modelos con pilares partidos), nada más.
- **Lo que cambia respecto a antes, y por qué:**
  - un pilar partido deja de estar pendiente y da su aprovechamiento;
  - el peso propio baja en las vigas de rampa (el solape) y en los pilares que cambian de sección en la rampa;
  - en el lado alto, sin vigas en la cabeza, el pilar ya no se parte si el trozo entre la rampa y la losa de la planta quedaría con menos de 0,10 m libres (antes se partía con cualquier margen sobre t);
  - en el lado bajo, lo de 18.3.

### 18.7 Simplificaciones y lo que no está (confirmadas por el usuario el 2026-12-22 (`decisiones-por-confirmar.md`))

- El nudo de la planta «sujeta» el pilar si le llega cualquier cosa (también una barra ligera). No se mide cuánto arriostra.
- El armado, uno por tramo: no se arma distinto bajo la rampa y sobre ella.
- El dibujo (alámbrico, sólido y alzado) pone el cambio de sección donde el cálculo: §19.5.
- En la app, `cambioSeccion` es una columna de la tabla de pilares («cambio en»). Las fichas no dicen todavía qué trozo da cada fila (el dato está: `trozo`).
- Los bancos de Chrome de la app no se han pasado.

## 19. LI9, hecho (2026-12-16): lo que nace o acaba en la grada

Dos casos más del mismo fallo de §18.1, vistos al recalcular el cine: lo que estaba dibujado en la planta de la rampa, dentro de ella, seguía en la cota de la planta. Rama `rampa-extremos`. La misma regla que en §17 y §18: automático, y un campo para llevar la contraria.

### 19.1 Una barra que arranca sobre un pilar que la rampa cruza

- **La regla:** el extremo de una barra dibujado en la planta de una rampa, sobre un pilar que esa rampa cruza, va al nudo del pilar en la rampa (el que lo parte, §9.2). La barra nace en la grada, a la cota del plano. Antes iba al nudo de la cota de la planta, y entre la grada y esa cota el pilar se quedaba solo (el refuerzo soldado a un pilar no trabajaba en ese trozo).
- **`nivel: "planta"`** en ese extremo (`inicio` o `fin`) lo deja en la cota de la planta.
- Si la rampa llega al pilar en el nudo de la planta de debajo (§18.3), la barra va a ese nudo y su tramo arranca a la cota del plano (rígido hasta ella).
- Sin la barra, el nudo de la planta ya no sujeta el pilar (§18.1): el tramo de encima sale en una pieza.
- El extremo que no cae sobre un pilar no cambia: sobre la losa o una viga de la rampa ya iba con ella.
- `topologia.ts` (tras las plantas, antes de las vigas de rampa) y `piezas.ts` (la cota del extremo).

### 19.2 Un pilar que acaba en la planta de la rampa

- **La regla:** un pilar cuya cabeza es la planta de la rampa, dentro de ella, acaba en la rampa si a esa cabeza no le llega nada más a la cota de la planta: ni otro pilar que arranque en ella, ni una viga a nivel, ni un forjado de la planta, ni una barra, ni un apoyo. Antes seguía hasta la cota de la planta, con un trozo de hormigón al aire sobre la grada (con su peso, su masa y su comprobación).
- **`nivelCabeza: "planta"`** en el pilar lo deja como antes. **`"rampa"`** lo acaba en la rampa aunque algo le llegue arriba, y es un error si ninguna rampa de su planta lo toca (`pilar/cabeza-sin-rampa`).
- Su nudo de cabeza pasa a ser el de la rampa, a la cota del plano (`pilarEnRampa`): no queda ningún nudo suelto arriba. Bajo él, rígido en el espesor de la rampa o en el canto de sus vigas, como bajo el nudo que parte un pilar.
- Pesa hasta la rampa (`piezas.cabezasRampa`). La hipótesis del modelo los nombra.
- Si el plano queda a menos de un espesor de la cota de la planta, o junto a la de debajo, lo de §17.3 y §18.3, sin cambios.

### 19.3 Validación

- `graderio.test.ts` (17 pruebas): los pilares del graderío de prueba acaban ahora en la rampa (antes se partían y seguían 1 o 2 m al aire); con `nivelCabeza: "planta"`, lo de antes; el peso exacto (1e-9) hasta la rampa y hasta la planta; con una viga a nivel en la cabeza, sigue; el error.
- `graderioPilares.test.ts` (16 pruebas): la barra que nace en la grada (nudo, cota, peso exacto, el pilar en una pieza); con `nivel: "planta"`; con la rampa en el nudo de la planta de debajo.
- **Referencias congeladas: sin cambios** (ninguna tiene barras sobre pilares en una rampa ni pilares que acaben en la planta de una rampa dentro de ella).
- **Lo que cambia respecto a antes:** sólo los modelos con esos dos casos; en ellos, las cotas de esas barras y de esas cabezas, su peso y sus esfuerzos.

### 19.4 Simplificaciones y lo que no está (confirmadas por el usuario el 2026-12-22 (`decisiones-por-confirmar.md`))

- «Nada más le llega» se mira en el nudo de la cabeza. Una losa horizontal de la planta que toque el pilar cuenta; una carga puntual en la planta sobre el pilar, no.
- Con `nivelCabeza: "rampa"` y vigas a nivel en la cabeza, esas vigas se quedan unidas al nudo de la rampa: es para llevar la contraria a sabiendas.
- El dibujo (alámbrico, sólido y alzado) pone la cabeza del pilar y el arranque de la barra donde el cálculo: §19.5.
- En la app: «cabeza en» en la tabla de pilares y «nivel inicio» / «nivel fin» en la de barras. Los bancos de Chrome no se han pasado.

### 19.5 El dibujo, donde el cálculo (2026-12-17)

Pedido por el usuario al ver en el cine pilares con el hormigón dibujado hasta la cota de la planta cuando el cálculo lo acaba en la grada.

- **Qué se dibuja:** en el alámbrico, el sólido y el alzado, cada sección de un pilar que una rampa cruza va de donde a donde la pone el cálculo: el hormigón hasta la grada y el perfil desde ella (§18.1), el pilar que acaba en la grada hasta ella (§19.2) y la barra que nace en la grada desde ella (§19.1; si la rampa llega al pilar en el nudo de la planta de debajo, desde la cota del plano).
- **De dónde sale:** del modelo compilado, no del físico (`src/compilador/dibujoRampa.ts`). Dónde parte la rampa un pilar depende de lo que llega a cada nudo, así que no se repite la regla: cada barra de un pilar va de nudo a nudo con la sección de su tramo, y las de un tramo se juntan.
- **Sólo con rampas:** sin ninguna rampa en el modelo no se mira la compilación y el dibujo sale como antes. Con rampas, sólo cambian los pilares cuyas cotas de cálculo no son las de sus plantas y las barras con un extremo en un nudo fuera de la cota de su planta. Un pilar bajo un faldón no se toca (ya se dibujaba en su sitio).
- **La caja y el origen del 3D** son los de las cotas de las plantas, con compilación o sin ella.
- **Sin compilar** (el modelo no compila, o quien dibuja no pasa la compilación), como antes: hasta la cota de la planta. En la app, con rampas, el alámbrico, el sólido y el alzado esperan a la compilación (sin rampas, no).
- **Lo que no cambia:** el 3D de pilares por colores y su alzado (Resultados) siguen de cota a cota de planta; las figuras de `fem render` en alzado usan la compilación cuando ya la tienen (diagramas, reacciones, deformada), y la del modelo sin calcular, no.
- **Validación:** `src/visor/graderio.test.ts` (10 pruebas): el cambio en la grada en los tres dibujos, `cambioSeccion: "planta"`, la rampa en el nudo de debajo, la cabeza y la barra de LI9, la sesión, la caja, y una cubierta de faldones idéntica con compilación y sin ella.

## 20. La pendiente sin escribir puntos (2026-12-24)

De la prueba de uso: «lo de los planos inclinados sigue siendo muy difícil para el usuario meterlos». En un forjado ya dibujado sólo se podía escribir el texto de `plano` («0 0; 6 0 1,8»), con coordenadas y su `dz`. El campo del fichero y el cálculo no cambian; cambia cómo se da.

### 20.1 Cómo se da ahora

- **El lado bajo y dos alturas** (`src/editor/pendiente.ts`, puro). El plano sube desde un lado del contorno, en perpendicular, hasta el vértice más alejado. `inclinar` da las celdas de la fila (el plano, el desnivel vacío y, en una losa que no iba según ese lado, su dirección) y `leerPlanoForjado` hace el camino de vuelta desde cualquier plano escrito.
- **Propiedades · «Cota y pendiente»** (`app/src/editor/PendienteForjado.tsx`): «Horizontal | Inclinado | Rampa». Se hace clic en el lado bajo sobre la planta del forjado, y quedan tres campos que van juntos: lado bajo, lado alto y pendiente. Debajo, el perfil con sus alturas. En una rampa la pendiente sale de las dos plantas. Los puntos siguen ahí, plegados.
- **Dos faldones a distinta altura en la cumbrera** (`losa/planos-no-casan`): la ficha lo dice y lo iguala con un clic (`vecinosQueNoCasan`).
- **La herramienta «Inclinar»** (`src/editor/dibujo/inclinar.ts`), en Forjados: un clic en un forjado, junto al lado que queda abajo, en planta o en el 3D. Por pendiente, por la altura del lado alto (dos aguas de distinto fondo), en rampa o de vuelta a horizontal. Antes del clic se ve cómo quedaría; en el 3D, ya inclinado.

### 20.2 Lo que hay que saber

- Al pulsar «Inclinado» no se escribe nada hasta elegir el lado: el programa no lo elige por el ingeniero. El 30 % que propone se ve y se cambia.
- Cambiar el lado bajo o su altura conserva la pendiente; cambiar el lado alto, no.
- La dirección de unas viguetas no se toca: si no van según la pendiente ni a 90°, se dice.
- Un plano de tres puntos sin ningún lado horizontal abajo se lee, pero sólo se cambia por sus puntos o eligiendo un lado bajo.
- En el 3D hace falta el sólido (o el translúcido): el clic es en una cara.

### 20.3 Validación

`src/editor/pendiente.test.ts` (ida y vuelta también girado, dos aguas que compilan, rampa, lo que no se puede, el 3D) y `app/src/test/pendienteForjado.test.tsx`; pasan las pruebas de `src/editor` y de `app/`. A mano en la app: el muestrario y el graderío de un edificio real. Los bancos de Chrome no se han pasado.

### 20.4 Lo que no está

Partir un forjado en sus faldones: hecho después, §21.

## 21. Partir un forjado en sus faldones (2026-12-24)

A petición del usuario, tras §20: un forjado se parte solo a dos aguas o con un faldón por cada lado. El cálculo y el fichero no cambian: salen tantos forjados como faldones, cada uno con su `plano`.

### 21.1 Cómo se da

- **La herramienta «Inclinar»,** con Pendiente o Altura, tiene «Aguas: Una | Dos | Una por lado». Un clic parte el forjado, en planta o en el 3D, y antes del clic se ven los faldones con su flecha. A dos aguas, el clic va junto a un alero.
- **Propiedades · «Cota y pendiente» · «Aguas»** (`app/src/editor/AguasForjado.tsx`): lo mismo sobre su dibujo, con «Partir en n faldones». Con «Un faldón por lado», un clic en un lado lo deja de hastial (tres aguas).
- Se da la pendiente o la altura de la cumbrera y, a dos aguas, a cuánto está del alero (por defecto, a medio fondo; si no, cada agua sale con su pendiente).
- **Después,** con los faldones elegidos (quedan elegidos al partir), la pendiente, los aleros y la cumbrera se cambian en todos a la vez sin que dejen de casar (`cambiarPlanos`).

### 21.2 La geometría (`src/editor/aguas.ts`, puro)

- **Dos aguas:** el contorno, cortado por la paralela al alero. Vale para cualquier contorno si el alero es un lado de fuera.
- **Un faldón por alero:** todos con la misma pendiente y los aleros a la misma altura, así que las limas son bisectrices. En un contorno convexo, con los aleros que se quieran. Con entrantes (una planta en L), sólo con los lados a escuadra y todos aleros: el faldón de un punto es el del alero que da su menor distancia en la norma del cuadrado, que pone las limahoyas a 45° en los rincones.
- **Un hueco sobre una cumbrera o una lima** recorta los faldones que toca y pasa a ser parte de su contorno. Los demás van con el suyo.

### 21.3 Lo que cuelga del forjado

- El primer faldón conserva el id. Las cargas de superficie que lo nombran van a cada faldón (las de zona, a los que toca) y las de borde, sin las cumbreras ni las limas (`excepto` con `{ junto }`).
- Los ábacos se cortan por los faldones. La armadura base, el incendio y la madera pasan a todos; los refuerzos en barras eran del forjado entero y se quitan, con un aviso.
- **Vigas en las cumbreras y las limas,** por defecto y sólo donde no hay ya una viga o un muro: 30 cm por el canto del forjado, de su hormigón. Un forjado de madera no las lleva y se dice.

### 21.4 Validación

`src/editor/aguas.test.ts`: áreas y cotas en las limas, plantas a escuadra al azar punto a punto frente al mayor cuadrado inscrito, giro, hastiales, huecos, ΣFz de las cargas antes y después, reticular con sus ábacos, viguetas y la herramienta. `app/src/test/aguasForjado.test.tsx`, la ficha. Los forjados de cubierta de los ejemplos que no tienen otro al lado, partidos de las tres maneras, compilan. A mano, el pórtico y la vivienda (seis faldones, calculada). Los bancos de Chrome no se han pasado.

### 21.5 Lo que no está

- Una cubierta hecha con varios forjados contiguos no se parte entera: cada uno va por su cuenta y sus planos no casarían (`losa/planos-no-casan`). Hay que dibujarla como un solo forjado.
- Aleros a distinta altura o aguas de distinta pendiente, salvo a dos aguas; plantas con entrantes que no van a escuadra; volver a unir los faldones (sólo deshaciendo).
- Las vigas de las limas acaban donde se encuentran, haya o no un pilar debajo: si hace falta, lo pone el ingeniero.

## 22. La pendiente en la planta (2026-12-24)

De la prueba de uso: en la planta del visor, un forjado inclinado sólo se notaba en el «30 %» de su rótulo, sin decir hacia dónde. Los planos ya lo dibujaban (PL3). El cálculo no cambia.

- **Una flecha hacia donde sube** (estilo `forjado-pendiente`), según la línea de máxima pendiente, entera dentro del forjado y lejos de su rótulo, las vigas y los huecos. Hasta el 2026-12-25 señalaba hacia donde baja; el usuario pidió el convenio de arquitectura, y ahora es el mismo en la app, los planos, los faldones de una cubierta de barras y la herramienta «Inclinar».
- **La cota de su cara superior** en el borde de arriba y en el de abajo («+7,80», «+6,00»): junto al lado que está a nivel o, si no hay, junto al vértice. La de una cumbrera común a dos faldones sale una vez.
- **La pendiente en el rótulo,** también en los paños de viguetas, que no la llevaban, y en las rampas, que decían «inclinada».
- De fondo de las cargas y de los resultados, sólo la flecha, en gris.
- Lo hace `fondoModelo` (`src/agente/render/modelo.ts`), así que vale también para `fem render` y el informe. Sin forjados inclinados, el mismo dibujo.

Prueba: `src/agente/render/pendientePlanta.test.ts`. Mirado también en la app, en el tema oscuro, y con un edificio real de tres graderíos. Los bancos de Chrome no se han pasado.
