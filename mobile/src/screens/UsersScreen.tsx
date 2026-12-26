import React, { useCallback, useState } from 'react';
import { Alert, FlatList, KeyboardAvoidingView, ListRenderItem, Platform, StyleSheet, Text, View } from 'react-native';
import { getRandomBytes } from 'expo-crypto';
import { ROLES } from '@shared/auth';
import { explain } from '@shared/errors';
import type { Key } from '@shared/i18n';
import { temporaryPassword } from '@shared/password';
import type { Role, UserChanges, UserProfile } from '@shared/types';
import { api } from '../api/client';
import { useAuth } from '../auth';
import { Card, ChipGroup, Collapsible, ErrorText, Field, Group, LoadMore, LoaderHeader, PrimaryButton, SecondaryButton, refreshControl, ui } from '../components/ui';
import { usePages } from '../hooks/usePages';
import { useT } from '../i18n';
import { colors, radius, space } from '../theme';

const idOf = (user: UserProfile) => user.id;
const load = (offset: number) => api.users(offset);

/** What the admin has to pass on; the password cannot be shown again later. */
type Handover = { email: string; password: string };

function NewUser({ onCreated }: { onCreated: (handover: Handover) => void }) {
  const { t } = useT();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<Role>('field_worker');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const add = async () => {
    setError('');
    setBusy(true);
    try {
      const password = temporaryPassword(getRandomBytes);
      const user = await api.createUser({ email: email.trim(), full_name: name.trim(), role, password });
      setEmail('');
      setName('');
      onCreated({ email: user.email, password });
    } catch (e) {
      setError(`${t('userNotAdded')} ${explain(t, e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={ui.list}>
      <Collapsible title={t('userAdd')}>
        <View style={{ gap: space.lg, paddingBottom: space.lg }}>
          <Group>
            <Text style={ui.label}>{t('email')}</Text>
            <Field accessibilityLabel={t('email')} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} editable={!busy} />
          </Group>
          <Group>
            <Text style={ui.label}>{t('fullName')}</Text>
            <Field accessibilityLabel={t('fullName')} value={name} onChangeText={setName} maxLength={200} editable={!busy} />
          </Group>
          <Group>
            <Text style={ui.label}>{t('role')}</Text>
            <View style={ui.rowWrap}><ChipGroup options={ROLES} value={role} onChange={setRole} format={(r) => t(`role_${r}`)} /></View>
          </Group>
          <ErrorText>{error}</ErrorText>
          <PrimaryButton label={t('userAdd')} busy={busy} disabled={busy || !email.trim() || !name.trim()} onPress={() => void add()} />
        </View>
      </Collapsible>
    </Card>
  );
}

const questionFor = (changes: UserChanges): Record<'title' | 'text' | 'yes', Key> =>
  changes.role
    ? { title: 'userRoleTitle', text: 'userRoleText', yes: 'userRoleYes' }
    : changes.password
      ? { title: 'userPasswordTitle', text: 'userPasswordText', yes: 'userSetPassword' }
      : { title: 'userOffTitle', text: 'userOffText', yes: 'userDeactivate' };

function UserCard({ user, isMe, onSaved }: {
  user: UserProfile; isMe: boolean; onSaved: (user: UserProfile, handover?: Handover) => void;
}) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async (changes: UserChanges) => {
    setError('');
    setBusy(true);
    try {
      const saved = await api.updateUser(user.id, changes);
      onSaved(saved, changes.password ? { email: user.email, password: changes.password } : undefined);
    } catch (e) {
      setError(`${t('nothingChanged')} ${explain(t, e)}`);
    } finally {
      setBusy(false);
    }
  };

  /** Nothing is sent before the admin has confirmed it. */
  const ask = (changes: UserChanges) => {
    const { title, text, yes } = questionFor(changes);
    const values = { email: user.email, from: t(`role_${user.role}`), to: t(`role_${changes.role ?? user.role}`) };
    Alert.alert(t(title), t(text, values), [
      { text: t('cancel'), style: 'cancel' },
      { text: t(yes), style: changes.is_active === false ? 'destructive' : 'default', onPress: () => void save(changes) },
    ]);
  };

  return (
    <Card>
      <View style={ui.head}>
        <Text style={ui.label}>{user.full_name} {isMe ? t('userYou') : ''}</Text>
        <Text style={ui.hint}>{user.email}</Text>
        <Text style={ui.hint}>
          {[
            t(`role_${user.role}`),
            !user.is_active && t('userInactive'),
            user.last_login_at ? t('userLastLogin', { day: user.last_login_at.slice(0, 10) }) : t('userNeverLogin'),
          ].filter(Boolean).join(' · ')}
        </Text>
      </View>
      {isMe ? null : (
        <>
          <Collapsible title={t('userRoleYes')}>
            <View style={ui.rowWrap} pointerEvents={busy ? 'none' : 'auto'}>
              <ChipGroup options={ROLES} value={user.role} onChange={(role) => { if (role !== user.role) ask({ role }); }} format={(r) => t(`role_${r}`)} />
            </View>
          </Collapsible>
          <SecondaryButton label={t('userSetPassword')} disabled={busy} onPress={() => ask({ password: temporaryPassword(getRandomBytes) })} />
          {/* Giving access back takes nothing away, so it needs no question. */}
          <SecondaryButton
            destructive={user.is_active}
            label={t(user.is_active ? 'userDeactivate' : 'userActivate')}
            disabled={busy}
            onPress={() => (user.is_active ? ask({ is_active: false }) : void save({ is_active: true }))}
          />
        </>
      )}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

export default function UsersScreen() {
  const { t } = useT();
  const me = useAuth().user?.id;
  const { rows, loaded, loading, error, reload, ...list } = usePages(load, idOf);
  // The server's answers to changes, so that the list does not jump back to its first page.
  const [changed, setChanged] = useState<Record<string, UserProfile>>({});
  const [handover, setHandover] = useState<Handover | null>(null);

  const again = useCallback(() => { setChanged({}); reload(); }, [reload]);
  const saved = useCallback((user: UserProfile, next?: Handover) => {
    setChanged((all) => ({ ...all, [user.id]: user }));
    if (next) setHandover(next);
  }, []);
  const renderItem = useCallback<ListRenderItem<UserProfile>>(
    ({ item }) => <UserCard user={changed[item.id] ?? item} isMe={item.id === me} onSaved={saved} />, [changed, me, saved],
  );
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* Above the list, so that it is in sight wherever the button was. */}
      {handover ? (
        <View style={styles.handover} accessibilityLiveRegion="polite">
          <Text style={ui.text}>{t('userHandover', { email: handover.email })}</Text>
          <Text style={styles.password} selectable>{handover.password}</Text>
          <Text style={ui.hint}>{t('userHandoverHint')}</Text>
          <SecondaryButton label={t('done')} onPress={() => setHandover(null)} />
        </View>
      ) : null}
      <FlatList
        style={ui.screen}
        contentContainerStyle={ui.container}
        data={rows}
        extraData={changed}
        keyExtractor={idOf}
        renderItem={renderItem}
        keyboardShouldPersistTaps="handled"
        refreshControl={refreshControl(list.refreshing, () => { setChanged({}); list.refresh(); })}
        ListFooterComponent={list.hasMore ? <LoadMore error={list.moreError} busy={list.loadingMore} onPress={list.loadMore} /> : undefined}
        ListHeaderComponent={
          <View style={{ gap: space.lg }}>
            <LoaderHeader title={t('users')} loading={loading} empty={!loaded} error={error} onReload={again} />
            <Text style={ui.hint}>{t('usersDesc')}</Text>
            <NewUser onCreated={(next) => { setHandover(next); again(); }} />
          </View>
        }
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  handover: { padding: space.lg, gap: space.sm, backgroundColor: colors.card, borderBottomWidth: 2, borderBottomColor: colors.primary },
  password: { fontSize: 20, lineHeight: 28, fontWeight: '700', letterSpacing: 1, color: colors.foreground, backgroundColor: colors.muted, borderRadius: radius.field, padding: space.md, overflow: 'hidden' },
});
