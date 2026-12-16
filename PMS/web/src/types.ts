// QUIT Priority: code = Quadrant letter + Urgency + Importance + Effort(Time), e.g. B312.
// Reference: ../../docs/priority-management-coding/SKILL.md
export type Quadrant = 'A' | 'B' | 'C' | 'D';

type Ranked = {
  id: string;
  quadrant: Quadrant;
  importance: number;
  effort: number;
  urgency: number;
  code: string;
  due_date: string | null;
  pinned: boolean;
  notes: string | null;
  manual_urgency: number;
  status: string;
  status_caption: string | null;
  closed_on: string | null;
  is_done: boolean;
  business_days_left: number | null;
};

export type ProjectRow = Ranked & { name: string; open_tasks: number; total_tasks: number };

export type TaskRow = Ranked & {
  title: string;
  project_id: string;
  project_name: string | null;
  project_code: string | null;
  est_completion_date: string | null;
  est_late: boolean;
};

/** Plain text order of the code, with finished items last (SKILL.md "Output format"). */
export function byCode<T extends { is_done: boolean; code: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => Number(a.is_done) - Number(b.is_done) || a.code.localeCompare(b.code));
}
