# Auditoría Z1: zapatas aisladas (CO5, CO5-i, rígidas, pilar de acero, parches de velocidad)

Sólo lectura: no se ha editado nada del repositorio ni hay commits. Los scripts están en
`C:\Users\javie\AppData\Local\Temp\claude\s\756954954017\scratchpad\z1\` y se lanzan con `bun <script>` desde la raíz del repo.

**Resumen:** ningún hallazgo grave. Dos medios (uno del lado inseguro, acotado; otro, un falso «sin propuesta») y tres leves.
Signos, ejes, linderos, combinaciones, equilibrio del terreno, parches y cachés cuadran con cuentas propias.

---

## Hallazgos

### H3 · Punzonamiento de la zapata: ρl como media aritmética en vez de √(ρx·ρy) — MEDIO, CONFIRMADO (lado inseguro, acotado)

- **Dónde:** `src/comprobaciones/concreta/lib/calculations/isolatedFooting.ts:~1023` (módulo copiado de Concreta):
  `rhoL_avg = Math.min((As_prov_x + As_prov_y) / 2 / (1000 * d_avg), 0.02)`.
- **Qué pasa:** el CE Anejo 19 §6.4.4(1) pide ρl = √(ρx·ρy) ≤ 0,02. Es lo que usan el punzonamiento de losas de CO4 y el propio
  oráculo del proyecto (`validacion/co/oraculo_zapata.py`). La media aritmética es siempre ≥ la geométrica, así que con parrillas
  distintas en x e y sube vRd,c.
- **Escenario:** zapata flexible con parrillas desiguales. El proponente puede darlas (sube x e y por separado) y a mano se escriben.
- **Medido (`t10.ts`, `t9.ts`):**
  - caso del oráculo «centrada flexible, ρ distinta»: aprovechamiento del módulo 0,5287 frente a 0,5651 del oráculo (6,45 %);
  - zapata 3 × 3 × 0,5, N = 1 800 kN:

    | Parrillas | vRd,c de más | Módulo | Con √(ρx·ρy) |
    |---|---|---|---|
    | Ø20/125 + Ø12/200 | +8,9 % | 0,981 (cumple) | 1,068 (no cumple) |
    | Ø20/100 + Ø12/250 | +14,7 % | 0,931 (cumple) | 1,068 |
    | Ø25/100 + Ø12/300 | +24,8 % | 0,829 (cumple) | 1,035 |
    | iguales | 0 % | — | — |
- **Alcance:** sólo zapatas flexibles (en las rígidas no manda el punzonamiento) con x ≠ y. Por defecto se proponen rígidas (§8.37),
  así que afecta a `zapatasRigidas: false`, a la flexible de respaldo (esquina sin centradoras) y a lo escrito a mano.
- **Corrección propuesta:** un parche más en `scripts/parches-concreta/` (y avisar aguas arriba en Concreta): 
  `Math.min(Math.sqrt(rho_x * rho_y), 0.02)` con cada ρ sobre su d. Con él, el caso del oráculo debería casar a ≤ 0,3 % como los demás.

### H1 · El proponente da «sin propuesta» aunque existe una zapata rígida que cumple — MEDIO, CONFIRMADO (no es inseguro)

- **Dónde:** `src/comprobaciones/armar/zapatas.ts:~152–193` (`buscarZapata`).
- **Qué pasa:** cuando falla `flexion-x|y`, el bucle sube sólo la parrilla de ese grupo; al agotarla (`e[k] + 1 >= largo[k]`) devuelve
  `sinPropuesta` («ninguna parrilla de la tabla basta»). El canto sólo se sube por rigidez cuando ya no falla nada, así que una
  zapata grande que arranca con h = 0,4–0,6 muere en la flexión sin probar más canto.
- **Escenario:** `edificioZapatas({ G: 60, Q: 30, sismo: true })`, P1 (esquina −x, −y) y P9 (esquina +x, +y) sin centradoras, σadm = 200.
- **Medido (`t8.ts`, traza; `t6.ts`):** B crece hasta 3,55 m con h = 0,4–0,6; `flexion-y` = 7,29; sube la parrilla hasta el final de
  la tabla (queda en 1,21 / 2,18) y abandona. Pero 3,25 × 3,25 × 1,45 con Ø25/275 y 3,50 × 3,50 × 1,60 con Ø25/200 dan `cumple` y son
  rígidas con la misma `comprobarZapata`. Con el edificio girado 90°, a P9 sí se le propone 3,25 × 3,25 × 1,45.
- **Efecto:** el usuario ve «sin propuesta» y un motivo falso; nada sale mal calculado. El barrido sintético `t7.ts` no encontró más
  casos (fuerza bruta gruesa: no descarta otros).
- **Corrección propuesta:** al agotar un grupo de parrilla (o si falla la flexión con la zapata flexible y `rigidas`), subir el canto
  (como poco al de vuelo/2) y reiniciar las parrillas, antes de rendirse.

### H4 · Con lindero ±y, la capa de las parrillas es la contraria de la que dice el croquis — LEVE, CONFIRMADO

- **Dónde:** `src/comprobaciones/comprobar/zapatas.ts` (`entradaBase`, rama `cambia`) y `app/src/editor/CroquisArmado.tsx:696`
  («las de x, paralelas a B, van debajo»).
- **Qué pasa:** con medianera ±y el adaptador intercambia ejes (B↔L, inferior x↔y) para llevar el lindero al −x del módulo, y el
  módulo pone siempre abajo sus barras x. Resultado: las barras **y** de la zapata van en la capa de fuera.
- **Medido (`t11.ts`, h = 0,6, rec. 50, x = Ø20, y = Ø12):**

  | Linderos | d de inferior.x | d de inferior.y |
  |---|---|---|
  | centrada, −x, (−x, −y) | 540 mm | 524 mm |
  | −y, +y | 528 mm | 544 mm |
- **Efecto:** según cuál sea la capa real en obra, el canto útil de una dirección sale un Ø de más (≈ 2–3 % de MRd y de d). Lado
  inseguro sólo si se ejecuta como dice el croquis y esa dirección manda.
- **Corrección propuesta:** o el croquis dice la capa real según el lindero, o el adaptador fija el d por capa (x debajo siempre).

### H5 · Pilar circular en medianera o esquina: el borde dibujado y el calculado no coinciden — LEVE, CONFIRMADO (lado seguro)

- **Dónde:** `src/comprobaciones/armado.ts` (`contornoZapata`, borde a D/2 del eje) frente a `comprobar/zapatas.ts` (bc = π·D/4).
- **Medido (`t11.ts`, Ø0,50, medianera −x, B = 2):** el dibujo y los solapes ponen el lindero a 0,2500 m del eje; el módulo, a 0,1963 m.
- **Efecto:** el cálculo va 5,4 cm más excéntrico que lo dibujado: conservador. Sólo es incoherencia entre dibujo y comprobación.
- **Corrección propuesta:** dar al módulo la posición del pilar con D/2 (y dejar πD/4 sólo para el área cargada), o documentarlo.

### H2 · El oráculo de zapatas no lo ejecuta ninguna prueba — LEVE, CONFIRMADO (documental)

- **Dónde:** `validacion/co/oraculo_zapata.py` y `validacion/co/oraculo-zapata.json`; `docs/fem3d/comprobaciones.md` §8.33 lo cita.
- **Qué pasa:** ninguna prueba lee el JSON (no hay `oraculo-zapata.test.ts` ni `congelado-co5`), y el fichero no es JSON válido
  (contiene `Infinity` sin comillas: `JSON.parse` falla). La regla de oro 1 pide oráculo y fixture congelado.
- **Medido:** hecha la comparación a mano (`t9.ts`): los 7 casos casan (abajo), salvo H3.
- **Corrección propuesta:** prueba de vitest contra el JSON (con `null` o cadena en vez de `Infinity`) y una referencia congelada de CO5.

---

## Revisado y sano

| Qué | Con qué cuenta | Resultado |
|---|---|---|
| Signos y ejes de la reacción a la zapata, pilar girado 30°, cx ≠ cy, B ≠ L | `t1.ts`: medianera en los 4 linderos; qb a mano con N, M + H·h y la excentricidad del lindero | qb del programa = a mano (507,447 frente a 507,5; 3 decimales) |
| Las 4 esquinas | `t3.ts`: qb a mano | exacto a 3 decimales |
| Vuelco y deslizamiento | `t1.ts`: a mano (vuelco 0,808) | coinciden |
| Módulo frente al oráculo independiente en Python | `t9.ts`: 7 casos | qb, σmáx/mín, FS, σEd, MEd, VEd, Td al 0,00 %; punzonamiento ≤ 0,3 % salvo el caso de H3 |
| Parches de velocidad (`puntosTramo`, suma `libre`) | `t2.ts`: 6 000 entradas al azar intercaladas contra el módulo sin parches (`tmp_orig/`) | bit a bit; la clave de la caché cubre geometría del pilar y a |
| γz en las combinaciones del terreno | `t4.ts` | 6 de 8 combinaciones GEO amplificadas |
| Caché del proponente (`vistas`) y del terreno (`terrenos`) | `t5.ts`: lo propuesto, recomprobado desde unas `Consultas` nuevas | mismo `cumple` y mismos aprovechamientos (sólo cambia la etiqueta `comb` en empates) |
| Giro del edificio 90° con viento | `t5.ts` | mismas zapatas |
| NaN e Infinity | lectura y `t7.ts` | `toStatus(NaN)` = `fail`; N ≤ 0, sin σadm o sección no admitida van a `pendientes`, nunca `cumple` |
| Regla de rígida (vuelo ≤ 2h) con pilar excéntrico | lectura: usa el vuelo mayor (`v_max`) | correcto |
| CO5-i rectangular | lectura y `t5.ts`: B y L según los ejes de la zapata, ≤ 2:1, sólo si ahorra ≥ 1 % | correcto |
| Pruebas existentes | `bunx vitest run` de las de zapatas | 52 pasan |

**Observaciones que son decisiones documentadas, no hallazgos:**
- los casos de imperfección (`IMP-…`) no entran en GEO (`t4.ts`: 0 de 8): decisión IG (sólo ELU-PT y ELU-ACC);
- zapatas solapadas, sólo aviso; el anclaje con patilla, informativo; el pilar de acero, por la caja del perfil;
- con sismo, giro 0 y giro 90 difieren en `t5.ts` porque el modelo de prueba conserva `direccion: "X"` del viento (artefacto del modelo).

## No examinado

- Centradoras y descargas (CO5-j, `descargasPorCaso`, `conDescargas`), vigas de cimentación y zapatas combinadas (ZC): sólo hojeadas.
- La interfaz de la app y el editor (herramienta Zapata, fichas), salvo el texto del croquis.
- La física interna del módulo más allá de lo que cubre el oráculo (anclajes, cuantías mínimas, biela y tirante con detalle).
- Pilar que comparte el nudo de la base con un muro; punto fijo más allá de las pruebas existentes.
- Armado escrito a mano que no llega a mínimos o anclaje: no probado con script.
- El barrido de falsos negativos del proponente (`t7.ts`) es grueso.
