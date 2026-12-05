"""
Fase AE (docs/fem3d/acero.md): oráculo independiente de las comprobaciones de acero.

No usa nada de Concreta ni del repositorio: las propiedades de los perfiles están copiadas a mano del
catálogo de ArcelorMittal («Sections and Merchant Bars») y las fórmulas, escritas aparte del texto
del Eurocódigo 3 (EN 1993-1-1), que es el del Código Estructural, Anejo 22:

  - resistencia de la sección: Nc,Rd, Nt,Rd, Mc,Rd (clases 1 y 2, plástica), Vc,Rd (§6.2.3-6.2.6);
  - pandeo por flexión: curvas de la tabla 6.2 y χ de §6.3.1.2;
  - vuelco: Mcr de la fórmula de tres factores (con la altura de la carga, C2·zg) y χLT del caso de
    los laminados (§6.3.2.3: λLT,0 = 0,4, β = 0,75, χLT ≤ 1/λ²), el del módulo de vigas;
  - flexocompresión por el método 2 (Anejo B, tablas B.1 y B.2) con Cmy = Cmz = CmLT = 1 y χLT por el
    caso general (§6.3.2.2) con las curvas de la tabla 6.5, que es lo que el módulo de pilares dice
    que hace (del lado seguro);
  - la torsión uniforme: τ = T·t/It.

Escribe `oraculo-acero.json`, que compara `src/comprobaciones/oraculo-acero.test.ts`.

    python3 validacion/ae/oraculo_acero.py
"""
import json
import math
import os

E = 210000.0
G = 81000.0
GM0 = 1.05
GM1 = 1.05

# h, b, tw, tf, r [mm]; A [cm2]; Iy, Iz, It [cm4]; Wply, Wplz [cm3]; Iw [cm6]; Avz [cm2]
PERFILES = {
    "IPE 300": dict(h=300, b=150, tw=7.1, tf=10.7, r=15, A=53.81, Iy=8356, Iz=603.8, It=20.12, Wply=628.4, Wplz=125.2, Iw=125.9e3, Avz=25.68),
    "IPE 500": dict(h=500, b=200, tw=10.2, tf=16.0, r=21, A=115.5, Iy=48200, Iz=2142, It=89.29, Wply=2194, Wplz=335.9, Iw=1249e3, Avz=59.87),
    "HEB 200": dict(h=200, b=200, tw=9.0, tf=15.0, r=18, A=78.08, Iy=5696, Iz=2003, It=59.28, Wply=642.5, Wplz=305.8, Iw=171.1e3, Avz=24.83),
    "HEA 240": dict(h=230, b=240, tw=7.5, tf=12.0, r=21, A=76.84, Iy=7763, Iz=2769, It=41.55, Wply=744.6, Wplz=351.7, Iw=328.5e3, Avz=25.18),
}


def fy_de(grado, t):
    return (275.0 if grado == "S275" else 355.0) - (10.0 if t > 16 else 0.0)


def chi_pandeo(lam, alfa):
    if lam <= 0.2:
        return 1.0
    phi = 0.5 * (1 + alfa * (lam - 0.2) + lam * lam)
    return min(1.0, 1.0 / (phi + math.sqrt(phi * phi - lam * lam)))


def curvas_pandeo(p):
    # Tabla 6.2, laminados en I, S235 a S420
    if p["h"] / p["b"] > 1.2:
        return 0.21, 0.34  # a, b (tf <= 40)
    return 0.34, 0.49  # b, c (tf <= 100)


def alfa_vuelco(p):
    # Tabla 6.5, laminados en I
    return 0.34 if p["h"] / p["b"] <= 2 else 0.49


def mcr(p, L, C1, C2zg=0.0):
    """N·mm, con L en mm."""
    Iz, It, Iw = p["Iz"] * 1e4, p["It"] * 1e4, p["Iw"] * 1e6
    n = math.pi ** 2 * E * Iz / L ** 2
    return C1 * n * (math.sqrt(Iw / Iz + L ** 2 * G * It / (math.pi ** 2 * E * Iz) + C2zg ** 2) - C2zg)


def chi_vuelco_laminados(lam, alfa):
    if lam <= 0.4:
        return 1.0
    beta = 0.75
    phi = 0.5 * (1 + alfa * (lam - 0.4) + beta * lam * lam)
    return min(1.0, 1.0 / lam ** 2, 1.0 / (phi + math.sqrt(phi * phi - beta * lam * lam)))


def pilar(nombre, grado, L, by, bz, N, My, Mz):
    """N de compresión [kN], My y Mz [kN·m], L [m]."""
    p = PERFILES[nombre]
    fy = fy_de(grado, p["tf"])
    A = p["A"] * 100
    NRk = A * fy
    MyRk = p["Wply"] * 1e3 * fy
    MzRk = p["Wplz"] * 1e3 * fy
    l1 = math.pi * math.sqrt(E / fy)
    iy = math.sqrt(p["Iy"] / p["A"]) * 10
    iz = math.sqrt(p["Iz"] / p["A"]) * 10
    ly = by * L * 1000 / iy / l1
    lz = bz * L * 1000 / iz / l1
    ay, az = curvas_pandeo(p)
    cy, cz = chi_pandeo(ly, ay), chi_pandeo(lz, az)
    # Vuelco entre plantas con momento uniforme (C1 = 1), caso general con las curvas de los laminados
    M_cr = mcr(p, L * 1000, 1.0)
    lLT = math.sqrt(MyRk / M_cr)
    cLT = chi_pandeo(lLT, alfa_vuelco(p)) if My > 0 else 1.0
    # Método 2, Cm = 1
    Ned, Myd, Mzd = N * 1e3, My * 1e6, Mz * 1e6
    ny = Ned / (cy * NRk / GM1)
    nz = Ned / (cz * NRk / GM1)
    kyy = min(1 + (ly - 0.2) * ny, 1 + 0.8 * ny)
    kzz = min(1 + (2 * lz - 0.6) * nz, 1 + 1.4 * nz)
    kyz = 0.6 * kzz
    CmLT = 1.0
    if lz >= 0.4:
        kzy = max(1 - 0.1 * lz * nz / (CmLT - 0.25), 1 - 0.1 * nz / (CmLT - 0.25))
    else:
        kzy = min(0.6 + lz, 1 - 0.1 * lz * nz / (CmLT - 0.25))
    int1 = ny + kyy * Myd / (cLT * MyRk / GM1) + kyz * Mzd / (MzRk / GM1)
    int2 = nz + kzy * Myd / (cLT * MyRk / GM1) + kzz * Mzd / (MzRk / GM1)
    return dict(
        perfil=nombre, grado=grado, L=L, betaY=by, betaZ=bz, N=N, My=My, Mz=Mz,
        NRd=NRk / GM0 / 1e3, MyRd=MyRk / GM0 / 1e6, MzRd=MzRk / GM0 / 1e6,
        lambdaY=ly, lambdaZ=lz, chiY=cy, chiZ=cz, NbRdY=cy * NRk / GM1 / 1e3, NbRdZ=cz * NRk / GM1 / 1e3,
        Mcr=M_cr / 1e6, chiLT=cLT, int1=int1, int2=int2,
    )


def tirante(nombre, grado, N, My, Mz, Vy, Vz, T):
    p = PERFILES[nombre]
    fy = fy_de(grado, p["tf"])
    A = p["A"] * 100
    NtRd = A * fy / GM0 / 1e3
    MyRd = p["Wply"] * 1e3 * fy / GM0 / 1e6
    MzRd = p["Wplz"] * 1e3 * fy / GM0 / 1e6
    tau = fy / math.sqrt(3) / GM0
    Avy = A - (p["h"] - 2 * p["tf"]) * p["tw"]
    return dict(
        perfil=nombre, grado=grado, N=N, My=My, Mz=Mz, Vy=Vy, Vz=Vz, T=T,
        NtRd=NtRd, flexotraccion=N / NtRd + My / MyRd + Mz / MzRd,
        VcRdZ=p["Avz"] * 100 * tau / 1e3, VcRdY=Avy * tau / 1e3,
        tauT=T * 1e6 * max(p["tf"], p["tw"]) / (p["It"] * 1e4), tauRd=tau,
    )


def viga(nombre, grado, L, C1, carga_arriba):
    p = PERFILES[nombre]
    fy = fy_de(grado, p["tf"])
    MRk = p["Wply"] * 1e3 * fy
    M_cr = mcr(p, L * 1000, C1, 0.454 * p["h"] / 2 if carga_arriba else 0.0)
    lam = math.sqrt(MRk / M_cr)
    c = chi_vuelco_laminados(lam, alfa_vuelco(p))
    tau = fy / math.sqrt(3) / GM0
    return dict(
        perfil=nombre, grado=grado, L=L, C1=C1, cargaArriba=carga_arriba,
        McRd=MRk / GM0 / 1e6, VcRd=p["Avz"] * 100 * tau / 1e3,
        Mcr=M_cr / 1e6, lambdaLT=lam, chiLT=c, MbRd=c * MRk / GM1 / 1e6,
    )


def c1_tabla():
    """
    C1 de tablas (ENV 1993-1-1, tablas F.1.1 y F.1.2, k = 1; CTE DB SE-A, tabla 6.7) y la ley de cada
    caso en cinco puntos. La biempotrada con carga uniforme, de Serna et al. (2006), por elementos
    finitos: el 1,285 de la tabla F.1.2 es la mitad, referido a otro momento.
    """
    lineal = lambda psi: [1 + (psi - 1) * x for x in (0, 0.25, 0.5, 0.75, 1)]
    parab = lambda m0: [m0 + 4 * (1 - m0) * x * (1 - x) if m0 <= 0 else 0 for x in (0, 0.25, 0.5, 0.75, 1)]
    return [
        dict(caso="momento uniforme", cinco=lineal(1), C1=1.0),
        dict(caso="lineal, psi = 0,5", cinco=lineal(0.5), C1=1.323),
        dict(caso="lineal, psi = 0", cinco=lineal(0), C1=1.879),
        dict(caso="lineal, psi = -0,5", cinco=lineal(-0.5), C1=2.704),
        dict(caso="carga uniforme entre horquillas", cinco=parab(0), C1=1.132),
        dict(caso="puntual en el centro", cinco=[0, 0.5, 1, 0.5, 0], C1=1.365),
        # biempotrada con carga uniforme: -1 en los extremos, +0,5 en el centro
        dict(caso="biempotrada, carga uniforme", cinco=[-1 + 6 * x * (1 - x) for x in (0, 0.25, 0.5, 0.75, 1)], C1=2.578),
    ]


def main():
    datos = dict(
        nota="Escrito por validacion/ae/oraculo_acero.py: no editar a mano.",
        pilares=[
            pilar("HEB 200", "S275", 4.0, 1, 1, 800, 40, 10),
            pilar("IPE 300", "S275", 3.5, 1, 1, 300, 50, 0),
            pilar("HEA 240", "S355", 5.0, 1, 1, 1000, 0, 0),
            pilar("IPE 500", "S355", 6.0, 1, 0.5, 500, 150, 5),
            pilar("HEB 200", "S355", 3.0, 2, 1, 400, 30, 20),
        ],
        tirantes=[
            tirante("IPE 300", "S275", 400, 30, 5, 10, 120, 0.5),
            tirante("HEB 200", "S355", 900, 0, 0, 0, 0, 0),
            tirante("HEA 240", "S275", 200, 60, 20, 40, 80, 1.2),
        ],
        vigas=[
            viga("IPE 300", "S275", 5.0, 1.13, True),
            viga("IPE 500", "S355", 6.0, 1.0, False),
            viga("HEB 200", "S275", 8.0, 2.5, False),
            viga("HEA 240", "S275", 4.0, 1.36, True),
            viga("IPE 300", "S355", 1.5, 1.0, False),
        ],
        c1=c1_tabla(),
    )
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "oraculo-acero.json"), "w", encoding="utf-8", newline="") as f:
        json.dump(datos, f, indent=1, ensure_ascii=False)
        f.write("\n")
    print(f"{len(datos['pilares'])} pilares, {len(datos['tirantes'])} tirantes, {len(datos['vigas'])} vigas y {len(datos['c1'])} leyes")


main()
