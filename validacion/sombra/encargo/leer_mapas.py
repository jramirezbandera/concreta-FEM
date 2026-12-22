"""
Los mapas de isovalores de la losa del 03, de las capturas de CYPECAD a valores (en kN·m/m).

El color de cada punto se invierte con la barra de la propia captura (lineal entre sus dos extremos, que
van escritos a mano aquí); la escala en planta, de los límites de lo coloreado, que son las caras de
las vigas de borde. Los puntos sobre un contorno o un rótulo (sin su color en la barra) se descartan.

  .venv/Scripts/python.exe validacion/sombra/encargo/leer_mapas.py     escribe .datos/mapas-03.json
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image

AQUI = Path(__file__).parent
CAP = AQUI.parents[2] / "ejemplos" / "sombra cypecad" / "entregas" / "03" / "CAPTURAS"
# fichero: (campo del motor, mínimo y máximo de la barra)
MAPAS = {"MOMENTO X 1": ("m11", -216.1, 48.77), "MOMENTO Y 1": ("m22", -167.67, 57.94)}
# Las caras interiores de las vigas de borde, en las coordenadas del modelo, m
CARAS = [0.2, 10.8, 0.2, 10.3]
PASO = 0.1

salida = {}
for nombre, (campo, mn, mx) in MAPAS.items():
    im = np.asarray(Image.open(CAP / f"{nombre}.png").convert("RGB")).astype(int)
    alto, ancho, _ = im.shape
    sat = im.max(2) - im.min(2) > 60
    # La barra: la fila más baja con más color
    fila = max(range(alto - 40, alto), key=lambda r: (sat[r].sum(), -r))
    cols = np.where(sat[fila])[0]
    b0, b1 = cols.min(), cols.max()
    barra = im[fila, b0 : b1 + 1]
    # Lo coloreado del dibujo, sin la ventana de arriba a la izquierda ni la barra
    d = sat.copy()
    d[:320, :290] = False
    d[alto - 45 :] = False
    fs, cs = np.where(d.sum(1) > 200)[0], np.where(d.sum(0) > 200)[0]
    y0, y1, x0, x1 = fs.min(), fs.max(), cs.min(), cs.max()
    puntos = []
    for x in np.arange(CARAS[0] + PASO, CARAS[1] - 1e-9, PASO):
        for y in np.arange(CARAS[2] + PASO, CARAS[3] - 1e-9, PASO):
            px = x0 + (x - CARAS[0]) / (CARAS[1] - CARAS[0]) * (x1 - x0)
            py = y1 - (y - CARAS[2]) / (CARAS[3] - CARAS[2]) * (y1 - y0)
            c = im[round(py), round(px)]
            if c.max() - c.min() < 60:
                continue
            e = np.abs(barra - c).sum(1)
            i = int(e.argmin())
            if e[i] > 12:
                continue
            puntos.append([round(float(x), 3), round(float(y), 3), round(mn + (mx - mn) * i / (b1 - b0), 2)])
    print(nombre, "barra", b0, b1, "dibujo", x0, x1, y0, y1, "px/m", (x1 - x0) / (CARAS[1] - CARAS[0]), (y1 - y0) / (CARAS[3] - CARAS[2]), len(puntos))
    salida[campo] = puntos
(AQUI / ".datos" / "mapas-03.json").write_text(json.dumps(salida), "utf8")
