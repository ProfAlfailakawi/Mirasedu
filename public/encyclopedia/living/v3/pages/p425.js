// The digital divide as a jeweller's balance: brass and walnut, green glass against amber.
// Mobile broadband subscriptions per 100 people, from the chart printed on the page (ITU, 2012).
import { THREE, scene, V, mesh, lathe, cyl, box, wood, brass, gemCube, RoundedBox, chain, screw, plaque, spring, picture, font, shadowed, sunlight, contact, caustics, lay, setSpr, stag, easeBack, ease, clamp01, smooth, glow, toAr, P, TAU } from '../lib/atelier.js?v=51';
import { printFrame } from '../../pencil.js?v=51';

export const meta = { free: true, center: [0.5, 0.72], typeLabel: 'الميزان' };
const GCC = [['الكويت', 63.5], ['الإمارات', 58.4], ['السعودية', 57.8]];
const OTHERS = [['ليبيا', 42.7], ['المغرب', 10.0], ['مصر', 6.4], ['الأردن', 2.4], ['سوريا', 1.3], ['الجزائر', 0.0]];
const FACTORS = [
  { n: 'الدعم الحكومي', w: 15, d: 'ليبيا بلغت ٤٢٫٧ اشتراكاً لكل ١٠٠ شخص بفضل الدعم الحكومي، فاقتربت من دول الخليج.', libya: true },
  { n: 'البنية التحتية', w: 13, d: 'يعود التفاوت بين البلدان العربية إلى توافر البنى التحتية الاتصالية واستخدام الإنترنت.' },
  { n: 'كسر الاحتكار', w: 12, d: 'تُعزى التكلفة العالية لخدمات الاتصالات في البلدان العربية في المقام الأول إلى الاحتكارات.' },
  { n: 'المحتوى العربي', w: 10, d: 'اللغة العربية لا تتجاوز ١٪ من محتوى الإنترنت، مقابل ٦٨٫٨٪ للإنجليزية.' },
  { n: 'سياسات التنمية المعلوماتية', w: 10, d: 'من أسباب الفجوة عجز بعض القيادات في البلدان النامية عن وضع سياسات للتنمية المعلوماتية.' },
];
const avg = (a) => a.reduce((s, [, v]) => s + v, 0) / a.length;
const num = (v) => toAr(v.toFixed(1)).replace('.', '٫');
const ARM = 0.232, TOP = 0.348, DROP = 0.168;

export default function build(ctx) {
  const S = scene(ctx, meta), g = S.g, B = brass(), Bd = brass(0xb98738, { roughness: 0.34 }), W = wood(0x7d3f22, { scale: 3.2, coat: 0.8 });
  lay(S, sunlight(1.25, 1.0, { turn: 0.5, tile: 1.0 }), { delay: 0.1, x: -0.04 });
  lay(S, contact(0.52, 0.27, 0.62), { delay: 0.5 });

  // the walnut base with brass feet, a foot plate and levelling screws
  const base = new THREE.Group();
  base.add(mesh(RoundedBox(0.42, 0.03, 0.18, 0.008), W, 0, 0.031, 0), mesh(RoundedBox(0.4, 0.008, 0.162, 0.004), W, 0, 0.049, 0));
  for (const x of [-0.18, 0.18]) for (const z of [-0.065, 0.065]) { const f = lathe([[0, 0], [0.017, 0], [0.019, 0.004], [0.016, 0.009], [0.011, 0.012], [0.011, 0.017], [0, 0.017]], B, 28); f.position.set(x, 0, z); base.add(f); }
  const plate = mesh(RoundedBox(0.17, 0.007, 0.034, 0.003), Bd, 0, 0.0565, 0); base.add(plate);
  for (const [x, z, r] of [[-0.155, 0.05, 0.015], [0.155, 0.05, 0.015], [-0.07, 0, 0.0085], [0.07, 0, 0.0085]]) { const s = screw(r, r * 1.35, B); s.position.set(x, Math.abs(x) < 0.1 ? 0.0595 : 0.053, z); base.add(s); }
  g.add(shadowed(base)); S.part(base, 0.15, { rise: 0.03 });

  // the fluted column, the finial and the dial
  const col = new THREE.Group(); col.position.y = 0.053;
  col.add(lathe([[0, 0], [0.05, 0], [0.052, 0.004], [0.046, 0.009], [0.034, 0.012], [0.031, 0.02], [0.022, 0.024], [0.02, 0.034], [0.0245, 0.038], [0.0245, 0.043], [0.017, 0.047], [0.0155, 0.05]], B));
  const sh = new THREE.Shape(), nf = 14; for (let i = 0; i <= nf * 8; i++) { const a = i / (nf * 8) * TAU, r = 0.0148 - 0.0021 * Math.pow(Math.abs(Math.sin(a * nf / 2)), 0.6); i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const flute = mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.176, bevelEnabled: false }), B, 0, 0.048, 0); flute.rotation.x = -Math.PI / 2; col.add(flute);
  const cap = lathe([[0.0155, 0], [0.018, 0.003], [0.0245, 0.007], [0.0245, 0.013], [0.0185, 0.017], [0.0165, 0.026], [0.0165, 0.06], [0.02, 0.064], [0.02, 0.071], [0.013, 0.076], [0.007, 0.082], [0.0062, 0.092], [0.0115, 0.099], [0.0125, 0.106], [0.0085, 0.114], [0, 0.117]], B); cap.position.y = 0.222; col.add(cap);
  g.add(shadowed(col)); S.part(col, 0.55, { rise: 0.02 });
  const dialT = picture(512, 280, (x, w, h) => { x.fillStyle = '#f1dfb4'; x.fillRect(0, 0, w, h); x.translate(w / 2, 14); x.strokeStyle = '#4a3310'; x.fillStyle = '#4a3310'; x.lineWidth = 4; x.beginPath(); x.arc(0, 0, 212, 0.18, Math.PI - 0.18); x.stroke();
    for (let i = -10; i <= 10; i++) { const a = Math.PI / 2 + i * 0.118, l = i % 5 ? 20 : 40; x.lineWidth = i % 5 ? 3 : 6; x.beginPath(); x.moveTo(Math.cos(a) * 210, Math.sin(a) * 210); x.lineTo(Math.cos(a) * (210 - l), Math.sin(a) * (210 - l)); x.stroke(); } x.fillStyle = '#a02c1e'; x.beginPath(); x.arc(0, 226, 7, 0, TAU); x.fill(); });
  const half = new THREE.Shape(); half.absarc(0, 0, 0.058, Math.PI, TAU, false); half.lineTo(-0.058, 0);
  const dg = new THREE.ExtrudeGeometry(half, { depth: 0.003, bevelEnabled: true, bevelThickness: 0.0012, bevelSize: 0.0012, bevelSegments: 2, curveSegments: 40 }); const uv = dg.attributes.uv, dp = dg.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, dp.getX(i) / 0.12 + 0.5, 1 + dp.getY(i) / 0.0655);
  const dial = new THREE.Group(); dial.position.set(0, TOP - 0.036, 0.0245); dial.add(mesh(dg, [new THREE.MeshStandardMaterial({ map: dialT, roughness: 0.35, metalness: 0.35 }), B])); g.add(shadowed(dial)); S.part(dial, 1.0, { rise: 0 });
  const needle = mesh(new THREE.ConeGeometry(0.0022, 0.05, 8).rotateX(Math.PI).translate(0, -0.027, 0), new THREE.MeshStandardMaterial({ color: 0x8e2318, roughness: 0.35, metalness: 0.3 }), 0, 0, 0.0055); needle.castShadow = true; dial.add(needle, mesh(new THREE.SphereGeometry(0.0048, 16, 12), B, 0, 0, 0.005));

  // the beam: two tapering arms with an engraved scale
  const beam = new THREE.Group(); beam.position.set(0, TOP, 0); g.add(beam);
  const bs = new THREE.Shape(); bs.moveTo(-ARM - 0.006, -0.0065); bs.quadraticCurveTo(-0.1, -0.0085, -0.03, -0.0135); bs.quadraticCurveTo(0, -0.019, 0.03, -0.0135); bs.quadraticCurveTo(0.1, -0.0085, ARM + 0.006, -0.0065); bs.absarc(ARM + 0.006, 0, 0.0065, -Math.PI / 2, Math.PI / 2); bs.quadraticCurveTo(0.1, 0.0085, 0.03, 0.0135); bs.quadraticCurveTo(0, 0.019, -0.03, 0.0135); bs.quadraticCurveTo(-0.1, 0.0085, -ARM - 0.006, 0.0065); bs.absarc(-ARM - 0.006, 0, 0.0065, Math.PI / 2, Math.PI * 1.5);
  const beamM = mesh(new THREE.ExtrudeGeometry(bs, { depth: 0.007, bevelEnabled: true, bevelThickness: 0.0016, bevelSize: 0.0016, bevelSegments: 3, curveSegments: 14 }), B, 0, 0, 0.0085);
  const scaleT = picture(1024, 44, (x, w, h) => { x.fillStyle = '#3d2809'; for (let i = 0; i <= 60; i++) { const l = i % 10 ? (i % 5 ? 12 : 18) : 27; x.fillRect(8 + i * (w - 16) / 60, 4, i % 10 ? 2.4 : 4, l); } });
  const eng = mesh(new THREE.PlaneGeometry(0.4, 0.0105), new THREE.MeshBasicMaterial({ map: scaleT, transparent: true, depthWrite: false, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -2 }), 0, -0.0002, 0.0174);
  const hub = cyl(0.0155, 0.0155, 0.036, B, 40); hub.rotation.x = Math.PI / 2; hub.position.z = 0.006; const hub2 = cyl(0.0085, 0.0085, 0.05, Bd, 32); hub2.rotation.x = Math.PI / 2; hub2.position.z = 0.006;
  beam.add(shadowed(beamM), eng, shadowed(hub), shadowed(hub2)); S.part(beam, 0.95, { rise: 0.05 });

  const pans = [-1, 1].map((k) => {
    const pin = cyl(0.0095, 0.0095, 0.022, B, 28); pin.rotation.x = Math.PI / 2; pin.position.set(k * ARM, 0, 0.012); beam.add(shadowed(pin));
    const hang = new THREE.Group(); hang.position.set(k * ARM, 0, 0.012); beam.add(hang);
    const ring = mesh(new THREE.TorusGeometry(0.0085, 0.0014, 8, 24), B, 0, -0.0145, 0); hang.add(ring, mesh(new THREE.SphereGeometry(0.0045, 16, 12), B, 0, -0.0255, 0));
    for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + Math.PI / 6; hang.add(chain(V(0, -0.027, 0), V(Math.cos(a) * 0.0735, -DROP + 0.0125, Math.sin(a) * 0.0735), B)); }
    const dish = lathe([[0, 0.0005], [0.04, 0.0015], [0.062, 0.006], [0.0745, 0.0135], [0.078, 0.0145], [0.0785, 0.0125], [0.066, 0.0035], [0.042, -0.0025], [0.012, -0.004], [0, -0.004]], brass(0xd9a748, { side: THREE.DoubleSide }), 72); dish.position.y = -DROP; hang.add(shadowed(dish));
    const stack = new THREE.Group(); stack.position.y = -DROP + 0.0025; hang.add(stack);
    return { k, hang, stack, sway: spring(26, 2.4) };
  });
  const [left, right] = pans;

  // the weights: amber glass for the Gulf, green glass for the others, blue for what the reader adds
  const cube = (s, h, color, x, y, z, turn) => { const q = gemCube(s, h, color); q.position.set(x, y + h / 2, z); q.rotation.y = turn; return q; };
  const amber = GCC.map(([, v], i) => { const a = i / 3 * TAU + 0.5, q = cube(0.036, 0.036 * v / 58, 0xf08a00, Math.cos(a) * 0.0265, 0, Math.sin(a) * 0.0265, 0.3 + i); right.stack.add(q); return q; });
  { const q = cube(0.033, 0.033, 0xf79a08, 0, 0.0385, 0, 0.6); right.stack.add(q); amber.push(q); }
  const green = OTHERS.map(([, v], i) => { const h = Math.max(0.0035, 0.05 * v / 58), a = i / 6 * TAU + 0.3, q = cube(i ? 0.021 : 0.031, h, 0x2f9e4c, i ? Math.cos(a) * 0.047 : -0.004, 0, i ? Math.sin(a) * 0.042 : 0, i * 0.7); left.stack.add(q); return q; });
  [...amber, ...green].forEach((q, i) => { S.part(q, 1.7 + i * 0.09, { rise: 0.09, dur: 0.6 }); });
  const cA = lay(S, caustics(0.3, 0.24, 0xffa62b, { tile: 2 }), { x: ARM + 0.05, z: 0.07, delay: 2.2, k: 0.9 }), cG = lay(S, caustics(0.26, 0.2, 0x46d07a, { tile: 2 }), { x: -ARM + 0.05, z: 0.05, delay: 2.4, k: 0.55 });

  const tagR = plaque('دول الخليج', 0.165, { sub: num(avg(GCC)) }), tagL = plaque('دول عربية أخرى', 0.165, { sub: num(avg(OTHERS)) }); g.add(tagR, tagL);
  const libya = printFrame(0.57, 0.452, 0.46, 0.032, '#e7b43a'); g.parent.add(libya); let libyaAt = -1;

  const added = [], drops = [], tilt = spring(17, 2.5), full = avg(GCC); let weight = avg(OTHERS), now = 0, shown = weight, doneAt = -1, armed = false;
  const LAYOUT = [[-0.02, 0.0, 0.026], [0.02, 0.0, 0.026], [0.0, 0.0, -0.036], [-0.012, 0.031, 0.008], [0.014, 0.031, -0.01]];
  function add(f) {
    if (added.includes(f)) return; const i = added.push(f) - 1; ctx.sfx.pop?.();
    const [x, y, z] = LAYOUT[i], q = cube(0.03, 0.03, 0x1f9be8, x, y + (i > 2 ? 0 : 0.004), z, 0.4 + i * 0.9), tail = glow(0x6fd0ff, 0.12, 0); q.add(tail); left.stack.add(q); q.visible = false;
    drops.push({ q, tail, y: q.position.y, at: now + 0.05, hit: false, f });
    ctx.ui.card({ tag: `عامل لسدّ الفجوة · +${toAr(f.w)}`, title: f.n, body: f.d, color: 0x1f9be8 }); if (f.libya) libyaAt = now; offer();
  }
  function land(d) {
    d.hit = true; weight = Math.min(full, weight + d.f.w); left.sway.v += 1.4; tilt.v += 0.35; ctx.sfx.click?.();
    const p = g.worldToLocal(d.q.getWorldPosition(V())); S.burst(p, 0x7fd4ff, 18, 0.32, 0.026);
    if (weight >= full - 2.6 && doneAt < 0) { doneAt = now; weight = full; ctx.ui.choices([]); setTimeout(() => { S.burst(V(0, TOP + 0.05, 0), 0xffd27a, 60, 0.6, 0.04); S.burst(V(-ARM, TOP - 0.1, 0), 0x7fd4ff, 24, 0.4, 0.03); S.burst(V(ARM, TOP - 0.1, 0), 0xffb648, 24, 0.4, 0.03); ctx.sfx.good?.();
      ctx.ui.card({ tag: 'توازن الميزان', title: 'سددتَ الفجوة الرقمية', body: `لا يسدّ الفجوة عاملٌ واحد؛ اجتمعت ${toAr(added.length)} عوامل (${added.map((x) => x.n).join('، ')}) حتى تعادلت الكفّتان.`, color: 0xd4ad55 }); ctx.ui.done(); }, 1500); }
  }
  function offer() { ctx.ui.choices(FACTORS.filter((f) => !added.includes(f)).map((f) => ({ label: `+ ${f.n}`, onPick: () => add(f) }))); }
  offer(); ctx.ui.hud('أضف عوامل سدّ الفجوة حتى تتعادل الكفّتان');
  ctx.tap(right.hang, () => { ctx.sfx.pop?.(); right.sway.v += 1.6; ctx.ui.card({ tag: 'دول الخليج', title: `المتوسط ${num(avg(GCC))} لكل ١٠٠ شخص`, body: 'الكويت ٦٣٫٥ والإمارات ٥٨٫٤ والسعودية ٥٧٫٨ اشتراكاً في الإنترنت المتحرك.', color: 0xf0930c }); });
  ctx.tap(left.hang, () => { ctx.sfx.pop?.(); left.sway.v -= 1.6; ctx.ui.card({ tag: 'دول عربية أخرى', title: `المتوسط ${num(avg(OTHERS))} لكل ١٠٠ شخص`, body: 'ليبيا ٤٢٫٧ والمغرب ١٠٫٠ ومصر ٦٫٤ والأردن ٢٫٤ وسوريا ١٫٣ والجزائر ٠٫٠.', color: 0x3fae5a }); });

  const wp = V();
  S.loop((t, dt, e) => {
    now = t; if (!armed && t > 2.1) { armed = true; tilt.v = 0.9; }
    tilt.to = armed ? clamp01((full - weight) / 50) * 0.3 : 0; const a = tilt.step(dt); beam.rotation.z = -a; needle.rotation.z = -a * 1.5;
    for (const p of pans) { p.sway.to = 0; p.hang.rotation.z = a + p.sway.step(dt) * 0.09; p.hang.rotation.x = p.sway.x * 0.05; }
    for (const d of drops) { const k = clamp01((t - d.at) / 0.62); d.q.visible = k > 0; const f = k * k; d.q.position.y = d.y + 0.34 * (1 - f); d.q.rotation.x = (1 - f) * 2.2; d.q.scale.setScalar(0.4 + 0.6 * ease(k * 1.6)); d.tail.material.opacity = d.hit ? Math.max(0, 0.9 - (t - d.at - 0.62) * 1.6) : k * 0.9; d.q.userData.glowTo(d.hit ? Math.max(0.05, 0.8 - (t - d.at - 0.62)) : 0.5); if (k >= 1 && !d.hit) land(d); }
    if (Math.abs(shown - weight) > 0.04) { shown += (weight - shown) * Math.min(1, dt * 5); if (Math.abs(shown - weight) <= 0.04) shown = weight; tagL.userData.say('دول عربية أخرى', num(shown)); }
    const tk = stag(t, 1.9, 0.6, easeBack) * e;
    for (const [p, tag] of [[left, tagL], [right, tagR]]) { p.hang.getWorldPosition(wp); g.worldToLocal(wp); tag.position.set(wp.x, wp.y + 0.056, wp.z + 0.02); setSpr(tag, 0.165, tk); }
    const win = doneAt < 0 ? 0 : smooth((t - doneAt - 1.2) / 1.2); cG.k = 0.55 + win * 0.45 + 0.08 * added.length; amber.forEach((q) => q.userData.glowTo(0.2 * win)); green.forEach((q) => q.userData.glowTo(0.2 * win));
    libya.material.opacity = libyaAt >= 0 ? Math.max(0, 1 - (t - libyaAt) / 4) * e : 0;
  });
  return { update: S.update };
}
