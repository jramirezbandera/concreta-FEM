# Fase ES: las escaleras, en versión básica

Plan del 2026-12-25. **Decisiones ES-a…ES-g aprobadas por el usuario el mismo día, como se recomendaban** (§6); ES4 se hará al final, tras probar ES3 en una obra. Lo medido, en `validacion/es/`.

## 1. Qué se pide

El usuario quiere meter escaleras sin complicarse con todas las formas que pueden tener, con sus cargas de barandilla o cerramiento, y saber si cuentan en el sismo. El caso típico es el de ida y vuelta con un **murete de ladrillo que sostiene el rellano**, casi siempre desde la cimentación. Con la misma condición que la fábrica: cosas sensatas, sin una odisea que llene el programa de fallos.

## 2. Lo que hay

- **Rampas** (LI2): una losa inclinada entre dos plantas, cosida a los forjados. No valen como escalera para el usuario: hay que inventar una planta a media altura para cada rellano. Sí han valido para medir (§4).
- **Los muros de fábrica** (FA), con su comprobación, pero sólo de planta a planta.
- **Cuatro detalles constructivos** de escalera, que se añaden a mano y dicen que se calcula aparte.
- **En Concreta** no hay módulo de escaleras.

## 3. Lo que manda la norma

Leído el 2026-12-25 en los PDF oficiales.

- **Uso (DB SE-AE 3.1.1):** en las categorías A y B, 1 kN/m² más que la zona a la que sirve. En vivienda, 3 kN/m².
- **Barandilla (DB SE-AE 3.2):** 0,8 kN/m en horizontal (1,6 en C3, C4, E y F; 3 en C5), a 1,20 m o en su borde si es más baja.
- **Medidas (DB SUA 1, 4.2):** huella de 28 cm como mínimo, contrahuella de 13 a 18,5 (17,5 en uso público o sin ascensor), 54 ≤ 2C + H ≤ 70 cm, tres peldaños por tramo como mínimo y 3,20 m de altura como máximo (2,25 en uso público o sin ascensor). Dentro de una vivienda (4.1), huella de 22 y contrahuella de 20.
- **Sismo (NCSE-02 4.2.4):** lo que tenga rigidez para alterar la estructura entra en el modelo o se construye de forma que no participe. Las escaleras, además, deben llevar resistencia y ductilidad adicional. Y con ac ≥ 0,16 g no se admiten las de bóveda tabicada (4.7.4).

## 4. Lo medido

Una escalera de ida y vuelta de 1,10 m de ancho, con losa de 16 cm, que sube 3 m; y un edificio de pórticos de tres plantas con ella dentro (`medir.ts`, `out_medir.txt`).

**4.1 Suelta, con G + Q (71,9 kN):**

| Los forjados | El murete del rellano recibe | Empuje en cada forjado | Momento del tramo |
|---|---|---|---|
| dejan deslizar | **34,7 kN** | 0 | **14,0 kN·m/m** |
| la sujetan del todo | 7,9 kN (el 23 %) | 30 kN | 7,1 kN·m/m |
| cuenta a mano, como una viga | 34,7 kN | 0 | 13,9 kN·m/m |

1. **Meterla en el modelo sin más es del lado inseguro para el murete.** Si los forjados la sujetan, un tramo comprimido y otro traccionado cuelgan el rellano y el murete casi no trabaja. En la obra nadie cuenta con eso.
2. **La cuenta de siempre es exacta:** cada tramo con su parte de rellano, como una viga quebrada que desliza. No hace falta malla.

**4.2 En el edificio, ante una fuerza horizontal:**

| Escalera | A lo largo de los tramos | A través |
|---|---|---|
| ida y vuelta, rellano al aire | se lleva el 1 % | el 20 % |
| ida y vuelta, rellano sobre un murete | el 12 % | el 23 % |
| recta, de forjado a forjado | **el 57 %** | el 22 % |

3. **Sí cuenta en el sismo, y mucho la recta,** que trabaja como un puntal. Olvidarla deja el edificio más flexible de lo que es, y a la escalera con esfuerzos que nadie ha mirado: 340 kN de empuje en el arranque para 600 en la base.

## 5. Propuesta

### 5.1 El objeto

Una escalera que va de una planta a otra y se repite en las intermedias, no una por planta.

- **Forma:** recta, en L o en U, con tramos rectos y mesetas. Fuera: compensadas, de caracol, voladas y con el rellano al aire.
- **Datos:** dónde arranca y hacia dónde, la mano, el ancho, la huella, los peldaños de cada tramo y el canto. La contrahuella sale de la altura de cada planta, y el programa avisa si algo no cumple el SUA.
- **El apoyo del rellano:** un murete de fábrica, un muro de hormigón, una viga, o los muros laterales de la caja.
- **Las cargas:** peldañeado y peso propio solos; solado y uso con el incremento de 1 kN/m²; y en cada borde, nada, barandilla o cerramiento, éste constante o hasta el forjado de arriba.

### 5.2 El cálculo

- **Como vigas quebradas de 1 m,** tramo a tramo, que deslizan en los forjados. Es lo que se hace a mano, cuadra con la malla y se puede repasar.
- **Al edificio pasan sus reacciones,** como cargas lineales en el borde de cada forjado, caso a caso. Así su peso cuenta en los pilares, la cimentación y la masa del sismo.
- **El murete es de la escalera,** no un muro del modelo: sube de rellano a rellano, acumula lo de cada planta y se comprueba con las fórmulas de FA. En su pie da la carga por metro para su zapata o, si va apeado, para el forjado, con un aviso.

### 5.3 El sismo

- **Con la llegada deslizante** (una junta en el apoyo, que el plano dice), la escalera no participa: es la solución que admite la norma.
- **Sin ella,** en un edificio con sismo queda «sin comprobar», y el programa dice por qué. Calcular el edificio con la escalera dentro y sin ella, y quedarse con lo peor, es un tramo aparte (ES4): se ha visto que se puede.

### 5.4 Lo que se comprueba y se arma

Flexión, cortante, fisuración y flecha de la losa, con las comprobaciones de las losas macizas; y las barras cruzadas en los rincones. Se propone la longitudinal de abajo, la de arriba y el reparto.

### 5.5 En la app y en los planos

- La herramienta «Escalera»: tres clics (arranque, dirección y lado), y abre el hueco en los forjados en el mismo paso.
- En planta, los peldaños con su flecha de subida; en el alzado y en 3D, la losa con sus peldaños. Su ficha, con la sección dibujada.
- Una lámina con la planta, la sección y el armado, y sus detalles constructivos, que saldrían solos.

## 6. Decisiones

- **ES-a, las formas.** Recomendado: recta, en L y en U.
- **ES-b, cómo se calcula.** Recomendado: vigas quebradas aparte. La alternativa, con la malla del edificio, le quita al murete tres cuartas partes de su carga.
- **ES-c, cómo apoya en los forjados.** Recomendado: que deslice, sin empuje. Da el momento y el murete mayores, y las reacciones suman el peso. Si en la obra resulta sujeta, el tramo de arriba tira un poco (30 kN en el ejemplo), y se comprueba que le cabe en su armadura.
- **ES-d, el sismo.** Recomendado: preguntar si la llegada desliza. Si no, «sin comprobar» hasta ES4.
- **ES-e, el murete.** Recomendado: de la escalera, desde la cimentación por defecto. La alternativa, un muro del modelo, obliga a dar a los muros cargas y apoyos a media altura.
- **ES-f, el hueco.** Recomendado: que la herramienta lo abra, con sus zunchos, como hoy Forjado.
- **ES-g, el SUA.** Recomendado: avisos, no errores. Hay escaleras existentes que no cumplen.

## 7. Criterios

1. Sin escaleras, los mismos bits.
2. Las reacciones suman el peso y las cargas, caso a caso, a 1e-9.
3. La viga quebrada, a menos del 2 % de la malla que desliza, en las tres formas y con cada apoyo del rellano.
4. Las tablas y límites del §3, contrastados en una prueba con el texto oficial.
5. El armado propuesto cumple, y uno menos no.
6. El murete da lo mismo que un muro de FA con las mismas cargas.
7. Un edificio con sismo y la escalera sin deslizar no sale nunca como «cumple».
8. Girar o reflejar el edificio da lo mismo.
9. La puerta de uso, del usuario.

## 8. Tramos

| Tramo | Qué | Si se para aquí |
|---|---|---|
| **ES1** | el objeto, sus cargas, la viga quebrada y las reacciones al edificio | el edificio lleva ya la carga de sus escaleras; la escalera, «sin comprobar» |
| **ES2** | comprobar y armar la losa, y el murete | completo para `fem` |
| **ES3** | la herramienta, los dibujos, el hueco y los planos | completo para la app |
| **ES4** | el edificio con la escalera dentro, frente al sismo | completo: hasta aquí, una escalera unida a los forjados queda «sin comprobar» frente al sismo |

**Cuándo parar:** si ES1 pide cambiar el motor o el mallador, se revisa el plan. La medida dice que no.

## 9. Lo que no está comprobado

- Lo que se lleva la escalera es de un solo edificio de pórticos. Con pantallas será mucho menos.
- El murete recibe unos 20 kN/m mayorados por planta en este ejemplo, más su peso. Lo que aguanta medio pie está en `fabrica.md` §4, con carga centrada.

## 10. ES1, hecho (2026-12-25)

La escalera es un dato del modelo (`escaleras`, `Escalera` en `src/compilador/fisico.ts`), se calcula aparte y sus reacciones van al edificio. **Falta todo lo demás:** no se comprueba, no se arma y no se dibuja; lo dice el aviso `escalera/sin-comprobar`. Sin escaleras, el modelo es el mismo objeto.

- **`src/compilador/escaleras.ts`:** la geometría, las cargas y a dónde va cada reacción; `resolverEscaleras` las pone como cargas lineales del modelo antes de compilar, como los faldones. Las que no se pueden calcular se quedan, y `validar` dice por qué.
- **`src/compilador/vigaQuebrada.ts`:** la viga, de dos o tres apoyos, exacta.
- **Las cargas:** la losa y los peldaños los pesa el programa, en el caso del peso propio; el solado y los bordes, en el de las cargas muertas, y el uso, en el suyo. Un cerramiento sin altura llega hasta el tramo de encima.
- **A dónde van:**
  - al borde de cada forjado, o al eje de la viga si el hueco está dibujado por los ejes (sin el par de esa media anchura);
  - un murete baja lo de todos los rellanos y su peso hasta su pie; en el terreno, sólo se da en la consulta;
  - en un muro del modelo, la carga entra en la planta de encima del rellano, y así la lleva también el medio tramo de muro que hay entre los dos;
  - una viga entre dos pilares da a cada uno su parte, a la altura del rellano.
- **Frente al sismo** (ES-d): sin `deslizante`, el aviso `escalera/sismo`. Su masa sí cuenta.
- **DB SUA 1:** las medidas que no cumplen, en el aviso `escalera/sua` (ES-g).
- **`fem consultar escaleras`** (también en el MCP), la guía del agente y las operaciones del editor (mover, girar, reflejar, estirar, renombrar, borrar).

### 10.1 Frente a la malla

`validacion/es/formas.ts` compara la viga con la misma escalera en la malla, en las ocho combinaciones de forma y apoyo (`out_formas.txt`):

- **Con el rellano apoyado en una línea a través** (el fondo, el quiebro o ninguna): reacciones a menos del 0,5 % y momentos a menos del 2 %.
- **ES1-1, en la L y con el rellano entre lados, la viga no vale para las reacciones:** el rellano, sujeto junto al tramo, se lleva más de lo que ella dice. El murete recibía de un 17 a un 28 % de menos, del lado inseguro. Ahora el tramo reparte como si acabase en el rellano: el de la L queda a +0,5 % y el de los lados, a −6 % (en U) y −12 % (recta). El momento se sigue tomando de la viga larga: del 40 al 120 % de más.

### 10.2 Lo que queda para ES2

- Comprobar el murete entre lados con lo que le falta: como si el tramo estuviera empotrado en el rellano le llega 5/8 de su carga, por encima de lo medido.
- La armadura de arriba en el quiebro de la L y del rellano entre lados: la viga no da ahí momento negativo, y la malla sí.
- El criterio 4: contrastar los límites del SUA y las cargas del SE-AE con el texto oficial en una prueba.

### 10.3 Por confirmar por el usuario

- **ES1-a:** la carga de uso se escribe entera, con el incremento de las escaleras ya sumado; el programa no la pone sola.
- **ES1-b:** en un muro del modelo, la carga del rellano entra en la planta de encima.
- **ES1-c:** en la L y entre lados, el momento de la viga larga y el reparto con el tramo acabado en el rellano.
