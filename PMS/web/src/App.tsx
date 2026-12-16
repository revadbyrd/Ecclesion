import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { configured, supabase } from './supabase';
import { QUADRANTS, type Task } from './types';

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
  const [tasks, setTasks] = useState<Task[]>([]);
  const [title, setTitle] = useState('');
  const [urgent, setUrgent] = useState(false);
  const [important, setImportant] = useState(true);
  const [error, setError] = useState('');

  async function load() {
    const { data, error } = await supabase
      .from('tasks')
      .select('id,title,urgent,important,quadrant,status,due_at')
      .in('status', ['todo', 'doing'])
      .order('due_at', { nullsFirst: false });
    if (error) setError(error.message);
    else setTasks(data as Task[]);
  }
  useEffect(() => { load(); }, []);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const { error } = await supabase.from('tasks').insert({ title: title.trim(), urgent, important });
    if (error) return setError(error.message);
    setTitle('');
    load();
  }

  async function done(id: string) {
    const { error } = await supabase.from('tasks').update({ status: 'done' }).eq('id', id);
    if (error) setError(error.message);
    load();
  }

  return (
    <main>
      <header>
        <h1>PMS</h1>
        <button className="ghost" onClick={() => supabase.auth.signOut()}>Sign out</button>
      </header>
      <form className="add" onSubmit={add}>
        <input placeholder="New task…" value={title} onChange={(e) => setTitle(e.target.value)} />
        <label><input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} /> Urgent</label>
        <label><input type="checkbox" checked={important} onChange={(e) => setImportant(e.target.checked)} /> Important</label>
        <button type="submit">Add</button>
      </form>
      {error && <p className="note err">{error}</p>}
      <div className="grid">
        {[1, 2, 3, 4].map((q) => (
          <section key={q} className="card">
            <h2>{QUADRANTS[q].name} <small>{QUADRANTS[q].hint}</small></h2>
            <ul>
              {tasks.filter((t) => t.quadrant === q).map((t) => (
                <li key={t.id}>
                  <input type="checkbox" onChange={() => done(t.id)} aria-label={`Complete ${t.title}`} />
                  {t.title}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}
