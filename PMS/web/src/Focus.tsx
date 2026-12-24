import { useState } from 'react';
import { options, type Codes } from './codes';
import { ProjectEditor, TaskEditor } from './Editor';
import { CodeBadge, dueText } from './format';
import { sharedLabel } from './share';
import { supabase } from './supabase';
import type { ProjectRow, TaskRow } from './types';

type Item =
  | { kind: 'task'; row: TaskRow }
  | { kind: 'project'; row: ProjectRow };

const SECTIONS: { urgency: number; title: string; hint: string }[] = [
  { urgency: 0, title: 'Overdue', hint: 'Past the due date' },
  { urgency: 1, title: 'Do now', hint: 'Due today, or marked Stop everything' },
  { urgency: 2, title: 'Very urgent', hint: 'Due within 2 business days' },
];

/** Everything open that is overdue, due today or very urgent, in one list. */
export const focusItems = (projects: ProjectRow[], tasks: TaskRow[]): Item[] => [
  ...tasks.filter((t) => !t.is_done && t.urgency <= 2 && t.role !== 'viewer' && t.role !== 'manager').map((row): Item => ({ kind: 'task', row })),
  ...projects.filter((p) => !p.is_done && p.urgency <= 2 && p.role !== 'viewer' && p.role !== 'manager').map((row): Item => ({ kind: 'project', row })),
];

type Props = { codes: Codes; projects: ProjectRow[]; tasks: TaskRow[]; reload: () => Promise<void> };

export function Focus({ codes, projects, tasks, reload }: Props) {
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Item | null>(null);
  const items = focusItems(projects, tasks);

  async function changeStatus(it: Item, next: string) {
    const { error } = await supabase.from(it.kind === 'task' ? 'tasks' : 'projects').update({ status: next }).eq('id', it.row.id);
    setError(error?.message ?? '');
    await reload();
  }

  return (
    <>
      <p className="lead">What needs you right now, sorted by QUIT code. Tasks and projects, yours and shared.</p>
      {error && <p className="note err">{error}</p>}
      {items.length === 0 && (
        <div className="card empty"><b>Nothing is overdue or urgent.</b> Check the Tasks tab for what is coming next.</div>
      )}
      {SECTIONS.map((s) => {
        const rows = items.filter((i) => i.row.urgency === s.urgency).sort((a, b) => a.row.code.localeCompare(b.row.code));
        if (!rows.length) return null;
        return (
          <section key={s.urgency} className={`focus-group u${s.urgency}`} aria-label={s.title}>
            <h2 className="section">{s.title} <small>{rows.length} · {s.hint}</small></h2>
            <ul className="card focus-list">
              {rows.map((it) => {
                const r = it.row; const due = dueText(r);
                const title = it.kind === 'task' ? (r as TaskRow).title : (r as ProjectRow).name;
                const where = it.kind === 'task' ? (r as TaskRow).project_name ?? 'Project' : 'Project';
                const statuses = options(codes, it.kind === 'task' ? 'PMS.TaskStatus' : 'PMS.ProjectStatus');
                return (
                  <li key={`${it.kind}-${r.id}`}>
                    <CodeBadge r={r} codes={codes} />
                    <div className="focus-main">
                      <b>{title}</b>
                      <span className="sub">{it.kind === 'task' ? `Task in ${where}` : 'Project'}{sharedLabel(r) ? ` · ${sharedLabel(r)}` : ''}</span>
                    </div>
                    <div className="focus-due"><span>{due.main}</span><span className="sub">{due.sub}</span></div>
                    <select value={r.status} onChange={(e) => changeStatus(it, e.target.value)} aria-label={`Status of ${title}`}>
                      {statuses.map((o) => <option key={o.code} value={o.code}>{o.caption} ({o.code})</option>)}
                    </select>
                    <button className="ghost" onClick={() => setEditing(it)}>Edit</button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {editing?.kind === 'task' && (
        <TaskEditor codes={codes} projects={projects} task={editing.row} onClose={() => setEditing(null)}
          onSaved={async () => { await reload(); setEditing(null); }} />
      )}
      {editing?.kind === 'project' && (
        <ProjectEditor codes={codes} project={editing.row} onClose={() => setEditing(null)}
          onSaved={async () => { await reload(); setEditing(null); }} />
      )}
    </>
  );
}
