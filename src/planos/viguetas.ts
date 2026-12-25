/**
 * Fase PL (`docs/fem3d/planos.md` §19): la lámina de los forjados de viguetas de hormigón y de chapa
 * colaborante de una planta. Sobre su fondo, las viguetas, los negativos de cada apoyo (una barra tipo y el
 * ancho en que se reparte), las filas de puntales y, en cada forjado, lo que lleva; al lado, su sección con las
 * barras en su sitio. Qué barras hay y hasta dónde llegan lo dice `despieceViguetas`.
 */
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import type { ObraProyecto } from "../agente/obra.ts";
import { etiquetaPano } from "../agente/render/modelo.ts";
import { DATOS_ARMADO, type ArmadoChapa, type ArmadoViguetas } from "../comprobaciones/armado.ts";
import { barrasEnCapa, barrasEnNervio } from "../comprobaciones/dibujoViguetas.ts";
import { despieceViguetas, type DespieceViguetas, type NegativosApoyo, type PanoArmado } from "../comprobaciones/despieceViguetas.ts";
import type { LineaRefuerzo } from "../comprobaciones/despieceLosas.ts";
import type { Consultas } from "../compilador/consultas.ts";
import type { ModeloFisico, PanoUnidireccional } from "../compilador/fisico.ts";
import { inclinacionFisico } from "../compilador/inclinacion.ts";
import { puntoEnRegion, type Region } from "../compilador/poligonos.ts";
import { cantoDePano, materialDePano, seccionDePano } from "../compilador/vigueta.ts";
import { AVISO_FABRICANTE, fichaDeChapa, lineaChapa } from "../secciones/chapas.ts";
import { cajaDe, esquinasTexto, type OrigenPlano, type Primitiva, type Vec2 } from "./dibujo.ts";
import { claveLosa } from "./estado.ts";
import type { Cuadro, FilaCuadro } from "./formato.ts";
import { apoyosPlanta, dibujarBarras, patillaDeObra, textoRefuerzo, type ArmadoDibujado } from "./forjados.ts";
import { SIMBOLO_PENDIENTE, TEXTO_PENDIENTE, type LaminaForjado } from "./laminasForjados.ts";
import { cuadroAcero } from "./laminasPilares.ts";
import { LETRA, replanteo, textoPendiente } from "./replanteo.ts";
import { bloque, type Sitio } from "./rotulos.ts";

/** mm de papel por mm real, en las secciones de los cuadros (1:10). */
const K_SECCION = 0.1;
const RAD = Math.PI / 180;

type Contexto = { f: ModeloFisico; q: Consultas; armado?: ArmadoProyecto | undefined; obra?: ObraProyecto | undefined; planta: string; nombre: string; escala: number; despiece?: boolean; material: (id: string) => string };

const coma = (x: number, d = 1) => x.toFixed(d).replace(/\.0+$/, "").replace(".", ",");
const mmACm = (x: number) => coma(x / 10);
const dato = (nombre: string, valor: string): FilaCuadro => ({ tipo: "dato", nombre, valor });
const regionDe = (p: Pick<PanoUnidireccional, "contorno" | "huecos">): Region => ({ contorno: p.contorno as Vec2[], huecos: (p.huecos ?? []) as Vec2[][] });

/** Los forjados de viguetas de hormigón o de chapa de un modelo: los que llevan armado, y por qué los demás no se dibujan. */
export function panosArmables(f: ModeloFisico, armado: ArmadoProyecto | undefined): { armados: { pano: PanoUnidireccional; armado: PanoArmado["armado"] }[]; sinArmado: string[]; sinVigueta: string[] } {
  const r: ReturnType<typeof panosArmables> = { armados: [], sinArmado: [], sinVigueta: [] };
  for (const pano of f.panos ?? []) {
    if (materialDePano(f, pano)?.tipo !== "hormigon") continue;
    if (seccionDePano(f, pano)?.forma !== "T") {
      r.sinVigueta.push(pano.id);
      continue;
    }
    const a = pano.chapa ? armado?.chapas?.[pano.id] : armado?.viguetas?.[pano.id];
    if (!a) r.sinArmado.push(pano.id);
    else r.armados.push({ pano, armado: pano.chapa ? { tipo: "chapas", a: a as ArmadoChapa } : { tipo: "viguetas", a: a as ArmadoViguetas } });
  }
  return r;
}

/** Lo que lleva cada forjado, para su despiece. */
export function panosArmados(f: ModeloFisico, armado: ArmadoProyecto | undefined, planta: string): PanoArmado[] {
  const suyos = panosArmables(f, armado).armados.filter((x) => x.pano.planta === planta);
  if (!suyos.length) return [];
  const apoyos = apoyosPlanta(f, planta);
  const inc = inclinacionFisico(f);
  const todos = [...(f.losas ?? []), ...(f.panos ?? []).filter((p) => materialDePano(f, p)?.tipo === "hormigon")].filter((x) => x.planta === planta);
  return suyos.flatMap(({ pano, armado: a }): PanoArmado[] => {
    const [canto, m] = [cantoDePano(f, pano), materialDePano(f, pano)];
    if (canto === null || m?.tipo !== "hormigon") return [];
    const plano = inc.plano(pano.id);
    const g = pano.direccion * RAD;
    return [
      {
        pano,
        canto,
        fck: m.fck,
        armado: a,
        ...(plano ? { escala: Math.hypot(1, plano.gx * Math.cos(g) + plano.gy * Math.sin(g)) } : {}),
        vecinas: todos.filter((o) => o.id !== pano.id && Math.abs((o.desnivel ?? 0) - (pano.desnivel ?? 0)) < 0.02).map(regionDe),
        apoyos,
      },
    ];
  });
}

const deArmado = (x: Pick<PanoArmado, "pano" | "armado">, ruta?: string): OrigenPlano => ({ tipo: "armado", de: x.armado.tipo, partes: [{ pieza: x.pano.id, clave: `${x.pano.id}/viguetas` }], ...(ruta ? { ruta } : {}) });

/** «1Ø16 en 7 viguetas L=260», «28Ø10c/20 L=240». */
function textoNegativos(n: NegativosApoyo, g: readonly LineaRefuerzo[]): string {
  if (n.tipo === "chapas") return textoRefuerzo(n.r, g);
  // (como el de un nervio, pero dicho de las viguetas)
  return textoRefuerzo(n.r, g).replace(/^(\d+) nervios: (\d+Ø\d+)/, "$2 en $1 viguetas");
}

/** Lo que lleva un forjado, en dos o tres líneas. */
function lineasPano(f: ModeloFisico, x: PanoArmado): string[] {
  const { nombre, ...sin } = x.pano;
  const [id, ...resto] = etiquetaPano(sin, seccionDePano(f, sin)).split(" · ");
  const cabeza = [nombre ?? id!, ...resto].join(" · ");
  if (x.armado.tipo === "chapas") {
    const { malla, puntales } = x.armado.a;
    return [cabeza, `malla Ø${malla.diametro}c/${mmACm(malla.separacion)}`, puntales ? `${puntales} ${puntales === 1 ? "puntal" : "puntales"} por vano` : "sin puntales"];
  }
  const { inferior, montaje, cercos } = x.armado.a;
  return [cabeza, `inferior ${inferior.n}Ø${inferior.diametro} por vigueta`, ...(montaje || cercos ? [[montaje ? `montaje ${montaje.n}Ø${montaje.diametro}` : "", cercos ? `cØ${cercos.diametro}c/${mmACm(cercos.separacion)}` : ""].filter(Boolean).join(", ")] : [])];
}

export function dibujoViguetas(f: ModeloFisico, planta: string, escala: number, panos: readonly PanoArmado[], d: DespieceViguetas): ArmadoDibujado {
  let pisan = 0;
  const por = new Map(panos.map((x) => [x.pano.id, x]));
  const r = replanteo(f, undefined, planta, escala, [], (c) => {
    const { k } = c;
    for (const x of d.panos)
      c.marcar(deArmado(por.get(x.id)!), () => {
        if (x.tipo === "viguetas") for (const e of x.ejes) c.linea("viguetas", e, false, 0.2);
        for (const l of x.puntales) c.linea("puntales", l, false, 0.4);
      });
    const rotular = dibujarBarras(
      c,
      f,
      d.negativos.map((n) => ({ r: n.r, de: deArmado(por.get(n.panos[0]!)!, "negativos"), todas: false, negativos: true as const, texto: (g) => textoNegativos(n, g), que: `de unos negativos de ${n.panos.join(" y ")}` })),
    );
    return () => {
      pisan += rotular();
      // Lo de cada forjado cabe en más sitios: después, y sin pegarse a lo de sus barras
      const holgado = (t: (typeof c.textos)[number]) => t.tipo !== "texto" || !c.col.pisa(esquinasTexto(t, k, 2));
      for (const x of panos)
        c.marcar(deArmado(x), () => {
          const region = regionDe(x.pano);
          const caja = cajaDe(x.pano.contorno);
          const lineas = lineasPano(f, x).map((texto, i) => ({ texto, h: i ? LETRA.seccion : LETRA.forjado, ...(i ? {} : { negrita: true }) }));
          const [cx, cy, L] = [(caja[0] + caja[2]) / 2, (caja[1] + caja[3]) / 2, Math.hypot(caja[2] - caja[0], caja[3] - caja[1])];
          const giro = (((Math.round(x.pano.direccion) % 180) + 180) % 180) > 45 && (((Math.round(x.pano.direccion) % 180) + 180) % 180) < 135 ? 90 : 0;
          const sitios: Sitio[] = [];
          const N = 21;
          // En horizontal o, si no cabe entre las barras, a lo largo de las viguetas
          for (const [g, mas] of [[0, 0], [giro, 2]] as const)
            for (let i = 1; i < N; i++)
              for (let j = 1; j < N; j++) {
                const q: Vec2 = [caja[0] + ((caja[2] - caja[0]) * i) / N, caja[1] + ((caja[3] - caja[1]) * j) / N];
                const ts = bloque(q, lineas, k, { h: "centro", ...(g ? { giro: g } : {}) });
                if (ts.some((t) => c.col.caja(t).some((v) => !puntoEnRegion(v, region)))) continue;
                sitios.push({ textos: ts, coste: mas + (ts.every(holgado) ? 0 : 2) + (2 * Math.hypot(q[0] - cx, q[1] - cy)) / L });
              }
          sitios.sort((a, b) => a.coste! - b.coste!);
          const antes = c.avisos.length;
          c.poner(sitios.length ? sitios : [{ textos: bloque([cx, cy], lineas, k, { h: "centro" }) }], `del forjado ${x.pano.id}`);
          pisan += c.avisos.length - antes;
        });
    };
  });
  return { dibujo: { ...r.dibujo, id: `armado-${planta}-viguetas` }, avisos: r.avisos, pisan };
}

// ─── Las secciones ──────────────────────────────────────────────────────────────────────────

const linea = (capa: Extract<Primitiva, { tipo: "linea" }>["capa"], puntos: Vec2[], cerrada = false): Primitiva => ({ tipo: "linea", capa, puntos, ...(cerrada ? { cerrada } : {}) });
const texto = (p: Vec2, t: string, o: Partial<Extract<Primitiva, { tipo: "texto" }>> = {}): Primitiva => ({ tipo: "texto", capa: "texto", p, texto: t, h: 1.7, anclaH: "centro", ...o });

/** La vigueta de un forjado sobre un apoyo y en el centro del vano, a 1:10, en `ancho` mm. */
function seccionViguetas(f: ModeloFisico, x: PanoArmado & { armado: { tipo: "viguetas" } }, recubrimiento: number, ancho: number): FilaCuadro | null {
  const s = seccionDePano(f, x.pano);
  if (s?.forma !== "T") return null;
  const g = { bf: 1000 * s.bf, hf: 1000 * s.hf, bw: 1000 * s.bw, h: 1000 * s.h };
  const { inferior, negativos, montaje, cercos } = x.armado.a;
  const rec = recubrimiento + (cercos?.diametro ?? 0);
  const arriba = [...(montaje ? [montaje] : []), ...(negativos ? [negativos] : [])];
  const enCapa = arriba.length > 0 && rec + Math.max(...arriba.map((b) => b.diametro)) <= g.hf;
  const alto = g.h * K_SECCION;
  const y0 = 5;
  const P: Primitiva[] = [];
  const mitad = ancho / 2;
  const ala = Math.min(g.bf * K_SECCION, mitad - 8);
  for (const apoyo of [true, false]) {
    const xc = apoyo ? mitad / 2 + 2 : mitad + mitad / 2;
    const X = (v: number) => xc + v * K_SECCION;
    const Y = (v: number) => y0 + alto - v * K_SECCION;
    const nervio = g.bw / 2;
    const b = ala / 2 / K_SECCION;
    P.push(linea("vigas", [[X(-b), Y(0)], [X(b), Y(0)]]));
    P.push(linea("vigas", [[X(-b), Y(g.hf)], [X(-nervio), Y(g.hf)], [X(-nervio), Y(g.h)], [X(nervio), Y(g.h)], [X(nervio), Y(g.hf)], [X(b), Y(g.hf)]]));
    if (cercos) {
      const e = recubrimiento + cercos.diametro / 2;
      P.push(linea("cercos", [[X(-nervio + e), Y(e)], [X(nervio - e), Y(e)], [X(nervio - e), Y(g.h - e)], [X(-nervio + e), Y(g.h - e)]], true));
    }
    const sup = [...(montaje ? [{ b: montaje, ruta: "montaje" }] : []), ...(apoyo && negativos ? [{ b: negativos, ruta: "negativos" }] : [])];
    const barras = [...barrasEnNervio([{ b: inferior, ruta: "inferior" }], g, rec, "inferior").barras, ...(enCapa ? barrasEnCapa(sup, g.bw, rec) : barrasEnNervio(sup, g, rec, "superior").barras)];
    for (const q of barras) {
      const r = Math.max(0.45, (q.diametro / 2) * K_SECCION);
      P.push({ tipo: "relleno", capa: "armadura", anillos: [Array.from({ length: 12 }, (_, i): Vec2 => [X(q.x) + r * Math.cos((i * Math.PI) / 6), Y(q.y) + r * Math.sin((i * Math.PI) / 6)])] });
    }
    P.push(texto([xc, y0 + alto + 1.6], apoyo ? "Sobre los apoyos" : "En el vano"));
    P.push({ tipo: "cota", capa: "cotas", a: [X(-nervio), Y(g.h)], b: [X(nervio), Y(g.h)], por: [X(0), y0 - 3], texto: mmACm(g.bw), h: 1.6 });
    if (apoyo) {
      P.push({ tipo: "cota", capa: "cotas", a: [X(-b), Y(g.h)], b: [X(-b), Y(g.hf)], por: [X(-b) - 2.5, 0], texto: mmACm(g.h - g.hf), h: 1.6, sinReferencias: true });
      P.push({ tipo: "cota", capa: "cotas", a: [X(-b), Y(g.hf)], b: [X(-b), Y(0)], por: [X(-b) - 2.5, 0], texto: mmACm(g.hf), h: 1.6, sinReferencias: true });
    }
  }
  return { tipo: "dibujo", dibujo: P, alto: y0 + alto + 5 };
}

/** Un trozo del forjado de chapa a través de sus nervios, a 1:10. */
function seccionChapa(x: PanoArmado & { armado: { tipo: "chapas" } }, recubrimiento: number, ancho: number): FilaCuadro | null {
  const ficha = x.pano.chapa ? fichaDeChapa(x.pano.chapa) : undefined;
  if (!ficha) return null;
  const h = 1000 * x.canto;
  const { malla, negativos } = x.armado.a;
  const [x0, y0] = [8, 2];
  const W = (ancho - x0 - 2) / K_SECCION;
  const X = (v: number) => x0 + v * K_SECCION;
  const Y = (v: number) => y0 + v * K_SECCION;
  const punto = (px: number, py: number, o: number): Primitiva => {
    const r = Math.max(0.4, (o / 2) * K_SECCION);
    return { tipo: "relleno", capa: "armadura", anillos: [Array.from({ length: 12 }, (_, i): Vec2 => [X(px) + r * Math.cos((i * Math.PI) / 6), Y(py) + r * Math.sin((i * Math.PI) / 6)])] };
  };
  const cada = (s: number, desde: number) => Array.from({ length: Math.floor((W - desde) / s) + 1 }, (_, i) => desde + i * s);
  const yM = h - recubrimiento - malla.diametro / 2;
  const P: Primitiva[] = [
    linea("vigas", [[X(0), Y(h)], [X(W), Y(h)]]),
    linea("armadura", lineaChapa(ficha, W).map(([a, b]): Vec2 => [X(a), Y(b)])),
    // La malla: sus barras a lo largo, de punta, y las otras, vistas
    linea("cercos", [[X(0), Y(yM - malla.diametro)], [X(W), Y(yM - malla.diametro)]]),
    ...cada(malla.separacion, malla.separacion / 2).map((v) => punto(v, yM, malla.diametro)),
    ...(negativos ? cada(negativos.separacion, negativos.separacion / 2 + 25).map((v) => punto(v, yM - 1.5 * malla.diametro - negativos.diametro / 2, negativos.diametro)) : []),
    { tipo: "cota", capa: "cotas", a: [X(0), Y(0)], b: [X(0), Y(h)], por: [X(0) - 3, 0], texto: mmACm(h), h: 1.6 },
  ];
  return { tipo: "dibujo", dibujo: P, alto: y0 + h * K_SECCION + 3 };
}

// ─── La lámina ──────────────────────────────────────────────────────────────────────────────

export function laminasViguetas(c: Contexto): LaminaForjado[] {
  const panos = panosArmados(c.f, c.armado, c.planta);
  if (!panos.length) return [];
  const datos = { ...DATOS_ARMADO, ...c.obra?.armado };
  const d = despieceViguetas(c.q, panos, c.obra?.armado);
  const dibujado = dibujoViguetas(c.f, c.planta, c.escala, panos, d);
  const [deViguetas, deChapa] = [panos.some((x) => x.armado.tipo === "viguetas"), panos.some((x) => x.armado.tipo === "chapas")];
  const que = deViguetas && deChapa ? "forjados de viguetas y de chapa" : deChapa ? "forjados de chapa colaborante" : "forjados de viguetas";
  const inc = inclinacionFisico(c.f);
  const conPatilla = [...new Set(d.negativos.filter((n) => n.r.lineas.some((l) => l.tramos.some((t) => t.patillas.some((p) => p > 0)))).map((n) => n.r.diametro))].sort((a, b) => a - b);
  // Los que son iguales, un solo cuadro
  const grupos = new Map<string, PanoArmado[]>();
  for (const x of panos) {
    const { fijas: _, ...a } = x.armado.a;
    const s = seccionDePano(c.f, x.pano);
    const clave = JSON.stringify([a, x.pano.chapa ?? null, s && "bf" in s ? [s.bf, s.hf, s.bw, s.h] : null, x.pano.intereje, materialDePano(c.f, x.pano)?.id]);
    grupos.set(clave, [...(grupos.get(clave) ?? []), x]);
  }
  const ancho = 84;
  const secciones = [...grupos.values()].map((xs): Cuadro => {
    const x = xs[0]!;
    const nombres = `${xs.length > 1 ? "Forjados" : "Forjado"} ${xs.map((y) => y.pano.id).join(", ")}`;
    const m = materialDePano(c.f, x.pano)!;
    if (x.armado.tipo === "chapas") {
      const { malla, negativos, puntales } = x.armado.a;
      const ch = x.pano.chapa!;
      const s = seccionChapa(x as Parameters<typeof seccionChapa>[0], datos.recubrimiento, ancho);
      return {
        titulo: `${nombres} · 1:10`,
        filas: [
          ...(s ? [s] : []),
          dato("Chapa", `${ch.perfil} de ${coma(ch.espesor, 2)} mm`),
          dato("Canto", `${mmACm(1000 * x.canto)} cm`),
          dato("Hormigón", c.material(m.id)),
          dato("Malla de arriba", `Ø${malla.diametro}c/${mmACm(malla.separacion)}, en las dos direcciones`),
          ...(negativos ? [dato("Negativos", `Ø${negativos.diametro}c/${mmACm(negativos.separacion)} sobre los apoyos`)] : []),
          dato("Puntales", puntales ? `${puntales} por vano, hasta que fragüe` : "no hacen falta"),
        ],
      };
    }
    const { inferior, negativos, montaje, cercos } = x.armado.a;
    const s = seccionViguetas(c.f, x as Parameters<typeof seccionViguetas>[1], datos.recubrimiento, ancho);
    return {
      titulo: `${nombres} · 1:10`,
      filas: [
        ...(s ? [s] : []),
        dato("Intereje", `${mmACm(1000 * x.pano.intereje)} cm`),
        dato("Hormigón", c.material(m.id)),
        dato("Inferior", `${inferior.n}Ø${inferior.diametro} por vigueta, de apoyo a apoyo`),
        ...(negativos ? [dato("Negativos", `${negativos.n}Ø${negativos.diametro} por vigueta`)] : []),
        ...(montaje ? [dato("Montaje", `${montaje.n}Ø${montaje.diametro} por vigueta, corrido`)] : []),
        dato("Cercos o celosía", cercos ? `cØ${cercos.diametro}c/${mmACm(cercos.separacion)}, de dos ramas` : "no hacen falta"),
      ],
    };
  });
  const barras = d.negativos.length > 0;
  const simbolos: FilaCuadro[] = [
    ...(deViguetas ? [{ tipo: "simbolo" as const, dibujo: [0.5, 2.5, 4.5].map((y) => linea("viguetas", [[0, y], [10, y]])), texto: "Las viguetas, por su eje" }] : []),
    ...(barras
      ? [{ tipo: "simbolo" as const, dibujo: [linea("armadura", [[0, 2.5], [10, 2.5]]), linea("reparto", [[5, 0], [5, 5]]), linea("reparto", [[4.2, 0], [5.8, 0]]), linea("reparto", [[4.2, 5], [5.8, 5]]), { tipo: "circulo", capa: "reparto", c: [5, 2.5], r: 0.5 } as Primitiva], texto: "Uno de los negativos y, en perpendicular, el ancho en que van todos los iguales" }]
      : []),
    ...(conPatilla.length ? [{ tipo: "simbolo" as const, dibujo: [linea("armadura", [[0, 1.5], [0, 3.5], [10, 3.5]])], texto: "Negativo con patilla, dibujada abatida: es vertical, hacia abajo" }] : []),
    ...(d.panos.some((x) => x.puntales.length) ? [{ tipo: "simbolo" as const, dibujo: [linea("puntales", [[0, 2.5], [10, 2.5]])], texto: "Fila de puntales mientras fragua el hormigón" }] : []),
    ...(panos.some((x) => x.pano.plano) ? [{ tipo: "simbolo" as const, dibujo: SIMBOLO_PENDIENTE, texto: TEXTO_PENDIENTE }] : []),
  ];
  const kg = new Map<number, number>();
  for (const n of d.negativos) kg.set(n.r.diametro, (kg.get(n.r.diametro) ?? 0) + n.r.kg);
  const notas = [
    ...(barras ? ["L es el largo de cada negativo con sus patillas, en cm. La cota junto a la barra: lo que pasa a cada lado del eje de su apoyo."] : []),
    ...(barras && deViguetas ? ["«1Ø16 en 7 viguetas»: una barra sobre cada una de las siete."] : []),
    ...(deViguetas ? ["La posición de las viguetas es la del cálculo: la primera, a un intereje del borde en que empieza el forjado."] : []),
    ...(panos.some((x) => x.armado.tipo === "viguetas" && !x.armado.a.montaje) ? ["En la capa de compresión, la malla de reparto que pida el fabricante: no está dibujada."] : []),
    ...(panos.some((x) => x.pano.plano) ? ["En los forjados inclinados, L es la longitud real; las cotas de las barras, en planta."] : []),
    ...(deChapa ? [`${AVISO_FABRICANTE}.`] : []),
  ];
  return [
    {
      id: `forjado-${c.planta}-viguetas`,
      titulo: `${c.nombre}: ${que}`,
      corto: que[0]!.toUpperCase() + que.slice(1),
      dibujado,
      cuadros: [
        ...secciones,
        {
          titulo: "Datos",
          filas: [
            dato("Planta", c.nombre),
            dato("Acero de armar", `B ${datos.fyk} S`),
            dato("Recubrimiento", `${datos.recubrimiento} mm`),
            ...panos.flatMap((x) => (inc.plano(x.pano.id) ? [dato(`Forjado ${x.pano.id}`, `inclinado ${textoPendiente(inc.plano(x.pano.id)!.pendiente)}`)] : [])),
          ],
        },
        { titulo: "Símbolos", filas: simbolos },
        ...(conPatilla.length ? [{ titulo: "Patillas, salvo otra en su rótulo", filas: conPatilla.map((o) => dato(`Ø${o}`, `${Math.round(100 * patillaDeObra(o))} cm`)) }] : []),
        ...(c.despiece && kg.size ? [cuadroAcero("Acero de los negativos", kg)] : []),
        { titulo: "Notas", filas: notas.map((t) => ({ tipo: "nota" as const, texto: t })) },
      ],
      avisos: [...dibujado.avisos, ...d.avisos.map((a) => `${a.pano}: ${a.texto}`)],
      piezas: panos.map((x) => claveLosa(x.pano.id)),
    },
  ];
}
