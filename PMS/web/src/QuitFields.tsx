import { caption, options, type Codes } from './codes';
import type { Quadrant } from './types';

export type Quit = { quadrant: Quadrant; importance: number; effort: number; due: string; pinned: boolean; urgency: number };
export const defaultQuit: Quit = { quadrant: 'B', importance: 2, effort: 2, due: '', pinned: false, urgency: 4 };

/** Existing item -> form values. */
export const quitOf = (r: { quadrant: Quadrant; importance: number; effort: number; due_date: string | null; pinned: boolean; manual_urgency: number }): Quit =>
  ({ quadrant: r.quadrant, importance: r.importance, effort: r.effort, due: r.due_date ?? '', pinned: r.pinned, urgency: r.manual_urgency });

/** Form values -> database columns shared by projects and tasks. */
export const quitColumns = (q: Quit) =>
  ({ quadrant: q.quadrant, importance: q.importance, effort: q.effort, due_date: q.due || null, pinned: q.pinned, manual_urgency: q.urgency });

/** SKILL.md: quadrant A and B items need a date unless they are "stop everything". */
export function quitError(q: Quit): string {
  return (q.quadrant === 'A' || q.quadrant === 'B') && !q.due && !q.pinned
    ? 'Quadrant A and B need a due date (or tick "Stop everything").' : '';
}

/** The four QUIT inputs shared by the project and task forms. */
export function QuitFields({ codes, value, onChange, disabled = false }: { codes: Codes; value: Quit; onChange: (q: Quit) => void; disabled?: boolean }) {
  const set = (p: Partial<Quit>) => onChange({ ...value, ...p });
  return (
    <fieldset className="bare" disabled={disabled}>
      <label>Quadrant <select value={value.quadrant} onChange={(e) => set({ quadrant: e.target.value as Quadrant })}>
        {options(codes, 'PMS.PriorityQuadrant').map((o) => <option key={o.code} value={o.code}>{o.caption} ({o.code})</option>)}</select></label>
      <label>Importance <select value={value.importance} onChange={(e) => set({ importance: +e.target.value })}>
        {options(codes, 'PMS.PriorityImportance').map((o) => <option key={o.code} value={o.code}>{o.caption} ({o.code})</option>)}</select></label>
      <label>Effort <select value={value.effort} onChange={(e) => set({ effort: +e.target.value })}>
        {options(codes, 'PMS.PriorityTime').map((o) => <option key={o.code} value={o.code}>{o.caption} ({o.code})</option>)}</select></label>
      <label>Due <input type="date" value={value.due} onChange={(e) => set({ due: e.target.value })} /></label>
      {!value.due && !value.pinned && (
        <label title="With no due date, urgency is the value you pick here">Urgency <select value={value.urgency} onChange={(e) => set({ urgency: +e.target.value })}>
          {options(codes, 'PMS.PriorityUrgency').filter((o) => o.code !== '0').map((o) => <option key={o.code} value={o.code}>{o.caption} ({o.code})</option>)}</select></label>
      )}
      <label><input type="checkbox" checked={value.pinned} onChange={(e) => set({ pinned: e.target.checked })} /> Stop everything</label>
    </fieldset>
  );
}

export const statusCaption = (codes: Codes, type: string, code: string) => `${caption(codes, type, code)} (${code})`;
