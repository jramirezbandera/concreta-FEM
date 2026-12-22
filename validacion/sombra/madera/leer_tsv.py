"""Lo de `leer.py` para los listados en PDF: del .tsv de `leer_pdf.py` (palabras con su x) al mismo JSON.

    .venv/Scripts/python.exe validacion/sombra/madera/leer_tsv.py <NN.tsv> <NN.json>
"""
import json
import re
import sys

sys.stdout.reconfigure(encoding="utf-8")
num = lambda t: float(t) if re.fullmatch(r"-?\d+(\.\d+)?", t) else None
o = dict(nudos={}, barras={}, secciones={}, cargas=[], desp={}, reac={}, esf={})
KEY = [("Referencias:", None), ("Nudos", "nudos"), ("Descripción", "desc"), ("Características mecánicas", "caract"),
       ("Desplazamientos de los nudos, por hipótesis", "desp"), ("Reacciones en los nudos, por hipótesis", "reac"),
       ("Esfuerzos en barras, por hipótesis", "esf")]
E6 = ("N", "Vy", "Vz", "Mt", "My", "Mz")
sec = ""
nid = hip = bar = None
perfil = None
pos = []
for l in open(sys.argv[1], encoding="utf-8"):
    if l[0] == "#" or "....." in l:
        continue
    w = [t.split("|", 1) for t in l.rstrip("\n").split("\t")[1:]]
    x = [int(a) for a, _ in w]
    t = [b for _, b in w]
    s = " ".join(t)
    if re.match(r"\d(\.\d)+\.? [A-ZÁÉÍÓÚ]", s):
        sec = ""
        continue
    for k, v in KEY:
        if s == k:
            sec = v or sec
    if sec == "nudos" and re.fullmatch(r"N\d+", t[0]) and t[-1] == "Empotrado":
        g = t[4:-1]
        assert len(g) in (6, 10), s
        o["nudos"][t[0]] = {"p": [float(a) for a in t[1:4]], "fijo": [a == "X" for a in g[:6]], "dep": g[6] if len(g) == 10 else "-", "u": [num(a) for a in g[7:10]] or [None] * 3}
    elif sec == "desc":
        if t[0] == "Madera":
            o["material"] = t[1]
            t = t[2:]
        # El perfil va en la fila de la barra o, si no cabe, en la de encima
        q = next((a for a in t if re.fullmatch(r"(GL-|S-)?\d+x\d+", a)), None)
        perfil = q or perfil
        if len(t) >= 5 and re.fullmatch(r"N\d+/N\d+", t[0]) and re.fullmatch(r"N\d+/N\d+", t[1]):
            n = [float(a) for a in t[2:] if num(a) is not None]
            assert n[1:3] == [1.0, 1.0], s
            o["barras"][t[0]] = {"pieza": t[1], "perfil": perfil, "L": n[0]}
    elif sec == "caract":
        i = next((k for k, a in enumerate(t) if re.fullmatch(r"(GL-|S-)?\d+x\d+,", a)), None)
        if i is not None:
            o["secciones"][t[i][:-1]] = [float(a) for a in t[-6:]]
    elif sec in ("desp", "reac"):
        if re.fullmatch(r"N\d+", t[0]):
            nid, t = t[0], t[1:]
        if nid and len(t) >= 7 and all(num(a) is not None or a == "-" for a in t[-6:]):
            h = " ".join(t[:-6])
            if "Modo" not in h:
                o[sec].setdefault(nid, {})[h] = [num(a) for a in t[-6:]]
    elif sec == "esf":
        if len(t) >= 4 and t[1] == "m" and all(a == "m" for a in t[1::2]):
            pos = [float(a) for a in t[0::2]]
            continue
        if re.fullmatch(r"N\d+/N\d+", t[0]):
            bar, t = t[0], t[1:]
        i = len(t) - len(pos) - 1
        if i < 0 or t[i] not in E6 or any(num(a) is None for a in t[i + 1:]):
            continue
        if t[i] == "N" and i > 0:
            hip = " ".join(t[:i])
        if "Modo" not in hip:
            e = o["esf"].setdefault(bar, {"x": pos, "h": {}})
            e["x"] = pos
            e["h"].setdefault(hip, {})[t[i]] = [num(a) for a in t[i + 1:]]
json.dump(o, open(sys.argv[2], "w"))
faltan = [(b, h) for b in o["barras"] for h in ("Peso propio", "Q 1", "N 1", "Sismo X (CQC)", "Sismo Y (CQC)") if len(o["esf"].get(b, {"h": {}})["h"].get(h, {})) != 6]
print(sys.argv[1], {k: len(v) for k, v in o.items()}, "faltan", faltan[:5], len(faltan), o["secciones"], "apoyos", sum(any(n["fijo"]) for n in o["nudos"].values()))
