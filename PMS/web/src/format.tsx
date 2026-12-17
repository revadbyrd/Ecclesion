import type { Codes } from './codes';
import { explain } from './codes';

type Dated = {
  code: string; urgency: number; is_done: boolean; pinned: boolean;
  due_date: string | null; closed_on: string | null; business_days_left: number | null;
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "2026-12-30" -> "Wed, Dec 30". Parsed by hand so the viewer's time zone cannot shift the day. */
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return `${DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${MONTHS[m - 1]} ${d}`;
}

/** Whole calendar days from `iso` to today in Chicago (the time zone the database uses for urgency). */
function calendarDaysSince(iso: string): number {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
  const t = (x: string) => { const [y, m, d] = x.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((t(today) - t(iso)) / 86400000);
}

const days = (n: number) => `${n} business day${n === 1 ? '' : 's'}`;

/** The due date in words, plus how far away it is. Business days = Mon-Fri minus holidays. */
export function dueText(r: Dated): { main: string; sub: string } {
  if (r.is_done) return { main: `Closed ${fmtDate(r.closed_on)}`, sub: '' };
  if (r.pinned) return { main: 'Now', sub: 'Stop everything' };
  if (!r.due_date) return { main: 'No due date', sub: '' };
  const n = r.business_days_left;
  let sub = '';
  if (r.urgency === 0) {
    // the database reports 0 business days once overdue, so count calendar days since the due date
    const late = calendarDaysSince(r.due_date);
    sub = late > 0 ? `${late} day${late === 1 ? '' : 's'} overdue` : 'Overdue';
  }
  else if (n === 0) sub = 'Due today';
  else if (n != null) sub = `in ${days(n)}`;
  return { main: fmtDate(r.due_date), sub };
}

/** The QUIT code as a coloured badge. The number is always shown, never colour alone. */
export function CodeBadge({ r, codes }: { r: Pick<Dated, 'code' | 'urgency' | 'is_done'>; codes: Codes }) {
  const tone = r.is_done ? 'done' : `u${r.urgency}`;
  return (
    <span className={`badge ${tone}`} title={explain(codes, r.code)}>
      {r.code}{!r.is_done && r.urgency === 0 && <span className="badge-flag"> Overdue</span>}
    </span>
  );
}
