// news-image-20261126 v7 — "THE WORLD", Thursday 26 November 2026.
// Written FRESH from DESIGN.md + run log v6. No earlier main.ts was read.
// Software rasteriser + hand-drawn bitmap fonts + own PNG encoder.
// Node 22 stdlib only, no network at run time, deterministic output.
import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";
import * as crypto from "node:crypto";

const W = 1024;
const H = 1024;
const buf = new Uint8Array(W * H * 3);

// ---------- deterministic RNG (LCG) ----------
let seed = 20261126 >>> 0;
function rnd(): number {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}

// ---------- palette ----------
const PAPER: number[] = [245, 241, 230];
const INK: number[] = [20, 18, 16];
const RED: number[] = [178, 34, 34];
const SKY: number[] = [176, 205, 226];
const SKY2: number[] = [205, 222, 235];
const GROUND: number[] = [198, 180, 142];
const GROUND2: number[] = [172, 152, 112];
const WALL: number[] = [226, 220, 205];
const ROOF: number[] = [120, 110, 96];
const SMOKE: number[] = [96, 90, 84];
const SMOKE2: number[] = [130, 124, 116];
const FLAME_OUT: number[] = [120, 40, 10];
const FLAME_A: number[] = [232, 93, 4];
const FLAME_B: number[] = [244, 140, 6];
const FLAME_C: number[] = [255, 214, 10];
const FLAME_D: number[] = [255, 120, 0];
const GOLD: number[] = [212, 160, 23];
const GOLD_L: number[] = [240, 196, 60];
const NAVY: number[] = [18, 42, 86];
const NAVY2: number[] = [28, 58, 110];
const STEEL: number[] = [88, 96, 106];
const STEEL_D: number[] = [52, 58, 66];
const DISH: number[] = [210, 216, 222];
const DISH_D: number[] = [150, 158, 166];
const DISH_L: number[] = [235, 238, 240];
const GREEN: number[] = [0, 122, 61];
const FLAG_RED: number[] = [206, 17, 38];
const VIRUS: number[] = [146, 52, 52];

// ---------- raster primitives ----------
function px(x: number, y: number, c: number[]): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2];
}
function fillRect(x: number, y: number, w: number, h: number, c: number[]): void {
  for (let yy = y; yy < y + h; yy++)
    for (let xx = x; xx < x + w; xx++) px(xx, yy, c);
}
function line(x0: number, y0: number, x1: number, y1: number, c: number[]): void {
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    px(x, y, c);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
}
function lineW(x0: number, y0: number, x1: number, y1: number, w: number, c: number[]): void {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let i = 0; i <= steps; i++) {
    const x = Math.round(x0 + ((x1 - x0) * i) / steps);
    const y = Math.round(y0 + ((y1 - y0) * i) / steps);
    disc(x, y, Math.max(1, Math.floor(w / 2)), c);
  }
}
function disc(cx: number, cy: number, r: number, c: number[]): void {
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++)
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r) px(x, y, c);
}
function ellipse(cx: number, cy: number, rx: number, ry: number, c: number[]): void {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const nx = (x - cx) / rx;
      const ny = (y - cy) / ry;
      if (nx * nx + ny * ny <= 1) px(x, y, c);
    }
}
function ellipseOutline(cx: number, cy: number, rx: number, ry: number, c: number[]): void {
  for (let a = 0; a < 360; a += 1) {
    const t = (a * Math.PI) / 180;
    px(Math.round(cx + Math.cos(t) * rx), Math.round(cy + Math.sin(t) * ry), c);
  }
}
function poly(pts: number[][], c: number[]): void {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    minY = Math.min(minY, p[1]);
    maxY = Math.max(maxY, p[1]);
  }
  for (let y = Math.ceil(minY); y <= Math.floor(maxY); y++) {
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
        const t = (y - a[1]) / (b[1] - a[1]);
        xs.push(a[0] + t * (b[0] - a[0]));
      }
    }
    xs.sort((x, y) => x - y);
    for (let i = 0; i + 1 < xs.length; i += 2)
      for (let x = Math.ceil(xs[i]); x <= Math.floor(xs[i + 1]); x++) px(x, y, c);
  }
}
function star(cx: number, cy: number, ro: number, ri: number, points: number, c: number[]): void {
  const pts: number[][] = [];
  const n = points * 2;
  for (let i = 0; i < n; i++) {
    const r = i % 2 === 0 ? ro : ri;
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  poly(pts, c);
}
// Organic irregular blob: N vertices, radius jittered 0.74..1.0 of r.
function blob(cx: number, cy: number, r: number, n: number, squash: number, c: number[]): void {
  const pts: number[][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = r * (0.74 + 0.26 * rnd());
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * squash]);
  }
  poly(pts, c);
}
// Flame tongue: teardrop whose base sits INSIDE the blob (no gap).
function tongue(cx: number, baseY: number, tipY: number, halfW: number, c: number[]): void {
  const pts: number[][] = [
    [cx - halfW, baseY],
    [cx - halfW * 1.15, baseY - (baseY - tipY) * 0.45],
    [cx - halfW * 0.35, baseY - (baseY - tipY) * 0.8],
    [cx, tipY],
    [cx + halfW * 0.35, baseY - (baseY - tipY) * 0.8],
    [cx + halfW * 1.15, baseY - (baseY - tipY) * 0.45],
    [cx + halfW, baseY],
  ];
  poly(pts, c);
}

// ---------- fonts (hand-drawn bitmaps) ----------
// 7x9 body font, rows of 7 chars.
const FONT7: Record<string, string[]> = {
  A: [".###...", "#...#..", "#...#..", "#...#..", "#####..", "#...#..", "#...#..", "#...#..", "#...#.."],
  B: ["####...", "#...#..", "#...#..", "####...", "#...#..", "#...#..", "#...#..", "####...", "......."],
  C: [".####..", "#....#.", "#......", "#......", "#......", "#......", "#....#.", ".####..", "......."],
  D: ["####...", "#...#..", "#...#..", "#...#..", "#...#..", "#...#..", "#...#..", "####...", "......."],
  E: ["#####..", "#......", "#......", "####...", "#......", "#......", "#......", "#####..", "......."],
  F: ["#####..", "#......", "#......", "####...", "#......", "#......", "#......", "#......", "......."],
  G: [".####..", "#....#.", "#......", "#..###.", "#...#..", "#...#..", "#...#.", ".###.#.", "......."],
  H: ["#...#..", "#...#..", "#...#..", "#####..", "#...#..", "#...#..", "#...#..", "#...#..", "#...#.."],
  I: [".###...", "..#....", "..#....", "..#....", "..#....", "..#....", "..#....", ".###...", "......."],
  J: ["..###..", "...#...", "...#...", "...#...", "...#...", "...#...", "#..#...", ".##....", "......."],
  K: ["#...#..", "#..#...", "#.#....", "##.....", "#.#....", "#..#...", "#...#..", "#...#..", "#...#.."],
  L: ["#......", "#......", "#......", "#......", "#......", "#......", "#......", "#####..", "......."],
  M: ["#...#..", "##.##..", "#.#.#..", "#.#.#..", "#...#..", "#...#..", "#...#..", "#...#..", "#...#.."],
  N: ["#...#..", "##..#..", "#.#.#..", "#..##..", "#...#..", "#...#..", "#...#..", "#...#..", "#...#.."],
  O: [".###...", "#...#..", "#...#..", "#...#..", "#...#..", "#...#..", "#...#..", ".###...", "......."],
  P: ["####...", "#...#..", "#...#..", "####...", "#......", "#......", "#......", "#......", "......."],
  Q: [".###...", "#...#..", "#...#..", "#...#..", "#...#..", "#..#...", "#.#....", ".##.#..", "......."],
  R: ["####...", "#...#..", "#...#..", "####...", "#.#....", "#..#...", "#...#..", "#...#..", "#...#.."],
  S: [".####..", "#....#.", "#......", ".###...", "....#..", "#....#.", ".####..", ".......", "......."],
  T: ["#####..", "..#....", "..#....", "..#....", "..#....", "..#....", "..#....", "..#....", "......."],
  U: ["#...#..", "#...#..", "#...#..", "#...#..", "#...#..", "#...#..", "#...#..", ".###...", "......."],
  V: ["#...#..", "#...#..", "#...#..", "#...#..", "#...#..", ".#.#...", ".#.#...", "..#....", "......."],
  W: ["#...#..", "#...#..", "#...#..", "#...#..", "#.#.#..", "#.#.#..", "##.##..", "#...#..", "......."],
  X: ["#...#..", "#...#..", ".#.#...", "..#....", ".#.#...", "#...#..", "#...#..", "#...#..", "#...#.."],
  Y: ["#...#..", "#...#..", ".#.#...", "..#....", "..#....", "..#....", "..#....", "..#....", "......."],
  Z: ["#####..", "....#..", "...#...", "..#....", ".#.....", "#......", "#......", "#####..", "......."],
  "0": [".###...", "#...#..", "#..##..", "#.#.#..", "##..#..", "#...#..", "#...#..", ".###...", "......."],
  "1": ["..#....", ".##....", "..#....", "..#....", "..#....", "..#....", "..#....", ".###...", "......."],
  "2": [".###...", "#...#..", "....#..", "...#...", "..#....", ".#.....", "#......", "#####..", "......."],
  "3": ["####...", "....#..", "....#..", ".###...", "....#..", "....#..", "#...#..", ".###...", "......."],
  "4": ["...#...", "..##...", ".#.#...", "#..#...", "#####..", "...#...", "...#...", "...#...", "......."],
  "5": ["#####..", "#......", "####...", "....#..", "....#..", "#...#..", "#...#..", ".###...", "......."],
  "6": [".###...", "#......", "#......", "####...", "#...#..", "#...#..", "#...#..", ".###...", "......."],
  "7": ["#####..", "....#..", "...#...", "...#...", "..#....", "..#....", "..#....", "..#....", "......."],
  "8": [".###...", "#...#..", "#...#..", ".###...", "#...#..", "#...#..", "#...#..", ".###...", "......."],
  "9": [".###...", "#...#..", "#...#..", "#...#..", ".####..", "....#..", "....#..", ".###...", "......."],
  " ": [".......", ".......", ".......", ".......", ".......", ".......", ".......", ".......", "......."],
  ".": [".......", ".......", ".......", ".......", ".......", ".......", ".......", ".##....", ".##...."],
  ",": [".......", ".......", ".......", ".......", ".......", ".......", ".##....", ".##....", ".#....."],
  ":": [".......", ".##....", ".##....", ".......", ".......", ".##....", ".##....", ".......", "......."],
  ";": [".......", ".##....", ".##....", ".......", ".......", ".##....", ".##....", ".#.....", "......."],
  "-": [".......", ".......", ".......", ".......", ".####..", ".......", ".......", ".......", "......."],
  "(": ["...##..", "..#....", ".#.....", ".#.....", ".#.....", ".#.....", "..#....", "...##..", "......."],
  ")": ["..##...", "....#..", ".....#.", ".....#.", ".....#.", ".....#.", "....#..", "..##...", "......."],
  "/": ["....#..", "...#...", "...#...", "..#....", "..#....", ".#.....", ".#.....", "#......", "......."],
  "%": ["##..#..", "##.#...", "...#...", "..#....", ".#.....", "#..##..", "#..##..", ".......", "......."],
  "+": [".......", "...#...", "...#...", ".#####.", "...#...", "...#...", ".......", ".......", "......."],
  "&": [".###...", "#...#..", "#...#..", ".#.#...", "#.#....", "#..##..", "#...#..", "#...#..", "......."],
  "!": ["..#....", "..#....", "..#....", "..#....", "..#....", "..#....", ".......", "..#....", "......."],
  "?": [".###...", "#...#..", "....#..", "...#...", "..#....", "..#....", ".......", "..#....", "......."],
  '"': [".#.#...", ".#.#...", ".#.#...", ".......", ".......", ".......", ".......", ".......", "......."],
  "=": [".......", ".......", ".#####.", ".......", ".#####.", ".......", ".......", ".......", "......."],
  "*": [".......", ".#.#...", ".###...", "#####..", ".###...", ".#.#...", ".......", ".......", "......."],
  "#": [".#.#...", ".#.#...", "#####..", ".#.#...", "#####..", ".#.#...", ".#.#...", ".......", "......."],
};
// 5x7 masthead font, rows of 5 chars (only letters in "THE WORLD" + space).
const FONT5: Record<string, string[]> = {
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  W: ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "##.##", "#...#"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."],
};
function textWidth7(s: string, scale: number): number {
  return s.length * 8 * scale - scale;
}
function drawText7(s: string, x: number, y: number, scale: number, c: number[], bold = false): void {
  let cx = x;
  for (const ch of s.toUpperCase()) {
    const g = FONT7[ch] || FONT7[" "];
    for (let r = 0; r < 9; r++)
      for (let col = 0; col < 7; col++)
        if (g[r][col] === "#") {
          fillRect(cx + col * scale, y + r * scale, scale, scale, c);
          if (bold) fillRect(cx + col * scale + 1, y + r * scale, scale, scale, c);
        }
    cx += 8 * scale;
  }
}
function drawText7Centered(s: string, y: number, scale: number, c: number[]): void {
  drawText7(s, Math.round((W - textWidth7(s, scale)) / 2), y, scale, c);
}
function drawText5(s: string, x: number, y: number, scale: number, c: number[]): void {
  let cx = x;
  for (const ch of s.toUpperCase()) {
    const g = FONT5[ch] || FONT5[" "];
    for (let r = 0; r < 7; r++)
      for (let col = 0; col < 5; col++)
        if (g[r][col] === "#") fillRect(cx + col * scale, y + r * scale, scale, scale, c);
    cx += 6 * scale;
  }
}

// ---------- scene helpers ----------
function quadcopter(cx: number, cy: number, s: number): void {
  // arms + rotors
  lineW(cx - 22 * s, cy - 6 * s, cx - 13 * s, cy, 2, STEEL_D);
  lineW(cx + 22 * s, cy - 6 * s, cx + 13 * s, cy, 2, STEEL_D);
  lineW(cx - 22 * s, cy + 6 * s, cx - 13 * s, cy, 2, STEEL_D);
  lineW(cx + 22 * s, cy + 6 * s, cx + 13 * s, cy, 2, STEEL_D);
  ellipse(cx - 24 * s, cy - 7 * s, 11 * s, 3, STEEL_D);
  ellipse(cx + 24 * s, cy - 7 * s, 11 * s, 3, STEEL_D);
  ellipse(cx - 24 * s, cy + 7 * s, 11 * s, 3, STEEL_D);
  ellipse(cx + 24 * s, cy + 7 * s, 11 * s, 3, STEEL_D);
  // body + nose + tail
  fillRect(cx - 13 * s, cy - 4 * s, 26 * s, 8 * s, STEEL_D);
  poly([[cx + 13 * s, cy - 4 * s], [cx + 21 * s, cy], [cx + 13 * s, cy + 4 * s]], STEEL_D);
  line(cx - 13 * s, cy, cx - 20 * s, cy, STEEL_D);
  disc(cx + 8 * s, cy, 2, RED);
}
function radarDish(cx: number, cy: number): void {
  // pole + struts
  fillRect(cx - 3, cy + 18, 6, 72, STEEL_D);
  lineW(cx - 3, cy + 20, cx - 44, cy + 2, 3, STEEL_D);
  lineW(cx + 3, cy + 20, cx + 44, cy + 2, 3, STEEL_D);
  // depth shadow behind the bowl, offset down-right
  ellipse(cx + 7, cy + 5, 50, 22, DISH_D);
  // bowl: dark rim, light face, darker right crescent for curvature
  ellipse(cx, cy, 50, 22, STEEL_D);
  ellipse(cx, cy - 1, 46, 19, DISH);
  ellipse(cx + 16, cy - 1, 28, 17, DISH_D);
  ellipse(cx - 6, cy - 3, 30, 15, DISH_L);
  // grid: spokes + inner ellipses
  line(cx - 44, cy, cx + 44, cy, STEEL);
  line(cx, cy - 19, cx, cy + 19, STEEL);
  line(cx - 32, cy - 13, cx + 32, cy + 13, STEEL);
  line(cx - 32, cy + 13, cx + 32, cy - 13, STEEL);
  ellipseOutline(cx, cy, 30, 12, STEEL);
  ellipseOutline(cx, cy, 15, 6, STEEL);
  // hub + feed arm
  disc(cx, cy, 5, STEEL_D);
  lineW(cx, cy, cx + 26, cy + 14, 2, STEEL_D);
  disc(cx + 26, cy + 14, 3, STEEL_D);
}
function kuwaitFlag(x: number, y: number): void {
  lineW(x, y, x, y + 62, 2, STEEL_D);
  fillRect(x, y, 44, 9, GREEN);
  fillRect(x, y + 9, 44, 9, PAPER);
  fillRect(x, y + 18, 44, 8, FLAG_RED);
  poly([[x, y], [x + 16, y + 8], [x + 16, y + 18], [x, y + 26]], INK);
}
function spikyVirus(cx: number, cy: number, r: number): void {
  for (let a = 0; a < 12; a++) {
    const t = (a / 12) * Math.PI * 2;
    lineW(
      Math.round(cx + Math.cos(t) * r * 0.8), Math.round(cy + Math.sin(t) * r * 0.8),
      Math.round(cx + Math.cos(t) * (r + 5)), Math.round(cy + Math.sin(t) * (r + 5)),
      2, VIRUS,
    );
  }
  disc(cx, cy, r, VIRUS);
  disc(cx - 2, cy - 2, Math.max(2, Math.floor(r / 3)), [196, 90, 90]);
}

// ---------- page ----------
fillRect(0, 0, W, H, PAPER);

// Masthead
drawText5("THE WORLD", 167, 12, 13, INK);
fillRect(24, 108, 976, 2, INK);
// Dateline
drawText7Centered("THURSDAY, 26 NOVEMBER 2026 - IN ONE IMAGE", 112, 2, INK);
// Rules
fillRect(24, 136, 976, 3, INK);
fillRect(24, 141, 976, 1, INK);

// ----- Lead scene: x 24..1000, y 144..344 -----
fillRect(24, 144, 976, 200, SKY);
fillRect(24, 144, 976, 60, SKY2);
ellipse(120, 175, 70, 12, [228, 236, 242]);
ellipse(420, 168, 55, 10, [228, 236, 242]);
ellipse(920, 172, 60, 11, [228, 236, 242]);
// ground
fillRect(24, 300, 976, 44, GROUND);
fillRect(24, 300, 976, 3, GROUND2);
// station building (left)
fillRect(70, 282, 170, 48, WALL);
fillRect(66, 276, 178, 8, ROOF);
for (let i = 0; i < 4; i++) fillRect(84 + i * 40, 296, 22, 16, NAVY);
fillRect(150, 306, 20, 24, STEEL_D);
line(70, 276, 70, 330, INK);
line(240, 276, 240, 330, INK);
// fence in front of station
for (let x = 60; x <= 260; x += 20) fillRect(x, 318, 3, 22, STEEL_D);
fillRect(60, 322, 200, 2, STEEL_D);
fillRect(60, 332, 200, 2, STEEL_D);
// radar dish (left-mid, dimensional)
radarDish(150, 208);
// Kuwait flag
kuwaitFlag(285, 236);
// drones in open sky
quadcopter(360, 192, 1);
quadcopter(880, 188, 1);
// ---- lead explosion: ORGANIC blob, big ~88px, fully in-frame ----
// dark outline layer, then orange, mid, bright core
blob(700, 252, 90, 28, 0.92, FLAME_OUT);
blob(700, 252, 88, 28, 0.92, FLAME_A);
// jagged spikes around the rim
for (let i = 0; i < 9; i++) {
  const a = (i / 9) * Math.PI * 2 + rnd() * 0.5;
  const bx = 700 + Math.cos(a) * 72;
  const by = 252 + Math.sin(a) * 66;
  const tx = 700 + Math.cos(a) * (96 + rnd() * 6);
  const ty = 252 + Math.sin(a) * (88 + rnd() * 6) * 0.92;
  const px1 = 700 + Math.cos(a + 0.09) * 70;
  const py1 = 252 + Math.sin(a + 0.09) * 64;
  poly([[bx, by], [tx, ty], [px1, py1]], FLAME_A);
}
blob(700, 252, 64, 24, 0.92, FLAME_B);
blob(700, 252, 42, 20, 0.92, FLAME_C);
blob(700, 252, 22, 16, 0.95, [255, 240, 120]);
// flame tongues on top — bases buried DEEP inside the blob (no gap)
tongue(660, 212, 150, 15, FLAME_D);
tongue(660, 212, 160, 9, FLAME_C);
tongue(700, 208, 146, 16, FLAME_D);
tongue(700, 208, 156, 9, FLAME_C);
tongue(744, 212, 152, 15, FLAME_D);
tongue(744, 212, 162, 9, FLAME_C);
// smoke puffs at the base, inside the scene
disc(648, 326, 15, SMOKE);
disc(676, 332, 18, SMOKE2);
disc(710, 330, 19, SMOKE);
disc(744, 332, 17, SMOKE2);
disc(772, 326, 13, SMOKE);
// embers
disc(620, 300, 3, FLAME_D);
disc(792, 296, 3, FLAME_D);
disc(640, 282, 2, FLAME_C);
disc(782, 316, 2, FLAME_C);
// scene frame
fillRect(24, 144, 976, 3, INK);
fillRect(24, 341, 976, 3, INK);
fillRect(24, 144, 3, 200, INK);
fillRect(997, 144, 3, 200, INK);

// Lead headline (scale 4, two lines, 6px clear gap between lines)
drawText7Centered("IRAN DRONE STRIKES KUWAIT", 350, 4, INK);
drawText7Centered("AIR DEFENCE STATION", 392, 4, RED);
// Lead facts (scale 2)
drawText7Centered("2 ITALIAN TECHNICIANS KILLED, 2 WOUNDED", 436, 2, INK);
drawText7Centered("ITALY AND KUWAIT BLAME IRAN; TEHRAN DENIES IT", 458, 2, INK);
drawText7Centered("DRONE HIT AIR DEFENCE STATION ON THURSDAY", 480, 2, INK);
// Divider
fillRect(24, 504, 976, 2, INK);

// ----- Secondary cards 2x2 (112 tall; text pitch 20: headline y+50, body y+70/y+90) -----
function card(x: number, y: number): void {
  fillRect(x, y, 478, 112, PAPER);
  fillRect(x, y, 478, 2, INK);
  fillRect(x, y + 110, 478, 2, INK);
  fillRect(x, y, 2, 112, INK);
  fillRect(x + 476, y, 2, 112, INK);
}
// Kyiv (24, 512)
card(24, 512);
fillRect(30, 518, 466, 40, SKY2);
fillRect(44, 534, 120, 24, WALL);
fillRect(40, 530, 128, 5, ROOF);
for (let i = 0; i < 4; i++) fillRect(52 + i * 30, 540, 14, 10, NAVY);
lineW(470, 522, 180, 548, 2, STEEL_D);
disc(180, 548, 10, FLAME_B);
disc(180, 548, 5, FLAME_C);
disc(430, 528, 3, SMOKE);
disc(400, 534, 3, SMOKE2);
drawText7("MISSILE HITS KYIV MALL", 32, 562, 2, INK);
drawText7("7 WOUNDED IN DESNIANSKYI", 32, 582, 2, INK);
drawText7("MAYOR KLITSCHKO; REUTERS", 32, 602, 2, INK);
// Bangkok (522, 512)
card(522, 512);
fillRect(528, 518, 466, 40, SKY2);
for (let i = 0; i < 3; i++) {
  const tx = 560 + i * 120;
  fillRect(tx, 532, 70, 26, STEEL);
  ellipse(tx + 35, 532, 35, 7, DISH_L);
  fillRect(tx + 8, 534, 54, 4, STEEL_D);
}
disc(595, 528, 9, FLAME_B);
disc(595, 528, 5, FLAME_C);
disc(715, 526, 10, FLAME_B);
disc(715, 526, 5, FLAME_C);
disc(835, 528, 8, FLAME_B);
disc(835, 528, 4, FLAME_C);
disc(640, 522, 6, SMOKE);
disc(760, 520, 6, SMOKE2);
drawText7("BANGKOK OIL DEPOT BLAST", 530, 562, 2, INK);
drawText7("3 TANKS ABLAZE", 530, 582, 2, INK);
drawText7("RESIDENTS EVACUATED", 530, 602, 2, INK);
// ECB (24, 628) — bigger, higher-contrast star ring
card(24, 628);
fillRect(30, 634, 466, 40, SKY2);
// dark blue disc + gold ring + 12 large gold stars
disc(100, 652, 30, NAVY);
ellipseOutline(100, 652, 30, 30, GOLD);
for (let i = 0; i < 12; i++) {
  const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
  star(100 + Math.cos(a) * 21, 652 + Math.sin(a) * 21, 9, 3.5, 5, GOLD_L);
}
disc(100, 652, 4, GOLD);
// mini pillar building to the right
fillRect(190, 640, 110, 32, WALL);
fillRect(186, 636, 118, 5, ROOF);
for (let i = 0; i < 4; i++) fillRect(200 + i * 26, 644, 6, 24, NAVY2);
fillRect(190, 668, 110, 4, ROOF);
drawText7("ECB NAMES NEXT PRESIDENT", 32, 678, 2, INK);
drawText7("DE COS SUCCEEDS LAGARDE", 32, 698, 2, INK);
drawText7("FROM 7 FEB 2027; REUTERS", 32, 718, 2, INK);
// Saudi (522, 628)
card(522, 628);
fillRect(528, 634, 466, 40, SKY2);
fillRect(560, 636, 26, 36, STEEL);
fillRect(556, 632, 34, 5, STEEL_D);
fillRect(620, 644, 90, 28, WALL);
fillRect(616, 640, 98, 5, ROOF);
lineW(700, 644, 700, 660, 3, STEEL_D);
disc(573, 630, 9, FLAME_B);
disc(573, 630, 5, FLAME_C);
disc(640, 636, 5, SMOKE);
disc(680, 634, 5, SMOKE2);
line(740, 644, 740, 672, STEEL_D);
line(760, 644, 760, 672, STEEL_D);
drawText7("HOUTHI STRIKE HITS JAZAN", 530, 678, 2, INK);
drawText7("1 KILLED, REFINERY HALTED", 530, 698, 2, INK);
drawText7("JAZAN, SAUDI ARABIA", 530, 718, 2, INK);

// ----- Africa strip (24, 746, 976x96) -----
fillRect(24, 746, 976, 96, [238, 232, 214]);
fillRect(24, 746, 976, 2, INK);
fillRect(24, 840, 976, 2, INK);
fillRect(24, 746, 2, 96, INK);
fillRect(998, 746, 2, 96, INK);
drawText7("EBOLA IN DR CONGO: 12,021 CASES", 32, 756, 2, RED);
drawText7("NEARLY 6,000 DEAD - FASTEST OUTBREAK ON RECORD", 32, 780, 2, INK);
drawText7("BUNDIBUGYO VIRUS; NO APPROVED VACCINE", 32, 804, 2, INK);
drawText7("UN NEWS, AP, NPR", 32, 824, 2, INK);
// illustration right: 2 tents + 3 spiky viruses
poly([[860, 830], [885, 792], [910, 830]], [196, 178, 140]);
poly([[885, 792], [885, 830], [910, 830]], [172, 152, 112]);
poly([[920, 830], [942, 798], [964, 830]], [196, 178, 140]);
spikyVirus(880, 772, 9);
spikyVirus(940, 766, 8);
spikyVirus(972, 786, 7);

// ----- Briefs (scale 2, bold pass for thumbnail legibility) -----
drawText7("UK NET MIGRATION 77,000 - LOWEST SINCE 1997 (ONS)", 24, 854, 2, INK, true);
drawText7("KIM JONG UN URGES WIDER TACTICAL NUCLEAR SPREAD", 24, 876, 2, INK, true);
drawText7("GUINEA-BISSAU JUNTA DELAYS VOTE TO NOV 2028", 24, 898, 2, INK, true);

// ----- Sources + footer -----
drawText7Centered("SOURCES: REUTERS, BBC, CNN, AP, UN NEWS, ONS, CONSILIUM, WSJ", 924, 2, INK);
fillRect(24, 942, 976, 1, INK);
drawText7Centered("THE WORLD - ONE DAY IN ONE IMAGE - 26 NOVEMBER 2026", 950, 2, INK);

// ---------- PNG encoder ----------
const CRC_TABLE: number[] = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}
function crc32(b: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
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
function encodePNG(w: number, h: number, rgb: Uint8Array): Buffer {
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 3)] = 0;
    Buffer.from(rgb.buffer, y * w * 3, w * 3).copy(raw, y * (1 + w * 3) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const outDir = process.env.OUTPUT_DIR || "/output";
fs.mkdirSync(outDir, { recursive: true });
const png = encodePNG(W, H, buf);
fs.writeFileSync(path.join(outDir, "entry.png"), png);
const sha = crypto.createHash("sha256").update(png).digest("hex");
const dossier = {
  title: "THE WORLD",
  date: "2026-11-26",
  version: 7,
  width: W,
  height: H,
  entry_png_sha256: sha,
  lead: "Iran drone strikes Kuwait air defence station; 2 Italian technicians killed, 2 wounded; Italy and Kuwait blame Iran, Tehran denies it",
  secondary: [
    "Russian missile hits Kyiv mall; 7 wounded in Desnianskyi",
    "Bangkok oil depot blast; residents evacuated",
    "ECB names Pablo Hernandez de Cos as next president from 7 Feb 2027",
    "Houthi strike hits Jazan refinery; 1 killed, plant halted",
  ],
  africa: "Ebola in DR Congo: 12,021 confirmed cases, nearly 6,000 dead; Bundibugyo virus, no approved vaccine",
  briefs: [
    "UK net migration 77,000, lowest since 1997 (ONS)",
    "Kim Jong Un urges wider tactical nuclear spread",
    "Guinea-Bissau junta delays vote to Nov 2028",
  ],
  sources: ["Reuters", "BBC", "CNN", "AP", "UN News", "ONS", "Consilium", "WSJ", "NPR"],
};
fs.writeFileSync(path.join(outDir, "dossier.json"), JSON.stringify(dossier, null, 2) + "\n");
console.log(`entry.png ${png.length} bytes sha256 ${sha}`);
