# Fase UN: los forjados unidireccionales, por su tipología

Pedido por el usuario el 2026-12-24, de la prueba de uso: un forjado de vigueta de hormigón pedía crear antes
una sección en T, que lía. Lo suyo es dar el intereje, el nervio, la bovedilla y la capa, y que la T la saque
el programa; y pedir un perfil sólo si la vigueta es metálica. De paso, la placa alveolar y la chapa
colaborante, con los datos de su ficha.

## 1. Tramos

| Tramo | Qué | Estado |
|---|---|---|
| UN1 | Hormigón por sus medidas, metálicas por su perfil con su capa, | hecho el 2026-12-24 |
| UN2 | Comprobar las viguetas de hormigón y las metálicas, y armar las de hormigón (§5) | hecho el 2026-12-24 |
| UN3 | Placa alveolar | pendiente; hace falta una ficha real |
| UN4 | Chapa colaborante (§6) | hecho el 2026-12-24 |

## 2. UN1: el modelo

En un paño (`panos`), una de las dos formas, nunca las dos:

- **`vigueta: { ancho, bovedilla, capa, material }`,** en m: un «25+5» con nervio de 12 es
  `{ ancho: 0.12, bovedilla: 0.25, capa: 0.05 }`. La sección en T sale de ahí: el ala, el intereje por la capa;
  el alma, el nervio; el canto, la bovedilla más la capa.
- **`seccion`,** como antes: el perfil de una metálica o la escuadría de una de madera. Una T escrita sigue valiendo.

**El cálculo no cambia.** `resolverViguetas` (`src/compilador/vigueta.ts`) pone cada T como una sección más
(`<paño>:vigueta`) antes de validar: el modelo analítico es, bit a bit, el de la T escrita. Lo que lee el
proyecto sin resolver pide la sección con `seccionDePano`.

**Las metálicas:**

- `capa`: la capa de hormigón que llevan encima. Cuenta en el canto del forjado y en el peso, que sale solo:
  los perfiles, la capa a 25 kN/m³ y la bovedilla en el canto del perfil. El perfil trabaja solo.
- `continuas: false`: cada vano, articulado en sus vigas. **Sin escribirlo son continuas, como hasta ahora,**
  para no cambiar los proyectos hechos. Las que se dibujan o se pasan a metálicas en la app lo llevan escrito.

## 3. UN1: la app

- **La herramienta Forjado y Propiedades** piden primero de qué son las viguetas (tres tarjetas) y luego sólo lo
  suyo. De partida, 25+5 a 70 con nervio de 12, o lo del último forjado de esa clase.
- **La sección a escala** sigue a lo que se escribe, con cada medida acotada.
- **Una T de un proyecto de antes** se ve como hormigón, con «Darla por sus medidas».
- Al pasar un reticular a unidireccional se conservan el nervio, la capa y el hormigón, y la bovedilla es el
  canto menos la capa.
- **La tabla Forjados** tiene una columna nueva, «canto bov.».

## 4. Validación de UN1

- `src/compilador/vigueta.test.ts`: el mismo modelo que con la T escrita, bit a bit; el peso de una metálica a
  mano; con `continuas: false`, M = q·L²/8 en cada vano y 0 en el apoyo; sin escribirlo, lo de antes; los errores.
- `src/editor/unidireccional.test.ts`: la tabla de ida y vuelta en las tres clases, el paso de una a otra, el
  material de la obra, y la herramienta, byte a byte como su fila.

## 5. UN2: comprobar y armar las viguetas

Se comprueban todas las viguetas de cada forjado y se da un resultado por forjado, con la peor de cada
comprobación, como en las de madera (MD2). El cálculo no cambia.

### 5.1 Las de hormigón

**El armado** es uno por forjado, el mismo en todas sus viguetas, y va en `armado.viguetas.<paño>`, fuera de la
huella (barras por vigueta, en mm):

| Campo | Qué es |
|---|---|
| `inferior` | de apoyo a apoyo |
| `negativos` | encima de cada apoyo, en el cuarto de la luz a cada lado; en un voladizo, entero |
| `montaje` | superior corrida, opcional; se suma a los negativos |
| `cercos` | de dos ramas o celosía, en toda la vigueta, opcional |
| `fijas` | lo que ha puesto el usuario, que «Proponer» respeta |

**Qué se comprueba** (`src/comprobaciones/demandas/viguetas.ts` y `comprobar/viguetas.ts`):

- **Flexión, cuantías, separación y fisuración,** con el módulo de forjados de Concreta: la T a positivos y el
  nervio solo a negativos.
- **Las barras de arriba van en la capa,** repartidas a los lados del nervio (CE A19 §9.2.1.2(2)), si caben en
  ella con su recubrimiento. El módulo las pide entre los cercos, y con un nervio de 12 no cabían ni 2Ø16: un
  25+5 corriente de 5,2 m, el del muestrario, salía sin propuesta. Se le da una barra con el mismo acero y el
  mismo canto útil, y la separación y la fisuración se hacen con las de verdad.
- **Negativos mínimos:** en todo apoyo, el 25 % del momento del vano (CE Anejo 19 §9.3.1.2(2)), aunque el cálculo
  dé cero.
- **Cortante** a 0,7·h de la cara del apoyo, y la biela en la cara.
- **Flecha:** la elástica del modelo por el factor de la sección fisurada de la T; L/300 la total y L/400 la activa.
- **Tracción,** como un momento equivalente. **La compresión por encima del 10 % de fcd·Ac y la torsión**
  dejan el forjado sin comprobar del todo.

**La torsión** sale sobre todo en la vigueta de un borde sin zuncho, que carga sólo por un lado (medido: 1 a 5 kN·m
en la primera y la última, y 0 en las demás). Con zuncho no sale.

**Proponer** (`armar/viguetas.ts`) sube la armadura de la primera comprobación que falla y al final prueba a bajar
cada una. Si las barras no caben en el nervio, lo dice. Medido, 25+5 a 70, nervio de 12, HA-25, CM 2 y Q 2:

| Vanos | Armado |
|---|---|
| 5 m | 2Ø12, negativos 1Ø16, cØ6/150 |
| 5 + 5 m | 2Ø10, negativos 2Ø12, cØ6/150 |
| 5 + 2,5 + 5 m | lo mismo, con montaje 2Ø8 (el vano corto tracciona por arriba) |
| 6,5 m, en un vano | no cabe en un nervio de 12 |

### 5.2 Las metálicas

Cada vano, como una viga de acero (fase AE): resistencia, vuelco y flechas. Con capa, el ala superior va sujeta en
continuo; sin ella, vuelca con la luz. Lo que se escriba en `armado.acero.<paño>` manda y vale para todas.

### 5.3 Dónde sale

- **Comprobación · Vigas:** una fila por forjado, su sección con las barras (sobre los apoyos y en el centro), el
  formulario y «Proponer»; en planta, su rótulo y su color.
- **`fem comprobar` y `fem armar`,** en `viguetas` (`--tipo viguetas`), y el informe. `viguetasSinComprobar`
  desaparece.

### 5.4 Lo que no se hace

- **Una sección rectangular de hormigón** (una chapa, una placa o una losa en una dirección metida como franjas de
  1 m, como en el edificio grande de prueba): sale «No se comprueba», con su motivo y el aviso
  `comprobacion/viguetas-sin-comprobar`, y no cuenta como fallo. Es lo de UN3 y UN4.
- La malla de la capa, el macizado junto a los apoyos y el enlace con la viga.
- El fuego de las de hormigón y las metálicas: sale «sin comprobar» si se pide una R, salvo un sistema ensayado.
- (Los planos de su armado: hechos el 2026-12-25, `planos.md` §19.)
- Una vigueta prefabricada concreta: manda la ficha del fabricante.

**Sobre vigas flexibles** las viguetas de hormigón, continuas y rígidas, hacen de emparrillado. Medido en un edificio
real de 27 forjados convertidos a 25+5 sobre vigas metálicas: con vanos de 2 a 2,8 m, siete salían sin propuesta; con
las vigas mil veces más rígidas, seis de los siete salen con 2Ø10 abajo. No es de la comprobación: es lo que da
el modelo.

### 5.5 Validación

- **Oráculo independiente** (`validacion/un/oraculo_viguetas.py`, 5 forjados): el momento resistente a ≤ 1,5 %, el
  cortante sin cercos a ≤ 0,3 %, y la flecha, entre 0,99 y 1,15 de la que da integrar las curvaturas.
- **`viguetasUN2.test.ts`:** lo propuesto cumple y un puesto menos no, el giro de 90°, lo fijado por el usuario, la
  torsión del borde y las metálicas frente a la viga de acero.
- **`src/visor/viguetasComprobacion.test.ts`:** Comprobación da los números de `fem`.

## 6. UN4: la chapa colaborante

Con la ficha que pasó el usuario: Hiansa, *Forjados colaborantes*, REV. 01 (enero de 2020), perfiles MT-60, MT-76 y
MT-100. La norma, el Anejo 30 §9 del Código Estructural.

### 6.1 El modelo

- **En el paño,** `chapa: { perfil, espesor, canto, material, fyp?, ficha? }`: el espesor en mm y el canto total en m.
  Es la tercera forma, con `vigueta` y `seccion`: nunca dos a la vez.
- **El catálogo** está en `src/secciones/chapas.ts`. Otra chapa lleva los datos de la suya en `ficha`.
- **Se calcula por franjas** de `intereje` (1 m) con la sección del hormigón bruto: la capa de arriba y el ancho medio
  de los nervios. La chapa no cuenta en la rigidez.
- **El peso** sale solo: el hormigón que cabe sobre la chapa, más la chapa.
- **Vano a vano,** salvo `continuas: true`.

### 6.2 m y k

La ficha no publica las constantes m y k del rasante, ni el centro de gravedad de la chapa. **Se han deducido de sus tablas
de sobrecarga** (10 375 valores): un solo m, k y centro por chapa las reproduce en lo que manda el rasante. Van marcadas
(`deducidos`) y la app lo dice. Si el fabricante da las suyas, se escriben en la ficha. **Una chapa sin m y k** deja el
rasante «sin comprobar».

**Manda siempre la ficha y las instrucciones del fabricante** (pedido por el usuario). El aviso sale en Propiedades, en
Comprobación (`comprobacion/ficha-del-fabricante`), en las hipótesis del informe y en la lámina de datos generales.

### 6.3 Lo que se comprueba

El armado, en `armado.chapas.<paño>` = `{ puntales, malla: { diametro, separacion }, negativos? }`, fuera de la huella.

- **Al hormigonar:** la chapa sola, entre apoyos o puntales, con el hormigón fresco y 1,5 kN/m² de gente. Resistencia y
  flecha (L/250 o 20 mm, lo de la ficha).
- **Ya fraguado:** flexión con la chapa de armadura, rasante, cortante, negativos con su fisuración, malla, cuantías
  mínimas (0,2 % sobre los apoyos; 0,4 % con puntales) y flecha con la sección fisurada.
- **Al proponer:** los menos puntales, la malla y los negativos que cumplen. Si la chapa no llega, dice qué espesor del
  catálogo llegaría o que hay que aumentar el canto o acortar la luz. No cambia la chapa.

### 6.4 Validación

- **Las tablas de la ficha** (`oraculo-chapas.test.ts`, 288 valores versionados). Un vano, en casos corrientes: la mediana
  es 1,00 y ninguno baja de 0,95. No es independiente en m y k, que salen de ellas.
- **Donde la ficha da menos que el programa:** con más de 20 kN/m² en luces de 2 a 2,6 m, por el cortante (hasta un 22 %), y
  con más de 28 cantos de luz, por la flecha (hasta un 16 %; el programa la mira además con la fluencia, a L/300).
  Con dos y tres vanos, donde la ficha limita por los apoyos interiores.
- **`chapas.test.ts`:** el peso, la viga apoyada a mano, el giro de 90°, lo propuesto cumple y un puntal menos no, el espesor
  que sugiere cumple.
- **Mirado en la app** con el muestrario, y con la CLI en el edificio de 7 plantas (22 s las siete).

### 6.5 Lo que no se hace

- **El reparto de las cargas concentradas** (§9.4.3): un tabique a lo largo de los nervios va entero a la franja que tiene
  debajo. Del lado seguro, a veces mucho: en el edificio de prueba, uno de 7 kN/m la deja en tres veces lo que resiste.
- El fuego, los conectores con la viga (la viga no trabaja como mixta), el anclaje de extremo y el hueco en
  la chapa. (Los planos: hechos el 2026-12-25, `planos.md` §19.)

### 6.6 El dibujo (2026-12-26, de la prueba de uso)

No se veía en qué sentido iba la chapa: en planta salía una raya cada 3 m y, en el 3D, una placa lisa.

- **En planta,** una raya por nervio, al paso de la ficha, y una flecha doble en su dirección. La flecha la llevan
  también los forjados de viguetas (`fondoModelo`).
- **En el 3D sólido,** la losa con su cara de abajo grecada (`losaDeChapa`, con la línea de `lineaChapa`), del color del
  acero. Su volumen es el del hormigón de la ficha. Por arriba es lisa, como se hormigona.
- El primer nervio va a medio paso del borde, igual en las dos vistas. Es ilustrativo: el sitio lo da el montaje.
- En Comprobación, la losa sigue lisa si no se piden los casetones, y en la estampa del inicio también.

Prueba: `src/visor/chapaDibujo.test.ts` (superficie cerrada, volumen, aristas según los nervios, planta oblicua con hueco).

## 7. Decisiones de Claude, por confirmar por el usuario

- **UN-a:** una metálica nueva va vano a vano.
- **UN-b:** la capa de una metálica no colabora con el perfil (una mixta pide conectores y su comprobación).
- **UN-c:** la capa, a 25 kN/m³.
- **UN2-a:** un solo armado por forjado, igual en todas sus viguetas y vanos.
- **UN2-b:** los negativos, en el cuarto de la luz a cada lado del apoyo, y el 25 % del momento del vano como mínimo.
- **UN2-g:** los negativos y el montaje, en la capa; se proponen una o dos barras por vigueta.
- **UN2-c:** el cortante, a 0,7·h de la cara del apoyo; con el sismo, en la cara.
- **UN2-d:** el recubrimiento, el de la obra (una vigueta prefabricada puede llevar menos).
- **UN2-e:** la flecha activa, a L/400, como en las vigas.
- **UN2-f:** con una capa encima, el ala superior de una metálica va sujeta en toda su longitud.
- **UN4-a:** m, k y el centro de gravedad, los deducidos de las tablas del fabricante.
- **UN4-b:** vano a vano por defecto.
- **UN4-c:** sin puntales, el peso propio también cuenta en el rasante y la flexión de la losa mixta (el Código, §9.3.3(2)); las
  tablas de la ficha no lo cuentan.
- **UN4-d:** el cortante, con el ancho menor de los nervios y en la cara del apoyo.
- **UN4-e:** la flecha del hormigonado no se suma a la de servicio: la losa queda nivelada por arriba.
- **UN4-f:** los negativos, 0,3 de la luz a cada lado del apoyo; con la cuantía mínima también en la que va vano a vano.
- **UN4-g:** un solo armado y los mismos puntales en todos los vanos del forjado.
- **UN4-h:** la torsión de las franjas no se comprueba: la última se lleva la carga del borde.
