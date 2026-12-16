import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { configured, supabase } from './supabase';
import { EFFORT, IMPORTANCE, QUADRANTS, explain, todayCentral, type RankedTask } from './types';

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!configured) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (!configured)
    return <p className="note">Copy <code>.env.example</code> to <code>.env</code> and add your Supabase URL and anon key.</p>;
  if (!ready) return <p className="note">Loading…</p>;
  return session ? <Board /> : <SignIn />;
}

function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState('');

  async function go(mode: 'in' | 'up') {
    const creds = { email, password };
    const { error } =
      mode === 'in' ? await supabase.auth.signInWithPassword(creds) : await supabase.auth.signUp(creds);
    setMsg(error ? error.message : mode === 'up' ? 'Check your email to confirm, then sign in.' : '');
  }

  return (
    <form className="card signin" onSubmit={(e) => { e.preventDefault(); go('in'); }}>
      <h1>PMS</h1>
      <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      <button type="submit">Sign in</button>
      <button type="button" className="ghost" onClick={() => go('up')}>Create account</button>
      {msg && <p className="note">{msg}</p>}
    </form>
  );
}

function Board() {
  const [tasks, setTasks] = useState<RankedTask[]>([]);
  const [title, setTitle] = useState('');
  const [quadrant, setQuadrant] = useState<RankedTask['quadrant']>('B');
  const [importance, setImportance] = useState(2);
  const [effort, setEffort] = useState(2);
  const [due, setDue] = useState('');
  const [pinned, setPinned] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    await supabase.rpc('purge_completed'); // drop tasks completed 7+ business days ago
    const { data, error } = await supabase
      .from('tasks_ranked')
      .select('id,title,quadrant,urgency,importance,effort,code,due_date,pinned,completed_on,is_done,business_days_left');
    if (error) return setError(error.message);
    // Plain text order of the code; completed tasks last (SKILL.md "Output format").
    const rows = (data as RankedTask[]).sort(
      (a, b) => Number(a.is_done) - Number(b.is_done) || a.code.localeCompare(b.code),
    );
    setTasks(rows);
  }
  useEffect(() => { load(); }, []);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    // A and B items need a date unless pinned "stop everything" (SKILL.md: ask rather than guess).
    if ((quadrant === 'A' || quadrant === 'B') && !due && !pinned)
      return setError('Quadrant A and B tasks need a due date (or tick "Stop everything").');
    setError('');
    const { error } = await supabase.from('tasks').insert({
      title: title.trim(), quadrant, importance, effort, pinned, due_date: due || null,
    });
    if (error) return setError(error.message);
    setTitle(''); setDue(''); setPinned(false);
    load();
  }

  async function setDone(id: string, done: boolean) {
    const { error } = await supabase.from('tasks').update({ completed_on: done ? todayCentral() : null }).eq('id', id);
    if (error) setError(error.message);
    load();
  }

  return (
    <main>
      <header>
        <h1>PMS <small>QUIT Priority</small></h1>
        <button className="ghost" onClick={() => supabase.auth.signOut()}>Sign out</button>
      </header>
      <form className="add" onSubmit={add}>
        <input placeholder="New task…" value={title} onChange={(e) => setTitle(e.target.value)} />
        <label>Quadrant <select value={quadrant} onChange={(e) => setQuadrant(e.target.value as RankedTask['quadrant'])}>
          {Object.entries(QUADRANTS).map(([k, v]) => <option key={k} value={k}>{k} {v}</option>)}</select></label>
        <label>Importance <select value={importance} onChange={(e) => setImportance(+e.target.value)}>
          {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n} {IMPORTANCE[n]}</option>)}</select></label>
        <label>Effort <select value={effort} onChange={(e) => setEffort(+e.target.value)}>
          {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n} {EFFORT[n]}</option>)}</select></label>
        <label>Due <input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>
        <label><input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} /> Stop everything</label>
        <button type="submit">Add</button>
      </form>
      {error && <p className="note err">{error}</p>}
      <table className="card list">
        <thead><tr><th></th><th>Code</th><th>Task</th><th>Due</th><th>Days left</th></tr></thead>
        <tbody>
          {tasks.map((t) => (
            <tr key={t.id} className={t.is_done ? 'done' : t.urgency === 0 ? 'overdue' : ''}>
              <td><input type="checkbox" checked={t.is_done} onChange={() => setDone(t.id, !t.is_done)}
                aria-label={`${t.is_done ? 'Reopen' : 'Complete'} ${t.title}`} /></td>
              <td><code title={explain(t.code)}>{t.code}</code></td>
              <td>{t.title}</td>
              <td>{t.is_done ? `done ${t.completed_on}` : t.pinned ? 'now' : t.due_date ?? ''}</td>
              <td>{t.business_days_left ?? ''}</td>
            </tr>
          ))}
          {tasks.length === 0 && <tr><td colSpan={5} className="note">No tasks yet.</td></tr>}
        </tbody>
      </table>
      <p className="note">Code = <b>Q</b>uadrant · <b>U</b>rgency · <b>I</b>mportance · <b>T</b>ime(effort). Hover a code for its meaning. Urgency updates itself from the due date (business days, Mon–Fri).</p>
    </main>
  );
}
