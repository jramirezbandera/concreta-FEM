"""Figuras del encargo (plantas y secciones), con los colores y las fuentes de ALTE."""
import json, os

import matplotlib

matplotlib.use("Agg")
from matplotlib import font_manager, pyplot as plt
from matplotlib.patches import Circle, Polygon

from geometria import banda, ejes, en_planta, forjados, huella, modelo, muros, orden, vigas

Z = r"Z:\00-PLANTILLAS"
for f in ("Inter-Regular", "Inter-Medium"):
    font_manager.fontManager.addfont(os.path.join(Z, "03-TIPOGRAFIAS", "fuentes", f + ".ttf"))
plt.rcParams.update({"font.family": "Inter", "hatch.linewidth": 0.4})
TINTA, MUSGO, ARENA, HUESO, GRIS = "#1a1d1c", "#3a4a3f", "#b8a684", "#eae6df", "#8b8d8a"
CM = 1 / 2.54
AQUI = os.path.dirname(os.path.abspath(__file__))
SAL = os.path.join(AQUI, ".datos", "figuras")
os.makedirs(SAL, exist_ok=True)
n = lambda v, d=2: f"{v:.{d}f}".replace(".", ",")


def cotas(ax, vs, eje, en, t=0.18):
    """Cadena de cotas por debajo (eje x) o a la izquierda (eje y)."""
    for a, b in zip(vs, vs[1:]):
        if eje == "x":
            ax.plot([a, b], [en, en], color=GRIS, lw=0.5)
            ax.text((a + b) / 2, en - t * 0.5, n(b - a), ha="center", va="top", fontsize=7.5, color=TINTA)
        else:
            ax.plot([en, en], [a, b], color=GRIS, lw=0.5)
            ax.text(en - t * 0.5, (a + b) / 2, n(b - a), ha="right", va="center", rotation=90, fontsize=7.5, color=TINTA)
    for v in vs:
        p = ([v - t / 2, v + t / 2], [en - t / 2, en + t / 2]) if eje == "x" else ([en - t / 2, en + t / 2], [v - t / 2, v + t / 2])
        ax.plot(*p, color=TINTA, lw=0.7)


def alargar(a, b, w):
    """El muro que hace esquina con otro, hasta su cara de fuera."""
    if w["id"] == "M1" and w["espesor"] == 0.25:
        return a, b
    l = abs(b[0] - a[0]) + abs(b[1] - a[1])
    ux, uy, e = (b[0] - a[0]) / l, (b[1] - a[1]) / l, w["espesor"] / 2
    return (a[0] - ux * e, a[1] - uy * e), (b[0] + ux * e, b[1] + uy * e)


def planta(ax, m, pl, rotulos=(), ids=True, vigas_rot=True, titulo=None, xs=None, ys=None):
    ex, ey = ejes(m)
    xs, ys = xs or ex, ys or ey
    for f in forjados(m, pl):
        ax.add_patch(Polygon(f["contorno"], fc=HUESO, ec=GRIS, lw=0.5, alpha=0.75, zorder=1))
        if "direccion" in f:
            cx = sum(p[0] for p in f["contorno"]) / 4
            y0, y1 = min(p[1] for p in f["contorno"]), max(p[1] for p in f["contorno"])
            cx -= 0.3 * (max(p[0] for p in f["contorno"]) - cx) * 2
            c, d = (y0 + y1) / 2, (y1 - y0) * 0.22
            ax.annotate("", (cx, c - d), (cx, c + d), arrowprops=dict(arrowstyle="<->", lw=0.6, color=MUSGO, shrinkA=0, shrinkB=0), zorder=3)
        for h in f.get("huecos", []):
            ax.add_patch(Polygon(h, fc="white", ec=TINTA, lw=0.6, zorder=2))
            for a, b in ((0, 2), (1, 3)):
                ax.plot([h[a][0], h[b][0]], [h[a][1], h[b][1]], color=GRIS, lw=0.4, zorder=2)
    vistas = {}
    for v, s, a, b in vigas(m, pl):
        if s["forma"] == "I":
            ax.plot([a[0], b[0]], [a[1], b[1]], color=TINTA, lw=1.4, zorder=3)
        else:
            ax.add_patch(Polygon(banda(a, b, s["b"]), fc="white", ec=TINTA, lw=0.5, zorder=3))
        vistas.setdefault((s["id"], a[0] == b[0], a[0] if a[0] == b[0] else a[1]), []).append((a, b))
    if vigas_rot:
        for (sec, vert, k), tr in vistas.items():
            a, b = tr[0]
            txt = sec.lstrip("V").replace("x", " × ") if sec.startswith("V") else sec.replace("IPE", "IPE ")
            x, y = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
            ax.text(x + (0.28 if vert else 0), y + (0 if vert else 0.28), txt, rotation=90 if vert else 0, ha="left" if vert else "center",
                    va="center" if vert else "bottom", fontsize=7.5, color=MUSGO, zorder=6)
    for w, a, b in muros(m, pl):
        ax.add_patch(Polygon(banda(*alargar(a, b, w), w["espesor"]), fc="white", ec=TINTA, lw=0.8, hatch="/////", hatchcolor=GRIS, zorder=4))
    for p in m["pilares"]:
        if not en_planta(m, p, pl):
            continue
        pol, r, c = huella(m, p, pl)
        ax.add_patch(Polygon(pol, fc=TINTA, ec=TINTA, lw=0.4, zorder=5) if pol else Circle(c, r, fc=TINTA, ec=TINTA, zorder=5))
        if ids:
            ax.text(c[0] + 0.32, c[1] - 0.32, p["id"], fontsize=7.5, ha="left", va="top", zorder=7, bbox=dict(fc="white", ec="none", pad=0.6, alpha=0.85))
    for x, y, t in rotulos:
        ax.text(x, y, t, fontsize=7.5, ha="center", va="center", color=TINTA, zorder=6, linespacing=1.35)
    x0, x1, y0, y1 = xs[0], xs[-1], ys[0], ys[-1]
    k = max(x1 - x0, y1 - y0)
    cotas(ax, xs, "x", y0 - 0.075 * k - 0.3, 0.016 * k)
    cotas(ax, ys, "y", x0 - 0.075 * k - 0.3, 0.016 * k)
    ax.set_aspect("equal")
    ax.axis("off")
    ax.set_xlim(x0 - 0.15 * k - 0.4, x1 + 0.08 * k + 0.5)
    ax.set_ylim(y0 - 0.15 * k - 0.4, y1 + 0.06 * k + 0.3)
    if titulo:
        ax.set_title(titulo, fontsize=8.5, loc="left", color=TINTA, fontfamily="Inter", fontweight=500, pad=4)


def guardar(fig, nombre):
    fig.savefig(os.path.join(SAL, nombre + ".png"), dpi=300, facecolor="white")
    plt.close(fig)


def hoja(alto, cols=1, anchos=None, filas=1):
    fig, axs = plt.subplots(filas, cols, figsize=(16 * CM, alto * CM), gridspec_kw={"width_ratios": anchos} if anchos else None, squeeze=False)
    fig.subplots_adjust(left=0.005, right=0.995, bottom=0.01, top=0.94, wspace=0.03, hspace=0.12)
    return fig, axs


def lleno(ax, p, **k):
    ax.add_patch(Polygon(p, **{**dict(fc=HUESO, ec=TINTA, lw=0.6, zorder=2), **k}))


def rect(x0, z0, x1, z1):
    return [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]


def nivel(ax, x, z, t):
    ax.plot([x - 0.35, x], [z, z], color=GRIS, lw=0.5)
    ax.text(x - 0.45, z, t, ha="right", va="center", fontsize=7.5)


def terreno(ax, x0, x1, z=0.0):
    ax.plot([x0, x1], [z, z], color=GRIS, lw=0.8)


def fin(ax, x0, x1, z0, z1, titulo):
    ax.set_aspect("equal"); ax.axis("off"); ax.set_xlim(x0, x1); ax.set_ylim(z0, z1)
    ax.set_title(titulo, fontsize=8.5, loc="left", color=TINTA, fontweight=500, pad=4)


def todas():
    m = modelo("01a")
    fig, a = hoja(6.6)
    planta(a[0][0], m, "F1", [(3.6, 3, "Reticular\n25+5"), (9, 3, "Reticular"), (3, 9, "Reticular"), (9, 9, "Reticular")], titulo="Forjados 1, 2 y 3")
    guardar(fig, "01")

    m = modelo("02")
    fig, a = hoja(8.6)
    planta(a[0][0], m, "F1", [(8.25, 2.75, "Viguetas 25+5\nintereje 70"), (8.25, 8, "Viguetas 25+5\nintereje 70")], titulo="Forjados 1 a 5 (la flecha indica la dirección de las viguetas)")
    guardar(fig, "02")

    m = modelo("03")
    fig, a = hoja(10.5)
    planta(a[0][0], m, "F1", [(3, 2.5, "Maciza 25"), (8.5, 2.5, "Maciza 25"), (3, 7.8, "Maciza 25"), (9.4, 9.2, "Maciza 25"), (8.85, 6.7, "Hueco\n1,20 × 2,40")], titulo="Forjados 1 y 2")
    guardar(fig, "03")

    m = modelo("05")
    fig, a = hoja(8.6, 2)
    planta(a[0][0], m, "CIM", [(7.5, 0.75, "M1"), (14.25, 5.5, "M2"), (3, 10.25, "M3"), (0.9, 8.5, "M4"), (7.5, 8.25, "Núcleo")], titulo="Sótano (muros de 30 y núcleo de 25)")
    planta(a[0][1], m, "F1", [(3.6, 2.75, "Maciza 25"), (11.6, 2.75, "Maciza 25"), (3, 8.25, "Maciza 25")], titulo="Forjados 1 y 2")
    guardar(fig, "05")
    fig, a = hoja(6.6)
    ax = a[0][0]
    for x in (0, 15):
        lleno(ax, rect(x - 0.15, -3, x + 0.15, 0), hatch="/////", hatchcolor=GRIS, fc="white")
        lleno(ax, rect(x - 0.15, 0, x + 0.15, 6.4), fc="white")
    for x in (6.25, 8.75):
        lleno(ax, rect(x - 0.125, -3, x + 0.125, 6.4), hatch="/////", hatchcolor=GRIS, fc="white")
    for x in (5, 10):
        lleno(ax, rect(x - 0.2, -3, x + 0.2, 6.4), fc="white")
    for z, t in ((0, "Planta baja  ±0,00"), (3.2, "Forjado 1  +3,20"), (6.4, "Forjado 2  +6,40")):
        for p in ((-0.15, 6.375), (8.625, 15.15)):
            lleno(ax, rect(p[0], z - 0.25, p[1], z), zorder=3)
        nivel(ax, -1.3, z, t)
    nivel(ax, -1.3, -3, "Cimentación  −3,00")
    terreno(ax, -1.2, -0.15); terreno(ax, 15.15, 16.4)
    ax.text(16.5, -0.1, "Terreno", fontsize=7.5, va="top")
    fin(ax, -6.4, 19, -3.5, 7.2, "Sección por el núcleo")
    guardar(fig, "05s")

    m = modelo("06a")
    fig, a = hoja(8.6, 2)
    planta(a[0][0], m, "CIM", [(5.5, 2.7, "Losa de cimentación\ncanto 60"), (5.5, 10.35, "Muro de 25")], titulo="Cimentación")
    planta(a[0][1], m, "F1", [(2.75, 2.7, "Maciza 25"), (8.25, 2.7, "Maciza 25"), (5.5, 8.2, "Maciza 25")], titulo="Forjados 1, 2 y 3")
    guardar(fig, "06")

    m = modelo("07")
    fig, a = hoja(7.4, 3)
    for k, (pl, t) in enumerate((("F1", "Tramo 1: 50 × 30"), ("F2", "Tramo 2: 40 × 30"), ("F3", "Tramo 3: 30 × 30"))):
        ax = a[0][k]
        for (p, ox, oy) in (("P5", 0, 0.75), ("P2", 0, -0.35)):
            q = next(x for x in m["pilares"] if x["id"] == p)
            pol, _, _ = huella(m, q, pl)
            lleno(ax, [(x - q["x"] + ox, y - q["y"] + oy) for x, y in pol], fc=HUESO)
            ax.plot([ox], [oy], marker="o", ms=4, color=MUSGO, zorder=5)
            ax.plot([ox - 0.55, ox + 0.55], [oy, oy], color=GRIS, lw=0.5, ls=(0, (6, 3)))
            ax.plot([ox, ox], [oy - 0.12, oy + 0.62], color=GRIS, lw=0.5, ls=(0, (6, 3)))
            ax.text(ox - 0.5, oy + 0.06, p, fontsize=7.5)
        fin(ax, -0.62, 0.62, -0.55, 1.45, t)
    guardar(fig, "07")

    m = modelo("08b")
    fig, a = hoja(6.4, 2)
    planta(a[0][0], m, "F1", [(2.4, 5.9, "Interior\nmaciza 30"), (7.9, 2.7, "Terraza\nmaciza 20\na −0,25"), (7.9, 7.5, "Paño norte\nmaciza 20\na −0,10")], titulo="Forjado 1")
    planta(a[0][1], m, "F2", [(7.5, 2.5, "Maciza 25"), (5, 7.5, "Maciza 25"), (3, 2.6, "Pérgola\nencima (b)")], titulo="Forjado 2")
    guardar(fig, "08")
    fig, a = hoja(3.2, 2)
    for ax, y, (z2, d2), t in ((a[0][0], 2.5, (-0.25, 0.2), "Sección por la terraza (y = 2,50)"), (a[0][1], 7.5, (-0.1, 0.2), "Sección por el paño enrasado (y = 7,50)")):
        hv = 0.6 if y < 5 else 0.3
        lleno(ax, rect(0.15, -0.3, 2, 0)); lleno(ax, rect(1.85, -hv, 2.15, 0), fc="white", zorder=3); lleno(ax, rect(2.15, z2 - d2, 4, z2))
        ax.text(0.95, 0.07, "+3,00", fontsize=7.5, ha="center"); ax.text(3.2, z2 + 0.07, "+" + n(3 + z2), fontsize=7.5, ha="center")
        ax.text(0.95, -0.15, "30", fontsize=7.5, ha="center", va="center", zorder=5); ax.text(3.2, z2 - 0.1, "20", fontsize=7.5, ha="center", va="center", zorder=5)
        ax.text(2, -hv - 0.06, f"30 × {int(hv * 100)}", fontsize=7.5, ha="center", va="top", color=MUSGO)
        fin(ax, 0, 4.2, -0.95, 0.35, t)
    guardar(fig, "08s")

    m = modelo("09b")
    fig, a = hoja(8.4, 2, [1.05, 1])
    planta(a[0][0], m, "CUB", [(2.5, 2.5, "Faldón sur"), (2.5, 7.5, "Faldón norte")], titulo="Cubierta")
    ax = a[0][1]
    e, hv = 0.2, 0.4
    lleno(ax, [(-0.15, 2.955 - e), (5, 4.5 - e), (10.15, 2.955 - e), (10.15, 2.955), (5, 4.5), (-0.15, 2.955)])
    for y, z in ((0, 3), (5, 4.5), (10, 3)):
        lleno(ax, rect(y - 0.15, 0, y + 0.15, z - 0.2), fc="white", zorder=1)
        lleno(ax, rect(y - 0.15, z - hv, y + 0.15, z - 0.04), fc="white", zorder=3)
    terreno(ax, -0.8, 10.8)
    ax.text(5, 4.65, "+4,50", fontsize=7.5, ha="center", va="bottom"); ax.text(-0.3, 3.15, "+3,00", fontsize=7.5, ha="center", va="bottom")
    ax.text(2.2, 4.0, "30 %", fontsize=7.5, ha="center"); ax.text(10.3, 3.15, "+3,00", fontsize=7.5, ha="center", va="bottom"); ax.text(11.2, 0.05, "±0,00", fontsize=7.5)
    cotas(ax, [0, 5, 10], "x", -0.6, 0.2)
    fin(ax, -1.6, 12.6, -2.6, 7, "Sección transversal")
    guardar(fig, "09")

    m = modelo("10")
    fig, a = hoja(10.2, filas=2)
    ax = a[0][0]
    ex, ey = [0, 5, 12.5, 17.5], [0, 4]
    for f in forjados(m, "F1"):
        ax.add_patch(Polygon(f["contorno"], fc=HUESO, ec=GRIS, lw=0.5, alpha=0.75, zorder=1))
    for v, s, p, q in vigas(m, "F1"):
        ax.add_patch(Polygon(banda(p, q, s["b"]), fc="white", ec=TINTA, lw=0.5, zorder=3))
    for p in m["pilares"]:
        pol, _, c = huella(m, p, "F1")
        ax.add_patch(Polygon(pol, fc=TINTA, ec=TINTA, zorder=5))
        ax.text(c[0] + 0.32, c[1] - 0.32, p["id"], fontsize=7.5, ha="left", va="top", zorder=7, bbox=dict(fc="white", ec="none", pad=0.6, alpha=0.85))
    planta(ax, m, "F2", [(2.5, 2, "Nivel bajo\nmaciza 25"), (8.75, 2, "Rampa, maciza 25\npendiente 20 %"), (15, 2, "Nivel alto\nmaciza 25")], ids=False, vigas_rot=False, xs=ex, ys=ey, titulo="Planta (todas las vigas, 30 × 50)")
    ax = a[1][0]
    lleno(ax, rect(-0.15, 2.75, 5, 3)); lleno(ax, rect(12.5, 4.25, 17.65, 4.5)); lleno(ax, [(5, 2.75), (12.5, 4.25), (12.5, 4.5), (5, 3)])
    for x, z in ((0, 3), (5, 3), (12.5, 4.5), (17.5, 4.5)):
        lleno(ax, rect(x - 0.15, 0, x + 0.15, z - 0.5), fc="white", zorder=1); lleno(ax, rect(x - 0.15, z - 0.5, x + 0.15, z), fc="white", zorder=3)
    terreno(ax, -0.8, 18.4)
    ax.text(2.5, 3.12, "+3,00", fontsize=7.5, ha="center"); ax.text(15, 4.62, "+4,50", fontsize=7.5, ha="center"); ax.text(18.5, 0, "±0,00", fontsize=7.5, va="center")
    k = 17.5
    fin(ax, -0.15 * k - 0.4, 17.5 + 0.06 * k + 0.9, -0.5, 5.4, "Sección longitudinal")
    guardar(fig, "10")

    m = modelo("11")
    fig, a = hoja(9.6)
    planta(a[0][0], m, "F1", [(3.4, 2.5, "Viguetas 25+5"), (9.4, 2.5, "Viguetas 25+5"), (3.4, 7.5, "Viguetas 25+5"), (9.4, 7.5, "Viguetas 25+5")], titulo="Forjados 1 y 2 (pilares HEB 200)")
    guardar(fig, "11")


if __name__ == "__main__":
    todas()
