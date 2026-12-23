"""
Fase EP4 (docs/fem3d/encepados.md §9): el encepado corrido de un muro, frente a cuentas aparte del programa.

    bun validacion/ep/volcarCorridos.ts          escribe validacion/ep/corridos-datos.json
    python validacion/ep/oraculo_corrido.py      escribe validacion/ep/oraculo-corrido.json

Sin dependencias. De lo volcado sólo toma la geometría, los puntos de los micropilotes, los factores de cada
combinación y lo acumulado de la reacción de la base a lo largo del muro. Todo combinación a combinación:
  - cada micropilote se proyecta en su tramo; los que hacen pareja se reparten el trozo de muro que tienen
    más cerca, y sus dos reacciones salen de resolver su equilibrio (vertical y momento), no de la fórmula;
  - a lo largo, el cortante y el momento de cada vano biapoyado, por integración de la carga cada 5 mm;
  - el tirante transversal, por el momento de la reacción a un cuarto del muro; la biela, en su nudo;
  - la torsión, con el tubo de pared delgada; el cortante, con la celosía de cot 2.
"""

import json
import math
import os

AQUI = os.path.dirname(os.path.abspath(__file__))


def peso_situacion(s):
    pt = s.startswith("ELU-PT")
    return (1.35, 0.8) if pt else (1.0, 1.0)


def caso(c, d, placa, perf):
    e, t, nb = c["e"], c["espesor"], c["nb"]
    h = e["h"]
    pts = c["puntos"]
    borde = max(perf / 2 + 250, 1.5 * perf, 300, placa / 2 + 50) / 1000
    # los micropilotes, por su tramo
    tr = []
    s0 = 0.0
    for i, T in enumerate(c["tramos"]):
        A, B = pts[i], pts[i + 1]
        L = math.dist(A, B)
        u = ((B[0] - A[0]) / L, (B[1] - A[1]) / L)
        tr.append(dict(A=A, u=u, L=L, s0=s0, ac=T["acumulado"], mic=[]))
        s0 += L
    # las filas: a media distancia a cada lado del eje, o la de la medianera, a su borde de la cara del muro
    fila = [-t / 2 + borde] if e.get("lindero") else [-e["entreFilas"] / 2, e["entreFilas"] / 2]
    ys = set(fila)
    for k, P in enumerate(c["micropilotes"]):
        # su tramo: en el que cae en una de las filas
        for T in tr:
            dx, dy = P[0] - T["A"][0], P[1] - T["A"][1]
            a, y = dx * T["u"][0] + dy * T["u"][1], dx * T["u"][1] - dy * T["u"][0]
            if -1e-6 <= a <= T["L"] + 1e-6 and min(abs(y - f) for f in fila) < 1e-6:
                break
        else:
            raise ValueError("un micropilote fuera de las filas")
        T["mic"].append((a, y, k))
    # el ancho: del borde de un micropilote al del otro (o a la cara del muro en la medianera), a 5 cm
    arriba = lambda x: math.ceil(x * 20 - 1e-6) / 20
    b = arriba(max(ys) + borde + t / 2) if e.get("lindero") else arriba(max(ys) - min(ys) + 2 * borde)
    y0 = -t / 2 if e.get("lindero") else -b / 2
    yc = y0 + b / 2
    w = 25 * b * h + d["tierras"] * d["pesoEspecifico"] * (b - t)

    def F(T, f, x):
        """Lo acumulado hasta x en una combinación: [N, M, H, HL]."""
        n = len(T["ac"]) - 1
        z = max(0.0, min(1.0, x / T["L"])) * n
        i = min(n - 1, int(z))
        r = z - i
        return [sum(f[k] * (T["ac"][i][4 * k + j] * (1 - r) + T["ac"][i + 1][4 * k + j] * r) for k in range(nb)) for j in range(4)]

    n_mic = len(c["micropilotes"])
    maxi, mini = [-1e99] * n_mic, [1e99] * n_mic
    fck, fyk, rec = d["fck"], d["fyk"], d["recubrimiento"]
    fcd, fyd = fck / 1.5, fyk / 1.15
    area = lambda phi: math.pi * phi * phi / 4
    B, HH = 1000 * b, 1000 * h
    ce = e["cercos"]
    Ai, As = e["inferior"]["n"] * area(e["inferior"]["diametro"]), e["superior"]["n"] * area(e["superior"]["diametro"])
    di = HH - rec - ce["diametro"] - e["inferior"]["diametro"] / 2
    ds = HH - rec - ce["diametro"] - e["superior"]["diametro"] / 2
    zi = di - Ai * fyd / fcd / B / 2
    zs = ds - As * fyd / fcd / B / 2
    cp = rec + ce["diametro"] + max(e["inferior"]["diametro"], e["superior"]["diametro"]) / 2
    tef = max(B * HH / (2 * (B + HH)), 2 * cp)
    Ak, uk = (B - tef) * (HH - tef), 2 * (B - tef + HH - tef)
    horizontal, torsor, tirante, arranque = 0.0, 0.0, 0.0, 0.0
    solera = bool(e.get("solera"))
    lados = {}
    vigas = []
    for it, T in enumerate(tr):
        mic = sorted(T["mic"])
        if e["filas"] == 1:
            grupos = [[m] for m in mic]
        else:
            grupos = [mic[i : i + 2] for i in range(0, len(mic), 2)]
        for i, g in enumerate(grupos):
            desde = 0 if i == 0 else (grupos[i - 1][-1][0] + g[0][0]) / 2
            hasta = T["L"] if i == len(grupos) - 1 else (g[-1][0] + grupos[i + 1][0][0]) / 2
            sale = 0
            if it == 0 and i == 0:
                sale += max(0, borde - t / 2)
            if it == len(tr) - 1 and i == len(grupos) - 1:
                sale += max(0, borde - t / 2)
            W = w * (hasta - desde + sale)
            for q in c["factores"]:
                gmax, gmin = peso_situacion(q["situacion"])
                a, z, tot = F(T, q["f"], desde), F(T, q["f"], hasta), F(T, q["f"], T["L"])
                N, M, H = z[0] - a[0], z[1] - a[1], z[2] - a[2]
                HL = tot[3] * (hasta - desde) / T["L"]
                if not solera:
                    M += h * H
                Ht = 0 if solera else H
                V = math.hypot(Ht, HL) / len(g)
                if len(g) == 1:
                    y = g[0][1]
                    tol = max(0.05, 0.15 * perf / 1000)
                    par = max(abs(N * (y + s * tol) - h * Ht) for s in (1, -1))
                    Hs = c["alturaSujeta"][it]
                    arranque = max(arranque, par / (hasta - desde))
                    tirante = max(tirante, par / (Hs + h) / (hasta - desde))
                    if not solera:
                        V += par / (Hs + h)
                    R = [(N, W)]
                else:
                    (_, ya, _), (_, yb, _) = g
                    # Ra + Rb = N;  Ra·ya + Rb·yb = M   y lo mismo con el peso, en el centro
                    det = yb - ya
                    R = [((N * yb - M) / det, W * (yb - yc) / det), ((M - N * ya) / det, W * (yc - ya) / det)]
                horizontal = max(horizontal, V)
                enfrentados = len(g) == 2 and abs(g[0][0] - g[1][0]) < 1e-6
                if enfrentados:
                    torsor = max(torsor, abs(M) / 2)
                for (r, p), (_, y, k) in zip(R, g):
                    x, m = r + gmax * p, r + gmin * p
                    maxi[k], mini[k] = max(maxi[k], x), min(mini[k], m)
                    if len(g) == 2 and not enfrentados:
                        torsor = max(torsor, max(abs(x), abs(m)) * abs(y) / 2)
                    lados[k] = y
        ss = sorted(set(round(m[0], 9) for m in mic))
        vigas += [(it, 0.0, ss[0], True)] + [(it, x, y, False) for x, y in zip(ss, ss[1:])] + [(it, ss[-1], T["L"], True)]
    inferior = superior = cercos = biela = 0.0
    FT = torsor * 1e6 * uk * 2 / (2 * Ak) / 2
    Asw = ce["ramas"] * area(ce["diametro"]) / ce["separacion"]
    nu = 0.6 * (1 - fck / 250)
    VRd = nu * fcd * B * 0.9 * min(di, ds) / 2.5
    TRd = 2 * nu * fcd * Ak * tef * 0.4
    for it, x0, x1, vuelo in vigas:
        T, l = tr[it], x1 - x0
        if l < 1e-3:
            continue
        m = max(40, round(l / 0.005))
        for q in c["factores"]:
            g = peso_situacion(q["situacion"])[0]
            fs = [F(T, q["f"], x0 + i * l / m) for i in range(m + 1)]
            Q = [z[0] - fs[0][0] for z in fs]
            dx = l / m
            if vuelo:
                brazo0 = sum((Q[i + 1] - Q[i]) * (i + 0.5) * dx for i in range(m))
                M = abs(Q[m] * l - brazo0 if x0 == 0 else brazo0) + g * w * l * l / 2
                V = abs(Q[m]) + g * w * l
            else:
                Rb = sum((Q[i + 1] - Q[i]) * (i + 0.5) / m for i in range(m))
                Ra = Q[m] - Rb
                M, ac = 0.0, 0.0
                for i in range(m):
                    ac += (Ra - (Q[i] + Q[i + 1]) / 2) * dx
                    M = max(M, abs(ac))
                M += g * w * l * l / 8
                V = 1.25 * (max(abs(Ra), abs(Rb)) + g * w * l / 2)
            medio, tot = F(T, q["f"], (x0 + x1) / 2), F(T, q["f"], T["L"])
            tira = max(0.0, -(medio[3] - tot[3] * (x0 + x1) / 2 / T["L"]))
            inferior = max(inferior, (1e6 * M / zi + 1000 * tira + FT) / fyd / Ai)
            superior = max(superior, (1e6 * M / zs + FT) / fyd / As)
            cercos = max(cercos, (1000 * V / (0.9 * min(di, ds) * fyd * 2) / ce["ramas"] + 1e6 * torsor / (2 * Ak * fyd * 2)) / (Asw / ce["ramas"]))
            biela = max(biela, 1000 * V / VRd + 1e6 * torsor / TRd)
    r = dict(b=b, maximas=maxi, minimas=mini, horizontal=horizontal, torsor=torsor, tirante=tirante, arranque=arranque, inferior=inferior, superior=superior, cercos=cercos, biela=biela)
    # a través
    phi = e["transversal"]["diametro"] if e.get("transversal") else 12
    z = 0.85 * (HH - rec - ce["diametro"] - phi / 2)
    fy = min(fyd, 400)
    tie = arr = est = 0.0
    for k in range(n_mic):
        br = max(0.0, 1000 * abs(lados[k]) - 250 * t)
        sen2 = z * z / (z * z + max(br, 50) ** 2) if br > 0 else 1.0
        est = max(est, 1000 * maxi[k] / sen2 / placa**2 / (0.6 * (1 - fck / 250) * fcd))
        if br > 0:
            tie = max(tie, 1000 * maxi[k] * br / z / fy / (e["transversal"]["n"] * area(phi)))
            if mini[k] < 0:
                arr = max(arr, -1000 * mini[k] * br / z / fy / (e["transversal"]["superior"] * area(phi)))
    r.update(tirante_abajo=tie, tirante_arriba=arr, nudo=est)
    return r


def main():
    with open(os.path.join(AQUI, "corridos-datos.json"), encoding="utf8") as f:
        D = json.load(f)
    r = [dict(nombre=c["nombre"], resultado=caso(c, D["datos"], D["placa"], D["perforacion"])) for c in D["casos"]]
    with open(os.path.join(AQUI, "oraculo-corrido.json"), "w", encoding="utf8", newline="\n") as f:
        json.dump(r, f, ensure_ascii=False, indent=1)
        f.write("\n")
    for x in r:
        print(x["nombre"], {k: (round(v, 4) if isinstance(v, float) else [round(y, 1) for y in v]) for k, v in x["resultado"].items()})


main()
