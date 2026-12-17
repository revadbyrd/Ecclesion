import { StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { dateError, isoToUs, usToIso } from './format';
import { C } from './theme';
import { options, type Codes } from './codes';
import type { Quadrant } from './types';

export type Quit = { quadrant: Quadrant; importance: number; effort: number; due: string; pinned: boolean; urgency: number };
export const defaultQuit: Quit = { quadrant: 'B', importance: 2, effort: 2, due: '', pinned: false, urgency: 4 };

/** Existing item -> form values. */
export const quitOf = (r: { quadrant: Quadrant; importance: number; effort: number; due_date: string | null; pinned: boolean; manual_urgency: number }): Quit =>
  ({ quadrant: r.quadrant, importance: r.importance, effort: r.effort, due: isoToUs(r.due_date), pinned: r.pinned, urgency: r.manual_urgency });

/** Form values -> database columns shared by projects and tasks. */
export const quitColumns = (q: Quit) =>
  ({ quadrant: q.quadrant, importance: q.importance, effort: q.effort, due_date: q.due.trim() ? usToIso(q.due) : null, pinned: q.pinned, manual_urgency: q.urgency });

/** Returns an error message, or '' if the QUIT inputs are acceptable. */
export function quitError(q: Quit): string {
  const bad = dateError(q.due);
  if (bad) return bad;
  if ((q.quadrant === 'A' || q.quadrant === 'B') && !q.due && !q.pinned)
    return 'Quadrant A and B need a due date (or turn on Stop everything).';
  return '';
}

export function Choice<T extends string | number>({ label, value, items, onChange }: {
  label: string; value: T; items: { v: T; t: string }[]; onChange: (v: T) => void;
}) {
  return (
    <View>
      <Text style={s.label}>{label}</Text>
      <View style={s.row}>
        {items.map((o) => (
          <TouchableOpacity key={String(o.v)} style={[s.chip, o.v === value && s.chipOn]} onPress={() => onChange(o.v)}>
            <Text style={o.v === value ? s.chipOnText : undefined}>{o.t}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

export function QuitForm({ codes, value, onChange, disabled = false }: { codes: Codes; value: Quit; onChange: (q: Quit) => void; disabled?: boolean }) {
  const set = (p: Partial<Quit>) => onChange({ ...value, ...p });
  const items = (type: string, num: boolean) =>
    options(codes, type).map((o) => ({ v: num ? Number(o.code) : o.code, t: `${o.caption} (${o.code})` }));
  return (
    <View pointerEvents={disabled ? 'none' : 'auto'} style={{ gap: 10, opacity: disabled ? 0.55 : 1 }}>
      <Choice label="Quadrant" value={value.quadrant} items={items('PMS.PriorityQuadrant', false) as { v: Quadrant; t: string }[]} onChange={(v) => set({ quadrant: v })} />
      <Choice label="Importance" value={value.importance} items={items('PMS.PriorityImportance', true) as { v: number; t: string }[]} onChange={(v) => set({ importance: v })} />
      <Choice label="Effort" value={value.effort} items={items('PMS.PriorityTime', true) as { v: number; t: string }[]} onChange={(v) => set({ effort: v })} />
      <View>
        <Text style={s.label}>Due date</Text>
        <TextInput style={s.input} placeholder="MM-DD-YYYY" value={value.due} onChangeText={(due) => set({ due })} autoCapitalize="none" keyboardType="numbers-and-punctuation" />
      </View>
      {!value.due && !value.pinned && (
        <Choice label="Urgency (no due date)" value={value.urgency} onChange={(v) => set({ urgency: v })}
          items={options(codes, 'PMS.PriorityUrgency').filter((o) => o.code !== '0').map((o) => ({ v: Number(o.code), t: `${o.caption} (${o.code})` }))} />
      )}
      <View style={s.row}><Text>Stop everything</Text><Switch value={value.pinned} onValueChange={(pinned) => set({ pinned })} /></View>
    </View>
  );
}

export const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  label: { fontSize: 17, fontWeight: '700', color: C.wine, marginBottom: 6 },
  input: { backgroundColor: C.white, borderWidth: 1, borderColor: C.field, borderRadius: 8, padding: 10, color: C.ink },
  chip: { borderWidth: 1, borderColor: C.field, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: C.white },
  chipOn: { backgroundColor: C.wine, borderColor: C.wine },
  chipOnText: { color: '#fff' },
});
