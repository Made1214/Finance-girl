#!/usr/bin/env node
/**
 * Validación estática de los flujos Maestro (docs/TESTING.md §4.4). No necesita emulador.
 *
 *   node e2e/validate-flows.mjs
 *
 * Comprueba que:
 *  1. todo .yaml de .maestro/ es YAML válido; cada flujo tiene cabecera con appId y una lista de
 *     comandos;
 *  2. todo selector `id:` (y todo parámetro `*_TESTID`) corresponde a un testID de
 *     src/testing/testIds.ts: valor estático exacto, o prefijo/sufijo de un testID con parámetro
 *     (el parámetro puede ser `${VAR}` o una regex como `.*`);
 *  3. todo parámetro `*CATEGORY_ID` es una categoría semilla de src/domain/model/seed.ts;
 *  4. los archivos de runFlow/runScript existen;
 *  5. setAirplaneMode solo aparece dentro de un bloque `when: { platform: Android }`.
 *
 * js-yaml llega como dependencia transitiva (eslint, @expo/cli); typescript es devDependency.
 */
import { Buffer } from 'node:buffer';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const yaml = require('js-yaml');
const ts = require('typescript');

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const maestroDir = join(root, '.maestro');

/** Carga un módulo TS sin dependencias de ejecución (solo tipos) transpilándolo a ESM. */
async function importTs(file) {
  const source = readFileSync(file, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

const MARK = '\u0001';
const { TestIds } = await importTs(join(root, 'src/testing/testIds.ts'));
const { SEED_CATEGORIES } = await importTs(join(root, 'src/domain/model/seed.ts'));

const staticIds = new Set();
/** @type {{ prefix: string, suffix: string, key: string }[]} */
const patterns = [];
(function collect(node, keyPath) {
  for (const [key, value] of Object.entries(node)) {
    const k = `${keyPath}.${key}`;
    if (typeof value === 'string') staticIds.add(value);
    else if (typeof value === 'function') {
      const [prefix, suffix] = String(value(MARK)).split(MARK);
      patterns.push({ prefix, suffix, key: k });
    } else collect(value, k);
  }
})(TestIds, 'TestIds');
const seedIds = new Set(SEED_CATEGORIES.map((c) => c.id));

const errors = [];
const usedKeys = new Set();

function checkTestId(value, where) {
  if (/^\$\{[A-Z0-9_]+\}$/.test(value)) {
    if (!/_TESTID\}$/.test(value)) {
      errors.push(`${where}: un id variable debe llamarse *_TESTID (${value})`);
    }
    return;
  }
  if (staticIds.has(value)) return;
  const match = patterns.find(
    (p) =>
      value.length > p.prefix.length + p.suffix.length &&
      value.startsWith(p.prefix) &&
      value.endsWith(p.suffix),
  );
  if (match) {
    usedKeys.add(match.key);
    return;
  }
  errors.push(`${where}: "${value}" no es un testID de src/testing/testIds.ts`);
}

function checkFileRef(file, ref, where) {
  if (typeof ref !== 'string' || ref.includes('${')) return;
  if (!existsSync(resolve(dirname(file), ref))) errors.push(`${where}: no existe "${ref}"`);
}

function walk(node, file, where, ctx) {
  if (Array.isArray(node)) {
    node.forEach((item, i) => walk(item, file, `${where}[${i}]`, ctx));
    return;
  }
  if (node === null || typeof node !== 'object') return;

  let inner = ctx;
  if ('runFlow' in node) {
    const rf = node.runFlow;
    if (typeof rf === 'string') checkFileRef(file, rf, where);
    else if (rf && typeof rf === 'object') {
      checkFileRef(file, rf.file, where);
      if (rf.when?.platform === 'Android') inner = { ...ctx, android: true };
    }
  }
  if ('runScript' in node) {
    const rs = node.runScript;
    checkFileRef(file, typeof rs === 'string' ? rs : rs?.file, where);
  }
  if ('setAirplaneMode' in node && !ctx.android) {
    errors.push(`${where}: setAirplaneMode fuera de un bloque "when: platform: Android"`);
  }
  for (const [key, value] of Object.entries(node)) {
    const here = `${where}.${key}`;
    if (key === 'id' && typeof value === 'string') checkTestId(value, here);
    if (key.endsWith('_TESTID') && typeof value === 'string') checkTestId(value, here);
    if (key.endsWith('CATEGORY_ID') && typeof value === 'string' && !value.startsWith('${')) {
      if (!seedIds.has(value)) errors.push(`${here}: "${value}" no es una categoría semilla`);
    }
    walk(value, file, here, inner);
  }
}

function yamlFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return yamlFiles(full);
    return /\.ya?ml$/.test(name) ? [full] : [];
  });
}

const files = yamlFiles(maestroDir);
let flows = 0;
for (const file of files) {
  const rel = relative(root, file);
  let docs;
  try {
    docs = yaml.loadAll(readFileSync(file, 'utf8'));
  } catch (e) {
    errors.push(`${rel}: YAML no válido: ${e.message}`);
    continue;
  }
  if (rel.endsWith('config.yaml')) {
    if (docs.length !== 1 || !Array.isArray(docs[0]?.flows)) {
      errors.push(`${rel}: config.yaml debe tener una lista "flows"`);
    }
    continue;
  }
  flows++;
  const [header, commands] = docs;
  if (docs.length !== 2 || typeof header?.appId !== 'string' || !Array.isArray(commands)) {
    errors.push(`${rel}: se espera "cabecera con appId --- lista de comandos"`);
    continue;
  }
  walk(header, file, `${rel}#header`, { android: false });
  walk(commands, file, rel, { android: false });
}

const unused = patterns.filter((p) => !usedKeys.has(p.key)).map((p) => p.key);
console.log(`Flujos/subflujos: ${flows} · archivos YAML: ${files.length}`);
console.log(`testIDs con parámetro sin usar en E2E (informativo): ${unused.join(', ') || '—'}`);
if (errors.length > 0) {
  console.error(`\n${errors.length} error(es):\n- ${errors.join('\n- ')}`);
  process.exit(1);
}
console.log('OK: YAML válido y todos los selectores usan testIDs del contrato.');
