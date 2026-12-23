import { useState } from 'react';
import { Button, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { supabase } from './supabase';
import { C } from './theme';

// Account screen: change your own password, or sign out.
// The current password is checked first by signing in again.
export function Account({ email }: { email: string }) {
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
      <Text style={[s.h, { marginTop: 14 }]}>Change my password</Text>
      <TextInput style={s.input} placeholder="Current password" secureTextEntry autoCapitalize="none" value={current} onChangeText={setCurrent} />
      <TextInput style={s.input} placeholder="New password (8+ characters)" secureTextEntry autoCapitalize="none" value={next} onChangeText={setNext} />
      <TextInput style={s.input} placeholder="New password again" secureTextEntry autoCapitalize="none" value={again} onChangeText={setAgain} />
      <Button title={busy ? 'Saving…' : 'Save new password'} color={C.wine} onPress={save} disabled={busy} />
      {!!msg && <Text style={[s.msg, { color: ok ? C.royal : C.alarm }]}>{msg}</Text>}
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
