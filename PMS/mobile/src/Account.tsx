import { useState } from 'react';
import { Alert, Button, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { supabase } from './supabase';
import { Choice } from './QuitForm';
import type { Profile, Role } from './types';
import { C } from './theme';

// Account screen: change your own password, or sign out.
// The current password is checked first by signing in again.
const ROLE_TEXT = {
  executive: 'Executive. You can view every project and task, delete any project, and manage roles below. You can change only your own records and ones assigned to you.',
  admin: 'Admin. You can view and change your own records and every record an executive owns, and you choose the owner of what you create. You can delete only what you own.',
  user: 'User. You see your own records and ones assigned to you.',
} as const;

export function Account({ email, role, people, me, reload }: { email: string; role: Role; people: Profile[]; me: string; reload: () => Promise<void> }) {
  const [roleMsg, setRoleMsg] = useState('');
  async function setRole(p: Profile, next: Role) {
    if ((p.role ?? 'user') === next) return;
    const who = p.display_name || p.email;
    Alert.alert('Change role', `Change ${who} to ${next}?`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Change', onPress: async () => {
      const { error } = await supabase.rpc('set_user_role', { p_user: p.id, p_role: next });
      setRoleMsg(error ? error.message : `${who} is now ${next}. They see it the next time they open the app.`);
      await reload();
    } }]);
  }
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [msg, setMsg] = useState('');
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save() {
    setOk(false);
    if (next.length < 8) return setMsg('The new password needs at least 8 characters.');
    if (next !== again) return setMsg('The two new passwords do not match.');
    if (next === current) return setMsg('The new password must be different from the current one.');
    setBusy(true);
    const check = await supabase.auth.signInWithPassword({ email, password: current });
    if (check.error) { setBusy(false); return setMsg('The current password is not correct.'); }
    const { error } = await supabase.auth.updateUser({ password: next });
    setBusy(false);
    if (error) return setMsg(error.message);
    setCurrent(''); setNext(''); setAgain('');
    setOk(true);
    setMsg('Password changed. Use the new one next time you sign in.');
  }

  return (
    <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
      <Text style={s.h}>Signed in as</Text>
      <Text style={s.val}>{email}</Text>
      <Text style={[s.h, { marginTop: 14 }]}>Your role</Text>
      <Text style={s.val}>{ROLE_TEXT[role]}</Text>
      <Text style={[s.h, { marginTop: 14 }]}>Change my password</Text>
      <TextInput style={s.input} placeholder="Current password" secureTextEntry autoCapitalize="none" value={current} onChangeText={setCurrent} />
      <TextInput style={s.input} placeholder="New password (8+ characters)" secureTextEntry autoCapitalize="none" value={next} onChangeText={setNext} />
      <TextInput style={s.input} placeholder="New password again" secureTextEntry autoCapitalize="none" value={again} onChangeText={setAgain} />
      <Button title={busy ? 'Saving…' : 'Save new password'} color={C.wine} onPress={save} disabled={busy} />
      {!!msg && <Text style={[s.msg, { color: ok ? C.royal : C.alarm }]}>{msg}</Text>}
      {role === 'executive' && (
        <View style={{ marginTop: 14, gap: 8 }}>
          <Text style={s.h}>Manage roles</Text>
          {people.map((p) => (
            <View key={p.id} style={{ gap: 4 }}>
              <Text style={s.val}>{p.display_name || p.email}{p.id === me ? ' (you)' : ''}</Text>
              <Choice label="" value={p.role ?? 'user'} onChange={(v) => setRole(p, v as Role)}
                items={[{ v: 'executive', t: 'Executive' }, { v: 'admin', t: 'Admin' }, { v: 'user', t: 'User' }]} />
            </View>
          ))}
          {!!roleMsg && <Text style={s.msg}>{roleMsg}</Text>}
        </View>
      )}
      <View style={{ marginTop: 24 }}>
        <Button title="Sign out" color={C.royal} onPress={() => supabase.auth.signOut()} />
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  pad: { padding: 16, gap: 10 },
  h: { fontSize: 17, fontWeight: '800', color: C.wine },
  val: { fontSize: 16, color: C.ink },
  input: { backgroundColor: C.white, borderWidth: 1, borderColor: C.field, borderRadius: 8, padding: 10, color: C.ink },
  msg: { fontSize: 15 },
});
