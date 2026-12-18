# Los modelos de sombra de CYPECAD que faltan (encargo del 2026-12-18)

El usuario encarga a un empleado los modelos de CYPECAD que pedían las fases abiertas. El documento del encargo (Word y PDF, con la plantilla de ALTE) y las plantillas DXF están en `ejemplos/sombra cypecad/`, fuera de git; los genera `validacion/sombra/encargo/`:

- `modelos.ts`: los 15 proyectos del motor (`.datos/<modelo>/proyecto.json`), de los que salen las figuras, las plantillas y los totales de carga del documento;
- `figuras.py`, `documento.py <carpeta>` (python3) y `dxf.py <carpeta>` (`.venv`).

| Modelo | Qué cierra |
|---|---|
| 01 reticular 2 × 2 (a sin sismo, b y c con 2º orden, m = 1 y 2) | CO7 (pilares, vigas, reticular, punzonamiento, zapatas); SO5 |
| 02 pórticos, 5 forjados (a, b con m = 2) | VS5; CO7; viguetas (C4); cortante circular (CO1-b); medianera y centradoras (CO5) |
| 03 losa maciza con hueco | CO3, CO4 (β, huecos, CO3-l) |
| 04 la vivienda, listados que faltaban | CO7; el `my` de la cubierta y P5 (`fase-lv.md` §2.1) |
| 05 sótano y núcleo | MU6 |
| 06 losa de cimentación (balasto 30 000 y 100 000) | LC-h |
| 07 pilares girados con punto fijo | PF-b |
| 08 desniveles (b, con pérgola) | DN-f; el viento de una planta sólo de vigas |
| 09 dos aguas (a losa, b viguetas) y 10 rampa | LI-j, LI-a, LI-e |
| 11 pórticos de acero | AE |
| 12 recuadro con voladizo (opcional) | el efecto de nudo de P5 (`fase-lv.md` §2.1); sin proyecto del motor todavía |

Las preguntas sobre CYPECAD (imperfección global, horizontal de la losa de cimentación, punto fijo girado, cargas y canto de los inclinados…) van en su apartado 7.

**Visto al montarlos** (el motor calcula los 15 con el equilibrio comprobado, y los 7 de hormigón donde hay que comparar armado se han pasado por `fem armar`): con los pilares de 30 del ejemplo 11 no había armadura de punzonamiento que cumpliera con el sismo en los de borde, ni tampoco con 40, y por eso la variante del armado (01a) va sin sismo. En los 01, 03, 05, 06 y 08 algo queda sin propuesta (el cortante de la losa en la cara de una viga junto a un pilar, sobre todo): es de lo que más interesa contrastar.
