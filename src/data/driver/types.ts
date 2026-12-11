/**
 * Puerto SqlDriver (ARCHITECTURE §3, §4.1). Dos implementaciones: expo-sqlite en la app
 * (src/data/driver/expo) y better-sqlite3 en Node para pruebas (src/data/driver/node).
 *
 * Solo se enlazan valores primitivos: los montos son enteros seguros (D-02) y no se usan
 * booleanos ni blobs.
 */
export type SqlValue = string | number | null;
export type SqlParams = readonly SqlValue[];
export type SqlRow = Record<string, unknown>;

export interface SqlRunResult {
  readonly changes: number;
}

/** Operaciones básicas sobre una conexión (o sobre una transacción en curso). */
export interface SqlExecutor {
  /** Una o más sentencias sin parámetros (DDL, PRAGMA). */
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlParams): Promise<SqlRunResult>;
  all<T extends SqlRow = SqlRow>(sql: string, params?: SqlParams): Promise<T[]>;
  get<T extends SqlRow = SqlRow>(sql: string, params?: SqlParams): Promise<T | null>;
}

/**
 * Conexión física sin serializar. La implementa cada adaptador; el núcleo común
 * (`createSerializedDriver`) añade el mutex y las transacciones.
 */
export interface SqlConnection extends SqlExecutor {
  close(): Promise<void>;
}

/**
 * Conexión de escritura serializada (ARCHITECTURE §4.1): toda operación pasa por un mutex de
 * promesas, de modo que una consulta asíncrona nunca se cuela dentro de una transacción ajena
 * (`withTransactionAsync` de expo-sqlite no es exclusiva).
 *
 * `transaction` NO es reentrante: dentro de `work` usa siempre el `tx` recibido. Llamar a
 * `driver.transaction` o a `driver.run` desde dentro de `work` bloquearía el mutex.
 */
export interface SqlDriver extends SqlExecutor {
  /** BEGIN IMMEDIATE … COMMIT; ROLLBACK si `work` lanza. */
  transaction<T>(work: (tx: SqlExecutor) => Promise<T>): Promise<T>;
  close(): Promise<void>;
  /** Identifica el adaptador ('expo-sqlite' | 'better-sqlite3'), para diagnósticos. */
  readonly kind: string;
}
