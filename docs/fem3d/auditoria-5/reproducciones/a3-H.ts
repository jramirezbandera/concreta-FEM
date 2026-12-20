import { readFileSync } from "node:fs";
import { iniciarNucleo } from "./src/nucleo/index.ts";
import { compilar } from "./src/compilador/compilar.ts";
import { calcular } from "./src/motor/calcular.ts";
import { Consultas } from "./src/compilador/consultas.ts";
await iniciarNucleo(readFileSync("src/nucleo/pkg/nucleo_bg.wasm"));

function ok(r) { if (!r.valido) throw Error(JSON.stringify(r.diagnosticos)); return r; }
import {muroSuelto} from "./validacion/mu/modelosCorrida.ts";
import {demandasMuro} from "./src/comprobaciones/demandas/muros.ts";
import {comprobarMuro,armadoMuroObra} from "./src/comprobaciones/comprobar/muros.ts";
import {proponerMuro} from "./src/comprobaciones/armar/muros.ts";
for (const [t,rec] of [[120,30],[120,50],[120,55],[150,30],[200,30],[300,30],[800,30]]) {
 const f=muroSuelto();
 f.muros[0].espesor=t/1000; f.plantas[1].altura=1.5;
 f.cargas[0].q=[0,0,-1]; f.cargas[1].q=[0,t>=200?0:-0.05,0];
 f.acciones={imperfeccion:{aplicar:false}};
 const r=ok(compilar(f)), m=ok(calcular(r.modelo));
 const c=new Consultas(f,r,m.casos,{});
 const d=ok(demandasMuro(c,"M")).valor;
 const datos={recubrimiento:rec,fyk:500};
 const p=proponerMuro(d,datos),a=p.armado;
 const v=comprobarMuro(d,armadoMuroObra(a,datos));
 console.log(t,rec,JSON.stringify(a),v.cumple,v.pendientes,v.filas.filter(f=>f.estado==="fail").map(f=>f.id));
 if(rec===30 && t<=300){
 const barra={diametro:20,separacion:200}, parrilla={izquierda:barra,derecha:barra};
 const x=comprobarMuro(d,armadoMuroObra({horizontal:parrilla,vertical:parrilla},datos));
 console.log("20/200",t,x.cumple,x.pendientes,x.filas.filter(f=>f.estado==="fail").map(f=>f.id));
 }
 if(t===800) console.log(comprobarMuro(d,armadoMuroObra({...a,horizontal:a.vertical},datos)).filas.filter(f=>f.estado==="fail").map(f=>[f.id,f.aprovechamiento]));
}