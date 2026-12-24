import { useEffect, useRef, useState } from 'react';
import { caption, type Codes } from './codes';
import { supabase } from './supabase';
import { ROLE_LABEL, type ActivityRow, type Profile, type Role } from './types';

// ---------- who an item is shared with ----------
export type Scope = 'all' | 'mine' | 'to_me' | 'by_me' | 'others';
type Shareable = { role: 'owner' | 'assignee' | 'manager' | 'viewer'; assignee_id: string | null; owner_name: string | null; assignee_name: string | null };

export const inScope = (r: Shareable, scope: Scope) =>
  scope === 'all' ||
  (scope === 'mine' && r.role === 'owner' && !r.assignee_id) ||
  (scope === 'to_me' && r.role === 'assignee') ||
  (scope === 'by_me' && r.role === 'owner' && !!r.assignee_id) ||
  (scope === 'others' && (r.role === 'viewer' || r.role === 'manager'));

export const sharedLabel = (r: Shareable) =>
  r.role === 'viewer' ? `owned by ${r.owner_name ?? 'someone'} (view only)`
  : r.role === 'manager' ? `owned by ${r.owner_name ?? 'someone'} (you can edit)`
  : r.role === 'assignee' ? `from ${r.owner_name ?? 'someone'}` : r.assignee_id ? `to ${r.assignee_name ?? 'someone'}` : '';

export function ScopeSelect({ value, onChange, others }: { value: Scope; onChange: (s: Scope) => void; others?: boolean }) {
  return (
    <label>Shared <select value={value} onChange={(e) => onChange(e.target.value as Scope)}>
      <option value="all">Everything</option>
      <option value="mine">Mine only</option>
      <option value="to_me">Assigned to me</option>
      <option value="by_me">Assigned by me</option>
      {others && <option value="others">Others' records</option>}
    </select></label>
  );
}

// ---------- an admin choosing who owns a new project ----------
export function OwnerField({ value, onChange }: { value: Person | null; onChange: (p: Person | null) => void }) {
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState('');
  async function find() {
    if (!email.trim()) return;
    const { data, error } = await supabase.rpc('find_user_by_email', { p_email: email });
    if (error) return setMsg(error.message);
    const row = (data as Profile[] | null)?.[0];
    if (!row) return setMsg('No one with that email has signed in to Ecclesion Priorities yet.');
    onChange({ id: row.id, label: row.display_name || row.email });
    setEmail(''); setMsg('');
  }
  return (
    <div className="assign">
      <div>Owner: <b>{value ? value.label : 'me'}</b>{' '}
        {value && <button type="button" className="ghost" onClick={() => onChange(null)}>Make it mine</button>}</div>
      <div className="assignrow">
        <input type="email" placeholder="Owner's sign-in email" value={email}
          onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); find(); } }} />
        <button type="button" className="ghost" onClick={find}>Find</button>
      </div>
      {value && <p className="note">You will see this project only if its owner is an executive, or you.</p>}
      {msg && <p className="note">{msg}</p>}
    </div>
  );
}

// ---------- choosing an assignee ----------
export type Person = { id: string; label: string };

export function AssignField({ value, onChange }: { value: Person | null; onChange: (p: Person | null) => void }) {
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState('');

  async function find() {
    if (!email.trim()) return;
    const { data, error } = await supabase.rpc('find_user_by_email', { p_email: email });
    if (error) return setMsg(error.message);
    const row = (data as Profile[] | null)?.[0];
    if (!row) return setMsg('No one with that email has signed in to Ecclesion Priorities yet. Ask them to create an account first.');
    onChange({ id: row.id, label: row.display_name || row.email });
    setEmail(''); setMsg('');
  }

  return (
    <div className="assign">
      <div>Assigned to: <b>{value ? value.label : 'nobody'}</b>{' '}
        {value && <button type="button" className="ghost" onClick={() => onChange(null)}>Unassign</button>}</div>
      <div className="assignrow">
        <input type="email" placeholder="Their sign-in email" value={email}
          onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); find(); } }} />
        <button type="button" className="ghost" onClick={find}>Find</button>
      </div>
      {msg && <p className="note">{msg}</p>}
    </div>
  );
}

// ---------- describing a change in words ----------
export const nameOf = (profiles: Record<string, Profile>, id: string | null, me: string) =>
  id === me ? 'You' : id ? (profiles[id]?.display_name || profiles[id]?.email || 'Someone') : 'Someone';

export function describe(a: ActivityRow, profiles: Record<string, Profile>, me: string, codes: Codes): string {
  // the name saved with the event still works after the person's project (and our view of them) is gone
  const who = a.actor_id === me ? 'You' : (a.actor_id && (profiles[a.actor_id]?.display_name || profiles[a.actor_id]?.email)) || a.actor_name || 'Someone';
  if (a.action === 'role_changed') {
    const [from, to] = (a.changes as Record<string, [string, string]>).role ?? ['?', '?'];
    const label = (r: string) => ROLE_LABEL[r as Role] ?? r;
    const person = a.item_id === me ? 'your' : `${a.item_title ?? 'someone'}’s`;
    return `${a.actor_id || a.actor_name ? who : 'An administrator'} changed ${person} role from ${label(from)} to ${label(to)}`;
  }
  const what = `${a.item_kind} “${a.item_title ?? ''}”`;
  if (a.action === 'created') return `${who} created ${what}`;
  if (a.action === 'deleted') {
    const mineLost = Number((a.changes as Record<string, unknown>).assignee_tasks_deleted ?? 0);
    const note = a.item_kind === 'project' && a.assignee_id === me && mineLost > 0
      ? `, including ${mineLost} personal task${mineLost === 1 ? '' : 's'} you added to it` : '';
    return `${who} deleted ${what}${note}`;
  }
  if (a.action === 'declined') return `${who} declined ${what}`;
  const parts: string[] = [];
  const c = a.changes;
  if (c.assignee_id) {
    const [from, to] = c.assignee_id as [string | null, string | null];
    parts.push(to === me ? 'assigned it to you' : from === me && !to ? 'unassigned it from you'
      : to ? `assigned it to ${nameOf(profiles, to, me)}` : 'unassigned it');
  }
  if (c.status) {
    const type = a.item_kind === 'project' ? 'PMS.ProjectStatus' : 'PMS.TaskStatus';
    const code = String(c.status[1]);
    parts.push(`status → ${caption(codes, type, code)} (${code})`);
  }
  if (c.due_date) parts.push(`due date → ${c.due_date[1] ?? 'none'}`);
  if (c.est_completion_date) parts.push(`est. completion → ${c.est_completion_date[1] ?? 'none'}`);
  if (c.notes) parts.push('notes updated');
  if (c.name || c.title) parts.push('renamed');
  if (c.quadrant || c.importance || c.effort || c.pinned || c.manual_urgency) parts.push('priority changed');
  if (c.project_id) parts.push('moved to another project');
  return `${who} changed ${what}${parts.length ? ': ' + parts.join('; ') : ''}`;
}

// ---------- live updates ----------
/** Listens for changes to the user's projects/tasks. onData refreshes lists; onNotice announces another person's change. */
export function useRealtime(me: string, onData: () => void, onNotice: (a: ActivityRow) => void) {
  const data = useRef(onData); const notice = useRef(onNotice);
  data.current = onData; notice.current = onNotice;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(() => data.current(), 300); }; // bursts -> one refresh
    const channel = supabase.channel('pms-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, refresh)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'activity' }, (p) => {
        const a = p.new as ActivityRow;
        if (a.actor_id !== me) notice.current(a);
        refresh();
      })
      .subscribe();
    return () => { clearTimeout(timer); supabase.removeChannel(channel); };
  }, [me]);
}

// ---------- screens ----------
export function Notices({ items, dismiss }: { items: { key: number; text: string }[]; dismiss: (key: number) => void }) {
  if (!items.length) return null;
  return (
    <div className="notices" role="status" aria-live="polite">
      {items.map((n) => (
        <div key={n.key} className="notice">{n.text}<button className="ghost" onClick={() => dismiss(n.key)} aria-label="Dismiss">×</button></div>
      ))}
    </div>
  );
}

export function ActivityTab({ rows, profiles, me, codes }: { rows: ActivityRow[]; profiles: Record<string, Profile>; me: string; codes: Codes }) {
  return (
    <table className="card list">
      <thead><tr><th>When</th><th>What happened</th></tr></thead>
      <tbody>
        {rows.map((a) => (
          <tr key={a.id}><td>{new Date(a.created_at).toLocaleString()}</td><td>{describe(a, profiles, me, codes)}</td></tr>
        ))}
        {rows.length === 0 && <tr><td colSpan={2} className="note">No activity yet. Changes you make, and changes made by people you share work with, appear here.</td></tr>}
      </tbody>
    </table>
  );
}
