# Finance Girl

App móvil de finanzas personales para Android e iOS. Sirve para saber **cuánto dinero tengo**,
**cómo se reparte entre mis cuentas**, **en qué gasto más** y **cómo cambian mis finanzas mes a mes**.

- **Privada por defecto:** los datos viven en el dispositivo y no hace falta crear una cuenta.
- **Funciona sin conexión:** registrar y consultar nunca requiere internet.
- **Cifras explicables:** cada número del panel abre los movimientos que lo componen.
- **Rápida de usar:** registrar un gasto debe costar segundos.

Meta: publicar en Google Play y App Store.

## Estado

**Fase 0 — documentación.** Todavía no hay código. Este repositorio contiene la definición del
producto, el modelo de datos, la arquitectura, el roadmap y la preparación para las tiendas.
El primer bloque de implementación está descrito en [ROADMAP.md](docs/ROADMAP.md#3-backlog-priorizado) (M0).

## Documentación

| Documento | Contenido |
|---|---|
| [docs/PRODUCT.md](docs/PRODUCT.md) | Visión, usuarios, alcance del MVP, flujos, historias y criterios de aceptación, accesibilidad |
| [docs/DATA-MODEL.md](docs/DATA-MODEL.md) | Entidades, dinero y redondeo, reglas de cálculo, ejemplos verificables, formato CSV, catálogo de cálculos futuros |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Capas, almacenamiento y migraciones, estado, plan del spike de gráficas, estrategia de pruebas, CI/CD |
| [docs/adr/0001-stack-movil.md](docs/adr/0001-stack-movil.md) | Decisión del stack (React Native + Expo) frente a Flutter y otras alternativas |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Registro de decisiones vinculantes (D-, R-, C-) que citan todos los documentos |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Hitos M0–M4, dependencias, backlog priorizado y decisiones abiertas |
| [docs/RELEASE.md](docs/RELEASE.md) | Privacidad, permisos, pruebas internas y preparación de fichas para Google Play y App Store |

## Alcance del MVP (M1)

- Cuentas de efectivo, banco y tarjeta de crédito con moneda, saldo inicial e institución; archivado sin perder historial.
- Ingresos, gastos, reembolsos y transferencias: registrar, editar y eliminar. Gastos con categoría y comercio opcional.
- Historial con búsqueda y filtros por período, cuenta, categoría y comercio.
- Panel con saldos, ingresos, gastos, flujo neto y evolución mensual; gráfica por categoría y ranking por comercio (importe o frecuencia).
- Datos locales y exportación CSV.

Fuera del MVP: presupuestos y metas (M2), recurrencias, importación y respaldo completo (M3), sincronización,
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
| Nube | Supabase/Postgres solo cuando haya un requisito real de sincronización (M4) | [ROADMAP](docs/ROADMAP.md) |

### Caso de referencia

Con 1.000 en la cuenta Principal y 0 en Ahorros, un ingreso de 500, una compra de 120 y una
transferencia de 200 a Ahorros dejan **1.180** en Principal y **200** en Ahorros. El saldo combinado es **1.380**
y el flujo neto del período es **380**. Es el ejemplo `EJ-01` y será la primera prueba automatizada.

## Decisiones abiertas

País de lanzamiento, moneda principal, tipo de cuenta de desarrollador y nombre comercial definitivo.
Ver [ROADMAP › Decisiones abiertas](docs/ROADMAP.md#6-decisiones-abiertas-que-afectan-al-roadmap).
