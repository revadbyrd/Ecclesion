import { useCallback, useEffect, useState } from 'react';
import {
  Button, FlatList, SafeAreaView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import type { Session } from '@supabase/supabase-js';
import { configured, supabase } from './src/supabase';
import { EFFORT, IMPORTANCE, QUADRANTS, todayCentral, type RankedTask } from './src/quit';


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
    <SafeAreaView style={styles.root}>
      <StatusBar style="dark" />
      {!configured ? <Text style={styles.note}>Copy .env.example to .env and add your Supabase URL and anon key.</Text>
        : !ready ? <Text style={styles.note}>Loading…</Text>
        : session ? <Tasks /> : <SignIn />}
    </SafeAreaView>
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
      <Text style={styles.h1}>PMS</Text>
      <TextInput style={styles.input} placeholder="Email" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
      <TextInput style={styles.input} placeholder="Password" secureTextEntry value={password} onChangeText={setPassword} />
      <Button title="Sign in" onPress={() => go(false)} />
      <Button title="Create account" onPress={() => go(true)} />
      {!!msg && <Text style={styles.note}>{msg}</Text>}
    </View>
  );
}

function Choice<T extends string | number>({ label, value, options, onChange }: {
  label: string; value: T; options: { v: T; t: string }[]; onChange: (v: T) => void;
}) {
  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.row}>
        {options.map((o) => (
          <TouchableOpacity key={String(o.v)} style={[styles.chip, o.v === value && styles.chipOn]} onPress={() => onChange(o.v)}>
            <Text style={o.v === value ? styles.chipOnText : undefined}>{o.t}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

function Tasks() {
  const [tasks, setTasks] = useState<RankedTask[]>([]);
  const [title, setTitle] = useState('');
  const [quadrant, setQuadrant] = useState<RankedTask['quadrant']>('B');
  const [importance, setImportance] = useState(2);
  const [effort, setEffort] = useState(2);
  const [due, setDue] = useState('');
  const [pinned, setPinned] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    await supabase.rpc('purge_completed'); // drop tasks completed 7+ business days ago
    const { data, error } = await supabase.from('tasks_ranked')
      .select('id,title,quadrant,urgency,importance,effort,code,due_date,pinned,completed_on,is_done,business_days_left');
    if (error) return setError(error.message);
    setTasks((data as RankedTask[]).sort((a, b) => Number(a.is_done) - Number(b.is_done) || a.code.localeCompare(b.code)));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function add() {
    if (!title.trim()) return;
    if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) return setError('Due date must look like 2026-12-24.');
    if ((quadrant === 'A' || quadrant === 'B') && !due && !pinned)
      return setError('Quadrant A and B tasks need a due date (or turn on Stop everything).');
    setError('');
    const { error } = await supabase.from('tasks').insert({
      title: title.trim(), quadrant, importance, effort, pinned, due_date: due || null,
    });
    if (error) return setError(error.message);
    setTitle(''); setDue(''); setPinned(false); load();
  }

  async function toggle(t: RankedTask) {
    const { error } = await supabase.from('tasks').update({ completed_on: t.is_done ? null : todayCentral() }).eq('id', t.id);
    if (error) setError(error.message);
    load();
  }

  return (
    <FlatList
      contentContainerStyle={styles.pad}
      data={tasks}
      keyExtractor={(t) => t.id}
      ListHeaderComponent={
        <View style={{ gap: 10 }}>
          <Text style={styles.h1}>PMS <Text style={styles.sub}>QUIT Priority</Text></Text>
          <TextInput style={styles.input} placeholder="New task…" value={title} onChangeText={setTitle} />
          <Choice label="Quadrant" value={quadrant} onChange={setQuadrant}
            options={(Object.keys(QUADRANTS) as RankedTask['quadrant'][]).map((k) => ({ v: k, t: `${k} ${QUADRANTS[k]}` }))} />
          <Choice label="Importance" value={importance} onChange={setImportance}
            options={[1, 2, 3, 4].map((n) => ({ v: n, t: `${n} ${IMPORTANCE[n]}` }))} />
          <Choice label="Effort" value={effort} onChange={setEffort}
            options={[1, 2, 3, 4].map((n) => ({ v: n, t: `${n} ${EFFORT[n]}` }))} />
          <TextInput style={styles.input} placeholder="Due date YYYY-MM-DD" value={due} onChangeText={setDue} autoCapitalize="none" />
          <View style={styles.row}><Text>Stop everything</Text><Switch value={pinned} onValueChange={setPinned} /></View>
          <Button title="Add task" onPress={add} />
          {!!error && <Text style={[styles.note, { color: '#b00020' }]}>{error}</Text>}
        </View>
      }
      renderItem={({ item }) => (
        <TouchableOpacity style={[styles.task, item.urgency === 0 && !item.is_done && styles.overdue]} onPress={() => toggle(item)}>
          <Text style={[styles.code, item.is_done && styles.done]}>{item.code}</Text>
          <Text style={[styles.title, item.is_done && styles.done]}>{item.title}</Text>
          <Text style={styles.tag}>
            {item.is_done ? `done ${item.completed_on}` : item.pinned ? 'now' : item.due_date ?? ''}
            {item.business_days_left != null && !item.is_done ? ` · ${item.business_days_left} biz days` : ''}
          </Text>
        </TouchableOpacity>
      )}
      ListEmptyComponent={<Text style={styles.note}>No tasks yet. Tap a task to complete or reopen it.</Text>}
      ListFooterComponent={<Button title="Sign out" onPress={() => supabase.auth.signOut()} />}
    />
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f5f6f8' },
  pad: { flex: 1, padding: 16, gap: 10 },
  h1: { fontSize: 28, fontWeight: '700' },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#ccd', borderRadius: 6, padding: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  task: { backgroundColor: '#fff', borderRadius: 8, padding: 12, marginVertical: 4 },
  tag: { fontSize: 11, color: '#667' },
  sub: { fontSize: 14, fontWeight: '400', color: '#667' },
  label: { fontSize: 12, color: '#667', marginBottom: 4 },
  chip: { borderWidth: 1, borderColor: '#ccd', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: '#fff' },
  chipOn: { backgroundColor: '#2a5bd7', borderColor: '#2a5bd7' },
  chipOnText: { color: '#fff' },
  code: { fontSize: 18, fontWeight: '700', letterSpacing: 1 },
  done: { color: '#99a', textDecorationLine: 'line-through' },
  overdue: { borderLeftWidth: 4, borderLeftColor: '#b00020' },
  title: { fontSize: 16 },
  note: { padding: 12, color: '#556' },
});
