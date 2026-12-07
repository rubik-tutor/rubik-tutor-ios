/*
 * cfop.js — the CFOP method as a step-by-step tutor (port of the rubik/cfop package).
 *
 * Sections mirror the Python modules:
 *   pieces      tracking a few pieces; exact pattern databases for one step
 *   stages      goal predicates: cross, F2L, OLL, PLL
 *   cross       optimal cross by greedy descent on an exact distance table
 *   f2l         pair-by-pair F2L with IDA* (no D turns), shortest pair first
 *   last layer  "generate and test" recognition: every AUF × every algorithm
 *   solver      the whole method, with the explanations shown to the learner
 *
 * The explanations are the Python f-strings, character for character: the tests
 * compare the lessons produced by both engines.
 */
import DATA from "./data.js?v=5755403e78";
import { Cube, FACE_TURNS } from "./cube.js?v=5755403e78";
import { CORNER_NAMES, CubieCube, EDGE_NAMES } from "./cubie.js?v=5755403e78";
import { moveCount, parse } from "./notation.js?v=5755403e78";
import { idaStar } from "./search.js?v=5755403e78";
import { cached, UNKNOWN } from "./tables.js?v=5755403e78";

// =============================================================================
// pieces — a piece value is position*3 + twist (corner) or position*2 + flip (edge)
// =============================================================================
export const CORNER = "c", EDGE = "e";

/** transitions()[kind][moveIndex][value] -> value after the move. */
function transitions() {
  return cached("piece_transitions", () => {
    const corner = [], edge = [];
    for (const move of FACE_TURNS) {
      const m = CubieCube.move(move);
      const ct = Array(24).fill(0), et = Array(24).fill(0);
      for (let i = 0; i < 8; i++) for (let o = 0; o < 3; o++) ct[m.cp[i] * 3 + o] = i * 3 + (o + m.co[i]) % 3;
      for (let i = 0; i < 12; i++) for (let o = 0; o < 2; o++) et[m.ep[i] * 2 + o] = i * 2 + (o + m.eo[i]) % 2;
      corner.push(ct);
      edge.push(et);
    }
    return { [CORNER]: corner, [EDGE]: edge };
  });
}

export function pieceValue(cube, [kind, k]) {
  if (kind === CORNER) { const i = cube.cp.indexOf(k); return i * 3 + cube.co[i]; }
  const i = cube.ep.indexOf(k);
  return i * 2 + cube.eo[i];
}
export const homeValue = ([kind, k]) => (kind === CORNER ? k * 3 : k * 2);
export const pieceName = ([kind, k]) => (kind === CORNER ? CORNER_NAMES[k] : EDGE_NAMES[k]);

export class PieceGroup {
  constructor(pieces) { this.pieces = pieces; }
  values(cube) { return this.pieces.map((p) => pieceValue(cube, p)); }
  get home() { return this.pieces.map(homeValue); }
  apply(values, moveIndex) {
    const t = transitions();
    return values.map((v, i) => t[this.pieces[i][0]][moveIndex][v]);
  }
  static pack(values) {
    let index = 0;
    for (let i = values.length - 1; i >= 0; i--) index = index * 24 + values[i];
    return index;
  }
}

/** Exact distance-to-solved for a few pieces (BFS); greedy descent is then optimal. */
export class PatternDB {
  constructor(name, pieces) {
    this.name = name;
    this.group = new PieceGroup(pieces);
    this.table = cached("pdb_" + name, () => this.build());
  }
  build() {
    const g = this.group;
    const dist = new Uint8Array(24 ** g.pieces.length).fill(UNKNOWN);
    const start = g.home;
    dist[PieceGroup.pack(start)] = 0;
    let frontier = [start], depth = 0;
    while (frontier.length) {
      depth++;
      const next = [];
      for (const values of frontier) {
        for (let m = 0; m < 18; m++) {
          const v = g.apply(values, m), i = PieceGroup.pack(v);
          if (dist[i] === UNKNOWN) { dist[i] = depth; next.push(v); }
        }
      }
      frontier = next;
    }
    return dist;
  }
  distance(values) { return this.table[PieceGroup.pack(values)]; }
  /** One optimal sequence: from distance d some move always leads to d - 1. */
  solve(values) {
    const path = [];
    let d = this.distance(values);
    while (d > 0) {
      for (let m = 0; m < 18; m++) {
        const v = this.group.apply(values, m);
        if (this.distance(v) === d - 1) { path.push(FACE_TURNS[m]); values = v; d--; break; }
      }
    }
    return path;
  }
  /** Every optimal sequence (up to `limit`). */
  allOptimal(values, limit = 50) {
    const out = [];
    const walk = (v, d, path) => {
      if (out.length >= limit) return;
      if (d === 0) { out.push([...path]); return; }
      for (let m = 0; m < 18; m++) {
        if (path.length && path[path.length - 1][0] === FACE_TURNS[m][0]) continue;
        const w = this.group.apply(v, m);
        if (this.distance(w) === d - 1) { path.push(FACE_TURNS[m]); walk(w, d - 1, path); path.pop(); }
      }
    };
    walk(values, this.distance(values), []);
    return out;
  }
}

// =============================================================================
// stages — what "done" means at each CFOP stage (cross on D)
// =============================================================================
export const CROSS_EDGES = [[EDGE, 4], [EDGE, 5], [EDGE, 6], [EDGE, 7]];
export const SLOTS = {
  FR: [[CORNER, 4], [EDGE, 8]],
  FL: [[CORNER, 5], [EDGE, 9]],
  BL: [[CORNER, 6], [EDGE, 10]],
  BR: [[CORNER, 7], [EDGE, 11]],
};
export const SLOT_NAMES_VI = DATA.slotNamesVi;

const piecesSolved = (cube, pieces) => pieces.every((p) => pieceValue(cube, p) === homeValue(p));
export const crossSolved = (cube) => piecesSolved(cube, CROSS_EDGES);
export const slotSolved = (cube, slot) => piecesSolved(cube, SLOTS[slot]);
export const f2lSolved = (cube) => crossSolved(cube) && Object.keys(SLOTS).every((s) => slotSolved(cube, s));
export const lastLayerEdgesOriented = (cube) => f2lSolved(cube) && !cube.eo.slice(0, 4).some(Boolean);
export const ollSolved = (cube) => lastLayerEdgesOriented(cube) && !cube.co.slice(0, 4).some(Boolean);
const upToAuf = (cube, check) => ["", "U", "U2", "U'"].some((auf) => check(cube.apply(auf)));
export const lastLayerCornersPermuted = (cube) =>
  ollSolved(cube) && upToAuf(cube, (c) => c.cp.slice(0, 4).every((x, i) => x === i));
export const solvedUpToAuf = (cube) => ollSolved(cube) && upToAuf(cube, (c) => c.isSolved());

// =============================================================================
// cross and F2L
// =============================================================================
const crossDb = () => cached("cross_db", () => new PatternDB("cross", CROSS_EDGES));
export const solveCross = (cube) => crossDb().solve(crossDb().group.values(cube));
export const allOptimalCrosses = (cube, limit = 20) => crossDb().allOptimal(crossDb().group.values(cube), limit);

/** Humans rarely turn D during F2L (it disturbs the cross). */
export const F2L_MOVES = FACE_TURNS.filter((m) => m[0] !== "D");
const F2L_INDEX = Object.fromEntries(F2L_MOVES.map((m) => [m, FACE_TURNS.indexOf(m)]));
const pairDb = (slot) => cached("pair_db_" + slot, () => new PatternDB("pair_" + slot, SLOTS[slot]));

/** Shortest sequence (no D) solving `slot` while keeping the cross and `solvedSlots`. */
export function solvePair(cube, slot, solvedSlots, maxDepth = 12) {
  const all = [...solvedSlots, slot];
  const group = new PieceGroup([...CROSS_EDGES, ...all.flatMap((s) => SLOTS[s])]);
  const goal = group.home;
  const dbs = [[crossDb(), 0, 4], ...all.map((s, k) => [pairDb(s), 4 + 2 * k, 6 + 2 * k])];
  const heuristic = (values) => Math.max(...dbs.map(([db, a, b]) => db.distance(values.slice(a, b))));
  const apply = (values, move) => group.apply(values, F2L_INDEX[move]);
  const isGoal = (v) => v.every((x, i) => x === goal[i]);
  return idaStar(group.values(cube), isGoal, F2L_MOVES, apply, heuristic, maxDepth).path;
}

/** Try every unsolved slot; keep the one with the shortest solution ("look ahead"). */
export function bestNextPair(cube, solvedSlots) {
  let best = null;
  for (const slot of Object.keys(SLOTS)) {
    if (solvedSlots.includes(slot)) continue;
    const limit = best ? best.moves.length - 1 : 14;
    const moves = solvePair(cube, slot, solvedSlots, limit);
    if (moves !== null && (best === null || moves.length < best.moves.length)) best = { slot, moves };
  }
  if (best === null) throw new Error("no F2L pair found within the depth limit");
  return best;
}

export function solveF2l(cube) {
  if (!crossSolved(cube)) throw new Error("solve the cross first");
  const solved = Object.keys(SLOTS).filter((s) => slotSolved(cube, s));
  const steps = [];
  while (solved.length < 4) {
    const step = bestNextPair(cube, solved);
    cube = cube.apply(step.moves);
    solved.push(step.slot);
    steps.push(step);
  }
  return steps;
}

// =============================================================================
// last layer — recognise by trying every AUF with every algorithm
// =============================================================================
export const ALGORITHMS = DATA.algorithms;
export const AUFS = ["", "U", "U'", "U2"];

/** Any algorithm (slices, wide moves, rotations) via the facelet model. */
export const applyAlg = (cube, alg) => CubieCube.fromFacelets(new Cube(cube.toFacelets()).apply(alg).facelets);

/** The first {auf, case, moves} whose algorithm reaches `goal`; null if already there. */
export function recognise(cube, cases, goal) {
  if (goal(cube)) return null;
  for (const auf of AUFS) {
    const before = cube.apply(auf);
    for (const c of cases) {
      if (goal(applyAlg(before, c.alg))) return { auf, case: c, moves: [...parse(auf), ...parse(c.alg)] };
    }
  }
  throw new Error("no algorithm in the set solves this case");
}

export function finalAuf(cube) {
  for (const auf of AUFS) if (cube.apply(auf).isSolved()) return auf;
  throw new Error("cube is not solved up to a U turn");
}

// =============================================================================
// solver — the whole method with explanations
// =============================================================================
export const ROTATION_TO_BOTTOM = DATA.rotationToBottom;

/** Vietnamese colour name of the centre on `face` (in the cube's current frame). */
export const colourOfFace = (cube, face) => DATA.colorNamesVi[cube.face(face)[4]];
const pieceColours = (cube, piece) => [...pieceName(piece)].map((f) => colourOfFace(cube, f)).join("-");

/** Move count per stage (HTM), in the order the stages appear. */
export function byStage(steps) {
  const totals = {};
  for (const s of steps) totals[s.stage] = (totals[s.stage] || 0) + moveCount(s.moves);
  return totals;
}

/**
 * Solve a facelet Cube with CFOP. Returns {start, steps}; each step has
 * stage, title, moves, explanation, case, cubeAfter and caseView (the case after AUF).
 */
export function solveCfop(cube, crossFace = "D", lastLayer = "4LLL") {
  CubieCube.fromFacelets(cube.facelets).verify();
  const steps = [];
  let current = cube;
  const add = (stage, title, moves, explanation, theCase = null, caseView = null) => {
    current = current.apply(moves);
    steps.push({ stage, title, moves: [...moves], explanation, case: theCase, cubeAfter: current, caseView });
  };

  // 0. hold the cube
  const rotation = ROTATION_TO_BOTTOM[crossFace];
  if (rotation) {
    const colour = colourOfFace(cube, crossFace);
    add("Rotation", "Cầm khối", parse(rotation),
        `Xoay cả khối (${rotation}) để tâm màu ${colour} nằm ở mặt dưới (D). ` +
        "Từ giờ mọi nước đi được tính theo hướng cầm mới.");
  }

  // 1. cross
  const cubie = CubieCube.fromFacelets(current.facelets);
  const cross = solveCross(cubie);
  const colour = colourOfFace(current, "D");
  const alternatives = allOptimalCrosses(cubie, 10).length;
  add("Cross", `Cross ${colour}`, cross,
      `Đưa 4 cạnh có màu ${colour} về mặt dưới, mỗi cạnh khớp với tâm bên cạnh. ` +
      `Đây là lời giải tối ưu: ${cross.length} nước` +
      (alternatives > 1 ? ` (có ít nhất ${alternatives} cách tối ưu khác nhau).` : ".") +
      " Mẹo: hãy lên kế hoạch cả cross trong 15 giây quan sát.");

  // 2. F2L
  solveF2l(CubieCube.fromFacelets(current.facelets)).forEach((pair, i) => {
    const [corner, edge] = SLOTS[pair.slot];
    const name = SLOT_NAMES_VI[pair.slot];
    add("F2L", `F2L #${i + 1} — khe ${name} (${pair.slot})`, pair.moves,
        `Ghép góc ${pieceColours(current, corner)} với cạnh ${pieceColours(current, edge)} ` +
        `thành một cặp rồi đưa vào khe ${name}, không phá cross và các cặp đã xong. ` +
        `Cặp này được chọn vì nó ngắn nhất trong các cặp còn lại (${pair.moves.length} nước).`);
  });

  // 3/4. last layer
  const looks = [
    ["OLL", "OLL 1/2 — định hướng cạnh", ALGORITHMS.OLL_EDGES, lastLayerEdgesOriented],
    ["OLL", "OLL 2/2 — định hướng góc", ALGORITHMS.OLL_CORNERS, ollSolved],
  ];
  if (lastLayer === "full-pll") looks.push(["PLL", "PLL — hoán vị lớp trên", ALGORITHMS.PLL, solvedUpToAuf]);
  else if (lastLayer === "4LLL") {
    looks.push(["PLL", "PLL 1/2 — hoán vị góc", ALGORITHMS.PLL_CORNERS, lastLayerCornersPermuted],
               ["PLL", "PLL 2/2 — hoán vị cạnh", ALGORITHMS.PLL_EDGES, solvedUpToAuf]);
  } else throw new Error(`unknown last-layer method ${lastLayer}`);

  const top = colourOfFace(current, "U");
  for (const [stage, title, cases, goal] of looks) {
    const match = recognise(CubieCube.fromFacelets(current.facelets), cases, goal);
    if (match === null) {
      steps.push({ stage, title, moves: [], explanation: "Bước này đã xong sẵn — bỏ qua (skip)!",
                   case: null, cubeAfter: current, caseView: null });
      continue;
    }
    const c = match.case;
    const doIt = match.auf ? `Xoay ${match.auf} để đặt trường hợp đúng vị trí, rồi thực hiện` : "Thực hiện";
    add(stage, `${title}: ${c.name}`, match.moves,
        `Trường hợp '${c.name}' (mặt trên màu ${top}). Nhận diện: ${c.hint} ${doIt} công thức ${c.alg}.`,
        c, current.apply(match.auf));
  }

  // 5. AUF
  const auf = finalAuf(CubieCube.fromFacelets(current.facelets));
  if (auf) add("AUF", "AUF — chỉnh lớp trên", parse(auf), `Xoay ${auf} để hoàn tất khối Rubik.`);
  return { start: cube, steps };
}
