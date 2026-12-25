# Auditoría 6: el sismo con las escaleras (ES4)

2026-12-25, a petición del usuario. Se audita `escaleras.md` §15: el edificio con las escaleras y sin ellas, y la propia escalera frente al sismo. Los §1 a §6 son lo que había; **lo corregido después, en §7.** Los scripts, en `docs/fem3d/auditoria-6/`.

## 1. Veredicto

**El cálculo está bien hecho y tiene sentido.** No hay ningún error de números en cómo entra la escalera ni en cómo se combinan los dos cálculos.

**La parte del edificio es segura con la opción puesta.** La de la propia escalera, todavía no del todo: hay tres huecos del lado inseguro (A6-1, A6-2 y A6-4) y dos que lo son en parte (A6-5 y A6-8). Con la opción quitada, que es como viene, el programa puede dar por buenas vigas que no lo son (A6-3).

## 2. Lo que cuadra

| Qué | Cómo se ha mirado | Resultado |
|---|---|---|
| Axil y flexión de cada corte | por equilibrio, desde las reacciones del arranque, modo a modo, en cinco formas | iguales |
| Momento en el plano de la losa | lo mismo | a menos del 2 % |
| Cortante y rasante | lo mismo | iguales en las filas centrales; la última fila se lee mal, y no manda |
| Masa | la de los dos cálculos | la misma, con el 100 % en los modos |
| Unión al edificio | distancia de cada nudo al que se ata | 0,40 m como mucho, siempre a la misma cota |
| Los casos | con y sin escalera | no se mezclan nunca; cada pieza ve los dos |
| Sin diafragma rígido | las mismas escaleras con la masa en los nudos | cortantes a menos del 1 % y esfuerzos a menos del 9 % |
| Reparto de los tramos, a través | con el rasante y el torsor, que el programa no mira | sobra: 0,55 como mucho |

**Que el cortante en la base baje con una escalera recta no es un error.** Pasa de 437 a 335 kN. La escalera tuerce el edificio y reparte la masa entre dos modos (27 y 58 %), que se combinan. Por eso hacen falta los dos cálculos: en pilares suele mandar el de sin ella, y en vigas, el de con ella.

Pasan las 14 pruebas de ES4 y las 89 de escaleras y espectro que hay alrededor.

## 3. Hallazgos

### Altos

**A6-1. El arranque tira de su cimiento mucho más de lo que pesa, y el aviso no da la cifra.** Dice «32,2 kN/m mayorados» y añade que con el sismo «además tira de su arranque y lo empuja». Lo que hay detrás:

| Escalera (ac ≈ 0,12 g) | Levanta o aprieta, kN | Empuja según X / Y, kN | De peso propio y cargas muertas, kN |
|---|---|---|---|
| recta | ±166 | 233 / 95 | 18 |
| U | ±25 | 49 / 95 | 14 |
| L | ±32 | 48 / 47 | 9 |
| C | ±25 | 36 / 49 | 7 |

Quien haga la zapata con los 32 kN/m la hará a compresión, y en una recta hay que sujetar unos 150 kN hacia arriba. **Arreglo:** dar esas fuerzas en el aviso, en la consulta y en el plano. Comprobar la zapata sería otro tramo.

**A6-2. No se cumple ni se dice lo de la «resistencia y ductilidad adicional».** Leído en el BOE, el art. 4.2.4 de la NCSE-02 pide que las escaleras «estarán dotadas de resistencia y ductilidad adicional» para poder usarlas aun en un sismo importante. No da ningún número. El programa arma la escalera con las fuerzas ya divididas por μ, sin margen y sin avisar. Lo que propone aguanta entre 1,01 y 1,48 veces el sismo de cálculo, y a menudo menos de 1,10. Es además la pieza más rígida, así que sería la primera en romper. **Arreglo:** un coeficiente de más para los esfuerzos del sismo en la escalera. La cifra es de criterio y la decide el usuario.

**A6-3. De serie, el edificio sale «cumple» con vigas que no aguantan.** Es la decisión del usuario del 2026-12-25; esto es lo que cuesta. Un edificio de tres plantas armado sin contar la escalera, y comprobado con ella:

| Escalera | Pilares que no cumplen | Vigas que no cumplen | La peor |
|---|---|---|---|
| recta, en medio | 0 de 36 | 6 de 57 | 1,50 |
| recta, en la esquina | 2 de 36 | 9 de 57 | 1,93 (torsión y cortante) |
| U, en medio | 0 de 36 | 4 de 54 | 1,21 |
| U, en la esquina | 5 de 36 | 5 de 54 | 1,11 |

La escalera recta sale además `cumple`, con sólo un aviso. El 4.2.4 pide contarla o construirla para que no participe. Tal como está contradice también el criterio 7 de `escaleras.md` §7. **Arreglo:** ponerla de serie, o dejar la escalera «sin comprobar» cuando hay sismo, no desliza y no se ha pedido.

### Medios

**A6-4. Si el rellano se levanta del murete, la escalera puede pedir más, y el aviso dice lo contrario.** El cálculo deja que la fábrica tire. En las 30 escaleras con murete probadas, se levanta. Sin ese tiro, en U y C los esfuerzos bajan, pero en la L suben: la de 9 + 9 con ac ≈ 0,12 g y canto de 20 cm, propuesta con 0,92, pasa a **1,01**. En las L desiguales también suben, hasta 0,93. El aviso dice que «sujeta algo menos». **Arreglo:** comprobar también sin murete cuando se levanta.

**A6-5. El peso de los rellanos sobre un murete no cuenta como masa.** Se va al terreno con el murete y no llega a ninguna planta, pero en un sismo lo sujetan los tramos. Falta el 2,8 % de la masa del edificio en la U, el 8 % en la L y el 11,5 % en la C (estas dos, en un edificio muy pequeño). Falta en los dos cálculos y también si la escalera desliza. `escaleras.md` §10 dice que «su masa sí cuenta». **Arreglo:** llevar esa masa a las dos plantas entre las que está el rellano.

**A6-6. El aprovechamiento parece holgado y no lo es.** Va con el axil fijo, y en el sismo crecen a la vez el axil y el momento. Una recta que marca **0,71** sólo aguanta un 3 % más de sismo; otra con 0,73, un 11 %. Lo que cumple, cumple; lo que engaña es el margen. **Arreglo:** dar el aprovechamiento por lo que se puede multiplicar el sismo.

**A6-7. La junta que se recomienda no dice cuánto tiene que abrir.** Ni la ficha ni el plano lo dicen. En el edificio de prueba cada planta se mueve 6,5 mm respecto a la de debajo. Si la junta es menor, la escalera se acuña y trabaja como si estuviera unida. **Arreglo:** sacar la holgura del desplome entre plantas y ponerla en la ficha y en el plano, con lo que debe apoyar.

**A6-8. En los quiebros de la L, de la C y entre lados falta un momento de las cargas.** ES2 pone ahí arriba q·R²/8; la comprobación con sismo no lo suma. En el quiebro de la L el aprovechamiento pasa de 0,58 a 0,82, y en la C, de 0,73 a 0,86. En los casos probados manda la llegada al forjado, así que el armado no cambia. **Arreglo:** sumarlo, como en ES2.

**A6-9. La entrada de esa fuerza en el forjado no se comprueba ni se avisa.** En una recta llegan unos 260 kN/m de tiro a su borde. §15.3 lo dice sólo de las esperas del arranque, y en el programa no sale. **Arreglo:** decirlo en Comprobación y en el plano, y comprobar el anclaje de las barras de entrega.

### Leves

- **A6-10. El límite del 10 % al apretón no es el de la norma.** Una recta tiene una esbeltez de 89 a 112, y el CE (Anejo 19, §5.8.3.1) pide segundo orden desde unos 34. El momento crece de 1,16 a 1,34 veces. No cambia el resultado (0,34 como mucho), porque manda el tiro.
- **A6-11. Una escalera fisurada puede pedir un poco más que los dos cálculos.** Con su rigidez entre 0,05 y 0,5, los pilares suben hasta un 3,5 % en cortante y momento, y un 11 % en el axil que pone el sismo.
- **A6-12. El cortante usa una sola cara,** la de más momento. Con el sismo tiran las dos, y debería ser la que lleva menos barras. Como mucho, un 10 % (leído en el código, sin medir).
- **A6-13. La posición «x» de una fila a través del rellano** no es una distancia: se multiplica por el número de láminas. Sólo es el texto.

## 4. Orden que propongo

1. A6-1 y A6-9: dar las cifras y los avisos. No cambia ningún cálculo.
2. A6-4 y A6-8: del lado inseguro, y localizados en `escalerasSismo.ts`.
3. A6-5: cambia la masa del edificio, así que mueve referencias.
4. A6-7 y A6-6.
5. A6-2 y A6-3, cuando el usuario decida.

## 5. Decisiones para el usuario

- **A6-2, el margen de la escalera. Decidido por el usuario el 2026-12-25: sin margen.** Se arma con las fuerzas del sismo de cálculo. Se había recomendado multiplicarlas por 1,25; la norma no da la cifra.
- **A6-3, de serie. Decidido por el usuario el 2026-12-25: sigue quitada.** Se había recomendado ponerla cuando hay sismo del programa y alguna escalera no desliza.

## 6. Lo que no se ha mirado

- El contraste con otro programa: el de §15.1 es con este mismo motor. Aquí se ha hecho por equilibrio.
- La cimentación metida en el cálculo, los forjados inclinados y el edificio de 7 plantas.
- La aplicación, los planos y los bancos de Chrome.
- El murete frente al sismo de lado: ES4-a supone que sólo sujeta en vertical.

## 7. Corregido (2026-12-25)

A petición del usuario, los que no dependían de una decisión suya. Pruebas, en `src/comprobaciones/auditoria6.test.ts`. Con la opción quitada y sin escaleras sobre un murete que baje al terreno, el cálculo del edificio no cambia.

| Hallazgo | Qué hace ahora |
|---|---|
| A6-1 | El aviso del cimiento da lo que tira, aprieta y empuja el arranque con el sismo, y lo que baja por el murete con él |
| A6-4 | Un tercer cálculo sin el murete, que no puede tirar. La que se levantaría se comprueba con los dos; si ese cálculo falla, queda «sin comprobar» |
| A6-5 | La masa de los rellanos que bajan al terreno, y la de su murete, en las dos plantas que une la subida |
| A6-6 | El aprovechamiento es el inverso de las veces que aguanta las cargas y el sismo, y la fila dice cuántas son |
| A6-7 | Con sismo, el aviso de una escalera que desliza dice cuánto tiene que abrir su junta. En el plano va la regla, sin la cifra |
| A6-8 | q·R²/8 en los quiebros |
| A6-9 | Un aviso con los kN por metro que reciben los bordes. **Sigue sin comprobarse** cómo los recoge el forjado, ni el anclaje |
| A6-10 | El segundo orden de los tramos esbeltos, por rigidez nominal. El límite del 10 % (ES4-c) sigue |
| A6-12, A6-13 | El cortante, con la cara más floja de las que tiran; la posición, en metros |

**Lo que cambia:**

- La L de 9 + 9 con canto de 20 cm pasa de Ø12/200 y Ø10/150 a Ø12/150 en las dos caras. Sin el murete daba 1,01, y ahora 0,80.
- De las 30 escaleras con murete, ninguna pasa de 1,00 sin él. Varias llevan ahora más armado, sobre todo las L de tramos iguales.
- La recta que marcaba 0,71 marca 0,97, con el mismo armado.
- **Coste:** el tercer cálculo, sólo con la opción puesta y con murete: en el edificio de tres plantas, de 0,87 a 1,14 s y un 4 % más de resultados (`out_i.txt`). Sin medir en el de 7 plantas.

**Lo que queda:**

- **A6-3:** la opción sigue quitada de serie, por decisión del usuario. Sin ella sólo se avisa, y las vigas y pilares de la tabla de A6-3 salen como si aguantasen.
- **A6-2:** sin margen, por decisión suya: la «resistencia y ductilidad adicional» del 4.2.4 la tiene que valorar el proyectista, y el programa no lo avisa.
- **A6-11,** sin cambiar: una escalera fisurada puede pedir a los pilares hasta un 3,5 % más.
- El cálculo sin el murete toma el γz del segundo orden global del que lo lleva: un 1 % de menos en las L probadas.
