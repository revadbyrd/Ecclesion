import { caption, options, type Codes } from './codes';
import type { Quadrant } from './types';

export type Quit = { quadrant: Quadrant; importance: number; effort: number; due: string; pinned: boolean };
export const defaultQuit: Quit = { quadrant: 'B', importance: 2, effort: 2, due: '', pinned: false };

/** SKILL.md: quadrant A and B items need a date unless they are "stop everything". */
export function quitError(q: Quit): string {
  return (q.quadrant === 'A' || q.quadrant === 'B') && !q.due && !q.pinned
    ? 'Quadrant A and B need a due date (or tick "Stop everything").' : '';
}

/** The four QUIT inputs shared by the project and task forms. */
export function QuitFields({ codes, value, onChange }: { codes: Codes; value: Quit; onChange: (q: Quit) => void }) {
  const set = (p: Partial<Quit>) => onChange({ ...value, ...p });
  return (
    <>
      <label>Quadrant <select value={value.quadrant} onChange={(e) => set({ quadrant: e.target.value as Quadrant })}>
        {options(codes, 'PMS.PriorityQuadrant').map((o) => <option key={o.code} value={o.code}>{o.code} {o.caption}</option>)}</select></label>
      <label>Importance <select value={value.importance} onChange={(e) => set({ importance: +e.target.value })}>
        {options(codes, 'PMS.PriorityImportance').map((o) => <option key={o.code} value={o.code}>{o.code} {o.caption}</option>)}</select></label>
      <label>Effort <select value={value.effort} onChange={(e) => set({ effort: +e.target.value })}>
        {options(codes, 'PMS.PriorityTime').map((o) => <option key={o.code} value={o.code}>{o.code} {o.caption}</option>)}</select></label>
      <label>Due <input type="date" value={value.due} onChange={(e) => set({ due: e.target.value })} /></label>
      <label><input type="checkbox" checked={value.pinned} onChange={(e) => set({ pinned: e.target.checked })} /> Stop everything</label>
    </>
  );
}

export const statusCaption = (codes: Codes, type: string, code: string) => `${code} ${caption(codes, type, code)}`;
