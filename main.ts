// news-image-20261126 v4 — "THE WORLD"
// One image summarising world news of Thursday 26 November 2026.
// Node 22 stdlib only. No network at runtime. Deterministic output.
// Writes /output/entry.png (1024x1024, <=1 MiB) + /output/dossier.json.
// Output dir via env OUTPUT_DIR (default /output). Never removes /output.
import { createHash } from "node:crypto";
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const W = 1024;
const H = 1024;

// ---------- palette ----------
const PAPER: RGB = [250, 248, 240];
const INK: RGB = [22, 22, 24];
const GREY: RGB = [110, 110, 112];
const SKY: RGB = [214, 228, 236];
const SKY2: RGB = [226, 234, 238];
const GROUND: RGB = [168, 152, 124];
const BLDG: RGB = [88, 90, 96];
const BLDG2: RGB = [120, 122, 128];
const RED: RGB = [178, 34, 28];
const ORANGE: RGB = [224, 110, 20];
const YELLOW: RGB = [240, 196, 40];
const SMOKE: RGB = [150, 150, 148];
const SMOKE2: RGB = [172, 172, 170];
const DARK: RGB = [40, 40, 44];
const TENT: RGB = [150, 90, 50];
const VIRUS: RGB = [110, 60, 140];
const TANK: RGB = [140, 142, 146];
const GREEN: RGB = [60, 110, 70];

type RGB = [number, number, number];

// ---------- canvas ----------
const img = new Uint8Array(W * H * 3);
function px(x: number, y: number, c: RGB): void {
  const xi = Math.round(x);
  const yi = Math.round(y);
  if (xi < 0 || yi < 0 || xi >= W || yi >= H) return;
  const o = (yi * W + xi) * 3;
  img[o] = c[0];
  img[o + 1] = c[1];
  img[o + 2] = c[2];
}
function fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
  const x0 = Math.max(0, Math.round(x));
  const y0 = Math.max(0, Math.round(y));
  const x1 = Math.min(W, Math.round(x + w));
  const y1 = Math.min(H, Math.round(y + h));
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) {
      const o = (yy * W + xx) * 3;
      img[o] = c[0];
      img[o + 1] = c[1];
      img[o + 2] = c[2];
    }
  }
}
function rectStroke(x: number, y: number, w: number, h: number, c: RGB, t = 2): void {
  fillRect(x, y, w, t, c);
  fillRect(x, y + h - t, w, t, c);
  fillRect(x, y, t, h, c);
  fillRect(x + w - t, y, t, h, c);
}
function line(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const n = Math.max(Math.abs(dx), Math.abs(dy), 1);
  for (let i = 0; i <= n; i++) {
    px(x0 + (dx * i) / n, y0 + (dy * i) / n, c);
  }
}
function disc(cx: number, cy: number, r: number, c: RGB): void {
  const rr = Math.round(r);
  for (let dy = -rr; dy <= rr; dy++) {
    const dx = Math.floor(Math.sqrt(Math.max(0, rr * rr - dy * dy)));
    for (let xx = -dx; xx <= dx; xx++) px(cx + xx, cy + dy, c);
  }
}
function ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB): void {
  for (let dy = -Math.round(ry); dy <= Math.round(ry); dy++) {
    const t = 1 - (dy * dy) / (ry * ry);
    if (t < 0) continue;
    const dx = Math.floor(rx * Math.sqrt(t));
    for (let xx = -dx; xx <= dx; xx++) px(cx + xx, cy + dy, c);
  }
}
// Scanline polygon fill. pts: [x, y][].
function poly(pts: number[][], c: RGB): void {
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
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      for (let x = Math.ceil(xs[i]); x <= Math.floor(xs[i + 1]); x++) px(x, y, c);
    }
  }
}

// ---------- deterministic pseudo-random ----------
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ---------- 5x7 bitmap font (own design) ----------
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
  W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  a: ["00000", "00000", "01110", "00001", "01111", "10001", "01111"],
  b: ["10000", "10000", "10110", "11001", "10001", "10001", "11110"],
  c: ["00000", "00000", "01110", "10000", "10000", "10001", "01110"],
  d: ["00001", "00001", "01101", "10011", "10001", "10001", "01111"],
  e: ["00000", "00000", "01110", "10001", "11111", "10000", "01110"],
  f: ["00110", "01001", "01000", "11110", "01000", "01000", "01000"],
  g: ["00000", "01111", "10001", "10001", "01111", "00001", "01110"],
  h: ["10000", "10000", "10110", "11001", "10001", "10001", "10001"],
  i: ["00100", "00000", "01100", "00100", "00100", "00100", "01110"],
  j: ["00010", "00000", "00110", "00010", "00010", "10010", "01100"],
  k: ["10000", "10000", "10010", "10100", "11000", "10100", "10010"],
  l: ["01100", "00100", "00100", "00100", "00100", "00100", "01110"],
  m: ["00000", "00000", "11010", "10101", "10101", "10101", "10101"],
  n: ["00000", "00000", "10110", "11001", "10001", "10001", "10001"],
  o: ["00000", "00000", "01110", "10001", "10001", "10001", "01110"],
  p: ["00000", "00000", "10110", "11001", "10001", "11110", "10000"],
  q: ["00000", "00000", "01101", "10011", "10001", "01111", "00001"],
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
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ",": ["00000", "00000", "00000", "00000", "01100", "00100", "01000"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  ";": ["00000", "01100", "01100", "00000", "01100", "00100", "01000"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  '"': ["01010", "01010", "00000", "00000", "00000", "00000", "00000"],
  "-": ["00000", "00000", "00000", "01110", "00000", "00000", "00000"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  "?": ["01110", "10001", "00001", "00110", "00100", "00000", "00100"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "•": ["00000", "00000", "01100", "01100", "01100", "00000", "00000"],
};

function normChar(ch: string): string {
  if (ch === "—" || ch === "–") return "-";
  if (ch === "’" || ch === "‘") return "'";
  return ch;
}
function textWidth(s: string, scale: number): number {
  return s.length * 6 * scale;
}
function drawText(x: number, y: number, s: string, scale: number, c: RGB): void {
  let cx = x;
  for (const raw of s) {
    const ch = normChar(raw);
    const g = FONT[ch] ?? FONT["?"];
    for (let r = 0; r < 7; r++) {
      for (let col = 0; col < 5; col++) {
        if (g[r][col] === "1") {
          fillRect(cx + col * scale, y + r * scale, scale, scale, c);
        }
      }
    }
    cx += 6 * scale;
  }
}
function drawTextCenter(cx: number, y: number, s: string, scale: number, c: RGB): void {
  drawText(cx - Math.floor(textWidth(s, scale) / 2), y, s, scale, c);
}
// Greedy word wrap by character budget.
function wrap(s: string, maxChars: number): string[] {
  const words = s.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if (cur === "") cur = w;
    else if (cur.length + 1 + w.length <= maxChars) cur += " " + w;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur !== "") lines.push(cur);
  return lines;
}

// ---------- shared drawing pieces ----------
function starburst(cx: number, cy: number, r: number, spikes: number, rot: number, seed: number, c: RGB): void {
  const rnd = lcg(seed);
  const pts: number[][] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const a = rot + (i * Math.PI) / spikes;
    const rr = i % 2 === 0 ? r * (0.82 + rnd() * 0.36) : r * (0.26 + rnd() * 0.24);
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  poly(pts, c);
}
function flameTongue(cx: number, baseY: number, w: number, h: number, c: RGB): void {
  poly(
    [
      [cx - w / 2, baseY],
      [cx - w * 0.42, baseY - h * 0.38],
      [cx - w * 0.16, baseY - h * 0.72],
      [cx, baseY - h],
      [cx + w * 0.22, baseY - h * 0.66],
      [cx + w * 0.42, baseY - h * 0.32],
      [cx + w / 2, baseY],
    ],
    c,
  );
}
function flame(cx: number, baseY: number, w: number, h: number): void {
  flameTongue(cx, baseY, w, h, RED);
  flameTongue(cx, baseY, w * 0.66, h * 0.72, ORANGE);
  flameTongue(cx, baseY, w * 0.4, h * 0.45, YELLOW);
}
function smokePuff(cx: number, cy: number, r: number): void {
  disc(cx, cy, r, SMOKE2);
  disc(cx - r * 0.45, cy + r * 0.25, r * 0.7, SMOKE);
  disc(cx + r * 0.4, cy + r * 0.3, r * 0.65, SMOKE);
}
function drone(cx: number, cy: number, s: number): void {
  // Body + 2 rotor bars + legs. s = size multiplier (1 = ~56 px wide).
  fillRect(cx - 14 * s, cy - 3 * s, 28 * s, 7 * s, DARK);
  fillRect(cx - 6 * s, cy - 1 * s, 12 * s, 3 * s, BLDG2);
  ellipse(cx - 21 * s, cy - 8 * s, 11 * s, 2.5 * s, GREY);
  ellipse(cx + 21 * s, cy - 8 * s, 11 * s, 2.5 * s, GREY);
  line(cx - 14 * s, cy - 3 * s, cx - 21 * s, cy - 7 * s, DARK);
  line(cx + 14 * s, cy - 3 * s, cx + 21 * s, cy - 7 * s, DARK);
  line(cx - 8 * s, cy + 4 * s, cx - 11 * s, cy + 10 * s, DARK);
  line(cx + 8 * s, cy + 4 * s, cx + 11 * s, cy + 10 * s, DARK);
  disc(cx, cy + 1 * s, 2 * s, RED);
}
function virus(cx: number, cy: number, r: number): void {
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI * 2) / 10 + 0.3;
    line(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8, cx + Math.cos(a) * r * 1.5, cy + Math.sin(a) * r * 1.5, VIRUS);
    disc(cx + Math.cos(a) * r * 1.55, cy + Math.sin(a) * r * 1.55, 2, VIRUS);
  }
  disc(cx, cy, r, VIRUS);
  disc(cx - r * 0.3, cy - r * 0.25, r * 0.25, PAPER);
  disc(cx + r * 0.35, cy + r * 0.3, r * 0.18, PAPER);
}
function tent(cx: number, baseY: number, w: number, h: number): void {
  poly(
    [
      [cx - w / 2, baseY],
      [cx, baseY - h],
      [cx + w / 2, baseY],
    ],
    TENT,
  );
  poly(
    [
      [cx - w * 0.14, baseY],
      [cx - w * 0.08, baseY - h * 0.45],
      [cx + w * 0.08, baseY - h * 0.45],
      [cx + w * 0.14, baseY],
    ],
    DARK,
  );
  line(cx, baseY - h, cx, baseY - h - 8, DARK);
}

// ---------- lead scene: Kuwait air-defence station ----------
function drawLeadScene(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, SKY);
  // Ground band.
  fillRect(x, y + 160, w, 40, GROUND);
  // Fence posts along the ground.
  line(x + 8, y + 162, x + w - 8, y + 162, DARK);
  for (let fx = x + 30; fx < x + w - 10; fx += 52) {
    fillRect(fx, y + 162, 3, 16, DARK);
  }
  // Station building (left).
  fillRect(x + 70, y + 118, 190, 42, BLDG);
  fillRect(x + 70, y + 112, 190, 6, DARK);
  for (let wx = x + 84; wx < x + 250; wx += 26) {
    fillRect(wx, y + 128, 14, 12, PAPER);
  }
  fillRect(x + 150, y + 142, 22, 18, DARK);
  // Radar dish on a mast (centre-left).
  line(x + 310, y + 160, x + 310, y + 92, DARK);
  ellipse(x + 310, y + 88, 38, 13, BLDG2);
  ellipse(x + 310, y + 86, 30, 9, PAPER);
  line(x + 310, y + 88, x + 340, y + 66, DARK);
  // Second smaller dish.
  line(x + 380, y + 160, x + 380, y + 122, DARK);
  ellipse(x + 380, y + 118, 20, 8, BLDG2);
  // Drone 1 — upper left, clear of the blast and smoke.
  drone(x + 430, y + 42, 1);
  // Drone 2 — upper middle, clear of the blast (blast left edge ~x+620) and of smoke.
  drone(x + 560, y + 30, 1);
  // Irregular starburst blast (NOT sun-like): 14 uneven spikes, 3 rotated layers.
  starburst(x + 724, y + 92, 74, 14, 0.15, 12345, RED);
  starburst(x + 724, y + 92, 58, 14, 0.55, 777, ORANGE);
  starburst(x + 724, y + 92, 42, 14, 1.05, 4242, YELLOW);
  disc(x + 724, y + 92, 12, PAPER);
  // Smoke hugs the ground around the blast base — kept low, away from drone 2.
  smokePuff(x + 640, y + 158, 17);
  smokePuff(x + 668, y + 172, 20);
  smokePuff(x + 790, y + 166, 18);
  smokePuff(x + 824, y + 150, 13);
  smokePuff(x + 610, y + 138, 11);
  // Debris scattered asymmetrically around the blast.
  const rnd = lcg(999);
  for (let i = 0; i < 12; i++) {
    const a = rnd() * Math.PI * 2;
    const d = 84 + rnd() * 46;
    const dx = x + 724 + Math.cos(a) * d;
    const dy = y + 92 + Math.sin(a) * d * 0.7;
    fillRect(dx, dy, 4 + rnd() * 4, 3, DARK);
  }
  // Small fire at the building roof edge.
  flame(x + 250, y + 118, 26, 22);
  rectStroke(x, y, w, h, INK, 3);
}

// ---------- secondary cards ----------
function drawUkraine(ox: number, oy: number, w: number, h: number): void {
  fillRect(ox, oy, w, h, SKY2);
  // Shopping mall building.
  fillRect(ox + 12, oy + 48, 96, 50, BLDG);
  fillRect(ox + 12, oy + 42, 96, 6, DARK);
  for (let wx = ox + 20; wx < ox + 100; wx += 18) {
    fillRect(wx, oy + 56, 10, 12, PAPER);
    fillRect(wx, oy + 74, 10, 12, PAPER);
  }
  // Incoming missile streak from top right.
  line(ox + 148, oy + 4, ox + 96, oy + 40, RED);
  line(ox + 148, oy + 4, ox + 104, oy + 44, ORANGE);
  disc(ox + 98, oy + 42, 7, YELLOW);
  disc(ox + 98, oy + 42, 4, RED);
  // Smoke over the mall roof.
  smokePuff(ox + 46, oy + 40, 12);
  smokePuff(ox + 84, oy + 34, 10);
  // Flame licking the roof.
  flame(ox + 60, oy + 48, 22, 20);
  rectStroke(ox, oy, w, h, INK, 2);
}
function drawBangkok(ox: number, oy: number, w: number, h: number): void {
  fillRect(ox, oy, w, h, SKY2);
  // Three oil depot tanks.
  for (let i = 0; i < 3; i++) {
    const tx = ox + 12 + i * 46;
    ellipse(tx + 19, oy + 62, 19, 6, TANK);
    fillRect(tx, oy + 62, 38, 36, TANK);
    fillRect(tx, oy + 62, 38, 4, DARK);
    fillRect(tx + 4, oy + 76, 30, 3, DARK);
  }
  // Big flame over the middle tank + smoke.
  flame(ox + 77, oy + 62, 34, 40);
  smokePuff(ox + 118, oy + 26, 12);
  smokePuff(ox + 40, oy + 30, 10);
  // Ground + pipe.
  fillRect(ox, oy + 98, w, 5, GROUND);
  rectStroke(ox, oy, w, h, INK, 2);
}
function drawEcb(ox: number, oy: number, w: number, h: number): void {
  fillRect(ox, oy, w, h, SKY2);
  // Bank building with pediment + columns.
  poly(
    [
      [ox + 18, oy + 34],
      [ox + 75, oy + 14],
      [ox + 132, oy + 34],
    ],
    BLDG,
  );
  for (let i = 0; i < 4; i++) {
    fillRect(ox + 24 + i * 28, oy + 34, 10, 48, BLDG2);
  }
  fillRect(ox + 18, oy + 82, 114, 6, BLDG);
  fillRect(ox + 12, oy + 88, 126, 6, DARK);
  // Circle of stars above the pediment.
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI * 2) / 8;
    disc(ox + 75 + Math.cos(a) * 9, oy + 24 + Math.sin(a) * 9 * 0.4 - 12, 2, YELLOW);
  }
  rectStroke(ox, oy, w, h, INK, 2);
}
function drawSaudi(ox: number, oy: number, w: number, h: number): void {
  fillRect(ox, oy, w, h, SKY2);
  // Refinery towers.
  fillRect(ox + 14, oy + 46, 22, 52, BLDG);
  fillRect(ox + 42, oy + 34, 18, 64, BLDG2);
  fillRect(ox + 66, oy + 56, 26, 42, BLDG);
  fillRect(ox + 42, oy + 28, 18, 6, DARK);
  for (let wy = oy + 52; wy < oy + 92; wy += 12) {
    fillRect(ox + 18, wy, 14, 5, PAPER);
  }
  // Big flame dominating the illustration.
  flame(ox + 108, oy + 98, 44, 62);
  smokePuff(ox + 128, oy + 22, 12);
  smokePuff(ox + 100, oy + 14, 9);
  fillRect(ox, oy + 98, w, 5, GROUND);
  rectStroke(ox, oy, w, h, INK, 2);
}

// ---------- Africa strip ----------
function drawAfrica(ox: number, oy: number, w: number, h: number): void {
  fillRect(ox, oy, w, h, SKY2);
  fillRect(ox, oy + h - 14, w, 14, GROUND);
  tent(ox + 52, oy + h - 14, 74, 40);
  tent(ox + 128, oy + h - 14, 56, 30);
  virus(ox + 178, oy + 30, 13);
  virus(ox + 210, oy + 52, 10);
  virus(ox + 150, oy + 56, 8);
  rectStroke(ox, oy, w, h, INK, 2);
}

// ---------- secondary card text ----------
function drawCard(cx: number, cy: number, illo: (ox: number, oy: number, w: number, h: number) => void, head: string[], fact: string): void {
  const CW = 476;
  const CH = 109;
  illo(cx, cy + 3, 150, 103);
  const tx = cx + 162;
  drawText(tx, cy + 2, head[0], 3, INK);
  if (head[1]) drawText(tx, cy + 26, head[1], 3, INK);
  const lines = wrap(fact, 25);
  for (let i = 0; i < Math.min(3, lines.length); i++) {
    drawText(tx, cy + 52 + i * 18, lines[i], 2, INK);
  }
}

// ---------- page ----------
function main(): void {
  fillRect(0, 0, W, H, PAPER);

  // Masthead — big again (scale 13, ~v2 presence).
  drawTextCenter(512, 12, "THE WORLD", 13, INK);
  drawTextCenter(512, 110, "THURSDAY, 26 NOVEMBER 2026 - IN ONE IMAGE", 3, INK);
  fillRect(24, 138, 976, 3, INK);

  // Lead scene — tall (200 px), drones clear of smoke.
  drawLeadScene(24, 146, 976, 200);

  // Lead headline + facts.
  drawTextCenter(512, 358, "IRANIAN DRONE STRIKE", 5, INK);
  drawTextCenter(512, 395, "HITS KUWAIT AIR BASE", 5, INK);
  drawText(24, 440, "Two Italian technicians killed, two wounded in the strike on Thursday.", 2, INK);
  drawText(24, 459, "Italy and Kuwait blame Iran; Tehran denies it, says FM Abbas Araghchi.", 2, INK);
  drawText(24, 478, "Target: a Kuwaiti air-defence surveillance station.", 2, INK);
  fillRect(24, 500, 976, 2, INK);

  // Secondaries — 2x2 grid, incl. Bangkok (Asia-Pacific) as a full story.
  drawCard(24, 510, drawUkraine, ["RUSSIAN MISSILE", "HITS KYIV MALL"], "7 hurt, 2 seriously, in Desnianskyi district - Mayor Klitschko.");
  drawCard(524, 510, drawBangkok, ["BANGKOK OIL DEPOT", "BLAST"], "Explosion at depot; residents evacuated.");
  drawCard(24, 630, drawEcb, ["EU NAMES NEXT", "ECB CHIEF"], "Pablo Hernandez de Cos to succeed Christine Lagarde on 7 Feb 2027.");
  drawCard(524, 630, drawSaudi, ["HOUTHI STRIKE HITS", "SAUDI REFINERY"], "One worker killed at Jazan; operations halted.");

  // Africa strip — large, Ebola kept here.
  rectStroke(24, 749, 976, 96, INK, 2);
  drawAfrica(30, 755, 236, 84);
  drawText(282, 754, "EBOLA IN DR CONGO", 4, INK);
  drawText(282, 786, "12,021 CASES, FASTEST ON RECORD", 3, INK);
  drawText(282, 811, "Nearly 6,000 dead in the fastest Ebola outbreak ever.", 2, INK);
  drawText(282, 828, "Bundibugyo virus has no approved vaccine or treatment.", 2, INK);

  // Briefs — short, scale 2, spaced.
  drawText(24, 858, "• UK net migration falls to 77,000 - lowest since 1997 outside the pandemic.", 2, INK);
  drawText(24, 880, "• Kim Jong Un urges wider spread of tactical nuclear weapons.", 2, INK);
  drawText(24, 902, "• Guinea-Bissau junta delays election to November 2028.", 2, INK);

  // Sources — 10 px clear of the last brief.
  drawText(24, 926, "Sources: Reuters, BBC, CNN, UN News, AP, Consilium, ONS.", 2, GREY);

  // Footer.
  fillRect(24, 952, 976, 2, INK);
  drawTextCenter(512, 964, "THE WORLD - THURSDAY, 26 NOVEMBER 2026 - PAGE 1", 2, GREY);

  const png = encodePNG();
  const outDir = process.env.OUTPUT_DIR ?? "/output";
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "entry.png"), png);
  const dossier = {
    title: "THE WORLD",
    date: "2026-11-26",
    version: "v4",
    entry_png_sha256: createHash("sha256").update(png).digest("hex"),
    facts: [
      "Lead: Iranian drone strike on a Kuwaiti air-defence surveillance station, Thu 26 Nov 2026; 2 Italian technicians (Rheinmetall Italia) killed, 2 wounded (Pakistani national, Kuwaiti army captain); Italy and Kuwait blame Iran; Iran denies it (FM Abbas Araghchi). Sources: Reuters, BBC, CNN.",
      "Ukraine: Russian ballistic missile hit a shopping mall in Desnianskyi district, Kyiv, overnight; 7 hurt, 2 seriously (Mayor Klitschko). Source: Reuters.",
      "Bangkok: explosion at an oil depot; residents evacuated. Source: Reuters.",
      "Europe: European Council proposed Pablo Hernandez de Cos as next ECB president, succeeding Christine Lagarde on 7 Feb 2027. Sources: Reuters, Consilium, WSJ, CNN.",
      "Saudi Arabia: Houthi strike on Jazan refinery; 1 worker killed, operations halted.",
      "Africa: Ebola in DR Congo passes 12,021 confirmed cases, nearly 6,000 dead; fastest Ebola outbreak on record; Bundibugyo virus has no approved vaccine or treatment. Sources: UN News, AP/NPR.",
      "Brief: UK net migration 77,000, lowest since 1997 outside the pandemic (ONS).",
      "Brief: Kim Jong Un urges wider spread of tactical nuclear weapons.",
      "Brief: Guinea-Bissau junta delays election to November 2028, a year after the 26 Nov 2025 coup. Sources: Reuters, AP.",
    ],
  };
  writeFileSync(join(outDir, "dossier.json"), JSON.stringify(dossier, null, 2) + "\n");
}

// ---------- PNG encoder (zlib deflate, filter 0) ----------
const CRC_TABLE: number[] = (() => {
  const t: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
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
function encodePNG(): Buffer {
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0;
    raw.set(img.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

main();
