// p282: the printed laptop whose screen is a bookshelf. Six books stand in the light of the screen; a touched one slides out, grows its
// full thickness, turns its cover to the reader and tells one advantage of the electronic book.
import { THREE, scene, V, brass, enamel, glow, easeBack, clamp01, smooth, spring, contact, lay, sunlight, mesh, lathe, box, picture, many, setSpr, TAU } from '../lib/atelier.js?v=53';
import { hexagon, zones, timers, notebook, lit, on, para, TOP } from '../lib/table.js?v=53';
import { draw as ink } from '../lib/icons.js?v=53';

export const meta = { free: true, center: [0.62, 0.74], typeLabel: 'رفّ تفاعلي' };

const BOOKS = [
  { k: 'clock', c: 0x2a6fd0, t: 'في أي وقت ومكان', n: 'يستخدمه الطالب متى شاء، فلا يعيقه زمان أو مكان.' },
  { k: 'screen', c: 0xef8f2a, t: 'بلا قاعات مخصصة', n: 'لا يحتاج إلى قاعات دراسية، ويمكن قراءة نصوصه بأجهزة كمبيوترية مختلفة.' },
  { k: 'loop', c: 0x1f3f7a, t: 'استخدام متكرر', n: 'يعود إليه الطالب عدة مرات وباستمرار، فتزيد مشاركته الإيجابية ويكتسب الخبرة.' },
  { k: 'pencil', c: 0x2fb3b8, t: 'تفاعل مع المقرر', n: 'يكتب الملحوظات ويظلّل الأجزاء ويضيف الرسومات، ويشارك في إعداد المادة العلمية.' },
  { k: 'spark', c: 0xf08a30, t: 'حداثة المعلومات', n: 'يتيح معلومات أكثر حداثة مما يقدّمه الكتاب التقليدي.' },
  { k: 'check', c: 0xe0452c, t: 'تقييم إلكتروني', n: 'يتم التقييم بالاتصال المباشر بين الطلاب والمادة، بحلقة أو رابط بموقع المؤلف.' },
];

const BW = 0.0370, BH = 0.1180, BD = 0.0860, hx = (c) => '#' + new THREE.Color(c).getHexString(), sign = (c, k, x, y, s, col) => { const o = document.createElement('canvas'); o.width = o.height = 256; ink(o.getContext('2d'), k, col); c.drawImage(o, x - s / 2, y - s / 2, s, s); };

export default function build(ctx) {
  const S = scene(ctx, meta), g = S.g, T = timers(S), gold = brass(), pages = new THREE.MeshStandardMaterial({ color: 0xfbf3df, roughness: 0.85 });
  lay(S, sunlight(1.05, 0.95, { turn: 0.4, tile: 0.9, k: 0.8 }), { delay: 0.2 }); lay(S, contact(0.86, 0.76, 0.62), { delay: 0.1 }); S.part(hexagon(0.318, 0x3f86d6, 0x173a72, { sz: 0.94, z: 0.014 }), 0, { dur: 0.8, rise: 0.04 });

  // ---------------- the notebook; its screen is a lit niche with one long shelf
  const niche = picture(1200, 720, (c, w, h) => { const q = c.createRadialGradient(w / 2, h * 0.62, 40, w / 2, h * 0.55, w * 0.62); q.addColorStop(0, '#fff2c9'); q.addColorStop(0.34, '#8fc6f2'); q.addColorStop(1, '#1d4c94'); c.fillStyle = q; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(255,255,255,.13)'; for (let i = 0; i < 7; i++) { c.beginPath(); c.moveTo(w / 2, h * 0.7); c.arc(w / 2, h * 0.7, w, Math.PI * (1.08 + i * 0.125), Math.PI * (1.13 + i * 0.125)); c.closePath(); c.fill(); } const s = c.createLinearGradient(0, h * 0.86, 0, h); s.addColorStop(0, '#b77742'); s.addColorStop(0.12, '#8a5430'); s.addColorStop(1, '#5c341b'); c.fillStyle = s; c.fillRect(0, h * 0.87, w, h * 0.13); c.fillStyle = '#f0c877'; c.fillRect(0, h * 0.865, w, 9); });
  const nb = notebook(0.344, 0.196, niche, { k: 0.78 }), U = nb.userData, lid = spring(46, 6.5, 1.50); lid.to = -0.26; nb.position.set(0, TOP, 0.024); S.part(nb, 0.35, { rise: 0.06 }); const shine = glow(0x9fd4ff, 0.62, 0); shine.position.set(0, U.mid, 0.02); shine.renderOrder = 1; U.lid.add(shine);

  // ---------------- the books
  const cover = (b) => picture(516, 708, (c, w, h) => { const q = c.createLinearGradient(0, 0, w, h); q.addColorStop(0, hx(new THREE.Color(b.c).lerp(new THREE.Color(0xffffff), 0.16))); q.addColorStop(1, hx(new THREE.Color(b.c).multiplyScalar(0.72))); c.fillStyle = q; c.fillRect(0, 0, w, h); c.strokeStyle = '#f3d58c'; c.lineWidth = 7; c.beginPath(); c.roundRect(30, 30, w - 60, h - 60, 24); c.stroke(); c.lineWidth = 3; c.beginPath(); c.roundRect(44, 44, w - 88, h - 88, 16); c.stroke(); c.fillStyle = 'rgba(255,255,255,.15)'; c.beginPath(); c.arc(w / 2, h * 0.36, 138, 0, TAU); c.fill(); sign(c, b.k, w / 2, h * 0.36, 236, '#fff6d8'); para(c, b.t, w / 2, h * 0.745, w - 116, h * 0.30, 96, { color: '#fff', gap: 1.16 }); });
  const spine = (b) => picture(170, 540, (c, w, h) => { const q = c.createLinearGradient(0, 0, w, 0), k = new THREE.Color(b.c); q.addColorStop(0, hx(k.clone().multiplyScalar(0.66))); q.addColorStop(0.45, hx(k.clone().lerp(new THREE.Color(0xffffff), 0.18))); q.addColorStop(1, hx(k.clone().multiplyScalar(0.66))); c.fillStyle = q; c.fillRect(0, 0, w, h); c.fillStyle = '#f3d58c'; [44, 58, h - 64, h - 50].forEach((y) => c.fillRect(0, y, w, 7)); sign(c, b.k, w / 2, h * 0.30, 138, '#fff6d8'); c.fillStyle = 'rgba(255,246,216,.88)'; [0, 1, 2].forEach((i) => { c.beginPath(); c.roundRect(w / 2 - 34 + i * 4, h * 0.54 + i * 34, 68 - i * 8, 13, 6); c.fill(); }); });
  const books = BOOKS.map((b, i) => {
    const o = new THREE.Group(), en = enamel(b.c, { roughness: 0.34 }), cv = lit(cover(b), 0.62), sp = new THREE.MeshPhysicalMaterial({ map: spine(b), roughness: 0.38, clearcoat: 0.5 }), hz = -BD / 2, bd = (s) => { const q = box(0.0030, BH, BD, 0.0010, en); q.position.set(s * (BW / 2 - 0.0015), 0, hz); return on(q); }, sb = box(BW, BH, 0.0050, 0.0022, en), pg = box(BW - 0.0060, BH - 0.0070, BD - 0.0060, 0.0006, pages), sf = mesh(new THREE.PlaneGeometry(BW - 0.0034, BH - 0.0030), sp, 0, 0, 0.0007), cf = mesh(new THREE.PlaneGeometry(BD - 0.0040, BH - 0.0030).rotateY(-Math.PI / 2), cv, -BW / 2 - 0.0004, 0, hz), gw = glow(b.c, 0.20, 0); sb.position.z = -0.0022; pg.position.z = hz - 0.0004; gw.position.z = 0.012; o.add(bd(1), bd(-1), on(sb), on(pg), sf, cf, gw);
    const x = (2.5 - i) * 0.0470, h = new THREE.Group(); h.add(o); g.add(h); const z = mesh(new THREE.BoxGeometry(0.046, BH + 0.01, 0.050), new THREE.MeshBasicMaterial({ visible: false }), 0, 0, -0.012); h.add(z); const r = { i, b, x, h, o, z, gw, cv, u: spring(34, 8.4), seen: false, ph: i * 0.9 }; ctx.tap(h, () => press(r)); return r;
  });
  const slips = many(new THREE.PlaneGeometry(0.012, 0.016), new THREE.MeshBasicMaterial({ color: 0xfff6dc, side: THREE.DoubleSide, transparent: true, opacity: 0.85, toneMapped: false, depthWrite: false }), 12); U.lid.add(slips);

  let open = null, found = 0; function press(r) {
    if (S.now < 1.7) return; ctx.sfx.pop?.(); if (open === r) { r.u.to = 0; open = null; ctx.ui.hideCard(); return; } if (open) open.u.to = 0; open = r; r.u.to = 1; ctx.sfx.whoosh?.(); T.at(0.30, () => S.burst(V(0, 0.13, 0.12), r.b.c, 26, 0.42, 0.028)); ctx.ui.card({ tag: 'ميزة', title: r.b.t, body: r.b.n, color: r.b.c });
    if (!r.seen) { r.seen = true; found++; ctx.ui.hud(`فتحتَ ${found} من ${BOOKS.length} كتب`); if (found === BOOKS.length) T.at(1.2, () => { ctx.sfx.good?.(); S.burst(V(0, 0.24, -0.02), 0xffd27a, 54, 0.62, 0.036); ctx.ui.done(); }); }
  }
  ctx.ui.hud('المس كتاباً ليخرج من الشاشة'); const A = V(), B = V(), Q = new THREE.Quaternion(), R = new THREE.Quaternion(), E = new THREE.Euler();

  S.loop((t, dt, e) => {
    T.run(t); const h = Math.min(dt, 0.033); if (t > 0.75) lid.step(h); U.lid.rotation.x = Math.min(1.5, lid.x); U.m.emissiveIntensity = 0.78 * clamp01((t - 0.9) * 1.6) + 0.04 * Math.sin(t * 1.8); shine.material.opacity = (0.30 + 0.05 * Math.sin(t * 1.6)) * clamp01((t - 1.1) * 1.4) * e; nb.updateMatrixWorld(true); S.g.updateMatrixWorld(true);
    books.forEach((r) => {
      r.u.step(h); const u = clamp01(r.u.x), v = smooth(u), k = easeBack(clamp01((t - 1.25 - r.i * 0.09) / 0.55)) * e, y = -U.sh / 2 + 0.0232 + BH / 2; A.set(r.x, U.mid + y + 0.0025 * Math.sin(t * 1.4 + r.ph) * (1 - v), 0.0170); U.lid.localToWorld(A); g.worldToLocal(A); B.set(0, 0.150 + 0.004 * Math.sin(t * 1.6), 0.104); r.h.position.copy(A).lerp(B, v); r.h.position.y += 0.050 * Math.sin(v * Math.PI); r.h.position.z += 0.030 * Math.sin(v * Math.PI);
      Q.setFromEuler(E.set(U.lid.rotation.x, 0, 0)); R.setFromEuler(E.set(-0.40, Math.PI / 2 + 0.16 * Math.sin(t * 0.9) - 0.10, 0, 'XYZ')); r.h.quaternion.copy(Q).slerp(R, smooth((u - 0.18) / 0.82)); r.h.scale.setScalar(Math.max(0.0001, k * (1 + 0.34 * v))); r.o.scale.z = 0.16 + 0.84 * smooth(u * 2.6); r.o.position.set(0, 0, v * (BD / 2)); r.gw.material.opacity = ((r.seen ? 0.05 : 0.17 + 0.12 * Math.sin(t * 2.6 - r.i * 0.8)) * (1 - v)) * k; r.z.position.z = v * (BD / 2) - 0.012;
    });
    for (let i = 0; i < 12; i++) { const p = (t * (0.07 + 0.012 * (i % 4)) + i / 12) % 1, s = Math.sin(p * Math.PI) * clamp01((t - 1.6) * 0.8) * e; slips.userData.put(i, (i * 0.618 % 1 - 0.5) * 0.30 + 0.02 * Math.sin(t + i), U.mid - 0.02 + p * 0.20, 0.022 + p * 0.03, p * 5 + i, t * 0.8 + i, 0.3, Math.max(0.0001, s)); } slips.instanceMatrix.needsUpdate = true;
  });
  return { update: S.update };
}
