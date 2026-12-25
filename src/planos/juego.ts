/**
 * Fase PL (`docs/fem3d/planos.md`): el juego de láminas de un proyecto, ya montado. Con él, el formato
 * y la escala: los mismos en todas las plantas, los primeros de la lista en que cabe la mayor (A2 a
 * 1:50, A1 a 1:50, A1 a 1:100) y, si no cabe en ninguno, A1 a 1:100 partida en zonas (PL-a).
 *
 * La primera, los datos generales de la obra y el índice de láminas (PL5). De PL1, el replanteo de cada planta, de la cimentación hacia arriba, y el cuadro de coordenadas de
 * los pilares. De PL3, los refuerzos, los cercos y el punzonamiento de los forjados de cada planta (el
 * punzonamiento, sólo con consultas). De PL2, los pórticos de vigas armados, si hay consultas (el modelo calculado). Los últimos, los detalles constructivos (`detalles/`). Puro: sin IO.
 */
import type { ObraProyecto } from "../agente/obra.ts";
import type { ArmadoProyecto } from "../agente/armaduraBase.ts";
import { DATOS_ARMADO, textoBarrasForjado } from "../comprobaciones/armado.ts";
import { comprobarPunzonamientos } from "../comprobaciones/punzonamiento.ts";
import { cotasPlantas } from "../compilador/cotas.ts";
import type { Consultas } from "../compilador/consultas.ts";
import { esFabrica, murosDeFabrica, textoFabrica } from "../compilador/fabrica.ts";
import type { Material, ModeloFisico } from "../compilador/fisico.ts";
import { mPorMm, type Caja, type Dibujo, type Lamina, type Primitiva, type Vec2, type Ventana } from "./dibujo.ts";
import { ESCALAS, hoja, marcoYCajetin, ponerCuadros, rectangulo, type Cuadro, type Disposicion, type FilaCuadro, type Formato, type Papel } from "./formato.ts";
import type { PlanosProyecto } from "./datos.ts";
import { claveBarra, claveViga, motivosPiezas, motivosVigas, type MotivosBorrador } from "./estado.ts";
import { cuadrosCubierta, tituloCubierta } from "./cuadrosCubierta.ts";
import { cubiertas, dibujoCubierta, type PlantaCubierta } from "./cubierta.ts";
import { tablasPerfiles } from "./laminaPerfiles.ts";
import { laminasForjados, SIMBOLO_PENDIENTE, TEXTO_PENDIENTE } from "./laminasForjados.ts";
import { laminasViguetas, panosArmables } from "./viguetas.ts";
import { aplicarAjustes, MARCA_NUMERO } from "./ajustes.ts";
import type { CajetinPropio } from "./cajetin.ts";
import { tablasGenerales } from "./generales.ts";
import { laminasCimentacion } from "./laminasCimentacion.ts";
import { laminasAlzados } from "./laminasAlzados.ts";
import type { AlzadoListado } from "./alzados.ts";
import { laminasEscaleras } from "./laminasEscaleras.ts";
import { laminasMuros } from "./laminasMuros.ts";
import { listaDetalles, type DetalleListado } from "./detalles/catalogo.ts";
import { idDibujo, laminasDetalles } from "./detalles/laminas.ts";
import { laminasPilares, type LaminaSuelta } from "./laminasPilares.ts";
import { repartirPorticos } from "./laminasPorticos.ts";
import { BARRA_MAXIMA } from "../comprobaciones/despieceVigas.ts";
import { agruparPorticos, ESCALA_PORTICOS, ESCALA_SECCIONES, numerarPorticos, textoBarra, vigasPorMuro, type GrupoPorticos, type PorticoNumerado, porticoLamina } from "./porticos.ts";
import { ponerTablas, type Tabla } from "./tablas.ts";
import { inclinacionFisico } from "../compilador/inclinacion.ts";
import { materialDePano } from "../compilador/vigueta.ts";
import { aspas, PASO_FABRICA, RAYADO_ACABA, conSigno, pilaresDePlanta, plantaConObra, replanteo, textoPendiente, type Replanteo, type Simbolo } from "./replanteo.ts";

export interface ProyectoPlanos {
  nombre?: string;
  modelo: ModeloFisico;
  armado?: ArmadoProyecto;
  obra?: ObraProyecto;
  planos?: PlanosProyecto;
}

export interface OpcionesJuego {
  /** Por planta (o de todas, con «*»), por qué su lámina no es definitiva. */
  borrador?: Readonly<MotivosBorrador>;
  /** Del modelo calculado: con ellas hay láminas de pórticos (sus apoyos y sus vanos salen de la compilación). */
  consultas?: Consultas;
  /** El cajetín propio, en lugar del neutro. */
  cajetin?: CajetinPropio;
}

export interface Juego {
  laminas: Lamina[];
  formato: Formato;
  escala: number;
  /** El formato y la escala los ha elegido el programa. */
  automatico: boolean;
  avisos: string[];
  /** Las que el usuario ha quitado, para volver a ponerlas. */
  quitadas: { id: string; titulo: string }[];
  /** El banco de detalles constructivos: los que tocan en la obra y los que van. */
  /** Los alzados: los que tocan en la obra, los que van y las líneas del usuario. */
  alzados: (AlzadoListado & { /** La lámina en la que va. */ lamina?: { id: string; numero: string } })[];
  detalles: (DetalleListado & { /** La lámina en la que va. */ lamina?: { id: string; numero: string } })[];
}

/** PL-d: hasta que la aplicación pase su periodo de validación (regla 7), al pie de cada lámina. */
export const NOTA_VALIDACION = "Programa en periodo de validación: revise el plano antes de usarlo en obra.";

/** Aire entre el dibujo y el marco, mm. */
const AIRE = 4;
/** Lo que se repite en dos zonas vecinas, mm. */
const SOLAPE = 20;

const nombrePlanta = (f: ModeloFisico, id: string) => f.plantas.find((p) => p.id === id)?.nombre ?? id;

const numeroDe = (n: number) => `E-${String(n).padStart(2, "0")}`;

const cabe = (r: Pick<Replanteo, "dibujo">, w: number, h: number) => {
  const k = mPorMm(r.dibujo.escala);
  const [x0, y0, x1, y1] = r.dibujo.caja;
  return (x1 - x0) / k <= w - 2 * AIRE && (y1 - y0) / k <= h - 2 * AIRE;
};

export function juegoPlanos(p: ProyectoPlanos, o: OpcionesJuego = {}): Juego {
  const f = p.modelo;
  // Las cubiertas de barras, en su lámina; si el usuario la ha quitado, sus piezas vuelven al replanteo
  const deCubierta = cubiertas(f);
  const puestas = deCubierta.filter((c) => !p.planos?.quitadas?.some((id) => id === `cubierta-${c.planta}` || /^-\d+$/.test(id.replace(`cubierta-${c.planta}`, ""))));
  const enCubierta = new Set(puestas.flatMap((c) => c.piezas.filter((x) => !x.viga).map((x) => x.id)));
  const sinCubierta: ModeloFisico = enCubierta.size ? { ...f, barras: (f.barras ?? []).filter((b) => !enCubierta.has(b.id)) } : f;
  const plantas = [...f.plantas].reverse().filter((x) => plantaConObra(sinCubierta, x.id));
  const vacio: Juego = { laminas: [], formato: p.planos?.formato ?? "A2", escala: p.planos?.escala ?? 50, automatico: true, avisos: [], quitadas: [], alzados: [], detalles: [] };
  if (!plantas.length && !deCubierta.length) return vacio;

  // Los pórticos: su número va también en el replanteo de su planta
  const numerados = o.consultas ? numerarPorticos(o.consultas, f, p.armado, p.obra?.armado) : [];
  const dePlanta = (planta: string) => numerados.filter((x) => x.planta === planta);
  const guardados = new Map<string, Replanteo>();
  const de = (planta: string, escala: number) => {
    const k = `${escala} ${planta}`;
    let r = guardados.get(k);
    if (!r) guardados.set(k, (r = replanteo(f, p.armado, planta, escala, dePlanta(planta).map((x) => ({ numero: x.numero, vigas: x.portico.vigas.map((v) => v.id) })), undefined, p.obra, p.planos?.alzados?.lineas, enCubierta.size ? { sinBarras: enCubierta } : {})));
    return r;
  };
  const cubiertasDe = new Map<number, PlantaCubierta[]>();
  const deCub = (escala: number) => {
    let r = cubiertasDe.get(escala);
    if (!r) cubiertasDe.set(escala, (r = deCubierta.map((c) => dibujoCubierta(f, c, escala))));
    return r;
  };
  // El primer formato en que cabe la planta mayor
  const { formato: Fdado, escala: Edada } = p.planos ?? {};
  const orden: [Formato, number][] = ([["A3", 50], ["A2", 50], ["A1", 50], ["A1", 100]] as [Formato, number][]).filter(([a]) => a !== "A3" || Fdado === "A3");
  const candidatos = Fdado && Edada ? [[Fdado, Edada] as [Formato, number]] : Fdado ? ESCALAS.slice(0, 2).map((e): [Formato, number] => [Fdado, e]) : Edada ? (["A2", "A1", "A0"] as const).map((x): [Formato, number] => [x, Edada]) : orden;
  const papelDe = (x: Formato): Papel => ({ formato: x, ...(o.cajetin ? { cajetin: [o.cajetin.ancho, o.cajetin.alto] } : {}) });
  const disposicion = (r: Pick<Replanteo, "dibujo">, x: Formato): Disposicion | null => (["columna", "franja"] as const).find((d) => cabe(r, hoja(papelDe(x), d).dibujo[2], hoja(papelDe(x), d).dibujo[3])) ?? null;
  const elegido = candidatos.find(([x, e]) => plantas.every((q) => disposicion(de(q.id, e), x)) && deCub(e).every((r) => disposicion(r, x)));
  const [formato, escala] = elegido ?? (Fdado || Edada ? candidatos[candidatos.length - 1]! : (["A1", 100] as [Formato, number]));
  const pliego = papelDe(formato);

  const cotas = new Map(cotasPlantas(f.plantas).map((z, i) => [f.plantas[i]!.id, z]));
  let laminas: Lamina[] = [];
  let avisos: string[] = [];
  const obra = p.nombre?.trim() || "Sin nombre";
  // Si se quitan láminas, los números se ponen al final (`aplicarAjustes`)
  const numeroLamina = (n: number) => `${p.planos?.quitadas?.length ? MARCA_NUMERO : ""}${numeroDe(n)}`;
  const ambitos = new Map<Dibujo, string>();
  const nueva = (l: Pick<Lamina, "id" | "tipo" | "planta" | "plantas" | "titulo" | "ventanas" | "porticos" | "avisos" | "grupo"> & { escala: string; borrador: string[] }, d: Disposicion, cuadros: Cuadro[]): Cuadro[] => {
    const h = hoja(pliego, d);
    const numero = numeroLamina(laminas.length + 1);
    const c = ponerCuadros(cuadros, h.columnas);
    const marco = marcoYCajetin(h, { ...p.planos, obra, titulo: l.titulo, numero, escala: l.escala, formato, borrador: l.borrador.length > 0, nota: NOTA_VALIDACION }, o.cajetin);
    const repetidos = new Map<string, number>();
    const suyos = c.partes.map(({ titulo, desde, hasta }) => {
      const n = (repetidos.get(titulo) ?? 0) + 1;
      repetidos.set(titulo, n);
      return { clave: `${l.id}|${titulo}${n > 1 ? `|${n}` : ""}`, desde: marco.length + desde, hasta: marco.length + hasta };
    });
    laminas.push({ ...l, numero, formato, ancho: h.ancho, alto: h.alto, papel: [...marco, ...c.primitivas], cuadros: suyos });
    return c.sobran;
  };

  // ─── Los pórticos se reparten antes: el replanteo dice en qué lámina está cada uno ───
  const armados = numerados.filter((x) => x.armado);
  const reparto = repartirPorticos(agruparPorticos(armados), pliego, (gs, partidos) => cuadrosPorticos(p, gs, partidos), p.obra?.armado?.recubrimiento ?? DATOS_ARMADO.recubrimiento, (id) => nombrePlanta(f, id), { grupo: "porticos", id: (planta, n) => `porticos-${planta}-${n}`, vistas: p.planos?.vistas });
  /** En qué hojas de pórticos (su índice) está cada pórtico. */
  const enHojas = new Map<PorticoNumerado, number[]>();
  reparto.hojas.forEach((h, i) => h.grupos.forEach((g) => [g.primero, ...g.iguales].forEach((x) => enHojas.set(x, [...(enHojas.get(x) ?? []), i]))));
  /** Los pórticos de una planta y su lámina, si la primera de ellos es la `base` + 1. */
  const cuadroNumeros = (planta: string, base: number): Cuadro[] => {
    const xs = dePlanta(planta);
    return xs.length ? [{ titulo: "Pórticos", filas: xs.map((x): FilaCuadro => ({ tipo: "dato", nombre: `Pórtico ${x.numero}`, valor: `${x.portico.vigas.map((v) => v.id).join(", ")} · ${enHojas.get(x)?.map((i) => numeroLamina(base + i + 1)).join(", ") ?? (x.armado ? "no cabe en la hoja" : "sin armar")}` })) }] : [];
  };

  /** Una planta en su lámina o, si no cabe, en las suyas: en zonas iguales, las menos posibles, con un trozo común entre dos vecinas y un plano guía. */
  const enLaminas = (r: Pick<Replanteo, "dibujo" | "avisos">, l: Pick<Lamina, "id" | "tipo" | "planta" | "titulo"> & { borrador: string[] }, cuadros: Cuadro[]): void => {
    ambitos.set(r.dibujo, l.id);
    const [x0, y0, x1, y1] = r.dibujo.caja;
    const d = disposicion(r, formato);
    let sobran: Cuadro[];
    if (d) {
      const v: Ventana = { dibujo: r.dibujo, rect: dentro(hoja(pliego, d).dibujo), centro: [(x0 + x1) / 2, (y0 + y1) / 2] };
      sobran = nueva({ ...l, ventanas: [v], escala: `1:${escala}`, avisos: r.avisos }, d, cuadros);
    } else {
      const k = mPorMm(escala);
      const opciones = (["columna", "franja"] as const).map((dd) => {
        const [, , w, h] = dentro(hoja(pliego, dd).dibujo);
        const n = (largo: number, util: number) => Math.max(1, Math.ceil((largo / k + 2 * AIRE - SOLAPE) / (util - SOLAPE) - 1e-9));
        return { dd, nx: n(x1 - x0, w), ny: n(y1 - y0, h) };
      });
      const z = opciones[1]!.nx * opciones[1]!.ny < opciones[0]!.nx * opciones[0]!.ny ? opciones[1]! : opciones[0]!;
      const [X, Y, W, H] = dentro(hoja(pliego, z.dd).dibujo);
      const partes = (a: number, b: number, n: number, util: number): [number, number][] => {
        const [a0, b0] = [a - AIRE * k, b + AIRE * k];
        const largo = Math.min(util * k, (b0 - a0 + (n - 1) * SOLAPE * k) / n);
        return Array.from({ length: n }, (_, i) => [a0 + i * (largo - SOLAPE * k), a0 + i * (largo - SOLAPE * k) + largo]);
      };
      const [px, py] = [partes(x0, x1, z.nx, W), partes(y0, y1, z.ny, H).reverse()];
      const zonas = py.flatMap(([b0, b1]) => px.map(([a0, a1]): Caja => [a0, b0, a1, b1]));
      const primera = laminas.length + 1;
      sobran = cuadros;
      zonas.forEach((c, i) => {
        const [w, h] = [(c[2] - c[0]) / k, (c[3] - c[1]) / k];
        const v: Ventana = { dibujo: r.dibujo, rect: [X + (W - w) / 2, Y + (H - h) / 2, w, h], centro: [(c[0] + c[2]) / 2, (c[1] + c[3]) / 2], fija: true };
        // Los cuadros empiezan en la primera zona y siguen en las demás
        sobran = nueva({ ...l, id: `${l.id}-${i + 1}`, titulo: `${l.titulo} (zona ${i + 1} de ${zonas.length})`, ventanas: [v], escala: `1:${escala}`, avisos: i ? [] : r.avisos }, z.dd, [planoGuia(r, zonas, i, (n) => numeroLamina(primera + n)), ...sobran]);
      });
      if (l.tipo === "replanteo") avisos.push(`${nombrePlanta(f, l.planta!)} no cabe entera en un ${formato} a 1:${escala}: va en ${zonas.length} láminas.`);
    }
    // Lo que no cabe junto al dibujo, en una lámina de cuadros
    for (let i = 0; sobran.length && i < 20; i++) sobran = nueva({ ...l, id: `cuadros-${l.id.replace(/^replanteo-/, "")}${i ? `-${i + 1}` : ""}`, titulo: `${l.titulo}: cuadros`, ventanas: [], escala: "sin escala", avisos: [] }, "cuadros", sobran);
  };

  // ─── El armado de los forjados ───
  const conPunzonamiento = new Set(Object.keys(p.armado?.punzonamiento ?? {}));
  const punz = o.consultas && conPunzonamiento.size ? comprobarPunzonamientos(o.consultas, p.armado?.forjados, p.armado?.punzonamiento, p.obra?.armado, { ids: [...conPunzonamiento], ...(p.armado?.placas ? { placas: p.armado.placas } : {}) }) : null;
  const forjados = new Map(plantas.map((q) => [q.id, laminasForjados({ f, armado: p.armado, obra: p.obra, planta: q.id, nombre: nombrePlanta(f, q.id), escala, despiece: !!p.planos?.despiece, material: (id) => textoMaterial(f.materiales.find((m) => m.id === id)) }, punz?.valido ? punz.valor.pilares : []).concat(o.consultas ? laminasViguetas({ f, q: o.consultas, armado: p.armado, obra: p.obra, planta: q.id, nombre: nombrePlanta(f, q.id), escala, despiece: !!p.planos?.despiece, material: (id) => textoMaterial(f.materiales.find((m) => m.id === id)) }) : [])]));
  /** Los números de las láminas de cada una (de la vuelta anterior: las del principio aún no se saben). */
  let suNumero = new Map<string, string>();
  const numeroCubierta = new Map<string, string>();
  const cuadroCubierta = (planta: string): Cuadro[] => (puestas.some((c) => c.planta === planta) ? [{ titulo: "Cubierta", filas: [{ tipo: "dato", nombre: "Pares, correas y diagonales", valor: numeroCubierta.get(planta) ?? "E-00" }] }] : []);
  const cuadroForjados = (planta: string): Cuadro[] => {
    const xs = forjados.get(planta) ?? [];
    if (xs.length) return [{ titulo: "Armado de los forjados", filas: xs.map((x): FilaCuadro => ({ tipo: "dato", nombre: x.corto, valor: suNumero.get(x.id) ?? "E-00" })) }];
    return (f.losas ?? []).some((l) => l.planta === planta && p.armado?.forjados?.[l.id]) ? [{ titulo: "Armado de los forjados", filas: [{ tipo: "nota", texto: "Sólo la armadura base: no lleva refuerzos." }] }] : [];
  };

  // ─── Lo que no es de una planta: los pilares ───
  const material = (id: string) => textoMaterial(f.materiales.find((m) => m.id === id));
  const pilares = o.consultas ? laminasPilares(p, o.consultas, pliego, material, (id) => nombrePlanta(f, id)) : null;
  const cimentacion = o.consultas ? laminasCimentacion(p, o.consultas, pliego, material, (id) => nombrePlanta(f, id)) : null;
  const muros = laminasMuros(p, pliego, material, (id) => nombrePlanta(f, id));
  const escaleras = laminasEscaleras(p, pliego, material, (id) => nombrePlanta(f, id));
  const alzados = laminasAlzados(p, o.consultas, pliego, material);
  const perfiles = tablasPerfiles(p, o.consultas, material);
  const tiposPerfil = new Set(f.materiales.filter((m) => perfiles.tablas.some((t) => t.titulo.endsWith(`: ${material(m.id)}`))).map((m) => m.tipo));
  const tituloPerfiles = tiposPerfil.has("acero") && tiposPerfil.has("madera") ? "Tabla de perfiles y escuadrías" : tiposPerfil.has("madera") ? "Tabla de escuadrías" : "Tabla de perfiles";
  const sueltas: LaminaSuelta[] = [...(cimentacion?.laminas ?? []), ...muros.laminas, ...(pilares?.laminas ?? []), ...escaleras.laminas, ...alzados.laminas];

  // ─── Los detalles constructivos: los últimos ───
  const detalles = listaDetalles(p);
  const deDetalles = laminasDetalles(detalles, pliego, p.planos?.vistas);

  // ─── Los datos generales y el índice: van delante, y se escriben al final, con todas las demás numeradas ───
  const generales = tablasGenerales(p, (id) => nombrePlanta(f, id));
  const hg = hoja(pliego, "columna");
  const [gx, gy, gw, gh] = [hg.dibujo[0] + 8, hg.dibujo[1] + 8, hg.dibujo[2] - 16, hg.dibujo[3] - 16];
  const nc = Math.max(1, Math.floor((gw + 10) / 215));
  const wc = (gw - (nc - 1) * 10) / nc;
  const columnasTablas = (alto: number) => Array.from({ length: nc }, (_, i) => [gx + i * (wc + 10), gy + gh - alto, wc, alto] as const);
  const repartidas = (alto: number) => ponerTablas(generales.tablas, columnasTablas(alto));
  const hojasP = perfiles.tablas.length ? ponerTablas(perfiles.tablas, columnasTablas(gh)) : [];
  let hojasG = repartidas(gh);
  // Si sobra sitio, las columnas parejas: el menor alto con el que caben en la misma hoja sin partir ninguna tabla
  const partida = (hs: readonly Primitiva[][]) => hs.some((ps) => ps.some((q) => q.tipo === "texto" && q.texto.includes("(sigue)")));
  if (hojasG.length === 1) for (let alto = gh - 10; alto > 80; alto -= 10) {
    const x = repartidas(alto);
    if (x.length > 1) break;
    if (!partida(x)) hojasG = x;
  }
  const indice = (filas: string[][]): Primitiva[][] => {
    const [x, y, w, h] = hg.columnas[0]!;
    const t: Tabla = { titulo: "Índice de láminas", columnas: [{ titulo: "Lámina", ancho: 14 }, { titulo: "Contenido", ancho: 70 }], filas };
    return ponerTablas([t], [[x + 3, y + 2, w - 6, h - 5]]);
  };
  const fuera = new Set(p.planos?.quitadas ?? []);
  const deIndice = () => laminas.filter((l) => !fuera.has(l.id)).map((l) => [l.numero, l.titulo]);
  let nG = hojasG.length;
  const ponerGenerales = () => {
    for (let i = 0; i < nG; i++) nueva({ id: `generales${i ? `-${i + 1}` : ""}`, tipo: "generales", titulo: `Datos generales${nG > 1 ? ` (${i + 1} de ${nG})` : ""}`, ventanas: [], escala: "sin escala", borrador: [], avisos: i ? [] : generales.avisos }, "columna", []);
  };

  /** Los replanteos, lo suelto y los forjados, si las láminas de pórticos empiezan en la `base` + 1. */
  const montar = (base: number) => {
    laminas = [];
    avisos = [];
    ponerGenerales();
    for (const q of plantas) {
      const r = de(q.id, escala);
      const cimentacion = r.simbolos.has("zapata") || r.simbolos.has("encepado") || (f.losas ?? []).some((l) => l.planta === q.id && l.cimentacion);
      const titulo = cimentacion ? `Replanteo de cimentación${/ciment/i.test(nombrePlanta(f, q.id)) ? "" : `: ${nombrePlanta(f, q.id)}`}` : `Replanteo: ${nombrePlanta(f, q.id)}`;
      const cuadros = cuadrosPlanta(p, q.id, cotas.get(q.id) ?? null, r, escala, propuestosNota(r)).concat(cuadroCubierta(q.id), cuadroForjados(q.id), cuadroNumeros(q.id, base));
      enLaminas(r, { id: `replanteo-${q.id}`, tipo: "replanteo", planta: q.id, titulo, borrador: [...(o.borrador?.["*"] ?? []), ...(o.borrador?.[q.id] ?? [])] }, cuadros);
    }
    deCubierta.forEach((c, i) => {
      const r = deCub(escala)[i]!;
      const n = laminas.length;
      enLaminas({ dibujo: r.dibujo, avisos: [...c.avisos, ...r.avisos] }, { id: `cubierta-${c.planta}`, tipo: "cubiertas", planta: c.planta, titulo: tituloCubierta(c), borrador: motivosPiezas(o.borrador, c.piezas.map((x) => (x.viga ? claveViga : claveBarra)(x.id))) }, cuadrosCubierta(p, c, r, escala, material));
      numeroCubierta.set(c.planta, laminas[n]!.numero + (laminas.length > n + 1 ? ` a ${laminas[laminas.length - 1]!.numero}` : ""));
    });
    let siguen: Cuadro[] = [];
    for (const [n, { piezas, cuadros, llena: _, ...l }] of sueltas.entries()) {
      const borrador = motivosPiezas(o.borrador, piezas);
      let sobran = nueva({ ...l, borrador }, "columna", [...cuadros, ...siguen]);
      // Lo que no cabe sigue en la columna de la siguiente de su clase
      siguen = sueltas[n + 1]?.tipo === l.tipo && !sueltas[n + 1]!.llena ? sobran : [];
      if (siguen.length) continue;
      for (let i = 0; sobran.length && i < 20; i++) sobran = nueva({ ...l, id: `${l.id}-cuadros${i ? `-${i + 1}` : ""}`, titulo: `${l.titulo}: cuadros`, ventanas: [], escala: "sin escala", avisos: [], borrador }, "cuadros", sobran);
    }
    hojasP.forEach((ps, i) => {
      nueva({ id: `perfiles${i ? `-${i + 1}` : ""}`, tipo: "perfiles", titulo: `${tituloPerfiles}${hojasP.length > 1 ? ` (${i + 1} de ${hojasP.length})` : ""}`, ventanas: [], escala: "sin escala", borrador: motivosPiezas(o.borrador, perfiles.claves), avisos: i ? [] : perfiles.avisos }, "columna", []);
      laminas[laminas.length - 1]!.papel.push(...ps);
    });
    const numeros = new Map<string, string>();
    for (const q of plantas)
      for (const x of forjados.get(q.id) ?? []) {
        const n = laminas.length;
        enLaminas({ dibujo: x.dibujado.dibujo, avisos: x.avisos }, { id: x.id, tipo: "forjados", planta: q.id, titulo: x.titulo, borrador: motivosPiezas(o.borrador, x.piezas) }, x.cuadros);
        numeros.set(x.id, laminas[n]!.numero + (laminas.length > n + 1 ? ` a ${laminas[laminas.length - 1]!.numero}` : ""));
      }
    suNumero = numeros;
  };
  // Los replanteos dicen en qué lámina va lo demás, y eso depende de cuántas haya antes: se cuentan y se rehacen
  montar(0);
  nG = Math.max(nG, indice([...deIndice(), ...reparto.hojas.map(() => ["E-00", "Pórticos: el nombre de sus plantas (1 de 2)"]), ...deDetalles.laminas.map((l) => ["E-00", l.titulo])]).length);
  if (nG > hojasG.length || deCubierta.length || reparto.hojas.length || [...forjados.values()].some((x) => x.length)) {
    if (nG > hojasG.length) montar(0);
    montar(laminas.length);
  }

  for (const h of reparto.hojas) {
    const n = reparto.hojas.filter((x) => x.plantas.join() === h.plantas.join());
    const suyos = h.grupos.flatMap((g) => [g.primero, ...g.iguales]);
    // También las de sus iguales; en el título, sólo si no tienen lámina propia
    const deHoja = plantasDe(f, h.grupos);
    const dibujadas = new Set(reparto.hojas.flatMap((x) => x.plantas));
    const nombres = deHoja.filter((id) => h.plantas.includes(id) || !dibujadas.has(id)).map((id) => nombrePlanta(f, id));
    const lasPlantas = nombres.length > 4 ? `${nombres.slice(0, 3).join(", ")} y ${nombres.length - 3} más` : nombres.join(", ");
    const quiebros = h.grupos.filter((g) => g.primero.portico.quiebros.length);
    const avisosH = [
      ...h.grupos.flatMap((g) => {
        const { barras, avisos: delDespiece } = g.primero.despiece;
        // El plano no lleva las marcas del despiece: la barra se dice por lo que es
        const largas = barras.filter((b) => b.largo > BARRA_MAXIMA + 1e-9).map((b) => `la barra ${b.cara === "piel" ? "de piel" : b.cara} ${textoBarra(b)} pasa de ${BARRA_MAXIMA} m: hay que solaparla en obra.`);
        return [...largas, ...delDespiece.filter((a) => !a.startsWith("La barra "))].map((a) => `Pórtico ${g.primero.numero} de ${nombrePlanta(f, g.primero.planta)}: ${a}`);
      }),
      ...suyos.flatMap((x) => vigasPorMuro(x, f).map((v) => `Pórtico ${x.numero} de ${nombrePlanta(f, x.planta)}: ${v.viga} va en parte por dentro del muro ${v.muro}, y sus vanos no lo cuentan como apoyo. Revise su despiece.`)),
      ...quiebros.map((g) => `Pórtico ${g.primero.numero} de ${nombrePlanta(f, g.primero.planta)}: una de sus vigas cambia de dirección en planta. Se dibuja estirada, con sus barras rectas: revise su armado en el quiebro.`),
    ];
    const sobran = nueva(
      { id: h.id, grupo: "porticos", tipo: "porticos", planta: h.plantas[0]!, plantas: deHoja, titulo: `Pórticos: ${lasPlantas}${n.length > 1 ? ` (${n.indexOf(h) + 1} de ${n.length})` : ""}`, ventanas: h.ventanas, porticos: h.grupos.map((g) => porticoLamina(g, (id) => nombrePlanta(f, id))), escala: `1:${ESCALA_PORTICOS}, 1:${ESCALA_SECCIONES}`, borrador: motivosVigas(o.borrador, [...new Set(suyos.flatMap((x) => x.portico.vigas.map((v) => v.id)))]), avisos: avisosH },
      "columna",
      h.cuadros,
    );
    if (sobran.length) avisos.push(`${laminas[laminas.length - 1]!.numero}: sus cuadros no caben enteros.`);
  }
  if (laminas.every((l) => l.tipo === "generales")) laminas = [];
  else for (const { piezas: _, cuadros, llena: _l, ...l } of deDetalles.laminas) nueva({ ...l, borrador: [] }, "columna", cuadros);
  indice(deIndice()).forEach((ps, i) => laminas[i]?.tipo === "generales" && laminas[i].papel.push(...ps));
  if (laminas.length) hojasG.forEach((ps, i) => laminas[i]!.papel.push(...ps));
  const lista = (xs: readonly PorticoNumerado[]) => [...new Set(xs.map((x) => x.planta))].map((id) => `${nombrePlanta(f, id)}: ${xs.filter((x) => x.planta === id).map((x) => x.numero).join(", ")}`).join("; ");
  const sin = numerados.filter((x) => !x.armado);
  if (sin.length) avisos.push(sin.length === numerados.length ? "Los pórticos no se dibujan: sus vigas no tienen armado." : `Pórticos sin dibujar, porque sus vigas no tienen armado. ${lista(sin)}.`);
  if (reparto.fuera.length) avisos.push(`Pórticos con un vano más largo que la hoja, sin dibujar. ${lista(reparto.fuera.flatMap((g) => [g.primero, ...g.iguales]))}.`);
  const sinArmar = (f.losas ?? []).filter((l) => !p.armado?.forjados?.[l.id]).map((l) => l.id);
  if (sinArmar.length) avisos.push(`Forjados sin armado, sin dibujar: ${sinArmar.join(", ")}.`);
  const panos = panosArmables(f, p.armado);
  if (panos.sinArmado.length) avisos.push(`Forjados de viguetas o de chapa sin armado, sin dibujar: ${panos.sinArmado.join(", ")}.`);
  if (panos.sinVigueta.length) avisos.push(`Forjados de hormigón sin sus viguetas definidas, sin plano de armado: ${panos.sinVigueta.join(", ")}.`);
  if (panos.armados.length && !o.consultas) avisos.push("Los negativos de los forjados de viguetas y de chapa salen con el modelo calculado.");
  if (conPunzonamiento.size && !o.consultas) avisos.push("Los cercos de punzonamiento salen con el modelo calculado.");
  if (punz && !punz.valido) avisos.push("Los cercos de punzonamiento no se dibujan: su comprobación da un error.");
  avisos.push(...(cimentacion?.avisos ?? []), ...muros.avisos, ...(pilares?.avisos ?? []), ...escaleras.avisos, ...alzados.avisos, ...deDetalles.avisos);
  const conocidos = new Set(detalles.map((x) => x.id));
  const raros = [...(p.planos?.detalles?.quitados ?? []), ...(p.planos?.detalles?.anadidos ?? [])].filter((x) => !conocidos.has(x));
  if (raros.length) avisos.push(`No hay ningún detalle constructivo con ese nombre: ${raros.join(", ")}.`);
  if (!o.consultas && (f.vigas ?? []).length) avisos.push("Los pórticos salen con el modelo calculado.");
  if (!o.consultas && (f.pilares ?? []).length) avisos.push("El cuadro de pilares sale con el modelo calculado.");
  avisos.push(...reparto.avisos, ...perfiles.faltan);
  const ajustadas = aplicarAjustes(laminas, p.planos, ambitos, numeroDe, [hg.cajetin[0], hg.cajetin[1], hg.cajetin[0] + hg.cajetin[2], hg.cajetin[1] + hg.cajetin[3]]);
  const enLamina = new Map(ajustadas.laminas.filter((l) => l.tipo === "detalles" || l.tipo === "alzados").flatMap((l) => l.ventanas.map((v) => [v.dibujo.id, { id: l.id, numero: l.numero }] as const)));
  const suAlzado = (x: AlzadoListado) => enLamina.get(`alzado-${x.linea ? "linea-" : ""}${x.id}`);
  return { ...ajustadas, alzados: alzados.alzados.map((x) => ({ ...x, ...(suAlzado(x) ? { lamina: suAlzado(x)! } : {}) })), detalles: detalles.map((x) => ({ ...x, ...(enLamina.has(idDibujo(x.id)) ? { lamina: enLamina.get(idDibujo(x.id))! } : {}) })), formato, escala, automatico: !Fdado && !Edada, avisos: avisos.map((a) => a.replaceAll(MARCA_NUMERO, "")) };
}

const dentro = ([x, y, w, h]: readonly [number, number, number, number]): [number, number, number, number] => [x + 1, y + 1, w - 2, h - 2];
const propuestosNota = (r: Replanteo) => r.simbolos.has("propuestos");

/** El plano guía de una planta en zonas: su contorno, las zonas con su lámina y, marcada, la de ésta. */
function planoGuia(r: Pick<Replanteo, "dibujo">, zonas: readonly Caja[], esta: number, numero: (i: number) => string): Cuadro {
  const [x0, y0, x1, y1] = [Math.min(...zonas.map((z) => z[0])), Math.min(...zonas.map((z) => z[1])), Math.max(...zonas.map((z) => z[2])), Math.max(...zonas.map((z) => z[3]))];
  const e = Math.min(80 / (x1 - x0), 50 / (y1 - y0));
  const m = (q: Vec2): Vec2 => [(q[0] - x0) * e, (q[1] - y0) * e];
  const dibujo: Primitiva[] = r.dibujo.primitivas.flatMap((p): Primitiva[] => (p.tipo === "linea" && ["pilares", "pilaresFin", "pilaresDebajo", "muros", "murosFin", "fabrica", "fabricaFin", "vigas"].includes(p.capa) ? [{ ...p, capa: "casetones", puntos: p.puntos.map(m) }] : []));
  zonas.forEach((c, i) => {
    dibujo.push(
      { tipo: "linea", capa: i === esta ? "marco" : "marcoFino", puntos: rectangulo([...m([c[0], c[1]]), (c[2] - c[0]) * e, (c[3] - c[1]) * e]), cerrada: true },
      { tipo: "texto", capa: "texto", p: m([(c[0] + c[2]) / 2, (c[1] + c[3]) / 2]), texto: numero(i), h: 3, anclaH: "centro", anclaV: "medio", ...(i === esta ? { negrita: true } : {}) },
    );
  });
  return { titulo: "Plano guía", filas: [{ tipo: "dibujo", dibujo, alto: (y1 - y0) * e }] };
}

// ─── Los cuadros de una lámina de pórticos ──────────────────────────────────────────────────

/** Las plantas de unos pórticos y de sus iguales, de abajo arriba. */
const plantasDe = (f: ModeloFisico, gs: readonly GrupoPorticos[]): string[] => {
  const ids = new Set(gs.flatMap((g) => [g.primero, ...g.iguales].map((x) => x.planta)));
  return f.plantas.map((p) => p.id).filter((id) => ids.has(id)).reverse();
};

function cuadrosPorticos(p: ProyectoPlanos, gs: readonly GrupoPorticos[], partidos: boolean): Cuadro[] {
  const f = p.modelo;
  const plantas = plantasDe(f, gs);
  const d = { ...DATOS_ARMADO, ...p.obra?.armado };
  const vigas = new Set(gs.flatMap((g) => [g.primero, ...g.iguales].flatMap((x) => x.portico.vigas.map((v) => v.id))));
  const materiales = [...new Set((f.vigas ?? []).filter((v) => vigas.has(v.id)).map((v) => f.secciones.find((s) => s.id === v.seccion)?.material))].map((id) => textoMaterial(f.materiales.find((m) => m.id === id))).filter(Boolean).sort();
  const dato = (nombre: string, valor: string): FilaCuadro => ({ tipo: "dato", nombre, valor });
  const piel = gs.some((g) => g.primero.despiece.barras.some((b) => b.cara === "piel"));
  const notas = [
    `Alzados, a 1:${ESCALA_PORTICOS}; secciones, a 1:${ESCALA_SECCIONES}. Las luces entre ejes, en m; lo demás, en cm.`,
    "En cada barra, L es su largo total, con sus patillas. Las cifras de sus puntas: lo que pasa del eje del apoyo o lo que le falta hasta él; en una patilla, lo que mide.",
    "Cercos: cuántos, a qué separación y el desarrollo de cada uno con sus ganchos (estimado). El primero, a 5 cm de la cara del apoyo.",
    ...(piel ? ["Las barras de piel cuentan las de las dos caras."] : []),
    ...(partidos ? ["A trazos y entre paréntesis, las barras que están en la otra parte del pórtico."] : []),
    ...(gs.some((g) => (g.primero.portico.pendientes?.length ?? 0) > 1) ? ["Donde una viga cambia de pendiente, las barras que pasan se doblan con ella: aquí se dibujan rectas."] : []),
    "Cada sección es la del centro del vano que lleva su letra.",
  ];
  return [
    { titulo: "Datos de las vigas", filas: [dato(plantas.length > 1 ? "Plantas" : "Planta", plantas.map((id) => nombrePlanta(f, id)).join(", ")), dato("Hormigón", materiales.join(", ")), dato("Acero de armar", `B ${d.fyk} S`), dato("Recubrimiento", `${d.recubrimiento} mm`), dato("Exposición", d.exposicion)] },
    { titulo: "Notas", filas: notas.map((texto) => ({ tipo: "nota", texto })) },
  ];
}

// ─── Los cuadros de una planta ──────────────────────────────────────────────────────────────

/** Los forjados inclinados de una planta: su pendiente y sus cotas de abajo y de arriba. */
function inclinados(f: ModeloFisico, planta: string): { id: string; pendiente: number; z: [number, number] }[] {
  const inc = inclinacionFisico(f);
  return [...(f.losas ?? []), ...(f.panos ?? [])].filter((l) => l.planta === planta).flatMap((l) => {
    const p = inc.plano(l.id);
    const zs = p ? l.contorno.map((q) => inc.cotaLosa(l.id, q[0]!, q[1]!)!) : [];
    return p ? [{ id: l.id, pendiente: p.pendiente, z: [Math.min(...zs), Math.max(...zs)] as [number, number] }] : [];
  });
}

const textoMaterial = (m: Material | undefined): string => (!m ? "" : esFabrica(m) ? `${m.id} (${textoFabrica(m)})` : m.tipo === "hormigon" && !m.id.includes(String(m.fck)) ? `${m.id} (fck ${m.fck} N/mm²)` : m.id);

function cuadrosPlanta(p: ProyectoPlanos, planta: string, cota: number | null, r: Replanteo, escala: number, propuestos: boolean): Cuadro[] {
  const f = p.modelo;
  const mat = (id: string | undefined) => textoMaterial(f.materiales.find((m) => m.id === id));
  const unicos = (xs: (string | undefined)[]) => [...new Set(xs.filter((x): x is string => !!x))].sort().map(mat).join(", ");
  const sec = (id: string) => f.secciones.find((s) => s.id === id)?.material;
  const d = { ...DATOS_ARMADO, ...p.obra?.armado };
  const dato = (nombre: string, valor: string): FilaCuadro[] => (valor ? [{ tipo: "dato", nombre, valor }] : []);
  const losas = (f.losas ?? []).filter((l) => l.planta === planta);
  const panos = (f.panos ?? []).filter((l) => l.planta === planta);
  const vigas = (f.vigas ?? []).filter((l) => l.planta === planta);
  // Los que se dibujan en la planta: también los que la atraviesan
  const nivel = (id: string) => f.plantas.findIndex((x) => x.id === id);
  const muros = (f.muros ?? []).filter((m) => nivel(m.hasta) <= nivel(planta) && nivel(planta) <= nivel(m.desde));
  const deFabrica = murosDeFabrica(f);
  const pilares = pilaresDePlanta(f, planta);
  const hormigon = [losas.map((l) => l.material), vigas.map((v) => sec(v.seccion)), pilares.map((x) => (x.encima ?? x.debajo)?.material), muros.map((m) => m.material)].flat().some((id) => f.materiales.find((m) => m.id === id)?.tipo === "hormigon");
  const hayZ = r.simbolos.has("zapata");
  const losaC = losas.find((l) => l.cimentacion);

  const planta_: FilaCuadro[] = [
    ...dato("Planta", nombrePlanta(f, planta)),
    ...dato(losaC || hayZ ? "Cota de la cara superior" : "Cota del forjado", cota === null ? "" : `${conSigno(cota)} m`),
    ...inclinados(f, planta).map((x) => ({ tipo: "dato" as const, nombre: `${x.id}, inclinado`, valor: `${textoPendiente(x.pendiente)}; de ${conSigno(x.z[0])} a ${conSigno(x.z[1])} m` })),
    ...dato("Forjados", unicos([...losas.map((l) => l.material), ...panos.map((l) => materialDePano(f, l)?.id)])),
    ...dato("Vigas", unicos(vigas.map((v) => sec(v.seccion)))),
    ...dato("Pilares", unicos(pilares.map((x) => (x.encima ?? x.debajo)?.material))),
    ...dato("Muros", unicos(muros.filter((m) => !deFabrica.has(m.id)).map((m) => m.material))),
    ...dato("Muros de fábrica", unicos(muros.filter((m) => deFabrica.has(m.id)).map((m) => m.material))),
    ...(hayZ ? dato("Zapatas", mat(p.obra?.materiales?.zapatas)) : []),
    ...(hormigon || hayZ ? [...dato("Acero de armar", `B ${d.fyk} S`), ...dato("Recubrimiento", `${d.recubrimiento} mm${hayZ && p.obra?.armado?.recubrimientoZapatas ? `; zapatas, ${p.obra.armado.recubrimientoZapatas} mm` : ""}`), ...dato("Exposición", d.exposicion)] : []),
    ...(hayZ && p.obra?.terreno?.tensionAdmisible ? dato("Tensión admisible", `${p.obra.terreno.tensionAdmisible} kPa`) : []),
    ...losas.flatMap((l) => {
      const a = p.armado?.forjados?.[l.id];
      const b = (x: "x-inf" | "x-sup" | "y-inf" | "y-sup") => (a?.base[x] ? textoBarrasForjado(a.base[x]) : "—");
      return a ? dato(`Armadura base ${l.id}`, `Inferior: X ${b("x-inf")}, Y ${b("y-inf")}. Superior: X ${b("x-sup")}, Y ${b("y-sup")}${l.reticular ? " (por nervio)" : ""}`) : [];
    }),
  ];
  const linea = (capa: Extract<Primitiva, { tipo: "linea" }>["capa"], puntos: Vec2[], cerrada = false): Primitiva => ({ tipo: "linea", capa, puntos, ...(cerrada ? { cerrada } : {}) });
  const caja = (capa: Extract<Primitiva, { tipo: "linea" }>["capa"], x = 2.5, y = 0, w = 5, h = 5) => linea(capa, rectangulo([x, y, w, h]), true);
  const rayado = (x: number, y: number, w: number, h: number): Primitiva => ({ tipo: "rayado", capa: "rayado", anillos: [rectangulo([x, y, w, h])], angulo: 45, paso: 1 });
  const acaba = (x: number, y: number, w: number, h: number): Primitiva => ({ tipo: "rayado", capa: "rayado", anillos: [rectangulo([x, y, w, h])], ...RAYADO_ACABA });
  const juntas = (paso: number): Primitiva => ({ tipo: "rayado", capa: "juntas", anillos: [rectangulo([0, 1, 10, 3])], angulo: 90, paso });
  const punta: Primitiva = { tipo: "relleno", capa: "barras", anillos: [[[10, 2.5], [7.6, 3.2], [7.6, 1.8]]] };
  const S: [Simbolo, Primitiva[], string][] = [
    ["pilar", [caja("pilares"), rayado(2.5, 0, 5, 5)], "Pilar que sigue o arranca en esta planta"],
    ["pilar-cambia", [caja("pilares", 3.2, 0.7, 3.6, 3.6), rayado(3.2, 0.7, 3.6, 3.6), caja("pilaresDebajo")], "Pilar que cambia de sección: a trazos, la de debajo"],
    ["pilar-acaba", [caja("pilaresFin"), acaba(2.5, 0, 5, 5)], "Pilar que acaba en esta planta"],
    ["muro", [caja("muros", 0, 1, 10, 3), rayado(0, 1, 10, 3)], "Muro de hormigón, con su espesor (e), en cm"],
    ["muro-acaba", [caja("murosFin", 0, 1, 10, 3), acaba(0, 1, 10, 3)], "Muro de hormigón que acaba en esta planta"],
    ["fabrica", [caja("fabrica", 0, 1, 10, 3), juntas(PASO_FABRICA)], "Muro de carga de ladrillo o de bloque, con su espesor (e), en cm"],
    ["fabrica-acaba", [caja("fabricaFin", 0, 1, 10, 3), juntas(2 * PASO_FABRICA)], "Muro de ladrillo o de bloque que acaba en esta planta"],
    ["viga", [linea("vigas", [[0, 4], [10, 4]]), linea("vigas", [[0, 1], [10, 1]])], "Viga: ancho × canto, en cm"],
    ["portico", [caja("simbolos", 2.5, 0.2, 5, 4.6), { tipo: "texto", capa: "texto", p: [5, 2.5], texto: "3", h: 2.5, anclaH: "centro", anclaV: "medio", negrita: true }], "Número del pórtico, delante del nombre de su viga"],
    ["barra", [linea("barras", [[0, 2.5], [10, 2.5]])], "Barra, en proyección"],
    ["barra-sube", [linea("barras", [[0, 2.5], [10, 2.5]]), punta], "Barra que sube desde esta planta: la flecha, hacia su extremo alto"],
    ["barra-baja", [linea("barrasDebajo", [[0, 2.5], [10, 2.5]]), punta], "Barra que llega desde la planta de abajo: la flecha, hacia su extremo alto"],
    ["barra-debajo", [linea("barrasDebajo", [[0, 2.5], [10, 2.5]])], "Barra que queda debajo de otra"],
    ["barra-vertical", [caja("barras", 3.2, 0.7, 3.6, 3.6), rayado(3.2, 0.7, 3.6, 3.6)], "Barra vertical, con su sección"],
    ["zapata", [caja("cimentacion", 0, 0, 10, 5)], "Zapata: medidas en planta y canto, en m"],
    ["encepado", [caja("cimentacion", 0, 0, 10, 5), { tipo: "circulo", capa: "cimentacion", c: [2.5, 2.5], r: 1.2 }, { tipo: "circulo", capa: "cimentacion", c: [7.5, 2.5], r: 1.2 }], "Encepado y sus micropilotes: canto, en m"],
    ["viguetas", [linea("simbolos", [[0, 2.5], [10, 2.5]]), linea("simbolos", [[2, 3.5], [0, 2.5], [2, 1.5]]), linea("simbolos", [[8, 3.5], [10, 2.5], [8, 1.5]])], "Dirección de las viguetas"],
    ["maciza", aspas([5, 2.5], 0, 2.5, 1).map((x) => linea("simbolos", x)), "Losa maciza"],
    ["pendiente", SIMBOLO_PENDIENTE, TEXTO_PENDIENTE],
    ["caseton", [caja("casetones", 0, 0, 4.5, 5), caja("casetones", 5.5, 0, 4.5, 5)], "Casetón. Donde no hay, el forjado es macizo (ábacos y bordes)"],
    ["hueco", [caja("forjados", 0, 0, 10, 5), linea("huecos", [[0, 0], [10, 5]]), linea("huecos", [[0, 5], [10, 0]])], "Hueco"],
  ];
  const notas: string[] = [`Cotas en metros. Escala 1:${escala}.`];
  if (r.simbolos.has("cm")) notas.push("En cm, lo que se separan de un eje las caras de un pilar, una viga o un muro. Sin acotar, van centrados en él. La cota de una viga vale para las que siguen su línea.");
  if (r.simbolos.has("zapata")) notas.push("Las zapatas aisladas sin acotar van centradas en su pilar.");
  if (r.simbolos.has("barra-aparte")) notas.push("Las barras que caen encima de una viga, un muro u otra barra se dibujan a su lado, con su nombre sobre su línea: van en su mismo plano vertical.");
  if (r.simbolos.has("alzado")) notas.push("S1, S2…: por dónde cortan la obra los alzados por una línea.");
  if (r.simbolos.has("borde")) notas.push("Las cotas que pasan del último eje llegan al borde de la estructura.");
  if (propuestos) notas.push("Ejes propuestos por el programa con las alineaciones de los pilares.");
  if (r.simbolos.has("aprox")) notas.push("≈: los pilares de ese eje no están todos en su recta; vale su cuadro de coordenadas.");
  const cuadros: Cuadro[] = [
    { titulo: "Datos de la planta", filas: planta_ },
    { titulo: "Símbolos", filas: S.filter(([s]) => r.simbolos.has(s)).map(([, dibujo, texto]) => ({ tipo: "simbolo", dibujo, texto })) },
    { titulo: "Notas", filas: notas.map((texto) => ({ tipo: "nota", texto })) },
  ];
  if (r.arrancan.length) {
    const n = (x: number) => x.toFixed(3).replace(".", ",").replace("-", "−");
    cuadros.push({
      titulo: "Coordenadas del centro de los pilares, m",
      filas: [{ tipo: "tabla", cabecera: true, celdas: ["Pilar", "X", "Y", "Sección"] }, ...r.arrancan.map((x): FilaCuadro => ({ tipo: "tabla", celdas: [x.id, n(x.p[0]), n(x.p[1]), x.seccion] }))],
    });
  }
  return cuadros;
}
