# Auditoría 4, parcela L2: la rampa entre dos plantas (LI2)

Commit auditado: `7a45a29`. Scripts en esta carpeta, lanzados desde la raíz (`bun docs/fem3d/auditoria-4/l2/<x>.ts`); sus salidas, en `out_<x>.txt`. Modelo base de casi todo: `rampa()` de `src/pruebas/rampas.ts` (dos plantas de 12 × 8 m, rampa de 6 × 4 m al 50 % de P0 a P1), con h = 0,75.

**Estado: borrador en curso** (se va completando; lo que falta, al final).

## Hallazgos

### L2-1. Un lado de la rampa que no encuentra con qué coserse queda libre, sin ningún aviso — CONFIRMADO — grave (propuesta)

- **Dónde:** `src/compilador/losas.ts:538-556` (las costuras: sólo los lados enteros en la cota de una planta a 1e-6), `losas.ts:1029-1033` (`if (!ep || !cp) continue;`: sin capa de planta o sin trazo, se salta en silencio), `losas.ts:1370-1386` (un nudo de la costura sin compañero en la planta es un nudo propio de la rampa) y `validar.ts:1231-1244` (es rampa en cuanto su punto más bajo llega a la cota de la planta de debajo; no se mira que algún lado quede cosido).
- **Escenario:** la rampa compila como válida, **sin ningún diagnóstico**, y trabaja como una ménsula colgada del otro extremo, en cualquiera de estos dibujos:
  1. el arranque está en la cota de la planta de debajo, pero allí no hay losa, viga ni apoyo lineal (la rampa de garaje que baja a la cota de la cimentación, con zapatas y sin solera en el modelo);
  2. la losa de la planta de debajo no llega al arranque, o sólo cubre media costura;
  3. el lado bajo es oblicuo respecto a la pendiente (rampa en paralelogramo): sólo un vértice llega a la cota, y no hay costura;
  4. el hueco de la losa de arriba es 10 cm mayor que la rampa (más de ε_snap: con 2 cm sale `losa/casi-juntas`): la costura de arriba cae en el hueco y no se cose.
- **Lo medido** (`costuras.ts`, `uniones.ts`; caso G, flecha mínima de la rampa):

  | escenario | diagnósticos | nudos del lado sin coser, libres | flecha de la rampa |
  |---|---|---|---|
  | control (cosida a L0 y L1) | ninguno | 0 | −7,7 mm |
  | 1. P0 sin losa ni apoyo | **ninguno** | 7 de 7 | **−71,1 mm** |
  | 2. L0 no llega al arranque | **ninguno** | 7 de 7 | **−70,8 mm** |
  | 2b. L0 cubre media costura | **ninguno** | 4 de 9 | −28,5 mm |
  | 3. lado bajo oblicuo | **ninguno** | (sin costura) | −59,7 mm |
  | 5. rampa de P0 a la cimentación, sin nada en C | **ninguno** | 7 de 7 | −70,7 mm |
  | 5b. igual, con apoyo lineal en C | ninguno | 0 (apoyados) | −6,8 mm |
  | 4. hueco 10 cm mayor (lado alto) | **ninguno** | 11 de 11 | **−47,6 mm** |

- **Lado:** el modelo está en equilibrio (por eso el motor no protesta), pero no es la estructura dibujada: la rampa sale en ménsula (momento negativo en el extremo cosido, nulo en el vano) cuando en obra apoya en los dos extremos (momento positivo en el vano). La armadura inferior del vano y la reacción en el extremo libre quedan del lado inseguro; la losa de la que cuelga, sobrecargada. Sólo lo delataría la flecha.
- **Aviso:** ninguno. La hipótesis «Rampas (LI2)» dice en general que se une «por los lados de su contorno que están en sus cotas»; no dice cuáles ni cuántos.
- **Corrección propuesta:** tras coser, por cada rampa: (a) error si ninguno de sus lados está en la cota de la planta de debajo, o ninguno en la de la suya (`losa/rampa-sin-arranque`, `losa/rampa-sin-llegada`); (b) error (o al menos aviso) por cada costura cuyos nudos no quedan todos compartidos con la losa de la planta, enlazados a una viga o a un pilar, o apoyados, con el tramo libre en el mensaje («la rampa R llega a la planta P0 por el lado (3; 2)–(3; 6) y allí no hay losa, viga ni apoyo: dibuje un apoyo lineal, una viga o la losa»).

### L2-2. El coeficiente de empotramiento de la cabeza (CY-b, 0,3) se aplica a la barra corta de encima de la rampa — CONFIRMADO — leve/medio

- **Dónde:** `src/compilador/piezas.ts:237-238` (`emp.j` sólo en la última barra del tramo partido).
- **Escenario:** un pilar del último tramo, partido por una rampa. El coeficiente interpola las matrices de rigidez de la barra (α·K + (1 − α)·K′), así que su efecto depende de la longitud de la barra: aplicado a la barra de 1,5 m sobre la rampa no es el del tramo de 3 m.
- **Lo medido** (`empotramiento.ts`: rampa «fantasma», E = 1e3 kN/m², t = 5 cm, sin peso, frente al mismo modelo sin rampa; carga horizontal Vx; pilar PL1):

  | empotramientoCabeza | ux cabeza sin rampa | con rampa fantasma | My cabeza sin rampa | con rampa fantasma |
  |---|---|---|---|---|
  | 0,3 (por defecto) | 6,862 mm | 6,684 mm (−2,6 %) | −16,12 kN·m | −22,03 kN·m (**+36,7 %**) |
  | 1 | 5,161 mm | 5,161 mm (0,00 %) | −24,48 | −24,48 (0,0 %) |
  | 0 | 10,311 mm | 10,288 mm (−0,2 %) | 0 | 0 |

  Con h = 0,375, lo mismo (−2,64 % y +36,2 %). Con α = 1 el pilar partido es el pilar entero (lo que valida la partición: sección, offsets, vz, modificadores); con 0,3, la cabeza es un 37 % más rígida al giro.
- **Lado:** más momento en la cabeza del pilar (seguro para el pilar) y un 2,6 % menos de desplome (inseguro, pequeño). Sin aviso; la hipótesis de CY-b no lo dice.
- **Corrección propuesta:** dar a la última barra el α equivalente al del tramo entero (el que deja la misma rigidez al giro en la cabeza que α sobre la longitud del tramo), o decirlo en la hipótesis.

### L2-3. Una carga lineal que cruza la rampa de borde a borde es un error; el documento dice que va a la rampa — CONFIRMADO — leve (es un error, no un fallo silencioso)

- **Dónde:** `src/compilador/losas.ts:586-594` (`rampaDe`: si todos los puntos de la carga caen «en un forjado de la planta», no es de la rampa; los bordes de la rampa coinciden en planta con el borde del hueco de la losa de arriba, que cuenta como forjado a ε_geom).
- **Escenario:** un tabique o un peto dibujado en la planta de la rampa a todo su ancho (de un borde lateral al otro) o a todo su largo (de costura a costura).
- **Lo medido** (`cargas.ts`):

  | carga lineal en P1 | resultado |
  |---|---|
  | x = 6, de y = 2 a 6 (de borde a borde) | error `carga/fuera-de-losa` |
  | y = 4, de x = 3 a 9 (de costura a costura) | error `carga/fuera-de-losa` |
  | x = 6, de y = 2,5 a 5,5 (sin tocar el borde) | a la rampa, z = 4,5; resultante 3,000 (a mano 3) |
  | x = 6, de y = 2 a 5 (un extremo en el borde) | a la rampa; resultante 3,000 |
  | y = 2, de x = 3 a 9 (por el borde lateral) | al borde del hueco de L1 (z = 6), no a la rampa; resultante 6,000 |

- **Lado:** no se pierde carga (o error, o va a L1). El mensaje («no va entera sobre las losas…») no orienta. La regla del borde lateral (va a la losa de arriba) está declarada en §9.1.
- **Corrección propuesta:** decidir por el interior del tramo (su punto medio), no sólo por sus extremos.

### L2-4. «Una carga de superficie de toda la planta (sin zona)» no existe: el documento dice algo que el código no hace — CONFIRMADO — leve (documental), con un lado inseguro avisado

- **Dónde:** `losas-inclinadas.md` §9.1 («llega a la rampa si nombra su `losa` o es de toda la planta (sin zona)»), la hipótesis «Rampas (LI2)» de `compilar.ts` («o son de toda la planta») y `losas.ts:1713`, `cargas.ts:938` frente a `validar.ts` (`fisico/valor-no-valido`: «la carga de superficie necesita una losa, un paño o una zona»).
- **Lo medido** (`cargas.ts`): sin zona ni losa, error de validación. Con una zona que cubre toda la planta P1 (Q de 1 kN/m²): resultante 72,0 kN (a mano con la rampa, 96,0: **−25 %**), con el aviso `carga/zona-fuera-de-losa` («24.000 m² de la zona … caen fuera de las losas y no son carga»). Con la zona dibujada justo sobre la rampa y sin nombrar la losa: error `carga/fuera-de-losa`.
- **Lado:** la única manera de cargar una rampa es nombrar su `losa`. Con la zona de toda la planta, la rampa se queda sin sobrecarga, con un aviso que habla de «fuera de las losas» (hay una losa debajo: la rampa). Declarado («con una zona y sin `losa`, no»), salvo la frase de la planta entera.
- **Corrección propuesta:** corregir el documento y la hipótesis; y que el aviso nombre la rampa («la zona cubre la rampa R, que sólo recibe las cargas que nombran su losa»).

## Lo que cuadra

| Qué | Con qué | Tolerancia | Script |
|---|---|---|---|
| Control: los 7 + 7 nudos de las dos costuras, compartidos con L0 y L1; una sola componente conexa; ningún par de nudos coincidentes sin unir | invariante | exacto | `costuras.ts` |
| Rampa sobre una losa de cimentación: cosida (11 nudos compartidos, con sus muelles) | invariante | — | `costuras.ts` (5c) |
| Dos rampas en una planta (la segunda en sentido contrario): las dos cosidas por sus dos lados | invariante | — | `costuras.ts` (6) |
| Rampa entre plantas no contiguas (P1 a C) | error `losa/rampa-fuera-de-plantas` | — | `costuras.ts` (7) |
| Punto bajo del plano a ±0,5 mm o ±2e-6 m de la cota | error (`losa/planos-no-casan` por encima, `losa/rampa-fuera-de-plantas` por debajo); nunca un modelo sin coser | — | `costuras.ts` (8) |
| Vigas en las costuras, con y sin pilares: todos los nudos de la costura en un enlace | invariante | — | `uniones.ts` (a, a2, b2) |
| Pilares en las cuatro esquinas de la rampa | cosida; aviso `malla/calidad` | — | `uniones.ts` (b) |
| Con vigas y pilares de esquina: 2 pares de nudos coincidentes en la cara del pilar (el de la rampa, rígido con el pilar; el de la viga, su extremo flexible) | salto de uz 2e-6 m (0,1 % del máximo): no es una discontinuidad | — | `b2.ts` |
| Pilar que pisa la rampa 5 cm; pilar en medio de la rampa; pilar que acaba en P0 junto al arranque | unido (partido o a su nudo de planta) | — | `uniones.ts` (c, c3, c5) |
| Hueco sin dibujar o menor que la rampa | error `losa/solapadas`; 2 cm mayor, `losa/casi-juntas` | — | `uniones.ts` (e, e2, e5) |
| La rampa que arranca de la cabeza de un muro (sin losa): cosida con los nudos del muro | 9 compartidos | — | `uniones.ts` (d2) |
| El pilar partido es el pilar entero (rampa fantasma frente a sin rampa, con α de cabeza = 1) | desplome y momento de cabeza | 0,00 % | `empotramiento.ts` |
| Barras del pilar partido: sección del tramo (40 × 40 abajo, 30 × 30 arriba), offset del punto fijo en la base, vz, modificador A × 2 en las dos, empotramiento de base sólo en la primera y de cabeza y liberaciones sólo en la última, estaciones seguidas | lectura del modelo analítico | exacto | `pilares.ts` (2) |
| Peso propio con pilares partidos (30 × 30 y 40/30) | a mano: γ·t·(96 + 72 + 24·√1,25) + pilares | 1e-10 kN | `pilares.ts` (3) |
| Carga de pilar a lo largo del tramo partido (global en todo el pilar; local de 3,5 a 5,5 m, que cruza el nudo) | resultante y momento de vuelco a mano | 1e-9 | `pilares.ts` (4) |
| Superficie con `losa` y zona (media rampa); `medida` forzada | Q en proyección 12,000; CM real 13,4164; forzadas 26,8328 y 24,000 | 1e-4 | `cargas.ts` (C3, C3b) |
| Puntual en P1 dentro de la rampa (va a la rampa, z = 4,5) y en P0 bajo ella (a L0); puntual horizontal | resultante | 1e-4 | `cargas.ts` (C5, C8) |
| Apoyo y carga lineal en P0 sobre el arranque, sin L0 | van a la rampa; resultante 4,000 | 1e-4 | `cargas.ts` (C13) |

## Lo que no he mirado

(pendiente de completar)
