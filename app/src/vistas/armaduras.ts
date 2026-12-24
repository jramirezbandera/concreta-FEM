/**
 * Las barras del armado en el 3D (`docs/fem3d/armado-3d.md`): un tubo por cada tramo recto,
 * con su diámetro de verdad. De lejos, uno de menos de un píxel no se vería o parpadearía: el shader lo
 * ensancha hasta un píxel y lo acerca al color del fondo en la misma proporción, como si se viera a trozos.
 *
 * Instanciado: la geometría es un único cilindro y cada barra, dos puntos, un radio y un color.
 */
import { BufferAttribute, Color, InstancedBufferAttribute, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, ShaderMaterial, Sphere, Vector3 } from "three";
import { COLORES_BARRAS_3D, type Armaduras3D } from "../../../src/visor/armaduras3d.ts";
import { rellenoTema } from "../lienzo/pintura.ts";

/** Las caras del tubo; en una obra grande, menos: de lejos no se distinguen. */
const CARAS = [6, 4] as const;
const MUCHAS = 150_000;

/** El material, de la página (`MAT` de `vista3d.ts`): los uniformes se ponen al pintar cada vista. */
export const MATERIAL_ARMADURAS = new ShaderMaterial({
  uniforms: { uAlto: { value: 1 }, uFondo: { value: new Color() } },
  clipping: true,
  vertexShader: `
    attribute vec3 aDesde;
    attribute vec3 aHasta;
    attribute float aRadio;
    attribute vec3 aColor;
    uniform float uAlto;
    varying vec3 vColor;
    varying vec3 vNormal;
    varying float vParte;
    #include <clipping_planes_pars_vertex>
    void main() {
      vec3 A = ( modelViewMatrix * vec4( aDesde, 1.0 ) ).xyz;
      vec3 B = ( modelViewMatrix * vec4( aHasta, 1.0 ) ).xyz;
      vec3 d = B - A;
      float l = length( d );
      d = l > 0.0 ? d / l : vec3( 1.0, 0.0, 0.0 );
      vec3 u = normalize( cross( d, abs( d.z ) < 0.9 ? vec3( 0.0, 0.0, 1.0 ) : vec3( 1.0, 0.0, 0.0 ) ) );
      vec3 v = cross( d, u );
      vec3 n = position.x * u + position.y * v;
      vec3 C = mix( A, B, position.z );
      // Lo que mide un píxel ahí, m (en ortográfica, igual en todas partes)
      float px = 2.0 / ( projectionMatrix[ 1 ][ 1 ] * uAlto ) * ( projectionMatrix[ 3 ][ 3 ] == 1.0 ? 1.0 : max( - C.z, 0.01 ) );
      float r = max( aRadio, 0.6 * px );
      vParte = clamp( aRadio / r, 0.55, 1.0 );
      vColor = aColor;
      vNormal = n;
      // Medio diámetro más por cada punta, para que en un doblez no quede un hueco
      vec4 mvPosition = vec4( C + r * n + d * ( 2.0 * position.z - 1.0 ) * aRadio, 1.0 );
      gl_Position = projectionMatrix * mvPosition;
      #include <clipping_planes_vertex>
    }`,
  fragmentShader: `
    uniform vec3 uFondo;
    varying vec3 vColor;
    varying vec3 vNormal;
    varying float vParte;
    #include <clipping_planes_pars_fragment>
    void main() {
      #include <clipping_planes_fragment>
      float luz = 0.55 + 0.5 * max( dot( normalize( vNormal ), vec3( 0.25, 0.5, 0.829 ) ), 0.0 );
      gl_FragColor = vec4( mix( uFondo, vColor * mix( 1.0, luz, vParte ), vParte ), 1.0 );
      #include <colorspace_fragment>
    }`,
});

type Cilindro = { posicion: BufferAttribute; indice: BufferAttribute };
/** El cilindro de radio 1 entre z = 0 y 1, sin tapas. */
const [CILINDRO, PRISMA] = CARAS.map((caras) => {
  const p = new Float32Array(3 * 2 * caras);
  const idx: number[] = [];
  for (let i = 0; i < caras; i++) {
    const a = (2 * Math.PI * i) / caras;
    p.set([Math.cos(a), Math.sin(a), 0, Math.cos(a), Math.sin(a), 1], 6 * i);
    const [k, s] = [2 * i, 2 * ((i + 1) % caras)];
    idx.push(k, s, k + 1, s, s + 1, k + 1);
  }
  return { posicion: new BufferAttribute(p, 3), indice: new BufferAttribute(new Uint16Array(idx), 1) };
}) as [Cilindro, Cilindro];

/** Lo que se dibuja de unas armaduras: las barras que se ven, con las elegidas en el color de la selección. */
export function mallaArmaduras(a: Armaduras3D, visibles: Uint32Array, elegidos: ReadonlySet<string>, tema: "light" | "dark", seleccion: string): Mesh {
  const n = visibles.length;
  const seg = new Float32Array(6 * n);
  const radio = new Float32Array(n);
  const color = new Uint8Array(3 * n);
  const bytes = (c: string): [number, number, number] => {
    const x = new Color(c);
    return [Math.round(255 * x.r), Math.round(255 * x.g), Math.round(255 * x.b)];
  };
  const grupos = COLORES_BARRAS_3D.map((c) => bytes(rellenoTema(c, tema)));
  const elegida = bytes(seleccion);
  const po = a.piezas.map((p) => elegidos.has(p.id));
  const oo = a.objetos.map((o) => elegidos.has(o));
  let [x0, y0, z0, x1, y1, z1] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let k = 0; k < n; k++) {
    const i = visibles[k]!;
    for (let j = 0; j < 6; j++) seg[6 * k + j] = a.segmentos[6 * i + j]!;
    radio[k] = a.diametro[i]! / 2000;
    color.set(po[a.pieza[i]!] || oo[a.objeto[i]!] ? elegida : grupos[a.grupo[i]!]!, 3 * k);
    for (const j of [0, 3]) {
      const [x, y, z] = [seg[6 * k + j]!, seg[6 * k + j + 1]!, seg[6 * k + j + 2]!];
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      z0 = Math.min(z0, z);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
      z1 = Math.max(z1, z);
    }
  }
  const g = new InstancedBufferGeometry();
  const c = n > MUCHAS ? PRISMA : CILINDRO;
  g.setAttribute("position", c.posicion);
  g.setIndex(c.indice);
  const b = new InstancedInterleavedBuffer(seg, 6, 1);
  g.setAttribute("aDesde", new InterleavedBufferAttribute(b, 3, 0));
  g.setAttribute("aHasta", new InterleavedBufferAttribute(b, 3, 3));
  g.setAttribute("aRadio", new InstancedBufferAttribute(radio, 1));
  g.setAttribute("aColor", new InstancedBufferAttribute(color, 3, true));
  g.instanceCount = n;
  // (Three la calcularía del cilindro)
  g.boundingSphere = new Sphere(new Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), n ? Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 : 0);
  return new Mesh(g, MATERIAL_ARMADURAS);
}
