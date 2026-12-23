import { useState } from 'react';
import { supabase } from './supabase';

// Change your own password. We first check the current password by signing in
// again (so someone at an unlocked screen can't quietly change it), then set the new one.
export function ChangePassword({ email }: { email: string }) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [msg, setMsg] = useState('');
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setOk(false);
    if (next.length < 8) return setMsg('The new password needs at least 8 characters.');
    if (next !== again) return setMsg('The two new passwords do not match.');
    if (next === current) return setMsg('The new password must be different from the current one.');
    setBusy(true);
    const check = await supabase.auth.signInWithPassword({ email, password: current });
    if (check.error) {
      setBusy(false);
      return setMsg('The current password is not correct.');
    }
    const { error } = await supabase.auth.updateUser({ password: next });
    setBusy(false);
    if (error) return setMsg(error.message);
    setCurrent(''); setNext(''); setAgain('');
    setOk(true);
    setMsg('Password changed. Use the new one next time you sign in.');
  }

  if (!open)
    return (
      <p><b>Account:</b> <button type="button" className="ghost" onClick={() => setOpen(true)}>Change my password</button></p>
    );
  return (
    <form onSubmit={save} className="pwform">
      <p><b>Change my password</b> ({email})</p>
      <input type="password" placeholder="Current password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
      <input type="password" placeholder="New password (8+ characters)" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required />
      <input type="password" placeholder="New password again" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} required />
      <div>
        <button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save new password'}</button>{' '}
        <button type="button" className="ghost" onClick={() => { setOpen(false); setMsg(''); setOk(false); }}>Close</button>
      </div>
      {msg && <p className={`note${ok ? '' : ' err'}`} role="status">{msg}</p>}
    </form>
  );
}
