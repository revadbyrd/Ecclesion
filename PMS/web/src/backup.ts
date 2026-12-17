import { supabase } from './supabase';

const TABLES = ['projects', 'tasks', 'holidays', 'time_blocks', 'activity'] as const;

/** Downloads a JSON copy of everything the signed-in person can see. Returns an error message, or '' on success. */
export async function downloadBackup(userId: string): Promise<string> {
  const out: Record<string, unknown> = {};
  for (const t of TABLES) {
    const { data, error } = await supabase.from(t).select('*');
    if (error) return `Could not read ${t}: ${error.message}`;
    out[t] = data;
  }
  const stamp = new Date().toISOString().slice(0, 10);
  const file = {
    app: 'Ecclesion Priorities', format: 1, exported_at: new Date().toISOString(), exported_by: userId,
    note: 'A copy of what this person can see. Contains private work: keep it somewhere safe and do not post it online.',
    ...out,
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = `ecclesion-backup-${stamp}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
  return '';
}
