import { useState } from 'react';
import { Button, FlatList, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { options, type Codes } from './codes';
import { Choice, QuitForm, defaultQuit, quitError, s, type Quit } from './QuitForm';
import { supabase } from './supabase';
import type { ProjectRow } from './types';

type Props = { codes: Codes; projects: ProjectRow[]; reload: () => Promise<void>; openTasks: (projectId: string) => void };

export function Projects({ codes, projects, reload, openTasks }: Props) {
  const [name, setName] = useState('');
  const [quit, setQuit] = useState<Quit>(defaultQuit);
  const [status, setStatus] = useState('INP');
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null); // row whose status chips are showing

  const statuses = options(codes, 'PMS.ProjectStatus');

  async function add() {
    if (!name.trim()) return;
    const problem = quitError(quit);
    if (problem) return setError(problem);
    const { error } = await supabase.from('projects').insert({
      name: name.trim(), quadrant: quit.quadrant, importance: quit.importance, effort: quit.effort,
      pinned: quit.pinned, due_date: quit.due || null, status,
    });
    if (error) return setError(error.message);
    setError(''); setName(''); setQuit(defaultQuit);
    await reload();
  }

  async function changeStatus(id: string, next: string) {
    const { error } = await supabase.from('projects').update({ status: next }).eq('id', id);
    setError(error?.message ?? ''); setOpen(null);
    await reload();
  }

  return (
    <FlatList
      contentContainerStyle={st.pad}
      data={projects}
      keyExtractor={(p) => p.id}
      ListHeaderComponent={
        <View style={{ gap: 10 }}>
          <TextInput style={s.input} placeholder="New project…" value={name} onChangeText={setName} />
          <QuitForm codes={codes} value={quit} onChange={setQuit} />
          <Choice label="Status" value={status} onChange={setStatus} items={statuses.map((o) => ({ v: o.code, t: `${o.code} ${o.caption}` }))} />
          <Button title="Add project" onPress={add} />
          {!!error && <Text style={st.err}>{error}</Text>}
        </View>
      }
      renderItem={({ item: p }) => (
        <View style={[st.card, p.urgency === 0 && !p.is_done && st.overdue]}>
          <TouchableOpacity onPress={() => openTasks(p.id)}>
            <Text style={[st.code, p.is_done && st.done]}>{p.code}</Text>
            <Text style={[st.title, p.is_done && st.done]}>{p.name}</Text>
          </TouchableOpacity>
          <Text style={st.meta}>
            {p.status} {p.status_caption} · {p.is_done ? `closed ${p.closed_on}` : p.pinned ? 'now' : p.due_date ?? 'no due date'}
            {p.business_days_left != null ? ` · ${p.business_days_left} biz days` : ''} · {p.open_tasks}/{p.total_tasks} tasks open
          </Text>
          <TouchableOpacity onPress={() => setOpen(open === p.id ? null : p.id)}><Text style={st.link}>Change status</Text></TouchableOpacity>
          {open === p.id && (
            <Choice label="Status" value={p.status} onChange={(v) => changeStatus(p.id, v)} items={statuses.map((o) => ({ v: o.code, t: `${o.code} ${o.caption}` }))} />
          )}
        </View>
      )}
      ListEmptyComponent={<Text style={st.note}>No projects yet. Add one, then add its tasks.</Text>}
    />
  );
}

export const st = StyleSheet.create({
  pad: { padding: 16, gap: 10 },
  card: { backgroundColor: '#fff', borderRadius: 8, padding: 12, marginVertical: 4, gap: 4 },
  overdue: { borderLeftWidth: 4, borderLeftColor: '#b00020' },
  code: { fontSize: 18, fontWeight: '700', letterSpacing: 1 },
  title: { fontSize: 16 },
  meta: { fontSize: 11, color: '#667' },
  link: { color: '#2a5bd7', fontSize: 12 },
  done: { color: '#99a', textDecorationLine: 'line-through' },
  err: { color: '#b00020', padding: 8 },
  note: { padding: 12, color: '#556' },
  late: { color: '#b45f00', fontWeight: '600' },
});
