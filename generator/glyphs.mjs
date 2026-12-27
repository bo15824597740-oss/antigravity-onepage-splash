/**
 * Hand-crafted skeletal B-spline glyph definitions for:
 *   "welcome Onepage Hello"
 *
 * Coordinate space per glyph (upright units before cursive slant):
 *   y =  0.00 : baseline
 *   y =  1.00 : x-height
 *   y =  2.05 : ascender / capital height
 *   y = -0.82 : descender depth (p, g)
 *
 * Counter-clockwise bowls (c, o, a, g) approach along the top-left rim so the
 * entry stroke never cuts diagonally across the open counter.
 */

export const SLANT = 0.19; // ~10.8 deg italic slant: x' = x + y * SLANT

function placePoints(pts, ox) {
  return pts.map(([x, y]) => [x + ox, y]);
}

export function buildSentenceGlyphs() {
  // ---- WORD 1: welcome ----
  let x = 0;
  const welcomePts = [];

  // w (starts mid-left, crisp peak, valley, mid peak, valley, high o-style exit)
  welcomePts.push(
    ...placePoints(
      [
        [0.0, 0.42],
        [0.14, 0.88],
        [0.24, 1.03],
        [0.24, 1.03],
        [0.22, 0.46],
        [0.32, 0.02],
        [0.5, 0.0],
        [0.66, 0.34],
        [0.72, 0.88],
        [0.74, 1.01],
        [0.74, 1.01],
        [0.72, 0.54],
        [0.76, 0.06],
        [0.95, 0.0],
        [1.14, 0.3],
        [1.23, 0.86],
        [1.26, 1.01],
        [1.22, 1.01],
        [1.17, 0.78],
        [1.28, 0.68],
        [1.42, 0.73],
      ],
      x,
    ),
  );
  x += 1.42;

  // e (high entry from w)
  welcomePts.push(
    ...placePoints(
      [
        [0.1, 0.58],
        [0.28, 0.5],
        [0.48, 0.78],
        [0.46, 1.01],
        [0.2, 0.96],
        [0.06, 0.48],
        [0.18, 0.03],
        [0.48, 0.0],
        [0.76, 0.18],
      ],
      x,
    ),
  );
  x += 0.76;

  // l (tall ascender loop)
  welcomePts.push(
    ...placePoints(
      [
        [0.22, 0.56],
        [0.44, 1.38],
        [0.52, 1.98],
        [0.4, 2.08],
        [0.23, 1.93],
        [0.13, 1.2],
        [0.12, 0.4],
        [0.18, 0.03],
        [0.44, 0.0],
        [0.72, 0.18],
      ],
      x,
    ),
  );
  x += 0.72;

  // c (approach hugs upper-left rim -> top-right hook -> wide open mouth on right)
  welcomePts.push(
    ...placePoints(
      [
        [0.12, 0.6],
        [0.34, 0.96],
        [0.62, 0.94],
        [0.62, 0.94],
        [0.38, 1.03],
        [0.12, 0.78],
        [0.07, 0.32],
        [0.28, 0.0],
        [0.58, 0.03],
        [0.82, 0.2],
      ],
      x,
    ),
  );
  x += 0.82;

  // o (approach hugs top-left rim -> top-right -> clean open counter -> high exit)
  welcomePts.push(
    ...placePoints(
      [
        [0.14, 0.62],
        [0.38, 0.97],
        [0.64, 0.92],
        [0.64, 0.92],
        [0.38, 1.03],
        [0.11, 0.7],
        [0.09, 0.26],
        [0.33, 0.0],
        [0.64, 0.18],
        [0.71, 0.68],
        [0.66, 0.91],
        [0.66, 0.91],
        [0.66, 0.74],
        [0.88, 0.73],
      ],
      x,
    ),
  );
  x += 0.94;

  // m (high entry from o into 3 clearly spaced arches)
  welcomePts.push(
    ...placePoints(
      [
        [0.12, 0.84],
        [0.26, 1.0],
        [0.35, 0.74],
        [0.33, 0.26],
        [0.31, 0.02],
        [0.31, 0.02],
        [0.42, 0.58],
        [0.65, 1.0],
        [0.84, 0.82],
        [0.85, 0.28],
        [0.83, 0.02],
        [0.83, 0.02],
        [0.95, 0.58],
        [1.18, 1.0],
        [1.37, 0.8],
        [1.38, 0.28],
        [1.39, 0.03],
        [1.57, 0.02],
        [1.74, 0.18],
      ],
      x,
    ),
  );
  x += 1.74;

  // e (final e of welcome)
  welcomePts.push(
    ...placePoints(
      [
        [0.22, 0.44],
        [0.46, 0.84],
        [0.38, 1.02],
        [0.14, 0.94],
        [0.05, 0.46],
        [0.17, 0.03],
        [0.48, 0.0],
        [0.78, 0.2],
      ],
      x,
    ),
  );
  x += 0.78;
  const welcomeEndX = x;

  // Space between welcome and Onepage
  x += 0.72;
  const onepageStartX = x;
  const onepagePts = [];

  // O (tall cursive O: inner top curl tucked high and smooth into n)
  onepagePts.push(
    ...placePoints(
      [
        [0.92, 1.88],
        [0.58, 2.06],
        [0.15, 1.72],
        [0.03, 0.96],
        [0.16, 0.22],
        [0.58, -0.02],
        [1.04, 0.28],
        [1.22, 1.06],
        [1.12, 1.78],
        [0.88, 1.94],
        [0.8, 1.74],
        [0.98, 1.58],
        [1.3, 1.38],
        [1.42, 0.96],
      ],
      x,
    ),
  );
  x += 1.42;

  // n
  onepagePts.push(
    ...placePoints(
      [
        [0.14, 0.88],
        [0.26, 1.0],
        [0.32, 0.56],
        [0.29, 0.02],
        [0.29, 0.02],
        [0.42, 0.56],
        [0.64, 1.0],
        [0.82, 0.8],
        [0.83, 0.3],
        [0.84, 0.03],
        [1.02, 0.04],
        [1.18, 0.18],
      ],
      x,
    ),
  );
  x += 1.18;

  // e
  onepagePts.push(
    ...placePoints(
      [
        [0.22, 0.44],
        [0.46, 0.84],
        [0.38, 1.02],
        [0.14, 0.94],
        [0.05, 0.46],
        [0.17, 0.03],
        [0.47, 0.0],
        [0.74, 0.18],
      ],
      x,
    ),
  );
  x += 0.74;

  // p (clean straight stem to descender, round open bowl, smooth baseline exit without kink)
  onepagePts.push(
    ...placePoints(
      [
        [0.18, 0.62],
        [0.28, 1.04],
        [0.28, 1.04],
        [0.25, 0.25],
        [0.21, -0.76],
        [0.21, -0.76],
        [0.25, -0.05],
        [0.32, 0.64],
        [0.6, 1.03],
        [0.89, 0.82],
        [0.9, 0.32],
        [0.68, 0.02],
        [0.48, 0.03],
        [0.74, 0.02],
        [1.02, 0.18],
      ],
      x,
    ),
  );
  x += 1.02;

  // a (top-left approach -> open counter -> close top-right -> straight right stem down)
  onepagePts.push(
    ...placePoints(
      [
        [0.14, 0.62],
        [0.38, 0.97],
        [0.64, 0.93],
        [0.64, 0.93],
        [0.36, 1.03],
        [0.11, 0.68],
        [0.1, 0.24],
        [0.31, 0.0],
        [0.6, 0.2],
        [0.68, 0.68],
        [0.7, 0.95],
        [0.7, 0.95],
        [0.69, 0.34],
        [0.75, 0.02],
        [0.98, 0.18],
      ],
      x,
    ),
  );
  x += 0.98;

  // g (top-left approach -> open counter -> straight right stem down -> graceful descender loop)
  onepagePts.push(
    ...placePoints(
      [
        [0.14, 0.62],
        [0.38, 0.97],
        [0.64, 0.93],
        [0.64, 0.93],
        [0.36, 1.03],
        [0.11, 0.68],
        [0.1, 0.24],
        [0.31, 0.0],
        [0.6, 0.2],
        [0.68, 0.68],
        [0.7, 0.95],
        [0.7, 0.95],
        [0.67, 0.0],
        [0.61, -0.66],
        [0.42, -0.84],
        [0.16, -0.72],
        [0.18, -0.4],
        [0.48, -0.08],
        [0.82, 0.08],
        [1.02, 0.2],
      ],
      x,
    ),
  );
  x += 1.02;

  // e (final e of Onepage)
  onepagePts.push(
    ...placePoints(
      [
        [0.22, 0.44],
        [0.46, 0.84],
        [0.38, 1.02],
        [0.14, 0.94],
        [0.05, 0.46],
        [0.17, 0.03],
        [0.48, 0.0],
        [0.78, 0.2],
      ],
      x,
    ),
  );
  x += 0.78;
  const onepageEndX = x;

  // Space between Onepage and Hello
  x += 0.72;
  const helloStartX = x;
  const helloPts = [];

  // H (single-stroke calligraphic H: refined left turnaround + slender top-right loop)
  helloPts.push(
    ...placePoints(
      [
        [0.04, 1.86],
        [0.16, 2.04],
        [0.25, 1.98],
        [0.22, 1.05],
        [0.2, 0.06],
        [0.17, 0.02],
        [0.11, 0.48],
        [0.18, 0.96],
        [0.54, 0.98],
        [0.9, 1.06],
        [1.02, 1.66],
        [1.0, 2.06],
        [0.85, 2.0],
        [0.82, 1.15],
        [0.82, 0.22],
        [0.94, 0.01],
        [1.2, 0.18],
      ],
      x,
    ),
  );
  x += 1.2;

  // e
  helloPts.push(
    ...placePoints(
      [
        [0.22, 0.44],
        [0.46, 0.84],
        [0.38, 1.02],
        [0.14, 0.94],
        [0.05, 0.46],
        [0.17, 0.03],
        [0.47, 0.0],
        [0.72, 0.18],
      ],
      x,
    ),
  );
  x += 0.72;

  // l
  helloPts.push(
    ...placePoints(
      [
        [0.22, 0.56],
        [0.44, 1.38],
        [0.52, 1.98],
        [0.4, 2.08],
        [0.23, 1.93],
        [0.13, 1.2],
        [0.12, 0.4],
        [0.18, 0.03],
        [0.44, 0.0],
        [0.7, 0.18],
      ],
      x,
    ),
  );
  x += 0.7;

  // l
  helloPts.push(
    ...placePoints(
      [
        [0.22, 0.56],
        [0.44, 1.38],
        [0.52, 1.98],
        [0.4, 2.08],
        [0.23, 1.93],
        [0.13, 1.2],
        [0.12, 0.4],
        [0.18, 0.03],
        [0.44, 0.0],
        [0.7, 0.18],
      ],
      x,
    ),
  );
  x += 0.7;

  // o (open counter, top-left rim approach, classic Apple horizontal exit tail)
  helloPts.push(
    ...placePoints(
      [
        [0.14, 0.62],
        [0.38, 0.97],
        [0.64, 0.92],
        [0.64, 0.92],
        [0.38, 1.03],
        [0.11, 0.7],
        [0.09, 0.26],
        [0.33, 0.0],
        [0.64, 0.18],
        [0.71, 0.68],
        [0.66, 0.91],
        [0.66, 0.91],
        [0.66, 0.74],
        [0.98, 0.78],
      ],
      x,
    ),
  );
  x += 0.98;
  const helloEndX = x;

  return {
    totalGlyphWidth: x,
    words: [
      { id: "w1", text: "welcome", points: welcomePts, startX: 0, endX: welcomeEndX },
      { id: "w2", text: "Onepage", points: onepagePts, startX: onepageStartX, endX: onepageEndX },
      { id: "w3", text: "Hello", points: helloPts, startX: helloStartX, endX: helloEndX },
    ],
  };
}

// ---------------- Editorial Copperplate "Welcome Onepage" (~16.7 deg slant) ----------------

export const COPPERPLATE_SLANT = 0.30;

export function buildWelcomeOnepageCopperplate() {
  let x = 0;

  // Stroke 1: Detached Capital "W" with sweeping upper-left entrance arch (bead at start!)
  const wPts = placePoints(
    [
      [0.0, 1.32],
      [0.08, 1.88],
      [0.38, 2.08],
      [0.44, 1.98],
      [0.34, 1.36],
      [0.24, 0.45],
      [0.26, 0.04],
      [0.38, 0.0],
      [0.54, 0.35],
      [0.74, 1.05],
      [0.86, 1.50],
      [0.88, 1.52],
      [0.86, 0.92],
      [0.84, 0.30],
      [0.88, 0.02],
      [1.02, 0.0],
      [1.22, 0.42],
      [1.42, 1.28],
      [1.54, 2.02],
      [1.46, 2.12],
    ],
    x,
  );
  x += 1.58;

  // Stroke 2: "elcome" (continuous sleek copperplate lowercase)
  const elcomePts = [];

  // e
  elcomePts.push(
    ...placePoints(
      [
        [0.0, 0.24],
        [0.26, 0.56],
        [0.48, 0.88],
        [0.38, 1.03],
        [0.14, 0.94],
        [0.05, 0.46],
        [0.19, 0.02],
        [0.52, 0.0],
        [0.80, 0.20],
      ],
      x,
    ),
  );
  x += 0.80;

  // l (tall slender loop)
  elcomePts.push(
    ...placePoints(
      [
        [0.22, 0.58],
        [0.46, 1.44],
        [0.54, 2.04],
        [0.40, 2.16],
        [0.22, 1.98],
        [0.12, 1.18],
        [0.12, 0.36],
        [0.20, 0.02],
        [0.50, 0.0],
        [0.78, 0.20],
      ],
      x,
    ),
  );
  x += 0.78;

  // c
  elcomePts.push(
    ...placePoints(
      [
        [0.12, 0.62],
        [0.36, 0.98],
        [0.64, 0.94],
        [0.64, 0.94],
        [0.38, 1.03],
        [0.12, 0.76],
        [0.08, 0.30],
        [0.30, 0.0],
        [0.62, 0.04],
        [0.86, 0.22],
      ],
      x,
    ),
  );
  x += 0.86;

  // o (open counter, high smooth exit into m)
  elcomePts.push(
    ...placePoints(
      [
        [0.14, 0.62],
        [0.38, 0.98],
        [0.66, 0.92],
        [0.66, 0.92],
        [0.38, 1.03],
        [0.11, 0.70],
        [0.09, 0.24],
        [0.35, 0.0],
        [0.66, 0.18],
        [0.72, 0.68],
        [0.66, 0.91],
        [0.66, 0.91],
        [0.66, 0.74],
        [0.90, 0.74],
      ],
      x,
    ),
  );
  x += 0.96;

  // m
  elcomePts.push(
    ...placePoints(
      [
        [0.14, 0.86],
        [0.28, 1.01],
        [0.35, 0.72],
        [0.33, 0.24],
        [0.31, 0.02],
        [0.31, 0.02],
        [0.44, 0.58],
        [0.68, 1.01],
        [0.86, 0.80],
        [0.87, 0.26],
        [0.85, 0.02],
        [0.85, 0.02],
        [0.98, 0.58],
        [1.22, 1.01],
        [1.40, 0.80],
        [1.40, 0.26],
        [1.42, 0.03],
        [1.62, 0.03],
        [1.80, 0.20],
      ],
      x,
    ),
  );
  x += 1.80;

  // e (final e of Welcome with graceful upward hairline sweep)
  elcomePts.push(
    ...placePoints(
      [
        [0.22, 0.46],
        [0.48, 0.86],
        [0.38, 1.03],
        [0.14, 0.94],
        [0.05, 0.46],
        [0.18, 0.02],
        [0.52, 0.0],
        [0.78, 0.22],
        [0.96, 0.54],
      ],
      x,
    ),
  );
  x += 0.96;

  // Space between Welcome and Onepage
  x += 0.78;

  // Stroke 3: Detached Capital "O" with noble oval & inner upper flourish
  const oPts = placePoints(
    [
      [1.06, 1.98],
      [0.58, 2.14],
      [0.14, 1.76],
      [0.04, 1.02],
      [0.18, 0.24],
      [0.56, -0.02],
      [1.06, 0.30],
      [1.26, 1.12],
      [1.14, 1.84],
      [0.92, 1.98],
      [0.78, 1.66],
    ],
    x,
  );
  x += 1.24;

  // Stroke 4: "nepage" (continuous sleek copperplate lowercase)
  const nepagePts = [];

  // n
  nepagePts.push(
    ...placePoints(
      [
        [0.0, 0.24],
        [0.18, 0.78],
        [0.30, 1.01],
        [0.33, 0.54],
        [0.30, 0.02],
        [0.30, 0.02],
        [0.44, 0.58],
        [0.68, 1.01],
        [0.86, 0.80],
        [0.86, 0.28],
        [0.88, 0.03],
        [1.08, 0.04],
        [1.24, 0.20],
      ],
      x,
    ),
  );
  x += 1.24;

  // e
  nepagePts.push(
    ...placePoints(
      [
        [0.22, 0.46],
        [0.48, 0.86],
        [0.38, 1.03],
        [0.14, 0.94],
        [0.05, 0.46],
        [0.18, 0.02],
        [0.50, 0.0],
        [0.78, 0.20],
      ],
      x,
    ),
  );
  x += 0.78;

  // p (smooth descender -0.88 & open bowl)
  nepagePts.push(
    ...placePoints(
      [
        [0.20, 0.62],
        [0.30, 1.04],
        [0.30, 1.04],
        [0.26, 0.22],
        [0.20, -0.88],
        [0.20, -0.88],
        [0.26, -0.05],
        [0.34, 0.66],
        [0.62, 1.03],
        [0.92, 0.82],
        [0.92, 0.30],
        [0.68, 0.02],
        [0.50, 0.03],
        [0.76, 0.02],
        [1.06, 0.20],
      ],
      x,
    ),
  );
  x += 1.06;

  // a
  nepagePts.push(
    ...placePoints(
      [
        [0.14, 0.62],
        [0.38, 0.98],
        [0.66, 0.93],
        [0.66, 0.93],
        [0.38, 1.03],
        [0.11, 0.68],
        [0.10, 0.24],
        [0.32, 0.0],
        [0.62, 0.20],
        [0.70, 0.68],
        [0.72, 0.95],
        [0.72, 0.95],
        [0.71, 0.34],
        [0.77, 0.02],
        [1.00, 0.20],
      ],
      x,
    ),
  );
  x += 1.00;

  // g (smooth descender loop -0.88)
  nepagePts.push(
    ...placePoints(
      [
        [0.14, 0.62],
        [0.38, 0.98],
        [0.66, 0.93],
        [0.66, 0.93],
        [0.38, 1.03],
        [0.11, 0.68],
        [0.10, 0.24],
        [0.32, 0.0],
        [0.62, 0.20],
        [0.70, 0.68],
        [0.72, 0.95],
        [0.72, 0.95],
        [0.68, 0.0],
        [0.62, -0.72],
        [0.42, -0.88],
        [0.16, -0.74],
        [0.18, -0.40],
        [0.50, -0.08],
        [0.84, 0.08],
        [1.06, 0.20],
      ],
      x,
    ),
  );
  x += 1.06;

  // e (final e of Onepage with graceful upward hairline sweep)
  nepagePts.push(
    ...placePoints(
      [
        [0.22, 0.46],
        [0.48, 0.86],
        [0.38, 1.03],
        [0.14, 0.94],
        [0.05, 0.46],
        [0.18, 0.02],
        [0.52, 0.0],
        [0.78, 0.22],
        [0.96, 0.54],
      ],
      x,
    ),
  );
  x += 0.96;

  return {
    totalGlyphWidth: x,
    words: [
      { id: "s1", text: "W", points: wPts },
      { id: "s2", text: "elcome", points: elcomePts },
      { id: "s3", text: "O", points: oPts },
      { id: "s4", text: "nepage", points: nepagePts },
    ],
  };
}
