"""Genera `src/planos/fuentes/arimo.ts`: la letra de los planos en PDF (fase PL, docs/fem3d/planos.md).

    .venv/Scripts/python.exe scripts/fuente-planos.py <carpeta con Arimo[wght].ttf>

Arimo (SIL OFL 1.1) tiene las anchuras de Arial, que es la letra que se escribe en el DXF: así un texto
ocupa lo mismo en el PDF, en la pantalla y en el CAD. Se queda en dos pesos (400 y 700) y en los
caracteres de un plano, como hace Concreta (`scripts/subset-pdf-font.py`, de donde sale el repertorio).
Junto a cada fuente van su tabla de carácter a glifo y sus anchuras, para que el escritor de PDF y la
colocación de los rótulos no tengan que leer el TTF.
"""
import base64, io, json, os, sys

os.environ.setdefault("SOURCE_DATE_EPOCH", "1788566400")
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

REPERTORIO = set(range(0x20, 0x7F)) | set(range(0xA0, 0x100)) | set(range(0x391, 0x3CA)) | set(range(0x2080, 0x208A))
REPERTORIO |= {0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2026, 0x2032, 0x2033, 0x2190, 0x2191, 0x2192, 0x2193, 0x2194}
REPERTORIO |= {0x2205, 0x2211, 0x2212, 0x221A, 0x2248, 0x2260, 0x2264, 0x2265, 0x25A0, 0x25A1, 0x25B2, 0x25BC, 0x25CB, 0x25CF}

raiz = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
partes = []
for nombre, peso in (("regular", 400), ("negrita", 700)):
    f = instantiateVariableFont(TTFont(os.path.join(sys.argv[1], "Arimo[wght].ttf")), {"wght": peso})
    o = Options()
    o.layout_features = []
    o.hinting = False
    o.notdef_outline = True
    s = Subsetter(o)
    s.populate(unicodes=REPERTORIO)
    s.subset(f)
    for t in ("STAT", "GDEF", "GPOS", "GSUB", "meta"):
        if t in f:
            del f[t]
    b = io.BytesIO()
    f.save(b)
    f = TTFont(io.BytesIO(b.getvalue()))
    em = f["head"].unitsPerEm
    cmap = f.getBestCmap()
    glifos = {str(c): [f.getGlyphID(g), round(f["hmtx"][g][0] * 1000 / em)] for c, g in sorted(cmap.items())}
    h, os2 = f["head"], f["OS/2"]
    k = lambda x: round(x * 1000 / em)
    partes.append((nombre, {"nombre": f"Arimo-{'Regular' if peso == 400 else 'Bold'}", "caja": [k(h.xMin), k(h.yMin), k(h.xMax), k(h.yMax)], "ascenso": k(f["hhea"].ascent), "descenso": k(f["hhea"].descent), "mayuscula": k(os2.sCapHeight), "glifos": glifos}, base64.b64encode(b.getvalue()).decode()))
    print(nombre, len(b.getvalue()), "bytes", len(glifos), "caracteres")

with open(os.path.join(raiz, "src", "planos", "fuentes", "arimo.ts"), "w", encoding="utf8", newline="\n") as w:
    w.write("""// GENERADO por scripts/fuente-planos.py: no se edita a mano.
// Arimo (Google Fonts), dos pesos y un subconjunto de sus caracteres. Copyright 2026 The Arimo Project
// Authors (https://github.com/googlefonts/arimo), SIL Open Font License 1.1 (Arimo-OFL.txt).
// `glifos`: por código de carácter, [glifo, anchura en milésimas de em].
export interface Fuente {
  nombre: string;
  caja: [number, number, number, number];
  ascenso: number;
  descenso: number;
  mayuscula: number;
  glifos: Record<string, [number, number]>;
}
""")
    for n, m, _ in partes:
        w.write(f"export const {n}: Fuente = {json.dumps(m, separators=(',', ':'))};\n")
with open(os.path.join(raiz, "src", "planos", "fuentes", "arimoTtf.ts"), "w", encoding="utf8", newline="\n") as w:
    w.write("// GENERADO por scripts/fuente-planos.py: los TTF de `arimo.ts` en base64 (sólo los carga el escritor de PDF).\n")
    for n, _, b in partes:
        w.write(f"export const {n}Ttf =\n  \"{b}\";\n")
