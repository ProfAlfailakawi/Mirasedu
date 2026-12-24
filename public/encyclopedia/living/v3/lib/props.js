// The cabinet of carved things that many scenes share. Each stands on y = 0, about 0.1 tall, and looks to +z.
// drawer a: book horn frame cine scope globe clock hour lens cap laptop phone
// drawer b: plan bag ink quill watch peg jiga jigb cup bulb magnet screen mail trophy mic phones
// drawer c: campus sat dish bank cabinet desk board brain blocks chip proj lamp lock shelf
// Made by scripts/living-models/props.py. A page opens only the drawers it needs: props('ab').then((M) => prop(M, 'book', { 0: 0x2f6fc4 })).
import * as THREE from 'three';
import { models, image, painted } from './model.js?v=51';
import { brass } from '../../look.js?v=51';
const FILE = { a: 'props', b: 'props2', c: 'props3' }, open = {};
const drawer = (d) => (open[d] ||= (() => { const shade = image(FILE[d] + '.webp', { srgb: false }), p = Promise.all([models(FILE[d] + '.bin.gz'), shade.ready]).then(([M]) => { Object.values(M).forEach((g) => { g.userData.shade = shade.texture; }); return M; }); p.catch(() => {}); return p; })());
export const props = (which = 'a') => { const p = Promise.all([...which].map(drawer)).then((L) => Object.assign({}, ...L)); return p; };
// slots: 0 main · 1 second · 2 paper · 3 dark · 4 wood · 5 light grey · 6 accent · 7 screen · 8 green · 9 white
export const PAL = [0x2c7f8c, 0xe8a93c, 0xfaf0da, 0x262a32, 0x8a5430, 0xd6d9dc, 0xc8402c, 0x7cc6ea, 0x5fa03c, 0xfbf8f0];
let gold; const metal = () => (gold ||= brass());
export function prop(M, name, colors = {}, { k = 1, roughness = 0.42 } = {}) {
  const g = new THREE.Group(), pal = PAL.map((c, i) => colors[i] ?? c); g.add(painted(M[name], pal, { ao: M[name].userData.shade, roughness })); if (M[name + '_b']) { const b = new THREE.Mesh(M[name + '_b'], metal()); b.castShadow = b.receiveShadow = true; g.add(b); }
  g.scale.setScalar(k); return g;
}
