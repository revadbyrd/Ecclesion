import { useState } from 'react';
import { options, type Codes } from './codes';
import { CodeBadge, dueText } from './format';
import { ProjectEditor } from './Editor';
import { QuitFields, defaultQuit, quitColumns, quitError, type Quit } from './QuitFields';
import { ScopeSelect, inScope, sharedLabel, type Scope } from './share';
import { supabase } from './supabase';
import type { Profile, ProjectRow, Role } from './types';

type Props = {
  codes: Codes;
  projects: ProjectRow[];
  myRole: Role;
  people: Profile[];
  reload: () => Promise<void>;
  openTasks: (projectId: string) => void;
};

export function Due({ r }: { r: Parameters<typeof dueText>[0] }) {
  const d = dueText(r);
  return <span className="due">{d.main}{d.sub && <span className="sub">{d.sub}</span>}</span>;
}

export function Projects({ codes, projects, myRole, people, reload, openTasks }: Props) {
  const [ownerId, setOwnerId] = useState(''); // an admin may create a project for an executive ('' = me)
  const executives = people.filter((x) => x.role === 'executive');
  const [name, setName] = useState('');
  const [quit, setQuit] = useState<Quit>(defaultQuit);
  const [status, setStatus] = useState('INP');
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<ProjectRow | null>(null);
  const [scope, setScope] = useState<Scope>('all');
  const [adding, setAdding] = useState(false);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const problem = quitError(quit);
    if (problem) return setError(problem);
    const { error } = await supabase.from('projects').insert({
      name: name.trim(), ...quitColumns(quit), status, ...(myRole === 'admin' && ownerId ? { user_id: ownerId } : {}),
    });
    if (error) return setError(error.message);
    setError(''); setName(''); setOwnerId(''); setQuit(defaultQuit); setAdding(false);
    await reload();
  }

  async function changeStatus(id: string, next: string) {
    const { error } = await supabase.from('projects').update({ status: next }).eq('id', id);
    setError(error?.message ?? '');
    await reload();
  }

  return (
    <>
      <div className="toolbar">
        <button type="button" onClick={() => setAdding(!adding)} aria-expanded={adding}>{adding ? 'Close' : '+ New project'}</button>
        <ScopeSelect value={scope} onChange={setScope} others={projects.some((p) => p.role === 'viewer' || p.role === 'manager')} />
      </div>
      {adding && <form className="add card formcard" onSubmit={add}>
        <input placeholder="New project…" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
        <QuitFields codes={codes} value={quit} onChange={setQuit} />
        <label>Status <select value={status} onChange={(e) => setStatus(e.target.value)}>
          {options(codes, 'PMS.ProjectStatus').map((o) => <option key={o.code} value={o.code}>{o.caption} ({o.code})</option>)}</select></label>
        {myRole === 'admin' && executives.length > 0 && (
          <label>Owner <select value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
            <option value="">Me</option>
            {executives.map((x) => <option key={x.id} value={x.id}>{x.display_name || x.email} (executive)</option>)}
          </select></label>
        )}
        <button type="submit">Add project</button>
      </form>}
      {error && <p className="note err">{error}</p>}
      <table className="card list">
        <thead><tr><th>Code</th><th>Project</th><th>Status</th><th>Due</th><th>Open tasks</th><th>Shared</th><th></th></tr></thead>
        <tbody>
          {projects.filter((p) => inScope(p, scope)).map((p) => (
            <tr key={p.id} className={p.is_done ? 'done' : p.urgency === 0 ? 'overdue' : ''}>
              <td data-label="Code"><CodeBadge r={p} codes={codes} /></td>
              <td data-label="Project"><button className="link" onClick={() => openTasks(p.id)}>{p.name}</button></td>
              <td data-label="Status">
                <select value={p.status} onChange={(e) => changeStatus(p.id, e.target.value)} aria-label={`Status of ${p.name}`} disabled={p.role === 'viewer'}>
                  {options(codes, 'PMS.ProjectStatus').map((o) => <option key={o.code} value={o.code}>{o.caption} ({o.code})</option>)}
                </select>
              </td>
              <td data-label="Due"><Due r={p} /></td>
              <td data-label="Open tasks">{p.open_tasks} / {p.total_tasks}</td>
              <td data-label="Shared" className="shared">{sharedLabel(p)}</td>
              <td className="rowact"><button className="ghost" onClick={() => setEditing(p)}>{p.role === 'viewer' ? 'View' : 'Edit'}</button></td>
            </tr>
          ))}
          {projects.length === 0 && <tr><td colSpan={7} className="note">No projects yet. Add one, then add its tasks.</td></tr>}
        </tbody>
      </table>
      {editing && (
        <ProjectEditor codes={codes} project={editing} onClose={() => setEditing(null)}
          onSaved={async () => { await reload(); setEditing(null); }} />
      )}
    </>
  );
}
