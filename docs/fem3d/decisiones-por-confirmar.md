# Decisiones por confirmar (2026-12-22)

Todas las decisiones que `CLAUDE.md` y los informes dejaban «por confirmar por el usuario», contrastadas con lo que el código hace hoy. Estado: **aceptadas todas por el usuario el 2026-12-22**, las de §2 como están y las cinco de §1, hechas el mismo día (`comprobaciones.md` §8.52). El dato de §4, también contestado.

- **§1:** las cinco en las que recomiendo cambiar algo.
- **§2:** las que recomiendo confirmar como están.
- **§3:** las que ya no hace falta decidir.
- **§4:** un dato que sólo tiene el usuario.

## 1. Las que recomendé cambiar (hechas)

### D1. El armado sísmico de la NCSE-02 (capítulo IV) no se comprueba: grave, del lado inseguro

Salió al revisar CO1-f y CO2-a. El programa calcula el sismo con la NCSE-02, pero no comprueba sus reglas de armado (art. 4.5), y las piezas salen «cumple» sin aviso. No he encontrado ninguna mención en el código, en los módulos copiados de Concreta ni en los informes.

| Cuándo | Qué pide (resumen) |
|---|---|
| ac ≥ 0,12 g, pilares | lado ≥ 25 cm; 3 barras por cara a ≤ 20 cm; un 25 % más de cortante; cercos a ≤ c/3 y ≤ 10 cm (Ø12–14) o 15 cm (Ø16 o más) en dos cantos junto a cada nudo |
| ac ≥ 0,16 g, pilares | lado ≥ 30 cm; barras a ≤ 15 cm; del 1 al 6 % de acero; cercos Ø8 a ≤ c/4 y ≤ 7 o 10 cm en dos cantos |
| ac ≥ 0,16 g, vigas principales | 2Ø16 y 0,004·b·h corridos; cercos a ≤ 10 cm en dos cantos junto al soporte |
| ac ≥ 0,16 g o μ ≥ 3, pantallas | espesor ≥ 15 cm y > h/20; dos mallas a ≤ 15 cm; del 0,25 al 4 % |
| μ = 3 o 4, vigas | además, descuelgue, armadura corrida, un 25 % más de cortante y cercos a ≤ h/4, 8Ø (6Ø con μ = 4) y 15 cm |
| siempre | la biela del nudo de hormigón entre viga y pilar |

Las reglas de ac valen con cualquier μ.

**Medido** con el muestrario de la app (Granada, ac = 0,235 g, μ = 2) y lo que propone `fem armar`: de los 10 tramos de pilar y los 10 vanos de viga que lista (hay 26 y 29), **ninguno llega a esas reglas y todos salen «cumple»**. Un 40 × 40 se propone con 4Ø12 + 2Ø12 (0,42 %) y cercos Ø6 a 10 cm. En la cuenta de las vigas entran las diez, sin distinguir las principales. La vivienda (ac = 0,083 g) no llega al umbral de 0,12 g, y le queda sólo la biela del nudo.

**Recomiendo,** en este orden:

1. ya: con el sismo del programa y ac ≥ 0,12 g o μ ≥ 3, pilares, vigas y pantallas de hormigón quedan pendientes, con el motivo;
2. después: comprobar esas reglas y que la propuesta las cumpla. La biela del nudo, al final.

**Hecho, y contrastado con el BOE del 11-10-2002** (el texto casa; las figuras 4.6 y 4.21 precisan que las vigas llevan 2Ø16 arriba y abajo y que la h de las pantallas es su largo en planta). No hizo falta el paso 1: se comprueban y se proponen directamente. Quedan sin comprobar, con aviso, la biela del nudo y los forjados, y pendientes las vigas con μ ≥ 3. También toca a Concreta.

### D2. Cortante con cercos y tracción de membrana (LI5-d; también F23)

En las losas inclinadas, y en las horizontales sin diafragma, la tracción rebaja el cortante sin cercos pero no el de con cercos, que sigue con bielas a cot θ = 2. Con tracción las fisuras son más verticales y cruzan menos cercos.

**Recomiendo** cot θ = 1 en las estaciones con tracción. Es prudencia mía: no he encontrado que el Código lo exija. En la referencia reticular inclinada, el cortante con cercos pasaría de 0,41 a 0,82 como mucho: seguiría cumpliendo.

### D3. Recubrimiento de los muros contra el terreno

Los muros van con el recubrimiento de la obra (30 mm por defecto) también en la cara de tierras. Más recubrimiento baja el canto útil, así que ahora puede quedar del lado inseguro.

**Recomiendo** un dato propio para la cara de tierras y un aviso si hay empuje y no se ha escrito. El valor lo pones tú, como en CO1-d.

### D4. Abrir los cercos del centro de las vigas al proponer (CO2-i)

Los pilares ya lo hacen. En las vigas, la propuesta ya puede subir los cercos junto a los apoyos, pero no busca abrir los del centro.

**Recomiendo** hacerlo, después de D1.

### D5. Mediona (VS4-3)

El Anejo 1 da 0,04 g a Mediona y 0,05 g a Sant Joan de Mediona, que es el mismo término. La tabla usa 0,04.

**Recomiendo** un aviso en ese municipio que diga los dos valores, sin tocar la tabla.

## 2. Las que recomiendo confirmar como están

**Pilares y vigas** (`comprobaciones.md`)

| Código | Qué se confirma | Por qué |
|---|---|---|
| CO1-f | Tres zonas de cercos: la mayor dimensión junto a cada nudo, más el solape al pie con barras de más de Ø14 | Es CE A19 §9.5.3(4). Con sismo manda D1 |
| CO2-a | Vigas en tres zonas: los cuartos junto a los apoyos y el centro | Simple y prudente; el corte por envolvente, con los planos |
| CO2-b | Un solo diámetro por cara (desde el 2026-12-23, con refuerzos de otro diámetro: CO2-m) | Límite del módulo; da armados fáciles de montar |
| CO2-c | Flecha activa: descuenta sólo la instantánea del peso propio; L/400 | Del lado seguro sin conocer el proceso de obra |
| CO2-d | Exposición XC2 por defecto (0,3 mm) | Más exigente que XC1; se avisa |
| CO2-e, CO3-f, CO3-l | Las tablas de barras y cercos | Diámetros habituales; los mínimos, ya decididos el 5-12 |
| Cercos Ø12 | Sólo si con hasta Ø10 no basta | Evita cØ12/300 junto a los apoyos |
| CO2-f | La armadura longitudinal de torsión, a medias arriba y abajo | No descuenta la compresión |
| CO2-g, CO3-i | La cuantía mínima, en cuanto la cara tracciona | Prudente |
| CO2-h | Compresión > 0,1·fcd·Ac y flexión lateral, pendientes | Mejor que darlas por buenas (la lateral, desde el 10 %: §8.44) |
| CO2-j | 0,65 del momento de empotramiento: con la luz entre caras y sólo en apoyos con continuidad | No manda en ninguna de las 90 caras medidas |

**Losas**

| Código | Qué se confirma | Por qué |
|---|---|---|
| CO3-a, b, d, e, g | Base más refuerzos en rectángulos; ábaco desde la mitad del ancho; en el ábaco sólo su parrilla; Y por dentro de X; base mínima | Prudente, y la base ya se puede fijar a mano |
| CO3-k | Suelo del 0,9 ‰ por cara (1,0 con B400), sólo en losas de cimentación y para toda la obra | Es opción, apagada por defecto |
| MA3 | El `pp` escrito de un reticular es el de su zona aligerada con cualquier casetón; los ábacos pesan macizos | Una sola regla, y es como sale ya el calculado |
| CO6-g | Decalaje igual al canto; mínimo de 1 m; unir hasta 1,2 veces; ábaco entero | Sólo añade acero |
| CO6-h | Anclaje entero también abajo en apoyos interiores; patillas; corridas de hasta 12 m | Con sismo esa cara puede traccionar |

**Muros** (`muros.md`)

| Código | Qué se confirma | Por qué |
|---|---|---|
| MU3-a, c | Horizontal por fuera; vertical mínima del 2 ‰, con al menos el 40 % en cada cara | Con sismo fuerte manda D1 (0,25 %) |
| MU3-d, e, f, h | Cortante y fisuración sin contar la compresión a favor; pandeo entre forjados; las tablas | Del lado seguro (e y f, ya corregidas en la auditoría 3) |
| MU4-j | La zapata común de un núcleo, como predimensionado de hasta 4 m de luz | Lo dice en su ficha; el punzonamiento y la placa no se comprueban |
| F29 | La exención de horquillas, barra a barra con su recubrimiento real | Más estricto que mirar sólo la vertical |

**Zapatas y vigas de cimentación**

| Código | Qué se confirma | Por qué |
|---|---|---|
| CO5-i | Medianeras de hasta 2:1, si ahorran un 1 % | Nunca gasta más que la cuadrada |
| CO5-j4, j5, j7, j8, j9 | Atado con toda la fuerza horizontal; compresión sin pandeo; tablas; armado corrido; desde la cara de la zapata | Prudente. j5 vale para vigas enterradas |
| R5-a | El par vertical, sólo contra el rozamiento de la base y en suma lineal con H | Del lado seguro |

**Acciones y modelo**

| Código | Qué se confirma | Por qué |
|---|---|---|
| IG-a a IG-h | Imperfección global activada, en ELU persistente y accidental, a favor del viento de cada combinación | CE A19 §5.2; ya contrastada con la estructura inclinada |
| VS2-a a VS2-d | `"sismo": {}` da los modos; un caso sin fracción de masa es error; masa por cota; modos guardados | Evita masas mal puestas en silencio |
| PB-a | La plantilla de cara, sólo si el pilar cruza la cara de su viga | Medido: en los enrasados empeoraba |
| G-3 | La rejilla de la malla: desplome hasta un 3,7 % corto en plantas no ortogonales | Pequeño, pero del lado inseguro: conviene no apurar el desplome |
| CB-d, CB-e | El diafragma por defecto, como está; las cruces, lineales con las dos diagonales activas y aviso | Hasta que haya cálculo no lineal |

**Losas inclinadas y rampas** (`losas-inclinadas.md`, `auditoria-4.md`, `auditoria-5.md`)

| Código | Qué se confirma | Por qué |
|---|---|---|
| LI5-a, b, c, e | Tracción n + \|nxy\|; compresión sin contar, y pendiente por encima del 10 %; momento equivalente en nervios; pares de la misma combinación | Del lado seguro |
| LI5-f, g, h | Intereje en planta; vigueta sin girar; peso de la viga algo mayor | Efecto pequeño |
| LI7, LI8, LI9 | Unión por el eje; margen de 0,10 m; los campos `nivel`, `cambioSeccion` y `nivelCabeza` para corregir la regla | Siempre se puede llevar la contraria |
| A4-5 | Pilares bajo una cubierta inclinada suelta, pendientes frente al sismo. **Las vigas y la losa de esa cubierta siguen sin sismo y sólo con el aviso general** | Provisional. **Resuelto con VS6 el 2026-12-24:** ya les llega a todos |
| A4-28, F23 | La losa horizontal que recibe un empuje con diafragma rígido, pendiente; el viento y el sismo no la dejan pendiente | El diafragma esconde esa tracción |
| F26 | Que quepa la parrilla, con el mayor diámetro de cada capa | Prudente |

**App**

| Código | Qué se confirma |
|---|---|
| CO6-e | La planta de Comprobación abre con el armado dibujado |
| CO6-j | El formulario del armado, en el panel de abajo |

## 3. Las que ya no hace falta decidir

- **CO3-c:** el cortante junto a los pilares lo comprueban CO4 y CO4-4.
- **CO3-h, AB-5:** las zonas pequeñas de refuerzo ya se agrupan (CO6-g).
- **CO3-j:** sustituida por CO3-l.
- **CO5-j6:** cambiada el 2026-12-05.
- **CO6-f:** el orden de las mejoras del dibujo lo elegiste el 2026-11-22.
- **CO6-i:** la propuesta automática al entrar la pediste el 2026-11-23.
- **MU3-g:** los machones tienen ya su flexión en el plano (A3-14).
- **MU4-f:** cambiada al confirmar MU4-a…e (puntera y talón distintos).
- **`CARA_COMUN` (C5-g):** las bandas salieron de la app y F3 resolvió la cara de cada pilar. Se queda en 0,5.

## 4. La imperfección global en CYPECAD (contestado el 2026-12-22)

- **CYPECAD no aplica la imperfección global en hormigón.** Lo buscó el usuario, y su listado del ejemplo 11 lo confirma: las hipótesis son PP, CM, Qa, los ocho vientos y los dos sismos, sin ninguna de imperfección (apartado 1.6.2).
- **Para CO7:** los pilares se comparan sin ella (`acciones.imperfeccion` con `aplicar: false`) y, aparte, con ella, para ver lo que añade. En el programa sigue activada por defecto: la pide el CE Anejo 19 §5.2.
- **También para CO7:** ese listado lleva «Criterio de armado a aplicar por ductilidad: Ninguno» y sin efectos de 2.º orden. Para comparar un armado con sismo, el criterio de ductilidad tiene que ser el de la NCSE-02 en los dos (D1).

## 5. La madera y el incendio (2026-12-23)

Decisiones de Claude por confirmar, cada una explicada en su documento:

- **`madera.md`:** MD-b, MD-e, MD-h, MD-j, MD-l, MD1-a…MD1-d, MD2-a…MD2-d, MD4-a y MD4-c. (MD3-a…MD3-i, confirmadas por el usuario el 2026-12-23.)
- **`incendio.md`:** IN-e, IN-f, IN-g, IN1-a e IN2-a…IN2-e. (IN3-a…IN3-e, confirmadas por el usuario el 2026-12-23.)
