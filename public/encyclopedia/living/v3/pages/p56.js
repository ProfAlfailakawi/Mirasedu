// A walnut television that receives a century: each channel is an era, and today's channel does not stay inside the glass.
import { THREE, setSpr, scene, V, picture, font, spring, stag, easeBack, clamp01, smooth, glow, toAr, contact, lay, sunlight, TAU, brass, wood, plaque, box, mesh, detail, mergeGeometries } from '../lib/atelier.js?v=52';
import { models, image } from '../lib/model.js?v=52';

export const meta = { free: true, center: [0.56, 0.42], typeLabel: 'آلة زمن' };
const file = models('tv.bin.gz'), skin = image('tv-body.webp'), knobT = image('tv-knob.webp'), film = image('eras.webp'); Promise.all([file, skin.ready, knobT.ready, film.ready]).catch(() => {});
const ERAS = [
  { y: 'العشرينيات', t: 'المذياع التعليمي', d: 'بدأت الإذاعة تنقل الدروس إلى المدارس والبيوت؛ الصوت وحده يحمل المعرفة.', c: 0xffb45c },
  { y: 'الخمسينيات', t: 'التلفزيون التعليمي', d: 'صار الدرس صوتاً وصورة معاً، وانتشرت برامج التلفزيون التعليمي.', c: 0xdfe8ee },
  { y: 'الستينيات', t: 'التعليم المبرمج', d: 'آلات التعليم والتعليم بمساعدة الحاسوب: خطوات صغيرة، وتغذية راجعة فورية.', c: 0xf2c879 },
  { y: 'التسعينيات', t: 'الإنترنت والتعليم عن بعد', d: 'خرج الدرس من جدران الصف إلى الشبكة، وتوسّع التعليم عن بعد.', c: 0x8fc4ff },
  { y: 'العقد الثاني من الألفية', t: 'التعلّم بالأجهزة المتنقلة', d: 'صار الدرس في الجيب؛ يتعلّم الطالب حيث كان ومتى شاء.', c: 0xa9e2ff },
  { y: 'اليوم', t: 'الواقع المعزّز', d: 'والآن… الصفحة التي بين يديك تصحو أمامك.', c: 0xffd27a },
];
export default function build(ctx) {
  const S = scene(ctx, meta), g = S.g; let era = 0, prev = 0, sw = -9, since = 0, ready = false, started = false, finished = false, turn = spring(26, 5), fine = 0;
  lay(S, sunlight(1.25, 1.05, { turn: 0.5, tile: 0.9, k: 0.85 }), { delay: 0.2 }); lay(S, contact(0.44, 0.24, 0.85), { delay: 0.1 });
  const tv = new THREE.Group(); tv.position.z = -0.03; g.add(tv);
  // the picture tube: film grain, scan lines, a rolling frame when the channel turns
  const U = { uF: { value: film.texture }, uA: { value: 0 }, uB: { value: 0 }, uS: { value: 0 }, uT: { value: 0 }, uOn: { value: 0 }, uL: { value: new THREE.Vector3(-0.4, 0.7, 0.6) } };
  const tube = new THREE.ShaderMaterial({ uniforms: U, toneMapped: false, vertexShader: 'varying vec2 vU; varying vec3 vN, vV; void main() { vU = uv; vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
    fragmentShader: `uniform sampler2D uF; uniform float uA, uB, uS, uT, uOn; varying vec2 vU; varying vec3 vN, vV;
      float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      vec3 cell(float i, vec2 u) { u = clamp(u, 0.004, 0.996); float c = mod(i, 3.0), r = floor(i / 3.0); return texture2D(uF, vec2((c + u.x) / 3.0, 1.0 - (r + 1.0 - u.y) / 2.0)).rgb; }
      vec3 grade(float i, vec3 c) { float l = dot(c, vec3(0.3, 0.59, 0.11)); if (i < 0.5) return mix(vec3(l), c, 0.35) * vec3(1.18, 0.96, 0.66); if (i < 1.5) return vec3(smoothstep(0.02, 0.92, l)) * vec3(0.96, 1.0, 1.05); if (i < 2.5) return mix(vec3(l), c, 0.75) * vec3(1.1, 1.0, 0.82) + vec3(0.03, 0.02, 0.0); return c; }
      void main() {
        vec2 u = vU; float s = uS, old = 1.0 - smoothstep(1.5, 5.0, uB); u.x += s * 0.09 * sin(u.y * 34.0 + uT * 40.0) * step(0.35, h(vec2(floor(u.y * 24.0), floor(uT * 24.0)))); u.y = fract(u.y + s * s * 1.7); u.x += old * 0.0016 * sin(uT * 7.0 + u.y * 60.0);
        vec2 z = (u - 0.5) * (1.0 - 0.035 * sin(uT * 0.35)) + 0.5; vec3 a = grade(uA, cell(uA, z)), b = grade(uB, cell(uB, z)); vec3 c = mix(a, b, smoothstep(0.75, 0.35, s));
        float n = h(floor(u * vec2(240.0, 190.0)) + floor(uT * 26.0)); c = mix(c, vec3(n) * vec3(0.85, 0.95, 1.05), clamp(s * 1.5, 0.0, 0.88)); c += (n - 0.5) * 0.10 * (0.25 + old); c *= 0.93 + 0.07 * sin(vU.y * 620.0) * (0.35 + old);
        c *= 1.0 + 0.05 * old * sin(uT * 23.0); vec2 q = vU - 0.5; c *= 1.0 - 1.15 * dot(q, q); float line = smoothstep(0.5 * uOn * uOn, 0.5 * uOn * uOn - 0.02, abs(q.y)) * smoothstep(0.52 * min(1.0, uOn * 3.0), 0.5 * min(1.0, uOn * 3.0) - 0.02, abs(q.x)); c = mix(vec3(0.035, 0.05, 0.055), c * (1.0 + (1.0 - uOn) * 2.2), line);
        vec3 N = normalize(vN), R = reflect(-normalize(vV), N); float w = smoothstep(0.965, 0.985, dot(R, normalize(vec3(-0.45, 0.72, 0.55)))); float f = pow(1.0 - max(dot(N, normalize(vV)), 0.0), 3.0); c += vec3(1.0, 0.96, 0.88) * (w * 0.32 + f * 0.35);
        gl_FragColor = vec4(pow(max(c, 0.0), vec3(1.0)), 1.0); #include <colorspace_fragment>
      }`.replace('#include <colorspace_fragment>', '\n#include <colorspace_fragment>\n') });
  const halo = glow(0xffd9a0, 0.5, 0); halo.position.set(-0.038, 0.156, 0.10); tv.add(halo); const spill = new THREE.PointLight(0xffd9a0, 0, 0.7, 1.6); spill.position.set(-0.038, 0.13, 0.16); tv.add(spill);
  let dial = null, small = null;
  Promise.all([file, skin.ready, knobT.ready, film.ready]).then(([M]) => {
    const body = new THREE.Mesh(M.tv, new THREE.MeshPhysicalMaterial({ map: skin.texture, roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.18, envMapIntensity: 0.75 })); body.castShadow = body.receiveShadow = true; const gold = new THREE.Mesh(M.tvgold, brass()); gold.castShadow = true; const scr = new THREE.Mesh(M.screen, tube);
    const km = new THREE.MeshPhysicalMaterial({ map: knobT.texture, roughness: 0.35, clearcoat: 0.5 }); const kn = (y, s) => { const h = new THREE.Group(), k = new THREE.Mesh(M.knob, km); k.castShadow = true; h.add(k); h.rotation.x = Math.PI / 2; h.position.set(0.099, y, 0.0745); h.scale.setScalar(s); tv.add(h); return h; };
    dial = kn(0.156 + 0.058, 1.12); small = kn(0.156 + 0.008, 0.72); tv.add(body, gold, scr); [body, scr].forEach((o) => ctx.tap(o, next)); const hit = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), new THREE.MeshBasicMaterial({ visible: false })); hit.position.copy(dial.position); tv.add(hit); ctx.tap(hit, next); ready = true;
  }).catch(() => ctx.ui.toast('تعذّر تحميل المشهد. تأكد من الاتصال.'));
  // a brass timeline: oldest on the right, as Arabic reads
  const rail = new THREE.Group(); rail.position.set(-0.01, 0, 0.155); g.add(rail); const bar = box(0.36, 0.010, 0.026, 0.004, wood(0x8a5430)); bar.position.y = 0.006; bar.castShadow = bar.receiveShadow = true; const groove = mesh(new THREE.BoxGeometry(0.33, 0.002, 0.004), brass(), 0, 0.0115, 0); rail.add(bar, groove);
  const pin = new THREE.CylinderGeometry(0.0058, 0.0066, 0.006, 24), pins = ERAS.map((x, i) => { const m = mesh(pin, brass(), 0.155 - i * 0.062, 0.0138, 0); m.castShadow = true; rail.add(m); const h = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.05, 0.05), new THREE.MeshBasicMaterial({ visible: false })); h.position.copy(m.position); rail.add(h); ctx.tap(h, () => show(i)); const s = glow(x.c, 0.055, 0); s.position.set(m.position.x, 0.022, 0); rail.add(s); return { m, s }; });
  const bead = mesh(new THREE.SphereGeometry(0.0085, 24, 16), new THREE.MeshPhysicalMaterial({ color: 0xffe0a0, emissive: 0xffa733, emissiveIntensity: 1.1, roughness: 0.15, clearcoat: 1 }), 0.155, 0.024, 0); rail.add(bead); const slide = spring(60, 9); slide.x = slide.to = 0.155;
  const plate = plaque(ERAS[0].y, 0.17, { size: 52 }); plate.position.set(-0.01, 0.052, 0.17); g.add(plate);
  // today: the picture climbs out of the glass
  const out = new THREE.Group(); out.position.set(-0.038, 0.17, 0.10); tv.add(out); const rings = [0, 1, 2].map((i) => { const r = new THREE.Mesh(new THREE.TorusGeometry(0.062 - i * 0.012, 0.0011, 8, 72), new THREE.MeshBasicMaterial({ color: 0x8fe9ff, transparent: true, opacity: 0, toneMapped: false })); r.rotation.x = Math.PI / 2; out.add(r); return r; });
  const cube = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.066, 0.066, 0.066)), new THREE.LineBasicMaterial({ color: 0xffe2a0, transparent: true, toneMapped: false })), planet = new THREE.Mesh(new THREE.IcosahedronGeometry(0.024, 3), detail(new THREE.MeshPhysicalMaterial({ color: 0x2f9f97, roughness: 0.3, clearcoat: 1 }), 'clay', { scale: 6 })), belt = new THREE.Mesh(new THREE.TorusGeometry(0.037, 0.0022, 10, 64), brass()), moon = new THREE.Mesh(new THREE.SphereGeometry(0.0065, 20, 14), brass(0xffd98a)); belt.rotation.x = 1.25; planet.castShadow = belt.castShadow = true; out.add(cube, planet, belt, moon); out.scale.setScalar(0.0001); const pop = spring(38, 6);
  const beam = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.14, 40, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 0.0), new THREE.MeshBasicMaterial({ color: 0x9fe6ff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false })); beam.position.set(-0.038, 0.156, 0.135); tv.add(beam);

  function next() { show(era + 1 >= ERAS.length ? 0 : era + 1); }
  function show(i, quiet) {
    i = THREE.MathUtils.clamp(i, 0, ERAS.length - 1); if (i !== era) turn.to -= (i - era) * TAU / 8; prev = era; era = i; sw = S.now; if (!quiet) ctx.sfx.click?.(); const x = ERAS[era]; U.uA.value = prev; U.uB.value = era; slide.to = 0.155 - era * 0.062; plate.userData.say?.(x.y); ctx.ui.card({ tag: x.y, title: x.t, body: x.d, color: x.c === 0xdfe8ee ? 0x6f8796 : x.c }); pop.to = era === 5 ? 1 : 0;
    if (era === 5) { setTimeout(() => { if (era === 5) S.burst(V(-0.038, 0.24, 0.12), 0xffd27a, 46, 0.55, 0.034); ctx.sfx.good?.(); if (!finished) { finished = true; ctx.ui.done(); } }, 650); }
  }
  ctx.ui.hud('قلّب القنوات عبر الزمن');
  S.loop((t, dt, e) => {
    if (!ready) { tv.scale.setScalar(0.0001); return; } since += dt; const k = stag(since, 0.05, 0.9, easeBack) * e; tv.scale.setScalar(Math.max(0.0001, k)); tv.position.y = 0.10 * (1 - stag(since, 0.05, 0.7)); rail.scale.setScalar(Math.max(0.0001, stag(since, 0.7, 0.7, easeBack) * e)); setSpr(plate, 0.17, stag(since, 1.1, 0.7, easeBack) * e); plate.position.x = -0.01 + bead.position.x * 0.62;
    if (!started && since > 2.1) { started = true; show(0, true); ctx.ui.choices([{ label: 'الأقدم', onPick: () => show(era - 1) }, { label: 'الأحدث', primary: true, onPick: () => show(era + 1) }]); }
    U.uT.value = t % 100; U.uOn.value = stag(since, 1.3, 0.75); U.uS.value = Math.max(0, 1 - (t - sw) / 0.7) * (started ? 1 : 0); if (dial) { dial.rotation.y = turn.step(dt); fine = THREE.MathUtils.damp(fine, Math.sin(era * 2.1) * 0.8, 4, dt); small.rotation.y = fine; }
    const fl = 0.9 + 0.1 * Math.sin(t * 21) * Math.sin(t * 7.3), on = U.uOn.value * e; halo.material.color.lerp(new THREE.Color(ERAS[era].c), 0.08); halo.material.opacity = 0.16 * on * fl; spill.color.copy(halo.material.color); spill.intensity = 0.16 * on * fl;
    bead.position.x = slide.step(dt); bead.position.y = 0.024 + Math.abs(Math.sin(t * 2.2)) * 0.002; pins.forEach((p, i) => { p.s.material.opacity = (i === era ? 0.8 : i < era ? 0.22 : 0) * e; });
    const q = Math.max(0, pop.step(dt)); out.scale.setScalar(Math.max(0.0001, q)); out.position.set(-0.038, 0.156 + 0.10 * q + Math.sin(t * 1.5) * 0.004 * q, 0.02 + 0.10 * q); beam.material.opacity = 0.16 * clamp01(q) * fl * e; beam.scale.set(1, 1, 1); cube.rotation.y = t * 0.5; cube.rotation.x = 0.3 + Math.sin(t * 0.7) * 0.2; planet.rotation.y = t * 0.8; belt.rotation.z = t * 0.5; moon.position.set(Math.cos(t * 1.8) * 0.048, Math.sin(t * 1.8) * 0.014, Math.sin(t * 1.8) * 0.048); rings.forEach((r, i) => { r.position.y = -0.05 + ((t * 0.05 + i / 3 * 0.1) % 0.1); r.material.opacity = 0.75 * Math.sin(clamp01((r.position.y + 0.05) / 0.1) * Math.PI) * clamp01(q); });
  });
  return { update: S.update };
}
