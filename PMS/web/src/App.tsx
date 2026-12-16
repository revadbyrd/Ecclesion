import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { configured, supabase } from './supabase';
import { useCodes } from './codes';
import { Projects } from './Projects';
import { Tasks } from './Tasks';
import { byCode, type ProjectRow, type TaskRow } from './types';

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
  const codes = useCodes();
  const [tab, setTab] = useState<'projects' | 'tasks'>('projects');
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [projectId, setProjectId] = useState('all');
  const [error, setError] = useState('');

  async function load() {
    await supabase.rpc('purge_closed'); // drop items closed 7+ business days ago
    const [p, t] = await Promise.all([
      supabase.from('projects_ranked').select('*'),
      supabase.from('tasks_ranked').select('*'),
    ]);
    if (p.error || t.error) return setError((p.error ?? t.error)!.message);
    setError('');
    setProjects(byCode(p.data as ProjectRow[]));
    setTasks(byCode(t.data as TaskRow[]));
  }
  useEffect(() => { load(); }, []);

  if (!codes) return <p className="note">Loading…</p>;
  return (
    <main>
      <header>
        <h1>PMS <small>QUIT Priority</small></h1>
        <nav>
          <button className={tab === 'projects' ? '' : 'ghost'} onClick={() => setTab('projects')}>Projects</button>
          <button className={tab === 'tasks' ? '' : 'ghost'} onClick={() => setTab('tasks')}>Tasks</button>
          <button className="ghost" onClick={() => supabase.auth.signOut()}>Sign out</button>
        </nav>
      </header>
      {error && <p className="note err">{error}</p>}
      {tab === 'projects'
        ? <Projects codes={codes} projects={projects} reload={load} openTasks={(id) => { setProjectId(id); setTab('tasks'); }} />
        : <Tasks codes={codes} projects={projects} tasks={tasks} projectId={projectId} setProjectId={setProjectId} reload={load} />}
      <p className="note">Code = <b>Q</b>uadrant · <b>U</b>rgency · <b>I</b>mportance · <b>T</b>ime (effort). Hover a code for its meaning.
        Urgency updates itself from the due date (business days, Mon–Fri). Setting a status of Completed or Cancelled closes the item.</p>
    </main>
  );
}
