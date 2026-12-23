"""Revisa con ezdxf los DXF de los planos: errores, escala de cada ventana y lo que miden sus cotas.

.venv/Scripts/python.exe validacion/pl/auditar.py planos.dxf...
"""
import ezdxf,sys
for f in sys.argv[1:]:
    d=ezdxf.readfile(f); a=d.audit(); print(f[-24:],'errores',len(a.errors),'arreglos',len(a.fixes),[str(e.message) for e in a.errors[:5]])
    for l in d.layouts: print(' ',l.name,len(l),[ (v.dxf.id, round(v.dxf.view_height/v.dxf.height*1000,3)) for v in l.query('VIEWPORT')])
    for c in d.modelspace().query('DIMENSION')[:3]: print('  cota',c.get_measurement(),c.dxf.text)
