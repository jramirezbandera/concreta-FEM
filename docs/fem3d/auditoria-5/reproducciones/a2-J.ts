import { readFileSync } from "node:fs";
import { iniciarNucleo } from "./src/nucleo/index.ts";
import { compilar } from "./src/compilador/compilar.ts";
import { calcular } from "./src/motor/calcular.ts";
import { Consultas } from "./src/compilador/consultas.ts";
await iniciarNucleo(readFileSync("src/nucleo/pkg/nucleo_bg.wasm"));

import {losaEnDosApoyos} from "./validacion/co/modelosLosas.ts";
for (const ang of [0,0.31,1.25]) for (const x of [0,100,1000]) {
 const f=losaEnDosApoyos({L:5,B:3,h:0.2,cm:2,q:3});
 const p=([u,v])=>[x+u*Math.cos(ang)-v*Math.sin(ang),x+u*Math.sin(ang)+v*Math.cos(ang)];
 f.losas[0].contorno=f.losas[0].contorno.map(p);
 for (const a of f.apoyosLineales) a.puntos=a.puntos.map(p);
 f.cargas[1].zona=[[1,0],[4,0],[4,2],[1,2]].map(p);
 const r=compilar(f);
 if (!r.valido) {console.log(x,ang,r.diagnosticos.map(d=>d.codigo));continue;}
 const m=calcular(r.modelo);
 console.log(x,ang,m.valido,m.casos?.map(c=>c.reacciones.reduce((v,k,i)=>v+(i%6===2?k:0),0)),m.diagnosticos.map(d=>d.codigo));
}