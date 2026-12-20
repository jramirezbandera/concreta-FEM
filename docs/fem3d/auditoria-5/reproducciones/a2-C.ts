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
for (const [Fz,aFz] of [[0,1000],[-1000,0],[1000,0],[-10,580],[-590,0],[570,0]]) {
 const combos=[{nombre:"C",Fz,aFz,Mx:0,My:0,aMx:0,aMy:0,FzVigasPlanas:0}];
 const r=comprobarPunzonamiento({...d,combos},a);
 console.log(Fz,aFz,r.cumple,r.aprovechamiento,r.pendientes,r.casos.map(c=>[c.cara,c.VEd]),r.filas.filter(f=>f.estado==="fail").map(f=>f.id));
}