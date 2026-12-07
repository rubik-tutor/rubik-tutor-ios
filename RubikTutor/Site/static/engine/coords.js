/*
 * coords.js — coordinates: part of a cube state as one small integer (port of rubik/coords.py).
 *
 *   twist        orientation of the 8 corners            3^7  = 2187
 *   flip         orientation of the 12 edges             2^11 = 2048
 *   slice_sorted where FR, FL, BL, BR are (and order)     11880
 *   u_edges      where UR, UF, UL, UB are (and order)     11880
 *   d_edges      where DR, DF, DL, DB are (and order)     11880
 *   corners      permutation of the 8 corners            8!   = 40320
 *   ud_edges     permutation of the 8 U/D edges (G1)     8!   = 40320
 *
 * Ranking tricks: the combinatorial number system for subsets, the Lehmer code
 * (factorial number system) for permutations.
 */
import { CubieCube } from "./cubie.js?v=f7fc88def7";
import { FACE_TURNS } from "./cube.js?v=f7fc88def7";

export const PHASE2_MOVES = ["U", "U2", "U'", "D", "D2", "D'", "R2", "L2", "F2", "B2"];
export const U_EDGES = [0, 1, 2, 3];
export const D_EDGES = [4, 5, 6, 7];
export const SLICE_EDGES = [8, 9, 10, 11];

// Binomial coefficients C(n, k) for n <= 12 (Pascal's triangle).
const C = Array.from({ length: 13 }, () => Array(13).fill(0));
for (let n = 0; n <= 12; n++) { C[n][0] = 1; for (let k = 1; k <= n; k++) C[n][k] = C[n - 1][k - 1] + C[n - 1][k]; }
export const comb = (n, k) => (k < 0 || k > n ? 0 : C[n][k]);
const FACT = [1]; for (let i = 1; i <= 12; i++) FACT[i] = FACT[i - 1] * i;

/** Rank a sorted k-subset p0 < p1 < ... as C(p0, 1) + C(p1, 2) + ... */
export function combRank(positions) {
  let r = 0;
  positions.forEach((p, k) => { r += comb(p, k + 1); });
  return r;
}
export function combUnrank(rank, k) {
  const out = [];
  for (let kk = k; kk > 0; kk--) {
    let p = kk - 1;
    while (comb(p + 1, kk) <= rank) p++;
    rank -= comb(p, kk);
    out.push(p);
  }
  return out.reverse();
}

/** Lehmer code: for each element, how many later elements are smaller. */
export function permRank(seq) {
  const n = seq.length;
  let rank = 0;
  for (let i = 0; i < n; i++) {
    let smaller = 0;
    for (let j = i + 1; j < n; j++) if (seq[j] < seq[i]) smaller++;
    rank = rank * (n - i) + smaller;
  }
  return rank;
}
export function permUnrank(rank, n) {
  const remaining = Array.from({ length: n }, (_, i) => i);
  const out = [];
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    out.push(remaining.splice(Math.floor(rank / f), 1)[0]);
    rank %= f;
  }
  return out;
}

// -- the coordinates ------------------------------------------------------------------------
export function twist(c) { let v = 0; for (let i = 0; i < 7; i++) v = v * 3 + c.co[i]; return v; }
export function setTwist(value) {
  const co = Array(8).fill(0);
  for (let i = 6; i >= 0; i--) { co[i] = value % 3; value = Math.floor(value / 3); }
  co[7] = (3 - (co.reduce((a, b) => a + b, 0) % 3)) % 3;
  return new CubieCube(undefined, co);
}
export function flip(c) { let v = 0; for (let i = 0; i < 11; i++) v = v * 2 + c.eo[i]; return v; }
export function setFlip(value) {
  const eo = Array(12).fill(0);
  for (let i = 10; i >= 0; i--) { eo[i] = value % 2; value = Math.floor(value / 2); }
  eo[11] = eo.reduce((a, b) => a + b, 0) % 2;
  return new CubieCube(undefined, undefined, undefined, eo);
}

/** Positions *and* order of four given edges: combRank * 24 + permRank. */
export function edgeSubset(c, pieces) {
  const positions = [], order = [];
  for (let p = 0; p < 12; p++) {
    const k = pieces.indexOf(c.ep[p]);
    if (k >= 0) { positions.push(p); order.push(k); }
  }
  return combRank(positions) * 24 + permRank(order);
}
/** A partial cube: the four tracked edges placed, every other slot holds -1. */
export function setEdgeSubset(value, pieces) {
  const ep = Array(12).fill(-1);
  const positions = combUnrank(Math.floor(value / 24), 4), order = permUnrank(value % 24, 4);
  positions.forEach((p, i) => { ep[p] = pieces[order[i]]; });
  return new CubieCube(undefined, undefined, ep);
}
export const corners = (c) => permRank(c.cp);
export const setCorners = (value) => new CubieCube(permUnrank(value, 8));
/** Permutation of the 8 U/D edges: meaningful only inside G1 (phase 2). */
export const udEdges = (c) => permRank(c.ep.slice(0, 8));
export const setUdEdges = (value) => new CubieCube(undefined, undefined, [...permUnrank(value, 8), ...SLICE_EDGES]);

const coord = (name, size, get, set, moves = FACE_TURNS) => ({ name, size, get, set, moves });
export const COORDS = Object.fromEntries([
  coord("twist", 2187, twist, setTwist),
  coord("flip", 2048, flip, setFlip),
  coord("slice_sorted", 11880, (c) => edgeSubset(c, SLICE_EDGES), (v) => setEdgeSubset(v, SLICE_EDGES)),
  coord("u_edges", 11880, (c) => edgeSubset(c, U_EDGES), (v) => setEdgeSubset(v, U_EDGES)),
  coord("d_edges", 11880, (c) => edgeSubset(c, D_EDGES), (v) => setEdgeSubset(v, D_EDGES)),
  coord("corners", 40320, corners, setCorners),
  coord("ud_edges", 40320, udEdges, setUdEdges, PHASE2_MOVES),
].map((c) => [c.name, c]));

/** Coordinate values of the solved cube (not always 0, e.g. slice_sorted). */
export const SOLVED = Object.fromEntries(Object.values(COORDS).map((c) => [c.name, c.get(new CubieCube())]));

/** Is c in G1 = <U, D, R2, L2, F2, B2>, the goal of phase 1? */
export const inG1 = (c) => twist(c) === 0 && flip(c) === 0 &&
  Math.floor(edgeSubset(c, SLICE_EDGES) / 24) === Math.floor(SOLVED.slice_sorted / 24);
