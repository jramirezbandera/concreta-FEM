/**
 * Pinta las estampas del inicio. Un solo contexto WebGL para todas (Chrome no da más de 16), fuera de
 * la página: cada una se pinta en él y se copia a su lienzo 2D. Es aparte del de las vistas
 * (`vistas/renderer.ts`, que lleva la cuenta de su propio tamaño) y se suelta al salir del inicio.
 * Los colores por tipo de pieza y la luz son los del 3D de la app.
 */
import { AmbientLight, BufferAttribute, BufferGeometry, Color, DirectionalLight, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshLambertMaterial, OrthographicCamera, Scene, WebGLRenderer } from "three";
import { PALETAS } from "../vistas/vista3d.ts";
import { tipoDe, type Encuadre, type Estampa } from "./estampa.ts";

let gl: WebGLRenderer | null | undefined;

function renderer(): WebGLRenderer | null {
  if (gl !== undefined) return gl;
  if (typeof window === "undefined" || typeof (window as { WebGL2RenderingContext?: unknown }).WebGL2RenderingContext === "undefined") return (gl = null);
  try {
    gl = new WebGLRenderer({ antialias: true, alpha: true });
    gl.setClearColor(0x000000, 0);
  } catch {
    gl = null;
  }
  return gl;
}

export function soltarPintor(): void {
  gl?.dispose();
  gl?.forceContextLoss();
  gl = undefined;
}

/** Dibuja `e` en `lienzo`, de w × h px de pantalla. Sin WebGL lo deja vacío. */
export function pintar(lienzo: HTMLCanvasElement, e: Estampa, q: Encuadre, w: number, h: number, tema: "light" | "dark"): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const [W, H] = [Math.round(w * dpr), Math.round(h * dpr)];
  if (lienzo.width !== W) lienzo.width = W;
  if (lienzo.height !== H) lienzo.height = H;
  const c2 = lienzo.getContext("2d");
  const r = renderer();
  if (!c2) return;
  c2.clearRect(0, 0, W, H);
  if (!r || !e.triangulos.length || !W || !H) return;

  const paleta = PALETAS[tema];
  const nt = e.tipo.length;
  const color = new Float32Array(9 * nt);
  const tintas = new Map<number, Color>();
  for (let t = 0; t < nt; t++) {
    const k = e.tipo[t]!;
    let c = tintas.get(k);
    if (!c) {
      const tipo = tipoDe(k);
      tintas.set(k, (c = new Color(tipo === "apoyo" ? paleta.apoyo : paleta.solido[tipo])));
    }
    for (let v = 0; v < 3; v++) c.toArray(color, 9 * t + 3 * v);
  }
  const caras = new BufferGeometry();
  caras.setAttribute("position", new BufferAttribute(e.triangulos, 3));
  caras.setAttribute("color", new BufferAttribute(color, 3));
  const lineas = new BufferGeometry();
  lineas.setAttribute("position", new BufferAttribute(e.aristas, 3));
  // Las caras, un poco detrás de sus aristas
  const matCaras = new MeshLambertMaterial({ vertexColors: true, flatShading: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  // Con muchas aristas en poco sitio (un edificio de 7 plantas en una miniatura), más tenues: si no, es una mancha negra
  const densidad = e.aristas.length / 6 / (w * h);
  // En oscuro, claras: las negras del 3D no se ven contra el fondo, y un pórtico de acero es casi todo aristas
  const matLineas = new LineBasicMaterial({ color: tema === "dark" ? paleta.pilar : paleta.arista, transparent: true, opacity: Math.max(0.16, Math.min(0.62, 0.62 - 0.9 * densidad)) });

  const escena = new Scene();
  escena.add(new AmbientLight(0xffffff, 1.6));
  const sol = new DirectionalLight(0xffffff, 1.4);
  sol.position.set(1, -2, 3);
  escena.add(sol);
  const [malla, trazos] = [new Mesh(caras, matCaras), new LineSegments(lineas, matLineas)];
  malla.frustumCulled = trazos.frustumCulled = false;
  escena.add(malla, trazos);

  // La cámara, por sus ejes: x a la derecha, y hacia arriba, z hacia quien mira; el píxel (0, 0) del encuadre, arriba a la izquierda
  const [d, a, f] = [q.derecha, q.arriba, q.fondo];
  const lejos = q.cerca[1] + 1;
  const camara = new OrthographicCamera(-q.cx / q.k, (w - q.cx) / q.k, q.cy / q.k, (q.cy - h) / q.k, 0, lejos - q.cerca[0] + 1);
  camara.matrixAutoUpdate = false;
  camara.matrix.copy(new Matrix4().makeBasis({ x: d[0], y: d[1], z: d[2] } as never, { x: a[0], y: a[1], z: a[2] } as never, { x: f[0], y: f[1], z: f[2] } as never));
  camara.matrix.setPosition(f[0] * lejos, f[1] * lejos, f[2] * lejos);
  camara.matrixWorldNeedsUpdate = true;

  // Al doble de lo que se ve: los trazos salen finos y limpios al reducir
  const s = Math.min(2, r.capabilities.maxTextureSize / Math.max(W, H));
  r.setPixelRatio(1);
  r.setSize(Math.round(W * s), Math.round(H * s), false);
  r.render(escena, camara);
  c2.imageSmoothingEnabled = true;
  c2.imageSmoothingQuality = "high";
  c2.drawImage(r.domElement, 0, 0, W, H);
  caras.dispose();
  lineas.dispose();
  matCaras.dispose();
  matLineas.dispose();
}
