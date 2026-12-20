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
for(const acero of [true,false]) for(const g of [0,0.0001,0.01]) {
 const seccion=acero?seccionCatalogo("IPE240"):{id:"sec",material:"H",forma:"rectangular",b:0.3,h:0.5};
 const f={plantas:[{id:"F",altura:null,diafragma:"ninguno"}],
  materiales:[acero?{id:"S275",tipo:"acero"}:{id:"H",tipo:"hormigon",fck:25}],
  secciones:[seccion],vigas:[{id:"V",planta:"F",puntos:[[0,0],[3,0]],seccion:seccion.id}],
  apoyos:[{id:"E",planta:"F",x:0,y:0,coartados:Array(6).fill(true)}],
  casos:[{id:"G",accion:{tipo:"G"}}],
  cargas:[{tipo:"puntual",id:"h",caso:"G",planta:"F",x:3,y:0,F:[1000,0,-g]}]};
 const r=ok(compilar(f)), m=ok(calcular(r.modelo));
 const c=new Consultas(f,r,m.casos,{});
 const b={n:3,diametro:16};
 const arm=acero?undefined:{V:[{inferior:b,superior:b,cercos:{diametro:8,separacion:125,ramas:2}}]};
 const v=ok(comprobarVigas(c,arm,undefined,{filas:true})).valor.vigas[0].vanos[0];
 const d=ok(demandasViga(c,"V")).valor;
 const e=ok(c.vano("V",0,[1.35])).valor.inicio.esfuerzos;
 console.log(d.vanos[0].zonas[0].cortante.esfuerzos);console.log(acero?"S":"HA",g,[...e].map(x=>+x.toFixed(3)),d.axilSinValor,
 v.cumple,v.aprovechamiento,v.pendientes.length,v.filas.filter(x=>x.estado==="fail").map(x=>x.id));
}