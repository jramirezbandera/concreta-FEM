# Cargas por plantas (CP)

Pedido por el usuario el 2026-12-24, de la prueba de uso: en edificación casi siempre se pone la misma carga muerta y el mismo uso en toda la planta, y había que ir forjado a forjado y caso a caso.

## 1. Qué hace

**«Por plantas», en la barra de Cargas** (también en la paleta), abre un diálogo con la sección del edificio: una fila por planta, con su forjado y las cargas dibujadas encima a la misma escala.

- Por planta se escriben las **cargas muertas** (kN/m²), el **uso** (los de la tabla 3.1 del DB SE-AE, que traen su valor) y la **sobrecarga**, que se puede cambiar. El peso propio se ve al lado, para tener la suma; lo pone el programa.
- **Varias a la vez:** la fila «Todas a la vez» o, con Ctrl o Mayús, las plantas elegidas.
- **«Qué hay encima»:** solado, tabiquería, cubierta… (tabla C.5); cada clic suma a las cargas muertas.
- **«Uno a uno»:** un forjado puede llevar otra cosa que el resto de su planta.
- **«Rellenar lo típico»:** sólo lo que está vacío. En una planta, solado (y tabiquería en viviendas) y el uso de la obra; en la cubierta, la suya, con la sobrecarga de conservación según su inclinación (nota 3). Nada en sótanos, losas de cimentación ni faldones.
- Va al modelo con «Aplicar», en un paso de deshacer, y antes dice cuántas cargas pone, cambia y quita, y qué casos crea.

## 2. Decisiones

- **CP-a. No hay ningún dato nuevo en el proyecto.** Lo que se escribe son las cargas de superficie de siempre, una por forjado entero y caso; lo que se lee sale de ellas. Se eligen, se cambian y se borran una a una como antes. La alternativa (una carga «de planta» que el compilador reparte) cambiaba el formato y dejaba peor las excepciones.
- **CP-b. El forjado que se dibuja después.** Es el fallo silencioso de CP-a: se quedaría sin cargas. La herramienta Forjado le pone, por defecto, lo que llevan **todos** los de su planta («Con las cargas de la planta»). Y la revisión avisa (`sensatez/forjado-sin-carga`) de un forjado sin cargas muertas o sin uso en una planta en la que al menos la mitad lo lleva.
- **CP-c. Los casos se reutilizan:** el de cargas muertas y el de uso con los ψ de la categoría, se llamen como se llamen. Si no están, se crean los típicos.
- **CP-d. Lo demás no se toca y se suma:** cargas por zonas, lineales, horizontales y de otros casos. Un forjado con el uso por zonas dice «zonas» y «Rellenar lo típico» no le pone nada (visto con un edificio real: se habría sumado encima).
- **CP-e. Varias cargas del mismo concepto** en un forjado se leen sumadas; si se cambia el valor, queda una con el total.

## 3. Dónde está

- `src/normas/cteCargasPlanta.ts`: los valores del DB SE-AE, copiados de Concreta (`NOTICE`).
- `src/editor/cargasPlanta.ts` (puro): `filasPlantas`, `aplicarPlantas`, `tipicoForjado`, `cargasComunes`.
- `app/src/editor/CargasPlantas.tsx`.
- Pruebas: `src/editor/cargasPlanta.test.ts` y `app/src/test/cargasPlantas.test.tsx`.

## 4. Lo que no hace

- La nieve (tiene su ficha) ni las cargas lineales de fachadas y petos.
- El incremento de 1 kN/m² de escaleras y portales, ni las cargas concentradas de la tabla 3.1.
- Los bancos de Chrome no se han pasado.
