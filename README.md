# Finance Girl

App móvil de finanzas personales para Android e iOS. Sirve para saber **cuánto dinero tengo**,
**cómo se reparte entre mis cuentas**, **en qué gasto más** y **cómo cambian mis finanzas mes a mes**.

- **No pierdes tus datos:** al cambiar de celular, inicias sesión y aparece todo, también entre Android e iPhone.
- **Privada:** la cuenta es opcional; sin ella, los datos viven solo en el teléfono.
- **Funciona sin conexión:** registrar y consultar nunca requiere internet.
- **Cifras explicables:** cada número del panel abre los movimientos que lo componen.
- **Rápida de usar:** registrar un gasto debe costar segundos.

Meta: publicar en Google Play y App Store.

## Estado

**M0 — fundaciones en curso.** Ya están el proyecto Expo (SDK 58, TypeScript estricto, Expo Router), las reglas de capas y la CI. El contrato de dominio está en implementación.
El primer bloque de implementación está descrito en [ROADMAP.md](docs/ROADMAP.md#3-backlog-priorizado) (M0).

## Cómo ejecutar

Requisitos: Node 22 LTS y la app Expo Go o un build de desarrollo en el teléfono.

```bash
npm install
```

```bash
npm start
```

Comprobaciones (las mismas que la CI):

```bash
npm run typecheck && npx eslint . && npm run deps && npm test
```

## Documentación

| Documento | Contenido |
|---|---|
| [docs/PRODUCT.md](docs/PRODUCT.md) | Visión, usuarios, alcance del MVP, flujos, historias y criterios de aceptación, accesibilidad |
| [docs/DATA-MODEL.md](docs/DATA-MODEL.md) | Entidades, dinero y redondeo, reglas de cálculo, ejemplos verificables, formato CSV, catálogo de cálculos futuros |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Capas, almacenamiento y migraciones, estado, plan del spike de gráficas, estrategia de pruebas, CI/CD |
| [docs/adr/0001-stack-movil.md](docs/adr/0001-stack-movil.md) | Decisión del stack (React Native + Expo) frente a Flutter y otras alternativas |
| [docs/adr/0002-cuenta-y-sincronizacion.md](docs/adr/0002-cuenta-y-sincronizacion.md) | Cuenta opcional y sincronización con Supabase desde el MVP: no perder datos al cambiar de celular |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Registro de decisiones vinculantes (D-, R-, C-) que citan todos los documentos |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Hitos M0–M4, dependencias, backlog priorizado y decisiones abiertas |
| [docs/RELEASE.md](docs/RELEASE.md) | Privacidad, permisos, pruebas internas y preparación de fichas para Google Play y App Store |

## Alcance del MVP (M1)

- Cuentas de efectivo, banco y tarjeta de crédito con moneda, saldo inicial e institución; archivado sin perder historial.
- Ingresos, gastos, reembolsos y transferencias: registrar, editar y eliminar. Gastos con categoría y comercio opcional.
- Historial con búsqueda y filtros por período, cuenta, categoría y comercio.
- Panel con saldos, ingresos, gastos, flujo neto y evolución mensual; gráfica por categoría y ranking por comercio (importe o frecuencia).
- Datos locales sin conexión, cuenta opcional con sincronización en la nube (cambiar de celular sin perder nada) y exportación CSV.

Fuera del MVP: presupuestos y metas (M2); recurrencias, importación y respaldo completo en archivo (M3); cuentas compartidas,
conversión de moneda e integración bancaria (M4).

## Decisiones clave

| Tema | Decisión | Detalle |
|---|---|---|
| Dinero | Enteros en unidades menores + código ISO 4217; sin floats; límites explícitos | [DATA-MODEL](docs/DATA-MODEL.md) |
| Transferencias | Una operación atómica; fuera de ingresos, gastos y flujo neto | [DATA-MODEL](docs/DATA-MODEL.md) |
| Tarjeta de crédito | La compra es gasto al comprar; el pago es una transferencia que reduce la deuda | [DATA-MODEL](docs/DATA-MODEL.md) |
| Reembolsos | Tipo propio: no es ingreso; reduce el gasto neto en el período en que ocurre | [DATA-MODEL](docs/DATA-MODEL.md) |
| Multimoneda | Totales por moneda; conversión en M4 | [DATA-MODEL](docs/DATA-MODEL.md) |
| Fechas | Fecha civil local por movimiento; los períodos no cambian al cambiar de zona horaria | [DATA-MODEL](docs/DATA-MODEL.md) |
| Stack | React Native + Expo + TypeScript strict + Expo Router + Expo SQLite; EAS Build/Submit | [ADR 0001](docs/adr/0001-stack-movil.md) |
| Cálculo | Dominio en TypeScript puro, independiente de pantallas y persistencia | [ARCHITECTURE](docs/ARCHITECTURE.md) |
| Gráficas | Se elige tras un spike en Android e iOS (M0) | [ARCHITECTURE](docs/ARCHITECTURE.md) |
| Cuenta y nube | Cuenta opcional con Supabase desde el MVP; la app sigue funcionando sin conexión y sincroniza al volver la señal | [ADR 0002](docs/adr/0002-cuenta-y-sincronizacion.md) |

### Caso de referencia

Con 1.000 en la cuenta Principal y 0 en Ahorros, un ingreso de 500, una compra de 120 y una
transferencia de 200 a Ahorros dejan **1.180** en Principal y **200** en Ahorros. El saldo combinado es **1.380**
y el flujo neto del período es **380**. Es el ejemplo `EJ-01` y será la primera prueba automatizada.

## Decisiones abiertas

País de lanzamiento, moneda principal, tipo de cuenta de desarrollador y nombre comercial definitivo.
Ver [ROADMAP › Decisiones abiertas](docs/ROADMAP.md#6-decisiones-abiertas-que-afectan-al-roadmap).
