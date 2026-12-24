// p243: the printed disc of screens and devices. One screen in the middle, seven things around it that every definition of
// e-learning agrees on; each one that is found sends its light down a brass channel and lights its lamp on the screen.
import { THREE, scene, V, brass, glow, clamp01, smooth, contact, lay, sunlight, mesh, picture, font, TAU } from '../lib/atelier.js?v=52';
import { props, prop } from '../lib/props.js?v=52';
import { round, lane, zones, timers, stations, monitor, bubble, medal, sandglass, TOP } from '../lib/table.js?v=52';

export const meta = { free: true, center: [0.35, 0.65], typeLabel: 'خريطة ضوئية', title: 'خريطة مفهوم التعليم الإلكتروني' };
const NODES = [
  { id: 'devices', tag: 'أجهزة متعددة الوسائط', c: 0x2a8fd0, note: 'يقوم على الأجهزة الإلكترونية والوسائل التي تعرض المحتوى بأشكال متعددة.' },
  { id: 'content', tag: 'محتوى وأنشطة', c: 0xef8f2a, note: 'المحتوى الدراسي والأنشطة المصاحبة تُعدّ وتُصمَّم وتُنتَج في صورة برنامج إلكتروني.' },
  { id: 'standards', tag: 'معايير مقننة', c: 0xd4ad55, note: 'تُنتَج البرمجية في ضوء معايير مقننة وأغراض تعليمية محددة.' },
  { id: 'sync', tag: 'شبكات متزامنة', c: 0x35b5a8, note: 'يجري التفاعل في الوقت نفسه بين المعلم والمتعلم أو بين المتعلمين.' },
  { id: 'async', tag: 'شبكات غير متزامنة', c: 0x8a63c8, note: 'يجري التفاعل في أوقات مختلفة بحسب ظروف المتعلم.' },
  { id: 'interaction', tag: 'تفاعل إيجابي', c: 0xe0453c, note: 'تركّز الأغراض بالدرجة الأولى على التفاعل الإيجابي مع المتعلم.' },
  { id: 'distance', tag: 'تعليم عن بعد', c: 0x3f9ad8, note: 'يرتبط بالتعليم عن بعد باستخدام الأجهزة الإلكترونية والشبكات.' },
];
const NAME = ['أجهزة متعددة\nالوسائط', 'محتوى\nوأنشطة', 'معايير\nمقننة', 'شبكات\nمتزامنة', 'شبكات غير\nمتزامنة', 'تفاعل\nإيجابي', 'تعليم\nعن بعد'], X = [0.208, 0.238, 0.134, 0, -0.134, -0.238, -0.208], Z = [-0.148, 0.040, 0.160, 0.186, 0.160, 0.040, -0.148], SZ = -0.060, hex = (n) => '#' + n.toString(16).padStart(6, '0'), N7 = ['', '١', '٢', '٣', '٤', '٥', '٦', '٧'];

export default function build(ctx) {
  const S = scene(ctx, meta), g = S.g, T = timers(S), zone = zones(g), gold = brass();
  lay(S, sunlight(1.05, 0.95, { turn: 0.4, tile: 0.9, k: 0.8 }), { delay: 0.2 }); lay(S, contact(0.86, 0.76, 0.62), { delay: 0.1 }); S.part(round(0.312, 0x58c4bd, { sz: 0.90, z: 0.018 }), 0, { dur: 0.8, rise: 0.04 });

  // ---------------- the screen
  const lit = new Set(), draw = (c, w, h) => { const q = c.createLinearGradient(0, 0, w, h); q.addColorStop(0, '#0f3f66'); q.addColorStop(1, '#1b93a8'); c.fillStyle = q; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(255,255,255,.10)'; c.lineWidth = 3; for (let i = 1; i < 9; i++) { c.beginPath(); c.arc(w / 2, h * 0.42, i * 58, 0, TAU); c.stroke(); } c.textAlign = 'center'; c.textBaseline = 'middle'; c.direction = 'rtl'; c.fillStyle = '#ffffff'; let s = 128; do { s -= 2; c.font = font(s, 800); } while (c.measureText('التعليم الإلكتروني').width > w - 70); c.fillText('التعليم الإلكتروني', w / 2, h * 0.37); c.direction = 'ltr'; c.font = font(50, 800); c.fillStyle = '#ffd27a'; c.fillText('E-LEARNING', w / 2, h * 0.60); NODES.forEach((n, i) => { const x = w / 2 + (3 - i) * 84, on = lit.has(i); c.beginPath(); c.arc(x, h * 0.82, 25, 0, TAU); c.fillStyle = on ? hex(n.c) : 'rgba(255,255,255,.16)'; c.fill(); c.lineWidth = 5; c.strokeStyle = on ? '#fff' : 'rgba(255,255,255,.45)'; c.stroke(); }); }, map = picture(800, 520, draw), mon = monitor(0.212, 0.138, map, { y: 0.112 }), sg = glow(0x8fe6ff, 0.42, 0); mon.position.set(0, TOP, SZ); sg.position.set(0, 0.112, -0.03); sg.renderOrder = 1; mon.add(sg); S.part(mon, 0.3, { rise: 0.07 });
  ctx.tap(zone(0.230, 0.160, 0.04, V(0, TOP + 0.112, SZ)), () => { if (S.now > 1.5) ctx.ui.card({ tag: 'المفهوم المركزي', title: 'التعليم الإلكتروني', body: 'تتفق التعريفات في المبادئ وإن اختلفت في الصياغة: يشمل أساسيات نماذج مستحدثات تكنولوجيا التعليم.', color: 0x2a8fd0 }); });

  // ---------------- the seven things
  const st = stations(S, g, NODES.map((n, i) => ({ x: X[i], z: Z[i], c: n.c, n: NAME[i], r: 0.042, tw: 0.122 })), { t0: 0.6, size: 78 }), way = st.map((s, i) => { const x = X[i], z = Z[i], l = lane(new THREE.CatmullRomCurve3([V(x * 0.84, TOP + 0.0010, z + (SZ - z) * 0.16), V(x * 0.52, TOP + 0.0010, z + (SZ - z) * 0.62), V(x * 0.14, TOP + 0.0010, SZ + (z > SZ + 0.05 ? 0.040 : 0.004))]), NODES[i].c), b = glow(NODES[i].c, 0.055, 0); b.renderOrder = 8; g.add(l, b); return { l, b, t0: -9 }; });
  let sand = null, bead = null, sat = null; props('ab').then((M) => { const P = (n, k, c = {}) => prop(M, n, c, { k }), H = st.map((s) => s.h), la = P('laptop', 0.56), ph = P('phone', 0.46, { 3: 0x1b1e2a }); la.position.set(-0.008, 0, -0.006); la.rotation.y = 0.2; ph.position.set(0.026, 0, 0.018); ph.rotation.set(-0.2, -0.35, 0); H[0].add(la, ph); H[1].add(P('book', 0.70)); [-1, 1].forEach((k) => { const p = P('phone', 0.60, { 3: k > 0 ? 0x1f7f78 : 0x26324a }); p.position.x = k * 0.0225; p.rotation.set(-0.16, -k * 0.62, 0); H[3].add(p); }); const hr = P('hour', 0.68, { 4: 0x5a3320 }); sand = sandglass(0xffb52e); hr.add(sand); hr.rotation.x = -0.36; hr.position.set(0, 0.004, 0.010); H[4].add(hr); H[6].add(P('globe', 0.72)); sat = mesh(new THREE.OctahedronGeometry(0.0046), gold); H[6].add(sat); }); bead = glow(0xbffff4, 0.030, 0); bead.renderOrder = 9; st[3].h.add(bead); const md = medal(0xc8402c); md.scale.setScalar(1.04); md.rotation.x = -0.22; st[2].h.add(md); const b1 = bubble(NODES[5].c, 0.050, 0.030), b2 = bubble(0xfff4e2, 0.040, 0.025, { flip: -1, dots: NODES[5].c }); b1.position.set(-0.006, 0.022, -0.006); b2.position.set(0.010, 0.001, 0.016); st[5].h.add(b1, b2);

  let n = 0, over = false; ctx.ui.hud('المس كل أداة حول الشاشة');
  st.forEach((s, i) => ctx.tap(zone(0.118, 0.095, 0.112, V(X[i], TOP + 0.040, Z[i] + 0.022)), () => { if (S.now < 1.8) return; const d = NODES[i]; s.hop = 1; ctx.sfx.pop?.(); S.burst(V(X[i], TOP + 0.07, Z[i]), d.c, 18, 0.34, 0.024); if (!s.on) { s.on = true; n++; way[i].t0 = S.now; T.at(0.95, () => { lit.add(i); map.userData.redraw?.(draw); S.burst(V(0, TOP + 0.09, SZ + 0.03), d.c, 12, 0.26, 0.020); }); } ctx.ui.card({ tag: `ما تتفق عليه التعريفات · ${N7[n]} من ٧`, title: d.tag, body: d.note, color: d.c }); ctx.ui.hud(n < 7 ? `اكتشفت ${N7[n]} من ٧` : 'اتفاق واحد من تعريفات شتى'); if (n === 7 && !over) { over = true; T.at(1.5, () => { S.burst(V(0, TOP + 0.18, SZ), 0xffd27a, 56, 0.65, 0.034); ctx.sfx.good?.(); ctx.ui.done(); }); } }));

  S.loop((t, dt, e) => {
    T.run(t); st.tick(t, dt, e); sand?.userData.tick(t); mon.userData.m.emissiveIntensity = 0.60 + 0.03 * Math.sin(t * 2) + (over ? 0.10 : 0); sg.material.opacity = (0.12 + 0.030 * n) * e; const u = 0.5 + 0.5 * Math.sin(t * 5); bead.position.set((u - 0.5) * 0.036, 0.034 + 0.010 * Math.sin(Math.PI * u), 0.012); bead.material.opacity = 0.9 * e * clamp01((t - 1.6) / 0.4); if (sat) sat.position.set(Math.cos(t * 1.3) * 0.036, 0.044 + 0.012 * Math.sin(t * 1.3), Math.sin(t * 1.3) * 0.036); b1.rotation.z = 0.06 * Math.sin(t * 2.1); b2.rotation.z = -0.06 * Math.sin(t * 2.1 + 1); b2.position.y = 0.001 + 0.003 * Math.max(0, Math.sin(t * 2.1));
    way.forEach((w, i) => { const q = clamp01((t - w.t0) / 0.95), on = st[i].on; w.l.userData.set((on ? smooth(q) : 0) * e, t); const v = on && q < 1; w.b.visible = v; if (v) { w.b.position.set(X[i] * (1 - 0.86 * smooth(q)), TOP + 0.020 + 0.05 * Math.sin(Math.PI * q), Z[i] + (SZ + 0.02 - Z[i]) * smooth(q)); w.b.material.opacity = 0.95 * e; } });
  });
  return { update: S.update };
}
