// Our own sculpted models: one compact file per scene (positions, normals, uv, a colour slot per vertex) and a picture of
// the light that was computed for it. Made in Blender by scripts/living-models; loaded only by the scene that uses it.
import * as THREE from 'three';
const at = (name) => new URL(`../../models/${name}?v=53`, import.meta.url).href;
const files = new Map(), images = new Map();

function read(buf, off) {
  const d = new DataView(buf, off), nv = d.getUint32(4, true), ni = d.getUint32(8, true), big = d.getUint32(12, true), c = [16, 20, 24].map((o) => d.getFloat32(o, true)), r = d.getFloat32(28, true), pad = (k) => (k + 3) & ~3;
  let o = off + 32; const take = (T, n) => { const a = new T(buf.slice(o, o + n * T.BYTES_PER_ELEMENT)); o += pad(n * T.BYTES_PER_ELEMENT); return a; };
  const p = take(Int16Array, nv * 3), n = take(Int8Array, nv * 3), uv = take(Uint16Array, nv * 2), slot = take(Uint8Array, nv), ix = take(big ? Uint32Array : Uint16Array, ni), P = new Float32Array(nv * 3);
  for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) P[i * 3 + k] = p[i * 3 + k] / 32767 * r + c[k];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3, true)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2, true)); g.setIndex(new THREE.BufferAttribute(ix, 1)); g.userData.slot = slot; return g;
}
// → Promise<{ name: BufferGeometry }>. The file is gzip; it is fetched once and kept.
export function models(name) {
  if (!files.has(name)) files.set(name, (async () => {
    const r = await fetch(at(name)); if (!r.ok) throw new Error(name + ' ' + r.status);
    const raw = new Uint8Array(await r.arrayBuffer()), zip = raw[0] === 0x1f && raw[1] === 0x8b;
    const buf = zip ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : raw.buffer;
    const len = new DataView(buf).getUint32(4, true), idx = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, len))), out = {};
    for (const [k, [o]] of Object.entries(idx)) out[k] = read(buf, 8 + len + o);
    return out;
  })().catch((e) => { files.delete(name); throw e; }));
  return files.get(name);
}
// A picture for a model. → { texture, ready }
export function image(name, { srgb = true } = {}) {
  if (!images.has(name)) {
    const t = new THREE.Texture(); t.flipY = true; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    const ready = new Promise((ok, no) => { const im = new Image(); im.onload = () => { t.image = im; t.needsUpdate = true; ok(t); }; im.onerror = () => { images.delete(name); no(new Error(name)); }; im.src = at(name); });
    images.set(name, { texture: t, ready });
  }
  return images.get(name);
}
// Colours by slot, multiplied by the soft shade that was computed for the model.
export function painted(geo, palette, { ao = null, roughness = 0.62, material = null } = {}) {
  const g = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, geo.attributes[k]); g.setIndex(geo.index);
  const s = geo.userData.slot, col = new Float32Array(s.length * 3), cs = palette.map((c) => new THREE.Color(c)); for (let i = 0; i < s.length; i++) { const c = cs[s[i]] || cs[0]; col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(g, material || new THREE.MeshStandardMaterial({ vertexColors: true, map: ao, roughness })); m.castShadow = m.receiveShadow = true; return m;
}
// A model whose light is already in its picture; it can wake from a dull picture to a sunny one (set(k, sweep)).
export function baked(geo, dull, sunny = null, { sway = 0, gain = 1, side = THREE.FrontSide } = {}) {
  if (!sunny) return lit(geo, dull, { sway, gain, side });
  const u = { uB: { value: sunny || dull }, uK: { value: 0 } }, mat = new THREE.MeshBasicMaterial({ map: dull, toneMapped: false });
  mat.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBP = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uB; uniform float uK; varying vec3 vBP;').replace('#include <map_fragment>', `
      vec3 a = texture2D(map, vMapUv).rgb, b = texture2D(uB, vMapUv).rgb; float w = smoothstep(0.0, 1.0, uK * 1.9 - (vBP.x + 0.3) * 1.5);
      float l = dot(a, vec3(0.3, 0.59, 0.11)); a = mix(vec3(l), a, 0.62) * vec3(0.80, 0.86, 0.95); diffuseColor.rgb = mix(a, b, w);`); };
  mat.customProgramCacheKey = () => 'baked'; const m = new THREE.Mesh(geo, mat); m.userData.set = (k) => { u.uK.value = k; }; return m;
}
// One finished picture: the light is in it. `gain` brightens it (userData.gain), `sway` moves leaves in the wind (userData.time).
function lit(geo, map, { sway, gain, side }) {
  const u = { uG: { value: gain }, uT: { value: 0 }, uS: { value: sway }, uC: { value: new THREE.Color(1, 1, 1) } }, mat = new THREE.MeshBasicMaterial({ map, toneMapped: false, side });
  mat.onBeforeCompile = (s) => { Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT, uS;').replace('#include <begin_vertex>', `#include <begin_vertex>
      if (uS > 0.0) { vec3 q = position * 38.0; float w = max(position.y - 0.12, 0.0); transformed += uS * (vec3(sin(uT * 1.7 + q.x + q.y * 0.6), sin(uT * 2.3 + q.z) * 0.6, cos(uT * 1.4 + q.z + q.x * 0.5)) * 0.35 + vec3(sin(uT * 0.8), 0.0, cos(uT * 0.6)) * w * 1.6); }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uG; uniform vec3 uC;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= uG * uC;'); };
  mat.customProgramCacheKey = () => 'lit' + (side === THREE.DoubleSide ? 2 : 1); const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.userData.gain = (k) => { u.uG.value = k; }; m.userData.time = (t) => { u.uT.value = t; }; m.userData.tint = u.uC.value; return m;
}
// Wires that carry light: uv.x runs along each wire, the colour slot says which wire. on(i, k) turns one on.
export function wires(geo, { color = 0xe0874a, light = 0xffc46a } = {}) {
  const n = 8, on = new Float32Array(n), u = { uOn: { value: on }, uT: { value: 0 }, uL: { value: new THREE.Color(light) } }, g = geo.clone(), s = geo.userData.slot, a = new Float32Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s[i]; g.setAttribute('slot', new THREE.BufferAttribute(a, 1));
  const mat = new THREE.MeshStandardMaterial({ color, metalness: 1, roughness: 0.32, envMapIntensity: 1.5 });
  mat.onBeforeCompile = (h) => { Object.assign(h.uniforms, u); h.vertexShader = h.vertexShader.replace('#include <common>', '#include <common>\nattribute float slot; varying float vSl; varying float vAl;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSl = slot; vAl = uv.x;');
    h.fragmentShader = h.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uOn[8]; uniform float uT; uniform vec3 uL; varying float vSl; varying float vAl;').replace('#include <emissivemap_fragment>', `
      int i = int(vSl + 0.5); float k = i == 0 ? uOn[0] : i == 1 ? uOn[1] : i == 2 ? uOn[2] : i == 3 ? uOn[3] : i == 4 ? uOn[4] : i == 5 ? uOn[5] : i == 6 ? uOn[6] : uOn[7];
      float f = fract(vAl * 1.6 - uT * 0.32 + vSl * 0.37), pulse = smoothstep(0.86, 1.0, f) + 0.6 * smoothstep(0.10, 0.0, f), fill = step(1.0 - vAl, k * 1.02);
      totalEmissiveRadiance += uL * (pulse * (0.35 + 1.6 * fill) + fill * 0.75);`); };
  mat.customProgramCacheKey = () => 'wires'; const m = new THREE.Mesh(g, mat); m.castShadow = true; m.userData.on = (i, k) => { on[i] = k; }; m.userData.time = (t) => { u.uT.value = t; }; return m;
}
