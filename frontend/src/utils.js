import { useState, useEffect } from 'react';

export const STATUS = ['Present', 'Absent / LOP', 'Casual Leave', 'Sick Leave', 'Sunday', 'Government Holiday'];
export const STATUS_META = [
  { value: 'Present', code: 'P', label: 'P – Present', short: 'Present', cat: 'present' },
  { value: 'Absent / LOP', code: 'A', label: 'A – Absent / LOP', short: 'Absent / LOP', cat: 'absent' },
  { value: 'Casual Leave', code: 'CL', label: 'CL – Casual Leave', short: 'Casual Leave', cat: 'leave' },
  { value: 'Sick Leave', code: 'SL', label: 'SL – Sick Leave', short: 'Sick Leave', cat: 'leave' },
  { value: 'Sunday', code: 'SUN', label: 'Sunday', short: 'Sunday', cat: 'sunday' },
  { value: 'Government Holiday', code: 'GH', label: 'GH – Government Holiday', short: 'Gov. Holiday', cat: 'holiday' },
];
export const statusLabel = (s) => STATUS_META.find((m) => m.value === s)?.label || s;
export const statusShortCode = (s) => STATUS_META.find((m) => m.value === s)?.code || '';
export const cat = (s) => {
  if (s === 'Present') return 'present';
  if (s === 'Absent / LOP') return 'absent';
  if (s === 'Sunday') return 'sunday';
  if (s === 'Government Holiday') return 'holiday';
  return 'leave';
};

export function normalizeSiteValue(site) {
  const s = String(site || '').trim();
  if (!s || s.toUpperCase() === 'ALL' || s.toLowerCase() === 'all sites') return 'all';
  return s.toLowerCase();
}

export function holidayAppliesToSite(holiday, site) {
  if (!holiday) return false;
  const hKey = normalizeSiteValue(holiday.site);
  if (hKey === 'all') return true;
  return hKey === normalizeSiteValue(site);
}

export function findHolidayForEmpDate(holidays, emp, date) {
  if (!Array.isArray(holidays) || !holidays.length || !date) return null;
  const matches = holidays.filter((h) => h.date === date && holidayAppliesToSite(h, emp?.site));
  if (!matches.length) return null;
  // Prefer site-specific holiday over global ALL holiday
  return matches.find((h) => normalizeSiteValue(h.site) !== 'all') || matches[0];
}

export function findHolidaysOnDate(holidays, date) {
  if (!Array.isArray(holidays) || !date) return [];
  return holidays.filter((h) => h.date === date);
}
export const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const IST_DATE_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export const todayIST = (now = new Date()) => IST_DATE_FMT.format(now);
export const today = () => todayIST();
export const isAttendanceDateLocked = (dateStr, now = new Date()) => {
  if (!dateStr) return false;
  return String(dateStr).slice(0, 10) < todayIST(now);
};

// Format YYYY-MM-DD -> DD-MM-YYYY without timezone shifting
export function formatDateDMY(iso) {
  const s = String(iso || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) return s || '-';
  return `${m[3]}-${m[2]}-${m[1]}`;
}

// Timezone-safe inclusive list of YYYY-MM-DD dates using pure UTC calendar math
export function enumerateDateRange(fromDate, toDate) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate || '') || !/^\d{4}-\d{2}-\d{2}$/.test(toDate || '')) return [];
  if (toDate < fromDate) return [];
  const [fy, fm, fd] = fromDate.split('-').map(Number);
  const [ty, tm, td] = toDate.split('-').map(Number);
  const startMs = Date.UTC(fy, fm - 1, fd);
  const endMs = Date.UTC(ty, tm - 1, td);
  const out = [];
  for (let ms = startMs; ms <= endMs && out.length < 367; ms += 86400000) {
    const dt = new Date(ms);
    out.push(`${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`);
  }
  return out;
}
export const isSundayDate = (dateStr) => {
  if (!dateStr) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d).getDay() === 0;
};
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const BLOOD = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
export const DEFAULT_COMPANY = { name: '', color: '#1d4ed8', logo: '', address: '' };

export function useLS(key, init) {
  const [v, setV] = useState(() => {
    try { const x = localStorage.getItem(key); return x ? JSON.parse(x) : init; } catch { return init; }
  });
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(v)); }
    catch { alert('Browser storage is full. Use smaller images or delete some data.'); }
  }, [key, v]);
  return [v, setV];
}

// Compute a single-line font size in pt so text fits inside maxMm at standard CSS/PDF scale.
let _measureCtx;
export function fitSingleLinePt(text, maxMm, startPt = 11.5, minPt = 6) {
  const str = String(text || '').trim();
  if (!str) return startPt;
  try {
    if (!_measureCtx && typeof document !== 'undefined') {
      _measureCtx = document.createElement('canvas').getContext('2d');
    }
    if (!_measureCtx) return startPt;
    // 1pt = 0.352778mm; 1px at 96dpi = 0.264583mm -> 1pt = 1.3333px
    const maxPx = maxMm / 0.264583;
    let pt = startPt;
    while (pt > minPt) {
      _measureCtx.font = `700 ${pt * 1.3333}px "Segoe UI", Arial, sans-serif`;
      if (_measureCtx.measureText(str).width <= maxPx) break;
      pt -= 0.5;
    }
    return pt;
  } catch {
    return startPt;
  }
}

const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
const ALLOWED_IMAGE_EXT_RE = /\.(png|jpe?g|webp)$/i;

export function validateImageFile(file, maxMb = 5) {
  if (!file) return 'No image file selected.';
  const typeOk = ALLOWED_IMAGE_TYPES.has(String(file.type || '').toLowerCase());
  const extOk = ALLOWED_IMAGE_EXT_RE.test(String(file.name || ''));
  if (!typeOk && !extOk) {
    return 'Unsupported format. Please choose a PNG, JPG, JPEG, or WEBP image.';
  }
  if (file.size > maxMb * 1024 * 1024) {
    return `Image is too large. Please upload a file under ${maxMb} MB.`;
  }
  return '';
}

// Resize an uploaded image. mode "cover" crops to w x h (JPEG); "contain" keeps ratio (PNG).
export const loadImage = (file, w, h, mode) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onerror = rej;
  r.onload = () => {
    const im = new Image();
    im.onerror = rej;
    im.onload = () => {
      const c = document.createElement('canvas');
      const x = c.getContext('2d');
      if (mode === 'cover') {
        c.width = w; c.height = h; x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
        const s = Math.max(w / im.width, h / im.height);
        x.drawImage(im, (w - im.width * s) / 2, (h - im.height * s) / 2, im.width * s, im.height * s);
        res(c.toDataURL('image/jpeg', 0.85));
      } else {
        const s = Math.min(1, w / im.width, h / im.height);
        c.width = im.width * s; c.height = im.height * s;
        x.drawImage(im, 0, 0, c.width, c.height);
        res(c.toDataURL('image/png'));
      }
    };
    im.src = r.result;
  };
  r.readAsDataURL(file);
});
