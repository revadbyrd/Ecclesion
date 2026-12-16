import { StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { options, type Codes } from './codes';
import type { Quadrant } from './types';

export type Quit = { quadrant: Quadrant; importance: number; effort: number; due: string; pinned: boolean };
export const defaultQuit: Quit = { quadrant: 'B', importance: 2, effort: 2, due: '', pinned: false };

/** Returns an error message, or '' if the QUIT inputs are acceptable. */
export function quitError(q: Quit): string {
  if (q.due && !/^\d{4}-\d{2}-\d{2}$/.test(q.due)) return 'Dates must look like 2026-12-24.';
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

export function QuitForm({ codes, value, onChange }: { codes: Codes; value: Quit; onChange: (q: Quit) => void }) {
  const set = (p: Partial<Quit>) => onChange({ ...value, ...p });
  const items = (type: string, num: boolean) =>
    options(codes, type).map((o) => ({ v: num ? Number(o.code) : o.code, t: `${o.code} ${o.caption}` }));
  return (
    <View style={{ gap: 10 }}>
      <Choice label="Quadrant" value={value.quadrant} items={items('PMS.PriorityQuadrant', false) as { v: Quadrant; t: string }[]} onChange={(v) => set({ quadrant: v })} />
      <Choice label="Importance" value={value.importance} items={items('PMS.PriorityImportance', true) as { v: number; t: string }[]} onChange={(v) => set({ importance: v })} />
      <Choice label="Effort" value={value.effort} items={items('PMS.PriorityTime', true) as { v: number; t: string }[]} onChange={(v) => set({ effort: v })} />
      <TextInput style={s.input} placeholder="Due date YYYY-MM-DD" value={value.due} onChangeText={(due) => set({ due })} autoCapitalize="none" />
      <View style={s.row}><Text>Stop everything</Text><Switch value={value.pinned} onValueChange={(pinned) => set({ pinned })} /></View>
    </View>
  );
}

export const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  label: { fontSize: 12, color: '#667', marginBottom: 4 },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#ccd', borderRadius: 6, padding: 10 },
  chip: { borderWidth: 1, borderColor: '#ccd', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: '#fff' },
  chipOn: { backgroundColor: '#2a5bd7', borderColor: '#2a5bd7' },
  chipOnText: { color: '#fff' },
});
