/*
 * tutor.js — the hint engine (port of rubik/tutor.py): "what should I do next?"
 *
 * Two kinds of help: the machine's answer (the shortest solution we can find within
 * a time budget) and the teacher's answer (the CFOP stage and the next step).
 *
 * The shortest solution is squeezed between two bounds: two-phase gives an upper
 * bound almost instantly; IDA* raises a proven lower bound depth by depth. If they
 * meet before the deadline, the answer is proven optimal. A *time* budget, not a
 * depth limit, because the cost of a proof depends on how well the pattern databases
 * see the state: a PLL case looks "almost solved" to them (no twist, no flip, middle
 * edges home), so proving a 14-move E-perm optimal would take ~50 s here.
 */
import { FACE_TURNS } from "./cube.js?v=fa785de4ac";
import { asCubie, CubieCube } from "./cubie.js?v=fa785de4ac";
import { crossSolved, f2lSolved, ollSolved, ROTATION_TO_BOTTOM, slotSolved, SLOTS, solveCfop, solvedUpToAuf } from "./cfop.js?v=fa785de4ac";
import { now } from "./search.js?v=fa785de4ac";
import { optimalSearch, prepareTables, solve } from "./twophase.js?v=fa785de4ac";

/*
 * Same strategy as Python, different budgets: JavaScript searches ~30x faster, so a
 * shorter wait proves deeper (Python: 3 s each, best-first depth 7).
 */
/** Seconds allowed for proving a hint optimal. */
export const SHORTEST_BUDGET = 1.5;
/** Seconds allowed for listing every optimal first move. */
export const BEST_FIRST_BUDGET = 1.0;
/** Depth limit for "every optimal first move". */
export const BEST_FIRST_DEPTH = 9;

/** {moves, optimal, lowerBound}: the shortest solution found within `budget` seconds. */
export function shortestSolution(cube, budget = SHORTEST_BUDGET) {
  const c = asCubie(cube);
  if (c.isSolved()) return { moves: [], optimal: true, lowerBound: 0 };
  prepareTables();  // the budget is for searching, not for a one-off table build
  const deadline = now() + budget;
  const upper = solve(c, { timeout: budget }).moves;          // upper bound, usually instant
  const result = optimalSearch(c, upper.length, deadline);    // lower bound, until the deadline
  if (result.path !== null) return { moves: result.path, optimal: true, lowerBound: result.path.length };
  return { moves: upper, optimal: false, lowerBound: result.lowerBound };
}

/**
 * [distance, moves]: every move that starts some optimal solution. [-1, []] if the
 * cube is farther than maxDepth or the searches do not finish within `budget`
 * seconds (a partial list would wrongly suggest the missing moves are not optimal).
 */
export function bestFirstMoves(cube, maxDepth = 8, budget = null) {
  const c = asCubie(cube);
  if (c.isSolved()) return [0, []];
  prepareTables();
  const deadline = budget === null ? null : now() + budget;
  const best = optimalSearch(c, maxDepth, deadline);
  if (best.path === null) return [-1, []];
  const d = best.path.length;
  const good = [];
  for (const move of FACE_TURNS) {
    const rest = optimalSearch(c.multiply(CubieCube.move(move)), d - 1, deadline);
    if (rest.timedOut) return [-1, []];
    if (rest.path !== null) good.push(move);
  }
  return [d, good];
}

/** Name of the CFOP stage the cube is in (cross on D). */
export function cfopStage(cube) {
  const c = asCubie(cube);
  if (c.isSolved()) return "Solved";
  if (!crossSolved(c)) return "Cross";
  if (!f2lSolved(c)) return `F2L (${Object.keys(SLOTS).filter((s) => slotSolved(c, s)).length}/4)`;
  if (!ollSolved(c)) return "OLL";
  if (!solvedUpToAuf(c)) return "PLL";
  return "AUF";
}

/** Plain-text hint, as printed by `rubik hint`. */
function hintText(h) {
  if (h.stage === "Solved") return "Khối Rubik đã được giải xong!";
  const kind = h.shortest.optimal ? "tối ưu (đã chứng minh ngắn nhất)"
    : `gần tối ưu (thuật toán hai pha; chắc chắn cần ít nhất ${h.shortest.lowerBound} nước)`;
  const lines = [`Giai đoạn hiện tại: ${h.stage}`];
  if (h.cfop && h.cfop.steps[0].stage === "Rotation") lines.push(`Trước tiên: ${h.cfop.steps[0].explanation}`);
  const show = (s) => lines.push(`Bước CFOP tiếp theo — ${s.title}: ${s.moves.join(" ")}`, `  ${s.explanation}`);
  if (h.nextStep !== null && h.nextStep.stage !== "Rotation") show(h.nextStep);
  else if (h.nextStep !== null) {
    const following = h.cfop.steps.slice(1).find((s) => s.moves.length);
    if (following) show(following);
  }
  lines.push(`Lời giải ngắn nhất tìm được (${h.shortest.moves.length} nước, ${kind}; giữ nguyên hướng cầm hiện tại):`);
  lines.push("  " + h.shortest.moves.join(" "));
  return lines.join("\n");
}

/** Both kinds of help for a facelet Cube; `crossFace` holds the player's cross colour. */
export function hint(cube, crossFace = "D") {
  const stage = cfopStage(cube.apply(ROTATION_TO_BOTTOM[crossFace]));
  let h;
  if (stage === "Solved") h = { stage, nextStep: null, shortest: { moves: [], optimal: true, lowerBound: 0 }, cfop: null };
  else {
    const cfop = solveCfop(cube, crossFace);
    h = { stage, nextStep: cfop.steps.find((s) => s.moves.length) || null, shortest: shortestSolution(cube), cfop };
  }
  h.text = () => hintText(h);
  return h;
}
