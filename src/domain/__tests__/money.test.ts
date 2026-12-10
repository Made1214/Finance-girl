/// <reference types="jest" />
/** Dinero (B-02): D-01..D-03, §2. */
import * as fc from 'fast-check';
import {
  AmountOverflow,
  CURRENCIES,
  CurrencyMismatch,
  ISO4217_TABLE_VERSION,
  InvalidArgument,
  UnknownCurrency,
  addMinor,
  addMoney,
  asCurrencyCode,
  currencyExponent,
  divRoundHalfAwayFromZero,
  formatCanonicalAmount,
  formatMoney,
  isCurrencyCode,
  isSelectableCurrency,
  isValidMovementAmount,
  isValidOpeningBalance,
  largestRemainderPermille,
  minorToParts,
  money as makeMoney,
  negateMinor,
  numberLocaleFromIntl,
  parseAmountInput,
  parseOpeningBalanceInput,
  selectableCurrencies,
  subMinor,
  sumMinor,
  type CurrencyCode,
} from '../index';
import { EN_US, ES, JPY, KWD, money, TEST_CURRENCIES, XXX, YYY } from './builders';

const MAX = Number.MAX_SAFE_INTEGER;
const CLF = 'CLF' as CurrencyCode;
const USD = 'USD' as CurrencyCode;

describe('suma segura (D-02)', () => {
  it.each([
    [1, 2, 3],
    [MAX - 1, 1, MAX],
    [-MAX, MAX, 0],
    [-5, 5, 0],
  ])('addMinor(%p, %p) = %p', (a, b, r) => {
    expect(addMinor(a, b)).toBe(r);
  });

  it.each([
    [MAX, 1],
    [-MAX, -1],
    [0.5, 1],
    [Number.NaN, 0],
    [MAX + 1, 0],
  ])('addMinor(%p, %p) lanza AmountOverflow', (a, b) => {
    expect(() => addMinor(a, b)).toThrow(AmountOverflow);
  });

  it('nunca devuelve -0', () => {
    expect(Object.is(addMinor(-0, 0), 0)).toBe(true);
    expect(Object.is(negateMinor(0), 0)).toBe(true);
    expect(subMinor(10, 3)).toBe(7);
  });

  it('sumMinor usa addMinor', () => {
    expect(sumMinor([1, 2, 3])).toBe(6);
    expect(sumMinor([])).toBe(0);
    expect(() => sumMinor([MAX, 1])).toThrow(AmountOverflow);
  });

  it('addMoney: CurrencyMismatch entre monedas distintas', () => {
    expect(addMoney(money(1), money(2))).toEqual(money(3));
    expect(() => addMoney(money(1), money(2, JPY))).toThrow(CurrencyMismatch);
    expect(() => makeMoney(0.5, XXX)).toThrow(AmountOverflow);
  });

  it('el error lleva el código y sobrevive a instanceof', () => {
    const e = new AmountOverflow();
    expect(e).toBeInstanceOf(AmountOverflow);
    expect(e).toBeInstanceOf(Error);
    expect(e.code).toBe('AMOUNT_OVERFLOW');
    expect(e.name).toBe('AmountOverflow');
    expect(new CurrencyMismatch().code).toBe('CURRENCY_MISMATCH');
  });

  it('propiedad: el resultado es entero seguro o AmountOverflow', () => {
    fc.assert(
      fc.property(fc.maxSafeInteger(), fc.maxSafeInteger(), (a, b) => {
        try {
          expect(Number.isSafeInteger(addMinor(a, b))).toBe(true);
        } catch (e) {
          expect(e).toBeInstanceOf(AmountOverflow);
          expect(Number.isSafeInteger(a + b)).toBe(false);
        }
      }),
    );
  });

  it('límites de INV-01 y del saldo inicial', () => {
    expect([0, 1, 999_999_999_999, 1_000_000_000_000, 1.5].map(isValidMovementAmount)).toEqual([
      false,
      true,
      true,
      false,
      false,
    ]);
    expect([-999_999_999_999, 0, 1_000_000_000_000].map(isValidOpeningBalance)).toEqual([
      true,
      true,
      false,
    ]);
  });
});

describe('tabla ISO 4217 (§2.2, C-06)', () => {
  it('producción no incluye XXX ni monedas sin unidad menor', () => {
    for (const code of ['XXX', 'XAU', 'XDR', 'XTS'])
      expect(CURRENCIES.has(code as CurrencyCode)).toBe(false);
    expect(() => currencyExponent(XXX)).toThrow(UnknownCurrency);
    expect(ISO4217_TABLE_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it.each([
    ['JPY', 0],
    ['CLP', 0],
    ['KRW', 0],
    ['USD', 2],
    ['EUR', 2],
    ['MXN', 2],
    ['COP', 2],
    ['KWD', 3],
    ['BHD', 3],
    ['TND', 3],
    ['CLF', 4],
  ])('%s tiene exponente %p', (code, exp) => {
    expect(currencyExponent(code as CurrencyCode)).toBe(exp);
  });

  it('solo se eligen monedas con exponente 0, 2 o 3', () => {
    expect(isSelectableCurrency(USD)).toBe(true);
    expect(isSelectableCurrency(CLF)).toBe(false);
    expect(isSelectableCurrency(XXX)).toBe(false);
    expect(isSelectableCurrency(XXX, TEST_CURRENCIES)).toBe(true);
    expect(selectableCurrencies()).not.toContain(CLF);
    expect(selectableCurrencies()).toContain(JPY);
  });

  it('la tabla de prueba inyecta XXX (2) e YYY (0)', () => {
    expect(currencyExponent(XXX, TEST_CURRENCIES)).toBe(2);
    expect(currencyExponent(YYY, TEST_CURRENCIES)).toBe(0);
  });

  it('códigos ISO alfabéticos', () => {
    expect(isCurrencyCode('USD')).toBe(true);
    expect(isCurrencyCode('usd')).toBe(false);
    expect(asCurrencyCode('EUR')).toBe('EUR');
    expect(() => asCurrencyCode('EURO')).toThrow(InvalidArgument);
  });
});

describe('parseAmountInput (§2.4, D-03)', () => {
  const parse = (text: string, c: CurrencyCode = XXX, l = ES) => {
    const r = parseAmountInput(text, c, l, TEST_CURRENCIES);
    return r.ok ? r.value : r.error;
  };
  it.each([
    ['12,30', 1230],
    ['12,3', 1230],
    ['12,', 1200],
    [',5', 50],
    ['1.234,56', 123456],
    ['0,01', 1],
    ['9.999.999.999,99', 999999999999],
    ['12,345', 'TOO_MANY_DECIMALS'],
    ['12,300', 'TOO_MANY_DECIMALS'],
    ['1.23,45', 'INVALID_FORMAT'],
    ['-5', 'INVALID_FORMAT'],
    ['1e3', 'INVALID_FORMAT'],
    ['0,00', 'AMOUNT_OUT_OF_RANGE'],
    ['10.000.000.000,00', 'AMOUNT_OUT_OF_RANGE'],
  ])('tabla de §2.4: %p → %p', (text, expected) => {
    expect(parse(text)).toBe(expected);
  });

  it.each([
    ['   ', 'EMPTY'],
    ['+5', 'INVALID_FORMAT'],
    ['€5', 'INVALID_FORMAT'],
    ['5,0.1', 'INVALID_FORMAT'],
    ['.123', 'INVALID_FORMAT'],
    ['1234.567', 'INVALID_FORMAT'],
    ['001.234', 123400],
    ['999999999999', 'AMOUNT_OUT_OF_RANGE'],
    ['0000000000001', 100],
    ['١٢', 'INVALID_FORMAT'],
  ])('casos adicionales: %p → %p', (text, expected) => {
    expect(parse(text)).toBe(expected);
  });

  it('exponente 0: cualquier separador decimal sobra', () => {
    expect(parse('5', YYY)).toBe(5);
    expect(parse(',', YYY)).toBe('TOO_MANY_DECIMALS');
  });

  it('moneda desconocida para la tabla: UnknownCurrency', () => {
    expect(() => parseAmountInput('1', XXX, ES)).toThrow(UnknownCurrency);
  });

  it('propiedad: formatMoney y parseAmountInput son inversos (exponentes 0, 2 y 3)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 999_999_999_999 }),
        fc.constantFrom(XXX, YYY, KWD, JPY),
        fc.constantFrom(ES, EN_US),
        (v, c, l) => {
          const text = formatMoney(money(v, c), l, { table: TEST_CURRENCIES });
          expect(parseAmountInput(text, c, l, TEST_CURRENCIES)).toEqual({ ok: true, value: v });
        },
      ),
    );
  });
});

describe('parseOpeningBalanceInput (§2.4, D-05)', () => {
  const parse = (text: string, mode: 'balance' | 'debt') => {
    const r = parseOpeningBalanceInput(text, XXX, ES, mode, TEST_CURRENCIES);
    return r.ok ? r.value : r.error;
  };
  it.each([
    ['0', 'balance', 0],
    ['0,00', 'debt', 0],
    ['-1.000,00', 'balance', -100000],
    ['1.000,00', 'balance', 100000],
    ['1.000,00', 'debt', -100000],
    ['-5', 'debt', 'INVALID_FORMAT'],
    ['-', 'balance', 'INVALID_FORMAT'],
    ['- 5', 'balance', 'INVALID_FORMAT'],
    ['', 'balance', 'EMPTY'],
    ['10.000.000.000,00', 'balance', 'AMOUNT_OUT_OF_RANGE'],
    ['-9.999.999.999,99', 'balance', -999999999999],
    ['1,234', 'balance', 'TOO_MANY_DECIMALS'],
  ] as const)('%p (%s) → %p', (text, mode, expected) => {
    expect(parse(text, mode)).toBe(expected);
  });
  it('nunca devuelve -0', () => {
    expect(Object.is(parse('-0', 'balance'), 0)).toBe(true);
  });
});

describe('presentación (§2.5)', () => {
  it.each([
    [118000, XXX, ES, '1.180,00'],
    [-100000, XXX, ES, '-1.000,00'],
    [5, XXX, ES, '0,05'],
    [0, XXX, ES, '0,00'],
    [98500, JPY, ES, '98.500'],
    [12845, KWD, ES, '12,845'],
    [123456789012, XXX, EN_US, '1,234,567,890.12'],
    [9006999999990993, XXX, EN_US, '90,069,999,999,909.93'],
  ])('formatMoney(%p %s)', (amount, currency, locale, expected) => {
    expect(formatMoney(money(amount, currency), locale, { table: TEST_CURRENCIES })).toBe(expected);
  });

  it('con código de moneda', () => {
    expect(formatMoney(money(118000, XXX), ES, { table: TEST_CURRENCIES, withCode: true })).toBe(
      '1.180,00 XXX',
    );
  });

  it.each([
    [118000, XXX, '1180.00'],
    [-100000, XXX, '-1000.00'],
    [5, XXX, '0.05'],
    [98500, JPY, '98500'],
    [12845, KWD, '12.845'],
    [-1, KWD, '-0.001'],
  ])('formato canónico CSV de %p %s', (amount, currency, expected) => {
    expect(formatCanonicalAmount(money(amount, currency), TEST_CURRENCIES)).toBe(expected);
  });

  it('minorToParts trabaja con cadenas y exige enteros seguros', () => {
    expect(minorToParts(-5, 3)).toEqual({ negative: true, integer: '0', fraction: '005' });
    expect(() => minorToParts(1.5, 2)).toThrow(InvalidArgument);
  });

  it('numberLocaleFromIntl obtiene los separadores (Intl solo para presentar)', () => {
    expect(numberLocaleFromIntl('en-US')).toEqual({ decimal: '.', group: ',' });
    expect(numberLocaleFromIntl('de-DE')).toEqual({ decimal: ',', group: '.' });
    expect(numberLocaleFromIntl('not a locale!!')).toEqual({ decimal: '.', group: ',' });
  });
});

describe('redondeo (§2.6) y porcentajes (§2.7)', () => {
  it.each([
    [2001, 2, 1001],
    [-2001, 2, -1001],
    [3001, 3, 1000],
    [5, -2, -3],
    [-5, -2, 3],
    [-1, 3, 0],
    [7, 7, 1],
    [Number.MAX_SAFE_INTEGER, 2, 4503599627370496],
  ])('divRoundHalfAwayFromZero(%p, %p) = %p', (n, d, r) => {
    expect(divRoundHalfAwayFromZero(n, d)).toBe(r);
  });

  it('rechaza d = 0 y no enteros', () => {
    expect(() => divRoundHalfAwayFromZero(1, 0)).toThrow(InvalidArgument);
    expect(() => divRoundHalfAwayFromZero(1.5, 2)).toThrow(InvalidArgument);
  });

  it('propiedad: |q·d − n| ≤ |d|/2 y la mitad se aleja del cero', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -1e12, max: 1e12 }),
        fc.integer({ min: -1000, max: 1000 }).filter((x) => x !== 0),
        (n, d) => {
          const q = divRoundHalfAwayFromZero(n, d);
          expect(2 * Math.abs(q * d - n) <= Math.abs(d)).toBe(true);
          if (2 * Math.abs(q * d - n) === Math.abs(d))
            expect(Math.abs(q * d)).toBeGreaterThan(Math.abs(n));
        },
      ),
    );
  });

  it('mayor resto: casos borde', () => {
    expect(largestRemainderPermille([])).toEqual(new Map());
    expect(largestRemainderPermille([{ key: 'a', sortName: 'A', amountMinor: 7 }])).toEqual(
      new Map([['a', 1000]]),
    );
    expect(() => largestRemainderPermille([{ key: 'a', sortName: 'A', amountMinor: 0 }])).toThrow(
      InvalidArgument,
    );
    // amount × 1000 supera 2^53: BigInt.
    const big = largestRemainderPermille([
      { key: 'a', sortName: 'a', amountMinor: 999_999_999_999 },
      { key: 'b', sortName: 'b', amountMinor: 999_999_999_999 },
      { key: 'c', sortName: 'c', amountMinor: 999_999_999_999 },
    ]);
    expect([...big.values()]).toEqual([334, 333, 333]);
  });

  it('desempates: monto, nombre normalizado y clave', () => {
    // Restos iguales: gana el monto mayor.
    expect(
      Object.fromEntries(
        largestRemainderPermille([
          { key: 'x', sortName: 'Z', amountMinor: 1 },
          { key: 'y', sortName: 'A', amountMinor: 2 },
        ]),
      ),
    ).toEqual({ x: 333, y: 667 });
    // Mismo monto y nombre (normalizado: "Éxito" = "exito"): decide la clave.
    expect(
      Object.fromEntries(
        largestRemainderPermille([
          { key: 'b', sortName: 'Éxito', amountMinor: 1 },
          { key: 'a', sortName: 'exito', amountMinor: 1 },
          { key: 'c', sortName: 'exito', amountMinor: 1 },
        ]),
      ),
    ).toEqual({ a: 334, b: 333, c: 333 });
  });
});
