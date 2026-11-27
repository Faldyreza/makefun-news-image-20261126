// news-image-20261126 v3 — "THE WORLD", Thursday 26 November 2026.
// Fresh build from DESIGN.md + v2 run log. Software rasteriser + own 7x9
// bitmap font + own PNG encoder. Node 22 stdlib only, no network at run
// time, deterministic (same bytes every run), never touches /output itself.
import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";
import * as crypto from "node:crypto";

const W = 1024;
const H = 1024;
const outDir = process.env.OUTPUT_DIR || "/output";

// ---------- palette ----------
type Color = [number, number, number];
const PAPER: Color = [245, 240, 227];
const INK: Color = [22, 21, 19];
const RED: Color = [179, 38, 30];
const GREY: Color = [96, 92, 84];
const NIGHT1: Color = [26, 36, 64];
const NIGHT2: Color = [20, 28, 51];
const NIGHT3: Color = [15, 22, 38];
const SKYLINE: Color = [12, 18, 32];
const WINDOW: Color = [247, 201, 72];
const DISH: Color = [232, 217, 160];
const MOON: Color = [233, 226, 198];
const EXP_RED: Color = [210, 60, 30];
const EXP_ORANGE: Color = [240, 125, 26];
const EXP_YELLOW: Color = [255, 210, 62];
const EXP_CORE: Color = [255, 243, 176];
const SMOKE: Color = [138, 143, 152];
const SMOKE_D: Color = [110, 115, 126];
const WHITE: Color = [250, 248, 242];
const GREEN: Color = [30, 107, 58];
const GREEN_D: Color = [22, 80, 44];
const EURO_BG: Color = [223, 232, 242];
const EURO_STONE: Color = [90, 107, 125];
const EURO_LIGHT: Color = [238, 242, 246];
const BLUE_DOT: Color = [37, 82, 160];
const FLAME_RED: Color = [198, 44, 22];
const FLAME_OR: Color = [238, 118, 20];
const FLAME_Y: Color = [255, 196, 40];
const TOWER: Color = [52, 56, 66];

// ---------- canvas ----------
const img = new Uint8Array(W * H * 3);
for (let i = 0; i < W * H; i++) {
  img[i * 3] = PAPER[0];
  img[i * 3 + 1] = PAPER[1];
  img[i * 3 + 2] = PAPER[2];
}
function px(x: number, y: number, c: Color): void {
  const xi = Math.round(x);
  const yi = Math.round(y);
  if (xi < 0 || yi < 0 || xi >= W || yi >= H) return;
  const o = (yi * W + xi) * 3;
  img[o] = c[0];
  img[o + 1] = c[1];
  img[o + 2] = c[2];
}
function fillRect(x: number, y: number, w: number, h: number, c: Color): void {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(W, Math.ceil(x + w));
  const y1 = Math.min(H, Math.ceil(y + h));
  for (let yy = y0; yy < y1; yy++)
    for (let xx = x0; xx < x1; xx++) px(xx, yy, c);
}
function ellipse(cx: number, cy: number, rx: number, ry: number, c: Color): void {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    const t = (y - cy) / ry;
    if (t < -1 || t > 1) continue;
    const dx = rx * Math.sqrt(1 - t * t);
    fillRect(cx - dx, y, dx * 2 + 1, 1, c);
  }
}
function disc(cx: number, cy: number, r: number, c: Color): void {
  ellipse(cx, cy, r, r, c);
}
function line(x0: number, y0: number, x1: number, y1: number, c: Color, th = 1): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const n = Math.max(Math.abs(dx), Math.abs(dy), 1);
  for (let i = 0; i <= n; i++) {
    const x = x0 + (dx * i) / n;
    const y = y0 + (dy * i) / n;
    disc(x, y, th / 2, c);
  }
}
function poly(pts: Array<[number, number]>, c: Color): void {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [, y] of pts) {
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  for (let y = Math.ceil(minY); y <= Math.floor(maxY); y++) {
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[(i + 1) % pts.length];
      if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
        xs.push(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const a = Math.ceil(xs[k]);
      const b = Math.floor(xs[k + 1]);
      if (b >= a) fillRect(a, y, b - a + 1, 1, c);
    }
  }
}
// Jagged irregular starburst: alternating outer spikes (uneven lengths) and
// deep valleys, so it reads as an explosion, never as a round sun disc.
function starburst(
  cx: number,
  cy: number,
  spikes: number[],
  rot: number,
  c: Color
): void {
  const pts: Array<[number, number]> = [];
  const n = spikes.length;
  for (let i = 0; i < n * 2; i++) {
    const ang = rot + (i * Math.PI) / n;
    const r = i % 2 === 0 ? spikes[i / 2] : spikes[Math.floor(i / 2)] * 0.52;
    pts.push([cx + r * Math.cos(ang), cy + r * Math.sin(ang)]);
  }
  poly(pts, c);
}

// ---------- deterministic pseudo-random (fixed seed) ----------
let seed = 20261126;
function rnd(): number {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
}

// ---------- 7x9 bitmap font (own design) ----------
const FONT: Record<string, string[]> = {
  A: ["..##...",".##.##.","##...##","##...##","#######","##...##","##...##","##...##","##...##"],
  B: ["######.","##...##","##...##","##...##","######.","##...##","##...##","##...##","######."],
  C: [".#####.","##...##","##.....","##.....","##.....","##.....","##.....","##...##",".#####."],
  D: ["#####..","##..##.","##...##","##...##","##...##","##...##","##...##","##..##.","#####.."],
  E: ["#######","##.....","##.....","##.....","#####..","##.....","##.....","##.....","#######"],
  F: ["#######","##.....","##.....","##.....","#####..","##.....","##.....","##.....","##....."],
  G: [".#####.","##...##","##.....","##.....","##..###","##...##","##...##","##...##",".#####."],
  H: ["##...##","##...##","##...##","##...##","#######","##...##","##...##","##...##","##...##"],
  I: [".#####.","...##..","...##..","...##..","...##..","...##..","...##..","...##..",".#####."],
  J: ["..####.","....##.","....##.","....##.","....##.","....##.","##..##.","##..##.",".####.."],
  K: ["##...##","##..##.","##.##..","####...","###....","##.##..","##..##.","##...##","##...##"],
  L: ["##.....","##.....","##.....","##.....","##.....","##.....","##.....","##.....","#######"],
  M: ["##...##","###.###","#######","#######","##.#.##","##...##","##...##","##...##","##...##"],
  N: ["##...##","###..##","####.##","##.####","##..###","##...##","##...##","##...##","##...##"],
  O: [".#####.","##...##","##...##","##...##","##...##","##...##","##...##","##...##",".#####."],
  P: ["######.","##...##","##...##","##...##","######.","##.....","##.....","##.....","##....."],
  Q: [".#####.","##...##","##...##","##...##","##...##","##..###","##...##","##..##.",".###.##"],
  R: ["######.","##...##","##...##","##...##","######.","##.##..","##..##.","##...##","##...##"],
  S: [".#####.","##...##","##.....","##.....",".####..",".....##",".....##","##...##",".#####."],
  T: ["#######","...##..","...##..","...##..","...##..","...##..","...##..","...##..","...##.."],
  U: ["##...##","##...##","##...##","##...##","##...##","##...##","##...##","##...##",".#####."],
  V: ["##...##","##...##","##...##","##...##","##...##","##...##",".##.##.",".##.##.","..###.."],
  W: ["##...##","##...##","##...##","##...##","##.#.##","##.#.##","#######","#######",".##.##."],
  X: ["##...##","##...##",".##.##.","..###..","..###..","..###..",".##.##.","##...##","##...##"],
  Y: ["##...##","##...##",".##.##.","..###..","...##..","...##..","...##..","...##..","...##.."],
  Z: ["#######",".....##","....##.","...##..","..##...",".##....","##.....","##.....","#######"],
  a: [".......",".......",".......",".####..","....##.",".#####.","##..##.","##..##.",".####.."],
  b: ["##.....","##.....","##.....","####...","##..##.","##...##","##...##","##...##","####..."],
  c: [".......",".......",".......",".####..","##...##","##.....","##.....","##...##",".####.."],
  d: [".....##",".....##",".....##",".####.#","##..##.","##..##.","##..##.","##..##.",".####.#"],
  e: [".......",".......",".......",".####..","##..##.","######.","##.....","##..##.",".####.."],
  f: ["...##..","..##...","..##...",".####..","..##...","..##...","..##...","..##...","..##..."],
  g: [".......",".......",".......",".####.#","##..##.","##..##.","##..##.",".####.#","..###.."],
  h: ["##.....","##.....","##.....","####...","##..##.","##...##","##...##","##...##","##...##"],
  i: [".......","..##...",".......",".###...","..##...","..##...","..##...","..##...",".###..."],
  j: ["....##.",".......","...##..","...##..","...##..","...##..","...##..","##.##..",".##...."],
  k: ["##.....","##.....","##.....","##..##.","##.##..","####...","##.##..","##..##.","##..##."],
  l: ["..##...","..##...","..##...","..##...","..##...","..##...","..##...","..##...","..##..."],
  m: [".......",".......",".......","##.##..","#######","##.#.##","##.#.##","##.#.##","##.#.##"],
  n: [".......",".......",".......","####...","##..##.","##...##","##...##","##...##","##...##"],
  o: [".......",".......",".......",".####..","##..##.","##..##.","##..##.","##..##.",".####.."],
  p: [".......",".......",".......","####...","##..##.","##..##.","##..##.","####...","##....."],
  q: [".......",".......",".......",".####.#","##..##.","##..##.","##..##.",".####.#",".....##"],
  r: [".......",".......",".......","##.##..","###....","##.....","##.....","##.....","##....."],
  s: [".......",".......",".......",".####..","##.....",".###...","....##.","##..##.",".###..."],
  t: ["..##...","..##...",".####..","..##...","..##...","..##...","..##...","..##...","...##.."],
  u: [".......",".......",".......","##..##.","##..##.","##..##.","##..##.","##..##.",".####.."],
  v: [".......",".......",".......","##..##.","##..##.","##..##.","##..##.",".##.##.","..##..."],
  w: [".......",".......",".......","##.#.##","##.#.##","##.#.##","#######","#######",".##.##."],
  x: [".......",".......",".......","##..##.",".##.##.","..##...",".##.##.","##..##.","##..##."],
  y: [".......",".......",".......","##..##.","##..##.","##..##.",".##.##.","..##...","..##..."],
  z: [".......",".......",".......","######.","....##.","...##..","..##...",".##....","######."],
  "0": [".#####.","##...##","##..###","##.####","####.##","###..##","##...##","##...##",".#####."],
  "1": ["...##..","..###..","...##..","...##..","...##..","...##..","...##..","...##..",".#####."],
  "2": [".####..","##..##.","....##.","...##..","..##...",".##....","##.....","##.....","#######"],
  "3": ["#####..","....##.","....##.","...##..","..###..","....##.","....##.","##..##.",".####.."],
  "4": ["...##..","..###..",".####..","##.##..","#######","...##..","...##..","...##..","...##.."],
  "5": ["#######","##.....","##.....","#####..","....##.","....##.","##..##.","##..##.",".####.."],
  "6": [".####..","##.....","##.....","#####..","##..##.","##...##","##...##","##...##",".####.."],
  "7": ["#######","....##.","...##..","...##..","..##...","..##...","..##...","..##...","..##..."],
  "8": [".####..","##..##.","##..##.",".####..","##..##.","##..##.","##..##.","##..##.",".####.."],
  "9": [".####..","##..##.","##..##.","##..##.",".#####.","....##.","....##.","....##.",".####.."],
  " ": [".......",".......",".......",".......",".......",".......",".......",".......","......."],
  ".": [".......",".......",".......",".......",".......",".......",".......","..##...","..##..."],
  ",": [".......",".......",".......",".......",".......",".......",".......","..##...",".##...."],
  "-": [".......",".......",".......",".......","#####..",".......",".......",".......","......."],
  "—": [".......",".......",".......",".......","#######",".......",".......",".......","......."],
  ":": [".......",".......","..##...",".......",".......",".......","..##...","..##...","......."],
  ";": [".......",".......","..##...",".......",".......",".......","..##...","..##...",".##...."],
  "!": ["..##...","..##...","..##...","..##...","..##...","..##...","..##...",".......","..##..."],
  "?": [".####..","##..##.","....##.","...##..","..##...","..##...",".......","..##...","..##..."],
  "/": ["....##.","....##.","...##..","...##..","..##...","..##...",".##....",".##....","##....."],
  "(": ["...##..","..##...",".##....",".##....",".##....",".##....",".##....","..##...","...##.."],
  ")": ["..##...","...##..","....##.","....##.","....##.","....##.","....##.","...##..","..##..."],
  "%": ["##...##","##..##.","....##.","...##..","..##...",".##....","##..##.","##...##","##...##"],
  "'": ["..##...","..##...",".......",".......",".......",".......",".......",".......","......."],
  "+": [".......",".......","...##..","...##..",".#####.","...##..","...##..",".......","......."],
};
function textWidth(s: string, scale: number): number {
  return s.length * 8 * scale - scale;
}
function drawText(
  x: number,
  y: number,
  s: string,
  scale: number,
  c: Color,
  align: "left" | "center" | "right" = "left"
): void {
  let x0 = x;
  if (align === "center") x0 = x - textWidth(s, scale) / 2;
  if (align === "right") x0 = x - textWidth(s, scale);
  let cx = x0;
  for (const ch of s) {
    const g = FONT[ch];
    if (g) {
      for (let r = 0; r < 9; r++) {
        const row = g[r];
        for (let col = 0; col < 7; col++) {
          if (row[col] === "#") fillRect(cx + col * scale, y + r * scale, scale, scale, c);
        }
      }
    }
    cx += 8 * scale;
  }
}

// ---------- PNG encoder (own, deterministic) ----------
const CRC_TABLE: number[] = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}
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

// ---------- layout ----------
const MX = 24; // left margin
const RX = 1000; // right edge
const CW = RX - MX; // 976 content width

// Frame
fillRect(8, 8, 1008, 6, INK);
fillRect(8, 1010, 1008, 6, INK);
fillRect(8, 8, 6, 1008, INK);
fillRect(1010, 8, 6, 1008, INK);

// Masthead
drawText(512, 16, "THE WORLD", 9, INK, "center");
// Dateline
drawText(MX, 105, "THURSDAY, 26 NOVEMBER 2026", 2, INK, "left");
drawText(RX, 105, "IN ONE IMAGE", 2, RED, "right");
// Rule
fillRect(MX, 129, CW, 3, INK);

// ---------- lead scene: Kuwait night, air-defence station under attack ----------
// Sky bands
fillRect(MX, 136, CW, 50, NIGHT1);
fillRect(MX, 186, CW, 50, NIGHT2);
fillRect(MX, 236, CW, 45, NIGHT3);
// Stars (deterministic)
for (let i = 0; i < 60; i++) {
  const sx = MX + 8 + Math.floor(rnd() * (CW - 16));
  const sy = 140 + Math.floor(rnd() * 90);
  if (sx > 780 && sy > 150 && sy < 270) continue; // keep explosion zone clear
  px(sx, sy, [200, 205, 220]);
  if (rnd() > 0.6) px(sx + 1, sy, [200, 205, 220]);
}
// Moon, small, top right
disc(948, 162, 20, MOON);
disc(942, 158, 4, [200, 194, 168]);
disc(954, 168, 3, [200, 194, 168]);
// Radar dishes (3, tall poles, full dishes)
function dish(cx: number, cy: number, rx: number, ry: number): void {
  fillRect(cx - 2, cy + 4, 4, 281 - cy - 4, INK);
  ellipse(cx, cy, rx, ry, DISH);
  line(cx - rx + 4, cy, cx + rx - 4, cy, [160, 140, 90], 2);
  line(cx, cy - ry + 3, cx, cy + ry - 3, [160, 140, 90], 2);
  disc(cx, cy, 3, RED);
}
dish(98, 196, 36, 15);
dish(218, 208, 29, 12);
dish(322, 216, 23, 10);
// City skyline along the bottom
const buildings: Array<[number, number, number]> = [
  [360, 34, 26], [398, 26, 18], [428, 40, 24], [472, 22, 16],
  [498, 34, 22], [524, 18, 14], [546, 28, 20], [580, 20, 16],
  [604, 30, 18], [628, 16, 14], [648, 26, 18], [700, 20, 14],
  [724, 30, 18], [758, 18, 14],
];
for (const [bx, bw, bh] of buildings) {
  fillRect(bx, 281 - bh, bw, bh, SKYLINE);
  for (let wy = 281 - bh + 4; wy < 277; wy += 7)
    for (let wx = bx + 4; wx < bx + bw - 3; wx += 7) {
      if (rnd() > 0.45) fillRect(wx, wy, 2, 3, WINDOW);
    }
}
// Drones with rotors and nav lights
function drone(cx: number, cy: number): void {
  ellipse(cx - 16, cy - 14, 20, 4, [120, 125, 135]);
  ellipse(cx + 16, cy - 14, 20, 4, [120, 125, 135]);
  line(cx - 16, cy - 12, cx - 8, cy - 2, INK, 2);
  line(cx + 16, cy - 12, cx + 8, cy - 2, INK, 2);
  fillRect(cx - 24, cy - 3, 48, 9, [40, 42, 48]);
  disc(cx - 22, cy + 1, 3, [255, 60, 40]);
  disc(cx + 22, cy + 1, 3, [60, 255, 120]);
  disc(cx, cy + 10, 3, EXP_ORANGE);
}
drone(520, 172);
drone(706, 192);
// ---- Explosion: irregular jagged starburst, NOT a round disc ----
// Smoke first (behind), upper-left of the blast
ellipse(786, 168, 24, 11, SMOKE);
ellipse(812, 156, 20, 9, SMOKE_D);
ellipse(758, 186, 18, 9, SMOKE_D);
// Asymmetric debris chunks flying off the blast
const debris: Array<[number, number, number, Color]> = [
  [742, 196, 9, [60, 58, 54]],
  [716, 226, 7, EXP_ORANGE],
  [768, 268, 8, [60, 58, 54]],
  [742, 252, 6, EXP_RED],
  [928, 176, 8, EXP_ORANGE],
  [952, 214, 6, [60, 58, 54]],
  [916, 262, 7, EXP_RED],
  [872, 152, 6, EXP_YELLOW],
  [700, 168, 5, EXP_YELLOW],
];
for (const [dx, dy, s, dc] of debris) {
  poly([[dx, dy - s], [dx + s, dy + s * 0.6], [dx - s, dy + s * 0.7]], dc);
}
// Sparks radiating out
const sparks: Array<[number, number, number, number]> = [
  [800, 200, 772, 188], [806, 186, 786, 164], [836, 176, 838, 150],
  [872, 168, 888, 146], [906, 188, 930, 172], [918, 214, 942, 206],
  [912, 244, 936, 252], [884, 262, 892, 282], [822, 258, 806, 276],
  [788, 232, 764, 238],
];
for (const [x0, y0, x1, y1] of sparks) line(x0, y0, x1, y1, EXP_YELLOW, 2);
// Layered jagged burst (uneven spike lengths, different rotation per layer)
starburst(856, 228, [56, 33, 52, 30, 58, 36, 50, 28, 54, 34, 48, 30, 55, 32], 0.12, EXP_RED);
starburst(856, 228, [40, 24, 38, 22, 41, 26, 36, 20, 39, 23, 35, 21, 38, 22], 0.55, EXP_ORANGE);
starburst(856, 228, [24, 13, 22, 12, 25, 14, 21, 11, 23, 13, 20, 12, 22, 11], 0.9, EXP_YELLOW);
poly([[848, 214], [862, 208], [872, 220], [866, 234], [852, 236], [844, 224]], EXP_CORE);
// Caption band
fillRect(MX, 281, CW, 24, INK);
drawText(512, 287, "KUWAIT CITY — AIR-DEFENCE STATION UNDER ATTACK", 2, WHITE, "center");

// Kicker + headline
drawText(512, 313, "KUWAIT", 3, RED, "center");
drawText(512, 346, "IRANIAN DRONES KILL", 5, INK, "center");
drawText(512, 393, "TWO ITALIANS IN KUWAIT", 5, INK, "center");
// Lead facts
drawText(512, 446, "Rheinmetall technicians die at air-defence station", 2, INK, "center");
drawText(512, 466, "Italy and Kuwait blame Iran; Tehran denies it", 2, INK, "center");
drawText(512, 486, "Two more wounded by falling debris", 2, INK, "center");
// Rule
fillRect(MX, 512, CW, 2, INK);

// ---------- secondary row ----------
const COLS: Array<[number, string]> = [
  [MX, "UKRAINE"],
  [356, "SAUDI ARABIA"],
  [688, "EUROPE"],
];
for (const [cx0, label] of COLS) drawText(cx0, 522, label, 2, RED, "left");

// Ukraine illustration: night city, missile streak, small jagged blast
fillRect(24, 546, 312, 76, NIGHT2);
for (let i = 0; i < 18; i++) {
  px(30 + Math.floor(rnd() * 300), 550 + Math.floor(rnd() * 30), [200, 205, 220]);
}
const ukB: Array<[number, number, number]> = [[30, 40, 34], [74, 30, 26], [108, 48, 40], [160, 26, 22], [190, 44, 36], [238, 30, 24], [272, 38, 30], [310, 24, 18]];
for (const [bx, bw, bh] of ukB) {
  fillRect(bx, 622 - bh, bw, bh, SKYLINE);
  for (let wy = 622 - bh + 4; wy < 618; wy += 7)
    for (let wx = bx + 4; wx < bx + bw - 3; wx += 7)
      if (rnd() > 0.5) fillRect(wx, wy, 2, 3, WINDOW);
}
line(52, 556, 138, 592, [220, 225, 235], 2);
line(60, 560, 138, 592, EXP_YELLOW, 2);
starburst(150, 598, [17, 9, 15, 8, 16, 10, 14, 8], 0.3, EXP_ORANGE);
starburst(150, 598, [10, 5, 9, 5, 10, 6, 8, 5], 0.8, EXP_YELLOW);
ellipse(168, 580, 12, 5, SMOKE);
ellipse(180, 574, 9, 4, SMOKE_D);

// Saudi illustration: refinery with a BIG flame
fillRect(356, 546, 312, 76, NIGHT3);
// Refinery towers + pipes
fillRect(380, 578, 14, 44, TOWER);
fillRect(404, 566, 12, 56, TOWER);
fillRect(620, 574, 14, 48, TOWER);
fillRect(640, 584, 10, 38, TOWER);
fillRect(380, 592, 274, 4, TOWER);
fillRect(404, 580, 220, 3, [70, 74, 86]);
// Smoke above the flame
ellipse(500, 556, 22, 8, SMOKE);
ellipse(524, 548, 17, 7, SMOKE_D);
ellipse(478, 562, 14, 6, SMOKE_D);
// BIG flame: tall layered tongues, base at the bottom, tip near the top
poly([[470, 622], [478, 566], [492, 546], [506, 566], [516, 622]], FLAME_RED);
poly([[480, 622], [486, 578], [496, 560], [506, 578], [510, 622]], FLAME_OR);
poly([[488, 622], [492, 590], [497, 578], [502, 590], [504, 622]], FLAME_Y);
poly([[528, 622], [534, 592], [542, 580], [550, 592], [554, 622]], FLAME_OR);
poly([[536, 622], [540, 600], [544, 592], [548, 600], [550, 622]], FLAME_Y);
// Europe illustration: ECB-style classical building
fillRect(688, 546, 312, 76, EURO_BG);
poly([[748, 584], [844, 556], [940, 584]], EURO_STONE);
disc(844, 572, 8, BLUE_DOT);
fillRect(748, 584, 192, 6, EURO_STONE);
for (const px0 of [762, 800, 838, 876, 914]) fillRect(px0, 590, 12, 24, EURO_LIGHT);
fillRect(748, 614, 192, 4, EURO_STONE);
fillRect(740, 618, 208, 4, [200, 208, 218]);

// Secondary headlines (scale 3, 3 lines) + facts (scale 2)
drawText(24, 628, "MISSILES HIT", 3, INK, "left");
drawText(24, 656, "KYIV SHOPPING", 3, INK, "left");
drawText(24, 684, "CENTRE", 3, INK, "left");
drawText(24, 717, "Seven wounded in", 2, INK, "left");
drawText(24, 736, "overnight strike;", 2, INK, "left");
drawText(24, 755, "two in serious", 2, INK, "left");
drawText(24, 774, "condition", 2, INK, "left");

drawText(356, 628, "HOUTHI STRIKE", 3, INK, "left");
drawText(356, 656, "HITS JAZAN", 3, INK, "left");
drawText(356, 684, "REFINERY", 3, INK, "left");
drawText(356, 717, "One worker killed;", 2, INK, "left");
drawText(356, 736, "operations halted", 2, INK, "left");

drawText(688, 628, "DE COS LEADS", 3, INK, "left");
drawText(688, 656, "ECB, SUCCEEDS", 3, INK, "left");
drawText(688, 684, "LAGARDE", 3, INK, "left");
drawText(688, 717, "Spaniard to succeed", 2, INK, "left");
drawText(688, 736, "Lagarde in February", 2, INK, "left");
// Rule
fillRect(MX, 800, CW, 2, INK);

// ---------- Africa strip — LARGER (240x76 illustration) ----------
fillRect(24, 810, 240, 76, GREEN);
fillRect(24, 810, 240, 76, GREEN);
poly([[52, 878], [86, 828], [120, 878]], WHITE);
fillRect(82, 846, 8, 20, RED);
fillRect(75, 852, 22, 8, RED);
// Spiky virus dots, bigger and clearly round-spiky (not stars)
function virus(cx: number, cy: number, r: number): void {
  for (let a = 0; a < 8; a++) {
    const ang = (a * Math.PI) / 4;
    line(cx + r * 0.8 * Math.cos(ang), cy + r * 0.8 * Math.sin(ang), cx + (r + 7) * Math.cos(ang), cy + (r + 7) * Math.sin(ang), EXP_RED, 2);
  }
  disc(cx, cy, r, EXP_RED);
  disc(cx - 3, cy - 3, 2, [255, 120, 100]);
}
virus(168, 838, 11);
virus(208, 862, 13);
virus(150, 868, 8);
drawText(276, 814, "AFRICA", 2, RED, "left");
drawText(276, 838, "EBOLA CASES PASS 12,000", 3, INK, "left");
drawText(276, 870, "Fastest-growing outbreak; nearly 6,000 dead", 2, INK, "left");
// Rule
fillRect(MX, 894, CW, 2, INK);

// ---------- briefs ----------
const BRIEFS: Array<[Color, string]> = [
  [[37, 82, 160], "UK — Net migration falls to 77,000, lowest since 1997"],
  [[238, 118, 20], "THAILAND — Blast at Bangkok oil depot; residents evacuated"],
  [[30, 107, 58], "NORTH KOREA — Kim urges wider tactical nuclear deployment"],
  [[128, 60, 160], "GUINEA-BISSAU — Junta delays elections until November 2028"],
];
let by = 902;
for (const [sq, text] of BRIEFS) {
  fillRect(MX, by + 3, 12, 12, sq);
  drawText(44, by, text, 2, INK, "left");
  by += 20;
}
// Sources — separated by a clear 8 px gap from the last brief line
drawText(MX, 988, "Sources: Reuters / BBC / CNN / ONS / UN News / AP", 2, GREY, "left");

// ---------- write outputs ----------
const png = encodePNG(W, H, img);
const sha = crypto.createHash("sha256").update(png).digest("hex");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "entry.png"), png);
const dossier = {
  title: "THE WORLD",
  date: "2026-11-26",
  version: "v3",
  width: W,
  height: H,
  bytes: png.length,
  entry_png_sha256: sha,
  facts: [
    "Lead: Iranian drones strike Kuwait air-defence station; two Italian Rheinmetall technicians killed, two more wounded by falling debris; Italy and Kuwait blame Iran, Tehran denies it.",
    "Ukraine: Russian missile hits shopping centre in Desnianskyi, Kyiv; seven wounded, two in serious condition.",
    "Saudi Arabia: Houthi strike hits Jazan refinery; one worker killed, operations halted.",
    "Europe: Pablo Hernandez de Cos to lead ECB, succeeding Christine Lagarde in February 2027.",
    "Africa: Ebola outbreak in DR Congo passes 12,000 confirmed cases, nearly 6,000 dead; fastest-growing outbreak on record.",
    "Briefs: UK net migration 77,000 (lowest since 1997 ex-pandemic); Bangkok oil depot blast, residents evacuated; Kim Jong Un urges wider tactical nuclear deployment; Guinea-Bissau junta delays elections to November 2028.",
  ],
};
fs.writeFileSync(path.join(outDir, "dossier.json"), JSON.stringify(dossier, null, 2) + "\n");
console.log(JSON.stringify({ outDir, bytes: png.length, sha256: sha }));
