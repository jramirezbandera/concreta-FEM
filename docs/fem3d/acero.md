# Fase AE: el acero (catálogo completo y comprobaciones)

2026-12-05. A petición del usuario: el acero era lo que más hecho estaba (el material, los perfiles
IPE, HEA, HEB e IPN, la sección `I` barrida en el 3D y las barras entre niveles), pero las piezas de
acero salían «sin armado» en Comprobación. Esta fase trae el resto del catálogo de Concreta con su
sólido y comprueba pilares, vigas y barras de acero con los módulos de Concreta.

**Las decisiones AE-a…AE-l, de Claude, las confirmó el usuario el 2026-12-05** (§2), con un apunte:
queda por desarrollar la traslacionalidad (§5). Las dos que el usuario pidió decidir eran AE-a (las
longitudes de pandeo) y AE-b/AE-c (el vuelco).

## 1. Lo que hay

### 1.1. El catálogo

- **241 perfiles:** IPE (18), HEA (24), HEB (24), IPN (21), UPN (16), el cajón de dos UPN (16), tubos
  cuadrados SHS (31), rectangulares RHS (27) y circulares CHS (19), y angulares de lados iguales L (45).
- `src/secciones/perfilesOtros.ts` lo escribe `scripts/generar-perfiles.ts` desde las copias de
  Concreta (`steelProfiles.ts`, `angleProfiles.ts` y `lib/sections/`), con `--verificar`; no se edita a
  mano. Así el motor tiene el catálogo sin importar nada de las copias. Los tubos llevan las
  propiedades de sus adaptadores; los angulares, el It de la pared delgada, (2b − t)·t³/3.
- `src/secciones/catalogoAcero.ts`: las diez series juntas, con sus ids (`HEB200`, `SHS100x5`,
  `RHS200x100x6`, `CHS139.7x5`, `2UPN200`, `L80x8`) y sus nombres («SHS 100×5», «CHS Ø139,7×5»).
- **En el modelo físico,** una forma de sección nueva: `{ forma: "perfil", serie, perfil }`, con
  `serie` `"UPN" | "2UPN" | "SHS" | "RHS" | "CHS" | "L"` y los mismos ocho valores que la `I` (A, Iy,
  Iz, It en cm² y cm⁴; h, b, tf, tw en mm; en un tubo, tf = tw = t; en el circular, h = b = D). La
  `I` no cambia: los proyectos de antes dan los mismos bits.
- **Barra del motor:** `perfilSerie` (`src/secciones/seccion3D.ts`), con las áreas de cortante de
  cada forma.
- **Sólido, alzado y planta:** `formaSeccion` da el contorno de cada serie y, en los tubos y el
  cajón, su hueco; el barrido lo deja hueco. El área dibujada es la del perfil (la pared se ajusta) y
  el volumen del sólido, A·L.
- **Editor y app:** el gestor de secciones ofrece las diez series en «Perfil de catálogo», con su
  dibujo.

### 1.2. Las comprobaciones

Los módulos de Concreta, copiados sin tocar por `scripts/copiar-concreta.ts` (commit `6fdc7e7`):
`steelBeams.ts`, `steelColumns.ts`, `steelColumnBC.ts`, `lib/sections/` y `angleProfiles.ts`, con sus
pruebas, que pasan aquí. El script acepta ya importaciones de carpeta (`'../sections'` →
`'../sections/index.ts'`) y la sustitución de `frame-core/sections.ts` gana `GAMMA_STEEL`.

- **Pilares** (`comprobar/pilaresAcero.ts`): cada tramo, en cabeza, centro y pie, con todas las
  combinaciones de ELU (las de `demandasPilar`), con `calcSteelColumn`: clase, resistencia de la
  sección, pandeo por flexión en los dos planos, vuelco e interacción (método 2), y la esbeltez.
- **Vigas** (`comprobar/vigasAcero.ts`, `demandas/vigasAcero.ts`): cada vano, con `calcSteelBeam`
  para la sección (flexión, cortante y su interacción) y, propio, lo que el módulo sólo sabe hacer
  para una viga de un vano con carga uniforme: el vuelco ala por ala y tramo por tramo (AE-b, AE-c), la
  flecha de la deformada del modelo (AE-f) y, donde cuentan, el axil y la flexión y el cortante
  laterales con el módulo de pilares.
- **Barras** (`barras.ts`): como un pilar entre sus nudos; un UPN solo y un angular, sólo a tracción
  (AE-h).
- **Filas propias** (`acero/perfil.ts`): tracción (§6.2.3), flexotracción lineal (§6.2.1(7)), cortante
  en los dos planos (§6.2.6) y torsión uniforme (§6.2.7).
- **Lo que no se comprueba queda pendiente y la pieza no cumple, nunca «cumple»:** clase 4, un
  perfil con los valores cambiados a mano, un acero que no es S275 ni S355, cortante mayor que la
  mitad del plástico con flexión, y β = 1 donde no vale (AE-a).
- **Los datos** van en `armado.acero.<id de la pieza>` = `{ betaY?, betaZ?, lcrSup?, lcrInf? }`, fuera
  de la huella (cambiarlos no recalcula), validados, y siguen a su pieza al renombrarla o borrarla.
- **CLI:** `fem comprobar` da las piezas de acero con `origen: "acero"` en `pilares` y `vigas`, y las
  `barras` (`--tipo barras`). `fem armar` no propone nada para el acero.
- **`fem perfil <perfil | serie> [--material S275]`** (también en el MCP): un perfil del catálogo como
  sección del modelo, para que el agente no saque sus valores de memoria; lo que no está en el
  catálogo es un error. La skill lleva el acero: los perfiles, lo que se comprueba y `armado.acero`.
- **App:** en Comprobación, los pilares y las vigas de acero con su perfil («HEB 400 · S275») en la
  tabla, en la planta y en la ficha; las barras, como filas de la pestaña de vigas; en el banco, en
  lugar del armado, «Arriostramientos y pandeo» (`FormAcero.tsx`); las vigas, con las envolventes de su
  pórtico. No se propone ningún perfil.

## 2. Decisiones (de Claude, confirmadas por el usuario el 2026-12-05)

- **AE-a, las longitudes de pandeo: β = 1 automático, y lo escrito manda.** Lk = β·L, con L la
  longitud del sistema (el tramo de pilar de cota a cota, la barra entre nudos, el vano de la viga). El
  β es 1 en los dos planos porque los esfuerzos llevan ya el segundo orden global (γz, fase SO) y la
  imperfección global (IG): es el método del CE Anejo 22 §5.2.2(3)b, comprobar cada pieza con la
  longitud entre nudos. `betaY` y `betaZ` escritos lo cambian (una ménsula, 2; un pilar arriostrado a
  media altura en un plano, 0,5). **No se calcula ningún β según el γz:** si el segundo orden está
  desactivado y la estructura es traslacional, un β que no esté escrito queda pendiente, como en los
  pilares de hormigón. **Por desarrollar: la traslacionalidad (§5).**
- **AE-b, los arriostramientos frente al vuelco.** `lcrSup` (ala superior) vale 0 (arriostrada en
  continuo) si el vano tiene un forjado encima (una losa o un paño a 10 cm de su eje a un lado o a
  otro, mirado a ¼, ½ y ¾ del vano) y, si no, la luz; `lcrInf` (ala inferior), la luz. Escritos,
  mandan (correas cada 2 m: `lcrSup: 2`). Las vigas que acometen a media luz no cuentan solas: hay
  que escribirlo.
- **AE-c, el C1 de la ley real.** En cada tramo entre arriostramientos y en cada combinación, de los
  momentos del modelo en sus cuartos, con la fórmula cerrada de Serna et al. (2006):
  C1 = √(35·M²máx / (M²máx + 9·M₂² + 16·M₃² + 9·M₄²)), entre 1 y 2,5. Se mira ala por ala, con el mayor
  momento que comprime cada una. Donde un ala está traccionada, sus momentos cuentan como cero sólo
  si la otra ala está arriostrada en continuo; con las dos libres, la ley entera. Frente a las tablas
  (ENV 1993-1-1 F.1.1 y F.1.2, CTE DB SE-A 6.7): de +0,5 % a −8 %, del lado seguro.
- **AE-d, la altura de la carga.** En el ala superior sin arriostrar, la carga se supone aplicada en
  ella (zg = h/2 con C2 = 0,454: desestabiliza); en la inferior, no.
- **AE-e, los tubos del catálogo son conformados en frío** (EN 10219): pandean con la curva c.
- **AE-f, la flecha,** de la deformada elástica del modelo: la total, con la combinación casi
  permanente, a L/300; la activa (la característica menos la del peso propio), a
  L/`obra.armado.flechaActiva` (400). En un voladizo, respecto a su apoyo y con el doble del vuelo.
- **AE-g, el grado del acero se lee del id del material** («S275», «S 355 JR»). Sólo S275 y S355, los
  de los módulos; con otro, pendiente. Queda por decidir si el material lleva un campo propio.
- **AE-h, un UPN solo y un angular sólo se comprueban a tracción,** con la sección bruta
  (Nt,Rd = A·fy/γM0), y sólo en barras. Con una compresión de más del 1 % de Nt,Rd (si la barra no es
  «sólo tracción») o una flexión de más de 1,5 veces la de su peso propio biapoyada, pendiente. La
  sección neta y la excentricidad de la unión son de la unión, que no se comprueba.
- **AE-i, la esbeltez límite** del módulo de pilares (filas `sy`, `sz`) se aplica a pilares y barras,
  no a las vigas: con un 1 % de axil hacía fallar a una viga de cubierta.
- **AE-j, no se propone ningún perfil.** El perfil es del modelo (cambia la rigidez y el cálculo):
  quien lo cambia es el ingeniero, y vuelve a calcular.
- **AE-k, las barras, en la pestaña de las vigas** de Comprobación (clave `<id>/0`), sin pórtico.
- **AE-l, las uniones no se comprueban.**

## 3. Validación

- **Oráculo independiente** (`validacion/ae/oraculo_acero.py`, `acero.test.ts`): propiedades copiadas
  a mano del catálogo de ArcelorMittal (IPE 300, IPE 500, HEB 200, HEA 240) y las fórmulas del
  Eurocódigo 3 escritas aparte. Cinco pilares, tres tirantes, cinco vigas y siete leyes de C1:
  NRd y My,Rd a ≤ 0,5 %, Mz,Rd a ≤ 1,5 %, Nb,Rd a ≤ 1 %, Mcr a ≤ 2 %, χLT a ≤ 1,5 %, la interacción a
  ≤ 2 % y la torsión a ≤ 5 % y del lado seguro.
- **Identidad:** cada fila del módulo es la de `calcSteelColumn` o `calcSteelBeam` llamados a mano con
  la misma entrada.
- **El catálogo** (`catalogoAcero.test.ts`): la geometría de cada perfil, el fichero generado es el
  que sale de las copias, el área del contorno dibujado es A (con su hueco) y el volumen barrido, A·L.
- **En un edificio** (`validacion/ae/modelos.ts`, `aceroProyecto.test.ts`): dos plantas con pilares
  HEB 200, vigas IPE con y sin forjado, y arriostramientos de angular, tubo cuadrado, tubo circular y
  cajón de UPN. El peso propio es γ·A·L exacto (286,6119 kN); toda pieza sale con `origen: "acero"`;
  AE-b con y sin forjado; lo escrito manda; con la cubierta ×3 nada mejora; con S355, las resistencias
  en la razón 355/275.
- **Referencia congelada** (`congelado-ae.test.ts`): cuatro variantes del edificio.
- **Las pruebas de Concreta** de los módulos copiados pasan aquí sin cambios.
- **El ejemplo de acero de la app** (1-022, siete plantas), con perfiles del catálogo: 42 de 42 tramos
  de pilar (0,64 como mucho), 49 de 49 vanos (0,57) y 14 de 14 diagonales (0,69) cumplen, en la CLI y
  en la app.
- **En el navegador:** el gestor con las diez series, el sólido con los tubos huecos, y Comprobación
  de pilares, vigas y barras con su ficha, sin errores en la consola.

## 4. Hallazgos

- **AE-1.** El Wpl,z de los módulos se separa hasta un 1,05 % del de ArcelorMittal, y su It queda por
  debajo (A2-44): la torsión sale un 1,3 % conservadora.
- **AE-2.** El C1 de la biempotrada con carga uniforme de la tabla F.1.2 de la ENV (1,285) es la mitad
  del de Serna (2,578): está referido a otro momento. El oráculo lleva el de Serna.
- **AE-3.** El módulo de pilares usa Cm = 1 y, para el vuelco entre plantas, C1 = 1 (momento
  uniforme) con el caso general de χLT: del lado seguro.
- **AE-4.** La torsión de las barras es sólo la de Saint-Venant: el alabeo de los perfiles abiertos no
  está en el modelo.
- **AE-5.** El It de los tubos del adaptador se separa hasta un +4 % del de Bredt de pared delgada.
- **AE-6.** El ejemplo 1-022 tenía perfiles W americanos como secciones generales: no se podían
  comprobar. Ahora lleva HEB 400–550, IPE 500–600 y diagonales CHS Ø244,5×8 (con Ø168,3×8, las ocho
  de abajo no cumplían: interacción hasta 1,61).
- **AE-7.** La esbeltez límite hacía fallar a un tubo de arriostramiento de cubierta CHS 88,9×4 de
  7,8 m (λ̄ = 3): es un fallo de verdad, y el edificio de prueba lleva CHS 139,7×5.

## 5. Pendiente

- **La traslacionalidad (apunte del usuario al confirmar las decisiones, 2026-12-05): por
  desarrollar.** Hoy β = 1 entre nudos vale porque los esfuerzos llevan el segundo orden global y la
  imperfección (AE-a); sin el segundo orden y con la estructura traslacional, la pieza queda
  pendiente hasta que se escriba su β. Falta que el programa dé el β de cada pieza según la
  estructura sea traslacional o no en cada dirección (lo que el usuario planteó como «automático
  según el γz»). El alcance y el método se deciden al empezar.
- El informe de `fem revisar` sólo lleva las comprobaciones si el proyecto tiene armado escrito
  (`conArmadoComprobable`): una obra sólo de acero no las lleva todavía.
- En la planta y el alzado de Comprobación, las barras no se colorean por su aprovechamiento.
- Las uniones, los perfiles armados, la clase 4, los aceros que no son S275 o S355 y el pandeo de
  angulares y UPN.
- La sombra con CYPECAD de una estructura de acero.
