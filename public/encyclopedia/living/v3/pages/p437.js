// A classroom that wakes up. You are the teacher: each decision moves the students, the desks and the sunlight itself.
import { THREE, scene, V, picture, font, spring, stag, easeBack, ease, clamp01, smooth, glow, toAr, contact, lay, sunlight, TAU, many } from '../lib/atelier.js?v=52';
import { models, image, painted, baked } from '../lib/model.js?v=52';

export const meta = { free: true, center: [0.5, 0.52], typeLabel: 'مشهد تمثيلي' };
const files = [models('class.bin.gz'), models('people.bin.gz')], shade = image('people.webp', { srgb: false }), dull = image('class-dull.webp'), sunny = image('class-sun.webp');
Promise.all([...files, shade.ready, dull.ready, sunny.ready]).catch(() => {});
const ROUNDS = [
  { q: 'الطلاب يتثاءبون أثناء الشرح…', o: [['أواصل الشرح حتى أنهي الدرس', -0.25, 'sleep'], ['أطرح سؤالاً يتحدّاهم', 0.2, 'hands'], ['أحوّل الدرس إلى نشاط جماعي بالأجهزة اللوحية', 0.4, 'groups']] },
  { q: 'طالب يسأل سؤالاً خارج الدرس…', o: [['أؤجّله إلى آخر الحصة', 0, 'wait'], ['أجعله مدخلاً لبحث جماعي', 0.3, 'search'], ['أتجاهله وأكمل', -0.3, 'sleep']] },
  { q: 'اقتربت نهاية الحصة…', o: [['اختبار ورقي سريع', 0.05, 'test'], ['يعرض كل فريق ما توصّل إليه', 0.35, 'present'], ['أعطيهم واجباً إضافياً', -0.2, 'sleep']] },
];
const TOPS = [0x2f8f8c, 0xe2a23a, 0xc9573f, 0x3f6ea8, 0x7b9a4a, 0x8a5a86], HAIR = [0x2c1f18, 0x4a2c1b, 0x1d1714, 0x5b3a22, 0x2a1d16, 0x3a261b], SKIN = [0xeab996, 0xd99f78, 0xf0c6a4, 0xc98c64, 0xe6b48e, 0xdba47e];
const SEATS = [[-0.125, 0.02], [0.005, 0.02], [0.135, 0.02], [-0.125, 0.15], [0.005, 0.15], [0.135, 0.15]], RING = [0.01, 0.035];

export default function build(ctx) {
  const S = scene(ctx, meta), g = S.g; let R = null, mood = 0.25, life = spring(6, 4.2), mode = 0, now = 0, round = 0, started = false, moveAt = -9, cheer = 0, boardAt = -1, boardKind = 0;
  lay(S, sunlight(1.3, 1.1, { turn: 0.3, tile: 0.9, k: 0.8 }), { delay: 0.1 }); lay(S, contact(0.78, 0.62, 0.62), { delay: 0.4 });
  const room = new THREE.Group(); room.position.y = 0.0145; g.add(room);

  // the board: chalk, then a living screen
  const chalk = picture(1024, 580, (x, w, h) => { const b = x.createLinearGradient(0, 0, w, h); b.addColorStop(0, '#2d5a48'); b.addColorStop(1, '#234838'); x.fillStyle = b; x.fillRect(0, 0, w, h); x.globalAlpha = 0.07; x.fillStyle = '#fff'; for (let i = 0; i < 26; i++) { x.save(); x.translate((i * 137) % w, (i * 89) % h); x.rotate(-0.3); x.fillRect(-120, -14, 240, 28); x.restore(); } x.globalAlpha = 0.93; x.fillStyle = '#f3efe4'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.direction = 'rtl'; x.font = font(170, 700); x.fillText('٢ + ٣ = ٥', w / 2, h * 0.52); });
  const screen = picture(1024, 580, () => {});
  const drawScreen = (k, kind) => screen.userData.redraw((x, w, h) => {
    const b = x.createLinearGradient(0, 0, w * 0.4, h); b.addColorStop(0, '#dff3fb'); b.addColorStop(1, '#a9dcf0'); x.globalAlpha = 1; x.fillStyle = b; x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(255,255,255,.75)'; x.beginPath(); x.roundRect(70, 60, w - 290, h - 120, 26); x.fill();
    ['#2f9f97', '#e2a23a', '#d35b43', '#4f82c4'].forEach((c, i) => { x.fillStyle = c; x.globalAlpha = clamp01(k * 5 - i); x.beginPath(); x.roundRect(w - 170, 76 + i * 112, 100, 84, 22); x.fill(); }); x.globalAlpha = 1; const cx = 70 + (w - 290) / 2, by = h - 105;
    if (kind === 2) { [0.45, 0.7, 0.95].forEach((v, i) => { const hh = 300 * v * smooth(k * 1.7 - i * 0.25); x.fillStyle = ['#e2a23a', '#4f82c4', '#2f9f97'][i]; x.beginPath(); x.roundRect(cx - 240 + i * 170, by - hh, 130, hh, 18); x.fill(); }); x.strokeStyle = '#d35b43'; x.lineWidth = 12; x.lineCap = 'round'; x.beginPath(); const q = smooth(k * 1.4 - 0.4); for (let i = 0; i <= 20 * q; i++) { const u = i / 20, px = cx - 220 + u * 440, py = by - 90 - 250 * Math.pow(u, 1.4); i ? x.lineTo(px, py) : x.moveTo(px, py); } x.stroke(); }
    else { const s = smooth(k * 1.5), top = by - 250 * s; x.fillStyle = '#7a5434'; x.beginPath(); x.ellipse(cx, by + 6, 120 * clamp01(k * 4), 20, 0, 0, TAU); x.fill(); x.strokeStyle = '#4d9a35'; x.lineWidth = 13; x.lineCap = 'round'; x.beginPath(); x.moveTo(cx, by); x.quadraticCurveTo(cx - 14, (by + top) / 2, cx, top); x.stroke();
      const lf = (px, py, a, L) => { x.save(); x.translate(px, py); x.rotate(a); const m = x.createLinearGradient(0, 0, L, 0); m.addColorStop(0, '#3f8f2c'); m.addColorStop(1, '#8fd05a'); x.fillStyle = m; x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(L * 0.4, -L * 0.42, L, 0); x.quadraticCurveTo(L * 0.4, L * 0.42, 0, 0); x.fill(); x.strokeStyle = 'rgba(255,255,255,.55)'; x.lineWidth = 4; x.beginPath(); x.moveTo(8, 0); x.lineTo(L * 0.85, 0); x.stroke(); x.restore(); };
      const l1 = smooth(k * 2 - 0.55), l2 = smooth(k * 2 - 0.85), l3 = smooth(k * 2 - 1); if (l1 > 0) lf(cx - 4, by - 110 * s, -2.65, 170 * l1); if (l2 > 0) lf(cx, by - 150 * s, -0.45, 185 * l2); if (l3 > 0) { lf(cx, top + 4, -2.2, 120 * l3); lf(cx, top + 4, -0.95, 125 * l3); } }
  });
  const bg = new THREE.PlaneGeometry(0.23, 0.13), old = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ map: chalk, toneMapped: false })), live = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ map: screen, toneMapped: false, transparent: true, opacity: 0 }));
  old.position.set(0.052, 0.152, -0.2046); live.position.set(0.052, 0.152, -0.2042); room.add(old, live);
  const halo = glow(0xbfeaff, 0.30, 0); halo.position.set(0.052, 0.152, -0.196); room.add(halo);

  // sunbeams with dust
  const beamG = new THREE.BufferGeometry(), bp = [], ba = []; [[-0.109], [0.018], [0.145]].forEach(([z]) => { const x0 = -0.275, y0 = 0.08, y1 = 0.22, w = 0.05, L = 0.36, dy = -0.6 * L, dz = -0.14 * L; for (const s of [-1, 1]) { const a = [x0, y1, z + s * w], b = [x0, y0, z + s * w], c = [x0 + (y0 - 0.005) / 0.6, 0.004, z + s * w - 0.14 * (y0 / 0.6)], d = [x0 + L, y1 + dy, z + s * w + dz]; bp.push(...a, ...b, ...c, ...a, ...c, ...d); ba.push(1, 1, 0.12, 1, 0.12, 0.05); } const a = [x0, y1, z - w], b = [x0, y1, z + w], c = [x0 + L, y1 + dy, z + w + dz], d = [x0 + L, y1 + dy, z - w + dz]; bp.push(...a, ...b, ...c, ...a, ...c, ...d); ba.push(1, 1, 0.05, 1, 0.05, 0.05); });
  beamG.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); beamG.setAttribute('a', new THREE.Float32BufferAttribute(ba, 1));
  const beams = new THREE.Mesh(beamG, new THREE.ShaderMaterial({ uniforms: { uK: { value: 0 } }, vertexShader: 'attribute float a; varying float vA; void main() { vA = a; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform float uK; varying float vA; void main() { gl_FragColor = vec4(1.0, 0.80, 0.48, vA * vA * 0.17 * uK); }', transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false })); beams.renderOrder = 6; room.add(beams);
  const ND = 70, dust = new THREE.BufferGeometry(), dp = new Float32Array(ND * 3), dr = Array.from({ length: ND }, () => [Math.random(), Math.random(), Math.random(), 0.4 + Math.random()]); dust.setAttribute('position', new THREE.BufferAttribute(dp, 3)); const dots = new THREE.Points(dust, new THREE.PointsMaterial({ color: 0xffe2a8, size: 0.0032, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); dots.frustumCulled = false; dots.renderOrder = 7; room.add(dots);

  const kids = []; let teacher = null, spark = null;
  function arms(M, geoU, geoF, pal, sx, sy, sz, L) { return [-1, 1].map((k) => { const sh = new THREE.Group(); sh.position.set(k * sx, sy, sz); const el = new THREE.Group(); el.position.y = -L; sh.add(painted(M[geoU], pal, { ao: shade.texture }), el); el.add(painted(M[geoF], pal, { ao: shade.texture })); sh.rotation.order = 'ZXY'; return { sh, el, k, rx: -0.7, ex: -0.8, rz: k * 0.1 }; }); }
  function furnish([C, M]) {
    R = baked(C.room, dull.texture, sunny.texture); room.add(R);
    const catcher = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.43), new THREE.ShadowMaterial({ color: 0x2a1808, opacity: 0.38 })); catcher.rotation.x = -Math.PI / 2; catcher.position.set(0.008, 0.0044, 0.008); catcher.receiveShadow = true; room.add(catcher);
    SEATS.forEach(([x, z], i) => {
      const u = new THREE.Group(), pal = [SKIN[i], HAIR[i], TOPS[i], [0x33425a, 0x4a4038, 0x2d3a45][i % 3], 0x2a2320, 0xf6f1e6, 0xe2b071, 0xcfd2d6, 0x2f8a88, 0xe9b23f], P = (n) => painted(M[n], pal, { ao: shade.texture });
      const desk = P('wedge'); desk.position.z = 0.034; const kid = new THREE.Group(); kid.position.z = 0.112; kid.rotation.y = Math.PI; const torso = new THREE.Group(); const chair = P('chair'); kid.add(chair, P('student')); const head = P('head' + [0, 1, 0, 2, 0, 1][i]); head.position.y = 0.081; const as = arms(M, 'uarm', 'farm', pal, 0.0135, 0.0745, 0, 0.017); kid.add(head, ...as.map((a) => a.sh));
      const tab = P('tablet'); tab.position.set(0, 0.0635, 0.058); const face = new THREE.Mesh(new THREE.PlaneGeometry(0.0175, 0.0125), new THREE.MeshBasicMaterial({ color: [0x8fe0ff, 0xffd98a, 0xffb199, 0xa9c8ff, 0xc9ef9a, 0xe6b6ff][i], toneMapped: false })); face.rotation.x = -Math.PI / 2; face.position.y = 0.0017; tab.add(face); const bk = P('book'); bk.position.set(0.008, 0.0635, 0.066); bk.rotation.y = 0.12 * (i % 3 - 1);
      const orb = glow(0xffc94d, 0.05, 0); orb.position.set(0, 0.145, 0.112); u.add(desk, kid, tab, bk, orb); room.add(u);
      kids.push({ u, kid, head, as, tab, bk, orb, i, eng: 0.25, e: 0.25, up: 0, upTo: 0, from: V(x, 0, z - 0.112), to: V(x, 0, z - 0.112), a0: 0, a1: 0, ph: i * 1.7, nod: 0, tb: 0 });
    });
    const pal = [0xeebf9c, 0x5e3520, 0x2f4f86, 0x243a60, 0x1e1a1a, 0xf6f1e6, 0xdca868, 0xcfd2d6, 0x2f8a88, 0xe9b23f], P = (n) => painted(M[n], pal, { ao: shade.texture });
    const t = new THREE.Group(); t.add(P('teacher')); const h = P('head2'); h.position.y = 0.1235; t.add(h); const as = arms(M, 'tuarm', 'tfarm', pal, 0.015, 0.115, 0, 0.021); as.forEach((a) => t.add(a.sh)); const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.0007, 0.0012, 0.062, 8).translate(0, -0.031, 0), new THREE.MeshStandardMaterial({ color: 0xcaa15a, roughness: 0.4 })); stick.position.y = -0.022; stick.rotation.x = -0.25; as[0].el.add(stick);
    t.position.set(0.212, 0.0042, -0.14); t.rotation.y = -0.5; room.add(t); teacher = { g: t, h, as, to: V(0.212, 0.0042, -0.14), ry: -0.5, point: 1 };
    spark = new THREE.Group(); spark.position.set(RING[0], 0.115, RING[1]); const globe = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(0.026, 1)), new THREE.LineBasicMaterial({ color: 0x5fdcff, transparent: true, opacity: 0.9, toneMapped: false })); spark.add(globe, glow(0x8fe6ff, 0.12, 0.9)); spark.scale.setScalar(0.0001); room.add(spark); spark.userData.k = 0;
    kids.forEach((k) => ctx.tap(k.kid, () => { ctx.sfx.pop?.(); k.up = 1.2; k.nod = 1; })); ctx.tap(teacher.g, () => { ctx.sfx.pop?.(); teacher.wave = 1; ctx.ui.toast('أنت المعلّم: اختر تصرّفك'); });
  }
  Promise.all([...files, shade.ready, dull.ready, sunny.ready]).then((r) => furnish(r)).catch(() => ctx.ui.toast('تعذّر تحميل المشهد. تأكد من الاتصال.'));

  function ask() { const r = ROUNDS[round]; ctx.ui.card({ tag: `الموقف ${toAr(round + 1)} من ٣`, title: r.q, body: 'اختر تصرّف المعلّم، وراقب الطلاب.', color: 0xc2457a }); ctx.ui.choices(r.o.map(([label, delta, fx]) => ({ label, onPick: () => choose(delta, fx) }))); if (round === 1 && kids[4]) { kids[4].up = 3; } }
  function choose(delta, fx) {
    mood = clamp01(mood + delta); ctx.sfx[delta > 0 ? 'good' : delta < 0 ? 'bad' : 'tap']?.(); ctx.ui.choices([]); ctx.ui.hideCard();
    kids.forEach((k, i) => { k.eng = clamp01(mood + (i % 2 ? 0.06 : -0.05) + (fx === 'sleep' ? -0.1 : 0)); k.up = 0; k.nod = delta > 0 ? 1 : 0; });
    if (fx === 'hands') { boardAt = now; boardKind = 1; kids.forEach((k, i) => setTimeout(() => { k.up = 2.6; }, 250 + i * 130)); }
    if (fx === 'groups') { mode = 1; moveAt = now; boardAt = now + 0.9; boardKind = 1; kids.forEach((k, i) => { k.from.copy(k.u.position); k.a0 = k.u.rotation.y; const a = i * TAU / 6 + TAU / 12; k.to.set(RING[0], 0, RING[1]); k.a1 = a > Math.PI ? a - TAU : a; k.tb = 1; }); teacher?.to.set(0.2, 0.0042, -0.1); }
    if (fx === 'search') { if (spark) spark.userData.k = 1; kids.forEach((k, i) => setTimeout(() => { k.up = 0.9; }, i * 110)); S.burst(V(RING[0], 0.15, RING[1]), 0x8fe6ff, 26, 0.35, 0.026); }
    if (fx === 'present') { boardAt = now; boardKind = 2; cheer = 3.2; S.burst(V(0.05, 0.2, -0.16), 0xffd27a, 40, 0.5, 0.034); kids.forEach((k, i) => setTimeout(() => S.burst(k.orb.getWorldPosition(V()).applyMatrix4(g.matrixWorld.clone().invert()), TOPS[i], 10, 0.3, 0.024), i * 140)); }
    if (fx === 'test') kids.forEach((k) => { k.nod = 0; }); round += 1; setTimeout(round < ROUNDS.length ? ask : finish, 2300);
  }
  function finish() {
    const good = mood > 0.7;
    ctx.ui.card({ tag: good ? 'فصل تفاعلي ✦' : 'جرّب مرة أخرى', title: good ? 'صار فصلك تفاعلياً' : 'ما زال الملل حاضراً', body: 'التفاعلية تقلّل الملل وتزيد رغبة الطالب في التعلّم والبحث عن المعلومات. ويتطلّب التعلّم التفاعلي بنية تحتية تكنولوجية، ومصادر إلكترونية، وتنمية مهنية، وبناء قدرات المعلمين والإداريين، ومتابعة وتقييماً.', color: good ? 0xd4ad55 : 0x8fa6b5 }); ctx.ui.done();
    ctx.ui.choices([{ label: '⟲ أعد المشهد', primary: true, onPick: () => { round = 0; mood = 0.25; boardAt = -1; boardKind = 0; if (spark) spark.userData.k = 0; teacher?.to.set(0.212, 0.0042, -0.14); kids.forEach((k) => { k.eng = 0.25; k.tb = 0; k.up = 0; k.from.copy(k.u.position); k.a0 = k.u.rotation.y; k.to.set(SEATS[k.i][0], 0, SEATS[k.i][1] - 0.112); k.a1 = 0; }); mode = 0; moveAt = now; ask(); } }]);
  }
  ctx.ui.hud('أنت المعلّم: قراراتك تغيّر الفصل');

  let since = 0; const D = THREE.MathUtils.damp;
  S.loop((t, dt, e) => {
    now = t; if (!R) { room.visible = false; return; } room.visible = true; since += dt; const born = stag(since, 0.1, 1.1, easeBack) * e; room.scale.set(Math.max(0.001, 0.6 + 0.4 * born), Math.max(0.001, born), Math.max(0.001, 0.6 + 0.4 * born));
    if (!started && since > 2.4) { started = true; ask(); }
    life.to = smooth((mood - 0.22) / 0.62); const L = clamp01(life.step(dt)); R.userData.set(L); beams.material.uniforms.uK.value = L * (0.85 + 0.15 * Math.sin(t * 0.8)) * e; dots.material.opacity = 0.9 * L * e;
    if (L > 0.02) { for (let i = 0; i < ND; i++) { const r = dr[i], u = (r[0] + t * 0.012 * r[3]) % 1; dp[i * 3] = -0.27 + u * 0.36; dp[i * 3 + 1] = 0.21 - u * 0.19 + (r[1] - 0.5) * 0.09 + Math.sin(t * 0.6 + i) * 0.006; dp[i * 3 + 2] = -0.15 + r[2] * 0.33 + Math.cos(t * 0.4 + i) * 0.006; } dust.attributes.position.needsUpdate = true; }
    const bk = boardAt >= 0 ? clamp01((t - boardAt) / 2.2) : 0; if (boardAt >= 0 && t - boardAt > 0 && t - boardAt < 2.4) drawScreen(bk, boardKind); live.material.opacity = D(live.material.opacity, boardAt >= 0 && t > boardAt ? 1 : 0, 6, dt); halo.material.opacity = live.material.opacity * 0.22 * e; old.material.color.setScalar(0.72 + 0.28 * L);
    const m = clamp01((t - moveAt) / 1.7); cheer = Math.max(0, cheer - dt);
    for (const k of kids) {
      const q = smooth(clamp01(m * 1.35 - k.i * 0.06)); k.u.position.lerpVectors(k.from, k.to, q); k.u.rotation.y = k.a0 + (k.a1 - k.a0) * q; k.u.position.y = 0.0042 + Math.sin(q * Math.PI) * 0.035; const pop = stag(since, 0.7 + k.i * 0.12, 0.8, easeBack); k.u.scale.setScalar(Math.max(0.0001, pop));
      k.e = D(k.e, k.eng, 2.6, dt); k.up = Math.max(0, k.up - dt); k.nod = Math.max(0, k.nod - dt * 0.5); const E = k.e, hop = cheer > 0 ? Math.abs(Math.sin(t * 7 + k.ph)) : 0, raise = k.up > 0 ? 1 : 0; k.upK = D(k.upK || 0, raise, 7, dt);
      k.kid.position.y = hop * 0.006; const bored = 1 - smooth(E * 2.2), look = Math.sin(t * 0.7 + k.ph) * 0.28 * E;
      k.head.rotation.x = D(k.head.rotation.x, bored * (0.62 + 0.06 * Math.sin(t * 0.9 + k.ph)) - 0.1 * E + 0.12 * k.nod * Math.sin(t * 9) + (k.tb ? 0.2 * (0.5 + 0.5 * Math.sin(t * 0.6 + k.ph)) : 0) - k.upK * 0.15, 6, dt); k.head.rotation.y = look; k.head.rotation.z = bored * 0.26 * (k.i % 2 ? 1 : -1);
      k.as.forEach((a, j) => { const up = j === (k.i % 2) ? k.upK : cheer > 0 ? 1 : 0; const type = k.tb ? Math.sin(t * 8 + j * 2 + k.ph) * 0.06 : 0; a.rx = D(a.rx, up ? -2.95 + 0.12 * Math.sin(t * 8 + k.ph) : -0.72 - bored * 0.25 + type, 8, dt); a.ex = D(a.ex, up ? -0.12 : -0.78 - type - bored * 0.25, 8, dt); a.sh.rotation.set(a.rx, 0, a.k * (up ? -0.06 : 0.12) - a.k * bored * 0.16); a.el.rotation.x = a.ex; });
      const tk = k.tabK = D(k.tabK || 0, k.tb, 5, dt); k.tab.scale.setScalar(Math.max(0.0001, tk)); k.tab.children[0].material.color.offsetHSL(0, 0, 0); k.bk.scale.setScalar(Math.max(0.0001, 1 - tk));
      k.orb.material.opacity = smooth(E * 1.5 - 0.45) * (0.6 + 0.25 * Math.sin(t * 3 + k.ph)) * e; k.orb.scale.setScalar(0.03 + 0.035 * E); k.orb.position.y = 0.143 + 0.004 * Math.sin(t * 2 + k.ph) + hop * 0.006;
    }
    if (teacher) { const T = teacher, sp = T.g.position.distanceTo(T.to); T.g.position.x = D(T.g.position.x, T.to.x, 2, dt); T.g.position.z = D(T.g.position.z, T.to.z, 2, dt); T.g.position.y = 0.0042 + (sp > 0.004 ? Math.abs(Math.sin(t * 9)) * 0.0035 : 0); T.wave = Math.max(0, (T.wave || 0) - dt * 0.6); T.g.scale.setScalar(Math.max(0.0001, stag(since, 1.3, 0.8, easeBack))); T.g.rotation.y = D(T.g.rotation.y, mode ? -0.9 : -0.5, 3, dt) + Math.sin(t * 0.5) * 0.02; T.h.rotation.y = Math.sin(t * 0.6) * 0.3; T.h.rotation.x = 0.06 + 0.05 * Math.sin(t * 1.3);
      const pt = 0.5 + 0.5 * Math.sin(t * 0.8); T.as[0].sh.rotation.set(-1.25 - 0.18 * pt, 0, -0.95); T.as[0].el.rotation.x = -0.25; T.as[1].sh.rotation.set(-0.25 - 0.35 * Math.sin(t * 1.1) * (0.4 + L * 0.6) - (T.wave > 0 ? 2.4 : 0), 0, 0.16); T.as[1].el.rotation.x = -0.9; }
    if (spark) { const s = spark.userData; s.s = D(s.s || 0, s.k, 4, dt); spark.scale.setScalar(Math.max(0.0001, s.s)); spark.rotation.y = t * 0.8; spark.position.y = 0.118 + Math.sin(t * 1.6) * 0.004; }
  });
  return { update: S.update };
}
