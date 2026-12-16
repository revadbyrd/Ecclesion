import { useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { configured, supabase } from './supabase';
import { useCodes } from './codes';
import { Projects } from './Projects';
import { Tasks } from './Tasks';
import { ActivityTab, Notices, describe, useRealtime } from './share';
import { byCode, type ActivityRow, type Profile, type ProjectRow, type TaskRow } from './types';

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
  return session ? <Board userId={session.user.id} /> : <SignIn />;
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

function Board({ userId }: { userId: string }) {
  const codes = useCodes();
  const [tab, setTab] = useState<'projects' | 'tasks' | 'activity'>('projects');
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [activity, setActivity] = useState<ActivityRow[]>([]);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [notices, setNotices] = useState<{ key: number; text: string }[]>([]);
  const [projectId, setProjectId] = useState('all');
  const [error, setError] = useState('');
  const profilesRef = useRef(profiles);
  profilesRef.current = profiles;

  async function load() {
    await supabase.rpc('purge_closed'); // drop items closed 7+ business days ago
    const [p, t, a, pr] = await Promise.all([
      supabase.from('projects_ranked').select('*'),
      supabase.from('tasks_ranked').select('*'),
      supabase.from('activity').select('*').order('id', { ascending: false }).limit(50),
      supabase.from('profiles').select('id,email,display_name'),
    ]);
    const failed = p.error ?? t.error ?? a.error ?? pr.error;
    if (failed) return setError(failed.message);
    setError('');
    setProjects(byCode(p.data as ProjectRow[]));
    setTasks(byCode(t.data as TaskRow[]));
    setActivity(a.data as ActivityRow[]);
    setProfiles(Object.fromEntries((pr.data as Profile[]).map((x) => [x.id, x])));
  }
  useEffect(() => { load(); }, []);

  // Live updates: another person's change refreshes the lists and shows a notice.
  useRealtime(userId, load, async (a) => {
    // the sender's profile may be new to us, so look it up before wording the notice
    const known = { ...profilesRef.current };
    if (a.actor_id && !known[a.actor_id]) {
      const { data } = await supabase.from('profiles').select('id,email,display_name').eq('id', a.actor_id);
      for (const x of (data as Profile[] | null) ?? []) known[x.id] = x;
    }
    if (!codes) return;
    const key = a.id;
    setNotices((n) => [...n.filter((x) => x.key !== key), { key, text: describe(a, known, userId, codes) }].slice(-4));
    setTimeout(() => setNotices((n) => n.filter((x) => x.key !== key)), 15000);
  });

  if (!codes) return <p className="note">Loading…</p>;
  return (
    <main>
      <Notices items={notices} dismiss={(k) => setNotices((n) => n.filter((x) => x.key !== k))} />
      <header>
        <h1>PMS <small>QUIT Priority</small></h1>
        <nav>
          <button className={tab === 'projects' ? '' : 'ghost'} onClick={() => setTab('projects')}>Projects</button>
          <button className={tab === 'tasks' ? '' : 'ghost'} onClick={() => setTab('tasks')}>Tasks</button>
          <button className={tab === 'activity' ? '' : 'ghost'} onClick={() => setTab('activity')}>Activity</button>
          <button className="ghost" onClick={() => supabase.auth.signOut()}>Sign out</button>
        </nav>
      </header>
      {error && <p className="note err">{error}</p>}
      {tab === 'projects' && <Projects codes={codes} projects={projects} reload={load} openTasks={(id) => { setProjectId(id); setTab('tasks'); }} />}
      {tab === 'tasks' && <Tasks codes={codes} projects={projects} tasks={tasks} projectId={projectId} setProjectId={setProjectId} reload={load} />}
      {tab === 'activity' && <ActivityTab rows={activity} profiles={profiles} me={userId} codes={codes} />}
      <p className="note">Code = <b>Q</b>uadrant · <b>U</b>rgency · <b>I</b>mportance · <b>T</b>ime (effort). Hover a code for its meaning.
        Urgency updates itself from the due date (business days, Mon–Fri). Setting a status of Completed or Cancelled closes the item.
        Assigned items share one code; the assignee can change only status, notes and estimated completion.</p>
    </main>
  );
}
