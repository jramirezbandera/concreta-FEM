"""Plantillas DXF (una por planta distinta, en metros) para calcar los modelos en CYPECAD.
   .venv/Scripts/python.exe validacion/sombra/encargo/dxf.py <carpeta>"""
import os, sys

import ezdxf

from geometria import banda, ejes, en_planta, forjados, huella, modelo, muros, vigas

PLANTAS = {
    "01": ("01a", ["F1"]), "02": ("02", ["F1", "F3"]), "03": ("03", ["F1"]), "05": ("05", ["CIM", "PB", "F1"]), "06": ("06a", ["CIM", "F1"]),
    "07": ("07", ["F1", "F2", "F3"]), "08": ("08b", ["F1", "F2", "PER"]), "09a": ("09a", ["CUB"]), "09b": ("09b", ["CUB"]), "10": ("10", ["F1", "F2"]), "11": ("11", ["F1"]),
}
sal = sys.argv[1]
os.makedirs(sal, exist_ok=True)
for num, (i, pls) in PLANTAS.items():
    m = modelo(i)
    for pl in pls:
        d = ezdxf.new("R2010", units=6)
        for n, c in (("EJES", 8), ("PILARES", 7), ("VIGAS", 3), ("EJES DE VIGA", 8), ("FORJADOS", 5), ("HUECOS", 6), ("MUROS", 4), ("TEXTOS", 7)):
            d.layers.add(n, color=c)
        e = d.modelspace()
        pol = lambda p, c: e.add_lwpolyline(p, close=True, dxfattribs={"layer": c})
        xs, ys = ejes(m)
        for x in xs: e.add_line((x, ys[0] - 1.5), (x, ys[-1] + 1.5), dxfattribs={"layer": "EJES"})
        for y in ys: e.add_line((xs[0] - 1.5, y), (xs[-1] + 1.5, y), dxfattribs={"layer": "EJES"})
        for f in forjados(m, pl):
            pol(f["contorno"], "FORJADOS")
            for h in f.get("huecos", []): pol(h, "HUECOS")
        for v, s, a, b in vigas(m, pl):
            pol(banda(a, b, s["perfil"]["b"] / 1000 if s["forma"] == "I" else s["b"]), "VIGAS")
            e.add_line(a, b, dxfattribs={"layer": "EJES DE VIGA"})
        for w, a, b in muros(m, pl): pol(banda(a, b, w["espesor"]), "MUROS")
        for p in m["pilares"]:
            if en_planta(m, p, pl):
                q, r, c = huella(m, p, pl)
                pol(q, "PILARES") if q else e.add_circle(c, r, dxfattribs={"layer": "PILARES"})
                e.add_text(p["id"], height=0.2, dxfattribs={"layer": "TEXTOS", "insert": (c[0] + 0.35, c[1] - 0.5)})
        assert not d.audit().has_errors
        d.saveas(os.path.join(sal, f"{num}_{'CIMENTACION' if pl == 'CIM' else 'PERGOLA' if pl == 'PER' else 'CUBIERTA' if pl == 'CUB' else 'PLANTA BAJA' if pl == 'PB' else pl.replace('F', 'FORJADO ')}.dxf"))
print(sorted(os.listdir(sal)))
