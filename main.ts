// news-image-20261126 v6 — "THE WORLD"
// Fresh build from DESIGN.md + v5 run log. Node 22 stdlib only, no network,
// deterministic: two runs write identical bytes.
// v6 fix vs v5: lead explosion restored to v4 size (outer radius ~88) while
// staying FULLY inside the scene frame (the v5 in-frame fix is kept); all v5
// improvements kept: ECB 12-star ring, readable quadcopter drones, gridded
// radar dish, 7x9 body font, big masthead, 200px lead scene, 2x2 cards,
// Africa strip, 3 briefs, roomy Sources.
import { writeFileSync, mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { createHash } from "node:crypto";

const W = 1024, H = 1024;

// ---- palette ----
const PAL: Array<[number, number, number]> = [
  [247, 243, 234], // 0 paper
  [20, 18, 16],    // 1 ink
  [179, 35, 27],   // 2 red accent
  [207, 221, 232], // 3 sky pale blue
  [232, 217, 184], // 4 sky warm
  [201, 177, 131], // 5 ground sand
  [138, 122, 92],  // 6 building tan
  [107, 93, 69],   // 7 building dark
  [232, 114, 42],  // 8 explosion orange
  [245, 184, 30],  // 9 explosion yellow
  [255, 233, 168], // 10 explosion core
  [154, 147, 138], // 11 smoke grey
  [125, 118, 109], // 12 smoke dark
  [217, 165, 33],  // 13 gold (ECB stars)
  [46, 125, 50],   // 14 flag green
  [255, 255, 255], // 15 white
  [31, 78, 121],   // 16 steel blue (dish)
  [90, 107, 122],  // 17 steel grey
  [240, 127, 19],  // 18 flame
  [140, 29, 22],   // 19 dark red
  [122, 31, 31],   // 20 virus dark red
  [198, 138, 63],  // 21 tent canvas
  [43, 43, 43],    // 22 drone body
  [68, 68, 68],    // 23 rotor grey
  [185, 196, 204], // 24 dish face
  [0, 0, 0],       // 25 black
];
const px = new Uint8Array(W * H); // palette indices, default 0 (paper)
function setPx(x: number, y: number, c: number): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  px[y * W + x] = c;
}
function fillRect(x: number, y: number, w: number, h: number, c: number): void {
  const x0 = Math.max(0, x), y0 = Math.max(0, y);
  const x1 = Math.min(W, x + w), y1 = Math.min(H, y + h);
  for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) px[yy * W + xx] = c;
}
function hline(x0: number, x1: number, y: number, c: number): void {
  if (y < 0 || y >= H) return;
  const a = Math.max(0, Math.min(x0, x1)), b = Math.min(W - 1, Math.max(x0, x1));
  for (let x = a; x <= b; x++) px[y * W + x] = c;
}
function vline(x: number, y0: number, y1: number, c: number): void {
  if (x < 0 || x >= W) return;
  const a = Math.max(0, Math.min(y0, y1)), b = Math.min(H - 1, Math.max(y0, y1));
  for (let y = a; y <= b; y++) px[y * W + x] = c;
}
// Bresenham with dx/dy computed ONCE from the start point (v5 lesson: recomputing
// per iteration can loop forever).
function line(x0: number, y0: number, x1: number, y1: number, c: number): void {
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx - dy, x = x0, y = y0;
  for (let guard = 0; guard < 4096; guard++) {
    setPx(x, y, c);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
  }
}
function disc(cx: number, cy: number, r: number, c: number): void {
  for (let y = cy - r; y <= cy + r; y++)
    for (let x = cx - r; x <= cx + r; x++) {
      const dx = x - cx, dy = y - cy;
      if (dx * dx + dy * dy <= r * r) setPx(x, y, c);
    }
}
function ellipse(cx: number, cy: number, rx: number, ry: number, c: number): void {
  for (let y = cy - ry; y <= cy + ry; y++)
    for (let x = cx - rx; x <= cx + rx; x++) {
      const dx = (x - cx) / rx, dy = (y - cy) / ry;
      if (dx * dx + dy * dy <= 1) setPx(x, y, c);
    }
}
function ellipseOutline(cx: number, cy: number, rx: number, ry: number, c: number): void {
  const steps = Math.max(48, Math.floor(2 * Math.PI * Math.max(rx, ry)));
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * 2 * Math.PI;
    setPx(Math.round(cx + rx * Math.cos(a)), Math.round(cy + ry * Math.sin(a)), c);
  }
}
function polygon(points: Array<[number, number]>, c: number): void {
  // scanline fill
  let minY = H, maxY = 0;
  for (const [, y] of points) { minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  for (let y = minY; y <= maxY; y++) {
    const xs: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const [x0, y0] = points[i], [x1, y1] = points[(i + 1) % points.length];
      if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
        xs.push(Math.round(x0 + ((y - y0) / (y1 - y0)) * (x1 - x0)));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) hline(xs[k], xs[k + 1], y, c);
  }
}
function star(cx: number, cy: number, rO: number, rI: number, points: number, rot: number, c: number): void {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < points * 2; i++) {
    const a = rot + (i / (points * 2)) * 2 * Math.PI;
    const r = i % 2 === 0 ? rO : rI;
    pts.push([Math.round(cx + r * Math.cos(a)), Math.round(cy + r * Math.sin(a))]);
  }
  polygon(pts, c);
}
// Deterministic LCG (no Math.random, no Date).
function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
}
// Irregular starburst: outer radius varies per spike (v4 size: up to ~88).
function starburst(cx: number, cy: number, rMax: number, spikes: number, seed: number, c: number): void {
  const rng = makeRng(seed);
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < spikes * 2; i++) {
    const a = (i / (spikes * 2)) * 2 * Math.PI - Math.PI / 2;
    const r = i % 2 === 0 ? rMax * (0.82 + rng() * 0.18) : rMax * (0.42 + rng() * 0.16);
    pts.push([Math.round(cx + r * Math.cos(a)), Math.round(cy + r * Math.sin(a))]);
  }
  polygon(pts, c);
}

// ---- bitmap fonts (drawn fresh; all text rendered UPPERCASE, newspaper style) ----
// 7x9 font: 7 rows of 7 bits per glyph (A-Z, 0-9, punctuation).
const G7: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["01110", "10000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ",": ["00000", "00000", "00000", "00000", "01100", "00100", "01000"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  ";": ["00000", "01100", "01100", "00000", "01100", "00100", "01000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00110", "00100", "00000", "00100"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  '"': ["01010", "01010", "00000", "00000", "00000", "00000", "00000"],
  "-": ["00000", "00000", "00000", "01110", "00000", "00000", "00000"],
  "—": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "·": ["00000", "00000", "00000", "01100", "01100", "00000", "00000"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
  "+": ["00000", "00100", "00100", "01110", "00100", "00100", "00000"],
  "=": ["00000", "00000", "01110", "00000", "01110", "00000", "00000"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
};
// 5x7 font for the masthead (only the letters of "THE WORLD" are needed).
const G5: Record<string, string[]> = {
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};
function textWidth7(s: string, scale: number): number {
  const adv = 7 * scale + (scale >= 2 ? (scale >> 1) : 1);
  return s.toUpperCase().length * adv - (scale >= 2 ? (scale >> 1) : 1);
}
function drawText7(s: string, x: number, y: number, scale: number, c: number): void {
  const adv = 7 * scale + (scale >= 2 ? (scale >> 1) : 1);
  let cx = x;
  for (const ch of s.toUpperCase()) {
    const g = G7[ch] ?? G7[" "];
    for (let r = 0; r < 7; r++)
      for (let col = 0; col < 7; col++)
        if (g[r][col] === "1") fillRect(cx + col * scale, y + r * scale, scale, scale, c);
    cx += adv;
  }
}
function drawText5(s: string, x: number, y: number, scale: number, c: number): void {
  const adv = 6 * scale;
  let cx = x;
  for (const ch of s.toUpperCase()) {
    const g = G5[ch] ?? G5[" "];
    for (let r = 0; r < 7; r++)
      for (let col = 0; col < 5; col++)
        if (g[r][col] === "1") fillRect(cx + col * scale, y + r * scale, scale, scale, c);
    cx += adv;
  }
}

// ---- scene helpers ----
function drawDrone(cx: number, cy: number, s: number): void {
  // quadcopter seen from above: body + nose + tail + 4 arms + 4 rotor discs + hubs
  const arm = Math.round(30 * s), drop = Math.round(14 * s);
  const ends: Array<[number, number]> = [
    [cx - arm, cy - drop], [cx + arm, cy - drop],
    [cx - arm, cy + drop], [cx + arm, cy + drop],
  ];
  for (const [ex, ey] of ends) {
    line(cx, cy, ex, ey, 22);
    ellipse(ex, ey, Math.round(11 * s), Math.max(3, Math.round(4 * s)), 23);
    ellipseOutline(ex, ey, Math.round(11 * s), Math.max(3, Math.round(4 * s)), 1);
    disc(ex, ey, Math.max(2, Math.round(2.5 * s)), 1);
  }
  ellipse(cx, cy, Math.round(24 * s), Math.round(9 * s), 22);
  ellipseOutline(cx, cy, Math.round(24 * s), Math.round(9 * s), 1);
  polygon([[cx + Math.round(24 * s), cy], [cx + Math.round(34 * s), cy - Math.round(4 * s)], [cx + Math.round(34 * s), cy + Math.round(4 * s)]], 22); // nose
  line(cx - Math.round(24 * s), cy, cx - Math.round(36 * s), cy, 22); // tail
  disc(cx, cy, Math.max(2, Math.round(3 * s)), 15);
}
function drawRadarDish(cx: number, cy: number): void {
  // mast + 2 diagonal supports + dish face with grid (2 inner ellipses + 4 spokes + hub)
  vline(cx, cy + 20, 282, 17);
  line(cx, 282, cx - 38, cy + 16, 17);
  line(cx, 282, cx + 38, cy + 16, 17);
  ellipse(cx, cy, 56, 24, 24); // dish face
  ellipseOutline(cx, cy, 56, 24, 16);
  ellipseOutline(cx, cy, 38, 16, 16);
  ellipseOutline(cx, cy, 20, 9, 16);
  for (const [dx, dy] of [[40, 17], [-40, 17], [40, -17], [-40, -17]]) line(cx, cy, cx + dx, cy + dy, 16);
  disc(cx, cy, 5, 16);
  disc(cx, cy, 2, 15);
}
function drawFlag(px0: number, py: number): void {
  // Kuwait flag on a pole: green/white/red bands + black hoist band
  vline(px0, py, py + 75, 17);
  fillRect(px0 + 2, py + 5, 44, 8, 14);
  fillRect(px0 + 2, py + 13, 44, 8, 15);
  fillRect(px0 + 2, py + 21, 44, 8, 2);
  fillRect(px0 + 2, py + 5, 8, 24, 25);
}
function drawExplosion(cx: number, cy: number): void {
  // v6: outer radius ~88 again (v4 size) but FULLY inside the scene frame,
  // and JAGGED, not sun-like: few spikes (11) with wide length variance,
  // irregular core blob (no big round disc), flame tongues on top.
  const rng = makeRng(12345);
  const pts: Array<[number, number]> = [];
  const spikes = 11;
  for (let i = 0; i < spikes * 2; i++) {
    const a = (i / (spikes * 2)) * 2 * Math.PI - Math.PI / 2 + (rng() - 0.5) * 0.12;
    const r = i % 2 === 0 ? 88 * (0.58 + rng() * 0.42) : 88 * (0.28 + rng() * 0.24);
    pts.push([Math.round(cx + r * Math.cos(a)), Math.round(cy + r * Math.sin(a))]);
  }
  polygon(pts, 8);
  const pts2: Array<[number, number]> = [];
  const rng2 = makeRng(12345);
  for (let i = 0; i < spikes * 2; i++) {
    const a = (i / (spikes * 2)) * 2 * Math.PI - Math.PI / 2 + (rng2() - 0.5) * 0.12;
    const r = i % 2 === 0 ? 62 * (0.58 + rng2() * 0.42) : 62 * (0.28 + rng2() * 0.24);
    pts2.push([Math.round(cx + r * Math.cos(a)), Math.round(cy + r * Math.sin(a))]);
  }
  polygon(pts2, 9);
  starburst(cx, cy, 26, 7, 999, 10); // irregular core blob, not a disc
  starburst(cx, cy, 13, 7, 999, 15);
  // flame tongues licking upward
  polygon([[cx - 34, cy - 52], [cx - 22, cy - 96], [cx - 10, cy - 54]], 18);
  polygon([[cx + 6, cy - 58], [cx + 18, cy - 100], [cx + 30, cy - 56]], 8);
  polygon([[cx + 34, cy - 40], [cx + 52, cy - 72], [cx + 44, cy - 30]], 18);
  // embers
  const rng3 = makeRng(777);
  for (let i = 0; i < 10; i++) {
    const a = rng3() * 2 * Math.PI, r = 95 + rng3() * 18;
    disc(Math.round(cx + r * Math.cos(a)), Math.round(cy + r * Math.sin(a) * 0.7), 2, 8);
  }
  // smoke clustered tight at the base, overlapping the burst bottom
  disc(668, 320, 14, 11); disc(694, 326, 15, 12); disc(722, 320, 13, 11); disc(744, 326, 12, 12);
}
function drawCard(x: number, y: number, w: number, headline: string, body1: string, body2: string): void {
  fillRect(x, y, w, 110, 0);
  for (let i = 0; i < w; i++) { setPx(x + i, y, 1); setPx(x + i, y + 109, 1); }
  for (let j = 0; j < 110; j++) { setPx(x, y + j, 1); setPx(x + w - 1, y + j, 1); }
  drawText7(headline, x + 8, y + 52, 2, 1);
  drawText7(body1, x + 8, y + 72, 2, 1);
  drawText7(body2, x + 8, y + 90, 2, 1);
}

// ============================ PAGE ============================
// Masthead
drawText5("THE WORLD", 161, 12, 13, 1);
// Dateline
drawText7("THURSDAY, 26 NOVEMBER 2026", 24, 112, 2, 1);
drawText7("IN ONE IMAGE", 820, 112, 2, 2);
hline(24, 1000, 136, 1); hline(24, 1000, 141, 1);

// ---- Lead scene 144–344 (200 px), bordered ----
fillRect(24, 144, 977, 201, 0);
fillRect(25, 145, 975, 70, 3);   // sky pale blue
fillRect(25, 215, 975, 65, 4);   // warm horizon band
fillRect(25, 280, 975, 64, 5);   // ground sand
for (let i = 0; i < 977; i++) { setPx(24 + i, 144, 1); setPx(24 + i, 344, 1); }
for (let j = 0; j < 201; j++) { setPx(24, 144 + j, 1); setPx(1000, 144 + j, 1); }
hline(25, 1000, 280, 7);
// clouds
ellipse(95, 158, 26, 8, 15); ellipse(560, 156, 30, 8, 15); ellipse(885, 168, 28, 8, 15);
// radar station building (left), pillars + door + windows
fillRect(60, 250, 240, 94, 6);
fillRect(60, 250, 240, 6, 7);
for (const px0 of [80, 140, 200, 260]) fillRect(px0, 256, 10, 74, 7);
fillRect(168, 300, 32, 44, 7);
for (const [wx, wy] of [[100, 268], [228, 268], [100, 292], [228, 292]]) fillRect(wx, wy, 16, 12, 15);
// radar dish on its mast (centre-left, clear of the flag)
drawRadarDish(400, 206);
// Kuwait flag (clear of the dish)
drawFlag(520, 205);
// two quadcopter drones in open sky, clear of smoke and dish
drawDrone(170, 182, 1);
drawDrone(300, 162, 0.85);
// fence along the ground, left of the blast
hline(320, 600, 330, 7);
for (let fx = 320; fx <= 600; fx += 40) vline(fx, 322, 338, 7);
// LEAD EXPLOSION — big again (r ~88) and fully in frame: centre (700,252),
// outer reach x 612–788, y 164–340, inside scene x 24–1000, y 144–344.
drawExplosion(700, 252);

// ---- Lead headline + facts ----
drawText7("IRAN DRONE KILLS TWO ITALIANS", 24, 356, 4, 1);
drawText7("AT KUWAIT AIR DEFENCE STATION", 24, 392, 4, 1);
drawText7("2 ITALIAN TECHNICIANS KILLED; 2 WOUNDED", 24, 436, 2, 1);
drawText7("ITALY AND KUWAIT BLAME IRAN; TEHRAN DENIES IT", 24, 458, 2, 1);
drawText7("STRIKE HIT AIR-DEFENCE RADAR STATION ON THURSDAY", 24, 480, 2, 1);
hline(24, 1000, 504, 1);

// ---- Secondary cards 2x2 (rows y 512–622, 626–736) ----
// Card 1 — Kyiv mall (x 24–500)
drawCard(24, 512, 476, "KYIV MALL HIT BY MISSILE", "RUSSIAN MISSILE HITS MALL IN", "DESNIANSKYI; 7 HURT, 2 SERIOUS");
fillRect(60, 530, 160, 30, 6); fillRect(60, 526, 160, 4, 7);
for (let wx = 72; wx < 210; wx += 24) fillRect(wx, 536, 12, 10, 15);
line(298, 522, 252, 544, 1); disc(302, 520, 5, 18);
starburst(246, 546, 13, 8, 4242, 8); disc(246, 546, 5, 9);
// Card 2 — Bangkok oil depot (x 524–1000)
drawCard(524, 512, 476, "BANGKOK OIL DEPOT BLAST", "BLAST AT OIL DEPOT; RESIDENTS", "EVACUATED FROM NEARBY HOMES");
for (const tx of [600, 680, 760]) {
  fillRect(tx, 532, 60, 28, 6); ellipse(tx + 30, 532, 30, 7, 7);
}
starburst(710, 528, 12, 8, 5151, 18); disc(710, 528, 5, 9);
disc(640, 526, 7, 11); disc(780, 524, 7, 11);
// Card 3 — ECB (x 24–500, row 2)
drawCard(24, 626, 476, "DE COS TO LEAD THE ECB", "EU COUNCIL PICKS PABLO", "HERNANDEZ DE COS; 7 FEB 2027");
{
  const ccx = 262, ccy = 648;
  fillRect(ccx - 13, ccy - 8, 26, 18, 6);
  polygon([[ccx - 16, ccy - 8], [ccx + 16, ccy - 8], [ccx, ccy - 15]], 7);
  for (const px0 of [ccx - 10, ccx - 2, ccx + 6]) fillRect(px0, ccy - 7, 3, 15, 15);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * 2 * Math.PI - Math.PI / 2;
    star(Math.round(ccx + 15 * Math.cos(a)), Math.round(ccy + 15 * Math.sin(a)), 4, 2, 5, -Math.PI / 2, 13);
  }
}
// Card 4 — Saudi Jazan refinery (x 524–1000, row 2)
drawCard(524, 626, 476, "HOUTHI HIT ON JAZAN REFINERY", "HOUTHI STRIKE ON JAZAN PLANT;", "1 WORKER KILLED, OPS HALTED");
fillRect(736, 632, 26, 42, 6); fillRect(736, 632, 26, 4, 7);
fillRect(792, 644, 20, 30, 7); fillRect(792, 644, 20, 4, 6);
hline(700, 830, 660, 17); hline(720, 800, 668, 17);
fillRect(744, 638, 10, 8, 15);
starburst(749, 642, 12, 8, 6161, 18); disc(749, 642, 4, 9);

// ---- Africa strip (y 746–842) ----
fillRect(24, 746, 977, 97, 0);
for (let i = 0; i < 977; i++) { setPx(24 + i, 746, 1); setPx(24 + i, 842, 1); }
for (let j = 0; j < 97; j++) { setPx(24, 746 + j, 1); setPx(1000, 746 + j, 1); }
drawText7("EBOLA IN DR CONGO TOPS 12,000 CASES", 32, 754, 2, 2);
drawText7("12,021 CONFIRMED CASES; NEARLY 6,000 DEAD", 32, 778, 2, 1);
drawText7("FASTEST EBOLA OUTBREAK ON RECORD", 32, 800, 2, 1);
drawText7("BUNDIBUGYO VIRUS: NO APPROVED VACCINE", 32, 822, 2, 1);
// tents + spiky virus, right side
polygon([[880, 838], [895, 812], [910, 838]], 21);
polygon([[918, 838], [933, 816], [948, 838]], 21);
for (const [vx, vy, vr] of [[968, 772, 9], [984, 796, 7], [950, 798, 6]] as Array<[number, number, number]>) {
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 2 * Math.PI;
    line(Math.round(vx + vr * Math.cos(a)), Math.round(vy + vr * Math.sin(a)),
      Math.round(vx + (vr + 5) * Math.cos(a)), Math.round(vy + (vr + 5) * Math.sin(a)), 20);
  }
  disc(vx, vy, vr, 20);
}

// ---- Briefs ----
for (const [i, b] of [
  "UK NET MIGRATION FALLS TO 77,000, LOWEST SINCE 1997",
  "KIM JONG UN URGES WIDER TACTICAL NUCLEAR ROLLOUT",
  "GUINEA-BISSAU JUNTA DELAYS ELECTION TO NOV 2028",
].entries()) {
  const y = 854 + i * 22;
  fillRect(24, y + 5, 6, 6, 2);
  drawText7(b, 38, y, 2, 1);
}
// ---- Sources + footer ----
drawText7("SOURCES: REUTERS, BBC, CNN, AP, UN NEWS, ONS, CONSILIUM", 24, 924, 1, 1);
hline(24, 1000, 940, 1);
{
  const f = "THE WORLD · IN ONE IMAGE · THURSDAY, 26 NOVEMBER 2026";
  drawText7(f, Math.round((1024 - textWidth7(f, 1)) / 2), 948, 1, 1);
}

// ============================ PNG ENCODE ============================
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length);
  return out;
}
const raw = Buffer.alloc(H * (1 + W * 3));
for (let y = 0; y < H; y++) {
  raw[y * (1 + W * 3)] = 0; // filter none
  for (let x = 0; x < W; x++) {
    const [r, g, b] = PAL[px[y * W + x]];
    const o = y * (1 + W * 3) + 1 + x * 3;
    raw[o] = r; raw[o + 1] = g; raw[o + 2] = b;
  }
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);
const sha = createHash("sha256").update(png).digest("hex");
const outDir = process.env.OUTPUT_DIR ?? "/output";
mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}/entry.png`, png);
writeFileSync(`${outDir}/dossier.json`, JSON.stringify({
  title: "THE WORLD",
  version: 6,
  width: W,
  height: H,
  entry_png_sha256: sha,
  deterministic: true,
}, null, 2) + "\n");
console.log(`entry.png ${png.length} bytes sha256 ${sha}`);
