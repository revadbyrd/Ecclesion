import { useState } from 'react';
import { Button, FlatList, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { options, type Codes } from './codes';
import { TaskEditor } from './Editor';
import { Choice, QuitForm, defaultQuit, quitColumns, quitError, s, type Quit } from './QuitForm';
import { st } from './Projects';
import { ScopeChoice, inScope, sharedLabel, type Scope } from './share';
import { supabase } from './supabase';
import { CodeBadge, dateError, dueText, fmtDate, usToIso } from './format';
import { C } from './theme';
import type { ProjectRow, Role, TaskRow } from './types';

type Props = {
  codes: Codes; projects: ProjectRow[]; tasks: TaskRow[];
  projectId: string; setProjectId: (id: string) => void; myRole: Role; myId: string; reload: () => Promise<void>;
};

export function Tasks({ codes, projects, tasks, projectId, setProjectId, myRole, myId, reload }: Props) {
  const [ownerId, setOwnerId] = useState(''); // admins may choose who owns a new task ('' = me)
  const [title, setTitle] = useState('');
  const [quit, setQuit] = useState<Quit>(defaultQuit);
  const [est, setEst] = useState('');
  const [status, setStatus] = useState('2IQ');
  const [filter, setFilter] = useState('INC');
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<TaskRow | null>(null);
  const [scope, setScope] = useState<Scope>('all');
  const [adding, setAdding] = useState(false);

  const statuses = options(codes, 'PMS.TaskStatus');
  const shown = tasks.filter((t) => (projectId === 'all' || t.project_id === projectId) && (codes.filters[filter] ?? []).includes(t.status) && inScope(t, scope));
  // New tasks can go into a project you own or one assigned to you (those tasks are private to you).
  const selected = projects.find((p) => p.id === projectId);
  const openProjects = projects.filter((p) => !p.is_done && p.role !== 'viewer');
  const target = projectId === 'all' ? (openProjects.find((p) => p.role === 'owner') ?? openProjects[0])?.id ?? '' : selected && !selected.is_done && selected.role !== 'viewer' ? projectId : '';
  const targetProject = projects.find((p) => p.id === target);
  // An admin may pick who owns the new task: themselves, the project's owner, or its assignee.
  const ownerOptions = myRole === 'admin' && targetProject
    ? [targetProject.user_id, targetProject.assignee_id].filter((id): id is string => !!id && id !== myId)
    : [];
  const ownerLabel = (id: string) => (id === targetProject?.user_id ? targetProject.owner_name : targetProject?.assignee_name) ?? 'someone';
  const chosenOwner = ownerOptions.includes(ownerId) ? ownerId : '';

  async function add() {
    if (!title.trim()) return;
    if (!target) return setError(selected?.is_done ? 'That project is closed. Pick an open project.' : 'Add a project first. Every task belongs to a project.');
    const problem = quitError(quit) || dateError(est);
    if (problem) return setError(problem);
    const { error } = await supabase.from('tasks').insert({
      project_id: target, title: title.trim(), ...quitColumns(quit), est_completion_date: est.trim() ? usToIso(est) : null, status, ...(chosenOwner ? { user_id: chosenOwner } : {}),
    });
    if (error) return setError(error.message);
    setError(''); setTitle(''); setQuit(defaultQuit); setEst(''); setAdding(false);
    await reload();
  }

  async function changeStatus(id: string, next: string) {
    const { error } = await supabase.from('tasks').update({ status: next }).eq('id', id);
    setError(error?.message ?? ''); setOpen(null);
    await reload();
  }

  return (
    <>
    <FlatList
      contentContainerStyle={st.pad}
      data={shown}
      keyExtractor={(t) => t.id}
      ListHeaderComponent={
        <View style={{ gap: 10 }}>
          <Choice label="Project" value={projectId} onChange={setProjectId}
            items={[{ v: 'all', t: 'All projects' }, ...projects.map((p) => ({ v: p.id, t: `${p.code} ${p.name}` }))]} />
          <ScopeChoice value={scope} onChange={setScope} others={tasks.some((t) => t.role === 'viewer' || t.role === 'manager')} />
          <Choice label="Show" value={filter} onChange={setFilter}
            items={options(codes, 'PMS.TaskFilter').map((o) => ({ v: o.code, t: o.caption }))} />
          <Button title={adding ? 'Close' : '+ New task'} color={C.wine} onPress={() => setAdding(!adding)} />
          {adding && (
          <View style={[st.card, { gap: 10 }]}>
          <TextInput style={s.input} autoFocus placeholder={target ? 'New task…' : selected ? 'That project is closed' : 'Add a project first'} value={title} onChangeText={setTitle} />
          <QuitForm codes={codes} value={quit} onChange={setQuit} />
          <View>
        <Text style={s.label}>Estimated completion</Text>
        <TextInput style={s.input} placeholder="MM-DD-YYYY" value={est} onChangeText={setEst} autoCapitalize="none" keyboardType="numbers-and-punctuation" />
      </View>
          <Choice label="Status" value={status} onChange={setStatus} items={statuses.map((o) => ({ v: o.code, t: `${o.caption} (${o.code})` }))} />
          {targetProject && (
            <Text>New tasks go into {targetProject.name}.{targetProject.role === 'assignee' ? ` This project is assigned to you by ${targetProject.owner_name ?? 'someone'}; tasks you add here are private to you.` : ''}</Text>
          )}
          {ownerOptions.length > 0 && (
            <Choice label="Owner" value={chosenOwner} onChange={setOwnerId}
              items={[{ v: '', t: 'Me' }, ...ownerOptions.map((id) => ({ v: id, t: ownerLabel(id) }))]} />
          )}
          <Button title="Add task" color={C.wine} onPress={add} disabled={!target} />
          </View>
          )}
          {!!error && <Text style={st.err}>{error}</Text>}
        </View>
      }
      renderItem={({ item: t }) => (
        <View style={[st.card, t.urgency === 0 && !t.is_done && st.overdue]}>
          <CodeBadge r={t} />
          <Text style={[st.title, t.is_done && st.done]}>{t.title}</Text>
          <Text style={st.meta}>
            {projectId === 'all' ? `${t.project_name} · ` : ''}{t.status_caption} ({t.status}) · {dueText(t).main}{dueText(t).sub ? ` · ${dueText(t).sub}` : ''}
          </Text>
          {!!t.est_completion_date && (
            <Text style={[st.meta, t.est_late && st.late]}>Est. completion {fmtDate(t.est_completion_date)}{t.est_late ? ' ⚠ after due date' : ''}</Text>
          )}
          {!!sharedLabel(t) && <Text style={st.meta}>{sharedLabel(t)}</Text>}
          <View style={s.row}>
            <TouchableOpacity onPress={() => setEditing(t)}><Text style={st.link}>{t.role === 'viewer' ? 'View' : 'Edit'}</Text></TouchableOpacity>
            {t.role !== 'viewer' && <TouchableOpacity onPress={() => setOpen(open === t.id ? null : t.id)}><Text style={st.link}>Change status</Text></TouchableOpacity>}
          </View>
          {open === t.id && (
            <Choice label="Status" value={t.status} onChange={(v) => changeStatus(t.id, v)} items={statuses.map((o) => ({ v: o.code, t: `${o.caption} (${o.code})` }))} />
          )}
        </View>
      )}
      ListEmptyComponent={<Text style={st.note}>No tasks match.</Text>}
    />
    {editing && <TaskEditor codes={codes} projects={projects} task={editing} onClose={() => setEditing(null)} onSaved={async () => { await reload(); setEditing(null); }} />}
    </>
  );
}
