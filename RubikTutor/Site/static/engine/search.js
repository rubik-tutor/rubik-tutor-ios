/*
 * search.js — IDA* over an implicit state space (port of rubik/search.py).
 *
 * States are any values; `apply(state, move)` generates neighbours on demand and
 * `isGoal(state)` recognises the goal. With an admissible heuristic (never larger
 * than the true distance), cutting branches where depth + h > limit keeps the first
 * solution optimal.
 *
 * Anytime use: every iteration that ends without a solution *proves* that no
 * solution of that length exists, so `lowerBound` grows while the search runs. With a
 * `deadline` (seconds, on the performance.now() clock) the search stops when time is
 * up and still reports what it proved.
 */
import { AXIS } from "./notation.js?v=e45c357279";

const FIRST_OF_PAIR = "URF";

/** Same face twice, or opposite faces in the "wrong" order (only U-D, R-L, F-B). */
export function isRedundant(previous, move) {
  if (previous === null) return false;
  const p = previous[0], m = move[0];
  if (p === m) return true;
  return AXIS[p] === AXIS[m] && !FIRST_OF_PAIR.includes(p);
}

export const now = () => performance.now() / 1000;
const TIMEOUT = Symbol("timeout");

/**
 * Iterative-deepening A* (Korf, 1985).
 * Returns {path, nodes, lowerBound, timedOut}; path is null if not found.
 */
export function idaStar(start, isGoal, moves, apply, heuristic, maxDepth = 20, deadline = null) {
  const path = [];
  let nodes = 0;
  function dfs(state, depthLeft, last) {
    if (isGoal(state)) return true;
    if (depthLeft === 0 || heuristic(state) > depthLeft) return false;
    nodes++;
    if (deadline !== null && (nodes & 0x3ff) === 0 && now() > deadline) throw TIMEOUT;
    for (const move of moves) {
      if (isRedundant(last, move)) continue;
      path.push(move);
      if (dfs(apply(state, move), depthLeft - 1, move)) return true;
      path.pop();
    }
    return false;
  }
  let bound = heuristic(start);
  try {
    for (let limit = bound; limit <= maxDepth; limit++) {
      if (dfs(start, limit, null)) return { path: [...path], nodes, lowerBound: limit, timedOut: false };
      bound = limit + 1;  // proven: nothing within `limit` moves
    }
  } catch (e) {
    if (e !== TIMEOUT) throw e;
    return { path: null, nodes, lowerBound: bound, timedOut: true };
  }
  return { path: null, nodes, lowerBound: bound, timedOut: false };
}

/** IDA* with h = 0: iterative-deepening depth-first search. */
export const iddfs = (start, isGoal, moves, apply, maxDepth = 8, deadline = null) =>
  idaStar(start, isGoal, moves, apply, () => 0, maxDepth, deadline);
