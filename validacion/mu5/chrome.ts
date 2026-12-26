/**
 * Banco de MU5 en Chrome de verdad (`docs/fem3d/muros.md` §4.5, criterio 6: en la app, lo de `fem`,
 * byte a byte y sin tareas largas):
 *
 *   node validacion/mu5/chrome.ts          escribe validacion/mu5/out_chrome.txt
 *   CAPTURAS=<carpeta> node …               y las capturas de cada paso
 *   SIN_COMPILAR=1 node …                   con el `app/dist` que haya
 *
 * Con el núcleo de muros de los ejemplos de la app (`validacion/ejemplos/app/nucleo.json`, sin armado):
 *
 * - al entrar en Comprobación se propone el armado de toda la obra, también el del muro y su zapata
 *   corrida: guardado, el proyecto es el de `datosArmar` en Node con la operación `armado`, byte a byte;
 * - las tablas de Muros y de Zapatas (con la corrida del muro) son las de `datosComprobaciones` en Node;
 * - el banco de armado del muro y el de su zapata corrida tienen las filas del módulo de Node y su croquis;
 * - sin tareas largas en el hilo principal.
 */
import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { leerProyecto } from "../../src/agente/proyecto.ts";
import { sha256 } from "../../src/compilador/huella.ts";
import { aplicar } from "../../src/editor/operaciones.ts";
import { serializar } from "../../src/editor/serializar.ts";
import { iniciarNucleo } from "../../src/nucleo/index.ts";
import { datosArmar, datosComprobacion, datosComprobaciones, TIPOS_COMPROBACION, type ParteComprobada } from "../../src/visor/comprobaciones.ts";
import { Sesion } from "../../src/visor/sesion.ts";
import { manejadorCarpeta } from "../../app/servidor.ts";

const RAIZ = join(import.meta.dirname, "..", "..");
const APP = join(RAIZ, "app");
const CHROME = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const CAPTURAS = process.env.CAPTURAS;
const PUERTO = 8799;
const PUERTO_CDP = 9359;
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

// ─── 0. El proyecto: el núcleo de muros de la app, sin armado ───────────────────────────────────

const leida = leerProyecto(readFileSync(join(RAIZ, "validacion", "ejemplos", "app", "nucleo.json"), "utf8"));
if (!leida.valido) throw new Error("el núcleo no se lee");
const partida = aplicar(leida.proyecto, { op: "armado", armado: null });
if (!partida.ok) throw new Error("el núcleo sin armado no vale");
const proyecto = partida.proyecto;

// ─── 1. La app compilada y el proyecto ──────────────────────────────────────────────────────────

if (!process.env.SIN_COMPILAR) execFileSync("bunx", ["vite", "build", "--logLevel", "warn"], { cwd: APP, stdio: "inherit", shell: true });
const DIST = join(APP, "dist");
const datos = mkdtempSync(join(tmpdir(), "mu5-proyectos-"));
mkdirSync(join(datos, "mu5"), { recursive: true });
const FICHERO = join(datos, "mu5", "proyecto.json");
writeFileSync(FICHERO, serializar(proyecto));

const TIPOS: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm", ".woff2": "font/woff2", ".json": "application/json", ".txt": "text/plain", ".svg": "image/svg+xml" };
const servidor = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  const ruta = decodeURIComponent(url.pathname);
  const m = /^\/p\/([^/]+)(\/.*)$/.exec(ruta);
  if (m) {
    req.url = m[2]!;
    manejadorCarpeta(join(datos, m[1]!), "proyecto.json")(req, res);
    return;
  }
  const fichero = normalize(join(DIST, ruta === "/" ? "index.html" : ruta));
  if (!fichero.startsWith(DIST) || !existsSync(fichero) || !statSync(fichero).isFile()) return void res.writeHead(404).end();
  res.writeHead(200, { "content-type": TIPOS[extname(fichero)] ?? "application/octet-stream", "cache-control": "no-store" });
  res.end(readFileSync(fichero));
});
await new Promise<void>((r) => servidor.listen(PUERTO, "127.0.0.1", r));

// ─── 2. Chrome y su protocolo de depuración ─────────────────────────────────────────────────────

const perfil = mkdtempSync(join(tmpdir(), "mu5-chrome-"));
const chrome = spawn(CHROME, ["--headless=new", "--no-first-run", "--no-default-browser-check", "--enable-gpu-rasterization", "--ignore-gpu-blocklist", `--remote-debugging-port=${PUERTO_CDP}`, `--user-data-dir=${perfil}`, "--window-size=1920,1080", "about:blank"], { stdio: "ignore" });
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
new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__largas.push({ t: e.startTime, ms: e.duration }); }).observe({ type: "longtask", buffered: true });
window.__c = {
  esperar: async (f, ms = 180000) => { const t0 = performance.now(); for (;;) { const v = await f(); if (v) return v; if (performance.now() - t0 > ms) throw new Error("tiempo agotado: " + f); await new Promise((r) => setTimeout(r, 10)); } },
  estado: () => document.querySelector("[data-estado]")?.dataset.estado ?? null,
  huella: () => document.querySelector("[data-estado]")?.dataset.huella ?? null,
  boton: (texto) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === texto),
  tipo: (nombre) => [...document.querySelectorAll('[aria-label="Qué se comprueba"] button')].find((b) => b.textContent.trim() === nombre),
  filas: () => [...document.querySelectorAll("[data-tabla-comprobacion] tbody tr")].map((tr) => [...tr.querySelectorAll("td")].map((td) => td.firstChild?.textContent ?? "")),
  resumen: () => document.querySelector("[data-resumen-comprobacion]")?.textContent ?? "",
  fotograma: () => new Promise((r) => requestAnimationFrame(() => r())),
  // Pulsar la pestaña activa pliega el panel: sólo se pulsa si no lo está
  abrir: (nombre) => { const b = [...document.querySelectorAll(".dock-tab")].find((x) => x.textContent.trim().startsWith(nombre)); if (b && b.getAttribute("aria-selected") !== "true") b.click(); },
  modulo: () => document.querySelector("[data-filas-modulo]:not([data-resumen])"),
  poner: (el, valor) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, valor); el.dispatchEvent(new Event("input", { bubbles: true })); },
};`;
await cdp("Page.enable");
await cdp("Runtime.enable");
await cdp("Page.addScriptToEvaluateOnNewDocument", { source: AYUDAS });
await cdp("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });

async function captura(nombre: string): Promise<void> {
  if (!CAPTURAS) return;
  mkdirSync(CAPTURAS, { recursive: true });
  await pagina(`await new Promise((r) => setTimeout(r, 300));`);
  const r = (await cdp("Page.captureScreenshot", { format: "png" })) as { data: string };
  writeFileSync(join(CAPTURAS, `${nombre}.png`), Buffer.from(r.data, "base64"));
}
const guardar = () => pagina(`document.querySelector("button[data-sin-guardar=true]").click(); await __c.esperar(() => document.querySelector("button[data-sin-guardar=false]") && !/Guardando/.test(document.body.textContent), 10000);`);
const largasDesde = (t: number) => pagina<{ t: number; ms: number }[]>(`return __largas.filter((x) => x.t >= ${t});`);
const ahora = () => pagina<number>(`return performance.now();`);

/** El estado de una parte, como lo dice la tabla. */
const estadoDe = (p: ParteComprobada) => (p.origen === "no-aplica" ? "No se comprueba" : p.origen === "sin-armado" ? "Sin armado" : p.cumple ? "Cumple" : !p.fallan && p.pendientes.length ? "Sin comprobar" : "No cumple");
const NOMBRE: Record<"muros" | "zapatas", string> = { muros: "Muros", zapatas: "Zapatas" };

try {
  // ─── En Node, la misma sesión ────────────────────────────────────────────────────────────────
  const wasm = readFileSync(join(RAIZ, "src", "nucleo", "pkg", "nucleo_bg.wasm"));
  await iniciarNucleo(wasm);
  const sa = Sesion.abrir(serializar(proyecto), sha256(new Uint8Array(wasm)));
  if (!sa.valido) throw new Error("no abre en Node");
  if (!(await sa.sesion.calcular()).ok) throw new Error("no calcula en Node");
  const s = sa.sesion;

  const cargada = new Promise<void>((r) => (alCargar = r));
  await cdp("Page.navigate", { url: `http://127.0.0.1:${PUERTO}/?proyecto=/p/mu5/proyecto.json` });
  await cargada;
  await pagina(`await __c.esperar(() => __c.estado() === "calculado");`);
  const huella = await pagina<string>(`return __c.huella();`);
  comprobar(huella === s.huella, `el núcleo, calculado en Chrome con la huella de Node (${huella.slice(0, 12)})`);

  // ─── Al entrar, el armado de toda la obra ───────────────────────────────────────────────────
  log("\n## Comprobación: al entrar, el armado de toda la obra, con el muro y su zapata corrida");
  const t0 = await ahora();
  const ms = await pagina<number>(`const t0 = performance.now(); __c.boton("Comprobación").click(); await __c.esperar(() => document.querySelector("[data-propuesta]") && !/Proponiendo/.test(document.body.textContent)); return performance.now() - t0;`);
  log(`  (información: ${(ms / 1000).toFixed(1)} s hasta tener la propuesta)`);
  const an = datosArmar(s, { tipos: TIPOS_COMPROBACION, soloSinArmado: true });
  if (!an.valido) throw new Error("no propone en Node");
  const esperado = aplicar(proyecto, { op: "armado", armado: an.valor.armado });
  if (!esperado.ok) throw new Error("lo propuesto en Node no vale");
  await guardar();
  const guardado = readFileSync(FICHERO, "utf8");
  const a = esperado.proyecto.armado!;
  comprobar(guardado === serializar(esperado.proyecto), `guardado, el proyecto es el de \`datosArmar\` en Node con la operación \`armado\`, byte a byte (${Object.keys(a.muros ?? {}).length} muros, ${Object.keys(a.zapatasCorridas ?? {}).length} zapatas corridas, ${Object.keys(a.zapatas ?? {}).length} zapatas aisladas)`);
  comprobar(!!a.muros && !!a.zapatasCorridas, "lo propuesto lleva el armado del muro y su zapata corrida");
  await captura("1-propuesto");

  // ─── Las tablas de Muros y de Zapatas ──────────────────────────────────────────────────────
  log("\n## Las tablas, frente a Node");
  for (const tipo of ["muros", "zapatas"] as const) {
    const n = datosComprobaciones(s, tipo, a);
    if (!n.valido) throw new Error(`no comprueba ${tipo} en Node`);
    const partes = n.valor.partes;
    const ms2 = await pagina<number>(`const t0 = performance.now(); __c.abrir("Comprobaciones"); __c.tipo(${JSON.stringify(NOMBRE[tipo])}).click(); await __c.esperar(() => { const f = __c.filas(); return f.length === ${partes.length} && f[0][0] === ${JSON.stringify(partes[0]?.pieza ?? "")} && !/comprobando/.test(__c.resumen()); }); return performance.now() - t0;`);
    const filas = await pagina<string[][]>(`return __c.filas();`);
    const difieren: string[] = [];
    let mayor = 0;
    filas.forEach((f, i) => {
      const p = partes[i]!;
      const u = f[4] === "—" ? null : Number(f[4]!.replace(",", "."));
      const du = u === null || p.aprovechamiento === null ? (u === p.aprovechamiento ? 0 : Infinity) : Math.abs(u - p.aprovechamiento);
      mayor = Math.max(mayor, du);
      if (f[0] !== p.pieza || f[3] !== (p.texto ?? "—") || f.at(-1) !== estadoDe(p) || du > 0.0051) difieren.push(`${p.clave}: «${f[3]}» ${f[4]} ${f.at(-1)} / «${p.texto}» ${p.aprovechamiento} ${estadoDe(p)}`);
    });
    comprobar(filas.length === partes.length && !difieren.length, `${NOMBRE[tipo]}: ${filas.length} filas, las de Node (pieza, armado y estado idénticos; el aprovechamiento, a ${mayor.toExponential(1)} de lo que se enseña)${difieren.length ? `\n    ${difieren.slice(0, 5).join("\n    ")}` : ""} · ${(ms2 / 1000).toFixed(2)} s`);
    await captura(`2-${tipo}`);
  }

  // ─── Los bancos de armado del muro y de su zapata corrida ─────────────────────────────────
  log("\n## Los bancos de armado");
  const tF = await ahora();
  for (const [tipo, clave, croquis] of [
    ["muros", Object.keys(a.muros!)[0]!, "muros"],
    ["zapatas", `ZK:${Object.keys(a.zapatasCorridas!)[0]!}`, "zapataCorrida"],
  ] as const) {
    const n = datosComprobaciones(s, tipo, a);
    if (!n.valido) throw new Error("no comprueba en Node");
    const k = n.valor.partes.findIndex((p) => p.clave === clave);
    const fn = datosComprobacion(s, tipo, clave, a);
    if (k < 0 || !fn.valido) throw new Error(`no hay ficha de ${clave} en Node`);
    const r = await pagina<{ filas: number; croquis: boolean; estado: string }>(`__c.abrir("Comprobaciones"); if (__c.tipo(${JSON.stringify(NOMBRE[tipo])}).getAttribute("aria-pressed") !== "true") __c.tipo(${JSON.stringify(NOMBRE[tipo])}).click(); await __c.esperar(() => __c.filas().length === ${n.valor.partes.length} && __c.filas()[${k}]?.[0] === ${JSON.stringify(n.valor.partes[k]!.pieza)}); document.querySelectorAll("[data-tabla-comprobacion] tbody tr")[${k}].dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); await __c.esperar(() => __c.modulo() && document.querySelector('[data-croquis-armado="${croquis}"]')); return { filas: __c.modulo().querySelectorAll("tbody tr").length, croquis: true, estado: document.querySelector("[data-estado-ficha]").textContent };`);
    comprobar(r.filas === fn.valor.filas.length && r.croquis && r.estado === estadoDe(n.valor.partes[k]!), `${clave}: el banco de armado, con su croquis y las ${r.filas} filas del módulo de Node; «${r.estado}»`);
    await captura(`3-${croquis}`);
  }
  const largas = (await largasDesde(t0)).filter((x) => x.ms > 50);
  const enFicha = largas.filter((x) => x.t >= tF);
  comprobar(!largas.length, `sin tareas largas en el hilo principal desde la propuesta (${largas.map((x) => `${x.ms.toFixed(0)} ms`).join(", ") || "ninguna"}${enFicha.length ? `; ${enFicha.length} en los bancos` : ""})`);
} catch (e) {
  comprobar(false, `excepción: ${e instanceof Error ? e.message : String(e)}`);
  try {
    log(`  pantalla: ${await pagina<string>(`return JSON.stringify({ filas: __c.filas().length, primera: __c.filas()[0], resumen: __c.resumen() });`)}`);
    await captura("fallo");
  } catch {
    // la página ya no contesta
  }
} finally {
  ws.close();
  chrome.kill();
  servidor.close();
  log(`\n${fallos ? `${fallos} FALLOS` : "Todo bien"}`);
  writeFileSync(join(import.meta.dirname, "out_chrome.txt"), salida.join("\n") + "\n");
  try {
    rmSync(perfil, { recursive: true, force: true });
    rmSync(datos, { recursive: true, force: true });
  } catch {
    // Chrome puede tener aún el perfil abierto
  }
  process.exit(fallos ? 1 : 0);
}
