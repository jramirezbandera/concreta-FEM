# Los nudos: si las barras caben

Pedido por el usuario el 2026-12-24, tras el armado en 3D (`armado-3d.md`): ver si hay conflicto en los
nudos. El cálculo, las comprobaciones y lo que se propone no cambian.

## 1. Qué se pregunta

**Si hay alguna colocación en que quepan**, no si las barras se tocan donde las pone el despiece. El
despiece reparte cada viga por igual entre sus cercos, y así casi todos los nudos tendrían una barra
encima de otra que en obra se aparta dos centímetros. Un aviso así no serviría de nada.

Un nudo es un pilar en una planta con alguna viga de hormigón que se apoya en él.

## 2. Las reglas (`src/comprobaciones/nudos.ts`, puro)

- **De lado.** Cada barra se puede mover dentro de los cercos de su viga.
  - Con una vertical del pilar, o con la patilla de otra viga, se puede tocar: 3 mm de holgura por las
    corrugas (`HOLGURA_CRUCE`).
  - Entre paralelas, la separación libre de las tablas de armado: 25 mm o su diámetro (CE Anejo 19 §8.2(2)).
  - Dos que se empalman en el nudo, una de cada lado, van en contacto: juntas o, si no caben, una encima
    de otra. Se tiene por empalme lo que se solapa menos de 2,5 m.
- **En altura.** Dos vigas a la misma cota no pueden llevar sus barras en la misma capa: una pasa por
  dentro y su armadura entra lo que mide la de fuera. Se prueban todos los órdenes, arriba y abajo por
  separado, y gana el que cabe y deja menos justa a la viga que pierde canto.
  - Con una viga inclinada, la distancia tiene que bastar en la barra más apartada del cruce.
- **Lo que pierde la de dentro.** Su aprovechamiento a flexión en ese apoyo, por MRd(h) / MRd(h − lo que
  baja), con la sección y el módulo de la comprobación de vigas.
- Mover una barra mueve su patilla, que cruza la otra cara: las dos caras se repasan hasta que nada se
  mueve (cinco veces como mucho).

Tres estados: **caben**; **falla la viga** (caben, pero la que pasa por dentro cumplía y deja de cumplir) y
**no caben** (y cuántas sí).

**No se mira:** los cercos dentro del nudo, la patilla con que acaban las barras del pilar en la cubierta
(se gira en obra), las vigas que se apoyan en muros o en otras vigas, las losas, el punzonamiento y la
cimentación. Tampoco la biela del nudo, que sigue sin comprobarse.

## 3. De dónde salen las barras

De las del armado en 3D: `src/visor/armaduras/nudos.ts` toma de cada pilar sus verticales a la altura de
cada capa y de cada pórtico las longitudinales que entran en el apoyo. `conNudos` las devuelve
colocadas: rectas dentro del nudo y con una transición de 6 de largo por 1 de lado.

## 4. En la app

En Comprobación, con Pilares o Vigas, la pestaña **Nudos** del panel de abajo: la tabla con lo que falla
delante, y del elegido, sus dos caras desde arriba y qué hay que hacer. «Ver en 3D» (o doble clic) recorta
el nudo con la caja de sección. Con la pestaña abierta, el 3D lleva las barras colocadas, y las que no
caben, en fucsia.

Pedidos del worker: `nudos` y `armaduras-3d` con `nudos`. Son tareas, porque necesitan las vigas
comprobadas.

## 5. Comprobado

- El buscador, a mano, con 400 casos al azar y por fuerza bruta: lo que dice que no cabe, no cabe.
- **Una comprobación aparte:** en tres ejemplos, la distancia entre las barras ya colocadas de cada nudo,
  medida sin las cuentas del programa. Encontró tres fallos míos, corregidos: las vigas inclinadas a una
  sola altura, las patillas en su sitio de antes y las verticales que acaban a media pendiente.

**Mirado en la app** (muestrario y edificio de 7 plantas) y contado en Node:

| Obra | Nudos | Caben | Falla la viga | No caben |
|---|---|---|---|---|
| Núcleo | 12 | 12 | 0 | 0 |
| Viviendas pareadas | 27 | 27 | 0 | 0 |
| Muestrario | 24 | 21 | 1 | 2 |
| Edificio de 7 plantas, con un armado de prueba | 560 | 519 | 1 | 40 |

- En el muestrario, los dos que no caben son vigas de 30 con 5 Ø16 arriba y una barra del pilar en medio.
- Revisar los 560 nudos cuesta 0,2 s; lo que tarda en un edificio grande es comprobar antes sus vigas.
- La obra real del cine no tiene ningún nudo que revisar: sus vigas son de acero.

## 6. Sólo avisa (ND-d, decidida por el usuario el 2026-12-24)

Un nudo en que no caben es **un aviso que no bloquea**: no cambia el «cumple» de ninguna pieza ni lo que se
propone. Hay más de una salida (otras barras, una segunda capa, agrupar, más ancho) y la elige la persona.

- Sale en «Avisos» de Pilares y de Vigas, sin abrir la pestaña de los nudos.
- El nudo dice las salidas y, para la segunda capa, cómo queda la flexión de la viga: el centro de gravedad
  de sus barras baja lo que mide la capa por la parte que va en ella.
- **La segunda capa y los grupos no se pueden escribir en el armado:** la comprobación y los planos
  siguen con todas en una capa.
- **«Ya resuelto»** (pedido por el usuario el mismo día): quita el aviso de ese nudo. Se guarda en
  `armado.nudosResueltos.<pilar>.<planta>`, fuera de la huella, con las barras que tenía el nudo; si después
  cambian (o la flexión de la viga que falla), vuelve a avisar y lo dice. Es del ingeniero: no lo pone
  «Proponer» ni el agente.

## 7. Por confirmar por el usuario

- **ND-a:** la pregunta es si hay alguna colocación, no si se tocan donde las pone el despiece.
- **ND-b:** los 3 mm al cruzar y los 25 mm (o el diámetro) entre paralelas. No se cuenta el tamaño del árido.
- **ND-c:** los empalmes, en contacto o uno encima de otro.

## 8. Queda

- Los planos con el orden de las capas.
- Las vigas en muros y en otras vigas, y los cercos del nudo.
