# El armado en 3D

Pedido por el usuario el 2026-12-24: ver las barras en 3D, también para saber si caben en los nudos. Esto
hace lo primero; la revisión de los nudos, en `nudos.md`.

## 1. Qué se ve

En Comprobación, con «Dibujo: Armado» y una vista 3D:

- **«En 3D: Esta pestaña | Toda la obra».** Las barras de las piezas de la pestaña (pilares, vigas, muros o
  cimentación), o las de todo a la vez, dentro del hormigón translúcido.
- Cada barra va con su diámetro y en su sitio. Los colores: longitudinal de pilar en verde, inferior o
  vertical en azul, superior u horizontal en rojo, cercos en gris, refuerzo en turquesa, esperas en ocre y
  las piezas de esquina de los muros en morado.
- Un clic en una barra elige su pieza (o el refuerzo, en una losa) y abre su armado. La cámara no se mueve.
- Valen los filtros de la vista: aislar, ocultar, plantas y la caja de sección.
- **Losas y Punzonamiento, igual** (2026-12-25, de la prueba de uso; antes iban con líneas sobre el modelo en
  alámbrico). En Losas, la base, los refuerzos y los cercos, con «Se ve», «Base» y «Retícula»; la base, en el 3D,
  viene puesta, y en la planta no, porque taparía los refuerzos. En Punzonamiento, la superficie crítica de cada
  unión, a 2·d y en todo el canto de la losa, del color de su aprovechamiento, y las ramas de sus cercos.
- En un forjado inclinado, todo va en su plano. El perímetro crítico salía horizontal, a la cota de la planta.
- «Aprovechamiento» deja el 3D por colores de antes.

## 2. De dónde sale

**No calcula ni decide nada:** cada barra sale del mismo despiece que los planos.

| Pieza | Despiece | Barras (`src/visor/armaduras/`) |
|---|---|---|
| Pilares | `pilaresDespiezados` | `pilares.ts` |
| Vigas y vigas de cimentación | `numerarPorticos`, `vigasCimentacionPlano` | `vigas.ts` |
| Muros | `despieceMuro` | `muros.ts` |
| Zapatas y corridas | `zapatasPlano`, `despieceCorrida` | `cimentacion.ts` |
| Losas | `losasDespiezadas`, la armadura base (en un reticular, también la parrilla de los ábacos) y los cercos donde los pone la planta | `losas.ts` |
| Punzonamiento | la ficha de cada unión (pedido `punzonamiento-3d`) | `../punzonamiento3d.ts` |

`armaduras3D` (`src/visor/armaduras3d.ts`) las junta en búferes para la GPU: el pedido `armaduras-3d` del
worker, que lleva el armado y la obra, así que sigue a lo que se edita. Si a una barra le falta un dato para
colocarla, se añade en su despiece, no aquí. `app/src/vistas/armaduras.ts` las pinta: un tubo por tramo
recto, de un píxel como mínimo de lejos.

## 3. Lo que el dibujo pone de su parte

El despiece dice cuántas barras hay, su largo y su forma, pero no siempre el milímetro. En esos casos:

- las barras de un pilar que siguen a la planta de encima se meten hacia dentro en el canto del forjado, para
  solaparse junto a las de arriba;
- la patilla de una barra que acaba va hacia dentro del pilar o, si ahí se sale, hacia donde haya forjado;
- dos barras que se solapan en el mismo sitio van una junto a otra;
- las barras de pie junto a una jamba, a su recubrimiento.

**No se dibuja, y la leyenda lo dice:** los cercos del nudo de los pilares, los encepados y, fuera de su
pestaña, la armadura de punzonamiento. Con más de 1 500 cercos en una zona de losa, uno de cada pocos. Donde se cruzan dos vigas, sus barras salen a la misma altura: el
proyecto no dice cuál pasa por debajo.

## 4. Validación

- `src/visor/armaduras3d.test.ts`, en cinco ejemplos con todo armado: los metros de cada diámetro son los del
  despiece (al 0,5 %; las parrillas de cimentación, al 3 %), están todos los cercos, y las barras (hasta 1 500
  por tipo de pieza) quedan dentro del hormigón del sólido. Se salen, y se sabe por qué: las de un pilar que
  acaban en una planta que no lo toca y las esquinas de tres vigas que acaban en el eje de la punta de un muro.
- `src/visor/punzonamiento3d.test.ts` (una cubierta a dos aguas, también girada: cada punto en el plano de su
  faldón, y las ramas dentro del canto) y `armadoBase.test.ts` (los cercos de las losas, uno a uno).
- En la app: el núcleo, las viviendas y el edificio de 7 plantas armado entero (121 086 barras, 357 727
  tramos): 0,35 s en Node para prepararlo y 30 fotogramas por segundo al acercarse.

**Encontrado al dibujarlas:**

- **A3D-1, corregido:** la longitudinal de una zapata corrida con un vuelo mayor que otro se despiezaba en las
  esquinas con el mayor de los dos y se salía del hormigón. Ahora llega a la cara de fuera (`sigueCorrida`).
  Cambia su largo en el cuadro y en los planos; no, las comprobaciones.
- **A3D-2, abierto:** la patilla de una barra superior gruesa puede no caber en el canto de una viga plana (Ø16
  en 35 cm: 0,35 m). Es del despiece de las vigas. Se dibuja como sale y la leyenda dice en qué vigas.

## 5. Queda

- La revisión de los nudos, hecha el mismo día para pilares y vigas (`nudos.md`); falta con los muros.
- Los cercos del nudo y los encepados en el espacio, y la armadura de punzonamiento con «Toda la obra».
