/**
 * Exportación de demostración: cuenta las filas que tendría el CSV pero NO genera ni comparte
 * ningún archivo. El coordinador la sustituye por la real (B-25) en src/composition.ts.
 */
import { NO_FILTER, type CivilDate, type Clock, type Repositories } from '@/domain';
import type { ExportResult, ExportService } from './services';

export class PreviewExportService implements ExportService {
  constructor(
    private readonly repositories: Repositories,
    private readonly clock: Clock,
  ) {}

  async hasData(): Promise<boolean> {
    const accounts = await this.repositories.accounts.list({ includeArchived: true });
    return accounts.length > 0;
  }

  async exportCsv(): Promise<ExportResult> {
    const accounts = await this.repositories.accounts.list({ includeArchived: true });
    if (accounts.length === 0) return { ok: false, error: 'NO_DATA' };
    const buckets = await this.repositories.movements.buckets(NO_FILTER);
    const movementRows = buckets.reduce((acc, b) => acc + b.count, 0);
    const day: CivilDate = this.clock.today();
    return {
      ok: true,
      fileName: `finance-girl-${day}.zip`,
      movementRows,
      accountRows: accounts.length,
    };
  }
}
