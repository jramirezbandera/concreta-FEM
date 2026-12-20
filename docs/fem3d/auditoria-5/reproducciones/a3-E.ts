import { readFileSync } from "node:fs";
import { iniciarNucleo } from "./src/nucleo/index.ts";
import { compilar } from "./src/compilador/compilar.ts";
import { calcular } from "./src/motor/calcular.ts";
import { Consultas } from "./src/compilador/consultas.ts";
await iniciarNucleo(readFileSync("src/nucleo/pkg/nucleo_bg.wasm"));

function ok(r) { if (!r.valido) throw Error(JSON.stringify(r.diagnosticos)); return r; }
import {losaEnDosApoyos} from "./validacion/co/modelosLosas.ts";
import {demandasLosa} from "./src/comprobaciones/demandas/losas.ts";
import {proponerLosa} from "./src/comprobaciones/armar/losas.ts";
import {armadoLosa,comprobarLosa} from "./src/comprobaciones/comprobar/losas.ts";
for (const H of [0,500,1500]){
 const f=losaEnDosApoyos({L:3,B:3,h:0.2,cm:1,q:1});
 f.plantas[0].diafragma="ninguno";
 f.cargas.push({tipo:"lineal",id:"tirante",caso:"CM",planta:"P0",puntos:[[3,0],[3,3]],q:[H,0,0]});
 const op={tamanoMalla:0.25};
 const r=ok(compilar(f,op)), m=ok(calcular(r.modelo));
 const c=new Consultas(f,r,m.casos,op);
 const D=ok(demandasLosa(c,"L")),d=D.valor;
 const p=proponerLosa(d);
 const n=m.casos[1].esfuerzosLaminas.filter((_,i)=>i%8===0);
 console.log(H,Math.min(...n),Math.max(...n),comprobarLosa(d,armadoLosa(p.armado)).cumple,m.casos[1].reacciones.reduce((v,k,i)=>v+(i%6===0?k:0),0),
 d.direcciones.map(x=>[x.estaciones.length,x.estaciones.filter(y=>y.axil).length]),
 JSON.stringify(p.armado),p.comprobacion?.cumple,p.comprobacion?.aprovechamiento,
 p.comprobacion?.pendientes,[...r.diagnosticos,...m.diagnosticos,...D.diagnosticos].map(x=>x.codigo));
}