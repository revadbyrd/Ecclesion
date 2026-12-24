import { useState } from 'react';
import { options, type Codes } from './codes';
import { CodeBadge } from './format';
import { Due } from './Projects';
import { fmtDate } from './format';
import { TaskEditor } from './Editor';
import { QuitFields, defaultQuit, quitColumns, quitError, type Quit } from './QuitFields';
import { ScopeSelect, inScope, sharedLabel, type Scope } from './share';
import { supabase } from './supabase';
import type { Role, ProjectRow, TaskRow } from './types';

type Props = {
  codes: Codes;
  projects: ProjectRow[];
  tasks: TaskRow[];
  projectId: string; // 'all' or a project id
  setProjectId: (id: string) => void;
  myRole: Role;
  myId: string;
  reload: () => Promise<void>;
};

export function Tasks({ codes, projects, tasks, projectId, setProjectId, myRole, myId, reload }: Props) {
  const [ownerId, setOwnerId] = useState(''); // admins may choose who owns a new task ('' = me)
  const [title, setTitle] = useState('');
  const [quit, setQuit] = useState<Quit>(defaultQuit);
  const [est, setEst] = useState('');
  const [status, setStatus] = useState('2IQ');
  const [filter, setFilter] = useState('INC');
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<TaskRow | null>(null);
  const [scope, setScope] = useState<Scope>('all');
  const [adding, setAdding] = useState(false);

  const shown = tasks.filter(
    (t) => (projectId === 'all' || t.project_id === projectId) && (codes.filters[filter] ?? []).includes(t.status) && inScope(t, scope),
  );
  // New tasks can go into a project you own or one assigned to you (those tasks are private to you).
  const selected = projects.find((p) => p.id === projectId);
  const openProjects = projects.filter((p) => !p.is_done && p.role !== 'viewer');
  const target = projectId === 'all'
    ? (openProjects.find((p) => p.role === 'owner') ?? openProjects[0])?.id ?? ''
    : selected && !selected.is_done && selected.role !== 'viewer' ? projectId : '';
  const targetProject = projects.find((p) => p.id === target);
  // An admin may pick who owns the new task: themselves, the project's owner, or its assignee.
  const ownerOptions = myRole === 'admin' && targetProject
    ? [targetProject.user_id, targetProject.assignee_id].filter((id): id is string => !!id && id !== myId)
    : [];
  const ownerLabel = (id: string) => id === targetProject?.user_id ? targetProject.owner_name : id === targetProject?.assignee_id ? targetProject.assignee_name : null;
  const chosenOwner = ownerOptions.includes(ownerId) ? ownerId : '';

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    if (!target) return setError(selected?.is_done ? 'That project is closed. Pick an open project.' : 'Add a project first. Every task belongs to a project.');
    const problem = quitError(quit);
    if (problem) return setError(problem);
    const { error } = await supabase.from('tasks').insert({
      project_id: target, title: title.trim(), ...quitColumns(quit),
      est_completion_date: est || null, status, ...(chosenOwner ? { user_id: chosenOwner } : {}),
    });
    if (error) return setError(error.message);
    setError(''); setTitle(''); setQuit(defaultQuit); setEst(''); setAdding(false);
    await reload();
  }

  async function changeStatus(id: string, next: string) {
    const { error } = await supabase.from('tasks').update({ status: next }).eq('id', id);
    setError(error?.message ?? '');
    await reload();
  }

  const statuses = options(codes, 'PMS.TaskStatus');
  return (
    <>
      <div className="add">
        <label>Project <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
          <option value="all">All projects</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></label>
        <label>Show <select value={filter} onChange={(e) => setFilter(e.target.value)}>
          {options(codes, 'PMS.TaskFilter').map((o) => <option key={o.code} value={o.code}>{o.caption}</option>)}</select></label>
        <ScopeSelect value={scope} onChange={setScope} others={tasks.some((t) => t.role === 'viewer' || t.role === 'manager')} />
        <button type="button" onClick={() => setAdding(!adding)} aria-expanded={adding}>{adding ? 'Close' : '+ New task'}</button>
      </div>
      {adding && <form className="add card formcard" onSubmit={add}>
        <input autoFocus placeholder={target ? 'New task…' : selected ? 'That project is closed' : 'Add a project first'} value={title} onChange={(e) => setTitle(e.target.value)} />
        <QuitFields codes={codes} value={quit} onChange={setQuit} />
        <label>Est. completion <input type="date" value={est} onChange={(e) => setEst(e.target.value)} /></label>
        <label>Status <select value={status} onChange={(e) => setStatus(e.target.value)}>
          {statuses.map((o) => <option key={o.code} value={o.code}>{o.caption} ({o.code})</option>)}</select></label>
        {ownerOptions.length > 0 && (
          <label>Owner <select value={chosenOwner} onChange={(e) => setOwnerId(e.target.value)}>
            <option value="">Me</option>
            {ownerOptions.map((id) =>
              <option key={id} value={id}>{ownerLabel(id) ?? 'someone'}</option>)}
          </select></label>
        )}
        <button type="submit" disabled={!target}>Add task</button>
        {targetProject && (
          <p className="note full">New tasks go into <b>{targetProject.name}</b>.
            {targetProject.role === 'assignee' && ` This project is assigned to you by ${targetProject.owner_name ?? 'someone'}; tasks you add here are private to you.`}</p>
        )}
      </form>}
      {error && <p className="note err">{error}</p>}
      <table className="card list">
        <thead><tr><th>Code</th><th>Task</th>{projectId === 'all' && <th>Project</th>}<th>Status</th><th>Due</th><th>Est. completion</th><th>Shared</th><th></th></tr></thead>
        <tbody>
          {shown.map((t) => (
            <tr key={t.id} className={t.is_done ? 'done' : t.urgency === 0 ? 'overdue' : ''}>
              <td data-label="Code"><CodeBadge r={t} codes={codes} /></td>
              <td data-label="Task">{t.title}</td>
              {projectId === 'all' && <td data-label="Project">{t.project_name}</td>}
              <td data-label="Status">
                <select value={t.status} onChange={(e) => changeStatus(t.id, e.target.value)} aria-label={`Status of ${t.title}`} disabled={t.role === 'viewer'}>
                  {statuses.map((o) => <option key={o.code} value={o.code}>{o.caption} ({o.code})</option>)}
                </select>
              </td>
              <td data-label="Due"><Due r={t} /></td>
              <td data-label="Est. completion" className={t.est_late ? 'late' : ''} title={t.est_late ? 'Estimated to finish after the due date' : undefined}>
                {fmtDate(t.est_completion_date)}{t.est_late ? ' ⚠ after due date' : ''}
              </td>
              <td data-label="Shared" className="shared">{sharedLabel(t)}</td>
              <td className="rowact"><button className="ghost" onClick={() => setEditing(t)}>{t.role === 'viewer' ? 'View' : 'Edit'}</button></td>
            </tr>
          ))}
          {shown.length === 0 && <tr><td colSpan={8} className="note">No tasks match.</td></tr>}
        </tbody>
      </table>
      {editing && (
        <TaskEditor codes={codes} projects={projects} task={editing} onClose={() => setEditing(null)}
          onSaved={async () => { await reload(); setEditing(null); }} />
      )}
    </>
  );
}
