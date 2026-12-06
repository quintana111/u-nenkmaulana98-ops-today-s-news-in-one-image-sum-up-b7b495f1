// Today's News in One Image — 6 December 2026
// Node 22, stdlib only. Own 5x7 bitmap font + own PNG encoder (node:zlib).
// No network, no clock, no randomness, no runtime file reads. Deterministic.
//
// Layout is table-driven: every story is a StoryZone row in ZONES, the
// ALSO TODAY band is driven by the ALSO list, and the chart by CANDLES.

import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

/* ------------------------------------------------------------------ */
/* Palette + canvas size                                               */
/* ------------------------------------------------------------------ */
type RGB = [number, number, number];
const CREAM: RGB = [247, 242, 231]; // #F7F2E7 paper
const NAVY: RGB = [27, 42, 74]; // #1B2A4A
const INK: RGB = [20, 20, 20]; // near-black body text
const RED: RGB = [163, 30, 34]; // #A31E22 accent
const FAINT: RGB = [205, 198, 182]; // hairline grid

const W = 1024;
const H = 1024;

/* ------------------------------------------------------------------ */
/* 5x7 bitmap font. Each glyph is 7 rows of 5 bits ("1" = ink).        */
/* Advance is 6px per char at scale 1 (5px glyph + 1px gap).           */
/* ------------------------------------------------------------------ */
const GLYPHS: Record<string, string[]> = {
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
  b: ["10000", "10000", "11110", "10001", "10001", "10001", "11110"],
  c: ["00000", "00000", "01110", "10000", "10000", "10001", "01110"],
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
  q: ["00000", "00000", "01111", "10001", "10001", "01111", "00001"],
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
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00110", "00100", "00000", "00100"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "—": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  $: ["00100", "01111", "10100", "01110", "00101", "11110", "00100"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
  "=": ["00000", "00000", "11111", "00000", "11111", "00000", "00000"],
  "*": ["00000", "10101", "01110", "11111", "01110", "10101", "00000"],
  _: ["00000", "00000", "00000", "00000", "00000", "00000", "11111"],
  "#": ["01010", "01010", "11111", "01010", "11111", "01010", "01010"],
  "@": ["01110", "10001", "10111", "10101", "10110", "10000", "01110"],
  "[": ["01110", "01000", "01000", "01000", "01000", "01000", "01110"],
  "]": ["01110", "00010", "00010", "00010", "00010", "00010", "01110"],
  "<": ["00010", "00100", "01000", "10000", "01000", "00100", "00010"],
  ">": ["01000", "00100", "00010", "00001", "00010", "00100", "01000"],
  "~": ["00000", "00000", "01001", "10110", "00000", "00000", "00000"],
  "^": ["00100", "01010", "10001", "00000", "00000", "00000", "00000"],
  "\\": ["10000", "01000", "01000", "00100", "00010", "00010", "00001"],
  "`": ["01000", "00100", "00000", "00000", "00000", "00000", "00000"],
  "{": ["00010", "00100", "00100", "01100", "00100", "00100", "00010"],
  "}": ["01000", "00100", "00100", "00110", "00100", "00100", "01000"],
  "|": ["00100", "00100", "00100", "00100", "00100", "00100", "00100"],
};

function glyphOf(ch: string): string[] {
  return GLYPHS[ch] ?? GLYPHS["?"];
}

/** Pixel width of a string at a scale (6px advance per char at scale 1). */
function measureText(text: string, scale: number): number {
  return [...text].length * 6 * scale;
}

/**
 * Greedy word wrap. maxChars is derived from the pixel budget so a line
 * can never cross its box; over-long single words are hard-truncated.
 */
function wrapLines(text: string, maxPx: number, scale: number): string[] {
  const maxChars = Math.max(1, Math.floor(maxPx / (6 * scale)));
  const lines: string[] = [];
  let cur = "";
  for (const raw of text.split(" ")) {
    const word = raw.length > maxChars ? raw.slice(0, maxChars) : raw;
    if (cur === "") {
      cur = word;
    } else if (cur.length + 1 + word.length <= maxChars) {
      cur += " " + word;
    } else {
      lines.push(cur);
      cur = word;
    }
  }
  if (cur !== "") lines.push(cur);
  return lines;
}

/* ------------------------------------------------------------------ */
/* Raster sheet (RGB buffer)                                           */
/* ------------------------------------------------------------------ */
class Sheet {
  readonly buf: Buffer = Buffer.alloc(W * H * 3);

  constructor() {
    this.fill(CREAM);
  }

  fill(c: RGB): void {
    for (let i = 0; i < W * H; i++) {
      this.buf[i * 3] = c[0];
      this.buf[i * 3 + 1] = c[1];
      this.buf[i * 3 + 2] = c[2];
    }
  }

  pixel(x: number, y: number, c: RGB): void {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const o = (y * W + x) * 3;
    this.buf[o] = c[0];
    this.buf[o + 1] = c[1];
    this.buf[o + 2] = c[2];
  }

  rect(x: number, y: number, w: number, h: number, c: RGB): void {
    for (let yy = y; yy < y + h; yy++) {
      for (let xx = x; xx < x + w; xx++) this.pixel(xx, yy, c);
    }
  }

  hline(x0: number, x1: number, y: number, c: RGB): void {
    for (let x = x0; x <= x1; x++) this.pixel(x, y, c);
  }

  vline(x: number, y0: number, y1: number, c: RGB): void {
    for (let y = y0; y <= y1; y++) this.pixel(x, y, c);
  }

  outline(x: number, y: number, w: number, h: number, c: RGB): void {
    this.rect(x, y, w, 1, c);
    this.rect(x, y + h - 1, w, 1, c);
    this.rect(x, y, 1, h, c);
    this.rect(x + w - 1, y, 1, h, c);
  }

  /** Draws text; bold adds a 1px rightward pass. Returns pixel width. */
  text(str: string, x: number, y: number, scale: number, c: RGB, bold = false): number {
    let cx = x;
    for (const ch of str) {
      const g = glyphOf(ch);
      for (let r = 0; r < 7; r++) {
        const row = g[r];
        for (let col = 0; col < 5; col++) {
          if (row[col] === "1") {
            this.rect(cx + col * scale, y + r * scale, scale, scale, c);
            if (bold) this.rect(cx + col * scale + 1, y + r * scale, scale, scale, c);
          }
        }
      }
      cx += 6 * scale;
    }
    return cx - x;
  }

  centred(str: string, y: number, scale: number, c: RGB, bold = false): void {
    this.text(str, Math.floor((W - measureText(str, scale)) / 2), y, scale, c, bold);
  }
}

/* ------------------------------------------------------------------ */
/* PNG encoder (zlib is stdlib). Buffer/.set only — no Uint8Array.copy. */
/* ------------------------------------------------------------------ */
const CRC_TABLE: number[] = (() => {
  const t: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t.push(c >>> 0);
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(
    crc32(Buffer.concat([Buffer.from(type, "ascii"), data])),
    8 + data.length,
  );
  return out;
}

function encodePng(s: Sheet): Buffer {
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter: none
    s.buf.copy(raw, y * (1 + W * 3) + 1, y * W * 3, (y + 1) * W * 3);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type 2 = RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

/* ------------------------------------------------------------------ */
/* Content — every string verbatim from the design spec.               */
/* ------------------------------------------------------------------ */
const MASTHEAD_TITLE = "THE SUNDAY DESK";
const MASTHEAD_DATE = "SUNDAY 6 DECEMBER 2026";
const FOOTER =
  "All stories dated 6 December 2026. Sources named on each story. — The Sunday Desk";
const CHART_CAPTION = "BTC/USD: $59,642 on 3 Dec to $41,679 on 5 Dec";

interface StoryZone {
  x: number;
  y: number;
  w: number;
  h: number;
  pad: number; // inner horizontal padding for headline/body/source
  head: string[]; // headline lines (concatenated = spec headline)
  headScale: number;
  headY: number;
  headPitch: number;
  deck?: string;
  deckY?: number;
  body: string;
  bodyY: number;
  bodyPitch: number;
  source: string;
  sourceY: number;
  border: boolean;
}

// Lead headline lines join (no space, hyphen split) to
// "BITCOIN FLASH-CRASHES TO $41,679". All other headlines join with spaces.
const ZONES: StoryZone[] = [
  {
    x: 40, y: 118, w: 580, h: 280, pad: 0,
    head: ["BITCOIN FLASH-", "CRASHES TO $41,679"],
    headScale: 3, headY: 128, headPitch: 30,
    deck: "Lowest since January 2024 as $3.62bn of leveraged bets are wiped out in a day.",
    deckY: 202,
    body: "Bitcoin steadied near $44,000 on Saturday after a five-minute plunge late on Friday dragged it to $41,679 on Coinbase. Forced selling wiped out $3.62bn in 24 hours across crypto markets, with 497,375 traders liquidated. The slide follows the NSA's 2 December post-quantum warning and record ETF outflows.",
    bodyY: 224, bodyPitch: 13,
    source: "Sources: QNC News, CoinGlass — 6 December 2026",
    sourceY: 296,
    border: false,
  },
  {
    x: 40, y: 408, w: 462, h: 190, pad: 12,
    head: ["WALTZ TO BE WHITE HOUSE", "PRESS SECRETARY"],
    headScale: 2, headY: 424, headPitch: 24,
    body: "President Donald Trump picks UN Ambassador Mike Waltz as his next press secretary, starting 1 January 2027. Waltz, who added a journalist to a Signal chat earlier this year, is the third senior communications appointment of Trump's second term.",
    bodyY: 482, bodyPitch: 13,
    source: "Source: Associated Press — 6 December 2026",
    sourceY: 552,
    border: true,
  },
  {
    x: 522, y: 408, w: 462, h: 190, pad: 12,
    head: ["MILITANTS SEIZE PAKISTAN", "MINE, HOLD 30 HOSTAGE"],
    headScale: 2, headY: 424, headPitch: 24,
    body: "Armed militants stormed the Reko Diq copper mine in southwestern Pakistan on Thursday, taking about 30 staff hostage, among them several Australian nationals. Security forces have surrounded the site as talks continue.",
    bodyY: 482, bodyPitch: 13,
    source: "Sources: Reuters, AP — 6 December 2026",
    sourceY: 552,
    border: true,
  },
  {
    x: 40, y: 608, w: 320, h: 150, pad: 10,
    head: ["NVIDIA DELAYS 10-Q, FLAGS", "WEAK CONTROLS"],
    headScale: 2, headY: 622, headPitch: 24,
    body: "Nvidia delayed its quarterly filing and disclosed material weaknesses in financial controls, days after chief Jensen Huang faced Senate questions on chip smuggling.",
    bodyY: 674, bodyPitch: 12,
    source: "Source: Reuters — 5 December 2026",
    sourceY: 734,
    border: true,
  },
  {
    x: 372, y: 608, w: 320, h: 150, pad: 10,
    head: ["BOLTON GETS SIX MONTHS", "IN PRISON"],
    headScale: 2, headY: 622, headPitch: 24,
    body: "Former national security adviser John Bolton was sentenced to six months after a court found him guilty of mishandling classified material.",
    bodyY: 674, bodyPitch: 12,
    source: "Source: AP — 6 December 2026",
    sourceY: 734,
    border: true,
  },
  {
    x: 664, y: 608, w: 320, h: 150, pad: 10,
    head: ["GAZA FORCE AIMS FOR 500", "TROOPS IN 60 DAYS"],
    headScale: 2, headY: 622, headPitch: 24,
    body: "The commander of the International Stabilization Force for Gaza said the force aims to have up to 500 troops within 60 days, starting from a base in Rafah.",
    bodyY: 674, bodyPitch: 12,
    source: "Source: Associated Press — 3 December 2026",
    sourceY: 734,
    border: true,
  },
];

/** Candlesticks: [open, high, low, close] — a falling run $59,642 -> $41,679. */
const CANDLES: Array<[number, number, number, number]> = [
  [59642, 60100, 58800, 59010],
  [59010, 59400, 57200, 57800],
  [57800, 58100, 55900, 56200],
  [56200, 56600, 54100, 54500],
  [54500, 54900, 52300, 52800],
  [52800, 53100, 50100, 50600],
  [50600, 51000, 48400, 48900],
  [48900, 49200, 46200, 46800],
  [46800, 47100, 44100, 44600],
  [44600, 45200, 41679, 44000],
];

/** The 32 ALSO TODAY one-liners, verbatim, in spec order (left col 1-16, right col 17-32). */
const ALSO: string[] = [
  "Tunnel fire in China kills 26, state media say",
  "Boat sinks off Tunisia; 23 migrants dead, 4 children",
  "Indonesia: 62 killed in riots after Papuan student attack",
  "Henna named UNESCO Intangible Cultural Heritage",
  "Indonesia unveils $194bn investment pipeline in Bali",
  "Spain election: PP first, majority with Vox",
  "Gukesh draws game 8 vs Sindarov at chess worlds",
  "KL Rahul named India's ODI vice-captain",
  "MI6 chief warns of 'potentially catastrophic' AI risks",
  "US F-16 crashes near Strait of Hormuz, pilot rescued",
  "Leaflet plane over Havana draws Cuba protest",
  "Gonzalez returns to Venezuela after 27 months in exile",
  "Israel: Eisenkot coalition talks run to Sunday deadline",
  "US payrolls: 6,000 jobs lost in November",
  "Modi attends police chiefs' conference in Tirupati",
  "Supreme Court to hear election-chiefs pleas on 8 Dec",
  "India 52nd in first India-chaired governance index",
  "Modi to visit Canada 11-12 Dec for trade deal",
  "India and Angola sign seven agreements",
  "US destroys Iranian mine-laying sea drone in Hormuz",
  "Houthis claim strikes on Jeddah port, Saudi gas plants",
  "DR Congo rebels seize Luvungi, push toward Uvira",
  "Kim Jong Un visits China, meets Xi in Beijing",
  "Sanchez resigns as Spanish Socialist leader",
  "UAE quits Sudan mediation Quad",
  "Senate sets Huang hearing; Nvidia chip checks widen",
  "Trump weighs Nvidia stake as Huang faces House panel",
  "OPEC+ agrees in principle to hold Q1 2027 output",
  "El Nino rains kill 34 in Ecuador",
  "Netanyahu-Eisenkot talks end without unity deal",
  "Hezbollah supporters block Beirut roads",
  "Monet's Water Lilies still challenge the eye at 100",
];

/* ------------------------------------------------------------------ */
/* ALSO TODAY geometry — the header/rule fix, with the arithmetic.     */
/*   band        y 768..958   (outline height 191, bottom edge y 958)  */
/*   header      y 778, scale 2 -> glyph box 778..791, bottom edge 792 */
/*   rule        y 794        -> 794 - 792 = 2px clear of header text  */
/*   rows        y 797 + i*10, scale 1, glyph height 7                */
/*   last row    top 947, glyph box 947..953, bottom edge 954          */
/*               -> 958 - 954 = 4px clear of the band bottom border    */
/* ------------------------------------------------------------------ */
const ALSO_X0 = 40;
const ALSO_X1 = 983;
const ALSO_Y0 = 768;
const ALSO_Y1 = 958;
const ALSO_HEAD_Y = 778;
const ALSO_RULE_Y = 794;
const ALSO_ROW_Y0 = 797;
const ALSO_PITCH = 10;
const ALSO_COLS = [54, 536]; // text x for the two columns (bullet sits 10px left)

/* ------------------------------------------------------------------ */
/* Renderers                                                           */
/* ------------------------------------------------------------------ */
function drawMasthead(s: Sheet): void {
  s.rect(0, 0, W, 108, NAVY);
  s.centred(MASTHEAD_TITLE, 20, 4, CREAM, true);
  s.centred(MASTHEAD_DATE, 62, 2, CREAM);
  s.hline(40, 983, 112, NAVY);
  s.hline(40, 983, 116, NAVY);
}

function drawZone(s: Sheet, z: StoryZone): void {
  if (z.border) {
    s.outline(z.x, z.y, z.w, z.h, NAVY);
    s.rect(z.x + 1, z.y + 1, z.w - 2, 3, RED);
  }
  z.head.forEach((line, i) => {
    s.text(line, z.x + z.pad, z.headY + i * z.headPitch, z.headScale, NAVY, true);
  });
  if (z.deck !== undefined && z.deckY !== undefined) {
    s.text(z.deck, z.x + z.pad, z.deckY, 1, INK);
  }
  const lines = wrapLines(z.body, z.w - 2 * z.pad, 1);
  lines.forEach((line, i) => {
    s.text(line, z.x + z.pad, z.bodyY + i * z.bodyPitch, 1, INK);
  });
  s.text(z.source, z.x + z.pad, z.sourceY, 1, NAVY);
}

function drawChart(s: Sheet): void {
  const bx = 640;
  const by = 126;
  const bw = 344;
  const bh = 226; // box y 126..351
  const plotTop = 156;
  const plotBottom = 326;
  const priceToY = (p: number): number =>
    plotBottom - Math.round(((p - 40000) * (plotBottom - plotTop)) / 22000);

  s.outline(bx, by, bw, bh, NAVY);
  s.text("BTC/USD", bx + 12, by + 10, 1, NAVY, true);

  // Horizontal gridlines + price labels ($40k/$50k/$60k).
  for (const p of [60000, 50000, 40000]) {
    const y = priceToY(p);
    s.hline(bx + 8, bx + bw - 9, y, FAINT);
    s.text("$" + Math.round(p / 1000) + "k", bx + 8, y - 8, 1, NAVY);
  }
  // Baseline.
  s.hline(bx + 8, bx + bw - 9, plotBottom, NAVY);

  // Falling red candles.
  CANDLES.forEach((c, i) => {
    const cx = 690 + i * 28;
    const mid = cx + 8;
    const yOpen = priceToY(c[0]);
    const yHigh = priceToY(c[1]);
    const yLow = priceToY(c[2]);
    const yClose = priceToY(c[3]);
    s.vline(mid, yHigh, yLow, RED);
    const top = Math.min(yOpen, yClose);
    const bottom = Math.max(yOpen, yClose);
    s.rect(cx, top, 16, Math.max(1, bottom - top), RED);
  });

  // Caption below the box, centred on the box.
  const capW = measureText(CHART_CAPTION, 1);
  s.text(CHART_CAPTION, bx + Math.floor((bw - capW) / 2), 366, 1, INK);
}

function drawAlsoToday(s: Sheet): void {
  s.outline(ALSO_X0, ALSO_Y0, ALSO_X1 - ALSO_X0 + 1, ALSO_Y1 - ALSO_Y0 + 1, NAVY);
  // Header text first, on its own — the rule goes below it, never through it.
  s.text("ALSO TODAY", ALSO_X0 + 4, ALSO_HEAD_Y, 2, NAVY, true);
  s.hline(ALSO_X0 + 1, ALSO_X1 - 1, ALSO_RULE_Y, NAVY);
  for (let row = 0; row < 16; row++) {
    const y = ALSO_ROW_Y0 + row * ALSO_PITCH;
    for (let col = 0; col < 2; col++) {
      const bulletX = ALSO_COLS[col] - 10;
      s.rect(bulletX, y + 2, 3, 3, RED);
      s.text(ALSO[col * 16 + row], ALSO_COLS[col], y, 1, INK);
    }
  }
}

function drawFooter(s: Sheet): void {
  s.hline(40, 983, 964, NAVY);
  s.centred(FOOTER, 984, 1, INK);
}

/* ------------------------------------------------------------------ */
/* Output path: MAKEFUN_OUTPUT_DIR -> OUTPUT_PATH -> argv[2] -> default */
/* Paths are resolved verbatim with path.resolve() (relative against    */
/* process.cwd(), absolute stays absolute, never onto the script dir).  */
/* ------------------------------------------------------------------ */
function resolveOutputPath(): string {
  const dir = process.env.MAKEFUN_OUTPUT_DIR;
  if (dir) return path.resolve(dir, "entry.png");
  const out = process.env.OUTPUT_PATH;
  if (out) return path.resolve(out);
  const arg = process.argv[2];
  if (arg) {
    const p = path.resolve(arg);
    if (fs.existsSync(p) && fs.statSync(p).isDirectory()) return path.join(p, "entry.png");
    return p;
  }
  return path.resolve("/output/entry.png");
}

function main(): void {
  const s = new Sheet();
  drawMasthead(s);
  for (const z of ZONES) drawZone(s, z);
  drawChart(s);
  s.hline(40, 983, 400, NAVY);
  s.hline(40, 983, 602, NAVY);
  s.hline(40, 983, 762, NAVY);
  drawAlsoToday(s);
  drawFooter(s);

  const out = resolveOutputPath();
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, encodePng(s));
}

main();
