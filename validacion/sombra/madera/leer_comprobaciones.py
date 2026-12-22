"""«Comprobaciones E.L.U. (Resumido)» de un listado de CYPE 3D a JSON: por barra, el aprovechamiento (%) de
cada comprobación (null, no procede) y el que manda. Lee el .txt en UTF-8 o el .tsv de `leer_pdf.py`.

    .venv/Scripts/python.exe validacion/sombra/madera/leer_comprobaciones.py <listado> <NN-comp.json>
"""
import json
import re
import sys

sys.stdout.reconfigure(encoding="utf-8")
COL = ["Nt", "Nc", "My", "Mz", "Vy", "Vz", "Mx", "MyMz", "NtM", "NcM", "MV", "total"]
LIM = [97, 136, 176, 218, 256, 286, 326, 351, 394, 435, 476, 511, 999]  # donde empieza cada columna en el PDF
txt = [l.rstrip("\r\n") for l in open(sys.argv[1], encoding="utf-8")]
ini = max(i for i, l in enumerate(txt) if "(Resumido)" in l and "..." not in l)
o = {}


def valor(s, eta):
    m = re.search(eta + r"\s*([=<])\s*([\d.]+)", s)
    return float(m[2]) if m else None


if sys.argv[1].endswith(".tsv"):
    filas = []
    pag = 0
    for l in txt[ini:]:
        if l[0] == "#":
            pag += 1
            continue
        y, *w = l.split("\t")
        filas.append((pag * 1000 + int(y), [(int(a), b) for a, b in (t.split("|", 1) for t in w)]))
        if any("Sismo" == b for _, b in filas[-1][1]) and filas[-1][1][0][1] == "2.2.3.":
            break
    for y, w in filas:
        if re.fullmatch(r"N\d+/N\d+", w[0][1]) and w[0][0] < 90:
            t = sorted((yy, x, b) for yy, ww in filas if abs(yy - y) <= 7 for x, b in ww)
            o[w[0][1]] = {c: valor(" ".join(b for _, x, b in t if LIM[k] <= x < LIM[k + 1]), "η") for k, c in enumerate(COL)}
else:
    prev = None
    for l in txt[ini:]:
        c = [a.strip() for a in l.strip().strip("|").split("|")]
        if len(c) != 13:
            continue
        if re.fullmatch(r"N\d+/N\d+", c[0]):
            prev = c
        elif prev and not c[0]:
            o[prev[0]] = {k: valor(prev[i + 1] + " " + c[i + 1], "h") for i, k in enumerate(COL)}
            prev = None
json.dump(o, open(sys.argv[2], "w"))
print(len(o), "barras; no cumplen", sum(1 for v in o.values() if (v["total"] or 0) > 100), "mayor", max(o.items(), key=lambda t: t[1]["total"] or 0), "sin total", [b for b, v in o.items() if v["total"] is None][:5])
