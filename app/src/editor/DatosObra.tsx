/**
 * «Datos de la obra» (fase DO, `docs/fem3d/datos-obra.md` §3.1): lo que decide la obra y no el
 * dibujo, en un diálogo de una página (DO-a). Es el primer paso de una obra nueva (con «Siguiente:
 * plantas» y «Más tarde», DO-f) y se abre después desde «Obra» en la barra de Modelo, el nombre del
 * proyecto en la barra de título, el navegador y la paleta.
 *
 * 1. Proyecto: nombre, descripción y uso del edificio (DO-b).
 * 2. Emplazamiento: el mismo componente que la ficha de acciones (DO-d), con la zona eólica, ab, K y
 *    la sk de la nieve al momento.
 * 3. Materiales de la obra, por tipo de elemento (DO-h), con «Cambiar también las N existentes» (DO-c).
 * 4. CO5: el terreno de la cimentación (`obra.terreno`, del estudio geotécnico) y el recubrimiento
 *    de las zapatas (`obra.armado.recubrimientoZapatas`), y si las propuestas son rígidas
 *    (`obra.armado.zapatasRigidas`, por defecto sí). No entran en el cálculo: sólo en la
 *    comprobación y la propuesta de las zapatas. ZT: salvo «Zapatas en el cálculo»
 *    (`armado.cimentacionEnCalculo`), con el balasto que da el ingeniero (sin valor por defecto).
 *    IN: la resistencia al fuego (`obra.incendio`: de toda la obra, por plantas y por zonas dibujadas, y
 *    el revestimiento por tipo de pieza) y MD: la clase de servicio de la madera (`obra.madera`). Fuera
 *    del cálculo: sólo en la comprobación.
 * 5. Acciones, plantas y casos: resúmenes con su acceso (las fichas y gestores que ya existen).
 * 5b. EP3: los micropilotes: el terreno por capas o lo que resiste cada uno, y con qué se hacen.
 * 6. Normas: una línea, sin elegir.
 *
 * V5: a la izquierda, un índice con lo que hay puesto en cada parte y lo que le falta.
 *
 * «Aplicar» escribe todo en un paso de deshacer. Los accesos a otras fichas aplican antes lo escrito
 * aquí (si vale), porque sólo hay un diálogo abierto a la vez. Los textos no nombran programas
 * comerciales.
 */
import { Flame, MapPin } from "lucide-react";
import { useMemo, useState } from "react";
import { IcCasos, IcEncepado, IcMateriales, IcObra, IcZapata } from "../armazon/iconos.tsx";
import { PaginaConIndice, Parte, type ParteIndice } from "./Indice.tsx";
import { avisoTension, DATOS_TERRENO, FAMILIA_OBRA, NOMBRE_TIPO_OBRA, TIPOS_OBRA, type DatosTerreno, type ObraProyecto, type TipoObra } from "../../../src/agente/obra.ts";
import { DATOS_ARMADO } from "../../../src/comprobaciones/armado.ts";
import { BALASTO_CALCULO, type ArmadoProyecto } from "../../../src/agente/armaduraBase.ts";
import type { CategoriaUso } from "../../../src/combinaciones/psi.ts";
import { cotasPlantas } from "../../../src/compilador/cotas.ts";
import type { AccionesEdificio } from "../../../src/compilador/fisico.ts";
import { nieveObra } from "../../../src/compilador/nieve.ts";
import { USOS } from "../../../src/editor/casos.ts";
import { describirMaterial, materialesElegibles } from "../../../src/editor/gestores.ts";
import { aplicarObra, piezasACambiar } from "../../../src/editor/obra.ts";
import type { Operacion } from "../../../src/editor/operaciones.ts";
import { provinciaPorIne } from "../../../src/normas/provincias.ts";
import { useVisor } from "../contexto.ts";
import { fmt, plural, textoApp } from "../fmt.ts";
import { Dialogo } from "./Dialogos.tsx";
import { borradorHormigon, CamposHormigon, HORMIGON_POR_DEFECTO, leerHormigon, resumenHormigon } from "./HormigonObra.tsx";
import { CampoEmplazamiento, Etiqueta, useEmplazamiento } from "./Emplazamiento.tsx";
import { abrirGestor, cerrarGestor, type PedidoGestor } from "./referencia.tsx";
import { borradorProteccion, leerProteccion, OPCIONES_R, TEXTO_SERVICIO, type BorradorProteccion } from "../../../src/editor/maderaDatos.ts";
import type { IncendioObra, Resistencia, TipoIncendio } from "../../../src/comprobaciones/incendio/datos.ts";
import type { FabricaObra } from "../../../src/comprobaciones/fabrica/datos.ts";
import { CONTROLES_FABRICA, EJECUCIONES_FABRICA, type ControlFabrica, type EjecucionFabrica } from "../../../src/normas/cteFabricaCalculo.ts";
import { CLASE_SERVICIO_DEFECTO, CLASES_SERVICIO, type ClaseServicio } from "../../../src/comprobaciones/madera/datos.ts";
import { CampoRevestimiento } from "./Proteccion.tsx";
import { ParteMicropilotes } from "./ParteMicropilotes.tsx";
import { CampoCantos, estadoCantos, leerEstadoCantos } from "./CantosZapatas.tsx";
import { borradorMicropilotes, leerMicropilotes } from "../../../src/editor/micropilotesDatos.ts";

const AYUDA = {
  nombre: "El nombre de la obra: sale en la barra de título, en «Mis proyectos» y en el informe. No cambia el cálculo.",
  uso: "La categoría de uso del edificio (DB SE-AE, tabla 3.1). Es la que se propone para la sobrecarga de uso en los casos típicos, con sus coeficientes ψ (DB SE, tabla 4.2). No cambia el cálculo: lo que cuenta es el ψ de cada caso.",
  materiales:
    "El material con el que se crean las piezas nuevas de cada tipo. Cada sección, forjado y muro lleva el suyo, así que puede haber piezas de otro material. Al cambiarlo, puede pasar también las que ya hay de ese tipo.",
  terreno: "Del estudio geotécnico. Sin la tensión admisible no se comprueba ni se propone ninguna zapata. No cambia el cálculo (el pilar sigue empotrado en su base) salvo con «Zapatas en el cálculo».",
  enCalculo:
    "Mete en el cálculo cada zapata que tenga sus medidas (las aisladas, las combinadas y las corridas de los muros, con su posición) y cada viga de cimentación o centradora con sección, apoyadas en el terreno con este balasto (muelles de Winkler, como una losa de cimentación). Así la presión de cada zapata y los esfuerzos de las vigas salen del cálculo, y no de un pilar o un muro empotrado, y la excentricidad de una medianera llega al muro y a los forjados. Lo horizontal va coartado en las zapatas. El balasto lo da usted (del estudio geotécnico): no hay valor por defecto. Sin estudio, pruebe dos o tres y compare (cambie el balasto y recalcule). Cambiar el balasto, o las medidas de una zapata o de una viga de cimentación, pide recalcular.",
  tensionAdmisible: "La presión total bruta admisible bajo la zapata (DB SE-C 4.3.1.3), en las combinaciones que no son sísmicas.",
  tensionAdmisibleSismo: "La de las combinaciones sísmicas; sin ella, la de arriba.",
  tierras: "El espesor de tierras sobre la cara superior de las zapatas. Cada zapata puede llevar otro en Modelo.",
} as const;

/** Los datos del terreno y el recubrimiento de las zapatas, como se escriben (textos). */
const CAMPOS_TERRENO = [
  { k: "tensionAdmisible", nombre: "Tensión admisible", unidad: "kPa", ayuda: AYUDA.tensionAdmisible },
  { k: "tensionAdmisibleSismo", nombre: "Tensión admisible con sismo", unidad: "kPa", ayuda: AYUDA.tensionAdmisibleSismo },
  { k: "pesoEspecifico", nombre: "Peso específico de las tierras", unidad: "kN/m³", defecto: DATOS_TERRENO.pesoEspecifico },
  { k: "rozamiento", nombre: "Rozamiento zapata–terreno", unidad: "", defecto: DATOS_TERRENO.rozamiento },
  { k: "tierras", nombre: "Tierras sobre las zapatas", unidad: "m", defecto: DATOS_TERRENO.tierras, ayuda: AYUDA.tierras },
] as const satisfies readonly { k: keyof DatosTerreno; nombre: string; unidad: string; defecto?: number; ayuda?: string }[];

const textoNumero = (v: number | undefined) => (v === undefined ? "" : String(v).replace(".", ","));
/** Un número escrito: undefined si está vacío; NaN si no es un número. */
const leerNumero = (t: string): number | undefined => (t.trim() === "" ? undefined : Number(t.trim().replace(",", ".")));

const NORMAS = "CTE DB SE, DB SE-AE y Código Estructural; sismo, NCSE-02";

export function DatosObra({ pedido }: { pedido: PedidoGestor }) {
  const { proyecto } = useVisor();
  const ed = proyecto.edicion!;
  const p = ed.proyecto;
  const m = p.modelo;
  const a: AccionesEdificio = m.acciones ?? {};
  const inicio = !!pedido.inicio;

  const [nombre, setNombre] = useState(p.nombre ?? "");
  const [descripcion, setDescripcion] = useState(p.descripcion ?? "");
  const [uso, setUso] = useState<CategoriaUso | "">(p.obra?.uso ?? "");
  const emp = useEmplazamiento(a);
  const [materiales, setMateriales] = useState<Partial<Record<TipoObra, string>>>({ ...p.obra?.materiales });
  const [existentes, setExistentes] = useState<Partial<Record<TipoObra, boolean>>>({});
  const [conViento, setConViento] = useState(a.viento !== undefined);
  const [conSismo, setConSismo] = useState(a.sismo !== undefined);
  const [terreno, setTerreno] = useState<Record<keyof DatosTerreno, string>>(() => {
    const t = p.obra?.terreno ?? {};
    return Object.fromEntries(CAMPOS_TERRENO.map((c) => [c.k, textoNumero(t[c.k])])) as Record<keyof DatosTerreno, string>;
  });
  // EP3: el terreno por capas (o lo que resiste cada uno) y los micropilotes
  const [micro, setMicro] = useState(() => borradorMicropilotes(p.obra));
  const [recTierras, setRecTierras] = useState(textoNumero(p.obra?.armado?.recubrimientoTierras));
  const [recZapatas, setRecZapatas] = useState(textoNumero(p.obra?.armado?.recubrimientoZapatas));
  const [cantos, setCantos] = useState(() => estadoCantos(p.obra?.armado?.cantosZapatas));
  const [rigidas, setRigidas] = useState(p.obra?.armado?.zapatasRigidas ?? DATOS_ARMADO.zapatasRigidas);
  // ZT: las zapatas y las vigas de cimentación en el cálculo, con su balasto (va en `armado`)
  const [enCalculo, setEnCalculo] = useState(!!p.armado?.cimentacionEnCalculo);
  const [balasto, setBalasto] = useState(textoNumero(p.armado?.cimentacionEnCalculo?.balasto));
  // MD e IN: la clase de servicio de la madera y la resistencia al fuego (sin ninguna R, no se comprueba)
  const inc = p.obra?.incendio;
  const [servicio, setServicio] = useState(p.obra?.madera?.claseServicio ? String(p.obra.madera.claseServicio) : "");
  // FA: el control y la ejecución de la fábrica, que dan su γM
  const [control, setControl] = useState<string>(p.obra?.fabrica?.control ?? "");
  const [ejecucion, setEjecucion] = useState<string>(p.obra?.fabrica?.ejecucion ?? "");
  const [rObra, setRObra] = useState(inc?.resistencia === undefined ? "" : String(inc.resistencia));
  const [rPlantas, setRPlantas] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(inc?.plantas ?? {}).map(([k, v]) => [k, String(v)])));
  const [zonas, setZonas] = useState(() => [...(inc?.zonas ?? [])]);
  const [porPlanta, setPorPlanta] = useState(inc?.sectorPorPlanta === undefined ? "" : inc.sectorPorPlanta ? "si" : "no");
  const [revest, setRevest] = useState<Record<TipoIncendio, BorradorProteccion>>(() => ({ pilares: borradorProteccion(inc?.proteccion?.pilares), vigas: borradorProteccion(inc?.proteccion?.vigas), barras: borradorProteccion(inc?.proteccion?.barras), viguetas: borradorProteccion(inc?.proteccion?.viguetas), losas: borradorProteccion(inc?.proteccion?.losas), muros: borradorProteccion(inc?.proteccion?.muros) }));
  const [aridos, setAridos] = useState<string>(inc?.aridos ?? "");
  // PL5: lo del hormigón que sólo sale en los planos
  const [horm, setHorm] = useState(() => borradorHormigon(p.obra?.hormigon));
  const [error, setError] = useState<string | null>(null);

  const elegibles = useMemo(() => materialesElegibles(m), [m]);
  /** Las piezas de cada tipo que cambiarían con su material nuevo. */
  const aCambiar = useMemo(() => {
    const r: Partial<Record<TipoObra, number>> = {};
    for (const t of TIPOS_OBRA) {
      const v = materiales[t];
      if (v && v !== p.obra?.materiales?.[t]) r[t] = piezasACambiar(m, t, v).length;
    }
    return r;
  }, [materiales, m, p.obra]);

  /** Lo que se escribirá: un lote, o por qué no. */
  const cambio = useMemo((): { operaciones: Operacion[]; vacio: boolean } | { error: string } => {
    if ("error" in emp.valor) return { error: emp.valor.error };
    const ops: Operacion[] = [];
    // Proyecto
    const n = nombre.trim();
    const d = descripcion.trim();
    if (n !== (p.nombre ?? "") || d !== (p.descripcion ?? "")) ops.push({ op: "datos", nombre: n, descripcion: d });
    // Acciones: el emplazamiento (el ine y la altitud de los ficheros de antes pasan a él) y lo que se apaga
    const acc: AccionesEdificio = { ...a };
    const e = emp.valor.valor;
    if (e) acc.emplazamiento = e;
    else delete acc.emplazamiento;
    if (acc.sismo && (acc.sismo.ine !== undefined || acc.sismo.municipio !== undefined) && e) {
      const { ine: _i, municipio: _m, ...s } = acc.sismo;
      acc.sismo = s;
    }
    if (acc.viento?.altitud !== undefined && e?.altitud !== undefined) {
      const { altitud: _a, ...v } = acc.viento;
      acc.viento = v;
    }
    if (!conViento) delete acc.viento;
    if (!conSismo) delete acc.sismo;
    if (JSON.stringify(acc) !== JSON.stringify(a)) ops.push({ op: "acciones", acciones: Object.keys(acc).length ? acc : null });
    // Obra
    const obra: ObraProyecto = { ...p.obra, ...(uso ? { uso } : {}) };
    if (!uso) delete obra.uso;
    // CO5: el terreno y el recubrimiento de las zapatas (lo que no es un número lo dice el pie)
    // Lo del terreno que no está en este diálogo (las capas de los micropilotes, el balasto de las combinadas), como estaba
    const t: DatosTerreno = { ...p.obra?.terreno };
    for (const c of CAMPOS_TERRENO) {
      const v = leerNumero(terreno[c.k]);
      if (v !== undefined && !Number.isFinite(v)) return { error: `${c.nombre}: «${terreno[c.k]}» no es un número.` };
      if (v !== undefined) t[c.k] = v;
      else delete t[c.k];
    }
    // EP3: sin tocarlo, como estaba en el fichero
    if (JSON.stringify(micro) !== JSON.stringify(borradorMicropilotes(p.obra))) {
      const r = leerMicropilotes(micro, t);
      if (!r.ok) return { error: `Micropilotes. ${r.error}` };
      for (const k of ["capas", "cota", "nivelFreatico"] as const) delete t[k];
      Object.assign(t, r.terreno);
      if (r.micropilotes) obra.micropilotes = r.micropilotes;
      else delete obra.micropilotes;
    }
    if (Object.keys(t).length) obra.terreno = t;
    else delete obra.terreno;
    const rz = leerNumero(recZapatas);
    if (rz !== undefined && !Number.isFinite(rz)) return { error: `Recubrimiento de las zapatas: «${recZapatas}» no es un número.` };
    const arm = { ...p.obra?.armado };
    if (rz !== undefined) arm.recubrimientoZapatas = rz;
    else delete arm.recubrimientoZapatas;
    const rt = leerNumero(recTierras);
    if (rt !== undefined && !Number.isFinite(rt)) return { error: `Recubrimiento de los muros contra el terreno: «${recTierras}» no es un número.` };
    if (rt !== undefined) arm.recubrimientoTierras = rt;
    else delete arm.recubrimientoTierras;
    // Por defecto, rígidas: sólo se escribe el «no»
    if (!rigidas) arm.zapatasRigidas = false;
    else delete arm.zapatasRigidas;
    const cz = leerEstadoCantos(cantos);
    if ("error" in cz) return { error: `Cantos de las zapatas: ${cz.error}` };
    if (cz.valor !== undefined) arm.cantosZapatas = cz.valor;
    else delete arm.cantosZapatas;
    if (Object.keys(arm).length) obra.armado = arm;
    else delete obra.armado;
    const mats = Object.fromEntries(TIPOS_OBRA.filter((t) => materiales[t]).map((t) => [t, materiales[t]!]));
    if (Object.keys(mats).length) obra.materiales = mats;
    else delete obra.materiales;
    // MD e IN
    if (servicio) obra.madera = { ...obra.madera, claseServicio: Number(servicio) as ClaseServicio };
    else if (obra.madera) {
      const { claseServicio: _c, ...resto } = obra.madera;
      if (Object.keys(resto).length) obra.madera = resto;
      else delete obra.madera;
    }
    const fabrica: FabricaObra = { ...(control ? { control: control as ControlFabrica } : {}), ...(ejecucion ? { ejecucion: ejecucion as EjecucionFabrica } : {}) };
    if (Object.keys(fabrica).length) obra.fabrica = fabrica;
    else delete obra.fabrica;
    const nuevo: IncendioObra = {};
    if (rObra) nuevo.resistencia = Number(rObra) as Resistencia;
    const dePlantas = Object.entries(rPlantas).filter(([, r]) => r !== "");
    if (dePlantas.length) nuevo.plantas = Object.fromEntries(dePlantas.map(([k, r]) => [k, Number(r) as Resistencia]));
    if (zonas.length) nuevo.zonas = zonas;
    if (porPlanta) nuevo.sectorPorPlanta = porPlanta === "si";
    if (aridos) nuevo.aridos = aridos as NonNullable<IncendioObra["aridos"]>;
    for (const [t, b] of Object.entries(revest) as [TipoIncendio, BorradorProteccion][]) {
      const r = leerProteccion(b, inc?.proteccion?.[t]);
      if (!r.ok) return { error: `Revestimiento de ${t}: ${r.error}` };
      if (r.proteccion) nuevo.proteccion = { ...nuevo.proteccion, [t]: r.proteccion };
    }
    if (Object.keys(nuevo).length) obra.incendio = nuevo;
    else delete obra.incendio;
    const hor = leerHormigon(horm);
    if ("error" in hor) return hor;
    if (hor.valor) obra.hormigon = hor.valor;
    else delete obra.hormigon;
    // ZT: la cimentación en el cálculo, en el armado del proyecto (sin balasto no se escribe: no hay valor por defecto)
    const kb = leerNumero(balasto);
    const antes = p.armado?.cimentacionEnCalculo;
    // Como estaba en el fichero (marcada y sin balasto, o con el mismo texto): no se toca
    const igual = enCalculo === !!antes && balasto === textoNumero(antes?.balasto);
    let opcion: { balasto: number } | undefined;
    if (enCalculo && !igual) {
      if (kb === undefined) return { error: "Zapatas en el cálculo: falta el balasto (kN/m³). Lo da usted, del estudio geotécnico: no hay valor por defecto." };
      // «30.000» a la española sería 30: el balasto, sin el punto de los miles
      if (/^\s*\d{1,3}(\.\d{3})+\s*$/.test(balasto)) return { error: `Balasto: escriba «${balasto}» sin el punto de los miles (${balasto.replace(/\./g, "").trim()}).` };
      if (!Number.isFinite(kb) || kb < BALASTO_CALCULO[0] || kb > BALASTO_CALCULO[1]) return { error: `Balasto: «${balasto}» no vale (kN/m³, entre ${fmt(BALASTO_CALCULO[0], 0)} y ${fmt(BALASTO_CALCULO[1], 0)}).` };
      opcion = { balasto: kb };
    }
    if (!igual && JSON.stringify(opcion ?? null) !== JSON.stringify(antes ?? null)) {
      const arm: ArmadoProyecto = { ...p.armado };
      if (opcion) arm.cimentacionEnCalculo = opcion;
      else delete arm.cimentacionEnCalculo;
      ops.push({ op: "armado", armado: Object.keys(arm).length ? arm : null });
    }
    const tipos = TIPOS_OBRA.filter((t) => existentes[t] && (aCambiar[t] ?? 0) > 0);
    if (JSON.stringify(obra) !== JSON.stringify(p.obra ?? {}) || tipos.length) {
      const r = aplicarObra({ ...p, modelo: m }, Object.keys(obra).length ? obra : null, tipos);
      if (!r.ok) return { error: r.mensaje };
      ops.push(...r.operaciones);
    }
    return { operaciones: ops, vacio: ops.length === 0 };
  }, [emp.valor, nombre, descripcion, uso, materiales, existentes, aCambiar, conViento, conSismo, terreno, micro, recTierras, recZapatas, rigidas, cantos, enCalculo, balasto, a, p, m, servicio, control, ejecucion, rObra, rPlantas, zonas, porPlanta, revest, aridos, inc, horm]);

  /** Aplica lo escrito; true si se pudo (o no había nada). */
  const escribir = (): boolean => {
    if ("error" in cambio) {
      setError(cambio.error);
      return false;
    }
    if (cambio.vacio) return true;
    const r = ed.editar(cambio.operaciones.length === 1 ? cambio.operaciones[0]! : { op: "lote", operaciones: cambio.operaciones }, "Datos de la obra");
    if (!r.ok) {
      setError(r.errores.map((x) => textoApp(x.mensaje)).join(" "));
      return false;
    }
    return true;
  };
  const aplicar = () => {
    if (!escribir()) return;
    if (inicio) abrirGestor({ coleccion: "plantas", inicio: true });
    else cerrarGestor();
  };
  /** Aplica y abre otra ficha o gestor, que al cerrarse vuelve aquí. */
  const irA = (otro: PedidoGestor) => {
    if (escribir()) abrirGestor({ ...otro, volver: pedido });
  };
  const masTarde = () => abrirGestor({ coleccion: "plantas", inicio: true });

  // Lo que sale del emplazamiento escrito, al momento: la nieve (sin pedir nada al worker)
  const nieve = useMemo(() => (emp.valor && "valor" in emp.valor ? nieveObra({ ...m, acciones: { ...a, emplazamiento: emp.valor.valor } }) : null), [emp.valor, m, a]);
  const casoNieve = m.casos.find((c) => c.accion?.tipo === "S");

  // Resúmenes
  const zona = a.viento?.zona ?? (emp.prov ? emp.prov.zonaEolica : undefined);
  const resumenViento = a.viento ? `zona ${zona ?? "—"} · entorno ${a.viento.aspereza ?? "IV"} · ${m.faldones?.length || m.fachadas?.length ? "con sus faldones y fachadas" : "8 casos"}` : "sin viento del programa";
  const ab = a.sismo?.ab ?? emp.municipio?.ab;
  const mu = a.sismo?.mu;
  const resumenSismo = a.sismo
    ? ab !== undefined
      ? `ab = ${fmt(ab, 2)} g · μ ${typeof mu === "number" ? mu : mu ? `${mu.x}/${mu.y}` : "—"} · 4 casos`
      : "sólo masas y modos (falta el municipio o ab)"
    : "sin sismo del programa";
  const resumenNieve = nieve?.nieve?.sk != null ? `sk = ${fmt(nieve.nieve.skEfectiva ?? nieve.nieve.sk, 2)} kN/m² · ${casoNieve ? `caso ${casoNieve.id}` : "sin caso de nieve"}` : (nieve?.motivo ?? "falta el emplazamiento");
  const cotas = cotasPlantas(m.plantas);
  const sobre = m.plantas.length - 1;
  const alturas = [...new Set(m.plantas.slice(0, -1).map((x) => x.altura).filter((h): h is number => typeof h === "number"))];
  const cero = m.plantas.find((_, i) => cotas[i] === 0);
  const resumenPlantas = `${plural(sobre, "planta")} sobre ${m.plantas.at(-1)?.id ?? "la cimentación"}${alturas.length === 1 ? ` de ${fmt(alturas[0]!, 2)} m` : alturas.length > 1 ? `, de ${fmt(Math.min(...alturas), 2)} a ${fmt(Math.max(...alturas), 2)} m` : ""} · ±0,00 en ${cero?.id ?? "—"}`;
  const resumenCasos = m.casos.length ? m.casos.map((c) => c.id).join(", ") : "ninguno";

  // El índice: lo que hay puesto en cada parte y lo que le falta
  const matsPuestos = [...new Set(TIPOS_OBRA.map((t) => materiales[t]).filter((x): x is string => !!x))];
  const tension = leerNumero(terreno.tensionAdmisible);
  const lugar = emp.municipio?.nombre ?? (emp.nombreLibre || emp.prov?.nombre);
  const deAcciones = [conViento && a.viento && "viento", conSismo && a.sismo && "sismo", casoNieve && "nieve"].filter(Boolean).join(", ");
  const sinBalasto = enCalculo && leerNumero(balasto) === undefined;
  // La R de la obra y las distintas de sus plantas y sus zonas
  const rs = [...Object.values(rPlantas), ...zonas.map((z) => String(z.resistencia))].filter((r) => r && r !== "0" && r !== rObra);
  const conR = [...new Set([...(rObra && rObra !== "0" ? [rObra] : []), ...rs])].map((r) => `R ${r}`);
  const conMadera = m.materiales.some((x) => x.tipo === "madera") || !!servicio;
  const conFabrica = m.materiales.some((x) => x.tipo === "fabrica") || !!control || !!ejecucion;
  const conEncepados = Object.keys(p.armado?.encepados ?? {}).length > 0;
  const partes: ParteIndice[] = [
    { id: "proyecto", titulo: "Proyecto", icono: IcObra, estado: nombre.trim() ? (uso ? `${nombre.trim()} · uso ${uso}` : nombre.trim()) : "Sin nombre", tono: nombre.trim() ? "ok" : "falta" },
    { id: "emplazamiento", titulo: "Emplazamiento", icono: MapPin, estado: !lugar ? "Falta el municipio" : emp.altitud.trim() ? `${lugar} · ${emp.altitud.trim()} m` : `${lugar} · falta la altitud`, tono: lugar && emp.altitud.trim() ? "ok" : "falta" },
    { id: "materiales", titulo: "Materiales", icono: IcMateriales, estado: matsPuestos.length ? matsPuestos.join(" · ") : "El más usado de cada tipo", tono: matsPuestos.length ? "ok" : "no" },
    { id: "hormigon", titulo: "Hormigón en los planos", icono: IcMateriales, estado: "error" in leerHormigon(horm) ? "Hay algo que no vale" : resumenHormigon(horm), tono: resumenHormigon(horm) === HORMIGON_POR_DEFECTO ? "no" : "ok" },
    { id: "cimentacion", titulo: "Terreno y zapatas", icono: IcZapata, estado: sinBalasto ? "Falta el balasto" : tension ? `${fmt(tension, 0)} kPa${enCalculo ? " · en el cálculo" : ""}` : "Falta la tensión admisible", tono: tension && !sinBalasto ? "ok" : "falta" },
    { id: "micropilotes", titulo: "Micropilotes", icono: IcEncepado, estado: micro.modo === "tope" && micro.tope.compresion.trim() ? `${micro.tope.compresion.trim()} kN cada uno` : micro.modo === "capas" && micro.capas.length ? plural(micro.capas.length, "capa de terreno", "capas de terreno") : conEncepados ? "Falta el terreno por capas" : "Sin datos", tono: (micro.modo === "tope" ? micro.tope.compresion.trim() : micro.capas.length) ? "ok" : conEncepados ? "falta" : "no" },
    { id: "incendio", titulo: "Incendio", icono: Flame, estado: conR.length ? conR.join(" · ") : "No se comprueba", tono: conR.length ? "ok" : "no" },
    { id: "acciones", titulo: "Acciones y casos", icono: IcCasos, estado: deAcciones ? deAcciones[0]!.toUpperCase() + deAcciones.slice(1) : "Sin viento ni sismo", tono: deAcciones ? "ok" : "no" },
  ];

  const pendiente = !("error" in cambio) && !cambio.vacio ? "Hay cambios sin aplicar." : null;

  return (
    <Dialogo
      titulo="Datos de la obra"
      onCerrar={inicio ? masTarde : cerrarGestor}
      alConfirmar={aplicar}
      clase="dialogo-indice"
      pendiente={inicio ? null : pendiente}
      fondoCierra={!inicio}
      pie={
        <>
          {error && <span className="mr-auto text-state-fail">{error}</span>}
          {"error" in cambio && !error && <span className="mr-auto text-state-warn">{cambio.error}</span>}
          {inicio ? (
            <>
              <button type="button" className="btn" onClick={masTarde}>
                Más tarde
              </button>
              <button type="button" className="btn btn-p" onClick={aplicar} disabled={"error" in cambio}>
                Siguiente: plantas
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn" onClick={cerrarGestor}>
                Cancelar
              </button>
              <button type="button" className="btn btn-p" onClick={aplicar} disabled={"error" in cambio}>
                Aplicar
              </button>
            </>
          )}
        </>
      }
    >
      <PaginaConIndice etiqueta="Partes de los datos de la obra" partes={partes} inicial={pedido.parte}>
      {inicio && <p className="nota">Lo que decide la obra: dónde está, de qué uso es y sus materiales. Todo se puede cambiar después desde «Obra», en la barra de Modelo.</p>}
      <Parte id="proyecto" titulo="Proyecto">
        <div className="acc-form">
          <Etiqueta htmlFor="o-nombre" ayuda={AYUDA.nombre}>
            Nombre
          </Etiqueta>
          <input id="o-nombre" className="sel texto w-full" value={nombre} placeholder="Nombre de la obra" onChange={(x) => setNombre(x.target.value)} />
          <Etiqueta htmlFor="o-desc">Descripción</Etiqueta>
          <textarea id="o-desc" className="sel texto w-full" rows={3} value={descripcion} placeholder="Descripción" onChange={(x) => setDescripcion(x.target.value)} />
          <Etiqueta htmlFor="o-uso" ayuda={AYUDA.uso}>
            Uso del edificio
          </Etiqueta>
          <select id="o-uso" className="sel" value={uso} onChange={(x) => setUso(x.target.value as CategoriaUso | "")}>
            <option value="">Sin decir</option>
            {USOS.map(([c, n]) => (
              <option key={c} value={c}>
                {c} · {n}
              </option>
            ))}
          </select>
        </div>
      </Parte>

      <Parte id="emplazamiento" titulo="Emplazamiento" texto="Dónde está la obra. De aquí salen el viento, la nieve y el sismo.">
        <CampoEmplazamiento
          e={emp}
          extra={
            <div>
              <dt>Nieve</dt>
              <dd>{nieve?.nieve?.sk != null ? `sk = ${fmt(nieve.nieve.sk, 2)} kN/m² (zona ${nieve.nieve.zona ?? "—"})` : "— (falta la provincia o la altitud)"}</dd>
            </div>
          }
        />
        {emp.prov && emp.municipio === null && !emp.nombreLibre && <p className="acc-fuente mt-2">Con el municipio salen además ab y K del sismo ({provinciaPorIne(emp.prov.ine)?.nombre}).</p>}
      </Parte>

      <Parte id="materiales" titulo="Materiales" texto="Con los que se crean las piezas nuevas de cada tipo. Las que ya hay llevan el suyo.">
        <div className="acc-form">
          {TIPOS_OBRA.map((t) => {
            const familia = FAMILIA_OBRA[t];
            const opciones = elegibles.filter((x) => x.material.tipo === familia || (x.material.tipo === "general" && !x.nuevo));
            const n = aCambiar[t] ?? 0;
            return (
              <div key={t} className="contents">
                <Etiqueta htmlFor={`o-mat-${t}`} ayuda={t === "forjados" ? AYUDA.materiales : undefined}>
                  {NOMBRE_TIPO_OBRA[t][0]!.toUpperCase() + NOMBRE_TIPO_OBRA[t].slice(1)}
                </Etiqueta>
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <select id={`o-mat-${t}`} className="sel w-full" value={materiales[t] ?? ""} onChange={(x) => setMateriales((v) => ({ ...v, [t]: x.target.value || undefined }))}>
                    <option value="">El más usado</option>
                    {opciones.map(({ material, nuevo }) => (
                      <option key={material.id} value={material.id}>
                        {material.id} · {describirMaterial(material)}
                        {nuevo ? " (se añade)" : ""}
                      </option>
                    ))}
                  </select>
                  {n > 0 && (
                    <label className="flex items-center gap-1.5 text-[12px]">
                      <input type="checkbox" checked={!!existentes[t]} onChange={(x) => setExistentes((v) => ({ ...v, [t]: x.target.checked }))} />
                      Cambiar también {n === 1 ? "la pieza existente" : `las ${n} piezas existentes`} con otro {familia === "acero" ? "acero" : "hormigón"}
                    </label>
                  )}
                </span>
              </div>
            );
          })}
        </div>
        {conMadera && (
          <div className="acc-form mt-2">
            <Etiqueta htmlFor="o-servicio" ayuda="El ambiente de las piezas de madera (DB SE-M 2.2.2.2): cambia su resistencia y su fluencia. Una pieza puede llevar otra, en Comprobación.">
              Clase de servicio de la madera
            </Etiqueta>
            <select id="o-servicio" className="sel" value={servicio} onChange={(x) => setServicio(x.target.value)}>
              <option value="">{TEXTO_SERVICIO[CLASE_SERVICIO_DEFECTO]} (por defecto)</option>
              {CLASES_SERVICIO.map((c) => (
                <option key={c} value={c}>
                  {TEXTO_SERVICIO[c]}
                </option>
              ))}
            </select>
          </div>
        )}
        {conFabrica && (
          <div className="acc-form mt-2">
            <Etiqueta htmlFor="o-control" ayuda="La categoría del control de fabricación de las piezas (DB SE-F 8.1.1): I si el fabricante declara y garantiza su resistencia; II si no. Con la ejecución da el coeficiente de seguridad de la fábrica.">
              Control de las piezas de fábrica
            </Etiqueta>
            <select id="o-control" className="sel" value={control} onChange={(x) => setControl(x.target.value)}>
              <option value="">II (por defecto)</option>
              {CONTROLES_FABRICA.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <Etiqueta htmlFor="o-ejecucion" ayuda="La categoría de la ejecución (DB SE-F 8.2.1): A pide además ensayos previos de la fábrica; B, piezas y mortero especificados e inspección diaria; C, si no se cumple algo de la B. También da la excentricidad por ejecución.">
              Ejecución de la fábrica
            </Etiqueta>
            <select id="o-ejecucion" className="sel" value={ejecucion} onChange={(x) => setEjecucion(x.target.value)}>
              <option value="">B (por defecto)</option>
              {EJECUCIONES_FABRICA.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        )}
        <p className="acc-fuente mt-2">
          Otro material:{" "}
          <button type="button" className="enlace" onClick={() => irA({ coleccion: "materiales" })}>
            Materiales…
          </button>
        </p>
      </Parte>

      <Parte id="hormigon" titulo="Hormigón en los planos" texto="Lo que hace falta para pedir el hormigón. Sale en el cuadro de materiales y no cambia el cálculo.">
        <CamposHormigon h={horm} porDefecto={p.obra?.armado?.exposicion ?? DATOS_ARMADO.exposicion} onCambio={setHorm} />
      </Parte>

      <Parte id="incendio" titulo="Incendio" texto="La resistencia al fuego que se pide a la estructura. No cambia el cálculo: sale en Comprobación, con lo demás de cada pieza. En el acero da el aislamiento que necesita cada perfil.">
        <div className="acc-form" data-incendio-obra>
          <Etiqueta htmlFor="o-inc-r" ayuda="La R de la tabla 3.1 del DB SI 6, según el uso y la altura de evacuación. Vacía, el incendio no se comprueba.">
            Toda la obra
          </Etiqueta>
          <select id="o-inc-r" className="sel" value={rObra} onChange={(x) => setRObra(x.target.value)}>
            <option value="">No se comprueba</option>
            {OPCIONES_R.map(([r, n]) => (
              <option key={r} value={r}>
                {n}
              </option>
            ))}
          </select>
          {m.plantas.slice(0, -1).map((pl, i) => (
            <div key={pl.id} className="contents">
              <Etiqueta htmlFor={`o-inc-${pl.id}`} ayuda={i === 0 ? "La de su forjado y la de los pilares que llegan a él. La cubierta ligera puede llevar menos; el sótano, más." : undefined}>
                {pl.id}
              </Etiqueta>
              <select id={`o-inc-${pl.id}`} className="sel" value={rPlantas[pl.id] ?? ""} onChange={(x) => setRPlantas((v) => ({ ...v, [pl.id]: x.target.value }))}>
                <option value="">La de la obra</option>
                {OPCIONES_R.map(([r, n]) => (
                  <option key={r} value={r}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          ))}
          {zonas.map((z, i) => (
            <div key={`${z.planta}/${z.id}`} className="contents">
              <Etiqueta htmlFor={`o-inc-z${i}`}>
                {z.id} ({z.planta})
              </Etiqueta>
              <span className="flex items-center gap-2">
                <select id={`o-inc-z${i}`} className="sel" value={String(z.resistencia)} onChange={(x) => setZonas((v) => v.map((y, j) => (j === i ? { ...y, resistencia: Number(x.target.value) as Resistencia } : y)))}>
                  {OPCIONES_R.map(([r, n]) => (
                    <option key={r} value={r}>
                      {n}
                    </option>
                  ))}
                </select>
                <button type="button" className="enlace" onClick={() => setZonas((v) => v.filter((_, j) => j !== i))}>
                  Quitar la zona
                </button>
              </span>
            </div>
          ))}
          <Etiqueta htmlFor="o-inc-aridos" ayuda="Con áridos calizos, el DB SI admite un 10 % menos de sección y de distancia al eje en vigas, losas y forjados (C.2.1).">
            Áridos del hormigón
          </Etiqueta>
          <select id="o-inc-aridos" className="sel" value={aridos} onChange={(x) => setAridos(x.target.value)}>
            <option value="">Silíceos</option>
            {aridos === "siliceos" && <option value="siliceos">Silíceos (escrito)</option>}
            <option value="calizos">Calizos</option>
          </select>
          {m.materiales.some((x) => x.tipo === "acero") && (
            <>
              <Etiqueta htmlFor="o-inc-sector" ayuda="Lo pide el DB SI para dar por la tabla D.1 el aislamiento de un pilar de acero. Si un sector ocupa varias plantas, sus pilares necesitan un sistema ensayado.">
                Sectores de incendio
              </Etiqueta>
              <select id="o-inc-sector" className="sel" value={porPlanta} onChange={(x) => setPorPlanta(x.target.value)}>
                <option value="">Sin decir</option>
                <option value="si">De una planta cada uno</option>
                <option value="no">Alguno, de varias plantas</option>
              </select>
            </>
          )}
          {(["pilares", "vigas", "viguetas", "barras", "losas", "muros"] as const).map((t, i) => (
            <div key={t} className="contents">
              <Etiqueta htmlFor={`o-inc-p-${t}`} ayuda={i === 0 ? "El de las piezas de cada tipo. Una pieza puede llevar otro, en Comprobación." : undefined}>
                Revestimiento de {t}
              </Etiqueta>
              <CampoRevestimiento id={`o-inc-p-${t}`} b={revest[t]} onCambio={(b) => setRevest((v) => ({ ...v, [t]: b }))} vacio="Sin revestir" etiqueta={`Revestimiento de ${t}`} />
            </div>
          ))}
        </div>
        <p className="acc-fuente mt-4">Una parte de una planta con otra R (un garaje, un local) se dibuja con «Zona de incendio», en Modelo; allí, un clic en su rótulo la elige para cambiarla.</p>
      </Parte>

      <Parte id="cimentacion" titulo="Terreno y zapatas" texto="Del estudio geotécnico. Cuenta en la comprobación de las zapatas y, si las mete en él, en el cálculo.">
        <div className="acc-form">
          {CAMPOS_TERRENO.map((c, i) => (
            <div key={c.k} className="contents">
              <Etiqueta htmlFor={`o-ter-${c.k}`} ayuda={i === 0 ? `${AYUDA.terreno} ${AYUDA.tensionAdmisible}` : (c as { ayuda?: string }).ayuda}>
                {c.nombre}
              </Etiqueta>
              <span className="flex items-center gap-2">
                <input id={`o-ter-${c.k}`} className="sel w-28 text-right tabular-nums" inputMode="decimal" value={terreno[c.k]} placeholder={"defecto" in c ? textoNumero(c.defecto) : c.k === "tensionAdmisibleSismo" ? "la de arriba" : "sin dar"} onChange={(x) => setTerreno((v) => ({ ...v, [c.k]: x.target.value }))} />
                <span className="text-text-secondary">{c.unidad}</span>
              </span>
            </div>
          ))}
          <Etiqueta htmlFor="o-rec-zap">Recubrimiento de las zapatas</Etiqueta>
          <span className="flex items-center gap-2">
            <input id="o-rec-zap" className="sel w-28 text-right tabular-nums" inputMode="decimal" value={recZapatas} placeholder={textoNumero(DATOS_ARMADO.recubrimientoZapatas)} onChange={(x) => setRecZapatas(x.target.value)} />
            <span className="text-text-secondary">mm</span>
          </span>
          <Etiqueta htmlFor="o-rec-tie" ayuda="El de la cara de un muro que recibe el empuje del terreno. Sin escribirlo, el de las demás, con un aviso en Comprobación.">
            Recubrimiento de los muros contra el terreno
          </Etiqueta>
          <span className="flex items-center gap-2">
            <input id="o-rec-tie" className="sel w-28 text-right tabular-nums" inputMode="decimal" value={recTierras} placeholder="el general" onChange={(x) => setRecTierras(x.target.value)} />
            <span className="text-text-secondary">mm</span>
          </span>
          <Etiqueta htmlFor="o-zap-rig" ayuda="Al proponer una zapata, el canto llega como poco a la mitad de su mayor vuelo (vuelo ≤ 2h): trabaja como sólido rígido y se arma por bielas y tirantes. Sin marcar, el canto más pequeño que cumple, aunque sea flexible. Las medidas que se escriben a mano no se tocan.">
            Zapatas rígidas
          </Etiqueta>
          <label className="flex items-center gap-2">
            <input id="o-zap-rig" type="checkbox" checked={rigidas} onChange={(x) => setRigidas(x.target.checked)} />
            <span className="text-text-secondary">al proponerlas, vuelo ≤ 2h</span>
          </label>
          <Etiqueta htmlFor="o-zap-cantos" ayuda="Los cantos distintos de las zapatas aisladas y combinadas de la obra, al proponerlas. Cada zapata toma el primero que le basta; un canto más entra sólo si ahorra hormigón. Las que ya están dimensionadas cambian al volver a proponerlas, en Comprobación.">
            Cantos de las zapatas
          </Etiqueta>
          <CampoCantos id="o-zap-cantos" estado={cantos} onCambio={setCantos} />
          <Etiqueta htmlFor="o-zap-calc" ayuda={AYUDA.enCalculo}>
            Zapatas en el cálculo
          </Etiqueta>
          <label className="flex items-center gap-2">
            <input id="o-zap-calc" type="checkbox" checked={enCalculo} onChange={(x) => setEnCalculo(x.target.checked)} />
            <span className="text-text-secondary">todas las zapatas (también las corridas de los muros) y sus vigas, sobre el terreno</span>
          </label>
          {enCalculo && (
            <>
              <Etiqueta htmlFor="o-zap-balasto" ayuda="El módulo de balasto vertical del terreno bajo las zapatas y las vigas de cimentación (del estudio geotécnico, ya corregido por el tamaño de la zapata). No hay valor por defecto.">
                Balasto
              </Etiqueta>
              <span className="flex items-center gap-2">
                <input id="o-zap-balasto" className="sel w-28 text-right tabular-nums" inputMode="decimal" value={balasto} placeholder="sin dar" onChange={(x) => setBalasto(x.target.value)} />
                <span className="text-text-secondary">kN/m³</span>
              </span>
            </>
          )}
        </div>
        {enCalculo && leerNumero(balasto) === undefined && <p className="msj warn mt-2" data-sin-balasto>Escriba el balasto: sin él, las zapatas no entran en el cálculo.</p>}
        {avisoTension(tension) && (
          <p className="msj warn mt-2" data-tension-baja>
            {avisoTension(tension)}{" "}
            <button type="button" className="btn" style={{ height: 24 }} onClick={() => setTerreno((v) => ({ ...v, tensionAdmisible: textoNumero(10 * tension!) }))}>
              Poner {textoNumero(10 * tension!)} kPa
            </button>
          </p>
        )}
        {!leerNumero(terreno.tensionAdmisible) && <p className="msj warn mt-2">Sin la tensión admisible, las zapatas no se comprueban ni se proponen.</p>}
      </Parte>

      <ParteMicropilotes b={micro} onCambio={setMicro} />

      <Parte id="acciones" titulo="Acciones, plantas y casos" texto="Un resumen de lo que hay, con el acceso a su ficha.">
        <div className="resumenes">
          <Resumen
            nombre="Con viento"
            marca={{
              puesta: conViento,
              onCambio: (si) => {
                if (si && !a.viento) irA({ coleccion: "acciones", pestana: "viento", activar: true });
                else setConViento(si);
              },
            }}
            texto={conViento ? resumenViento : "sin viento del programa"}
            onClick={() => irA({ coleccion: "acciones", pestana: "viento" })}
          />
          <Resumen
            nombre="Con sismo"
            marca={{
              puesta: conSismo,
              onCambio: (si) => {
                if (si && !a.sismo) irA({ coleccion: "acciones", pestana: "sismo", activar: true });
                else setConSismo(si);
              },
            }}
            texto={conSismo ? resumenSismo : "sin sismo del programa"}
            onClick={() => irA({ coleccion: "acciones", pestana: "sismo" })}
          />
          <Resumen nombre="Nieve" texto={resumenNieve} onClick={() => irA({ coleccion: "acciones", pestana: "nieve" })} />
          {!inicio && <Resumen nombre="Plantas" texto={resumenPlantas} accion="Plantas…" onClick={() => irA({ coleccion: "plantas" })} />}
          <Resumen nombre="Casos" texto={resumenCasos} accion="Casos…" onClick={() => irA({ coleccion: "casos" })} />
          <Resumen nombre="Normas" texto={NORMAS} />
        </div>
      </Parte>
      </PaginaConIndice>
    </Dialogo>
  );
}

/** Una fila del resumen: si se usa, qué hay puesto y el botón de su ficha, cada cosa en su columna. */
function Resumen({ nombre, marca, texto, accion = "Configurar…", onClick }: { nombre: string; marca?: { puesta: boolean; onCambio: (si: boolean) => void }; texto: string; accion?: string; onClick?: () => void }) {
  return (
    <div className="resumen-fila">
      {marca ? (
        <label>
          <input type="checkbox" checked={marca.puesta} onChange={(x) => marca.onCambio(x.target.checked)} />
          {nombre}
        </label>
      ) : (
        <span className="resumen-nombre">{nombre}</span>
      )}
      <span className="resumen-texto">{texto}</span>
      {onClick && (
        <button type="button" className="enlace" onClick={onClick}>
          {accion}
        </button>
      )}
    </div>
  );
}
