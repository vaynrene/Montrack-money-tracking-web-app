const scripts = new Map();
const decimal = new Intl.NumberFormat('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const portableFont = '../vendor/report-font.ttf';

function reportHeaders(currency) {
  return ['Date', 'Description', 'Category', 'Notes', 'Amount (' + currency + ')'];
}

function loadScript(file) {
  if (!scripts.has(file)) {
    scripts.set(file, new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = new URL(file, import.meta.url).href;
      script.onload = resolve;
      script.onerror = () => {
        script.remove();
        scripts.delete(file);
        reject(new Error('Could not load the report library.'));
      };
      document.head.append(script);
    }));
  }
  return scripts.get(file);
}

// Shape the selected period once for both export formats.
export function reportData(expenses, period, currency = 'PHP') {
  const rows = expenses.filter((expense) => expense.date.startsWith(`${period}-`))
    .sort((a, b) => a.date.localeCompare(b.date));
  return {
    period,
    currency,
    centavos: rows.reduce((sum, row) => sum + row.centavos, 0),
    rows: rows.map(({ date, description, category, note, centavos }) => [date, description, category || 'Uncategorized', note ?? '', centavos / 100])
  };
}

export async function excelReport(report, Workbook) {
  const currency = report.currency ?? 'PHP';
  const workbook = new Workbook();
  const headerRow = 6;
  const sheet = workbook.addWorksheet('Expenses', { views: [{ state: 'frozen', ySplit: headerRow }] });
  sheet.columns = [20, 36, 24, 48, 17].map((width) => ({ width }));
  sheet.addRows([['MonTrack expense report'], ['Period', report.period], ['Expenses', report.rows.length], ['Total (' + currency + ')', report.centavos / 100], [], reportHeaders(currency)]);
  sheet.getRow(1).font = { bold: true };
  for (const cell of ['B2', 'B3', 'B4']) sheet.getCell(cell).alignment = { horizontal: 'right' };
  sheet.getCell('B4').numFmt = '#,##0.00';
  sheet.getRow(headerRow).font = { bold: true };
  sheet.getColumn(5).numFmt = '#,##0.00';
  sheet.getColumn(4).alignment = { wrapText: true, vertical: 'top' };
  sheet.addRows(report.rows);
  sheet.autoFilter = `A${headerRow}:E${headerRow + report.rows.length}`;
  return new Blob([await workbook.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export function pdfReport(report, Pdf, font) {
  const currency = report.currency ?? 'PHP';
  const doc = new Pdf({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.addFileToVFS('NotoSans-Regular.ttf', font);
  doc.addFont('NotoSans-Regular.ttf', 'NotoSans', 'normal');
  doc.setFont('NotoSans');
  doc.setFontSize(17);
  doc.text('MonTrack expense report', 14, 17);
  doc.setFontSize(10);
  doc.text(`${report.period}  |  ${report.rows.length} expenses  |  Total: ${currency} ${decimal.format(report.centavos / 100)}`, 14, 25);
  doc.autoTable({
    startY: 31,
    head: [reportHeaders(currency)],
    body: report.rows.map(([date, description, category, note, amount]) => [date, description, category, note, decimal.format(amount)]),
    styles: { font: 'NotoSans', fontStyle: 'normal', fontSize: 9, overflow: 'linebreak' },
    headStyles: { fontStyle: 'normal', fillColor: [49, 39, 27] },
    columnStyles: { 0: { cellWidth: 27 }, 1: { cellWidth: 70 }, 2: { cellWidth: 38 }, 4: { cellWidth: 29, halign: 'right' } },
    rowPageBreak: 'avoid',
    margin: { top: 14, bottom: 14 }
  });
  return doc.output('blob');
}

// Load export dependencies on demand in the Vite and portable builds.
export async function buildReport(expenses, period, format, currency = 'PHP') {
  const report = reportData(expenses, period, currency);
  if (format === 'xlsx') {
    if (import.meta.env) {
      const { default: excel } = await import('exceljs/dist/exceljs.min.js');
      return excelReport(report, excel.Workbook);
    }
    await loadScript('../vendor/report-excel.js');
    return excelReport(report, globalThis.ExcelJS.Workbook);
  }

  let Pdf;
  let fontUrl;
  if (import.meta.env) {
    const [{ jsPDF }, { applyPlugin }, { default: bundledFont }] = await Promise.all([
      import('jspdf'), import('jspdf-autotable'), import('@expo-google-fonts/noto-sans/400Regular/NotoSans_400Regular.ttf?url')
    ]);
    applyPlugin(jsPDF);
    Pdf = jsPDF;
    fontUrl = bundledFont;
  } else {
    await loadScript('../vendor/report-pdf.js');
    await loadScript('../vendor/report-pdf-table.js');
    Pdf = globalThis.jspdf.jsPDF;
    fontUrl = new URL(portableFont, import.meta.url);
  }
  const response = await fetch(fontUrl);
  if (!response.ok) throw new Error('Could not load the report font.');
  const bytes = new Uint8Array(await response.arrayBuffer());
  let font = '';
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    font += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return pdfReport(report, Pdf, btoa(font));
}
