# CO — Comprobaciones y armado

Plan del 2026-11-15. El orden lo decidió el usuario el 2026-11-08: DN, luego LC y luego CO. Estado: **plan, con lo medido en los pilares del edificio objetivo (§3); CO-a…CO-l decididas por el usuario el 2026-11-15 como se recomendaban (§6).** **CO0 hecho el mismo día como la fase IG** (`imperfeccion.md`, en otra sesión; §4.5). **CO-a, resuelta el 2026-11-21:** Carlos Aguilar ha dado permiso para publicar aquí el código de Concreta (lo comunica el usuario), y el módulo de pilares ya está copiado (§8.2). **CO1 hecho el mismo día** (§8.3): comprobar y proponer el armado de los pilares, `fem comprobar` y `fem armar`; falta su parte de la app (CO6) y la sombra (CO7). **CO2 hecho el mismo día** (§8.5): comprobar y proponer el armado de las vigas (flexión, cortante, fisuración, flecha y torsión), en las mismas órdenes; sus decisiones CO2-a…CO2-h, por confirmar.

## 1. Qué se pide

- **Comprobar y armar** pilares, vigas, losas (flexión, cortante y punzonamiento) y zapatas con los esfuerzos de este motor.
- **Con los módulos de Concreta,** copiados a un commit fijo, citando el origen y sin importarlos (regla de independencia).
- **El extractor lee las combinaciones por `Consultas` y no da por hecha la superposición,** para no cerrar el paso al cálculo no lineal por combinación (despegue, barras sólo a tracción).
- **Lo ya fijado para la integración,** que el extractor tiene que cumplir:
  1. con el sismo del programa, las ternas pésimas de los pilares y el Wood–Armer pésimo de las franjas, sin recombinar nunca (VS-o, `viento-sismo.md` §9 y §13.4);
  2. los pares de signos pésimos de las vigas (cortante con torsión, flexión con cortante);
  3. β = 1 sobre los esfuerzos ya amplificados por γz (SO, `segundo-orden.md`), con la imperfección global hecha antes (SO-g);
  4. los esfuerzos de los dos extremos de cada tramo de pilar, en las caras (LV-d, RV-b);
  5. el Ecm del Código Estructural en vez del E de la EHE (CY1).

## 2. Cómo está hoy

### 2.1 En este repositorio

| Pieza | Lo que ya dan las consultas | Lo que falta |
|---|---|---|
| Pilares | `Consultas.pilar`: por tramo, los seis esfuerzos de la base y la cabeza del tramo flexible (en las caras), su longitud, su sección y su giro. `fem consultar pieza`: sólo cuatro extremos con concomitantes (N+, N−, My, Mz), pésimos con el sismo | Todas las combinaciones (§3); la tracción; el cortante |
| Vigas | `Consultas.vano`: por vano, My+, My−, Vz y T con sus seis esfuerzos (pésimos con el sismo), con los pares de la losa repartidos; `torsionEquilibrio` (C4-k) y `axilSinValor` | Las secciones de comprobación (caras de los apoyos, vano), los momentos de la ELS cuasipermanente en ellas y la flecha activa |
| Losas | Franjas: mx, my y mxy medios por estación y Wood–Armer por combinación (pésimo con el sismo); armadura base en kN·m/m y zonas de refuerzo (AB) | La armadura en barras (Ø y separación); el cortante de la franja (el corte lo calcula, pero no se guarda) |
| Punzonamiento | El enlace de la huella de cada pilar con la losa y lo que transmite (`FuerzasNodales`, cortes con `restricciones`) | Todo lo demás: VEd y los momentos que la losa pasa al pilar, la posición y el perímetro |
| Zapatas | `Consultas.reacciones` por objeto (cada nudo, una vez: A2-47) | La zapata como dato; las combinaciones GEO y ELU de cada pilar |
| Combinaciones | El generador, con ELU-PT, ELU-ACC, ELU-SIS, ELS-C, ELS-F, ELS-CP, GEO y GEO-SIS, ya amplificadas por γz (`Consultas.combinaciones`) | Los casos N de la imperfección global (el generador ya los admite: `tipo: "N"`, `derivadoDe`) |

El proyecto no tiene dónde guardar un armado en barras, ni los datos que sólo son de la comprobación: acero, recubrimientos, clase de exposición (`datos-obra.md` §3.7 los dejó para esta fase).

### 2.2 En Concreta (commit `6fdc7e7`, 2026-11-13)

| Módulo | Ficheros (líneas) | Entrada | Qué comprueba |
|---|---|---|---|
| Pilares | `rcColumns.ts` (1 542) | Un juego Nd ≥ 1 (compresión), \|MEdy\| (con h), \|MEdz\| (con b); L y β; el armado | Flexocompresión esviada (5.8.9) por compatibilidad de deformaciones, con excentricidad mínima, imperfección del pilar (Lk/400) y segundo orden local por curvatura nominal si λ > λlím; cuantías, separaciones y cercos. Rectangular y circular |
| Vigas | `rcBeams.ts` (770), `rcBeamsSection.ts` (446), `rcBeamsDetalle.ts` (282), `rcBeamMN.ts` (85) | Dos secciones, «vano» y «apoyo», cada una con \|Md\|, VEd, los momentos de ELS y su armado; rectangular | Flexión, cortante, fisuración, cuantías, separaciones, solapes; flecha por esbeltez o directa con fórmula de viga; M + N por fibras |
| Forjados | `rcSlabs.ts` (909), `rcTSection.ts` (96) | Un nervio en T o 1 m de maciza: Md de vano, de apoyo y VEd, con armado base y refuerzos | Flexión, cortante, fisuración, cuantías, anclajes |
| Punzonamiento | `punching.ts` (415), `punchingGeometria.ts` (88), `cruceta.ts` | VEd; posición interior, de borde o de esquina; β por posición (1,15 / 1,4 / 1,5) o dado a mano | vRd,c, vRd,max, vRd,cs con cercos, cuantía mínima |
| Zapatas | `isolatedFooting.ts` (1 364) | Un juego (N, Mx, My, H) y un γ global que saca el ELU del servicio o al revés; centrada, medianera o de esquina, con viga centradora analítica | Tensiones (trapecial, bitriangular), vuelco, deslizamiento, biela y tirante o flexión, cortante y punzonamiento |
| Comunes | `cuantiaMinima.ts`, `crackedDeflection.ts`, `types.ts`, `data/materials.ts`, `rebar.ts`, `factors.ts`, los tipos de `defaults.ts`, `units/format.ts`, `frame-core/sections.ts` | | |

Son unas 6 400 líneas de cálculo, con sus pruebas (`src/test/calc/*.test.ts`). Lo que importa para el plan:

- **Comprueban un armado dado; ninguno lo propone.** «Armar» es código nuevo (§4.4).
- **Un juego de esfuerzos por llamada,** en valor absoluto, sin M01/M02, sin torsión y sin el Mz de las vigas (H35).
- **El E.** `materials.ts` ya lleva el Ecm del Código Estructural (lo usa la fisuración). El de la EHE (8500·∛(fck + 8)) queda en `rcElasticModulusMPa` de `frame-core/sections.ts`, que usan la flecha directa de las vigas y `crackedDeflection`. El punto 5 de §1 se reduce a esa función.
- **γc = 1,5 y γs = 1,15 fijos** (`getConcrete`, `getFyd`, `factors.ts`), también en la situación sísmica.
- **Auditados en junio** (`AUDITORIA-MOTORES-FABLE.md`) y corregidos desde entonces: Kφ y λlím de los pilares, el cortante con cot θ = 2, β = 1,15 del pilar interior, el cortante de la zapata.
- **El precedente es `fem2d/checks.ts`:** recorre las combinaciones una a una, se queda con el peor aprovechamiento de cada fila y comprueba los pilares con β = 1 sobre esfuerzos amplificados. `fem2d` no se integra, pero su manera de llamar a los módulos es la que se propone aquí.
- **Concreta es un repositorio privado con licencia PolyForm Noncommercial, y éste es público.** Lo copiado hasta ahora (tema, tablas de norma, catálogo de perfiles) era poco; esto son sus motores de cálculo. Es la decisión CO-a.

## 3. Lo medido antes de empezar (`validacion/co/medir.ts`, `out_medir.txt`)

El edificio objetivo de losas de 7 plantas (80 pilares, 1 120 extremos de tramo), con viento y con el sismo del programa (ab = 0,16 g, μ = 2). Cada extremo se comprueba con `calcRCColumn` de Concreta, tal como está en su clon (importado por su ruta, sin copiarlo), y se arma con la primera disposición que cumple de una tabla de 16, de 4Ø12 a 16Ø25. Los esfuerzos se leen sólo por `Consultas`.

**Todas las combinaciones frente a los cuatro extremos de `fem consultar pieza`** (el ensayo de H31, ahora con esfuerzos reales):

| Combinaciones | Ternas por extremo | Los cuatro extremos no contienen la pésima | La subestiman más de un 5 % | Eligen un armado menor |
|---|---|---|---|---|
| ELU-PT (16) | 16 | 1 % | 0 % | 0 % |
| ELU-PT + ELU-SIS (80) | 144 | 64 % | 6 % (peor cociente, 0,745) | 8,1 % (η real hasta 1,53) |

- **Sin sismo, los cuatro extremos bastan** en este edificio. **Con sismo, no,** aunque las ternas ya lleven los signos pésimos: en uno de cada doce extremos sale un armado menor del necesario.
- **La tracción aparece:** con el sismo, 66 extremos tienen alguna terna con el pilar traccionado, y `calcRCColumn` no la admite (Nd ≥ 1).
- **413 de los 1 120 extremos no caben en la tabla con ese sismo:** los pilares del edificio objetivo no están dimensionados (A3-3). Los porcentajes de arriba son de los 707 que sí.

**El coste, como información:** 142 µs por llamada. Comprobar un armado dado con todas las combinaciones del edificio son 100 000 llamadas y 14 s (0,2 s por pilar); elegirlo de la tabla, del orden de un minuto. No cambia el modelo analítico, así que **en ecuaciones el coste de la fase es cero.**

## 4. Propuesta

### 4.1 Dónde vive y cómo se copia

- **`src/comprobaciones/`,** puro como el motor (sin React, DOM ni IO):
  - `concreta/`: las copias, con su manifiesto (commit, ruta de origen y sha256 de cada fichero) y sus pruebas;
  - `demandas/`: el extractor (§4.2);
  - `comprobar/`: un adaptador por módulo, que convierte demandas y armado en la entrada del módulo y se queda con el peor aprovechamiento de cada fila;
  - `armar/`: las tablas de armado y la propuesta (§4.4).
- **Las copias no se tocan a mano.** Las hace `scripts/copiar-concreta.ts` desde el clon, al commit fijado, y una prueba comprueba los sha256. Así, al integrarse, se borran y se apunta a los originales.
- **Lo que a un módulo le falta** va fuera, en el adaptador. Si no se puede, es un parche mínimo que aplica el script, listado en el manifiesto y pensado para subirlo a Concreta. Previstos:
  - `frame-core/sections.ts` no se copia: se sustituye por un fichero propio con `rcElasticModulusMPa` = el Ecm de `hormigon(fck)`;
  - γc y γs como entrada, sólo si se decide CO-e.

### 4.2 El contrato del extractor

1. **Sólo lee por `Consultas`.** Su unidad es la **demanda**: una sección de una pieza y una combinación, con sus juegos de seis esfuerzos (uno, o los pésimos si lleva el sismo). No ve nunca vectores por caso ni factores. `Consultas` gana los métodos que hagan falta (`demandasPilar`, `demandasVano`, `demandasPunzonamiento`, `demandasBase`); hoy los resuelven por superposición, y un cálculo no lineal por combinación cambiaría sólo eso. La prueba `src/pruebas/factores.test.ts`, que busca quien aplique un factor por su índice de caso, se extiende a `src/comprobaciones/`.
2. **Donde hay interacción, todas las combinaciones** (§3, H31): pilares, punzonamiento y zapatas. En las franjas bastan los extremos de cada mecanismo, con sus concomitantes o sus pésimos; en las vigas, no: cambiado en §8.44.
3. **Con el sismo del programa, lo que ya dan las consultas** (`ternasPesimas`, `esfuerzosPesimosViga`, `woodArmerPesimo`). El extractor no recombina.
4. **Pilares con β = 1 y la longitud del tramo** (CO-g), sobre las combinaciones amplificadas. Si el segundo orden está desactivado y alguna hipótesis es traslacional (γz > 1,10), la comprobación del pilar no es válida y se dice; nunca sale como «cumple».
5. **Los dos extremos de cada tramo, en las caras,** cada uno con su N, su \|My\| y su \|Mz\|. El módulo suma a los dos la excentricidad de segundo orden local, que es del lado seguro frente al momento equivalente 0,6·M02 + 0,4·M01. Afinarlo queda fuera (§9).
6. **Unidades, signos y ejes, en un solo sitio y con pruebas:** m a mm; N > 0 es tracción aquí y Nd > 0 compresión allí; My va con el canto h y Mz con b (`fisico.ts`: h según z local); un pilar girado y uno con punto fijo, en las pruebas.
7. **La ELS, sin descomponer por casos:** el momento cuasipermanente de la sección se pasa entero (`loadType: "custom"` con ψ₂ = 0, como hace `fem2d`).
8. **La flecha, del modelo:** la de la ELS cuasipermanente del motor por el factor de `crackedDeflection`, sobre el mismo E del cálculo (por eso el Ecm de §4.1).
9. **Lo que no se puede comprobar se dice** con una fila «pendiente» y su motivo, y cuenta como no cumplido en el resumen: sección no rectangular, torsión de equilibrio sin módulo, viga con axil relevante, posición de punzonamiento fuera de las tres del módulo.

### 4.3 Por elemento

**Pilares (CO1).**
- Por tramo y extremo, todas las combinaciones de ELU-PT y ELU-SIS; `calcRCColumn` con β = 1; el peor aprovechamiento de cada fila con su combinación.
- La tracción con flexión, con los primitivos de fibras del propio módulo (`calcNM`), como hace `fem2d` en las vigas.
- El cortante, con `calcRcShear` y la compresión concomitante.
- Un armado por tramo. Agrupar pilares y pasar esperas entre tramos queda fuera.

**Vigas (CO2).**
- Por vano, tres secciones: la cara de cada apoyo y el vano. En cada una, My+ y My− (el sismo puede invertir el momento en el apoyo), Vz con sus concomitantes y el momento cuasipermanente.
- Rectangulares de hormigón. El axil no entra (con diafragma rígido no tiene valor, `axilSinValor`).
- Torsión (CO-h): la de compatibilidad no se comprueba y se da su valor; la de equilibrio (`torsionEquilibrio`) no tiene módulo en Concreta.
- Flecha: activa y total, de la deformada del modelo (§4.2, punto 8).

**Losas, flexión y cortante (CO3).**
- La armadura base pasa a barras (Ø y separación por cara y dirección; por nervio en un reticular) y su momento resistente lo da `rcSlabs`. Con él, las zonas de refuerzo de AB siguen igual, y cada zona recibe su refuerzo en barras.
- Cuantías, separaciones y fisuración, con el Wood–Armer de la ELS cuasipermanente.
- Cortante: el Vz de los cortes de las franjas en las caras (hay que guardarlo y validarlo), contra VRd,c por metro o por nervio; en un reticular, también en el borde del ábaco.
- Vale igual para la losa de cimentación.

**Punzonamiento (CO4).**
- VEd y los momentos que la losa pasa al pilar salen del enlace de su huella, por combinación (CO-i), y β, de la fórmula general (CE A19 §6.4.3), con `betaMode: "custom"`. Manda el mayor β·VEd, no β máximo por VEd máximo.
- La posición (interior, borde, esquina) sale de la geometría. El módulo sólo conoce esas tres con el pilar enrasado: un hueco cerca o un pilar retranqueado quedan «pendiente» hasta medir cuántos son.
- En un reticular, el perímetro dentro del ábaco y el cortante de los nervios a su salida.
- En la losa de cimentación, con la reacción del terreno.

**Zapatas (CO5).**
- La zapata es un dato del proyecto fuera del modelo (CO-j): el cálculo sigue con la base empotrada.
- Por pilar, las reacciones de cada combinación GEO (tensiones, vuelco, deslizamiento) y ELU (armado), llevadas a la base de la zapata. Dos llamadas al módulo por combinación, cada una con sus filas; cuáles dependen de qué juego se fija con un caso a mano al empezar el tramo.
- Centrada, medianera y de esquina, con la viga centradora analítica del módulo.

### 4.4 El armado: dónde se guarda y cómo se propone

- **En `armado` del `proyecto.json`,** fuera de la huella, como la armadura base de AB: cambiarlo no recalcula. Por pilar y tramo, por viga y vano, por losa (base y refuerzos) y por zapata. Los datos comunes (acero, recubrimientos, clase de exposición, φef), en `obra`.
- **Proponer es elegir de una tabla:** disposiciones ordenadas por cuantía, y la primera con la que el módulo da todo por cumplido con todas las demandas. El juez es el módulo, no una fórmula aparte. Determinista, y el ingeniero lo cambia y vuelve a comprobar al momento.
- **Las tablas,** propias y editables más adelante; al principio, una por tipo de pieza.

### 4.5 CO0, la imperfección global (SO-g): hecha como la fase IG

Hecha el 2026-11-15 en otra sesión (`imperfeccion.md`, compilador IG1), con otro diseño que el que se proponía aquí: en vez de una puntual por planta, un **caso derivado en el motor** que pone en cada nudo θ·P de las fuerzas nodales equivalentes de su caso de origen (H_i = θ·(N_b − N_a) nudo a nudo, un lado derecho más). θ = θ₀·α_h·α_m; de cada caso G, Q o S salen `IMP-X(<caso>)` e `IMP-Y(<caso>)`; activada por defecto (CO-f), con `acciones.imperfeccion`; las nocionales llevan su γz. Para CO1 no hace falta nada más: llegan al extractor como un caso más de las combinaciones. Sus decisiones IG-a…IG-h están por confirmar.

### 4.6 CLI, app e informe

- `fem comprobar <proyecto> [pieza]` y `fem armar <proyecto> [--escribir]` (sólo propone, como `fem alinear`), también en el MCP.
- En la app, Resultados · Comprobación: por tipo de pieza, una tabla con el aprovechamiento, la fila que manda y su combinación, y la ficha de la pieza con las filas del módulo. Proponer, editar y comprobar, sin recalcular.
- El informe de `fem revisar`, con una sección de comprobaciones.
- Sin planos de armado ni PDF por pieza (A6, §9).

## 5. Coste

- **Ecuaciones:** CO0 no cambia el modelo (son lados de más); lo demás no toca el cálculo.
- **Memoria:** los casos N de CO0 (§4.5).
- **Tiempo, como información:** §3. Las comprobaciones van en el worker, por pieza y con avance. Un núcleo rápido de `rcColumns` sin filas ni textos (H36) sólo si el minuto de armar el edificio objetivo molesta.

## 6. Decisiones del usuario

**Decididas el 2026-11-15, todas como se recomendaban** («vale, me parece bien»). CO-a queda así: no se copia nada hasta que wh0am1 diga si su código se puede publicar en este repositorio; mientras, se hace lo que no depende de las copias (las demandas en `Consultas`, el armado en el proyecto y los adaptadores contra el clon por su ruta, como `validacion/co/medir.ts`).

**CO-a, resuelta el 2026-11-21.** Carlos Aguilar ha dado permiso (lo comunica el usuario) para publicar en este repositorio los módulos de Concreta. Las copias van en `src/comprobaciones/concreta/`, con la licencia de Concreta (PolyForm Noncommercial 1.0.0) y su «Required Notice» en el manifiesto, en su `LEEME.md` y en `NOTICE`; la regla de oro 6 del `CLAUDE.md` lo admite sólo para esas copias. El resto del repositorio sigue como estaba.

Lo que se proponía:

- **CO-a, publicar el código de Concreta.** Concreta es privado (PolyForm Noncommercial) y este repositorio es público, y además despliega la app en GitHub Pages. Copiar aquí sus motores los publica. Recomendado: **confirmarlo con wh0am1 antes de copiar nada.** Si es que sí, se copian con su licencia en `NOTICE` y la regla de oro 6 lo admite expresamente. Si es que no, las copias no se versionan (las trae el script del clon, con el manifiesto de sha256 sí versionado, como las muestras de DWG) y ni el CI ni Pages llevan las comprobaciones; o este repositorio pasa a privado. CO0 y el extractor no dependen de esto.
- **CO-b, el alcance.** Recomendado: **hormigón** (pilares, vigas rectangulares, losas macizas y reticulares, losa de cimentación, punzonamiento y zapatas aisladas). Fuera, para después: acero (pilares, vigas y barras; Concreta tiene `steelBeams` y `steelColumns`), muros y pantallas (Concreta no tiene módulo), viguetas del unidireccional, encepados y zapatas combinadas o corridas.
- **CO-c, comprobar y proponer.** Recomendado: **las dos cosas en cada tramo,** primero comprobar un armado dado y luego proponerlo de una tabla. La alternativa es una primera pasada sólo de comprobación.
- **CO-d, las copias, sin tocar.** Recomendado: **por script, con manifiesto y parches mínimos listados** (§4.1), al commit `6fdc7e7`. La alternativa, adaptarlas libremente aquí, complica la integración. **Re-fijado el 2026-12-21 en `ab59423` (release 261209.0);** el detalle, en el «Estado» de `CLAUDE.md`.
- **CO-e, γc y γs en la situación sísmica.** Recomendado: **1,5 y 1,15 en todas las situaciones al principio** (del lado seguro y sin parche). Los de la situación accidental (RES-13: 1,3 y 1,0), más adelante, como parche para subir a Concreta. **Hecho en los pilares el 2026-12-22 (§8.53).**
- **CO-f, la imperfección global.** Recomendado: **como casos N del programa, activada por defecto** (§4.5), antes de CO1, como pidió SO-g.
- **CO-g, la longitud del pilar.** Recomendado: **la libre entre caras con β = 1** (la altura libre entre coacciones, que es donde están los esfuerzos). La alternativa, de cota a cota, es del lado seguro: un 10 % más de longitud y un 20 % más de excentricidad de segundo orden local.
- **CO-h, la torsión de las vigas.** Recomendado: la de compatibilidad (con la rigidez ×0,1 de D4), **sin comprobar, con su valor y la condición de armadura mínima** (CE A19 §6.3.1(2)); la de equilibrio, **con una comprobación propia** (CE A19 §6.3, código nuevo con su oráculo a mano) al final de CO2. Hasta entonces, «pendiente».
- **CO-i, el punzonamiento.** Recomendado: **VEd y los momentos, de lo que la losa transmite al pilar por su huella,** y β general por combinación. La alternativa (la diferencia de axiles del pilar con β por posición) cuenta como punzonamiento lo que llega por las vigas. Se miden las dos en los ejemplos.
- **CO-j, las zapatas.** Recomendado: **como datos fuera del modelo** (`zapatas`, con el terreno en `obra`), el cálculo con la base empotrada, y las tres posiciones del módulo con su viga centradora analítica. Proponer dimensiones (B, L, h) por la tensión admisible.
- **CO-k, la flecha.** Recomendado: **la de las vigas, del modelo por el factor de sección fisurada;** la de las losas fisuradas, fuera de esta fase (hoy se da la elástica).
- **CO-l, la sombra.** Armado contra armado con CYPECAD en el ejemplo 11 y la vivienda. **Hace falta del usuario:** los listados de armado de pilares, vigas, losas, punzonamiento y zapatas de esos modelos (el ejemplo 11, con zapatas).

## 7. Criterios y oráculos

| Tramo | Criterios |
|---|---|
| **CO0** | 1. en un edificio de cortante, las fuerzas y los esfuerzos de la imperfección a 1e-10 de la fórmula a mano; 2. equilibrio a 1e-9; 3. sin `imperfeccion`, los mismos bits; 4. el coste en memoria, medido |
| **Copias** | 5. los sha256 del manifiesto; 6. las pruebas de Concreta de cada módulo pasan aquí sin cambios |
| **Extractor** | 7. el aprovechamiento de cada fila es el máximo de llamar al módulo con entradas escritas a mano, combinación a combinación (identidad); 8. metamórficas: girar el edificio 90° da lo mismo, y un pilar girado cambia My por Mz; 9. con el sismo nunca sale menos que sin él; 10. nadie aplica factores fuera de `Consultas` |
| **Módulos** | 11. un oráculo que no es de Concreta por módulo: un integrador independiente de la sección (Python) para la flexocompresión y la flexión; ejemplos publicados del EC2 para cortante y punzonamiento; un caso a mano de zapata por tipo de distribución |
| **Armar** | 12. el armado propuesto cumple todo y el anterior de la tabla no; 13. determinista y sin cambiar la huella |
| **Todo** | 14. referencia congelada de las comprobaciones de tres modelos; 15. en la app, lo de Node (banco de Chrome) |
| **Sombra** | 16. cuantías frente a CYPECAD, con el criterio que se fije al ver sus listados |

## 8. Tramos

| Tramo | Qué | Depende de |
|---|---|---|
| **CO0** | La imperfección global (**hecha como IG**, §4.5) | CO-f |
| **CO1** | Las demandas en `Consultas`, el armado en el proyecto, las copias, y los pilares: comprobar y proponer; `fem comprobar` | CO0; CO-a, CO-d, CO-g |
| **CO2** | Vigas: flexión, cortante, fisuración, flecha y torsión | CO1; CO-h, CO-k |
| **CO3** | Losas: armadura en barras, flexión y cortante por franjas | CO1 |
| **CO4** | Punzonamiento | CO3; CO-i |
| **CO5** | Zapatas | CO1; CO-j |
| **CO6** | La app, el informe y la skill | CO1–CO5 |
| **CO7** | La sombra con CYPECAD | CO-l |

Lo propio de CO0 y de CO1 (demandas, datos del armado) no necesita las copias y puede empezar sin CO-a.

### 8.1 CO1, lo hecho sin las copias (2026-11-15)

- **`src/comprobaciones/demandas/pilares.ts`** (`demandasPilar`): por tramo y extremo del tramo flexible, una demanda por combinación de ELU-PT, ELU-ACC y ELU-SIS (las del generador, amplificadas por γz, con la imperfección de IG como un caso más) o, con el sismo, las ternas de sus signos pésimos; la sección, el material, el giro, la longitud de cota a cota y la libre entre caras (CO-g); y `betaUno`, falso con el aviso `comprobacion/beta-no-vale` si el segundo orden está desactivado y la estructura es traslacional. Sólo usa la API de `Consultas`, sin tocar `consultas.ts`.
- **`src/comprobaciones/comprobar/entradaPilar.ts`** (`entradaPilar`): de una demanda a los campos de `RCColumnInputs` (mm, Nd > 0 comprime, MEdy = \|My\| con el canto h, MEdz = \|Mz\|, β = 1 con la longitud libre); la tracción (N > −1 kN) y lo que no es hormigón rectangular o circular, aparte.
- **Pruebas** (`pilares.test.ts`, en el edificio de SO): cada demanda es la superposición escrita aparte; con el sismo, las de `ternasPesimas`, nunca con menos momento que el signo dominante; con los pilares girados 90°, My pasa a Mz y MEdy a MEdz; la longitud libre, 3 − 0,5 m (RV-b); `betaUno` con el segundo orden desactivado, traslacional o no. La prueba de los factores (`src/pruebas/factores.test.ts`) ya vigila `src/comprobaciones/`.
- **Falta de CO1:** el armado en el proyecto, el adaptador que llama al módulo (con las copias o, mientras CO-a no se decida, contra el clon por su ruta en `validacion/`), la flexotracción, el cortante, la propuesta de una tabla y `fem comprobar`.

### 8.2 CO1, las copias y comprobar un pilar (2026-11-21)

- **`scripts/copiar-concreta.ts`** (`bun run concreta:copiar`, `concreta:verificar`): lee de los objetos de git del clon, en el commit fijado `6fdc7e7`, las entradas de cada tramo y todo lo que importan con rutas relativas, y lo deja en `src/comprobaciones/concreta/` con la estructura de carpetas de Concreta, byte a byte. Escribe `manifiesto.json` (origen, destino y sha256 de cada fichero; los parches, listados: ninguno todavía) y borra lo que sobre. No depende de en qué rama esté el clon.
- **Copiado, para los pilares:** `rcColumns.ts` y lo que importa (`calculations/types.ts`, `data/defaults.ts`, `materials.ts`, `rebar.ts`, `anchorBars.ts`, `micropileLookups.ts` y `lib/units/`), con sus dos ficheros de pruebas: 13 ficheros.
- **Criterios 5 y 6:** `src/comprobaciones/copias.test.ts` comprueba los sha256 y que no sobre ni falte nada; las 150 pruebas de Concreta del módulo pasan aquí sin cambios.
- **`src/comprobaciones/comprobar/pilares.ts`** (`comprobarTramo`, `comprobarPilar`, `ArmadoPilar`): con un armado dado, llama a `calcRCColumn` demanda a demanda y guarda de cada fila la peor, con su combinación y su extremo. El veredicto de una fila es su `status`: el módulo da NaN a las informativas (las condiciones 5.38) y NaN o infinito a las que fallan sin cociente. Lo que no se comprueba va a `pendientes` y el tramo no cumple: la tracción, lo que no es hormigón rectangular o circular, una entrada que el módulo rechaza, β = 1 sin el segundo orden y un tramo sin demandas.
- **Pruebas** (`comprobar/pilares.test.ts`, criterios 7 a 9): cada fila es el máximo de llamar al módulo con las entradas escritas a mano; con los pilares girados 90° y las caras del armado cambiadas, lo de `nm-y` pasa a `nm-z`; con el sismo, ninguna fila baja.
- **Lo que faltaba de CO1,** en §8.3.

### 8.3 CO1, el resto: cortante, flexotracción, proponer, el proyecto y la CLI (2026-11-21)

**Las copias, con dos cosas que no son «tal cual»** (las dos, en `manifiesto.json`):

- **CO1-1, las importaciones con su extensión.** Concreta importa sin extensión (`'./types'`) y Node, que es el que usan las pruebas de la CLI y la extensión de Claude Desktop, la exige. El script añade `.ts` a las importaciones relativas; es lo único que cambia en una copia. El manifiesto guarda el sha256 del fichero de Concreta (`sha256Origen`), y `verificar` y `copias.test.ts` comprueban que quitando esas extensiones sale ese original.
- **La sustitución prevista en §4.1:** `lib/frame-core/sections.ts` no se copia; en su sitio va un fichero propio con `rcElasticModulusMPa` = el Ecm de `hormigon(fck)` (CY-a). Con él pasan sin cambios las pruebas de Concreta de vigas y de flecha fisurada, que componen sus esperados con esa función.
- **Copiado además el módulo de vigas** (`rcBeams.ts`, `rcBeamMN.ts`, `rcBeamsDetalle.ts` y lo que importan, con sus pruebas): `calcRcShear` vive en él y lo necesita el cortante de los pilares. Son ya las copias de CO2. En total, 26 ficheros y 351 pruebas de Concreta que pasan aquí.

**Comprobar** (`comprobar/pilares.ts`):

- **Cortante, sólo en rectangular:** como lo hace Concreta en sus pórticos (`fem2d/checks.ts`). En cada dirección, `calcRcShear` con la cara traccionada de esa flexión, las dos ramas del cerco y σcp con su signo, del axil de la misma demanda; VRd = máx(VRd,c; mín(VRd,s; VRd,máx)) (§6.2.1(4)). Filas `cortante-z`, `biela-z`, `cortante-y`, `biela-y` y, con cortante en las dos direcciones, `cortante-esviado`: la interacción cuadrática de los dos aprovechamientos, √((VEdy/VRdy)² + (VEdz/VRdz)²) ≤ 1 (**CO1-c, decisión del usuario del 2026-12-21**, que sustituye a CO1-a, la suma, confirmada el 2026-11-21: el CE no da interacción para el cortante esviado de un pilar rectangular, y la suma resultó demasiado del lado seguro al evaluar un edificio existente). La parte del cortante de las filas del torsor (`torsion-hormigon`, `torsion-biela` y `torsion-cercos`) combina las dos direcciones igual. Lo que cambia en las referencias, en `validacion/cq/out_cambiosComprobaciones.txt`: ningún veredicto; en el edificio cargado con sismo, cercos propuestos más separados en 13 tramos. La medida de §8.4 es de la suma.
- **Cortante de un pilar circular** (CO1-b, desde §8.4): por el cuadrado inscrito, provisional y del lado seguro. Antes, pendiente: ningún pilar circular salía como «cumple». Desde el 2026-12-17, con las definiciones del CE aplicadas al círculo (§8.42).
- **Flexotracción** (y la compresión de menos de 1 kN, que el módulo rechaza): la demanda de primer orden, sin excentricidad mínima ni pandeo, contra la envolvente N–M del armado que da el propio módulo (`buildColumnInteraction`), en su rama de tracción. Entre dos puntos de la envolvente se interpola en línea recta (queda por dentro). En rectangular, los dos planos se suman (**CO1-c:** el exponente 1 de 5.8.9 con poco axil). Filas `traccion` (N ≤ As·fyd) y `flexotraccion`. Un pilar que sólo tracciona lleva además las reglas de armado del módulo, de una llamada con la compresión mínima. En circular, la envolvente es la de la orientación del anillo más desfavorable con 1 kN de compresión, no con el axil de tracción (CO1-2; con 6 barras o más la diferencia entre orientaciones es pequeña).
- **CO1-3, el veredicto es el `status` de la fila.** El módulo da NaN a sus filas informativas (las condiciones 5.38) y NaN o infinito a las que fallan sin cociente (la sección aplastada).

**El armado como dato** (`armado.ts`, `agente/armaduraBase.ts`, `agente/obra.ts`):

- `armado.pilares.<pilar>.<planta de la cabeza del tramo>` = `{ esquinas, caraB, caraH, anillo, cercos }`, en mm; fuera de la huella. Sigue a sus pilares y a sus plantas al renombrarlos, borrarlos o renumerarlos, y se valida (`armado/pilar`, `armado/planta`, `armado/barras`).
- `obra.armado` = `{ fyk, recubrimiento, phiEf }`, por defecto 500 MPa, 30 mm hasta el cerco y 2 (**CO1-d, confirmada por el usuario el 2026-11-21** como valor por defecto, con el aviso de §8.4: el recubrimiento depende de la clase de exposición, que no se pregunta todavía).

**Proponer** (`armar/pilares.ts`):

- **La tabla (CO1-e, confirmada por el usuario el 2026-11-21, con las reglas de obra de §8.4):** esquinas e intermedias del mismo diámetro (12, 16, 20 o 25), de 0 a 3 intermedias por cara en cada dirección (64 armados; en circular, de 6 a 16 barras), de menos a más acero. Cercos Ø6 (Ø8 con barras de 25) a 0,6·mín(15·Ø, lado menor, 300 mm), al centímetro por abajo, en todo el tramo: cumple también la zona densificada junto a los nudos. Si sólo falla el cortante, se prueban cercos más gruesos y más juntos antes de pasar a más barras.
- El primero sin ninguna fila que falle, con todas las demandas del tramo. Para ir rápido, cada armado se prueba primero con la demanda que tumbó al anterior, y la comprobación se corta en la primera fila que falla; el elegido se comprueba entero.
- Tramo a tramo y pilar a pilar; desde §8.4, con las reglas de obra (continuidad en altura y agrupar) detrás.

**CLI y MCP:** `fem comprobar <proyecto> [pilar…]` y `fem armar <proyecto> [pilar…] [--escribir]` (`src/comprobaciones/pilares.ts`), también como herramientas del servidor MCP, y su apartado en la skill.

**Criterios:**

| Criterio | Resultado |
|---|---|
| 5. sha256 del manifiesto | Pasa (`copias.test.ts`) |
| 6. las pruebas de Concreta, sin cambios | Pasa: 351 pruebas de los módulos de pilares y vigas |
| 7. identidad con las llamadas a mano | Pasa (`comprobar/pilares.test.ts`); el cortante, con las fórmulas del CE escritas aparte, a 1e-9 |
| 8. girar 90° | Pasa para el pilar girado con el armado de las caras cambiado; girar el edificio entero, sin probar |
| 9. con el sismo, nunca menos | Pasa |
| 10. nadie aplica factores | Pasa (`src/pruebas/factores.test.ts`) |
| 11. oráculo que no es de Concreta | Pasa: `validacion/co/oraculo_seccion.py` (Python sin dependencias, Simpson, áreas y fcd sin redondear) en 7 secciones. El MRd del módulo, a ≤ 0,61 % en rectangular y ≤ 0,37 % en circular; NRd,máx, a ≤ 0,18 %; la flexotracción con el MRd del oráculo da entre 0,99 y 1,04. Limitar el acero al 1 % (pivote A) no cambia el MRd en más de un 1 % |
| 12. el propuesto cumple y el anterior no | Pasa (`armar/pilares.test.ts`) |
| 13. determinista y sin cambiar la huella | Pasa |
| 14. referencia congelada | Pasa: `congelado-co1.test.ts`, tres modelos (pórticos con viento, pórticos cargados con sismo y la vivienda) |
| 15. en la app, lo de Node | Sin hacer: es de CO6 |

**Medido en la vivienda:** 36 tramos de 23 pilares, 32 combinaciones; `fem armar` tarda 0,3 s (2 255 llamadas al módulo) y propone 4Ø12 con cØ6/100 en 32 tramos y 6Ø12 en 4. No se ha comparado todavía con el armado de CYPECAD (CO7).

**Pendiente de CO1:** medir `fem armar` en el edificio objetivo con sismo; el cortante del pilar circular (CO1-b); la clase de exposición (CO1-d); el giro del edificio entero (criterio 8). Los tres primeros, en §8.4.

### 8.4 CO1-a, b, d y e, decididas (2026-11-21)

El usuario aceptó las recomendaciones de Claude: CO1-a y CO1-d como estaban, con su medida y su aviso; CO1-b por una sección provisional del lado seguro; CO1-e con dos reglas de obra.

- **CO1-b, el cortante del pilar circular** (`filasCortanteCircular`, `comprobar/pilares.ts`): provisional, hasta que el usuario dé la sección equivalente definitiva. La sección es isótropa, así que se comprueba el cortante resultante (filas `cortante` y `biela`, sin suma de direcciones), en el cuadrado inscrito (lado D/√2) y con todo lo que da menos capacidad: d desde la cara del cuadrado, la cuarta parte de las barras del anillo a tracción, las dos ramas del cerco por π/4 y σcp con el área del círculo si comprime y la del cuadrado si tracciona. Prueba: las fórmulas del CE escritas aparte a 1e-9, y siempre por debajo del cuadrado circunscrito con su armado. Los pilares circulares ya pueden cumplir y recibir propuesta. **Sustituido el 2026-12-17** por las definiciones del CE (§8.42).
- **CO1-d, el aviso `comprobacion/recubrimiento-por-defecto`** de `fem comprobar` y `fem armar` cuando `obra.armado.recubrimiento` no está escrito. La skill pide preguntarlo al ingeniero.
- **CO1-e, las reglas de obra** (`reglasObra` en `pilares.ts`, `subirTramo` y `domina` en `armar/pilares.ts`), sólo en lo propuesto y por defecto (`reglasObra: false`, lo de antes): un armado «domina» a otro si es de la misma forma y no tiene menos barras, ni de menor diámetro, ni cercos más finos o más separados.
  - **continuidad en altura:** un tramo domina al de encima (el del mismo pilar que arranca de su cabeza);
  - **agrupar:** en cada planta y sección, lo propuesto con ≥ 80 % del área del mayor (`AGRUPAR_AREA`) y que él cubre en barras y diámetro lleva el suyo.

  Se repiten hasta que nada cambia. Sólo suben, y cada armado subido se comprueba entero (el primero de la tabla que domina a los dos y cumple, con los cercos más fuertes de los dos). Cada tramo subido lleva `ajuste` (`continuidad` o `agrupado`). Prueba: `armar/reglasObra.test.ts`.
- **La referencia congelada,** regenerada a sabiendas (`validacion/co/out_cambiosObra.txt`): los pórticos con viento no cambian; los cargados con sismo, 4 de 27 tramos agrupados (+6,5 % de acero); la vivienda, 2 de 36 por continuidad (+2,6 %).

**Medido en el edificio objetivo de losas de 7 plantas, con viento y sismo** (`validacion/co/esviado.ts`, `out_esviado.txt`):

- **`fem armar`:** 560 tramos en 38 s sin las reglas de obra (79 756 llamadas al módulo) y 48 s con ellas (142 tramos subidos). 302 tramos no tienen propuesta: la sección no basta con ningún armado de la tabla, porque sus pilares no están dimensionados para el sismo (como ya decía el axil reducido de A3-3).
- **CO1-a:** de los 258 tramos con propuesta, todos tienen cortante en las dos direcciones a la vez. La suma sube las barras en 5 y los cercos en 58 (sobre todo de Ø6 a Ø8, o la separación de 180 a 100): un 24 % de los tramos. Frente al peor de los dos, la suma pesa en el armado transversal y casi nada en el longitudinal. **Decidido por el usuario el 2026-11-21, con esta medida:** la suma se queda.

### 8.5 CO2, las vigas (2026-11-21)

Hecho en otra sesión que la de §8.4, a la vez. Pasan los criterios 5 a 14 en lo de las vigas; falta su parte de la app (CO6) y la sombra (CO7). Las decisiones CO2-a…CO2-h, de Claude, **por confirmar por el usuario** (abajo).

**Las demandas** (`demandas/vigas.ts`, `demandasViga`):

- **`Consultas.vanoZonas(id, i, factores, fracciones)`,** lo único que cambia en `consultas.ts`: los extremos de `vano` (My, Vz y T, con sus esfuerzos partidos) en cada zona de un vano partido por unas fracciones de su longitud. `vano` es ahora `vanoZonas` sin partir, con el diagrama de la combinación hecho una vez por tramo (antes, una por tramo y otra por cada extremo): los mismos bits.
- **Tres zonas por vano (CO2-a):** el cuarto de la luz junto a cada apoyo (`inicio` y `fin`, en el sentido de la viga) y el `centro`. De cada una, en ELU, el mayor My (tracciona abajo), el menor (arriba), el mayor |Vz| y el mayor |T|, con su combinación, su estación y sus seis esfuerzos (los concomitantes o, con el sismo, los de `esfuerzosPesimosViga`); y en la ELS cuasipermanente, el mayor y el menor My.
- **La flecha elástica relativa** del vano en 21 muestras, en cada combinación de la ELS cuasipermanente y de la característica y con el caso del peso propio solo (si no lleva cargas del usuario): respecto a la cuerda entre las caras o, en un voladizo, respecto a su apoyo, con el doble del vuelo como luz (DB SE 4.3.3.1(4)). Con ella, el mayor |My| del vano en cada combinación, que es lo que fisura la sección.
- En una viga basta la envolvente de cada mecanismo: no se guardan todas las combinaciones. **Cambiado en §8.44:** no basta donde se juntan varios esfuerzos.

**Comprobar** (`comprobar/vigas.ts`, `comprobarVano`): una llamada a `calcRCBeam` por zona, con su sección «vano» (tracción abajo: la armadura inferior con el mayor My de la zona) y su sección «apoyo» (tracción arriba: la superior de esa zona con el menor My). El momento cuasipermanente va entero (`loadType: "custom"`, ψ₂ = 0) y la flecha del módulo no se pide (L = 0).

- **Filas `<zona>/inf-…` y `<zona>/sup-…`** (flexión, cuantía mínima, separación de barras, fisuración): sólo si esa cara tracciona en alguna combinación (CO2-g); si no, sólo que sus barras quepan.
- **Filas `<zona>/shear`, `shear-max`, `rho-w-min`, `stirrup-…`:** de la sección cuya cara tracciona donde el cortante es mayor (fija el canto útil).
- **`<zona>/as-max`,** una vez por zona.
- **Cada fila lleva `grupo`:** la armadura que hay que aumentar si falla (`inferior`, `superior`, `superiorInicio`, `superiorFin`, `cercos`, `cercosInicio`, `cercosFin`, `piel`) o `seccion` si no hay armado que la arregle (la biela, la cuantía máxima).
- **La flecha (CO-k, CO2-c),** del vano entero: `flecha-total` = k_dif·δ_cp ≤ L/300 y `flecha-activa` = k_dif·δ_cp + k_inst·(δ_c − δ_cp) − k_pp·δ_pp ≤ L/400 (`obra.armado.flechaActiva`: 300, 400 o 500). Los factores son los de `crackedDeflectionFactor` del módulo: k_dif, con la fluencia φef y el mayor momento cuasipermanente; k_inst, sin fluencia y con el mayor característico; k_pp, sin fluencia y con el del peso propio (lo que ya se había deformado al levantar la tabiquería: sólo su flecha instantánea). La armadura, la inferior o, en un voladizo, la superior de su apoyo.
- **La torsión (CO-h),** en `comprobar/torsion.ts`, código propio (Concreta no tiene módulo): sección hueca eficaz del CE A19 §6.3.2 con cot θ = 2. La de equilibrio (`torsionEquilibrio`, C4-k) da cinco filas por zona: `torsion-biela` (TEd/TRd,máx + VEd/VRd,máx ≤ 1), `torsion-cercos` (por rama exterior, lo del cortante más lo del torsor), `torsion-longitudinal` (CO2-f), `torsion-separacion` (u/8) y `torsion-barras` (350 mm en el perímetro: pide barras de `piel` desde unos 45 cm de canto). Se evalúan en el extremo del torsor y en el del cortante, cada uno con lo que le acompaña. La de compatibilidad no se comprueba: una fila informativa `torsion-compatibilidad` con su valor y la condición (6.31), desde el 5 % del torsor de fisuración.
- **La flexión con tracción** (el axil de la viga tiene valor y tracciona): fila `…-flexotraccion`, con el M–N del módulo (`beamMNCapacity`).
- **Un vano sin tramo flexible** (entero en las zonas rígidas de sus apoyos: dos pilares muy juntos) no se comprueba ni se lista, con el aviso `comprobacion/vano-rigido`.
- **Pendientes** (el vano no cumple): lo que no es hormigón rectangular; la compresión de más de 0,1·fcd·Ac y la flexión lateral (CO2-h); sin combinaciones de ELS, la fisuración y la flecha; una viga sin apoyos, su flecha; una entrada que el módulo rechaza.

**El armado como dato** (`armado.ts`, `agente/armaduraBase.ts`, `agente/obra.ts`):

- `armado.vigas.<viga>` = la lista de sus vanos, en su orden (`null`, el que no lo tiene). Cada vano: `inferior` y `superior` corridas, `superiorInicio` y `superiorFin` (el total de la cara superior en ese cuarto, no un refuerzo que se suma), `cercos` (con `ramas`), `cercosInicio`, `cercosFin` y `piel`. Fuera de la huella; sigue a sus vigas al renombrarlas, borrarlas o renumerarlas, y se valida (`armado/viga`, `armado/barras`; `armado/vano` si sobran vanos).
- **Una cara, un diámetro (CO2-b):** el módulo toma n barras de un diámetro por cara. Desde §8.57 (CO2-m), un refuerzo de otro diámetro se suma a las corridas.
- `obra.armado` gana `exposicion` (`XC1`…`XC4`; por defecto `XC2`, wmáx = 0,3 mm; CO2-d) y `flechaActiva` (400). Mientras no estén escritos, `fem comprobar` y `fem armar` dan el aviso `comprobacion/vigas-por-defecto`, como el del recubrimiento de los pilares (CO1-d).

**Proponer** (`armar/vigas.ts`, `proponerVano`): cada armadura del vano tiene su tabla. Se empieza por la primera de cada una; la primera fila que falla dice qué armadura sube un puesto, hasta que no falla ninguna; al final se intenta bajar cada una un puesto. Lo propuesto cumple, y con cualquiera de sus armaduras un puesto más abajo, no.

- **Las tablas (CO2-e):** barras de una cara, de 2 a 12 del mismo diámetro (12, 16, 20 o 25) que quepan con 25 mm libres, de menos a más acero; cercos Ø6, Ø8 o Ø10 a 300…60 mm, primero los de 2 ramas y luego los de 3, 4 y 6 (las que caben a 60 mm); piel, de 0 a 5Ø12 por cara. Lo de los apoyos no baja de lo corrido.
- No iguala vanos ni vigas, ni da longitudes ni anclajes de los refuerzos (§9).

**CLI, MCP y skill:** `fem comprobar` y `fem armar` dan las dos listas (`pilares` y `vigas`), con `resumen.pilares` y `resumen.vigas` (antes, `resumen` era el de los pilares) y `sinListar` (antes `omitidos`, que chocaba con el de los diagnósticos); las piezas dadas pueden ser pilares o vigas, y `--tipo pilares|vigas` deja un tipo. `--escribir` guarda también `armado.vigas`. En el MCP, `piezas` (y `pilares`, el nombre de antes) y `tipo`.

**Criterios:**

| Criterio | Resultado |
|---|---|
| 6. las pruebas de Concreta, sin cambios | Pasa (las del módulo de vigas ya estaban copiadas en CO1) |
| 7. identidad con las llamadas a mano | Pasa (`comprobar/vigas.test.ts`): cada fila, la de `calcRCBeam` con la entrada escrita campo a campo; el cortante, además, con las fórmulas del CE escritas aparte, a 1e-9; la flecha, con `crackedDeflectionFactor` llamado a mano |
| 8. girar 90° | Pasa: el pórtico girado da las mismas filas a 1e-7 |
| 9. con el sismo, nunca menos | Pasa, en las demandas y en las filas |
| 10. nadie aplica factores | Pasa (`src/pruebas/factores.test.ts`) |
| 11. oráculo que no es de Concreta | Pasa: `validacion/co/oraculo_viga.py` en 6 secciones (MRd con el integrador de la sección, a ≤ 1 %; VRd,s y VRd,máx con las fórmulas del CE, a ≤ 0,3 %; wk, a ≤ 1,5 %). La torsión, contra un caso hecho a mano (`comprobar/torsion.test.ts`). La flecha elástica, contra la fórmula de la biapoyada con la deformación por cortante, a 1e-9, y la del voladizo con el giro de su apoyo (`demandas/vigas.test.ts`) |
| 12. el propuesto cumple y un puesto menos no | Pasa (`armar/vigas.test.ts`), armadura a armadura |
| 13. determinista y sin cambiar la huella | Pasa |
| 14. referencia congelada | Pasa: `congelado-co2.test.ts` (`validacion/co/congelarVigas.ts`), tres modelos: pórticos con viento, pórticos cargados con sismo y la vivienda |
| 15. en la app, lo de Node | Sin hacer: es de CO6 |

**Hallazgos:**

- **CO2-1, el módulo limita la deformación del acero al 10 ‰** (el pivote A; `getEpsUd`). El CE admite también la rama horizontal sin límite (A19 §3.2.7(2)b). Con el mismo límite, el integrador independiente da su MRd a ≤ 1 %; sin él, la sección resiste hasta un 3,7 % más en las poco armadas (cuando la armadura «comprimida» queda por debajo de la fibra neutra). El módulo queda del lado seguro.
- **CO2-2, una viga plana pide cercos de más de dos ramas.** En una de 30 × 30, la separación transversal entre ramas (224 mm con dos) pasa de 0,75·d = 190 mm (§9.2.2(8)): la tabla propone tres. Es lo que sale en todas las vigas planas de la vivienda.
- **CO2-3, la flecha del modelo es la de la fórmula** con todas sus cifras, también la deformación por cortante: 5·w·L⁴/(384·E·I) + w·L²/(8·G·Av). En un voladizo corto tras un vano largo, la punta sube (el giro del apoyo manda): la flecha relativa se toma en valor absoluto.
- **CO2-4, con la sección fisurada la flecha es de 5 a 6,5 veces la elástica** en una viga de 30 × 50 con 3Ø16 (ζ = 0,86): k_inst ≈ 5,1 y k_dif ≈ 6,5 con φef = 2. La fluencia añade poco sobre la fisuración porque la sección fisurada homogeneizada con n_ef crece.
- **CO2-5, `omitidos` chocaba** en la salida de `fem comprobar` con el de los diagnósticos (`listaDiagnosticos`): ahora, `sinListar`.

**Decisiones de Claude, confirmadas por el usuario el 2026-12-22 (`decisiones-por-confirmar.md`):**

- **CO2-a, las zonas:** los cuartos de la luz junto a los apoyos y el centro. La armadura superior de un apoyo se entiende que cubre su cuarto (más decalaje y anclaje, que no se comprueban), y la corrida, el centro. La alternativa, por la envolvente con las longitudes de cada refuerzo, es de los planos de armado (A6).
- **CO2-b, una cara, un diámetro:** es del módulo. Sustituida el 2026-12-23 por CO2-m (§8.57), sin parche: cada zona puede llevar un refuerzo de otro diámetro.
- **CO2-c, la flecha activa:** la fórmula de arriba, descontando sólo la flecha instantánea del peso propio, con L/400 por defecto. Sin el proceso constructivo no se puede afinar más; es del lado seguro.
- **CO2-d, la clase de exposición por defecto, XC2** (0,3 mm): la del módulo de Concreta es XC1 (0,4 mm). Se pregunta al ingeniero con el recubrimiento (CO1-d).
- **CO2-e, las tablas** de barras y de cercos.
- **CO2-f, la armadura longitudinal de torsión:** la tracción del torsor, a medias entre el cordón superior y el inferior, sumada a la de la flexión en el traccionado y sin descontar la compresión en el comprimido.
- **CO2-g, la cuantía mínima** se exige en cuanto la cara tracciona, por poco que sea.
- **CO2-h:** una viga con compresión de más de 0,1·fcd·Ac o con flexión lateral queda pendiente.

**Medido:**

- **La vivienda:** 30 vanos de 18 vigas planas de 30 × 30; `fem armar` (pilares y vigas) tarda 0,8 s. Propone 2Ø12 arriba y abajo con cØ6/150 de 3 ramas en 27 vanos; en 3, más acero abajo o en un apoyo. Mandan la flexión en los apoyos y, en dos vanos, la flecha activa.
- **El edificio objetivo de losas de 7 plantas, con viento** (`validacion/co/medirVigas.ts`, `out_medirVigas.txt`): 567 vigas y 1 435 vanos (de 30 × 60 por los ejes y secundarias de 25 × 40), 28 combinaciones de ELU. Las demandas tardan 19 s la primera vez (hacen los diagramas de las barras, que comparten las demás consultas) y proponer el armado de todos los vanos, 16 s (11 armados probados por vano). Todos tienen propuesta y cumplen. Manda la flexión de los apoyos en 1 009 vanos, el cortante en 200 y la flexión del vano en 174; la fisuración, en 52. La torsión de compatibilidad pasa del 5 % del torsor de fisuración en 276 vanos. En ecuaciones, el coste de la fase es cero.
- **El mismo, con el sismo del programa** (ab = 0,16 g, μ = 2; `out_medirVigas-sismo.txt`): 92 combinaciones de ELU; las demandas, 42 s, y proponer, 41 s (41 armados probados por vano). 1 254 vanos con propuesta y 181 sin ella (de 30 × 60: la sección no basta con ningún armado de las tablas, porque el edificio no está dimensionado para ese sismo, como sus pilares, §8.4). En los que cumplen manda la flexión de los apoyos en 609, el cortante en 366 y la del vano en 257.

**Pendiente de CO2:** la sombra con el armado de vigas de CYPECAD (CO7); en la app, nada todavía (CO6); un modelo real con torsión de equilibrio (un voladizo de viguetas sin vano detrás) de punta a punta, que hoy sólo se prueba con demandas hechas a mano.

### 8.6 CO3, las losas (2026-11-21)

Pasan los criterios 5 a 14 en lo de las losas; falta su parte de la app (CO6), la sombra (CO7) y el punzonamiento (CO4), que es de donde sale el cortante junto a los pilares. Las decisiones CO3-a…CO3-j, de Claude, **por confirmar por el usuario** (abajo).

**El cortante de las franjas** (lo único que cambia fuera de `src/comprobaciones/`):

- **`EstacionFranja.cortantes`** (`esfuerzosFranjas.ts`): el cortante medio por caso, kN/m. Sale de los mismos cortes que el momento: en las caras y los apoyos, el Vz de las fuerzas nodales, repartido entre las franjas como el My; en las de paso, la integral de Qx de los campos. En el escalón de un pilar, con lo que transmite su enlace. Los momentos no cambian ni un bit (la referencia congelada de F, idéntica).
- **`Consultas.cortanteFranja(id, combinaciones)`:** el mayor |v| de cada estación con su combinación; con el sismo del programa, |estática| + amplitud del sismo (VS-o).
- **Validado** (`franjas.test.ts`): en una losa en flexión cilíndrica, q·(L/2 − s) en las estaciones de paso a ≤ 2 % de q·L/2 con h = 0,25, y 5·q·L/8 a cada lado del apoyo interior de dos vanos a ≤ 0,5 % (por fuerzas nodales).

**Las copias:** `rcSlabs.ts` (`calcForjados`), `rcTSection.ts`, `forjadoTipologias.ts` y sus pruebas; 30 ficheros, y las 427 pruebas de Concreta pasan aquí.

**Las demandas** (`demandas/losas.ts`, `demandasLosa`): las de las franjas de armado de la losa (fase F). De cada estación válida, para la armadura de la dirección de su franja: en ELU, el momento de Wood–Armer de cada cara (`Consultas.armadoFranja`; con el sismo, el pésimo) y el cortante; en la ELS cuasipermanente, los mismos momentos. Además:

- **su sección:** `maciza`, o en un reticular `nervio` o `abaco` (si al menos la mitad de su ancho es de ábaco: el nervio de la franja está en él, CO3-b);
- **`ancho`:** lo que lleva un nervio (el ancho de su franja o, en el metro de un pilar, el de su ventana);
- **`luz`:** la menor distancia entre apoyos de su franja, para el ancho eficaz de la T;
- **`cortante: null`** en el metro de un pilar y donde la recta de la estación pasa a menos de dos cantos de un pilar que llega a la planta (también del que está en el ancho de una viga): ahí es del punzonamiento (CO3-c).

**Comprobar** (`comprobar/losas.ts`, `comprobarLosa`): las estaciones de cada dirección se agrupan por la sección que trabaja en ellas (clase, refuerzos que las cubren en cada cara y, en los nervios, sus cercos y su luz) y el módulo se llama una vez por grupo con el mayor de cada esfuerzo. Como cada fila depende de un solo esfuerzo, es la peor de las que darían sus estaciones una a una, y lleva la franja, la estación y la combinación que la dan.

- **Maciza:** un metro, con la parrilla base y los refuerzos que cubren la estación (varios, como uno del mayor diámetro con la suma de sus áreas).
- **Nervio:** la T del módulo con las barras por nervio; los esfuerzos, por el ancho que lleva el nervio. Con cercos en su zona, el cortante con ellos.
- **Ábaco:** una maciza del canto total con la parrilla de los ábacos; las barras de los nervios que lo cruzan no se cuentan (CO3-d).
- **La dirección Y va por dentro de la X** (CO3-e): pierde el mayor diámetro de la base X, en el recubrimiento (maciza y ábacos) o en el canto (nervios, porque el recubrimiento del módulo es también el lateral y las barras dejarían de caber).
- **Filas:** `<armadura>/bending`, `as-min`, `cracking` (sólo si la cara tracciona en alguna estación del grupo), `bar-spacing…`, `as-max`, y `<x|y>/shear` (y las de los cercos). Cada una, con su `grupo`: la base, la parrilla de los ábacos, un refuerzo, unos cercos, `cortante` (sin cercos) o `seccion`.
- **No se toman** las longitudes de anclaje ni las filas informativas del módulo (esbeltez, reparto).
- **Pendientes** (la losa no cumple): un material que no es hormigón, un reticular sin la parrilla de los ábacos, refuerzos de distinto diámetro solapados en un nervio, sin combinaciones de ELS, una entrada que el módulo rechaza.
- **Avisos:** `comprobacion/punzonamiento-aparte`, `comprobacion/losas-por-defecto` (la exposición), `comprobacion/estaciones-sin-valor` y `armado/refuerzo-sin-estaciones`; y los de las franjas (`franja/esquina-entrante`, `franja/pilar-sin-cara`).

**El armado como dato** (`armado.ts`, `agente/armaduraBase.ts`): `armado.forjados.<losa>` = `{ base, abacos?, refuerzos?, cercos? }`, fuera de la huella.

- `base`: las cuatro armaduras (`x-inf`, `x-sup`, `y-inf`, `y-sup`). En una maciza, `{ diametro, separacion }`; en un reticular, `{ diametro, n }` por nervio.
- `abacos` (reticular): la parrilla de los ábacos, `{ diametro, separacion }`.
- `refuerzos`: `{ armadura, s, t, barras, en? }`: un rectángulo en los ejes de su armadura (s a lo largo de las barras, t en transversal; los de las franjas) en el que se suman a la base. Cubre las estaciones con s dentro y el centro de su franja dentro. En un reticular, `en: "abacos"` o `"nervios"`.
- `cercos` (reticular): `{ direccion, s, t, cercos }`, por zonas.
- Convive con la armadura base de AB (`armado.base` y `armado.losas`, kN·m/m), sigue a su losa al renombrarla o borrarla y se valida (`armado/losa`, `armado/barras`).

**Proponer** (`armar/losas.ts`, `proponerLosa`), en este orden:

1. **La base** de cada armadura (x-inf, x-sup, y-inf, y-sup): la primera de su tabla con la que no falla ninguna regla suya (cuantía mínima donde la cara tracciona, separación máxima, que quepa en el nervio). Con la armadura base de AB, además la primera cuyo momento resistente no es menor. En un reticular, lo mismo con la parrilla de los ábacos.
2. **Los cercos de los nervios:** las estaciones de nervio sin cortante se agrupan en zonas y cada una recibe los primeros cercos con los que cumple.
3. **Los refuerzos:** las estaciones en las que la flexión o la fisuración no cumplen con la base se agrupan en zonas con la misma regla que las de AB (`zonasRefuerzo`), y cada zona recibe, en el rectángulo que la envuelve, el primer refuerzo de la tabla con el que no falla ninguna fila de esa armadura (en un reticular, uno para sus ábacos y otro para sus nervios).
4. **Otra pasada de cercos:** un refuerzo en segunda capa baja el canto útil del nervio y, con él, su cortante sin cercos.

- **Las tablas (CO3-f):** parrillas de Ø8 a Ø25 a 300…100 mm; nervios, de 1 a 4 barras de Ø8 a Ø25; cercos de dos ramas de Ø6 a Ø10 a 200…75 mm. De menos a más acero.
- Una zona sin refuerzo de la tabla que valga va a `sinRefuerzo` y la losa no cumple.
- En una maciza y en los ábacos no propone armadura transversal.

**CLI, MCP y skill:** `fem comprobar` y `fem armar` dan también `losas` (todas, cada una con la fila que manda; con la losa detrás, todas sus filas), con `resumen.losas` y `--tipo losas`; `--escribir` guarda `armado.forjados`.

**Criterios:**

| Criterio | Resultado |
|---|---|
| 5 y 6. las copias y sus pruebas | Pasa (`copias.test.ts`; 427 pruebas de Concreta) |
| 7. identidad con las llamadas a mano | Pasa (`losas.test.ts`): cada fila, el máximo de las del módulo llamado estación a estación con la entrada escrita campo a campo; el cortante, además, con la fórmula del CE escrita aparte, a 1e-9 |
| 8. girar 90° | Pasa: sin la imperfección global, a 1e-9; con ella, a 1e-3 (CO3-5) |
| 9. con el sismo, nunca menos | Pasa, estación a estación |
| 10. nadie aplica factores | Pasa (`src/pruebas/factores.test.ts`) |
| 11. oráculo que no es de Concreta | Pasa: `validacion/co/oraculo_losa.py` en 4 macizas y 3 nervios (MRd con el integrador de la sección, a ≤ 1,5 %; VRd,c con su fórmula, a ≤ 0,3 %; wk, a ≤ 2 %). Las demandas, contra la viga biapoyada (p·L²/8 a ≤ 1 %, el cortante a ≤ 2 %) |
| 12. el propuesto cumple y un puesto menos no | Pasa: la base de cada armadura y cada refuerzo |
| 13. determinista y sin cambiar la huella | Pasa |
| 14. referencia congelada | Pasa: `congelado-co3.test.ts` (`validacion/co/congelarLosas.ts`), cuatro modelos: losa en dos apoyos, losa plana con sismo, reticular y la vivienda. Los aprovechamientos, a 1e-4 (CO3-6) |
| 15. en la app, lo de Node | Sin hacer: es de CO6 |

**Hallazgos:**

- **CO3-1, el reticular necesita cercos junto a los ábacos.** En la losa de 2 × 2 vanos de 6 m (25+5, nervio de 12), los nervios que salen del ábaco llevan de 2 a 4,7 veces su VRd,c (unos 15 kN). Sin cercos de nervio en el armado, ningún reticular cumplía: por eso entran en este tramo.
- **CO3-2, un refuerzo en segunda capa deja al nervio sin cortante.** En la cubierta superior de la vivienda, un refuerzo de 2Ø12 que no cabe con la base en una capa baja el canto útil y el VRd,c del nervio (1,02 de aprovechamiento sin cercos). Por eso hay una segunda pasada de cercos tras los refuerzos.
- **CO3-3, el ancho eficaz del módulo** es mín(intereje; l0/5), que no pasa del de la fórmula del Código (Anejo 19 §5.3.2.1): del lado seguro en la flexión, y da una cuantía mínima algo menor en la cara superior.
- **CO3-4, la constante de vmín:** los módulos de vigas y de forjados usan 0,051/γc·k^(3/2)·√fck. El oráculo la toma del módulo; **hay que contrastarla con el texto del Anejo 19 §6.2.2** (la EHE-08 daba 0,075/γc).
- **CO3-5, la imperfección global no es simétrica frente a un giro de 90°:** en la losa plana simétrica, las demandas de ELU cambian hasta 3e-4 de la mayor al girar la planta; sin `imperfeccion`, 1e-11, y las de ELS, 1e-12. Es de las combinaciones con los casos `IMP-X` e `IMP-Y` (fase IG), no de las franjas. Por investigar.
- **CO3-6, Bun y Node difieren 1,2e-5 en una demanda de franja del reticular** (el fixture se escribe con Bun y la prueba corre en Node). En las vigas, 1e-9. Por investigar: puede ser una elección discreta de las franjas (el cociente de A2-2) que cae distinto con el último bit.
- **CO3-7, el esquema se quedó atrás** al añadir los cercos (lo cazó la prueba del proyecto): tras tocar los tipos del armado hay que pasar `bun run esquema`.

**Decisiones de Claude, confirmadas por el usuario el 2026-12-22 (`decisiones-por-confirmar.md`):**

- **CO3-a, el armado de una losa:** una base por cara y dirección en toda la losa y refuerzos en rectángulos; en un reticular, además la parrilla de los ábacos y cercos por zonas. Los rectángulos van en coordenadas de la planta: si la losa se mueve o se gira en el editor, no la siguen (se avisa si un refuerzo se queda sin estaciones).
- **CO3-b, nervio o ábaco:** una estación es de ábaco si al menos la mitad de su ancho lo es.
- **CO3-c, el cortante junto a los pilares** (su metro y a menos de dos cantos de ellos) no se comprueba aquí: es del punzonamiento (CO4). Hasta que CO4 esté, ese cortante no lo comprueba nadie, y se dice en un aviso. **Desde CO4-4** (§8.8), el de las estaciones en la cara de una viga o un apoyo sí se comprueba, también junto a un pilar.
- **CO3-d, en los ábacos sólo cuenta su parrilla,** no las barras de los nervios que los cruzan (del lado seguro).
- **CO3-e, la dirección Y va por dentro de la X,** en las dos caras. No se puede elegir todavía.
- **CO3-f, las tablas** de parrillas, de barras de nervio y de cercos.
- **CO3-g, la base propuesta** es la mínima que cumple las reglas de armado (o la que cubre la armadura base de AB, si se dio); lo demás va a refuerzos. Sale una base pequeña y muchos refuerzos.
- **CO3-h, un refuerzo por zona, en el rectángulo que la envuelve:** una zona alargada (la línea de pilares de una losa plana) recibe el refuerzo de su peor estación en todo su rectángulo. No se parte ni se iguala.
- **CO3-i, la cuantía mínima** se exige en cuanto la cara tracciona en alguna estación del grupo, por poco que sea (como CO2-g).
- **CO3-j, el cortante se toma en la estación** (en la cara del apoyo, no a un canto útil), contra VRd,c con el menor canto útil y la menor armadura de las dos caras, que es lo que hace el módulo. **Cambiada el 2026-11-28 (CO3-l, §8.29):** con el As y el d de la cara traccionada.

**Medido** (`validacion/co/medirLosas.ts`, `out_medirLosas.txt`; el tiempo, como información):

- **Losa plana maciza de 25, 2 × 2 vanos de 5 m:** base Ø12/250 en las cuatro y 8 refuerzos superiores sobre las líneas de pilares; cumple (flexión 0,99, fisuración 0,94, cortante 0,72). Con el sismo del programa, lo mismo: no manda en la losa.
- **Reticular 25+5 de 2 × 2 vanos de 6 m:** base de 2Ø8 abajo y 1Ø16 arriba por nervio, parrilla de ábacos Ø8/100, 16 refuerzos y 24 zonas de cercos Ø6/150; cumple. Con ábacos de 2 m en vez de 2,8, también, con una zona más de cercos.
- **La vivienda** (dos cubiertas reticulares con vigas planas): las dos losas cumplen con lo propuesto (13 y 17 refuerzos, 11 y 15 zonas de cercos); `fem armar --tipo losas`, 1,5 s.
- **El edificio objetivo de losas de 7 plantas, con viento** (losas macizas con vigas en todos los ejes): cada losa tiene unas 16 000 estaciones; sus demandas tardan de 2,5 a 6,6 s (la primera calienta los campos) y proponer, 0,1 s. Basta la base (Ø12/250), sin refuerzos: 3 llamadas al módulo por losa. En ecuaciones, el coste de la fase es cero.

**Pendiente de CO3:** el punzonamiento (hecho en CO4, §8.7); la sombra con el armado de losas de CYPECAD (CO7); la app (CO6); CO3-4, CO3-5 y CO3-6.

### 8.7 CO4, el punzonamiento (2026-11-22)

Pasan los criterios 5 a 14 en lo del punzonamiento; falta su parte de la app (CO6) y la sombra (CO7). Las decisiones CO4-a…CO4-j, de Claude, **confirmadas por el usuario el 2026-11-22**; CO4-f, con el cambio que se recomendaba (§8.8). En ecuaciones, el coste es cero: no cambia el modelo analítico.

**Lo que la losa pasa al pilar** (lo único que cambia fuera de `src/comprobaciones/`):

- **`src/compilador/punzonamiento.ts`** (`transmitidoPilar`): el nudo del pilar en una planta es el maestro del enlace rígido de su huella (C2-d, HR) y, con la unión por las caras, también de los nudos de las caras de las vigas que caen en su zona rígida. Lo que la losa le pasa es, por caso base, la suma de las fuerzas nodales de sus láminas (−g, de `FuerzasNodales`) en esos nudos, reducida al nudo del pilar: [Fz, Mx, My]. Exacta y lineal en los casos. Aparte, lo mismo de las vigas planas que le llegan, sólo como información.
- **`Consultas.transmitidoPilar(pilar, planta)`** (por caso base, con la losa, su canto, sus ábacos y las vigas que llegan) y **`Consultas.punzonamiento(pilar, planta, combinaciones)`**: la parte estática de cada componente y, con el sismo del programa, su amplitud (VS-o). `null` si el pilar no se une a ninguna losa en esa planta.
- **Validado** (`punzonamiento.test.ts`): en la losa de 2 × 2 vanos sin vigas, la suma sobre los nueve pilares de lo que les pasa la losa es la carga de la losa caso a caso, en fuerza y en los dos momentos, a 1e-9; y en cada pilar es su axil de cabeza (la diferencia de axiles) a 1e-9 con la sobrecarga.

**Las copias:** `punching.ts` (`calcPunching`), `punchingGeometria.ts`, `cruceta.ts` (lo importa; no se usa) y sus pruebas; 35 ficheros, y las 99 pruebas de punzonamiento de Concreta pasan aquí.

**Las demandas** (`demandas/punzonamiento.ts`, `demandasPunzonamiento`): una por pilar y planta en la que el pilar se une a una losa. De cada una:

- **las combinaciones,** todas las de ELU (H31), cada una con su Fz, Mx y My y sus amplitudes del sismo;
- **el área cargada:** la sección del tramo de debajo (el que sostiene la losa) y la del de encima (el que carga sobre ella), con su centro (el del punto fijo, PF) y sus ejes;
- **los bordes:** la distancia libre de cada cara al borde del forjado, por tres rayos normales a la cara. El forjado es la unión de los contornos de las losas de la planta y del ancho de sus vigas y sus tiras de borde (`mapeo.anchos`): con la losa dibujada hasta el eje del zuncho, el hormigón llega a su cara de fuera. Un lado común a dos losas no es un borde. En un reticular, además, la distancia al borde de su ábaco;
- **los huecos** de las losas de la planta, aparte.

**Comprobar** (`comprobar/punzonamiento.ts`, `comprobarPunzonamiento`): una llamada a `calcPunching` por cara que tracciona, con la combinación de mayor β·VEd. Lo que el módulo no sabe va en el adaptador:

- **La cara:** si la losa cuelga del pilar (Fz < 0), la superior, con el tramo de debajo como área (modo «pilar»); si el pilar carga sobre la losa (un pilar apeado, una losa de cimentación), la inferior, con el tramo de encima (modo «carga puntual»).
- **La posición, de la geometría:** una cara está libre si el borde queda a menos de c∥/2 + π·d de ella (ahí el perímetro que muere en el borde es más corto que el cerrado, §6.4.2(4)). Ninguna, interior; una, borde; dos contiguas, esquina.
- **El pilar retranqueado** una distancia a se le da al módulo como enrasado con el área prolongada hasta el borde (c⊥ + a), que es el perímetro de la figura A19.6.15; con la cara fuera de la losa (a < 0), sólo cuenta lo de dentro.
- **Los huecos** a menos de 6·d quitan del perímetro lo que queda entre sus tangentes desde el centro del área (§6.4.2(3)); lo que el perímetro tenga fuera del forjado (una esquina entrante) tampoco cuenta. La reducción entra por β (β·u1/u1,ef), porque el módulo calcula su u1: vEd en u1 sale exacta y en la cara del pilar, del lado seguro.
- **β, de la fórmula general** (§6.4.3) con los momentos de la combinación respecto al centro del área: interior, 1 + k·e·u1/W1 en cada dirección, sumadas; circular, 1 + 0,6·π·e/(D + 4d); borde, u1/u1* + k·e∥·u1/W1; esquina, u1/u1*. Con el sismo, cada componente con su peor signo.
- **La armadura de flexión:** la de la cara que tracciona en las dos direcciones (la base, o la parrilla de los ábacos, más los refuerzos que cubren el centro del área), como una malla igual de cuantía √(ρx·ρy); d, la media de los dos cantos útiles.
- **En un reticular,** dos filas propias: el perímetro crítico tiene que caber en el ábaco (`abaco-u1`) y, si hace falta armadura, también uout (`abaco-uout`). Los nervios a la salida del ábaco los comprueba CO3.
- **Filas:** `<cara>/punz-rho-min`, `punz-ved-max` (en la cara del pilar), `punz-ved-vrdc` (sin armadura; con ella, informativa) y, con cercos, `punz-sr-max` y `punz-ved-vrdcs`. Cada una, con su `grupo`: `cercos`, `seccion` o `losa`.
- **Pendientes** (no cumple): la losa sin armado o sin la parrilla de los ábacos, una sección que no es rectangular ni circular, borde libre en dos caras opuestas o en más de dos, un pilar circular que no es interior, el centro del pilar fuera de la losa o en un hueco, más de la mitad del perímetro fuera del forjado.

**El armado como dato** (`armado.ts`, `agente/armaduraBase.ts`): `armado.punzonamiento.<pilar>.<planta de la losa>` = `{ diametro, ramas, separacion }` (mm), fuera de la huella: cercos verticales en perímetros, con `ramas` por cada cara del pilar con losa delante, cada `separacion` en radial. Se valida (`armado/pilar`, `armado/planta`, `armado/barras`) y sigue a su pilar y a su planta al renombrarlos o borrarlos.

**Proponer** (`armar/punzonamiento.ts`, `proponerPunzonamiento`): si sin armadura no falla nada, ninguna. Si falla sólo lo que arreglan unos cercos, los primeros de la tabla con los que no falla ninguna fila (Ø8, Ø10 o Ø12, de 2 a 4 ramas por cara, cada 200 a 75 mm; de menos a más acero), con los perímetros que pide uout. Si falla lo que no arreglan (vRd,max, la cuantía mínima, el ábaco) o no basta ninguno (vRd,cs no pasa de 1,5·vRd,c), no hay propuesta y se dice qué hay que cambiar.

**CLI, MCP y skill:** `fem comprobar` y `fem armar` dan también `punzonamiento` (todas las uniones, cada una con la fila que manda; con el pilar detrás, todas sus filas), con `resumen.punzonamiento` y `--tipo punzonamiento`. `fem armar` usa el armado de losas que propone en la misma pasada; `--escribir` guarda `armado.punzonamiento`.

**Criterios:**

| Criterio | Resultado |
|---|---|
| 5 y 6. las copias y sus pruebas | Pasa (`copias.test.ts`; 99 pruebas de Concreta) |
| 7. identidad con las llamadas a mano | Pasa: la fila de cada unión es el máximo de las de sus combinaciones una a una, y manda la de mayor β·VEd, no la de mayor VEd |
| 8. girar 90° | Pasa: sin la imperfección global, las mismas posiciones y armaduras, y VEd, β y aprovechamiento a 1e-6 |
| 9. con el sismo, nunca menos | Pasa, unión a unión; y con amplitudes dadas, igual que la estática con los valores absolutos aumentados |
| 10. nadie aplica factores | Pasa (`src/pruebas/factores.test.ts`) |
| 11. oráculo que no es de Concreta | Pasa: `validacion/co/oraculo_punzonamiento.py`, 12 casos (interior, circular, borde y esquina, enrasados y retranqueados, con y sin cercos): d, u1, u0, β, vEd, vRd,c y uout a 1e-9; vRd,max a ≤ 0,25 % y vRd,cs a ≤ 0,1 % (CO4-1). La geometría, contra cuentas a mano (el perímetro de cada posición, lo que quita un hueco por integración en polares, el cuarto de círculo de una esquina entrante) |
| 12. el propuesto cumple y los anteriores de la tabla no | Pasa |
| 13. determinista y sin cambiar la huella | Pasa (`cli.test.ts`: la misma huella tras `--escribir`) |
| 14. referencia congelada | Pasa: `congelado-co4.test.ts` (`validacion/co/congelarPunzonamiento.ts`), seis modelos: la losa hasta la cara de los pilares, la de 7 m (cercos en los nueve), con un hueco, la losa plana con sismo, un reticular y la vivienda |
| 15. en la app, lo de Node | Sin hacer: es de CO6 |

**Hallazgos:**

- **CO4-1, el módulo usa valores tabulados redondeados:** fcd = 16,7 MPa con HA-25 (16,667), así que vRd,max sale un 0,2 % alto; y el área del Ø8, 50,3 mm² (50,27), un 0,07 % en vRd,cs. Del lado inseguro, por muy poco.
- **CO4-2, β general frente al simplificado:** en un pilar interior de una planta simétrica sale 1,00 (el simplificado, 1,15): las combinaciones no alternan la sobrecarga entre vanos, así que el momento que la losa le pasa es nulo. En los de borde, 1,17–1,34 (1,4), y en los de esquina, 1,33–1,61 (1,5). En la vivienda llega a 1,91 en un pilar de borde.
- **CO4-3, con vigas, la losa pasa poco al pilar:** en la vivienda, de 23 pilares en dos cubiertas sólo 12 uniones tienen losa en su huella, y en los de borde con zuncho la losa lleva de un cuarto a la mitad de lo que le llega al pilar (31 de 86 kN en P12); lo demás va por las vigas planas. En el edificio objetivo de losas (vigas en todos los ejes), 280 uniones de 560, con vEd/vRd,c ≤ 0,50.
- **CO4-4, queda un hueco entre CO3 y CO4:** el cortante de la losa contra la cara de una viga a menos de dos cantos de un pilar no es de las franjas (CO3-c lo deja al punzonamiento) ni pasa por la huella del pilar (va a la viga). No lo comprueba nadie.
- **CO4-5, el centro de un pilar de borde cae justo en el contorno** cuando la losa se dibuja por los ejes de los pilares: sin el ancho de las vigas en el forjado, 5 de las 12 uniones de la vivienda quedaban pendientes, y los pilares de esquina del edificio objetivo, también.
- **CO4-6, vmín:** el módulo de punzonamiento usa 0,035·k^(3/2)·√fck (el del Eurocódigo), y los de vigas y forjados, 0,051/γc = 0,034 (CO3-4). Hay que contrastar los dos con el texto del Anejo 19.

**Decisiones de Claude, confirmadas por el usuario el 2026-11-22** (CO4-f, cambiada: §8.8):

- **CO4-a, sólo cuenta lo que la losa pasa al pilar** (CO-i al pie de la letra). *(Cambiada el 2026-12-22 para las vigas planas: §8.54.)* Lo de las vigas planas se da como información y no entra: su cortante se comprueba con la viga (CO2), con sus cercos. La alternativa (contarlas, porque son hormigón del forjado) daría por no cumplido un pórtico de vigas planas armadas a cortante. Un pilar al que la losa no llega no tiene comprobación de punzonamiento.
- **CO4-b, β general sin suelo:** no se sube a 1,15 / 1,4 / 1,5 cuando sale menor (CO4-2). La alternativa del lado seguro es tomar el mayor de los dos.
- **CO4-c, la cara libre:** el borde a menos de c∥/2 + π·d; con un borde que no es paralelo a la cara, la menor de sus distancias. El pilar retranqueado, como enrasado con el área prolongada (también en u0).
- **CO4-d, los huecos, por sus tangentes** desde el centro del área, con todo su contorno (sin la reducción de la figura A19.6.14 para huecos alargados: del lado seguro); y lo que el perímetro tiene fuera del forjado no cuenta, hasta la mitad.
- **CO4-e, la excentricidad perpendicular al borde hacia fuera** (no la cubre u1/u1*) se suma como en un pilar interior. No es de la norma: es del lado seguro.
- **CO4-f, la armadura de flexión:** √(ρx·ρy), media en el ancho del pilar más 3·d a cada lado, y d la media de las dos direcciones. Al principio contaba entero todo refuerzo que cubría el centro del área, que con uno estrecho daba más ρl del que hay (§8.8).
- **CO4-g, la armadura de punzonamiento:** cercos verticales por perímetros, con su tabla. Sin barras levantadas ni pernos.
- **CO4-h, en un reticular,** el perímetro crítico y uout dentro del ábaco, como filas que fallan; no se propone agrandar el ábaco.
- **CO4-i, en una losa de cimentación** no se descuenta la reacción del terreno dentro del perímetro (del lado seguro), ni se comprueban perímetros más cercanos que 2·d (§6.4.4(2)).
- **CO4-j, cuando los cercos no bastan no se propone otra cosa:** ni más armadura de flexión, ni más canto, ni capitel. Se dice.

**Medido** (`validacion/co/medirPunzonamiento.ts`, `out_medirPunzonamiento.txt`; el tiempo, como información):

- **Losa maciza de 25, 2 × 2 vanos de 5 m:** con la losa hasta la cara de los pilares, esquinas 83 kN (β 1,38, 0,78 de vRd,c), bordes 202 kN (β 1,19, 0,95) y el central 553 kN (β 1,00, 1,07): pide Ø8 de 2 ramas cada 150 en 2 perímetros y queda a 0,86. Con 0,5 m de vuelo, los de borde y esquina siguen siéndolo (el borde a 0,3 m), con el área prolongada.
- **La misma de 7 m y 30 cm:** los nueve pilares piden cercos (1,17 a 1,44 de vRd,c); el central, 1 228 kN, Ø8 de 3 ramas cada 125 en 4 perímetros (0,98).
- **Con un hueco de 1 × 1 m pegado a la esquina del pilar central:** el perímetro baja de 4 214 a 3 360 mm y vEd/vRd,c sube de 1,07 a 1,20.
- **Reticular 25+5 de 6 m con ábacos de 2,8 m:** el central, 698 kN, 1,02 de vRd,c: cercos en 2 perímetros; el perímetro crítico, a 524 mm de los 1 200 del ábaco.
- **La vivienda:** 12 uniones, todas cumplen sin armadura (la peor, P3, 290 kN y 0,95); 1,7 s.
- **El edificio objetivo de losas de 7 plantas con viento:** 280 uniones, todas cumplen sin armadura; el punzonamiento, 0,2 s (armar antes las losas, 19 s).
- **Frente a la diferencia de axiles del pilar** (la alternativa de CO-i): sin vigas coinciden (lo separa el peso del pilar en su zona rígida, 1,4 kN); con vigas, la diferencia de axiles es de 1,1 a 4,3 veces lo que pasa la losa.

**Pendiente de CO4:** la sombra con el punzonamiento de CYPECAD (CO7); la app (CO6); contrastar CO4-6. CO4-4, cerrado en §8.8.

### 8.8 CO4-f y CO4-4, tras las decisiones (2026-11-22)

Decidido por el usuario el 2026-11-22: CO4-a…CO4-j como estaban, salvo CO4-f, que se cambia, y cerrar CO4-4 antes de CO5.

**CO4-f, la cuantía media en una banda** (`comprobar/punzonamiento.ts`, `flexion`): la armadura de cada dirección es la media en el ancho del pilar más 3·d a cada lado, transversal a las barras (CE A19 §6.4.4(1)): la base entera y, de cada refuerzo que pasa por el pilar a lo largo de sus barras, la parte de la banda que cubre. Prueba: un refuerzo de 0,6 m de ancho centrado en un pilar de 40 con d = 208 mm cuenta 0,6/1,648 de su área. En las referencias (`out_cambiosCO4f4.txt`), la cuantía de los pilares de borde baja (ρl,min/ρl de 0,68 a 0,75 en la losa de 5 m) y vEd/vRd,c sube hasta un 4 % (losa de 7 m, de 1,42 a 1,48; en la vivienda, P11, de 0,855 a 0,883). Ninguna unión cambia de armadura ni deja de cumplir.

**CO4-4, el cortante en la cara de las vigas junto a los pilares** (`demandas/losas.ts`): el cortante de una estación de **apoyo** (la cara de una viga, un muro o un apoyo lineal) se comprueba siempre, también a menos de dos cantos de un pilar: lo que pasa por ella va a la viga o al apoyo, y el punzonamiento no lo ve. Sigue sin comprobarse en el metro de un pilar (es del punzonamiento) y en las estaciones de **paso** a menos de dos cantos de un pilar, que por campos no convergen junto a la esquina de un pilar y una viga (en la vivienda, de 138 a 91 kN/m al pasar de h = 0,75 a 0,375) y que ya cubre la estación de la cara, exacta.

- **Se probó primero** contar también las de paso junto a los pilares que no tienen losa en su huella; daba esos valores sin converger y se descartó. De ello queda `Consultas.losaEnHuella(pilar, planta)` (la losa que toca la huella, sin calcular nada).
- **Lo que destapa, la vivienda deja de cumplir** (CO4-7): las dos losas fallan a cortante en la cara de una viga, dentro de un ábaco, donde no se propone armadura transversal:
  - **L-CUB-S, junto a P4** (la esquina de la losa en la que se juntan dos vigas, con P4 dentro del ancho de las dos): 281 kN/m en la franja X13, **2,24 de VRd,c**. Converge: 281, 283 y 282 kN/m con h = 0,75, 0,375 y 0,25. Es la reacción de esquina de una losa apoyada en dos vigas que se cruzan.
  - **L-CUB, junto a P2:** 122 kN/m en la franja Y5, **1,003**; también converge (122, 127 y 122).
  - El armado propuesto no cambia (`armado igual` en el registro): no hay nada de la tabla que arregle el cortante de un ábaco.
- **A un canto útil de la cara** (el §6.2.1(8) del Anejo 19 deja no comprobar más cerca con carga repartida), el de P4 parecía bajar a unos 90–100 kN/m, del orden de 0,75 de VRd,c. La estimación salía de las estaciones de paso por campos, que junto a un apoyo no valen (§8.9).
- **Las demás referencias** de CO3 (la losa en dos apoyos, la plana con sismo, el reticular) no cambian.

**CO4-7,** decidida por el usuario el mismo día: §8.9.

### 8.9 CO4-7, las astillas de losa (2026-11-22)

El usuario eligió primero tomar el cortante a un canto útil de la cara de los apoyos (§6.2.1(8)). Al hacerlo salieron dos cosas, y con ellas decidió otra cosa: **no comprobar a cortante las astillas de losa y dejar el cortante en la cara de los apoyos** (CO3-j).

**El cortante a un canto útil no sale bien de la malla.** La estación de la cara es exacta (fuerzas nodales), pero lo que hay entre la cara y d sólo lo dan las estaciones de paso, por campos, y junto a un apoyo salen bajas, del lado inseguro:
- en una losa continua de dos vanos, a 0,25 m del apoyo interior, 27 kN/m frente a los 40 de la viga con h = 0,25 (−32 %; con h = 0,1, exacto): el SPR mezcla los dos lados del salto del cortante en el apoyo;
- en la vivienda, con h = 0,75, el valor a d interpolado sale un 14 % bajo frente a la malla fina (87 frente a 101 kN/m).

Las dos maneras seguras (restar p·d al de la cara, que baja 3–4 kN/m, o cortar por fuerzas nodales por una línea de la malla paralela a la cara a menos de d, que no siempre hay) no compensaban. El intento por interpolación se descartó sin subirlo.

**El 2,24 de P4 era una astilla.** La franja X13 de L-CUB-S tiene 0,72 m de ancho, pero en la cara de la viga sólo 8 cm de losa (`anchoEnLosa` = 0,08): el resto cae en el ancho de una viga que corre a lo largo de la franja. Los 281 kN/m eran 22,5 kN en esos 8 cm, en la esquina de dos vigas que se cruzan. Ese trozo trabaja con la viga, no como una losa ancha.

**La regla** (`demandas/losas.ts`): una estación con menos de un canto de losa en el ancho de su franja (`anchoEnLosa` < espesor), de apoyo o de paso, no lleva cortante (`sinCortante: "astilla"`), y la losa lleva el aviso `comprobacion/cortante-astilla` con las estaciones. Los momentos no cambian. `sinCortante` dice también las del punzonamiento («pilar»), y el aviso `comprobacion/punzonamiento-aparte` sólo sale por ellas.

- **Prueba** (`losas.test.ts`): una losa en L en la que la franja de arriba, más allá del escalón, tiene 10 cm de losa con 20 de canto; sin el escalón, ni astillas ni aviso.
- **Referencias** (`validacion/co/out_cambiosAstillas.txt`): sólo cambia la vivienda. L-CUB-S cumple (de 2,238 a 1,000 en el peor cortante, 0,9999 con sus cercos, y el mismo armado); L-CUB pierde una zona de cercos que sólo pedía una astilla y sigue sin cumplir por poco: 1,003 de VRd,c en un ábaco junto a P2, con losa en todo el ancho de la franja (0,72 m). El punzonamiento no cambia.
- **La vivienda sigue sin cumplir** por esa estación de L-CUB (un 0,3 % por encima).


### 8.10 CO6, la app: Resultados · Comprobación (2026-11-22)

Hecha la parte de la app para CO1–CO4 (pilares, vigas, losas y punzonamiento). Pasa el criterio 15. **Quedan de CO6:** las zapatas (CO5 está a medias en otra sesión: entran como un tipo más cuando esté), la sección de comprobaciones del informe de `fem revisar` y el color por aprovechamiento en el 3D y en el alzado (en planta, hecho: §8.10.1). El cálculo no cambia: nada de esto toca el motor, el compilador ni las funciones de CO1–CO4.

**En el worker** (`src/visor/comprobaciones.ts`, puro; pedidos `comprobaciones`, `comprobacion` y `armar`):

- **Los números son los de `fem comprobar` y `fem armar`:** sólo se llama a `comprobarPilares`, `comprobarVigas`, `comprobarLosas` y `comprobarPunzonamientos` y se cambia la forma: una fila por tramo, vano, losa o unión de pilar y losa (`ParteComprobada`), y su ficha con todas las filas del módulo (`FichaComprobacion`).
- **El armado va en cada pedido,** como la armadura base de AB: no entra en la huella y el worker no se reabre al cambiarlo. Los datos comunes (`obra.armado`) son de la sesión.
- **Cambiar el armado de una pieza sólo vuelve a comprobar esa pieza:** lo comprobado se guarda por pieza con el armado con el que se comprobó, por `Consultas`. Con el armado del proyecto cada pieza es independiente (las reglas de obra de CO1-e sólo actúan al proponer); el punzonamiento depende además del armado de todas las losas.
- **`armar`** propone como `fem armar` (los pilares con sus reglas de obra, las vigas, las losas y, con el armado de las losas que queda, el punzonamiento), en los tipos que se piden, en unas piezas o sólo en lo que no tiene armado, y devuelve el `armado` entero para la operación `armado`. No escribe nada.

**En la app** (`app/src/pantallas/Comprobacion.tsx`, modo «Comprobación» de Resultados, también en la paleta):

- **La tabla** del tipo elegido (Pilares, Vigas, Losas, Punzonamiento): pieza, parte, sección o planta, armado, aprovechamiento, la comprobación que manda con su lugar y su combinación, y el estado (Cumple, No cumple, Sin armado, Sin comprobar). «Los peores, primero». Un clic elige la pieza en las vistas, lleva la planta a la suya y abre la ficha; elegir una pieza en una vista abre la suya.
- **La ficha:** el armado como formulario por grupos (`src/editor/armadoBarras.ts`, puro: esquinas, caras y cercos de un tramo; inferior, superior, apoyos, cercos y piel de un vano; la base por armadura de una losa y la parrilla de los ábacos; los cercos de punzonamiento), «Aplicar», «Proponer» (esa pieza) y «Quitar»; sus datos (en el punzonamiento, la posición, VEd, β, u1, d) y todas las filas del módulo, las que no cumplen primero. Los refuerzos y los cercos de nervio de una losa no se editan aquí: se proponen y se conservan (CO6-a).
- **Proponer armado:** «Lo que falta» y «Todo» en el tipo de la pestaña, y «Toda la obra» (los cuatro tipos, en lo que falta). Lo propuesto se escribe con la operación `armado`, un paso de deshacer, y se dice cuánto tiene propuesta y qué no (con su motivo).
- Sin recalcular: el armado no cambia la huella.

**Criterio 15** (`validacion/co6/chrome.ts`, `out_chrome.txt`), con la vivienda en Chrome:

- sin armado, los 36 tramos, «Sin armado»;
- «Toda la obra» (2,4 s en el worker): guardado, el proyecto es el de `datosArmar` en Node con la operación `armado`, **byte a byte** (23 pilares, 18 vigas y 2 losas; ninguna unión necesita armadura de punzonamiento);
- las cuatro tablas, las de `datosComprobaciones` en Node: pieza, armado y estado idénticos, y el aprovechamiento a la centésima que se enseña;
- la ficha de un tramo, con las 25 filas de Node; con los cercos cada 400 mm deja de cumplir en la ficha y en la tabla sin recalcular, y deshecho vuelve a ser el proyecto guardado;
- sin tareas largas en el hilo principal.

**Pruebas:** `src/visor/comprobaciones.test.ts` (identidad con las funciones de CO1–CO4 sobre unas consultas montadas aparte; la caché: tras cambiar un pilar se comprueban sólo sus tramos y la tabla es la de comprobarlo todo de nuevo; proponer unas piezas o lo que falta deja lo demás) y `app/src/test/comprobacion.test.tsx` (la tabla, proponer, la ficha, editar, un dato que no vale y quitar).

**Hallazgos:**

- **CO6-1:** una etiqueta `Campo` (un `<label>`) alrededor de un grupo de botones da su texto como nombre accesible del primero; los grupos de botones van en un `role="group"`.
- **CO6-2:** tras deshacer hasta lo guardado, la app no da el proyecto por cambiado (el banco esperaba poder guardar).
- **CO6-3:** en la vivienda con lo propuesto, una de las dos losas no cumple (en el banco, «1 cumplen y 1 no»): es lo de §8.9 (el cortante de L-CUB junto a P2, 1,003 de VRd,c), visto ahora en la app.

**Decisiones de Claude, confirmadas por el usuario el 2026-12-22 (`decisiones-por-confirmar.md`):**

- **CO6-a:** los refuerzos y los cercos de nervio de las losas no se editan a mano en la ficha (son rectángulos en los ejes de su armadura): se proponen y se conservan; a mano, en el `proyecto.json`.
- **CO6-b:** «Todo» sustituye el armado que haya en el tipo sin preguntar (es un paso de deshacer).
- **CO6-c:** el aprovechamiento de la tabla es el de la fila que manda de CO1–CO4 (la que falla; si no, la de agotamiento más alta), no el máximo de todas las filas.
- **CO6-d:** las piezas no se colorean todavía por su aprovechamiento en las vistas: la tabla elige la pieza y la vista la resalta.

**Confirmadas por el usuario el 2026-11-22** como las recomendaba Claude: CO6-a y CO6-c, como están; CO6-b, con confirmación al sustituir y sin tocar la armadura de punzonamiento escrita al proponer lo que falta; CO6-d, el color, hecho en planta (§8.10.1).

#### 8.10.1 CO6-b y CO6-d, tras las decisiones (2026-11-22)

**CO6-b:**

- **«Todo» pregunta** si alguna parte del tipo ya tiene armado en el proyecto («N de M tramos ya tienen armado…»), con «Cancelar», «Sólo lo que falta» y «Sustituir». Sin nada escrito, propone sin preguntar.
- **«Sólo lo que falta» (y «Toda la obra») conserva la armadura de punzonamiento escrita** (`datosArmar` con `soloSinArmado`): en las uniones sin ella se propone la que haga falta, o ninguna. Antes se volvía a proponer siempre, porque depende del armado de las losas, y una puesta a mano se sustituía o se quitaba. Con «Todo», como antes: la de las tablas, y fuera la que ya no haga falta.
- **«Lo que falta» también en la pestaña Punzonamiento,** con ese significado.
- El resumen de lo propuesto dice además cuántas partes se quedan con su armado («, 36 con el suyo»; en el punzonamiento, «con la suya»).

**CO6-d, en planta** (la vista de planta `comprobacion` de la sesión, `vistaComprobacion` en `src/visor/comprobaciones.ts`; el armado va en el pedido, como en AB): sobre el modelo atenuado, cada parte del color de su aprovechamiento, con su rótulo (el aprovechamiento de la fila que manda, CO6-c):

- los tramos de pilar con la cabeza en la planta, y las uniones de pilar y losa de la planta, en la huella del pilar;
- cada vano de viga, en su banda entre las caras de sus apoyos (un color por vano);
- cada losa entera, con sus huecos, en el sitio de su polígono del fondo (sin los ábacos grises), con las vigas, los pilares y los muros encima;
- colores (`claseAprovechamiento`): verde, cumple con 0,90 o menos; ámbar, cumple con más de 0,90 o sin comprobar del todo (lo pendiente, sin que nada falle); rojo, no cumple; gris, sin armado. La leyenda sólo lista las clases que hay en la planta;
- un clic en una parte elige su pieza y abre su ficha.

**Queda de CO6-d:** el 3D y el alzado por aprovechamiento.

**Validación:** `src/visor/comprobaciones.test.ts` (la armadura escrita se queda con «sólo lo que falta» y se sustituye sin él; en cada planta, las piezas coloreadas son las de sus partes, con el color de su clase, y un clic elige la pieza) y `app/src/test/comprobacion.test.tsx` (la pregunta de «Todo», «Cancelar», «Sustituir» y «Sólo lo que falta»). El banco de Chrome comprueba además que la planta de cada tipo lleva en la leyenda las clases de sus partes; «Todo bien».

**Hallazgos:**

- **CO6-4:** la leyenda de la app corta cada texto en la primera «, », « (», «; », «. » o «: » (`textoCorto`): los textos de una leyenda tienen que leerse enteros hasta ahí.
- **CO6-5:** la ficha reiniciaba lo escrito si llegaba otra respuesta con el mismo armado (comparaba por identidad del objeto): con la máquina cargada, «Aplicar» quedaba sin efecto. Ahora compara por contenido.

### 8.11 CO6, el armado dibujado (2026-11-22)

De la puerta de uso de CO6 (el usuario, con la vivienda): el armado sólo se leía como texto («x-inf 2Ø8 · … · 17 refuerzos · 15 zonas de cercos») y como un formulario; «hay que mejorar mucho el apartado visual», con más peso del dibujo, como en los programas que conoce. El cálculo y las comprobaciones no cambian: los mismos bits.

**La geometría** (`src/comprobaciones/dibujoArmado.ts`, pura): de un armado y lo que mide su pieza, dónde va cada barra, con el recubrimiento de las comprobaciones (hasta el cerco). `seccionPilarArmada` y `seccionVigaArmada` (las barras por su grupo, el cerco y sus ramas interiores, y el aviso de las barras a menos de su separación mínima), `alzadoVano` (los cuartos de la luz de CO2-a, con la superior y los cercos de cada zona y la posición de cada cerco), y `refuerzosDibujados` y `cercosDibujados` (los rectángulos (s, t) de una losa, en planta, con los ejes de las franjas del compilador). Un armado a medias (el borrador del formulario) dibuja lo que tiene.

**La ficha** (`app/src/editor/CroquisArmado.tsx`, en Propiedades):

- **Pilar:** la sección a escala, con el cerco y las barras de cada grupo en su color (esquinas, caras b, caras h o anillo), las cotas con su nombre y As y ρ.
- **Viga:** el alzado del vano entre sus apoyos (la superior corrida y la de cada zona de apoyo, la inferior, los cercos a su separación) y la sección de cada zona (una sola si las tres son iguales).
- **Losa:** el nervio de cada dirección de un reticular con sus barras y un metro de ábaco o de maciza con su parrilla (las X, de punta; las Y, por dentro, como las toma la comprobación).
- **Punzonamiento:** la planta del pilar con el perímetro crítico y los perímetros de cercos.
- El croquis sigue a lo que se escribe, sin aplicarlo (`armadoParcial`), y el grupo con el foco o bajo el ratón se resalta en él.
- **«Ampliar el dibujo»** (pilares y vigas): el mismo borrador en un diálogo, con el dibujo en grande y el formulario al lado.

**La planta** (`src/visor/armadoPlanta.ts`; vista `comprobacion` con `dibujo: "armado"`, por defecto en la app; «Aprovechamiento» deja la de CO6-d):

- **Losas:** cada refuerzo con su barra (de punta a punta), su línea de reparto (lo que cubre) y su rótulo («Ø12/200 · 2,40 m»), los inferiores en azul y los superiores en rojo; las zonas de cercos de los nervios, rayadas; la armadura base, en la leyenda; todo recortado con la losa. «Refuerzos»: las dos caras, la inferior o la superior.
- **Pilares:** la sección del tramo que llega a la planta en su huella, con el cerco y las barras a escala (y una marca de tamaño fijo, que se ve sin acercarse), y su armado rotulado.
- **Vigas:** el armado de cada vano a lo largo de él (la superior a un lado; la inferior y los cercos, al otro) y lo propio de cada zona de apoyo en su cuarto de la luz.
- **Punzonamiento:** el perímetro crítico (a 2·d) y los perímetros de cercos, cortados en el borde de las losas.
- El color de cada pieza sigue siendo el de su aprovechamiento.

**Los refuerzos y los cercos de una losa, uno a uno** (cambia CO6-a): cada uno tiene su id en las vistas (`<losa>/R<n>`, `<losa>/C<n>`: `idElemento`), así que un clic en la planta lo elige y abre la ficha de su losa con él a la vista, y un clic en su fila de la ficha lo elige en la planta. En la ficha se cambian sus barras y se quita (`sinElemento`); la zona sigue siendo la que se propuso.

**Validación:** `src/comprobaciones/dibujoArmado.test.ts` (las barras del armado, dentro del cerco y a su recubrimiento; las zonas y los cercos del vano; los ejes, los de `ejesArmado` del compilador en cualquier ángulo; los refuerzos en planta), `src/visor/comprobaciones.test.ts` (en cada planta: tantas barras como el armado de cada pilar y dentro de su huella, cada refuerzo con su id y sólo los de la cara pedida, cada vano rotulado, el perímetro crítico de cada unión, y un clic en un refuerzo lo elige) y `app/src/test/comprobacion.test.tsx` (el croquis sigue al borrador sin escribir nada, el editor ampliado, y elegir y quitar un refuerzo). A mano, en la app, con la vivienda. Los bancos de Chrome no se han pasado.

**Hallazgos:**

- **CO6-6:** dibujados, los refuerzos de las losas enseñan lo que el texto escondía: la propuesta deja refuerzos de 0,16 a 0,40 m de largo (una estación suelta que no cumple) y zonas que se pisan. Es de proponer (CO3-h, AB-5: agrupar e igualar las zonas), no del dibujo.
- **CO6-7:** `dibujoArmado.ts` repite la cuenta de `direccionEje1` del compilador en vez de importarla: lo carga el hilo principal de la app, que no lleva el compilador.

**Por decidir por el usuario:** CO6-e, si la planta abre con el armado (como queda) o con el aprovechamiento; CO6-f, qué más quiere a la vista (lo que no está: el armado en el 3D y en el alzado, el cuadro de pilares, hecho en §8.60, y los planos, A6; mover o estirar la zona de un refuerzo con el ratón y añadir uno a mano, hechos en §8.12).

### 8.12 CO6, los refuerzos de las losas: despiece, cotas y edición con el ratón (2026-11-22)

Lo primero de la lista de mejoras visuales que eligió el usuario tras §8.11: que la planta de refuerzos de las losas se pueda enseñar. Dibujada, la propuesta dejaba refuerzos de 2 a 40 cm de largo (CO6-6). El cálculo no cambia; **sí cambia lo que propone `fem armar` en las losas**, a sabiendas.

**El despiece al proponer (CO6-g; `armar/losas.ts`, `despiece`).** Son reglas de obra, que sólo añaden acero; el juez sigue siendo la comprobación del armado entero.

- **En los ábacos, uno por ábaco:** si alguna estación de un ábaco pide refuerzo en una armadura, el refuerzo es una parrilla en el ábaco entero (lo que cae en la losa), no en el trozo que falla. Las demandas llevan los ábacos de la losa como los usa el cálculo (`DemandasLosa.abacos`).
- **En los nervios y en una maciza,** el rectángulo que envuelve cada zona se alarga por cada punta el decalaje (el canto de la losa) más la longitud de anclaje de su barra (`computeAnchorage` del módulo de forjados, con su posición de adherencia: con Ø12 y HA-25, 0,49 m abajo y 0,69 m arriba), sin salir de la losa y hasta 1 m (`LARGO_MINIMO`). El anclaje depende del diámetro, que sale de dimensionar: se repite con el diámetro elegido (como mucho cuatro rondas; el diámetro supuesto sólo crece).
- **Se unen** dos rectángulos de la misma armadura que se tocan o se pisan si el que los envuelve a los dos no pasa de 1,2 veces lo que cubren (`HOLGURA_UNION`: los trozos seguidos de un nervio, los nervios vecinos de casi el mismo largo), y siempre si sus zonas se pisan de origen. Los que aun así se pisan (dos vanos seguidos) se cortan a mitad del hueco entre sus zonas: ningún refuerzo pisa a otro de su armadura y de su clase, y el solape entre los dos no se da.
- **Las puntas, a 5 cm** (`MODULO_LARGO`), hacia fuera, salvo las que llegan al borde de la losa o a un corte.
- **Las zonas de cercos,** igual: sin anclaje, de 0,5 m como mínimo y uniéndose hasta el doble de lo que cubren (`HOLGURA_UNION_CERCOS`: cuestan poco acero). La segunda pasada (tras los refuerzos) rehace las de su dirección con todo lo que ha pedido cercos, en lugar de añadir trozos sueltos.

**Lo que cambia** (`validacion/co/out_cambiosDespiece.txt`; las referencias congeladas de CO3 y CO4, regeneradas a sabiendas):

| Losa | Refuerzos | El más corto | Lo que cubren | Zonas de cercos |
|---|---|---|---|---|
| vivienda, L-CUB | 13 → 11 | 0,02 → 1,75 m | 138 → 214 m² | 10 → 9 |
| vivienda, L-CUB-S | 17 → 14 | 0,15 → 1,70 m | 105 → 175 m² | 15 → 12 |
| losa plana con sismo | 8 → 6 | 0,25 → 1,75 m | 11 → 25 m² | — |
| losa reticular | 16 → 14 | 0,15 → 2,05 m | 244 → 399 m² | 24 → 24 |

- Las bases, lo que cumple y los peores aprovechamientos no cambian (L-CUB sigue sin cumplir por el cortante junto a P2, 1,003).
- **El acero de los refuerzos sube:** en la vivienda, de 494 a 708 kg en L-CUB y de 239 a 402 kg en L-CUB-S (estimado con el intereje, sin patillas). Una parte es el anclaje, que antes no estaba y sin el que el refuerzo no se podía poner en obra; otra, el ábaco entero y las uniones; y en L-CUB-S, un Ø25 por nervio donde antes bastaba un Ø20, porque la zona de cercos de al lado, ahora de 0,5 m, cubre la estación que manda y le baja el canto útil.
- En el punzonamiento sólo cambia la cuantía de la losa sobre algunos pilares (ρl,mín/ρl baja y vEd/vRd,c baja hasta un 3 %): ninguna unión cambia de estado.

**Las cotas en la planta** (`cotasRefuerzo` en `dibujoArmado.ts`, `referenciasRefuerzo` en `armadoPlanta.ts`). Cada refuerzo se acota a lo largo de sus barras respecto a los pilares de su ancho (su punto, con 0,30 m de holgura) y a los ejes de las vigas que lo cruzan: si alguno cae dentro, por tramos desde él (un refuerzo superior sobre un pilar: «1,00 | 1,00»); si no, de cada punta al más cercano, hasta 2 m (un refuerzo de vano: lo que le falta hasta el eje del apoyo). Con más de tres dentro no se acota por tramos (se lee su largo).

**Lo que se ve.** El selector de la planta de losas es ahora «Se ve: Todo | Inferior | Superior | Cercos»: con una cara, sin los cercos; con «Cercos», sólo ellos.

**Con el ratón** (`src/editor/refuerzosPlanta.ts`, puro; `app/src/dibujo/refuerzos.ts`, el adaptador de la vista):

- **Estirar y mover:** con un refuerzo o una zona de cercos elegido, su zona se pinta con cinco asas: la del medio de cada lado lo estira y la del centro lo mueve entero. Un clic en un asa la coge y el clic siguiente la deja; arrastrarla, también. Lo que cambia va a 5 cm y ningún lado baja de 10 cm. Mientras, se ve la zona que quedaría con sus medidas.
- **Añadir:** «Añadir…» en la barra (refuerzo X o Y, inferior o superior; en un reticular, de los nervios o de los ábacos; o cercos de nervios X o Y) y dos clics en la planta, o una ventana: las esquinas opuestas de la zona, en la losa que hay debajo. Entra con Ø12 (uno por nervio o cada 200 mm) o cercos Ø6/150, elegido, para cambiarle las barras en la ficha.
- **Quitar:** Supr con uno elegido (o su × en la ficha). Tras quitar uno, lo elegido es la losa: los de detrás cambian de número.
- Esc suelta lo que se tiene a medias y, después, la herramienta de añadir. Cada cambio es un paso de deshacer y vuelve a comprobar la losa.

**Validación:** `armar/despiece.test.ts` (alargar, el mínimo, el borde de la losa, unir, cortar, y 200 casos al azar: deterministas, sin pisarse y con cada zona cubierta), `losas.test.ts` (lo propuesto en una maciza y en un reticular: ninguno corto, ninguno pisa a otro, las puntas al módulo y uno por ábaco; sigue cumpliendo, y con un puesto menos, no), `refuerzosPlanta.test.ts`, `dibujoArmado.test.ts` (las cotas), `src/visor/comprobaciones.test.ts` (lo que se ve), `app/src/test/refuerzos.test.ts` (el adaptador: coger y dejar un asa, arrastrar, añadir con dos clics y con una ventana, soltar) y `comprobacion.test.tsx` (Supr, «Añadir» y Esc). A mano, en la app, con la vivienda: estirar un refuerzo, añadir uno y quitarlo. Los bancos de Chrome no se han pasado.

**Hallazgos:**

- **CO6-8:** quitar un refuerzo con su × dejaba elegido el siguiente (los de detrás cambian de número). Ahora lo elegido pasa a ser la losa.
- **CO6-9:** las filas de la ficha de una losa repetían clave (varias filas con el mismo id, una por grupo de sección) y React lo avisaba miles de veces. Corregido.
- **CO6-10:** el refuerzo de una zona es el mismo en toda ella, el que pide su peor estación. Con zonas mayores (unidas, con anclaje) eso cuesta más acero: en L-CUB, una zona de vano de 8,1 × 11,5 m lleva un Ø25 por nervio entera. Escalonar el refuerzo dentro de una zona es lo siguiente que ahorraría acero.

**Decisiones, de Claude, confirmadas por el usuario el 2026-12-22 (`decisiones-por-confirmar.md`) (CO6-g):** el decalaje igual al canto de la losa; el mínimo de 1 m (0,5 m en los cercos); unir hasta 1,2 veces lo que cubren (2 en los cercos); en los ábacos, el ábaco entero; cortar sin solape los que se pisan; 5 cm. **Cortar sin solape, cambiado por el usuario el 2026-12-05:** los refuerzos que alargados se pisan se unen en uno continuo (§8.40).

**No hecho:** partir un refuerzo en dos con el ratón; enganchar las asas a los nervios, a los ábacos o a las caras de las vigas (van a 5 cm); los solapes y las patillas.

### 8.13 CO6, el despiece de las vigas por pórtico (2026-11-22)

Lo segundo de las mejoras visuales que eligió el usuario. El cálculo, las comprobaciones y lo que propone `fem armar` no cambian: el despiece sólo coloca el armado que ya hay.

**Los pórticos (`src/comprobaciones/porticos.ts`).** Un pórtico es una alineación de vigas de una planta.

- Dos vigas se siguen si acaban en el mismo punto (a 5 cm) o en el mismo pilar (hasta 0,6 m desplazadas, enrasadas a caras distintas) y su dirección cambia menos de 10°. Si hay varias candidatas, la más alineada.
- Cada viga está en un pórtico y sólo en uno; las que cruzan no se encadenan.
- Va de izquierda a derecha en planta (de abajo arriba, si es según Y). Una viga dibujada en el otro sentido va `invertida`: lo de su inicio queda a la derecha.
- Sus apoyos y sus vanos son los de `Consultas.viga` (las caras de los apoyos), en una sola coordenada a lo largo. Una viga en polilínea con un quiebro se dibuja estirada, con una marca en el quiebro.
- La misma alineación dibujada en una viga o en tres, una al revés, da el mismo pórtico (a 1e-9).

**El despiece (`despieceVigas.ts`, `despiecePortico`; reglas CO6-h; las patillas de los extremos, cambiadas en §8.55).** Del armado de cada vano (una armadura por cara y por zona) salen las barras una a una. Las reglas sólo alargan las barras más allá de donde la comprobación cuenta con ellas:

- **Inferior** (y la de piel): de cara a cara de los apoyos del vano, más su anclaje en cada uno.
- **Superior corrida:** pasa de un vano al siguiente si es la misma (n y Ø) y la barra no pasa de 12 m; si no, se ancla más allá de la cara. Donde la zona de un apoyo lleva otro diámetro, es sólo el montaje del centro y empieza un anclaje antes del fin de esa zona.
- **Superior de un apoyo:** lo que la zona (el cuarto de la luz) tiene de más sobre la corrida, o toda si es de otro diámetro. Cubre la zona y sigue el decalaje (z·cot θ/2, con z = 0,9·d y cot θ = 2, el del cortante) más su anclaje. Con vano a los dos lados, lo común pasa de uno a otro y lo que un lado tiene de más se ancla más allá de su cara. Dos iguales de zonas distintas que se pisan (un vano corto) son una.
- **El anclaje:** el básico a fyd (`lb,rqd`, CE A19 §8.4.3, con `computeAnchorage` del módulo de forjados), al alza a 5 cm. La cara superior de un canto de más de 25 cm, en adherencia deficiente (÷ 0,7).
- **En un apoyo extremo:** recta si cabe hasta el recubrimiento de su cara de fuera; si no, hasta ahí y una patilla, la mayor de 0,7·lb menos lo recto y 10 Ø. Si la patilla no cabe en el canto, se avisa.
- **Los cercos,** donde los pone `alzadoVano` (el primero a 5 cm de la cara), contados por tramos del mismo cerco, con su desarrollo estimado (el cerco, otro por cada par de ramas de más, una horquilla por la impar y dos ganchos de 10 Ø).
- **La medición:** una fila por barra y por tramo de cercos (n, Ø, largo, total y kg, a 7 850 kg/m³) y el acero por diámetro. El largo es lo recto más las patillas, sin descontar los doblados.

**En la app** (`app/src/editor/DespiecePortico.tsx`; pedido `portico` del worker, que no depende del armado).

- Con una viga elegida en Resultados · Comprobación, la pestaña «Pórtico» de abajo (o «Ver el pórtico» en la ficha) dibuja su alineación entera: los apoyos y los vanos a escala a lo largo, con el nombre y el aprovechamiento de cada vano.
- Cada barra, en su sitio (fina) y sacada a su fila con su marca, sus patillas y «nØ L=»; las superiores, arriba (en rojo) y las inferiores, abajo (en azul). Las de apoyo llevan debajo lo que sale a cada lado del eje de su apoyo.
- Los cercos, en su sitio y contados por tramos («25cØ6/150 (3R)»); las luces entre caras y el ancho de cada apoyo, acotados.
- Las secciones del vano elegido (junto a cada apoyo y en el centro, en el sentido del pórtico) y la tabla de despiece con el acero.
- Sigue a lo que se escribe en la ficha del vano elegido, sin aplicarlo; el campo con el foco resalta sus barras, y lo de los demás vanos va atenuado. Un clic en otro vano lo elige.

**Medido** (`validacion/co/medirPorticos.ts`, `out_medirPorticos.txt`, con el armado propuesto):

| | Vigas | Pórticos | Barras | De más de 12 m | Acero en vigas |
|---|---|---|---|---|---|
| Vivienda | 18 | 17 | 52 | 0 | 708,7 kg |
| Pórtico de las pruebas de las vigas | 10 | 10 | 50 | 0 | 652,8 kg |

En la vivienda sólo se encadenan VPG-2 y Z-CUB-S-2 (14,10 m, cuatro vanos); encadenar todas las vigas tarda 7 ms.

**Validación.**

- `porticos.test.ts`: cada viga en un pórtico, los apoyos y los vanos de `Consultas.viga`, la alineación partida en tres con una al revés y girada 90°, y los anclajes contra la fórmula.
- `despieceVigas.test.ts`: cada regla con sus números a mano sobre un pórtico de dos vanos y un voladizo, y 300 armados al azar en los que cada zona tiene al menos el acero de su armado, la inferior cubre el vano entero, nada sale del pórtico y ninguna barra pasa de 12 m.
- `src/visor/comprobaciones.test.ts`: el pedido `portico` es `porticoDe` y `datosDespiece`.
- `app/src/test/despiecePortico.test.tsx` y `comprobacion.test.tsx`: lo dibujado es lo de `despiecePortico`, sigue al borrador y un clic cambia de vano.
- A mano en la app con la vivienda. Los bancos de Chrome no se han pasado.

**Hallazgos.**

- **CO6-11:** con las zonas fijas de un cuarto de la luz (CO2-a), las superiores de los apoyos salen largas. Un 4Ø16 sobre un pilar en un vano de 3 m (HA-30, canto 30) llega a 1,95 m del eje: el cuarto de la luz (75 cm), 23 cm de decalaje y 82 cm de anclaje. Cortarlas por la envolvente de momentos las acortaría.
- **CO6-12:** en una viga plana de 30, la patilla de un Ø16 en un apoyo de 30 pide 35 cm y caben 24: se avisa (en la vivienda, una vez).
- **CO6-13:** cuando una viga apoya en otra, su apoyo se llama como esa viga, y la barra se ancla en su ancho como en un pilar.

**Decisiones, de Claude, confirmadas por el usuario el 2026-12-22 (`decisiones-por-confirmar.md`) (CO6-h):** el anclaje básico entero (sin reducirlo por el acero que sobra) y a 5 cm; el decalaje con cot θ = 2 (el del cortante: decidido por el usuario el 2026-12-05, §8.40); la inferior anclada entera también en los apoyos interiores (la norma pide allí 10 Ø, pero con el sismo esa cara puede traccionar); la patilla; la corrida pasante hasta 12 m; lo común que pasa sobre el apoyo; y, para encadenar, 10°, 5 cm y 0,6 m.

**No hecho:** cortar las barras por la envolvente de momentos (CO6-11); los solapes de una barra de más de 12 m (se avisa); dos capas; mover una barra con el ratón; el despiece en `fem` (hoy sólo está en la app); y los planos.

### 8.14 CO6 y CO1-f: Comprobación como espacio propio, el armado propuesto solo, las tres zonas de cercos de los pilares y los esfuerzos con el armado (2026-11-23)

De la primera prueba de uso de Resultados · Comprobación por el usuario (con la vivienda). Lo que pidió y lo que se ha hecho:

**Comprobación, espacio propio.** Deja de ser un modo de Resultados: es una pestaña de la barra superior (Modelo, Cargas, Resultados, Comprobación, Revisión), con su barra de herramientas (Pilares, Vigas, Losas y Punzonamiento como herramientas). La dirección antigua (`?espacio=resultados&modo=comprobacion`) lleva a él.

**El armado viene propuesto** (antes había que pulsar «Proponer»). Al llegar la tabla de un tipo con partes sin armado, el programa pide lo que falta en toda la obra (`armar` con `soloSinArmado`, los cuatro tipos) y lo escribe con la operación `armado`: un paso de deshacer. Una vez por cálculo (por huella) y sesión de la página: deshecho, no vuelve solo (están los botones). Si no cambia nada, no escribe. `ModoComprobacion` lleva `automatico` (por defecto, sí) para las pruebas de lo demás.

**El banco de armado.** El formulario del armado sale de Propiedades (estaba apretado en 360 px) al panel de abajo, en la pestaña «Armado»: a un lado el dibujo a escala de la pieza y al otro su formulario, con «Aplicar», «Proponer» y «Quitar». En una losa, la base, los ábacos, los refuerzos y los cercos van en columnas. Lo abre elegir una pieza en la planta, el doble clic en una fila de la tabla o «Editar el armado» de Propiedades, que se queda con el estado, las filas del módulo y los datos. Con una viga, el dibujo del banco es el despiece de su pórtico (§8.13: ya no es una pestaña aparte). Fuera «Ampliar el dibujo».

**Los cercos de los nervios, como puntos.** En la planta de las losas, cada cerco es un punto sobre el eje de cada nervio de su zona (`puntosCercos`, con los ejes de `nerviosLosa`; el primero, a media separación del principio); el contorno de la zona, a trazos. El rótulo lleva siempre las ramas («cØ6/150 (2R)»), y el campo «ramas» del formulario enseña en gris lo que vale vacío (2).

**CO1-f, los pilares en tres secciones y con tres zonas de cercos.**

- **Datos:** `armado.pilares.<pilar>.<planta>` gana `cercosPie` y `cercosCabeza` (opcionales); `cercos` son los del centro del tramo y, donde no se dan los de un extremo, también los de ese extremo. Los armados de antes valen igual.
- **Demandas:** `Consultas.pilar` da además la sección central del tramo flexible (`centro`), con los esfuerzos de cada caso a media altura (en los modos, interpolados entre los extremos de su barra: no tienen cargas a lo largo). `DemandasTramo.centro`.
- **Comprobar** (`comprobarTramo`): base, centro y cabeza, cada una con los cercos de su zona. En el centro, el cortante con todas sus demandas; el módulo, una vez (las reglas de sus cercos) y con las demandas cuyo momento pase del de los dos extremos (cargas a lo largo del pilar): sin ellas el diagrama es lineal y la flexión del centro queda cubierta por la de los extremos. La fila de la zona densificada del módulo (`stirrup-densification`, §9.5.3(4)) es sólo de los extremos.
- **Las zonas** (`zonasCercosPilar`, `dibujoArmado.ts`): junto a cada nudo, la mayor dimensión de la sección (§9.5.3(4)); junto al pie, además el solape de las barras si son de más de 14 mm (1,5·lb,rqd, `solapesPilar`). Al módulo de 5 cm. Con menos de 30 cm de centro, el tramo no tiene zona central (los tramos cortos entre cubiertas).
- **Proponer** (`aflojarCentro`): elegido el armado y aplicadas las reglas de obra (con cercos uniformes, como antes), los cercos de la tabla se quedan junto al pie y junto a la cabeza y el centro lleva la separación más abierta de 300, 250, 200, 180, 150 o 125 mm que no pasa de mín(15·Ø, la menor dimensión, 300) con la que todo sigue cumpliendo. Opción `zonasCercos: false`, lo de antes.
- **Lo que cambia** (`validacion/co/cambiosZonas.ts`, `out_cambiosZonas.txt`; referencia de CO1 regenerada a sabiendas): el armado longitudinal, lo que cumple y las filas que no son de cercos ni de cortante, idénticos (diferencia 0). En la vivienda, 23 de 36 tramos pasan de cØ6/100 a cØ6/180 con /100 en pie y cabeza (los otros 13 son tramos cortos); un tramo de 3,10 m, de 31 cercos a 20. En el edificio con viento, los 27; con sismo y mucha carga, 4 de 13 (en los demás el cortante del centro no deja abrirlos).
- **Dibujo:** junto a la sección, el tramo en alzado entre las caras de sus nudos, con cada cerco en su sitio (`alzadoPilar`) y cada zona acotada y rotulada con sus cercos contados.

**Los esfuerzos, con el armado** (pedidos `esfuerzos-portico` y `esfuerzos-pilar` del worker, con el banco abierto): las envolventes de las situaciones de ELU, que son las de `envolventePieza` (las de Resultados · Diagramas) en la coordenada del dibujo.

- **Pórtico:** bajo el despiece y a su misma escala, la envolvente de M (lo positivo, hacia abajo y en el azul de la inferior; lo negativo, en el rojo de la superior) con el pico de cada tramo, y la de V al marcarla. Una viga dibujada al revés va en el sentido del pórtico, con su cortante cambiado de signo.
- **Pilar:** junto al alzado del tramo y a su misma altura, las de N, My y Mz, con el mínimo y el máximo en el pie y en la cabeza.

**Validación.**

- `comprobar/pilares.test.ts`: la identidad con el módulo llamado a mano (ahora con la llamada del centro) y la prueba nueva de las tres secciones (cada fila es la peor de las tres, cada una con sus cercos).
- `armar/pilares.test.ts`: con zonas y sin ellas, el mismo armado longitudinal y los mismos cercos en los extremos; el centro, el más abierto que cumple; comprobado como armado del proyecto da lo mismo.
- `dibujoArmado.test.ts`: las zonas, el alzado con cada cerco y los puntos de los cercos de los nervios.
- `src/visor/comprobaciones.test.ts`: la geometría del tramo y los dos pedidos de esfuerzos, punto a punto con el pedido `viga`.
- `app/src/test/comprobacion.test.tsx`: la propuesta automática (una vez por cálculo), el banco, el alzado del pilar con sus esfuerzos y la envolvente bajo el pórtico.
- A mano en la app con la vivienda. Los bancos de Chrome no se han pasado; el de CO6 (`validacion/co6/chrome.ts`) está sin adaptar a la pestaña nueva ni a la propuesta automática.

**Lo que no se ha hecho de lo que pidió el usuario.**

- **La losa de cimentación sin refuerzos y con la base «grande».** No es que el programa intente cubrirlo todo con la base: la base es la cuantía mínima del módulo (CE A19 §9.2.1.1, ec. 9.1: As,mín = W/(0,8·h)·fctm,fl/fyd) donde la cara tracciona, que en una losa de 60 cm de HA-30 son 833 mm²/m por cara y dirección: Ø12/125. Con ella todo cumple al 0,56 y no hace falta ningún refuerzo. Lo que suele hacerse (la nota de §9.2.1.1(1): 1,2 veces lo que pide el ELU, con la mínima geométrica por debajo) daría una base menor con refuerzos, pero es cambiar una regla de la norma en el adaptador: **lo decide el usuario** (CO3-k). **Decidido y hecho el mismo día, como opción de la obra: §8.15.**
- **Las vigas ya se comprueban en tres zonas** (los cuartos de la luz junto a los apoyos y el centro, CO2-a), con `superiorInicio`, `superiorFin`, `cercosInicio` y `cercosFin`. Lo que pasa es que la propuesta no abre los cercos del centro como ahora en los pilares: por hacer (CO2-i).
- El cuadro de pilares (hecho en §8.60), el armado en el 3D y los planos.

**Decisiones, de Claude, confirmadas por el usuario el 2026-12-22 (`decisiones-por-confirmar.md`).**

- **CO1-f:** las zonas (la mayor dimensión; el solape en el pie con Ø > 14, con α6 = 1,5), el centro mínimo de 30 cm, las separaciones del centro y que la flexión del centro sólo se compruebe con cargas a lo largo del pilar (**cambiado en §8.45:** se comprueba siempre).
- **CO6-i:** la propuesta automática al entrar (una vez por cálculo; escribe en el proyecto, deshacible). En un edificio grande tarda lo que «Toda la obra» (un minuto o más en el edificio objetivo con sismo), con el worker ocupado.
- **CO6-j:** el formulario, en el panel de abajo y no en un diálogo aparte; un clic en la tabla elige y el doble clic abre el armado.

### 8.15 CO3-k: la armadura mínima reducida de las losas de cimentación, como opción de la obra (2026-11-23)

Decidido por el usuario («Sí, como opción») tras ver que su losa de cimentación de 60 cm salía con la base Ø12/125 y sin refuerzos (§8.14). Por defecto, nada cambia.

**El dato:** `obra.armado.minimaReducidaCimentacion` (`true` o `false`; por defecto, no). Fuera de la huella: no cambia el cálculo.

**La regla** (`comprobar/losas.ts`). Sólo en una losa de cimentación y sólo en las secciones que no llegan a la armadura mínima del módulo (CE A19 §9.2.1.1, ec. 9.1). Allí, la fila `as-min` del módulo se sustituye por las dos de la alternativa del mismo apartado (la que el módulo de Concreta deja al proyectista, `cuantiaMinima.ts`):

- **`as-min`, el suelo geométrico:** As ≥ 0,9 ‰ de la sección bruta por cara y dirección con B500 (1,0 ‰ con menos): la mitad de la cuantía geométrica de las losas de la tabla 42.3.5 de la EHE-08, que el CE ya no trae. Es una regla de armado: la cumple la base.
- **`as-min-elu`:** As ≥ 1,2 veces la necesaria en ELU, comprobada como 1,2·MEd ≤ MRd. Del lado seguro: MRd es cóncavo en As, así que la armadura necesaria no pasa de As·MEd/MRd. Depende de la demanda, como la flexión: lleva la franja, la estación y la combinación de su momento.

Donde la sección sí llega a la mínima del módulo, sus filas son las de siempre.

**Proponer** (`armar/losas.ts`). La fila `as-min-elu` cuenta como demanda: la base es la primera de la tabla que cumple el suelo (y las demás reglas), y donde 1,2·MEd pasa de MRd van refuerzos, como donde no llega la flexión (`estacionesQueFallan`).

**Medido** (`validacion/co/medirMinimaReducida.ts`, `out_medirMinimaReducida.txt`): una losa de cimentación de 13 × 13 m bajo la losa plana de 3 × 3 pilares a 6 m, HA-25.

| | Sin la opción | Con la opción |
|---|---|---|
| 60 cm, cargas de vivienda | base Ø12/150, 1 refuerzo, 4 004 kg | base Ø12/200, 4 refuerzos, 3 016 kg (−25 %) |
| 60 cm, muy cargada (CM 12, Q 20) | base Ø12/150, 6 refuerzos, 4 524 kg | base Ø12/200, 14 refuerzos, 4 591 kg (+1,5 %) |
| 80 cm, muy cargada | base Ø16/200, 6 refuerzos, 5 387 kg | base Ø12/150, 6 refuerzos, 4 250 kg (−21 %) |

En la de 60 cm muy cargada no cumple el cortante con ninguna de las dos (la sección no basta); con mucha carga, la base menor se compensa con refuerzos y el acero no baja.

**En la app.** En el banco de armado de una losa de cimentación, la casilla «Armadura mínima reducida en las losas de cimentación de la obra», con lo que es y a quién le toca decidirlo; marcada, «Proponer» da la base menor. La escribe la operación `obra`.

**Los datos de armado de la obra, en cada pedido.** Cambiar un dato de la obra reabría el proyecto en el worker y daba los resultados por desactualizados. Ahora `obra.armado` va con los pedidos de comprobación (`datos`, en `comprobaciones`, `comprobacion`, `portico`, `armar` y la vista `comprobacion`; `Sesion.datosArmado`), como el armado, y no reabre nada (`soloFueraDelWorker`). Lo ya comprobado se guarda por armado y por esos datos.

**Aviso** `comprobacion/minima-reducida` (info), con las losas de cimentación a las que se aplica. La skill lo explica y prohíbe al agente activarla por su cuenta.

**Validación.**

- `losas.test.ts`: fuera de una losa de cimentación, o con un armado que ya llega a la mínima del módulo, las mismas filas; con la opción, la base es la primera que llega al suelo, las filas `as-min-elu` son 1,2 veces la flexión de su mismo grupo y todo cumple; lo propuesto con la opción no cumple sin ella (le falta la mínima del módulo); una base bajo el suelo falla, y las estaciones que piden refuerzo son más que las de la flexión sola.
- `src/visor/comprobaciones.test.ts`: los datos en el pedido rehacen lo comprobado sin reabrir.
- `app/src/test/armado.test.tsx`: los datos de armado de la obra no reabren el proyecto; lo demás de la obra, sí.
- A mano en la app, con una obra con losa de cimentación: la casilla, «Proponer» (de Ø12/150 con 1 refuerzo a Ø12/200 con 4) y el estado, que sigue en «Calculado».

**Confirmado por el usuario el 2026-12-22** (CO3-k): el suelo (0,9 ‰; con B400, 1,0 ‰) y que la opción sea de toda la obra y sólo de las losas de cimentación (no de las zapatas ni de las demás losas).

### 8.16 CO6: lo que pasa al proponer, las hipótesis, el punzonamiento de los pilares de borde, los nervios y las losas en 3D (2026-11-23)

De la segunda prueba de uso de Comprobación con la vivienda. El cálculo, las comprobaciones y lo que se propone no cambian.

**El parpadeo de la vista al proponer.** «Proponiendo…» aparecía en la barra de herramientas mientras se proponía: con la barra llena, el grupo cambiaba de ancho, la barra se recolocaba y la zona de vistas cambiaba de tamaño. «Proponer armado» sale de la barra (el armado viene propuesto solo, §8.14) y va encima de la tabla de Comprobaciones, con el «Proponiendo…» reservado en su sitio. Medido en Chrome: al proponer, los lienzos no cambian de tamaño; sólo la leyenda y Propiedades.

**«Proponer» en una pieza dice lo que ha hecho.** Si lo propuesto es lo que ya tenía, no se escribe nada (ni un paso de deshacer) y el banco dice por qué: en el punzonamiento, «No hace falta armadura de punzonamiento: P11 cumple sin ella (vEd/vRd,c = 0,86 ≤ 1)»; si no hay propuesta, el motivo. Si cambia, «Armado propuesto en …».

**Las comprobaciones, en el banco.** Bajo el armado de la pieza, sus filas (las que no cumplen primero), lo que no se comprueba y, en el punzonamiento, las **hipótesis de partida** (`FichaComprobacion.hipotesis`, de `comprobaciones/punzonamiento.ts`, con los números de la cara que manda): la demanda (lo que la losa pasa por su huella, la combinación y VEd; lo de las vigas no cuenta), la cara que tracciona y el área cargada, la posición y por qué (las distancias de cada cara al borde frente a c∥/2 + π·d), d y de dónde sale, u1 a 2·d (y el eficaz), β de la fórmula general, la armadura de flexión que cuenta (en el ancho del pilar más 3·d), el ábaco en un reticular, el terreno en una de cimentación y si hace falta armadura (vEd frente a vRd,c). También en Propiedades.

**Los pilares de borde y de esquina en el punzonamiento.** Con zunchos de borde por su eje (lo corriente, como en la vivienda), la losa no les pasa nada por su huella (CO4-3) y no salían en ninguna parte: un clic en su ábaco no daba nada. Ahora:

- `demandasPunzonamiento` da también `sinUnion`: cada pilar cuyo centro cae en una losa maciza o reticular de la planta (o en el ancho de una de sus vigas) sin unión por su huella, con las vigas en cuyo ancho cae y el motivo. `comprobarPunzonamientos` lo pasa con el canto útil del armado de la losa junto al pilar (o, sin armado, el canto menos el recubrimiento y un Ø12), y `fem comprobar` lo da en `punzonamientoSinComprobar`.
- En la app son partes «No se comprueba» (`origen: "no-aplica"`, gris): no cuentan en el resumen, la ficha y el banco dicen por qué (lo que les llega es el cortante de esas vigas, que se comprueba en Vigas, y el de la losa junto a ellos, con sus franjas en la cara de las vigas, en Losas) y la planta dibuja su perímetro crítico a puntos, a 2·d, sólo como referencia (estilo `armado-critico-sin`).
- **Un clic en un ábaco es un clic en su pilar** (`abacosDePilares`), también si el centro del pilar cae justo en el contorno del ábaco (los de borde y de esquina: a 1 cm).

En la vivienda: 12 uniones comprobadas y 15 que no se comprueban (P1, P7, P10, P14, P18, P22 y P23 en CUB; P4, P17, P20 y P21 en CUB-S; P15 y P19 en las dos), todas por los zunchos o las vigas en cuyo ancho caen.

**Los nervios del reticular, en la planta de Losas.** Los ejes de los nervios en la zona aligerada (`nerviosLosa`, por su punto de paso; estilo `armado-nervio`), bajo los refuerzos y los cercos: se ve qué nervios lleva cada refuerzo por nervio.

**El armado de las losas en el 3D** (`src/visor/armadoLosas3d.ts`, pedido `armado-losas-3d`): con Losas y «Armado», la vista 3D dibuja cada refuerzo barra a barra en la cota de su cara (a un recubrimiento de la cara de arriba o de la de abajo; los superiores en rojo y los inferiores en azul) y el contorno de lo que cubre, recortado con la losa. Una armadura por separación, una barra cada separación; una por nervio, una barra en el eje de cada nervio paralelo a ella. La cara de arriba es la cota de la planta más el desnivel, como el sólido. Va con la estructura de los diagramas del 3D, sobre el modelo en alámbrico; la base no se dibuja.

**Validación:** `src/visor/comprobaciones.test.ts` (los pilares sin unión son los de `transmitidoPilar` nulo, con su motivo, su d y sus hipótesis; las uniones comprobadas traen las suyas; en la planta del punzonamiento ningún ábaco se queda sin su pilar; el 3D, con los superiores por encima de los inferiores y una sola cara si se pide) y los tests de DOM de la app; a mano en la app con la vivienda (Chrome: el clic en un ábaco de borde, «Proponer» en P11, el 3D de las losas, los nervios). Los bancos de Chrome no se han pasado.

### 8.17 CO6: el banco de armado rehecho, los esfuerzos con su combinación y el armado de las losas en tablas (2026-11-23)

De la tercera prueba de uso de Comprobación con la vivienda. El cálculo, las comprobaciones y lo que se propone no cambian.

**El banco, a lo ancho.** Antes, el dibujo a un lado y, en una columna de 390 px, el formulario con las comprobaciones debajo: con la pantalla ancha quedaba medio panel vacío. Ahora:

- arriba, una cabecera fija con la pieza, su estado, su armado en una línea y «Aplicar», «Proponer» y «Quitar» (con «Cambios sin aplicar» si los hay);
- debajo, tres columnas: el dibujo, el armado y las comprobaciones; con sitio (más de 1500 px), cada una se desplaza por su cuenta, así que el dibujo sigue a la vista al bajar por las comprobaciones; con menos, las comprobaciones pasan debajo a todo el ancho;
- en una viga, el despiece del pórtico a la izquierda con las comprobaciones y los esfuerzos del vano debajo, y el formulario a la derecha;
- **las comprobaciones, en una tabla ancha:** la comprobación con su artículo, dónde, la combinación y el aprovechamiento con su barra; la que manda, marcada.

**De qué combinación salen los esfuerzos de un pilar.** `esfuerzos-pilar` da además las `ternas` del tramo (las de `fem consultar pieza`): bajo las envolventes, en la cabeza y en el pie, la combinación del N mínimo, del N máximo y de los mayores |My| y |Mz|, cada una con sus N, Vy, Vz, My y Mz concomitantes (con «±», los signos pésimos del sismo).

**El torsor y el axil de las vigas.** `esfuerzos-portico` da también las envolventes de T y de N (dos casillas más bajo el despiece; en una viga invertida, T cambia de signo como V), los extremos de cada vano con su combinación (`vanos`) y las vigas cuyo axil no tiene valor (`axilSinValor`: van en un diafragma rígido). El banco dice en una línea el mayor |T| con su combinación y el axil, y da la tabla de los extremos del vano (My máx., My mín., Vz y T) con N, Vz, T y My de cada uno.

**El armado de una losa, en tablas** (antes, una rejilla de tarjetas con 8 grupos, 14 refuerzos y 12 zonas de cercos): la armadura base en una tabla (una fila por dirección, de los nervios y de los ábacos; la inferior y la superior, en columnas) y, a su lado, los refuerzos o los cercos de los nervios en dos pestañas, una fila cada uno (número, armadura, zona, barras y «×»). Los refuerzos van por cara y dirección, con un filtro (todos, inferiores, superiores); el elegido en la planta abre su pestaña.

**La vista con el panel grande.** El panel de abajo no pasa de dejar unos 300 px a las vistas (antes, 260 px contando las barras: quedaban ~140 y la planta no se leía), también con un alto guardado con la ventana más grande (`max-height`). Vale para todos los espacios.

**El pilar elegido en la planta.** Las barras y el cerco dibujados en su huella iban con el `objeto` del pilar: elegido, cada barra llevaba su halo y se pisaban. Ahora sólo lo llevan la huella y los rótulos.

**Validación:** `src/visor/comprobaciones.test.ts` (las ternas son de la envolvente del tramo y su N mínimo y máximo, los de ella; T y N en el pórtico y los extremos de cada vano con sus seis esfuerzos; las marcas de las barras, sin objeto) y `app/src/test/comprobacion.test.tsx` (las columnas de la tabla ancha, las ocho ternas, la tabla de la base, los esfuerzos del vano y las cuatro casillas); a mano en la app con la vivienda. Los bancos de Chrome no se han pasado.

### 8.18 CO6: los refuerzos sobre sus nervios, los casetones de fondo y los dibujos del pórtico y del pilar (2026-11-23)

De la cuarta prueba de uso de Comprobación con la vivienda: en la planta de las losas, los refuerzos «no coinciden con los nervios» (una barra por el medio de su zona, que con un número par de nervios cae en un casetón, y un rectángulo con los bordes a mitad de casetón), y los dibujos del pórtico y del pilar «no se ven profesionales». El cálculo, las comprobaciones y lo que se propone no cambian: sólo cómo se dibuja.

**La planta de las losas** (`src/visor/armadoPlanta.ts`):

- **los casetones, de fondo** (`casetonesLosa` en `src/compilador/abacos.ts`: la retícula del sólido, recortada con la losa y sin los que tocan un ábaco, una viga o un pilar), en lugar de los ejes de los nervios: los nervios son lo que queda entre ellos. Se apagan con «Casetones: Sí | No» en la barra (`reticula: false` en la vista);
- **un refuerzo por nervio, con una barra sobre el eje de cada nervio que arma** (`nerviosDeRefuerzo`: los ejes de `reticulaLosa` que caen en su ancho), unidas por la línea de reparto con un punto en cada nervio; sin el rectángulo de su zona, que era lo que no casaba con la retícula. El rótulo dice cuántos nervios: «3 nervios · 2Ø12 por nervio · 5,11 m», y va, con las cotas, sobre el nervio más cercano al medio;
- los refuerzos a una separación (una maciza, la parrilla de un ábaco) y uno por nervio que no cubre ninguno (dibujado a mano en un casetón) siguen como antes: la zona, una barra y la línea de reparto.

**El despiece del pórtico** (`app/src/editor/DespiecePortico.tsx`):

- el eje de cada apoyo, de arriba abajo, une el alzado, las barras, las cotas y las envolventes;
- **las envolventes, continuas:** los tramos se unen en una curva (antes, cada tramo cerraba en la cara de su apoyo y quedaba un hueco del ancho del pilar), con la escala según lo que hay a cada lado del cero (un esfuerzo de un solo signo ya no gasta media banda), cada banda en su recuadro y su título con las combinaciones aparte;
- **los picos, sin pisarse:** de mayor a menor, uno no se rotula si pisa a otro mayor (los dos lados de un apoyo daban «−23 29» encimados); cada uno, con su punto;
- **bajo el cursor,** la sección del pórtico: una línea de arriba abajo, su x y, en cada banda, el mínimo y el máximo de la envolvente en ella (interpolados).

**El croquis del pilar** (`app/src/editor/CroquisArmado.tsx`; la sección, también la de las vigas):

- las cotas de la sección, con su línea y sus topes («h = 30», «b = 30»);
- los esfuerzos del tramo: la escala va de lo menor a lo mayor con el cero dentro (antes, simétrica: el axil, siempre de compresión, ocupaba media banda), con la línea del cero, los niveles de la cabeza y del pie, la banda entre el mínimo y el máximo, lo que hay hasta el cero más suave y un punto en cada extremo.

**Validación:** `src/compilador/nervios.test.ts` (los casetones caen en la losa, fuera de los ábacos y de lo macizo, y ningún eje de nervio los atraviesa), `src/comprobaciones/dibujoArmado.test.ts` (los nervios de un refuerzo) y, a mano en la app con la vivienda, la planta de las losas con y sin casetones, el pórtico de Z-CUB-S-2 con sus cuatro envolventes y el cursor, y el tramo de P8. `validacion/co6/planta.ts` saca la planta con el armado a PNG desde Node. Los bancos de Chrome no se han pasado.

**No hecho:** el 3D de las losas sigue como estaba. El enganche de los lados a la retícula al editar con el ratón, en §8.19.

### 8.19 CO6: lo que va por nervios, enganchado a los nervios al editarlo con el ratón (2026-11-23)

Lo que quedaba de §8.18: al estirar, mover o añadir en la planta un refuerzo por nervio o unos cercos de nervios, sus lados transversales iban a 5 cm, así que una zona podía acabar en cualquier punto de un casetón. El cálculo y lo que se propone no cambian.

- **Los lindes** (`lindesNervios` en `src/editor/refuerzosPlanta.ts`): el punto medio entre cada dos ejes de nervio seguidos (la mitad del casetón, que es donde acaban las franjas de armado de un reticular y las zonas que se proponen) y los bordes de la losa (la coordenada transversal de los vértices de su contorno): lo que llega al borde acaba en él. Entre dos lindes seguidos de la retícula hay un nervio.
- **A quién se aplica** (`porNervios`): a un refuerzo de n barras por nervio que no es de los ábacos y a los cercos de los nervios. Los de una maciza, los de los ábacos y los que van a una separación siguen a 5 cm.
- **Estirar un lado transversal** lo lleva al linde más cercano que deja al menos un nervio dentro; **el centro** mueve la zona de linde en linde con su ancho (una que no cuadraba queda con su lado t0 en un linde); **una nueva** coge los nervios entre sus dos esquinas y, como poco, el nervio en el que caen. A lo largo de las barras, a 5 cm como antes.
- El rótulo del cursor y el de la zona dicen cuántos nervios coge: «3,00 × 3,20 m · 4 nervios».

**Medido en la vivienda:** de los lados transversales de lo propuesto por nervios, 58 de 70 están ya en un linde de la retícula; los otros 12 son bordes de la losa (10 cm o 8,5 cm más allá del último linde) o entrantes de su contorno. Con los bordes como lindes, los 70 están en uno: estirar lo propuesto no lo descuadra.

**Validación:** `src/editor/refuerzosPlanta.test.ts` (los lindes, a quién se aplica, estirar, mover y añadir) y `app/src/test/refuerzos.test.ts` (el adaptador de la vista, con un reticular: un refuerzo por nervio, uno de ábacos, uno nuevo y unos cercos). En la app con la vivienda sólo se ha visto que la pantalla carga y elige un refuerzo sin errores: **estirar con el ratón no se ha probado a mano** (en el panel del navegador, la planta queda demasiado pequeña para coger un asa). Los bancos de Chrome no se han pasado.

**No hecho:** los huecos de la losa no cuentan como bordes; a lo largo de las barras no se engancha a nada.

### 8.20 CO6: el armado de las losas en el 3D se elige y se resalta; la armadura base y la retícula, a voluntad (2026-11-23)

> **Cambiado el 2026-12-25:** en el 3D, las losas llevan sus barras de verdad dentro del hormigón translúcido, como los pilares y las vigas (`armado-3d.md` §1). `armadoLosas3d.ts` y su pedido ya no están.

De la quinta prueba de uso: en el 3D del armado de las losas no se podía elegir un refuerzo ni se veía cuál estaba elegido, y ni en la planta ni en el 3D se podía poner la armadura base o quitar la retícula del reticular. El cálculo, las comprobaciones y lo que se propone no cambian.

**Por qué no se elegía:** los refuerzos iban al 3D como líneas sin identidad (la estructura de los diagramas de las barras), así que un clic sólo podía dar la losa de detrás y lo elegido en la tabla no tenía qué resaltar.

- **Cada línea, con su objeto** (`Diagramas3D.objetos`, `objetoLinea`; `src/visor/armadoLosas3d.ts`): el refuerzo `<losa>/R<n>` o los cercos `<losa>/C<n>`, los ids de la planta. En el 3D (`app/src/vistas/vista3d.ts`), un clic en una línea elige su objeto antes que la pieza de detrás (`diagramaEn`), y lo elegido —con un clic en el 3D, en la planta o en la tabla de refuerzos— se pinta encima en el color de la selección.
- **Los cercos de los nervios, también en el 3D:** el contorno de cada zona, a media altura de la losa y en su color (`CLASE_CERCOS`); con «Se ve: Cercos», sólo ellos (antes, nada).
- **«Base: No | Sí»** (por defecto, no: es de toda la losa y sigue en palabras en la leyenda), en la planta y en el 3D (`baseDibujada` en `src/visor/armadoBase.ts`, común a los dos): en un reticular, una línea por cada nervio paralelo a la armadura, en su zona aligerada; en una maciza, una barra cada separación de lado a lado, recortada con la losa (con más de 80, una de cada pocas). Más fina y más tenue que los refuerzos, y sin objeto: un clic en ella elige la losa. Las dos caras de una dirección caerían en la misma línea, así que la inferior va 3 cm a un lado de su sitio y la superior al otro. Sigue a «Se ve» (una cara, la suya).
- **«Retícula: Sí | No»** (antes «Casetones», y sólo con algún reticular en el proyecto): en la planta, los casetones de fondo, como en §8.18; en el 3D sólido o translúcido, el sólido de los reticulares sin sus casetones (`OpcionesSolido.casetones`, pedido `solido` con `casetones: false`, con su propia copia en la sesión). En alámbrico no hay retícula que quitar.

**Validación:** `src/visor/armadoBase.test.ts` (la base de una maciza con hueco y de un reticular, el salto con muchas barras, el objeto y la clase de cada línea del 3D, la base sin objeto, y el sólido sin casetones: el volumen de la maciza de su canto), con `comprobaciones.test.ts`, `solido.test.ts` y `diferida.test.ts` sin cambios. En la app con la vivienda: un clic en un refuerzo en el 3D lo elige, lo resalta y abre el armado de su losa; «Base: Sí» pinta la base; en translúcido, «Retícula: No» deja la losa lisa. `validacion/co6/planta.ts … --base` saca la planta con la base. Los bancos de Chrome no se han pasado.

**No hecho:** elegir con ventana en el 3D no coge refuerzos; los refuerzos no se estiran ni se añaden en el 3D (eso, en la planta); la parrilla de los ábacos no se dibuja como base.

### 8.21 CO6: el punzonamiento en el 3D (2026-11-23)

> **Cambiado el 2026-12-25:** la superficie crítica va en todo el canto y en el plano de los forjados inclinados, con las ramas de los cercos, dentro del hormigón translúcido (`armado-3d.md` §1; `src/visor/punzonamiento3d.ts`).

De la misma prueba de uso que §8.20: con Punzonamiento a la vista, el 3D enseñaba sólo el modelo, sin nada del punzonamiento, y un clic sólo podía dar el pilar. El cálculo, las comprobaciones y lo que se propone no cambian.

- **Lo que se dibuja** (`punzonamiento3D` en `src/visor/armadoPlanta.ts`, pedido `punzonamiento-3d`): de cada unión de un pilar con una losa, en todas las plantas, lo que la planta dibuja: su perímetro crítico, a 2·d de la cara del pilar, y sus perímetros de cercos, recortados con las losas de su planta, 1 cm por encima de la cara de arriba de su losa (con su desnivel) para que el sólido no los tape.
- **El color del perímetro crítico, el de su aprovechamiento** (`Diagramas3D.colorLinea`): verde, ámbar, rojo, o gris si no tiene armado o no se comprueba; los perímetros de cercos, en el color de los cercos. La leyenda dice cuáles hay.
- **Se elige:** cada línea lleva su unión por su clave (`<pilar>/<planta>`) y su pilar (`piezaObjeto`). Un clic en un perímetro elige esa unión y abre su armado (Comprobación busca ahora lo elegido también por su clave, no sólo por su pieza); un clic en el pilar sigue eligiendo el pilar. Elegida la unión, o su pilar desde la planta o la tabla, sus perímetros se resaltan.

**Validación:** `src/visor/comprobaciones.test.ts` (una unión dibujada por parte de la tabla, con su clave y su pilar; el objeto, la clase y el color de cada línea; las líneas, horizontales). En la app con la vivienda: los doce perímetros críticos sobre sus losas con su color y la leyenda; un clic en un pilar abre su unión y resalta su perímetro. **Un clic justo en un perímetro no se ha probado a mano** (va por el mismo camino que los refuerzos de §8.20, que sí). Los bancos de Chrome no se han pasado.

**No hecho:** elegido un pilar con uniones en dos plantas, se resaltan las dos; los perímetros no llevan rótulo en el 3D (el armado y el aprovechamiento, en la planta y en la tabla).

### 8.22 Proponer el armado del edificio de 7 plantas con el sismo: la memoria y las zapatas (2026-11-24)

Con los ejemplos de la app al día (viento, sismo e imperfección del programa), el edificio de 7 plantas (80 pilares por planta, 22 573 barras, 69 600 láminas, 17 casos y 21 modos) tumbaba la pestaña al proponer el armado de toda la obra en Comprobación. En la CLI, cada tipo por separado terminaba, pero las zapatas no acababan en 5 minutos y `fem armar` entero pasó de 17 GB. Lo propuesto y lo comprobado no cambian ni un byte (comparado con el código de antes en un árbol de trabajo aparte: 6 zapatas, 100 vigas y 2 losas del edificio).

**La memoria** (medida en Node, el mismo motor de JavaScript que Chrome, con `--expose-gc`, tras liberar lo que no se retiene): el edificio calculado ocupa 235 MB; tras proponer los pilares, 335 MB; las vigas dejaban 4 GB y las losas 3,5 GB. El worker de Chrome no pasa de unos 4 GB.

- **Las vigas:** `EsfuerzosPiezas` guardaba el diagrama de cada barra en cada caso, con y sin los pares de la losa (700 000 diagramas, 3,1 GB), y `DiagramasBarras` las cargas convertidas de cada barra y caso (372 000, 358 MB), además de los saltos de la losa de cada barra (184 MB). Con los casos del programa, los casos se habían triplicado. Ahora se guarda sólo lo de las últimas barras pedidas (`Recientes`, `src/motor/recientes.ts`: 1 024 barras con sus diagramas, 4 096 con sus saltos y con sus cargas); lo de las demás se rehace con las mismas cuentas. Quien los lee va pieza a pieza (cada barra con todos sus casos y combinaciones seguidos), así que casi nunca se rehacen: proponer las 581 vigas tarda lo mismo (74 s) y deja 577 MB en vez de 4 GB.
- **Las losas:** el evaluador SPR de cada caso del cálculo guardaba lo de cada planta por la que se pasaba (unos 450 MB por planta), y sólo se soltaba el de los modos al cambiar de planta (VS4). Ahora `CasosEfimeros` suelta también los de los casos del cálculo al cambiar de planta (`porPlanta`; no entre medias, como los modos), y existe también sin el sismo del programa. Lo que se combina por planta (los mapas, las estaciones de las franjas) ya se guardaba aparte, así que volver a una planta casi nunca los rehace. `Cortes.soltarCasos` quita además la entrada de un elemento sin ningún caso guardado.
- **Toda la secuencia de «fem armar»** en un proceso (pilares, vigas, losas, punzonamiento y zapatas): tras las losas, de 3,5 a 1,9 GB de montón y de 7,4 a 4,5 GB de memoria del proceso. Lo que queda es de la última planta (sus evaluadores), los cortes y la geometría de los campos, que no crecen con las plantas. (Con una sola llamada a `gc()`, el montón cuenta restos sin recoger: una instantánea, que recoge entero, no deja nada fuera de las consultas.)

**Las zapatas** (`armar/zapatas.ts`, `comprobar/zapatas.ts`): con el sismo, cada pilar tiene 90 combinaciones GEO y 128 de ELU, con sus ternas de signos pésimos (538 y 576), así que una comprobación entera son 1 652 llamadas al módulo de zapatas (0,74 ms cada una). Proponer una zapata tardaba unos 10 s y las 80, unos 13 minutos.

- **Lo que se hacía dos veces:** tras una comprobación que corta en la primera fila que falla y no falla ninguna, se repetía entera, y era la misma (con `parar`, sólo cambia lo que pasa a partir de una fila que falla). Ya no se repite.
- **Lo del terreno, una vez por zapata:** la presión, la excentricidad, el vuelco y el deslizamiento no dependen de las parrillas, así que las zapatas que sólo cambian de parrilla repetían esas llamadas (las dos terceras partes de una comprobación entera). Se guardan por pilar con la entrada sin las parrillas, sólo cuando las parrillas no pueden hacer que el módulo la rechace.
- **Resultado:** de unos 10 s a unos 2,5 s por zapata (6 zapatas, de 64 s a 16 s). Lo que queda son llamadas al armado de las zapatas candidatas que fallan, y su orden es parte de la regla de proponer (de qué grupo es la primera fila que falla), así que no se puede saltar ninguna sin cambiar lo propuesto. `probados` baja (no cuenta las repetidas) y `llamadas` cuenta las que se hacen de verdad.

**Validación:** `src/motor/recientes.test.ts` (la clase; los diagramas con un tope de una o dos barras, pedidos caso a caso por todo el modelo, bit a bit con los guardados; sin el sismo, las franjas de otra planta sueltan lo de la anterior y lo rehecho da los mismos bits), `comprobar/zapatas.test.ts` (lo del terreno guardado para otra parrilla da lo mismo que llamar al módulo, con menos llamadas), `sismoEspectral.test.ts` (los casos del cálculo también se sueltan al cambiar de planta) y las baterías del motor, las comprobaciones, el agente y el visor.

### 8.23. Comprobación en un edificio grande: avance, turnos y lo que se repetía (2026-11-24)

De la prueba de uso con el edificio de 7 plantas con el sismo: al entrar en Comprobación, proponer el armado tardaba minutos sin decir nada, y mientras tanto no se podía ni cambiar de pestaña (Pilares, Vigas, Losas): todo esperaba detrás.

**Por qué.** El worker contestaba los pedidos de uno en uno, y la propuesta de toda la obra era un solo pedido: nada más se atendía hasta que acababa. Y se repetía trabajo: las demandas de cada pieza (que no dependen del armado) se rehacían en la tabla sin armado, al proponer y otra vez en la tabla con lo propuesto.

**Medido** (`validacion/co6/tiempos.ts`, `out_tiempos.txt`; Node, el edificio de `ejemplos/app/`): la tabla sin armado, 2,5 s; proponer, 156 s los pilares, 97 s las vigas, 307 s las losas y 3 s el punzonamiento; y las tablas con lo propuesto, 34 + 64 + 11 + 1 s. En total, 675 s.

**Lo que cambia, sin tocar un número** (las mismas huellas de las contestaciones, antes y después):

- **Las demandas de cada pieza se guardan** por consultas (`demandas/pilares.ts`, `vigas.ts`, `losas.ts`; las de punzonamiento, por pilar, en `punzonamiento.ts`). No dependen del armado ni de los datos de armado de la obra.
- **Los pilares, sin comprobar dos veces lo mismo** (de 156 a 70 s):
  - el armado de la tabla que vale ya está comprobado entero (sin ninguna fila que falle, `hastaFallo` no corta nada): no se repite al final (`proponerTramo`);
  - `subirTramo` y `aflojarCentro` cortan en el primer fallo del candidato que no vale;
  - **lo de cada extremo del tramo se guarda** (`comprobar/pilares.ts`, `Parcial`): la peor de cada fila entre las demandas de la base o de la cabeza con el armado de su sección. Al abrir los cercos del centro (CO1-f) cambia sólo la sección central, y las llamadas al módulo de los dos extremos (casi todas) eran las mismas. Sólo un extremo entero, sin tracción ni pendientes; juntar la peor de cada extremo en el orden base, centro, cabeza da lo de recorrer las demandas seguidas (un máximo en el que, a igualdad, se queda la primera).
- **Lo propuesto queda comprobado:** al acabar cada tipo, la propuesta lo comprueba con su armado (`pasosArmar`) y lo deja en la caché por pieza: sus tablas y sus plantas salen al momento (de 34 + 64 + 11 + 1 s a 0,3 s). La clave de la caché ya no depende del orden de las claves del armado (el editor lo ordena al escribirlo).
- **Total:** de 675 a 308 s en Node. De esa bajada son de estos cambios la de los pilares y la de las tablas; la de las losas es carga de la máquina en la primera pasada (sobre el mismo commit tardan lo mismo con y sin ellos, ~140 s), y la de las vigas no se ha aislado. En Chrome, la propuesta entera, 3 min 23 s (`out_tiempos.txt`).

**Las tareas del worker, por turnos** (`src/visor/cola.ts`, `Atendedor.tarea`):

- Las comprobaciones de conjunto son **generadores** que avisan tras cada pieza (`src/comprobaciones/pasos.ts`: `pasosPilares`, `pasosVigas`, `pasosLosas`, `pasosPunzonamientos`; las demandas de una losa, franja a franja, `pasosDemandasLosa`). `comprobarPilares` y las demás son el mismo generador llevado hasta el final: la CLI y los tests no cambian.
- Los pedidos que comprueban un tipo entero o proponen su armado (`comprobaciones`, `comprobacion`, la planta de `comprobacion`, `punzonamiento-3d` y `armar`) son **tareas**. La cola atiende primero los pedidos de los que se contestan de una vez; si no hay, avanza un turno (40 ms) la tarea **más reciente** (lo último que ha pedido la interfaz pasa delante de la propuesta), avisa de por dónde va (`progreso` con `avance`) y cede el hilo.
- Dos tareas que piden lo mismo (la tabla y la planta de un tipo) avanzan la misma puesta al día (`Atendedor.puestas`), y una que se deja a medias sigue donde iba.
- Una tarea se **cancela** (`cancelar`): contesta `visor/cancelado` en su siguiente turno. Si el proyecto o sus resultados cambian a mitad, `visor/obsoleto`.
- La propuesta da el armado **tipo a tipo** (`parcial`, al acabar cada uno), ya comprobado.

**En la app:**

- **El avance, siempre a la vista:** en el pie de la app (esté donde esté el usuario) y, más grande, sobre la tabla: qué se hace («Proponiendo el armado · 2 de 4: vigas»), la fase, «120 de 560 vigas», la pieza, lo que queda más o menos (de lo que han tardado las piezas ya hechas de esa fase) y «Cancelar» (`app/src/componentes/AvanceTareas.tsx`; las tareas son del cliente de la sesión, `ClienteSesion.tareas`).
- **Lo ya propuesto se ve mientras sigue con lo demás:** la pantalla comprueba y dibuja con el armado parcial; la pestaña de un tipo que aún se está proponiendo lo dice y enseña la planta del modelo, sin pedir nada. Al final se escribe en el proyecto en un solo paso de deshacer, como antes. Cancelada a medias, se quedan los tipos acabados.

**Un fallo que destapó:** lo propuesto reutiliza las entradas de las tablas (la armadura inferior de un vano y la superior de un apoyo, el mismo objeto «3Ø12»). Con las fichas de la caché llevando ese armado, escribir una armadura en el formulario cambiaba la otra (`structuredClone` conserva los objetos compartidos). Lo que queda en la caché va con una copia sin objetos compartidos, y `armadoParcial` y `armadoDeBorrador` copian por JSON.

**Validación:** `src/visor/cola.test.ts` (por turnos da lo de una vez; un pedido que llega a mitad pasa delante; lo propuesto queda comprobado y sus tablas son las de una sesión nueva; cancelar; dos tareas que comparten; proyecto cambiado a mitad), las pruebas de CO1–CO4 y sus referencias congeladas (idénticas), `validacion/co6/tiempos.ts` (las huellas de cada contestación) y, a mano en la app, el edificio.

**Lo que queda (CO6-12):** el tiempo es ya casi todo demandas: las de las losas (los cortes de sus franjas con los 21 modos, 15–35 s por losa, y ~1 GB de montón tras la primera) y las de las vigas (~60 s); son del motor de cortes y de diagramas. Las reglas de obra de los pilares son 561 subidas, cada una con su comprobación entera (~20 s en Chrome). Proponer los pilares y las vigas es una función pura de sus demandas: se podría repartir entre varios workers. La tabla de un tipo sin armado sigue calculando sus demandas (2 s los pilares; las vigas y las losas, lo que tarden), aunque la pantalla no la pide mientras se propone. Y dentro de una losa las franjas salen por tandas (los cortes se hacen por grupos de rectas): entre dos tandas pasan de 6 a 9 s sin turno, que es lo más que espera hoy un pedido.

### 8.24 CO6: en cada pestaña sólo se elige lo suyo, y el área capaz de las vigas (2026-11-26)

De la prueba de uso del usuario: en la pestaña Pilares, al pinchar un pilar en la planta o en el 3D se cogía sin querer la viga o la losa; y en el despiece de las vigas quería ver, con la envolvente de cada esfuerzo, lo que resiste la sección con el armado actual (el «área capaz» de CYPECAD), para ver que la solicitación nunca llega a lo resistido.

**Sólo se elige lo de la pestaña:**

- **En la planta**, los pedidos `elegir` y `ventana` llevan `elegibles` (`TipoElegible`: `"pilar"`, `"viga"` o `"losa"`; una losa admite también sus refuerzos y sus zonas de cercos, «L1/R3», «L1/C2»). La sesión lo traduce a los ids del proyecto (`Sesion.admite`) y `objetoEn`/`elegirVentana` sólo proponen esos objetos. Con el filtro, un polígono también se coge desde fuera, con su contorno a menos del radio del clic (a zoom de conjunto, un pilar de 30 cm son 3 px), detrás de lo que lo contiene.
- **En el 3D**, `Vista3D.tiposElegibles` (por el tipo de cada objeto del sólido y del alámbrico): las demás piezas no se eligen ni tapan (un pilar se coge también detrás de una losa), y las cargas tampoco. Lo de los diagramas (refuerzos, perímetros de punzonamiento) se elige siempre.
- **Qué en cada pestaña** (`ELEGIBLES` de `Comprobacion.tsx`): pilares, los pilares; vigas, las vigas; losas, las losas con sus refuerzos y cercos; punzonamiento, los pilares (su unión). Fuera de Comprobación no cambia nada.

**El área capaz** (`src/comprobaciones/capacidadVigas.ts`, puro): lo que resiste cada sección a lo largo del pórtico con las barras del despiece que hay en ella, dibujado detrás de la envolvente de My, Vz y T (discontinua, con su relleno) y en la lectura del cursor («resiste −30 … 34»).

- **My:** MRd con la tracción abajo y con la tracción arriba, con `solveAtULU` del módulo de vigas (el mismo que da el MRd de la fila «bending»); con varias barras en una cara, su área con el mayor diámetro (el canto útil, del lado seguro). Donde la sección tiene las barras de una zona del armado, da el MRd de la comprobación bit a bit.
- **Vz:** VRd de los cercos de la sección con `calcRcShear` (política de viga), el menor de las dos caras traccionadas. Entre dos tramos de cercos, el escalón va a mitad del hueco.
- **T:** min(TRd,s, TRd,max) de los cercos (CE A19 §6.3.2, por rama exterior), con la torsión sola: la interacción con el cortante es de la comprobación.
- **Qué barras hay en cada x:** las del despiece, que cuentan enteras donde están ancladas y crecen lineal desde cada punta a lo largo de su `lb,rqd` (o de 0,7·lb con patilla, que ya cuenta lo que mide), como las coloca el despiece. Así se ven el decalaje y los anclajes, y que la corrida de un vano que entra en el de al lado ayuda en la cara del apoyo. Las de piel no cuentan (tampoco en la comprobación).
- Sólo en los vanos (de cara a cara) de hormigón rectangular. Los puntos de la envolvente que pasan del área capaz se marcan en rojo y el título lo dice. La banda se hace más alta con el área capaz (176 px): lo resistido suele ser varias veces la envolvente. Sigue a lo que se escribe en el formulario, sin aplicarlo. La casilla «Área capaz» la quita.

**Lo que no es la comprobación:** la comprobación mide cada zona con el armado de su vano; el área capaz, con las barras que hay de verdad (también las del vano de al lado que entran en éste). Las dos coinciden donde la sección tiene las barras de su zona; junto a las puntas, el área capaz es la que manda en obra. El área capaz no lleva el axil (la flexotracción) ni decala la envolvente.

**Validación:** `src/comprobaciones/capacidadVigas.test.ts` (MRd y VRd bit a bit con `calcRCBeam` en el centro y en la zona del fin; la rampa de una barra entre lo de sin ella y con ella; el escalón de los cercos; TRd con la fórmula; sin armado, cero), `src/visor/comprobaciones.test.ts` (con `elegibles`, el clic y la ventana sólo dan objetos de ese tipo) y `app/src/test/comprobacion.test.tsx` (el área capaz de My dibujada y, con el pórtico cumpliendo, ningún punto fuera). A mano en la app con la vivienda: en Pilares, un clic en la losa o en una viga no elige nada, en la planta ni en el 3D; en Vigas, la envolvente de Z-CUB-S-1 dentro de su área capaz, y al bajar la corrida en el formulario, el área capaz baja.

### 8.25 La cara del apoyo de una viga que no pasa por el eje de su pilar (2026-11-26)

De la prueba de uso del usuario con el ejemplo del núcleo: en el despiece de VX0 (30 × 50, enrasada a la cara de fuera de pilares de 50 × 50: su eje a 0,10 m del de ellos), el área capaz acababa a 0,35 m del eje del pilar y la envolvente seguía subiendo «sin cubrir».

**El fallo (CO6-13, grave, del lado inseguro; venía de C5):** `Consultas.viga` medía la media anchura del apoyo a lo largo de la recta entre los nudos de la barra, no a lo largo de la viga. Con el eje de la viga fuera del nudo del pilar y un nudo de la malla cerca (la unión por las caras de LV los pone a 0,15–0,27 m), esa recta va inclinada 20–34° y un 50 × 50 daba 0,325–0,347 m de media anchura en vez de 0,25: la cara, hasta 9,7 cm dentro del vano. Todo lo que se lee «en la cara» (las zonas y los extremos de `vano`, la comprobación de las vigas, `fem consultar pieza`, las luces, el despiece y sus anclajes) iba con ella. Sin nudos intermedios (una viga suelta entre pilares) o con la viga por el eje de sus pilares, no pasaba.

**El arreglo:** `direccionBarra` (`src/compilador/consultas.ts`) da la dirección del tramo flexible (de i' a j', con los offsets), que es la de la pieza dibujada. El cálculo no cambia; cambia dónde se leen sus resultados.

**Medido en VX0 del núcleo** (apoyo P6-0, lado del vano 1; MRd con 3Ø12 = 64,8 kN·m):

| Sección | x (m) | MEd (kN·m) | MEd/MRd |
|---|---|---|---|
| La «cara» de antes | 5,90 | −63,1 | 0,98 |
| La cara del pilar | 6,00 | −70,1 | 1,08 |

Con la cara en su sitio, `fem armar` propone 2Ø16 en esa zona (0,93) en vez de 3Ø12, y las inferiores llevan patilla de 15 cm en los pilares extremos (los 0,49 m de anclaje no caben rectos en 0,50 − 0,03; antes «cabían» en 0,65). En el ejemplo afectaba a 16 de 24 apoyos de viga en pilar; en la vivienda, el muestrario y el pórtico, a ninguno.

**Validación:** `src/compilador/consultas.test.ts` (una viga a 0,10 m del eje de sus pilares, con brochales que le dan nudos a 0,5 m de cada uno: las caras, a ±0,2 a 1e-12; con el código de antes, −0,2255). Ninguna referencia congelada cambia: sus modelos no tienen vigas fuera del eje de sus pilares con nudos intermedios.

### 8.26 El momento mínimo en la cara de los apoyos y lo de dentro del pilar en la gráfica (2026-11-26)

De la misma prueba de uso: «¿no habría que comprobar el diagrama que queda dentro del pilar?». Dentro del nudo la sección no es la de la viga y la ley del modelo de barras (con la reacción concentrada en el eje) no es la real, así que la viga se comprueba en la cara (CE Anejo 19 §5.3.2.2(3)). Ese artículo pone dos condiciones, y la gráfica las enseña mal o no las enseña:

**CO2-j: el momento en la cara, no menos que 0,65 veces el de empotramiento perfecto** (la nota del mismo apartado). Fila nueva `<zona>/sup-empotramiento` («Momento minimo en la cara del apoyo»), de la armadura superior de la zona de ese apoyo: 0,65·|M emp| ≤ MRd, con el MRd de la fila de la flexión de esa cara. Si falla, `fem armar` sube esa armadura, como con cualquier otra fila.

- **El momento de empotramiento perfecto** (`src/comprobaciones/demandas/empotramiento.ts`, puro) sale de la ley de momentos del vano en cada combinación, sin mirar las cargas: la isostática es la ley menos la recta de sus momentos de extremo, y los de empotramiento, los que anulan los dos giros (MA = −(4A − 2B)/L, MB = −(4B − 2A)/L, con A = ∫M₀·(1 − ξ) y B = ∫M₀·ξ; cuadratura de Gauss de 3 puntos por tramo, exacta para la ley de una carga trapecial). Vale con cualquier carga, también con lo que la losa pasa a la viga nudo a nudo y con sus pares.
- **Decisiones, de Claude, confirmadas por el usuario el 2026-12-22 (`decisiones-por-confirmar.md`):**
  - el vano, entre las caras de sus apoyos (la luz libre), que es donde se lee el momento que se compara; con la luz entre ejes saldría un (L/Ln)² más;
  - sólo en los apoyos por los que la viga continúa (otro vano del mismo pórtico al otro lado, también un voladizo). En un apoyo extremo no: el momento allí es el que da la rigidez del pilar, y el artículo 9.2.1.2 ya pide su armadura mínima. En un voladizo tampoco: su momento es el de la estática;
  - sólo con las combinaciones de ELU sin el sismo del programa (la ley de los modos combinados no es la de unas cargas); las de mayor carga vertical están entre ellas;
  - viga de rigidez constante y sin deformación por cortante, como en un prontuario.
- **Medido** (`validacion/co/medirEmpotramiento.ts`, `out_medirEmpotramiento.txt`): en el núcleo, la vivienda, el muestrario y el pórtico de las pruebas hay 90 caras con continuidad y el mínimo no manda en ninguna (0,65·M emp entre 0,24 y 0,90 del momento del modelo en la cara; medianas de 0,47 a 0,63). Es una red para vigas con poco empotramiento en el modelo.

**La armadura de la cara tiene que atravesar el apoyo.** El despiece ya lo hace (las de apoyo pasan y las corridas se anclan más allá de la cara de enfrente); ahora se ve. `capacidadPortico` da además `MyApoyos`: el MRd de la sección de la viga dentro de cada apoyo, de cara a cara, con las barras que hay en cada x según lo ancladas que están. No es área capaz (no se compara con la envolvente ni marca puntos fuera).

**La gráfica de las envolventes** (`DespiecePortico.tsx`):

- una banda gris en el ancho de cada apoyo, que atenúa lo de dentro, con su ayuda y la nota del título («en gris, dentro de los apoyos: se comprueba en la cara»);
- los picos rotulados son los de fuera de los apoyos y el valor en cada cara (en VX0, −70 en la cara en vez del −84 de dentro del pilar);
- en la de momentos, la línea de puntos de `MyApoyos`;
- la lectura del cursor dice «dentro de P6-0: se comprueba en la cara».

**Lo que no se comprueba:** el nudo (bielas, cercos del pilar en el nudo). El empalme de las corridas sobre los apoyos, que estaba por decidir (CO6-h), en §8.27.

**Validación:** `demandas/empotramiento.test.ts` (carga uniforme, puntual, triangular y un par concentrado frente a las fórmulas de prontuario a 1e-9, con la ley de cualquier sustentación), `demandas/vigas.test.ts` (en el pórtico de las pruebas, −w·L²/12 del vano entre caras a 1e-9; ninguno en los apoyos extremos ni en el voladizo; con el sismo, el mismo), `comprobar/vigas.test.ts` (la fila, con el MRd de la flexión de su cara, su grupo y su combinación), `capacidadVigas.test.ts` (`MyApoyos` casa con cada vano en su cara y no baja del menor de los dos) y `app/src/test/comprobacion.test.tsx`. A mano en la app con el núcleo: VX0 con su fila (0,56) y la gráfica.

**La referencia congelada de CO2, regenerada a sabiendas** (`validacion/co/cambiosEmpotramiento.ts`, `out_cambiosEmpotramiento.txt`): en sus tres modelos (66 vanos) sólo se añaden las 49 filas nuevas, con aprovechamientos de 0,04 a 0,81, y ninguna manda en su vano. El armado propuesto, lo que cumple, lo pendiente y las filas que ya estaban no cambian (la mayor diferencia de aprovechamiento, 3e-16).

### 8.27 CO6-h: las corridas superiores se empalman en el centro del vano (2026-11-26)

**Decidido por el usuario** (opción C de las tres que se le dieron): la armadura superior corrida pasa entera sobre los apoyos y se empalma en el centro de un vano; sólo donde no queda más remedio se empalma sobre un apoyo, y entonces con la longitud de solape.

**Lo que había:** como una barra no pasa de 12 m, en un pórtico largo cada vano llevaba su corrida, anclada una longitud de anclaje más allá de la cara del apoyo. Las dos se cruzaban encima del pilar 2·lb menos su ancho (0,90 m con Ø12 y un pilar de 50; menos con pilares más anchos): un empalme de todas las barras en la sección de mayor momento negativo y más corto que la longitud de solape (CE Anejo 19 §8.7.3: α6 = 1,5 con todas las barras solapadas en la misma sección).

**La regla** (`despieceVigas.ts`, `SOLAPE` = 1,5):

- **La corrida es continua** por todos los vanos seguidos que llevan la misma (n y Ø) y a cuyo apoyo llega. Si de una pieza pasa de 12 m, se parte en el centro de un vano entre dos apoyos: cada pieza llega al centro más lejano que alcanza sin pasar de una barra comercial, y las dos se cruzan `SOLAPE`·lb centrado en él (a 5 cm por cada lado). En un voladizo no se empalma (su cara superior está traccionada entera).
- **Donde no pasa nada sobre un apoyo** (la corrida cambia de n o de Ø, o las barras de la zona son de otro diámetro a cada lado y no hay ninguna común), la tracción pasa de las de un lado a las del otro encima de él: cada barra se ancla más allá de la cara de enfrente, como antes, y además se cruzan al menos el solape del mayor anclaje de las que acaban allí, centrado en el eje del apoyo.
- **Donde algo pasa** (la corrida o las barras comunes a los dos lados), lo que un lado tiene de más sólo se corta: su anclaje más allá de la cara, como antes.
- La inferior no cambia: una por vano, anclada en sus apoyos (donde la cara inferior está comprimida).

En el empalme, el área capaz no baja: con el solape de 1,5·lb, entre las dos piezas hay siempre al menos una corrida entera anclada.

**Medido** (`validacion/co/medirPorticos.ts`): la vivienda no cambia (ninguna corrida pasaba de 12 m ni cambiaba sobre un apoyo); el pórtico de las pruebas, +0,3 % de acero en vigas; el núcleo, +1,1 % (1 075 → 1 087 kg) y de 4 a 2 barras de más de 12 m. En VX0 del núcleo, sobre P6-0 se cruzan ahora 1,40 m las 2Ø16 de un lado con las 3Ø12 del otro (antes, 1,15; el solape de las Ø16 son 1,39).

**Lo que queda:**

- las dos barras de más de 12 m del núcleo son inferiores de vanos de 12,5 y 18,5 m (vigas que cruzan otras sin apoyarse en ellas): siguen con su aviso, «se solapa en obra». Empalmar la inferior pide otra regla (junto a un apoyo, no en el centro);
- VX0 se empalmaba sobre el pilar porque la propuesta armaba cada vano por su cuenta y a cada lado de P6-0 salía otro diámetro (2Ø16 y 3Ø12): resuelto en la propuesta, §8.28.

**Validación:** `despieceVigas.test.ts` (dos vanos, de una pieza sobre el apoyo; con el voladizo, el empalme en el centro del segundo vano con sus números; cuatro vanos de 6 m, tres piezas de 12 m como mucho con las puntas a más de 2 m de los ejes; la corrida que cambia y las zonas de otro diámetro, con el solape centrado en el eje; un apoyo estrecho, donde manda el anclaje; 300 armados al azar con el acero de cada zona y ninguna barra de más de 12 m). A mano en la app con VX0 del núcleo.

### 8.28 CO2-k: la misma armadura superior a los dos lados de cada apoyo (2026-11-27)

**Decidido por el usuario**, tras §8.27: la propuesta armaba cada vano por su cuenta y a cada lado de un apoyo salía lo que pedía el suyo (en VX0 del núcleo, 2Ø16 a un lado de P6-0 y 3Ø12 al otro), así que nada pasaba entero y el despiece tenía que empalmar sobre el pilar. Lo normal en obra es la misma armadura a los dos lados.

**La regla** (`unificarApoyo` en `armar/vigas.ts`, aplicada en `pasosVigas` con `proponer`):

- Tras proponer cada vano, en cada apoyo interior de cada pórtico los dos lados toman la misma superior: la primera de la tabla, de menos a más acero desde la mayor de las dos, que cabe en los dos anchos y con la que los dos cumplen (hasta `INTENTOS_UNIFICAR` = 8 candidatas). Sólo sube acero.
- Primero se prueba cambiar sólo esa barra. Si así falla alguna fila (con más diámetro baja el canto útil y el cortante puede pasar por poco: P3 del pórtico de las pruebas, de 0,996 a 1,00), el vano se vuelve a proponer con esa zona fijada (`proponerVano(…, { fijas })`), y sube lo que haga falta (allí, los cercos de esa zona).
- Las zonas ya igualadas no se mueven al igualar el otro apoyo del mismo vano.
- Un vano con el armado del proyecto (con «Proponer» sólo lo que falta) no se toca: el que se propone sube hasta su armadura si es mayor y le cabe; si es menor, se queda con la suya.
- Si no hay forma (anchos distintos en los que no cabe la misma, o ninguna de las 8 cumple a los dos lados), el apoyo se queda como estaba y el despiece empalma sobre él con el solape de §8.27.

**Medido:**

- `validacion/co/medirVigas.ts` (edificio objetivo de losas, 1 246 apoyos interiores): con otra superior a cada lado, de 285 a 0; el acero de las vigas en el despiece, de 57 253 a 57 004 kg (−0,4 %: las barras de apoyo iguales pasan sobre el pilar en vez de anclarse cada una más allá de la cara de enfrente).
- `validacion/co/cambiosUnificar.ts` (`out_cambiosUnificar.txt`, los tres modelos de la referencia de CO2): cambia el armado de 15 de 66 vanos (sólo sube la superior de un apoyo y, en dos, los cercos de esa zona); ninguno deja de cumplir; los 29 apoyos interiores quedan iguales.
- `medirPorticos.ts`: vivienda +1,1 kg (+0,2 %), pórtico de las pruebas +1,6 % y −1,2 % con el sismo, núcleo +0,1 %.
- En VX0 del núcleo, las 2Ø16 de P6-0 y P12-0 pasan enteras sobre los dos pilares (una barra de 11,95 m; el vano central lleva también 2Ø16 junto a sus apoyos).

**La referencia congelada de CO2, regenerada a sabiendas** con el registro de `out_cambiosUnificar.txt`.

**Validación:** `armar/vigas.test.ts` (con una zona fijada, la zona no se mueve y suben los cercos que pide el cortante, y nada baja de lo propuesto sin ella; al proponer los dos pórticos de las pruebas, los 8 apoyos interiores de cada uno con la misma superior a cada lado y no menos que la mayor de las propuestas sueltas; con un lado escrito en el proyecto, el otro sube hasta él si es mayor y si es menor no). A mano en la app con VX0 del núcleo.

### 8.29 CO3-l: el cortante de los ábacos y de las macizas, con acero longitudinal y, si no basta, con cercos (2026-11-28)

**De la prueba de uso con la vivienda:** con el armado propuesto, L-CUB no cumplía a cortante (1,029 en la cara de la viga de borde Z-CUB-5, delante de P2, en el ábaco: 125,5 frente a 122,0 kN/m) y la ficha decía «el primer armado de las tablas con el que todo cumple». La propuesta no tenía nada que arreglara un cortante en un ábaco o una maciza: la parrilla del ábaco se elegía sin la fila del cortante, los refuerzos sólo respondían a la flexión y la fisuración, y los cercos sólo iban en los nervios. P2 está dentro del ancho de su viga, así que no tiene punzonamiento (CO4-3): ese cortante es lo único que comprueba esa zona.

**Decidido por el usuario:**

- **Primero acero longitudinal; si no tiene sentido, cercos.** El límite: un refuerzo de hasta Ø16 (a cualquier separación de la tabla, hasta 100 mm: unos 2 000 mm²/m, ρl ≈ 0,8 % en 25 cm). Con eso el cortante sin cercos llega a unos 120–130 kN/m en una losa de 20–30 cm; los cercos mínimos dan ya unos 170.
- **ρl, el de la cara traccionada** (Anejo 19 §6.2.2(1)), no la menor de las dos caras ni el menor canto útil, que es lo que hace el módulo de Concreta. Cambia CO3-j en eso; el cortante se sigue tomando en la cara del apoyo.

**Comprobar** (`comprobar/losas.ts`):

- Sin cercos, la fila del módulo se sustituye por una por cara traccionada: VRd,c con la fórmula del módulo (6.2a y 6.2b con su vmín) y el As y el d que da el módulo de esa cara (`vrdcCara`). La cara de cada estación es la de mayor momento de ELU (`caraTraccionada`); si ninguna tracciona, la más débil. En los ábacos y las macizas la fila lleva la armadura de esa cara (la arregla un refuerzo); en los nervios, como antes, pide cercos.
- **Cercos en los ábacos** (`en: "abacos"`) **y en una maciza:** `CercosForjado` con sus ramas **por metro** de ancho (obligatorias), `cercosPorMetro`. Las filas, las del módulo con cercos (VRd,s, la biela, ρw,mín, sl ≤ 0,75·d), más el canto mínimo de una losa con armadura de cortante (h ≥ 200 mm, §9.3.2(1)) y la separación transversal entre ramas (st ≤ 1,5·d, §9.3.2(4)).

**Proponer** (`armar/losas.ts`):

1. Las estaciones de un ábaco o una maciza que no cumplen a cortante sin cercos entran en las zonas de refuerzo de su cara traccionada (`estacionesQueFallan`), como las de la flexión: en un ábaco, el refuerzo de todo el ábaco; en una maciza, la zona con su despiece.
2. `dimensionar` sube el refuerzo por el cortante sólo hasta `DIAMETRO_MAXIMO_CORTANTE` (16). Si con eso no cumple, se queda el primero con el que cumple la flexión, o ninguno si la flexión no lo pide.
3. Lo que aun así falla recibe una zona de cercos (`tablaCercosLosa`: Ø6, Ø8 y Ø10 a 200, 150, 100 y 75 mm, con 3 a 10 ramas por metro, de menos a más acero por m²), de un largo de 0,5 m como mínimo, como las de los nervios. Con menos de 200 mm de canto, sin propuesta: «hay que subir el canto».
4. Lo que se queda sin refuerzo o sin cercos en una losa propuesta va también a `sinPropuesta` del pedido `armar`, y «Proponer» en la ficha ya no dice «todo cumple» de una losa que no cumple.

**En la app:** los cercos de los ábacos y de las macizas se dibujan en planta con un punto por rama (`puntosCercosMetro`) y su rótulo «cØ6/100 · 5 ramas/m»; en el banco, la pestaña «Cercos» y el campo «ramas por metro»; «Añadir» pone cercos en una maciza o, en un reticular, en los nervios o en los ábacos.

**Medido:**

- La vivienda de la app (`ejemplos/app/vivienda.json`): L-CUB cumple con un refuerzo superior Ø8/150 en el ábaco de P2 (0,995), sin cercos; L-CUB-S, igual que antes. Las zonas de cercos de los nervios encogen, por ρl de la cara traccionada.
- `validacion/co/cambiosCortante.ts` (`out_cambiosCortante.txt`): las referencias congeladas de CO3 y CO4, **regeneradas a sabiendas**. En CO3, ninguna losa deja de cumplir; la vivienda pasa a cumplir entera (un refuerzo superior Ø10/300 en el ábaco de P2, y cuatro zonas de cercos de nervio más cortas); en las demás sólo bajan los cortantes (el peor del reticular, de 0,968 a 0,714). En CO4 sólo cambia la cuantía de P2 de la vivienda (ρl,mín/ρl de 0,858 a 0,709), por ese refuerzo.

**Validación** (`losas.test.ts`): la fila del cortante es, por cara, la peor de V/VRd,c con la fórmula del Código y el As y el d del módulo llamado estación a estación; en un vano corto con mucha carga, un refuerzo de hasta Ø16 si basta (y sin él no cumple), cercos con sus ramas por metro si no (sin ellos, o un puesto más abajo en la tabla, no cumple; con 2 ramas por metro falla la separación transversal), y una losa de 18 cm queda sin propuesta. Lo que no vale de los cercos por metro (sin ramas, `en` en una maciza) se dice.

**Confirmada por el usuario el 2026-11-28:** la cara traccionada es la de mayor momento de ELU en la estación (con Wood–Armer las dos caras pueden tener momento: se toma la dominante, no la concomitante de la combinación del cortante). **Por confirmar:** la tabla de cercos de las losas.

### 8.30 CO2-l: sin flecha en las vigas sobre una losa de cimentación (2026-11-28)

Decidido por el usuario. Una viga dibujada sobre una losa de cimentación (una viga de atado o el nervio de una losa nervada) se calcula como cualquier otra unida a una losa por sus caras (LV), y el terreno bajo su ancho apoya en los nudos de su eje (LC-g). Su flecha a L/300 y L/400 no tiene sentido (la viga va sobre el terreno) y podía dar un «no cumple» falso.

- **Demandas** (`sobreCimentacion` en `demandas/vigas.ts`): un vano cuyos tramos flexibles tienen todos los nudos con el muelle de una losa de cimentación (`mapeo.cimentacion`, área > 0) lleva `sobreCimentacion` con la losa, `flecha: null` y sin `sinFlecha`. Si algún nudo no lo tiene (un vuelo fuera de la losa), la flecha se pide como antes.
- **Comprobar:** en lugar de `flecha-total` y `flecha-activa`, la fila informativa `flecha-no-aplica` (aprovechamiento 0); el vano no queda pendiente y cumple con lo demás.
- **Lo demás no cambia:** flexión, cortante, torsión y fisuración, como en una viga de forjado (la exposición XC2 por defecto es la de un elemento enterrado). Sin losas de cimentación, los mismos bits; las referencias congeladas no tienen ninguna viga sobre una.
- **Validación:** `src/comprobaciones/vigasCimentacion.test.ts` (el vano sobre la losa, el vuelo fuera de ella y la misma viga en una losa normal).
- **Fuera:** las vigas de cimentación y las riostras sin losa sobre balasto, y las centradoras; van con las zapatas como apoyo elástico (CO5, `cimentacion-y-arriostramientos.md` §2.6).

### 8.31 CO1-g: los cercos de una sección de pilar que sólo tracciona (2026-11-28)

A petición del usuario, de lo que salió al adaptar el banco de CO6 (`auditoria-ui-2.md` §7.13): P1 de la vivienda en la cubierta tracciona en el centro y en la cabeza (N = +2,0 y +6,7 kN en ELU-PT-1; en la base, −2,7), y con los cercos del centro a 400 mm (el límite de §9.5.3(3) es 180) el tramo salía «Cumple», del lado inseguro.

- **La causa:** con tracción no se llama al módulo de pilares (la demanda va a la flexotracción contra la envolvente N–M), y las reglas de los cercos (`stirrup-diam`, `stirrup-spacing`, `stirrup-densification`) sólo salían de las secciones comprimidas. La regla de «un pilar que sólo tracciona» (las reglas de la llamada con la compresión mínima) sólo añadía las filas que faltaban, así que una que ya venía de la base comprimida se quedaba con los cercos del pie.
- **El arreglo** (`comprobar/pilares.ts`, `comprobarTramo`): cada sección (base, centro y cabeza) en la que no se llamó al módulo con ninguna de sus demandas comprueba las reglas de sus cercos con los de su zona (CO1-f), con la llamada de la compresión mínima (`ND_MINIMO`, la de la envolvente); la de la zona densificada, sólo en los extremos, como en las comprimidas. Cuenta con la primera demanda de la sección; no cuenta en `llamadas`, como la de la envolvente.
- **Lo que cambia** (`validacion/co/out_cambiosCercosTraccion.txt`, de `cambiosCercosTraccion.ts`): en las tres referencias congeladas de CO1, una fila. En P1 de la vivienda en la cubierta, la separación de los cercos la manda ahora el centro (cØ6/180: 1,00, cumple justo) y no el pie (/100: 0,56). Ningún armado propuesto cambia y nada deja de cumplir. Referencia regenerada a sabiendas.
- **Validación:** la prueba «CO1-g» de `comprobar/pilares.test.ts` (el centro en tracción con los cercos a 400 mm no cumple y lo manda el centro; a 150, cumple; todo el tramo en tracción, la zona densificada de la cabeza, sin llamadas de demanda), que falla con el código de antes; las 889 pruebas de `src/comprobaciones` y de `src/visor/comprobaciones.test.ts`, la de la CLI y la de la app, y el banco de CO6.

### 8.32 CO6-k: los refuerzos de las losas no cruzan un hueco ni salen de la losa (2026-11-29)

De la prueba de uso con la retícula con núcleo de la app (un hueco de 6 × 5 m rodeado de muros): la propuesta ponía un refuerzo superior según X de 8,20 m de cara a cara del hueco, por encima de él, otro según Y de 6,40 m, y los de las caras del hueco entraban en él 0,95 m; en planta, el rótulo y la marca del refuerzo caían en medio del hueco.

- **La causa, en tres sitios:**
  - las zonas de AB (`zonasRefuerzo`) unen dos estaciones seguidas de una franja aunque sus tramos no se toquen (la regla de las dos caras de un pilar), y las dos caras de un hueco que tapa la franja son estaciones seguidas;
  - el despiece alargaba cada zona hasta el borde de la losa a lo largo de la franja (`Franja.s0`, `s1`), sin mirar los huecos;
  - una zona con franjas de largos distintos (un contorno en L, o las franjas que el hueco tapa sólo en parte) tomaba el mayor, así que el rectángulo salía de la losa en la más corta.
- **El arreglo:**
  - `tramosFranja` (`compilador/franjas.ts`): los trozos de losa a lo largo de una franja, sin los huecos que tapan su banda entera (uno que la tapa en parte no la parte). Cada estación de las demandas lleva el suyo (`EstacionLosa.enLosa`) y su [a, b] no sale de él; también los tramos de los mapas de AB (`TramoArmado.enLosa`);
  - `zonasRefuerzo` no une dos estaciones seguidas de trozos distintos;
  - al proponer, cada zona se parte por el trozo de sus estaciones y, dentro de un trozo, por franjas seguidas (una zona que rodea el hueco por las franjas que pasan a su lado da un refuerzo a cada lado, no uno que lo tape);
  - el despiece alarga cada pieza sólo hasta donde llega la losa en todas sus franjas (lo común de sus trozos) y no une por la holgura dos piezas si lo que cubren entre las dos sale de la losa de alguna;
  - en planta (`visor/armadoPlanta.ts`), si el medio de un refuerzo cae fuera de la losa, la marca, la línea de reparto y el rótulo van al medio del trozo más largo de su barra que queda en ella. Las líneas ya se recortaban con la losa.
- **Lo que queda:** el refuerzo de una franja que el hueco tapa en parte sigue siendo un rectángulo de esa franja (la granularidad de la comprobación), y se dibuja recortado con la losa.
- **Lo que cambia** (`validacion/co/out_cambiosHuecos.txt`, de `cambiosHuecos.ts`): en las referencias congeladas de CO3, sólo L-CUB de la vivienda (contorno en L): dos refuerzos que salían de la losa por la franja más corta se parten en cuatro que quedan dentro; lo que cubren los refuerzos, de 215,5 a 176,2 m²; cumple igual y la base no cambia. CO4, igual. Referencia de CO3 regenerada a sabiendas. En la retícula con núcleo, 19 refuerzos en vez de 16, ninguno sobre el hueco, y cumple.
- **Validación:** `armar/huecos.test.ts` (los trozos de una franja con un hueco a mano; en la retícula con núcleo, ningún refuerzo entra en el hueco por una franja que el hueco tapa entera, y lo propuesto cumple; falla con el código de antes), las 908 pruebas de `src/comprobaciones`, `src/agente/refuerzos`, `src/agente/render/armado` y `src/visor`, y a mano en la app con la retícula con núcleo.

### 8.33 CO5, las zapatas aisladas, y su entrada en la app (2026-11-29)

CO5 estaba hecha en el código desde el 2026-11-22 (commit `fc7719b`, «en curso») y el 2026-11-24 (`dde78b7`), sin su sección: aquí está lo que hace, y lo que le faltaba, que era la app (decisión del usuario: «Modelo y Comprobación»).

**Lo que había (CO5 en `src/comprobaciones/`):**

- **La zapata como dato (CO-j):** `armado.zapatas.<pilar>`, fuera del modelo y de la huella: el cálculo sigue con la base del pilar empotrada. Lleva B (según el canto h del pilar), L (a 90°) y h, los linderos (`+x`, `-x`, `+y`, `-y`: la cara del pilar enrasada con el borde; uno, medianera; dos contiguos, esquina), las vigas centradoras (el pilar interior al que va cada una), el hormigón, las tierras y las parrillas inferior y superior (x e y, Ø y separación). El terreno es de la obra (`obra.terreno`: tensión admisible, la de las combinaciones sísmicas, peso específico de las tierras, rozamiento y tierras) y el recubrimiento, de `obra.armado.recubrimientoZapatas` (50 mm por defecto). Sin la tensión admisible no se comprueba ni se propone ninguna.
- **Qué pilares:** los que tienen reacción en su base (`pilaresConZapata`: ni los apeados ni los que arrancan en una losa de cimentación). Uno sin zapata en el proyecto no se da por comprobado.
- **Demandas** (`demandas/zapatas.ts`): la reacción de la base cambiada de signo, en los ejes de la zapata y llevada a su cara inferior (M + H·h, caso a caso), en todas las combinaciones GEO y GEO-SIS (el terreno, con acciones características) y de ELU (el armado), amplificadas por γz; con el sismo, los signos pésimos (VS-o).
- **Comprobar** (`comprobar/zapatas.ts`): el módulo de zapatas de Concreta (`calcIsolatedFooting`), tres llamadas por terna (presión y vuelco, deslizamiento, armado sin mayorar), con la zapata girada o reflejada para que su lindero caiga donde lo tiene el módulo, las centradoras analíticas del módulo y el pilar circular como uno cuadrado de lado π·D/4. El pilar que tira de la zapata y lo que no se comprueba van a `pendientes`, nunca a «cumple». Avisos de conjunto: zapatas que se pisan, sin tensión admisible, valores por defecto, hormigón por defecto, centradoras sin comprobar y muros sin cimentación.
- **Proponer** (`armar/zapatas.ts`): de unas tablas (cuadradas de 0,80 a 8,00 m cada 5 cm, cantos de 0,40 a 2,00 m, parrillas de Ø12 a Ø25), subiendo lo que arregla la fila que falla y bajando después cada cosa un puesto mientras cumpla. La posición, el hormigón y las tierras del ingeniero no se tocan.
- **Oráculo** independiente en Python (`validacion/co/oraculo_zapata.py`, `oraculo-zapata.json`): la ley de presiones recortada por franjas, el área equivalente del DB SE-C 4.3.1.3, el vuelco y el deslizamiento por la estática de cada borde, y la flexión y el cortante con su propia sección. `fem comprobar` y `fem armar` ya las daban (`--tipo zapatas`). Desde el 2026-12-07 lo pasa una prueba (`src/comprobaciones/oraculo-zapata.test.ts`) y hay referencia congelada de las zapatas, las centradoras y una combinada (`congelado-co5.test.ts`, `validacion/co/congelarZapatas.ts`; auditoría 3, §10.2).

**Lo hecho ahora, la app:**

- **Datos de la obra** (`app/src/editor/DatosObra.tsx`): la sección «Terreno de la cimentación · para las zapatas», con la tensión admisible (y con sismo), el peso específico de las tierras, el rozamiento, las tierras y el recubrimiento de las zapatas; sin la tensión admisible, el aviso. Va en el mismo «Aplicar» y en el mismo paso de deshacer.
- **Modelo, la herramienta «Zapata»** (`src/editor/dibujo/zapata.ts`, en la barra tras Apoyo lineal), en la planta donde arranca el pilar:
  - un clic en un pilar le pone la zapata del tipo de la plantilla. En una medianera, el lindero es la cara del pilar más cercana al clic (relativa a su lado); en una de esquina, las dos del cuadrante del clic (`linderosDeClic`);
  - una ventana pone una centrada en cada pilar sin zapata (medianera y esquina, de una en una: el clic dice el lado);
  - las medidas, si se dan en la plantilla («Con medidas»); si no, la zapata queda sin medidas y las propone Comprobación;
  - no pone una zapata dos veces y dice por qué no la pone (un pilar apeado o sobre una losa de cimentación, una planta donde no arranca ninguno, una sección que no es rectangular ni circular).
- **La zapata elegida** (`<pilar>/Z`, como los ábacos: no está en ninguna tabla): Propiedades (`app/src/editor/FichaZapata.tsx`) con el tipo, el lindero o la esquina nombrados por hacia dónde miran en la planta («izquierda (-x)»), las centradoras a los pilares de la misma planta del más cercano al más lejano, las medidas (las tres juntas o ninguna), el hormigón, las tierras y las parrillas como texto; «Quitar la zapata» y Supr. Cada cambio es un paso de deshacer (`operacionZapatas`, la operación `armado`).
- **El dibujo**, con el contorno de las comprobaciones (`contornoZapata`, que pasa a `armado.ts` para que la app no cargue las comprobaciones), sobre la geometría que el editor saca del modelo sin compilar (`geometriaZapata`: el eje del tramo más bajo con el punto fijo, el giro y los lados del pilar):
  - en planta (la vista «modelo», con las zapatas en el pedido como el armado): el contorno bajo el pilar, rótulo B × L × h y las centradoras hasta el pilar interior; sin medidas, un contorno provisional de trazo fino (el pilar con 0,4 m por lado, 1,2 m como poco) y «sin medidas»;
  - en el alzado: la zapata de su canto (sin medidas, 0,5 m) en vez del símbolo del arranque;
  - en el 3D sólido: un prisma bajo la base, del tipo `zapata` (color y filtro propios). El sólido del modelo se guarda y las zapatas se añaden detrás (`solidoDePiezas`), así que cambiar una zapata no rehace el sólido.
- **Comprobación · Zapatas:** la pestaña con la tabla por pilar, el banco con el croquis a escala (planta con el pilar en su sitio y las parrillas, y la sección), el formulario de B, L, h y las parrillas, «Aplicar», «Proponer» y «Quitar» (que deja la posición), la posición como dato que se edita en Modelo y, sin tensión admisible, el aviso con «Datos de la obra». Las zapatas entran en «Proponer armado» (con «Lo que falta» se quedan las que ya tienen medidas y parrilla inferior; sin tensión admisible, la propuesta de la obra no las toca), por turnos y con avance como los demás tipos (`pasosZapatas`). La planta de Comprobación pinta cada zapata del color de su aprovechamiento y, con «Armado», sus parrillas; el alzado, la zapata con su canto. El terreno llega en cada pedido (`obraZapatas`): cambiarlo no reabre la sesión.
- **Validación:** `src/editor/zapatas.test.ts` (la geometría del editor es la de las demandas, también girada y con punto fijo; los linderos de un clic; la herramienta; la planta, el alzado y el 3D, con el volumen exacto), `src/visor/comprobaciones.test.ts` (la tabla, la ficha y armar, byte a byte con la CLI), `app/src/test/comprobacion.test.tsx`, y a mano en la app con el pórtico de dos plantas (medianera y centrada en CIM). Sin zapatas, la planta y el alzado salen byte a byte como antes. Los bancos de Chrome no se han pasado.

**CO5-i, las medianeras y las de esquina, también rectangulares (2026-11-29, a petición del usuario).** La tabla de lados sólo daba zapatas cuadradas, y una medianera salía mucho mayor que una centrada (en el pórtico de dos plantas, 2,35 × 2,35 × 1,05 frente a 1,65 × 1,65 × 0,40). Ahora `proponerZapata`, con linderos, busca dos: la cuadrada de siempre y una rectangular (`buscarZapata`, con B y L como puestos distintos: cuando falla el terreno prueba subir B y subir L y se queda con la que lo deja cumplir con menos área o la que más baja su aprovechamiento; a igualdad, la que crece a lo largo del lindero; nunca más alargada que `RELACION_LADOS` = 2; al bajar, cada lado por separado). Propone la rectangular sólo si ahorra al menos un `AHORRO_RECTANGULAR` = 1 % de hormigón (B·L·h), así que nunca sale más que la cuadrada ni un rectángulo por centésimas. Las centradas no cambian (cuadradas, los mismos bits).

- **Medido** (edificio de 3 × 3 pilares de 40 × 40 con viento de `validacion/co/modelosZapatas.ts`, los de borde de medianera hacia fuera y los de esquina de esquina, σadm = 200 kPa): las dos medianeras según X, de 2,90 × 2,90 × 1,00 a 2,40 × 3,30 × 1,00 (−6 % de hormigón cada una); las dos según Y y las cuatro de esquina se quedan cuadradas (la rectangular no ahorra el 1 %). Total, −1,7 % de hormigón. Con demandas escritas a mano y momentos en las dos direcciones, las medianeras −4 y −9 %; con sólo axil, la rectangular pedía más canto y gastaba un 4 % más, y se queda la cuadrada.
- **El ahorro es pequeño** porque en una medianera sin centradora alargar B no ayuda al terreno (el área equivalente apenas crece: la excentricidad crece con B) pero sí al vuelco, que también la pide. Con una viga centradora la excentricidad se la lleva la viga y la cuadrada ya es la buena.
- **Coste:** con linderos se hacen las dos búsquedas: de ~10–40 ms a ~60–180 ms por zapata en ese edificio. Las centradas, igual.
- **Confirmado por el usuario el 2026-12-22**: CO5-i (la relación 2 y el 1 % de ahorro).
- Pruebas: `armar/zapatas.test.ts` (lo propuesto cumple y, un puesto menos en cada lado, no; la rectangular nunca gasta más que la cuadrada y ahorra al menos el 1 %; la medianera, alargada a lo largo del lindero).

Las vigas centradoras y de atado como piezas que se comprueban, hechas en §8.35. El color de las zapatas en el 3D de Comprobación, las comprobaciones en el informe de `fem revisar` y las zapatas en el navegador de Modelo, hechos en §8.34.

### 8.34 CO6, lo que quedaba: las comprobaciones en el informe, las zapatas en el 3D y en el navegador (2026-11-29)

A petición del usuario («ciérralo»). El cálculo, las comprobaciones y lo que se propone no cambian.

- **El informe de `fem revisar`** (`src/agente/informe.ts`, `seccionComprobaciones`): un proyecto con armado en barras o con zapatas (`conArmadoComprobable`) lleva la sección «Comprobaciones del armado»:
  - por tipo (pilares por tramos, vigas por vanos, losas, uniones de punzonamiento, zapatas), cuántas partes cumplen, no cumplen, no tienen armado, cumplen con algo sin comprobar o no se comprueban, y la peor con la comprobación que manda;
  - la tabla de lo que no cumple, no tiene armado o tiene algo sin comprobar (las 40 primeras, lo que no cumple primero), con su armado, su aprovechamiento, la comprobación que manda con su artículo, su combinación y lo que queda sin comprobar;
  - los avisos de las comprobaciones (los de `fem comprobar`);
  - una línea más en el Veredicto («Comprobaciones del armado: cumplen las 22 partes», o cuántas no cumplen o no tienen armado de cada tipo).

  Son las fichas de la pestaña Comprobación (`pasosInforme` en `src/visor/comprobaciones.ts`, la misma caché por `Consultas`, que ahora se pone al día también sin sesión: `pasosAlDiaQ`), así que los números son los de `fem comprobar` y los de la app. **Sin armado, el informe no cambia ni un byte** (no lleva la sección). Lo que no se puede comprobar va a los avisos de la sección y el resto del informe sale igual.
- **La Revisión de la app**, con el armado del editor y los datos de la obra en el pedido (como Comprobación: cambiarlos no recalcula). La provisional sale con la sección «Comprobando el armado…» si falta algo en la caché. El pedido nuevo `revision-armado` (una tarea, por turnos y con su avance) la pone al día, y la final es la de `fem revisar` byte a byte. Si ya se ha pasado por Comprobación con ese armado, sale al momento. Con otro armado, la revisión se compone otra vez sin rehacer lo de los resultados (lo preparado se guarda por `Consultas`).
- **Las zapatas en el 3D de Comprobación** (`clasesSolido` con `zapatas`): cada prisma, del color del aprovechamiento de su zapata. El pedido `comprobacion-solido` usa el sólido con las zapatas de `armado.zapatas` (el del pedido `solido` con las mismas, triángulo a triángulo). Por eso en las pestañas de pilares, vigas y losas las zapatas también se ven, en gris.
- **Las zapatas en el navegador de Modelo:** el grupo «Zapatas» en «Objetos», con las de la planta activa (la de arranque de su pilar) y sus medidas; un clic elige `<pilar>/Z`, como en la planta.
- **Validación:** `src/visor/revisionArmado.test.ts` (el pórtico de la app con todo el armado propuesto: los números del informe son los de `fem comprobar --todos`; la provisional espera y la final tiene el sha256 de `fem revisar`; con otro armado cambia y sin armado no lleva la sección) y `comprobacionVistas.test.ts` (cada triángulo de una zapata, con la clase de la suya en la tabla).
- **Medido:** en el pórtico de la app, 22 partes y la sección en el informe; `fem revisar` tarda lo que tarda `fem comprobar` de más (aquí, unos segundos; en el edificio de 7 plantas con el sismo, los minutos de comprobarlo todo).
- **No hecho:** el informe no dibuja el armado (las figuras siguen siendo el modelo y la uz); en el 3D, una zapata no se elige (se elige su pilar).

### 8.35 CO5-j, las vigas centradoras y de atado (2026-11-29)

A petición del usuario. Hasta aquí, el módulo de zapatas resolvía la viga centradora (se lleva la excentricidad de la zapata de medianera o de esquina) y daba su cortante y su momento como información, pero la viga no tenía sección ni armado, la zapata del pilar interior no veía lo que la viga le descarga, y las vigas de atado no existían.

**Decidido por el usuario al empezar:**

- **CO5-j1, fuera del modelo:** una lista propia en el armado (`armado.vigasCimentacion`), como las zapatas (CO-j). El cálculo sigue con las bases empotradas y no cambia ni un bit. La alternativa (vigas del modelo sobre zapatas elásticas) es la fase de cimentación elástica que quedó fuera en CO2-l.
- **CO5-j2, el axil de las de atado, el de la NCSE-02 §4.3.2** (leída del texto de la norma: «capaces de resistir un esfuerzo axial, tanto de tracción como de compresión, igual a la carga sísmica horizontal transmitida en cada apoyo»; con ac ≥ 0,16 g tienen que ser vigas de hormigón armado, y con menos puede valer la solera). Aquí: la mayor fuerza horizontal de la base de sus dos pilares en las combinaciones sísmicas de ELU. Sin situación sísmica no hay axil.
- **CO5-j3, la descarga en la zapata interior, «con y sin»:** se comprueba con su carga entera y, además, con lo que sus centradoras le descargan.

**El dato** (`VigaCimentacion`, `src/comprobaciones/armado.ts`): `armado.vigasCimentacion.<id>` = `{ de, a, b?, h?, material?, armado? }`, con los dos pilares que une, la sección en m y el armado de un vano de viga, corrido de zapata a zapata. **Es centradora la que alguna zapata tiene en sus `centradoras`** (que sigue siendo donde se declara: es de la posición de la zapata); las demás son de atado. Fuera de la huella. Se valida (`armado/viga-cimentacion`: pilares que no existen o que nacen sobre otra pieza, dos vigas entre los mismos pilares, un material que no es hormigón) y sigue a sus pilares y a su material en el editor (`seguirZapatas`).

**Los esfuerzos de la centradora** (`comprobar/zapatas.ts`): de cada llamada al módulo de zapatas se guardan, por centradora, el mayor momento en la cara interior de la zapata que tracciona la cara superior de la viga y el que tracciona la inferior, con su cortante; los de las combinaciones sísmicas aparte; los de la ELS cuasipermanente (las demandas de la zapata dan también sus cargas `cp`); y **la descarga al pilar interior por combinación** (mínima y máxima: con el sismo hay varias ternas), característica y de cálculo.

**Comprobar** (`src/comprobaciones/vigasAtado.ts`): como un vano de viga, con el módulo de vigas de Concreta (`comprobarVano`, sin tocar), en tres zonas entre las caras de las dos zapatas: el momento de la centradora es lineal, M·(ℓ − s)/(ℓ − dCara), hasta cero en el eje del pilar interior, y su cortante, constante. Además, aquí:

- **el axil de atado:** la tracción con todo el acero longitudinal (`atado-traccion`) y la compresión con la sección (`atado-compresion`, sin pandeo: la viga va contra el terreno), con la capacidad M–N del módulo;
- **en una centradora, la flexión de las combinaciones sísmicas con esa tracción** (`inicio/…-flexotraccion-sismo`);
- **la armadura mínima de las dos caras** aunque no traccionen (`minimos/…-as-min`): una riostra no tiene momento;
- sin situación sísmica, la fila informativa `atado-axil`.

El recubrimiento es el de las zapatas (`recubrimientoZapatas`). La flecha no se comprueba. Lo que no se puede comprobar (la zapata excéntrica sin dimensiones, dos zapatas que se tocan, un pilar sin reacción en su base, sin combinaciones de ELS) va a `pendientes`.

**Proponer** (`proponerVigaCimentacion`): la sección del proyecto si la tiene; si no, la primera de `SECCIONES_ATADO` (de 0,40 × 0,40 a 0,80 × 1,50) que se arma con barras de hasta Ø20 (`DIAMETRO_PREFERIDO`: antes más canto que Ø25), o la primera que se arma. El armado, de las tablas de las vigas, subiendo lo que arregla la fila que falla y bajando después cada cosa un puesto: lo propuesto cumple y con un puesto menos en cualquier armadura, no. Una centradora que no estaba en la lista se crea con un id nuevo (`VC1`…).

**La zapata del pilar interior** (`conDescargas`, `src/comprobaciones/zapatas.ts`): a cada una de sus cargas se añade la misma con su axil menos la descarga de su combinación (la suma de las de todas las centradoras que le llegan; la mínima y la máxima). Así la presión y el armado se comprueban también con la carga entera, y el vuelco, el deslizamiento y el despegue, con la descargada; si la viga carga el pilar (descarga negativa), con eso de más. Las zapatas se hacen en orden (la excéntrica antes que la interior, también en cadena: esquina → medianera → centro); las que hacen falta y no se piden se comprueban con la del proyecto sin listarlas; un ciclo, o una excéntrica sin dimensiones, deja la interior pendiente. En la app, lo comprobado de una zapata se guarda también por las zapatas con centradoras.

**Avisos:** `comprobacion/sin-viga-cimentacion` (una centradora o una viga sin sección o sin armado: no se da por comprobada), `comprobacion/vigas-cimentacion-hipotesis` (lo que se supone) y, con situación sísmica, `comprobacion/zapatas-sin-atar` (las zapatas sin vigas en dos direcciones, NCSE-02 §4.3.2). En `fem`, sustituyen a `comprobacion/centradoras-sin-comprobar`.

**CLI, MCP y skill:** `fem comprobar` y `fem armar` dan `vigasCimentacion` y `resumen.vigasCimentacion` con las zapatas (`--tipo zapatas`, o con un pilar: sus vigas); `--escribir` guarda `armado.vigasCimentacion`. Las zapatas llevan `descargas`.

**Medido** (`validacion/co/medirCentradoras.ts`, `out_medirCentradoras.txt` y `out_medirCentradorasSismo.txt`; el edificio de 3 × 3 pilares con los de borde de medianera y los de esquina de esquina, todos con centradora al interior):

- **con viento:** las 9 zapatas y las 12 centradoras se proponen y cumplen en 2 s. Las centradoras llevan de 68 a 112 kN de cortante y de 314 a 480 kN·m en la cara de la zapata, y salen de 0,40 × 0,60 a 0,50 × 0,70 con 5–6Ø20 o 10Ø16 arriba. La zapata central recibe hasta 58 + 48 + 48 + 58 kN de descarga;
- **con el sismo del programa** (ab = 0,16 g): el axil de atado es de 94 kN, y manda la flexión sísmica con esa tracción en las centradoras de las esquinas. **Las dos medianeras a las que llegan las centradoras de dos esquinas no tienen propuesta:** con las dos descargas a la vez (122 kN cada una, con los signos pésimos) el módulo no equilibra la zapata. Tarda 68 s (los signos pésimos por las cargas con y sin descarga);
- **en el ejemplo de la app** (una copia, con dos medianeras con centradora y dos riostras): `fem armar --escribir` y `fem comprobar` dan lo mismo; la medianera con centradora sale de 1,10 × 1,65 × 0,40.

**Validación:** `src/comprobaciones/vigasAtado.test.ts`: la estática de la centradora a mano (R = N/(1 − e/ℓ), ΔN = R·e/ℓ, M = ΔN·(ℓ − dCara)) a 1e-9; las zonas que se le dan al módulo; la tracción y la compresión de atado con su fórmula a 1e-9; lo propuesto cumple y un puesto menos no; la zapata con descargas nunca sale mejor que sin ellas; el edificio con viento y con sismo; el dato y su seguimiento. Pasan las 1 725 pruebas de comprobaciones, agente, editor y generales y las 359 del worker. Sin centradoras ni vigas en el proyecto, lo de las zapatas sale igual (sus pruebas y referencias, sin tocar).

**Decisiones de Claude, confirmadas por el usuario el 2026-12-22 (`decisiones-por-confirmar.md`):**

- **CO5-j4:** el axil de atado es la fuerza horizontal total de la base en la combinación sísmica (no sólo la parte del sismo), del mayor de los dos pilares.
- **CO5-j5:** la compresión de atado, sin pandeo.
- **CO5-j6:** las descargas de todas las centradoras que llegan a un pilar se suman con sus extremos (con el sismo, los signos pésimos de cada una a la vez): del lado seguro, y es lo que deja sin propuesta a las medianeras del edificio con sismo. **Cambiada por el usuario el 2026-12-05:** se suman caso a caso y se combinan con la carga del pilar (§8.40).
- **CO5-j7:** la tabla de secciones y la preferencia por barras de hasta Ø20.
- **CO5-j8:** el recubrimiento, el de las zapatas, y el armado corrido (sin refuerzo junto a la zapata excéntrica).
- **CO5-j9:** la centradora se comprueba desde la cara de la zapata excéntrica; dentro de ella no (la arma la zapata).

**No hecho:** la app (dibujar las vigas de atado, su ficha, su pestaña en Comprobación y su despiece: hoy las centradoras se declaran en la ficha de la zapata y lo demás, desde el agente); el informe de `fem revisar`; la carga de compactación sobre las vigas de atado del Anejo 19 §9.8.3(2), por contrastar con su texto; el peso de la viga y las cargas sobre ella (un cerramiento); los anclajes en las zapatas; la solera como atado; el coste con el sismo.

### 8.36 CO5-j, las vigas de cimentación en la app (2026-11-30)

A petición del usuario, tras §8.35: las vigas centradoras y de atado se ponen en Modelo y se comprueban, se proponen y se cambian en Comprobación · Zapatas. El cálculo no cambia, ni lo que da `fem comprobar` o `fem armar`.

**Modelo** (`src/editor/vigasCimentacion.ts`, `src/editor/dibujo/vigaCimentacion.ts`, `app/src/editor/FichaVigaCimentacion.tsx`):

- **La herramienta «Viga de cimentación»,** tras Zapata: un clic en cada uno de los dos pilares, en la planta donde arrancan; mientras, la banda que quedaría. Si une una zapata de medianera o de esquina a la que aún le falta una centradora con otro pilar, es su **centradora** (se apunta en `centradoras` de esa zapata en el mismo paso, y esa zapata pasa a ser su `de`, se pinche en el orden que se pinche); si no, o con la casilla de la plantilla quitada, de **atado**. La sección, si la plantilla la da; si no, la propone Comprobación.
- **El dibujo en planta** (`capaZapatas`, estilos `viga-cimentacion` y `viga-cimentacion-provisional`): la banda de cara a cara de las zapatas con su ancho (sin sección, 0,40 m provisional y de trazo fino), el eje hasta los pilares (el de una centradora, con el trazo de siempre) y el rótulo «VC1 · 0,40 × 0,60». Las caras son las del contorno de las zapatas del proyecto (`salida`, ahora en `armado.ts`; sin medidas, su contorno provisional). Una centradora que una zapata declara y no tiene viga se sigue dibujando por su eje y elige su zapata.
- **Se elige** con su id de selección, `<id>/VC`; Supr la quita (si era centradora, deja de serlo en su zapata). **Propiedades:** el tipo (de atado, o centradora de la zapata de uno de sus dos pilares, si es de medianera o de esquina y le falta una), la sección, el hormigón y «Quitar».
- **El alzado y el 3D** (`vistaAlzado` con `vigasCimentacion`, `piezasZapatas(f, zapatas, vigas)`): con la cara de arriba en la cota de la base de sus pilares (la de las zapatas) y su canto hacia abajo; sin sección, 0,40 × 0,50 provisional. En el alzado, la viga que va por el plano se ve a lo largo, entre las caras de las zapatas, y la que lo cruza, en sección (`cortePlano`); la que el plano corta dentro de una zapata no se ve. En el 3D sólido, un prisma de tipo `zapata` (el filtro «Zapatas» las coge) con su id de selección.
- **El navegador:** el grupo «Vigas de cimentación», las de la planta activa con los pilares que unen; un clic elige la viga.
- **No hecho:** Mover y Copiar no las cogen (siguen a sus pilares, porque son un par de pilares).

**El worker** (`src/visor/comprobaciones.ts`): las vigas son filas de la pestaña de las zapatas, no un tipo nuevo.

- Cada viga va con la zapata de su `de` (lo comprobado se guarda por pilar). Un pilar al que toca alguna viga o alguna centradora depende de todas las zapatas y todas las vigas: cambiar una vuelve a comprobar las que tienen vigas, y las demás salen de la caché.
- Su ficha: `armado.tipo` y `geometria.tipo`, `vigasCimentacion` (la viga del proyecto con su id, si está; su sección, su luz entre caras, los ejes de sus pilares y lo que tapa cada zapata). `clave`, `VC:<de>><a>` (no cambia al proponerla); `pieza`, su id («VC1»; sin viga en el proyecto, «P1–P5»); `objeto`, `<id>/VC`, con lo que se elige en las vistas (`ParteComprobada.objeto`, `TipoElegible` `vigaCimentacion`).
- **Proponer** (`pasosArmar`): con las zapatas, sus vigas (`armado.vigasCimentacion`; las centradoras que no estaban, con su id). Tres opciones nuevas de `pasosZapatas`: `conservar` («sólo lo que falta»: lo que el proyecto da entero se comprueba y no se propone, zapatas y vigas), `conservarVigas` (al proponer una zapata sola, sus vigas completas se quedan) y `soloViga` (el «Proponer» de una viga: las zapatas no se tocan).
- Los avisos que cuentan todas se rehacen con todas las fichas: `comprobacion/sin-viga-cimentacion` y, con sismo, `comprobacion/zapatas-sin-atar` (`diagnosticoAtado`, sacado de `pasosZapatas`). Fuera `comprobacion/centradoras-sin-comprobar`.
- **La planta, el alzado y el 3D de Comprobación:** cada viga, de cara a cara de las zapatas, del color de su aprovechamiento (en la planta y en el alzado, con su rótulo), y se elige por su id.

**La pantalla** (`app/src/pantallas/Comprobacion.tsx`, `src/editor/armadoBarras.ts`): en la lista y en la tabla, cada viga detrás de la zapata de su `de`; en el banco, el croquis de un vano de viga entre las caras de las zapatas y el formulario de la viga entera: su sección (b, h, en m) y su armado corrido (inferior, superior, cercos y piel). «Aplicar» escribe `armado.vigasCimentacion` (una centradora que no estaba, con el primer id libre); «Quitar» deja los pilares que une y su hormigón, que son de Modelo.

**El despiece** (`porticoVigaCimentacion` en `vigasAtado.ts`): la viga es un pórtico de un vano entre las caras de las dos zapatas, que hacen de apoyos (de su cara de fuera a la que da a la viga), y se despieza con lo de las vigas (`despiecePortico`, §8.13, CO6-h) y el recubrimiento de la cimentación: la inferior y la superior, corridas, entran en cada zapata su anclaje básico, rectas si caben hasta su cara de fuera y, si no, con patilla; los cercos, contados; y la medición con el acero. La ficha lo trae (`geometria.portico`) y el banco lo dibuja en lugar del croquis, siguiendo a lo que se escribe. Sin envolventes ni área capaz: la viga no está en el cálculo. El anclaje es el de la sección del proyecto: al cambiar b o h en el formulario, hasta «Aplicar» no cambia.

**El informe** (`pasosInforme`): las vigas de cimentación, en su fila («Vigas de cimentación»), aparte de las zapatas; lo que no cumple, con su tipo.

**Validación:** `src/editor/vigasCimentacion.test.ts` (la viga nueva y su tipo, quitarla y cambiarla; la banda a mano; la herramienta da la operación de `vigaCimentacionNueva`; el formulario; y en el worker, con el edificio de 3 × 3: la tabla con los números de `comprobarZapatas`, la ficha y la planta, «Proponer» una viga sólo cambia ésa, «sólo lo que falta» y la zapata sola conservan lo escrito; el alzado a lo largo y en sección y el volumen del prisma, a mano; en Comprobación, la clase de cada triángulo y el largo de la viga en el alzado; el despiece, con las barras dentro de las dos zapatas y la medición que suma sus filas; y el informe, con las vigas aparte). A mano en la app con el pórtico (también el 3D y el alzado de Modelo): dos zapatas, la viga con dos clics, la propuesta de toda la obra (VC1, 0,40 × 0,40 con 3Ø12 y cØ6/250, 0,12 por el axil de atado de 36,5 kN) y «Proponer» de la viga sola. Los bancos de Chrome no se han pasado.

**Visto:** «Proponer» de una viga sola tarda lo que tardan en comprobarse sus dos zapatas (~10 s con el sismo en el pórtico): `pasosZapatas` las rehace para tener su cara y su descarga.

**No hecho:** el despiece no está en `fem` (como el de las demás vigas); las esperas de los pilares en la viga y el cruce de sus barras con la parrilla de la zapata no se miran.

### 8.37 Zapatas rígidas por defecto, varias a la vez en Modelo y el plan de la zapata combinada (2026-12-05)

De la prueba de uso del usuario con la vivienda: «las da de 40 cm de espesor, lo que las hace flexibles; yo haría que fueran rígidas por defecto», «si se solapan, que formen una sola» y «poder elegir varias a la vez en Modelo y cambiar los parámetros que tengan iguales».

**Rígidas por defecto** (`armar/zapatas.ts`, `obra.armado.zapatasRigidas`, por defecto sí): lo propuesto es rígido según el módulo de zapatas (su mayor vuelo, sin el de una dirección con viga centradora, no pasa de 2h; CE A19 §9.8.2, EHE-08 58.2.1.1). Una zapata que cumple todo pero sale flexible sube el canto, como si fallara una fila del canto, y al bajar no se acepta un canto que la deje flexible: con un canto menos, o no cumple o es flexible. Si ningún canto de la tabla (hasta 2,00 m) la deja rígida —una de esquina sin centradoras, con vuelos de metros—, se propone la flexible que cumple (buscada desde el principio, la misma que sin pedir rígidas), con el aviso `comprobacion/zapata-flexible`. Con `zapatasRigidas: false` (casilla «Zapatas rígidas» de Datos de la obra), la de antes. Lo que el ingeniero escribe no se toca: una zapata dada con 0,40 se comprueba como es, flexible o rígida (el banco ya dice cuál, «Comportamiento»).

- **Lo que cambia:** sólo lo propuesto, y sólo donde la menor que cumplía era flexible. En la prueba sintética de CO5 (hasta 1 100 kN, 200 kPa, pilar de 50 × 30), la centrada pasa de 2,15 × 2,15 × 0,45 (flexible) a 2,15 × 2,15 × 0,50; la medianera (2,95 × 4,15 × 1,25) ya era rígida y no cambia; la de esquina sin centradoras (5,45 × 5,45 × 0,65) no tiene rígida en la tabla y sale igual, con su aviso. El coste, unas pocas zapatas probadas más (de 45 a 49 en la centrada). Las referencias congeladas de CO1–CO4 no tienen zapatas y salen idénticas.
- **Visto:** las tres zapatas de la captura del usuario (1,35, 1,60 y 1,70 m bajo pilares de 30 con 0,40) ya eran rígidas por esa regla (vuelos de 0,53 a 0,70 m ≤ 0,80). Si el usuario quiere un criterio más estricto (un canto mínimo, o la rigidez relativa frente al terreno), es otra regla.

**Varias a la vez en Modelo** (`comunZapatas`, `zapatasCambiadas` y `linderosDeTipo` en `src/editor/zapatas.ts`; `FichaVarias` en `app/src/editor/FichaZapata.tsx`): con varias zapatas elegidas, Propiedades da lo que tienen en común —el tipo y el lindero (o la esquina), B, L y h, el hormigón y las tierras— con «varios» donde no lo es, y lo que se escribe va a todas en un paso de deshacer. Cambiar el tipo conserva el lindero que cada una tenía. Las medidas de cada zapata siguen yendo juntas: un canto escrito a zapatas sin medidas espera a B y L. Las vigas centradoras son de cada pilar: se eligen con una sola.

**Solapadas:** sigue el aviso `comprobacion/zapatas-solapadas`; cada una se comprueba como aislada. Que formen una sola es la zapata combinada, que no hay en Concreta (ni `isolatedFooting` ni `pileCap` la cubren): es código propio con su oráculo, como las vigas centradoras (§8.35). **Plan, decidido por el usuario el mismo día como se recomendaba y hecho en §8.38:**

- **ZC-a, cuándo se forma:** (recomendada) «Proponer» une en una combinada las aisladas propuestas que se pisan o quedan a menos de 10 cm, y en Modelo, con varias zapatas elegidas, «Unir» las une a mano; o sólo a mano.
- **ZC-b, qué pilares:** (recomendada) primero dos pilares; tres o más, sólo si están alineados (a menos de 15° de la recta del primero al último); en L o en grupo, una losa.
- **ZC-c, la forma:** (recomendada) rectangular, con el eje largo por los pilares y el centro en la resultante de las cargas características permanentes y variables (G + Q, que es lo que deja la presión más uniforme); el ingeniero puede moverla a lo largo de su eje (`desplazamiento`) o fijar B y L. Un lindero la deja enrasada por ese lado.
- **ZC-d, el cálculo:** (recomendada) rígida, como las aisladas por defecto (vuelo ≤ 2h y, a lo largo, que el canto la haga rígida frente al terreno; si no, aviso y no se propone), con la presión lineal bajo la resultante de cada combinación; a lo largo, una viga apoyada en los pilares con la presión hacia arriba (flexión y cortante a un canto útil de la cara, con el módulo de vigas como en las centradoras); a lo ancho, bajo cada pilar, una banda de ancho c + h que vuela como una zapata aislada; el punzonamiento de cada pilar y el vuelco y el deslizamiento del conjunto. Oráculo independiente en Python y la losa de cimentación del motor (LC) con un balasto muy rígido como contraste.
- **ZC-e, el dato:** `armado.zapatasCombinadas.<id> = { pilares, B?, L?, h?, desplazamiento?, linderos?, material?, tierras?, inferior?, superior?, transversal? }`, fuera del modelo como las aisladas; un pilar con combinada no lleva aislada.

**Validación:** `armar/zapatas.test.ts` (lo propuesto es rígido salvo con aviso; con un canto menos, no cumple o es flexible; con `zapatasRigidas: false`, el menor que cumple, flexible en ese caso; la de esquina, flexible con su aviso), `src/editor/zapatas.test.ts` (lo común, el cambio a todas y su operación, que valida) y `app/src/test/fichaZapata.test.tsx` (la ficha de varias). Pasan las pruebas de comprobaciones, editor, agente y las del worker de comprobaciones (1 749). Sin pasar los bancos de Chrome.

### 8.38 ZC, la zapata combinada (2026-12-05)

**Decididas por el usuario** ZC-a…ZC-e como se recomendaban (§8.37). Es código propio (`src/comprobaciones/combinadas.ts`): el módulo de zapatas de Concreta sólo se usa para lo del terreno, que no depende de la forma.

- **Dónde va (ZC-e):** `armado.zapatasCombinadas.<id>` = `{ pilares, L?, B?, h?, centro?, lindero?, material?, tierras?, inferior?: { x, y }, superior? }` (m y mm), fuera del modelo y de la huella como las aisladas. Un pilar con combinada no lleva aislada (es un error del proyecto). El cálculo sigue con las bases empotradas.
- **Qué pilares (ZC-b):** dos o más, en la misma planta, alineados a menos de 15° de la recta del primero al último (`ejeCombinada`); si no, una losa.
- **Ejes y forma (ZC-c):** x a lo largo, del primer pilar al último; y a lo ancho. L va según x y B, a lo ancho. El centro a lo largo es la resultante de G + Q característica (`centro` lo fija, en m desde el eje del primer pilar). `lindero: "inicio" | "fin"` la enrasa con la cara de fuera del pilar de ese extremo. Los lados del pilar se proyectan sobre los ejes de la zapata, también girado.
- **El cálculo (ZC-d), rígida:**
  - la presión lineal bajo la resultante de cada combinación: GEO para el terreno (con el módulo de zapatas: presión, excentricidad, vuelco y deslizamiento) y ELU para el hormigón;
  - rígida frente al terreno (ACI 336.2R, Hetényi: luces ≤ 1,75/λ y vuelos ≤ 0,88/λ, con k el balasto de `obra.terreno.balasto` o, sin él, 120·σadm), fila `rigidez-terreno`;
  - a lo largo, una viga con las cargas de los pilares y la presión hacia arriba: flexión inferior y superior (sin superior, el Mfis del hormigón en masa), cortante a un canto útil de las caras (no en vuelos rígidos) y el despegue en ELU;
  - a lo ancho, bajo cada pilar, una banda de c + h: biela y tirante si vuela ≤ 2h, flexión y cortante si no;
  - el punzonamiento de cada pilar, con su perímetro recortado por los bordes (abierto en un lindero), y la biela en su cara;
  - las cuantías mínimas, las separaciones y los anclajes (a lo largo con el vuelo mayor y σ del momento en el vuelo; si recta no cabe y con patilla sí, fila informativa).
- **Proponer (ZC-a):** «Proponer» (y `fem armar`) une en una combinada las aisladas propuestas que se pisan o quedan a menos de 10 cm (`UNIR_A_MENOS_DE`), si sus pilares están alineados y no llevan centradoras; si no, avisa (`comprobacion/zapatas-sin-unir`) y se quedan aisladas solapadas. La combinada propuesta es la de menos hormigón de la tabla de largos y cantos que cumple y es rígida; si ninguna rígida vale, la flexible con aviso. Una combinada escrita sin medidas, igual.
- **En Modelo:** con varias zapatas elegidas, «Unir en una combinada» (`unirZapatas`: quita sus aisladas y las centradoras que iban a esos pilares; pasa el hormigón y las tierras si son comunes, y el lindero de un extremo); la combinada se elige (`<id>/ZC`), Supr la quita y Propiedades (`FichaCombinada`) da sus pilares, el lindero o el centro, las medidas (juntas, vacías las propone Comprobación), el hormigón, las tierras, «Separar» (cada pilar vuelve a una aislada sin medidas) y «Quitar». La herramienta Zapata no pone aislada a un pilar de una combinada. Se dibuja en planta («ZC1 · L × B × h»; sin medidas, un contorno provisional), en el alzado y en el 3D sólido.
- **En Comprobación · Zapatas:** su fila (`ZC:<id>`), la planta, el alzado y el 3D por aprovechamiento, el banco con su croquis (planta con los pilares y las barras, y la sección a lo ancho) y el formulario (L, B, h, centro e inferior y superior), y «Proponer».
- **CLI:** `fem comprobar` y `fem armar` dan `zapatasCombinadas` (con su resumen); con ids detrás, también el de una combinada; `--escribir` guarda las propuestas y quita las aisladas que sustituyen.

**Medido** (edificio de 3 × 3 pilares de CO5, 250 kPa): P1–P2 (6 m), 6,80 × 1,55 × 0,85 con inferior Ø16/175 a lo largo y Ø12/100 a lo ancho y superior Ø16/125 (manda la flexión superior entre pilares, 0,995); P1–P2–P3 (12 m), 12,80 × 1,70 × 0,75 (manda el cortante a lo largo, 0,996). Unos 2,5–3 s por combinada propuesta (16 llamadas al módulo de terreno).

**Validación:** `src/comprobaciones/combinadas.test.ts`, frente al oráculo independiente `validacion/co/oraculo_combinada.py` (`oraculo-combinada.json`: resultante y presión a 1e-7, M y V a lo largo a 1e-9, la banda transversal a 1e-6, MRd a ≤ 1,5 %, VRd,c a 1e-9 y el punzonamiento a ≤ 0,2 %); en el edificio, lo propuesto cumple y es rígido y con un canto menos no; girado 90°, los mismos aprovechamientos; con el sismo, nunca menos; unir al proponer y no unir en L. `src/editor/combinadas.test.ts` (unir, separar, cambiar, la geometría del editor es la de las comprobaciones y la herramienta Zapata), `src/visor/comprobaciones.test.ts` (la fila y la ficha del worker son las de `fem comprobar`) y `app/src/test/fichaZapata.test.tsx` (Unir y la ficha). Sin pasar los bancos de Chrome.

**Confirmados por el usuario el 2026-12-05:** el balasto por defecto de la rigidez (120·σadm, sólo para esa fila), la banda transversal de c + h y los 10 cm para unir.

### 8.39 Los diámetros de obra y la base de las losas escrita en el forjado (2026-12-05)

**Decidido por el usuario,** al repasar las decisiones de CO2, CO3, CO5 y CO6:

- **El Ø8 y el Ø6, para cercos;** el Ø8 vale también para algún refuerzo longitudinal de vigas o losas. La armadura base de las losas, **desde Ø10**: «armar con barras del 8 en longitudinal no es práctico».
- **Las longitudinales de las vigas, desde Ø12:** «no haría una viga con 4 redondos del 10 en las esquinas aunque cumpliera». Ya era así (`DIAMETROS_VIGA` = 12…25 y la piel de Ø12); con una cara un diámetro (CO2-b), un refuerzo de Ø8 sobre una corrida de Ø12 no cabe en el dato, así que en las vigas todo lo longitudinal sigue desde Ø12.
- **Cercos de Ø12** en las tablas.
- **La base de una losa se define en el forjado,** en Modelo, y «Proponer» la respeta.

**Hecho:**

- `armar/losas.ts`: la base y la parrilla de los ábacos salen de `DIAMETROS_BASE_LOSA` (Ø10 a Ø25); los refuerzos, de `DIAMETROS_LOSA` (desde Ø8). Los cercos de ábacos y macizas, con Ø12 (`DIAMETROS_CERCOS_LOSA`); los de los nervios, sin él (un nervio de 12 cm).
- `armar/vigas.ts`: `DIAMETROS_CERCO` con Ø12. **Los de Ø12, detrás de los de hasta Ø10** (`CERCO_HABITUAL`; en las losas, igual): con el orden por acero, un cØ12/300 empata con un cØ6/75 y, a igual acero, la tabla prefiere el más separado. En el pórtico con sismo salían cØ12/300 junto a los apoyos, que no es lo que se hace en obra. Ahora el Ø12 sólo entra si con Ø6–Ø10 a 60 mm no basta. **Decisión de Claude, confirmadas por el usuario el 2026-12-22 (`decisiones-por-confirmar.md`).**
- **`ArmadoForjado.baseFija`:** la base (y la parrilla de los ábacos, si se da) es del usuario. `proponerLosa(…, { fija })` no la busca en las tablas y propone sólo refuerzos y cercos; la parrilla de los ábacos que no se da se propone. Con «sólo lo que falta», una losa con la base fija y sin refuerzos ni cercos también se propone (`pasosLosas`). Una base fija que no cumple una regla suya (la cuantía mínima, la separación) se conserva, y sale en `sinRefuerzo` con su motivo: un refuerzo no lo arregla.
- **En Modelo, Propiedades del forjado** (maciza, reticular o de cimentación), el grupo «Armado base» (`ArmadoBaseForjado`, con `src/editor/baseLosa.ts`): las cuatro armaduras (Ø desde 10 y separación; en un reticular, barras por nervio y Ø), «Igual en las cuatro», la parrilla de los ábacos (opcional) y «Aplicar», un paso de deshacer con la operación `armado`. Dice si la base es del programa o del usuario, y los refuerzos y cercos que se conservan; «Que la proponga el programa» quita `baseFija` (y el armado entero si sólo había la base). `fem armar --escribir` conserva `baseFija`; la skill lo explica.

**Lo que cambia** (`validacion/co/cambiosDiametros.ts`, `out_cambiosDiametros.txt`; referencias de CO3 y CO4 regeneradas a sabiendas, la de CO2 idéntica):

- vigas: ningún vano cambia;
- losas: la base de Ø8 pasa a Ø10 o a 1Ø12 por nervio, y la parrilla de los ábacos del reticular de Ø8/100 a Ø10/150; los refuerzos se reajustan (más de 1Ø8 por nervio donde antes iba la base de Ø8). Todas siguen cumpliendo;
- punzonamiento: en `losa-bordes-7m` y `reticular-bordes`, vEd/vRd,c +0,4…+1,0 % por la cuantía de la base nueva; todas cumplen igual.

**Validación:** `src/editor/baseLosa.test.ts`, `losas.test.ts` (la base desde Ø10, la base fija conservada y que cumple, «sólo lo que falta», la base bajo la mínima), `armar/vigas.test.ts` (la tabla de cercos) y `app/src/test/formulario.test.tsx` (la ficha: los diámetros, lo que falta, la operación y «Que la proponga el programa»). Pasan las pruebas de comprobaciones, editor y agente (1 752). En la app, con la vivienda: la base 1Ø12 por nervio escrita en L-CUB-S se conserva al entrar en Comprobación, que propone sus refuerzos, cercos y ábacos. No llega a la mínima superior (1,78) y la losa no cumple, que es lo esperado. Sin pasar los bancos de Chrome.

**Quedan, de las decisiones repasadas el mismo día:** CO6-g (cortar sin solape dos refuerzos que se pisan), CO5-j6 (las descargas de las centradoras, sumadas por combinación) y el θ del decalaje de CO6-h, propuestos por Claude. Decididos por el usuario y hechos en §8.40.

### 8.40 CO6-g, CO5-j6 y CO6-h: unir los refuerzos que se pisan, las descargas por caso base y el θ del decalaje (2026-12-05)

**Decidido por el usuario** («haz los tres cambios pendientes que me propusiste»), al repasar las decisiones de CO2, CO3, CO5 y CO6 (§8.39).

**CO6-g, los refuerzos de las losas que se pisan se unen** (`despiece` en `armar/losas.ts`). Dos refuerzos de la misma armadura que, alargados con su decalaje y su anclaje, se pisan (sus zonas, a menos de la suma de lo que se alargan las dos: unas dos veces el decalaje más el anclaje) eran los que se cortaban a mitad del hueco entre sus zonas: cada barra se quedaba con la mitad del hueco más allá de su zona, menos que su anclaje. Ahora son un solo refuerzo continuo, el rectángulo que envuelve los dos, con el diámetro que pida su peor estación. Siguen cortándose sólo dos que, unidos, cruzarían un hueco de la losa (cada uno en un trozo, CO6-k), y las zonas de cercos (`cortar`), que no se anclan.

- **Lo que cambia:** nada en las referencias de CO3 y CO4, que salen idénticas byte a byte. En ellas hay un solo corte, en la vivienda, entre dos refuerzos de trozos de losa distintos (unidos cruzarían el borde de la losa), que se sigue cortando; y la unión nueva no entra tampoco en las losas del muestrario, el núcleo y la vivienda de los ejemplos de la app. Es un caso poco frecuente: dos vanos seguidos cuyas zonas no se unen por la holgura de 1,2 (muy distintas en ancho) y quedan cerca.
- **Lo que cuesta donde entra:** el rectángulo común cubre más que los dos (en la prueba, un vano ancho y otro estrecho a 0,43 m: 1,29 veces). El juez sigue siendo la comprobación del armado entero.

**CO5-j6, la descarga de las centradoras, por caso base** (`descargasPorCaso` en `comprobar/zapatas.ts`; `conDescargas` en `zapatas.ts`; `porCaso` y `cargasCon` en `demandas/zapatas.ts`). La descarga que una centradora da a su pilar interior es la del equilibrio del módulo de zapatas, ΔN = (R·e₀ − M)/ℓ con R = (N − M/ℓ)/(1 − e₀/ℓ) (en una esquina, con las dos vigas): lineal en (N, Mx, My) del pilar de la zapata excéntrica y sin término constante. Así que se calcula caso base a caso base (las mismas cuentas que el módulo, que no exporta su `equilibrio`, contrastadas con su `dN` combinación a combinación a 1e-9), y la zapata del pilar interior se comprueba, además de con su carga entera, con su axil menos la suma de las descargas de todas sus centradoras, **caso a caso, antes de combinar**: con el sismo, la parte estática y una sola amplitud combinada modo a modo (VS-o), como cualquier esfuerzo. Antes se sumaban, por combinación, la mínima y la máxima de cada centradora, que con el sismo son pésimas no simultáneas: la suma de amplitudes nunca es menor que la amplitud de la suma, así que lo de antes quitaba más axil del que puede quitar.

- **Una zapata excéntrica que recibe a su vez descargas** (una medianera con las centradoras de sus dos esquinas, que tiene la suya al pilar interior) pasa la suya con su axil ya descargado, el estado de verdad. Antes, con la mínima y la máxima de sus cargas con y sin las descargas que recibía.
- **Las demandas hechas a mano, sin casos base** (las de las pruebas), siguen sumando por combinación.
- **Medido** (`validacion/co/medirCentradoras.ts`, el edificio de 3 × 3 de CO5, A/B con un árbol de trabajo en el commit anterior):
  - con viento, las mismas propuestas y los mismos aprovechamientos (de 628 a 600 llamadas al módulo: la medianera pasa una sola descarga, no la de con y la de sin);
  - con el sismo del programa, antes 4 de 9 zapatas sin propuesta (las cuatro medianeras: «las vigas centradoras no equilibran la zapata», con las dos descargas pésimas de sus esquinas, 124 kN cada una) y la central sin comprobar (no se conocía lo que le descargaban); ahora las 9 zapatas y las 12 centradoras se proponen y cumplen (medianeras de 1,80 × 2,65 × 0,60; la central, de 2,25 × 2,25 × 0,50 con 84 kN de cada una de sus cuatro centradoras; `out_medirCentradorasSismo.txt`).

**CO6-h, el θ del decalaje, el mismo que el del cortante.** Ya lo era: el despiece de las vigas toma `COT_THETA_CORTANTE` (cot θ = 2) de los datos del módulo de vigas, el mismo con el que `calcRcShear` comprueba el cortante, y las vigas de cimentación, también. No cambia nada; la prueba de los pórticos lo exige.

**Validación:** `armar/despiece.test.ts` (dos vanos que se pisan, uno continuo; con el hueco mayor, cada uno el suyo; si unirlos cruzaría un hueco de la losa, cortados; y las zonas de cercos, cortadas), `vigasAtado.test.ts` (la descarga por caso base, combinada, es la del módulo en cada combinación; la carga del pilar interior con ella, a mano; con el sismo, nunca quita más axil que la suma de las pésimas, y sin él, lo mismo que antes) y `porticos.test.ts` (el θ). Pasan las pruebas de comprobaciones, del worker de comprobaciones, del editor y del agente, salvo la de los factores por dos ficheros nuevos de los muros (MU2), de otra sesión. Sin pasar los bancos de Chrome.

### 8.41 Proponer las zapatas, de siete a nueve veces más rápido (2026-12-06)

A petición del usuario: en Comprobación, las zapatas eran la parte más lenta. Lo propuesto y lo comprobado no cambian ni un bit (`validacion/zp/medir.ts`, con la huella antes y después; `out_medir.txt`).

**Dónde se iba el tiempo** (perfil de CPU, el edificio de 3 × 3 de CO5-j con el sismo): el 93 % en el punzonamiento del módulo de zapatas de Concreta. En cada llamada, `calcIsolatedFooting` busca el perímetro pésimo entre 80 (§6.4.4(2): los de dentro de 2d), y el área de cada uno (`areaComun`) integra sus esquinas redondeadas con 256 puntos por lado: unos 41 000 senos, cosenos y raíces por llamada. Al proponer, con el sismo, son ~60 000 llamadas por cada 9 zapatas. (`llamadas` del resumen cuenta sólo las de la comprobación final, no las de la búsqueda.)

**Los parches** (`scripts/copiar-concreta.ts`, `PARCHES`, con su texto en `scripts/parches-concreta/`; los primeros de la copia de Concreta, pensados para subirlos): la media altura g del contorno en cada punto y su cos θ sólo dependen de la geometría del pilar (sus caras según x) y de a, no de las cargas, y se repiten de una llamada a otra: se guardan (`puntosTramo`, hasta 4 096 tablas de 256 puntos, ~16 MB). Y cuando el bloque de presiones abarca entero el contorno en y (lo normal en una centrada), cada término de la suma deja de depender del bloque y la suma entera, hecha en el mismo orden, se guarda con la tabla. Las cuentas son las mismas en el mismo orden, así que el módulo da los mismos bits: `parcheZapata.test.ts` lo compara con el de Concreta (rehecho deshaciendo los parches) bit a bit en 450 entradas al azar, también con lo guardado ya en uso, y falla si se cambia el orden de una multiplicación. `copias.test.ts` comprueba que deshaciendo los parches y las extensiones sale el original de Concreta.

**En la propuesta** (`armar/zapatas.ts`): lo comprobado de cada zapata se comparte entre las búsquedas de una misma propuesta (la cuadrada, la rectangular de una medianera, que rehace al principio el camino de la cuadrada, y la «flexible» desde el principio), por sus puestos en las tablas, `parar` y la terna por la que empieza; la comprobación no depende de `rigidas`. Exacto y barato, pero gana poco (un 4 %).

**Resultado, en Node** (el motor de Chrome): el edificio de 3 × 3, de 61,7 a 8,9 s; las 6 primeras zapatas del edificio de 7 plantas de la app, de 53,4 a 6,1 s. En Bun, de 45,8 a 11,5 s. Lo que queda es el bucle de 256 puntos cuando el bloque de presiones recorta el contorno (con momentos grandes): su suma depende del bloque y no se puede guardar sin cambiar el orden de las sumas.

**Visto de paso, sin investigar:** en el edificio de 3 × 3, Bun y Node proponen zapatas distintas (otra huella), antes y después del cambio.

### 8.42 CO1-b, el cortante del pilar circular con las definiciones del CE (2026-12-17)

De la prueba de uso con un edificio existente de pilares redondos (dos de Ø60 no cumplían a cortante). **Decidido por el usuario:** el cortante del pilar circular, «todo según el Código Estructural», en lugar del cuadrado inscrito de §8.4.

**El CE no tiene una regla para el círculo.** El Anejo 19 (el EC2 de 2004 con el anejo nacional) da en §6.2 las definiciones generales, y aquí se aplican al círculo tal cual (`seccionesCortanteCircular`, `comprobar/pilares.ts`):

- **d** (§6.2.2(1)): de la fibra más comprimida al centro de gravedad de la armadura de tracción, las barras por debajo del centro;
- **Asl** (§6.2.2(1)): esas barras;
- **z = 0,9·d** (§6.2.3(1)), así que el cordón comprimido va a 0,1·d de la fibra comprimida;
- **bw** (§6.2.3(1), «la menor anchura entre el cordón traccionado y el comprimido»): la menor cuerda del círculo entre las dos, que es la de 0,1·d. La misma en VRd,c y VRd,máx;
- **σcp = NEd/Ac** (§6.2.2(1)), con el área del círculo (antes, la del cuadrado en tracción);
- **la peor orientación del anillo.** Entre dos giros en que una barra cruza el diámetro neutro las barras de tracción son las mismas y d crece al alejarse de ellos, y la capacidad crece con d; así que la peor está en uno de esos giros: con la barra del diámetro dentro (el menor d, n/2 barras con n par) o, con n impar, fuera (una barra menos y más d). Se calculan las dos y manda la menor, por separado para el cortante y para la biela.

**Lo que no es del CE:** el cerco circular sigue contando π/2 veces el área de su barra (las dos ramas por π/4, por su inclinación sobre la fisura): el CE no lo trata, y es lo que da la bibliografía (Feltham, 2004). Las secciones equivalentes de la bibliografía (bw ≈ 0,9·D, d ≈ 0,8·D, o bw = D y d = 0,8·D del ACI 318) dan un 50–80 % más de VRd,c y **no se usan**, porque no salen del CE.

**Oráculo** (`validacion/co/oraculo_cortante_circular.py`, sin dependencias; prueba `oraculo-cortante-circular.test.ts`): no razona la peor orientación, sino que gira el anillo por fuerza bruta (20 000 pasos por periodo y dos giros a 1e-9 rad de cada cruce) y en cada giro barre 2 000 cuerdas para bw. En 12 casos (Ø30 a Ø80, de 4 a 16 barras, con y sin cercos, en compresión y en tracción): el menor d, a 1e-6 mm; la orientación que manda, una de las dos candidatas (en el Ø45 con 5Ø20 y tracción manda la de una barra menos); VRd y VRd,máx, a menos del 0,5 % (los redondeos del módulo: áreas a la décima y fcd 16,7).

**Lo que cambia** (`validacion/co/cambiosCircular.ts`, `out_cambiosCircular.txt`, fck 25 de Ø30 a Ø80): sólo los pilares circulares, y sólo sus filas `cortante` y `biela`. La sección del CE es más estrecha que el cuadrado inscrito (bw ≈ 0,53·D frente a 0,71·D), pero tiene más canto útil (≈ 0,76·D frente a 0,64·D) y cuenta la mitad del anillo a tracción, no la cuarta parte:

- **VRd,c:** +3…+14 % con compresión, +13…+32 % sin axil, más en tracción (el cuadrado contaba ahí su área, menor). **Pero en un pilar muy armado baja:** con ρl en el tope de 0,02 en las dos secciones, la armadura ya no cuenta y manda bw·d, que es menor (Ø50 con 16Ø25, −9 %; Ø60 con 20Ø25, −4…−5 %);
- **VRd,s:** +20…+25 % (z es mayor);
- **VRd,máx:** −8…−11 % (bw·z es menor); donde la biela manda (cercos muy tupidos en un pilar pequeño) VRd puede bajar.

**En el cine** (el proyecto del usuario, pilares existentes con 16Ø25 en Ø50 y 20Ø25 en Ø60, cØ8/300; `fem comprobar` con el código de antes en un árbol de trabajo y con el de ahora): los tres tramos que no cumplían a cortante siguen sin cumplir y empeoran, porque manda VRd,c con ρl en el tope: P28 en N2, de 1,43 a 1,57; P40 en N1 (con el sismo), de 1,72 a 1,82; P28 en N1 a cortante, de 0,67 a 0,74 (manda la cuantía máxima).

Las referencias congeladas de CO1 no tienen pilares circulares y no cambian. La skill dice ya que el cortante del pilar circular va con las definiciones del CE.

### 8.43 ZT, las zapatas y las vigas de cimentación en el cálculo (2026-12-18)

Pedido por el usuario con el cine (sin estudio geotécnico): una opción del proyecto, desactivada por defecto, que mete en el modelo que se calcula las zapatas aisladas y las vigas de cimentación apoyadas en el terreno, para que la presión de cada zapata y los esfuerzos de las vigas salgan del cálculo y no de la reacción de un pilar empotrado.

**El dato:** `armado.cimentacionEnCalculo = { balasto }` (kN/m³, entre 500 y 1 000 000; `armado/cimentacion-calculo` si no vale). **El balasto lo da siempre el ingeniero:** sin él no se aplica y se avisa (`cimentacion-calculo/sin-balasto`); nunca hay valor por defecto. Va en `armado`, fuera de la huella del fichero: lo que cambia es el modelo que se calcula.

**El modelo del cálculo** (`modeloCalculo`, `src/agente/cimentacionCalculo.ts`; el fichero no cambia):

- **Cada zapata aislada** de `armado.zapatas` con B, L y h es una losa de cimentación (LC) de su planta: su contorno, el de la zapata con su posición respecto al pilar según `linderos` (`contornoZapata`, el mismo de la comprobación), id `Z-<pilar>`, el canto h, su hormigón, `pp: 0` (su peso y sus tierras van en la comprobación, como antes) y `cimentacion: { balasto }`. El pilar pierde su `base` y se apoya en ella por su huella (LC-c). **No entran** (aviso `cimentacion-calculo/zapatas-fuera`, y siguen como antes): las que no tienen las tres medidas, las de los pilares de una combinada, con la base articulada o sin base; las que se pisan o se tocan con otra, a menos de ε_snap (las dos: el arreglo las uniría); las que tocan otra pieza que se apoya en su planta (una losa o un forjado, un muro con base, otro pilar que nace en ella, un apoyo: le quitarían su apoyo o se lo darían a la zapata), y las escalonadas, en una planta de forjados con diafragma rígido (su losa de cimentación se lo quitaría, `diafragmaDe`). El empotramiento parcial de la base del pilar (`empotramiento.base`, CY2) se quita en el cálculo, con su aviso (`cimentacion-calculo/empotramiento-base`): es la flexibilidad del terreno, que ahora da la zapata. Un balasto que no vale, además del error del armado, lleva su aviso (`cimentacion-calculo/balasto-no-vale`) en las órdenes que no comprueban el armado.
- **Cada viga de cimentación** de `armado.vigasCimentacion` con b y h entre dos zapatas que estén en el modelo, en la misma planta, es una viga `C-<id>` del eje de un pilar al del otro, con su sección b×h y `cimentacion: { balasto }` (nuevo en el compilador: `Viga.cimentacion`, abajo). Entre las caras de las zapatas lleva puntos a como mucho min(0,5 m, le/4), con le = (4EI/(k·b))^¼. Las demás, aviso `cimentacion-calculo/vigas-fuera`; también la que pasa por otra zapata (tres pilares en fila: se comprobaría de punta a punta, también dentro de la de en medio; van dos, de pilar a pilar).
- **Lo que sigue sin asentar** (pilares con base fuera de las zapatas del cálculo, muros con base, apoyos): aviso `cimentacion-calculo/apoyos-rigidos`. Junto a zapatas que asientan, un apoyo rígido se lleva más carga de la que le toca.
- La CLI (`cli/ordenes.ts`) calcula ese modelo en `calcular`, `consultar`, `render`, `revisar`, `comprobar` y `armar`; `armar --escribir` escribe sobre el fichero de siempre. Los avisos de pp nulo de las zapatas generadas no salen (`diagnosticoAjeno`), y las losas y vigas generadas no se comprueban como losas, vigas ni punzonamiento (`esGenerado`, `src/comprobaciones/enCalculo.ts`).

**Lo horizontal (decisión de Claude):** coartado en las zapatas, como la losa de cimentación por defecto (LC, CB-a): el rozamiento con el terreno lo comprueba el deslizamiento de la zapata, como hasta ahora. Las vigas no llevan muelles horizontales. Un muelle horizontal kh necesitaría otro dato del terreno y no vale con el sismo del programa (`cimentacion/kh-con-sismo`).

**La viga sobre el terreno en el compilador** (`Viga.cimentacion = { balasto }`, `src/compilador/cimentacion.ts`): una viga rectangular de hormigón (no una rampa) lleva en cada nudo un muelle vertical k·b por su longitud tributaria, integrada exacta con la ley lineal de cada barra (∫(1−t)·L a un extremo y ∫t·L al otro). Lo que cae dentro de una losa de cimentación de su planta no lleva muelle (la losa ya la apoya). Va en `mapeo.terrenoVigas` y en las hipótesis. **Oráculo** (`src/comprobaciones/cimentacionCalculo.test.ts`): la viga larga de Hetényi con una puntual, k = 20 000, 0,5 × 0,5, a 0,25 m: el asiento y el momento bajo la carga a menos del 2 % (medidos +1,1 % y −0,5 %), y los muelles llevan la carga a 1e-6.

**La malla de las riostras** (arreglado con las 154 riostras del plano de 1999 del cine, `src/compilador/vigasEnLinea.test.ts`): el ancho de una viga se corta en cada vértice de su polilínea, y a escuadra con su eje. Con riostras algo inclinadas salían dos fallos de malla (`malla/lado-perdido`, `malla/punto-perdido`), los dos por esquinas que quedaban a milímetros (menos que ε_snap y más que ε_geom): (1) dos riostras que se encuentran en un pilar casi en línea (una que llega y otra que sale un poco girada, por el punto fijo del pilar) ahora se cortan a inglete y comparten sus esquinas (`enLinea` en `anchosPlanta`; vale para cualquier pareja de vigas del mismo ancho, no sólo las de cimentación); (2) la junta del ancho en la cara de la zapata (el punto intermedio de la polilínea que `modeloCalculo` pone donde el eje sale de ella) va por el borde de la losa, no a escuadra: a escuadra, la esquina de la zapata se iba a la junta y su lado se torcía unas micras, fuera de la cara de un pilar enrasado con él (una zapata de medianera con su pilar metálico, P93; `juntaEnBorde`); (3) la esquina de un pilar a ≤ ε_snap de la cara de un ancho va a la cara por su lado de la huella, no a escuadra (`porSuLado`, en `losas.ts`): con la cara algo inclinada (una centradora de 40 de eje sesgado, P80), el pie a escuadra se apartaba unas centésimas de mm de la recta de la cara del pilar, que la losa lleva como trazo exacto; sólo con las franjas, por un lado según un eje de armado de la losa (el de esas caras) y si se aparta más de ε_geom: así las referencias congeladas siguen igual (sin esos límites, un pilar girado cambiaba su malla). Salía según el balasto, porque los puntos intermedios de la riostra dependen de él.

**La comprobación con la cimentación en el cálculo:**

- **Las zapatas** (`demandasZapata`, `reaccionZapata`): lo que llega a la zapata es lo que el terreno de su losa devuelve, Fz = Σ k·(−uz)·A por nudo, con sus momentos respecto al pie del pilar, y lo horizontal de las reacciones de la losa; llevado a la cara inferior como antes (M + H·h; H se aplica en la cara superior, así que el brazo h es del lado seguro). Con eso, lo geotécnico (GEO: presión, vuelco y deslizamiento) como §8.33. **El armado, el cortante y el punzonamiento (ELU), con eso y además con el axil entero del pilar** (`cargaPilarZapata`: los esfuerzos de la base de su tramo más bajo, como la reacción de una base empotrada; sin vigas, es lo mismo que devuelve el terreno, y la prueba lo comprueba en las seis componentes) y los momentos y lo horizontal del terreno: lo que se llevan las vigas cruza las secciones de la zapata por la viga y no se descuenta, como la descarga de una centradora (A3-5, «con y sin»). En el cine, P23 da al terreno 249 kN de los 408 de su pilar (caso PP): sin esto, su armado se comprobaba con un 39 % menos (lo encontró la auditoría). Además, la fila informativa `terreno` (`ZapataComprobada.terreno`): la mayor, la media y la menor presión de los muelles en GEO y GEO-SIS (la amplitud del sismo, sin μ, como LC2-1), con el peso de la zapata y sus tierras.
- **Las centradoras** dejan de resolverse aparte (el módulo analítico de §8.35): el modelo ya equilibra la zapata. Las `centradoras` del proyecto se conservan, sólo dicen qué viga es centradora.
- **Las vigas** (`vigasAtado.ts`): sus esfuerzos del modelo entre las caras de las zapatas (`demandasTramoViga`, con el rango en `vanoZonas`), con la flexión y el cortante en ELU con el armado del proyecto, sin flecha; con sismo, sus momentos de ELU-SIS con el axil de atado de la NCSE-02 (flexotracción), como §8.35.

**Para comparar balastos:** `fem balastos proyecto.json [pilar…] --balastos 15000,45000` (y la herramienta `balastos` del MCP) calcula el proyecto con los pilares empotrados y con cada balasto, y da por zapata qb, la presión máxima, la mayor de los muelles, si cumple lo geotécnico y la zapata entera, y cuánto cambian frente a los empotrados; y por viga, si cumple. Sin `--balastos`, el del proyecto; sin ninguno, error de uso.

**En el cine** (una copia del proyecto del usuario con 12 riostras de 30 × 30, 2Ø16 + 2Ø16, cØ8/200, entre P21–P24, P31–P34, P41–P44; σadm 270 kPa, con sismo), qb de la zapata en kPa:

| Pilar | Zapata | Empotrados | k = 15 000 | k = 45 000 |
|---|---|---|---|---|
| P21 | 0,95 × 1,7 × 0,7 | vuelca | 239 | 295 |
| P22 | 1,5 × 1,5 × 0,6 | 473 | 245 | 259 |
| P23 | 1,4 × 1,4 × 0,5 | 461 | 221 | 254 |
| P24 | 1,4 × 1,4 × 0,5 | 403 | 222 | 256 |
| P31 | 2,3 × 2,3 × 0,8 | 353 | 213 | 243 |
| P32 | 1,6 × 1,6 × 0,5 | 418 | 199 | 216 |
| P33 | 2,3 × 2,3 × 0,6 | 205 | 190 | 184 |
| P34 | 3,7 × 3,7 × 1,05 | 179 | 173 | 183 |
| P41 | 2,6 × 1,45 × 0,8 | vuelca | 235 | 269 |
| P42 | 2,3 × 2,3 × 0,8 | 355 | 226 | 251 |
| P43 | 1,9 × 1,9 × 0,5 | 361 | 226 | 253 |
| P44 | 2,7 × 2,7 × 0,7 | 224 | 212 | 231 |

Lo geotécnico (presión, vuelco y deslizamiento) cumple en 3 de 12 empotradas, 10 con k = 15 000 y 11 con k = 45 000. **Por qué baja tanto:** con los pilares empotrados, las bases toman momentos grandes (sobre todo con el sismo) y el área equivalente encoge; con las zapatas sobre el terreno, giran y el momento se reparte por las riostras. Y **las riostras apoyan en el terreno** por su ancho: P32, con cuatro, pasa de 226 a 96 kN de Q (las riostras le doblan el área de apoyo). Un balasto mayor sube la presión (la zapata gira menos). Las riostras de 30 × 30 no cumplen con los esfuerzos del modelo (hasta 85 kN·m frente a 32,5 de MRd en R3, P33–P34; el asiento diferencial y el sismo): una riostra en el cálculo es una viga de cimentación de verdad, y hay que dimensionarla como tal. P37 y P38 se pisan y se quedan empotrados, con P82 y P83 (combinada): el aviso de apoyos rígidos los nombra.

**En la app:** «Datos de la obra» → «Terreno de la cimentación» tiene la casilla «Zapatas en el cálculo» y el balasto (kN/m³, obligatorio con la casilla, entre 500 y 10⁶, sin valor por defecto; se escribe en `armado.cimentacionEnCalculo`). La sesión del worker compila, calcula y consulta el modelo con la cimentación (`Sesion.calculo`, el mismo que la CLI, con su huella), y dibuja y edita el del fichero; su estado lleva `cimentacionEnCalculo` (balasto y cuántas zapatas y vigas entraron) y las losas de las zapatas en `cimentacion`, así que «σ terreno» de Resultados · Losas da la presión de cada zapata (con su asiento). Esa σ es la de los muelles, sin el peso de la zapata ni de sus tierras (su losa va sin peso): la tabla del terreno lo da aparte en cada zapata («+ peso de la zapata y sus tierras», 25·h + γ·tierras) y lo dice, la nota del mapa de `fem render` también, y `fem consultar terreno` lleva el aviso informativo `cimentacion-calculo/sigma-sin-peso`; la presión que se compara con la admisible es la de la comprobación de la zapata, que ya lo suma. La ficha de la zapata en Comprobación añade la presión del cálculo (máxima, media y mínima, con su combinación), y las vigas que la cimentación mete (`C-…`) se pueden mirar en Diagramas. Cambiar la opción, el balasto o las medidas de una zapata o de una viga de cimentación reabre el proyecto (`claveCimentacionCalculo`); su armado, no. Pruebas: `src/visor/cimentacionCalculo.test.ts` y `app/src/test/datosObra.test.tsx`.

**La revisión** (`fem revisar` y la de la app): la sensatez de los datos (pesos propios, casi alineados, pilares, bordes, carga por m² de planta) se mira en el modelo escrito (`modeloEscrito`, `src/agente/modeloEscrito.ts`): una zapata del cálculo, sin peso a propósito, no es un dato del ingeniero, y sus avisos `sensatez/pp` (uno por zapata) tapaban los de verdad (el informe enseña tres por tipo); la planta de la cimentación tampoco cuenta como forjado en la carga por m². La sensatez de los resultados y el peso propio, en el modelo que se calcula. En el cine, la revisión con la opción da los mismos avisos de datos que sin ella; cambian los de resultados (P37 y P38, que siguen empotrados porque sus zapatas se pisan, pasan de ν = 0,73 a 1,0: el aviso `apoyos-rigidos` lo explica).

**Lo que no está:** el dibujo de las zapatas como losas en la planta del modelo (se ven como siempre, con sus medidas); el peso de la viga dentro de la zapata se cuenta dos veces (la zapata va sin peso y su comprobación suma el suyo entero: del lado seguro, menos del 1 % del axil en el cine); las zapatas combinadas y corridas en el cálculo; el despegue (el cálculo es lineal: una zapata con presión mínima negativa lo dice su fila `terreno`). `fem armar` propone las zapatas con el modelo calculado con las de antes: tras `--escribir`, hay que volver a comprobar. Cada balasto es un cálculo entero; sus resultados se guardan en `.fem/` como los del proyecto, y `fem balastos` no borra los de sus variantes ni los del proyecto (los que lee la app), aunque pasen de los tres que se conservan (`RESULTADOS_CONSERVADOS`): repetirla no recalcula.

### 8.44 Las vigas, con todas sus combinaciones, y la torsión de equilibrio (2026-12-20)

De la quinta auditoría (`auditoria-5.md` §8, hallazgos F07, F08, F20 y F28). Corrige §4.2, punto 2, y lo que dice §8.5 de la torsión: en una viga sí hay interacción entre esfuerzos.

- **Las demandas de cada zona** llevan, además de sus extremos, `interaccion`: los puntos de todas las combinaciones que ningún otro cubre. Con el sismo del programa, con sus signos pésimos. Donde la torsión queda lejos de la de fisuración y no hay tracción, un solo punto por cara con lo peor de cada esfuerzo, para no guardar miles.
- **Hormigón:** la fila `traccion`, la flexión con tracción en las dos caras, y la torsión con la flexión, el cortante y la tracción de cada punto. La flexión lateral queda pendiente desde el 10 % del momento que fisura la sección de lado o de VRd,c.
- **Acero:** la interacción M–V y la de N, My y Mz, en todos los puntos.
- **La torsión de equilibrio** (CE A19 §6.3.1(1)) se busca en el modelo analítico: lo que cuelga de la viga sin otro apoyo, los pares aplicados que ningún forjado toma y los quiebros en planta. Lo que pasa de TRd,c se arma aunque no se sepa de qué es.

### 8.45 Los pilares: el torsor, el centro y las cargas a lo largo (2026-12-20)

De la quinta auditoría (`auditoria-5.md` §9, hallazgos F18, F21, F22 y F25). Corrige lo que dice §8.14 de la flexión del centro.

- **El torsor** de cada demanda, con su cortante y su flexocompresión (`comprobar/torsionPilar.ts`, CE A19 §6.3): `torsion-hormigon` (informativa: si basta el hormigón) y, si no basta, `torsion-biela`, `torsion-cercos`, `torsion-longitudinal`, `torsion-separacion` y `torsion-barras`. Al proponer, lo que arreglan unos cercos más fuertes se arregla con cercos antes de pasar a más barras.
- **El centro,** con todas sus demandas. Lo del módulo se guarda sin la separación de sus cercos, para no repetirlo al abrirlos.
- **Las estaciones interiores** de un tramo con cargas a lo largo (`DemandasTramo.interior`), cada una con los cercos de la zona en que cae. La fila lleva su `s`, en metros desde la cara de abajo.
- **Los cercos de cabeza y pie** por encima de 0,6·s,máx no cumplen (`stirrup-densification`).

### 8.46 El punzonamiento: el sismo en las dos caras y la disposición de los cercos (2026-12-20)

De la quinta auditoría (`auditoria-5.md` §11, hallazgos F09, F24, A5-30 y F13). Corrige lo que dice §8.7 de la cara de cada combinación y quita la disposición de los cercos de lo que queda fuera (§9).

- **Las dos caras con el sismo:** cada combinación va a cada cara por su extremo de ese lado, V = ±Fz + aFz (antes, sólo a la de su parte estática).
- **La disposición de los cercos** (`disposicionCercos`): los perímetros de `filasDeCercos`, cada uno con las ramas de todas las caras con losa repartidas a lo largo de él. Filas `punz-st-max` (separación tangencial ≤ 1,5·d dentro del perímetro crítico, ≤ 2·d fuera; §9.4.3(1)) y `punz-asw-min` (sección mínima de una rama, 9.11). Al proponer, hasta 8 ramas por cara.
- **Un pilar circular junto a un hueco:** la distancia, desde su borde.

### 8.47 Las losas y los muros: la tracción de membrana sin diafragma y que quepa la parrilla (2026-12-21)

De la quinta auditoría (`auditoria-5.md` §12, hallazgos F23 y F26). Amplía §8.6 (CO3), §10 de `losas-inclinadas.md` (LI5) y §10 de `muros.md` (MU3).

- **La tracción de membrana de una losa horizontal (F23):** sin diafragma rígido en su planta, sus franjas llevan el axil y se comprueba con su tracción, como una inclinada (LI5); sin tracción en un grupo de estaciones, la flexión sigue siendo la del módulo (`TRACCION_NULA`). Con diafragma rígido, una losa que recibe el empuje de un forjado inclinado o una carga horizontal suya de un caso G o Q queda pendiente (`EsfuerzosFranjas.empuje`).
- **Que quepa la parrilla (F26, `capas.ts`):** en las macizas, los ábacos y los muros, el canto de las cuatro capas con su mayor diámetro, dos recubrimientos (más el cerco, si lo hay) y la distancia libre máx(Ø, 20 mm) entre las dos interiores, y en cada capa la distancia libre con su refuerzo intercalado. Si ni la base cabe, no hay propuesta y se dice por qué.
- Ni los ejemplos de la app ni el cine cambian; las referencias de CO3, LI5 y MU3 sólo ganan las filas de las capas.

### 8.48 Las zapatas y los muros: el par vertical, el sismo en el terreno y el atado (2026-12-21)

De la quinta auditoría (`auditoria-5.md` §13, hallazgos F19, F14, F15, F27 y F29). Amplía §8.9 (CO5), §8.38 (ZC), §11 de `muros.md` (MU4) y §10 de `muros.md` (MU3).

- **El par alrededor de la vertical (F19, `terrenoSituacion.ts`):** llega a la zapata aislada y a la combinada y se comprueba con H frente al rozamiento de la base sobre el área equivalente, con la interacción lineal γR·(H/(μ·V) + |Mz|/(μ·V·ρ)) ≤ 1 (fila `deslizamiento-giro`). Las centradoras no se cuentan.
- **El terreno con sismo (F14):** en GEO-SIS, el deslizamiento con γR = 1,1 y el vuelco con 1,2/0,9, en las cuatro clases de zapata; las filas del módulo de zapatas se cambian en el adaptador, sin tocar la copia.
- **Sin combinaciones (F15):** una zapata aislada sin las de terreno o sin las de ELU queda pendiente.
- **Los muros (F27, F29):** la horizontal mínima de un muro de más de 50 cm, con 50 cm; y las horquillas de §9.6.4(2) (`armado.muros.<id>.horquillas`, 4 por m²) cuando alguna barra pasa de Ø16 o tiene un recubrimiento de no más de 2Ø; sin ellas, pendiente. `fem armar` las propone.
- Las zapatas que manda el sismo bajan (en el cine, −17 % de hormigón); el par vertical es pequeño y sólo manda en dos zapatas del cine, por 0,02.

### 8.49 ZT2, las zapatas corridas y las combinadas en el cálculo (2026-12-21)

Pedido por el usuario: con `armado.cimentacionEnCalculo` (§8.43) los muros siguen empotrados mientras las zapatas aisladas asientan, y eso distorsiona el modelo.

#### El plan

**Qué hacía cada caso con la opción activada, antes de ZT2:**

| Cimentación | Antes | ¿Se avisaba? |
|---|---|---|
| Zapata aislada con medidas, y vigas entre dos de ellas | En el terreno | — |
| Zapata corrida de un muro, también la común de un núcleo, y los pilares que arrancan en el muro | Muro y pilares, empotrados | Sí, en `apoyos-rigidos` |
| Zapata combinada | Sus pilares, empotrados | Sí |
| Centradoras de una corrida | Fuera del modelo | No |
| Aislada que se pisa con otra, que toca un muro u otra pieza, escalonada, sin medidas o con la base articulada | Fuera, con su pilar como estaba | Sí |
| Apoyos lineales | Rígidos | **No:** `apoyos-rigidos` no los nombra |
| Pilar o muro con base en una planta con una losa de cimentación, fuera de ella | Rígido | **No** |
| Un proyecto sólo con muros y corridas | La opción no hace nada (`cimentacion-calculo/nada`) | Sí |

**Lo que distorsiona** (`validacion/zt/medir.ts`; axil en la base con G + Q característicos, kN; cimentación, la que propone `fem armar`). «Todo» pone también los muros en el terreno, con un prototipo sobre el modelo analítico:

| | Empotrado | Hoy, k = 15 000 | Todo, k = 15 000 | Hoy, k = 45 000 | Todo, k = 45 000 |
|---|---|---|---|---|---|
| Muestrario, P6 | 978 | 476 | 638 | 730 | 808 |
| Muestrario, P7 | 772 | 213 | 355 | 398 | 484 |
| Muestrario, M1 (sótano) | 5957 | 6548 | 6026 | 6277 | 5945 |
| Muestrario, M2 (núcleo) | 811 | 1284 | 1397 | 1115 | 1244 |
| Núcleo, muro | 1461 | 1808 | 1631 | 1612 | 1546 |
| Núcleo, P0-5 | 193 | 153 | 171 | 175 | 182 |
| Núcleo, primer periodo, s | 0,052 | 0,057 | 0,154 | 0,057 | 0,110 |

Con los muros empotrados, los pilares se descargan de más: P7 pierde el 72 % de su axil, y con todo en el terreno, el 54 %. El periodo del núcleo se triplica al dejar que su zapata gire, así que el sismo del programa también cambia. En esta medida el solape de la común de M2 con la corrida de M1 cuenta el terreno dos veces (ZT2-e lo quita).

**Cómo se pensaba meter cada una:**

- **La corrida, como muelles en los nudos de la base del muro,** no como losa. En cada nudo, una matriz 6×6 con la integral de su franja de zapata: asiento, giro y la excentricidad que los une. La sección es rígida en su ancho. No añade malla: el núcleo pasa de 8 613 a 8 809 ecuaciones. Los trozos son los de `plantaCorrida`, unidos a inglete y cortados en las juntas (§14 y §15 de `muros.md`), y cada m² de terreno se cuenta una vez.
- **Por qué no una losa** (`validacion/zt/comparar.ts`): en el núcleo da el mismo reparto (1 631 kN en el muro y 171 en P0-5) y converge ya con n = 4, pero la medianera no compila, porque el borde de la zapata corre dentro del espesor del muro (C3-b).
- **Diferencia abierta entre las dos:** el momento medio de la base de un tramo del núcleo. Con muelles, −0,2…−7,3 kN·m/m; con la losa, −0,9…−2,9. Los muelles concentran en el nudo de la esquina lo que la losa reparte (69 kN·m/m en un nudo). Cerrada al construirlo (ZT2-1, abajo).
- **La combinada, como una losa de cimentación,** igual que las aisladas: es un rectángulo con los pilares dentro.

**Decisiones del ingeniero, tomadas el 2026-12-21, todas como se recomendaban:**

- **ZT2-a, la base articulada escrita en el modelo** (MU4-i; el sótano del muestrario la lleva). Recomendado: **respetarla.** El muro asienta con su zapata, pero no le da momento. La alternativa es unirlo a la zapata con la opción activada: los axiles de los pilares cambian un 2 % o menos y la base del sótano toma 17 kN·m/m de media.
- **ZT2-b, la medianera.** Recomendado: **que la equilibre el modelo,** y que `reparto` no actúe con la opción activada. La presión es la lineal del terreno y el par va al muro y al forjado, con sus esfuerzos ya en el cálculo. Con 0,30 m de vuelo sale M = 8,25 kN·m/m (k = 15 000), casi el reparto uniforme de hoy (N·e = 8,45). Con 1,10 m, 28,4 o 23,8 según el balasto (15 000 o 45 000), frente a 32,4.
- **ZT2-c, las centradoras de una corrida.** Recomendado: **vigas del modelo,** del eje del muro al pilar interior, apoyadas en el terreno por su ancho, como las de las aisladas.
- **ZT2-d, la zapata común de un núcleo.** Recomendado: **un sólido rígido sobre el terreno,** que es como ya se comprueba (§11.13 de `muros.md`). Como losa mallada chocaría en el muestrario con el muro del sótano, que la cruza.
- **ZT2-e, dos zapatas de muros que se pisan** (la común de M2 y la corrida de M1). Recomendado: **que entren las dos, con el terreno del solape contado una vez y un aviso.** La alternativa es dejarlas fuera, y entonces los dos muros siguen rígidos.
- **ZT2-f, la comprobación.** Recomendado: **como ZT.** El terreno, con lo que devuelven los muelles; el hormigón, con eso y además con el axil entero del muro o del pilar.

**Sin decisión nueva:** lo horizontal, coartado (como ZT); el cálculo, lineal, y el despegue se avisa; las corridas en una planta con diafragma rígido, fuera, con su aviso; y los dos avisos que hoy faltan en la tabla.

#### Lo hecho

**El modelo físico** (`src/compilador/fisico.ts`): `Muro.cimentacion` = `{ balasto, piezas, seccion?, rigida? }`. `piezas` son los polígonos convexos de la planta de la zapata, cada uno con su tramo. No la escribe el usuario: la pone `modeloCalculo` desde `armado.zapatasCorridas`.

**El terreno** (`src/compilador/terrenoMuros.ts`):

- En cada nudo de la base, un muelle de 6×6 con K = k∫φ·v·vᵀ dA, siendo v = [1, dy, −dx] y φ el reparto lineal entre los nudos. El asiento y el giro a través del muro salen exactos; el giro a lo largo va concentrado (h²/6, que baja con la malla).
- Con la base articulada, el giro de la zapata se condensa en cada nudo: la zapata asienta con el muro y gira libre debajo de él.
- La común, un enlace rígido de toda la base con un solo muelle.
- Lo horizontal, coartado.

**La zapata a lo largo** (`cimentacionMuro.seccion`, `barrasZapata` en `src/compilador/cimentacion.ts`): una barra de su sección bruta entre los nudos de la base, también por debajo de las puertas. Lleva la excentricidad por torsión hasta las esquinas. Sin ella, la corrida del núcleo no repartía como la losa (ZT2-1).

**`modeloCalculo`** (`src/agente/cimentacionCalculo.ts`):

- Las corridas, con su planta unida a inglete y cortada en las juntas (`src/comprobaciones/corridasEnCalculo.ts`). Los pilares que arrancan en el muro nacen en él.
- Las combinadas, como losas `ZC-<id>`. Las centradoras con sección, como vigas `C-<muro>-<pilar>`.
- Si dos zapatas se pisan, el terreno común se lo queda la segunda.
- Avisos nuevos: `corridas-fuera`, `combinadas-fuera`, `centradoras-fuera` y `corridas-solapadas`. `apoyos-rigidos` nombra ya los apoyos lineales y lo que queda fuera de la losa de cimentación de su planta.

**La comprobación** (`src/comprobaciones/corridas.ts`):

- Las ventanas, los tramos, las esquinas y las juntas, con lo que devuelve el terreno, y siempre con reparto lineal.
- El hormigón, además, con el axil entero: lo del terreno más lo que se lleva cada centradora, repartido en su trozo de muro (ZT2-2).
- Las centradoras, con sus esfuerzos del modelo.
- *(Sustituido por ZT3, §8.50.)* La fila `T<i>:largo-torsion` da la torsión y el cortante de la zapata a lo largo del muro, como información. Si la fisuran, sale el aviso `comprobacion/corrida-fisura-largo`: su rigidez en el cálculo sería menor.
- El aviso `comprobacion/terreno-tracciona`, si el modelo tira del terreno.
- **No se arma** la zapata para su flexión a lo largo del muro ni para esa torsión.

**App, CLI y agente:** el estado de la sesión y las fichas de Comprobación dicen qué va en el cálculo y su presión; los textos de Datos de la obra y de las fichas de las zapatas; `fem balastos` y el MCP comparan también `zapatasCombinadas` y `zapatasCorridas`; la skill. El mapa de σ del terreno no pinta las corridas, que no son losas, y lo dice en una nota.

**Validación:**

- `terrenoMuros.test.ts`: la solución cerrada del muro con muelle de giro (cabeza libre, sujeta y base articulada), la común, y las metamórficas.
- `oraculo-zt2.test.ts`: dos medianeras en esquina con un pilar, frente a OpenSeesPy (ASDShellQ4 y el terreno punto a punto, sin las matrices del compilador). Con h = 0,2 m, asientos a ≤ 1 % y giros a ≤ 1,5 %; la diferencia baja con la malla (el asiento, 1,3 %, 0,45 % y 0,13 % con h = 0,75, 0,375 y 0,2). Este oráculo va sin la barra a lo largo.
- La segunda parte de `oraculo-zt2.test.ts`: el momento de la base de un núcleo cerrado, frente a la zapata mallada como losa en OpenSeesPy (ZT2-1).
- `final.ts losa`: con la barra, la corrida del núcleo frente a la misma zapata mallada como losa.
- `corridasEnCalculo.test.ts`: el terreno devuelve la carga de cada caso en nueve modelos, el área de la unión en esquina y en te, el edificio girado, trasladado y con el muro partido en dos, los límites y los avisos.
- `congelado-zt2.test.ts`, la referencia congelada. Las de antes salen idénticas.

**Medido** (`validacion/zt/out_final_*.txt`, `final.ts`; G + Q, k = 15 000 y 45 000 kN/m³):

| | Empotrado | k = 15 000 | k = 45 000 |
|---|---|---|---|
| Núcleo: ecuaciones | 7 041 | 8 809 | 9 449 |
| Núcleo: N del muro, kN | 1 461 | 1 632 | 1 546 |
| Núcleo: qb de su corrida, kPa | 182,7 | 100,8 | 108,5 |
| Núcleo: primer periodo, s | 0,052 | 0,153 | 0,110 |
| Muestrario: ecuaciones | 26 836 | 27 961 | 28 009 |
| Muestrario: N de P7, kN | 772 | 374 | 494 |
| Muestrario: N de M1 / M2, kN | 5 957 / 811 | 5 556 / 1 781 | 5 546 / 1 597 |

Casi todas las ecuaciones de más son de las losas de las zapatas aisladas (ZT): en el núcleo con k = 15 000, 8 613 antes de meter la corrida.

**Hallazgos:**

- **ZT2-1, la zapata a lo largo no es despreciable.** Sin su rigidez, la presión del núcleo iba de 36 a 43,6 kPa; con la losa mallada, de 39,6 a 41,6. Con la barra, de 39,8 a 41,8, y el reparto de N a ≤ 1 %. **El momento de la base no queda igual.** En un núcleo cerrado de 6 × 5 m (`oraculo_nucleo.ts` y `.py`), la zapata mallada como losa da lo mismo en el motor y en OpenSeesPy (a ≤ 0,07 kN·m/m). Con muelles y barra, la media de cada tramo sale hasta un 26 % alta con carga vertical (−3,30 frente a −2,62 kN·m/m) y un 25 % **baja** con viento (−1,52 frente a −2,04). Sin la barra serían −5,61 y −0,08. La diferencia no baja al refinar: es de la idealización. En valor absoluto, ≤ 0,7 kN·m/m. **Aceptado por el usuario el 2026-12-22 (ZT2-g).**
- **ZT2-2, «el axil entero» no es el del muro ventana a ventana.** El momento de la base llega a las esquinas por la torsión de la zapata; tomado con el axil local, daba una resultante fuera de la zapata en toda esquina y toda te.
- **ZT2-3, la común de M2 deja de cumplir a deslizamiento** (1,27 y 1,11; con la base empotrada, 0,80). No es un error de lectura. La base gira y deja de tomar momento, que vuelve como un par entre el forjado de planta baja y la zapata: en el viento según X, ΔM/ΔH = 3,5 m, la altura del sótano. La horizontal del núcleo sube de 531 a 1 173 kN. En el cálculo lo horizontal va coartado, así que ese par depende de que la base no deslice. **Lo tiene que mirar el ingeniero:** unir M2 y M1, que además se pisan, en una sola cimentación.
- **ZT2-4, en una te, la ventana del muro que pasa** lleva la horizontal que los dos muros se cruzan en el nudo común, y su qb sale alta (en la prueba, 125 frente a 60–80 kPa). Es del lado seguro.
- **ZT2-5, fallo destapado y corregido:** con la opción activada, las combinadas desaparecían de la tabla de Comprobación de la app.

**Hipótesis de Claude, salidas al construirlo y confirmadas por el usuario el 2026-12-22:**

- **ZT2-g, la zapata como barra a lo largo del muro, con su sección bruta** (ZT2-1). No estaba en el plan. Sin ella, la presión y el momento se concentran en las esquinas.
- **ZT2-h, «el axil entero» de ZT2-f** es lo del terreno más lo que se llevan las centradoras, no el del muro ventana a ventana (ZT2-2).
- **ZT2-i, la torsión y el cortante de la corrida a lo largo del muro** sólo se informan, y avisan si la fisuran; su flexión en esa dirección no se comprueba. Era provisional: hecho en ZT3 (§8.50).

**Queda:** el despegue (el cálculo es lineal), las corridas en una planta con diafragma rígido, el rozamiento en lugar de lo horizontal coartado, y la sombra.

### 8.50 ZT3, la zapata corrida a lo largo del muro (2026-12-22)

Con la cimentación en el cálculo (ZT2), la zapata corrida es una barra a lo largo de la base de su muro (ZT2-g), y sus esfuerzos sólo se informaban. Ahora se comprueban y se arman. **Sin la opción nada cambia:** la zapata no está en el modelo y a lo largo sólo se mira bajo las puertas, como antes.

#### Lo que lleva

Medido en ELU con dos balastos y dos mallas (`validacion/zt3/medir.ts`, `out_medir.txt`): donde los esfuerzos cuentan, cambian un 10 % o menos entre h = 0,75 y 0,375, salvo el cortante de la zapata de M en la te (+17 %), y poco con el balasto.

- **En una medianera recta,** casi nada: el muro es mucho más rígido que su zapata.
- **En una esquina de medianeras,** la excentricidad de un muro llega como torsión y sigue en el otro como flexión: T = 64 kN·m y M = 52–56 kN·m, con tracción arriba.
- **En una te,** el muro que llega a la medianera hace de viga centradora: M = 121 kN·m con tracción arriba y V = 176 kN en una zapata de 1,10 × 0,50. En masa aguanta 55 kN·m. Hasta ahora salía «cumple».
- **Bajo un pilar que nace en el muro,** el tirante: 172 kN.

**El tirante de la base (ZT3-1).** En el cálculo la base está coartada en horizontal, así que la barra no lleva axil. Lo que la zapata tendría que coser se lo queda el apoyo. Se saca de su reacción: lo que acumula a lo largo del tramo, menos la fuerza neta, que se lleva el rozamiento por igual (`tirantesBase`). Soltando la base en el muro con un pilar encima, con la carga permanente, la zapata lleva 105 kN de los 128 del tirante; el resto, el pie del muro (`tirante.ts`). Tomarlo entero queda del lado seguro.

#### Las filas

Por tramo, en todas las combinaciones de ELU y en los dos extremos de cada barra. Con el sismo del programa, la amplitud de cada magnitud por su lado.

| Fila | Qué exige | Si falla |
|---|---|---|
| `T<i>:largo-inferior` | M⁺/z + tirante ≤ As·fyd de las barras longitudinales de abajo, con z = 0,9·d | más barras longitudinales |
| `T<i>:largo-superior` | sin barras arriba, M⁻ ≤ fctd·B·h²/6 (Anejo 19 §12.6.1); con ellas, M⁻ ≤ As·fyd·z | barras arriba |
| `T<i>:largo-cortante` | V/VRd,c + T/TRd,c ≤ 1 (Anejo 19 §6.3.2(5)), con VRd,c rebajado por el tirante | más canto |

- **Bajo una puerta,** la carga del terreno entra en la barra por los nudos de las jambas. Se le suma la de la zapata empotrada entre ellas (q·L²/12 abajo, q·L²/24 arriba y q·L/2), con el mayor axil por metro del tramo. Sustituye a las filas `hueco-…`.
- **Con la base articulada** no hay barra (la flexión a lo largo es del muro): sólo el tirante, y las filas `hueco-…` siguen.
- **La zapata común** (`comun`), como antes: es un sólido rígido.
- **Con barras arriba,** su cuantía mínima (9.1) y su separación (300 mm).

**El dato:** `superior` (Ø y separación), que era sólo de la común, vale en cualquier corrida: las barras de arriba a lo largo del muro. `fem armar` las propone sólo si el hormigón en masa no basta. Salen en el texto, el formulario, el croquis y el despiece (con el solape en adherencia mala, §8.4.2).

**Decidido por el usuario el 2026-12-22:** el tirante se suma a la flexión de las barras de abajo (**ZT3-a**), y la zapata va sin cercos: si el cortante y la torsión la fisuran, más canto (**ZT3-b**). El aviso `comprobacion/corrida-fisura-largo` desaparece: ahora es un «no cumple».

#### Validación (`corridaLargo.test.ts`)

- **Oráculo externo** (`validacion/zt3/oraculo.ts` y `oraculo_largo.py`): dos muros en esquina en OpenSeesPy, con ASDShellQ4 y el terreno punto a punto. En las 52 barras, con h = 0,2 m, T a ≤ 0,8 %, V a ≤ 4,4 % y My a ≤ 2,1 % del mayor de cada caso, con sus signos. La diferencia es de la malla: con h = 0,4 / 0,2 / 0,1, My se separa un 4,7 / 2,1 / 0,9 %, y V, un 5,7 / 4,4 / 3,4 % (con otro `tamanoMalla` en `OPCIONES_ORACULO`).
- **El tirante,** frente al axil de la zapata con la base suelta.
- **Las filas,** frente a las mismas cuentas combinación a combinación; la puerta, a mano; la base articulada; sin la opción.
- **Armar y recalcular acaba en una zapata estable que cumple.** Hacía falta mirarlo, porque más canto es más rigidez y atrae más esfuerzo: en los cuatro modelos probados, de 1 a 4 vueltas.
- **La referencia de ZT2,** regenerada a sabiendas (`out_cambios.txt`): cambian sólo las filas a lo largo, y sólo un muro deja de cumplir, el de la te.

#### Hallazgos

- **ZT3-2, la primera propuesta puede salir con mucho canto.** En la te propone 1,05 m, porque el cortante es el de la zapata que había; al recalcular baja a 0,40 m con Ø12/175 arriba. Hay que volver a armar tras recalcular.
- **ZT3-3, la imperfección cuenta los muros:** la misma esquina dibujada como un muro o como dos se separa un 0,03 % en la fila que manda.

**Queda:** la fisuración en servicio de la zapata a lo largo (tampoco se mira a través); la flexión se toma en el eje del muro al que llega, no en su cara (del lado seguro); con barras arriba, la zapata va fisurada y en el cálculo sigue con su sección bruta; el despegue; y la sombra.

### 8.51 PA, el punzonamiento de los pilares de acero, por su placa (2026-12-22)

Una unión de losa con un pilar de acero quedaba pendiente: el módulo sólo conoce áreas cargadas rectangulares y circulares (`auditoria-5.md` §11). Ahora se comprueba con su **placa** como área cargada. Los pilares de hormigón no cambian (la referencia de CO4, idéntica).

**PA-1, lo que el módulo de Concreta no hace.** Su modo de crucetas UPN no comprueba la cruceta: da el punzonamiento de la placa sola y las capacidades del UPN, y deja el reparto a mano (se quitó su diseñador automático, que tenía un signo cambiado). El Código Estructural tampoco da una regla para las crucetas. Así que llevarlo al adaptador no bastaba para cerrar una unión: lo que la cierra es la placa.

**El dato:** `armado.placas.<pilar>.<planta de la losa>` = `{ a, b, t, cruceta? }`, en mm: `a` según el canto h del perfil, `b` según su ancho y `t` el espesor, centrada en él y de su mismo acero. Fuera de la huella; sigue a su pilar y a su planta. Una por unión, para las dos caras. Donde el tramo es de hormigón no cuenta (`comprobacion/placa-sin-efecto` si lo son los dos).

**La comprobación** (`src/comprobaciones/placas.ts`, `comprobar/punzonamiento.ts`): la de CO4 con la placa como área (posición, bordes, huecos, β, ábaco, cercos), y dos filas más:
- `placa-espesor`: t ≥ c·√(3·p/fyd), el criterio de las bases de pilares (CE Anejo 26 §6.2.5). c es la mayor distancia de la placa al perfil: el vuelo, medio hueco entre sus chapas o, en un I, el borde frente al alma hasta la punta de las alas; en un tubo redondo, hasta la esquina;
- `placa-presion`: p ≤ 2/3·fcd. p es la mayor presión lineal con V y la parte k de los momentos que β ya cuenta como cortante.

Junto a un borde de la losa, la placa se corta en él.

**Pendiente, nunca «cumple»:** sin placa; una menor que el perfil; un acero que no es S275 ni S355; un UPN solo o un angular; y con cruceta, si la placa sola no basta: dice hasta qué perímetro tiene que llegar la cruceta (aproximado: β cambia con él).

**Proponer:** sin placa escrita, la menor (múltiplos de 50 mm, de 50 a 150 mm de vuelo) que basta sin cercos, con el menor espesor (15 a 50 mm); si ninguna, la menor con la que bastan unos cercos; y si tampoco, lo mismo hasta 250 mm de vuelo. La escrita se respeta.

**En la app:** el banco de la unión lleva los campos de la placa junto a los de los cercos, y los perímetros se dibujan desde ella. En la CLI y el MCP, `placa` en cada unión de `fem comprobar` y `fem armar`.

**Validación** (`placas.test.ts`): el oráculo `validacion/co/oraculo_placa.py` (siete casos: el punzonamiento a 1e-9, la presión por integración a 1e-4, c por fuerza bruta y el espesor a ≤ 1 %), lo que queda pendiente, el sismo en las dos caras, lo propuesto que cumple y un puesto menos que no, el giro de 90° y una losa calculada sobre nueve HEB 200. **El oráculo encontró un error antes de darlo por bueno:** el borde de la placa frente al alma no se contaba, y en un HEB 200 el espesor salía un 24 % corto.

**Decisiones de Claude, por confirmar por el usuario:**
- **PA-a:** la presión, uniforme más lineal en toda la placa (no concentrada en su borde), con la parte k del momento.
- **PA-b:** el espesor es una condición; no se reduce el área cargada de una placa delgada.
- **PA-c:** 2/3·fcd, sin el confinamiento del hormigón de alrededor.
- **PA-d:** proponer agranda la placa antes que poner cercos hasta 150 mm de vuelo, y a partir de ahí pone cercos antes (con un HEB 200 y 6 m de luz, una de 300 × 300 con cercos en vez de una de 700 × 700 × 40).
- **PA-e:** la cruceta no se cuenta. Contarla pide un método que el Código no da.

**Queda:** la soldadura del perfil a la placa y los anclajes que pasan el momento; la placa de la base en su zapata (sigue por la caja del perfil); la placa en el alzado y el 3D.

### 8.52 D1 a D5: el armado sísmico de la NCSE-02 y la tanda de decisiones (2026-12-22)

El usuario aceptó la tanda entera de `decisiones-por-confirmar.md`: las decisiones de su §2, como estaban, y los cinco cambios de su §1. El texto y las figuras de la NCSE-02, leídos en el BOE del 11-10-2002.

**D1, las reglas de armado del art. 4.5** (`src/comprobaciones/sismoArmado.ts`). Las piden ac y μ del sismo del programa, no un esfuerzo. Sin él, o por debajo de sus umbrales, la comprobación de antes con los mismos números.

| Pieza | Desde | Filas |
|---|---|---|
| Pilares | ac ≥ 0,12 g | `sismo-lado`, `sismo-barras`, `sismo-intervalo`, `sismo-cercos-diametro`, `sismo-cercos-separacion` (en dos cantos junto a cada nudo) y el cortante con VEd ×1,25 |
| Pilares | ac ≥ 0,16 g | los límites mayores, y `sismo-cuantia-min` y `-max` (1 y 6 %) |
| Vigas principales | ac ≥ 0,16 g | `sismo-inf-barras`, `sismo-sup-barras` (2Ø16), `sismo-inf-cuantia` (0,004·b·h) y `sismo-cercos` (≤ 10 cm en 2h desde un pilar o un muro) |
| Pantallas | ac ≥ 0,16 g o μ ≥ 3 | `sismo/espesor` (≥ 15 cm y > h/20), `…/separacion`, `…/as-min`, `…/as-max` y los cercos de borde (`armado.muros.<id>.cercosBorde`, dato nuevo; sin él, pendiente) |

- **Proponer** las cumple: en los pilares, la tabla lleva al menos una intermedia por cara (y más de tres si el intervalo lo pide) y los cercos de los extremos; en las vigas, la fila que falla sube su armadura; en los muros, las reglas son de la base y se añaden los cercos de borde.
- **Principal** es el vano que llega a un pilar o a un muro por algún extremo. Las viguetas y las vigas sobre la losa de cimentación, no.
- **Con μ ≥ 3 las vigas quedan pendientes:** sus reglas propias (descuelgue, armadura corrida según la del apoyo, cercos a h/4) no se comprueban.
- **Qué muros con tierras son pantalla de rigidización** (decidido por el usuario el 2026-12-22; antes, ninguno; `pantallasSismo.ts`):
  - **En automático,** sí el que sigue por encima del terreno: tiene alguna planta más arriba de la última con empuje, o lo continúa otro muro en al menos la mitad de su largo. No el que recibe tierras hasta su cabeza y acaba ahí.
  - **El ingeniero manda:** `armado.muros.<id>.pantalla` (sí o no). Está en el banco de armado del muro, con lo que le toca en automático y por qué; `fem comprobar` lo da en `pantalla` = `{ comprobada, automatica, motivo }`. «Proponer» la conserva.
  - Sólo decide el armado mínimo: el cálculo y las comprobaciones con los esfuerzos del sismo son iguales en los dos casos.
- **El dibujo** (`CroquisMuro`, 2026-12-22, a petición del usuario): en el banco de armado del muro, el alzado lleva las bandas de los cercos de borde con cada cerco, y a la derecha va la sección del borde más ancho (cortada por el medio si pasa de 1,50 m). Si es pantalla y le faltan, las bandas van en discontinua, con un aviso. Las horquillas, en la sección de un metro y como puntos en el alzado si caben (el sitio es indicativo: el dato es cuántas por m²). Las bandas y los cercos son los del despiece (`cercosDeBorde`). Prueba: `app/src/test/croquisMuro.test.tsx`.
- **En la planta, el alzado y el 3D** (`src/visor/armadoMuros.ts`, el mismo día, a petición del usuario): con «Dibujo: Armado» en la pestaña Muros. La planta, el tramo de altura que llega a ella (en la de arranque, el que sale), como los pilares: el cerco de cada borde que alcanza ese tramo, rotulado, y las horquillas de cara a cara. El alzado, la banda con cada cerco y las horquillas de punta; en un muro que cruza el plano, los del borde que corta. El 3D, cada cerco cerrado y cada horquilla, 5 mm por fuera de las caras para que el sólido no los tape; los filtros los quitan con su muro. Los bordes sin sus cercos, en discontinua. Con más de 1 500 horquillas en un muro se dibuja una de cada pocas, y la nota lo dice. No se resaltan con el muro elegido. Prueba: `src/visor/armadoMuros.test.ts`.
- **Por qué no todos** los que contienen tierras: el espesor de h/20, con h su largo en planta (figura 4.21), pediría 90 cm a un muro de sótano de 18 m. Los que quedan fuera, en el aviso `comprobacion/sismo-muro-tierras`, cada uno con su motivo.
- **No se comprueba, y se avisa** (`comprobacion/sismo-nudos`): la biela de los nudos y los anclajes en ellos, los dinteles que acoplan dos pantallas y los forjados (4.5.4). Con un sismo metido a mano, `comprobacion/sismo-a-mano`: no se conoce ac. Los requisitos de 4.6.1 para el acero con μ ≥ 2 tampoco se miran.

**D2, el cortante con cercos de una losa con tracción de membrana** (`resistenteCercos`): cot θ = 1 en esas estaciones, la mitad de VRd,s y 1,25 veces la biela. Cambia sólo la cubierta reticular inclinada, que sigue cumpliendo.

**D3, `obra.armado.recubrimientoTierras`:** el recubrimiento de la cara de un muro que recibe un empuje, en su canto útil, su fisuración, sus capas y sus horquillas (en los dinteles, el mayor de las dos caras). Sin escribirlo, el general con el aviso `comprobacion/recubrimiento-tierras`. En la app, en Datos de la obra.

**D4, los cercos del centro de las vigas:** al acabar la propuesta se prueban de menos a más acero sin tocar los de los apoyos y, si éstos son de otro diámetro, primero con el suyo.

**D5, Mediona:** aviso `sismo/municipio-dos-valores` si no se escribe `ab`, y la nota en `fem emplazamiento` y en la app.

**Medido** (`validacion/co/out_cambiosSismo.txt`):

- En el muestrario de la app (Granada, ac = 0,235 g), los 26 tramos de pilar y los 29 vanos se proponen con las reglas y cumplen: un 40 × 40 pasa de 4Ø12 + 2Ø12 a 16Ø12 con cØ8/70 en los extremos.
- En las referencias congeladas sólo cambian los dos modelos con sismo de CO1 y CO2 y 11 filas de cortante de LI5 (la mayor, de 0,41 a 0,82); ninguna pieza deja de cumplir. Las de viento, la vivienda, las losas, las zapatas y los muros, idénticas. Nueva: `edificio-sismo` en CO1.
- La continuidad de los pilares (CO1-e) puede no ser posible con el sismo: 16 barras arriba y Ø25 abajo pasarían del 4 %. Se queda el armado de cada tramo.

**Pruebas:** `sismoArmado.test.ts`, con los números de la norma escritos a mano.

**La auditoría de D1** (`auditoria-armado-ncse02.md`, del usuario con Codex, 2026-12-22). Los cuatro hallazgos se reproducían; cada uno, con su prueba escrita antes de corregirlo:

| Hallazgo | Antes | Ahora |
|---|---|---|
| 1. Cercos en vanos cortos | con un solo soporte y 2h más largos que el inicio y el centro, la zona del otro extremo no se miraba (300 × 500, luz 1,20 m, cØ8/200 al final: «cumple») | se mira toda zona que los 2h de un soporte pisan; el ejemplo falla en `fin/sismo-cercos`, y la propuesta lo corrige |
| 2. Bordes de pantalla | una ventana alta partía el arranque en dos: 104 cercos de 0,40 m en vez de 128 de 1,00 m | `bordesPantalla`, común a la comprobación y al despiece: parten la pantalla los huecos que nacen en el arranque (a no más de 10 cm); los bordes, h/5 y hasta el mayor de h y H/6 |
| 3. Espesor igual a h/20 | valía | no vale: el artículo pide «mayor» |
| 4. Aviso de los nudos | sólo desde los umbrales de los mínimos | con cualquier ac y μ del sismo del programa; el texto dice qué reglas se comprueban y cuáles no |

- **Un hueco que cae en la altura confinada sin llegar al arranque** no está en la figura 4.21: los cercos van en los bordes exteriores (sin los que caen dentro del hueco), el despiece lo avisa y la pantalla queda **pendiente**.
- **En las referencias congeladas** sólo hay cuatro filas nuevas, en CO2: `fin/sismo-cercos` en los cuatro voladizos de 1,50 m del pórtico con sismo, con un solo soporte y 2h = 1,00 m (el hallazgo 1). Con el armado que ya tenían (cercos a 100 mm) cumplen; ningún armado ni ningún otro valor cambia.
- **Fuera, apuntado por la auditoría:** la resistencia de los nudos, los anclajes y solapes con inversión de esfuerzos, las vigas planas, los forjados, los dinteles de acoplamiento, y las reglas de μ = 3 y 4. La de los muros con empuje que rigidizan el edificio, resuelta el mismo día (arriba).

### 8.53 SM-1, los pilares con la sección exacta y los γ del sismo (2026-12-22)

De la sombra con CYPECAD (`sombra-encargo.md`): con esfuerzos parecidos, los pilares con sismo salían aquí mucho más aprovechados. Decisión del usuario: cambiar las dos cosas. Resuelve CO-e para los pilares.

**La flexión esviada, con la sección exacta** (`comprobar/flexionEsviada.ts`), en todas las situaciones. La fila `biaxial-check` pasa a ser |MEd| ≤ MRd(N) en la dirección del momento, con los mismos momentos totales del módulo (excentricidad mínima, imperfección y segundo orden local en los dos ejes). Antes era (MEdy/MRdy)ᵃ + (MEdz/MRdz)ᵃ ≤ 1, la fórmula aproximada de §5.8.9(4), que con axil bajo (a = 1) es una recta. La flexotracción y la armadura longitudinal del torsor van también con ella. Los pilares circulares ya eran exactos.

- Las hipótesis son las del módulo (parábola-rectángulo, pivotes B y C). La superficie se tabula una vez por sección, armado y γ, y se interpola por dentro.
- **Oráculo** (`validacion/co/oraculo_esviada.py`, fibras y búsqueda de la fibra neutra, 120 casos): entre −0,6 % y +0,01 %. En un solo eje, lo del módulo.

**Los γ de la situación sísmica** (`comprobar/gammas.ts`): γc = 1,3 y γs = 1,0 en las combinaciones ELU-SIS y en todas las filas resistentes del pilar (axil, flexión, cortante, biela y torsión). Las filas lo dicen.

- **De dónde salen:** la tabla A19.2.1 del Código Estructural da esos valores para la situación accidental, y la NCSE-02 §3.4 toma la hipótesis sísmica como accidental si la norma del material no dice otra cosa (RES-13). No se ha vuelto a leer en el BOE al hacerlo: su versión web no trae los anejos. Los del listado de CYPECAD son los mismos.
- **Por parche opcional** (`gammaC`, `gammaS`) en las copias del módulo de pilares y de `calcRcShear`; sin ellos, los mismos bits. Por subir a Concreta.
- **Sólo los pilares.** Vigas, losas, muros, zapatas y punzonamiento siguen con 1,5 y 1,15 también con el sismo, del lado seguro. Las combinaciones accidentales (ELU-ACC), también.

**Lo que cambia** (`validacion/co/out_cambiosEsviada.txt`; referencia de CO1 regenerada a sabiendas): ningún tramo deja de cumplir. El acero longitudinal propuesto baja un 21 % en el edificio con sismo, un 30 % en el muy cargado con sismo y un 5 % en la vivienda, que no lleva sismo; en el de viento no cambia. Con el mismo armado, la flexión esviada baja a 0,60–0,97 de la de antes y el cortante con sismo, a 0,87.

**Frente a CYPECAD (02A):** con su armado (los cercos de los extremos, a 100 mm) cumplen 59 de los 60 tramos; el otro, P8 en F4, pasa de 1 por menos de un 1 %. El aprovechamiento, 1,19 veces el suyo de mediana. Proponiendo, 0,87 veces su acero (antes, 1,30).

### 8.54 SM-4a y SM-4b, el punzonamiento con las vigas planas y el cortante junto a los pilares enrasados (2026-12-22)

De la sombra con CYPECAD (01 y 03, `sombra-encargo.md`). Decisión del usuario: «cambia el punzonamiento y corrige el cortante». Cambia CO4-a.

**SM-4a, las vigas planas cuentan** (`compilador/punzonamiento.ts`). VEd y los momentos son los de todo lo que llega al pilar por la losa y por sus vigas planas (de hormigón, del canto de la losa como mucho), en el perímetro crítico entero. Antes contaba sólo la losa, con ese mismo perímetro, que cruza las vigas:

- en las cubiertas salía bajo, **del lado inseguro** (vEd/vRd,c de 0,56–0,84 donde ahora da 1,01–1,24);
- en las demás plantas salía alto: en la cara del pilar, la losa y la viga se dan un par local que depende de la malla y de la torsión de la viga (en el 01, la losa daba 350 kN de los 285 que llegan al pilar). La suma no depende de ese reparto;
- los pilares metidos en el ancho de sus vigas planas (los de esquina) no se comprobaban, y tampoco se decía cuando la losa tocaba su huella en un solo nudo. Ahora se comprueban.

β sale de los momentos de la suma. No se cuentan los cercos ni las barras de las vigas planas: del lado de la seguridad. `porVigasPlanas` dice qué parte de VEd llega por ellas.

**SM-4b, el pilar enrasado con la cara de su viga** (`esfuerzosFranjas.ts`, `anchoCortante`). En la estación de la cara de la viga, lo que la losa da a los nudos de la huella entra en el pilar, no en la viga: es del punzonamiento. Contaba también como cortante de la losa, y L-F1 no cumplía por ello en el 01 (3,39) ni en el 03 (2,07). Ahora se quita del cortante, con el ancho de esos nudos; si queda menos de un canto, la estación no lo comprueba. El momento no cambia.

**Validado:**

- con vigas planas en los bordes, los nueve pilares suman la carga del forjado, salvo la que cae encima de ellos, y cada uno da el axil que gana el pilar (`punzonamiento.test.ts`; las tres pruebas nuevas fallan con el código de antes);
- frente a CYPECAD, vEd/vRd,c sin cercos:

| | CYPECAD | Antes | Ahora |
|---|---|---|---|
| 01, bordes de F1 y F2 | 0,88–0,90 | 1,20–1,23 | 0,88–0,90 |
| 01, bordes de la cubierta | 1,14 | 0,66 | 0,92 |
| 01, esquinas | 0,86–1,00 | sin comprobar | 0,82–0,92 |
| 03, bordes de F1 | 0,94–1,13 | 1,07–1,50 | 1,07–1,23 |
| 03, bordes de la cubierta | 1,28–1,45 | 0,56–0,84 | 1,01–1,24 |
| 03, esquinas | 0,89–1,38 | sin comprobar | 0,93–1,35 |
| interiores | 0,94–1,27 | 0,90–1,22 | 0,90–1,22 |

**Por qué los bordes de la cubierta siguen por debajo de CYPECAD:** por β. Allí toma 1,5 y aquí sale 1,2. Su β sigue al momento del pilar: en las plantas intermedias, con los momentos de los dos tramos casi compensados, da 1,15–1,18; en la cubierta, con un solo tramo, 1,5. El Código Estructural (Anejo 19 §6.4.3) reparte el esfuerzo en u1* cuando la excentricidad va hacia dentro, y β no crece con ella. Se sigue el Código; lo de CYPECAD se deduce de sus listados, no está escrito.

**Lo que cambia** (`validacion/co/out_cambiosSM4.txt`; referencias de CO3, CO4, LI3 y LI5 regeneradas a sabiendas): sin vigas planas, nada. En la vivienda, de 12 a 24 uniones comprobadas, todas cumplen sin cercos (la peor, 0,97, es ahora la esquina de P10; antes, 0,94), y el armado de las losas es el mismo. En los ejemplos de la app sigue cumpliendo todo lo que cumplía: el de la skill pasa de 0 a 8 uniones comprobadas (cuatro esquinas de P1 piden cercos), las viviendas pareadas, de 26 a 30, y su L-N1 baja de 22 a 14 refuerzos, los que pedía el cortante contado dos veces. En el muestrario y el núcleo, casi nada.

**Sin resolver:**

- **Las vigas de más canto que la losa** siguen fuera, con la fuerza de la losa y el perímetro entero: la misma mezcla que se ha corregido en las planas, así que vEd puede salir bajo. Falta decidir la cuenta (quitar del perímetro el ancho de la viga y añadir lo que la losa le da dentro de 2·d). El pilar de esquina al que la losa no le pasa carga se dice ahora en `punzonamientoSinComprobar`.
- **La otra cuenta coherente** (el salto menos el cortante de las vigas a 2·d, en el perímetro sin su ancho) da de 0,73 a 1,29 veces lo de ahora; es más exigente en los bordes de las plantas intermedias. No se usa: depende del reparto entre losa y viga.
- **Una viga plana entre una losa y un unidireccional** mete en VEd también lo del unidireccional, con el borde libre de ese lado: del lado de la seguridad.

### 8.55 Lo que pone el usuario, sin «Aplicar» y con candado, y las patillas de los extremos (2026-12-23)

De la prueba de uso, sobre el banco de armado de las vigas: no se podía cambiar una barra pinchándola en el dibujo, el formulario de al lado no decía a qué correspondía, había que dar a «Aplicar», «Proponer» quitaba lo que había puesto el usuario y las barras acababan rectas en los pilares extremos.

**Lo que pone el usuario se respeta** (`src/comprobaciones/fijas.ts`). Vale para todas las piezas: pilares, vigas, losas, muros, punzonamiento, zapatas aisladas, combinadas y corridas, y vigas de cimentación.

- **El dato:** `fijas` en el armado de cada parte, la lista de lo que es suyo por su ruta (`["inferior", "superiorFin"]`, `["base.x-inf"]`, `["vertical.derecha"]`), y `fijo: true` en un refuerzo, unos cercos de losa o el armado de un dintel. No entra en la huella ni cambia ninguna comprobación. `baseFija` (§8.39) sigue valiendo por toda la base.
- **Al proponer,** lo fijado entra en su tabla como única opción y lo demás se busca contando con ello. Donde varias armaduras cubren lo mismo, el resto puede compensar lo que falte (un refuerzo sobre una base escasa).
- **Si con lo fijado no se llega:** en una viga, una losa o un muro se propone lo demás y se dice qué armadura se queda corta y en qué comprobación; en un pilar o una zapata, donde todo va junto, no se cambia nada y se dice.
- Una zona de apoyo fijada sin armadura es también una decisión: lleva la del centro. Los dos lados de un apoyo no se igualan (CO2-k) si uno es suyo, y una zapata con algo fijado no se une con otra en una combinada.
- Las medidas de zapata que se escriben en Modelo y los refuerzos y cercos que se mueven, se estiran o se añaden en la planta quedan también fijados.

**Sin «Aplicar»** (`app/src/editor/FormArmado.tsx`, `src/editor/armadoBarras.ts`). Un diámetro se guarda al elegirlo; un número, al salir del campo, con Intro o a los 0,7 s de dejar de teclear. Cada cambio es un paso de deshacer, vuelve a comprobar la pieza y deja puesto el candado de esa armadura; un clic en él la suelta. Lo que no vale no se guarda, y se dice al salir del campo. Con el primer dato de una armadura opcional basta: lo demás se rellena con lo del centro.

**Pinchar el armado en el dibujo:**

- En el despiece de un pórtico, un clic en una barra o en unos cercos abre ahí mismo su editor (`EditorBarra.tsx`): qué armadura es, su número y su diámetro, y dónde va. Una corrida se cambia en todos los vanos que cruza y una de apoyo, a los dos lados; una casilla lo deja en uno solo. «Como en el centro» quita la de una zona.
- **El refuerzo de un apoyo se escribe como se dibuja** (de la prueba de uso: se pinchaba una barra rotulada «1Ø12» y el editor pedía 3, el total de la zona). El número es el de las barras que van además de las corridas, con la cuenta debajo, y «Quitar el refuerzo» deja sólo las corridas. Desde §8.57 es también lo que guarda el proyecto.
- En las demás piezas, un clic en una barra, un cerco o su entrada de la leyenda lleva a su campo. Al revés, el campo resalta lo suyo en el dibujo.
- El formulario de un vano va como el dibujo: el apoyo de la izquierda, el centro y el de la derecha, con el nombre de cada apoyo. Lo que un apoyo no tiene propio va en gris, con lo del centro.

**Las patillas (cambia CO6-h de §8.13, `despieceVigas.ts`).** En un apoyo extremo las barras llegan siempre a la cara de fuera, menos el recubrimiento, y doblan: lo que pide el anclaje (0,7·lb menos lo recto) y, como mínimo, 10 Ø. Antes, si el anclaje cabía recto, la barra acababa recta dentro del pilar. Cuando cabía recta, la patilla es constructiva y no pasa del canto de la viga. En la punta de un voladizo, la superior baja con 10 Ø. Siguen rectas la inferior y la de piel de un voladizo, la de piel donde cabe, y todas en un apoyo de más de 1 m a lo largo (un muro en su plano) si cabe su anclaje. En el dibujo, cada patilla va en su sitio dentro de la viga y con su largo en la barra sacada. El despiece y la medición llevan esos largos; las comprobaciones y lo que se propone no cambian.

**Validación:** `fijas.test.ts` (cada pieza: lo fijado no se mueve, lo demás cumple con ello y, si no se llega, se dice), `armadoBarras.test.ts`, `despieceVigas.test.ts` y las pruebas de la app. Sin nada fijado, lo que se propone es lo de antes: las referencias congeladas no cambian.

### 8.56 Los cercos de los que cuelga el forjado en una viga peraltada (2026-12-23)

A petición del usuario. Una viga peraltada (`desniveles.md` §11) lleva el forjado junto a su cara inferior: su carga hay que subirla hasta la superior con armadura vertical, **además** de la del cortante (CE Anejo 19 §6.2.1(9)); es también la de un apoyo indirecto (§9.2.5(1), que vale para una losa que no apoya en la parte superior de la viga). Antes salía siempre «sin comprobar».

**La carga que cuelga** (`src/compilador/suspension.ts`, `Consultas.suspensionViga`):
- son las fuerzas nodales de lo que llega a los nudos de la viga entre las caras de sus apoyos: las láminas y las viguetas, cada una por su lado, y las vigas que acometen. Con el sismo del programa, su parte estática más su amplitud (VS-o);
- va por metro, media en una ventana de 1 m: la de un nudo suelto depende de la malla;
- el peso de la viga y lo que lleva encima (un muro) no cuelgan. En el lado de una tira de borde o de un paño de viguetas, sí se cuentan: lo de la tira le llega a la viga como carga directa y no se distingue del resto (del lado seguro).

**La fila** (`comprobar/suspension.ts`, `<zona>/suspension`, en el inicio, el centro y el fin):

    Asw/s ≥ VEd/(z·fyd·cot θ) + ramas·TEd/(2·Ak·fyd·cot θ) + F/fyd

- el cortante, sólo si VEd > VRd,c o si la viga se arma a torsión: si no pide cercos, los que hay sirven para colgar;
- la torsión, sólo si se arma;
- V, T y F, los mayores de la zona en la misma combinación, aunque no caigan en el mismo punto.

Si falla, `armar/vigas.ts` sube los cercos de esa zona, como con el cortante.

**Decisiones de Claude, confirmadas por el usuario el 2026-12-23:**

| Código | Qué | Por qué |
|---|---|---|
| SU-a | Lo que carga un lado cuelga sólo de la mitad de las ramas: F es el doble del lado que más carga | En una viga de borde, la rama de dentro se lleva toda la carga. Con los dos lados iguales es lo mismo que repartirla entre todas |
| SU-b | No se descuenta la parte de la carga que entra por encima de la cara inferior (el canto del forjado) | La norma no da una reducción |
| SU-c | Una viga que acomete, junto con la losa de alrededor y, además, en su zona de apoyo (su ancho más un tercio del canto menor a cada lado) | Con losa, en los últimos centímetros la losa del rincón le quita la carga y la viga empuja hacia arriba: sólo vale la suma |
| SU-d | Con el canto del forjado o menos no se pide | Es una viga plana: el forjado le llega en toda su altura |

El Anejo 19 está en el BOE como imágenes; el texto se ha leído en la EN 1992-1-1, de la que es la traslación. La figura de la zona de apoyo de §9.2.5(2) no se ha podido ver, y por eso el reparto de SU-c es el más corto de sus cotas.

**Validación** (`suspension.test.ts`): lo que cuelga más lo directo es lo que crece el cortante de la viga de cara a cara, que sale de sus barras, a 1e-6, con losa, tira de borde, viguetas en las dos direcciones y una viga que acomete; una losa en una dirección, contra 5·q·L/8 y 3·q·L/8; la fila, contra la cuenta a mano; lo propuesto cumple y con los cercos un puesto más abiertos no; y el giro de 90°. Sin vigas peraltadas no cambia nada.

**Medido:** viga de 8 m, 30 × 70, entre dos vanos de 5 m de losa de 20 con uso A de 4 kN/m²: de cØ8/250 en los apoyos y /300 en el centro (descolgada, 402 y 335 mm²/m) a cØ6/100 y /200 (566 y 283 mm²/m).

**Queda:** el forjado que cuelga de una viga descolgada porque va bajado (`desnivel`), y el detalle de obra: la armadura inferior del forjado tiene que pasar por encima de la de la viga, dentro de los cercos.

### 8.57 CO2-m, corridas y refuerzo de diámetros distintos en las vigas (2026-12-23)

De la prueba de uso: el refuerzo de un apoyo tenía que ser del diámetro de las corridas, porque el módulo de vigas toma n barras de un diámetro por cara (CO2-b), y al subir las corridas desaparecía, porque se guardaba el total. Decisión del usuario: «poder meter diferentes refuerzos de diferentes diámetros».

**El dato** (`ArmadoVanoViga`): `refuerzoInicio` y `refuerzoFin` (arriba, en el cuarto junto a cada apoyo) y `refuerzoInferior` (abajo, en la zona central). Se suman a las corridas, con su diámetro y desde una barra. `superiorInicio` y `superiorFin` (la superior entera de un apoyo, sin las corridas) siguen valiendo, así que los proyectos de antes dan lo mismo; las dos cosas en un mismo apoyo son un error del dato.

**La sección** (`sumarBarras`, `armado.ts`), sin parche en la copia de Concreta. Todas las barras de una cara apoyan en el cerco, así que cada una tiene su canto útil. El módulo recibe unas barras equivalentes con las que salen exactos el acero y su centro de gravedad:

    As = Σ n·A(Ø)        Ø_eq = Σ n·A(Ø)·Ø / As        n_eq = As / A(Ø_eq)

Con ellas van la flexión, la flexotracción, las cuantías, el cortante, la torsión y la flecha. Lo que depende de cada barra se rehace con las de verdad (`filasCara`, `comprobar/vigas.ts`):

- la separación libre, con las que hay y la más gruesa como referencia (CE A19 §8.2);
- la fisuración, con el diámetro equivalente de una mezcla, Σn·Ø² / Σn·Ø (CE A19 §7.3.4(3), ec. 7.12), y las cuentas del módulo;
- en la torsión, el recubrimiento al eje, con la más gruesa, y la separación, con las que hay; en la regla de 2Ø16 de la NCSE-02, la segunda más gruesa.

Del mismo diámetro que las corridas, el refuerzo son sólo más barras: la comprobación es la de la superior entera, bit a bit.

**Dónde cuenta:** cada refuerzo, en su zona (las de CO2-a). En el despiece, el de abajo cubre la zona central más el decalaje y su anclaje a cada lado y, si así pasa de la cara de un apoyo, se ancla en él. Las corridas pasan sobre los apoyos sea cual sea el diámetro del refuerzo.

**En la app:** el formulario del vano tiene las corridas a lo largo y los refuerzos debajo, cada uno en su sitio. En el despiece, pinchar un refuerzo lo edita con su diámetro y da la suma («Con las corridas: 2Ø12 + 1Ø16 sobre P11»). Lo guardado como total del mismo diámetro se lee como refuerzo (`conRefuerzos`), y por eso cambiar las corridas ya no se lo lleva. Una superior entera de otro diámetro lo dice («las corridas se cortan antes de llegar») y se puede sumar a ellas.

**Al proponer** se respetan los refuerzos del usuario y lo demás se busca contando con ellos: si uno se queda corto, sube la corrida. Desde §8.58, la propuesta también los mezcla por su cuenta.

**Validación:** `vigaMixta.test.ts` y el oráculo `validacion/co/oraculo_viga_mixta.py`, que pone cada barra a su profundidad (MRd a ≤ 1,2 %, VRd,s a ≤ 0,3 %, wk a ≤ 1,5 %); 300 armados al azar en el despiece. Las referencias congeladas no cambian.

**Límites:** un refuerzo por zona, en la misma capa que las corridas (si no caben, no cumple: no hay segunda capa), y sólo en las vigas (las de cimentación siguen con el armado corrido).

### 8.58 CO2-n, la propuesta de las vigas mezcla diámetros (2026-12-23)

Decisión del usuario, tras §8.57: «que mezcle normalmente, así lo puede hacer más óptimo».

**Cómo** (`armar/mezclaVigas.ts`, `mezclarPortico`): `proponerVano` y CO2-k siguen igual y dan una armadura por zona. Después, pórtico a pórtico, se prueba lo que se hace en obra:

- **En cada apoyo**, las corridas pasan y se les suma un refuerzo, el mismo a los dos lados.
- **En cada vano**, menos barras corridas abajo y un refuerzo en el centro.

Se elige por el **acero del despiece**: barras enteras con su anclaje, su decalaje y sus empalmes. Contar sólo el área de la sección engaña, porque un refuerzo grueso necesita más anclaje y una corrida que pasa ahorra dos. De menos a más kilos, la primera que no falla en nada que no fallara ya (`vale`); el juez es la misma comprobación.

**Reglas** (de Claude, por confirmar):

| Regla | Valor | Por qué |
|---|---|---|
| Ahorro mínimo para cambiar (`AHORRO_MINIMO`) | 1 kg | Por unos gramos no compensa una marca más |
| Un diámetro que no hay en el pórtico | cuenta como 1 kg más | Menos diámetros en la misma viga |
| Salto entre los dos diámetros (`SALTO_DIAMETROS`) | el doble | Sin él salía 2Ø12 + 1Ø25 |

**Fila nueva, `inf-apoyos`:** con refuerzo abajo, a los apoyos ha de llegar al menos la cuarta parte de la inferior del centro (CE A19 §9.2.1.4(1)). Vale también para lo que escribe el usuario. Sin refuerzo abajo no sale: llegan todas.

**Lo del usuario:** lo fijado no se toca. Si son suyas las corridas de abajo y en el centro no bastan, se les suma el refuerzo que falta (antes sólo avisaba). Si se propone un vano y el de al lado ya lleva un refuerzo, toma ése si le basta, y así pasa entero.

**Medido** (`validacion/co/medirMezcla.ts`, `out_medirMezcla.txt`; acero de las vigas, cercos incluidos):

| Modelo | Antes, kg | Mezclando, kg | |
|---|---|---|---|
| Pórtico de las pruebas, con viento | 667 | 653 | −2,1 % |
| Pórtico de las pruebas, cargado y con sismo | 2 092 | 1 962 | −6,2 % |
| Vivienda | 705 | 700 | −0,7 % |
| Núcleo (app) | 1 041 | 1 015 | −2,5 % |
| Muestrario (app) | 1 932 | 1 896 | −1,8 % |
| Viviendas pareadas (app) | 1 166 | 1 151 | −1,3 % |
| Edificio de 7 plantas con sismo (app), 1 428 vanos | 67 343 | 64 358 | −4,4 % |

En el edificio, el paso añade menos de 1 s.

En todos cumplen los mismos vanos. Se ahorra más cuanto más cargada va la viga: con poca carga manda el mínimo de 2Ø12, y ahí no hay nada que mezclar.

**Validación:** `armar/mezclaVigas.test.ts` (menos kilos en cada pórtico que cambia, lo dado es lo comprobado, el mismo refuerzo a los dos lados, proponer un solo vano da el de la viga entera, lo del usuario). La referencia congelada de CO2 sigue idéntica con `mezclar: false`, y lleva las tres nuevas `-mezcla`.

## 9. Fuera de esta fase

- Lo de CO-b: acero, muros, viguetas y encepados (las zapatas combinadas, hechas en §8.38).
- Las reglas de armado sismorresistente del capítulo 4 de la NCSE-02 (ductilidad).
- M01/M02 en los pilares (el momento equivalente y C = 1,7 − rm), las esperas y los anclajes entre piezas (agrupar pilares, hecho en §8.4).
- El escalón de un desnivel como comprobación de armado (DN-g).
- La comprobación geotécnica completa de la losa de cimentación (LC-f).
- Los planos de armado y su DXF (A6), y los PDF de cada pieza que hace Concreta.
- La resistencia al fuego.
- Del punzonamiento (CO4): las barras levantadas y los pernos; el anclaje de los cercos; descontar la reacción del terreno en una losa de cimentación; los pilares de sección que no es rectangular ni circular (los de acero, por su placa, §8.51), los circulares de borde y los que tienen borde libre en dos caras opuestas. Las vigas de más canto que la losa (§8.54).
- De las losas (CO3): el cortante a un canto útil de la cara de los apoyos (se toma en la cara, §8.9) y el de las astillas de losa junto a una viga (CO4-7); la flecha de la losa fisurada (CO-k); los anclajes, los solapes y las longitudes de los refuerzos; la armadura de reparto, la de borde y la de las esquinas entrantes; la armadura transversal de una maciza; las viguetas de un unidireccional (CO-b); la membrana de la losa (con diafragma rígido no tiene valor); elegir qué dirección va por fuera (CO3-e); que los refuerzos sigan a la losa al moverla o girarla en el editor; partir o igualar las zonas de refuerzo (CO3-h).
- De las vigas (CO2): la segunda capa de barras (§8.57), las longitudes, los solapes y los anclajes de los refuerzos y el decalaje de la ley de momentos (el refuerzo de un apoyo se entiende que cubre su cuarto de vano), el momento mínimo de empotramiento en los apoyos del §9.2.1.2(1) (el modelo ya da el del pórtico), el cortante a un canto útil de la cara (se toma el de la cara), la armadura de piel que no sea por torsión, igualar el armado entre vanos y vigas, y las vigas en T o con la losa como cabeza.

## 10. Riesgos

- **Las copias publican código con otra licencia** (PolyForm Noncommercial) que el resto del repositorio: va dicho en `NOTICE` y en la carpeta, y no se mezcla con código propio.
- **Los módulos son de pieza aislada.** Cada adaptador tiene que decir qué deja fuera, y lo que no encaja sale «pendiente», no «cumple».
- **El punzonamiento es lo menos preparado:** el módulo sólo conoce tres posiciones y un β. Si la medida de CO4 da muchos pilares fuera, hará falta geometría propia del perímetro.
- **Las tablas de armado deciden lo que sale.** Sin las del usuario o las de CYPECAD, la sombra comparará tablas y no cálculo.
- **El tiempo con el sismo:** nueve veces más ternas por extremo (§3).

### 8.59 Probar otra sección en acero y en madera (2026-12-23)

Pedido por el usuario: cambiar la sección desde Comprobación y ver al momento si cumple con los esfuerzos que hay.

- **En el banco,** encima de los arriostramientos, «Sección · Probar otra»: la serie y el acero, o el ancho y la clase en madera, y una tabla con el peso y el aprovechamiento de cada una. Dice cuál es la más ligera que cumple.
- **El dibujo de la sección** va ahí mismo, bajo su nombre (la que se prueba, si hay una), también en madera con lo que queda tras el incendio. Antes iba bajo el pórtico, en un recuadro aparte.
- **Dónde:** sólo en esa pieza (en un pilar, en ese tramo) o en todas las que llevan la misma sección, con la peor de ellas.
- **Al elegir una,** el banco enseña sus comprobaciones, con el aviso de que los esfuerzos son los del último cálculo. «Usar y recalcular» la escribe en un paso de deshacer y calcula.
- **Cómo:** la resistencia sale del modelo físico y los esfuerzos, del analítico, así que unas consultas con otro modelo físico dan la comprobación nueva (`src/visor/probarSeccion.ts`, pedido `probar-secciones`). Las demandas no dependen de la sección y se comparten (`src/comprobaciones/otraSeccion.ts`): 15 vigas con 18 perfiles, de 14,8 a 0,5 s.
- **Lo que no puede saber sin calcular:** el reparto de una estructura hiperestática y el peso propio. En el ejemplo de acero, una viga pasa de IPE 500 a IPE 400 con 0,99 y, recalculada, da 0,90: más flexible, coge menos momento en el apoyo. La flecha sí se corrige, por el cociente de E·Iy.
- **Validación** (`probarSeccion.test.ts`): la sección que ya tiene da su ficha tal cual, en acero y en madera; en una viga isostática sin peso, lo mismo que recalcular (1e-6; la flecha, a menos de un 3 % por lo que se deforma a cortante).

**En acero y madera ya no se habla de armado:** la pestaña es «Pórtico» o «Sección», las piezas del pórtico se dibujan como lo que son, y sin nada que armar desaparece el selector «Armado | Aprovechamiento». El pórtico con sus esfuerzos sale también en Resultados · Vigas, con cualquier material.

**Las zapatas se eligen en el 3D** pinchándolas; antes sólo valía el pilar.

### 8.60 El cuadro de pilares, y editar desde él (2026-12-23)

Pedido por el usuario: lo que quedaba de la lista de mejoras visuales (CO6-f). Los pilares en columnas y los tramos de planta a planta en filas, para revisarlos de un vistazo y armarlos sin ir uno a uno. El cálculo, las comprobaciones y lo que se propone no cambian.

- **Dónde:** Comprobación · Pilares, «Ver: Vistas | Cuadro». Ocupa el sitio de las vistas; la tabla, el banco de armado y Propiedades siguen al tramo elegido.
- **Cada casilla:** la sección con sus barras y su cerco (los perfiles de acero, con su forma), todas a la misma escala y con el canto h en horizontal, como en la planta; el armado, los cercos de los extremos si son otros, el solape con el tramo de encima, el aprovechamiento con su color y el candado si hay algo fijado. Un triángulo marca el cambio de sección respecto al tramo de debajo.
- **«Los iguales, juntos»** (por defecto): los pilares con las mismas secciones y el mismo armado en toda su altura van en una columna, y lo que se cambia en ella va a todos.
- **Elegir:** un clic, arrastrando, con Mayús o con Ctrl; por su cabecera, el pilar o la planta entera; con las flechas.
- **Editar:** la tira de arriba (sección, esquinas, caras, cercos, los del pie y los de la cabeza) escribe en todos los elegidos, en un paso de deshacer. Donde no coinciden dice «varios» y sólo cambia lo que se toca. Lo escrito queda fijado (§8.55). Además, Igualar al último elegido, Copiar y Pegar (Ctrl+C y Ctrl+V), Proponer, Soltar y Quitar (Supr).
- **Cambiar la sección cambia el modelo:** el cuadro sigue a la vista y se puede seguir editando; los aprovechamientos salen al calcular, con «Calcular» al lado. Para eso Comprobación ya no se desmonta sin el cálculo de la versión de ahora (`espera`); sus vistas, sí, como antes.
- **Dónde está:** `src/comprobaciones/cuadroPilares.ts` (qué va en cada casilla; puro, y vale para los planos, `planos.md`), `src/editor/cuadroPilares.ts` (lo que cambia cada edición) y `app/src/pantallas/CuadroPilares.tsx`. Sólo se pintan las columnas que se ven.
- **Validación:** `src/editor/cuadroPilares.test.ts`, `app/src/test/comprobacion.test.tsx` y, a mano en la app, la vivienda, el edificio de 7 plantas (80 pilares en 24 columnas) y un edificio real de 144 pilares de hormigón y de acero (102 columnas); también en oscuro y a 1366 × 768. Pasan los bancos de Chrome de Comprobación (co6) y del armazón (i1).

**No hecho:** el largo de las barras, las esperas y el desarrollo del cerco (van con el plano, PL4), e imprimirlo.

**De una pieza a otra, sin parpadeo (2026-12-25, de la prueba de uso).** Al cambiar de pilar, Propiedades volvía un momento al resumen del tipo («Las más justas») hasta que llegaba la ficha. Ahora el nombre, el estado y el aprovechamiento salen de la tabla en el acto, y el dibujo y las comprobaciones de la pieza anterior se quedan atenuados, sin poderse pulsar, hasta que llegan los suyos (`Ficha`, en `Comprobacion.tsx`). Vale para todas las pestañas.

### 8.61 Los cercos interiores de los pilares (2026-12-24, PL4-2)

El armado de un pilar sólo tenía el cerco de fuera. La norma dice (CE Anejo 19 §9.5.3(6), leído en el BOE): «Toda barra o grupos de barras longitudinales colocadas en una esquina deben estar sujetas mediante una armadura transversal. Ninguna barra de la zona de compresión debe estar a una distancia superior a 150 mm de otra que se encuentre sujeta». El cálculo no cambia.

- **Los pone el programa.** Sin escribir nada, cada pilar rectangular lleva los menos que cumplen, simétricos y repartidos por la cara. Cada pieza une dos barras enfrentadas: una sola, con una horquilla; dos, con un cerco cerrado. Van en todos los niveles de cercos, con su mismo Ø. Un armado de antes los gana solo, sin volver a proponer.
- **El dato:** `interiores: { caraB?, caraH? }` en el armado del tramo, cuántas intermedias de cada cara van sujetas. Escrito, es del usuario: se comprueba (fila `cercos-interiores`) y «Proponer» lo respeta. Vacío, la fila es informativa.
- **No cuentan en el cortante, en la torsión ni en el confinamiento:** del lado seguro. Un pilar circular no los lleva: su cerco sujeta todas las barras.
- **Dónde se ve:** el croquis y el formulario del banco («Cercos interiores»), el cuadro de pilares («Sujetas»), la planta de Comprobación y el cuadro de los planos («+ 2 horquillas L=49»), con su acero.
- **Dónde está:** `src/comprobaciones/interiores.ts` (la regla, las piezas y su desarrollo).
- **Medido:** no los pide un 30 × 30; sí un 40 × 40 con una barra en el centro de la cara (queda a 154 mm de la esquina). En un edificio real de 140 tramos los llevan 95.
- **Validación:** `interiores.test.ts` (fuerza bruta sobre todas las maneras simétricas, y dos secciones a mano), y las de comprobar, despiece y formulario. La referencia de CO1 gana 35 filas informativas y no cambia nada más.

**Por confirmar por el usuario:**
- **CI-a:** la distancia, entre ejes de barras y a lo largo de la cara.
- **CI-b:** en todas las barras del pilar, sin mirar cuáles están comprimidas.
- **CI-c:** simétricos aunque baste con una horquilla a un lado.

**No hecho:** cercos en rombo, y contar sus ramas en el cortante.

### 8.62 CO4-8: las losas en las puntas de los muros (2026-12-24)

De la prueba de uso con el muestrario: su reticular L2 no cumplía a cortante (6,92) y la propuesta decía «Barras no caben en el nervio». El modelo analítico y los momentos de las franjas no cambian.

- **Lo que pasaba:** la punta del núcleo M2 (16,40; 7,00) está al final de la viga V3 y junto al hueco de la escalera. Una estación de paso caía en ella: de los 32 cm de losa que le quedaban en su franja, 25 eran el espesor del muro. Su cortante (177 kN/m) es la reacción del muro, no lo que lleva un nervio. No converge: 247 kN/m con h = 0,5 y 328 con 0,375.
- **El ancho de una estación de paso no cuenta el espesor de los muros** (`EstacionFranja.anchoSinMuros`). Si lo que queda no llega a un canto, es una astilla (CO4-7) y no lleva cortante. La cara de la viga o del muro se sigue comprobando.
- **Aviso `comprobacion/punta-de-muro`** (`puntasMuros`): las puntas libres de los muros que sostienen un reticular y caen sin ábaco: que conviene macizarlas.
- **El motivo de lo que se queda sin cercos o sin refuerzo** es lo que de verdad lo impide (`Impedimento`, `armar/losas.ts`): primero la biela y el cortante, con su valor y su sitio; que las barras no quepan, sólo si no falla otra cosa. Antes era lo del último de la tabla, que es el que menos sitio deja. Y lo que sigue igual en la segunda pasada de cercos se dice una vez.
- **El ejemplo de la app** lleva macizadas las dos puntas: dos ábacos de 1,60 × 1,60 m, unidos con los de P7 y P8.
- **Validación:** `puntasMuro.test.ts`.

El punzonamiento de las puntas, decidido por el usuario el mismo día, en §8.63.

**Visto de paso, sin tocar:**
- entre las dos caras de una viga no debería haber estaciones de paso, pero la condición que lo hace en `esfuerzosFranjas.ts` no se cumple nunca (`caras.length === 2`, con cuatro puntos). Sólo se nota en las franjas que la viga tapa en parte, y sobran comprobaciones, no faltan;
- en un nervio con losa en sólo parte de su franja, el cortante y el momento medios se cargan en todo el intereje: del lado seguro.

### 8.63 CO4-9: el punzonamiento en las puntas de los muros (2026-12-24)

Decidido por el usuario tras CO4-8. Cada punta libre de un muro que sostiene una losa se comprueba y se arma como un pilar. Los pilares no cambian (referencia de CO4, idéntica).

**Medido antes** (el núcleo M2 del muestrario): casi toda la carga entra por el nudo de la punta. En el reticular son 72, 72, 72 y 67 kN con h = 0,75, 0,5, 0,375 y 0,25, y en los 50 cm siguientes, pocos kN más o menos. En las esquinas del mismo muro, 12–18 kN.

**La norma.** El Código Estructural no dice cómo se comprueba. Se aplica su método (Anejo 19 §6.4) con las reglas del anejo nacional alemán de la EN 1992-1-1:
- **el área cargada:** de frente, b₁ = mín(b; 3d), y por cada cara del muro, a₁/2 con a₁ = mín(a; 2b; 6d − b₁) (figura NA.6.12.1). El perímetro crítico es una «U» abierta hacia el muro: b₁ + a₁ + 2πd;
- **β = 1,35** (§6.4.3(6)); con losa por un solo lado del muro (corre por un borde o por un hueco), 1,5, el de un pilar de esquina.

Estas reglas salen de un manual de cálculo que las cita, no del texto del anejo: **hay que contrastarlas con él.**

**La demanda** (`transmitidoPunta`, `Consultas.punzonamientoPunta`): lo que la losa y las vigas planas dejan en los nudos del muro desde la punta hasta a₁/2, por fuerzas nodales; el mayor acumulado, con el primer nudo de más allá. Con el sismo, parte estática y amplitud, como en los pilares.

**El perímetro** (`comprobar/puntaMuro.ts`) se recorta en los bordes y en los huecos como el de un pilar. Al módulo se le da el pilar de borde o de esquina de ese mismo perímetro; vRd,max va con la cara que tiene losa delante.

**Qué sale:**
- **un ábaco en un reticular:** sin él queda «sin comprobar», y se dice que hay que macizarla;
- **una punta en el mismo borde de la losa** no se comprueba, con su motivo: la losa no la rodea;
- **el dato:** la armadura va en `armado.punzonamiento` con el id de la punta, `<muro>:inicio` o `<muro>:fin` (el orden en que se dibujó), y sigue al muro al renombrarlo o borrarlo;
- **dónde se ve:** `fem comprobar` y `fem armar` (con el muro detrás, sus puntas), la pestaña Punzonamiento (tabla, ficha, planta, alzado y 3D), el informe y los planos de cercos.

**Resultado en el muestrario de la app:** las cuatro uniones cumplen; M2:inicio, con cercos Ø8 2R/150 en las dos plantas. Con h = 0,3 en vez de 0,75, el VEd cambia entre −2 y −9 %.

**Validación** (`puntasMuro.test.ts`, `src/visor/puntasMuro.test.ts`): a lo largo de un muro que sostiene él solo una losa, la suma es la carga de la losa a 1e-6 kN; el perímetro, vEd, vRd,c y la tensión en la cara, a mano; el borde, el hueco y el giro de 90°. No hay un oráculo externo.

**Confirmadas por el usuario el 2026-12-24:** CO4-9a, las reglas alemanas; CO4-9b, β = 1,5 con losa por un solo lado; CO4-9c, lo que llega por una viga de más canto que la losa no cuenta (como en los pilares).

**No se comprueba:** las esquinas de los muros, los muros que nacen en una losa y la punta de un muro circular o con curvas cortas, que se mira con su primer tramo recto.

### 8.64 CO2-o: la flexión lateral de las vigas de hormigón, y las zapatas en el 3D (2026-12-25)

De la prueba de uso «casa 1»: un porche con un faldón al 30 % cuyo empuje recogen las vigas del borde, flectando de lado entre pilares (V5: 11,6 kN·m de lado con 42,1 de flexión vertical). Quedaban «sin comprobar» (CO2-h).

**La flexión lateral** (`comprobar/vigaLateral.ts`), desde el mismo umbral (el 10 % del momento que fisura de lado o de VRd,c):
- **flexión esviada** (`<zona>/<cara>-esviada`), con la sección exacta de SM-1 hecha para los dos signos de My, porque una viga no lleva la misma armadura arriba que abajo (`superficieDosSignos`). La compresión no se cuenta a favor;
- **cortante en las dos direcciones** (`<zona>/cortante-esviado`), con la interacción cuadrática de los pilares (CO1-c). De lado: el ancho como canto, la barra de esquina de arriba y la de abajo, y las dos ramas horizontales del cerco. La tracción baja lo que resiste el hormigón (0,15·σcp);
- **la torsión,** si se arma, con el momento que gasta lo mismo que los dos juntos y el cortante de las dos direcciones, en los cercos frente a los cercos de cada una y en la biela frente a cada VRd,máx, con los mayores laterales de la zona;
- **el incendio** toma también su aprovechamiento (μfi y la superior corrida de los apoyos);
- **las demandas** guardan, por la cara que tracciona My, los puntos (N⁺, |My|, |Mz|) y (N⁺, |Vy|, |Vz|) que ningún otro cubre (`InteraccionZona.lateral` y `cortantes`).

**No se comprueba:** la fisuración y la flecha de lado; lo dice el aviso `comprobacion/viga-flexion-lateral`.

**Validación:** siete secciones frente a una integración por fibras en Python (`validacion/co/oraculo_viga_esviada.py`), entre −1,5 % y +0,3 %; con armadura simétrica, la de los pilares; y `vigaLateral.test.ts`.

**Auditoría, el mismo día** (pedida por el usuario):
- **La flexión esviada, bien:** 240 secciones al azar (ancho, canto, armado mezclado, tracción y los dos signos de My), entre −0,6 % y +0,5 % de la integración por fibras; y en 14 400 pares al azar, ningún punto descartado gasta más que el que lo cubre.
- **Corregido, del lado inseguro** (en «casa 1» no cambiaba nada):
  - el cortante no descontaba la tracción en VRd,c;
  - se descartaba una combinación con tracción, o la que tracciona la otra cara, si otra tenía más cortante;
  - con torsión, en una viga alta el cortante lateral se pasaba a los cercos con lo que resiste el hormigón (0,57 en vez de 1,06 en una de 30 × 90), y a la biela, con los cercos.

**CO2-o, confirmada por el usuario el 2026-12-25.** Sustituye a la parte lateral de CO2-h.

**Las zapatas de ese modelo:** sólo 4 de los 12 pilares tenían propuesta porque la tensión admisible estaba a 20 kPa (0,2 kg/cm²). Por debajo de 50 kPa se avisa de la unidad (`avisoTension`, `comprobacion/tension-admisible-baja`), en Datos de la obra y en Comprobación, y el motivo de cada zapata la dice. Zapata, Zapata corrida y Encepado van también en el 3D: un clic en el pilar o en el muro (en una medianera, en la cara del lindero) o una ventana (`cimentacion3d.test.ts`).

### 8.65 «Proponer», en la barra (2026-12-25)

De la prueba de uso: con la tensión admisible cambiada, parecía que había que volver a proponer las zapatas de una en una. «Todo» ya estaba, pero sólo encima de la tabla de «Comprobaciones», y desde «Armado» no se veía.

**«Proponer ▾» en la barra de Comprobación,** desde cualquier pestaña: todo el tipo que se mira (pregunta antes de sustituir y respeta lo fijado), lo que falta en él o lo que falta en toda la obra. Pasa a la tabla, donde se dice lo propuesto. El botón no cambia de ancho mientras se propone: con el «Proponiendo…» de antes la vista parpadeaba (§8.16). El cálculo y lo propuesto no cambian.

### 8.66 «Volver a armar toda la obra…», en el menú del cálculo (2026-12-25)

De la prueba de uso: tras cambiar el modelo y recalcular, el armado sigue siendo el de antes (se comprueba con los esfuerzos nuevos, pero no se propone otro), y no había forma de rehacerlo entero.

**En «Calculado ▾»** (también en la paleta y en «Proponer ▾» de Comprobación): pregunta, lleva a Comprobación y propone de nuevo todos los tipos. Respeta lo fijado con el candado y es un paso de deshacer. Sin la tensión admisible, las zapatas se quedan como están. Recalcular no rehace el armado por su cuenta: es una decisión del usuario.

### 8.67 La separación de los cercos de los nervios, tras los refuerzos (2026-12-25)

Visto al probar §8.66 con la cubierta de la vivienda a 35 cm: lo propuesto para L-CUB no cumplía «Separación máxima entre cercos» (200 mm frente a 199), y la propuesta no lo decía.

**La causa:** los cercos se eligen antes que los refuerzos. Un refuerzo grueso en segunda capa baja el canto útil y, con él, el límite 0,75·d; la pasada de después sólo miraba la resistencia a cortante.

**Ahora** (`repasarCercos`, `armar/losas.ts`), las zonas que dejan de cumplir alguna regla de sus cercos buscan otros en la tabla; si ninguno vale, se dice. Las demás no cambian. En ese caso, las cuatro zonas que pisa el Ø20 pasan de cØ6/200 a cØ6/150. Las referencias de CO3, CO4 y LI5, idénticas. Prueba: `armar/huecos.test.ts`.

### 8.68 De un pórtico a otro sin salir del banco (2026-12-25)

De la prueba de uso: para ver el pórtico siguiente había que volver a la tabla. Sólo la app; el cálculo, las comprobaciones y los planos no cambian.

- **Flechas a los lados del nombre, en la cabecera del banco de armado.** En las vigas van de pórtico en pórtico y se abre el vano que no cumple o, si todos cumplen, el primero. En los demás tipos, de fila en fila de la tabla. Al lado, dónde se está: «Pórtico 5 de 10 · CUB».
- **El número es el de los planos:** `porticosNumerados` pasa de `src/planos/` a `src/comprobaciones/porticos.ts` y lo usan los dos. Las vigas de acero y de madera, las barras y las viguetas van detrás, una a una (`src/visor/recorrido.ts`).
- **El cuadro de pilares (§8.60) no se veía con el panel de abajo maximizado,** que tapa las vistas. Ahora el panel vuelve a su altura al abrirlo.
- **Validación:** `recorrido.test.ts`, `comprobacion.test.tsx` y, a mano en la app, la vivienda. Los bancos de Chrome no se han pasado.

### 8.69 CO2-p: las vigas estrechas, con una sola barra por cara (2026-12-25)

De la prueba de uso: una pérgola con vigas de 12 × 30. «Proponer» decía que no caben dos barras y el armado escrito, 1Ø16 arriba y abajo, no se admitía («una en cada esquina del cerco»).

**La regla de las dos barras no es de la norma:** la norma no pide un número de barras por cara. Pide una barra dentro de cada doblez de los cercos (CE A19 §8.5(1)), y con un cerco cerrado son dos arriba y dos abajo. Con un gancho de una rama que abraza la de arriba y la de abajo basta una en cada cara.

**Lo que se admite:** una barra arriba y otra abajo, a la vez, con `ramas: 1` en todos los cercos y sin refuerzos (en un apoyo, `superiorInicio` o `superiorFin` de una barra más gruesa). Al escribir una y una en la app, los cercos pasan solos a ganchos; al volver a dos, a cerrados (`cercosSegunBarras`).

**Lo que se comprueba:**
- **el cortante y la cuantía mínima,** con una rama;
- **el ancho:** hasta 15 cm (`ANCHO_UNA_BARRA`, criterio propio). En una viga más ancha no cumple (fila `una-barra`);
- **la torsión que hay que armar:** no cumple, porque pide cercos cerrados;
- **de lado** (CO2-o), las dos barras a medio ancho y sin ramas horizontales;
- **con el sismo desde 0,16 g,** una viga principal sigue pidiendo 2Ø16.

**Al proponer,** sólo si en el ancho no caben dos barras (`tablaUnaBarra`) o si el usuario ha puesto una. Lo demás propone lo de siempre. De paso, dos barras puestas por el usuario donde la tabla no tiene ninguna ya no dejan el vano sin propuesta: con 30 mm de recubrimiento, 2Ø12 y cØ6 en 12 cm quedan a 24 mm, 1 mm menos que los 25 de la tabla (árido de 20 más 5), y la comprobación los admite desde 20.

**El dibujo:** el gancho, en la sección, en los planos y en el 3D; el despiece lo mide y lo llama «ganchos».

**Validación:** `unaBarra.test.ts` (el dato, la propuesta, MRd y la cuantía de una rama a mano, lo que no vale y el dibujo). Las referencias congeladas no cambian.

**Por confirmar por el usuario:** los 15 cm.

### 8.70 Los cantos de las zapatas de la obra (2026-12-25)

De la prueba de uso: cada zapata se dimensionaba por su cuenta, de 5 en 5 cm de canto, y en el edificio de 7 plantas salían nueve cantos distintos en 80 zapatas (de 0,55 a 0,95). En obra se hacen uno, dos o tres. Y ponerlas todas con el mismo canto era ir una a una.

**Al proponer** (`src/comprobaciones/cantosZapatas.ts`, `pasosZapatas`), las aisladas y las combinadas salen con pocos cantos en toda la obra:
1. cada zapata se busca como antes, con su canto;
2. se eligen los cantos de la obra (`elegirCantos`): el mayor va siempre, y otro más entra sólo si ahorra al menos un 5 % del hormigón de las zapatas y está a 10 cm o más de los demás. Con dos soluciones parecidas, la de cantos más separados;
3. cada zapata toma el primero que le basta y se vuelve a buscar con él: su lado y sus parrillas salen de nuevo, y sigue siendo rígida y cumpliendo.

**El dato** es `obra.armado.cantosZapatas`, fuera de la huella:

| Valor | Qué hace |
|---|---|
| sin escribir | tres como mucho |
| un número de 1 a 6 | ésos como mucho |
| 0 | cada zapata, el suyo (lo de antes) |
| una lista en metros, `[0.6, 0.9]` | ésos y ninguno más; a la que no le basta el mayor se queda sin propuesta y lo dice |

**Lo que se respeta:** el canto que ha fijado el usuario en una zapata. Los cantos que ya hay en la obra se aprovechan: una zapata propuesta ella sola toma uno de los puestos, no uno nuevo. Si con lo que descarga una centradora no basta ninguno de los elegidos, se pone uno mayor.

**En la app:** en Comprobación · Zapatas, encima de la tabla, los cantos que hay con cuántas zapatas tiene cada uno, lo que se quiere y «Aplicar a todas», que las vuelve a dimensionar en un paso de deshacer. Se escribe en metros o en centímetros («90»). Si alguna tiene el canto fijado a mano, una casilla la incluye. Está también en Datos de la obra y en `fem armar`.

**Medido** (`validacion/zp/cantos.ts`, edificio de 7 plantas con el sismo, 80 zapatas; todas cumplen siempre):

| | Cantos | Hormigón | Acero |
|---|---|---|---|
| Cada una, el suyo | 9 | 786 m³ | 19,3 t |
| Tres como mucho | 0,65 × 32 · 0,85 × 42 · 0,95 × 6 | 814 m³ (+3,6 %) | 19,1 t |
| Dos | 0,65 × 32 · 0,95 × 48 | 886 m³ (+12,7 %) | 19,8 t |
| Todas a 0,90 | 0,90 × 80 | 938 m³ (+19,3 %) | 20,8 t |
| Uno | 0,95 × 80 | 1 001 m³ (+27,3 %) | 22,3 t |

En la app, 18 s las 80 con tres cantos y 5 s con 0,90 para todas.

**No entran** las zapatas corridas de los muros ni los encepados, que siguen con su canto por pieza. Los lados tampoco se agrupan.

**Validación:** `cantosZapatas.test.ts` (la elección a mano, lo que se lee, y un edificio con cada pilar más cargado que el anterior), `datosObraSolo.test.tsx`, `comprobacion.test.tsx` y, a mano en la app, el edificio de 7 plantas. La referencia congelada de CO5 va con cada zapata con su canto (`cantosZapatas: 0`) y sale idéntica. Los bancos de Chrome no se han pasado.

**Por confirmar por el usuario:** los tres cantos por defecto, y el 5 % y los 10 cm que pide uno más.

### 8.71 Los arreglos de la auditoría de Concreta (2026-12-26)

Tras su auditoría, Concreta corrigió muchos de los módulos que aquí van copiados. **Se han traído todos** (decisión del usuario), y también a las cuentas propias que tenían el mismo fallo. La copia pasa de `ab594239` (261209.0) a **`e881f4d1` (261226.0)**. El cálculo de esfuerzos no cambia.

**Lo que más pesa:**

| Pieza | Qué cambia | Efecto |
|---|---|---|
| Zapatas aisladas | La presión en el hormigón es la lineal que equilibra el momento, no un bloque uniforme; el tirante de una rígida, con el acero a 400 N/mm² (EHE-08 40.2); la patilla sólo acorta el anclaje si le sobra recubrimiento (tabla 8.2) | Más acero: un 9 % sin momento y del 18 al 24 % con momento |
| Combinadas, corridas y comunes | El mismo tirante a 400 N/mm² | Un 9 % más en las rígidas |
| Vigas centradoras | El flector máximo está **dentro** de la zapata excéntrica, y el cortante mayor, en la cara del pilar | Flector +3 a +7 %; el cortante del arranque, hasta cinco veces el de antes: de cØ8/250 a cØ10/125 en el edificio de prueba |
| Pilares de acero | El vuelco, con la longitud de pandeo escrita si es mayor que la pieza | IPE 300 con β = 2 y 4 m: de 0,64 a 1,25 |
| Acero | La abolladura del alma por cortante, en pilares y vigas | Filas nuevas |
| Losas | La fisura con barras muy separadas, por la ecuación (7.14); en una maciza de menos de 20 cm los cercos no cuentan; la separación de las ramas en los nervios | La fisura sube en losas gruesas y baja en delgadas |
| Vigas y pilares | 25 mm libres entre barras (el árido más 5), no 20; las comprimidas cuentan sólo si los cercos las sujetan | Alguna barra menos por capa |
| Micropilotes | El tubo empalmado **a tope** pierde la mitad a tracción (antes, nada si no se decía); camisa perdida; y si el terreno aguanta el empuje de lado (Broms) | Ø88,9 × 9 a tracción: de 953 a 476 kN |
| Empuje de tierras | El activo, con K no menor de 0,25 (DB SE-C) | Con φ = 40° salía 0,18 a 0,22 |

**Datos nuevos** en la obra: `micropilotes.camisa` (m), la unión `"a-tope"` (por defecto), `"sin-perdida"` u `"otra"`, `fi` en cada capa del terreno, y las exposiciones XS1 a XS3 y XD1 a XD3.

**De las comprobaciones propias:**

- `dentroZapata.ts`: el flector y el cortante de una centradora dentro de su zapata, por caso base y con los signos pésimos del sismo.
- `patilla.ts`: cuándo la patilla acorta el anclaje, común a combinadas, corridas y encepados corridos.
- Al proponer una zapata, si sólo falla el anclaje se prueba otra parrilla y, si ninguna cabe, más vuelo. Subir sólo el acero dejaba sin propuesta una medianera pequeña.
- Las notas de alcance de los módulos («esto no se mira») no salen como comprobaciones.
- El desarrollo paso a paso (JU) de todo lo anterior, rehecho: sigue cuadrando con cada resultado o no se enseña.

**Los parches de velocidad** de las zapatas se han rehecho sobre el módulo nuevo, con los mismos bits (`parcheZapata.test.ts`): unos 30 µs por llamada; sin ellos, 1 100. El de ρl (A3-8) ya no hace falta: Concreta lo adoptó.

**Referencias congeladas:** regeneradas a sabiendas las de CO1 a CO5, EP1, EP4, MU4, ZT2, AE y LI5 (`validacion/co/out_cambiosRefijado.txt`). Ninguna pieza deja de cumplir con lo que se propone ahora. **Con el armado de antes, sí:** en `viviendas`, las tres zapatas, y en el muestrario, una de dos.

**Validación:** los oráculos en Python de zapatas (ahora con la ley lineal por franjas), losas y zapatas corridas, puestos al día por su cuenta; las 2 344 pruebas de Concreta que vienen con las copias; y las de aquí.

**Lo que no se ha hecho:**

- La zapata común de un núcleo sigue con la presión uniforme al armar (MU4-j).
- El anclaje de la tracción cerca del borde (9.13) no está en las combinadas ni en las corridas.
- Las losas siguen con 20 mm libres entre barras, como el módulo de Concreta.
- El cortante de una centradora en la cara del pilar se le da entero a la viga; la zapata también lleva una parte, así que es del lado seguro.
