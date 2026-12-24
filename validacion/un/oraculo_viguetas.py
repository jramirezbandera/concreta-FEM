"""
Fase UN2 (docs/fem3d/unidireccionales.md §5): las viguetas de hormigón frente a cuentas que no son del
programa.

    python validacion/un/oraculo_viguetas.py     escribe validacion/un/oraculo-viguetas.json

Sin dependencias. Una vigueta en T biapoyada en las caras de sus apoyos, con carga repartida:

  - los momentos resistentes, con el integrador de la sección (parábola-rectángulo) de
    `validacion/co/oraculo_seccion.py`: la T abajo y el nervio solo arriba, con el ala eficaz que usa el
    programa, mín(intereje; 0,7·L/5);
  - el cortante sin cercos (CE Anejo 19 §6.2.2), a 0,7·h de la cara del apoyo;
  - la flecha fisurada y diferida, **sin el factor del programa**: se integra dos veces la curvatura a lo
    largo de la vigueta. La curvatura en cada sección es la interpolada (§7.4.3(3)) con el momento de esa
    sección, y el programa toma en todo el vano la rigidez de la más fisurada: su flecha no puede ser menor.
    Las secciones homogeneizada y fisurada se resuelven por fibras, no con sus fórmulas cerradas.
"""

import io
import json
import math
import os
import sys

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(AQUI, "..", "co"))
from oraculo_seccion import ES, area, momento  # noqa: E402

FIBRAS = 6000


def ancho_en(c, b):
    return lambda y: b if y <= c["hf"] else c["bw"]


def inercia_bruta(c, b):
    """Área, centro de gravedad (desde arriba) e inercia de la T, por fibras."""
    dy = c["h"] / FIBRAS
    w = ancho_en(c, b)
    ys = [(i + 0.5) * dy for i in range(FIBRAS)]
    A = sum(w(y) for y in ys) * dy
    yg = sum(w(y) * y for y in ys) * dy / A
    I = sum(w(y) * (y - yg) ** 2 for y in ys) * dy
    return A, yg, I


def inercia_fisurada(c, b, As, d, n):
    """La sección con el hormigón traccionado fuera y el acero por n, por fibras: su fibra neutra por bisección."""
    w = ancho_en(c, b)

    def estatico(x, m=3000):
        dy = x / m
        return sum(w((i + 0.5) * dy) * (x - (i + 0.5) * dy) for i in range(m)) * dy - n * As * (d - x)

    lo, hi = 1e-6, d
    for _ in range(60):
        x = (lo + hi) / 2
        if estatico(x) > 0:
            hi = x
        else:
            lo = x
    dy = x / 3000
    I = sum(w((i + 0.5) * dy) * (x - (i + 0.5) * dy) ** 2 for i in range(3000)) * dy
    return I + n * As * (d - x) ** 2


def flecha(c, b, As, d, q, phi):
    """La flecha en el centro (mm) de la biapoyada de luz L (m) con q (kN/m), por integración de la curvatura."""
    Ecm = 22000 * ((c["fck"] + 8) / 10) ** 0.3
    fctm = 0.3 * c["fck"] ** (2 / 3)
    E = Ecm / (1 + phi)
    _, yg, I1 = inercia_bruta(c, b)
    I2 = inercia_fisurada(c, b, As, d, ES / E)
    Mcr = fctm * I1 / (c["h"] - yg) / 1e6
    L = c["luz"] / 1000
    N = 400
    dx = L / N
    k = []
    for i in range(N + 1):
        x = i * dx
        M = q * x * (L - x) / 2
        z = 0.0 if M <= Mcr else 1 - 0.5 * (Mcr / M) ** 2
        k.append(M * 1e6 * (z / (E * I2) + (1 - z) / (E * I1)))
    # Trabajos virtuales: δ = ∫ k·m dx, con la carga unidad en el centro
    s = 0.0
    for i in range(N + 1):
        x = i * dx
        m = min(x, L - x) / 2 * 1000
        s += k[i] * m * (0.5 if i in (0, N) else 1)
    elastica = 5 * q * (L * 1000) ** 4 / (384 * Ecm * inercia_bruta(c, c["bf"])[2])
    return s * dx * 1000, elastica


CASOS = [
    {"id": "25+5-n12-i70-L5", "h": 300, "hf": 50, "bw": 120, "bf": 700, "luz": 4600, "fck": 25, "recubrimiento": 30, "inferior": [2, 12], "superior": [1, 16], "q": 5.0},
    {"id": "30+5-n15-i70-L6.5", "h": 350, "hf": 50, "bw": 150, "bf": 700, "luz": 6100, "fck": 30, "recubrimiento": 30, "inferior": [2, 16], "superior": [2, 12], "q": 5.5},
    {"id": "20+4-n10-i60-L3.5", "h": 240, "hf": 40, "bw": 100, "bf": 600, "luz": 3200, "fck": 25, "recubrimiento": 25, "inferior": [2, 10], "superior": [1, 12], "q": 4.0},
    {"id": "25+5-n16-i80-L6", "h": 300, "hf": 50, "bw": 160, "bf": 800, "luz": 5600, "fck": 25, "recubrimiento": 30, "inferior": [3, 16], "superior": [2, 16], "q": 6.0},
    # Los negativos no caben en el nervio: van en la capa, a los lados
    {"id": "25+5-n12-i70-L5.2-capa", "h": 300, "hf": 50, "bw": 120, "bf": 700, "luz": 4900, "fck": 30, "recubrimiento": 30, "inferior": [2, 12], "superior": [2, 16], "q": 4.5},
]

if __name__ == "__main__":
    salida = []
    for c in CASOS:
        b = max(c["bw"], min(c["bf"], 0.7 * c["luz"] / 5))
        As = [n * area(d) for n, d in (c["inferior"], c["superior"])]
        d = [c["h"] - c["recubrimiento"] - x / 2 for x in (c["inferior"][1], c["superior"][1])]
        dif, elastica = flecha(c, b, As[0], d[0], c["q"], 2.0)
        inst, _ = flecha(c, b, As[0], d[0], c["q"], 0.0)
        r = {
            "bEff": b,
            "MRdPositivo": momento(0.0, c["h"], ancho_en(c, b), [(d[0], As[0])], c["fck"], 500),
            "MRdNegativo": momento(0.0, c["h"], lambda y: c["bw"], [(d[1], As[1])], c["fck"], 500),
            "flechaElastica": elastica,
            "flechaDiferida": dif,
            "flechaInstantanea": inst,
        }
        for k, cara in ((0, "Positivo"), (1, "Negativo")):
            kk = min(1 + math.sqrt(200 / d[k]), 2.0)
            rho = min(As[k] / (c["bw"] * d[k]), 0.02)
            v = max(0.12 * kk * (100 * rho * c["fck"]) ** (1 / 3), 0.034 * kk**1.5 * math.sqrt(c["fck"]))
            r["VRdc" + cara] = v * c["bw"] * d[k] / 1e3
        salida.append({**c, **r})
        print(c["id"], {k: round(v, 3) for k, v in r.items()})
    with io.open(os.path.join(AQUI, "oraculo-viguetas.json"), "w", encoding="utf-8", newline="") as f:
        f.write(json.dumps({"descripcion": "Oráculo de las viguetas de hormigón (validacion/un/oraculo_viguetas.py)", "casos": salida}, indent=1, ensure_ascii=False) + "\n")
