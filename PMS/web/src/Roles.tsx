import { useState } from 'react';
import { supabase } from './supabase';
import { ROLE_LABEL, type Profile, type Role } from './types';

const ROLES: Role[] = ['executive', 'admin', 'user'];

/** Executive-only: change what each person is allowed to see and do. */
export function Roles({ profiles, me, reload }: { profiles: Record<string, Profile>; me: string; reload: () => Promise<void> }) {
  const [msg, setMsg] = useState('');
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState('');
  const people = Object.values(profiles).sort((a, b) => (a.display_name || a.email).localeCompare(b.display_name || b.email));

  async function change(p: Profile, role: Role) {
    if (role === (p.role ?? 'user')) return;
    const who = p.display_name || p.email;
    if (!window.confirm(`Change ${who} from ${ROLE_LABEL[p.role ?? 'user']} to ${ROLE_LABEL[role]}?`)) return reload();
    setBusy(p.id);
    const { error } = await supabase.rpc('set_user_role', { p_user: p.id, p_role: role });
    setBusy('');
    setOk(!error);
    setMsg(error ? error.message : `${who} is now ${ROLE_LABEL[role]}. They see the change the next time they open or reload the app.`);
    await reload();
  }

  return (
    <>
      <p className="lead">Who can see and do what. <b>User</b>: their own and assigned records. <b>Admin</b>: also everything an executive owns, and can change it
        (but cannot delete what they do not own). <b>Executive</b>: sees everything. Everyone deletes only what they own.</p>
      {msg && <p className={`note${ok ? '' : ' err'}`} role="status">{msg}</p>}
      <table className="card list">
        <thead><tr><th>Name</th><th>Email</th><th>Role</th></tr></thead>
        <tbody>
          {people.map((p) => (
            <tr key={p.id}>
              <td data-label="Name">{p.display_name || '—'}{p.id === me ? ' (you)' : ''}</td>
              <td data-label="Email">{p.email}</td>
              <td data-label="Role">
                <select value={p.role ?? 'user'} disabled={busy === p.id} onChange={(e) => change(p, e.target.value as Role)} aria-label={`Role of ${p.display_name || p.email}`}>
                  {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
