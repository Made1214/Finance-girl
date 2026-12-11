/// <reference types="jest" />
/** AuthService sobre Supabase con un cliente falso (DAT-05, DAT-07). */
import { AuthFailure, isValidEmail, isValidOtp, isValidPassword } from '../auth';
import { RemoteError } from '../errors';
import {
  SupabaseAuthService,
  authErrorCode,
  type AppleSignInPort,
  type AuthClientLike,
} from '../supabase-auth';

const USER = { id: 'u-1', email: 'ana@example.com', app_metadata: { provider: 'email' } };

function setup(overrides: Partial<AuthClientLike> = {}, apple?: Partial<AppleSignInPort>) {
  const calls: { method: string; arg: unknown }[] = [];
  let session: { user: typeof USER } | null = null;
  let listener: ((event: string, s: { user: typeof USER } | null) => void) | null = null;
  const unsubscribe = jest.fn();
  const auth: AuthClientLike = {
    async signInWithOtp(arg) {
      calls.push({ method: 'signInWithOtp', arg });
      return { error: null };
    },
    async verifyOtp(arg) {
      calls.push({ method: 'verifyOtp', arg });
      session = { user: USER };
      return { data: { user: USER }, error: null };
    },
    async signInWithPassword(arg) {
      calls.push({ method: 'signInWithPassword', arg });
      session = { user: USER };
      return { data: { user: USER }, error: null };
    },
    async signInWithIdToken(arg) {
      calls.push({ method: 'signInWithIdToken', arg });
      return { data: { user: { ...USER, app_metadata: { provider: 'apple' } } }, error: null };
    },
    async updateUser(arg) {
      calls.push({ method: 'updateUser', arg });
      return { error: null };
    },
    async signOut(arg) {
      calls.push({ method: 'signOut', arg });
      session = null;
      return { error: null };
    },
    async getSession() {
      return { data: { session } };
    },
    onAuthStateChange(cb) {
      listener = cb;
      return { data: { subscription: { unsubscribe } } };
    },
    ...overrides,
  };
  const deleteMyAccount = jest.fn(async () => undefined);
  const appleSignIn = jest.fn(async (_hashed: string) => ({
    identityToken: 'apple-id-token',
    givenName: 'Ana' as string | null,
    familyName: 'Pérez' as string | null,
  }));
  const service = new SupabaseAuthService({
    auth,
    deleteMyAccount,
    apple: { isAvailable: async () => true, signIn: appleSignIn, ...apple },
    nonce: { create: async () => ({ raw: 'raw-nonce', hashed: 'hashed-nonce' }) },
    defer: (fn) => fn(),
  });
  return {
    service,
    calls,
    deleteMyAccount,
    appleSignIn,
    unsubscribe,
    emit: (s: { user: typeof USER } | null) => listener?.('SIGNED_IN', s),
    signIn: () => {
      session = { user: USER };
    },
  };
}

describe('código por correo (CA-DAT-05-2, CA-DAT-05-3)', () => {
  it('envía el código al correo normalizado y crea la cuenta si no existe', async () => {
    const { service, calls } = setup();
    await service.sendEmailCode('  Ana@Example.com ');
    expect(calls).toEqual([
      {
        method: 'signInWithOtp',
        arg: { email: 'ana@example.com', options: { shouldCreateUser: true } },
      },
    ]);
  });

  it('verifica el código de 6 dígitos y deja la sesión iniciada', async () => {
    const { service, calls } = setup();
    expect(await service.currentUser()).toBeNull();
    const user = await service.verifyEmailCode('ana@example.com', '123 456');
    expect(user).toEqual({ id: 'u-1', email: 'ana@example.com', provider: 'email' });
    expect(calls[0]).toEqual({
      method: 'verifyOtp',
      arg: { email: 'ana@example.com', token: '123456', type: 'email' },
    });
    expect(await service.currentUser()).toEqual(user);
  });

  it('valida antes de llamar al servidor', async () => {
    const { service, calls } = setup();
    await expect(service.sendEmailCode('ana@')).rejects.toMatchObject({ code: 'invalid_email' });
    await expect(service.verifyEmailCode('ana@example.com', '12345')).rejects.toMatchObject({
      code: 'invalid_code',
    });
    expect(calls).toEqual([]);
    expect(isValidEmail('a@b.co')).toBe(true);
    expect(isValidOtp('000000')).toBe(true);
  });

  it('código incorrecto o caducado → invalid_code, sin sesión', async () => {
    const { service } = setup({
      verifyOtp: async () => ({
        data: { user: null },
        error: { message: 'Token has expired or is invalid', code: 'otp_expired', status: 403 },
      }),
    });
    await expect(service.verifyEmailCode('ana@example.com', '000000')).rejects.toMatchObject({
      code: 'invalid_code',
    });
    expect(await service.currentUser()).toBeNull();
  });

  it.each([
    [{ message: 'x', code: 'over_email_send_rate_limit', status: 429 }, 'rate_limited'],
    [{ message: 'Network request failed', name: 'AuthRetryableFetchError', status: 0 }, 'network'],
    [{ message: 'bad', code: 'email_address_invalid', status: 400 }, 'invalid_email'],
    [{ message: 'no session', name: 'AuthSessionMissingError' }, 'not_signed_in'],
    [{ message: '?', code: 'unexpected_failure', status: 500 }, 'unknown'],
  ])('traduce %p a %s', (error, code) => {
    expect(authErrorCode(error)).toBe(code);
  });
});

describe('contraseña (D-22)', () => {
  it('inicia sesión con el correo normalizado y la contraseña tal cual', async () => {
    const { service, calls } = setup();
    const user = await service.signInWithPassword(' Ana@Example.com', ' clave con espacios ');
    expect(user).toEqual({ id: 'u-1', email: 'ana@example.com', provider: 'email' });
    expect(calls).toEqual([
      {
        method: 'signInWithPassword',
        arg: { email: 'ana@example.com', password: ' clave con espacios ' },
      },
    ]);
  });

  it('valida antes de llamar al servidor, sin revelar si la cuenta existe', async () => {
    const { service, calls } = setup();
    await expect(service.signInWithPassword('ana@', '12345678')).rejects.toMatchObject({
      code: 'invalid_email',
    });
    await expect(service.signInWithPassword('ana@example.com', 'corta')).rejects.toMatchObject({
      code: 'invalid_credentials',
    });
    expect(calls).toEqual([]);
    expect(isValidPassword('1234567')).toBe(false);
    expect(isValidPassword('12345678')).toBe(true);
    expect(isValidPassword('x'.repeat(72))).toBe(true);
    expect(isValidPassword('x'.repeat(73))).toBe(false);
  });

  it.each([
    [{ message: 'Invalid login credentials', code: 'invalid_credentials', status: 400 }],
    [{ message: 'Email not confirmed', code: 'email_not_confirmed', status: 400 }],
  ])(
    'contraseña incorrecta, cuenta inexistente o sin confirmar → invalid_credentials',
    async (error) => {
      const { service } = setup({
        signInWithPassword: async () => ({ data: { user: null }, error }),
      });
      await expect(
        service.signInWithPassword('ana@example.com', 'incorrecta'),
      ).rejects.toMatchObject({
        code: 'invalid_credentials',
      });
      expect(await service.currentUser()).toBeNull();
    },
  );

  it('demasiados intentos → rate_limited', async () => {
    const { service } = setup({
      signInWithPassword: async () => ({
        data: { user: null },
        error: { message: 'x', code: 'over_request_rate_limit', status: 429 },
      }),
    });
    await expect(service.signInWithPassword('ana@example.com', '12345678')).rejects.toMatchObject({
      code: 'rate_limited',
    });
  });

  it('crea o cambia la contraseña con sesión iniciada (CA-DAT-05-8)', async () => {
    const { service, calls, signIn } = setup();
    await expect(service.setPassword('una clave nueva')).rejects.toMatchObject({
      code: 'not_signed_in',
    });
    signIn();
    await expect(service.setPassword('corta')).rejects.toMatchObject({ code: 'weak_password' });
    await service.setPassword('una clave nueva');
    expect(calls).toEqual([{ method: 'updateUser', arg: { password: 'una clave nueva' } }]);
  });

  it.each([
    ['weak_password', 'weak_password'],
    ['same_password', 'same_password'],
  ])('el servidor rechaza la contraseña (%s)', async (serverCode, code) => {
    const { service, signIn } = setup({
      updateUser: async () => ({ error: { message: 'x', code: serverCode, status: 422 } }),
    });
    signIn();
    await expect(service.setPassword('una clave nueva')).rejects.toMatchObject({ code });
  });
});

describe('Sign in with Apple', () => {
  it('pasa el nonce cifrado a Apple y el original a Supabase; guarda el nombre', async () => {
    const { service, calls, appleSignIn } = setup();
    const user = await service.signInWithApple();
    expect(user.provider).toBe('apple');
    expect(appleSignIn).toHaveBeenCalledWith('hashed-nonce');
    expect(calls[0]).toEqual({
      method: 'signInWithIdToken',
      arg: { provider: 'apple', token: 'apple-id-token', nonce: 'raw-nonce' },
    });
    expect(calls[1]).toEqual({
      method: 'updateUser',
      arg: { data: { full_name: 'Ana Pérez', given_name: 'Ana', family_name: 'Pérez' } },
    });
  });

  it('sin nombre (inicios posteriores) no actualiza metadatos', async () => {
    const { service, calls } = setup(
      {},
      {
        signIn: async () => ({ identityToken: 't', givenName: null, familyName: null }),
      },
    );
    await service.signInWithApple();
    expect(calls.map((c) => c.method)).toEqual(['signInWithIdToken']);
  });

  it('no disponible fuera de iOS; cancelar se propaga como cancelled', async () => {
    const off = setup({}, { isAvailable: async () => false });
    await expect(off.service.signInWithApple()).rejects.toMatchObject({ code: 'not_available' });
    expect(await off.service.isAppleAvailable()).toBe(false);
    const cancel = setup(
      {},
      {
        signIn: async () => {
          throw new AuthFailure('cancelled');
        },
      },
    );
    await expect(cancel.service.signInWithApple()).rejects.toMatchObject({ code: 'cancelled' });
    expect(cancel.calls).toEqual([]);
  });

  it('sin token de identidad → unknown', async () => {
    const { service } = setup(
      {},
      { signIn: async () => ({ identityToken: null, givenName: null, familyName: null }) },
    );
    await expect(service.signInWithApple()).rejects.toMatchObject({ code: 'unknown' });
  });
});

describe('Google, cierre de sesión, eliminación y eventos', () => {
  it('Google aún no está configurado', async () => {
    const { service } = setup();
    expect(await service.isGoogleAvailable()).toBe(false);
    await expect(service.signInWithGoogle()).rejects.toMatchObject({ code: 'not_configured' });
  });

  it('cerrar sesión es local a este dispositivo', async () => {
    const { service, calls, signIn } = setup();
    signIn();
    await service.signOut();
    expect(calls).toEqual([{ method: 'signOut', arg: { scope: 'local' } }]);
    expect(await service.currentUser()).toBeNull();
  });

  it('eliminar la cuenta llama a delete_my_account y olvida la sesión (CA-DAT-07-3)', async () => {
    const { service, calls, deleteMyAccount, signIn } = setup();
    await expect(service.deleteAccount()).rejects.toMatchObject({ code: 'not_signed_in' });
    signIn();
    await service.deleteAccount();
    expect(deleteMyAccount).toHaveBeenCalledTimes(1);
    expect(calls).toEqual([{ method: 'signOut', arg: { scope: 'local' } }]);
  });

  it('eliminar sin conexión → network, la sesión sigue', async () => {
    const { service, deleteMyAccount, signIn } = setup();
    signIn();
    deleteMyAccount.mockRejectedValueOnce(new RemoteError('network', 'offline'));
    await expect(service.deleteAccount()).rejects.toMatchObject({ code: 'network' });
    expect(await service.currentUser()).not.toBeNull();
  });

  it('onAuthStateChange entrega el usuario y permite darse de baja', () => {
    const { service, emit, unsubscribe } = setup();
    const seen: (string | null)[] = [];
    const off = service.onAuthStateChange((u) => seen.push(u?.id ?? null));
    emit({ user: USER });
    emit(null);
    off();
    expect(seen).toEqual(['u-1', null]);
    expect(unsubscribe).toHaveBeenCalled();
  });
});
