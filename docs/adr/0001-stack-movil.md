# ADR 0001 — Stack móvil: React Native + Expo

| Campo | Valor |
|---|---|
| Estado | **Aceptado**. Ratifica D-18 del coordinador y queda sujeto a las [condiciones de revisión](#condiciones-de-revisión) |
| Fecha | 2026-12-10 |
| Autor | Frente 3 — Arquitectura |
| Relacionados | [ARCHITECTURE](../ARCHITECTURE.md), [DATA-MODEL](../DATA-MODEL.md), [RELEASE](../RELEASE.md), ADR 0002 (gráficas, pendiente del spike de M0) |

## Contexto

Finance Girl es una app de finanzas personales **offline-first** para Android e iOS:

- persistencia local en SQLite, sin servidor ni cuenta en el MVP (D-16);
- dinero en enteros (D-01);
- cálculos derivados verificables (D-11, D-12);
- gráficas accesibles (D-20);
- sincronización opcional en el futuro (M4).

Se supone un equipo pequeño con experiencia en TypeScript/JavaScript y sin experiencia previa en Dart, Kotlin o Swift. El riesgo técnico principal no es la UI, sino la **corrección del cálculo**, la **integridad de los datos locales** (migraciones) y las **gráficas accesibles y fluidas** en gama baja.

Datos verificados el 2026-12-10:

- Expo SDK 58 es el estable (React Native 0.88, React 19.3). La New Architecture es obligatoria desde SDK 55.
- expo-sqlite ofrece una API async con transacciones, respaldo en caliente (`backupDatabaseAsync`) y SQLCipher opcional mediante plugin de configuración.
- Flutter estable es la 3.50 (2026-11-11; la nota de lanzamiento menciona Dart 3.14).

Fuentes en [Referencias](#referencias).

## Decisión

Se adopta **React Native + Expo (SDK estable vigente, hoy 58) + TypeScript `strict` + Expo Router + expo-sqlite**, con EAS Build y EAS Submit. La lógica de cálculo vive en `src/domain`, en TS puro e independiente de pantallas y persistencia. Supabase/Postgres entra solo con un requisito real de sincronización (M4). La librería de gráficas se elige en el spike de M0 ([ARCHITECTURE §6](../ARCHITECTURE.md#6-gráficas--plan-del-spike-m0)).

Elementos clave que hacen que la decisión sea reversible a un coste acotado:

- El **dominio en TS puro** (tipos, cálculo, validación, ejemplos EJ-xx como pruebas) es la parte más valiosa y portable. Sirve también para un futuro backend o una web.
- Se usa **SQL estándar** detrás de puertos: el esquema y las migraciones son SQLite puro, reutilizable desde cualquier stack.
- Las gráficas se envuelven en una interfaz propia (`src/ui/charts`).

## Alternativas consideradas

1. **Flutter (Dart).** Es la alternativa seria. Ofrece un motor de render propio con rendimiento de gráficas consistente, buen ecosistema de gráficas y SQLite, y CI/CD con Codemagic o fastlane. Pero obliga a aprender Dart, y el dominio no se comparte con un futuro backend o web en TS.
2. **Nativo (Kotlin + Swift).** Ofrece máxima calidad de plataforma y acceso a widgets y APIs nativas. A cambio, hay que construir y mantener dos bases de código, con dos implementaciones del dominio que deben dar resultados idénticos al céntimo (riesgo directo sobre D-11). Supone de 1,7 a 2× más esfuerzo para un equipo pequeño. Se descarta para el MVP.
3. **Kotlin Multiplatform (+ Compose Multiplatform opcional).** Comparte el dominio en Kotlin y la UI nativa o Compose. Es atractivo para un dominio compartido, pero el equipo no conoce Kotlin, las herramientas de iOS son más inmaduras que con Expo, y la publicación requiere montar el CI por cuenta propia. Se descarta por la experiencia del equipo; se reconsideraría si el equipo pasa a ser Kotlin (R5).

### Tabla comparativa

Escala de 1 a 5 (5 = mejor para este proyecto). Las puntuaciones son juicio del frente, salvo lo marcado como verificado.

| Criterio | RN + Expo | Flutter | Nativo K/S | KMP |
|---|---|---|---|---|
| Experiencia del equipo (TS/JS) | **5** (mismo lenguaje en dominio, UI y pruebas) | 2 (Dart nuevo) | 1 (dos lenguajes nuevos) | 2 (Kotlin nuevo, más Swift) |
| Ecosistema SQLite | 4: expo-sqlite oficial, async, transacciones, backup API y SQLCipher por plugin (verificado). Hay que cuidar la transacción no exclusiva (ARCHITECTURE §4.1) | 4: sqflite/drift (versiones no verificadas en esta fase) | 5: Room / GRDB o SQLite.swift | 4: SQLDelight (no verificado) |
| Gráficas | 3: varias candidatas Skia/SVG; compatibilidad de versiones por verificar (victory-native frente a Skia, ARCHITECTURE §6.1) | 4: render propio y consistente (librerías no verificadas aquí) | 4: Swift Charts / librerías Android; dos implementaciones | 3: depende de la UI elegida |
| Accesibilidad | 4: props de accesibilidad mapeadas a TalkBack/VoiceOver; en gráficas depende de la librería (spike K4) | 4: árbol `Semantics`; en gráficas requiere trabajo similar | 5: nativa | 4 con UI nativa; 3 con Compose MP en iOS |
| Tamaño y rendimiento | 3: runtime JS (Hermes) más New Architecture; se mide en M0 | 4: AOT; sin puente JS | 5 | 4 |
| CI/CD y publicación | **5**: EAS Build y Submit gestionados, credenciales gestionadas, autoincremento remoto (verificado) | 4: Codemagic o fastlane (costes no verificados) | 3: fastlane + GitHub Actions/Xcode Cloud por plataforma | 3: igual que nativo |
| Actualizaciones OTA | 4: EAS Update disponible (no se usa en el MVP por el riesgo con migraciones; ARCHITECTURE §8) | 2: sin solución oficial equivalente (soluciones de terceros no evaluadas) | 1: no aplica (políticas de tienda) | 1 |
| Costo | 4: EAS Free con 15 + 15 builds al mes; Starter 19 USD/mes con 45 USD de crédito (verificado). Se puede compilar en local con `eas build --local` | 4: Codemagic tiene plan gratuito (límites no verificados) | 4: herramientas gratuitas; más horas de ingeniería | 4 |
| Riesgo de dependencia del proveedor | 3: depende del ritmo de SDK de Expo y de librerías de terceros con módulos nativos. Se mitiga con *prebuild* (CNG), compilación local y código abierto (MIT) | 3: depende de Google | 5 | 4 |
| Reutilización futura (backend o web en TS, Supabase) | **5** | 2 | 1 | 3 (Kotlin en servidor, no TS) |

**Resultado:** RN + Expo gana sobre todo por la experiencia del equipo, la publicación con EAS y la reutilización del dominio en TS. Su debilidad relativa son las gráficas y el rendimiento en gama baja, que se acotan con el spike de M0 y el presupuesto de rendimiento de [ARCHITECTURE §3.3](../ARCHITECTURE.md#33-cálculo-del-panel--decisión).

## Consecuencias

Positivas:

- Un solo lenguaje para dominio, UI, pruebas y, en el futuro, el backend en Supabase (funciones en TS).
- Las pruebas del dominio corren en Node sin emuladores.
- La publicación y la firma quedan gestionadas por EAS, y el autoincremento de builds evita rechazos por versión duplicada.
- Expo Router aporta enlaces profundos que se aprovechan para "tocar cifra → historial filtrado" (D-11).

Negativas y riesgos:

- **Ritmo de actualización:** un SDK nuevo aproximadamente cada pocos meses (SDK 59 ya está en `next`). Las librerías con módulos nativos (Skia, Reanimated) deben acompañarlo. Se mitiga con una política de actualización (ARCHITECTURE, discrepancia 5) y re-ejecutando el spike como prueba de humo.
- **Compatibilidad del ecosistema de gráficas:** hay un posible desajuste entre la versión y el paquete de Skia que recomienda Expo y la que exige victory-native. Lo resuelve el spike.
- **Transacciones de expo-sqlite:** `withTransactionAsync` no es exclusiva, y la variante exclusiva no hereda `foreign_keys`. Esto exige un patrón propio (mutex + conexión de escritura; ARCHITECTURE §4.1).
- **Paridad entre pruebas en Node y el dispositivo:** `better-sqlite3` no es expo-sqlite. Se mitiga con una suite de contrato en el dispositivo (ARCHITECTURE §7).
- Algunas integraciones muy nativas (widgets, Watch, App Intents) requieren módulos nativos propios con Expo Modules: es posible, pero cuesta más.

## Condiciones de revisión

Esta decisión se reabre (nuevo ADR) si se cumple **cualquiera** de estas condiciones, medidas en build *release*:

| ID | Condición | Acción |
|---|---|---|
| R1 | En el spike de M0, **ninguna** candidata de gráficas, incluida la implementación a medida con SVG + d3 (C3), alcanza K3 ≥ 2 y K4 ≥ 2 **en Android de gama baja e iOS** (umbrales en ARCHITECTURE §6.3) | Prototipo de 3 días de G2 en Flutter con los mismos umbrales; comparar |
| R2 | El historial con **50.000 movimientos** no alcanza ≥ 55 fps de media al desplazarse, o la primera página tarda > 150 ms (p95), en el Android de referencia, tras optimizar (keyset, FlashList, memoización) | Perfilar; si el cuello de botella es el runtime de RN y no la consulta, evaluar alternativas |
| R3 | El arranque en frío hasta el panel interactivo supera **2,5 s** (p50) con 50k movimientos en el Android de referencia | Igual que R2 |
| R4 | Aparece un requisito de **widgets de pantalla de inicio, Watch, extensiones o integraciones nativas** cuyo código nativo estimado supere el **30 %** del esfuerzo de un hito | Evaluar KMP/nativo para esa parte o para toda la app |
| R5 | La mayoría del equipo pasa a ser **Dart** o **Kotlin/Swift**, o se incorpora un equipo con ese perfil | Reevaluar la experiencia del equipo |
| R6 | El **costo de EAS** supera los **100 USD/mes** durante 3 meses seguidos, o 2× el presupuesto de CI aprobado | Primero, compilar en local o en GitHub Actions (`eas build --local`) o con fastlane, sin cambiar de framework. Solo se cambia de stack si eso tampoco basta |
| R7 | Una actualización de SDK de Expo queda **bloqueada > 3 meses** por una dependencia crítica (Skia, SQLite, gráficas), o cambian materialmente la licencia o las condiciones de los servicios de Expo | Evaluar *bare workflow*/CNG propio o un cambio de stack |
| R8 | expo-sqlite presenta un **defecto de integridad de datos** sin corrección en un ciclo de SDK | Sustituir el driver detrás de `SqlDriver` por otra librería SQLite para RN (sin cambiar de stack) |
| R9 | El tamaño de descarga de la app supera el **doble** del de una app Expo vacía del mismo SDK (línea base medida en M0), sin justificación funcional | Auditar dependencias; si es estructural, reevaluar |

## Referencias

Consultadas el 2026-12-10.

- Expo SDK: https://docs.expo.dev/versions/latest/
- Expo SDK 58 (changelog): https://expo.dev/changelog/sdk-58
- New Architecture: https://docs.expo.dev/guides/new-architecture/
- expo-sqlite: https://docs.expo.dev/versions/latest/sdk/sqlite/ (y el código fuente de `expo-sqlite@58.0.18` en npm)
- Expo Router: https://docs.expo.dev/router/introduction/
- Versiones de EAS Build: https://docs.expo.dev/build-reference/app-versions/
- Runtime versions de EAS Update: https://docs.expo.dev/eas-update/runtime-versions/
- Precios de Expo/EAS: https://expo.dev/pricing
- Pruebas unitarias en Expo: https://docs.expo.dev/develop/unit-testing/
- E2E con Maestro en EAS Workflows: https://docs.expo.dev/eas/workflows/examples/e2e-tests/
- Versiones de React Native: https://reactnative.dev/versions
- Flutter: https://docs.flutter.dev/release/whats-new
- victory-native: https://github.com/FormidableLabs/victory-native-xl
- react-native-gifted-charts: https://github.com/Abhinandan-Kushwaha/react-native-gifted-charts
- React Native ECharts: https://github.com/wuba/react-native-echarts
- Registro npm (versiones y dependencias pares): https://registry.npmjs.org/
