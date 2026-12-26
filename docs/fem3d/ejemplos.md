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
| `edificio` | Córdoba | El grande, para medir tiempos (unos 97 000 nudos): 68 pilares, dos portales con su pantalla y su escalera, rampa de garaje, zonas de incendio, vistas guardadas y cajetín |

### Los casos básicos

Pedidos por el usuario el 2026-12-26: los casos de manual, en su propio grupo de la pantalla de inicio. La descripción de cada uno dice qué mirar y cuánto tiene que dar, y `src/agente/ejemplosBasicos.test.ts` lo comprueba con su fórmula. En el navegador, «Leer entera» la despliega.

| Caso | Con qué se compara |
|---|---|
| `vigas` | La misma IPE 300 biapoyada, empotrada en uno y en dos extremos, y en voladizo: q·L²/8, /12, /24 y /2 |
| `continua` | Tres vanos de hormigón: 0,08, 0,10 y 0,025 de q·L² |
| `portico` | Nudos rígidos: lo del centro y lo del nudo suman q·L²/8; el empuje, a medias entre los dos pilares |
| `arriostrado` | Cuatro plantas articuladas: las diagonales de abajo se llevan todo el viento, dividido por el coseno |
| `cercha` | 16 m de luz: M/h en los cordones y el cortante entre el seno en las diagonales |
| `nudillo` | Par y nudillo de madera, con faldones: el equilibrio de medio par en la hilera |
| `losa` | Apoyada en sus cuatro lados: los momentos y la flecha de Navier |
| `muro` | En ménsula, con el empuje de tierras: K·γ·h³/6 y K·γ·h²/2 |

## 2. Cómo se hacen

- `bun scripts/ejemplos-app.ts [obra…]` escribe `ejemplos/app/<obra>.json` y `ejemplos/basicos/<caso>.json`. **No se tocan a mano.** Cada obra está en `scripts/ejemplos/<obra>.ts`, y los casos básicos, en `scripts/ejemplos/basicos.ts`: **sus números van en la descripción y en la prueba, así que se cambian a la vez.**
- `scripts/ejemplos/comun.ts` pone los huecos, los zunchos, los ábacos, las escaleras, los faldones y las vigas de cimentación con las mismas operaciones que las herramientas de la app.
- Van sin armar: el armado lo propone Comprobación al entrar.
- **La cobertura la vigila `src/agente/ejemplosApp.test.ts`:** quien añada una herramienta la pone en su lista y en alguna obra.
- **Los de antes están en `validacion/ejemplos/app/`,** para las pruebas y los bancos que comparan con ellos. No cambian.

## 3. Lo que queda sin comprobar, y por qué

- `vivienda`: la zapata de P1. Con el sismo el pilar tira 5,4 kN, y el arranque de una zapata no se comprueba.
- `madera` y `nave`: sus escaleras, ligeras, las calcula quien las fabrica.
- `edificio`: nada de lo mirado. Con lo que propone el programa cumplen los 328 tramos de pilar, la planta baja y el punzonamiento. La planta baja es maciza de 40 cm porque recibe el empuje de las tierras y de la rampa: como reticular no cumplía. Las vigas, los demás forjados y la cimentación no se han vuelto a armar tras el cambio de pilares.

## 4. Fallos del programa encontrados al hacerlos

**Corregidos al hacerlos:**

- El alzado dibujaba horizontales las vigas que van con una rampa. El cálculo y el 3D estaban bien.
- Un texto del punzonamiento salía con «${soporte}».
- `sensatez/faldon-sin-arriostrar` tomaba por pares las diagonales de una cercha.

**Corregidos el 2026-12-26** (a petición del usuario), cada uno con una prueba que falla con el código de antes:

1. **`cargas/perdidas`** al ajustar el compilador un contorno unos centímetros. Eran dos cosas: la malla de un borde en cuña muy aguda se salta un punto, y un hueco que toca el borde de un paño de viguetas se ajustaba sólo por un lado (`ajustesCargas.test.ts`). El de la cuña era frecuente: en la terraza de la prueba, 13 de 18 posiciones.
2. **Un apoyo lineal al pie de una rampa, de pilar a pilar,** daba `apoyo/sin-destino` (`rampa.test.ts`).
3. **Una fachada del suelo al alero** no se podía poner con una entreplanta que sólo ocupa parte de la planta (`viento-cubiertas.md` §13).
4. **El forjado que recibe el empuje de una rampa o un graderío** se quedaba siempre «sin comprobar»: el aviso pedía quitar el diafragma rígido, y sin él el viento del programa no se podía poner. Ahora se puede si la planta es de losa. `cultural` y `edificio` van así.
5. **`sensatez/faldon-sin-arriostrar`** avisaba de las diagonales de una fachada cuando a su pilar llegaba un par del porche.
6. **Los zunchos del hueco** de una escalera, o de la herramienta Hueco, siguen hasta la viga o el muro que tengan a menos de 1 m, en lugar de acabar en la esquina del hueco.
7. **El punzonamiento de un pilar con el centro en el borde de un hueco** sale ya igual por los cuatro lados: el hueco le quita su media vuelta.
8. **El armado de un muro corto que tira** se quedaba corto y decía «agota la tracción». Era de la comprobación, y podía salir también del lado inseguro (`muros.md` §18).

## 5. Los avisos que quedan, y por qué

Repasados el 2026-12-26, a petición del usuario. `casa`, `madera`, `nave` y `pueblo` no dan ninguno. Se quitaron los que eran descuidos del modelo (en el `edificio`, de 17 a 5) y quedan éstos:

- **La malla sin refinar junto a algún pilar** (`edificio`, `pareadas`, `vivienda`): donde un hueco, una carga o el borde no dejan sitio. Allí el momento de la viga puede salir hasta un 20 % bajo.
- **Los elementos alargados de los muros** (`edificio`): las caras de los pilares que cambian de sección en altura caen a 5 cm unas de otras.
- **Pilares que acaban antes de la cubierta** (`cultural`, P15 y P16) o que arrancan en la rasante y no en el sótano (`pareadas`, los de la terraza): son así.

En el `edificio`, los pilares de fachada tienen 30 cm de fondo y la cara fija: la viga de borde va enrasada con ellos y con el forjado.
