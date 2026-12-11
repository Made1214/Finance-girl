# TESTING — Pruebas, builds y verificación de publicación

| Campo | Valor |
|---|---|
| Estado | M0 → M1. Flujos E2E escritos contra el contrato de testIDs; pendientes de ejecutar en emulador/simulador cuando existan las pantallas reales |
| Dueño | Frente D — Preparación de pruebas y builds |
| Fecha | 2026-12-10 |
| Tareas | B-12 (Maestro + builds EAS), B-27 (E2E críticos), B-38 (dos dispositivos), configuración técnica de B-29 (respaldo, permisos, privacy manifest) |
| Relacionados | [ARCHITECTURE §7–§8](ARCHITECTURE.md), [RELEASE §3–§6](RELEASE.md), [PRODUCT §11](PRODUCT.md), [DECISIONS](DECISIONS.md) (C-04, C-16, D-17, D-21) |

Fuentes consultadas el 2026-12-10: [eas.json](https://docs.expo.dev/eas/json/), [EAS Workflows: sintaxis](https://docs.expo.dev/eas/workflows/syntax/) y [trabajos predefinidos (Maestro)](https://docs.expo.dev/eas/workflows/pre-packaged-jobs/), [E2E con EAS Workflows](https://docs.expo.dev/eas/workflows/examples/e2e-tests/), [documentación de Maestro](https://docs.maestro.dev), [Android Auto Backup](https://developer.android.com/identity/data/autobackup), [probar respaldo y restauración](https://developer.android.com/identity/data/testingbackup), [privacy manifests en Expo](https://docs.expo.dev/guides/apple-privacy/).

---

## 1. Pirámide de pruebas

| Nivel | Qué cubre | Dónde | Herramienta | Cuándo corre |
|---|---|---|---|---|
| **U** Unitarias y propiedades del dominio | Dinero, cálculos, filtros, validación, sincronización (EJ-xx, CALC-xx, propiedades) | `src/domain/**/__tests__` | Jest (proyecto `domain`) + fast-check | Cada PR (CI `test`) |
| **I** Integración de datos | Repositorios, migraciones y sincronización sobre SQLite real en Node | `src/data/**`, `test/**` | Jest (proyecto `data`) + better-sqlite3 / PGlite | Cada PR |
| **I** Componentes | Pantallas clave con datos de ejemplo; consultas por rol y etiqueta (verifica a11y) | `src/{ui,features,app}/**` | Jest (proyecto `ui`) + RNTL | Cada PR |
| **E** E2E | Flujos críticos en la app compilada (perfil `e2e-test`) | `.maestro/` | Maestro (local o EAS Workflows) | De noche y antes de cada release (no en PR, ARCHITECTURE §8) |
| **E** Dos dispositivos | Teléfono nuevo + iniciar sesión (EJ-S3) | `.maestro/sync/` + `e2e/two-devices.sh` | Maestro CLI con dos dispositivos | Antes de cada release |
| **M** Manual | Lectores de pantalla, texto grande, reducir movimiento, respaldo/restauración del SO, modo avión en iPhone, red | Checklist §7–§8 | Dispositivos físicos | Cada versión candidata |
| Estático | Tipos, lint, capas, formato, configuración de Expo, contrato de testIDs de los flujos | todo el repo | tsc, ESLint, dependency-cruiser, Prettier, expo-doctor, `e2e/validate-flows.mjs` | Cada PR (los 5 jobs de CI) |

## 2. Cómo ejecutar cada nivel

```bash
# Verificación completa (la del brief de implementación)
npx tsc --noEmit && npx eslint . && npm run -s deps && npx jest --ci && npx prettier --check src

# Por nivel
npx jest --selectProjects domain          # U
npx jest --selectProjects data            # I datos
npx jest --selectProjects ui              # I componentes
npm run test:ci                           # todo, con cobertura (umbral de src/domain)
npx expo-doctor                           # configuración y versiones de Expo

# E2E: validación estática sin emulador (YAML, testIDs, categorías semilla, rutas, modo avión)
node e2e/validate-flows.mjs
node --test e2e/maestro-scripts.test.mjs  # scripts JS de Maestro (importes y código por correo)

# E2E en local (Maestro CLI instalado y app del perfil e2e-test instalada en el emulador/simulador)
maestro test .maestro                          # suite completa (flujos de la raíz)
maestro test -e CURRENCY=EUR .maestro/ej01.yaml
maestro test --include-tags=critical .maestro

# E2E en EAS (ver §4.3)
npx eas-cli@latest workflow:run .eas/workflows/e2e.yml

# Dos dispositivos (ver §5)
e2e/two-devices.sh <id-dispositivo-A> <id-dispositivo-B>
```

Recomendación para el coordinador: añadir `node e2e/validate-flows.mjs` al job `lint` de CI (no edito `.github/`). Es rápido y detecta en el PR un testID renombrado que rompería los flujos.

## 3. Builds con EAS (`eas.json`)

`cli.appVersionSource: "remote"`: EAS lleva `versionCode`/`buildNumber`; `version` (semver) se edita a mano en `app.json` (ARCHITECTURE §8). `cli.version: ">= 28.0.0"` (eas-cli 28.2.0 es la vigente). Ningún perfil usa `channel`: no hay `expo-updates` en el MVP (C-19).

| Perfil | Configuración | Uso |
|---|---|---|
| `development` | `developmentClient: true`, `distribution: internal`, `environment: development` | Cliente de desarrollo en dispositivo. **Requiere `expo-dev-client`**, que no está instalado: antes del primer build, `npx expo install expo-dev-client` (decisión del coordinador; el brief prohíbe instalar paquetes) |
| `development-simulator` | `extends: development` + `ios.simulator: true` | Cliente de desarrollo para el simulador de iOS |
| `preview` | `distribution: internal`, `environment: preview`, Android `apk` | QA interna *release-like*, instalable sin tienda |
| `e2e-test` | `distribution: internal`, `withoutCredentials: true`, `env.EXPO_PUBLIC_E2E=1`, Android `apk`, iOS `simulator: true` | Binarios para Maestro (emulador/simulador). `EXPO_PUBLIC_E2E` habilita la ruta de diagnóstico `db-selftest` (ARCHITECTURE §7). No incluye secretos |
| `production` | `distribution: store`, `environment: production`, `autoIncrement: true`, Android `app-bundle` | Tiendas (AAB obligatorio en Play) |

Perfiles de envío (`submit`), según RELEASE §4.3: `internal` (Play pista interna, `completed`), `closed` (Play `alpha`, `completed`) y `production` (Play `production`, `draft`). **Solo se envían builds del perfil `production`.** `ascAppId` (iOS) aún no existe: se añade cuando se cree la app en App Store Connect; hasta entonces `eas submit -p ios` lo pide de forma interactiva.

Las variables de Supabase (URL y clave pública) se definen como variables de entorno de EAS en los entornos `development`/`preview`/`production` (`environment` de cada perfil), no en `eas.json`.

Comandos (no se ejecutaron en este frente; requieren `eas login`):

```bash
npx eas-cli@latest build --profile e2e-test --platform android
npx eas-cli@latest build --profile production --platform all
npx eas-cli@latest submit --profile internal --platform android --latest
```

Verificación de release pendiente en la primera build real (RELEASE §3.1): `bundletool dump config --bundle=<aab> | grep alignment` debe mostrar `PAGE_ALIGNMENT_16K`, y el manifiesto fusionado del AAB debe tener `targetSdkVersion` 36 y no declarar los permisos bloqueados.

## 4. E2E con Maestro

### 4.1 Estructura

```
.maestro/
  config.yaml                  suite = flujos de la raíz; excluye la etiqueta two-devices
  onboarding.yaml              ej01.yaml              offline-reopen.yaml
  panel-equals-history.yaml    archive-keeps-history.yaml    delete-undo.yaml
  subflows/                    piezas reutilizables (runFlow): launch-clean, complete-onboarding,
                               add-account, add-movement, seed-ej01, assert-ej01, assert-ej01-history,
                               assert-amount, assert-account-balance, panel-figure-opens-history,
                               sign-in-email, dismiss-keyboard
  scripts/amount.js            texto accesible → importe en unidades menores (independiente del locale)
  scripts/fetch-otp.js         código de acceso por correo (Mailpit de Supabase local u OTP_CODE)
  sync/                        B-38: phone-a-registers.yaml, phone-b-signs-in.yaml
.eas/workflows/e2e.yml         ejecución en EAS de noche (schedule) o manual
e2e/                           validate-flows.mjs, maestro-scripts.test.mjs, two-devices.sh
```

Parámetros (`-e CLAVE=valor` o variables `MAESTRO_*`): `CURRENCY` (moneda elegida en el onboarding, por defecto `MXN`; EJ-01 usa XXX, que no es seleccionable, C-06), `E2E_EMAIL`, `MAILPIT_URL`, `OTP_CODE`, `OTP_LENGTH`. Cada flujo de la raíz parte de una instalación limpia (`clearState` + `clearKeychain`) y crea sus datos por la interfaz, así que son independientes y se pueden repartir en *shards*.

### 4.2 Contrato con las pantallas (Frente C)

Los flujos **solo** usan testIDs de `src/testing/testIds.ts` para localizar elementos (se añadió `accounts.archiveConfirm = 'account-archive-confirm'`). Los textos solo se usan para afirmar valores (importes, nombres que escribe el flujo como "Principal" o "Ahorros", "Sincronizado"). Para que funcionen en Android e iOS, las pantallas deben cumplir:

1. **Importes legibles en el texto accesible.** Maestro lee `text`/`accessibilityLabel` (iOS) y `contentDescription` (Android). Los elementos `panel-income-*`, `panel-expenses-*`, `panel-net-flow-*`, `panel-combined-balance-*`, `panel-category-*`, `history-total-*`, `accounts-combined-*` y `accounts-archived-note-*` deben exponer el importe formateado, y **el importe verificado debe ser el último del texto** (p. ej. "Gastos de diciembre, 120,00", no "120,00 en 1 movimiento"). Con `accessible` en un contenedor, iOS aplana los hijos: el testID va en el elemento accesible y su `accessibilityLabel` incluye el importe.
2. **Filas con nombre y saldo.** `accounts-row-<id>` expone en su etiqueta el nombre y, al final, el saldo ("Principal, Banco A, 1.180,00"). `history-row-<id>` incluye el importe del movimiento. `movement-account-option-<id>` incluye el nombre de la cuenta. Los IDs con UUID se buscan por regex (`accounts-row-.*`) más el texto; `accounts-balance-<id>` queda para RNTL.
3. **Categorías semilla.** `movement-category-option-<id>` y `panel-category-<id>` usan el UUID fijo de `SEED_CATEGORIES`; el flujo toca la opción directamente si es visible (fila de frecuentes) y, si no, abre antes `movement-category`.
4. **Teclado del sistema.** Montos y textos son `TextInput` con teclado del sistema; tras escribir, el flujo llama a `hideKeyboard` (en Android equivale a "atrás", por eso solo se llama con el teclado abierto). El formulario de movimiento no debe cerrarse con "atrás" mientras el teclado está abierto.
5. **Sin diálogos bloqueantes no previstos.** La invitación TX-18 tras el onboarding no debe tapar el panel ni requerir un toque (si fuera modal, hace falta un testID para descartarla). El aviso de deshacer (`history-undo`) se muestra en Movimientos tras borrar desde el formulario abierto allí.
6. **Flujo de sesión.** "Ya tengo cuenta" (`onboarding-have-account`) y Ajustes → Cuenta (`settings-account`) llevan a la pantalla con `signin-email`; tras `signin-verify` en B se llega al panel. `settings-sync-status` muestra "Sincronizado" cuando no quedan cambios pendientes.

`node e2e/validate-flows.mjs` hace cumplir automáticamente la parte estática del contrato (todo `id:` existe en `testIds.ts`, categorías semilla, rutas de subflujos, modo avión solo en Android).

### 4.3 EAS Workflows

`.eas/workflows/e2e.yml` (ubicación oficial: "Workflow files are located in the .eas/workflows directory"): compila `e2e-test` para Android (APK) e iOS (simulador) y lanza el trabajo `type: maestro` con `flow_path: ./.maestro`, 1 reintento y grabación de pantalla. Android usa `runs_on: linux-large-nested-virtualization` (obligatorio para el emulador) e imagen `android-36`.

- **De noche:** `on.schedule` con cron (GMT). Requiere plan de pago de EAS y solo corre en la rama por defecto.
- **Antes de release** (o sin plan de pago): `npx eas-cli@latest workflow:run .eas/workflows/e2e.yml`, paso obligatorio del checklist de release. Alternativa sin plan de pago para la noche: un job programado de GitHub Actions que ejecute ese comando con `EXPO_TOKEN`.
- **No** se dispara en PR (costo, ARCHITECTURE §8). Los trabajos Maestro de EAS están en *alpha*.

### 4.4 Validación sin emulador

En este entorno no hay emulador ni simulador. Se verificó: (a) los 21 YAML se parsean con js-yaml y cada flujo tiene cabecera con `appId` y lista de comandos; (b) todos los selectores `id` son testIDs del contrato; (c) los scripts JS pasan 5 pruebas con `node --test`. La primera ejecución real (B-12: "el flujo corre en CI o en local en ambas plataformas") queda pendiente de las pantallas del Frente C y de un build `e2e-test`.

### 4.5 Flujos E2E ↔ criterios (PRODUCT §11, columna E)

| Flujo | Criterios cubiertos | Notas |
|---|---|---|
| `onboarding.yaml` | CA-DAT-04-1, CA-DAT-04-4, CA-DAT-04-5; CA-CTA-01-1 (saldo inicial no es ingreso: Ingresos 0,00 y Principal 1.000,00) | No afirma TX-18 |
| `ej01.yaml` | CA-PAN-01-1, CA-CTA-05-1, CA-MOV-03-1 (transferencia), CA-BUS-01-1, registro de CA-MOV-01-1 | Cifras exactas en unidades menores (D-08): 50000 / 12000 / 38000 / 138000; 118000 / 20000 |
| `offline-reopen.yaml` | CA-DAT-01-1 y CA-DAT-01-2 (Android en modo avión desde el inicio; iOS sin modo avión) | iOS: prueba manual en iPhone (§7) |
| `panel-equals-history.yaml` | CA-PAN-05-1 y D-11 para Ingresos, Gastos y la fila de categoría Comida | Compara cifra del panel con `history-total-*` |
| `archive-keeps-history.yaml` | CA-CTA-03-1, CA-CTA-03-3 (combinado 1.380,00, nota TX-16 con 200,00, transferencia en el historial, tras reabrir) | Usa `account-archive-confirm` |
| `delete-undo.yaml` | CA-MOV-06-1, CA-MOV-06-2, CA-MOV-06-7 (sobre el gasto de 120,00) | Verifica Principal 1.180,00 tras deshacer y 1.300,00 tras borrado definitivo |
| `sync/phone-a-registers.yaml` + `sync/phone-b-signs-in.yaml` | CA-DAT-05-2, CA-DAT-05-4, CA-DAT-06-1 (EJ-S3) | §5 |

Criterios **E** de la matriz aún sin flujo (siguientes tareas): CA-CTA-01-3 (campo institución), CA-CTA-02-4 (eliminar cuenta), CA-MOV-03-5 (pagar tarjeta), CA-MOV-04-2 (reembolso enlazado), CA-MOV-05-1 (editar), CA-DAT-01-3 (reiniciar el dispositivo: manual), CA-DAT-01-6 (inspector de red: manual, §7), CA-DAT-02-1/-7 (exportar CSV: la hoja de compartir es del sistema; se afirmará solo que se abre), CA-DAT-03-4 (borrado total: falta un testID para la confirmación), CA-DAT-05-1/-5/-6, CA-DAT-06-7, CA-DAT-07-1.

## 5. Dos dispositivos: "teléfono nuevo + iniciar sesión" (B-38, EJ-S3)

Objetivo (CA-DAT-06-1): A registra EJ-01 sin cuenta, crea la cuenta y sincroniza; B (instalación nueva, **otra plataforma**) elige "Ya tengo cuenta", inicia sesión y ve Principal 1.180,00, Ahorros 200,00, combinado 1.380,00, flujo neto 380,00 y los mismos 3 movimientos.

**Automatizado (parametrizado):**

```bash
supabase start                                   # backend local (Frente B); Mailpit en :54324
maestro list-devices                             # ids del emulador Android y del simulador iOS
E2E_EMAIL="e2e+$(date +%s)@example.com" e2e/two-devices.sh <android-id> <ios-id>   # Android → iOS
E2E_EMAIL="e2e+$(date +%s)@example.com" e2e/two-devices.sh <ios-id> <android-id>   # iOS → Android
```

- Requiere un Mac (emulador y simulador a la vez) con Maestro CLI y builds `e2e-test` que apunten al mismo backend de pruebas. Desde el emulador Android, el host es `10.0.2.2`, no `127.0.0.1`: la URL de Supabase del build Android debe usarlo.
- El código de acceso se lee del buzón de pruebas de Supabase local (Mailpit, API `/api/v1`) desde el equipo anfitrión; `fetch-otp.js` marca el último correo antes de pedir el código para no reutilizar el de A. La plantilla de correo debe incluir el código (`{{ .Token }}`). Con un entorno remoto de pruebas, pasar `OTP_CODE`.
- `E2E_EMAIL` debe ser único por ejecución.

**Manual en dispositivos físicos (cada release, también con la build de tienda):**

1. Teléfono A (Android): instalación limpia → onboarding → EJ-01 → Ajustes → Cuenta → código por correo → esperar "Sincronizado".
2. Teléfono B (iPhone) nunca usado con la app: instalar desde TestFlight → "Ya tengo cuenta" → mismo correo → comprobar saldos, combinado, flujo neto, 3 movimientos con categoría y comercio ("Café Luna").
3. Repetir en sentido iPhone → Android.
4. Sin conexión en B tras iniciar sesión: cerrar y reabrir; la sesión sigue y se puede registrar (CA-DAT-05-5).
5. Registrar un gasto en B y comprobar que aparece en A tras "Sincronizar ahora".

## 6. Respaldo del sistema operativo (C-04, C-16, D-17, D-21)

### 6.1 Android: configuración (`plugins/withAndroidBackupRules.js`)

`app.json` fija `android.allowBackup: true` y añade el plugin local. `expo-secure-store` se configura con `configureAndroidBackup: false` (sus reglas competirían por los mismos atributos; las nuestras ya dejan fuera su almacenamiento) y `faceIDPermission: false` (no se usa biometría; así no se añade `NSFaceIDUsageDescription`, RELEASE §5).

| Android | Atributo / archivo | Contenido |
|---|---|---|
| 12+ (API 31+) | `android:dataExtractionRules="@xml/fg_data_extraction_rules"` | `<cloud-backup disableIfNoEncryptionCapabilities="true">` y `<device-transfer>`: incluye `file/SQLite`; excluye `SQLite/backups` (ubicación anterior de las copias previas a migración, por defensa; C-23 las lleva a `cacheDir`) y `SQLite/ExpoSQLiteStorage{,-wal,-shm,-journal}` (almacén clave-valor de expo-sqlite, por si guardara sesión) |
| 9–11 (API 28–30) | `android:fullBackupContent="@xml/fg_backup_rules"` → `res/xml-v28/` | Las mismas inclusiones con `requireFlags="clientSideEncryption"` (nube) y otra con `requireFlags="deviceToDeviceTransfer"` (D2D); mismas exclusiones |
| 7–8.1 (API 24–27) | mismo nombre → `res/xml/` | Sin cifrado del cliente posible: incluye solo una ruta centinela que nunca existe, así que **no se respalda nada** (decisión de este frente para cumplir C-16; Android documenta que `requireFlags` impide el respaldo en versiones anteriores y recomienda recursos alternativos) |

- **Copias previas a migración (C-23):** viven en `cacheDir`, que Auto Backup nunca respalda. La exclusión de `SQLite/backups` (su ubicación anterior) se mantiene por defensa, por si quedara alguna copia antigua o un cambio de ruta futuro.
- **WAL:** se incluye la carpeta `SQLite` completa, es decir `finance-girl.db` **con** `finance-girl.db-wal` y `-shm`. Restaurar la `.db` sin su `-wal` perdería transacciones confirmadas pero aún no volcadas. Además, la capa de datos ejecuta `PRAGMA wal_checkpoint(TRUNCATE)` al pasar a segundo plano (el `-wal` suele quedar vacío) y Auto Backup copia con la app detenida (modo restringido), de modo que los tres archivos son coherentes entre sí. Tras restaurar, la app ejecuta `quick_check` (ARCHITECTURE §4.4).
- **expo-secure-store fuera del respaldo:** solo se incluye `files/SQLite`, así que sus SharedPreferences (`SecureStore`) no se respaldan. Aunque se restauraran, su contenido está cifrado con claves del Android Keystore, que nunca salen del dispositivo, y sería ilegible en otro. En iOS el equivalente es el Keychain, con la condición de accesibilidad *ThisDeviceOnly* de §6.2. Regla para los demás frentes: ningún token ni dato de sesión en `finance-girl.db` ni en `files/SQLite` (RELEASE §6.7, recomendación 6); las preferencias que deban sobrevivir van en `finance-girl.db`.
- **Rutas:** `SQLite` = `defaultDatabaseDirectory` de expo-sqlite (`filesDir/SQLite`); `SQLite/backups` es la ubicación anterior de las copias (ARCHITECTURE §4.3, sustituida por la caché en C-23). Si la capa de datos cambia alguna, se pasa por opciones del plugin: `["./plugins/withAndroidBackupRules.js", { "databaseDir": "SQLite", "excludePaths": [...] }]` (cada exclusión debe estar dentro de `databaseDir`, como exige el lint `FullBackupContent`).
- **Verificado** con `npx expo prebuild --platform android --no-install` en una copia del proyecto (no en el repo): el `<application>` tiene `android:allowBackup="true"`, `android:fullBackupContent="@xml/fg_backup_rules"` y `android:dataExtractionRules="@xml/fg_data_extraction_rules"`; se generan `res/xml/fg_backup_rules.xml`, `res/xml/fg_data_extraction_rules.xml` y `res/xml-v28/fg_backup_rules.xml`; los permisos bloqueados (`SYSTEM_ALERT_WINDOW`, `READ/WRITE_EXTERNAL_STORAGE`, `VIBRATE`) aparecen solo como `tools:node="remove"` y el único permiso declarado es `INTERNET` (necesario para Supabase, D-21). **Pendiente** en la primera build Gradle: `./gradlew :app:lint` sin errores `FullBackupContent`/`DataExtractionRules` y revisión del manifiesto fusionado.

### 6.2 iOS: qué entra en el respaldo y dónde van las copias previas a migración (C-23)

iOS no tiene reglas declarativas: `Documents/SQLite` (con `finance-girl.db`, `-wal` y `-shm`) entra en iCloud Backup y en las transferencias entre iPhone, que es lo deseado. **Decisión C-23:** las copias previas a migración se guardan en el directorio de caché (`Library/Caches` en iOS, `cacheDir` en Android), que ambos sistemas excluyen del respaldo por defecto. Por eso **no hace falta** marcar nada con `isExcludedFromBackup` ni un módulo nativo en iOS. Consecuencia aceptada: el sistema puede purgar la caché si falta espacio; la copia solo se necesita durante la migración y los 7 días siguientes (ARCHITECTURE §4.3), así que perderla no afecta a los datos vigentes. **Sesión en iOS (Frente B):** la sesión de Supabase va en el Keychain con expo-secure-store. Con la accesibilidad por defecto (`WHEN_UNLOCKED`) el elemento **sí migra** a otro iPhone al restaurar un respaldo; para que quede fuera del respaldo (RELEASE, nota D-21) hay que guardarla con `keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` ("the entry is not migrated to a new device when restoring from a backup"; `AFTER_FIRST_UNLOCK` permite sincronizar con la pantalla bloqueada tras el primer desbloqueo). El Keychain además sobrevive a desinstalar la app; por eso los flujos usan `clearKeychain`, y el Frente B debe decidir qué hace la app con una sesión que sobrevive a una reinstalación.

### 6.3 Pruebas de respaldo y restauración (manual, cada versión mayor; RELEASE §4.4 criterio 6)

**Android** (scripts oficiales de "Test backup and restore"; build `preview` o `development` para poder inspeccionar con `run-as`):

1. Preparar EJ-01 en la app. Con un build de desarrollo, crear un archivo de prueba en la ubicación antigua para comprobar la exclusión defensiva: `adb shell run-as com.financegirl.app sh -c 'mkdir -p files/SQLite/backups && echo x > files/SQLite/backups/probe.db'`.
2. **Nube**: `test_cloud_backup.sh com.financegirl.app` (transporte local con `is_encrypted=true`). Esperado: `Package com.financegirl.app with result: Success`; tras reinstalar, la app abre en el panel con EJ-01 intacto.
3. **Nube sin cifrado**: repetir con `adb shell settings put secure backup_local_transport_parameters 'is_encrypted=false'`. Esperado en Android 12+: no se respalda nada (`disableIfNoEncryptionCapabilities`), la app reinstalada abre el onboarding.
4. **D2D** (Android 12+): `test_d2d.sh com.financegirl.app`. Esperado: EJ-01 intacto.
5. En ambos casos: `adb shell run-as com.financegirl.app ls -R files/SQLite` muestra `finance-girl.db` (y `-wal`/`-shm` si existían) y **no** `backups/` ni `ExpoSQLiteStorage*`; `cache/` llega vacío (no contiene copias previas a migración). La sesión **no** se restaura: la app pide iniciar sesión de nuevo (o queda en modo local) y no falla al leer SecureStore.
6. Restaurar un respaldo de una versión de esquema anterior: la app migra (`PRAGMA user_version`) y ejecuta `quick_check` (D-16).
7. Android 8.1 o anterior (emulador API 27): `bmgr backupnow` no debe subir `finance-girl.db` (logcat "doesn't have any backup data").

**iOS** (iPhone de pruebas):

1. EJ-01 en la app (build de TestFlight). Respaldo de iCloud manual (Ajustes → [nombre] → iCloud → Respaldo en iCloud → Respaldar ahora) o respaldo cifrado en el Mac (Finder).
2. Borrar el iPhone (o usar otro) y restaurar desde ese respaldo. Abrir la app: EJ-01 intacto; `Library/Caches` no trae copias previas a migración (verificar con un build de desarrollo y el contenedor descargado desde Xcode → Devices → Download Container).
3. Sesión tras restaurar en **otro** iPhone: no debe quedar una sesión válida heredada; iniciar sesión recupera los datos de la nube (D-21).

**Entre plataformas**: el respaldo del SO **no** cubre Android↔iOS (C-16); el camino soportado es iniciar sesión (§5). `<cross-platform-transfer>` (Android 16 QPR2) queda fuera de M1.

## 7. Pruebas manuales de red y sin conexión

- **iPhone en modo avión** (el simulador no lo tiene): instalación nueva en modo avión → onboarding → EJ-01 → forzar cierre → reabrir → cifras de CA-DAT-01-2. Reiniciar el iPhone y repetir (CA-DAT-01-3). Hacer lo mismo en Android físico.
- **Red** (CA-DAT-01-6, RELEASE §4.4 criterio 5): con proxy (p. ej. mitmproxy) en la build de release, recorrer todos los flujos sin sesión: no hay peticiones con datos de usuario. Con sesión: solo peticiones al host de Supabase del entorno (RPC `push_changes`/`pull_changes` y Auth).

## 8. Accesibilidad manual (D-20, C-17, A11Y-xx; cada versión candidata, MET-08)

Para cada tarea común (onboarding, registrar ingreso/gasto/transferencia, buscar y filtrar, leer el panel y abrir el historial desde una cifra, archivar, borrar y deshacer, exportar, iniciar sesión):

| Prueba | Android | iOS | Criterio de aprobación |
|---|---|---|---|
| Lector de pantalla | TalkBack | VoiceOver | Todo control tiene nombre, rol y estado; las cifras se leen con moneda; las gráficas tienen alternativa en tabla; el aviso "Deshacer" se anuncia y es alcanzable; orden de foco lógico |
| Texto al 200 % | Ajustes → Pantalla → Tamaño de fuente y de pantalla al máximo | Ajustes → Accesibilidad → Pantalla y tamaño de texto → Texto más grande (al máximo) | Sin texto cortado ni solapado; importes completos; botones alcanzables con desplazamiento |
| Reducir movimiento | Ajustes → Accesibilidad → Quitar animaciones | Ajustes → Accesibilidad → Movimiento → Reducir movimiento | Sin animaciones de desplazamiento o escala no esenciales; transiciones por fundido o instantáneas (C-17) |
| Objetivos táctiles | Accessibility Scanner | Accessibility Inspector (Xcode) | ≥ 48 dp / 44 pt; contraste suficiente; sin hallazgos críticos |

Registrar los hallazgos con plataforma, versión del SO, pantalla y gravedad; el criterio de salida es 0 críticos (RELEASE §4.4 criterio 7).

## 9. iOS: privacy manifest y cifrado (RELEASE §3.2)

`app.json` → `ios.privacyManifests` (Expo lo vuelca a `PrivacyInfo.xcprivacy` en el prebuild; verificado en una copia del proyecto) e `ios.config.usesNonExemptEncryption: false` (`ITSAppUsesNonExemptEncryption = NO` en Info.plist, verificado).

| Declaración | Valor | Motivo |
|---|---|---|
| `NSPrivacyAccessedAPICategoryUserDefaults` | `CA92.1` | React Native, expo-constants y expo-system-ui lo declaran en sus `PrivacyInfo` (datos solo de la propia app) |
| `NSPrivacyAccessedAPICategoryFileTimestamp` | `C617.1` | React Native (glog, Folly, boost, cxxreact) y expo-file-system: metadatos de archivos dentro del contenedor de la app |
| `NSPrivacyAccessedAPICategorySystemBootTime` | `35F9.1` | React Native (timing) y expo-device: tiempo transcurrido entre eventos |
| `NSPrivacyAccessedAPICategoryDiskSpace` | `E174.1` | expo-file-system: comprobar espacio antes de escribir (CSV, copias previas a migración) |
| `NSPrivacyTracking` / `NSPrivacyTrackingDomains` | `false` / `[]` | Sin tracking ni SDK de terceros (D-16, C-19) |
| `NSPrivacyCollectedDataTypes` | `EmailAddress` y `OtherFinancialInfo`, vinculados a la identidad, sin tracking, propósito `AppFunctionality` | Con cuenta (D-21) el correo y los datos financieros salen del dispositivo hacia Supabase (RELEASE, nota D-21 y §10.5) |

Expo recomienda copiar a la app los motivos de las dependencias porque Apple no siempre interpreta los `PrivacyInfo` de pods estáticos. No se copiaron los motivos `0A2A.1`, `3B52.1` (file timestamp) ni `85F4.1` (disk space) que declara expo-file-system, porque describen usos que la app no tiene (envoltorio de SDK de terceros, archivos elegidos por la usuaria, tamaño de archivos de otros); F-22 exige que los motivos reflejen el uso real. Confirmación definitiva: ausencia de correo de Apple tras la primera subida a TestFlight (RELEASE §3.2.1). Sign in with Apple (`ios.usesAppleSignIn`) lo configura el frente de cuenta.

## 10. Supuestos y pendientes

- Las pantallas reales aún no existen: los flujos se escribieron contra `testIds.ts` y el contrato de §4.2; su primera ejecución real ajustará detalles (orden de pantallas, diálogos).
- `expo-dev-client` no está instalado (necesario para el perfil `development`).
- Programar E2E de noche en EAS requiere plan de pago; si no, usar ejecución manual antes de release o un job programado de GitHub Actions.
- C-23: el coordinador mueve las copias previas a migración a la caché; hasta que esté hecho, en iOS seguirían en `Documents/SQLite/backups` y entrarían en iCloud Backup.
- Discrepancia oficial de cuotas de Android (25 MB en Auto Backup frente a 2 MB nube / 2 GB D2D en la guía de pruebas): sin cambios respecto a RELEASE §6.7; medir el tamaño real con 50k movimientos (ARCHITECTURE §4.4).
