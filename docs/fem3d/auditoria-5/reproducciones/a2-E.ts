import { areaCargada } from "./src/comprobaciones/demandas/punzonamiento.ts";
import { geometria } from "./src/comprobaciones/comprobar/punzonamiento.ts";
const contornos=[[[-4,-4],[4,-4],[4,4],[-4,4]]];
for (const x of [1.35,1.44,1.55]) for(const ang of [0,Math.PI/4]) {
 const huecos=[[[x,-0.6],[x+0.2,-0.6],[x+0.2,0.6],[x,0.6]].map(([u,v])=>
 [u*Math.cos(ang)-v*Math.sin(ang),u*Math.sin(ang)+v*Math.cos(ang)])];
 const a=areaCargada([0,0],0,{tipo:"circulo",D:0.4},"S","inferior",contornos,null);
 const g=geometria({contornos,huecos},a,0.2);
 console.log(x,ang,g.u1,g.u1Eficaz);
}