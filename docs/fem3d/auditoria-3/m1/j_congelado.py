import json,sys,hashlib
a=json.load(open(sys.argv[1],encoding='utf8')); b=json.load(open(sys.argv[2],encoding='utf8'))
def casos(x):
    if isinstance(x,dict):
        for k in ('casos','modelos','entradas'):
            if k in x: return x[k]
    return x
print(type(a), list(a.keys())[:8] if isinstance(a,dict) else len(a))
ca,cb=casos(a),casos(b)
if isinstance(ca,list):
    da={c.get('nombre',c.get('id',i)):c for i,c in enumerate(ca)}; db={c.get('nombre',c.get('id',i)):c for i,c in enumerate(cb)}
else: da,db=ca,cb
print(len(da),len(db))
for k in db:
    if k not in da: print('NUEVO',k); continue
    x,y=da[k],db[k]
    difs=[kk for kk in set(x)|set(y) if x.get(kk)!=y.get(kk)] if isinstance(x,dict) else ([] if x==y else ['valor'])
    print(k, 'idéntico' if not difs else 'cambia en: '+', '.join(difs))
