// p255: a hundred coins and seven good ideas. Each idea is a carved thing on its own pedestal; paying for it moves real coins
// from the purse to its foot, and three glass columns fill with what it is worth.
import { THREE, scene, V, brass, wood, enamel, glow, easeBack, clamp01, smooth, contact, lay, sunlight, mesh, lathe, box, words, setSpr, many, band, toAr, TAU } from '../lib/atelier.js?v=52';
import { props, prop } from '../lib/props.js?v=52';

export const meta = { free: true, center: [0.43, 0.5], typeLabel: 'لعبة ميزانية', title: 'وزّع ميزانية التعلم عن بعد' };
const OPTS = [
  { t: 'دروس مسجّلة', cost: 20, e: [5, 30, 15], c: '#3a86d6', ic: 'play' },
  { t: 'بث مباشر تفاعلي', cost: 35, e: [30, 10, 20], c: '#e0453c', ic: 'live' },
  { t: 'تدريب المعلمين', cost: 25, e: [10, 5, 30], c: '#35b5a8', ic: 'cap' },
  { t: 'مراكز ومعدات', cost: 30, e: [5, 35, 5], c: '#8d6bd1', ic: 'tower' },
  { t: 'مصادر متنوعة', cost: 25, e: [20, 15, 20], c: '#ef8f2a', ic: 'layers' },
  { t: 'أنشطة عملية', cost: 25, e: [25, 0, 20], c: '#6aa84f', ic: 'hand' },
  { t: 'حملة توعوية', cost: 15, e: [5, 10, 0], c: '#c98a3a', ic: 'mega' },
];
const BODY = [
  'دروس الفيديو المسجّلة تصل إلى المتعلم دون اتصال دائم، فترفع الإتاحة قبل غيرها.',
  'البث التفاعلي يرفع المشاركة بالأسئلة، لكنه الأغلى ثمناً.',
  'معلمون مؤهلون يعدّون محتوى تقنياً أجود، فترتفع الجودة أكثر من أي خيار آخر.',
  'المراكز والمعدات توصل التعلم إلى المناطق النائية، ولا ترفع الجودة كثيراً.',
  'تنوّع المصادر بين يدي المتعلم يضيّق فجوة الفروق ويرفع المحاور الثلاثة معاً.',
  'الأنشطة العملية تجعل المتعلم محور العملية فترتفع المشاركة والجودة.',
  'الحملة ترفع الثقافة العامة، لكن أثرها في الجودة محدود.',
];
const GOALS = [{ t: 'التفاعل', c: 0xef8f2a, target: 50 }, { t: 'الإتاحة', c: 0x3a86d6, target: 45 }, { t: 'الجودة', c: 0x35b5a8, target: 50 }];
const TOP = 0.024, T1 = TOP + 0.090, T2 = TOP + 0.166, LIQ = 0.170, TZ = -0.112, TX = [-0.222, -0.104, 0.014], PX = 0.196, PZ = -0.112; // three tiers: ideas, ideas, columns
const THING = [['screen', 0.62, {}], ['cine', 0.66, { 0: 0xc8402c }], ['cap', 0.80, { 0: 0x23989e }], ['campus', 0.74, {}], ['book', 0.80, { 0: 0xef8f2a }], ['blocks', 0.72, {}], ['horn', 0.68, {}]], fold = (s) => { const w = s.split(' '); if (w.length < 2) return s; let b = s, m = 99; for (let i = 1; i < w.length; i++) { const p = w.slice(0, i).join(' '), q = w.slice(i).join(' '), n = Math.max(p.length, q.length); if (n < m) { m = n; b = p + '\n' + q; } } return b; };

export default function build(ctx) {
  const S = scene(ctx, meta), g = S.g, hoop = (...q) => { const b = band(...q); b.rotation.x = Math.PI / 2; return b; }, gold = brass(), walnut = wood(0x6b3f24, { scale: 2.2 }), oak = wood(0x9a6136, { scale: 2.6 });
  lay(S, sunlight(1.05, 0.95, { turn: 0.4, tile: 0.9, k: 0.8 }), { delay: 0.2 }); lay(S, contact(0.86, 0.66, 0.62), { delay: 0.1 });
  const on = (o) => { o.traverse((m) => { if (m.isMesh && !m.material.transparent) m.castShadow = m.receiveShadow = true; }); return o; }, zone = (w, h, d, p) => { const m = mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false }), p.x, p.y, p.z); g.add(m); return m; };
  const base = new THREE.Group(), cloth = enamel(0x1d5a58, { roughness: 0.8, clearcoat: 0 }), tier = (w, h, d, y, z) => { const b = box(w, h, d, 0.006, walnut), f = box(w - 0.024, 0.003, d - 0.018, 0.001, cloth), l = box(w + 0.002, 0.0034, 0.0034, 0.001, gold); b.position.set(0, y + h / 2, z); f.position.set(0, y + h + 0.0004, z); l.position.set(0, y + h - 0.004, z + d / 2); base.add(b, f, l); [-1, 1].forEach((s) => { const e = box(0.0034, 0.0034, d, 0.001, gold); e.position.set(s * w / 2, y + h - 0.004, z); base.add(e); }); }; tier(0.630, 0.022, 0.424, 0, 0.044); tier(0.616, 0.092, 0.212, 0.020, -0.050); tier(0.604, 0.078, 0.112, 0.110, -0.102); S.part(on(base), 0, { dur: 0.8, rise: 0.04 });

  // ---------------- three columns of glass
  const tubes = GOALS.map((G, i) => {
    const o = new THREE.Group(); o.position.set(TX[i], T2, TZ); const foot = lathe([[0, 0], [0.042, 0], [0.044, 0.003], [0.040, 0.008], [0.030, 0.013], [0.030, 0.018], [0.0335, 0.021], [0, 0.021]], gold, 56), top = lathe([[0.0275, 0], [0.0325, 0], [0.0335, 0.003], [0.0325, 0.007], [0.027, 0.010], [0.012, 0.013], [0.006, 0.018], [0.0085, 0.024], [0.005, 0.030], [0, 0.031]], gold, 56); top.position.y = 0.021 + LIQ + 0.012; o.add(on(foot), on(top)); const H = LIQ + 0.012, gl = (q) => new THREE.MeshPhysicalMaterial({ color: 0xeafaff, transparent: true, roughness: 0.03, clearcoat: 1, envMapIntensity: 1.6, depthWrite: false, ...q }), gg = new THREE.CylinderGeometry(0.0295, 0.0295, H, 48, 1, true).translate(0, 0.021 + H / 2, 0), g1 = new THREE.Mesh(gg, gl({ opacity: 0.24, side: THREE.BackSide })), g2 = new THREE.Mesh(gg, gl({ opacity: 0.17 })); g1.renderOrder = 2; g2.renderOrder = 6; o.add(g1, g2);
    const lm = new THREE.MeshPhysicalMaterial({ color: G.c, roughness: 0.12, clearcoat: 1, emissive: G.c, emissiveIntensity: 0.28 }), liq = new THREE.Mesh(new THREE.CylinderGeometry(0.0262, 0.0262, 1, 44).translate(0, 0.5, 0), lm), men = mesh(new THREE.CircleGeometry(0.0262, 44).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(G.c).lerp(new THREE.Color(0xffffff), 0.55), toneMapped: false })), bub = many(new THREE.SphereGeometry(0.0022, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false }), 9); liq.position.y = 0.0212; bub.renderOrder = 5; o.add(liq, men, bub);
    const ty = 0.0212 + G.target / 100 * LIQ, ring = hoop(0.0335, 0.0072, 0.0058, gold), pin = lathe([[0, -0.004], [0.0045, -0.003], [0.006, 0.001], [0.003, 0.006], [0, 0.0065]], enamel(G.c, { roughness: 0.25 }), 24), rg = glow(0xffe6a0, 0.12, 0); ring.position.y = ty; pin.rotation.x = Math.PI / 2; pin.position.set(0, ty, 0.0385); rg.position.y = ty; rg.renderOrder = 7; o.add(on(ring), on(pin), rg); S.part(o, 0.3 + i * 0.12, { rise: 0.06 }); const tag = words(G.t, 0.100, { border: G.c, size: 84 }); tag.position.set(TX[i], T2 - 0.024, TZ + 0.062); g.add(tag);
    ctx.tap(zone(0.10, 0.25, 0.08, V(TX[i], T2 + 0.11, TZ)), () => { ctx.sfx.pop?.(); ctx.ui.card({ tag: 'هدف الصندوق', title: G.t, body: 'حلقة الذهب تحدّد المستوى المقبول. اجمع البنود حتى تبلغها.', color: G.c }); }); return { G, o, liq, men, bub, ring, rg, lm, tag, val: 0, hit: 0, ok: false };
  });

  // ---------------- the purse: twenty coins, five units each
  const dish = new THREE.Group(); dish.position.set(PX, T2, PZ); const dl = lathe([[0, 0], [0.050, 0], [0.057, 0.004], [0.059, 0.009], [0.056, 0.010], [0.050, 0.005], [0, 0.005]], oak, 64), dr = hoop(0.0575, 0.004, 0.003, gold); dr.position.y = 0.0095; dish.add(dl, dr); S.part(on(dish), 0.5, { rise: 0.04 }); const COIN = [[0, 0], [0.0205, 0], [0.0216, 0.001], [0.0216, 0.0054], [0.0205, 0.0064], [0.0182, 0.0064], [0.0172, 0.0052], [0.0120, 0.0052], [0.0110, 0.0060], [0, 0.0060]], coinG = new THREE.LatheGeometry(COIN.map(([x, y]) => new THREE.Vector2(x, y)), 44), coins = many(coinG, gold, 20), purse = (i) => { const c = i % 4, l = Math.floor(i / 4); return V(PX + (c % 2 ? 0.0222 : -0.0222) + Math.sin(i * 2.3) * 0.001, T2 + 0.006 + l * 0.0067, PZ + (c > 1 ? 0.0222 : -0.0222) + Math.cos(i * 1.9) * 0.001); }, C = Array.from({ length: 20 }, (_, i) => ({ p: purse(i).add(V(0, 0.16, 0)), from: purse(i), to: purse(i), f: 1, own: -1, spin: i * 1.7, wait: 0, s: 1 })); coins.castShadow = coins.receiveShadow = true; g.add(coins); const count = Array.from({ length: 21 }, (_, n) => { const w = words(`الميزانية ${toAr(n * 5)}`, 0.140, { border: 0xd4ad55, size: 84 }); w.visible = false; w.position.set(PX, T2 - 0.024, PZ + 0.072); g.add(w); return w; });
  ctx.tap(zone(0.16, 0.08, 0.15, V(PX, T2 + 0.03, PZ)), () => { ctx.sfx.pop?.(); ctx.ui.card({ tag: 'الميزانية', title: 'مئة وحدة محدودة', body: 'كل عملة تمثّل خمس وحدات. وزّعها على بنود تبلغ بها الأهداف الثلاثة معاً.', color: 0xd4ad55 }); });

  // ---------------- seven ideas on seven pedestals
  const items = OPTS.map((o, i) => {
    const row = i < 4 ? 0 : 1, col = row ? i - 4 : i, n = row ? 3 : 4, x = (col - (n - 1) / 2) * (row ? 0.186 : 0.150) - 0.010, z = row ? 0.168 : 0.006, y0 = row ? TOP : T1, hex = parseInt(o.c.slice(1), 16), grp = new THREE.Group(); grp.position.set(x, y0, z); const body = lathe([[0, 0], [0.040, 0], [0.042, 0.003], [0.042, 0.007], [0.036, 0.011], [0.034, 0.016], [0.038, 0.021], [0.038, 0.025], [0, 0.025]], oak, 56), pad = lathe([[0, 0.025], [0.0355, 0.025], [0.0355, 0.0268], [0, 0.0268]], enamel(hex, { roughness: 0.3 }), 56), rn = hoop(0.0372, 0.003, 0.003, gold), halo = glow(hex, 0.18, 0); rn.position.y = 0.0258; halo.position.y = 0.055; halo.renderOrder = 6; grp.add(on(body), pad, rn, halo); S.part(grp, 0.55 + i * 0.07, { rise: 0.04 }); const hold = new THREE.Group(); hold.position.y = 0.0268; grp.add(hold); const tag = words(fold(o.t), 0.104, { border: hex, size: 84 }); tag.position.set(x, row ? TOP + 0.010 : T1 - 0.040, z + (row ? 0.058 : 0.056)); g.add(tag); const s = { i, o, x, z, y0, hold, pad, halo, tag, bought: false, lift: 0, wob: 0, pop: 0 }; ctx.tap(zone(0.138, 0.10, 0.12, V(x, y0 + 0.030, z + 0.012)), () => toggle(s)); return s;
  });
  props('abc').then((M) => { items.forEach((s) => { const [n, k, c] = THING[s.i]; s.hold.add(prop(M, n, c, { k })); }); });

  let spent = 0, won = false; const lvl = [0, 0, 0], later = [], at = (d, f) => later.push([S.now + d, f]);
  const send = (c, to, own, w) => { c.from.copy(c.p); c.to.copy(to); c.f = 0; c.own = own; c.wait = w; }, settle = () => { C.filter((c) => c.own < 0).forEach((c, i) => { const h = purse(i); if (h.distanceTo(c.to) > 0.002) send(c, h, -1, i * 0.02); }); };
  function toggle(s) {
    if (won || S.now < 2.8) return;
    if (!s.bought) {
      if (spent + s.o.cost > 100) { s.wob = 1; ctx.sfx.bad?.(); ctx.ui.toast('الميزانية لا تكفي'); return; } s.bought = true; s.pop = 1; spent += s.o.cost; ctx.sfx.good?.(); const n = s.o.cost / 5, L = C.filter((c) => c.own < 0).slice(-n).reverse(); L.forEach((c, i) => { send(c, V(s.x + 0.058 + Math.sin(i * 2.1) * 0.0008, s.y0 + 0.0008 + i * 0.0044, s.z + 0.016), s.i, i * 0.07); }); ctx.ui.card({ tag: `تكلفته ${toAr(s.o.cost)}`, title: s.o.t, body: BODY[s.i], color: parseInt(s.o.c.slice(1), 16) });
    } else { s.bought = false; spent -= s.o.cost; ctx.sfx.click?.(); C.forEach((c) => { if (c.own === s.i) c.own = -1; }); settle(); ctx.ui.hideCard(); }
    lvl.fill(0); items.forEach((q) => { if (q.bought) q.o.e.forEach((v, k) => { lvl[k] += v; }); }); const ok = tubes.every((b, k) => lvl[k] >= b.G.target); ctx.ui.hud(ok ? 'بلغت الأهداف الثلاثة' : spent ? `المتبقي ${toAr(100 - spent)} وحدة` : 'المس بنداً لتموّله');
    if (ok) { won = true; ctx.sfx.whoosh?.(); at(1.5, () => { tubes.forEach((b) => S.burst(V(b.o.position.x, T2 + 0.20, TZ), b.G.c, 22, 0.4, 0.03)); ctx.ui.card({ tag: 'نجحت الخطة', title: 'وصول وتنوّع وجودة معاً', body: 'الوصول وحده لا يكفي: تنوّع المصادر والأنشطة العملية يرفعان التفاعل والجودة مع الإتاحة.', color: 0x35b5a8 }); ctx.ui.done(); }); }
  }
  ctx.ui.hud('المس بنداً لتموّله'); let shown = 20, flip = 0;

  S.loop((t, dt, e) => {
    for (let i = later.length - 1; i >= 0; i--) if (t >= later[i][0]) { const f = later[i][1]; later.splice(i, 1); f(); }
    tubes.forEach((b, k) => {
      b.val = THREE.MathUtils.damp(b.val, Math.min(lvl[k], 100), 2.6, dt); const h = Math.max(0.0008, b.val / 100 * LIQ + (b.val > 0.5 ? Math.sin(t * 3 + k) * 0.0006 : 0)); b.liq.scale.y = h; b.men.position.y = 0.0214 + h; b.men.visible = b.liq.visible = b.val > 0.3; const ok = b.val >= b.G.target - 0.4; if (ok && !b.ok) { b.hit = 1; ctx.sfx.pop?.(); S.burst(V(TX[k], T2 + b.ring.position.y, TZ + 0.03), 0xffe6a0, 14, 0.25, 0.022); } b.ok = ok; b.hit = Math.max(0, b.hit - dt); b.rg.material.opacity = (ok ? 0.42 + 0.12 * Math.sin(t * 4) + b.hit * 0.4 : 0) * e; b.rg.scale.setScalar(0.12 + b.hit * 0.08); b.ring.scale.setScalar(1 + 0.12 * Math.sin(b.hit * Math.PI)); b.lm.emissiveIntensity = 0.24 + (ok ? 0.2 : 0) + b.hit * 0.4;
      for (let i = 0; i < 9; i++) { const u = (t * (0.10 + (i % 4) * 0.03) + i * 0.137) % 1, q = i * 2.4, r = 0.006 + (i % 3) * 0.007, s = u * h > 0.004 && b.val > 1 ? 0.6 + 0.5 * u : 0.0001; b.bub.userData.put(i, Math.cos(q) * r, 0.022 + u * h, Math.sin(q) * r + 0.004, 0, 0, 0, s, s, s); } b.bub.instanceMatrix.needsUpdate = true; const kk = clamp01((t - 1.3 - k * 0.1) * 2.4) * e; setSpr(b.tag, 0.100, kk); b.tag.visible = kk > 0.02;
    });
    const drop = clamp01((t - 1.0) / 0.9); C.forEach((c, i) => { if (c.wait > 0) c.wait -= dt; else c.f = Math.min(1, c.f + dt / 0.62); const f = smooth(c.f); c.p.lerpVectors(c.from, c.to, f); c.p.y += Math.sin(Math.PI * f) * 0.10; const d = easeBack(clamp01(drop * 2 - i * 0.045)), y = c.p.y + (1 - Math.min(1, d)) * 0.16, s = Math.max(0.0001, clamp01(drop * 6 - i * 0.2) * e * (c.s = THREE.MathUtils.damp(c.s, c.own < 0 ? 1 : 0.68, 6, dt))); coins.userData.put(i, c.p.x, y, c.p.z, c.f < 1 ? Math.sin(Math.PI * f) * 5 : 0, c.spin, 0, s, s, s); }); coins.instanceMatrix.needsUpdate = true;
    const now = Math.round((100 - spent) / 5); if (now !== shown) { count[shown].visible = false; shown = now; flip = 1; } flip = Math.max(0, flip - dt * 2.4); const ck = clamp01((t - 1.5) * 2.4) * e; count[shown].visible = ck > 0.02; setSpr(count[shown], 0.140 * (1 + 0.12 * Math.sin(flip * Math.PI)), ck);
    items.forEach((s, i) => { s.lift = THREE.MathUtils.damp(s.lift, s.bought ? 1 : 0, 7, dt); s.wob = Math.max(0, s.wob - dt * 1.8); s.pop = Math.max(0, s.pop - dt * 1.3); s.hold.position.y = 0.0268 + 0.016 * s.lift + Math.sin(t * 2 + i) * 0.0022 * s.lift + Math.sin(s.pop * Math.PI) * 0.018; s.hold.position.x = Math.sin(s.wob * 34) * 0.006 * s.wob; s.hold.rotation.y = Math.sin(t * 0.7 + i * 1.3) * 0.22 + smooth(1 - s.pop) * (s.pop > 0 ? TAU : 0); s.hold.scale.setScalar(1 + 0.10 * s.lift); s.pad.material.emissive.setHex(s.wob > 0 ? 0xff2a20 : parseInt(s.o.c.slice(1), 16)); s.pad.material.emissiveIntensity = 0.45 * s.lift + 0.8 * s.wob; s.halo.material.opacity = (0.30 * s.lift + 0.4 * s.pop + 0.05) * e; const k = clamp01((t - 1.4 - i * 0.07) * 2.4) * e; setSpr(s.tag, 0.104, k); s.tag.visible = k > 0.02; });
  });
  return { update: S.update };
}
