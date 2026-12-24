/**
 * El armado de los pilares en el espacio: las barras y los cercos de su despiece (`despiecePilares.ts`),
 * cada uno en el sitio que tiene en la sección (`seccionPilarArmada`). Puro.
 *
 * - Las barras que suben a la planta de encima se meten hacia dentro en el canto del forjado, para
 *   solaparse junto a las de arriba y no dentro de ellas. Lo mismo las esperas.
 * - Las que acaban llevan su patilla hacia dentro del pilar o, si ahí se sale, hacia donde haya forjado o
 *   viga; las esperas del arranque, hacia fuera.
 * - Los cercos, los del tramo libre: los del nudo no están en el despiece.
 */
import type { ArmadoProyecto } from "../../agente/armaduraBase.ts";
import type { ObraProyecto } from "../../agente/obra.ts";
import type { Consultas } from "../../compilador/consultas.ts";
import type { ModeloFisico, Pilar, Vec2 } from "../../compilador/fisico.ts";
import { cotaPlano, inclinacionFisico } from "../../compilador/inclinacion.ts";
import { distanciaASegmento, puntoEnRegion } from "../../compilador/poligonos.ts";
import { ejeSeccion } from "../../compilador/puntoFijo.ts";
import { anchoViga } from "../../agente/render/modelo.ts";
import { DATOS_ARMADO } from "../../comprobaciones/armado.ts";
import { alModulo } from "../../comprobaciones/despieceMuros.ts";
import type { GrupoTramo, TramoDespiece } from "../../comprobaciones/despiecePilares.ts";
import { alzadoPilar, seccionPilarArmada, type BarraSeccion } from "../../comprobaciones/dibujoArmado.ts";
import { ejePieza, interioresPilar } from "../../comprobaciones/interiores.ts";
import { pilaresDespiezados } from "../../planos/pilares.ts";
import { repartidos, type Barra3D, type V3 } from "./espacio.ts";

const GRUPOS: readonly GrupoTramo[] = ["anillo", "esquinas", "caraB", "caraH"];
const CARAS: Record<GrupoTramo, number> = { anillo: 1, esquinas: 1, caraB: 2, caraH: 2 };
const LADOS_CERCO = 20;

/** Las barras de un grupo en la sección, por caras. */
function porCaras(xs: readonly BarraSeccion[], k: GrupoTramo): BarraSeccion[][] {
  const suyas = xs.filter((b) => b.grupo === k);
  const n = suyas.length / CARAS[k];
  return Array.from({ length: CARAS[k] }, (_, c) => suyas.slice(c * n, (c + 1) * n));
}

/** Un punto de la sección (mm) metido `m` mm hacia su centro. */
const adentro = (x: number, y: number, m: number): [number, number] => {
  const l = Math.hypot(x, y);
  return l > 1e-6 ? [x - (x / l) * m, y - (y / l) * m] : [x + m, y];
};

export function barrasPilares(q: Consultas, f: ModeloFisico, armado: ArmadoProyecto | undefined, obra: ObraProyecto | undefined): Barra3D[] {
  const rec = { ...DATOS_ARMADO, ...obra?.armado }.recubrimiento;
  const r: Barra3D[] = [];
  const porId = new Map((f.pilares ?? []).map((p) => [p.id, p]));
  const inc = inclinacionFisico(f);
  const anchos = new Map((f.vigas ?? []).map((v) => [v.id, anchoViga(f.secciones.find((s) => s.id === v.seccion))]));
  /** ¿Hay forjado o viga en ese punto de la planta? */
  const hayForjado = (planta: string, q: Vec2): boolean =>
    [...(f.losas ?? []), ...(f.panos ?? [])].some((l) => l.planta === planta && puntoEnRegion(q, { contorno: l.contorno, huecos: l.huecos ?? [] })) ||
    (f.vigas ?? []).some((v) => v.planta === planta && v.puntos.slice(1).some((b, i) => distanciaASegmento(q, v.puntos[i]!, b) < anchos.get(v.id)! / 2 - 1e-3));
  for (const x of pilaresDespiezados(q, f, armado, obra)) {
    if (!x.armado) continue;
    const p = porId.get(x.id) as Pilar;
    const g = ((p.giro ?? 0) * Math.PI) / 180;
    const [c, s] = [Math.cos(g), Math.sin(g)];
    const tramos = [...x.tramos].reverse();
    const ejes = tramos.map((t) => ejeSeccion(p, f.secciones.find((y) => y.id === t.seccion)));
    /** De la sección del tramo i (mm) al modelo. */
    const en = (i: number, u: number, v: number, z: number): V3 => [ejes[i]![0] + (u * c - v * s) / 1000, ejes[i]![1] + (u * s + v * c) / 1000, z];
    const secciones = x.datos.map((t) => (t.seccion && t.armado ? seccionPilarArmada(t.seccion, t.armado, rec) : null));
    const planta = (i: number) => tramos[i]!.cabeza;
    /** Los faldones que le caen encima a la cabeza del tramo i. */
    const planos = (i: number) =>
      inc.hay ? (f.losas ?? []).filter((l) => l.planta === planta(i) && inc.plano(l.id) && !inc.esRampa(l.id) && (puntoEnRegion(ejes[i]!, { contorno: l.contorno, huecos: [] }) || l.contorno.some((b, j) => distanciaASegmento(ejes[i]!, l.contorno[(j + l.contorno.length - 1) % l.contorno.length]!, b) < 0.05))).map((l) => inc.plano(l.id)!) : [];
    const poner = (i: number, d: number, grupo: Barra3D["grupo"], ps: V3[], cerrada = false) => r.push({ p: ps, ...(cerrada ? { cerrada: true as const } : {}), d, grupo, pieza: x.id, tipo: "pilar", planta: planta(i) });

    // ─── Las esperas del arranque ───
    const S0 = secciones[0];
    if (S0 && x.datos[0]) {
      const z0 = x.cotas[0]!.base;
      for (const b of x.despiece.esperas) {
        const pata = b.patilla ?? 0;
        const recto = b.largo - pata;
        const sobre = alModulo(x.datos[0].solapes[mayorDe(x.datos[0])] ?? 0);
        for (const y of porCaras(S0.barras, b.grupo).flat()) {
          const [u, v] = adentro(y.x, y.y, b.diametro + 2);
          const [fu, fv] = adentro(y.x, y.y, b.diametro + 2 - 1000 * pata);
          const zb = z0 + sobre - recto;
          poner(0, b.diametro, "esperas", [...(pata > 0 ? [en(0, fu, fv, zb)] : []), en(0, u, v, zb), en(0, u, v, z0 + sobre)]);
        }
      }
    }

    x.datos.forEach((t, i) => {
      const S = secciones[i];
      const d = x.despiece.tramos[i]!;
      const { base, pie } = x.cotas[i]!;
      const z1 = base + t.altura;
      const canto = Math.max(t.altura - (pie - base) - t.libre, 0.05);
      const A = secciones[i + 1] ?? null;
      for (const k of GRUPOS) {
        const caras = S ? porCaras(S.barras, k) : [];
        const arriba = A ? porCaras(A.barras, k) : [];
        const n = caras[0]?.length ?? 0;
        const nA = arriba[0]?.length ?? 0;
        const suyas = d.barras.filter((b) => b.grupo === k);
        const sube = suyas.find((b) => b.que !== "acaba" && !b.patilla);
        const acaba = suyas.find((b) => b.patilla);
        const pasan = sube ? sube.n / CARAS[k] : 0;
        const [deAqui, alli] = [repartidos(pasan, n), repartidos(pasan, nA)];
        caras.forEach((cara, w) => {
          if (sube)
            deAqui.forEach((j, m) => {
              const y = cara[j]!;
              const z = arriba[w]?.[alli[m]!];
              const [u, v] = z ? adentro(z.x, z.y, (sube.diametro + z.diametro) / 2 + 2) : [y.x, y.y];
              poner(i, sube.diametro, "pilar", [en(i, y.x, y.y, base), en(i, y.x, y.y, z1 - canto), en(z ? i + 1 : i, u, v, z1), en(z ? i + 1 : i, u, v, base + sube.largo)]);
            });
          if (acaba)
            cara.forEach((y, j) => {
              if (deAqui.includes(j)) return;
              const pata = 1000 * acaba.patilla!;
              const salidas = [adentro(y.x, y.y, pata), ...([[-Math.sign(y.x) || 1, 0], [0, -Math.sign(y.y) || 1], [Math.sign(y.x) || -1, 0], [0, Math.sign(y.y) || -1]] as const).map(([a, b]): [number, number] => [y.x + a * pata, y.y + b * pata])];
              const [u, v] = salidas.find((w) => hayForjado(planta(i), en(i, ...w, 0).slice(0, 2) as unknown as Vec2)) ?? salidas[0]!;
              // Bajo un faldón, por debajo de su plano en las dos puntas
              const zf = Math.min(z1 - rec / 1000, ...planos(i).flatMap((o) => [en(i, y.x, y.y, 0), en(i, u, v, 0)].map((w) => cotaPlano(o, w[0], w[1]) - (rec / 1000) * Math.hypot(1, o.gx, o.gy))));
              poner(i, acaba.diametro, "pilar", [en(i, y.x, y.y, base), en(i, y.x, y.y, zf), en(i, u, v, zf)]);
            });
        });
        // Las esperas del tramo de encima que no vienen de éste
        const e = d.esperas.find((b) => b.grupo === k);
        if (e && A)
          arriba.forEach((cara) =>
            cara.forEach((y, j) => {
              if (alli.includes(j)) return;
              const [u, v] = adentro(y.x, y.y, e.diametro + 2);
              const lb = alModulo(t.anclajes[e.diametro] ?? 0);
              poner(i, e.diametro, "esperas", [en(i + 1, u, v, z1 - lb), en(i + 1, u, v, z1 - lb + e.largo)]);
            }),
          );
      }
      if (!t.seccion || !S || !(t.libre > 0)) return;

      // ─── Los cercos ───
      const piezas = interioresPilar(t.seccion, t.armado, rec)?.piezas ?? [];
      for (const z of alzadoPilar(t.seccion, t.libre, t.armado, t.solapes, t.zonaSismo).zonas) {
        if (!z.cercos) continue;
        const o = z.cercos.diametro;
        const fuera: [number, number][] =
          "D" in t.seccion
            ? Array.from({ length: LADOS_CERCO }, (_, m) => {
                const R = (t.seccion as { D: number }).D / 2 - rec - o / 2;
                return [R * Math.cos((2 * Math.PI * m) / LADOS_CERCO), R * Math.sin((2 * Math.PI * m) / LADOS_CERCO)];
              })
            : rectangulo(t.seccion.h / 2 - rec - o / 2, t.seccion.b / 2 - rec - o / 2);
        for (const h of z.posiciones) {
          poner(i, o, "cercos", fuera.map(([u, v]) => en(i, u, v, pie + h)), true);
          // Los de dentro, encima del de fuera
          piezas.forEach((w, m) => {
            const e = ejePieza(w, t.seccion as { b: number; h: number }, o, rec);
            poner(i, o, "cercos", e.puntos.map(([u, v]) => en(i, u, v, pie + h + ((m + 1) * o) / 1000)), e.cerrada);
          });
        }
      }
    });
  }
  return r;
}

const rectangulo = (a: number, b: number): [number, number][] => [[-a, -b], [a, -b], [a, b], [-a, b]];
const mayorDe = (t: TramoDespiece): number => Math.max(0, t.armado?.anillo?.diametro ?? 0, t.armado?.esquinas ?? 0, t.armado?.caraB?.n ? t.armado.caraB.diametro : 0, t.armado?.caraH?.n ? t.armado.caraH.diametro : 0);
