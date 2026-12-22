# Armado NCSE-02 · Auditoría y encargo de corrección para Code

Revisión de D1 en `58cd6be4`, integrada en `main` en la versión revisada `6338bd7c`. Los cuatro hallazgos siguen abiertos en esa versión.

**Estado (2026-12-22): los cuatro, corregidos.** El antes y el después, en [comprobaciones.md](comprobaciones.md) §8.52. Lo de «Fuera de esta corrección» sigue pendiente.

## Objetivo

Corrige los cuatro casos siguientes. Para cada uno, escribe primero una prueba que reproduzca el problema, confirma que falla y después corrige la implementación. Comprueba tanto el armado manual como el propuesto cuando compartan la regla. Mantén el comportamiento de proyectos sin sismo y evita cambios en D2–D5 ajenos a estas correcciones.

Consulta el [texto oficial de la NCSE-02, capítulo IV](https://www.boe.es/boe/dias/2002/10/11/pdfs/A35898-35967.pdf#page=36) y la [documentación del proyecto](comprobaciones.md). Las rutas de código parten de la raíz del repositorio. Los ejemplos se reprodujeron llamando a las funciones indicadas. Queda por comprobar su recorrido completo desde el modelo hasta los resultados.

## 1. Alta · Estribos en vigas cortas con un solo soporte

**Dónde** — `src/comprobaciones/sismoArmado.ts`, función `filasSismoViga`, líneas 160–165. Revisar también `comprobar/vigas.ts` y `armar/vigas.ts` dentro de esa carpeta.

**Referencia** — [Art. 4.5.2.1 y figura 4.6](https://www.boe.es/boe/dias/2002/10/11/pdfs/A35898-35967.pdf#page=36).

Con ac = 0,16 g, μ = 2, sección de 300 × 500 mm y soporte solo al inicio, usar 4Ø16 en ambas caras y cercos Ø8. La luz libre es 1,20 m.

| Zona | Intervalo desde la cara del soporte | Paso de cercos |
|---|---|---|
| Inicio | 0–0,30 m | 100 mm |
| Centro | 0,30–0,90 m | 100 mm |
| Fin | 0,90–1,20 m | 200 mm |

**Observado** — Todas las filas sísmicas devuelven `ok`. La función comprueba inicio y centro. Los 2h alcanzan 1,00 m, por lo que faltan 0,10 m de la zona final.

**Criterios de aceptación**

- Calcular qué zonas tienen intersección de longitud positiva con los 2h medidos desde cada cara de soporte. Limitar los intervalos a la luz libre y evitar filas duplicadas cuando se solapen.
- El ejemplo debe fallar en `fin/sismo-cercos` y pasar con 100 mm al final. Invertir los extremos y comprobar el caso simétrico.
- Probar también el límite exacto entre zonas, los dos soportes y una luz inferior a 2h. Verificar que la propuesta corrige el grupo de cercos que falla.

## 2. Alta · Huecos superiores y despiece de cercos de pantalla

**Dónde** — `src/comprobaciones/despieceMuros.ts`, función `despieceMuro`, líneas 372–388. Contrastar con `demandas/muros.ts`, `comprobar/muros.ts` y `filasSismoMuro` en `sismoArmado.ts`.

**Referencia** — [Art. 4.5.5 y figura 4.21](https://www.boe.es/boe/dias/2002/10/11/pdfs/A35898-35967.pdf#page=47).

Reproducir con un muro recto de 5 m de largo, 6 m de alto y 0,30 m de espesor. Plantas a 0, 3 y 6 m, sin zapata ni quiebros. Recubrimiento de 30 mm, ambas mallas Ø12/150 en las dos direcciones y cercos de borde Ø8/80. Comparar las posiciones con `origen === "cercosBorde"`.

| Geometría | Cantidad observada | Ancho indicado por cerco |
|---|---:|---:|
| Sin hueco | 128 | 1,00 m |
| Hueco entre x = 2 y 3 m, z = 3,50 y 5,50 m | 104 | 0,40 m |

**Observado** — El filtro por cota inferior del hueco proyecta su anchura sobre todo el arranque. Se pierde la geometría del tramo macizo inferior. Los recuentos anteriores describen la salida actual y por sí solos no determinan la cantidad normativa.

**Criterios de aceptación**

- Contrastar el criterio de confinamiento con la figura 4.21 antes de fijar las cantidades esperadas. Hacer coherentes comprobación, despiece y medición mediante una definición común de los bordes y sus alturas.
- En el ejemplo, la ventana superior no debe dividir el arranque macizo en dos machones de 2 m. Verificar por cotas el ancho y la continuidad del confinamiento de los bordes exteriores.
- Probar un muro ciego, un hueco que arranca en la base y otro por encima de la altura confinada. Verificar que no se cuentan dos veces los cercos de transición.
- Si la geometría no permite justificar la disposición, dejar constancia de la limitación en el resultado y evitar presentar el despiece como verificado.

## 3. Media · Igualdad en el espesor de pantallas

**Dónde** — `src/comprobaciones/sismoArmado.ts`, función `filasSismoMuro`, y `src/comprobaciones/sismoArmado.test.ts`, caso `e(250, 5)`.

**Referencia** — [Art. 4.5.5](https://www.boe.es/boe/dias/2002/10/11/pdfs/A35898-35967.pdf#page=47). El mínimo absoluto es inclusivo y el límite relativo es estricto.

**Observado** — Para h = 5 m y t = 250 mm, la fila `sismo/espesor` devuelve aprovechamiento 1 y estado `ok`. Una prueba exige ese resultado.

**Criterios de aceptación**

- Aplicar conjuntamente `t >= 150 mm` y `t > h/20` en unidades homogéneas. Mostrar las dos desigualdades en el informe. Comprobar que el estado de la fila se conserva al agregar los resultados.
- Con h = 5 m, comprobar que 249 y 250 mm fallan y 251 mm pasa. Con t = 150 mm, h = 2 m debe pasar y h = 3 m debe fallar.
- Revisar los demás ejemplos que usan 250 mm y 5 m para aislar las pruebas de cuantía y cercos. No cambiar globalmente el tratamiento de la igualdad en `estadoCapas`.

## 4. Media · Aviso de nudos por debajo de 0,12 g

**Dónde** — `src/comprobaciones/sismoArmado.ts`, funciones `reglasSismo` y `avisosSismo`, y `src/comprobaciones/sismoArmado.test.ts`, prueba que espera `avisosSismo(q)` vacío con sismo calculado de baja aceleración.

**Referencia** — [Art. 4.5.2.1, último párrafo](https://www.boe.es/boe/dias/2002/10/11/pdfs/A35898-35967.pdf#page=36). La comprobación de la biela diagonal en un nudo de hormigón se exige con independencia de ac y μ.

**Observado** — Con sismo calculado, casos lógicos activos, ac = 0,11 g y μ = 2 en ambas direcciones, `avisosSismo` devuelve `[]`. El aviso depende de que se activen reglas de armado con umbral.

**Criterios de aceptación**

- Separar el aviso sobre comprobaciones pendientes de la activación de mínimos de armado. En el ejemplo debe aparecer el aviso de nudos sin generar filas de mínimos de pilares, vigas o pantallas.
- Evitar que el texto afirme que se han comprobado reglas que no aplican. Mantener el aviso específico del sismo manual y no generar avisos sísmicos sin sismo.
- Probar 0,11, 0,12 y 0,16 g con μ = 2. Cubrir también μ = 3 con ac baja y confirmar que las vigas siguen pendientes cuando corresponda.

## Verificación y entrega

En la revisión inicial pasaron 26 pruebas y 260 aserciones de los dos archivos siguientes. El resultado previo incluye expectativas que se deben corregir en los puntos 3 y 4.

```powershell
bun run test:run src/comprobaciones/sismoArmado.test.ts src/comprobaciones/despieceMuros.test.ts
bun run typecheck
bun run test:run
```

Actualiza la documentación de D1 y entrega un resumen con los resultados antes y después, las pruebas ejecutadas y cualquier limitación pendiente. Si cambian resultados congelados, explica primero qué elemento y qué regla causan cada diferencia.

## Fuera de esta corrección

Registrar por separado la comprobación resistente de nudos, los anclajes y solapes ante inversiones, las vigas planas, los forjados, los dinteles de acoplamiento y las reglas específicas de ductilidad alta y muy alta. Revisar también la clasificación automática de muros con empuje de tierras que puedan participar en la resistencia lateral. Resolver los cuatro casos anteriores no acredita el cumplimiento integral del capítulo IV.
