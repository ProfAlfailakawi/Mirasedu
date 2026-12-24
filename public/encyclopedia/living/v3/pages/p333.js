// p333: the printed laptop with the red play button. Six medals stand round it, each a reason for bringing video into the lesson; a touched
// one sends its light down a brass lane and plays its own clip on the screen.
import { THREE, scene, V, brass, enamel, glow, easeBack, clamp01, smooth, spring, contact, lay, sunlight, mesh, lathe, box, picture, many, setSpr, TAU } from '../lib/atelier.js?v=51';
import { hexagon, zones, timers, notebook, lane, plinth, on, label, TOP } from '../lib/table.js?v=51';
import { draw as ink, medallion } from '../lib/icons.js?v=51';

export const meta = { free: true, center: [0.42, 0.59], typeLabel: 'مخطط ينمو' };

const NODES = [
  { id: 'part', w: 'المشاركة', tag: 'يتميّز بـ', a: 30, c: 0xe0463a, g: 'chat', b: 'يتيح للطلبة إنشاء مقاطع الفيديو ومشاهدتها وإبداء آرائهم وتعليقاتهم والتواصل حول الملفات المعروضة.' },
  { id: 'pers', w: 'التخصيص', tag: 'يتميّز بـ', a: 90, c: 0xf2a02f, g: 'user', b: 'يتميز بالطابع الشخصي؛ إذ يختار كل متعلّم ما يشاهده وما ينتجه.' },
  { id: 'prod', w: 'الإنتاجية', tag: 'يتميّز بـ', a: 150, c: 0x8ac43a, g: 'gear', b: 'من خصائصه الإنتاجية، وله دور فاعل في تنمية مهارات الطلاب الرقمية.' },
  { id: 'skills', w: 'مهارات وتفكير ناقد', tag: 'تنمّي', a: 210, c: 0x2fa8c0, g: 'star', b: 'تحمّل المسؤولية والاحتكاك بالآخرين ومشاركتهم الخبرات، ومهارة التفكير الناقد وحل المشكلات.' },
  { id: 'clar', w: 'توضيح المحتوى', tag: 'تُثبت الدراسات', a: 270, c: 0x3a6fd0, g: 'lens', b: 'أثبتت الدراسات أن لمقاطع الفيديو جدوى كبيرة في توضيح المحتوى الدراسي واستحضار المعلومات.' },
  { id: 'att', w: 'الانتباه والاهتمام', tag: 'تُثبت الدراسات', a: 330, c: 0x8e5bd0, g: 'eye', b: 'تحافظ مقاطع الفيديو على انتباه الطلاب وتولّد لديهم الاهتمام بالموضوع.' },
];
const AT = [[0.226, -0.084], [0.213, 0.106], [0.071, 0.150], [-0.071, 0.150], [-0.213, 0.106], [-0.226, -0.084]], RED = 0xe0301e, ICON = { chat: 'chat', user: 'user', gear: 'gear', star: 'star', lens: 'lens', eye: 'eye' }, hx = (c) => '#' + new THREE.Color(c).getHexString();

export default function build(ctx) {
  const S = scene(ctx, meta), g = S.g, T = timers(S), zone = zones(g), gold = brass();
  lay(S, sunlight(1.05, 0.95, { turn: 0.4, tile: 0.9, k: 0.8 }), { delay: 0.2 }); lay(S, contact(0.86, 0.76, 0.62), { delay: 0.1 }); S.part(hexagon(0.318, 0x3f86d6, 0x232a3c, { sz: 0.96, z: 0.020 }), 0, { dur: 0.8, rise: 0.04 });

  // ---------------- the notebook that plays
  const clip = (n) => (c, w, h) => { const col = new THREE.Color(n ? n.c : RED), q = c.createLinearGradient(0, 0, w * 0.4, h); q.addColorStop(0, hx(col.clone().lerp(new THREE.Color(0xffffff), 0.14))); q.addColorStop(1, hx(col.clone().multiplyScalar(0.58))); c.fillStyle = q; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(255,255,255,.09)'; [0.24, 0.36, 0.50].forEach((r) => { c.beginPath(); c.arc(w / 2, h * 0.45, w * r, 0, TAU); c.fill(); }); if (n) { const o = document.createElement('canvas'); o.width = o.height = 256; ink(o.getContext('2d'), ICON[n.g], '#fff'); c.drawImage(o, w / 2 - h * 0.31, h * 0.45 - h * 0.31, h * 0.62, h * 0.62); } c.fillStyle = 'rgba(0,0,0,.34)'; c.fillRect(0, h * 0.86, w, h * 0.14); c.fillStyle = 'rgba(255,255,255,.45)'; c.beginPath(); c.roundRect(w * 0.12, h * 0.915, w * 0.83, h * 0.030, 8); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(w * 0.045, h * 0.885); c.lineTo(w * 0.085, h * 0.930); c.lineTo(w * 0.045, h * 0.975); c.closePath(); c.fill(); };
  const nb = notebook(0.262, 0.160, picture(960, 560, clip(null)), { k: 0.80 }), U = nb.userData, lid = spring(48, 6.5, 1.5); lid.to = -0.24; nb.position.set(0, TOP, -0.062); S.part(nb, 0.35, { rise: 0.06 }); const line = mesh(new THREE.PlaneGeometry(1, 0.0036).translate(0.5, 0, 0), new THREE.MeshBasicMaterial({ color: 0xff3a2a, toneMapped: false }), -U.sw / 2 + U.sw * 0.12, U.mid - U.sh / 2 + U.sh * 0.070, 0.0042); U.lid.add(line);
  const pb = new THREE.Group(), pr = box(0.0860, 0.0600, 0.0150, 0.0074, enamel(RED, { roughness: 0.16 })), pg = box(0.0890, 0.0630, 0.0070, 0.0034, gold), ts = new THREE.Shape(); ts.moveTo(-0.0110, -0.0150); ts.lineTo(-0.0110, 0.0150); ts.lineTo(0.0160, 0); ts.closePath(); const tr = new THREE.Mesh(new THREE.ExtrudeGeometry(ts, { depth: 0.0030, bevelEnabled: true, bevelSize: 0.0022, bevelThickness: 0.0016, bevelSegments: 3 }), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.2, clearcoat: 1, emissive: 0xffffff, emissiveIntensity: 0.35 })), pw = glow(0xff6a55, 0.30, 0); tr.position.z = 0.0072; pw.position.z = -0.012; pb.add(on(pr), on(pg), on(tr), pw); g.add(pb); const beat = spring(120, 9);

  // ---------------- six medals on their plinths, and the lanes that feed the screen
  const nodes = NODES.map((n, i) => { const [x, z] = AT[i], o = plinth(n.c, 0.0400, 0.0180), h = new THREE.Group(), m = medallion(ICON[n.g], n.c, 0.0310), t = label(0.140, n.w.length > 11 ? 0.058 : 0.044), a = V(x * 0.86, TOP + 0.0016, z - Math.sign(z) * 0.034), b = V(x * 0.44, TOP + 0.0016, i === 0 || i === 5 ? z + 0.004 : 0.046), l = lane(new THREE.CatmullRomCurve3([a, a.clone().lerp(b, 0.5).add(V(x * 0.05, 0, 0.004)), b]), n.c, { r: 0.0022 }); o.position.set(x, TOP, z); S.part(o, 0.75 + i * 0.09, { rise: 0.05 }); S.part(l, 0.9 + i * 0.07, { rise: 0 }); h.add(m); h.position.y = o.userData.top; o.add(h); t.userData.say(n.w, hx(n.c)); t.position.set(x, TOP + 0.004, z + 0.056); g.add(t); const r = { i, n, x, z, o, h, m, t, l, hop: 0, seen: false, k: 0, sel: 0 }; ctx.tap(zone(0.126, 0.100, 0.104, V(x, TOP + 0.044, z + 0.014)), () => press(r)); return r; });

  let cur = null, cnt = 0, play = 0;
  function press(r) { if (S.now < 1.7) return; ctx.sfx.pop?.(); cur = r; r.hop = 1; play = 0; T.at(0.45, () => { if (cur === r) { U.map.userData.redraw(clip(r.n)); beat.v = 9; ctx.sfx.click?.(); } }); S.burst(V(r.x, TOP + 0.07, r.z), r.n.c, 24, 0.40, 0.028); ctx.ui.card({ tag: r.n.tag, title: r.n.w, body: r.n.b, color: r.n.c }); if (!r.seen) { r.seen = true; cnt++; if (cnt === NODES.length) T.at(1.5, () => { ctx.sfx.good?.(); S.burst(V(0, 0.22, -0.02), 0xffd27a, 54, 0.62, 0.036); ctx.ui.done(); }); } }
  ctx.tap(zone(0.170, 0.150, 0.100, V(0, TOP + 0.075, -0.060)), () => { if (S.now < 1.7) return; ctx.sfx.pop?.(); beat.v = 12; cur = null; play = 0; U.map.userData.redraw(clip(null)); S.burst(V(0, TOP + 0.10, 0.0), RED, 24, 0.42, 0.028); ctx.ui.card({ tag: 'ويب ٢٫٠', title: 'اليوتيوب أداة تعليم', body: 'من أقوى تطبيقات الويب ٢٫٠، وقد أثبت فعاليته في التعليم حتى غدا الأكثر استخداماً في الفصول من وسائل الإعلام الاجتماعية الأخرى.', color: 0xe0463a }); });
  ctx.ui.hud('المس الصور المصغّرة حول الزر');

  S.loop((t, dt, e) => {
    T.run(t); const h = Math.min(dt, 0.033); if (t > 0.75) lid.step(h); U.lid.rotation.x = Math.min(1.5, lid.x); beat.step(h); play = Math.min(1, play + dt / 7); line.scale.x = Math.max(0.0001, U.sw * 0.83 * play); U.m.emissiveIntensity = (0.80 + 0.04 * Math.sin(t * 2)) * clamp01((t - 1.0) * 1.6);
    const k = easeBack(clamp01((t - 1.3) / 0.6)) * e, w = cur ? 0.62 : 1; pb.scale.setScalar(Math.max(0.0001, k * (THREE.MathUtils.damp(pb.userData.w ?? 1, w, 5, dt)) * (1 + 0.12 * beat.x))); pb.userData.w = THREE.MathUtils.damp(pb.userData.w ?? 1, w, 5, dt); pb.position.set(0, TOP + 0.056 + 0.005 * Math.sin(t * 1.7), 0.012); pb.rotation.set(-0.42, 0.34 * Math.sin(t * 0.9), 0); pw.material.opacity = (0.26 + 0.14 * Math.sin(t * 2.6) + 0.25 * Math.abs(beat.x)) * k;
    nodes.forEach((r) => { r.hop = Math.max(0, r.hop - dt * 1.3); r.k = THREE.MathUtils.damp(r.k, r.seen ? 1 : 0, 3, dt); r.sel = THREE.MathUtils.damp(r.sel, cur === r ? 1 : 0, 5, dt); const u = Math.sin(r.hop * Math.PI); r.h.position.y = r.o.userData.top + 0.020 * u + 0.004 * r.sel; r.m.userData.spin.rotation.y = 0.22 * Math.sin(t * 0.8 + r.i * 1.5) + (r.hop > 0 ? smooth(1 - r.hop) * TAU : 0); r.m.rotation.x = -0.24; r.m.userData.face.material.emissiveIntensity = 0.06 + 0.20 * r.k + 0.18 * r.sel; r.m.userData.glow.material.opacity = ((r.seen ? 0.10 : 0.16 + 0.11 * Math.sin(t * 2.4 - r.i)) * clamp01((t - 1.7) * 2) + 0.24 * r.sel + 0.2 * u) * e; r.o.userData.glow.material.opacity = 0.16 * r.k * e; r.l.userData.set(Math.max(0.35 * r.k, r.sel) * e, t); setSpr(r.t, 0.140, easeBack(clamp01((t - 1.4 - r.i * 0.08) / 0.5)) * e); });
  });
  return { update: S.update };
}
