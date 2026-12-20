import { readFileSync } from "node:fs";
import { iniciarNucleo } from "./src/nucleo/index.ts";
import { compilar } from "./src/compilador/compilar.ts";
import { calcular } from "./src/motor/calcular.ts";
import { Consultas } from "./src/compilador/consultas.ts";
await iniciarNucleo(readFileSync("src/nucleo/pkg/nucleo_bg.wasm"));

function ok(r) { if (!r.valido) throw Error(JSON.stringify(r.diagnosticos)); return r; }
function pilar(casos, cargas) {
  const f = {
    plantas: [{ id: "P1", altura: null, diafragma: "ninguno" },
              { id: "C", tipo: "sotano", altura: 3 }],
    materiales: [{ id: "HA", tipo: "hormigon", fck: 25, peso: 0 }],
    secciones: [{ id: "p", material: "HA", forma: "rectangular", b: 0.3, h: 0.4 }],
    pilares: [{ id: "A", x: 0, y: 0, desde: "C", hasta: "P1", seccion: "p" }],
    acciones: { imperfeccion: { aplicar: false } },
    casos,
    cargas: cargas.map(([caso,x,z,planta="P1",my=0,y=0],i) =>
      ({ tipo:"puntual", id:"h"+i, caso, planta, x:0, y:0, F:[x,y,z], M:[0,my,0] }))
  };
  const r = ok(compilar(f));
  const m = ok(calcular(r.modelo));
  const c = new Consultas(f, r, m.casos, {});
  return {r, m, c};
}
{
for(const signo of [-1,1,undefined]) {
 const casos=[{id:"G",accion:{tipo:"G"}},
 {id:"W",accion:{tipo:"W",psi:"viento",direccion:"X",signo:-1}},
 {id:"N",accion:{tipo:"N",direccion:"X",derivadoDe:"G",inclinacion:0.005,signo}}];
 const {c,m,r}=pilar(casos,[["G",0,-1000],["W",-10,0]]);
 const my=ok(c.pilar("A")).valor[0].base.esfuerzos;
 for (const metodo of ["combinacionesGeneradas","combinaciones"]) {
  const x=ok(c[metodo]({situaciones:["ELU-PT"]})).valor.find(x=>x.factores[0]===1.35 && x.factores[1]>0);
  console.log(signo, metodo,m.casos[2].cargas.F[0],x.etiqueta,x.factores.reduce((s,k,i)=>s+k*my[6*i+4],0),r.diagnosticos.map(d=>d.codigo));
 }
}
}
{
const casos = [{id:"G",accion:{tipo:"G"}},
  {id:"W",accion:{tipo:"W",psi:"viento",direccion:"X",signo:1}}];
for (const base of [0,-9.999999,-10,-10.000001]) {
 const {r,m,c}=pilar(casos,[["G",0,-1000],["W",10,0],["W",base,0,"C"]]);
 const a=c.combinaciones({situaciones:["ELU-PT"]});
 const so=c.segundoOrdenCalculado();
 console.log(base,ok(c.pilar("A")).valor[0].base.esfuerzos[10],
  Math.max(...m.casos[1].u.filter((_,i)=>i%6===0)),
  so.sinCarga,so.horizontales.map(h=>[h.MH,h.C[0]]),
  a.valido,a.valor?.find(x=>x.factores[1] && x.factores[0]===1.35)?.factores,
  [...r.diagnosticos,...m.diagnosticos,...a.diagnosticos].map(d=>d.codigo));
}
}
{
for(const t of ["G","Q","E"]) {
 const casos=["Aa","B"].map((id,i)=>({id,accion:{tipo:t,familia:"alternativas",
  ...(t==="E"?{direccion:i?"Y":"X"}:t==="Q"?{psi:"uso-A"}:{})}}));
 const {c}=pilar(casos,t==="E"?[["Aa",10,0],["B",0,0,"P1",0,10]]:[["Aa",0,-100],["B",0,-200]]);
 const a=ok(c.combinacionesGeneradas({situaciones:[t==="E"?"ELU-SIS":"ELU-PT"]}));
 console.log(t,a.valor.map(x=>x.etiqueta));
}
}