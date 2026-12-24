// hexa: the blue hexagon that frames the figures of the third part of the book. Two rims of blue with a dark groove between them, a field, and honeycombs.
import { THREE, wood, brass, enamel, clamp01, TAU } from './atelier.js?v=52';
import { on } from './table.js?v=52';

export const hexShape = (r, hole = 0) => { const s = new THREE.Shape(), ring = (p, q, rev) => { for (let i = 0; i < 6; i++) { const a = (rev ? -i : i) / 6 * TAU; p[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); } p.closePath(); }; ring(s, r); if (hole) { const h = new THREE.Path(); ring(h, hole, true); s.holes.push(h); } return s; };
export const hexGeo = (r, h, b = 0, hole = 0) => new THREE.ExtrudeGeometry(hexShape(r, hole), { depth: h, bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelSegments: 3 }).rotateX(-Math.PI / 2);
// the blue of the print: light at the back right, violet at the foot
export const shade = (g, R, a = 0x6cc0f4, b = 0x3a55c4) => { const p = g.attributes.position, col = new Float32Array(p.count * 3), A = new THREE.Color(a), B = new THREE.Color(b), c = new THREE.Color(); for (let i = 0; i < p.count; i++) { c.copy(B).lerp(A, clamp01(0.5 + (p.getX(i) * 0.45 - p.getZ(i)) / (R * 1.9))); col.set([c.r, c.g, c.b], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g; };
export const blue = () => new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.30, clearcoat: 0.8, clearcoatRoughness: 0.2 });
export const SPAN = 0.52; // the side of the square that a field picture covers

// the plate of the page; field = a material whose picture covers SPAN by SPAN
export function plate(fieldM, { sz = 0.90, z = 0.012, floor = 0x213f98 } = {}) {
  const o = new THREE.Group(), bm = blue(), add = (geo, m, y) => { const q = new THREE.Mesh(geo, m); q.position.y = y; o.add(q); return q; };
  add(hexGeo(0.309, 0.007, 0.002), wood(0x5a3320, { scale: 2.2 }), 0.002); add(shade(hexGeo(0.308, 0.0110, 0.0018, 0.284), 0.308), bm, 0.0108); add(hexGeo(0.2845, 0.0012), enamel(0x14255c, { roughness: 0.8, clearcoat: 0 }), 0.0100); add(shade(hexGeo(0.274, 0.0116, 0.0014, 0.256), 0.274, 0x86d0fa, 0x4668d4), bm, 0.0108); add(hexGeo(0.2565, 0.0014, 0.0004, 0.2525), brass(), 0.0216); add(hexGeo(0.2545, 0.0110), enamel(floor), 0.0106);
  const g = new THREE.ShapeGeometry(hexShape(0.2528)).rotateX(-Math.PI / 2), u = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < u.count; i++) u.setXY(i, 0.5 + p.getX(i) / SPAN, 0.5 - p.getZ(i) / SPAN); o.userData.field = add(g, fieldM, 0.0222); o.scale.z = sz; o.position.z = z; return on(o);
}
// one honeycomb with a brass line and a coloured top
export function honey(r, h, color, { foot = 0.010, a = 0x8fd2fb, b = 0x3f60cc } = {}) {
  const o = new THREE.Group(), cell = (R, H, p, q) => { const m = new THREE.Mesh(shade(hexGeo(R - 0.0014, H - 0.0028, 0.0014), R, p, q), blue()); m.position.y = 0.0014; o.add(m); }; if (foot) cell(r + foot, 0.010, 0x4f8fe6, 0x2c46ae); cell(r, h, a, b);
  if (color != null) { const rim = new THREE.Mesh(hexGeo(r - 0.004, 0.0012, 0.0004, r - 0.0075), brass()), pad = new THREE.Mesh(hexGeo(r - 0.0075, 0.0012, 0.0002), enamel(color, { roughness: 0.3 })); rim.position.y = pad.position.y = h - 0.0002; o.add(rim, pad); o.userData.pad = pad; } o.userData.top = h + 0.0012; return on(o);
}
