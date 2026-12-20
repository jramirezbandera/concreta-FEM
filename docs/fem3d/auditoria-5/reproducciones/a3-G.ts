import { readFileSync } from "node:fs";
import { iniciarNucleo } from "./src/nucleo/index.ts";
import { compilar } from "./src/compilador/compilar.ts";
import { calcular } from "./src/motor/calcular.ts";
import { Consultas } from "./src/compilador/consultas.ts";
await iniciarNucleo(readFileSync("src/nucleo/pkg/nucleo_bg.wasm"));

function ok(r) { if (!r.valido) throw Error(JSON.stringify(r.diagnosticos)); return r; }
import {losaPlana} from "./validacion/co/modelosLosas.ts";
import {comprobarPilares} from "./src/comprobaciones/pilares.ts";
const f=losaPlana({sinImperfeccion:true});
const r=ok(compilar(f)), m=ok(calcular(r.modelo));
const c=new Consultas(f,r,m.casos,{});
for(const s of [140,144,145,150,240,250]){
 const a={esquinas:16,cercos:{diametro:8,separacion:140},cercosCabeza:{diametro:8,separacion:s}};
 const x=ok(comprobarPilares(c,{P5:{F1:a}},undefined,{filas:true})).valor.pilares.find(x=>x.pilar==="P5").tramos[0];
 console.log(s,x.cumple,x.pendientes,x.filas.filter(f=>f.id==="stirrup-densification"||f.estado==="fail").map(f=>[f.id,f.estado,f.aprovechamiento]));
}