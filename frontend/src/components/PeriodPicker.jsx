// Reusable Day / Week / Month selector (Thailand calendar / ISO-8601 week).
const DAY_MS = 86400000;

function todayLocal() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

function dateToIsoWeek(dateStr) {
  const [y, m, dd] = dateStr.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, dd));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d - yearStart) / DAY_MS + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function isoWeekMonday(weekStr) {
  const m = /^(\d{4})-W(\d{2})$/.exec(weekStr || '');
  if (!m) return isoWeekMonday(dateToIsoWeek(todayLocal()));
  const jan4 = new Date(Date.UTC(Number(m[1]), 0, 4));
  const jan4Day = jan4.getUTCDay() || 7;
  const week1Mon = new Date(jan4.getTime() - (jan4Day - 1) * DAY_MS);
  return new Date(week1Mon.getTime() + (Number(m[2]) - 1) * 7 * DAY_MS);
}

export function defaultPeriodValue(period) {
  const t = todayLocal();
  if (period === 'day') return t;
  if (period === 'week') return dateToIsoWeek(t);
  if (period === 'month') return t.slice(0, 7);
  return '';
}

function shiftValue(period, value, delta) {
  const cur = value || defaultPeriodValue(period);
  if (period === 'day') {
    const [y, m, d] = cur.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
  }
  if (period === 'week') {
    const mon = isoWeekMonday(cur);
    const next = new Date(mon.getTime() + delta * 7 * DAY_MS);
    return dateToIsoWeek(next.toISOString().slice(0, 10));
  }
  if (period === 'month') {
    const [y, m] = cur.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7);
  }
  return '';
}

export function formatPeriodLabel(period, value) {
  if (!period || period === 'all') return 'ทั้งหมด';
  const v = value || defaultPeriodValue(period);
  if (period === 'day') {
    const [y, m, d] = v.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('th-TH', {
      timeZone: 'UTC', weekday: 'short', year: 'numeric', month: 'short', day: 'numeric',
    });
  }
  if (period === 'week') {
    const mon = isoWeekMonday(v);
    const sun = new Date(mon.getTime() + 6 * DAY_MS);
    const s1 = mon.toLocaleDateString('th-TH', { timeZone: 'UTC', day: 'numeric', month: 'short' });
    const s2 = sun.toLocaleDateString('th-TH', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
    return `${s1} – ${s2}`;
  }
  if (period === 'month') {
    const [y, m] = v.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('th-TH', {
      timeZone: 'UTC', month: 'long', year: 'numeric',
    });
  }
  return '';
}

const MODES = [
  { key: 'all', label: 'ทั้งหมด' },
  { key: 'day', label: 'รายวัน' },
  { key: 'week', label: 'รายสัปดาห์' },
  { key: 'month', label: 'รายเดือน' },
];

export default function PeriodPicker({ period = 'all', value = '', onChange, children }) {
  const curVal = period === 'all' ? '' : (value || defaultPeriodValue(period));
  const currentDefault = defaultPeriodValue(period);
  const curBtnLabel = period === 'day' ? 'วันนี้' : period === 'week' ? 'สัปดาห์นี้' : 'เดือนนี้';

  const switchMode = (next) => {
    onChange(next, next === 'all' ? '' : defaultPeriodValue(next));
  };

  return (
    <div className="period-bar">
      <div className="seg" role="group" aria-label="ช่วงเวลา">
        {MODES.map((m) => (
          <button
            key={m.key}
            type="button"
            className={`seg-btn ${period === m.key ? 'active' : ''}`}
            onClick={() => switchMode(m.key)}
          >{m.label}</button>
        ))}
      </div>

      {period !== 'all' && (
        <div className="period-nav">
          <button type="button" className="btn sm" onClick={() => onChange(period, shiftValue(period, curVal, -1))} title="ก่อนหน้า">◀</button>
          {period === 'day' && (
            <input className="input sm-in" type="date" value={curVal} onChange={(e) => e.target.value && onChange('day', e.target.value)} />
          )}
          {period === 'week' && (
            <input className="input sm-in" type="week" value={curVal} onChange={(e) => e.target.value && onChange('week', e.target.value)} />
          )}
          {period === 'month' && (
            <input className="input sm-in" type="month" value={curVal} onChange={(e) => e.target.value && onChange('month', e.target.value)} />
          )}
          <button type="button" className="btn sm" onClick={() => onChange(period, shiftValue(period, curVal, 1))} title="ถัดไป">▶</button>
          {curVal !== currentDefault && (
            <button type="button" className="btn sm" onClick={() => onChange(period, currentDefault)}>{curBtnLabel}</button>
          )}
          <span className="period-label">{formatPeriodLabel(period, curVal)}</span>
        </div>
      )}
      {children}
    </div>
  );
}
