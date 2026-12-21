"""A4-16, contraste propio (§15.1): M/MRd(N) de cada sección con una integración independiente.

  ORACULO=1 bun docs/fem3d/auditoria-4/l4/vigasTirante.ts > filas.txt
  python -I docs/fem3d/auditoria-4/l4/seccionPropia.py filas.txt [εud]

εud, el alargamiento máximo del acero: 0,010 por defecto (el pivote A del módulo de vigas); 1, sin límite
(la rama horizontal del CE A19 §3.2.7(2)b, la de la flexotracción del programa).

Parábola-rectángulo del CE (εc2 = 2 ‰, εcu = 3,5 ‰) integrada a mano en tiras, acero bilineal
horizontal con el límite de 10 ‰ (pivote A, como el módulo), hormigón desplazado descontado.
Para cada N, MRd es el máximo momento del dominio con ese axil: se barre la deformación de la
sección (pivote A y B) y se interpola en N.
"""
import json, sys
import numpy as np

B, H = 300.0, 500.0
FCD = 25 / 1.5
FYD = 500 / 1.15
ES = 200000.0
EC2, ECU = 0.002, 0.0035
ESU = float(sys.argv[2]) if len(sys.argv) > 2 else 0.010
NT = 2000
t = (np.arange(NT) + 0.5) / NT


def sc(e):
    e = np.clip(e, 0, None)
    return np.where(e < EC2, FCD * (1 - (1 - e / EC2) ** 2), np.where(e <= ECU, FCD, FCD))


def ss(e):
    return np.clip(ES * e, -FYD, FYD)


def dominio(ys, As):
    """Pares (N tracción +, M respecto al centro) de la frontera, con la cara comprimida arriba (y desde arriba)."""
    d = ys.max()
    pares = []
    # pivote A: acero inferior a 10 ‰, la fibra de arriba de −10 ‰ (todo traccionado) a 3,5 ‰
    for etop in np.linspace(-ESU, ECU, 3000):
        eb = ESU  # alargamiento positivo en tracción en la fibra de la armadura más baja
        # deformación (compresión +) lineal: e(y) = etop - (etop + eb) * y / d
        e = lambda y: etop - (etop + eb) * y / d
        if etop <= 0:
            Cc, Mc = 0.0, 0.0
        else:
            x = etop * d / (etop + eb)
            sig = sc(etop * (1 - t))
            Cc = B * x * sig.mean()
            Mc = B * x * (H / 2 * sig.mean() - x * (sig * t).mean())
        es_ = e(ys)
        Fs = As * (ss(es_) - np.where(es_ > 0, sc(es_), 0))
        N = -(Cc + Fs.sum()) / 1000
        M = (Mc + (Fs * (H / 2 - ys)).sum()) / 1e6
        pares.append((N, M))
    # pivote B: fibra de arriba a 3,5 ‰, la armadura de abajo de 10 ‰ a 0
    for x in np.linspace(ECU * d / (ECU + ESU), d, 3000):
        e = lambda y: ECU * (1 - y / x)
        sig = sc(ECU * (1 - t))
        Cc = B * x * sig.mean()
        Mc = B * x * (H / 2 * sig.mean() - x * (sig * t).mean())
        es_ = e(ys)
        Fs = As * (ss(es_) - np.where(es_ > 0, sc(es_), 0))
        N = -(Cc + Fs.sum()) / 1000
        M = (Mc + (Fs * (H / 2 - ys)).sum()) / 1e6
        pares.append((N, M))
    pares.sort()
    return np.array(pares)


filas = [json.loads(l) for l in open(sys.argv[1], encoding="utf-8") if l.startswith("[")]
grupos = {}
for f in filas:
    grupos.setdefault((f[0], f[1]), []).append(f)
cache = {}
for k, g in grupos.items():
    peor = None
    for p, vid, s, N, M, cs, di, nsup, dsup, ninf, dinf, prog in g:
        if M >= 0:  # tracciona abajo: comprimida arriba con la superior a cs
            ys = np.array([cs, di]); As = np.pi / 4 * np.array([nsup * dsup**2, ninf * dinf**2])
        else:
            ys = np.array([H - di, H - cs]); As = np.pi / 4 * np.array([ninf * dinf**2, nsup * dsup**2])
        clave = (tuple(ys), tuple(As))
        if clave not in cache:
            cache[clave] = dominio(ys, As)
        dm = cache[clave]
        mrd = np.interp(N, dm[:, 0], dm[:, 1])
        u = abs(M) / mrd
        if peor is None or u > peor[0]:
            peor = (u, s, N, M, mrd, prog)
    print(k, "propio %.5f" % peor[0], "programa en ese punto %.5f" % peor[5], "s %.3f N %.2f M %.2f MRd %.2f" % peor[1:5])
