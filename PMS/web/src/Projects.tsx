import { useState } from 'react';
import { explain, options, type Codes } from './codes';
import { ProjectEditor } from './Editor';
import { QuitFields, defaultQuit, quitColumns, quitError, type Quit } from './QuitFields';
import { ScopeSelect, inScope, sharedLabel, type Scope } from './share';
import { supabase } from './supabase';
import type { ProjectRow } from './types';

type Props = {
  codes: Codes;
  projects: ProjectRow[];
  reload: () => Promise<void>;
  openTasks: (projectId: string) => void;
};

export function Projects({ codes, projects, reload, openTasks }: Props) {
  const [name, setName] = useState('');
  const [quit, setQuit] = useState<Quit>(defaultQuit);
  const [status, setStatus] = useState('INP');
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<ProjectRow | null>(null);
  const [scope, setScope] = useState<Scope>('all');

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const problem = quitError(quit);
    if (problem) return setError(problem);
    const { error } = await supabase.from('projects').insert({
      name: name.trim(), ...quitColumns(quit), status,
    });
    if (error) return setError(error.message);
    setError(''); setName(''); setQuit(defaultQuit);
    await reload();
  }

  async function changeStatus(id: string, next: string) {
    const { error } = await supabase.from('projects').update({ status: next }).eq('id', id);
    setError(error?.message ?? '');
    await reload();
  }

  return (
    <>
      <form className="add" onSubmit={add}>
        <input placeholder="New project…" value={name} onChange={(e) => setName(e.target.value)} />
        <QuitFields codes={codes} value={quit} onChange={setQuit} />
        <label>Status <select value={status} onChange={(e) => setStatus(e.target.value)}>
          {options(codes, 'PMS.ProjectStatus').map((o) => <option key={o.code} value={o.code}>{o.code} {o.caption}</option>)}</select></label>
        <button type="submit">Add project</button>
      </form>
      {error && <p className="note err">{error}</p>}
      <div className="add"><ScopeSelect value={scope} onChange={setScope} /></div>
      <table className="card list">
        <thead><tr><th>Code</th><th>Project</th><th>Status</th><th>Due</th><th>Days left</th><th>Open tasks</th><th>Shared</th><th></th></tr></thead>
        <tbody>
          {projects.filter((p) => inScope(p, scope)).map((p) => (
            <tr key={p.id} className={p.is_done ? 'done' : p.urgency === 0 ? 'overdue' : ''}>
              <td><code title={explain(codes, p.code)}>{p.code}</code></td>
              <td><button className="link" onClick={() => openTasks(p.id)}>{p.name}</button></td>
              <td>
                <select value={p.status} onChange={(e) => changeStatus(p.id, e.target.value)} aria-label={`Status of ${p.name}`}>
                  {options(codes, 'PMS.ProjectStatus').map((o) => <option key={o.code} value={o.code}>{o.code} {o.caption}</option>)}
                </select>
              </td>
              <td>{p.is_done ? `closed ${p.closed_on}` : p.pinned ? 'now' : p.due_date ?? ''}</td>
              <td>{p.business_days_left ?? ''}</td>
              <td>{p.open_tasks} / {p.total_tasks}</td>
              <td className="shared">{sharedLabel(p)}</td>
              <td><button className="ghost" onClick={() => setEditing(p)}>Edit</button></td>
            </tr>
          ))}
          {projects.length === 0 && <tr><td colSpan={8} className="note">No projects yet. Add one, then add its tasks.</td></tr>}
        </tbody>
      </table>
      {editing && (
        <ProjectEditor codes={codes} project={editing} onClose={() => setEditing(null)}
          onSaved={async () => { await reload(); setEditing(null); }} />
      )}
    </>
  );
}
