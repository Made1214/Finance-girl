# Backend de Finance Girl (Supabase)

Postgres + Auth para la cuenta opcional y la sincronización (D-21, [ADR 0002](../docs/adr/0002-cuenta-y-sincronizacion.md), [DATA-MODEL §12](../docs/DATA-MODEL.md)). La app es *local-first*: sin estas variables funciona solo en el teléfono.

## Contenido

| Ruta | Qué es |
|---|---|
| `migrations/20261210000000_init.sql` | Esquema `finance` (espejo de SQLite con `user_id`, `updated_by`, `deleted_at`, `server_seq`), RLS, RPC `push_changes` / `pull_changes` / `delete_my_account` y `finance.purge_tombstones()` |
| `config.toml` | Configuración mínima de la CLI (desarrollo local) |
| `templates/otp.html` | Correo con el código de 6 dígitos (`{{ .Token }}`) |
| `tests/` | Pruebas de la migración sobre PGlite (Postgres en WASM, sin Docker) y extremo a extremo con SQLite |
| `jest.config.js` | Proyectos de Jest `remote` (src/remote) y `supabase` (estas pruebas) |

## Diseño en breve

- Las tablas viven en el esquema `finance`, que **no** se expone a la Data API (no está en `[api].schemas`). Los clientes solo llaman a las RPC de `public`.
- `push_changes` y `pull_changes` son `security invoker`: corren como `authenticated` y RLS (`user_id = auth.uid()`) aísla a cada usuaria. `delete_my_account` es `security definer` porque borra la fila de `auth.users`; solo afecta a `auth.uid()`.
- Clave primaria `(user_id, id)`: las categorías semilla tienen UUID fijos iguales para todas.
- LWW igual que `compareVersions` del dominio: `updated_at`, luego `updated_by` (device_id), luego JSON canónico. Una versión que pierde no se guarda, pero se valida igual: un cambio inválido aborta el lote entero (error `22023` o CHECK).
- Sin claves foráneas entre entidades (un lote puede traer hijos antes que padres); las invariantes entre filas las revisa el cliente con `validateStore` (§12.4).
- `server_seq` sale de una secuencia global por trigger. `push_changes` toma un *advisory lock* por usuaria, así el orden de `server_seq` de cada usuaria es su orden de commit y el cursor de pull no se salta filas.
- Formato de cable: cada cambio es el `SyncRow` del dominio, `{ "entity", "deviceId", "row" }`, con la fila en camelCase. `pull_changes` devuelve `(server_seq, entity, device_id, data)`.

## Proyecto de desarrollo (estado al 2026-12-11)

| Dato | Valor |
|---|---|
| Proyecto | "Finance Girl", organización Madecat, plan gratuito |
| Ref | `ndrfpmorkjcdtwymvnif` (`https://ndrfpmorkjcdtwymvnif.supabase.co`) |
| Región | `us-east-1` |

Hecho:

- [x] Paso 1: proyecto creado.
- [x] Paso 2: migración `20261210000000_init.sql` aplicada (MD5 idéntico al archivo; versión registrada `20261210000000`, así `db push` no la repite).
- [x] Paso 6: `finance` no se expone (la Data API responde `PGRST106`); sin sesión, las RPC devuelven 401.
- [x] Paso 7: `pg_cron` activado y `finance-purge-tombstones` programado (`17 3 * * *`).
- [x] Prueba de humo en el servidor: `push_changes` + `pull_changes` como `authenticated` (con rollback).
- [x] `.env.local` local con la URL y la clave *publishable* (`sb_publishable_…`).

Falta (desde el panel, lo hace Madelaine):

- [ ] Paso 3: desactivar "Confirm email" (hoy `mailer_autoconfirm` es `false`), poner el OTP en 6 dígitos y la longitud mínima de contraseña en 8 (D-22).
- [ ] Paso 4: plantillas *Magic Link* y *Confirm signup* con `templates/otp.html`.
- [ ] Paso 5: proveedor Apple.
- [ ] Variables `EXPO_PUBLIC_SUPABASE_URL` y `EXPO_PUBLIC_SUPABASE_ANON_KEY` en EAS.
- Aviso esperado del *Security Advisor*: `delete_my_account` es `SECURITY DEFINER` ejecutable por `authenticated`. Es intencional (ver más abajo).

## Crear el proyecto (una vez, lo hace una persona)

1. Crear un proyecto en https://supabase.com/dashboard (región cercana a las usuarias). El plan gratuito se pausa tras una semana sin uso: sirve para desarrollo, no para producción (ADR 0002).
2. Aplicar la migración con la CLI (`npx supabase` o el binario instalado):
   ```bash
   npx supabase login
   npx supabase link --project-ref <ref-del-proyecto>
   npx supabase db push          # aplica supabase/migrations
   ```
3. En **Authentication → Providers → Email**: activar Email, desactivar "Confirm email", poner la longitud del OTP en **6** y la longitud mínima de contraseña en **8** (D-22; igual que `minimum_password_length` y `PASSWORD_MIN_LENGTH`). Dejar "Secure password change" desactivado.
4. En **Authentication → Email Templates**, plantillas *Magic Link* y *Confirm signup*: el cuerpo debe incluir `{{ .Token }}` (usar `templates/otp.html`). Sin `{{ .Token }}` el correo solo trae un enlace y la app no puede iniciar sesión. Para producción, configurar un SMTP propio.
5. Sign in with Apple: activar el proveedor Apple con el *bundle identifier* `com.financegirl.app` como Client ID (flujo nativo con `signInWithIdToken`; necesita `ios.usesAppleSignIn` y el plugin `expo-apple-authentication` en app.json). Google queda pendiente (TODO en `src/remote/supabase-auth.ts`).
6. Comprobar en **API → Settings** que `finance` no está en los esquemas expuestos.
7. Purga de tombstones (§12.3 paso 6), con la extensión `pg_cron` activada:
   ```sql
   select cron.schedule('finance-purge-tombstones', '17 3 * * *', $$select finance.purge_tombstones()$$);
   ```
   Las pruebas no dependen de pg_cron: llaman a la función directamente.

## Variables de la app

En un archivo `.env.local` (ignorado por git) o en las variables de EAS:

```bash
EXPO_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<clave anon / publishable>
```

- La clave anon (publishable) es **pública**: va compilada en la app y RLS protege los datos. **Nunca** pongas en el repo ni en `EXPO_PUBLIC_*` la `service_role` / secret key ni la contraseña de la base.
- Si falta alguna, `createCloudServices()` devuelve `null` y la app queda en modo solo local.
- La sesión se guarda en `expo-secure-store` con `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` (C-25): no viaja en respaldos; en un teléfono nuevo se vuelve a iniciar sesión.

## Desarrollo local con Docker (opcional)

```bash
npx supabase start            # API en http://127.0.0.1:54321, correos en http://127.0.0.1:54324
npx supabase db reset         # recrea la base y aplica las migraciones
```

- `EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321` en el simulador de iOS; en el **emulador de Android** usa `http://10.0.2.2:54321` (127.0.0.1 es el propio emulador); en un teléfono físico, la IP de tu ordenador en la red local.
- `npx supabase status` muestra la clave anon local.

## Pruebas

```bash
npx jest -c supabase/jest.config.js            # src/remote + supabase/tests
npx jest -c supabase/jest.config.js --selectProjects supabase
```

- `tests/harness.ts` crea un esquema `auth` mínimo como el de Supabase (roles `anon`, `authenticated`, `service_role`, `auth.users`, `auth.uid()` que lee `request.jwt.claim.sub`), aplica todas las migraciones una vez y clona la base para cada prueba.
- `tests/pglite-transform.js` adapta el build CommonJS de PGlite (usa `import()` dinámico) para Jest sin `--experimental-vm-modules`. El proyecto `supabase` no usa el preset de jest-expo: su setup define `window` y PGlite se cree en un navegador.
- Mientras el `jest.config.js` raíz no incluya estos proyectos, `npx jest` no los ejecuta.
