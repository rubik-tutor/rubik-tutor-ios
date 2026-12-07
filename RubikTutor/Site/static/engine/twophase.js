/*
 * twophase.js — Kociemba's two-phase algorithm and an optimal IDA* solver
 * (port of rubik/twophase.py).
 *
 * Phase 1 reaches the subgroup G1 = <U, D, R2, L2, F2, B2> (no twist, no flip, the
 * four middle edges in the middle layer) with any of the 18 moves; phase 2 solves the
 * cube with the 10 moves of G1. The solver keeps trying longer phase-1 solutions,
 * because a slightly longer phase 1 can lead to a much shorter phase 2 — it improves
 * with time, until `targetLength` is reached or `timeout` seconds have passed.
 *
 * The search order is exactly Python's, so both engines find the same solutions.
 */
import * as coords from "./coords.js?v=34c8881d13";
import { FACE_TURNS } from "./cube.js?v=34c8881d13";
import { asCubie } from "./cubie.js?v=34c8881d13";
import { idaStar, now } from "./search.js?v=34c8881d13";
import { moveTable, phase2Tables, pruningTable, sliceMoveTable, SLICE_SOLVED_COMB } from "./tables.js?v=34c8881d13";

const FACE = Array.from({ length: 18 }, (_, m) => Math.floor(m / 3));
const PHASE2_MOVE_INDEX = coords.PHASE2_MOVES.map((m) => FACE_TURNS.indexOf(m));
const PHASE2_FACE = PHASE2_MOVE_INDEX.map((m) => FACE[m]);

/** Same face twice, or an opposite pair in the "wrong" order. */
const redundant = (lastFace, face) => lastFace === face || lastFace === face + 3;

const STOP = Symbol("stop");  // thrown to unwind the recursion once we are done

class TwoPhaseSolver {
  constructor(cube, targetLength, timeout, maxLength) {
    this.cube = cube;
    this.targetLength = targetLength;
    this.deadline = now() + timeout;
    this.maxLength = maxLength;
    this.best = null;  // {phase1, phase2, moves}
    this.nodes = 0;
    this.twistMove = moveTable("twist");
    this.flipMove = moveTable("flip");
    this.sliceMove = sliceMoveTable();
    this.pruneTwist = pruningTable("phase1_twist");
    this.pruneFlip = pruningTable("phase1_flip");
    [this.spMove, this.cpMove, this.epMove] = phase2Tables();
    this.pruneCp = pruningTable("phase2_corners");
    this.pruneEp = pruningTable("phase2_edges");
  }

  h1(twist, flip, slc) {
    return Math.max(this.pruneTwist[slc * 2187 + twist], this.pruneFlip[slc * 2048 + flip]);
  }

  run() {
    const c = this.cube;
    const twist = coords.twist(c), flip = coords.flip(c);
    const slc = Math.floor(coords.edgeSubset(c, coords.SLICE_EDGES) / 24);
    try {
      for (let depth = this.h1(twist, flip, slc); depth <= this.maxLength; depth++) {
        if (this.best && depth >= this.best.moves.length) break;
        this.phase1(twist, flip, slc, depth, -1, []);
      }
    } catch (e) {
      if (e !== STOP) throw e;
    }
    return this.best || { phase1: [], phase2: [], moves: [] };
  }

  phase1(twist, flip, slc, togo, lastFace, path) {
    if (togo === 0) {
      // Paths ending with a G1 move were already tried without that move.
      if (!path.length || !PHASE2_MOVE_INDEX.includes(path[path.length - 1])) this.startPhase2(path);
      return;
    }
    this.nodes++;
    if ((this.nodes & 0x3ff) === 0 && now() > this.deadline && this.best) throw STOP;
    for (let m = 0; m < 18; m++) {
      const face = FACE[m];
      if (redundant(lastFace, face)) continue;
      const t = this.twistMove[twist * 18 + m], f = this.flipMove[flip * 18 + m], s = this.sliceMove[slc * 18 + m];
      const h = this.h1(t, f, s);
      // Out of reach, or in G1 too early (such paths only leave G1 to come back).
      if (h >= togo || (h === 0 && togo > 1)) continue;
      path.push(m);
      this.phase1(t, f, s, togo - 1, face, path);
      path.pop();
    }
  }

  startPhase2(path1) {
    const c = this.cube.apply(path1.map((m) => FACE_TURNS[m]));
    const cp = coords.corners(c), ep = coords.udEdges(c);
    const sp = coords.edgeSubset(c, coords.SLICE_EDGES) - SLICE_SOLVED_COMB * 24;
    const limit = (this.best ? this.best.moves.length : this.maxLength + 1) - path1.length - 1;
    const lastFace = path1.length ? FACE[path1[path1.length - 1]] : -1;
    const h = Math.max(this.pruneCp[sp * 40320 + cp], this.pruneEp[sp * 40320 + ep]);
    const path2 = [];
    for (let depth = h; depth <= limit; depth++) {
      if (this.phase2(cp, ep, sp, depth, lastFace, path2)) {
        const phase1 = path1.map((m) => FACE_TURNS[m]), phase2 = path2.map((k) => coords.PHASE2_MOVES[k]);
        this.best = { phase1, phase2, moves: [...phase1, ...phase2] };
        if (this.best.moves.length <= this.targetLength) throw STOP;
        return;
      }
    }
  }

  phase2(cp, ep, sp, togo, lastFace, path) {
    if (togo === 0) return cp === 0 && ep === 0 && sp === 0;
    this.nodes++;
    for (let k = 0; k < 10; k++) {
      const face = PHASE2_FACE[k];
      if (redundant(lastFace, face)) continue;
      const ncp = this.cpMove[cp * 10 + k], nep = this.epMove[ep * 10 + k], nsp = this.spMove[sp * 10 + k];
      if (Math.max(this.pruneCp[nsp * 40320 + ncp], this.pruneEp[nsp * 40320 + nep]) >= togo) continue;
      path.push(k);
      if (this.phase2(ncp, nep, nsp, togo - 1, face, path)) return true;
      path.pop();
    }
    return false;
  }
}

function verified(cube) {
  const c = asCubie(cube);
  c.verify();  // never search for a solution that does not exist
  return c;
}

/** Two-phase solve of a Cube or CubieCube. Returns {phase1, phase2, moves}. */
export function solve(cube, { targetLength = 20, timeout = 3.0, maxLength = 30 } = {}) {
  const c = verified(cube);
  if (c.isSolved()) return { phase1: [], phase2: [], moves: [] };
  return new TwoPhaseSolver(c, targetLength, timeout, maxLength).run();
}

// -- optimal solver: one IDA* over the whole cube ------------------------------------------------
const OPTIMAL_COORDS = ["twist", "flip", "slice_sorted", "u_edges", "d_edges", "corners"];
const OPTIMAL_PRUNING = ["phase1_twist", "phase1_flip", "corners", "u_edges", "d_edges"];

/**
 * Build every table the solvers use. Call it *before* starting a clock: a time
 * budget is meant for searching, and the one-off build (~2 s) must not eat it.
 */
export function prepareTables() {
  OPTIMAL_COORDS.forEach(moveTable);
  sliceMoveTable();
  phase2Tables();
  [...OPTIMAL_PRUNING, "phase2_corners", "phase2_edges"].forEach(pruningTable);
}
const MOVE_INDEX = Object.fromEntries(FACE_TURNS.map((m, i) => [m, i]));

/** A shortest solution (half-turn metric), or null if longer than maxDepth (or out of time). */
export const optimalSolve = (cube, maxDepth = 11, deadline = null) => optimalSearch(cube, maxDepth, deadline).path;

/**
 * IDA* over the whole cube: {path, nodes, lowerBound, timedOut}. The heuristic is the
 * maximum of five pattern databases. A stronger heuristic only prunes more: the
 * solution found (the first optimal one in move order) is the same.
 */
export function optimalSearch(cube, maxDepth = 11, deadline = null) {
  const c = verified(cube);
  const tables = OPTIMAL_COORDS.map(moveTable);
  const [pTwist, pFlip, pCorners, pU, pD] = OPTIMAL_PRUNING.map(pruningTable);
  const goal = OPTIMAL_COORDS.map((n) => coords.SOLVED[n]);
  const apply = (state, move) => {
    const m = MOVE_INDEX[move];
    return state.map((v, k) => tables[k][v * 18 + m]);
  };
  const heuristic = ([twist, flip, sliceSorted, uEdges, dEdges, corners]) => {
    const slc = Math.floor(sliceSorted / 24);
    return Math.max(pTwist[slc * 2187 + twist], pFlip[slc * 2048 + flip], pCorners[corners], pU[uEdges], pD[dEdges]);
  };
  const isGoal = (s) => s.every((v, k) => v === goal[k]);
  const start = OPTIMAL_COORDS.map((n) => coords.COORDS[n].get(c));
  return idaStar(start, isGoal, FACE_TURNS, apply, heuristic, maxDepth, deadline);
}
