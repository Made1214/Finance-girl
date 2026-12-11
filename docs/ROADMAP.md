# Roadmap y backlog — Finance Girl

> Estado: borrador de fase 0 (documentación). Última revisión: 2026-12-10.
> Dueño: coordinación de producto e ingeniería. Las decisiones citadas (D-, R-, C-, DA-) están en [DECISIONS.md](DECISIONS.md), salvo las DA, que están en §6.

Este documento ordena el trabajo en hitos, fija sus dependencias y deja el backlog
priorizado. Las historias (`CTA-`, `MOV-`, `BUS-`, `PAN-`, `DAT-`) están definidas en
[PRODUCT.md](PRODUCT.md); los ejemplos verificables (`EJ-`) y el catálogo de cálculos
futuros (`CALC-F-`) en [DATA-MODEL.md](DATA-MODEL.md); la arquitectura y la estrategia de
pruebas en [ARCHITECTURE.md](ARCHITECTURE.md); y la publicación en [RELEASE.md](RELEASE.md).

## 1. Hitos

| Hito | Nombre | Objetivo | Depende de | Criterio de salida (resumen) |
|---|---|---|---|---|
| **M0** | Fundaciones | Contrato de datos y cálculo estable, proyecto creado, spike de gráficas resuelto, CI verde | — | Contrato v1 congelado; todos los `EJ-` pasan como pruebas; librería de gráficas elegida con evidencia en Android e iOS |
| **M1** | Registro manual y gráficas (MVP) | Todas las historias del MVP con sus criterios, incluida la cuenta con sincronización (D-21), pruebas internas en ambas tiendas y envío a revisión | M0 | Todos los `CA-` del MVP verificados; E2E de `EJ-01` y de reapertura sin conexión en ambas plataformas; checklist de [RELEASE.md](RELEASE.md) completo |
| **M2** | Presupuestos y metas | Límites por categoría y período, metas de ahorro con progreso | M1 | Presupuestos y metas coherentes con el panel (misma fuente de verdad) |
| **M3** | Recurrencias e importación | Movimientos recurrentes, importación CSV (propia y de bancos), **respaldo completo y restauración** | M1 (M2 deseable) | Exportar en M1 → importar en M3 reproduce saldos idénticos (prueba de ida y vuelta) |
| **M4** | Sincronización avanzada e integración bancaria | Cuentas compartidas, cifrado de extremo a extremo, conversión de moneda; integración bancaria **condicionada** | M3 | Ver condiciones en §5 |

```mermaid
flowchart LR
  M0[M0 Fundaciones] --> M1[M1 Registro manual y gráficas]
  M1 --> M2[M2 Presupuestos y metas]
  M1 --> M3[M3 Recurrencias e importación]
  M2 -.deseable.-> M3
  M3 --> M4[M4 Sincronización e integración bancaria]
```

### Recuperación de datos al cambiar de dispositivo (decisión D-17)

| Hito | Qué recibe el usuario |
|---|---|
| M1 | **Iniciar sesión en el teléfono nuevo recupera todo**, también entre Android e iPhone ([ADR 0002](adr/0002-cuenta-y-sincronizacion.md)). Además: CSV re-importable y respaldo del SO como red adicional. Sin cuenta, la app avisa de que los datos solo están en ese teléfono. |
| M3 | Respaldo completo en archivo (exportar/restaurar) e importación del CSV de M1, para quien no quiera cuenta. |
| M4 | Cuentas compartidas y cifrado de extremo a extremo. |

## 2. Orden de ejecución

1. **Contrato primero.** Tipos, dinero, filtro compartido y funciones de cálculo puras con
   todas las pruebas `EJ-`. Se congela como "contrato v1" antes de abrir trabajo paralelo.
2. **En paralelo, después del congelamiento:**
   - **Persistencia:** esquema SQLite v1, migrador, repositorios y transacciones.
   - **Pantallas con datos de ejemplo:** repositorios en memoria con fixtures que cumplen
     las mismas interfaces; las pantallas no esperan a SQLite.
   - **Preparación de pruebas:** E2E (flujos críticos), accesibilidad y build de desarrollo.
3. **Integración:** las pantallas pasan de fixtures a SQLite cambiando solo el proveedor
   de repositorios.

El spike de gráficas (B-08) corre en paralelo al contrato porque solo depende del proyecto base.
Los trámites de tienda (B-30..B-33) también empiezan en M0. Tienen esperas externas, como la verificación de identidad y los 14 días de prueba cerrada en Play; si se dejan para el final, M1 se alarga varias semanas.

Un cambio al contrato v1 después del congelamiento requiere: actualizar
[DATA-MODEL.md](DATA-MODEL.md), los `EJ-` afectados y avisar a los tres frentes paralelos.

## 3. Backlog priorizado

Tamaño: S ≤ 1 día, M 2–3 días, L 4–5 días (estimación de una persona; se recalibra al cerrar M0).

### M0 — Fundaciones

| ID | Prioridad | Tarea | Tamaño | Depende de | Historias / refs | Hecho cuando |
|---|---|---|---|---|---|---|
| B-01 | P0 | Crear proyecto Expo con el SDK estable fijado al empezar (TypeScript strict, Expo Router), ESLint/Prettier, regla de capas que impida a `src/domain` importar RN/Expo/SQLite, Jest (`jest-expo`) y CI con typecheck + lint + test | M | — | ARCHITECTURE §estructura | CI verde en un PR; una importación prohibida en `src/domain` hace fallar el lint |
| B-02 | P0 | Dominio · dinero: `Money`, `CurrencyCode`, tabla de exponentes, parseo con rechazo de decimales de más, formato, límites y `AmountOverflow` | M | B-01 | D-01..D-03; EJ de límites y exponentes | Pruebas de exponentes 0/2/3, overflow y rechazo de entrada pasan |
| B-03 | P0 | Dominio · entidades, `MovementFilter` y `validateMovement` (transferencia misma cuenta/moneda, reembolso mayor que el gasto, categoría requerida) | M | B-02 | D-04..D-06, D-13..D-15 | Cada regla de validación tiene prueba positiva y negativa |
| B-04 | P0 | Dominio · `accountEffect`, `balanceOf`, `combinedBalanceByCurrency`, `periodSummary` | M | B-03 | EJ-01 y EJ de tarjeta, reembolso y multimoneda | **EJ-01 pasa**: 118000 / 20000 / 138000 / flujo neto 38000 |
| B-05 | P0 | Dominio · `categoryBreakdown`, `merchantRanking` (importe/frecuencia), `monthlyEvolution`, `explain` → filtro | M | B-04 | PAN-02..PAN-05, D-11 | Para cada cifra, `explain` devuelve un filtro cuya suma coincide (prueba genérica) |
| B-06 | P1 | Pruebas por propiedades: conservación en transferencias, saldo = inicial + Σ efectos, porcentajes suman 100 % | S | B-04 | ARCHITECTURE §pruebas | Las propiedades corren en CI |
| B-07 | P0 | **Congelar contrato v1**: revisión cruzada, versión en el paquete de dominio y nota en DATA-MODEL | S | B-02..B-05 | — | Revisión aprobada; `EJ-` 100 % verdes |
| B-08 | P0 | Spike de gráficas en Android e iOS (dispositivo físico) con la matriz de ARCHITECTURE | L | B-01 | PAN-02..PAN-04, D-20 | Informe con mediciones y librería elegida, registrado como ADR 0003. Requisitos eliminatorios: cero llamadas de red o telemetría, privacy manifest en iOS y soporte de páginas de 16 KB en Android |
| B-09 | P0 | Persistencia: esquema SQLite v1, migrador por `user_version`, adaptador con transacciones | M | B-07 | DAT-01, D-16 | Prueba de migración desde una base vacía y desde v1 con datos |
| B-10 | P0 | Repositorios + transferencia atómica + edición/borrado con desenlace de reembolsos; pruebas en Node con `better-sqlite3` tras el puerto `SqlDriver` | M | B-09 | MOV-03, MOV-05, MOV-06, D-12 | Fallo simulado a mitad de transferencia no deja saldos parciales |
| B-11 | P0 | Repositorios en memoria + fixtures (incluido el escenario EJ-01) | S | B-07 | — | Las pantallas se pueden desarrollar sin SQLite |
| B-12 | P1 | E2E con Maestro, build de desarrollo EAS en Android e iOS, primer flujo "abrir app" | M | B-01 | ARCHITECTURE §pruebas | El flujo corre en CI o en local en ambas plataformas |
| B-30 | P0 | Trámites de tienda con plazo largo: decidir tipo de cuenta (DA-03), alta en Google Play Console y Apple Developer Program, verificación de identidad | S (+ espera externa) | DA-03 | [RELEASE.md](RELEASE.md) | Ambas cuentas activas |
| B-31 | P0 | Sitio web estático con política de privacidad y página de soporte (URL pública, no PDF) y correo de soporte | S | DA-08 | RELEASE §privacidad | URLs públicas accesibles |
| B-32 | P1 | Búsqueda de marca del nombre "Finance Girl" en los mercados objetivo | S | DA-01 | RELEASE §fichas | Informe con riesgo bajo, o nombre alternativo decidido |
| B-33 | P0 | Reclutar ~20 testers comprometidos (Play exige ≥ 12 inscritos durante 14 días seguidos en cuentas personales nuevas) | S | B-30 | RELEASE §pruebas internas | Lista de testers con correo y plataforma |

### M1 — Registro manual y gráficas (MVP)

| ID | Prioridad | Tarea | Tamaño | Depende de | Historias |
|---|---|---|---|---|---|
| B-13 | P0 | Onboarding: moneda por defecto y primera cuenta | S | B-11 | DAT-04, CTA-01 |
| B-14 | P0 | Cuentas: crear, editar y archivar/desarchivar; instituciones | M | B-11 | CTA-01..CTA-04 |
| B-15 | P0 | Saldos por cuenta y combinado por moneda | S | B-14 | CTA-05 |
| B-16 | P0 | Registro de gasto (≤ 3 toques tras abrir), categoría y comercio con autocompletado | M | B-11 | MOV-01, MOV-08 |
| B-17 | P0 | Ingreso, transferencia (incluye pago de tarjeta) y reembolso enlazado | M | B-16 | MOV-02..MOV-04 |
| B-18 | P0 | Editar y eliminar con deshacer; recalcular | S | B-17 | MOV-05, MOV-06 |
| B-19 | P1 | Gestión de categorías | S | B-16 | MOV-07 |
| B-20 | P0 | Historial por período + filtros + búsqueda | M | B-17 | BUS-01..BUS-03 |
| B-21 | P0 | Panel: resumen del período por moneda y profundización | M | B-20, B-05 | PAN-01, PAN-05 |
| B-22 | P0 | Gráficas: evolución mensual y categorías, con alternativa tabular accesible | L | B-08, B-21 | PAN-02, PAN-03 |
| B-23 | P0 | Ranking por comercio importe/frecuencia | M | B-21 | PAN-04 |
| B-24 | P0 | Integración pantallas ↔ SQLite (cambio de proveedor de repositorios) | M | B-10, B-13..B-23 | DAT-01 |
| B-25 | P0 | Exportar CSV v1 (ZIP con movimientos y cuentas, C-11) vía hoja de compartir del sistema | S | B-24 | DAT-02 |
| B-26 | P0 | Privacidad en la app y borrado total de datos | S | B-24 | DAT-03 |
| B-27 | P0 | E2E críticos: EJ-01, reapertura sin conexión, panel = historial filtrado, archivar conserva historial | M | B-12, B-24 | Criterios transversales |
| B-28 | P0 | Revisión de accesibilidad con TalkBack y VoiceOver; texto al 200 % | M | B-22 | D-20 |
| B-34 | P0 | Backend Supabase: esquema espejo con `user_id`, RLS, `server_seq` por trigger, RPC `push_changes`/`pull_changes`, migraciones en `supabase/migrations` y pruebas con la CLI local | M | B-07 | DAT-05..DAT-07, D-21 |
| B-35 | P0 | Motor de sincronización en TS puro (outbox, cursor, LWW, tombstones, revalidación de invariantes) con pruebas de convergencia por propiedades | L | B-07 | DAT-06 |
| B-36 | P0 | Autenticación: código por correo, Sign in with Apple y Google; sesión segura (`expo-secure-store`) | M | B-34 | DAT-05 |
| B-37 | P0 | Pantallas de cuenta: crear/iniciar sesión, estado de sincronización, cerrar sesión (conservar o borrar datos locales), eliminar cuenta en la app y página web de eliminación | M | B-35, B-36 | DAT-05..DAT-07 |
| B-38 | P0 | E2E: teléfono A registra → teléfono B inicia sesión → mismos saldos (EJ-01); y lo mismo entre Android e iOS | M | B-37, B-27 | DAT-06 |
| B-29 | P0 | Publicación: configuración de respaldo del SO (solo `files/SQLite`, copias de migración excluidas; sin tokens de sesión), permisos bloqueados, privacy manifest, fichas, Data safety / App Privacy con datos financieros y correo (D-21), cuenta de demostración para App Review, prueba cerrada (14 días) y TestFlight, envío | L | B-27, B-30..B-33 | [RELEASE.md](RELEASE.md) |

### M2 — Presupuestos y metas (resumen)

- Presupuesto por categoría y período (consumo frente a límite; usa gasto neto, D-06).
- Metas de ahorro asociadas a una cuenta, con progreso y aporte necesario (CALC-F de metas).
- Avisos locales opcionales (requiere permiso de notificaciones: actualizar RELEASE).

### M3 — Recurrencias e importación (resumen)

- Movimientos recurrentes (regla, próxima ocurrencia, confirmar o registrar automáticamente).
- **Respaldo completo**: exportar/restaurar archivo versionado; restauración verificada contra saldos.
- Importar el CSV v1 propio (ida y vuelta) y CSV de bancos con asistente de mapeo de columnas y detección de duplicados.
- Cuotas e intereses de tarjeta (CALC-F correspondientes).

### M4 — Sincronización e integración bancaria (resumen)

- La cuenta y la sincronización básica ya están en M1 (D-21). En M4: cuentas compartidas (pareja o familia),
  cifrado de extremo a extremo y, si hace falta, un motor de sincronización dedicado (condiciones en ADR 0002).
- Conversión de moneda con fuente de tipos de cambio documentada.
- Integración bancaria: ver condiciones en §5.

## 4. Catálogo de cálculos futuros

El detalle (fórmulas, entradas, redondeo y riesgos) está en
[DATA-MODEL.md › Catálogo de cálculos futuros](DATA-MODEL.md). Asignación por hito:

| Cálculo | Hito |
|---|---|
| Consumo de presupuesto, metas de ahorro (aporte necesario), promedios móviles | M2 |
| Cuotas sin y con intereses, interés de tarjeta, amortización de préstamos | M3 |
| Proyección de ahorro con interés compuesto | M2–M3 |
| Conversión de moneda | M4 |

## 5. Condiciones para la integración bancaria (M4)

Solo se inicia si se cumplen las cuatro condiciones:
1. País de lanzamiento decidido y con un marco de acceso a datos bancarios aplicable (open banking regulado o agregador autorizado).
2. Proveedor disponible para ese país, con contrato, costos y requisitos de seguridad evaluados.
3. Consentimiento explícito, revocable y granular del usuario, con pantalla de gestión de conexiones.
4. Revisión de privacidad y de tiendas actualizada ([RELEASE.md](RELEASE.md)).

Mientras no se cumplan, la vía soportada es la importación CSV de M3.

## 6. Decisiones abiertas que afectan al roadmap

| ID | Decisión | Afecta a | Por defecto mientras tanto |
|---|---|---|---|
| DA-01 | País de lanzamiento | Fichas, idioma, política de privacidad, integración bancaria | Ejemplos genéricos, español neutro |
| DA-02 | Moneda principal | Onboarding, capturas de tienda | El usuario elige moneda en el onboarding; ejemplos en moneda genérica |
| DA-03 | Tipo de cuenta de desarrollador (personal u organización) | Plazos de M1 (pruebas cerradas) | Ver RELEASE |
| DA-04 | ~~¿Adelantar el respaldo completo de M3 a M1?~~ | — | **Resuelta por D-21:** la sincronización en la nube entra en M1 |
| DA-05 | Librería de gráficas | B-22 | **Resuelta** por [ADR 0003](adr/0003-graficas.md): `react-native-svg` con geometría propia; queda la verificación en dispositivos físicos |
| DA-10 | Plan de Supabase en producción (los proyectos gratuitos se pausan tras 1 semana sin actividad) y región de los servidores | Costo mensual, política de privacidad | Plan gratuito durante el desarrollo |
| DA-07 | ¿Cuenta de organización obligatoria en Play para esta app? Play la exige para "productos y servicios financieros"; falta confirmar si un registro manual de gastos entra en esa categoría | Calendario y costo de M1 (D-U-N-S) | Preparar ambas opciones; consultar al soporte de Play antes de B-30 |
| DA-08 | Dominio y correo de soporte para la política de privacidad | B-31 | Sitio estático gratuito provisional |
| DA-09 | Modo oscuro en el MVP | Accesibilidad, capturas de tienda | Diseñar tokens de color compatibles; decidir antes de B-22 |
| DA-06 | EAS Update (OTA) | Velocidad de corrección tras el lanzamiento | No en el MVP; se reevalúa en M2 con bloqueo de CI si cambian migraciones |
