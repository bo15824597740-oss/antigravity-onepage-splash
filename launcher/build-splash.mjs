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

if (!fs.existsSync(LOGO_PNG)) {
  const ico = fs.readFileSync(ICO_PATH);
  const sz = ico.readUInt32LE(6 + 8);
  const off = ico.readUInt32LE(6 + 12);
  fs.writeFileSync(LOGO_PNG, ico.subarray(off, off + sz));
}
const logoDataUri =
  "data:image/png;base64," + fs.readFileSync(LOGO_PNG).toString("base64");

// ---------------- B-Spline Geometry & Calligraphic Brush Pressure ----------------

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

// Virtual 1920x1080 hero stage — bold & expressive for "welcome Onepage" ONLY
const STAGE_W = 1920;
const STAGE_H = 1080;
const SCALE = 72;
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

  const N = Math.max(260, Math.round(totalLen / 2.2));
  const samples = [];
  let wSum = 0;
  const tau = [0];

  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const [x, y] = pointAtS(u * totalLen);
    samples.push({ x, y, u });
  }

  // Dramatic calligraphic brush nib pressure:
  //   - Bold downstrokes (~18-21px radius = 36-42px wide!)
  //   - Delicate hairline upstrokes (~4-6px radius = 8-12px wide!)
  //   - Extra ink press (顿笔) on high-curvature turns
  //   - Tapered entry & exit brush tips
  const baseRadius = 9.2;
  const radii = new Float64Array(N + 1);
  const kappas = new Float64Array(N + 1);

  for (let i = 0; i <= N; i++) {
    const pPrev = samples[Math.max(0, i - 3)];
    const pCur = samples[i];
    const pNext = samples[Math.min(N, i + 3)];

    const dx = pNext.x - pPrev.x;
    const dy = pNext.y - pPrev.y;
    const len = Math.hypot(dx, dy) || 1;
    const sinTheta = dy / len; // +1 going down, -1 going up

    // Local turning curvature (顿笔)
    const v1x = pCur.x - pPrev.x;
    const v1y = pCur.y - pPrev.y;
    const v2x = pNext.x - pCur.x;
    const v2y = pNext.y - pCur.y;
    const l1 = Math.hypot(v1x, v1y) || 1;
    const l2 = Math.hypot(v2x, v2y) || 1;
    const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
    const turnAngle = Math.acos(dot);
    const kappa = turnAngle / ((l1 + l2) * 0.5);
    kappas[i] = kappa;

    let dirScale;
    if (sinTheta >= 0) {
      dirScale = 1.0 + 0.54 * sinTheta;
    } else {
      dirScale = 1.0 - 0.52 * Math.abs(sinTheta);
    }
    const turnPress = 0.22 * Math.min(1, kappa * 9);

    let r = baseRadius * (dirScale + turnPress);

    // Entry & exit brush tip tapers
    const u = i / N;
    if (u < 0.045) {
      const f = u / 0.045;
      r *= 0.24 + 0.88 * Math.sin(f * Math.PI * 0.5);
    } else if (u > 0.94) {
      const f = (1 - u) / 0.06;
      r *= 0.18 + 0.82 * Math.sin(f * Math.PI * 0.5);
    }

    radii[i] = Math.max(2.8, Math.min(16.8, r));

    if (i > 0) {
      const segDx = samples[i].x - samples[i - 1].x;
      const segDy = samples[i].y - samples[i - 1].y;
      const segLen = Math.hypot(segDx, segDy) || 1e-6;
      const vert = Math.abs(segDy) / segLen;
      wSum += 1.0 + 1.0 * vert;
      tau.push(wSum);
    }
  }

  // Smooth radii slightly with 7-tap kernel for fluid ink transitions
  const smoothR = new Float64Array(N + 1);
  for (let i = 0; i <= N; i++) {
    let acc = 0;
    let cnt = 0;
    for (let k = -3; k <= 3; k++) {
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

// Epic 12.85s Timeline:
//   0.00 - 0.65 : Obsidian black -> indigo studio ink-paper + hairline grid
//   0.20 - 1.50 : 12 prismatic petals bloom with swirling wind particles around orbital ring
//   1.50 - 2.20 : Fold & morph into glowing colorful ink-brush orb gliding to welcome start
//   2.20 - 5.20 : Bold colorful ink-wash brushwork writes "welcome" (3.00s)
//   5.20 - 5.40 : Brush lift (0.20s)
//   5.40 - 8.80 : Bold colorful ink-wash brushwork writes "Onepage" (3.40s)
//   8.80 - 9.25 : Masked specular wet-ink sheen sweep across "welcome Onepage"
//   9.15 - 11.00: FULL-SCREEN COLORFUL PARTICLE STORM! Sweeping rainbow wind ribbons +
//                 680+ particles tear across the entire 1920x1080 screen, shattering the words
//                 into a vortex converging at center!
//  10.30 - 11.00: Antigravity official logo emerges out of the converging rainbow storm
//  10.65 - 11.20: Diagonal sheen sweep across Antigravity logo
//  11.20 - 12.60: Zoom-through-to-vanish (1.0x -> 6.2x) + portal ripple rings + radial warp particles
//  12.15 - 12.85: Fade to #000000 -> launch reveal!
wordsData[0].begin = 2.2;
wordsData[0].dur = 3.0;
wordsData[0].end = 5.2;

wordsData[1].begin = 5.4;
wordsData[1].dur = 3.4;
wordsData[1].end = 8.8;

const DRAW_START = 2.2;
const SWEEP_BEGIN = 8.8;
const SWEEP_DUR = 0.45;
const STORM_BEGIN = 9.15;
const STORM_END = 11.0;
const LOGO_IN_BEGIN = 10.3;
const LOGO_IN_END = 11.0;
const LOGO_SHEEN_BEGIN = 10.65;
const LOGO_SHEEN_DUR = 0.55;
const LOGO_ZOOM_BEGIN = 11.2;
const LOGO_ZOOM_END = 12.6;
const FADE_BEGIN = 12.15;
const TOTAL_DUR = 12.85;
const LAUNCH_AT = 7.6;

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
  const STORM_BEGIN = ${STORM_BEGIN};
  const STORM_END = ${STORM_END};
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

  // Offscreen canvases: word dissolution mask + sheen sweeps
  const wordLayerCanvas = document.createElement("canvas");
  const wordLayerCtx = wordLayerCanvas.getContext("2d");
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
    wordLayerCanvas.width = canvas.width;
    wordLayerCanvas.height = canvas.height;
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

  const SPECTRUM_STOPS = [
    [0.00, [255, 90, 54]],   // #ff5a36 vibrant coral
    [0.18, [255, 190, 46]],  // #ffbe2e sunlit gold
    [0.36, [40, 224, 128]],  // #28e080 jade emerald
    [0.54, [0, 212, 255]],   // #00d4ff electric cyan
    [0.72, [75, 123, 255]],  // #4b7bff Antigravity cobalt
    [0.88, [162, 89, 255]],  // #a259ff vivid violet
    [1.00, [255, 79, 163]],  // #ff4fa3 neon magenta
  ];

  // Pre-rendered 32x32 rainbow glow sprites for ultra-fast 60fps particle storm
  const GLOW_SPRITES = SPECTRUM_STOPS.map(([, rgb]) => {
    const sc = document.createElement("canvas");
    sc.width = 40;
    sc.height = 40;
    const sg = sc.getContext("2d");
    const gr = sg.createRadialGradient(20, 20, 0, 20, 20, 20);
    gr.addColorStop(0, "rgba(255,255,255,0.98)");
    gr.addColorStop(0.24, "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ",0.85)");
    gr.addColorStop(0.58, "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ",0.28)");
    gr.addColorStop(1, "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ",0)");
    sg.fillStyle = gr;
    sg.fillRect(0, 0, 40, 40);
    return sc;
  });

  function sampleSpectrumColor(x) {
    const u = clamp((x - 180) / (1740 - 180), 0, 1);
    let idx = 0;
    while (idx < SPECTRUM_STOPS.length - 2 && u > SPECTRUM_STOPS[idx + 1][0]) idx++;
    const [u0, c0] = SPECTRUM_STOPS[idx];
    const [u1, c1] = SPECTRUM_STOPS[idx + 1];
    const f = u1 > u0 ? clamp((u - u0) / (u1 - u0), 0, 1) : 0;
    const r = Math.round(lerp(c0[0], c1[0], f));
    const g = Math.round(lerp(c0[1], c1[1], f));
    const b = Math.round(lerp(c0[2], c1[2], f));
    const spriteIdx = Math.min(GLOW_SPRITES.length - 1, Math.round(u * (GLOW_SPRITES.length - 1)));
    return {
      r, g, b,
      spriteIdx,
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

  // Build smoothed left/right offset edge polygon for variable-width ink brush ribbon
  function drawBrushRibbon(g, w, state, widthMul, ox, oy, fillStyle, alpha, strokeStyle, strokeWidth) {
    const arr = w.packed;
    const endIdx = state.maxIdx;
    if (endIdx < 2 && state.frac <= 0.001) return;

    const leftPts = [];
    const rightPts = [];
    const step = 2;

    const pushSample = (x, y, nx, ny, rad) => {
      leftPts.push(x + ox + nx * rad, y + oy + ny * rad);
      rightPts.push(x + ox - nx * rad, y + oy - ny * rad);
    };

    for (let i = 0; i <= endIdx; i += step) {
      const iPrev = Math.max(0, i - 7);
      const iNext = Math.min(w.count - 1, i + 7);
      const tx = arr[iNext * 4] - arr[iPrev * 4];
      const ty = arr[iNext * 4 + 1] - arr[iPrev * 4 + 1];
      const tl = Math.hypot(tx, ty) || 1;
      const nx = -ty / tl;
      const ny = tx / tl;

      const distFromTip = endIdx - i;
      const tipBloom =
        state.isActive && distFromTip < 18
          ? 1 + 0.16 * Math.sin((1 - distFromTip / 18) * Math.PI)
          : 1;
      const rad = Math.max(1.2, arr[i * 4 + 2] * widthMul * tipBloom);
      pushSample(arr[i * 4], arr[i * 4 + 1], nx, ny, rad);
    }

    // Exact active tip point
    const nxTip = -Math.sin(state.angle);
    const nyTip = Math.cos(state.angle);
    const tipRad = Math.max(1.0, state.tipR * widthMul * (state.isActive ? 1.12 : 1));
    pushSample(state.tipX, state.tipY, nxTip, nyTip, tipRad);

    g.save();
    g.globalAlpha *= alpha;
    g.beginPath();
    g.moveTo(leftPts[0], leftPts[1]);
    for (let k = 2; k < leftPts.length; k += 2) {
      g.lineTo(leftPts[k], leftPts[k + 1]);
    }
    // Rounded tip cap
    g.arc(
      state.tipX + ox,
      state.tipY + oy,
      tipRad,
      state.angle - Math.PI * 0.5,
      state.angle + Math.PI * 0.5,
    );
    for (let k = rightPts.length - 2; k >= 0; k -= 2) {
      g.lineTo(rightPts[k], rightPts[k + 1]);
    }
    g.closePath();

    if (fillStyle) {
      g.fillStyle = fillStyle;
      g.fill("nonzero");
    }
    if (strokeStyle && strokeWidth > 0) {
      g.strokeStyle = strokeStyle;
      g.lineWidth = strokeWidth;
      g.lineJoin = "round";
      g.stroke();
    }
    g.restore();
  }

  // Draw delicate dry-brush (飞白) & wet-ink bristle strands following normal offsets
  function drawBristleStrands(g, w, state, normOffset, widthPx, color, alpha, dashPattern) {
    const arr = w.packed;
    const endIdx = state.maxIdx;
    if (endIdx < 4) return;

    g.save();
    g.globalAlpha *= alpha;
    g.strokeStyle = color;
    g.lineWidth = widthPx;
    g.lineCap = "round";
    g.lineJoin = "round";
    if (dashPattern) g.setLineDash(dashPattern);

    g.beginPath();
    let started = false;
    for (let i = 0; i <= endIdx; i += 3) {
      const iPrev = Math.max(0, i - 7);
      const iNext = Math.min(w.count - 1, i + 7);
      const tx = arr[iNext * 4] - arr[iPrev * 4];
      const ty = arr[iNext * 4 + 1] - arr[iPrev * 4 + 1];
      const tl = Math.hypot(tx, ty) || 1;
      const nx = -ty / tl;
      const ny = tx / tl;
      const off = arr[i * 4 + 2] * normOffset;
      const px = arr[i * 4] + nx * off;
      const py = arr[i * 4 + 1] + ny * off;
      if (!started) {
        g.moveTo(px, py);
        started = true;
      } else {
        g.lineTo(px, py);
      }
    }
    g.stroke();
    g.restore();
  }

  function renderInkBrushWord(g, w, p, prismGrad, masterAlpha) {
    if (p <= 0 || masterAlpha <= 0.005) return null;
    const state = wordStateAt(w, p);
    state.isActive = p > 0 && p < 0.999;

    g.save();
    g.globalAlpha = masterAlpha;
    // 1. Watercolor ink-bleed halo (彩墨晕染)
    drawBrushRibbon(g, w, state, 1.72, 0, 0, prismGrad, 0.11, null, 0);
    drawBrushRibbon(g, w, state, 1.30, 0, 0, prismGrad, 0.20, null, 0);
    // 2. Graphic ink shadow (墨骨立体)
    drawBrushRibbon(g, w, state, 1.07, 3.0, 5.5, "#050710", 0.65, null, 0);
    // 3. Dark calligraphic outer rim UNDER fill (zero internal hairpin crease lines!)
    drawBrushRibbon(g, w, state, 1.11, 0, 0, "#0e1324", 0.78, null, 0);
    // 4. Main bold colorful ink body
    drawBrushRibbon(g, w, state, 1.0, 0, 0, prismGrad, 1.0, null, 0);
    // 5. Dry-brush 飞白 texture & wet-ink bristle sheen
    drawBristleStrands(g, w, state, 0.16, 1.8, "rgba(10, 14, 28, 0.24)", 1.0, [18, 10, 6, 14]);
    drawBristleStrands(g, w, state, -0.36, 2.0, "rgba(255, 255, 255, 0.48)", 1.0, null);
    drawBristleStrands(g, w, state, 0.38, 1.0, "rgba(255, 255, 255, 0.22)", 1.0, [14, 18]);
    g.restore();

    return state;
  }

  // ---------------- Deterministic Ink Splatters & Particle Systems ----------------

  // 1. Calligraphic Ink Splatter Droplets (飞墨墨点) popped off turns
  const INK_DROPS = [];
  for (let wi = 0; wi < WORDS.length; wi++) {
    const w = WORDS[wi];
    const dropCount = 24;
    for (let k = 0; k < dropCount; k++) {
      const frac = 0.04 + (k / dropCount) * 0.92;
      const st = wordStateAt(w, frac);
      const seed = wi * 73 + k * 11 + 5;
      const h1 = hash01(seed * 1.17);
      const h2 = hash01(seed * 2.53);
      const h3 = hash01(seed * 3.91);
      const dist = 12 + h1 * 34;
      const ang = st.angle + (h2 - 0.5) * 2.4;
      const dx = Math.cos(ang) * dist;
      const dy = Math.sin(ang) * dist + (h3 - 0.3) * 14;
      INK_DROPS.push({
        emitT: w.begin + frac * w.dur,
        x0: st.tipX,
        y0: st.tipY,
        x1: st.tipX + dx,
        y1: st.tipY + dy,
        r: 1.6 + h3 * 4.4,
        col: sampleSpectrumColor(st.tipX + dx),
      });
    }
  }

  // 2. Ambient + Brush-Wind Colorful Stream Particles (active 0.2s .. 9.6s)
  const WIND_STREAM = [];
  for (let i = 0; i < 150; i++) {
    const h1 = hash01(i * 1.7 + 3);
    const h2 = hash01(i * 3.3 + 9);
    const h3 = hash01(i * 5.1 + 17);
    const h4 = hash01(i * 7.7 + 23);
    WIND_STREAM.push({
      x0: h1 * STAGE_W,
      y0: h2 * STAGE_H,
      vx: 28 + h3 * 65,
      vy: -10 + (h4 - 0.5) * 26,
      amp: 12 + h2 * 24,
      freq: 0.8 + h3 * 1.4,
      phase: h4 * Math.PI * 2,
      size: 2.0 + h1 * 5.0,
      streak: h3 > 0.58,
      alpha: 0.14 + h4 * 0.28,
      col: sampleSpectrumColor(180 + h1 * 1560),
    });
  }

  // 3. Brush-Tip Whipping Sparks (76 sparks flung off moving nib)
  const BRUSH_SPARKS = [];
  for (let wi = 0; wi < WORDS.length; wi++) {
    const w = WORDS[wi];
    const count = 38;
    for (let k = 0; k < count; k++) {
      const frac = 0.02 + (k / count) * 0.96;
      const st = wordStateAt(w, frac);
      const seed = wi * 131 + k + 19;
      const h1 = hash01(seed * 1.41);
      const h2 = hash01(seed * 2.83);
      const h3 = hash01(seed * 4.19);
      const h4 = hash01(seed * 6.07);
      BRUSH_SPARKS.push({
        emitT: w.begin + frac * w.dur,
        x: st.tipX + (h1 - 0.5) * 14,
        y: st.tipY + (h2 - 0.5) * 14,
        life: 0.8 + h3 * 0.55,
        vx: 22 + h1 * 58,
        vy: -24 - h2 * 44,
        size: 2.2 + h4 * 4.2,
        star: h3 > 0.65,
        rot: h4 * Math.PI,
        col: sampleSpectrumColor(st.tipX),
      });
    }
  }

  // 4. Letter-Shatter Rainbow Particles (260 sampled along welcome Onepage!)
  const LETTER_PARTICLES = [];
  for (let wi = 0; wi < WORDS.length; wi++) {
    const w = WORDS[wi];
    const count = 130;
    for (let k = 0; k < count; k++) {
      const frac = k / (count - 1);
      const st = wordStateAt(w, frac);
      const seed = wi * 313 + k + 7;
      const h1 = hash01(seed * 1.37);
      const h2 = hash01(seed * 2.91);
      const h3 = hash01(seed * 4.73);
      const h4 = hash01(seed * 6.13);
      LETTER_PARTICLES.push({
        x: st.tipX + (h1 - 0.5) * st.tipR * 1.3,
        y: st.tipY + (h2 - 0.5) * st.tipR * 1.3,
        size: 3.2 + h3 * 7.5,
        gustVx: 110 + h1 * 210,
        gustVy: (h2 - 0.52) * 280,
        swirlAng: h4 * Math.PI * 2,
        swirlRad: 220 + h3 * 520,
        streak: h4 > 0.45,
        col: sampleSpectrumColor(st.tipX),
      });
    }
  }

  // 5. FULL-SCREEN STORM PARTICLES (440 rainbow orbs, sparks, & sweeping wind ribbons covering 1920x1080!)
  const STORM_PARTICLES = [];
  for (let i = 0; i < 440; i++) {
    const h1 = hash01(i * 1.29 + 11);
    const h2 = hash01(i * 2.47 + 23);
    const h3 = hash01(i * 3.83 + 37);
    const h4 = hash01(i * 5.21 + 53);
    const h5 = hash01(i * 6.91 + 71);
    STORM_PARTICLES.push({
      startX: -480 + h1 * (STAGE_W + 480),
      startY: -80 + h2 * (STAGE_H + 160),
      speed: 0.65 + h3 * 0.65,
      size: 2.8 + h4 * 10.5,
      ribbonLen: 28 + h5 * 98,
      isRibbon: h3 > 0.40,
      isStar: h3 <= 0.16,
      orbitRad: 160 + h2 * 820,
      orbitAng: h1 * Math.PI * 2,
      vertWave: (h4 - 0.5) * 280,
      delay: h5 * 0.18,
      col: sampleSpectrumColor(180 + h4 * 1560),
    });
  }

  // 6. Radial Warp-Speed Particles during Logo Zoom-Through (120 colorful streaks)
  const WARP_PARTICLES = [];
  for (let i = 0; i < 120; i++) {
    const h1 = hash01(i * 2.13 + 5);
    const h2 = hash01(i * 4.31 + 17);
    const h3 = hash01(i * 6.77 + 29);
    WARP_PARTICLES.push({
      angle: h1 * Math.PI * 2,
      delay: h2 * 0.45,
      speed: 0.75 + h3 * 0.65,
      size: 2.4 + h3 * 5.2,
      col: sampleSpectrumColor(180 + h1 * 1560),
    });
  }

  function drawGlowSprite(g, x, y, radius, col, alpha) {
    if (alpha <= 0.01 || radius <= 0.3) return;
    const sp = GLOW_SPRITES[col.spriteIdx];
    const sz = radius * 3.4;
    g.globalAlpha = clamp(alpha, 0, 1);
    g.drawImage(sp, x - sz * 0.5, y - sz * 0.5, sz, sz);
  }

  function drawFourPointStar(g, x, y, size, rot, col, alpha) {
    if (alpha <= 0.01) return;
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.globalAlpha = clamp(alpha, 0, 1);
    g.fillStyle = col.css;
    const s2 = size * 2.1;
    const s1 = size * 0.45;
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
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.arc(0, 0, size * 0.55, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  function renderPenTip(g, x, y, alpha, scale, angleRad, tipColor, t) {
    if (alpha <= 0.005) return;
    const breath = 1 + 0.06 * Math.sin(t * 7.5);
    g.save();
    g.translate(x, y);
    g.scale(scale * breath, scale * breath);
    g.globalAlpha = alpha;

    const outer = g.createRadialGradient(0, 0, 0, 0, 0, 80);
    outer.addColorStop(0, tipColor.rgba(0.68));
    outer.addColorStop(0.38, tipColor.rgba(0.28));
    outer.addColorStop(1, tipColor.rgba(0));
    g.fillStyle = outer;
    g.beginPath();
    g.arc(0, 0, 80, 0, Math.PI * 2);
    g.fill();

    const core = g.createRadialGradient(0, 0, 0, 0, 0, 32);
    core.addColorStop(0, "rgba(255, 255, 255, 0.98)");
    core.addColorStop(0.35, tipColor.rgba(0.8));
    core.addColorStop(1, tipColor.rgba(0));
    g.fillStyle = core;
    g.beginPath();
    g.arc(0, 0, 32, 0, Math.PI * 2);
    g.fill();

    g.rotate(angleRad);
    const rw = 13.5;
    const rh = 7.2;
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

    const appear = smoothstep((t - 0.2) / 0.6);
    if (appear <= 0.001) return;

    const m = easeInOutCubic((t - 1.5) / (DRAW_START - 1.5));
    const cx = lerp(cx0, startX, m);
    const cy = lerp(cy0, startY, m);

    const breathe = 1 + 0.03 * Math.sin(clamp((t - 0.5) / 0.9, 0, 1) * Math.PI);
    const baseScale = lerp(0.84, 1.0, easeOutCubic((t - 0.2) / 0.65)) * breathe;

    g.save();
    g.translate(cx, cy);
    g.scale(baseScale, baseScale);
    g.globalAlpha = appear;

    const petalBloom = easeOutCubic(clamp((t - 0.2) / 0.95, 0, 1));
    const petalFold = smoothstep(clamp((t - 1.25) / 0.55, 0, 1));
    const petalScale = lerp(0.2, 1.0, petalBloom) * lerp(1.0, 0.08, petalFold);
    const petalAlpha = appear * (1 - petalFold);
    if (petalAlpha > 0.01) {
      const palette = ["#ff5a36", "#ffbe2e", "#28e080", "#00d4ff", "#4b7bff", "#a259ff"];
      g.save();
      g.globalAlpha = petalAlpha * 0.66;
      g.scale(petalScale, petalScale);
      g.rotate(t * 0.18);
      for (let k = 0; k < 12; k++) {
        const angle = (k / 12) * Math.PI * 2;
        const col = palette[k % palette.length];
        const petalBreath = 0.94 + 0.08 * Math.sin(t * 3.4 - k * 0.52);
        g.save();
        g.rotate(angle);
        g.scale(petalBreath, petalBreath);
        g.strokeStyle = col;
        g.lineWidth = 1.85;
        g.beginPath();
        g.moveTo(0, 0);
        g.bezierCurveTo(40, -38, 94, -26, 126, 0);
        g.bezierCurveTo(94, 26, 40, 38, 0, 0);
        g.stroke();
        g.restore();
      }
      g.restore();
    }

    const haloR = lerp(150, 74, m);
    const haloAlpha = lerp(0.35, 0.95, m);
    const halo = g.createRadialGradient(0, 0, 0, 0, 0, haloR);
    halo.addColorStop(0, "rgba(255, 130, 80, " + 0.52 * haloAlpha + ")");
    halo.addColorStop(0.45, "rgba(139, 124, 255, " + 0.25 * haloAlpha + ")");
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
      g.rotate(-0.48 + t * 0.22);

      g.strokeStyle = "rgba(190, 210, 255, 0.8)";
      g.lineWidth = 3.2;
      g.beginPath();
      g.ellipse(0, 0, 44, 18, -0.52, 0, Math.PI * 2);
      g.stroke();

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

    const halfW = lerp(60, 13.5, m);
    const halfH = lerp(60, 7.2, m);
    const cornerR = Math.min(halfW, halfH);
    const rot = lerp(0, -0.62, m);

    g.save();
    g.rotate(rot);

    g.strokeStyle = "#32384c";
    g.lineWidth = lerp(13.5, 2.0, m);
    g.beginPath();
    g.roundRect(-halfW, -halfH, halfW * 2, halfH * 2, cornerR);
    g.stroke();

    const fillAlpha = smoothstep((m - 0.25) / 0.65);
    if (fillAlpha > 0.005) {
      g.save();
      g.globalAlpha = appear * fillAlpha;
      const capGrad = g.createLinearGradient(-halfW, -halfH, halfW, halfH);
      capGrad.addColorStop(0, "#ffffff");
      capGrad.addColorStop(0.45, "#eef3ff");
      capGrad.addColorStop(1, "#ff7e5a");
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

  function renderFullScreenStorm(g, t) {
    g.save();
    g.translate(stageOx, stageOy);
    g.scale(stageScale, stageScale);
    g.globalCompositeOperation = "lighter";

    // A. Ambient + Wind Stream Colorful Particles (0.2s .. 9.6s)
    if (t < STORM_BEGIN + 0.55) {
      const ambIn = smoothstep(t / 1.0);
      const ambOut = 1 - smoothstep(clamp((t - STORM_BEGIN) / 0.5, 0, 1));
      const ambA = ambIn * ambOut;
      if (ambA > 0.01) {
        for (const p of WIND_STREAM) {
          const x = ((p.x0 + p.vx * t) % (STAGE_W + 120)) - 60;
          const y = ((p.y0 + p.vy * t + Math.sin(t * p.freq + p.phase) * p.amp + STAGE_H * 2) % STAGE_H);
          const a = ambA * p.alpha;
          if (p.streak) {
            g.globalAlpha = a * 0.72;
            g.strokeStyle = p.col.css;
            g.lineWidth = p.size * 0.55;
            g.lineCap = "round";
            g.beginPath();
            g.moveTo(x - p.vx * 0.25, y - p.vy * 0.25);
            g.lineTo(x, y);
            g.stroke();
          }
          drawGlowSprite(g, x, y, p.size, p.col, a);
        }
      }
    }

    // B. Brush-Tip Whipping Sparks (during writing)
    if (t >= DRAW_START && t <= STORM_BEGIN + 0.9) {
      const spFade = 1 - smoothstep(clamp((t - STORM_BEGIN) / 0.65, 0, 1));
      if (spFade > 0.01) {
        for (const sp of BRUSH_SPARKS) {
          const age = (t - sp.emitT) / sp.life;
          if (age <= 0 || age >= 1) continue;
          const env = Math.sin(age * Math.PI) * spFade;
          const sx = sp.x + sp.vx * age;
          const sy = sp.y + sp.vy * age + Math.sin(age * 6 + sp.rot) * 6;
          const sz = sp.size * (1 - age * 0.4);
          if (sp.star) {
            drawFourPointStar(g, sx, sy, sz, sp.rot + age * 2, sp.col, env * 0.9);
          } else {
            drawGlowSprite(g, sx, sy, sz * 1.4, sp.col, env * 0.85);
          }
        }
      }
    }

    // C. FULL-SCREEN COLORFUL PARTICLE STORM CLIMAX (9.15s .. 11.00s)
    if (t >= STORM_BEGIN && t <= STORM_END + 0.15) {
      const stP = clamp((t - STORM_BEGIN) / (STORM_END - STORM_BEGIN), 0, 1);
      const frontX = lerp(-150, STAGE_W + 180, smoothstep(clamp(stP / 0.58, 0, 1)));
      const cx = STAGE_W * 0.5;
      const cy = STAGE_H * 0.49;

      // 1. 4 sweeping translucent colorful wind-gust arcs tearing across the whole 1920x1080 screen
      const gustAlpha = Math.sin(clamp(stP / 0.88, 0, 1) * Math.PI);
      if (gustAlpha > 0.01) {
        const gustGrads = [
          ["#ff5a36", "#ffbe2e", "#28e080"],
          ["#00d4ff", "#4b7bff", "#a259ff"],
          ["#28e080", "#00d4ff", "#ff4fa3"],
          ["#ffbe2e", "#ff4fa3", "#4b7bff"],
        ];
        for (let k = 0; k < 4; k++) {
          const gp = clamp((stP - k * 0.05) / 0.72, 0, 1);
          if (gp <= 0 || gp >= 1) continue;
          const gx = lerp(-400, STAGE_W + 400, easeInOutCubic(gp));
          const yOff = (k - 1.5) * 230;
          const gg = g.createLinearGradient(gx - 500, 0, gx + 500, STAGE_H);
          gg.addColorStop(0, "rgba(255,255,255,0)");
          gg.addColorStop(0.25, gustGrads[k][0]);
          gg.addColorStop(0.5, gustGrads[k][1]);
          gg.addColorStop(0.75, gustGrads[k][2]);
          gg.addColorStop(1, "rgba(255,255,255,0)");
          g.globalAlpha = gustAlpha * Math.sin(gp * Math.PI) * 0.16;
          g.strokeStyle = gg;
          g.lineWidth = 22 + k * 7;
          g.lineCap = "round";
          g.beginPath();
          g.moveTo(gx - 1350, STAGE_H * 0.88 + yOff * 0.45);
          g.bezierCurveTo(
            gx - 380, STAGE_H * 0.22 + yOff,
            gx + 380, STAGE_H * 0.76 - yOff * 0.6,
            gx + 1350, STAGE_H * 0.12 - yOff * 0.4,
          );
          g.stroke();
        }
      }

      // 2. 260 Letter-Shatter Rainbow Particles erupting as storm front hits welcome Onepage
      for (const lp of LETTER_PARTICLES) {
        if (frontX < lp.x - 40) continue;
        const hitAge = clamp((frontX - (lp.x - 40)) / 950, 0, 1);
        const burstP = smoothstep(clamp(hitAge / 0.48, 0, 1));
        const vortexP = smoothstep(clamp((stP - 0.28) / 0.58, 0, 1));

        // Erupt outward in sweeping gale, then spiral symmetrically into center logo
        const bx = lp.x + lp.gustVx * burstP;
        const by = lp.y + lp.gustVy * burstP + Math.sin(burstP * 5 + lp.swirlAng) * 65;
        const ang = lp.swirlAng + vortexP * 4.8;
        const rad = lp.swirlRad * (1 - vortexP);
        const vx = cx + Math.cos(ang) * rad;
        const vy = cy + Math.sin(ang) * rad * 0.68;

        const px = lerp(bx, vx, vortexP);
        const py = lerp(by, vy, vortexP);
        const outFade = 1 - smoothstep(clamp((stP - 0.72) / 0.24, 0, 1));
        const a = Math.sin(clamp(hitAge, 0.05, 0.95) * Math.PI) * outFade;

        if (lp.streak && a > 0.05) {
          g.globalAlpha = a * 0.75;
          g.strokeStyle = lp.col.css;
          g.lineWidth = lp.size * 0.45;
          g.lineCap = "round";
          g.beginPath();
          g.moveTo(px - lerp(42, 12, vortexP), py - lerp(-12, 16, vortexP));
          g.lineTo(px, py);
          g.stroke();
        }
        drawGlowSprite(g, px, py, lp.size * (1 - vortexP * 0.45), lp.col, a * 0.95);
      }

      // 3. 440 Full-Screen Storm Particles & Elongated Colorful Wind Ribbons across ENTIRE 1920x1080!
      for (const sp of STORM_PARTICLES) {
        const p = clamp((stP - sp.delay) / (1 - sp.delay), 0, 1);
        if (p <= 0 || p >= 1) continue;
        const outFade = 1 - smoothstep(clamp((p - 0.76) / 0.24, 0, 1));
        const env = Math.sin(clamp(p / 0.85, 0, 1) * Math.PI) * outFade;
        const sweepP = easeInOutCubic(clamp(p / 0.58, 0, 1));
        const convP = smoothstep(clamp((p - 0.28) / 0.68, 0, 1));

        // Sweeping path kept across full viewport, smoothly pulled into centered spiral vortex
        const sx = lerp(sp.startX, sp.startX + 920 * sp.speed, sweepP);
        const sy = sp.startY + Math.sin(sweepP * Math.PI * 2 + sp.orbitAng) * sp.vertWave - sweepP * 110;

        // Grand screen-wide vortex converging symmetrically into center Antigravity logo
        const vAng = sp.orbitAng + p * 5.6;
        const vRad = sp.orbitRad * (1 - convP * 0.96);
        const vx = cx + Math.cos(vAng) * vRad;
        const vy = cy + Math.sin(vAng) * vRad * 0.66;

        const px = lerp(sx, vx, convP);
        const py = lerp(sy, vy, convP);

        const dirAng = convP > 0.22 ? vAng + Math.PI * 0.5 : Math.atan2(sp.vertWave * 0.002 - 0.12, 1);

        if (sp.isRibbon) {
          const rLen = sp.ribbonLen * (0.5 + 0.7 * env) * (1 - convP * 0.5);
          const dx = Math.cos(dirAng) * rLen;
          const dy = Math.sin(dirAng) * rLen;
          g.globalAlpha = env * 0.78;
          g.strokeStyle = sp.col.css;
          g.lineWidth = sp.size * 0.42;
          g.lineCap = "round";
          g.beginPath();
          g.moveTo(px - dx, py - dy);
          g.lineTo(px, py);
          g.stroke();
          drawGlowSprite(g, px, py, sp.size * 0.75, sp.col, env * 0.85);
        } else if (sp.isStar) {
          drawFourPointStar(g, px, py, sp.size * 0.75, dirAng, sp.col, env * 0.92);
        } else {
          drawGlowSprite(g, px, py, sp.size, sp.col, env * 0.9);
        }
      }
    }

    // D. Warp-Speed Radial Colorful Particles during Logo Zoom-Through (11.20s .. 12.60s)
    if (t >= LOGO_ZOOM_BEGIN && t <= LOGO_ZOOM_END) {
      const zp = clamp((t - LOGO_ZOOM_BEGIN) / (LOGO_ZOOM_END - LOGO_ZOOM_BEGIN), 0, 1);
      const cx = STAGE_W * 0.5;
      const cy = STAGE_H * 0.49;
      for (const wp of WARP_PARTICLES) {
        const lp = clamp((zp - wp.delay) / (1 - wp.delay), 0, 1);
        if (lp <= 0 || lp >= 1) continue;
        const r = 70 + Math.pow(lp, 1.8) * 1280 * wp.speed;
        const rPrev = Math.max(40, r - (35 + lp * 140));
        const x1 = cx + Math.cos(wp.angle) * rPrev;
        const y1 = cy + Math.sin(wp.angle) * rPrev;
        const x2 = cx + Math.cos(wp.angle) * r;
        const y2 = cy + Math.sin(wp.angle) * r;
        const env = Math.sin(lp * Math.PI);
        g.globalAlpha = env * 0.72;
        g.strokeStyle = wp.col.css;
        g.lineWidth = wp.size * 0.55;
        g.lineCap = "round";
        g.beginPath();
        g.moveTo(x1, y1);
        g.lineTo(x2, y2);
        g.stroke();
        drawGlowSprite(g, x2, y2, wp.size * 0.85, wp.col, env * 0.85);
      }
    }

    g.restore();
  }

  function renderAntigravityFinale(g, t) {
    if (t < LOGO_IN_BEGIN || !logoReady) return;
    const cx = STAGE_W * 0.5;
    const cy = STAGE_H * 0.49;
    const logoSize = 210;

    const inP = clamp((t - LOGO_IN_BEGIN) / (LOGO_IN_END - LOGO_IN_BEGIN), 0, 1);
    const zp = clamp((t - LOGO_ZOOM_BEGIN) / (LOGO_ZOOM_END - LOGO_ZOOM_BEGIN), 0, 1);
    const zoomScale = 1.0 + 5.2 * Math.pow(zp, 2.35);
    const fadeInAlpha = smoothstep(inP);
    const zoomOutAlpha = 1.0 - smoothstep(clamp((zp - 0.16) / 0.84, 0, 1));
    const alpha = fadeInAlpha * zoomOutAlpha;
    const scale = lerp(0.72, 1.0, easeOutCubic(inP)) * zoomScale;

    // Expanding luminous portal ripple rings during zoom-through
    if (t >= 11.15 && t <= 12.45) {
      const rings = [
        { b: 11.15, d: 1.1, col: "rgba(75, 134, 255, 0.48)" },
        { b: 11.35, d: 1.05, col: "rgba(162, 89, 255, 0.38)" },
      ];
      for (const rg of rings) {
        const rp = clamp((t - rg.b) / rg.d, 0, 1);
        if (rp > 0 && rp < 1) {
          const rScale = lerp(0.85, 3.8, easeOutCubic(rp));
          const rAlpha = (1 - smoothstep(rp)) * smoothstep(clamp(rp / 0.16, 0, 1));
          g.save();
          g.translate(stageOx + cx * stageScale, stageOy + cy * stageScale);
          g.scale(stageScale * rScale, stageScale * rScale);
          g.globalAlpha = rAlpha;
          g.strokeStyle = rg.col;
          g.lineWidth = 2.4;
          g.beginPath();
          g.arc(0, 4, 112, 0, Math.PI * 2);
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

    const pulse = 1 + 0.05 * Math.sin(clamp((t - LOGO_IN_END) / 0.9, 0, 1) * Math.PI);
    const haloOuter = g.createRadialGradient(0, 8, 12, 0, 8, 250 * pulse);
    haloOuter.addColorStop(0, "rgba(116, 146, 255, 0.38)");
    haloOuter.addColorStop(0.45, "rgba(162, 89, 255, 0.20)");
    haloOuter.addColorStop(1, "rgba(139, 124, 255, 0)");
    g.fillStyle = haloOuter;
    g.beginPath();
    g.arc(0, 8, 250 * pulse, 0, Math.PI * 2);
    g.fill();

    g.save();
    g.shadowBlur = 32;
    g.shadowColor = "rgba(40, 90, 230, 0.44)";
    g.drawImage(logoImg, -logoSize / 2, -logoSize / 2, logoSize, logoSize);
    g.restore();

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
      sg.addColorStop(0.5, "rgba(255,255,255,0.74)");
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
    g.fillStyle = "#070912";
    g.fillRect(0, 0, viewW, viewH);

    const cx = viewW * (0.5 + panNormX * 0.07);
    const cy = viewH * 0.49;
    const rad = Math.max(viewW, viewH) * 0.64;
    const bgGrad = g.createRadialGradient(cx, cy, 0, cx, cy, rad);
    bgGrad.addColorStop(0, "rgba(28, 38, 78, 0.88)");
    bgGrad.addColorStop(0.38, "rgba(15, 21, 44, 0.52)");
    bgGrad.addColorStop(1, "rgba(7, 9, 16, 0)");
    g.fillStyle = bgGrad;
    g.fillRect(0, 0, viewW, viewH);

    // Subtle ink-paper warm/indigo radial atmosphere
    const aura = g.createRadialGradient(cx, cy, 0, cx, cy, rad * 0.58);
    aura.addColorStop(0, "rgba(139, 124, 255, 0.14)");
    aura.addColorStop(0.55, "rgba(98, 84, 216, 0.05)");
    aura.addColorStop(1, "rgba(7, 9, 16, 0)");
    g.fillStyle = aura;
    g.fillRect(0, 0, viewW, viewH);

    const gridStep = Math.round(44 * Math.max(0.75, stageScale));
    const gx0 = Math.floor(cx % gridStep);
    const gy0 = Math.floor(cy % gridStep);
    g.strokeStyle = "rgba(255, 255, 255, 0.028)";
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

    const vig = g.createRadialGradient(cx, cy, rad * 0.18, cx, cy, rad * 0.94);
    vig.addColorStop(0, "rgba(7, 9, 16, 0)");
    vig.addColorStop(0.65, "rgba(5, 7, 13, 0.45)");
    vig.addColorStop(1, "rgba(0, 0, 0, 0.95)");
    g.fillStyle = vig;
    g.fillRect(0, 0, viewW, viewH);

    g.restore();
  }

  function renderFrame(t) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let panNormX = 0;
    for (let i = 0; i < WORDS.length; i++) {
      const w = WORDS[i];
      if (t >= w.begin && t <= w.end + 0.15) {
        const st = wordStateAt(w, clamp((t - w.begin) / w.dur, 0, 1));
        panNormX = clamp((st.tipX - STAGE_W * 0.5) / (STAGE_W * 0.5), -1, 1);
      }
    }
    if (t > WORDS[WORDS.length - 1].end) {
      const settle = clamp((t - WORDS[WORDS.length - 1].end) / 0.8, 0, 1);
      panNormX = lerp(0.55, 0, smoothstep(settle));
    }

    renderBackdrop(ctx, t, panNormX);

    const w0x = WORDS[0].packed[0];
    const w0y = WORDS[0].packed[1];
    const morphPan = smoothstep((t - 1.5) / 0.7);
    const zoomOut = easeOutQuint(clamp((t - 2.15) / 1.35, 0, 1));
    const camZoom = lerp(1.0 + 0.18 * morphPan, 1.0, zoomOut);
    const targetFocusX = lerp(STAGE_W * 0.5, w0x * 0.38 + STAGE_W * 0.5 * 0.62, morphPan);
    const targetFocusY = lerp(STAGE_H * 0.5, w0y, morphPan);
    const camFocusX = lerp(targetFocusX, STAGE_W * 0.5, zoomOut);
    const camFocusY = lerp(targetFocusY, STAGE_H * 0.5, zoomOut);

    // 1. Opening Emblem + Morphing Capsule
    if (t < DRAW_START + 0.02) {
      ctx.save();
      ctx.translate(stageOx + STAGE_W * 0.5 * stageScale, stageOy + STAGE_H * 0.5 * stageScale);
      ctx.scale(camZoom, camZoom);
      ctx.translate(-camFocusX * stageScale, -camFocusY * stageScale);
      ctx.scale(stageScale, stageScale);
      renderOpeningEmblem(ctx, t, w0x, w0y);
      ctx.restore();
    }

    // 2. Bold Colorful Ink-Wash Calligraphy + Splatter Droplets + Sheen (rendered to wordLayerCanvas so storm front dissolves it cleanly left-to-right!)
    const stormFrontP = clamp((t - STORM_BEGIN) / ((STORM_END - STORM_BEGIN) * 0.58), 0, 1);
    if (t >= DRAW_START && stormFrontP < 0.995) {
      wordLayerCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      wordLayerCtx.clearRect(0, 0, viewW, viewH);

      wordLayerCtx.save();
      wordLayerCtx.translate(stageOx + STAGE_W * 0.5 * stageScale, stageOy + STAGE_H * 0.5 * stageScale);
      wordLayerCtx.scale(camZoom, camZoom);
      wordLayerCtx.translate(-camFocusX * stageScale, -camFocusY * stageScale);
      wordLayerCtx.scale(stageScale, stageScale);

      const prismGrad = wordLayerCtx.createLinearGradient(180, 0, 1740, 0);
      for (const [stop, rgb] of SPECTRUM_STOPS) {
        prismGrad.addColorStop(stop, "rgb(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ")");
      }

      let activeTip = null;
      for (let i = 0; i < WORDS.length; i++) {
        const w = WORDS[i];
        if (t >= w.begin) {
          const p = clamp((t - w.begin) / w.dur, 0, 1);
          const st = renderInkBrushWord(wordLayerCtx, w, p, prismGrad, 1.0);
          if (st && t <= w.end + 0.25) {
            let tipAlpha = 1;
            let tipScale = 1;
            if (i > 0 && t < w.begin + 0.1) tipAlpha = smoothstep((t - w.begin) / 0.1);
            if (t > w.end - 0.1) {
              const outDur = i === WORDS.length - 1 ? 0.28 : 0.16;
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

      // Render graphic ink splatter droplets popping off brush turns
      for (const dr of INK_DROPS) {
        if (t < dr.emitT) continue;
        const pop = easeOutCubic(clamp((t - dr.emitT) / 0.22, 0, 1));
        const dx = lerp(dr.x0, dr.x1, pop);
        const dy = lerp(dr.y0, dr.y1, pop);
        wordLayerCtx.save();
        wordLayerCtx.globalAlpha = 0.88 * pop;
        wordLayerCtx.fillStyle = dr.col.css;
        wordLayerCtx.beginPath();
        wordLayerCtx.arc(dx, dy, dr.r * pop, 0, Math.PI * 2);
        wordLayerCtx.fill();
        wordLayerCtx.restore();
      }
      wordLayerCtx.restore();

      // Masked wet-ink sheen sweep across "welcome Onepage" (source-in!)
      if (t >= SWEEP_BEGIN && t <= SWEEP_BEGIN + SWEEP_DUR) {
        const sp = clamp((t - SWEEP_BEGIN) / SWEEP_DUR, 0, 1);
        sheenCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        sheenCtx.clearRect(0, 0, viewW, viewH);
        sheenCtx.save();
        sheenCtx.translate(stageOx, stageOy);
        sheenCtx.scale(stageScale, stageScale);
        for (const w of WORDS) {
          const st = wordStateAt(w, 1);
          drawBrushRibbon(sheenCtx, w, st, 1.0, 0, 0, "#ffffff", 1, null, 0);
        }
        sheenCtx.globalCompositeOperation = "source-in";
        const sx = lerp(180, STAGE_W - 180, easeInOutCubic(sp));
        const sg = sheenCtx.createLinearGradient(sx - 180, STAGE_H * 0.4, sx + 180, STAGE_H * 0.6);
        sg.addColorStop(0, "rgba(255,255,255,0)");
        sg.addColorStop(0.35, "rgba(255,255,255,0.45)");
        sg.addColorStop(0.5, "rgba(255,255,255,0.92)");
        sg.addColorStop(0.65, "rgba(255,255,255,0.45)");
        sg.addColorStop(1, "rgba(255,255,255,0)");
        sheenCtx.fillStyle = sg;
        sheenCtx.fillRect(0, 0, STAGE_W, STAGE_H);
        sheenCtx.restore();

        wordLayerCtx.save();
        wordLayerCtx.setTransform(1, 0, 0, 1, 0, 0);
        wordLayerCtx.drawImage(sheenCanvas, 0, 0);
        wordLayerCtx.restore();
      }

      // As the particle storm sweeps left-to-right across the screen, dissolve words behind frontX!
      if (t >= STORM_BEGIN) {
        const frontX = lerp(-150, STAGE_W + 180, smoothstep(stormFrontP));
        const fxPx = stageOx + frontX * stageScale;
        const fadeW = 240 * stageScale;
        wordLayerCtx.save();
        wordLayerCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        wordLayerCtx.globalCompositeOperation = "destination-out";
        const dg = wordLayerCtx.createLinearGradient(fxPx - fadeW, 0, fxPx + 40 * stageScale, 0);
        dg.addColorStop(0, "rgba(0,0,0,1)");
        dg.addColorStop(1, "rgba(0,0,0,0)");
        wordLayerCtx.fillStyle = dg;
        wordLayerCtx.fillRect(0, 0, viewW, viewH);
        wordLayerCtx.restore();
      }

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(wordLayerCanvas, 0, 0);
      ctx.restore();

      if (activeTip) {
        ctx.save();
        ctx.translate(stageOx + STAGE_W * 0.5 * stageScale, stageOy + STAGE_H * 0.5 * stageScale);
        ctx.scale(camZoom, camZoom);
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

    // 3. Full-Screen Colorful Particle Storm + Ambient/Brush Stream + Warp Burst
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderFullScreenStorm(ctx, t);

    // 4. Ending: Official Antigravity Logo Fade-In -> Zoom-Through-to-Vanish
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderAntigravityFinale(ctx, t);

    // 5. Final obsidian fade to workbench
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
console.log(`  storm    begin=${STORM_BEGIN.toFixed(2)}s..${STORM_END.toFixed(2)}s`);
console.log(`  logo     in=${LOGO_IN_BEGIN.toFixed(2)}s..${LOGO_IN_END.toFixed(2)}s  zoom=${LOGO_ZOOM_BEGIN.toFixed(2)}s..${LOGO_ZOOM_END.toFixed(2)}s`);
console.log(`  fade     begin=${FADE_BEGIN.toFixed(2)}s  total=${TOTAL_DUR.toFixed(2)}s`);
