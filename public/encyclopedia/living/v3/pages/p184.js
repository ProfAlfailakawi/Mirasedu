// p184: a blackboard, three turned pedestals for three schools, and three machines that each grew out of one of them.
// Every right placing writes a line on the board and adds a coin to the stake; a wrong one costs a coin.
import { THREE, scene, V, brass, wood, enamel, glow, easeBack, clamp01, smooth, contact, lay, sunlight, mesh, lathe, box, words, setSpr, picture, many, TAU } from '../lib/atelier.js?v=51';
import { props, prop } from '../lib/props.js?v=51';

export const meta = { free: true, center: [0.5, 0.75], typeLabel: 'لعبة مراهنة' };
const TOP = 0.024, SCH = [
  { n: 'سلوكية', c: 0xef7a2a, x: -0.196, why: 'الحواسيب التقليدية كالبرامج التدريبية اتبعت المبادئ السلوكية المتسلسلة وقدمت تغذية راجعة منتظمة.' },
  { n: 'معرفية', c: 0x3b8fd0, x: 0, why: 'النظرية المعرفية طُبقت في تطوير الحواسيب والبرمجيات ذات البنية الصارمة للمدخلات والمخرجات.' },
  { n: 'بنائية', c: 0x6a9a2a, x: 0.196, why: 'استُخدمت الوسائط المتعددة، من صور وفيديو وخرائط، في تطبيق النظرية البنائية.' },
];
const PED = 0.052, PZ = [-0.026, -0.040, -0.026], SEAT = [1, 2, 0], TX = [-0.196, 0, 0.196], TZ = [0.150, 0.176, 0.150]; // SEAT[tray] = the machine that waits on it

export default function build(ctx) {
  const S = scene(ctx, meta), g = S.g, gold = brass(), walnut = wood(0x6b3f24, { scale: 2.2 }), oak = wood(0x9a6136, { scale: 2.6 });
  lay(S, sunlight(1.05, 0.95, { turn: 0.4, tile: 0.9, k: 0.8 }), { delay: 0.2 }); lay(S, contact(0.84, 0.70, 0.62), { delay: 0.1 });
  const on = (o) => { o.traverse((m) => { if (m.isMesh && !m.material.transparent) m.castShadow = m.receiveShadow = true; }); return o; }, zone = (w, h, d, p) => { const m = mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false }), p.x, p.y, p.z); g.add(m); return m; };
  const base = new THREE.Group(), slab = lathe([[0, 0], [0.295, 0], [0.307, 0.004], [0.311, 0.011], [0.307, 0.018], [0.299, 0.022], [0, 0.022]], walnut, 96), felt = lathe([[0, 0.022], [0.280, 0.022], [0.280, 0.0234], [0, 0.0234]], enamel(0x4a2134, { roughness: 0.8, clearcoat: 0 }), 96), ring = new THREE.Mesh(new THREE.TorusGeometry(0.283, 0.0028, 10, 128), gold); ring.rotation.x = Math.PI / 2; ring.scale.z = 0.5; ring.position.y = 0.0236; base.add(slab, felt, ring); base.scale.z = 0.86; S.part(on(base), 0, { dur: 0.8, rise: 0.04 });

  // the blackboard: chalk that really looks written
  const doneList = [], chalk = (c, w, h) => {
    c.fillStyle = '#27312d'; c.fillRect(0, 0, w, h); for (let i = 0; i < 46; i++) { c.save(); c.globalAlpha = 0.028 + (i % 4) * 0.012; c.fillStyle = '#fff'; c.translate((i * 197) % w, (i * 83) % h); c.rotate(-0.25 + (i % 5) * 0.1); c.fillRect(-130, -9, 270, 10 + (i % 3) * 8); c.restore(); }
    c.textAlign = 'center'; c.fillStyle = '#f6f2e6'; c.shadowColor = 'rgba(255,255,255,.35)'; c.shadowBlur = 7; c.font = '800 196px "Reem Kufi", Tajawal, sans-serif'; c.fillText('LEARN', w / 2, 232); c.font = 'italic 700 142px Georgia, serif'; c.fillText('Theory', w / 2, 386); c.shadowBlur = 0;
    c.globalCompositeOperation = 'multiply'; for (let i = 0; i < 900; i++) { c.fillStyle = i % 2 ? 'rgba(39,49,45,.55)' : 'rgba(39,49,45,.3)'; c.fillRect((i * 389) % w, 60 + (i * 211) % 350, 3 + (i % 4), 2); } c.globalCompositeOperation = 'source-over';
    doneList.forEach((d, i) => { const x = w / 2 + (i - 1) * 250; c.strokeStyle = '#' + SCH[d].c.toString(16).padStart(6, '0'); c.lineWidth = 17; c.lineCap = 'round'; c.beginPath(); c.moveTo(x - 92, 456); c.quadraticCurveTo(x, 444 + (i % 2) * 18, x + 92, 454); c.stroke(); });
  }, slate = picture(960, 510, chalk), BK = 2.62, board = new THREE.Group(); board.position.set(0, TOP, -0.172); S.part(board, 0.2, { rise: 0.07 }); const face = mesh(new THREE.PlaneGeometry(0.1172, 0.0622).scale(BK, BK, 1), new THREE.MeshStandardMaterial({ map: slate, roughness: 0.95 }), 0, 0.062 * BK, 0.0019 * BK); face.receiveShadow = true; board.add(face); const bg = glow(0xffe6b0, 0.4, 0); bg.position.set(0, 0.16, 0.03); bg.renderOrder = 7; board.add(bg); let write = 0;

  // the clock of the printed page, and the stake
  const tick = new THREE.Group(); tick.position.set(0.236, TOP, -0.124); tick.rotation.y = -0.38; S.part(tick, 0.45, { rise: 0.04 }); const hands = [0.0155, 0.0215].map((l, i) => { const m = mesh(new THREE.BoxGeometry(i ? 0.0016 : 0.0022, l, 0.0012).translate(0, l * 0.42, 0), enamel(0x23201c), 0, 0.046, 0.0118 + i * 0.0008); return m; });
  const purse = new THREE.Group(); purse.position.set(-0.240, TOP, -0.120); S.part(purse, 0.45, { rise: 0.03 }); const dish = lathe([[0, 0], [0.034, 0], [0.040, 0.004], [0.041, 0.007], [0.038, 0.007], [0.033, 0.003], [0, 0.003]], oak, 56); purse.add(on(dish)); const coinG = new THREE.LatheGeometry([[0, 0], [0.0255, 0], [0.027, 0.0012], [0.027, 0.0058], [0.0255, 0.007], [0.0225, 0.007], [0.0215, 0.0058], [0, 0.0058]].map(([x, y]) => new THREE.Vector2(x, y)), 48), star = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + Math.PI / 2, r = i % 2 ? 0.0062 : 0.0142; star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } const starG = new THREE.ExtrudeGeometry(star, { depth: 0.001, bevelEnabled: true, bevelSize: 0.0008, bevelThickness: 0.0008, bevelSegments: 2 }).rotateX(-Math.PI / 2).translate(0, 0.0056, 0); let stake = 3; const coins = Array.from({ length: 5 }, (_, i) => { const c = new THREE.Group(); c.add(new THREE.Mesh(coinG, gold), new THREE.Mesh(starG, gold)); on(c); c.rotation.y = i * 1.3; purse.add(c); return { c, y: i < 3 ? 1 : 0 }; }), pg = glow(0xffd27a, 0.14, 0); pg.position.y = 0.03; pg.renderOrder = 7; purse.add(pg);
  ctx.tap(zone(0.10, 0.08, 0.10, V(-0.240, TOP + 0.03, -0.120)), () => { ctx.sfx.pop?.(); hop = 1; ctx.ui.card({ tag: 'المراهنة', title: 'قدّر ثقتك أولاً', body: 'من يكتشف أنه واثق ومخطئ يصحّح فهمه أسرع ممن يقرأ الصواب فقط.', color: 0xd4ad55 }); }); let hop = 0;

  // three pedestals
  const peds = SCH.map((s, i) => {
    const o = new THREE.Group(); o.position.set(s.x, TOP, PZ[i]); const body = lathe([[0, 0], [0.054, 0], [0.057, 0.003], [0.057, 0.008], [0.050, 0.012], [0.043, 0.020], [0.042, 0.032], [0.049, 0.040], [0.052, 0.043], [0.052, 0.048], [0.049, 0.050], [0, 0.050]], oak, 64), skin = enamel(s.c, { roughness: 0.28 }), collar = lathe([[0.0425, 0.0205], [0.0445, 0.022], [0.0435, 0.0315], [0.0425, 0.0325]], skin, 64), pad = lathe([[0, 0.050], [0.0455, 0.050], [0.0455, 0.0515], [0, 0.0515]], skin, 64), rm = new THREE.Mesh(new THREE.TorusGeometry(0.0475, 0.0018, 10, 72), gold), rl = new THREE.Mesh(new THREE.TorusGeometry(0.0555, 0.0016, 10, 72), gold), halo = glow(s.c, 0.24, 0); rm.rotation.x = rl.rotation.x = Math.PI / 2; rm.position.y = 0.0508; rl.position.y = 0.0095; halo.position.y = 0.07; halo.renderOrder = 6; o.add(body, collar, pad, rm, rl, halo); S.part(on(o), 0.4 + i * 0.12, { rise: 0.05 });
    const tag = words(s.n, 0.122, { border: s.c, size: 82 }); tag.position.set(s.x, TOP + 0.018, PZ[i] + 0.056); g.add(tag); ctx.tap(zone(0.125, 0.10, 0.11, V(s.x, TOP + 0.045, PZ[i])), () => place(i)); return { o, s, i, skin, halo, tag, flash: 0, bad: 0, full: false };
  });

  // three machines on brass trays
  const toks = SCH.map((s, i) => { const tr = SEAT.indexOf(i), o = new THREE.Group(), rest = V(TX[tr], TOP + 0.0095, TZ[tr]), halo = glow(0xffd27a, 0.2, 0), t = lathe([[0, 0], [0.052, 0], [0.056, 0.003], [0.056, 0.006], [0.052, 0.009], [0.049, 0.007], [0, 0.007]], gold, 64), f = lathe([[0, 0.007], [0.048, 0.007], [0.048, 0.008], [0, 0.008]], enamel(0xf4ead2, { roughness: 0.5 }), 56), tray = new THREE.Group(); tray.add(t, f); tray.position.set(rest.x, TOP, rest.z); S.part(on(tray), 0.7 + tr * 0.1, { rise: 0.03 }); halo.position.set(0, 0.03, -0.01); halo.renderOrder = 7; o.add(halo); o.position.copy(rest); g.add(o); const k = { o, i, tr, rest, halo, p: rest.clone(), state: 'idle', f: 0, up: 0, shake: 0, from: rest.clone(), to: V(s.x, TOP + PED, PZ[i]) }; ctx.tap(zone(0.12, 0.09, 0.10, V(rest.x, TOP + 0.045, rest.z)), () => select(i)); return k; });
  const lesson = picture(420, 256, (c, w, h) => { c.fillStyle = '#fff4dc'; c.fillRect(0, 0, w, h); c.fillStyle = '#ef7a2a'; c.fillRect(0, 0, w, 34); for (let i = 0; i < 4; i++) { c.fillStyle = ['#f6b25e', '#f39a42', '#ef7a2a', '#d95f18'][i]; c.beginPath(); c.roundRect(34 + i * 56, 206 - i * 38, 50, 28 + i * 38, 7); c.fill(); } c.strokeStyle = '#2f9e4f'; c.lineWidth = 21; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(288, 128); c.lineTo(322, 164); c.lineTo(388, 82); c.stroke(); });
  props('abc').then((M) => {
    board.add(prop(M, 'board', { 0: 0x27312d, 4: 0xa86c3c }, { k: BK })); tick.add(prop(M, 'clock', { 6: 0x2f4a66, 9: 0xfbf6e8 }, { k: 1.0 }), ...hands);
    const drill = prop(M, 'screen', { 3: 0x2b2a33, 7: 0xfff4dc }, { k: 0.86 }); drill.add(mesh(new THREE.PlaneGeometry(0.1035, 0.0625), new THREE.MeshBasicMaterial({ map: lesson, toneMapped: false }), 0, 0.063, 0.0037)); toks[0].o.add(drill);
    const chip = new THREE.Group(), cp = prop(M, 'chip', { 8: 0x1f6b4a, 3: 0x1c2230, 5: 0x9fd0f2 }, { k: 0.74 }); cp.position.set(0, 0.034, 0); cp.rotation.x = 0.85; chip.add(cp); const st = lathe([[0, 0], [0.022, 0], [0.023, 0.002], [0.006, 0.006], [0.004, 0.028], [0, 0.028]], gold, 32); chip.add(on(st)); const arrow = new THREE.Shape([[-0.012, -0.0038], [0.002, -0.0038], [0.002, -0.0095], [0.0135, 0], [0.002, 0.0095], [0.002, 0.0038], [-0.012, 0.0038]].map(([x, y]) => new THREE.Vector2(x, y))), ag = new THREE.ExtrudeGeometry(arrow, { depth: 0.003, bevelEnabled: true, bevelSize: 0.0009, bevelThickness: 0.0009, bevelSegments: 2 }), am = enamel(0x3b8fd0, { roughness: 0.3 }); chip.userData.arrows = [-1, 1].map((s) => { const a = mesh(ag, am, s * 0.044, 0.036, 0.002); a.castShadow = true; chip.add(a); return a; }); toks[1].o.add(chip); toks[1].chip = chip;
    [['frame', -0.026, 0.004, 0.24, 0.66, {}], ['cine', 0.026, 0.004, -0.42, 0.64, { 0: 0xc8402c }], ['globe', 0, 0.024, 0, 0.5, {}]].forEach(([n, x, z, r, k, c]) => { const q = prop(M, n, c, { k }); q.position.set(x, 0, z - 0.008); q.rotation.y = r; toks[2].o.add(q); });
  });

  let sel = -1, placed = 0, over = false; const later = [], at = (d, f) => later.push([S.now + d, f]);
  function select(i) { const k = toks[i]; if (k.state !== 'idle') return; ctx.sfx.pop?.(); sel = sel === i ? -1 : i; ctx.ui.hud(sel >= 0 ? 'أين تنتمي هذه الحالة؟' : 'اختر الحالة ثم المدرسة'); }
  function place(pi) {
    const p = peds[pi]; if (sel < 0) { ctx.sfx.click?.(); if (!p.full) ctx.ui.toast('اختر حالة أولاً'); p.flash = 0.6; return; } const k = toks[sel];
    if (k.i === pi) {
      k.state = 'fly'; k.f = 0; k.from.copy(k.p); p.full = true; p.flash = 1.6; sel = -1; placed++; stake = Math.min(5, stake + 1); hop = 1; ctx.sfx.good?.(); at(0.8, () => { doneList.push(pi); slate.userData.redraw(chalk); write = 1; S.burst(k.to.clone().add(V(0, 0.05, 0.01)), p.s.c, 28, 0.4, 0.03); }); ctx.ui.card({ tag: p.s.n, title: 'أحسنت', body: p.s.why, color: p.s.c }); ctx.ui.hud(placed < 3 ? 'اختر الحالة التالية' : 'عرفت أصل كل تقنية'); if (placed === 3 && !over) { over = true; at(2.2, () => ctx.ui.done()); }
    } else { k.shake = 1; p.bad = 1; sel = -1; stake = Math.max(0, stake - 1); ctx.sfx.bad?.(); ctx.ui.toast('ليست هذه المدرسة، جرّب غيرها'); ctx.ui.hud('اختر الحالة ثم المدرسة'); }
  }
  ctx.ui.hud('اختر الحالة ثم المدرسة'); const red = new THREE.Color(0xff2a20), dim = new THREE.Color(0x000000);
  S.loop((t, dt, e) => {
    for (let i = later.length - 1; i >= 0; i--) if (t >= later[i][0]) { const f = later[i][1]; later.splice(i, 1); f(); }
    write = Math.max(0, write - dt * 0.7); bg.material.opacity = 0.5 * write * e; hop = Math.max(0, hop - dt * 1.2); pg.material.opacity = (0.16 + 0.5 * hop) * e; hands[0].rotation.z = -t * 0.05 - 0.9; hands[1].rotation.z = -t * 0.6; tick.rotation.z = Math.sin(t * 9) * 0.012 * (Math.sin(t * 0.7) > 0.86 ? 1 : 0);
    let y = 0.0032; coins.forEach((q, i) => { q.y = THREE.MathUtils.damp(q.y, i < stake ? 1 : 0, 7, dt); q.c.visible = q.y > 0.02; q.c.position.set(Math.sin(i * 2.1) * 0.0016, y + (1 - q.y) * 0.07 + Math.abs(Math.sin(hop * 6 + i * 0.5)) * 0.004 * hop * i, Math.cos(i * 2.7) * 0.0016); q.c.scale.setScalar(Math.max(0.0001, Math.min(1, q.y * 1.4))); y += 0.0072 * Math.min(1, q.y); });
    peds.forEach((p, i) => { p.flash = Math.max(0, p.flash - dt); p.bad = Math.max(0, p.bad - dt * 1.7); p.skin.emissive.copy(p.bad > 0 ? red : dim).lerp(p.bad > 0 ? red : new THREE.Color(p.s.c), 1); p.skin.emissiveIntensity = p.bad > 0 ? p.bad * 0.8 : Math.min(0.5, p.flash * 0.4) + (sel >= 0 && !p.full ? 0.18 + 0.14 * Math.sin(t * 5 + i) : 0); p.o.position.x = p.s.x + Math.sin(p.bad * 34) * 0.005 * p.bad; p.halo.material.opacity = ((sel >= 0 && !p.full ? 0.22 + 0.08 * Math.sin(t * 4 + i) : 0) + (p.full ? 0.20 : 0) + Math.min(0.4, p.flash * 0.3)) * e; const k = clamp01((t - 1.3 - i * 0.12) * 2.2) * e; setSpr(p.tag, 0.122, k); p.tag.visible = k > 0.02; });
    toks.forEach((k, i) => {
      const s0 = easeBack(clamp01((t - 0.95 - k.tr * 0.12) / 0.6)) * e; k.shake = Math.max(0, k.shake - dt * 1.9); k.up = THREE.MathUtils.damp(k.up, k.state === 'idle' && sel === i ? 1 : 0, 9, dt); let s = 1;
      if (k.state === 'idle') { k.p.copy(k.rest); k.p.y += 0.024 * k.up + Math.sin(t * 2.2) * 0.003 * k.up; k.p.x += Math.sin(k.shake * 34) * 0.009 * k.shake; k.o.rotation.y = Math.sin(t * 0.8 + i * 2) * 0.28 * (1 - k.up) + Math.sin(t * 1.7) * 0.35 * k.up; s = 1 + 0.12 * k.up; }
      else { k.f = Math.min(1, k.f + dt / 0.9); const f = smooth(k.f); k.p.lerpVectors(k.from, k.to, f); k.p.y += Math.sin(f * Math.PI) * 0.10; k.o.rotation.y = f < 1 ? f * TAU : Math.sin(t * 0.7 + i) * 0.30; s = 1.12 - 0.08 * f; if (k.f >= 1) k.state = 'home'; }
      k.o.position.copy(k.p); k.o.scale.setScalar(Math.max(0.0001, s0 * s)); k.halo.material.opacity = (k.state === 'idle' ? 0.16 + 0.05 * Math.sin(t * 2.4 + i) + 0.4 * k.up : 0.26) * s0; if (k.chip) k.chip.userData.arrows.forEach((a, j) => { a.position.x = (j ? 0.044 : -0.044) + Math.sin(t * 3) * 0.0032; });
    });
  });
  return { update: S.update };
}
