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

    // Employee Photo (22.5 x 27 mm) with clean border (y: 21.5..48.5mm)
    const px = 31.75;
    const py = 21.5;
    const pw = 22.5;
    const ph = 27;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...c);
    doc.setLineWidth(0.9);
    doc.rect(px - 0.6, py - 0.6, pw + 1.2, ph + 1.2, 'FD');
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
      doc.setFontSize(7);
      doc.text('NO PHOTO', 43, py + ph / 2 + 1, { align: 'center' });
    }

    // Employee Name on a single straight line (y: 54mm)
    doc.setTextColor(20, 24, 40);
    doc.setFont('helvetica', 'bold');
    const fittedName = fitSingleLineText(doc, e.name || 'Employee Name', 78, 11.5, 5.5);
    doc.text(fittedName, 43, 54, { align: 'center' });

    // Subtle divider below name (never touches photo or name)
    doc.setDrawColor(224, 229, 238);
    doc.setLineWidth(0.3);
    doc.line(7, 56.8, 79, 56.8);

    // Employee Details (CTC is strictly excluded)
    const rows = [
      ['Employee ID', e.code],
      ['Designation', e.designation],
      ['Client Site', e.site],
      ['Contact No.', e.contact],
      ['Emergency No.', e.emergency],
      ['Blood Group', e.blood, true],
    ];
    rows.forEach(([label, val, isBlood], idx) => {
      const y = 61.2 + idx * 4.5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      doc.setTextColor(95, 103, 120);
      doc.text(label, 6, y);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.1);
      if (isBlood) {
        doc.setTextColor(180, 35, 24);
      } else {
        doc.setTextColor(20, 24, 40);
      }
      const line = fitSingleLineText(doc, val || '-', 49, 7.1, 5.5);
      doc.text(line, 31, y);
    });

    // Full Address (up to 2 lines cleanly above footer)
    const addrY = 61.2 + rows.length * 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(95, 103, 120);
    doc.text('Address', 6, addrY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(20, 24, 40);
    const addrLines = doc.splitTextToSize(String(e.address || '-'), 49).slice(0, 2);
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

export async function reportPdf(title, subtitle, head, body, co) {
  const doc = new jsPDF({ orientation: 'landscape' });
  const c = rgb(co?.color);
  const resolvedLogo = await toDataUrl(co?.logo);
  let x = 14;
  if (resolvedLogo) { fit(doc, resolvedLogo, 14, 8, 20, 20); x = 38; }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.setTextColor(20, 24, 40);
  doc.text(co?.name || 'Attendance Report', x, 15);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(90, 96, 110);
  doc.text(doc.splitTextToSize(co?.address || '', 200).slice(0, 2), x, 21);
  doc.setFontSize(12); doc.setTextColor(...c); doc.text(title, 14, 36);
  doc.setFontSize(9); doc.setTextColor(90, 96, 110); doc.text(subtitle, 14, 42);
  autoTable(doc, { head: [head], body, startY: 46, headStyles: { fillColor: c }, styles: { fontSize: 8 } });
  doc.save(`${title.replace(/\s+/g, '-').toLowerCase()}.pdf`);
}

export function reportXlsx(title, subtitle, head, body, co) {
  const ws = XLSX.utils.aoa_to_sheet([[co?.name || ''], [co?.address || ''], [title], [subtitle], [], head, ...body]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Report');
  XLSX.writeFile(wb, `${title.replace(/\s+/g, '-').toLowerCase()}.xlsx`);
}

export async function overallReportPdf(data, co) {
  const doc = new jsPDF({ orientation: 'landscape' });
  const c = rgb(co?.color);
  const resolvedLogo = await toDataUrl(co?.logo);
  let x = 14;
  if (resolvedLogo) {
    fit(doc, resolvedLogo, 14, 8, 20, 20);
    x = 38;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(20, 24, 40);
  doc.text(co?.name || 'Company / Customer Name', x, 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(90, 96, 110);
  if (co?.address) {
    doc.text(doc.splitTextToSize(co.address, 220).slice(0, 2), x, 21);
  }

  doc.setDrawColor(...c);
  doc.setLineWidth(0.6);
  doc.line(14, 30, 283, 30);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...c);
  doc.text('Overall Attendance Report', 14, 37);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(90, 96, 110);
  doc.text(`Date Range: ${data.rangeLabel}`, 14, 42.5);

  // Summary KPI Cards
  const s = data.summary;
  const kpis = [
    ['Total Employees', String(s.totalEmployees), [29, 78, 216]],
    ['Overall Present', String(s.present), [22, 163, 74]],
    ['Overall Absent / LOP', String(s.absent), [220, 38, 38]],
    ['Overall Leave (CL/SL/PL)', `${s.totalLeaves} (${s.casualLeave}/${s.sickLeave}/${s.personalLeave})`, [202, 138, 4]],
    ['Overall Sundays', String(s.sundays), [234, 88, 12]],
    ['Overall Attendance %', s.pctText, [15, 118, 110]],
  ];

  const cardW = 43.2;
  const gap = 2;
  kpis.forEach(([label, val, col], idx) => {
    const cx = 14 + idx * (cardW + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(cx, 46, cardW, 14, 1.5, 1.5, 'FD');

    doc.setFillColor(...col);
    doc.rect(cx, 46, cardW, 1.4, 'F');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 110, 128);
    doc.text(label, cx + 2.5, 51.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...col);
    doc.text(val, cx + 2.5, 57.5);
  });

  autoTable(doc, {
    head: [data.head],
    body: data.rows,
    foot: [data.totalsRow],
    startY: 64,
    headStyles: { fillColor: c, fontSize: 7.5, halign: 'center' },
    footStyles: { fillColor: [241, 245, 249], textColor: [20, 24, 40], fontStyle: 'bold', fontSize: 8 },
    styles: { fontSize: 7.8, cellPadding: 2.2 },
    columnStyles: {
      0: { halign: 'center', cellWidth: 11 },
      1: { cellWidth: 24 },
      2: { cellWidth: 38 },
      3: { cellWidth: 32 },
      4: { halign: 'center' },
      5: { halign: 'center' },
      6: { halign: 'center' },
      7: { halign: 'center' },
      8: { halign: 'center' },
      9: { halign: 'center' },
      10: { halign: 'center' },
      11: { halign: 'center', fontStyle: 'bold' },
    },
  });

  doc.save('overall-attendance-report.pdf');
}

export function overallReportXlsx(data, co) {
  const s = data.summary;
  const sheetRows = [
    [co?.name || 'Company / Customer Name'],
    [co?.address || ''],
    ['Overall Attendance Report'],
    ['Selected Date Range', data.rangeLabel],
    [],
    [
      'Total Employees',
      'Overall Present',
      'Overall Absent / LOP',
      'Overall Leave Count',
      'Casual Leave (CL)',
      'Sick Leave (SL)',
      'Personal Leave (PL)',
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
      s.personalLeave,
      s.sundays,
      s.workingDays,
      s.pctText,
    ],
    [],
    data.head,
    ...data.rows,
    data.totalsRow,
  ];

  const ws = XLSX.utils.aoa_to_sheet(sheetRows);
  ws['!cols'] = [
    { wch: 8 },
    { wch: 15 },
    { wch: 24 },
    { wch: 20 },
    { wch: 18 },
    { wch: 14 },
    { wch: 18 },
    { wch: 18 },
    { wch: 16 },
    { wch: 20 },
    { wch: 14 },
    { wch: 20 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Overall Attendance');
  XLSX.writeFile(wb, 'overall-attendance-report.xlsx');
}
