// p61: four kinds of stimuli ride a brass orrery (a book, a gramophone, a painting, a film camera). Each flies into the screen in the middle until one lesson holds them all.
import { THREE, scene, V, brass, wood, glow, stag, easeBack, clamp01, smooth, contact, lay, sunlight, mesh, lathe, picture, words, setSpr, TAU } from '../lib/atelier.js?v=51';
import { props, prop } from '../lib/props.js?v=51';

export const meta = { free: true, center: [0.55, 0.65], typeLabel: 'مجسّم تفاعلي' };
const TOK = [
  { k: 'book', c: 0x3a86e6, t: 'مثيرات مكتوبة', b: 'النص المكتوب، كالكتاب والمقروء الإلكتروني.', pal: { 0: 0x2f6fc4 }, s: 1.32, y: 0.018, rx: 0.5 },
  { k: 'horn', c: 0xe0684a, t: 'مثيرات مسموعة', b: 'التسجيل الصوتي والتعليق الشفهي.', pal: { 0: 0xc4452f }, s: 1.3 },
  { k: 'frame', c: 0x22b5a8, t: 'مثيرات مصوّرة', b: 'الصور والرسوم والمجسّمات تقرّب الظاهرة الدقيقة إلى المتعلم.', pal: {}, s: 1.3 },
  { k: 'cine', c: 0xd4ad55, t: 'مثيرات متحرّكة إلكترونياً', b: 'صورة متحركة وصوت ونص معاً في مكان واحد.', pal: { 0: 0xb0742a }, s: 1.3, ry: -0.85 },
];
const RAD = 0.226, DISH = 0.078, TOP = 0.172, LK = 1.6;
// the lesson on the screen: a page, a voice, a picture and a play mark; each part appears when its stimulus arrives
function draw(g, w, h, on, t) {
  g.fillStyle = '#0f2438'; g.fillRect(0, 0, w, h); const c = ['#5aa2ff', '#ff8a66', '#3fd8c6', '#ffd070'], box = (x, y, a, b, k) => { g.globalAlpha = 0.14 + 0.86 * on[k]; g.fillStyle = on[k] > 0.05 ? '#f8f1e0' : '#1c3850'; g.beginPath(); g.roundRect(x, y, a, b, 12); g.fill(); };
  box(w * 0.53, h * 0.07, w * 0.43, h * 0.52, 0); g.globalAlpha = on[0]; g.fillStyle = c[0]; for (let i = 0; i < 6; i++) { const q = (i % 3 === 2 ? 0.22 : 0.36) * w * Math.min(1, on[0] * 1.3); g.fillRect(w * 0.925 - q, h * (0.13 + i * 0.075), q, h * 0.03); }
  box(w * 0.04, h * 0.07, w * 0.46, h * 0.52, 2); g.globalAlpha = on[2]; g.save(); g.beginPath(); g.roundRect(w * 0.055, h * 0.095, w * 0.43, h * 0.47, 8); g.clip(); g.fillStyle = '#9fdcf4'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffcf5a'; g.beginPath(); g.arc(w * 0.37, h * 0.2, h * 0.075, 0, TAU); g.fill(); g.fillStyle = '#4fae5a'; g.beginPath(); g.moveTo(0, h * 0.6); g.lineTo(w * 0.17, h * 0.27); g.lineTo(w * 0.3, h * 0.44); g.lineTo(w * 0.38, h * 0.34); g.lineTo(w * 0.52, h * 0.6); g.fill(); g.fillStyle = '#1f8f86'; g.beginPath(); g.moveTo(0, h * 0.6); g.lineTo(0, h * 0.5); g.quadraticCurveTo(w * 0.25, h * 0.42, w * 0.5, h * 0.54); g.lineTo(w * 0.5, h * 0.6); g.fill(); g.restore();
  box(w * 0.04, h * 0.66, w * 0.92, h * 0.27, 1); g.globalAlpha = on[1]; g.fillStyle = c[1]; for (let i = 0; i < 30; i++) { const a = h * (0.02 + 0.085 * Math.abs(Math.sin(i * 0.9 + t * 4) * Math.sin(i * 0.37 + t * 1.7))); g.fillRect(w * (0.075 + i * 0.0285), h * 0.795 - a, w * 0.014, a * 2); }
  if (on[3] > 0.02) { const r = h * 0.17 * on[3] * (1 + 0.05 * Math.sin(t * 4)); g.globalAlpha = 0.96 * on[3]; g.fillStyle = '#fffaf0'; g.beginPath(); g.arc(w / 2, h * 0.40, r, 0, TAU); g.fill(); g.fillStyle = '#d28a1c'; g.beginPath(); g.moveTo(w / 2 - r * 0.32, h * 0.40 - r * 0.5); g.lineTo(w / 2 + r * 0.55, h * 0.40); g.lineTo(w / 2 - r * 0.32, h * 0.40 + r * 0.5); g.fill(); } g.globalAlpha = 1;
}
function cog(r, n, h) { const s = new THREE.Shape(); for (let i = 0; i < n; i++) [[-0.27, 0.9], [-0.15, 1], [0.15, 1], [0.27, 0.9]].forEach(([k, q], j) => { const a = (i + k) / n * TAU, x = Math.cos(a) * r * q, y = Math.sin(a) * r * q; i || j ? s.lineTo(x, y) : s.moveTo(x, y); }); return new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelSize: 0.0008, bevelThickness: 0.0008, bevelSegments: 2 }).rotateX(-Math.PI / 2); }

export default function build(ctx) {
  const S = scene(ctx, meta), g = S.g, gold = brass(), pale = brass(0xf0ddb0), walnut = wood(0x7a4728, { scale: 2.2 });
  lay(S, sunlight(1.0, 0.85, { turn: 0.4, tile: 0.9, k: 0.8 }), { delay: 0.2 }); lay(S, contact(0.76, 0.72, 0.62), { delay: 0.1 });
  // the round table is itself a target: three rings of brass laid into walnut
  const table = new THREE.Group(), top = lathe([[0, 0], [0.275, 0], [0.287, 0.004], [0.291, 0.012], [0.287, 0.021], [0.279, 0.025], [0, 0.025]], walnut, 96); top.castShadow = top.receiveShadow = true; table.add(top); const rings = [0.268, 0.19, 0.112].map((r) => { const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0032, 10, 110), gold.clone()); m.material.emissive = new THREE.Color(0xffa53a); m.material.emissiveIntensity = 0; m.rotation.x = Math.PI / 2; m.scale.z = 0.5; m.position.y = 0.0252; table.add(m); return m; }); S.part(table, 0, { dur: 0.8, rise: 0.04 });
  // the works: a column with two cogs, four arms that turn together
  const col = lathe([[0, 0.024], [0.034, 0.024], [0.036, 0.03], [0.018, 0.038], [0.011, 0.05], [0.011, 0.082], [0.016, 0.09], [0.011, 0.098], [0.009, 0.13], [0.013, 0.142], [0.03, 0.152], [0.05, 0.158], [0.052, 0.163], [0, 0.163]], gold); col.castShadow = true; S.part(col, 0.25, { rise: 0.05 });
  const spider = new THREE.Group(), hub = new THREE.Mesh(cog(0.036, 24, 0.006), pale); hub.position.y = 0.055; hub.castShadow = true; spider.add(hub); S.part(spider, 0.45, { rise: 0.04 }); const side = new THREE.Mesh(cog(0.021, 14, 0.006), gold); side.position.set(0.052, 0.055, 0.017); const pin = mesh(new THREE.CylinderGeometry(0.0034, 0.0045, 0.042, 14), gold, 0.052, 0.044, 0.017); g.add(side, pin); S.part(side, 0.6); S.part(pin, 0.6);
  const arms = TOK.map((s, i) => {
    const a = i / 4 * TAU + 0.55, h = new THREE.Group(); h.rotation.y = -a; spider.add(h); const c = new THREE.CatmullRomCurve3([V(0.02, 0.058, 0), V(0.1, 0.05, 0), V(RAD - 0.03, 0.052, 0), V(RAD - 0.004, 0.06, 0), V(RAD, DISH - 0.006, 0)]), m = new THREE.Mesh(new THREE.TubeGeometry(c, 40, 0.0034, 12), gold); m.castShadow = true; h.add(m); const ball = mesh(new THREE.SphereGeometry(0.0062, 18, 14), pale, 0.112, 0.05, 0); h.add(ball);
    const dish = lathe([[0, -0.007], [0.014, -0.007], [0.034, -0.003], [0.047, 0.001], [0.049, 0.004], [0.046, 0.005], [0, 0.003]], gold, 56); dish.scale.set(1.35, 1, 1.35); dish.position.set(RAD, DISH, 0); dish.castShadow = dish.receiveShadow = true; h.add(dish); const lm = new THREE.MeshStandardMaterial({ color: s.c, emissive: s.c, emissiveIntensity: 0.05, roughness: 0.35 }), rim = new THREE.Mesh(new THREE.TorusGeometry(0.0600, 0.0025, 10, 64), lm); rim.rotation.x = Math.PI / 2; rim.position.set(RAD, DISH + 0.0052, 0); h.add(rim);
    const seat = new THREE.Group(); seat.position.set(RAD, DISH + 0.004, 0); h.add(seat); const gl = glow(s.c, 0.15, 0); gl.renderOrder = 8; gl.position.y = 0.045; seat.add(gl); return { s, i, a, h, seat, gl, lm, thing: new THREE.Group(), on: 0, st: 'ride', k: 0, hop: 0 };
  });
  // the screen in the middle
  const lap = new THREE.Group(); lap.position.set(0, TOP - 0.008, 0.016); g.add(lap); const on = [0, 0, 0, 0], tex = picture(640, 392, (c, w, h) => draw(c, w, h, on, 0)); const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.0972, 0.0594), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); const T = 78 * Math.PI / 180; scr.position.set(0, 0.0045 + Math.sin(T) * 0.036 + Math.cos(T) * 0.00372, -0.036 - Math.cos(T) * 0.036 + Math.sin(T) * 0.00372).multiplyScalar(LK); scr.scale.setScalar(LK); scr.rotation.x = -(Math.PI / 2 - T); const beam = glow(0x8fd0ff, 0.34, 0); beam.position.copy(scr.position).add(V(0, 0.02, 0.03)); beam.renderOrder = 7; lap.add(scr, beam); S.part(lap, 0.8, { rise: 0.08 });
  props().then((M) => { lap.add(prop(M, 'laptop', { 7: 0x15293c }, { k: LK })); arms.forEach((o) => { const m = prop(M, o.s.k, o.s.pal, { k: o.s.s }); m.rotation.set(o.s.rx || 0, o.s.ry || 0, 0); m.position.y = o.s.y || 0; o.thing.add(m); o.seat.add(o.thing); }); });
  const tag = words('مستحدثات التعليم', 0.27, { border: 0x3a86e6, size: 62 }); tag.position.set(0, 0.0, 0.325); g.add(tag);

  const seen = new Set(); let now = 0, flash = 0, all = 0, turn = 0, slow = 0, dirty = 0; const p0 = V(), p1 = V(), face = V();
  const check = () => { ctx.ui.hud(seen.size < 6 ? `${seen.size} من ٦` : 'مثيرات متعددة لهدف واحد'); if (seen.size === 6) setTimeout(() => ctx.ui.done(), 1500); };
  arms.forEach((o) => { const z = mesh(new THREE.BoxGeometry(0.13, 0.14, 0.13), new THREE.MeshBasicMaterial({ visible: false }), 0, 0.045, 0); o.seat.add(z); ctx.tap(z, () => {
    if (o.st === 'ride') { o.st = 'fly'; o.t = 0; g.attach(o.thing); o.from = o.thing.position.clone(); o.q = o.thing.scale.x; ctx.sfx.whoosh?.(); } else ctx.sfx.pop?.();
    seen.add(o.i); slow = 2.5; ctx.ui.card({ tag: 'نمط من المثيرات', title: o.s.t, body: o.s.b, color: o.s.c }); check(); }); });
  const lz = mesh(new THREE.BoxGeometry(0.2, 0.15, 0.13), new THREE.MeshBasicMaterial({ visible: false }), 0, 0.06, -0.01); lap.add(lz); ctx.tap(lz, () => { ctx.sfx.pop?.(); flash = 1; seen.add('d'); ctx.ui.card({ tag: 'المستحدث التكنولوجي', title: 'ما المستحدث التكنولوجي؟', body: 'هو كل ما هو جديد في المجال التكنولوجي ويمكن توظيفه بفاعلية وإيجابية في العملية التعليمية.', color: 0x3a86e6 }); check(); });
  ctx.tap(table, () => { seen.add('p'); ctx.sfx.pop?.(); all = 1; ctx.ui.card({ tag: 'التوظيف', title: 'لأهداف تعليمية محددة', body: 'لا قيمة للمستحدث لذاته؛ يُوظَّف لتحسين قدرة المتعلم على التعامل مع العملية التعليمية.', color: 0xd4ad55 }); check(); });
  ctx.ui.hud('المس المثيرات واجمعها');
  S.loop((t, dt, e) => {
    now = t; slow = Math.max(0, slow - dt); flash = Math.max(0, flash - dt * 0.9); all = Math.max(0, all - dt * 0.55); turn += dt * 0.2 * (slow > 0 ? 0.25 : 1); spider.rotation.y = turn; side.rotation.y = -turn * 24 / 14 + 0.12; const full = arms.every((o) => o.on > 0.9);
    arms.forEach((o) => {
      const near = o.st === 'ride' ? 1 : 0; o.k = THREE.MathUtils.damp(o.k, t > 1.1 + o.i * 0.2 ? 1 : 0, 6, dt); o.hop = Math.max(0, o.hop - dt * 1.6);
      if (o.st === 'ride') { o.thing.position.set(0, 0.003 + Math.abs(Math.sin(o.hop * Math.PI * 2)) * 0.012 * o.hop + 0.0015 * Math.sin(t * 2 + o.i), 0); o.thing.rotation.set(0, o.a - turn + 0.22 * Math.sin(t * 0.7 + o.i), 0); o.thing.scale.setScalar(Math.max(0.0001, easeBack(clamp01(o.k)))); }
      else if (o.st === 'fly') { o.t += dt / 0.95; const k = smooth(o.t); p1.copy(scr.position).add(lap.position); o.thing.position.lerpVectors(o.from, p1, k); o.thing.position.y += Math.sin(k * Math.PI) * 0.09; o.thing.rotation.y += dt * 5 * (1 - k); o.thing.scale.setScalar(Math.max(0.0001, 1 - 0.93 * k ** 1.6)); if (o.t >= 1) { o.st = 'gone'; o.t = 0; o.on = Math.max(o.on, 0.01); flash = 1; S.burst(p1.clone().add(V(0, 0, 0.02)), o.s.c, 26, 0.34, 0.028); ctx.sfx.good?.(); } }
      else { o.t += dt; if (o.t > 0.8) { o.seat.add(o.thing); o.k = 0; o.hop = 1; o.st = 'ride'; } }
      if (o.on > 0) { o.on = Math.min(1, o.on + dt * 1.6); on[o.i] = smooth(o.on); } o.lm.emissiveIntensity = 0.06 + (o.on ? 1.1 : 0.25 * near * (0.5 + 0.5 * Math.sin(t * 2.4 + o.i))); o.gl.material.opacity = (o.on ? 0.10 : 0.16 + 0.12 * Math.sin(t * 2.4 + o.i * 1.5)) * o.k * e;
    });
    dirty -= dt; if (dirty <= 0) { dirty = 0.066; tex.userData.redraw((c, w, h) => draw(c, w, h, on, t)); } scr.material.color.setScalar(1 + flash * 0.5); beam.material.opacity = (0.08 + 0.05 * on.reduce((a, b) => a + b, 0) + flash * 0.3 + (full ? 0.06 * Math.sin(t * 3) : 0)) * e;
    rings.forEach((r, i) => { r.material.emissiveIntensity = Math.max(0, Math.sin(clamp01(all * 1.5 - (2 - i) * 0.18) * Math.PI)) * 1.6 + (full ? 0.25 + 0.2 * Math.sin(t * 2.5 - i) : 0); }); setSpr(tag, 0.27, smooth((t - 2.2) / 0.6) * e);
  });
  return { update: S.update };
}
