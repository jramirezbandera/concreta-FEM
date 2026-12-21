"""TP: por tramo, el cortante solo frente a los cercos con torsión (base y J ×0,1 con el mismo armado).
   python validacion/tp/cortante.py <base.json> <j01.json>"""
import json, sys
b = json.load(open(sys.argv[1])); j = json.load(open(sys.argv[2]))
def cort(f):
    v = [f.get(k) for k in ("cortante-esviado", "cortante") if f.get(k) is not None]
    return max(v) if v else None
n = 0
for k, t in b["propuesto"]["tramos"].items():
    c = j["conArmadoBase"]["tramos"].get(k)
    if not c or "torsion-cercos" not in t["filas"]: continue
    n += 1
    tb, tj = t["filas"].get("torsion-cercos"), c["filas"].get("torsion-cercos")
    print(f"{k:10s} cortante solo {cort(t['filas']) or 0:.2f} | cercos con torsión: J entera {tb:.2f}, J x0,1 {('%.2f' % tj) if tj is not None else 'no se arma'} | aprov. del tramo {t['aprov']:.2f} -> {c['aprov']:.2f}")
print(n, "tramos con la torsión armada en la base")
