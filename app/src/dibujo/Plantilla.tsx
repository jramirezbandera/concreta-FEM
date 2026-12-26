/**
 * Lo que va en Propiedades mientras una herramienta de dibujo está activa (V2c-1, V2c-2 y V2c-3,
 * `dibujo.md` §2.1 y §9): su plantilla (lo que en CYPECAD pide el diálogo antes de colocar, pero sin diálogo: vale
 * para los siguientes), los enganches por fuente y por tipo y el ortogonal. Y el campo de teclado junto al cursor
 * (§2.3). Lo que la plantilla no dice se toma de lo último del mismo tipo en el proyecto (o de lo
 * típico: losa de 25 cm, reticular 25+5, muro de 25 cm); los valores de las cargas, nunca.
 *
 * La ayuda de la herramienta y su error van en el aviso del lienzo, no aquí: el panel es la plantilla.
 */
import { NUMEROS_MICROPILOTES, type NumeroMicropilotes } from "../../../src/comprobaciones/armadoEncepados.ts";
import { Check, Copy, FileImage, Flame, FlipHorizontal2, Move, Plus, RotateCw, Table2 } from "lucide-react";
import { createContext, Fragment, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { comoUna, describirSeccion, materialPropuesto, type UsoSeccion } from "../../../src/editor/gestores.ts";
import { cotasPlantas } from "../../../src/compilador/cotas.ts";
import type { ModeloFisico } from "../../../src/compilador/fisico.ts";
import type { ObraProyecto } from "../../../src/agente/obra.ts";
import type { Seis, Vec3 } from "../../../src/motor/modelo.ts";
import { operacionProponerEjes, plantasPilar, type Alinear, type NombreHerramienta, type Plantillas } from "../../../src/editor/dibujo/herramientas.ts";
import { ANCHO_ZUNCHO, COARTADOS, HUECO_MURO, plantillaLosaCimentacion, type PlantillaForjado } from "../../../src/editor/dibujo/piezas.ts";
import type { PlantillaCargas } from "../../../src/editor/dibujo/cargas.ts";
import { casoCargasMuertas } from "../../../src/editor/casos.ts";
import { nieveObra } from "../../../src/compilador/nieve.ts";
import type { Operacion } from "../../../src/editor/operaciones.ts";
import { leerChapa } from "../../../src/editor/chapas.ts";
import { CHAPA_TIPICA, DEF_TABLAS, leerBalasto, VIGUETA_TIPICA, type NombreTabla } from "../../../src/editor/tablas.ts";
import { materialDePano, seccionDePano } from "../../../src/compilador/vigueta.ts";
import { LONGITUD_MAXIMA } from "../../../src/editor/celdas.ts";
import { esEditar, type NombreEditar, type PlantillaEditar } from "../../../src/editor/dibujo/editar.ts";
import { esPlantillaDxf, type NombrePlantillaDxf } from "../../../src/editor/dibujo/herramientaPlantilla.ts";
import { seccionBarra, type PlantillaBarra } from "../../../src/editor/dibujo/barra.ts";
import { LADO_ABACO } from "../../../src/editor/dibujo/abaco.ts";
import { cargaEnFaldones } from "../../../src/editor/cargasPieza.ts";
import { leerLuces, operacionReticula } from "../../../src/editor/dibujo/reticula.ts";
import { IcAbacos, IcEncepado, IcZapata, IcVigaCimentacion, IcApoyo, IcApoyoLineal, IcBarra, IcEjes, IcEmpuje, IcEnBarra, IcCubierta, IcEscalera, IcHueco, IcInclinar, IcLineal, IcLosa, IcLosaCimentacion, IcZapataCorrida, IcFabrica, IcMuro, IcPilar, IcPuntual, IcSuperficie, IcViga, type Icono } from "../armazon/iconos.tsx";
import { Ayuda } from "../componentes/Ayuda.tsx";
import { Cabecera, Seccion } from "../componentes/comunes.tsx";
import { abrirGestor, EDITAR, esDelGestor, NUEVA, OpcionesGestor } from "../editor/referencia.tsx";
import { esFabrica, murosDeFabrica } from "../../../src/compilador/fabrica.ts";
import { admiteMaterial, type PiezaConMaterial } from "../../../src/compilador/materialesPieza.ts";
import { fabricaEfectiva } from "../../../src/editor/dibujo/muroFabrica.ts";
import { seccionDeMadera } from "../../../src/editor/madera.ts";
import { OPCIONES_R } from "../../../src/editor/maderaDatos.ts";
import { R_ZONA_DEFECTO } from "../../../src/editor/dibujo/zonaIncendio.ts";
import { idZonaIncendio, zonasDePlanta } from "../../../src/editor/zonasIncendio.ts";
import type { Resistencia } from "../../../src/comprobaciones/incendio/datos.ts";
import { rotuloCota } from "../../../src/agente/render/ejes.ts";
import { cota, fmt, plural } from "../fmt.ts";
import { NombreCampo } from "../componentes/NombreCampo.tsx";
import { admitePeraltada } from "../../../src/editor/ficha.ts";
import { OpcionesPosicion } from "../editor/CroquisViga.tsx";
import { FIJO, SelectorPuntoFijo } from "../editor/PuntoFijo.tsx";
import { ControlCoartados } from "../editor/Vinculos.tsx";
import type { ControladorDibujo, Instantanea } from "./controlador.ts";
import { Grupo } from "../componentes/Grupo.tsx";
import { PlantillaCubierta } from "./PlantillaCubierta.tsx";
import { PlantillaEscaleraForm } from "./PlantillaEscalera.tsx";
import { PlantillaMuroFabricaForm } from "./PlantillaMuroFabrica.tsx";
import { PlantillaInclinarPanel } from "./PlantillaInclinar.tsx";
import { PlantillaForjadoPanel } from "./PlantillaForjado.tsx";
import { Vacio } from "../componentes/Vacio.tsx";

/** V2c-3: los iconos de editar, de lucide. */
export const IcMover: Icono = ({ size }) => <Move size={size} strokeWidth={1.5} aria-hidden="true" />;
export const IcCopiar: Icono = ({ size }) => <Copy size={size} strokeWidth={1.5} aria-hidden="true" />;
export const IcGirar: Icono = ({ size }) => <RotateCw size={size} strokeWidth={1.5} aria-hidden="true" />;
export const IcSimetria: Icono = ({ size }) => <FlipHorizontal2 size={size} strokeWidth={1.5} aria-hidden="true" />;
/** V2c-4: la plantilla DXF. */
export const IcPlantillaDxf: Icono = ({ size }) => <FileImage size={size} strokeWidth={1.5} aria-hidden="true" />;

type Herramienta = Exclude<NombreHerramienta, "elegir" | NombreEditar | NombrePlantillaDxf>;
const TITULO: Record<Herramienta, string> = {
  ejes: "Ejes",
  pilar: "Pilar",
  viga: "Viga",
  barraNiveles: "Barra",
  forjado: "Forjado",
  losaCimentacion: "Losa de cimentación",
  hueco: "Hueco",
  // Los dos pasos de una sola herramienta (`PlantillaCubierta`)
  faldon: "Cubierta ligera",
  fachada: "Cubierta ligera",
  escalera: "Escalera",
  abaco: "Ábaco",
  inclinar: "Inclinar",
  zapata: "Zapata",
  vigaCimentacion: "Viga de cimentación",
  zapataCorrida: "Zapata corrida",
  encepado: "Encepado",
  zonaIncendio: "Zona de incendio",
  muro: "Muro",
  muroFabrica: "Muro de fábrica",
  apoyo: "Apoyo",
  apoyoLineal: "Apoyo lineal",
  puntual: "Carga puntual",
  lineal: "Carga lineal",
  superficie: "Carga de superficie",
  barra: "Carga por elemento",
  empuje: "Empuje",
};
const ICONO = { ejes: IcEjes, pilar: IcPilar, viga: IcViga, barraNiveles: IcBarra, forjado: IcLosa, losaCimentacion: IcLosaCimentacion, hueco: IcHueco, faldon: IcCubierta, fachada: IcCubierta, escalera: IcEscalera, abaco: IcAbacos, inclinar: IcInclinar, zapata: IcZapata, vigaCimentacion: IcVigaCimentacion, zapataCorrida: IcZapataCorrida, encepado: IcEncepado, zonaIncendio: Flame, muro: IcMuro, muroFabrica: IcFabrica, apoyo: IcApoyo, apoyoLineal: IcApoyoLineal, puntual: IcPuntual, lineal: IcLineal, superficie: IcSuperficie, barra: IcEnBarra, empuje: IcEmpuje } as const;
const TABLA: Record<Herramienta, NombreTabla> = {
  ejes: "ejes",
  pilar: "pilares",
  viga: "vigas",
  barraNiveles: "barras",
  forjado: "forjados",
  losaCimentacion: "forjados",
  hueco: "forjados",
  faldon: "faldones",
  fachada: "fachadas",
  escalera: "escaleras",
  abaco: "forjados",
  inclinar: "forjados",
  zapata: "pilares",
  vigaCimentacion: "pilares",
  zapataCorrida: "muros",
  encepado: "pilares",
  zonaIncendio: "plantas",
  muro: "muros",
  muroFabrica: "murosFabrica",
  apoyo: "apoyos",
  apoyoLineal: "apoyosLineales",
  puntual: "cargas",
  lineal: "cargas",
  superficie: "cargas",
  barra: "cargas",
  empuje: "cargas",
};

/**
 * La sección de por defecto de una herramienta: la más usada por los objetos de su tipo; si no, la
 * primera cuyo id empieza por su letra (P, V); si no, la primera que no es del otro tipo (ni la usa ni
 * empieza por su letra). Si no hay ninguna, nada: la plantilla pide una sección nueva, en lugar de
 * dibujar las vigas con la del pilar.
 */
export function seccionPorDefecto(m: ModeloFisico, tipo: "pilares" | "vigas"): string | undefined {
  const n = new Map<string, number>();
  for (const o of m[tipo] ?? []) n.set(o.seccion, (n.get(o.seccion) ?? 0) + 1);
  let mejor: string | undefined;
  for (const [s, k] of n) if (m.secciones.some((x) => x.id === s) && (!mejor || k > n.get(mejor)!)) mejor = s;
  const [letra, otraLetra] = tipo === "pilares" ? ["P", "V"] : ["V", "P"];
  const delOtro = new Set((m[tipo === "pilares" ? "vigas" : "pilares"] ?? []).map((o) => o.seccion));
  return mejor ?? m.secciones.find((s) => s.id.startsWith(letra))?.id ?? m.secciones.find((s) => !delOtro.has(s.id) && !s.id.startsWith(otraLetra))?.id;
}

/** El material de por defecto de esa pieza: el más usado por los objetos de esa lista; si no, el primero de hormigón; si no, el primero que admite. */
function materialPorDefecto(m: ModeloFisico, xs: readonly { material: string }[], pieza: PiezaConMaterial): string | undefined {
  const valen = m.materiales.filter((x) => admiteMaterial(pieza, x.tipo));
  const n = new Map<string, number>();
  for (const o of xs) n.set(o.material, (n.get(o.material) ?? 0) + 1);
  let mejor: string | undefined;
  for (const [s, k] of n) if (valen.some((x) => x.id === s) && (!mejor || k > n.get(mejor)!)) mejor = s;
  return mejor ?? valen.find((x) => x.tipo === "hormigon")?.id ?? valen[0]?.id;
}

/**
 * La plantilla de Forjado con lo que no dice tomado del último forjado de su tipo (o de lo típico). El
 * pp no se hereda: sin él, sale de la sección y del casetón o la bovedilla (`pesoForjado.ts`).
 */
function forjadoEfectivo(m: ModeloFisico, t: PlantillaForjado, obra?: ObraProyecto): PlantillaForjado {
  const tipo = t.tipo ?? "maciza";
  const pieza = tipo === "unidireccional" ? "viguetas" : "losa";
  const materialValido = (s: string | undefined) => (s && m.materiales.some((x) => x.id === s && admiteMaterial(pieza, x.tipo)) ? s : undefined);
  if (tipo === "unidireccional") {
    const u = m.panos?.at(-1);
    // UN: del último, si es de las mismas viguetas; una T dada con su sección, por sus medidas
    const deFamilia = (tp: "acero" | "madera") => (s: string | undefined) => (s && m.materiales.find((x) => x.id === m.secciones.find((y) => y.id === s)?.material)?.tipo === tp ? s : undefined);
    const su = u && seccionDePano(m, u);
    const tipoU = u && materialDePano(m, u)?.tipo;
    const vigueta = t.vigueta ?? (u?.chapa ? "chapa" : tipoU === "acero" ? "metalica" : tipoU === "madera" ? "madera" : "hormigon");
    const comun = { ...t, tipo, vigueta, bovedilla: t.bovedilla ?? u?.bovedilla, direccion: t.direccion ?? u?.direccion };
    if (vigueta === "chapa") {
      const deU = u?.chapa && (({ canto: _c, material: _m, ...x }) => x)(u.chapa);
      const de = leerChapa(CHAPA_TIPICA.chapa);
      return {
        ...comun,
        seccion: undefined,
        chapa: t.chapa ?? deU ?? (typeof de === "object" ? de : undefined),
        espesor: t.espesor ?? u?.chapa?.canto ?? CHAPA_TIPICA.canto,
        continuas: t.continuas ?? (u?.chapa ? u.continuas : undefined),
        material: materialValido(t.material) ?? materialValido(obra?.materiales?.forjados) ?? materialValido(u?.chapa?.material) ?? materialPorDefecto(m, m.losas ?? [], pieza),
      };
    }
    if (vigueta === "hormigon") {
      const T = su?.forma === "T" && tipoU === "hormigon" && !u?.chapa ? su : undefined;
      const mu = T && m.materiales.find((x) => x.id === T.material)?.id;
      const V = VIGUETA_TIPICA;
      return {
        ...comun,
        seccion: undefined,
        intereje: t.intereje ?? (T ? u!.intereje : V.intereje),
        nervio: t.nervio ?? T?.bw ?? V.nervio,
        cantoBovedilla: t.cantoBovedilla ?? (T ? Math.round((T.h - T.hf) * 1e9) / 1e9 : V.bovedilla),
        capa: t.capa ?? T?.hf ?? V.capa,
        material: materialValido(t.material) ?? materialValido(obra?.materiales?.forjados) ?? mu ?? materialPorDefecto(m, m.losas ?? [], pieza),
      };
    }
    const igual = (vigueta === "metalica") === (tipoU === "acero") && (vigueta === "madera") === (tipoU === "madera") ? u : undefined;
    const suya = deFamilia(vigueta === "metalica" ? "acero" : "madera");
    const seccion = suya(t.seccion) ?? suya(igual?.seccion) ?? m.secciones.find((s) => suya(s.id))?.id;
    return { ...comun, seccion, intereje: t.intereje ?? igual?.intereje ?? VIGUETA_TIPICA.intereje, continuas: t.continuas ?? igual?.continuas, ...(vigueta === "metalica" ? { capa: t.capa ?? igual?.capa ?? VIGUETA_TIPICA.capa } : {}) };
  }
  const losas = (m.losas ?? []).filter((l) => (l.cimentacion ? "cimentacion" : l.reticular ? "reticular" : "maciza") === tipo);
  const u = losas.at(-1);
  // DO: el de la obra manda sobre el del último forjado y el más usado (no sobre el de la plantilla)
  const material = materialValido(t.material) ?? materialValido(obra?.materiales?.forjados) ?? materialValido(u?.material) ?? materialPorDefecto(m, m.losas ?? [], pieza);
  if (tipo === "maciza") return { ...t, tipo, espesor: t.espesor ?? u?.espesor ?? 0.25, material };
  if (tipo === "cimentacion") {
    // LC2: el balasto y lo demás, del último de su tipo (no hay uno típico: lo da el estudio geotécnico)
    const c = u?.cimentacion;
    const kh = typeof c?.horizontal === "object" ? c.horizontal.kh : undefined;
    return { ...t, tipo, espesor: t.espesor ?? u?.espesor ?? 0.6, material, balasto: t.balasto ?? c?.balasto, kh: t.kh ?? kh, tensionAdmisible: t.tensionAdmisible ?? c?.tensionAdmisible };
  }
  const r = u?.reticular;
  return { ...t, tipo, espesor: t.espesor ?? u?.espesor ?? 0.3, material, intereje: t.intereje ?? r?.intereje ?? 0.8, nervio: t.nervio ?? r?.nervio ?? 0.12, capa: t.capa ?? r?.capa ?? 0.05, caseton: t.caseton ?? r?.caseton };
}

/** La plantilla con lo de por defecto donde no hay nada válido; `caso`, el activo de la barra de Cargas. */
export function plantillasEfectivas(m: ModeloFisico | null, t: Plantillas, caso?: string, obra?: ObraProyecto): Plantillas {
  if (!m) return t;
  const valida = (s: string | undefined) => (s && m.secciones.some((x) => x.id === s) ? s : undefined);
  // Los de fábrica, con su herramienta: ni su espesor ni su material son los de uno de hormigón
  const deFabrica = murosDeFabrica(m);
  const muros = (m.muros ?? []).filter((w) => !deFabrica.has(w.id));
  const deMuro = (id: string | undefined) => m.materiales.find((x) => x.id === id && !esFabrica(x) && admiteMaterial("muro", x.tipo))?.id;
  const materialMuro = deMuro(t.muro?.material) ?? deMuro(obra?.materiales?.muros) ?? materialPorDefecto({ ...m, materiales: m.materiales.filter((x) => !esFabrica(x)) }, muros, "muro");
  return {
    ...t,
    pilar: { ...t.pilar, seccion: valida(t.pilar.seccion) ?? seccionPorDefecto(m, "pilares") },
    viga: { ...t.viga, seccion: valida(t.viga.seccion) ?? seccionPorDefecto(m, "vigas") },
    barraNiveles: { ...t.barraNiveles, seccion: valida(t.barraNiveles?.seccion) ?? seccionBarra(m), fin: t.barraNiveles?.fin && m.plantas.some((x) => x.id === t.barraNiveles!.fin) ? t.barraNiveles.fin : undefined },
    forjado: forjadoEfectivo(m, t.forjado ?? {}, obra),
    losaCimentacion: forjadoEfectivo(m, plantillaLosaCimentacion(t.losaCimentacion), obra),
    // El de una ligera lo propone `datosEscalera`, que no se queda con uno que no es de su tipo
    escalera: { ...t.escalera, material: t.escalera?.material && m.materiales.some((x) => x.id === t.escalera!.material) ? t.escalera.material : materialPropuesto(m, "hormigon", obra?.materiales?.forjados) },
    hueco: { ...t.hueco, z0: t.hueco?.z0 ?? HUECO_MURO.z0, z1: t.hueco?.z1 ?? HUECO_MURO.z1 },
    muro: { ...t.muro, espesor: t.muro?.espesor ?? muros.at(-1)?.espesor ?? 0.25, material: materialMuro },
    muroFabrica: fabricaEfectiva(m, t.muroFabrica ?? {}),
    apoyo: { coartados: t.apoyo?.coartados ?? COARTADOS.empotrado },
    apoyoLineal: { coartados: t.apoyoLineal?.coartados ?? COARTADOS.uz },
    cargas: { ...t.cargas, ...(caso ? { caso } : {}) },
  };
}

const ALINEAR: { v: Alinear; texto: string; ayuda: string }[] = [
  { v: "eje", texto: "Eje", ayuda: "El eje de la viga, por donde se hace clic." },
  { v: "izquierda", texto: "Cara izq.", ayuda: "La cara izquierda de la viga (según el sentido del dibujo) va en la del pilar en los tramos que nacen o acaban en uno, y en la línea dibujada en los demás." },
  { v: "derecha", texto: "Cara der.", ayuda: "La cara derecha de la viga (según el sentido del dibujo) va en la del pilar en los tramos que nacen o acaban en uno, y en la línea dibujada en los demás." },
];

interface Props {
  foto: Instantanea;
  ctrl: ControladorDibujo;
  modelo: ModeloFisico;
  /** La planta de la vista activa. */
  planta: string | null;
  plantillas: Plantillas;
  setPlantillas: (p: Plantillas) => void;
  editar: (o: Operacion, etiqueta: string) => string | null;
  abrirTabla: (t: NombreTabla) => void;
  /** AC: «En todos los pilares…» de la herramienta Ábaco (el diálogo de antes). */
  abacosEnPilares?: () => void;
  /** Sale de dibujar y elige lo recién colocado, para corregir su punto en Propiedades. */
  corregir: (id: string) => void;
}

export function PlantillaDibujo({ foto, ctrl, modelo: m, planta, plantillas: t, setPlantillas, editar, abrirTabla, abacosEnPilares, corregir }: Props) {
  const h = foto.herramienta;
  // Al activar una herramienta a la que le falta algo (la sección, el valor de la carga), el foco va a ese campo
  const region = useRef<HTMLDivElement>(null);
  const faltaAlEntrar = useRef(foto.falta);
  faltaAlEntrar.current = foto.falta;
  useEffect(() => {
    if (faltaAlEntrar.current) region.current?.querySelector<HTMLElement>("[data-falta-campo]")?.focus({ preventScroll: true });
  }, [h]);
  // Los campos con algo que no vale (el mensaje del primero), para la herramienta
  const invalidos = useRef(new Map<string, string>());
  const viva = useCallback(
    (campo: string, mensaje: string | null) => {
      if (mensaje) invalidos.current.set(campo, mensaje);
      else invalidos.current.delete(campo);
      ctrl.ponerInvalido([...invalidos.current.values()][0] ?? null);
    },
    [ctrl],
  );
  const creado = foto.creado && m.pilares?.some((p) => p.id === foto.creado!.id) ? foto.creado : null;
  const avisos = foto.aviso?.split("\n") ?? [];
  if (h === "elegir") return null;
  if (esEditar(h)) return <PlantillaEditarPanel h={h} foto={foto} ctrl={ctrl} modelo={m} planta={planta} t={t.editar ?? {}} poner={(c) => setPlantillas({ ...t, editar: { ...t.editar, ...c } })} />;
  if (esPlantillaDxf(h))
    return (
      <div role="region" aria-label={`Dibujar · ${h === "colocarPlantilla" ? "Colocar" : "Girar"} la plantilla`}>
        <Cabecera icono={IcPlantillaDxf} tipo={`${h === "colocarPlantilla" ? "Colocar" : "Girar"} la plantilla DXF${planta ? ` en ${planta}` : ""}`} titulo={t.dxf?.nombre ?? "—"} />
        <p className="nota">{foto.ayuda} Lo que se mueve es la plantilla, no el modelo; su traslación y su giro, también en el navegador.</p>
      </div>
    );
  const Icono = ICONO[h];
  const cotas = cotasPlantas(m.plantas);
  const opcionesPlantas = m.plantas.map((p, i) => (
    <option key={p.id} value={p.id}>
      {`${p.id} · ${cota(cotas[i])}`}
    </option>
  ));
  const pl = planta ? plantasPilar(m, planta, t.pilar) : null;
  const plMuro = planta && h === "muro" ? plantasPilar(m, planta, t.muro ?? {}, "del muro") : null;
  const propuesta = h === "ejes" ? operacionProponerEjes(m) : null;
  const ponerPilar = (c: Partial<Plantillas["pilar"]>) => setPlantillas({ ...t, pilar: { ...t.pilar, ...c } });
  const seccionPilar = m.secciones.find((s) => s.id === t.pilar.seccion);
  // GE3: «Nuevas plantas…» al final de «desde» y «hasta»; añadirlas es un paso de deshacer
  const elegirPlanta = (campo: "desde" | "hasta", v: string) => {
    if (!esDelGestor(v)) return ponerPilar({ [campo]: v || undefined });
    const actual = t.pilar[campo] ?? (campo === "hasta" ? planta : m.plantas.at(-1)?.id) ?? undefined;
    abrirGestor({
      coleccion: "plantas",
      ...(v === EDITAR && actual ? { id: actual } : { nueva: true }),
      ...(actual ? { planta: actual } : {}),
      para: `«${campo}» de la plantilla de Pilar`,
      alElegir: (id, crear) => {
        if (crear.length) {
          const e = editar(comoUna(crear), `Plantas nuevas (${id}…)`);
          if (e) return e;
        }
        ponerPilar({ [campo]: id });
        return null;
      },
    });
  };
  return (
    <PlantillaViva.Provider value={viva}>
    <div
      ref={region}
      className="plantilla-v5"
      role="region"
      aria-label={`Dibujar · ${TITULO[h]}`}
      // Intro y Esc devuelven las teclas al dibujo (en un campo, las de la herramienta no cuentan)
      onKeyDown={(x) => (x.key === "Enter" || x.key === "Escape") && x.target instanceof HTMLInputElement && x.target.blur()}
    >
      <Cabecera icono={Icono} tipo={h === "inclinar" ? "Editar un forjado" : `Dibujar${planta ? ` en ${planta}` : ""}`} titulo={TITULO[h]}>
        <button type="button" className="btn" title={`Abrir la tabla de ${DEF_TABLAS[TABLA[h]].titulo.toLowerCase()}`} onClick={() => abrirTabla(TABLA[h])}>
          <Table2 size={14} />
          Tabla
        </button>
      </Cabecera>
      {/* M-17: la ayuda entera (en la vista va sólo su primera frase) */}
      {foto.ayuda && <p className="nota" data-ayuda-herramienta>{foto.ayuda}</p>}
      {!foto.error && foto.hecho && (
        <p className="dib-hecho" role="status">
          <Check size={14} />
          <span className="min-w-0 flex-1 truncate">
            {foto.hecho}
            {creado && <span className="block truncate" data-colocado>{`en (${rotuloCota(creado.p[0])}; ${rotuloCota(creado.p[1])}) m`}</span>}
          </span>
          {creado && (
            <button type="button" className="enlace" onClick={() => corregir(creado.id)} title="Deja de dibujar y lo elige: su x y su y, en Propiedades">
              Corregir
            </button>
          )}
          <span className="dib-tecla">{/^Deshecho/.test(foto.hecho) ? "Ctrl+Y" : "Ctrl+Z"}</span>
        </p>
      )}
      {!foto.error && foto.hecho && avisos.slice(0, 3).map((a) => <p key={a} className="msj warn" data-aviso-herramienta>{a}</p>)}
      {!foto.error && foto.hecho && avisos.length > 3 && <p className="nota">Y {avisos.length - 3} más, abajo, en Diagnósticos.</p>}

      {h === "pilar" && (
        <Seccion titulo="Plantilla" valor="para los siguientes">
          <div className="py-1">
            <label className="campo">
              <span><NombreCampo texto="desde" /></span>
              <select className="sel" value={t.pilar.desde ?? ""} aria-label="Planta de la base" onChange={(x) => elegirPlanta("desde", x.target.value)}>
                <option value="">{`${m.plantas.at(-1)?.id ?? "—"} · la más baja`}</option>
                {opcionesPlantas}
                <OpcionesGestor coleccion="plantas" valor={t.pilar.desde ?? ""} />
              </select>
            </label>
            <label className="campo">
              <span><NombreCampo texto="hasta" /></span>
              <select className="sel" value={t.pilar.hasta ?? ""} aria-label="Planta de la cabeza" data-error={!!pl && !pl.ok} onChange={(x) => elegirPlanta("hasta", x.target.value)}>
                <option value="">{`${planta ?? "—"} · la de la vista`}</option>
                {opcionesPlantas}
                <OpcionesGestor coleccion="plantas" valor={t.pilar.hasta ?? ""} />
              </select>
              {pl && !pl.ok && <p className="error">{pl.mensaje}</p>}
            </label>
            <CampoSeccion modelo={m} valor={t.pilar.seccion} tipo="P" editar={editar} onCambio={(s) => ponerPilar({ seccion: s })} />
            <NumeroCampo etiqueta="giro" unidad="°" valor={t.pilar.giro} onCambio={(g) => ponerPilar({ giro: g })} ayuda="Del canto h, desde +X y en sentido antihorario." />
            <div className="campo">
              <NombreCampo texto="Punto fijo" />
              <SelectorPuntoFijo seccion={seccionPilar} giro={t.pilar.giro ?? 0} valor={t.pilar.fijo ?? "centro"} onCambio={(f) => ponerPilar({ fijo: f === "centro" ? undefined : f })} />
              <p>
                El clic pone <b className="font-medium text-text-secondary">{FIJO[t.pilar.fijo ?? "centro"]}</b> de la sección, y ahí se queda en todas las plantas.
              </p>
            </div>
          </div>
        </Seccion>
      )}

      {h === "viga" && (
        <Seccion titulo="Plantilla" valor="para las siguientes">
          <div className="py-1">
            <CampoSeccion modelo={m} valor={t.viga.seccion} tipo="V" editar={editar} onCambio={(s) => setPlantillas({ ...t, viga: { ...t.viga, seccion: s } })} />
            <div className="campo">
              <span><NombreCampo texto="alinear" /></span>
              <Grupo rol="radiogroup" etiqueta="Alinear" className="seg dib-seg">
                {ALINEAR.map((a) => (
                  <button key={a.v} type="button" role="radio" aria-checked={(t.viga.alinear ?? "eje") === a.v} data-on={(t.viga.alinear ?? "eje") === a.v} onClick={() => setPlantillas({ ...t, viga: { ...t.viga, alinear: a.v } })}>
                    {a.texto}
                  </button>
                ))}
              </Grupo>
              <p>{ALINEAR.find((a) => a.v === (t.viga.alinear ?? "eje"))!.ayuda}</p>
            </div>
            {admitePeraltada(m, m.secciones.find((s) => s.id === t.viga.seccion)) && (
              <div className="campo campo-ancho">
                <span><NombreCampo texto="posición" /></span>
                <OpcionesPosicion peraltada={!!t.viga.peraltada} onCambio={(p) => setPlantillas({ ...t, viga: { ...t.viga, peraltada: p || undefined } })} />
              </div>
            )}
            <label className="chk">
              <input type="checkbox" checked={t.viga.porVanos !== false} onChange={(x) => setPlantillas({ ...t, viga: { ...t.viga, porVanos: x.target.checked ? undefined : false } })} />
              <span>Una viga por tramo (se corta en cada clic y en cada pilar)</span>
            </label>
            <p className="nota">{t.viga.porVanos !== false ? "Cada tramo entre dos clics es una viga, con sus esfuerzos y su nombre; los pilares que atraviesa la línea también la cortan." : "Todo lo dibujado es una sola viga de varios tramos. Para el cálculo da lo mismo: la viga se parte igual en cada pilar."}</p>
            {seccionDeMadera(m, t.viga.seccion) && <p className="nota">De madera: sus extremos salen articulados. Se cambia con «Uniones».</p>}
          </div>
        </Seccion>
      )}

      {h === "barraNiveles" && <PlantillaBarraPanel modelo={m} t={t.barraNiveles ?? {}} opcionesPlantas={opcionesPlantas} editar={editar} poner={(c) => setPlantillas({ ...t, barraNiveles: { ...t.barraNiveles, ...c } })} />}

      {h === "ejes" && (
        <Seccion titulo="Ejes de replanteo" valor={m.ejes?.length ? `${m.ejes.length}` : undefined}>
          <p className="nota">Dos clics por eje. Sin ejes en el proyecto, los que se ven salen de las alineaciones de los pilares: «Proponer ejes» los guarda.</p>
          <div className="px-3.5 pb-3">
            <button type="button" className="btn" disabled={!propuesta} title={propuesta ? "Guarda en el proyecto los ejes que se ven, propuestos por las alineaciones de los pilares" : "Sólo sin ejes en el proyecto y con pilares alineados"} onClick={() => propuesta && editar(propuesta.operacion, propuesta.etiqueta)}>
              Proponer ejes
            </button>
          </div>
        </Seccion>
      )}
      {h === "ejes" && <PanelReticula modelo={m} editar={editar} />}

      {h === "forjado" && <PlantillaForjadoPanel modelo={m} planta={planta} t={t.forjado ?? {}} poner={(c, limpiar) => setPlantillas({ ...t, forjado: limpiar ? c : { ...t.forjado, ...c } })} editar={editar} />}
      {h === "losaCimentacion" && <PlantillaForjadoPanel modelo={m} planta={planta} t={plantillaLosaCimentacion(t.losaCimentacion)} poner={(c) => setPlantillas({ ...t, losaCimentacion: { ...t.losaCimentacion, ...c } })} editar={editar} />}

      {h === "hueco" && (
        <>
          {/* M-16: lo de un forjado y lo de un muro, cada uno con su título (antes, z0 y z1 iban debajo del rectángulo sin decir que eran del muro) */}
          <p className="nota">El primer clic dice dónde va: dentro de un forjado, o encima de un muro (dos clics por su eje).</p>
          <Seccion titulo="En un forjado" valor="para los siguientes">
            <div className="py-1">
              <Segmentado
                etiqueta="forma"
                valor={t.hueco?.modo ?? "rectangulo"}
                opciones={[
                  ["rectangulo", "Rectángulo"],
                  ["poligono", "Polígono"],
                ]}
                onCambio={(modo) => setPlantillas({ ...t, hueco: { ...t.hueco, modo } })}
                ayuda={(t.hueco?.modo ?? "rectangulo") === "rectangulo" ? "Dos esquinas opuestas, en los ejes del ortogonal." : "Clic a clic; Intro o un clic en el primero lo cierra."}
              />
              <CampoZunchos t={t.hueco ?? {}} poner={(c) => setPlantillas({ ...t, hueco: { ...t.hueco, ...c } })} ayuda="Un zuncho en cada lado del hueco que no va sobre una viga o un muro. En una losa, de este ancho. En un forjado de viguetas o de chapa, brochales del material del forjado que recogen las viguetas cortadas." />
            </div>
          </Seccion>
          <Seccion titulo="En un muro" valor="para los siguientes">
            <div className="py-1">
              <NumeroCampo etiqueta="z0" unidad="m" valor={t.hueco?.z0} onCambio={(z0) => setPlantillas({ ...t, hueco: { ...t.hueco, z0 } })} ayuda="La altura del borde de abajo del hueco sobre la cara superior del forjado de abajo. El hueco va en el tramo de muro que llega a la planta de la vista desde la de debajo." />
              <NumeroCampo etiqueta="z1" unidad="m" valor={t.hueco?.z1} onCambio={(z1) => setPlantillas({ ...t, hueco: { ...t.hueco, z1 } })} ayuda="La del borde de arriba, desde el mismo forjado." />
            </div>
          </Seccion>
        </>
      )}

      {h === "abaco" && (
        <>
          <p className="nota">Un ábaco macizo en un forjado reticular. Si solapa con otro, o queda a menos de media malla, se unen en el rectángulo que los envuelve según los nervios.</p>
          <Seccion titulo="Plantilla" valor="para los siguientes">
            <div className="py-1">
              <Segmentado
                etiqueta="forma"
                valor={t.abaco?.modo ?? "pilar"}
                opciones={[
                  ["pilar", "En un pilar"],
                  ["rectangulo", "Rectángulo"],
                ]}
                onCambio={(modo) => setPlantillas({ ...t, abaco: { ...t.abaco, modo } })}
                ayuda={(t.abaco?.modo ?? "pilar") === "pilar" ? "Un clic en un pilar: un rectángulo centrado en él, de estas medidas." : "Dos esquinas opuestas, según los nervios del forjado del primer clic."}
              />
              {(t.abaco?.modo ?? "pilar") === "pilar" && (
                <>
                  <NumeroCampo etiqueta="según los nervios" unidad="m" valor={t.abaco?.a ?? LADO_ABACO} onCambio={(a) => setPlantillas({ ...t, abaco: { ...t.abaco, a } })} ayuda="El lado del ábaco en la dirección de los nervios (el eje 1 del forjado)." />
                  <NumeroCampo etiqueta="en perpendicular" unidad="m" valor={t.abaco?.b ?? t.abaco?.a ?? LADO_ABACO} onCambio={(b) => setPlantillas({ ...t, abaco: { ...t.abaco, b } })} ayuda="El lado en la perpendicular a los nervios." />
                </>
              )}
            </div>
          </Seccion>
          {abacosEnPilares && (
            <div className="px-3.5 py-2">
              <button type="button" className="btn" onClick={abacosEnPilares} title="Un ábaco en cada pilar que llega a un forjado reticular, diciendo antes qué hace">
                En todos los pilares…
              </button>
            </div>
          )}
        </>
      )}

      {h === "inclinar" && <PlantillaInclinarPanel t={t.inclinar ?? {}} modelo={m} planta={planta} poner={(c) => setPlantillas({ ...t, inclinar: { ...t.inclinar, ...c } })} />}
      {h === "zapata" && <PlantillaZapataForm t={t} setPlantillas={setPlantillas} />}
      {h === "vigaCimentacion" && <PlantillaVigaCimentacionForm t={t} setPlantillas={setPlantillas} />}
      {h === "encepado" && <PlantillaEncepadoForm t={t} setPlantillas={setPlantillas} />}
      {h === "zapataCorrida" && <PlantillaZapataCorridaForm t={t} setPlantillas={setPlantillas} />}
      {h === "escalera" && <PlantillaEscaleraForm modelo={m} planta={planta} t={t} setPlantillas={setPlantillas} editar={editar} />}
      {(h === "faldon" || h === "fachada") && <PlantillaCubierta paso={h} ir={(p) => p !== h && ctrl.ponerHerramienta(p)} modelo={m} editar={editar} />}
      {h === "zonaIncendio" && (
        <Seccion titulo="Plantilla" valor="para la siguiente">
          <div className="py-1">
            <label className="campo">
              <span>
                <NombreCampo texto="nombre" />
              </span>
              <input className="sel texto" aria-label="Nombre de la zona" value={t.zonaIncendio?.nombre ?? ""} placeholder="Garaje" onChange={(x) => setPlantillas({ ...t, zonaIncendio: { ...t.zonaIncendio, nombre: x.target.value || undefined } })} />
            </label>
            <label className="campo">
              <span>
                <NombreCampo texto="resistencia al fuego" />
              </span>
              <select className="sel" aria-label="Resistencia de la zona" value={String(t.zonaIncendio?.resistencia ?? R_ZONA_DEFECTO)} onChange={(x) => setPlantillas({ ...t, zonaIncendio: { ...t.zonaIncendio, resistencia: Number(x.target.value) as Resistencia } })}>
                {OPCIONES_R.map(([r, n]) => (
                  <option key={r} value={r}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <p className="nota">Las piezas de dentro toman su resistencia; la que queda entre dos, la mayor. No cambia el cálculo.</p>
          </div>
        </Seccion>
      )}
      {h === "zonaIncendio" && zonasDePlanta(ctrl.obra, planta).length > 0 && (
        <Seccion titulo={`Zonas de ${planta}`} valor={zonasDePlanta(ctrl.obra, planta).length}>
          <p className="nota">Un clic en una deja de dibujar y la elige, para cambiarla o quitarla.</p>
          <div className="fichas">
            {zonasDePlanta(ctrl.obra, planta).map((z) => (
              <button key={z.id} type="button" onClick={() => corregir(idZonaIncendio(z.id))} title={`Elegir la zona «${z.id}»`}>
                {z.id} · R {z.resistencia}
              </button>
            ))}
          </div>
        </Seccion>
      )}

      {h === "muroFabrica" && <PlantillaMuroFabricaForm modelo={m} planta={planta} t={t.muroFabrica ?? {}} poner={(c) => setPlantillas({ ...t, muroFabrica: { ...t.muroFabrica, ...c } })} />}
      {h === "muro" && (
        <Seccion titulo="Plantilla" valor="para los siguientes">
          <div className="py-1">
            <label className="campo">
              <span><NombreCampo texto="desde" /></span>
              <select className="sel" value={t.muro?.desde ?? ""} aria-label="Planta de la base" onChange={(x) => setPlantillas({ ...t, muro: { ...t.muro, desde: x.target.value || undefined } })}>
                <option value="">{`${m.plantas.at(-1)?.id ?? "—"} · la más baja`}</option>
                {opcionesPlantas}
              </select>
            </label>
            <label className="campo">
              <span><NombreCampo texto="hasta" /></span>
              <select className="sel" value={t.muro?.hasta ?? ""} aria-label="Planta de la cabeza" data-error={!!plMuro && !plMuro.ok} onChange={(x) => setPlantillas({ ...t, muro: { ...t.muro, hasta: x.target.value || undefined } })}>
                <option value="">{`${planta ?? "—"} · la de la vista`}</option>
                {opcionesPlantas}
              </select>
              {plMuro && !plMuro.ok && <p className="error">{plMuro.mensaje}</p>}
            </label>
            <NumeroCampo etiqueta="espesor" unidad="m" valor={t.muro?.espesor} onCambio={(espesor) => setPlantillas({ ...t, muro: { ...t.muro, espesor } })} max={LONGITUD_MAXIMA.espesor} />
            <CampoMaterial modelo={m} valor={t.muro?.material} para="la plantilla de Muro" pieza="muro" editar={editar} onCambio={(material) => setPlantillas({ ...t, muro: { ...t.muro, material } })} />
            <label className="campo">
              <span><NombreCampo texto="base" /></span>
              <select className="sel" value={t.muro?.base ?? "empotrado"} aria-label="Base" onChange={(x) => setPlantillas({ ...t, muro: { ...t.muro, base: x.target.value as "empotrado" } })}>
                <option value="empotrado">empotrado</option>
                <option value="articulado">articulado</option>
                <option value="ninguno">ninguno (nace sobre otra pieza)</option>
              </select>
            </label>
            <Segmentado
              etiqueta="Lo dibujado"
              valor={t.muro?.alinear ?? "eje"}
              opciones={[
                ["eje", "Eje"],
                ["izquierda", "Cara izq."],
                ["derecha", "Cara der."],
              ]}
              onCambio={(alinear) => setPlantillas({ ...t, muro: { ...t.muro, alinear } })}
              ayuda={(t.muro?.alinear ?? "eje") === "eje" ? "El eje del muro." : `Su cara ${t.muro?.alinear === "izquierda" ? "izquierda" : "derecha"} según el sentido del dibujo: el eje va medio espesor más allá.`}
            />
          </div>
        </Seccion>
      )}

      {(h === "apoyo" || h === "apoyoLineal") && (
        <Seccion titulo="Plantilla" valor="para los siguientes">
          <div className="py-1">
            <CampoCoartados valor={t[h]?.coartados ?? (h === "apoyo" ? COARTADOS.empotrado : COARTADOS.uz)} onCambio={(coartados) => setPlantillas({ ...t, [h]: { coartados } })} />
          </div>
        </Seccion>
      )}

      {CARGA_HERR.has(h) && <PlantillaCargaPanel planta={planta} editar={editar} h={h as NombreCargaH} t={t.cargas ?? {}} modelo={m} poner={(c) => setPlantillas({ ...t, cargas: { ...t.cargas, ...c } })} />}

    </div>
    </PlantillaViva.Provider>
  );
}

const EDITAR_TITULO: Record<NombreEditar, string> = { mover: "Mover", copiar: "Copiar", girar: "Girar", simetria: "Simetría" };
const EDITAR_ICONO: Record<NombreEditar, Icono> = { mover: IcMover, copiar: IcCopiar, girar: IcGirar, simetria: IcSimetria };

/** BN3: la plantilla de Barra: sección, giro, uniones, «sólo tracción» y la planta del fin en planta. */
function PlantillaBarraPanel({ modelo: m, t, opcionesPlantas, editar, poner }: { modelo: ModeloFisico; t: PlantillaBarra; opcionesPlantas: ReactNode; editar: Props["editar"]; poner: (c: PlantillaBarra) => void }) {
  // MD-i: una barra de madera, articulada si no se dice otra cosa
  const articulada = t.articulada ?? seccionDeMadera(m, t.seccion);
  return (
    <Seccion titulo="Plantilla" valor="para las siguientes">
      <p className="nota">Va entre dos alturas o descansa en otra barra: pares, nudillos, correas, diagonales. Una pieza horizontal entre pilares, lleve o no forjado, es una viga.</p>
      <p className="nota">Con dos pares de una cubierta dibujados aparece «Cubierta ligera» en la barra, para sus cargas por m² y su viento.</p>
      <div className="py-1">
        <CampoSeccion modelo={m} valor={t.seccion} tipo="B" editar={editar} onCambio={(s) => poner({ seccion: s })} />
        <NumeroCampo etiqueta="giro" unidad="°" valor={t.giro} onCambio={(g) => poner({ giro: g })} ayuda="De la sección alrededor de su eje; con 0, el canto h en el plano vertical de la barra (en una vertical, según +X)." />
        <Segmentado
          etiqueta="uniones"
          valor={articulada ? "articuladas" : "empotradas"}
          opciones={[
            ["empotradas", "Empotradas"],
            ["articuladas", "Articuladas"],
          ]}
          onCambio={(v) => poner({ articulada: v === "articuladas" })}
          ayuda={articulada ? "Como una diagonal de arriostramiento: los giros de flexión, libres en los dos extremos, y la torsión, en el fin." : "Unida a lo que llega en sus dos extremos sin liberar nada."}
        />
        <label className="chk">
          <input type="checkbox" checked={!!t.soloTraccion} onChange={(x) => poner({ soloTraccion: x.target.checked || undefined })} />
          <span>Sólo tracción</span>
        </label>
        {t.soloTraccion && <p className="nota">Una diagonal esbelta: se calcula lineal y se avisa si queda comprimida en alguna combinación.</p>}
        <label className="chk">
          <input type="checkbox" checked={!!t.descansa} onChange={(x) => poner({ descansa: x.target.checked || undefined })} />
          <span>Descansa en lo que cruza</span>
        </label>
        {t.descansa && <p className="nota">Una correa sobre los pares: sigue entera, les da su carga sin empotrarse en ellos y puede volar más allá del último.</p>}
        <label className="campo">
          <span><NombreCampo texto="planta del fin" /></span>
          <select className="sel" value={t.fin ?? ""} aria-label="Planta del fin" onChange={(x) => poner({ fin: x.target.value || undefined })}>
            <option value="">la de la vista del segundo clic</option>
            {opcionesPlantas}
          </select>
        </label>
        <NumeroCampo etiqueta="altura del inicio" unidad="m" valor={t.dzInicio} onCambio={(dzInicio) => poner({ dzInicio: dzInicio || undefined })} ayuda="Al dibujar en planta, lo que el primer extremo está por encima de la planta de la vista. Encima de otra barra no hace falta: toma su altura." />
        <NumeroCampo etiqueta="altura del fin" unidad="m" valor={t.dzFin} onCambio={(dzFin) => poner({ dzFin: dzFin || undefined })} ayuda="Al dibujar en planta, lo que el segundo extremo está por encima de la planta del fin: la cumbre de un par." />
      </div>
      <p className="nota">En un alzado, cada clic va a su altura, y engancha a las barras que ya hay. En planta, con la planta y las alturas de arriba, o a la altura de la barra en la que se hace clic.</p>
    </Seccion>
  );
}

/** V2c-3: Mover, Copiar, Girar y Simetría: lo elegido, las vigas de los pilares, conservar lo original y las plantas de las copias. */
function PlantillaEditarPanel({ h, foto, ctrl, modelo: m, planta, t, poner }: { h: NombreEditar; foto: Instantanea; ctrl: ControladorDibujo; modelo: ModeloFisico; planta: string | null; t: PlantillaEditar; poner: (c: PlantillaEditar) => void }) {
  const Icono = EDITAR_ICONO[h];
  const elegidos = foto.transformando;
  const cotas = cotasPlantas(m.plantas);
  const plantas = new Set(t.plantas ?? []);
  return (
    <div role="region" aria-label={`Editar · ${EDITAR_TITULO[h]}`}>
      <Cabecera icono={Icono} tipo={`Editar${planta ? ` en ${planta}` : ""}`} titulo={EDITAR_TITULO[h]} />
      {!foto.error && foto.hecho && (
        <p className="dib-hecho" role="status">
          <Check size={14} />
          <span className="min-w-0 flex-1 truncate">{foto.hecho}</span>
          <span className="dib-tecla">{/^Deshecho/.test(foto.hecho) ? "Ctrl+Y" : "Ctrl+Z"}</span>
        </p>
      )}
      <Seccion titulo="Lo elegido" valor={elegidos ? elegidos.length : undefined}>
        {elegidos ? (
          <div className="fichas ids">
            {elegidos.slice(0, 40).map((id) => (
              <span key={id}>{id}</span>
            ))}
            {elegidos.length > 40 && <span>… y {elegidos.length - 40} más</span>}
          </div>
        ) : (
          <Vacio titulo="Nada elegido">Elija en la vista: un clic o una ventana; con Ctrl+clic, varios e Intro.</Vacio>
        )}
      </Seccion>
      <Seccion titulo="Opciones" valor="para las siguientes">
        <div className="py-1">
          {h === "simetria" && (
            <label className="chk">
              <input type="checkbox" checked={!!t.conservar} onChange={(x) => poner({ conservar: x.target.checked })} />
              <span>Conservar lo original (la simetría es una copia)</span>
            </label>
          )}
          {h !== "copiar" && !(h === "simetria" && t.conservar) && (
            <label className="chk">
              <input type="checkbox" checked={t.conVigas !== false} onChange={(x) => poner({ conVigas: x.target.checked })} />
              <span>Las vigas siguen a los pilares</span>
            </label>
          )}
          {h !== "copiar" && !(h === "simetria" && t.conservar) && <p className="nota">Las vigas no elegidas que acaban en el punto fijo de un pilar que se mueve lo siguen. Con Ctrl en el último clic, no.</p>}
          {h === "copiar" && (
            <>
              {/* M-21: las plantas como fichas en línea, como en «A plantas» (las casillas de .campo salían a todo el ancho) */}
              <div className="campo campo-fichas">
                <span className="pt-1">plantas</span>
                <div className="fichas-plantas" role="group" aria-label="Plantas de las copias">
                  {m.plantas.map((p, i) => (
                    <label key={p.id} className="ficha" title={p.nombre}>
                      <input
                        type="checkbox"
                        checked={plantas.has(p.id)}
                        onChange={(x) => {
                          const n = new Set(plantas);
                          if (x.target.checked) n.add(p.id);
                          else n.delete(p.id);
                          poner({ plantas: m.plantas.map((q) => q.id).filter((q) => n.has(q)) });
                        }}
                      />
                      <span>
                        {p.id} <small>{cota(cotas[i])}</small>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
              <p className="nota">{plantas.size ? "Lo que es de una planta (vigas, forjados, apoyos y cargas) se copia en las marcadas; pilares, muros y ejes, una vez. Intro sin punto base lo copia en su sitio." : "Sin ninguna marcada, cada copia va en la planta de lo copiado."}</p>
              {plantas.size > 0 && elegidos && (
                <div className="px-3.5 pb-2">
                  <button type="button" className="btn" onClick={() => ctrl.intro()}>
                    Copiar en su sitio
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </Seccion>
    </div>
  );
}

/** Un número de la plantilla; vacío es «el de por defecto» (y 0 también, salvo con `cero`); `falta`, en rojo mientras esté vacío. */
/**
 * Un número de la plantilla. En m admite la unidad escrita («25 cm», «250 mm»), y con `max` rechaza
 * lo que no puede ser con su causa probable (`auditoria-ui.md`, UI-4: un «25» de canto eran 25 m).
 */
/** El número de un campo de la plantilla; en m, con la unidad escrita («25 cm», «250 mm»). */
function leerLongitud(t: string, unidad: string | undefined): { u: RegExpExecArray | null; n: number; v: number } {
  const u = unidad === "m" ? /^(.*?)\s*(mm|cm|m)$/i.exec(t) : null;
  const n = Number((u ? u[1]! : t).replace(",", "."));
  return { u, n, v: u ? n * { mm: 0.001, cm: 0.01, m: 1 }[u[2]!.toLowerCase() as "mm" | "cm" | "m"] : n };
}

/** Los campos de la plantilla de una herramienta: lo escrito vale ya, y lo que no vale se dice a la herramienta. */
const PlantillaViva = createContext<((campo: string, mensaje: string | null) => void) | null>(null);

export function NumeroCampo({ etiqueta, unidad, valor, onCambio, ayuda, falta, cero, vacio = "0", max }: { etiqueta: string; unidad?: string; valor: number | undefined; onCambio: (v: number | undefined) => void; ayuda?: string; falta?: boolean; cero?: boolean; vacio?: string; max?: number }) {
  const [texto, setTexto] = useState<string | null>(null);
  const mostrado = texto ?? (valor === undefined ? "" : String(valor).replace(".", ","));
  const t = mostrado.trim();
  const { u, n, v } = leerLongitud(t, unidad);
  const mal = t !== "" && !Number.isFinite(v);
  const grande = !mal && max !== undefined && v > max;
  // En la plantilla de una herramienta no hay que confirmar: decía «12,5» y seguía pidiendo la fuerza
  const viva = useContext(PlantillaViva);
  const clave = useId();
  const problema = texto !== null && (mal || grande) ? `${etiqueta}: «${t}» no vale. Corríjalo en Propiedades.` : null;
  useEffect(() => {
    if (!viva || !problema) return;
    viva(clave, problema);
    return () => viva(clave, null);
  }, [viva, clave, problema]);
  const teclear = (s: string) => {
    setTexto(s);
    if (!viva) return;
    const w = leerLongitud(s.trim(), unidad).v;
    if (s.trim() === "") onCambio(undefined);
    else if (Number.isFinite(w) && !(max !== undefined && w > max)) onCambio(w === 0 && !cero ? undefined : w);
  };
  const escribir = () => {
    if (texto === null) return;
    // Lo que no vale se queda a la vista, en rojo, en vez de volver al valor de antes
    if (viva && mal) return;
    if (!mal && !grande) onCambio(texto.trim() === "" || (v === 0 && !cero) ? undefined : v);
    if (!grande) setTexto(null);
  };
  const [d, en] = n > 100 ? [1000, "mm"] : [100, "cm"];
  return (
    <label className="campo">
      <span>
        {ayuda ? (
          <Ayuda texto={ayuda}>
            <NombreCampo texto={etiqueta} />
          </Ayuda>
        ) : (
          <NombreCampo texto={etiqueta} />
        )}
      </span>
      <span className="dib-unidad" data-unidad={unidad}>
        <input value={mostrado} placeholder={falta ? "obligatorio" : vacio} data-error={mal} data-falta={(!!falta && !mostrado.trim()) || undefined} data-falta-campo={(!!falta && !mostrado.trim()) || undefined} aria-label={etiqueta} aria-invalid={mal} onChange={(x) => teclear(x.target.value)} onBlur={escribir} onKeyDown={(x) => x.key === "Enter" && escribir()} />
      </span>
      {mal && <p className="error">Un número</p>}
      {grande && <p className="error">{u ? `Como mucho ${String(max).replace(".", ",")} m` : `¿${t} m? Si son ${en}, escriba ${String(n / d).replace(".", ",")} o «${t} ${en}»`}</p>}
    </label>
  );
}

/**
 * La sección de la plantilla: el desplegable (con lo que es cada una, y «Nueva…» y «Editar…» al
 * final), un «+» que abre el gestor de secciones en «Nueva» (GE) y lo que es la elegida. Sin
 * secciones en el proyecto, sólo crearla. Crear una sección es un paso de deshacer; la plantilla no
 * es del modelo, así que elegirla no lo es.
 */
/** `familia` (UN, las viguetas): sólo las secciones de ese material, y la nueva, de él. */
export function CampoSeccion({ modelo: m, valor, tipo, editar, onCambio, etiqueta = "sección", familia }: { modelo: ModeloFisico; valor: string | undefined; tipo: "P" | "V" | "B" | "vigueta"; editar: Props["editar"]; onCambio: (s: string) => void; etiqueta?: string; familia?: "acero" | "madera" }) {
  const secciones = familia ? m.secciones.filter((s) => m.materiales.find((x) => x.id === s.material)?.tipo === familia) : m.secciones;
  const ninguna = !secciones.length;
  // Una barra (BN): lo habitual es un perfil de acero, como en la tabla Barras
  const uso: UsoSeccion | null = tipo === "P" ? "pilar" : tipo === "V" ? "viga" : tipo === "B" || familia ? null : "vigueta";
  const abrir = (eleccion: string) =>
    abrirGestor({
      coleccion: "secciones",
      ...(eleccion === EDITAR && valor ? { id: valor } : { nueva: true }),
      ...(uso ? { uso } : { familia: familia ?? ("acero" as const) }),
      para: `la plantilla de ${tipo === "P" ? "Pilar" : tipo === "V" ? "Viga" : tipo === "B" ? "Barra" : "Forjado"}`,
      alElegir: (id, crear) => {
        if (crear.length) {
          const e = editar(comoUna(crear), `Sección ${id}`);
          if (e) return e;
        }
        onCambio(id);
        return null;
      },
    });
  const elegida = m.secciones.find((s) => s.id === valor);
  return (
    <div className="campo">
      <span>
        <NombreCampo texto={etiqueta} />
      </span>
      {ninguna ? (
        <button type="button" className="btn btn-p" data-falta-campo onClick={() => abrir(NUEVA)}>
          <Plus size={14} />
          {familia === "acero" ? "Nuevo perfil…" : "Nueva sección…"}
        </button>
      ) : (
        <div className="flex min-w-0 gap-1">
          <select className="sel min-w-0 flex-1" value={valor ?? ""} data-error={!valor || undefined} data-falta-campo={!valor || undefined} aria-label="Sección" onChange={(x) => (esDelGestor(x.target.value) ? abrir(x.target.value) : onCambio(x.target.value))}>
            {!valor && <option value="">(ninguna)</option>}
            {secciones.map((s) => (
              <option key={s.id} value={s.id}>
                {s.id}
              </option>
            ))}
            <OpcionesGestor coleccion="secciones" valor={valor ?? ""} />
          </select>
          <button type="button" className="ib dib-mas" aria-label="Nueva sección" title="Nueva sección: rectangular, circular, en T, perfil de catálogo o general" onClick={() => abrir(NUEVA)}>
            <Plus size={15} />
          </button>
        </div>
      )}
      <p>{ninguna ? familia === "acero" ? "Ninguno en el proyecto: elíjalo del catálogo." : familia ? "Ninguna de madera en el proyecto: créela con sus medidas." : "Ninguna en el proyecto: créela con su tipo y medidas." : elegida ? describirSeccion(elegida) : ""}</p>
    </div>
  );
}

/** Unos botones de radio en una fila (el modo de una herramienta, el tipo de un forjado). */
export function Segmentado<T extends string>({ etiqueta, valor, opciones, onCambio, ayuda }: { etiqueta: string; valor: T; opciones: readonly (readonly [T, string])[]; onCambio: (v: T) => void; ayuda?: ReactNode }) {
  return (
    <div className="campo">
      <span>
        <NombreCampo texto={etiqueta} />
      </span>
      <Grupo rol="radiogroup" etiqueta={etiqueta} className="seg dib-seg">
        {opciones.map(([v, texto]) => (
          <button key={v} type="button" role="radio" aria-checked={valor === v} data-on={valor === v} onClick={() => onCambio(v)}>
            {texto}
          </button>
        ))}
      </Grupo>
      {ayuda && <p>{ayuda}</p>}
    </div>
  );
}

/** El material de la plantilla, con «Nuevo material…» y «Editar…» (GE). */
export function CampoMaterial({ modelo: m, valor, para, pieza, familia, editar, onCambio }: { modelo: ModeloFisico; valor: string | undefined; para: string; /** La que lo va a llevar: sólo salen los materiales de los que puede ser (en un muro, sin la fábrica, que tiene su herramienta). */ pieza: PiezaConMaterial; /** Sólo los de esa familia (y el propuesto, si aún no está en el proyecto). */ familia?: "hormigon" | "madera" | "acero"; editar: Props["editar"]; onCambio: (s: string) => void }) {
  const abrir = (eleccion: string) =>
    abrirGestor({
      coleccion: "materiales",
      ...(eleccion === EDITAR && valor ? { id: valor } : { nueva: true }),
      familia: familia ?? "hormigon",
      pieza,
      para,
      alElegir: (id, crear) => {
        if (crear.length) {
          const e = editar(comoUna(crear), `Material ${id}`);
          if (e) return e;
        }
        onCambio(id);
        return null;
      },
    });
  return (
    <label className="campo">
      <span><NombreCampo texto="material" /></span>
      <select className="sel" value={valor ?? ""} aria-label="Material" data-error={!valor} onChange={(x) => (esDelGestor(x.target.value) ? abrir(x.target.value) : onCambio(x.target.value))}>
        {!valor && <option value="">(ninguno)</option>}
        {familia && valor && !m.materiales.some((x) => x.id === valor) && <option value={valor}>{`${valor} (nuevo)`}</option>}
        {m.materiales.filter((x) => admiteMaterial(pieza, x.tipo) && (familia ? x.tipo === familia : !esFabrica(x))).map((x) => (
          <option key={x.id} value={x.id}>
            {x.id}
          </option>
        ))}
        <OpcionesGestor coleccion="materiales" valor={valor ?? ""} />
      </select>
    </label>
  );
}

/** Lo que sujeta un apoyo (`Vinculos.tsx`): los tres típicos y los seis movimientos uno a uno. */
function CampoCoartados({ valor, onCambio }: { valor: Seis<boolean>; onCambio: (v: Seis<boolean>) => void }) {
  return (
    <div className="campo">
      <ControlCoartados valor={valor} onCambio={onCambio} />
    </div>
  );
}

type DirCarga = "abajo" | "x" | "y" | "xyz";
const DIRS_CARGA: readonly (readonly [DirCarga, string])[] = [
  ["abajo", "↓ Gravedad"],
  ["x", "X"],
  ["y", "Y"],
  ["xyz", "x, y, z"],
];
/** La dirección de un vector de carga: la de un eje si sólo tiene esa componente. */
const direccionDe = (v: Vec3 | undefined): DirCarga | null => (!v ? null : v[0] === 0 && v[1] === 0 ? "abajo" : v[1] === 0 && v[2] === 0 ? "x" : v[0] === 0 && v[2] === 0 ? "y" : "xyz");
/** El valor según una dirección (hacia abajo, en positivo). */
const valorSegun = (v: Vec3 | undefined, d: Exclude<DirCarga, "xyz">): number | undefined => (v === undefined ? undefined : d === "abajo" ? (v[2] === 0 ? 0 : -v[2]) : d === "x" ? v[0] : v[1]);
const vectorSegun = (m: number | undefined, d: Exclude<DirCarga, "xyz">): Vec3 | undefined => (!m ? undefined : d === "abajo" ? [0, 0, -m] : d === "x" ? [m, 0, 0] : [0, m, 0]);
const conComponente = (v: Vec3 | undefined, i: number, c: number | undefined): Vec3 | undefined => {
  const n = [...(v ?? [0, 0, 0])] as [number, number, number];
  n[i] = c ?? 0;
  return n.every((x) => x === 0) ? undefined : n;
};

/**
 * El valor de una carga: la dirección (hacia abajo por defecto, X, Y o las tres componentes) y un
 * solo número; hacia abajo va en positivo y se guarda con z < 0. Con `componentes`, sólo las tres
 * (el momento, o una carga en ejes locales). `final`, el valor al final de una carga variable, en la
 * misma dirección.
 */
export function CampoCarga({
  etiqueta,
  unidad,
  valor,
  onCambio,
  ayuda,
  final,
  componentes,
  falta,
}: {
  etiqueta: string;
  unidad: string;
  valor: Vec3 | undefined;
  onCambio: (v: Vec3 | undefined) => void;
  ayuda?: string;
  /** Hace falta y no está: se marca, como en `NumeroCampo`. */
  falta?: boolean;
  /**
   * `ambos`: q y qb a la vez, al cambiar de dirección. Hace falta cuando `onCambio` y `final.onCambio`
   * mezclan su valor con un estado leído al pintar: dos llamadas seguidas, la segunda pisaría la primera
   * con el q de antes y la dirección no cambiaría.
   */
  final?: { etiqueta: string; valor: Vec3 | undefined; onCambio: (v: Vec3 | undefined) => void; ayuda: string; ambos?: (q: Vec3 | undefined, qb: Vec3 | undefined) => void };
  componentes?: "globales" | "locales";
}) {
  const [elegida, setElegida] = useState<DirCarga>(() => direccionDe(valor) ?? "abajo");
  const derivada = direccionDe(valor);
  const dir: DirCarga = componentes ? "xyz" : elegida === "xyz" || !derivada ? elegida : derivada;
  const cambiarDir = (d: DirCarga) => {
    setElegida(d);
    if (d === "xyz") return;
    // Lo escrito pasa a la dirección nueva: el mismo número (desde las tres, la componente de esa dirección)
    const pasar = (v: Vec3 | undefined) => vectorSegun(dir === "xyz" ? valorSegun(v, d) : valorSegun(v, dir), d);
    if (final?.ambos) return final.ambos(pasar(valor), pasar(final.valor));
    onCambio(pasar(valor));
    if (final) final.onCambio(pasar(final.valor));
  };
  const ayudaDir: Record<DirCarga, string> = {
    abajo: `Hacia abajo, en positivo: 2 son 2 ${unidad} de peso. En negativo, hacia arriba.`,
    x: "Horizontal, según +X global; en negativo, hacia −X.",
    y: "Horizontal, según +Y global; en negativo, hacia −Y.",
    xyz: "Las tres componentes en ejes globales; hacia abajo, z < 0.",
  };
  const tres = (et: string, v: Vec3 | undefined, cambio: (v: Vec3 | undefined) => void, ay?: string) =>
    (["x", "y", "z"] as const).map((e, i) => <NumeroCampo key={`${et}${e}`} etiqueta={`${et}${e}`} unidad={unidad} valor={v === undefined ? undefined : v[i]} onCambio={(c) => cambio(conComponente(v, i, c))} ayuda={i === 2 ? ay : undefined} />);
  return (
    <>
      {!componentes && <Segmentado etiqueta="dirección" valor={dir} opciones={DIRS_CARGA} onCambio={cambiarDir} ayuda={ayudaDir[dir]} />}
      {dir === "xyz" ? (
        <>
          {tres(etiqueta, valor, onCambio, componentes === "locales" ? "En los ejes de la pieza: x a lo largo de ella y z según su canto." : ayuda)}
          {final && tres(final.etiqueta, final.valor, final.onCambio, final.ayuda)}
        </>
      ) : (
        <>
          <NumeroCampo etiqueta={etiqueta} unidad={unidad} valor={valorSegun(valor, dir)} onCambio={(m) => onCambio(vectorSegun(m, dir))} ayuda={ayuda} falta={falta} vacio={falta ? "obligatorio" : undefined} />
          {final && <NumeroCampo etiqueta={final.etiqueta} unidad={unidad} valor={valorSegun(final.valor, dir)} onCambio={(m) => final.onCambio(vectorSegun(m, dir))} ayuda={final.ayuda} />}
        </>
      )}
    </>
  );
}

/** «Con zunchos» y su ancho (Hueco; en Forjado, `PlantillaForjado.tsx`). */
function CampoZunchos({ t, poner, ayuda }: { t: { zunchos?: boolean; anchoZuncho?: number }; poner: (c: { zunchos?: boolean; anchoZuncho?: number }) => void; ayuda: string }) {
  const con = t.zunchos !== false;
  return (
    <>
      <label className="chk">
        <input type="checkbox" checked={con} onChange={(x) => poner({ zunchos: x.target.checked })} />
        <span>Con zunchos</span>
      </label>
      {con && <NumeroCampo etiqueta="ancho zuncho" unidad="m" valor={t.anchoZuncho} onCambio={(anchoZuncho) => poner({ anchoZuncho })} vacio={String(ANCHO_ZUNCHO).replace(".", ",")} ayuda={ayuda} />}
    </>
  );
}

/** Un balasto de la plantilla (LC2), en kN/m³: admite «50 MN/m³» o «5 kg/cm³», y sin unidad avisa de lo que no es un terreno (`leerBalasto`). */
export function CampoBalasto({ etiqueta, valor, onCambio, ayuda, falta, vacio }: { etiqueta: string; valor: number | undefined; onCambio: (v: number | undefined) => void; ayuda: string; falta?: boolean; vacio: string }) {
  const [texto, setTexto] = useState<string | null>(null);
  const mostrado = texto ?? (valor === undefined ? "" : String(valor).replace(".", ","));
  const t = mostrado.trim();
  const v = t === "" ? undefined : leerBalasto(t);
  const error = typeof v === "string" ? v : null;
  const escribir = () => {
    if (texto === null) return;
    if (!error) {
      onCambio(v as number | undefined);
      setTexto(null);
    }
  };
  return (
    <label className="campo">
      <span>
        <Ayuda texto={ayuda}>
          <NombreCampo texto={etiqueta} />
        </Ayuda>
      </span>
      <span className="dib-unidad" data-unidad="kN/m³">
        <input value={mostrado} placeholder={falta ? "obligatorio" : vacio} data-error={!!error} data-falta={(!!falta && !t) || undefined} aria-label={etiqueta} aria-invalid={!!error} onChange={(x) => setTexto(x.target.value)} onBlur={escribir} onKeyDown={(x) => x.key === "Enter" && escribir()} />
      </span>
      {error && <p className="error">{error}</p>}
    </label>
  );
}

const CARGA_HERR: ReadonlySet<string> = new Set(["puntual", "lineal", "superficie", "barra", "empuje"]);
type NombreCargaH = "puntual" | "lineal" | "superficie" | "barra" | "empuje";

/** VC: la carga en todos los faldones de la planta, de una vez; lo que no se puede, debajo. */
function EnFaldones({ texto, hacer }: { texto: string; hacer: () => string | null }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="px-3.5 pb-1 pt-1">
      <button type="button" className="btn" onClick={() => setError(hacer())}>
        {texto}
      </button>
      {error && <p className="msj fail">{error}</p>}
    </div>
  );
}

/** La plantilla de una carga: el caso activo (el de la barra) y sus valores, que nunca tienen uno por defecto. */
function PlantillaCargaPanel({ h, t, modelo: m, planta, editar, poner }: { h: NombreCargaH; t: PlantillaCargas; modelo: ModeloFisico | null; planta: string | null; editar: (o: Operacion, etiqueta: string) => string | null; poner: (c: PlantillaCargas) => void }) {
  const [momento, setMomento] = useState(false);
  const conM = momento || !!t.puntual?.M;
  // El caso del peso propio es del programa: lo dibujado en él se mezcla con lo que calcula
  const casoPP = m?.casos.find((c) => c.id === t.caso)?.pesoPropio ? t.caso : null;
  const cm = casoPP && m ? casoCargasMuertas(m) : null;
  // En un caso de nieve, la de la obra: q = μ·sk con μ = 1 (cubierta plana), del emplazamiento. Se propone, no se pone
  const casoNieve = m?.casos.find((c) => c.id === t.caso)?.accion?.tipo === "S";
  const nieve = useMemo(() => (casoNieve && m ? nieveObra(m) : null), [casoNieve, m]);
  return (
    <Seccion titulo="Plantilla" valor={t.caso ? `caso ${t.caso}` : "sin caso"}>
      <div className="py-1">
        {!t.caso && <p className="msj fail">Elija el caso activo en la barra (o cree uno con Casos).</p>}
        {casoPP && (
          <p className="msj warn" data-aviso-peso-propio>
            {casoPP} es el caso del peso propio, que calcula el programa: lo que dibuje aquí se mezcla con él.{" "}
            {cm && !cm.crear.length ? `Elija ${cm.id} en «Caso activo».` : "Cree un caso de cargas muertas (Casos, «Cargas muertas») y elíjalo en «Caso activo»."}
          </p>
        )}
        {h === "puntual" && (
          <>
            <CampoCarga etiqueta="F" unidad="kN" valor={t.puntual?.F} falta={!t.puntual?.F && !t.puntual?.M} onCambio={(F) => poner({ puntual: { ...t.puntual, F } })} ayuda="La fuerza en el punto: p. ej., la reacción de un apeo." />
            <label className="chk">
              <input
                type="checkbox"
                checked={conM}
                onChange={(x) => {
                  setMomento(x.target.checked);
                  if (!x.target.checked) poner({ puntual: { ...t.puntual, M: undefined } });
                }}
              />
              <span>Con momento</span>
            </label>
            {conM && <CampoCarga etiqueta="M" unidad="kN·m" componentes="globales" valor={t.puntual?.M} onCambio={(M) => poner({ puntual: { ...t.puntual, M } })} ayuda="Mx My Mz en ejes globales (regla de la mano derecha)." />}
          </>
        )}
        {h === "lineal" && <CampoCarga etiqueta="q" unidad="kN/m" valor={t.lineal?.q} falta={!t.lineal?.q} onCambio={(q) => poner({ lineal: { q } })} ayuda="Por metro de la línea dibujada: p. ej., 7 de un cerramiento." />}
        {h === "superficie" && (
          <>
            <Segmentado
              etiqueta="dónde"
              valor={t.superficie?.modo ?? "forjado"}
              opciones={[
                ["forjado", "Forjado"],
                ...(m?.faldones?.length ? ([["faldon", "Faldón"]] as const) : []),
                ["zona", "Zona"],
              ]}
              onCambio={(modo) => poner({ superficie: { ...t.superficie, modo } })}
              ayuda={(t.superficie?.modo ?? "forjado") === "forjado" ? "Un clic dentro de un forjado: todo él, sin sus huecos." : t.superficie?.modo === "faldon" ? casoNieve ? "Todo el faldón, por m² en planta." : "Todo el faldón: las permanentes, por m² reales; el uso y la nieve, en planta." : "Un polígono; si cae entero en un forjado, la parte de él en la zona."}
            />
            <CampoCarga etiqueta="q" unidad="kN/m²" valor={t.superficie?.q} falta={!t.superficie?.q} onCambio={(q) => poner({ superficie: { ...t.superficie, q } })} ayuda="Por m² de forjado: p. ej., 1,5 de solado o 2 de uso." />
            {casoNieve && nieve && (
              <p className="nota" data-nieve-obra>
                {nieve.nieve?.qnPlana != null ? (
                  <>
                    Nieve de la obra: μ·sk = {fmt(nieve.nieve.qnPlana, 2)} kN/m² en cubierta plana o de hasta 30°.{" "}
                    <button type="button" className="enlace" onClick={() => poner({ superficie: { ...t.superficie, q: [0, 0, -nieve.nieve!.qnPlana!] } })}>
                      Usar
                    </button>
                    {" "}{m?.faldones?.length ? "En los faldones, cada uno con el μ de su pendiente:" : "En faldones más inclinados μ baja (art. 3.5.3), y las acumulaciones van aparte (art. 3.5.4)."}
                  </>
                ) : (
                  <>Nieve de la obra: {nieve.motivo ?? "la altitud no está en la tabla E.2: escriba sk"} (Cargas, «Nieve»).</>
                )}
              </p>
            )}
            {!!m?.faldones?.some((x) => x.planta === planta) && (casoNieve || t.superficie?.modo === "faldon") && (
              <EnFaldones
                texto={casoNieve ? "Nieve en todos los faldones" : "Ésta en todos los faldones"}
                hacer={() => {
                  const r = cargaEnFaldones(m, t.caso, planta!, casoNieve ? "nieve" : t.superficie?.q);
                  return typeof r === "string" ? r : editar(r.operacion, r.etiqueta);
                }}
              />
            )}
          </>
        )}
        {h === "barra" && (
          <>
            <Segmentado
              etiqueta="dónde"
              valor={t.barra?.modo ?? "entera"}
              opciones={[
                ["entera", "Pieza entera"],
                ["tramo", "Tramo"],
              ]}
              onCambio={(modo) => poner({ barra: { ...t.barra, modo } })}
              ayuda={(t.barra?.modo ?? "entera") === "entera" ? "Un clic en una viga o un pilar (en un alzado o en el 3D, también una barra)." : "Dos clics en la misma pieza: los extremos del tramo (en planta, de una viga; en un alzado, también de un pilar o una barra)."}
            />
            <Segmentado
              etiqueta="ejes"
              valor={t.barra?.ejes ?? "global"}
              opciones={[
                ["global", "Globales"],
                ["local", "Locales"],
              ]}
              onCambio={(ejes) => poner({ barra: { ...t.barra, ejes } })}
              ayuda={(t.barra?.ejes ?? "global") === "global" ? "Los de la planta: z hacia arriba." : "Los de la pieza: x a lo largo de ella y z según su canto."}
            />
            <CampoCarga
              key={t.barra?.ejes ?? "global"}
              etiqueta="q"
              unidad="kN/m"
              componentes={t.barra?.ejes === "local" ? "locales" : undefined}
              valor={t.barra?.q}
              falta={!t.barra?.q}
              onCambio={(q) => poner({ barra: { ...t.barra, q } })}
              ayuda="Por metro de la pieza; al principio, si varía."
              final={{ etiqueta: "qb", valor: t.barra?.qb, onCambio: (qb) => poner({ barra: { ...t.barra, qb } }), ambos: (q, qb) => poner({ barra: { ...t.barra, q, qb } }), ayuda: "Al final de la pieza o del tramo, si varía (vacío: uniforme)." }}
            />
          </>
        )}
        {h === "empuje" && (
          <>
            <NumeroCampo etiqueta="z0" unidad="m" valor={t.empuje?.z0} onCambio={(z0) => poner({ empuje: { ...t.empuje, z0 } })} ayuda="Sobre la base del muro, donde vale p0." />
            <NumeroCampo etiqueta="z1" unidad="m" valor={t.empuje?.z1} onCambio={(z1) => poner({ empuje: { ...t.empuje, z1 } })} falta={t.empuje?.z1 === undefined} ayuda="Donde vale p1; nula fuera de z0–z1." />
            <NumeroCampo etiqueta="p0" unidad="kN/m²" cero valor={t.empuje?.p0} onCambio={(p0) => poner({ empuje: { ...t.empuje, p0 } })} falta={t.empuje?.p0 === undefined} />
            <NumeroCampo etiqueta="p1" unidad="kN/m²" valor={t.empuje?.p1} onCambio={(p1) => poner({ empuje: { ...t.empuje, p1 } })} />
            <p className="nota">El clic, del lado del terreno: empuja hacia el otro.</p>
          </>
        )}
      </div>
    </Seccion>
  );
}

/**
 * Lo que se puede escribir en el campo de teclado con cada herramienta, como la línea de órdenes de
 * AutoCAD: [lo que se escribe, lo que es]. Con una cota, el campo pide sólo su distancia.
 */
function formasTeclado(h: Instantanea["herramienta"], asa: boolean, alzado: boolean): (readonly [string, string])[] {
  // BN3: en un alzado, a lo largo del plano y la cota (la de una planta)
  if (alzado) return [["u; z", "a lo largo del plano y la cota de una planta, m"], ["@du; dz", "desde el primer extremo"], ["@L<α", "longitud y ángulo, desde la horizontal"]];
  const abs = ["x; y", "coordenadas absolutas, m"] as const;
  if (asa) return [abs, ["@dx; dy", "desde donde estaba el vértice"]];
  if (h === "girar") return [["α", "el ángulo en grados, desde +X"], abs];
  if (esEditar(h)) return [abs, ["@dx; dy", "desde el punto base"]];
  // M-22: el ángulo es desde +X (la dirección de la losa o del primer eje), no desde el eje de replanteo «1»
  const formas: (readonly [string, string])[] = [abs, ["@dx; dy", "desde el último punto"], ["@L<α", "longitud y ángulo en grados, antihorario desde +X (en una planta girada, desde su dirección)"], ["L", "longitud hacia el cursor"]];
  if (h === "pilar") formas.push(["Tab", "elige una cota; luego, su distancia"]);
  return formas;
}

/** La forma que se está escribiendo, entre las de `formasTeclado`: su explicación sale debajo del campo. */
function formaEscrita(formas: readonly (readonly [string, string])[], texto: string): string | null {
  const t = texto.trim();
  if (!t) return null;
  const f = t.startsWith("@")
    ? formas.find(([k]) => k.startsWith("@") && k.includes("<") === t.includes("<"))
    : t.includes(";")
      ? formas.find(([k]) => !k.startsWith("@") && k.includes(";"))
      : formas.find(([k]) => k === "L" || k === "α");
  return f?.[0] ?? null;
}

/**
 * El campo de lo que se teclea: una línea abajo en el centro de la vista, como la línea de órdenes de
 * los CAD (antes, una caja junto al cursor que tapaba lo que se dibujaba). Las formas que admite, en
 * una fila de rótulos con su explicación en el título; la de la forma que se escribe, debajo.
 */
export function CampoTeclado({ ctrl, campo }: { ctrl: ControladorDibujo; campo: NonNullable<Instantanea["campo"]> }) {
  const [texto, setTexto] = useState(campo.texto);
  const foto = ctrl.instantanea();
  const formas = campo.cota && !foto.asa ? [] : formasTeclado(foto.herramienta, !!foto.asa, foto.alzado);
  const escrita = formaEscrita(formas, texto);
  const explicacion = formas.find(([f]) => f === escrita)?.[1];
  return (
    <div className="campo-teclado" role="dialog" aria-label="Punto por teclado">
      <div className="campo-linea">
        {campo.cota && <span className="campo-cota">{foto.asa ? campo.cota : `Cota ${campo.cota}`}</span>}
        <input
          className="sel mono"
          autoFocus
          aria-label={campo.cota ? `Distancia de la cota ${campo.cota}` : foto.alzado ? "Punto del alzado: u; z, @du; dz o @L<ángulo" : "Punto: x; y, @dx; dy, @L<ángulo o longitud"}
          placeholder={campo.cota ? "distancia, m" : undefined}
          value={texto}
          onChange={(x) => setTexto(x.target.value)}
          onFocus={(x) => campo.seleccionar && x.target.select()}
          onBlur={() => ctrl.cerrarCampo()}
          onKeyDown={(x) => {
            x.stopPropagation();
            // CT3: Ctrl+Intro mueve el pilar elegido sin sus vigas
            if (x.key === "Enter") ctrl.teclear(texto, x.ctrlKey || x.metaKey);
            else if (x.key === "Escape") ctrl.escCampo();
            else if (x.key === "Tab" && ctrl.tab(x.shiftKey)) x.preventDefault();
            // CT2: el otro lado de la cota que se estira
            else if ((x.key === "ArrowLeft" || x.key === "ArrowRight") && ctrl.cambiarLado()) x.preventDefault();
          }}
        />
        {formas.length > 0 && (
          <dl className="campo-formas">
            {formas.map(([f, q]) => (
              <Fragment key={f}>
                <dt title={q} data-on={f === escrita || undefined}>
                  {f}
                </dt>
                <dd>{q}</dd>
              </Fragment>
            ))}
          </dl>
        )}
        <span className="campo-teclas" title="Intro acepta; Esc anula">
          <span className="dib-tecla">Intro</span>
          <span className="dib-tecla">Esc</span>
        </span>
      </div>
      {campo.error ? <p className="error">{campo.error}</p> : explicacion && <p className="campo-explica">{explicacion}</p>}
    </div>
  );
}

/**
 * UI-41 (P-12): una retícula de ejes por sus luces, de una vez («5 5 5» o «3×5» en X y en Y, con su
 * origen y su giro). Sustituye a los ejes del proyecto; se deshace en un paso.
 */
function PanelReticula({ modelo: m, editar }: { modelo: ModeloFisico; editar: (o: Operacion, etiqueta: string) => string | null }) {
  const [x, setX] = useState("");
  const [y, setY] = useState("");
  const [origen, setOrigen] = useState("0; 0");
  const [giro, setGiro] = useState("0");
  const [error, setError] = useState<string | null>(null);
  const lx = leerLuces(x);
  const ly = leerLuces(y);
  const o = /^\s*(-?[\d.,]+)\s*;\s*(-?[\d.,]+)\s*$/.exec(origen);
  const p0: [number, number] | null = o ? [Number(o[1]!.replace(",", ".")), Number(o[2]!.replace(",", "."))] : null;
  const g = Number(giro.replace(",", ".") || "0");
  const r = lx.ok && ly.ok && p0 && Number.isFinite(p0[0]) && Number.isFinite(p0[1]) && Number.isFinite(g) ? operacionReticula(m, { lucesX: lx.luces, lucesY: ly.luces, origen: p0, giro: g }) : null;
  const motivo = !lx.ok ? `En X: ${lx.mensaje}.` : !ly.ok ? `En Y: ${ly.mensaje}.` : !p0 ? "El origen es «x; y»." : !Number.isFinite(g) ? "El giro es un número de grados." : r && !r.ok ? r.mensaje : null;
  return (
    <Seccion titulo="Retícula por luces">
      <p className="nota">Las luces entre ejes, en m: «5 5 6» o «3×5». Los ejes de X se numeran 1, 2… y los de Y, A, B…{m.ejes?.length ? ` Sustituye a ${m.ejes.length === 1 ? "el eje" : `los ${m.ejes.length} ejes`} del proyecto.` : ""}</p>
      <div className="flex flex-col gap-1.5 px-3.5 pb-3">
        <label className="campo">
          <span>luces en X</span>
          <input value={x} onChange={(e) => setX(e.target.value)} placeholder="3×5" aria-label="Luces en X" data-error={!lx.ok || undefined} />
        </label>
        <label className="campo">
          <span>luces en Y</span>
          <input value={y} onChange={(e) => setY(e.target.value)} placeholder="5 5,5" aria-label="Luces en Y" data-error={!ly.ok || undefined} />
        </label>
        <label className="campo">
          <span><NombreCampo texto="origen" /></span>
          <input value={origen} onChange={(e) => setOrigen(e.target.value)} aria-label="Origen de la retícula, x; y" data-error={!p0 || undefined} />
        </label>
        <label className="campo">
          <span>giro, °</span>
          <input value={giro} onChange={(e) => setGiro(e.target.value)} aria-label="Giro de la retícula, grados" inputMode="decimal" />
        </label>
        {(x.trim() || y.trim()) && motivo && <p className="m-0 text-[12px] text-state-fail">{motivo}</p>}
        {error && <p className="m-0 text-[12px] text-state-fail">{error}</p>}
        <button
          type="button"
          className="btn btn-p self-start"
          disabled={!r || !r.ok}
          onClick={() => {
            if (!r || !r.ok) return;
            setError(editar(r.operacion, r.etiqueta));
          }}
        >
          {r && r.ok ? `Poner ${plural(r.ejes.length, "eje")}` : "Poner la retícula"}
        </button>
      </div>
    </Seccion>
  );
}

/** CO5-j: la plantilla de la herramienta Viga de cimentación: si puede ser centradora y, si se quiere dar, su sección. */
function PlantillaVigaCimentacionForm({ t, setPlantillas }: { t: Plantillas; setPlantillas: (p: Plantillas) => void }) {
  const v = t.vigaCimentacion ?? {};
  const seccion = v.seccion;
  const poner = (x: Partial<NonNullable<Plantillas["vigaCimentacion"]>>) => setPlantillas({ ...t, vigaCimentacion: { ...v, ...x } });
  const medida = (k: "b" | "h", x: number | undefined) => {
    if (!seccion || x === undefined) return;
    poner({ seccion: { ...seccion, [k]: x } });
  };
  return (
    <>
      <p className="nota">Una viga entre las zapatas de dos pilares, en la planta donde arrancan: un clic en cada pilar. No cambia el cálculo: sólo su comprobación y la de las zapatas, en Comprobación.</p>
      <Seccion titulo="Plantilla" valor="para las siguientes">
        <div className="py-1">
          <label className="chk">
            <input type="checkbox" checked={v.centradora !== false} onChange={(x) => poner({ centradora: x.target.checked ? undefined : false })} />
            <Ayuda texto="Si une una zapata de medianera o de esquina (a la que aún le falta una) con otro pilar, es su viga centradora: se lleva la excentricidad de esa zapata. Si no, o sin la casilla, es de atado.">
              <span>Centradora si une una zapata excéntrica</span>
            </Ayuda>
          </label>
          <label className="chk">
            <input type="checkbox" checked={!!seccion} onChange={(x) => poner({ seccion: x.target.checked ? (seccion ?? { b: 0.4, h: 0.6 }) : undefined })} />
            <Ayuda texto={seccion ? "La de abajo, en todas las que se pongan." : "Sin sección, la propone Comprobación con su armado."}>
              <span>Con sección</span>
            </Ayuda>
          </label>
          {seccion && (
            <>
              <NumeroCampo etiqueta="b" unidad="m" valor={seccion.b} onCambio={(x) => medida("b", x)} ayuda="El ancho de la viga." />
              <NumeroCampo etiqueta="h" unidad="m" valor={seccion.h} onCambio={(x) => medida("h", x)} ayuda="El canto de la viga." />
            </>
          )}
        </div>
      </Seccion>
    </>
  );
}

/** MU5: la plantilla de la herramienta Zapata corrida: centrada o de medianera y, si se quieren dar, el vuelo y el canto. */
function PlantillaZapataCorridaForm({ t, setPlantillas }: { t: Plantillas; setPlantillas: (p: Plantillas) => void }) {
  const z = t.zapataCorrida ?? {};
  const medidas = z.medidas;
  const poner = (x: Partial<NonNullable<Plantillas["zapataCorrida"]>>) => setPlantillas({ ...t, zapataCorrida: { ...z, ...x } });
  const medida = (k: "vuelo" | "h", v: number | undefined) => {
    if (!medidas || v === undefined) return;
    poner({ medidas: { ...medidas, [k]: v } });
  };
  return (
    <>
      <p className="nota">La zapata corrida de un muro, en la planta donde arranca. No cambia el cálculo (el muro sigue empotrado en su base): sólo su comprobación, en Comprobación · Zapatas.</p>
      <Seccion titulo="Plantilla" valor="para las siguientes">
        <div className="py-1">
          <Segmentado
            etiqueta="tipo"
            valor={z.tipo ?? "centrada"}
            opciones={[
              ["centrada", "Centrada"],
              ["medianera", "Medianera"],
            ]}
            onCambio={(tipo) => poner({ tipo })}
            ayuda={(z.tipo ?? "centrada") === "centrada" ? "Con vuelo a los dos lados del muro. Con una ventana, una en cada muro." : "Con una cara del muro en el borde de la zapata (el lindero, sin vuelo): haga clic junto a esa cara."}
          />
          <label className="chk">
            <input type="checkbox" checked={!!medidas} onChange={(x) => poner({ medidas: x.target.checked ? (medidas ?? { vuelo: 0.4, h: 0.5 }) : undefined })} />
            <Ayuda texto={medidas ? "Las de abajo, en todas las que se pongan." : "Sin medidas, las propone Comprobación con su parrilla."}>
              <span>Con medidas</span>
            </Ayuda>
          </label>
          {medidas && (
            <>
              <NumeroCampo etiqueta="vuelo" unidad="m" valor={medidas.vuelo} onCambio={(v) => medida("vuelo", v)} ayuda="Lo que sale la zapata de cada cara del muro (con medianera, sólo del lado de dentro)." />
              <NumeroCampo etiqueta="h" unidad="m" valor={medidas.h} onCambio={(v) => medida("h", v)} ayuda="El canto de la zapata." />
            </>
          )}
        </div>
      </Seccion>
    </>
  );
}

/** EP3: la plantilla de la herramienta Encepado: cuántos micropilotes, si se quieren dar. */
function PlantillaEncepadoForm({ t, setPlantillas }: { t: Plantillas; setPlantillas: (p: Plantillas) => void }) {
  const n = t.encepado?.n;
  const poner = (x: { n?: NumeroMicropilotes | undefined; medianera?: boolean }) => {
    const r = { ...t.encepado, ...x };
    setPlantillas({ ...t, encepado: { ...(r.n !== undefined ? { n: r.n } : {}), ...(r.medianera ? { medianera: true } : {}) } });
  };
  return (
    <>
      <p className="nota">En un pilar o en un muro (corrido, bajo todo él). Si tiene zapata, la sustituye. No cambia el cálculo.</p>
      <Seccion titulo="Plantilla" valor="para los siguientes">
        <div className="py-1">
          <Segmentado
            etiqueta="bajo un pilar"
            valor={n === undefined ? "" : String(n)}
            opciones={[["", "Auto"], ...NUMEROS_MICROPILOTES.map((x) => [String(x), String(x)] as const)]}
            onCambio={(v) => poner({ n: v === "" ? undefined : (Number(v) as NumeroMicropilotes) })}
            ayuda={n === undefined ? "Auto: cuántos, a qué distancia y con qué canto lo propone Comprobación." : n === 2 ? "Con dos hace falta una viga de cimentación de lado, que se lleve su momento." : "La separación y el canto los propone Comprobación."}
          />
          <Segmentado
            etiqueta="bajo un muro"
            valor={t.encepado?.medianera ? "medianera" : "centrado"}
            opciones={[
              ["centrado", "Centrado"],
              ["medianera", "Medianera"],
            ]}
            onCambio={(v) => poner({ medianera: v === "medianera" })}
            ayuda={t.encepado?.medianera ? "El clic, junto a la cara de la medianera: el encepado no pasa de ella." : "Cuántos y en cuántas filas lo propone Comprobación."}
          />
        </div>
      </Seccion>
    </>
  );
}

/** CO5: la plantilla de la herramienta Zapata: el tipo y, si se quieren dar, las medidas. */
function PlantillaZapataForm({ t, setPlantillas }: { t: Plantillas; setPlantillas: (p: Plantillas) => void }) {
  const z = t.zapata ?? {};
  const medidas = z.medidas;
  const poner = (x: Partial<NonNullable<Plantillas["zapata"]>>) => setPlantillas({ ...t, zapata: { ...z, ...x } });
  const medida = (k: "B" | "L" | "h", v: number | undefined) => {
    if (!medidas || v === undefined) return;
    poner({ medidas: { ...medidas, [k]: v } });
  };
  return (
    <>
      <p className="nota">La zapata aislada de un pilar, en la planta donde arranca. No cambia el cálculo (el pilar sigue empotrado en su base): sólo su comprobación, en Comprobación.</p>
      <Seccion titulo="Plantilla" valor="para las siguientes">
        <div className="py-1">
          <Segmentado
            etiqueta="tipo"
            valor={z.tipo ?? "centrada"}
            opciones={[
              ["centrada", "Centrada"],
              ["medianera", "Medianera"],
              ["esquina", "Esquina"],
            ]}
            onCambio={(tipo) => poner({ tipo })}
            ayuda={(z.tipo ?? "centrada") === "centrada" ? "Centrada en el pilar. Con una ventana, una en cada pilar." : (z.tipo ?? "centrada") === "medianera" ? "Con una cara del pilar en el borde de la zapata (el lindero): haga clic junto a esa cara." : "Con dos caras del pilar en el borde: haga clic junto a esa esquina."}
          />
          <label className="chk">
            <input type="checkbox" checked={!!medidas} onChange={(x) => poner({ medidas: x.target.checked ? (medidas ?? { B: 1.5, L: 1.5, h: 0.5 }) : undefined })} />
            <Ayuda texto={medidas ? "Las de abajo, en todas las que se pongan." : "Sin medidas, las propone Comprobación con sus parrillas."}>
              <span>Con medidas</span>
            </Ayuda>
          </label>
          {medidas && (
            <>
              <NumeroCampo etiqueta="B" unidad="m" valor={medidas.B} onCambio={(v) => medida("B", v)} ayuda="El lado según el canto h del pilar (con giro 0, según X)." />
              <NumeroCampo etiqueta="L" unidad="m" valor={medidas.L} onCambio={(v) => medida("L", v)} ayuda="El lado a 90° (con giro 0, según Y)." />
              <NumeroCampo etiqueta="h" unidad="m" valor={medidas.h} onCambio={(v) => medida("h", v)} ayuda="El canto de la zapata." />
            </>
          )}
        </div>
      </Seccion>
    </>
  );
}
