import { comprobarArmado } from "D:/PROGRAMACION/Concreta FEM/src/agente/armaduraBase.ts";
import { edificioSO } from "D:/PROGRAMACION/Concreta FEM/validacion/so/modelos.ts";
const f = edificioSO({});
const A = { inferior: { n: 2, diametro: 16 }, superior: { n: 6, diametro: 20 }, cercos: { diametro: 8, separacion: 300 } };
console.log(comprobarArmado({ zapatas: { P2: { linderos: ["-x"], centradoras: ["P5"] }, P5: { linderos: ["+x"], centradoras: ["P2"] } }, vigasCimentacion: { VC1: { de: "P2", a: "P5", b: 0.4, h: 0.7, armado: A }, VC2: { de: "P5", a: "P2", b: 0.4, h: 0.7, armado: A } } } as never, f).map((d) => `${d.codigo}: ${d.mensaje}`));
console.log("sólo las zapatas mutuas:", comprobarArmado({ zapatas: { P2: { linderos: ["-x"], centradoras: ["P5"] }, P5: { linderos: ["+x"], centradoras: ["P2"] } } } as never, f).map((d) => `${d.codigo}: ${d.mensaje}`));
