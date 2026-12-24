// portal — «باب تدخله»: two leaves of a door open in the paper itself and the reader looks down into a deep hall cut into the book.
// The walls carry the photographs of the door's scenes in brass frames: discovered ones in full colour, the others pale as old prints.
// The hole is real depth: an invisible mask writes depth over the paper around the opening, so the hall shows only through the opening.
import * as THREE from 'three';
import { ease, easeBack, clamp01, glow, sprite } from '../../kit.js?v=52';
import { brass, enamel, box, picture, many } from './atelier.js?v=52';
import { pictures, frame } from './museum.js?v=52';
import { CELL } from '../gallery.js?v=52';

const W = 0.5, D = 0.6, DEPTH = 0.85, UP = new THREE.Vector3(0, 1, 0);
const AR = (n) => String(n).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);

// One wall: painted plaster in the door's colour, a panelled walnut foot, brass picture rails, and light that comes up from the floor.
const wall = (w, h, col) => picture(Math.round(w * 1000), Math.round(h * 1000), (c, W, H) => {
  const hx = (a) => '#' + a.getHexString(), lite = col.clone().lerp(new THREE.Color(0xffffff), 0.52), mid = col.clone().lerp(new THREE.Color(0xffffff), 0.24), g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, hx(lite)); g.addColorStop(0.5, hx(mid)); g.addColorStop(1, hx(lite.clone().lerp(new THREE.Color(0xffe2ae), 0.6))); c.fillStyle = g; c.fillRect(0, 0, W, H);
  c.globalAlpha = 0.10; c.fillStyle = '#fff'; for (let x = 0; x < W; x += 28) c.fillRect(x, 0, 14, H); c.globalAlpha = 1;
  const f = H * 0.115, k = c.createLinearGradient(0, H - f, 0, H); k.addColorStop(0, '#8a5230'); k.addColorStop(1, '#5e3419'); c.fillStyle = k; c.fillRect(0, H - f, W, f); c.strokeStyle = 'rgba(255,214,150,.55)'; c.lineWidth = 3; const n = Math.max(2, Math.round(w / 0.12)), s = W / n; for (let i = 0; i < n; i++) c.strokeRect(i * s + 12, H - f + 18, s - 24, f - 34);
  const b = c.createLinearGradient(0, 0, 0, 14); b.addColorStop(0, '#ffe6a8'); b.addColorStop(0.5, '#c9973c'); b.addColorStop(1, '#8a6120'); [0, H - f - 8].forEach((y) => { c.save(); c.translate(0, y); c.fillStyle = b; c.fillRect(0, 0, W, 12); c.restore(); });
  const v = c.createLinearGradient(0, 0, W, 0); v.addColorStop(0, 'rgba(50,24,6,.36)'); v.addColorStop(0.14, 'rgba(50,24,6,0)'); v.addColorStop(0.86, 'rgba(50,24,6,0)'); v.addColorStop(1, 'rgba(50,24,6,.36)'); c.fillStyle = v; c.fillRect(0, 0, W, H);
});

export default function portal(ctx, door, color, at) {
  const doorCol = new THREE.Color(color);
  const root = new THREE.Group(); root.position.copy(at); root.visible = false;
  // ---- the mask around the opening (depth only, invisible)
  const shape = new THREE.Shape([new THREE.Vector2(-3, -3), new THREE.Vector2(3, -3), new THREE.Vector2(3, 3), new THREE.Vector2(-3, 3)]);
  shape.holes.push(new THREE.Path([new THREE.Vector2(-W / 2, -D / 2), new THREE.Vector2(-W / 2, D / 2), new THREE.Vector2(W / 2, D / 2), new THREE.Vector2(W / 2, -D / 2)]));
  const maskGeo = new THREE.ShapeGeometry(shape); maskGeo.rotateX(-Math.PI / 2);
  const mask = new THREE.Mesh(maskGeo, new THREE.MeshBasicMaterial({ colorWrite: false })); mask.position.y = 0.0004; mask.renderOrder = -20; root.add(mask);

  // ---- the hall
  const hall = new THREE.Group(); root.add(hall);
  const plain = (map) => new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, toneMapped: false }), wide = plain(wall(W, DEPTH, doorCol)), deep = plain(wall(D, DEPTH, doorCol)); deep.color.setScalar(0.93);
  [[W, [0, -DEPTH / 2, -D / 2], 0, wide], [D, [-W / 2, -DEPTH / 2, 0], Math.PI / 2, deep], [D, [W / 2, -DEPTH / 2, 0], -Math.PI / 2, deep], [W, [0, -DEPTH / 2, D / 2], Math.PI, wide]].forEach(([w, p, ry, m]) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, DEPTH), m); o.position.set(...p); o.rotation.y = ry; hall.add(o); });
  // a marble floor with the door's own star, and a brass lip around the opening
  const mc = '#' + doorCol.getHexString(), fl = picture(1000, 1200, (c, w, h) => { const t = 100; for (let y = 0; y < h; y += t) for (let x = 0; x < w; x += t) { c.fillStyle = (x + y) / t % 2 ? '#fbf3e0' : '#ecdcb8'; c.fillRect(x, y, t, t); } c.translate(w / 2, h / 2); const q = c.createRadialGradient(0, 0, 40, 0, 0, 560); q.addColorStop(0, 'rgba(255,222,150,.75)'); q.addColorStop(1, 'rgba(255,222,150,0)'); c.fillStyle = q; c.fillRect(-w / 2, -h / 2, w, h); c.fillStyle = '#fdf6e4'; c.strokeStyle = '#c9973c'; c.lineWidth = 12; c.beginPath(); c.arc(0, 0, 270, 0, 7); c.fill(); c.stroke(); for (const [r, s, f] of [[240, 0.52, mc], [170, 0.46, '#d9ab4c']]) { c.fillStyle = f; c.beginPath(); for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2 + (f === mc ? 0 : Math.PI / 8), k = i % 2 ? r * s : r; c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * k, Math.sin(a) * k); } c.closePath(); c.fill(); } c.fillStyle = '#fdf6e4'; c.beginPath(); c.arc(0, 0, 92, 0, 7); c.fill(); c.lineWidth = 8; c.stroke(); c.fillStyle = mc; c.font = '800 130px Tajawal, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(AR(door), 0, 10); });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshBasicMaterial({ map: fl, toneMapped: false })); floor.rotation.x = -Math.PI / 2; floor.position.y = -DEPTH; hall.add(floor);
  const lip = new THREE.Mesh(frame(W, D, { b: 0.012, d: 0.006, r: 0.006 }), brass()); lip.rotation.x = -Math.PI / 2; lip.position.y = 0.0006; root.add(lip);
  const sealGlow = glow(0xffd99a, 0.50, 0.5); sealGlow.position.set(0, -DEPTH + 0.02, 0); hall.add(sealGlow);
  const shaftGlow = glow(0xffe2ae, 0.8, 0.2); shaftGlow.position.set(0, -DEPTH * 0.55, 0); hall.add(shaftGlow);

  // ---- the frames: the door's pages on three walls, row after row going down
  const pages = ctx.doorPages(door) || [];
  const FW = 0.088, FH = 0.108, frames = [];
  const slots = [];
  for (let row = 0; row < 6; row++) {
    const y = -0.11 - row * 0.13;
    for (let i = 0; i < 4; i++) slots.push({ p: [-W / 2 + 0.002, y, -D / 2 + 0.09 + i * 0.14], ry: Math.PI / 2 });
    for (let i = 0; i < 3; i++) slots.push({ p: [-W / 2 + 0.11 + i * 0.14, y, -D / 2 + 0.002], ry: 0 });
    for (let i = 0; i < 4; i++) slots.push({ p: [W / 2 - 0.002, y, -D / 2 + 0.09 + i * 0.14], ry: -Math.PI / 2 });
  }
  const shown = pages.slice(0, slots.length), PH = FH * 0.74, PW = Math.min(FW * 1.12, PH * CELL.ratio), pics = pictures(door, shown, PW, PH), rims = many(frame(PW, PH, { b: 0.0050, d: 0.0040 }), brass(), Math.max(1, shown.length)), qt = new THREE.Vector3(); rims.instanceMatrix.setUsage(THREE.DynamicDrawUsage); hall.add(pics, rims);
  shown.forEach((p, i) => {
    const s = slots[i], f = new THREE.Mesh(new THREE.PlaneGeometry(FW + 0.02, FH), new THREE.MeshBasicMaterial({ visible: false })); f.position.set(...s.p); f.rotation.y = s.ry; hall.add(f); frames.push({ p, s, f });
    ctx.tap(f, () => {
      ctx.sfx.pop?.();
      ctx.ui.card({ tag: p.found ? 'اكتشفتها' : 'تنتظرك', title: p.title, body: p.found ? 'معلّقة على جدار هذا الباب، بين صفحاته التي عاشت أمامك.' : 'ما زالت في الظل. اكتشفها في الكتاب، وستضيء هنا في مكانها.', color: p.found ? 0xd4ad55 : 0xa98f5c });
    });
  });

  // ---- the two leaves of the door, in the door's colour with a gold edge; they open upward and lean back
  const leafMat = new THREE.MeshPhysicalMaterial({ color: doorCol, roughness: 0.26, clearcoat: 0.8, clearcoatRoughness: 0.2 });
  const leaves = [-1, 1].map((sd) => {
    const hinge = new THREE.Group(); hinge.position.set(sd * W / 2, 0.004, 0); root.add(hinge);
    const geo = new THREE.BoxGeometry(W / 2, 0.008, D);
    const m = new THREE.Mesh(geo, leafMat); m.position.x = -sd * W / 4; hinge.add(m);
    const gold = brass(), pale = enamel(doorCol.clone().lerp(new THREE.Color(0xffffff), 0.16).getHex(), { roughness: 0.25 });
    // both faces are panelled: one is seen while the door is shut, the other when it stands open
    [[1, 0.0052], [-1, -0.0052]].forEach(([, y]) => [[-0.205, 0.130], [0, 0.210], [0.205, 0.130]].forEach(([z, d]) => { const pn = box(W / 2 - 0.066, 0.005, d, 0.002, pale), tr = box(W / 2 - 0.056, 0.0032, d + 0.010, 0.0014, gold); pn.position.set(-sd * W / 4, y, z); tr.position.set(-sd * W / 4, y * 0.82, z); hinge.add(tr, pn); }));
    [[W / 2, 0.005, 0, D / 2], [W / 2, 0.005, 0, -D / 2], [0.005, D, -sd * W / 4, 0], [0.005, D, sd * W / 4, 0]].forEach(([w, d, x, z]) => { const b = box(w, 0.010, d, 0.002, gold); b.position.set(-sd * W / 4 + x, 0, z); hinge.add(b); });
    [0.011, -0.011].forEach((y) => { const knob = new THREE.Mesh(new THREE.SphereGeometry(0.0105, 24, 16), gold); knob.position.set(-sd * (W / 2 - 0.020), y, 0); hinge.add(knob); });
    return { hinge, sd };
  });
  const found = pages.filter((p) => p.found).length;
  const label = sprite(`الباب ${AR(door)}: ${AR(found)} من ${AR(pages.length)}`, 0.3, { size: 54, weight: 800, bg: 'rgba(253,250,243,.97)', border: '#d4ad55', pad: 16, radius: 30, shadow: false });
  label.position.set(0, 0.06, D / 2 + 0.06); root.add(label);

  let open = 0, target = 0;
  return {
    root,
    get isOpen() { return target === 1; },
    enter() { if (target === 1) return; target = 1; ctx.sfx.whoosh?.(); ctx.sfx.signature?.(door); },
    exit() { if (target === 0) return; target = 0; ctx.sfx.whoosh?.(); },
    update(t, dt) {
      open = THREE.MathUtils.damp(open, target, target ? 2.2 : 3.5, dt);
      root.visible = open > 0.002;
      if (!root.visible) return;
      const k = ease(clamp01(open * 1.15));
      leaves.forEach(({ hinge, sd }) => { hinge.rotation.z = -sd * k * Math.PI * 0.6; });
      hall.position.y = -0.02 * (1 - k); hall.scale.set(1, Math.max(k, 0.01), 1);
      sealGlow.material.opacity = 0.5 * k * (0.8 + 0.2 * Math.sin(t * 2.4)); shaftGlow.material.opacity = 0.16 * k;
      label.material.opacity = easeBack(clamp01((open - 0.5) * 2)); label.visible = open > 0.5;
pics.userData.time(t); frames.forEach(({ s: q }, i) => { const v = Math.max(1e-4, easeBack(clamp01(open * 1.6 - 0.4 - i * 0.012))); qt.set(0, 0, 0.0052).applyAxisAngle(UP, q.ry); pics.userData.put(i, q.p[0] + qt.x, q.p[1], q.p[2] + qt.z, 0, q.ry, 0, v); rims.userData.put(i, q.p[0] + qt.x * 0.4, q.p[1], q.p[2] + qt.z * 0.4, 0, q.ry, 0, v); }); pics.instanceMatrix.needsUpdate = rims.instanceMatrix.needsUpdate = true;
    },
  };
}
