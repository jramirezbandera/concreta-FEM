import { readFileSync } from "node:fs";
import { iniciarNucleo } from "./src/nucleo/index.ts";
import { compilar } from "./src/compilador/compilar.ts";
import { calcular } from "./src/motor/calcular.ts";
import { Consultas } from "./src/compilador/consultas.ts";
await iniciarNucleo(readFileSync("src/nucleo/pkg/nucleo_bg.wasm"));

function ok(r) { if (!r.valido) throw Error(JSON.stringify(r.diagnosticos)); return r; }
import {comprobarVigas} from "./src/comprobaciones/vigas.ts";
import {demandasViga} from "./src/comprobaciones/demandas/vigas.ts";
import {armadoViga} from "./src/comprobaciones/armado.ts";
import {comprobarVano} from "./src/comprobaciones/comprobar/vigas.ts";
import {proponerVano} from "./src/comprobaciones/armar/vigas.ts";
const propuestas=new Map();
for(const dos of [true,false]) for(const g of [45,-45]) {
 const seccion={id:"sec",material:"H",forma:"rectangular",b:0.3,h:0.5};
 const f={plantas:[{id:"F",altura:null,diafragma:"ninguno"}],
  materiales:[{id:"H",tipo:"hormigon",fck:25}],
  secciones:[seccion],vigas:[{id:"V",planta:"F",puntos:[[0,0],[3,0]],seccion:seccion.id}],
  apoyos:[{id:"E",planta:"F",x:0,y:0,coartados:Array(6).fill(true)}],
  casos:[{id:"G",accion:{tipo:"G"}},...["A","B"].map(id=>({id,accion:{tipo:"Q",psi:"uso-A",familia:"alternativas"}}))],
  cargas:[{tipo:"puntual",id:"h",caso:"G",planta:"F",x:3,y:0,F:[0,0,-2],M:[0,0,0]},...[[ "A",-3,14,0 ],[ "B",0,12,g ]].map(([id,fz,t,m])=>({tipo:"puntual",id:"q"+id,caso:id,planta:"F",x:3,y:0,F:[0,0,fz],M:[t,m,0]}))]};
 if(!dos){f.casos.splice(1,1); f.cargas.splice(1,1);}
 const r=ok(compilar(f)), m=ok(calcular(r.modelo));
 const c=new Consultas(f,r,m.casos,{});
 const b={n:3,diametro:16};
 const arm={V:[{inferior:b,superior:b,piel:{n:1,diametro:12},cercos:{diametro:8,separacion:125,ramas:2}}]};
 const d=ok(demandasViga(c,"V")).valor;
 const z=d.vanos[0], forzado=comprobarVano(d,{...z,torsionEquilibrio:true},armadoViga(arm.V[0]));
 const z0=z.zonas[0];
 const p=proponerVano(d,{...z,torsionEquilibrio:true});
 if(dos) propuestas.set(g,p.armado);
 const x=comprobarVano(d,{...z,torsionEquilibrio:true},armadoViga(propuestas.get(g)));
 console.log("propuesta con A y B",g,dos,x.cumple,x.aprovechamiento,x.filas.filter(f=>f.estado==="fail").map(f=>[f.id,f.aprovechamiento]));
 console.log(dos,g,z0.torsion.esfuerzos,z0.cortante.esfuerzos,(g>0?z0.negativo:z0.positivo).esfuerzos,
 forzado.cumple,forzado.pendientes,forzado.aprovechamiento,
 forzado.filas.filter(f=>f.estado==="fail").map(f=>[f.id,f.aprovechamiento]),JSON.stringify(p.armado));
}