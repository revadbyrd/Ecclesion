import { useState, type ReactNode } from 'react';
import { Alert, Button, Modal, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { options, type Codes } from './codes';
import { st } from './Projects';
import { Choice, QuitForm, quitColumns, quitError, quitOf, s, type Quit } from './QuitForm';
import { supabase } from './supabase';
import type { ProjectRow, TaskRow } from './types';

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <Modal animationType="slide" onRequestClose={onClose}>
      <SafeAreaProvider>
        <SafeAreaView style={{ flex: 1, backgroundColor: '#f5f6f8' }}>
          <ScrollView contentContainerStyle={[st.pad, { gap: 12 }]} keyboardShouldPersistTaps="handled">
            <Text style={{ fontSize: 22, fontWeight: '700' }}>{title}</Text>
            {children}
          </ScrollView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

const confirm = (message: string, onYes: () => void) =>
  Alert.alert('Delete', message, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: onYes }]);

type Common = { onClose: () => void; onSaved: () => Promise<void> };

export function ProjectEditor({ codes, project: p, onClose, onSaved }: Common & { codes: Codes; project: ProjectRow }) {
  const [name, setName] = useState(p.name);
  const [notes, setNotes] = useState(p.notes ?? '');
  const [quit, setQuit] = useState<Quit>(quitOf(p));
  const [status, setStatus] = useState(p.status);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!name.trim()) return setError('A project needs a name.');
    const problem = quitError(quit);
    if (problem) return setError(problem);
    setBusy(true);
    const { error } = await supabase.from('projects')
      .update({ name: name.trim(), notes: notes.trim() || null, ...quitColumns(quit), status }).eq('id', p.id);
    setBusy(false);
    if (error) return setError(error.message);
    await onSaved();
  }

  function remove() {
    const n = p.total_tasks;
    confirm(`Delete project "${p.name}"${n ? ` and its ${n} task${n === 1 ? '' : 's'}` : ''}? This cannot be undone.`, async () => {
      setBusy(true);
      const { error } = await supabase.from('projects').delete().eq('id', p.id);
      setBusy(false);
      if (error) return setError(error.message);
      await onSaved();
    });
  }

  return (
    <Sheet title="Edit project" onClose={onClose}>
      <TextInput style={s.input} placeholder="Name" value={name} onChangeText={setName} />
      <TextInput style={[s.input, { minHeight: 70 }]} placeholder="Notes" value={notes} onChangeText={setNotes} multiline />
      <QuitForm codes={codes} value={quit} onChange={setQuit} />
      <Choice label="Status" value={status} onChange={setStatus}
        items={options(codes, 'PMS.ProjectStatus').map((o) => ({ v: o.code, t: `${o.code} ${o.caption}` }))} />
      {!!error && <Text style={st.err}>{error}</Text>}
      <Button title="Save" onPress={save} disabled={busy} />
      <Button title="Cancel" onPress={onClose} />
      <View style={{ marginTop: 12 }}><Button title="Delete project" color="#b00020" onPress={remove} disabled={busy} /></View>
    </Sheet>
  );
}

export function TaskEditor({ codes, projects, task: t, onClose, onSaved }:
  Common & { codes: Codes; projects: ProjectRow[]; task: TaskRow }) {
  const [title, setTitle] = useState(t.title);
  const [notes, setNotes] = useState(t.notes ?? '');
  const [projectId, setProjectId] = useState(t.project_id);
  const [quit, setQuit] = useState<Quit>(quitOf(t));
  const [est, setEst] = useState(t.est_completion_date ?? '');
  const [status, setStatus] = useState(t.status);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!title.trim()) return setError('A task needs a title.');
    const problem = quitError(quit) || (est && !/^\d{4}-\d{2}-\d{2}$/.test(est) ? 'Dates must look like 2026-12-24.' : '');
    if (problem) return setError(problem);
    setBusy(true);
    const { error } = await supabase.from('tasks').update({
      title: title.trim(), notes: notes.trim() || null, project_id: projectId, ...quitColumns(quit),
      est_completion_date: est || null, status,
    }).eq('id', t.id);
    setBusy(false);
    if (error) return setError(error.message);
    await onSaved();
  }

  function remove() {
    confirm(`Delete task "${t.title}"? This cannot be undone.`, async () => {
      setBusy(true);
      const { error } = await supabase.from('tasks').delete().eq('id', t.id);
      setBusy(false);
      if (error) return setError(error.message);
      await onSaved();
    });
  }

  return (
    <Sheet title="Edit task" onClose={onClose}>
      <TextInput style={s.input} placeholder="Title" value={title} onChangeText={setTitle} />
      <TextInput style={[s.input, { minHeight: 70 }]} placeholder="Notes" value={notes} onChangeText={setNotes} multiline />
      <Choice label="Project" value={projectId} onChange={setProjectId}
        items={projects.map((p) => ({ v: p.id, t: `${p.code} ${p.name}` }))} />
      <QuitForm codes={codes} value={quit} onChange={setQuit} />
      <TextInput style={s.input} placeholder="Estimated completion YYYY-MM-DD" value={est} onChangeText={setEst} autoCapitalize="none" />
      <Choice label="Status" value={status} onChange={setStatus}
        items={options(codes, 'PMS.TaskStatus').map((o) => ({ v: o.code, t: `${o.code} ${o.caption}` }))} />
      {!!error && <Text style={st.err}>{error}</Text>}
      <Button title="Save" onPress={save} disabled={busy} />
      <Button title="Cancel" onPress={onClose} />
      <View style={{ marginTop: 12 }}><Button title="Delete task" color="#b00020" onPress={remove} disabled={busy} /></View>
    </Sheet>
  );
}
