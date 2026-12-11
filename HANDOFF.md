# Finance Girl: contexto para continuar en otro chat

> Pega este archivo al inicio del nuevo chat. Resume el estado al **2026-12-11** (rama `dev`, commit `23e74cb`).

## 1. Qué es y reglas de trabajo

- **Producto:** app móvil de finanzas personales (Google Play + App Store). Responde cuánto dinero tengo, cómo se reparte entre cuentas, en qué se va y cómo cambia mes a mes. Uso normal, sin funciones de inversión.
- **Repositorio:** https://github.com/Made1214/Finance-girl.git, rama de trabajo **`dev`** (push a `dev` autorizado).
- **Autoría (obligatorio):** los commits van **siempre a nombre de Madelaine** (`user.name "Madelaine"`, correo de su cuenta). **Nunca** añadir a Claude como autor ni líneas `Co-Authored-By` o `Claude-Session`.
- **Idioma:** documentación, textos de la app y mensajes de commit en español.
- **No preocuparse aún** por la cuenta de desarrollador de las tiendas (B-30..B-33 en pausa).
- **Requisito clave de la dueña:** "si cambio de celular e inicio sesión, no pierdo mi información" (de ahí D-21 y ADR 0002).

## 2. Stack

- Expo SDK 58, React Native 0.88, React 19, TypeScript 6 `strict`, Expo Router (rutas en `src/app/`).
- Expo SQLite (local-first) + Supabase (Postgres + Auth) con sincronización propia por filas.
- TanStack Query (`networkMode: 'always'`, `staleTime: Infinity`).
- Gráficas: `react-native-svg` con geometría propia (ADR 0003).
- Pruebas: Jest 30 + jest-expo, fast-check, RNTL (render **asíncrono**: `await render(...)`), PGlite para el SQL del servidor, Maestro para E2E.
- Exportación: `fflate` (ZIP), `expo-file-system`, `expo-sharing`. También `react-native-url-polyfill` para supabase-js.

## 3. Arquitectura y capas

Las capas se comprueban con ESLint y dependency-cruiser.

| Carpeta | Contenido | Regla |
|---|---|---|
| `src/domain` | Contrato puro v1.0.0 (congelado): dinero en unidades menores + ISO 4217, modelo, `MovementFilter`, cálculos, validación, LWW de sync, puertos | No importa nada fuera del dominio |
| `src/data` | SQLite: driver expo/better-sqlite3, migraciones, repositorios, `sync_outbox`/`sync_state`, `wipeAllLocalData` | No importa ui/features/app |
| `src/remote` | Supabase: cliente, Auth (OTP correo, Apple; Google sin configurar), RPC de sync, `SyncRunner`, `bindToAppState` | No importa app/ui/features/data/fixtures |
| `src/platform` | Pegamento de la raíz: adaptadores remote→features (`cloud-adapters.ts`), CSV v1 (`csv.ts`), ZIP + compartir (`export-service.ts`, `expo-files.ts`), wiring del teléfono (`device.ts`) | Solo lo importa `composition.tsx` |
| `src/features`, `src/ui`, `src/app` | Pantallas, componentes, gráficas (`src/ui/charts`) | No importan data ni remote |
| `src/fixtures` | Base en memoria y escenarios (ej01, card, multi, empty, generated) | Solo importa dominio |
| `src/composition.tsx` | Arranque asíncrono (carga / error con "Reintentar" / solo lectura "Actualiza la app") | — |

Cómo arranca `composition.tsx`:

- Con `EXPO_PUBLIC_FIXTURE` o en web: datos de ejemplo.
- En el teléfono: SQLite, más Supabase si existen `EXPO_PUBLIC_SUPABASE_URL` y `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
- Sin configuración de nube: modo solo local.

## 4. Documentación (en `docs/`)

- `PRODUCT.md`: historias, criterios CA-*, textos TX-01..TX-20.
- `DATA-MODEL.md`: modelo; §8 CSV v1; §12 sync.
- `ARCHITECTURE.md`, `TESTING.md`, `RELEASE.md`, `ROADMAP.md` (B-01..B-38, DA-01..DA-10).
- `DECISIONS.md`: D-01..D-22, R-01..R-07, C-01..C-26.
- `adr/0001-stack-movil.md`, `adr/0002-cuenta-y-sincronizacion.md`, `adr/0003-graficas.md`.

Decisiones recientes que conviene conocer:

- **D-21 / ADR 0002:** cuenta opcional con sync en la nube desde el MVP.
  - Cada fila lleva `updated_at`, `updated_by` y la marca de borrado `deleted_at`.
  - LWW por fila; RLS por usuario; esquema `finance` accesible solo por RPC.
- **D-22:** contraseña opcional además del código.
  - La cuenta se crea con el código; la contraseña (8 a 72 caracteres) se crea después en Ajustes → Cuenta.
  - "¿Olvidaste tu contraseña?" = entrar con código y crear otra (sin enlaces de recuperación).
- **C-25:** la sesión se guarda en el llavero solo de este dispositivo; en un teléfono nuevo se vuelve a iniciar sesión.
- **C-26:** "Borrar todos los datos" borra solo el teléfono.
  - Si hay sesión, la cierra antes y desvincula `sync_state`.
  - La copia en la nube se borra con "Eliminar cuenta".
- **ADR 0003:** gráficas con SVG propio.
  - victory-native queda descartada por incompatibilidad de Skia con SDK 58.
  - Colores de series validados: ingresos `#2A78D6` / `#4B9CF0`, gastos `#C7407A` / `#E2649A` (claro / oscuro).
  - Con escala de texto > 1,5 se usa la lista con View.
  - Tocar un mes muestra el detalle; "Ver movimientos" abre el mes.

## 5. Qué está hecho (commits en `dev`)

```
23e74cb feat(panel): gráfica de evolución mensual en SVG accesible (B-08, B-22, ADR 0003)
967b324 feat(app): integrar SQLite, cuenta opcional con Supabase y exportación CSV (B-24, B-25, B-26)
0de8bc4 feat(app): pantallas del MVP con datos de ejemplo (B-11, B-13..B-23)
50ba4b0 feat(sync): backend Supabase y sincronización en la nube (B-34, B-35, B-36)
728ada3 feat(data): persistencia SQLite local, migraciones y cola de sincronización (B-09, B-10)
f877336 chore: dependencias compartidas y contrato de testIDs
6e6522b feat(domain): contrato de dominio v1.0.0 con 454 pruebas (B-02..B-07)
d91f45f chore: proyecto Expo SDK 58 con TypeScript estricto, Expo Router, Jest y CI (B-01)
6f7a6a1 docs: cuenta opcional y sincronización en la nube desde el MVP (ADR 0002)
7e12e09 docs: documentación inicial de Finance Girl (fase 0)
```

Estado de verificación al cerrar:

- 657 pruebas en verde, en 31 suites (proyectos domain, data, ui, remote, supabase).
- `tsc`, ESLint, dependency-cruiser y Prettier: OK.
- Validador de flujos Maestro: OK.
- `expo-doctor`: 20/20.
- `expo export` de Android y web: OK.

## 6. Cómo verificar antes de cada commit

```bash
npx tsc --noEmit && npx eslint . && npm run -s deps && npm run -s format:check && npx jest --ci && node e2e/validate-flows.mjs && node --test e2e/maestro-scripts.test.mjs && npx expo-doctor
```

Push: `git -c push.negotiate=true push origin dev`.

## 7. Trucos de pruebas ya resueltos

- El mock de RN usa `fontScale: 2`, así que en Jest la gráfica SVG cae a la lista. Para probar el SVG, mockea `react-native/Libraries/Utilities/useWindowDimensions` con `fontScale: 1` (ver `src/features/__tests__/evolution.test.tsx`).
- La gráfica solo dibuja tras `onLayout`. En pruebas, dispara `fireEvent(getByTestId('chart-columns'), 'layout', { nativeEvent: { layout: { width: 340, height: 182 } } })`.
- El texto SVG está en la prop `content` de `RNSVGTSpan`, no como nodo de texto.
- La leyenda está oculta al lector de pantalla: búscala con `{ includeHiddenElements: true }`.
- `TextDecoder` (y `strFromU8`) quitan el BOM: compruébalo en bytes.
- Los testIDs comunes están en `src/testing/testIds.ts` (contrato compartido con Maestro).

## 8. Pendiente / siguientes pasos

1. **Supabase: proyecto creado y base lista** (ref `ndrfpmorkjcdtwymvnif`, `us-east-1`, plan gratuito):
   - hecho: migración aplicada, `pg_cron` con la purga programada, prueba de humo de las RPC, `.env.local`;
   - falta, desde el panel: desactivar "Confirm email", OTP de 6 dígitos, contraseña mínima de 8 (D-22), plantilla `supabase/templates/otp.html`, Apple;
   - falta: `EXPO_PUBLIC_SUPABASE_URL` y `EXPO_PUBLIC_SUPABASE_ANON_KEY` en EAS.
   - Ver el estado en `supabase/README.md`. Abierta DA-10: el plan gratuito pausa proyectos inactivos.
2. **Probar en teléfonos físicos (development build):**
   - inicio de sesión y sync entre dos teléfonos (incluido Android ↔ iPhone);
   - flujos Maestro;
   - verificación del ADR 0003: fluidez ≥ 55 fps, primer render ≤ 250 ms y peso del APK.
3. **Google Sign-In:** hoy responde `not_configured`.
4. **UX:** sin configuración de nube, la pantalla de cuenta muestra opciones de inicio de sesión que responden "no disponible". Valorar ocultarlas.
5. **Mejoras de dominio sugeridas:**
   - limpiar la cola de salida cuando la fila ya no existe;
   - reconciliación tras más de 90 días sin sincronizar.
6. **Maestro:** `.maestro/scripts/amount.js` no interpreta "menos".
7. **Decisiones de negocio abiertas:**
   - bundle id (`com.financegirl.app` provisional);
   - país y moneda de lanzamiento;
   - tipo de cuenta de desarrollador.
8. **Más adelante (hitos M2+):** presupuestos y metas, recurrencias e importación CSV, integración bancaria (ver `ROADMAP.md`).
