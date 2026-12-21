"""Run from repository root with Python, numpy, OpenSeesPy and Bun."""
import os
import subprocess
import json
import numpy as np
import openseespy.opensees as ops
from pathlib import Path

ops.wipe()
ops.uniaxialMaterial('Concrete01', 1, -16.7, -.002, -16.7, -.0035)
ops.uniaxialMaterial('Steel01', 2, 500/1.15, 200000., 0.)
def curve(tag, last):
    ops.testUniaxialMaterial(tag)
    eps = np.linspace(0, last, 7001)
    stress = []
    for e in eps:
        ops.setStrain(float(e))
        stress.append(abs(ops.getStress()))
    return lambda x: np.interp(x, abs(eps), stress)

concrete = curve(1, -.0035)
steel = curve(2, .007)
rows = subprocess.check_output(['bun', str(Path(__file__).with_name('vigasTirante.ts'))],
                               env=dict(os.environ, ORACULO='1')).decode()
groups = {}
for row in rows.splitlines():
    if row.startswith('['):
        p, name, s, n, m, cs, di, ns, ds, ni, diabar, program = json.loads(row)
        groups.setdefault((p, name), []).append([s,n,m,cs,di,ns,ds,ni,diabar,program])

# Integrate the compressed depth in strips of equal relative thickness.
t = (np.arange(4096)+.5)/4096
stress = concrete(.0035*(1-t))
for key, data in groups.items():
    s,n,m,cs,di,ns,ds,ni,dia,program = np.array(data).T
    y = np.where(m>=0, [cs,di], [500-cs,500-di])
    area = np.pi/4*np.array([ns*ds**2,ni*dia**2])
    lo, hi = np.zeros_like(n), np.full_like(n,500)
    for _ in range(48):
        x = (lo+hi)/2
        e = .0035*(1-y/x)
        fs = area*(np.sign(e)*steel(abs(e))-concrete(e))
        residual = 1000*n + fs.sum(axis=0) + 300*x*stress.mean()
        hi = np.where(residual>0,x,hi)
        lo = np.where(residual>0,lo,x)
    assert max(abs(residual)) < .01
    mr = (300*x*(250*stress.mean()-x*(stress*t).mean())+(fs*(250-y)).sum(axis=0))/1e6
    assert min(mr)>0
    u = abs(m)/mr
    i = u.argmax()
    # The program also checks stations outside this uniform grid.
    assert u[i] <= program[i] + .001 and u[i] < 1
    print(key,round(program[i],5),len(n),'s N M MRd ratio',*[round(float(a[i]),5) for a in (s,n,m,mr,u)])
