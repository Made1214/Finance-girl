/**
 * Pruebas de los scripts JS de Maestro (.maestro/scripts) fuera del dispositivo.
 *
 *   node --test e2e/maestro-scripts.test.mjs
 *
 * Maestro ejecuta esos scripts con su motor JS, con las variables `env` como globales y un
 * objeto `output`; aquí se reproduce ese contexto con node:vm.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const scriptsDir = join(dirname(fileURLToPath(import.meta.url)), '..', '.maestro', 'scripts');
const load = (name) => new vm.Script(readFileSync(join(scriptsDir, name), 'utf8'));
const amountScript = load('amount.js');
const otpScript = load('fetch-otp.js');

function amount(text, exponent) {
  const ctx = { output: {}, TEXT: text, console: { log() {} } };
  if (exponent !== undefined) ctx.EXPONENT = String(exponent);
  amountScript.runInNewContext(ctx);
  return ctx.output.amountMinor;
}

test('amount.js: cifras de EJ-01 en distintos locales', () => {
  assert.equal(amount('Saldo combinado 1.380,00'), '138000');
  assert.equal(amount('Combined balance 1,380.00'), '138000');
  assert.equal(amount('Principal, Banco, 1 180,00 MXN'), '118000');
  assert.equal(amount('Principal 1 180,00'), '118000');
  assert.equal(amount('Ahorros 200,00'), '20000');
  assert.equal(amount('Ingresos 500.00'), '50000');
  assert.equal(amount('1180,00'), '118000');
});

test('amount.js: toma el último importe, signo y cero', () => {
  assert.equal(amount('Diciembre de 2026 · Gastos 120,00'), '12000');
  assert.equal(amount('Flujo neto -120,00'), '-12000');
  assert.equal(amount('Flujo neto −120,00'), '-12000');
  assert.equal(amount('Gastos 0,00'), '0');
  assert.equal(amount('Incluye 200,00 en cuentas archivadas'), '20000');
  assert.equal(amount('Sin importe'), null);
  assert.equal(amount(undefined), null);
});

test('amount.js: monedas con 0 y 3 decimales', () => {
  assert.equal(amount('Saldo 98.500', 0), '98500');
  assert.equal(amount('Saldo 12,845', 3), '12845');
});

function fakeHttp(messages) {
  return {
    get(url) {
      if (url.includes('/api/v1/search')) {
        return { ok: true, body: JSON.stringify({ messages: messages.slice(0, 1) }) };
      }
      const id = url.split('/').pop();
      const msg = messages.find((m) => m.ID === id);
      return msg ? { ok: true, body: JSON.stringify(msg) } : { ok: false, body: '' };
    },
  };
}

function otp(env, messages, output = {}) {
  const ctx = { output, http: fakeHttp(messages), json: JSON.parse, Date, ...env };
  otpScript.runInNewContext(ctx);
  return ctx.output;
}

test('fetch-otp.js: OTP_CODE fijo tiene prioridad', () => {
  assert.equal(otp({ MODE: 'fetch', EMAIL: 'a@b.c', OTP_CODE: '123456' }, []).otpCode, '123456');
});

test('fetch-otp.js: marca el último correo y lee solo uno nuevo', () => {
  const old = { ID: 'm1', Text: 'Tu código es 111111', HTML: '' };
  const fresh = { ID: 'm2', Text: 'Tu código es 654321. Caduca en 1 hora.', HTML: '' };
  const marked = otp({ MODE: 'mark', EMAIL: 'a@b.c', OTP_CODE: '' }, [old]);
  assert.equal(marked.otpMarkId, 'm1');
  const out = otp({ MODE: 'fetch', EMAIL: 'a@b.c', OTP_CODE: '' }, [fresh, old], marked);
  assert.equal(out.otpCode, '654321');
});
