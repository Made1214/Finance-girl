/**
 * Servicios de datos que consumen Ajustes. El coordinador implementa la exportación real
 * (B-25: ZIP con CSV de movimientos y cuentas, C-11, hoja de compartir del sistema).
 */
export type ExportErrorCode = 'NO_DATA' | 'CANCELLED' | 'FAILED';

export type ExportResult =
  | {
      readonly ok: true;
      readonly fileName: string;
      readonly movementRows: number;
      readonly accountRows: number;
    }
  | { readonly ok: false; readonly error: ExportErrorCode };

export interface ExportService {
  /** false → botón deshabilitado con "No hay datos para exportar." (CA-DAT-02-6). */
  hasData(): Promise<boolean>;
  /** Genera el archivo y abre la hoja de compartir (DAT-02). */
  exportCsv(): Promise<ExportResult>;
}

/** Operaciones sobre la base local que no son de un repositorio concreto. */
export interface DataMaintenance {
  /**
   * Borrado total (CA-DAT-03-2): 0 cuentas, movimientos, comercios e instituciones; las
   * categorías vuelven a la lista inicial y se borran los ajustes (vuelve el onboarding).
   */
  wipeAllLocalData(): Promise<void>;
}
