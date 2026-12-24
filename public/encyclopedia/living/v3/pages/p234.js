// p234: the printed row of white monitors in a library, as a small laboratory. Each screen holds one statement; the learner judges it,
// and three brass lamps on the front bench light up for the three hidden mistakes.
import { THREE, scene, V, brass, enamel, wood, glow, easeBack, clamp01, smooth, spring, contact, lay, sunlight, mesh, lathe, box, picture, many, toAr, TAU } from '../lib/atelier.js?v=52';
import { disc, zones, timers, lit, rimGlass, hoop, on, TOP } from '../lib/table.js?v=52';
import { draw as ink } from '../lib/icons.js?v=52';

export const meta = { free: true, center: [0.60, 0.33], typeLabel: 'لعبة تدقيق' };

const SENT = [
  { t: 'يتيح الحاسب تخزين المعلومات الكبيرة في أماكن يسهل الوصول إليها واسترجاعها في أي وقت.', wrong: false },
  { t: 'يحلّ الحاسب محلّ المعلم في تدريب الطلاب على التعلم الذاتي، فلا حاجة إلى توجيهه.', wrong: true, fix: 'يُستخدم الحاسب في تدريب الطلاب على بعض مهارات التعلم الذاتي، ويدعم المعلم ولا يلغي دوره.' },
  { t: 'يساعد في تحسين أداء المعلمين وتطوير مهاراتهم.', wrong: false },
  { t: 'يُستخدم في عرض التجارب، وخصوصاً تلك التي يكون تنفيذها في المختبر سهلاً وآمناً.', wrong: true, fix: 'يفيد خصوصاً في عرض التجارب التي يشكّل عرضها في المختبر خطورة.' },
  { t: 'يساعد المعلم على مراعاة الفروق الفردية بين الطلبة.', wrong: false },
  { t: 'أصبح الحاسب ضرورة لأنه أفضل وسيلة لحفظ المعلومات واسترجاعها، لكن تعلّمه واستخدامه صعب.', wrong: true, fix: 'من أسباب ضرورته أنه أفضل وسيلة لحفظ المعلومات واسترجاعها بسرعة، وأن تعلّمه واستخدامه سهل.' },
];
const W = 0.140, H = 0.094, AT = [[-0.176, -0.118, 1], [0, -0.128, 1], [0.176, -0.118, 1], [-0.176, 0.044, 0], [0, 0.052, 0], [0.176, 0.044, 0]].map(([x, z, up]) => [-x, z, up]), TIER = 0.046, GREEN = 0x35b56c, RED = 0xe0453c;

export default function build(ctx) {
  const S = scene(ctx, meta), g = S.g, T = timers(S), zone = zones(g), gold = brass(), white = enamel(0xf8f6f0, { roughness: 0.22 }), grey = enamel(0xd5d9de, { roughness: 0.3 }), oak = wood(0xa46a3a, { scale: 2.4 });
  lay(S, sunlight(1.05, 0.95, { turn: 0.4, tile: 0.9, k: 0.8 }), { delay: 0.2 }); lay(S, contact(0.86, 0.74, 0.62), { delay: 0.1 }); S.part(disc(0x2b6f86, { sz: 0.90, z: 0.014, ring: 0xf4c65a }), 0, { dur: 0.8, rise: 0.04 });
  const tier = new THREE.Group(), tp = box(0.5180, 0.0090, 0.1040, 0.0040, oak), tl = box(0.5210, 0.0026, 0.1070, 0.0011, gold); tp.position.y = TIER - 0.0045; tl.position.y = TIER - 0.0060; tier.add(on(tp), on(tl)); [-0.236, -0.079, 0.079, 0.236].forEach((x) => { const l = lathe([[0, 0], [0.0072, 0], [0.0060, 0.0040], [0.0048, 0.0200], [0.0066, 0.0340], [0, 0.0360]], gold, 22); l.position.set(x, 0, 0.034); tier.add(on(l)); }); tier.position.set(0, TOP, -0.120); S.part(tier, 0.3, { rise: 0.05 });
  // books at the back of the tier, as in the printed library
  let sd = 5; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;

  // ---------------- the screens
  const face = (i, st) => (c, w, h) => { const q = c.createLinearGradient(0, 0, w * 0.4, h), C = st === 2 ? ['#46c987', '#14794c'] : st === 1 ? ['#ffd36b', '#ee8f2a'] : ['#5bb6f4', '#1f5fb4']; q.addColorStop(0, C[0]); q.addColorStop(1, C[1]); c.fillStyle = q; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(255,255,255,.10)'; c.beginPath(); c.arc(w * 0.86, h * 0.10, h * 0.62, 0, TAU); c.fill(); c.beginPath(); c.arc(w * 0.10, h * 1.02, h * 0.44, 0, TAU); c.fill(); if (st === 2) { const o = document.createElement('canvas'); o.width = o.height = 256; ink(o.getContext('2d'), 'check', '#fff'); c.drawImage(o, w / 2 - h * 0.36, h * 0.5 - h * 0.36, h * 0.72, h * 0.72); return; } c.fillStyle = 'rgba(255,255,255,.92)'; [0.26, 0.42, 0.58].forEach((y, k) => { c.beginPath(); c.roundRect(w * (0.36 + 0.09 * k), h * y, w * (0.54 - 0.09 * k), h * 0.075, h * 0.037); c.fill(); }); c.fillStyle = '#fff'; c.beginPath(); c.arc(w * 0.20, h * 0.45, h * 0.215, 0, TAU); c.fill(); c.fillStyle = C[1]; c.font = `900 ${Math.round(h * 0.34)}px Tajawal, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(toAr(i + 1), w * 0.20, h * 0.485); c.fillStyle = 'rgba(255,255,255,.95)'; c.font = `900 ${Math.round(h * 0.25)}px Tajawal, sans-serif`; c.fillText('؟', w * 0.845, h * 0.80); };
  const mons = SENT.map((s, i) => {
    const [x, z, up] = AT[i], h = new THREE.Group(), o = new THREE.Group(), map = picture(620, 416, face(i, 0)), m = lit(map, 0.70), sh = box(W + 0.018, H + 0.030, 0.0130, 0.0070, white), bk = box(W * 0.72, H * 0.72, 0.0180, 0.0080, grey), fr = box(W + 0.0050, H + 0.0050, 0.0020, 0.0009, enamel(0x1d222b, { roughness: 0.3 })), sc = mesh(new THREE.PlaneGeometry(W, H), m, 0, 0.0055, 0.0085), led = mesh(new THREE.SphereGeometry(0.0022, 14, 10), new THREE.MeshStandardMaterial({ color: 0x9fe8ff, emissive: 0x5fd0ff, emissiveIntensity: 1 }), 0, -H / 2 - 0.0040, 0.0070), gw = glow(0x7fc4ff, 0.34, 0), neck = box(0.0200, 0.0300, 0.0090, 0.0040, grey), foot = lathe([[0, 0], [0.0320, 0], [0.0330, 0.0020], [0.0290, 0.0050], [0, 0.0056]], white, 48); fr.position.set(0, 0.0055, 0.0070); bk.position.z = -0.0120; gw.position.z = 0.02; o.add(on(sh), on(bk), on(fr), sc, led, gw); o.position.y = H / 2 + 0.0360; neck.position.set(0, 0.0180, -0.0060); foot.scale.z = 0.72; h.add(on(foot), on(neck), o);
    if (!up) { const kb = box(0.1060, 0.0050, 0.0360, 0.0024, white), n = 44, ks = many(new THREE.BoxGeometry(0.0072, 0.0018, 0.0066), grey, n), ms = mesh(new THREE.SphereGeometry(0.0090, 24, 16), white, -0.0680, 0.0020, 0.0580); for (let k = 0; k < n; k++) ks.userData.put(k, (k % 11 - 5) * 0.0090, 0.0056, 0.0580 + (Math.floor(k / 11) - 1.5) * 0.0082); kb.position.set(0, 0.0025, 0.0580); ms.scale.set(0.72, 0.50, 1.10); h.add(on(kb), ks, on(ms)); }
    h.position.set(x, TOP + (up ? TIER : 0), z); S.part(h, 0.55 + i * 0.10, { rise: 0.07 }); const r = { i, s, x, z, y: TOP + (up ? TIER : 0), h, o, m, map, gw, led, st: 0, fw: spring(90, 12), sh: 0, hop: 0, k: 0 }; ctx.tap(zone(W + 0.022, H + 0.050, 0.050, V(x, r.y + H / 2 + 0.034, z)), () => select(r)); return r;
  });
  const shelf = (() => { const n = 46, q = many(box(1, 1, 1, 0.06, white).geometry, enamel(0xffffff, { roughness: 0.5 }), n), C = [0xd9534a, 0xf0a53a, 0x3f8fd0, 0x55a868, 0x8a5bb8, 0xf3e3c0, 0x2f5f8a].map((c) => new THREE.Color(c)); let x = -0.236, i = 0; for (; i < n && x < 0.236; i++) { const w = 0.0074 + 0.0052 * rnd(), h = 0.030 + 0.020 * rnd(); q.userData.put(i, x + w / 2, TIER + h / 2, -0.044, 0, 0, 0, w * 0.94, h, 0.018); q.setColorAt(i, C[Math.floor(rnd() * 7)]); x += w; } q.count = i; q.castShadow = q.receiveShadow = true; return q; })(); shelf.position.set(0, TOP, -0.120); S.part(shelf, 0.45, { rise: 0.05 });

  // ---------------- three lamps for the three mistakes
  const lamps = [0.094, 0, -0.094].map((x, i) => { const o = new THREE.Group(), b = lathe([[0, 0], [0.0230, 0], [0.0245, 0.0020], [0.0215, 0.0070], [0.0120, 0.0100], [0.0110, 0.0140], [0, 0.0140]], gold, 44), m = new THREE.MeshStandardMaterial({ color: 0xfff1cf, emissive: 0xffb63a, emissiveIntensity: 0.1, roughness: 0.3 }), c = mesh(new THREE.SphereGeometry(0.0086, 24, 18), m, 0, 0.0270, 0), q = mesh(new THREE.SphereGeometry(0.0165, 34, 24), rimGlass(0xffc873, 0.9), 0, 0.0280, 0), w = glow(0xffc860, 0.17, 0); q.renderOrder = 4; w.position.y = 0.028; o.add(on(b), c, q, w); o.position.set(x, TOP, 0.196 - 0.008 * Math.abs(x) / 0.094); S.part(o, 1.3 + i * 0.12, { rise: 0.04 }); return { m, w, k: 0 }; });

  let sel = null, errs = 0, over = false; const say = (m, st) => m.map.userData.redraw(face(m.i, st));
  function select(m) {
    if (S.now < 1.5) return; ctx.sfx.pop?.(); mons.forEach((o) => { const a = o === m && m.st < 2; o.fw.to = a ? 1 : 0; if (o.st === 1 && !a) { o.st = 0; say(o, 0); } }); sel = m; ctx.ui.hud(`وجدت ${toAr(errs)} من ٣ أخطاء`);
    if (m.st >= 2) { m.hop = 1; ctx.ui.card({ tag: m.s.wrong ? 'تم التصحيح' : 'عبارة صحيحة', title: m.s.wrong ? 'الصيغة الصحيحة' : 'صحيحة', body: m.s.wrong ? m.s.fix : m.s.t, color: 0x2f9d52 }); ctx.ui.choices([]); return; }
    m.st = 1; say(m, 1); ctx.ui.card({ tag: `عبارة ${toAr(m.i + 1)} من ٦`, title: 'اقرأ ثم احكم', body: m.s.t, color: 0x2a8fd0 }); ctx.ui.choices([{ label: 'صحيحة', onPick: () => judge(m, false) }, { label: 'فيها خطأ', primary: true, onPick: () => judge(m, true) }]);
  }
  function judge(m, wrong) {
    ctx.ui.choices([]); if (wrong !== m.s.wrong) { m.sh = 1; ctx.sfx.bad?.(); ctx.ui.hideCard(); ctx.ui.toast(wrong ? 'هذه العبارة صحيحة، أعد القراءة' : 'في هذه العبارة خطأ، أعد القراءة'); T.at(0.8, () => { if (m.st === 1) { m.st = 0; m.fw.to = 0; say(m, 0); } }); return; }
    m.st = 2; m.fw.to = 0; m.hop = 1; say(m, 2); ctx.sfx.good?.(); S.burst(V(m.x, m.y + 0.09, m.z + 0.03), m.s.wrong ? 0xf2c14a : 0x6fd68a, 28, 0.44, 0.030);
    if (m.s.wrong) { errs++; ctx.ui.card({ tag: 'أحسنت، وجدت الخطأ', title: 'الصيغة الصحيحة', body: m.s.fix, color: 0x2f9d52 }); } else ctx.ui.card({ tag: 'أحسنت', title: 'عبارة صحيحة', body: 'لا خطأ فيها. تابع بقية الشاشات.', color: 0x2f9d52 }); ctx.ui.hud(errs < 3 ? `وجدت ${toAr(errs)} من ٣ أخطاء` : 'وجدت الأخطاء الثلاثة');
    if (errs >= 3 && !over) { over = true; mons.forEach((o, i) => { if (o.st < 2) T.at(0.3 + i * 0.12, () => { o.st = 2; o.hop = 1; say(o, 2); }); }); T.at(1.2, () => { S.burst(V(0, 0.20, -0.02), 0xffd27a, 54, 0.62, 0.036); ctx.ui.done(); }); }
  }
  ctx.ui.hud('اكتشف العبارات الثلاث الخاطئة'); const A = new THREE.Color();

  S.loop((t, dt, e) => {
    T.run(t); const h = Math.min(dt, 0.033); mons.forEach((m) => { m.fw.step(h); m.sh = Math.max(0, m.sh - dt * 1.7); m.hop = Math.max(0, m.hop - dt * 1.5); m.k = THREE.MathUtils.damp(m.k, m.st === 2 ? 1 : 0, 4, dt); const u = m.fw.x, on = clamp01((t - 1.2 - m.i * 0.10) * 2.5); m.o.position.set(0.006 * m.sh * Math.sin(t * 52), H / 2 + 0.0360 + 0.022 * u + 0.014 * Math.sin(m.hop * Math.PI), 0.034 * u); m.o.scale.setScalar(1 + 0.14 * u); m.o.rotation.set(-0.10 - 0.08 * u, 0.05 * Math.sin(t * 0.8 + m.i) + (m.hop > 0 ? smooth(1 - m.hop) * TAU : 0), 0); m.m.emissiveIntensity = on * (0.68 + 0.05 * Math.sin(t * 2.2 + m.i) + 0.12 * u); A.setHex(m.sh > 0.05 ? RED : m.st === 2 ? GREEN : m.st === 1 ? 0xffb84a : 0x7fc4ff); m.gw.material.color.lerp(A, 1 - Math.exp(-8 * dt)); m.led.material.emissive.copy(m.gw.material.color); m.gw.material.opacity = (0.12 + 0.05 * Math.sin(t * 2.4 - m.i) + 0.24 * u + 0.10 * m.k + 0.3 * m.sh) * on * e; });
    lamps.forEach((l, i) => { l.k = THREE.MathUtils.damp(l.k, i < errs ? 1 : 0, 3, dt); l.m.emissiveIntensity = 0.12 + 1.5 * l.k; l.w.material.opacity = (0.06 + 0.60 * l.k * (0.88 + 0.12 * Math.sin(t * 3 + i))) * e; });
  });
  return { update: S.update };
}
