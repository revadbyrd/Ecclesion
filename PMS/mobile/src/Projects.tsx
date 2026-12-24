import { useState } from 'react';
import { Button, FlatList, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { options, type Codes } from './codes';
import { ProjectEditor } from './Editor';
import { Choice, QuitForm, defaultQuit, quitColumns, quitError, s, type Quit } from './QuitForm';
import { OwnerField, ScopeChoice, inScope, sharedLabel, type Person, type Scope } from './share';
import { supabase } from './supabase';
import { CodeBadge, dueText } from './format';
import { C } from './theme';
import type { ProjectRow, Role } from './types';

type Props = { codes: Codes; projects: ProjectRow[]; myRole: Role; reload: () => Promise<void>; openTasks: (projectId: string) => void };

export function Projects({ codes, projects, myRole, reload, openTasks }: Props) {
  const [owner, setOwner] = useState<Person | null>(null); // admins may choose the owner of a new project
  const [name, setName] = useState('');
  const [quit, setQuit] = useState<Quit>(defaultQuit);
  const [status, setStatus] = useState('INP');
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null); // row whose status chips are showing
  const [editing, setEditing] = useState<ProjectRow | null>(null);
  const [scope, setScope] = useState<Scope>('all');
  const [adding, setAdding] = useState(false);

  const statuses = options(codes, 'PMS.ProjectStatus');

  async function add() {
    if (!name.trim()) return;
    const problem = quitError(quit);
    if (problem) return setError(problem);
    const { error } = await supabase.from('projects').insert({
      name: name.trim(), ...quitColumns(quit), status, ...(myRole === 'admin' && owner ? { user_id: owner.id } : {}),
    });
    if (error) return setError(error.message);
    setError(''); setName(''); setOwner(null); setQuit(defaultQuit); setAdding(false);
    await reload();
  }

  async function changeStatus(id: string, next: string) {
    const { error } = await supabase.from('projects').update({ status: next }).eq('id', id);
    setError(error?.message ?? ''); setOpen(null);
    await reload();
  }

  return (
    <>
    <FlatList
      contentContainerStyle={st.pad}
      data={projects.filter((p) => inScope(p, scope))}
      keyExtractor={(p) => p.id}
      ListHeaderComponent={
        <View style={{ gap: 10 }}>
          <Button title={adding ? 'Close' : '+ New project'} color={C.wine} onPress={() => setAdding(!adding)} />
          {adding && (
            <View style={[st.card, { gap: 10 }]}>
              <TextInput style={s.input} placeholder="New project…" value={name} onChangeText={setName} autoFocus />
              <QuitForm codes={codes} value={quit} onChange={setQuit} />
              <Choice label="Status" value={status} onChange={setStatus} items={statuses.map((o) => ({ v: o.code, t: `${o.caption} (${o.code})` }))} />
              {myRole === 'admin' && <OwnerField value={owner} onChange={setOwner} />}
              <Button title="Add project" color={C.wine} onPress={add} />
            </View>
          )}
          {!!error && <Text style={st.err}>{error}</Text>}
          <ScopeChoice value={scope} onChange={setScope} others={projects.some((p) => p.role === 'viewer' || p.role === 'manager')} />
        </View>
      }
      renderItem={({ item: p }) => (
        <View style={[st.card, p.urgency === 0 && !p.is_done && st.overdue]}>
          <TouchableOpacity onPress={() => openTasks(p.id)}>
            <CodeBadge r={p} />
            <Text style={[st.title, p.is_done && st.done]}>{p.name}</Text>
          </TouchableOpacity>
          <Text style={st.meta}>
            {p.status_caption} ({p.status}) · {dueText(p).main}{dueText(p).sub ? ` · ${dueText(p).sub}` : ''} · {p.open_tasks}/{p.total_tasks} tasks open
          </Text>
          {!!sharedLabel(p) && <Text style={st.meta}>{sharedLabel(p)}</Text>}
          <View style={s.row}>
            <TouchableOpacity onPress={() => setEditing(p)}><Text style={st.link}>{p.role === 'viewer' ? 'View' : 'Edit'}</Text></TouchableOpacity>
            {p.role !== 'viewer' && <TouchableOpacity onPress={() => setOpen(open === p.id ? null : p.id)}><Text style={st.link}>Change status</Text></TouchableOpacity>}
          </View>
          {open === p.id && (
            <Choice label="Status" value={p.status} onChange={(v) => changeStatus(p.id, v)} items={statuses.map((o) => ({ v: o.code, t: `${o.caption} (${o.code})` }))} />
          )}
        </View>
      )}
      ListEmptyComponent={<Text style={st.note}>No projects yet. Add one, then add its tasks.</Text>}
    />
    {editing && <ProjectEditor codes={codes} project={editing} onClose={() => setEditing(null)} onSaved={async () => { await reload(); setEditing(null); }} />}
    </>
  );
}

export const st = StyleSheet.create({
  pad: { padding: 16, gap: 10 },
  card: { backgroundColor: C.white, borderRadius: 10, borderWidth: 1, borderColor: C.rule, padding: 12, marginVertical: 4, gap: 4 },
  overdue: { borderLeftWidth: 4, borderLeftColor: C.alarm },
  code: { fontSize: 18, fontWeight: '700', letterSpacing: 1 },
  title: { fontSize: 16, color: C.ink, fontWeight: '600' },
  meta: { fontSize: 12, color: C.muted },
  link: { color: C.royal, fontSize: 13, fontWeight: '700' },
  done: { color: '#8d7f84', textDecorationLine: 'line-through' },
  err: { color: C.alarm, padding: 8 },
  note: { padding: 12, color: C.muted },
  late: { color: C.wine2, fontWeight: '600' },
});
