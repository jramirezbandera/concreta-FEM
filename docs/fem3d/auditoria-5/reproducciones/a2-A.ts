import { readFileSync } from "node:fs";
import { iniciarNucleo } from "./src/nucleo/index.ts";
import { compilar } from "./src/compilador/compilar.ts";
import { calcular } from "./src/motor/calcular.ts";
import { Consultas } from "./src/compilador/consultas.ts";
await iniciarNucleo(readFileSync("src/nucleo/pkg/nucleo_bg.wasm"));

function ok(r) { if (!r.valido) throw Error(JSON.stringify(r.diagnosticos)); return r; }
import {seccionCatalogo} from "./validacion/ae/modelos.ts";
import {comprobarVigas} from "./src/comprobaciones/vigas.ts";
import {demandasViga} from "./src/comprobaciones/demandas/vigas.ts";
for(const acero of [true,false]) for (const [fx,fy,dz,g] of [
 [0,0,0,2],[900,0,0,2],[0,8,0,2],[900,0,-0.01,2],[0,8,-0.01,2],
 [900,0,0,0],[900,0,-0.01,0]]) {
 const seccion=acero?seccionCatalogo("IPE240"):{id:"sec",material:"H",forma:"rectangular",b:0.3,h:0.5};
 const f={plantas:[{id:"F",altura:null,diafragma:"ninguno"}],
  materiales:[acero?{id:"S275",tipo:"acero"}:{id:"H",tipo:"hormigon",fck:25}],
  secciones:[seccion],vigas:[{id:"V",planta:"F",puntos:[[0,0],[3,0]],seccion:seccion.id}],
  apoyos:[{id:"E",planta:"F",x:0,y:0,coartados:Array(6).fill(true)}],
  casos:[{id:"G",accion:{tipo:"G"}},{id:"W",accion:{tipo:"W",psi:"viento",direccion:fy?"Y":"X",signo:1}}],
  cargas:[[0,0,-g],[fx,fy,dz]].map((F,i)=>({tipo:"puntual",id:"h"+i,
   caso:i?"W":"G",planta:"F",x:3,y:0,F}))};
 const r=ok(compilar(f)), m=ok(calcular(r.modelo));
 const c=new Consultas(f,r,m.casos,{});
 const b={n:3,diametro:16};
 const arm=acero?undefined:{V:[{inferior:b,superior:b,cercos:{diametro:8,separacion:125,ramas:2}}]};
 const v=ok(comprobarVigas(c,arm,undefined,{filas:true})).valor.vigas[0].vanos[0];
 const d=ok(demandasViga(c,"V")).valor;
 const e=ok(c.vano("V",0,[1.35,1.5])).valor.inicio.esfuerzos;
 console.log(acero?"S":"HA",fx,fy,dz,g,[...e].map(x=>+x.toFixed(3)),d.axilSinValor,
 v.cumple,v.aprovechamiento,v.pendientes.length,v.filas.filter(x=>x.estado==="fail").map(x=>x.id));
}