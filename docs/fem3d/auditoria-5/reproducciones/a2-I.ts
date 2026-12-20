import { readFileSync } from "node:fs";
import { iniciarNucleo } from "./src/nucleo/index.ts";
import { compilar } from "./src/compilador/compilar.ts";
import { calcular } from "./src/motor/calcular.ts";
import { Consultas } from "./src/compilador/consultas.ts";
await iniciarNucleo(readFileSync("src/nucleo/pkg/nucleo_bg.wasm"));

import { Constructor, seccionRectangularTimoshenko } from "./src/pruebas/constructor.ts";
for (const solver of ["perfil","nucleo"]) {
 let max=0, mal=0, n=0;
 for(const L of [2,5,11]) for(const div of [2,4,8,16])
 for(const b of [0.2,0.5]) for(const q of [4,13]) for(const bi of [true,false]){
  const m=new Constructor(), s=seccionRectangularTimoshenko(b,0.45);
  for(let i=0;i<=div;i++) m.nudo(i*L/div,0,0);
  for(let i=0;i<div;i++) m.barra(i,i+1,s,[0,0,1]);
  if (bi) {
   m.apoyo(0,[true,true,true,true,false,false]);
   m.apoyo(div,[false,true,true,false,false,false]);
  } else m.apoyo(0);
  m.caso("uniforme",[],[],m.barras.map((_,barra)=>({barra,
   tipo:"distribuida",ejes:"global",qa:[0,0,-q]})));
  const r=calcular(m.modelo(),{solver});
  n++;
  if(!r.valido) {mal++;continue;}
  const c=r.casos[0];
  const d=q*L**4/(s.E*s.Iy)*(bi?5/384:1/8)+q*L**2/(s.G*s.Avz)*(bi?1/8:1/2);
  const x=[[-c.u[6*(bi?div/2:div)+2],d],[c.reacciones[2],q*L/(bi?2:1)],
    bi?[c.reacciones[6*div+2],q*L/2]:[-c.reacciones[4],q*L**2/2]];
  for(const [a,e] of x) max=Math.max(max,Math.abs(a/e-1));
 }
 console.log(solver,n,mal,max);
}