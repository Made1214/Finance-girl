#!/usr/bin/env bash
# B-38 / EJ-S3 / CA-DAT-06-1: "teléfono nuevo + iniciar sesión" con dos dispositivos.
# Ejecuta el flujo A (registra EJ-01 y sincroniza) en un dispositivo y el flujo B (instalación
# nueva, "Ya tengo cuenta", mismos saldos) en otro. Para Android↔iOS, ejecútalo dos veces
# intercambiando los dispositivos. Ver docs/TESTING.md §5.
#
# Uso:
#   e2e/two-devices.sh <device-id-A> <device-id-B>
# Variables:
#   E2E_EMAIL    correo único (por defecto: e2e+<marca de tiempo>@example.com)
#   CURRENCY     moneda principal del onboarding (por defecto MXN)
#   MAILPIT_URL  buzón de Supabase local (por defecto http://127.0.0.1:54324)
#   OTP_CODE     código fijo, si el entorno de pruebas lo admite (sustituye a Mailpit)
# Requisitos: Maestro CLI, la app instalada (perfil e2e-test) en ambos dispositivos y apuntando
# al mismo backend de pruebas. Lista de dispositivos: `maestro list-devices`.
set -euo pipefail

if [[ $# -ne 2 ]]; then
  echo "Uso: $0 <device-id-A> <device-id-B>" >&2
  exit 2
fi

DEVICE_A="$1"
DEVICE_B="$2"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
E2E_EMAIL="${E2E_EMAIL:-e2e+$(date +%s)@example.com}"

params=(-e "E2E_EMAIL=${E2E_EMAIL}" -e "CURRENCY=${CURRENCY:-MXN}")
params+=(-e "MAILPIT_URL=${MAILPIT_URL:-http://127.0.0.1:54324}")
if [[ -n "${OTP_CODE:-}" ]]; then
  params+=(-e "OTP_CODE=${OTP_CODE}")
fi

echo "Cuenta de prueba: ${E2E_EMAIL}"
echo "== Teléfono A (${DEVICE_A}): registra EJ-01 y sincroniza"
maestro --device "${DEVICE_A}" test "${params[@]}" "${ROOT}/.maestro/sync/phone-a-registers.yaml"
echo "== Teléfono B (${DEVICE_B}): inicia sesión y recupera EJ-01"
maestro --device "${DEVICE_B}" test "${params[@]}" "${ROOT}/.maestro/sync/phone-b-signs-in.yaml"
echo "OK: B muestra Principal 1.180,00, Ahorros 200,00, combinado 1.380,00 y flujo neto 380,00."
