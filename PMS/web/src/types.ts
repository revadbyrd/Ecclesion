// QUIT Priority: code = Quadrant letter + Urgency + Importance + Effort(Time), e.g. B312.
// Reference: ../docs/priority-management-coding/SKILL.md
export type RankedTask = {
  id: string;
  title: string;
  quadrant: 'A' | 'B' | 'C' | 'D';
  urgency: 0 | 1 | 2 | 3 | 4;
  importance: 1 | 2 | 3 | 4;
  effort: 1 | 2 | 3 | 4;
  code: string;
  due_date: string | null;
  pinned: boolean;
  completed_on: string | null;
  is_done: boolean;
  business_days_left: number | null;
};

export const QUADRANTS = { A: 'Scheduled Work', B: 'To-Do-List Item', C: 'Futuristic Item', D: 'Pending' } as const;
export const URGENCY = ['Overdue', 'Preeminent', 'Very Urgent', 'Urgent', 'Not Urgent'] as const;
export const IMPORTANCE = ['', 'Money Maker/Superior', 'Goal Related', 'Relationship Building/Marketing', 'Work Enhancement'] as const;
export const EFFORT = ['', 'Quick Task', 'Standard Effort', 'Lengthy Task', 'Labor Intensive'] as const;

/** Today's date (YYYY-MM-DD) in Dallas time, matching the database's quit_today(). */
export function todayCentral(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date());
}

export function explain(code: string): string {
  const [q, u, i, e] = code.split('');
  return `${QUADRANTS[q as 'A']} · ${URGENCY[+u]} · ${IMPORTANCE[+i]} · ${EFFORT[+e]}`;
}
