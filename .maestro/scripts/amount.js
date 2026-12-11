/* global output, TEXT, EXPONENT */
/**
 * Extrae el importe de un texto accesible y lo deja en unidades menores (D-02, D-08).
 *
 * Entrada (env): TEXT, el texto copiado con copyTextFrom; EXPONENT, decimales de la moneda
 * (por defecto 2). Salida: output.amountMinor, cadena con signo ("118000", "-12000") o null.
 *
 * No depende del locale del dispositivo: acepta "1.180,00", "1,180.00", "1 180,00" o "1180,00".
 * Contrato con las pantallas (docs/TESTING.md §4.2): el importe que se verifica es el ÚLTIMO
 * importe del texto accesible del elemento.
 */
// IIFE: sin declaraciones globales entre ejecuciones de runScript.
(function () {
  const exponent = typeof EXPONENT !== 'undefined' && EXPONENT !== '' ? parseInt(EXPONENT, 10) : 2;
  const text = typeof TEXT === 'undefined' || TEXT === null ? '' : String(TEXT);
  const integerPart = "[-\\u2212]?(?:\\d{1,3}(?:[.,\\u00a0\\u202f' ]\\d{3})+|\\d+)";
  const pattern =
    exponent > 0
      ? new RegExp(integerPart + '[.,]\\d{' + exponent + '}(?!\\d)', 'g')
      : new RegExp(integerPart + '(?![\\d.,])', 'g');
  const matches = text.match(pattern);
  if (!matches) {
    output.amountMinor = null;
  } else {
    const last = matches[matches.length - 1];
    const negative = /^[-\u2212]/.test(last);
    const digits = last.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
    output.amountMinor = (negative && digits !== '0' ? '-' : '') + digits;
  }
  console.log('amount.js: "' + text + '" -> ' + output.amountMinor);
})();
