// Thailand (UTC+7) period helpers for Day / Week / Month filtering & trend bucketing.
const TZ_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 86400000;

// Shift a UTC Date/timestamp so its UTC fields match Bangkok wall-clock time.
const toBkk = (ms) => new Date(ms + TZ_OFFSET_MS);
const fromBkk = (y, m0, d, h = 0) => new Date(Date.UTC(y, m0, d, h, 0, 0, 0) - TZ_OFFSET_MS);

export const bkkTodayStr = (ms = Date.now()) => toBkk(ms).toISOString().slice(0, 10);

export function bkkIsoToDay(iso) {
  return toBkk(new Date(iso).getTime()).toISOString().slice(0, 10);
}

export function bkkIsoToHour(iso) {
  return String(toBkk(new Date(iso).getTime()).getUTCHours()).padStart(2, '0');
}

export function bkkIsoToMonth(iso) {
  return toBkk(new Date(iso).getTime()).toISOString().slice(0, 7);
}

// ISO-8601 week key ("YYYY-Www") in Bangkok time.
export function bkkIsoToWeek(iso) {
  const b = toBkk(new Date(iso).getTime());
  const d = new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d - yearStart) / DAY_MS + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function isoWeekMonday(year, week) {
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Day = jan4.getUTCDay() || 7;
  const week1Mon = new Date(jan4.getTime() - (jan4Day - 1) * DAY_MS);
  return new Date(week1Mon.getTime() + (week - 1) * 7 * DAY_MS);
}

// Parse period ('all' | 'day' | 'week' | 'month') + periodValue into UTC ISO bounds [startIso, endIso).
export function resolvePeriod(period, value) {
  const p = String(period || 'all').toLowerCase();
  if (p === 'day') {
    const v = /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? value : bkkTodayStr();
    const [y, m, d] = v.split('-').map(Number);
    const start = fromBkk(y, m - 1, d);
    const end = new Date(start.getTime() + DAY_MS);
    return { period: 'day', value: v, startIso: start.toISOString(), endIso: end.toISOString() };
  }
  if (p === 'week') {
    const v = /^\d{4}-W\d{2}$/.test(value || '') ? value : bkkIsoToWeek(new Date().toISOString());
    const [y, w] = v.split('-W').map(Number);
    const mon = isoWeekMonday(y, w);
    const start = fromBkk(mon.getUTCFullYear(), mon.getUTCMonth(), mon.getUTCDate());
    const end = new Date(start.getTime() + 7 * DAY_MS);
    return { period: 'week', value: v, startIso: start.toISOString(), endIso: end.toISOString(), monday: mon };
  }
  if (p === 'month') {
    const v = /^\d{4}-\d{2}$/.test(value || '') ? value : bkkTodayStr().slice(0, 7);
    const [y, m] = v.split('-').map(Number);
    const start = fromBkk(y, m - 1, 1);
    const end = fromBkk(y, m, 1);
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { period: 'month', value: v, startIso: start.toISOString(), endIso: end.toISOString(), daysInMonth };
  }
  return { period: 'all', value: null, startIso: null, endIso: null };
}

export function dayRangeToUtcBounds(dateFrom, dateTo) {
  let fromIso = null;
  let toIso = null;
  if (dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
    const [y, m, d] = dateFrom.split('-').map(Number);
    fromIso = fromBkk(y, m - 1, d).toISOString();
  } else if (dateFrom) {
    fromIso = String(dateFrom);
  }
  if (dateTo && /^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
    const [y, m, d] = dateTo.split('-').map(Number);
    toIso = new Date(fromBkk(y, m - 1, d).getTime() + DAY_MS - 1).toISOString();
  } else if (dateTo) {
    toIso = `${dateTo}T23:59:59.999Z`;
  }
  return { fromIso, toIso };
}

export function buildTrendBuckets(resolved, rangeOpt = '14d') {
  const map = new Map();
  let unit = 'day';
  let bucketFn = bkkIsoToDay;

  if (resolved.period === 'day') {
    unit = 'hour';
    bucketFn = bkkIsoToHour;
    for (let h = 0; h < 24; h++) {
      const k = String(h).padStart(2, '0');
      map.set(k, { key: k, label: `${k}:00`, created: 0, resolved: 0 });
    }
    return { map, unit, bucketFn, sinceIso: resolved.startIso, endIso: resolved.endIso };
  }

  if (resolved.period === 'week') {
    unit = 'day';
    bucketFn = bkkIsoToDay;
    const dayNames = ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'];
    for (let i = 0; i < 7; i++) {
      const d = new Date(resolved.monday.getTime() + i * DAY_MS);
      const k = d.toISOString().slice(0, 10);
      map.set(k, { key: k, label: `${dayNames[i]} ${d.getUTCDate()}`, created: 0, resolved: 0 });
    }
    return { map, unit, bucketFn, sinceIso: resolved.startIso, endIso: resolved.endIso };
  }

  if (resolved.period === 'month') {
    unit = 'day';
    bucketFn = bkkIsoToDay;
    for (let d = 1; d <= resolved.daysInMonth; d++) {
      const k = `${resolved.value}-${String(d).padStart(2, '0')}`;
      map.set(k, { key: k, label: String(d), created: 0, resolved: 0 });
    }
    return { map, unit, bucketFn, sinceIso: resolved.startIso, endIso: resolved.endIso };
  }

  // period === 'all'
  const bkkNow = toBkk(Date.now());
  if (rangeOpt === '12w') {
    unit = 'week';
    bucketFn = bkkIsoToWeek;
    const curWeek = bkkIsoToWeek(new Date().toISOString());
    const [cy, cw] = curWeek.split('-W').map(Number);
    const curMon = isoWeekMonday(cy, cw);
    const startMon = new Date(curMon.getTime() - 11 * 7 * DAY_MS);
    const since = fromBkk(startMon.getUTCFullYear(), startMon.getUTCMonth(), startMon.getUTCDate());
    for (let i = 0; i < 12; i++) {
      const m = new Date(startMon.getTime() + i * 7 * DAY_MS);
      const k = bkkIsoToWeek(fromBkk(m.getUTCFullYear(), m.getUTCMonth(), m.getUTCDate(), 12).toISOString());
      map.set(k, { key: k, label: `${m.getUTCDate()}/${m.getUTCMonth() + 1}`, created: 0, resolved: 0 });
    }
    return { map, unit, bucketFn, sinceIso: since.toISOString(), endIso: null };
  }

  if (rangeOpt === '12m') {
    unit = 'month';
    bucketFn = bkkIsoToMonth;
    const thMonths = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    const cy = bkkNow.getUTCFullYear();
    const cm = bkkNow.getUTCMonth();
    const since = fromBkk(cy, cm - 11, 1);
    for (let i = 11; i >= 0; i--) {
      const d = new Date(Date.UTC(cy, cm - i, 1));
      const k = d.toISOString().slice(0, 7);
      map.set(k, { key: k, label: `${thMonths[d.getUTCMonth()]} ${String(d.getUTCFullYear() + 543).slice(-2)}`, created: 0, resolved: 0 });
    }
    return { map, unit, bucketFn, sinceIso: since.toISOString(), endIso: null };
  }

  const days = Math.min(90, Math.max(7, parseInt(rangeOpt, 10) || 14));
  const startBkk = new Date(Date.UTC(bkkNow.getUTCFullYear(), bkkNow.getUTCMonth(), bkkNow.getUTCDate()) - (days - 1) * DAY_MS);
  const since = fromBkk(startBkk.getUTCFullYear(), startBkk.getUTCMonth(), startBkk.getUTCDate());
  for (let i = 0; i < days; i++) {
    const d = new Date(startBkk.getTime() + i * DAY_MS);
    const k = d.toISOString().slice(0, 10);
    map.set(k, { key: k, label: `${d.getUTCDate()}/${d.getUTCMonth() + 1}`, created: 0, resolved: 0 });
  }
  return { map, unit, bucketFn, sinceIso: since.toISOString(), endIso: null };
}
