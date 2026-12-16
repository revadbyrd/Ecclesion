import { useState, type ReactNode } from 'react';
import { options, type Codes } from './codes';
import { QuitFields, quitColumns, quitError, quitOf, type Quit } from './QuitFields';
import { supabase } from './supabase';
import type { ProjectRow, TaskRow } from './types';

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

type Common = { onClose: () => void; onSaved: () => Promise<void> };

export function ProjectEditor({ codes, project: p, onClose, onSaved }: Common & { codes: Codes; project: ProjectRow }) {
  const [name, setName] = useState(p.name);
  const [notes, setNotes] = useState(p.notes ?? '');
  const [quit, setQuit] = useState<Quit>(quitOf(p));
  const [status, setStatus] = useState(p.status);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError('A project needs a name.');
    const problem = quitError(quit);
    if (problem) return setError(problem);
    setBusy(true);
    const { error } = await supabase.from('projects')
      .update({ name: name.trim(), notes: notes.trim() || null, ...quitColumns(quit), status }).eq('id', p.id);
    setBusy(false);
    if (error) return setError(error.message);
    await onSaved();
  }

  async function remove() {
    const n = p.total_tasks;
    if (!window.confirm(`Delete project "${p.name}"${n ? ` and its ${n} task${n === 1 ? '' : 's'}` : ''}? This cannot be undone.`)) return;
    setBusy(true);
    const { error } = await supabase.from('projects').delete().eq('id', p.id);
    setBusy(false);
    if (error) return setError(error.message);
    await onSaved();
  }

  return (
    <Modal title="Edit project" onClose={onClose}>
      <form className="editform" onSubmit={save}>
        <label>Name <input value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>Notes <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        <QuitFields codes={codes} value={quit} onChange={setQuit} />
        <label>Status <select value={status} onChange={(e) => setStatus(e.target.value)}>
          {options(codes, 'PMS.ProjectStatus').map((o) => <option key={o.code} value={o.code}>{o.code} {o.caption}</option>)}</select></label>
        {error && <p className="note err">{error}</p>}
        <div className="actions">
          <button type="button" className="danger" onClick={remove} disabled={busy}>Delete</button>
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
  const [title, setTitle] = useState(t.title);
  const [notes, setNotes] = useState(t.notes ?? '');
  const [projectId, setProjectId] = useState(t.project_id);
  const [quit, setQuit] = useState<Quit>(quitOf(t));
  const [est, setEst] = useState(t.est_completion_date ?? '');
  const [status, setStatus] = useState(t.status);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return setError('A task needs a title.');
    const problem = quitError(quit);
    if (problem) return setError(problem);
    setBusy(true);
    const { error } = await supabase.from('tasks').update({
      title: title.trim(), notes: notes.trim() || null, project_id: projectId, ...quitColumns(quit),
      est_completion_date: est || null, status,
    }).eq('id', t.id);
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

  return (
    <Modal title="Edit task" onClose={onClose}>
      <form className="editform" onSubmit={save}>
        <label>Title <input value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label>Notes <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        <label>Project <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></label>
        <QuitFields codes={codes} value={quit} onChange={setQuit} />
        <label>Est. completion <input type="date" value={est} onChange={(e) => setEst(e.target.value)} /></label>
        <label>Status <select value={status} onChange={(e) => setStatus(e.target.value)}>
          {options(codes, 'PMS.TaskStatus').map((o) => <option key={o.code} value={o.code}>{o.code} {o.caption}</option>)}</select></label>
        {error && <p className="note err">{error}</p>}
        <div className="actions">
          <button type="button" className="danger" onClick={remove} disabled={busy}>Delete</button>
          <span style={{ flex: 1 }} />
          <button type="button" className="ghost" onClick={onClose}>Cancel</button>
          <button type="submit" disabled={busy}>Save</button>
        </div>
      </form>
    </Modal>
  );
}
