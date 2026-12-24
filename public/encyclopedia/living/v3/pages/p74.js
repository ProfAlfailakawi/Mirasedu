// p74: an instrument of three brass rings sleeps in its stand. Each question hangs three cut stones above it; the right one falls into its heart and wakes a ring.
import { THREE, scene, V, brass, wood, enamel, glow, stag, easeBack, clamp01, smooth, contact, lay, sunlight, mesh, lathe, box, words, setSpr, chain, jewel, band, many, TAU } from '../lib/atelier.js?v=53';

export const meta = { free: true, center: [0.5, 0.72], typeLabel: 'اختبار مجسّم' };
const Q = [
  { hud: 'هل الاتصال مجرد نقل معلومات؟', right: 1, opts: ['نقل المعلومات', 'قواعد روحية', 'بناء الأمة'], why: 'نُظِّم الاتصال وأُقيم على قواعد روحية في نماذج وطيدة الأركان تتجاوز نقل الرسالة.' },
  { hud: 'هل الاتصال شأن الفصل وحده؟', right: 1, opts: ['للمعلم وحده', 'كل الحياة', 'للاقتصاد'], why: 'حياة الإنسان الذاتية والاجتماعية والاقتصادية والعبادات لا تستقيم في غياب الاتصال.' },
  { hud: 'ما معنى «رحمة للعالمين» تربوياً؟', right: 1, opts: ['تساهل', 'تعليم الجاهل', 'لمن يرغب'], why: 'ليس هناك رحمة مثل تربية الجاهل وتعليمه.' },
];
const GEM = [0x3f8fe6, 0xf0603a, 0x4fc46a], RING = [0xffc04a, 0xff7a3c, 0x35d0bc], HEART = V(0, 0.228, -0.02), BAR = 0.56, FZ = 0.07, PX = [-0.19, 0, 0.19], LEN = [0.075, 0.014, 0.075];

export default function build(ctx) {
  const S = scene(ctx, meta), g = S.g, gold = brass(), pale = brass(0xf0ddb0), walnut = wood(0x7a4728, { scale: 2.2 }), post = wood(0x8a5230, { scale: 2.4, axis: 'y' });
  lay(S, sunlight(1.1, 0.85, { turn: 0.4, tile: 0.9, k: 0.8 }), { delay: 0.2 }); lay(S, contact(0.80, 0.48, 0.6), { delay: 0.1 });
  // the stand
  const base = new THREE.Group(), slab = box(0.62, 0.022, 0.30, 0.009, walnut), rail = box(0.584, 0.004, 0.264, 0.0015, gold), felt = box(0.573, 0.004, 0.253, 0.0015, enamel(0x1f5a52, { roughness: 0.85, clearcoat: 0 })); slab.position.y = 0.011; rail.position.y = 0.0222; felt.position.y = 0.0236; [slab, rail, felt].forEach((m) => { m.castShadow = m.receiveShadow = true; base.add(m); }); S.part(base, 0, { dur: 0.8, rise: 0.04 });
  const foot = new THREE.Group(), turned = lathe([[0, 0], [0.075, 0], [0.078, 0.006], [0.07, 0.016], [0.045, 0.024], [0.02, 0.034], [0.014, 0.05], [0.017, 0.062], [0.012, 0.072], [0, 0.072]], walnut), collar = lathe([[0, 0.070], [0.012, 0.070], [0.0145, 0.076], [0.0085, 0.084], [0.0085, 0.1], [0, 0.1]], gold); foot.position.set(0, 0.025, HEART.z); foot.add(turned, collar);
  const back = []; for (let i = 0; i <= 40; i++) { const a = -Math.PI / 2 - i / 40 * Math.PI; back.push(V(0, Math.sin(a) * 0.128, Math.cos(a) * 0.128)); } const arch = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(back), 60, 0.0058, 12), gold); arch.position.y = HEART.y - 0.025; arch.scale.y = 1; foot.add(arch); foot.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); S.part(foot, 0.25, { rise: 0.05 });
  // three rings, one inside the other, each on its own pins
  const gy = new THREE.Group(); gy.position.copy(HEART); const R = [0.113, 0.092, 0.072], nest = [], lines = [];
  let into = gy; R.forEach((r, k) => {
    const h = new THREE.Group(); into.add(h); into = h; nest.push(h); h.add(band(r, 0.0105, 0.015, k === 1 ? pale : gold));
    const n = 60, tick = many(new THREE.BoxGeometry(0.0009, 0.0052, 0.0006), new THREE.MeshStandardMaterial({ color: 0x4a2f12, roughness: 0.7 }), n * 2); for (let i = 0; i < n; i++) for (const s of [0, 1]) { const a = i / n * TAU, l = i % 5 ? 0.55 : 1; tick.userData.put(i * 2 + s, Math.cos(a) * r, Math.sin(a) * r, (s ? 1 : -1) * 0.00752, 0, 0, a - Math.PI / 2, 1, l, 1); } h.add(tick);
    const lm = new THREE.MeshStandardMaterial({ color: RING[k], roughness: 0.3, emissive: RING[k], emissiveIntensity: 0 }), ln = new THREE.Mesh(new THREE.TorusGeometry(r - 0.0054, 0.0022, 10, 96), lm); h.add(ln); lines.push(lm);
    const axis = k % 2 ? 'x' : 'y'; for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.0024, 0.0024, 0.02, 12), gold), c = new THREE.Mesh(new THREE.SphereGeometry(0.0052, 16, 12), pale); p.position[axis] = c.position[axis] = s * (r + 0.009); if (axis === 'x') p.rotation.z = Math.PI / 2; h.add(p, c); }
  });
  const heart = jewel([[0.034, 0.013], [0.019, 0.030], [0, 0.035], [-0.019, 0.030], [-0.034, 0.013]], 0x9ccdf2, { sides: 8, depth: 0.09, order: 4 }); gy.add(heart); const halo = glow(0xffd68a, 0.3, 0); halo.renderOrder = 9; gy.add(halo); const lamp = new THREE.PointLight(0xffc06a, 0, 0.6, 1.5); gy.add(lamp); S.part(gy, 0.4, { rise: 0.08 });
  // the frame the stones hang from
  const fr = new THREE.Group(); for (const s of [-1, 1]) { const p = lathe([[0, 0.024], [0.021, 0.024], [0.021, 0.032], [0.011, 0.042], [0.0085, 0.06], [0.0125, 0.075], [0.0085, 0.09], [0.0075, 0.28], [0.0085, 0.44], [0.0125, 0.455], [0.0085, 0.47], [0.0085, 0.55], [0, 0.55]], post), k = lathe([[0, 0.546], [0.0115, 0.546], [0.0125, 0.554], [0.0095, 0.564], [0.0055, 0.570], [0.009, 0.578], [0.0095, 0.586], [0.005, 0.596], [0, 0.598]], gold); p.position.set(s * 0.272, 0, FZ); k.position.copy(p.position); fr.add(p, k); }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.0048, 0.0048, 0.544, 16), gold); bar.rotation.z = Math.PI / 2; bar.position.set(0, BAR, FZ); fr.add(bar); PX.forEach((x) => { const r = new THREE.Mesh(new THREE.TorusGeometry(0.0072, 0.0022, 10, 24), pale); r.rotation.y = Math.PI / 2; r.position.set(x, BAR, FZ); fr.add(r); }); fr.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); S.part(fr, 0.15, { rise: 0.06 });

  const cut = [[0.018, 0.010], [0.012, 0.0235], [0, 0.031], [-0.018, 0.0225], [-0.050, 0.0015]];
  const pend = PX.map((x, i) => {
    const pv = new THREE.Group(); pv.position.set(x, BAR - 0.006, FZ); g.add(pv); const c = chain(V(0, 0, 0), V(0, -LEN[i], 0), gold); pv.add(c);
    const cup = lathe([[0, 0.0235], [0.0025, 0.0235], [0.004, 0.02], [0.0125, 0.0165], [0.0135, 0.0135], [0, 0.0135]], gold, 28), st = jewel(cut, GEM[i], { order: 5 + i }), hang = new THREE.Group(); hang.position.y = -LEN[i] - 0.026; hang.add(cup, st); pv.add(hang); const gl = glow(GEM[i], 0.16, 0); gl.renderOrder = 8; hang.add(gl);
    const tag = words('—', 0.2, { border: GEM[i], size: 70 }); tag.visible = false; g.add(tag);
    const o = { pv, hang, st, cup, c, gl, tag, i, x, k: 0, to: 0, w: 0, wv: 0, dull: 0, state: 'off', t0: 0, wide: 0.2, base: new THREE.Color(GEM[i]) }; ctx.tap(st, () => pick(o)); return o;
  });
  const say = (o, text) => { const n = words(text, 1, { border: GEM[o.i], size: 70 }); o.tag.material.map.dispose(); o.tag.material.map = n.material.map; o.tag.userData.aspect = n.userData.aspect; o.wide = 0.04 + text.length * 0.0098; };
  let round = 0, lit = 0, now = 0, over = false, wake = 1.3, flash = 0; const pow = [0, 0, 0], to = [0, 0, 0];
  const spawn = () => { const q = Q[round]; if (!q) return; ctx.ui.hud(q.hud); pend.forEach((o) => { say(o, q.opts[o.i]); o.state = 'idle'; o.k = 0; o.to = 1; o.dull = 0; o.at = now + o.i * 0.14; g.attach(o.hang); o.pv.add(o.hang); o.hang.position.set(0, -LEN[o.i] - 0.026, 0); o.hang.rotation.set(0, 0, 0); o.hang.scale.setScalar(1); o.cup.visible = o.c.visible = true; o.hang.visible = true; }); };
  function pick(o) {
    if (o.state !== 'idle' || over || pend.some((q) => q.state === 'fall') || now < wake + 0.4) return; ctx.sfx.pop?.(); const q = Q[round];
    if (o.i !== q.right) { if (!o.dull) o.dull = 0.001; o.wv = 9; ctx.sfx.bad?.(); ctx.ui.toast('ليست الإجابة الأدق'); return; }
    o.state = 'fall'; o.t0 = now; o.cup.visible = false; g.attach(o.hang); o.from = o.hang.position.clone(); o.landed = false; ctx.sfx.good?.();
    ctx.ui.card({ tag: `إجابة صحيحة · ${['١', '٢', '٣'][round]} من ٣`, title: q.opts[o.i], body: q.why, color: GEM[o.i] }); pend.forEach((p) => { if (p !== o) { p.state = 'fade'; p.to = 0; } });
    setTimeout(() => { round++; if (round >= Q.length) { over = true; ctx.ui.hud('استيقظ الجهاز كاملاً'); ctx.ui.done(); } else { wake = now; spawn(); } }, 3300);
  }
  spawn();
  const NS = 18, dust = Array.from({ length: NS }, (_, i) => { const s = glow([0xffcf7a, 0x9ad4ff, 0x6fe0cf][i % 3], 0.02, 0); s.renderOrder = 9; g.add(s); return { s, a: i * 2.4, r: 0.05 + (i * 0.618 % 1) * 0.17, p: i * 0.377 % 1 }; });
  const wp = V(), spin = [0, 0, 0];
  S.loop((t, dt, e) => {
    now = t; flash = Math.max(0, flash - dt * 0.8);
    nest.forEach((h, k) => { pow[k] = THREE.MathUtils.damp(pow[k], to[k], 2.5, dt); spin[k] += dt * (0.16 + 0.10 * k + pow[k] * 0.75 + lit * 0.12) * (k === 1 ? -1 : 1); lines[k].emissiveIntensity = pow[k] * (1.5 + 0.25 * Math.sin(t * 3 + k)); }); nest[0].rotation.y = 0.5 + spin[0]; nest[1].rotation.x = 0.5 + spin[1]; nest[2].rotation.y = 0.9 + spin[2];
    heart.rotation.y = -t * 0.5; heart.userData.glowTo(0.04 + lit * 0.12 + flash * 0.4); halo.material.opacity = (lit * 0.13 + flash * 0.4) * e; halo.scale.setScalar(0.24 + lit * 0.03 + flash * 0.16); lamp.intensity = (lit * 0.10 + flash * 0.3) * e;
    pend.forEach((o) => {
      if (o.state === 'fall') {
        const f = clamp01((t - o.t0) / 0.95), k = f * f * (2.2 - 1.2 * f); o.hang.position.lerpVectors(o.from, HEART, k); o.hang.position.z += Math.sin(f * Math.PI) * 0.05; o.hang.rotation.y += dt * 9; o.hang.scale.setScalar(Math.max(0.0001, 1 - 0.75 * f * f)); o.gl.material.opacity = 0.5; o.k = Math.max(0, o.k - dt * 3);
        if (f >= 1 && !o.landed) { o.landed = true; o.hang.visible = false; to[lit] = 1; lit++; flash = 1; S.burst(HEART.clone(), RING[lit - 1], 40, 0.5, 0.032); S.burst(HEART.clone(), GEM[o.i], 18, 0.3, 0.026); ctx.sfx.chime?.(); }
      } else {
        if (t > Math.max(o.at || 0, wake)) o.k = THREE.MathUtils.damp(o.k, o.to, 5, dt);
        o.wv += (-60 * o.w - 2.6 * o.wv) * dt; o.w += o.wv * dt; const sw = Math.sin(t * 1.25 + o.i * 2) * 0.045 + o.w * 0.35 + (1 - o.k) * 0.5 * (o.i - 1); o.pv.rotation.z = sw; o.hang.rotation.z = Math.sin(t * 1.25 + o.i * 2 - 0.5) * 0.03; o.st.rotation.y = t * 0.55 + o.i; o.gl.material.opacity = (0.15 + 0.10 * Math.sin(t * 2.6 + o.i * 1.6)) * o.k * (o.dull ? 0 : 1) * e; o.dull = o.dull ? Math.min(1, o.dull + dt * 2.5) : 0; o.st.userData.glowTo(o.dull ? 0 : 0.10);
        o.st.material.opacity = 1 - o.dull * 0.62;
      }
      o.pv.scale.setScalar(Math.max(0.0001, o.k * e)); o.pv.visible = o.k > 0.01; wp.set(0, -LEN[o.i] - 0.1, 0.02).applyAxisAngle(V(0, 0, 1), o.pv.rotation.z).add(o.pv.position); o.tag.position.copy(wp); const tk = o.state === 'idle' ? smooth(o.k * 1.6 - 0.6) * e : 0; o.tag.visible = tk > 0.02; o.tag.material.opacity = 1 - 0.55 * o.dull; setSpr(o.tag, o.wide, tk);
    });
    dust.forEach((d) => { const k = (t * 0.09 + d.p) % 1; d.s.position.set(HEART.x + Math.cos(d.a + t * 0.2) * d.r, 0.05 + k * 0.46, HEART.z + Math.sin(d.a + t * 0.2) * d.r); d.s.material.opacity = Math.sin(k * Math.PI) * (0.25 + 0.2 * lit) * e * smooth((t - 1) / 1.5); });
  });
  return { update: S.update };
}
