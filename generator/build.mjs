import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { buildSentenceGlyphs, SLANT } from "./glyphs.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DIST = path.join(ROOT, "dist");
const PLUGIN_DIR = path.join(
  os.homedir(),
  ".gemini",
  "config",
  "plugins",
  "onepage-hello-theme",
);

const VIEWBOX_W = 1600;
const VIEWBOX_H = 1000;
const X_SCALE = 38.5;
const Y_SCALE = 38.5;
const BASELINE_Y = 232;

// ---------------- Geometry: Uniform Cubic B-Spline ----------------

function toCubicSegments(points) {
  const n = points.length;
  if (n < 2) throw new Error("Need at least 2 control points");
  const pFirstGhost = [2 * points[0][0] - points[1][0], 2 * points[0][1] - points[1][1]];
  const pLastGhost = [
    2 * points[n - 1][0] - points[n - 2][0],
    2 * points[n - 1][1] - points[n - 2][1],
  ];
  const q = [pFirstGhost, ...points, pLastGhost];

  const segs = [];
  for (let i = 1; i <= q.length - 3; i++) {
    const pm1 = q[i - 1];
    const p0 = q[i];
    const p1 = q[i + 1];
    const p2 = q[i + 2];
    const b0 = [(pm1[0] + 4 * p0[0] + p1[0]) / 6, (pm1[1] + 4 * p0[1] + p1[1]) / 6];
    const b1 = [(2 * p0[0] + p1[0]) / 3, (2 * p0[1] + p1[1]) / 3];
    const b2 = [(p0[0] + 2 * p1[0]) / 3, (p0[1] + 2 * p1[1]) / 3];
    const b3 = [(p0[0] + 4 * p1[0] + p2[0]) / 6, (p0[1] + 4 * p1[1] + p2[1]) / 6];
    segs.push([b0, b1, b2, b3]);
  }
  return segs;
}

function evalCubic(seg, t) {
  const [p0, p1, p2, p3] = seg;
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  const a = mt2 * mt;
  const b = 3 * mt2 * t;
  const c = 3 * mt * t2;
  const d = t2 * t;
  return [
    a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
    a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1],
  ];
}

function segsToSvgPath(segs) {
  const fmt = (n) => n.toFixed(1);
  let d = `M ${fmt(segs[0][0][0])} ${fmt(segs[0][0][1])}`;
  for (const [, b1, b2, b3] of segs) {
    d += ` C ${fmt(b1[0])} ${fmt(b1[1])}, ${fmt(b2[0])} ${fmt(b2[1])}, ${fmt(b3[0])} ${fmt(b3[1])}`;
  }
  return d;
}

/**
 * Sample arc length + compute vertical-slowdown rhythm keyTimes / values.
 */
function computeWordRhythm(segs, sampleStepsPerSeg = 120, keyCount = 56) {
  const pts = [];
  let totalLen = 0;
  let prev = evalCubic(segs[0], 0);
  pts.push({ x: prev[0], y: prev[1], s: 0 });

  for (const seg of segs) {
    for (let j = 1; j <= sampleStepsPerSeg; j++) {
      const t = j / sampleStepsPerSeg;
      const cur = evalCubic(seg, t);
      const dist = Math.hypot(cur[0] - prev[0], cur[1] - prev[1]);
      totalLen += dist;
      pts.push({ x: cur[0], y: cur[1], s: totalLen });
      prev = cur;
    }
  }

  const getPointAtS = (sTarget) => {
    let lo = 0;
    let hi = pts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (pts[mid].s < sTarget) lo = mid + 1;
      else hi = mid;
    }
    const i = Math.max(1, lo);
    const a = pts[i - 1];
    const b = pts[i];
    const span = b.s - a.s || 1;
    const f = Math.max(0, Math.min(1, (sTarget - a.s) / span));
    return [a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f];
  };

  // Divide arc length into M uniform segments and weight vertical travel slower
  const M = 96;
  const tau = [0];
  let pPrev = getPointAtS(0);
  let wSum = 0;
  for (let k = 1; k <= M; k++) {
    const s = (k / M) * totalLen;
    const pCur = getPointAtS(s);
    const dx = pCur[0] - pPrev[0];
    const dy = pCur[1] - pPrev[1];
    const len = Math.hypot(dx, dy) || 1e-6;
    const verticalRatio = Math.abs(dy) / len;
    // Slow down on vertical up/down strokes (inspired by MacintoshSkeletal rhythm)
    const weight = 1.0 + 0.9 * verticalRatio;
    wSum += weight;
    tau.push(wSum);
    pPrev = pCur;
  }
  for (let k = 0; k <= M; k++) tau[k] /= wSum;

  const keyTimes = [];
  const uProgress = [];
  const dashOffsets = [];

  for (let j = 0; j <= keyCount; j++) {
    const p = j / keyCount;
    keyTimes.push(p.toFixed(4));
    // Gentle S-curve easing blended with linear so starts/ends feel organic
    const smooth = p * p * (3 - 2 * p);
    const targetTau = 0.28 * p + 0.72 * smooth;

    // Invert tau(u) -> u in [0, 1]
    let idx = 1;
    while (idx < M && tau[idx] < targetTau) idx++;
    const t0 = tau[idx - 1];
    const t1 = tau[idx];
    const frac = t1 > t0 ? (targetTau - t0) / (t1 - t0) : 0;
    const u = Math.max(0, Math.min(1, (idx - 1 + frac) / M));
    uProgress.push(u.toFixed(4));
    dashOffsets.push((1 - u).toFixed(4));
  }
  uProgress[0] = "0";
  uProgress[keyCount] = "1";
  dashOffsets[0] = "1";
  dashOffsets[keyCount] = "0";

  return {
    totalLen,
    startPoint: pts[0],
    endPoint: pts[pts.length - 1],
    keyTimesStr: keyTimes.join(";"),
    keyPointsStr: uProgress.join(";"),
    dashValuesStr: dashOffsets.join(";"),
  };
}

// ---------------- Build Word Paths & Timing ----------------

const sentence = buildSentenceGlyphs();

// First pass: apply slant & scale to find bounding box so we center nicely around x=800
let minX = Infinity;
let maxX = -Infinity;
const slantedWords = sentence.words.map((w) => {
  const pts = w.points.map(([gx, gy]) => {
    const x = (gx + gy * SLANT) * X_SCALE;
    const y = BASELINE_Y - gy * Y_SCALE;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    return [x, y];
  });
  return { ...w, pts };
});

const centerX = (minX + maxX) / 2;
const shiftX = VIEWBOX_W / 2 - centerX;

const wordBuilt = slantedWords.map((w) => {
  const shiftedPts = w.pts.map(([x, y]) => [x + shiftX, y]);
  const segs = toCubicSegments(shiftedPts);
  const d = segsToSvgPath(segs);
  const rhythm = computeWordRhythm(segs);
  return { ...w, d, rhythm };
});

// Timing budget (total ~8.55s):
//   0.00 - 0.60 : dark studio + radial glow + grid fade-in
//   0.25 - 1.35 : custom abstract Orbital Prism emblem appears & breathes
//   1.35 - 1.90 : emblem contracts & morphs into liquid-metal capsule, glides to welcome start
//   1.90 - 8.05 : write welcome -> (0.14s lift) -> Onepage -> (0.14s lift) -> Hello
//   8.00 - 8.55 : pen tip fades out + specular sheen sweeps across finished wordmark
const DRAW_START = 1.9;
const LIFT_GAP = 0.14;
const TOTAL_DRAW_BUDGET = 5.85; // active stroke drawing across 3 words
const sumLen = wordBuilt.reduce((acc, w) => acc + w.rhythm.totalLen, 0);

let cursorT = DRAW_START;
for (let i = 0; i < wordBuilt.length; i++) {
  const w = wordBuilt[i];
  const dur = Number(((w.rhythm.totalLen / sumLen) * TOTAL_DRAW_BUDGET).toFixed(2));
  w.begin = Number(cursorT.toFixed(2));
  w.dur = dur;
  w.end = Number((cursorT + dur).toFixed(2));
  cursorT = w.end + LIFT_GAP;
}

const FINISH_END = Number((wordBuilt[2].end + 0.52).toFixed(2));
const w0Start = wordBuilt[0].rhythm.startPoint;
const fmt = (n) => n.toFixed(2);

// ---------------- SVG Construction ----------------

function renderWordMetallicLayers(w, animated) {
  const animOffset = animated
    ? `<animate attributeName="stroke-dashoffset" values="${w.rhythm.dashValuesStr}" keyTimes="${w.rhythm.keyTimesStr}" calcMode="linear" begin="${w.begin}s" dur="${w.dur}s" fill="freeze"/>`
    : "";
  const dashAttr = animated
    ? `pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="1"`
    : "";

  const layers = [
    // 1. Soft dark drop shadow
    `<path d="${w.d}" transform="translate(0 3.2)" fill="none" stroke="#000000" stroke-opacity="0.65" stroke-width="11.4" stroke-linecap="round" stroke-linejoin="round" filter="url(#tubeShadow)" ${dashAttr}>${animOffset}</path>`,
    // 2. Dark metallic outer bevel rim
    `<path d="${w.d}" fill="none" stroke="#3c4254" stroke-width="8.8" stroke-linecap="round" stroke-linejoin="round" ${dashAttr}>${animOffset}</path>`,
    // 3. Liquid-metal cylindrical body
    `<path d="${w.d}" fill="none" stroke="url(#tubeBodyGrad)" stroke-width="6.8" stroke-linecap="round" stroke-linejoin="round" ${dashAttr}>${animOffset}</path>`,
    // 4. Subtle cool chromatic lavender glint (dispersion)
    `<path d="${w.d}" transform="translate(-0.7 -1.2)" fill="none" stroke="#b9b2ff" stroke-opacity="0.34" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" ${dashAttr}>${animOffset}</path>`,
    // 5. Primary upper-left specular highlight
    `<path d="${w.d}" transform="translate(-0.9 -1.6)" fill="none" stroke="#f2f5fc" stroke-opacity="0.88" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" ${dashAttr}>${animOffset}</path>`,
    // 6. Razor pure-white specular core
    `<path d="${w.d}" transform="translate(-1.0 -1.8)" fill="none" stroke="#ffffff" stroke-opacity="0.95" stroke-width="1.05" stroke-linecap="round" stroke-linejoin="round" ${dashAttr}>${animOffset}</path>`,
  ];

  if (animated) {
    return `<g id="word-${w.id}" visibility="hidden">
      <set attributeName="visibility" to="visible" begin="${w.begin}s" fill="freeze"/>
      ${layers.join("\n      ")}
    </g>`;
  }
  return `<g id="static-${w.id}">\n      ${layers.join("\n      ")}\n    </g>`;
}

function renderPenTip(w, idx) {
  const fadeInBegin = Math.max(DRAW_START, Number((w.begin - 0.08).toFixed(2)));
  const fadeOutBegin = Number((w.end - 0.08).toFixed(2));
  const hideTime = Number((w.end + 0.18).toFixed(2));
  const isFirst = idx === 0;
  const isLast = idx === wordBuilt.length - 1;

  // First word receives exact handoff from morphing emblem at t=1.90s at full opacity
  const opacityAnim = isFirst
    ? `<animate attributeName="opacity" values="1;1;0" keyTimes="0;0.94;1" begin="${w.begin}s" dur="${Number((w.dur + 0.12).toFixed(2))}s" fill="freeze"/>`
    : `<animate attributeName="opacity" values="0;1" begin="${fadeInBegin}s" dur="0.09s" fill="freeze"/>
      <animate attributeName="opacity" values="1;0" begin="${fadeOutBegin}s" dur="${isLast ? "0.26s" : "0.14s"}" fill="freeze"/>`;

  const scaleOut = isLast
    ? `<animateTransform attributeName="transform" type="scale" values="1;0.45" begin="${w.end}s" dur="0.24s" fill="freeze" additive="sum"/>`
    : "";

  return `<g id="pentip-${w.id}" visibility="hidden" opacity="${isFirst ? "1" : "0"}">
      <set attributeName="visibility" to="visible" begin="${isFirst ? w.begin : fadeInBegin}s" fill="freeze"/>
      <set attributeName="visibility" to="hidden" begin="${hideTime}s" fill="freeze"/>
      <animateMotion begin="${w.begin}s" dur="${w.dur}s" keyPoints="${w.rhythm.keyPointsStr}" keyTimes="${w.rhythm.keyTimesStr}" calcMode="linear" fill="freeze">
        <mpath href="#motion-${w.id}"/>
      </animateMotion>
      ${opacityAnim}
      <g>
        ${scaleOut}
        <circle cx="0" cy="0" r="40" fill="url(#penOuterGlow)"/>
        <circle cx="0" cy="0" r="20" fill="url(#penCoreGlow)"/>
        <g transform="rotate(-36)">
          <rect x="-8" y="-4" width="16" height="8" rx="4" ry="4" fill="url(#capsuleGrad)" stroke="#ffffff" stroke-opacity="0.7" stroke-width="0.8"/>
          <rect x="-5.5" y="-2.5" width="9" height="2.2" rx="1.1" fill="#ffffff" opacity="0.92"/>
        </g>
      </g>
    </g>`;
}

const emblemCx = 800;
const emblemCy = 205;
const dxEmblem = w0Start.x - emblemCx;
const dyEmblem = w0Start.y - emblemCy;

const svgContent = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VIEWBOX_W} ${VIEWBOX_H}" preserveAspectRatio="xMidYMid slice">
  <defs>
    <!-- Studio ambient gradients -->
    <radialGradient id="bgRadial" cx="50%" cy="22%" r="60%">
      <stop offset="0%" stop-color="#192145" stop-opacity="0.92"/>
      <stop offset="42%" stop-color="#10152b" stop-opacity="0.58"/>
      <stop offset="100%" stop-color="#090b12" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="wordAura" cx="50%" cy="21%" r="36%">
      <stop offset="0%" stop-color="#8b7cff" stop-opacity="0.11"/>
      <stop offset="55%" stop-color="#6254d8" stop-opacity="0.04"/>
      <stop offset="100%" stop-color="#090b12" stop-opacity="0"/>
    </radialGradient>

    <!-- Subtle technical grid pattern + soft radial mask -->
    <pattern id="techGrid" width="40" height="40" patternUnits="userSpaceOnUse">
      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#ffffff" stroke-opacity="0.036" stroke-width="1"/>
    </pattern>
    <radialGradient id="gridFade" cx="50%" cy="25%" r="55%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="1"/>
      <stop offset="65%" stop-color="#ffffff" stop-opacity="0.38"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
    <mask id="gridMask">
      <rect width="${VIEWBOX_W}" height="${VIEWBOX_H}" fill="url(#gridFade)"/>
    </mask>

    <!-- Liquid-metal cylinder vertical gradient across word band (y ~145..270) -->
    <linearGradient id="tubeBodyGrad" x1="0" y1="148" x2="0" y2="268" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#e4e9f5"/>
      <stop offset="32%" stop-color="#c3cadb"/>
      <stop offset="64%" stop-color="#6f778c"/>
      <stop offset="100%" stop-color="#9ca4b8"/>
    </linearGradient>

    <!-- Metallic ring gradient for opening abstract emblem -->
    <linearGradient id="ringMetalGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#f0f4ff"/>
      <stop offset="45%" stop-color="#9fa8be"/>
      <stop offset="78%" stop-color="#5c6478"/>
      <stop offset="100%" stop-color="#b8c0d4"/>
    </linearGradient>
    <linearGradient id="capsuleGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="50%" stop-color="#dce2f5"/>
      <stop offset="100%" stop-color="#9ea6c4"/>
    </linearGradient>

    <!-- Pen tip violet blooms -->
    <radialGradient id="penOuterGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#9b8eff" stop-opacity="0.46"/>
      <stop offset="45%" stop-color="#8b7cff" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="#8b7cff" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="penCoreGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.95"/>
      <stop offset="35%" stop-color="#c9bfff" stop-opacity="0.72"/>
      <stop offset="100%" stop-color="#8b7cff" stop-opacity="0"/>
    </radialGradient>

    <!-- Finishing specular light sweep across the whole sentence -->
    <linearGradient id="sweepGrad" gradientUnits="userSpaceOnUse" x1="250" y1="200" x2="500" y2="230">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0"/>
      <stop offset="38%" stop-color="#c6bfff" stop-opacity="0.55"/>
      <stop offset="50%" stop-color="#ffffff" stop-opacity="0.95"/>
      <stop offset="62%" stop-color="#c6bfff" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
      <animate attributeName="x1" values="200;1320" begin="${Number((wordBuilt[2].end - 0.08).toFixed(2))}s" dur="0.62s" fill="freeze"/>
      <animate attributeName="x2" values="460;1580" begin="${Number((wordBuilt[2].end - 0.08).toFixed(2))}s" dur="0.62s" fill="freeze"/>
    </linearGradient>

    <!-- Soft drop shadow filter -->
    <filter id="tubeShadow" x="-15%" y="-30%" width="130%" height="180%">
      <feGaussianBlur stdDeviation="2.8"/>
    </filter>
    <filter id="emblemGlow" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="4"/>
    </filter>

    <!-- Motion reference paths -->
    ${wordBuilt.map((w) => `<path id="motion-${w.id}" d="${w.d}"/>`).join("\n    ")}
  </defs>

  <style>
    .static-layer { display: none; }
    @media (prefers-reduced-motion: reduce) {
      .anim-layer { display: none; }
      .static-layer { display: inline; }
    }
  </style>

  <!-- Base Studio Backdrop -->
  <rect width="${VIEWBOX_W}" height="${VIEWBOX_H}" fill="#090b12"/>
  <g opacity="0">
    <animate attributeName="opacity" values="0;1" begin="0s" dur="0.45s" fill="freeze"/>
    <rect width="${VIEWBOX_W}" height="${VIEWBOX_H}" fill="url(#bgRadial)"/>
    <rect width="${VIEWBOX_W}" height="${VIEWBOX_H}" fill="url(#wordAura)"/>
    <rect width="${VIEWBOX_W}" height="${VIEWBOX_H}" fill="url(#techGrid)" mask="url(#gridMask)"/>
  </g>

  <!-- Animated Sequence -->
  <g class="anim-layer">
    <!-- Phase 1 & 2: Custom Abstract Emblem (Onepage Orbital Prism) -> Morph into Pen Capsule -->
    <g id="opening-emblem" transform="translate(${emblemCx} ${emblemCy})" opacity="0">
      <set attributeName="visibility" to="hidden" begin="${DRAW_START}s" fill="freeze"/>
      <animate attributeName="opacity" values="0;1;1" keyTimes="0;0.3;1" begin="0.22s" dur="1.68s" fill="freeze"/>
      <!-- Glide from center (800, 205) to welcome start point -->
      <animateTransform attributeName="transform" type="translate"
        values="${emblemCx} ${emblemCy}; ${fmt(w0Start.x)} ${fmt(w0Start.y)}"
        keyTimes="0;1" calcMode="spline" keySplines="0.45 0 0.25 1"
        begin="1.35s" dur="0.55s" fill="freeze"/>

      <!-- Ambient violet halo that intensifies into the pen tip aura -->
      <circle cx="0" cy="0" r="82" fill="url(#penOuterGlow)" opacity="0.35">
        <animate attributeName="r" values="82;90;40" keyTimes="0;0.65;1" begin="0.22s" dur="1.68s" fill="freeze"/>
        <animate attributeName="opacity" values="0.25;0.55;1" keyTimes="0;0.65;1" begin="0.22s" dur="1.68s" fill="freeze"/>
      </circle>

      <!-- Inner orbital ring & prism spark (converge & dissolve during morph) -->
      <g>
        <animateTransform attributeName="transform" type="rotate" values="-28;4;42" keyTimes="0;0.65;1" begin="0.22s" dur="1.68s" fill="freeze"/>
        <animateTransform attributeName="transform" type="scale" values="0.86;1.02;1;0.1" keyTimes="0;0.35;0.67;1" begin="0.22s" dur="1.68s" fill="freeze" additive="sum"/>
        <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.28;0.67;0.88" begin="0.22s" dur="1.68s" fill="freeze"/>

        <ellipse cx="0" cy="0" rx="26" ry="11" transform="rotate(-30)" fill="none" stroke="#b9b2ff" stroke-opacity="0.72" stroke-width="2.1"/>
        <path d="M 0 -10 L 2.8 -2.8 L 10 0 L 2.8 2.8 L 0 10 L -2.8 2.8 L -10 0 L -2.8 -2.8 Z" fill="#f0eeff" filter="url(#emblemGlow)" opacity="0.9"/>
        <path d="M 0 -9 L 2.4 -2.4 L 9 0 L 2.4 2.4 L 0 9 L -2.4 2.4 L -9 0 L -2.4 -2.4 Z" fill="#ffffff"/>
      </g>

      <!-- Main metallic ring morphing into tilted liquid-metal pen capsule -->
      <g>
        <animateTransform attributeName="transform" type="scale" values="0.84;1.03;1" keyTimes="0;0.45;1" begin="0.22s" dur="1.13s" fill="freeze"/>
        <animateTransform attributeName="transform" type="rotate" values="0;-36" begin="1.35s" dur="0.55s" calcMode="spline" keySplines="0.45 0 0.25 1" fill="freeze" additive="sum"/>

        <!-- Outer dark bevel / shadow -->
        <rect x="-36" y="-36" width="72" height="72" rx="36" ry="36" fill="#000000" fill-opacity="0" stroke="#3c4254" stroke-width="8.6">
          <animate attributeName="x" values="-36;-8" begin="1.35s" dur="0.55s" calcMode="spline" keySplines="0.45 0 0.25 1" fill="freeze"/>
          <animate attributeName="y" values="-36;-4" begin="1.35s" dur="0.55s" calcMode="spline" keySplines="0.45 0 0.25 1" fill="freeze"/>
          <animate attributeName="width" values="72;16" begin="1.35s" dur="0.55s" calcMode="spline" keySplines="0.45 0 0.25 1" fill="freeze"/>
          <animate attributeName="height" values="72;8" begin="1.35s" dur="0.55s" calcMode="spline" keySplines="0.45 0 0.25 1" fill="freeze"/>
          <animate attributeName="rx" values="36;4" begin="1.35s" dur="0.55s" calcMode="spline" keySplines="0.45 0 0.25 1" fill="freeze"/>
          <animate attributeName="ry" values="36;4" begin="1.35s" dur="0.55s" calcMode="spline" keySplines="0.45 0 0.25 1" fill="freeze"/>
          <animate attributeName="stroke-width" values="8.6;0.8" begin="1.35s" dur="0.55s" fill="freeze"/>
        </rect>

        <!-- Metallic ring body -> solid glowing capsule fill -->
        <rect x="-36" y="-36" width="72" height="72" rx="36" ry="36" fill="url(#capsuleGrad)" fill-opacity="0" stroke="url(#ringMetalGrad)" stroke-width="6.6">
          <animate attributeName="x" values="-36;-8" begin="1.35s" dur="0.55s" calcMode="spline" keySplines="0.45 0 0.25 1" fill="freeze"/>
          <animate attributeName="y" values="-36;-4" begin="1.35s" dur="0.55s" calcMode="spline" keySplines="0.45 0 0.25 1" fill="freeze"/>
          <animate attributeName="width" values="72;16" begin="1.35s" dur="0.55s" calcMode="spline" keySplines="0.45 0 0.25 1" fill="freeze"/>
          <animate attributeName="height" values="72;8" begin="1.35s" dur="0.55s" calcMode="spline" keySplines="0.45 0 0.25 1" fill="freeze"/>
          <animate attributeName="rx" values="36;4" begin="1.35s" dur="0.55s" calcMode="spline" keySplines="0.45 0 0.25 1" fill="freeze"/>
          <animate attributeName="ry" values="36;4" begin="1.35s" dur="0.55s" calcMode="spline" keySplines="0.45 0 0.25 1" fill="freeze"/>
          <animate attributeName="fill-opacity" values="0;0.96" begin="1.45s" dur="0.45s" fill="freeze"/>
          <animate attributeName="stroke-width" values="6.6;0.8" begin="1.35s" dur="0.55s" fill="freeze"/>
        </rect>

        <!-- Specular rim highlight (tracks center without drifting off-capsule) -->
        <rect x="-36" y="-36" width="72" height="72" rx="36" ry="36" fill="none" stroke="#ffffff" stroke-opacity="0.88" stroke-width="2.1">
          <animate attributeName="x" values="-36;-5.5" begin="1.35s" dur="0.55s" calcMode="spline" keySplines="0.45 0 0.25 1" fill="freeze"/>
          <animate attributeName="y" values="-36;-2.5" begin="1.35s" dur="0.55s" calcMode="spline" keySplines="0.45 0 0.25 1" fill="freeze"/>
          <animate attributeName="width" values="72;9" begin="1.35s" dur="0.55s" calcMode="spline" keySplines="0.45 0 0.25 1" fill="freeze"/>
          <animate attributeName="height" values="72;2.2" begin="1.35s" dur="0.55s" calcMode="spline" keySplines="0.45 0 0.25 1" fill="freeze"/>
          <animate attributeName="rx" values="36;1.1" begin="1.35s" dur="0.55s" calcMode="spline" keySplines="0.45 0 0.25 1" fill="freeze"/>
          <animate attributeName="ry" values="36;1.1" begin="1.35s" dur="0.55s" calcMode="spline" keySplines="0.45 0 0.25 1" fill="freeze"/>
          <animate attributeName="stroke-width" values="2.1;0.6" begin="1.35s" dur="0.55s" fill="freeze"/>
        </rect>
      </g>
    </g>

    <!-- Phase 3: Cursive Strokes ("welcome" "Onepage" "Hello") -->
    ${wordBuilt.map((w) => renderWordMetallicLayers(w, true)).join("\n    ")}

    <!-- Phase 4: Finishing specular light sweep across completed sentence -->
    <g visibility="hidden">
      <set attributeName="visibility" to="visible" begin="${Number((wordBuilt[2].end - 0.08).toFixed(2))}s" fill="freeze"/>
      <set attributeName="visibility" to="hidden" begin="${FINISH_END}s" fill="freeze"/>
      ${wordBuilt
        .map(
          (w) =>
            `<path d="${w.d}" transform="translate(-0.9 -1.5)" fill="none" stroke="url(#sweepGrad)" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round"/>`,
        )
        .join("\n      ")}
    </g>

    <!-- Moving Liquid-Metal Pen Tips + Violet Glow -->
    ${wordBuilt.map((w, i) => renderPenTip(w, i)).join("\n    ")}
  </g>

  <!-- Static fallback for prefers-reduced-motion: reduce -->
  <g class="static-layer">
    ${wordBuilt.map((w) => renderWordMetallicLayers(w, false)).join("\n    ")}
  </g>
</svg>
`;

// ---------------- HTML Preview & Debug ----------------

const svgBase64 = Buffer.from(svgContent, "utf8").toString("base64");
const svgDataUri = `data:image/svg+xml;base64,${svgBase64}`;

const previewHtml = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Onepage Hello — Antigravity 启动动画预览</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%; height: 100%;
    background: #0b0d14; color: #e8eaf2;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    overflow: hidden;
  }
  .stage {
    position: relative; width: 100%; height: 100%;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
  }
  .wallpaper {
    position: absolute; inset: 0; width: 100%; height: 100%;
    object-fit: cover; object-position: center; pointer-events: none;
    transition: mask-image 0.25s ease;
  }
  .stage.home-mask .wallpaper {
    -webkit-mask-image: linear-gradient(to bottom,
      rgba(0,0,0,1) 0%,
      rgba(0,0,0,1) 12%,
      rgba(0,0,0,0.6) 35%,
      rgba(0,0,0,0.25) 55%,
      rgba(0,0,0,0.07) 72%,
      rgba(0,0,0,0) 85%,
      rgba(0,0,0,0) 100%);
    mask-image: linear-gradient(to bottom,
      rgba(0,0,0,1) 0%,
      rgba(0,0,0,1) 12%,
      rgba(0,0,0,0.6) 35%,
      rgba(0,0,0,0.25) 55%,
      rgba(0,0,0,0.07) 72%,
      rgba(0,0,0,0) 85%,
      rgba(0,0,0,0) 100%);
  }
  .mock-ui {
    position: relative; z-index: 2; width: min(680px, 86vw);
    margin-top: 120px; display: none; flex-direction: column; align-items: center; gap: 18px;
  }
  .stage.home-mask .mock-ui { display: flex; }
  .pill {
    padding: 8px 18px; border-radius: 999px;
    background: rgba(20, 23, 34, 0.72); border: 1px solid rgba(255,255,255,0.1);
    backdrop-filter: blur(14px); font-size: 15px; color: #e8eaf2;
  }
  .composer {
    width: 100%; height: 112px; border-radius: 18px; padding: 16px 20px;
    background: #131622; border: 1px solid rgba(255,255,255,0.09);
    color: #7c849d; font-size: 14px; display: flex; align-items: flex-start;
    box-shadow: 0 20px 50px rgba(0,0,0,0.45);
  }
  .toolbar {
    position: fixed; bottom: 22px; left: 50%; transform: translateX(-50%); z-index: 10;
    display: flex; align-items: center; gap: 10px;
    padding: 8px 14px; border-radius: 999px;
    background: rgba(19, 22, 34, 0.85); border: 1px solid rgba(255,255,255,0.12);
    backdrop-filter: blur(12px); font-size: 13px;
  }
  button {
    border: 0; border-radius: 999px; padding: 6px 14px; cursor: pointer;
    font-size: 13px; font-weight: 500;
    background: #8b7cff; color: #090b12;
  }
  button.secondary {
    background: rgba(255,255,255,0.08); color: #e8eaf2;
  }
  .time { color: #9fa8be; font-variant-numeric: tabular-nums; min-width: 72px; text-align: center; }
</style>
</head>
<body>
  <div id="stage" class="stage">
    <img id="wp" class="wallpaper" alt="Onepage Hello wallpaper" src="${svgDataUri}" />
    <div class="mock-ui">
      <div class="pill">Ready to build something new?</div>
      <div class="composer">Ask anything... (Antigravity Home 遮罩效果模拟)</div>
    </div>
  </div>
  <div class="toolbar">
    <button id="replayBtn">重播动画</button>
    <button id="maskBtn" class="secondary">模拟 Antigravity Home 遮罩</button>
    <span id="timer" class="time">0.0 / ${FINISH_END.toFixed(1)}s</span>
  </div>
<script>
  const wp = document.getElementById("wp");
  const stage = document.getElementById("stage");
  const timer = document.getElementById("timer");
  const dataUri = ${JSON.stringify(svgDataUri)};
  const total = ${FINISH_END};
  let start = performance.now();

  function tick(now) {
    const elapsed = Math.min(total, (now - start) / 1000);
    timer.textContent = elapsed.toFixed(1) + " / " + total.toFixed(1) + "s";
    if (elapsed < total) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  document.getElementById("replayBtn").onclick = () => {
    wp.src = "";
    requestAnimationFrame(() => {
      wp.src = dataUri;
      start = performance.now();
      requestAnimationFrame(tick);
    });
  };
  document.getElementById("maskBtn").onclick = () => {
    stage.classList.toggle("home-mask");
  };
</script>
</body>
</html>
`;

// Debug HTML for headless verification: supports ?t=<seconds> (inline SMIL seek) and ?mode=img
const debugHtml = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; background: #090b12; overflow: hidden; }
  svg, img { display: block; width: 100vw; height: 100vh; object-fit: cover; }
</style>
</head>
<body>
<script>
  const params = new URLSearchParams(location.search);
  const mode = params.get("mode") || "inline";
  const t = parseFloat(params.get("t") || "0");
  if (mode === "img") {
    const img = document.createElement("img");
    img.src = ${JSON.stringify(svgDataUri)};
    document.body.appendChild(img);
  } else {
    document.body.innerHTML = ${JSON.stringify(svgContent.replace(/^<\?xml[^>]*>\s*/, ""))};
    const svg = document.querySelector("svg");
    if (svg && typeof svg.pauseAnimations === "function") {
      svg.pauseAnimations();
      svg.setCurrentTime(t);
    }
  }
</script>
</body>
</html>
`;

// ---------------- Antigravity Theme Plugin Files ----------------

const pluginJson = {
  name: "onepage-hello-theme",
  displayName: "Onepage Hello",
  version: "1.0.0",
  description:
    "Apple iOS 27 inspired animated liquid-metal cursive Home wallpaper spelling 'welcome Onepage Hello' on a deep midnight studio palette.",
  logo: "assets/logo.svg",
};

const pluginLogoSvg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <defs>
    <radialGradient id="g" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#a89cff" stop-opacity="0.65"/>
      <stop offset="60%" stop-color="#8b7cff" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="#8b7cff" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="m" x1="15%" y1="15%" x2="85%" y2="85%">
      <stop offset="0%" stop-color="#f2f5ff"/>
      <stop offset="50%" stop-color="#9ca4bd"/>
      <stop offset="100%" stop-color="#5d667c"/>
    </linearGradient>
  </defs>
  <circle cx="64" cy="64" r="52" fill="url(#g)"/>
  <circle cx="64" cy="64" r="34" fill="none" stroke="#3c4254" stroke-width="10"/>
  <circle cx="64" cy="64" r="34" fill="none" stroke="url(#m)" stroke-width="7.5"/>
  <circle cx="63" cy="62.5" r="34" fill="none" stroke="#ffffff" stroke-opacity="0.82" stroke-width="2"/>
  <ellipse cx="64" cy="64" rx="22" ry="9" transform="rotate(-30 64 64)" fill="none" stroke="#c3bbff" stroke-width="2.4"/>
  <path d="M 64 55 L 66.4 61.6 L 73 64 L 66.4 66.4 L 64 73 L 61.6 66.4 L 55 64 L 61.6 61.6 Z" fill="#ffffff"/>
</svg>
`;

const themeJson = {
  id: "onepage-hello-dark",
  label: "Onepage Hello",
  mode: "dark",
  seeds: {
    background: "#0b0d14",
    foreground: "#e8eaf2",
    primary: "#8b7cff",
    primaryForeground: "#090b12",
    codeForeground: "#cfc9ff",
    sidebar: "#0e1019",
    card: "#131622",
    homeGlow: "#8b7cff22",
    border: "#ffffff14",
    cardBorder: "#ffffff12",
    link: "#a69bff",
    success: "#5ee0a0",
    warning: "#f4c062",
    error: "#ff7b8a",
    sidebarStrong: "#0b0d14",
    cardStrong: "#171b2a",
    borderStrong: "#ffffff24",
    cardBorderStrong: "#ffffff20",
  },
  syntax: {
    comment: "#7c849d",
    punctuation: "#9aa2ba",
    property: "#b8c0ff",
    deleted: "#ff7b8a",
    inserted: "#5ee0a0",
    tag: "#9ea6ff",
    constant: "#c8baff",
    number: "#f4c062",
    string: "#8ee6bd",
    attrName: "#c6beff",
    builtin: "#9dc2ff",
    operator: "#aeb5cd",
    variable: "#e8eaf2",
    attrValue: "#9be5c4",
    keyword: "#a99bff",
    function: "#88c6ff",
    className: "#ffd28a",
    regex: "#f59ec4",
  },
  wallpapers: {
    home: {
      src: "assets/onepage-hello.svg",
      rendering: "auto",
      opacity: 1,
    },
  },
};

// ---------------- Contrast Verification ----------------

function relLuminance(hex) {
  const clean = hex.replace("#", "").slice(0, 6);
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(clean.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA, hexB) {
  const l1 = relLuminance(hexA);
  const l2 = relLuminance(hexB);
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

const checks = [
  ["foreground vs background", themeJson.seeds.foreground, themeJson.seeds.background, 4.5],
  ["foreground vs card", themeJson.seeds.foreground, themeJson.seeds.card, 4.5],
  ["primaryForeground vs primary", themeJson.seeds.primaryForeground, themeJson.seeds.primary, 4.5],
  ["codeForeground vs card", themeJson.seeds.codeForeground, themeJson.seeds.card, 3.0],
  ["link vs card", themeJson.seeds.link, themeJson.seeds.card, 3.0],
  ["comment vs card", themeJson.syntax.comment, themeJson.seeds.card, 3.0],
];
for (const [label, fg, bg, min] of checks) {
  const ratio = contrastRatio(fg, bg);
  if (ratio < min) {
    throw new Error(`Contrast fail for ${label}: ${ratio.toFixed(2)} < ${min}`);
  }
}

// ---------------- Write All Outputs ----------------

fs.mkdirSync(DIST, { recursive: true });
fs.writeFileSync(path.join(DIST, "onepage-hello.svg"), svgContent, "utf8");
fs.writeFileSync(path.join(DIST, "preview.html"), previewHtml, "utf8");
fs.writeFileSync(path.join(DIST, "debug.html"), debugHtml, "utf8");

fs.mkdirSync(path.join(PLUGIN_DIR, "themes"), { recursive: true });
fs.mkdirSync(path.join(PLUGIN_DIR, "assets"), { recursive: true });
fs.writeFileSync(
  path.join(PLUGIN_DIR, "plugin.json"),
  JSON.stringify(pluginJson, null, 2) + "\n",
  "utf8",
);
fs.writeFileSync(
  path.join(PLUGIN_DIR, "themes", "onepage-hello-dark.json"),
  JSON.stringify(themeJson, null, 2) + "\n",
  "utf8",
);
fs.writeFileSync(path.join(PLUGIN_DIR, "assets", "onepage-hello.svg"), svgContent, "utf8");
fs.writeFileSync(path.join(PLUGIN_DIR, "assets", "logo.svg"), pluginLogoSvg, "utf8");

const svgBytes = Buffer.byteLength(svgContent, "utf8");
console.log(`Built SVG: ${(svgBytes / 1024).toFixed(1)} KiB (limit 512 KiB)`);
console.log("Timeline:");
for (const w of wordBuilt) {
  console.log(
    `  ${w.text.padEnd(8)} begin=${w.begin.toFixed(2)}s  dur=${w.dur.toFixed(2)}s  end=${w.end.toFixed(2)}s  len=${w.rhythm.totalLen.toFixed(1)}px`,
  );
}
console.log(`  finish   end=${FINISH_END.toFixed(2)}s`);
console.log(`Plugin written to: ${PLUGIN_DIR}`);
