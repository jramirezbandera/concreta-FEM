import { ejesArmado } from "./src/compilador/franjas.ts";
import { areaCargada } from "./src/comprobaciones/demandas/punzonamiento.ts";
import { armadoPunzonamiento, comprobarPunzonamiento } from "./src/comprobaciones/comprobar/punzonamiento.ts";
const contornos=[[[-3,-3],[3,-3],[3,3],[-3,3]]], punto=[0,0];
const inferior=areaCargada(punto,0,{tipo:"rectangulo",h:0.4,b:0.4},"S","inferior",contornos,null);
const d={pilar:"P", planta:"F", losa:"L",espesor:0.25,material:{id:"H",tipo:"hormigon",fck:25},
 reticular:false,cimentacion:false,ejes:ejesArmado({eje1:0}),punto,areas:{inferior},
 contornos,huecos:[],vigasPlanas:[],vigas:[]};
const inf={diametro:12,separacion:175},sup={diametro:20,separacion:100};
const a=armadoPunzonamiento({base:{"x-inf":inf,"y-inf":inf,"x-sup":sup,"y-sup":sup}});
import {proponerPunzonamiento} from "./src/comprobaciones/armar/punzonamiento.ts";
for (const V of [680,700,750,800,850,900,950,1000]) {
 const combos=[{nombre:"C",Fz:-V,aFz:0,Mx:0,My:0,aMx:0,aMy:0,FzVigasPlanas:0}];
 const p=proponerPunzonamiento({...d,combos},a), r=p.comprobacion, c=r.casos[0];
 if(!p.armadura){console.log(V,p.motivo);continue;}
 const n=4*p.armadura.ramas, u=1600+2*Math.PI*c.alcance;
 console.log(V,p.armadura,c.d,c.perimetros,c.alcance,n,u/n,1.5*c.d,2*c.d,
 r.cumple,r.pendientes,r.filas.map(f=>f.id),c.resultado.checks.find(f=>f.id==="punz-layout-note")?.status);
}