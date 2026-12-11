import { strFromU8, unzipSync } from 'fflate';

import { EMPTY_STORE, type Clock } from '@/domain';
import { FIXTURE_CURRENCIES, scenarioEj01 } from '@/fixtures';

import { FileExportService, ZIP_MIME, type ShareTarget } from '../export-service';

const clock: Clock = {
  now: () => '2026-12-10T15:00:00.000Z' as ReturnType<Clock['now']>,
  today: () => '2026-12-10' as ReturnType<Clock['today']>,
};
const now = () => new Date(2026, 11, 10, 9, 5, 7);

function capture(outcome: 'shared' | 'cancelled' = 'shared') {
  const shared: { fileName: string; bytes: Uint8Array; mimeType: string }[] = [];
  const share: ShareTarget = {
    shareFile: async (fileName, bytes, mimeType) => {
      shared.push({ fileName, bytes, mimeType });
      return outcome;
    },
  };
  return { shared, share };
}

describe('FileExportService (DAT-02, C-11)', () => {
  it('comparte un ZIP con los dos CSV v1 de EJ-01', async () => {
    const { shared, share } = capture();
    const svc = new FileExportService({
      snapshot: async () => scenarioEj01().snapshot,
      clock,
      currencies: FIXTURE_CURRENCIES,
      share,
      now,
    });
    expect(await svc.hasData()).toBe(true);
    const r = await svc.exportCsv();
    expect(r).toEqual({
      ok: true,
      fileName: 'finance-girl_export_v1_20261210-090507.zip',
      movementRows: 3,
      accountRows: 2,
    });
    expect(shared).toHaveLength(1);
    expect(shared[0]?.mimeType).toBe(ZIP_MIME);
    const files = unzipSync(shared[0]?.bytes ?? new Uint8Array());
    expect(Object.keys(files).sort()).toEqual([
      'finance-girl_accounts_v1_20261210-090507.csv',
      'finance-girl_movements_v1_20261210-090507.csv',
    ]);
    const raw = files['finance-girl_accounts_v1_20261210-090507.csv'] ?? new Uint8Array();
    expect([...raw.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const accounts = strFromU8(raw);
    expect(accounts).toContain(',Principal,bank,XXX,2,100000,1000.00,');
    expect(accounts).toContain(',2026-12-10,118000,1180.00,');
  });

  it('sin cuentas: NO_DATA y no abre la hoja de compartir (CA-DAT-02-6)', async () => {
    const { shared, share } = capture();
    const svc = new FileExportService({
      snapshot: async () => EMPTY_STORE,
      clock,
      currencies: FIXTURE_CURRENCIES,
      share,
    });
    expect(await svc.hasData()).toBe(false);
    expect(await svc.exportCsv()).toEqual({ ok: false, error: 'NO_DATA' });
    expect(shared).toHaveLength(0);
  });

  it('cancelar y fallar se informan sin lanzar', async () => {
    const cancelled = new FileExportService({
      snapshot: async () => scenarioEj01().snapshot,
      clock,
      currencies: FIXTURE_CURRENCIES,
      share: capture('cancelled').share,
    });
    expect(await cancelled.exportCsv()).toEqual({ ok: false, error: 'CANCELLED' });
    const failing = new FileExportService({
      snapshot: async () => scenarioEj01().snapshot,
      clock,
      currencies: FIXTURE_CURRENCIES,
      share: {
        shareFile: async () => {
          throw new Error('disk full');
        },
      },
    });
    expect(await failing.exportCsv()).toEqual({ ok: false, error: 'FAILED' });
  });
});
