# Encargo para una sesión en Concreta: el módulo de muros de fábrica no sigue el DB SE-F

> **Hecho:** Concreta lo corrigió en su PR #88 (release 261226.0, 2026-12-26). Aquí no afecta: la fábrica se comprueba con cuentas propias.

Para abrir una sesión de Claude Code en `D:\PROGRAMACION\Concreta EST\concreta-v2` y decirle:

> Lee `D:\PROGRAMACION\Concreta FEM\docs\concreta-fallo-fabrica.md` y arréglalo.

Comprobado el 2026-12-24 sobre `origin/main` en `50282b9f`, con el DB SE-F oficial de 20 de diciembre de 2019 (el del RD 732/2019): <https://www.codigotecnico.org/pdf/Documentos/SE/DBSE-F.pdf>. Lo encontró otra sesión al preparar los muros de fábrica de Concreta FEM.

## Qué hay que hacer

Corregir en `src/lib/calculations/masonryWalls.ts` tres diferencias con la norma. **Dos quedan del lado inseguro.** Antes de tocar nada, reprodúcelas y lee en el PDF los artículos citados: no te fíes de este resumen ni de tu memoria.

| # | Qué | Efecto |
|---|---|---|
| 1 | El factor Φ de pandeo no es el de la norma | **Inseguro:** da entre un 7 % y un 90 % más de resistencia en casos corrientes, y más en muros muy esbeltos |
| 2 | Tabla 4.4: bloque hueco y mortero de las piezas de 5 N/mm² | **Inseguro en una casilla** (fk 2 en vez de 1); tres casillas, del lado seguro |
| 3 | Tabla 4.8: las categorías de γM | Los valores que hay se quedan cortos de opciones y mal rotulados |

## 1. El factor Φ (lo grave)

**La norma** (5.2.3): a media altura, Φ = 1 − 2·em/t, con em = e + ep y

- e, la de las solicitaciones más la de ejecución, y al menos 0,05·t (5.9);
- **ep = 0,00035·t·(hd/td)²**, la de pandeo (5.12);
- con piezas que no sean cerámicas ni de piedra y esbeltez mayor que 15, además la de fluencia (5.13).

La fórmula completa es la del anejo D.

**El código** (`phi_unif`, línea 1278): (1 − 2·e/t)·(1 − (λ − 10)/30) para λ > 10, y sin ninguna reducción hasta 10.

El comentario S1 de la cabecera (línea 71) lo justifica diciendo que la fórmula simplificada del CTE se queda en 1 − 2e/t, sin pandeo. No es así: le falta la ep.

**Con el motor real** (dos plantas, macizo fb 10 y fm 5; la norma, con la misma excentricidad que calcula el módulo):

| t, mm | H, mm | `e_apoyo`, mm | Planta | λ | e/t | Φ Concreta | Φ (5.10) | Φ anejo D | Concreta / (5.10) |
|---|---|---|---|---|---|---|---|---|---|
| 240 | 2700 | 0 (auto) | baja | 8,4 | 0,160 | 0,679 | 0,629 | 0,633 | 1,08 |
| 240 | 2700 | 0 (auto) | cubierta | 11,3 | 0,314 | 0,357 | 0,284 | 0,269 | 1,26 |
| 150 | 3000 | 30 | baja | 15,0 | 0,167 | 0,556 | 0,509 | 0,496 | 1,09 |
| 150 | 3000 | 30 | cubierta | 20,0 | 0,218 | 0,376 | 0,284 | 0,275 | 1,32 |
| 150 | 3000 | 45 | cubierta | 20,0 | 0,284 | 0,287 | 0,151 | 0,154 | 1,90 |
| 115 | 2700 | 20 | baja | 17,6 | 0,213 | 0,428 | 0,357 | 0,339 | 1,20 |
| 115 | 2700 | 20 | cubierta | 23,5 | 0,226 | 0,302 | 0,162 | 0,189 | 1,86 |

- Las dos fórmulas de la norma se parecen entre sí, salvo en los muros más esbeltos, y ninguna a la del módulo.
- El anejo D va con em = e, sin sumarle ep, porque su exponencial ya es el pandeo. Es mi lectura: el texto define em de forma confusa.
- Con carga casi centrada (e/t = 0,05) y λ entre 18 y 25, el módulo queda un 2–4 % por debajo de (5.10). El fallo sale con la excentricidad.

**Propuesta:** sustituir el factor lineal por ep, en todas las esbelteces, y corregir el comentario S1. Con Φ ≤ 0, resistencia nula, como ahora.

**Pregúntale al usuario:** (5.10) o el anejo D. Recomiendo (5.10): es la del articulado y se comprueba a mano.

## 2. La tabla 4.4

La tabla oficial, en N/mm² (página SE-F-11):

| fb | 5 | 5 | 10 | 10 | 15 | 15 | 20 | 20 | 25 |
|---|---|---|---|---|---|---|---|---|---|
| **fm** | **2,5** | **3,5** | **5** | **7,5** | **7,5** | **10** | **10** | **15** | **15** |
| Macizo, junta delgada | – | – | 3 | 3 | 3 | 3 | 3 | 3 | 3 |
| Macizo | 2 | 2 | 4 | 4 | 6 | 6 | 8 | 8 | 10 |
| Perforado | 2 | 2 | 4 | 4 | 5 | 6 | 7 | 8 | 9 |
| Bloques aligerados | 2 | 2 | 3 | 4 | 5 | 5 | 6 | 7 | 8 |
| Bloques huecos | 1 | 1 | 2 | 3 | 4 | 4 | 5 | 6 | 6 |

Lo que no coincide:

- **el mortero de fb 5 es 3,5, no 5,** en las cinco piezas y en `FM_PARA_FB`;
- **`bloque_hueco`, fb 5:** el código da 2 con el segundo mortero y es 1. En un muro de prueba, η pasa de 1,196 a 0,598: el doble de resistencia;
- **`bloque_hueco`, del lado seguro:** 15/7,5 es 4 (el código, 3); 20/10 es 5 (4); 20/15 es 6 (5).

## 3. La tabla 4.8 (γM)

La oficial (página SE-F-14): la categoría I o II es la **del control de fabricación de las piezas** (8.1.1), y la ejecución tiene **tres** categorías.

| Control de fabricación | A | B | C |
|---|---|---|---|
| I | 1,7 | 2,2 | 2,7 |
| II | 2,0 | 2,5 | 3,0 |

El código tiene I, II y III por A y B. La III no existe, falta la ejecución C, y los rótulos hablan del control de la ejecución y de ensayos.

**Pregúntale al usuario** qué se hace con lo ya guardado como III. La III-A da 2,5 y la III-B, 3,0: los mismos valores que II-B y II-C.

## Dónde toca

- `src/lib/calculations/masonryWalls.ts`: tablas, `phi_unif`, comentarios de cabecera y `MASONRY_ENGINE_VERSION`, porque cambian los resultados.
- `src/features/masonry-walls/MasonryWallsInputs.tsx`: desplegables de mortero y de γM.
- `src/lib/ai/modules/masonryWalls.ts`: lo que ofrece el asistente.
- `src/lib/pdf/masonryWalls.ts`: la celda de γM, y la fórmula de Φ y la nota S1, que van impresas (líneas 1071 y 1089).
- `src/features/memoria-dbse/EncargoEstructura.tsx`, `src/lib/memoria/ensamblar.ts` y `estado.ts`: usan las mismas tablas y guardan la categoría.
- Los estados guardados con fb 5 y fm 5, y con la categoría III.
- Pruebas: `src/test/calc/masonryWalls.test.ts` (fija que γM tiene seis celdas y que III-B es 3,0), `src/test/memoria/` y `src/test/ai/mapMasonryWalls.test.ts`.

## Cómo saber que está bien

1. Una prueba con **la tabla 4.4 entera** y otra con la 4.8, no casillas sueltas: es lo que dejó pasar el fallo.
2. Φ contra números calculados a mano desde (5.9) a (5.12). Con e/t ya con la ejecución:
   - λ = 20, e/t = 0,05 → 0,620;
   - λ = 20, e/t = 0,20 → 0,320;
   - λ = 25, e/t = 0,10 → 0,3625;
   - λ = 10, e/t = 0,05 → 0,830.
3. Un proyecto guardado antes se abre sin quedar «no válido».
4. Los ejemplos precargados: si alguno deja de cumplir, díselo al usuario. No lo ajustes en silencio.
5. En el PR, qué cambia y cuánto en un par de muros corrientes. Quien firmó con la versión anterior tiene que poder saberlo.

## Mirar de paso, sin darlo por fallo

No lo he comprobado a fondo. Si resulta ser un error, dilo aparte:

- **ρ = 0,75 por defecto** en las plantas con muro encima. La norma (5.2.4(5)) lo admite sólo si el forjado de hormigón entra 2t/3 y 85 mm, y la excentricidad en cabeza es menor de 0,25·t. No he visto que el módulo lo compruebe.
- **El espesor mínimo** de un muro de carga, 115 mm (5.2.1(10)): no he encontrado la comprobación.
- **La reducción en el pie** cuando la tabica va remetida, −2a/t (5.8).

## Reglas del repositorio

Están en `AGENTS.md`. Las que más pesan:

- rama desde `origin/main` en un worktree, nunca sobre `main`; PR con revisión; no fusionar sin que lo pida el usuario;
- un tema por PR: propongo uno para las tablas (2 y 3) y otro para Φ (1), empezando por Φ.
