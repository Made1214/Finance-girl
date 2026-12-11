# Arquitectura — Finance Girl

| Campo | Valor |
|---|---|
| Estado | Borrador fase 0 (documentación). Pendiente de revisión por coordinador |
| Dueño | Frente 3 — Arquitectura |
| Fecha | 2026-12-10 |
| Relacionados | [ADR 0001 — Stack móvil](adr/0001-stack-movil.md), [DATA-MODEL](DATA-MODEL.md), [PRODUCT](PRODUCT.md), [RELEASE](RELEASE.md), [ROADMAP](ROADMAP.md) |

Este documento aplica las decisiones transversales D-01..D-20 del coordinador; se citan por ID. Las reglas de negocio (fórmulas, semántica exacta de filtros, ejemplos EJ-xx) pertenecen a [DATA-MODEL](DATA-MODEL.md); aquí se define **dónde** vive cada cosa y **cómo** se garantiza.

---

## 0. Versiones y capacidades verificadas

Consulta realizada el **2026-12-10**. Las versiones se fijan al iniciar M0; esta tabla es la línea base, no un compromiso de versión.

| Elemento | Estado verificado | Fuente |
|---|---|---|
| Expo SDK estable | **SDK 58** (npm `expo@latest` = 58.1.2). SDK 59 está publicado con la etiqueta `next` (2026-12-09), es decir, aún no es la versión estable | https://docs.expo.dev/versions/latest/ · https://expo.dev/changelog/sdk-58 · registro npm `expo` |
| React Native en SDK 58 | **0.88** (React 19.3.0, Node ≥ 22.13 en la línea 22). RN 0.89 ya existe, pero Expo fija la 0.88 para el SDK 58 | https://docs.expo.dev/versions/latest/ · https://reactnative.dev/versions |
| Mínimos de plataforma SDK 58 | Android 7+ (compileSdk 37, targetSdk 36); iOS 16.4+ (Xcode 26.4+) | https://docs.expo.dev/versions/latest/ |
| New Architecture | **Obligatoria desde SDK 55**: no se puede desactivar (`newArchEnabled: false` no tiene efecto) | https://docs.expo.dev/guides/new-architecture/ |
| Expo Router | Versión alineada con el SDK (`expo-router` 58.0.35). Rutas por archivos en `app/`, rutas tipadas y enlaces profundos automáticos. SDK 58 rehízo el núcleo de navegación y declaró obsoleto `withLayoutContext` | https://docs.expo.dev/router/introduction/ · https://expo.dev/changelog/sdk-58 |
| expo-sqlite | 58.0.18. Incluye SQLite **3.53.3** en el código fuente del paquete. API async: `openDatabaseAsync`, `execAsync`, `runAsync`, `getFirstAsync`, `getAllAsync`, `getEachAsync`, `withTransactionAsync` (**no exclusiva**) y `withExclusiveTransactionAsync` (abre **otra conexión**, así que `PRAGMA foreign_keys` no se hereda). También `backupDatabaseAsync`, `serializeAsync`, `addDatabaseChangeListener` (requiere `enableChangeListener`) y la opción `useNewConnection`. Plugin de configuración con `useSQLCipher` y `enableFTS` (`true` por defecto). **No** trae `useLiveQuery` propio (Drizzle sí lo ofrece). Se quitó libSQL en SDK 58 | https://docs.expo.dev/versions/latest/sdk/sqlite/ · fuente del paquete npm `expo-sqlite@58.0.18` · https://orm.drizzle.team/docs/connect-expo-sqlite |
| Ubicación del archivo (expo-sqlite) | Android: `filesDir/SQLite/`; iOS: `Documents/SQLite/` (`defaultDatabaseDirectory`) | Fuente del paquete `expo-sqlite@58.0.18` (`SQLiteModule.kt`, `SQLiteModule.swift`) |
| EAS Build/Submit/Update | `appVersionSource: "remote"` + `autoIncrement` recomendados. EAS Update requiere un `runtimeVersion` compatible (políticas `appVersion` y `fingerprint`). Plan Free: 15 compilaciones Android + 15 iOS al mes y 1.000 MAU de Update. Starter: 19 USD/mes con 45 USD de crédito. Production: 199 USD/mes | https://docs.expo.dev/build-reference/app-versions/ · https://docs.expo.dev/eas-update/runtime-versions/ · https://expo.dev/pricing |
| Pruebas | Expo documenta **Jest** (`jest-expo` 58.0.16) y React Native Testing Library (`@testing-library/react-native` 14.1.1). Para E2E, documenta **Maestro** en EAS Workflows (`type: maestro`) | https://docs.expo.dev/develop/unit-testing/ · https://docs.expo.dev/eas/workflows/examples/e2e-tests/ |
| Maestro y modo avión | `setAirplaneMode: enabled/disabled` funciona **solo en Android**: el simulador iOS no tiene modo avión | https://docs.maestro.dev/api-reference/commands/setairplanemode |
| `node:sqlite` | Estabilidad 1.2 (release candidate) según la documentación de Node v26.15.0. Disponible sin bandera desde 22.13 | https://nodejs.org/api/sqlite.html |
| TanStack Query | `networkMode` vale `'online'` por defecto, por lo que pausa las consultas sin red; con `'always'` ignora el estado de red | https://tanstack.com/query/latest/docs/framework/react/guides/network-mode |
| Protección del SO | iOS: clase por defecto *Complete until first user authentication*. Android: cifrado basado en archivos (FBE) obligatorio en dispositivos nuevos con Android 10+ | https://developer.apple.com/documentation/uikit/encrypting-your-app-s-files · https://source.android.com/docs/security/features/encryption |
| Android Auto Backup | Incluye `getFilesDir()` por defecto. Cuota de 25 MB por app; si se supera, **no** se respalda. Durante el respaldo la app corre en modo restringido (Android ≤ 15 siempre) | https://developer.android.com/identity/data/autobackup |

Versiones de librerías de gráficas: ver §6. **Sin verificar** (no se citan números): tamaños de binario, rendimiento real en dispositivos y SQLite incluido en `better-sqlite3`. Todo eso se mide en M0.

---

## 1. Vista general y principios

```
┌───────────────────────────────────────────────────────────────┐
│ app/  (Expo Router: pantallas y navegación)                   │
│   └─ usa ─► src/ui  (componentes, gráficas, hooks de consulta)│
├───────────────────────────────────────────────────────────────┤
│ src/application  (casos de uso: registrar, editar, borrar…;   │
│                   orquestan dominio + puertos; invalidación)  │
├───────────────────────────────────────────────────────────────┤
│ src/domain  (TS puro: tipos, dinero, validación, cálculo,     │
│              MovementFilter, puertos/interfaces)              │
├───────────────────────────────────────────────────────────────┤
│ src/data  (adaptadores: SQLite [expo-sqlite | better-sqlite3],│
│            repositorios, SQL, migraciones) · src/fixtures     │
└───────────────────────────────────────────────────────────────┘
          Dependencias: hacia abajo → solo hacia src/domain
```

Principios:

- **P-01 Offline-first total (D-16).** El MVP no tiene código de red. La app funciona igual en modo avión, y ninguna pantalla espera a la red.
- **P-02 Dominio puro (D-18).** `src/domain` no importa React, React Native, Expo ni SQLite, y no lee el reloj: la fecha "hoy" llega como parámetro (D-10). Es determinista y se prueba en Node.
- **P-03 Una sola fuente de verdad (D-11).** El panel y el historial usan el mismo `MovementFilter` y el mismo compilador de filtro a SQL. Ambos producen sus cifras con la misma función pura de dominio, `summarize` (ver §3.3).
- **P-04 Cifras derivadas (D-12).** Saldos y agregados no se persisten como verdad. Cualquier caché se invalida tras cada escritura y se puede comprobar contra un recálculo completo.
- **P-05 Dinero exacto (D-01, D-02).** Los montos son enteros en unidades menores, con un tipo de marca (*branded*) `MinorUnits`. Las sumas pasan por `addMinor`, que lanza `AmountOverflow` fuera de `Number.MAX_SAFE_INTEGER`. Nunca se usa `float`.
- **P-06 Persistencia detrás de puertos.** La UI y los casos de uso solo conocen interfaces. Hay tres implementaciones: SQLite en el dispositivo, SQLite en Node para pruebas y memoria (fixtures).
- **P-07 Integridad primero.** Las escrituras son transaccionales; hay claves foráneas y `CHECK` en el esquema; las migraciones van solo hacia adelante, con respaldo previo.
- **P-08 Accesibilidad estructural (D-20).** Cada gráfica se construye a partir de un modelo de datos que también alimenta una tabla accesible, así que la tabla no es un añadido posterior.

---

## 2. Estructura de carpetas y reglas de dependencia

> **Nota de implementación (2026-12-10):** la plantilla oficial de Expo SDK 58 coloca las rutas de Expo Router en `src/app/`, no en `app/`. Se adopta esa convención: donde este documento dice `app/`, léase `src/app/`. Las pantallas de dominio van en `src/features/<área>/` y se montan desde `src/app/`.

```
finance-girl/
├─ app/                          # Expo Router (solo pantallas; sin SQL ni cálculo)
│  ├─ _layout.tsx                # bootstrap: abrir BD, migrar, proveedores
│  ├─ (tabs)/_layout.tsx
│  ├─ (tabs)/index.tsx           # Panel (PAN-01..05)
│  ├─ (tabs)/history.tsx         # Historial (BUS-01..03); filtro en parámetros de URL
│  ├─ (tabs)/accounts.tsx        # Cuentas (CTA-01..05)
│  ├─ (tabs)/settings.tsx        # Datos y privacidad (DAT-02, DAT-03)
│  ├─ movement/new.tsx           # modal de registro (MOV-01..04)
│  ├─ movement/[id].tsx          # detalle/edición (MOV-05, MOV-06)
│  ├─ account/new.tsx · account/[id].tsx
│  ├─ categories.tsx · merchants.tsx · institutions.tsx
│  └─ onboarding/…               # DAT-04
├─ src/
│  ├─ domain/                    # TS puro (tsconfig propio, sin tipos de RN/DOM)
│  │  ├─ money/                  # MinorUnits, CurrencyCode, ISO 4217, parseo de entrada (D-03)
│  │  ├─ model/                  # Account, Movement (unión discriminada por tipo), Category…
│  │  ├─ filter/                 # MovementFilter, normalización, codec canónico
│  │  ├─ calc/                   # balances, summarize, buckets, porcentajes (mayor resto)
│  │  ├─ validation/             # reglas D-02..D-06, D-09, D-13, D-15 → Result<T, DomainError>
│  │  ├─ ports/                  # interfaces de repositorio y UnitOfWork (solo tipos)
│  │  └─ errors.ts
│  ├─ application/               # casos de uso; invalidación de consultas (sin RN)
│  ├─ data/
│  │  ├─ driver/                 # SqlDriver: expo-sqlite (app) | better-sqlite3 (pruebas)
│  │  ├─ sql/                    # compileFilter(), consultas, mapeo fila↔modelo
│  │  ├─ repositories/           # Sqlite*Repository implementan src/domain/ports
│  │  ├─ migrations/             # 0001_init.ts, 0002_….ts + runner
│  │  └─ bootstrap.ts            # abrir, PRAGMAs, migrar, respaldo previo
│  ├─ fixtures/                  # InMemory*Repository + generador determinista de datos
│  ├─ ui/                        # componentes, theme, charts/, hooks de consulta
│  ├─ remote/                    # Supabase: cliente, Auth, RPC de sincronización, SyncRunner (D-21)
│  ├─ platform/                  # pegamento de la raíz: adaptadores remote→features, CSV/ZIP, wiring del teléfono
│  ├─ lib/                       # utilidades genéricas sin dominio (logger local, mutex)
│  └─ composition.tsx            # raíz de composición: arranque asíncrono; elige SQLite+Supabase o fixtures
├─ test/                         # pruebas de integración (data), fixtures de BD por versión
├─ .maestro/                     # flujos E2E
└─ docs/
```

### 2.1 Reglas de dependencia

| Capa (desde) | Puede importar | No puede importar |
|---|---|---|
| `src/domain` | solo `src/domain` | `react`, `react-native`, `expo*`, `expo-sqlite`, `@/data`, `@/ui`, `@/application`, `@/fixtures`, `app/` |
| `src/application` | `domain`, `lib` | `react-native`, `expo*`, `data` concreto (recibe puertos por inyección) |
| `src/data` | `domain`, `lib`, `expo-sqlite` (solo en `data/driver/expo`) | `ui`, `app/`, `application` |
| `src/fixtures` | `domain`, `lib` | `data`, `ui`, `app/` |
| `src/platform` | `domain`, `data`, `remote`, tipos de `features`, Expo | `app/` (solo lo importa `composition.tsx`, con `import()` diferido para `device.ts`) |
| `src/ui` | `domain` (tipos y formato), `application`, `lib`, RN/Expo | `data` (excepto vía `composition.ts`), SQL |
| `app/` | `ui`, `application`, `composition.ts` | `data/**` directo, `expo-sqlite` |

Cómo se hacen cumplir (las tres capas se aplican juntas):

1. **Compilador:** `src/domain/tsconfig.json` usa `"types": []` y `lib: ["ES2023"]`, sin `dom` ni tipos de RN. Un import de RN en el dominio no compila. CI ejecuta `tsc -p src/domain`.
2. **ESLint** (flat config): se aplica `no-restricted-imports` en `src/domain/**` (patrones `react*`, `expo*`, `@/data/**`…) y se prohíben `Date.now`/`new Date()` sin argumentos mediante `no-restricted-syntax`. `import/no-restricted-paths` cubre las zonas de la tabla. Da retroalimentación en el editor.
3. **dependency-cruiser** (18.x) en CI: es la regla autoritativa; también detecta ciclos y dependencias huérfanas. El job falla ante cualquier violación.

---

## 3. Contrato entre capas

### 3.1 Tipos núcleo (en `src/domain`, resumen)

```ts
type MinorUnits = number & { readonly __brand: 'MinorUnits' }; // entero seguro (D-01, D-02)
type CurrencyCode = string & { readonly __brand: 'CurrencyCode' }; // ISO 4217
type CivilDate = string & { readonly __brand: 'CivilDate' };      // 'YYYY-MM-DD' (D-10)
type MovementType = 'income' | 'expense' | 'refund' | 'transfer';  // D-04

// Contrato canónico y semántica: DATA-MODEL §5 (C-07). Copia de referencia:
interface MovementFilter {                 // D-11
  readonly dateFrom: CivilDate | null;     // inclusivo; null = sin límite
  readonly dateTo: CivilDate | null;       // inclusivo; null = sin límite
  readonly accountIds: readonly AccountId[] | null;     // transfer coincide por origen O destino
  readonly transferScope: TransferScope | null;         // entradas/salidas de las cuentas filtradas
  readonly categoryIds: readonly (CategoryId | null)[] | null; // null en la lista = "sin categoría"
  readonly merchantIds: readonly (MerchantId | null)[] | null; // null en la lista = "sin comercio"
  readonly types: readonly MovementType[] | null;
  readonly currencies: readonly CurrencyCode[] | null;
  readonly text: string | null;            // normalizado (D-13)
}

interface Bucket {                           // unidad mínima de agregación
  readonly currency: CurrencyCode;
  readonly type: MovementType;
  readonly key: BucketKey;                   // p. ej. { categoryId } | { month } | {}
  readonly sum: MinorUnits;                  // Σ amount (positivo, D-04)
  readonly count: number;                    // nº de movimientos (frecuencia, D-06)
}
```

`normalizeFilter()` produce una forma canónica: listas ordenadas y sin duplicados, y texto normalizado. `encodeFilter()`/`decodeFilter()` la serializan a parámetros de ruta versionados (`v=1&from=…&to=…&acc=…`). Así, "tocar cifra → historial" (PAN-05) es una navegación con el filtro exacto.

### 3.2 Puertos (interfaces de repositorio)

```ts
interface MovementRepository {
  page(filter: MovementFilter, cursor?: MovementCursor, limit?: number): Promise<Page<Movement>>;
  buckets(filter: MovementFilter, groupBy: readonly BucketDimension[]): Promise<Bucket[]>;
  getById(id: MovementId): Promise<Movement | null>;
  refundableRemaining(expenseId: MovementId): Promise<MinorUnits>;   // D-06
  insert(m: Movement): Promise<void>;
  update(m: Movement): Promise<void>;
  delete(id: MovementId): Promise<DeletedMovementSnapshot>;          // para "deshacer" (D-12)
  restore(s: DeletedMovementSnapshot): Promise<void>;
}
interface AccountRepository {
  list(opts?: { includeArchived?: boolean }): Promise<Account[]>;
  getById(id: AccountId): Promise<Account | null>;
  insert(a: Account): Promise<void>;
  update(a: Account): Promise<void>;
  setArchived(id: AccountId, archived: boolean): Promise<void>;     // D-09
  delete(id: AccountId): Promise<void>;          // error AccountHasMovements (D-09)
  balanceBuckets(asOf: CivilDate): Promise<AccountBalanceBucket[]>;  // D-07
}
interface CategoryRepository { /* list, insert, rename, setArchived (D-13) */ }
interface MerchantRepository { /* search(prefix), findOrCreate(normalizedName), rename, merge (MOV-08) */ }
interface InstitutionRepository { /* CRUD (D-14) */ }
interface SettingsRepository { /* moneda por defecto, onboarding (DAT-04) */ }

interface UnitOfWork {                         // toda escritura pasa por aquí
  run<T>(work: (repos: Repositories) => Promise<T>): Promise<T>;   // una transacción SQL
}
```

Reglas del contrato:

- Los casos de uso validan con funciones de dominio, como `validateMovement(input, ctx) → Result`, **dentro** de `UnitOfWork.run`. Las lecturas que valida (saldo reembolsable, moneda de cuentas, cuenta archivada) se hacen en la misma transacción, lo que evita carreras.
- El esquema repite las invariantes baratas como segunda línea de defensa, por ejemplo: `CHECK(amount BETWEEN 1 AND 999999999999)`, `CHECK(type <> 'transfer' OR counter_account_id IS NOT NULL AND counter_account_id <> account_id)` y FK hacia cuentas, categorías y comercios.
- Los errores son una unión tipada `DomainError` (`AmountOverflow`, `CurrencyMismatch`, `RefundExceedsOriginal`, `AccountHasMovements`, `InvalidAmountPrecision`, …), y la UI los traduce.
- Hay **una suite de pruebas de contrato por puerto** (`describeMovementRepositoryContract(factory)`) que se ejecuta contra `InMemory*` y contra `Sqlite*` (ver §7). Garantiza que los fixtures y la persistencia real se comportan igual.

### 3.3 Cálculo del panel — decisión

**Decisión: el SQL pre-agrega en *buckets* y el dominio combina con la misma función pura que usa el historial.**

- `compileFilter(filter) → { where, params }` (en `src/data/sql`) es el **único** traductor de `MovementFilter` a SQL. Lo usan tanto `page()` (lista del historial) como `buckets()` (panel y totales del historial).
- `buckets()` ejecuta `SELECT currency, type, <dimensiones>, SUM(amount), COUNT(*) … WHERE <filtro> GROUP BY …`. Las sumas son exactas porque SQLite usa INTEGER de 64 bits. Para no perder precisión al cruzar a JS, la consulta incluye `SUM(amount) > 9007199254740991 AS overflow`. Si alguna fila trae `overflow = 1`, el adaptador lanza `AmountOverflow` (D-02).
- Del lado del dominio, `summarize(buckets) → PeriodSummary` calcula ingresos, gastos brutos, reembolsos, gastos netos y flujo neto **por moneda** (D-07, D-06), con `addMinor` vigilando el desbordamiento. Para el historial se aplica la misma función sobre `movements.map(toBucket)`: un movimiento es un bucket con `count = 1`. Por construcción, el panel y la lista usan la misma función y el mismo filtro (D-11).
- Saldos (D-07): `balanceBuckets(asOf)` suma los efectos por cuenta con `UNION ALL` del lado origen y del lado destino de las transferencias. `computeBalances(accounts, buckets)` en el dominio añade el saldo inicial y agrupa el combinado por moneda, incluyendo las archivadas (D-09).
- **Oráculo:** `src/domain/calc/reference.ts` contiene `referenceSummary(movements, filter)`, una implementación directa sobre la lista completa, sin SQL. Las pruebas de propiedades (§7) verifican, para datos y filtros aleatorios, que `summarize(sqlBuckets(f))` = `referenceSummary(all, f)` = `summarize(page*(f).map(toBucket))`.

Justificación:

- **Consistencia:** hay un solo compilador de filtro, una sola función de combinación y un oráculo verificado por propiedades. La regla "la suma de la lista iguala la cifra" (D-11) queda probada.
- **Rendimiento:** con ~50.000 movimientos, el saldo y la evolución mensual tocan todo el historial. Traer 50k filas a JS en cada recálculo cruza el puente nativo con cientos de miles de valores. Agregar en SQLite con índices devuelve decenas o cientos de filas. **Hay que medirlo en M0**: si traer todo y agregar en JS cumple el presupuesto con margen 2×, se puede simplificar, pero el diseño por buckets se mantiene como opción por defecto.

Índices iniciales: `(occurred_on, created_at, id)`, `(account_id, occurred_on)`, `(counter_account_id, occurred_on)`, `(category_id, occurred_on)`, `(merchant_id, occurred_on)` y `(refund_of_id)`. El historial se pagina con *keyset* `ORDER BY occurred_on DESC, created_at DESC, id DESC` (D-10, más `id` como desempate). La búsqueda por texto usa `LIKE` sobre columnas normalizadas; FTS5 está disponible (`enableFTS` por defecto) y se usará solo si el benchmark lo exige.

**Presupuesto de rendimiento** (build *release*, dispositivo Android de gama baja de referencia elegido en M0, conjunto sintético determinista de 50.000 movimientos, 5 años, 8 cuentas, 2 monedas, 40 categorías y 500 comercios):

| Métrica | Objetivo (p95, 20 ejecuciones) |
|---|---|
| Panel del mes (resumen + 3 gráficas) tras escritura | ≤ 300 ms |
| Primera página del historial (50 filas) | ≤ 150 ms |
| Desplazamiento del historial | ≥ 55 fps de media, ≤ 5 % de cuadros > 32 ms |
| Arranque en frío hasta panel interactivo | ≤ 2,0 s |
| Guardar movimiento (transacción + invalidación) | ≤ 100 ms |

---

## 4. Almacenamiento

### 4.1 Apertura y configuración

- El archivo es `finance-girl.db` en `defaultDatabaseDirectory`: `filesDir/SQLite/` en Android y `Documents/SQLite/` en iOS.
- PRAGMAs al abrir, en este orden: `journal_mode = WAL`, `foreign_keys = ON`, `synchronous = FULL` (se prioriza la durabilidad, porque las escrituras manuales son poco frecuentes; se revisa en M3 por la importación masiva) y `busy_timeout = 5000`. Al iniciar en desarrollo se verifica con `PRAGMA foreign_keys` que la opción quedó activa.
- **Dos conexiones** (opción `useNewConnection: true`):
  - **writer**: tiene FK activadas, y todas las escrituras se serializan con un mutex de promesas (`src/lib/mutex`) y `withTransactionAsync` dentro del mutex.
  - **reader**: usa `PRAGMA query_only = ON` y atiende todas las lecturas de la UI. En WAL ve la última instantánea confirmada, así que nunca lee datos sin confirmar de una transacción en curso.
- Motivo: `withTransactionAsync` **no es exclusiva**, y otra consulta asíncrona en la misma conexión puede intercalarse. `withExclusiveTransactionAsync` abre otra conexión que **no hereda** `PRAGMA foreign_keys` (documentación de Expo). Además, `PRAGMA foreign_keys` no se puede cambiar dentro de una transacción. El mutex más la conexión dedicada resuelven ambas cosas. Hay que validarlo en el spike de M0 (prueba de estrés de escrituras concurrentes desde la UI).

### 4.2 Transacciones

- **Transferencia (D-04):** es una sola fila, insertada en una transacción junto con las validaciones (misma moneda, origen ≠ destino, cuentas no archivadas para movimientos nuevos).
- **Edición (D-12):** se lee, valida y actualiza en la misma transacción. Si cambia el monto de un gasto con reembolsos enlazados, se revalida `refundableRemaining` en la misma transacción.
- **Borrado (D-12):** en una transacción se desenlazan los reembolsos (`refund_of_id = NULL`) y se borra la fila. Se devuelve un `DeletedMovementSnapshot`, con los IDs de reembolsos desenlazados, para "deshacer", que restaura todo en otra transacción.

### 4.3 Migraciones

- `src/data/migrations/NNNN_<nombre>.ts` exporta `{ version: N, up(tx), foreignKeysOff?: boolean }`. Las versiones son consecutivas, y la v1 es el esquema inicial.
- Algoritmo del runner, al arrancar y antes de mostrar la UI:
  1. Leer `PRAGMA user_version`.
  2. Si es **mayor** que la última versión conocida (BD de una versión más nueva de la app, p. ej. tras restaurar un respaldo), **no tocar nada**: abrir en solo lectura y mostrar la pantalla "Actualiza la app".
  3. Si es **menor**, tomar un **respaldo previo** con `backupDatabaseAsync` a `SQLite/backups/finance-girl.pre-v{N}.db`, conservando los 2 más recientes.
  4. Ejecutar cada migración pendiente en **su propia transacción**, con `PRAGMA user_version = N` dentro de ella. Las migraciones que reconstruyen tablas (procedimiento de 12 pasos de SQLite) declaran `foreignKeysOff`: el runner desactiva FK **fuera** de la transacción y, antes de confirmar, ejecuta `PRAGMA foreign_key_check`.
  5. Tras migrar, ejecutar `PRAGMA quick_check` y `foreign_key_check`. Si falla, restaurar el respaldo y mostrar un error recuperable con la opción "exportar CSV" desde el respaldo.
- **Solo hacia adelante.** No hay `down`; la reversión consiste en restaurar el respaldo previo. Una migración publicada es inmutable, y un error se corrige con una migración nueva.
- **Pruebas:** en cada versión publicada se guarda `test/fixtures/db/v{N}.sqlite`, generada con datos representativos que incluyen EJ-01. En CI se migra cada fixture hasta la última versión y se comprueba que (a) el esquema normalizado de `sqlite_schema` es idéntico al de una BD creada desde cero; (b) los saldos y resúmenes del dominio coinciden con los esperados; (c) `foreign_key_check` y `quick_check` están limpios.
- Los respaldos previos pueden duplicar el tamaño en disco y afectar a la cuota de Auto Backup (§4.4). Por eso se excluyen del respaldo del SO y se borran tras 7 días o tras la siguiente migración correcta. El mecanismo concreto de exclusión (reglas `dataExtractionRules`/`fullBackupContent` mediante un plugin de configuración en Android; atributo de exclusión en iOS) **está por verificar en M0**.

### 4.4 Respaldo del sistema operativo (D-17, solo lo técnico)

- **Android Auto Backup:** `filesDir` entra por defecto, así que se respaldan `finance-girl.db`, `-wal` y `-shm`. Durante el respaldo la app corre en modo restringido, sin actividad principal (en Android ≤ 15 siempre), lo que reduce el riesgo de copiar el archivo a mitad de una escritura. Para minimizar el contenido pendiente en el WAL, la app ejecuta `PRAGMA wal_checkpoint(TRUNCATE)` al pasar a segundo plano (`AppState`). La **cuota es de 25 MB**: si la BD la supera, Android deja de respaldar en silencio. En M0 se mide el tamaño del archivo con 50k movimientos y se informa a Frente 4.
- **iOS:** `Documents/` entra en el respaldo de iCloud del dispositivo y en las transferencias entre dispositivos. No se usan elementos de Keychain ligados al dispositivo para los datos (ver §4.5).
- **Restauración:** la BD restaurada puede tener un esquema anterior (el runner la migra) o posterior (regla 2 de §4.3). La app no debe asumir que la BD restaurada es coherente: al abrir siempre se ejecuta `quick_check`.
- Las garantías, condiciones de usuario y comunicación las define [RELEASE](RELEASE.md).

### 4.5 Cifrado en reposo — recomendación para MVP

| Opción | Pros | Contras |
|---|---|---|
| A. Protección del SO (sandbox + iOS Data Protection por defecto + Android FBE) | Cero código; no hay llave que perder; compatible con el respaldo del SO y su restauración | No protege frente a un dispositivo desbloqueado y comprometido |
| B. SQLCipher vía `expo-sqlite` (`useSQLCipher: true`, `PRAGMA key`) | Soporte oficial en el plugin; protege el archivo extraído | Gestión de llaves (Keychain/Keystore): si la llave no viaja con el respaldo, **la BD restaurada es ilegible**, lo que rompe D-17. Si el binario no incluye SQLCipher, `PRAGMA key` **no falla** (hay que verificar con `PRAGMA cipher_version`). Implica compilación, rendimiento y posible declaración de cifrado ante las tiendas |

**Recomendación: opción A en el MVP.** Motivos: no hay servidor ni credenciales; la amenaza principal (robo del dispositivo bloqueado) ya está cubierta por el SO; y SQLCipher pone en riesgo el único mecanismo de recuperación del MVP. El adaptador queda preparado para migrar: el `bootstrap` admite una llave opcional, y `sqlcipher_export` permite convertir una BD existente.

Condiciones para pasar a B: un requisito de Frente 4 o de una tienda o regulación, un bloqueo de app con biometría que exija proteger datos ya descifrados, o la llegada de M3/M4 con un respaldo propio que pueda transportar la llave de forma segura.

---

## 5. Estado, datos en la UI y navegación

**Decisión: TanStack Query como caché de lecturas, más invalidación explícita tras cada escritura confirmada.**

| Opción | Evaluación |
|---|---|
| TanStack Query (v5) | Elegida. Aporta caché por clave, deduplicación, estados de carga y error, y `invalidateQueries` por prefijo. Configuración obligatoria: `networkMode: 'always'` (por defecto pausaría consultas sin red), `staleTime: Infinity`, `retry: false` y `refetchOnWindowFocus: false` |
| Hooks propios | Menos dependencias, pero habría que reimplementar caché, deduplicación y carreras; no compensa |
| `useLiveQuery` | Expo-sqlite no lo trae; existe en Drizzle (requiere `enableChangeListener` y añadir un ORM). Se descarta: re-ejecuta las consultas ante cualquier cambio, acopla la UI al SQL y rompe la separación por puertos |
| `addDatabaseChangeListener` | Emite un evento por fila (en una importación de M3 serían miles). Solo se usa en desarrollo como verificación de que toda escritura invalidó lo debido |

- Claves de consulta: `['movements', 'page', canonicalFilter]`, `['buckets', canonicalFilter, groupBy]`, `['balances', asOf]`, `['accounts']`, `['categories']`, `['merchants', prefix]`.
- Cada caso de uso de `src/application` devuelve un `ChangeSet` (entidades tocadas), y `invalidateFor(changeSet)` invalida por prefijo. Por ejemplo, cualquier escritura de movimiento invalida `movements`, `buckets` y `balances`. La invalidación ocurre **después** del `COMMIT`.
- Estado de UI (formularios, modales): estado local de React. No se usa un store global en el MVP. El **filtro activo vive en la URL** (Expo Router search params, codec de §3.1), así que el historial con filtro es enlazable y restaurable.
- Navegación: pestañas Panel / Historial / Cuentas / Ajustes; el registro de movimiento es un modal; rutas tipadas activadas. Cada ruta exporta `ErrorBoundary`. El `_layout` raíz bloquea la UI hasta terminar `bootstrap` (abrir la BD y migrar) y muestra pantallas de error recuperables.
- Listas: `FlatList` con *keyset pagination*. Si no se alcanza el presupuesto de §3.3, se evalúa FlashList en M0.

---

## 6. Gráficas — plan del spike (M0)

> **Resultado:** [ADR 0003](adr/0003-graficas.md) adopta C3 (`react-native-svg` con geometría propia). C1 queda descartada por K1 (sus dependencias de Skia no encajan con Expo SDK 58). Las mediciones en dispositivo de §6.3 (K2, K3, K6) quedan como condición de verificación del ADR.

La decisión queda diferida al spike (D-18). Duración máxima: **5 días hábiles**. Entregable: `docs/adr/0003-graficas.md` con mediciones y la matriz rellenada.

### 6.1 Candidatas (datos del registro npm y repositorios, consultados el 2026-12-10)

| ID | Candidata | Datos verificados | Alerta |
|---|---|---|---|
| C1 | `victory-native` (antes "XL"; Skia + Reanimated + d3) | 44.0.0 (2026-12-01), MIT, mantenido por Nearform. Requiere RN ≥ 0.79 con New Architecture, `react-native-skia` ≥ 2.15.5 < 3, Reanimated ≥ 4.1.7, Worklets ≥ 0.7, Gesture Handler 2–3 | Expo SDK 58 recomienda `@shopify/react-native-skia` **2.14.0**, mientras que victory-native ≥ 43 declara como dependencia par el paquete **`react-native-skia`** (otro nombre) ≥ 2.15.5. La 42.x declaraba `@shopify/react-native-skia` ≥ 2.6 < 3. **El spike debe resolver qué combinación instala sin conflictos.** La documentación no menciona accesibilidad |
| C2 | `react-native-gifted-charts` (SVG vía `react-native-svg`) | 1.4.83 (2026-11-17), MIT, instalación con Expo documentada. Barras, horizontales, apiladas, líneas, áreas, pie/donut | La documentación no menciona accesibilidad; mantenedor principal único |
| C3 | `react-native-svg` (15.16.2) + `d3-scale`/`d3-shape` a medida | Control total de `accessibilityLabel` por elemento, foco y tamaños táctiles | Mayor esfuerzo; animaciones y gestos propios |
| C4 | `@wuba/react-native-echarts` 3.1.1 (2026-07-06) + `echarts` 6.1.0 (Apache-2.0); renderizador Skia o SVG | Tocar, arrastrar y hacer zoom | La licencia figura como MIT en npm y como Apache-2.0 en GitHub (por aclarar). Probable mayor tamaño de bundle; no documenta Expo, New Architecture ni accesibilidad |

### 6.2 Escenarios de prueba

Hay que implementar en cada candidata, en un *development build* del SDK 58 (sin eject):

- **G1** evolución mensual (PAN-02): 12 meses de ingresos frente a gastos netos.
- **G2** por categoría (PAN-03): barras horizontales con 20 categorías; versión apilada de 12 meses × 20 categorías (240 segmentos).
- **G3** ranking de comercios (PAN-04) con alternancia importe/frecuencia.
- Las tres en una pantalla con desplazamiento, y tocar → profundizar (PAN-05).

Dispositivos físicos: un Android de gama baja y uno de gama media (modelos concretos fijados al inicio de M0) y un iPhone del extremo inferior soportado por iOS 16.4+. Las mediciones se hacen en build *release*.

### 6.3 Criterios y umbrales

| # | Criterio | Umbral / medición | Tipo |
|---|---|---|---|
| K1 | Compatibilidad Expo | Se instala con `npx expo install`; `npx expo-doctor` limpio; funciona con New Architecture; solo plugins de configuración, sin editar `android/`/`ios/` a mano | Eliminatorio |
| K2 | Android + iOS | G1–G3 se renderizan correctamente en los 3 dispositivos físicos | Eliminatorio |
| K3 | Rendimiento | Primer render de G2 apilado ≤ 250 ms (p95); cambio de período ≤ 150 ms; desplazamiento con las 3 gráficas ≥ 55 fps de media y ≤ 5 % de cuadros > 32 ms (`adb shell dumpsys gfxinfo` / Instruments); memoria adicional ≤ 50 MB | Peso 25 % |
| K4 | Accesibilidad | 3 = cada barra o segmento enfocable con TalkBack/VoiceOver y etiqueta del tipo "Marzo, gastos 1.234,00 XXX"; 2 = etiqueta resumen por gráfica + tabla alternativa; 0 = no expone nada. Texto al 200 % sin solapes (o degradación a tabla); contraste ≥ 3:1 en objetos gráficos (WCAG 1.4.11); sin información solo por color (D-20) | Peso 25 %; mínimo 2 |
| K5 | Interacción | Callback al tocar con el dato; área efectiva ≥ 44 pt / 48 dp (o fila de la leyenda o tabla tocable); de toque a navegación ≤ 100 ms | Peso 15 % |
| K6 | Tamaño | Incremento del APK release arm64 y del IPA frente a la app base: ≤ 3 MB → 3 pts; 3–8 MB → 2; 8–15 MB → 1; > 15 MB → 0 | Peso 10 % |
| K7 | Mantenimiento | Versión en los últimos 6 meses; soporte del último SDK de Expo en ≤ 6 semanas (histórico); más de un mantenedor activo | Peso 15 % |
| K8 | Licencia | MIT/Apache-2.0/ISC/BSD; copyleft → descartada | Eliminatorio |
| K9 | Esfuerzo | G1–G3 implementadas en ≤ 1,5 días cada una | Peso 10 % |

### 6.4 Matriz y criterio de salida

Puntuación de 0 a 3 por criterio ponderado; total = Σ(peso × puntuación) / 3, sobre 100.

| Candidata | K1 | K2 | K8 | K3 | K4 | K5 | K6 | K7 | K9 | Total |
|---|---|---|---|---|---|---|---|---|---|---|
| C1 | | | | | | | | | | |
| C2 | | | | | | | | | | |
| C3 | | | | | | | | | | |
| C4 | | | | | | | | | | |

- **Gana** la candidata de mayor total entre las que superan los eliminatorios, con K3 ≥ 2 y K4 ≥ 2 **en ambas plataformas**. Si la diferencia es < 5 puntos, se desempata por K4 y después por K7.
- Si ninguna cumple, se adopta C3 como alternativa por defecto.
- Si C3 tampoco cumple K3, se activa la condición R1 de [ADR 0001](adr/0001-stack-movil.md#condiciones-de-revisión).
- Sea cual sea la ganadora, la **tabla accesible** de cada gráfica se implementa con componentes RN propios a partir del mismo modelo de datos (D-20), y las gráficas se envuelven en `src/ui/charts/` con una interfaz propia (`BarChartModel`). Así, cambiar de librería no toca las pantallas.

---

## 7. Estrategia de pruebas

```
            ┌──────────┐  E2E Maestro (≈10–15 flujos críticos)
           ┌┴──────────┴┐ Componentes RNTL (pantallas clave, a11y)
          ┌┴────────────┴┐ Integración data: repos + migraciones en SQLite real (Node)
        ┌─┴──────────────┴─┐ Unitarias + propiedades del dominio (la mayoría)
```

- **Runner: Jest** (decisión). Expo documenta Jest con `jest-expo`, RNTL lo requiere como dependencia par, y tener un solo runner simplifica CI. Vitest se descarta por no estar soportado oficialmente para RN y porque obligaría a mantener dos runners. Se configuran `projects`:
  - `domain` y `application`: `testEnvironment: node`, sin preset de RN.
  - `data`: Node más `better-sqlite3`.
  - `ui`: preset `jest-expo`.
- **Dominio:** los EJ-xx de [DATA-MODEL](DATA-MODEL.md) se transcriben a `src/domain/__fixtures__/examples.ts`, un arreglo tipado `{ id: 'EJ-01', accounts, movements, filter, expected }`, y se ejecutan con `it.each(examples)`. EJ-01 (D-08) es obligatorio desde el primer commit. Si se añade un EJ en DATA-MODEL sin el caso correspondiente, la revisión lo bloquea.
- **Propiedades (fast-check 4.x):**
  - conservación: Σ saldos de una moneda = Σ saldos iniciales + ingresos − gastos netos (las transferencias se cancelan);
  - `summarize` es invariante al orden y asociativo sobre buckets;
  - lista de historial = cifra del panel para cualquier filtro (D-11);
  - el resultado de las operaciones de dinero es siempre un entero seguro, o `AmountOverflow`;
  - los porcentajes por mayor resto suman exactamente 100,0 % (D-03);
  - editar ≡ borrar + crear;
  - un reembolso enlazado nunca supera lo remanente (D-06).
- **Repositorios y migraciones:** se usa `better-sqlite3` (13.x, Node ≥ 22) detrás del mismo puerto `SqlDriver`, un envoltorio asíncrono sobre su API síncrona. Corren la suite de contrato de §3.2 y las pruebas de migración de §4.3. `node:sqlite` se descarta por ahora porque aún es *release candidate*; se reevalúa cuando sea estable, ya que evitaría la compilación nativa en CI. **Límites de paridad con expo-sqlite:**
  - la versión de SQLite puede diferir: expo-sqlite 58.0.18 trae 3.53.3; CI imprime `sqlite_version()` de ambos y falla si `better-sqlite3` es más antiguo que la mínima definida;
  - las banderas de compilación pueden diferir (FTS5, SQLCipher);
  - asíncrono frente a síncrono: no se reproduce el intercalado de `withTransactionAsync`;
  - el comportamiento de dos conexiones con WAL sobre archivo real solo se aproxima;
  - no hay change listeners;
  - el mapeo de tipos difiere en los bordes (enteros > 2^53).

  Para mitigarlo, una ruta de diagnóstico, `app/dev/db-selftest.tsx`, disponible solo si `__DEV__` o en builds del perfil `e2e-test` (variable `EXPO_PUBLIC_E2E`; en `production` redirige al inicio), ejecuta en el dispositivo la misma suite de contrato reducida, y Maestro la lanza en CI de E2E.
- **Componentes:** RNTL 14.x. Se consulta por rol y etiqueta (`getByRole`, `getByLabelText`), no por `testID`, lo que de paso verifica la accesibilidad.
- **E2E: Maestro** (decisión). Expo lo documenta en EAS Workflows, los flujos son YAML legibles y lo sostiene una empresa dedicada. Detox se descarta por su configuración nativa más costosa y su acoplamiento a Jest/gray-box. Flujos mínimos:
  - onboarding;
  - EJ-01 completo vía UI, verificando las cifras del panel;
  - pago de tarjeta;
  - reembolso enlazado;
  - borrar con deshacer;
  - filtro → historial → suma = cifra;
  - **persistencia**: `stopApp` → `launchApp` (sin `clearState`) → datos intactos;
  - **offline**: en Android, `setAirplaneMode: enabled` y repetir el flujo de persistencia. En iOS (el simulador no tiene modo avión) hay una prueba manual en dispositivo físico en el checklist de release, más una regla estática: dependency-cruiser y ESLint prohíben `fetch`/`XMLHttpRequest` y librerías de red en `src/` durante el MVP.
- **Accesibilidad automatizable:**
  - RNTL comprueba `accessibilityRole`/`accessibilityLabel` en controles y elementos de gráficas, así como la existencia de la tabla alternativa;
  - una prueba recorre todos los `Pressable` de cada pantalla y exige etiqueta y tamaño mínimo (estilo ≥ 44/48);
  - Maestro afirma sobre los textos accesibles.
  - Manual por release: Accessibility Scanner (Android) y Accessibility Inspector (Xcode), con texto al 200 %.
- **Cobertura objetivo:**

  | Ámbito | Objetivo |
  |---|---|
  | `src/domain` | ≥ 95 % de ramas y 100 % de líneas en `money/` y `calc/` |
  | `src/application` y `src/data` | ≥ 85 % de líneas |
  | UI | Sin umbral numérico; flujos críticos cubiertos por RNTL y E2E |

  Los umbrales se aplican en CI (`coverageThreshold`).

---

## 8. Calidad y CI

- **TypeScript:** `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noFallthroughCasesInSwitch` y `noPropertyAccessFromIndexSignature`. Se prohíbe `any` explícito (`@typescript-eslint/no-explicit-any: error`).
- **ESLint** (flat config, base `eslint-config-expo` + `typescript-eslint` con tipos) y **Prettier** (formato; sin reglas de estilo en ESLint).
- **GitHub Actions** en cada PR y en `main`, con Node 22 LTS (≥ 22.13, mínimo de Expo SDK 58) y caché de npm. Jobs en paralelo:
  1. `typecheck`: `tsc --noEmit` y `tsc -p src/domain`;
  2. `lint`: `eslint .` y `prettier --check .`;
  3. `deps`: `depcruise src app`;
  4. `test`: `jest --ci --coverage` con los proyectos domain/application/data/ui;
  5. `doctor`: `npx expo-doctor`.

  Para fusionar se exigen los 5 en verde. E2E corre con EAS Workflows (perfil `e2e-test`) de noche y antes de cada release, no en cada PR, para controlar el costo.
- **Perfiles EAS** (`eas.json`):

  | Perfil | Uso |
  |---|---|
  | `development` | `developmentClient: true`, distribución interna |
  | `preview` | Distribución interna para QA, *release-like* |
  | `e2e-test` | APK/.app para Maestro |
  | `production` | `autoIncrement: true` |

  `cli.appVersionSource: "remote"`; EAS Submit solo desde `production`.
- **Versionado:** `version` semver manual en la configuración de la app (MAJOR.MINOR.PATCH, con `MINOR` en cada release funcional). `versionCode`/`buildNumber` los incrementa EAS de forma remota. Se crea una etiqueta git `vX.Y.Z` por envío a tiendas. La versión de esquema de BD (`user_version`) es independiente y aparece en "Acerca de" y en los logs locales.
- **EAS Update: no se usa en el MVP (M1)** y no se instala `expo-updates`. Motivos:
  - el código de migraciones viaja en el bundle JS, y una actualización OTA podría introducir una migración que una versión nativa anterior, o un respaldo restaurado, no espera;
  - un error en la migración de datos locales es el fallo más caro posible y no se puede revertir desde el servidor;
  - añade una conexión de red a una app que presume de no tener red (D-16), lo que exigiría revisar privacidad con Frente 4;
  - el beneficio en el MVP es bajo.

  Se reevalúa en M2 con estas condiciones: política `runtimeVersion: fingerprint`; canales `preview`/`production`; regla de CI que **bloquea `eas update` si cambió `src/data/migrations/`** desde la última build de ese runtime; despliegue gradual; y aprobación de Frente 4.
- **Secretos:** el MVP no tiene backend ni llaves de API. Las credenciales de firma las gestiona EAS (*managed credentials*); `EXPO_TOKEN` va en GitHub Actions Secrets. Nada sensible va en la configuración de la app ni en variables `EXPO_PUBLIC_*`, porque todo lo que esté en el bundle es público. `.env*` está en `.gitignore`.

---

## 9. Observabilidad sin comprometer la privacidad

| Opción | Evaluación |
|---|---|
| Sentry (`@sentry/react-native` 8.x, compatible con Expo) | Da buena visibilidad, pero envía datos a un tercero. Entra en tensión con D-16; solo sería aceptable con aceptación explícita (*opt-in*) y depuración de PII |
| Reportes de las tiendas (Android vitals, fallos en App Store Connect) | No requieren SDK; dependen del consentimiento del usuario a nivel de SO; solo cubren fallos nativos y ANR, no errores JS controlados |
| Log local + envío manual | Sin tráfico de red; el usuario decide qué comparte |

**Recomendación técnica para el MVP:** log local más los reportes de las tiendas. Sentry queda diferido y, si llega, solo como *opt-in*. **La decisión final la toma [RELEASE](RELEASE.md) (Frente 4).**

- **Log local:** búfer circular en la tabla `app_log` (máx. 500 entradas o 1 MB). Registra el nivel, el código `DomainError` o el nombre del error, una pila sin rutas absolutas, la versión de la app, la versión de esquema y la plataforma. **Nunca** registra montos, notas, nombres de comercio o cuenta, ni textos de búsqueda. Lo garantiza un `redact()` con prueba unitaria.
- **Ajustes → "Exportar diagnóstico":** genera un archivo de texto y lo comparte con la hoja nativa. El usuario lo ve antes de enviarlo.
- Los `ErrorBoundary` por ruta registran el error y ofrecen reintentar. Los fallos de `bootstrap` (migración o integridad) tienen su pantalla dedicada, con "exportar CSV" desde el respaldo previo.

---

## 10. Futuro

### 10.1 Cuenta y sincronización con Supabase (M1, D-21)

> Actualizado el 2026-12-10: la sincronización pasa de M4 a M1 por requisito de producto ("si cambio de celular e inicio sesión, no pierdo mi información"). Decisión y alternativas en [ADR 0002](adr/0002-cuenta-y-sincronizacion.md); esquema y protocolo en [DATA-MODEL §12](DATA-MODEL.md#sincronizacion).

- **Capas:**
  - `src/domain/sync/`: TS puro con LWW, orden de aplicación, `validateStore` y las propiedades de convergencia.
  - `src/data/sync/`: `sync_outbox`, `sync_state`, aplicación de lotes en transacción y `defer_foreign_keys`.
  - `src/data/remote/`: cliente Supabase con solo las RPC `push_changes` y `pull_changes`, detrás de un puerto `RemoteSyncPort`, para poder probar con un falso en memoria.
  - `src/features/account/`: pantallas.
- **Autenticación:** `@supabase/supabase-js` con almacenamiento de sesión en `expo-secure-store`, fuera del respaldo del SO. Accesos: código por correo (OTP), Sign in with Apple (`expo-apple-authentication`) y Google (flujo nativo o de navegador, a decidir en B-36).
- **Disparadores:** al arrancar, al volver a primer plano (`AppState`), con *debounce* de 5 s tras escribir y con "Sincronizar ahora". La sincronización corre fuera de la interfaz y, al terminar, invalida las consultas de TanStack Query.
- **Servidor:** proyecto Supabase con migraciones en `supabase/migrations/` versionadas en el repo. RLS en todas las tablas y acceso solo por RPC. Las pruebas usan la CLI de Supabase en local (Docker) en CI.
- **Pruebas:**
  - propiedades del motor: convergencia en cualquier orden, idempotencia, tombstones;
  - integración contra Supabase local;
  - E2E con dos dispositivos (Android → iOS) para EJ-S3.
- **Sigue fuera hasta M4:** cuentas compartidas, cifrado de extremo a extremo y motor dedicado (PowerSync u otro), con las condiciones de revisión del ADR 0002.

### 10.2 Integración bancaria (M4)

- Depende del país (decisión abierta): agregadores u open banking regionales, regulación y consentimiento explícito.
- Requiere backend: las credenciales del agregador no pueden vivir en el dispositivo, así que depende de 10.1 o de un servicio mínimo propio.
- Arquitectura: el proveedor entrega transacciones que entran por **el mismo pipeline de importación de M3** (normalizar → deduplicar por `external_id` + heurística → revisión del usuario → `UnitOfWork`). El dominio no cambia.

---

## 11. Plan de implementación por fases

### Fase A — Estabilizar el contrato de datos y cálculo (M0, bloqueante)

Artefactos del **contrato estable** (`contract-v1`):

1. `src/domain/money`, `model`, `filter`: tipos (`MinorUnits`, `Movement`, `Account`, `MovementFilter`, `Bucket`, `DomainError`) y el codec del filtro.
2. `src/domain/ports`: interfaces de repositorio y `UnitOfWork` (§3.2).
3. `src/domain/calc` y `validation`: `summarize`, `computeBalances`, `referenceSummary`, porcentajes por mayor resto, parseo de entrada (D-03) y validaciones.
4. `src/domain/__fixtures__/examples.ts` con todos los EJ-xx de DATA-MODEL, y las pruebas de propiedades de §7.
5. Esquema SQL v1 (`0001_init.ts`), derivado de DATA-MODEL.
6. La suite de contrato de repositorios y `InMemory*Repository` pasándola.

**Criterio de congelamiento:**

- todos los EJ-xx en verde en CI;
- cobertura del dominio en los umbrales de §7;
- suite de contrato en verde contra InMemory;
- revisión aprobada por Frente 2 (semántica) y Frente 3 (forma);
- etiqueta git `contract-v1`.

A partir de ahí, cualquier cambio en 1–3 o 5 exige un PR con la etiqueta `contract-change`, aprobación de ambos frentes y, si toca el esquema, una migración nueva.

### Fase B — En paralelo, tras `contract-v1`

| Pista | Contenido | Hecho cuando |
|---|---|---|
| B1 Persistencia | `SqlDriver` (expo-sqlite / better-sqlite3), `compileFilter`, `Sqlite*Repository`, runner de migraciones, `bootstrap` con dos conexiones | La suite de contrato está en verde contra SQLite en Node; las pruebas de migración y `db-selftest` pasan en el dispositivo |
| B2 Pantallas | Expo Router y pantallas con `InMemory*Repository` y el generador de fixtures (los mismos puertos); TanStack Query; tablas accesibles | Historias MOV/CTA/BUS/PAN navegables con fixtures; pruebas RNTL en verde |
| B3 E2E | Perfil `e2e-test`, flujos Maestro de §7 contra la build con fixtures y después con SQLite | Flujos EJ-01, persistencia y offline (Android) en verde |
| B4 Spike de gráficas | §6. **Excepción:** puede empezar en paralelo a la Fase A, porque solo depende del proyecto base (coherente con ROADMAP) | ADR 0002 aceptado (o la sección correspondiente del ADR que indique ROADMAP) |
| B5 CI | Jobs de §8 y perfiles EAS | Protección de rama activa |

**Integración (hecha, B-24):** `src/composition.tsx` carga `src/platform/device.ts`, que abre SQLite (`openAppDatabase`) y, si la build trae `EXPO_PUBLIC_SUPABASE_*`, crea Auth + `SyncRunner`; sin esa configuración la app queda en modo solo local. `EXPO_PUBLIC_FIXTURE` (y la web) siguen usando los datos de ejemplo. La UI no cambió. El gate de salida de M0 es el presupuesto de rendimiento de §3.3 medido con 50k movimientos en el dispositivo de referencia.

---

## Discrepancias propuestas al coordinador

Ninguna decisión se ha cambiado en este documento; estas son propuestas o aclaraciones.

1. **D-11, interpretación de "la MISMA función pura".** Se propone ratificar que se cumple con un único compilador de filtro a SQL más la misma función de dominio `summarize` aplicada a buckets (SQL `GROUP BY` para el panel; `toBucket` por movimiento para la lista), verificada contra un oráculo puro con pruebas de propiedades. Agregar en JS sobre 50k filas en cada recálculo es un riesgo de rendimiento (§3.3). Si el coordinador exige la agregación literal en JS sobre movimientos, la decisión depende del benchmark de M0.
2. **D-10, desempate de orden.** `created_at` puede repetirse, por ejemplo en movimientos creados en el mismo milisegundo o importados. Se propone añadir `id` como desempate final (`occurred_on, created_at, id`), necesario para la paginación *keyset*. Lo decide Frente 2 en DATA-MODEL.
3. **D-12 frente a M4.** El borrado definitivo es correcto para el MVP, pero la sincronización futura necesitará tombstones. Se propone dejarlo explícito en ROADMAP/M4 para que nadie asuma que el historial de borrados existe antes.
4. **D-16/D-17, respaldo previo a migrar y cuota de Auto Backup.** El respaldo previo a migración (requisito de este frente) puede duplicar el tamaño y superar la cuota de 25 MB de Android. Se propone que Frente 4 incluya en RELEASE.md la exclusión de `SQLite/backups/` del respaldo del SO y el umbral de tamaño medido en M0.
5. **D-18, "SDK estable vigente".** Hoy es SDK 58, y el SDK 59 ya está publicado como `next` (2026-12-09). Se propone fijar el SDK al iniciar M0 y adoptar una política de actualización: un SDK nuevo se adopta en un hito no de release, como mínimo 4 semanas después de su salida estable y con el spike de gráficas re-ejecutado como prueba de humo.

**Resolución del coordinador (2026-12-10):** D-11 → C-01; orden con `id` → C-02; tombstones → C-03; respaldo y cuota → C-04 y C-16; política de SDK → C-05. Además, el `MovementFilter` de §3 se alinea con DATA-MODEL (C-07) y el empaquetado CSV se resuelve en C-11. Detalle en [DECISIONS.md](DECISIONS.md).
