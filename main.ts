// news-image-20261126 v5 "THE WORLD — THURSDAY, 26 NOVEMBER 2026"
// Fresh build from DESIGN.md + v4 run log. Node 22 stdlib only, no network
// at run time, deterministic: two runs are byte-identical.
// Writes /output/entry.png (1024x1024) + /output/dossier.json.
import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";
import * as crypto from "node:crypto";

const W = 1024;
const H = 1024;
const OUT = process.env.OUTPUT_DIR || "/output";

// ---- palette ----
const PAPER: RGB = [247, 243, 232];
const INK: RGB = [26, 26, 26];
const CARD: RGB = [242, 236, 220];
const RED: RGB = [179, 38, 30];
const GRAY: RGB = [107, 107, 96];
const SKY: RGB = [169, 199, 218];
const GROUND: RGB = [201, 184, 150];
const GREEN: RGB = [31, 77, 58];
const CREAM: RGB = [247, 243, 232];
const GOLD: RGB = [212, 160, 23];

type RGB = [number, number, number];

// ---- raster buffer ----
const buf = new Uint8Array(W * H * 3);
function px(x: number, y: number, c: RGB): void {
  const xi = Math.round(x);
  const yi = Math.round(y);
  if (xi < 0 || yi < 0 || xi >= W || yi >= H) return;
  const o = (yi * W + xi) * 3;
  buf[o] = c[0]; buf[o + 1] = c[1]; buf[o + 2] = c[2];
}
function fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
  const x0 = Math.max(0, Math.round(x));
  const y0 = Math.max(0, Math.round(y));
  const x1 = Math.min(W, Math.round(x + w));
  const y1 = Math.min(H, Math.round(y + h));
  for (let yy = y0; yy < y1; yy++) {
    let o = (yy * W + x0) * 3;
    for (let xx = x0; xx < x1; xx++) {
      buf[o] = c[0]; buf[o + 1] = c[1]; buf[o + 2] = c[2];
      o += 3;
    }
  }
}
function disc(cx: number, cy: number, r: number, c: RGB): void {
  ellipse(cx, cy, r, r, c);
}
function ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB): void {
  const rxi = Math.max(1, Math.round(rx));
  const ryi = Math.max(1, Math.round(ry));
  for (let dy = -ryi; dy <= ryi; dy++) {
    const t = 1 - (dy * dy) / (ryi * ryi);
    if (t < 0) continue;
    const dx = Math.round(rxi * Math.sqrt(t));
    fillRect(cx - dx, cy + dy, dx * 2 + 1, 1, c);
  }
}
function ellipseOutline(cx: number, cy: number, rx: number, ry: number, c: RGB, w: number): void {
  const N = 72;
  let px0 = cx + rx;
  let py0 = cy;
  for (let i = 1; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    const x = cx + rx * Math.cos(a);
    const y = cy + ry * Math.sin(a);
    line(px0, py0, x, y, c, w);
    px0 = x; py0 = y;
  }
}
function line(x1: number, y1: number, x2: number, y2: number, c: RGB, w = 1): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  if (steps === 0) { disc(x1, y1, Math.max(1, w / 2), c); return; }
  if (w <= 1) {
    // Bresenham 1px (dx/dy are the ORIGINAL absolute deltas, constant)
    let x = Math.round(x1);
    let y = Math.round(y1);
    const xEnd = Math.round(x2);
    const yEnd = Math.round(y2);
    const dx = Math.abs(xEnd - x);
    const dy = Math.abs(yEnd - y);
    const sx = x < xEnd ? 1 : -1;
    const sy = y < yEnd ? 1 : -1;
    let err = dx - dy;
    for (;;) {
      px(x, y, c);
      if (x === xEnd && y === yEnd) break;
      const e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x += sx; }
      if (e2 < dx) { err += dx; y += sy; }
    }
    return;
  }
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    disc(x1 + dx * t, y1 + dy * t, w / 2, c);
  }
}
type Pt = [number, number];
function poly(pts: Pt[], c: RGB): void {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [, y] of pts) { minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  for (let y = Math.ceil(minY); y <= Math.floor(maxY); y++) {
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[(i + 1) % pts.length];
      if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
        xs.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xa = Math.ceil(xs[k]);
      const xb = Math.floor(xs[k + 1]);
      if (xb >= xa) fillRect(xa, y, xb - xa + 1, 1, c);
    }
  }
}
// 5-pointed star (outer/inner radii), rotation in radians
function star(cx: number, cy: number, rO: number, rI: number, rot: number, c: RGB): void {
  const pts: Pt[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? rO : rI;
    const a = rot + (i * Math.PI) / 5;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  poly(pts, c);
}
// Irregular starburst (explosion, NOT sun-like): fixed spike profile, deterministic
const SPIKES = [1, 0.8, 0.95, 0.76, 1, 0.85, 0.93, 0.78, 0.97, 0.83, 0.9, 0.77, 0.96, 0.84];
function starburst(cx: number, cy: number, rO: number, rI: number, c: RGB): void {
  const pts: Pt[] = [];
  const n = SPIKES.length;
  for (let i = 0; i < n * 2; i++) {
    const spike = Math.floor(i / 2);
    const r = i % 2 === 0 ? rO * SPIKES[spike] : rI;
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  poly(pts, c);
}

// ---- fonts ----
// 5x7 bitmap font (masthead + footer). Rows are 7 strings of 5 bits.
const FONT5: Record<string, string[]> = {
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
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "00000"],
  ",": ["00000", "00000", "00000", "00000", "01100", "00100", "01000"],
  "-": ["00000", "00000", "00000", "01110", "00000", "00000", "00000"],
  "\u2014": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  ":": ["00000", "01100", "00000", "00000", "00000", "01100", "00000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
};

// 7x9 bitmap font (body text: headlines, facts, cards, briefs, sources).
// Capitals rows 0-6, x-height rows 2-6, descenders rows 7-8. 9 rows of 7 bits.
const FONT7: Record<string, string[]> = {
  A: ["0011000", "0100100", "1000010", "1000010", "1111110", "1000010", "1000010", "0000000", "0000000"],
  B: ["1111100", "1000010", "1000010", "1111100", "1000010", "1000010", "1111100", "0000000", "0000000"],
  C: ["0111100", "1000010", "1000000", "1000000", "1000000", "1000010", "0111100", "0000000", "0000000"],
  D: ["1111100", "1000010", "1000010", "1000010", "1000010", "1000010", "1111100", "0000000", "0000000"],
  E: ["1111110", "1000000", "1000000", "1111100", "1000000", "1000000", "1111110", "0000000", "0000000"],
  F: ["1111110", "1000000", "1000000", "1111100", "1000000", "1000000", "1000000", "0000000", "0000000"],
  G: ["0111100", "1000010", "1000000", "1001110", "1000010", "1000010", "0111110", "0000000", "0000000"],
  H: ["1000010", "1000010", "1000010", "1111110", "1000010", "1000010", "1000010", "0000000", "0000000"],
  I: ["0111000", "0011000", "0011000", "0011000", "0011000", "0011000", "0111000", "0000000", "0000000"],
  J: ["0011110", "0000100", "0000100", "0000100", "0000100", "1000100", "0111000", "0000000", "0000000"],
  K: ["1000010", "1000100", "1001000", "1110000", "1001000", "1000100", "1000010", "0000000", "0000000"],
  L: ["1000000", "1000000", "1000000", "1000000", "1000000", "1000000", "1111110", "0000000", "0000000"],
  M: ["1000010", "1101010", "1011100", "1011100", "1000010", "1000010", "1000010", "0000000", "0000000"],
  N: ["1000010", "1100010", "1010010", "1001010", "1000110", "1000010", "1000010", "0000000", "0000000"],
  O: ["0111000", "1000010", "1000010", "1000010", "1000010", "1000010", "0111000", "0000000", "0000000"],
  P: ["1111100", "1000010", "1000010", "1111100", "1000000", "1000000", "1000000", "0000000", "0000000"],
  Q: ["0111000", "1000010", "1000010", "1000010", "1010010", "1001010", "0111100", "0000000", "0001000"],
  R: ["1111100", "1000010", "1000010", "1111100", "1010000", "1001000", "1000100", "0000000", "0000000"],
  S: ["0111110", "1000000", "1000000", "0111100", "0000010", "0000010", "1111100", "0000000", "0000000"],
  T: ["1111110", "0011000", "0011000", "0011000", "0011000", "0011000", "0011000", "0000000", "0000000"],
  U: ["1000010", "1000010", "1000010", "1000010", "1000010", "1000010", "0111100", "0000000", "0000000"],
  V: ["1000010", "1000010", "1000010", "1000010", "1000010", "0100100", "0011000", "0000000", "0000000"],
  W: ["1000010", "1000010", "1000010", "1011100", "1011100", "1101010", "1000010", "0000000", "0000000"],
  X: ["1000010", "1000010", "0100100", "0011000", "0100100", "1000010", "1000010", "0000000", "0000000"],
  Y: ["1000010", "1000010", "0100100", "0011000", "0011000", "0011000", "0011000", "0000000", "0000000"],
  Z: ["1111110", "0000010", "0000100", "0001000", "0010000", "0100000", "1111110", "0000000", "0000000"],
  a: ["0000000", "0000000", "0111100", "0000010", "0111110", "1000010", "0111110", "0000000", "0000000"],
  b: ["1000000", "1000000", "1111100", "1000010", "1000010", "1000010", "1111100", "0000000", "0000000"],
  c: ["0000000", "0000000", "0111100", "1000000", "1000000", "1000010", "0111100", "0000000", "0000000"],
  d: ["0000010", "0000010", "0111110", "1000010", "1000010", "1000010", "0111110", "0000000", "0000000"],
  e: ["0000000", "0000000", "0111000", "1000010", "1111110", "1000000", "0111100", "0000000", "0000000"],
  f: ["0011000", "0100000", "0100000", "1111000", "0100000", "0100000", "0100000", "0000000", "0000000"],
  g: ["0000000", "0000000", "0111110", "1000010", "1000010", "0111110", "0000010", "0111100", "0000000"],
  h: ["1000000", "1000000", "1111100", "1000010", "1000010", "1000010", "1000010", "0000000", "0000000"],
  i: ["0010000", "0000000", "0110000", "0010000", "0010000", "0010000", "0111000", "0000000", "0000000"],
  j: ["0001000", "0000000", "0011000", "0001000", "0001000", "0001000", "0001000", "1001000", "0110000"],
  k: ["1000000", "1000000", "1001000", "1010000", "1100000", "1010000", "1001000", "0000000", "0000000"],
  l: ["0110000", "0010000", "0010000", "0010000", "0010000", "0010000", "0111000", "0000000", "0000000"],
  m: ["0000000", "0000000", "1101100", "1011010", "1011010", "1011010", "1011010", "0000000", "0000000"],
  n: ["0000000", "0000000", "1111100", "1000010", "1000010", "1000010", "1000010", "0000000", "0000000"],
  o: ["0000000", "0000000", "0111000", "1000010", "1000010", "1000010", "0111000", "0000000", "0000000"],
  p: ["0000000", "0000000", "1111100", "1000010", "1000010", "1111100", "1000000", "1000000", "1000000"],
  q: ["0000000", "0000000", "0111110", "1000010", "1000010", "0111110", "0000010", "0000010", "0000010"],
  r: ["0000000", "0000000", "1011100", "1100010", "1000000", "1000000", "1000000", "0000000", "0000000"],
  s: ["0000000", "0000000", "0111110", "1000000", "0111000", "0000010", "1111100", "0000000", "0000000"],
  t: ["0100000", "0100000", "1111000", "0100000", "0100000", "0100000", "0011000", "0000000", "0000000"],
  u: ["0000000", "0000000", "1000010", "1000010", "1000010", "1001010", "0110100", "0000000", "0000000"],
  v: ["0000000", "0000000", "1000010", "1000010", "1000010", "0100100", "0011000", "0000000", "0000000"],
  w: ["0000000", "0000000", "1000010", "1011100", "1011100", "1011100", "0101000", "0000000", "0000000"],
  x: ["0000000", "0000000", "1000010", "0100100", "0011000", "0100100", "1000010", "0000000", "0000000"],
  y: ["0000000", "0000000", "1000010", "1000010", "0111110", "0000010", "0111100", "0000000", "0000000"],
  z: ["0000000", "0000000", "1111110", "0000100", "0011000", "0100000", "1111110", "0000000", "0000000"],
  "0": ["0111000", "1000010", "1000110", "1001010", "1100010", "1000010", "0111000", "0000000", "0000000"],
  "1": ["0011000", "0111000", "0011000", "0011000", "0011000", "0011000", "0111100", "0000000", "0000000"],
  "2": ["0111100", "1000010", "0000010", "0011100", "0100000", "1000000", "1111110", "0000000", "0000000"],
  "3": ["1111100", "0000010", "0000010", "0111100", "0000010", "0000010", "1111100", "0000000", "0000000"],
  "4": ["0000100", "0001100", "0010100", "0100100", "1111110", "0000100", "0000100", "0000000", "0000000"],
  "5": ["1111110", "1000000", "1111100", "0000010", "0000010", "1000010", "0111100", "0000000", "0000000"],
  "6": ["0111100", "1000000", "1000000", "1111100", "1000010", "1000010", "0111100", "0000000", "0000000"],
  "7": ["1111110", "0000010", "0000100", "0001000", "0010000", "0010000", "0010000", "0000000", "0000000"],
  "8": ["0111000", "1000010", "1000010", "0111000", "1000010", "1000010", "0111000", "0000000", "0000000"],
  "9": ["0111100", "1000010", "1000010", "0111110", "0000010", "0000010", "0111100", "0000000", "0000000"],
  " ": ["0000000", "0000000", "0000000", "0000000", "0000000", "0000000", "0000000", "0000000", "0000000"],
  ".": ["0000000", "0000000", "0000000", "0000000", "0000000", "0000000", "0110000", "0000000", "0000000"],
  ",": ["0000000", "0000000", "0000000", "0000000", "0000000", "0000000", "0110000", "0010000", "0100000"],
  ":": ["0000000", "0000000", "0110000", "0000000", "0000000", "0110000", "0000000", "0000000", "0000000"],
  ";": ["0000000", "0000000", "0110000", "0000000", "0000000", "0110000", "0000000", "0010000", "0100000"],
  "'": ["0110000", "0110000", "0000000", "0000000", "0000000", "0000000", "0000000", "0000000", "0000000"],
  '"': ["0101000", "0101000", "0000000", "0000000", "0000000", "0000000", "0000000", "0000000", "0000000"],
  "-": ["0000000", "0000000", "0000000", "0000000", "0111100", "0000000", "0000000", "0000000", "0000000"],
  "\u2013": ["0000000", "0000000", "0000000", "0000000", "1111110", "0000000", "0000000", "0000000", "0000000"],
  "\u2014": ["0000000", "0000000", "0000000", "0000000", "1111111", "0000000", "0000000", "0000000", "0000000"],
  "(": ["0001000", "0010000", "0100000", "0100000", "0100000", "0010000", "0001000", "0000000", "0000000"],
  ")": ["1000000", "0100000", "0010000", "0010000", "0010000", "0100000", "1000000", "0000000", "0000000"],
  "%": ["1100010", "1100100", "0001000", "0010000", "0100000", "1001000", "1000110", "0000000", "0000000"],
  "/": ["0000010", "0000100", "0001000", "0010000", "0100000", "1000000", "1000000", "0000000", "0000000"],
  "&": ["0111000", "1000010", "1000010", "0111000", "1010010", "1001010", "0110100", "0000000", "0000000"],
  "+": ["0000000", "0000000", "0011000", "0011000", "1111110", "0011000", "0011000", "0000000", "0000000"],
  "=": ["0000000", "0000000", "1111110", "0000000", "0000000", "1111110", "0000000", "0000000", "0000000"],
  "?": ["0111100", "1000010", "0000010", "0001100", "0010000", "0000000", "0010000", "0000000", "0000000"],
  "!": ["0110000", "0110000", "0110000", "0110000", "0110000", "0000000", "0110000", "0000000", "0000000"],
  "\u2022": ["0000000", "0000000", "0000000", "0111000", "0111000", "0000000", "0000000", "0000000", "0000000"],
};

function textWidth(font: Record<string, string[]>, s: string, scale: number): number {
  const gw = font["A"][0].length;
  let w = 0;
  for (const ch of s) w += (gw + 1) * scale;
  return w - scale;
}
function drawText(font: Record<string, string[]>, s: string, x: number, y: number, scale: number, c: RGB): void {
  const gw = font["A"][0].length;
  let cx = x;
  for (const ch of s) {
    const g = font[ch] || font[" "];
    for (let r = 0; r < g.length; r++) {
      const row = g[r];
      for (let col = 0; col < row.length; col++) {
        if (row[col] === "1") fillRect(cx + col * scale, y + r * scale, scale, scale, c);
      }
    }
    cx += (gw + 1) * scale;
  }
}
function drawTextCentered(font: Record<string, string[]>, s: string, cx: number, y: number, scale: number, c: RGB): void {
  drawText(font, s, Math.round(cx - textWidth(font, s, scale) / 2), y, scale, c);
}

// ---- illustration helpers ----
// Quadcopter drone, top view: fuselage + nose + tail + 4 arms + rotor discs.
// (cx, cy) = centre, s = scale, c = body colour.
function drone(cx: number, cy: number, s: number, c: RGB): void {
  const arm: RGB = [90, 90, 88];
  const rotor: RGB = [140, 140, 135];
  line(cx - 8 * s, cy - 3 * s, cx - 24 * s, cy - 13 * s, arm, 3);
  line(cx + 8 * s, cy - 3 * s, cx + 24 * s, cy - 13 * s, arm, 3);
  line(cx - 8 * s, cy + 3 * s, cx - 24 * s, cy + 13 * s, arm, 3);
  line(cx + 8 * s, cy + 3 * s, cx + 24 * s, cy + 13 * s, arm, 3);
  ellipse(cx - 26 * s, cy - 14 * s, 13 * s, 4 * s, rotor);
  ellipse(cx + 26 * s, cy - 14 * s, 13 * s, 4 * s, rotor);
  ellipse(cx - 26 * s, cy + 14 * s, 13 * s, 4 * s, rotor);
  ellipse(cx + 26 * s, cy + 14 * s, 13 * s, 4 * s, rotor);
  disc(cx - 26 * s, cy - 14 * s, 2.5 * s, c);
  disc(cx + 26 * s, cy - 14 * s, 2.5 * s, c);
  disc(cx - 26 * s, cy + 14 * s, 2.5 * s, c);
  disc(cx + 26 * s, cy + 14 * s, 2.5 * s, c);
  ellipse(cx, cy, 24 * s, 7 * s, c);
  poly([[cx - 24 * s, cy - 4 * s], [cx - 33 * s, cy], [cx - 24 * s, cy + 4 * s]], c);
  poly([[cx + 20 * s, cy - 6 * s], [cx + 29 * s, cy - 2 * s], [cx + 29 * s, cy + 2 * s], [cx + 20 * s, cy + 6 * s]], c);
  // camera eye
  disc(cx - 18 * s, cy, 2 * s, RED);
}

// Radar dish with support struts + grid pattern on the dish face.
function radarDish(cx: number, cy: number, rx: number, ry: number): void {
  const rim: RGB = [90, 90, 86];
  const face: RGB = [216, 216, 208];
  const grid: RGB = [150, 150, 144];
  // support struts from mast top up to dish rim
  line(cx, cy + ry + 12, cx - rx + 6, cy + 4, rim, 3);
  line(cx, cy + ry + 12, cx + rx - 6, cy + 4, rim, 3);
  ellipse(cx, cy, rx, ry, face);
  ellipseOutline(cx, cy, rx, ry, rim, 2);
  ellipseOutline(cx, cy, rx * 0.66, ry * 0.66, grid, 1);
  ellipseOutline(cx, cy, rx * 0.33, ry * 0.33, grid, 1);
  // radial spokes
  for (const deg of [205, 250, 290, 335]) {
    const a = (deg * Math.PI) / 180;
    line(cx, cy, cx + rx * Math.cos(a), cy + ry * Math.sin(a), grid, 1);
  }
  disc(cx, cy, 3, rim);
}

// Spiky virus (Ebola): disc + radiating spikes.
function virus(cx: number, cy: number, r: number, c: RGB): void {
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    line(cx + r * 0.6 * Math.cos(a), cy + r * 0.6 * Math.sin(a), cx + r * 1.5 * Math.cos(a), cy + r * 1.5 * Math.sin(a), c, 2);
  }
  disc(cx, cy, r, c);
  disc(cx - r * 0.3, cy - r * 0.3, r * 0.3, [247, 243, 232]);
}

// ---- page composition (1024x1024) ----
fillRect(0, 0, W, H, PAPER);

// Masthead — 5x7 font, scale 13 (kept big, as in v4)
drawTextCentered(FONT5, "THE WORLD", 512, 12, 13, INK);

// Dateline (7x9, scale 2)
drawText(FONT7, "THURSDAY, 26 NOVEMBER 2026", 32, 112, 2, INK);
drawText(FONT7, "IN ONE IMAGE", 992 - textWidth(FONT7, "IN ONE IMAGE", 2), 112, 2, RED);

// Rules under dateline
fillRect(32, 136, 960, 3, INK);
fillRect(32, 141, 960, 1, INK);

// ---- Lead scene: 32..992 x 144..344 (200 px tall) ----
const SX = 32, SY = 144, SW = 960, SH = 200;
fillRect(SX, SY, SW, SH, SKY);
// clouds
ellipse(180, 180, 70, 12, [232, 240, 244]);
ellipse(850, 168, 60, 10, [232, 240, 244]);
ellipse(520, 158, 46, 8, [232, 240, 244]);
// ground
fillRect(SX, SY + 156, SW, 44, GROUND);
fillRect(SX, SY + 156, SW, 3, [160, 140, 105]);
// air-defence station building (left)
const BLD: RGB = [232, 224, 204];
const ROOF: RGB = [90, 70, 50];
fillRect(120, 272, 280, 72, BLD);
poly([[110, 272], [410, 272], [388, 252], [132, 252]], ROOF);
for (let i = 0; i < 5; i++) fillRect(140 + i * 52, 288, 26, 22, [60, 70, 78]);
fillRect(248, 312, 24, 32, [60, 70, 78]);
// fence in front of station
for (let i = 0; i < 13; i++) fillRect(100 + i * 26, 318, 3, 26, [70, 70, 66]);
fillRect(96, 318, 340, 3, [70, 70, 66]);
// Kuwait flag on the station roof
line(392, 252, 392, 216, [70, 70, 66], 2);
fillRect(392, 216, 34, 7, [0, 122, 61]);
fillRect(392, 223, 34, 7, [247, 243, 232]);
fillRect(392, 230, 34, 7, [206, 17, 38]);
poly([[392, 216], [404, 223], [404, 230], [392, 237]], [26, 26, 26]);
// radar mast + dish (centre)
fillRect(486, 240, 8, 104, [74, 74, 68]);
radarDish(490, 224, 56, 20);
// explosion starburst (right of dish) — layered, irregular, not sun-like;
// kept fully inside the scene (centre y 280, outer radius 64 -> bottom 344)
starburst(700, 280, 64, 40, [216, 74, 18]);
starburst(700, 280, 52, 32, [232, 106, 28]);
starburst(700, 280, 38, 22, [245, 184, 30]);
starburst(700, 280, 24, 14, [245, 216, 30]);
// smoke ONLY at the base of the blast, below the drones, inside the scene
const SMOKE: RGB = [139, 139, 131];
const SMOKE2: RGB = [122, 122, 114];
disc(650, 322, 16, SMOKE);
disc(695, 324, 18, SMOKE2);
disc(740, 322, 15, SMOKE);
disc(770, 330, 11, SMOKE2);
disc(150, 332, 10, SMOKE);
// two drones, clearly visible in open sky, NOT covered by smoke
drone(250, 192, 1, [52, 52, 50]);
drone(620, 176, 0.85, [52, 52, 50]);
// scene border
fillRect(SX, SY, SW, 2, INK);
fillRect(SX, SY + SH - 2, SW, 2, INK);
fillRect(SX, SY, 2, SH, INK);
fillRect(SX + SW - 2, SY, 2, SH, INK);

// Lead headline (7x9, scale 4)
drawTextCentered(FONT7, "IRAN DRONES STRIKE", 512, 356, 4, INK);
drawTextCentered(FONT7, "KUWAIT AIR DEFENCE SITE", 512, 392, 4, RED);

// Lead facts (7x9, scale 2)
drawText(FONT7, "2 Italian technicians killed, 2 wounded in strike", 32, 438, 2, INK);
drawText(FONT7, "Italy and Kuwait blame Iran; Tehran denies it", 32, 460, 2, INK);
drawText(FONT7, "Attack hit an air-defence surveillance station", 32, 482, 2, INK);

// Divider
fillRect(32, 500, 960, 2, INK);

// ---- Secondary cards 2x2: 464 wide, 114 tall ----
type Card = { x: number; y: number; head: string; b1: string; b2: string };
const CARDS: Card[] = [
  { x: 32, y: 508, head: "KYIV MALL HIT BY MISSILE", b1: "Russian ballistic missile", b2: "hits Kyiv mall; 7 hurt" },
  { x: 528, y: 508, head: "BANGKOK OIL DEPOT BLAST", b1: "Oil depot blast; residents", b2: "evacuated in Bangkok" },
  { x: 32, y: 626, head: "NEW ECB CHIEF NAMED", b1: "Pablo Hernandez de Cos to", b2: "succeed Lagarde in February" },
  { x: 528, y: 626, head: "HOUTHI STRIKE ON JAZAN", b1: "Attack on Jazan refinery;", b2: "1 worker killed; ops halted" },
];
for (const cd of CARDS) {
  fillRect(cd.x, cd.y, 464, 114, CARD);
  // border
  fillRect(cd.x, cd.y, 464, 2, INK);
  fillRect(cd.x, cd.y + 112, 464, 2, INK);
  fillRect(cd.x, cd.y, 2, 114, INK);
  fillRect(cd.x + 462, cd.y, 2, 114, INK);
}
const KYIV = CARDS[0];
const BKK = CARDS[1];
const ECB = CARDS[2];
const SAUDI = CARDS[3];

// Kyiv card illustration: shopping mall + incoming missile + impact burst
fillRect(KYIV.x + 2, KYIV.y + 3, 460, 46, [199, 216, 226]);
fillRect(KYIV.x + 40, KYIV.y + 22, 150, 27, [232, 224, 204]);
poly([[KYIV.x + 34, KYIV.y + 22], [KYIV.x + 196, KYIV.y + 22], [KYIV.x + 184, KYIV.y + 12], [KYIV.x + 46, KYIV.y + 12]], [90, 70, 50]);
for (let i = 0; i < 4; i++) fillRect(KYIV.x + 52 + i * 36, KYIV.y + 28, 18, 12, [60, 70, 78]);
line(KYIV.x + 300, KYIV.y + 8, KYIV.x + 214, KYIV.y + 40, [120, 120, 115], 2);
line(KYIV.x + 330, KYIV.y + 6, KYIV.x + 300, KYIV.y + 8, [120, 120, 115], 1);
poly([[KYIV.x + 214, KYIV.y + 36], [KYIV.x + 200, KYIV.y + 42], [KYIV.x + 214, KYIV.y + 46]], [74, 74, 68]);
starburst(KYIV.x + 200, KYIV.y + 42, 12, 7, [232, 106, 28]);
starburst(KYIV.x + 200, KYIV.y + 42, 7, 4, [245, 184, 30]);

// Bangkok card illustration: 3 oil tanks + flame + smoke
fillRect(BKK.x + 2, BKK.y + 3, 460, 46, [199, 216, 226]);
for (const tx of [BKK.x + 60, BKK.x + 170, BKK.x + 280]) {
  fillRect(tx, BKK.y + 20, 70, 29, [196, 188, 172]);
  ellipse(tx + 35, BKK.y + 20, 35, 8, [220, 212, 196]);
  fillRect(tx + 8, BKK.y + 30, 54, 3, [150, 142, 126]);
}
starburst(BKK.x + 205, BKK.y + 14, 13, 7, [232, 106, 28]);
starburst(BKK.x + 205, BKK.y + 14, 8, 4, [245, 216, 30]);
disc(BKK.x + 205, BKK.y + 8, 6, SMOKE);
disc(BKK.x + 330, BKK.y + 10, 8, SMOKE);

// ECB card illustration: ring of 12 clearly separate gold stars around a
// small columned building (pediment + columns) — stars are real 5-point
// stars, not dots.
fillRect(ECB.x + 2, ECB.y + 3, 460, 46, [199, 216, 226]);
{
  const cx = ECB.x + 232;
  const cy = ECB.y + 26;
  const R = 17;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    star(cx + R * Math.cos(a), cy + R * Math.sin(a), 5.5, 2.2, -Math.PI / 2, GOLD);
  }
  // mini ECB building inside the ring
  const bx = cx;
  const by = cy + 8;
  poly([[bx - 15, by], [bx + 15, by], [bx, by - 8]], [90, 70, 50]);
  for (const ox of [-10, 0, 10]) fillRect(bx + ox - 2, by + 1, 4, 10, [70, 70, 66]);
  fillRect(bx - 15, by + 11, 30, 2, [70, 70, 66]);
}

// Saudi card illustration: refinery tower + big flame
fillRect(SAUDI.x + 2, SAUDI.y + 3, 460, 46, [199, 216, 226]);
fillRect(SAUDI.x + 70, SAUDI.y + 12, 26, 37, [196, 188, 172]);
fillRect(SAUDI.x + 66, SAUDI.y + 20, 34, 3, [150, 142, 126]);
fillRect(SAUDI.x + 66, SAUDI.y + 30, 34, 3, [150, 142, 126]);
fillRect(SAUDI.x + 110, SAUDI.y + 28, 60, 21, [220, 212, 196]);
fillRect(SAUDI.x + 190, SAUDI.y + 32, 90, 17, [196, 188, 172]);
line(SAUDI.x + 96, SAUDI.y + 12, SAUDI.x + 140, SAUDI.y + 28, [150, 142, 126], 2);
starburst(SAUDI.x + 330, SAUDI.y + 20, 20, 11, [216, 74, 18]);
starburst(SAUDI.x + 330, SAUDI.y + 20, 13, 7, [245, 184, 30]);
disc(SAUDI.x + 330, SAUDI.y + 10, 7, SMOKE);
disc(SAUDI.x + 360, SAUDI.y + 12, 5, SMOKE2);

// Card headlines + body (7x9, scale 2)
for (const cd of CARDS) {
  drawText(FONT7, cd.head, cd.x + 10, cd.y + 52, 2, INK);
  drawText(FONT7, cd.b1, cd.x + 10, cd.y + 74, 2, INK);
  drawText(FONT7, cd.b2, cd.x + 10, cd.y + 94, 2, INK);
}

// ---- Africa strip: dark band 750..846 ----
fillRect(32, 750, 960, 96, GREEN);
drawText(FONT7, "EBOLA IN DR CONGO", 48, 758, 2, CREAM);
drawText(FONT7, "Cases pass 12,021; nearly 6,000 dead", 48, 784, 2, CREAM);
drawText(FONT7, "Fastest Ebola outbreak on record", 48, 806, 2, CREAM);
drawText(FONT7, "Bundibugyo virus has no vaccine", 48, 828, 2, CREAM);
// strip illustration (right): tents + spiky viruses
{
  const tx = 780;
  // tent 1
  poly([[tx, 836], [tx + 34, 792], [tx + 68, 836]], [232, 220, 192]);
  line(tx + 34, 792, tx + 34, 836, [70, 60, 50], 2);
  // tent 2
  poly([[tx + 84, 836], [tx + 112, 800], [tx + 140, 836]], [210, 196, 168]);
  line(tx + 112, 800, tx + 112, 836, [70, 60, 50], 2);
  virus(920, 786, 11, [232, 138, 138]);
  virus(952, 818, 9, [232, 138, 138]);
  virus(890, 820, 8, [232, 138, 138]);
}

// ---- Briefs (7x9, scale 2) ----
const BRIEFS = [
  "UK net migration 77,000 \u2014 lowest since 1997",
  "Kim Jong Un urges wider tactical nuclear rollout",
  "Guinea-Bissau junta delays election to Nov 2028",
];
let by = 858;
for (const b of BRIEFS) {
  fillRect(32, by + 4, 10, 10, RED);
  drawText(FONT7, b, 50, by, 2, INK);
  by += 22;
}

// Sources (7x9, scale 1)
drawText(FONT7, "Sources: Reuters, BBC, CNN, AP, UN News, ONS", 32, 928, 1, GRAY);

// Footer rule + footer (5x7, scale 2)
fillRect(32, 944, 960, 1, GRAY);
drawTextCentered(FONT5, "THE WORLD \u2014 ONE DAY, ONE IMAGE", 512, 952, 2, INK);

// ---- PNG encode (filter 0 per scanline, zlib deflate) ----
const CRC_TABLE: number[] = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}
function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 2; // colour type RGB
ihdr[10] = 0; // compression
ihdr[11] = 0; // filter
ihdr[12] = 0; // interlace
const raw = Buffer.alloc(H * (1 + W * 3));
for (let y = 0; y < H; y++) {
  raw[y * (1 + W * 3)] = 0;
  Buffer.from(buf.buffer, buf.byteOffset + y * W * 3, W * 3).copy(raw, y * (1 + W * 3) + 1);
}
const idat = zlib.deflateSync(raw, { level: 9 });
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", ihdr),
  chunk("IDAT", idat),
  chunk("IEND", Buffer.alloc(0)),
]);

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, "entry.png"), png);
const sha = crypto.createHash("sha256").update(png).digest("hex");
const dossier = {
  title: "THE WORLD — THURSDAY, 26 NOVEMBER 2026",
  version: 5,
  width: W,
  height: H,
  bytes: png.length,
  entry_png_sha256: sha,
};
fs.writeFileSync(path.join(OUT, "dossier.json"), JSON.stringify(dossier, null, 2) + "\n");
console.log(`entry.png ${png.length} bytes sha256 ${sha}`);
