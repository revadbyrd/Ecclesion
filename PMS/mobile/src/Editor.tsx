import { useState, type ReactNode } from 'react';
import { Alert, Button, Modal, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { options, type Codes } from './codes';
import { st } from './Projects';
import { CodeBadge, dateError, dueText, isoToUs, usToIso } from './format';
import { Choice, QuitForm, quitColumns, quitError, quitOf, s, type Quit } from './QuitForm';
import { AssignField, type Person } from './share';
import { supabase } from './supabase';
import { isEditor, type ProjectRow, type TaskRow } from './types';

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <Modal animationType="slide" onRequestClose={onClose}>
      <SafeAreaProvider>
        <SafeAreaView style={{ flex: 1, backgroundColor: '#fbf6ec' }}>
          <ScrollView contentContainerStyle={[st.pad, { gap: 12 }]} keyboardShouldPersistTaps="handled">
            <Text style={{ fontSize: 22, fontWeight: '700' }}>{title}</Text>
            {children}
          </ScrollView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

// Read-only view of a record you can see only because of your role (executive or admin).
function ViewOnly({ title, onClose, r, rows, onDelete, busy }: { title: string; onClose: () => void; r: ProjectRow | TaskRow; rows: [string, string | null | undefined][]; onDelete?: () => void; busy?: boolean }) {
  const due = dueText(r);
  return (
    <Sheet title={title} onClose={onClose}>
      <Text>You can see this because of your role. Only <Text style={{ fontWeight: '700' }}>{r.owner_name ?? 'its owner'}</Text> can change it.</Text>
      <CodeBadge r={r} />
      {rows.map(([k, v]) => (
        <View key={k}><Text style={{ fontWeight: '700', color: '#4a0f1e' }}>{k}</Text><Text>{v || '—'}</Text></View>
      ))}
      <View><Text style={{ fontWeight: '700', color: '#4a0f1e' }}>Due</Text><Text>{due.main}{due.sub ? ` · ${due.sub}` : ''}</Text></View>
      <View><Text style={{ fontWeight: '700', color: '#4a0f1e' }}>Owner</Text><Text>{r.owner_name ?? '—'}</Text></View>
      <View><Text style={{ fontWeight: '700', color: '#4a0f1e' }}>Assigned to</Text><Text>{r.assignee_name ?? 'nobody'}</Text></View>
      {onDelete && <Text>As an executive you can delete this project. Its tasks are deleted with it.</Text>}
      {onDelete && <Button title="Delete project" color="#b00020" onPress={onDelete} disabled={busy} />}
      <Button title="Close" color="#16306b" onPress={onClose} />
    </Sheet>
  );
}

const confirm = (title: string, message: string, label: string, destructive: boolean, onYes: () => void) =>
  Alert.alert(title, message, [{ text: 'Cancel', style: 'cancel' }, { text: label, style: destructive ? 'destructive' : 'default', onPress: onYes }]);

const personOf = (id: string | null, name: string | null): Person | null => (id ? { id, label: name ?? 'someone' } : null);

function ManagerNote({ owner }: { owner: string | null }) {
  return <Note><Text>This belongs to <Text style={{ fontWeight: '700' }}>{owner ?? 'an executive'}</Text>. As an admin you can change anything on it except who owns it.</Text></Note>;
}

function Note({ children }: { children: ReactNode }) {
  return <View style={{ backgroundColor: '#f3ecf9', borderRadius: 8, padding: 10, gap: 6 }}>{children}</View>;
}

type Common = { onClose: () => void; onSaved: () => Promise<void> };

export function ProjectEditor({ codes, project: p, onClose, onSaved }: Common & { codes: Codes; project: ProjectRow }) {
  const mine = isEditor(p);
  const [name, setName] = useState(p.name);
  const [notes, setNotes] = useState(p.notes ?? '');
  const [quit, setQuit] = useState<Quit>(quitOf(p));
  const [status, setStatus] = useState(p.status);
  const [assignee, setAssignee] = useState<Person | null>(personOf(p.assignee_id, p.assignee_name));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    if (mine) {
      if (!name.trim()) return setError('A project needs a name.');
      const problem = quitError(quit);
      if (problem) return setError(problem);
    }
    setBusy(true);
    const changes = mine
      ? { name: name.trim(), notes: notes.trim() || null, ...quitColumns(quit), status, assignee_id: assignee?.id ?? null }
      : { notes: notes.trim() || null, status }; // an assignee may change only these
    const { error } = await supabase.from('projects').update(changes).eq('id', p.id);
    setBusy(false);
    if (error) return setError(error.message);
    await onSaved();
  }

  async function remove() {
    const n = p.total_tasks;
    const { data: others } = await supabase.rpc('pms_foreign_task_count', { pid: p.id });
    const f = Number(others ?? 0);
    const extra = f ? ` Also ${f} task${f === 1 ? '' : 's'} added by ${p.role === 'owner' ? (p.assignee_name ?? 'someone else') : 'other people'} will be deleted, and they will be told.` : '';
    confirm('Delete', `Delete project "${p.name}"${n ? ` and its ${n} task${n === 1 ? '' : 's'}` : ''}?${extra} This cannot be undone.`, 'Delete', true, async () => {
      setBusy(true);
      const { error } = await supabase.from('projects').delete().eq('id', p.id);
      setBusy(false);
      if (error) return setError(error.message);
      await onSaved();
    });
  }

  function decline() {
    confirm('Decline', `Decline "${p.name}"? It will leave your list and stay with ${p.owner_name ?? 'its owner'}.`, 'Decline', true, async () => {
      setBusy(true);
      const { error } = await supabase.rpc('decline_assignment', { p_kind: 'project', p_id: p.id });
      setBusy(false);
      if (error) return setError(error.message);
      await onSaved();
    });
  }

  if (p.role === 'viewer')
    return <ViewOnly title="View project" onClose={onClose} r={p} onDelete={p.can_delete ? remove : undefined} busy={busy} rows={[['Project', p.name], ['Status', p.status_caption], ['Notes', p.notes]]} />;
  return (
    <Sheet title="Edit project" onClose={onClose}>
      {p.role === 'manager' && <ManagerNote owner={p.owner_name} />}
      {!mine && (
        <Note>
          <Text>Assigned to you by <Text style={{ fontWeight: '700' }}>{p.owner_name ?? 'someone'}</Text>. You can change the status and notes. Everything else is set by them.</Text>
          <Text>You can also add your own tasks to this project. Only you can see them, and if {p.owner_name ?? 'the owner'} deletes the project they are deleted too.</Text>
          <Button color="#4a0f1e" title="Decline this assignment" onPress={decline} disabled={busy} />
        </Note>
      )}
      <TextInput style={[s.input, !mine && { opacity: 0.55 }]} placeholder="Name" value={name} onChangeText={setName} editable={mine} />
      <TextInput style={[s.input, { minHeight: 70 }]} placeholder="Notes" value={notes} onChangeText={setNotes} multiline />
      <QuitForm codes={codes} value={quit} onChange={setQuit} disabled={!mine} />
      <Choice label="Status" value={status} onChange={setStatus}
        items={options(codes, 'PMS.ProjectStatus').map((o) => ({ v: o.code, t: `${o.caption} (${o.code})` }))} />
      {mine && <AssignField value={assignee} onChange={setAssignee} />}
      {!!error && <Text style={st.err}>{error}</Text>}
      <Button color="#4a0f1e" title="Save" onPress={save} disabled={busy} />
      <Button color="#4a0f1e" title="Cancel" onPress={onClose} />
      {p.can_delete && <View style={{ marginTop: 12 }}><Button title="Delete project" color="#b00020" onPress={remove} disabled={busy} /></View>}
    </Sheet>
  );
}

export function TaskEditor({ codes, projects, task: t, onClose, onSaved }:
  Common & { codes: Codes; projects: ProjectRow[]; task: TaskRow }) {
  const mine = isEditor(t);
  const [title, setTitle] = useState(t.title);
  const [notes, setNotes] = useState(t.notes ?? '');
  const [projectId, setProjectId] = useState(t.project_id);
  const [quit, setQuit] = useState<Quit>(quitOf(t));
  const [est, setEst] = useState(isoToUs(t.est_completion_date));
  const [status, setStatus] = useState(t.status);
  const [assignee, setAssignee] = useState<Person | null>(personOf(t.assignee_id, t.assignee_name));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // A task can sit in any project the user owns or is assigned; one assigned only a task cannot see the project.
  const ownProjects = projects.filter((p) => !p.is_done || p.id === t.project_id);
  const known = ownProjects.some((p) => p.id === t.project_id);
  const inProject = projects.find((p) => p.id === projectId);
  const projectIsMine = !inProject || isEditor(inProject);

  async function save() {
    if (mine) {
      if (!title.trim()) return setError('A task needs a title.');
      const problem = quitError(quit);
      if (problem) return setError(problem);
    }
    if (dateError(est)) return setError(dateError(est));
    setBusy(true);
    const changes = mine
      ? { title: title.trim(), notes: notes.trim() || null, project_id: projectId, ...quitColumns(quit),
          est_completion_date: est.trim() ? usToIso(est) : null, status, assignee_id: assignee?.id ?? null }
      : { notes: notes.trim() || null, est_completion_date: est.trim() ? usToIso(est) : null, status }; // an assignee may change only these
    const { error } = await supabase.from('tasks').update(changes).eq('id', t.id);
    setBusy(false);
    if (error) return setError(error.message);
    await onSaved();
  }

  function remove() {
    confirm('Delete', `Delete task "${t.title}"? This cannot be undone.`, 'Delete', true, async () => {
      setBusy(true);
      const { error } = await supabase.from('tasks').delete().eq('id', t.id);
      setBusy(false);
      if (error) return setError(error.message);
      await onSaved();
    });
  }

  function decline() {
    confirm('Decline', `Decline "${t.title}"? It will leave your list and stay with ${t.owner_name ?? 'its owner'}.`, 'Decline', true, async () => {
      setBusy(true);
      const { error } = await supabase.rpc('decline_assignment', { p_kind: 'task', p_id: t.id });
      setBusy(false);
      if (error) return setError(error.message);
      await onSaved();
    });
  }

  if (t.role === 'viewer')
    return <ViewOnly title="View task" onClose={onClose} r={t}
      rows={[['Task', t.title], ['Project', t.project_name], ['Status', t.status_caption], ['Estimated completion', t.est_completion_date], ['Notes', t.notes]]} />;
  return (
    <Sheet title="Edit task" onClose={onClose}>
      {t.role === 'manager' && <ManagerNote owner={t.owner_name} />}
      {!mine && (
        <Note>
          {t.assignee_id ? (
            <>
              <Text>Assigned to you by <Text style={{ fontWeight: '700' }}>{t.owner_name ?? 'someone'}</Text>. You can change the status, notes and estimated completion date. Everything else is set by them.</Text>
              <Button color="#4a0f1e" title="Decline this assignment" onPress={decline} disabled={busy} />
            </>
          ) : (
            <Text>This task is part of a project <Text style={{ fontWeight: '700' }}>{t.owner_name ?? 'someone'}</Text> assigned to you. You can change the status, notes and estimated completion date.</Text>
          )}
        </Note>
      )}
      <TextInput style={[s.input, !mine && { opacity: 0.55 }]} placeholder="Title" value={title} onChangeText={setTitle} editable={mine} />
      <TextInput style={[s.input, { minHeight: 70 }]} placeholder="Notes" value={notes} onChangeText={setNotes} multiline />
      <View pointerEvents={mine ? 'auto' : 'none'} style={{ opacity: mine ? 1 : 0.55 }}>
        <Choice label="Project" value={projectId} onChange={setProjectId}
          items={[...(known ? [] : [{ v: t.project_id, t: t.project_name ?? 'Shared project' }]), ...ownProjects.map((p) => ({ v: p.id, t: `${p.code} ${p.name}` }))]} />
      </View>
      <QuitForm codes={codes} value={quit} onChange={setQuit} disabled={!mine} />
      <View>
        <Text style={s.label}>Estimated completion</Text>
        <TextInput style={s.input} placeholder="MM-DD-YYYY" value={est} onChangeText={setEst} autoCapitalize="none" keyboardType="numbers-and-punctuation" />
      </View>
      <Choice label="Status" value={status} onChange={setStatus}
        items={options(codes, 'PMS.TaskStatus').map((o) => ({ v: o.code, t: `${o.caption} (${o.code})` }))} />
      {mine && projectIsMine && <AssignField value={assignee} onChange={setAssignee} />}
      {mine && !projectIsMine && inProject && (
        <Note>
          <Text>This project belongs to {inProject.owner_name ?? 'someone'}, so this task is private to you unless you give it to them.</Text>
          <Text>Given to: {assignee ? assignee.label : 'nobody (private)'}</Text>
          {assignee
            ? <Button color="#4a0f1e" title="Keep private" onPress={() => setAssignee(null)} />
            : <Button color="#4a0f1e" title={`Give to ${inProject.owner_name ?? 'the owner'}`} onPress={() => setAssignee({ id: inProject.user_id, label: inProject.owner_name ?? 'owner' })} />}
        </Note>
      )}
      {!!error && <Text style={st.err}>{error}</Text>}
      <Button color="#4a0f1e" title="Save" onPress={save} disabled={busy} />
      <Button color="#4a0f1e" title="Cancel" onPress={onClose} />
      {t.can_delete && <View style={{ marginTop: 12 }}><Button title="Delete task" color="#b00020" onPress={remove} disabled={busy} /></View>}
    </Sheet>
  );
}
