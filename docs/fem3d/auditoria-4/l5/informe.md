# Auditoría 4, parcela L5: lo de fuera del compilador (LI4 y §15)

Commit auditado: `7a45a29`. Los scripts se lanzan desde la raíz (`bun docs/fem3d/auditoria-4/l5/<script>.ts`) y su salida está en `out_<script>.txt`.

**Estado: provisional** (escrito a mitad de la auditoría, para no perderlo; se va actualizando).

## Hallazgos

### L5-1. La herramienta de la pendiente no compila en una cubierta a dos aguas girada con las coordenadas al milímetro

- **CONFIRMADO. Gravedad propuesta: media** (no es silencioso: sale un error; pero es el caso corriente de calcar un DXF, V2c4-c redondea lo enganchado a 1 mm).
- **Dónde:** `src/editor/dibujo/piezas.ts:456` (`planoDesdeAlero`): con el alero oblicuo, el plano se da por el alero y **el vértice más alejado** con `dz = p·h`, y `h` es la distancia de ese vértice a la recta del alero. Cada faldón mide su `h` con su propio alero.
- **Escenario:** una cubierta a dos aguas de 12 × 12 m girada 30°, 17,3° o 45°, con los vértices al milímetro. Se dibuja cada faldón y se hace clic en su alero (el lado de fuera), con 30 %.
- **Medido** (`herramienta-pendiente.ts`):

| Giro | Coordenadas | Compila | Error |
|---|---|---|---|
| 0° | exactas | sí | — |
| 30°, 17,3°, 45° | doubles exactos | sí | — |
| 30° | al mm | **no** | `losa/planos-no-casan`: A y B difieren 2,29e-10 m en la cumbrera |
| 17,3° | al mm | **no** | difieren 0,000197 m |
| 45° | al mm | **no** | difieren 0,000420 m |
| 30° al mm, sin inclinar (control) | al mm | sí | — |

  Con el redondeo, los dos vértices de la cumbrera no quedan a la misma distancia del alero de cada faldón (décimas de mm), así que cada plano da otra cota en el segundo vértice de la cumbrera; `TOL_PLANOS` es 1e-10 m. El eje 1 que deja la herramienta tampoco es el mismo en los dos faldones (107,296226 y 107,302058 en la de 17,3°).
- **Lado:** ninguno (no se calcula). **Aviso:** el error del compilador, que pide «cortarse en el lado que comparten» y no dice que la diferencia es de décimas de milímetro ni cómo arreglarlo.
- **Arreglo propuesto:** en la herramienta, si el lado opuesto al alero es de otro forjado inclinado, tomar la cota de sus vértices del plano de ese forjado; o dar el plano por la línea de máxima pendiente (2 puntos) también con el alero oblicuo, con la cota alta puesta en los vértices comunes. Y, aparte (de L1/L2): una tolerancia de `planos-no-casan` relativa a ε_geom, no 1e-10 m.

### L5-2. «Estirar» cambia la pendiente de un faldón sin decirlo, y puede dejar un modelo que no compila

- **CONFIRMADO. Gravedad propuesta: leve** (la cota de cumbrera se conserva a propósito, comentario de `estirar.ts`; lo que falta es el aviso) **y media** en los dos casos que dejan de compilar.
- **Dónde:** `src/editor/estirar.ts` (los puntos del plano se mueven con el corte y conservan su cota; no hay aviso).
- **Medido** (`editor-estirar.ts`):

| Modelo | Estirar | Después |
|---|---|---|
| Dos aguas 30 % (también con vigas, viguetas, girada 30°) | el vano de A, de 6 a 7 m | compila; cumbrera a la misma cota; **A pasa a 25,71 %** y B sigue en 30 %; ningún aviso de `estirar` |
| Dos aguas con los planos dados por puntos interiores | el vano de A, de 6 a 7 m | **no compila**: `losa/planos-no-casan`, A y B difieren 0,300 m en la cumbrera (los puntos del plano del lado fijo no se mueven) |
| Cuatro aguas | x de 6 a 7 m | **no compila**: `losa/planos-no-casan` F1–F4 y F3–F4 (0,0064 m) |
| Rampa (plano por planta) | el vano que la contiene | compila, sigue siendo rampa, 50 % → 42,86 % |

- **Lado:** no hay resultado mal calculado; el modelo que queda es otro (otra pendiente) o no compila. **Aviso:** ninguno de `estirar`.
- **Arreglo propuesto:** que `estirar` avise de las losas inclinadas cuya pendiente cambia (con el valor de antes y el de después) y de las que tienen puntos del plano a los dos lados del corte.

### L5-3. Una rampa con el plano por `dz` deja de llegar a la planta de debajo al cambiar la altura, sin aviso

- **CONFIRMADO. Gravedad propuesta: media** (cambia el modelo en silencio; el caso sin otra losa que lo delate es poco común).
- **Dónde:** el editor no tiene nada que ate un `dz` a una altura de planta (`src/editor/plantas.ts`, `operaciones.ts`); en el compilador, una losa inclinada que no llega a `TOL_COSTURA` de la planta de debajo es un faldón más (`inclinacion.ts`).
- **Escenario:** la rampa de `src/pruebas/rampas.ts` con el punto bajo como `{dz: −3}` en vez de `{planta: "P0"}` (lo que escribe la herramienta de la pendiente con desnivel −3, y lo que deja `planoCopiado` cuando no hay planta debajo). Se cambia la altura de P0 de 3 a 3,5 m.
- **Medido** (`editor-plantas.ts`):

| Caso | Después de cambiar la altura de P0 |
|---|---|
| plano por `planta: "P0"`, 3 → 3,5 m | compila; rampa; 50 % → 58,33 % (sigue a la planta) |
| plano por `dz`, 3 → 3,5 m, con la losa L1 arriba | no compila: `losa/planos-no-casan` (3,00 m) — mensaje que no nombra la causa |
| plano por `dz`, 3 → 2,8 m | no compila: `losa/rampa-fuera-de-plantas` (0,200 m) |
| plano por `dz`, sin L1, 3 → 3,5 m | **compila, sin ningún aviso**: de 948 a 577 nudos; la losa ya no es rampa: su borde bajo queda a 0,5 m sobre P0, sin coser |

- **Lado:** inseguro en el último caso (la rampa pierde su apoyo de abajo y nadie lo dice). **Aviso:** ninguno.
- **Arreglo propuesto:** un aviso de sensatez para toda losa inclinada cuyo punto más bajo queda entre `TOL_COSTURA` y un canto de la planta de debajo («casi rampa»); y que la herramienta y `planoCopiado` escriban `planta` cuando el `dz` coincide con una planta.

## Lo que cuadra

- **Mover, Girar (90°, 30°, 37° en torno a (3,3; 1,7), 17,3°) y Simetría (eje X, eje a 45°, eje (2; 1))** de todo el modelo, en 5 modelos (dos aguas, con vigas, cuatro aguas, viguetas, rampa con pilares y vigas): los 40 casos compilan (ni `losa/eje1-inclinada` ni `planos-no-casan`), con los mismos nudos, la misma cota máxima, la pendiente a ≤ 1,1e-16 y ΣFz de cada caso a ≤ 2,8e-15 relativo (`editor-transformar.ts`).
- **Plantas** (`editor-plantas.ts`): renombrar la planta que nombra el plano lleva el nombre al plano (mismos nudos y ΣFz); borrarla pide qué hacer (`editor/en-uso`, con `R[plano.1.planta]` entre los usos) y en cascada borra la rampa; cambiar su altura o `moverCota` con el plano por `planta` da la rampa con la pendiente nueva; insertar una planta entre las dos da `losa/rampa-fuera-de-plantas`; bajar la rampa de planta lleva el plano una planta abajo (y da `losa/solapadas`, como debe); subirla sin planta encima se niega; `copiarAPlantas` desplaza las plantas del plano y, sin planta debajo, escribe `dz` y avisa; Renumerar (con plantas) lleva los ids nuevos a las cargas y da el mismo modelo analítico.
- **La herramienta de la pendiente** (`herramienta-pendiente.ts`): en la cubierta ortogonal, la girada con coordenadas exactas (30°, 17,3°, 45°), la de cuatro aguas, un contorno en sentido horario, un trapecio con el alero en un lado oblicuo (el alero queda a la cota de la planta a 1e-9 y la pendiente es 30,000000 %) y una rampa (desnivel −3, 50 %): compila, con el signo bueno y el eje 1 según el alero.

## Lo que no has mirado

(pendiente de completar)
