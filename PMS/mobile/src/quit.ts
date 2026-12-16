// QUIT Priority: code = Quadrant + Urgency + Importance + Effort(Time), e.g. B312.
// Reference: ../../docs/priority-management-coding/SKILL.md
export type RankedTask = {
  id: string; title: string; quadrant: 'A' | 'B' | 'C' | 'D'; urgency: number;
  importance: number; effort: number; code: string; due_date: string | null;
  pinned: boolean; completed_on: string | null; is_done: boolean; business_days_left: number | null;
};

export const QUADRANTS = { A: 'Scheduled Work', B: 'To-Do-List Item', C: 'Futuristic Item', D: 'Pending' } as const;
export const URGENCY = ['Overdue', 'Preeminent', 'Very Urgent', 'Urgent', 'Not Urgent'];
export const IMPORTANCE = ['', 'Money Maker', 'Goal Related', 'Relationships/Marketing', 'Work Enhancement'];
export const EFFORT = ['', 'Quick', 'Standard', 'Lengthy', 'Labor Intensive'];

/** Today (YYYY-MM-DD) in Dallas time, matching the database's quit_today(). */
export function todayCentral(): string {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date());
  const get = (t: string) => p.find((x) => x.type === t)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function explain(code: string): string {
  const [q, u, i, e] = code.split('');
  return `${QUADRANTS[q as 'A']} · ${URGENCY[+u]} · ${IMPORTANCE[+i]} · ${EFFORT[+e]}`;
}
