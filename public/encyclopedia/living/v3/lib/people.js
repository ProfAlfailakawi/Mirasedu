// The little teacher and her students, shared by the scenes they live in.
import * as THREE from 'three';
import { models, image, painted } from './model.js?v=53';
const file = models('people.bin.gz'), shade = image('people.webp', { srgb: false }), ready = Promise.all([file, shade.ready]).then(([M]) => M); ready.catch(() => {});
export const people = () => ready;
// The packer numbers colours again inside every part, so each part says which of our colours its own numbers mean:
// 0 skin 1 hair 2 top 3 trousers or skirt 4 shoes 5 collar 6 chair 7 metal 8 seat 9 accent.
const PART = { student: [2, 5, 3, 4], chair: [6, 7], head0: [0, 1], head1: [0, 1, 9], head2: [0, 1], uarm: [2], farm: [2, 0], teacher: [0, 4, 3, 2, 5], tuarm: [2], tfarm: [2, 0] };
const part = (M, pal) => (n) => painted(M[n], PART[n].map((i) => pal[i]), { ao: shade.texture });
const TOPS = [0x2f8f8c, 0xe2a23a, 0xc9573f, 0x3f6ea8, 0x7b9a4a, 0x8a5a86], HAIR = [0x2c1f18, 0x4a2c1b, 0x1d1714, 0x5b3a22, 0x2a1d16, 0x3a261b], SKIN = [0xeab996, 0xd99f78, 0xf0c6a4, 0xc98c64, 0xe6b48e, 0xdba47e];
function arms(P, u, f, x, y, z, L) { return [-1, 1].map((k) => { const sh = new THREE.Group(), el = new THREE.Group(); sh.position.set(k * x, y, z); el.position.y = -L; sh.add(P(u), el); el.add(P(f)); sh.rotation.order = 'ZXY'; return { sh, el, k, rx: 0, ex: 0, rz: k * 0.1, ez: 0 }; }); }
// Eases an arm toward (shoulder x, elbow x, shoulder z).
export function pose(a, rx, ex, rz, dt, w = 7) { const d = (o, p, v) => { o[p] = THREE.MathUtils.damp(o[p], v, w, dt); }; d(a, 'rx', rx); d(a, 'ex', ex); d(a, 'rz', rz); a.sh.rotation.set(a.rx, 0, a.rz); a.el.rotation.x = a.ex; }
// A student on a chair, facing −z. kind: 0–5.
export function student(M, i, { chair } = {}) { const pal = [SKIN[i], HAIR[i], TOPS[i], [0x33425a, 0x4a4038, 0x2d3a45][i % 3], 0x2a2320, 0xf6f1e6, chair ?? 0xe2b071, 0xcfd2d6, 0x2f8a88, 0xe9b23f], P = part(M, pal); const g = new THREE.Group(), body = new THREE.Group(); body.rotation.y = Math.PI; const head = P('head' + [0, 1, 0, 2, 0, 1][i]); head.position.y = 0.081; const as = arms(P, 'uarm', 'farm', 0.0135, 0.0745, 0, 0.017); body.add(P('chair'), P('student'), head, ...as.map((a) => a.sh)); g.add(body); return { g, body, head, as }; }
// The teacher, standing, facing +z.
export function teacher(M, { pointer = false } = {}) { const pal = [0xeebf9c, 0x5e3520, 0x2f4f86, 0x243a60, 0x1e1a1a, 0xf6f1e6, 0xdca868, 0xcfd2d6, 0x2f8a88, 0xe9b23f], P = part(M, pal); const g = new THREE.Group(), head = P('head2'); head.position.y = 0.1235; const as = arms(P, 'tuarm', 'tfarm', 0.015, 0.115, 0, 0.021); g.add(P('teacher'), head, ...as.map((a) => a.sh)); if (pointer) { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.0007, 0.0012, 0.062, 8).translate(0, -0.031, 0), new THREE.MeshStandardMaterial({ color: 0xcaa15a, roughness: 0.4 })); s.position.y = -0.022; s.rotation.x = -0.25; as[0].el.add(s); } return { g, head, as }; }
