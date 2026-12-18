"""Lo que se dibuja de cada modelo del encargo (figuras del documento y plantillas DXF), en metros, leído
de los `proyecto.json` que escribe `modelos.ts`: lo dibujado es lo que calcula el motor."""
import json, math, os

AQUI = os.path.dirname(os.path.abspath(__file__))


def modelo(i):
    with open(os.path.join(AQUI, ".datos", i, "proyecto.json"), encoding="utf8") as f:
        return json.load(f)["modelo"]


def orden(m):
    """Plantas de abajo arriba."""
    return [p["id"] for p in reversed(m["plantas"])]


def seccion(m, i):
    return next(s for s in m["secciones"] if s["id"] == i)


def lados(s):
    if s["forma"] == "circular":
        return s["D"], s["D"]
    if s["forma"] == "I":
        return s["perfil"]["h"] / 1000, s["perfil"]["b"] / 1000
    return s["h"], s["b"]


def seccion_pilar(m, p, planta):
    """Sección del tramo que llega a `planta` (en la de su base, el de encima)."""
    o = orden(m)
    if planta == p["desde"]:
        planta = o[o.index(planta) + 1]
    t = next((t for t in p.get("tramos", []) if t["planta"] == planta), None)
    return seccion(m, t["seccion"] if t else p["seccion"])


def huella(m, p, planta):
    """(polígono, círculo o None, centro) de un pilar en una planta, con su giro y su punto fijo."""
    s = seccion_pilar(m, p, planta)
    h, b = lados(s)
    f = p.get("fijo", "centro")
    sx = 1 if "derecha" in f else -1 if "izquierda" in f else 0
    sy = 1 if "superior" in f else -1 if "inferior" in f else 0
    g = math.radians(p.get("giro", 0))
    c, q = math.cos(g), math.sin(g)
    R = lambda x, y: (p["x"] + c * (x - sx * h / 2) - q * (y - sy * b / 2), p["y"] + q * (x - sx * h / 2) + c * (y - sy * b / 2))
    centro = R(0, 0)
    if s["forma"] == "circular":
        return None, s["D"] / 2, centro
    if s["forma"] == "I":
        k = s["perfil"]
        tw, tf = k["tw"] / 1000, k["tf"] / 1000
        pts = [(-h / 2, -b / 2), (-h / 2 + tf, -b / 2), (-h / 2 + tf, -tw / 2), (h / 2 - tf, -tw / 2), (h / 2 - tf, -b / 2), (h / 2, -b / 2)]
        pts += [(x, -y) for x, y in reversed(pts)]
        return [R(x, y) for x, y in pts], None, centro
    return [R(x, y) for x, y in ((-h / 2, -b / 2), (h / 2, -b / 2), (h / 2, b / 2), (-h / 2, b / 2))], None, centro


def en_planta(m, p, planta):
    o = orden(m)
    return o.index(p["desde"]) <= o.index(planta) <= o.index(p["hasta"])


def banda(a, b, ancho):
    dx, dy = b[0] - a[0], b[1] - a[1]
    l = math.hypot(dx, dy)
    nx, ny = -dy / l * ancho / 2, dx / l * ancho / 2
    return [(a[0] + nx, a[1] + ny), (b[0] + nx, b[1] + ny), (b[0] - nx, b[1] - ny), (a[0] - nx, a[1] - ny)]


def vigas(m, planta):
    for v in m.get("vigas", []):
        if v["planta"] == planta:
            s = seccion(m, v["seccion"])
            for a, b in zip(v["puntos"], v["puntos"][1:]):
                yield v, s, a, b


def forjados(m, planta):
    return [x for x in m.get("losas", []) + m.get("panos", []) if x["planta"] == planta]


def muros(m, planta):
    o = orden(m)
    for w in m.get("muros", []):
        if o.index(w["desde"]) <= o.index(planta) <= o.index(w["hasta"]):
            for a, b in zip(w["puntos"], w["puntos"][1:]):
                yield w, a, b


def ejes(m):
    """Las x y las y de los pilares (por su punto fijo) y de los extremos de los muros de fachada."""
    xs = sorted({round(p["x"], 3) for p in m["pilares"]})
    ys = sorted({round(p["y"], 3) for p in m["pilares"]})
    for w in m.get("muros", []):
        if w["id"] == "NUC":
            continue
        for x, y in w["puntos"]:
            if all(abs(y - k) > 0.01 for k in ys):
                ys.append(y)
    return xs, sorted(ys)
