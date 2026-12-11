# ADR 0002 — Cuenta y sincronización en la nube desde el MVP

- **Estado:** Aceptado (2026-12-10)
- **Sustituye en parte a:** D-16 y D-17 en su versión inicial, y la sección 10.1 de [ARCHITECTURE](../ARCHITECTURE.md) ("sincronización en M4")
- **Relacionado:** [DECISIONS](../DECISIONS.md) D-21, [ROADMAP](../ROADMAP.md), [RELEASE](../RELEASE.md) §10.5

## Contexto

El plan inicial dejaba los datos solo en el teléfono. Para cambiar de dispositivo, M1 ofrecía exportar a CSV y confiar en el respaldo del sistema operativo. Ese respaldo tiene límites:
- No pasa datos entre Android e iPhone.
- Depende de que esté activado y se haya ejecutado.
- En Android tiene una cuota de 25 MB.

La dueña del producto lo rechazó con esta expectativa: **"si cambio de celular e inicio sesión, no pierdo mi información"**. Es la expectativa normal en una app de finanzas personales, así que pasa a ser un requisito del MVP.

## Decisión

1. **La app sigue siendo *local-first*.** SQLite en el dispositivo es la fuente para leer y escribir; todo funciona sin conexión. La nube es respaldo y sincronización, no un requisito para usar la app.
2. **Cuenta opcional y recomendada.** La app puede usarse sin cuenta, solo en el dispositivo. El onboarding ofrece "Crear cuenta para no perder tus datos", y mientras no haya sesión un aviso discreto lo recuerda.
3. **Backend: Supabase (Postgres + Auth).** Métodos de acceso:
   - código por correo (OTP); la cuenta se crea con él. *Ampliado por D-22 (2026-12-11):* después se puede añadir una contraseña y entrar con correo y contraseña;
   - Sign in with Apple en iOS;
   - Google.

   Con Apple disponible se cumple la guideline 4.8 de Apple aunque se ofrezca Google.
4. **Sincronización propia por filas**, sin motor de terceros:
   - **Entidades:** cada una lleva UUID generado en el cliente, `updated_at` y `deleted_at`. El borrado pasa a ser una marca (*tombstone*) desde la versión 1 del esquema.
   - **Push:** se envían las filas modificadas desde la última sincronización (cola local `sync_outbox`).
   - **Pull:** se reciben las filas con `server_seq` mayor que el último cursor.
   - **Conflictos:** gana la última escritura por fila (`updated_at`, desempate por `device_id`). Los saldos y agregados no tienen conflictos porque son derivados (D-12). Las invariantes entre filas (reembolso ≤ remanente, misma moneda en transferencias) se revalidan tras fusionar y, si fallan, se muestran a la usuaria en lugar de corregirse en silencio.
   - **Servidor:** RLS `user_id = auth.uid()` en todas las tablas y un `server_seq` monótono asignado por trigger. El cliente solo usa la clave pública.
5. **Al iniciar sesión en un teléfono nuevo** se descarga todo y queda igual que el anterior.
   - Si el teléfono ya tenía datos locales sin sincronizar, se fusionan: los UUID no colisionan y las categorías iniciales comparten IDs fijos.
   - Antes de fusionar se muestra cuántos movimientos se subirán.
6. **Cerrar sesión** pregunta si se conservan o se borran los datos locales. **Eliminar la cuenta** está disponible en la app y por enlace web, y borra los datos del servidor.
7. **Cifrado:** en tránsito (TLS) y en reposo (Supabase), con aislamiento por RLS. El cifrado de extremo a extremo se evalúa en M4 (ver "Condiciones de revisión").

## Alternativas consideradas

| Opción | A favor | En contra | Veredicto |
|---|---|---|---|
| **A. PowerSync + Supabase** | Motor de sincronización maduro para SQLite ↔ Postgres; integración documentada con Supabase y Expo | Otro proveedor y otro costo; sustituye el driver `expo-sqlite` por el suyo; más piezas para un caso de un solo usuario | Alternativa si se necesita edición simultánea intensa en varios dispositivos o cuentas compartidas |
| **B. Sincronización propia por filas sobre Supabase** | Mantiene `expo-sqlite` y el dominio puro; pocas tablas y volumen pequeño; la lógica se prueba en TypeScript puro | Hay que escribir y probar el protocolo (cola de salida, cursor, LWW, tombstones) | **Elegida** |
| **C. Copia completa (snapshot) en Supabase Storage** | Muy simple; sirve para cambiar de teléfono | Dos dispositivos activos se pisan; subir todo en cada cambio | Descartada: B cuesta poco más y escala |
| **D. Archivo de respaldo en la nube personal (Drive / iCloud Drive)** | Sin servidor propio ni cuenta | Manual, distinta en cada plataforma y propensa a olvidos; no cumple "inicio sesión y está todo" | Queda como respaldo completo en M3, complementario |
| **E. Solo respaldo del SO + CSV (plan anterior)** | Sin costos ni obligaciones de privacidad | No pasa de Android a iPhone ni al revés y no está garantizado | Rechazada por la dueña del producto |

## Consecuencias

- **Producto:** nuevas historias DAT-05 (cuenta e inicio de sesión), DAT-06 (sincronización y restauración en un dispositivo nuevo) y DAT-07 (cerrar sesión y eliminar la cuenta). Ver [PRODUCT](../PRODUCT.md).
- **Datos:** el esquema v1 incluye `deleted_at` en todas las entidades, más `sync_outbox` y `sync_state`. Las consultas filtran `deleted_at IS NULL`. "Deshacer" limpia `deleted_at`. Ver [DATA-MODEL](../DATA-MODEL.md) §12.
- **Privacidad y tiendas:** se recopilan datos financieros y el correo, así que desaparece "Data Not Collected". Hay que declarar "Financial info" y "Email" vinculados a la cuenta y ofrecer eliminación de cuenta en la app y por web. App Review necesitará una cuenta de demostración. Lo que [RELEASE](../RELEASE.md) §10.5 preveía para M4 se aplica ahora a M1.
- **Costos:** los proyectos del plan gratuito de Supabase se pausan tras una semana sin actividad. Sirve para desarrollo; en producción hace falta un plan de pago.
- **Pruebas:** propiedades del protocolo (convergencia: dos dispositivos que aplican los mismos cambios en distinto orden terminan iguales; idempotencia; tombstones), pruebas contra un Supabase local (CLI) y E2E "teléfono nuevo + iniciar sesión = mismos saldos".

## Condiciones de revisión

- **Pasar a PowerSync u otro motor:** si se piden cuentas compartidas (pareja o familia), o si más del 5 % de las sincronizaciones producen conflictos visibles.
- **Cifrado de extremo a extremo:** si el país de lanzamiento o las usuarias lo exigen, o antes de la integración bancaria (M4). Implica que el servidor no pueda leer los datos y que la recuperación dependa de una clave del usuario.
- **Revisar el proveedor:** si Supabase cambia condiciones de precio o de exposición de la Data API que afecten al diseño. A partir de 2026 las tablas de `public` no se exponen por defecto; el diseño usa RPC y RLS explícitas.

## Fuentes (consultadas 2026-12-10)

- PowerSync + Supabase: https://docs.powersync.com/integrations/supabase/guide.md · https://docs.powersync.com/client-sdk-references/react-native-and-expo · https://expo.dev/blog/what-synced-in-app-sqlite-brings-to-expo-apps
- Pausa de proyectos gratuitos de Supabase: https://supabase.com/docs/guides/platform/free-project-pausing · Precios: https://supabase.com/pricing
- Guideline 4.8 "Login Services": https://developer.apple.com/app-store/review/guidelines/ (referencias de foro: https://developer.apple.com/forums/thread/765145)
