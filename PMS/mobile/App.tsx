import { useCallback, useEffect, useState } from 'react';
import {
  Button, FlatList, SafeAreaView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import type { Session } from '@supabase/supabase-js';
import { configured, supabase } from './src/supabase';

type Task = { id: string; title: string; quadrant: 1 | 2 | 3 | 4 };
const QUADRANTS = ['', 'Do now', 'Schedule', 'Delegate', 'Eliminate'];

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

function Tasks() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [title, setTitle] = useState('');
  const [urgent, setUrgent] = useState(false);
  const [important, setImportant] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('tasks').select('id,title,quadrant')
      .in('status', ['todo', 'doing']).order('quadrant').order('due_at', { nullsFirst: false });
    if (error) setError(error.message); else setTasks(data as Task[]);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function add() {
    if (!title.trim()) return;
    const { error } = await supabase.from('tasks').insert({ title: title.trim(), urgent, important });
    if (error) return setError(error.message);
    setTitle(''); load();
  }

  async function done(id: string) {
    const { error } = await supabase.from('tasks').update({ status: 'done' }).eq('id', id);
    if (error) setError(error.message);
    load();
  }

  return (
    <View style={styles.pad}>
      <Text style={styles.h1}>PMS</Text>
      <TextInput style={styles.input} placeholder="New task…" value={title} onChangeText={setTitle} onSubmitEditing={add} />
      <View style={styles.row}><Text>Urgent</Text><Switch value={urgent} onValueChange={setUrgent} />
        <Text>Important</Text><Switch value={important} onValueChange={setImportant} />
        <Button title="Add" onPress={add} /></View>
      {!!error && <Text style={[styles.note, { color: '#b00020' }]}>{error}</Text>}
      <FlatList
        data={tasks}
        keyExtractor={(t) => t.id}
        renderItem={({ item }) => (
          <TouchableOpacity style={styles.task} onPress={() => done(item.id)}>
            <Text style={styles.tag}>{QUADRANTS[item.quadrant]}</Text>
            <Text style={styles.title}>{item.title}</Text>
          </TouchableOpacity>
        )}
        ListEmptyComponent={<Text style={styles.note}>Nothing to do. Tap a task to complete it.</Text>}
      />
      <Button title="Sign out" onPress={() => supabase.auth.signOut()} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f5f6f8' },
  pad: { flex: 1, padding: 16, gap: 10 },
  h1: { fontSize: 28, fontWeight: '700' },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#ccd', borderRadius: 6, padding: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  task: { backgroundColor: '#fff', borderRadius: 8, padding: 12, marginVertical: 4 },
  tag: { fontSize: 11, color: '#667', textTransform: 'uppercase' },
  title: { fontSize: 16 },
  note: { padding: 12, color: '#556' },
});
