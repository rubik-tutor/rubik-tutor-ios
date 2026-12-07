/*
 * cubie.js — the cubie model (port of rubik/cubie.py).
 *
 * A state is four small arrays (Kociemba's "is replaced by" convention):
 *   cp[i] which corner sits at corner position i,  co[i] its twist (0, 1, 2)
 *   ep[i] which edge sits at edge position i,      eo[i] its flip (0, 1)
 * `a.multiply(b)` means "apply a, then b", the order in which you read an algorithm.
 *
 * verify() checks the three laws of the cube (twist sum ≡ 0 mod 3, flip sum even,
 * equal permutation parities), which is how a mis-entered cube is caught before
 * searching for a solution that does not exist.
 */
import { Cube, FACE_NORMALS, FACES, faceletIndex } from "./cube.js?v=34c8881d13";
import { parse } from "./notation.js?v=34c8881d13";

export const CORNER_NAMES = ["URF", "UFL", "ULB", "UBR", "DFR", "DLF", "DBL", "DRB"];
export const EDGE_NAMES = ["UR", "UF", "UL", "UB", "DR", "DF", "DL", "DB", "FR", "FL", "BL", "BR"];

/** Sticker indices of a piece, in the order of its letters (first = reference sticker). */
function pieceFacelets(name) {
  const normals = [...name].map((f) => FACE_NORMALS[f]);
  const position = [0, 1, 2].map((k) => normals.reduce((sum, n) => sum + n[k], 0));
  return normals.map((n) => faceletIndex(position, n));
}
export const CORNER_FACELETS = CORNER_NAMES.map(pieceFacelets);
export const EDGE_FACELETS = EDGE_NAMES.map(pieceFacelets);

/** The stickers do not describe a reachable state; `kind` says which law is broken. */
export class InvalidCube extends Error {
  constructor(message, kind = "invalid") {
    super(message);
    this.name = "InvalidCube";
    this.kind = kind;
  }
}

/** 0 for an even permutation, 1 for an odd one (counts inversions). */
export function permutationParity(perm) {
  let inversions = 0;
  for (let i = 0; i < perm.length; i++) for (let j = 0; j < i; j++) if (perm[j] > perm[i]) inversions++;
  return inversions % 2;
}

const range = (n) => Array.from({ length: n }, (_, i) => i);
const sameArray = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const MOVE_CACHE = new Map();

export class CubieCube {
  constructor(cp = range(8), co = Array(8).fill(0), ep = range(12), eo = Array(12).fill(0)) {
    this.cp = cp; this.co = co; this.ep = ep; this.eo = eo;
  }

  /** First this, then `other`: position i receives what this had at other.cp[i]. */
  multiply(other) {
    const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
    for (let i = 0; i < 8; i++) {
      const j = other.cp[i];
      cp[i] = this.cp[j];
      co[i] = (this.co[j] + other.co[i]) % 3;
    }
    for (let i = 0; i < 12; i++) {
      const j = other.ep[i];
      ep[i] = this.ep[j];
      eo[i] = (this.eo[j] + other.eo[i]) % 2;
    }
    return new CubieCube(cp, co, ep, eo);
  }

  /** The cubie state of one face turn, read off the facelet model (one source of truth). */
  static move(token) {
    let m = MOVE_CACHE.get(token);
    if (!m) {
      if (!FACES.includes(token[0])) throw new Error(`cubie moves are face turns only, got ${token}`);
      m = CubieCube.fromFacelets(new Cube().applyMove(token).facelets);
      MOVE_CACHE.set(token, m);
    }
    return m;
  }

  /** Apply face-turn tokens (an array or a string). */
  apply(alg) {
    let state = this;
    for (const t of typeof alg === "string" ? parse(alg) : alg) state = state.multiply(CubieCube.move(t));
    return state;
  }

  equals(other) {
    return sameArray(this.cp, other.cp) && sameArray(this.co, other.co) &&
           sameArray(this.ep, other.ep) && sameArray(this.eo, other.eo);
  }

  isSolved() { return this.equals(new CubieCube()); }

  /** Read the pieces off 54 stickers, relative to the centres (rotations are fine). */
  static fromFacelets(facelets) {
    const faceOf = {};
    for (let f = 0; f < 6; f++) faceOf[facelets[9 * f + 4]] = FACES[f];
    if (Object.keys(faceOf).length !== 6) throw new InvalidCube("two centres show the same colour", "colors");
    const s = [...facelets].map((c) => faceOf[c]);

    const cp = [], co = [];
    CORNER_FACELETS.forEach((stickers, pos) => {
      const colours = stickers.map((i) => s[i]);
      const twist = colours.findIndex((c) => c === "U" || c === "D");
      if (twist < 0) throw new InvalidCube(`corner at ${CORNER_NAMES[pos]} has no U/D sticker: ${colours}`, "colors");
      const ordered = [0, 1, 2].map((k) => colours[(twist + k) % 3]).join("");
      const piece = CORNER_NAMES.indexOf(ordered);
      if (piece < 0) throw new InvalidCube(`corner at ${CORNER_NAMES[pos]} has impossible colours ${colours}`, "colors");
      cp.push(piece);
      co.push(twist);
    });

    const ep = [], eo = [];
    EDGE_FACELETS.forEach((stickers, pos) => {
      const [a, b] = stickers.map((i) => s[i]);
      if (EDGE_NAMES.includes(a + b)) { ep.push(EDGE_NAMES.indexOf(a + b)); eo.push(0); }
      else if (EDGE_NAMES.includes(b + a)) { ep.push(EDGE_NAMES.indexOf(b + a)); eo.push(1); }
      else throw new InvalidCube(`edge at ${EDGE_NAMES[pos]} has impossible colours ${a}${b}`, "colors");
    });
    return new CubieCube(cp, co, ep, eo);
  }

  /** Paint the stickers (standard orientation, U on top). */
  toFacelets() {
    const s = [...FACES].flatMap((f) => Array(9).fill(f));
    CORNER_FACELETS.forEach((stickers, pos) => {
      const piece = CORNER_NAMES[this.cp[pos]], twist = this.co[pos];
      for (let k = 0; k < 3; k++) s[stickers[(k + twist) % 3]] = piece[k];
    });
    EDGE_FACELETS.forEach((stickers, pos) => {
      const piece = EDGE_NAMES[this.ep[pos]], flip = this.eo[pos];
      for (let k = 0; k < 2; k++) s[stickers[(k + flip) % 2]] = piece[k];
    });
    return s.join("");
  }

  /** Throw InvalidCube unless this state is reachable by face turns. */
  verify() {
    const sorted = (a) => [...a].sort((x, y) => x - y);
    if (!sameArray(sorted(this.cp), range(8))) throw new InvalidCube("some corner appears twice (or is missing)", "duplicate");
    if (!sameArray(sorted(this.ep), range(12))) throw new InvalidCube("some edge appears twice (or is missing)", "duplicate");
    if (this.co.reduce((a, b) => a + b, 0) % 3) throw new InvalidCube("total corner twist is not 0 mod 3", "twist");
    if (this.eo.reduce((a, b) => a + b, 0) % 2) throw new InvalidCube("total edge flip is odd", "flip");
    if (permutationParity(this.cp) !== permutationParity(this.ep)) {
      throw new InvalidCube("corner and edge permutation parity differ (two pieces are swapped)", "parity");
    }
  }
}

/** A Cube (facelets) or a CubieCube -> CubieCube. */
export const asCubie = (cube) => (cube instanceof CubieCube ? cube : CubieCube.fromFacelets(cube.facelets));
