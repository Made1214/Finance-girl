# Registro de decisiones — Finance Girl

> Dueño: coordinación de producto e ingeniería. Última revisión: 2026-12-10.

Este registro reúne las decisiones transversales que todos los documentos citan por ID:
- **D-xx:** decisiones de base.
- **R-xx:** resoluciones de producto.
- **C-xx:** resoluciones de coordinación entre frentes.

Son vinculantes. Para cambiar una decisión, se edita primero aquí y después los documentos que la citan.
Las decisiones de stack y de sincronización tienen su propio registro: [ADR 0001](adr/0001-stack-movil.md) y [ADR 0002](adr/0002-cuenta-y-sincronizacion.md).

## D — Decisiones de base

| ID | Tema | Decisión |
|---|---|---|
| D-01 | Dinero | Entero en unidades menores + código ISO 4217. Exponente por moneda según tabla ISO (0 p. ej. JPY/CLP; 2 la mayoría; 3 p. ej. KWD). Nunca `float` para montos persistidos ni sumados. |
| D-02 | Límites | Monto de un movimiento: 1 ≤ amount ≤ 999.999.999.999 unidades menores. Siempre es positivo y el tipo da el signo. Saldo inicial: \|x\| ≤ 999.999.999.999. Toda suma intermedia se mantiene dentro de `Number.MAX_SAFE_INTEGER` (2^53−1); si no, error `AmountOverflow`. En SQLite se guarda como `INTEGER`. |
| D-03 | Entrada y redondeo | Una entrada con más decimales que el exponente de la moneda se **rechaza**, no se redondea. Los montos almacenados nunca se redondean. Los valores derivados para mostrar se redondean *half away from zero* a la unidad menor. Los porcentajes de un reparto usan el método del mayor resto y suman exactamente 100,0 %. Excepción en C-10. |
| D-04 | Tipos de movimiento | Tipos: `income` (+cuenta), `expense` (−cuenta), `refund` (+cuenta) y `transfer`. La transferencia es **una sola fila** con origen (`account_id`) y destino (`counter_account_id`); es atómica por construcción. Origen ≠ destino. En el MVP, misma moneda en ambas cuentas. |
| D-05 | Tarjeta de crédito | Cuenta `credit_card` con saldo negativo cuando hay deuda. Una compra es `expense` en la tarjeta, en la fecha de compra. El pago es una `transfer` desde banco o efectivo: reduce la deuda y el saldo de origen y no es gasto. El límite de crédito es informativo. |
| D-06 | Reembolsos | Tipo `refund`. **No es ingreso.** Puede enlazarse al gasto original (`refund_of_id`) y entonces hereda su categoría y comercio. Se registra en su propia fecha. Gasto neto = gastos − reembolsos, en el período del reembolso. Un reembolso enlazado no supera lo pendiente del gasto original. En el ranking por frecuencia los reembolsos no restan conteo. El gasto neto puede ser negativo. |
| D-07 | Fórmulas | Se calculan por moneda: ingresos, gastos brutos, reembolsos, gastos netos y flujo neto = ingresos − gastos netos. **Las transferencias quedan excluidas** de ingresos, gastos y flujo neto. Saldo = inicial + Σ efectos hasta la fecha. Saldo combinado = Σ saldos de la moneda, con tarjetas y archivadas incluidas. La variación de saldo de una cuenta sí incluye transferencias. |
| D-08 | Caso verificable (EJ-01) | Partida: Principal 1.000 y Ahorros 0. Operaciones: ingreso 500, gasto 120 y transferencia 200 a Ahorros. Resultado: Principal 1.180, Ahorros 200, combinado 1.380, flujo neto 380. En unidades menores: 118000 / 20000 / 138000 / 38000. |
| D-09 | Archivado | Archivar oculta la cuenta de los selectores y conserva todo su historial, que sigue en historial, filtros, panel y exportación. Se permite con saldo ≠ 0, con advertencia, y ese saldo sigue en el combinado. Se puede desarchivar. Una cuenta con movimientos no se elimina. |
| D-10 | Fechas y zona horaria | `occurred_on` es una fecha civil local `YYYY-MM-DD`; `created_at` y `updated_at` van en UTC ISO-8601. El período se determina por `occurred_on`, así que cambiar de zona no mueve movimientos. Períodos: mes (por defecto), año y rango; son inclusivos. **Orden:** `occurred_on DESC, created_at DESC, id DESC`. El saldo inicial tiene `opening_date` y no es ingreso. |
| D-11 | Una sola fuente de verdad | El panel y el historial usan el mismo `MovementFilter` y la misma función de dominio. Cada cifra abre el historial con el filtro que la explica, y la suma de esa lista iguala la cifra. Precisión en C-01. |
| D-12 | Edición y borrado | Saldos y agregados se derivan, nunca se guardan como verdad. Editar o borrar recalcula todo. El borrado es definitivo, con "Deshacer" (detalle en R-01). Borrar un gasto con reembolsos enlazados desenlaza esos reembolsos. |
| D-13 | Categorías y comercios | Las categorías iniciales de gasto e ingreso están separadas y son editables. Los gastos requieren categoría; los ingresos la tienen opcional; las transferencias no llevan. Comercio opcional, con nombre normalizado y autocompletado. |
| D-14 | Instituciones | Las cuentas `bank` y `credit_card` pueden asociarse a una institución; las `cash` no. Una institución puede tener N cuentas. |
| D-15 | Multimoneda | Cada cuenta tiene una moneda fija, inmutable si tiene movimientos. Todos los totales se muestran por moneda. Sin conversión en el MVP. |
| D-16 | Persistencia | Expo SQLite *local-first*: el dispositivo es la fuente para leer y escribir, y todo funciona sin conexión. Sin analítica de terceros en el MVP. Migraciones versionadas con `PRAGMA user_version`. *Enmendada el 2026-12-10 por D-21:* hay cuenta opcional y respaldo/sincronización en la nube. |
| D-17 | Recuperación de datos | *Enmendada el 2026-12-10 por D-21.* **M1:** al iniciar sesión en un teléfono nuevo (Android o iPhone) se recuperan todos los datos desde la nube; además, CSV re-importable y respaldo del SO como red adicional. **M3:** respaldo completo en archivo (exportar/restaurar) e importación CSV. **M4:** sincronización avanzada (cuentas compartidas, cifrado de extremo a extremo). |
| D-18 | Stack | React Native + Expo + TypeScript `strict` + Expo Router + Expo SQLite, con EAS Build/Submit. Dominio en TypeScript puro. Supabase solo en M4. La librería de gráficas se decide en el spike de M0. Ver [ADR 0001](adr/0001-stack-movil.md). |
| D-19 | Hitos | M0 Fundaciones, M1 Registro manual y gráficas (MVP), M2 Presupuestos y metas, M3 Recurrencias e importación, M4 Sincronización e integración bancaria. Ver [ROADMAP](ROADMAP.md). |
| D-21 | Cuenta y sincronización | Desde M1: cuenta **opcional y recomendada** (código por correo, Sign in with Apple, Google) con Supabase (Postgres + Auth). Sincronización propia por filas: UUID, `updated_at`, `deleted_at` (tombstone), cola `sync_outbox`, cursor `server_seq`, LWW por fila y RLS por usuaria. Cerrar sesión pregunta qué hacer con los datos locales; la cuenta se elimina desde la app y por web. Ver [ADR 0002](adr/0002-cuenta-y-sincronizacion.md). |
| D-22 | Contraseña opcional | *Amplía D-21 (2026-12-11).* Además del código por correo, la usuaria puede entrar con **correo y contraseña**. **La cuenta se crea siempre con el código**, que demuestra que el correo es suyo. Después, en Ajustes → Cuenta, puede crear o cambiar una contraseña (8 a 72 caracteres; 72 es el límite de bcrypt). **"¿Olvidaste tu contraseña?"** lleva a entrar con código y crear otra: no hay enlaces de recuperación por correo ni *deep links*. Un error de contraseña no revela si la cuenta existe ("Correo o contraseña incorrectos"). Cambiar la contraseña solo exige la sesión abierta en el teléfono (`secure_password_change = false`), protegida por el bloqueo del dispositivo y C-25. Motivo: la dueña prefirió ofrecer contraseña a quien la quiera sin perder la recuperación sencilla por código. |
| D-20 | Accesibilidad | WCAG 2.2 AA aplicado a móvil: TalkBack y VoiceOver, texto hasta 200 %, contraste suficiente, objetivos táctiles ≥ 44 pt / 48 dp, nada se comunica solo con color, cada gráfica con alternativa tabular y se respeta "Reducir movimiento". |

## R — Resoluciones de producto

| ID | Decisión |
|---|---|
| R-01 | Borrar un movimiento simple no pide confirmación: se borra y aparece "Deshacer" durante unos 5 s (no se cierra solo si hay lector de pantalla). Solo piden confirmación borrar un gasto con reembolsos enlazados y el borrado total de datos. |
| R-02 | Todo reembolso, esté enlazado o no, lleva categoría de gasto obligatoria. |
| R-03 | Un reembolso enlazado debe ir a una cuenta de la misma moneda que el gasto original. |
| R-04 | Los porcentajes de la gráfica por categoría se calculan solo sobre las categorías con gasto neto > 0. Las demás se listan aparte con una nota, y el total de la tabla sigue igualando los "Gastos" del panel. |
| R-05 | "Saldo actual" es el saldo a la fecha civil de hoy. Un movimiento con fecha futura se permite, se etiqueta y afecta al saldo desde su fecha. |
| R-06 | El saldo inicial aplica desde `opening_date`, inclusive. Se permiten movimientos con fecha anterior, con aviso. |
| R-07 | Si el saldo combinado incluye un importe ≠ 0 de cuentas archivadas, se muestra la nota "Incluye {importe} en cuentas archivadas". |

## C — Resoluciones de coordinación entre frentes

| ID | Origen | Resolución |
|---|---|---|
| C-01 | Arquitectura (D-11) | Ratificada la forma de cumplir D-11: el SQL pre-agrega en buckets, una sola función de dominio `summarize` produce las cifras del panel y la suma del historial, y un oráculo puro verifica la equivalencia con pruebas por propiedades. |
| C-02 | Arquitectura (D-10) | `id DESC` es el desempate final del orden, también para paginar por cursor. |
| C-03 | Arquitectura (D-12) | *Actualizada por D-21:* desde el esquema v1 el borrado es una marca (`deleted_at`). Para la usuaria sigue siendo un borrado (desaparece de todo cálculo), y "Deshacer" limpia la marca. Las marcas se purgan del servidor y del dispositivo 90 días después de sincronizarse. |
| C-04 | Arquitectura/Publicación (D-17) | Las copias previas a migración se excluyen del respaldo del SO. Si la base supera unos 20 MB, la app avisa de que el respaldo del SO puede no incluirla y recomienda exportar. |
| C-05 | Arquitectura (D-18) | Al empezar M0 se fija el SDK estable de Expo vigente (SDK 58 a 2026-12-10). Se actualiza no antes de 4 semanas después de un nuevo estable, repitiendo el spike de gráficas como prueba de humo. |
| C-06 | Dominio (D-01) | "XXX" es una moneda de ejemplo para documentación y pruebas. La tabla de monedas de producción no la incluye; las pruebas inyectan su propia tabla. |
| C-07 | Dominio (D-11) | El contrato canónico de `MovementFilter` es el de [DATA-MODEL](DATA-MODEL.md): fechas opcionales, `currencies`, `transferScope` y `null` como "sin categoría" o "sin comercio". ARCHITECTURE remite a él. |
| C-08 | Dominio (D-15) | Se acepta copiar la moneda en `movements.currency`, protegida por triggers. |
| C-09 | Dominio (R-06) | El aviso de fecha anterior a la apertura ofrece la acción "Mover la fecha de apertura". Es *Should* dentro de MOV-01 (tarea B-16). |
| C-10 | Dominio (D-03) | Excepción a D-03: los valores objetivo de cálculos futuros (p. ej. el aporte necesario para una meta) pueden redondear hacia arriba, siempre que lo documente su CALC-F. |
| C-11 | Dominio/Arquitectura (D-17) | La exportación CSV v1 produce **un único ZIP**, creado con una librería JS pura, con los CSV de movimientos y cuentas. Se comparte con la hoja de compartir del sistema, que con `expo-sharing` admite un solo archivo. En B-25 se verifica; si compartir varios archivos es viable sin dependencia nativa, se pueden ofrecer también sueltos. |
| C-12 | Dominio (D-13) | No se añade la categoría inicial "Comisiones e intereses" en el MVP; el usuario puede crearla. Se reevalúa en M3 con los intereses de tarjeta. |
| C-13 | Dominio/Arquitectura | Las tablas `STRICT` son viables: expo-sqlite 58 incluye SQLite 3.53.3 (≥ 3.37). Los montos son `number` con verificación de entero seguro (D-02). `BigInt` solo se usa dentro de `largestRemainderPermille`, donde `monto × 1000` puede superar 2^53. |
| C-14 | Publicación (D-19) | Los trámites de tienda con esperas externas empiezan en M0 (B-30..B-33): cuentas, sitio de privacidad y soporte, marca y testers. |
| C-15 | Publicación (D-16) | Se necesita un sitio web estático para la política de privacidad, el soporte y la **página web de eliminación de cuenta** que exige Google Play (D-21). |
| C-16 | Publicación (D-17) | Configuración explícita del respaldo del SO: `allowBackup` declarado, solo `files/SQLite`, subida a la nube solo con cifrado del cliente y copias de migración excluidas. No cubre Android↔iOS. |
| C-17 | Publicación (D-20) | Se añade a D-20 respetar "Reducir movimiento". El modo oscuro queda como decisión abierta DA-09. |
| C-18 | Publicación (D-18) | Requisitos eliminatorios del spike de gráficas: cero llamadas de red o telemetría, privacy manifest en iOS y soporte de páginas de 16 KB en Android. |
| C-19 | Publicación/Arquitectura | Sin Sentry ni SDK de errores en el MVP: log local sin datos personales, exportable a mano, más los informes de fallos de las tiendas. Sin `expo-updates` en el MVP. |
| C-20 | Implementación del dominio (D-21) | El desempate de LWW necesita saber qué dispositivo escribió cada versión: toda fila sincronizable guarda `updated_by` (device_id), en local y en el servidor. `updated_at` crece estrictamente por fila; si el reloj no avanza, se usa el último + 1 ms. El tercer desempate es el JSON canónico del contenido, para que dos dispositivos converjan siempre. |
| C-21 | Implementación del dominio (INV-13, D-21) | La unicidad de nombres (comercios, instituciones, categorías por tipo) se valida en el dominio al crear o renombrar, no con UNIQUE en SQL: un UNIQUE abortaría la aplicación de un lote sincronizado. Si la sincronización trae dos nombres iguales con UUID distintos, `validateStore` lo marca (`DUPLICATE_NAME`) y la app ofrece "Fusionar" (MOV-08). |
| C-22 | Implementación del dominio | Contrato de dominio **v1.0.0 congelado** (B-07) el 2026-12-10: 454 pruebas, que incluyen EJ-01..EJ-21, EJ-S1..EJ-S4 y propiedades; cobertura de ramas 95,8 % y de líneas 99,4 %. Cambiarlo exige actualizar DATA-MODEL y los EJ afectados, subir `CONTRACT_VERSION` y avisar a los frentes. |
| C-23 | Persistencia/Publicación (C-04, C-16) | Las copias previas a migración se guardan en el directorio de caché de la app (`cacheDir` / `Library/Caches`), que ambos sistemas excluyen del respaldo. Así no hace falta código nativo para `isExcludedFromBackup` en iOS. Las reglas de Android excluyen además `files/SQLite/backups` por defensa. |
| C-24 | Persistencia (D-21, C-20) | Las categorías semilla tienen versión fija (`created_at = updated_at = 2000-01-01T00:00:00.000Z`, `updated_by` = UUID nulo), para que una instalación nueva nunca gane por LWW a un renombrado hecho en otro dispositivo. Se añade a la migración 1 la tabla local `app_settings(key, value)`, que no se sincroniza. |
| C-25 | Sincronización/Publicación (D-21) | La sesión de Supabase se guarda en `expo-secure-store` con `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`: no viaja en los respaldos del SO. En un teléfono nuevo se vuelve a iniciar sesión. |
| C-26 | Producto/Sincronización (DAT-03, D-21) | "Borrar todos los datos" borra **solo este teléfono**: deja la base como recién instalada (salvo `device_id`), desvincula la cuenta (`user_id` NULL, cursor 0) y, si hay sesión, la cierra antes; sin conexión no se puede cerrar sesión y no se borra nada. La copia del servidor se conserva; para borrarla está "Eliminar cuenta" (DAT-07). TX-09 se actualizó para decirlo. Motivo: con sesión abierta, un borrado local revivía al reabrir (pull completo) o, si se subía, borraba la nube sin la confirmación de DAT-07. |

