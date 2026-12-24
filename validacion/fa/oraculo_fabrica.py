"""FA2: la comprobación de un muro de fábrica, rehecha aparte desde el texto del DB SE-F (5.2 y tabla 4.8).

  python oraculo_fabrica.py datos.json salida.json

No usa nada del programa: parte de los axiles por nudo de cada caso (`oraculo-datos.ts`) y reparte, combina y
comprueba por su cuenta, con otra manera de hacer cada cosa: el axil de una ventana se integra como una función
escalonada en trozos finos, la fluencia se resuelve por iteración y no por la ecuación de segundo grado, y la
resistencia va por el bloque comprimido (ancho t - 2e) y no por el factor.
Lleva además una tabla de casos sueltos de las fórmulas.
"""
import json
import math
import sys

GAMMA = {("I", "A"): 1.7, ("I", "B"): 2.2, ("I", "C"): 2.7, ("II", "A"): 2.0, ("II", "B"): 2.5, ("II", "C"): 3.0}
EXTRA = {"A": 1.2, "B": 1.5, "C": 1.8}
TABLA_FK = {("perforado", 10, 5): 4.0, ("bloque-hueco", 25, 15): 6.0}


def e_ejecucion(cat, hd, libre=False):
    if cat == "A":
        return hd / 500.0
    if cat == "B":
        return hd / 450.0
    return 50.0 if libre else 20.0


def e_media(e, t, hd, fi):
    lam = hd / t
    em = e + 0.00035 * t * lam**2
    if fi > 0 and lam > 15:
        fijo = em
        for _ in range(500):
            em = fijo + 0.002 * fi * lam * math.sqrt(t * em)
    return em


def resiste(t, e, a, fd):
    """kN/m: el bloque comprimido, de ancho t - 2e - 2a, a la tensión fd."""
    return max(0.0, t - 2 * e - 2 * a) * fd


def casos_sueltos():
    r = []
    for t, h, cat, control, fk, m_rel, a, fi, area in [
        (115, 2600, "A", "I", 3.0, 0.0, 0, 0, 1.0),
        (115, 2600, "B", "II", 3.0, 10.0, 0, 0, 1.0),
        (115, 2600, "C", "II", 3.0, 20.0, 0, 0, 0.05),
        (140, 2780, "C", "I", 6.0, 0.0, 0, 2, 1.0),
        (140, 2780, "B", "I", 6.0, 21.0, 0, 2, 1.0),
        (140, 2100, "B", "I", 6.0, 35.0, 0, 2, 0.084),
        (190, 3200, "A", "II", 5.0, 47.5, 30, 2, 1.0),
        (240, 2780, "B", "II", 4.0, 60.0, 0, 0, 1.0),
        (240, 2780, "B", "II", 4.0, 3.0, 40, 0, 1.0),
        (240, 5600, "C", "II", 4.0, 12.0, 0, 0, 0.0999),
        (290, 3000, "A", "I", 10.0, 72.5, 80, 0, 1.0),
        (365, 4000, "B", "I", 8.0, 91.25, 0, 0, 1.0),
        (490, 9000, "C", "II", 2.0, 100.0, 0, 2, 1.0),
        (140, 3780, "B", "II", 4.0, 60.0, 20, 2, 1.0),
    ]:
        g = GAMMA[(control, cat)]
        fila = {"t": t, "h": h, "ejecucion": cat, "control": control, "fk": fk, "m": m_rel, "a": a, "fluencia": fi, "area": area}
        for nombre, gm in (("persistente", g), ("extraordinaria", EXTRA[cat])):
            fd = fk / gm * (0.7 + 3 * area if area < 0.1 else 1)
            ea = e_ejecucion(cat, h)
            cab = max(m_rel + ea, 0.05 * t)
            pie = max(ea, 0.05 * t)
            med = e_media(max(m_rel / 2 + ea, 0.05 * t), t, h, fi)
            fila[nombre] = {"cabeza": resiste(t, cab, 0, fd), "centro": resiste(t, med, 0, fd), "pie": resiste(t, pie, a, fd)}
        r.append(fila)
    return r


def densidad(nudos, desde, hasta, campo, i, paso):
    """La función escalonada kN/m de un valor por nudo: cada nudo, hasta la mitad de los de al lado."""
    s = [n["s"] for n in nudos]
    tr = [(desde if j == 0 else (s[j - 1] + s[j]) / 2, hasta if j == len(s) - 1 else (s[j] + s[j + 1]) / 2) for j in range(len(s))]
    return [(a, b, n[campo][i::paso]) for (a, b), n in zip(tr, nudos)]


def integra(dens, x0, x1, nb):
    r = [0.0] * nb
    for a, b, v in dens:
        c = min(b, x1) - max(a, x0)
        if c > 0 and b > a:
            for k in range(nb):
                r[k] += v[k] * c / (b - a)
    return [x / (x1 - x0) for x in r]


def comprobar(v):
    mat, t = v["material"], 1000 * v["espesor"]
    fk = mat.get("fk") or TABLA_FK[(mat["pieza"], mat["fb"], mat["fm"])]
    obra, datos = v["obra"] or {}, v["datos"] or {}
    control, cat = obra.get("control", "II"), obra.get("ejecucion", "B")
    fi = 2 if mat["pieza"].startswith("bloque") else 0
    nb = len(v["casos"])
    variable = [c["tipo"] in ("Q", "S") for c in v["casos"]]
    plantas = {p["planta"]: p for p in v["plantas"]}
    cota0 = min(p["z0"] for p in v["plantas"])
    out = {}
    for m in v["machones"]:
        p = plantas[m["planta"]]
        L = m["hasta"] - m["desde"]
        h = 1000 * (p["z1"] - p["z0"] - p["canto"])
        un_lado = p["lados"][0] != p["lados"][1]
        a = t - datos["entrega"] if un_lado and "entrega" in datos else 0.0
        reduce_ = "entrega" in datos and datos["entrega"] >= max(2 * t / 3, 85) - 1e-6
        fj = [n for n in p["forjado"] if m["desde"] - 1e-6 <= n["s"] <= m["hasta"] + 1e-6]
        dc, dp = (densidad(m[k], m["desde"], m["hasta"], "N", 0, 1) for k in ("cabeza", "base"))
        df = [densidad(fj, m["desde"], m["hasta"], "F", i, 4) for i in range(4)]
        if L <= 1 + 1e-6:
            ventanas = [(m["desde"], m["hasta"])]
        else:
            ini = {round(x, 9) for x in [m["desde"], m["hasta"] - 1] + [d[0] for d in dp] if x + 1 <= m["hasta"] + 1e-9}
            ventanas = [(x, x + 1) for x in sorted(ini)]
        peor = {"cabeza": 0.0, "centro": 0.0, "pie": 0.0}
        area = L * v["espesor"]
        for x0, x1 in ventanas:
            Nc, Np = integra(dc, x0, x1, nb), integra(dp, x0, x1, nb)
            I, D, E, R = (integra(d, x0, x1, nb) for d in df)
            for c in v["combinaciones"]:
                f = c["factores"]
                todo = lambda q: sum(x * y for x, y in zip(f, q))
                fijo = lambda q: sum(x * y for x, y, w in zip(f, q, variable) if not w)
                gm = GAMMA[(control, cat)] if c["situacion"] == "ELU-PT" else EXTRA[cat]
                fd = fk / gm * (0.7 + 3 * area if area < 0.1 else 1)
                encima = max(0.0, fijo(Nc) - fijo(I) - fijo(D) - fijo(E) - fijo(R))
                medio = max(0.0, (sum(w * n for w, n, b in zip(f, Np, variable) if not b) - fijo(Nc)) / 2)
                for uno, otro in ((I, D), (D, I)):
                    M = abs(todo(uno) - fijo(otro)) * (t + a) / 4  # N·mm por mm
                    Ne = encima + todo(uno) + fijo(otro) + todo(E) + todo(R)
                    M = min(M, 0.4 * t * max(0.0, Ne))  # 5.2.1(8)
                    rel = M / Ne if M > 1e-9 else 0.0
                    e0 = min(max(rel + e_ejecucion(cat, h), 0.05 * t), 0.4 * t)
                    hd = 0.75 * h if reduce_ and e0 < t / 4 else h
                    ea = e_ejecucion(cat, hd)
                    ec = min(max(rel + ea, 0.05 * t), 0.4 * t)
                    em = e_media(max((M / 2 / (Ne + medio) if M > 1e-9 else 0) + ea, 0.05 * t), t, hd, fi)
                    ep = max(ea, 0.05 * t)
                    for donde, N, e, rem in (("cabeza", todo(Nc), ec, 0), ("centro", (todo(Nc) + todo(Np)) / 2, em, 0), ("pie", todo(Np), ep, a if m["z0"] > cota0 + 1e-6 else 0)):
                        R_ = resiste(t, e, rem, fd)
                        u = 0 if N <= 1e-9 else (N / R_ if R_ > 0 else 1e9)
                        peor[donde] = max(peor[donde], u)
        out[m["id"]] = peor
    return out


datos = json.load(open(sys.argv[1], encoding="utf-8"))
salida = {
    "origen": "validacion/fa/oraculo_fabrica.py",
    "gamma": {f"{k[0]}-{k[1]}": g for k, g in GAMMA.items()},
    "extraordinaria": EXTRA,
    "casos": casos_sueltos(),
    "edificios": {v["nombre"]: comprobar(v) for v in datos},
}
json.dump(salida, open(sys.argv[2], "w", encoding="utf-8", newline="\n"), ensure_ascii=False, indent=1)
print(len(salida["casos"]), "casos y", {k: len(x) for k, x in salida["edificios"].items()})
