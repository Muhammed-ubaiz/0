import { useState } from 'react';
import { Download, FileSpreadsheet, FileText, Sheet } from 'lucide-react';
import { toast } from '../lib/toast';
import { downloadExcel, printReport } from './exports';
import { useDismiss } from './hooks';
import { downloadCsv } from './lib';
import { AButton } from './ui';

/**
 * Export button with CSV, Excel and PDF. `filename` has no extension; `columns` are
 * [{ label, value(row), type?: 'number', pdf?(row) }]; `summary` [[label, value]] heads the PDF.
 */
export default function ExportMenu({ filename, title, subtitle, rows, columns, summary, size = 'md' }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const run = (kind) => {
    setOpen(false);
    if (kind === 'csv') downloadCsv(`${filename}.csv`, rows, columns);
    if (kind === 'xlsx') downloadExcel(`${filename}.xlsx`, rows, columns, title);
    if (kind === 'pdf' && !printReport({ title, subtitle, rows, columns, summary })) toast('Allow pop-ups to save the PDF.', { tone: 'error' });
  };
  const item = 'flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[13.5px] text-ink hover:bg-mist';
  return (
    <div ref={ref} className="relative">
      <AButton size={size} variant="secondary" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="menu">
        <Download size={size === 'sm' ? 14 : 15} /> Export
      </AButton>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-40 mt-1.5 w-52 overflow-hidden rounded-lg border border-line bg-white py-1 shadow-panel">
          <button type="button" role="menuitem" className={item} onClick={() => run('xlsx')}><FileSpreadsheet size={16} className="text-[#1d6f42]" aria-hidden="true" /> Excel (.xlsx)</button>
          <button type="button" role="menuitem" className={item} onClick={() => run('pdf')}><FileText size={16} className="text-red" aria-hidden="true" /> PDF</button>
          <button type="button" role="menuitem" className={item} onClick={() => run('csv')}><Sheet size={16} className="text-ink/50" aria-hidden="true" /> CSV</button>
          {!rows.length && <p className="border-t border-line px-3.5 py-2 text-[12px] text-ink/50">No rows: the file will only have headings.</p>}
        </div>
      )}
    </div>
  );
}
