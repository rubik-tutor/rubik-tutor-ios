/*
 * worker.js — runs the engine in a Web Worker, so searching never freezes the page.
 *
 * Protocol: the page posts {id, name, payload}; the worker answers {id, result} or
 * {id, error}. Requests are handled one at a time, in order (a worker is a single
 * thread) — the browser equivalent of the Python server's lock.
 */
import { handle } from "./api.js?v=5755403e78";

self.onmessage = ({ data: { id, name, payload } }) => {
  try {
    self.postMessage({ id, result: handle(name, payload || {}) });
  } catch (error) {
    const message = error.name === "ApiError" ? error.message : `Lỗi bộ giải: ${error.message}`;
    self.postMessage({ id, error: message });
  }
};
