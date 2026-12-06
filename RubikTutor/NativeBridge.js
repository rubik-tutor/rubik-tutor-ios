/*
 * NativeBridge.js — injected by the iOS app into the web app, before any of its scripts
 * (WKUserScript, injection at document start). The web app itself is unchanged: it is
 * the same site as https://rubik-tutor.github.io, and runs the same in a browser.
 *
 * 1. Vibration. Safari on iOS has no navigator.vibrate, so the web app hides its
 *    "Rung" switch there. We define navigator.vibrate and hand the pattern to Swift
 *    (Haptics.swift), which plays it on the Taptic Engine: a magnet's "click".
 * 2. App feel: no pinch or double-tap zoom, no long-press callout on buttons and cube.
 *
 * Outside the app (no window.webkit.messageHandlers.haptic) nothing is changed.
 */
(() => {
  const handlers = window.webkit && window.webkit.messageHandlers;
  if (!handlers || !handlers.haptic) return;

  Object.defineProperty(navigator, "vibrate", {
    configurable: true,
    value(pattern) {
      try { handlers.haptic.postMessage(pattern); return true; } catch (e) { return false; }
    },
  });

  document.addEventListener("DOMContentLoaded", () => {
    const viewport = document.querySelector('meta[name="viewport"]');
    if (viewport) viewport.content = "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no";
    const style = document.createElement("style");
    style.textContent = `
      body { -webkit-touch-callout: none; touch-action: manipulation; }
      button, .scene, .card, .chip { -webkit-user-select: none; user-select: none; }`;
    document.head.appendChild(style);
  });
})();
