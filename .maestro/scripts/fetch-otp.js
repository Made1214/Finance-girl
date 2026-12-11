/* global output, http, json, MODE, EMAIL, MAILPIT_URL, OTP_CODE, OTP_LENGTH */
/**
 * Código de acceso por correo para los flujos de cuenta (DAT-05, DAT-06, B-38).
 *
 * - Si OTP_CODE tiene valor (p. ej. cuenta de demostración de un entorno de pruebas), se usa tal cual.
 * - Si no, lee el buzón de pruebas de Supabase local (Mailpit, API /api/v1) en MAILPIT_URL.
 *   MODE=mark guarda el último mensaje existente para EMAIL (antes de pedir el código);
 *   MODE=fetch espera un mensaje nuevo (distinto del marcado) y extrae el código.
 *
 * Salida: output.otpMarkId (MODE=mark) y output.otpCode (MODE=fetch).
 * Maestro ejecuta este JS en el equipo anfitrión, no en el dispositivo.
 */
// IIFE: sin declaraciones globales entre ejecuciones de runScript.
(function () {
  const length =
    typeof OTP_LENGTH !== 'undefined' && OTP_LENGTH !== '' ? parseInt(OTP_LENGTH, 10) : 6;
  let base = String(typeof MAILPIT_URL === 'undefined' ? 'http://127.0.0.1:54324' : MAILPIT_URL);
  base = base.replace(/\/+$/, '');
  const mode = typeof MODE === 'undefined' ? 'fetch' : String(MODE);

  function latestMessageId() {
    const url = base + '/api/v1/search?limit=1&query=' + encodeURIComponent('to:"' + EMAIL + '"');
    const res = http.get(url);
    if (!res.ok) return null;
    const list = json(res.body).messages || [];
    return list.length > 0 ? list[0].ID : null;
  }

  function findCode(text) {
    const re = new RegExp('(^|\\D)(\\d{' + length + '})(?!\\d)');
    const m = String(text || '').match(re);
    return m ? m[2] : null;
  }

  function pause(ms) {
    // Maestro JS no tiene sleep ni temporizadores: espera activa acotada.
    const until = Date.now() + ms;
    let spins = 0;
    while (Date.now() < until) spins++;
    return spins;
  }

  if (typeof OTP_CODE !== 'undefined' && OTP_CODE !== '') {
    output.otpCode = String(OTP_CODE);
  } else if (mode === 'mark') {
    output.otpMarkId = latestMessageId();
  } else {
    let code = null;
    const deadline = Date.now() + 30000;
    while (code === null && Date.now() < deadline) {
      const id = latestMessageId();
      if (id !== null && id !== output.otpMarkId) {
        const msg = http.get(base + '/api/v1/message/' + id);
        if (msg.ok) {
          const body = json(msg.body);
          code = findCode(body.Text) || findCode(body.HTML);
        }
      }
      if (code === null) pause(1000);
    }
    output.otpCode = code;
  }
})();
