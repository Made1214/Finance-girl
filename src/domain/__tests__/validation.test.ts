/// <reference types="jest" />
/** Validación (§5.6, §6.6, §12.4): cada regla con caso positivo y negativo. */
import {
  archiveAccount,
  canDeleteAccount,
  draftOf,
  refundableRemaining,
  tombstone,
  validateAccount,
  validateMovement,
  validateStore,
  type Account,
  type AccountDraft,
  type Category,
  type Movement,
  type MovementDraft,
  type StoreSnapshot,
} from '../index';
import { codes, d, draft, testUuid, TEST_CURRENCIES, ts, World, XXX, YYY } from './builders';

const DEL = ts('2026-12-31T00:00:00.000Z');
const TODAY = '2026-11-30';

function world() {
  const w = new World();
  const a = w.account('A', { opening: 1000 });
  const b = w.account('B');
  const y = w.account('Y', { currency: YYY });
  const arch = w.account('Archivada', { archivedAt: '2026-11-15T00:00:00.000Z' });
  const comida = w.category('Comida');
  const sueldo = w.category('Sueldo', 'income');
  const viejo: Category = { ...w.category('Viejo'), archivedAt: ts('2026-11-01T00:00:00.000Z') };
  w.categories = w.categories.map((c) => (c.id === viejo.id ? viejo : c));
  const tienda = w.merchant('Tienda');
  const g = w.expense(a, 1000, '2026-11-10', { category: 'Comida', merchant: 'Tienda' });
  const r = w.refund(a, 300, '2026-11-12', { refundOf: g });
  return { w, a, b, y, arch, comida, sueldo, viejo, tienda, g, r };
}

describe('validateMovement: reglas de §5.6', () => {
  const t = world();
  const { w, a, b, y, arch, comida, sueldo, viejo, tienda, g } = t;
  const v = (dr: MovementDraft, editing: Movement | null = null) =>
    codes(validateMovement(dr, w.vctx(TODAY, { editing })));
  const exp = (extra: Partial<MovementDraft> = {}) =>
    draft('expense', 100, a.id, '2026-11-20', { categoryId: comida.id, ...extra });

  it.each<[string, () => MovementDraft, string[]]>([
    ['gasto válido', () => exp(), []],
    ['ingreso sin categoría es válido (D-13)', () => draft('income', 1, a.id, '2026-11-20'), []],
    [
      'ingreso con categoría de ingreso',
      () => draft('income', 1, a.id, '2026-11-20', { categoryId: sueldo.id }),
      [],
    ],
    ['monto 0', () => exp({ amountMinor: 0 }), ['AMOUNT_OUT_OF_RANGE']],
    [
      'monto sobre el máximo',
      () => exp({ amountMinor: 1_000_000_000_000 }),
      ['AMOUNT_OUT_OF_RANGE'],
    ],
    ['monto no entero', () => exp({ amountMinor: 1.5 }), ['AMOUNT_OUT_OF_RANGE']],
    ['fecha inválida', () => exp({ occurredOn: d('2026-02-30') }), ['INVALID_DATE']],
    ['nota de 500 caracteres', () => exp({ note: 'x'.repeat(500) }), []],
    ['nota de 501 caracteres', () => exp({ note: 'x'.repeat(501) }), ['NOTE_TOO_LONG']],
    ['nota vacía', () => exp({ note: '' }), ['NOTE_EMPTY']],
    [
      'cuenta inexistente',
      () => exp({ accountId: testUuid(999_999) as never }),
      ['ACCOUNT_NOT_FOUND'],
    ],
    ['cuenta archivada', () => exp({ accountId: arch.id }), ['ACCOUNT_ARCHIVED']],
    [
      'transferencia válida',
      () => draft('transfer', 5, a.id, '2026-11-20', { counterAccountId: b.id }),
      [],
    ],
    [
      'transferencia sin destino',
      () => draft('transfer', 5, a.id, '2026-11-20'),
      ['COUNTER_ACCOUNT_REQUIRED'],
    ],
    [
      'transferencia a la misma cuenta',
      () => draft('transfer', 5, a.id, '2026-11-20', { counterAccountId: a.id }),
      ['SAME_ACCOUNT'],
    ],
    [
      'transferencia a destino inexistente',
      () =>
        draft('transfer', 5, a.id, '2026-11-20', { counterAccountId: testUuid(999_998) as never }),
      ['ACCOUNT_NOT_FOUND'],
    ],
    [
      'transferencia a destino archivado',
      () => draft('transfer', 5, a.id, '2026-11-20', { counterAccountId: arch.id }),
      ['ACCOUNT_ARCHIVED'],
    ],
    [
      'transferencia entre monedas (EJ-05)',
      () => draft('transfer', 5, a.id, '2026-11-20', { counterAccountId: y.id }),
      ['CURRENCY_MISMATCH'],
    ],
    [
      'transferencia con comercio',
      () =>
        draft('transfer', 5, a.id, '2026-11-20', { counterAccountId: b.id, merchantId: tienda.id }),
      ['MERCHANT_NOT_ALLOWED'],
    ],
    ['gasto con destino', () => exp({ counterAccountId: b.id }), ['COUNTER_ACCOUNT_NOT_ALLOWED']],
    [
      'gasto con categoría de ingreso',
      () => exp({ categoryId: sueldo.id }),
      ['CATEGORY_KIND_MISMATCH'],
    ],
    [
      'ingreso con categoría de gasto',
      () => draft('income', 1, a.id, '2026-11-20', { categoryId: comida.id }),
      ['CATEGORY_KIND_MISMATCH'],
    ],
    ['categoría archivada nueva', () => exp({ categoryId: viejo.id }), ['CATEGORY_ARCHIVED']],
    [
      'categoría inexistente',
      () => exp({ categoryId: testUuid(999_997) as never }),
      ['CATEGORY_NOT_FOUND'],
    ],
    [
      'ingreso con comercio (INV-05)',
      () => draft('income', 1, a.id, '2026-11-20', { merchantId: tienda.id }),
      ['MERCHANT_NOT_ALLOWED'],
    ],
    [
      'comercio inexistente',
      () => exp({ merchantId: testUuid(999_996) as never }),
      ['MERCHANT_NOT_FOUND'],
    ],
    ['refundOfId en un gasto', () => exp({ refundOfId: g.id }), ['REFUND_LINK_NOT_ALLOWED']],
    [
      'reembolso sin enlace requiere categoría (R-02)',
      () => draft('refund', 5, a.id, '2026-11-20'),
      ['CATEGORY_REQUIRED'],
    ],
    [
      'reembolso sin enlace con categoría',
      () => draft('refund', 5, a.id, '2026-11-20', { categoryId: comida.id }),
      [],
    ],
    [
      'reembolso enlazado desde otra cuenta de la misma moneda (R-03)',
      () => draft('refund', 700, b.id, '2026-11-20', { categoryId: comida.id, refundOfId: g.id }),
      [],
    ],
    [
      'reembolso enlazado en otra moneda (R-03)',
      () => draft('refund', 5, y.id, '2026-11-20', { categoryId: comida.id, refundOfId: g.id }),
      ['REFUND_TARGET_INVALID'],
    ],
    [
      'reembolso de algo que no es gasto',
      () => draft('refund', 5, a.id, '2026-11-20', { categoryId: comida.id, refundOfId: t.r.id }),
      ['REFUND_TARGET_INVALID'],
    ],
    [
      'reembolso de un gasto inexistente',
      () =>
        draft('refund', 5, a.id, '2026-11-20', {
          categoryId: comida.id,
          refundOfId: testUuid(999_995) as never,
        }),
      ['REFUND_TARGET_INVALID'],
    ],
    [
      'reembolso anterior al gasto',
      () => draft('refund', 5, a.id, '2026-11-09', { categoryId: comida.id, refundOfId: g.id }),
      ['REFUND_BEFORE_ORIGINAL'],
    ],
    [
      'reembolso que excede lo pendiente (700)',
      () => draft('refund', 701, a.id, '2026-11-20', { categoryId: comida.id, refundOfId: g.id }),
      ['REFUND_EXCEEDS_REMAINING'],
    ],
    [
      'devuelve TODOS los errores',
      () =>
        draft('transfer', 0, a.id, '2026-02-30', {
          counterAccountId: a.id,
          categoryId: comida.id,
          merchantId: tienda.id,
          refundOfId: g.id,
          note: '',
        }),
      [
        'AMOUNT_OUT_OF_RANGE',
        'INVALID_DATE',
        'NOTE_EMPTY',
        'SAME_ACCOUNT',
        'CATEGORY_NOT_ALLOWED',
        'MERCHANT_NOT_ALLOWED',
        'REFUND_LINK_NOT_ALLOWED',
      ],
    ],
  ])('%s', (_l, dr, expected) => {
    expect(v(dr())).toEqual(expected);
  });

  it('avisos: FUTURE_DATE y BEFORE_OPENING_DATE (origen o destino) no bloquean', () => {
    const late = w.account('Tardía', { openingDate: '2026-11-25' });
    const r1 = validateMovement(
      draft('transfer', 5, a.id, '2026-12-01', { counterAccountId: late.id }),
      w.vctx(TODAY),
    );
    expect(r1).toEqual({ ok: true, currency: XXX, warnings: ['FUTURE_DATE'] });
    const r2 = validateMovement(
      draft('transfer', 5, a.id, '2026-11-20', { counterAccountId: late.id }),
      w.vctx(TODAY),
    );
    expect(r2).toEqual({ ok: true, currency: XXX, warnings: ['BEFORE_OPENING_DATE'] });
    const r3 = validateMovement(
      exp({ amountMinor: 0, occurredOn: d('2026-10-01') }),
      w.vctx(TODAY),
    );
    expect(r3.ok).toBe(false);
    expect(r3.warnings).toEqual(['BEFORE_OPENING_DATE']);
  });

  it('una cuenta, categoría o comercio marcados como borrados no existen (D-21)', () => {
    const w2 = world();
    w2.w.replaceAccount(tombstone(w2.b, DEL));
    w2.w.categories = w2.w.categories.map((c) => (c.id === w2.comida.id ? tombstone(c, DEL) : c));
    w2.w.merchants = w2.w.merchants.map((m) => tombstone(m, DEL));
    const dr = draft('expense', 5, w2.b.id, '2026-11-20', {
      categoryId: w2.comida.id,
      merchantId: w2.tienda.id,
    });
    expect(codes(validateMovement(dr, w2.w.vctx(TODAY)))).toEqual([
      'ACCOUNT_NOT_FOUND',
      'CATEGORY_NOT_FOUND',
      'MERCHANT_NOT_FOUND',
    ]);
  });

  it('un reembolso borrado deja de ocupar lo pendiente; un gasto borrado no es enlazable', () => {
    const w2 = world();
    w2.w.replace(tombstone(w2.r, DEL));
    expect(refundableRemaining(w2.g, w2.w.movements)).toBe(1000);
    expect(
      codes(
        validateMovement(
          draft('refund', 1000, w2.a.id, '2026-11-20', {
            categoryId: w2.comida.id,
            refundOfId: w2.g.id,
          }),
          w2.w.vctx(TODAY),
        ),
      ),
    ).toEqual([]);
    w2.w.replace(tombstone(w2.g, DEL));
    expect(
      codes(
        validateMovement(
          draft('refund', 1, w2.a.id, '2026-11-20', {
            categoryId: w2.comida.id,
            refundOfId: w2.g.id,
          }),
          w2.w.vctx(TODAY),
        ),
      ),
    ).toEqual(['REFUND_TARGET_INVALID']);
  });
});

describe('validateMovement: edición (§6.6)', () => {
  const t = world();
  const { w, a, b, y, arch, comida, viejo, g, r } = t;
  const edit = (
    m: Movement,
    change: Partial<MovementDraft>,
    over: { amountReentered?: boolean; confirmUnlinkRefunds?: boolean } = {},
  ) =>
    codes(validateMovement({ ...draftOf(m), ...change }, w.vctx(TODAY, { editing: m, ...over })));

  it('el reembolso en edición se excluye a sí mismo del disponible', () => {
    expect(edit(r, { amountMinor: 1000 })).toEqual([]);
    expect(edit(r, { amountMinor: 1001 })).toEqual(['REFUND_EXCEEDS_REMAINING']);
    expect(edit(r, { refundOfId: r.id })).toEqual(['REFUND_TARGET_INVALID']);
  });

  it('gasto con reembolsos: monto, fecha, tipo y moneda', () => {
    expect(edit(g, { amountMinor: 300 })).toEqual([]);
    expect(edit(g, { amountMinor: 299 })).toEqual(['EXPENSE_BELOW_REFUNDED']);
    expect(edit(g, { occurredOn: d('2026-11-12') })).toEqual([]);
    expect(edit(g, { occurredOn: d('2026-11-13') })).toEqual(['EXPENSE_AFTER_REFUND']);
    expect(edit(g, { type: 'refund' })).toEqual(['EXPENSE_HAS_REFUNDS']);
    expect(edit(g, { type: 'refund' }, { confirmUnlinkRefunds: true })).toEqual([]);
    expect(edit(g, { accountId: y.id }, { amountReentered: true })).toEqual([
      'EXPENSE_HAS_REFUNDS',
    ]);
    expect(
      edit(g, { accountId: y.id }, { amountReentered: true, confirmUnlinkRefunds: true }),
    ).toEqual([]);
    expect(edit(g, { accountId: b.id })).toEqual([]);
  });

  it('cambio de moneda exige recapturar el monto (EJ-20)', () => {
    const plain = w.expense(a, 50, '2026-11-20', { category: 'Comida' });
    expect(edit(plain, { accountId: y.id })).toEqual(['AMOUNT_REQUIRED_ON_CURRENCY_CHANGE']);
    expect(edit(plain, { accountId: y.id }, { amountReentered: true })).toEqual([]);
  });

  it('cuenta y categoría archivadas se permiten si no cambian', () => {
    const inArch = w.expense(arch, 50, '2026-11-10', { category: 'Viejo' });
    expect(edit(inArch, { amountMinor: 60 })).toEqual([]);
    expect(edit(inArch, { categoryId: comida.id })).toEqual([]);
    const other = w.expense(a, 50, '2026-11-10', { category: 'Comida' });
    expect(edit(other, { accountId: arch.id })).toEqual(['ACCOUNT_ARCHIVED']);
    expect(edit(other, { categoryId: viejo.id })).toEqual(['CATEGORY_ARCHIVED']);
    const tr = w.transfer(a, arch, 5, '2026-11-10');
    expect(edit(tr, { amountMinor: 6 })).toEqual([]);
  });
});

describe('cuentas (§6.4, §6.6)', () => {
  const t = world();
  const base = (a: Account): AccountDraft => ({
    name: a.name,
    kind: a.kind,
    currency: a.currency,
    openingBalanceMinor: a.openingBalanceMinor,
    openingDate: a.openingDate,
    institutionId: a.institutionId,
    creditLimitMinor: a.creditLimitMinor,
  });
  const ctx = { movements: t.w.movements, editing: null, table: TEST_CURRENCIES };

  it('archivar: aviso solo si el saldo ≠ 0', () => {
    expect(archiveAccount(t.a, t.w.movements, d(TODAY)).warnings).toEqual(['NONZERO_BALANCE']);
    expect(archiveAccount(t.b, t.w.movements, d(TODAY)).warnings).toEqual([]);
  });

  it('eliminar: solo sin movimientos vivos (INV-10)', () => {
    expect(canDeleteAccount(t.a, t.w.movements)).toEqual({
      ok: false,
      error: 'ACCOUNT_HAS_MOVEMENTS',
    });
    expect(canDeleteAccount(t.b, t.w.movements)).toEqual({ ok: true });
    expect(
      canDeleteAccount(
        t.a,
        t.w.movements.map((m) => tombstone(m, DEL)),
      ),
    ).toEqual({ ok: true });
  });

  it.each<[string, Partial<AccountDraft>, string[]]>([
    ['válida', {}, []],
    ['nombre vacío', { name: '  ' }, ['NAME_EMPTY']],
    ['nombre largo', { name: 'x'.repeat(61) }, ['NAME_TOO_LONG']],
    [
      'moneda no seleccionable (CLF, exponente 4)',
      { currency: 'CLF' as never },
      ['CURRENCY_NOT_SELECTABLE'],
    ],
    [
      'saldo inicial fuera de rango',
      { openingBalanceMinor: 1_000_000_000_000 },
      ['OPENING_BALANCE_OUT_OF_RANGE'],
    ],
    ['fecha inválida', { openingDate: d('2026-02-30') }, ['INVALID_DATE']],
    [
      'efectivo con institución (D-14)',
      { kind: 'cash', institutionId: testUuid(5) as never },
      ['INSTITUTION_NOT_ALLOWED'],
    ],
    ['límite fuera de tarjeta', { creditLimitMinor: 100 }, ['CREDIT_LIMIT_NOT_ALLOWED']],
    [
      'límite de tarjeta inválido',
      { kind: 'credit_card', creditLimitMinor: 0 },
      ['CREDIT_LIMIT_OUT_OF_RANGE'],
    ],
    ['tarjeta con límite', { kind: 'credit_card', creditLimitMinor: 500000 }, []],
  ])('validateAccount: %s', (_l, change, expected) => {
    expect(validateAccount({ ...base(t.b), ...change }, ctx).errors).toEqual(expected);
  });

  it('moneda bloqueada con movimientos (D-15) y aviso de apertura posterior (R-06)', () => {
    const editing = { ...ctx, editing: t.a };
    expect(validateAccount({ ...base(t.a), currency: YYY }, editing).errors).toEqual([
      'CURRENCY_LOCKED',
    ]);
    expect(
      validateAccount({ ...base(t.b), currency: YYY }, { ...ctx, editing: t.b }).errors,
    ).toEqual([]);
    expect(
      validateAccount({ ...base(t.a), openingDate: d('2026-11-11') }, editing).warnings,
    ).toEqual(['BEFORE_OPENING_DATE']);
    expect(
      validateAccount({ ...base(t.a), openingDate: d('2026-11-10') }, editing).warnings,
    ).toEqual([]);
  });
});

describe('validateStore (§12.4)', () => {
  const snap = (w: World): StoreSnapshot => ({
    institutions: [],
    accounts: w.accounts,
    categories: w.categories,
    merchants: w.merchants,
    movements: w.movements,
  });

  it('un almacén coherente no tiene violaciones', () => {
    expect(validateStore(snap(world().w))).toEqual([]);
  });

  it('detecta las violaciones entre filas tras fusionar', () => {
    const t = world();
    const { w, a, y, g } = t;
    // Dos dispositivos reembolsaron el mismo gasto: 300 + 800 > 1000.
    const r2 = w.refund(a, 800, '2026-11-13', { refundOf: g });
    // Transferencia entre monedas y movimiento con moneda distinta de su cuenta.
    const badTransfer = {
      ...w.transfer(a, t.b, 5, '2026-11-14'),
      counterAccountId: y.id,
    } as Movement;
    const badCurrency: Movement = { ...w.income(a, 5, '2026-11-14'), currency: YYY };
    // Reembolso enlazado a un ingreso; categoría de tipo incorrecto.
    const inc = w.income(a, 5, '2026-11-14');
    const badTarget: Movement = {
      ...w.refund(a, 1, '2026-11-15', { category: 'Comida' }),
      refundOfId: inc.id,
    } as Movement;
    const badKind: Movement = {
      ...w.expense(a, 1, '2026-11-15'),
      categoryId: t.sueldo.id,
    } as Movement;
    // Movimiento creado después de archivar su categoría.
    const afterArchive: Movement = {
      ...w.expense(a, 1, '2026-11-15', {
        category: 'Viejo',
        createdAt: '2026-11-02T00:00:00.000Z',
      }),
    };
    // Referencias a filas borradas o inexistentes.
    const deadMerchant = tombstone(t.tienda, DEL);
    const ghost: Movement = {
      ...w.expense(a, 1, '2026-11-16'),
      merchantId: testUuid(777_777) as never,
    } as Movement;
    // Nombres duplicados creados en dos dispositivos.
    const dupe = { ...t.tienda, id: testUuid(888_888) as never };
    w.replace(badTransfer, badCurrency, badTarget, badKind, ghost);
    const s: StoreSnapshot = {
      institutions: [],
      accounts: [
        ...w.accounts,
        { ...t.b, id: testUuid(555_555) as never, institutionId: testUuid(666_666) as never },
      ],
      categories: w.categories,
      merchants: [deadMerchant, dupe, { ...dupe, id: testUuid(888_889) as never }],
      movements: w.movements,
    };
    const v = validateStore(s).map((x) => [x.code, x.entity, x.id, x.field]);
    expect(v).toEqual(
      expect.arrayContaining([
        ['REFUND_EXCEEDS_ORIGINAL', 'movement', g.id, 'amountMinor'],
        ['CURRENCY_MISMATCH', 'movement', badTransfer.id, 'counterAccountId'],
        ['CURRENCY_MISMATCH', 'movement', badCurrency.id, 'accountId'],
        ['REFUND_TARGET_INVALID', 'movement', badTarget.id, 'refundOfId'],
        ['CATEGORY_KIND_MISMATCH', 'movement', badKind.id, 'categoryId'],
        ['CATEGORY_ARCHIVED', 'movement', afterArchive.id, 'categoryId'],
        ['REFERENCE_DELETED', 'movement', g.id, 'merchantId'],
        ['REFERENCE_MISSING', 'movement', ghost.id, 'merchantId'],
        ['REFERENCE_MISSING', 'account', testUuid(555_555), 'institutionId'],
        ['DUPLICATE_NAME', 'merchant', testUuid(888_888), 'normalizedName'],
        ['DUPLICATE_NAME', 'merchant', testUuid(888_889), 'normalizedName'],
      ]),
    );
    expect(v).toHaveLength(11 + 2); // + los reembolsos r1 y r2, que heredan el comercio borrado
    expect(validateStore(s).find((x) => x.code === 'REFUND_EXCEEDS_ORIGINAL')?.related).toEqual(
      [t.r.id, r2.id].sort(),
    );
  });

  it('las filas marcadas no se validan, pero referenciarlas sí es una violación', () => {
    const t = world();
    t.w.replace(tombstone(t.g, DEL));
    expect(validateStore(snap(t.w)).map((x) => [x.code, x.id, x.field])).toEqual([
      ['REFERENCE_DELETED', t.r.id, 'refundOfId'],
    ]);
  });

  it('duplicados de categoría por kind e instituciones', () => {
    const t = world();
    const sameNameIncome = { ...t.comida, id: testUuid(444_444) as never, kind: 'income' as const };
    const inst = {
      id: testUuid(1) as never,
      name: 'Banco',
      normalizedName: 'banco',
      createdAt: DEL,
      updatedAt: DEL,
      deletedAt: null,
    };
    const s: StoreSnapshot = {
      ...snap(t.w),
      categories: [...t.w.categories, sameNameIncome],
      institutions: [inst, { ...inst, id: testUuid(2) as never }],
    };
    expect(validateStore(s).map((x) => [x.code, x.entity])).toEqual([
      ['DUPLICATE_NAME', 'institution'],
      ['DUPLICATE_NAME', 'institution'],
    ]);
  });
});
