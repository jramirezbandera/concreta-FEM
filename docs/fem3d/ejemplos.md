# Los ejemplos de la app

Rehechos el 2026-12-25 a petición del usuario: los de antes se habían ido haciendo con cada versión y parecían casos de estudio. Ahora son ocho obras enteras que entre todas usan cada herramienta. Sirven para ver cómo se mete cada cosa y para probar el programa.

## 1. Las obras

| Obra | Dónde | Lo que enseña |
|---|---|---|
| `casa` | Antequera | Entre medianeras: viguetas de hormigón, pilares con la cara fija, zapatas de medianera y de esquina con centradoras, escalera de ida y vuelta, casetón |
| `vivienda` | Alhaurín el Grande | La real: reticulares a dos alturas y pérgola |
| `pareadas` | Ronda | Muro de sótano con su empuje, losa de cimentación, maciza y reticular, desnivel, cubierta inclinada, escaleras rectas |
| `pueblo` | Sigüenza | Muros de carga de ladrillo, viguetas metálicas, zapatas corridas de medianera. Sin sismo |
| `madera` | Burgos | Viguetas, cubierta de barras a dos aguas, porche abierto, faldones y fachadas, R 30. Sin sismo |
| `nave` | Alcalá de Guadaíra | Pórticos de acero, correas, cruces, fachadas con portón, chapa colaborante, escalera metálica, R 60 |
| `cultural` | Lucena | Graderío inclinado con sus vigas y sus pilares, fachada en ángulo, vigas peraltadas de 12 m, escalera en C, micropilotes |
| `edificio` | Córdoba | El grande, para medir tiempos (unos 110 000 nudos): 68 pilares, dos portales con su pantalla y su escalera, rampa de garaje, zonas de incendio, vistas guardadas y cajetín |

## 2. Cómo se hacen

- `bun scripts/ejemplos-app.ts [obra…]` escribe `ejemplos/app/<obra>.json`. **No se tocan a mano.** Cada obra está en `scripts/ejemplos/<obra>.ts`.
- `scripts/ejemplos/comun.ts` pone los huecos, los zunchos, los ábacos, las escaleras, los faldones y las vigas de cimentación con las mismas operaciones que las herramientas de la app.
- Van sin armar: el armado lo propone Comprobación al entrar.
- **La cobertura la vigila `src/agente/ejemplosApp.test.ts`:** quien añada una herramienta la pone en su lista y en alguna obra.
- **Los de antes están en `validacion/ejemplos/app/`,** para las pruebas y los bancos que comparan con ellos. No cambian.

## 3. Lo que queda sin comprobar, y por qué

- `vivienda`: la zapata de P1. Con el sismo el pilar tira 5,4 kN, y el arranque de una zapata no se comprueba.
- `cultural`: el forjado del vestíbulo recibe el empuje del graderío en una planta con diafragma rígido.
- `madera` y `nave`: sus escaleras, ligeras, las calcula quien las fabrica.
- `edificio`: la planta baja, por el empuje de la rampa, y el punzonamiento de los tres pilares que caen en el borde de su hueco (§4.7).

## 4. Fallos del programa encontrados al hacerlos

**Corregidos:**

- El alzado dibujaba horizontales las vigas que van con una rampa. El cálculo y el 3D estaban bien.
- Un texto del punzonamiento salía con «${soporte}».

**Sin corregir** (los dos primeros se avisan como error, no dan un resultado malo):

1. `cargas/perdidas`, con una carga de borde en una losa cuyo contorno ajusta el compilador unos 2,5 cm, o con paños cuyos vértices se ajustan 3 cm.
2. Un apoyo lineal al pie de una rampa que va de pilar a pilar da `apoyo/sin-destino`. Se esquiva con un vértice en medio (`cultural`).
3. Con un forjado rígido que sólo ocupa parte de la planta (una entreplanta en una nave), no se puede poner una fachada del suelo al alero.
4. En una planta con diafragma rígido, el forjado que recibe el empuje de una rampa o un graderío queda siempre «sin comprobar»; sin diafragma, el viento del programa no se puede poner.
5. `sensatez/faldon-sin-arriostrar` avisa también de las diagonales de fachada cuando al mismo pilar llega un par del porche.
6. Los zunchos del hueco de una escalera acaban en la esquina del hueco aunque haya una viga a 30 cm, y su flecha queda sin comprobar.
7. El punzonamiento de un pilar cuyo centro cae justo en el borde de un hueco: según el lado, se comprueba o sale «el centro del pilar cae en un hueco». En la rampa del `edificio`, los pilares de un lado salen de una manera y los del otro, de otra.
8. Al proponer el armado de un muro corto que tira, a veces no llega a poner barras bastantes y dice «agota la tracción» con un armado ligero. Visto con muros de 4 m a los lados de los portales, que se quitaron; sin investigar.
