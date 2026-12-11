/**
 * Exportación real (B-25, DAT-02): CSV v1 de movimientos y cuentas en un ZIP (C-11) que se abre
 * con la hoja de compartir del sistema. La escritura del archivo se inyecta para poder probarlo
 * sin dispositivo; la implementación con Expo está en expo-files.ts.
 */
import { strToU8, zipSync } from 'fflate';

import type { Clock, CurrencyTable, StoreSnapshot } from '@/domain';
import type { ExportResult, ExportService } from '@/features/settings/services';

import { buildCsvExport, exportFileNames, exportStamp } from './csv';

export interface ShareTarget {
  /** Escribe el archivo en un directorio temporal y abre la hoja de compartir. */
  shareFile(fileName: string, bytes: Uint8Array, mimeType: string): Promise<'shared' | 'cancelled'>;
}

export interface FileExportServiceDeps {
  /** Foto del almacén local (incluye filas marcadas como borradas; se filtran aquí). */
  readonly snapshot: () => Promise<StoreSnapshot>;
  readonly clock: Clock;
  readonly currencies: CurrencyTable;
  readonly share: ShareTarget;
  /** Hora local para el nombre del archivo. */
  readonly now?: () => Date;
}

export const ZIP_MIME = 'application/zip';

export class FileExportService implements ExportService {
  constructor(private readonly deps: FileExportServiceDeps) {}

  async hasData(): Promise<boolean> {
    const s = await this.deps.snapshot();
    return s.accounts.some((a) => a.deletedAt === null);
  }

  /** Genera el ZIP en memoria (los datos de una persona caben de sobra) y lo comparte. */
  async buildZip(): Promise<
    | { readonly ok: false }
    | {
        readonly ok: true;
        readonly fileName: string;
        readonly bytes: Uint8Array;
        readonly movementRows: number;
        readonly accountRows: number;
      }
  > {
    const snapshot = await this.deps.snapshot();
    const csv = buildCsvExport(snapshot, {
      asOf: this.deps.clock.today(),
      currencies: this.deps.currencies,
    });
    if (csv.accountRows === 0) return { ok: false };
    const names = exportFileNames(exportStamp((this.deps.now ?? (() => new Date()))()));
    const bytes = zipSync({
      [names.movements]: strToU8(csv.movementsCsv),
      [names.accounts]: strToU8(csv.accountsCsv),
    });
    return {
      ok: true,
      fileName: names.zip,
      bytes,
      movementRows: csv.movementRows,
      accountRows: csv.accountRows,
    };
  }

  async exportCsv(): Promise<ExportResult> {
    try {
      const zip = await this.buildZip();
      if (!zip.ok) return { ok: false, error: 'NO_DATA' };
      const outcome = await this.deps.share.shareFile(zip.fileName, zip.bytes, ZIP_MIME);
      if (outcome === 'cancelled') return { ok: false, error: 'CANCELLED' };
      return {
        ok: true,
        fileName: zip.fileName,
        movementRows: zip.movementRows,
        accountRows: zip.accountRows,
      };
    } catch {
      return { ok: false, error: 'FAILED' };
    }
  }
}
