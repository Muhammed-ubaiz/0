// Excel (.xlsx) and PDF exports for reports, built in the browser without extra libraries.
// `columns`: [{ label, value(row), type?: 'number' }]. Values are exported as they come from
// the database; nothing is rounded beyond what the caller passes.

// ---- Excel ---------------------------------------------------------------------------------

// Characters XML 1.0 can't hold (control codes other than tab and line breaks) are dropped.
const allowed = (ch) => ch.charCodeAt(0) >= 32 || ch === '\t' || ch === '\n' || ch === '\r';
const xml = (value) => [...String(value ?? '')].filter(allowed).join('').replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]);

const colName = (index) => {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
};

function sheetXml(rows, columns) {
  const cell = (value, ref, header) => {
    if (!header && typeof value === 'number' && Number.isFinite(value)) return `<c r="${ref}"><v>${value}</v></c>`;
    return `<c r="${ref}" t="inlineStr"${header ? ' s="1"' : ''}><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
  };
  const lines = [
    `<row r="1">${columns.map((column, i) => cell(column.label, `${colName(i)}1`, true)).join('')}</row>`,
    ...rows.map((row, r) => `<row r="${r + 2}">${columns.map((column, i) => {
      const raw = column.value(row);
      const value = column.type === 'number' && raw !== '' && raw != null && !Number.isNaN(Number(raw)) ? Number(raw) : raw;
      return cell(value, `${colName(i)}${r + 2}`);
    }).join('')}</row>`),
  ];
  const widths = columns.map((column, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.min(60, Math.max(10, column.label.length + 4, ...rows.slice(0, 200).map((row) => String(column.value(row) ?? '').length + 2)))}" customWidth="1"/>`).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths}</cols><sheetData>${lines.join('')}</sheetData></worksheet>`;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes) => {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

/** A ZIP archive with uncompressed ("stored") entries, which is all an .xlsx needs. */
function zip(files) {
  const encoder = new TextEncoder();
  const parts = [];
  const central = [];
  let offset = 0;
  for (const [name, text] of files) {
    const nameBytes = encoder.encode(name);
    const data = encoder.encode(text);
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(8, 0, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    parts.push(new Uint8Array(local.buffer), nameBytes, data);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, data.length, true);
    entry.setUint32(24, data.length, true);
    entry.setUint16(28, nameBytes.length, true);
    entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const centralSize = central.reduce((n, part) => n + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

function save(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function excelBlob(rows, columns, sheetName = 'Report') {
  const name = xml(sheetName.replace(/[[\]*?:/\\]/g, ' ').slice(0, 31) || 'Report');
  return zip([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
    ['xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>'],
    ['xl/worksheets/sheet1.xml', sheetXml(rows, columns)],
  ]);
}

export const downloadExcel = (filename, rows, columns, sheetName) => save(excelBlob(rows, columns, sheetName), filename);

// ---- PDF -----------------------------------------------------------------------------------

const html = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/**
 * Opens the report as a print-ready page; the browser's print dialog saves it as a PDF.
 * `summary`: [[label, value]] shown above the table.
 */
export function printReport({ title, subtitle = '', rows, columns, summary = [] }) {
  const win = window.open('', '_blank', 'width=1000,height=760');
  if (!win) return false;
  const generated = new Date().toLocaleString('en-AE', { dateStyle: 'medium', timeStyle: 'short' });
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${html(title)}</title>
<style>
  @page{size:A4 landscape;margin:14mm}
  body{font:12px/1.45 Inter,Arial,sans-serif;color:#172033;margin:24px}
  header{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #003b80;padding-bottom:10px}
  h1{font-size:20px;margin:0;color:#003b80}.muted{color:#667085}
  .summary{display:flex;flex-wrap:wrap;gap:10px;margin:16px 0}
  .summary div{border:1px solid #e3e8ef;border-radius:6px;padding:8px 12px;min-width:120px}
  .summary b{display:block;font-size:15px}
  table{width:100%;border-collapse:collapse;margin-top:8px}
  th{background:#f5f7fa;text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:#475467}
  th,td{padding:6px 8px;border-bottom:1px solid #e3e8ef;vertical-align:top}
  td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}
  tr{page-break-inside:avoid}
  .empty{padding:24px;text-align:center;color:#667085}
  @media print{.no-print{display:none}}
</style></head><body>
<header><div><h1>${html(title)}</h1><div class="muted">${html(subtitle)}</div></div><div class="muted" style="text-align:right">Ideal Pack<br>Generated ${html(generated)}</div></header>
${summary.length ? `<div class="summary">${summary.map(([label, value]) => `<div><span class="muted">${html(label)}</span><b>${html(value)}</b></div>`).join('')}</div>` : ''}
<table><thead><tr>${columns.map((c) => `<th class="${c.type === 'number' ? 'n' : ''}">${html(c.label)}</th>`).join('')}</tr></thead>
<tbody>${rows.length ? rows.map((row) => `<tr>${columns.map((c) => `<td class="${c.type === 'number' ? 'n' : ''}">${html(c.pdf ? c.pdf(row) : c.value(row))}</td>`).join('')}</tr>`).join('') : `<tr><td class="empty" colspan="${columns.length}">No data for this period.</td></tr>`}</tbody></table>
<p class="muted no-print" style="margin-top:20px">To save as a PDF: in the print window, choose “Save as PDF” as the printer (Ctrl+P opens it again).</p>
</body></html>`);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 350);
  return true;
}
