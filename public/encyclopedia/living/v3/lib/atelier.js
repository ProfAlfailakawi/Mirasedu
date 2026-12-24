// The workshop: parts shared by the scenes that are built as real objects (brass, walnut, glass, sunlight).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene, RoundedBox, TAU, shadowed, ease, easeBack, clamp01, stag, glow, setSpr, P, toAr } from './a8-kit.js?v=51';
import { wood, brass, steel, clay, card, enamel, glass, glassBlock, caustics, sunlight, dusk, contact, detail, crystal, boxPlanes, blockPlanes } from '../../look.js?v=51';
export { THREE, scene, RoundedBox, TAU, shadowed, ease, easeBack, clamp01, stag, glow, setSpr, P, toAr, wood, brass, steel, clay, card, enamel, glass, glassBlock, caustics, sunlight, dusk, contact, detail, crystal, boxPlanes, blockPlanes, mergeGeometries };

import { sprite } from '../../kit.js?v=51';
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const mesh = (geo, material, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, material); m.position.set(x, y, z); return m; };
export const lathe = (pts, material, seg = 56) => new THREE.Mesh(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg), material);
export const cyl = (r0, r1, h, material, seg = 32) => new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, seg), material);
export const box = (w, h, d, r, material) => new THREE.Mesh(RoundedBox(w, h, d, r), material);
export const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };

// A spring that overshoots and settles, for anything that hangs, tips or lands.
export function spring(k = 40, c = 5, v = 0) { return { x: v, v: 0, to: v, step(dt) { const n = 2; for (let i = 0; i < n; i++) { const h = dt / n; this.v += (k * (this.to - this.x) - c * this.v) * h; this.x += this.v * h; } return this.x; } }; }

// Canvas picture on any surface.
export function picture(w, h, draw, { srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.userData = { c, g, redraw(fn) { fn(g, w, h); t.needsUpdate = true; } }; return t;
}
export const font = (px, weight = 800, title = false) => `${weight} ${px}px ${title ? '"Reem Kufi", ' : ''}Tajawal, sans-serif`;

// A cream plaque with a brass rim that always faces the reader.
export function plaque(text, w = 0.2, { size = 46, sub = '', color = '#2a2018', order = 12 } = {}) {
  const W = Math.round(w * 2300), H = Math.round(size * (sub ? 2.95 : 1.9)) + 26;
  const draw = (g, tx) => {
    g.clearRect(0, 0, W, H); g.save(); g.shadowColor = 'rgba(40,22,6,.42)'; g.shadowBlur = 12; g.shadowOffsetY = 5;
    const r = Math.min(H * 0.36, 34), a = g.createLinearGradient(0, 0, 0, H); a.addColorStop(0, '#f3d79a'); a.addColorStop(0.5, '#a87a2c'); a.addColorStop(1, '#e4bd6c');
    g.fillStyle = a; g.beginPath(); g.roundRect(10, 7, W - 20, H - 20, r); g.fill(); g.restore();
    const b = g.createLinearGradient(0, 0, 0, H); b.addColorStop(0, '#fffaf0'); b.addColorStop(1, '#f3e6cd'); g.fillStyle = b; g.beginPath(); g.roundRect(15, 12, W - 30, H - 30, r - 5); g.fill();
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl'; g.fillStyle = color; g.font = font(size);
    g.fillText(tx[0], W / 2, sub ? H * 0.34 : H * 0.475, W - 52); if (sub) { g.font = font(size * 0.94, 800); g.fillStyle = '#9a6a1c'; g.fillText(tx[1], W / 2, H * 0.67, W - 52); }
  };
  const t = picture(W, H, (g) => draw(g, [text, sub]));
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, depthTest: false, toneMapped: false }));
  s.userData = { plate: true, aspect: H / W, w, say(a, b = '') { t.userData.redraw((g) => draw(g, [a, b])); } }; s.renderOrder = order; s.scale.setScalar(0.0001);
  return s;
}

// Many copies of one geometry in a single draw. put(i, position, quaternion|euler, scale)
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();
export function many(geo, material, n) {
  const m = new THREE.InstancedMesh(geo, material, n); m.frustumCulled = false;
  m.userData.put = (i, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => { m.setMatrixAt(i, _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz))); };
  return m;
}
// A chain of real links between two points.
export function chain(a, b, material, { link = 0.0072, wire = 0.00088 } = {}) {
  const d = b.clone().sub(a), L = d.length(), n = Math.max(2, Math.round(L / (link * 0.72))), geo = new THREE.TorusGeometry(link * 0.42, wire, 6, 12); geo.scale(0.72, 1, 1);
  const m = many(geo, material, n), q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()), t = new THREE.Quaternion();
  for (let i = 0; i < n; i++) { t.setFromAxisAngle(V(0, 1, 0), (i % 2) * Math.PI / 2); _m.compose(a.clone().lerp(b, (i + 0.5) / n), q.clone().multiply(t), V(1, 1, 1)); m.setMatrixAt(i, _m); }
  m.castShadow = true; return m;
}
// A knurled brass screw or foot.
export function screw(r = 0.012, h = 0.012, material) {
  const g = new THREE.Group(), s = new THREE.Shape(), n = 22; for (let i = 0; i <= n * 2; i++) { const a = i / (n * 2) * TAU, k = i % 2 ? r : r * 0.93; i ? s.lineTo(Math.cos(a) * k, Math.sin(a) * k) : s.moveTo(Math.cos(a) * k, Math.sin(a) * k); }
  const head = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: h * 0.6, bevelEnabled: true, bevelThickness: h * 0.12, bevelSize: r * 0.07, bevelSegments: 1 }), material); head.rotation.x = -Math.PI / 2; head.position.y = h * 0.4; g.add(head);
  g.add(mesh(new THREE.CylinderGeometry(r * 0.45, r * 0.55, h, 18), material, 0, h * 0.1, 0)); return g;
}
// Prism of glass or wood with sloping sides and small bright bevels; every facet is flat.
export function facetBlock(w, d, h, { slope = 0, bevel = 0.004, corner = 0.008 } = {}) {
  const rings = [[0, bevel], [bevel, 0], [h - bevel, slope], [h, slope + bevel]].map(([y, i]) => { const x = w / 2 - i, z = d / 2 - i, c = corner; return [[x - c, z], [-x + c, z], [-x, z - c], [-x, -z + c], [-x + c, -z], [x - c, -z], [x, -z + c], [x, z - c]].map(([a, b]) => [a, y, b]); });
  const pos = [], tri = (a, b, c) => pos.push(...a, ...b, ...c);
  for (let k = 0; k < 3; k++) for (let i = 0; i < 8; i++) { const j = (i + 1) % 8, a = rings[k][i], b = rings[k][j], c = rings[k + 1][j], e = rings[k + 1][i]; tri(a, c, b); tri(a, e, c); }
  for (let i = 1; i < 7; i++) { tri(rings[3][0], rings[3][i + 1], rings[3][i]); tri(rings[0][0], rings[0][i], rings[0][i + 1]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}
// Text that lies on an object (white, softly lit).
export function inlay(text, w, h, { color = '#ffffff', size = 0.62, shade = 'rgba(0,0,0,.45)', weight = 800, title = false } = {}) {
  const H = 160, W = Math.round(H * w / h); const t = picture(W, H, (g) => { g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl'; g.font = font(H * size, weight, title); g.shadowColor = shade; g.shadowBlur = 10; g.shadowOffsetY = 3; g.fillStyle = color; g.fillText(text, W / 2, H * 0.53, W * 0.94); });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); m.renderOrder = 7; return m;
}
// Flat layers on the page that wake with the scene.
export function lay(S, layer, { x = 0, z = 0, delay = 0.2, dur = 1.6, k = 1 } = {}) { layer.position.x = x; layer.position.z = z; S.g.add(layer); const r = { k }; S.loop((t, dt, e) => layer.userData.set(smooth((t - delay) / dur) * e * r.k, t)); return r; }
// One piece of cut glass. gem(geometry, color, planes) → mesh with userData.glowTo(k).
export function gem(geo, color, planes, o = {}) { const m = new THREE.Mesh(geo, crystal(color, planes, o)); m.castShadow = true; m.renderOrder = o.order || 3; m.userData.glowTo = (k) => { m.material.userData.crystal.uGlow.value = k; }; return m; }
export const gemCube = (s, h, color, o = {}) => gem(RoundedBox(s, h, s, Math.min(0.0032, h / 3)), color, boxPlanes(s, h, s), { depth: 0.034, floor: -h / 2 - 0.004, ...o });
export const gemBlock = (w, d, h, color, { slope = 0, bevel = 0.0035, corner = 0.011, ...o } = {}) => gem(facetBlock(w, d, h, { slope, bevel, corner }), color, blockPlanes(w, d, h, slope, corner), { depth: 0.13, floor: -0.01, ...o });

// A floating line of text that always faces the reader. → sprite (userData.aspect), width in page units.
export const words = (text, w = 0.16, { border = 0xd4ad55, dark = false, size = 40, title = false, weight = 800, px = 420 } = {}) => { const s = sprite(text, w, { size, weight, title, width: Math.round(Math.max(px, Math.max(...text.split('\n').map((l) => l.length)) * size * 0.62)), ...(dark ? { bg: 'rgba(31,27,22,.92)', color: '#f3dca2' } : { bg: 'rgba(253,250,243,.97)', border: '#' + new THREE.Color(border).getHexString() }) }); s.renderOrder = 12; s.material.depthTest = false; return s; };

// A cut stone that hangs from its top: rings of [height, radius]; every facet is flat, and the light really travels between them.
export function jewel(rings, color, { sides = 8, ...o } = {}) {
  const pos = [], planes = [], P = rings.map(([y, r], k) => Array.from({ length: sides }, (_, i) => { const a = (i + (k % 2) * 0.0) / sides * TAU; return V(Math.cos(a) * r, y, Math.sin(a) * r); }));
  const tri = (a, b, c) => { const n = b.clone().sub(a).cross(c.clone().sub(a)); if (n.lengthSq() < 1e-14) return null; n.normalize(); let d = n.dot(a), q = [a, b, c]; if (d < 0) { n.negate(); d = -d; q = [a, c, b]; } q.forEach((v) => pos.push(v.x, v.y, v.z)); return [n.x, n.y, n.z, d]; };
  const keep = (p) => { if (p && !planes.some((q) => Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) + Math.abs(q[2] - p[2]) + Math.abs(q[3] - p[3]) * 50 < 0.02)) planes.push(p); };
  for (let k = 0; k + 1 < P.length; k++) for (let i = 0; i < sides; i++) { const j = (i + 1) % sides; keep(tri(P[k][i], P[k][j], P[k + 1][j])); keep(tri(P[k][i], P[k + 1][j], P[k + 1][i])); }
  for (const R of [P[0], P[P.length - 1]]) { const c = V(0, R[0].y, 0); for (let i = 0; i < sides; i++) keep(tri(c, R[i], R[(i + 1) % sides])); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return gem(g, color, planes, { depth: 0.05, floor: -0.3, ...o });
}
// A flat metal band standing upright in the xy plane, with softened edges.
export function band(r, w, h, material) { const a = r - w / 2, b = r + w / 2, q = h / 2, c = Math.min(w, h) * 0.18; const m = new THREE.Mesh(new THREE.LatheGeometry([[a, -q + c], [a + c, -q], [b - c, -q], [b, -q + c], [b, q - c], [b - c, q], [a + c, q], [a, q - c], [a, -q + c]].map(([x, y]) => new THREE.Vector2(x, y)), 96).rotateX(Math.PI / 2), material); m.castShadow = m.receiveShadow = true; return m; }
