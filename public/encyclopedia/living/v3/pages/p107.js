// p107: seven sealed letters stand around an hourglass that a phone keeps emptying. Open one, judge it, and it is sealed again in the colour of the truth.
import { THREE, scene, V, brass, wood, enamel, glow, easeBack, clamp01, smooth, contact, lay, sunlight, mesh, lathe, TAU } from '../lib/atelier.js?v=51';
import { props, prop } from '../lib/props.js?v=51';

export const meta = { free: true, center: [0.5, 0.65], typeLabel: 'لعبة: اكتشف الخطأ' };
const GREEN = 0x2fae74, AMBER = 0xe8962a, WAX = 0xa32638;
const ST = [
  { t: 'تتعدد إيجابيات تكنولوجيا التعليم، ومع ذلك لا يمكن إنكار سلبياتها.', wrong: false },
  { t: 'غالب المتعلمين يستخدمون التكنولوجيا في أوقات فراغهم وعطلهم لأغراض تعليمية في المقام الأول.', wrong: true, fix: 'غالبهم يستخدمونها في غير التعليم في أوقات الفراغ أو العطل.' },
  { t: 'يتعلم الطالب مهارات تخدمه في التعليم وفي سوق العمل بعد التخرج.', wrong: false },
  { t: 'تقتصر مخاطر الجلوس الطويل أمام مواقع التواصل على الصحة الجسدية.', wrong: true, fix: 'للجلوس الطويل خطورة صحية ونفسية معاً.' },
  { t: 'أصبح الإدمان ظاهرة بين الطلبة، وتحتّم على التربويين وأولياء الأمور التدخل وتوعية المتعلمين.', wrong: false },
  { t: 'ما دامت المواقع تعليمية فلا حاجة إلى تدخل أولياء الأمور أو التربويين.', wrong: true, fix: 'الإدمان ومخاطر المواقع تحتّم تدخل التربويين وأولياء الأمور.' },
  { t: 'إهدار الوقت يؤثر في المستقبل العلمي والمهني للطالب.', wrong: false },
];
const HK = 2.7, TOP = 0.024, RX = 0.238, RZ = 0.2, MK = 1.02, FRONT = V(0, 0.215, 0.235);
const bulb = (y) => { const d = Math.abs(y - 0.5), k = smooth(d / 0.21), q = Math.max(0, (d - 0.24) / 0.19); return 0.017 + 0.178 * k * (1 - 0.32 * q * q); };
const pts = (a, b, n, off = 0) => Array.from({ length: n + 1 }, (_, i) => { const y = a + (b - a) * i / n; return new THREE.Vector2(Math.max(0.0001, bulb(y) - off), y); });

export default function build(ctx) {
  const S = scene(ctx, meta), g = S.g, gold = brass(), dark = wood(0x4a2a1a, { scale: 2.2 });
  lay(S, sunlight(1.05, 0.95, { turn: 0.4, tile: 0.9, k: 0.8 }), { delay: 0.2 }); lay(S, contact(0.82, 0.74, 0.62), { delay: 0.1 });
  const base = new THREE.Group(), slab = lathe([[0, 0], [0.292, 0], [0.304, 0.004], [0.308, 0.011], [0.304, 0.018], [0.296, 0.022], [0, 0.022]], dark, 96), felt = lathe([[0, 0.022], [0.278, 0.022], [0.278, 0.0232], [0, 0.0232]], enamel(0x17324a, { roughness: 0.8, clearcoat: 0 }), 96); base.add(slab, felt); [0.281, 0.128].forEach((r) => { const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0026, 10, 120), gold); m.rotation.x = Math.PI / 2; m.scale.z = 0.5; m.position.y = 0.0234; base.add(m); }); base.scale.z = 0.9; base.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); S.part(base, 0, { dur: 0.8, rise: 0.04 });

  // the hourglass: blown glass, golden sand, a phone on its lid
  const hg = new THREE.Group(); hg.position.set(0, TOP, -0.02); g.add(hg); S.part(hg, 0.25, { rise: 0.07 }); const body = new THREE.Group(); body.scale.setScalar(HK * 0.1); hg.add(body);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0.20, roughness: 0.03, metalness: 0, clearcoat: 1, envMapIntensity: 1.6, side: THREE.DoubleSide, depthWrite: false }), gm = new THREE.Mesh(new THREE.LatheGeometry(pts(0.07, 0.93, 60), 56), glass); gm.renderOrder = 6; body.add(gm); const rimM = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.42, roughness: 0.04, side: THREE.BackSide, depthWrite: false, envMapIntensity: 1.8 }), gr = new THREE.Mesh(gm.geometry, rimM); gr.renderOrder = 3; body.add(gr);
  const sand = new THREE.MeshStandardMaterial({ color: 0xf0b452, roughness: 0.85, emissive: 0x6a3c08, emissiveIntensity: 0.35 }), up = new THREE.Mesh(new THREE.BufferGeometry(), sand), dn = new THREE.Mesh(new THREE.BufferGeometry(), sand); up.castShadow = dn.castShadow = true; body.add(up, dn);
  let level = -1; const pourTo = (q) => { if (Math.abs(q - level) < 0.0012) return; level = q; const hU = 0.5 + 0.30 * Math.sqrt(1 - q * 0.94), a = pts(0.502, hU, 22, 0.010), rU = a[a.length - 1].x; up.geometry.dispose(); up.geometry = new THREE.LatheGeometry([new THREE.Vector2(0.0001, 0.502), ...a, new THREE.Vector2(rU * 0.5, hU - rU * 0.16), new THREE.Vector2(0.0001, hU - rU * 0.36)], 40); const hD = 0.078 + 0.02 + 0.20 * q, b = pts(0.074, hD, 18, 0.010), rD = b[b.length - 1].x; dn.geometry.dispose(); dn.geometry = new THREE.LatheGeometry([new THREE.Vector2(0.0001, 0.074), ...b, new THREE.Vector2(rD * 0.55, hD + rD * 0.20), new THREE.Vector2(0.0001, hD + rD * 0.42)], 40); };
  const stream = mesh(new THREE.CylinderGeometry(0.0042, 0.0055, 0.36, 10), sand, 0, 0.32, 0); body.add(stream); const grains = Array.from({ length: 10 }, () => { const s = glow(0xffcf72, 0.012, 0); s.renderOrder = 5; hg.add(s); return s; }), sg = glow(0xffc266, 0.3, 0); sg.position.y = 0.09; sg.renderOrder = 2; hg.add(sg);
  const tel = new THREE.Group(); tel.position.set(0, HK * 0.1 + 0.001, 0); hg.add(tel); const tg = glow(0x7ab8ff, 0.2, 0); tg.position.set(0, 0.06, 0.02); tg.renderOrder = 7; tel.add(tg);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.0425, 0.0895), new THREE.ShaderMaterial({ toneMapped: false, uniforms: { uT: { value: 0 }, uK: { value: 0 } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 vUv; uniform float uT, uK; void main(){ vec3 c = mix(vec3(0.10,0.14,0.42), vec3(0.62,0.22,0.52), vUv.y); float y = vUv.y * 5.0 - uT * 0.55; vec2 q = vec2(vUv.x, fract(y)); float id = floor(y); float b = step(0.10, q.x) * step(q.x, 0.90) * step(0.10, q.y) * step(q.y, 0.88); vec3 h = 0.5 + 0.5 * cos(6.283 * (fract(id * 0.37) + vec3(0.0, 0.33, 0.67))); c = mix(c, mix(vec3(1.0), h, 0.55), b * 0.85); float d = length(q - vec2(0.24, 0.5)); c = mix(c, h * 0.8, smoothstep(0.11, 0.09, d) * b); float l = step(0.42, q.x) * step(q.x, 0.8) * (step(0.55, q.y) * step(q.y, 0.66) + step(0.34, q.y) * step(q.y, 0.42)); c = mix(c, vec3(0.25, 0.25, 0.35), l * 0.6); gl_FragColor = vec4(c * uK, 1.0); }' }));

  // the letters
  const seals = ST.map((s, i) => {
    const o = new THREE.Group(); g.add(o); const a = i / 7 * TAU + Math.PI / 2 + TAU / 14, hz = mesh(new THREE.BoxGeometry(0.105, 0.085, 0.05), new THREE.MeshBasicMaterial({ visible: false }), 0, 0.034, 0); o.add(hz); const wm = enamel(WAX, { roughness: 0.28 }), wax = new THREE.Group(), w1 = new THREE.Mesh(new THREE.SphereGeometry(0.0104, 26, 16), wm), w2 = new THREE.Mesh(new THREE.TorusGeometry(0.0068, 0.0016, 8, 28), wm); w1.scale.z = 0.36; w2.position.z = 0.0034; wax.add(w1, w2); wax.position.set(0, 0.0296, 0.0078); wax.scale.setScalar(MK); o.add(wax); const gl = glow(0xffc870, 0.15, 0); gl.position.set(0, 0.034, -0.01); gl.renderOrder = 2; o.add(gl);
    const clip = lathe([[0, 0], [0.024, 0], [0.025, 0.003], [0.008, 0.007], [0.0045, 0.012], [0, 0.012]], gold, 32); clip.position.set(Math.cos(a) * RX, TOP, Math.sin(a) * RZ); clip.castShadow = true; S.part(clip, 0.5 + i * 0.07, { rise: 0.02 }); const home = clip.position.clone().add(V(0, 0.011, 0)); const k = { s, i, o, a, wm, wax, gl, home, ry: Math.cos(a) * 0.45, p: home.clone(), state: 'home', f: 0, stamp: 0, verdict: null }; ctx.tap(hz, () => pick(k)); return k;
  });
  props('ab').then((M) => { body.add(Object.assign(prop(M, 'hour', { 4: 0x5a3320 }, { k: 10 }))); const ph = prop(M, 'phone', { 3: 0x1b1e2a }, { k: 1.02 }); ph.rotation.x = -0.16; tel.add(ph); scr.position.set(0, 0.050, 0.0046); ph.add(scr); seals.forEach((k) => k.o.add(prop(M, 'mail', { 6: WAX, 2: 0xf4e6c8, 9: 0xfdf5e2 }, { k: MK }))); });

  let cur = null, judged = 0, sandNow = 0, flash = 0; ctx.ui.hud('المس رسالة واحكم عليها');
  function pick(k) {
    if (cur || k.verdict) return; cur = k; k.state = 'out'; k.from = k.p.clone(); k.f = 0; ctx.sfx.pop?.(); ctx.ui.card({ tag: 'اقرأ ثم احكم', title: 'هل يقول الكتاب هذا؟', body: k.s.t, color: 0x3a6ea8 });
    ctx.ui.choices([{ label: 'يتفق مع الكتاب', primary: true, onPick: () => finish(k, false) }, { label: 'يخالف الكتاب', onPick: () => finish(k, true) }]);
  }
  function finish(k, saysWrong) {
    const right = saysWrong === k.s.wrong, col = k.s.wrong ? AMBER : GREEN; ctx.ui.choices([]); judged++; k.verdict = k.s.wrong ? 'wrong' : 'ok'; k.stamp = 1; k.wm.color.setHex(col); k.gl.material.color.setHex(col); flash = 1; if (right) ctx.sfx.good?.(); else ctx.sfx.bad?.();
    ctx.ui.card({ tag: k.s.wrong ? 'عبارة تخالف الكتاب' : 'عبارة صحيحة', title: right ? (k.s.wrong ? 'اكتشفت الخطأ' : 'حكم صحيح') : 'راجع الحكم', body: k.s.wrong ? `الصواب: ${k.s.fix}` : 'هذه العبارة تتفق مع ما يقوله الكتاب.', color: col }); S.burst(k.p.clone().add(V(0, 0.03, 0.02)), col, 24, 0.3, 0.026);
    k.state = 'back'; k.from = k.p.clone(); k.f = -0.35; cur = null; ctx.ui.hud(`${judged} من ٧`); if (judged === 7) setTimeout(() => ctx.ui.done(), 2400);
  }
  S.loop((t, dt, e) => {
    flash = Math.max(0, flash - dt * 0.8); sandNow = THREE.MathUtils.damp(sandNow, judged / 7, 1.6, dt); pourTo(sandNow); stream.visible = sandNow < 0.985; stream.scale.x = stream.scale.z = 0.85 + 0.15 * Math.sin(t * 31); sg.material.opacity = (0.10 + flash * 0.14) * e; grains.forEach((s, i) => { const u = (t * 1.1 + i / 10) % 1; s.position.set(Math.sin(i * 7 + t) * 0.0016, (0.5 - 0.38 * u * u) * HK * 0.1, 0.002); s.material.opacity = sandNow < 0.985 ? 0.7 * e : 0; });
    hg.rotation.y = Math.sin(t * 0.4) * 0.12; scr.material.uniforms.uT.value = t; scr.material.uniforms.uK.value = 0.95 * e; tg.material.opacity = (0.22 + 0.05 * Math.sin(t * 2.2)) * e; tel.scale.setScalar(Math.max(0.0001, easeBack(clamp01((t - 0.9) / 0.6)) * e));
    seals.forEach((k) => {
      const s0 = easeBack(clamp01((t - 0.8 - k.i * 0.09) / 0.6)) * e; k.stamp = Math.max(0, k.stamp - dt * 1.8); let big = 1, ry = k.ry;
      if (k.state === 'out') { k.f = Math.min(1, k.f + dt / 0.6); const f = smooth(k.f); k.p.lerpVectors(k.from, FRONT, f); k.p.y += Math.sin(f * Math.PI) * 0.03; big = 1 + 0.75 * f; ry = k.ry * (1 - f) + Math.sin(t * 1.4) * 0.10 * f; } else if (k.state === 'back') { k.f = Math.min(1, k.f + dt / 0.8); const f = smooth(k.f); k.p.lerpVectors(k.from, k.home, f); k.p.y += Math.sin(f * Math.PI) * 0.05; big = 1.75 - 0.75 * f; ry = k.ry * f; if (k.f >= 1) k.state = 'home'; } else { k.p.copy(k.home); }
      k.o.position.copy(k.p); k.o.rotation.set(-0.12, ry, k.state === 'home' ? Math.sin(t * 1.2 + k.i * 1.6) * 0.022 : 0); k.o.scale.setScalar(Math.max(0.0001, s0 * big)); k.wax.scale.setScalar(MK * (1 + 0.9 * k.stamp)); k.gl.material.opacity = (k.verdict ? 0.30 : 0.12 + 0.11 * Math.sin(t * 2.3 + k.i * 1.1)) * s0;
    });
  });
  return { update: S.update };
}
