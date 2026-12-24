// The technology tree: living leaves above, copper circuits below. Every medallion you open sends light down to the roots.
import { THREE, scene, V, picture, font, spring, stag, easeBack, clamp01, smooth, glow, contact, lay, sunlight, TAU, brass, enamel, chain, words } from '../lib/atelier.js?v=53';
import { models, image, baked, wires } from '../lib/model.js?v=53';

export const meta = { free: true, center: [0.44, 0.66], typeLabel: 'صورة تفاعلية' };
const file = models('tree.bin.gz'), bark = image('tree-wood.webp'), leaf = image('tree-leaves.webp'); Promise.all([file, bark.ready, leaf.ready]).catch(() => {});
const GROUPS = {
  proc: { name: 'عمليات', title: 'التكنولوجيا كعمليات (Processes)', c: 0x1fa5a0, d: 'التطبيق المنظّم للمعرفة العلمية. هنا التكنولوجيا طريقة وخطوات منظّمة، لا جهاز.' },
  prod: { name: 'نواتج', title: 'التكنولوجيا كنواتج (Products)', c: 0x2a7fd0, d: 'الأدوات والأجهزة والمواد الناتجة عن تطبيق المعرفة العلمية.' },
  both: { name: 'معاً', title: 'التكنولوجيا عمليةً ونواتجَ معاً', c: 0xd4972f, d: 'تجمع الطريقة والأداة، مثل تقنيات الحاسوب التعليمي وما يقدّمه من برامج علمية منظّمة وهادفة.' },
};
const FRUIT = [
  { at: [-1.86, 2.2, 0.75], g: 'proc', n: 'الضبط والتنظيم', i: 'tune' }, { at: [-1.18, 1.6, 1.45], g: 'both', n: 'الحاسوب التعليمي وبرامجه', i: 'laptop' }, { at: [-0.42, 2.25, 1.72], g: 'prod', n: 'الهاتف الذكي', i: 'phone' },
  { at: [0.46, 1.55, 1.78], g: 'prod', n: 'الحاسوب المكتبي', i: 'desk' }, { at: [1.16, 2.2, 1.42], g: 'prod', n: 'المعالج والذاكرة', i: 'chip' }, { at: [1.88, 1.65, 0.72], g: 'proc', n: 'القياس والتقويم', i: 'gauge' },
];
function icon(x, k) {
  x.strokeStyle = '#fffaf0'; x.fillStyle = '#fffaf0'; x.lineWidth = 13; x.lineCap = x.lineJoin = 'round'; const L = (...p) => { x.beginPath(); p.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.stroke(); }, R = (a, b, w, h, r = 12) => { x.beginPath(); x.roundRect(a, b, w, h, r); x.stroke(); }, D = (a, b, r) => { x.beginPath(); x.arc(a, b, r, 0, TAU); x.fill(); };
  if (k === 'tune') [[-55, -20], [0, 28], [55, -34]].forEach(([a, b]) => { L([a, -72], [a, 72]); x.beginPath(); x.arc(a, b, 19, 0, TAU); x.fill(); });
  if (k === 'gauge') { x.beginPath(); x.arc(0, 22, 76, Math.PI * 0.95, Math.PI * 2.05); x.stroke(); L([0, 22], [38, -26]); D(0, 22, 15); for (const a of [-2.6, -2.1, -1.57, -1.05, -0.55]) L([Math.cos(a) * 52, 22 + Math.sin(a) * 52], [Math.cos(a) * 58, 22 + Math.sin(a) * 58]); }
  if (k === 'phone') { R(-42, -80, 84, 160, 20); L([-12, 58], [12, 58]); D(0, -14, 20); }
  if (k === 'chip') { R(-48, -48, 96, 96, 14); R(-20, -20, 40, 40, 6); for (const s of [-28, 0, 28]) { L([s, -76], [s, -54]); L([s, 54], [s, 76]); L([-76, s], [-54, s]); L([54, s], [76, s]); } }
  if (k === 'desk') { R(-78, -66, 156, 104, 14); L([0, 38], [0, 66]); L([-38, 68], [38, 68]); L([-48, 8], [-22, -20], [2, 2], [44, -38]); }
  if (k === 'laptop') { R(-62, -58, 124, 88, 12); L([-86, 56], [86, 56]); L([-20, -30], [-40, -13], [-20, 4]); L([20, -30], [40, -13], [20, 4]); }
}
export default function build(ctx) {
  const S = scene(ctx, meta), g = S.g, found = new Set(); let W = null, Lf = null, T = null, since = 0, glad = 0, done = false; const hud = () => `عمليات ${found.has('proc') ? '●' : '○'}   ·   نواتج ${found.has('prod') ? '●' : '○'}   ·   معاً ${found.has('both') ? '●' : '○'}`;
  const dapple = sunlight(1.15, 0.95, { kind: 0, turn: -0.3, tile: 1.3, k: 0.9 }); lay(S, dapple, { delay: 0.8 }); lay(S, contact(0.5, 0.42, 0.7), { delay: 0.2 });
  const tree = new THREE.Group(); g.add(tree);
  const coin = new THREE.CylinderGeometry(0.0345, 0.0345, 0.006, 48).rotateX(Math.PI / 2), rimG = new THREE.TorusGeometry(0.0345, 0.0034, 12, 56), faceG = new THREE.CircleGeometry(0.0315, 48), metal = brass();
  const fruits = FRUIT.map((f, i) => {
    const G = GROUPS[f.g], h = new THREE.Group(); h.position.set(f.at[0] * 0.1, (f.at[1] + 0.36) * 0.1, f.at[2] * 0.1); g.add(h); const link = chain(V(0, 0, 0), V(0, -0.028, 0), metal); h.add(link);
    const c = new THREE.Group(); c.position.y = -0.066; h.add(c); const body = new THREE.Mesh(coin, enamel(G.c)); body.castShadow = true; c.add(body, new THREE.Mesh(rimG, metal));
    const face = (draw) => picture(256, 256, (x, w, hh) => { const q = new THREE.Color(G.c), b = x.createRadialGradient(90, 70, 10, 128, 128, 150); b.addColorStop(0, '#' + q.clone().lerp(new THREE.Color(0xffffff), 0.42).getHexString()); b.addColorStop(0.6, '#' + q.getHexString()); b.addColorStop(1, '#' + q.clone().multiplyScalar(0.62).getHexString()); x.fillStyle = b; x.fillRect(0, 0, w, hh); x.strokeStyle = 'rgba(255,240,205,.55)'; x.lineWidth = 4; x.beginPath(); x.arc(128, 128, 112, 0, TAU); x.stroke(); x.translate(128, 128); draw(x); x.setTransform(1, 0, 0, 1, 0, 0); });
    const a = new THREE.Mesh(faceG, new THREE.MeshStandardMaterial({ map: face((x) => icon(x, f.i)), roughness: 0.28, envMapIntensity: 0.7 })), b = new THREE.Mesh(faceG, new THREE.MeshStandardMaterial({ map: face((x) => { x.fillStyle = '#fffaf0'; x.font = font(62, 800); x.textAlign = 'center'; x.textBaseline = 'middle'; x.direction = 'rtl'; x.fillText(G.name, 0, 6); }), roughness: 0.28, envMapIntensity: 0.7 })); a.position.z = 0.0036; b.position.z = -0.0036; b.rotation.y = Math.PI; c.add(a, b);
    const halo = glow(0xffd98a, 0.15, 0); halo.position.set(0, -0.066, -0.012); h.add(halo); const tag = words(f.n, 0.14, { border: G.c }); tag.position.set(0, -0.125, 0.012); tag.visible = false; h.add(tag);
    const it = { f, G, h, c, halo, tag, open: false, at: -9, turn: spring(4.5, 3.2), k: 0 }; const hit = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), new THREE.MeshBasicMaterial({ visible: false })); hit.position.y = -0.066; h.add(hit); ctx.tap(hit, () => tap(i)); return it;
  });
  Promise.all([file, bark.ready, leaf.ready]).then(([M]) => {
    W = baked(M.wood, bark.texture, null, { gain: 1.5 }); Lf = baked(M.leaves, leaf.texture, null, { sway: 0.004, gain: 1.45, side: THREE.DoubleSide }); T = wires(M.traces); tree.add(W, Lf, T);
  }).catch(() => ctx.ui.toast('تعذّر تحميل المشهد. تأكد من الاتصال.'));
  // light that travels from an opened medallion down to the roots, and leaves that fall
  const NL = 26, fall = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.014, 0.022, 1, 2), new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, roughness: 0.6 }), NL), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), one = V(1, 1, 1), tint = [0x7cbf3c, 0xb6d94c, 0x5aa832]; const fd = Array.from({ length: NL }, (_, i) => { fall.setColorAt(i, new THREE.Color(tint[i % 3])); return { x: (Math.random() - 0.5) * 0.36, z: (Math.random() - 0.4) * 0.26, o: Math.random(), s: 0.05 + Math.random() * 0.05, a: Math.random() * TAU }; }); fall.frustumCulled = false; g.add(fall);
  const crown = glow(0xffe08a, 0.75, 0); crown.position.set(0, 0.32, -0.02); g.add(crown); let quote = null, quoteAt = -9;
  function tap(i) {
    const f = fruits[i]; found.add(f.f.g); if (!f.open) { f.open = true; f.at = S.now; f.tag.visible = true; } f.turn.to += Math.PI; ctx.sfx.good?.(); glad = 1; S.burst(f.h.position.clone().add(V(0, -0.066, 0.02)), f.G.c, 22, 0.32, 0.026);
    ctx.ui.card({ tag: f.f.n, title: f.G.title, body: f.G.d, color: f.G.c }); ctx.ui.hud(hud());
    if (found.size === 3 && !done) { done = true; quoteAt = S.now + 0.9; setTimeout(() => { quote = words('التكنولوجيا ليست مجرد امتلاك أدوات وأجهزة،\nبل أفكار وُجدت لحلّ المشكلات', 0.5, { size: 44, dark: true }); quote.position.set(0.05, 0.52, 0); quote.scale.setScalar(0.0001); g.add(quote); S.burst(V(0, 0.36, 0), 0xffd27a, 46, 0.55, 0.036); ctx.sfx.chime?.(); ctx.ui.done(); }, 900); }
  }
  ctx.ui.hud('اكتشف المعاني الثلاثة للتكنولوجيا');
  S.loop((t, dt, e) => {
    if (!W) return; since += dt; glad = Math.max(0, glad - dt * 0.5); const grow = stag(since, 0.05, 1.7, (x) => 1 - Math.pow(1 - clamp01(x), 3)) * e, crownK = stag(since, 0.9, 1.4, easeBack) * e;
    W.scale.set(Math.max(0.001, 0.55 + 0.45 * grow), Math.max(0.001, grow), Math.max(0.001, 0.55 + 0.45 * grow)); T.scale.copy(W.scale); Lf.scale.setScalar(Math.max(0.0001, crownK)); Lf.position.y = 0.2 * (1 - crownK); Lf.userData.time(t); T.userData.time(t); const all = done ? smooth((t - quoteAt) / 1.6) : 0; Lf.userData.gain(1.12 + 0.2 * glad + 0.2 * all + 0.05 * Math.sin(t * 1.3)); W.userData.gain(1.45 + 0.25 * all);
    let sum = 0; fruits.forEach((f, i) => { const k = stag(since, 1.9 + i * 0.13, 0.7, easeBack) * e; f.h.scale.setScalar(Math.max(0.0001, k)); f.h.rotation.z = Math.sin(t * 1.1 + i * 1.3) * 0.05; f.h.rotation.x = Math.sin(t * 0.8 + i) * 0.03; f.c.rotation.y = f.turn.step(dt) + Math.sin(t * 0.9 + i) * 0.14; f.k = f.open ? smooth((t - f.at) / 1.8) : 0; sum += f.k; T.userData.on(i, f.k); f.halo.material.opacity = (f.open ? 0.55 : 0.16 + 0.12 * Math.sin(t * 2.4 + i)) * e; const q = f.open ? stag(t, f.at + 0.15, 0.5, easeBack) * e : 0; f.tag.scale.set(0.14 * q + 0.0001, 0.14 * f.tag.userData.aspect * q + 0.0001, 1); });
    T.userData.on(6, clamp01(sum / 3)); crown.material.opacity = (0.06 * clamp01(sum / 6) + 0.16 * all) * e;
    for (let i = 0; i < NL; i++) { const f = fd[i], p = (f.o + t * f.s) % 1, y = 0.36 * (1 - p); E.set(t * 1.6 + f.a, t * 0.9 + f.a, Math.sin(t * 2 + f.a)); M4.compose(V(f.x + Math.sin(t * 1.2 + f.a) * 0.03, Math.max(0.002, y), f.z + Math.cos(t + f.a) * 0.02), Q.setFromEuler(E), one.setScalar(Math.max(0.0001, crownK * Math.min(1, p * 8) * Math.min(1, (1 - p) * 10)))); fall.setMatrixAt(i, M4); } fall.instanceMatrix.needsUpdate = true;
    if (quote) { const k = stag(t, quoteAt, 0.8, easeBack) * e; quote.scale.set(0.5 * k + 0.0001, 0.5 * quote.userData.aspect * k + 0.0001, 1); quote.position.y = 0.52 + Math.sin(t * 1.4) * 0.005; }
  });
  return { update: S.update };
}
