// p429: the printed hands that close a puzzle. Five thick pieces hover round their tray, each with its own carved emblem; a tapped piece
// turns, drops into its seat and the seam beside it fills with light, until the gap is closed and a star rises from the middle.
import { THREE, scene, V, brass, enamel, wood, glow, easeBack, clamp01, smooth, spring, contact, lay, sunlight, mesh, lathe, picture, setSpr, jewel, TAU } from '../lib/atelier.js?v=51';
import { disc, zones, timers, lane, hoop, on, label, TOP } from '../lib/table.js?v=51';
import { props, prop } from '../lib/props.js?v=51';

export const meta = { free: true, center: [0.49, 0.63], typeLabel: 'مجسّم تفاعلي' };

const PC = [
  { n: 'محو الأمية الإلكترونية', c: 0x3b8fe0, body: 'من أهداف الجهد المطلوب العمل على محو الأمية الإلكترونية، وتنمية روح البحث والتطوير.' },
  { n: 'إنتاج عربي حقيقي', c: 0xf29a2e, body: 'يحتاج العالم العربي إلى إنتاج عربي حقيقي فيما يتعلق بتكنولوجيا الاتصالات والحاسبات الآلية.' },
  { n: 'أقسام الهندسة', c: 0x7ac143, body: 'توجيه جهود حقيقية لأقسام الاتصالات والإلكترونيات في كليات الهندسة العربية، لتخرّج مهندسين قادرين على إبداع تكنولوجيا تتلاءم مع المنطقة.' },
  { n: 'ربط مراكز البحث', c: 0xd9344b, body: 'العمل على ربط شبكات مراكز البحث العلمي بالمحيط المتوسطي والعالمي.' },
  { n: 'ربط الاستثمار بالبحث', c: 0x2c5aa0, body: 'ربط الاستثمار الصناعي والتكنولوجي بخطط قابلة للتطبيق في البحث العلمي سيقلل من الفجوة الرقمية بين العالم العربي والعالم.' },
];
const RI = 0.050, RO = 0.226, KR = 0.0215, KC = 0.0165, KW = Math.sqrt(KR * KR - KC * KC), sA = Math.PI + Math.atan(KC / KW), sB = -Math.atan(KC / KW), CZ = 0.010, SEAT = TOP + 0.0016, A0 = 0.2;
const EMB = [['book', { 0: 0xffd98a }, 0.98], ['chip', {}, 1.05], ['campus', {}, 1.02], ['globe', { 0: 0x4aa8e0 }, 0.86], ['bank', { 0: 0xf0b43c }, 0.90]];

// One fifth of the ring, a knob on its far edge and the matching bay on the near one. o: how much smaller than its seat.
function piece(a0, a1, o = 0) {
  const rm = (RI + RO) / 2, pt = [], P2 = (a, x, y) => pt.push(new THREE.Vector2(Math.cos(a) * x - Math.sin(a) * y, Math.sin(a) * x + Math.cos(a) * y)), r0 = RI + o, r1 = RO - o, bay = KR + o, kn = KR - o, w = (q) => Math.sqrt(q * q - KC * KC);
  P2(a0, r0, o); P2(a0, rm - w(bay), o); for (let i = 1; i < 18; i++) { const th = sA + (sB - sA) * i / 18; P2(a0, rm + bay * Math.cos(th), KC + bay * Math.sin(th)); } P2(a0, rm + w(bay), o); P2(a0, r1, o);
  const e0 = Math.atan2(o, r1), n = 30; for (let i = 1; i < n; i++) { const a = a0 + e0 + (a1 - a0 - 2 * e0) * i / n; pt.push(new THREE.Vector2(Math.cos(a) * r1, Math.sin(a) * r1)); }
  P2(a1, r1, -o); P2(a1, rm + w(kn), -o); for (let i = 1; i < 18; i++) { const th = sB + (sA - sB) * i / 18; P2(a1, rm + kn * Math.cos(th), KC + kn * Math.sin(th)); } P2(a1, rm - w(kn), -o); P2(a1, r0, -o);
  const f0 = Math.atan2(o, r0); for (let i = 1; i < 14; i++) { const a = a1 - f0 - (a1 - a0 - 2 * f0) * i / 14; pt.push(new THREE.Vector2(Math.cos(a) * r0, Math.sin(a) * r0)); } return new THREE.Shape(pt);
}
const slabOf = (sh, d, b, m, y) => { const q = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 3 }).rotateX(-Math.PI / 2), m); q.position.y = y + b; return q; };

export default function build(ctx) {
  const S = scene(ctx, meta), g = S.g, T = timers(S), zone = zones(g), gold = brass(), ivory = wood(0xc79a62, { scale: 2.8 });
  lay(S, sunlight(1.05, 0.95, { turn: 0.4, tile: 0.9, k: 0.8 }), { delay: 0.2 }); lay(S, contact(0.86, 0.80, 0.62), { delay: 0.1 }); S.part(disc(0x3a3158, { sz: 0.92, z: 0.014 }), 0, { dur: 0.8, rise: 0.04 });

  // ---------------- the tray: five empty seats drawn in the colours they wait for
  const seat = picture(1200, 1200, (c, w) => { c.clearRect(0, 0, w, w); c.translate(w / 2, w / 2); c.scale(w / 0.50, -w / 0.50); PC.forEach((p, i) => { const L = piece(A0 + i / 5 * TAU, A0 + (i + 1) / 5 * TAU, 0.0035).getPoints(); c.beginPath(); L.forEach((q, k) => c[k ? 'lineTo' : 'moveTo'](q.x, q.y)); c.closePath(); c.fillStyle = 'rgba(16,10,34,.50)'; c.fill(); c.strokeStyle = '#' + new THREE.Color(p.c).lerp(new THREE.Color(0xffffff), 0.35).getHexString(); c.lineWidth = 0.0026; c.setLineDash([0.011, 0.007]); c.stroke(); }); });
  const base = new THREE.Group(), pic = mesh(new THREE.PlaneGeometry(0.50, 0.50).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: seat, transparent: true, depthWrite: false }), 0, 0.0012, 0), rim = hoop(RO + 0.0065, 0.0060, 0.0072, gold), well = hoop(RI - 0.0030, 0.0046, 0.0060, gold); rim.position.y = 0.0036; well.position.y = 0.0030; base.add(pic, on(rim), on(well)); base.position.set(0, TOP, CZ); S.part(base, 0.35, { rise: 0.01 });

  // ---------------- the pieces
  const L = PC.map((p, i) => {
    const a0 = A0 + i / 5 * TAU, a1 = a0 + TAU / 5, am = (a0 + a1) / 2, d = V(Math.cos(am), 0, -Math.sin(am)), h = new THREE.Group(), o = new THREE.Group(), sh = piece(a0, a1, 0.0016), top = enamel(p.c, { roughness: 0.22 }), gw = glow(p.c, 0.30, 0), em = new THREE.Group(), t = label(0.158, 0.060);
    o.add(on(slabOf(sh, 0.0076, 0.0014, ivory, 0)), on(slabOf(piece(a0, a1, 0.0008), 0.0008, 0.0006, gold, 0.0104)), on(slabOf(sh, 0.0050, 0.0022, top, 0.0124))); em.position.copy(d).multiplyScalar(0.140).setY(0.0218); em.position.z -= 0.012; o.add(em); gw.position.copy(d).multiplyScalar(0.14).setY(0.05); o.add(gw); h.add(o); h.position.set(0, SEAT, CZ); g.add(h); t.userData.say(p.n, '#' + new THREE.Color(p.c).getHexString()); g.add(t);
    const r = { i, p, d, h, o, em, gw, t, top, y: spring(120, 13, 1), out: spring(70, 13, 1), on: false, k: 0, hop: 0, ph: i * 1.3 }; ctx.tap(zone(0.150, 0.110, 0.130, V(d.x * 0.185, TOP + 0.055, CZ + d.z * 0.185)), () => press(r)); return r;
  });
  props('ac').then((M) => L.forEach((r) => { const [n, c, k] = EMB[r.i], q = prop(M, n, c, { k }); r.em.add(q); })).catch(() => {});
  const seams = L.map((r) => { const a = A0 + (r.i + 1) / 5 * TAU, l = lane(new THREE.LineCurve3(V(Math.cos(a) * RI, 0, -Math.sin(a) * RI), V(Math.cos(a) * RO, 0, -Math.sin(a) * RO)), 0xffdc8a, { groove: false, r: 0.0036, seg: 20 }); l.position.set(0, TOP + 0.0180, CZ); g.add(l); return { l, k: 0 }; }), ringL = lane(new THREE.CatmullRomCurve3(Array.from({ length: 48 }, (_, i) => V(Math.cos(i / 48 * TAU) * (RO + 0.0065), 0, Math.sin(i / 48 * TAU) * (RO + 0.0065))), true), 0xffdc8a, { groove: false, r: 0.0034 }); ringL.position.set(0, TOP + 0.0076, CZ); g.add(ringL);

  // ---------------- the star that rises when the gap is closed
  const star = new THREE.Group(), pts = new THREE.Shape(); for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, r = i % 2 ? 0.0310 : 0.0430; pts[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } pts.closePath(); const st = slabOf(pts, 0.0060, 0.0020, gold, 0), cup = lathe([[0, 0], [0.0230, 0], [0.0240, 0.0030], [0.0130, 0.0080], [0.0100, 0.0180], [0.0170, 0.0240], [0, 0.0240]], gold, 44), gem = jewel([[0, 0.0020], [0.0180, 0.0190], [0.0300, 0.0200], [0.0420, 0.0110]], 0xffb52e, { sides: 8 }), sg = glow(0xffd27a, 0.42, 0), hub = lathe([[0, 0], [RI - 0.007, 0], [RI - 0.006, 0.0030], [RI - 0.012, 0.0046], [0, 0.0046]], enamel(0x241c3e, { roughness: 0.3 }), 56); cup.position.y = 0.0090; gem.position.y = 0.0340; sg.position.y = 0.055; star.add(on(st), on(cup), gem, sg); star.position.set(0, TOP, CZ); g.add(star); star.scale.setScalar(0.0001); hub.position.set(0, TOP, CZ); S.part(on(hub), 0.5, { rise: 0.01 });

  let n = 0, fin = 0, up = 0, seen = null;
  function press(r) {
    if (S.now < 1.4) return; seen = r; if (!r.on) { r.on = true; n++; r.y.to = 0; r.out.to = 0; r.y.v = 6; ctx.sfx.whoosh?.(); T.at(0.42, () => { ctx.sfx.good?.(); S.burst(V(r.d.x * 0.15, TOP + 0.05, CZ + r.d.z * 0.15), r.p.c, 30, 0.5, 0.030); }); if (n === 5) T.at(1.5, () => { fin = 1; ctx.sfx.whoosh?.(); T.at(1.2, () => { S.burst(V(0, 0.14, CZ), 0xffd27a, 60, 0.7, 0.040); ctx.sfx.good?.(); ctx.ui.card({ tag: 'اكتملت الصورة', title: 'فجوة أقل', body: 'ربط الاستثمار الصناعي والتكنولوجي بخطط قابلة للتطبيق في البحث العلمي يقلل الفجوة الرقمية بين العالم العربي والعالم.', color: 0xd4ad55 }); ctx.ui.done(); }); }); } else { r.hop = 1; ctx.sfx.pop?.(); }
    ctx.ui.card({ tag: 'نحو إنتاج عربي للتقنية', title: r.p.n, body: r.p.body, color: r.p.c }); ctx.ui.hud(n < 5 ? `${['', 'قطعة', 'قطعتان', 'ثلاث قطع', 'أربع قطع'][n]} في مكانها` : 'اكتملت الصورة');
  }
  ctx.ui.hud('ركّب القطع لتسدّ الفجوة');

  S.loop((t, dt, e) => {
    T.run(t); up = THREE.MathUtils.damp(up, fin, 2.6, dt);
    L.forEach((r) => {
      const b = easeBack(clamp01((t - 0.7 - r.i * 0.13) / 0.7)) * e, h = Math.min(dt, 0.033); r.y.step(h); r.out.step(h); r.k = THREE.MathUtils.damp(r.k, r.on ? 1 : 0, 3, dt); r.hop = Math.max(0, r.hop - dt * 1.6); const u = r.y.x, q = r.out.x;
      r.h.position.set(r.d.x * 0.050 * q, SEAT + Math.max(0, 0.042 * u + (r.on ? 0 : 0.005 * Math.sin(t * 1.7 + r.ph))) + 0.10 * (1 - clamp01(b)), CZ + r.d.z * 0.044 * q); r.h.scale.setScalar(Math.max(0.0001, b)); r.h.rotation.set(-0.10 * r.d.z * u + 0.02 * Math.sin(t * 1.3 + r.ph) * u, 0.05 * Math.sin(t * 0.8 + r.ph) * u, 0.10 * r.d.x * u);
      r.em.rotation.y = (r.p === PC[3] ? t * 0.5 : 0.16 * Math.sin(t * 0.8 + r.ph)) + smooth(1 - r.hop) * TAU * (r.hop > 0 ? 1 : 0); r.em.position.y = 0.0218 + 0.022 * Math.sin(r.hop * Math.PI); r.top.emissive?.setHex(r.p.c); r.top.emissiveIntensity = 0.05 + 0.16 * r.k + 0.10 * up * (1 + Math.sin(t * 2.4 - r.i * 1.2)); r.gw.material.opacity = (0.10 + 0.06 * Math.sin(t * 2.2 + r.ph) + 0.12 * r.k) * b;
      setSpr(r.t, 0.158, easeBack(clamp01((t - 1.6 - r.i * 0.1) / 0.5)) * e); r.t.position.set(r.h.position.x + r.d.x * 0.150, r.h.position.y + 0.016, r.h.position.z + r.d.z * 0.140 + 0.052);
    });
    seams.forEach((s, i) => { s.k = THREE.MathUtils.damp(s.k, L[i].on && L[(i + 1) % 5].on ? 1 : 0, 2.2, dt); s.l.userData.set(s.k * (0.75 + 0.25 * Math.sin(t * 2.6 + i)), t); }); ringL.userData.set(up, t);
    const v = easeBack(clamp01(up * 1.15)); star.scale.setScalar(Math.max(0.0001, v)); star.position.y = TOP + 0.0048 + 0.012 * up + 0.003 * Math.sin(t * 1.7) * up; star.rotation.y = t * 0.6; gem.userData.glowTo(0.5 + 0.4 * Math.sin(t * 2)); sg.material.opacity = 0.5 * up * (0.85 + 0.15 * Math.sin(t * 2.2));
  });
  return { update: S.update };
}
