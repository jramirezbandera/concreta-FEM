/**
 * L4: comprobar y armar las losas inclinadas, en modelos distintos de los de la prueba.
 *
 * De cada modelo y losa:
 *  1. proponer: ¿hay propuesta? ¿cumple? ¿algo sin refuerzo o pendiente?
 *  2. la frontera de pares, por fuerza bruta: la fila de flexión de cada grupo (macizas y ábacos: MRd(N);
 *     nervios: M + N·h/2) frente a todas las estaciones del grupo y todas las combinaciones de ELU, con
 *     `Consultas.demandasFranjaLosa`;
 *  3. (macizas) el modelo de dos capas, estación a estación y combinación a combinación, con los momentos
 *     y la membrana SIN pasar por Wood–Armer ni por n + |nxy|:
 *        capa inferior:  nL = n·αi + mx/z,   tL = nxy·αi + mxy/z   →  F = nL + |tL|
 *        capa superior:  nL = n·αs − mx/z,   tL = nxy·αs − mxy/z   →  F = nL + |tL|
 *     frente a lo que la comprobación le pide a esa capa: F_cod = máx(0, n + |nxy|)·α + WA/z.
 *     - F_cod ≥ F siempre que Wood–Armer no haya reducido el momento (rama «la otra dirección comprime»);
 *     - cuánto de más pide (la suma de las mayores de cada estación), sobre todo donde WA = 0 y la capa
 *       está en realidad comprimida por el momento.
 *
 *   bun docs/fem3d/auditoria-4/l4/losas.ts [filtro]
 */
import { cubierta, cubiertaConAcciones, piramide } from "../../../../src/pruebas/cubiertas.ts";
import { rampa } from "../../../../src/pruebas/rampas.ts";
import type { ModeloFisico } from "../../../../src/compilador/fisico.ts";
import type { Consultas } from "../../../../src/compilador/consultas.ts";
import { combinar } from "../../../../src/compilador/envolventes.ts";
import { proponerLosa } from "../../../../src/comprobaciones/armar/losas.ts";
import { armadoLosa, comprobarLosa, entradasLosa, seccionFranja } from "../../../../src/comprobaciones/comprobar/losas.ts";
import { capacidadFranja } from "../../../../src/comprobaciones/comprobar/muros.ts";
import { calcForjados } from "../../../../src/comprobaciones/concreta/lib/calculations/rcSlabs.ts";
import { areaBarrasForjado } from "../../../../src/comprobaciones/armado.ts";
import { woodArmer } from "../../../../src/dimensionado/woodArmer.ts";
import { cargada, demandas, elu, f1, f3, nucleo, resolver } from "./comun.ts";

await nucleo();
const filtro = process.argv[2];

const reticular = (f: ModeloFisico): ModeloFisico => ({ ...f, losas: f.losas!.map((l) => ({ ...l, espesor: 0.3, reticular: { intereje: 0.8, nervio: 0.12, capa: 0.05, abacosPilares: { lado: 2 } } })) }) as ModeloFisico;
/** Con viento a mano (un caso W con una puntual horizontal en la cumbrera), para que haya combinaciones con otra forma. */
const conViento = (f: ModeloFisico): ModeloFisico => {
  const g = cargada(f);
  return { ...g, casos: [...g.casos, { id: "W", accion: { tipo: "W", psi: "viento" } }], cargas: [...g.cargas!, { tipo: "puntual", id: "w", caso: "W", planta: "N1", x: 6, y: 6, F: [60, 25, 0] }] } as ModeloFisico;
};

const modelos: [string, ModeloFisico, string[]][] = [
  ["dos aguas 10 %", cargada(cubierta({ p: 0.1 })), ["A", "B"]],
  ["dos aguas 30 %, con viento a mano", conViento(cubierta({ p: 0.3 })), ["A", "B"]],
  ["dos aguas 60 %", cargada(cubierta({ p: 0.6 })), ["A"]],
  ["dos aguas 30 % girada 30°", cargada(cubierta({ p: 0.3, giro: 30, mover: [5, -3] })), ["A"]],
  ["con vigas 10 %", cargada(cubierta({ p: 0.1, vigas: true })), ["A"]],
  ["con vigas 30 %, con viento a mano", conViento(cubierta({ p: 0.3, vigas: true })), ["A"]],
  ["cuatro aguas 30 %", cargada(piramide(0.3)), ["F1", "F2"]],
  ["cuatro aguas 10 %", cargada(piramide(0.1)), ["F1"]],
  ["cuatro aguas 30 % con vigas", cargada(piramide(0.3, true)), ["F1"]],
  ["reticular 10 %", cargada(reticular(cubierta({ p: 0.1 }))), ["A"]],
  ["reticular 30 % con vigas", cargada(reticular(cubierta({ p: 0.3, vigas: true }))), ["A"]],
  ["dos aguas 30 %, viento y sismo del programa (2 plantas)", cubiertaConAcciones(0.3, false, 2), ["A"]],
];

function unaLosa(q: Consultas, id: string) {
  const E = elu(q);
  const d = demandas(q, id);
  const es = d.direcciones.flatMap((x) => x.estaciones);
  const tr = es.reduce((m, e) => Math.max(m, e.axil?.traccion ?? 0), 0);
  const co = es.reduce((m, e) => Math.max(m, e.axil?.compresion ?? 0), 0);
  const p = proponerLosa(d);
  console.log(`  losa ${id}: ${es.length} estaciones (${d.direcciones[0]!.sinValor + d.direcciones[1]!.sinValor} sin valor), ${E.factores.length} comb.; tracción máx ${f1(tr)}, compresión máx ${f1(co)} kN/m`);
  if (!p.armado) {
    console.log(`    SIN PROPUESTA: ${p.motivo}`);
    return;
  }
  const a = armadoLosa(p.armado);
  const c = comprobarLosa(d, a);
  const kg = (p.armado.refuerzos ?? []).reduce((m, r) => m + areaBarrasForjado(r.barras) * (r.s[1] - r.s[0]) * (r.t[1] - r.t[0]), 0) * 7.85e-3;
  console.log(
    `    propuesto: cumple=${c.cumple} (aprov. ${f3(c.aprovechamiento)}); refuerzos ${(p.armado.refuerzos ?? []).length} (${kg.toFixed(0)} kg); cercos ${(p.armado.cercos ?? []).length}; sinRefuerzo ${p.sinRefuerzo.length}${p.sinRefuerzo.length ? ": " + p.sinRefuerzo.map((x) => x.motivo.slice(0, 90)).join(" | ") : ""}; pendientes: ${c.pendientes.map((x) => x.motivo.slice(0, 90)).join(" | ") || "—"}`,
  );
  if (!c.cumple) for (const f of c.filas.filter((x) => x.estado === "fail").slice(0, 4)) console.log(`      falla ${f.id} ${f.seccion} ${f3(f.aprovechamiento)} ${f.franja ?? ""} s=${f.s ?? ""}: ${f.descripcion.slice(0, 80)}`);

  // ── 2. La frontera, por fuerza bruta ──────────────────────────────────────────────────────
  const pares = new Map<string, ReturnType<Consultas["demandasFranjaLosa"]>>();
  const de = (franja: string) => {
    if (!pares.has(franja)) pares.set(franja, q.demandasFranjaLosa(franja, E.factores));
    const r = pares.get(franja)!;
    if (!r.valido) throw new Error("sin pares");
    return r.valor;
  };
  let [filas, peorDif] = [0, 0];
  const grupos = entradasLosa(d, a);
  for (const g of grupos) {
    if (!g.entrada) continue;
    const res = calcForjados(g.entrada);
    for (const cara of ["inferior", "superior"] as const) {
      const arm = `${g.direccion === 1 ? "x" : "y"}-${cara === "inferior" ? "inf" : "sup"}`;
      const refs = JSON.stringify(cara === "inferior" ? g.inf : g.sup);
      const fila = c.filas.find((f) => f.id === `${arm}/bending` && f.seccion === g.seccion && JSON.stringify(f.refuerzos) === refs && g.estaciones.some((e) => e.franja === f.franja && e.s === f.s));
      let bruta = 0;
      if (g.seccion === "nervio") {
        const sec = cara === "inferior" ? res.vano : res.apoyo;
        for (const e of g.estaciones) {
          const x = de(e.franja)[e.indice]!;
          for (let k = 0; k < E.factores.length; k++) bruta = Math.max(bruta, ((x[cara][k]! + (Math.max(0, x.traccion[k]!) * d.espesor) / 2) * e.ancho) / sec.MRd);
        }
      } else {
        const s = seccionFranja(g.entrada.h, 25, 500, res, cara);
        const cap = new Map<number, ReturnType<typeof capacidadFranja>>();
        for (const e of g.estaciones) {
          const x = de(e.franja)[e.indice]!;
          for (let k = 0; k < E.factores.length; k++) {
            const [m, n] = [x[cara][k]!, Math.max(0, x.traccion[k]!)];
            if (!(m > 1e-9 || n > 1e-9)) continue;
            let cp = cap.get(n);
            if (!cp) cap.set(n, (cp = capacidadFranja(s, -n)));
            bruta = Math.max(bruta, cp.mode === "ok" && cp.MRd > 0 ? Math.max(m / cp.MRd, n / cp.NtRd) : Infinity);
          }
        }
      }
      const u = fila ? fila.aprovechamiento : 0;
      const dif = bruta === u ? 0 : Math.abs(bruta - u);
      if (bruta > 1e-9 || fila) filas++;
      if (dif > peorDif) peorDif = dif;
      if (dif > 1e-9) console.log(`      ¡DIFERENCIA! ${arm} ${g.seccion} refs ${refs}: fila ${fila ? f3(u) : "no hay"}, fuerza bruta ${f3(bruta)}`);
    }
  }
  console.log(`    frontera: ${filas} filas de flexión (${grupos.length} grupos) frente a la fuerza bruta de todas las combinaciones: mayor diferencia ${peorDif.toExponential(1)}`);

  // ── 3. Dos capas (macizas) ───────────────────────────────────────────────────────────────
  if (d.reticular) return;
  const h = 1000 * d.espesor;
  for (const k of [1, 2] as const) {
    const dir = d.direcciones[k - 1]!;
    const g0 = grupos.find((g) => g.direccion === k && g.entrada)!;
    const res = calcForjados(g0.entrada!);
    const [di, cs] = [res.vano.d, h - res.apoyo.d];
    const z = (di - cs) / 1000; // m
    const [ai, as] = [(h / 2 - cs) / (di - cs), (di - h / 2) / (di - cs)];
    const suma = { codInf: 0, capInf: 0, codSup: 0, capSup: 0 };
    let [reducidas, peorDeficit, peorDeficitRel, ceroCod, n] = [0, 0, 0, 0, 0];
    let peor = { deficit: 0, franja: "", s: 0, comb: "", mx: 0, my: 0, mxy: 0, n: 0, nxy: 0, wa: 0, cara: "" };
    for (const e of dir.estaciones) {
      const fr = q.franja(e.franja);
      if (!fr.valido) throw new Error("franja");
      const st = fr.valor.estaciones[e.indice]!;
      const x = de(e.franja)[e.indice]!;
      const m = { codInf: 0, capInf: 0, codSup: 0, capSup: 0 };
      for (let c2 = 0; c2 < E.factores.length; c2++) {
        const fac = E.factores[c2]!;
        if (fac.length * 3 !== st.medios.length) return void console.log("    (dos capas: con casos lógicos del programa no se combina a mano; se omite)");
        const [mx, my, mxy] = combinar(st.medios, 3, fac) as unknown as [number, number, number];
        const nn = combinar(st.axiles!, 1, fac)[0]!;
        const nxy = combinar(st.rasantes!, 1, fac)[0]!;
        const w = woodArmer(mx, my, mxy);
        const tr = Math.max(0, x.traccion[c2]!);
        const codInf = tr * ai + w.inferiorX / z;
        const codSup = tr * as + w.superiorX / z;
        const capInf = Math.max(0, nn * ai + mx / z + Math.abs(nxy * ai + mxy / z));
        const capSup = Math.max(0, nn * as - mx / z + Math.abs(nxy * as - mxy / z));
        m.codInf = Math.max(m.codInf, codInf);
        m.codSup = Math.max(m.codSup, codSup);
        m.capInf = Math.max(m.capInf, capInf);
        m.capSup = Math.max(m.capSup, capSup);
        n++;
        for (const [cara, cod, cap, wa, sinReducir] of [["inf", codInf, capInf, w.inferiorX, mx + Math.abs(mxy)], ["sup", codSup, capSup, w.superiorX, -mx + Math.abs(mxy)]] as const) {
          const reducida = sinReducir > wa + 1e-9 && sinReducir > 0;
          if (reducida) reducidas++;
          const deficit = cap - cod;
          if (deficit > 1e-6) {
            if (!reducida) console.log(`      ¡la comprobación pide MENOS que las dos capas sin que WA haya reducido! ${e.franja} s=${e.s} ${cara}: ${f1(cod)} < ${f1(cap)}`);
            if (deficit > peorDeficit) {
              peorDeficit = deficit;
              peor = { deficit, franja: e.franja, s: e.s, comb: E.nombres[c2]!, mx, my, mxy, n: nn, nxy, wa, cara };
            }
            if (cap > 20) peorDeficitRel = Math.max(peorDeficitRel, deficit / cap);
          }
          if (cap < 1e-6 && cod > 20) ceroCod++;
        }
      }
      for (const key of ["codInf", "capInf", "codSup", "capSup"] as const) suma[key] += m[key] * (e.b - e.a);
    }
    console.log(
      `    dos capas ${k === 1 ? "X" : "Y"} (z = ${(1000 * z).toFixed(0)} mm): Σ mayor F·largo — inferior: comprobación ${f1(suma.codInf)} / dos capas ${f1(suma.capInf)} = ×${f3(suma.codInf / Math.max(1e-9, suma.capInf))}; superior: ${f1(suma.codSup)} / ${f1(suma.capSup)} = ×${f3(suma.codSup / Math.max(1e-9, suma.capSup))}. Pares con la capa comprimida y > 20 kN/m pedidos: ${ceroCod} de ${2 * n}. WA reducido en ${reducidas}; mayor déficit ${f1(peorDeficit)} kN/m (rel. ${f3(peorDeficitRel)})${peorDeficit > 0 ? ` en ${peor.franja} s=${f1(peor.s)} ${peor.cara} ${peor.comb}: mx=${f1(peor.mx)} my=${f1(peor.my)} mxy=${f1(peor.mxy)} n=${f1(peor.n)} nxy=${f1(peor.nxy)} WA=${f1(peor.wa)}` : ""}`,
    );
  }
}

for (const [nombre, f, losas] of modelos) {
  if (filtro && !nombre.includes(filtro)) continue;
  console.log(`\n== ${nombre}`);
  try {
    const { c, q } = resolver(f);
    const av = c.diagnosticos.filter((d) => d.severidad === "aviso").map((d) => d.codigo);
    if (av.length) console.log(`  avisos de compilación: ${[...new Set(av)].join(", ")}`);
    for (const id of losas) unaLosa(q, id);
  } catch (e) {
    console.log(`  ERROR: ${(e as Error).message.slice(0, 300)}`);
  }
}

// La rampa (pocas estaciones exactas)
if (!filtro || "rampa".includes(filtro)) {
  console.log(`\n== rampa con pilares de lado y vigas`);
  try {
    const f0 = rampa({ pilaresLado: true, vigas: true });
    const ids = f0.losas!.map((l) => ({ losa: l.id, planta: l.planta }));
    const f: ModeloFisico = {
      ...f0,
      casos: [{ id: "G", pesoPropio: true, accion: { tipo: "G" } }, { id: "Q", accion: { tipo: "Q", psi: "uso-G" } }],
      cargas: ids.map((l, i) => ({ tipo: "superficie" as const, id: `q-${i}`, caso: "Q", planta: l.planta, losa: l.losa, q: [0, 0, -4] as [number, number, number] })),
      acciones: { imperfeccion: { aplicar: false } },
    } as ModeloFisico;
    const { q } = resolver(f);
    const d = demandas(q, "R");
    for (const dir of d.direcciones) {
      const tipos = new Map<string, number>();
      for (const e of dir.estaciones) tipos.set(e.tipo, (tipos.get(e.tipo) ?? 0) + 1);
      console.log(`  dirección ${dir.direccion}: ${dir.franjas.length} franjas, estaciones ${[...tipos].map(([t, n]) => `${t}: ${n}`).join(", ")}; sin valor ${dir.sinValor}`);
    }
    unaLosa(q, "R");
  } catch (e) {
    console.log(`  ERROR: ${(e as Error).message.slice(0, 400)}`);
  }
}
