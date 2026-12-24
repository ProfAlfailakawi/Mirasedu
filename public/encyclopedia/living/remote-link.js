// What travels between the projector and the lecturer's phone. Everything that arrives is somebody
// else's data: it is checked here, and the pages show it as text only.

const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789'; // nothing that can be read two ways
const CODE_LENGTH = 16;
const CODE = new RegExp(`^[${LETTERS}]{${CODE_LENGTH}}$`);

/** The link's code: long and random, so nobody finds a lecture by trying numbers. */
export function makeCode(random = (bytes) => crypto.getRandomValues(bytes)) {
  let code = '';
  while (code.length < CODE_LENGTH) {
    for (const byte of random(new Uint8Array(CODE_LENGTH))) {
      // Bytes past the last full round would favour the first letters.
      if (byte < 256 - (256 % LETTERS.length) && code.length < CODE_LENGTH) code += LETTERS[byte % LETTERS.length];
    }
  }
  return code;
}
export const isCode = (code) => typeof code === 'string' && CODE.test(code);
export const peerName = (code) => `dr-living-${code}`;

const text = (value, max) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const between = (value, min, max) => (Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : null);

/** The projector's state, as plain short texts. `null` when it is anything else. */
export function readState(m) {
  if (!m || typeof m !== 'object' || m.type !== 'state') return null;
  return {
    label: text(m.label, 60), chapter: text(m.chapter, 80), title: text(m.title, 140), free: m.free === true,
    choices: (Array.isArray(m.choices) ? m.choices : []).slice(0, 12).map((c) => text(c, 80)),
  };
}

/** One press on the remote. `null` for anything that is not one. */
export function readCommand(m) {
  if (!m || typeof m !== 'object') return null;
  switch (m.type) {
    case 'next': case 'prev': case 'behind': case 'reset': return { type: m.type };
    case 'yaw': { const v = between(m.v, -3.14, 3.14); return v === null ? null : { type: 'yaw', v }; }
    case 'zoom': { const v = between(m.v, 0.6, 1.8); return v === null ? null : { type: 'zoom', v }; }
    case 'choice': return Number.isInteger(m.k) && m.k >= 0 && m.k < 12 ? { type: 'choice', k: m.k } : null;
    default: return null;
  }
}
