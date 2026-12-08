/*
 * tables.js — move tables and pruning tables (port of rubik/tables.py).
 *
 * Move table: table[value * nMoves + move] = value after the move (one lookup per move).
 * Pruning table (pattern database): BFS backwards from the goal over the product of two
 * coordinates; the exact distance of that *aspect* of the cube is an admissible
 * heuristic for IDA*.
 *
 * Python caches the tables on disk; the browser simply builds them once per page
 * (about a second in a Web Worker) and keeps them in memory. Typed arrays
 * (Uint16Array, Uint8Array) play the role of Python's array('H') and bytearray.
 */
import { COORDS, PHASE2_MOVES, SOLVED } from "./coords.js?v=d4bac98881";
import { CubieCube } from "./cubie.js?v=d4bac98881";
import { FACE_TURNS } from "./cube.js?v=d4bac98881";

export const UNKNOWN = 255;
export const PHASE2_COLUMNS = PHASE2_MOVES.map((m) => FACE_TURNS.indexOf(m));
export const SLICE_SOLVED_COMB = Math.floor(SOLVED.slice_sorted / 24);

const memo = new Map();
/** Build a table once and keep it (the role of Python's @cache + disk cache). */
export function cached(name, build) {
  if (!memo.has(name)) memo.set(name, build());
  return memo.get(name);
}

export function moveTable(name) {
  return cached("move_" + name, () => {
    const c = COORDS[name], n = c.moves.length;
    const moves = c.moves.map((m) => CubieCube.move(m));
    const table = new Uint16Array(c.size * n);
    for (let value = 0; value < c.size; value++) {
      const partial = c.set(value);
      for (let k = 0; k < n; k++) table[value * n + k] = c.get(partial.multiply(moves[k]));
    }
    return table;
  });
}

/** The 495-valued "slice" coordinate: which positions, ignoring the order. */
export function sliceMoveTable() {
  return cached("slice", () => {
    const sorted = moveTable("slice_sorted");
    const table = new Uint16Array(495 * 18);
    for (let s = 0; s < 495; s++) for (let m = 0; m < 18; m++) table[s * 18 + m] = Math.floor(sorted[s * 24 * 18 + m] / 24);
    return table;
  });
}

function restrict(table, offset, count, columns, width = 18) {
  const n = columns.length, out = new Uint16Array(count * n);
  for (let v = 0; v < count; v++) {
    const row = (v + offset) * width;
    columns.forEach((col, k) => { out[v * n + k] = table[row + col] - offset; });
  }
  return out;
}

/** [slice permutation 24×10, corners 40320×10, ud_edges 40320×10] move tables. */
export function phase2Tables() {
  return cached("phase2", () => [
    restrict(moveTable("slice_sorted"), SLICE_SOLVED_COMB * 24, 24, PHASE2_COLUMNS),
    restrict(moveTable("corners"), 0, 40320, PHASE2_COLUMNS),
    moveTable("ud_edges"),
  ]);
}

/** Exact distances in the product space a × b (index a * sizeB + b), layer by layer. */
export function bfsDistances(moveA, sizeA, moveB, sizeB, nMoves, goal) {
  const dist = new Uint8Array(sizeA * sizeB).fill(UNKNOWN);
  dist[goal] = 0;
  let frontier = [goal], depth = 0;
  while (frontier.length) {
    depth++;
    const next = [];
    for (const index of frontier) {
      const ra = Math.floor(index / sizeB) * nMoves, rb = (index % sizeB) * nMoves;
      for (let m = 0; m < nMoves; m++) {
        const j = moveA[ra + m] * sizeB + moveB[rb + m];
        if (dist[j] === UNKNOWN) { dist[j] = depth; next.push(j); }
      }
    }
    frontier = next;
  }
  return dist;
}

/**
 * phase1_twist (slice, twist) 495×2187 · phase1_flip (slice, flip) 495×2048 ·
 * phase2_corners / phase2_edges (slice perm, corners / ud_edges) 24×40320 ·
 * corners 40320 · u_edges / d_edges 11880 (the 4 U / D edges: tiny, but the only
 * tables that see anything in a last-layer state, where the phase-1 tables say 0).
 */
export function pruningTable(name) {
  return cached("prune_" + name, () => {
    switch (name) {
      case "phase1_twist":
        return bfsDistances(sliceMoveTable(), 495, moveTable("twist"), 2187, 18, SLICE_SOLVED_COMB * 2187);
      case "phase1_flip":
        return bfsDistances(sliceMoveTable(), 495, moveTable("flip"), 2048, 18, SLICE_SOLVED_COMB * 2048);
      case "phase2_corners":
      case "phase2_edges": {
        const [slicePerm, cornersTable, edgesTable] = phase2Tables();
        return bfsDistances(slicePerm, 24, name === "phase2_corners" ? cornersTable : edgesTable, 40320, 10, 0);
      }
      case "corners":
      case "u_edges":
      case "d_edges":  // a 1-valued dummy coordinate times the real one
        return bfsDistances(new Uint16Array(18), 1, moveTable(name), COORDS[name].size, 18, SOLVED[name]);
      default:
        throw new Error("unknown pruning table " + name);
    }
  });
}
