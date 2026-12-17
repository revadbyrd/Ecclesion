import { StyleSheet, Text } from 'react-native';
import { C } from './theme';

type Dated = {
  code: string; urgency: number; is_done: boolean; pinned: boolean;
  due_date: string | null; closed_on: string | null; business_days_left: number | null;
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "2026-12-30" -> "Wed, Dec 30". Parsed by hand so the phone's time zone cannot shift the day. */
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
    const late = calendarDaysSince(r.due_date);
    sub = late > 0 ? `${late} day${late === 1 ? '' : 's'} overdue` : 'Overdue';
  } else if (n === 0) sub = 'Due today';
  else if (n != null) sub = `in ${days(n)}`;
  return { main: fmtDate(r.due_date), sub };
}

const TONES: Record<string, { bg: string; fg: string; border: string }> = {
  u0: { bg: C.alarm, fg: C.white, border: C.alarm },
  u1: { bg: C.gold, fg: C.wine, border: '#b88a1f' },
  u2: { bg: C.goldHi, fg: C.wine, border: C.gold },
  u3: { bg: C.white, fg: C.royal, border: C.royal },
  u4: { bg: C.rule, fg: C.wine, border: C.rule },
  done: { bg: '#eee8dc', fg: '#8d7f84', border: '#eee8dc' },
};

/** The QUIT code as a coloured badge. The number is always shown, never colour alone. */
export function CodeBadge({ r }: { r: Pick<Dated, 'code' | 'urgency' | 'is_done'> }) {
  const t = TONES[r.is_done ? 'done' : `u${r.urgency}`] ?? TONES.u3;
  return (
    <Text style={[b.badge, { backgroundColor: t.bg, color: t.fg, borderColor: t.border }]}>
      {r.code}{!r.is_done && r.urgency === 0 ? '  OVERDUE' : ''}
    </Text>
  );
}

const b = StyleSheet.create({
  badge: { alignSelf: 'flex-start', overflow: 'hidden', borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2,
    fontSize: 15, fontWeight: '700', letterSpacing: 1, fontFamily: 'monospace' },
});
