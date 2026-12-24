import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import type { Session } from '@supabase/supabase-js';
import { configured, supabase } from './src/supabase';
import { useCodes } from './src/codes';
import { Projects } from './src/Projects';
import { Tasks } from './src/Tasks';
import { ActivityList, Notices, describe, useRealtime } from './src/share';
import { Focus, focusItems } from './src/Focus';
import { Account } from './src/Account';
import { C } from './src/theme';
import { byCode, type ActivityRow, type Profile, type ProjectRow, type TaskRow } from './src/types';

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!configured) return;
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  return (
    <SafeAreaProvider>
    <SafeAreaView style={styles.root}>
      <StatusBar style="light" />
      <View style={{ flex: 1, backgroundColor: C.ivory }}>
      {!configured ? <Text style={styles.note}>Copy .env.example to .env and add your Supabase URL and anon key.</Text>
        : !ready ? <Text style={styles.note}>Loading…</Text>
        : session ? <Main userId={session.user.id} email={session.user.email ?? ''} /> : <SignIn />}
      </View>
    </SafeAreaView>
    </SafeAreaProvider>
  );
}

function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState('');

  async function go(up: boolean) {
    const creds = { email, password };
    const { error } = up ? await supabase.auth.signUp(creds) : await supabase.auth.signInWithPassword(creds);
    setMsg(error ? error.message : up ? 'Check your email to confirm, then sign in.' : '');
  }

  return (
    <View style={styles.pad}>
      <Text style={[styles.h1, { flex: 0, fontSize: 28 }]}>Ecclesion Priorities</Text>
      <TextInput style={styles.input} placeholder="Email" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
      <TextInput style={styles.input} placeholder="Password" secureTextEntry value={password} onChangeText={setPassword} />
      <Button title="Sign in" color={C.wine} onPress={() => go(false)} />
      <Button title="Create account" color={C.royal} onPress={() => go(true)} />
      {!!msg && <Text style={styles.note}>{msg}</Text>}
    </View>
  );
}

function Main({ userId, email }: { userId: string; email: string }) {
  const codes = useCodes();
  const [tab, setTab] = useState<'focus' | 'projects' | 'tasks' | 'activity' | 'account'>('focus');
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [activity, setActivity] = useState<ActivityRow[]>([]);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [notices, setNotices] = useState<{ key: number; text: string }[]>([]);
  const [projectId, setProjectId] = useState('all');
  const [error, setError] = useState('');
  const profilesRef = useRef(profiles);
  profilesRef.current = profiles;

  const load = useCallback(async () => {
    await supabase.rpc('purge_closed'); // drop items closed 7+ business days ago
    const [p, t, a, pr] = await Promise.all([
      supabase.from('projects_ranked').select('*'),
      supabase.from('tasks_ranked').select('*'),
      supabase.from('activity').select('*').order('id', { ascending: false }).limit(50),
      supabase.from('profiles').select('id,email,display_name,role'),
    ]);
    const failed = p.error ?? t.error ?? a.error ?? pr.error;
    if (failed) return setError(failed.message);
    setError('');
    setProjects(byCode(p.data as ProjectRow[]));
    setTasks(byCode(t.data as TaskRow[]));
    setActivity(a.data as ActivityRow[]);
    setProfiles(Object.fromEntries((pr.data as Profile[]).map((x) => [x.id, x])));
  }, []);
  useEffect(() => { load(); }, [load]);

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
    setNotices((n) => [...n.filter((x) => x.key !== key), { key, text: describe(a, known, userId, codes) }].slice(-3));
    setTimeout(() => setNotices((n) => n.filter((x) => x.key !== key)), 15000);
  });

  if (!codes) return <Text style={styles.note}>Loading…</Text>;
  return (
    <View style={{ flex: 1 }}>
      <View style={styles.bar}>
        <Text style={[styles.h1, { flex: 0, color: C.goldHi }]}>Ecclesion Priorities</Text>
        <View style={styles.tabRow}>
        {([
          ['focus', 'Focus', focusItems(projects, tasks).length],
          ['projects', 'Projects', projects.filter((p) => !p.is_done).length],
          ['tasks', 'Tasks', tasks.filter((t) => !t.is_done).length],
          ['activity', 'Activity', null],
          ['account', 'Account', null],
        ] as const).map(([key, label, n]) => (
          <TouchableOpacity key={key} onPress={() => setTab(key)} style={[styles.tabBtn, tab === key && styles.tabBtnOn]}>
            <Text style={[styles.tab, tab === key && styles.tabOn]}>{label}{n != null ? ` ${n}` : ''}</Text>
          </TouchableOpacity>
        ))}
        </View>
      </View>
      {!!error && <Text style={[styles.note, { color: C.alarm }]}>{error}</Text>}
      {tab === 'focus' && <Focus codes={codes} projects={projects} tasks={tasks} reload={load} />}
      {tab === 'projects' && <Projects codes={codes} projects={projects} myRole={profiles[userId]?.role ?? 'user'} people={Object.values(profiles)} reload={load} openTasks={(id) => { setProjectId(id); setTab('tasks'); }} />}
      {tab === 'tasks' && <Tasks codes={codes} projects={projects} tasks={tasks} myRole={profiles[userId]?.role ?? 'user'} myId={userId} projectId={projectId} setProjectId={setProjectId} reload={load} />}
      {tab === 'activity' && <ActivityList rows={activity} profiles={profiles} me={userId} codes={codes} />}
      {tab === 'account' && <Account email={email} role={profiles[userId]?.role ?? 'user'} people={Object.values(profiles)} me={userId} reload={load} />}
      <Notices items={notices} dismiss={(k) => setNotices((n) => n.filter((x) => x.key !== k))} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.wine },
  pad: { flex: 1, padding: 16, gap: 10 },
  h1: { fontSize: 24, fontWeight: '800', flex: 1, color: C.wine },
  bar: { gap: 6, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: C.wine, borderBottomWidth: 4, borderBottomColor: C.gold },
  tabRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tabBtn: { paddingHorizontal: 6, borderRadius: 999 },
  tabBtnOn: { backgroundColor: C.gold },
  tab: { color: C.white, fontSize: 13, paddingVertical: 6, fontWeight: '600' },
  tabOn: { color: C.wine, fontWeight: '800' },
  input: { backgroundColor: C.white, borderWidth: 1, borderColor: C.field, borderRadius: 8, padding: 10, color: C.ink },
  note: { padding: 12, color: C.muted },
});
