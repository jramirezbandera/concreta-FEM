"""
Los listados de texto de CYPECAD 2027 de los modelos 01, 02 y 03 del encargo (`docs/fem3d/sombra-encargo.md`),
de `ejemplos/sombra cypecad/entregas/<01A…03>/*.txt` (UTF-16, fuera de git) a `.datos/cype-<variante>.json`:

- `hipotesis`: esfuerzos de cada tramo de pilar por hipótesis (base y cabeza: N, Mx, My, Qx, Qy, T en
  ejes locales), también los de cada modo del sismo; `sumatorio`, los de cada planta por hipótesis;
- `armado`: el de cada tramo de pilar, con su aprovechamiento;
- `sismo`: modos (T, Mx, My en tanto por uno) y cortantes por planta (Qx, Fx, Qy, Fy) por hipótesis;
- `estabilidad`: momento de vuelco, M_Pδ por caso gravitatorio y relación máxima de mayoración;
- `vigas`: por planta y tramo, lo que da el listado de armado (Mmín, Mmáx, Vmín, Vmáx, Tmín, Tmáx por
  tercios, área necesaria y real, y flechas), en persistentes y en sísmicas;
- `punzonamiento`: por planta y pilar, cada tensión con su límite;
- `nudos`: desplazamiento de cada nudo de losa por hipótesis (01A y 03);
- `zapatas`: lados, canto y armado.

  .venv/Scripts/python.exe -I validacion/sombra/encargo/leer_entrega.py
"""
import glob, json, os, re, sys

sys.stdout.reconfigure(encoding="utf-8")
AQUI = os.path.dirname(os.path.abspath(__file__))
ENT = os.path.join(AQUI, "..", "..", "..", "ejemplos", "sombra cypecad", "entregas")
NUM = r"-?\d+(?:\.\d+)?"


def leer(v, nombre):
    r = [f for f in glob.glob(os.path.join(ENT, v, "*.txt")) if os.path.basename(f).startswith(nombre)]
    if not r:
        return None
    return open(r[0], encoding="utf-16").read().replace("\r", "").split("\n")


def celdas(l):
    l = l.strip()
    return [c.strip() for c in l.strip("|").split("|")] if l.startswith("|") else None


def num(t):
    return float(t) if re.fullmatch(NUM, t) else None


def pilares(ls):
    hip, suma, arm = {}, {}, {}
    sec = ""
    pid = planta = None
    for l in ls:
        if "....." in l:
            continue
        m = re.match(r"\s?(\d(?:\.\d)?)\.? [A-ZÁÉÍÓÚ]", l)
        if m and not l.strip().startswith("|"):
            sec = m.group(1)
            pid = planta = None
        c = celdas(l)
        if not c:
            continue
        if sec == "3" and len(c) == 17:
            if re.fullmatch(r"P\d+", c[0]):
                pid = c[0]
            if c[1] and c[1] != "Planta" and pid:
                planta = c[1]
            vs = [num(x) for x in c[5:]]
            if pid and planta and c[4] and all(v is not None for v in vs):
                hip.setdefault(pid, {}).setdefault(planta, {})[c[4]] = {"base": vs[:6], "cabeza": vs[6:]}
        if sec == "7.1" and len(c) == 9:
            if c[0] and num(c[1]) is not None:
                planta = c[0]
            vs = [num(x) for x in c[3:]]
            if planta and c[2] and all(v is not None for v in vs):
                suma.setdefault(planta, {})[c[2]] = vs
        if sec == "2.1" and len(c) == 12:
            if re.fullmatch(r"P\d+", c[0]):
                pid = c[0]
            if pid and num(c[10]) is not None:
                arm.setdefault(pid, {})[c[1]] = {"dim": c[2], "barras": [x for x in c[4:7] if x not in ("", "-")], "cuantia": num(c[7]), "estribos": c[8], "s": num(c[9]), "aprov": num(c[10]), "estado": c[11]}
    return hip, suma, arm


def sismo(ls):
    modos, cort = [], {}
    h = None
    for l in ls:
        m = re.search(r"\|Modo (\d+) *\|", l)
        c = celdas(l)
        if m and c and len(c) >= 7 and "%" in l:
            pc = [float(x[:-1].strip()) / 100 for x in c if x.endswith("%")]
            modos.append({"T": float(c[1]), "Mx": pc[0], "My": pc[1]})
        m = re.match(r"\s*Hipótesis sísmica: Sismo ([XY])1", l)
        if m:
            h = m.group(1)
        if h and c and len(c) == 5 and all(num(x) is not None for x in c[1:]):
            cort.setdefault(h, {})[c[0]] = dict(zip(["Qx", "Fx", "Qy", "Fy"], map(float, c[1:])))
    return {"modos": modos, "cortantes": cort}


def estabilidad(ls):
    o = {"vuelco": {}, "pdelta": {}, "FA": {}, "relacion": {}}
    donde = None
    for l in ls:
        for k, t in (("vuelco", "El momento de vuelco"), ("pdelta", "El momento por efecto P-delta"), ("FA", "siguientes factores de amplif"), ("relacion", "Las relaciones máximas")):
            if t in l:
                donde = k
        c = celdas(l)
        if donde and c and re.match(r"Viento|Modo", c[0]) and all(num(x) is not None for x in c[1:]):
            vs = [float(x) for x in c[1:]]
            o[donde][c[0]] = vs[0] if len(vs) == 1 else vs
    return o


def vigas(ls):
    o = {}
    planta = None
    tramos = []
    sit = "persistentes"
    fila = None
    for l in ls:
        if "....." in l:
            continue
        m = re.match(r"\s?\d\. ([A-ZÁÉÍÓÚ].*?) *$", l)
        if m:
            planta = m.group(1).strip().capitalize()
        if not planta:
            continue
        if "Tramo:" in l:
            tramos = re.findall(r"Tramo: (P\d+-P\d+)", l)
            sit = "persistentes"
            for t in tramos:
                o.setdefault(planta, {})[t] = {"persistentes": {}, "sismicas": {}}
        if "persistentes" in l:
            sit = "persistentes"
        c = celdas(l)
        if not c or not tramos:
            continue
        n = 3 * len(tramos)
        txt = " ".join(c[: max(0, len(c) - n)])
        m = re.search(r"(Momento|Cortante|Torsor) (mín|máx)\.", txt)
        if m and len(c) >= n:
            k = {"Momento": "M", "Cortante": "V", "Torsor": "T"}[m.group(1)] + m.group(2)
            d = o[planta][tramos[0]][sit]
            if k in d:  # la segunda vez es la situación sísmica
                sit = "sismicas"
            for i, t in enumerate(tramos):
                o[planta][t][sit][k] = [num(x) for x in c[-n:][3 * i : 3 * i + 3]]
        m = re.search(r"Área (Sup|Inf|Transv)", txt)
        if m:
            fila = m.group(1)
        if fila and len(c) >= n and re.search(r"Real|Nec\.", txt):
            k = fila + ("Real" if "Real" in txt else "Nec")
            for i, t in enumerate(tramos):
                o[planta][t][k] = [num(x) for x in c[-n:][3 * i : 3 * i + 3]]
        for k, p in (("activa", "F. Activa"), ("infinito", "F. A plazo infinito")):
            if p in txt or p in c[0]:
                vs = [re.match(rf"({NUM}) mm", x) for x in c[-len(tramos) :]]
                for t, v in zip(tramos, vs):
                    o[planta][t][k] = float(v.group(1)) if v else None
    return o


def punzonamiento(ls):
    o = {}
    planta = pid = None
    zona = ""
    ult = None
    for l in ls:
        if "....." in l:
            continue
        m = re.match(r"\s?\d\.\d\. (.+?) *$", l)
        if m:
            planta = m.group(1)
        m = re.match(r"\s?\d\.\d\.\d+\. (P\d+)", l)
        if m:
            pid = m.group(1)
        c = celdas(l)
        if not c or len(c) != 4 or not pid:
            continue
        if "Zona" in c[1]:
            zona = ""
        zona = (zona + " " + c[1]).strip()
        m = re.match(rf"({NUM}) MPa", c[2])
        if m:
            ult = {"v": float(m.group(1))}
            o.setdefault(planta, {}).setdefault(pid, []).append(ult)
        m = re.match(rf"£ ({NUM})", c[2])
        if m and ult is not None:
            ult["lim"] = float(m.group(1))
        if ult is not None:
            ult["zona"] = zona
            if c[3]:
                ult["estado"] = c[3]
    return o


def nudos(ls):
    o = {}
    planta = None
    n = None
    for l in ls:
        m = re.fullmatch(r"\s+(Planta baja|Planta \d|Cubierta) *", l)
        if m:
            planta = m.group(1)
        c = re.match(rf"\s*\|(?:\s+({NUM})\s+({NUM})|\s*)\|\s*(\d+)\s*\|\s*({NUM})\|\s*({NUM})\|\s*({NUM})\|", l)
        if c and planta:
            if c.group(1):
                n = {"x": float(c.group(1)), "y": float(c.group(2)), "uz": {}}
                o.setdefault(planta, []).append(n)
            n["uz"][c.group(3)] = float(c.group(4))
    return o


def zapatas(ls):
    o = {}
    pid = None
    for l in ls:
        c = celdas(l)
        if not c or len(c) < 2:
            continue
        if re.fullmatch(r"P\d+", c[0]) and "Zapata" in c[1]:
            pid = c[0]
            o.setdefault(pid, {})
        elif c[0]:
            pid = None
        if not pid:
            continue
        for k, p in (("B", "Ancho zapata X"), ("L", "Ancho zapata Y"), ("h", "Canto")):
            m = re.match(rf"{p}: ({NUM}) cm", c[1])
            if m:
                o[pid][k] = float(m.group(1)) / 100
        if len(c) > 2 and re.match(r"(X|Y|Sup|Inf)", c[2]):
            o[pid].setdefault("arm", []).append(c[2])
    return {k: v for k, v in o.items() if v}


os.makedirs(os.path.join(AQUI, ".datos"), exist_ok=True)
for v in ["01A", "01B", "01C", "02A", "02B", "03"]:
    d = {}
    ls = leer(v, "Esfuerzos y armados")
    if ls:
        d["hipotesis"], d["sumatorio"], d["armado"] = pilares(ls)
    for k, nombre, f in (("sismo", "Justificación de la acción sísmica", sismo), ("estabilidad", "Análisis de la estabilidad", estabilidad), ("vigas", "Listado de armado de vigas", vigas), ("punzonamiento", "Punzonamiento", punzonamiento), ("nudos", "Desplazamientos en nudos", nudos), ("zapatas", "Listado de cimentación", zapatas)):
        ls = leer(v, nombre)
        if ls:
            d[k] = f(ls)
    json.dump(d, open(os.path.join(AQUI, ".datos", f"cype-{v}.json"), "w", encoding="utf-8", newline="\n"), ensure_ascii=False)
    print(v, {k: (len(x.get("modos", x)) if isinstance(x, dict) else len(x)) for k, x in d.items()})
