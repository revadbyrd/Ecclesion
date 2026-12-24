import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { options, type Codes } from './codes';
import { ProjectEditor, TaskEditor } from './Editor';
import { CodeBadge, dueText } from './format';
import { Choice, s } from './QuitForm';
import { sharedLabel } from './share';
import { supabase } from './supabase';
import { C } from './theme';
import type { ProjectRow, TaskRow } from './types';

type Item = { kind: 'task'; row: TaskRow } | { kind: 'project'; row: ProjectRow };

const SECTIONS = [
  { urgency: 0, title: 'Overdue', hint: 'Past the due date', color: C.alarm },
  { urgency: 1, title: 'Do now', hint: 'Due today, or marked Stop everything', color: C.gold },
  { urgency: 2, title: 'Very urgent', hint: 'Due within 2 business days', color: C.goldHi },
];

/** Everything open that is overdue, due today or very urgent, in one list. */
export const focusItems = (projects: ProjectRow[], tasks: TaskRow[]): Item[] => [
  ...tasks.filter((t) => !t.is_done && t.urgency <= 2 && t.role !== 'viewer' && t.role !== 'manager').map((row): Item => ({ kind: 'task', row })),
  ...projects.filter((p) => !p.is_done && p.urgency <= 2 && p.role !== 'viewer' && p.role !== 'manager').map((row): Item => ({ kind: 'project', row })),
];

type Props = { codes: Codes; projects: ProjectRow[]; tasks: TaskRow[]; reload: () => Promise<void> };

export function Focus({ codes, projects, tasks, reload }: Props) {
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<Item | null>(null);
  const items = focusItems(projects, tasks);

  async function changeStatus(it: Item, next: string) {
    const { error } = await supabase.from(it.kind === 'task' ? 'tasks' : 'projects').update({ status: next }).eq('id', it.row.id);
    setError(error?.message ?? ''); setOpen(null);
    await reload();
  }

  return (
    <>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 6 }}>
        <Text style={f.lead}>What needs you right now, sorted by QUIT code.</Text>
        {!!error && <Text style={f.err}>{error}</Text>}
        {items.length === 0 && <View style={f.card}><Text style={f.title}>Nothing is overdue or urgent.</Text><Text style={f.meta}>Check the Tasks tab for what is coming next.</Text></View>}
        {SECTIONS.map((sec) => {
          const rows = items.filter((i) => i.row.urgency === sec.urgency).sort((a, b) => a.row.code.localeCompare(b.row.code));
          if (!rows.length) return null;
          return (
            <View key={sec.urgency} style={{ gap: 6 }}>
              <Text style={f.h2}>{sec.title.toUpperCase()} <Text style={f.hint}>{rows.length} · {sec.hint}</Text></Text>
              {rows.map((it) => {
                const r = it.row; const due = dueText(r); const key = `${it.kind}-${r.id}`;
                const title = it.kind === 'task' ? (r as TaskRow).title : (r as ProjectRow).name;
                const statuses = options(codes, it.kind === 'task' ? 'PMS.TaskStatus' : 'PMS.ProjectStatus');
                return (
                  <View key={key} style={[f.card, { borderLeftWidth: 4, borderLeftColor: sec.color }]}>
                    <CodeBadge r={r} />
                    <Text style={f.title}>{title}</Text>
                    <Text style={f.meta}>
                      {it.kind === 'task' ? `Task in ${(r as TaskRow).project_name ?? 'project'}` : 'Project'}{sharedLabel(r) ? ` · ${sharedLabel(r)}` : ''}
                    </Text>
                    <Text style={f.meta}>{due.main}{due.sub ? ` · ${due.sub}` : ''} · {r.status_caption} ({r.status})</Text>
                    <View style={s.row}>
                      <TouchableOpacity onPress={() => setEditing(it)}><Text style={f.link}>Edit</Text></TouchableOpacity>
                      <TouchableOpacity onPress={() => setOpen(open === key ? null : key)}><Text style={f.link}>Change status</Text></TouchableOpacity>
                    </View>
                    {open === key && <Choice label="Status" value={r.status} onChange={(v) => changeStatus(it, v)} items={statuses.map((o) => ({ v: o.code, t: `${o.caption} (${o.code})` }))} />}
                  </View>
                );
              })}
            </View>
          );
        })}
      </ScrollView>
      {editing?.kind === 'task' && <TaskEditor codes={codes} projects={projects} task={editing.row} onClose={() => setEditing(null)} onSaved={async () => { await reload(); setEditing(null); }} />}
      {editing?.kind === 'project' && <ProjectEditor codes={codes} project={editing.row} onClose={() => setEditing(null)} onSaved={async () => { await reload(); setEditing(null); }} />}
    </>
  );
}

const f = StyleSheet.create({
  lead: { color: C.muted, fontSize: 14 },
  h2: { fontSize: 20, fontWeight: '800', color: C.wine, marginTop: 10, letterSpacing: 1 },
  hint: { fontSize: 11, fontWeight: '600', color: C.muted, letterSpacing: 0 },
  card: { backgroundColor: C.white, borderRadius: 10, borderWidth: 1, borderColor: C.rule, padding: 12, gap: 4 },
  title: { fontSize: 16, color: C.ink, fontWeight: '600' },
  meta: { fontSize: 12, color: C.muted },
  link: { color: C.royal, fontSize: 13, fontWeight: '700' },
  err: { color: C.alarm, padding: 8 },
});
