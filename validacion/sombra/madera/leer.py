"""Listado de CYPE 3D (texto, pasado a UTF-8) a JSON: nudos, barras, secciones, cargas, y por hipótesis
los desplazamientos, las reacciones y los esfuerzos de cada barra.

    .venv/Scripts/python.exe -I validacion/sombra/madera/leer.py <NN>    # lee <NN>.u8 y escribe <NN>.json en la carpeta actual

Los listados y los JSON no se suben (validacion/sombra/*/.datos/).
"""
import re,json,sys
sys.stdout.reconfigure(encoding="utf-8")
F=sys.argv[1]; L=open(F+".u8",encoding="utf-8",errors="replace").read().replace("\r","").split("\n")
C=lambda l:[c.strip() for c in l.strip().strip("|").split("|")] if l.strip().startswith("|") else None
num=lambda t: float(t) if re.fullmatch(r"-?\d+(\.\d+)?",t) else None
sec="";o=dict(nudos={},barras={},secciones={},cargas=[],desp={},reac={},esf={})
perfil_ref={};ref=None;nid=hip=bar=None
KEY=[("Nudos","nudos"),("Descripción","desc"),("Características mecánicas","caract"),("Cargas en barras","cargas"),("Desplazamientos de los nudos, por hipótesis","desp"),("Reacciones en los nudos, por hipótesis","reac"),("Esfuerzos en barras, por hipótesis","esf")]
for l in L:
    if "....." in l: continue
    s=l.strip().strip("|").strip()
    for k,v in KEY:
        if s==k and l.strip().startswith("|"): sec=v
    m=re.match(r"\s?(\d(?:\.\d)*)\.? [A-ZÁÉÍÓÚ]",l)
    if m and not l.strip().startswith("|"): sec=""
    c=C(l)
    if not c: continue
    if sec=="nudos" and re.fullmatch(r"N\d+",c[0]):
        o["nudos"][c[0]]={"p":[float(x) for x in c[1:4]],"fijo":[x=="X" for x in c[4:10]],"dep":c[10],"u":[num(x) for x in c[11:14]]}
    elif sec=="desc" and len(c)>=10 and re.fullmatch(r"N\d+/N\d+",c[2]):
        o["barras"][c[2]]={"pieza":c[3],"perfil":c[4].split(" ")[0],"L":float(c[5])}
    elif sec=="caract" and re.match(r"(S-)?\d+x\d+",c[3] if len(c)>3 else ""):
        o["secciones"][c[3].split(",")[0]]=[float(x) for x in c[4:10]]
    elif sec=="cargas" and re.fullmatch(r"N\d+/N\d+",c[0]):
        o["cargas"].append(dict(b=c[0],h=c[1],t=c[2],v=[num(x) for x in c[3:7]],ejes=c[7],d=[num(x) for x in c[8:11]]))
    elif sec in("desp","reac"):
        if re.fullmatch(r"N\d+",c[0]): nid=c[0]
        if nid and len(c)==8 and c[1] and not c[1].startswith("Sismo X: M") and not c[1].startswith("Sismo Y: M"):
            o[sec].setdefault(nid,{})[c[1]]=[num(x) for x in c[2:8]]
    elif sec=="esf":
        if re.fullmatch(r"N\d+/N\d+",c[0]): bar=c[0]
        if len(c)>3 and any(re.fullmatch(r"[\d.]+ m",x) for x in c): pos=[float(x[:-2]) for x in c if re.fullmatch(r"[\d.]+ m",x)]; npos=pos; hip=None
        elif len(c)>3 and c[2] in("N","Vy","Vz","Mt","My","Mz"):
            if c[0]: o["esf"].setdefault(bar,{"x":npos,"h":{}}); o["esf"][bar]["x"]=npos
            if c[1]: hip=c[1]
            if hip and ": Modo" not in hip: o["esf"].setdefault(bar,{"x":npos,"h":{}})["h"].setdefault(hip,{})[c[2]]=[num(x) for x in c[3:3+len(npos)]]
json.dump(o,open(F+".json","w"))
print(F,{k:len(v) for k,v in o.items()}, list(o["esf"].items())[0] if o["esf"] else "")
