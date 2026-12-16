import { useEffect, useState } from 'react';
import { supabase } from './supabase';

export type CodeRow = { code_type: string; code: string; caption: string; sort: number };
export type Codes = { rows: CodeRow[]; filters: Record<string, string[]> };

/** Loads the code tables (captions) and the task-filter groupings from the database. */
export function useCodes(): Codes | null {
  const [codes, setCodes] = useState<Codes | null>(null);
  useEffect(() => {
    (async () => {
      const [c, f] = await Promise.all([
        supabase.from('codes').select('code_type,code,caption,sort').order('sort'),
        supabase.from('task_filter_statuses').select('filter_code,status'),
      ]);
      const filters: Record<string, string[]> = {};
      for (const r of (f.data ?? []) as { filter_code: string; status: string }[])
        (filters[r.filter_code] ??= []).push(r.status);
      setCodes({ rows: (c.data ?? []) as CodeRow[], filters });
    })();
  }, []);
  return codes;
}

export const options = (codes: Codes, type: string) => codes.rows.filter((r) => r.code_type === type);
export const caption = (codes: Codes, type: string, code: string) =>
  codes.rows.find((r) => r.code_type === type && r.code === code)?.caption ?? code;

/** Hover text for a QUIT code, e.g. "Scheduled · Standard · Goal Related · Standard Effort". */
export function explain(codes: Codes, code: string): string {
  const [q, u, i, e] = code.split('');
  return [
    caption(codes, 'PMS.PriorityQuadrant', q), caption(codes, 'PMS.PriorityUrgency', u),
    caption(codes, 'PMS.PriorityImportance', i), caption(codes, 'PMS.PriorityTime', e),
  ].join(' · ');
}
