import { useCallback, useEffect, useState } from 'react';
import { Button, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import type { Session } from '@supabase/supabase-js';
import { configured, supabase } from './src/supabase';
import { useCodes } from './src/codes';
import { Projects } from './src/Projects';
import { Tasks } from './src/Tasks';
import { byCode, type ProjectRow, type TaskRow } from './src/types';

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
      <StatusBar style="dark" />
      {!configured ? <Text style={styles.note}>Copy .env.example to .env and add your Supabase URL and anon key.</Text>
        : !ready ? <Text style={styles.note}>Loading…</Text>
        : session ? <Main /> : <SignIn />}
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
      <Text style={[styles.h1, { flex: 0, fontSize: 28 }]}>PMS</Text>
      <TextInput style={styles.input} placeholder="Email" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
      <TextInput style={styles.input} placeholder="Password" secureTextEntry value={password} onChangeText={setPassword} />
      <Button title="Sign in" onPress={() => go(false)} />
      <Button title="Create account" onPress={() => go(true)} />
      {!!msg && <Text style={styles.note}>{msg}</Text>}
    </View>
  );
}

function Main() {
  const codes = useCodes();
  const [tab, setTab] = useState<'projects' | 'tasks'>('projects');
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [projectId, setProjectId] = useState('all');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    await supabase.rpc('purge_closed'); // drop items closed 7+ business days ago
    const [p, t] = await Promise.all([supabase.from('projects_ranked').select('*'), supabase.from('tasks_ranked').select('*')]);
    if (p.error || t.error) return setError((p.error ?? t.error)!.message);
    setError('');
    setProjects(byCode(p.data as ProjectRow[]));
    setTasks(byCode(t.data as TaskRow[]));
  }, []);
  useEffect(() => { load(); }, [load]);

  if (!codes) return <Text style={styles.note}>Loading…</Text>;
  return (
    <View style={{ flex: 1 }}>
      <View style={styles.bar}>
        <Text style={styles.h1}>PMS</Text>
        <TouchableOpacity onPress={() => setTab('projects')}><Text style={[styles.tab, tab === 'projects' && styles.tabOn]}>Projects</Text></TouchableOpacity>
        <TouchableOpacity onPress={() => setTab('tasks')}><Text style={[styles.tab, tab === 'tasks' && styles.tabOn]}>Tasks</Text></TouchableOpacity>
        <TouchableOpacity onPress={() => supabase.auth.signOut()}><Text style={styles.tab}>Sign out</Text></TouchableOpacity>
      </View>
      {!!error && <Text style={[styles.note, { color: '#b00020' }]}>{error}</Text>}
      {tab === 'projects'
        ? <Projects codes={codes} projects={projects} reload={load} openTasks={(id) => { setProjectId(id); setTab('tasks'); }} />
        : <Tasks codes={codes} projects={projects} tasks={tasks} projectId={projectId} setProjectId={setProjectId} reload={load} />}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f5f6f8' },
  pad: { flex: 1, padding: 16, gap: 10 },
  h1: { fontSize: 24, fontWeight: '700', flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingTop: 8 },
  tab: { color: '#2a5bd7', fontSize: 15, paddingVertical: 6 },
  tabOn: { fontWeight: '700', textDecorationLine: 'underline' },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#ccd', borderRadius: 6, padding: 10 },
  note: { padding: 12, color: '#556' },
});
