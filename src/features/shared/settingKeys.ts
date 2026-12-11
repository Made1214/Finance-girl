/**
 * Claves de SettingsRepository que usan las pantallas. src/fixtures repite estas cadenas (no
 * puede importar features); una prueba verifica que coinciden.
 */
export const SETTING_KEYS = {
  onboardingCompleted: 'onboarding_completed',
  defaultCurrency: 'default_currency',
  lastAccountId: 'last_account_id',
  /** '1' tras el onboarding: el panel muestra una vez la invitación TX-18 (CA-DAT-04-1). */
  accountInvitePending: 'account_invite_pending',
  /** Fecha civil en que se descartó TX-18 (no reaparece hasta 30 días después, CA-DAT-05-6). */
  accountInviteDismissedAt: 'account_invite_dismissed_at',
} as const;
