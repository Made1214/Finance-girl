/** Mutex de promesas FIFO (ARCHITECTURE §4.1): serializa el acceso a la conexión de escritura. */
export class Mutex {
  private tail: Promise<void> = Promise.resolve();

  /** Ejecuta `task` cuando terminen todas las tareas encoladas antes. */
  runExclusive<T>(task: () => Promise<T>): Promise<T> {
    const result = this.tail.then(task);
    // La cola sigue aunque la tarea falle; el error lo recibe solo quien la encoló.
    this.tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
}
