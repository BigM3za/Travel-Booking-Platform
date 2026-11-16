/** Build a small, dependency-free PDF for the FLT-23 e-ticket response. */
export function createFlightTicketPdf(lines: string[]): Buffer {
  const pageLines = lines.flatMap((line) => wrapLine(toPdfText(line), 88));
  const pages: string[][] = [];
  for (let index = 0; index < pageLines.length; index += 44) pages.push(pageLines.slice(index, index + 44));
  if (pages.length === 0) pages.push([]);

  const fontId = 3 + pages.length * 2;
  const objects = new Map<number, string>();
  const pageIds: number[] = [];
  objects.set(1, '<< /Type /Catalog /Pages 2 0 R >>');
  for (let index = 0; index < pages.length; index += 1) {
    const pageId = 3 + index * 2;
    const contentId = pageId + 1;
    pageIds.push(pageId);
    const commands = pages[index]
      .map((line, lineIndex) => `${lineIndex === 0 ? '50 750 Td' : '0 -16 Td'}\n(${escapePdfText(line)}) Tj`)
      .join('\n');
    const stream = `BT\n/F1 11 Tf\n${commands}\nET`;
    objects.set(
      pageId,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    objects.set(contentId, `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`);
  }
  objects.set(2, `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  objects.set(fontId, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');

  let document = '%PDF-1.4\n%âãÏÓ\n';
  const offsets = new Array(fontId + 1).fill(0);
  for (let id = 1; id <= fontId; id += 1) {
    offsets[id] = Buffer.byteLength(document, 'latin1');
    document += `${id} 0 obj\n${objects.get(id)}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(document, 'latin1');
  document += `xref\n0 ${fontId + 1}\n0000000000 65535 f \n`;
  for (let id = 1; id <= fontId; id += 1) document += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  document += `trailer\n<< /Size ${fontId + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(document, 'latin1');
}

function toPdfText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7e]/g, '?');
}

function wrapLine(value: string, width: number): string[] {
  if (value.length <= width) return [value];
  const result: string[] = [];
  let remaining = value;
  while (remaining.length > width) {
    let splitAt = remaining.lastIndexOf(' ', width);
    if (splitAt < 1) splitAt = width;
    result.push(remaining.slice(0, splitAt));
    remaining = remaining.slice(splitAt).trimStart();
  }
  if (remaining) result.push(remaining);
  return result;
}

function escapePdfText(value: string): string {
  return value.replace(/([\\()])/g, '\\$1');
}
