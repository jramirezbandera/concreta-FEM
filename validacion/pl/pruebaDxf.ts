/**
 * Fase PL (`docs/fem3d/planos.md` §2, PL-5): prueba de que un DXF 2018 con láminas se puede escribir
 * entero desde aquí: capas, estilos, el espacio modelo en metros y dos presentaciones con su ventana a
 * escala. No es el escritor de la fase; se revisa con ezdxf (`readfile` y `audit`).
 *
 *   bun validacion/pl/pruebaDxf.ts <salida.dxf>
 */
import { writeFileSync } from "node:fs";
let hn = 0x20; const H = () => (hn++).toString(16).toUpperCase();
const o: string[] = []; const p = (...x: (string | number)[]) => { for (let i = 0; i < x.length; i += 2) o.push(String(x[i]), String(x[i + 1])); };
const laminas = [{ n: "E01", w: 594, h: 420, e: 50, c: [10, 7] }, { n: "E02", w: 594, h: 420, e: 100, c: [10, 7] }];
const h = { vport: H(), ltype: H(), layer: H(), style: H(), view: H(), ucs: H(), appid: H(), dim: H(), br: H(), root: H(), grp: H(), lay: H(), ms: H(), mslay: H() };
const L = laminas.map((l) => ({ ...l, br: H(), lay: H() }));
p(0, "SECTION", 2, "HEADER", 9, "$ACADVER", 1, "AC1032", 9, "$DWGCODEPAGE", 3, "ANSI_1252", 9, "$INSUNITS", 70, 6, 9, "$HANDSEED", 5, "FFFFF", 0, "ENDSEC");
p(0, "SECTION", 2, "CLASSES", 0, "ENDSEC", 0, "SECTION", 2, "TABLES");
const tabla = (n: string, hh: string, f: () => void, k = 0) => { p(0, "TABLE", 2, n, 5, hh, 330, 0, 100, "AcDbSymbolTable", 70, k); if (n === "DIMSTYLE") p(100, "AcDbDimStyleTable", 71, 0); f(); p(0, "ENDTAB"); };
const reg = (t: string, hh: string, d: string, s: string, n: string) => p(0, t, t === "DIMSTYLE" ? 105 : 5, hh, 330, d, 100, "AcDbSymbolTableRecord", 100, s, 2, n, 70, 0);
tabla("VPORT", h.vport, () => { reg("VPORT", H(), h.vport, "AcDbViewportTableRecord", "*Active"); p(10, 0, 20, 0, 11, 1, 21, 1, 12, 10, 22, 7, 40, 20, 41, 1.6); });
tabla("LTYPE", h.ltype, () => { for (const [n, d] of [["ByBlock", []], ["ByLayer", []], ["Continuous", []], ["EJE", [0.6, -0.1, 0.1, -0.1]]] as [string, number[]][]) { reg("LTYPE", H(), h.ltype, "AcDbLinetypeTableRecord", n); p(3, n, 72, 65, 73, d.length, 40, d.reduce((a, b) => a + Math.abs(b), 0)); for (const x of d) p(49, x, 74, 0); } });
tabla("LAYER", h.layer, () => { for (const [n, c, lt, lw] of [["0", 7, "Continuous", -3], ["EST-EJES", 1, "EJE", 13], ["EST-PILARES", 3, "Continuous", 35], ["EST-TEXTO", 7, "Continuous", 13]] as const) { reg("LAYER", H(), h.layer, "AcDbLayerTableRecord", n); p(62, c, 6, lt, 370, lw); } });
tabla("STYLE", h.style, () => { for (const [n, f] of [["Standard", "arial.ttf"], ["EST", "Inter-Regular.ttf"]] as const) { reg("STYLE", H(), h.style, "AcDbTextStyleTableRecord", n); p(40, 0, 41, 1, 50, 0, 71, 0, 42, 2.5, 3, f, 4, ""); } });
tabla("VIEW", h.view, () => {}); tabla("UCS", h.ucs, () => {});
tabla("APPID", h.appid, () => reg("APPID", H(), h.appid, "AcDbRegAppTableRecord", "ACAD"));
tabla("DIMSTYLE", h.dim, () => reg("DIMSTYLE", H(), h.dim, "AcDbDimStyleTableRecord", "Standard"));
const brs = [["*Model_Space", h.ms, h.mslay], ...L.map((l, i) => [i ? `*Paper_Space${i - 1}` : "*Paper_Space", l.br, l.lay])] as string[][];
tabla("BLOCK_RECORD", h.br, () => { for (const [n, b, l] of brs) p(0, "BLOCK_RECORD", 5, b!, 330, h.br, 100, "AcDbSymbolTableRecord", 100, "AcDbBlockTableRecord", 2, n!, 340, l!, 70, 0, 280, 1, 281, 0); });
p(0, "ENDSEC", 0, "SECTION", 2, "BLOCKS");
const ent = (t: string, d: string, capa: string, s: string, papel = false) => { p(0, t, 5, H(), 330, d, 100, "AcDbEntity"); if (papel) p(67, 1); p(8, capa, 100, s); };
const linea = (d: string, c: string, a: number, b: number, x: number, y: number, pa = false) => { ent("LINE", d, c, "AcDbLine", pa); p(10, a, 20, b, 30, 0, 11, x, 21, y, 31, 0); };
const texto = (d: string, c: string, x: number, y: number, al: number, t: string, pa = false) => { ent("TEXT", d, c, "AcDbText", pa); p(10, x, 20, y, 30, 0, 40, al, 1, t, 7, "EST", 100, "AcDbText"); };
const papel = (l: (typeof L)[number]) => {
  const vp = (id: number, cx: number, cy: number, w: number, hh: number, vx: number, vy: number, vh: number) => { ent("VIEWPORT", l.br, "0", "AcDbViewport", true); p(10, cx, 20, cy, 30, 0, 40, w, 41, hh, 68, id, 69, id, 12, vx, 22, vy, 13, 0, 23, 0, 14, 10, 24, 10, 15, 10, 25, 10, 16, 0, 26, 0, 36, 1, 17, 0, 27, 0, 37, 0, 42, 50, 43, 0, 44, 0, 45, vh, 50, 0, 51, 0, 72, 1000, 90, id === 1 ? 32800 : 32864, 1, "", 281, 0, 71, 1, 74, 0, 110, 0, 120, 0, 130, 0, 111, 1, 121, 0, 131, 0, 112, 0, 122, 1, 132, 0, 79, 0, 146, 0, 170, 0); };
  vp(1, l.w / 2, l.h / 2, l.w, l.h, l.w / 2, l.h / 2, l.h);
  // Ventana: mm de papel; altura de vista en m = alto_mm · escala / 1000
  vp(2, l.w / 2, l.h / 2 + 40, l.w - 40, l.h - 110, l.c[0]!, l.c[1]!, ((l.h - 110) * l.e) / 1000);
  for (const [a, b, c, d] of [[15, 10, l.w - 10, 10], [l.w - 10, 10, l.w - 10, l.h - 10], [l.w - 10, l.h - 10, 15, l.h - 10], [15, l.h - 10, 15, 10]]) linea(l.br, "0", a!, b!, c!, d!, true);
  texto(l.br, "EST-TEXTO", l.w - 180, 30, 5, `Planta primera · Armadura superior, 3Ø16 γs ≤ 1,15 · E 1:${l.e}`, true);
};
brs.forEach(([n, b], i) => { p(0, "BLOCK", 5, H(), 330, b!, 100, "AcDbEntity"); if (i) p(67, 1); p(8, 0, 100, "AcDbBlockBegin", 2, n!, 70, 0, 10, 0, 20, 0, 30, 0, 3, n!, 1, ""); if (i > 1) papel(L[i - 1]!); p(0, "ENDBLK", 5, H(), 330, b!, 100, "AcDbEntity"); if (i) p(67, 1); p(8, 0, 100, "AcDbBlockEnd"); });
p(0, "ENDSEC", 0, "SECTION", 2, "ENTITIES");
for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) { const [x, y] = [i * 5, j * 4.5]; ent("LWPOLYLINE", h.ms, "EST-PILARES", "AcDbPolyline"); p(90, 4, 70, 1); for (const [a, b] of [[-.15, -.15], [.15, -.15], [.15, .15], [-.15, .15]]) p(10, x + a!, 20, y + b!); texto(h.ms, "EST-TEXTO", x + 0.2, y + 0.2, 0.125, `P${i * 4 + j + 1} 30×30`); }
for (let i = 0; i < 5; i++) linea(h.ms, "EST-EJES", i * 5, -1, i * 5, 15);
papel(L[0]!);
p(0, "ENDSEC", 0, "SECTION", 2, "OBJECTS");
p(0, "DICTIONARY", 5, h.root, 330, 0, 100, "AcDbDictionary", 281, 1, 3, "ACAD_GROUP", 350, h.grp, 3, "ACAD_LAYOUT", 350, h.lay, 0, "DICTIONARY", 5, h.grp, 330, h.root, 100, "AcDbDictionary", 281, 1);
p(0, "DICTIONARY", 5, h.lay, 330, h.root, 100, "AcDbDictionary", 281, 1, 3, "Model", 350, h.mslay); for (const l of L) p(3, l.n, 350, l.lay);
const lay = (n: string, hh: string, b: string, i: number, w: number, al: number) => p(0, "LAYOUT", 5, hh, 330, h.lay, 100, "AcDbPlotSettings", 1, "", 2, "none_device", 4, `Lamina_(${w}.00_x_${al}.00_MM)`, 6, "", 40, 0, 41, 0, 42, 0, 43, 0, 44, w, 45, al, 46, 0, 47, 0, 48, 0, 49, 0, 140, 0, 141, 0, 142, 1, 143, 1, 70, i ? 688 : 1024, 72, 1, 73, 0, 74, 5, 7, "ESTUDIO.ctb", 75, 16, 147, 1, 148, 0, 149, 0, 100, "AcDbLayout", 1, n, 70, 1, 71, i, 10, 0, 20, 0, 11, w, 21, al, 12, 0, 22, 0, 32, 0, 14, 0, 24, 0, 34, 0, 15, w, 25, al, 35, 0, 146, 0, 13, 0, 23, 0, 33, 0, 16, 1, 26, 0, 36, 0, 17, 0, 27, 1, 37, 0, 76, 0, 330, b);
lay("Model", h.mslay, h.ms, 0, 420, 297); L.forEach((l, i) => lay(l.n, l.lay, l.br, i + 1, l.w, l.h));
p(0, "ENDSEC", 0, "EOF");
writeFileSync(process.argv[2]!, o.join("\r\n") + "\r\n");
