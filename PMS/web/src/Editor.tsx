import { Fragment, useState, type ReactNode } from 'react';
import { options, type Codes } from './codes';
import { QuitFields, quitColumns, quitError, quitOf, type Quit } from './QuitFields';
import { CodeBadge, dueText } from './format';
import { AssignField, type Person } from './share';
import { supabase } from './supabase';
import { isEditor, type ProjectRow, type TaskRow } from './types';

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal card" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

// Read-only view of a record you can see only because of your role (executive or admin).
function ViewOnly({ title, onClose, rows, codes, r, onDelete, busy }: {
  title: string; onClose: () => void; codes: Codes;
  r: ProjectRow | TaskRow; rows: [string, string | null | undefined][];
  onDelete?: () => void; busy?: boolean;
}) {
  const due = dueText(r);
  return (
    <Modal title={title} onClose={onClose}>
      <div className="editform">
        <div className="assignnote">You can see this because of your role. Only <b>{r.owner_name ?? 'its owner'}</b> can change it.</div>
        <dl className="viewonly">
          <dt>Code</dt><dd><CodeBadge r={r} codes={codes} /></dd>
          {rows.map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v || '—'}</dd></Fragment>)}
          <dt>Due</dt><dd>{due.main}{due.sub ? ` · ${due.sub}` : ''}</dd>
          <dt>Owner</dt><dd>{r.owner_name ?? '—'}</dd>
          <dt>Assigned to</dt><dd>{r.assignee_name ?? 'nobody'}</dd>
        </dl>
        {onDelete && <div className="assignnote">As an executive you can delete this project. Its tasks are deleted with it.</div>}
        <div className="actions">
          {onDelete && <button type="button" className="danger" onClick={onDelete} disabled={busy}>Delete project</button>}
          <span style={{ flex: 1 }} /><button type="button" onClick={onClose}>Close</button>
        </div>
      </div>
    </Modal>
  );
}

type Common = { onClose: () => void; onSaved: () => Promise<void> };

const personOf = (id: string | null, name: string | null): Person | null => (id ? { id, label: name ?? 'someone' } : null);

/** Shown to someone an item was assigned to: what they may change, and a way out. */
function ManagerNote({ owner }: { owner: string | null }) {
  return <div className="assignnote">This belongs to <b>{owner ?? 'an executive'}</b>. As an admin you can change anything on it except who owns it.</div>;
}

function AssigneeNote({ owner, what, onDecline, busy }: { owner: string | null; what: string; onDecline: () => void; busy: boolean }) {
  return (
    <div className="assignnote">
      Assigned to you by <b>{owner ?? 'someone'}</b>. You can change the status, notes{what}. Everything else is set by them.
      <div><button type="button" className="ghost" onClick={onDecline} disabled={busy}>Decline this assignment</button></div>
    </div>
  );
}

export function ProjectEditor({ codes, project: p, onClose, onSaved }: Common & { codes: Codes; project: ProjectRow }) {
  const mine = isEditor(p);
  const [name, setName] = useState(p.name);
  const [notes, setNotes] = useState(p.notes ?? '');
  const [quit, setQuit] = useState<Quit>(quitOf(p));
  const [status, setStatus] = useState(p.status);
  const [assignee, setAssignee] = useState<Person | null>(personOf(p.assignee_id, p.assignee_name));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (mine) {
      if (!name.trim()) return setError('A project needs a name.');
      const problem = quitError(quit);
      if (problem) return setError(problem);
    }
    setBusy(true);
    const changes = mine
      ? { name: name.trim(), notes: notes.trim() || null, ...quitColumns(quit), status, assignee_id: assignee?.id ?? null }
      : { notes: notes.trim() || null, status }; // an assignee may change only these
    const { error } = await supabase.from('projects').update(changes).eq('id', p.id);
    setBusy(false);
    if (error) return setError(error.message);
    await onSaved();
  }

  async function remove() {
    const n = p.total_tasks;
    const { data: others } = await supabase.rpc('pms_foreign_task_count', { pid: p.id });
    const f = Number(others ?? 0);
    const extra = f ? ` Also ${f} task${f === 1 ? '' : 's'} added by ${p.role === 'owner' ? (p.assignee_name ?? 'someone else') : 'other people'} will be deleted, and they will be told.` : '';
    if (!window.confirm(`Delete project "${p.name}"${n ? ` and its ${n} task${n === 1 ? '' : 's'}` : ''}?${extra} This cannot be undone.`)) return;
    setBusy(true);
    const { error } = await supabase.from('projects').delete().eq('id', p.id);
    setBusy(false);
    if (error) return setError(error.message);
    await onSaved();
  }

  async function decline() {
    if (!window.confirm(`Decline "${p.name}"? It will leave your list and stay with ${p.owner_name ?? 'its owner'}.`)) return;
    setBusy(true);
    const { error } = await supabase.rpc('decline_assignment', { p_kind: 'project', p_id: p.id });
    setBusy(false);
    if (error) return setError(error.message);
    await onSaved();
  }

  if (p.role === 'viewer')
    return <ViewOnly title="View project" onClose={onClose} codes={codes} r={p}
      onDelete={p.can_delete ? remove : undefined} busy={busy}
      rows={[['Project', p.name], ['Status', p.status_caption], ['Notes', p.notes]]} />;
  return (
    <Modal title="Edit project" onClose={onClose}>
      <form className="editform" onSubmit={save}>
        {p.role === 'manager' && <ManagerNote owner={p.owner_name} />}
        {!mine && <AssigneeNote owner={p.owner_name} what="" onDecline={decline} busy={busy} />}
        {!mine && <div className="assignnote">You can add your own tasks to this project. Only you can see them, and if {p.owner_name ?? 'the owner'} deletes the project they are deleted too.</div>}
        <label>Name <input value={name} onChange={(e) => setName(e.target.value)} disabled={!mine} /></label>
        <label>Notes <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        <QuitFields codes={codes} value={quit} onChange={setQuit} disabled={!mine} />
        <label>Status <select value={status} onChange={(e) => setStatus(e.target.value)}>
          {options(codes, 'PMS.ProjectStatus').map((o) => <option key={o.code} value={o.code}>{o.caption} ({o.code})</option>)}</select></label>
        {mine && <AssignField value={assignee} onChange={setAssignee} />}
        {error && <p className="note err">{error}</p>}
        <div className="actions">
          {p.can_delete && <button type="button" className="danger" onClick={remove} disabled={busy}>Delete</button>}
          <span style={{ flex: 1 }} />
          <button type="button" className="ghost" onClick={onClose}>Cancel</button>
          <button type="submit" disabled={busy}>Save</button>
        </div>
      </form>
    </Modal>
  );
}

export function TaskEditor({ codes, projects, task: t, onClose, onSaved }:
  Common & { codes: Codes; projects: ProjectRow[]; task: TaskRow }) {
  const mine = isEditor(t);
  const [title, setTitle] = useState(t.title);
  const [notes, setNotes] = useState(t.notes ?? '');
  const [projectId, setProjectId] = useState(t.project_id);
  const [quit, setQuit] = useState<Quit>(quitOf(t));
  const [est, setEst] = useState(t.est_completion_date ?? '');
  const [status, setStatus] = useState(t.status);
  const [assignee, setAssignee] = useState<Person | null>(personOf(t.assignee_id, t.assignee_name));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // A task can sit in any project the user owns or is assigned; one assigned only a task cannot see the project.
  const ownProjects = projects.filter((p) => !p.is_done || p.id === t.project_id);
  const known = ownProjects.some((p) => p.id === t.project_id);
  const inProject = projects.find((p) => p.id === projectId);
  const projectIsMine = !inProject || isEditor(inProject);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (mine) {
      if (!title.trim()) return setError('A task needs a title.');
      const problem = quitError(quit);
      if (problem) return setError(problem);
    }
    setBusy(true);
    const changes = mine
      ? { title: title.trim(), notes: notes.trim() || null, project_id: projectId, ...quitColumns(quit),
          est_completion_date: est || null, status, assignee_id: assignee?.id ?? null }
      : { notes: notes.trim() || null, est_completion_date: est || null, status }; // an assignee may change only these
    const { error } = await supabase.from('tasks').update(changes).eq('id', t.id);
    setBusy(false);
    if (error) return setError(error.message);
    await onSaved();
  }

  async function remove() {
    if (!window.confirm(`Delete task "${t.title}"? This cannot be undone.`)) return;
    setBusy(true);
    const { error } = await supabase.from('tasks').delete().eq('id', t.id);
    setBusy(false);
    if (error) return setError(error.message);
    await onSaved();
  }

  async function decline() {
    if (!window.confirm(`Decline "${t.title}"? It will leave your list and stay with ${t.owner_name ?? 'its owner'}.`)) return;
    setBusy(true);
    const { error } = await supabase.rpc('decline_assignment', { p_kind: 'task', p_id: t.id });
    setBusy(false);
    if (error) return setError(error.message);
    await onSaved();
  }

  if (t.role === 'viewer')
    return <ViewOnly title="View task" onClose={onClose} codes={codes} r={t}
      rows={[['Task', t.title], ['Project', t.project_name], ['Status', t.status_caption],
             ['Estimated completion', t.est_completion_date], ['Notes', t.notes]]} />;
  return (
    <Modal title="Edit task" onClose={onClose}>
      <form className="editform" onSubmit={save}>
        {t.role === 'manager' && <ManagerNote owner={t.owner_name} />}
        {!mine && (t.assignee_id
          ? <AssigneeNote owner={t.owner_name} what=" and estimated completion date" onDecline={decline} busy={busy} />
          : <div className="assignnote">This task is part of a project <b>{t.owner_name ?? 'someone'}</b> assigned to you. You can change the status, notes and estimated completion date.</div>)}
        <label>Title <input value={title} onChange={(e) => setTitle(e.target.value)} disabled={!mine} /></label>
        <label>Notes <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        <label>Project <select value={projectId} onChange={(e) => setProjectId(e.target.value)} disabled={!mine}>
          {!known && <option value={t.project_id}>{t.project_name ?? 'Shared project'}</option>}
          {ownProjects.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></label>
        <QuitFields codes={codes} value={quit} onChange={setQuit} disabled={!mine} />
        <label>Est. completion <input type="date" value={est} onChange={(e) => setEst(e.target.value)} /></label>
        <label>Status <select value={status} onChange={(e) => setStatus(e.target.value)}>
          {options(codes, 'PMS.TaskStatus').map((o) => <option key={o.code} value={o.code}>{o.caption} ({o.code})</option>)}</select></label>
        {mine && projectIsMine && <AssignField value={assignee} onChange={setAssignee} />}
        {mine && !projectIsMine && inProject && (
          <div className="assign">
            <div>This project belongs to <b>{inProject.owner_name ?? 'someone'}</b>, so this task is private to you unless you give it to them.</div>
            <div>Given to: <b>{assignee ? assignee.label : 'nobody (private)'}</b>{' '}
              {assignee
                ? <button type="button" className="ghost" onClick={() => setAssignee(null)}>Keep private</button>
                : <button type="button" className="ghost" onClick={() => setAssignee(personOf(inProject.user_id, inProject.owner_name))}>Give to {inProject.owner_name ?? 'the owner'}</button>}</div>
          </div>
        )}
        {error && <p className="note err">{error}</p>}
        <div className="actions">
          {t.can_delete && <button type="button" className="danger" onClick={remove} disabled={busy}>Delete</button>}
          <span style={{ flex: 1 }} />
          <button type="button" className="ghost" onClick={onClose}>Cancel</button>
          <button type="submit" disabled={busy}>Save</button>
        </div>
      </form>
    </Modal>
  );
}
