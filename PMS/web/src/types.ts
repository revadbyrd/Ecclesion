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
  user_id: string;
  assignee_id: string | null;
  can_delete: boolean;
  role: 'owner' | 'assignee' | 'manager' | 'viewer'; // manager = an admin's edit rights on an executive's record; viewer = see only
  owner_name: string | null;
  assignee_name: string | null;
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

/** Can the signed-in person change this record's content (not just status/notes as an assignee)? */
export const isEditor = (r: { role: string }) => r.role === 'owner' || r.role === 'manager';
export type Role = 'executive' | 'admin' | 'user';
export const ROLE_LABEL: Record<Role, string> = { executive: 'Executive', admin: 'Admin', user: 'User' };
export type Profile = { id: string; email: string; display_name: string | null; role?: Role };

export type ActivityRow = {
  id: number;
  item_kind: 'project' | 'task' | 'person';
  item_id: string;
  item_title: string | null;
  owner_id: string;
  assignee_id: string | null;
  actor_id: string | null;
  actor_name: string | null;
  action: 'created' | 'changed' | 'deleted' | 'declined' | 'role_changed';
  changes: Record<string, [unknown, unknown]>;
  created_at: string;
};
