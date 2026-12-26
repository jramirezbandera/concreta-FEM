/**
 * La plantilla de Forjado y la de Losa de cimentación. El tipo se elige sobre su dibujo; la sección, a
 * escala, sigue a lo que se escribe y lleva a cada campo; lo que el programa pone con el forjado
 * (zunchos, ábacos) dice qué es; y lo que casi nunca se toca va plegado, con lo que vale en su título.
 */
import { useMemo, useRef, useState } from "react";
import type { ModeloFisico } from "../../../src/compilador/fisico.ts";
import { BOVEDILLA_POR_DEFECTO, BOVEDILLAS, CASETON_POR_DEFECTO, CASETONES, type Bovedilla, type Caseton } from "../../../src/compilador/pesoForjado.ts";
import { volumenReticular } from "../../../src/compilador/reticular.ts";
import { seccionDePano } from "../../../src/compilador/vigueta.ts";
import { ANCHO_ZUNCHO, pesoPlantillaForjado, tipologiaPlantilla, viguetaPlantilla, type PlantillaForjado } from "../../../src/editor/dibujo/piezas.ts";
import { cargasComunes } from "../../../src/editor/cargasPlanta.ts";
import type { CroquisForjado } from "../../../src/editor/ficha.ts";
import type { Operacion } from "../../../src/editor/operaciones.ts";
import { LONGITUD_MAXIMA } from "../../../src/editor/celdas.ts";
import { leerChapa, textoChapa } from "../../../src/editor/chapas.ts";
import { contexto, DEF_TABLAS, TEXTO_BOVEDILLA, TEXTO_CASETON } from "../../../src/editor/tablas.ts";
import { fichaDeChapa } from "../../../src/secciones/chapas.ts";
import { Ayuda } from "../componentes/Ayuda.tsx";
import { Seccion } from "../componentes/comunes.tsx";
import { NombreCampo } from "../componentes/NombreCampo.tsx";
import { Plegado } from "../componentes/Plegado.tsx";
import { DatosChapa } from "../editor/ChapaPanel.tsx";
import { SeccionForjado } from "../editor/CroquisForjado.tsx";
import { AbacoMini, Anadido, BarraPeso, CargaMini, CotaEsquema, TipologiasVigueta, TiposForjado, ZunchoMini } from "../editor/DibujosForjado.tsx";
import { fmt } from "../fmt.ts";
import { CampoBalasto, CampoMaterial, CampoSeccion, NumeroCampo, Segmentado } from "./Plantilla.tsx";

/** Lo más que puede medir cada longitud, m (las de la tabla). */
const MAXIMO_FORJADO: Partial<Record<"espesor" | "desnivel" | "pendiente" | "pp" | "direccion" | "intereje" | "nervio" | "capa" | "cantoBovedilla", number>> = { cantoBovedilla: LONGITUD_MAXIMA.nervio, pendiente: 100, espesor: LONGITUD_MAXIMA.espesor, intereje: LONGITUD_MAXIMA.intereje, nervio: LONGITUD_MAXIMA.nervio, capa: LONGITUD_MAXIMA.nervio };

interface Props {
  modelo: ModeloFisico;
  planta: string | null;
  t: PlantillaForjado;
  poner: (c: PlantillaForjado, limpiar?: boolean) => void;
  editar: (o: Operacion, etiqueta: string) => string | null;
}

/** El campo de la plantilla (su `aria-label`) de cada parte del dibujo de la sección. */
const CAMPO: Readonly<Record<string, string>> = { espesor: "canto", intereje: "intereje", nervio: "nervio", cantoBovedilla: "canto de bovedilla", capa: "capa", caseton: "Casetón", material: "Material", seccion: "Sección", chapa: "Chapa", bovedilla: "Bovedilla", balasto: "balasto" };
const CLAVE = Object.fromEntries(Object.entries(CAMPO).map(([k, v]) => [v, k]));

/** La sección que se dibuja, de lo que hay escrito en la plantilla. */
function croquis(m: ModeloFisico, t: PlantillaForjado): CroquisForjado {
  const tipo = t.tipo ?? "maciza";
  const { espesor: h, intereje: s, nervio: bw, capa: hf } = t;
  const tp = tipo === "unidireccional" ? tipologiaPlantilla(m, t) : null;
  const v = tp ? viguetaPlantilla(m, t) : undefined;
  const vigueta = v && seccionDePano(m, { id: "·", ...v });
  return {
    tipo,
    contorno: null,
    huecos: [],
    abacos: [],
    area: null,
    caja: null,
    direccion: t.direccion ?? 0,
    canto: h,
    intereje: s,
    nervio: bw,
    capa: hf,
    caseton: t.caseton === "recuperable" ? "recuperable" : "perdido",
    ...(vigueta ? { vigueta } : {}),
    ...(tp === "chapa" && t.chapa && fichaDeChapa(t.chapa) ? { chapa: { perfil: t.chapa.perfil, espesor: t.chapa.espesor, ficha: fichaDeChapa(t.chapa)! } } : {}),
    ...(tp === "hormigon" && !t.seccion ? { porMedidas: true as const } : tp === "metalica" ? { metalica: true as const } : tp === "madera" ? { madera: true as const } : {}),
    ...(tipo === "reticular" && h && s && bw && hf && bw < s && hf < h ? { volumen: volumenReticular({ h, hf, bw, s }) } : {}),
    ...(t.balasto ? { balasto: t.balasto } : {}),
  };
}

/** Un número sin ceros de más («25», «0,6»). */
const n = (v: number) => String(Number(v.toFixed(3))).replace(".", ",");

/** Lo que vale «Cota y pendiente» sin abrirlo. */
const textoCota = (t: PlantillaForjado): string => {
  const d = t.desnivel ? `${t.desnivel > 0 ? "+" : "−"}${fmt(Math.abs(t.desnivel), 2)} m` : "en la cota";
  return t.pendiente ? `${d} · ${fmt(t.pendiente, Number.isInteger(t.pendiente) ? 0 : 1)} %` : t.tipo === "cimentacion" ? d : `${d} · horizontal`;
};

export function PlantillaForjadoPanel({ modelo: m, planta, t, poner, editar }: Props) {
  const tipo = t.tipo ?? "maciza";
  const cimentacion = tipo === "cimentacion";
  const [activo, setActivo] = useState<string | null>(null);
  const caja = useRef<HTMLDivElement>(null);
  // El pp vacío sale solo; si no puede salir (casetón de otro material, vigueta que no es una T), falta
  const peso = pesoPlantillaForjado(m, t);
  const viguetas = tipologiaPlantilla(m, t);
  const faltaPp = t.pp === undefined && (tipo === "reticular" ? t.caseton === "perdido" : tipo === "unidireccional" && !!viguetaPlantilla(m, t) && !peso);
  const vacioPp = peso ? String(Math.round(peso.pp * 100) / 100).replace(".", ",") : "sale solo";
  const num = (k: "espesor" | "desnivel" | "pendiente" | "pp" | "direccion" | "intereje" | "nervio" | "capa" | "cantoBovedilla", etiqueta: string, unidad: string, ayuda?: string) => <NumeroCampo key={`${tipo}-${k}`} etiqueta={etiqueta} unidad={unidad} valor={t[k]} onCambio={(v) => poner({ [k]: v })} ayuda={ayuda} cero={k === "pp" || (k === "capa" && viguetas === "metalica" && tipo === "unidireccional")} vacio={k === "pp" ? vacioPp : "0"} falta={k === "pp" && faltaPp} max={MAXIMO_FORJADO[k]} />;
  const enRecuadro = (t.modo ?? "recuadro") === "recuadro";
  const zunchos = t.zunchos !== false;
  const abacos = t.abacos !== false;
  // CP: lo que llevan ya todos los forjados de la planta va también en el nuevo
  const cargas = useMemo(() => (planta && !cimentacion ? cargasComunes(m, planta) : null), [m, planta, cimentacion]);
  /** El campo en que está el foco o el ratón, para resaltarlo en la sección. */
  const mirar = (e: { target: EventTarget }) => {
    const c = (e.target as HTMLElement).closest?.(".campo")?.querySelector("input, select")?.getAttribute("aria-label");
    setActivo((c && CLAVE[c]) || null);
  };
  const irA = (clave: string) => caja.current?.querySelector<HTMLElement>(`[aria-label="${CAMPO[clave]}"]`)?.focus();
  return (
    <div ref={caja} className="plantilla-forjado" onFocus={mirar} onMouseOver={mirar} onMouseLeave={() => setActivo(null)}>
      <Seccion titulo="Plantilla" valor={cimentacion ? "para las siguientes" : "para los siguientes"}>
        <div className="py-1">
          {/* La de cimentación tiene su herramienta, junto a las zapatas */}
          {!cimentacion && <TiposForjado valor={tipo} onCambio={(x) => poner({ modo: t.modo, tipo: x, zunchos: t.zunchos, anchoZuncho: t.anchoZuncho, abacos: t.abacos, cargasPlanta: t.cargasPlanta, desnivel: t.desnivel, pendiente: t.pendiente }, true)} />}
          <Segmentado
            etiqueta="contorno"
            valor={t.modo ?? "recuadro"}
            opciones={[
              ["recuadro", "Recuadro"],
              ["poligono", "Polígono"],
            ]}
            onCambio={(modo) => poner({ modo })}
            ayuda={enRecuadro ? "El contorno va por los ejes de lo que lo cierra." : "Clic a clic; Intro o un clic en el primero lo cierra."}
          />
        </div>
      </Seccion>

      <Seccion titulo="Sección" valor="cotas en cm">
        {/* UN: de qué son las viguetas; cada una pide lo suyo */}
        {tipo === "unidireccional" && (
          <div className="py-1">
          <TipologiasVigueta
            valor={viguetas}
            onCambio={(x) => poner({ modo: t.modo, tipo, vigueta: x, bovedilla: t.bovedilla, zunchos: t.zunchos, anchoZuncho: t.anchoZuncho, abacos: t.abacos, cargasPlanta: t.cargasPlanta, desnivel: t.desnivel, pendiente: t.pendiente, direccion: t.direccion, nombre: t.nombre }, true)}
          />
          </div>
        )}
        <SeccionForjado c={croquis(m, t)} activo={activo} onCampo={irA} breve />
        <div className="py-1">
          {tipo === "unidireccional" ? (
            <>
              {viguetas === "chapa" ? (
                <>
                  <label className="campo campo-ancho">
                    <span>
                      <Ayuda texto="El perfil y su espesor. Otra chapa, con los datos de su ficha, en «Datos de la chapa».">
                        <span className="campo-nombre">chapa</span>
                      </Ayuda>
                    </span>
                    <select
                      className="sel"
                      aria-label="Chapa"
                      value={t.chapa ? textoChapa(t.chapa) : ""}
                      onChange={(x) => {
                        const c = leerChapa(x.target.value);
                        if (typeof c === "object") poner({ chapa: c });
                      }}
                    >
                      {DEF_TABLAS.forjados.columnas
                        .find((c) => c.clave === "chapa")!
                        .opciones!(contexto(m), { tipo: "unidireccional", chapa: t.chapa ? textoChapa(t.chapa) : "" })
                        .filter((o) => o.valor)
                        .map((o) => (
                          <option key={o.valor} value={o.valor}>
                            {o.texto ?? o.valor}
                          </option>
                        ))}
                    </select>
                  </label>
                  <div className="campos-tres de-dos">
                    {num("espesor", "canto", "m", "El canto total del forjado, con la chapa.")}
                    <CampoMaterial modelo={m} valor={t.material} para="la plantilla de Forjado" pieza="viguetas" editar={editar} onCambio={(material) => poner({ material })} />
                  </div>
                  <label className="chk">
                    <input type="checkbox" checked={!!t.continuas} onChange={(x) => poner({ continuas: x.target.checked })} />
                    <Ayuda texto="Marcado: la losa pasa de un vano al siguiente, con armadura de negativos sobre las vigas. Sin marcar, cada vano se calcula apoyado en sus vigas, que es lo habitual.">
                      <span>Losa continua entre vanos</span>
                    </Ayuda>
                  </label>
                  {t.chapa && <DatosChapa c={t.chapa} onCambio={(chapa) => poner({ chapa })} />}
                </>
              ) : viguetas === "hormigon" ? (
                <>
                  <div className="campos-tres de-dos">
                    {num("cantoBovedilla", "canto de bovedilla", "m", "El alto de la bovedilla. Con la capa hace el canto del forjado: 25 y 5 es un 25+5.")}
                    {num("capa", "capa", "m", "Capa de compresión.")}
                  </div>
                  <div className="campos-tres de-dos">
                    {num("intereje", "intereje", "m", "Entre ejes de viguetas.")}
                    {num("nervio", "nervio", "m", "Ancho del nervio.")}
                  </div>
                  <CampoMaterial modelo={m} valor={t.material} para="la plantilla de Forjado" pieza="viguetas" editar={editar} onCambio={(material) => poner({ material })} />
                </>
              ) : (
                <>
                  <CampoSeccion modelo={m} valor={t.seccion} tipo="vigueta" familia={viguetas === "metalica" ? "acero" : "madera"} etiqueta={viguetas === "metalica" ? "perfil" : "vigueta"} editar={editar} onCambio={(seccion) => poner({ seccion })} />
                  <div className="campos-tres de-dos">
                    {num("intereje", "intereje", "m", "Entre ejes de viguetas.")}
                    {viguetas === "metalica" && num("capa", "capa", "m", "La capa de hormigón sobre los perfiles: cuenta en el peso y en el canto. El perfil trabaja solo. 0, sin capa.")}
                  </div>
                  <label className="chk">
                    <input type="checkbox" checked={!!t.continuas} onChange={(x) => poner({ continuas: x.target.checked })} />
                    <Ayuda texto="Marcado: cada vigueta pasa de un vano al siguiente y tiene momento negativo en el apoyo. Sin marcar, cada vano se apoya en sus vigas, articulado.">
                      <span>Continuas entre vanos</span>
                    </Ayuda>
                  </label>
                </>
              )}
            </>
          ) : (
            <>
              {num("espesor", "canto", "m")}
              <CampoMaterial modelo={m} valor={t.material} para={`la plantilla de ${cimentacion ? "Losa de cimentación" : "Forjado"}`} pieza="losa" editar={editar} onCambio={(material) => poner({ material })} />
            </>
          )}
          {tipo === "reticular" && (
            <div className="campos-tres">
              {num("intereje", "intereje", "m", "Entre ejes de nervios.")}
              {num("nervio", "nervio", "m", "Ancho del nervio (bw).")}
              {num("capa", "capa", "m", "Capa de compresión (hf).")}
            </div>
          )}
          {tipo === "reticular" && (
            <label className="campo campo-ancho">
              <span>
                <Ayuda texto="De qué es el casetón: con él sale el peso propio (hormigón de nervios y capa más el casetón en el hueco). «Perdido de otro material» pide escribir el pp.">
                  <span className="campo-nombre">casetón</span>
                </Ayuda>
              </span>
              <select className="sel" value={t.caseton ?? CASETON_POR_DEFECTO} aria-label="Casetón" onChange={(x) => poner({ caseton: x.target.value as Caseton })}>
                {CASETONES.map((c) => (
                  <option key={c} value={c}>
                    {TEXTO_CASETON[c]}
                  </option>
                ))}
              </select>
            </label>
          )}
          {tipo === "unidireccional" && viguetas !== "madera" && viguetas !== "chapa" && (
            <label className="campo campo-ancho">
              <span>
                <Ayuda texto="De qué es la bovedilla o el entrevigado: con ella sale el peso propio (viguetas y capa más la bovedilla en el hueco).">
                  <span className="campo-nombre">bovedilla</span>
                </Ayuda>
              </span>
              <select className="sel" value={t.bovedilla ?? BOVEDILLA_POR_DEFECTO} aria-label="Bovedilla" onChange={(x) => poner({ bovedilla: x.target.value as Bovedilla })}>
                {BOVEDILLAS.map((b) => (
                  <option key={b} value={b}>
                    {TEXTO_BOVEDILLA[b]}
                  </option>
                ))}
              </select>
            </label>
          )}
          {num(
            "pp",
            "pp",
            "kN/m²",
            tipo === "maciza" || cimentacion
              ? "Vacío: γ·canto."
              : tipo === "reticular"
                ? "Vacío, sale solo: el hormigón de nervios y capa más el casetón (los ábacos, γ·canto). Lo escrito manda: es el de la zona aligerada (los ábacos, γ·canto)."
                : viguetas === "madera" ? "Con viguetas de madera no sale solo: el de las viguetas, el tablero y lo que lleve." : viguetas === "chapa" ? "Vacío, sale solo: el hormigón y la chapa. Lo escrito manda." : "Vacío, sale solo: viguetas y capa más la bovedilla. Lo escrito manda.",
          )}
          {t.pp !== undefined ? (
            <p className="nota-peso">Manda el escrito. Vacío, sale de la sección.</p>
          ) : peso && peso.relleno === 0 && peso.chapa === undefined ? (
            <p className="nota-peso">
              Sale solo: {n(peso.gamma)} kN/m³ × {n(peso.hormigon)} m
            </p>
          ) : (
            peso && <BarraPeso hormigon={peso.gamma * peso.hormigon} perfiles={peso.perfiles} relleno={peso.chapa ?? peso.relleno} pieza={peso.chapa !== undefined ? "chapa" : tipo === "reticular" ? "casetón" : "bovedilla"} />
          )}
        </div>
      </Seccion>

      {cimentacion && (
        <Seccion titulo="Terreno">
          <div className="py-1">
            <CampoBalasto etiqueta="balasto" valor={t.balasto} onCambio={(balasto) => poner({ balasto })} falta={!t.balasto} vacio="obligatorio" ayuda="El módulo de balasto vertical k del terreno, ya corregido por el tamaño y la forma de la losa (del estudio geotécnico). Admite «50 MN/m³» o «5 kg/cm³». Un muelle por nudo, con k por su área; la losa se malla a l/4 como mucho, con l = (D/k)^¼. Los pilares y muros que arrancan en ella, sin base escrita, se apoyan en ella." />
            <CampoBalasto etiqueta="kh" valor={t.kh} onCambio={(kh) => poner({ kh })} vacio="coartado" ayuda="Lo horizontal. Vacío (por defecto): ux y uy coartados en todos los nudos de la losa. Un número: el balasto horizontal kh (rozamiento, empuje pasivo), con muelles en ux y uy; no con el sismo del programa." />
            <NumeroCampo etiqueta="σ admisible" unidad="kN/m²" valor={t.tensionAdmisible} onCambio={(tensionAdmisible) => poner({ tensionAdmisible })} vacio="sin aviso" ayuda="La tensión admisible del terreno (opcional): sólo para avisar si la σ máxima de la ELS característica la pasa." />
          </div>
        </Seccion>
      )}

      {(tipo === "maciza" || tipo === "reticular" || cargas) && (
        <Seccion titulo="Se pone con el forjado">
          <div className="anadidos">
            {tipo !== "unidireccional" && <Anadido dibujo={<ZunchoMini />} on={zunchos} que="Viga de borde en los lados libres.">
              <label className="chk">
                <input type="checkbox" checked={zunchos} onChange={(x) => poner({ zunchos: x.target.checked })} />
                <span>Con zunchos</span>
              </label>
              {zunchos && <NumeroCampo etiqueta="ancho zuncho" unidad="m" valor={t.anchoZuncho} onCambio={(anchoZuncho) => poner({ anchoZuncho })} vacio={String(ANCHO_ZUNCHO).replace(".", ",")} ayuda="Un zuncho del canto del forjado en cada lado que no va sobre una viga, un muro, un apoyo lineal u otro forjado: su eje, por el de los pilares del lado (o enrasado por fuera). El forjado no se recorta: lo que cae en el ancho del zuncho y entre su cara y el borde va a la viga. Cerrado por vigas, no pone ninguno." />}
            </Anadido>}
            {tipo === "reticular" && (
              <Anadido dibujo={<AbacoMini />} on={abacos} que="Macizo en cada pilar, según las luces.">
                <label className="chk">
                  <input type="checkbox" checked={abacos} onChange={(x) => poner({ abacos: x.target.checked })} />
                  <Ayuda texto="Un ábaco macizo en cada pilar que llega al forjado: desde el eje del pilar, el 15 % de la luz de cada lado y en cada dirección de los nervios (hacia un borde sin vano, hasta el borde), redondeado a casetones enteros. Los que se tocan se unen. Después se retocan uno a uno con la herramienta Ábaco.">
                    <span>Con ábacos</span>
                  </Ayuda>
                </label>
              </Anadido>
            )}
            {cargas && (
              <Anadido dibujo={<CargaMini />} on={t.cargasPlanta !== false} que={`Las que llevan ya todos los de ${planta}: ${[cargas.cm !== null && `muertas ${n(cargas.cm)}`, cargas.uso && `uso ${n(cargas.uso.q)}`].filter(Boolean).join(" y ")} kN/m².`}>
                <label className="chk">
                  <input type="checkbox" checked={t.cargasPlanta !== false} onChange={(x) => poner({ cargasPlanta: x.target.checked })} />
                  <span>Con las cargas de la planta</span>
                </label>
              </Anadido>
            )}
          </div>
        </Seccion>
      )}

      <div className="py-1 plegados">
        <Plegado titulo={cimentacion ? "Cota" : "Cota y pendiente"} valor={textoCota(t)} abierto={!!t.desnivel || !!t.pendiente}>
          <CotaEsquema planta={planta} desnivel={t.desnivel} pendiente={t.pendiente} />
          {num("desnivel", "desnivel", "m", t.pendiente ? "Inclinado: el del alero, respecto a la cota de la planta (vacío, el alero en la cota)." : "De la cara superior respecto a la cota de la planta: negativo, más bajo (una terraza, −0,10). Vacío, en la cota. Para dejarlo a ras de otro forjado, «Enrasar con…» en sus propiedades.")}
          {!cimentacion && num("pendiente", "pendiente", "%", "Una cubierta inclinada: tras el contorno, un clic en su lado bajo (el alero) y el forjado sube desde él, en perpendicular, con esta pendiente (35 % sube 0,35 m por metro; 100 % son 45°, lo más). Vacío, horizontal. Cada faldón es un forjado. Lo que queda se cambia en sus propiedades, «Plano inclinado».")}
        </Plegado>
        <Plegado titulo="Dirección y nombre" valor={`${fmt(t.direccion ?? 0, Number.isInteger(t.direccion ?? 0) ? 0 : 1)}° · ${t.nombre ?? "sin nombre"}`} abierto={!!t.nombre}>
          {num("direccion", "dirección", "°", (tipo === "unidireccional" ? "La de las viguetas, desde +X." : tipo === "reticular" ? "La de los nervios, desde +X." : "La del eje 1 de las láminas, desde +X.") + (tipo === "unidireccional" ? " Tras el contorno, un clic en una viga la toma de ella (Intro deja ésta)." : " Si el contorno no va según ella, tras el contorno un clic en una viga la toma de ella (Intro deja ésta)."))}
          <label className="campo">
            <span>
              <Ayuda texto="Lo que se rotula en la planta (por ejemplo «Reticular 25+5/72»). Vacío: el id con el canto+capa/intereje (cm), o «maciza» y el canto. Se cambia luego en Propiedades.">
                <NombreCampo texto="nombre" />
              </Ayuda>
            </span>
            <input className="sel" value={t.nombre ?? ""} placeholder="el id y el tipo" aria-label="nombre del forjado" onChange={(x) => poner({ nombre: x.target.value || undefined })} />
          </label>
        </Plegado>
      </div>
    </div>
  );
}
