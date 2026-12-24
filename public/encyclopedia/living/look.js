// The look of the encyclopedia: a warm studio to reflect, and materials with a real surface
// (wood grain, brushed brass, the tooth of paper and clay, coloured glass) for every scene.
// The textures in ./tex are made by us (scripts in the owner's Drive); nothing here comes from a third party.
import * as THREE from 'three';

const file = (name) => new URL(`./tex/${name}?v=51`, import.meta.url).href;
const textures = new Map();
// A texture that is usable at once (one neutral pixel) and becomes the real one when it arrives.
export function texture(name, { srgb = false, neutral = 128 } = {}) {
  if (textures.has(name)) return textures.get(name);
  const c = document.createElement('canvas'); c.width = c.height = 1;
  const g = c.getContext('2d'); g.fillStyle = `rgb(${neutral},${neutral},${neutral})`; g.fillRect(0, 0, 1, 1);
  const t = new THREE.Texture(c); t.needsUpdate = true;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  textures.set(name, t);
  const im = new Image(); im.decoding = 'async';
  im.onload = () => { t.dispose(); t.image = im; t.needsUpdate = true; };
  im.src = file(name);
  return t;
}

// ---------------------------------------------------------------- surface detail
// The grain is projected on the object from its three sides, so no model needs a UV map, and it stays glued to
// the object while it moves and grows. kind: 0 wood (grain along x), 1 metal, 2 clay, paper and plaster.
const KIND = { wood: 'r', metal: 'g', clay: 'b' };
export function detail(material, kind = 'clay', { scale = 3, tone = 0.1, rough = 0.1, bump = 0.15, dark = null, axis = 'x' } = {}) {
  const ch = KIND[kind];
  const u = { uDet: { value: texture('detail.webp') }, uDetS: { value: scale }, uDetK: { value: new THREE.Vector3(tone, rough, bump) }, uDetD: { value: new THREE.Color(dark ?? 0x000000) } };
  material.userData.detail = u;
  const sw = axis === 'y' ? '.yxz' : axis === 'z' ? '.zyx' : '';
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDetP; varying vec3 vDetN;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vDetP = position${sw}; vDetN = normal${sw};
        #ifdef USE_INSTANCING
          vDetP += (instanceMatrix[3].xyz * 7.31)${sw};
        #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2D uDet; uniform float uDetS; uniform vec3 uDetK; uniform vec3 uDetD; varying vec3 vDetP; varying vec3 vDetN; float detV;
        float detAt() {
          vec3 w = pow(abs(normalize(vDetN)), vec3(5.0)); w /= w.x + w.y + w.z; vec3 q = vDetP * uDetS;
          return texture2D(uDet, q.xz + vec2(0.13, 0.37)).${ch} * w.y + texture2D(uDet, q.xy).${ch} * w.z + texture2D(uDet, ${kind === 'wood' ? 'q.zy * vec2(0.22, 1.4)' : 'q.zy'} + 0.21).${ch} * w.x;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        detV = detAt();
        ${dark == null ? 'diffuseColor.rgb *= 1.0 + uDetK.x * (detV - 0.5) * 2.0;' : 'diffuseColor.rgb = mix(uDetD, diffuseColor.rgb, clamp((detV - 0.5) * uDetK.x * 2.0 + 0.62, 0.0, 1.0));'}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = clamp(roughnessFactor + uDetK.y * (0.5 - detV) * 2.0, 0.04, 1.0);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (uDetK.z > 0.0) {
          vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition); float dhx = dFdx(detV), dhy = dFdy(detV);
          vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
          float fall = clamp(1.0 - length(fwidth(vDetP)) * uDetS * 40.0, 0.0, 1.0);
          vec3 gr = sign(det) * (dhx * r1 + dhy * r2) * (uDetK.z * 0.01 / uDetS * fall);
          normal = normalize(abs(det) * normal - gr);
        }`);
  };
  material.customProgramCacheKey = () => `det-${kind}-${axis}-${dark == null ? 0 : 1}`;
  return material;
}

const std = (o) => new THREE.MeshStandardMaterial(o);
const phys = (o) => new THREE.MeshPhysicalMaterial(o);
const deeper = (c, k = 0.42) => new THREE.Color(c).multiplyScalar(k).getHex();

// Varnished wood: the grain lies under a clear coat. Good colours: walnut 0x8a4f2c, oak 0xd8a86c, beech 0xe6c08c.
export const wood = (color = 0x8a4f2c, { axis = 'x', scale = 2.6, coat = 0.55, dark = null, ...o } = {}) =>
  detail(phys({ color, roughness: 0.5, metalness: 0, clearcoat: coat, clearcoatRoughness: 0.22, ...o }), 'wood', { axis, scale, tone: 0.95, rough: 0.12, bump: 0.5, dark: dark ?? deeper(color, 0.36) });
export const brass = (color = 0xe6b65c, o = {}) => detail(std({ color, roughness: 0.27, metalness: 1, envMapIntensity: 1.5, ...o }), 'metal', { scale: 4, tone: 0.12, rough: 0.16, bump: 0.05 });
export const steel = (color = 0xc9ccd0, o = {}) => detail(std({ color, roughness: 0.28, metalness: 1, envMapIntensity: 1.6, ...o }), 'metal', { scale: 4, tone: 0.1, rough: 0.16, bump: 0.05 });
export const clay = (color, o = {}) => detail(std({ color, roughness: 0.78, metalness: 0, ...o }), 'clay', { scale: 4, tone: 0.12, rough: 0.08, bump: 0.4 });
export const card = (color, o = {}) => detail(std({ color, roughness: 0.92, metalness: 0, side: THREE.DoubleSide, ...o }), 'clay', { scale: 5, tone: 0.1, rough: 0.05, bump: 0.7 });
export const enamel = (color, o = {}) => detail(phys({ color, roughness: 0.38, clearcoat: 0.7, clearcoatRoughness: 0.12, ...o }), 'clay', { scale: 2.4, tone: 0.05, rough: 0.1, bump: 0 });

// ---------------------------------------------------------------- glass
// Coloured glass without a second render of the scene: the studio is bent through the block and tinted by its depth.
export function glass(color, { density = 1, gain = 1, alpha = 0.8, back = false, rough = 0.03, inner = 0.35 } = {}) {
  const m = phys({ color, roughness: rough, metalness: 0, clearcoat: back ? 0 : 1, clearcoatRoughness: 0.02, transparent: true, toneMapped: false, side: back ? THREE.BackSide : THREE.FrontSide, depthWrite: !back });
  const u = { uGl: { value: new THREE.Vector4(density, gain, alpha, inner) }, uGlow: { value: 0 } };
  m.userData.glass = u;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uGl; uniform float uGlow;')
      .replace('#include <opaque_fragment>', `
        vec3 gV = normalize(vViewPosition); float gF = pow(1.0 - clamp(dot(normal, gV), 0.0, 1.0), 3.0);
        vec3 tint = pow(max(diffuse, vec3(0.012)), vec3(uGl.x * (0.75 + 0.7 * (1.0 - gF))));
        vec3 bent = vec3(0.6);
        #ifdef ENVMAP_TYPE_CUBE_UV
          vec3 rr = refract(-gV, normal, 0.66), rb = refract(-gV, normal, 0.70);
          rr = inverseTransformDirection(rr, viewMatrix); rb = inverseTransformDirection(rb, viewMatrix);
          vec4 eR = textureCubeUV(envMap, rr, 0.06), eB = textureCubeUV(envMap, rb, 0.06); bent = vec3(eR.r, mix(eR.g, eB.g, 0.5), eB.b);
        #endif
        // the sun enters on one side and gathers on the other: walls that face away from it are the bright ones
        float thru = 0.0;
        #if NUM_DIR_LIGHTS > 0
          thru = pow(clamp(dot(-normal, directionalLights[0].direction) * 0.5 + 0.5, 0.0, 1.0), 2.2);
        #endif
        vec3 hot = pow(max(diffuse, vec3(0.03)), vec3(0.62));
        outgoingLight = reflectedLight.directSpecular + reflectedLight.indirectSpecular * (0.6 + gF) + bent * tint * uGl.y + hot * thru * uGl.w * 1.9 + tint * uGl.w * 0.35 + hot * uGlow;
        #ifdef USE_CLEARCOAT
          outgoingLight += (clearcoatSpecularDirect + clearcoatSpecularIndirect) * 0.9;
        #endif
        outgoingLight = outgoingLight / (1.0 + 0.22 * max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)));
        diffuseColor.a = mix(uGl.z, 1.0, clamp(gF * 1.2 + max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)) * 0.12, 0.0, 1.0)) * opacity;
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'glass-' + (back ? 1 : 0);
  return m;
}
// A solid block of glass: the far walls first, then the near ones. `glowTo(k)` lights it from inside.
export function glassBlock(geometry, color, { order = 2, ...o } = {}) {
  const g = new THREE.Group();
  const far = new THREE.Mesh(geometry, glass(color, { ...o, back: true, gain: 2.6, alpha: 0.8 })); far.renderOrder = order;
  const near = new THREE.Mesh(geometry, glass(color, { density: 0.8, alpha: 0.3, inner: 0.16, gain: 1.3, ...o })); near.renderOrder = order + 1; near.castShadow = false;
  g.add(far, near);
  g.userData.glowTo = (k) => { far.material.userData.glass.uGlow.value = k; near.material.userData.glass.uGlow.value = k * 0.6; };
  g.userData.fade = (k) => { far.material.opacity = near.material.opacity = k; };
  return g;
}

// Crystal: the ray really travels inside the block (its flat walls are given as planes), bounces off the walls it
// cannot leave, loses colour on the way, and comes out toward the sunlit paper or the studio. One draw, no extra render.
// planes: [[nx, ny, nz, distance], …] in the object's own space, y up.
export function crystal(color, planes, { depth = 0.12, gain = 1.15, rough = 0.02, floor = 0, alpha = 0.97, sparkle = 1 } = {}) {
  const n = planes.length, m = new THREE.MeshStandardMaterial({ color, roughness: 0.05, metalness: 0, transparent: true, toneMapped: false });
  const c = new THREE.Color(color), sg = new THREE.Vector3(-Math.log(Math.max(c.r, 0.012)), -Math.log(Math.max(c.g, 0.012)), -Math.log(Math.max(c.b, 0.012))).divideScalar(depth);
  const u = { uPl: { value: planes.map((p) => new THREE.Vector4(...p)) }, uSg: { value: sg }, uCr: { value: new THREE.Vector4(gain, rough, floor, alpha) }, uGlow: { value: 0 }, uSpk: { value: sparkle }, uCau: { value: texture('caustic.webp', { neutral: 0 }) } };
  m.userData.crystal = u;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO, vON, vCam;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vO = position; vON = normal; vCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vO, vON, vCam; uniform vec4 uPl[${n}]; uniform vec3 uSg; uniform vec4 uCr; uniform float uGlow, uSpk; uniform sampler2D uCau;`)
      .replace('void main() {', `
        const vec3 SUN = vec3(-0.546, 0.784, 0.294);
        vec3 room(vec3 d, vec3 p) {
          vec3 c = vec3(0.7);
          #ifdef ENVMAP_TYPE_CUBE_UV
            c = textureCubeUV(envMap, d, uCr.y).rgb * 1.5;
          #endif
          c += vec3(1.0, 0.86, 0.62) * pow(max(dot(d, SUN), 0.0), 90.0) * 7.0 * uSpk;
          float dn = smoothstep(0.02, -0.12, d.y);
          if (dn > 0.0) { vec2 q = p.xz + d.xz * (p.y - uCr.z) / max(-d.y, 0.12); vec3 k = texture2D(uCau, q * 1.1 + 0.3, 2.5).rgb; c = mix(c, vec3(1.0, 0.93, 0.82) * (0.78 + 0.85 * k), dn); }
          return c;
        }
        void main() {`)
      .replace('#include <opaque_fragment>', `
        vec3 cn = normalize(vON), rd = normalize(vO - vCam); float cs = clamp(-dot(rd, cn), 0.0, 1.0), fr = 0.045 + 0.955 * pow(1.0 - cs, 5.0);
        vec3 d = refract(rd, cn, 0.66), p = vO - cn * 0.0002, tr = vec3(1.0), sum = vec3(0.0); float way = 0.0, left = 1.0;
        for (int i = 0; i < 5; i++) {
          float best = 1e3; vec3 bn = vec3(0.0, 1.0, 0.0);
          for (int j = 0; j < ${n}; j++) { float dv = dot(uPl[j].xyz, d); if (dv > 1e-4) { float t = (uPl[j].w - dot(uPl[j].xyz, p)) / dv; if (t < best) { best = t; bn = uPl[j].xyz; } } }
          best = max(best, 0.0); way += best; p += d * best;
          vec3 o = refract(d, -bn, 1.5);
          if (dot(o, o) > 0.01) {
            float f2 = 0.045 + 0.955 * pow(1.0 - clamp(dot(o, bn), 0.0, 1.0), 5.0); vec3 oR = refract(d, -bn, 1.475), oB = refract(d, -bn, 1.53);
            vec3 c = room(o, p); if (dot(oR, oR) > 0.01) c.r = room(oR, p).r; if (dot(oB, oB) > 0.01) c.b = room(oB, p).b;
            sum += left * (1.0 - f2) * c * exp(-uSg * way); left *= f2; if (left < 0.06) break;
          }
          d = reflect(d, -bn);
        }
        sum += left * exp(-uSg * way) * 0.8;
        vec3 hot = exp(-uSg * ${(depth * 0.45).toFixed(4)});
        float rim = pow(1.0 - cs, 2.0);
        outgoingLight = sum * uCr.x * (1.0 - fr) + hot * (0.10 + 0.22 * rim) + hot * uGlow * (0.55 + 0.9 * sum) + room(reflect(rd, cn), vO) * fr + reflectedLight.directSpecular * 1.4;
        float pk = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)); outgoingLight *= pk > 0.8 ? (0.8 + 0.35 * (1.0 - exp(-(pk - 0.8) * 1.4))) / pk : 1.0;
        outgoingLight = mix(outgoingLight, vec3(1.0), clamp((pk - 2.2) * 0.25, 0.0, 0.9));
        diffuseColor.a = uCr.w * opacity;
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `crystal-${n}-${depth.toFixed(4)}`;
  return m;
}
// Walls of a box standing on y = 0, and of a block whose sides lean in by `slope`, with cut corners.
export const boxPlanes = (w, h, d) => [[1, 0, 0, w / 2], [-1, 0, 0, w / 2], [0, 0, 1, d / 2], [0, 0, -1, d / 2], [0, 1, 0, h / 2], [0, -1, 0, h / 2]];
export function blockPlanes(w, d, h, slope = 0, corner = 0.01) {
  const L = Math.hypot(h, slope), nh = h / L, ny = slope / L, r = Math.SQRT1_2, cc = (w / 2 + d / 2 - corner) * r;
  return [[nh, ny, 0, nh * w / 2], [-nh, ny, 0, nh * w / 2], [0, ny, nh, nh * d / 2], [0, ny, -nh, nh * d / 2], [0, 1, 0, h], [0, -1, 0, 0],
    ...[[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => { const k = Math.hypot(h, slope * Math.SQRT2), q = h / k, y = slope * Math.SQRT2 / k; return [a * r * q, y, b * r * q, q * cc]; })];
}

// ---------------------------------------------------------------- light on the paper
// Everything here lies flat on the printed page and lets it show through.
let softMask;
function mask() {
  if (softMask) return softMask;
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const r = x.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, '#fff'); r.addColorStop(0.45, '#bbb'); r.addColorStop(0.75, '#444'); r.addColorStop(1, '#000');
  x.fillStyle = r; x.fillRect(0, 0, 128, 128); softMask = new THREE.CanvasTexture(c); return softMask;
}
const FLAT_V = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
function flat(fragment, uniforms, { w, d, y, order, add }) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms: { uK: { value: 0 }, uT: { value: 0 }, uMask: { value: mask() }, ...uniforms }, vertexShader: FLAT_V, fragmentShader: `uniform float uK, uT; uniform sampler2D uMask; varying vec2 vUv; ${fragment}`, transparent: true, depthWrite: false, toneMapped: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  m.rotation.x = -Math.PI / 2; m.scale.set(w, d, 1); m.position.y = y; m.renderOrder = order;
  m.userData = { set(k, t) { m.material.uniforms.uK.value = k; m.material.uniforms.uT.value = t; m.visible = k > 0.004; } };
  return m;
}
// Coloured light that has passed through glass, slowly moving.
export function caustics(w, d, color = 0xffffff, { y = 0.0022, tile = 1, order = 2 } = {}) {
  return flat(`uniform sampler2D uTex; uniform vec3 uC; uniform vec2 uTile; void main() {
      vec2 p = (vUv - 0.5) * uTile; float s = sin(uT * 0.35), c = cos(uT * 0.31);
      vec3 a = texture2D(uTex, p + vec2(0.012 * s, 0.015 * c)).rgb, b = texture2D(uTex, p * 0.8 + vec2(0.31 - 0.014 * c, 0.17 + 0.011 * s)).rgb;
      vec3 l = max(a, b * 0.8); float m = texture2D(uMask, vUv).r; float v = max(l.r, max(l.g, l.b));
      vec3 col = mix(uC, l / max(v, 0.001), 0.28 + 0.4 * v * v); float al = clamp(pow(v, 1.15) * 1.5 + 0.05, 0.0, 1.0) * smoothstep(0.02, 0.5, m) * uK;
      gl_FragColor = vec4(pow(col, vec3(0.8)), al * 0.85); }`, { uTex: { value: texture('caustic.webp', { neutral: 0 }) }, uC: { value: new THREE.Color(color) }, uTile: { value: new THREE.Vector2(w * tile * 1.6, d * tile * 1.6) } }, { w, d, y, order });
}
// Late sun on the page: warm light broken by leaves (kind 0) or by a window (kind 1).
export function sunlight(w, d, { kind = 0, y = 0.0014, tile = 1.1, turn = 0.5, warm = 0xffd694, shade = 0x3d2c22, k = 1, order = 1 } = {}) {
  return flat(`uniform sampler2D uTex; uniform vec3 uW, uS; uniform vec4 uA; void main() {
      vec2 p = (vUv - 0.5) * uA.x; p = mat2(uA.y, -uA.z, uA.z, uA.y) * p; p += 0.012 * vec2(sin(uT * 0.7 + p.y * 4.0), cos(uT * 0.53 + p.x * 4.0));
      float v = ${kind ? 'texture2D(uTex, p * vec2(1.0, 0.8) + 0.5).g * step(abs(p.x), 0.5) * step(abs(p.y), 0.6)' : 'texture2D(uTex, p).r'}; float m = smoothstep(0.02, 0.6, texture2D(uMask, vUv).r) * uK * uA.w;
      vec3 col = mix(uS, uW, v); gl_FragColor = vec4(col, m * mix(${kind ? '0.0' : '0.42'}, 0.3, v)); }`, { uTex: { value: texture('cookie.webp', { neutral: 255 }) }, uW: { value: new THREE.Color(warm) }, uS: { value: new THREE.Color(shade) }, uA: { value: new THREE.Vector4(tile, Math.cos(turn), Math.sin(turn), k) } }, { w, d, y, order });
}
// Evening on the page: a deep blue pool that lets light and glow be seen on white paper.
export function dusk(w, d, { color = 0x0b1a33, k = 0.86, y = 0.0011, order = 0 } = {}) {
  return flat('uniform vec3 uC; uniform float uM; void main() { float m = smoothstep(0.0, 0.62, texture2D(uMask, vUv).r); gl_FragColor = vec4(uC, m * uM * uK); }', { uC: { value: new THREE.Color(color) }, uM: { value: k } }, { w, d, y, order });
}
// The soft dark where an object meets the page.
export function contact(w, d, k = 0.5, { y = 0.0017, color = 0x24170a, order = 1 } = {}) {
  return flat('uniform vec3 uC; uniform float uM; void main() { vec2 q = abs(vUv - 0.5) * 2.0; float r = pow(pow(q.x, 3.2) + pow(q.y, 3.2), 0.3125); float m = 1.0 - smoothstep(0.52, 1.0, r); gl_FragColor = vec4(uC, m * m * uM * uK); }', { uC: { value: new THREE.Color(color) }, uM: { value: k } }, { w, d, y, order });
}

// ---------------------------------------------------------------- the studio that everything reflects
export function studio() {
  const s = new THREE.Scene();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 vP; void main() { vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vP; void main() { float y = vP.y; vec3 floorC = vec3(0.98, 0.86, 0.70) * 0.72, wall = vec3(0.60, 0.50, 0.41) * 0.62, top = vec3(0.96, 0.93, 0.88) * 0.95, dark = vec3(0.16, 0.115, 0.08);
      vec3 c = mix(floorC, dark, smoothstep(-0.42, -0.04, y)); c = mix(c, wall, smoothstep(0.02, 0.34, y)); c = mix(c, top, smoothstep(0.42, 0.95, y));
      c += vec3(1.0, 0.72, 0.42) * 0.55 * pow(max(dot(vP, normalize(vec3(-0.75, 0.35, 0.55))), 0.0), 3.0); c += vec3(0.42, 0.62, 0.95) * 0.30 * pow(max(dot(vP, normalize(vec3(0.85, 0.3, -0.4))), 0.0), 4.0); gl_FragColor = vec4(c * 0.46, 1.0); }` }));
  s.add(sky);
  const lamp = (color, k, w, h, at, look = [0, 0, 0]) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(...at); m.lookAt(...look); s.add(m); return m; };
  // a tall window with panes on the left, a wide softbox above, a cool strip behind on the right, a small warm lamp in front
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { const a = -2.35 + i * 0.27; lamp(0xffe0b0, 9, 2.3, 2.9, [Math.cos(a) * -10 * 1.0, 3.0 + j * 3.3, Math.sin(a) * -10]); }
  lamp(0xfff4e2, 3.2, 7, 4.2, [1.5, 11, 1.0]); lamp(0xbfd8ff, 4, 1.3, 7, [9.4, 4.4, -4.2]); lamp(0xffd9a6, 3, 2.2, 2.2, [4.5, 3.4, 9]);
  return s;
}
export function environment(renderer, scene) {
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(studio(), 0.012, 0.1, 60).texture;
  pm.dispose();
}
