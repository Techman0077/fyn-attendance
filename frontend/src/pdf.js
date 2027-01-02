import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';

const rgb = (hex) => {
  let h = (hex || '#1d4ed8').replace('#', '').trim();
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return [29, 78, 216];
  return [0, 2, 4].map((i) => parseInt(h.substr(i, 2), 16));
};

const fmt = (u) => (u && u.includes('image/png') ? 'PNG' : 'JPEG');

async function toDataUrl(src) {
  if (!src) return '';
  if (src.startsWith('data:')) return src;
  try {
    const res = await fetch(src, { mode: 'cors' });
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    });
  } catch {
    return '';
  }
}

function fit(doc, img, x, y, w, h) {
  try {
    const p = doc.getImageProperties(img);
    const s = Math.min(w / p.width, h / p.height);
    const dw = p.width * s;
    const dh = p.height * s;
    doc.addImage(img, fmt(img), x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  } catch { /* ignore bad image */ }
}

function fitSingleLineText(doc, text, maxW, startPt, minPt = 5.5) {
  const str = String(text || '-').trim() || '-';
  let fs = startPt;
  doc.setFontSize(fs);
  while (fs > minPt && doc.getTextWidth(str) > maxW) {
    fs -= 0.5;
    doc.setFontSize(fs);
  }
  if (doc.getTextWidth(str) <= maxW) return str;
  let clipped = str;
  while (clipped.length > 1 && doc.getTextWidth(clipped + '...') > maxW) {
    clipped = clipped.slice(0, -1);
  }
  return clipped + '...';
}

function addPageNumbers(doc) {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(115, 125, 140);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - 14, pageHeight - 6, { align: 'right' });
    doc.text(`Generated: ${new Date().toLocaleString()}`, 14, pageHeight - 6, { align: 'left' });
  }
}

function computeExcelColWidths(rows, minWidth = 10, maxWidth = 38) {
  const colCount = rows.reduce((max, r) => Math.max(max, Array.isArray(r) ? r.length : 0), 0);
  const widths = [];
  for (let c = 0; c < colCount; c++) {
    let maxLen = minWidth;
    for (const row of rows) {
      if (!Array.isArray(row) || row[c] === undefined || row[c] === null) continue;
      // Skip merged single-title rows spanning across column 0
      if (c === 0 && row.length === 1) continue;
      const cellStr = String(row[c]);
      const len = Math.min(maxWidth, Math.max(minWidth, cellStr.length + 3));
      if (len > maxLen) maxLen = len;
    }
    widths.push({ wch: maxLen });
  }
  return widths;
}

function buildAlignedFooterRow(totalsRow, labelColSpan, alignments) {
  const out = [
    {
      content: String(totalsRow[0] ?? 'Total'),
      colSpan: labelColSpan,
      styles: { halign: 'left', fontStyle: 'bold' },
    },
  ];
  for (let i = labelColSpan; i < totalsRow.length; i++) {
    out.push({
      content: String(totalsRow[i] ?? ''),
      styles: { halign: alignments[i] || 'center', fontStyle: 'bold' },
    });
  }
  return out;
}

export async function idCardsPdf(emps, co) {
  const doc = new jsPDF({ unit: 'mm', format: [86, 110] });
  const c = rgb(co?.color);
  const resolvedLogo = await toDataUrl(co?.logo);
  const resolvedPhotos = await Promise.all(emps.map((e) => toDataUrl(e.photo)));

  emps.forEach((e, i) => {
    if (i) doc.addPage([86, 110]);
    const empPhoto = resolvedPhotos[i];

    // Card background
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, 86, 110, 'F');

    // Header band (0..19mm)
    doc.setFillColor(...c);
    doc.rect(0, 0, 86, 19, 'F');

    // Company Logo container
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(4, 2.5, 14, 14, 1.8, 1.8, 'F');
    if (resolvedLogo) {
      fit(doc, resolvedLogo, 4.8, 3.3, 12.4, 12.4);
    } else {
      doc.setTextColor(...c);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6);
      doc.text('LOGO', 11, 10.5, { align: 'center' });
    }

    // Company Name & Subtitle
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    const coName = (co?.name || 'Customer / Company Name').trim();
    let coFs = 9.5;
    doc.setFontSize(coFs);
    let coLines = doc.splitTextToSize(coName, 61);
    if (coLines.length > 2) {
      coFs = 8;
      doc.setFontSize(coFs);
      coLines = doc.splitTextToSize(coName, 61);
    }
    coLines = coLines.slice(0, 2);
    doc.text(coLines, 20.5, coLines.length === 1 ? 9 : 7.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.5);
    doc.setTextColor(235, 242, 255);
    doc.text('EMPLOYEE IDENTITY CARD', 20.5, 16.2);

    // Employee Photo on RIGHT side (24 x 29 mm, x: 57..81mm, y: 23.5..52.5mm)
    const px = 57;
    const py = 23.5;
    const pw = 24;
    const ph = 29;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...c);
    doc.setLineWidth(0.8);
    doc.roundedRect(px - 0.5, py - 0.5, pw + 1, ph + 1, 1.4, 1.4, 'FD');
    if (empPhoto) {
      try {
        doc.addImage(empPhoto, fmt(empPhoto), px, py, pw, ph);
      } catch {
        doc.setFillColor(230, 233, 240);
        doc.rect(px, py, pw, ph, 'F');
      }
    } else {
      doc.setFillColor(230, 233, 240);
      doc.rect(px, py, pw, ph, 'F');
      doc.setTextColor(120, 128, 145);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.4);
      doc.text('NO PHOTO', px + pw / 2, py + ph / 2 + 1, { align: 'center' });
    }

    // Left of Photo: Name, Employee ID badge, Designation & Site (x: 5..53mm)
    const tx = 5;
    const tw = 48;
    let curY = 28.5;

    doc.setTextColor(20, 24, 40);
    doc.setFont('helvetica', 'bold');
    let nameFs = 10.2;
    doc.setFontSize(nameFs);
    let nameLines = doc.splitTextToSize(String(e.name || 'Employee Name').trim(), tw);
    if (nameLines.length > 2) {
      nameFs = 8.4;
      doc.setFontSize(nameFs);
      nameLines = doc.splitTextToSize(String(e.name || 'Employee Name').trim(), tw);
    }
    nameLines = nameLines.slice(0, 2);
    doc.text(nameLines, tx, curY);
    curY += nameLines.length === 1 ? 5.2 : 8.6;

    // Employee ID pill badge
    const idLabel = String(e.code || '-').trim();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    const pillW = Math.min(tw, Math.max(14, doc.getTextWidth(idLabel) + 5));
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(...c);
    doc.setLineWidth(0.3);
    doc.roundedRect(tx, curY - 3, pillW, 4.6, 2.2, 2.2, 'FD');
    doc.setTextColor(...c);
    doc.text(idLabel, tx + pillW / 2, curY + 0.1, { align: 'center' });
    curY += 5.5;

    // Designation
    doc.setTextColor(51, 65, 85);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    const desigLines = doc.splitTextToSize(String(e.designation || '-').trim(), tw).slice(0, 2);
    doc.text(desigLines, tx, curY);
    curY += desigLines.length === 1 ? 4.2 : 7;

    // Site line
    if (e.site) {
      doc.setTextColor(100, 116, 139);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      const siteLine = fitSingleLineText(doc, String(e.site).trim(), tw, 6.2, 5.5);
      doc.text(siteLine, tx, Math.min(curY, 51.5));
    }

    // Subtle divider below hero block (y: 56mm)
    doc.setDrawColor(224, 229, 238);
    doc.setLineWidth(0.3);
    doc.line(5, 56, 81, 56);

    // Employee Details (CTC is strictly excluded)
    const rows = [
      ['Employee ID', e.code],
      ['Client Site', e.site],
      ['Contact No.', e.contact],
      ['Emergency No.', e.emergency],
      ['Blood Group', e.blood, true],
    ];
    rows.forEach(([label, val, isBlood], idx) => {
      const y = 62 + idx * 5.5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.4);
      doc.setTextColor(95, 103, 120);
      doc.text(label, 5, y);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      if (isBlood) {
        doc.setTextColor(180, 35, 24);
      } else {
        doc.setTextColor(20, 24, 40);
      }
      const line = fitSingleLineText(doc, val || '-', 50, 7.2, 5.5);
      doc.text(line, 31, y);
    });

    // Full Address (up to 3 lines cleanly above footer at y=99mm)
    const addrY = 62 + rows.length * 5.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.4);
    doc.setTextColor(95, 103, 120);
    doc.text('Address', 5, addrY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(20, 24, 40);
    const addrLines = doc.splitTextToSize(String(e.address || '-'), 50).slice(0, 3);
    doc.text(addrLines, 31, addrY);

    // Footer band with Company Address (99..110mm)
    doc.setFillColor(...c);
    doc.rect(0, 99, 86, 11, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.6);
    const coAddr = (co?.address || '').trim();
    if (coAddr) {
      const footLines = doc.splitTextToSize(coAddr, 78).slice(0, 2);
      doc.text(footLines, 43, footLines.length === 1 ? 105.5 : 103.5, { align: 'center' });
    }
  });

  const safeCode = emps.length === 1
    ? String(emps[0].code || emps[0].name || 'employee').replace(/[^a-zA-Z0-9_-]/g, '_')
    : '';
  doc.save(emps.length === 1 ? `ID-${safeCode}.pdf` : 'employee-id-cards.pdf');
}

// ============================================================================
// DETAILED ATTENDANCE REPORTS (Daily / Monthly / Employee-wise)
// A4 Landscape usable width = 297 - 14 - 14 = 269mm
// ============================================================================
export async function reportPdf(title, subtitle, head, body, co, options = {}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const c = rgb(co?.color);
  const resolvedLogo = await toDataUrl(co?.logo);

  let x = 14;
  if (resolvedLogo) {
    fit(doc, resolvedLogo, 14, 8, 18, 18);
    x = 36;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(20, 24, 40);
  doc.text(co?.name || 'Attendance Report', x, 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(90, 96, 110);
  if (co?.address) {
    doc.text(doc.splitTextToSize(co.address, 220).slice(0, 2), x, 19.5);
  }

  doc.setDrawColor(...c);
  doc.setLineWidth(0.5);
  doc.line(14, 28, 283, 28);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...c);
  doc.text(title, 14, 34.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(90, 96, 110);
  doc.text(subtitle, 14, 39.5);

  const isEmployeeMode = options.mode === 'employee' || head.length === 9;

  // Explicit widths summing to exactly 269mm
  const columnStyles = isEmployeeMode
    ? {
        0: { cellWidth: 24, halign: 'left' },    // ID
        1: { cellWidth: 46, halign: 'left' },    // Name
        2: { cellWidth: 38, halign: 'left' },    // Designation
        3: { cellWidth: 24, halign: 'center' },  // Present
        4: { cellWidth: 24, halign: 'center' },  // Leave
        5: { cellWidth: 29, halign: 'center' },  // Absent / LOP
        6: { cellWidth: 28, halign: 'center' },  // Gov. Holiday
        7: { cellWidth: 26, halign: 'center' },  // Sunday
        8: { cellWidth: 30, halign: 'center', fontStyle: 'bold' }, // Total
      }
    : {
        0: { cellWidth: 26, halign: 'center' },  // Date
        1: { cellWidth: 24, halign: 'left' },    // ID
        2: { cellWidth: 48, halign: 'left' },    // Name
        3: { cellWidth: 39, halign: 'left' },    // Designation
        4: { cellWidth: 40, halign: 'left' },    // Client Site
        5: { cellWidth: 40, halign: 'center' },  // Status
        6: { cellWidth: 26, halign: 'center' },  // Check-in
        7: { cellWidth: 26, halign: 'center' },  // Check-out
      };

  const alignments = Object.fromEntries(
    Object.entries(columnStyles).map(([k, v]) => [Number(k), v.halign || 'left'])
  );

  // Align header cells identically with body & footer columns
  const alignedHead = head.map((label, idx) => ({
    content: label,
    styles: { halign: alignments[idx] || 'left', valign: 'middle' },
  }));

  const foot = options.totalsRow
    ? [buildAlignedFooterRow(options.totalsRow, isEmployeeMode ? 3 : 5, alignments)]
    : undefined;

  autoTable(doc, {
    head: [alignedHead],
    body,
    foot,
    startY: 43,
    tableWidth: 269,
    margin: { left: 14, right: 14, bottom: 14 },
    theme: 'grid',
    rowPageBreak: 'avoid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.4,
      valign: 'middle',
      lineColor: [214, 221, 232],
      lineWidth: 0.2,
      textColor: [22, 32, 47],
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: c,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
      cellPadding: 2.6,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    footStyles: {
      fillColor: [236, 241, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 8,
      cellPadding: 2.6,
      lineColor: [180, 192, 210],
      lineWidth: 0.25,
    },
    columnStyles,
    didParseCell(hookData) {
      if (hookData.section === 'body' && !isEmployeeMode && hookData.column.index === 5) {
        if (hookData.cell.raw === 'Government Holiday') {
          hookData.cell.styles.textColor = [109, 40, 217];
          hookData.cell.styles.fontStyle = 'bold';
        }
      }
    },
  });

  addPageNumbers(doc);
  doc.save(`${title.replace(/\s+/g, '-').toLowerCase()}.pdf`);
}

export function reportXlsx(title, subtitle, head, body, co, options = {}) {
  const sheetRows = [
    [co?.name || 'Attendance Report'],
    [co?.address || ''],
    [title],
    [subtitle],
    [],
    head,
    ...body,
  ];
  if (options.totalsRow) {
    sheetRows.push(options.totalsRow);
  }

  const ws = XLSX.utils.aoa_to_sheet(sheetRows);
  const lastCol = Math.max(0, head.length - 1);
  ws['!cols'] = computeExcelColWidths([head, ...body, ...(options.totalsRow ? [options.totalsRow] : [])], 11, 36);
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: lastCol } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: lastCol } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: lastCol } },
    { s: { r: 3, c: 0 }, e: { r: 3, c: lastCol } },
  ];
  ws['!rows'] = [
    { hpt: 24 },
    { hpt: 18 },
    { hpt: 20 },
    { hpt: 16 },
    { hpt: 8 },
    { hpt: 24 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Report');
  XLSX.writeFile(wb, `${title.replace(/\s+/g, '-').toLowerCase()}.xlsx`);
}

// ============================================================================
// OVERALL ATTENDANCE REPORT (13 columns, exact 269mm A4 landscape alignment)
// ============================================================================
export async function overallReportPdf(data, co) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const c = rgb(co?.color);
  const resolvedLogo = await toDataUrl(co?.logo);

  let x = 14;
  if (resolvedLogo) {
    fit(doc, resolvedLogo, 14, 8, 18, 18);
    x = 36;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(20, 24, 40);
  doc.text(co?.name || 'Company / Customer Name', x, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(90, 96, 110);
  if (co?.address) {
    doc.text(doc.splitTextToSize(co.address, 220).slice(0, 2), x, 19.5);
  }

  doc.setDrawColor(...c);
  doc.setLineWidth(0.5);
  doc.line(14, 28, 283, 28);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...c);
  doc.text('Overall Attendance Report', 14, 34.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(90, 96, 110);
  doc.text(`Date Range: ${data.rangeLabel}`, 14, 39.5);

  // Summary KPI Cards (7 cards across 269mm: 7 * 36.7 + 6 * 2 = 268.9mm)
  const s = data.summary;
  const kpis = [
    ['Employees', String(s.totalEmployees), [29, 78, 216]],
    ['Present', String(s.present), [22, 163, 74]],
    ['Absent / LOP', String(s.absent), [220, 38, 38]],
    ['Leave (CL/SL)', `${s.totalLeaves} (${s.casualLeave}/${s.sickLeave})`, [202, 138, 4]],
    ['Gov. Holidays', String(s.govHolidays || 0), [124, 58, 237]],
    ['Sundays', String(s.sundays), [234, 88, 12]],
    ['Attendance %', s.pctText, [15, 118, 110]],
  ];

  const cardW = 36.7;
  const gap = 2;
  kpis.forEach(([label, val, col], idx) => {
    const cx = 14 + idx * (cardW + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.roundedRect(cx, 43, cardW, 13.5, 1.5, 1.5, 'FD');

    doc.setFillColor(...col);
    doc.rect(cx, 43, cardW, 1.3, 'F');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.4);
    doc.setTextColor(100, 110, 128);
    doc.text(label, cx + 2.2, 48.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(...col);
    doc.text(val, cx + 2.2, 54.1);
  });

  // 13 columns summing to EXACTLY 269mm (A4 landscape usable width)
  const columnStyles = {
    0: { cellWidth: 10, halign: 'center' },  // S.No
    1: { cellWidth: 22, halign: 'left' },    // Emp ID
    2: { cellWidth: 38, halign: 'left' },    // Emp Name
    3: { cellWidth: 29, halign: 'left' },    // Designation
    4: { cellWidth: 25, halign: 'left' },    // Site
    5: { cellWidth: 19, halign: 'center' },  // Working Days
    6: { cellWidth: 18, halign: 'center' },  // Present
    7: { cellWidth: 20, halign: 'center' },  // Absent / LOP
    8: { cellWidth: 16, halign: 'center' },  // CL
    9: { cellWidth: 16, halign: 'center' },  // SL
    10: { cellWidth: 18, halign: 'center' }, // Gov. Hol.
    11: { cellWidth: 17, halign: 'center' }, // Sundays
    12: { cellWidth: 21, halign: 'center', fontStyle: 'bold' }, // Att. %
  };

  const alignments = Object.fromEntries(
    Object.entries(columnStyles).map(([k, v]) => [Number(k), v.halign || 'left'])
  );

  const alignedHead = data.head.map((label, idx) => ({
    content: label,
    styles: { halign: alignments[idx] || 'center', valign: 'middle' },
  }));

  const alignedFoot = [
    {
      content: `Total (${s.totalEmployees} Employees)`,
      colSpan: 5,
      styles: { halign: 'left', fontStyle: 'bold' },
    },
    { content: String(s.workingDays), styles: { halign: 'center', fontStyle: 'bold' } },
    { content: String(s.present), styles: { halign: 'center', fontStyle: 'bold' } },
    { content: String(s.absent), styles: { halign: 'center', fontStyle: 'bold' } },
    { content: String(s.casualLeave), styles: { halign: 'center', fontStyle: 'bold' } },
    { content: String(s.sickLeave), styles: { halign: 'center', fontStyle: 'bold' } },
    { content: String(s.govHolidays || 0), styles: { halign: 'center', fontStyle: 'bold', textColor: [109, 40, 217] } },
    { content: String(s.sundays), styles: { halign: 'center', fontStyle: 'bold' } },
    { content: s.pctText, styles: { halign: 'center', fontStyle: 'bold' } },
  ];

  autoTable(doc, {
    head: [alignedHead],
    body: data.rows,
    foot: [alignedFoot],
    startY: 60.5,
    tableWidth: 269,
    margin: { left: 14, right: 14, bottom: 14 },
    theme: 'grid',
    rowPageBreak: 'avoid',
    styles: {
      font: 'helvetica',
      fontSize: 7.4,
      cellPadding: 2.1,
      valign: 'middle',
      lineColor: [214, 221, 232],
      lineWidth: 0.2,
      textColor: [22, 32, 47],
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: c,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.1,
      cellPadding: 2.4,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    footStyles: {
      fillColor: [236, 241, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 7.6,
      cellPadding: 2.4,
      lineColor: [180, 192, 210],
      lineWidth: 0.25,
    },
    columnStyles,
    didParseCell(hookData) {
      if (hookData.section === 'body' && hookData.column.index === 10 && Number(hookData.cell.raw) > 0) {
        hookData.cell.styles.textColor = [109, 40, 217];
        hookData.cell.styles.fontStyle = 'bold';
      }
    },
  });

  addPageNumbers(doc);
  doc.save('overall-attendance-report.pdf');
}

export function overallReportXlsx(data, co) {
  const s = data.summary;
  const totalsRowExcel = [
    'Total',
    '',
    `${s.totalEmployees} Employees`,
    '',
    '',
    s.workingDays,
    s.present,
    s.absent,
    s.casualLeave,
    s.sickLeave,
    s.govHolidays || 0,
    s.sundays,
    s.pctText,
  ];

  const sheetRows = [
    [co?.name || 'Company / Customer Name'],
    [co?.address || ''],
    ['Overall Attendance Report'],
    [`Date Range: ${data.rangeLabel}`],
    [],
    [
      'Total Employees',
      'Overall Present',
      'Overall Absent / LOP',
      'Overall Leave Count',
      'Casual Leave (CL)',
      'Sick Leave (SL)',
      'Gov. Holidays',
      'Overall Sundays',
      'Total Working Days',
      'Overall Attendance %',
    ],
    [
      s.totalEmployees,
      s.present,
      s.absent,
      s.totalLeaves,
      s.casualLeave,
      s.sickLeave,
      s.govHolidays || 0,
      s.sundays,
      s.workingDays,
      s.pctText,
    ],
    [],
    data.head,
    ...data.rows,
    totalsRowExcel,
  ];

  const ws = XLSX.utils.aoa_to_sheet(sheetRows);
  const lastCol = Math.max(0, data.head.length - 1);
  ws['!cols'] = computeExcelColWidths([data.head, ...data.rows, totalsRowExcel], 11, 34);
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: lastCol } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: lastCol } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: lastCol } },
    { s: { r: 3, c: 0 }, e: { r: 3, c: lastCol } },
  ];
  ws['!rows'] = [
    { hpt: 24 },
    { hpt: 18 },
    { hpt: 20 },
    { hpt: 16 },
    { hpt: 8 },
    { hpt: 22 },
    { hpt: 20 },
    { hpt: 10 },
    { hpt: 26 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Overall Attendance');
  XLSX.writeFile(wb, 'overall-attendance-report.xlsx');
}

// ============================================================================
// CLIENT-WISE ATTENDANCE SUMMARY REPORT (11 columns, exact 269mm A4 landscape)
// ============================================================================
export async function clientSummaryReportPdf(data, co) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const c = rgb(co?.color);
  const resolvedLogo = await toDataUrl(co?.logo);

  let x = 14;
  if (resolvedLogo) {
    fit(doc, resolvedLogo, 14, 8, 18, 18);
    x = 36;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(20, 24, 40);
  doc.text(co?.name || 'Company / Customer Name', x, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(90, 96, 110);
  if (co?.address) {
    doc.text(doc.splitTextToSize(co.address, 220).slice(0, 2), x, 19.5);
  }

  doc.setDrawColor(...c);
  doc.setLineWidth(0.5);
  doc.line(14, 28, 283, 28);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...c);
  doc.text(`Client-wise Attendance Report${data.selectedSite ? ` — ${data.selectedSite}` : ''}`, 14, 34.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(90, 96, 110);
  doc.text(`Date Range: ${data.rangeLabel}`, 14, 39.5);

  // 11 columns summing to EXACTLY 269mm
  const columnStyles = {
    0: { cellWidth: 12, halign: 'center' },  // S.No
    1: { cellWidth: 59, halign: 'left' },    // Client Site
    2: { cellWidth: 21, halign: 'center' },  // Employees
    3: { cellWidth: 23, halign: 'center' },  // Working Days
    4: { cellWidth: 21, halign: 'center' },  // Present
    5: { cellWidth: 23, halign: 'center' },  // Absent / LOP
    6: { cellWidth: 20, halign: 'center' },  // CL
    7: { cellWidth: 20, halign: 'center' },  // SL
    8: { cellWidth: 24, halign: 'center' },  // Gov. Hol.
    9: { cellWidth: 21, halign: 'center' },  // Sundays
    10: { cellWidth: 25, halign: 'center', fontStyle: 'bold' }, // Att. %
  };

  const alignments = Object.fromEntries(
    Object.entries(columnStyles).map(([k, v]) => [Number(k), v.halign || 'left'])
  );

  const alignedHead = data.head.map((label, idx) => ({
    content: label,
    styles: { halign: alignments[idx] || 'center', valign: 'middle' },
  }));

  const s = data.summary;
  const alignedFoot = [
    {
      content: `Total (${s.totalClients} Client${s.totalClients === 1 ? '' : 's'})`,
      colSpan: 2,
      styles: { halign: 'left', fontStyle: 'bold' },
    },
    { content: String(s.totalEmployees), styles: { halign: 'center', fontStyle: 'bold' } },
    { content: String(s.workingDays), styles: { halign: 'center', fontStyle: 'bold' } },
    { content: String(s.present), styles: { halign: 'center', fontStyle: 'bold' } },
    { content: String(s.absent), styles: { halign: 'center', fontStyle: 'bold' } },
    { content: String(s.casualLeave), styles: { halign: 'center', fontStyle: 'bold' } },
    { content: String(s.sickLeave), styles: { halign: 'center', fontStyle: 'bold' } },
    { content: String(s.govHolidays || 0), styles: { halign: 'center', fontStyle: 'bold', textColor: [109, 40, 217] } },
    { content: String(s.sundays), styles: { halign: 'center', fontStyle: 'bold' } },
    { content: s.pctText, styles: { halign: 'center', fontStyle: 'bold' } },
  ];

  autoTable(doc, {
    head: [alignedHead],
    body: data.rows,
    foot: [alignedFoot],
    startY: 44,
    tableWidth: 269,
    margin: { left: 14, right: 14, bottom: 14 },
    theme: 'grid',
    rowPageBreak: 'avoid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.5,
      valign: 'middle',
      lineColor: [214, 221, 232],
      lineWidth: 0.2,
      textColor: [22, 32, 47],
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: c,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.8,
      cellPadding: 2.6,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    footStyles: {
      fillColor: [236, 241, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 8,
      cellPadding: 2.6,
      lineColor: [180, 192, 210],
      lineWidth: 0.25,
    },
    columnStyles,
    didParseCell(hookData) {
      if (hookData.section === 'body' && hookData.column.index === 8 && Number(hookData.cell.raw) > 0) {
        hookData.cell.styles.textColor = [109, 40, 217];
        hookData.cell.styles.fontStyle = 'bold';
      }
    },
  });

  addPageNumbers(doc);
  const suffix = data.selectedSite
    ? `-${String(data.selectedSite).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
    : '';
  doc.save(`client-wise-attendance-report${suffix}.pdf`);
}

export function clientSummaryReportXlsx(data, co) {
  const s = data.summary;
  const totalsRow = [
    'Total',
    `${s.totalClients} Client${s.totalClients === 1 ? '' : 's'}`,
    s.totalEmployees,
    s.workingDays,
    s.present,
    s.absent,
    s.casualLeave,
    s.sickLeave,
    s.govHolidays || 0,
    s.sundays,
    s.pctText,
  ];

  const sheetRows = [
    [co?.name || 'Company / Customer Name'],
    [co?.address || ''],
    [`Client-wise Attendance Report${data.selectedSite ? ` — ${data.selectedSite}` : ''}`],
    [`Date Range: ${data.rangeLabel}`],
    [],
    data.head,
    ...data.rows,
    totalsRow,
  ];

  const ws = XLSX.utils.aoa_to_sheet(sheetRows);
  const lastCol = Math.max(0, data.head.length - 1);
  ws['!cols'] = computeExcelColWidths([data.head, ...data.rows, totalsRow], 11, 36);
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: lastCol } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: lastCol } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: lastCol } },
    { s: { r: 3, c: 0 }, e: { r: 3, c: lastCol } },
  ];
  ws['!rows'] = [
    { hpt: 24 },
    { hpt: 18 },
    { hpt: 20 },
    { hpt: 16 },
    { hpt: 8 },
    { hpt: 24 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Client Summary');
  const suffix = data.selectedSite
    ? `-${String(data.selectedSite).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
    : '';
  XLSX.writeFile(wb, `client-wise-attendance-report${suffix}.xlsx`);
}

// ============================================================================
// SHORT LEAVE REPORT (Compact A4 Portrait PDF + Excel)
// Exact structure:
//   Row 1 (merged): Company Name
//   Row 2 (merged): DD MMM YY TO DD MMM YY
//   Row 3 (header): NAME | CLIENT SITE | LEAVE DATES | LEAVE DAYS
//   Body rows:      Employee Name | Client Site | Dates | count or NIL
// ============================================================================
export function shortLeaveReportPdf(data) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const companyTitle = String(data?.companyName || 'COMPANY NAME').trim().toUpperCase() || 'COMPANY NAME';
  const rangeText = String(data?.rangeText || '').trim().toUpperCase();
  const rows = Array.isArray(data?.rows) ? data.rows : [];

  const body = rows.map((r) => [
    String(r.name || '-').trim().toUpperCase(),
    String(r.site || '-').trim().toUpperCase(),
    String(r.leaveDates || '-').trim().toUpperCase(),
    r.leaveDays > 0 ? String(r.leaveDays) : 'NIL',
  ]);

  autoTable(doc, {
    startY: 16,
    margin: { left: 16, right: 16, top: 16, bottom: 16 },
    tableWidth: 178,
    theme: 'grid',
    head: [
      [
        {
          content: companyTitle,
          colSpan: 4,
          styles: {
            halign: 'center',
            valign: 'middle',
            fontStyle: 'bold',
            fontSize: 13,
            textColor: [15, 23, 42],
            fillColor: [241, 245, 249],
            cellPadding: { top: 4, bottom: 4, left: 4, right: 4 },
          },
        },
      ],
      [
        {
          content: rangeText,
          colSpan: 4,
          styles: {
            halign: 'center',
            valign: 'middle',
            fontStyle: 'bold',
            fontSize: 9.8,
            textColor: [30, 41, 59],
            fillColor: [248, 250, 252],
            cellPadding: { top: 3, bottom: 3, left: 4, right: 4 },
          },
        },
      ],
      [
        {
          content: 'NAME',
          styles: {
            halign: 'left',
            valign: 'middle',
            fontStyle: 'bold',
            fontSize: 8.8,
            textColor: [255, 255, 255],
            fillColor: [30, 41, 59],
            cellPadding: { top: 3, bottom: 3, left: 3.5, right: 3.5 },
          },
        },
        {
          content: 'CLIENT SITE',
          styles: {
            halign: 'left',
            valign: 'middle',
            fontStyle: 'bold',
            fontSize: 8.8,
            textColor: [255, 255, 255],
            fillColor: [30, 41, 59],
            cellPadding: { top: 3, bottom: 3, left: 3.5, right: 3.5 },
          },
        },
        {
          content: 'LEAVE DATES',
          styles: {
            halign: 'left',
            valign: 'middle',
            fontStyle: 'bold',
            fontSize: 8.8,
            textColor: [255, 255, 255],
            fillColor: [30, 41, 59],
            cellPadding: { top: 3, bottom: 3, left: 3.5, right: 3.5 },
          },
        },
        {
          content: 'LEAVE DAYS',
          styles: {
            halign: 'center',
            valign: 'middle',
            fontStyle: 'bold',
            fontSize: 8.8,
            textColor: [255, 255, 255],
            fillColor: [30, 41, 59],
            cellPadding: { top: 3, bottom: 3, left: 2.5, right: 2.5 },
          },
        },
      ],
    ],
    body,
    styles: {
      font: 'helvetica',
      fontSize: 8.4,
      textColor: [15, 23, 42],
      lineColor: [100, 116, 139],
      lineWidth: 0.25,
      cellPadding: { top: 2.5, bottom: 2.5, left: 3.5, right: 3.5 },
      overflow: 'linebreak',
    },
    alternateRowStyles: {
      fillColor: [249, 250, 251],
    },
    columnStyles: {
      0: { cellWidth: 48, halign: 'left' },
      1: { cellWidth: 36, halign: 'left' },
      2: { cellWidth: 70, halign: 'left' },
      3: { cellWidth: 24, halign: 'center', fontStyle: 'bold' },
    },
    showHead: 'everyPage',
  });

  const safeFrom = String(data?.fromDate || 'start').replace(/[^0-9-]/g, '');
  const safeTo = String(data?.toDate || 'end').replace(/[^0-9-]/g, '');
  doc.save(`short-leave-report-${safeFrom}_to_${safeTo}.pdf`);
}

export function shortLeaveReportXlsx(data) {
  const companyTitle = String(data?.companyName || 'COMPANY NAME').trim().toUpperCase() || 'COMPANY NAME';
  const rangeText = String(data?.rangeText || '').trim().toUpperCase();
  const rows = Array.isArray(data?.rows) ? data.rows : [];

  const bodyRows = rows.map((r) => [
    String(r.name || '-').trim().toUpperCase(),
    String(r.site || '-').trim().toUpperCase(),
    String(r.leaveDates || '-').trim().toUpperCase(),
    r.leaveDays > 0 ? r.leaveDays : 'NIL',
  ]);

  const sheetRows = [
    [companyTitle, '', '', ''],
    [rangeText, '', '', ''],
    ['NAME', 'CLIENT SITE', 'LEAVE DATES', 'LEAVE DAYS'],
    ...bodyRows,
  ];

  const ws = XLSX.utils.aoa_to_sheet(sheetRows);
  const maxNameLen = bodyRows.reduce((max, r) => Math.max(max, String(r[0] || '').length), 18);
  const maxSiteLen = bodyRows.reduce((max, r) => Math.max(max, String(r[1] || '').length), 14);
  const maxDatesLen = bodyRows.reduce((max, r) => Math.max(max, String(r[2] || '').length), 18);
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 3 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 3 } },
  ];
  ws['!cols'] = [
    { wch: Math.min(36, Math.max(22, maxNameLen + 3)) },
    { wch: Math.min(30, Math.max(16, maxSiteLen + 3)) },
    { wch: Math.min(52, Math.max(22, maxDatesLen + 3)) },
    { wch: 14 },
  ];
  ws['!rows'] = [
    { hpt: 24 },
    { hpt: 20 },
    { hpt: 22 },
    ...bodyRows.map(() => ({ hpt: 19 })),
  ];
  ws['!margins'] = { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 };

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Short Leave Report');
  const safeFrom = String(data?.fromDate || 'start').replace(/[^0-9-]/g, '');
  const safeTo = String(data?.toDate || 'end').replace(/[^0-9-]/g, '');
  XLSX.writeFile(wb, `short-leave-report-${safeFrom}_to_${safeTo}.xlsx`);
}
