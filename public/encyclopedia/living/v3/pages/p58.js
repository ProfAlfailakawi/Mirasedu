// p58: two carved heads face each other. A sealed letter leaves one, passes the medium, wakes the works of the other, and an answer comes back.
import { THREE, scene, V, brass, wood, enamel, glow, stag, easeBack, clamp01, smooth, contact, lay, sunlight, mesh, words, setSpr, spring, TAU } from '../lib/atelier.js?v=52';
import { models, image, painted } from '../lib/model.js?v=52';

export const meta = { free: true, center: [0.55, 0.62], typeLabel: 'مجسّم تفاعلي' };
const file = models('minds.bin.gz'), shade = image('minds.webp', { srgb: false }), ready = Promise.all([file, shade.ready]).then(([M]) => M); ready.catch(() => {});
export const prepare = () => ready;

const ORANGE = 0xf0702a, BLUE = 0x3a86e6, GREEN = 0x3fbf86, GOLD = 0xd4ad55;
const INFO = {
  goal: ['الهدف المسبق', 'من شروط التواصل التعليمي الناجح التحديد المسبق للهدف أو السببية.', GOLD],
  sender: ['المرسل', 'أحد عناصر التواصل التعليمي، وهو مصدر الرسالة.', ORANGE],
  medium: ['الأداة أو الوسيلة', 'القناة التي تُنقل بها الرسالة إلى المستقبل.', GOLD],
  message: ['الرسالة أو المحتوى', 'ما يُراد نقله من معرفة أو أفكار أو مهارات.', 0xe0a030],
  receiver: ['المستقبل', 'الطرف الذي تصل إليه الرسالة، وتتوقف دافعيته ورغبته على نجاح التواصل.', BLUE],
  response: ['رد الفعل', 'من شروط التواصل الناجح أن يستجيب المستقبل، وبه يُعرف أثر الرسالة.', GREEN],
};
// the works inside each head: [x, y, gear, teeth, direction]
const WORKS = [[-0.044, 0.232, 'gear14', 14, 1], [0.0265, 0.246, 'gear10', 10, -1], [0.016, 0.190, 'gear10', 10, -1], [-0.046, 0.176, 'gear8', 8, -1]];

export default function build(ctx) {
  const S = scene(ctx, meta), g = S.g, SX = 0.214, gold = brass(), pale = brass(0xf0ddb0);
  lay(S, sunlight(1.05, 0.7, { turn: 0.4, tile: 0.9, k: 0.8 }), { delay: 0.2 }); lay(S, contact(0.92, 0.32, 0.6), { delay: 0.1 });
  let now = 0, M = null; const heads = [];

  const goal = new THREE.Group(), letter = new THREE.Group(), gate = new THREE.Group(), arrow = new THREE.Group();
  const mk = (x, flip, skin) => {
    const h = new THREE.Group(), u = new THREE.Group(), warm = glow(0xffb84a, 0.2, 0); h.position.set(x, 0.025, 0.01); u.scale.set(flip * 0.89, 0.89, 0.89); h.add(u); g.add(h); warm.position.set(-0.012, 0.232, 0.045); warm.renderOrder = 9; u.add(warm);
    const lamp = new THREE.PointLight(0xffa63e, 0, 0.32, 1.6); lamp.position.set(-0.012, 0.236, 0.06); u.add(lamp);
    const o = { h, u, warm, lamp, skin, gears: [], on: 0, to: 0.25, spin: 0, nod: spring(60, 7), x }; heads.push(o); return o;
  };
  const sender = mk(-SX, 1, 0xd65a2a), receiver = mk(SX, -1, 0x2f74c9);
  g.add(goal, letter, gate); goal.position.set(-0.045, 0.145, -0.17); letter.visible = false;

  // the medium: a turned ring in a fork, with a lens of light across it
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.0062, 18, 72), gold), inner = new THREE.Mesh(new THREE.TorusGeometry(0.0475, 0.0022, 12, 64), pale); ring.castShadow = true;
  const film = mesh(new THREE.CircleGeometry(0.047, 48), new THREE.MeshBasicMaterial({ color: 0x8fe8dc, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })), turn = new THREE.Group(); turn.add(ring, inner, film); turn.rotation.y = 1.12; gate.add(turn); gate.position.set(0, 0.455, 0.02);
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, b = mesh(new THREE.SphereGeometry(0.0032, 12, 8), pale, Math.cos(a) * 0.058, Math.sin(a) * 0.058, 0.0062); turn.add(b); }
  const hang = glow(0x8fe8dc, 0.2, 0); gate.add(hang);

  // two rails of brass: the message goes over, the answer comes back under it; beads of light run along them
  const crown = (k) => V(k * (SX + 0.012), 0.352, 0.012), over = new THREE.CatmullRomCurve3([crown(-1), V(-0.17, 0.425, 0.016), V(-0.085, 0.452, 0.02), V(0, 0.456, 0.02), V(0.085, 0.452, 0.02), V(0.17, 0.425, 0.016), crown(1)]);
  const under = new THREE.CatmullRomCurve3([V(0.118, 0.158, 0.03), V(0.06, 0.128, 0.075), V(0, 0.118, 0.092), V(-0.06, 0.128, 0.075), V(-0.118, 0.158, 0.03)]);
  const rail = (c, r) => { const geo = new THREE.TubeGeometry(c, 140, r, 12), m = new THREE.Mesh(geo, gold), n = geo.index.count / 12 / 6 | 0; m.castShadow = true; g.add(m); return (k) => { geo.setDrawRange(0, Math.floor(140 * clamp01(k)) * 12 * 6); m.visible = k > 0.01; return n; }; };
  const railA = rail(over, 0.0026), railB = rail(under, 0.0022);
  const beads = (c, n, color, dir) => Array.from({ length: n }, (_, i) => { const s = glow(color, 0.03, 0); s.renderOrder = 8; g.add(s); return { s, c, p: i / n, dir }; }), run = [...beads(over, 12, 0xffb14e, 1), ...beads(under, 7, 0x6fe0a4, 1)];
  const NT = 18, tail = Array.from({ length: NT }, (_, i) => { const s = glow(0xffb63e, 0.052 * (1 - i / NT) + 0.01, 0); s.renderOrder = 9; g.add(s); return s; });
  const answer = new THREE.Group(), core = mesh(new THREE.SphereGeometry(0.0085, 24, 18), new THREE.MeshBasicMaterial({ color: 0xe8fff2, toneMapped: false })), ag = glow(0x52dc92, 0.12, 1); answer.add(core, ag); answer.visible = false; g.add(answer);

  ready.then((R) => {
    M = R; const P = (n, pal, r = 0.46) => painted(M[n], pal, { ao: shade.texture, roughness: r });
    for (const o of heads) {
      const m = P('mind', [o.skin, 0x2a130c, 0, 0x6b4128], 0.42); m.material = new THREE.MeshPhysicalMaterial({ vertexColors: true, map: shade.texture, roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.22 }); const rim = new THREE.Mesh(M.rim, gold); rim.castShadow = true; o.u.add(m, rim);
      WORKS.forEach(([x, y, n, z, d], i) => { const w = new THREE.Mesh(M[n], i % 2 ? pale : gold), s = new THREE.Group(); s.rotation.x = 0; w.castShadow = w.receiveShadow = true; s.position.set(x, y, 0.040 + (i === 2 ? -0.006 : i === 3 ? 0.004 : 0)); w.rotation.x = Math.PI / 2; const spin = new THREE.Group(); spin.add(w); s.add(spin); o.u.add(s); o.gears.push({ s: spin, k: d * 14 / z, ph: [0, 0.16, 0.2, 0.1][i] }); });
    }
    const pal = [0, 0, 0xd9ac54, 0x6b4128, 0xc63f2b, 0xf7ecd6, 0xb2281c];
    const t = P('target', pal, 0.5); goal.add(t); const a = P('arrow', pal, 0.5); arrow.add(a); goal.add(arrow); goal.scale.setScalar(0.72);
    letter.add(P('letter', pal, 0.7)); letter.children[0].scale.setScalar(0.86);
  });

  const lg = glow(0xffb63e, 0.17, 0.34); letter.add(lg); lg.position.z = -0.01;
  const tagA = words('المرسل', 0.15, { border: ORANGE, size: 74 }), tagB = words('المستقبل', 0.17, { border: BLUE, size: 70 }); tagA.position.set(-SX, -0.012, 0.14); tagB.position.set(SX, -0.012, 0.14); g.add(tagA, tagB);

  const seen = new Set(); let fly = -1, back = -1, wait = -1, lastAuto = 0, hit = 0, shot = -1, ringK = 0;
  const see = (k) => { const [title, body, color] = INFO[k]; ctx.ui.card({ tag: 'عناصر التواصل', title, body, color }); seen.add(k); ctx.ui.hud(seen.size < 6 ? `${seen.size} من ٦ عناصر` : 'اكتمل التواصل'); if (seen.size === 6) setTimeout(() => ctx.ui.done(), 1400); };
  const send = () => { if (fly >= 0 || back >= 0 || wait >= 0) return; fly = 0; letter.visible = true; sender.nod.v = -1.4; ctx.sfx.whoosh?.(); };
  const respond = () => { if (back >= 0) return; back = 0; answer.visible = true; receiver.nod.v = -1.2; };
  const zone = (w, h, d, x, y, z, at) => { const m = mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false }), x, y, z); at.add(m); return m; };
  S.touch(zone(0.24, 0.36, 0.16, 0, 0.17, 0, sender.h), () => { see('sender'); send(); }, { color: ORANGE, size: 0.0001 });
  S.touch(zone(0.24, 0.36, 0.16, 0, 0.17, 0, receiver.h), () => { see('receiver'); receiver.to = 1; if (fly < 0) respond(); see('response'); }, { color: BLUE, size: 0.0001 });
  S.touch(gate, () => { ringK = 1; see('medium'); }, { color: 0x8fe8dc, size: 0.13 });
  S.touch(goal, () => { shot = 0; see('goal'); }, { color: GOLD, size: 0.12, at: V(0, 0, 0.03) });
  ctx.tap(letter, () => see('message'));
  ctx.ui.hud('المس المرسل ليرسل');

  S.loop((t, dt, e) => {
    now = t;
    if (t > 4.2 && fly < 0 && back < 0 && wait < 0 && t - lastAuto > 7 && !seen.size) { lastAuto = t; send(); }
    heads.forEach((o, i) => {
      o.h.scale.setScalar(Math.max(0.0001, stag(t, 0.1 + i * 0.22, 0.9, easeBack) * e)); o.h.rotation.y = (1 - smooth((t - 0.1 - i * 0.22) / 1.1)) * (i ? -1.5 : 1.5) + Math.sin(t * 0.6 + i * 2) * 0.035; o.u.rotation.z = o.nod.step(dt) * 0.12;
      o.on = THREE.MathUtils.damp(o.on, o.to, 3.2, dt); if (o.to > 0.3) o.to = Math.max(0.3, o.to - dt * 0.09); o.spin += dt * (0.28 + o.on * 1.7);
      o.gears.forEach((q) => { q.s.rotation.z = q.ph + q.k * o.spin; }); o.warm.material.opacity = (0.06 + o.on * 0.5) * e; o.warm.scale.setScalar(0.17 + o.on * 0.09 + 0.006 * Math.sin(t * 3 + i)); o.lamp.intensity = (0.02 + o.on * 0.16) * e;
    });
    const draw = smooth((t - 1.1) / 1.5) * e; railA(draw); railB(smooth((t - 2.0) / 1.2) * e);
    run.forEach((b, i) => { b.p = (b.p + dt * 0.055) % 1; b.s.position.copy(b.c.getPointAt(b.p)); b.s.material.opacity = 0.62 * Math.sin(b.p * Math.PI) * smooth((t - (i < 12 ? 2.2 : 3)) / 0.8) * e; });
    gate.scale.setScalar(Math.max(0.0001, stag(t, 1.5, 0.8, easeBack) * e)); ringK = Math.max(0, ringK - dt * 0.8); inner.rotation.y = t * 0.8 + ringK * 5; film.material.opacity = (0.13 + 0.05 * Math.sin(t * 2) + ringK * 0.45) * e; hang.material.opacity = (0.12 + ringK * 0.26) * e; hang.scale.setScalar(0.16 + ringK * 0.05); ring.scale.setScalar(1 + ringK * 0.12);
    const gk = stag(t, 1.0, 0.8, easeBack) * e; goal.scale.setScalar(Math.max(0.0001, 0.72 * gk)); if (shot < 0 && t > 2.1 && !hit) shot = 0;
    if (shot >= 0) { shot += dt; const k = clamp01(shot / 0.28); arrow.visible = true; arrow.position.set(0.012 + 0.10 * (1 - k), 0.012 + 0.10 * (1 - k), 0.026 + 0.5 * (1 - k)); arrow.rotation.set(-0.16, 0.2, k >= 1 ? 0.12 * Math.sin((shot - 0.28) * 46) * Math.exp(-(shot - 0.28) * 7) : 0); if (k >= 1 && !hit) { hit = 1; } if (shot > 1.6) shot = -1; } else if (!hit) arrow.visible = false;
    goal.rotation.y = 0.12 * Math.sin(t * 0.7);
    if (fly >= 0) {
      fly += dt / 2.8; const k = smooth(fly), p = over.getPointAt(k), q = over.getTangentAt(k); letter.position.copy(p); letter.position.y += 0.012 + Math.sin(k * Math.PI) * 0.006; letter.rotation.set(-0.12, 0.35 * Math.sin(k * TAU), Math.atan2(q.y, q.x) * 0.55 + 0.06 * Math.sin(t * 5)); letter.scale.setScalar(Math.max(0.0001, 0.78 * Math.min(1, fly * 9, (1 - fly) * 11)));
      if (Math.abs(k - 0.5) < 0.04) ringK = 1; sender.to = Math.max(sender.to, 0.9);
      if (fly >= 1) { fly = -1; letter.visible = false; receiver.to = 1; receiver.nod.v = 1.6; S.burst(crown(1).add(V(0, -0.01, 0.03)), 0xffd27a, 26, 0.32, 0.028); ctx.sfx.good?.(); wait = 0.9; }
    }
    tail.forEach((s, i) => { const k = smooth(fly) - (i + 1) * 0.012; s.visible = fly >= 0 && k > 0; if (s.visible) { s.position.copy(over.getPointAt(k)); s.material.opacity = 0.7 * (1 - i / NT) * e; } });
    if (wait >= 0) { wait -= dt; if (wait < 0) respond(); }
    if (back >= 0) { back += dt / 2.0; const k = smooth(back); answer.position.copy(under.getPointAt(clamp01(k))); ag.scale.setScalar(0.11 + 0.02 * Math.sin(t * 9)); if (back >= 1) { back = -1; answer.visible = false; sender.to = 1; sender.nod.v = 1.3; S.burst(V(-0.118, 0.158, 0.04), 0x6fe0a4, 20, 0.26, 0.026); lastAuto = t; } }
    setSpr(tagA, 0.15, smooth((t - 2.3) / 0.5) * e); setSpr(tagB, 0.17, smooth((t - 2.5) / 0.5) * e);
  });
  return { update: S.update };
}
