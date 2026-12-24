// p88: a rare expert stands alone on a round stage. Three choices, made on brass trays, carry that knowledge to four sleeping colleges:
// a screen that broadcasts, a satellite that climbs into the sky, and a bank of knowledge they all draw from.
import { THREE, scene, V, brass, wood, enamel, glow, easeBack, clamp01, smooth, contact, lay, sunlight, mesh, lathe, box, words, setSpr, picture, many, TAU } from '../lib/atelier.js?v=53';
import { props, prop } from '../lib/props.js?v=53';
import { lightTube } from '../../kit.js?v=53';

export const meta = { free: true, center: [0.55, 0.7], typeLabel: 'لعبة: صمّم الحل' };
const GOLD = 0xd4ad55, TEAL = 0x22b5a8, RED = 0xe0453a, SKY = 0x59d2ff, LEAF = 0x8fd46a;
const STAGES = [
  { ttl: 'وسيلة نقل الخبرة', opts: [
    { t: 'بثّ تلفزيوني', ok: true, fb: 'يبثّ خبرة المتخصص إلى مواقع متعددة في آن واحد، وهو ما يعرضه الكتاب علاجاً للمشكلة.' },
    { t: 'مذكرات مطبوعة', ok: false, fb: 'لا تنقل أداء المتخصص ولا تعالج نقصه، بل تكتفي بنقل نصوص.' },
    { t: 'متخصص لكل معهد', ok: false, fb: 'يعيد المشكلة نفسها؛ فالكفاءات الخاصة يصعب توفيرها لكل معهد.' }] },
  { ttl: 'وسيلة الربط', opts: [
    { t: 'قاعة واحدة', ok: false, fb: 'تحصر الفائدة في موقع واحد فلا تعالج نقص بقية المؤسسات.' },
    { t: 'أقمار صناعية', ok: true, fb: 'توسّع نطاق الوصول إلى عدد كبير من الجامعات والمعاهد معاً.' },
    { t: 'خط لكل جامعتين', ok: false, fb: 'محدود النطاق وكثير التكلفة، ولا يربط أكبر عدد من المؤسسات.' }] },
  { ttl: 'تبادل المعرفة', opts: [
    { t: 'أرشيف ورقي', ok: false, fb: 'يعزل الخبرة داخل الكلية ولا يتيح تبادلها.' },
    { t: 'لقاء سنوي', ok: false, fb: 'لا يوفّر تبادلاً مستمراً للمعرفة بين المؤسسات.' },
    { t: 'بنوك المعلومات', ok: true, fb: 'تتيح تبادل المعرفة والخبرة بين المؤسسات بعد البث والربط.' }] },
];
const TOP = 0.024, DECK = 0.074, STAGE = V(0, TOP, -0.045), TRAY = [V(-0.198, TOP, 0.165), V(0, TOP, 0.192), V(0.198, TOP, 0.165)], CAMP = [[-0.215, -0.05, 0.5], [-0.128, -0.178, 0.24], [0.128, -0.178, -0.24], [0.215, -0.05, -0.5]];
const DEST = [V(0.040, DECK, -0.052), V(0, 0.385, -0.13), V(0, TOP + 0.011, 0.150)], BIG = [0.92, 1.75, 1.18];

export default function build(ctx) {
  const S = scene(ctx, meta), g = S.g, gold = brass(), walnut = wood(0x6b3f24, { scale: 2.2 });
  lay(S, sunlight(1.05, 0.95, { turn: 0.4, tile: 0.9, k: 0.8 }), { delay: 0.2 }); lay(S, contact(0.84, 0.76, 0.62), { delay: 0.1 });
  const base = new THREE.Group(), slab = lathe([[0, 0], [0.297, 0], [0.308, 0.004], [0.312, 0.011], [0.308, 0.018], [0.300, 0.022], [0, 0.022]], walnut, 96), sea = lathe([[0, 0.022], [0.282, 0.022], [0.282, 0.0236], [0, 0.0236]], enamel(0x135a63, { roughness: 0.42 }), 96); base.add(slab, sea);
  [0.284, 0.226].forEach((r, i) => { const m = new THREE.Mesh(new THREE.TorusGeometry(r, i ? 0.0014 : 0.0028, 10, 128), gold); m.rotation.x = Math.PI / 2; m.scale.z = 0.5; m.position.y = 0.0238; base.add(m); }); base.scale.z = 0.92; base.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); S.part(base, 0, { dur: 0.8, rise: 0.04 });
  const zone = (w, h, d, p) => { const m = mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false }), p.x, p.y, p.z); g.add(m); return m; };

  // the round stage and the one who stands on it
  const drum = new THREE.Group(), dw = lathe([[0, 0], [0.088, 0], [0.092, 0.004], [0.092, 0.009], [0.084, 0.013], [0.082, 0.040], [0.088, 0.044], [0.088, 0.048], [0.084, 0.050], [0, 0.050]], wood(0x8a5634, { scale: 2.4 }), 72); drum.add(dw); [[0.0905, 0.0065], [0.0868, 0.0462]].forEach(([r, y]) => { const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0022, 10, 90), gold); m.rotation.x = Math.PI / 2; m.position.y = y; drum.add(m); }); const steps = many(new THREE.CylinderGeometry(0.0022, 0.0022, 0.026, 10), gold, 26); for (let i = 0; i < 26; i++) { const a = i / 26 * TAU; steps.userData.put(i, Math.cos(a) * 0.0845, 0.0265, Math.sin(a) * 0.0845); } steps.instanceMatrix.needsUpdate = true; drum.add(steps); drum.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); drum.position.copy(STAGE); S.part(drum, 0.25, { rise: 0.05 });
  const ex = new THREE.Group(); ex.position.set(-0.036, DECK, STAGE.z); g.add(ex); S.part(ex, 0.5, { rise: 0.08 }); const halo = glow(0xffd27a, 0.24, 0); halo.position.set(0, 0.09, -0.03); ex.add(halo); const lamp = new THREE.PointLight(0xffc97a, 0, 0.4, 1.6); lamp.position.set(0.02, 0.17, 0.09); ex.add(lamp);
  ctx.tap(zone(0.19, 0.17, 0.12, V(STAGE.x, 0.125, STAGE.z)), () => { ctx.sfx.pop?.(); hop = 1; ctx.ui.card({ tag: 'المشكلة', title: 'كفاءات نادرة', body: 'يصعب توفير ذوي الكفاءات الخاصة لكل جامعة ومعهد.', color: GOLD }); }); let hop = 0;

  // four colleges, asleep until something reaches them
  const camp = CAMP.map(([x, z, ry], i) => { const c = new THREE.Group(); c.position.set(x, TOP, z); c.rotation.y = ry; S.part(c, 0.55 + i * 0.14, { rise: 0.05 }); const w = glow(0xffc870, 0.13, 0), b = glow(0xffe0a0, 0.06, 0); w.position.set(0, 0.034, 0.052); b.position.set(0, 0.132, -0.006); c.add(w, b); return { c, w, b, skin: null, lit: 0, to: 0, x, z, bump: 0 }; });
  const cold = new THREE.Color(0x8f9aa6), warm = new THREE.Color(0xffffff);

  // the roads of light
  const road = (a, b, c, color) => { const m = lightTube(new THREE.QuadraticBezierCurve3(a, b, c), { radius: 0.0036, color, speed: 0.5 }); m.userData.fill(0); g.add(m); return m; };
  const up = road(V(0.040, DECK + 0.098, -0.052), V(0.055, 0.29, -0.09), V(0.012, 0.352, -0.126), SKY), down = camp.map((c) => road(V(0, 0.37, -0.13), V(c.x * 0.86, 0.33, c.z * 0.9 - 0.02), V(c.x, TOP + 0.128, c.z), 0xffd27a)), net = camp.map((c) => road(V(c.x * 0.96, TOP + 0.012, c.z + 0.052), V(c.x * 0.62, TOP + 0.05, 0.10), V(Math.sign(c.x) * 0.036, TOP + 0.035, 0.150), LEAF));
  const fill = { up: 0, down: 0, net: 0 }, fillTo = { up: 0, down: 0, net: 0 };

  // three trays, and what is laid on them
  TRAY.forEach((p, i) => { const t = new THREE.Group(), d = lathe([[0, 0], [0.066, 0], [0.071, 0.003], [0.071, 0.007], [0.066, 0.0105], [0.0625, 0.0085], [0, 0.0085]], gold, 72), f = lathe([[0, 0.0085], [0.061, 0.0085], [0.061, 0.0095], [0, 0.0095]], enamel(0xf4ead2, { roughness: 0.5 }), 64); d.castShadow = d.receiveShadow = f.receiveShadow = true; t.add(d, f); t.position.copy(p); S.part(t, 0.85 + i * 0.1, { rise: 0.03 }); });
  const opt = STAGES.map((s, st) => s.opts.map((o, i) => { const h = new THREE.Group(); h.position.copy(TRAY[i]).add(V(0, 0.0105, 0)); h.visible = false; g.add(h); const tag = words(o.t, 0.178, { border: GOLD, size: 66 }); tag.position.copy(TRAY[i]).add(V(0, -0.004, 0.088)); tag.visible = false; g.add(tag); return { o, i, st, h, tag, k: 0, to: 0, tk: 0, fly: -1, shake: 0, ry: 0, home: h.position.clone() }; }));
  let stage = -1, open = false, done = false; const later = [], at = (d, f) => later.push([S.now + d, f]);
  const show = (s) => { stage = s; opt[s].forEach((k) => { k.to = 1; }); open = true; ctx.ui.hud(STAGES[s].ttl); };
  TRAY.forEach((p, i) => ctx.tap(zone(0.15, 0.13, 0.15, V(p.x, TOP + 0.055, p.z)), () => {
    if (!open || done) return; const k = opt[stage][i], st = stage; ctx.sfx.pop?.();
    if (!k.o.ok) { k.shake = 1; ctx.sfx.bad?.(); ctx.ui.card({ tag: 'ليست الأنسب', title: k.o.t, body: k.o.fb, color: RED }); return; }
    open = false; ctx.sfx.good?.(); ctx.ui.card({ tag: 'اختيار موفّق', title: k.o.t, body: k.o.fb, color: TEAL }); S.burst(k.home.clone().add(V(0, 0.05, 0)), TEAL, 22, 0.35, 0.028); opt[st].forEach((o) => { if (o !== k) o.to = 0; }); k.fly = 0; ctx.sfx.whoosh?.();
    at(1.15, () => { S.burst(DEST[st].clone().add(V(0, 0.05, 0.02)), [SKY, 0xffd27a, LEAF][st], 26, 0.36, 0.028); if (st === 0) fillTo.up = 1; if (st === 1) { fillTo.down = 1; camp.forEach((c, j) => at(0.5 + j * 0.22, () => { c.to = 1; c.bump = 1; })); } if (st === 2) { fillTo.net = 1; camp.forEach((c, j) => at(0.3 + j * 0.12, () => { c.bump = 1; })); } });
    if (st < 2) at(2.3, () => show(st + 1)); else at(2.6, () => { done = true; ctx.ui.hud('خبرة نادرة تصل للجميع'); ctx.ui.done(); });
  }));

  let screenT = null;
  props('abc').then((M) => {
    const man = new THREE.Mesh(M.peg, gold), col = new THREE.Mesh(M.peg_b, brass(0xfff0c8)), cap = prop(M, 'cap', { 3: 0x1c2b4c }, { k: 0.92 }); [man, col].forEach((m) => { m.scale.setScalar(1.5); m.castShadow = m.receiveShadow = true; }); cap.position.set(0, 0.1215, -0.002); cap.rotation.set(-0.06, 0.32, 0.05); ex.add(man, col, cap);
    camp.forEach((c, i) => { const m = prop(M, 'campus', { 0: [0x1f9a90, 0x3a6ea8, 0xb5572f, 0x6d5aa8][i], 2: 0xfaf0dc, 5: 0xcfc6b4 }, { k: 1.16 }); c.skin = m.children[0].material; c.c.add(m); });
    const add = (st, i, ...m) => opt[st][i].h.add(...m), at3 = (o, x, y, z, ry = 0) => { o.position.set(x, y, z); o.rotation.y = ry; return o; };
    // 1: a screen with the expert on it · printed notes · one more expert for every institute
    const tv = prop(M, 'screen', { 3: 0x23283a, 7: 0x123a5a }, { k: 1.02 }); screenT = picture(420, 256, (c, W, H) => { const q = c.createLinearGradient(0, 0, 0, H); q.addColorStop(0, '#2a86c8'); q.addColorStop(1, '#8fdcf4'); c.fillStyle = q; c.fillRect(0, 0, W, H); c.fillStyle = 'rgba(255,255,255,.16)'; for (let k = 0; k < 9; k++) { c.beginPath(); c.moveTo(210, 150); c.arc(210, 150, 300, k * 0.7, k * 0.7 + 0.32); c.fill(); } c.fillStyle = '#e2ad3e'; c.beginPath(); c.moveTo(130, H); c.quadraticCurveTo(150, 168, 210, 164); c.quadraticCurveTo(270, 168, 290, H); c.fill(); c.fillStyle = '#f6d58c'; c.beginPath(); c.arc(210, 116, 46, 0, 7); c.fill(); c.fillStyle = '#1c2b4c'; c.beginPath(); c.moveTo(130, 80); c.lineTo(210, 46); c.lineTo(290, 80); c.lineTo(210, 112); c.fill(); c.fillRect(168, 84, 84, 20); c.fillStyle = '#e0453a'; c.beginPath(); c.arc(386, 34, 11, 0, 7); c.fill(); });
    tv.add(mesh(new THREE.PlaneGeometry(0.1035, 0.0625), new THREE.MeshBasicMaterial({ map: screenT, toneMapped: false }), 0, 0.063, 0.0037)); add(0, 0, tv);
    const page = picture(256, 340, (c, W, H) => { c.fillStyle = '#fdf8ea'; c.fillRect(0, 0, W, H); c.fillStyle = '#2f6fa8'; c.fillRect(70, 26, 160, 20); c.fillStyle = '#8b8371'; for (let k = 0; k < 13; k++) c.fillRect(k % 4 === 3 ? 96 : 26, 68 + k * 19, k % 4 === 3 ? 134 : 204, 7); }), sheets = new THREE.Group(); for (let k = 0; k < 9; k++) { const s = box(0.066, 0.0045, 0.088, 0.0012, enamel(k % 3 ? 0xfaf3e0 : 0xeadfc4, { roughness: 0.75, clearcoat: 0 })); s.position.set((k * 7 % 5 - 2) * 0.0012, 0.003 + k * 0.0049, (k * 3 % 5 - 2) * 0.0011); s.rotation.y = (k * 5 % 7 - 3) * 0.028; s.castShadow = s.receiveShadow = true; sheets.add(s); if (k === 8) { const f = mesh(new THREE.PlaneGeometry(0.064, 0.086).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: page, roughness: 0.8 }), 0, 0.0025, 0); f.receiveShadow = true; s.add(f); } } add(0, 1, sheets);
    [[-0.03, 0.012, 0.35], [0.03, 0.012, -0.35], [0, -0.022, 0]].forEach(([x, z, r]) => { const p = new THREE.Group(), q = prop(M, 'cap', { 3: 0x4a5160 }, { k: 0.5 }); q.position.y = 0.064; p.add(prop(M, 'peg', { 0: 0x8d97a5, 2: 0xe9dcc6 }, { k: 0.8 }), q); add(0, 2, at3(p, x, 0, z, r)); });
    // 2: one hall · a satellite · a line between two
    add(1, 0, prop(M, 'campus', { 0: 0xa7633c, 2: 0xe9dcc2, 5: 0xb9ad98 }, { k: 1.0 })); add(1, 1, prop(M, 'sat', { 0: 0x2458b0, 2: 0xf6d27c, 7: 0x9fd6ff }, { k: 1.06, roughness: 0.28 }));
    [-1, 1].forEach((s) => add(1, 2, at3(prop(M, 'campus', { 0: 0x7a8494, 2: 0xe6dcc8, 5: 0xb4aa98 }, { k: 0.5 }), s * 0.034, 0, -s * 0.012, -s * 0.3))); const wire = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(V(-0.034, 0.049, 0.012), V(0, 0.022, 0), V(0.034, 0.049, -0.012)), 30, 0.0011, 8), enamel(0x2a2320)); wire.castShadow = true; add(1, 2, wire);
    // 3: a paper archive · a yearly meeting · the bank of knowledge
    add(2, 0, prop(M, 'cabinet', { 0: 0x7f8b98, 5: 0xaab4be }, { k: 0.98 })); add(2, 1, prop(M, 'plan', { 0: 0xc8402c }, { k: 1.02 })); add(2, 2, prop(M, 'bank', { 0: 0x1f5fb4, 1: 0xffd27a, 7: 0x8fe8ff, 8: 0x8fe07a }, { k: 1.06, roughness: 0.26 }));
    at(Math.max(0.1, 2.2 - S.now), () => show(0));
  });

  S.loop((t, dt, e) => {
    for (let i = later.length - 1; i >= 0; i--) if (t >= later[i][0]) { const f = later[i][1]; later.splice(i, 1); f(); }
    hop = Math.max(0, hop - dt * 1.4); ex.rotation.y = Math.sin(t * 0.7) * 0.22 + hop * hop * TAU; ex.position.y = DECK + Math.abs(Math.sin(hop * Math.PI)) * 0.02; halo.material.opacity = (0.34 + 0.06 * Math.sin(t * 2)) * e; lamp.intensity = 0.32 * e;
    for (const q of ['up', 'down', 'net']) fill[q] = Math.min(fillTo[q], fill[q] + dt / 1.1);
    up.userData.fill(smooth(fill.up)); up.userData.update(dt); up.visible = fill.up > 0; down.forEach((m, i) => { m.userData.fill(smooth(fill.down * 1.6 - i * 0.2)); m.userData.update(dt); m.visible = fill.down > 0; }); net.forEach((m, i) => { m.userData.fill(smooth(fill.net * 1.6 - i * 0.2)); m.userData.update(dt); m.visible = fill.net > 0; });
    camp.forEach((c, i) => { c.lit = THREE.MathUtils.damp(c.lit, c.to, 3.2, dt); c.bump = Math.max(0, c.bump - dt * 1.3); if (c.skin) c.skin.color.copy(cold).lerp(warm, 0.35 + 0.65 * c.lit); c.w.material.opacity = c.lit * (0.42 + 0.06 * Math.sin(t * 2.3 + i)) * e; c.b.material.opacity = c.lit * (0.7 + 0.3 * Math.sin(t * 3 + i * 1.4)) * e; c.b.scale.setScalar(0.05 + 0.05 * c.bump); c.c.scale.y *= 1 + 0.10 * Math.sin(c.bump * Math.PI); });
    opt.forEach((row) => row.forEach((k) => {
      k.k = clamp01(k.k + Math.sign(k.to - k.k) * dt / 0.45); const on = k.fly < 0 && k.to > 0 && k.st === stage && !done; k.tk = THREE.MathUtils.damp(k.tk, on ? 1 : 0, 7, dt); k.tag.visible = k.tk > 0.02; setSpr(k.tag, 0.178, k.tk * e); k.shake = Math.max(0, k.shake - dt * 1.9);
      let s = k.to ? easeBack(clamp01(k.k * 1.25 - k.i * 0.12)) : smooth(k.k), big = 1; k.h.position.copy(k.home);
      if (k.fly >= 0) { k.fly = Math.min(1, k.fly + dt / 1.15); const f = smooth(k.fly); k.h.position.lerpVectors(k.home, DEST[k.st], f); k.h.position.y += Math.sin(f * Math.PI) * 0.09; big = 1 + (BIG[k.st] - 1) * f; k.ry = THREE.MathUtils.damp(k.ry, k.st === 0 ? -0.24 : k.st === 1 ? Math.sin(t * 0.5) * 0.5 : Math.sin(t * 0.6) * 0.3, 3, dt); if (k.st === 1) { k.h.position.y += Math.sin(t * 1.3) * 0.006 * f; k.h.rotation.z = 0.16 * f + Math.sin(t * 0.9) * 0.05 * f; } }
      else { k.ry = Math.sin(t * 0.9 + k.i * 1.7) * 0.34; k.h.position.x += Math.sin(k.shake * 34) * 0.009 * k.shake; k.h.position.y += (0.5 + 0.5 * Math.sin(t * 1.8 + k.i * 2)) * 0.0022; }
      k.h.rotation.y = k.ry; k.h.visible = k.k > 0.01; k.h.scale.setScalar(Math.max(0.0001, s * big * e));
    }));
  });
  ctx.ui.hud(STAGES[0].ttl); return { update: S.update };
}
