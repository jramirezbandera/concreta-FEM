import {sintetica} from "./validacion/co/modelosZapatas.ts";
import {comprobarZapata,datosZapata} from "./src/comprobaciones/comprobar/zapatas.ts";
const p={diametro:16,separacion:150}, z={B:2,L:2,h:0.6,inferior:{x:p,y:p}};
const d=datosZapata(25,{fyk:500,recubrimiento:30,recubrimientoZapatas:50},
 {tensionAdmisible:400,pesoEspecifico:18,rozamiento:0.5,tierras:0});
for(const [h,my] of [[180,0],[0,270]]) for(const situacion of ["GEO","GEO-SIS"]) {
 const geo={comb:"S",situacion,N:390,Hx:h,Hy:0,Mx:0,My:my};
 const elu={...geo,comb:"U",situacion:"ELU-PT",N:550,My:0,Hx:0};
 for (const [g,u] of [[[geo],[elu]]]) {
  const r=comprobarZapata(sintetica(g,u),z,d);
  console.log(situacion,h,my,r.cumple,r.pendientes,r.filas.filter(f=>["sliding","overturn-x"].includes(f.id)||f.estado==="fail").map(f=>[f.id,f.aprovechamiento,f.estado]));
 }
}