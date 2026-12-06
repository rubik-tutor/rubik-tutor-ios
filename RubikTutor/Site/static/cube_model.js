/*
 * cube_model.js — a DOM-free model of the cube for the 3D viewer.
 *
 * The browser cannot import our Python code, so the viewer needs its own model.
 * To avoid *two* sources of truth, every geometric fact comes from Python as data:
 *   - `geometry[i] = [position, normal]` of sticker i      (rubik.geometry)
 *   - `moves[base] = {axis, layers}` for every move letter (rubik.cube)
 * and the test suite runs this file under Node to check it reproduces the Python
 * facelet model move by move.
 *
 * Representation: 27 cubies. Each cubie has a position (integer vector) and an
 * orientation (3x3 integer matrix). Its stickers store their colour and their normal
 * in the cubie's *local* frame. A sticker's world normal is `orientation * local`.
 */
"use strict";

/** Rotate v a quarter turn clockwise when looking at the face `axis` (as in Python). */
function rotateQuarter(v, a) {
  const c = [a[1] * v[2] - a[2] * v[1], a[2] * v[0] - a[0] * v[2], a[0] * v[1] - a[1] * v[0]];
  const k = a[0] * v[0] + a[1] * v[1] + a[2] * v[2];
  return [-c[0] + a[0] * k, -c[1] + a[1] * k, -c[2] + a[2] * k];
}

/** 3x3 matrix (array of rows) times vector. */
function mulMatVec(m, v) {
  return m.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);
}

/** 3x3 matrix product a * b. */
function mulMat(a, b) {
  return a.map((row) => [0, 1, 2].map((j) => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j]));
}

/** Matrix of a quarter turn: its columns are the images of the unit vectors. */
function quarterMatrix(axis) {
  const cols = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((e) => rotateQuarter(e, axis));
  return [0, 1, 2].map((i) => [cols[0][i], cols[1][i], cols[2][i]]);
}

const IDENTITY = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const key = (v) => v.join(",");

/** Split a token like "R'" into {base, quarters} with quarters in {1, 2, 3}. */
function parseToken(token) {
  const base = token[0];
  const suffix = token.slice(1);
  const quarters = { "": 1, "2": 2, "'": 3 }[suffix];
  if (quarters === undefined) throw new Error("bad move token " + token);
  return { base, quarters };
}

class CubeModel {
  /**
   * @param {Array} geometry  geometry[i] = [position, normal] of sticker i
   * @param {Object} moves    moves[base] = {axis: [x,y,z], layers: [..]}
   * @param {string} facelets 54 colour letters (sticker i has colour facelets[i])
   */
  constructor(geometry, moves, facelets) {
    this.geometry = geometry;
    this.moves = moves;
    this.indexOf = new Map(geometry.map(([p, n], i) => [key(p) + "|" + key(n), i]));
    const byPos = new Map();
    for (let x = -1; x <= 1; x++)
      for (let y = -1; y <= 1; y++)
        for (let z = -1; z <= 1; z++) {
          byPos.set(key([x, y, z]), { home: [x, y, z], pos: [x, y, z], orient: IDENTITY, stickers: [] });
        }
    geometry.forEach(([p, n], i) => byPos.get(key(p)).stickers.push({ normal: n, color: facelets[i] }));
    this.cubies = [...byPos.values()];
  }

  /** Cubies turned by a move: those whose layer (position · axis) is selected. */
  layer(base) {
    const def = this.moves[base];
    if (!def) throw new Error("unknown move " + base);
    const { axis, layers } = def;
    return this.cubies.filter((c) => layers.includes(c.pos[0] * axis[0] + c.pos[1] * axis[1] + c.pos[2] * axis[2]));
  }

  /** Apply a move instantly ("bake" it into positions and orientations). */
  apply(token) {
    const { base, quarters } = parseToken(token);
    const axis = this.moves[base].axis;
    const q = quarterMatrix(axis);
    for (const cubie of this.layer(base)) {
      for (let k = 0; k < quarters; k++) {
        cubie.pos = rotateQuarter(cubie.pos, axis);
        cubie.orient = mulMat(q, cubie.orient);
      }
    }
  }

  /** Read the state back as a 54-letter facelet string (inverse of the constructor). */
  facelets() {
    const out = new Array(54);
    for (const cubie of this.cubies)
      for (const s of cubie.stickers) {
        const n = mulMatVec(cubie.orient, s.normal);
        out[this.indexOf.get(key(cubie.pos) + "|" + key(n))] = s.color;
      }
    return out.join("");
  }
}

if (typeof module !== "undefined") module.exports = { CubeModel, parseToken, rotateQuarter };
