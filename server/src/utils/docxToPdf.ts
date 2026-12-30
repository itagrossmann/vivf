import fs from 'node:fs';
import mammoth from 'mammoth';
import PDFDocument from 'pdfkit';

interface TextSpan {
  text: string;
  bold: boolean;
  italic: boolean;
}

type DocBlock =
  | { type: 'paragraph'; spans: TextSpan[]; isHeading?: boolean; headingLevel?: number }
  | { type: 'listItem'; spans: TextSpan[]; ordered?: boolean; index?: number }
  | { type: 'table'; rows: Array<Array<TextSpan[][]>> };

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function parseInlineSpans(html: string): TextSpan[] {
  const spans: TextSpan[] = [];
  let bold = false;
  let italic = false;

  const tokenRegex = /(<\/?(?:strong|b|em|i|br\s*\/?)>|<[^>]+>)|([^<]+)/gi;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(html)) !== null) {
    const [, tag, text] = match;
    if (tag) {
      const lower = tag.toLowerCase();
      if (lower === '<strong>' || lower === '<b>') bold = true;
      else if (lower === '</strong>' || lower === '</b>') bold = false;
      else if (lower === '<em>' || lower === '<i>') italic = true;
      else if (lower === '</em>' || lower === '</i>') italic = false;
      else if (lower.startsWith('<br')) {
        spans.push({ text: '\n', bold, italic });
      }
    } else if (text) {
      const decoded = decodeHtmlEntities(text);
      if (decoded) spans.push({ text: decoded, bold, italic });
    }
  }
  return spans;
}

function parseCellLines(cellHtml: string): TextSpan[][] {
  const lines: TextSpan[][] = [];
  const pRegex = /<p[^>]*>([\s\S]*?)<\/p>/gi;
  let m: RegExpExecArray | null;
  while ((m = pRegex.exec(cellHtml)) !== null) {
    const spans = parseInlineSpans(m[1]);
    // Split on explicit <br/> newlines into separate lines
    let current: TextSpan[] = [];
    for (const s of spans) {
      if (s.text.includes('\n')) {
        const parts = s.text.split('\n');
        parts.forEach((part, idx) => {
          if (part) current.push({ text: part, bold: s.bold, italic: s.italic });
          if (idx < parts.length - 1) {
            lines.push(current);
            current = [];
          }
        });
      } else {
        current.push(s);
      }
    }
    if (current.length > 0) lines.push(current);
  }
  if (lines.length === 0) {
    const fallback = parseInlineSpans(cellHtml);
    if (fallback.length > 0) lines.push(fallback);
  }
  return lines;
}

function parseHtmlToBlocks(html: string): DocBlock[] {
  const blocks: DocBlock[] = [];
  const blockRegex =
    /<(table|ul|ol|h[1-4]|p)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi;

  let m: RegExpExecArray | null;
  while ((m = blockRegex.exec(html)) !== null) {
    const tag = m[1].toLowerCase();
    const inner = m[2];

    if (tag === 'table') {
      const rows: Array<Array<TextSpan[][]>> = [];
      const trRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
      let tr: RegExpExecArray | null;
      while ((tr = trRegex.exec(inner)) !== null) {
        const cells: Array<TextSpan[][]> = [];
        const tdRegex = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi;
        let td: RegExpExecArray | null;
        while ((td = tdRegex.exec(tr[1])) !== null) {
          cells.push(parseCellLines(td[1]));
        }
        if (cells.length > 0) rows.push(cells);
      }
      if (rows.length > 0) blocks.push({ type: 'table', rows });
    } else if (tag === 'ul' || tag === 'ol') {
      const liRegex = /<li[^>]*>([\s\S]*?)<\/li>/gi;
      let li: RegExpExecArray | null;
      let idx = 1;
      while ((li = liRegex.exec(inner)) !== null) {
        const spans = parseInlineSpans(li[1]);
        if (spans.length > 0) {
          blocks.push({ type: 'listItem', spans, ordered: tag === 'ol', index: idx++ });
        }
      }
    } else if (tag.startsWith('h')) {
      const spans = parseInlineSpans(inner);
      if (spans.length > 0) {
        blocks.push({
          type: 'paragraph',
          spans,
          isHeading: true,
          headingLevel: Number(tag.slice(1)) || 2,
        });
      }
    } else {
      const spans = parseInlineSpans(inner);
      const plain = spans.map((s) => s.text).join('').trim();
      if (plain) {
        blocks.push({ type: 'paragraph', spans });
      }
    }
  }

  return blocks;
}

function resolveFontSet() {
  const candidates = [
    {
      regular: 'C:\\Windows\\Fonts\\arial.ttf',
      bold: 'C:\\Windows\\Fonts\\arialbd.ttf',
      italic: 'C:\\Windows\\Fonts\\ariali.ttf',
      boldItalic: 'C:\\Windows\\Fonts\\arialbi.ttf',
    },
    {
      regular: 'C:\\Windows\\Fonts\\times.ttf',
      bold: 'C:\\Windows\\Fonts\\timesbd.ttf',
      italic: 'C:\\Windows\\Fonts\\timesi.ttf',
      boldItalic: 'C:\\Windows\\Fonts\\timesbi.ttf',
    },
    {
      regular: '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
      bold: '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
      italic: '/usr/share/fonts/truetype/liberation/LiberationSans-Italic.ttf',
      boldItalic: '/usr/share/fonts/truetype/liberation/LiberationSans-BoldItalic.ttf',
    },
    {
      regular: '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
      bold: '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
      italic: '/usr/share/fonts/truetype/dejavu/DejaVuSans-Oblique.ttf',
      boldItalic: '/usr/share/fonts/truetype/dejavu/DejaVuSans-BoldOblique.ttf',
    },
  ];
  for (const c of candidates) {
    if (fs.existsSync(c.regular) && fs.existsSync(c.bold)) {
      return {
        regular: c.regular,
        bold: c.bold,
        italic: fs.existsSync(c.italic) ? c.italic : c.regular,
        boldItalic: fs.existsSync(c.boldItalic) ? c.boldItalic : c.bold,
      };
    }
  }
  return {
    regular: 'Helvetica',
    bold: 'Helvetica-Bold',
    italic: 'Helvetica-Oblique',
    boldItalic: 'Helvetica-BoldOblique',
  };
}

export async function convertDocxToPdfBuffer(docxFilePath: string, fallbackTitle: string): Promise<Buffer> {
  const { value: html } = await mammoth.convertToHtml({ path: docxFilePath });
  const blocks = parseHtmlToBlocks(html);
  const fonts = resolveFontSet();

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 54, bottom: 56, left: 56, right: 56 },
      bufferPages: true,
      info: {
        Title: fallbackTitle,
        Author: 'Västra Ingarö Vägförening — Digitalt Styrelserum',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const fontFor = (bold: boolean, italic: boolean) => {
      if (bold && italic) return fonts.boldItalic;
      if (bold) return fonts.bold;
      if (italic) return fonts.italic;
      return fonts.regular;
    };

    const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const leftX = doc.page.margins.left;
    const bottomLimit = doc.page.height - doc.page.margins.bottom - 16;

    const ensureSpace = (needed: number) => {
      if (doc.y + needed > bottomLimit) {
        doc.addPage();
      }
    };

    const renderSpans = (
      spans: TextSpan[],
      opts: { x: number; width: number; fontSize: number; lineGap?: number; forceBold?: boolean; color?: string }
    ) => {
      const cleaned = spans.filter((s) => s.text.length > 0);
      if (cleaned.length === 0) return;

      doc.fillColor(opts.color || '#1E293B');
      cleaned.forEach((span, idx) => {
        const isLast = idx === cleaned.length - 1;
        doc.font(fontFor(opts.forceBold || span.bold, span.italic)).fontSize(opts.fontSize);
        if (idx === 0) {
          doc.text(span.text, opts.x, doc.y, {
            width: opts.width,
            lineGap: opts.lineGap ?? 2.5,
            continued: !isLast,
          });
        } else {
          doc.text(span.text, {
            width: opts.width,
            lineGap: opts.lineGap ?? 2.5,
            continued: !isLast,
          });
        }
      });
    };

    blocks.forEach((block, blockIdx) => {
      if (block.type === 'paragraph') {
        const fullText = block.spans.map((s) => s.text).join('').trim();
        const allBold = block.spans.every((s) => s.bold || !s.text.trim());
        const isSectionPara = /^§\s*\d+/.test(fullText);

        if (blockIdx === 0 && (block.isHeading || allBold)) {
          doc.font(fonts.bold).fontSize(20).fillColor('#0D2C2B');
          doc.text(fullText, leftX, doc.y, { width: pageWidth });
          doc.y += 2;
        } else if (blockIdx === 1 && fullText.length < 100 && !isSectionPara) {
          doc.font(fonts.regular).fontSize(11).fillColor('#475569');
          doc.text(fullText, leftX, doc.y, { width: pageWidth });
          doc.y += 10;
        } else if (block.isHeading || isSectionPara) {
          ensureSpace(44);
          doc.y += 8;
          const size = block.headingLevel === 1 ? 16 : 12;
          renderSpans(block.spans, {
            x: leftX,
            width: pageWidth,
            fontSize: size,
            forceBold: true,
            color: '#0F172A',
          });
          doc.y += 4;
        } else {
          ensureSpace(24);
          renderSpans(block.spans, {
            x: leftX,
            width: pageWidth,
            fontSize: 10.5,
            lineGap: 2.5,
          });
          doc.y += 6;
        }
      } else if (block.type === 'listItem') {
        ensureSpace(22);
        const marker = block.ordered ? `${block.index}.` : '•';
        const indent = 16;
        const startY = doc.y;
        doc.font(fonts.bold).fontSize(10.5).fillColor('#0D2C2B');
        doc.text(marker, leftX + 4, startY, { width: indent - 4 });
        doc.y = startY;
        renderSpans(block.spans, {
          x: leftX + indent,
          width: pageWidth - indent,
          fontSize: 10.5,
          lineGap: 2.5,
        });
        doc.y += 4;
      } else if (block.type === 'table') {
        const colCount = Math.max(...block.rows.map((r) => r.length), 1);
        const firstRowText = block.rows[0]
          .flat()
          .flat()
          .map((s) => s.text)
          .join('');
        const isSignatureTable = /_{5,}/.test(firstRowText);

        if (isSignatureTable) {
          ensureSpace(85);
          doc.y += 20;
          const colW = (pageWidth - 24) / colCount;
          for (const row of block.rows) {
            const rowStartY = doc.y;
            let maxEndY = rowStartY;
            row.forEach((cellLines, cIdx) => {
              const cx = leftX + cIdx * (colW + 24);
              doc.y = rowStartY;
              for (const line of cellLines) {
                const lineText = line.map((s) => s.text).join('').trim();
                if (/^_{5,}$/.test(lineText)) {
                  doc
                    .moveTo(cx, doc.y + 12)
                    .lineTo(cx + colW - 12, doc.y + 12)
                    .lineWidth(0.75)
                    .strokeColor('#334155')
                    .stroke();
                  doc.y += 18;
                } else {
                  renderSpans(line, { x: cx, width: colW, fontSize: 10, lineGap: 1.5 });
                  doc.y += 1;
                }
              }
              if (doc.y > maxEndY) maxEndY = doc.y;
            });
            doc.y = maxEndY + 2;
          }
          doc.y += 8;
        } else {
          // Structured metadata / data table
          const colWidths =
            colCount === 2
              ? [132, pageWidth - 132]
              : Array.from({ length: colCount }, () => pageWidth / colCount);

          doc.y += 4;
          for (const row of block.rows) {
            ensureSpace(26);
            const rowStartY = doc.y;
            let maxEndY = rowStartY;

            row.forEach((cellLines, cIdx) => {
              const cx = leftX + colWidths.slice(0, cIdx).reduce((a, b) => a + b, 0);
              const cw = colWidths[cIdx] ?? pageWidth / colCount;
              doc.y = rowStartY + 5;
              for (const line of cellLines) {
                renderSpans(line, { x: cx + 6, width: cw - 12, fontSize: 10, lineGap: 1.8 });
              }
              if (doc.y > maxEndY) maxEndY = doc.y;
            });

            const rowBottomY = maxEndY + 5;
            doc
              .moveTo(leftX, rowBottomY)
              .lineTo(leftX + pageWidth, rowBottomY)
              .lineWidth(0.5)
              .strokeColor('#CBD5E1')
              .stroke();
            doc.y = rowBottomY;
          }
          doc.y += 12;
        }
      }
    });

    // Add page numbers in footer without triggering automatic page breaks
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      const prevBottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      const footerY = doc.page.height - 34;
      doc.font(fonts.regular).fontSize(8.5).fillColor('#64748B');
      doc.text(
        `Sida ${i - range.start + 1} av ${range.count}`,
        leftX,
        footerY,
        { width: pageWidth, align: 'right', lineBreak: false }
      );
      doc.page.margins.bottom = prevBottom;
    }

    doc.end();
  });
}
