/**
 * Banco de I1 en Chrome (`docs/fem3d/interfaz.md` §13.1): la app compilada, servida con los
 * proyectos de A2, en Chrome headless con un perfil temporal (sin paneles recordados).
 *
 *   node validacion/i1/chrome.ts                      escribe out_chrome.txt
 *   node validacion/i1/chrome.ts --capturas <carpeta> además, una PNG por espacio y modo
 *   node validacion/i1/chrome.ts --pedidos            además, los pedidos al worker de cada paso
 *                                                     (espera en la cola y tiempo de proceso) y los
 *                                                     fotogramas largos con sus scripts
 *   PERFIL=<carpeta> node validacion/i1/chrome.ts     además, el perfil de CPU del hilo principal de
 *                                                     Diagramas y de Deformada (la app sin minificar)
 *
 * - Criterio 1: en Modelo, con los paneles por defecto y nada elegido, la vista ocupa ≥ 70 % de la
 *   ventana en 1920×1080 y ≥ 60 % en 1366×768 (el rectángulo de `.vista` frente a la ventana).
 * - Criterio 4: el recorrido por los espacios, los modos, los paneles y la paleta en el edificio
 *   objetivo ya calculado, sin tareas largas de más de 50 ms en el hilo principal.
 */
import { execFileSync, spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize, resolve } from "node:path";

const RAIZ = join(import.meta.dirname, "..", "..");
const APP = join(RAIZ, "app");
const CHROME = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const PUERTO = 8777;
const PUERTO_CDP = 9337;
const iCap = process.argv.indexOf("--capturas");
const CAPTURAS = iCap > 0 ? resolve(process.argv[iCap + 1] ?? "capturas") : null;
const PEDIDOS = process.argv.includes("--pedidos");
const salida: string[] = [];
const log = (s: string) => {
  console.log(s);
  salida.push(s);
};
let fallos = 0;
const comprobar = (ok: boolean, que: string) => {
  if (!ok) fallos++;
  log(`${ok ? "BIEN " : "FALLA"} ${que}`);
};

// ─── 1. La app compilada y los proyectos ────────────────────────────────────────────────────────

execFileSync("bunx", ["vite", "build", "--logLevel", "warn", ...(process.env.PERFIL ? ["--minify", "false"] : [])], { cwd: APP, stdio: "inherit", shell: true });
const DIST = join(APP, "dist");
const datos = mkdtempSync(join(tmpdir(), "i1-proyectos-"));
for (const [nombre, ruta] of [
  ["edificio", "validacion/a2/agente/edificio/proyecto.json"],
  ["1022", "validacion/a2/agente/1022/proyecto.json"],
] as const) {
  mkdirSync(join(datos, nombre), { recursive: true });
  copyFileSync(join(RAIZ, ruta), join(datos, nombre, "proyecto.json"));
}

const TIPOS: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm", ".woff2": "font/woff2", ".json": "application/json", ".txt": "text/plain", ".svg": "image/svg+xml" };
const servidor = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  const ruta = decodeURIComponent(url.pathname);
  const fichero = ruta.startsWith("/p/") ? normalize(join(datos, ruta.slice(3))) : normalize(join(DIST, ruta === "/" ? "index.html" : ruta));
  if (!(fichero.startsWith(datos) || fichero.startsWith(DIST)) || !existsSync(fichero) || !statSync(fichero).isFile()) {
    res.writeHead(req.method === "HEAD" ? 204 : 404, req.method === "HEAD" ? { "x-existe": "no" } : {}).end();
    return;
  }
  const st = statSync(fichero);
  res.writeHead(200, { "content-type": TIPOS[extname(fichero)] ?? "application/octet-stream", "cache-control": "no-store", etag: `"${st.mtimeMs}-${st.size}"`, "content-length": st.size });
  res.end(req.method === "HEAD" ? undefined : readFileSync(fichero));
});
await new Promise<void>((r) => servidor.listen(PUERTO, "127.0.0.1", r));

// ─── 2. Chrome y su protocolo de depuración ─────────────────────────────────────────────────────

const perfil = mkdtempSync(join(tmpdir(), "i1-chrome-"));
const chrome = spawn(CHROME, ["--headless=new", "--no-first-run", "--no-default-browser-check", `--remote-debugging-port=${PUERTO_CDP}`, `--user-data-dir=${perfil}`, "--window-size=1920,1080", "about:blank"], { stdio: "ignore" });
let wsUrl = "";
for (let i = 0; i < 100 && !wsUrl; i++) {
  await new Promise((r) => setTimeout(r, 100));
  try {
    const l = (await (await fetch(`http://127.0.0.1:${PUERTO_CDP}/json/list`)).json()) as { type: string; webSocketDebuggerUrl: string }[];
    wsUrl = l.find((t) => t.type === "page")?.webSocketDebuggerUrl ?? "";
  } catch {
    // aún arrancando
  }
}
if (!wsUrl) throw new Error("Chrome no abrió su puerto de depuración");
const ws = new WebSocket(wsUrl);
await new Promise((r) => (ws.onopen = r));
let nId = 0;
const pendientes = new Map<number, (r: { result?: unknown; error?: { message: string } }) => void>();
let alCargar: (() => void) | null = null;
ws.onmessage = (e) => {
  const m = JSON.parse(String(e.data)) as { id?: number; method?: string; result?: unknown; error?: { message: string } };
  if (m.id !== undefined) pendientes.get(m.id)?.(m);
  if (m.method === "Page.loadEventFired") alCargar?.();
};
const cdp = (method: string, params: Record<string, unknown> = {}) =>
  new Promise<unknown>((res, rej) => {
    const id = ++nId;
    pendientes.set(id, (m) => (m.error ? rej(new Error(`${method}: ${m.error.message}`)) : res(m.result)));
    ws.send(JSON.stringify({ id, method, params }));
  });
async function pagina<T>(expr: string): Promise<T> {
  const r = (await cdp("Runtime.evaluate", { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true })) as { result: { value: T }; exceptionDetails?: { exception?: { description?: string }; text: string } };
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
}

const AYUDAS = `
window.__largas = [];
// --pedidos: cada pedido al worker de la sesión, con su envío, su contestación y su «ms» de proceso
window.__pedidos = [];
{
  const W = window.Worker;
  window.Worker = class extends W {
    constructor(...a) {
      super(...a);
      const enviados = new Map();
      const pm = this.postMessage.bind(this);
      this.postMessage = (m, t) => {
        if (m && m.id !== undefined && m.pedido) enviados.set(m.id, { tipo: m.pedido.tipo, t0: performance.now() });
        return pm(m, t);
      };
      this.addEventListener("message", (e) => {
        const d = e.data;
        const x = d && d.id !== undefined && !d.tipo ? enviados.get(d.id) : undefined;
        if (x) window.__pedidos.push({ ...x, fin: performance.now(), ms: d.ms ?? 0 });
      });
    }
  };
}
new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__largas.push({ t: e.startTime, ms: e.duration }); }).observe({ type: "longtask", buffered: true });
// --pedidos: los fotogramas largos con lo que los ocupa (Long Animation Frames: scripts, estilos y layout forzados, render)
window.__loaf = [];
try {
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__loaf.push({ t: e.startTime, ms: e.duration, bloqueo: e.blockingDuration, render: e.renderStart, estilos: e.styleAndLayoutStart,
    scripts: e.scripts.map((x) => ({ t: x.startTime, ms: x.duration, forzado: x.forcedStyleAndLayoutDuration, compilar: x.executionStart - x.startTime, quien: x.invoker, tipo: x.invokerType, fn: x.sourceFunctionName, url: x.sourceURL, car: x.sourceCharPosition })) }); }).observe({ type: "long-animation-frame", buffered: true });
} catch {}
window.__i1 = {
  esperar: async (f, ms = 120000) => { const t0 = performance.now(); for (;;) { const v = f(); if (v) return v; if (performance.now() - t0 > ms) throw new Error("tiempo agotado: " + f); await new Promise((r) => setTimeout(r, 15)); } },
  estado: () => document.querySelector("[data-estado]")?.dataset.estado ?? null,
  boton: (texto, raiz = document) => [...raiz.querySelectorAll("button")].find((b) => b.textContent.trim() === texto || b.textContent.trim().startsWith(texto + " ") || b.getAttribute("aria-label") === texto),
  quietos: () => [...document.querySelectorAll(".lienzo[data-cargando]")].every((x) => x.dataset.cargando === "false"),
  area: () => { const r = document.querySelector(".vista").getBoundingClientRect(); return (r.width * r.height) / (innerWidth * innerHeight); },
};`;
await cdp("Page.enable");
await cdp("Runtime.enable");
await cdp("Page.addScriptToEvaluateOnNewDocument", { source: AYUDAS });
// Tema claro, como lo verá casi siempre el usuario (el oscuro se pasa en el recorrido)
await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });

async function abrir(nombre: string, w: number, h: number) {
  await cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  const cargada = new Promise<void>((r) => (alCargar = r));
  await cdp("Page.navigate", { url: `http://127.0.0.1:${PUERTO}/?proyecto=/p/${nombre}/proyecto.json` });
  await cargada;
  await pagina(`await __i1.esperar(() => __i1.estado() === "calculado"); await __i1.esperar(() => __i1.quietos());`);
}

const accion = (js: string, cond = "true") => pagina<number>(`const t0 = performance.now(); ${js}; await new Promise((r) => requestAnimationFrame(() => r())); await new Promise((r) => setTimeout(r, 30)); await __i1.esperar(() => __i1.quietos() && (${cond})); return performance.now() - t0;`);

async function captura(nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(CAPTURAS, { recursive: true });
  await pagina(`await new Promise((r) => setTimeout(r, 400));`);
  const r = (await cdp("Page.captureScreenshot", { format: "png" })) as { data: string };
  writeFileSync(join(CAPTURAS, `${nombre}.png`), Buffer.from(r.data, "base64"));
}

try {
  // ─── Criterio 1 ───────────────────────────────────────────────────────────────────────────────
  log("## Criterio 1: el dibujo manda (Modelo, paneles por defecto, nada elegido)");
  for (const [w, h, min] of [
    [1920, 1080, 0.7],
    [1366, 768, 0.6],
  ] as const) {
    await abrir("edificio", w, h);
    // El aviso «Calculado · Ver resultados» (P-27) flota sobre la vista (no cambia su rectángulo), pero la tapa: se cierra
    await pagina(`document.querySelector('button[aria-label="Cerrar el aviso"]')?.click(); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));`);
    const a = await pagina<number>(`return __i1.area();`);
    comprobar(a >= min, `${w}×${h}: la vista ocupa el ${(a * 100).toFixed(1)} % de la ventana (≥ ${min * 100} %)`);
    await captura(`modelo-${w}x${h}`);
  }

  // ─── Criterio 4 y capturas ────────────────────────────────────────────────────────────────────
  log("\n## Criterio 4: espacios, modos, paneles y paleta en el edificio objetivo (1440×900)");
  await abrir("edificio", 1440, 900);
  await pagina(`window.__largas = [];`);
  const pasos: [string, number, number][] = [];
  // PERFIL_PASOS=<paso,paso>: los pasos que se perfilan (por defecto, Diagramas y Deformada)
  const perfilar = new Set(process.env.PERFIL_PASOS ? process.env.PERFIL_PASOS.split(",") : ["modo Diagramas", "modo Deformada"]);
  const medir = async (que: string, js: string, cond = "true", cap?: string) => {
    const perfil = process.env.PERFIL && perfilar.has(que);
    if (perfil) {
      await cdp("Profiler.enable");
      await cdp("Profiler.setSamplingInterval", { interval: 100 });
      await cdp("Profiler.start");
    }
    const t = await pagina<number>(`return performance.now();`);
    // El error dice en qué paso (sin él, sólo «Cannot read properties of undefined»)
    let ms: number;
    try {
      ms = await accion(js, cond);
    } catch (e) {
      throw new Error(`${que}: ${e instanceof Error ? e.message : String(e)}`);
    }
    pasos.push([que, t, ms]);
    if (perfil) {
      const { profile } = (await cdp("Profiler.stop")) as { profile: unknown };
      mkdirSync(process.env.PERFIL!, { recursive: true });
      writeFileSync(join(process.env.PERFIL!, `${que.replace(/\W+/g, "-")}.cpuprofile`), JSON.stringify(profile));
    }
    if (cap) await captura(cap);
  };
  const espacio = (n: string) => `__i1.boton("${n}", document.querySelector("nav")).click()`;
  const planta = (id: string) => `{ const s = document.querySelector('select[aria-label=Planta]'); s.value = "${id}"; s.dispatchEvent(new Event("change", { bubbles: true })); }`;
  await medir("planta N3", planta("N3"), "true", "1-modelo");
  await medir("3D", `__i1.boton("3D").click()`, `document.querySelector('.celda[data-tipo="3d"]')`, "2-modelo-3d");
  await medir("planta", `__i1.boton("Planta").click()`);
  await medir("elegir un pilar (navegador)", `[...document.querySelectorAll(".arbol-fila")].find((b) => b.textContent.includes("Pilares")).click(); await new Promise((r) => setTimeout(r, 50)); document.querySelector(".arbol-fila.sub").click()`, `document.querySelector(".panel.der")`, "3-modelo-elegido");
  await medir("Esc", `document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))`);
  await medir("tablas", `[...document.querySelectorAll(".dock-tab")].find((b) => b.textContent.startsWith("Tablas")).click()`, `document.querySelector("[role=grid]")`, "4-modelo-tablas");
  await medir("plegar el panel inferior", `__i1.boton("Plegar el panel inferior").click()`);
  await medir("espacio Cargas", espacio("Cargas"), "true", "5-cargas");
  await medir("espacio Resultados (losas)", espacio("Resultados"), "document.querySelector('[data-extremo]')", "6-resultados-losas");
  await medir("M11", `__i1.boton("M11").click()`);
  await medir("modo Diagramas", `__i1.boton("Diagramas").click()`, `document.body.innerText.includes("Vanos de cara a cara")` /* UI-46: el alzado de la pieza se abre al elegirla; al entrar, la primera viga en Propiedades */, "7-resultados-diagramas");
  await medir("modo Pilares", `__i1.boton("Pilares").click()`, `document.querySelector("tr.clic")`, "8-resultados-pilares");
  await medir("elegir un pilar (cuadro)", `document.querySelectorAll("tr.clic")[5].click()`, `document.querySelector(".panel.der svg")`, "9-resultados-pilar");
  // VC2: Deformada ya no pasa la vista a 3D al entrar (se dibuja también en planta y en alzado): se pide aquí
  await medir("modo Deformada", `__i1.boton("Deformada").click(); { const s = document.querySelector('.celda[data-activa="true"] select[aria-label="Tipo de vista"]') ?? document.querySelector('select[aria-label="Tipo de vista"]'); if (s && s.value !== "3d") { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(s, "3d"); s.dispatchEvent(new Event("change", { bubbles: true })); } }`, `document.querySelector('.celda[data-tipo="3d"]')`, "10-resultados-deformada");
  await medir("plegar las propiedades", `__i1.boton("Plegar propiedades").click()`);
  await medir("abrir las propiedades", `__i1.boton("Abrir propiedades").click()`);
  await medir("espacio Revisión", `__i1.boton("Calculado", document.querySelector("header")).click(); await new Promise((r) => setTimeout(r, 80)); __i1.boton("Informe de revisión").click()`, `document.querySelector("article")`, "11-revision");
  await medir("Revisión con el peso propio calculado", "", `!document.body.innerText.includes("Calculando el peso propio")`);
  await medir("paleta", `document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }))`, `document.querySelector(".paleta")`);
  await medir("buscar en la paleta", `const i = document.querySelector(".paleta input"); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(i, "P-x24"); i.dispatchEvent(new Event("input", { bubbles: true }))`, `document.querySelector(".paleta li")`, "12-paleta");
  await medir("elegir desde la paleta", `document.querySelector(".paleta input").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))`, `!document.querySelector(".paleta")`);
  await medir("espacio Modelo", espacio("Modelo"));
  await medir("tema oscuro", `__i1.boton("Más", document.querySelector("header")).click(); await new Promise((r) => setTimeout(r, 80)); __i1.boton("Tema oscuro").click()`, "true", "13-modelo-oscuro");
  await medir("tema claro", `__i1.boton("Más", document.querySelector("header")).click(); await new Promise((r) => setTimeout(r, 80)); __i1.boton("Tema claro").click()`);
  const largas = await pagina<{ t: number; ms: number }[]>(`return window.__largas;`);
  for (const [que, t0, ms] of pasos) log(`  ${que}: ${ms.toFixed(0)} ms${largas.some((l) => l.t >= t0 && l.t < t0 + ms + 50) ? ` · tareas largas: ${largas.filter((l) => l.t >= t0 && l.t < t0 + ms + 50).map((l) => l.ms.toFixed(0)).join(", ")} ms` : ""}`);
  const peor = Math.max(0, ...largas.map((l) => l.ms));
  comprobar(peor <= 50, `ninguna tarea larga de más de 50 ms en el recorrido (la peor, ${peor.toFixed(0)} ms; ${largas.length} en total)`);
  if (PEDIDOS) {
    const ps = await pagina<{ tipo: string; t0: number; fin: number; ms: number }[]>(`return window.__pedidos;`);
    log("\n## Pedidos al worker de cada paso (tipo: proceso en el worker / desde el envío, ms)");
    for (const [que, t0, ms] of pasos) {
      const de = ps.filter((p) => p.t0 >= t0 && p.t0 < t0 + ms);
      if (de.length) log(`  ${que}: ${de.map((p) => `${p.tipo} ${p.ms.toFixed(0)}/${(p.fin - p.t0).toFixed(0)}`).join(" · ")}`);
    }
    // Los fotogramas de más de 40 ms de cada paso, con sus scripts (t desde el principio del paso)
    const fs = await pagina<{ t: number; ms: number; bloqueo: number; render: number; estilos: number; scripts: { t: number; ms: number; forzado: number; compilar: number; quien: string; tipo: string; fn: string; url: string; car: number }[] }[]>(`return window.__loaf;`);
    log("\n## Fotogramas de más de 40 ms de cada paso (t desde el principio del paso)");
    for (const [que, t0, ms] of pasos)
      for (const f of fs.filter((f) => f.t >= t0 && f.t < t0 + ms + 50 && f.ms > 40)) {
        const fin = f.t + f.ms;
        log(`  ${que}: t=${(f.t - t0).toFixed(0)} ${f.ms.toFixed(0)} ms (bloqueo ${f.bloqueo.toFixed(0)}; render desde t=${f.render ? (f.render - t0).toFixed(0) : "—"}, estilos y layout ${f.estilos ? (fin - f.estilos).toFixed(0) : 0} ms)`);
        for (const x of f.scripts) log(`    script t=${(x.t - t0).toFixed(0)} ${x.ms.toFixed(0)} ms (compilar ${x.compilar.toFixed(0)}, estilos forzados ${x.forzado.toFixed(0)}) ${x.tipo} ${x.quien} ${x.fn}@${x.url.split("/").pop()}:${x.car}`);
      }
  }
} catch (e) {
  comprobar(false, `excepción: ${e instanceof Error ? e.message : String(e)}`);
} finally {
  writeFileSync(join(import.meta.dirname, "out_chrome.txt"), `${salida.join("\n")}\n\n${fallos ? `${fallos} FALLOS` : "TODO BIEN"}\n`);
  ws.close();
  chrome.kill();
  servidor.close();
  rmSync(datos, { recursive: true, force: true });
  setTimeout(() => rmSync(perfil, { recursive: true, force: true }), 500);
}
log(fallos ? `\n${fallos} FALLOS` : "\nTODO BIEN");
process.exit(fallos ? 1 : 0);
