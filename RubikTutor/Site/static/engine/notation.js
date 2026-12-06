/*
 * notation.js — Singmaster notation (port of rubik/notation.py).
 *
 * A token is a base letter plus a suffix: "" (clockwise), "2" (half turn) or
 * "'" (counter-clockwise). Internally a move is an *amount* of quarter turns mod 4,
 * which makes the algebra trivial: inverting negates the amount, merging adds them.
 *
 * Error messages copy Python's word for word (including Python's repr() quoting),
 * because the app shows them to the player and the tests compare both engines.
 */

export const FACE_LETTERS = "URFDLB";
export const BASE_LETTERS = FACE_LETTERS + "MES" + "urfdlb" + "xyz";

/** The rotation axis of every base letter. Moves about one axis commute. */
export const AXIS = {};
for (const c of "RLMrlx") AXIS[c] = "x";
for (const c of "UDEudy") AXIS[c] = "y";
for (const c of "FBSfbz") AXIS[c] = "z";

/** Python's repr() of a string: single quotes unless the text contains one. */
export function pyRepr(text) {
  const s = String(text).replace(/\\/g, "\\\\");
  return s.includes("'") && !s.includes('"') ? `"${s}"` : `'${s.replace(/'/g, "\\'")}'`;
}

const mod4 = (n) => ((n % 4) + 4) % 4;

/** "R'" -> ["R", 3], "U2" -> ["U", 2], "F" -> ["F", 1]. */
export function splitToken(token) {
  const base = token[0];
  const amount = { "": 1, "2": 2, "'": 3 }[token.slice(1)];
  if (!base || !BASE_LETTERS.includes(base) || amount === undefined) {
    throw new Error(`not a move token: ${pyRepr(token)}`);
  }
  return [base, amount];
}

/** Inverse of splitToken; null for a zero amount. */
export function makeToken(base, amount) {
  return [null, base, base + "2", base + "'"][mod4(amount)];
}

// -- parsing: a tiny recursive-descent parser ----------------------------------------------
/*
 * Grammar (whitespace ignored):
 *   sequence := item*
 *   item     := move | group | bracket
 *   move     := BASE ['w'] [digits] [''']
 *   group    := '(' sequence ')' [digits]
 *   bracket  := '[' sequence (',' | ':') sequence ']'
 * [A, B] is the commutator A B A' B'; [A: B] is the conjugate A B A'.
 */
class Parser {
  constructor(text) {
    this.text = text.replace(/[’′]/g, "'").replace(/\s+/g, "");
    this.pos = 0;
  }
  peek() { return this.pos < this.text.length ? this.text[this.pos] : ""; }
  error(message) { return new Error(`${message} at position ${this.pos} in ${pyRepr(this.text)}`); }

  parse() {
    const result = this.sequence();
    if (this.pos !== this.text.length) throw this.error(`unexpected ${pyRepr(this.peek())}`);
    return result;
  }
  sequence() {
    const out = [];
    while (this.peek() && !")],:".includes(this.peek())) out.push(...this.item());
    return out;
  }
  number(fallback) {
    const start = this.pos;
    while (/[0-9]/.test(this.peek())) this.pos++;
    return this.pos > start ? Number(this.text.slice(start, this.pos)) : fallback;
  }
  item() {
    const c = this.peek();
    if (c === "(") {
      this.pos++;
      const inner = this.sequence();
      this.expect(")");
      const times = this.number(1);
      return Array.from({ length: times }, () => inner).flat();
    }
    if (c === "[") {
      this.pos++;
      const a = this.sequence();
      const sep = this.peek();
      if (!",:".includes(sep)) throw this.error("expected ',' or ':' inside [ ]");
      this.pos++;
      const b = this.sequence();
      this.expect("]");
      return [...a, ...b, ...invert(a), ...(sep === "," ? invert(b) : [])];
    }
    return this.move();
  }
  move() {
    let base = this.peek();
    if (!BASE_LETTERS.includes(base)) throw this.error(`unknown move ${pyRepr(base)}`);
    this.pos++;
    if (this.peek() === "w" && FACE_LETTERS.includes(base)) {  // Rw == r
      base = base.toLowerCase();
      this.pos++;
    }
    let amount = this.number(1);
    if (this.peek() === "'") {
      amount = -amount;
      this.pos++;
    }
    const token = makeToken(base, amount);
    return token ? [token] : [];
  }
  expect(char) {
    if (this.peek() !== char) throw this.error(`expected ${pyRepr(char)}`);
    this.pos++;
  }
}

/** Parse Singmaster notation into a list of canonical tokens. */
export const parse = (text) => new Parser(text).parse();

// -- algebra on algorithms -------------------------------------------------------------------
/** Reverse the order and invert every move (socks and shoes). */
export function invert(alg) {
  return [...alg].reverse().map((t) => {
    const [base, amount] = splitToken(t);
    return makeToken(base, -amount);
  });
}

/** Merge and cancel moves of the same layer, looking back through same-axis moves. */
export function simplify(alg) {
  const out = [];
  for (const token of alg) {
    const [base, amount] = splitToken(token);
    let i = out.length - 1;
    let merged = false;
    while (i >= 0 && AXIS[out[i][0]] === AXIS[base]) {
      if (out[i][0] === base) {
        const m = makeToken(base, splitToken(out[i])[1] + amount);
        if (m) out[i] = m;
        else out.splice(i, 1);
        merged = true;
        break;
      }
      i--;
    }
    if (!merged) out.push(token);
  }
  return out;
}

/** Length in HTM (slices count 2), QTM (half turns count 2) or STM; rotations are free. */
export function moveCount(alg, metric = "HTM") {
  let total = 0;
  for (const token of alg) {
    const [base, amount] = splitToken(token);
    if ("xyz".includes(base)) continue;
    const isSlice = "MES".includes(base);
    if (metric === "HTM") total += isSlice ? 2 : 1;
    else if (metric === "QTM") total += (amount === 2 ? 2 : 1) * (isSlice ? 2 : 1);
    else if (metric === "STM") total += 1;
    else throw new Error(`unknown metric ${pyRepr(metric)}`);
  }
  return total;
}

/** A small seeded random generator (mulberry32): same seed, same scramble. */
export function rng(seed) {
  if (seed === undefined || seed === null) return Math.random;
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Random-move scramble: never the same face twice, never three moves on one axis. */
export function randomScramble(length = 25, seed = undefined) {
  const random = rng(seed);
  const pick = (s) => s[Math.floor(random() * s.length)];
  const alg = [];
  while (alg.length < length) {
    const face = pick(FACE_LETTERS);
    const last = alg[alg.length - 1], before = alg[alg.length - 2];
    if (last && last[0] === face) continue;
    if (before && AXIS[last[0]] === AXIS[face] && AXIS[face] === AXIS[before[0]]) continue;
    alg.push(makeToken(face, pick([1, 2, 3])));
  }
  return alg;
}
