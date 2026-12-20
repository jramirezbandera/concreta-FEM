import {sintetica} from "./validacion/co/modelosZapatas.ts";
import {comprobarZapata,datosZapata} from "./src/comprobaciones/comprobar/zapatas.ts";
const p={diametro:16,separacion:150}, z={B:2,L:2,h:0.6,inferior:{x:p,y:p}};
const d=datosZapata(25,{fyk:500,recubrimiento:30,recubrimientoZapatas:50},
 {tensionAdmisible:250,pesoEspecifico:18,rozamiento:0.5,tierras:0});
for(const h of [149.9999,150,150.0001]) {
 const geo={comb:"S",situacion:"GEO",N:390,Hx:h,Hy:0,Mx:0,My:0};
 const elu={...geo,comb:"U",situacion:"ELU-PT",N:550};
 for (const [g,u] of [[[geo],[elu]],[[geo],[]],[[],[elu]]]) {
  const r=comprobarZapata(sintetica(g,u),z,d);
  console.log(h,g.length,u.length,r.cumple,r.pendientes,r.filas.filter(f=>f.id==="sliding"||f.estado==="fail").map(f=>[f.id,f.aprovechamiento,f.estado]));
 }
}