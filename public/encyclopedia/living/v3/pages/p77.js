// p77: a brass circuit tree rises from a midnight-blue board. Put each design step in its ring, in order, and the current climbs to it.
import { THREE, scene, V, brass, wood, enamel, glow, easeBack, clamp01, smooth, contact, lay, sunlight, mesh, box, words, setSpr, band, TAU } from '../lib/atelier.js?v=51';
import { props, prop } from '../lib/props.js?v=51';

export const meta = { free: true, center: [0.4, 0.27], typeLabel: 'لعبة ترتيب' };
const STEPS = [
  { p: 'lens', c: 0x2fb6a8, s: 1.02, tag: 'التحليل', title: 'تحليل العملية التعليمية', body: 'تحليل العملية التعليمية وأهدافها ومحتوى الدروس، مع مراعاة الفروق الفردية بين الطلبة.' },
  { p: 'plan', c: 0xf0902a, s: 0.92, tag: 'التخطيط', title: 'تحديد الأهداف والخطط', body: 'تنظيم الأهداف بوضع الخطط الأسبوعية أو الشهرية.' },
  { p: 'clock', c: 0x3a8fe0, s: 0.98, tag: 'الإدارة', title: 'إدارة العملية التعليمية', body: 'ضمن جداول زمنية وفي إطار التعاون التشاركي.' },
  { p: 'book', c: 0x7fbf4a, s: 0.80, tag: 'المصادر', title: 'تحديد المراجع والمصادر', body: 'اختيار المراجع والمصادر المناسبة للعملية التعليمية.' },
  { p: 'bag', c: 0xe5b93c, s: 0.98, tag: 'الحقائب', title: 'الحقائب الإلكترونية', body: 'توظيفها لتطوير مهارات التعلم الذاتي وتحسين التواصل مع المعلم.' },
];
const SOCK = [V(-0.185, 0.172, 0), V(0.185, 0.192, 0), V(-0.152, 0.302, 0), V(0.152, 0.322, 0), V(0, 0.415, 0)], SLOT = [[0.0, 0.175], [-0.2, 0.175], [0.2, 0.175], [-0.105, 0.085], [0.105, 0.085]], PLACE = [2, 0, 4, 1, 3], HR = 0.054, TY = 0.026;

export default function build(ctx) {
  const S = scene(ctx, meta), g = S.g, gold = brass(), pale = brass(0xf2e2ba), walnut = wood(0x5f3a22, { scale: 2.2 });
  lay(S, sunlight(0.95, 0.8, { turn: 0.4, tile: 0.9, k: 0.8 }), { delay: 0.2 }); lay(S, contact(0.78, 0.56, 0.62, { z: 0.06 }), { delay: 0.1 });
  const base = new THREE.Group(); base.position.z = 0.07; [[0.6, 0.018, 0.38, walnut, 0.009], [0.566, 0.004, 0.346, gold, 0.0185], [0.558, 0.0045, 0.338, enamel(0x122a4e, { roughness: 0.25 }), 0.0198]].forEach(([w, h, d, m, y]) => { const b = box(w, h, d, Math.min(h * 0.45, 0.007), m); b.position.y = y; b.castShadow = b.receiveShadow = true; base.add(b); }); S.part(base, 0, { dur: 0.8, rise: 0.04 });
  // printed-circuit lines on the board
  const track = (pts, r = 0.0011, m = pale) => { const c = new THREE.CurvePath(); for (let i = 0; i + 1 < pts.length; i++) c.add(new THREE.LineCurve3(pts[i], pts[i + 1])); const n = new THREE.Mesh(new THREE.TubeGeometry(c, pts.length * 10, r, 8), m); n.castShadow = true; return n; };
  const web = new THREE.Group(); for (let i = 0; i < 16; i++) { const s = i % 2 ? 1 : -1, z0 = -0.07 + (i >> 1) * 0.013, x1 = s * (0.10 + (i * 0.37 % 1) * 0.12), z1 = z0 + 0.02 + (i * 0.61 % 1) * 0.05; web.add(track([V(s * 0.02, 0.0224, z0), V(s * (Math.abs(x1) - (z1 - z0)), 0.0224, z0), V(x1, 0.0224, z1)], 0.0009)); const d = new THREE.Mesh(new THREE.SphereGeometry(0.0034, 12, 8), pale); d.scale.y = 0.5; d.position.set(x1, 0.0226, z1); web.add(d); } S.part(web, 0.3, { rise: 0.01 });
  // the tree: five wires leave the root side by side and turn at sharp angles, as on a board
  const root = mesh(new THREE.CylinderGeometry(0.03, 0.044, 0.02, 48), gold, 0, 0.032, -0.03), neck = mesh(new THREE.CylinderGeometry(0.0245, 0.0245, 0.008, 40), pale, 0, 0.046, -0.03); [root, neck].forEach((m) => { m.castShadow = true; S.part(m, 0.2); });
  const Z = -0.03, limbs = SOCK.map((s, i) => {
    const x0 = [-0.0125, 0.0125, -0.0062, 0.0062, 0][i], end = V(s.x - Math.sign(s.x) * HR, s.y, Z), pts = i === 4 ? [V(0, 0.045, Z), V(0, s.y - HR, Z)] : [V(x0, 0.045, Z), V(x0, s.y - Math.abs(end.x - x0) * 0.62, Z), V(end.x - Math.sign(s.x) * 0.02, s.y - 0.0, Z), end];
    const hold = new THREE.Group(), body = track(pts, 0.0042, gold); hold.add(body); const live = new THREE.MeshStandardMaterial({ color: STEPS[i].c, emissive: STEPS[i].c, emissiveIntensity: 1.6, roughness: 0.4 }), wire = track(pts.map((p) => p.clone().add(V(0, 0, 0.0036))), 0.0021, live); wire.castShadow = false; const n = wire.geometry.index.count; wire.geometry.setDrawRange(0, 0); hold.add(wire);
    const hoop = new THREE.Group(); hoop.position.set(s.x, s.y, Z); const rm = new THREE.MeshStandardMaterial({ color: STEPS[i].c, emissive: STEPS[i].c, emissiveIntensity: 0, roughness: 0.35 }); hoop.add(band(HR, 0.0075, 0.013, gold)); const inr = new THREE.Mesh(new THREE.TorusGeometry(HR - 0.0042, 0.0018, 8, 72), rm); hoop.add(inr); const back = new THREE.Mesh(new THREE.CircleGeometry(HR - 0.003, 56), enamel(0x15325c, { roughness: 0.3, side: THREE.DoubleSide })); back.position.z = -0.005; back.castShadow = true; hoop.add(back); hold.add(hoop); S.part(hold, 0.35 + i * 0.14, { rise: 0.05 });
    const gl = glow(STEPS[i].c, 0.2, 0); gl.position.set(s.x, s.y, Z + 0.02); gl.renderOrder = 8; g.add(gl); const spark = glow(0xffffff, 0.035, 0); spark.renderOrder = 9; g.add(spark); const path = new THREE.CurvePath(); for (let q = 0; q + 1 < pts.length; q++) path.add(new THREE.LineCurve3(pts[q], pts[q + 1])); return { wire, n, rm, gl, k: 0, to: 0, spark, path, hoop };
  });
  const parts = STEPS.map((st, i) => {
    const [x, z] = SLOT[PLACE[i]], home = V(x, TY - 0.002, z), o = new THREE.Group(); o.position.copy(home); g.add(o); const pad = mesh(new THREE.CylinderGeometry(0.044, 0.046, 0.005, 56), gold, x, 0.0242, z); pad.receiveShadow = true; S.part(pad, 0.55 + i * 0.08, { rise: 0.02 }); const gl = glow(st.c, 0.15, 0); gl.position.set(x, 0.07, z); gl.renderOrder = 8; g.add(gl);
    const hz = mesh(new THREE.BoxGeometry(0.1, 0.12, 0.085), new THREE.MeshBasicMaterial({ visible: false }), 0, 0.05, 0); o.add(hz); const wide = 0.045 + st.tag.length * 0.0098, tag = words(st.tag, wide, { border: st.c, size: 74 }); tag.position.set(x, 0.03, z + 0.05); g.add(tag); const q = { st, i, o, home, gl, tag, wide, state: 'idle', t: 0, shake: 0, spin: i * 1.3 }; ctx.tap(hz, () => pick(q)); return q;
  });
  props('ab').then((M) => parts.forEach((q) => { const m = prop(M, q.st.p, q.st.p === 'clock' ? { 6: q.st.c } : q.st.p === 'bag' ? { 4: 0x9a5a2a } : { 0: q.st.c }, { k: q.st.s }); if (q.st.p === 'book') { m.rotation.x = 0.95; m.position.y = 0.034; } q.o.add(m); }));
  let next = 0, now = 0; ctx.ui.hud('ركّب الخطوات من التحليل إلى الدعم');
  function pick(q) {
    if (q.state !== 'idle') return; if (q.i !== next) { q.shake = 1; ctx.sfx.bad?.(); ctx.ui.toast('ليست الخطوة التالية'); return; }
    q.state = 'fly'; q.t = 0; next++; ctx.sfx.good?.(); ctx.ui.card({ tag: `الخطوة ${['١', '٢', '٣', '٤', '٥'][q.i]} من ٥`, title: q.st.title, body: q.st.body, color: q.st.c }); ctx.ui.hud(next < 5 ? 'أحسنت، ما الخطوة التالية؟' : 'اكتملت الشجرة'); if (next === 5) setTimeout(() => ctx.ui.done(), 2400);
  }
  const dst = V();
  S.loop((t, dt, e) => {
    now = t; parts.forEach((q) => {
      const k = easeBack(clamp01((t - 0.8 - q.i * 0.12) / 0.7)) * e; q.shake = Math.max(0, q.shake - dt * 1.8); dst.set(SOCK[q.i].x, SOCK[q.i].y - 0.043, Z + 0.012);
      if (q.state === 'idle') { q.o.position.copy(q.home); q.o.rotation.set(0, 0.32 * Math.sin(t * 0.8 + q.spin) + Math.sin(q.shake * 32) * 0.3 * q.shake, 0); q.o.scale.setScalar(Math.max(0.0001, k)); }
      else if (q.state === 'fly') { q.t += dt / 1.05; const f = smooth(q.t); q.o.position.lerpVectors(q.home, dst, f); q.o.position.y += Math.sin(f * Math.PI) * 0.07; q.o.position.z += Math.sin(f * Math.PI) * 0.12; q.o.rotation.y = f * TAU; q.o.scale.setScalar(1 - 0.18 * f); if (q.t >= 1) { q.state = 'done'; limbs[q.i].to = 1; S.burst(dst.clone().add(V(0, 0.05, 0.03)), q.st.c, 30, 0.36, 0.028); ctx.sfx.chime?.(); } }
      else { q.o.position.copy(dst); q.o.rotation.set(0, 0.3 * Math.sin(t * 0.9 + q.i), 0); q.o.scale.setScalar(0.82 * e || 0.0001); }
      q.gl.material.opacity = q.state === 'idle' ? (0.10 + 0.10 * Math.sin(t * 2.4 + q.i)) * k : 0; setSpr(q.tag, q.wide, q.state === 'idle' ? smooth((t - 1.6 - q.i * 0.08) / 0.5) * e : 0); q.tag.visible = q.state === 'idle';
    });
    limbs.forEach((b, i) => { b.k = Math.min(1, b.k + (b.to ? dt / 0.9 : 0)); b.wire.geometry.setDrawRange(0, Math.floor(b.n / 6 * b.k) * 6); const on = b.k >= 1 ? 1 : 0; b.rm.emissiveIntensity = on ? 1.1 + 0.3 * Math.sin(t * 2.6 + i) : (i === next && t > 2.6 ? 0.35 + 0.35 * Math.sin(t * 3.4) : 0); b.gl.material.opacity = (on ? 0.20 + 0.05 * Math.sin(t * 2 + i) : 0) * e; const u = b.to && b.k < 1 ? b.k : (t * 0.45 + i * 0.21) % 1; b.path.getPoint(clamp01(u), b.spark.position); b.spark.position.z += 0.007; b.spark.material.opacity = b.to ? Math.sin(u * Math.PI) * 0.8 * e : 0; });
  });
  return { update: S.update };
}
