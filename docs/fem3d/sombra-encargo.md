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

## Los dos primeros, comparados (2026-12-22)

Entregados el 01 (a, b y c) y el 02 (a y b), con CYPECAD 2027.a. Los listados se copian a `ejemplos/sombra cypecad/entregas/` (fuera de git), y en `validacion/sombra/encargo/`:

- `leer_entrega.py` pasa los listados a JSON;
- `entregado.ts` hace el modelo del motor con lo que **de verdad** se calculó (abajo), sin la imperfección global (CYPECAD no la aplica en hormigón);
- `comparar.ts <variante>` escribe `out_<variante>.txt`;
- `seccion_sismo.py` escribe `out_seccion.txt`.

### Lo entregado frente a lo pedido

- **Los dos:** HA-30 en vez de HA-25. Sin hoja de incidencias ni respuestas al apartado 7.
- **02:** la primera planta mide 3,00 m y no 4,00; aspereza I y no IV; los anchos de banda, cambiados entre X e Y; los pilares de fachada, con la cara exterior fija y las vigas enrasadas (eje a 5 cm); tensión admisible con sismo de 0,30 y no 0,20 MPa; las lineales de 7 kN/m, también en la planta baja; y el forjado, de 3,84 kN/m². En la 02B faltan «Esfuerzos y armados de pilares» y «Justificación de la acción sísmica». CYPECAD avisa de vigas que no cumplen.
- **01:** falta el armado del reticular. El listado de nudos es del segundo forjado.
- No hace falta repetirlos: la réplica lleva los mismos datos.

### Lo que cuadra

| | 01 reticular | 02 pórticos |
|---|---|---|
| Periodos de traslación | −0,7 y −0,4 % | +1,7 a +3,7 % (los listados) |
| Cortante sísmico por planta | +1,8 a +2,5 % | −2,0 a +0,5 % |
| Viento por planta | igual | +0,5 % |
| Axil de los pilares en la base | +0,3 a +2,3 % | +3 a +6 %; P4, P8 y P12, −3 a −6 % |
| Flecha de la losa (3 128 nudos) | 0,957 a 0,976 de CYPECAD | — |
| Pilares, momentos del sismo de su dirección | −3 % | −0,1 % |
| Pilares, momentos del viento | −3 a −4 % | diferencia mediana del 1–2 % |
| Segundo orden con viento (γz máximo) | 1,018 frente a 1,019; 1,038 frente a 1,038 con m = 2 | 1,036/1,055 frente a 1,033/1,052 |

En el 01, el momento de vuelco y los M_Pδ del viento coinciden hasta la última cifra del listado (±1): **SO6 queda contrastada con el viento.** El peso propio sale un 2–3 % mayor: CYPECAD usa 24,525 kN/m³ y no cuenta la losa sobre los pilares.

### Lo que no cuadra, con su causa

**SM-1 está corregida desde el mismo día** (`comprobaciones.md` §8.53); lo que sigue es lo que se midió antes.

- **SM-1, los pilares con sismo salen mucho más aprovechados aquí.** Con el armado de CYPECAD puesto en el 02A, P5 en la cubierta da 1,32 y CYPECAD, 0,73. **Las demandas son parecidas; cambia la comprobación de la sección.** Con una sección de fibras propia (`out_seccion.txt`):
  - los esfuerzos de CYPECAD dan su aprovechamiento con γc = 1,3 y γs = 1,0 en tres casos de cinco (71,2 por 72,7; 69,7 por 70,8; 74,2 por 75,7) y no con 1,5 y 1,15 (80 a 85). En los otros dos queda un 7–8 % por debajo. Su listado dice «γs, 1,00 a 1,15»;
  - nuestros esfuerzos, en la misma sección y con 1,5 y 1,15, dan 0,76, no 1,32. La diferencia es la fórmula (MEdy/MRdy)ᵃ + (MEdz/MRdz)ᵃ del CE A19 §5.8.9(4), con a = 1 para axiles bajos, más las excentricidades del módulo, que la sección de fibras no lleva.

  Es del lado seguro, pero en el 02A nos hace armar de más: P5 en la primera planta, 49,1 cm² frente a 17,1.
- **SM-2, CYPECAD combina los modos con |xᵢ·xⱼ|.** Los 32 cortantes de pilar mirados salen con la CQC en valor absoluto y no con la de signo. Por eso sus esfuerzos «de la otra dirección» son grandes y los nuestros, casi nulos (en el 01, −98 %). Lo nuestro es la CQC de la norma; lo suyo, más conservador.
- **SM-3, el segundo orden con sismo:** nuestro coeficiente es el doble. CYPECAD no multiplica los desplazamientos por μ, **al revés de lo anotado en SO-d.** Lo nuestro sigue el art. 3.8 de la NCSE-02 y queda del lado seguro: en el 02B, γz de 1,048 y 1,072.
- **SM-4, las vigas planas del 01 llevan menos cortante junto al pilar** (mediana de −38 %; P4, 40 kN frente a 115). Aquí la losa pasa esa carga directa al pilar: menos cortante en la viga y más punzonamiento. El M− coincide (−0,5 %) y el M+ sale un 13,6 % menor. **Sin resolver:** en la viga queda del lado inseguro frente a CYPECAD.
- **SM-5, las vigas del 02:** cortantes iguales (−0,1 %), M− de +7 % y M+ de −13 % en persistentes. Cuadra con una redistribución de momentos en CYPECAD, pero el «Listado de coeficientes» no la dice. **Sin confirmar.**
- **SM-6, el pilar central del 01** toma más de lo horizontal (hasta un +46 % en F2 y F3; con el viento son 3,6 kN·m) y los de borde, menos. Es lo ya visto en `viento-sismo.md` §14.2, la huella rígida.

### El armado, propuesto por `fem armar`

- **01A:** cumplen los 27 tramos de pilar, los 24 vanos, los 15 punzonamientos (8, con armadura) y las 9 zapatas. L-F1 no: el cortante junto a los pilares de borde. Los pilares llevan 0,80 veces el acero de CYPECAD (sin sismo), y las zapatas miden de 5 a 10 cm menos de lado, con 40 cm de canto por 30 en las de esquina.
- **02A:** cumplen los 60 tramos, los 85 vanos, las 12 zapatas y las 3 centradoras. Los pilares llevaban 1,30 veces el acero de los de CYPECAD, por SM-1; corregida, 0,87.
- **Sin comparar:** el armado de las vigas, el punzonamiento y las parrillas, barra a barra.

## Las cubiertas de madera de CYPE 3D (2026-12-22)

En la misma entrega hay seis cubiertas de barras de GL24h: parhilera, parhilera con tirante, con tirante y cuadral, par y nudillo, par y nudillo ochavado, y pendolón (ésta sin calcular). La 03, la 04 y la 05 traen el listado en texto; la 01 y la 02, sólo en PDF (unas 2 500 páginas cada una).

**El análisis coincide.** `validacion/sombra/madera/` monta las tres en el motor (748 barras) y las compara barra a barra, en sus tres estaciones: axiles a ≤ 0,03 kN, momentos a ≤ 0,05 kN·m y desplazamientos a ≤ 0,05 mm (`out_madera.txt`). Es el redondeo del listado. **Con una reserva:** los extremos articulados se leen de los resultados y, en la 03 y la 05, las cargas salen de las diferencias de N, Vy y Vz entre estaciones, porque falta su listado. En la 04 las cargas son las del listado.

**Para qué sirven:** de oráculo para un módulo de madera (CTE DB SE-M), que no existe. Traen el desglose de cada comprobación con su kmod, su kc y su γM.

**Lo que hay que arreglar en ellas antes de usarlas para eso:**

- ninguna lleva viento, que en una cubierta ligera suele mandar;
- no tienen límites de flecha ni resistencia al fuego;
- en la 04, casi todos los apoyos deslizan en su plano (primer modo de 4,58 s y 101 mm con el sismo) y tres pares de 200 × 140 no cumplen;
- en todas, el nudo N4 está a x = 5,031 y no a 5,061.
