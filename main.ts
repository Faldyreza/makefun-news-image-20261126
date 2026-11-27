// THE WORLD — Thursday, 26 November 2026
// A program that draws one newspaper front page summing up the world's news
// of 26 November 2026. Node 22 stdlib only, no network at run time.
// Writes /output/entry.png (1024x1024) and /output/dossier.json, byte-identical
// on every run.
//
// Facts (all events of 26 Nov 2026, verified from Reuters / BBC / CNN / ONS /
// UN News on 27 Nov 2026; see dossier.json for the source list):
//   LEAD  Iranian drones struck a Kuwaiti air-defence station; two Italian
//         Rheinmetall technicians killed, two more wounded. Italy and Kuwait
//         blame Iran; Iran denies it.
//   KYIV  Russian ballistic missiles hit a Kyiv shopping centre overnight;
//         seven wounded, two seriously.
//   JAZAN Houthi strike on Saudi Arabia's Jazan refinery; one worker killed,
//         operations halted.
//   ECB   Eurozone leaders picked Pablo Hernandez de Cos to succeed Christine
//         Lagarde as European Central Bank president.
//   BRIEFS UK net migration 77,000; Bangkok oil-depot blast; Ebola cases in
//         DR Congo pass 12,000; Kim Jong Un urges wider tactical nuclear
//         deployment; Guinea-Bissau junta delays elections to Nov 2028.

import { mkdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { deflateSync } from "node:zlib";

const W = 1024;
const H = 1024;
const OUT = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

type RGB = [number, number, number];

const PAPER: RGB = [247, 242, 231];
const INK: RGB = [24, 24, 24];
const RED: RGB = [164, 30, 34];
const GREY: RGB = [110, 108, 100];
const NIGHT_TOP: RGB = [16, 29, 51];
const NIGHT_MID: RGB = [22, 38, 63];
const NIGHT_LOW: RGB = [27, 47, 76];
const MOON: RGB = [232, 228, 210];
const TOWER: RGB = [12, 21, 38];
const LIT: RGB = [242, 193, 78];
const GLOW_OUT: RGB = [124, 45, 18];
const GLOW_MID: RGB = [194, 65, 12];
const GLOW_IN: RGB = [245, 158, 11];
const GLOW_CORE: RGB = [253, 230, 138];
const SMOKE: RGB = [96, 96, 100];
const GROUND: RGB = [10, 17, 32];
const DUSK_TOP: RGB = [58, 63, 74];
const DUSK_MID: RGB = [107, 90, 74];
const DUSK_LOW: RGB = [138, 111, 82];
const SKYLINE: RGB = [28, 28, 34];
const ECB_BG: RGB = [223, 229, 234];
const ECB_STONE: RGB = [122, 134, 148];
const ECB_DARK: RGB = [90, 100, 112];
const WHITE: RGB = [245, 245, 240];

// ---------------------------------------------------------------- pixel core

const buf = new Uint8Array(W * H * 3);

function fillAll(c: RGB): void {
  for (let i = 0; i < W * H; i++) {
    buf[i * 3] = c[0];
    buf[i * 3 + 1] = c[1];
    buf[i * 3 + 2] = c[2];
  }
}

// Optional clip rectangle: scene drawing never leaks outside its box.
let clip: { x: number; y: number; w: number; h: number } | null = null;

function setPx(x: number, y: number, c: RGB): void {
  if (clip && (x < clip.x || y < clip.y || x >= clip.x + clip.w || y >= clip.y + clip.h)) return;
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  buf[i] = c[0];
  buf[i + 1] = c[1];
  buf[i + 2] = c[2];
}

function rect(x: number, y: number, w: number, h: number, c: RGB): void {
  let x0 = Math.max(0, Math.floor(x));
  let y0 = Math.max(0, Math.floor(y));
  let x1 = Math.min(W, Math.ceil(x + w));
  let y1 = Math.min(H, Math.ceil(y + h));
  if (clip) {
    x0 = Math.max(x0, clip.x);
    y0 = Math.max(y0, clip.y);
    x1 = Math.min(x1, clip.x + clip.w);
    y1 = Math.min(y1, clip.y + clip.h);
  }
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) {
      const i = (yy * W + xx) * 3;
      buf[i] = c[0];
      buf[i + 1] = c[1];
      buf[i + 2] = c[2];
    }
  }
}

function hline(x: number, y: number, len: number, c: RGB): void {
  rect(x, y, len, 1, c);
}

function vline(x: number, y: number, len: number, c: RGB): void {
  rect(x, y, 1, len, c);
}

function line(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
  let ax = Math.round(x0);
  let ay = Math.round(y0);
  const bx = Math.round(x1);
  const by = Math.round(y1);
  const dx = Math.abs(bx - ax);
  const dy = -Math.abs(by - ay);
  const sx = ax < bx ? 1 : -1;
  const sy = ay < by ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    setPx(ax, ay, c);
    if (ax === bx && ay === by) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      ax += sx;
    }
    if (e2 <= dx) {
      err += dx;
      ay += sy;
    }
  }
}

function circle(cx: number, cy: number, r: number, c: RGB): void {
  for (let dy = -r; dy <= r; dy++) {
    const dx = Math.floor(Math.sqrt(r * r - dy * dy));
    hline(cx - dx, cy + dy, dx * 2 + 1, c);
  }
}

function ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB): void {
  for (let dy = -ry; dy <= ry; dy++) {
    const t = 1 - (dy * dy) / (ry * ry);
    if (t < 0) continue;
    const dx = Math.floor(rx * Math.sqrt(t));
    hline(cx - dx, cy + dy, dx * 2 + 1, c);
  }
}

// Filled triangle via barycentric test inside its bounding box.
function tri(
  x0: number, y0: number,
  x1: number, y1: number,
  x2: number, y2: number,
  c: RGB,
): void {
  const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
  const maxX = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2)));
  const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
  const maxY = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
  const d = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
  if (d === 0) return;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const a = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / d;
      const b = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / d;
      const g = 1 - a - b;
      if (a >= 0 && b >= 0 && g >= 0) setPx(x, y, c);
    }
  }
}

// Even-odd scanline fill for a simple polygon.
function poly(pts: Array<[number, number]>, c: RGB): void {
  let minY = H;
  let maxY = -1;
  for (const [, y] of pts) {
    minY = Math.min(minY, Math.floor(y));
    maxY = Math.max(maxY, Math.ceil(y));
  }
  for (let y = Math.max(0, minY); y <= Math.min(H - 1, maxY); y++) {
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
      const xa = Math.max(0, Math.ceil(xs[k]));
      const xb = Math.min(W - 1, Math.floor(xs[k + 1]));
      if (xb >= xa) hline(xa, y, xb - xa + 1, c);
    }
  }
}

function mix(a: RGB, b: RGB, t: number): RGB {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

// Deterministic PRNG (mulberry32) — fixed seed, no Math.random anywhere.
function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- bitmap font
// 5x7 glyphs, authored for this page. "#" = ink pixel.

const FONT: Record<string, string[]> = {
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
  a: ["00000", "00000", "01110", "00001", "01111", "10001", "01111"],
  b: ["10000", "10000", "11110", "10001", "10001", "10001", "11110"],
  c: ["00000", "00000", "01110", "10001", "10000", "10001", "01110"],
  d: ["00001", "00001", "01111", "10001", "10001", "10001", "01111"],
  e: ["00000", "00000", "01110", "10001", "11111", "10000", "01110"],
  f: ["00110", "01001", "01000", "11110", "01000", "01000", "01000"],
  g: ["00000", "01111", "10001", "10001", "01111", "00001", "01110"],
  h: ["10000", "10000", "11110", "10001", "10001", "10001", "10001"],
  i: ["00100", "00000", "01100", "00100", "00100", "00100", "01110"],
  j: ["00010", "00000", "00110", "00010", "00010", "10010", "01100"],
  k: ["10000", "10000", "10010", "10100", "11000", "10100", "10010"],
  l: ["01100", "00100", "00100", "00100", "00100", "00100", "01110"],
  m: ["00000", "00000", "11010", "10101", "10101", "10101", "10101"],
  n: ["00000", "00000", "11110", "10001", "10001", "10001", "10001"],
  o: ["00000", "00000", "01110", "10001", "10001", "10001", "01110"],
  p: ["00000", "11110", "10001", "10001", "11110", "10000", "10000"],
  q: ["00000", "01111", "10001", "10001", "01111", "00001", "00001"],
  r: ["00000", "00000", "10110", "11001", "10000", "10000", "10000"],
  s: ["00000", "00000", "01111", "10000", "01110", "00001", "11110"],
  t: ["01000", "01000", "11100", "01000", "01000", "01001", "00110"],
  u: ["00000", "00000", "10001", "10001", "10001", "10011", "01101"],
  v: ["00000", "00000", "10001", "10001", "10001", "01010", "00100"],
  w: ["00000", "00000", "10001", "10101", "10101", "10101", "01010"],
  x: ["00000", "00000", "10001", "01010", "00100", "01010", "10001"],
  y: ["00000", "00000", "10001", "10001", "01111", "00001", "01110"],
  z: ["00000", "00000", "11111", "00010", "00100", "01000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ",": ["00000", "00000", "00000", "00000", "01100", "00100", "01000"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  ";": ["00000", "01100", "01100", "00000", "01100", "00100", "01000"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00110", "00100", "00000", "00100"],
  "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  "=": ["00000", "00000", "11111", "00000", "11111", "00000", "00000"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};

function textWidth(s: string, scale: number): number {
  if (s.length === 0) return 0;
  return s.length * 6 * scale - scale;
}

function drawGlyph(rows: string[], x: number, y: number, scale: number, c: RGB, bold: boolean): void {
  const px = Math.max(1, Math.round(scale));
  const off = bold ? Math.max(1, Math.round(scale * 0.18)) : 0;
  for (let r = 0; r < 7; r++) {
    for (let col = 0; col < 5; col++) {
      if (rows[r][col] !== "1") continue;
      const gx = Math.round(x + col * scale);
      const gy = Math.round(y + r * scale);
      rect(gx, gy, px, px, c);
      if (off > 0) rect(gx + off, gy, px, px, c);
    }
  }
}

function drawText(
  s: string,
  x: number,
  y: number,
  scale: number,
  c: RGB,
  opts?: { bold?: boolean; align?: "left" | "center" | "right" },
): void {
  let sx = x;
  if (opts?.align === "center") sx = x - textWidth(s, scale) / 2;
  if (opts?.align === "right") sx = x - textWidth(s, scale);
  let cx = sx;
  for (const ch of s) {
    const g = FONT[ch] ?? FONT["?"] ?? FONT[" "];
    if (ch !== " ") drawGlyph(g, cx, y, scale, c, opts?.bold ?? false);
    cx += 6 * scale;
  }
}

// Word-wrap into lines no wider than maxW px at the given scale.
function wrap(s: string, maxW: number, scale: number): string[] {
  const words = s.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? cur + " " + w : w;
    if (textWidth(t, scale) <= maxW) {
      cur = t;
    } else {
      if (cur) lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

// ---------------------------------------------------------------- scenes

const MX = 30; // page margin
const CW = W - 2 * MX; // content width = 964

function drawLeadScene(x: number, y: number, w: number, h: number): void {
  clip = { x, y, w, h };
  // Night sky in three bands, darker at the top.
  rect(x, y, w, Math.floor(h * 0.34), NIGHT_TOP);
  rect(x, y + Math.floor(h * 0.34), w, Math.floor(h * 0.33), NIGHT_MID);
  rect(x, y + Math.floor(h * 0.67), w, h - Math.floor(h * 0.67), NIGHT_LOW);

  // Stars — fixed seed, fixed positions.
  const rnd = mulberry32(20261126);
  for (let i = 0; i < 90; i++) {
    const sx = x + 8 + Math.floor(rnd() * (w - 16));
    const sy = y + 6 + Math.floor(rnd() * Math.floor(h * 0.55));
    const s = rnd() < 0.2 ? 2 : 1;
    rect(sx, sy, s, s, rnd() < 0.85 ? WHITE : LIT);
  }

  // Moon with a soft ring.
  circle(x + w - 130, y + 52, 34, mix(NIGHT_TOP, MOON, 0.25));
  circle(x + w - 130, y + 52, 26, MOON);
  circle(x + w - 138, y + 46, 5, mix(MOON, NIGHT_TOP, 0.35));
  circle(x + w - 122, y + 60, 4, mix(MOON, NIGHT_TOP, 0.3));

  // Kuwait Towers, left side: three slender towers with spheres.
  const gy = y + h; // ground line
  const tower = (tx: number, topY: number, r: number): void => {
    rect(tx - 5, topY + r, 10, gy - 22 - (topY + r), TOWER);
    circle(tx, topY, r, TOWER);
    // lit band around the sphere
    ellipse(tx, topY, r, Math.max(3, Math.floor(r * 0.3)), mix(TOWER, LIT, 0.55));
    for (let wy = topY + r + 14; wy < gy - 30; wy += 18) {
      rect(tx - 2, wy, 4, 6, LIT);
    }
  };
  tower(x + 120, y + 96, 30);
  tower(x + 190, y + 128, 21);
  tower(x + 250, y + 152, 15);

  // Radar / air-defence station, centre-right: pedestal + tilted dish.
  const bx = x + 640;
  const by = gy - 22;
  rect(bx - 70, by - 18, 140, 18, TOWER);
  rect(bx - 8, by - 66, 16, 48, TOWER);
  // dish: tilted ellipse with a rim
  ellipse(bx + 30, by - 78, 52, 20, [44, 62, 94]);
  ellipse(bx + 30, by - 78, 44, 14, [60, 84, 122]);
  line(bx + 8, by - 66, bx + 30, by - 78, [120, 140, 170]);
  // radar beam sweeping up-left
  line(bx + 30, by - 78, bx - 90, by - 150, mix(MOON, NIGHT_MID, 0.4));
  line(bx + 30, by - 78, bx - 60, by - 132, mix(MOON, NIGHT_MID, 0.25));
  // small antenna mast beside it
  vline(bx - 92, by - 96, 78, TOWER);
  circle(bx - 92, by - 98, 4, RED);

  // Drones in the sky: body, arms, rotors, lights.
  const drone = (dx: number, dy: number, s: number): void => {
    rect(dx - 7 * s, dy - 3 * s, 14 * s, 6 * s, [8, 12, 22]);
    line(dx - 11 * s, dy - 7 * s, dx + 11 * s, dy - 7 * s, [8, 12, 22]);
    line(dx - 11 * s, dy + 7 * s, dx + 11 * s, dy + 7 * s, [8, 12, 22]);
    hline(dx - 16 * s, dy - 8 * s, 10 * s, [200, 200, 200]);
    hline(dx + 6 * s, dy - 8 * s, 10 * s, [200, 200, 200]);
    hline(dx - 16 * s, dy + 8 * s, 10 * s, [200, 200, 200]);
    hline(dx + 6 * s, dy + 8 * s, 10 * s, [200, 200, 200]);
    rect(dx - 9 * s, dy - 1 * s, 3 * s, 2 * s, RED);
    rect(dx + 6 * s, dy - 1 * s, 3 * s, 2 * s, [80, 220, 120]);
  };
  drone(x + 420, y + 74, 1);
  drone(x + 540, y + 46, 1);
  drone(x + 700, y + 96, 1);

  // Explosion glow at the station base, kept inside the scene.
  const ex = bx + 60;
  const ey = by - 34;
  circle(ex, ey, 48, GLOW_OUT);
  circle(ex, ey, 32, GLOW_MID);
  circle(ex, ey, 18, GLOW_IN);
  circle(ex, ey, 8, GLOW_CORE);
  // smoke rising from it, clear of the dish
  ellipse(ex - 70, ey - 66, 26, 14, SMOKE);
  ellipse(ex - 44, ey - 90, 30, 15, mix(SMOKE, NIGHT_MID, 0.4));
  ellipse(ex - 8, ey - 112, 22, 12, mix(SMOKE, NIGHT_MID, 0.55));

  // Ground strip + low buildings.
  rect(x, gy - 22, w, 22, GROUND);
  rect(x + 320, gy - 44, 60, 22, TOWER);
  rect(x + 400, gy - 36, 44, 14, TOWER);
  rect(x + 830, gy - 40, 70, 18, TOWER);
  for (let wx = x + 326; wx < x + 376; wx += 12) rect(wx, gy - 38, 4, 5, LIT);
  for (let wx = x + 836; wx < x + 896; wx += 12) rect(wx, gy - 34, 4, 5, LIT);

  // Caption on the ground strip.
  drawText("KUWAIT CITY - AIR-DEFENCE STATION UNDER ATTACK", x + 14, gy - 18, 2, WHITE);
  clip = null;
}

function drawKyivScene(x: number, y: number, w: number, h: number): void {
  clip = { x, y, w, h };
  rect(x, y, w, Math.floor(h * 0.4), DUSK_TOP);
  rect(x, y + Math.floor(h * 0.4), w, Math.floor(h * 0.3), DUSK_MID);
  rect(x, y + Math.floor(h * 0.7), w, h - Math.floor(h * 0.7), DUSK_LOW);
  // skyline
  const gy = y + h;
  rect(x + 8, gy - 52, 34, 52, SKYLINE);
  rect(x + 48, gy - 38, 26, 38, SKYLINE);
  rect(x + 80, gy - 62, 30, 62, SKYLINE);
  rect(x + 116, gy - 44, 40, 44, SKYLINE);
  rect(x + 162, gy - 58, 28, 58, SKYLINE);
  rect(x + 196, gy - 40, 36, 40, SKYLINE);
  rect(x + 238, gy - 50, 30, 50, SKYLINE);
  rect(x + 274, gy - 34, 26, 34, SKYLINE);
  for (let wy = gy - 46; wy < gy - 8; wy += 12) {
    rect(x + 16, wy, 5, 6, LIT);
    rect(x + 88, wy, 5, 6, LIT);
    rect(x + 170, wy, 5, 6, LIT);
  }
  // missile streak + smoke plume over the shopping centre (right)
  line(x + 250, y + 8, x + 232, y + 44, WHITE);
  line(x + 252, y + 8, x + 234, y + 44, GLOW_IN);
  circle(x + 230, y + 48, 6, GLOW_IN);
  ellipse(x + 226, y + 34, 16, 22, mix(SMOKE, DUSK_TOP, 0.3));
  ellipse(x + 214, y + 12, 12, 16, mix(SMOKE, DUSK_TOP, 0.5));
  ellipse(x + 240, y + 62, 20, 12, SMOKE);
  // ground
  rect(x, gy - 6, w, 6, [16, 16, 20]);
  clip = null;
}

function drawJazanScene(x: number, y: number, w: number, h: number): void {
  clip = { x, y, w, h };
  rect(x, y, w, h, [26, 34, 51]);
  const rnd = mulberry32(77);
  for (let i = 0; i < 22; i++) {
    rect(x + 6 + Math.floor(rnd() * (w - 12)), y + 4 + Math.floor(rnd() * 30), 1, 1, WHITE);
  }
  const gy = y + h;
  // refinery towers + pipes
  rect(x + 30, gy - 70, 22, 70, [52, 60, 74]);
  rect(x + 60, gy - 52, 18, 52, [52, 60, 74]);
  rect(x + 86, gy - 62, 20, 62, [52, 60, 74]);
  rect(x + 200, gy - 58, 24, 58, [52, 60, 74]);
  rect(x + 232, gy - 44, 18, 44, [52, 60, 74]);
  hline(x + 30, gy - 40, 220, [90, 100, 116]);
  hline(x + 30, gy - 24, 220, [90, 100, 116]);
  vline(x + 130, gy - 62, 62, [90, 100, 116]);
  // flame on the middle tower
  tri(x + 56, gy - 52, x + 72, gy - 52, x + 64, gy - 84, GLOW_MID);
  tri(x + 59, gy - 52, x + 69, gy - 52, x + 64, gy - 74, GLOW_IN);
  tri(x + 61, gy - 52, x + 67, gy - 52, x + 64, gy - 64, GLOW_CORE);
  // smoke
  ellipse(x + 64, gy - 92, 18, 10, SMOKE);
  ellipse(x + 84, gy - 104, 14, 9, mix(SMOKE, [26, 34, 51], 0.4));
  // ground
  rect(x, gy - 6, w, 6, [12, 14, 22]);
  clip = null;
}

function drawEcbScene(x: number, y: number, w: number, h: number): void {
  clip = { x, y, w, h };
  rect(x, y, w, h, ECB_BG);
  const gy = y + h;
  // bank building: steps, columns, pediment
  rect(x + 24, gy - 10, w - 48, 10, ECB_DARK);
  rect(x + 34, gy - 18, w - 68, 8, ECB_STONE);
  const colW = 18;
  const gap = (w - 48 - 4 * colW) / 5;
  for (let i = 0; i < 4; i++) {
    const cx = x + 24 + gap + i * (colW + gap);
    rect(cx, gy - 58, colW, 40, ECB_STONE);
    rect(cx - 3, gy - 62, colW + 6, 4, ECB_DARK);
    rect(cx - 3, gy - 18, colW + 6, 4, ECB_DARK);
  }
  tri(x + 24, gy - 62, x + w - 24, gy - 62, x + w / 2, gy - 88, ECB_DARK);
  // euro mark on the pediment: circle + two bars
  const ex = Math.round(x + w / 2);
  const ey = Math.round(gy - 76);
  circle(ex, ey, 9, ECB_BG);
  for (let a = 0; a < 360; a += 6) {
    const rad = (a * Math.PI) / 180;
    const px = Math.round(ex + 8 * Math.cos(rad));
    const py = Math.round(ey + 8 * Math.sin(rad));
    if (px > ex + 1) setPx(px, py, ECB_DARK);
  }
  hline(ex - 9, ey - 2, 16, ECB_DARK);
  hline(ex - 9, ey + 2, 16, ECB_DARK);
  drawText("ECB", x + w / 2, y + 8, 3, ECB_DARK, { bold: true, align: "center" });
  clip = null;
}

// ---------------------------------------------------------------- the page

function drawPage(): void {
  fillAll(PAPER);

  // Page frame.
  rect(12, 12, W - 24, 2, INK);
  rect(12, H - 14, W - 24, 2, INK);
  rect(12, 12, 2, H - 24, INK);
  rect(W - 14, 12, 2, H - 24, INK);

  // Masthead.
  drawText("THE WORLD", W / 2, 28, 11, INK, { bold: true, align: "center" });
  rect(MX, 112, CW, 3, INK);
  drawText("THURSDAY, 26 NOVEMBER 2026", MX, 122, 3, INK);
  drawText("IN ONE IMAGE", MX + CW, 122, 3, RED, { bold: true, align: "right" });
  rect(MX, 150, CW, 1, INK);

  // Lead scene.
  drawLeadScene(MX, 158, CW, 288);

  // Lead kicker + headline + facts.
  drawText("KUWAIT", W / 2, 458, 3, RED, { bold: true, align: "center" });
  drawText("IRANIAN DRONES KILL", W / 2, 486, 6, INK, { bold: true, align: "center" });
  drawText("TWO ITALIANS IN KUWAIT", W / 2, 534, 6, INK, { bold: true, align: "center" });
  drawText("Rheinmetall technicians die at air-defence station", W / 2, 590, 3, INK, { align: "center" });
  drawText("Italy and Kuwait blame Iran; Tehran denies it", W / 2, 616, 3, INK, { align: "center" });
  drawText("Two more wounded by falling debris", W / 2, 642, 3, INK, { align: "center" });
  rect(MX, 674, CW, 2, INK);

  // Secondary stories: three columns.
  const colW = 308;
  const colGap = (CW - 3 * colW) / 2; // 20
  const cols = [
    {
      kicker: "UKRAINE",
      scene: drawKyivScene,
      h1: "MISSILES HIT KYIV",
      h2: "SHOPPING CENTRE",
      fact: "Seven wounded in overnight strike",
    },
    {
      kicker: "SAUDI ARABIA",
      scene: drawJazanScene,
      h1: "HOUTHI STRIKE HITS",
      h2: "JAZAN REFINERY",
      fact: "One worker killed; operations halted",
    },
    {
      kicker: "EUROPE",
      scene: drawEcbScene,
      h1: "DE COS TO LEAD ECB",
      h2: "SUCCEEDS LAGARDE",
      fact: "Spaniard to succeed Lagarde in February",
    },
  ];
  cols.forEach((c, i) => {
    const cx = MX + i * (colW + colGap);
    drawText(c.kicker, cx, 686, 2, RED, { bold: true });
    c.scene(cx, 704, colW, 92);
    drawText(c.h1, cx, 802, 2.5, INK, { bold: true });
    drawText(c.h2, cx, 828, 2.5, INK, { bold: true });
    const lines = wrap(c.fact, colW, 2).slice(0, 2);
    lines.forEach((ln, li) => {
      drawText(ln, cx, 856 + li * 18, 2, INK);
    });
  });
  rect(MX, 894, CW, 1, INK);

  // Footer briefs.
  const briefs: Array<{ tag: string; text: string; dot: RGB }> = [
    { tag: "UK", text: "Net migration falls to 77,000, lowest since 1997", dot: [31, 78, 121] },
    { tag: "THAILAND", text: "Blast at Bangkok oil depot; residents evacuated", dot: [194, 65, 12] },
    { tag: "HEALTH", text: "Ebola cases in DR Congo pass 12,000", dot: [46, 125, 50] },
    { tag: "NORTH KOREA", text: "Kim urges wider tactical nuclear deployment", dot: RED },
    { tag: "GUINEA-BISSAU", text: "Junta delays elections until November 2028", dot: [91, 58, 140] },
  ];
  briefs.forEach((b, i) => {
    const by = 902 + i * 17;
    rect(MX, by + 3, 8, 8, b.dot);
    drawText(b.tag + " - " + b.text, MX + 16, by, 2, INK, { bold: false });
  });

  rect(MX, 990, CW, 1, INK);
  drawText("Sources: Reuters / BBC / CNN / ONS / UN News", W / 2, 996, 2, GREY, { align: "center" });
}

// ---------------------------------------------------------------- PNG output

const CRC_TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

function encodePNG(): Uint8Array {
  const raw = new Uint8Array(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0;
    raw.set(buf.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, W);
  dv.setUint32(4, H);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const parts = [sig, pngChunk("IHDR", ihdr), pngChunk("IDAT", idat), pngChunk("IEND", new Uint8Array(0))];
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

// ---------------------------------------------------------------- run

function main(): void {
  drawPage();
  const png = encodePNG();
  const sha = createHash("sha256").update(png).digest("hex");
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}/entry.png`, png);
  const dossier = {
    title: "THE WORLD - Thursday, 26 November 2026",
    date: "2026-11-26",
    width: W,
    height: H,
    entry_png_sha256: sha,
    entry_png_bytes: png.length,
    lead: "Iranian drones struck a Kuwaiti air-defence station; two Italian Rheinmetall technicians killed, two more wounded. Italy and Kuwait blame Iran; Iran denies involvement.",
    stories: [
      "UKRAINE: Russian ballistic missiles hit a Kyiv shopping centre overnight; seven wounded, two seriously.",
      "SAUDI ARABIA: Houthi strike on the Jazan refinery; one worker killed, operations halted.",
      "EUROPE: Eurozone leaders picked Pablo Hernandez de Cos to succeed Christine Lagarde as ECB president.",
    ],
    briefs: [
      "UK: Net migration falls to 77,000 in the year to June 2026, lowest since 1997 outside the pandemic.",
      "THAILAND: Blast at a Bangkok oil depot; residents evacuated.",
      "HEALTH: Confirmed Ebola cases in DR Congo pass 12,000.",
      "NORTH KOREA: Kim Jong Un urges wider deployment of tactical nuclear weapons.",
      "GUINEA-BISSAU: Military junta delays elections until November 2028.",
    ],
    sources: [
      "Reuters, 26 Nov 2026 - Two Italians killed in Iranian drone attack in Kuwait, Italy says",
      "BBC, 26 Nov 2026 - Two Italians killed in strike in Kuwait, as Iran denies responsibility",
      "CNN, 26 Nov 2026 - Italians killed in Iranian attack in Kuwait",
      "Reuters, 26 Nov 2026 - Russian ballistic missile strike on Kyiv shopping centre, seven wounded",
      "ONS, 26 Nov 2026 - UK net migration 77,000, year to June 2026",
      "UN News Today, 26 Nov 2026 - Ebola in DR Congo passes 12,000 confirmed cases",
    ],
    deterministic: true,
  };
  writeFileSync(`${OUT}/dossier.json`, JSON.stringify(dossier, null, 2) + "\n");
}

main();
