"""
CO2-m (docs/fem3d/comprobaciones.md §8.57): secciones de viga con corridas y refuerzo de diámetros
distintos en la misma cara, frente a cuentas que no son de Concreta.

    python3 validacion/co/oraculo_viga_mixta.py     escribe validacion/co/oraculo-viga-mixta.json

Sin dependencias. Con el integrador de `oraculo_seccion.py`, cada grupo de barras va a su profundidad
de verdad (todas apoyadas en el cerco, así que las gruesas tienen menos canto útil), no a su centro de
gravedad. El cortante y la fisuración, con las fórmulas del Código Estructural escritas aquí: el canto
útil, hasta el centro de gravedad del acero traccionado, y en la fisuración el diámetro equivalente de
una mezcla, Σn·Ø² / Σn·Ø (Anejo 19 §7.3.4(3), ec. 7.12), con la separación entre las barras que hay.
"""

import io
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from oraculo_seccion import ES, area, momento  # noqa: E402

EPS_UD = 0.010


def capas(c, grupos):
    """(profundidad desde su cara, área) de cada grupo de barras."""
    borde = c["recubrimiento"] + c["cercos"][0]
    return [(borde + o / 2, n * area(o)) for n, o in grupos]


def canto(c, grupos):
    k = capas(c, grupos)
    return c["h"] - sum(a * y for y, a in k) / sum(a for _, a in k)


def flexion(c, traccion, compresion, pivote_a=False):
    h = c["h"]
    barras = capas(c, compresion) + [(h - y, a) for y, a in capas(c, traccion)]
    # El límite del acero, en las barras más alejadas de la cara comprimida
    lejos = max(h - y for y, _ in capas(c, traccion))
    return momento(0.0, h, lambda _: c["b"], barras, c["fck"], c["fyk"], (lejos, EPS_UD) if pivote_a else None)


def cortante(c, traccion):
    diam, sep, ramas = c["cercos"]
    z = 0.9 * canto(c, traccion)
    return ramas * area(diam) / sep * z * c["fyk"] / 1.15 * 2.0 / 1e3


def fisura(c, traccion, Ms):
    b, h, fck = c["b"], c["h"], c["fck"]
    n = sum(k for k, _ in traccion)
    eq = sum(k * o * o for k, o in traccion) / sum(k * o for k, o in traccion)
    cl = c["recubrimiento"] + c["cercos"][0]
    d = canto(c, traccion)
    As = sum(k * area(o) for k, o in traccion)
    Ecm = 22000 * ((fck + 8) / 10) ** 0.3
    fctm = 0.3 * fck ** (2 / 3)
    ae = ES / Ecm
    x = (-ae * As + math.sqrt((ae * As) ** 2 + 2 * b * ae * As * d)) / b
    Icr = b * x**3 / 3 + ae * As * (d - x) ** 2
    ss = ae * Ms * 1e6 * (d - x) / Icr
    rho = As / (b * min(2.5 * (h - d), (h - x) / 3, h / 2))
    ejes = (b - 2 * cl - eq) / (n - 1)
    srmax = 1.3 * (h - x) if ejes > 5 * (cl + eq / 2) else 3.4 * cl + 0.425 * 0.8 * 0.5 * eq / rho
    return srmax * max((ss - 0.4 * fctm / rho * (1 + ae * rho)) / ES, 0.6 * ss / ES)


def separacion(c, grupos):
    n = sum(k for k, _ in grupos)
    return (c["b"] - 2 * c["recubrimiento"] - 2 * c["cercos"][0] - sum(k * o for k, o in grupos)) / (n - 1)


CASOS = [
    {"id": "30x30-2d12+1d16", "b": 300, "h": 300, "fck": 25, "fyk": 500, "recubrimiento": 30, "cercos": [6, 150, 3], "inferior": [[2, 12]], "superior": [[2, 12], [1, 16]], "Ms": [8, 15]},
    {"id": "30x50-2d16+2d20", "b": 300, "h": 500, "fck": 25, "fyk": 500, "recubrimiento": 30, "cercos": [8, 150, 2], "inferior": [[2, 16], [2, 20]], "superior": [[2, 12], [3, 20]], "Ms": [80, 75]},
    {"id": "40x60-2d12+2d25-c30", "b": 400, "h": 600, "fck": 30, "fyk": 500, "recubrimiento": 35, "cercos": [8, 100, 4], "inferior": [[3, 20], [1, 12]], "superior": [[2, 12], [2, 25]], "Ms": [90, 130]},
    {"id": "50x30-plana-4d12+3d16", "b": 500, "h": 300, "fck": 25, "fyk": 500, "recubrimiento": 30, "cercos": [6, 150, 4], "inferior": [[4, 16], [1, 25]], "superior": [[4, 12], [3, 16]], "Ms": [35, 30]},
]

if __name__ == "__main__":
    salida = []
    for c in CASOS:
        inf, sup = c["inferior"], c["superior"]
        r = {
            "MRdPositivo": flexion(c, inf, sup, True),
            "MRdNegativo": flexion(c, sup, inf, True),
            "VRdsPositivo": cortante(c, inf),
            "VRdsNegativo": cortante(c, sup),
            "wkPositivo": fisura(c, inf, c["Ms"][0]),
            "wkNegativo": fisura(c, sup, c["Ms"][1]),
            "separacionInferior": separacion(c, inf),
            "separacionSuperior": separacion(c, sup),
        }
        salida.append({**c, **r})
        print(c["id"], {k: round(v, 4) for k, v in r.items()})
    ruta = os.path.join(os.path.dirname(os.path.abspath(__file__)), "oraculo-viga-mixta.json")
    with io.open(ruta, "w", encoding="utf-8", newline="") as f:
        f.write(json.dumps({"descripcion": "Oráculo de las vigas con diámetros mezclados (validacion/co/oraculo_viga_mixta.py)", "casos": salida}, indent=1, ensure_ascii=False) + "\n")
