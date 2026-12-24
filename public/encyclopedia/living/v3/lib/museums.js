// The four door museums in one scene: the page that was recognised picks the door to start with, and four small doors before the cabinet
// switch to any other door. (The chapter-list pages of door 3 and door 4 are almost identical on paper, so the reader can always put it right with one touch.)
import { THREE, V, brass, enamel, glow, ease, clamp01, smooth, box, lathe, mesh, words, setSpr, toAr, spring } from './atelier.js?v=52';
import { on, TOP } from './table.js?v=52';
import museum, { DOORS } from './museum.js?v=52';
import portal from './portal.js?v=52';

// A small arched door that swings open: userData.open(0..1).
function little(d) {
  const o = new THREE.Group(), gold = brass(), cream = enamel(0xf8f1e0, { roughness: 0.28 }), arch = (w, h, P = THREE.Shape) => { const s = new P(), r = w / 2; s.moveTo(-r, 0); s.lineTo(r, 0); s.lineTo(r, h - r); s.absarc(0, h - r, r, 0, Math.PI, false); s.lineTo(-r, 0); return s; }, ex = (s, depth, m, b = 0.0008) => new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 2, curveSegments: 24 }), m);
  const W = 0.088, H = 0.112, w = 0.064, h = 0.098, fs = arch(W, H); fs.holes.push(arch(w, h, THREE.Path)); const fr = ex(fs, 0.013, cream), bk = ex(arch(W - 0.004, H - 0.002), 0.002, enamel(DOORS[d].c, { roughness: 0.4 })), st = box(0.104, 0.008, 0.050, 0.003, cream), sg = box(0.107, 0.0024, 0.053, 0.0010, gold), pts = []; bk.position.z = -0.003; st.position.set(0, 0.004, 0.010); sg.position.set(0, 0.0034, 0.010);
  for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI; pts.push(V(Math.cos(a) * w / 2, h - w / 2 + Math.sin(a) * w / 2, 0)); } pts.unshift(V(w / 2, 0.002, 0)); pts.push(V(-w / 2, 0.002, 0)); const rim = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), 90, 0.0016, 8), gold, 0, 0, 0.0145), light = ex(arch(w, h), 0.0004, new THREE.MeshBasicMaterial({ color: 0xffd992, transparent: true, opacity: 0, toneMapped: false }), 0.0001); light.position.z = 0.0008;
  const hinge = new THREE.Group(), leaf = ex(arch(w - 0.0016, h - 0.001), 0.0044, enamel(DOORS[d].c, { roughness: 0.22 })), pa = [0.016, 0.052].map((y, i) => { const p = box(w - 0.022, i ? 0.026 : 0.028, 0.003, 0.0014, enamel(new THREE.Color(DOORS[d].c).lerp(new THREE.Color(0xffffff), 0.16).getHex(), { roughness: 0.25 })); p.position.set(0, y + 0.014, 0.0052); return p; }), kn = mesh(new THREE.SphereGeometry(0.0034, 20, 14), gold, w / 2 - 0.008, h * 0.46, 0.0080), inn = new THREE.Group(); inn.add(on(leaf), ...pa.map(on), on(kn)); inn.position.x = w / 2; hinge.add(inn); hinge.position.set(-w / 2, 0.0004, 0.0086);
  const up = new THREE.Group(); up.add(on(fr), on(bk), rim, light, hinge); up.position.y = 0.008; const gl = glow(0xffcf7a, 0.17, 0), fl = glow(0xffcf7a, 0.12, 0); gl.position.set(0, 0.060, 0.016); fl.position.set(0, 0.012, 0.036); gl.renderOrder = fl.renderOrder = 4; o.add(on(st), on(sg), up, gl, fl);
  o.userData.open = (k, e, t) => { hinge.rotation.y = -1.92 * k; light.material.opacity = (0.10 + 0.90 * clamp01(k)) * e; gl.material.opacity = (0.40 + 0.06 * Math.sin(t * 2.3)) * clamp01(k) * e; fl.material.opacity = 0.42 * clamp01(k) * e; }; return o;
}
export default function museums(ctx, startDoor, meta) {
  const cx = meta?.center?.[0] ?? 0.5, cz = meta?.center?.[1] ?? 0.55;
  const slots = {}; let cur = startDoor, clock = 0;
  const make = (door) => {
    const holder = new THREE.Group(); ctx.stage.add(holder);
    const proxy = Object.create(ctx); proxy.stage = holder;
    slots[door] = { holder, api: museum(proxy, door, meta), t0: clock };
  };
  make(startDoor);
  // «باب تدخله»: bring the phone close to the museum (or touch the open door) and the door opens in the paper; move back to come out.
  const pw = new THREE.Group(); pw.position.copy(ctx.stage.position); ctx.stage.parent.add(pw);   // outside the scene's fit box
  const at = new THREE.Vector3(cx - 0.5, 0, (cz - 0.5) * (1024 / 838));
  const portals = {};
  const portalOf = (d) => portals[d] || (portals[d] = (() => { const p = portal(ctx, d, DOORS[d].c, at); pw.add(p.root); return p; })());
  const toggle = (near = false) => { const p = portalOf(cur); byNear = near; if (p.isOpen) { p.exit(); } else { p.enter(); ctx.ui.toast?.('أنت داخل الباب · ابتعد بالجوال لتخرج'); } };
  ctx.stage.userData.enterDoor = () => toggle(false);   // for local checks
  const cw = new THREE.Vector3(), mw = new THREE.Vector3();
  let near = 0, far = 0, hinted = false, shrink = 1, byNear = false;
  // the four little doors
  const bar = new THREE.Group(); bar.position.set(cx - 0.5, TOP, (cz - 0.5) * (1024 / 838) + 0.128); ctx.stage.add(bar); const barZ = bar.position.z;
  const chips = [1, 2, 3, 4].map((d, i) => {
    const grp = new THREE.Group(), o = little(d), w = 0.054, tag = words(toAr(d), w, { border: DOORS[d].c, size: 96, px: Math.round(w * 4143) }); grp.position.set((1.5 - i) * 0.122, 0, [0, 0.020, 0.020, 0][i]); tag.position.set(0, 0.006, 0.054); grp.add(o, tag); bar.add(grp);
    const hit = mesh(new THREE.BoxGeometry(0.116, 0.130, 0.080), new THREE.MeshBasicMaterial({ visible: false }), 0, 0.062, 0.018); grp.add(hit);
    ctx.tap(hit, () => { ctx.sfx.click?.(); if (d === cur) toggle(false); else show(d); });
    return { d, o, tag, w, grp, k: spring(44, 7), hop: 0 };
  });
  const NAMES = ['الأول', 'الثاني', 'الثالث', 'الرابع'];
  function show(d) {
    if (d === cur) return;
    ctx.retitle?.(`متحف الباب ${NAMES[d - 1]}`);
    ctx.ui.hideCard(); portals[cur]?.exit(); cur = d;
    if (!slots[d]) make(d); slots[d].t0 = clock; slots[d].api.close?.(); ctx.sfx.whoosh?.();
    Object.entries(slots).forEach(([k, s]) => { s.holder.visible = +k === d; });
  }
  Object.entries(slots).forEach(([k, s]) => { s.holder.visible = +k === cur; });
  // The chapter lists of door 3 and door 4 are the same picture; only the small lettering differs. So the scene reads the page itself:
  // on door 3 the first ribbon carries two lines of text and the second one line; on door 4 it is the other way round.
  // When the camera picture is too soft to tell, the last page the reader opened decides (before or after the middle of the two doors).
  const inkSpread = (f, v0, v1) => {
    const cv = f.canvas, g = cv.getContext('2d', { willReadFrequently: true }), NX = 44, NY = 34, lum = [], p = new THREE.Vector3();
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      p.set(0.34 + (i / (NX - 1)) * 0.34 - 0.5, 0, (v0 + (j / (NY - 1)) * (v1 - v0) - 0.5) * (1024 / 838));
      const q = f.uv(p), x = Math.round(q[0] * cv.width), y = Math.round((1 - q[1]) * cv.height);
      if (x < 0 || y < 0 || x >= cv.width || y >= cv.height) { lum.push(-1); continue; }
      const d = g.getImageData(x, y, 1, 1).data; lum.push(0.3 * d[0] + 0.59 * d[1] + 0.11 * d[2]);
    }
    const ok = lum.filter((v) => v >= 0).sort((a, b) => a - b); if (ok.length < NX * NY * 0.8) return null;
    const med = ok[ok.length >> 1], thr = med * 0.72, rows = [];
    for (let j = 0; j < NY; j++) { let n = 0; for (let i = 0; i < NX; i++) { const v = lum[j * NX + i]; if (v >= 0 && v < thr) n++; } rows.push(n); }
    const total = rows.reduce((a, b) => a + b, 0); if (total < 12) return null;
    let acc = 0, lo = 0, hi = NY - 1;
    for (let j = 0; j < NY; j++) { acc += rows[j]; if (acc >= total * 0.12) { lo = j; break; } }
    acc = 0; for (let j = NY - 1; j >= 0; j--) { acc += rows[j]; if (acc >= total * 0.12) { hi = j; break; } }
    return (hi - lo) / NY;
  };
  let judged = startDoor < 3, judgeAt = 0.35, tries = 0;
  const judge = () => {
    let f = null; try { f = ctx.captureFrame?.(); } catch { f = null; }
    let pick = 0, how = 'none';
    if (f) {
      const a = inkSpread(f, 0.135, 0.265), b = inkSpread(f, 0.265, 0.405);
      if (a !== null && b !== null && Math.abs(a - b) > 0.1) { pick = a > b ? 3 : 4; how = `ink ${a.toFixed(2)}/${b.toFixed(2)}`; }
      f.tex.dispose();
    }
    if (!pick && ++tries < 4) { judgeAt += 0.3; return; }
    if (!pick) { const last = ctx.lastPage?.() || 0; if (last >= 224) { pick = last >= 392 ? 4 : last >= 268 ? 3 : 0; how = `last page ${last}`; } }
    judged = true;
    console.info('[door]', 'recognised', startDoor, '→', pick || startDoor, how);
    if (pick && pick !== cur) show(pick);
  };
  return {
    update(t, dt, e) {
      if (!judged && ctx.mode === 'ar' && t > judgeAt) judge();
      clock = t; Object.entries(slots).forEach(([k, s]) => { if (+k === cur && shrink > 0.01) s.api.update(s.t0 ? t - s.t0 + 0.2 : t, dt, e); });
      // distance from the phone to the museum, in page widths
      ctx.camera.getWorldPosition(cw); pw.localToWorld(mw.copy(at));
      const dist = mw.distanceTo(cw) / Math.max(1e-6, pw.matrixWorld.getMaxScaleOnAxis());
      const P = portals[cur], isOpen = !!P?.isOpen;
      if (t > 2.5) {
        near = dist < 0.95 ? near + dt : 0; far = dist > 1.45 ? far + dt : 0;
        if (!isOpen && near > 0.5) toggle(true);
        if (isOpen && byNear && far > 0.8) P.exit();
        if (!hinted && t > 3.5) { hinted = true; ctx.ui.toast?.('قرّب الجوال من المتحف لتدخل الباب'); }
      }
      Object.values(portals).forEach((p) => p.update(t, dt));
      shrink = THREE.MathUtils.damp(shrink, portals[cur]?.isOpen ? 0 : 1, 4, dt);
      const hs = slots[cur]?.holder; if (hs) { hs.scale.setScalar(Math.max(shrink, 1e-4)); hs.visible = shrink > 0.01; }
      bar.position.z = barZ + 0.345 * smooth(1 - shrink); bar.position.y = TOP * shrink;
      chips.forEach((c, i) => { const a = ease(clamp01((t - 0.7 - i * 0.10) / 0.6)) * e, w = ease(clamp01((t - 1.5 - i * 0.08) / 0.45)) * e; c.k.to = c.d === cur ? 1 : 0; c.grp.scale.setScalar(Math.max(a, 1e-4)); c.o.userData.open(Math.max(0, c.k.step(Math.min(dt, 0.033))) * smooth((t - 1.2) / 0.6), e, t); c.tag.visible = w > 0.02; setSpr(c.tag, c.w, Math.max(0.001, w)); });
    },
  };
}
