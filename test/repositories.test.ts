import {
  applyFilter,
  computeBalances,
  createMovement,
  editMovement,
  draftOf,
  makeDomainContext,
  NO_FILTER,
  SEED_CATEGORIES,
  summarize,
  toBucket,
  type Movement,
  type MovementCursor,
  type MovementFilter,
} from '@/domain';
import {
  AccountHasMovements,
  createSqliteRepositories,
  NotFound,
  triggerCodeOf,
  type SqlDriver,
  type SqlExecutor,
} from '@/data';

import {
  account,
  category,
  clearOutbox,
  d,
  expense,
  income,
  merchant,
  openTestDb,
  outboxKeys,
  refund,
  transfer,
  ts,
  XXX,
  YYY,
  type TestDb,
} from './helpers';

const NOV: MovementFilter = { ...NO_FILTER, dateFrom: d('2026-11-01'), dateTo: d('2026-11-30') };

async function rawMovement(t: TestDb, id: string) {
  return t.db.driver.get<{
    deleted_at: string | null;
    refund_of_id: string | null;
    updated_at: string;
    updated_by: string;
  }>('SELECT deleted_at, refund_of_id, updated_at, updated_by FROM movements WHERE id = ?', [id]);
}

async function balances(t: TestDb, asOf = '2026-11-30') {
  const accounts = await t.data.repositories.accounts.list({ includeArchived: true });
  return computeBalances(
    accounts,
    await t.data.repositories.accounts.balanceBuckets(d(asOf)),
    d(asOf),
  );
}

describe('EJ-01 vía repositorios SQLite (D-08)', () => {
  it('Principal 118000, Ahorros 20000, combinado 138000, flujo neto 38000', async () => {
    const t = await openTestDb();
    const principal = account('Principal', { opening: 100000 });
    const ahorros = account('Ahorros');
    const sueldo = category('Sueldo', 'income');
    const ropa = category('Ropa');
    await t.data.unitOfWork.run(async (r) => {
      await r.accounts.insert(principal);
      await r.accounts.insert(ahorros);
      await r.categories.insert(sueldo);
      await r.categories.insert(ropa);
    });
    // Caso de uso realista: valida con el dominio DENTRO de la transacción y guarda.
    const clock = t.clock;
    let n = 0;
    const ids = { uuid: () => `eeeeeeee-0000-4000-8000-${String(++n).padStart(12, '0')}` };
    const drafts = [
      { type: 'income', amountMinor: 50000, categoryId: sueldo.id, counterAccountId: null },
      { type: 'expense', amountMinor: 12000, categoryId: ropa.id, counterAccountId: null },
      { type: 'transfer', amountMinor: 20000, categoryId: null, counterAccountId: ahorros.id },
    ] as const;
    for (const draft of drafts) {
      await t.data.unitOfWork.run(async (r) => {
        const ctx = makeDomainContext({
          accounts: await r.accounts.list({ includeArchived: true }),
          categories: await r.categories.list({ includeArchived: true }),
        });
        const res = createMovement(
          {
            ...draft,
            accountId: principal.id,
            merchantId: null,
            refundOfId: null,
            occurredOn: d('2026-11-10'),
            note: null,
          },
          {
            ...ctx,
            movements: [],
            today: d('2026-11-30'),
            amountReentered: false,
            confirmUnlinkRefunds: false,
          },
          { clock, ids },
        );
        if (!res.ok) throw new Error(JSON.stringify(res.errors));
        await r.movements.insert(res.movement);
      });
    }
    const b = await balances(t);
    expect(b.byAccount.get(principal.id)?.amountMinor).toBe(118000);
    expect(b.byAccount.get(ahorros.id)?.amountMinor).toBe(20000);
    expect(b.combined).toEqual([{ currency: XXX, amountMinor: 138000, archivedAmountMinor: 0 }]);
    const [summary] = summarize(await t.data.repositories.movements.buckets(NOV), null);
    expect(summary).toMatchObject({ income: 50000, grossExpense: 12000, netFlow: 38000 });
    // La suma de la lista del historial iguala la cifra (D-11).
    const page = await t.data.repositories.movements.page(NOV);
    expect(page.items.map((m) => m.type)).toEqual(['transfer', 'expense', 'income']);
    expect(summarize(page.items.map(toBucket), null)).toEqual([summary]);
  });
});

describe('MovementRepository', () => {
  let t: TestDb;
  const a = account('A', { opening: 1000 });
  const b = account('B');
  const y = account('Yen', { currency: YYY });
  const food = category('Comida X');
  const salary = category('Salario X', 'income');
  const shop = merchant('Tienda');

  beforeEach(async () => {
    t = await openTestDb();
    await t.data.unitOfWork.run(async (r) => {
      for (const acc of [a, b, y]) await r.accounts.insert(acc);
      await r.categories.insert(food);
      await r.categories.insert(salary);
      await r.merchants.insert(shop);
    });
    await clearOutbox(t);
  });

  it('cada escritura encola (entity, id) una sola vez, en la misma transacción', async () => {
    const e = expense(a, 500, food, { merchant: shop });
    await t.data.repositories.movements.insert(e);
    await t.data.repositories.movements.update({
      ...e,
      amountMinor: 600,
      updatedAt: t.clock.now(),
    });
    expect(await outboxKeys(t)).toEqual([`movement:${e.id}`]);
    expect((await rawMovement(t, e.id))?.updated_by).toBe(t.deviceId);
  });

  it('updated_at crece estrictamente aunque la versión recibida sea vieja (C-20)', async () => {
    const e = expense(a, 500, food, { createdAt: '2026-11-05T00:00:00.000Z' });
    await t.data.repositories.movements.insert(e);
    await t.data.repositories.movements.update({ ...e, amountMinor: 700 });
    expect((await rawMovement(t, e.id))?.updated_at).toBe('2026-11-05T00:00:00.001Z');
    expect((await t.data.repositories.movements.getById(e.id))?.amountMinor).toBe(700);
  });

  it('borrar un gasto marca tombstone y desenlaza sus reembolsos; deshacer restaura todo (D-12, R-01)', async () => {
    const e = expense(a, 10000, food, { on: '2026-11-01' });
    const r1 = refund(a, 3000, food, { on: '2026-11-05', refundOf: e });
    const r2 = refund(b, 2000, food, { on: '2026-11-06', refundOf: e });
    await t.data.unitOfWork.run(async (r) => {
      await r.movements.insert(e);
      await r.movements.insert(r1);
      await r.movements.insert(r2);
    });
    const repo = t.data.repositories.movements;
    expect(await repo.refundableRemaining(e.id)).toBe(5000);
    expect((await repo.refundsOf(e.id)).map((m) => m.id).sort()).toEqual([r1.id, r2.id].sort());
    const before = await balances(t);
    await clearOutbox(t);

    const snapshot = await repo.delete(e.id);
    expect(snapshot.movement).toEqual(e);
    expect([...snapshot.unlinkedRefundIds].sort()).toEqual([r1.id, r2.id].sort());
    expect(await repo.getById(e.id)).toBeNull();
    expect((await rawMovement(t, e.id))?.deleted_at).not.toBeNull();
    expect((await rawMovement(t, r1.id))?.refund_of_id).toBeNull();
    expect((await repo.getById(r1.id))?.refundOfId).toBeNull();
    const after = await balances(t);
    expect(after.byAccount.get(a.id)?.amountMinor).toBe(
      (before.byAccount.get(a.id)?.amountMinor ?? 0) + 10000,
    );
    expect((await repo.page(NOV)).items.map((m) => m.id)).not.toContain(e.id);
    expect(await outboxKeys(t)).toEqual([e.id, r1.id, r2.id].sort().map((id) => `movement:${id}`));

    await repo.restore(snapshot);
    const restored = await repo.getById(e.id);
    expect(restored).toMatchObject({ ...e, updatedAt: expect.any(String) });
    expect(restored!.updatedAt > e.updatedAt).toBe(true);
    expect((await repo.getById(r1.id))?.refundOfId).toBe(e.id);
    expect((await repo.getById(r2.id))?.refundOfId).toBe(e.id);
    expect(await balances(t)).toEqual(before);
    expect(await repo.refundableRemaining(e.id)).toBe(5000);
  });

  it('una transferencia se borra de una vez (EJ-11) y no deja efecto', async () => {
    const tr = transfer(a, b, 400);
    await t.data.repositories.movements.insert(tr);
    expect((await balances(t)).byAccount.get(b.id)?.amountMinor).toBe(400);
    await t.data.repositories.movements.delete(tr.id);
    const bal = await balances(t);
    expect(bal.byAccount.get(a.id)?.amountMinor).toBe(1000);
    expect(bal.byAccount.get(b.id)?.amountMinor).toBe(0);
  });

  it('borrar lo inexistente o ya borrado lanza NotFound', async () => {
    const e = expense(a, 1, food);
    await expect(t.data.repositories.movements.delete(e.id)).rejects.toBeInstanceOf(NotFound);
    await t.data.repositories.movements.insert(e);
    await t.data.repositories.movements.delete(e.id);
    await expect(t.data.repositories.movements.delete(e.id)).rejects.toBeInstanceOf(NotFound);
  });

  it('editar un gasto con reembolsos a ingreso: desenlazar primero, luego actualizar (§6.6)', async () => {
    const e = expense(a, 1000, food);
    const r1 = refund(a, 300, food, { refundOf: e, on: '2026-11-12' });
    await t.data.repositories.movements.insert(e);
    await t.data.repositories.movements.insert(r1);
    const ctx = makeDomainContext({ accounts: [a, b, y], categories: [food, salary] });
    const res = editMovement(
      e,
      { ...draftOf(e), type: 'income', categoryId: salary.id, merchantId: null },
      {
        ...ctx,
        movements: [e, r1],
        today: d('2026-11-30'),
        amountReentered: false,
        confirmUnlinkRefunds: true,
      },
      { clock: t.clock },
    );
    if (!res.ok) throw new Error(JSON.stringify(res.errors));
    // En el orden equivocado el trigger lo impide…
    await expect(t.data.repositories.movements.update(res.movement)).rejects.toThrow(
      'EXPENSE_HAS_REFUNDS',
    );
    // …y en el correcto, todo en una transacción.
    await t.data.unitOfWork.run(async (r) => {
      for (const u of res.unlinkedRefunds) await r.movements.update(u);
      await r.movements.update(res.movement);
    });
    expect((await t.data.repositories.movements.getById(e.id))?.type).toBe('income');
    expect((await t.data.repositories.movements.getById(r1.id))?.refundOfId).toBeNull();
  });

  it('pagina por cursor en orden canónico (occurred_on, created_at, id) DESC (C-02)', async () => {
    const ms: Movement[] = [];
    for (let i = 0; i < 23; i += 1) {
      ms.push(
        income(a, i + 1, {
          on: `2026-11-${String((i % 5) + 1).padStart(2, '0')}`,
          createdAt: `2026-11-20T00:00:0${i % 3}.000Z`,
        }),
      );
    }
    await t.data.unitOfWork.run(async (r) => {
      for (const m of ms) await r.movements.insert(m);
    });
    const ctx = makeDomainContext({ accounts: [a, b, y] });
    const expected = applyFilter(ms, NO_FILTER, ctx).map((m) => m.id);
    const got: string[] = [];
    let cursor: MovementCursor | undefined;
    for (;;) {
      const page = await t.data.repositories.movements.page(NO_FILTER, cursor, 5);
      got.push(...page.items.map((m) => m.id));
      if (page.next === null) break;
      cursor = page.next;
    }
    expect(got).toEqual(expected);
  });

  it('búsqueda por texto en página y buckets (normalizeName en el dominio, §5.3)', async () => {
    const cafe = merchant('Café Ñandú');
    await t.data.repositories.merchants.insert(cafe);
    const m1 = expense(a, 100, food, { merchant: cafe });
    const m2 = expense(a, 200, food, { note: 'cena CAFÉ' });
    const m3 = expense(a, 400, food, { note: 'otra cosa' });
    for (const m of [m1, m2, m3]) await t.data.repositories.movements.insert(m);
    const f = { ...NO_FILTER, text: 'cafe' };
    const page = await t.data.repositories.movements.page(f, undefined, 1);
    expect(page.items).toHaveLength(1);
    const page2 = await t.data.repositories.movements.page(f, page.next!, 1);
    expect([page.items[0]!.id, page2.items[0]!.id].sort()).toEqual([m1.id, m2.id].sort());
    expect(page2.next).toBeNull();
    const [s] = summarize(await t.data.repositories.movements.buckets(f), null);
    expect(s?.grossExpense).toBe(300);
  });
});

describe('Transferencia atómica (D-04, B-10)', () => {
  it('un fallo a mitad de la transacción no deja saldos parciales ni cola', async () => {
    const t = await openTestDb();
    const a = account('A', { opening: 5000 });
    const b = account('B');
    await t.data.repositories.accounts.insert(a);
    await t.data.repositories.accounts.insert(b);
    await clearOutbox(t);
    const before = await balances(t);
    await expect(
      t.data.unitOfWork.run(async (r) => {
        await r.movements.insert(transfer(a, b, 2000));
        throw new Error('crash after insert');
      }),
    ).rejects.toThrow('crash after insert');
    expect(await balances(t)).toEqual(before);
    expect(await outboxKeys(t)).toEqual([]);
  });

  it('si falla la escritura de la cola, la transferencia tampoco se guarda', async () => {
    const t = await openTestDb();
    const a = account('A', { opening: 5000 });
    const b = account('B');
    await t.data.repositories.accounts.insert(a);
    await t.data.repositories.accounts.insert(b);
    // Driver que inyecta un fallo en el INSERT de sync_outbox (después del INSERT del movimiento).
    const inner = t.db.driver;
    const faulty: SqlDriver = {
      ...inner,
      transaction: (work) =>
        inner.transaction((tx) => {
          const wrapped: SqlExecutor = {
            ...tx,
            exec: (sql) => tx.exec(sql),
            all: (sql, p) => tx.all(sql, p),
            get: (sql, p) => tx.get(sql, p),
            run: async (sql, p) => {
              if (sql.includes('sync_outbox')) throw new Error('disk I/O error');
              return tx.run(sql, p);
            },
          };
          return work(wrapped);
        }),
    };
    const layer = createSqliteRepositories(faulty, { clock: t.clock });
    const tr = transfer(a, b, 2000);
    await expect(layer.repositories.movements.insert(tr)).rejects.toThrow('disk I/O error');
    expect(await t.data.repositories.movements.getById(tr.id)).toBeNull();
    const bal = await balances(t);
    expect(bal.byAccount.get(a.id)?.amountMinor).toBe(5000);
    expect(bal.byAccount.get(b.id)?.amountMinor).toBe(0);
  });
});

describe('Triggers de defensa (§4, §12.1)', () => {
  let t: TestDb;
  const a = account('A');
  const y = account('Y', { currency: YYY });
  const food = category('Comida T');
  const salary = category('Sueldo T', 'income');
  beforeEach(async () => {
    t = await openTestDb();
    await t.data.unitOfWork.run(async (r) => {
      await r.accounts.insert(a);
      await r.accounts.insert(y);
      await r.categories.insert(food);
      await r.categories.insert(salary);
    });
  });

  const code = async (p: Promise<unknown>) => {
    try {
      await p;
      return 'OK';
    } catch (e) {
      return triggerCodeOf(e) ?? String(e);
    }
  };

  it('rechaza monedas distintas, categoría de otro tipo y reembolsos excesivos', async () => {
    const repo = t.data.repositories.movements;
    expect(await code(repo.insert({ ...transfer(a, y, 10), currency: XXX }))).toBe(
      'CURRENCY_MISMATCH',
    );
    expect(await code(repo.insert(expense(a, 10, salary)))).toBe('CATEGORY_KIND_MISMATCH');
    const e = expense(a, 100, food);
    await repo.insert(e);
    await repo.insert(refund(a, 60, food, { refundOf: e }));
    expect(await code(repo.insert(refund(a, 41, food, { refundOf: e })))).toBe('REFUND_INVALID');
    expect(await code(repo.insert(refund(a, 40, food, { refundOf: e })))).toBe('OK');
    expect(await code(repo.update({ ...e, amountMinor: 99, updatedAt: t.clock.now() }))).toBe(
      'EXPENSE_HAS_REFUNDS',
    );
    // Un reembolso no puede apuntar a un gasto borrado.
    const e2 = expense(a, 100, food);
    await repo.insert(e2);
    await repo.delete(e2.id);
    expect(await code(repo.insert(refund(a, 1, food, { refundOf: e2 })))).toBe('REFUND_INVALID');
  });

  it('la moneda de una cuenta con movimientos vivos queda bloqueada (D-15)', async () => {
    const m = income(a, 10, { category: salary });
    await t.data.repositories.movements.insert(m);
    expect(
      await code(
        t.data.repositories.accounts.update({ ...a, currency: YYY, updatedAt: t.clock.now() }),
      ),
    ).toBe('CURRENCY_LOCKED');
    await t.data.repositories.movements.delete(m.id);
    expect(
      await code(
        t.data.repositories.accounts.update({ ...a, currency: YYY, updatedAt: t.clock.now() }),
      ),
    ).toBe('OK');
  });

  it('con applying_remote = 1 los triggers no abortan', async () => {
    await t.db.driver.run('UPDATE sync_state SET applying_remote = 1');
    expect(await code(t.data.repositories.movements.insert(expense(a, 10, salary)))).toBe('OK');
  });
});

describe('Cuentas, categorías, comercios, instituciones y ajustes', () => {
  it('cuentas: archivar, borrar (tombstone) y AccountHasMovements (D-09)', async () => {
    const t = await openTestDb();
    const a = account('A');
    const b = account('B');
    await t.data.repositories.accounts.insert(a);
    await t.data.repositories.accounts.insert(b);
    await t.data.repositories.movements.insert(transfer(a, b, 5));
    await t.data.repositories.accounts.setArchived(a.id, true);
    expect((await t.data.repositories.accounts.list()).map((x) => x.id)).toEqual([b.id]);
    expect((await t.data.repositories.accounts.list({ includeArchived: true })).length).toBe(2);
    await expect(t.data.repositories.accounts.delete(b.id)).rejects.toBeInstanceOf(
      AccountHasMovements,
    );
    const c = account('C');
    await t.data.repositories.accounts.insert(c);
    await t.data.repositories.accounts.delete(c.id);
    expect(await t.data.repositories.accounts.getById(c.id)).toBeNull();
    expect(await outboxKeys(t)).toContain(`account:${c.id}`);
  });

  it('categorías: semillas por tipo, archivado', async () => {
    const t = await openTestDb();
    const expenseCats = await t.data.repositories.categories.list({ kind: 'expense' });
    expect(expenseCats.map((c) => c.id)).toEqual(
      SEED_CATEGORIES.filter((s) => s.kind === 'expense').map((s) => s.id),
    );
    const first = expenseCats[0]!;
    await t.data.repositories.categories.setArchived(first.id, true);
    expect((await t.data.repositories.categories.list({ kind: 'expense' })).length).toBe(11);
    expect(
      (await t.data.repositories.categories.list({ kind: 'expense', includeArchived: true }))
        .length,
    ).toBe(12);
  });

  it('comercios: búsqueda por prefijo normalizado y fusión (MOV-08)', async () => {
    const t = await openTestDb();
    const a = account('A');
    const food = category('Comida M');
    const m1 = merchant('Café Central');
    const m2 = merchant('cafe central');
    const m3 = merchant('Kiosco');
    await t.data.unitOfWork.run(async (r) => {
      await r.accounts.insert(a);
      await r.categories.insert(food);
      for (const m of [m1, m2, m3]) await r.merchants.insert(m);
    });
    expect((await t.data.repositories.merchants.search('CAFÉ')).map((m) => m.id).sort()).toEqual(
      [m1.id, m2.id].sort(),
    );
    expect((await t.data.repositories.merchants.search('%')).length).toBe(0);
    const e = expense(a, 10, food, { merchant: m2 });
    await t.data.repositories.movements.insert(e);
    // Los más usados primero (como src/fixtures).
    expect((await t.data.repositories.merchants.search('caf')).map((m) => m.id)).toEqual([
      m2.id,
      m1.id,
    ]);
    await expect(t.data.repositories.merchants.merge(m1.id, m1.id)).rejects.toThrow();
    await t.data.repositories.merchants.merge(m2.id, m1.id);
    expect((await t.data.repositories.movements.getById(e.id))?.merchantId).toBe(m1.id);
    expect(await t.data.repositories.merchants.getById(m2.id)).toBeNull();
    expect((await t.data.repositories.merchants.findByNormalizedName('cafe central'))?.id).toBe(
      m1.id,
    );
  });

  it('instituciones: borrar desasocia sus cuentas en la misma transacción (§6.4)', async () => {
    const t = await openTestDb();
    const inst = {
      id: 'bbbbbbbb-0000-4000-8000-000000000001' as never,
      name: 'Banco',
      normalizedName: 'banco',
      createdAt: ts('2026-11-01T00:00:00.000Z'),
      updatedAt: ts('2026-11-01T00:00:00.000Z'),
      deletedAt: null,
    };
    await t.data.repositories.institutions.insert(inst);
    const a = account('A', { institutionId: inst.id });
    await t.data.repositories.accounts.insert(a);
    await t.data.repositories.institutions.delete(inst.id);
    expect(await t.data.repositories.institutions.list()).toEqual([]);
    expect((await t.data.repositories.accounts.getById(a.id))?.institutionId).toBeNull();
  });

  it('ajustes locales', async () => {
    const t = await openTestDb();
    expect(await t.data.repositories.settings.get('currency')).toBeNull();
    await t.data.repositories.settings.set('currency', 'MXN');
    await t.data.repositories.settings.set('currency', 'COP');
    expect(await t.data.repositories.settings.get('currency')).toBe('COP');
  });
});

describe('SqlDriver serializado (ARCHITECTURE §4.1)', () => {
  it('una lectura concurrente espera a que termine la transacción en curso', async () => {
    const t = await openTestDb();
    const a = account('A');
    const events: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const tx = t.data.unitOfWork.run(async (r) => {
      await r.accounts.insert(a);
      events.push('inserted');
      await gate;
      events.push('commit');
    });
    const read = t.data.repositories.accounts.list().then((l) => {
      events.push(`read:${l.length}`);
    });
    await new Promise((r) => setTimeout(r, 10));
    release();
    await Promise.all([tx, read]);
    expect(events).toEqual(['inserted', 'commit', 'read:1']);
  });

  it('device_id de sync_state va en updated_by de las escrituras locales', async () => {
    const t = await openTestDb({ deviceId: 'cccccccc-0000-4000-8000-000000000009' });
    const a = account('A');
    await t.data.repositories.accounts.insert(a);
    const row = await t.db.driver.get<{ updated_by: string }>(
      'SELECT updated_by FROM accounts WHERE id = ?',
      [a.id],
    );
    expect(row?.updated_by).toBe('cccccccc-0000-4000-8000-000000000009');
  });
});
