import { readFileSync } from "node:fs";
import { iniciarNucleo } from "./src/nucleo/index.ts";
import { compilar } from "./src/compilador/compilar.ts";
import { calcular } from "./src/motor/calcular.ts";
import { Consultas } from "./src/compilador/consultas.ts";
await iniciarNucleo(readFileSync("src/nucleo/pkg/nucleo_bg.wasm"));

import { Constructor, seccionRectangularTimoshenko } from "./src/pruebas/constructor.ts";
for(const nudos of [[0,1],[0,1,2],[],[0]]) {
 const m=new Constructor();
 for(let i=0;i<3;i++) m.nudo(3*i,0,0);
 m.barra(0,1,seccionRectangularTimoshenko(.3,.4),[0,0,1]);
 m.barras[0].nudos=nudos;
 m.apoyo(0); m.apoyo(2);
 m.caso("P",[{nudo:1,f:[0,0,-10,0,0,0]}]);
 try { const r=calcular(m.modelo(),{solver:"perfil"});
 console.log(nudos,r.valido,r.diagnosticos.map(d=>d.codigo),r.casos?.[0].u[8]); }
 catch(e) {console.log(nudos,e.message);}
}