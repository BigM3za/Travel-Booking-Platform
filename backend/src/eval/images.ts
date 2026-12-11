// Owner: Member 1. Final evaluation (Seed List rows IMG, AL1, H1, I2, P1, P2): synthetic images and files,
// generated in code so no photo of a real person (or any real photo) is ever used, and no npm package is needed.
//
// - PNG: RGB, one IDAT chunk compressed with Node's zlib.
// - JPEG: a valid baseline JFIF file. Each 8x8 block is one solid colour (only DC coefficients, quantisation 1,
//   small custom Huffman tables), so the encoder stays tiny while every decoder reads it.
// - PDF: one page of text, with a correct cross-reference table (the upload rejection test, GEN-08).
import { crc32, deflateSync } from 'node:zlib';

export type Rgb = [number, number, number];
/** A picture is a colour for each point; x and y run from 0 to 1. */
export type Painter = (x: number, y: number) => Rgb;

const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ----------------------------------------------------------------------------------------------------- PNG
function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typed = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typed) >>> 0);
  return Buffer.concat([length, typed, crc]);
}

export function encodePng(width: number, height: number, paint: Painter): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8 bits, RGB, deflate, no filter method, no interlace
  const raw = Buffer.alloc((width * 3 + 1) * height);
  let o = 0;
  for (let y = 0; y < height; y++) {
    raw[o++] = 0; // filter: none
    for (let x = 0; x < width; x++) {
      const [r, g, b] = paint((x + 0.5) / width, (y + 0.5) / height);
      raw[o++] = clamp(r);
      raw[o++] = clamp(g);
      raw[o++] = clamp(b);
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------------------------------- JPEG
class BitWriter {
  private bytes: number[] = [];
  private current = 0;
  private count = 0;
  write(value: number, length: number): void {
    for (let i = length - 1; i >= 0; i--) {
      this.current = (this.current << 1) | ((value >> i) & 1);
      if (++this.count === 8) this.flushByte();
    }
  }
  private flushByte(): void {
    this.bytes.push(this.current);
    if (this.current === 0xff) this.bytes.push(0x00); // byte stuffing
    this.current = 0;
    this.count = 0;
  }
  finish(): Buffer {
    while (this.count !== 0) this.write(1, 1); // pad the last byte with 1 bits
    return Buffer.from(this.bytes);
  }
}

function segment(marker: number, data: Buffer): Buffer {
  const head = Buffer.alloc(4);
  head.writeUInt16BE(0xff00 | marker, 0);
  head.writeUInt16BE(data.length + 2, 2);
  return Buffer.concat([head, data]);
}

/** Bit length of |v| (the JPEG "category" of a DC difference). */
const category = (v: number) => (v === 0 ? 0 : Math.floor(Math.log2(Math.abs(v))) + 1);

/**
 * A baseline JPEG. `padTo` adds comment segments until the file has at least that many bytes (still a valid
 * JPEG): it makes the "over 5 MB" test file of the Seed List (row IMG) without a huge picture.
 */
export function encodeJpeg(width: number, height: number, paint: Painter, padTo = 0): Buffer {
  const bw = Math.ceil(width / 8);
  const bh = Math.ceil(height / 8);
  const ones = Buffer.alloc(64, 1);
  // DC table: the 12 categories, each a 4-bit code (0000..1011). AC table: only end-of-block, the 1-bit code 0.
  const dcBits = Buffer.alloc(16);
  dcBits[3] = 12;
  const dcTable = Buffer.concat([Buffer.from([0x00]), dcBits, Buffer.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])]);
  const acBits = Buffer.alloc(16);
  acBits[0] = 1;
  const acTable = Buffer.concat([Buffer.from([0x10]), acBits, Buffer.from([0x00])]);

  const frame = Buffer.alloc(15);
  frame[0] = 8;
  frame.writeUInt16BE(height, 1);
  frame.writeUInt16BE(width, 3);
  frame[5] = 3;
  frame.set([1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0], 6);
  const scan = Buffer.from([3, 1, 0x00, 2, 0x00, 3, 0x00, 0, 63, 0]);

  const bits = new BitWriter();
  const previous = [0, 0, 0];
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      const [r, g, b] = paint(Math.min((bx * 8 + 4) / width, 1), Math.min((by * 8 + 4) / height, 1)).map(clamp);
      const ycc = [
        0.299 * r + 0.587 * g + 0.114 * b,
        128 - 0.168736 * r - 0.331264 * g + 0.5 * b,
        128 + 0.5 * r - 0.418688 * g - 0.081312 * b,
      ];
      for (let c = 0; c < 3; c++) {
        // A solid block's DC coefficient is 8 x (value - 128); quantisation is 1.
        const dc = Math.round(8 * (ycc[c] - 128));
        const diff = dc - previous[c];
        previous[c] = dc;
        const size = category(diff);
        bits.write(size, 4);
        if (size > 0) bits.write(diff < 0 ? diff + (1 << size) - 1 : diff, size);
        bits.write(0, 1); // end of block: every AC coefficient is 0
      }
    }
  }

  const parts = [
    Buffer.from([0xff, 0xd8]),
    segment(0xe0, Buffer.from([0x4a, 0x46, 0x49, 0x46, 0x00, 1, 1, 0, 0, 1, 0, 1, 0, 0])),
    segment(0xdb, Buffer.concat([Buffer.from([0x00]), ones])),
    segment(0xc0, frame),
    segment(0xc4, Buffer.concat([dcTable, acTable])),
  ];
  const tail = [segment(0xda, scan), bits.finish(), Buffer.from([0xff, 0xd9])];
  let size = [...parts, ...tail].reduce((n, b) => n + b.length, 0);
  const filler = Buffer.alloc(65_000, 0x20);
  filler.write('Synthetic padding for the evaluation upload-size test. ', 'ascii');
  while (size < padTo) {
    const comment = segment(0xfe, filler);
    parts.push(comment);
    size += comment.length;
  }
  return Buffer.concat([...parts, ...tail]);
}

// ----------------------------------------------------------------------------------------------------- PDF
export function simplePdf(text: string): Buffer {
  const safe = text.replace(/[()\\]/g, '');
  const stream = `BT /F1 18 Tf 72 720 Td (${safe}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((object, i) => {
    offsets.push(body.length);
    body += `${i + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) body += `${String(offset).padStart(10, '0')} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}

// ------------------------------------------------------------------------------------------- the pictures
const sky = (y: number, top: Rgb, bottom: Rgb) => mix(top, bottom, y);

/** Sunset over a river: sky gradient, sun, water with reflections. */
export const nileSunset: Painter = (x, y) => {
  if (y < 0.6) {
    const d = Math.hypot(x - 0.65, y - 0.42);
    return d < 0.09 ? [255, 214, 120] : sky(y / 0.6, [70, 60, 140], [250, 150, 90]);
  }
  const band = Math.sin(y * 60) * 0.5 + 0.5;
  return mix([30, 70, 120], [240, 150, 90], Math.abs(x - 0.65) < 0.08 ? 0.5 * band : 0.1 * band);
};

/** Desert dunes under a pale sky. */
export const dunes: Painter = (x, y) => {
  const ridge = 0.55 + 0.08 * Math.sin(x * 7) + 0.04 * Math.sin(x * 19);
  return y < ridge ? sky(y, [120, 180, 230], [230, 230, 240]) : mix([214, 170, 100], [170, 120, 60], (y - ridge) * 2);
};

/** Temple columns: stone pillars against the sky. */
export const columns: Painter = (x, y) => {
  if (y > 0.85) return [180, 150, 110];
  const pillar = Math.floor(x * 7) % 2 === 0 && y > 0.2;
  return pillar ? mix([210, 180, 130], [160, 130, 90], Math.abs((x * 7) % 1 - 0.5)) : sky(y, [100, 160, 220], [220, 210, 190]);
};

/** A hotel facade: a grid of lit windows. */
export const hotelFacade: Painter = (x, y) => {
  if (y < 0.15) return [130, 170, 210];
  const wx = (x * 10) % 1;
  const wy = (y * 12) % 1;
  return wx > 0.25 && wx < 0.75 && wy > 0.3 && wy < 0.8 ? [255, 220, 150] : [120, 100, 90];
};

/** A hotel pool by day. */
export const pool: Painter = (x, y) => (y < 0.4 ? sky(y, [90, 170, 240], [200, 230, 250]) : y < 0.5 ? [230, 220, 200] : mix([40, 160, 210], [20, 110, 170], Math.abs(Math.sin(x * 30 + y * 10))));

/** A hotel room: bed shape on a warm wall. */
export const room: Painter = (x, y) => {
  if (y > 0.6 && x > 0.2 && x < 0.8) return y < 0.68 ? [245, 245, 245] : [150, 60, 60];
  return y > 0.85 ? [120, 90, 60] : [235, 215, 180];
};

/** A city skyline at dusk. */
export const skyline: Painter = (x, y) => {
  const height = 0.45 + 0.25 * Math.abs(Math.sin(Math.floor(x * 12) * 1.7));
  return y > height ? [40, 40, 60] : sky(y, [30, 40, 90], [240, 130, 80]);
};

/** An airline logo: a ring and a wing on a plain background. */
export const airlineLogo = (hue: Rgb): Painter => (x, y) => {
  const d = Math.hypot(x - 0.5, y - 0.5);
  if (d > 0.32 && d < 0.4) return hue;
  if (Math.abs(y - 0.5 + (x - 0.5) * 0.4) < 0.05 && d < 0.32) return hue;
  return [250, 250, 252];
};

/** A coloured bar chart, for "6 valid images" variety. */
export const pattern = (seed: number): Painter => (x, y) => {
  const bar = Math.floor(x * 6);
  const hue: Rgb = [(seed * 50 + bar * 40) % 255, (seed * 90 + bar * 25) % 255, (seed * 30 + bar * 60) % 255];
  return y > 0.9 - 0.12 * ((bar + seed) % 6) ? hue : [245, 245, 245];
};

export const png = (paint: Painter, width = 320, height = 200) => encodePng(width, height, paint);
export const jpeg = (paint: Painter, width = 320, height = 200, padTo = 0) => encodeJpeg(width, height, paint, padTo);

/** A Multer-like file object for the services' upload methods (UploadsService.saveImage, GEN-08). */
export function uploadFile(buffer: Buffer, originalname: string): Express.Multer.File {
  const mimetype = originalname.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
  return { fieldname: 'image', originalname, encoding: '7bit', mimetype, size: buffer.length, buffer } as Express.Multer.File;
}
