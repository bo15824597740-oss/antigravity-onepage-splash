import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSentenceGlyphs, SLANT } from "../generator/glyphs.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_HTML = path.join(__dirname, "splash.html");
const DOCS_HTML = path.resolve(__dirname, "..", "docs", "index.html");
const LOGO_PNG = path.join(__dirname, "antigravity-logo.png");
const ICO_PATH =
  "C:\\Users\\28486\\AppData\\Local\\Programs\\antigravity\\resources\\app.asar.unpacked\\icon.ico";

// Ensure antigravity-logo.png exists (extract entry 0 PNG from icon.ico if missing)
if (!fs.existsSync(LOGO_PNG)) {
  const ico = fs.readFileSync(ICO_PATH);
  const sz = ico.readUInt32LE(6 + 8);
  const off = ico.readUInt32LE(6 + 12);
  fs.writeFileSync(LOGO_PNG, ico.subarray(off, off + sz));
}
const logoDataUri =
  "data:image/png;base64," + fs.readFileSync(LOGO_PNG).toString("base64");

// ---------------- B-Spline Geometry Sampling ----------------

function toCubicSegments(points) {
  const n = points.length;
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
    segs.push([
      [(pm1[0] + 4 * p0[0] + p1[0]) / 6, (pm1[1] + 4 * p0[1] + p1[1]) / 6],
      [(2 * p0[0] + p1[0]) / 3, (2 * p0[1] + p1[1]) / 3],
      [(p0[0] + 2 * p1[0]) / 3, (p0[1] + 2 * p1[1]) / 3],
      [(p0[0] + 4 * p1[0] + p2[0]) / 6, (p0[1] + 4 * p1[1] + p2[1]) / 6],
    ]);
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

// Virtual 1920x1080 hero stage, bold & centered for "welcome Onepage" ONLY
const STAGE_W = 1920;
const STAGE_H = 1080;
const SCALE = 68;
const BASELINE_Y = STAGE_H * 0.54;

const sentence = buildSentenceGlyphs();
const selectedWords = sentence.words.filter(
  (w) => w.text === "welcome" || w.text === "Onepage",
);

let minX = Infinity;
let maxX = -Infinity;
const slantedWords = selectedWords.map((w) => {
  const pts = w.points.map(([gx, gy]) => {
    const x = (gx + gy * SLANT) * SCALE;
    const y = BASELINE_Y - gy * SCALE;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    return [x, y];
  });
  return { ...w, pts };
});

const shiftX = STAGE_W / 2 - (minX + maxX) / 2;

function buildWordData(w) {
  const shiftedPts = w.pts.map(([x, y]) => [x + shiftX, y]);
  const segs = toCubicSegments(shiftedPts);

  const raw = [];
  let totalLen = 0;
  let prev = evalCubic(segs[0], 0);
  raw.push({ x: prev[0], y: prev[1], s: 0 });

  const STEPS = 80;
  for (const seg of segs) {
    for (let j = 1; j <= STEPS; j++) {
      const cur = evalCubic(seg, j / STEPS);
      totalLen += Math.hypot(cur[0] - prev[0], cur[1] - prev[1]);
      raw.push({ x: cur[0], y: cur[1], s: totalLen });
      prev = cur;
    }
  }

  const pointAtS = (sTarget) => {
    let lo = 0;
    let hi = raw.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (raw[mid].s < sTarget) lo = mid + 1;
      else hi = mid;
    }
    const i = Math.max(1, lo);
    const a = raw[i - 1];
    const b = raw[i];
    const f = b.s > a.s ? Math.max(0, Math.min(1, (sTarget - a.s) / (b.s - a.s))) : 0;
    return [a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f];
  };

  const N = Math.max(240, Math.round(totalLen / 2.2));
  const samples = [];
  let wSum = 0;
  const tau = [0];

  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const [x, y] = pointAtS(u * totalLen);
    samples.push({ x, y, u });
  }

  const baseRadius = 6.2;
  const radii = new Float64Array(N + 1);
  for (let i = 0; i <= N; i++) {
    const p0 = samples[Math.max(0, i - 2)];
    const p1 = samples[Math.min(N, i + 2)];
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const len = Math.hypot(dx, dy) || 1;
    const sinTheta = dy / len;

    let r = baseRadius * (1.0 + 0.16 * sinTheta);
    const u = i / N;
    if (u < 0.025) r *= 0.72 + 0.28 * (u / 0.025);
    else if (u > 0.965) r *= 0.68 + 0.32 * ((1 - u) / 0.035);
    radii[i] = r;

    if (i > 0) {
      const segDx = samples[i].x - samples[i - 1].x;
      const segDy = samples[i].y - samples[i - 1].y;
      const segLen = Math.hypot(segDx, segDy) || 1e-6;
      const vert = Math.abs(segDy) / segLen;
      wSum += 1.0 + 1.0 * vert;
      tau.push(wSum);
    }
  }

  const smoothR = new Float64Array(N + 1);
  for (let i = 0; i <= N; i++) {
    let acc = 0;
    let cnt = 0;
    for (let k = -4; k <= 4; k++) {
      const idx = Math.max(0, Math.min(N, i + k));
      acc += radii[idx];
      cnt++;
    }
    smoothR[i] = acc / cnt;
  }

  for (let i = 0; i <= N; i++) tau[i] /= wSum;

  const packed = [];
  for (let i = 0; i <= N; i++) {
    packed.push(
      Number(samples[i].x.toFixed(1)),
      Number(samples[i].y.toFixed(1)),
      Number(smoothR[i].toFixed(2)),
      Number(tau[i].toFixed(5)),
    );
  }

  return {
    id: w.id,
    text: w.text,
    totalLen: Number(totalLen.toFixed(1)),
    count: N + 1,
    packed,
  };
}

const wordsData = slantedWords.map(buildWordData);

// Slow, ceremonial timeline (~11.45s total):
//   0.00 - 0.65 : Obsidian black -> midnight studio radial glow (#161f42) + hairline grid
//   0.22 - 1.55 : Abstract Onepage Orbital Prism emblem emerges & breathes
//   1.55 - 2.25 : Emblem contracts into glossy 3D glass capsule, subtle zoom-out to welcome start
//   2.25 - 5.25 : Write "welcome" (3.00s)
//   5.25 - 5.45 : Pen lift & pre-glow (0.20s)
//   5.45 - 8.85 : Write "Onepage" (3.40s)
//   8.85 - 9.45 : Pen tip fades + masked specular light sweep across "welcome Onepage"
//   9.45 - 10.10: Text dissolves as Antigravity official logo rises dead-center with studio halo
//   9.90 - 10.55: Subtle sheen sweep across Antigravity logo
//  10.10 - 10.95: Heroic hold on Antigravity logo
//  10.95 - 11.45: Smooth fade to #000000 -> launch reveal!
wordsData[0].begin = 2.25;
wordsData[0].dur = 3.0;
wordsData[0].end = 5.25;

wordsData[1].begin = 5.45;
wordsData[1].dur = 3.4;
wordsData[1].end = 8.85;

const DRAW_START = 2.25;
const SWEEP_BEGIN = 8.85;
const SWEEP_DUR = 0.6;
const TEXT_OUT_BEGIN = 9.45;
const TEXT_OUT_END = 10.1;
const CONTOUR_BEGIN = 9.48;
const CONTOUR_END = 10.35;
const LOGO_IN_BEGIN = 9.95;
const LOGO_IN_END = 10.6;
const LOGO_SHEEN_BEGIN = 10.25;
const LOGO_SHEEN_DUR = 0.6;
const LOGO_ZOOM_BEGIN = 10.8;
const LOGO_ZOOM_END = 12.1;
const FADE_BEGIN = 11.65;
const TOTAL_DUR = 12.35;
const LAUNCH_AT = 7.2;

const splashHtml = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Antigravity — Onepage Hello</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%; height: 100%;
    background: #000000;
    overflow: hidden;
    user-select: none;
    cursor: none;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }
  canvas {
    position: fixed;
    inset: 0;
    width: 100vw;
    height: 100vh;
    display: block;
  }
  .hint {
    position: fixed;
    bottom: 28px;
    left: 50%;
    transform: translateX(-50%);
    color: rgba(210, 218, 240, 0.24);
    font-size: 12px;
    letter-spacing: 0.12em;
    pointer-events: none;
    opacity: 0;
    transition: opacity 0.6s ease;
  }
  .hint.show { opacity: 1; }
</style>
</head>
<body>
  <canvas id="c"></canvas>
  <div id="hint" class="hint">ESC 或点击任意处跳过</div>
<script>
(() => {
  const STAGE_W = ${STAGE_W};
  const STAGE_H = ${STAGE_H};
  const BASELINE_Y = ${BASELINE_Y};
  const DRAW_START = ${DRAW_START};
  const SWEEP_BEGIN = ${SWEEP_BEGIN};
  const SWEEP_DUR = ${SWEEP_DUR};
  const TEXT_OUT_BEGIN = ${TEXT_OUT_BEGIN};
  const TEXT_OUT_END = ${TEXT_OUT_END};
  const CONTOUR_BEGIN = ${CONTOUR_BEGIN};
  const CONTOUR_END = ${CONTOUR_END};
  const LOGO_IN_BEGIN = ${LOGO_IN_BEGIN};
  const LOGO_IN_END = ${LOGO_IN_END};
  const LOGO_SHEEN_BEGIN = ${LOGO_SHEEN_BEGIN};
  const LOGO_SHEEN_DUR = ${LOGO_SHEEN_DUR};
  const LOGO_ZOOM_BEGIN = ${LOGO_ZOOM_BEGIN};
  const LOGO_ZOOM_END = ${LOGO_ZOOM_END};
  const FADE_BEGIN = ${FADE_BEGIN};
  const TOTAL_DUR = ${TOTAL_DUR};
  const LAUNCH_AT = ${LAUNCH_AT};
  const WORDS = ${JSON.stringify(wordsData)};
  const LOGO_DATA_URI = ${JSON.stringify(logoDataUri)};

  const params = new URLSearchParams(location.search);
  const frozenT = params.has("t") ? parseFloat(params.get("t")) : null;
  const isStandalone =
    params.has("preview") ||
    location.protocol === "file:" ||
    (location.hostname !== "127.0.0.1" && location.hostname !== "localhost");

  const canvas = document.getElementById("c");
  const ctx = canvas.getContext("2d", { alpha: false });
  const hintEl = document.getElementById("hint");

  // Offscreen canvases for clean source-atop specular sheen sweeps
  const sheenCanvas = document.createElement("canvas");
  const sheenCtx = sheenCanvas.getContext("2d");
  const logoSheenCanvas = document.createElement("canvas");
  const logoSheenCtx = logoSheenCanvas.getContext("2d");

  const logoImg = new Image();
  let logoReady = false;
  const logoPromise = new Promise((resolve) => {
    logoImg.onload = () => {
      logoReady = true;
      resolve();
    };
    logoImg.onerror = () => resolve();
    logoImg.src = LOGO_DATA_URI;
  });

  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let viewW = window.innerWidth;
  let viewH = window.innerHeight;
  let stageScale = 1;
  let stageOx = 0;
  let stageOy = 0;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    viewW = window.innerWidth;
    viewH = window.innerHeight;
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    sheenCanvas.width = canvas.width;
    sheenCanvas.height = canvas.height;
    logoSheenCanvas.width = 360;
    logoSheenCanvas.height = 360;
    stageScale = Math.min(viewW / STAGE_W, viewH / STAGE_H);
    stageOx = (viewW - STAGE_W * stageScale) / 2;
    stageOy = (viewH - STAGE_H * stageScale) / 2;
  }
  resize();
  window.addEventListener("resize", resize);

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (t) => {
    const c = clamp(t, 0, 1);
    return c * c * (3 - 2 * c);
  };
  const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeInOutCubic = (t) => {
    const c = clamp(t, 0, 1);
    return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
  };
  const easeOutQuint = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 5);

  // Prismatic spectrum across the sentence (x = 240 .. 1680)
  const SPECTRUM_STOPS = [
    [0.00, [255, 110, 74]],  // #ff6e4a coral orange
    [0.18, [255, 202, 58]],  // #ffca3a warm gold
    [0.36, [74, 222, 128]],  // #4ade80 luminous emerald
    [0.54, [34, 211, 238]],  // #22d3ee electric cyan
    [0.72, [79, 134, 255]],  // #4f86ff Antigravity cobalt
    [0.88, [155, 109, 255]], // #9b6dff vivid violet
    [1.00, [244, 102, 181]], // #f466b5 rose magenta
  ];

  function sampleSpectrumColor(x) {
    const u = clamp((x - 240) / (1680 - 240), 0, 1);
    let idx = 0;
    while (idx < SPECTRUM_STOPS.length - 2 && u > SPECTRUM_STOPS[idx + 1][0]) idx++;
    const [u0, c0] = SPECTRUM_STOPS[idx];
    const [u1, c1] = SPECTRUM_STOPS[idx + 1];
    const f = u1 > u0 ? clamp((u - u0) / (u1 - u0), 0, 1) : 0;
    const r = Math.round(lerp(c0[0], c1[0], f));
    const g = Math.round(lerp(c0[1], c1[1], f));
    const b = Math.round(lerp(c0[2], c1[2], f));
    return {
      r, g, b,
      css: "rgb(" + r + "," + g + "," + b + ")",
      rgba: (a) => "rgba(" + r + "," + g + "," + b + "," + a + ")",
    };
  }

  function hash01(seed) {
    const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  }

  function wordStateAt(w, p) {
    const cp = clamp(p, 0, 1);
    const targetTau = 0.28 * cp + 0.72 * smoothstep(cp);
    const arr = w.packed;
    const n = w.count;
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (arr[mid * 4 + 3] < targetTau) lo = mid + 1;
      else hi = mid;
    }
    const idx = Math.max(1, lo);
    const t0 = arr[(idx - 1) * 4 + 3];
    const t1 = arr[idx * 4 + 3];
    const f = t1 > t0 ? clamp((targetTau - t0) / (t1 - t0), 0, 1) : 0;
    const i0 = (idx - 1) * 4;
    const i1 = idx * 4;
    const x = lerp(arr[i0], arr[i1], f);
    const y = lerp(arr[i0 + 1], arr[i1 + 1], f);
    const r = lerp(arr[i0 + 2], arr[i1 + 2], f);
    const ang = Math.atan2(arr[i1 + 1] - arr[i0 + 1], arr[i1] - arr[i0]);
    return { maxIdx: idx - 1, tipX: x, tipY: y, tipR: r, angle: ang, frac: f };
  }

  function drawVariablePass(g, w, state, widthMul, ox, oy, colorOrGrad, alpha, shadowBlur, shadowColor) {
    const arr = w.packed;
    const endIdx = state.maxIdx;
    if (endIdx < 1 && state.frac <= 0.001) return;

    g.save();
    g.globalAlpha = g.globalAlpha * alpha;
    g.strokeStyle = colorOrGrad;
    g.lineCap = "round";
    g.lineJoin = "round";
    if (shadowBlur > 0) {
      g.shadowBlur = shadowBlur;
      g.shadowColor = shadowColor;
    }

    let i = 0;
    while (i < endIdx) {
      const rBase = arr[i * 4 + 2];
      const distFromTip = endIdx - i;
      const tipBoost = state.isActive && distFromTip < 14
        ? 1 + 0.14 * Math.sin((1 - distFromTip / 14) * Math.PI)
        : 1;
      g.lineWidth = Math.max(0.8, rBase * widthMul * tipBoost);
      g.beginPath();
      g.moveTo(arr[i * 4] + ox, arr[i * 4 + 1] + oy);
      let j = i + 1;
      const maxChunk = Math.min(endIdx, i + 8);
      while (j <= maxChunk) {
        g.lineTo(arr[j * 4] + ox, arr[j * 4 + 1] + oy);
        if (Math.abs(arr[j * 4 + 2] - rBase) > 0.25 || (state.isActive && endIdx - j < 14)) {
          break;
        }
        j++;
      }
      g.stroke();
      i = j;
    }

    const lastI = endIdx * 4;
    g.lineWidth = Math.max(0.8, state.tipR * widthMul * (state.isActive ? 1.08 : 1));
    g.beginPath();
    g.moveTo(arr[lastI] + ox, arr[lastI + 1] + oy);
    g.lineTo(state.tipX + ox, state.tipY + oy);
    g.stroke();
    g.restore();
  }

  function renderLiquidMetalWord(g, w, p, prismGrad, masterAlpha) {
    if (p <= 0 || masterAlpha <= 0.005) return null;
    const state = wordStateAt(w, p);
    state.isActive = p > 0 && p < 0.999;

    g.save();
    g.globalAlpha = masterAlpha;
    // 1. Soft colored ambient neon-glass radiance
    drawVariablePass(g, w, state, 3.1, 0, 0, prismGrad, 0.24, 24, "rgba(120, 150, 255, 0.45)");
    // 2. Soft dark studio drop shadow
    drawVariablePass(g, w, state, 2.55, 0, 5.5, "rgba(0,0,0,0.62)", 0.68, 14, "rgba(0,0,0,0.72)");
    // 3. Deep dark-navy outer glass rim for crisp edge separation
    drawVariablePass(g, w, state, 2.22, 0, 0, "#1b2135", 1.0, 0, "");
    // 4. Vibrant prismatic liquid-glass cylindrical body
    drawVariablePass(g, w, state, 1.88, 0, 0, prismGrad, 1.0, 0, "");
    // 5. Subtle bottom-edge internal glass reflection
    drawVariablePass(g, w, state, 0.70, 0.6, 1.5, "rgba(255,255,255,0.22)", 1.0, 0, "");
    // 6. Upper-left glossy specular highlight ridge
    drawVariablePass(g, w, state, 0.62, -1.4, -2.2, "rgba(255,255,255,0.78)", 1.0, 0, "");
    // 7. Razor pure-white Phong specular core
    drawVariablePass(g, w, state, 0.24, -1.6, -2.5, "rgba(255,255,255,0.96)", 1.0, 0, "");
    g.restore();

    return state;
  }

  // Deterministic pen-trail stardust sparks & ambient studio bokeh motes
  const SPARKS = [];
  for (let wi = 0; wi < WORDS.length; wi++) {
    const w = WORDS[wi];
    const count = 30;
    for (let k = 0; k < count; k++) {
      const frac = 0.03 + (k / count) * 0.94;
      const st = wordStateAt(w, frac);
      const seed = wi * 100 + k + 1;
      const h1 = hash01(seed * 1.13);
      const h2 = hash01(seed * 2.71);
      const h3 = hash01(seed * 4.37);
      const h4 = hash01(seed * 6.19);
      SPARKS.push({
        emitT: w.begin + frac * w.dur,
        x: st.tipX + (h1 - 0.5) * 10,
        y: st.tipY + (h2 - 0.5) * 10,
        life: 0.75 + h3 * 0.4,
        vx: (h1 - 0.5) * 34,
        vy: -14 - h2 * 30,
        size: 1.8 + h4 * 2.8,
        star: h3 > 0.72,
        rot: h4 * Math.PI,
        col: sampleSpectrumColor(st.tipX),
      });
    }
  }

  const AMBIENT_MOTES = [];
  for (let m = 0; m < 26; m++) {
    AMBIENT_MOTES.push({
      x: hash01(m * 3.1 + 7) * STAGE_W,
      y: hash01(m * 5.7 + 13) * STAGE_H,
      r: 1.1 + hash01(m * 2.3 + 19) * 2.0,
      phase: hash01(m * 7.9 + 29) * Math.PI * 2,
      speed: 0.35 + hash01(m * 4.1 + 3) * 0.45,
      alpha: 0.06 + hash01(m * 8.3 + 11) * 0.12,
      col: sampleSpectrumColor(240 + hash01(m * 6.7 + 5) * 1440),
    });
  }

  function renderAmbientMotes(g, t) {
    const appear = smoothstep(t / 1.1);
    if (appear <= 0.01) return;
    g.save();
    g.translate(stageOx, stageOy);
    g.scale(stageScale, stageScale);
    for (const m of AMBIENT_MOTES) {
      const mx = m.x + Math.sin(t * m.speed + m.phase) * 24;
      const my = m.y + Math.cos(t * m.speed * 0.7 + m.phase) * 18 - t * 3.5;
      const pulse = 0.65 + 0.35 * Math.sin(t * 1.6 + m.phase);
      g.globalAlpha = appear * m.alpha * pulse;
      g.fillStyle = m.col.css;
      g.beginPath();
      g.arc(mx, my, m.r, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }

  function renderSparks(g, t, masterAlpha) {
    if (masterAlpha <= 0.01) return;
    g.save();
    for (const sp of SPARKS) {
      const age = (t - sp.emitT) / sp.life;
      if (age <= 0 || age >= 1) continue;
      const env = Math.sin(age * Math.PI);
      const sx = sp.x + sp.vx * age;
      const sy = sp.y + sp.vy * age + Math.sin(age * 5.0 + sp.rot) * 4;
      const sz = sp.size * (1 - age * 0.45);
      g.save();
      g.globalAlpha = masterAlpha * env * 0.85;
      g.translate(sx, sy);
      g.shadowBlur = 10;
      g.shadowColor = sp.col.css;
      g.fillStyle = "#ffffff";
      if (sp.star) {
        g.rotate(sp.rot + age * 1.4);
        const s2 = sz * 1.8;
        const s1 = sz * 0.45;
        g.beginPath();
        g.moveTo(0, -s2);
        g.lineTo(s1, -s1);
        g.lineTo(s2, 0);
        g.lineTo(s1, s1);
        g.lineTo(0, s2);
        g.lineTo(-s1, s1);
        g.lineTo(-s2, 0);
        g.lineTo(-s1, -s1);
        g.closePath();
        g.fill();
      } else {
        g.fillStyle = sp.col.css;
        g.beginPath();
        g.arc(0, 0, sz, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "#ffffff";
        g.beginPath();
        g.arc(0, 0, sz * 0.45, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    }
    g.restore();
  }

  function renderPenTip(g, x, y, alpha, scale, angleRad, tipColor, t) {
    if (alpha <= 0.005) return;
    const breath = 1 + 0.06 * Math.sin(t * 7.5);
    g.save();
    g.translate(x, y);
    g.scale(scale * breath, scale * breath);
    g.globalAlpha = alpha;

    const outer = g.createRadialGradient(0, 0, 0, 0, 0, 72);
    outer.addColorStop(0, tipColor.rgba(0.62));
    outer.addColorStop(0.38, tipColor.rgba(0.26));
    outer.addColorStop(1, tipColor.rgba(0));
    g.fillStyle = outer;
    g.beginPath();
    g.arc(0, 0, 72, 0, Math.PI * 2);
    g.fill();

    const core = g.createRadialGradient(0, 0, 0, 0, 0, 28);
    core.addColorStop(0, "rgba(255, 255, 255, 0.98)");
    core.addColorStop(0.35, tipColor.rgba(0.75));
    core.addColorStop(1, tipColor.rgba(0));
    g.fillStyle = core;
    g.beginPath();
    g.arc(0, 0, 28, 0, Math.PI * 2);
    g.fill();

    g.rotate(angleRad);
    const rw = 12.6;
    const rh = 6.5;
    const capGrad = g.createLinearGradient(-rw, -rh, rw, rh);
    capGrad.addColorStop(0, "#ffffff");
    capGrad.addColorStop(0.45, "#eef3ff");
    capGrad.addColorStop(1, tipColor.css);
    g.fillStyle = capGrad;
    g.beginPath();
    g.roundRect(-rw, -rh, rw * 2, rh * 2, rh);
    g.fill();

    g.fillStyle = "rgba(255,255,255,0.95)";
    g.beginPath();
    g.roundRect(-rw * 0.65, -rh * 0.62, rw * 1.15, rh * 0.52, rh * 0.26);
    g.fill();

    g.restore();
  }

  function renderOpeningEmblem(g, t, startX, startY) {
    if (t >= DRAW_START + 0.02) return;
    const cx0 = STAGE_W / 2;
    const cy0 = STAGE_H * 0.5;

    const appear = smoothstep((t - 0.22) / 0.62);
    if (appear <= 0.001) return;

    const m = easeInOutCubic((t - 1.55) / (DRAW_START - 1.55));
    const cx = lerp(cx0, startX, m);
    const cy = lerp(cy0, startY, m);

    const breathe = 1 + 0.028 * Math.sin(clamp((t - 0.55) / 0.95, 0, 1) * Math.PI);
    const baseScale = lerp(0.84, 1.0, easeOutCubic((t - 0.22) / 0.68)) * breathe;

    g.save();
    g.translate(cx, cy);
    g.scale(baseScale, baseScale);
    g.globalAlpha = appear;

    // Video 2-inspired prismatic wireframe petals blooming gently behind the metallic ring,
    // then folding back into the collapsing capsule core.
    const petalBloom = easeOutCubic(clamp((t - 0.22) / 0.98, 0, 1));
    const petalFold = smoothstep(clamp((t - 1.30) / 0.55, 0, 1));
    const petalScale = lerp(0.2, 1.0, petalBloom) * lerp(1.0, 0.08, petalFold);
    const petalAlpha = appear * (1 - petalFold);
    if (petalAlpha > 0.01) {
      const palette = ["#ff7a33", "#ffd23f", "#56d364", "#38bdf8", "#4f7cff", "#8b7cff"];
      g.save();
      g.globalAlpha = petalAlpha * 0.58;
      g.scale(petalScale, petalScale);
      g.rotate(t * 0.16);
      for (let k = 0; k < 12; k++) {
        const angle = (k / 12) * Math.PI * 2;
        const col = palette[k % palette.length];
        const petalBreath = 0.94 + 0.08 * Math.sin(t * 3.2 - k * 0.52);
        g.save();
        g.rotate(angle);
        g.scale(petalBreath, petalBreath);
        g.strokeStyle = col;
        g.lineWidth = 1.65;
        g.shadowBlur = 10;
        g.shadowColor = col;
        g.beginPath();
        g.moveTo(0, 0);
        g.bezierCurveTo(36, -34, 86, -24, 114, 0);
        g.bezierCurveTo(86, 24, 36, 34, 0, 0);
        g.stroke();
        g.restore();
      }
      g.restore();
    }

    const haloR = lerp(142, 68, m);
    const haloAlpha = lerp(0.34, 0.94, m);
    const halo = g.createRadialGradient(0, 0, 0, 0, 0, haloR);
    halo.addColorStop(0, "rgba(155, 142, 255, " + (0.56 * haloAlpha) + ")");
    halo.addColorStop(0.45, "rgba(139, 124, 255, " + (0.21 * haloAlpha) + ")");
    halo.addColorStop(1, "rgba(139, 124, 255, 0)");
    g.fillStyle = halo;
    g.beginPath();
    g.arc(0, 0, haloR, 0, Math.PI * 2);
    g.fill();

    const innerAlpha = appear * (1 - smoothstep(m * 1.45));
    if (innerAlpha > 0.01) {
      g.save();
      g.globalAlpha = innerAlpha;
      const innerScale = lerp(1, 0.12, smoothstep(m * 1.4));
      g.scale(innerScale, innerScale);
      g.rotate(-0.48 + t * 0.2);

      g.strokeStyle = "rgba(190, 184, 255, 0.78)";
      g.lineWidth = 3.2;
      g.shadowBlur = 12;
      g.shadowColor = "rgba(139, 124, 255, 0.65)";
      g.beginPath();
      g.ellipse(0, 0, 44, 18, -0.52, 0, Math.PI * 2);
      g.stroke();

      g.shadowBlur = 16;
      g.shadowColor = "rgba(205, 198, 255, 0.9)";
      g.fillStyle = "#ffffff";
      g.beginPath();
      g.moveTo(0, -15);
      g.lineTo(3.8, -3.8);
      g.lineTo(15, 0);
      g.lineTo(3.8, 3.8);
      g.lineTo(0, 15);
      g.lineTo(-3.8, 3.8);
      g.lineTo(-15, 0);
      g.lineTo(-3.8, -3.8);
      g.closePath();
      g.fill();
      g.restore();
    }

    const halfW = lerp(60, 12.6, m);
    const halfH = lerp(60, 6.5, m);
    const cornerR = Math.min(halfW, halfH);
    const rot = lerp(0, -0.62, m);

    g.save();
    g.rotate(rot);

    g.save();
    g.shadowBlur = 22;
    g.shadowColor = "rgba(0, 0, 0, 0.75)";
    g.strokeStyle = "#373e52";
    g.lineWidth = lerp(13.5, 2.0, m);
    g.beginPath();
    g.roundRect(-halfW, -halfH, halfW * 2, halfH * 2, cornerR);
    g.stroke();
    g.restore();

    const fillAlpha = smoothstep((m - 0.25) / 0.65);
    if (fillAlpha > 0.005) {
      g.save();
      g.globalAlpha = appear * fillAlpha;
      const capGrad = g.createLinearGradient(-halfW, -halfH, halfW, halfH);
      capGrad.addColorStop(0, "#ffffff");
      capGrad.addColorStop(0.45, "#dce3f8");
      capGrad.addColorStop(1, "#8d96b8");
      g.fillStyle = capGrad;
      g.beginPath();
      g.roundRect(-halfW, -halfH, halfW * 2, halfH * 2, cornerR);
      g.fill();
      g.restore();
    }

    const ringGrad = g.createLinearGradient(-halfW, -halfH, halfW, halfH);
    ringGrad.addColorStop(0, "#f3f6ff");
    ringGrad.addColorStop(0.42, "#aeb7ce");
    ringGrad.addColorStop(0.75, "#5c657d");
    ringGrad.addColorStop(1, "#c4cce0");
    g.strokeStyle = ringGrad;
    g.lineWidth = lerp(10.8, 1.4, m);
    g.beginPath();
    g.roundRect(-halfW, -halfH, halfW * 2, halfH * 2, cornerR);
    g.stroke();

    g.strokeStyle = "rgba(255, 255, 255, 0.9)";
    g.lineWidth = lerp(3.2, 1.0, m);
    g.beginPath();
    g.roundRect(-halfW - 1.1, -halfH - 1.4, halfW * 2, halfH * 2, cornerR);
    g.stroke();

    g.restore();
    g.restore();
  }

  function renderAntigravityFinale(g, t) {
    if (t < CONTOUR_BEGIN) return;
    const cx = STAGE_W * 0.5;
    const cy = STAGE_H * 0.49;
    const logoSize = 200;

    // 1. Video 2-inspired concentric prismatic rainbow contour convergence tracing Antigravity "A"
    if (t >= CONTOUR_BEGIN && t <= CONTOUR_END + 0.1) {
      const cp = clamp((t - CONTOUR_BEGIN) / (CONTOUR_END - CONTOUR_BEGIN), 0, 1);
      const inA = smoothstep(clamp(cp / 0.25, 0, 1));
      const outA = 1 - smoothstep(clamp((cp - 0.62) / 0.38, 0, 1));
      const cAlpha = inA * outA;
      if (cAlpha > 0.005) {
        const cScale = lerp(1.26, 1.0, easeOutCubic(clamp(cp / 0.78, 0, 1)));
        const drawP = easeInOutCubic(clamp(cp / 0.72, 0, 1));
        g.save();
        g.translate(stageOx + cx * stageScale, stageOy + cy * stageScale);
        g.scale(stageScale * cScale, stageScale * cScale);
        g.globalAlpha = cAlpha;

        const prismGrad = g.createLinearGradient(-105, -95, 105, 95);
        prismGrad.addColorStop(0.0, "#ff7a33");
        prismGrad.addColorStop(0.24, "#ffd23f");
        prismGrad.addColorStop(0.46, "#56d364");
        prismGrad.addColorStop(0.68, "#38bdf8");
        prismGrad.addColorStop(0.84, "#4f7cff");
        prismGrad.addColorStop(1.0, "#a78bfa");

        const bands = [
          { s: 1.08, w: 2.2, dashOffset: (1 - drawP) * 540, a: 0.55 },
          { s: 1.0, w: 3.4, dashOffset: (1 - drawP) * 500, a: 0.92 },
          { s: 0.92, w: 2.2, dashOffset: -(1 - drawP) * 460, a: 0.68 },
        ];

        for (const b of bands) {
          g.save();
          g.scale(b.s, b.s);
          g.globalAlpha = cAlpha * b.a;
          g.strokeStyle = prismGrad;
          g.lineWidth = b.w;
          g.lineCap = "round";
          g.lineJoin = "round";
          g.shadowBlur = 16;
          g.shadowColor = "rgba(96, 148, 255, 0.55)";
          g.setLineDash([420 * drawP + 18, 560]);
          g.lineDashOffset = b.dashOffset;

          // Outer A arch silhouette
          g.beginPath();
          g.moveTo(-84, 86);
          g.bezierCurveTo(-46, 52, -26, -90, 0, -90);
          g.bezierCurveTo(26, -90, 46, 52, 84, 86);
          g.stroke();

          // Inner lower bridge arch
          g.beginPath();
          g.moveTo(-64, 84);
          g.bezierCurveTo(-36, 48, -22, 6, 0, 6);
          g.bezierCurveTo(22, 6, 36, 48, 64, 84);
          g.stroke();

          g.restore();
        }
        g.restore();
      }
    }

    if (t < LOGO_IN_BEGIN || !logoReady) return;
    const inP = clamp((t - LOGO_IN_BEGIN) / (LOGO_IN_END - LOGO_IN_BEGIN), 0, 1);
    const zp = clamp((t - LOGO_ZOOM_BEGIN) / (LOGO_ZOOM_END - LOGO_ZOOM_BEGIN), 0, 1);
    const zoomScale = 1.0 + 4.8 * Math.pow(zp, 2.35);
    const fadeInAlpha = smoothstep(inP);
    const zoomOutAlpha = 1.0 - smoothstep(clamp((zp - 0.18) / 0.82, 0, 1));
    const alpha = fadeInAlpha * zoomOutAlpha;
    const scale = lerp(0.74, 1.0, easeOutCubic(inP)) * zoomScale;

    // 2. Delicate expanding luminous portal ripple rings during zoom-through
    if (t >= 10.75 && t <= 11.95) {
      const rings = [
        { b: 10.75, d: 1.05, col: "rgba(96, 155, 255, 0.44)" },
        { b: 10.95, d: 1.0, col: "rgba(155, 118, 255, 0.36)" },
      ];
      for (const rg of rings) {
        const rp = clamp((t - rg.b) / rg.d, 0, 1);
        if (rp > 0 && rp < 1) {
          const rScale = lerp(0.85, 3.6, easeOutCubic(rp));
          const rAlpha = (1 - smoothstep(rp)) * smoothstep(clamp(rp / 0.18, 0, 1));
          g.save();
          g.translate(stageOx + cx * stageScale, stageOy + cy * stageScale);
          g.scale(stageScale * rScale, stageScale * rScale);
          g.globalAlpha = rAlpha;
          g.strokeStyle = rg.col;
          g.lineWidth = 2.2;
          g.shadowBlur = 16;
          g.shadowColor = rg.col;
          g.beginPath();
          g.arc(0, 4, 108, 0, Math.PI * 2);
          g.stroke();
          g.restore();
        }
      }
    }

    if (alpha <= 0.004) return;

    g.save();
    g.translate(stageOx + cx * stageScale, stageOy + cy * stageScale);
    g.scale(stageScale * scale, stageScale * scale);
    g.globalAlpha = alpha;

    // Breathing multi-tone violet/cobalt studio halo behind official Antigravity emblem
    const pulse = 1 + 0.04 * Math.sin(clamp((t - LOGO_IN_END) / 0.9, 0, 1) * Math.PI);
    const haloOuter = g.createRadialGradient(0, 8, 12, 0, 8, 240 * pulse);
    haloOuter.addColorStop(0, "rgba(116, 146, 255, 0.36)");
    haloOuter.addColorStop(0.45, "rgba(139, 124, 255, 0.18)");
    haloOuter.addColorStop(1, "rgba(139, 124, 255, 0)");
    g.fillStyle = haloOuter;
    g.beginPath();
    g.arc(0, 8, 240 * pulse, 0, Math.PI * 2);
    g.fill();

    // Soft drop shadow + official transparent 256x256 PNG logo
    g.save();
    g.shadowBlur = 32;
    g.shadowColor = "rgba(40, 80, 220, 0.42)";
    g.drawImage(logoImg, -logoSize / 2, -logoSize / 2, logoSize, logoSize);
    g.restore();

    // Diagonal specular sheen sweep masked cleanly to the logo silhouette (source-in!)
    if (t >= LOGO_SHEEN_BEGIN && t <= LOGO_SHEEN_BEGIN + LOGO_SHEEN_DUR) {
      const sp = clamp((t - LOGO_SHEEN_BEGIN) / LOGO_SHEEN_DUR, 0, 1);
      logoSheenCtx.clearRect(0, 0, 360, 360);
      logoSheenCtx.save();
      logoSheenCtx.globalCompositeOperation = "source-over";
      logoSheenCtx.drawImage(logoImg, 0, 0, 360, 360);
      logoSheenCtx.globalCompositeOperation = "source-in";
      const sx = lerp(-120, 480, easeInOutCubic(sp));
      const sg = logoSheenCtx.createLinearGradient(sx - 90, 0, sx + 90, 360);
      sg.addColorStop(0, "rgba(255,255,255,0)");
      sg.addColorStop(0.42, "rgba(255,255,255,0.22)");
      sg.addColorStop(0.5, "rgba(255,255,255,0.72)");
      sg.addColorStop(0.58, "rgba(255,255,255,0.22)");
      sg.addColorStop(1, "rgba(255,255,255,0)");
      logoSheenCtx.fillStyle = sg;
      logoSheenCtx.fillRect(0, 0, 360, 360);
      logoSheenCtx.restore();

      g.drawImage(logoSheenCanvas, -logoSize / 2, -logoSize / 2, logoSize, logoSize);
    }

    g.restore();
  }

  function renderBackdrop(g, t, panNormX) {
    g.fillStyle = "#000000";
    g.fillRect(0, 0, viewW, viewH);

    const bgAlpha = smoothstep(t / 0.65);
    if (bgAlpha <= 0.001) return;

    g.save();
    g.globalAlpha = bgAlpha;
    g.fillStyle = "#070910";
    g.fillRect(0, 0, viewW, viewH);

    const cx = viewW * (0.5 + panNormX * 0.07);
    const cy = viewH * 0.49;
    const rad = Math.max(viewW, viewH) * 0.62;
    const bgGrad = g.createRadialGradient(cx, cy, 0, cx, cy, rad);
    bgGrad.addColorStop(0, "rgba(28, 38, 78, 0.88)");
    bgGrad.addColorStop(0.38, "rgba(15, 21, 44, 0.52)");
    bgGrad.addColorStop(1, "rgba(7, 9, 16, 0)");
    g.fillStyle = bgGrad;
    g.fillRect(0, 0, viewW, viewH);

    const aura = g.createRadialGradient(cx, cy, 0, cx, cy, rad * 0.58);
    aura.addColorStop(0, "rgba(139, 124, 255, 0.13)");
    aura.addColorStop(0.55, "rgba(98, 84, 216, 0.04)");
    aura.addColorStop(1, "rgba(7, 9, 16, 0)");
    g.fillStyle = aura;
    g.fillRect(0, 0, viewW, viewH);

    const gridStep = Math.round(44 * Math.max(0.75, stageScale));
    const gx0 = Math.floor(cx % gridStep);
    const gy0 = Math.floor(cy % gridStep);
    g.strokeStyle = "rgba(255, 255, 255, 0.032)";
    g.lineWidth = 1;
    g.beginPath();
    for (let x = gx0; x < viewW; x += gridStep) {
      g.moveTo(x + 0.5, 0);
      g.lineTo(x + 0.5, viewH);
    }
    for (let y = gy0; y < viewH; y += gridStep) {
      g.moveTo(0, y + 0.5);
      g.lineTo(viewW, y + 0.5);
    }
    g.stroke();

    const vig = g.createRadialGradient(cx, cy, rad * 0.18, cx, cy, rad * 0.92);
    vig.addColorStop(0, "rgba(7, 9, 16, 0)");
    vig.addColorStop(0.65, "rgba(5, 7, 13, 0.45)");
    vig.addColorStop(1, "rgba(0, 0, 0, 0.94)");
    g.fillStyle = vig;
    g.fillRect(0, 0, viewW, viewH);

    g.restore();
  }

  function renderFrame(t) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Precompute active pen tip position so studio key light follows subtly at 0.14x parallax
    let panNormX = 0;
    for (let i = 0; i < WORDS.length; i++) {
      const w = WORDS[i];
      if (t >= w.begin && t <= w.end + 0.15) {
        const st = wordStateAt(w, clamp((t - w.begin) / w.dur, 0, 1));
        panNormX = clamp((st.tipX - STAGE_W * 0.5) / (STAGE_W * 0.5), -1, 1);
      }
    }
    if (t > WORDS[WORDS.length - 1].end) {
      const settle = clamp((t - WORDS[WORDS.length - 1].end) / 0.9, 0, 1);
      panNormX = lerp(0.55, 0, smoothstep(settle));
    }

    renderBackdrop(ctx, t, panNormX);
    renderAmbientMotes(ctx, t);

    const w0x = WORDS[0].packed[0];
    const w0y = WORDS[0].packed[1];
    // Keep camera centered on emblem during opening (t <= 1.55), glide toward welcome during morph (1.55..2.25), then zoom out to 1.0x
    const morphPan = smoothstep((t - 1.55) / 0.70);
    const zoomOut = easeOutQuint(clamp((t - 2.20) / 1.35, 0, 1));
    const camZoom = lerp(1.0 + 0.18 * morphPan, 1.0, zoomOut);
    const targetFocusX = lerp(STAGE_W * 0.5, w0x * 0.38 + STAGE_W * 0.5 * 0.62, morphPan);
    const targetFocusY = lerp(STAGE_H * 0.5, w0y, morphPan);
    const camFocusX = lerp(targetFocusX, STAGE_W * 0.5, zoomOut);
    const camFocusY = lerp(targetFocusY, STAGE_H * 0.5, zoomOut);

    // Text fade-out & subtle recede during transition to Antigravity logo
    const textOutP = clamp((t - TEXT_OUT_BEGIN) / (TEXT_OUT_END - TEXT_OUT_BEGIN), 0, 1);
    const textAlpha = 1 - smoothstep(textOutP);
    const textRecedeScale = lerp(1.0, 0.95, smoothstep(textOutP));

    if (textAlpha > 0.005 || t < DRAW_START) {
      ctx.save();
      ctx.translate(
        stageOx + STAGE_W * 0.5 * stageScale,
        stageOy + STAGE_H * 0.5 * stageScale,
      );
      ctx.scale(camZoom * textRecedeScale, camZoom * textRecedeScale);
      ctx.translate(-camFocusX * stageScale, -camFocusY * stageScale);
      ctx.scale(stageScale, stageScale);

      renderOpeningEmblem(ctx, t, w0x, w0y);

      // Vibrant iridescent prismatic gradient across "welcome Onepage"
      const prismGrad = ctx.createLinearGradient(240, 0, 1680, 0);
      for (const [stop, rgb] of SPECTRUM_STOPS) {
        prismGrad.addColorStop(stop, "rgb(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ")");
      }

      let activeTip = null;
      if (textAlpha > 0.005) {
        for (let i = 0; i < WORDS.length; i++) {
          const w = WORDS[i];
          if (t >= w.begin) {
            const p = clamp((t - w.begin) / w.dur, 0, 1);
            const st = renderLiquidMetalWord(ctx, w, p, prismGrad, textAlpha);
            if (st && t <= w.end + 0.28) {
              let tipAlpha = 1;
              let tipScale = 1;
              if (i > 0 && t < w.begin + 0.1) {
                tipAlpha = smoothstep((t - w.begin) / 0.1);
              }
              if (t > w.end - 0.1) {
                const outDur = i === WORDS.length - 1 ? 0.3 : 0.16;
                const outP = clamp((t - (w.end - 0.1)) / outDur, 0, 1);
                tipAlpha = Math.min(tipAlpha, 1 - smoothstep(outP));
                if (i === WORDS.length - 1) tipScale = lerp(1, 0.45, smoothstep(outP));
              }
              if (tipAlpha > 0.01) {
                activeTip = { x: st.tipX, y: st.tipY, alpha: tipAlpha, scale: tipScale, angle: -0.62 };
              }
            }
          } else if (i > 0 && t >= w.begin - 0.09) {
            const preAlpha = smoothstep((t - (w.begin - 0.09)) / 0.09) * 0.85;
            activeTip = { x: w.packed[0], y: w.packed[1], alpha: preAlpha, scale: 0.92, angle: -0.62 };
          }
        }
        renderSparks(ctx, t, textAlpha);
      }

      ctx.restore();

      // Masked specular sheen sweep across "welcome Onepage"
      if (t >= SWEEP_BEGIN && t <= SWEEP_BEGIN + SWEEP_DUR && textAlpha > 0.01) {
        const sp = clamp((t - SWEEP_BEGIN) / SWEEP_DUR, 0, 1);
        sheenCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        sheenCtx.clearRect(0, 0, viewW, viewH);
        sheenCtx.save();
        sheenCtx.translate(stageOx, stageOy);
        sheenCtx.scale(stageScale, stageScale);
        for (const w of WORDS) {
          const st = wordStateAt(w, 1);
          drawVariablePass(sheenCtx, w, st, 1.88, 0, 0, "#ffffff", 1, 0, "");
        }
        sheenCtx.globalCompositeOperation = "source-in";
        const sx = lerp(240, STAGE_W - 240, easeInOutCubic(sp));
        const sg = sheenCtx.createLinearGradient(sx - 180, STAGE_H * 0.4, sx + 180, STAGE_H * 0.6);
        sg.addColorStop(0, "rgba(255,255,255,0)");
        sg.addColorStop(0.35, "rgba(196,188,255,0.45)");
        sg.addColorStop(0.5, "rgba(255,255,255,0.92)");
        sg.addColorStop(0.65, "rgba(196,188,255,0.45)");
        sg.addColorStop(1, "rgba(255,255,255,0)");
        sheenCtx.fillStyle = sg;
        sheenCtx.fillRect(0, 0, STAGE_W, STAGE_H);
        sheenCtx.restore();

        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = textAlpha;
        ctx.drawImage(sheenCanvas, 0, 0);
        ctx.restore();
      }

      if (activeTip) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.save();
        ctx.translate(
          stageOx + STAGE_W * 0.5 * stageScale,
          stageOy + STAGE_H * 0.5 * stageScale,
        );
        ctx.scale(camZoom * textRecedeScale, camZoom * textRecedeScale);
        ctx.translate(-camFocusX * stageScale, -camFocusY * stageScale);
        ctx.scale(stageScale, stageScale);
        renderPenTip(
          ctx,
          activeTip.x,
          activeTip.y,
          activeTip.alpha,
          activeTip.scale,
          activeTip.angle,
          sampleSpectrumColor(activeTip.x),
          t,
        );
        ctx.restore();
      }
    }

    // Ending: Official Antigravity Logo
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderAntigravityFinale(ctx, t);

    // Final smooth fade to obsidian black
    if (t >= FADE_BEGIN) {
      const fadeOut = smoothstep((t - FADE_BEGIN) / (TOTAL_DUR - FADE_BEGIN));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "rgba(0, 0, 0, " + fadeOut + ")";
      ctx.fillRect(0, 0, viewW, viewH);
    }
  }

  // ---- Lifecycle & Native Launcher Handshake ----
  if (frozenT !== null && !Number.isNaN(frozenT)) {
    logoPromise.then(() => {
      renderFrame(frozenT);
      window.__SPLASH_READY__ = true;
    });
    return;
  }

  let startedAt = null;
  let launchSignaled = false;
  let doneSignaled = false;
  let skipping = false;
  let skipStart = 0;

  function signal(endpoint) {
    if (isStandalone) return;
    fetch("/" + endpoint, { method: "POST", keepalive: true }).catch(() => {});
  }

  function triggerSkip() {
    if (skipping || doneSignaled) return;
    skipping = true;
    skipStart = performance.now();
    hintEl.classList.remove("show");
    if (!launchSignaled) {
      launchSignaled = true;
      signal("launch");
    }
  }

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" || e.key === " " || e.key === "Enter") {
      if (isStandalone) {
        startedAt = performance.now();
        skipping = false;
        doneSignaled = false;
        requestAnimationFrame(loop);
      } else {
        triggerSkip();
      }
    }
  });
  window.addEventListener("pointerdown", () => {
    if (isStandalone) {
      startedAt = performance.now();
      skipping = false;
      doneSignaled = false;
      requestAnimationFrame(loop);
    } else {
      triggerSkip();
    }
  });

  let warmupFrames = 0;
  function loop(now) {
    if (warmupFrames < 2) {
      warmupFrames++;
      renderFrame(0);
      if (warmupFrames === 2) {
        signal("ready");
        startedAt = now;
        setTimeout(() => {
          if (!skipping && !doneSignaled) hintEl.classList.add("show");
        }, 1000);
      }
      requestAnimationFrame(loop);
      return;
    }

    if (skipping) {
      const sp = clamp((now - skipStart) / 180, 0, 1);
      const tCur = (skipStart - startedAt) / 1000;
      renderFrame(Math.min(tCur, FADE_BEGIN));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "rgba(0, 0, 0, " + smoothstep(sp) + ")";
      ctx.fillRect(0, 0, viewW, viewH);
      if (sp >= 1 && !doneSignaled) {
        doneSignaled = true;
        signal("done");
        window.close();
        return;
      }
      requestAnimationFrame(loop);
      return;
    }

    const t = (now - startedAt) / 1000;
    renderFrame(t);

    if (!launchSignaled && t >= LAUNCH_AT) {
      launchSignaled = true;
      signal("launch");
    }

    if (t >= FADE_BEGIN) {
      hintEl.classList.remove("show");
    }

    if (t >= TOTAL_DUR) {
      if (!doneSignaled) {
        doneSignaled = true;
        signal("done");
        if (!isStandalone) {
          window.close();
          return;
        }
      }
      renderFrame(TOTAL_DUR);
      hintEl.textContent = "点击任意处或按空格重播";
      hintEl.classList.add("show");
      return;
    }

    requestAnimationFrame(loop);
  }

  logoPromise.then(() => requestAnimationFrame(loop));
})();
</script>
</body>
</html>
`;

fs.mkdirSync(__dirname, { recursive: true });
fs.mkdirSync(path.dirname(DOCS_HTML), { recursive: true });
fs.writeFileSync(OUT_HTML, splashHtml, "utf8");
fs.writeFileSync(DOCS_HTML, splashHtml, "utf8");
console.log(
  `Built splash.html + docs/index.html (${(Buffer.byteLength(splashHtml, "utf8") / 1024).toFixed(1)} KiB)`,
);
for (const w of wordsData) {
  console.log(
    `  ${w.text.padEnd(8)} begin=${w.begin.toFixed(2)}s  dur=${w.dur.toFixed(2)}s  end=${w.end.toFixed(2)}s  samples=${w.count}`,
  );
}
console.log(`  sweep    begin=${SWEEP_BEGIN.toFixed(2)}s  dur=${SWEEP_DUR.toFixed(2)}s`);
console.log(`  logo     in=${LOGO_IN_BEGIN.toFixed(2)}s..${LOGO_IN_END.toFixed(2)}s`);
console.log(`  fade     begin=${FADE_BEGIN.toFixed(2)}s  total=${TOTAL_DUR.toFixed(2)}s`);
