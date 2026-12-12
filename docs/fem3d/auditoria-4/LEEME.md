# Cuarta auditoría: las losas inclinadas (fase LI). Instrucciones comunes de los auditores

Repo: `D:\PROGRAMACION\Concreta FEM` (motor FEM 3D propio de estructuras de edificación, TypeScript estricto, bun, vitest). Commit auditado: `7a45a29`. Todo en español.

## Qué se audita

La fase LI: cubiertas inclinadas (LI1), rampas entre dos plantas (LI2), sus resultados (LI3: franjas con axil, vigas inclinadas, viento y sismo), la app, el editor y el agente (LI4), y la comprobación con la tracción de membrana y los paños de viguetas inclinados (LI5).

- El plan y el informe de la fase: `docs/fem3d/losas-inclinadas.md` (546 líneas). **Léelo antes de nada:** §4 (propuesta), §5 (decisiones LI-a…LI-j) y las secciones de tu parcela. Dice qué se decidió, qué se validó y qué simplificaciones se conocen. §16 (LI6) es una propuesta aparcada: no se audita.
- Las reglas del proyecto: `CLAUDE.md`, «Reglas de oro» (sobre todo la 1, validar contra un oráculo, y la 2, equilibrio en cada cálculo y nunca un resultado erróneo presentado como válido). El usuario firma los cálculos: **un fallo silencioso es lo peor que puede pasar.**
- Los commits de la fase: `292f874` (LI1), `6864bca` (LI2), `b3e17b2` (LI3 y LI4), `1720a92` (LI5), `4796617` (lo que quedaba de LI4), `b87c8a8` y `7a45a29` (la herramienta de la pendiente), `ff65fa3` (el ejemplo de viviendas pareadas con cubierta inclinada). `git show --stat <commit>` y `git show <commit> -- <fichero>` dan lo que tocó cada uno.

## Qué se busca

Corrección y fallos silenciosos: un resultado erróneo que sale sin aviso (o como «cumple») en un caso que un usuario puede dibujar. No estilo, ni rendimiento, ni el aspecto de la interfaz.

## Método (el de `docs/fem3d/auditoria-3.md` §1)

1. Lee **entero** el código de tu parcela (no por encima) y sus pruebas, para saber qué está probado y qué no.
2. Cada sospecha se **reproduce con un script** contra una cuenta a mano, un invariante (equilibrio, resultante de las cargas, simetría, giro o traslación en planta, el mismo dato dado de dos maneras) o un oráculo independiente, **antes** de darla por hallazgo. Lo no reproducido va como **PLAUSIBLE**, dicho así.
3. Antes de dar algo por fallo, comprueba que no es una decisión tomada o una simplificación declarada en `losas-inclinadas.md` (§8.4, §9.3, §9.4, §10.6, §11.5 y §15, §12.4, §12.5, §13.3). **Lo ya declarado no es hallazgo,** salvo que: su efecto medido sea mayor que el que se dice; quede del lado inseguro sin aviso; o el documento diga algo que el código no hace.
4. Busca sobre todo en los bordes: lo que las pruebas de la fase no cubren (otras geometrías, otras opciones, combinaciones con otras piezas del modelo).
5. Apunta también **lo que cuadra** (qué has comprobado y con qué tolerancia): hace falta para el veredicto.

**Gravedad:** grave = resultado erróneo que sale sin aviso en un caso que un usuario puede dibujar; medio = caso no cubierto, resultado dudoso o lado inseguro acotado; leve = sin efecto por defecto o documental.

## Reglas de trabajo

- **No toques nada del repo fuera de tu carpeta** `docs/fem3d/auditoria-4/<parcela>/`. Ahí van tus scripts (`.ts`, o `.py`) y tu `informe.md`. Ni commits, ni `git stash`, `checkout` o `reset`, ni regenerar referencias congeladas o fixtures, ni `bun run esquema`. Hay otras sesiones trabajando en el mismo árbol. No arregles nada: sólo se audita.
- Los scripts importan del repo por ruta relativa (`../../../../src/compilador/compilar.ts`) y se lanzan desde la raíz: `bun docs/fem3d/auditoria-4/<parcela>/x.ts`. Que impriman los números de la tabla de su hallazgo.
- Pruebas sueltas: `bunx vitest run <ruta>` (nunca `bun test`). No pases la batería entera.
- Windows con Git Bash: no uses heredocs para escribir ficheros (fallan); escribe con la herramienta Write. Comandos de más de 2 minutos, en segundo plano.
- Python de los oráculos: OpenSeesPy está en `.venv312` y PyNite en `.venv`. Mira cómo los lanzan `validacion/li/oraculo.ts`, `validacion/li/oraculo_cubierta.py` y `src/compilador/oraculo-li.test.ts`.
- Modelos de prueba ya hechos: `src/pruebas/cubiertas.ts` y `src/pruebas/rampas.ts`. Las pruebas de la fase (`src/compilador/inclinacion.test.ts`, `rampa.test.ts`, `franjas-li.test.ts`, `vientoSismoLI.test.ts`, `viguetasInclinadas.test.ts`, `src/comprobaciones/losasInclinadas.test.ts`, `src/agente/franjasLI.test.ts`, `src/visor/inclinada*.test.ts`, `src/editor/inclinada.test.ts`) enseñan cómo se usa la API (`compilar`, `calcular`, `Consultas`, `EsfuerzosFranjas`…). Los bancos, en `validacion/li/`.
- La máquina puede estar cargada por otras sesiones: no saques conclusiones de tiempos.

## Entrega

`docs/fem3d/auditoria-4/<parcela>/informe.md`, con:

- **Hallazgos,** numerados `<PARCELA>-<n>` (L1-1, L1-2…), cada uno con: título; CONFIRMADO o PLAUSIBLE; gravedad propuesta; dónde (`fichero:línea`); el escenario (lo que dibuja el usuario); lo medido (una tabla con los números del script y los de la cuenta de referencia); el lado (seguro o inseguro) y si hay algún aviso; el script que lo reproduce; y la corrección propuesta.
- **Lo que cuadra:** lo comprobado sin fallo, con su tolerancia y su script.
- **Lo que no has mirado.**

Y tu mensaje final al coordinador, de 500 palabras como mucho: la lista de hallazgos, una línea cada uno con su gravedad y su número clave, y en dos o tres líneas lo que cuadra y lo que no has mirado.
