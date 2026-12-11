/**
 * Ajustes → Cuenta (DAT-05..DAT-07, D-21) contra AuthService/SyncService inyectados.
 * Sin sesión: correo + código de 6 dígitos, Apple (solo iOS) y Google, con TX-19.
 * Con sesión: correo, estado de sincronización ("Sincronizado" sin pendientes), "Sincronizar
 * ahora", cerrar sesión con opciones (CA-DAT-07-1, TX-20) y eliminar cuenta escribiendo ELIMINAR.
 */
import { useState, useSyncExternalStore } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import type { AuthErrorCode, AuthResult } from '@/features/account/services';
import { useDeps } from '@/features/shared/deps';
import { TX } from '@/features/shared/labels';
import { SETTING_KEYS } from '@/features/shared/settingKeys';
import { useWrite } from '@/features/shared/write';
import { TestIds } from '@/testing/testIds';
import {
  AppText,
  Banner,
  Button,
  Card,
  ConfirmDialog,
  Screen,
  Section,
  spacing,
  TextField,
} from '@/ui';
import { syncStatusText } from './syncText';

const ids = TestIds.settings;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function authErrorMessage(code: AuthErrorCode): string {
  switch (code) {
    case 'INVALID_EMAIL':
      return 'Revisa el correo: no parece válido.';
    case 'INVALID_CODE':
      return 'El código no es correcto. Revísalo e inténtalo de nuevo.';
    case 'CODE_EXPIRED':
      return 'El código caducó. Pide uno nuevo.';
    case 'RATE_LIMITED':
      return 'Demasiados intentos. Espera un momento y vuelve a intentarlo.';
    case 'CANCELLED':
      return 'Se canceló el inicio de sesión.';
    case 'NETWORK':
      return 'Sin conexión. Inténtalo cuando tengas internet; mientras, la app funciona igual.';
    case 'UNAVAILABLE':
      return 'Esta opción no está disponible en este dispositivo.';
    case 'UNKNOWN':
      return 'Algo salió mal. Inténtalo de nuevo.';
  }
}

export function AccountSettingsScreen(props: {
  /** Viene de "Ya tengo cuenta": al iniciar sesión se completa el onboarding y se va al panel. */
  readonly fromOnboarding?: boolean;
  readonly onSignedInFromOnboarding?: () => void;
}) {
  const { auth } = useDeps();
  const session = useSyncExternalStore(
    (l) => auth.subscribe(l),
    () => auth.getSession(),
  );
  // Tras eliminar la cuenta la sesión se cierra: la pregunta por los datos locales vive aquí.
  const [askLocalData, setAskLocalData] = useState(false);
  return (
    <>
      {session === null ? (
        <SignIn
          fromOnboarding={props.fromOnboarding === true}
          onDone={props.onSignedInFromOnboarding}
        />
      ) : (
        <SignedIn email={session.email} onAccountDeleted={() => setAskLocalData(true)} />
      )}
      <AfterDeleteDialog visible={askLocalData} onClose={() => setAskLocalData(false)} />
    </>
  );
}

function AfterDeleteDialog(props: { visible: boolean; onClose: () => void }) {
  const { maintenance } = useDeps();
  const write = useWrite();
  return (
    <ConfirmDialog
      visible={props.visible}
      title="Cuenta eliminada"
      message="Tu cuenta y sus datos se borraron del servidor. ¿Qué hacemos con los datos de este teléfono?"
      onDismiss={props.onClose}
      actions={[
        { label: 'Conservarlos en este teléfono', onPress: props.onClose },
        {
          label: 'Borrarlos también',
          variant: 'danger',
          onPress: () => {
            props.onClose();
            void maintenance.wipeAllLocalData().then(() => write(['all'], async () => undefined));
          },
        },
      ]}
    />
  );
}

function SignIn(props: { fromOnboarding: boolean; onDone?: () => void }) {
  const { auth, sync, repositories } = useDeps();
  const write = useWrite();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const afterSignIn = async (r: AuthResult): Promise<void> => {
    if (!r.ok) {
      setError(authErrorMessage(r.error));
      return;
    }
    setError(null);
    // Primera descarga (DAT-06). Si falla, la sesión sigue y se reintenta sola.
    await sync.syncNow().catch(() => undefined);
    if (props.fromOnboarding) {
      const accounts = await repositories.accounts.list({ includeArchived: true });
      await write(['all'], async (repos) => {
        await repos.settings.set(SETTING_KEYS.onboardingCompleted, '1');
        const current = await repos.settings.get(SETTING_KEYS.defaultCurrency);
        const first = accounts.find((a) => a.deletedAt === null);
        if (current === null && first !== undefined) {
          await repos.settings.set(SETTING_KEYS.defaultCurrency, first.currency);
        }
      });
      props.onDone?.();
    }
  };

  const guarded = (work: () => Promise<void>) => async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
    } catch {
      setError(authErrorMessage('UNKNOWN'));
    } finally {
      setBusy(false);
    }
  };

  const sendCode = guarded(async () => {
    const value = email.trim();
    if (!EMAIL_RE.test(value)) {
      setError(authErrorMessage('INVALID_EMAIL'));
      return;
    }
    const r = await auth.sendEmailCode(value);
    if (!r.ok) {
      setError(authErrorMessage(r.error));
      return;
    }
    setError(null);
    setCodeSent(true);
  });
  const verify = guarded(async () =>
    afterSignIn(await auth.verifyEmailCode(email.trim(), code.trim())),
  );

  return (
    <Screen testID="settings-account-signin">
      <AppText variant="heading" accessibilityRole="header">
        {props.fromOnboarding
          ? 'Inicia sesión para recuperar tus datos'
          : 'Crea tu cuenta o inicia sesión'}
      </AppText>
      <AppText>{TX.TX19}</AppText>
      <Section title="Continuar con correo">
        <TextField
          label="Correo"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          editable={!codeSent}
          testID={ids.signIn.email}
        />
        {!codeSent ? (
          <Button
            label="Enviar código"
            onPress={() => void sendCode()}
            disabled={busy}
            testID={ids.signIn.sendCode}
          />
        ) : (
          <>
            <AppText tone="muted">{`Te enviamos un código de 6 dígitos a ${email.trim()}.`}</AppText>
            <TextField
              label="Código de 6 dígitos"
              value={code}
              onChangeText={setCode}
              keyboardType="number-pad"
              maxLength={6}
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              testID={ids.signIn.code}
            />
            <Button
              label="Verificar"
              onPress={() => void verify()}
              disabled={busy}
              testID={ids.signIn.verify}
            />
            <Button
              label="Usar otro correo"
              variant="ghost"
              onPress={() => {
                setCodeSent(false);
                setCode('');
              }}
            />
          </>
        )}
      </Section>
      {error !== null ? <Banner tone="error" message={error} /> : null}
      <Section title="Otras opciones">
        {Platform.OS === 'ios' ? (
          <Button
            label="Continuar con Apple"
            variant="secondary"
            onPress={() => void guarded(async () => afterSignIn(await auth.signInWithApple()))()}
            testID={ids.signIn.apple}
          />
        ) : null}
        <Button
          label="Continuar con Google"
          variant="secondary"
          onPress={() => void guarded(async () => afterSignIn(await auth.signInWithGoogle()))()}
          testID={ids.signIn.google}
        />
      </Section>
      <AppText tone="muted">{TX.TX11_LOCAL}</AppText>
    </Screen>
  );
}

type Dialog = 'signOut' | 'pending' | 'deleteAccount' | null;

function SignedIn(props: { email: string | null; onAccountDeleted: () => void }) {
  const { auth, sync, clock, maintenance } = useDeps();
  const write = useWrite();
  const status = useSyncExternalStore(
    (l) => sync.subscribe(l),
    () => sync.getStatus(),
  );
  const [dialog, setDialog] = useState<Dialog>(null);
  const [confirmText, setConfirmText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const guarded = (work: () => Promise<void>) => async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch {
      setError(authErrorMessage('UNKNOWN'));
    } finally {
      setBusy(false);
    }
  };
  const syncNow = guarded(async () => {
    const s = await sync.syncNow();
    if (s.phase === 'offline') setError(authErrorMessage('NETWORK'));
  });
  const signOut = (wipe: boolean) =>
    guarded(async () => {
      setDialog(null);
      await auth.signOut();
      if (wipe) {
        await maintenance.wipeAllLocalData();
        await write(['all'], async () => undefined);
      }
    });
  const syncAndSignOut = guarded(async () => {
    const s = await sync.syncNow();
    if (s.pendingChanges > 0) {
      setError('No se pudieron subir todos los cambios. Revisa tu conexión e inténtalo de nuevo.');
      setDialog(null);
      return;
    }
    setDialog('signOut');
  });
  const deleteAccount = guarded(async () => {
    const r = await auth.deleteAccount();
    if (!r.ok) {
      setError(authErrorMessage(r.error));
      setDialog(null);
      return;
    }
    setConfirmText('');
    setDialog(null);
    props.onAccountDeleted();
  });

  const statusText = syncStatusText(status, clock.now());
  return (
    <Screen testID="settings-account-signed-in">
      <Card accessibilityLabel={`Sesión iniciada como ${props.email ?? 'usuario'}. ${statusText}`}>
        <AppText variant="caption" tone="muted">
          Sesión iniciada
        </AppText>
        <AppText variant="bodyStrong">{props.email ?? 'Cuenta sin correo visible'}</AppText>
        <AppText testID={ids.syncStatus} accessibilityLiveRegion="polite">
          {statusText}
        </AppText>
        {status.conflicts > 0 ? (
          <AppText tone="warning">{`Revisar conflictos (${status.conflicts})`}</AppText>
        ) : null}
      </Card>
      <AppText tone="muted">{TX.TX11_SIGNED_IN}</AppText>
      {error !== null ? <Banner tone="error" message={error} /> : null}
      <View style={styles.actions}>
        <Button
          label={status.phase === 'syncing' ? 'Sincronizando…' : 'Sincronizar ahora'}
          variant="secondary"
          onPress={() => void syncNow()}
          disabled={busy || status.phase === 'syncing'}
          testID={ids.syncNow}
        />
        <Button
          label="Cerrar sesión"
          variant="secondary"
          onPress={() => setDialog(status.pendingChanges > 0 ? 'pending' : 'signOut')}
          testID={ids.signOut}
        />
        <Button
          label="Eliminar cuenta"
          variant="danger"
          onPress={() => setDialog('deleteAccount')}
          testID={ids.deleteAccount}
        />
      </View>

      <ConfirmDialog
        visible={dialog === 'signOut'}
        title="Cerrar sesión"
        message="Tus datos siguen guardados en tu cuenta. ¿Qué hacemos con los de este teléfono?"
        onDismiss={() => setDialog(null)}
        actions={[
          { label: 'Conservar los datos en este teléfono', onPress: () => void signOut(false)() },
          {
            label: 'Borrar los datos de este teléfono',
            variant: 'danger',
            onPress: () => void signOut(true)(),
          },
          { label: 'Cancelar', variant: 'ghost', onPress: () => setDialog(null) },
        ]}
      />
      <ConfirmDialog
        visible={dialog === 'pending'}
        title="Cambios sin subir"
        message={`Tienes ${status.pendingChanges} cambios sin subir. Si cierras sesión ahora, solo quedarán en este teléfono.`}
        onDismiss={() => setDialog(null)}
        actions={[
          { label: 'Sincronizar y cerrar sesión', onPress: () => void syncAndSignOut() },
          { label: 'Cancelar', variant: 'ghost', onPress: () => setDialog(null) },
        ]}
      />
      <ConfirmDialog
        visible={dialog === 'deleteAccount'}
        title="Eliminar cuenta"
        message="Se borrarán tu cuenta y todos sus datos del servidor. No se puede deshacer. Escribe ELIMINAR para confirmar."
        onDismiss={() => {
          setDialog(null);
          setConfirmText('');
        }}
        actions={[
          {
            label: 'Eliminar cuenta',
            variant: 'danger',
            disabled: confirmText !== 'ELIMINAR' || busy,
            onPress: () => void deleteAccount(),
          },
          {
            label: 'Cancelar',
            variant: 'ghost',
            onPress: () => {
              setDialog(null);
              setConfirmText('');
            },
          },
        ]}
      >
        <TextField
          label="Escribe ELIMINAR"
          value={confirmText}
          onChangeText={setConfirmText}
          autoCapitalize="characters"
          autoCorrect={false}
        />
      </ConfirmDialog>
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { gap: spacing.sm },
});
