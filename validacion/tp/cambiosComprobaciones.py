"""TP: lo que cambia en las referencias congeladas de las comprobaciones frente a las de un commit.

    python validacion/tp/cambiosComprobaciones.py [commit]      por defecto, HEAD

Por fichero y modelo: los veredictos que cambian (`cumple`), los textos que cambian (el armado propuesto, la
fila que manda) y los números: cuántos cambian y el mayor cambio de un aprovechamiento.
"""
import json
import subprocess
import sys

COMMIT = sys.argv[1] if len(sys.argv) > 1 else "HEAD"
FICHEROS = ["co1", "co2", "co3", "co4", "li5", "mu3", "mu4"]


def hojas(x, ruta=""):
    if isinstance(x, dict):
        for k, v in x.items():
            yield from hojas(v, f"{ruta}.{k}")
    elif isinstance(x, list):
        for i, v in enumerate(x):
            yield from hojas(v, f"{ruta}[{i}]")
    else:
        yield ruta, x


for n in FICHEROS:
    f = f"src/comprobaciones/__fixtures__/congelado-{n}.json"
    a = json.loads(subprocess.run(["git", "show", f"{COMMIT}:{f}"], capture_output=True, check=True).stdout)
    b = json.load(open(f, encoding="utf8"))
    print(f"\n## {n}")
    for m in b:
        ha = dict(hojas(a.get(m)))
        hb = dict(hojas(b[m]))
        nuevas = [r for r in hb if r not in ha]
        quitadas = [r for r in ha if r not in hb]
        numeros, mayor, quien, textos, veredictos = 0, 0.0, "", [], []
        for r, v in hb.items():
            if r not in ha or ha[r] == v:
                continue
            w = ha[r]
            if isinstance(v, bool) or isinstance(w, bool):
                veredictos.append(f"{r}: {w} -> {v}")
            elif isinstance(v, (int, float)) and isinstance(w, (int, float)):
                numeros += 1
                if "aprovechamiento" in r or "utilizacion" in r:
                    d = abs(v - w)
                    if d > mayor:
                        mayor, quien = d, f"{r}: {w:.4f} -> {v:.4f}"
            else:
                textos.append(f"{r}: {w} -> {v}")
        if not (numeros or textos or veredictos or nuevas or quitadas):
            print(f"{m}: igual")
            continue
        print(f"{m}: {numeros} números cambian; mayor cambio de un aprovechamiento {mayor:.4f} ({quien}); hojas nuevas {len(nuevas)}, quitadas {len(quitadas)}")
        for t in veredictos:
            print(f"  VEREDICTO {t}")
        for t in textos[:12]:
            print(f"  {t}")
        if len(textos) > 12:
            print(f"  … y {len(textos) - 12} textos más")
        for t in (nuevas + quitadas)[:6]:
            print(f"  {'+' if t in nuevas else '-'} {t}")


# Pilares (CO1) y vigas (CO2), fila a fila por su id, en las piezas con el mismo armado
print("\n## co1 y co2, por fila, con el mismo armado")
for n, clave, nombre in [("co1", "tramos", lambda t: f"{t['pilar']}/{t['planta']}"), ("co2", "vanos", lambda t: f"{t['viga']}/{t['vano']}")]:
    f = f"src/comprobaciones/__fixtures__/congelado-{n}.json"
    a = json.loads(subprocess.run(["git", "show", f"{COMMIT}:{f}"], capture_output=True, check=True).stdout)
    b = json.load(open(f, encoding="utf8"))
    for m in b:
        sube, baja, armado = (0.0, ""), (0.0, ""), 0
        for x, y in zip(a[m][clave], b[m][clave]):
            if x.get("texto") != y.get("texto"):
                armado += 1
                continue
            fx = {r["id"]: r.get("aprovechamiento") for r in x.get("filas", [])}
            for r in y.get("filas", []):
                u, v = fx.get(r["id"]), r.get("aprovechamiento")
                if u is None or v is None:
                    continue
                if v - u > sube[0]:
                    sube = (v - u, f"{nombre(y)} {r['id']} {u:.4f} -> {v:.4f}")
                if u - v > baja[0]:
                    baja = (u - v, f"{nombre(y)} {r['id']} {u:.4f} -> {v:.4f}")
        print(f"{n} {m}: armado distinto en {armado}; mayor subida {sube[1] or '—'}; mayor bajada {baja[1] or '—'}")
