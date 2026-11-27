// news-image-20261126 v2 — "THE WORLD", Thursday 26 November 2026.
// Fresh rewrite for v2: 7x9 bitmap type, deeper lead scene (radar dishes fully
// visible, larger drones), Kyiv fact restored on three lines, and a fourth
// secondary story giving Africa main-page presence (DR Congo Ebola).
// Node 22 stdlib only. No network at run time. Deterministic: two runs write
// byte-identical /output/entry.png (1024x1024) + /output/dossier.json.
import * as fs from "node:fs";
import * as path from "node:path";
import * as crypto from "node:crypto";
import * as zlib from "node:zlib";

// ---------------------------------------------------------------- canvas
const W = 1024;
const H = 1024;
const buf = new Uint8Array(W * H * 3);

type RGB = [number, number, number];
const PAPER: RGB = [244, 239, 228];
const INK: RGB = [20, 20, 20];
const RED: RGB = [176, 32, 32];
const GREY: RGB = [110, 110, 104];
const NAVY1: RGB = [12, 26, 48];
const NAVY2: RGB = [18, 38, 74];
const NAVY3: RGB = [27, 58, 94];
const NAVY4: RGB = [36, 72, 110];
const GOLD: RGB = [216, 194, 122];
const PALE: RGB = [232, 228, 210];

let clipX0 = 0, clipY0 = 0, clipX1 = W, clipY1 = H;
function setClip(x: number, y: number, w: number, h: number): void {
  clipX0 = x; clipY0 = y; clipX1 = x + w; clipY1 = y + h;
}
function clearClip(): void { clipX0 = 0; clipY0 = 0; clipX1 = W; clipY1 = H; }

function px(x: number, y: number, c: RGB): void {
  const xi = Math.round(x), yi = Math.round(y);
  if (xi < clipX0 || xi >= clipX1 || yi < clipY0 || yi >= clipY1) return;
  const i = (yi * W + xi) * 3;
  buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2];
}
function fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
  const x0 = Math.max(Math.round(x), clipX0), y0 = Math.max(Math.round(y), clipY0);
  const x1 = Math.min(Math.round(x + w), clipX1), y1 = Math.min(Math.round(y + h), clipY1);
  for (let yy = y0; yy < y1; yy++) {
    let i = (yy * W + x0) * 3;
    for (let xx = x0; xx < x1; xx++) { buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; i += 3; }
  }
}
function hline(x: number, y: number, w: number, c: RGB): void { fillRect(x, y, w, 1, c); }
function vline(x: number, y: number, h: number, c: RGB): void { fillRect(x, y, 1, h, c); }
function frame(x: number, y: number, w: number, h: number, t: number, c: RGB): void {
  fillRect(x, y, w, t, c); fillRect(x, y + h - t, w, t, c);
  fillRect(x, y, t, h, c); fillRect(x + w - t, y, t, h, c);
}
function line(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
  let ax = Math.round(x0), ay = Math.round(y0);
  const bx = Math.round(x1), by = Math.round(y1);
  const dx = Math.abs(bx - ax), dy = -Math.abs(by - ay);
  const sx = ax < bx ? 1 : -1, sy = ay < by ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    px(ax, ay, c);
    if (ax === bx && ay === by) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; ax += sx; }
    if (e2 <= dx) { err += dx; ay += sy; }
  }
}
function disc(cx: number, cy: number, r: number, c: RGB): void {
  const rr = Math.round(r);
  for (let dy = -rr; dy <= rr; dy++) {
    const dx = Math.floor(Math.sqrt(rr * rr - dy * dy));
    fillRect(cx - dx, cy + dy, dx * 2 + 1, 1, c);
  }
}
function ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB): void {
  const rxi = Math.round(rx), ryi = Math.round(ry);
  for (let dy = -ryi; dy <= ryi; dy++) {
    const t = 1 - (dy * dy) / (ryi * ryi);
    if (t < 0) continue;
    const dx = Math.floor(rxi * Math.sqrt(t));
    fillRect(cx - dx, cy + dy, dx * 2 + 1, 1, c);
  }
}
function poly(pts: Array<[number, number]>, c: RGB): void {
  // Scanline fill of a simple polygon.
  let minY = Infinity, maxY = -Infinity;
  for (const [, y] of pts) { minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  for (let y = Math.ceil(minY); y <= Math.floor(maxY); y++) {
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[(i + 1) % pts.length];
      if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
        xs.push(x0 + ((y - y0) / (y1 - y0)) * (x1 - x0));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      fillRect(Math.ceil(xs[k]), y, Math.floor(xs[k + 1]) - Math.ceil(xs[k]) + 1, 1, c);
    }
  }
}
function tri(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: RGB): void {
  poly([[x0, y0], [x1, y1], [x2, y2]], c);
}

// Deterministic pseudo-random (fixed seed) for stars.
let seed = 20261126;
function rnd(): number {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
}

// ---------------------------------------------------------------- 7x9 font
// Every glyph is 9 rows of 7 cells ("1" = ink). Caps, lowercase, digits,
// punctuation. Designed fresh for v2: taller x-height and open counters so
// body text stays readable when the page is viewed at ~300 px.
const GLYPHS: Record<string, string[]> = {
  A: ["..111..", ".11.11.", "11...11", "11...11", "1111111", "11...11", "11...11", "11...11", "11...11"],
  B: ["111111.", "11...11", "11...11", "11...11", "111111.", "11...11", "11...11", "11...11", "111111."],
  C: [".11111.", "11...11", "11.....", "11.....", "11.....", "11.....", "11.....", "11...11", ".11111."],
  D: ["111110.", "11..11.", "11...11", "11...11", "11...11", "11...11", "11...11", "11..11.", "111110."],
  E: ["1111111", "11.....", "11.....", "11.....", "111111.", "11.....", "11.....", "11.....", "1111111"],
  F: ["1111111", "11.....", "11.....", "11.....", "111111.", "11.....", "11.....", "11.....", "11....."],
  G: [".11111.", "11...11", "11.....", "11.....", "11..111", "11...11", "11...11", "11...11", ".111111"],
  H: ["11...11", "11...11", "11...11", "11...11", "1111111", "11...11", "11...11", "11...11", "11...11"],
  I: ["1111111", "...11..", "...11..", "...11..", "...11..", "...11..", "...11..", "...11..", "1111111"],
  J: ["..11111", ".....11", ".....11", ".....11", ".....11", ".....11", "11...11", "11...11", ".11111."],
  K: ["11...11", "11..11.", "11.11..", "1111...", "11111..", "11.11..", "11..11.", "11...11", "11...11"],
  L: ["11.....", "11.....", "11.....", "11.....", "11.....", "11.....", "11.....", "11.....", "1111111"],
  M: ["11...11", "111.111", "11.1.11", "11.1.11", "11...11", "11...11", "11...11", "11...11", "11...11"],
  N: ["11...11", "111..11", "1111.11", "11.1111", "11..111", "11...11", "11...11", "11...11", "11...11"],
  O: [".11111.", "11...11", "11...11", "11...11", "11...11", "11...11", "11...11", "11...11", ".11111."],
  P: ["111111.", "11...11", "11...11", "11...11", "111111.", "11.....", "11.....", "11.....", "11....."],
  Q: [".11111.", "11...11", "11...11", "11...11", "11...11", "11...11", "11.1111", "11..111", ".1111.1"],
  R: ["111111.", "11...11", "11...11", "11...11", "111111.", "1111...", "11.11..", "11..11.", "11...11"],
  S: [".11111.", "11...11", "11.....", "11.....", ".11111.", ".....11", ".....11", "11...11", ".11111."],
  T: ["1111111", "...11..", "...11..", "...11..", "...11..", "...11..", "...11..", "...11..", "...11.."],
  U: ["11...11", "11...11", "11...11", "11...11", "11...11", "11...11", "11...11", "11...11", ".11111."],
  V: ["11...11", "11...11", "11...11", "11...11", "11...11", "11...11", ".11.11.", ".11.11.", "..111.."],
  W: ["11...11", "11...11", "11...11", "11...11", "11...11", "11.1.11", "11.1.11", "111.111", "11...11"],
  X: ["11...11", "11...11", ".11.11.", "..111..", "..111..", ".11.11.", "11...11", "11...11", "11...11"],
  Y: ["11...11", "11...11", "11...11", ".11.11.", "..111..", "...11..", "...11..", "...11..", "...11.."],
  Z: ["1111111", ".....11", "....11.", "...11..", "..11...", ".11....", "11.....", "11.....", "1111111"],
  a: [".......", ".......", ".11111.", ".....11", ".111111", "11...11", "11...11", ".11111.", "......."],
  b: ["11.....", "11.....", "11.....", "111111.", "11...11", "11...11", "11...11", "11...11", "111111."],
  c: [".......", ".......", ".11111.", "11...11", "11.....", "11.....", "11...11", ".11111.", "......."],
  d: [".....11", ".....11", ".....11", ".111111", "11...11", "11...11", "11...11", "11...11", ".111111"],
  e: [".......", ".......", ".11111.", "11...11", "1111111", "11.....", "11...11", ".11111.", "......."],
  f: ["...111.", "..11...", "..11...", "1111111", "..11...", "..11...", "..11...", "..11...", "..11..."],
  g: [".......", ".......", ".111111", "11...11", "11...11", ".111111", ".....11", ".11111.", "11....."],
  h: ["11.....", "11.....", "11.....", "111111.", "11...11", "11...11", "11...11", "11...11", "11...11"],
  i: ["..11...", ".......", "..11...", "..11...", "..11...", "..11...", "..11...", "..11...", ".1111.."],
  j: ["....11.", ".......", "...11..", "...11..", "...11..", "...11..", "...11..", "11.11..", ".111..."],
  k: ["11.....", "11.....", "11.....", "11..11.", "11.11..", "1111...", "11.11..", "11..11.", "11...11"],
  l: ["..11...", "..11...", "..11...", "..11...", "..11...", "..11...", "..11...", "..11...", ".1111.."],
  m: [".......", ".......", ".......", "11.111.", "111.111", "11.1.11", "11...11", "11...11", "11...11"],
  n: [".......", ".......", ".......", "111111.", "11...11", "11...11", "11...11", "11...11", "11...11"],
  o: [".......", ".......", ".11111.", "11...11", "11...11", "11...11", "11...11", "11...11", ".11111."],
  p: [".......", ".......", "111111.", "11...11", "11...11", "111111.", "11.....", "11.....", "11....."],
  q: [".......", ".......", ".111111", "11...11", "11...11", "11...11", ".111111", ".....11", ".....11"],
  r: [".......", ".......", ".......", "11.111.", "111..11", "11.....", "11.....", "11.....", "11....."],
  s: [".......", ".......", ".11111.", "11...11", ".1111..", "....11.", "11...11", ".11111.", "......."],
  t: ["..11...", "..11...", "1111111", "..11...", "..11...", "..11...", "..11...", "..11...", "...111."],
  u: [".......", ".......", ".......", "11...11", "11...11", "11...11", "11...11", "11...11", ".111111"],
  v: [".......", ".......", ".......", "11...11", "11...11", "11...11", ".11.11.", ".11.11.", "..111.."],
  w: [".......", ".......", ".......", "11...11", "11...11", "11.1.11", "11.1.11", "111.111", "11...11"],
  x: [".......", ".......", ".......", "11...11", ".11.11.", "..111..", ".11.11.", "11...11", "11...11"],
  y: [".......", ".......", ".......", "11...11", "11...11", "11...11", ".111111", ".....11", ".11111."],
  z: [".......", ".......", ".......", "1111111", "....11.", "...11..", "..11...", ".11....", "1111111"],
  "0": [".11111.", "11...11", "11...11", "11...11", "11...11", "11...11", "11...11", "11...11", ".11111."],
  "1": ["...11..", "..111..", ".11.11.", "...11..", "...11..", "...11..", "...11..", "...11..", ".111111"],
  "2": [".11111.", "11...11", ".....11", "....11.", "...11..", "..11...", ".11....", "11.....", "1111111"],
  "3": [".11111.", "11...11", ".....11", "....11.", "..1111.", ".....11", ".....11", "11...11", ".11111."],
  "4": ["....11.", "...111.", "..11.11", ".11..11", "1111111", ".....11", ".....11", ".....11", ".....11"],
  "5": ["1111111", "11.....", "11.....", "111111.", ".....11", ".....11", ".....11", "11...11", ".11111."],
  "6": [".11111.", "11...11", "11.....", "11.....", "111111.", "11...11", "11...11", "11...11", ".11111."],
  "7": ["1111111", ".....11", "....11.", "...11..", "..11...", "..11...", "..11...", "..11...", "..11..."],
  "8": [".11111.", "11...11", "11...11", ".11111.", "11...11", "11...11", "11...11", "11...11", ".11111."],
  "9": [".11111.", "11...11", "11...11", "11...11", ".111111", ".....11", ".....11", "11...11", ".11111."],
  " ": [".......", ".......", ".......", ".......", ".......", ".......", ".......", ".......", "......."],
  ".": [".......", ".......", ".......", ".......", ".......", ".......", ".......", "..11...", "..11..."],
  ",": [".......", ".......", ".......", ".......", ".......", ".......", "..11...", "..11...", ".11...."],
  "-": [".......", ".......", ".......", ".......", ".11111.", ".......", ".......", ".......", "......."],
  "—": [".......", ".......", ".......", ".......", "1111111", ".......", ".......", ".......", "......."],
  ":": [".......", ".......", "..11...", "..11...", ".......", "..11...", "..11...", ".......", "......."],
  ";": [".......", ".......", "..11...", "..11...", ".......", "..11...", "..11...", ".11....", "......."],
  "/": [".....11", ".....11", "....11.", "...11..", "..11...", ".11....", "11.....", "11.....", "......."],
  "(": ["....11.", "...11..", "..11...", "..11...", "..11...", "..11...", "..11...", "...11..", "....11."],
  ")": [".11....", "..11...", "...11..", "...11..", "...11..", "...11..", "...11..", "..11...", ".11...."],
  "&": [".1111..", "11..11.", "11..11.", ".1111..", "11.11..", "11..11.", "11..11.", "11..11.", ".111111"],
  "!": ["..11...", "..11...", "..11...", "..11...", "..11...", "..11...", ".......", "..11...", "..11..."],
  "?": [".11111.", "11...11", ".....11", "....11.", "...11..", "...11..", ".......", "...11..", "...11.."],
  "'": ["..11...", "..11...", "..11...", ".......", ".......", ".......", ".......", ".......", "......."],
  "•": [".......", ".......", ".......", ".1111..", ".1111..", ".1111..", ".......", ".......", "......."],
};
// Guard: every glyph row is exactly 7 cells.
for (const [ch, rows] of Object.entries(GLYPHS)) {
  if (rows.length !== 9) throw new Error(`glyph ${ch}: ${rows.length} rows`);
  for (const r of rows) if (r.length !== 7) throw new Error(`glyph ${ch}: row "${r}"`);
}

function textWidth(s: string, scale: number): number {
  return s.length * 8 * scale - scale;
}
function drawGlyph(ch: string, x: number, y: number, scale: number, c: RGB): void {
  const g = GLYPHS[ch] ?? GLYPHS[" "];
  for (let r = 0; r < 9; r++) {
    for (let col = 0; col < 7; col++) {
      if (g[r][col] === "1") fillRect(x + col * scale, y + r * scale, scale, scale, c);
    }
  }
}
function drawText(s: string, x: number, y: number, scale: number, c: RGB): void {
  let cx = x;
  for (const ch of s) { drawGlyph(ch, cx, y, scale, c); cx += 8 * scale; }
}
function drawTextC(s: string, cx: number, y: number, scale: number, c: RGB): void {
  drawText(s, Math.round(cx - textWidth(s, scale) / 2), y, scale, c);
}

// ---------------------------------------------------------------- PNG encode
const CRC_TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(b: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length);
  return out;
}
function encodePNG(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0;
    Buffer.from(buf.buffer, y * W * 3, W * 3).copy(raw, y * (1 + W * 3) + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr), pngChunk("IDAT", idat), pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- scenes
function drawLeadScene(x0: number, y0: number, w: number, h: number): void {
  setClip(x0, y0, w, h);
  // Night sky in four horizontal bands, darker at the top.
  fillRect(x0, y0, w, h * 0.28, NAVY1);
  fillRect(x0, y0 + h * 0.28, w, h * 0.26, NAVY2);
  fillRect(x0, y0 + h * 0.54, w, h * 0.26, NAVY3);
  fillRect(x0, y0 + h * 0.80, w, h * 0.20, NAVY4);
  // Stars (fixed seed).
  for (let i = 0; i < 90; i++) {
    const sx = x0 + Math.floor(rnd() * w);
    const sy = y0 + Math.floor(rnd() * h * 0.62);
    const s = rnd() > 0.85 ? 2 : 1;
    fillRect(sx, sy, s, s, rnd() > 0.5 ? PALE : GOLD);
  }
  // Moon, top right.
  disc(x0 + w - 78, y0 + 46, 34, PALE);
  disc(x0 + w - 88, y0 + 38, 7, [200, 196, 178]);
  disc(x0 + w - 66, y0 + 56, 5, [200, 196, 178]);
  // Three radar dishes, fully visible on tall masts (left third).
  const masts: Array<[number, number, number]> = [
    [96, 268, 52], [196, 288, 44], [286, 306, 36],
  ];
  for (const [mx, dy, dr] of masts) {
    // Mast with lit panel dots.
    fillRect(mx - 4, dy, 8, y0 + h - dy, INK);
    for (let yy = dy + 14; yy < y0 + h - 8; yy += 16) fillRect(mx - 2, yy, 4, 4, GOLD);
    // Dish bowl: pale gold ellipse, dark rim, lattice spokes.
    ellipse(mx, dy - 6, dr, Math.round(dr * 0.55), GOLD);
    ellipse(mx, dy - 10, Math.round(dr * 0.82), Math.round(dr * 0.42), [238, 222, 168]);
    line(mx - dr + 6, dy - 6, mx + dr - 6, dy - 6, [120, 104, 60]);
    line(mx, dy - dr * 0.55 - 4, mx, dy + 2, [120, 104, 60]);
    disc(mx, dy - dr * 0.55 - 2, 3, RED);
  }
  // Two large quad-rotor drones, mid-sky (kept fully inside the scene band).
  for (const [dx, dy] of [[520, 196], [700, 198]] as const) {
    // Rotor discs.
    ellipse(dx - 34, dy - 16, 26, 6, [154, 167, 184]);
    ellipse(dx + 34, dy - 16, 26, 6, [154, 167, 184]);
    line(dx - 34, dy - 16, dx - 10, dy - 6, [90, 100, 114]);
    line(dx + 34, dy - 16, dx + 10, dy - 6, [90, 100, 114]);
    // Body + lights.
    fillRect(dx - 26, dy - 8, 52, 16, [52, 58, 66]);
    disc(dx - 20, dy, 4, [255, 60, 60]);
    disc(dx + 20, dy, 4, [80, 255, 120]);
    // Hanging payload line.
    line(dx, dy + 8, dx, dy + 22, [154, 167, 184]);
    disc(dx, dy + 24, 4, [232, 106, 31]);
  }
  // Explosion over the facility (right-centre): layered discs + debris.
  const ex = x0 + w - 190, ey = y0 + h - 62;
  disc(ex, ey, 56, [194, 46, 31]);
  disc(ex, ey, 40, [232, 106, 31]);
  disc(ex, ey, 25, [242, 183, 5]);
  disc(ex, ey, 12, [253, 230, 138]);
  for (let a = 0; a < 8; a++) {
    const ang = (a * Math.PI) / 4 + 0.35;
    line(ex + Math.cos(ang) * 58, ey + Math.sin(ang) * 58,
      ex + Math.cos(ang) * 84, ey + Math.sin(ang) * 84, [242, 183, 5]);
  }
  // Smoke puffs drifting left of the blast.
  ellipse(ex - 92, ey - 52, 34, 16, [107, 114, 128]);
  ellipse(ex - 58, ey - 70, 28, 14, [138, 148, 166]);
  ellipse(ex - 128, ey - 30, 24, 12, [90, 98, 112]);
  // Ground: skyline silhouette with lit windows.
  fillRect(x0, y0 + h - 26, w, 26, [8, 12, 22]);
  const skyline: Array<[number, number, number]> = [
    [330, 22, 26], [380, 30, 18], [430, 18, 34], [500, 26, 22], [560, 20, 30], [900, 24, 24], [940, 18, 20],
  ];
  for (const [bx, bh, bw] of skyline) {
    fillRect(x0 + bx, y0 + h - 26 - bh, bw, bh, [14, 20, 34]);
    for (let wy = y0 + h - 26 - bh + 5; wy < y0 + h - 30; wy += 9) {
      for (let wx = x0 + bx + 4; wx < x0 + bx + bw - 3; wx += 8) {
        if (((wx * 7 + wy * 13) % 5) < 3) fillRect(wx, wy, 2, 3, GOLD);
      }
    }
  }
  clearClip();
}

function drawUkraineScene(x: number, y: number, w: number, h: number): void {
  setClip(x, y, w, h);
  fillRect(x, y, w, h, [16, 22, 38]);
  for (let i = 0; i < 18; i++) fillRect(x + Math.floor(rnd() * w), y + Math.floor(rnd() * h * 0.4), 1, 1, PALE);
  // Missile streak.
  line(x + 40, y + 12, x + 150, y + 52, [240, 240, 230]);
  line(x + 44, y + 16, x + 150, y + 52, [200, 120, 60]);
  // City blocks with lit windows.
  const blocks: Array<[number, number, number]> = [[0, 44, 52], [58, 58, 44], [108, 38, 56], [170, 52, 48], [224, 62, 52], [282, 46, 38]];
  for (const [bx, bh, bw] of blocks) {
    fillRect(x + bx, y + h - bh, bw, bh, [8, 12, 22]);
    for (let wy = y + h - bh + 5; wy < y + h - 6; wy += 9) {
      for (let wx = x + bx + 4; wx < x + bx + bw - 3; wx += 8) {
        if (((wx * 3 + wy * 7) % 4) < 2) fillRect(wx, wy, 2, 3, GOLD);
      }
    }
  }
  // Fire glow on the struck block + smoke.
  disc(x + 130, y + h - 40, 16, [232, 106, 31]);
  disc(x + 130, y + h - 40, 8, [242, 183, 5]);
  ellipse(x + 150, y + 18, 22, 10, [107, 114, 128]);
  ellipse(x + 176, y + 10, 16, 8, [138, 148, 166]);
  clearClip();
}

function drawSaudiScene(x: number, y: number, w: number, h: number): void {
  setClip(x, y, w, h);
  fillRect(x, y, w, h, [14, 18, 32]);
  for (let i = 0; i < 16; i++) fillRect(x + Math.floor(rnd() * w), y + Math.floor(rnd() * h * 0.4), 1, 1, PALE);
  // Refinery towers and pipes.
  fillRect(x + 30, y + 26, 16, h - 26, [40, 46, 56]);
  fillRect(x + 60, y + 40, 12, h - 40, [40, 46, 56]);
  fillRect(x + 190, y + 30, 18, h - 30, [40, 46, 56]);
  fillRect(x + 230, y + 48, 12, h - 48, [40, 46, 56]);
  fillRect(x + 90, y + 58, 120, 6, [40, 46, 56]);
  fillRect(x + 110, y + 70, 90, 6, [40, 46, 56]);
  // Flare stack flame.
  tri(x + 148, y + 58, x + 138, y + 26, x + 158, y + 26, [232, 106, 31]);
  tri(x + 148, y + 58, x + 142, y + 36, x + 154, y + 36, [242, 183, 5]);
  disc(x + 148, y + 22, 5, [253, 230, 138]);
  // Ground glow.
  fillRect(x, y + h - 8, w, 8, [30, 22, 18]);
  clearClip();
}

function drawEuropeScene(x: number, y: number, w: number, h: number): void {
  setClip(x, y, w, h);
  fillRect(x, y, w, h, [220, 230, 242]);
  // Classical bank front: pediment, columns, steps.
  tri(x + 40, y + 34, x + w - 40, y + 34, x + w / 2, y + 8, [90, 104, 128]);
  disc(x + w / 2, y + 26, 7, [30, 60, 120]);
  fillRect(x + 40, y + 34, w - 80, 4, [70, 84, 108]);
  for (const cx of [70, 130, 190, 250]) {
    fillRect(x + cx, y + 38, 12, h - 56, [120, 132, 152]);
    fillRect(x + cx - 3, y + 38, 18, 4, [90, 104, 128]);
  }
  fillRect(x + 30, y + h - 18, w - 60, 4, [90, 104, 128]);
  fillRect(x + 20, y + h - 10, w - 40, 4, [70, 84, 108]);
  // Door.
  fillRect(x + w / 2 - 14, y + h - 46, 28, 28, [40, 56, 84]);
  clearClip();
}

function drawAfricaScene(x: number, y: number, w: number, h: number): void {
  setClip(x, y, w, h);
  fillRect(x, y, w, h, [18, 53, 36]);
  // Clinic tent + red cross.
  tri(x + 18, y + h - 10, x + 62, y + h - 10, x + 40, y + 12, [236, 232, 220]);
  fillRect(x + 34, y + 26, 12, 4, RED);
  fillRect(x + 38, y + 22, 4, 12, RED);
  // Virus dots with spikes.
  for (const [vx, vy, vr] of [[112, 22, 9], [132, 42, 7], [104, 46, 6]] as const) {
    disc(x + vx, y + vy, vr, [194, 46, 31]);
    for (let a = 0; a < 6; a++) {
      const ang = (a * Math.PI) / 3;
      line(x + vx + Math.cos(ang) * vr, y + vy + Math.sin(ang) * vr,
        x + vx + Math.cos(ang) * (vr + 5), y + vy + Math.sin(ang) * (vr + 5), [232, 106, 31]);
    }
  }
  clearClip();
}

// ---------------------------------------------------------------- page build
function build(): void {
  fillRect(0, 0, W, H, PAPER);
  frame(5, 5, W - 10, H - 10, 5, INK);
  frame(16, 16, W - 32, H - 32, 1, INK);

  // Masthead.
  drawTextC("THE WORLD", W / 2, 26, 10, INK);
  // Dateline.
  drawText("THURSDAY, 26 NOVEMBER 2026", 24, 124, 2, INK);
  const right = "IN ONE IMAGE";
  drawText(right, 1000 - textWidth(right, 2), 124, 2, RED);
  fillRect(24, 148, 976, 2, INK);

  // Lead scene + caption strip overlaid on its foot.
  drawLeadScene(24, 156, 976, 224);
  fillRect(24, 352, 976, 28, INK);
  drawTextC("KUWAIT CITY — AIR-DEFENCE STATION UNDER ATTACK", W / 2, 359, 2, PAPER);

  // Headline block.
  drawTextC("KUWAIT", W / 2, 388, 3, RED);
  drawTextC("IRANIAN DRONES KILL", W / 2, 422, 5, INK);
  drawTextC("TWO ITALIANS IN KUWAIT", W / 2, 474, 5, INK);
  drawTextC("Rheinmetall technicians die at air-defence station", W / 2, 528, 2, INK);
  drawTextC("Italy and Kuwait blame Iran; Tehran denies it", W / 2, 547, 2, INK);
  drawTextC("Two more wounded by falling debris", W / 2, 566, 2, INK);
  fillRect(24, 592, 976, 2, INK);

  // Secondary stories: three columns.
  const cols: Array<{ x: number; label: string; scene: (x: number, y: number, w: number, h: number) => void; head: [string, string]; facts: string[] }> = [
    {
      x: 24, label: "UKRAINE", scene: drawUkraineScene,
      head: ["MISSILES HIT KYIV", "SHOPPING CENTRE"],
      facts: ["Seven wounded in", "overnight strike;", "two in serious", "condition"],
    },
    {
      x: 352, label: "SAUDI ARABIA", scene: drawSaudiScene,
      head: ["HOUTHI STRIKE HITS", "JAZAN REFINERY"],
      facts: ["One worker killed;", "operations halted"],
    },
    {
      x: 680, label: "EUROPE", scene: drawEuropeScene,
      head: ["DE COS TO LEAD ECB", "SUCCEEDS LAGARDE"],
      facts: ["Spaniard to succeed", "Lagarde in February"],
    },
  ];
  for (const col of cols) {
    drawText(col.label, col.x, 600, 2, RED);
    col.scene(col.x, 624, 320, 92);
    drawText(col.head[0], col.x, 722, 2, INK);
    drawText(col.head[1], col.x, 741, 2, INK);
    let fy = 766;
    for (const f of col.facts) { drawText(f, col.x, fy, 2, INK); fy += 19; }
  }
  fillRect(24, 850, 976, 2, INK);

  // Africa strip: Ebola promoted from brief to a fourth secondary.
  drawAfricaScene(24, 858, 150, 60);
  drawText("AFRICA", 190, 860, 2, RED);
  drawText("EBOLA CASES PASS 12,000", 190, 880, 2, INK);
  drawText("Fastest-growing outbreak; nearly 6,000 dead", 190, 900, 2, INK);

  // Briefs.
  const briefs: Array<[RGB, string]> = [
    [[30, 60, 120], "UK — Net migration falls to 77,000, lowest since 1997"],
    [[200, 120, 20], "THAILAND — Blast at Bangkok oil depot; residents evacuated"],
    [[30, 120, 60], "NORTH KOREA — Kim urges wider tactical nuclear deployment"],
    [[120, 40, 160], "GUINEA-BISSAU — Junta delays elections until November 2028"],
  ];
  let by = 922;
  for (const [dot, t] of briefs) {
    fillRect(24, by + 4, 9, 9, dot);
    drawText(t, 40, by, 2, INK);
    by += 17;
  }
  drawText("Sources: Reuters / BBC / CNN / ONS / UN News / AP", 24, 994, 2, GREY);
}

// ---------------------------------------------------------------- main
function main(): void {
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  fs.mkdirSync(outDir, { recursive: true });
  build();
  const png = encodePNG();
  fs.writeFileSync(path.join(outDir, "entry.png"), png);
  const sha = crypto.createHash("sha256").update(png).digest("hex");
  const dossier = {
    title: "THE WORLD — Thursday, 26 November 2026",
    date: "2026-11-26",
    version: 2,
    stories: [
      {
        label: "KUWAIT",
        headline: "IRANIAN DRONES KILL TWO ITALIANS IN KUWAIT",
        facts: [
          "Two Rheinmetall Italia technicians killed at an air-defence surveillance station",
          "Italy and Kuwait blame Iran; Tehran denies the attack",
          "Two more wounded by falling debris",
        ],
        sources: ["Reuters", "BBC", "CNN"],
      },
      {
        label: "UKRAINE",
        headline: "MISSILES HIT KYIV SHOPPING CENTRE",
        facts: [
          "Seven wounded, two in serious condition",
          "Russian ballistic missiles hit a shopping centre and two buildings in Desnianskyi district",
        ],
        sources: ["Reuters"],
      },
      {
        label: "SAUDI ARABIA",
        headline: "HOUTHI STRIKE HITS JAZAN REFINERY",
        facts: ["One worker killed", "Operations halted"],
        sources: ["26 Nov multi-outlet brief"],
      },
      {
        label: "EUROPE",
        headline: "DE COS TO LEAD ECB, SUCCEEDS LAGARDE",
        facts: [
          "European Council put forward Pablo Hernandez de Cos as next ECB president",
          "He succeeds Christine Lagarde on 7 February 2027",
        ],
        sources: ["Reuters", "European Council"],
      },
      {
        label: "AFRICA",
        headline: "EBOLA CASES PASS 12,000",
        facts: [
          "12,021 confirmed cases, nearly 6,000 dead",
          "Fastest-growing Ebola outbreak in history; fighting blocks response",
        ],
        sources: ["UN News", "AP"],
      },
    ],
    briefs: [
      "UK — Net migration falls to 77,000, lowest since 1997",
      "THAILAND — Blast at Bangkok oil depot; residents evacuated",
      "NORTH KOREA — Kim urges wider tactical nuclear deployment",
      "GUINEA-BISSAU — Junta delays elections until November 2028",
    ],
    sources: ["Reuters", "BBC", "CNN", "ONS", "UN News", "AP"],
    entry_png_sha256: sha,
  };
  fs.writeFileSync(path.join(outDir, "dossier.json"), JSON.stringify(dossier, null, 2) + "\n");
  console.log(`entry.png ${png.length} bytes sha256 ${sha}`);
}

main();
