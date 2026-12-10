/*
 * cube.js — the facelet model (port of rubik/geometry.py + rubik/cube.py).
 *
 * A state is a 54-letter string; a move is a permutation of the 54 stickers with
 * the meaning  new[i] = old[perm[i]]  ("position i receives the sticker from perm[i]").
 *
 * No permutation is typed by hand: the sticker geometry (position + normal of every
 * sticker) and the move definitions (axis + selected layers) come from Python via
 * data.js, and every move is "rotate the stickers of some layers by 90 degrees".
 */
import DATA from "./data.js?v=dd67044808";
import { parse, pyRepr } from "./notation.js?v=dd67044808";

export const FACES = "URFDLB";
export const SOLVED = DATA.solved;

/** The 18 face turns of the half-turn metric, in the solvers' order: U U2 U' R ... */
export const FACE_TURNS = [...FACES].flatMap((f) => [f, f + "2", f + "'"]);

// -- geometry ------------------------------------------------------------------------
const key = (position, normal) => position.join(",") + "|" + normal.join(",");
const INDEX_OF = new Map(DATA.geometry.map(([p, n], i) => [key(p, n), i]));

/** Outward normal of each face: the axis of its clockwise turn. */
export const FACE_NORMALS = Object.fromEntries([...FACES].map((f) => [f, DATA.moves[f].axis]));

/** [position, normal] of sticker i. */
export const faceletLocation = (i) => DATA.geometry[i];
/** Inverse of faceletLocation. */
export const faceletIndex = (position, normal) => INDEX_OF.get(key(position, normal));

export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Quarter turn clockwise seen from outside face `axis`: v' = -(axis × v) + axis (axis·v). */
export function rotateQuarter(v, a) {
  const k = dot(a, v);
  return [
    -(a[1] * v[2] - a[2] * v[1]) + a[0] * k,
    -(a[2] * v[0] - a[0] * v[2]) + a[1] * k,
    -(a[0] * v[1] - a[1] * v[0]) + a[2] * k,
  ];
}

// -- moves as permutations -------------------------------------------------------------
const IDENTITY = Array.from({ length: 54 }, (_, i) => i);

function quarterTurn(axis, layers) {
  const perm = [...IDENTITY];
  for (let source = 0; source < 54; source++) {
    const [position, normal] = faceletLocation(source);
    if (layers.includes(dot(position, axis))) {
      perm[faceletIndex(rotateQuarter(position, axis), rotateQuarter(normal, axis))] = source;
    }
  }
  return perm;
}

/** "Do `first`, then `second`" (see compose() in cube.py). */
export const compose = (first, second) => second.map((j) => first[j]);

/** Every move token ("R", "R2", "R'", "M", "x", "r'", ...) -> its permutation. */
export const MOVES = {};
for (const [name, { axis, layers }] of Object.entries(DATA.moves)) {
  const q = quarterTurn(axis, layers);
  MOVES[name] = q;
  MOVES[name + "2"] = compose(q, q);
  MOVES[name + "'"] = compose(MOVES[name + "2"], q);  // three clockwise = one counter-clockwise
}

// -- the Cube value object -----------------------------------------------------------------
/** An immutable cube state. Equal states have equal `facelets` strings. */
export class Cube {
  constructor(facelets = SOLVED) {
    validate(facelets);
    this.facelets = facelets;
  }

  /** Apply a sticker permutation (cannot break sticker counts: no validation). */
  applyPermutation(perm) {
    const s = this.facelets;
    let out = "";
    for (const i of perm) out += s[i];
    const cube = Object.create(Cube.prototype);
    cube.facelets = out;
    return cube;
  }

  applyMove(token) {
    const perm = MOVES[token];
    if (!perm) throw new Error(`unknown move ${pyRepr(token)}`);
    return this.applyPermutation(perm);
  }

  /** Apply an algorithm given as text ("R U R' U'") or as a list of tokens. */
  apply(moves) {
    const tokens = typeof moves === "string" ? parse(moves) : moves;
    let cube = this;
    for (const t of tokens) cube = cube.applyMove(t);
    return cube;
  }

  /** The 9 stickers of face `name` in reading order. */
  face(name) {
    const f = FACES.indexOf(name);
    return this.facelets.slice(9 * f, 9 * f + 9);
  }

  /** Every face shows one colour (whole-cube rotations allowed). */
  isSolved() {
    for (let f = 0; f < 54; f += 9) {
      for (let i = 1; i < 9; i++) if (this.facelets[f + i] !== this.facelets[f]) return false;
    }
    return true;
  }

  equals(other) { return other instanceof Cube && other.facelets === this.facelets; }
}

/** Syntactic check only: 54 stickers, 9 of each colour (the deeper laws live in cubie.js). */
function validate(facelets) {
  if (typeof facelets !== "string" || facelets.length !== 54) {
    throw new Error(`a cube has 54 stickers, got ${facelets?.length}`);
  }
  const counts = {};
  for (const c of facelets) counts[c] = (counts[c] || 0) + 1;
  const ok = Object.keys(counts).length === 6 && [...FACES].every((f) => counts[f] === 9);
  if (!ok) throw new Error(`each of ${FACES} must appear exactly 9 times, got ${JSON.stringify(counts)}`);
}
