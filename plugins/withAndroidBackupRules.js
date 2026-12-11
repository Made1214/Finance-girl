// @ts-check
/**
 * Config plugin local: reglas de respaldo del SO en Android (C-04, C-16, D-17, D-21).
 *
 * Qué hace (ver docs/TESTING.md §6 y RELEASE §6.7):
 * - Escribe `res/xml/fg_data_extraction_rules.xml` (Android 12+, API 31+): solo `files/SQLite`,
 *   sin las copias previas a migración (`SQLite/backups`) ni almacenamiento de sesión; la subida a
 *   la nube exige cifrado de extremo a extremo (`disableIfNoEncryptionCapabilities="true"`). La
 *   transferencia entre dispositivos (D2D) incluye lo mismo.
 * - Escribe `res/xml-v28/fg_backup_rules.xml` (Android 9–11): las mismas reglas, con
 *   `requireFlags="clientSideEncryption"` para la nube y `deviceToDeviceTransfer` para D2D.
 * - Escribe `res/xml/fg_backup_rules.xml` (Android 7–8.1, sin cifrado del cliente): no respalda
 *   nada (incluye solo una ruta centinela que nunca existe). Así ningún dato financiero sube a la
 *   nube sin cifrar (C-16).
 * - Apunta `android:fullBackupContent` y `android:dataExtractionRules` del `<application>` a esos
 *   archivos. `android:allowBackup` se fija en app.json (`android.allowBackup: true`).
 *
 * El almacenamiento de sesión queda fuera por construcción: solo se incluye `files/SQLite`, así que
 * las SharedPreferences de expo-secure-store (`SecureStore`) no se respaldan. Además se excluye la
 * base clave-valor de expo-sqlite (`SQLite/ExpoSQLiteStorage`), por si se usara para la sesión.
 * expo-secure-store debe configurarse con `configureAndroidBackup: false` para que no compita por
 * los mismos atributos del manifiesto. Aunque se restaurara, su contenido está cifrado con claves
 * del Android Keystore, que no salen del dispositivo, así que sería ilegible en otro.
 *
 * WAL: se incluye la carpeta `SQLite` completa, es decir `finance-girl.db` junto con
 * `finance-girl.db-wal` y `-shm`. Restaurar la .db sin su -wal perdería las transacciones aún no
 * volcadas; la capa de datos hace `PRAGMA wal_checkpoint(TRUNCATE)` al pasar a segundo plano, así
 * que normalmente el -wal está vacío, y Auto Backup copia los archivos con la app detenida
 * (modo restringido).
 */
const fs = require('node:fs');
const path = require('node:path');
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const RULES_NAME = 'fg_backup_rules';
const EXTRACTION_NAME = 'fg_data_extraction_rules';
const BACKUP_RULES_REF = `@xml/${RULES_NAME}`;
const EXTRACTION_RULES_REF = `@xml/${EXTRACTION_NAME}`;

/** Carpeta de expo-sqlite dentro de `filesDir` (defaultDatabaseDirectory, ARCHITECTURE §4.1). */
const DEFAULT_DATABASE_DIR = 'SQLite';
/**
 * Copias previas a migración (ARCHITECTURE §4.3). Por C-23 pasan a `cacheDir` (siempre fuera de
 * Auto Backup); se excluye también su ubicación anterior `SQLite/backups` como defensa.
 */
const DEFAULT_EXCLUDED_DIRS = ['SQLite/backups'];
/** Base clave-valor de expo-sqlite (`expo-sqlite/kv-store`) con sus archivos auxiliares. */
const DEFAULT_EXCLUDED_FILES = [
  'SQLite/ExpoSQLiteStorage',
  'SQLite/ExpoSQLiteStorage-wal',
  'SQLite/ExpoSQLiteStorage-shm',
  'SQLite/ExpoSQLiteStorage-journal',
];
/** Ruta que nunca se crea: incluirla sola equivale a "no respaldar nada" en Android 7–8.1. */
const SENTINEL_PATH = 'SQLite/.no-backup-without-client-side-encryption';

/**
 * @typedef {object} BackupRulesOptions
 * @property {string} [databaseDir] Carpeta (relativa a `filesDir`) que se respalda.
 * @property {string[]} [excludePaths] Rutas (relativas a `filesDir`) que nunca se respaldan.
 */

/** @param {string} value */
function assertSafePath(value) {
  if (!/^[A-Za-z0-9._/-]+$/.test(value) || value.split('/').includes('..')) {
    throw new Error(`withAndroidBackupRules: ruta no válida "${value}"`);
  }
  return value;
}

/** @param {BackupRulesOptions} [options] */
function resolveOptions(options = {}) {
  const databaseDir = assertSafePath(options.databaseDir ?? DEFAULT_DATABASE_DIR);
  const excludePaths = (
    options.excludePaths ?? [...DEFAULT_EXCLUDED_DIRS, ...DEFAULT_EXCLUDED_FILES]
  ).map(assertSafePath);
  for (const p of excludePaths) {
    // Lint de Android (FullBackupContent) exige que cada <exclude> esté dentro de un <include>.
    if (p !== databaseDir && !p.startsWith(`${databaseDir}/`)) {
      throw new Error(`withAndroidBackupRules: "${p}" no está dentro de "${databaseDir}"`);
    }
  }
  return { databaseDir, excludePaths };
}

/**
 * @param {string[]} excludePaths
 * @param {string} indent
 */
function excludes(excludePaths, indent) {
  return excludePaths.map((p) => `${indent}<exclude domain="file" path="${p}" />`).join('\n');
}

const HEADER = '<?xml version="1.0" encoding="utf-8"?>';
const NOTICE = '<!-- Generado por plugins/withAndroidBackupRules.js. No editar a mano. -->';

/** Android 12+ (targetSdk >= 31). @param {BackupRulesOptions} [options] */
function buildDataExtractionRules(options) {
  const { databaseDir, excludePaths } = resolveOptions(options);
  const section = (/** @type {string} */ open, /** @type {string} */ close) =>
    [
      `  ${open}`,
      `    <include domain="file" path="${databaseDir}" />`,
      excludes(excludePaths, '    '),
      `  ${close}`,
    ].join('\n');
  return [
    HEADER,
    NOTICE,
    '<!-- Android 12+: solo files/SQLite; nube solo con cifrado de extremo a extremo (C-16). -->',
    '<data-extraction-rules>',
    section('<cloud-backup disableIfNoEncryptionCapabilities="true">', '</cloud-backup>'),
    section('<device-transfer>', '</device-transfer>'),
    '</data-extraction-rules>',
    '',
  ].join('\n');
}

/** Android 9–11 (res/xml-v28). @param {BackupRulesOptions} [options] */
function buildFullBackupContentV28(options) {
  const { databaseDir, excludePaths } = resolveOptions(options);
  return [
    HEADER,
    NOTICE,
    '<!-- Android 9-11: nube solo con cifrado del cliente; D2D permitido (C-16). -->',
    '<full-backup-content>',
    `  <include domain="file" path="${databaseDir}" requireFlags="clientSideEncryption" />`,
    `  <include domain="file" path="${databaseDir}" requireFlags="deviceToDeviceTransfer" />`,
    excludes(excludePaths, '  '),
    '</full-backup-content>',
    '',
  ].join('\n');
}

/** Android 7–8.1 (res/xml): sin cifrado del cliente posible, no se respalda nada. */
function buildFullBackupContentLegacy() {
  return [
    HEADER,
    NOTICE,
    '<!-- Android 7-8.1: no existe cifrado del cliente; se incluye solo una ruta que nunca existe',
    '     para que no se respalde nada (C-16). -->',
    '<full-backup-content>',
    `  <include domain="file" path="${SENTINEL_PATH}" />`,
    '</full-backup-content>',
    '',
  ].join('\n');
}

/**
 * @param {string} file
 * @param {string} contents
 */
function writeFile(file, contents) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, contents, 'utf8');
}

/** @type {import('expo/config-plugins').ConfigPlugin<BackupRulesOptions | void>} */
const withAndroidBackupRules = (config, options) => {
  const opts = options ?? {};
  resolveOptions(opts); // falla pronto (en `expo config`) si las opciones no son válidas

  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const res = path.join(cfg.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res');
      writeFile(path.join(res, 'xml', `${EXTRACTION_NAME}.xml`), buildDataExtractionRules(opts));
      writeFile(path.join(res, 'xml-v28', `${RULES_NAME}.xml`), buildFullBackupContentV28(opts));
      writeFile(path.join(res, 'xml', `${RULES_NAME}.xml`), buildFullBackupContentLegacy());
      return cfg;
    },
  ]);

  return withAndroidManifest(config, (cfg) => {
    if (cfg.android?.allowBackup === false) {
      console.warn(
        'withAndroidBackupRules: android.allowBackup es false; las reglas no tendrán efecto.',
      );
    }
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    for (const [attr, value] of [
      ['android:fullBackupContent', BACKUP_RULES_REF],
      ['android:dataExtractionRules', EXTRACTION_RULES_REF],
    ]) {
      const previous = app.$[attr];
      if (previous && previous !== value) {
        console.warn(`withAndroidBackupRules: se reemplaza ${attr}="${previous}" por "${value}".`);
      }
      app.$[attr] = value;
    }
    return cfg;
  });
};

module.exports = withAndroidBackupRules;
module.exports.buildDataExtractionRules = buildDataExtractionRules;
module.exports.buildFullBackupContentV28 = buildFullBackupContentV28;
module.exports.buildFullBackupContentLegacy = buildFullBackupContentLegacy;
