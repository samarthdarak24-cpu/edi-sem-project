// Minimal dependency-free PDF writer.
//
// The project ships invoices, payment receipts, quality certificates and
// traceability certificates as real downloads. Pulling in a PDF library just
// for text documents is unnecessary, so this module emits a valid PDF 1.4
// document with the standard Helvetica fonts. It supports:
//   - multiple pages (automatic page breaks)
//   - bold / regular text, headings and simple horizontal rules
//   - automatic line wrapping at the page margin
//   - ASCII sanitisation (the base-14 fonts are WinAnsi, not Unicode)
//
// Everything is deliberately synchronous: the documents are small and the
// route handlers already have the data in memory.

type RGB = [number, number, number];

export type PdfShape =
  | {
      type: 'rect';
      x: number;
      y: number;
      w: number;
      h: number;
      fill?: RGB;
      stroke?: RGB;
      width?: number;
    }
  | {
      type: 'line';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      color?: RGB;
      width?: number;
    }
  | {
      type: 'circle';
      cx: number;
      cy: number;
      r: number;
      fill?: RGB;
      stroke?: RGB;
      width?: number;
    };

export interface PdfBlock {
  /** Text to draw. Newlines split into separate lines. Omit when using shape. */
  text?: string;
  /** Use the bold face. */
  bold?: boolean;
  /** Font size in points (default 10.5). */
  size?: number;
  /** Extra vertical space before this block, in points. */
  gapBefore?: number;
  /** Draw a thin rule instead of text. */
  rule?: boolean;
  /** Indent from the left margin, in points. */
  indent?: number;
  /** Draw the text right-aligned inside the content width. */
  align?: 'left' | 'right' | 'center';
  /** Text colour. */
  color?: RGB;
  /** Absolute Y from the page bottom; does not move the layout cursor. */
  atY?: number;
  /** Decorative shape, drawn without advancing the layout cursor. */
  shape?: PdfShape;
}

const PAGE_WIDTH = 595.28; // A4
const PAGE_HEIGHT = 841.89;
const MARGIN = 48;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const BOTTOM = 56;

/** Replace characters the base-14 fonts cannot encode. */
function sanitize(input: string): string {
  return String(input ?? '')
    .replace(/\u20b9/g, 'Rs. ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u00a0/g, ' ')
    .replace(/[^\x20-\x7e\n\r\t]/g, '?');
}

/** Escape a PDF literal string. */
function pdfString(input: string): string {
  return sanitize(input)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/\r/g, '');
}

/** Approximate Helvetica advance width. Good enough for wrapping. */
function textWidth(text: string, size: number): number {
  return text.length * size * 0.52;
}

function wrap(text: string, size: number, maxWidth: number): string[] {
  const out: string[] = [];
  for (const rawLine of sanitize(text).split('\n')) {
    const words = rawLine.split(/\s+/).filter((w) => w.length > 0);
    if (words.length === 0) {
      out.push('');
      continue;
    }
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (textWidth(candidate, size) <= maxWidth || current === '') {
        current = candidate;
      } else {
        out.push(current);
        current = word;
      }
    }
    if (current) out.push(current);
  }
  return out.length ? out : [''];
}

function escapePdfText(text: string): string {
  return pdfString(text);
}

const rgb = (c: RGB = [0.1, 0.1, 0.1]) => `${c[0]} ${c[1]} ${c[2]}`;

function shapeCommand(shape: PdfShape): string {
  if (shape.type === 'rect') {
    const out: string[] = [];
    if (shape.fill) out.push(`${rgb(shape.fill)} rg ${shape.x} ${shape.y} ${shape.w} ${shape.h} re f`);
    if (shape.stroke) {
      out.push(`${rgb(shape.stroke)} RG ${shape.width ?? 1} w ${shape.x} ${shape.y} ${shape.w} ${shape.h} re S`);
    }
    return out.join('\n');
  }
  if (shape.type === 'line') {
    return `${rgb(shape.color ?? [0.72, 0.72, 0.72])} RG ${shape.width ?? 0.7} w ${shape.x1} ${shape.y1} m ${shape.x2} ${shape.y2} l S`;
  }
  const { cx, cy, r } = shape;
  const k = r * 0.5523;
  const path = [
    `${cx + r} ${cy} m`,
    `${cx + r} ${cy + k} ${cx + k} ${cy + r} ${cx} ${cy + r} c`,
    `${cx - k} ${cy + r} ${cx - r} ${cy + k} ${cx - r} ${cy} c`,
    `${cx - r} ${cy - k} ${cx - k} ${cy - r} ${cx} ${cy - r} c`,
    `${cx + k} ${cy - r} ${cx + r} ${cy - k} ${cx + r} ${cy} c`,
  ].join(' ');
  const out: string[] = [];
  if (shape.fill) out.push(`${rgb(shape.fill)} rg ${path} f`);
  if (shape.stroke) out.push(`${rgb(shape.stroke)} RG ${shape.width ?? 1} w ${path} S`);
  return out.join('\n');
}

/** Lay blocks out into pages of drawing commands. */
function layout(blocks: PdfBlock[]): string[] {
  const pages: string[] = [];
  let commands: string[] = [];
  let y = PAGE_HEIGHT - MARGIN;

  const startPage = () => {
    commands = [];
    y = PAGE_HEIGHT - MARGIN;
  };
  const endPage = () => {
    if (commands.length) pages.push(commands.join('\n'));
    commands = [];
  };

  startPage();

  for (const block of blocks) {
    if (block.shape) {
      const cmd = shapeCommand(block.shape);
      if (cmd) commands.push(cmd);
      continue;
    }

    const size = block.size ?? 10.5;
    const lineHeight = size * 1.55;
    const gap = block.gapBefore ?? 0;

    if (block.rule) {
      if (y - gap - 6 < BOTTOM) {
        endPage();
        startPage();
      }
      y -= gap + 6;
      commands.push(
        `0.72 0.72 0.72 RG 0.7 w ${MARGIN} ${y.toFixed(2)} m ${(PAGE_WIDTH - MARGIN).toFixed(2)} ${y.toFixed(2)} l S`,
      );
      y -= 6;
      continue;
    }

    const indent = block.indent ?? 0;
    const maxWidth = CONTENT_WIDTH - indent;
    const lines = wrap(block.text ?? '', size, maxWidth);

    lines.forEach((line, lineIndex) => {
      let drawY: number;
      if (block.atY != null) {
        drawY = block.atY - lineIndex * lineHeight;
      } else {
        if (y - gap - lineHeight < BOTTOM) {
          endPage();
          startPage();
        }
        y -= gap + lineHeight;
        drawY = y;
      }
      const font = block.bold ? '/F2' : '/F1';
      let x = MARGIN + indent;
      if (block.align === 'right') {
        x = PAGE_WIDTH - MARGIN - textWidth(line, size);
      } else if (block.align === 'center') {
        x = MARGIN + (CONTENT_WIDTH - textWidth(line, size)) / 2;
      }
      // Always emit a colour: PDF graphics state persists between text blocks,
      // so omitting it would leak the previous (e.g. warning-red) colour.
      const colour = `${rgb(block.color ?? [0.12, 0.12, 0.12])} rg `;
      commands.push(
        `BT ${colour}${font} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${drawY.toFixed(2)} Tm (${escapePdfText(line)}) Tj ET`,
      );
    });
  }
  endPage();
  return pages.length ? pages : [''];
}

/**
 * Build a complete PDF file from a list of text blocks.
 * Returns a Buffer so Express can send it with `res.send(buffer)`.
 */
export function buildPdf(blocks: PdfBlock[]): Buffer {
  const pages = layout(blocks);

  const objects: string[] = [];
  const pageObjectIds: number[] = [];

  // Object 1: catalog, 2: pages, 3/4: fonts. Page + content objects follow.
  const firstPageObject = 5;
  pages.forEach((_, i) => pageObjectIds.push(firstPageObject + i * 2));

  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  objects.push(
    `<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`,
  );
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

  pages.forEach((content, i) => {
    const pageId = pageObjectIds[i];
    const contentId = pageId + 1;
    const stream = content;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    objects.push(`<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`);
  });

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });

  const xrefOffset = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (const offset of offsets) {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  pdf +=
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n` +
    `startxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'latin1');
}

/** Format a number as Indian rupees for documents (ASCII only). */
export function inr(value: number | null | undefined): string {
  const n = Number(value ?? 0);
  return `Rs. ${Math.round(n).toLocaleString('en-IN')}`;
}

/** Format an ISO date as "DD Mon YYYY". */
export function docDate(value: string | Date | null | undefined): string {
  if (!value) return '-';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}
