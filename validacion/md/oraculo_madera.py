"""
Fases MD e IN (docs/fem3d/madera.md §5): oráculo aparte de las comprobaciones de madera.

Escrito desde el texto del CTE DB SE-M (2019) y del DB SI (anejo E), sin mirar el código del programa:
flexión en los dos ejes con axil, pandeo, vuelco, cortante, torsión (con el módulo resistente exacto de
Saint-Venant, por su serie), la sección que queda tras el incendio con tres y con cuatro caras expuestas,
sin protección y con placa de yeso o tablero (la carbonización, integrada paso a paso en el tiempo), y la
fluencia de las flechas.

  .venv/Scripts/python.exe validacion/md/oraculo_madera.py
  escribe src/comprobaciones/__fixtures__/oraculo-madera.json
"""
import json
import math
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]

# Valores característicos (MPa; módulos en MPa; densidades en kg/m3), UNE-EN 338:2016 y UNE-EN 14080:2013
CLASES = {
    "C24": dict(fm=24, ft=14.5, fc=21, fv=4.0, E05=7400, rho=350, lam=False, beta_n=0.80),
    "GL28h": dict(fm=28, ft=22.3, fc=28, fv=3.5, E05=10500, rho=425, lam=True, beta_n=0.70),
    "D40": dict(fm=40, ft=24, fc=27, fv=4.2, E05=10900, rho=550, lam=False, beta_n=0.55),
}


def kh(c, x):
    if c["lam"]:
        return min((600 / x) ** 0.1, 1.1) if x < 600 else 1
    return min((150 / x) ** 0.2, 1.3) if x < 150 else 1


def w_torsion(b, h):
    """Módulo resistente a torsión exacto de un rectángulo: T / tau_max (serie de Saint-Venant)."""
    a, c = max(b, h), min(b, h)
    s_j = sum(math.tanh(n * math.pi * a / (2 * c)) / n**5 for n in range(1, 201, 2))
    J = a * c**3 * (1 / 3 - 64 * c / (math.pi**5 * a) * s_j)
    s_t = sum(1 / (n**2 * math.cosh(n * math.pi * a / (2 * c))) if n * math.pi * a / (2 * c) < 600 else 0 for n in range(1, 201, 2))
    # tau_max = G·theta·c·(1 − 8/π²·Σ 1/(n²·cosh(nπa/2c)))
    return J / (c * (1 - 8 / math.pi**2 * s_t))


def chi(c, L, d):
    lam = L / (d / math.sqrt(12))
    crit = math.pi**2 * c["E05"] / lam**2
    rel = math.sqrt(c["fc"] / crit)
    if rel <= 0.3:
        return rel, 1.0
    k = 0.5 * (1 + (0.1 if c["lam"] else 0.2) * (rel - 0.3) + rel**2)
    return rel, 1 / (k + math.sqrt(k**2 - rel**2))


def seccion(c, b, h, Lky, Lkz, lcr_sup, lcr_inf, N, Vy, Vz, T, My, Mz, k, kfi=None):
    """Los aprovechamientos: resistencia = característica · k (· kfi en incendio)."""
    fuego = kfi is not None
    f = k * (kfi or 1)
    fmy, fmz = f * c["fm"] * (1 if fuego else kh(c, h)), f * c["fm"] * (1 if fuego else kh(c, b))
    ft, fc, fv = f * c["ft"], f * c["fc"], f * c["fv"]
    A = b * h
    smy, smz, sn = abs(My) * 1e6 * 6 / (b * h**2), abs(Mz) * 1e6 * 6 / (h * b**2), abs(N) * 1e3 / A
    combi = max(smy / fmy + 0.7 * smz / fmz, 0.7 * smy / fmy + smz / fmz)
    r = {}
    (rely, cy), (relz, cz) = chi(c, Lky, h), chi(c, Lkz, b)
    lcr = lcr_sup if My >= 0 else lcr_inf
    kcrit = 1.0
    if lcr > 0:
        s_crit = 0.78 * c["E05"] * b**2 / ((lcr + 2 * h) * h)
        relm = math.sqrt(c["fm"] / s_crit)
        kcrit = 1.0 if relm <= 0.75 else (1.56 - 0.75 * relm if relm <= 1.4 else 1 / relm**2)
    if N > 0:
        r["flexotraccion"] = sn / ft + combi
    elif N < 0:
        r["flexocompresion"] = (sn / fc) ** 2 + combi
        if rely > 0.3 or relz > 0.3:
            r["pandeo-y"] = sn / (cy * fc) + smy / fmy + 0.7 * smz / fmz
            r["pandeo-z"] = sn / (cz * fc) + 0.7 * smy / fmy + smz / fmz
    elif My or Mz:
        r["flexion"] = combi
    if My and lcr > 0:
        r["vuelco"] = (smy / (kcrit * fmy)) ** 2 + sn / (cz * fc) if N < 0 else smy / (kcrit * fmy)
    if T:
        forma = min(1 + 0.15 * max(b, h) / min(b, h), 2.0)
        r["torsion"] = abs(T) * 1e6 / w_torsion(b, h) / (forma * fv)
    if not fuego:
        for id_, V in (("cortante-z", Vz), ("cortante-y", Vy)):
            if V:
                r[id_] = 1.5 * abs(V) * 1e3 / (0.67 * A) / fv
        if T and (Vy or Vz):
            r["cortante-torsion"] = r["torsion"] + max(r.get("cortante-z", 0), r.get("cortante-y", 0))
    return r


def carbon(beta, t, prot):
    """Profundidad carbonizada: integrando la velocidad de E.2.3 minuto a minuto (fino)."""
    if prot is None:
        tch = tf = 0.0
        k2 = 1.0
    elif prot["tipo"] == "yeso":
        tch = max(0.0, 2.8 * prot["espesor"] - (23 if prot.get("juntasAbiertas") else 14))
        tf = max(tch, prot["fallo"]) if prot.get("fallo") and prot.get("clase") == "F" else tch
        k2 = 1 - 0.018 * prot["espesor"]
    else:
        b0 = (1.0 if prot.get("clase") == "contrachapado" else 0.9) * math.sqrt(450 / prot.get("densidad", 450)) * max(math.sqrt(20 / prot["espesor"]), 1)
        tch = tf = prot["espesor"] / b0
        k2 = 1.0
    d, x, n = 0.0, 0.0, 20000
    dt = t / n
    lento = prot is None
    for i in range(n):
        x = (i + 0.5) * dt
        if x <= tch:
            v = 0.0
        elif x <= tf:
            v = k2 * beta
        else:
            # Al doble, hasta 25 mm o hasta alcanzar a la superficie sin proteger; después, al normal
            if not lento and d >= min(25.0, beta * x):
                lento = True
            v = beta if lento else 2 * beta
        d += v * dt
    # k0: lineal hasta 1 en 20 min o, si la carbonización empieza más tarde, en tch
    tope = tch if tch > 20 else 20
    return d, min(1.0, t / tope), tch, tf


def main():
    casos = []
    secciones = [("C24", 100, 200, 3000, 3000), ("GL28h", 140, 600, 6000, 2500), ("D40", 180, 120, 2800, 2800), ("GL28h", 90, 360, 8000, 8000), ("C24", 60, 240, 4000, 1000)]
    esfuerzos = [
        (-20, 1.5, 6, 0.1, 5, 0.6), (15, -0.8, -4, 0, -3, 0.5), (0, 0, 8, 0.2, 6, 0), (0, 0.5, 0, 0, 0, -0.7),
        (-60, 0, 0, 0, 0, 0), (-10, 0, 3, 0, -7, 0), (40, 0, 0, 0, 0, 0), (-5, 2, 2, 0.3, 2, 1.2),
    ]
    for clase, b, h, Ly, Lz in secciones:
        c = CLASES[clase]
        for ls, li in ((0, 0), (Lz, Lz), (0, 2 * Lz)):
            for e in esfuerzos:
                for k in (0.8 / (1.25 if c["lam"] else 1.3), 1.1):
                    casos.append(dict(clase=clase, b=b, h=h, Lky=Ly, Lkz=Lz, lcrSup=ls, lcrInf=li, e=e, k=k, filas=seccion(c, b, h, Ly, Lz, ls, li, *e, k)))
    incendio = []
    protecciones = [None, dict(tipo="yeso", espesor=12.5), dict(tipo="yeso", espesor=25, juntasAbiertas=True), dict(tipo="yeso", clase="F", espesor=15, fallo=45), dict(tipo="yeso", clase="F", espesor=30, fallo=95), dict(tipo="tablero", espesor=22), dict(tipo="tablero", clase="contrachapado", espesor=15, densidad=600)]
    for clase, b, h, Ly, Lz in (("C24", 160, 240, 4000, 4000), ("GL28h", 200, 480, 5000, 5000), ("D40", 180, 180, 3000, 3000)):
        c = CLASES[clase]
        for caras in (3, 4):
            for prot in protecciones:
                for t in (15, 30, 60, 90, 120):
                    d, k0, tch, tf = carbon(c["beta_n"], t, prot)
                    q = d + 7 * k0
                    br, hr = b - 2 * q, h - (caras - 2) * q
                    x = dict(clase=clase, b=b, h=h, caras=caras, proteccion=prot, t=t, def_=q, br=br, hr=hr)
                    if br > 0 and hr > 0:
                        e = (-15, 0, 0, 0.05, 6, 0.4)
                        x.update(L=Lz, e=e, filas=seccion(c, br, hr, Ly, Lz, Lz, Lz, *e, 1.0, 1.15 if c["lam"] else 1.25))
                    incendio.append(x)
    # Fluencia (DB SE-M 7.1): biapoyada con carga uniforme, flecha elástica con cortante (rectangular)
    E, G, b, h, L = 11000.0, 690.0, 100.0, 220.0, 4200.0
    I, Av = b * h**3 / 12, b * h * 5 / 6
    d1 = 5 * L**4 / (384 * E * I) + L**2 / (8 * G * Av)  # mm por N/mm
    pp, cm, q, psi2 = 0.09, 0.6, 1.2, 0.3
    kdef = {1: 0.6, 2: 0.8, 3: 2.0}
    fluencia = dict(E=E, G=G, b=b, h=h, L=L, pp=pp, cm=cm, q=q, psi2=psi2, clases={})
    for cs, kd in kdef.items():
        # Cada carga, su instantánea; la diferida, kdef·(permanentes) + psi2·kdef·(variable)
        dif = kd * (pp + cm) * d1 + psi2 * kd * q * d1
        fluencia["clases"][cs] = dict(integridad=(cm + q) * d1 + dif, confort=q * d1, apariencia=(pp + cm + psi2 * q) * d1 + dif)
    salida = RAIZ / "src" / "comprobaciones" / "__fixtures__" / "oraculo-madera.json"
    salida.write_text(json.dumps(dict(seccion=casos, incendio=incendio, fluencia=fluencia), ensure_ascii=False) + "\n", encoding="utf-8", newline="")
    print(len(casos), "secciones,", len(incendio), "incendios")


main()
