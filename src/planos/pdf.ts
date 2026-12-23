/**
 * Fase PL (`docs/fem3d/planos.md` §3): las láminas, a PDF. Una página por lámina, a su tamaño, con todo
 * vectorial: los textos se buscan y se copian, y cada capa se apaga en el visor.
 *
 * Escritor propio: un PDF de líneas y textos son unos pocos objetos, y así el mismo plano da siempre los
 * mismos bytes (sin fecha ni identificador al azar). La letra (Arimo) va dentro, con sus glifos por su
 * número (`fuentes/arimo.ts`). Todo se escribe en mm, con una escala al principio de cada página.
 */
import { zlibSync } from "fflate";
import { cuerpo, defCapa, enPapel, TRAZOS, type Capa, type GrupoPapel, type Lamina, type PrimitivaPapel, type Vec2 } from "./dibujo.ts";
import { negrita, regular, type Fuente } from "./fuentes/arimo.ts";

const n = (x: number) => {
  const t = x.toFixed(3).replace(/\.?0+$/, "");
  return t === "-0" ? "0" : t;
};
const PT = 72 / 25.4;
const hex4 = (x: number) => x.toString(16).toUpperCase().padStart(4, "0");
/** Una cadena de PDF en UTF-16 (títulos y nombres de capa). */
const cadena = (t: string) => `<FEFF${[...Array(t.length).keys()].map((i) => hex4(t.charCodeAt(i))).join("")}>`;
const bytesDe = (t: string) => Uint8Array.from(t, (c) => c.charCodeAt(0) & 255);
const deBase64 = (b: string) => bytesDe(atob(b));

/** El contenido de una página; `marca` da el nombre de cada capa en sus recursos. */
function contenido(l: Lamina, marca: (c: Capa) => string): string {
  const o: string[] = [`${PT.toFixed(8)} 0 0 ${PT.toFixed(8)} 0 0 cm 1 J 1 j`];
  const camino = (ps: readonly Vec2[], cerrada: boolean) => `${ps.map((p, i) => `${n(p[0])} ${n(p[1])} ${i ? "l" : "m"}`).join(" ")}${cerrada ? " h" : ""}`;
  // Un círculo, con cuatro curvas de Bézier
  const K = 0.5522847498;
  const circulo = ([x, y]: Vec2, r: number) =>
    `${n(x + r)} ${n(y)} m ${[[1, K, K, 1, 0, 1], [-K, 1, -1, K, -1, 0], [-1, -K, -K, -1, 0, -1], [K, -1, 1, -K, 1, 0]].map((c) => `${c.map((v, i) => n((i % 2 ? y : x) + v * r)).join(" ")} c`).join(" ")} h`;
  const texto = (p: Extract<PrimitivaPapel, { tipo: "texto" }>) => {
    const f = p.negrita ? negrita : regular;
    const em = cuerpo(p.h);
    let w = 0;
    let g = "";
    for (const c of p.texto) {
      const [glifo, ancho] = f.glifos[String(c.codePointAt(0))] ?? f.glifos["63"]!;
      w += ancho;
      g += hex4(glifo);
    }
    w = (w / 1000) * em;
    const a = ((p.giro ?? 0) * Math.PI) / 180;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const dx = p.anclaH === "centro" ? -w / 2 : p.anclaH === "derecha" ? -w : 0;
    const dy = p.anclaV === "medio" ? -p.h / 2 : p.anclaV === "arriba" ? -p.h : 0;
    return `/${p.negrita ? "F2" : "F1"} ${n(em)} Tf ${c.toFixed(6)} ${s.toFixed(6)} ${(-s).toFixed(6)} ${c.toFixed(6)} ${n(p.p[0] + dx * c - dy * s)} ${n(p.p[1] + dx * s + dy * c)} Tm <${g}> Tj`;
  };
  const grupo = (g: GrupoPapel) => {
    if (g.recorte) o.push(`q ${g.recorte.map(n).join(" ")} re W n`);
    // Como en `svg.ts`: rellenos, líneas y textos, cada cosa por capas
    for (const que of ["relleno", "linea", "texto"] as const) {
      const porCapa = new Map<Capa, PrimitivaPapel[]>();
      for (const p of g.primitivas) if ((p.tipo === "circulo" ? "linea" : p.tipo) === que) porCapa.get(p.capa)?.push(p) ?? porCapa.set(p.capa, [p]);
      for (const [capa, ps] of porCapa) {
        const d = defCapa(capa);
        const gris = n(d.gris ?? 0);
        o.push(`/OC /${marca(capa)} BDC`);
        if (que === "texto") o.push(`${gris} g BT`, ...ps.map((p) => texto(p as Extract<PrimitivaPapel, { tipo: "texto" }>)), "ET");
        else if (que === "relleno") o.push(`${gris} g`, ...ps.map((p) => `${(p as Extract<PrimitivaPapel, { tipo: "relleno" }>).anillos.map((a) => camino(a, true)).join(" ")} f*`));
        else {
          o.push(`${gris} G ${n(d.pluma)} w [${d.linea ? TRAZOS[d.linea].join(" ") : ""}] 0 d`);
          for (const p of ps) o.push(`${p.tipo === "circulo" ? circulo(p.c, p.r) : camino((p as Extract<PrimitivaPapel, { tipo: "linea" }>).puntos, !!(p as { cerrada?: boolean }).cerrada)} S`);
        }
        o.push("EMC");
      }
    }
    if (g.recorte) o.push("Q");
  };
  for (const g of enPapel(l)) grupo(g);
  return o.join("\n");
}

/** Las láminas en un PDF, en su orden. `ttf`: las fuentes (`fuentes/arimoTtf.ts`), que carga quien llama. */
export function pdfLaminas(laminas: readonly Lamina[], ttf: { regularTtf: string; negritaTtf: string }, titulo = ""): Uint8Array {
  const objetos: Uint8Array[] = [];
  const nuevo = () => objetos.push(new Uint8Array()) as number;
  const pon = (id: number, t: string) => void (objetos[id - 1] = bytesDe(t));
  const flujo = (id: number, datos: Uint8Array, extra = "") => {
    const z = zlibSync(datos, { level: 6 });
    objetos[id - 1] = unir([bytesDe(`<< /Length ${z.length} /Filter /FlateDecode${extra} >>\nstream\n`), z, bytesDe("\nendstream")]);
  };
  const [catalogo, paginas] = [nuevo(), nuevo()];

  // Las fuentes
  const fuente = (f: Fuente, b64: string): number => {
    const [tipo0, cid, desc, fichero, unicode] = [nuevo(), nuevo(), nuevo(), nuevo(), nuevo()];
    const datos = deBase64(b64);
    flujo(fichero, datos, ` /Length1 ${datos.length}`);
    const gs = Object.entries(f.glifos).map(([c, [g, w]]) => ({ c: Number(c), g, w })).sort((a, b) => a.g - b.g);
    pon(desc, `<< /Type /FontDescriptor /FontName /${f.nombre} /Flags 32 /FontBBox [${f.caja.join(" ")}] /ItalicAngle 0 /Ascent ${f.ascenso} /Descent ${f.descenso} /CapHeight ${f.mayuscula} /StemV 80 /FontFile2 ${fichero} 0 R >>`);
    pon(cid, `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${f.nombre} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${desc} 0 R /CIDToGIDMap /Identity /W [${gs.map((x) => `${x.g} [${x.w}]`).join(" ")}] >>`);
    // De glifo a carácter, para buscar y copiar (de a 100, el tope de la norma)
    const trozos: string[] = [];
    const vistos = new Set<number>();
    const unicos = gs.filter((x) => !vistos.has(x.g) && vistos.add(x.g));
    for (let i = 0; i < unicos.length; i += 100) {
      const t = unicos.slice(i, i + 100);
      trozos.push(`${t.length} beginbfchar\n${t.map((x) => `<${hex4(x.g)}> <${hex4(x.c)}>`).join("\n")}\nendbfchar`);
    }
    flujo(unicode, bytesDe(`/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${trozos.join("\n")}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`));
    pon(tipo0, `<< /Type /Font /Subtype /Type0 /BaseFont /${f.nombre} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${unicode} 0 R >>`);
    return tipo0;
  };
  const f1 = fuente(regular, ttf.regularTtf);
  const f2 = fuente(negrita, ttf.negritaTtf);

  // Las capas: un grupo de contenido opcional por cada una que se usa
  const capas = new Map<Capa, number>();
  const marca = (c: Capa) => {
    if (!capas.has(c)) capas.set(c, nuevo());
    return `C${capas.get(c)}`;
  };
  const hojas = laminas.map((l) => {
    const [pagina, cuerpoId] = [nuevo(), nuevo()];
    flujo(cuerpoId, bytesDe(contenido(l, marca)));
    return { l, pagina, cuerpoId };
  });
  for (const [c, id] of capas) pon(id, `<< /Type /OCG /Name ${cadena(defCapa(c).nombre)} >>`);
  const oc = [...capas.values()].map((id) => `${id} 0 R`).join(" ");
  const recursos = `<< /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> /Properties << ${[...capas.values()].map((id) => `/C${id} ${id} 0 R`).join(" ")} >> >>`;
  for (const h of hojas) pon(h.pagina, `<< /Type /Page /Parent ${paginas} 0 R /MediaBox [0 0 ${n(h.l.ancho * PT)} ${n(h.l.alto * PT)}] /Resources ${recursos} /Contents ${h.cuerpoId} 0 R >>`);
  pon(paginas, `<< /Type /Pages /Count ${hojas.length} /Kids [${hojas.map((h) => `${h.pagina} 0 R`).join(" ")}] >>`);

  // El índice del visor: una entrada por lámina
  const indice = nuevo();
  const entradas = hojas.map(() => nuevo());
  hojas.forEach((h, i) =>
    pon(entradas[i]!, `<< /Title ${cadena(`${h.l.numero} ${h.l.titulo}`)} /Parent ${indice} 0 R /Dest [${h.pagina} 0 R /Fit]${i ? ` /Prev ${entradas[i - 1]} 0 R` : ""}${i + 1 < hojas.length ? ` /Next ${entradas[i + 1]} 0 R` : ""} >>`),
  );
  pon(indice, `<< /Type /Outlines /Count ${hojas.length}${hojas.length ? ` /First ${entradas[0]} 0 R /Last ${entradas[entradas.length - 1]} 0 R` : ""} >>`);
  pon(catalogo, `<< /Type /Catalog /Pages ${paginas} 0 R /Outlines ${indice} 0 R /OCProperties << /OCGs [${oc}] /D << /Order [${oc}] /ON [${oc}] >> >> >>`);
  const info = nuevo();
  pon(info, `<< /Title ${cadena(titulo)} >>`);

  const partes: Uint8Array[] = [unir([bytesDe("%PDF-1.7\n%"), new Uint8Array([0xe2, 0xe3, 0xcf, 0xd3, 10])])];
  let pos = partes[0]!.length;
  const donde: number[] = [];
  objetos.forEach((b, i) => {
    donde.push(pos);
    const x = unir([bytesDe(`${i + 1} 0 obj\n`), b, bytesDe("\nendobj\n")]);
    partes.push(x);
    pos += x.length;
  });
  partes.push(bytesDe(`xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${donde.map((d) => `${String(d).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objetos.length + 1} /Root ${catalogo} 0 R /Info ${info} 0 R >>\nstartxref\n${pos}\n%%EOF\n`));
  return unir(partes);
}

function unir(ps: readonly Uint8Array[]): Uint8Array {
  const r = new Uint8Array(ps.reduce((s, p) => s + p.length, 0));
  let i = 0;
  for (const p of ps) {
    r.set(p, i);
    i += p.length;
  }
  return r;
}
