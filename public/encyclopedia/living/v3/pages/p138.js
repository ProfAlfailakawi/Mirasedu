// p138: an open book waits between six inkwells. Read the contribution, touch the scholar's inkwell, and the quill rises and writes that name on the page.
import { THREE, scene, V, brass, wood, enamel, glow, easeBack, clamp01, smooth, contact, lay, sunlight, mesh, box, picture, words, setSpr, TAU } from '../lib/atelier.js?v=51';
import { shuffled } from '../lib/a2.js?v=51';
import { props, prop } from '../lib/props.js?v=51';

export const meta = { free: true, center: [0.5, 0.7], typeLabel: 'لعبة مطابقة' };
const WHO = [
  { n: 'أبو الأسود', col: 0xd9382b, hud: 'النقط والتشكيل لإصلاح اللسان', title: 'أبو الأسود الدؤلي', body: 'وضع النقط والتشكيل، وسيلة عملية لإصلاح اللسان وإعراب كتاب الله.' },
  { n: 'الخليل', col: 0xe0a818, hud: 'صاحب أول معجم عربي', title: 'الخليل بن أحمد', body: 'صاحب أول معجم عربي، وشرح مخارج الحروف وصفاتها شرحاً عميقاً ودقيقاً.' },
  { n: 'ابن سينا', col: 0x2a8fd0, hud: 'كتاب «أسباب حدوث الحروف»', title: 'ابن سينا', body: 'شرح مكونات الحنجرة واللسان، ووصف العملية العضوية للأصوات.' },
  { n: 'الجرجاني', col: 0x6f9a22, hud: 'تيسير النحو لأبناء اللغات الأخرى', title: 'الجرجاني', body: 'يسّر النحو العربي في صورة سهلة ليتعلم أبناء اللغات الأخرى القرآن ويفهموا معانيه.' },
  { n: 'علماء المسلمين', col: 0xa8408c, hud: 'العناية بمخارج الحروف للتصدي للحن', title: 'علماء المسلمين', body: 'اهتموا بالجانب الصوتي ومخارج الحروف للتصدي للحن الفاشي في الكلام.' },
  { n: 'زياد', col: 0xe8792a, hud: 'طلب ما يصلح كلام الناس', title: 'زياد', body: 'طلب ما يصلح كلام الناس بعدما كثر العجم وأفسدوا ألسن العرب.' },
];
const BK = 2.45, Y0 = 0.022, RX = 0.245, RZ = 0.225, IK = 1.12;
const rise = (t) => (0.07 + 0.13 * Math.sin(Math.min(1, t * 1.6) * Math.PI / 2) * (1 - 0.62 * t) + 0.05 * (1 - t)) * 0.1;
function leaf(s) { const g = new THREE.PlaneGeometry(1, 1, 20, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getX(i) + 0.5, t = s > 0 ? u : 1 - u; p.setXYZ(i, s * (0.0015 + 0.062 * t), rise(t) + 0.0005, -p.getY(i) * 0.082); } g.computeVertexNormals(); return g; }

export default function build(ctx) {
  const S = scene(ctx, meta), g = S.g, gold = brass(), walnut = wood(0x6e4226, { scale: 2.2 });
  lay(S, sunlight(1.0, 0.9, { turn: 0.4, tile: 0.9, k: 0.8 }), { delay: 0.2 }); lay(S, contact(0.82, 0.76, 0.62), { delay: 0.1 });
  // the writing desk: walnut, a leather pad, a brass line
  const desk = new THREE.Group(); [[0.64, 0.016, 0.6, walnut, 0.008], [0.6, 0.004, 0.56, gold, 0.0165], [0.592, 0.0045, 0.552, enamel(0x5c1f2a, { roughness: 0.62, clearcoat: 0.25 }), 0.0178]].forEach(([w, h, d, m, y]) => { const b = box(w, h, d, Math.min(h * 0.45, 0.006), m); b.position.y = y; b.castShadow = b.receiveShadow = true; desk.add(b); }); S.part(desk, 0, { dur: 0.8, rise: 0.04 });
  const bookG = new THREE.Group(); bookG.position.y = Y0; g.add(bookG); S.part(bookG, 0.25, { rise: 0.06 });
  // the two pages: names appear as they are written
  const line = [], wrote = [0, 0, 0, 0, 0, 0];
  const paper = [1, -1].map((s) => { const tex = picture(640, 840, (c, w, h) => paint(c, w, h, s)); const m = new THREE.Mesh(leaf(s), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82, polygonOffset: true, polygonOffsetFactor: -1 })); m.receiveShadow = true; m.scale.setScalar(BK); bookG.add(m); return { s, tex }; });
  function paint(c, w, h, s) {
    c.fillStyle = '#fbf1da'; c.fillRect(0, 0, w, h); c.strokeStyle = '#c79a45'; c.lineWidth = 6; c.strokeRect(40, 40, w - 80, h - 80); c.lineWidth = 2; c.strokeRect(54, 54, w - 108, h - 108); c.direction = 'rtl'; c.textAlign = 'right'; c.textBaseline = 'middle';
    for (let k = 0; k < 3; k++) { const y = h * (0.24 + k * 0.26); c.fillStyle = 'rgba(150,110,50,.28)'; c.fillRect(90, y + 58, w - 180, 3); const id = line[(s > 0 ? 0 : 3) + k]; if (id === undefined) continue; const q = wrote[id]; c.save(); c.beginPath(); c.rect(w - 84 - (w - 168) * q, y - 90, (w - 168) * q, 170); c.clip(); c.fillStyle = '#' + new THREE.Color(WHO[id].col).multiplyScalar(0.78).getHexString(); let f = 104; do { c.font = `700 ${f}px "Amiri","Noto Naskh Arabic","Geeza Pro",serif`; f -= 4; } while (c.measureText(WHO[id].title).width > w - 176 && f > 40); c.fillText(WHO[id].title, w - 88, y); c.restore(); }
  }
  const lamp = glow(0xffe2a0, 0.4, 0); lamp.position.set(0, Y0 + 0.07, 0); lamp.renderOrder = 7; g.add(lamp);

  const wells = WHO.map((w, i) => {
    const a = i * TAU / 6 + Math.PI / 6, x = Math.cos(a) * RX * (i === 1 || i === 4 ? 0 : 1.0), z = Math.sin(a) * RZ, s = new THREE.Group(); s.position.set(x, Y0, z); g.add(s); S.part(s, 0.4 + i * 0.12, { rise: 0.06 });
    const pot = new THREE.Group(), pen = new THREE.Group(); s.add(pot); g.add(pen); const gl = glow(w.col, 0.16, 0); gl.renderOrder = 8; gl.position.y = 0.03; s.add(gl);
    const hitz = mesh(new THREE.BoxGeometry(0.12, 0.13, 0.11), new THREE.MeshBasicMaterial({ visible: false }), 0, 0.055, 0); s.add(hitz);
    const tag = words(w.n, 0.05 + w.n.length * 0.0095, { border: w.col, size: 72 }); tag.position.set(x, Y0 + 0.004, z + 0.066); g.add(tag); const wide = 0.05 + w.n.length * 0.0095;
    const o = { w, i, s, pot, pen, gl, tag, wide, home: V(x, Y0 + 0.032, z), lean: x > 0.05 ? Math.PI : 0, solved: false, shake: 0, t: -1, k: 0 }; ctx.tap(hitz, () => pick(o)); return o;
  });
  props('ab').then((M) => { bookG.add(prop(M, 'book', { 0: 0x7a2432, 6: 0xc99a3c }, { k: BK })); wells.forEach((o) => { o.pot.add(prop(M, 'ink', { 0: o.w.col }, { k: IK, roughness: 0.3 })); const q = prop(M, 'quill', { 9: 0xfdf6e6, 2: 0xe6cf9c }, { k: 1.25 }); q.rotation.y = o.lean; o.pen.add(q); }); });

  const order = shuffled([0, 1, 2, 3, 4, 5], 23), A = V(), B = V(); let qi = -1, nextAt = 2.4, now = 0, busy = null, flash = 0;
  const show = () => { if (qi < 6) ctx.ui.hud(WHO[order[qi]].hud); };
  function pick(o) {
    if (qi < 0 || qi >= 6 || busy || o.solved) return;
    if (order[qi] !== o.i) { o.shake = 1; ctx.sfx.bad?.(); ctx.ui.toast('ليس هذا، حاول مجدداً'); return; }
    o.solved = true; o.t = 0; busy = o; o.row = line.length; line.push(o.i); ctx.sfx.good?.(); ctx.ui.card({ tag: 'رواد التصميم في تراثنا', title: o.w.title, body: o.w.body, color: o.w.col });
    qi++; nextAt = now + 3.4; if (qi >= 6) { ctx.ui.hud('أصبت الستة'); setTimeout(() => ctx.ui.done(), 2600); }
  }
  const spot = (row, u, out) => { const s = row < 3 ? 1 : -1, x = s > 0 ? 0.88 - 0.76 * u : 0.12 + 0.76 * u, r = s > 0 ? x : x; return out.set(s * (0.0015 + 0.062 * r) * BK, Y0 + (rise(r) + 0.001) * BK, (-0.041 + 0.082 * (0.27 + (row % 3) * 0.26)) * BK); };
  S.loop((t, dt, e) => {
    now = t; flash = Math.max(0, flash - dt * 0.8); if (qi < 0 && t > nextAt) { qi = 0; show(); } if (qi > 0 && qi < 6 && nextAt > 0 && t > nextAt) { nextAt = -1; ctx.ui.hideCard(); show(); }
    lamp.material.opacity = (0.10 + 0.05 * Math.sin(t * 2) + flash * 0.3) * e; lamp.scale.setScalar(0.42 + flash * 0.08);
    wells.forEach((o) => {
      o.k = easeBack(clamp01((t - 0.55 - o.i * 0.12) / 0.7)) * e; o.shake = Math.max(0, o.shake - dt * 1.7); const sh = Math.sin(o.shake * 34) * 0.16 * o.shake; o.pot.rotation.z = sh * 0.35; const P = o.pen; P.scale.setScalar(Math.max(0.0001, o.k)); P.visible = o.k > 0.01;
      if (o.t >= 0 && o.t < 3) {
        o.t += dt; const u = clamp01((o.t - 0.55) / 1.5); spot(o.row, smooth(u), B); const f = o.t < 0.55 ? smooth(o.t / 0.55) : o.t < 2.05 ? 1 : 1 - smooth((o.t - 2.05) / 0.6); A.copy(o.home).lerp(B, f); A.y += Math.sin(f * Math.PI) * 0.07; if (f === 1) { A.y += Math.abs(Math.sin(t * 17)) * 0.002; A.z += Math.sin(t * 23) * 0.003; } P.position.copy(A); P.rotation.set(0, 0, (f === 1 ? Math.sin(t * 13) * 0.07 : 0)); if (u > 0 && wrote[o.i] < 1) { wrote[o.i] = smooth(u); paper[o.row < 3 ? 0 : 1].tex.userData.redraw((c, w, h) => paint(c, w, h, o.row < 3 ? 1 : -1)); }
        if (o.t > 2.05 && busy === o) { busy = null; flash = 1; S.burst(B.clone().add(V(0, 0.02, 0)), o.w.col, 24, 0.3, 0.026); ctx.sfx.chime?.(); } if (o.t >= 3) o.t = -2;
      } else { P.position.copy(o.home); P.rotation.set(0, 0, sh + Math.sin(t * 1.3 + o.i * 1.7) * 0.03); }
      o.gl.material.opacity = (o.solved ? 0.32 + 0.08 * Math.sin(t * 2 + o.i) : 0.10 + 0.08 * Math.sin(t * 2.4 + o.i * 1.1)) * o.k; setSpr(o.tag, o.wide, smooth((t - 1.5 - o.i * 0.08) / 0.5) * e);
    });
  });
  return { update: S.update };
}
