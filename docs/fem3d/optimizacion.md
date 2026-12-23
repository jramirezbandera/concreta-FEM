# Optimización de los tiempos (fase OP, 2026-12-23)

A petición del usuario: «sobre todo la parte de las comprobaciones tarda muchísimo tiempo en construirse».

**La regla:** ni un resultado cambia. Cada recorte hace las mismas cuentas que antes o demuestra, con una cota
rigurosa, que las que no hace no pueden mandar. Se comprueba de tres maneras:

- la huella (sha256) de cada contestación del worker en seis modelos, antes y después (`validacion/co6/tiempos.ts`);
- pruebas bit a bit de cada pieza cambiada frente a la versión lenta, con miles de entradas al azar;
- las referencias congeladas, que no cambian, y la batería: 6 243 pruebas del motor, el compilador, las
  comprobaciones, el worker y el agente.

Los seis modelos: la retícula con núcleo, las viviendas pareadas, la vivienda, el pórtico de acero, el muestrario y
el edificio de 7 plantas. Los bancos de Chrome no se han pasado.

## 1. Dónde se iba el tiempo

Proponer y comprobar el armado de toda la obra, sin abrir ni calcular (Node, el motor de Chrome). El antes y el
ahora de cada modelo se midieron a la vez, así que la carga de la máquina, que era mucha, es la misma para los dos:
valen las proporciones, no los segundos.

| Modelo | Antes | Ahora | |
|---|---:|---:|---:|
| Retícula con núcleo | 85,7 s | 28,8 s | −66 % |
| Viviendas pareadas | 118,3 s | 62,1 s | −48 % |
| Vivienda | 46,6 s | 24,6 s | −47 % |

En una pasada con la máquina más tranquila, el núcleo pasó de 36,4 a 8,3 s.

Por tipo, en el edificio de 7 plantas con sismo (y los muros, en las viviendas pareadas):

| | Antes | Ahora | Cómo se midió |
|---|---:|---:|---|
| Muros (y en el muestrario) | 36,8 y 60,1 s | 7,7 y 10,2 s | a la vez |
| Zapatas | 94 s | 26–46 s | pasadas distintas, con más carga ahora |
| Pilares | 120 s | 44–53 s | pasadas distintas, con más carga ahora |
| Vigas (12 y 24 vigas) | 28,4 y 16,0 s | 21,5 y 11,8 s | a la vez |
| Una losa | 24,7 s | 22,4 s | a la vez |

**Las losas y las vigas del edificio grande son lo que menos baja,** y ahora son casi todo lo que tarda. Abrir y
calcular tardan lo mismo que antes.

## 2. Lo que se ha hecho

### 2.1 La sección de hormigón en N y M (`src/comprobaciones/seccionNM.ts`)

Pilares, muros, losas con axil y vigas con axil piden lo mismo miles de veces: el momento que resiste una
sección con un axil dado. El módulo de Concreta busca la fibra neutra por bisección, 80 pasos con 200 tiras de
hormigón cada uno.

- **`equilibrio(N)`** da el mismo x, bit a bit, sin evaluar los pasos cuyo signo ya se sabe: el axil crece con
  la profundidad de la fibra neutra, así que dos puntos calculados deciden todos los de fuera. Quedan unas 10
  evaluaciones de las 80.
- **`momentoMinimo(N)`** da una cota inferior del momento resistente. En los muros y las losas, un par (M, N)
  que con esa cota no llega al aprovechamiento del peor ya visto se descarta sin resolver la sección.

### 2.2 Las zapatas (parches de la copia de Concreta)

- El punzonamiento prueba 80 perímetros e integraba las presiones en todos. Ahora una cota del esfuerzo de cada
  uno dice cuáles pueden mandar, y sólo se integran ésos.
- El momento de la cara superior se integraba aunque la zapata no despegara (es 0).
- Con `soloTerreno`, la búsqueda de las medidas no calcula el punzonamiento ni la armadura superior, que no usa.

Los parches están en `scripts/parches-concreta/`, listados en el manifiesto; deshaciéndolos sale el original.

### 2.3 Las zapatas corridas

- El área equivalente de una esquina o una junta se calcula sin crear polígonos.
- **`AreasEquivalentes`:** al mover la carga una distancia δ, el área no baja más de 2·δ por medio perímetro.
  Con eso se descartan sin calcularlas unas 19 de cada 20 cargas (de 440 000 áreas en el núcleo, 26 000).
- Lo que el terreno da con cada vuelo y cada canto se guarda entre la búsqueda de los vuelos iguales y la de la
  puntera distinta del talón.

### 2.4 Las vigas

- Los apoyos, los vanos y los tramos de una viga no dependen de la combinación: se hacían en cada una.
- Cada diagrama se lee entero una vez por combinación (`leerDiagrama`), en vez de punto a punto y zona a zona.
- Al sumar los diagramas de los casos se saltan los coeficientes nulos (un axil sin cargas es de grado 0, no 5).
- Para la flecha se combina sólo el desplazamiento vertical, no los seis.

### 2.5 Las losas

- En los cortes por campos, las funciones de forma y el sitio de cada valor se buscan una vez por punto, no una
  por punto y caso (38 casos en el edificio con sismo).
- En los cortes por fuerzas nodales, sin crear vectores por nudo y caso.

## 3. Lo que queda

- **Lo que se repite ya es poco:** en el edificio de 7 plantas el tiempo está repartido entre las combinaciones
  (128 en ELU), los 21 modos del sismo y los cortes de las franjas.
- **Abrir y calcular** no tienen un punto caliente: en el edificio, compilar es sobre todo la malla, y calcular, el
  solver, los residuos y la recuperación de esfuerzos. Recortarlos es tocar el motor pieza a pieza por poco.
- **La palanca grande es usar varios núcleos** (§4).

## 4. Pendiente: proponer el armado con varios workers

El usuario lo dejó pendiente de hacer el 2026-12-23. Lo primero, medir lo que gana y la memoria que pide en el
edificio de 7 plantas.

Las piezas se comprueban por separado, así que se pueden repartir. Hoy todo va en un solo hilo.

- **Lo que se gana:** con 4 workers, los pilares, las vigas y las losas podrían tardar entre un tercio y la mitad (estimado, sin medir).
- **Lo que cuesta:** cada worker necesita su copia de los resultados (unos 320 MiB en el edificio de 7 plantas
  con sismo) y rehacer sus tablas. En GitHub Pages no hay memoria compartida entre workers.
- **Dónde:** sólo en sobremesa, con el número de workers según la memoria y el tamaño del modelo; en un móvil,
  como ahora.
- **Lo que no cambia:** los resultados, que son función de las demandas de cada pieza.
